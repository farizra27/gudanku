/** Alat gambar bersama semua lembar gambar kerja: garis, teks, rantai ukuran, tabel, susunan lembar & kop. */
import type { RabSiteModel, RabWorkSheet } from '@/types/rab';
import { drawFloor, type Prim } from '@/lib/rab/rabPlan';
import { textWidth, type Rgb, type SheetOp } from '@/lib/rab/rabSheetPdf';

export const SCALES = [10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500];

export const INK: Rgb = [15, 23, 42];
export const GREY: Rgb = [100, 116, 139];
export const BLUE: Rgb = [2, 132, 199];
export const hexRgb = (c: string): Rgb => {
  const n = parseInt(c.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const lev = (v: number) => (Math.abs(v) < 0.005 ? '±0,00' : `${v > 0 ? '+' : '-'}${f2(Math.abs(v))}`);
export const cm = (v: number) => String(Math.round(v * 100));

// ---------------------------------------------------------------- satu gambar di lembar

export interface Fig {
  title: string;
  /** Ukuran di kertas (mm) tanpa judul. */
  w: number;
  h: number;
  scale: number | null;
  draw: (x: number, y: number) => SheetOp[];
  note?: string;
}

export const line = (x1: number, y1: number, x2: number, y2: number, w = 0.13, c: Rgb = INK, dash?: number[]): SheetOp => ({ t: 'line', x1, y1, x2, y2, w, c, dash });
export const text = (x: number, y: number, h: number, s: string, o: Partial<Extract<SheetOp, { t: 'text' }>> = {}): SheetOp => ({ t: 'text', x, y, h, s, c: INK, ...o });

/** Garis ukuran mendatar / tegak dengan tanda miring di tiap titik; angka dalam cm. */
export function dimChain(pts: number[], at: number, dir: 'H' | 'V', unit: number, from?: number): SheetOp[] {
  const out: SheetOp[] = [];
  const P = [...pts].sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 0.05);
  if (P.length < 2) return out;
  const seg = (a: number, b: number, c: number, d: number, w = 0.1) => out.push(dir === 'H' ? line(a, b, c, d, w, BLUE) : line(b, a, d, c, w, BLUE));
  seg(P[0], at, P[P.length - 1], at);
  P.forEach((p) => {
    seg(p - 0.8, at + 0.8, p + 0.8, at - 0.8, 0.2);
    if (from != null) seg(p, at + (from > at ? 0.8 : -0.8), p, from, 0.06);
  });
  for (let i = 0; i + 1 < P.length; i++) {
    const L = P[i + 1] - P[i];
    const s = cm(L / unit);
    const h = Math.min(1.8, L / (s.length * 0.9));
    if (h < 0.9) continue;
    const m = (P[i] + P[i + 1]) / 2;
    out.push(dir === 'H' ? text(m, at - 0.7, h, s, { align: 'C', c: BLUE }) : text(at - 0.7, m, h, s, { align: 'C', c: BLUE, rot: -90 }));
  }
  return out;
}

/** Tanda elevasi: segitiga + tinggi + keterangan, garis putus-putus ke arah gambar. */
export function levelMark(x0: number, x1: number, y: number, v: number, label: string): SheetOp[] {
  return [
    line(x0, y, x1, y, 0.08, GREY, [2, 1]),
    { t: 'poly', pts: [[x1 + 1, y], [x1 + 3, y - 2], [x1 - 1, y - 2]], w: 0.13, c: INK, closed: true },
    text(x1 + 4, y - 0.4, 2, lev(v), { bold: true }),
    text(x1 + 4, y + 2.2, 1.5, label, { c: GREY, max: 21 }),
  ];
}

export const PLAN_W: Partial<Record<Prim['layer'], number>> = { DINDING: 0.3, PINTU: 0.18, JENDELA: 0.18, DIMENSI: 0.09, AS: 0.09, FURNITUR: 0.09, KABEL: 0.13, LISTRIK: 0.18 };
export function primOps(prims: Prim[], X: (x: number) => number, Y: (y: number) => number, k: number, color: (p: Prim) => Rgb): SheetOp[] {
  const out: SheetOp[] = [];
  for (const p of prims) {
    const c = color(p);
    const w = (PLAN_W[p.layer] ?? 0.13) * (p.k === 'L' && p.w ? Math.max(0.6, p.w) : 1);
    if (p.k === 'L') out.push(line(X(p.x1), Y(p.y1), X(p.x2), Y(p.y2), w, c));
    else if (p.k === 'A') {
      const n = Math.max(8, Math.ceil(Math.abs(p.a1 - p.a0) / 10));
      out.push({ t: 'poly', pts: Array.from({ length: n + 1 }, (_, i): [number, number] => { const a = ((p.a0 + ((p.a1 - p.a0) * i) / n) * Math.PI) / 180; return [X(p.cx + p.r * Math.cos(a)), Y(p.cy + p.r * Math.sin(a))]; }), w, c });
    } else {
      const h = Math.max(1.1, Math.min(3, p.h * k * 0.72));
      const a = ((p.rot || 0) * Math.PI) / 180;
      out.push(text(X(p.x) - Math.sin(a) * h * 0.45, Y(p.y) + Math.cos(a) * h * 0.45, h, p.text, { align: 'C', rot: p.rot, c }));
    }
  }
  return out;
}

export function wrap(s: string, w: number, h: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const p of s.split(' ')) {
    const n = cur ? `${cur} ${p}` : p;
    if (cur && textWidth(n, h) > w) {
      out.push(cur);
      cur = p;
    } else cur = n;
  }
  if (cur) out.push(cur);
  return out;
}

// ---------------------------------------------------------------- susunan lembar

export const PAPER = { A3: { w: 420, h: 297, kop: 62 }, A4: { w: 297, h: 210, kop: 50 } } as const;
export const EDGE = 8;
export const GAP = 10;
export const TITLE_H = 11;

export const usable = (p: keyof typeof PAPER) => ({ w: PAPER[p].w - EDGE * 2 - PAPER[p].kop - 8, h: PAPER[p].h - EDGE * 2 - 8 });

/** Skala terbesar (gambar paling besar) yang tiap gambarnya masih muat di satu lembar. */
export function fitScale(make: (s: number) => Fig[], paper: keyof typeof PAPER, from: number, fixed?: number): { figs: Fig[]; scale: number } {
  const U = usable(paper);
  let last: { figs: Fig[]; scale: number } | null = null;
  for (const s of SCALES.filter((v) => v >= (fixed ?? from))) {
    const figs = make(s);
    last = { figs, scale: s };
    if (figs.every((g) => g.w <= U.w && g.h + (g.title ? TITLE_H : 0) <= U.h)) return last;
  }
  return last ?? { figs: [], scale: from };
}

export interface Sheet {
  title: string;
  scales: number[];
  ops: SheetOp[];
}
/** Susun gambar dari kiri ke kanan, lalu baris berikutnya, lalu lembar berikutnya. */
export function pack(title: string, figs: Fig[], paper: keyof typeof PAPER): Sheet[] {
  const U = usable(paper);
  const pages: { f: Fig; x: number; y: number }[][] = [];
  let cur: { f: Fig; x: number; y: number }[] = [];
  let [x, y, row] = [0, 0, 0];
  const H = (g: Fig) => g.h + (g.title ? TITLE_H : 0);
  for (const g of figs) {
    if (x > 0 && x + g.w > U.w + 0.01) [x, y, row] = [0, y + row + GAP * 0.6, 0];
    if (cur.length && y + H(g) > U.h + 0.01) {
      pages.push(cur);
      cur = [];
      [x, y, row] = [0, 0, 0];
    }
    cur.push({ f: g, x, y });
    x += g.w + GAP;
    row = Math.max(row, H(g));
  }
  if (cur.length) pages.push(cur);
  return pages.map((p, i) => {
    const [w, h] = [Math.max(...p.map((q) => q.x + q.f.w)), Math.max(...p.map((q) => q.y + H(q.f)))];
    const [ox, oy] = [EDGE + 4 + Math.max(0, (U.w - w) / 2), EDGE + 4 + Math.max(0, (U.h - h) / 2)];
    const ops: SheetOp[] = [];
    for (const q of p) {
      ops.push(...q.f.draw(ox + q.x, oy + q.y));
      if (!q.f.title) continue;
      const [cx, ty] = [ox + q.x + q.f.w / 2, oy + q.y + q.f.h + 5];
      const tw = Math.max(textWidth(q.f.title, 3, true), 26);
      ops.push(text(cx, ty, 3, q.f.title, { bold: true, align: 'C' }), line(cx - tw / 2 - 2, ty + 1.4, cx + tw / 2 + 2, ty + 1.4, 0.35));
      if (q.f.scale) ops.push(text(cx, ty + 4.6, 1.9, `Skala 1 : ${q.f.scale}`, { align: 'C' }));
    }
    return { title: pages.length > 1 ? `${title} (${i + 1}/${pages.length})` : title, scales: [...new Set(p.map((q) => q.f.scale).filter((s): s is number => !!s))], ops };
  });
}

/** Bingkai & kop di sisi kanan lembar. */
export function kop(paper: keyof typeof PAPER, s: Sheet, no: number, total: number, name: string, ws: RabWorkSheet, date: string, code?: string): SheetOp[] {
  const P = PAPER[paper];
  const [x0, y0, x1, y1] = [EDGE, EDGE, P.w - EDGE, P.h - EDGE];
  const kx = x1 - P.kop;
  const ops: SheetOp[] = [
    { t: 'poly', pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], w: 0.6, c: INK, closed: true },
    line(kx, y0, kx, y1, 0.6),
  ];
  const W = P.kop - 6;
  let y = y0;
  const cell = (label: string, val: string, h: number, big = 2.4, bold = true, lines = 2) => {
    ops.push(text(kx + 3, y + 4, 1.5, label, { c: GREY }));
    wrap(val || '-', W, big).slice(0, lines).forEach((t, i) => ops.push(text(kx + 3, y + 6.4 + big + i * big * 1.55, big, t, { bold, max: W })));
    y += h;
    ops.push(line(kx, y, x1, y, 0.25));
  };
  ops.push(text(kx + P.kop / 2, y + 9, 3.6, ws.company || 'GAMBAR KERJA', { bold: true, align: 'C', max: W }));
  if (ws.company) ops.push(text(kx + P.kop / 2, y + 14, 1.8, 'GAMBAR KERJA', { align: 'C', c: GREY }));
  y += 18;
  ops.push(line(kx, y, x1, y, 0.25));
  const small = paper === 'A4';
  cell('NAMA PROYEK', name, small ? 20 : 24, small ? 2.4 : 3, true, 3);
  cell('PEMILIK', ws.owner || '', small ? 13 : 16);
  cell('LOKASI', ws.location || '', small ? 16 : 20, 2, false, 3);
  // Ruang kosong untuk catatan / revisi.
  const foot = small ? 92 : 112;
  ops.push(text(kx + 3, y + 4, 1.5, 'CATATAN', { c: GREY }));
  ['Semua ukuran dalam cm, elevasi dalam m.', 'Ukuran di lapangan diperiksa ulang', 'sebelum pekerjaan dimulai.'].forEach((t, i) => ops.push(text(kx + 3, y + 7.6 + i * 2.8, 1.6, t, { max: W })));
  y = y1 - foot;
  ops.push(line(kx, y, x1, y, 0.25));
  // Tanda tangan ahli tiap bidang, lalu status & revisi, tepat di atas judul gambar.
  const [hs, ht] = small ? [8, 11] : [13, 26];
  const third = P.kop / 3;
  ops.push(line(kx, y - hs, x1, y - hs, 0.25), line(kx, y - hs - ht, x1, y - hs - ht, 0.25));
  ([['ARSITEK', ws.sign_ars], ['STRUKTUR', ws.sign_str], ['MEP', ws.sign_mep]] as const).forEach(([l, v], i) => {
    if (i) ops.push(line(kx + third * i, y - hs - ht, kx + third * i, y - hs, 0.25));
    ops.push(text(kx + third * i + third / 2, y - hs - ht + (small ? 2.6 : 3.6), small ? 1.2 : 1.5, l, { c: GREY, align: 'C' }), text(kx + third * i + third / 2, y - hs - 1.4, small ? 1.4 : 1.7, v || '', { align: 'C', max: third - 2 }));
  });
  ops.push(line(kx + P.kop / 2, y - hs, kx + P.kop / 2, y, 0.25));
  ([['STATUS', ws.status || 'DRAF'], ['REVISI', ws.rev || '0']] as const).forEach(([l, v], i) => ops.push(text(kx + (P.kop / 2) * i + 3, y - hs + (small ? 2.6 : 4), small ? 1.2 : 1.5, l, { c: GREY }), text(kx + (P.kop / 2) * i + 3, y - 1.6, small ? 1.9 : 2.4, v, { bold: true, max: P.kop / 2 - 5 })));
  cell('JUDUL GAMBAR', s.title, small ? 20 : 24, small ? 2.6 : 3.2, true, 3);
  cell('SKALA', s.scales.length ? s.scales.map((v) => `1 : ${v}`).join(', ') : '-', small ? 13 : 15);
  cell('TANGGAL', date, small ? 13 : 15, 2.2, false);
  const half = P.kop / 2;
  const h2 = small ? 22 : 28;
  ops.push(text(kx + 3, y + 4, 1.5, 'DIGAMBAR', { c: GREY }), text(kx + half + 3, y + 4, 1.5, 'DIPERIKSA', { c: GREY }));
  ops.push(text(kx + 3, y + h2 - 3, 1.9, ws.drawn || '', { max: half - 6 }), text(kx + half + 3, y + h2 - 3, 1.9, ws.checked || '', { max: half - 6 }));
  ops.push(line(kx + half, y, kx + half, y + h2, 0.25));
  y += h2;
  ops.push(line(kx, y, x1, y, 0.25));
  const nh = small ? 4.2 : 5.2;
  ops.push(text(kx + 3, y + 4, 1.5, 'NO. GAMBAR', { c: GREY }), text(kx + half + 3, y + 4, 1.5, 'NO. LEMBAR', { c: GREY }), line(kx + half, y, kx + half, y1, 0.25));
  ops.push(text(kx + half / 2, y1 - (small ? 7 : 9), nh, code ?? '-', { bold: true, align: 'C', max: half - 4 }), text(kx + half * 1.5, y1 - (small ? 7 : 9), nh, `${String(no).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, { bold: true, align: 'C', max: half - 4 }));
  return ops;
}


// ---------------------------------------------------------------- tabel

export interface Col {
  s: string;
  /** Lebar relatif. */
  w: number;
  a?: 'L' | 'C' | 'R';
  bold?: boolean;
}
/** Isi sel: teks, atau teks berwarna (mis. AMAN / KURANG). */
export type Cell = string | { s: string; c?: Rgb; bold?: boolean };
export type Row = Cell[] | { head: string };
export const OK_C: Rgb = [4, 120, 87];
export const BAD_C: Rgb = [185, 28, 28];

/** Tabel bergaris selebar `w` mm. Dipecah menjadi beberapa gambar bila lebih tinggi dari `maxH`. */
export function tableFigs(cols: Col[], rows: Row[], o: { w: number; maxH: number; title?: string; foot?: string[]; th?: number; fill?: boolean }): Fig[] {
  const th = o.th ?? 2;
  const lh = th * 1.65;
  const sum = cols.reduce((a, c) => a + c.w, 0);
  const W = cols.map((c) => (c.w / sum) * o.w);
  const X = W.map((_, i) => W.slice(0, i).reduce((a, b) => a + b, 0));
  const cap = o.title ? th * 1.25 + 4 : 0;
  const heads = cols.map((c, i) => wrap(c.s, W[i] - 2.4, th * 0.9));
  const headH = Math.max(...heads.map((h) => h.length)) * lh * 0.95 + th * 1.2;
  const body = rows.map((r) => {
    if (!Array.isArray(r)) return { head: r.head, cells: [] as { l: string[]; c?: Rgb; bold?: boolean }[], h: lh + th * 0.9 };
    const cells = r.map((q, i) => { const v = typeof q === 'string' ? { s: q } : q; return { ...v, l: v.s.split('\n').flatMap((s) => wrap(s, W[i] - 2.4, th)) }; });
    return { head: null, cells, h: Math.max(1, ...cells.map((c) => c.l.length)) * lh + th * 1.05 };
  });
  const foot = (o.foot || []).flatMap((s) => wrap(s, o.w, th * 0.9));
  const footH = foot.length ? foot.length * lh + th : 0;
  const parts: (typeof body)[] = [[]];
  let h = cap + headH;
  body.forEach((r, i) => {
    const last = i === body.length - 1;
    // Judul kelompok tidak ditinggal sendirian di dasar lembar.
    const need = r.h + (r.head != null && body[i + 1] ? body[i + 1].h : 0) + (last ? footH : 0);
    if (parts[parts.length - 1].length && h + need > o.maxH) {
      parts.push([]);
      h = cap + headH;
    }
    parts[parts.length - 1].push(r);
    h += r.h;
  });
  return parts.map((rs, pi): Fig => {
    const last = pi === parts.length - 1;
    const real = cap + headH + rs.reduce((a, r) => a + r.h, 0) + (last ? footH : 0);
    return {
      title: '',
      scale: null,
      w: o.w,
      h: o.fill ? Math.max(o.maxH, real) : real,
      draw: (x, y0) => {
        const ops: SheetOp[] = [];
        if (o.title) ops.push(text(x, y0 + th * 1.25, th * 1.25, parts.length > 1 ? `${o.title} (${pi + 1}/${parts.length})` : o.title, { bold: true }));
        const y = y0 + cap;
        ops.push({ t: 'poly', pts: [[x, y], [x + o.w, y], [x + o.w, y + headH], [x, y + headH]], w: 0.25, c: INK, closed: true, fill: [241, 245, 249] });
        heads.forEach((l, i) => l.forEach((s, j) => ops.push(text(x + X[i] + W[i] / 2, y + headH / 2 + (j - (l.length - 1) / 2) * lh * 0.95 + th * 0.42, th * 0.9, s, { bold: true, align: 'C' }))));
        let cy = y + headH;
        for (const r of rs) {
          if (r.head != null) {
            ops.push({ t: 'poly', pts: [[x, cy], [x + o.w, cy], [x + o.w, cy + r.h], [x, cy + r.h]], w: 0.13, c: INK, closed: true, fill: [226, 232, 240] }, text(x + 1.4, cy + r.h / 2 + th * 0.45, th, r.head, { bold: true, max: o.w - 3 }));
          } else {
            r.cells.forEach((c, i) => c.l.forEach((s, j) => {
              const a = cols[i].a ?? 'L';
              ops.push(text(x + X[i] + (a === 'C' ? W[i] / 2 : a === 'R' ? W[i] - 1.3 : 1.3), cy + r.h / 2 + (j - (c.l.length - 1) / 2) * lh + th * 0.48, th, s, { align: a, bold: c.bold ?? cols[i].bold, c: c.c ?? INK }));
            }));
            for (const v of X.slice(1)) ops.push(line(x + v, cy, x + v, cy + r.h, 0.1));
            ops.push(line(x, cy + r.h, x + o.w, cy + r.h, 0.1));
          }
          cy += r.h;
        }
        ops.push(line(x, y, x, cy, 0.25), line(x + o.w, y, x + o.w, cy, 0.25), line(x, cy, x + o.w, cy, 0.25));
        if (last) foot.forEach((s, i) => ops.push(text(x, cy + th * 1.2 + (i + 0.4) * lh, th * 0.9, s, { c: GREY })));
        return ops;
      },
    };
  });
}

// ---------------------------------------------------------------- keterangan & catatan

export interface Key {
  /** Gambar contoh di kotak 12 × 5 mm; (x, y) = tengah kiri. */
  sym: (x: number, y: number) => SheetOp[];
  s: string;
  sub?: string;
}
export const keyLine = (c: Rgb, w = 0.4, dash?: number[]): Key['sym'] => (x, y) => [line(x, y, x + 11, y, w, c, dash)];
export const keyBox = (fill: Rgb, c: Rgb = INK): Key['sym'] => (x, y) => [{ t: 'poly', pts: [[x, y - 2], [x + 11, y - 2], [x + 11, y + 2], [x, y + 2]], w: 0.13, c, closed: true, fill }];
export const keyText = (s: string, c: Rgb = INK): Key['sym'] => (x, y) => [text(x + 5.5, y + 0.9, 2.1, s, { bold: true, align: 'C', c, max: 13 })];

/** Daftar keterangan simbol (dan catatan di bawahnya) di samping gambar. */
export function legendFig(keys: Key[], o: { w?: number; notes?: string[]; title?: string } = {}): Fig {
  const w = o.w ?? 74;
  const rows = keys.map((k) => ({ k, l: wrap(k.s, w - 15, 1.9), sub: k.sub ? wrap(k.sub, w - 15, 1.6) : [] }));
  const hs = rows.map((r) => Math.max(6.5, r.l.length * 3.1 + r.sub.length * 2.7 + 2.6));
  const notes = (o.notes || []).map((s) => wrap(s, w - 3, 1.7));
  const H = 7 + hs.reduce((a, b) => a + b, 0) + (notes.length ? 6 + notes.reduce((a, n) => a + n.length * 2.8 + 0.8, 0) : 0);
  return {
    title: '', scale: null, w, h: H,
    draw: (x, y) => {
      const ops: SheetOp[] = keys.length ? [text(x, y + 3.4, 2.4, o.title ?? 'Keterangan', { bold: true })] : [];
      let cy = y + 7;
      rows.forEach((r, i) => {
        const n = r.l.length * 3.1 + r.sub.length * 2.7;
        ops.push(...r.k.sym(x + 0.5, cy + hs[i] / 2));
        let ty = cy + (hs[i] - n) / 2 + 2.4;
        for (const s of r.l) { ops.push(text(x + 14, ty, 1.9, s)); ty += 3.1; }
        for (const s of r.sub) { ops.push(text(x + 14, ty - 0.2, 1.6, s, { c: GREY })); ty += 2.7; }
        cy += hs[i];
      });
      if (notes.length) {
        ops.push(text(x, cy + 3.6, 2, 'Catatan', { bold: true }));
        cy += 6;
        for (const n of notes) {
          n.forEach((s, j) => ops.push(text(x + (j ? 2 : 0), cy + 1.7 + j * 2.8, 1.7, (j ? '' : '- ') + s, { c: GREY })));
          cy += n.length * 2.8 + 0.8;
        }
      }
      return ops;
    },
  };
}
/** Gambar + keterangannya di lembar yang sama. */
export const beside = (a: Fig, l: Fig | null, gap = 8): Fig => (l ? { ...a, w: a.w + gap + l.w, h: Math.max(a.h, l.h), draw: (x, y) => [...a.draw(x, y), ...l.draw(x + a.w + gap, y)] } : a);

// ---------------------------------------------------------------- denah dasar + isian

export interface PlanT {
  X: (v: number) => number;
  Y: (v: number) => number;
  /** mm kertas per meter. */
  k: number;
}
export type Box = { x0: number; y0: number; x1: number; y1: number };
export const boxOf = (pts: readonly (readonly [number, number])[]): Box => pts.reduce((b, p) => ({ x0: Math.min(b.x0, p[0]), y0: Math.min(b.y0, p[1]), x1: Math.max(b.x1, p[0]), y1: Math.max(b.y1, p[1]) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
export const grow = (b: Box, d: number): Box => ({ x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d });

/** Satu gambar denah: batas dunia → kertas, isinya digambar oleh `over`. `m` = ruang tepi di kertas (mm). */
export function worldFig(title: string, box: Box, scale: number, over: (t: PlanT) => SheetOp[], m: { l?: number; t?: number; r?: number; b?: number } = {}): Fig {
  const k = 1000 / scale;
  const [l, t] = [m.l ?? 2, m.t ?? 2];
  return {
    title, scale,
    w: (box.x1 - box.x0) * k + l + (m.r ?? 2),
    h: (box.y1 - box.y0) * k + t + (m.b ?? 2),
    draw: (x, y) => over({ X: (v) => x + l + (v - box.x0) * k, Y: (v) => y + t + (v - box.y0) * k, k }),
  };
}

/** Batasi gambar ke kotak dunia; tutup dengan `{ t: 'clip', box: null }`. */
export const clipTo = (T: PlanT, b: Box): SheetOp => ({ t: 'clip', box: { x: T.X(b.x0), y: T.Y(b.y0), w: (b.x1 - b.x0) * T.k, h: (b.y1 - b.y0) * T.k } });
export const polyOp = (T: PlanT, pts: readonly (readonly [number, number])[], w: number, c: Rgb, fill?: Rgb, closed = true): SheetOp => ({ t: 'poly', pts: pts.map((p): [number, number] => [T.X(p[0]), T.Y(p[1])]), w, c, closed, fill });
export const circleOp = (x: number, y: number, r: number, w: number, c: Rgb, fill?: Rgb): SheetOp => ({ t: 'poly', pts: Array.from({ length: 24 }, (_, i): [number, number] => [x + r * Math.cos((i * Math.PI) / 12), y + r * Math.sin((i * Math.PI) / 12)]), w, c, closed: true, fill });
/** Teks di atas latar putih supaya terbaca di atas garis. */
export function tag(x: number, y: number, h: number, s: string, o: { c?: Rgb; bold?: boolean; box?: boolean; fill?: Rgb } = {}): SheetOp[] {
  const w = textWidth(s, h, o.bold) + h * 0.8;
  return [
    { t: 'poly', pts: [[x - w / 2, y - h * 0.9], [x + w / 2, y - h * 0.9], [x + w / 2, y + h * 0.75], [x - w / 2, y + h * 0.75]], w: o.box ? 0.13 : 0, c: o.box ? (o.c ?? INK) : (o.fill ?? [255, 255, 255]), closed: true, fill: o.fill ?? [255, 255, 255] },
    text(x, y + h * 0.45, h, s, { align: 'C', c: o.c ?? INK, bold: o.bold }),
  ];
}
/** Beberapa baris teks di tengah satu titik, dikecilkan supaya muat di lebar `max` mm. */
export function label(x: number, y: number, lines: { s: string; h: number; bold?: boolean; c?: Rgb }[], max: number): SheetOp[] {
  const ls = lines.filter((l) => l.s).map((l) => ({ ...l, h: Math.max(1, Math.min(l.h, (l.h * max) / Math.max(0.1, textWidth(l.s, l.h, l.bold)))) }));
  const H = ls.reduce((a, l) => a + l.h * 1.6, 0);
  let cy = y - H / 2;
  return ls.flatMap((l) => { cy += l.h * 1.6; return tag(x, cy - l.h * 0.8, l.h, l.s, { bold: l.bold, c: l.c }); });
}
export function arrow(x1: number, y1: number, x2: number, y2: number, w: number, c: Rgb, head = 2): SheetOp[] {
  const L = Math.hypot(x2 - x1, y2 - y1) || 1;
  const [ux, uy] = [(x2 - x1) / L, (y2 - y1) / L];
  return [line(x1, y1, x2 - ux * head * 0.8, y2 - uy * head * 0.8, w, c), { t: 'poly', pts: [[x2, y2], [x2 - ux * head - uy * head * 0.32, y2 - uy * head + ux * head * 0.32], [x2 - ux * head + uy * head * 0.32, y2 - uy * head - ux * head * 0.32]], w: 0, c, closed: true, fill: c }];
}
/** Potong ruas garis dengan poligon; hasil = ruas yang di dalam. */
export function clipLine(poly: readonly (readonly [number, number])[], A: [number, number], B: [number, number]): [[number, number], [number, number]][] {
  const ts: number[] = [];
  const [dx, dy] = [B[0] - A[0], B[1] - A[1]];
  for (let i = 0; i < poly.length; i++) {
    const [p, q] = [poly[i], poly[(i + 1) % poly.length]];
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
    const s1 = dx * (p[1] - A[1]) - dy * (p[0] - A[0]);
    const s2 = dx * (q[1] - A[1]) - dy * (q[0] - A[0]);
    if (s1 > 0 === s2 > 0) continue;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    ts.push(((p[0] - A[0]) * ey - (p[1] - A[1]) * ex) / den);
  }
  ts.sort((a, b) => a - b);
  const at = (t: number): [number, number] => [A[0] + dx * t, A[1] + dy * t];
  const out: [[number, number], [number, number]][] = [];
  for (let i = 0; i + 1 < ts.length; i += 2) {
    const [a, b] = [Math.max(0, ts[i]), Math.min(1, ts[i + 1])];
    if (b - a > 1e-6) out.push([at(a), at(b)]);
  }
  return out;
}

const PLAN_LAYERS = new Set<Prim['layer']>(['DINDING', 'PINTU', 'JENDELA', 'TANGGA']);
export const SOFT: Rgb = [148, 163, 184];
/** Dinding, bukaan & tangga satu lantai sebagai alas abu-abu (tanpa teks). */
export function basePlan(site: RabSiteModel, floor: number, layers = PLAN_LAYERS): { prims: Prim[]; box: Box } {
  const prims = drawFloor(site, floor, { stairInd: false, stairLabel: null }).prims.filter((p) => layers.has(p.layer) && p.k !== 'T');
  return { prims, box: primBox(prims) };
}
export function primBox(prims: Prim[]): Box {
  return boxOf(prims.flatMap((p): [number, number][] => (p.k === 'L' ? [[p.x1, p.y1], [p.x2, p.y2]] : p.k === 'A' ? [[p.cx - p.r, p.cy - p.r], [p.cx + p.r, p.cy + p.r]] : [[p.x, p.y]])));
}
export const baseOps = (T: PlanT, prims: Prim[], c: Rgb = SOFT) => primOps(prims, T.X, T.Y, T.k, () => c);
export const num2 = (v: number, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('id-ID', { maximumFractionDigits: d });
