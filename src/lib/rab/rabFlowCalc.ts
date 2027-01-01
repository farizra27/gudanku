/** Batang hasil di Mode MEP 3D: beban listrik saat sebagian alat menyala, dan air hujan di atap & talang. Murni data. */
import type { RabSiteModel } from '@/types/rab';
import { cablesOf } from './rabCable';
import { CABLE_AMP, panelLoads, powerSum, VOLT } from './rabElecCalc';
import { mainPanel, unitOf } from './rabElec';
import { bboxOf, pointInPoly, polyArea } from './rabGeom';
import { floorKey, layoutSite, roomPolyOf } from './rabPlan';
import { pipeNetOf } from './rabPipeNet';
import { INCH_LABEL, INCH_MM } from './rabPlumbing';
import { downpipes, planeCorners, roofFrameOf } from './rabRoofFrame';
import { rooftopRooms } from './rabRooftop';
import { landUse, RUNOFF, siteOpt } from './rabSiteSun';

/** Tegangan boleh turun paling banyak sekian bagian dari sumber sampai alat. */
export const DROP_MAX = 0.04;

export interface FlowPower {
  /** Semua alat menyala penuh (VA). */
  all: number;
  /** Beban yang dianggap menyala bersamaan di lembar Gambar Kerja (% dari semua alat). */
  usual: number;
  /** Daya PLN yang disarankan, atau null bila di atas daftar PLN. */
  advice: number | null;
  /** Kabel utama rumah (atau unit) yang bebannya paling besar. */
  main: { va: number; limit: number } | null;
  /** Bagian tegangan yang hilang sampai alat terjauh bila semua alat menyala. */
  drop: number | null;
}
const powers = new WeakMap<RabSiteModel, FlowPower | null>();
/** `off` = MCB yang mati: beban di jalurnya tidak dihitung. */
export function flowPower(site: RabSiteModel, off?: ReadonlySet<string>): FlowPower | null {
  const hit = off?.size ? undefined : powers.get(site);
  if (hit !== undefined) return hit;
  const ws = site.work_sheet || {};
  const p = powerSum(site, ws);
  const all = p.lampVa + p.socketVa + p.acVa;
  let out: FlowPower | null = null;
  if (all > 0 && cablesOf(site).length) {
    const panels = panelLoads(site, ws);
    const every = (q: (typeof panels)[number]) => q.rows.filter((r) => r.m.role !== 'SUMBER' && r.m.role !== 'LANTAI');
    const branch = (q: (typeof panels)[number]) => every(q).filter((r) => !off?.has(r.m.id));
    const cut = panels.flatMap(every).reduce((s, r) => s + (off?.has(r.m.id) ? r.va : 0), 0);
    const raw = (q: (typeof panels)[number]) => branch(q).reduce((s, r) => s + r.va, 0);
    const far = (q: (typeof panels)[number]) => Math.max(0, ...branch(q).map((r) => r.drop));
    // Tegangan turun sebanding dengan bebannya: hitungan panel diskalakan ke semua alat menyala.
    const scale = (r: { drop: number; va: number } | undefined, va: number) => (r && r.va > 0 ? (r.drop * va) / r.va : 0);
    let main: FlowPower['main'] = null;
    let drop: number | null = null;
    for (const q of panels) {
      if (mainPanel(site, unitOf(q.room))?.d.id !== q.d.id) continue;
      const ups = panels.filter((u) => u !== q && unitOf(u.room) === unitOf(q.room));
      const va = raw(q) + ups.reduce((s, u) => s + raw(u), 0);
      const src = q.rows.find((r) => r.m.role === 'SUMBER');
      if (!src || ![q, ...ups].some((u) => every(u).some((r) => r.va > 0))) continue;
      if (!main || va > main.va) main = { va, limit: Math.min(src.amp, CABLE_AMP[src.mm2] ?? src.amp) };
      const lose = scale(src, va) + Math.max(far(q), ...ups.map((u) => scale(q.rows.find((r) => r.m.role === 'LANTAI' && (r.m.floor ?? 2) === u.floor), raw(u)) + far(u)));
      drop = Math.max(drop ?? 0, lose);
    }
    out = { all: Math.max(0, all - cut), usual: Math.max(1, Math.min(100, Math.round((p.use / all) * 100))), advice: p.pln, main, drop };
  }
  if (!off?.size) powers.set(site, out);
  return out;
}
export interface PowerNow { va: number; amp: number | null; mainVa: number; volt: number | null; drop: number | null }
export function powerAt(p: FlowPower, pct: number): PowerNow {
  const f = pct / 100;
  const drop = p.drop == null ? null : p.drop * f;
  return { va: p.all * f, mainVa: p.main ? p.main.va * f : 0, amp: p.main ? (p.main.va * f) / VOLT : null, drop, volt: drop == null ? null : VOLT * (1 - drop) };
}
export { VOLT };

// ---------------------------------------------------------------- hujan

/** Hujan sehari (mm) dipadatkan menjadi hujan deras 10 menit (mm per jam), rumus Mononobe. */
export const downpour = (day: number, hours = 1 / 6) => (day / 24) * (24 / hours) ** (2 / 3);
/** Kemampuan pipa tegak air hujan (liter per detik): rumus Wyly-Eaton, terisi sepertiga penampang. */
export const pipeCap = (mm: number) => 2.5e-4 * 0.25 ** (-1 / 6) * mm ** (8 / 3) * (1 / 3) ** (5 / 3);

export interface FlowRain {
  /** Luas atap & dak dilihat dari atas (m²). */
  roof: number;
  /** Hujan deras bawaan (mm per jam) dari hujan sehari di Gambar Kerja. */
  usual: number;
  /** Pipa tegak yang paling berat bebannya. */
  pipe: { name: string; m2: number; inch: string; cap: number } | null;
}
/** Semua yang tertutup atap / dak dilihat dari atas, tanpa perlu Luas Tanah. */
function coverArea(site: RabSiteModel): number {
  const pos = layoutSite(site);
  const polys = site.rooms.flatMap((r) => {
    const rc = pos.get(r.id);
    const kind = r.area?.kind;
    return rc && (!r.area || kind === 'TOPIAN' || kind === 'ATAP' || (!!r.area.roof && r.area.roof !== 'TERBUKA')) ? [roomPolyOf(r, rc)] : [];
  });
  if (!polys.length) return 0;
  const bs = polys.map(bboxOf);
  const step = 0.2;
  let n = 0;
  const b = bboxOf(polys.flat());
  for (let y = b.y0 + step / 2; y < b.y1; y += step) for (let x = b.x0 + step / 2; x < b.x1; x += step) if (polys.some((p, i) => x >= bs[i].x0 && x <= bs[i].x1 && y >= bs[i].y0 && y <= bs[i].y1 && pointInPoly(p, x, y))) n++;
  return n * step * step;
}
const rains = new WeakMap<RabSiteModel, FlowRain | null>();
export function flowRain(site: RabSiteModel): FlowRain | null {
  const hit = rains.get(site);
  if (hit !== undefined) return hit;
  const roof = landUse(site)?.roof ?? coverArea(site);
  const pos = layoutSite(site);
  const pipes: NonNullable<FlowRain['pipe']>[] = [];
  const put = (name: string, m2: number, inch: string) => pipes.push({ name, m2, inch, cap: pipeCap(INCH_MM[inch] ?? 50) });
  // Talang: luas bidang atapnya dibagi rata ke pipa tegaknya.
  for (const r of rooftopRooms(site)) {
    const fr = roofFrameOf(site, r, pos);
    const dp = fr ? downpipes(site, r, fr.roof, fr.planes, pos) : [];
    if (!fr || !dp.length) continue;
    const m2 = fr.planes.reduce((s, p) => s + Math.abs(polyArea(planeCorners(p).map((v): [number, number] => [v[0], v[1]]))), 0);
    put(`Talang ${r.name}`, m2 / dp.length, '3');
  }
  // Roof drain: luas ruangan tempatnya dibagi rata ke semua roof drain di ruangan itu, lalu dijumlahkan di pembuangannya.
  const net = pipeNetOf(site);
  const drains = (site.plumbing?.points || []).filter((q) => q.kind === 'ROOF_DRAIN');
  const room = new Map(drains.map((q) => [q.id, site.rooms.find((r) => floorKey(r) === (q.floor ?? 1) && pos.get(r.id) && pointInPoly(roomPolyOf(r, pos.get(r.id)!), q.x, q.y))]));
  const outs = new Map<string, number>();
  for (const p of net.paths) {
    const [from, to] = p.id.split('>');
    const r = p.kind === 'HUJAN' ? room.get(from) : undefined;
    if (r) outs.set(to, (outs.get(to) ?? 0) + Math.abs(polyArea(roomPolyOf(r, pos.get(r.id)!))) / drains.filter((q) => room.get(q.id) === r).length);
  }
  const inch = net.segs.filter((s) => s.kind === 'HUJAN').reduce((m, s) => (Number(s.inch) > Number(m) ? s.inch : m), '2');
  for (const m2 of outs.values()) put('Pipa roof drain', m2, inch);
  const pipe = pipes.sort((a, b) => b.m2 / b.cap - a.m2 / a.cap)[0] ?? null;
  const out = roof > 0.5 ? { roof, usual: Math.min(300, Math.round(downpour(siteOpt(site.work_sheet || {}).rain))), pipe } : null;
  rains.set(site, out);
  return out;
}
/** Aliran (liter per detik) dari luas atap ini pada hujan `mmh`. */
export const rainFlow = (m2: number, mmh: number) => (m2 * mmh * RUNOFF.roof) / 3600;
export const inchName = (i: string) => INCH_LABEL[i] ?? i;
