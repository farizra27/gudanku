/** Pemipaan otomatis: geser sisi pipa & ball valve di denah — sisi yang terlihat, snap, dan penolakan bila menabrak struktur. */
import type { RabPipeValve, RabSiteModel } from '@/types/rab';
import { roomPolyOf, type Rect } from './rabPlan';
import { distToSeg, pointInPoly, type Pt } from './rabGeom';
import { floorKey } from './rabPlan';
import { sideFrame } from './rabElec';
import { wallOd } from './rabPlumbing';
import { houseOf, pipeHit, type Obstacle } from './rabPipeRoute';
import { inGap, pipeNetOf, wallPoint, type NetFit, type NetKind, type PipeNet, type ValveSpot } from './rabPipeNet';
import { movePipe, patchValve, resetPipe, type PipeRun, type V3 } from './rabPipeShift';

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

export function runViews(net: PipeNet, floor: number, ground: boolean, only?: NetKind | null): RunView[] {
  const by = new Map<string, RunView>();
  const runs = new Map(net.runs.map((r) => [r.id, r]));
  for (const s of net.segs) {
    const run = s.run ? runs.get(s.run) : undefined;
    if (!run || s.floor !== floor || s.under !== ground || (only && s.kind !== only)) continue;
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

/** Kunci pilihan yang tetap sama sesudah sisinya digeser. */
export const runKey = (r: PipeRun) => (r.mv ? `M|${r.mv}` : `R|${r.id}`);

/** Geseran yang menempel ke dalam dinding, tepi dinding, atau segaris pipa lain; selain itu kelipatan 1 cm. */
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
      cand.push({ v: c, hint: 'Di dalam dinding' }, { v: c - h.k - r - 0.01, hint: 'Merapat ke dinding' }, { v: c + h.k + r + 0.01, hint: 'Merapat ke dinding' });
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
export function shiftBlock(site: RabSiteModel, net: PipeNet, run: PipeRun, d: [number, number]): string | null {
  const h = houseOf(site);
  const mv = (p: V3): V3 => [p[0] + d[0], p[1] + d[1], p[2]];
  for (const s of net.segs) {
    if (s.run !== run.id) continue;
    const [a, b] = [mv(s.a), mv(s.b)];
    const o = pipeHit(h.solids, a, b, wallOd(s.inch) / 2 - 0.004);
    if (o) return NAME[o.kind];
    if (run.ax === 2 && !s.under && Math.abs(b[2] - a[2]) > 0.3 && inGap(h, s.floor, [a[0], a[1]], 0)) return 'pintu/jendela';
  }
  return null;
}

const refuse = (what: string) => `Terhalang ${what}. Pipa hanya boleh menembus dak.`;

/** Geser satu sisi pipa; ditolak bila sisi itu atau sambungan barunya menembus struktur. */
export function tryMove(site: RabSiteModel, run: PipeRun, d: [number, number], newId: string): { site: RabSiteModel; key: string } | { error: string } {
  const net = pipeNetOf(site);
  const hit = shiftBlock(site, net, run, d);
  if (hit) return { error: refuse(hit) };
  const next = movePipe(site, run, d, newId);
  if (pipeNetOf(next).clash > net.clash) return { error: refuse('struktur di sambungannya') };
  return { site: next, key: `M|${run.mv ?? newId}` };
}

export { resetPipe };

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
