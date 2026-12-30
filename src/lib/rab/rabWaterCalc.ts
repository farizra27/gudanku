/** Hitungan awal air: kebutuhan & tandon, ukuran pipa, kemiringan, beban buangan, septictank. Murni data. */
import type { RabSiteModel, RabWorkSheet } from '@/types/rab';
import { FIXTURE_POINT, towerVol } from './rabFurniture';
import { pipeNetOf, type NetKind } from './rabPipeNet';
import { INCH_LABEL, INCH_MM, PIPE_LABEL, sanBox, tankShape } from './rabPlumbing';

/** Pemakaian air rumah tinggal, liter per orang per hari. */
export const LITER_DAY = 120;
/** Aliran satu alat (liter/detik); alat yang dipakai bersamaan ± akar jumlah alatnya. */
const TAP_LS = 0.2;
const V_MAX = 2;
/** Unit beban buangan tiap alat, dan daya tampung pipa datar (kemiringan 2%). */
const DRAIN_UNIT: Record<string, number> = { KLOSET: 3, WASTAFEL: 1, SHOWER: 2, FLOOR_DRAIN: 2, SINK: 2 };
const DRAIN_CAP: Record<string, number> = { '1.5': 1, '2': 8, '3': 35, '4': 216 };
export const slopeNeed = (inch: string) => (Number(inch) >= 4 ? 1 : 2);
const SEPTIC_PER = 0.2;
const WELL_GAP = 10;

export interface WaterCheck { item: string; need: string; have: string; ok: boolean | null }
const n = (v: number, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('id-ID');
export const bedrooms = (site: RabSiteModel) => site.rooms.filter((r) => !r.area && /kamar|\bkt\b|bedroom/i.test(r.name) && !/mandi|\bkm\b/i.test(r.name)).length;
export const peopleOf = (site: RabSiteModel, ws: RabWorkSheet = {}) => ws.people ?? Math.max(2, bedrooms(site) * 2);

export function waterChecks(site: RabSiteModel, ws: RabWorkSheet = {}): { rows: { group: string; list: WaterCheck[] }[]; pipes: { kind: NetKind; name: string; size: string; m: number }[]; open: string[] } {
  const net = pipeNetOf(site);
  const pts = site.plumbing?.points || [];
  const fx = (site.furniture || []).map((f) => (f.kind === 'SINK_DAPUR' ? 'SINK' : FIXTURE_POINT[f.kind])).filter(Boolean) as string[];
  const all = [...fx, ...pts.map((p) => p.kind as string)];
  const count = (k: string) => all.filter((x) => x === k).length;
  const people = peopleOf(site, ws);
  const open: string[] = [];
  const rows: { group: string; list: WaterCheck[] }[] = [];
  const use = people * LITER_DAY;
  const tower = (site.furniture || []).filter((f) => f.kind === 'TOWER_AIR').reduce((s, f) => s + towerVol(f), 0);
  const ground = pts.filter((p) => p.kind === 'GROUND_TANK').reduce((s, p) => s + tankShape(p).liter, 0);
  const clean: WaterCheck[] = [{ item: 'Pemakaian air', need: `${people} orang x ${LITER_DAY} L`, have: `${n(use, 0)} L/hari`, ok: null }, { item: 'Simpanan air (tower + ground tank)', need: `${n(use, 0)} L (1 hari)`, have: `${n(tower + ground, 0)} L`, ok: tower + ground >= use }];
  const taps = count('KLOSET') + count('WASTAFEL') + count('SHOWER') + count('KRAN') + count('KRAN_WC') + count('SINK') + count('WATER_HEATER');
  const cl = net.segs.filter((s) => s.kind === 'BERSIH');
  const sizes = [...new Set(cl.map((s) => s.inch))].sort((a, b) => Number(b) - Number(a));
  if (taps) sizes.forEach((inch, i) => {
    // Pipa terbesar melayani semua alat, pipa terkecil satu alat, di antaranya separuhnya.
    const served = i === 0 && sizes.length > 1 ? taps : i === sizes.length - 1 ? 1 : Math.ceil(taps / 2);
    const q = TAP_LS * Math.sqrt(served);
    const v = q / 1000 / (Math.PI * (INCH_MM[inch] / 2000) ** 2);
    clean.push({ item: `Kecepatan air di pipa ${INCH_LABEL[inch] ?? inch}`, need: `paling cepat ${V_MAX} m/detik`, have: `${n(v)} m/detik (${n(q, 2)} L/detik, ${served} alat)`, ok: v <= V_MAX });
  });
  const heads = net.paths.filter((p) => p.kind === 'BERSIH' && /tower|toren/i.test(p.from) && p.pts.length > 1).map((p) => ({ d: p.pts[0][2] - p.pts[p.pts.length - 1][2], to: p.to }));
  if (heads.length) { const low = heads.reduce((a, b) => (b.d < a.d ? b : a)); clean.push({ item: 'Tekanan dari tower tanpa pompa', need: 'beda tinggi paling sedikit 3 m', have: `${n(low.d)} m (${low.to})`, ok: low.d >= 3 }); if (low.d < 3) open.push(`Tekanan di ${low.to} lemah bila hanya dari tower. Pakai pompa dorong atau naikkan towernya.`); }
  rows.push({ group: 'Air bersih', list: clean });
  if (tower + ground < use) open.push(`Simpanan air kurang ${n(use - tower - ground, 0)} L dari pemakaian satu hari.`);
  const dirty = net.segs.filter((s) => s.kind !== 'BERSIH');
  const list: WaterCheck[] = [];
  for (const kind of ['KOTOR', 'HUJAN'] as const) for (const inch of [...new Set(dirty.filter((s) => s.kind === kind).map((s) => s.inch))].sort((a, b) => Number(a) - Number(b))) {
    const flat = dirty.filter((s) => s.kind === kind && s.inch === inch && Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) > 0.3).map((s) => (Math.abs(s.a[2] - s.b[2]) / Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1])) * 100);
    if (!flat.length) continue;
    const min = Math.min(...flat);
    const ok = min >= slopeNeed(inch) - 0.05;
    list.push({ item: `Kemiringan ${PIPE_LABEL[kind].toLowerCase()} ${INCH_LABEL[inch] ?? inch}`, need: `paling landai ${slopeNeed(inch)}%`, have: `${n(min)}%`, ok });
    if (!ok) open.push(`Pipa ${PIPE_LABEL[kind].toLowerCase()} ${INCH_LABEL[inch] ?? inch} ada yang kurang miring.`);
  }
  const unit = Object.entries(DRAIN_UNIT).reduce((s, [k, u]) => s + count(k) * u, 0);
  const big = dirty.filter((s) => s.kind === 'KOTOR').reduce((m, s) => Math.max(m, Number(s.inch)), 0);
  if (unit && big) list.push({ item: `Beban buangan pipa utama ${INCH_LABEL[String(big)] ?? big}`, need: `${unit} unit beban`, have: `mampu ${DRAIN_CAP[String(big)] ?? '-'} unit`, ok: (DRAIN_CAP[String(big)] ?? 0) >= unit });
  if (list.length) rows.push({ group: 'Air kotor, bekas & hujan', list });
  const tanks = pts.filter((p) => p.kind === 'SEPTIC');
  const sep: WaterCheck[] = [];
  if (tanks.length) {
    const vol = tanks.reduce((s, p) => { const b = sanBox(p); return s + Math.max(0, b.w - 0.3) * Math.max(0, b.l - 0.3) * Math.max(0, b.d - 0.4); }, 0);
    const need = Math.max(1.5, people * SEPTIC_PER);
    sep.push({ item: 'Isi bersih septictank', need: `${n(need)} m³ (± ${n(SEPTIC_PER)} m³ per orang)`, have: `${n(vol)} m³`, ok: vol >= need });
    if (vol < need) open.push('Septictank perlu diperbesar atau ditambah.');
    for (const w of pts.filter((p) => p.kind === 'SUMUR_BOR')) {
      const d = Math.min(...[...tanks, ...pts.filter((p) => p.kind === 'RESAPAN')].map((t) => Math.hypot(t.x - w.x, t.y - w.y)));
      sep.push({ item: 'Jarak sumur bor ke septictank / resapan', need: `paling dekat ${WELL_GAP} m`, have: `${n(d)} m`, ok: d >= WELL_GAP });
      if (d < WELL_GAP) open.push(`Sumur bor hanya ${n(d)} m dari septictank atau resapan. Jauhkan supaya airnya tidak tercemar.`);
    }
    if (!pts.some((p) => p.kind === 'RESAPAN')) open.push('Resapan setelah septictank belum digambar.');
  } else if (count('KLOSET')) open.push('Septictank belum digambar.');
  if (sep.length) rows.push({ group: 'Septictank', list: sep });
  const by = new Map<string, { kind: NetKind; inch: string; m: number }>();
  for (const s of net.segs) { const k = `${s.kind}|${s.inch}`; const e = by.get(k) || { kind: s.kind, inch: s.inch, m: 0 }; e.m += Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1], s.a[2] - s.b[2]); by.set(k, e); }
  return { rows: all.length ? rows : [], pipes: [...by.values()].sort((a, b) => a.kind.localeCompare(b.kind) || Number(a.inch) - Number(b.inch)).map((e) => ({ kind: e.kind, name: PIPE_LABEL[e.kind], size: INCH_LABEL[e.inch] ?? e.inch, m: e.m })), open };
}
