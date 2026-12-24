/** Alat pemipaan (kran, shower, WC, pompa, floor drain, …): jarak ke dinding, dan meluruskan ke alat pemipaan lain. */
import type { FurnitureKind, RabFurniture, RabFixtureZKind, RabPlumbPoint, RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, roomPolyOf, type Rect } from './rabPlan';
import { pointInPoly, type Pt } from './rabGeom';
import { FIXTURE_Z, fixtureTol, fixtureZ, parentFixtureZ, snapFixture, WALL_FIXTURES } from './rabFixture';
import { FURNITURE_LABEL } from './rabFurniture';
import { ELEV_KINDS, POINT_LABEL, pointElev } from './rabPlumbing';
import { floorName } from './rabFloors';

/** Furnitur yang tersambung pipa. */
export const PIPE_FURN: FurnitureKind[] = [...WALL_FIXTURES, 'SINK_DAPUR', 'TOWER_AIR'];
export type AccSpot = { x: number; y: number; rot?: number };
export type Acc = { key: string; f: RabFurniture; q?: undefined } | { key: string; q: RabPlumbPoint; f?: undefined };

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const snap5 = (v: number) => Math.round(v * 20) / 20;

/** Kunci alat: "F|id" furnitur, "P|id" titik pemipaan. */
export function accOf(site: RabSiteModel, key: string | null): Acc | null {
  if (!key) return null;
  const id = key.slice(2);
  if (key.startsWith('F|')) {
    const f = site.furniture?.find((x) => x.id === id);
    return f && PIPE_FURN.includes(f.kind) ? { key, f } : null;
  }
  const q = site.plumbing?.points.find((x) => x.id === id);
  return q ? { key, q } : null;
}
export const accFloor = (o: Acc) => (o.f ? o.f.floor ?? 1 : o.q.floor);
export const accLabel = (o: Acc) => (o.f ? FURNITURE_LABEL[o.f.kind] : POINT_LABEL[o.q.kind]);
export const hasZ = (o: Acc) => (o.f ? FIXTURE_Z[o.f.kind] != null : ELEV_KINDS.includes(o.q.kind));
/** Elevasi dari lantainya (m). */
export const accZ = (site: RabSiteModel, o: Acc) => (o.f ? fixtureZ(o.f, site) : pointElev(o.q));
export const zLinked = (site: RabSiteModel, o: Acc) => !!o.f && parentFixtureZ(site, o.f) != null;

/** Simpan letak / elevasi baru. */
export function putAcc(site: RabSiteModel, o: Acc, s: AccSpot | null, z?: number): RabSiteModel {
  if (o.f) {
    const id = o.f.id;
    return { ...site, furniture: (site.furniture || []).map((f) => (f.id === id ? { ...f, ...(s ? { x: s.x, y: s.y, rot: s.rot } : {}), ...(z != null ? { z: r3(z), ...(site.universal?.fix_z?.[f.kind as RabFixtureZKind] ? { z_free: true } : {}) } : {}) } : f)) };
  }
  const id = o.q.id;
  return { ...site, plumbing: { ...site.plumbing!, points: site.plumbing!.points.map((q) => (q.id === id ? { ...q, ...(s ? { x: s.x, y: s.y } : {}), ...(z != null ? { elev: r3(z) } : {}) } : q)) } };
}

export interface Margins {
  /** Titik di muka dinding & jaraknya (m) ke tiap arah denah. */
  sides: { dir: 'kiri' | 'kanan' | 'atas' | 'bawah'; at: Pt; d: number }[];
  room: string;
}
const DIRS = [['kiri', -1, 0], ['kanan', 1, 0], ['atas', 0, -1], ['bawah', 0, 1]] as const;
/** Jarak titik ke muka dinding ruangannya di empat arah. */
export function marginsOf(site: RabSiteModel, floor: number, pos: Map<string, Rect>, p: Pt, o?: Acc): Margins | null {
  const t = drawWallT(site) / 2;
  // Alat di dinding: hanya jarak di sepanjang dindingnya.
  const a = o?.f && WALL_FIXTURES.includes(o.f.kind) ? ((Number(o.f.rot) || 0) * Math.PI) / 180 : null;
  let best: { m: Margins; a: number } | null = null;
  for (const r of site.rooms) {
    const rc = floorKey(r) === floor ? pos.get(r.id) : undefined;
    if (!rc || (best && rc.w * rc.h >= best.a)) continue;
    const poly = roomPolyOf(r, rc);
    if (!pointInPoly(poly, p[0], p[1])) continue;
    const sides = DIRS.flatMap(([dir, ux, uy]) => {
      if (a != null && Math.abs(-Math.sin(a) * ux + Math.cos(a) * uy) > 0.7) return [];
      let d = Infinity;
      poly.forEach((A, i) => {
        const B = poly[(i + 1) % poly.length];
        const [ex, ey] = [B[0] - A[0], B[1] - A[1]];
        const det = ex * uy - ey * ux;
        if (Math.abs(det) < 1e-9) return;
        const [wx, wy] = [A[0] - p[0], A[1] - p[1]];
        const s = (ex * wy - ey * wx) / det;
        const k = (ux * wy - uy * wx) / det;
        if (s > 0 && k > -1e-6 && k < 1 + 1e-6) d = Math.min(d, s - (t * Math.hypot(ex, ey)) / Math.abs(det));
      });
      return Number.isFinite(d) && d > 0.02 ? [{ dir, d: r3(d), at: [r3(p[0] + ux * d), r3(p[1] + uy * d)] as Pt }] : [];
    });
    best = { a: rc.w * rc.h, m: { sides, room: r.name } };
  }
  return best?.m ?? null;
}

export interface AccSnap extends AccSpot {
  /** Garis bantu ke alat yang segaris. */
  lines: [Pt, Pt][];
  hint: string;
}
/** Letak alat di titik `p`: alat dinding menempel ke dinding; semuanya diluruskan ke alat pemipaan lain (juga di lantai lain) bila dekat. */
export function snapAcc(site: RabSiteModel, o: Acc, p: Pt, pos: Map<string, Rect>, tol: number): AccSnap {
  const fl = accFloor(o);
  const others = [
    ...(site.furniture || []).filter((f) => PIPE_FURN.includes(f.kind) && f.id !== o.f?.id).map((f) => ({ x: f.x, y: f.y, fl: f.floor ?? 1, n: FURNITURE_LABEL[f.kind] })),
    ...(site.plumbing?.points || []).filter((q) => q.id !== o.q?.id).map((q) => ({ x: q.x, y: q.y, fl: q.floor, n: POINT_LABEL[q.kind] })),
  ];
  const wall = o.f && WALL_FIXTURES.includes(o.f.kind) ? o.f : null;
  const on = wall ? snapFixture(site, { ...wall, x: p[0], y: p[1] }, pos, fixtureTol(wall.kind)) : null;
  const stuck = !!on && (on.x !== p[0] || on.y !== p[1]);
  const at: Pt = stuck ? [on!.x, on!.y] : p;
  const a = ((Number(on?.rot) || 0) * Math.PI) / 180;
  /** Sumbu yang bebas: alat di dinding hanya di sepanjang dindingnya. */
  const free = [!stuck || Math.abs(Math.sin(a)) < 0.02, !stuck || Math.abs(Math.cos(a)) < 0.02];
  const out: Pt = [stuck ? at[0] : snap5(at[0]), stuck ? at[1] : snap5(at[1])];
  const hits: (typeof others)[number][] = [];
  for (const k of [0, 1] as const) {
    if (!free[k]) continue;
    let best: { d: number; o: (typeof others)[number] } | null = null;
    for (const q of others) {
      const d = Math.abs((k ? q.y : q.x) - at[k]);
      // Yang selantai & terdekat didahulukan.
      const s = d + (q.fl === fl ? 0 : 0.02) + Math.hypot(q.x - at[0], q.y - at[1]) * 0.001;
      if (d < tol && (!best || s < best.d)) best = { d: s, o: q };
    }
    if (!best) continue;
    out[k] = k ? best.o.y : best.o.x;
    hits.push(best.o);
  }
  // Tetap di dinding yang sama sesudah diluruskan.
  if (stuck) {
    const chk = snapFixture(site, { ...on!, x: out[0], y: out[1] }, pos, 0.05);
    if (Math.hypot(chk.x - out[0], chk.y - out[1]) > 0.004) {
      out[0] = on!.x;
      out[1] = on!.y;
      hits.length = 0;
    }
  }
  return {
    x: r3(out[0]),
    y: r3(out[1]),
    ...(o.f ? { rot: on ? on.rot : o.f.rot } : {}),
    lines: hits.map((q) => [[out[0], out[1]], [q.x, q.y]]),
    hint: hits.length ? `Segaris ${[...new Set(hits.map((q) => q.n + (q.fl === fl ? '' : ` ${floorName(site, q.fl)}`)))].join(' & ')}` : '',
  };
}

/** Elevasi (m dari lantai) diluruskan ke alat dinding & ball valve lain di lantai yang sama; selain itu kelipatan 1 cm. */
export function snapAccZ(site: RabSiteModel, o: Acc | null, floor: number, z: number, extra: { z: number; n: string }[], tol = 0.04): { z: number; hint: string } {
  let best: { d: number; z: number; n: string } | null = null;
  const list = [...(site.furniture || []).filter((f) => (f.floor ?? 1) === floor && f.id !== o?.f?.id && FIXTURE_Z[f.kind] != null).map((f) => ({ z: fixtureZ(f, site), n: FURNITURE_LABEL[f.kind] })), ...extra];
  for (const q of list) {
    const d = Math.abs(q.z - z);
    if (d < tol && (!best || d < best.d)) best = { d, ...q };
  }
  return best ? { z: r3(best.z), hint: `Sejajar ${best.n}` } : { z: Math.round(z * 100) / 100, hint: '' };
}
