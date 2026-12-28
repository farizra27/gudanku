/**
 * Revisi 16 Des (Rooftop & material): material penutup atap.
 *
 * - Bidang atap (plane) diturunkan dari kotak tritisan + jenis atap: Perisai = 2 trapesium + 2 segitiga, Pelana = 2 persegi,
 *   Pelana satu sisi = 1, Pelana gabungan = 2, Datar = 1. Atap bergaris manual memakai 1 bidang perkiraan (luas ÷ cos).
 * - Satu material untuk seluruh atap (bawaan) atau "Pisah material atap" = material per bidang.
 * - Hitungan bertumpuk (ukuran efektif = ukuran − tumpang):
 *   BIJI   : per baris (arah miring, tinggi baris = P efektif), lebar baris mengecil ke arah nok pada bidang segitiga/trapesium;
 *            kolom = ⌈lebar baris ÷ L efektif⌉; total = Σ kolom × (1 + % sisa).
 *   LEMBAR : kolom = ⌈panjang lisplang ÷ L efektif⌉; tiap kolom sepanjang sisi miringnya (disambung bila > panjang maks).
 *   LUAS   : luas miring × (1 + % sisa).
 * - Aksesori: reng (genteng) = luas miring ÷ jarak reng (= P efektif).
 * - Gambar: pola baris/lembar di denah (layer ATAP) dan Tampak U/S/T/B (roofElevation).
 */
import { trueCompass } from './rabFacing';
import type { MasterMaterialSpec, MaterialSpecVersion, RabRoof, RabRoom, RabSiteModel, RoofMatRef } from '@/types/rab';
import { layoutSite, type Prim } from './rabPlan';
import { roofBox, rooftopRooms } from './rabRooftop';
import { roofOf } from './rabRooftopIds';
import type { Pt } from './rabGeom';
import { tileLookOf } from './rabRoofTiles';

// Salinan kecil dari materialSpecs (tanpa impor Dexie agar rabPlan tetap ringan).
function activeVersion(spec: Pick<MasterMaterialSpec, 'versions'>): MaterialSpecVersion | null {
  const today = new Date().toISOString().slice(0, 10);
  const vs = [...(spec.versions || [])].sort((a, b) => a.valid_from.localeCompare(b.valid_from) || a.created_at.localeCompare(b.created_at));
  let cur: MaterialSpecVersion | null = vs[0] || null;
  for (const v of vs) if (v.valid_from <= today) cur = v;
  return cur;
}
const effectiveCm = (v: MaterialSpecVersion) => ({ p: Math.max(0, num(v.p_cm) - num(v.overlap_p_cm)), l: Math.max(0, num(v.l_cm) - num(v.overlap_l_cm)) });
const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

export type PlaneId = 'S' | 'U' | 'T' | 'B' | 'S1' | 'S2' | 'D' | 'M';
const PLANE_LABEL: Record<PlaneId, string> = {
  S: 'Bidang Selatan',
  U: 'Bidang Utara',
  T: 'Bidang Timur',
  B: 'Bidang Barat',
  S1: 'Bidang 1',
  S2: 'Bidang 2',
  D: 'Atap datar',
  M: 'Atap (garis manual)',
};
/** Nama bidang atap; mata anginnya mengikuti arah utara proyek. */
export const planeLabel = (id: PlaneId, site: { north?: number }): string => (id === 'S' || id === 'U' || id === 'T' || id === 'B' ? PLANE_LABEL[trueCompass(site, id)] : PLANE_LABEL[id]);

/** Bidang atap: trapesium simetris (segitiga bila top = 0) di denah. */
export interface RoofPlane {
  id: PlaneId;
  room_id: string;
  /** Lisplang (tepi bawah) di denah, A → B. */
  A: Pt;
  B: Pt;
  /** Arah naik ke nok (vektor satuan denah, tegak lurus lisplang). */
  n: Pt;
  /** Panjang lisplang (m) & panjang tepi atas/nok (m). */
  eave: number;
  top: number;
  /** Bentang datar (m) dari lisplang ke nok & tinggi naik (m). */
  run: number;
  rise: number;
  /** Panjang miring = √(run² + rise²); luas miring. */
  slope: number;
  area: number;
  /** Kemiringan (derajat). */
  pitch: number;
  /** Bidang perkiraan (atap bergaris manual): tidak digambar polanya. */
  approx?: boolean;
}

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
const len = (a: Pt) => Math.hypot(a[0], a[1]);

function plane(id: PlaneId, room_id: string, A: Pt, B: Pt, n: Pt, top: number, run: number, rise: number): RoofPlane {
  const eave = len(sub(B, A));
  const slope = Math.hypot(run, rise);
  return { id, room_id, A, B, n, eave, top: Math.max(0, top), run, rise, slope, area: ((eave + Math.max(0, top)) / 2) * slope, pitch: run > 0 ? (Math.atan2(rise, run) * 180) / Math.PI : 0 };
}

/** Bidang-bidang atap satu rooftop (kotak tritisan dunia). */
export function roofPlanesOf(site: RabSiteModel, r: RabRoom, pos = layoutSite(site)): RoofPlane[] {
  const roof = roofOf(site, r);
  const bx = roof ? roofBox(site, pos, r) : null;
  if (!roof || !bx) return [];
  const { x0, y0, x1, y1 } = bx;
  const W = x1 - x0;
  const L = y1 - y0;
  if (!(W > 0) || !(L > 0)) return [];
  const tanP = Math.tan((Math.min(60, num(roof.pitch, 30)) * Math.PI) / 180);
  // Mata angin denah: y1 = Selatan (bawah), y0 = Utara, x1 = Timur, x0 = Barat.
  const SW: Pt = [x0, y1];
  const SE: Pt = [x1, y1];
  const NE: Pt = [x1, y0];
  const NW: Pt = [x0, y0];
  const up: Pt = [0, -1];
  const down: Pt = [0, 1];
  const left: Pt = [-1, 0];
  const right: Pt = [1, 0];
  if (roof.manual_only) {
    const pitch = roof.kind === 'DATAR' ? 0 : Math.min(60, num(roof.pitch, 30));
    const run = Math.min(W, L) / 2;
    const p = plane('M', r.id, SW, SE, up, W, run, run * Math.tan((pitch * Math.PI) / 180));
    // Luas perkiraan = denah ÷ cos.
    return [{ ...p, area: (W * L) / Math.cos((pitch * Math.PI) / 180), approx: true }];
  }
  switch (roof.kind) {
    case 'DATAR':
      return [{ ...plane('D', r.id, SW, SE, up, W, L, 0), area: W * L }];
    case 'PELANA': {
      if (W >= L) return [plane('S', r.id, SW, SE, up, W, L / 2, (L / 2) * tanP), plane('U', r.id, NE, NW, down, W, L / 2, (L / 2) * tanP)];
      return [plane('T', r.id, SE, NE, left, L, W / 2, (W / 2) * tanP), plane('B', r.id, NW, SW, right, L, W / 2, (W / 2) * tanP)];
    }
    case 'PELANA_1': {
      const hi = roof.high || 'U';
      if (hi === 'U') return [plane('S', r.id, SW, SE, up, W, L, num(roof.rise1, L * tanP))];
      if (hi === 'S') return [plane('U', r.id, NE, NW, down, W, L, num(roof.rise1, L * tanP))];
      if (hi === 'T') return [plane('B', r.id, NW, SW, right, L, W, num(roof.rise1, W * tanP))];
      return [plane('T', r.id, SE, NE, left, L, W, num(roof.rise1, W * tanP))];
    }
    case 'PELANA_GABUNG': {
      const at = Math.min(0.9, Math.max(0.1, Number(roof.ridge_at) || 0.5));
      if (W >= L) {
        const run1 = L * at; // dari utara (sisi 1) ke nok
        const run2 = L - run1;
        return [plane('U', r.id, NE, NW, down, W, run1, num(roof.rise1, run1 * tanP)), plane('S', r.id, SW, SE, up, W, run2, num(roof.rise2, run2 * tanP))];
      }
      const run1 = W * at; // dari barat
      const run2 = W - run1;
      return [plane('B', r.id, NW, SW, right, L, run1, num(roof.rise1, run1 * tanP)), plane('T', r.id, SE, NE, left, L, run2, num(roof.rise2, run2 * tanP))];
    }
    default: {
      // PERISAI (limasan)
      if (W >= L) {
        const run = L / 2;
        const rise = run * tanP;
        return [plane('S', r.id, SW, SE, up, W - L, run, rise), plane('U', r.id, NE, NW, down, W - L, run, rise), plane('T', r.id, SE, NE, left, 0, run, rise), plane('B', r.id, NW, SW, right, 0, run, rise)];
      }
      const run = W / 2;
      const rise = run * tanP;
      return [plane('T', r.id, SE, NE, left, L - W, run, rise), plane('B', r.id, NW, SW, right, L - W, run, rise), plane('S', r.id, SW, SE, up, 0, run, rise), plane('U', r.id, NE, NW, down, 0, run, rise)];
    }
  }
}

/** Lebar bidang (sejajar lisplang) pada jarak datar t dari lisplang. */
export const widthAt = (p: RoofPlane, t: number) => (p.run > 0 ? Math.max(0, p.eave - ((p.eave - p.top) * Math.min(p.run, Math.max(0, t))) / p.run) : p.eave);

/** Material bidang: per bidang bila "Pisah material atap" aktif, selain itu material seluruh atap. */
export function planeMat(roof: RabRoof, id: PlaneId): RoofMatRef | undefined {
  return (roof.split_mat && roof.plane_mat?.[id]) || roof.mat;
}

export interface PlaneQty {
  plane: RoofPlane;
  mat: RoofMatRef;
  qty: number;
  unit: string;
  detail: string;
  /** Reng (m') untuk material BIJI. */
  reng: number;
  /** Total panjang lembaran (m) untuk LEMBAR. */
  sheetLen: number;
  /** Kemiringan di bawah minimum material. */
  lowPitch?: { min: number; pitch: number };
}

/** Ukuran efektif & versi aktif material (master bila tersedia, selain itu salinan di rujukan). */
function matDims(ref: RoofMatRef, specs?: MasterMaterialSpec[]): { v: MaterialSpecVersion | null; effP: number; effL: number; spec?: MasterMaterialSpec } {
  const spec = specs?.find((s) => s.spec_id === ref.spec_id);
  const v = spec ? activeVersion(spec) : null;
  if (v) {
    const e = effectiveCm(v);
    return { v, effP: e.p / 100, effL: e.l / 100, spec };
  }
  return { v: null, effP: num(ref.eff_p_cm) / 100, effL: num(ref.eff_l_cm) / 100 };
}

/** Kebutuhan material satu bidang. */
export function planeQty(p: RoofPlane, ref: RoofMatRef, specs?: MasterMaterialSpec[]): PlaneQty {
  const { v, effP, effL, spec } = matDims(ref, specs);
  const calc = spec?.calc || ref.calc;
  const waste = 1 + num(v?.waste_pct) / 100;
  const k = p.run > 0 ? p.slope / p.run : 1; // panjang miring per meter datar
  const out: PlaneQty = { plane: p, mat: ref, qty: 0, unit: calc === 'LEMBAR' ? 'lembar' : calc === 'BIJI' ? 'biji' : 'm²', detail: '', reng: 0, sheetLen: 0 };
  const minP = num(v?.min_pitch_deg);
  if (minP && p.pitch + 1e-6 < minP && p.id !== 'D') out.lowPitch = { min: minP, pitch: p.pitch };
  if (calc === 'BIJI' && effP > 0 && effL > 0 && !p.approx) {
    const rows = Math.ceil(p.slope / effP - 1e-9);
    let n = 0;
    for (let i = 0; i < rows; i++) n += Math.ceil(widthAt(p, (i * effP) / k) / effL - 1e-9);
    out.qty = Math.ceil(n * waste);
    out.detail = `${rows} baris, ${f2(p.eave)} m lisplang${p.top < p.eave ? ` → ${f2(p.top)} m nok` : ''}`;
    out.reng = p.area / effP;
    return out;
  }
  if (calc === 'BIJI' && effP > 0 && effL > 0) {
    out.qty = Math.ceil((p.area / (effP * effL)) * waste);
    out.detail = `luas ${f2(p.area)} m² ÷ ${f2(effP * effL)} m² per biji (perkiraan)`;
    out.reng = p.area / effP;
    return out;
  }
  if (calc === 'LEMBAR' && effL > 0) {
    const cols = Math.ceil(p.eave / effL - 1e-9);
    const maxL = num(v?.len_m);
    const ov = num(v?.overlap_p_cm) / 100;
    const off = (p.eave - p.top) / 2; // panjang segitiga ujung (jurai) di lisplang
    let pcs = 0;
    let total = 0;
    for (let j = 0; j < cols; j++) {
      // Kolom j: ujung yang paling jauh dari tepi menentukan panjang (dipotong miring di jurai).
      const sFar = Math.min(p.eave, (j + 1) * effL);
      const sNear = j * effL;
      const reach = (s: number) => (off > 1e-9 ? Math.min(p.run, (Math.min(s, p.eave - s) / off) * p.run) : p.run);
      const runJ = Math.max(reach(sNear), reach(sFar), reach(Math.min(p.eave / 2, sFar)));
      const L = runJ * k;
      if (L <= 0.01) continue;
      const per = maxL && L > maxL ? Math.ceil((L - ov) / Math.max(0.1, maxL - ov) - 1e-9) : 1;
      pcs += per;
      total += L + (per - 1) * ov;
    }
    out.qty = Math.ceil(pcs * waste);
    out.sheetLen = total;
    out.detail = `${cols} kolom, panjang total ${f2(total)} m${maxL ? `, maks ${f2(maxL)} m/lembar` : ''}`;
    return out;
  }
  // LUAS (kaca & membran) atau ukuran belum diisi.
  out.unit = 'm²';
  out.qty = Math.round(p.area * waste * 100) / 100;
  out.detail = `luas miring ${f2(p.area)} m²`;
  return out;
}

export interface RoofMatTotal {
  ref: RoofMatRef;
  qty: number;
  unit: string;
  parts: string[];
  reng: number;
  area: number;
}

/** Semua rooftop: kebutuhan per bidang + total per material. Kosong = belum ada material dipilih. */
export function roofMaterialQty(site: RabSiteModel, specs?: MasterMaterialSpec[]): { planes: PlaneQty[]; totals: RoofMatTotal[] } {
  const pos = layoutSite(site);
  const planes: PlaneQty[] = [];
  for (const r of rooftopRooms(site)) {
    const roof = roofOf(site, r);
    if (!roof) continue;
    for (const p of roofPlanesOf(site, r, pos)) {
      const m = planeMat(roof, p.id);
      if (m) planes.push(planeQty(p, m, specs));
    }
  }
  const by = new Map<string, RoofMatTotal>();
  for (const q of planes) {
    const key = `${q.mat.spec_id}|${q.unit}`;
    const t = by.get(key) || { ref: q.mat, qty: 0, unit: q.unit, parts: [], reng: 0, area: 0 };
    t.qty += q.qty;
    t.reng += q.reng;
    t.area += q.plane.area;
    t.parts.push(`${planeLabel(q.plane.id, site)} ${f2(q.qty)} ${q.unit} (${q.detail})`);
    by.set(key, t);
  }
  return { planes, totals: [...by.values()] };
}

/** Rujukan material dari master (salin ukuran efektif aktif). */
export function matRefOf(spec: MasterMaterialSpec): RoofMatRef {
  const v = activeVersion(spec);
  const e = v ? effectiveCm(v) : { p: 0, l: 0 };
  return {
    spec_id: spec.spec_id,
    name: spec.name,
    calc: spec.calc,
    ...(spec.roof_kind ? { roof_kind: spec.roof_kind } : {}),
    ...(e.p ? { eff_p_cm: r3(e.p) } : {}),
    ...(e.l ? { eff_l_cm: r3(e.l) } : {}),
    ...(num(v?.pcs_per_pack) ? { pack: num(v?.pcs_per_pack) } : {}),
    ...(num(v?.len_m) && spec.calc === 'BATANG' ? { len_m: num(v?.len_m) } : {}),
    ...tileLookOf(spec),
  };
}

/** Pola material di denah (layer ATAP): garis baris (genteng) / garis lembaran. Dibatasi agar ringan. */
export function roofPatternPrims(site: RabSiteModel, floor: number, pos = layoutSite(site)): Prim[] {
  if (!site.rooftop || site.rooftop.floor !== floor) return [];
  const out: Prim[] = [];
  const Lp = (a: Pt, b: Pt): Prim => ({ k: 'L', layer: 'ATAP', x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]), w: 0.4 });
  for (const r of rooftopRooms(site)) {
    const roof = roofOf(site, r);
    if (!roof || roof.hide_kuda) continue;
    for (const p of roofPlanesOf(site, r, pos)) {
      const m = planeMat(roof, p.id);
      if (!m || p.approx || p.eave <= 0) continue;
      const u = mul(sub(p.B, p.A), 1 / p.eave);
      const off = (p.eave - p.top) / 2;
      const k = p.run > 0 ? p.slope / p.run : 1;
      const effP = num(m.eff_p_cm) / 100;
      const effL = num(m.eff_l_cm) / 100;
      if (m.calc === 'BIJI' && effP > 0) {
        const step = effP / k;
        const n = Math.min(80, Math.floor(p.run / step));
        for (let i = 1; i <= n; i++) {
          const t = i * step;
          const w = widthAt(p, t);
          const s0 = (p.eave - w) / 2;
          const base = add(p.A, mul(p.n, t));
          out.push(Lp(add(base, mul(u, s0)), add(base, mul(u, s0 + w))));
        }
      } else if (m.calc === 'LEMBAR' && effL > 0) {
        const n = Math.min(120, Math.floor(p.eave / effL));
        for (let j = 1; j <= n; j++) {
          const s = j * effL;
          const reach = off > 1e-9 ? Math.min(p.run, (Math.min(s, p.eave - s) / off) * p.run) : p.run;
          if (reach <= 0.01) continue;
          const a = add(p.A, mul(u, s));
          out.push(Lp(a, add(a, mul(p.n, reach))));
        }
      }
    }
  }
  return out;
}
