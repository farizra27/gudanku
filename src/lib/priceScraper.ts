/**
 * Notulen 5 — Helper server-side (dipakai API route /api/price-import/*):
 * ambil CSV Google Sheet, ambil harga dari URL produk, dan cari harga pasar berdasarkan nama barang.
 * Hanya dijalankan di server Next.js lokal (start.bat), bukan di browser.
 */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 GudanKu-PriceCheck';

/** Tolak URL non-http(s) dan alamat jaringan lokal agar route tidak bisa dipakai menembak server internal. */
export function assertPublicHttpUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error('URL tidak valid.');
  }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Hanya URL http/https yang didukung.');
  const h = u.hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h.endsWith('.local') ||
    /^127\./.test(h) ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^169\.254\./.test(h) ||
    h === '0.0.0.0' ||
    h === '[::1]'
  ) {
    throw new Error('Alamat jaringan lokal tidak diizinkan.');
  }
  return u;
}

export async function fetchText(url: string, timeoutMs = 12000, maxBytes = 3_000_000): Promise<{ text: string; finalUrl: string; contentType: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'text/html,text/csv,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8' },
      redirect: 'follow',
      signal: ctrl.signal,
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`Server tujuan membalas ${res.status}.`);
    const buf = await res.arrayBuffer();
    if (buf.byteLength > maxBytes) throw new Error('Halaman terlalu besar.');
    return { text: new TextDecoder().decode(buf), finalUrl: res.url || url, contentType: res.headers.get('content-type') || '' };
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new Error('Waktu habis saat mengambil data.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function decodeEntities(s: string) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function stripTags(s: string) {
  return decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function toNumber(v: unknown): number {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').trim();
  if (!s) return 0;
  // JSON-LD biasanya "12500" atau "12500.00"; teks halaman "Rp12.500"
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s));
  return parseRupiahText(s);
}

export function parseRupiahText(s: string): number {
  const digits = s.replace(/[^\d.,]/g, '');
  if (!digits) return 0;
  const cleaned = digits.replace(/[.,](\d{3})(?=[.,]|$)/g, '$1').replace(/[.,]\d{1,2}$/, '');
  const n = Number(cleaned.replace(/[.,]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/** Semua angka "Rp 12.500" di teks, unik & masuk akal (≥ Rp100). */
export function extractRupiahValues(text: string, limit = 8): number[] {
  const out: number[] = [];
  const re = /Rp\.?\s?(\d{1,3}(?:[.,]\d{3})+|\d{3,})(?:[.,]\d{1,2})?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && out.length < limit) {
    const n = parseRupiahText(m[1]);
    if (n >= 100 && !out.includes(n)) out.push(n);
  }
  return out;
}

export interface ScrapedPrice {
  title: string;
  price: number;
  currency: string;
  store: string;
  source: 'JSON-LD' | 'META' | 'TEKS';
  candidates: number[];
  url: string;
}

function findOffersPrice(node: unknown, acc: { price: number; currency: string; name: string; seller: string }) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((n) => findOffersPrice(n, acc));
    return;
  }
  const o = node as Record<string, unknown>;
  const type = String(o['@type'] || '');
  if (/Product/i.test(type) && typeof o.name === 'string' && !acc.name) acc.name = o.name;
  if (/Offer/i.test(type) || 'price' in o || 'lowPrice' in o) {
    const p = toNumber(o.price ?? o.lowPrice);
    if (p > 0 && !acc.price) {
      acc.price = p;
      acc.currency = String(o.priceCurrency || 'IDR');
      const seller = o.seller as Record<string, unknown> | undefined;
      if (seller && typeof seller.name === 'string') acc.seller = seller.name;
    }
  }
  Object.values(o).forEach((v) => {
    if (v && typeof v === 'object') findOffersPrice(v, acc);
  });
}

/** Ambil harga dari halaman produk: JSON-LD (schema.org Offer) -> meta tag -> teks "Rp ...". */
export function scrapePriceFromHtml(html: string, pageUrl: string): ScrapedPrice {
  const host = new URL(pageUrl).hostname.replace(/^www\./, '');
  const titleTag = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)?.[1] || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
  const acc = { price: 0, currency: 'IDR', name: '', seller: '' };
  const ldBlocks = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const block of ldBlocks) {
    const json = block.replace(/^[\s\S]*?>/, '').replace(/<\/script>$/i, '');
    try {
      findOffersPrice(JSON.parse(json), acc);
    } catch {
      /* JSON-LD rusak: lewati */
    }
    if (acc.price) break;
  }
  const bodyText = stripTags(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' '));
  const candidates = extractRupiahValues(bodyText);
  const title = decodeEntities(acc.name || titleTag).trim().slice(0, 200);
  if (acc.price) {
    return { title, price: acc.price, currency: acc.currency, store: acc.seller || host, source: 'JSON-LD', candidates, url: pageUrl };
  }
  const metaPrice =
    html.match(/<meta[^>]+(?:property|name|itemprop)=["'](?:product:price:amount|og:price:amount|price)["'][^>]+content=["']([^"']+)/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name|itemprop)=["'](?:product:price:amount|og:price:amount|price)["']/i)?.[1] ||
    html.match(/itemprop=["']price["'][^>]*content=["']([^"']+)/i)?.[1];
  if (metaPrice && toNumber(metaPrice) > 0) {
    return { title, price: toNumber(metaPrice), currency: 'IDR', store: host, source: 'META', candidates, url: pageUrl };
  }
  return { title, price: candidates[0] || 0, currency: 'IDR', store: host, source: 'TEKS', candidates, url: pageUrl };
}

export interface MarketSearchResult {
  title: string;
  url: string;
  store: string;
  snippet: string;
  prices: number[];
}

/** Cari harga pasar via pencarian web HTML (tanpa API key). Hasil best-effort; user tetap memilih & memverifikasi. */
export async function searchMarketPrices(query: string): Promise<MarketSearchResult[]> {
  const q = `harga ${query}`;
  const { text } = await fetchText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=id-id`, 12000);
  const results: MarketSearchResult[] = [];
  const blocks = text.split(/<div[^>]+class="[^"]*result[^"]*results_links/i).slice(1);
  for (const b of blocks) {
    const a = b.match(/<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    let href = decodeEntities(a[1]);
    const uddg = href.match(/[?&]uddg=([^&]+)/)?.[1];
    if (uddg) href = decodeURIComponent(uddg);
    if (href.startsWith('//')) href = `https:${href}`;
    if (!/^https?:/i.test(href) || /duckduckgo\.com\/y\.js/.test(href)) continue;
    const snippet = stripTags(b.match(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i)?.[1] || '');
    const title = stripTags(a[2]);
    const prices = extractRupiahValues(`${title} ${snippet}`, 4);
    let store = '';
    try {
      store = new URL(href).hostname.replace(/^www\./, '');
    } catch {
      continue;
    }
    results.push({ title, url: href, store, snippet: snippet.slice(0, 240), prices });
    if (results.length >= 12) break;
  }
  // Prioritaskan hasil yang memuat harga
  return results.sort((x, y) => Number(y.prices.length > 0) - Number(x.prices.length > 0));
}

export function marketplaceSearchLinks(query: string) {
  const q = encodeURIComponent(query);
  return [
    { label: 'Tokopedia', url: `https://www.tokopedia.com/search?st=product&q=${q}` },
    { label: 'Shopee', url: `https://shopee.co.id/search?keyword=${q}` },
    { label: 'Google Shopping', url: `https://www.google.com/search?tbm=shop&q=${q}` },
    { label: 'Bukalapak', url: `https://www.bukalapak.com/products?search%5Bkeywords%5D=${q}` },
  ];
}
