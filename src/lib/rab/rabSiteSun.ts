/**
 * Analisa tapak: jam sinar matahari tiap jendela, bayangan rumah di halaman, luas KDB/KLB/KDH, dan air hujan.
 * Murni (tanpa three): posisi matahari memakai rumus yang sama dengan mode 3D. Bangunan tetangga & pohon tidak dihitung.
 */
import type { RabRoom, RabSiteModel, RabWorkSheet } from '@/types/rab';
import { floorBases, floorWallH } from './rabElevation';
import { floorName, isRooftopFloor } from './rabFloors';
import { bboxOf, linePoint, pointInPoly, polyArea, type Pt } from './rabGeom';
import { drawWallT, floorKey, floorsOf, layoutSite, placeOpenings, roomPolyOf, type PlacedOpening } from './rabPlan';
import { windowSill } from './rabOpeningSize';
import { landWalls } from './rabPlotFrame';
import { planeCorners, roofFrameOf } from './rabRoofFrame';
import { rooftopRooms } from './rabRooftop';

/** Bawaan sama dengan mode 3D. Curah hujan = perkiraan, sebaiknya diganti data setempat. */
export const SITE_DEFAULT = { lat: -5.1, rain: 120, rain_month: 250 };
export const siteOpt = (ws: RabWorkSheet) => ({ lat: ws.lat ?? SITE_DEFAULT.lat, rain: ws.rain ?? SITE_DEFAULT.rain, rain_month: ws.rain_month ?? SITE_DEFAULT.rain_month });

export type V = [number, number, number];
const RAD = Math.PI / 180;
/** Hari ke-n untuk tanggal 21 tiap bulan. */
export const DAY21 = [21, 52, 80, 111, 141, 172, 202, 233, 264, 294, 325, 355];
export const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Arah ke matahari di denah (x kanan, y bawah, z atas) & tingginya (°). */
export function sunAt(hour: number, day: number, lat0: number, north: number): { dir: V; elev: number } {
  const dec = 23.44 * Math.sin(((2 * Math.PI) / 365) * (284 + day)) * RAD;
  const H = (hour - 12) * 15 * RAD;
  const lat = lat0 * RAD;
  const el = Math.asin(Math.max(-1, Math.min(1, Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H))));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;
  const [E, N] = [Math.cos(el) * Math.sin(az), Math.cos(el) * Math.cos(az)];
  const t = north * RAD;
  return { dir: [E * Math.cos(t) + N * Math.sin(t), E * Math.sin(t) - N * Math.cos(t), Math.sin(el)], elev: el / RAD };
}

export interface Block { poly: Pt[]; z0: number; z1: number }
export interface Mass { blocks: Block[]; faces: V[][]; ground: number }
const massCache = new WeakMap<RabSiteModel, Mass>();
/** Semua benda yang menghalangi matahari: dinding & lantai tiap ruangan, atap, balkon, topian, dan dinding tanah. */
export function massOf(site: RabSiteModel): Mass {
  const hit = massCache.get(site);
  if (hit) return hit;
  const pos = layoutSite(site);
  const base = floorBases(site);
  const blocks: Block[] = [];
  const low = floorsOf(site)[0] ?? 1;
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    const f = floorKey(r);
    if (!rc || isRooftopFloor(site, f)) continue;
    const poly = roomPolyOf(r, rc);
    const z = base.get(f) ?? 0;
    const h = floorWallH(site, f);
    if (!r.area) blocks.push({ poly, z0: z - 0.15, z1: z + h + 0.15 });
    else {
      if (f > low && r.area.kind !== 'TOPIAN' && r.area.kind !== 'ATAP') blocks.push({ poly, z0: z - 0.15, z1: z });
      if (hasRoof(r)) blocks.push({ poly, z0: z + h, z1: z + h + 0.12 });
    }
  }
  for (const o of placeOpenings(site)) {
    const r = site.rooms.find((q) => q.id === o.room_id);
    if (!o.topian || !r) continue;
    const w = outward(site, o, r, pos);
    if (!w) continue;
    const s = o.topian.side ?? 0.15;
    const p = (t: number, d: number): Pt => { const q = linePoint(o.o, o.c, t, o.ang); return [q[0] + w[0] * d, q[1] + w[1] * d]; };
    const z = (base.get(floorKey(r)) ?? 0) + headOf(site, o) + (o.topian.gap ?? 0);
    blocks.push({ poly: [p(o.a - s, 0), p(o.b + s, 0), p(o.b + s, o.topian.depth + 0.07), p(o.a - s, o.topian.depth + 0.07)], z0: z, z1: z + (o.topian.t ?? 0.08) });
  }
  const ground = base.get(low) ?? 0;
  for (const w of landWalls(site)) blocks.push({ poly: w.quad, z0: ground - 0.5, z1: ground + w.h });
  const faces: V[][] = rooftopRooms(site).flatMap((r) => {
    const q = roofFrameOf(site, r, pos);
    const z = base.get(floorKey(r)) ?? 0;
    return q ? q.planes.map((p) => planeCorners(p).map((v): V => [v[0], v[1], z + v[2]])) : [];
  });
  const out = { blocks, faces, ground };
  massCache.set(site, out);
  return out;
}
const hasRoof = (r: RabRoom) => !!r.area && (r.area.kind === 'TOPIAN' || r.area.kind === 'ATAP' || (!!r.area.roof && r.area.roof !== 'TERBUKA'));
const sillOf = (site: RabSiteModel, o: PlacedOpening) => o.sill ?? (o.type.kind === 'JENDELA' ? windowSill(site, o.type) : 0);
const headOf = (site: RabSiteModel, o: PlacedOpening) => sillOf(site, o) + (Number(o.type.height) || 1.2);
/** Arah keluar (satuan) dinding tempat bukaan; null bila di baliknya ada ruangan. */
function outward(site: RabSiteModel, o: PlacedOpening, r: RabRoom, pos = layoutSite(site)): Pt | null {
  const m = linePoint(o.o, o.c, (o.a + o.b) / 2, o.ang);
  const q = linePoint(o.o, o.c, (o.a + o.b) / 2 + 1, o.ang);
  const n: Pt = [-(q[1] - m[1]), q[0] - m[0]];
  const poly = roomPolyOf(r, pos.get(r.id)!);
  const inside = (s: number, p: Pt[]) => pointInPoly(p, m[0] + n[0] * s * 0.3, m[1] + n[1] * s * 0.3);
  const s = inside(1, poly) ? -1 : 1;
  if (inside(s, poly)) return null;
  const f = floorKey(r);
  for (const x of site.rooms) if (x.id !== r.id && !x.area && floorKey(x) === f && pos.get(x.id) && inside(s, roomPolyOf(x, pos.get(x.id)!))) return null;
  return [n[0] * s, n[1] * s];
}

/** Apakah sinar dari `p` ke arah `d` terhalang? */
export function blocked(m: Mass, p: V, d: V): boolean {
  for (const b of m.blocks) {
    const t0 = Math.max(1e-3, (b.z0 - p[2]) / d[2]);
    const t1 = (b.z1 - p[2]) / d[2];
    if (t1 <= t0) continue;
    const A: Pt = [p[0] + d[0] * t0, p[1] + d[1] * t0];
    const B: Pt = [p[0] + d[0] * t1, p[1] + d[1] * t1];
    if (pointInPoly(b.poly, A[0], A[1]) || pointInPoly(b.poly, B[0], B[1])) return true;
    for (let i = 0; i < b.poly.length; i++) if (crosses(A, B, b.poly[i], b.poly[(i + 1) % b.poly.length])) return true;
  }
  for (const f of m.faces) for (let i = 1; i + 1 < f.length; i++) if (hitTri(p, d, f[0], f[i], f[i + 1])) return true;
  return false;
}
function crosses(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const k = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return k(a, b, c) * k(a, b, d) < 0 && k(c, d, a) * k(c, d, b) < 0;
}
function hitTri(p: V, d: V, a: V, b: V, c: V): boolean {
  const sub = (x: V, y: V): V => [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
  const cr = (x: V, y: V): V => [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  const dot = (x: V, y: V) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  const [e1, e2] = [sub(b, a), sub(c, a)];
  const h = cr(d, e2);
  const det = dot(e1, h);
  if (Math.abs(det) < 1e-9) return false;
  const s = sub(p, a);
  const u = dot(s, h) / det;
  if (u < 0 || u > 1) return false;
  const q = cr(s, e1);
  const v = dot(d, q) / det;
  return v >= 0 && u + v <= 1 && dot(e2, q) / det > 1e-3;
}

export interface WindowSun {
  no: number;
  o: PlacedOpening;
  room: RabRoom;
  floor: number;
  at: Pt;
  /** Arah hadap sebenarnya (° dari utara, searah jarum jam). */
  face: number;
  /** Jam sinar tanggal 21 tiap bulan, seluruh hari & sesudah tengah hari. */
  hours: number[];
  late: number[];
}
export const STEP = 0.5;
export function windowSun(site: RabSiteModel, ws: RabWorkSheet): WindowSun[] {
  const { lat } = siteOpt(ws);
  const north = site.north ?? 0;
  const pos = layoutSite(site);
  const base = floorBases(site);
  const m = massOf(site);
  const t = drawWallT(site);
  // Tengah tiap selang setengah jam, supaya pagi dan sore seimbang.
  const suns = DAY21.map((d) => Array.from({ length: 24 / STEP }, (_, i) => (i + 0.5) * STEP).map((h) => ({ h, ...sunAt(h, d, lat, north) })).filter((s) => s.elev > 0.5));
  const out: WindowSun[] = [];
  for (const o of placeOpenings(site)) {
    const r = site.rooms.find((q) => q.id === o.room_id);
    if (!r || o.type.kind !== 'JENDELA') continue;
    const w = outward(site, o, r, pos);
    if (!w) continue;
    const z = base.get(floorKey(r)) ?? 0;
    const [s0, s1] = [sillOf(site, o), headOf(site, o)];
    const pts: V[] = [];
    for (const u of [1 / 6, 0.5, 5 / 6]) for (const v of [1 / 6, 0.5, 5 / 6]) { const q = linePoint(o.o, o.c, o.a + (o.b - o.a) * u, o.ang); pts.push([q[0] + w[0] * (t / 2 + 0.03), q[1] + w[1] * (t / 2 + 0.03), z + s0 + (s1 - s0) * v]); }
    const hours: number[] = [];
    const late: number[] = [];
    for (const day of suns) {
      let [a, b] = [0, 0];
      for (const s of day) {
        if (s.dir[0] * w[0] + s.dir[1] * w[1] < 0.02) continue;
        const lit = (pts.filter((p) => !blocked(m, p, s.dir)).length / pts.length) * STEP;
        a += lit;
        if (s.h > 12) b += lit;
      }
      hours.push(a);
      late.push(b);
    }
    const mid = linePoint(o.o, o.c, (o.a + o.b) / 2, o.ang);
    out.push({ no: out.length + 1, o, room: r, floor: floorKey(r), at: mid, face: (((Math.atan2(w[0], -w[1]) / RAD - north) % 360) + 360) % 360, hours, late });
  }
  return out;
}
const WIND = ['Utara', 'Timur laut', 'Timur', 'Tenggara', 'Selatan', 'Barat daya', 'Barat', 'Barat laut'];
export const windName = (deg: number) => WIND[Math.round(deg / 45) % 8];
export const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);

/** Bidang bayangan di tanah (boleh saling menimpa). */
export function shadowPolys(site: RabSiteModel, dir: V): Pt[][] {
  const m = massOf(site);
  const at = (x: number, y: number, z: number): Pt => { const k = Math.max(0, z - m.ground) / dir[2]; return [x - dir[0] * k, y - dir[1] * k]; };
  return [
    ...m.blocks.flatMap((b) => { const lo = b.poly.map((p) => at(p[0], p[1], b.z0)); const hi = b.poly.map((p) => at(p[0], p[1], b.z1)); return [lo, hi, ...lo.map((p, i): Pt[] => { const j = (i + 1) % lo.length; return [p, lo[j], hi[j], hi[i]]; })]; }),
    ...m.faces.map((f) => f.map((v) => at(v[0], v[1], v[2]))),
  ];
}

export interface Cell { x: number; y: number; k: 'RUMAH' | 'TEDUH' | 'KERAS' | 'TAMAN' | 'TERBUKA' }
export interface LandUse {
  land: number;
  /** Luas tiap lantai: berdinding penuh & beratap tanpa dinding. */
  floors: { f: number; name: string; full: number; half: number }[];
  /** Luas di dalam tanah: tapak rumah, beratap tanpa dinding, perkerasan terbuka, taman, tanah terbuka. */
  house: number; shade: number; hard: number; garden: number; open: number;
  /** Semua yang tertutup atap/dak dilihat dari atas. */
  roof: number;
  kdb: number; klb: number; kdh: number;
  cells: Cell[]; step: number;
}
const useCache = new WeakMap<RabSiteModel, LandUse | null>();
export function landUse(site: RabSiteModel): LandUse | null {
  const hit = useCache.get(site);
  if (hit !== undefined) return hit;
  const plots = (site.plots || []).filter((p) => p.pts.length >= 3).map((p) => p.pts);
  const land = plots.reduce((s, p) => s + polyArea(p), 0);
  if (!(land > 1)) { useCache.set(site, null); return null; }
  const pos = layoutSite(site);
  const fl = floorsOf(site);
  const low = fl[0];
  const all = site.rooms.filter((r) => pos.get(r.id)).map((r) => { const poly = roomPolyOf(r, pos.get(r.id)!); return { r, f: floorKey(r), poly, b: bboxOf(poly) }; });
  const inP = (q: (typeof all)[number], x: number, y: number) => x >= q.b.x0 && x <= q.b.x1 && y >= q.b.y0 && y <= q.b.y1 && pointInPoly(q.poly, x, y);
  const step = 0.1;
  const a = step * step;
  const bx = bboxOf([...plots.flat(), ...all.flatMap((q) => q.poly)]);
  const live = fl.filter((f) => !isRooftopFloor(site, f));
  const floors = live.map((f) => ({ f, name: floorName(site, f), full: 0, half: 0 }));
  const sum = { house: 0, shade: 0, hard: 0, garden: 0, open: 0, roof: 0 };
  const cells: Cell[] = [];
  let k = 0;
  for (let y = bx.y0 + step / 2; y < bx.y1; y += step) for (let x = bx.x0 + step / 2; x < bx.x1; x += step) {
    const here = all.filter((q) => inP(q, x, y));
    const inside = plots.some((p) => pointInPoly(p, x, y));
    if (inside) k++;
    // Rooftop ikut sebagai penutup, tetapi bukan lantai.
    const over = (f: number) => here.some((q) => q.f > f && q.r.area?.kind !== 'TOPIAN') || here.some((q) => q.f >= f && hasRoof(q.r));
    let any = false;
    for (const q of floors) {
      const on = here.filter((h) => h.f === q.f);
      if (on.some((h) => !h.r.area)) { q.full += a; any = true; }
      else if ((on.length || q.f === low) && over(q.f)) q.half += a;
    }
    const cover = any || over(low);
    if (cover) sum.roof += a;
    if (!inside) continue;
    const ground = here.filter((h) => h.f === low);
    const kind: Cell['k'] = ground.some((h) => !h.r.area) ? 'RUMAH' : cover ? 'TEDUH' : ground.some((h) => h.r.area?.kind === 'TAMAN') ? 'TAMAN' : ground.length ? 'KERAS' : 'TERBUKA';
    sum[({ RUMAH: 'house', TEDUH: 'shade', TAMAN: 'garden', KERAS: 'hard', TERBUKA: 'open' } as const)[kind]] += a;
    cells.push({ x, y, k: kind });
  }
  // Kotak hitung kecil dikalibrasi ke luas tanah sebenarnya.
  const fix = k ? land / (k * a) : 1;
  for (const s of Object.keys(sum) as (keyof typeof sum)[]) if (s !== 'roof') sum[s] *= fix;
  const out: LandUse = {
    land, floors, ...sum, cells, step,
    kdb: ((sum.house + sum.shade / 2) / land) * 100,
    klb: floors.reduce((s, q) => s + q.full + q.half / 2, 0) / land,
    kdh: ((sum.garden + sum.open) / land) * 100,
  };
  useCache.set(site, out);
  return out;
}
/** Bagian halaman (di luar rumah) yang teduh, 0..1. */
export function shadeShare(site: RabSiteModel, dir: V): number {
  const u = landUse(site);
  if (!u) return 0;
  const m = massOf(site);
  // Satu dari tiap 3 × 3 kotak sudah cukup teliti dan jauh lebih cepat.
  const yard = u.cells.filter((c) => c.k !== 'RUMAH' && Math.round(c.x / u.step) % 3 === 0 && Math.round(c.y / u.step) % 3 === 0);
  return yard.filter((c) => blocked(m, [c.x, c.y, m.ground + 0.02], dir)).length / Math.max(1, yard.length);
}

/** Bagian air hujan yang mengalir di tiap permukaan (perkiraan umum). */
export const RUNOFF = { roof: 0.95, hard: 0.85, soil: 0.2 };
/** Air atap yang bisa ditampung setelah siraman pertama dibuang. */
export const CATCH = 0.85;
export interface Rain { rows: { name: string; m2: number; c: number; m3: number }[]; run: number; store: number; well: number; wells: number }
export function rainOf(site: RabSiteModel, ws: RabWorkSheet): Rain | null {
  const u = landUse(site);
  if (!u) return null;
  const o = siteOpt(ws);
  const row = (name: string, m2: number, c: number) => ({ name, m2, c, m3: (m2 * c * o.rain) / 1000 });
  const rows = [row('Atap & dak', u.roof, RUNOFF.roof), row('Perkerasan terbuka', u.hard, RUNOFF.hard), row('Taman & tanah terbuka', u.garden + u.open, RUNOFF.soil)].filter((r) => r.m2 > 0.05);
  const run = rows.reduce((s, r) => s + r.m3, 0);
  const well = (Math.PI / 4) * 1 ** 2 * 2;
  return { rows, run, store: (u.roof * o.rain_month * CATCH) / 1000, well, wells: Math.ceil(run / well - 1e-6) };
}
