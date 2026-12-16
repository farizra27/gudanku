/**
 * Revisi 16 Des (B5): kebutuhan material bijian dari Master Spesifikasi Material.
 * - Keramik/granit: luas ÷ (P × L per biji) × (1 + sisa) → biji → dus (isi per dus).
 * - Pipa: panjang jalur × (1 + sisa) ÷ panjang per batang → batang.
 * Hasilnya ditulis di penjelasan baris RAB (volume pekerjaan tetap m² / m'), supaya harga tidak dobel.
 */
import type { MasterMaterialSpec, MaterialSpecVersion, RabSiteModel, RoofMatRef } from '@/types/rab';

const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

function activeV(spec?: MasterMaterialSpec): MaterialSpecVersion | null {
  if (!spec?.versions?.length) return null;
  const vs = [...spec.versions].sort((a, b) => a.valid_from.localeCompare(b.valid_from));
  const t = today();
  return [...vs].reverse().find((v) => v.valid_from <= t) || vs[0];
}

export interface PieceQty {
  qty: number;
  unit: string;
  /** Jumlah biji (sebelum dibulatkan ke dus). */
  pcs?: number;
  detail: string;
}

/** Keramik / granit (spek BIJI): luas lantai/dinding → biji → dus. */
export function tileQty(m2: number, ref: RoofMatRef, specs?: MasterMaterialSpec[]): PieceQty | null {
  if (!(m2 > 0)) return null;
  const v = activeV(specs?.find((s) => s.spec_id === ref.spec_id));
  const p = v ? num(v.p_cm) - num(v.overlap_p_cm) : num(ref.eff_p_cm);
  const l = v ? num(v.l_cm) - num(v.overlap_l_cm) : num(ref.eff_l_cm);
  if (!(p > 0 && l > 0)) return null;
  const waste = 1 + num(v?.waste_pct) / 100;
  const pack = v ? num(v.pcs_per_pack) : num(ref.pack);
  const pcs = Math.ceil((m2 * 1e4 * waste) / (p * l) - 1e-9);
  const base = `${f2(m2)} m² ÷ (${f2(p)}×${f2(l)} cm)${num(v?.waste_pct) ? ` + sisa ${f2(num(v?.waste_pct))}%` : ''} = ${pcs} biji`;
  if (pack > 0) {
    const dus = Math.ceil(pcs / pack - 1e-9);
    return { qty: dus, unit: 'dus', pcs, detail: `${base} ÷ ${f2(pack)} biji/dus = ${dus} dus ${ref.name}` };
  }
  return { qty: pcs, unit: 'biji', pcs, detail: `${base} ${ref.name}` };
}

/** Pipa (spek BATANG): panjang jalur → batang. */
export function pipeBatang(m: number, ref: RoofMatRef, specs?: MasterMaterialSpec[]): PieceQty | null {
  if (!(m > 0)) return null;
  const v = activeV(specs?.find((s) => s.spec_id === ref.spec_id));
  const L = v ? num(v.len_m) : num(ref.len_m);
  if (!(L > 0)) return null;
  const waste = 1 + num(v?.waste_pct) / 100;
  const n = Math.ceil((m * waste) / L - 1e-9);
  return { qty: n, unit: 'batang', detail: `${f2(m)} m${num(v?.waste_pct) ? ` + sisa ${f2(num(v?.waste_pct))}%` : ''} ÷ ${f2(L)} m/batang = ${n} batang ${ref.name}` };
}

export const pipeKey = (kind: string, size: string) => `${kind}|${size}`;

/** Spek pipa untuk satu jenis & ukuran (khusus ukuran → default semua pipa). */
export function pipeRef(site: RabSiteModel, kind: string, size: string): RoofMatRef | undefined {
  const m = site.mat_pick?.pipe;
  return m?.[pipeKey(kind, size)] || m?.['*'];
}
