/**
 * RaB.Ku — nilai bawaan. ID aturan bawaan SAMA dengan seed di supabase/migration_rab_notulen1.sql,
 * sehingga seed dari HP Owner/Admin mana pun tidak menimbulkan data ganda di sync_records.
 */
import type { CostCategory, HighlightStatus, RabCompanionRule } from '@/types/rab';

type DefaultRule = Pick<RabCompanionRule, 'id' | 'trigger_keyword' | 'suggested_category' | 'suggested_item_name' | 'suggested_unit'>;

export const DEFAULT_COMPANION_RULES: DefaultRule[] = [
  { id: '7ab00000-0000-4000-8000-000000000001', trigger_keyword: 'Kamar Mandi', suggested_category: 'MATERIAL', suggested_item_name: 'Waterproofing coating lantai & dinding basah', suggested_unit: 'm²' },
  { id: '7ab00000-0000-4000-8000-000000000002', trigger_keyword: 'Kamar Mandi', suggested_category: 'MATERIAL', suggested_item_name: 'Floor drain stainless', suggested_unit: 'bh' },
  { id: '7ab00000-0000-4000-8000-000000000003', trigger_keyword: 'Kamar Mandi', suggested_category: 'MATERIAL', suggested_item_name: 'Semen instan perekat keramik / nat', suggested_unit: 'sak' },
  { id: '7ab00000-0000-4000-8000-000000000004', trigger_keyword: 'Kamar Mandi', suggested_category: 'UPAH', suggested_item_name: 'Upah tukang keramik & sanitair', suggested_unit: 'm²' },
  { id: '7ab00000-0000-4000-8000-000000000005', trigger_keyword: 'Dinding Kamar Mandi', suggested_category: 'MATERIAL', suggested_item_name: 'Waterproofing dinding s.d. tinggi 1,8 m', suggested_unit: 'm²' },
  { id: '7ab00000-0000-4000-8000-000000000006', trigger_keyword: 'Besi', suggested_category: 'MATERIAL', suggested_item_name: 'Kawat bendrat', suggested_unit: 'kg' },
  { id: '7ab00000-0000-4000-8000-000000000007', trigger_keyword: 'Besi', suggested_category: 'MATERIAL', suggested_item_name: 'Beton decking / tahu beton', suggested_unit: 'bh' },
  { id: '7ab00000-0000-4000-8000-000000000008', trigger_keyword: 'Besi', suggested_category: 'ALAT', suggested_item_name: 'Bar cutter / bar bender', suggested_unit: 'hari' },
  { id: '7ab00000-0000-4000-8000-000000000009', trigger_keyword: 'Besi', suggested_category: 'UPAH', suggested_item_name: 'Upah tukang besi (pembesian)', suggested_unit: 'kg' },
  { id: '7ab00000-0000-4000-8000-00000000000a', trigger_keyword: 'Keramik', suggested_category: 'MATERIAL', suggested_item_name: 'Semen instan perekat keramik', suggested_unit: 'sak' },
  { id: '7ab00000-0000-4000-8000-00000000000b', trigger_keyword: 'Keramik', suggested_category: 'MATERIAL', suggested_item_name: 'Nat keramik', suggested_unit: 'kg' },
  { id: '7ab00000-0000-4000-8000-00000000000c', trigger_keyword: 'Keramik', suggested_category: 'MATERIAL', suggested_item_name: 'Klip / spacer perata keramik', suggested_unit: 'pak' },
  { id: '7ab00000-0000-4000-8000-00000000000d', trigger_keyword: 'Keramik', suggested_category: 'ALAT', suggested_item_name: 'Mesin potong keramik', suggested_unit: 'hari' },
  { id: '7ab00000-0000-4000-8000-00000000000e', trigger_keyword: 'Keramik', suggested_category: 'UPAH', suggested_item_name: 'Upah pasang keramik', suggested_unit: 'm²' },
  { id: '7ab00000-0000-4000-8000-00000000000f', trigger_keyword: 'Pipa', suggested_category: 'MATERIAL', suggested_item_name: 'Fitting pipa (elbow, tee, sock)', suggested_unit: 'bh' },
  { id: '7ab00000-0000-4000-8000-000000000010', trigger_keyword: 'Pipa', suggested_category: 'MATERIAL', suggested_item_name: 'Lem pipa PVC', suggested_unit: 'kaleng' },
  { id: '7ab00000-0000-4000-8000-000000000011', trigger_keyword: 'Pipa', suggested_category: 'MATERIAL', suggested_item_name: 'Klem pipa', suggested_unit: 'bh' },
  { id: '7ab00000-0000-4000-8000-000000000012', trigger_keyword: 'Pipa', suggested_category: 'UPAH', suggested_item_name: 'Upah tukang pipa / plumbing', suggested_unit: 'titik' },
  { id: '7ab00000-0000-4000-8000-000000000013', trigger_keyword: 'Cat', suggested_category: 'MATERIAL', suggested_item_name: 'Cat dasar / plamir', suggested_unit: 'kg' },
  { id: '7ab00000-0000-4000-8000-000000000014', trigger_keyword: 'Cat', suggested_category: 'MATERIAL', suggested_item_name: 'Amplas', suggested_unit: 'lembar' },
  { id: '7ab00000-0000-4000-8000-000000000015', trigger_keyword: 'Cat', suggested_category: 'ALAT', suggested_item_name: 'Kuas & roll cat', suggested_unit: 'set' },
  { id: '7ab00000-0000-4000-8000-000000000016', trigger_keyword: 'Cat', suggested_category: 'UPAH', suggested_item_name: 'Upah tukang cat', suggested_unit: 'm²' },
];

/** Satuan umum (bisa diketik bebas juga). */
export const RAB_UNITS = ['m²', 'm³', "m'", 'titik', 'unit', 'ls', 'bh', 'kg', 'set', 'hari', 'sak', 'batang', 'lembar'];

/** Satuan yang TIDAK diskalakan saat "Salin dari RAB Proyek Lain" + rasio luas tanah. */
export const NON_SCALING_UNITS = new Set(['ls', 'unit', 'titik', 'bh', 'set', 'paket']);

export const COST_CATEGORY_LABEL: Record<CostCategory, string> = {
  MATERIAL: 'Material',
  ALAT: 'Alat',
  UPAH: 'Upah Tukang',
  SUBKON: 'Subkon',
};

export const HIGHLIGHT_LABEL: Record<HighlightStatus, string> = {
  FIX: 'Fix',
  PERKIRAAN: 'Perkiraan',
  CEK_HARGA: 'Cek Harga',
};

/** Stabilo baris (token status Dsg.Sys-30.11.26: emerald / amber / red, otomatis versi Mode Malam). */
export const HIGHLIGHT_CLASS: Record<HighlightStatus, { row: string; chip: string; dot: string }> = {
  FIX: { row: 'bg-emerald-50', chip: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  PERKIRAAN: { row: 'bg-amber-50', chip: 'border-amber-200 bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
  CEK_HARGA: { row: 'bg-red-50', chip: 'border-red-200 bg-red-50 text-red-700', dot: 'bg-red-500' },
};

/**
 * Pembeda warna tegas kolom Penawaran Klien (RAB) vs Modal Internal (RAP).
 * RAB = biru (sky), RAP = ungu (violet). Kelas status ini sudah punya versi Mode Malam di globals.css.
 */
export const RAB_TONE = {
  head: 'bg-sky-100 text-sky-800',
  cell: 'bg-sky-50',
  text: 'text-sky-700',
  border: 'border-sky-200',
  chip: 'border-sky-200 bg-sky-50 text-sky-700',
};
export const RAP_TONE = {
  head: 'bg-violet-100 text-violet-800',
  cell: 'bg-violet-50',
  text: 'text-violet-700',
  border: 'border-violet-200',
  chip: 'border-violet-200 bg-violet-50 text-violet-700',
};

/** Ambang margin tipis: item di bawah ini dikunci merah pada simulasi diskon. */
export const THIN_MARGIN_PCT = 10;
