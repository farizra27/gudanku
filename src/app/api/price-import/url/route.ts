import { NextResponse } from 'next/server';
import { assertPublicHttpUrl, fetchText, scrapePriceFromHtml } from '@/lib/priceScraper';

export const dynamic = 'force-dynamic';

/** POST /api/price-import/url { url } -> harga dari halaman produk (JSON-LD / meta / teks Rp). */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { url?: string };
    const u = assertPublicHttpUrl(body.url || '');
    const { text, finalUrl } = await fetchText(u.toString());
    const result = scrapePriceFromHtml(text, finalUrl);
    if (!result.price) {
      return NextResponse.json(
        { ...result, error: 'Harga tidak ditemukan otomatis di halaman ini. Isi harga secara manual.' },
        { status: 200 }
      );
    }
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal membuka URL produk. Beberapa marketplace memblokir akses otomatis.' },
      { status: 502 }
    );
  }
}
