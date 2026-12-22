/**
 * Revisi 22 Des #2: elevasi pagar. Bawaan otomatis = kaki pagar rata dengan lantai miring / tanah tepat di bawahnya;
 * bisa diisi sendiri (m dari ±0,00 lantainya, boleh minus).
 */
import type { RabFreeWall, RabSiteModel } from '@/types/rab';
import { floorKey, floorsOf, roomPolyOf, type PlacedOpening, type Rect } from './rabPlan';
import { groundAt, roomElev } from './rabElevation';
import { floorDz } from './rab3dGeom';
import { linePoint, pointInPoly, type Pt } from './rabGeom';

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Muka lantai (atau tanah di luar ruangan lantai terbawah) di titik p, m dari tanah. */
export function surfaceZ(site: RabSiteModel, f: number, p: Pt, pos: Map<string, Rect>, bases: Map<number, number>): number {
  let best: { a: number; z: number } | null = null;
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc || floorKey(r) !== f || r.view_hidden) continue;
    const pl = roomPolyOf(r, rc);
    if (!pointInPoly(pl, p[0], p[1])) continue;
    const a = rc.w * rc.h;
    if (!best || a < best.a) best = { a, z: roomElev(site, r, bases) + floorDz(site, r, pl, p[0], p[1], false) };
  }
  if (best) return r3(best.z);
  return f === Math.min(...floorsOf(site)) ? groundAt(site, p[0], p[1]) : (bases.get(f) ?? 0);
}

/** Ujung pagar bebas di denah. */
export const fenceEnds = (w: RabFreeWall): [Pt, Pt] => {
  const A: Pt = [Number(w.x) || 0, Number(w.y) || 0];
  const L = Number(w.length) || 0;
  return [A, w.dir === 'V' ? [A[0], A[1] + L] : [A[0] + L, A[1]]];
};

/** Elevasi kaki pagar bebas di ujung awal & akhir (m dari ±0,00 lantainya). */
export function fenceElev(site: RabSiteModel, w: RabFreeWall, pos: Map<string, Rect>, bases: Map<number, number>): { a: number; b: number; auto: boolean } {
  const f = w.floor ?? 1;
  const z0 = bases.get(f) ?? 0;
  if (w.elev != null) return { a: Number(w.elev) || 0, b: Number(w.elev2 ?? w.elev) || 0, auto: false };
  const [A, B] = fenceEnds(w);
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  // Titik uji 2 cm ke dalam pagar supaya ujung yang tepat di batas ruangan tetap terbaca.
  const e = 0.02 / L;
  const at = (k: number) => r3(surfaceZ(site, f, [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k], pos, bases) - z0);
  return { a: at(e), b: at(1 - e), auto: true };
}

/** Elevasi kaki pagar di bolongan dinding (m dari ±0,00 lantainya): titik lantai terendah sepanjang bolongan. */
export function gateElev(site: RabSiteModel, o: PlacedOpening, pos: Map<string, Rect>, bases: Map<number, number>): { z: number; auto: boolean } {
  const r = site.rooms.find((x) => x.id === o.room_id);
  const rc = r && pos.get(r.id);
  if (!r || !rc) return { z: 0, auto: true };
  const own = r.openings?.[o.opening_idx]?.placements?.[o.unit_idx]?.elev;
  if (own != null) return { z: Number(own) || 0, auto: false };
  const pl = roomPolyOf(r, rc);
  const dz = [0, 0.25, 0.5, 0.75, 1].map((k) => {
    const p = linePoint(o.o, o.c, o.a + (o.b - o.a) * k, o.ang);
    return floorDz(site, r, pl, p[0], p[1], false);
  });
  return { z: r3(roomElev(site, r, bases) - (bases.get(floorKey(r)) ?? 0) + Math.min(...dz)), auto: true };
}
