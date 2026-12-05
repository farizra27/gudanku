/**
 * RaB.Ku — perhitungan murni (tanpa I/O): total RAB/RAP, margin, contingency, fee, PPN,
 * simulasi tawar-menawar klien (Cara A & Cara B), pembulatan, dan Pre-Lock Guardrail.
 */
import type { RabHeader, RabRapBreakdown, RabWorkItem } from '@/types/rab';
import { THIN_MARGIN_PCT } from './rabDefaults';

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const num = (n: unknown) => (Number.isFinite(Number(n)) ? Number(n) : 0);

/** ROUNDUP ke kelipatan (Rp. 500 / 1.000 / 5.000). */
export function roundUpTo(value: number, step: number): number {
  if (!step || step <= 0) return value;
  return Math.ceil(num(value) / step - 1e-9) * step;
}

export function breakdownSubtotal(b: Pick<RabRapBreakdown, 'qty' | 'unit_price_rap'>): number {
  return num(b.qty) * num(b.unit_price_rap);
}

/** Mode RINCI: harga satuan RAP = SUM(subtotal rincian) / volume. */
export function rinciUnitPrice(volume: number, breakdowns: RabRapBreakdown[]): number {
  const v = num(volume);
  if (v <= 0) return 0;
  return breakdowns.reduce((s, b) => s + breakdownSubtotal(b), 0) / v;
}

/** Pengali Grand Total terhadap subtotal bersih: (1 + fee) × (1 + PPN). PPN dihitung dari subtotal + fee. */
export function grandMultiplier(h: Pick<RabHeader, 'enable_management_fee' | 'management_fee_pct' | 'enable_ppn' | 'ppn_pct'>): number {
  const fee = h.enable_management_fee ? num(h.management_fee_pct) / 100 : 0;
  const ppn = h.enable_ppn ? num(h.ppn_pct) / 100 : 0;
  return (1 + fee) * (1 + ppn);
}

export interface DiscountAResult {
  /** Harga satuan RAB efektif per item (hanya item yang dipotong). */
  adjustedPrice: Map<string, number>;
  requiredCut: number;
  achievedCut: number;
  shortfall: number;
}

/**
 * Cara A: turunkan unit_price_rab item tercentang (is_discountable) secara proporsional terhadap
 * nilai RAB-nya, tidak pernah di bawah harga RAP (margin minimal 0). Tidak mengubah data tersimpan:
 * harga efektif dihitung saat toggle ON, sehingga harga asli tetap utuh saat toggle OFF.
 */
export function computeDiscountA(header: RabHeader, items: RabWorkItem[]): DiscountAResult {
  const adjustedPrice = new Map<string, number>();
  const empty = { adjustedPrice, requiredCut: 0, achievedCut: 0, shortfall: 0 };
  if (!header.discount_mode_a_enabled || header.client_target_price == null) return empty;
  const gross = items.reduce((s, it) => s + num(it.volume) * num(it.unit_price_rab), 0);
  const neededNet = num(header.client_target_price) / grandMultiplier(header);
  const requiredCut = Math.max(0, gross - neededNet);
  if (requiredCut <= 0) return { ...empty, requiredCut: 0 };

  // Water-filling: potong proporsional, item yang mentok di RAP dikeluarkan lalu sisa dibagi ulang.
  const pool = items
    .filter((it) => it.is_discountable && num(it.volume) > 0 && num(it.unit_price_rab) > num(it.unit_price_rap))
    .map((it) => ({ it, price: num(it.unit_price_rab), floor: num(it.unit_price_rap) }));
  let remaining = requiredCut;
  for (let iter = 0; iter < 8 && remaining > 0.5; iter++) {
    const active = pool.filter((p) => p.price - p.floor > 1e-6);
    const base = active.reduce((s, p) => s + num(p.it.volume) * p.price, 0);
    if (base <= 0) break;
    let cutThisRound = 0;
    for (const p of active) {
      const share = (num(p.it.volume) * p.price) / base;
      const wantCutTotal = remaining * share;
      const maxCutTotal = (p.price - p.floor) * num(p.it.volume);
      const cutTotal = Math.min(wantCutTotal, maxCutTotal);
      p.price -= cutTotal / num(p.it.volume);
      cutThisRound += cutTotal;
    }
    remaining -= cutThisRound;
    if (cutThisRound < 0.01) break;
  }
  for (const p of pool) if (p.price < num(p.it.unit_price_rab)) adjustedPrice.set(p.it.id, p.price);
  const achievedCut = requiredCut - Math.max(0, remaining);
  return { adjustedPrice, requiredCut, achievedCut, shortfall: Math.max(0, remaining) };
}

export interface ItemCalc {
  item: RabWorkItem;
  unitPriceRab: number; // efektif (setelah Cara A bila ON)
  totalRab: number;
  totalRap: number;
  margin: number;
  marginPct: number; // terhadap total RAB
  discounted: boolean;
}

export interface PhaseTotals {
  rab: number;
  rap: number;
  count: number;
}

export interface RabTotals {
  items: ItemCalc[];
  byId: Map<string, ItemCalc>;
  perPhase: Map<string, PhaseTotals>; // key = progress_master_id || ''
  subtotalRabGross: number; // sebelum Cara A
  discountA: number;
  discountB: number;
  subtotalRabNet: number; // setelah Cara A & B
  managementFee: number;
  ppn: number;
  grandTotal: number;
  subtotalRap: number;
  contingency: number;
  totalRap: number;
  netProfit: number;
  netProfitPct: number;
  discountAResult: DiscountAResult;
}

export function computeTotals(header: RabHeader, items: RabWorkItem[]): RabTotals {
  const discountAResult = computeDiscountA(header, items);
  const calcs: ItemCalc[] = items.map((item) => {
    const eff = discountAResult.adjustedPrice.get(item.id);
    const unitPriceRab = eff ?? num(item.unit_price_rab);
    const totalRab = num(item.volume) * unitPriceRab;
    const totalRap = num(item.volume) * num(item.unit_price_rap);
    const margin = totalRab - totalRap;
    return {
      item,
      unitPriceRab,
      totalRab,
      totalRap,
      margin,
      marginPct: totalRab > 0 ? (margin / totalRab) * 100 : totalRap > 0 ? -100 : 0,
      discounted: eff !== undefined,
    };
  });
  const perPhase = new Map<string, PhaseTotals>();
  for (const c of calcs) {
    const k = c.item.progress_master_id || '';
    const p = perPhase.get(k) || { rab: 0, rap: 0, count: 0 };
    p.rab += c.totalRab;
    p.rap += c.totalRap;
    p.count += 1;
    perPhase.set(k, p);
  }
  const subtotalRabGross = items.reduce((s, it) => s + num(it.volume) * num(it.unit_price_rab), 0);
  const afterA = calcs.reduce((s, c) => s + c.totalRab, 0);
  const discountA = subtotalRabGross - afterA;
  // Cara A & Cara B tidak dipakai bersamaan (toggle saling mengunci); bila A ON, B diabaikan.
  const discountB = header.discount_mode_a_enabled ? 0 : Math.min(afterA, Math.max(0, num(header.discount_mode_b_amount)));
  const subtotalRabNet = afterA - discountB;
  const managementFee = header.enable_management_fee ? (subtotalRabNet * num(header.management_fee_pct)) / 100 : 0;
  const ppn = header.enable_ppn ? ((subtotalRabNet + managementFee) * num(header.ppn_pct)) / 100 : 0;
  const grandTotal = subtotalRabNet + managementFee + ppn;
  const subtotalRap = calcs.reduce((s, c) => s + c.totalRap, 0);
  const contingency = (subtotalRap * num(header.contingency_pct)) / 100;
  const totalRap = subtotalRap + contingency;
  // PPN = titipan pajak, bukan pendapatan → profit dihitung dari subtotal bersih + fee.
  const revenue = subtotalRabNet + managementFee;
  const netProfit = revenue - totalRap;
  return {
    items: calcs,
    byId: new Map(calcs.map((c) => [c.item.id, c])),
    perPhase,
    subtotalRabGross,
    discountA,
    discountB,
    subtotalRabNet,
    managementFee,
    ppn,
    grandTotal,
    subtotalRap,
    contingency,
    totalRap,
    netProfit,
    netProfitPct: revenue > 0 ? (netProfit / revenue) * 100 : 0,
    discountAResult,
  };
}

export interface NegotiationSuggestion {
  calc: ItemCalc;
  safe: boolean; // margin cukup besar untuk dipotong
  maxCut: number; // potongan maksimum sampai margin 0
}

export interface NegotiationAnalysis {
  currentGrand: number;
  target: number;
  requestedCut: number; // rupiah di Grand Total
  requestedCutPct: number; // negatif = potongan (mis. -10)
  requiredNetCut: number; // rupiah di subtotal sebelum fee/PPN
  totalSafeRoom: number; // total margin item aman
  feasible: boolean;
  suggestions: NegotiationSuggestion[];
}

/** Simulasi tawar-menawar: hitung persen potongan + rekomendasi item bermargin besar yang aman dipotong. */
export function analyzeNegotiation(header: RabHeader, items: RabWorkItem[], target: number): NegotiationAnalysis {
  // Selalu dihitung dari harga asli (tanpa Cara A/B) agar rekomendasi stabil.
  const plain = computeTotals({ ...header, discount_mode_a_enabled: false, discount_mode_b_amount: 0 }, items);
  const currentGrand = plain.grandTotal;
  const requestedCut = Math.max(0, currentGrand - target);
  const requiredNetCut = requestedCut / grandMultiplier(header);
  const suggestions = plain.items
    .filter((c) => c.totalRab > 0)
    .map((c) => ({ calc: c, safe: c.marginPct >= THIN_MARGIN_PCT, maxCut: Math.max(0, c.margin) }))
    .sort((a, b) => b.calc.marginPct - a.calc.marginPct);
  const totalSafeRoom = suggestions.filter((s) => s.safe).reduce((s, x) => s + x.maxCut, 0);
  return {
    currentGrand,
    target,
    requestedCut,
    requestedCutPct: currentGrand > 0 ? -(requestedCut / currentGrand) * 100 : 0,
    requiredNetCut,
    totalSafeRoom,
    feasible: totalSafeRoom >= requiredNetCut,
    suggestions,
  };
}

// ---------------------------------------------------------------------------
// Pre-Lock Guardrail ("Periksa Dulu")
// ---------------------------------------------------------------------------
export interface PhaseRef {
  id: string; // progress_master_id
  name: string;
  /** Label lantai fase (Master Lantai), mis. "Lantai 2". Opsional. */
  floorName?: string;
}

export type PreLockIssueKind = 'FASE_KOSONG' | 'MATERIAL_TANPA_UPAH' | 'CEK_HARGA' | 'HARGA_NOL';

export interface PreLockIssue {
  kind: PreLockIssueKind;
  phaseId: string;
  phaseName: string;
  message: string;
  /** Boleh dikonfirmasi "fase memang tidak dikerjakan" (hanya FASE_KOSONG). */
  skippable: boolean;
}

/**
 * Pre-Lock "Periksa Dulu" untuk lembar ala Excel (Update 5 Des 2026). Fase Gudangku tidak lagi
 * dipilih pembuat RAB, jadi pemeriksaan berlaku untuk seluruh RAB (bukan per fase) dan "fase kosong"
 * tidak lagi menahan Kunci RAB. `items` = baris ITEM saja.
 */
export function runPreLockCheck(
  _header: RabHeader,
  _phases: PhaseRef[],
  items: RabWorkItem[],
  breakdowns: RabRapBreakdown[]
): PreLockIssue[] {
  const issues: PreLockIssue[] = [];
  const ids = new Set(items.map((i) => i.id));
  const bds = breakdowns.filter((b) => ids.has(b.work_item_id));
  const hasMaterial = bds.some((b) => b.cost_category === 'MATERIAL');
  const hasLabor = bds.some((b) => b.cost_category === 'UPAH' || b.cost_category === 'SUBKON');
  const base = { phaseId: '', phaseName: '', skippable: false };
  if (hasMaterial && !hasLabor) {
    issues.push({ ...base, kind: 'MATERIAL_TANPA_UPAH', message: 'Rincian modal berisi material tetapi belum ada biaya Upah Tukang / Subkon.' });
  }
  const cek = items.filter((i) => i.highlight_status === 'CEK_HARGA');
  if (cek.length > 0) {
    issues.push({ ...base, kind: 'CEK_HARGA', message: `${cek.length} baris masih bertanda merah "Cek Harga".` });
  }
  const zero = items.filter((i) => num(i.volume) > 0 && num(i.unit_price_rab) <= 0 && i.work_name.trim());
  if (zero.length > 0) {
    issues.push({ ...base, kind: 'HARGA_NOL', message: `${zero.length} baris belum punya Harga Satuan.` });
  }
  return issues;
}

/** Normalisasi nama pekerjaan untuk pustaka harga & pencocokan checklist. */
export function normalizeWorkName(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9²³ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatPct(n: number, digits = 1): string {
  const v = Number.isFinite(n) ? n : 0;
  return `${v.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: digits })}%`;
}
