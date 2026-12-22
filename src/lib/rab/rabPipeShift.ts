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
}

export interface MoveTree {
  v: V3[];
  parent: number[];
  /** Titik yang tidak ikut bergeser (alat, sumber, ball valve). */
  fixed: Set<number>;
  /** Ubahan yang menggeser titik ini. */
  mv: Map<number, string>;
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
  const axes = T.parent.map((p, i) => (p < 0 ? null : axisOf(T.v[p], T.v[i])));
  axes.forEach((ax, i) => {
    if (ax == null) return;
    for (const s of [spot[i], spot[T.parent[i]]]) {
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
  const O: MoveTree = { v: [], parent: [], fixed: new Set(), mv: new Map() };
  const map: number[] = [];
  const add = (p: V3, parent: number, tag?: string) => {
    O.v.push(p);
    O.parent.push(parent);
    if (tag) O.mv.set(O.v.length - 1, tag);
    return O.v.length - 1;
  };
  /** Sambungan serong (geser dua arah sekaligus) dibuat siku. `end` = hanya beloknya. */
  const corner = (q: V3, par: number, tag?: string, end = false): number => {
    const p = O.v[par];
    if (!near(p[0], q[0]) && !near(p[1], q[1])) par = add([q[0], p[1], p[2]], par, tag);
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
    for (const c of kids[i]) go(c, map[i]);
  };
  T.parent.forEach((p, i) => p < 0 && go(i, -1));
  return { T: O, map };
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

/** Simpan geseran satu sisi pipa (m, tegak lurus sisinya). Sisi yang sudah pernah digeser: geserannya ditambah. */
export function movePipe(site: RabSiteModel, run: PipeRun, d: [number, number], newId: string): RabSiteModel {
  const list = site.pipe_edits?.moves || [];
  const cur = run.mv ? list.find((m) => m.id === run.mv) : undefined;
  if (cur) {
    const dx = r3(cur.dx + d[0]);
    const dy = r3(cur.dy + d[1]);
    const back = near(dx, 0, 0.015) && near(dy, 0, 0.015);
    return clean(site, { ...site.pipe_edits, moves: back ? list.filter((m) => m !== cur) : list.map((m) => (m === cur ? { ...m, dx, dy } : m)) });
  }
  if (Math.hypot(d[0], d[1]) < 0.01) return site;
  return clean(site, { ...site.pipe_edits, moves: [...list, { id: newId, net: run.net, ax: run.ax, at: run.a.map(r3) as V3, from: r3(run.a[run.ax]), to: r3(run.b[run.ax]), dx: r3(d[0]), dy: r3(d[1]) }] });
}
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
