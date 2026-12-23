/**
 * Revisi 14 Des: Dinding Tambahan — dinding di luar sisi ruangan tanpa memperbesar dak/lantai ruangan.
 * Update 22 Des: bentuknya bebas (dots berurutan), tiap ruas bisa Dinding Penuh atau Parapet dengan tinggi & penempatan
 * sendiri. Dinding lama (lanjutan lurus satu sisi) tetap dibaca apa adanya.
 * RAB: bata = panjang × tinggi (dinding utuh, tidak berbagi); plester/aci/cat = 2 muka (1 muka bila Dempet Tetangga).
 */
import type { RabExtraWall, RabRoom, WallSide } from '@/types/rab';
import { sideFromTo, type Pt } from './rabGeom';

/** Tinggi bawaan ruas parapet (m). */
export const EXTRA_PARAPET_H = 1;

export interface ExtraWallSeg {
  w: RabExtraWall;
  /** Indeks ruas (titik i → i+1). */
  i: number;
  A: Pt;
  B: Pt;
  kind: WallSide;
  par: boolean;
  h: number;
}

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

const originOf = (poly: Pt[]): Pt => [Math.min(...poly.map((q) => q[0])), Math.min(...poly.map((q) => q[1]))];

/** Titik dunia satu Dinding Tambahan (poly = poligon dunia ruangan, urutan titik sama dengan roomPolyOf). */
export function extraWallPts(w: RabExtraWall, poly: Pt[]): Pt[] {
  if (!poly.length) return [];
  if (w.pts && w.pts.length >= 2) {
    const o = originOf(poly);
    return w.pts.map((q) => [r3(o[0] + q[0]), r3(o[1] + q[1])] as Pt);
  }
  const N = poly.length;
  if (!(n(w.len) > 0) || w.side < 0 || w.side >= N) return [];
  const [ia, ib] = sideFromTo(N, w.side);
  const P = poly[ia];
  const Q = poly[ib];
  const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
  if (!(L > 0.01)) return [];
  const A: Pt = w.at === 'START' ? P : Q;
  const s = ((w.at === 'START' ? -1 : 1) * n(w.len)) / L;
  return [A, [A[0] + s * (Q[0] - P[0]), A[1] + s * (Q[1] - P[1])]];
}

/** Titik dunia → titik tersimpan (relatif kotak pembatas ruangan). */
export function extraWallRel(world: Pt[], poly: Pt[]): [number, number][] {
  const o = originOf(poly);
  return world.map((q) => [r3(q[0] - o[0]), r3(q[1] - o[1])]);
}

const segInfo = (r: RabRoom, w: RabExtraWall, i: number) => {
  const g = w.segs?.[i];
  const par = !!g?.par;
  const k = g?.kind ?? r.sides[w.side];
  const kind: WallSide = !k || k === 'TERBUKA' ? 'LUAR' : k;
  return { par, kind, h: n(g?.h) > 0 ? n(g?.h) : par ? EXTRA_PARAPET_H : Math.max(0, n(w.h) || n(r.height)) };
};

/** Ruas dunia tiap Dinding Tambahan. */
export function extraWallSegs(r: RabRoom, poly: Pt[]): ExtraWallSeg[] {
  const out: ExtraWallSeg[] = [];
  for (const w of r.extra_walls || []) {
    const P = extraWallPts(w, poly);
    for (let i = 0; i + 1 < P.length; i++) {
      if (Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) < 0.01) continue;
      out.push({ w, i, A: P[i], B: P[i + 1], ...segInfo(r, w, i) });
    }
  }
  return out;
}

/** Panjang, tinggi, jenis tiap ruas (tanpa perlu posisi ruangan) — untuk RAB. */
export function extraWallParts(r: RabRoom): { w: RabExtraWall; i: number; len: number; h: number; par: boolean; kind: WallSide }[] {
  return (r.extra_walls || []).flatMap((w) => {
    const P = w.pts && w.pts.length >= 2 ? w.pts : null;
    if (!P) return w.side >= 0 ? [{ w, i: 0, len: Math.max(0, n(w.len)), ...segInfo(r, w, 0) }] : [];
    return P.slice(1).map((q, i) => ({ w, i, len: Math.hypot(q[0] - P[i][0], q[1] - P[i][1]), ...segInfo(r, w, i) }));
  });
}

/**
 * Titik ujung & sudut dinding bata yang tingginya penuh (untuk kolom praktis otomatis): tinggi = ruas penuh tertinggi di
 * titik itu. Ujung/sudut yang hanya dimiliki ruas parapet memakai rangka parapet; dinding beton tidak perlu kolom praktis.
 */
export function extraWallJoints(segs: ExtraWallSeg[]): { x: number; y: number; h: number }[] {
  const out: { x: number; y: number; h: number }[] = [];
  for (const s of segs) {
    if (s.par || s.w.mat === 'BETON') continue;
    for (const p of [s.A, s.B]) {
      const ex = out.find((q) => Math.hypot(q.x - p[0], q.y - p[1]) < 0.05);
      if (ex) ex.h = Math.max(ex.h, s.h);
      else out.push({ x: r3(p[0]), y: r3(p[1]), h: s.h });
    }
  }
  return out;
}

/**
 * Perpanjangan tiap ruas di titik sambungan antar-ruas supaya sisi luar dua ruas bertemu di sudut (½ tebal × tan ½ sudut
 * belok, paling besar ½ tebal × 2). Ujung bebas = 0.
 */
export function extraWallMiter(segs: ExtraWallSeg[], s: ExtraWallSeg, t: number): [number, number] {
  const dir = (g: ExtraWallSeg) => Math.atan2(g.B[1] - g.A[1], g.B[0] - g.A[0]);
  const at = (o: ExtraWallSeg | undefined) => {
    if (!o) return 0;
    const turn = Math.abs(((((dir(o) - dir(s)) * 180) / Math.PI + 540) % 360) - 180);
    return (t / 2) * Math.min(2, Math.tan((Math.min(turn, 178) * Math.PI) / 360));
  };
  const same = segs.filter((g) => g.w.id === s.w.id);
  return [at(same.find((g) => g.i === s.i - 1)), at(same.find((g) => g.i === s.i + 1))];
}

/** Muka atas ruas parapet bata (m²): ikut diplester, diaci & dicat seperti parapet lain. */
export const extraTop = (g: { w: RabExtraWall; len: number; par: boolean }) => (g.par ? g.len * (n(g.w.w) || 0.15) : 0);

/** Kuantitas Dinding Tambahan satu ruangan (m²). */
export function extraWallQty(r: RabRoom): { bata: number; face: number } {
  let bata = 0;
  let face = 0;
  for (const g of extraWallParts(r)) {
    if (g.w.mat === 'BETON') continue; // Revisi 16 Des: dinding beton dihitung terpisah (extraWallBeton)
    const a = g.len * g.h;
    bata += a;
    face += a * (g.kind === 'DEMPET_TETANGGA' ? 1 : 2) + extraTop(g);
  }
  return { bata, face };
}

/** Revisi 16 Des: Dinding Tambahan ber-material BETON (P×L×T) + plester/aci 2 muka + atas. */
export function extraWallBeton(r: RabRoom): { m3: number; face: number; parts: string[] } {
  let m3 = 0;
  let face = 0;
  const parts: string[] = [];
  const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
  for (const g of extraWallParts(r)) {
    if (g.w.mat !== 'BETON') continue;
    const t = n(g.w.w) > 0 ? n(g.w.w) : 0.15;
    m3 += g.len * t * g.h;
    face += g.len * (2 * g.h + t);
    parts.push(`${r.name} dinding tambahan ${f2(g.len)} × ${f2(t)} × ${f2(g.h)} m`);
  }
  return { m3, face, parts };
}
