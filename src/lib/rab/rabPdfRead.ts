/** Baca PDF denah di browser: gambar halaman + teksnya (nama ruangan & tulisan skala). pdfjs dimuat hanya saat dipakai. */
import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface PdfPageImage {
  canvas: HTMLCanvasElement;
  texts: { x: number; y: number; text: string; h: number; vert?: boolean }[];
  /** Piksel per meter dari tulisan "1 : 100" di halaman; null = tidak ada / lebih dari satu skala. */
  px: number | null;
  scale: number | null;
}

export async function openPdf(file: File): Promise<PDFDocumentProxy> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (!pdfjs.GlobalWorkerOptions.workerPort) pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url), { type: 'module' });
  try {
    return await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw new Error('PDF ini berkata sandi. Buka kuncinya dulu, lalu impor lagi.');
    throw new Error('PDF tidak bisa dibaca. Coba simpan ulang, atau impor fotonya.');
  }
}

/** Skala gambar yang tertulis di teks. Dua skala berbeda di satu halaman = tidak dipakai. */
export function scaleFromTexts(texts: string[]): number | null {
  const found = new Set<number>();
  for (const m of texts.join('  ').matchAll(/(?:^|[^\d:.,])1\s*:\s*(\d{2,4})(?![\d.,:])/g)) {
    const n = Number(m[1]);
    if (n >= 20 && n <= 1000) found.add(n);
  }
  return found.size === 1 ? [...found][0] : null;
}

export async function pdfPage(doc: PDFDocumentProxy, n: number, maxPx = 2400): Promise<PdfPageImage> {
  const page = await doc.getPage(n);
  const v1 = page.getViewport({ scale: 1 });
  const k = maxPx / Math.max(v1.width, v1.height);
  const vp = page.getViewport({ scale: k });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: g, viewport: vp }).promise;
  const tc = await page.getTextContent();
  const texts: PdfPageImage['texts'] = [];
  for (const it of tc.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    // Tengah teks di koordinat halaman → piksel.
    const [a, b, , , e, f] = it.transform as number[];
    const L = Math.hypot(a, b) || 1;
    const cx = e + ((a / L) * it.width) / 2 - ((b / L) * it.height) / 2;
    const cy = f + ((b / L) * it.width) / 2 + ((a / L) * it.height) / 2;
    const [x, y] = vp.convertToViewportPoint(cx, cy);
    texts.push({ x, y, text: it.str.trim(), h: it.height * k, ...(Math.abs(b) > Math.abs(a) ? { vert: true } : {}) });
  }
  const scale = scaleFromTexts(tc.items.map((i) => ('str' in i ? i.str : '')));
  // 1 pt = 1/72 inci; 1 m di gambar 1:n = 1/n m di kertas.
  const px = scale ? (k * 72) / 0.0254 / scale : null;
  page.cleanup();
  return { canvas, texts, px, scale };
}

/**
 * Skala dari garis ukur: angka ukuran ("6,00 m", "6000") di tengah garis yang diapit dua tanda ujung.
 * Lebih bisa dipercaya daripada tulisan "1 : 100", yang jadi salah bila PDF dicetak "sesuaikan halaman".
 * null bila kurang dari 3 garis ukur yang sepakat.
 */
export function scaleFromDims(bin: Uint8Array, w: number, h: number, texts: PdfPageImage['texts']): { px: number; n: number } | null {
  const nums = texts.flatMap((t) => {
    const m = t.text.match(/^(\d{1,2}[.,]\d{1,3}|\d{2,5})\s*(mm|cm|m)?$/i);
    return m ? [{ t, v: Number(m[1].replace(',', '.')), dec: /[.,]/.test(m[1]), u: m[2]?.toLowerCase() }] : [];
  });
  const mm = nums.some((q) => !q.dec && !q.u && q.v >= 1500);
  const out: number[] = [];
  for (const { t, v, dec, u } of nums) {
    const m = u === 'mm' ? v / 1000 : u === 'cm' ? v / 100 : u === 'm' || dec ? v : mm ? v / 1000 : v / 100;
    if (m < 0.3 || m > 60) continue;
    // Searah garis ukur (s) dan tegak lurusnya (q).
    const S = t.vert ? h : w;
    const Q = t.vert ? w : h;
    const ink = (s: number, q: number) => s >= 0 && q >= 0 && s < S && q < Q && !!(t.vert ? bin[s * w + q] : bin[q * w + s]);
    const s0 = Math.round(t.vert ? t.y : t.x);
    const q0 = Math.round(t.vert ? t.x : t.y);
    const near = (s: number, q: number) => ink(s, q) || ink(s, q - 1) || ink(s, q + 1);
    const tick = (s: number, q: number) => [-1, 1].every((d) => [-3, -2, -1, 0, 1, 2, 3].some((i) => ink(s + i, q + d * 4) && ink(s + i, q + d * 3)));
    let best: { px: number; off: number } | null = null;
    for (let d = -Math.round(t.h * 2.5); d <= t.h * 2.5; d++) {
      const q = q0 + d;
      const end = (dir: 1 | -1) => {
        let s = s0;
        while (near(s, q)) {
          if (Math.abs(s - s0) > t.h && tick(s, q)) {
            // Tengah tanda ujung, bukan tepi pertamanya.
            let e = s;
            while (tick(e + dir, q)) e += dir;
            return (s + e) / 2;
          }
          s += dir;
        }
        return null;
      };
      const a = end(-1);
      const b = a === null ? null : end(1);
      if (a === null || b === null) continue;
      const off = Math.abs((a + b) / 2 - s0) / (b - a);
      if (off < 0.08 && b - a > 20 && (!best || off < best.off)) best = { px: (b - a) / m, off };
    }
    if (best) out.push(best.px);
  }
  out.sort((x, y) => x - y);
  let hit: number[] = [];
  for (const c of out) {
    const same = out.filter((x) => Math.abs(x / c - 1) < 0.02);
    if (same.length > hit.length) hit = same;
  }
  return hit.length >= 3 && hit.length >= out.length / 2 ? { px: hit[hit.length >> 1], n: hit.length } : null;
}
