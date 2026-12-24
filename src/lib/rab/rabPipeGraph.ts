/**
 * Pemipaan otomatis: memotong pohon pipa lalu menyambungnya lagi.
 * Dipakai saat user menghapus satu sisi pipa (ujung-ujung yang tersisa disambung jalur terpendek yang baru) dan saat sisi yang
 * digeser menabrak struktur (bagian yang menabrak dibuang, lalu disambung dengan knee mengitarinya).
 */
import { inFooting, pipeHit, PipeRouter, type Ban, type House, type Level, type Obstacle, type RouterOpt, type Taken } from './rabPipeRoute';
import type { MoveTree, V3 } from './rabPipeShift';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const EPS = 0.004;
const axisOf = (p: V3, q: V3): 0 | 1 | 2 | null => {
  const d = ([0, 1, 2] as const).filter((k) => Math.abs(p[k] - q[k]) >= EPS);
  return d.length === 1 ? d[0] : null;
};

/** Bagian ruas menuju titik `edge` yang dibuang, `lo`–`hi` di sumbunya. */
export interface Piece {
  edge: number;
  lo: number;
  hi: number;
}
export interface GraphIn {
  T: MoveTree;
  /** Titik ujung pipa (alat). */
  loads: Set<number>;
  /** Ujung pipa tambahan user: bila ujungnya ikut terbuang, pipanya memendek. */
  soft: Set<number>;
  /** Ruas (indeks anak) yang memuat ball valve. */
  valves: number[];
}
export interface GraphOut {
  T: MoveTree;
  /** Titik lama → titik baru; −1 = titiknya hilang. */
  map: number[];
  /** Ujung pipa tambahan yang berpindah: titik lama → titik baru (−1 = pipanya hilang). */
  ends: Map<number, number>;
}
export interface GraphNet {
  h: House;
  levels: Level[];
  /** Jari-jari pipa terbesar jaringan ini. */
  r: number;
  lanes: number[];
  inWall: boolean;
  slim: boolean;
  /** Arah air: IN = menuju akar (pembuangan), OUT = menjauhi akar, null = bertekanan (bebas naik-turun). */
  flow: 'IN' | 'OUT' | null;
  taken: Taken[];
  boxes: [number, number, number][];
  laid: [V3, V3][];
  stuff?: RouterOpt['stuff'];
}

interface Edge {
  a: number;
  b: number;
  /** Titik anak lama bila ruas ini memuat ball valve. */
  valve?: number;
}

/** Buang `pieces`, lalu sambung lagi semua ujung yang terputus ke jaringan dengan pipa baru terpendek. null = tidak ada jalan. */
export function cutAndJoin(I: GraphIn, pieces: Piece[], N: GraphNet, o: { plain: boolean; hard: boolean; bans: Ban[]; clip?: number; /** Sambungkan potongan yang sama lagi (mengitari struktur), bukan mencari jaringan terdekat. */ bridge?: boolean }): GraphOut | null {
  const { T } = I;
  const n0 = T.v.length;
  const v: V3[] = T.v.map((p) => [...p] as V3);
  const valve = new Set(I.valves);
  const byEdge = new Map<number, Piece[]>();
  for (const p of pieces) byEdge.set(p.edge, [...(byEdge.get(p.edge) || []), p]);
  const E = new Set<Edge>();
  const adj: Set<Edge>[] = v.map(() => new Set());
  const link = (a: number, b: number, vl?: number) => {
    const e: Edge = { a, b, ...(vl != null ? { valve: vl } : {}) };
    E.add(e);
    adj[a].add(e);
    adj[b].add(e);
    return e;
  };
  const drop = (e: Edge) => {
    E.delete(e);
    adj[e.a].delete(e);
    adj[e.b].delete(e);
  };
  const node = (p: V3) => {
    v.push(p);
    adj.push(new Set());
    return v.length - 1;
  };
  const far = (e: Edge, i: number) => (e.a === i ? e.b : e.a);
  /** Bagian yang dibuang: titik di kedua ujungnya. */
  const gone: [number, number][] = [];

  T.parent.forEach((p, i) => {
    if (p < 0) return;
    const cut = byEdge.get(i);
    const ax = axisOf(v[p], v[i]);
    if (!cut || ax == null || valve.has(i)) return void link(p, i, valve.has(i) ? i : undefined);
    const dir = v[i][ax] > v[p][ax] ? 1 : -1;
    // Urut dari induk ke anak; potongan yang hampir menyentuh ujung ruas diperluas sampai ujungnya.
    let from = p;
    const at = (c: number): number => (Math.abs(c - v[p][ax]) < 0.021 ? p : Math.abs(c - v[i][ax]) < 0.021 ? i : node(v[p].map((x, k) => (k === ax ? r3(c) : x)) as V3));
    for (const c of cut.slice().sort((x, y) => (x.lo - y.lo) * dir)) {
      const [s, e] = dir > 0 ? [c.lo, c.hi] : [c.hi, c.lo];
      const a = at(s);
      if (a !== from) link(from, a);
      from = at(e);
      gone.push([a, from]);
    }
    if (from !== i) link(from, i);
  });

  const roots = T.parent.flatMap((p, i) => (p < 0 ? [i] : []));
  /** Sambungan tetap di sumbernya (lubang bak / tandon): tidak boleh dicabangi. */
  const mouth = new Set<number>(roots);
  T.parent.forEach((p, i) => p >= 0 && mouth.has(p) && T.fixed.has(i) && mouth.add(i));
  /** Sesudah ball valve: menyambung di sini berarti melewati katupnya. */
  const after = new Set<number>();
  T.parent.forEach((p, i) => (valve.has(i) || after.has(p)) && after.add(i));
  const keep = (i: number) => i < n0 && (T.parent[i] < 0 || I.loads.has(i) || T.fixed.has(i) || valve.has(i));

  const comp = (s: number): Set<number> => {
    const out = new Set([s]);
    for (const i of out) for (const e of adj[i]) out.add(far(e, i));
    return out;
  };
  const main = new Set<number>();
  for (const r of roots) for (const i of comp(r)) main.add(i);
  const ends = new Map<number, number>();
  const dead = new Set<number>();
  // Ujung pipa tambahan yang ikut terbuang: pipanya berakhir di ujung yang tersisa.
  for (const l of I.soft) {
    if (main.has(l) || adj[l].size) continue;
    let p = T.parent[l];
    const last = [...adj.keys()].filter((i) => i >= n0 && main.has(i) && adj[i].size === 1 && axisOf(v[i], v[l]) != null && axisOf(v[i], T.v[p]) === axisOf(v[i], v[l]));
    if (last.length) p = last[0];
    while (p >= 0 && !main.has(p)) p = T.parent[p];
    dead.add(l);
    ends.set(l, p >= 0 && adj[p].size === 1 && !(p < n0 && I.loads.has(p)) ? p : -1);
  }
  const moved = new Set([...ends.values()].filter((i) => i >= 0));

  /** Ruas yang boleh disambung, dengan titik-titiknya. */
  const spots = (C: Set<number>, R: PipeRouter, top: number | null): Map<number, { e?: Edge; i?: number }> => {
    const out = new Map<number, { e?: Edge; i?: number }>();
    // Air buangan hanya mengalir turun: sambungan baru tidak boleh membuat pipa yang tersisa mengalir naik.
    const [bad, badN] = [new Set<Edge>(), new Set<number>()];
    if (top != null && N.flow === 'IN') {
      const go = (i: number, from: Edge | null, live: boolean, shut: boolean) => {
        const next = [...adj[i]].filter((e) => e !== from);
        const busy = live || next.length > 1 || (i < n0 && I.loads.has(i));
        for (const e of next) {
          const j = far(e, i);
          const no = shut || (busy && v[j][2] > v[i][2] + EPS);
          if (no) {
            bad.add(e);
            badN.add(j);
          }
          go(j, e, busy, no);
        }
      };
      go(top, null, false, false);
    }
    const free = (i: number) => i >= n0 || (!mouth.has(i) && !after.has(i) && !T.fixed.has(i));
    const put = (i: number) => {
      for (const id of R.on(v[i], v[i])) out.set(id, { i });
    };
    const E1 = new Set<Edge>();
    for (const i of C) for (const e of adj[i]) E1.add(e);
    for (const e of E1) {
      if (e.valve != null || bad.has(e) || [e.a, e.b].some((i) => i < n0 && (mouth.has(i) || after.has(i)))) continue;
      const ax = axisOf(v[e.a], v[e.b]);
      if (ax == null) continue;
      for (const id of R.on(v[e.a], v[e.b])) {
        const p = R.at(id);
        // Ujung ruas ditangani sebagai titiknya sendiri.
        if (![e.a, e.b].some((i) => Math.abs(p[ax] - v[i][ax]) < EPS) && !out.has(id)) out.set(id, { e });
      }
    }
    for (const i of C) if (free(i) && !badN.has(i)) put(i);
    if (!out.size) for (const i of top != null ? [top] : [...C].filter((x) => !(x < n0 && T.parent[x] < 0) || C.size === 1)) put(i);
    return out;
  };
  /** Titik di letak ini, dipecah dari ruasnya bila perlu. */
  const take = (s: { e?: Edge; i?: number }, p: V3): number => {
    if (s.i != null) return s.i;
    const e = s.e!;
    const ax = axisOf(v[e.a], v[e.b])!;
    const i = node(v[e.a].map((x, k) => (k === ax ? p[k] : x)) as V3);
    drop(e);
    link(e.a, i);
    link(i, e.b);
    return i;
  };

  const router = (): PipeRouter => {
    const cutBox = pieces.map((p) => [T.v[p.edge], T.v[T.parent[p.edge]]].map((q, k) => q.map((x, a) => (a === axisOf(T.v[p.edge], T.v[T.parent[p.edge]]) ? (k ? p.lo : p.hi) : x))));
    const lim = (k: number, s: 1 | -1) => (s > 0 ? Math.max : Math.min)(...cutBox.flat().map((q) => q[k])) + s * (o.clip ?? 0);
    const live = v.flatMap((p, i) => (dead.has(i) ? [] : [p]));
    const inZ = (z: number) => o.clip == null || (z > lim(2, -1) && z < lim(2, 1));
    const own = [...new Set(live.map((p) => r3(p[2])))].filter(inZ).sort((a, b) => a - b);
    const side: number[] = [];
    if (o.plain)
      for (const b of [...N.h.solids, ...N.h.holes])
        if (o.clip == null || (b.box[2] > lim(0, -1) && b.box[0] < lim(0, 1) && b.box[3] > lim(1, -1) && b.box[1] < lim(1, 1))) side.push(r3(b.z0 - N.r - 0.012), r3(b.z1 + N.r + 0.012));
    if (o.plain) for (const f of N.h.footings) side.push(r3(Math.max(...f.top.map((q) => q[2])) + N.r + 0.012));
    const low = N.h.base.get(N.h.lowest) ?? 0;
    const floorAt = (z: number) => N.h.floors.reduce((f, g) => (z >= (N.h.base.get(g) ?? 0) - 0.02 ? g : f), N.h.floors[0]);
    const levels: Level[] = own.map((z) => {
      const k = N.levels.find((l) => Math.abs(l.z - z) < EPS);
      return k ? { ...k, z } : { kind: z < low - 0.02 ? 'UNDER' : 'FREE', f: floorAt(z), z };
    });
    const put = (l: Level) => inZ(l.z) && !levels.some((x) => Math.abs(x.z - l.z) < EPS) && levels.push(l);
    N.levels.forEach(put);
    for (const z of new Set(side)) put({ kind: z < low - 0.02 ? 'UNDER' : 'FREE', f: floorAt(z), z });
    levels.sort((a, b) => a.z - b.z);
    return new PipeRouter(
      N.h,
      levels,
      {
        lanes: N.lanes,
        inWall: N.inWall,
        r: N.r,
        ...(N.stuff ? { stuff: N.stuff } : {}),
        redo: { hard: o.hard, plain: o.plain, slim: N.slim, upOnly: N.flow === 'IN', bans: o.bans, xs: live.map((p) => p[0]), ys: live.map((p) => p[1]), ...(o.clip != null ? { clip: [lim(0, -1), lim(1, -1), lim(0, 1), lim(1, 1)] as [number, number, number, number] } : {}) },
      },
      [],
      N.taken,
      N.boxes,
      N.laid,
    );
  };
  const flat = (e: Edge) => axisOf(v[e.a], v[e.b]) == null;
  if (o.bridge) {
    // Tiap daerah yang terbuang: ujung-ujung yang tersisa di sekelilingnya disambung lagi satu per satu, mulai dari yang paling dekat ke akar.
    const up = v.map((_, i) => i);
    const find = (i: number): number => (up[i] === i ? i : (up[i] = find(up[i])));
    for (const [a, b] of gone) up[find(a)] = find(b);
    for (const e of E) if (flat(e)) up[find(e.a)] = find(e.b);
    const spot = (i: number) => {
      const out = new Set([i]);
      for (const x of out) for (const e of adj[x]) if (flat(e)) out.add(far(e, x));
      return [...out];
    };
    const zones = new Map<number, number[]>();
    for (const i of gone.flat()) {
      if (dead.has(i)) continue;
      const g = spot(i);
      const rep = g.find((x) => [...adj[x]].some((e) => !flat(e))) ?? g.find(keep);
      if (rep == null) {
        g.forEach((x) => dead.add(x));
        continue;
      }
      const l = zones.get(find(i)) || [];
      if (!l.some((x) => g.includes(x))) zones.set(find(i), [...l, rep]);
    }
    for (const ends of zones.values()) {
      if (ends.length < 2) continue;
      const R = router();
      const id = (i: number) => R.on(v[i], v[i])[0];
      const got = new Map<number, number>([[id(ends[0]), ends[0]]]);
      const want = new Map(ends.slice(1).map((i) => [id(i), i]));
      if ([...got.keys(), ...want.keys()].some((x) => x == null)) return null;
      while (want.size) {
        const path = R.route(got.keys(), new Set(want.keys()));
        if (!path) return null;
        let cur = got.get(path[0])!;
        const end = path[path.length - 1];
        for (const q of path.slice(1)) {
          const k = q === end ? want.get(q)! : node(R.at(q));
          link(cur, k);
          got.set(q, k);
          cur = k;
        }
        want.delete(end);
      }
    }
    for (const r of roots) for (const i of comp(r)) main.add(i);
  }
  for (let guard = 0; guard < 60; guard++) {
    const left: { C: Set<number>; top: number }[] = [];
    const seen = new Set(main);
    for (let i = 0; i < v.length; i++) {
      if (seen.has(i) || dead.has(i)) continue;
      const C = comp(i);
      C.forEach((x) => seen.add(x));
      if ([...C].some((x) => x < n0 && (I.loads.has(x) || valve.has(x)))) left.push({ C, top: i });
      else C.forEach((x) => dead.add(x));
    }
    if (!left.length) break;
    const R = router();
    const from = spots(main, R, null);
    const to = new Map<number, { s: { e?: Edge; i?: number }; C: Set<number> }>();
    for (const x of left) for (const [id, s] of spots(x.C, R, x.top)) if (!from.has(id)) to.set(id, { s, C: x.C });
    if (!from.size || !to.size) return null;
    const path = R.route(from.keys(), new Set(to.keys()));
    if (!path) return null;
    const first = path[0];
    const last = path[path.length - 1];
    let cur = take(from.get(first)!, R.at(first));
    const goal = to.get(last)!;
    const end = take(goal.s, R.at(last));
    for (const id of path.slice(1, -1)) {
      const k = node(R.at(id));
      link(cur, k);
      cur = k;
    }
    link(cur, end);
    for (const i of comp(roots[0] ?? 0)) main.add(i);
    for (const r of roots) for (const i of comp(r)) main.add(i);
    for (const i of comp(end)) main.add(i);
  }

  // Pipa yang balik arah di atas pipa lain dilipat jadi satu.
  for (let again = true, n = 0; again && n < 200; n++) {
    again = false;
    for (const i of main) {
      const list = [...adj[i]].filter((e) => e.valve == null && !flat(e));
      const dir = (e: Edge) => {
        const ax = axisOf(v[i], v[far(e, i)])!;
        return ax * 2 + (v[far(e, i)][ax] > v[i][ax] ? 1 : 0);
      };
      const len = (e: Edge) => Math.hypot(...v[e.a].map((x, k) => x - v[e.b][k]));
      const pair = list.flatMap((e, x) => list.slice(x + 1).filter((f) => dir(e) === dir(f)).map((f) => [e, f]))[0];
      if (!pair) continue;
      const [s, l] = len(pair[0]) <= len(pair[1]) ? pair : [pair[1], pair[0]];
      const [p, q] = [far(s, i), far(l, i)];
      drop(l);
      link(p, q);
      again = true;
      break;
    }
  }

  // Ujung buntu yang tidak menuju alat dibuang.
  for (const i of [...main]) {
    let c = i;
    while (adj[c].size === 1 && !keep(c) && !moved.has(c)) {
      const e = [...adj[c]][0];
      const j = far(e, c);
      drop(e);
      dead.add(c);
      c = j;
    }
  }

  const O: MoveTree = { v: [], parent: [], fixed: new Set(), mv: new Map(), cut: new Map() };
  const map = new Array<number>(n0).fill(-1);
  const put = new Map<number, number>();
  const go = (i: number, up: number, from: Edge | null) => {
    if (put.has(i)) return;
    const k = O.v.push(v[i]) - 1;
    O.parent.push(up);
    put.set(i, k);
    if (i < n0) {
      map[i] = k;
      if (T.fixed.has(i)) O.fixed.add(k);
      if (T.mv.has(i)) O.mv.set(k, T.mv.get(i)!);
      if (T.cut.has(i) && adj[i].size === 2) O.cut.set(k, T.cut.get(i)!);
    }
    for (const e of adj[i]) if (e !== from) go(far(e, i), k, e);
  };
  for (const r of roots) go(r, -1, null);
  for (const [l, p] of ends) ends.set(l, p >= 0 ? put.get(p) ?? -1 : -1);
  return { T: O, map, ends };
}

/** Bagian ruas yang menembus struktur, bukaan, atau pondasi (di `ax`-nya), sudah termasuk ruang untuk knee. */
export function hitSpans(h: House, a: V3, b: V3, r: number): { lo: number; hi: number; kind: Obstacle['kind'] | 'PONDASI' }[] {
  const ax = axisOf(a, b);
  if (ax == null) return [];
  const [x0, x1] = [Math.min(a[0], b[0]) - r, Math.max(a[0], b[0]) + r];
  const [y0, y1] = [Math.min(a[1], b[1]) - r, Math.max(a[1], b[1]) + r];
  const near = [...h.solids, ...h.holes].filter((o) => o.box[0] < x1 && o.box[2] > x0 && o.box[1] < y1 && o.box[3] > y0);
  const deep = Math.min(a[2], b[2]) < (h.base.get(h.lowest) ?? 0);
  if (!near.length && !deep) return [];
  const [s0, s1] = [Math.min(a[ax], b[ax]), Math.max(a[ax], b[ax])];
  const n = Math.max(1, Math.ceil((s1 - s0) / 0.015));
  const pad = ax === 2 ? r + 0.012 : 0.012;
  const out: { lo: number; hi: number; kind: Obstacle['kind'] | 'PONDASI' }[] = [];
  const at = (t: number): V3 => a.map((x, k) => (k === ax ? s0 + (s1 - s0) * t : x)) as V3;
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i / n), at((i + 1) / n)];
    const o = pipeHit(near, p, q, r)?.kind ?? (deep && inFooting(h, p, q, r) ? ('PONDASI' as const) : null);
    if (!o) continue;
    const [lo, hi] = [Math.max(s0, p[ax] - pad), Math.min(s1, q[ax] + pad)];
    const last = out[out.length - 1];
    if (last && lo < last.hi + 0.06) last.hi = hi;
    else out.push({ lo, hi, kind: o });
  }
  return out;
}

/** Ruas-ruas baru yang menabrak struktur dibuang dan disambung lagi dengan knee mengitari strukturnya. null = tidak ada yang menabrak. */
export function avoid(I: GraphIn, old: MoveTree, N: GraphNet, bans: Ban[]): (GraphOut & { ok: true }) | { ok: false } | null {
  const { T } = I;
  const key = (p: V3, q: V3) => [p, q].map((x) => x.map((y) => Math.round(y * 500)).join()).sort().join('|');
  const was = new Set(old.parent.flatMap((p, i) => (p < 0 ? [] : [key(old.v[p], old.v[i])])));
  const pieces: Piece[] = [];
  let len = 0;
  T.parent.forEach((p, i) => {
    if (p < 0 || I.valves.includes(i) || was.has(key(T.v[p], T.v[i]))) return;
    for (const s of hitSpans(N.h, T.v[p], T.v[i], N.r)) {
      pieces.push({ edge: i, lo: s.lo, hi: s.hi });
      len += s.hi - s.lo;
    }
  });
  if (!pieces.length || len < 0.005) return null;
  for (const o of [{ plain: true, clip: 1.2, bridge: true }, { plain: true, clip: 4, bridge: true }, { plain: true, clip: 4 }, { plain: false }]) {
    const r = cutAndJoin(I, pieces, N, { ...o, hard: true, bans });
    if (r) return { ...r, ok: true };
  }
  return { ok: false };
}

/** Hapus bagian sisi pipa ini lalu sambung lagi lewat jalan lain; bila tidak ada, sistem membuatnya lagi di tempat semula. */
export function removeSpan(I: GraphIn, edges: number[], ax: 0 | 1 | 2, from: number, to: number, N: GraphNet, bans: Ban[]): GraphOut | null {
  const pieces = edges.flatMap((i) => {
    const [a, b] = [I.T.v[i][ax], I.T.v[I.T.parent[i]][ax]];
    const [lo, hi] = [Math.max(from, Math.min(a, b)), Math.min(to, Math.max(a, b))];
    return hi - lo > 0.004 ? [{ edge: i, lo, hi }] : [];
  });
  if (!pieces.length) return null;
  return cutAndJoin(I, pieces, N, { plain: false, hard: true, bans }) ?? cutAndJoin(I, pieces, N, { plain: false, hard: false, bans });
}
