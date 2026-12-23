/**
 * Ornamen Arch: hiasan lengkung di muka dinding, tanpa melubangi dindingnya. Terdiri dari list (bingkai menonjol) dan bidang
 * di dalamnya yang rata atau cekung. Bentuknya disimpan sebagai lebar, tinggi kaki, tinggi lengkung, dan dots bebas (opsional).
 * Bisa duduk di atas topian/kantilever: jaraknya dari tengah pelat disimpan, jadi ikut bergeser bersama bukaannya.
 */
import type { RabArch, RabRoom, RabSiteModel } from '@/types/rab';
import { cantGeom } from './rabCantilever';
import { distToSeg, pointInPoly, type Pt } from './rabGeom';
import { headHeight, openingZ } from './rabOpeningSize';
import { floorKey, layoutSite, placeOpenings, roomPolyOf, type Prim } from './rabPlan';
import { unitCount } from './rabRooms';
import { local, rosterHosts, worldOf, type RosterHost, type V3 } from './rabRoster';
import { topianGeom } from './rabTopian';

export const ARCH_W = 1.5;
export const ARCH_LEG = 0.6;
export const ARCH_LIST = 0.1;
export const ARCH_OUT = 0.03;
export const ARCH_DEEP = 0.03;
export const ARCH_LIST_COLOR = '#fafaf7';
export const ARCH_FIELD_COLOR = '#cbb79a';
/** Lengkung rendah: tinggi lengkung = seperempat lebarnya. */
const LOW = 0.25;
const SEG = 48;
const LIM = { w: [0.3, 8], leg: [0, 4], rise: [0.05, 4], lw: [0.03, 0.4], out: [0.01, 0.3] } as const;

const num = (v: unknown, d: number) => (v != null && Number.isFinite(Number(v)) ? Number(v) : d);
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(Math.max(a, b), v));
export const clampArch = (k: keyof typeof LIM, v: number) => r3(clamp(v, LIM[k][0], LIM[k][1]));

export type ArchPreset = 'BULAT' | 'RENDAH' | 'BEBAS';
export const ARCH_PRESETS: ArchPreset[] = ['BULAT', 'RENDAH', 'BEBAS'];
export const ARCH_PRESET_LABEL: Record<ArchPreset, string> = { BULAT: 'Setengah lingkaran', RENDAH: 'Lengkung rendah', BEBAS: 'Bentuk bebas' };

export const riseOf = (a: Pick<RabArch, 'w' | 'rise'>) => num(a.rise, a.w / 2);
export const heightOf = (a: Pick<RabArch, 'w' | 'leg' | 'rise'>) => r3(a.leg + riseOf(a));
export const listW = (a: Pick<RabArch, 'w' | 'lw'>) => Math.min(num(a.lw, ARCH_LIST), a.w / 3);
export const archOut = (a: Pick<RabArch, 'out'>) => num(a.out, ARCH_OUT);
export const presetOf = (a: RabArch): ArchPreset | null => (a.pts?.length ? 'BEBAS' : a.rise == null || Math.abs(a.rise - a.w / 2) < 0.002 ? 'BULAT' : Math.abs(a.rise - a.w * LOW) < 0.006 ? 'RENDAH' : null);
export const presetPatch = (a: Pick<RabArch, 'w' | 'rise' | 'pts'>, p: ArchPreset): Partial<RabArch> =>
  p === 'BULAT' ? { rise: undefined, pts: undefined } : p === 'RENDAH' ? { rise: r3(a.w * LOW), pts: undefined } : { pts: a.pts?.length ? a.pts : dotsOf(a) };

/** Tinggi lengkung (dari garis pangkalnya) di jarak x dari kiri, tanpa dots. */
function plainCurve(w: number, R: number): Pt[] {
  if (R > w / 2 + 1e-6) return Array.from({ length: SEG + 1 }, (_, i): Pt => [(w / 2) * (1 - Math.cos((Math.PI * i) / SEG)), R * Math.sin((Math.PI * i) / SEG)]);
  const r = (w * w) / 4 / (2 * R) + R / 2;
  const half = Math.asin(Math.min(1, w / 2 / r));
  return Array.from({ length: SEG + 1 }, (_, i): Pt => {
    const g = -half + (2 * half * i) / SEG;
    return [w / 2 + r * Math.sin(g), R - r + r * Math.cos(g)];
  });
}

/** Tiga dots awal bentuk bebas, tepat di lengkung yang sedang dipakai ([bagian lebar, bagian tinggi lengkung]). */
export function dotsOf(a: Pick<RabArch, 'w' | 'rise'>): Pt[] {
  const R = riseOf(a);
  const c = plainCurve(a.w, R);
  return [1, 2, 3].map((k): Pt => [r3(c[(SEG * k) / 4][0] / a.w), r3(c[(SEG * k) / 4][1] / R)]);
}

/** Garis luar lengkung dari pangkal kiri ke pangkal kanan [x, z dari kaki]; x tidak pernah mundur. */
export function archCurve(a: Pick<RabArch, 'w' | 'leg' | 'rise' | 'pts'>): Pt[] {
  const R = riseOf(a);
  if (!a.pts?.length) return plainCurve(a.w, R).map(([x, z]) => [x, z + a.leg]);
  const P: Pt[] = [[0, a.leg], ...a.pts.map(([x, z]): Pt => [x * a.w, a.leg + z * R]), [a.w, a.leg]];
  const n = P.length;
  // Titik bayangan di kedua ujung membuat lengkung berangkat tegak lurus ke atas dari kakinya.
  const Q: Pt[] = [[P[1][0], 2 * P[0][1] - P[1][1]], ...P, [P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1]]];
  const out: Pt[] = [P[0]];
  const m = Math.max(6, Math.round(SEG / (n - 1)));
  for (let i = 1; i < n; i++)
    for (let k = 1; k <= m; k++) {
      const t = k / m;
      const [p0, p1, p2, p3] = [Q[i - 1], Q[i], Q[i + 1], Q[i + 2]];
      const f = (j: 0 | 1) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t);
      out.push([clamp(f(0), out[out.length - 1][0], a.w), Math.max(0.01, f(1))]);
    }
  return out;
}

export interface ArchShape {
  /** Garis luar & garis dalam list, titik demi titik sepasang, dari kaki kiri ke kaki kanan [x, z dari kaki]. */
  outer: Pt[];
  inner: Pt[];
  /** Tinggi tertinggi (m), panjang list (m') & luas bidang (m²) menurut garis luarnya. */
  top: number;
  len: number;
  area: number;
}

export function archShape(a: RabArch): ArchShape {
  const curve = archCurve(a);
  const raw: Pt[] = [[0, 0], ...curve, [a.w, 0]];
  const outer = raw.filter((p, i) => !i || Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) > 1e-5);
  const lw = listW(a);
  const dir = (i: number): Pt => {
    const [p, q] = [outer[i], outer[i + 1]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  };
  const inner = outer.map((p, i): Pt => {
    if (i === 0) return [lw, 0];
    if (i === outer.length - 1) return [a.w - lw, 0];
    const [u, v] = [dir(i - 1), dir(i)];
    // Bidang ada di sebelah kanan arah jalan; sudutnya disambung miring (maks. 2 × lebar list).
    const n: Pt = [u[1] + v[1], -u[0] - v[0]];
    const k = lw / Math.max(0.5, (n[0] * u[1] - n[1] * u[0]) / (Math.hypot(...n) || 1)) / (Math.hypot(...n) || 1);
    return [clamp(p[0] + n[0] * k, lw, a.w - lw), Math.max(0, p[1] + n[1] * k)];
  });
  // Garis dalam tidak boleh mundur supaya bidangnya tidak melipat.
  for (let i = 1; i < inner.length; i++) if (inner[i][0] < inner[i - 1][0]) inner[i] = [inner[i - 1][0], inner[i][1]];
  let len = 0;
  let area = 0;
  for (let i = 1; i < outer.length; i++) {
    const [p, q] = [outer[i - 1], outer[i]];
    len += Math.hypot(q[0] - p[0], q[1] - p[1]);
    area += ((p[1] + q[1]) / 2) * (q[0] - p[0]);
  }
  return { outer, inner, top: Math.max(...outer.map((p) => p[1])), len, area };
}

// ---------------------------------------------------------------- letak

/** Pelat topian/kantilever di satu muka dinding, sebagai tempat duduk arch. */
export interface ArchSeat {
  key: string;
  a: number;
  b: number;
  z: number;
}
export interface ArchHost extends RosterHost {
  room: RabRoom;
  side: number;
  /** +1 = normal host mengarah ke luar ruangan. */
  out: 1 | -1;
  seats: ArchSeat[];
  /** Pelat topian & bingkai kantilever yang tidak boleh ditabrak (hanya muka luar). */
  plates: { a: number; b: number; z0: number; z1: number }[];
}
export interface ArchItem {
  id: string;
  p: RabArch;
  host: ArchHost;
  s0: number;
  s1: number;
  z0: number;
  z1: number;
  /** Arah muka di dinding: tanda normal host. */
  dir: 1 | -1;
  shape: ArchShape;
}

const cache = new WeakMap<RabSiteModel, Map<number, ArchHost[]>>();

export function archHosts(site: RabSiteModel, floor: number): ArchHost[] {
  let m = cache.get(site);
  if (!m) cache.set(site, (m = new Map()));
  const hit = m.get(floor);
  if (hit) return hit;
  const pos = layoutSite(site);
  const ops = placeOpenings(site, pos).filter((o) => o.topian);
  const list = rosterHosts(site, floor, (o, H) => openingZ(o, H, headHeight(site)))
    .filter((h) => h.on.startsWith('S:'))
    .flatMap((h): ArchHost[] => {
      const room = site.rooms.find((r) => r.id === h.roomId);
      const rc = room && pos.get(room.id);
      if (!room || !rc) return [];
      const c = worldOf(h, h.L / 2, 0.05);
      const host: ArchHost = { ...h, room, side: Number(h.on.slice(2)), out: pointInPoly(roomPolyOf(room, rc), c[0], c[1]) ? -1 : 1, seats: [], plates: [] };
      for (const o of ops) {
        const r = site.rooms.find((x) => x.id === o.room_id);
        const z = r && floorKey(r) === floor ? openingZ(o, h.H, headHeight(site)) : null;
        const g = z && topianGeom(site, o, pos);
        const c = z && o.topian!.box ? cantGeom(site, o, pos) : null;
        if (!z || (!g && !c)) continue;
        const q = (g ? g.pts : c!.plates.flatMap((p) => p.top.map((v): Pt => [c!.mid[0] + c!.u[0] * v[0] + c!.n[0] * v[1], c!.mid[1] + c!.u[1] * v[0] + c!.n[1] * v[1]]))).map((p) => local(host, p));
        if (!q.length || q.every((p) => p[1] * host.out <= 0) || Math.min(...q.map((p) => Math.abs(p[1]))) > 0.3) continue;
        const [a, b] = [Math.min(...q.map((p) => p[0])), Math.max(...q.map((p) => p[0]))];
        if (b < 0.02 || a > h.L - 0.02) continue;
        const top = g ? z[1] + g.gap + g.t : null;
        if (top != null) host.seats.push({ key: `${o.room_id}:${o.opening_idx}:${o.unit_idx}`, a, b, z: r3(top) });
        host.plates.push(c ? { a, b, z0: c.z0, z1: c.z1 } : { a, b, z0: z[1] + g!.gap, z1: top! });
      }
      return [host];
    });
  m.set(floor, list);
  return list;
}

/** Kunci pelat disimpan tanpa id ruangan (`bukaan:unit`), jadi tetap sah di salinan unit. */
const seatKey = (h: ArchHost, s: ArchSeat) => (s.key.startsWith(`${h.room.id}:`) ? s.key.slice(h.room.id.length + 1) : null);
export const seatOf = (h: ArchHost, p: RabArch): ArchSeat | null => (p.sit && p.face !== 'IN' ? (h.seats.find((s) => seatKey(h, s) === p.sit!.on) ?? null) : null);

export function archItem(host: ArchHost, p0: RabArch): ArchItem {
  const seat = seatOf(host, p0);
  const p = seat ? { ...p0, s: r3((seat.a + seat.b) / 2 + p0.sit!.d - p0.w / 2), z: seat.z } : p0;
  const shape = archShape(p);
  return { id: p.id, p, host, s0: p.s, s1: r3(p.s + p.w), z0: p.z, z1: r3(p.z + shape.top), dir: (p.face === 'IN' ? -host.out : host.out) as 1 | -1, shape };
}

export const archItems = (site: RabSiteModel, floor: number): ArchItem[] => (site.rooms.some((r) => r.arches?.length) ? archHosts(site, floor).flatMap((h) => (h.room.arches ?? []).filter((a) => a.side === h.side).map((a) => archItem(h, a))) : []);
/** Semua arch proyek (semua lantai). */
export const allArches = (site: RabSiteModel): ArchItem[] => (site.rooms.some((r) => r.arches?.length) ? [...new Set(site.rooms.filter((r) => r.arches?.length).map(floorKey))].flatMap((f) => archItems(site, f)) : []);

/** Tinggi garis luar tertinggi di rentang [a, b] (dari kiri arch); null = tidak bersinggungan. */
function topIn(sh: ArchShape, w: number, a: number, b: number): number | null {
  const [p, q] = [Math.max(0, a), Math.min(w, b)];
  if (q - p < 0.002) return null;
  let t = 0;
  for (let i = 1; i < sh.outer.length; i++) {
    const [u, v] = [sh.outer[i - 1], sh.outer[i]];
    if (v[0] < p || u[0] > q) continue;
    const at = (x: number) => (v[0] - u[0] < 1e-9 ? Math.max(u[1], v[1]) : u[1] + ((v[1] - u[1]) * (clamp(x, u[0], v[0]) - u[0])) / (v[0] - u[0]));
    t = Math.max(t, at(p), at(q), ...(u[0] >= p ? [u[1]] : []), ...(v[0] <= q ? [v[1]] : []));
  }
  return t;
}

/** Alasan arch tidak bisa di posisinya; kosong = boleh. */
export function archError(it: ArchItem): string {
  const E = 0.002;
  const h = it.host;
  if (it.s0 < -E || it.s1 > h.L + E) return 'Arch keluar dari ujung dinding.';
  if (it.z0 < -E || it.z1 > h.H + E) return 'Arch lebih tinggi dari dindingnya.';
  const hits = (o: { a: number; b: number; z0: number; z1: number }) => {
    if (o.z1 < it.z0 + E) return false;
    const t = topIn(it.shape, it.p.w, o.a - it.s0 + E, o.b - it.s0 - E);
    return t != null && o.z0 < it.z0 + t - E;
  };
  const hole = h.holes.find(hits);
  if (hole) return hole.id ? 'Bertabrakan dengan roster.' : 'Bertabrakan dengan pintu atau jendela.';
  if (it.p.face !== 'IN' && h.plates.some((o) => hits({ ...o, z1: o.z1 - 0.004 }))) return 'Bertabrakan dengan topian atau kantilever.';
  const other = (h.room.arches ?? []).filter((a) => a.id !== it.id && a.side === h.side && (a.face === 'IN') === (it.p.face === 'IN')).map((a) => archItem(h, a));
  return other.some((o) => o.s0 < it.s1 - E && o.s1 > it.s0 + E && o.z0 < it.z1 - E && o.z1 > it.z0 + E) ? 'Bertabrakan dengan arch lain.' : '';
}

const near = (cand: number[], v: number, free?: boolean, tol = 0.06) => (free ? undefined : cand.filter((c) => Math.abs(c - v) < tol).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0]);
const grid = (v: number, free?: boolean) => (free ? r3(v) : r3(Math.round(v * 20) / 20));

/** Pelat di bawah arch: yang paling tinggi di antara pelat yang ditindih tengahnya. */
export const seatUnder = (h: ArchHost, s: number, w: number): ArchSeat | null => h.seats.filter((q) => seatKey(h, q) && s + w / 2 > q.a - 0.05 && s + w / 2 < q.b + 0.05).sort((a, b) => b.z - a.z)[0] ?? null;

/** Geser arch. Dekat puncak pelat = duduk di atasnya; ditarik menjauh = lepas. */
export function moveArch(it: ArchItem, s: number | null, z: number | null, free?: boolean): RabArch {
  const { host: h, p } = it;
  const mids = [h.L / 2, ...h.holes.map((o) => (o.a + o.b) / 2), ...(p.face === 'IN' ? [] : h.seats.map((q) => (q.a + q.b) / 2))].map((v) => v - p.w / 2);
  const edges = [0, h.L - p.w, ...h.holes.flatMap((o) => [o.a, o.b, o.a - p.w, o.b - p.w]), ...(p.face === 'IN' ? [] : h.seats.flatMap((q) => [q.a, q.b - p.w]))];
  const s1 = s == null ? p.s : clamp(near([...mids, ...edges], s, free) ?? grid(s, free), 0, Math.max(0, h.L - p.w));
  const top = it.shape.top;
  const seat = p.face === 'IN' ? null : seatUnder(h, s1, p.w);
  const z1 = z == null ? p.z : clamp(near([...(seat ? [seat.z] : []), 0, h.H - top, ...h.holes.map((o) => o.z1)], z, free) ?? grid(z, free), 0, Math.max(0, h.H - top));
  // Geser mendatar: duduknya mengikuti selama masih di atas pelat yang sama.
  const sits = seat && (z != null || p.sit) && Math.abs(z1 - seat.z) < 0.004;
  return clean({ ...p, s: r3(s1), z: sits ? seat.z : r3(z1), sit: sits ? { on: seatKey(h, seat)!, d: r3(s1 + p.w / 2 - (seat.a + seat.b) / 2) } : undefined });
}
/** Dudukkan di pelat di bawahnya; null = tidak ada pelat. */
export function sitArch(it: ArchItem): RabArch | null {
  const seat = it.p.face === 'IN' ? null : seatUnder(it.host, it.s0, it.p.w);
  return seat && clean({ ...it.p, z: seat.z, sit: { on: seatKey(it.host, seat)!, d: r3(it.s0 + it.p.w / 2 - (seat.a + seat.b) / 2) } });
}

export type ArchGrip = 'L' | 'R' | 'T' | 'LEG' | 'OUT';
/** Tarik satu pegangan sejauh d (m, ke kanan/atas/keluar). */
export function sizeArch(it: ArchItem, g: ArchGrip, d: number, free?: boolean): RabArch {
  const { p, host: h } = it;
  if (g === 'OUT') return clean({ ...p, out: clampArch('out', free ? archOut(p) + d : Math.round((archOut(p) + d) * 100) / 100) });
  if (g === 'T') {
    // Puncak ditarik: tinggi lengkungnya berubah, kakinya tetap. Bentuk bebas ikut meregang.
    const k = p.pts?.length ? (it.shape.top - p.leg) / riseOf(p) : 1;
    const want = it.shape.top + d - p.leg;
    const max = h.H - it.z0 - p.leg;
    const v = near([p.w / 2, p.w * LOW, max], want, free, 0.03) ?? grid(want, free);
    const rise = clampArch('rise', Math.min(v, max) / Math.max(0.2, k));
    return clean({ ...p, rise: Math.abs(rise - p.w / 2) < 0.002 ? undefined : rise });
  }
  if (g === 'LEG') return clean({ ...p, leg: clampArch('leg', Math.min(grid(p.leg + d, free), h.H - it.z0 - (it.shape.top - p.leg))) });
  const [lo, hi] = [it.s0, it.s1];
  const cand = [0, h.L, h.L / 2, ...h.holes.flatMap((o) => [o.a, o.b]), ...(p.face === 'IN' ? [] : h.seats.flatMap((q) => [q.a, q.b]))];
  const at = (g === 'L' ? lo : hi) + d;
  const snap = clamp(near(cand, at, free, 0.04) ?? grid(at, free), 0, h.L);
  const w = clampArch('w', g === 'L' ? hi - snap : snap - lo);
  const s = g === 'L' ? r3(hi - w) : lo;
  return withW({ ...p, s }, w, p.sit ? { ...p.sit, d: r3(p.sit.d + (s + w / 2) - (lo + hi) / 2) } : undefined);
}
/** Ganti lebar; lengkung rendah menjaga perbandingannya, ukuran sendiri menjaga tingginya. */
export function withW(p: RabArch, w: number, sit = p.sit): RabArch {
  const low = p.rise != null && !p.pts && presetOf(p) === 'RENDAH';
  return clean({ ...p, w: r3(w), sit, ...(low ? { rise: r3(w * LOW) } : {}) });
}

/** Geser dot ke-i ke [x, z dari kaki] (m); tetap di antara dot tetangganya. */
export function dragDot(p: RabArch, i: number, x: number, z: number, maxTop: number): RabArch {
  const pts = [...(p.pts ?? [])];
  const g = 0.04 / p.w;
  const [a, b] = [(i ? pts[i - 1][0] : 0) + g, (i < pts.length - 1 ? pts[i + 1][0] : 1) - g];
  const R = riseOf(p);
  pts[i] = [r3(clamp(x / p.w, a, b)), r3((clamp(z, 0.05, maxTop) - p.leg) / R)];
  return { ...p, pts };
}
/** Tambah dot di tengah ruas ke-i (0 = dari kaki kiri), tepat di lengkungnya. */
export function addDot(p: RabArch, i: number): RabArch {
  const P: Pt[] = [[0, 0], ...(p.pts ?? []), [1, 0]];
  const q = midDot(p, i);
  return { ...p, pts: [...P.slice(1, i + 1), [r3(q[0] / p.w), r3((q[1] - p.leg) / riseOf(p))], ...P.slice(i + 1, -1)] as Pt[] };
}
export function midDot(p: RabArch, i: number): Pt {
  const c = archCurve(p);
  const m = (c.length - 1) / ((p.pts?.length ?? 0) + 1);
  return c[Math.round((i + 0.5) * m)];
}
export const delDot = (p: RabArch, i: number): RabArch => ((p.pts?.length ?? 0) > 1 ? { ...p, pts: p.pts!.filter((_, k) => k !== i) } : p);

export const clean = (p: RabArch): RabArch => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) as unknown as RabArch;

/** Dinding & muka terdekat dari satu titik denah: sisi kursor terhadap as dinding menentukan mukanya. */
export function nearestFace(hosts: ArchHost[], x: number, y: number, tol = 0.6): { host: ArchHost; face: 'IN' | undefined } | null {
  let best: { host: ArchHost; face: 'IN' | undefined; d: number } | null = null;
  for (const h of hosts) {
    const d = distToSeg([x, y], h.A, h.B);
    if (d > tol) continue;
    const inside = local(h, [x, y])[1] * h.out < 0;
    // Dinding bersama: pilih ruangan yang memuat kursor. Muka luar dinding tetangga tidak kelihatan.
    const shut = h.room.sides[h.side] === 'DEMPET_TETANGGA';
    const cost = d + (inside ? 0 : h.room.sides[h.side] === 'LUAR' ? 0.0001 : 0.001);
    if (!best || cost < best.d - 1e-6) best = { host: h, face: inside || shut ? 'IN' : undefined, d: cost };
  }
  return best;
}

/** Arch baru di sekitar titik s: duduk di pelat bila ada, selain itu di tempat kosong terdekat. null = tidak ada tempat. */
export function newArch(h: ArchHost, face: 'IN' | undefined, s: number, preset: ArchPreset, id: string): RabArch | null {
  for (const w of [ARCH_W, 1.2, 0.9, 0.6]) {
    if (w > h.L + 0.001) continue;
    for (const leg of [ARCH_LEG, 0.4, 0.2, 0]) {
      const b0: RabArch = { id, side: h.side, ...(face ? { face } : {}), s: r3(clamp(s - w / 2, 0, h.L - w)), z: 0, w, leg: leg * (w / ARCH_W) };
      const base = clean({ ...b0, leg: r3(b0.leg), ...presetPatch(b0, preset) });
      const it = archItem(h, base);
      const sat = sitArch(it);
      if (sat && !archError(archItem(h, sat))) return sat;
      const spots = [base.s, ...h.holes.flatMap((o) => [o.b + 0.1, o.a - 0.1 - w]), 0, h.L - w].filter((v) => v >= 0 && v <= h.L - w + 1e-6).sort((a, b) => Math.abs(a - base.s) - Math.abs(b - base.s));
      for (const q of spots)
        for (const z of [0.8, 0.4, 0]) {
          const p = moveArch(it, q, z);
          if (!archError(archItem(h, p))) return p;
        }
    }
  }
  return null;
}

/** Simpan arch ke ruangan `roomId` (pindah bila sebelumnya di ruangan lain); p null = hapus. */
export function saveArch(site: RabSiteModel, id: string, roomId: string | null, p: RabArch | null): RabSiteModel {
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      const at = r.arches?.findIndex((x) => x.id === id) ?? -1;
      const mine = r.id === roomId && !!p;
      if (at < 0 && !mine) return r;
      const list = [...(r.arches ?? [])];
      if (mine) at < 0 ? list.push(clean(p!)) : (list[at] = clean(p!));
      else list.splice(at, 1);
      const { arches: _, ...rest } = r;
      return (list.length ? { ...rest, arches: list } : rest) as RabRoom;
    }),
  };
}

/** Nomor sisi berubah (dots ruangan ditambah/dihapus, cermin); aturannya sama dengan mapRosters. */
export function mapArches(list: RabRoom['arches'], to: (side: number, mid: number) => { side: number; flip?: number; shift?: number }): { arches?: RabArch[] } {
  if (!list) return {};
  return {
    arches: list.map((p) => {
      const t = to(p.side, p.s + p.w / 2);
      if (t.flip == null) return { ...p, side: t.side, s: r3(Math.max(0, p.s + (t.shift ?? 0))) };
      return clean({ ...p, side: t.side, s: r3(Math.max(0, t.flip - p.s - p.w)), pts: p.pts?.map(([x, z]): Pt => [r3(1 - x), z]).reverse(), sit: p.sit && { ...p.sit, d: -p.sit.d } });
    }),
  };
}

// ---------------------------------------------------------------- denah & 3D

export function archPrims(list: ArchItem[], wallT: number): Prim[] {
  const out: Prim[] = [];
  for (const it of list) {
    if (archError(it)) continue;
    const [a, b] = [wallT / 2, wallT / 2 + archOut(it.p)].map((v) => v * it.dir);
    const q = [worldOf(it.host, it.s0, a), worldOf(it.host, it.s0, b), worldOf(it.host, it.s1, b), worldOf(it.host, it.s1, a)];
    q.slice(1).forEach((p, i) => out.push({ k: 'L', layer: 'TOPIAN', x1: r3(q[i][0]), y1: r3(q[i][1]), x2: r3(p[0]), y2: r3(p[1]) }));
  }
  return out;
}

/**
 * Lubang bertingkat untuk bidang cekung: tepinya selalu tertutup list, jadi dari depan yang tampak hanya lengkungnya.
 * Hasil [x0, x1, puncak] dari kiri arch.
 */
export function deepSteps(a: RabArch, sh: ArchShape): [number, number, number][] {
  const lw = listW(a);
  const at = (L: Pt[], x: number) => {
    let z = 0;
    for (let i = 1; i < L.length; i++) if (L[i - 1][0] <= x + 1e-9 && L[i][0] >= x - 1e-9) z = Math.max(z, L[i][0] - L[i - 1][0] < 1e-9 ? Math.max(L[i][1], L[i - 1][1]) : L[i - 1][1] + ((L[i][1] - L[i - 1][1]) * (x - L[i - 1][0])) / (L[i][0] - L[i - 1][0]));
    return z;
  };
  const out: [number, number, number][] = [];
  const N = 90;
  const [x0, x1] = [lw * 0.5, a.w - lw * 0.5];
  const xs = Array.from({ length: N + 1 }, (_, i) => x0 + ((x1 - x0) * i) / N);
  const lo = xs.map((x) => at(sh.inner, clamp(x, lw, a.w - lw)));
  const hi = xs.map((x) => at(sh.outer, x));
  let i = 0;
  while (i < N) {
    let j = i + 1;
    let [mx, mn] = [Math.max(lo[i], lo[j]), Math.min(hi[i], hi[j])];
    while (j < N && Math.max(mx, lo[j + 1]) < Math.min(mn, hi[j + 1]) - 0.004) {
      j++;
      mx = Math.max(mx, lo[j]);
      mn = Math.min(mn, hi[j]);
    }
    out.push([xs[i], xs[j], Math.max(0.01, Math.min(mn - 0.002, (Math.max(mx, 0) + mn) / 2))]);
    i = j;
  }
  return out;
}

/** Segitiga list & bidang: [sepanjang dari kiri arch, keluar dari muka dinding, tinggi dari kaki]. */
export function archTris(a: RabArch, sh: ArchShape, deep: number): { list: V3[]; field: V3[] } {
  const list: V3[] = [];
  const field: V3[] = [];
  const quad = (o: V3[], n: V3, p: V3, q: V3, r: V3, s: V3) => {
    const [u, v] = [[0, 1, 2].map((k) => r[k] - p[k]), [0, 1, 2].map((k) => s[k] - q[k])];
    const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    c[0] * n[0] + c[1] * n[1] + c[2] * n[2] >= 0 ? o.push(p, q, r, p, r, s) : o.push(p, s, r, p, r, q);
  };
  const [Y, B] = [archOut(a), -deep];
  const { outer: O, inner: I } = sh;
  for (let i = 1; i < O.length; i++) {
    const [p, q, r, s] = [O[i - 1], O[i], I[i], I[i - 1]];
    const v = (g: Pt, y: number): V3 => [g[0], y, g[1]];
    const n: V3 = [-(q[1] - p[1]), 0, q[0] - p[0]];
    quad(list, [0, 1, 0], v(p, Y), v(q, Y), v(r, Y), v(s, Y));
    quad(list, n, v(p, 0), v(q, 0), v(q, Y), v(p, Y));
    quad(list, [-n[0], 0, -n[2]], v(s, B), v(r, B), v(r, Y), v(s, Y));
    const f = 0.003 - deep;
    if (r[0] - s[0] > 1e-6) quad(field, [0, 1, 0], [s[0], f, 0], [r[0], f, 0], [r[0], f, r[1]], [s[0], f, s[1]]);
  }
  const n = O.length - 1;
  for (const [p, q] of [[O[0], I[0]], [I[n], O[n]]]) quad(list, [0, 0, -1], [p[0], B, 0], [q[0], B, 0], [q[0], Y, 0], [p[0], Y, 0]);
  return { list, field };
}

/** Segitiga arch di koordinat dunia; `face` = jarak muka dinding dari asnya, `z` = elevasi lantai. */
export function archMesh(it: ArchItem, z: number, face: number, deep: number): { list: V3[]; field: V3[] } {
  const t = archTris(it.p, it.shape, deep);
  // Muka yang normalnya berlawanan dengan host tercermin, jadi urutan segitiganya dibalik.
  const w = (l: V3[]) => {
    const o = l.map(([s, y, v]): V3 => [...worldOf(it.host, it.s0 + s, it.dir * (face + y)), z + it.host.dz + it.z0 + v] as V3);
    if (it.dir < 0) for (let i = 0; i + 2 < o.length; i += 3) [o[i + 1], o[i + 2]] = [o[i + 2], o[i + 1]];
    return o;
  };
  return { list: w(t.list), field: w(t.field) };
}

// ---------------------------------------------------------------- hitungan

const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
/** Luas bidang arch di satu ruangan (semua, atau satu sisi muka luarnya): sudah bercat sendiri, jadi dikurangi dari cat dinding. */
export const archFieldArea = (r: Pick<RabRoom, 'arches' | 'sides'>, outerSide?: number): number =>
  (r.arches ?? []).reduce((t, a) => t + (r.sides[a.side] === 'TERBUKA' || (outerSide != null && (a.side !== outerSide || a.face === 'IN')) ? 0 : archShape(a).area), 0);

export interface ArchTotals {
  n: number;
  len: number;
  area: number;
  why: string;
}
/** Panjang list & luas bidang seluruh proyek, sudah dikali jumlah unit. */
export function archTotals(site: RabSiteModel): ArchTotals {
  const out: ArchTotals = { n: 0, len: 0, area: 0, why: '' };
  const why: string[] = [];
  const ids = new Set(site.rooms.map((r) => r.id));
  for (const r of [...site.rooms, ...(site.calc_area_rooms || []).filter((x) => !ids.has(x.id))]) {
    const n = unitCount(site.unit_types, r.unit_type_id) || 1;
    for (const a of r.arches ?? []) {
      if (r.sides[a.side] === 'TERBUKA') continue;
      const sh = archShape(a);
      out.n += n;
      out.len += sh.len * n;
      out.area += sh.area * n;
      why.push(`${r.name} ${f2(a.w)} × ${f2(sh.top)} m${n > 1 ? ` × ${n} unit` : ''}`);
    }
  }
  return { ...out, len: r3(out.len), area: r3(out.area), why: why.join(' + ') };
}
