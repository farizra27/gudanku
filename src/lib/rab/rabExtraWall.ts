/**
 * Revisi 14 Des: Dinding Tambahan — dinding yang melanjutkan satu sisi ruangan (mis. sisi A-J diperpanjang)
 * tanpa memperbesar dak/lantai ruangan. Jenis dinding mengikuti penempatan sisi tersebut.
 * RAB: bata = panjang × tinggi (dinding utuh, tidak berbagi); plester/aci/cat = 2 muka (1 muka bila Dempet Tetangga).
 */
import type { RabExtraWall, RabRoom, WallSide } from '@/types/rab';
import { sideFromTo, type Pt } from './rabGeom';

export interface ExtraWallSeg {
  w: RabExtraWall;
  A: Pt;
  B: Pt;
  kind: WallSide;
}

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export const extraWallKind = (r: RabRoom, side: number): WallSide => {
  const k = r.sides[side];
  return !k || k === 'TERBUKA' ? 'LUAR' : k;
};

/** Ruas dunia tiap Dinding Tambahan (poly = poligon dunia ruangan, urutan titik sama dengan roomPolyOf). */
export function extraWallSegs(r: RabRoom, poly: Pt[]): ExtraWallSeg[] {
  const out: ExtraWallSeg[] = [];
  const N = poly.length;
  for (const w of r.extra_walls || []) {
    if (!(n(w.len) > 0) || w.side < 0 || w.side >= N) continue;
    const [ia, ib] = sideFromTo(N, w.side);
    const P = poly[ia];
    const Q = poly[ib];
    const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
    if (!(L > 0.01)) continue;
    const ux = (Q[0] - P[0]) / L;
    const uy = (Q[1] - P[1]) / L;
    const A: Pt = w.at === 'START' ? P : Q;
    const s = w.at === 'START' ? -1 : 1;
    out.push({ w, A, B: [A[0] + s * ux * n(w.len), A[1] + s * uy * n(w.len)], kind: extraWallKind(r, w.side) });
  }
  return out;
}

/** Kuantitas Dinding Tambahan satu ruangan (m²). */
export function extraWallQty(r: RabRoom): { bata: number; face: number } {
  let bata = 0;
  let face = 0;
  for (const w of r.extra_walls || []) {
    const a = Math.max(0, n(w.len)) * Math.max(0, n(w.h) || n(r.height));
    bata += a;
    face += a * (extraWallKind(r, w.side) === 'DEMPET_TETANGGA' ? 1 : 2);
  }
  return { bata, face };
}
