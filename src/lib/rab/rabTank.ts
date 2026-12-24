/** Ground tank (tandon bawah): kapasitas, ukuran saat diseret, tabrakan dengan struktur, dan volume RAB. */
import type { RabGroundTank, RabPlumbPoint, RabSiteModel } from '@/types/rab';
import type { Pt } from './rabGeom';
import { houseOf } from './rabPipeRoute';
import { barKg, barName } from './rabRebar';
import { BURIED_KINDS, POINT_LABEL, sanBox, tankShape, wallOd } from './rabPlumbing';
import { buildingCenter, floorBases, groundAt } from './rabElevation';
import { layoutSite, roomPolyOf } from './rabPlan';
import { coverZ } from './rab3dGeom';

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const f = (v: number) => r2(v).toLocaleString('id-ID');

/** Batas ukuran luar (m): panjang/lebar dan kedalaman. */
export const TANK_SIDE: [number, number] = [0.9, 8];
export const TANK_DEEP: [number, number] = [1, 4];
/** Ruang kerja galian di tiap sisi (m): perlu bekisting luar (beton) atau cukup untuk pasang bata. */
const WORK = { BETON: 0.3, BATA: 0.2 };
/** Tambahan panjang besi untuk sambungan lewatan & tekukan sudut (perkiraan). */
const LAP = 1.1;

export const tanksOf = (site: RabSiteModel): RabPlumbPoint[] => (site.plumbing?.points || []).filter((q) => q.kind === 'GROUND_TANK');
export const tankById = (site: RabSiteModel, id: string | null | undefined) => (id ? tanksOf(site).find((q) => q.id === id) : undefined);

export function saveTank(site: RabSiteModel, id: string, p: Partial<RabPlumbPoint>): RabSiteModel {
  return { ...site, plumbing: { ...site.plumbing!, points: site.plumbing!.points.map((q) => (q.id === id ? { ...q, ...p } : q)) } };
}
export const patchTank = (q: RabPlumbPoint, p: Partial<RabGroundTank>): Partial<RabPlumbPoint> => ({ tank: { ...q.tank, ...p } });

/** Titik lokal (u, v) → denah. */
export function tankWorld(q: Pick<RabPlumbPoint, 'x' | 'y' | 'rot'>, u: number, v: number): Pt {
  const a = ((Number(q.rot) || 0) * Math.PI) / 180;
  return [r3(q.x + u * Math.cos(a) - v * Math.sin(a)), r3(q.y + u * Math.sin(a) + v * Math.cos(a))];
}
export const tankCorners = (q: RabPlumbPoint): Pt[] => {
  const { w, l } = sanBox(q);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => tankWorld(q, (a * w) / 2, (b * l) / 2));
};

export type TankEdge = 'L' | 'R' | 'T' | 'B';
/** Tarik satu sisi sejauh `d` meter ke luar; sisi seberangnya diam. */
export function sizeTank(q: RabPlumbPoint, e: TankEdge, d: number, free = false): RabPlumbPoint {
  const { w, l } = sanBox(q);
  const side = e === 'L' || e === 'R';
  const from = side ? w : l;
  const step = free ? 100 : 20;
  const to = r3(Math.max(TANK_SIDE[0], Math.min(TANK_SIDE[1], Math.round((from + d) * step) / step)));
  const sh = ((to - from) / 2) * (e === 'L' || e === 'T' ? -1 : 1);
  const [x, y] = tankWorld(q, side ? sh : 0, side ? 0 : sh);
  return { ...q, x, y, ...(side ? { w: to } : { l: to }) };
}
export const deepTank = (q: RabPlumbPoint, d: number, free = false): RabPlumbPoint => {
  const step = free ? 100 : 20;
  return { ...q, d: r3(Math.max(TANK_DEEP[0], Math.min(TANK_DEEP[1], Math.round(d * step) / step))) };
};

/** Ukuran luar untuk kapasitas tertentu (liter): kedalaman & perbandingan sisinya tetap, dibulatkan ke atas per 5 cm. */
export function sizeForLiter(q: RabPlumbPoint, liter: number): Partial<RabPlumbPoint> {
  const k = tankShape(q);
  if (!(liter > 0) || !(k.water > 0)) return {};
  const area = liter / 1000 / k.water;
  const up = (v: number) => r3(Math.max(TANK_SIDE[0], Math.min(TANK_SIDE[1], Math.ceil(v * 20 - 1e-6) / 20)));
  const w = up(Math.sqrt((area * k.iw) / k.il) + 2 * k.wall);
  return { w, l: up(area / (w - 2 * k.wall) + 2 * k.wall) };
}

/** Elevasi muka tutup: lantai jadi bila di dalam ruangan, muka tanah bila di luar. */
export function tankTop(site: RabSiteModel, q: RabPlumbPoint): number {
  const pos = layoutSite(site);
  const base = floorBases(site);
  return coverZ(site, (r) => (pos.get(r.id) ? roomPolyOf(r, pos.get(r.id)!) : null), base, q.floor, q.x, q.y) ?? Math.min(base.get(q.floor) ?? 0, groundAt(site, q.x, q.y, buildingCenter(site, pos)));
}
/** Bagian tandon yang berada di atas muka tanah asli (lantai carport / rumah lebih tinggi dari tanah): tidak ikut digali. */
export const tankAbove = (site: RabSiteModel, q: RabPlumbPoint): number => r3(Math.max(0, Math.min(sanBox(q).d, tankTop(site, q) - groundAt(site, q.x, q.y))));

/** Dua bidang cembung bertumpuk lebih dari 1 cm? */
function overlap(a: Pt[], b: Pt[]): boolean {
  for (const P of [a, b])
    for (let i = 0; i < P.length; i++) {
      const [p, q] = [P[i], P[(i + 1) % P.length]];
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 1e-6) continue;
      const n = [(q[1] - p[1]) / L, (p[0] - q[0]) / L];
      const s = (R: Pt[]) => R.map((c) => c[0] * n[0] + c[1] * n[1]);
      const [x, y] = [s(a), s(b)];
      if (Math.max(...x) < Math.min(...y) + 0.01 || Math.max(...y) < Math.min(...x) + 0.01) return false;
    }
  return true;
}
const HIT = { KOLOM: 'kolom', BALOK: 'balok', SLOOF: 'sloof', TANGGA: 'tangga', CAKAR: 'cakar ayam', BUKAAN: 'pintu/jendela' };
/** Peringatan letak & tebal (tandonnya tetap bisa ditaruh). */
export function tankWarnings(site: RabSiteModel, q: RabPlumbPoint): string[] {
  const out: string[] = [];
  const C = tankCorners(q);
  const k = tankShape(q);
  const top = tankTop(site, q);
  const hit = new Set(houseOf(site).solids.filter((o) => o.z0 < top - 0.02 && o.z1 > top - k.d + 0.02 && overlap(C, o.poly)).map((o) => HIT[o.kind]));
  if (hit.size) out.push(`Menabrak ${[...hit].join(', ')}`);
  for (const p of site.plumbing?.points || []) if (p.id !== q.id && BURIED_KINDS.includes(p.kind) && overlap(C, tankCorners(p))) out.push(`Menabrak ${POINT_LABEL[p.kind].toLowerCase()}`);
  if (k.water < 0.3) out.push('Terlalu dangkal, hampir tidak ada ruang air');
  if (Math.min(k.iw, k.il) < 0.55) out.push('Ruang dalam terlalu sempit untuk dimasuki orang');
  return out;
}

export interface TankQty {
  gali: number;
  pasir: number;
  rabat: number;
  beton: number;
  besi: number;
  form: number;
  bata: number;
  lapis: number;
  keramik: number;
  joint: number;
  step: number;
  urug: number;
}
/** Volume satu ground tank; `above` = bagian di atas muka tanah (tankAbove). */
export function tankQty(q: RabPlumbPoint, above = 0): TankQty {
  const k = tankShape(q);
  const RC = k.mat === 'BETON';
  const e = WORK[k.mat];
  const foot = k.w * k.l;
  const hole = k.hole[2] ** 2;
  const mid = 2 * (k.w + k.l - 2 * k.wall);
  const pit = (k.w + 2 * e) * (k.l + 2 * e);
  const plates = foot * k.base + (foot - hole) * k.lid;
  const bars = (barKg(k.bar_d) * 2 * LAP) / k.bar_s;
  const kp = 4 * k.wall * k.wall * k.ih;
  const inner = 2 * (k.iw + k.il) * k.ih;
  const lay = (t: number) => (t >= 0.15 - 1e-6 ? 2 : 1);
  return {
    gali: pit * (k.d - above + 0.1),
    pasir: pit * 0.05,
    rabat: pit * 0.05,
    beton: plates + (RC ? mid * k.wall * k.ih : kp),
    // Kolom praktis dinding bata: 4 batang + begel Ø8–15.
    besi: bars * (foot * lay(k.base) + (foot - hole) * lay(k.lid) + (RC ? mid * k.ih * lay(k.wall) : 0)) + (RC ? 0 : 4 * (4 * (k.ih + 0.6) * barKg(k.bar_d) + Math.ceil(k.ih / 0.15) * (4 * k.wall - 0.1) * barKg(8))),
    form: k.iw * k.il - hole + 2 * (k.w + k.l) * (k.lid + k.base) + 4 * k.hole[2] * k.lid + (RC ? inner + 2 * (k.w + k.l) * k.ih : 4 * 2 * k.wall * k.ih),
    bata: RC ? 0 : (mid - 4 * k.wall) * k.ih,
    lapis: inner + k.iw * k.il,
    keramik: k.finish === 'KERAMIK' ? inner + k.iw * k.il : 0,
    joint: RC ? mid : 0,
    step: Math.max(0, Math.floor((k.ih + k.lid - 0.3) / 0.3)),
    // Lubang galian setinggi tandon dikurangi badannya (pasir & rabat sudah mengisi 10 cm terbawah).
    urug: (pit - foot) * (k.d - above),
  };
}

export interface TankRow {
  name: string;
  unit: string;
  volume: number;
  explain: string;
}
/** Baris Saran RAB "Pekerjaan Ground Tank". */
export function tankRows(site: RabSiteModel): TankRow[] {
  const T = tanksOf(site).map((q) => ({ q, k: tankShape(q), n: tankQty(q, tankAbove(site, q)), up: tankAbove(site, q) }));
  if (!T.length) return [];
  const by = (g: (x: (typeof T)[number]) => number) => T.reduce((a, x) => a + g(x), 0);
  const each = (g: (x: (typeof T)[number]) => string, on: (x: (typeof T)[number]) => boolean = () => true) => T.filter(on).map(g).join(' + ');
  const dims = (x: (typeof T)[number]) => `${f(x.k.w)} × ${f(x.k.l)} × ${f(x.k.d)} m`;
  const RC = (x: (typeof T)[number]) => x.k.mat === 'BETON';
  const rows: TankRow[] = [
    { name: 'Galian tanah ground tank', unit: 'm3', volume: by((x) => x.n.gali), explain: `${each((x) => `${dims(x)}${x.up > 0.005 ? ` (${f(x.up)} m di atas muka tanah tidak digali)` : ''}`)}, ditambah ruang kerja ${each((x) => f(WORK[x.k.mat] * 100))} cm tiap sisi dan 10 cm untuk pasir & lantai kerja` },
    { name: 'Urugan pasir bawah ground tank t=5cm', unit: 'm3', volume: by((x) => x.n.pasir), explain: 'dasar galian × 5 cm' },
    { name: 'Lantai kerja ground tank t=5cm', unit: 'm3', volume: by((x) => x.n.rabat), explain: 'dasar galian × 5 cm' },
    { name: 'Beton ground tank', unit: 'm3', volume: by((x) => x.n.beton), explain: `${each((x) => `dasar ${f(x.k.base * 100)} cm, ${RC(x) ? `dinding ${f(x.k.wall * 100)} cm` : '4 kolom praktis'}, tutup ${f(x.k.lid * 100)} cm`)}; pakai campuran kedap air` },
    { name: 'Pembesian ground tank', unit: 'kg', volume: by((x) => x.n.besi), explain: `${each((x) => `${barName(x.k.bar_d)}–${f(x.k.bar_s * 100)} cm dua arah`)}; 2 lapis untuk tebal ≥ 15 cm, 1 lapis di bawahnya; +10% sambungan & tekukan (perkiraan)` },
    { name: 'Bekisting ground tank', unit: 'm2', volume: by((x) => x.n.form), explain: 'muka dalam & luar dinding beton, bawah tutup, tepi pelat, dan lubang orang' },
    { name: 'Pasangan bata merah dinding ground tank', unit: 'm2', volume: by((x) => x.n.bata), explain: each((x) => `keliling ${f(x.n.bata / x.k.ih)} m × tinggi ${f(x.k.ih)} m`, (x) => !RC(x)) },
    { name: 'Waterstop sambungan cor ground tank', unit: "m'", volume: by((x) => x.n.joint), explain: 'keliling as dinding di atas pelat dasar' },
    { name: 'Plester & acian dalam ground tank', unit: 'm2', volume: by((x) => x.n.lapis), explain: '4 dinding + dasar, muka dalam' },
    { name: 'Waterproofing dalam ground tank', unit: 'm2', volume: by((x) => x.n.lapis), explain: '4 dinding + dasar, muka dalam' },
    { name: 'Pasang keramik dalam ground tank', unit: 'm2', volume: by((x) => x.n.keramik), explain: '4 dinding + dasar, muka dalam' },
    { name: 'Tutup lubang orang ground tank', unit: 'unit', volume: T.length, explain: each((x) => `${f(x.k.hole[2] * 100)} × ${f(x.k.hole[2] * 100)} cm`) },
    { name: 'Tangga pijakan ground tank (stainless)', unit: 'bh', volume: by((x) => x.n.step), explain: 'satu pijakan tiap 30 cm' },
    { name: 'Pelampung, pipa hawa & pipa luber ground tank', unit: 'set', volume: T.length, explain: `${T.length} ground tank` },
    { name: 'Urugan tanah kembali ground tank', unit: 'm3', volume: by((x) => x.n.urug), explain: 'galian dikurangi badan tandon, pasir, dan lantai kerja' },
  ];
  return rows.filter((r) => r.volume > 0);
}

/** Isian penghalang jalur pipa: kotak-kotak kecil di sepanjang tandon supaya pipa lain memutar. */
export function tankBoxes(q: RabPlumbPoint): [number, number, number][] {
  const { w, l } = sanBox(q);
  const s = Math.min(w, l);
  const n = Math.max(1, Math.ceil(Math.max(w, l) / s));
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0 : -(Math.max(w, l) - s) / 2 + ((Math.max(w, l) - s) * i) / (n - 1);
    const [x, y] = tankWorld(q, w >= l ? t : 0, w >= l ? 0 : t);
    return [x, y, s / 2 - 0.03];
  });
}
/** Tempat pipa masuk (dekat tutup) & pipa isap (dekat dasar) di tiap sisi: titik di luar dinding, titik di dalam, dan elevasi ujungnya. */
export function tankPorts(q: RabPlumbPoint, top: number, inch: string, side: 'in' | 'out') {
  const k = tankShape(q);
  const r = wallOd(inch) / 2;
  const z = r3(side === 'in' ? top - k.lid - 0.1 : top - k.lid - k.ih + 0.15);
  const s = side === 'in' ? -0.2 : 0.2;
  return ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([a, b]) => ({
    p: tankWorld(q, a ? a * (k.w / 2 + 0.1) : s * k.iw, b ? b * (k.l / 2 + 0.1) : s * k.il),
    inner: tankWorld(q, a ? a * (k.iw / 2 - r - 0.04) : s * k.iw, b ? b * (k.il / 2 - r - 0.04) : s * k.il),
    z,
  }));
}
