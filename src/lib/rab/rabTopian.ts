/**
 * Revisi 17 Des: Topian (sun shading / kanopi beton / cantilever slab) di atas pintu & jendela pada dinding Luar.
 * Pelat beton menempel di muka luar dinding, tepat di atas ambang atas bukaan, menonjol keluar `depth` m,
 * lebih panjang `side` m di kiri & kanan bolongan, tebal `t` m.
 */
import type { RabSiteModel } from '@/types/rab';
import { centroidOf, linePoint, type Pt } from './rabGeom';
import { drawWallT, layoutSite, placeOpenings, roomPolyOf, type PlacedOpening, type Prim, type Rect } from './rabPlan';

export const TOPIAN_T = 0.08;
export const TOPIAN_SIDE = 0.15;

export interface TopianGeom {
  /** Poligon denah (4 titik): sisi menempel muka dinding → sisi luar. */
  pts: Pt[];
  len: number;
  depth: number;
  t: number;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Geometri topian satu bukaan (null bila tidak ada / bukan dinding Luar). */
export function topianGeom(site: RabSiteModel, o: PlacedOpening, pos: Map<string, Rect>): TopianGeom | null {
  const tp = o.topian;
  if (!tp || !(Number(tp.depth) > 0)) return null;
  const r = site.rooms.find((x) => x.id === o.room_id);
  const rc = r && pos.get(r.id);
  if (!r || !rc) return null;
  const ang = o.ang ?? (o.o === 'V' ? 90 : 0);
  const side = Number(tp.side) >= 0 && tp.side != null ? Number(tp.side) : TOPIAN_SIDE;
  const a = o.a - side;
  const b = o.b + side;
  const A = linePoint(o.o, o.c, a, ang);
  const B = linePoint(o.o, o.c, b, ang);
  const dx = B[0] - A[0];
  const dy = B[1] - A[1];
  const L = Math.hypot(dx, dy) || 1;
  let nx = -dy / L;
  let ny = dx / L;
  // Arah keluar ruangan: menjauhi titik berat ruangan.
  const [cx, cy] = centroidOf(roomPolyOf(r, rc));
  const mx = (A[0] + B[0]) / 2;
  const my = (A[1] + B[1]) / 2;
  if (nx * (mx - cx) + ny * (my - cy) < 0) {
    nx = -nx;
    ny = -ny;
  }
  const f = drawWallT(site) / 2;
  const d = Number(tp.depth);
  const P = (p: Pt, k: number): Pt => [r3(p[0] + nx * k), r3(p[1] + ny * k)];
  return { pts: [P(A, f), P(B, f), P(B, f + d), P(A, f + d)], len: r3(b - a), depth: d, t: Number(tp.t) > 0 ? Number(tp.t) : TOPIAN_T };
}

/** Garis denah topian (layer TOPIAN): kotak + garis silang tipis penanda pelat. */
export function topianPrims(site: RabSiteModel, ops: PlacedOpening[], pos: Map<string, Rect>): Prim[] {
  const out: Prim[] = [];
  for (const o of ops) {
    const g = topianGeom(site, o, pos);
    if (!g) continue;
    const p = g.pts;
    for (let i = 0; i < 4; i++) {
      const q = p[(i + 1) % 4];
      out.push({ k: 'L', layer: 'TOPIAN', x1: p[i][0], y1: p[i][1], x2: q[0], y2: q[1] });
    }
    out.push({ k: 'L', layer: 'TOPIAN', x1: p[0][0], y1: p[0][1], x2: p[2][0], y2: p[2][1], w: 0.5 });
    out.push({ k: 'L', layer: 'TOPIAN', x1: p[1][0], y1: p[1][1], x2: p[3][0], y2: p[3][1], w: 0.5 });
  }
  return out;
}

/** Total topian proyek: jumlah, luas (m²), volume beton (m³). */
export function topianTotals(site: RabSiteModel): { n: number; m2: number; m3: number; why: string } {
  const pos = layoutSite(site);
  let n = 0;
  let m2 = 0;
  let m3 = 0;
  const parts: string[] = [];
  for (const o of placeOpenings(site, pos)) {
    const g = topianGeom(site, o, pos);
    if (!g) continue;
    n++;
    m2 += g.len * g.depth;
    m3 += g.len * g.depth * g.t;
    parts.push(`${o.type.code} ${g.len.toLocaleString('id-ID')} × ${g.depth.toLocaleString('id-ID')} × ${g.t.toLocaleString('id-ID')} m`);
  }
  return { n, m2: r3(m2), m3: r3(m3), why: parts.join(' + ') };
}
