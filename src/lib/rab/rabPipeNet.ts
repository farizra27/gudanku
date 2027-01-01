/**
 * Pemipaan otomatis (konsep sama dengan kabel listrik): pipa tersambung sendiri dari titik yang ditaruh di denah.
 *
 * - Air bersih: Sumur Bor → Pompa Tarik → Pompa Dorong (pompa boleh dilewati) → tower air → kran / shower / WC / water heater.
 *   Pompa Dorong yang selantai dengan tower (bukan lantai terbawah) dipasang sesudah tower.
 * - Air kotor: tiap WC pipa 4" ke septictank, lalu septictank → resapan.
 * - Floor drain (3"), wastafel & sink menjadi satu di pertigaan → bak kontrol (bila ada) → pembuangan got / selokan.
 * - Air hujan: semua roof drain digabung di atas plafon lalu turun di satu jalur → pembuangan air hujan (lantai mana pun).
 * - Yang boleh tertanam di dinding hanya pipa ½" & ¾" yang tegak lurus di bawah/di atas alatnya; pipa lain di muka dinding.
 * - Belokan = knee, pertigaan = T. Ball valve: satu per ruangan berkran/shower, di pipa masuk & keluar tower, satu per water heater.
 */
import { keepFew } from './keepFew';
import type { RabFurniture, RabPipeMove, RabPipePart, RabPipeValve, RabPlumbPoint, RabSiteModel } from '@/types/rab';
import { floorKey, roomPolyOf, type Prim } from './rabPlan';
import { groundAt } from './rabElevation';
import { pointInPoly, type Pt } from './rabGeom';
import { furnBox, furnSize, TOWER_DIM, towerHoleLocal, towerVol } from './rabFurniture';
import { fixtureZ } from './rabFixture';
import { sideFrame } from './rabElec';
import { structureOf } from './rabStructure';
import { floorName } from './rabFloors';
import { furnitureName } from './rabFurnitureName';
import { tankBoxes, tankPorts, tankTop } from './rabTank';
import { DRAIN_STUB, INCH_LABEL, inPit, POINT_LABEL, outletLook, PIPE_COLOR, pipeShade, pointElev, pointInch, SAN_LID, sanBox, SPOUT_Z, ventTank, wallOd } from './rabPlumbing';
import { coverZ } from './rab3dGeom';
import { houseOf, inFooting, pipeHit, structKey, PipeRouter, type Ban, type House, type Level, type Taken } from './rabPipeRoute';
import { avoid, removeSpan, type GraphIn, type GraphNet, type GraphOut } from './rabPipeGraph';
import { PIPE_SLOPE, slopeZ, type RoofDrainInfo } from './rabPipeSlope';
import { cutRun, graft, matchRun, runsOf, shiftRun, valveEdit, type MoveTree, type PipeCut, type PipeRun } from './rabPipeShift';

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
  /** Pipa di dalam dinding atau di bawah lantai (3D: terlihat samar menembus dinding). */
  hid?: boolean;
  /** Sisi pipa pemilik ruas ini (PipeNet.runs). */
  run?: string;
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
  /** Kegunaan & kunci ball valve (RabPipeValve.key). */
  why?: string;
  key?: string;
  /** Letak ball valve di dinding (ruangan & water heater). */
  spot?: ValveSpot;
  /** Ball valve tower: jalur pipanya mulai dari tower & jaraknya di jalur itu (m). */
  path?: P3[];
  t?: number;
}
export interface ValveSpot {
  room: string;
  side: number;
  off: number;
  /** Elevasi dari lantai ruangan (m). */
  z: number;
  out?: boolean;
}
/** Jalur air dari ujung awal ke ujung tujuannya. */
export interface NetPath {
  id: string;
  kind: NetKind;
  from: string;
  to: string;
  /** Titik-titik jalur, urut searah aliran. */
  pts: P3[];
  /** Sisi pipa yang dilewati & ball valve di jalur ini. */
  runs: Set<string>;
  len: number;
}
/** Jalur satu alat ke akarnya di satu pohon pipa. */
interface Leg {
  kind: NetKind;
  root: string;
  load: string;
  pts: P3[];
  runs: string[];
}
/** Belokan (knee) atau pertigaan (T): bisa diseret, dan T menjadi batas bagian sisi yang dihapus. */
export interface PipeKnot {
  net: string;
  kind: NetKind;
  inch: string;
  floor: number;
  under: boolean;
  at: P3;
  arms: number;
  /** Sisi pipa yang bertemu di sini. */
  runs: string[];
  /** Letaknya sesudah dimiringkan. */
  see?: P3;
}
export interface PipeNet {
  /** Banyaknya pipa buangan yang mengalir naik (tidak boleh bertambah). */
  rise: number;
  knots: PipeKnot[];
  /** Ubahan user yang tidak menemukan jalan mengitari struktur (RabPipeMove.id). */
  stuck: Set<string>;
  /** Pipa tambahan user yang tidak lagi menempel di pipa otomatis (RabPipeMove.id). */
  lost: Set<string>;
  paths: NetPath[];
  /** Sudut tambahan user. */
  cuts: PipeCut[];
  /** Sisi pipa yang bisa digeser user. */
  runs: PipeRun[];
  segs: NetSeg[];
  fits: NetFit[];
  issues: string[];
  /** Jumlah ruas yang masih menembus struktur. */
  clash: number;
  /** Elevasi pipa yang sampai di tiap titik pembuangan (id titik → z). */
  outs: Map<string, number>;
  /** Roof drain yang punya pipa mendatar: panjang pipa turunnya (id titik → keterangan). */
  drains: Map<string, RoofDrainInfo>;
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
  /** `valve` = ball valve di ruas ke-n sambungan ini (0 = dari simpul ke titik pertama) pada bagian `t`-nya. */
  opts: { p: Pt; lvl?: Port['lvl']; leg: (z: number) => P3[]; valve?: { n: number; t?: number; z?: number } }[];
  inch: string;
  /** Jumlah alat di belakang titik ini (ball valve ruangan). */
  n?: number;
  /** Kunci ball valve di sambungan ini. */
  key?: string;
  /** Pipa masuk / keluar tower: ball valve di pipanya, sejauh ini dari tower (m). */
  tower?: { side: 'in' | 'out'; t?: number };
  /** Ujung pipa tambahan user (RabPipeMove.id): ukurannya pilihan user. */
  user?: string;
}
const loadsN = (l: Port[]) => l.reduce((a, p) => a + (p.n ?? 1), 0);

/** Jarak bawaan ball valve dari tower di sepanjang pipa (m). */
const TOWER_T = 0.45;

/** Simpul bisa bergeser ≤ 3 cm ke garis dinding: sambungan ke alat ikut digeser supaya tetap siku. */
const align = (o: Port['opts'][number], at: P3, z: number): P3[] => o.leg(z).map((q) => [Math.abs(q[0] - o.p[0]) < 0.002 ? at[0] : q[0], Math.abs(q[1] - o.p[1]) < 0.002 ? at[1] : q[1], q[2]]);

/** Titik di tengah dinding: titik itu sendiri & 15 cm ke empat arah. */
const NEAR: Pt[] = [[0, 0], [0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]];

/** Pohon pipa: tiap titik tahu induknya (ke arah sumber / pembuangan). */
class Tree {
  v: P3[] = [];
  parent: number[] = [];
  fixed = new Set<number>();
  cut = new Map<number, string>();
  /** Sumber / pembuangan di akar pohon. */
  src = new Map<number, string>();
  /** Alat di ujung ini. */
  load = new Map<number, Port>();
  /** Ball valve di ruas menuju titik `child`, pada bagian `t`-nya. */
  valves: { child: number; t: number; key: string }[] = [];
  /** Ball valve tower: titik di tower & jaraknya di sepanjang pipa dari situ. */
  towers: { at: number; side: 'in' | 'out'; want: number; key: string }[] = [];
  /** Simpul jaringan → titik pohon. */
  node = new Map<number, number>();
  add(p: P3, parent: number, fixed = false): number {
    this.v.push(p.map(r3) as P3);
    this.parent.push(parent);
    if (fixed) this.fixed.add(this.v.length - 1);
    return this.v.length - 1;
  }
}

interface NetOpt {
  kind: NetKind;
  /** Jaringan untuk ubahan sisi pipa. */
  net: string;
  lanes: number[];
  /** Air bersih: mendatar di bawah lantai. */
  inWall?: boolean;
  levels: Level[];
  /** Ukuran terbesar yang dipakai jaringan ini. */
  max: string;
  sizeOf: (loads: Port[]) => string;
  /** Pipa ½" & ¾": boleh dimasukkan ke dinding, dengan jari-jari ini. */
  slim?: number;
  /** Roof drain: id → elevasi atas dak & panjang pipa turun pilihan user. */
  drops?: Map<string, { deck: number; want?: number }>;
  /** Arah air terhadap akar pohon. */
  flow: 'IN' | 'OUT' | null;
}

const memos = new WeakMap<House, Map<string, unknown>>();

class Builder {
  segs: NetSeg[] = [];
  fits: NetFit[] = [];
  taken: Taken[] = [];
  laid: [P3, P3][] = [];
  runs: PipeRun[] = [];
  legs: Leg[] = [];
  knots: PipeKnot[] = [];
  stuck = new Set<string>();
  /** Pipa tambahan user yang sudah tersambung. */
  added = new Set<string>();
  cuts: PipeCut[] = [];
  drains = new Map<string, RoofDrainInfo>();
  /** Pipa buangan yang mengalir naik. */
  rise: P3[] = [];
  /** Rentang geser tiap sudut tambahan (sampai ujung sisi atau sudut tambahan sebelahnya). */
  private readonly span = new Map<string, [number, number]>();
  constructor(
    readonly h: House,
    private readonly boxes: [number, number, number][],
    private readonly moves: RabPipeMove[],
    /** Arah tuas ball valve ruangan & water heater. */
    private readonly faces: Map<string, P3>,
    /** Muka tanah di luar rumah; null = di dalam ruangan lantai terbawah. */
    private readonly soil: (x: number, y: number) => number | null,
    private readonly stuff: [number, number, number, number, number][],
    /** Turun per meter pipa buangan. */
    private readonly slope: number,
  ) {}

  /** Sambungkan semua `goals` ke salah satu `roots`. Mengembalikan alat yang tidak tercapai. */
  connect(roots: Port[], goals: Port[], o: NetOpt): Port[] {
    if (!roots.length || !goals.length) return goals;
    const R = new PipeRouter(this.h, o.levels, { lanes: o.lanes, inWall: !!o.inWall, r: wallOd(o.max) / 2, ...(o.inWall ? {} : { stuff: this.stuff }) }, [...roots, ...goals].flatMap((p) => p.opts.map((x) => x.p)), this.taken, this.boxes, this.laid);
    const lv = (p: Port, x: Port['opts'][number]) => {
      const w = x.lvl ?? p.lvl;
      const i = o.levels.findIndex((l) => l.kind === w.kind && l.f === w.f);
      return i < 0 ? 0 : i;
    };
    const T = new Tree();
    /** Akar yang belum dipakai: simpul → alat & pilihannya. */
    const seeds = new Map<number, { p: Port; i: number }>();
    for (const p of roots) p.opts.forEach((x, i) => seeds.set(R.node(x.p, lv(p, x)), { p, i }));
    const main = new Set<number>(seeds.keys());
    const ends = new Map<number, { p: Port; i: number }>();
    for (const p of goals) p.opts.forEach((x, i) => ends.set(R.node(x.p, lv(p, x)), { p, i }));
    const left = new Set(goals);
    while (left.size) {
      const to = new Set<number>();
      for (const [n, e] of ends) if (left.has(e.p)) to.add(n);
      const path = to.size ? R.route(main, to, new Set([...T.node.keys()].filter((n) => !main.has(n)))) : null;
      if (!path) break;
      const first = path[0];
      const seed = !T.node.has(first) ? seeds.get(first) : undefined;
      if (seed) {
        // Sambungan dari alat sumber ke simpulnya.
        const leg = align(seed.p.opts[seed.i], R.at(first), R.at(first)[2]).reverse();
        let par = -1;
        for (const q of leg) {
          par = T.add(q, par, true);
          if (T.parent[par] < 0) T.src.set(par, seed.p.id);
        }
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
      const end = path[path.length - 1];
      const opt = goal.p.opts[goal.i];
      const legT: number[] = [];
      for (const q of align(opt, R.at(end), R.at(end)[2])) legT.push((par = T.add(q, par)));
      T.fixed.add(par);
      T.load.set(par, goal.p);
      left.delete(goal.p);
      const len = (c: number) => len3(sub(T.v[c], T.v[T.parent[c]]));
      if (opt.valve && goal.p.key) {
        const c = legT[opt.valve.n];
        const [za, zb] = [T.v[T.parent[c]][2], T.v[c][2]];
        const t = opt.valve.z != null && Math.abs(zb - za) > 0.05 ? (opt.valve.z - za) / (zb - za) : opt.valve.t ?? 0.5;
        T.valves.push({ child: c, t: Math.max(0.05, Math.min(0.95, t)), key: goal.p.key });
        if (opt.valve.z == null) for (const x of legT) T.fixed.add(x);
      }
      const all = [...fresh.map((x) => x.t), ...legT];
      let after = 0;
      if (seed?.p.tower?.side === 'out') {
        // Keluar tower: pipa lain menyambung sesudah ball valve-nya.
        const want = seed.p.tower.t ?? TOWER_T;
        let s = 0;
        let i = 0;
        while (i < all.length - 1 && s + len(all[i]) < want) s += len(all[i++]);
        let top = all[0];
        while (T.parent[top] >= 0) top = T.parent[top];
        T.towers.push({ at: top, side: 'out', want, key: seed.p.key! });
        main.delete(first);
        after = i;
      }
      if (goal.p.tower?.side === 'in') {
        // Masuk tower: diukur dari lubang tower ke arah datangnya pipa.
        T.towers.push({ at: par, side: 'in', want: goal.p.tower.t ?? TOWER_T, key: goal.p.key! });
      }
      fresh.forEach((x, i) => i >= after && main.add(x.n));
    }
    if (!this.moves.length) this.emit(Object.assign(T, { mv: new Map<number, string>() }), o);
    else {
      // Jaringan berikutnya menghindari letak asli pipa ini, jadi ubahan user di satu pipa tidak mengubah jalur pipa lain.
      const lists = [this.segs, this.fits, this.runs, this.legs, this.knots, this.cuts, this.rise];
      const n = lists.map((l) => l.length);
      const tidy = this.shifted(T, o);
      this.emit(Object.assign(T, { mv: new Map<number, string>() }), o, true, false);
      lists.forEach((l, i) => (l.length = n[i]));
      this.emit(tidy, o, false);
    }
    return [...left];
  }

  mark = () => ({ segs: this.segs.length, fits: this.fits.length, runs: this.runs.length, legs: this.legs.length, knots: this.knots.length, cuts: this.cuts.length });
  /** Pipa keluar bak (hasil antara `a` dan `b`) tidak boleh lebih tinggi dari pipa masuknya: diturunkan sesudah pipa masuknya miring. */
  settle(a: ReturnType<Builder['mark']>, b: ReturnType<Builder['mark']>, boxes: Set<string>) {
    const out = this.legs.slice(a.legs, b.legs);
    const into = [...this.legs.slice(0, a.legs), ...this.legs.slice(b.legs)];
    let dz = 0;
    for (const id of boxes) {
      const zi = Math.min(...into.filter((l) => l.root === id).map((l) => l.pts[0][2]));
      const zo = Math.max(...out.flatMap((l) => [...(l.root === id ? [l.pts[0][2]] : []), ...(l.load === id ? [l.pts[l.pts.length - 1][2]] : [])]));
      if (Number.isFinite(zi) && Number.isFinite(zo)) dz = Math.min(dz, zi - zo);
    }
    const low = this.h.base.get(this.h.lowest) ?? 0;
    // Ujung pipa di muka dinding elevasinya tetap, jadi hanya jalur yang seluruhnya di tanah yang diturunkan.
    if (dz > -0.002 || out.some((l) => l.pts.some((p) => p[2] > low))) return;
    const dn = (p: P3): P3 => [p[0], p[1], r3(p[2] + dz)];
    for (let i = a.segs; i < b.segs; i++) this.segs[i] = { ...this.segs[i], a: dn(this.segs[i].a), b: dn(this.segs[i].b) };
    for (let i = a.fits; i < b.fits; i++) this.fits[i] = { ...this.fits[i], at: dn(this.fits[i].at) };
    for (let i = a.legs; i < b.legs; i++) this.legs[i] = { ...this.legs[i], pts: this.legs[i].pts.map(dn) };
    for (let i = a.runs; i < b.runs; i++) this.runs[i] = { ...this.runs[i], see: (this.runs[i].see ?? [this.runs[i].a, this.runs[i].b]).map(dn) as [P3, P3] };
    for (let i = a.knots; i < b.knots; i++) this.knots[i] = { ...this.knots[i], see: dn(this.knots[i].see ?? this.knots[i].at) };
    for (let i = a.cuts; i < b.cuts; i++) this.cuts[i] = { ...this.cuts[i], see: dn(this.cuts[i].see ?? this.cuts[i].at) };
  }

  /** Terapkan sisi pipa yang digeser user. */
  private shifted(T: Tree, o: NetOpt): Tree & { mv: Map<number, string> } {
    let cur: MoveTree = { v: T.v, parent: T.parent, fixed: T.fixed, mv: new Map(), cut: new Map() };
    let loads = new Map(T.load);
    let map = T.v.map((_, i) => i);
    const re = (m: number[]) => {
      map = map.map((i) => (i < 0 ? -1 : m[i]));
      loads = new Map([...loads].flatMap(([i, p]) => (m[i] >= 0 ? [[m[i], p] as const] : [])));
    };
    const net: GraphNet = { h: this.h, levels: o.levels, r: o.slim ?? wallOd(o.max) / 2, lanes: o.lanes, inWall: !!o.inWall, slim: o.slim != null, flow: o.flow, taken: this.taken, boxes: this.boxes, laid: this.laid, ...(o.inWall ? {} : { stuff: this.stuff }) };
    const graph = (): GraphIn => ({ T: cur, loads: new Set(loads.keys()), soft: new Set([...loads].flatMap(([i, p]) => (p.user ? [i] : []))), valves: T.valves.map((v) => map[v.child]) });
    const put = (r: GraphOut) => {
      const user = [...r.ends].flatMap(([i, e]) => (e >= 0 && loads.get(i)?.user ? [[e, loads.get(i)!] as const] : []));
      re(r.map);
      for (const [e, p] of user) loads.set(e, p);
      cur = r.T;
    };
    const bans: Ban[] = [];
    // Hasil tiap ubahan disimpan: mengubah satu pipa tidak menghitung ulang semua ubahan sebelumnya.
    const memo = memos.get(this.h) ?? new Map<string, unknown>();
    memos.set(this.h, memo);
    let step = JSON.stringify([o.net, o.levels, net.r, T.v, T.parent, [...T.load.keys()], T.valves, this.taken, this.laid, this.boxes, o.inWall ? 0 : this.stuff]);
    const once = <X,>(f: () => X): X => {
      if (!memo.has(step)) {
        if (memo.size > 400) memo.clear();
        memo.set(step, f());
      }
      return memo.get(step) as X;
    };
    for (const m of this.moves) {
      if (m.net === o.net) step += JSON.stringify(m);
      if (m.add) {
        if (m.net !== o.net || this.added.has(m.id)) continue;
        const mine = !m.add.src || [...T.src.values()].includes(m.add.src);
        const g = graft(cur, m.at, m.add.pts, mine ? 0.6 : 0.03, new Set(T.valves.map((v) => map[v.child])));
        if (!g) continue;
        this.added.add(m.id);
        re(g.map);
        // Meneruskan pipa tambahan dari ujungnya: ujung lamanya bukan ujung lagi.
        if (loads.get(g.at)?.user) loads.delete(g.at);
        loads.set(g.end, { id: `add:${m.id}`, f: 0, lvl: o.levels[0], inch: m.add.inch, user: m.id, opts: [] });
        cur = g.T;
        const r = once(() => avoid(graph(), g.base, net, bans));
        if (r?.ok) put(r);
        else if (r) this.stuck.add(m.id);
        continue;
      }
      const run = matchRun(runsOf(cur), o.net, m);
      if (!run) continue;
      if (m.del) {
        const ban: Ban = { ax: m.ax, at: m.at, from: m.from, to: m.to };
        const r = once(() => removeSpan(graph(), run.edges, m.ax, m.from, m.to, net, [...bans, ban]));
        if (!r) continue;
        bans.push(ban);
        put(r);
        continue;
      }
      const next = m.cut ? cutRun(cur, run, m.from, m.id, new Set(T.valves.map((v) => map[v.child])), new Set(this.moves.filter((x) => x.ax === m.ax).map((x) => x.id))) : shiftRun(cur, run, [m.dx, m.dy, m.dz ?? 0], m.id);
      if (!next) continue;
      if (m.cut) {
        const [lo, hi] = [run.a[m.ax], run.b[m.ax]];
        for (const x of this.moves) {
          const w = x.cut && x.net === m.net && x.ax === m.ax ? this.span.get(x.id) : undefined;
          if (w && Math.abs(x.from - lo) < 0.02) w[1] = m.from;
          if (w && Math.abs(x.from - hi) < 0.02) w[0] = m.from;
        }
        this.span.set(m.id, [lo, hi]);
      }
      const old = cur;
      re(next.map);
      cur = next.T;
      if (m.cut) continue;
      // Ujung yang menabrak struktur dibuatkan knee mengitarinya.
      const r = once(() => avoid(graph(), old, net, bans));
      if (r?.ok) put(r);
      else if (r) this.stuck.add(m.id);
    }
    const out = new Tree();
    out.v = cur.v;
    out.parent = cur.parent;
    out.fixed = cur.fixed;
    out.cut = cur.cut;
    for (const [i, p] of T.src) out.src.set(map[i], p);
    out.load = loads;
    out.valves = T.valves.map((v) => ({ ...v, child: map[v.child] }));
    out.towers = T.towers.map((v) => ({ ...v, at: map[v.at] }));
    return Object.assign(out, { mv: cur.mv });
  }

  /** Pohon → ruas lurus per ukuran, knee, T & ball valve. */
  private emit(T: Tree & { mv: Map<number, string> }, o: NetOpt, note = true, tilt = true) {
    const n = T.v.length;
    // Letak akhir: pipa buangan dimiringkan; `T.v` tetap mendatar untuk mengenali sisi & ubahannya.
    const zs = tilt && o.flow ? slopeZ(T, { h: this.h, k: this.slope, r: wallOd(o.max) / 2, flow: o.flow, free: o.levels.map((l) => l.z), loads: [...T.load].flatMap(([i, p]) => (p.user ? [] : [i])), soil: this.soil, drains: [...T.load].flatMap(([i, p]) => (!p.user && o.drops?.has(p.id) ? [{ id: p.id, i, ...o.drops.get(p.id)! }] : [])), tell: ({ id, ...d }) => this.drains.set(id, { ...d, group: `${o.net}|${d.group}` }) }) : null;
    const W: P3[] = zs ? T.v.map((p, i) => [p[0], p[1], zs[i]]) : T.v;
    const see = (i: number) => (Math.abs(W[i][2] - T.v[i][2]) > 0.001 ? { see: W[i] } : {});
    if (o.flow) T.parent.forEach((p, i) => p >= 0 && (T.v[i][2] - T.v[p][2]) * (o.flow === 'IN' ? 1 : -1) < -0.02 && this.rise.push(T.v[i]));
    const kids: number[][] = Array.from({ length: n }, () => []);
    T.parent.forEach((p, i) => p >= 0 && kids[p].push(i));
    const loads: Port[][] = Array.from({ length: n }, () => []);
    for (let i = n - 1; i >= 0; i--) {
      const l = T.load.get(i);
      if (l) loads[i].push(l);
      if (T.parent[i] >= 0) loads[T.parent[i]].push(...loads[i]);
    }
    // Pipa ke hulu/hilir tidak boleh lebih kecil dari pipa tambahan user yang menempel padanya.
    const inch = loads.map((l) => {
      const own = l.filter((p) => !p.user);
      return maxInch([...(own.length || !l.length ? [o.sizeOf(own)] : []), ...l.flatMap((p) => (p.user ? [p.inch] : []))]);
    });
    const rootOf = T.parent.reduce<string[]>((out, p, i) => (out.push(T.src.get(i) ?? (p < 0 ? '' : out[p])), out), []);
    const kind = loads.map(() => o.kind);
    // Sisi pipa yang bisa digeser: ruas yang kedua ujungnya bukan alat, atau cukup panjang untuk dibelokkan.
    const runOf = new Map<number, string>();
    const sides = runsOf(T);
    // Sisi yang terpecah karena mengitari struktur: bagian terpanjang yang memegang tanda ubahannya.
    const long = new Map<string, number>();
    const tagOf = (r: (typeof sides)[number]) => [...r.verts].map((i) => T.mv.get(i)).find((x) => x && this.moves.some((m) => m.id === x && m.ax === r.ax));
    for (const r of sides) {
      const x = tagOf(r);
      if (x) long.set(x, Math.max(long.get(x) ?? 0, r.b[r.ax] - r.a[r.ax]));
    }
    for (const r of sides) {
      const free = [...r.verts].some((i) => !T.fixed.has(i));
      const id = `${o.net}|${r.ax}|${r.a.map((x) => Math.round(x * 1000)).join()}|${Math.round(r.b[r.ax] * 1000)}`;
      // Sambungan di ujung sisi yang digeser bukan sisi itu sendiri.
      const tag = tagOf(r);
      const mv = tag && r.b[r.ax] - r.a[r.ax] >= long.get(tag)! - 1e-6 && !this.runs.some((x) => x.mv === tag) ? tag : undefined;
      const users = r.edges.every((e) => loads[e].length && loads[e].every((p) => p.user)) ? new Set(r.edges.flatMap((e) => loads[e].map((p) => p.user))) : null;
      const add = users && this.moves.find((m) => users.has(m.id))?.id;
      this.runs.push({ id, net: o.net, ax: r.ax, a: r.a, b: r.b, src: rootOf[r.edges[0]], ...(add ? { add } : {}), ...(zs && r.ax !== 2 ? { see: [r.a, r.b].map((q) => W[[...r.verts].find((i) => len3(sub(T.v[i], q)) < 0.004) ?? r.edges[0]]) as [P3, P3] } : {}), ...(mv ? { mv } : {}), ...(free ? {} : { lock: true as const }) });
      for (const e of r.edges) runOf.set(e, id);
    }
    for (const [i, id] of T.cut) {
      const m = this.moves.find((x) => x.id === id);
      if (!m) continue;
      const [lo, hi] = this.span.get(id) ?? [m.from, m.from];
      this.cuts.push({ id, net: o.net, ax: m.ax, at: T.v[i], lo: r3(lo + 0.08), hi: r3(hi - 0.08), ...see(i) });
    }
    for (const [i, p] of T.load) {
      const pts: P3[] = [W[i]];
      const runs = new Set<string>();
      let c = i;
      for (; T.parent[c] >= 0; c = T.parent[c]) {
        pts.push(W[T.parent[c]]);
        const r = runOf.get(c);
        if (r) runs.add(r);
      }
      const root = T.src.get(c);
      if (root) this.legs.push({ kind: o.kind, root, load: p.id, pts: pts.reverse(), runs: [...runs] });
    }
    const order = this.h.floors;
    const low = this.h.base.get(this.h.lowest) ?? 0;
    const place = ([x, y, z]: P3) => {
      const g = z < low + 0.6 ? this.soil(x, y) : null;
      const under = g === null ? z < low - 0.02 && z < Math.max(low - 0.1, -0.12) : z < g - 0.04;
      let f = order[0];
      for (const g of order) if (z >= (this.h.base.get(g) ?? 0) - 0.02) f = g;
      return { floor: f, under };
    };
    /** Tidak terlihat: di dalam dinding, di bawah lantai, atau di atas plafon. */
    const buried = (a: P3, b: P3, r: number): 'WALL' | 'SLAB' | null => {
      const [x, y, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      const { floor: f } = place([x, y, z]);
      if (inWallAt(this.h, f, x, y, Math.min(0.02, this.h.k / 2))) return 'WALL';
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02 && Math.abs(a[2] - b[2]) > 0.05) return null;
      // Air bersih mendatar di atas pelat di dalam rumah tertutup adukan & keramik lantai.
      const cover = o.kind === 'BERSIH' && f !== this.h.roof && this.h.st.get(f)?.polys.some((q) => pointInPoly(q.p, x, y)) ? 0.05 : 0.005;
      if (z < this.h.finish(f, x, y) + cover) return 'SLAB';
      // Di atas plafon: seluruh ruasnya harus tertutup plafon ruangan yang dilewati. Ruangan tanpa plafon, atau yang plafonnya lebih tinggi, memperlihatkan pipanya.
      const n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.3));
      for (let i = 0; i <= n; i++) {
        const [px, py, pz] = a.map((v, k) => v + ((b[k] - v) * i) / n);
        const room = this.h.st.get(f)?.polys.filter((q) => pointInPoly(q.p, px, py));
        const wall = !room?.length && inWallAt(this.h, f, px, py, 0);
        if (!wall && !room?.some((q) => q.clear > 0.001 && pz - r >= (this.h.top.get(f) ?? Infinity) - q.clear - 0.002)) return null;
      }
      return 'SLAB';
    };
    const push = (a: P3, b: P3, c: number, fz: number) => {
      if (len3(sub(b, a)) < 0.004) return;
      // Pipa tegak dibagi per lantai supaya tampil di lantai yang benar.
      const [zLo, zHi] = [Math.min(a[2], b[2]), Math.max(a[2], b[2])];
      const marks = [...order.map((g) => (this.h.base.get(g) ?? 0) - 0.02), this.soil(a[0], a[1]) ?? NaN];
      const cuts = zHi - zLo > 0.3 && Math.hypot(a[0] - b[0], a[1] - b[1]) < zHi - zLo ? marks.filter((z) => z > zLo + 0.05 && z < zHi - 0.05).sort((p, q) => p - q) : [];
      const zs = [a[2], ...(a[2] < b[2] ? cuts : cuts.slice().reverse()), b[2]];
      const at = (z: number): P3 => (a[2] === b[2] ? b : [r3(a[0] + ((b[0] - a[0]) * (z - a[2])) / (b[2] - a[2])), r3(a[1] + ((b[1] - a[1]) * (z - a[2])) / (b[2] - a[2])), r3(z)]);
      for (let i = 1; i < zs.length; i++) {
        const [p, q] = [i === 1 ? a : at(zs[i - 1]), i === zs.length - 1 ? b : at(zs[i])];
        const hide = buried(p, q, wallOd(inch[c]) / 2);
        // Yang tertanam di dinding paling besar ¾".
        const size = hide === 'WALL' && kind[c] === 'BERSIH' && Number(inch[c]) > 0.75 ? '0.75' : inch[c];
        this.segs.push({ kind: kind[c], inch: size, ...place([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]), a: p, b: q, ...(runOf.has(c) ? { run: runOf.get(c)! } : {}), ...(hide ? { hid: true as const } : {}) });
      }
      if (!note) return;
      if (Math.abs(a[2] - b[2]) < 0.1 * Math.hypot(a[0] - b[0], a[1] - b[1])) this.laid.push([[a[0], a[1], fz], [b[0], b[1], fz]]);
      if (Math.abs(a[2] - b[2]) > 0.3) this.taken.push([a[0], a[1], Math.min(a[2], b[2]), Math.max(a[2], b[2])]);
    };
    const hidAt = (p: P3) => (buried(p, p, wallOd(o.max) / 2) ? { hid: true as const } : {});
    const dir = (from: number, to: number) => unit3(sub(T.v[to], T.v[from]));
    // Titik yang menempel tepat di titik lain (simpul = pangkal sambungan) dilewati.
    const same = (i: number, j: number) => len3(sub(T.v[i], T.v[j])) < 0.004;
    /** Titik tetangga; `edges` = ruas (indeks anak) ke tetangga itu. */
    const around = (i: number, edges?: number[]): number[] => {
      const out: number[] = [];
      const seen = new Set([i]);
      const go = (c: number) => {
        for (const x of [T.parent[c], ...kids[c]]) {
          if (x < 0 || seen.has(x)) continue;
          seen.add(x);
          if (same(x, i)) go(x);
          else {
            out.push(x);
            edges?.push(T.parent[x] === c ? x : c);
          }
        }
      };
      go(i);
      return out;
    };
    const straight = (i: number) => {
      if (T.cut.has(i)) return false;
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
      push(W[s], W[i], i, T.v[i][2]);
    }
    for (let i = 0; i < n; i++) {
      if (T.parent[i] >= 0 && same(i, T.parent[i])) continue;
      const legs: number[] = [];
      const a = around(i, legs);
      const at = W[i];
      const big = [i, ...a].filter((x) => T.parent[x] >= 0).reduce((m, x) => (Number(inch[x]) > Number(m) ? inch[x] : m), '0');
      if (a.length < 2 || big === '0') continue;
      const e = { ...hidAt(at), kind: kind[i], inch: big, ...place(at), at, arms: a.map((x) => dir(i, x)) };
      if (a.length === 2) {
        const [p, q] = [dir(i, a[0]), dir(i, a[1])];
        if (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] > -0.9) this.fits.push({ type: 'KNEE', ...e });
      } else for (let k = 2; k < a.length; k++) this.fits.push({ type: 'TEE', ...e });
      const meet = new Set(legs.map((x) => runOf.get(x)).filter((x): x is string => !!x));
      if (meet.size > 1 || a.length > 2) this.knots.push({ net: o.net, kind: kind[i], inch: big, floor: e.floor, under: e.under, at: T.v[i], arms: a.length, runs: [...meet], ...see(i) });
    }
    for (const v of T.valves) {
      const [a, b] = [T.v[T.parent[v.child]], T.v[v.child]];
      const at = a.map((x, k) => r3(x + (b[k] - x) * v.t)) as P3;
      const face = this.faces.get(v.key);
      this.fits.push({ type: 'VALVE', kind: kind[v.child], inch: inch[v.child], ...place(at), at, dir: dir(T.parent[v.child], v.child), key: v.key, ...(face ? { face, hid: true as const } : {}) });
    }
    for (const w of T.towers) {
      // Jalur pipa dari tower sampai pertigaan pertama.
      const way = [w.at];
      for (;;) {
        const c = way[way.length - 1];
        if (w.side === 'in' ? T.parent[c] < 0 || (c !== w.at && kids[c].length > 1) : kids[c].length !== 1) break;
        way.push(w.side === 'in' ? T.parent[c] : kids[c][0]);
      }
      const steps = way.slice(1).map((c, i) => len3(sub(T.v[c], T.v[way[i]])));
      const total = steps.reduce((a, x) => a + x, 0);
      const t = Math.max(Math.min(0.08, total / 2), Math.min(total - 0.08, w.want));
      let s = 0;
      let i = 0;
      while (i < steps.length - 1 && s + steps[i] < t) s += steps[i++];
      if (!steps.length) continue;
      const [a, b] = [T.v[way[i]], T.v[way[i + 1]]];
      const e = w.side === 'in' ? way[i] : way[i + 1];
      const at = a.map((x, k) => r3(x + (b[k] - x) * ((t - s) / (steps[i] || 1)))) as P3;
      const d = unit3(sub(b, a));
      this.fits.push({ type: 'VALVE', kind: kind[e], inch: inch[e], ...place(at), at, dir: w.side === 'in' ? [-d[0], -d[1], -d[2]] : d, key: w.key, path: way.map((c) => T.v[c]), t: r3(t) });
    }
  }
}

/** Ukuran pipa bawaan. */
export const NET_INCH: Record<RabPipePart, string> = { SUPPLY: '1', MAIN: '0.75', BRANCH: '0.5', WC: '4', FLOOR_DRAIN: '3', WASTAFEL: '2' };
/** Ukuran yang berlaku: bawaan ditimpa Settings Pemipaan. */
export const netInch = (site: Pick<RabSiteModel, 'universal'>): Record<RabPipePart, string> => ({ ...NET_INCH, ...site.universal?.pipe_inch });
/** Pipa otomatis dipakai? Proyek yang sudah punya jalur pipa manual tidak otomatis supaya tidak terhitung dua kali. */
export const pipeAutoOn = (site: Pick<RabSiteModel, 'universal' | 'plumbing'>): boolean => site.universal?.pipe_auto ?? !site.plumbing?.pipes.length;
/** Kemiringan pipa kotor, buangan & air hujan (%). */
export const pipeSlope = (site: Pick<RabSiteModel, 'universal'>): number => site.universal?.pipe_slope ?? PIPE_SLOPE;
/** Boleh ditanam di dinding. */
export const isSlim = (inch: string) => Number(inch) <= 0.75;
const maxInch = (a: string[]) => a.reduce((m, x) => (Number(x) > Number(m) ? x : m), '0');

const EMPTY: PipeNet = { rise: 0, knots: [], stuck: new Set(), lost: new Set(), paths: [], cuts: [], outs: new Map(), drains: new Map(), runs: [], segs: [], fits: [], issues: [], notes: [], clash: 0 };
const cache = new WeakMap<RabSiteModel, PipeNet>();
/** Denah dan pandangan hitungannya (calcView) dipakai bergantian, jadi disimpan beberapa. */
const recent = keepFew<PipeNet>(6);

const WATER = new Set(['WC', 'KRAN', 'KRAN_WC', 'SHOWER', 'WASTAFEL', 'SINK_DAPUR', 'WATER_HEATER', 'TOWER_AIR']);

/** Alat gantung di dinding boleh dilewati pipa tegak di dekatnya. */
const SLIM = new Set(['KRAN', 'KRAN_WC', 'SHOWER', 'WATER_HEATER']);
const stuffOf = (site: RabSiteModel) =>
  (site.furniture || []).filter((f) => !SLIM.has(f.kind)).map((f): [number, number, number, number, number] => {
    const b = furnBox(f);
    return [f.floor ?? 1, r3(f.x - b.w / 2), r3(f.y - b.h / 2), r3(f.x + b.w / 2), r3(f.y + b.h / 2)];
  });

const waterFurn = (site: RabSiteModel) => (site.furniture || []).filter((f) => WATER.has(f.kind));
/** Semua masukan jaringan pipa; kosong = proyek ini tidak punya pipa otomatis. */
export function netKey(site: RabSiteModel): string {
  const furn = waterFurn(site);
  const pts = site.plumbing?.points || [];
  if (!pipeAutoOn(site) || !site.rooms.length || !(furn.some((f) => f.kind !== 'TOWER_AIR') || pts.length)) return '';
  return JSON.stringify([structKey(site), furn, stuffOf(site), pts, site.pipe_edits, site.universal?.fix_z, site.universal?.valve_z, site.universal?.pipe_inch, site.universal?.pipe_slope]);
}

/** Jaringan pipa otomatis satu proyek (dihitung ulang hanya bila denah, alat, atau titik pemipaan berubah). */
export function pipeNetOf(site: RabSiteModel): PipeNet {
  const hit = cache.get(site);
  if (hit) return hit;
  const key = netKey(site);
  const net = key ? (recent.get(key) ?? recent.put(key, build(site, waterFurn(site), site.plumbing?.points || []))) : EMPTY;
  cache.set(site, net);
  return net;
}
/** Jaringannya sudah ada, jadi `pipeNetOf` langsung menjawab. */
export function netReady(site: RabSiteModel): boolean {
  if (cache.has(site)) return true;
  const key = netKey(site);
  const net = key ? recent.get(key) : EMPTY;
  if (net) cache.set(site, net);
  return !!net;
}
/** Simpan jaringan yang dihitung di Web Worker (rabPipeWork.ts). */
export function seedNet(site: RabSiteModel, key: string, net: PipeNet) {
  cache.set(site, key ? recent.put(key, net) : EMPTY);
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
    if (r?.area) return coverZ(site, (q) => (h.pos.get(q.id) ? roomPolyOf(q, h.pos.get(q.id)!) : null), h.base, f, x, y) ?? baseOf(f);
    return r ? baseOf(f) + (Number(r.peil) || 0) : f === low ? Math.min(baseOf(f), groundAt(site, x, y)) : baseOf(f);
  };
  const boxes = points.filter((q) => q.kind === 'SEPTIC' || q.kind === 'RESAPAN' || q.kind === 'KONTROL').map((q) => {
    const b = sanBox(q);
    return [q.x, q.y, Math.min(b.w, b.l) / 2 - 0.03] as [number, number, number];
  });
  for (const q of points) if (q.kind === 'GROUND_TANK') boxes.push(...tankBoxes(q));
  const faces = new Map<string, P3>();
  const spots = new Map<string, ValveSpot>();
  const B = new Builder(h, boxes, site.pipe_edits?.moves || [], faces, (x, y) => (roomAt(low, x, y) ? null : groundAt(site, x, y)), stuffOf(site), pipeSlope(site) / 100);
  const local = (o: { x: number; y: number; rot?: number }) => {
    const a = ((Number(o.rot) || 0) * Math.PI) / 180;
    return (u: number, v: number): Pt => [r3(o.x + u * Math.cos(a) - v * Math.sin(a)), r3(o.y + u * Math.sin(a) + v * Math.cos(a))];
  };
  const P = (p: Pt, z: number): P3 => [p[0], p[1], r3(z)];

  const units = [...new Set([...points.map((q) => q.unit_k ?? 0), ...furn.map((f) => roomAt(f.floor ?? 1, f.x, f.y)?.unit_k ?? 0)])];
  const tops = h.floors.filter((f) => f !== h.roof);
  /** Jarak dari as dinding sampai bebas dari balok/sloof di bawah/atasnya, dan sisi bawah sloof terendah. */
  const beam = structureOf(site);
  const beside = Math.max(h.k, beam.beam_w / 2, beam.sloof_w / 2, (Number(beam.ring_w) || 0) / 2) + 0.012;
  const sloofLow = Math.min(baseOf(low), ...h.solids.filter((o) => o.kind === 'SLOOF').map((o) => o.z0));
  const wallAt = (room: string, side: number, off: number) => wallPoint(site, h, room, side, off);
  const faceOf = (w: Pick<ValveSpot, 'room' | 'side' | 'off'>, out: boolean): P3 => {
    const n = wallAt(w.room, w.side, w.off)!.n;
    return out ? [-n[0], -n[1], 0] : [n[0], n[1], 0];
  };
  for (const un of units) {
    const F = furn.filter((f) => (roomAt(f.floor ?? 1, f.x, f.y)?.unit_k ?? 0) === un);
    const Q = points.filter((q) => (q.unit_k ?? 0) === un);
    const towers = F.filter((f) => f.kind === 'TOWER_AIR');
    const taps = F.filter((f) => f.kind !== 'TOWER_AIR');
    const wells = Q.filter((q) => q.kind === 'SUMUR_BOR' || q.kind === 'METERAN_AIR');
    const tanks = Q.filter((q) => q.kind === 'GROUND_TANK');
    const pulls = Q.filter((q) => q.kind === 'POMPA_TARIK');
    const after = (q: RabPlumbPoint) => q.kind === 'POMPA_DORONG' && q.floor !== low && towers.some((t) => (t.floor ?? 1) === q.floor);
    const push = Q.filter((q) => q.kind === 'POMPA_DORONG' && !after(q));
    const boost = Q.filter(after);

    // ---- Air bersih ----
    const cleanMax = maxInch([INCH.SUPPLY, INCH.MAIN, INCH.BRANCH]);
    const rC = wallOd(cleanMax) / 2;
    const zU = Math.min(baseOf(low), ...[...wells, ...tanks, ...pulls, ...push].map((q) => zAt(q.floor, q.x, q.y) + (inPit(q) ? pointElev(q) + 0.25 : 0)));
    // Mendatar di bawah lantai (di atas pelat) dekat dinding; di tanah: di bawah sloof.
    const cleanLevels: Level[] = [
      { kind: 'UNDER' as const, f: low, z: r3(Math.min(zU - 0.2, sloofLow - rC - 0.02)) },
      ...h.floors.map((f) => ({ kind: 'FLOOR' as const, f, z: r3(baseOf(f) + rC + 0.004) })),
      ...tops.map((f) => ({ kind: 'TOP' as const, f, z: r3((h.top.get(f) ?? 3) - rC - 0.02) })),
    ].sort((p, q) => p.z - q.z);
    const cleanLanes = [r3(beside + rC), r3(beside + 3 * rC + 0.02)];
    const portOf = (q: RabPlumbPoint, side: 'in' | 'out'): Port => {
      const W = local(q);
      const { w, l } = sanBox(q);
      const z0 = zAt(q.floor, q.x, q.y) + pointElev(q);
      if (q.kind === 'GROUND_TANK') return { id: `${q.id}:${side}`, f: low, lvl: { kind: 'UNDER', f: low }, inch: INCH.SUPPLY, opts: tankPorts(q, tankTop(site, q), INCH.SUPPLY, side).map((o) => ({ p: o.p, leg: (z: number) => [P(o.inner, z), P(o.inner, o.z)] })) };
      const lvl = q.floor === low ? { kind: 'UNDER' as const, f: low } : { kind: 'FLOOR' as const, f: q.floor };
      const [p, via]: [Pt, P3[]] =
        q.kind === 'METERAN_AIR'
          ? [W(w / 2 + 0.05, 0), [P(W(w / 2 + 0.05, 0), z0 + 0.13)]]
          : q.kind === 'SUMUR_BOR'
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
      return { id: `${t.id}:${side}`, f, lvl: { kind: 'FLOOR', f }, inch: INCH.SUPPLY, key: `${side === 'in' ? 'masuk' : 'keluar'}:${t.id}`, tower: { side, t: valveEdit(site, `${side === 'in' ? 'masuk' : 'keluar'}:${t.id}`)?.t }, opts: [opt] };
    };
    const supply: NetOpt = { kind: 'BERSIH', net: 'BERSIH', lanes: cleanLanes, inWall: true, levels: cleanLevels, max: cleanMax, sizeOf: () => INCH.SUPPLY, flow: null, ...(isSlim(INCH.SUPPLY) ? { slim: wallOd(INCH.SUPPLY) / 2 } : {}) };
    // Ground tank: Pompa Tarik mengisi tandon bila ada Pompa Dorong sesudahnya; bila tidak, Pompa Tarik mengangkat air dari tandon.
    const lifts = push.length ? push : pulls;
    const stages = (tanks.length ? [wells, push.length ? pulls : [], tanks, lifts] : [wells, pulls, push]).filter((s) => s.length);
    if (tanks.length && !wells.length) issues.push('Sumur Bor atau Meteran PDAM belum ada, jadi ground tank belum punya pipa pengisi.');
    if (tanks.length && !lifts.length) issues.push('Pompa sesudah ground tank belum ada, jadi airnya belum bisa naik ke tower air atau kran.');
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
    /** Pipa tegak di dalam dinding bebas dari kolom, balok gantung, dan tangga? */
    const free = (p: Pt, z0: number, z1: number) => !pipeHit(h.solids, [p[0], p[1], z0], [p[0], p[1], z1], rC);
    const byRoom = new Map<string, { ports: Port[]; taps: Pt[]; f: number }>();
    const common: Port[] = [];
    for (const f of taps) {
      const fl = f.floor ?? 1;
      const z0 = zAt(fl, f.x, f.y);
      const du = f.kind === 'WC' ? -0.14 : f.kind === 'WATER_HEATER' ? -0.05 : f.kind === 'KRAN_WC' ? -furnSize(f).w / 2 + 0.02 : 0;
      const z = z0 + (f.kind === 'WC' ? 0.2 : f.kind === 'WASTAFEL' || f.kind === 'SINK_DAPUR' ? 0.55 : f.kind === 'WATER_HEATER' ? fixtureZ(f, site) - 0.1 : fixtureZ(f, site));
      const { wall } = back(f, -h.k, du);
      const heater = f.kind === 'WATER_HEATER';
      const key = `heater:${f.id}`;
      const own = heater ? valveEdit(site, key) : undefined;
      const ownAt = own?.off != null && own.room && own.side != null ? wallAt(own.room, own.side, own.off) : null;
      // Pipa tegak digeser menyamping di dalam dinding bila tepat di kolom.
      const side = [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.4, -0.4].find((d) => free(back(f, -h.k, du + d).p, baseOf(fl) + 0.03, z)) ?? 0;
      const { p, wall: face } = ownAt ? { p: ownAt.p, wall: ownAt.face } : back(f, -h.k, du + side);
      const vz = Math.min(z - 0.12, z0 + valveZ(site, own));
      const leg = () => [P(p, z), ...(side || ownAt ? [P(face, z)] : []), P(wall, z)];
      const upF = h.top.get(fl) ?? z;
      const port: Port = {
        id: f.id,
        f: fl,
        lvl: { kind: 'FLOOR', f: fl },
        inch: INCH.BRANCH,
        ...(heater ? { key } : {}),
        // Bila pipanya datang dari lantai atas: langsung turun ke alatnya.
        opts: [{ p, leg, ...(heater ? { valve: { n: 0, z: vz } } : {}) }, ...(!heater && tops.includes(fl) && !inGap(h, fl, p, 0.03) && free(p, z, upF - 0.03) ? [{ p, lvl: { kind: 'TOP' as const, f: fl }, leg }] : [])],
      };
      if (heater) {
        const w = nearWall(site, h, fl, p, roomAt(fl, f.x, f.y)?.id);
        if (w) spots.set(key, { ...w, z: r3(vz - z0), ...(own?.out ? { out: true } : {}) });
        if (w) faces.set(key, faceOf(w, !!own?.out));
      }
      const room = roomAt(fl, f.x, f.y)?.id;
      if (!room) {
        common.push(port);
        continue;
      }
      const g = byRoom.get(room) || { ports: [], taps: [], f: fl };
      g.ports.push(port);
      // Ruangan tanpa kran/shower tidak punya ball valve sendiri.
      if (f.kind === 'KRAN' || f.kind === 'SHOWER' || f.kind === 'KRAN_WC') g.taps.push(p);
      byRoom.set(room, g);
    }
    const valved: { out: Port; ports: Port[] }[] = [];
    for (const [room, g] of byRoom) {
      const key = `ruangan:${room}`;
      const spot = g.taps.length ? roomValveSpot(site, h, room, g.ports.map((p) => p.opts[0].p), g.taps, furn, free) : null;
      if (!spot) {
        common.push(...g.ports);
        continue;
      }
      const [q0, q1] = [wallAt(spot.room, spot.side, spot.off - 0.06)!, wallAt(spot.room, spot.side, spot.off + 0.06)!];
      const z = r3(baseOf(g.f) + (Number(site.rooms.find((r) => r.id === spot.room)?.peil) || 0) + spot.z);
      spots.set(key, spot);
      faces.set(key, faceOf(spot, !!spot.out));
      const lvl = { kind: 'FLOOR' as const, f: g.f };
      const base = { f: g.f, lvl, n: g.ports.length, inch: INCH.MAIN };
      const up = h.top.get(g.f) ?? z;
      // Dari bawah lantai: naik ke ball valve lalu turun lagi. Dari lantai atas: turun langsung lewat ball valve.
      common.push({
        id: key,
        key,
        ...base,
        opts: [
          { p: q0.p, leg: () => [P(q0.p, z), P(q1.p, z)], valve: { n: 1 } },
          ...(tops.includes(g.f) && !inGap(h, g.f, q1.p, 0.03) && free(q1.p, z, up - 0.03) ? [{ p: q1.p, lvl: { kind: 'TOP' as const, f: g.f }, leg: () => [P(q1.p, z + 0.1), P(q1.p, z)], valve: { n: 1 } }] : []),
        ],
      });
      valved.push({ ports: g.ports, out: { id: `${key}:keluar`, ...base, opts: [{ p: q1.p, leg: () => [P(q1.p, z)] }] } });
    }
    if (taps.length) {
      if (!roots.length) issues.push('Tower air atau Sumur Bor belum ada, jadi pipa air bersih belum tersambung.');
      else {
        const opt: NetOpt = { ...supply, sizeOf: (l) => (loadsN(l) > 1 ? INCH.MAIN : INCH.BRANCH), slim: isSlim(INCH.MAIN) && isSlim(INCH.BRANCH) ? wallOd(maxInch([INCH.MAIN, INCH.BRANCH])) / 2 : undefined };
        const lost = B.connect(roots, common, opt);
        for (const v of valved) lost.push(...B.connect([v.out], v.ports, opt));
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
    /** Titik pembuangan: bak bergril (pipa masuk di bawah tanah) atau ujung pipa. */
    const outPort = (q: RabPlumbPoint): Port => {
      const W = local(q);
      const { l } = sanBox(q);
      const inch = pointInch(q);
      if (outletLook(q) === 1) return { id: q.id, f: low, lvl: under, inch, opts: [{ p: W(0, -l / 2), leg: (z: number) => [P(W(0, 0.12 - l / 2), z)] }] };
      const p = W(0, -0.14);
      if (q.floor === low && q.kind === 'BUANG_GOT') return { id: q.id, f: low, lvl: under, inch, opts: [{ p, leg: (z: number) => [P(W(0, 0), z)] }] };
      // Ujung pipa di atas lantai: pipanya turun dari bawah pelat lantai itu, tidak lewat tanah.
      const z = zAt(q.floor, q.x, q.y) + SPOUT_Z;
      const f = tops.includes(q.floor) ? q.floor : tops[tops.length - 1] ?? low;
      // Turun di luar dinding, atau turun di dalam lalu keluar menembus dinding setinggi ujung pipanya.
      const zi = r3(Math.max(z, baseOf(q.floor) + SPOUT_Z));
      const back = [-0.14, -0.3, -0.4, -0.5, -0.6, -0.7].map((v) => W(0, v)).filter((b, i) => !i || !pipeHit(h.solids, P(b, zi), P(p, zi), wallOd(inch) / 2));
      return { id: q.id, f: q.floor, lvl: { kind: 'TOP', f }, inch, opts: back.map((b, i) => ({ p: b, leg: () => [...(i ? [P(b, zi), P(p, zi)] : []), ...(!i || zi - z > 0.01 ? [P(p, z)] : []), P(W(0, 0), z)] })) };
    };
    // Pipa WC, floor drain & roof drain mendatar di atas plafon (`up` = as pipa dari plafon), di bawah pelat.
    // Di luar rumah pipanya tertutup tanah minimal 5 cm.
    const soilLow = Math.min(baseOf(low), ...Q.map((q) => groundAt(site, q.x, q.y)));
    const wasteLevels = (zu: number, up: number, r: number): Level[] => [{ ...under, z: r3(Math.min(zu, sloofLow - r - 0.02, soilLow - r - 0.05)) }, ...tops.map((f) => ({ kind: 'TOP' as const, f, z: r3(Math.min((h.ceil.get(f) ?? 3) + up, (h.under.get(f) ?? Infinity) - 0.07)) }))].sort((a, b) => a.z - b.z);
    /** Alat buang di lantai f: turun ke bawah pelatnya (atau ke tanah di lantai terbawah). */
    const drain = (id: string, f: number, p: Pt, z: number, inch: string, extra: P3[] = []): Port => {
      const lvl = f === low ? under : { kind: 'TOP' as const, f: h.floors[h.floors.indexOf(f) - 1] ?? low };
      return { id, f, lvl, inch, opts: [{ p, leg: () => [P(p, z), ...extra] }] };
    };
    const septic = sink('SEPTIC');
    const soak = sink('RESAPAN');
    const wcs = taps.filter((f) => f.kind === 'WC');
    const wasteLanes = (r: number, off: number) => {
      const d = r3(Math.max(h.k + off, beside + r));
      return [d, r3(d + 2 * r + 0.03)];
    };
    const rW = wallOd(INCH.WC) / 2;
    const wcOpt: NetOpt = { flow: 'IN', kind: 'KOTOR', net: 'KOTOR', lanes: wasteLanes(rW, 0.08), max: INCH.WC, levels: wasteLevels(zOut(septic) - 0.42, 0.08, rW), sizeOf: () => INCH.WC };
    const soak0 = B.mark();
    if (septic.length && soak.length) B.connect(septic.map((q) => boxPort(q, INCH.WC)), soak.map((q) => boxPort(q, INCH.WC)), { ...wcOpt, flow: 'OUT' });
    const soak1 = B.mark();
    if (wcs.length) {
      if (!septic.length) issues.push('Septictank belum ada, jadi pipa WC belum tersambung.');
      else B.connect(septic.map((q) => boxPort(q, INCH.WC)), wcs.map((f) => drain(f.id, f.floor ?? 1, local(f)(0, -furnSize(f).l / 2 + 0.24), zAt(f.floor ?? 1, f.x, f.y), INCH.WC)), wcOpt);
    }
    B.settle(soak0, soak1, new Set(septic.map((q) => q.id)));
    // Pipa angin septictank: dari rongga udara di atas muka air ke ujungnya. Bila ujungnya di luar rumah pipanya dangkal; bila tidak, lewat bawah sloof.
    for (const v of sink('PIPA_ANGIN')) {
      const tank = ventTank(points, v);
      if (!tank) {
        issues.push('Septictank belum ada, jadi pipa angin belum tersambung.');
        continue;
      }
      const inch = pointInch(v);
      const r = wallOd(inch) / 2;
      const zTank = zAt(tank.floor, tank.x, tank.y);
      const air = r3(zTank - SAN_LID - r - 0.05);
      const clear = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].every((t) => [0, 1].every((e) => {
        // Jalur L di kedua urutan bebas dari ruangan berdinding.
        const at = (s: number): Pt => (e ? (s < 0.5 ? [tank.x + (v.x - tank.x) * 2 * s, tank.y] : [v.x, tank.y + (v.y - tank.y) * (2 * s - 1)]) : s < 0.5 ? [tank.x, tank.y + (v.y - tank.y) * 2 * s] : [tank.x + (v.x - tank.x) * (2 * s - 1), v.y]);
        const p = at(t);
        const room = roomAt(low, p[0], p[1]);
        return !room || !!room.area;
      }));
      const deep = r3(Math.min(air, sloofLow - r - 0.02, soilLow - r - 0.05));
      const levels = wasteLevels(0, 0.14, r).map((l) => (l.kind === 'UNDER' ? { ...l, z: clear ? Math.min(air, r3(soilLow - r - 0.05)) : deep } : l)).sort((a, b) => a.z - b.z);
      const { w, l } = sanBox(tank);
      const W = local(tank);
      const from: Port = {
        id: tank.id,
        f: low,
        lvl: under,
        inch,
        opts: ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([a, b]) => {
          const out = W(a * (w / 2 + 0.12) + (a ? 0 : w * 0.3), b * (l / 2 + 0.12) + (b ? 0 : l * 0.3));
          const inn = W(a * (w / 2 - 0.05) + (a ? 0 : w * 0.3), b * (l / 2 - 0.05) + (b ? 0 : l * 0.3));
          return { p: out, leg: (z: number) => [...(Math.abs(z - air) > 0.01 ? [P(out, air)] : []), P(inn, air)] };
        }),
      };
      const lost = B.connect([from], [drain(v.id, v.floor, [v.x, v.y], zAt(v.floor, v.x, v.y) + pointElev(v), inch)], { flow: null, kind: 'KOTOR', net: 'ANGIN', lanes: wasteLanes(r, 0.05), max: inch, levels, sizeOf: () => inch });
      if (lost.length) issues.push('Ujung pipa angin tidak terjangkau pipa. Geser letaknya.');
    }
    const boxesC = sink('KONTROL');
    const outs = sink('BUANG_HUJAN');
    const gots = sink('BUANG_GOT');
    const grey: Port[] = [
      ...sink('FLOOR_DRAIN').map((q) => drain(q.id, q.floor, [q.x, q.y], zAt(q.floor, q.x, q.y), INCH.FLOOR_DRAIN)),
      ...taps.filter((f) => f.kind === 'WASTAFEL' || f.kind === 'SINK_DAPUR').map((f) => {
        const z = zAt(f.floor ?? 1, f.x, f.y) + 0.4;
        // Di lantai terbawah pipanya turun di depan pondasi, bukan di dalamnya.
        const off = (f.floor ?? 1) === low ? [0.07, 0.14, 0.2, 0.26, 0.32, 0.38].find((d) => { const { p } = back(f, d, 0.1); return !inFooting(h, P(p, sloofLow - 0.35), P(p, z), wallOd(INCH.WASTAFEL) / 2); }) ?? 0.07 : 0.07;
        const { p, wall } = back(f, off, 0.1);
        return drain(f.id, f.floor ?? 1, p, z, INCH.WASTAFEL, [P(wall, z)]);
      }),
    ];
    const rains = sink('ROOF_DRAIN');
    const rain = rains.map((q) => drain(q.id, q.floor, [q.x, q.y], zAt(q.floor, q.x, q.y) - DRAIN_STUB, pointInch(q)));

    // Air hujan: jaringan sendiri, semua roof drain bergabung lalu menuju pembuangan air hujan.
    if (rain.length) {
      const big = maxInch([...rain.map((x) => x.inch), ...outs.map(pointInch)]);
      const rR = wallOd(big) / 2;
      const rainOpt: NetOpt = {
        flow: 'IN',
        kind: 'HUJAN',
        net: 'HUJAN',
        drops: new Map(rains.filter((q) => q.floor !== low).map((q) => [q.id, { deck: zAt(q.floor, q.x, q.y), ...(q.drop != null ? { want: q.drop } : {}) }])),
        lanes: wasteLanes(rR, 0.07),
        max: big,
        // Di bawah dak teratas tidak ada pipa WC, jadi pipa hujan bisa lewat di bawah baloknya.
        levels: wasteLevels(zOut(outs) - 0.3, 0.21, rR).map((l) => (l.kind === 'TOP' && (h.floors[h.floors.indexOf(l.f) + 1] ?? h.roof) === h.roof ? { ...l, z: r3(Math.min(l.z, Math.max((h.ceil.get(l.f) ?? 3) + rR + 0.01, (h.top.get(l.f) ?? 3) - rR - 0.012))) } : l)),
        sizeOf: (l) => (l.length > 1 ? big : l[0]?.inch ?? big),
      };
      const to = outs.length ? outs.map(outPort) : boxesC.map((q) => boxPort(q, big));
      if (!outs.length) issues.push(`Pembuangan Air Hujan belum ada, jadi roof drain ${to.length ? 'sementara masuk ke bak kontrol' : 'belum tersambung'}.`);
      const lost = to.length ? B.connect(to, rain, rainOpt) : [];
      if (lost.length) issues.push(`${lost.length} roof drain tidak terjangkau pipa air hujan.`);
      const top = Math.min(...rains.map((q) => zAt(q.floor, q.x, q.y)));
      if (outs.some((q) => outletLook(q) === 2 && zAt(q.floor, q.x, q.y) + SPOUT_Z > top - 0.1)) issues.push('Pembuangan Air Hujan lebih tinggi dari roof drain, airnya tidak bisa mengalir. Pindahkan ke lantai di bawahnya.');
    }

    // Floor drain, wastafel & sink: ke got / selokan, terpisah dari WC dan air hujan.
    const greyMax = maxInch([INCH.FLOOR_DRAIN, ...grey.map((x) => x.inch)]);
    const rG = wallOd(greyMax) / 2;
    const ends = gots.length ? gots : outs.filter((q) => outletLook(q) === 1);
    const greyOpt: NetOpt = {
      flow: 'IN',
      kind: 'KOTOR',
      net: 'BUANGAN',
      lanes: wasteLanes(rG, 0.07),
      max: greyMax,
      levels: wasteLevels(Math.min(zOut([...boxesC, ...ends]) - 0.3, sloofLow - rG - 0.02) - 0.1, 0.21, rG),
      sizeOf: (l) => (l.length > 1 ? maxInch([INCH.FLOOR_DRAIN, ...l.map((x) => x.inch)]) : l[0]?.inch ?? INCH.FLOOR_DRAIN),
    };
    const box0 = B.mark();
    if (boxesC.length && ends.length && (grey.length || gots.length)) B.connect(ends.map(outPort), boxesC.map((q) => boxPort(q, greyOpt.sizeOf(grey))), { ...greyOpt, sizeOf: (l) => maxInch(l.map((x) => x.inch)) }); // keluar bak tidak lebih kecil dari yang masuk
    const box1 = B.mark();
    if (grey.length) {
      const to = boxesC.length ? boxesC.map((q) => boxPort(q, INCH.FLOOR_DRAIN)) : ends.length ? ends.map(outPort) : soak.map((q) => boxPort(q, INCH.FLOOR_DRAIN));
      if (!gots.length) issues.push(`Pembuangan Got / Selokan belum ada, jadi pipa floor drain ${boxesC.length && !ends.length ? 'baru sampai bak kontrol' : ends.length ? 'sementara menuju pembuangan air hujan' : to.length ? 'sementara menuju resapan' : 'belum tersambung'}.`);
      if (to.length) {
        const lost = B.connect(to, grey, greyOpt);
        if (lost.length) issues.push(`${lost.length} floor drain / wastafel tidak terjangkau pipa buang.`);
      }
    }
    B.settle(box0, box1, new Set(boxesC.map((q) => q.id)));
  }
  const lost = new Set((site.pipe_edits?.moves || []).filter((m) => m.add && !B.added.has(m.id)).map((m) => m.id));
  if (lost.size) issues.push(`${lost.size} pipa tambahan tidak lagi menempel di pipa otomatis. Gambar ulang pipanya.`);
  const outsZ = new Map<string, number>();
  for (const q of points) {
    if (q.kind !== 'BUANG_HUJAN' && q.kind !== 'BUANG_GOT') continue;
    const e = local(q)(0, outletLook(q) === 1 ? 0.12 - sanBox(q).l / 2 : 0);
    for (const s of B.segs) for (const p of [s.a, s.b]) if (Math.hypot(p[0] - e[0], p[1] - e[1]) < 0.02) outsZ.set(q.id, p[2]);
  }
  const names = new Map(site.rooms.map((r) => [r.id, r.name]));
  const whyOf = (key: string) => (key.startsWith('ruangan:') ? names.get(key.slice(8)) || 'ruangan' : key.startsWith('heater:') ? 'Water heater' : key.startsWith('masuk:') ? 'Masuk tower air' : 'Keluar tower air');
  const fits = B.fits.map((x) => (x.key ? { ...x, why: whyOf(x.key), ...(spots.has(x.key) ? { spot: spots.get(x.key)! } : {}) } : x));
  // Struktur tidak boleh ditembus: sebutkan bila sama sekali tidak ada jalan lain.
  const notes: string[] = [];
  const NAME = { KOLOM: 'kolom', BALOK: 'balok', SLOOF: 'sloof', TANGGA: 'tangga', CAKAR: 'cakar ayam', BUKAAN: 'pintu/jendela' };
  const bad = new Map<number, Set<string>>();
  let clash = 0;
  const flat = (x: NetSeg) => Math.hypot(x.a[0] - x.b[0], x.a[1] - x.b[1]) > 0.02;
  const asked = [...new Map([...B.drains].filter(([, d]) => d.set).map(([id, d]) => [d.group, { ...d, floor: h.floors[h.floors.indexOf(points.find((q) => q.id === id)?.floor ?? low) - 1] ?? low }])).values()];
  for (const d of asked) if (d.hits) notes.push(`${floorName(site, d.floor)}: pipa roof drain menembus ${d.hits} balok atau struktur lain karena panjang pipa turunnya Anda atur sendiri. Siapkan lubang pipa (sparing) sebelum cor, atau kembalikan ke otomatis.`);
  for (const x of B.segs) {
    const o = pipeHit(h.solids, x.a, x.b, wallOd(x.inch) / 2 - 0.004);
    if (o) clash++;
    // Roof drain yang panjang pipa turunnya dipilih user punya catatan sendiri.
    if (o && x.kind === 'HUJAN' && flat(x) && asked.some((d) => d.hits && Math.abs(d.floor - x.floor) < 1)) continue;
    if (o) bad.set(x.floor, (bad.get(x.floor) || new Set()).add(NAME[o.kind]));
  }
  for (const [f, k] of bad) {
    const up = B.segs.filter((x) => x.kind !== 'BERSIH' && x.floor === f && !x.under && Math.hypot(x.a[0] - x.b[0], x.a[1] - x.b[1]) > 0.02 && x.a[2] > (h.ceil.get(f) ?? 0)).map((x) => x.a[2] - (h.ceil.get(f) ?? 0) + wallOd(x.inch) / 2);
    notes.push(`${floorName(site, f)}: masih ada pipa yang menembus ${[...k].join(' & ')} karena tidak ada jalan lain. Geser sisi pipanya di denah${k.has('balok') && up.length ? `, atau beri Ceiling Clearance minimal ${Math.ceil(Math.max(...up) * 100)} cm supaya lewat di bawah balok` : ''}.`);
  }
  if (B.segs.some((x) => x.under && len3(sub(x.b, x.a)) > 0.2 && inFooting(h, x.a, x.b, wallOd(x.inch) / 2))) notes.push('Ada pipa yang berada di dalam pondasi karena tidak ada jalan lain. Geser alat atau sisi pipanya menjauhi dinding.');
  return { rise: B.rise.length, knots: B.knots, stuck: B.stuck, lost, paths: pathsOf(site, B.legs, h.pos), cuts: B.cuts, runs: B.runs, segs: B.segs, fits, issues, notes, clash, outs: outsZ, drains: B.drains };
}

/** Rangkai jalur per alat: air bersih dari sumber terakhir (pompa / tower) sampai kran, melewati ball valve ruangannya; air buangan dari alat sampai pembuangannya. */
function pathsOf(site: RabSiteModel, legs: Leg[], pos: House['pos']): NetPath[] {
  const nm = (id: string) => {
    if (id.startsWith('add:')) return 'Ujung pipa tambahan';
    const k = id.replace(/:(in|out)$/, '');
    const f = site.furniture?.find((x) => x.id === k);
    if (f) return furnitureName(site, f, pos);
    const q = site.plumbing?.points.find((x) => x.id === k);
    if (!q) return 'Pipa';
    const twin = site.plumbing!.points.filter((x) => x.kind === q.kind);
    return `${POINT_LABEL[q.kind]}${twin.length > 1 ? ` ${twin.indexOf(q) + 1}` : ''}`;
  };
  const byLoad = new Map(legs.map((l) => [l.load, l]));
  return legs
    .filter((l) => !l.load.startsWith('ruangan:'))
    .map((l) => {
      let { pts, root } = l;
      const runs = new Set(l.runs);
      while (root.endsWith(':keluar')) {
        const up = byLoad.get(root.slice(0, -7));
        if (!up) break;
        pts = [...up.pts, ...pts];
        up.runs.forEach((r) => runs.add(r));
        root = up.root;
      }
      // Udara mengalir dari septictank ke ujung pipa anginnya.
      const out = l.kind === 'BERSIH' || site.plumbing?.points.some((q) => q.id === l.load && (q.kind === 'PIPA_ANGIN' || q.kind === 'RESAPAN'));
      const flow = out ? pts : pts.slice().reverse();
      const [a, b] = out ? [root, l.load] : [l.load, root];
      return { id: `${a}>${b}`, kind: l.kind, from: nm(a), to: nm(b), pts: flow, runs, len: r3(flow.reduce((s, p, i) => s + (i ? len3(sub(p, flow[i - 1])) : 0), 0)) };
    });
}

/** Elevasi ball valve bawaan (m dari lantai). */
export const VALVE_Z = 1;
export const valveZ = (site: RabSiteModel, v?: RabPipeValve) => {
  const uni = site.universal?.valve_z;
  return uni != null && uni > 0 && !v?.z_free ? uni : v?.z != null && v.z > 0 ? v.z : VALVE_Z;
};

/** Titik di as & muka dalam dinding: sisi ruangan + jarak dari titik awalnya. `n` = arah ke dalam ruangan. */
export function wallPoint(site: RabSiteModel, h: Pick<House, 'pos' | 'k'>, room: string, side: number, off: number): { p: Pt; face: Pt; n: Pt; u: Pt; len: number } | null {
  const r = site.rooms.find((x) => x.id === room);
  const rc = r && h.pos.get(r.id);
  const f = rc && sideFrame(roomPolyOf(r, rc), side);
  if (!f) return null;
  const t = Math.max(0, Math.min(f.len, off));
  const p: Pt = [r3(f.A[0] + f.d[0] * t), r3(f.A[1] + f.d[1] * t)];
  return { p, face: [r3(p[0] + f.n[0] * h.k), r3(p[1] + f.n[1] * h.k)], n: f.n, u: f.d, len: f.len };
}

/** Titik ini berada di dalam tebal dinding lantai f (bukan di bukaan)? `m` = kelonggaran dari muka dinding. */
export const inWallAt = (h: House, f: number, x: number, y: number, m = 0.01): boolean =>
  !!h.st.get(f)?.faces.some((q) => {
    const t = (x - q.A[0]) * q.u[0] + (y - q.A[1]) * q.u[1];
    return t > -0.01 && t < q.len + 0.01 && Math.abs((x - q.A[0]) * q.n[0] + (y - q.A[1]) * q.n[1]) < h.k - m && !q.gaps.some(([a, b]) => t > a && t < b);
  });

/** Titik di as dinding ini berada di pintu, jendela, atau bukaan? */
export const inGap = (h: House, f: number, p: Pt, margin: number): boolean =>
  !!h.st.get(f)?.faces.some((x) => {
    const t = (p[0] - x.A[0]) * x.u[0] + (p[1] - x.A[1]) * x.u[1];
    return Math.abs((p[0] - x.A[0]) * x.n[0] + (p[1] - x.A[1]) * x.n[1]) < 0.05 && x.gaps.some(([a, b]) => t > a - margin && t < b + margin);
  });

/** Sisi ruangan terdekat dari titik di dalam dinding. */
function nearWall(site: RabSiteModel, h: House, floor: number, p: Pt, prefer?: string): { room: string; side: number; off: number } | null {
  let best: { d: number; w: { room: string; side: number; off: number } } | null = null;
  for (const r of site.rooms) {
    const rc = floorKey(r) === floor ? h.pos.get(r.id) : undefined;
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    r.sides.forEach((_, i) => {
      const f = sideFrame(poly, i);
      if (!f) return;
      const [t, d] = [(p[0] - f.A[0]) * f.d[0] + (p[1] - f.A[1]) * f.d[1], Math.abs((p[0] - f.A[0]) * f.n[0] + (p[1] - f.A[1]) * f.n[1])];
      if (t < -0.01 || t > f.len + 0.01 || d > 0.1) return;
      const s = d + (r.id === prefer ? 0 : 1);
      if (!best || s < best.d - 0.002) best = { d: s, w: { room: r.id, side: i, off: r3(t) } };
    });
  }
  return (best as { w: { room: string; side: number; off: number } } | null)?.w ?? null;
}

/** Letak ball valve ruangan: pilihan user, atau tepat di samping salah satu kran / shower-nya (pipa di dalam dinding hanya boleh segaris tegak dengan kran/shower). */
function roomValveSpot(site: RabSiteModel, h: House, room: string, pts: Pt[], taps: Pt[], furn: RabFurniture[], free: (p: Pt, z0: number, z1: number) => boolean): ValveSpot | null {
  const own = valveEdit(site, `ruangan:${room}`);
  const z = valveZ(site, own);
  const extra = { z, ...(own?.out ? { out: true } : {}) };
  if (own?.side != null && own.off != null && wallPoint(site, h, own.room ?? room, own.side, own.off)) return { room: own.room ?? room, side: own.side, off: own.off, ...extra };
  const r = site.rooms.find((x) => x.id === room);
  if (!r) return null;
  const f = floorKey(r);
  const z0 = (h.base.get(f) ?? 0) + 0.03;
  let best: { s: number; w: ValveSpot } | null = null;
  r.sides.forEach((k, i) => {
    const L = k === 'TERBUKA' ? 0 : wallPoint(site, h, room, i, 0)?.len ?? 0;
    for (let off = 0.2; off <= L - 0.2 + 1e-6; off += 0.1) {
      const q = wallPoint(site, h, room, i, off)!;
      if (inGap(h, f, q.p, 0.12)) continue;
      // Tidak di balik alat lain yang menempel di dinding itu.
      const near = Math.min(...pts.map((p) => Math.hypot(p[0] - q.p[0], p[1] - q.p[1])));
      if (near < 0.16 || furn.some((x) => (x.floor ?? 1) === f && Math.hypot(x.x - q.face[0], x.y - q.face[1]) < Math.max(furnSize(x).w, furnSize(x).l) / 2 + 0.05)) continue;
      const side = [-0.06, 0.06].map((d) => wallPoint(site, h, room, i, off + d)!.p);
      if (!side.every((p) => free(p, z0, z0 + z))) continue;
      const s = pts.reduce((a, p) => a + Math.hypot(p[0] - q.p[0], p[1] - q.p[1]), 0) / pts.length + 4 * Math.min(...taps.map((p) => Math.hypot(p[0] - q.p[0], p[1] - q.p[1])));
      if (!best || s < best.s - 1e-6) best = { s, w: { room, side: i, off: r3(off), ...extra } };
    }
  });
  return (best as { w: ValveSpot } | null)?.w ?? null;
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

export const netColor = (k: NetKind, inch?: string) => (inch ? pipeShade(k, inch) : PIPE_COLOR[k]);
export const FIT_LABEL: Record<NetFit['type'], string> = { KNEE: 'Knee 90°', TEE: 'T (tee)', VALVE: 'Ball valve' };

/** Kemiringan ruas pipa (%), satu angka di belakang koma. */
export const pct = (s: Pick<NetSeg, 'a' | 'b'>) => {
  const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
  return (L > 0.01 ? Math.round((Math.abs(s.b[2] - s.a[2]) / L) * 1000) / 10 : 0).toLocaleString('id-ID');
};
/** Gambar jaringan otomatis di denah satu lantai; pipa tertanam bertanda `g` (tab Ground). `hid` = lewati pipa yang tidak terlihat (tertanam atau dibungkus), tanpa tulisan ukuran. */
export function netPrims(site: RabSiteModel, floor: number, only?: NetKind | null, hid: ((s: NetSeg) => boolean) | null = null): Prim[] {
  const net = pipeNetOf(site);
  const out: Prim[] = [];
  const seen = new Set<string>();
  for (const s of net.segs) {
    if (s.floor !== floor || (only && s.kind !== only) || hid?.(s)) continue;
    const c = pipeShade(s.kind, s.inch);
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
    if (flat > 0.9 && !hid) {
      const v = Math.abs(s.b[1] - s.a[1]) > Math.abs(s.b[0] - s.a[0]);
      const fall = s.kind === 'BERSIH' ? 0 : s.a[2] - s.b[2];
      out.push({ k: 'T', layer: 'PIPA', x: r3((s.a[0] + s.b[0]) / 2 + (v ? 0.1 : 0)), y: r3((s.a[1] + s.b[1]) / 2 - (v ? 0 : 0.06)), h: 0.09, text: `${INCH_LABEL[s.inch] ?? s.inch}${Math.abs(fall) > 0.004 ? ` · ${pct(s)}%` : ''}`, ...g });
      if (Math.abs(fall) > 0.004) {
        // Mata panah searah aliran, di sepertiga hilir ruasnya.
        const [p, q] = fall > 0 ? [s.a, s.b] : [s.b, s.a];
        const [ux, uy] = [(q[0] - p[0]) / flat, (q[1] - p[1]) / flat];
        const tip: Pt = [p[0] + ux * flat * 0.72, p[1] + uy * flat * 0.72];
        for (const w of [1, -1]) out.push({ k: 'L', layer: 'PIPA', x1: r3(tip[0]), y1: r3(tip[1]), x2: r3(tip[0] - ux * 0.13 - uy * 0.075 * w), y2: r3(tip[1] - uy * 0.13 + ux * 0.075 * w), c, w: 2, ...g });
      }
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
