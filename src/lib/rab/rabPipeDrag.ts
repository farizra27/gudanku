/** Pemipaan otomatis: geser sisi pipa & ball valve di denah — sisi yang terlihat, snap, dan penolakan bila menabrak struktur. */
import type { RabPipeValve, RabSiteModel } from '@/types/rab';
import { roomPolyOf, type Rect } from './rabPlan';
import { distToSeg, pointInPoly, type Pt } from './rabGeom';
import { floorKey } from './rabPlan';
import { sideFrame } from './rabElec';
import { wallOd } from './rabPlumbing';
import { houseOf, inFooting, pipeHit, type Obstacle } from './rabPipeRoute';
import { inGap, inWallAt, pipeNetOf, wallPoint, type NetFit, type NetKind, type NetPath, type PipeNet, type ValveSpot } from './rabPipeNet';
import { boxRuns, followBoxes, segHid } from './rabPipeBox';
import { addCut, movePipe, patchValve, removeCut, resetPipe, runKey, slideCut, type PipeRun, type V3 } from './rabPipeShift';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const NAME: Record<Obstacle['kind'], string> = { KOLOM: 'kolom', BALOK: 'balok', SLOOF: 'sloof', TANGGA: 'tangga', CAKAR: 'cakar ayam' };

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

/** Apa yang menghalangi sisi pipa ini bila digeser sejauh `d`; null = bebas. */
export function shiftBlock(site: RabSiteModel, net: PipeNet, run: PipeRun, d: V3): string | null {
  const h = houseOf(site);
  const mv = (p: V3): V3 => [p[0] + d[0], p[1] + d[1], p[2] + d[2]];
  // Hanya pipa yang tadinya di luar pondasi / dinding yang ditolak masuk ke sana.
  const within = (s: { floor: number }, a: V3, b: V3) => [0.25, 0.5, 0.75].every((t) => inWallAt(h, s.floor, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.02));
  for (const s of net.segs) {
    if (s.run !== run.id) continue;
    const [a, b] = [mv(s.a), mv(s.b)];
    const o = pipeHit(h.solids, a, b, wallOd(s.inch) / 2 - 0.004);
    if (o) return NAME[o.kind];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (L > 0.2 && s.under && inFooting(h, a, b, wallOd(s.inch) / 2) && !inFooting(h, s.a, s.b, wallOd(s.inch) / 2)) return 'pondasi';
    if (L > 0.3 && !s.under && within(s, a, b) && !within(s, s.a, s.b)) return 'bagian dalam dinding';
    if (run.ax === 2 && !s.under && Math.abs(b[2] - a[2]) > 0.3 && inGap(h, s.floor, [a[0], a[1]], 0)) return 'pintu/jendela';
  }
  return null;
}

const refuse = (what: string) => (what === 'pondasi' ? 'Pipa tidak bisa berada di dalam pondasi, hanya boleh melintasinya.' : what === 'bagian dalam dinding' ? 'Pipa tidak bisa di tengah dinding, kecuali yang tegak lurus dengan kran / shower.' : `Terhalang ${what}. Pipa hanya boleh menembus dak.`);

/** Geser satu sisi pipa; ditolak bila sisi itu atau sambungan barunya menembus struktur. */
export function tryMove(site: RabSiteModel, run: PipeRun, d: V3, newId: string): { site: RabSiteModel; key: string } | { error: string } {
  if (run.lock) return { error: 'Sambungan ini mengikuti alatnya. Geser alatnya untuk memindahkan pipa ini.' };
  const net = pipeNetOf(site);
  const hit = shiftBlock(site, net, run, d);
  if (hit) return { error: refuse(hit) };
  const next = movePipe(site, run, d, newId);
  if (pipeNetOf(next).clash > net.clash) return { error: refuse('struktur di sambungannya') };
  const key = `M|${run.mv ?? newId}`;
  return { site: followBoxes(site, run, next, key), key };
}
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
  if (net.clash > pipeNetOf(site).clash) return { error: refuse('struktur di sambungannya') };
  return { site: next, key: `C|${id}` };
}
/** Hapus satu sisi: sudut tambahan di ujungnya dihapus, atau sisi sebelahnya diluruskan sehingga sisi ini hilang. */
export function tryRemoveRun(site: RabSiteModel, run: PipeRun, newId: string): Done {
  const net = pipeNetOf(site);
  const near = (p: V3, q: V3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.02;
  const ok = (r: Done) => ('site' in r && pipeNetOf(r.site).clash <= net.clash ? r : null);
  const cut = net.cuts.find((c) => near(c.at, run.a) || near(c.at, run.b));
  if (cut) {
    const r = ok({ site: removeCut(site, cut.id), key: '' });
    if (r) return r;
  }
  const d: V3 = [run.b[0] - run.a[0], run.b[1] - run.a[1], run.b[2] - run.a[2]];
  const at = (p: V3) => net.runs.filter((r) => r.net === run.net && r.id !== run.id && r.ax !== run.ax && !r.lock && (near(r.a, p) || near(r.b, p)));
  for (const x of at(run.a))
    for (const y of at(run.b)) {
      if (x.ax !== y.ax) continue;
      const len = (r: PipeRun) => r.b[r.ax] - r.a[r.ax];
      for (const [r, s] of len(x) <= len(y) ? ([[x, 1], [y, -1]] as const) : ([[y, -1], [x, 1]] as const)) {
        const t = ok(tryMove(site, r, [d[0] * s, d[1] * s, d[2] * s], newId));
        if (t) return t;
      }
    }
  return { error: 'Sisi ini tidak bisa dihapus karena pipa membutuhkannya untuk sampai ke tujuannya.' };
}
export { removeCut, runKey };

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
    if (c) list = net.paths.filter(on(c.at));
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
