/**
 * Pemipaan otomatis (konsep sama dengan kabel listrik): pipa tersambung sendiri dari titik yang ditaruh di denah.
 *
 * - Air bersih: Sumur Bor → Pompa Tarik → Pompa Dorong (pompa boleh dilewati) → tower air → kran / shower / WC / water heater.
 *   Pompa Dorong yang selantai dengan tower (bukan lantai terbawah) dipasang sesudah tower.
 * - Air kotor: tiap WC pipa 4" ke septictank, lalu septictank → resapan.
 * - Floor drain (3"), roof drain (2"), wastafel & sink menjadi satu di pertigaan → bak kontrol → pembuangan air hujan.
 * - Belokan = knee, pertigaan = T. Ball valve: satu per ruangan berkran/shower, di pipa masuk & keluar tower, satu per water heater.
 */
import type { RabFurniture, RabPipePart, RabPlumbPoint, RabSiteModel } from '@/types/rab';
import { floorKey, roomPolyOf, type Prim } from './rabPlan';
import { groundAt } from './rabElevation';
import { pointInPoly, type Pt } from './rabGeom';
import { furnSize, TOWER_DIM, towerHoleLocal, towerVol } from './rabFurniture';
import { fixtureZ } from './rabFixture';
import { floorName } from './rabFloors';
import { INCH_LABEL, PIPE_COLOR, pointInch, sanBox, wallOd } from './rabPlumbing';
import { houseOf, PipeRouter, type House, type Level, type Taken } from './rabPipeRoute';

type P3 = [number, number, number];
export type NetKind = 'BERSIH' | 'KOTOR' | 'HUJAN';
export interface NetSeg {
  kind: NetKind;
  inch: string;
  floor: number;
  /** Tertanam di tanah (tab Ground). */
  under: boolean;
  a: P3;
  b: P3;
  /** Pipa di dalam dinding atau di atas plafon (3D: terlihat samar menembus dinding). */
  hid?: boolean;
}
export interface NetFit {
  type: 'KNEE' | 'TEE' | 'VALVE';
  kind: NetKind;
  inch: string;
  floor: number;
  under: boolean;
  at: P3;
  /** Arah pipa (ball valve). */
  dir?: P3;
  /** Arah semua cabang (knee & T). */
  arms?: P3[];
  /** Ball valve di dalam dinding: arah ke ruangan (tuasnya di muka dinding). */
  face?: P3;
  /** Pipa di dalam dinding / di atas plafon. */
  hid?: boolean;
  /** Kegunaan ball valve. */
  why?: string;
}
export interface PipeNet {
  segs: NetSeg[];
  fits: NetFit[];
  issues: string[];
  /** Saran (bukan kesalahan): mis. Ceiling Clearance kurang untuk pipa di atas plafon. */
  notes: string[];
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len3 = (a: P3) => Math.hypot(a[0], a[1], a[2]);
const unit3 = (a: P3): P3 => {
  const l = len3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Titik yang harus dicapai pipa: simpul denah (boleh beberapa pilihan) + sambungan dari simpul ke alatnya. */
interface Port {
  id: string;
  f: number;
  /** Tingkat simpul: indeks jenis & lantai. */
  lvl: { kind: Level['kind']; f: number };
  opts: { p: Pt; leg: (z: number) => P3[] }[];
  inch: string;
  rain?: boolean;
  room?: string;
  /** Ruangan butuh ball valve karena alat ini (kran, shower, kran WC). */
  tap?: boolean;
  heater?: boolean;
  tower?: boolean;
}

/** Simpul bisa bergeser ≤ 3 cm ke garis dinding: sambungan ke alat ikut digeser supaya tetap siku. */
const align = (o: Port['opts'][number], at: P3, z: number): P3[] => o.leg(z).map((q) => [Math.abs(q[0] - o.p[0]) < 0.002 ? at[0] : q[0], Math.abs(q[1] - o.p[1]) < 0.002 ? at[1] : q[1], q[2]]);

/** Titik di tengah dinding: titik itu sendiri & 15 cm ke empat arah. */
const NEAR: Pt[] = [[0, 0], [0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]];

/** Pohon pipa: tiap titik tahu induknya (ke arah sumber / pembuangan). */
class Tree {
  v: P3[] = [];
  parent: number[] = [];
  /** Alat di ujung ini. */
  load = new Map<number, Port>();
  valves: { child: number; at: P3; why: string }[] = [];
  /** Simpul jaringan → titik pohon. */
  node = new Map<number, number>();
  add(p: P3, parent: number): number {
    this.v.push(p.map(r3) as P3);
    this.parent.push(parent);
    return this.v.length - 1;
  }
}

interface NetOpt {
  kind: NetKind;
  off: number;
  lane: number;
  /** Tertanam di tengah dinding. */
  inWall?: boolean;
  levels: Level[];
  sizeOf: (loads: Port[]) => string;
  kindOf?: (loads: Port[]) => NetKind;
}

class Builder {
  segs: NetSeg[] = [];
  fits: NetFit[] = [];
  taken: Taken[] = [];
  constructor(
    readonly h: House,
    private readonly boxes: [number, number, number][],
    private readonly polyOf: (room: string) => Pt[] | undefined,
    /** Muka tanah di luar rumah; null = di dalam ruangan lantai terbawah. */
    private readonly soil: (x: number, y: number) => number | null,
  ) {}

  /** Sambungkan semua `goals` ke salah satu `roots`. Mengembalikan alat yang tidak tercapai. */
  connect(roots: Port[], goals: Port[], o: NetOpt): Port[] {
    if (!roots.length || !goals.length) return goals;
    const R = new PipeRouter(this.h, o.levels, o.off, o.lane, [...roots, ...goals].flatMap((p) => p.opts.map((x) => x.p)), this.taken, this.boxes, o.inWall);
    const lv = (p: Port) => {
      const i = o.levels.findIndex((l) => l.kind === p.lvl.kind && l.f === p.lvl.f);
      return i < 0 ? 0 : i;
    };
    const T = new Tree();
    /** Akar yang belum dipakai: simpul → alat & pilihannya. */
    const seeds = new Map<number, { p: Port; i: number }>();
    for (const p of roots) p.opts.forEach((x, i) => seeds.set(R.node(x.p, lv(p)), { p, i }));
    const main = new Set<number>(seeds.keys());
    const ends = new Map<number, { p: Port; i: number }>();
    for (const p of goals) p.opts.forEach((x, i) => ends.set(R.node(x.p, lv(p)), { p, i }));
    const left = new Set(goals);
    const lost: Port[] = [];
    /** Sesudah ball valve ruangan: hanya alat di ruangan itu yang boleh menyambung. */
    const rooms = new Map<string, Set<number>>();
    const step = (from: Set<number>, only: Port[]): boolean => {
      const to = new Set<number>();
      for (const [n, e] of ends) if (only.includes(e.p) && left.has(e.p)) to.add(n);
      if (!to.size) return false;
      const block = new Set<number>([...T.node.keys()].filter((n) => !from.has(n)));
      const path = R.route(from, to, block);
      if (!path) return false;
      const first = path[0];
      const seed = !T.node.has(first) ? seeds.get(first) : undefined;
      if (seed) {
        // Sambungan dari alat sumber ke simpulnya.
        const leg = align(seed.p.opts[seed.i], R.at(first), R.at(first)[2]).reverse();
        let par = -1;
        for (const q of leg) par = T.add(q, par);
        T.node.set(first, T.add(R.at(first), par));
        // Satu sumber hanya keluar lewat satu lubang.
        for (const [n, s] of seeds) if (s.p === seed.p && n !== first) main.delete(n);
      }
      const goal = ends.get(path[path.length - 1])!;
      let par = T.node.get(first)!;
      const fresh: { n: number; t: number }[] = [];
      for (const n of path.slice(1)) {
        par = T.add(R.at(n), par);
        T.node.set(n, par);
        fresh.push({ n, t: par });
      }
      const nodeZ = R.at(path[path.length - 1])[2];
      const legT: number[] = [];
      for (const q of align(goal.p.opts[goal.i], R.at(path[path.length - 1]), nodeZ)) {
        par = T.add(q, par);
        legT.push(par);
      }
      T.load.set(par, goal.p);
      left.delete(goal.p);
      this.valves(T, seed?.p, goal.p, first, fresh, legT, main, rooms, from);
      return true;
    };
    while (left.size) {
      const free = [...left].filter((p) => !(p.room && rooms.has(p.room)));
      const inRoom = [...left].find((p) => p.room && rooms.has(p.room));
      if (inRoom) {
        const src = rooms.get(inRoom.room!)!;
        if (step(src, [...left].filter((p) => p.room === inRoom.room))) continue;
        // Tidak bisa dari pipa ruangannya sendiri (mis. terhalang): ambil dari pipa induk.
        if (!step(main, [inRoom])) (left.delete(inRoom), lost.push(inRoom));
        continue;
      }
      if (!step(main, free)) {
        lost.push(...free);
        break;
      }
    }
    this.emit(T, o);
    return lost;
  }

  /** Letak ball valve di jalur yang baru dibuat. */
  private valves(T: Tree, seed: Port | undefined, goal: Port, first: number, fresh: { n: number; t: number }[], leg: number[], main: Set<number>, rooms: Map<string, Set<number>>, from: Set<number>) {
    const put = (child: number, t: number, why: string) => {
      const [a, b] = [T.v[T.parent[child]], T.v[child]];
      T.valves.push({ child, why, at: a.map((v, i) => r3(v + (b[i] - a[i]) * t)) as P3 });
    };
    const L = (c: number) => len3(sub(T.v[c], T.v[T.parent[c]]));
    const all = [...fresh.map((x) => x.t), ...leg];
    let after = 0;
    if (seed?.tower) {
      // Keluar tower: ± 30 cm dari tower, pipa lain menyambung sesudahnya.
      let s = 0;
      let i = 0;
      while (i < all.length - 1 && s + L(all[i]) < 0.3) s += L(all[i++]);
      put(all[i], Math.max(0.15, Math.min(0.85, (0.3 - s) / (L(all[i]) || 1))), 'keluar tower air');
      main.delete(first);
      after = i;
    }
    if (goal.tower) {
      const up = leg.find((c) => Math.abs(T.v[c][2] - T.v[T.parent[c]][2]) > 0.4) ?? all[all.length - 1];
      put(up, 0.5, 'masuk tower air');
    }
    let cut = -1;
    if (goal.room && !rooms.has(goal.room) && from === main) {
      const pl = this.polyOf(goal.room);
      const lo = this.h.base.get(goal.f) ?? 0;
      const hi = this.h.top.get(goal.f) ?? 99;
      const vert = (c: number) => Math.hypot(T.v[c][0] - T.v[T.parent[c]][0], T.v[c][1] - T.v[T.parent[c]][1]) < 0.01;
      /** Bagian ruas yang terlihat di ruangan ini (m). */
      const inside = (c: number) => {
        const [a, b] = [T.v[T.parent[c]], T.v[c]];
        const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        // Pipa di tengah dinding: dinding milik ruangan ini juga dihitung.
        if (!pl || !NEAR.some(([dx, dy]) => pointInPoly(pl, mx + dx, my + dy))) return 0;
        const [za, zb] = [Math.min(a[2], b[2]), Math.max(a[2], b[2])];
        if (!vert(c)) return za > lo - 0.05 && zb < hi + 0.1 ? L(c) : 0;
        return Math.max(0, Math.min(zb, hi) - Math.max(za, lo));
      };
      // Harus sebelum cabang pertama ruangan ini: hanya di ruas menuju simpul, bukan sambungan alat.
      const n = fresh.length || all.length;
      const pick = (f: (c: number) => boolean) => all.slice(0, n).findIndex(f);
      const drop = pick((c) => vert(c) && inside(c) > 0.35);
      const flat = pick((c) => inside(c) > 0.15);
      cut = drop >= 0 ? drop : flat >= 0 ? flat : n - 1;
      const c = all[cut];
      const [za, zb] = [T.v[T.parent[c]][2], T.v[c][2]];
      // Di pipa tegak: ± 1 m di atas pipa datar ruangan, atau tengah bagian yang terlihat.
      let t = 0.5;
      if (vert(c) && Math.abs(za - zb) > 0.3) {
        const [z0, z1] = [Math.max(Math.min(za, zb), lo), Math.min(Math.max(za, zb), hi)];
        const z = z1 > z0 ? Math.min(z0 + 1, (z0 + z1) / 2) : (za + zb) / 2;
        t = Math.max(0.1, Math.min(0.9, (za - z) / (za - zb)));
      }
      put(c, t, `ruangan:${goal.room}`);
      rooms.set(goal.room, new Set());
    }
    if (goal.heater) put(all[all.length - 1 - (leg.length > 1 ? 1 : 0)], 0.5, 'water heater');
    fresh.forEach((x, i) => {
      if (cut >= 0 && i >= cut) rooms.get(goal.room!)!.add(x.n);
      else if (cut < 0 && goal.room && from !== main) from.add(x.n);
      else if (i >= after) main.add(x.n);
    });
  }

  /** Pohon → ruas lurus per ukuran, knee, T & ball valve. */
  private emit(T: Tree, o: NetOpt) {
    const n = T.v.length;
    const kids: number[][] = Array.from({ length: n }, () => []);
    T.parent.forEach((p, i) => p >= 0 && kids[p].push(i));
    const loads: Port[][] = Array.from({ length: n }, () => []);
    for (let i = n - 1; i >= 0; i--) {
      const l = T.load.get(i);
      if (l) loads[i].push(l);
      if (T.parent[i] >= 0) loads[T.parent[i]].push(...loads[i]);
    }
    const inch = loads.map((l) => o.sizeOf(l));
    const kind = loads.map((l) => o.kindOf?.(l) ?? o.kind);
    const order = this.h.floors;
    const low = this.h.base.get(this.h.lowest) ?? 0;
    const place = ([x, y, z]: P3) => {
      const g = z < low + 0.6 ? this.soil(x, y) : null;
      const under = g === null ? z < low - 0.02 && z < Math.max(low - 0.1, -0.12) : z < g - 0.04;
      let f = order[0];
      for (const g of order) if (z >= (this.h.base.get(g) ?? 0) - 0.02) f = g;
      return { floor: f, under };
    };
    const push = (a: P3, b: P3, c: number) => {
      if (len3(sub(b, a)) < 0.004) return;
      // Pipa tegak dibagi per lantai supaya tampil di lantai yang benar.
      const [zLo, zHi] = [Math.min(a[2], b[2]), Math.max(a[2], b[2])];
      const marks = [...order.map((g) => (this.h.base.get(g) ?? 0) - 0.02), this.soil(a[0], a[1]) ?? NaN];
      const cuts = zHi - zLo > 0.3 ? marks.filter((z) => z > zLo + 0.05 && z < zHi - 0.05).sort((p, q) => p - q) : [];
      const zs = [a[2], ...(a[2] < b[2] ? cuts : cuts.slice().reverse()), b[2]];
      const at = (z: number): P3 => (a[2] === b[2] ? b : [r3(a[0] + ((b[0] - a[0]) * (z - a[2])) / (b[2] - a[2])), r3(a[1] + ((b[1] - a[1]) * (z - a[2])) / (b[2] - a[2])), r3(z)]);
      for (let i = 1; i < zs.length; i++) {
        const [p, q] = [i === 1 ? a : at(zs[i - 1]), i === zs.length - 1 ? b : at(zs[i])];
        this.segs.push({ kind: kind[c], inch: inch[c], ...place([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]), a: p, b: q, ...hid });
      }
      if (Math.abs(a[2] - b[2]) > 0.3) this.taken.push([a[0], a[1], Math.min(a[2], b[2]), Math.max(a[2], b[2])]);
    };
    const hid = o.inWall ? { hid: true as const } : {};
    /** Arah dari tengah dinding ke ruangan (untuk tuas ball valve). */
    const faceOf = (at: P3, d: P3, why: string, f: number): { face?: P3 } => {
      if (!o.inWall) return {};
      const own = why.startsWith('ruangan:') ? this.polyOf(why.slice(8)) : undefined;
      const polys = own ? [own] : this.h.st.get(f)?.polys || [];
      const n = NEAR.slice(1).find(([x, y]) => Math.abs(x * d[0] + y * d[1]) < 0.05 && polys.some((p) => pointInPoly(p, at[0] + x, at[1] + y) && !pointInPoly(p, at[0] - x, at[1] - y)));
      return n ? { face: unit3([n[0], n[1], 0]) } : {};
    };
    const dir = (from: number, to: number) => unit3(sub(T.v[to], T.v[from]));
    // Titik yang menempel tepat di titik lain (simpul = pangkal sambungan) dilewati.
    const same = (i: number, j: number) => len3(sub(T.v[i], T.v[j])) < 0.004;
    const around = (i: number): number[] => {
      const out: number[] = [];
      const seen = new Set([i]);
      const go = (c: number) => {
        for (const x of [T.parent[c], ...kids[c]]) {
          if (x < 0 || seen.has(x)) continue;
          seen.add(x);
          if (same(x, i)) go(x);
          else out.push(x);
        }
      };
      go(i);
      return out;
    };
    const straight = (i: number) => {
      const a = around(i);
      if (a.length !== 2) return false;
      const [p, q] = [dir(i, a[0]), dir(i, a[1])];
      return p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < -0.996 && inch[a[0]] !== undefined;
    };
    for (let i = 0; i < n; i++) {
      const p = T.parent[i];
      if (p < 0) continue;
      // Ruas dibuat dari ujungnya; titik tengah yang lurus & seukuran dilompati.
      const k = kids[i];
      if (k.length === 1 && straight(i) && inch[k[0]] === inch[i] && kind[k[0]] === kind[i] && !same(i, p)) continue;
      if (same(i, p)) continue;
      let s = p;
      while (T.parent[s] >= 0 && kids[s].length === 1 && !same(s, T.parent[s]) && straight(s) && inch[s] === inch[i] && kind[s] === kind[i]) s = T.parent[s];
      push(T.v[s], T.v[i], i);
    }
    for (let i = 0; i < n; i++) {
      if (T.parent[i] >= 0 && same(i, T.parent[i])) continue;
      const a = around(i);
      const at = T.v[i];
      const big = [i, ...a].filter((x) => T.parent[x] >= 0).reduce((m, x) => (Number(inch[x]) > Number(m) ? inch[x] : m), '0');
      if (a.length < 2 || big === '0') continue;
      const e = { ...hid, kind: kind[i], inch: big, ...place(at), at, arms: a.map((x) => dir(i, x)) };
      if (a.length === 2) {
        const [p, q] = [dir(i, a[0]), dir(i, a[1])];
        if (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] > -0.9) this.fits.push({ type: 'KNEE', ...e });
      } else for (let k = 2; k < a.length; k++) this.fits.push({ type: 'TEE', ...e });
    }
    for (const v of T.valves) {
      const d = dir(T.parent[v.child], v.child);
      const p = place(v.at);
      this.fits.push({ type: 'VALVE', kind: kind[v.child], inch: inch[v.child], ...p, ...faceOf(v.at, d, v.why, p.floor), at: v.at, dir: d, why: v.why });
    }
  }
}

/** Ukuran pipa bawaan. */
export const NET_INCH: Record<RabPipePart, string> = { SUPPLY: '1', MAIN: '0.75', BRANCH: '0.5', WC: '4', FLOOR_DRAIN: '3', WASTAFEL: '2' };
/** Ukuran yang berlaku: bawaan ditimpa Settings Pemipaan. */
export const netInch = (site: Pick<RabSiteModel, 'universal'>): Record<RabPipePart, string> => ({ ...NET_INCH, ...site.universal?.pipe_inch });
/** Pipa otomatis dipakai? Proyek yang sudah punya jalur pipa manual tidak otomatis supaya tidak terhitung dua kali. */
export const pipeAutoOn = (site: Pick<RabSiteModel, 'universal' | 'plumbing'>): boolean => site.universal?.pipe_auto ?? !site.plumbing?.pipes.length;
const maxInch = (a: string[]) => a.reduce((m, x) => (Number(x) > Number(m) ? x : m), '0');

const EMPTY: PipeNet = { segs: [], fits: [], issues: [], notes: [] };
const cache = new WeakMap<RabSiteModel, PipeNet>();
let last: { key: string; net: PipeNet } | null = null;

const WATER = new Set(['WC', 'KRAN', 'KRAN_WC', 'SHOWER', 'WASTAFEL', 'SINK_DAPUR', 'WATER_HEATER', 'TOWER_AIR']);

/** Jaringan pipa otomatis satu proyek (dihitung ulang hanya bila denah, alat, atau titik pemipaan berubah). */
export function pipeNetOf(site: RabSiteModel): PipeNet {
  const hit = cache.get(site);
  if (hit) return hit;
  const furn = (site.furniture || []).filter((f) => WATER.has(f.kind));
  const pts = site.plumbing?.points || [];
  let net = EMPTY;
  if (pipeAutoOn(site) && site.rooms.length && (furn.some((f) => f.kind !== 'TOWER_AIR') || pts.length)) {
    const key = JSON.stringify([
      furn, pts, site.universal?.fix_z, site.universal?.pipe_inch, site.universal?.ceiling_cm, site.floor_names, site.wall_t, site.gross_dims, site.elev0, site.ground, site.structure, site.rooftop?.floor, site.opening_types, site.stairs?.length,
      site.rooms.map((r) => ({ ...r, elec: 0, leds: 0, lamps: 0 })),
    ]);
    if (last?.key === key) net = last.net;
    else {
      net = build(site, furn, pts);
      last = { key, net };
    }
  }
  cache.set(site, net);
  return net;
}

function build(site: RabSiteModel, furn: RabFurniture[], points: RabPlumbPoint[]): PipeNet {
  const h = houseOf(site);
  const INCH = netInch(site);
  const issues: string[] = [];
  const low = h.lowest;
  const baseOf = (f: number) => h.base.get(f) ?? 0;
  const roomAt = (f: number, x: number, y: number) => site.rooms.find((r) => floorKey(r) === f && h.pos.get(r.id) && pointInPoly(roomPolyOf(r, h.pos.get(r.id)!), x, y));
  const zAt = (f: number, x: number, y: number) => {
    const r = roomAt(f, x, y);
    return r ? baseOf(f) + (Number(r.peil) || 0) : f === low ? Math.min(baseOf(f), groundAt(site, x, y)) : baseOf(f);
  };
  const boxes = points.filter((q) => q.kind === 'SEPTIC' || q.kind === 'RESAPAN' || q.kind === 'KONTROL').map((q) => {
    const b = sanBox(q);
    return [q.x, q.y, Math.min(b.w, b.l) / 2 - 0.03] as [number, number, number];
  });
  const polys = new Map(site.rooms.filter((r) => h.pos.get(r.id)).map((r) => [r.id, roomPolyOf(r, h.pos.get(r.id)!)]));
  const B = new Builder(h, boxes, (id) => polys.get(id), (x, y) => (roomAt(low, x, y) ? null : groundAt(site, x, y)));
  const local = (o: { x: number; y: number; rot?: number }) => {
    const a = ((Number(o.rot) || 0) * Math.PI) / 180;
    return (u: number, v: number): Pt => [r3(o.x + u * Math.cos(a) - v * Math.sin(a)), r3(o.y + u * Math.sin(a) + v * Math.cos(a))];
  };
  const P = (p: Pt, z: number): P3 => [p[0], p[1], r3(z)];

  const units = [...new Set([...points.map((q) => q.unit_k ?? 0), ...furn.map((f) => roomAt(f.floor ?? 1, f.x, f.y)?.unit_k ?? 0)])];
  const tops = h.floors.filter((f) => f !== h.roof);
  for (const un of units) {
    const F = furn.filter((f) => (roomAt(f.floor ?? 1, f.x, f.y)?.unit_k ?? 0) === un);
    const Q = points.filter((q) => (q.unit_k ?? 0) === un);
    const towers = F.filter((f) => f.kind === 'TOWER_AIR');
    const taps = F.filter((f) => f.kind !== 'TOWER_AIR');
    const wells = Q.filter((q) => q.kind === 'SUMUR_BOR');
    const pulls = Q.filter((q) => q.kind === 'POMPA_TARIK');
    const after = (q: RabPlumbPoint) => q.kind === 'POMPA_DORONG' && q.floor !== low && towers.some((t) => (t.floor ?? 1) === q.floor);
    const push = Q.filter((q) => q.kind === 'POMPA_DORONG' && !after(q));
    const boost = Q.filter(after);

    // ---- Air bersih ----
    const slabFs = [...new Set([...towers.map((t) => t.floor ?? 1), ...[...wells, ...pulls, ...push, ...boost].filter((q) => q.floor !== low).map((q) => q.floor)])];
    const zU = Math.min(baseOf(low), ...[...wells, ...pulls, ...push].map((q) => zAt(q.floor, q.x, q.y)));
    const cleanLevels = (lows: boolean): Level[] =>
      [
        { kind: 'UNDER' as const, f: low, z: r3(zU - 0.2) },
        ...slabFs.map((f) => ({ kind: 'SLAB' as const, f, z: r3(baseOf(f) + 0.1) })),
        ...(lows ? h.floors.map((f) => ({ kind: 'LOW' as const, f, z: r3(baseOf(f) + 0.5) })) : []),
        ...tops.flatMap((f) => [{ kind: 'TOP' as const, f, z: r3((h.top.get(f) ?? 3) - 0.05) }, { kind: 'CEIL' as const, f, z: r3((h.ceil.get(f) ?? 3) + 0.03) }]),
      ].sort((a, b) => a.z - b.z);
    const portOf = (q: RabPlumbPoint, side: 'in' | 'out'): Port => {
      const W = local(q);
      const { w, l } = sanBox(q);
      const z0 = zAt(q.floor, q.x, q.y);
      const lvl = q.floor === low ? { kind: 'UNDER' as const, f: low } : { kind: 'SLAB' as const, f: q.floor };
      const [p, via]: [Pt, P3[]] =
        q.kind === 'SUMUR_BOR'
          ? [W(0, 0.18), [P(W(0, 0.18), z0 + 0.5)]]
          : q.kind === 'POMPA_TARIK'
            ? side === 'in'
              ? [W(w * 0.18, l / 2 + 0.05), [P(W(w * 0.18, l / 2 + 0.05), z0 + 0.17)]]
              : [W(w * 0.18, -l / 2 - 0.06), [P(W(w * 0.18, -l / 2 - 0.06), z0 + 0.42), P(W(w * 0.18, -0.03), z0 + 0.42)]]
            : [W((side === 'in' ? -1 : 1) * (w / 2 + 0.05), 0), [P(W((side === 'in' ? -1 : 1) * (w / 2 + 0.05), 0), z0 + 0.18)]];
      return { id: `${q.id}:${side}`, f: q.floor, lvl, inch: INCH.SUPPLY, opts: [{ p, leg: () => via }] };
    };
    const towerPort = (t: RabFurniture, side: 'in' | 'out'): Port => {
      const W = local(t);
      const dim = TOWER_DIM[towerVol(t)];
      const d = Math.max(furnSize(t).w, dim.d);
      const f = t.floor ?? 1;
      const z0 = zAt(f, t.x, t.y);
      const hole = towerHoleLocal(d).find((x) => x.id === (side === 'in' ? 'IN' : 'OUT'))!;
      const opt = side === 'in' ? { p: W(0, -d / 2 - 0.09), leg: () => [P(W(0, -d / 2 - 0.09), z0 + dim.h + 0.12), P(W(hole.u, hole.v), z0 + dim.h + 0.12), P(W(hole.u, hole.v), z0 + dim.h)] } : { p: W(d / 2 + 0.12, hole.v), leg: (z: number) => [P(W(d / 2 - 0.05, hole.v), z)] };
      return { id: `${t.id}:${side}`, f, lvl: { kind: 'SLAB', f }, inch: INCH.SUPPLY, tower: true, opts: [opt] };
    };
    const supply: NetOpt = { kind: 'BERSIH', off: 0, lane: 0.15, inWall: true, levels: cleanLevels(false), sizeOf: () => INCH.SUPPLY };
    const stages = [wells, pulls, push].filter((s) => s.length);
    for (let i = 1; i < stages.length; i++) B.connect(stages[i - 1].map((q) => portOf(q, 'out')), stages[i].map((q) => portOf(q, 'in')), supply);
    const src = stages.length ? stages[stages.length - 1].map((q) => portOf(q, 'out')) : [];
    if (towers.length && src.length) B.connect(src, towers.map((t) => towerPort(t, 'in')), supply);
    let roots = towers.length ? towers.map((t) => towerPort(t, 'out')) : src;
    if (boost.length && towers.length) {
      B.connect(roots, boost.map((q) => portOf(q, 'in')), supply);
      roots = boost.map((q) => portOf(q, 'out'));
    }
    const back = (f: RabFurniture, off: number, du = 0) => {
      const W = local(f);
      const { l } = furnSize(f);
      return { p: W(du, -l / 2 + off), wall: W(du, -l / 2 + (f.kind === 'WC' ? 0.06 : 0)) };
    };
    const clean: Port[] = taps.map((f) => {
      const fl = f.floor ?? 1;
      const z0 = zAt(fl, f.x, f.y);
      const { p, wall } = back(f, -h.k, f.kind === 'WC' ? -0.14 : f.kind === 'WATER_HEATER' ? -0.05 : f.kind === 'KRAN_WC' ? -furnSize(f).w / 2 + 0.02 : 0);
      const z = z0 + (f.kind === 'WC' ? 0.2 : f.kind === 'WASTAFEL' || f.kind === 'SINK_DAPUR' ? 0.55 : f.kind === 'WATER_HEATER' ? fixtureZ(f, site) - 0.1 : fixtureZ(f, site));
      return {
        id: f.id,
        f: fl,
        lvl: { kind: 'LOW', f: fl },
        inch: INCH.BRANCH,
        room: roomAt(fl, f.x, f.y)?.id,
        tap: f.kind === 'KRAN' || f.kind === 'SHOWER' || f.kind === 'KRAN_WC',
        heater: f.kind === 'WATER_HEATER',
        opts: [{ p, leg: () => [P(p, z), P(wall, z)] }],
      };
    });
    // Ruangan tanpa kran/shower tidak punya ball valve sendiri.
    const valveRooms = new Set(clean.filter((p) => p.tap && p.room).map((p) => p.room));
    for (const p of clean) if (!valveRooms.has(p.room)) p.room = undefined;
    if (clean.length) {
      if (!roots.length) issues.push('Tower air atau Sumur Bor belum ada, jadi pipa air bersih belum tersambung.');
      else {
        const lost = B.connect(roots, clean, { kind: 'BERSIH', off: 0, lane: 0.15, inWall: true, levels: cleanLevels(true), sizeOf: (l) => (l.length > 1 ? INCH.MAIN : INCH.BRANCH) });
        if (lost.length) issues.push(`${lost.length} titik air bersih tidak terjangkau pipa.`);
      }
    }
    if (towers.length && !src.length) issues.push('Sumur Bor belum ada, jadi tower air belum punya pipa pengisi.');

    // ---- Air kotor & air hujan ----
    const sink = (k: RabPlumbPoint['kind']) => Q.filter((q) => q.kind === k);
    const under = { kind: 'UNDER' as const, f: low };
    const zOut = (ks: RabPlumbPoint[]) => Math.min(baseOf(low), ...ks.map((q) => zAt(q.floor, q.x, q.y)));
    /** Bak tertanam: pipa masuk di tengah salah satu sisinya. */
    const boxPort = (q: RabPlumbPoint, inch: string): Port => {
      const W = local(q);
      const { w, l } = sanBox(q);
      return {
        id: q.id,
        f: low,
        lvl: under,
        inch,
        opts: ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([a, b]) => ({ p: W(a * (w / 2 + 0.1), b * (l / 2 + 0.1)), leg: (z: number) => [P(W(a * (w / 2 - 0.05), b * (l / 2 - 0.05)), z)] })),
      };
    };
    const outPort = (q: RabPlumbPoint): Port => {
      const W = local(q);
      const { l } = sanBox(q);
      return { id: q.id, f: low, lvl: under, inch: pointInch(q), opts: [{ p: W(0, 0.12 - l / 2 - 0.12), leg: (z: number) => [P(W(0, 0.12 - l / 2), z)] }] };
    };
    // Pipa WC, floor drain & roof drain mendatar di atas plafon (`up` = as pipa dari plafon), di bawah pelat.
    const wasteLevels = (zu: number, up: number): Level[] => [{ ...under, z: r3(zu) }, ...tops.map((f) => ({ kind: 'TOP' as const, f, z: r3(Math.min((h.ceil.get(f) ?? 3) + up, (h.under.get(f) ?? Infinity) - 0.07)) }))].sort((a, b) => a.z - b.z);
    /** Alat buang di lantai f: turun ke bawah pelatnya (atau ke tanah di lantai terbawah). */
    const drain = (id: string, f: number, p: Pt, z: number, inch: string, extra: P3[] = [], rain = false): Port => {
      const lvl = f === low ? under : { kind: 'TOP' as const, f: h.floors[h.floors.indexOf(f) - 1] ?? low };
      return { id, f, lvl, inch, rain, opts: [{ p, leg: () => [P(p, z), ...extra] }] };
    };
    const septic = sink('SEPTIC');
    const soak = sink('RESAPAN');
    const wcs = taps.filter((f) => f.kind === 'WC');
    const wcOpt: NetOpt = { kind: 'KOTOR', off: 0.08, lane: 0.3, levels: wasteLevels(zOut(septic) - 0.42, 0.08), sizeOf: () => INCH.WC };
    if (septic.length && soak.length) B.connect(septic.map((q) => boxPort(q, INCH.WC)), soak.map((q) => boxPort(q, INCH.WC)), wcOpt);
    if (wcs.length) {
      if (!septic.length) issues.push('Septictank belum ada, jadi pipa WC belum tersambung.');
      else B.connect(septic.map((q) => boxPort(q, INCH.WC)), wcs.map((f) => drain(f.id, f.floor ?? 1, local(f)(0, -furnSize(f).l / 2 + 0.24), zAt(f.floor ?? 1, f.x, f.y), INCH.WC)), wcOpt);
    }
    const boxesC = sink('KONTROL');
    const outs = sink('BUANG_HUJAN');
    const grey: Port[] = [
      ...sink('FLOOR_DRAIN').map((q) => drain(q.id, q.floor, [q.x, q.y], zAt(q.floor, q.x, q.y), INCH.FLOOR_DRAIN)),
      ...sink('ROOF_DRAIN').map((q) => drain(q.id, q.floor, [q.x, q.y], zAt(q.floor, q.x, q.y) - 0.38, pointInch(q), [], true)),
      ...taps.filter((f) => f.kind === 'WASTAFEL' || f.kind === 'SINK_DAPUR').map((f) => {
        const { p, wall } = back(f, 0.07, 0.1);
        const z = zAt(f.floor ?? 1, f.x, f.y) + 0.4;
        return drain(f.id, f.floor ?? 1, p, z, INCH.WASTAFEL, [P(wall, z)]);
      }),
    ];
    const greyOpt: NetOpt = {
      kind: 'KOTOR',
      off: 0.07,
      lane: 0.42,
      levels: wasteLevels(zOut([...boxesC, ...outs]) - 0.3, 0.21),
      sizeOf: (l) => (l.length > 1 ? maxInch([INCH.FLOOR_DRAIN, ...l.map((x) => x.inch)]) : l[0]?.inch ?? INCH.FLOOR_DRAIN),
      kindOf: (l) => (l.length && l.every((x) => x.rain) ? 'HUJAN' : 'KOTOR'),
    };
    if (boxesC.length && outs.length) B.connect(outs.map(outPort), boxesC.map((q) => boxPort(q, greyOpt.sizeOf(grey))), { ...greyOpt, sizeOf: (l) => maxInch(l.map((x) => x.inch)) }); // keluar bak tidak lebih kecil dari yang masuk
    if (grey.length) {
      const to = boxesC.length ? boxesC.map((q) => boxPort(q, INCH.FLOOR_DRAIN)) : outs.length ? outs.map(outPort) : soak.map((q) => boxPort(q, INCH.FLOOR_DRAIN));
      if (!to.length) issues.push('Titik Pembuangan Air Hujan atau Bak Kontrol belum ada, jadi floor drain & roof drain belum tersambung.');
      else B.connect(to, grey, greyOpt);
    }
  }
  const names = new Map(site.rooms.map((r) => [r.id, r.name]));
  const fits = B.fits.map((x) => (x.why?.startsWith('ruangan:') ? { ...x, why: names.get(x.why.slice(8)) || 'ruangan' } : x));
  // Pipa buang di atas plafon yang masih memotong balok: sebutkan Ceiling Clearance yang cukup.
  const notes: string[] = [];
  for (const f of tops) {
    const [top, ceil] = [h.top.get(f) ?? 0, h.ceil.get(f) ?? 0];
    const zs = B.segs.filter((s) => s.kind !== 'BERSIH' && !s.under && Math.abs(s.a[2] - s.b[2]) < 0.01 && s.a[2] > ceil && s.a[2] < (h.under.get(f) ?? Infinity)).map((s) => ({ hi: s.a[2] + wallOd(s.inch) / 2, need: s.a[2] - ceil + wallOd(s.inch) / 2 }));
    if (!zs.some((q) => q.hi > top + 0.005)) continue;
    notes.push(`${floorName(site, f)}: pipa di atas plafon menembus balok. Supaya lewat di bawah balok, Ceiling Clearance minimal ${Math.ceil(Math.max(...zs.map((q) => q.need)) * 100)} cm.`);
  }
  return { segs: B.segs, fits, issues, notes };
}

/** Panjang pipa per jenis & ukuran, jumlah knee, T, dan ball valve. */
export function netTotals(net: PipeNet) {
  const pipes = new Map<string, { kind: NetKind; inch: string; m: number }>();
  for (const s of net.segs) {
    const k = `${s.kind}|${s.inch}`;
    const e = pipes.get(k) || { kind: s.kind, inch: s.inch, m: 0 };
    e.m += len3(sub(s.b, s.a));
    pipes.set(k, e);
  }
  const fits = new Map<string, { type: NetFit['type']; kind: NetKind; inch: string; n: number }>();
  for (const f of net.fits) {
    const k = `${f.type}|${f.kind}|${f.inch}`;
    const e = fits.get(k) || { type: f.type, kind: f.kind, inch: f.inch, n: 0 };
    e.n++;
    fits.set(k, e);
  }
  const bySize = (a: { kind: string; inch: string }, b: { kind: string; inch: string }) => a.kind.localeCompare(b.kind) || Number(a.inch) - Number(b.inch);
  return { pipes: [...pipes.values()].map((e) => ({ ...e, m: Math.round(e.m * 100) / 100 })).sort(bySize), fits: [...fits.values()].sort((a, b) => a.type.localeCompare(b.type) || bySize(a, b)) };
}

export const netColor = (k: NetKind) => PIPE_COLOR[k];
export const FIT_LABEL: Record<NetFit['type'], string> = { KNEE: 'Knee 90°', TEE: 'T (tee)', VALVE: 'Ball valve' };

/** Gambar jaringan otomatis di denah satu lantai; pipa tertanam bertanda `g` (tab Ground). */
export function netPrims(site: RabSiteModel, floor: number, only?: NetKind | null): Prim[] {
  const net = pipeNetOf(site);
  const out: Prim[] = [];
  const seen = new Set<string>();
  for (const s of net.segs) {
    if (s.floor !== floor || (only && s.kind !== only)) continue;
    const c = PIPE_COLOR[s.kind];
    const g = s.under ? { g: 1 as const } : {};
    const flat = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    if (flat < 0.01) {
      // Pipa tegak: lingkaran sebesar pipanya.
      if (Math.abs(s.b[2] - s.a[2]) < 0.15) continue;
      const k = `${r3(s.a[0])}|${r3(s.a[1])}|${s.under}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const r = Math.max(0.03, wallOd(s.inch) / 2 + 0.01);
      for (let i = 0; i < 10; i++) {
        const [p, q] = [(i / 10) * Math.PI * 2, ((i + 1) / 10) * Math.PI * 2];
        out.push({ k: 'L', layer: 'PIPA', x1: r3(s.a[0] + r * Math.cos(p)), y1: r3(s.a[1] + r * Math.sin(p)), x2: r3(s.a[0] + r * Math.cos(q)), y2: r3(s.a[1] + r * Math.sin(q)), c, ...g });
      }
      continue;
    }
    out.push({ k: 'L', layer: 'PIPA', x1: s.a[0], y1: s.a[1], x2: s.b[0], y2: s.b[1], c, w: Number(s.inch) >= 3 ? 2 : Number(s.inch) >= 1 ? 1.5 : 1.1, ...g });
    if (flat > 0.9) {
      const v = Math.abs(s.b[1] - s.a[1]) > Math.abs(s.b[0] - s.a[0]);
      out.push({ k: 'T', layer: 'PIPA', x: r3((s.a[0] + s.b[0]) / 2 + (v ? 0.1 : 0)), y: r3((s.a[1] + s.b[1]) / 2 - (v ? 0 : 0.06)), h: 0.09, text: INCH_LABEL[s.inch] ?? s.inch, ...g });
    }
  }
  for (const f of net.fits) {
    if (f.floor !== floor || f.type !== 'VALVE' || (only && f.kind !== only)) continue;
    // Ball valve: dua segitiga berhadapan (simbol katup).
    const d = f.dir && Math.hypot(f.dir[0], f.dir[1]) > 0.5 ? f.dir : [1, 0, 0];
    const [ux, uy] = [d[0], d[1]];
    const Q = (a: number, b: number): Pt => [r3(f.at[0] + ux * a - uy * b), r3(f.at[1] + uy * a + ux * b)];
    const ring = [Q(-0.07, -0.045), Q(0.07, 0.045), Q(0.07, -0.045), Q(-0.07, 0.045), Q(-0.07, -0.045)];
    for (let i = 1; i < ring.length; i++) out.push({ k: 'L', layer: 'PIPA', x1: ring[i - 1][0], y1: ring[i - 1][1], x2: ring[i][0], y2: ring[i][1], c: '#b91c1c', w: 1.3, ...(f.under ? { g: 1 as const } : {}) });
  }
  return out;
}
