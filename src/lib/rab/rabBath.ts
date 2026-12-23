/**
 * Kamar mandi lengkap: shower screen kaca, niche (ceruk) dinding, tinggi waterproofing dinding, dan kemiringan lantai ke
 * floor drain (geometrinya di rabDrain.ts). Semua menempel di sisi ruangan, jadi ikut saat ruangan digeser atau dicerminkan.
 */
import type { RabRoom, RabShowerScreen, RabSiteModel, RabWallNiche, ScreenEdge } from '@/types/rab';
import type { Item3, P3 } from './rab3d';
import { DRAIN_PCT, drainFloor, drainsIn, type DrainFloor } from './rabDrain';
import { sideFrame, type SideFrame } from './rabElec';
import { sideHoles as allHoles } from './rabElecEdit';
import { floorBases, floorWallH, roomElev } from './rabElevation';
import { finishT } from './rabFloorFinish';
import { distToSeg, pointInPoly, type Pt } from './rabGeom';
import { drawWallT, floorKey, layoutSite, roomPolyOf, type Prim, type Rect } from './rabPlan';
import { isWetRoom } from './rabPlint';
import { roomClosedLength, unitCount } from './rabRooms';
import { rabUid } from './rabStore';

export const SCREEN_PRESETS = ['SUDUT', 'LURUS', 'WALKIN'] as const;
export type ScreenPreset = (typeof SCREEN_PRESETS)[number];
export const SCREEN_LABEL: Record<ScreenPreset, string> = { SUDUT: 'Sudut', LURUS: 'Lurus', WALKIN: 'Walk-in' };
export const EDGE_LABEL: Record<ScreenEdge, string> = { L: 'Sisi awal', F: 'Depan', R: 'Sisi akhir' };
export const SCREEN_H = 2;
export const SCREEN_MM = 8;
export const FRAME_COLOR = '#1f2937';
export const NICHE_DEEP = 0.08;
export const NICHE_COLOR = '#e7e5e4';
/** Bata yang harus tersisa di belakang niche (m). */
const NICHE_BACK = 0.03;
const MIN_W = 0.5;
const DOOR_MIN = 0.45;
const CURB_T = 0.1;
/** Pilihan tinggi waterproofing dinding (cm). */
export const WP_STEPS = [50, 120, 180] as const;
export const WP_CEIL = 9999;

const num = (v: unknown, d = 0) => (v != null && Number.isFinite(Number(v)) ? Number(v) : d);
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(Math.max(a, b), v));
const f2 = (v: number) => r2(v).toLocaleString('id-ID');
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))) as T;
}

const oneFloor = new WeakMap<RabSiteModel, Map<number, RabSiteModel>>();
/** Pintu & jendela di satu sisi, hanya dari lantai yang sama (dinding lantai lain bisa segaris di denah). */
export function sideHoles(site: RabSiteModel, r: RabRoom, side: number, pos: Map<string, Rect> = layoutSite(site)) {
  const f = floorKey(r);
  const m = oneFloor.get(site) ?? new Map<number, RabSiteModel>();
  oneFloor.set(site, m);
  if (!m.has(f)) m.set(f, { ...site, rooms: site.rooms.filter((x) => floorKey(x) === f) });
  return allHoles(m.get(f)!, r, side, pos);
}

/** Satu sisi berdinding tempat benda kamar mandi menempel. */
export interface BathHost {
  room: RabRoom;
  side: number;
  floor: number;
  f: SideFrame;
  poly: Pt[];
  /** Setengah tebal dinding & batas dari muka ke muka (m dari titik awal as). */
  t2: number;
  s0: number;
  s1: number;
  /** Elevasi lantai jadi & tinggi dinding dari lantai jadi. */
  z0: number;
  H: number;
}
export const hostPt = (h: BathHost, o: number, k = 0): Pt => [h.f.A[0] + h.f.d[0] * o + h.f.n[0] * k, h.f.A[1] + h.f.d[1] * o + h.f.n[1] * k];
/** Titik denah → [jarak sepanjang sisi, jarak ke dalam ruangan] dari as. */
export const hostLocal = (h: BathHost, x: number, y: number): Pt => {
  const [dx, dy] = [x - h.f.A[0], y - h.f.A[1]];
  return [dx * h.f.d[0] + dy * h.f.d[1], dx * h.f.n[0] + dy * h.f.n[1]];
};

export const hasBath = (r: RabRoom) => !!(r.screens?.length || r.niches?.length || r.wp || r.floor_finish?.drain_pct);
/** Ruangan yang boleh diisi: kamar mandi/WC (dari namanya) atau yang sudah berisi. */
export const isBathRoom = (r: RabRoom) => !r.area && (isWetRoom(r.name) || hasBath(r));

const hostCache = new WeakMap<RabSiteModel, BathHost[]>();
/** Semua sisi berdinding di semua ruangan (bukan Area). */
export function bathHosts(site: RabSiteModel): BathHost[] {
  const hit = hostCache.get(site);
  if (hit) return hit;
  const pos = layoutSite(site);
  const bases = floorBases(site);
  const t2 = drawWallT(site) / 2;
  const out: BathHost[] = [];
  for (const room of site.rooms) {
    const rc = pos.get(room.id);
    if (!rc || room.area) continue;
    const poly = roomPolyOf(room, rc);
    const floor = floorKey(room);
    const z0 = roomElev(site, room, bases) + finishT(site, room);
    const H = (bases.get(floor) ?? 0) + floorWallH(site, floor) - z0;
    room.sides.forEach((s, side) => {
      if (s === 'TERBUKA') return;
      const f = sideFrame(poly, side);
      if (f && f.len > 2 * t2 + 0.2) out.push({ room, side, floor, f, poly, t2, s0: t2, s1: f.len - t2, z0, H: Math.max(0.5, H) });
    });
  }
  hostCache.set(site, out);
  return out;
}

/** Jarak muka dinding ke muka dinding seberangnya di titik o (m). */
function depthAt(h: BathHost, o: number): number {
  const P = hostPt(h, o, 0);
  const n = h.f.n;
  let best = Infinity;
  h.poly.forEach((a, i) => {
    const b = h.poly[(i + 1) % h.poly.length];
    const e: Pt = [b[0] - a[0], b[1] - a[1]];
    const den = n[0] * e[1] - n[1] * e[0];
    if (Math.abs(den) < 1e-9) return;
    const w: Pt = [a[0] - P[0], a[1] - P[1]];
    const t = (w[0] * e[1] - w[1] * e[0]) / den;
    const u = (w[0] * n[1] - w[1] * n[0]) / den;
    if (t > 0.05 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.min(best, t);
  });
  return Number.isFinite(best) ? best - 2 * h.t2 : 0;
}
const maxDepth = (h: BathHost, off: number, w: number) => Math.min(...[0.05, 0.5, 0.95].map((k) => depthAt(h, off + w * k)));

// ---------------------------------------------------------------- shower screen

export interface ScreenPane {
  on: ScreenEdge;
  a: Pt;
  b: Pt;
  len: number;
}
export interface PlacedScreen {
  s: RabShowerScreen;
  host: BathHost;
  floor: number;
  off: number;
  w: number;
  d: number;
  h: number;
  curb: number;
  /** Semua sisi yang tidak menempel dinding (termasuk yang dibiarkan terbuka). */
  free: ScreenPane[];
  /** Sisi berkaca. */
  panes: ScreenPane[];
  door: { on: ScreenEdge; s: number; w: number; slide: boolean } | null;
  corners: Pt[];
}

export const screenH = (s: RabShowerScreen) => clamp(num(s.h) || SCREEN_H, 1, 3.5);

export function placeScreen(h: BathHost, s0: RabShowerScreen): PlacedScreen {
  const w = clamp(num(s0.w, 0.9), MIN_W, h.s1 - h.s0);
  const off = clamp(num(s0.off), h.s0, h.s1 - w);
  const d = clamp(num(s0.d, 0.9), MIN_W, Math.max(MIN_W, maxDepth(h, off, w)));
  const H = Math.min(screenH(s0), h.H);
  const [k0, k1] = [h.t2, h.t2 + d];
  const P = (o: number, k: number) => hostPt(h, o, k);
  const all: ScreenPane[] = [
    { on: 'L', a: P(off, k0), b: P(off, k1), len: d },
    { on: 'F', a: P(off, k1), b: P(off + w, k1), len: w },
    { on: 'R', a: P(off + w, k0), b: P(off + w, k1), len: d },
  ];
  // Sisi yang titik tengahnya menempel muka dinding lain: tidak perlu kaca.
  const atWall = (e: ScreenPane) => {
    const m: Pt = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
    return h.room.sides.some((x, i) => {
      if (i === h.side || x === 'TERBUKA') return false;
      const f = sideFrame(h.poly, i);
      return !!f && distToSeg(m, f.A, f.B) < h.t2 + 0.06;
    });
  };
  const free = all.filter((e) => !atWall(e));
  const panes = free.filter((e) => !s0.open?.includes(e.on));
  const dp = s0.door && panes.find((e) => e.on === s0.door!.on);
  let door: PlacedScreen['door'] = null;
  if (dp && s0.door) {
    const dw = clamp(num(s0.door.w, 0.6), DOOR_MIN, dp.len);
    door = { on: dp.on, w: dw, s: clamp(num(s0.door.s), 0, dp.len - dw), slide: !!s0.door.slide };
  }
  return { s: s0, host: h, floor: h.floor, off, w, d, h: H, curb: clamp(num(s0.curb) / 100, 0, 0.3), free, panes, door, corners: [P(off, k0), P(off + w, k0), P(off + w, k1), P(off, k1)] };
}

const cacheS = new WeakMap<RabSiteModel, PlacedScreen[]>();
export function screensOf(site: RabSiteModel): PlacedScreen[] {
  if (!site.rooms.some((r) => r.screens?.length)) return [];
  const hit = cacheS.get(site);
  if (hit) return hit;
  const hosts = bathHosts(site);
  const out = site.rooms.flatMap((r) =>
    (r.screens || []).flatMap((s) => {
      const h = hosts.find((x) => x.room.id === r.id && x.side === s.side);
      return h ? [placeScreen(h, s)] : [];
    }),
  );
  cacheS.set(site, out);
  return out;
}

export function screenError(site: RabSiteModel, p: PlacedScreen): string {
  if (p.d > maxDepth(p.host, p.off, p.w) + 0.02) return 'Ruangannya terlalu sempit untuk ukuran ini.';
  if (!p.corners.slice(2).every(([x, y]) => pointInPoly(p.host.poly, x, y))) return 'Keluar dari ruangan.';
  const pos = layoutSite(site);
  for (let i = 0; i < p.host.room.sides.length; i++) {
    const h = i === p.host.side ? p.host : bathHosts(site).find((x) => x.room.id === p.host.room.id && x.side === i);
    if (!h) continue;
    for (const q of sideHoles(site, h.room, i, pos)) {
      if (!q.door) continue;
      const steps = [0.1, 0.5, 0.9].map((k) => hostPt(h, q.a + (q.b - q.a) * k, h.t2 + 0.05));
      if (steps.some(([x, y]) => pointInPoly(p.corners, x, y))) return `Menutup pintu ${q.label}.`;
    }
  }
  return '';
}

/** Ubah kotak shower: tepi menempel sendiri ke ujung dinding & dinding seberang (kecuali bebas = true). */
export function sizeScreen(p: PlacedScreen, q: { off?: number; w?: number; d?: number; h?: number }, free = false): RabShowerScreen {
  const { host: h } = p;
  const grid = (v: number) => (free ? r3(v) : Math.round(v * 20) / 20);
  const snap = (v: number, marks: number[]) => (free ? r3(v) : (marks.find((m) => Math.abs(m - v) < 0.08) ?? v));
  let [a, b] = [q.off ?? p.off, (q.off ?? p.off) + (q.w ?? p.w)];
  if (q.w != null) {
    // Tarik satu tepi: tepi lain diam.
    if (q.off != null) {
      b = p.off + p.w;
      a = clamp(snap(b - grid(q.w), [h.s0]), h.s0, b - MIN_W);
    }
    else b = clamp(snap(a + grid(q.w), [h.s1]), a + MIN_W, h.s1);
  } else if (q.off != null) {
    a = clamp(snap(h.s0 + grid(a - h.s0), [h.s0, h.s1 - p.w]), h.s0, h.s1 - p.w);
    b = a + p.w;
  }
  const s: RabShowerScreen = { ...p.s, off: r3(a), w: r3(b - a) };
  if (q.d != null) {
    const m = maxDepth(h, a, b - a);
    s.d = r3(clamp(snap(grid(q.d), [m]), MIN_W, m));
  }
  if (q.h != null) s.h = r3(clamp(grid(q.h), 1, Math.min(3.5, h.H)));
  return s;
}
/** Geser pintu kaca: ke sisi berkaca yang lain bila kursornya lebih dekat ke sana. */
export function moveScreenDoor(p: PlacedScreen, x: number, y: number, grab = 0): RabShowerScreen {
  if (!p.s.door || !p.door) return p.s;
  const e = [...p.panes].filter((q) => q.len >= DOOR_MIN).sort((a, b) => distToSeg([x, y], a.a, a.b) - distToSeg([x, y], b.a, b.b))[0];
  if (!e) return p.s;
  const t = ((x - e.a[0]) * (e.b[0] - e.a[0]) + (y - e.a[1]) * (e.b[1] - e.a[1])) / e.len;
  const w = Math.min(p.door.w, e.len);
  let s = clamp(r2(t - (e.on === p.door.on ? grab : w / 2)), 0, e.len - w);
  if (s < 0.06) s = 0;
  else if (s > e.len - w - 0.06) s = e.len - w;
  return { ...p.s, door: { ...p.s.door, on: e.on, w: r3(w), s: r3(s) } };
}

const corner = (h: BathHost, o: number) => (o < (h.s0 + h.s1) / 2 ? 0 : 1);
export function newScreen(h: BathHost, o: number, preset: ScreenPreset, id: string): RabShowerScreen {
  const base = { id, side: h.side };
  if (preset === 'LURUS') {
    const w = r3(h.s1 - h.s0);
    return { ...base, off: r3(h.s0), w, d: r3(Math.min(0.9, depthAt(h, h.f.len / 2))), door: { on: 'F', s: r3(Math.max(0, (w - 0.6) / 2)), w: Math.min(0.6, w) } };
  }
  const end = corner(h, o);
  const w = r3(Math.min(preset === 'WALKIN' ? 1.2 : 0.9, h.s1 - h.s0));
  const d = r3(Math.min(0.9, maxDepth(h, end ? h.s1 - w : h.s0, w)));
  const at = { ...base, off: r3(end ? h.s1 - w : h.s0), w, d };
  if (preset === 'WALKIN') return { ...at, open: ['F'] };
  // Pintu di depan, engselnya di ujung yang menempel dinding.
  return { ...at, door: { on: 'F', s: end ? r3(Math.max(0, w - 0.6)) : 0, w: Math.min(0.6, w) } };
}

/** Jarak dinding terdekat dari titik denah (hanya di ruangan yang memuat titik itu). */
export function nearestHost(site: RabSiteModel, floor: number, x: number, y: number, max = Infinity): { host: BathHost; o: number } | null {
  let best: { host: BathHost; o: number } | null = null;
  let bd = max;
  for (const h of bathHosts(site)) {
    if (h.floor !== floor || !pointInPoly(h.poly, x, y)) continue;
    const d = distToSeg([x, y], h.f.A, h.f.B);
    if (d < bd) {
      bd = d;
      best = { host: h, o: hostLocal(h, x, y)[0] };
    }
  }
  return best;
}

/** Shower screen lewat tombol: sudut yang memuat titik shower / floor drain, selain itu yang paling jauh dari pintu. */
export function addScreen(site: RabSiteModel, r: RabRoom, preset: ScreenPreset): { site: RabSiteModel; id: string } | null {
  const id = rabUid();
  const pos = layoutSite(site);
  const wet = (site.plumbing?.points || []).filter((p) => p.floor === floorKey(r) && (p.kind === 'SHOWER' || p.kind === 'FLOOR_DRAIN'));
  const mine = bathHosts(site).filter((h) => h.room.id === r.id);
  const doors = mine.flatMap((h) => sideHoles(site, r, h.side, pos).filter((q) => q.door).map((q) => hostPt(h, (q.a + q.b) / 2)));
  const best = mine
    .flatMap((h) => [h.s0, h.s1].map((o) => placeScreen(h, newScreen(h, o, preset, id))))
    .map((p) => {
      const c: Pt = [(p.corners[0][0] + p.corners[2][0]) / 2, (p.corners[0][1] + p.corners[2][1]) / 2];
      const far = doors.length ? Math.min(...doors.map((d) => Math.hypot(d[0] - c[0], d[1] - c[1]))) : 0;
      return { p, score: far - (screenError(site, p) ? 100 : 0) + 10 * wet.filter((q) => pointInPoly(p.corners, q.x, q.y)).length };
    })
    .sort((a, b) => b.score - a.score)[0];
  return best ? { site: saveScreen(site, id, r.id, best.p.s), id } : null;
}
/** Niche lewat tombol: di dinding shower bila ada, selain itu dinding terpanjang tanpa pintu. */
export function addNiche(site: RabSiteModel, r: RabRoom): { site: RabSiteModel; id: string } | null {
  const id = rabUid();
  const scr = screensOf(site).find((p) => p.host.room.id === r.id);
  const pos = layoutSite(site);
  const h = scr?.host ?? bathHosts(site).filter((x) => x.room.id === r.id).sort((a, b) => b.f.len - a.f.len - 10 * (sideHoles(site, r, b.side, pos).length - sideHoles(site, r, a.side, pos).length))[0];
  return h ? { site: saveNiche(site, id, r.id, newNiche(site, h, scr ? scr.off + scr.w / 2 : h.f.len / 2, id)), id } : null;
}

const mapRoom = (site: RabSiteModel, id: string, fn: (r: RabRoom) => RabRoom): RabSiteModel => ({ ...site, rooms: site.rooms.map((r) => (r.id === id ? clean(fn(r)) : r)) });
type BathKey = 'screens' | 'niches';
/** Simpan (s = null: hapus) satu benda; pindah ruangan bila roomId berbeda. */
function save<T extends { id: string }>(site: RabSiteModel, key: BathKey, id: string, roomId: string | null, s: T | null): RabSiteModel {
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      const list = (r[key] || []) as unknown as T[];
      const has = list.some((x) => x.id === id);
      if (r.id === roomId && s) return { ...r, [key]: has ? list.map((x) => (x.id === id ? clean(s) : x)) : [...list, clean(s)] };
      if (!has) return r;
      return clean({ ...r, [key]: list.filter((x) => x.id !== id) });
    }),
  };
}
export const saveScreen = (site: RabSiteModel, id: string, roomId: string | null, s: RabShowerScreen | null) => save(site, 'screens', id, roomId, s);
export const saveNiche = (site: RabSiteModel, id: string, roomId: string | null, s: RabWallNiche | null) => save(site, 'niches', id, roomId, s);

// ---------------------------------------------------------------- niche

export interface PlacedNiche {
  n: RabWallNiche;
  host: BathHost;
  floor: number;
  off: number;
  z: number;
  w: number;
  h: number;
  deep: number;
  shelves: number;
}
export const nicheMaxDeep = (h: BathHost) => Math.max(0.03, r3(2 * h.t2 - NICHE_BACK));

export function placeNiche(h: BathHost, n: RabWallNiche): PlacedNiche {
  const w = clamp(num(n.w, 0.3), 0.15, h.s1 - h.s0 - 0.1);
  const hh = clamp(num(n.h, 0.3), 0.15, h.H - 0.2);
  return { n, host: h, floor: h.floor, w, h: hh, off: clamp(num(n.off), h.s0 + 0.05, h.s1 - 0.05 - w), z: clamp(num(n.z, 1.1), 0.05, h.H - 0.1 - hh), deep: clamp(num(n.deep) || NICHE_DEEP, 0.03, nicheMaxDeep(h)), shelves: clamp(Math.round(num(n.n)), 0, 6) };
}
const cacheN = new WeakMap<RabSiteModel, PlacedNiche[]>();
export function nichesOf(site: RabSiteModel): PlacedNiche[] {
  if (!site.rooms.some((r) => r.niches?.length)) return [];
  const hit = cacheN.get(site);
  if (hit) return hit;
  const hosts = bathHosts(site);
  const out = site.rooms.flatMap((r) =>
    (r.niches || []).flatMap((n) => {
      const h = hosts.find((x) => x.room.id === r.id && x.side === n.side);
      return h ? [placeNiche(h, n)] : [];
    }),
  );
  cacheN.set(site, out);
  return out;
}
export function nicheError(site: RabSiteModel, p: PlacedNiche): string {
  const { host: h } = p;
  const dz = h.z0 - (floorBases(site).get(h.floor) ?? 0);
  const hit = sideHoles(site, h.room, h.side).find((q) => q.a < p.off + p.w + 0.05 && q.b > p.off - 0.05 && q.z0 - dz < p.z + p.h + 0.05 && q.z1 - dz > p.z - 0.05);
  if (hit) return `Menabrak ${hit.door ? 'pintu' : 'jendela'} ${hit.label}.`;
  if ((h.room.niches || []).some((n) => n.id !== p.n.id && n.side === h.side && ((q) => q.off < p.off + p.w + 0.03 && q.off + q.w > p.off - 0.03 && q.z < p.z + p.h + 0.03 && q.z + q.h > p.z - 0.03)(placeNiche(h, n)))) return 'Menabrak niche lain.';
  // Niche ruangan sebelah di balik dinding yang sama: bata di antaranya habis.
  const box = [hostPt(h, p.off), hostPt(h, p.off + p.w)];
  for (const o of nichesOf(site)) {
    if (o.host.room.id === h.room.id || o.floor !== p.floor || o.z + o.host.z0 > p.z + h.z0 + p.h || o.z + o.host.z0 + o.h < p.z + h.z0) continue;
    const q = box.map(([x, y]) => hostLocal(o.host, x, y));
    if (q.some((v) => Math.abs(v[1]) > 0.06) || Math.max(q[0][0], q[1][0]) < o.off || Math.min(q[0][0], q[1][0]) > o.off + o.w) continue;
    if (o.deep + p.deep > 2 * h.t2 - NICHE_BACK) return `Tembus ke niche ${o.host.room.name} di balik dinding ini.`;
  }
  return '';
}
export function moveNiche(p: PlacedNiche, off: number, z: number, free = false): RabWallNiche {
  const { host: h } = p;
  const g = (v: number) => (free ? r3(v) : Math.round(v * 20) / 20);
  const mid = (h.f.len - p.w) / 2;
  const o = !free && Math.abs(off - mid) < 0.05 ? mid : h.t2 + g(off - h.t2);
  return { ...p.n, off: r3(clamp(o, h.s0 + 0.05, h.s1 - 0.05 - p.w)), z: r3(clamp(g(z), 0.05, h.H - 0.1 - p.h)) };
}
export type NicheGrip = 'L' | 'R' | 'T' | 'B' | 'DEEP';
export function sizeNiche(p: PlacedNiche, g: NicheGrip, dv: number, free = false): RabWallNiche {
  const { host: h } = p;
  const q = (v: number) => (free ? r3(v) : Math.round(v * 20) / 20);
  if (g === 'DEEP') return { ...p.n, deep: r3(clamp(Math.round((p.deep + dv) * 100) / 100, 0.03, nicheMaxDeep(h))) };
  if (g === 'R') return { ...p.n, off: r3(p.off), w: r3(clamp(q(p.w + dv), 0.15, h.s1 - 0.05 - p.off)) };
  if (g === 'T') return { ...p.n, z: r3(p.z), h: r3(clamp(q(p.h + dv), 0.15, h.H - 0.1 - p.z)) };
  if (g === 'L') {
    const w = clamp(q(p.w - dv), 0.15, p.off + p.w - h.s0 - 0.05);
    return { ...p.n, w: r3(w), off: r3(p.off + p.w - w) };
  }
  const hh = clamp(q(p.h - dv), 0.15, p.z + p.h - 0.05);
  return { ...p.n, h: r3(hh), z: r3(p.z + p.h - hh) };
}
export function newNiche(site: RabSiteModel, h: BathHost, o: number, id: string): RabWallNiche {
  const mk = (off: number, z = 1.1) => moveNiche(placeNiche(h, { id, side: h.side, off, z, w: 0.3, h: 0.3 }), off, z);
  const first = mk(o - 0.15);
  if (!nicheError(site, placeNiche(h, first))) return first;
  // Tempat kosong terdekat di dinding yang sama.
  for (let i = 1; i < 60; i++)
    for (const s of [1, -1]) {
      const n = mk(o - 0.15 + s * i * 0.05);
      if (!nicheError(site, placeNiche(h, n))) return n;
    }
  return first;
}

// ---------------------------------------------------------------- waterproofing dinding

/** Tinggi waterproofing satu sisi (m dari lantai), dibatasi tinggi dinding. */
export function wpHeight(site: Pick<RabSiteModel, 'wp_upstand_cm'>, r: RabRoom, side: number, up: number): number {
  const v = r.wp?.sides?.[side] ?? r.wp?.cm;
  return v == null ? up : clamp(num(v) / 100, 0, num(r.height, 3) || 3);
}
/** Dinding yang dilapis per sisi; hanya bila tinggi waterproofing ruangan diatur sendiri. */
export function wpWalls(site: RabSiteModel, r: RabRoom, up: number, pos: Map<string, Rect>): { area: number; parts: string[] } | null {
  if (!r.wp || (r.wp.cm == null && !Object.keys(r.wp.sides || {}).length)) return null;
  const parts: string[] = [];
  let area = 0;
  r.sides.forEach((s, i) => {
    if (s === 'TERBUKA') return;
    const len = roomClosedLength(r, i);
    const h = wpHeight(site, r, i, up);
    if (!(len > 0) || !(h > 0)) return;
    const holes = sideHoles(site, r, i, pos).reduce((a, q) => a + (q.b - q.a) * Math.max(0, Math.min(q.z1, h) - q.z0), 0);
    area += Math.max(0, len * h - holes);
    parts.push(`${f2(len)} × ${f2(h)}${holes > 0.001 ? ` − bukaan ${f2(holes)}` : ''}`);
  });
  return { area, parts };
}
export function setWp(site: RabSiteModel, roomId: string, cm: number | null, side?: number): RabSiteModel {
  return mapRoom(site, roomId, (r) => {
    if (side == null) return { ...r, wp: cm == null ? undefined : { cm } };
    const sides = { ...(r.wp?.sides || {}) };
    if (cm == null || cm === r.wp?.cm) delete sides[side];
    else sides[side] = cm;
    const wp = clean({ cm: r.wp?.cm, sides: Object.keys(sides).length ? sides : undefined });
    return { ...r, wp: Object.keys(wp).length ? wp : undefined };
  });
}

// ---------------------------------------------------------------- kemiringan ke floor drain

export function roomDrain(site: RabSiteModel, r: RabRoom, pos: Map<string, Rect> = layoutSite(site)): { fd: number; floor: DrainFloor | null } {
  const rc = pos.get(r.id);
  if (!rc) return { fd: 0, floor: null };
  const poly = roomPolyOf(r, rc);
  return { fd: drainsIn(site, r, poly).length, floor: drainFloor(site, r, poly, finishT(site, r)) };
}
export function setDrain(site: RabSiteModel, roomId: string, pct: number | null): RabSiteModel {
  return mapRoom(site, roomId, (r) => {
    const { slope_side: _a, slope_cm: _b, drain_pct: _c, ...ff } = r.floor_finish || {};
    const next = pct ? { ...ff, drain_pct: pct } : ff;
    return { ...r, floor_finish: Object.keys(next).length ? next : undefined };
  });
}
/** Floor drain baru: di dalam shower screen bila ada, selain itu di pojok ruangan yang paling jauh dari pintu. */
export function addDrain(site: RabSiteModel, r: RabRoom): RabSiteModel {
  const pos = layoutSite(site);
  const rc = pos.get(r.id);
  if (!rc) return site;
  const poly = roomPolyOf(r, rc);
  const t2 = drawWallT(site) / 2;
  const c = poly.reduce((a, q): Pt => [a[0] + q[0] / poly.length, a[1] + q[1] / poly.length], [0, 0] as Pt);
  const doors = r.sides.flatMap((_, i) => {
    const f = sideFrame(poly, i);
    return f ? sideHoles(site, r, i, pos).filter((q) => q.door).map((q): Pt => [f.A[0] + (f.d[0] * (q.a + q.b)) / 2, f.A[1] + (f.d[1] * (q.a + q.b)) / 2]) : [];
  });
  const scr = screensOf(site).find((p) => p.host.room.id === r.id);
  let at: Pt;
  if (scr) at = scr.corners.reduce((a, q): Pt => [a[0] + q[0] / 4, a[1] + q[1] / 4], [0, 0] as Pt);
  else {
    const far = (q: Pt) => (doors.length ? Math.min(...doors.map((d) => Math.hypot(d[0] - q[0], d[1] - q[1]))) : 0);
    const k = [...poly].sort((a, b) => far(b) - far(a))[0];
    const L = Math.hypot(c[0] - k[0], c[1] - k[1]) || 1;
    const m = Math.min(L, (t2 + 0.2) * Math.SQRT2);
    at = [k[0] + ((c[0] - k[0]) * m) / L, k[1] + ((c[1] - k[1]) * m) / L];
  }
  const pl = site.plumbing ?? { points: [], pipes: [] };
  return { ...site, plumbing: { ...pl, points: [...pl.points, { id: rabUid(), floor: floorKey(r), kind: 'FLOOR_DRAIN' as const, x: r2(at[0]), y: r2(at[1]) }] } };
}

// ---------------------------------------------------------------- ubah bentuk ruangan & cermin

/** Nomor sisi ruangan berubah / dicerminkan (tanda `to` sama dengan mapArches). */
export function mapBath(r: RabRoom, to: (side: number, mid: number) => { side: number; flip?: number; shift?: number }): Partial<RabRoom> {
  const move = <T extends { side: number; off: number; w: number }>(p: T): T => {
    const t = to(p.side, p.off + p.w / 2);
    return { ...p, side: t.side, off: r3(Math.max(0, t.flip == null ? p.off + (t.shift ?? 0) : t.flip - p.off - p.w)) };
  };
  const swap = (e: ScreenEdge): ScreenEdge => (e === 'L' ? 'R' : e === 'R' ? 'L' : 'F');
  return {
    ...(r.niches ? { niches: r.niches.map(move) } : {}),
    ...(r.screens
      ? {
          screens: r.screens.map((s) => {
            const q = move(s);
            if (to(s.side, s.off + s.w / 2).flip == null) return q;
            return clean({ ...q, open: s.open?.map(swap), door: s.door && { ...s.door, on: swap(s.door.on), s: s.door.on === 'F' ? r3(Math.max(0, s.w - s.door.s - s.door.w)) : s.door.s } });
          }),
        }
      : {}),
    ...(r.wp?.sides ? { wp: { ...r.wp, sides: Object.fromEntries(Object.entries(r.wp.sides).flatMap(([k, v]) => [0, 1e6].map((m) => [to(Number(k), m).side, v]))) } } : {}),
  };
}

// ---------------------------------------------------------------- 3D

const p3 = ([x, y]: Pt, z: number): P3 => [r3(x), r3(y), r3(z)];

export function screenItems(p: PlacedScreen): Item3[] {
  const { z0 } = p.host;
  const color = p.s.frame || FRAME_COLOR;
  const base: Pick<Item3, 'floor' | 'roomId' | 'bath'> = { floor: p.floor, roomId: p.host.room.id, bath: `scr:${p.s.id}` };
  const [zb, zt] = [z0 + p.curb, z0 + p.h];
  const T = num(p.s.mm, SCREEN_MM) / 1000;
  const out: Item3[] = [];
  const bar = (a: Pt, b: Pt, t: number, za: number, zc: number) => out.push({ ...base, kind: 'FRAME', mat: 'ALUMINIUM', color, solid: { type: 'box', p0: a, p1: b, t, z0: za, z1: zc } });
  const tint = p.s.glass === 'BURAM' ? { color: '#eef4f6' } : {};
  for (const e of p.panes) {
    const u: Pt = [(e.b[0] - e.a[0]) / e.len, (e.b[1] - e.a[1]) / e.len];
    const at = (s: number): Pt => [e.a[0] + u[0] * s, e.a[1] + u[1] * s];
    const glass = (a: number, b: number, za: number, zc: number) => b - a > 0.02 && out.push({ ...base, ...tint, kind: 'GLASS', solid: { type: 'box', p0: at(a), p1: at(b), t: T, z0: za, z1: zc } });
    const D = p.door?.on === e.on ? p.door : null;
    const fixed: [number, number][] = D ? [[0, D.s], [D.s + D.w, e.len]] : [[0, e.len]];
    for (const [a, b] of fixed)
      if (b - a > 0.02) {
        glass(a, b, zb, zt);
        bar(at(a), at(b), 0.025, zb - 0.03, zb + 0.02);
      }
    // Rel atas pintu geser; tanpa rel, kaca hanya diberi profil tipis.
    bar(at(0), at(e.len), D?.slide ? 0.04 : 0.018, zt - (D?.slide ? 0.04 : 0.015), zt);
    if (!D) continue;
    glass(D.s + 0.004, D.s + D.w - 0.004, zb + 0.012, zt - 0.02);
    const left = D.s <= e.len - D.s - D.w;
    const hs = left ? D.s : D.s + D.w;
    const os = left ? D.s + D.w - 0.07 : D.s + 0.07;
    if (!D.slide) for (const z of [zb + 0.25, zt - 0.3]) bar(at(hs - 0.035), at(hs + 0.035), 0.025, z, z + 0.07);
    const n: Pt = [-u[1] * 0.03, u[0] * 0.03];
    for (const s of [1, -1]) {
      const q: Pt = [at(os)[0] + n[0] * s, at(os)[1] + n[1] * s];
      out.push({ ...base, kind: 'FRAME', mat: 'ALUMINIUM', color, solid: { type: 'tube', a: p3(q, zb + 0.85), b: p3(q, zb + 1.2), r: 0.01 } });
    }
  }
  if (p.curb > 0)
    for (const e of p.free) out.push({ ...base, kind: 'FURN', mat: 'KERAMIK', color: '#e5e7eb', solid: { type: 'box', p0: e.a, p1: e.b, t: CURB_T, z0: z0 - 0.04, z1: zb } });
  return out;
}

/** Lapisan keramik di dalam niche (lubang dindingnya dipotong di rab3d). k = muka dinding dari as. */
export function nicheItems(p: PlacedNiche): Item3[] {
  const { host: h } = p;
  const color = p.n.color || NICHE_COLOR;
  const T = 0.01;
  const [k1, k0] = [h.t2 + 0.002, h.t2 - p.deep];
  const [a, b, z, zt] = [p.off, p.off + p.w, h.z0 + p.z, h.z0 + p.z + p.h];
  const slab = (o0: number, o1: number, ka: number, kb: number, za: number, zb: number, c = color): Item3 => ({ kind: 'ARCH', mat: 'KERAMIK', floor: p.floor, roomId: h.room.id, bath: `nic:${p.n.id}`, color: c, solid: { type: 'prism', poly: [hostPt(h, o0, ka), hostPt(h, o1, ka), hostPt(h, o1, kb), hostPt(h, o0, kb)], z0: za, z1: zb } });
  return [
    slab(a, b, k0, k0 + T, z, zt),
    slab(a, a + T, k0 + T, k1, z, zt),
    slab(b - T, b, k0 + T, k1, z, zt),
    slab(a + T, b - T, k0 + T, k1, z, z + T),
    slab(a + T, b - T, k0 + T, k1, zt - T, zt),
    ...Array.from({ length: p.shelves }, (_, i) => z + (p.h * (i + 1)) / (p.shelves + 1)).map((q) => slab(a + T, b - T, k0 + T, k1 - 0.005, q - 0.006, q + 0.006)),
  ];
}
export const bathItems = (site: RabSiteModel, floor: number): Item3[] => screensOf(site).flatMap((p) => (p.floor === floor ? screenItems(p) : []));

// ---------------------------------------------------------------- denah

export function bathPrims(site: RabSiteModel, floor: number, pos: Map<string, Rect>): Prim[] {
  const out: Prim[] = [];
  const line = (a: Pt, b: Pt, w?: number, c?: string) => out.push({ k: 'L', layer: 'FURNITUR', x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]), ...(w ? { w } : {}), ...(c ? { c } : {}) });
  for (const r of site.rooms) {
    if (floorKey(r) !== floor || !r.floor_finish?.drain_pct || r.view_hidden) continue;
    const g = roomDrain(site, r, pos).floor;
    if (!g?.facets.length) continue;
    const t2 = drawWallT(site) / 2;
    // Garis lipatan dari sudut ke floor drain + panah arah air di tengah tiap bidang.
    for (const { tri: [D, a, b] } of g.facets) {
      const cut = (q: Pt): Pt => {
        const L = Math.hypot(q[0] - D[0], q[1] - D[1]) || 1;
        const m = Math.max(0, L - t2 * 1.4);
        return [D[0] + ((q[0] - D[0]) * m) / L, D[1] + ((q[1] - D[1]) * m) / L];
      };
      line(cut(a), D, 0.5, '#0284c7');
      const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const L = Math.hypot(m[0] - D[0], m[1] - D[1]);
      if (L < 0.5) continue;
      const P = (k: number): Pt => [D[0] + (m[0] - D[0]) * k, D[1] + (m[1] - D[1]) * k];
      const u: Pt = [(m[0] - D[0]) / L, (m[1] - D[1]) / L];
      const [p, q] = [P(0.62), P(0.36)];
      line(p, q, 1, '#0284c7');
      for (const s of [1, -1]) line(q, [q[0] + u[0] * 0.07 - u[1] * 0.04 * s, q[1] + u[1] * 0.07 + u[0] * 0.04 * s], 1, '#0284c7');
    }
  }
  for (const p of screensOf(site)) {
    if (p.floor !== floor) continue;
    for (const e of p.panes) {
      const u: Pt = [(e.b[0] - e.a[0]) / e.len, (e.b[1] - e.a[1]) / e.len];
      const n: Pt = [-u[1], u[0]];
      const at = (s: number, k = 0): Pt => [e.a[0] + u[0] * s + n[0] * k, e.a[1] + u[1] * s + n[1] * k];
      const D = p.door?.on === e.on ? p.door : null;
      for (const [a, b] of D ? ([[0, D.s], [D.s + D.w, e.len]] as const) : ([[0, e.len]] as const))
        if (b - a > 0.02) for (const k of [-0.012, 0.012]) line(at(a, k), at(b, k));
      if (!D) continue;
      if (D.slide) {
        line(at(D.s, 0.03), at(D.s + D.w, 0.03), 1.2);
        continue;
      }
      // Daun terbuka ke luar kotak shower.
      const left = D.s <= e.len - D.s - D.w;
      const c = p.corners.reduce((a, q): Pt => [a[0] + q[0] / 4, a[1] + q[1] / 4], [0, 0] as Pt);
      const m = at(e.len / 2);
      const side = (m[0] - c[0]) * n[0] + (m[1] - c[1]) * n[1] > 0 ? 1 : -1;
      const hs = left ? D.s : D.s + D.w;
      const dir = left ? 1 : -1;
      const q = (t: number) => at(hs + dir * D.w * Math.cos(t), side * D.w * Math.sin(t));
      line(at(hs), q(Math.PI / 2), 1.2);
      for (let i = 0; i < 8; i++) line(q((Math.PI / 16) * i), q((Math.PI / 16) * (i + 1)), 0.5);
    }
    if (p.curb > 0) for (const e of p.free) {
      const n: Pt = [(-(e.b[1] - e.a[1]) / e.len) * (CURB_T / 2), ((e.b[0] - e.a[0]) / e.len) * (CURB_T / 2)];
      for (const s of [1, -1]) line([e.a[0] + n[0] * s, e.a[1] + n[1] * s], [e.b[0] + n[0] * s, e.b[1] + n[1] * s], 0.5);
    }
  }
  for (const p of nichesOf(site)) {
    if (p.floor !== floor) continue;
    const [k1, k0] = [p.host.t2, p.host.t2 - p.deep];
    const q = [hostPt(p.host, p.off, k1), hostPt(p.host, p.off, k0), hostPt(p.host, p.off + p.w, k0), hostPt(p.host, p.off + p.w, k1)];
    q.slice(1).forEach((b, i) => line(q[i], b, 1.2));
  }
  return out;
}

// ---------------------------------------------------------------- RAB

export interface BathTotals {
  /** Luas kaca per tebal (mm). */
  glass: Map<number, { m2: number; why: string[] }>;
  doors: { swing: number; slide: number };
  profile: number;
  curb: number;
  niche: number;
  /** Luas keramik + waterproofing di dalam niche (m²). */
  nicheM2: number;
  why: { door: string[]; curb: string[]; niche: string[] };
}
export function bathTotals(site: RabSiteModel): BathTotals {
  const t: BathTotals = { glass: new Map(), doors: { swing: 0, slide: 0 }, profile: 0, curb: 0, niche: 0, nicheM2: 0, why: { door: [], curb: [], niche: [] } };
  const times = (r: RabRoom) => unitCount(site.unit_types, r.unit_type_id) || 1;
  for (const p of screensOf(site)) {
    const c = times(p.host.room);
    const name = p.host.room.name;
    const L = p.panes.reduce((a, e) => a + e.len, 0);
    if (L > 0) {
      const mm = num(p.s.mm, SCREEN_MM);
      const g = t.glass.get(mm) ?? { m2: 0, why: [] };
      g.m2 += L * (p.h - p.curb) * c;
      g.why.push(`${name} ${f2(L)} × ${f2(p.h - p.curb)} m${c > 1 ? ` × ${c}` : ''}`);
      t.glass.set(mm, g);
      t.profile += (2 * L + 2 * (p.h - p.curb)) * c;
    }
    if (p.door) {
      t.doors[p.door.slide ? 'slide' : 'swing'] += c;
      t.why.door.push(`${name} ${c}`);
    }
    if (p.curb > 0) {
      const m = p.free.reduce((a, e) => a + e.len, 0);
      t.curb += m * c;
      t.why.curb.push(`${name} ${f2(m)} m`);
    }
  }
  for (const p of nichesOf(site)) {
    const c = times(p.host.room);
    t.niche += c;
    t.nicheM2 += c * (p.w * p.h + 2 * (p.w + p.h) * p.deep + 2 * p.shelves * p.w * p.deep);
    t.why.niche.push(`${p.host.room.name} ${f2(p.w * 100)} × ${f2(p.h * 100)} cm`);
  }
  return t;
}
export function bathNeeds(site: RabSiteModel): { name: string; unit: string; qty: number }[] {
  const t = bathTotals(site);
  return [
    ...[...t.glass].map(([mm, g]) => ({ name: `Kaca tempered ${mm} mm (shower screen)`, unit: 'm2', qty: g.m2 })),
    { name: 'Profil U / klem kaca shower', unit: "m'", qty: t.profile },
    { name: 'Engsel, handel & karet seal pintu shower', unit: 'set', qty: t.doors.swing },
    { name: 'Rel, roda, handel & karet seal pintu shower geser', unit: 'set', qty: t.doors.slide },
    { name: 'Keramik dalam niche (termasuk potongan 15%)', unit: 'm2', qty: t.nicheM2 * 1.15 },
  ].filter((x) => x.qty > 0.001);
}
export const BATH_NEED_ROWS = /^(Shower screen|Pintu shower|Niche dinding)/;
export { DRAIN_PCT };
