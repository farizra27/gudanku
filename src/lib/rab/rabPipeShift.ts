/**
 * Pemipaan otomatis: ubahan user — sisi pipa yang digeser (RabPipeMove) & letak ball valve (RabPipeValve).
 * Pohon pipa tiap jaringan digeser sesudah jalurnya ditemukan; pipa di ujung sisi yang digeser menyambung lagi secara siku.
 */
import type { RabPipeMove, RabPipeValve, RabSiteModel } from '@/types/rab';

export type V3 = [number, number, number];
const EPS = 0.004;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const near = (a: number, b: number, e = EPS) => Math.abs(a - b) < e;

/** Sisi pipa: rangkaian ruas segaris (mendatar atau tegak) yang bisa digeser. */
export interface PipeRun {
  /** Unik dalam satu jaringan pipa. */
  id: string;
  net: string;
  ax: 0 | 1 | 2;
  a: V3;
  b: V3;
  /** Ubahan yang sudah berlaku. */
  mv?: string;
  /** Sambungan tetap ke alat / sumbernya: bisa diklik, tidak bisa digeser. */
  lock?: true;
  /** Sumber / pembuangan di akar pohon pipanya. */
  src?: string;
  /** Pipa tambahan user (RabPipeMove.id). */
  add?: string;
  /** Letak kedua ujungnya sesudah dimiringkan (pipa kotor, buangan & air hujan). */
  see?: [V3, V3];
}
/** Sudut pipa yang ditambahkan user. */
export interface PipeCut {
  id: string;
  net: string;
  ax: 0 | 1 | 2;
  at: V3;
  /** Rentang geser di sepanjang sisinya. */
  lo: number;
  hi: number;
  /** Letaknya sesudah dimiringkan. */
  see?: V3;
}

/** Kunci pilihan yang tetap sama sesudah sisinya digeser. */
export const runKey = (r: PipeRun) => (r.mv ? `M|${r.mv}` : `R|${r.id}`);

export interface MoveTree {
  v: V3[];
  parent: number[];
  /** Titik yang tidak ikut bergeser (alat, sumber, ball valve). */
  fixed: Set<number>;
  /** Ubahan yang menggeser titik ini. */
  mv: Map<number, string>;
  /** Sudut tambahan user: sisi pipa terputus di titik ini. */
  cut: Map<number, string>;
}

/** Sumbu ruas p→q; null = ruas nol atau miring. */
function axisOf(p: V3, q: V3): 0 | 1 | 2 | null {
  const d = [0, 1, 2].filter((k) => !near(p[k], q[k]));
  return d.length === 1 ? (d[0] as 0 | 1 | 2) : null;
}

interface Run {
  ax: 0 | 1 | 2;
  /** Ruas (indeks anak) & titik yang ikut bergeser. */
  edges: number[];
  verts: Set<number>;
  a: V3;
  b: V3;
}

/** Semua sisi lurus di pohon pipa. */
export function runsOf(T: MoveTree): Run[] {
  const n = T.v.length;
  const root = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  // Titik bertumpuk dianggap satu.
  const spot = Array.from({ length: n }, (_, i) => i);
  T.parent.forEach((p, i) => {
    if (p >= 0 && [0, 1, 2].every((k) => near(T.v[p][k], T.v[i][k]))) spot[i] = spot[p];
  });
  const by = new Map<string, number>();
  const cuts = new Set([...T.cut.keys()].map((i) => spot[i]));
  const axes = T.parent.map((p, i) => (p < 0 ? null : axisOf(T.v[p], T.v[i])));
  axes.forEach((ax, i) => {
    if (ax == null) return;
    for (const s of [spot[i], spot[T.parent[i]]]) {
      if (cuts.has(s)) continue;
      const k = `${s}|${ax}`;
      const o = by.get(k);
      if (o == null) by.set(k, i);
      else root[find(i)] = find(o);
    }
  });
  const out = new Map<number, Run>();
  axes.forEach((ax, i) => {
    if (ax == null) return;
    const r = out.get(find(i)) || { ax, edges: [], verts: new Set<number>(), a: [...T.v[i]] as V3, b: [...T.v[i]] as V3 };
    r.edges.push(i);
    for (const j of [i, T.parent[i]]) {
      r.verts.add(j);
      if (T.v[j][ax] < r.a[ax]) r.a = [...T.v[j]] as V3;
      if (T.v[j][ax] > r.b[ax]) r.b = [...T.v[j]] as V3;
    }
    out.set(find(i), r);
  });
  // Titik yang bertumpuk dengan ujung sisi ikut bergeser.
  for (const r of out.values()) {
    const spots = new Set([...r.verts].map((j) => spot[j]));
    spot.forEach((s, j) => spots.has(s) && r.verts.add(j));
  }
  return [...out.values()];
}

/** Geser satu sisi sejauh `d` (tegak lurus sisi itu) → pohon baru + letak tiap titik lama di pohon baru. */
export function shiftRun(T: MoveTree, run: Run, d: V3, id: string): { T: MoveTree; map: number[] } {
  const move = (i: number) => run.verts.has(i) && !T.fixed.has(i);
  const pos = (i: number): V3 => (move(i) ? (T.v[i].map((x, k) => r3(x + d[k])) as V3) : T.v[i]);
  const mine = new Set(run.edges);
  const kids: number[][] = T.v.map(() => []);
  T.parent.forEach((p, i) => p >= 0 && kids[p].push(i));
  const O: MoveTree = { v: [], parent: [], fixed: new Set(), mv: new Map(), cut: new Map() };
  const map: number[] = [];
  const add = (p: V3, parent: number, tag?: string) => {
    O.v.push(p);
    O.parent.push(parent);
    if (tag) O.mv.set(O.v.length - 1, tag);
    return O.v.length - 1;
  };
  /** Sambungan serong (geser dua arah sekaligus) dibuat siku. `end` = hanya beloknya. */
  const corner = (q: V3, par: number, tag?: string, end = false): number => {
    // Belok satu sumbu per langkah.
    for (;;) {
      const p = O.v[par];
      const ks = ([0, 1, 2] as const).filter((k) => !near(p[k], q[k]));
      if (ks.length < 2) break;
      par = add(p.map((x, k) => (k === ks[0] ? q[k] : x)) as V3, par, tag);
    }
    return end ? par : add(q, par, tag);
  };
  const go = (i: number, up: number) => {
    const old = T.parent[i];
    let par = up;
    if (old >= 0 && move(old) !== move(i)) {
      const [m, w] = move(i) ? [i, old] : [old, i];
      const out: V3[] = [];
      if (mine.has(i)) out.push(T.v[w].map((x, k) => r3(x + d[k])) as V3);
      else {
        // Ruas yang searah geseran cukup memanjang/memendek; selain itu ditambah belokan di letak lama.
        const ax = axisOf(T.v[m], T.v[w]);
        const q = T.v[m].map((x, k) => r3(x + (k === ax ? d[k] : 0))) as V3;
        if (q.some((x, k) => !near(x, pos(m)[k]))) out.push(q);
      }
      // `out` urut dari titik yang bergeser ke tetangganya; pohon berjalan dari induk ke anak.
      const seq = mine.has(i) ? out : move(old) ? out : out.slice().reverse();
      const tag = mine.has(i) ? id : undefined;
      for (const q of seq) par = corner(q, par, tag);
      par = corner(pos(i), par, tag, true);
    }
    map[i] = add(pos(i), par, move(i) ? id : T.mv.get(i));
    if (T.fixed.has(i)) O.fixed.add(map[i]);
    if (T.cut.has(i)) O.cut.set(map[i], T.cut.get(i)!);
    for (const c of kids[i]) go(c, map[i]);
  };
  T.parent.forEach((p, i) => p < 0 && go(i, -1));
  return { T: O, map };
}

/** Tambah satu titik di sisi `run` pada letak `at` (di sumbunya); null = tidak bisa (di belokan, pertigaan, atau ball valve). `own` = ubahan yang tandanya dilepas dari sisi ini. */
export function cutRun(T: MoveTree, run: Run, at: number, id: string, skip: Set<number>, own: Set<string>): { T: MoveTree; map: number[] } | null {
  const edge = run.edges.find((i) => {
    const [a, b] = [T.v[i][run.ax], T.v[T.parent[i]][run.ax]];
    return !skip.has(i) && at > Math.min(a, b) + 0.02 && at < Math.max(a, b) - 0.02;
  });
  if (edge == null) return null;
  const kids: number[][] = T.v.map(() => []);
  T.parent.forEach((p, i) => p >= 0 && kids[p].push(i));
  const O: MoveTree = { v: [], parent: [], fixed: new Set(), mv: new Map(), cut: new Map() };
  const map: number[] = [];
  const go = (i: number, up: number) => {
    if (i === edge) {
      O.v.push(T.v[i].map((x, k) => (k === run.ax ? r3(at) : x)) as V3);
      O.parent.push(up);
      up = O.v.length - 1;
      O.cut.set(up, id);
    }
    O.v.push(T.v[i]);
    O.parent.push(up);
    const n = O.v.length - 1;
    map[i] = n;
    const tag = T.mv.get(i);
    if (tag && !(run.verts.has(i) && own.has(tag))) O.mv.set(n, tag);
    if (T.fixed.has(i)) O.fixed.add(n);
    if (T.cut.has(i)) O.cut.set(n, T.cut.get(i)!);
    for (const c of kids[i]) go(c, n);
  };
  T.parent.forEach((p, i) => p < 0 && go(i, -1));
  return { T: O, map };
}

/** Titik terdekat dari `p` di pohon pipa: ruas & letaknya. Sambungan alat (`skip`) & sumbernya tidak bisa dicabangi. */
function spotOn(T: MoveTree, p: V3, tol: number, skip: Set<number>): { i: number; q: V3; d: number } | null {
  let best: { i: number; q: V3; d: number } | null = null;
  T.parent.forEach((par, i) => {
    if (par < 0 || skip.has(i) || (T.fixed.has(i) && T.fixed.has(par))) return;
    const ax = axisOf(T.v[par], T.v[i]);
    if (ax == null) return;
    const [lo, hi] = [Math.min(T.v[par][ax], T.v[i][ax]), Math.max(T.v[par][ax], T.v[i][ax])];
    const q = T.v[i].map((x, k) => (k === ax ? r3(Math.max(lo, Math.min(hi, p[ax]))) : x)) as V3;
    const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    if (d < tol && (!best || d < best.d - 1e-6)) best = { i, q, d };
  });
  return best;
}
/** Sambungkan pipa tambahan user. `base` = pohon yang baru dipecah di titik sambungnya; null = tidak ada pipa di dekat awalnya. */
export function graft(T: MoveTree, start: V3, pts: V3[], tol: number, skip: Set<number>): { base: MoveTree; T: MoveTree; map: number[]; at: number; end: number } | null {
  const s = spotOn(T, start, tol, skip);
  if (!s) return null;
  const par = T.parent[s.i];
  const at = (i: number) => Math.hypot(...T.v[i].map((x, k) => x - s.q[k])) < 0.02;
  // Tepat di ujung ruas: titik itu yang dipakai.
  const own = at(s.i) ? s.i : at(par) && T.parent[par] >= 0 ? par : -1;
  const kids: number[][] = T.v.map(() => []);
  T.parent.forEach((p, i) => p >= 0 && kids[p].push(i));
  const O: MoveTree = { v: [], parent: [], fixed: new Set(), mv: new Map(), cut: new Map() };
  const map: number[] = [];
  let hub = -1;
  const go = (i: number, up: number) => {
    if (own < 0 && i === s.i) {
      O.v.push(s.q);
      O.parent.push(up);
      up = hub = O.v.length - 1;
      if (T.mv.has(i) && T.mv.get(i) === T.mv.get(par)) O.mv.set(hub, T.mv.get(i)!);
    }
    const n = O.v.push(T.v[i]) - 1;
    O.parent.push(up);
    map[i] = n;
    if (T.mv.has(i)) O.mv.set(n, T.mv.get(i)!);
    if (T.fixed.has(i)) O.fixed.add(n);
    if (T.cut.has(i)) O.cut.set(n, T.cut.get(i)!);
    for (const c of kids[i]) go(c, n);
  };
  T.parent.forEach((p, i) => p < 0 && go(i, -1));
  if (own >= 0) hub = map[own];
  const base: MoveTree = { v: [...O.v], parent: [...O.parent], fixed: new Set(O.fixed), mv: new Map(O.mv), cut: new Map(O.cut) };
  let end = hub;
  // Awal yang sedikit bergeser dari pipanya disambung siku.
  for (const q of [start, ...pts])
    for (const k of [2, 0, 1] as const) {
      if (near(O.v[end][k], q[k])) continue;
      O.parent.push(end);
      end = O.v.push(O.v[end].map((x, j) => (j === k ? r3(q[k]) : x)) as V3) - 1;
    }
  return end === hub ? null : { base, T: O, map, at: hub, end };
}

/** Sisi yang dimaksud ubahan ini: jaringan, arah & garis yang sama, dan bagiannya bertumpukan paling panjang. */
export function matchRun(runs: Run[], net: string, m: RabPipeMove): Run | null {
  if (m.net !== net) return null;
  let best: { r: Run; o: number } | null = null;
  for (const r of runs) {
    if (r.ax !== m.ax || [0, 1, 2].some((k) => k !== r.ax && !near(r.a[k], m.at[k], 0.03))) continue;
    const o = Math.min(r.b[r.ax], m.to) - Math.max(r.a[r.ax], m.from);
    const need = Math.min(m.to - m.from, r.b[r.ax] - r.a[r.ax]) * 0.5;
    if (o >= need - 1e-6 && (!best || o > best.o)) best = { r, o };
  }
  return best?.r ?? null;
}

const clean = (site: RabSiteModel, e: NonNullable<RabSiteModel['pipe_edits']>): RabSiteModel => {
  const next = { ...(e.moves?.length ? { moves: e.moves } : {}), ...(e.valves?.length ? { valves: e.valves } : {}) };
  return { ...site, pipe_edits: Object.keys(next).length ? next : undefined };
};

/** Sisi yang ubahannya masih yang terakhir: geseran berikutnya digabung ke situ. Bila sudah ada ubahan lain sesudahnya, urutannya dijaga. */
export const lastMove = (site: RabSiteModel, run: Pick<PipeRun, 'mv'>): RabPipeMove | undefined => {
  const m = run.mv ? site.pipe_edits?.moves?.at(-1) : undefined;
  return m && m.id === run.mv && !m.cut && !m.del && !m.add ? m : undefined;
};
/** Simpan geseran satu sisi pipa (m, tegak lurus sisinya). */
export function movePipe(site: RabSiteModel, run: PipeRun, d: V3, newId: string): RabSiteModel {
  const list = site.pipe_edits?.moves || [];
  const cur = lastMove(site, run);
  if (cur) {
    const dx = r3(cur.dx + d[0]);
    const dy = r3(cur.dy + d[1]);
    const dz = r3((cur.dz ?? 0) + d[2]);
    const back = near(dx, 0, 0.006) && near(dy, 0, 0.006) && near(dz, 0, 0.006);
    return clean(site, { ...site.pipe_edits, moves: back ? list.filter((m) => m !== cur) : list.map((m) => (m === cur ? { ...m, dx, dy, dz: dz || undefined } : m)) });
  }
  if (Math.hypot(...d) < 0.004) return site;
  return clean(site, { ...site.pipe_edits, moves: [...list, { id: newId, net: run.net, ax: run.ax, at: run.a.map(r3) as V3, from: r3(run.a[run.ax]), to: r3(run.b[run.ax]), dx: r3(d[0]), dy: r3(d[1]), ...(r3(d[2]) ? { dz: r3(d[2]) } : {}) }] });
}
/** Tambah sudut di sisi pipa, pada letak `at` di sepanjang sisinya. */
export function addCut(site: RabSiteModel, run: PipeRun, at: number, newId: string): RabSiteModel {
  const p = r3(at);
  return clean(site, { ...site.pipe_edits, moves: [...(site.pipe_edits?.moves || []), { id: newId, net: run.net, ax: run.ax, at: run.a.map((x, k) => (k === run.ax ? p : r3(x))) as V3, from: p, to: p, dx: 0, dy: 0, cut: true }] });
}
/** Geseran yang dibuat pada potongan sisi di kiri/kanan sudut ini. */
const ofCut = (list: RabPipeMove[], c: RabPipeMove) => {
  const i = list.indexOf(c);
  return new Set(list.filter((m, j) => j > i && !m.cut && !m.del && !m.add && m.net === c.net && m.ax === c.ax && (near(m.from, c.from, 0.02) || near(m.to, c.from, 0.02)) && [0, 1, 2].every((k) => k === c.ax || near(m.at[k], c.at[k], 0.03))));
};
/** Hapus sudut tambahan: sisinya lurus lagi. */
export function removeCut(site: RabSiteModel, id: string): RabSiteModel {
  const list = site.pipe_edits?.moves || [];
  const c = list.find((m) => m.id === id && m.cut);
  if (!c) return site;
  const gone = ofCut(list, c);
  return clean(site, { ...site.pipe_edits, moves: list.filter((m) => m !== c && !gone.has(m)) });
}
/** Geser sudut tambahan di sepanjang sisinya. */
export function slideCut(site: RabSiteModel, id: string, at: number): RabSiteModel {
  const list = site.pipe_edits?.moves || [];
  const c = list.find((m) => m.id === id && m.cut);
  if (!c) return site;
  const p = r3(at);
  const mine = ofCut(list, c);
  const put = (v: V3) => v.map((x, k) => (k === c.ax && near(x, c.from, 0.02) ? p : x)) as V3;
  return clean(site, {
    ...site.pipe_edits,
    moves: list.map((m) => (m === c ? { ...m, at: put(m.at), from: p, to: p } : mine.has(m) ? { ...m, at: put(m.at), from: near(m.from, c.from, 0.02) ? p : m.from, to: near(m.to, c.from, 0.02) ? p : m.to } : m)),
  });
}
/** Hapus bagian `from`–`to` sisi pipa ini. */
export const addDel = (site: RabSiteModel, run: PipeRun, from: number, to: number, newId: string): RabSiteModel =>
  clean(site, { ...site.pipe_edits, moves: [...(site.pipe_edits?.moves || []), { id: newId, net: run.net, ax: run.ax, at: run.a.map(r3) as V3, from: r3(from), to: r3(to), dx: 0, dy: 0, del: true }] });
/** Pipa tambahan user: mulai di `at` (di pipa otomatis), lalu lewat titik-titik `pts`. */
export const addPipe = (site: RabSiteModel, net: string, src: string | undefined, at: V3, pts: V3[], inch: string, newId: string): RabSiteModel =>
  clean(site, { ...site.pipe_edits, moves: [...(site.pipe_edits?.moves || []), { id: newId, net, ax: 0, at: at.map(r3) as V3, from: r3(at[0]), to: r3(at[0]), dx: 0, dy: 0, add: { inch, pts: pts.map((p) => p.map(r3) as V3), ...(src ? { src } : {}) } }] });
export const setAddInch = (site: RabSiteModel, id: string, inch: string): RabSiteModel => clean(site, { ...site.pipe_edits, moves: (site.pipe_edits?.moves || []).map((m) => (m.id === id && m.add ? { ...m, add: { ...m.add, inch } } : m)) });
export const resetPipe = (site: RabSiteModel, id: string | null): RabSiteModel => clean(site, { ...site.pipe_edits, moves: id ? (site.pipe_edits?.moves || []).filter((m) => m.id !== id) : undefined });

export const valveEdit = (site: RabSiteModel, key: string): RabPipeValve | undefined => site.pipe_edits?.valves?.find((v) => v.key === key);
/** Ubah letak/pengaturan satu ball valve; null = kembali otomatis. */
export function patchValve(site: RabSiteModel, key: string, p: Partial<RabPipeValve> | null): RabSiteModel {
  const list = site.pipe_edits?.valves || [];
  const next = { ...list.find((v) => v.key === key), ...p, key } as RabPipeValve;
  (Object.keys(next) as (keyof RabPipeValve)[]).forEach((k) => next[k] === undefined && delete next[k]);
  const rest = list.filter((v) => v.key !== key);
  return clean(site, { ...site.pipe_edits, valves: p && Object.keys(next).length > 1 ? [...rest, next] : rest });
}
