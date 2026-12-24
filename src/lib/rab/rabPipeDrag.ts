/** Pemipaan otomatis: geser sisi pipa & ball valve di denah — sisi yang terlihat, snap, dan penolakan bila menabrak struktur. */
import type { RabPipeValve, RabSiteModel } from '@/types/rab';
import { roomPolyOf, type Rect } from './rabPlan';
import { distToSeg, pointInPoly, type Pt } from './rabGeom';
import { floorKey } from './rabPlan';
import { sideFrame } from './rabElec';
import { wallOd } from './rabPlumbing';
import { houseOf, pipeHit, type Obstacle } from './rabPipeRoute';
import { hitSpans } from './rabPipeGraph';
import { inGap, inWallAt, isSlim, pipeNetOf, wallPoint, type NetFit, type NetKind, type NetPath, type PipeKnot, type PipeNet, type ValveSpot } from './rabPipeNet';
import { boxRuns, followBoxes, segHid } from './rabPipeBox';
import { addCut, addDel, addPipe, lastMove, movePipe, patchValve, removeCut, resetPipe, runKey, slideCut, type PipeRun, type V3 } from './rabPipeShift';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const NAME: Record<Obstacle['kind'], string> = { KOLOM: 'kolom', BALOK: 'balok', SLOOF: 'sloof', TANGGA: 'tangga', CAKAR: 'cakar ayam', BUKAAN: 'pintu/jendela' };

/** Bagian satu sisi pipa yang tampil di lantai ini. */
export interface RunView {
  run: PipeRun;
  kind: NetKind;
  /** Ukuran terbesar di sisi ini. */
  inch: string;
  a: Pt;
  b: Pt;
}

export function runViews(net: PipeNet, floor: number, ground: boolean, only?: NetKind | null, seen: RabSiteModel | null = null): RunView[] {
  // `seen` = hanya yang terlihat (tidak tertanam & tidak dibungkus).
  const hid = seen ? segHid(seen) : null;
  const by = new Map<string, RunView>();
  const runs = new Map(net.runs.map((r) => [r.id, r]));
  for (const s of net.segs) {
    const run = s.run ? runs.get(s.run) : undefined;
    if (!run || s.floor !== floor || s.under !== ground || (only && s.kind !== only) || hid?.(s)) continue;
    // Pipa tegak yang sangat pendek (sambungan ke alat) tidak digambar di denah.
    if (run.ax === 2 && Math.abs(s.b[2] - s.a[2]) < 0.15) continue;
    const v = by.get(run.id);
    const [p, q]: [Pt, Pt] = [[Math.min(s.a[0], s.b[0]), Math.min(s.a[1], s.b[1])], [Math.max(s.a[0], s.b[0]), Math.max(s.a[1], s.b[1])]];
    if (!v) by.set(run.id, { run, kind: s.kind, inch: s.inch, a: p, b: q });
    else {
      v.a = [Math.min(v.a[0], p[0]), Math.min(v.a[1], p[1])];
      v.b = [Math.max(v.b[0], q[0]), Math.max(v.b[1], q[1])];
      if (Number(s.inch) > Number(v.inch)) v.inch = s.inch;
    }
  }
  // Pipa tegak di atas, supaya tetap bisa diambil di ujung pipa mendatar.
  return [...by.values()].sort((p, q) => Number(p.run.ax === 2) - Number(q.run.ax === 2));
}

/** Geseran yang merapat ke muka dinding atau segaris pipa lain; selain itu kelipatan 1 cm. */
export function snapShift(site: RabSiteModel, net: PipeNet, v: RunView, floor: number, d: Pt, tol: number): { d: [number, number]; hint: string } {
  const h = houseOf(site);
  const r = wallOd(v.inch) / 2;
  const hints: string[] = [];
  const out: [number, number] = [0, 0];
  for (const k of [0, 1] as const) {
    if (v.run.ax === k) continue;
    const at = v.run.a[k] + d[k];
    const cand: { v: number; hint: string }[] = [{ v: v.run.a[k], hint: 'Tempat semula' }];
    for (const f of h.st.get(floor)?.faces || []) {
      if (Math.abs(f.u[k]) > 0.02) continue;
      const c = f.A[k];
      if (isSlim(v.inch)) cand.push({ v: c, hint: 'Masuk ke dinding' });
      cand.push({ v: c - h.k - r - 0.01, hint: 'Merapat ke dinding' }, { v: c + h.k + r + 0.01, hint: 'Merapat ke dinding' });
    }
    for (const o of net.runs) if (o.id !== v.run.id && o.ax === v.run.ax) cand.push({ v: o.a[k], hint: 'Segaris pipa lain' });
    let best: { v: number; hint: string } | null = null;
    for (const c of cand) if (Math.abs(c.v - at) < tol && (!best || Math.abs(c.v - at) < Math.abs(best.v - at) - 0.001)) best = c;
    if (best && !hints.includes(best.hint)) hints.push(best.hint);
    out[k] = r3((best?.v ?? Math.round(at * 100) / 100) - v.run.a[k]);
  }
  return { d: out, hint: hints.join(' · ') };
}

/** Akibat menggeser sisi pipa sejauh `d`: `bad` = tidak boleh, `knee` = struktur yang akan dihindari dengan knee. */
export function shiftCheck(site: RabSiteModel, net: PipeNet, run: PipeRun, d: V3): { bad: string | null; knee: string | null } {
  const h = houseOf(site);
  const mv = (p: V3): V3 => [p[0] + d[0], p[1] + d[1], p[2] + d[2]];
  const within = (s: { floor: number }, a: V3, b: V3) => [0.25, 0.5, 0.75].every((t) => inWallAt(h, s.floor, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.02));
  const knee = new Set<string>();
  for (const s of net.segs) {
    if (s.run !== run.id) continue;
    // Diperiksa di garis mendatarnya; kemiringannya dihitung ulang sesudah digeser.
    const [a, b] = [s.a, s.b].map((p) => mv(run.ax === 2 ? p : [p[0], p[1], run.a[2]]));
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    // Di dalam dinding hanya pipa ½" & ¾".
    if (L > 0.3 && !s.under && !isSlim(s.inch) && within(s, a, b) && !within(s, s.a, s.b)) return { bad: 'dinding', knee: null };
    for (const x of hitSpans(h, a, b, wallOd(s.inch) / 2)) knee.add(x.kind === 'PONDASI' ? 'pondasi' : NAME[x.kind]);
  }
  return { bad: null, knee: knee.size ? [...knee].join(' & ') : null };
}

const UPHILL = 'Air buangan tidak bisa mengalir naik. Pipa di hulu harus sama tinggi atau lebih tinggi dari hilirnya.';
const refuse = (what: string) => (what === 'dinding' ? 'Hanya pipa ½" dan ¾" yang bisa masuk ke dinding.' : `Terhalang ${what} dan tidak ada tempat untuk knee di sekitarnya.`);

/** Geser satu sisi pipa; bagian yang menabrak struktur dibuatkan knee, dan hanya ditolak bila tidak ada jalan mengitarinya. */
export function tryMove(site: RabSiteModel, run: PipeRun, d: V3, newId: string, step = false): { site: RabSiteModel; key: string } | { error: string } {
  if (run.lock) return { error: 'Sambungan ini mengikuti alatnya. Geser alatnya untuk memindahkan pipa ini.' };
  const net = pipeNetOf(site);
  const { bad, knee } = shiftCheck(site, net, run, d);
  if (bad) return { error: refuse(bad) };
  const id = lastMove(site, run)?.id ?? newId;
  const next = movePipe(site, run, d, newId);
  const now = pipeNetOf(next);
  if (now.clash > net.clash || now.stuck.has(id) || (run.add && !now.runs.some((r) => r.add === run.add))) return { error: refuse(knee ?? 'struktur di sambungannya') };
  if (!step && now.rise > net.rise) return { error: UPHILL };
  const key = `M|${id}`;
  return { site: followBoxes(site, run, next, key), key };
}

const near3 = (p: readonly number[], q: readonly number[], e = 0.02) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < e;
/** Belokan & pertigaan yang bisa diseret: minimal satu sisinya tidak terkunci ke alat. */
export const knotViews = (net: PipeNet, floor: number, ground: boolean, only?: NetKind | null): PipeKnot[] => net.knots.filter((k) => k.floor === floor && k.under === ground && (!only || k.kind === only) && knotRuns(net, k).length > 0);
/** Sisi yang bertemu di belokan ini, satu per arah. */
export const knotRuns = (net: PipeNet, k: PipeKnot) => k.runs.flatMap((id) => net.runs.filter((r) => r.id === id && !r.lock)).filter((r, i, l) => l.findIndex((x) => x.ax === r.ax) === i);
export const knotKey = (k: PipeKnot) => `K|${k.net}|${k.at.map((x) => Math.round(x * 1000)).join()}`;
/** Arah belokan ini bisa diseret: tiap arah membutuhkan sisi yang tegak lurus dengannya. */
export const knotAxes = (net: PipeNet, k: PipeKnot): (0 | 1 | 2)[] => {
  const axes = knotRuns(net, k).map((r) => r.ax);
  const all = new Set(k.runs.flatMap((id) => net.runs.filter((r) => r.id === id).map((r) => r.ax)));
  return ([0, 1, 2] as const).filter((x) => [...all].some((a) => a !== x) && [...all].every((a) => a === x || axes.includes(a)));
};
export const runView = (net: PipeNet, run: PipeRun): RunView | null => {
  const segs = net.segs.filter((s) => s.run === run.id);
  const big = segs.reduce<(typeof segs)[number] | null>((m, s) => (!m || Number(s.inch) > Number(m.inch) ? s : m), null);
  return big && { run, kind: big.kind, inch: big.inch, a: [run.a[0], run.a[1]], b: [run.b[0], run.b[1]] };
};
/** Bayangan geseran belokan: letak barunya, garis tiap sisi yang ikut, snap & struktur yang kena. */
export function previewKnot(site: RabSiteModel, net: PipeNet, k: PipeKnot, d: V3, floor: number, tol: number): { d: V3; lines: [V3, V3][]; hint: string; bad: string | null; knee: string | null } {
  const free = knotAxes(net, k);
  const runs = knotRuns(net, k);
  const hints = new Set<string>();
  const out: V3 = [0, 0, 0];
  for (const x of free) {
    out[x] = Math.round(d[x] * 100) / 100;
    if (x === 2 || !tol) continue;
    const v = runs.filter((r) => r.ax !== x).map((r) => runView(net, r)).find((r) => r);
    if (!v) continue;
    const want: Pt = [0, 0];
    want[x] = d[x];
    const s = snapShift(site, net, v, floor, want, tol);
    out[x] = s.d[x];
    if (s.hint && d[x]) s.hint.split(' · ').forEach((t) => t !== 'Tempat semula' && hints.add(t));
  }
  const at = k.at.map((v, i) => v + out[i]) as V3;
  let bad: string | null = null;
  const knee = new Set<string>();
  const lines = runs.flatMap((r): [V3, V3][] => {
    const step = out.map((v, i) => (i === r.ax ? 0 : v)) as V3;
    const c = shiftCheck(site, net, r, step);
    bad ??= c.bad;
    if (c.knee) knee.add(c.knee);
    // Kedua ujung sisi; ujung yang diseret ikut memanjang atau memendek.
    return [r.a, r.b].filter((q) => Math.abs(q[r.ax] - k.at[r.ax]) > 0.02).map((q) => [q.map((v, i) => v + step[i]) as V3, at]);
  });
  return { d: out, lines, hint: [...hints].join(' · '), bad, knee: knee.size ? [...knee].join(' & ') : null };
}
/** Seret belokan / pertigaan: semua sisi yang bertemu di situ ikut bergeser, jadi pipanya tetap siku. */
export function tryMoveKnot(site: RabSiteModel, k: PipeKnot, d: V3, newId: () => string): Done {
  const net = pipeNetOf(site);
  const free = knotAxes(net, k);
  const want = d.map((x, i) => (free.includes(i as 0 | 1 | 2) ? x : 0)) as V3;
  if (Math.hypot(...want) < 0.004) return { error: 'Sudut ini mengikuti alatnya, jadi tidak bisa digeser ke arah itu.' };
  let cur = site;
  let at = k.at;
  for (const { ax } of knotRuns(net, k)) {
    const step = want.map((x, i) => (i === ax ? 0 : x)) as V3;
    if (Math.hypot(...step) < 0.004) continue;
    // Sisi berikutnya dicari lagi: ujungnya sudah ikut berubah.
    const o = [0, 1, 2].filter((i) => i !== ax);
    const seek = (p: V3) => pipeNetOf(cur).runs.filter((r) => r.net === k.net && r.ax === ax && !r.lock && o.every((i) => Math.abs(r.a[i] - p[i]) < 0.012)).map((r) => ({ r, s: Math.max(r.a[ax] - p[ax], p[ax] - r.b[ax], 0) })).sort((a, b) => a.s - b.s)[0];
    const run = seek(k.at) ?? seek(at);
    if (!run) continue;
    const r = tryMove(cur, run.r, step, newId(), true);
    if ('error' in r) return r;
    cur = r.site;
    at = at.map((x, i) => x + step[i]) as V3;
  }
  if (cur === site) return { error: 'Sudut ini tidak bisa digeser.' };
  if (pipeNetOf(cur).rise > net.rise) return { error: UPHILL };
  const goal = k.at.map((x, i) => x + want[i]);
  const now = pipeNetOf(cur).knots.filter((x) => x.net === k.net).sort((a, b) => dist(a.at, goal) - dist(b.at, goal))[0];
  return { site: cur, key: now ? knotKey(now) : '' };
}
const dist = (p: readonly number[], q: readonly number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

/** Geser pembungkus pipa beserta semua pipa di dalamnya. */
export function tryMoveBox(site: RabSiteModel, id: string, d: V3, newId: () => string): { site: RabSiteModel; key: string } | { error: string } {
  let cur = site;
  const box = () => cur.pipe_boxes?.find((b) => b.id === id);
  const n = box() ? boxRuns(site, box()!).length : 0;
  if (!n) return { error: 'Pipa di dalam pembungkus ini sudah tidak ada.' };
  const done = new Set<string>();
  for (let i = 0; i < n; i++) {
    const run = boxRuns(cur, box()!).find((r) => !done.has(runKey(r)));
    if (!run) break;
    const r = tryMove(cur, run, d, newId());
    if ('error' in r) return r;
    cur = r.site;
    done.add(r.key);
  }
  return { site: cur, key: `B|${id}` };
}

/** Titik ini berada di dalam dinding (pipa sudah tertanam)? */
export const runInWall = (site: RabSiteModel, net: PipeNet, run: PipeRun): boolean => {
  const h = houseOf(site);
  const list = net.segs.filter((s) => s.run === run.id && !s.under);
  const len = (s: { a: V3; b: V3 }) => dist(s.a, s.b);
  return list.length > 0 && list.filter((s) => inWallAt(h, s.floor, (s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, 0.02)).reduce((a, s) => a + len(s), 0) > 0.5 * list.reduce((a, s) => a + len(s), 0);
};
/** Dinding terjauh yang masih ditawarkan untuk "Masukkan ke dinding" (m). */
const WALL_REACH = 2.5;
/** Masukkan pipa ½" / ¾" ke dinding terdekat yang searah, atau keluarkan lagi ke mukanya. */
export function tryWall(site: RabSiteModel, run: PipeRun, newId: string, into: boolean): Done {
  const net = pipeNetOf(site);
  const segs = net.segs.filter((s) => s.run === run.id);
  const s = segs.reduce((m, x) => (dist(x.a, x.b) > dist(m.a, m.b) ? x : m), segs[0]);
  if (!s) return { error: 'Pipa ini sudah tidak ada.' };
  if (segs.some((x) => !isSlim(x.inch))) return { error: refuse('dinding') };
  if (into && run.b[run.ax] - run.a[run.ax] < 0.25) return { error: 'Sisi ini terlalu pendek. Pilih sisi yang lebih panjang di sebelahnya.' };
  if (segs.every((x) => x.under)) return { error: 'Pipa ini tertanam di tanah, di bawah dinding.' };
  const h = houseOf(site);
  const mid = [0, 1, 2].map((k) => (s.a[k] + s.b[k]) / 2);
  const list: { d: V3; far: number }[] = [];
  for (const f of h.st.get(s.floor)?.faces || []) {
    const k = Math.abs(f.u[0]) < 0.02 ? 0 : Math.abs(f.u[1]) < 0.02 ? 1 : null;
    if (k == null || run.ax === k) continue;
    const o = 1 - k;
    const t = (v: number) => (v - f.A[o]) * f.u[o];
    if (run.ax === 2) {
      const w = t(mid[o]);
      if (w < 0.1 || w > f.len - 0.1 || f.gaps.some(([a, b]) => w > a - 0.05 && w < b + 0.05)) continue;
    } else {
      const [a, b] = [t(run.a[o]), t(run.b[o])].sort((x, y) => x - y);
      if (Math.min(b, f.len) - Math.max(a, 0) < 0.5 * Math.min(b - a, f.len)) continue;
    }
    const off = f.A[k] - run.a[k];
    const wd = wallOd(s.inch) / 2 + h.k + 0.01;
    for (const v of into ? [off] : [off - wd, off + wd]) list.push({ d: [k === 0 ? r3(v) : 0, k === 1 ? r3(v) : 0, 0], far: Math.abs(v) - (into || !pointInRoom(h, s.floor, mid[0] + (k === 0 ? v : 0), mid[1] + (k === 1 ? v : 0)) ? 0 : 0.5) });
  }
  const near = list.filter((x) => Math.hypot(...x.d) < (into ? WALL_REACH : 0.3) && (!into || Math.hypot(...x.d) > 0.004)).sort((a, b) => a.far - b.far);
  if (!near.length) return { error: into ? 'Tidak ada dinding yang searah di dekat pipa ini.' : 'Pipa ini tidak berada di dalam dinding.' };
  let err: Done = { error: refuse('struktur') };
  for (const x of near) {
    const r = tryMove(site, run, x.d, newId);
    if ('site' in r) return r;
    err = r;
  }
  return err;
}
const pointInRoom = (h: ReturnType<typeof houseOf>, f: number, x: number, y: number) => !!h.st.get(f)?.polys.some((q) => pointInPoly(q.p, x, y));

export { resetPipe };

type Done = { site: RabSiteModel; key: string } | { error: string };
/** Tambah sudut di letak `at` (bawaan: tengah sisi); dicoba di sekitarnya bila pas di belokan atau pertigaan. */
export function tryAddCut(site: RabSiteModel, run: PipeRun, newId: string, at?: number): Done {
  const [a, b] = [run.a[run.ax], run.b[run.ax]];
  const mid = at ?? (a + b) / 2;
  if (b - a < 0.3) return { error: 'Sisi pipa ini terlalu pendek untuk ditambah sudut (minimal 30 cm).' };
  for (const k of [0, 0.06, -0.06, 0.12, -0.12, 0.2, -0.2]) {
    const p = Math.round((mid + k) * 100) / 100;
    if (p < a + 0.08 || p > b - 0.08) continue;
    const next = addCut(site, run, p, newId);
    if (pipeNetOf(next).cuts.some((c) => c.id === newId)) return { site: next, key: `C|${newId}` };
  }
  return { error: 'Sudut tidak bisa ditambah di sini.' };
}
/** Geser sudut tambahan di sepanjang sisinya. */
export function trySlideCut(site: RabSiteModel, id: string, at: number): Done {
  const c = pipeNetOf(site).cuts.find((x) => x.id === id);
  if (!c) return { error: 'Sudut ini sudah tidak ada.' };
  const next = slideCut(site, id, Math.max(c.lo, Math.min(c.hi, at)));
  const net = pipeNetOf(next);
  if (!net.cuts.some((x) => x.id === id)) return { error: 'Sudut tidak bisa dipindah ke sini.' };
  if (net.clash > pipeNetOf(site).clash || net.stuck.size > pipeNetOf(site).stuck.size) return { error: refuse('struktur di sambungannya') };
  return { site: next, key: `C|${id}` };
}
/** Bagian sisi pipa di letak `at`, dari ujung / pertigaan (T) ke ujung / pertigaan berikutnya, sama seperti dinding. */
export function partOf(net: PipeNet, run: PipeRun, at?: number): [number, number] {
  const [a, b] = [run.a[run.ax], run.b[run.ax]];
  const tees = net.knots.filter((k) => k.arms > 2 && k.runs.includes(run.id)).map((k) => k.at[run.ax]);
  const stops = [a, ...tees.filter((v) => v > a + 0.01 && v < b - 0.01).sort((p, q) => p - q), b];
  if (at == null) {
    // Tanpa letak klik: bagian terpanjang.
    let best: [number, number] = [stops[0], stops[1]];
    for (let i = 1; i < stops.length; i++) if (stops[i] - stops[i - 1] > best[1] - best[0]) best = [stops[i - 1], stops[i]];
    return best;
  }
  const i = Math.max(1, Math.min(stops.length - 1, stops.findIndex((v, k) => k > 0 && at <= v)));
  return [stops[i - 1], stops[i]];
}
/** Hapus bagian sisi pipa sampai pertigaan terdekat. Selalu dihapus; kedua ujungnya disambung lagi lewat jalan lain yang terpendek. */
export function tryRemoveRun(site: RabSiteModel, run: PipeRun, newId: string, at?: number): (Done & { note?: string }) {
  if (run.lock) return { error: 'Sambungan ini mengikuti alatnya. Hapus atau geser alatnya untuk mengubah pipa ini.' };
  const net = pipeNetOf(site);
  const [lo, hi] = partOf(net, run, at);
  const next = addDel(site, run, lo, hi, newId);
  const now = pipeNetOf(next);
  // Seluruh pipa tambahan terhapus: ubahannya ikut dibuang.
  if (run.add && !now.runs.some((r) => r.add === run.add)) return { site: removeAdded(site, run.add), key: '' };
  const o = [0, 1, 2].filter((k) => k !== run.ax);
  // Masih ada pipa di garis yang sama: memang hanya itu jalannya, jadi sistem membuatnya lagi.
  const again = now.runs.some((r) => r.net === run.net && r.ax === run.ax && o.every((k) => Math.abs(r.a[k] - run.a[k]) < 0.02) && Math.min(r.b[r.ax], hi) - Math.max(r.a[r.ax], lo) > (hi - lo) * 0.6);
  return again ? { site, key: runKey(run), note: 'Pipa ini satu-satunya jalan ke tujuannya, jadi sistem membuatnya lagi di tempat yang sama.' } : { site: next, key: '' };
}
export { removeCut, runKey };

/** Awal pipa tambahan: letaknya di pipa otomatis, pipa pemiliknya & rentang elevasi yang bisa dipilih di situ. */
export interface PipeStart {
  net: string;
  src?: string;
  kind: NetKind;
  inch: string;
  at: V3;
  /** Pipa tegak: elevasi awal bebas dipilih di rentang ini. */
  z?: [number, number];
}
/** Air buangan hanya mengalir turun ke pipa yang ditempeli. */
export const drains = (net: string) => net === 'KOTOR' || net === 'BUANGAN' || net === 'HUJAN';
/** Pipa terdekat dari titik denah `p` untuk awal pipa tambahan; null = tidak ada pipa di dekatnya. */
export function pipeStart(site: RabSiteModel, views: RunView[], floor: number, ground: boolean, p: Pt, tol: number): PipeStart | null {
  const net = pipeNetOf(site);
  let best: { d: number; v: RunView; q: Pt } | null = null;
  for (const v of views) {
    if (v.run.lock || v.run.net === 'ANGIN') continue;
    const q: Pt = [Math.max(v.a[0], Math.min(v.b[0], p[0])), Math.max(v.a[1], Math.min(v.b[1], p[1]))];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < tol && (!best || d < best.d - 0.004)) best = { d, v, q };
  }
  if (!best) return null;
  const { v, q } = best;
  const base = { net: v.run.net, src: v.run.src, kind: v.kind, inch: v.inch };
  if (v.run.ax !== 2) {
    // Kelipatan 5 cm dari ujung sisinya, kecuali tepat di ujung.
    const k = v.run.ax;
    const s = v.a[k] + Math.round((q[k] - v.a[k]) / 0.05) * 0.05;
    q[k] = r3(Math.min(v.b[k], s));
    return { ...base, at: [q[0], q[1], v.run.a[2]] };
  }
  const own = net.segs.filter((s) => s.run === v.run.id && s.floor === floor && s.under === ground);
  const [lo, hi] = [Math.min(...own.flatMap((s) => [s.a[2], s.b[2]])), Math.max(...own.flatMap((s) => [s.a[2], s.b[2]]))];
  // Setinggi pipa mendatar sejenis di lantai ini; bila tidak ada, 30 cm dari lantai.
  const z = views.filter((x) => x.run.net === v.run.net && x.run.ax !== 2 && x.run.a[2] >= lo - 0.01 && x.run.a[2] <= hi + 0.01).sort((a, b) => b.run.b[b.run.ax] - b.run.a[b.run.ax] - (a.run.b[a.run.ax] - a.run.a[a.run.ax]))[0]?.run.a[2];
  const b = houseOf(site).base.get(floor) ?? 0;
  return { ...base, at: [v.run.a[0], v.run.a[1], r3(z ?? Math.max(lo, Math.min(hi, ground ? hi : b + 0.3)))], z: [lo, hi] };
}
/** Titik berikutnya pipa tambahan: siku dari titik terakhir, menempel dinding atau segaris pipa lain. */
export function pipeNext(site: RabSiteModel, from: V3, inch: string, floor: number, p: Pt, tol: number): { p: Pt; hint: string } {
  const k = Math.abs(p[0] - from[0]) >= Math.abs(p[1] - from[1]) ? 0 : 1;
  const want: Pt = [0, 0];
  want[k] = p[k] - from[k];
  const run = { id: '', net: '', ax: (1 - k) as 0 | 1, a: from, b: from };
  const s = snapShift(site, pipeNetOf(site), { run, kind: 'BERSIH', inch, a: [from[0], from[1]], b: [from[0], from[1]] }, floor, want, tol);
  return { p: [r3(from[0] + s.d[0]), r3(from[1] + s.d[1])], hint: s.hint === 'Tempat semula' ? '' : s.hint };
}
/** Buat pipa tambahan dari pipa otomatis; bagian yang menabrak struktur otomatis diberi knee. */
export function tryAddPipe(site: RabSiteModel, start: PipeStart, pts: V3[], inch: string, id: string): Done {
  const net = pipeNetOf(site);
  const all = [start.at, ...pts].filter((p, i, l) => !i || dist(p, l[i - 1]) > 0.004);
  if (all.length < 2 || all.reduce((s, p, i) => s + (i ? dist(p, all[i - 1]) : 0), 0) < 0.05) return { error: 'Pipa baru terlalu pendek. Klik titik ujungnya lebih jauh.' };
  for (let i = 1; i < all.length; i++) {
    const [a, b] = [all[i - 1], all[i]];
    if (drains(start.net) && b[2] < a[2] - 0.004) return { error: UPHILL };
    const k = [0, 1, 2].find((x) => Math.abs(a[x] - b[x]) > 0.004)!;
    const prev = i > 1 ? all[i - 2] : null;
    if (prev && [0, 1, 2].every((x) => x === k || Math.abs(prev[x] - a[x]) < 0.004) && (a[k] - prev[k]) * (b[k] - a[k]) < 0) return { error: 'Pipa baru berbalik di garisnya sendiri. Belokkan ke arah lain.' };
    const over = net.runs.some((s) => s.ax === k && [0, 1, 2].every((x) => x === k || (Math.abs(s.a[x] - a[x]) < 0.02)) && Math.min(Math.max(s.a[k], s.b[k]), Math.max(a[k], b[k])) - Math.max(Math.min(s.a[k], s.b[k]), Math.min(a[k], b[k])) > 0.03);
    if (over) return { error: 'Sudah ada pipa di garis itu. Belokkan pipa barunya ke arah lain.' };
  }
  const next = addPipe(site, start.net, start.src, start.at, all.slice(1), inch, id);
  const now = pipeNetOf(next);
  if (now.lost.has(id)) return { error: 'Awal pipa harus menempel di pipa otomatis.' };
  if (now.stuck.has(id) || now.clash > net.clash) return { error: refuse('struktur') };
  const mine = now.runs.filter((r) => r.add === id);
  if (!isSlim(inch)) {
    const h = houseOf(next);
    const inside = now.segs.some((s) => mine.some((r) => r.id === s.run) && !s.under && dist(s.a, s.b) > 0.3 && [0.25, 0.5, 0.75].every((t) => inWallAt(h, s.floor, s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t, 0.02)));
    if (inside) return { error: refuse('dinding') };
  }
  const big = mine.sort((a, b) => b.b[b.ax] - b.a[b.ax] - (a.b[a.ax] - a.a[a.ax]))[0];
  return big ? { site: next, key: runKey(big) } : { error: 'Ujung pipa baru berada di dalam struktur, pintu, atau jendela. Pilih titik lain.' };
}
/** Hapus satu pipa tambahan beserta pipa tambahan lain yang menempel padanya. */
export function removeAdded(site: RabSiteModel, id: string): RabSiteModel {
  const was = pipeNetOf(site).lost;
  let cur = resetPipe(site, id);
  for (;;) {
    const x = [...pipeNetOf(cur).lost].find((l) => !was.has(l));
    if (!x) return cur;
    cur = resetPipe(cur, x);
  }
}

/** Jalur dari ujung awal ke tujuan yang melewati sisi / ball valve terpilih, terpanjang lebih dulu. */
export function pathsAt(net: PipeNet, sel: string | null): NetPath[] {
  if (!sel) return [];
  const on = (at: V3) => (p: NetPath) =>
    p.pts.some((q, i) => {
      if (!i) return false;
      const a = p.pts[i - 1];
      const L = Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]);
      return Math.abs(Math.hypot(at[0] - a[0], at[1] - a[1], at[2] - a[2]) + Math.hypot(at[0] - q[0], at[1] - q[1], at[2] - q[2]) - L) < 0.004;
    });
  let list: NetPath[] = [];
  if (sel.startsWith('V|')) {
    const f = net.fits.find((x) => x.type === 'VALVE' && x.key === sel.slice(2));
    if (f) list = net.paths.filter((p) => p.kind === f.kind).filter(on(f.at));
  } else if (sel.startsWith('C|')) {
    const c = net.cuts.find((x) => x.id === sel.slice(2));
    if (c) list = net.paths.filter(on(c.see ?? c.at));
  } else if (sel.startsWith('K|')) {
    const k = net.knots.find((x) => knotKey(x) === sel);
    if (k) list = net.paths.filter((p) => p.kind === k.kind).filter(on(k.see ?? k.at));
  } else {
    const r = net.runs.find((x) => runKey(x) === sel);
    if (r) list = net.paths.filter((p) => p.runs.has(r.id));
  }
  return list.sort((a, b) => b.len - a.len);
}

export interface ValveDrop extends Pick<ValveSpot, 'room' | 'side' | 'off'> {
  out: boolean;
  p: Pt;
  n: Pt;
  hint: string;
  /** Penghalang di letak ini. */
  bad: string | null;
}

/** Jarak terdekat ball valve dari ujung dinding (m). */
export const VALVE_EDGE = 0.12;

/** Pipa tegak ke ball valve di letak ini terhalang kolom, balok, tangga, atau bukaan? */
export function valveBlock(site: RabSiteModel, w: Pick<ValveSpot, 'room' | 'side' | 'off' | 'z'>): string | null {
  const h = houseOf(site);
  const r = site.rooms.find((x) => x.id === w.room);
  if (!r) return 'ruangan yang sudah tidak ada';
  if (r.sides[w.side] === 'TERBUKA') return 'sisi tanpa dinding';
  const f = floorKey(r);
  const z = (h.base.get(f) ?? 0) + (Number(r.peil) || 0);
  for (const k of [-0.06, 0, 0.06]) {
    const q = wallPoint(site, h, w.room, w.side, w.off + k);
    if (!q) return 'sudut dinding';
    if (inGap(h, f, q.p, 0.02)) return 'pintu/jendela';
    const o = pipeHit(h.solids, [q.p[0], q.p[1], z + 0.03], [q.p[0], q.p[1], z + w.z + 0.05], 0.012);
    if (o) return NAME[o.kind];
  }
  return null;
}

/** Dinding terdekat dari titik denah: ball valve selalu menempel di dinding, tuasnya di sisi kursor. */
export function snapValve(site: RabSiteModel, spot: ValveSpot, p: Pt, pos: Map<string, Rect>): ValveDrop | null {
  const home = site.rooms.find((r) => r.id === spot.room);
  if (!home) return null;
  const h = houseOf(site);
  let best: { s: number; v: ValveDrop } | null = null;
  for (const r of site.rooms) {
    const rc = floorKey(r) === floorKey(home) && r.unit_k === home.unit_k ? pos.get(r.id) : undefined;
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    const inR = pointInPoly(poly, p[0], p[1]);
    r.sides.forEach((kind, i) => {
      const f = kind === 'TERBUKA' ? null : sideFrame(poly, i);
      if (!f || f.len < 2 * VALVE_EDGE) return;
      const s = distToSeg(p, f.A, f.B) + (inR ? 0 : kind === 'LUAR' ? 0.15 : 5) + (r.id === home.id ? 0 : 0.02);
      if (best && s >= best.s) return;
      let off = (p[0] - f.A[0]) * f.d[0] + (p[1] - f.A[1]) * f.d[1];
      const mid = Math.abs(off - f.len / 2) < 0.08;
      off = r3(Math.max(VALVE_EDGE, Math.min(f.len - VALVE_EDGE, mid ? f.len / 2 : Math.round(off / 0.05) * 0.05)));
      const n: Pt = inR ? f.n : [-f.n[0], -f.n[1]];
      const at = { room: r.id, side: i, off };
      best = { s, v: { ...at, out: !inR, p: [r3(f.A[0] + f.d[0] * off), r3(f.A[1] + f.d[1] * off)], n, bad: null, hint: mid ? 'Tengah dinding' : `${Math.round((off - h.k) * 100)} · ${Math.round((f.len - off - h.k) * 100)} cm dari sudut` } };
    });
  }
  const v = (best as { v: ValveDrop } | null)?.v;
  return v ? { ...v, bad: valveBlock(site, { ...v, z: spot.z }) } : null;
}

/** Titik di jalur pipa tower yang terdekat dari kursor: jarak dari tower (m). Pipa tegak diwakili satu titik di denah. */
export function towerDrop(f: NetFit, p: Pt): { t: number; at: V3 } | null {
  if (!f.path) return null;
  let best: { d: number; t: number; at: V3 } | null = null;
  let s = 0;
  for (let i = 1; i < f.path.length; i++) {
    const [a, b] = [f.path[i - 1], f.path[i]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const flat = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
    const k = flat > 1e-6 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / flat)) : 0.5;
    const at: V3 = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    const d = Math.hypot(at[0] - p[0], at[1] - p[1]);
    if (!best || d < best.d - 0.01) best = { d, t: r3(s + L * k), at };
    s += L;
  }
  return best;
}
export const pathLen = (f: NetFit) => (f.path || []).reduce((s, q, i, l) => s + (i ? Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1], q[2] - l[i - 1][2]) : 0), 0);

/** Pindahkan ball valve; letak baru ditolak bila pipanya terhalang. */
export function tryValve(site: RabSiteModel, key: string, spot: ValveSpot, p: Partial<RabPipeValve>): { site: RabSiteModel } | { error: string } {
  const w = { ...spot, ...p };
  const bad = valveBlock(site, w as ValveSpot);
  if (bad) return { error: `Ball valve tidak bisa di sini: terhalang ${bad}.` };
  const next = patchValve(site, key, { room: spot.room, side: spot.side, off: spot.off, ...p });
  if (pipeNetOf(next).clash > pipeNetOf(site).clash) return { error: refuse('struktur di jalur pipanya') };
  return { site: next };
}
