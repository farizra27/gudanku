/**
 * Batch 20: penulis PDF lembar gambar kerja (vektor, tanpa pustaka). Semua koordinat dalam milimeter kertas, titik (0,0)
 * di kiri atas, sehingga ukuran di kertas tepat sesuai skalanya. Font Helvetica (biasa & tebal), gambar RGB terkompresi.
 */
export type Rgb = [number, number, number];
export type SheetOp =
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; w: number; c: Rgb; dash?: number[] }
  | { t: 'poly'; pts: [number, number][]; w: number; c: Rgb; closed?: boolean; fill?: Rgb }
  /** Penampang: warna dasar + arsir miring berjarak `gap` mm (0 = tanpa arsir). */
  | { t: 'hatch'; loops: [number, number][][]; fill: Rgb; gap: number; c: Rgb; w: number }
  | { t: 'text'; x: number; y: number; h: number; s: string; c: Rgb; bold?: boolean; align?: 'L' | 'C' | 'R'; rot?: number; max?: number }
  | { t: 'img'; x: number; y: number; w: number; h: number; pw: number; ph: number; data: Uint8Array }
  /** Batch 26: foto JPEG (warna RGB) dipasang apa adanya. */
  | { t: 'jpg'; x: number; y: number; w: number; h: number; pw: number; ph: number; data: Uint8Array }
  /** Batasi gambar berikutnya di dalam kotak; `null` = selesai. */
  | { t: 'clip'; box: { x: number; y: number; w: number; h: number } | null };
export interface SheetPage {
  /** Ukuran kertas (mm). */
  w: number;
  h: number;
  ops: SheetOp[];
}

const MM = 72 / 25.4;
// Lebar huruf Helvetica (per 1000), kode 32–126.
const WID = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
export const textWidth = (s: string, h: number, bold = false) => {
  let w = 0;
  for (const ch of s) w += WID[ch.charCodeAt(0) - 32] ?? 556;
  return ((w / 1000) * h * (bold ? 1.06 : 1)) / 0.72;
};
/** `h` = tinggi huruf besar (mm); ukuran font Helvetica = tinggi huruf besar ÷ 0,72. */
const fontPt = (h: number) => (h / 0.72) * MM;

/** Karakter di luar WinAnsi diganti padanan terdekat. */
const ansi = (s: string) =>
  s
    .replace(/[–—−]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/→/g, '>')
    .replace(/Ø/g, '\xd8')
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '?')
    .replace(/[\\()]/g, (m) => '\\' + m);

const f = (v: number) => (Math.round(v * 1000) / 1000).toString();
const rgb = (c: Rgb) => c.map((v) => f(v / 255)).join(' ');

async function deflate(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function buildSheetPdf(pages: SheetPage[], title: string, mono = false): Promise<Uint8Array> {
  const enc = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 255);
  const objs: Uint8Array[][] = [];
  const add = (...p: (string | Uint8Array)[]) => objs.push(p.map((x) => (typeof x === 'string' ? enc(x) : x)));
  const stream = async (dict: string, raw: Uint8Array) => {
    const z = await deflate(raw);
    const d = z ?? raw;
    return add(`<< ${dict}${z ? ' /Filter /FlateDecode' : ''} /Length ${d.length} >>\nstream\n`, d, '\nendstream');
  };
  const ink = (c: Rgb): Rgb => {
    if (!mono) return c;
    const g = Math.round(c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11);
    return [g, g, g];
  };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  for (const pg of pages) {
    const X = (x: number) => f(x * MM);
    const Y = (y: number) => f((pg.h - y) * MM);
    const c: string[] = ['1 J 1 j'];
    const imgs: number[] = [];
    let depth = 0;
    for (const o of pg.ops) {
      if (o.t === 'line') {
        const col = ink(o.c);
        c.push(`${rgb(mono && !o.dash && o.w > 0.1 ? [0, 0, 0] : col)} RG ${f(o.w * MM)} w [${(o.dash || []).map((v) => f(v * MM)).join(' ')}] 0 d ${X(o.x1)} ${Y(o.y1)} m ${X(o.x2)} ${Y(o.y2)} l S`);
      } else if (o.t === 'poly') {
        c.push(`${o.fill ? `${rgb(ink(o.fill))} rg ` : ''}${rgb(ink(o.c))} RG ${f(o.w * MM)} w [] 0 d ${o.pts.map((p, i) => `${X(p[0])} ${Y(p[1])} ${i ? 'l' : 'm'}`).join(' ')} ${o.fill ? (o.w > 0 ? 'b' : 'f') : o.closed ? 's' : 'S'}`);
      } else if (o.t === 'hatch') {
        const path = o.loops.map((l) => l.map((p, i) => `${X(p[0])} ${Y(p[1])} ${i ? 'l' : 'm'}`).join(' ') + ' h').join(' ');
        c.push(`${rgb(ink(o.fill))} rg ${path} f*`);
        if (o.gap > 0) {
          const xs = o.loops.flat().map((p) => p[0]);
          const ys = o.loops.flat().map((p) => p[1]);
          const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
          const g = o.gap * Math.SQRT2;
          const ls: string[] = [];
          // Garis x + y = k, seragam di seluruh lembar supaya arsir antar potongan dinding menyambung.
          for (let k = Math.ceil((x0 + y0) / g) * g; k < x1 + y1; k += g) ls.push(`${X(k - y0)} ${Y(y0)} m ${X(k - y1)} ${Y(y1)} l`);
          if (ls.length) c.push(`q ${path} W* n ${rgb(ink(o.c))} RG ${f(o.w * MM)} w [] 0 d ${ls.join(' ')} S Q`);
        }
      } else if (o.t === 'text') {
        const s = o.s;
        let h = o.h;
        const w0 = textWidth(s, h, o.bold);
        if (o.max && w0 > o.max) h *= o.max / w0;
        const w = textWidth(s, h, o.bold);
        const off = o.align === 'C' ? w / 2 : o.align === 'R' ? w : 0;
        const a = ((o.rot || 0) * Math.PI) / 180;
        // Putaran searah jarum jam di kertas; garis dasar huruf di (x, y).
        const [cs, sn] = [Math.cos(-a), Math.sin(-a)];
        c.push(`${rgb(mono ? [0, 0, 0] : o.c)} rg BT /${o.bold ? 'F2' : 'F1'} ${f(fontPt(h))} Tf ${f(cs)} ${f(sn)} ${f(-sn)} ${f(cs)} ${X(o.x - off * Math.cos(a))} ${Y(o.y - off * Math.sin(a))} Tm (${ansi(s)}) Tj ET`);
      } else if (o.t === 'img') {
        // Dibaca sekali saja: isometri membuat pikselnya saat diminta.
        const src = o.data;
        let data = src;
        if (mono) {
          data = new Uint8Array(src.length);
          for (let i = 0; i < data.length; i += 3) data[i] = data[i + 1] = data[i + 2] = Math.round(src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11);
        }
        const id = await stream(`/Type /XObject /Subtype /Image /Width ${o.pw} /Height ${o.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Interpolate true`, data);
        imgs.push(id);
        c.push(`q ${f(o.w * MM)} 0 0 ${f(o.h * MM)} ${X(o.x)} ${Y(o.y + o.h)} cm /I${id} Do Q`);
      } else if (o.t === 'jpg') {
        const id = add(`<< /Type /XObject /Subtype /Image /Width ${o.pw} /Height ${o.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${o.data.length} >>\nstream\n`, o.data, '\nendstream');
        imgs.push(id);
        c.push(`q ${f(o.w * MM)} 0 0 ${f(o.h * MM)} ${X(o.x)} ${Y(o.y + o.h)} cm /I${id} Do Q`);
      } else if (o.box) {
        c.push(`q ${X(o.box.x)} ${Y(o.box.y + o.box.h)} ${f(o.box.w * MM)} ${f(o.box.h * MM)} re W n`);
        depth++;
      } else if (depth > 0) {
        c.push('Q');
        depth--;
      }
    }
    while (depth-- > 0) c.push('Q');
    const cid = await stream('', enc(c.join('\n')));
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(pg.w * MM)} ${f(pg.h * MM)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${imgs.length ? ` /XObject << ${imgs.map((i) => `/I${i} ${i} 0 R`).join(' ')} >>` : ''} >> /Contents ${cid} 0 R >>`));
  }
  objs[1] = [enc(`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((i) => `${i} 0 R`).join(' ')}] >>`)];
  const out: Uint8Array[] = [enc('%PDF-1.4\n')];
  let len = out[0].length;
  const put = (b: Uint8Array) => {
    out.push(b);
    len += b.length;
  };
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(len);
    put(enc(`${i + 1} 0 obj\n`));
    o.forEach(put);
    put(enc('\nendobj\n'));
  });
  const xref = len;
  put(enc(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((v) => `${String(v).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (${ansi(title)}) >> >>\nstartxref\n${xref}\n%%EOF`));
  const all = new Uint8Array(len);
  let p = 0;
  for (const b of out) {
    all.set(b, p);
    p += b.length;
  }
  return all;
}
