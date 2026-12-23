/**
 * Update 22 Des malam #2 (Batch 3): LED strip putih & RGB. Jalurnya di tepi level plafon, di pertemuan dinding & plafon, atau
 * di dinding (mendatar / tegak); terputus di pintu & jendela. Satu strip = satu titik listrik, dihitung per meter.
 */
import type { RabLedPlace, RabLedStrip, RabRoom, RabSiteModel, RabWallDecor } from '@/types/rab';
import { drawWallT, floorKey, layoutSite, roomPolyOf, type Prim, type Rect } from './rabPlan';
import { floorBases, roomElev } from './rabElevation';
import { ceilingTopZ } from './rabCeiling';
import { ceilingClear } from './rabFloorFinish';
import { ceilDropAt, ceilSteps, ceilZones, hasCeilLevels } from './rabCeilLevels';
import { distToSeg, pointInPoly, type Pt } from './rabGeom';
import { KELVIN_MAX, KELVIN_MIN, kelvinHex, lampMountZ, type PlacedLamp } from './rabLamp';
import { parentKelvin, parentWatt } from './rabUniversal';
import { sideFrame } from './rabElec';
import { sideHoles } from './rabElecEdit';
import { rabUid } from './rabStore';
import { decorAsLeds, decorFromLeds, decorLedRuns, decorLeds, decorsOf, patchDecorLed } from './rabWallDecor';

type P3 = [number, number, number];

export const LED_PLACE_LABEL: Record<RabLedPlace, string> = {
  LEVEL: 'Tepi level plafon',
  WALL_TOP: 'Pertemuan dinding & plafon',
  WALL_H: 'Mendatar di dinding',
  WALL_V: 'Tegak di dinding',
};
export const LED_WATT = 10;
export const LED_KELVIN = 3000;
export const LED_GAP = 0.6;
/** Adaptor 12 V yang dihitung RAB (W), dengan cadangan 20%. */
export const LED_PSU_W = 120;
export const LED_RGB = '#a855f7';
/** Jarak strip dari permukaan (m) & lebar sapuan cahaya di permukaan sebelahnya. */
const OFF = 0.012;
const WASH = 0.5;

const num = (v: unknown, d = 0) => (v != null && Number.isFinite(Number(v)) ? Number(v) : d);
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export const ledWatt = (l: RabLedStrip, site: Pick<RabSiteModel, 'universal'>) => clamp(parentWatt(site, l, 'LED') ?? (num(l.watt) || LED_WATT), 1, 60);
export const ledKelvin = (l: RabLedStrip, site: Pick<RabSiteModel, 'universal'>) => clamp(parentKelvin(site, l) ?? (num(l.kelvin) || LED_KELVIN), KELVIN_MIN, KELVIN_MAX);
export const ledColor = (l: RabLedStrip, site: Pick<RabSiteModel, 'universal'>) => l.rgb || kelvinHex(ledKelvin(l, site));
export const ledLines = (l: RabLedStrip) => clamp(Math.round(num(l.n, 1)) || 1, 1, 30);
export const ledGap = (l: RabLedStrip) => Math.max(0.05, num(l.gap) || LED_GAP);
export const ledKey = (roomId: string, id: string) => `${roomId}|${id}#0`;

/** Bidang yang tersapu cahaya: melebar `w` m ke arah `dir` mulai dari strip yang digeser `off`. */
export interface LedWash {
  dir: P3;
  off: P3;
  w: number;
}
export interface LedRun {
  a: P3;
  b: P3;
  /** Arah ke dalam ruangan (untuk titik cahaya). */
  n: P3;
  wash: LedWash[];
}
export interface PlacedLed {
  led: RabLedStrip;
  room: RabRoom;
  floor: number;
  key: string;
  runs: LedRun[];
  /** Panjang total (m) & daya total (W). */
  len: number;
  watt: number;
  color: string;
  label: string;
}

export const ledName = (l: RabLedStrip) => `LED strip ${l.rgb ? 'RGB' : 'putih'}`;

/** Batch 21: semua LED ruangan, termasuk milik panel kisi & rak. */
export const roomLeds = (r: RabRoom): RabLedStrip[] => [...(r.leds || []), ...decorLeds(r)];
export const roomLedName = (r: RabRoom, l: RabLedStrip) => {
  const d = r.leds?.some((x) => x.id === l.id) ? undefined : r.wall_decor?.find((x) => x.id === l.id);
  return d ? `LED ${d.kind === 'SLAT' ? 'panel kisi' : 'rak'} ${l.rgb ? 'RGB' : 'putih'}` : ledName(l);
};

/** Panjang & rentang pasang satu sisi (dari muka dinding ke muka dinding). */
export function ledSpan(site: RabSiteModel, r: RabRoom, l: RabLedStrip, poly: Pt[]) {
  const f = sideFrame(poly, num(l.side));
  if (!f) return null;
  const t2 = drawWallT(site) / 2;
  const [s0, s1] = [t2, Math.max(t2 + 0.05, f.len - t2)];
  const bases = floorBases(site);
  const mid: Pt = [(f.A[0] + f.B[0]) / 2 + f.n[0] * (t2 + 0.05), (f.A[1] + f.B[1]) / 2 + f.n[1] * (t2 + 0.05)];
  const z0 = roomElev(site, r, bases);
  /** Tinggi plafon di tengah dinding (m dari lantai). */
  const H = Math.max(0.3, lampMountZ(site, r, bases, { poly, x: mid[0], y: mid[1] }) - z0);
  if (l.place === 'WALL_V') {
    const [n, g] = [ledLines(l), ledGap(l)];
    const w = (n - 1) * g;
    const off = clamp(num(l.off, f.len / 2 - w / 2), s0, Math.max(s0, s1 - w));
    const z = clamp(num(l.z), 0, H - 0.1);
    return { f, s0, s1, H, z0, off, z, len: clamp(num(l.len) || H, 0.1, H - z) };
  }
  const off = clamp(num(l.off, s0), s0, s1 - 0.05);
  return { f, s0, s1, H, z0, off, z: clamp(num(l.z, 1.5), 0, H - 0.01), len: clamp(num(l.len) || s1 - s0, 0.05, s1 - off) };
}

/** Rentang [a, b] dikurangi bolongan. */
function minus(a: number, b: number, holes: [number, number][]): [number, number][] {
  let out: [number, number][] = [[a, b]];
  for (const [p, q] of holes) out = out.flatMap(([x, y]) => (q <= x || p >= y ? [[x, y] as [number, number]] : ([[x, p], [q, y]] as [number, number][]).filter(([u, v]) => v - u > 0.02)));
  return out;
}

function runsOf(site: RabSiteModel, r: RabRoom, poly: Pt[], l: RabLedStrip, pos: Map<string, Rect>, bases: Map<number, number>): LedRun[] {
  const t2 = drawWallT(site) / 2;
  const lit = (x: number, y: number) => pointInPoly(poly, x, y) && poly.every((p, i) => distToSeg([x, y], p, poly[(i + 1) % poly.length]) > t2 - 0.01);
  /** Seberapa jauh cahaya melebar di plafon sebelum bertemu dinding / level lain. */
  const reach = (m: Pt, n: Pt) => {
    const d0 = ceilDropAt(site, r, poly, m[0] + n[0] * 0.03, m[1] + n[1] * 0.03);
    let w = 0.03;
    while (w < WASH) {
      const q: Pt = [m[0] + n[0] * (w + 0.05), m[1] + n[1] * (w + 0.05)];
      if (!lit(q[0], q[1]) || ceilDropAt(site, r, poly, q[0], q[1]) !== d0) break;
      w += 0.05;
    }
    return w;
  };
  if (l.place === 'LEVEL') {
    if (!l.level || !hasCeilLevels(site, r)) return [];
    const zones = ceilZones(site, r, poly);
    const zc = ceilingTopZ(site, r, bases) - ceilingClear(site, r);
    const inside = (id: string | undefined, q: Pt) => zones.find((z) => z.level?.id === id)?.pieces.some((p) => pointInPoly(p, q[0], q[1]));
    return ceilSteps(zones, poly, [], t2).flatMap((s): LedRun[] => {
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
      if (L < 0.03) return [];
      const m: Pt = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
      let n: Pt = [-(s.b[1] - s.a[1]) / L, (s.b[0] - s.a[0]) / L];
      if (inside(s.level?.id, [m[0] + n[0] * 0.012, m[1] + n[1] * 0.012])) n = [-n[0], -n[1]];
      // Tepi antar-dua level tambahan dimiliki level yang lebih rendah, jadi tidak terpasang dua kali.
      if (s.level?.id !== l.level && !(s.level == null && inside(l.level, [m[0] + n[0] * 0.012, m[1] + n[1] * 0.012]))) return [];
      const h = s.hi == null ? 0.3 : s.lo - s.hi;
      const z = s.hi == null ? zc - s.lo + 0.05 : zc - s.hi - Math.min(0.015, h / 2);
      const [dx, dy] = [n[0] * OFF, n[1] * OFF];
      const face: LedWash = { dir: [0, 0, s.hi == null ? 1 : -1], off: [n[0] * (0.003 - OFF), n[1] * (0.003 - OFF), 0], w: Math.max(0.01, s.hi == null ? h : h - Math.min(0.015, h / 2)) };
      const top: LedWash[] = s.hi == null ? [] : [{ dir: [n[0], n[1], 0], off: [-dx, -dy, zc - s.hi - 0.003 - z], w: reach(m, n) }];
      return [{ a: [s.a[0] + dx, s.a[1] + dy, z], b: [s.b[0] + dx, s.b[1] + dy, z], n: [n[0], n[1], 0], wash: [face, ...top] }];
    });
  }
  if (l.place === 'WALL_TOP') {
    const pick = l.sides ?? r.sides.map((_, i) => i);
    return pick.flatMap((i): LedRun[] => {
      const f = r.sides[i] && r.sides[i] !== 'TERBUKA' ? sideFrame(poly, i) : null;
      if (!f || f.len < 2 * t2 + 0.05) return [];
      const at = (s: number, d: number): Pt => [f.A[0] + f.d[0] * s + f.n[0] * d, f.A[1] + f.d[1] * s + f.n[1] * d];
      const zAt = (s: number) => {
        const q = at(s, t2 + 0.04);
        return r3(lampMountZ(site, r, bases, { poly, x: q[0], y: q[1] }));
      };
      // Tinggi plafon bisa berbeda di sepanjang dinding (level "Satu sisi" / bentuk bebas).
      const N = Math.max(1, Math.round((f.len - 2 * t2) / 0.05));
      const S = (k: number) => t2 + ((f.len - 2 * t2) * k) / N;
      const out: LedRun[] = [];
      let k0 = 0;
      let z0 = zAt((S(0) + S(1)) / 2);
      for (let k = 1; k <= N; k++) {
        const z = k < N ? zAt((S(k) + S(k + 1)) / 2) : NaN;
        if (z === z0) continue;
        const [p, q] = [at(S(k0), t2 + OFF), at(S(k), t2 + OFF)];
        out.push({
          a: [p[0], p[1], z0 - 0.015],
          b: [q[0], q[1], z0 - 0.015],
          n: [f.n[0], f.n[1], 0],
          wash: [
            { dir: [f.n[0], f.n[1], 0], off: [-f.n[0] * OFF, -f.n[1] * OFF, 0.012], w: reach(at((S(k0) + S(k)) / 2, t2), f.n) },
            { dir: [0, 0, -1], off: [f.n[0] * (0.003 - OFF), f.n[1] * (0.003 - OFF), 0], w: WASH },
          ],
        });
        [k0, z0] = [k, z];
      }
      return out;
    });
  }
  const s = r.sides[num(l.side)] !== 'TERBUKA' ? ledSpan(site, r, l, poly) : null;
  if (!s) return [];
  const { f } = s;
  const holes = sideHoles(site, r, num(l.side), pos);
  const at = (o: number, z: number): P3 => [r3(f.A[0] + f.d[0] * o + f.n[0] * (t2 + OFF)), r3(f.A[1] + f.d[1] * o + f.n[1] * (t2 + OFF)), r3(s.z0 + z)];
  const n: P3 = [f.n[0], f.n[1], 0];
  const back: P3 = [f.n[0] * (0.003 - OFF), f.n[1] * (0.003 - OFF), 0];
  if (l.place === 'WALL_H')
    return minus(s.off, s.off + s.len, holes.filter((h) => h.z0 < s.z && h.z1 > s.z).map((h) => [h.a, h.b])).map(([p, q]) => ({ a: at(p, s.z), b: at(q, s.z), n, wash: [{ dir: [0, 0, l.up ? 1 : -1], off: back, w: Math.min(WASH, l.up ? s.H - s.z : s.z) }] }));
  return Array.from({ length: ledLines(l) }, (_, i) => s.off + i * ledGap(l))
    .filter((o) => o <= s.s1 + 0.001)
    .flatMap((o) =>
      minus(s.z, s.z + s.len, holes.filter((h) => h.a < o && h.b > o).map((h) => [h.z0, h.z1])).map(([p, q]): LedRun => ({
        a: at(o, p),
        b: at(o, q),
        n,
        wash: ([1, -1] as const).map((d) => ({ dir: [f.d[0] * d, f.d[1] * d, 0], off: back, w: clamp(d > 0 ? s.s1 - o : o - s.s0, 0.02, 0.35) })),
      })),
    );
}

const cache = new WeakMap<RabSiteModel, PlacedLed[]>();

/** Semua LED strip proyek (disimpan per versi denah). */
export function ledsOf(site: RabSiteModel): PlacedLed[] {
  const rooms = [...site.rooms, ...(site.calc_area_rooms || [])];
  if (!rooms.some((r) => r.leds?.length || r.wall_decor?.some((d) => d.led))) return [];
  const hit = cache.get(site);
  if (hit) return hit;
  const pos = layoutSite(site);
  const bases = floorBases(site);
  const decors = decorsOf(site);
  const out = rooms.flatMap((r) => {
    const own = decorLeds(r);
    if (!r.leds?.length && !own.length) return [];
    const poly = roomPolyOf(r, pos.get(r.id) ?? { x: num(r.x), y: num(r.y), w: num(r.width) || 1, h: num(r.length) || 1 });
    return [...(r.leds || []), ...own].map((led, i): PlacedLed => {
      // Batch 21: LED panel kisi & rak memakai jalur bendanya sendiri.
      const host = i >= (r.leds?.length ?? 0) ? decors.find((p) => p.room.id === r.id && p.d.id === led.id) : undefined;
      const runs = host ? decorLedRuns(host) : i >= (r.leds?.length ?? 0) ? [] : runsOf(site, r, poly, led, pos, bases);
      const len = runs.reduce((t, q) => t + Math.hypot(q.a[0] - q.b[0], q.a[1] - q.b[1], q.a[2] - q.b[2]), 0);
      return { led, room: r, floor: floorKey(r), key: ledKey(r.id, led.id), runs, len, watt: len * ledWatt(led, site), color: ledColor(led, site), label: roomLedName(r, led) };
    });
  });
  cache.set(site, out);
  return out;
}

/** LED strip sebagai satu titik lampu (untuk saklar, kabel & Informasi Ruangan): titik sambungnya di ujung jalur pertama. */
export function ledLamps(site: RabSiteModel): PlacedLamp[] {
  return ledsOf(site).flatMap((p) => {
    const q = p.runs[0];
    if (!q) return [];
    const e = q.b[2] > q.a[2] ? q.b : q.a;
    return [{ key: p.key, gid: p.led.id, i: 0, type: 'TL_LED' as const, led: p.label, floor: p.floor, x: e[0], y: e[1], z: e[2], d: 0, drop: 0, watt: p.watt, kelvin: ledKelvin(p.led, site), roomId: p.room.id }];
  });
}

/** Potong jalur di lubang (void, tangga) tempat plafonnya tidak ada. */
export function cutRun(q: LedRun, holes: Pt[][]): LedRun[] {
  if (!holes.length) return [q];
  const L = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]);
  const N = Math.max(1, Math.round(L / 0.05));
  const at = (k: number): P3 => [q.a[0] + ((q.b[0] - q.a[0]) * k) / N, q.a[1] + ((q.b[1] - q.a[1]) * k) / N, q.a[2]];
  const out: LedRun[] = [];
  let k0 = -1;
  for (let k = 0; k <= N; k++) {
    const m = at(k + 0.5);
    const ok = k < N && !holes.some((h) => pointInPoly(h, m[0], m[1]));
    if (ok && k0 < 0) k0 = k;
    if (!ok && k0 >= 0) {
      out.push({ ...q, a: at(k0), b: at(k) });
      k0 = -1;
    }
  }
  return out;
}

/** Garis LED strip di denah: putus-putus tebal; strip tegak = garis pendek + lingkaran kecil di dinding. */
export function ledPrims(site: RabSiteModel, floor: number, roomId?: string): Prim[] {
  const out: Prim[] = [];
  for (const p of ledsOf(site)) {
    if (p.floor !== floor || (roomId && p.room.id !== roomId)) continue;
    const c = p.led.rgb ? { c: p.led.rgb } : {};
    const line = (a: Pt, b: Pt, w: number) => out.push({ k: 'L', layer: 'LISTRIK', x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]), w, ...c });
    const seen = new Set<string>();
    for (const q of p.runs) {
      const L = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]);
      if (L < 0.01) {
        const k = `${r3(q.a[0])},${r3(q.a[1])}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const u: Pt = [-q.n[1], q.n[0]];
        line([q.a[0] - u[0] * 0.07, q.a[1] - u[1] * 0.07], [q.a[0] + u[0] * 0.07, q.a[1] + u[1] * 0.07], 2.4);
        out.push({ k: 'A', layer: 'LISTRIK', cx: r3(q.a[0] + q.n[0] * 0.05), cy: r3(q.a[1] + q.n[1] * 0.05), r: 0.03, a0: 0, a1: 359.9 });
        continue;
      }
      const n = Math.max(1, Math.round(L / 0.2));
      const P = (t: number): Pt => [q.a[0] + (q.b[0] - q.a[0]) * t, q.a[1] + (q.b[1] - q.a[1]) * t];
      for (let i = 0; i < n; i++) line(P(i / n), P((i + 0.72) / n), 1.8);
    }
  }
  return out;
}

/** Jumlah untuk RAB. */
export function ledTotals(site: RabSiteModel) {
  const t = { strips: 0, white: 0, rgb: 0, psu: 0, ctrl: 0, whyWhite: '', whyRgb: '' };
  const parts: { rgb: boolean; text: string }[] = [];
  for (const p of ledsOf(site)) {
    if (p.len < 0.01) continue;
    t.strips++;
    if (p.led.rgb) {
      t.rgb += p.len;
      t.ctrl++;
    } else t.white += p.len;
    t.psu += Math.max(1, Math.ceil((p.watt * 1.2) / LED_PSU_W - 1e-6));
    parts.push({ rgb: !!p.led.rgb, text: `${p.room.name} ${(Math.round(p.len * 100) / 100).toLocaleString('id-ID')} m` });
  }
  const why = (rgb: boolean) => parts.filter((x) => x.rgb === rgb).map((x) => x.text).join(' + ');
  t.whyWhite = why(false);
  t.whyRgb = why(true);
  return t;
}

const setRoom = (site: RabSiteModel, id: string, fn: (r: RabRoom) => RabRoom): RabSiteModel => ({ ...site, rooms: site.rooms.map((r) => (r.id === id ? fn(r) : r)) });

export function addLed(site: RabSiteModel, roomId: string, rgb: boolean): RabSiteModel {
  return setRoom(site, roomId, (r) => {
    const last = r.ceil_levels?.[r.ceil_levels.length - 1];
    const led: RabLedStrip = { id: rabUid(), ...(last && hasCeilLevels(site, r) ? { place: 'LEVEL', level: last.id } : { place: 'WALL_TOP' }), ...(rgb ? { rgb: LED_RGB } : {}) };
    return { ...r, leds: [...(r.leds || []), led] };
  });
}

/** Ubah satu strip (null = hapus). */
export function patchLed(site: RabSiteModel, roomId: string, id: string, p: Partial<RabLedStrip> | null): RabSiteModel {
  const host = site.rooms.find((r) => r.id === roomId);
  if (host && !host.leds?.some((l) => l.id === id) && host.wall_decor?.some((d) => d.id === id)) return patchDecorLed(site, roomId, id, p);
  return setRoom(site, roomId, (r) => {
    const list = (r.leds || []).flatMap((l) => {
      if (l.id !== id) return [l];
      if (!p) return [];
      const next = { ...l, ...p };
      (Object.keys(next) as (keyof RabLedStrip)[]).forEach((k) => next[k] === undefined && delete next[k]);
      return [next];
    });
    return { ...r, leds: list.length ? list : undefined };
  });
}

/** Pindah letak: isian yang hanya berlaku di letak lama dibuang. */
export function moveLed(site: RabSiteModel, r: RabRoom, l: RabLedStrip, place: RabLedPlace): RabSiteModel {
  const wall = place === 'WALL_H' || place === 'WALL_V';
  const solid = r.sides.findIndex((s) => s !== 'TERBUKA');
  return patchLed(site, r.id, l.id, {
    place,
    level: place === 'LEVEL' ? r.ceil_levels?.[r.ceil_levels.length - 1]?.id : undefined,
    sides: undefined,
    side: wall ? (l.side ?? Math.max(0, solid)) : undefined,
    off: undefined,
    z: undefined,
    len: undefined,
    n: undefined,
    gap: undefined,
    up: undefined,
  });
}

const asLeds = new WeakMap<RabWallDecor[], RabLedStrip[]>();
const decorLedsOf = (site: RabSiteModel): RabSiteModel => ({
  ...site,
  rooms: site.rooms.map((r) => {
    if (!r.wall_decor) return r.leds ? { ...r, leds: undefined } : r;
    const leds = asLeds.get(r.wall_decor) ?? decorAsLeds(r.wall_decor);
    asLeds.set(r.wall_decor, leds);
    return { ...r, leds };
  }),
});

/** Jumlah sudut ruangan berubah → strip, panel kisi & rak tetap di dinding & titik yang sama. */
export function carryLeds(prev: RabSiteModel, next: RabSiteModel): RabSiteModel {
  const out = carryStrips(prev, next);
  const old = new Map(prev.rooms.map((r) => [r.id, r]));
  if (prev.rooms === next.rooms || !next.rooms.some((r) => r.wall_decor && r.sides.length !== (old.get(r.id)?.sides.length ?? r.sides.length))) return out;
  const moved = new Map(carryStrips(decorLedsOf(prev), decorLedsOf(next)).rooms.map((r) => [r.id, r.leds]));
  return { ...out, rooms: out.rooms.map((r) => (r.wall_decor && r.sides.length !== (old.get(r.id)?.sides.length ?? r.sides.length) ? { ...r, wall_decor: decorFromLeds(r.wall_decor, moved.get(r.id)!) } : r)) };
}

function carryStrips(prev: RabSiteModel, next: RabSiteModel): RabSiteModel {
  if (prev.rooms === next.rooms) return next;
  const old = new Map(prev.rooms.map((r) => [r.id, r]));
  const moved = next.rooms.filter((r) => {
    const o = old.get(r.id);
    return o && r.leds?.some((l) => l.side != null || l.sides) && o.leds === r.leds && o.sides.length !== r.sides.length;
  });
  if (!moved.length) return next;
  const [p0, p1] = [layoutSite(prev), layoutSite(next)];
  const upd = new Map<string, RabRoom>();
  for (const r of moved) {
    const o = old.get(r.id)!;
    const [a, b] = [p0.get(r.id), p1.get(r.id)];
    if (!a || !b) continue;
    const [P, Q] = [roomPolyOf(o, a), roomPolyOf(r, b)];
    const F = r.sides.map((_, i) => ({ i, f: sideFrame(Q, i) })).flatMap((x) => (x.f ? [{ i: x.i, f: x.f }] : []));
    const mid = (f: { A: Pt; B: Pt }): Pt => [(f.A[0] + f.B[0]) / 2, (f.A[1] + f.B[1]) / 2];
    upd.set(r.id, {
      ...r,
      leds: r.leds!.map((l) => {
        if (l.sides) {
          const was = l.sides.flatMap((i) => sideFrame(P, i) ?? []);
          return { ...l, sides: F.filter((x) => was.some((w) => distToSeg(mid(x.f), w.A, w.B) < 0.05)).map((x) => x.i) };
        }
        const w = l.side != null ? sideFrame(P, l.side) : null;
        if (!w) return l;
        const half = l.place === 'WALL_V' ? ((ledLines(l) - 1) * ledGap(l)) / 2 : num(l.len) / 2;
        const c: Pt = l.off == null ? mid(w) : [w.A[0] + w.d[0] * (l.off + half), w.A[1] + w.d[1] * (l.off + half)];
        const g = [...F].sort((x, y) => distToSeg(c, x.f.A, x.f.B) - distToSeg(c, y.f.A, y.f.B))[0];
        if (!g) return l;
        const s = l.off == null ? 0 : (w.A[0] + w.d[0] * l.off - g.f.A[0]) * g.f.d[0] + (w.A[1] + w.d[1] * l.off - g.f.A[1]) * g.f.d[1];
        return { ...l, side: g.i, ...(l.off != null ? { off: r3(Math.max(0, s)) } : {}) };
      }),
    });
  }
  return { ...next, rooms: next.rooms.map((r) => upd.get(r.id) ?? r) };
}

/** Cermin (unit salinan): sisi & jarak ikut dibalik. */
export const mirrorLeds = (list: RabLedStrip[], to: (i: number) => number, flip: boolean[], len: (i: number) => number): RabLedStrip[] =>
  list.map((l) => ({
    ...l,
    ...(l.sides ? { sides: l.sides.map(to) } : {}),
    ...(l.side != null ? { side: to(l.side) } : {}),
    ...(l.side != null && l.off != null && flip[to(l.side)] ? { off: r3(Math.max(0, len(l.side) - l.off - (l.place === 'WALL_V' ? (ledLines(l) - 1) * ledGap(l) : num(l.len)))) } : {}),
  }));
