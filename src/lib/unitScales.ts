/**
 * Notulen 9 — Master Skala Satuan (Master_Unit_Scales).
 * Templat satuan beli & konversi berjenjang 1–3 tingkat. Nilai konversi otomatis mengisi form Material,
 * tetapi tetap bisa diedit manual per barang / merk / toko.
 *
 * Pemetaan ke record Material (tanpa mengubah rumus stok lama):
 *   tingkat 1 = purchase_unit
 *   tingkat 2 = level_2_unit, isi per tingkat 1 = packs_per_box
 *   tingkat 3 = level_3_unit, isi per tingkat 2 = pcs_per_pack (disalin ke conv_2_to_3)
 * Stok selalu dihitung di satuan terkecil yang dipakai. Konversi pecahan (misal 1 Botol = 0,5 Liter)
 * tidak dipakai untuk menghitung stok: stok dihitung per Botol dan konversinya disimpan sebagai catatan.
 */
import { db } from './dexieDb';
import type { MasterUnitScale, MaterialRecord } from '@/types/database';

const SEED_FLAG = 'notulen9_scales_seeded';

/** UUID tetap agar seed yang sama di beberapa HP tidak menjadi data ganda saat sinkron. */
export const SEED_UNIT_SCALES: Array<Omit<MasterUnitScale, 'created_at'>> = [
  { scale_id: '9a9e0001-0000-4000-8000-000000000001', scale_name: 'Kayu / Bambu (Kubik → Lonjor)', item_scope: 'MATERIAL', level_1_unit: 'Kubik', level_2_unit: 'Lonjor', default_l1_to_l2: 52, level_3_unit: null, default_l2_to_l3: null, notes: 'Contoh kayu: ±52 lonjor per kubik (sesuaikan ukuran kayu).' },
  { scale_id: '9a9e0001-0000-4000-8000-000000000002', scale_name: 'Keramik / Granit (Box → Biji)', item_scope: 'MATERIAL', level_1_unit: 'Box', level_2_unit: 'Biji', default_l1_to_l2: 10, level_3_unit: null, default_l2_to_l3: null, notes: 'Granit umumnya 2–6 biji/box, keramik 10–16 biji/box.' },
  { scale_id: '9a9e0001-0000-4000-8000-000000000003', scale_name: 'Isian Cutter / Baut / Paku (Box → Pack → Biji)', item_scope: 'MATERIAL', level_1_unit: 'Box', level_2_unit: 'Pack', default_l1_to_l2: 10, level_3_unit: 'Biji', default_l2_to_l3: 10, notes: null },
  { scale_id: '9a9e0001-0000-4000-8000-000000000004', scale_name: 'Air Bersih (Tandon / Tangki)', item_scope: 'MATERIAL', level_1_unit: 'Tandon/Tangki', level_2_unit: null, default_l1_to_l2: null, level_3_unit: null, default_l2_to_l3: null, notes: null },
  { scale_id: '9a9e0001-0000-4000-8000-000000000005', scale_name: 'Cat / Thinner — Botol 0.5 Liter', item_scope: 'MATERIAL', level_1_unit: 'Botol', level_2_unit: 'Liter', default_l1_to_l2: 0.5, level_3_unit: null, default_l2_to_l3: null, notes: null },
  { scale_id: '9a9e0001-0000-4000-8000-000000000006', scale_name: 'Cat / Thinner — Kaleng Kecil 2 Liter', item_scope: 'MATERIAL', level_1_unit: 'Kaleng', level_2_unit: 'Liter', default_l1_to_l2: 2, level_3_unit: null, default_l2_to_l3: null, notes: null },
  { scale_id: '9a9e0001-0000-4000-8000-000000000007', scale_name: 'Cat / Thinner — Kaleng Besar 5 Liter', item_scope: 'MATERIAL', level_1_unit: 'Kaleng', level_2_unit: 'Liter', default_l1_to_l2: 5, level_3_unit: null, default_l2_to_l3: null, notes: null },
  { scale_id: '9a9e0001-0000-4000-8000-000000000008', scale_name: 'Cat / Thinner — Pail (16–25 Kg)', item_scope: 'MATERIAL', level_1_unit: 'Pail', level_2_unit: 'Kg', default_l1_to_l2: 20, level_3_unit: null, default_l2_to_l3: null, notes: 'Isi pail 16–25 Kg tergantung merk: edit per barang.' },
  { scale_id: '9a9e0001-0000-4000-8000-000000000009', scale_name: 'Material Curah / Paku Kiloan (Kg)', item_scope: 'MATERIAL', level_1_unit: 'Kg', level_2_unit: null, default_l1_to_l2: null, level_3_unit: null, default_l2_to_l3: null, notes: null },
  { scale_id: '9a9e0001-0000-4000-8000-00000000000a', scale_name: 'Aset Satu Kesatuan (Set)', item_scope: 'ASET', level_1_unit: 'Set', level_2_unit: null, default_l1_to_l2: null, level_3_unit: null, default_l2_to_l3: null, notes: 'Isi kelengkapan set ditulis per SKU (misal 1x Bor, 2x Baterai, 1x Charger).' },
];

/**
 * Notulen 10: skala "Manual" — daftar satuan bebas (Box, Sak, Pickup, Biji, Pack, Meter, + Batang, Lembar, ...)
 * yang dipakai pilihan "Manual" di form Material. Tampil & bisa diedit di Master Skala Satuan.
 */
export const MANUAL_SCALE_ID = '9a9e0001-0000-4000-8000-00000000000b';
export const MANUAL_SCALE_NAME = 'Manual';
export const DEFAULT_MANUAL_UNITS = ['Box', 'Sak', 'Pickup', 'Biji', 'Pack', 'Meter'];

export function isManualScale(s: Pick<MasterUnitScale, 'scale_id' | 'scale_name'> | null | undefined): boolean {
  return Boolean(s) && (s!.scale_id === MANUAL_SCALE_ID || s!.scale_name.trim().toLowerCase() === 'manual');
}

/** Bersihkan daftar satuan: trim, buang kosong & duplikat (tidak peka huruf besar/kecil). */
export function cleanUnitList(units: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const u of units) {
    const t = String(u ?? '').trim();
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out;
}

/** Satuan pilihan "Manual" di form Material (dari skala Manual; fallback daftar bawaan). */
export function getManualUnits(scales: MasterUnitScale[] | null | undefined): string[] {
  const manual = (scales || []).find((s) => isManualScale(s));
  const list = cleanUnitList(manual?.custom_units || []);
  return list.length > 0 ? list : DEFAULT_MANUAL_UNITS;
}

/** Seed skala Manual sekali per perangkat (tidak menimpa daftar yang sudah diedit user). */
export async function ensureNotulen10ManualScale(): Promise<void> {
  const flag = await db.app_meta.get('notulen10_manual_scale_seeded');
  if (flag?.value) return;
  const all = await db.master_unit_scales.toArray();
  if (!all.some((s) => isManualScale(s))) {
    await db.master_unit_scales.put({
      scale_id: MANUAL_SCALE_ID,
      scale_name: MANUAL_SCALE_NAME,
      item_scope: 'MATERIAL',
      level_1_unit: 'Manual',
      level_2_unit: null,
      default_l1_to_l2: null,
      level_3_unit: null,
      default_l2_to_l3: null,
      notes: 'Daftar satuan bebas untuk pilihan "Manual" di form Material (misal Batang untuk pipa, Lembar untuk triplek).',
      custom_units: [...DEFAULT_MANUAL_UNITS],
      created_at: new Date().toISOString(),
    });
  }
  await db.app_meta.put({ key: 'notulen10_manual_scale_seeded', value: true });
}

/** Seed sekali per perangkat bila tabel masih kosong (tidak menimpa data yang sudah diedit). */
export async function ensureNotulen9Scales(): Promise<void> {
  const flag = await db.app_meta.get(SEED_FLAG);
  if (flag?.value) return;
  const count = await db.master_unit_scales.count();
  if (count === 0) {
    const now = new Date().toISOString();
    await db.master_unit_scales.bulkPut(SEED_UNIT_SCALES.map((s) => ({ ...s, created_at: now })));
  }
  await db.app_meta.put({ key: SEED_FLAG, value: true });
}

export function isWholeConversion(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 1 && Number.isInteger(n);
}

export function formatConv(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '-';
  return Number(n).toLocaleString('id-ID', { maximumFractionDigits: 3 });
}

/** Ringkasan rantai satuan: "1 Box = 10 Pack · 1 Pack = 10 Biji". */
export function describeScale(
  s: Pick<MasterUnitScale, 'level_1_unit' | 'level_2_unit' | 'default_l1_to_l2' | 'level_3_unit' | 'default_l2_to_l3'> &
    Partial<Pick<MasterUnitScale, 'scale_id' | 'scale_name' | 'custom_units' | 'uncertain_conversion'>>
): string {
  if (s.scale_id && s.scale_name !== undefined && isManualScale({ scale_id: s.scale_id, scale_name: s.scale_name })) {
    const list = cleanUnitList(s.custom_units || []);
    return `Satuan bebas: ${(list.length > 0 ? list : DEFAULT_MANUAL_UNITS).join(', ')}`;
  }
  const parts: string[] = [];
  if (s.level_2_unit) parts.push(`1 ${s.level_1_unit} = ${formatConv(s.default_l1_to_l2)} ${s.level_2_unit}`);
  if (s.level_2_unit && s.level_3_unit) parts.push(`1 ${s.level_2_unit} = ${formatConv(s.default_l2_to_l3)} ${s.level_3_unit}`);
  if (parts.length > 0 && s.uncertain_conversion) parts[0] = `1 ${s.level_1_unit} ≈ ${formatConv(s.default_l1_to_l2)} ${s.level_2_unit} (hitung nyata saat datang)`;
  return parts.length > 0 ? parts.join(' · ') : `Satuan tunggal: ${s.level_1_unit}`;
}

/**
 * Nilai form Material dari sebuah skala: konversi bulat ≥ 1 dipakai untuk hitung stok,
 * konversi pecahan disimpan sebagai catatan (stok dihitung di satuan tingkat 1).
 */
export function materialFieldsFromScale(s: MasterUnitScale): {
  purchase_unit: string;
  level_2_unit: string | null;
  level_3_unit: string | null;
  packs_per_box: number;
  pcs_per_pack: number;
  custom_conversion_note: string | null;
} {
  const notes: string[] = [];
  let level2: string | null = null;
  let level3: string | null = null;
  let packs = 1;
  let pcs = 1;
  // Update 10 Des 2026: skala "konversi tidak pasti" (hebel Kubik → Biji) — stok SELALU di satuan tingkat 2,
  // konversi dibulatkan sebagai perkiraan; jumlah nyata diisi saat Masuk Suplier.
  if (s.uncertain_conversion && s.level_2_unit && !s.level_3_unit && Number(s.default_l1_to_l2) > 0) {
    return {
      purchase_unit: s.level_1_unit,
      level_2_unit: s.level_2_unit,
      level_3_unit: null,
      packs_per_box: Math.max(1, Math.round(Number(s.default_l1_to_l2))),
      pcs_per_pack: 1,
      custom_conversion_note: `±${formatConv(s.default_l1_to_l2)} ${s.level_2_unit} per ${s.level_1_unit} (hitung nyata saat datang)`,
    };
  }
  if (s.level_2_unit) {
    if (isWholeConversion(s.default_l1_to_l2)) {
      level2 = s.level_2_unit;
      packs = s.default_l1_to_l2;
      if (s.level_3_unit) {
        if (isWholeConversion(s.default_l2_to_l3)) {
          level3 = s.level_3_unit;
          pcs = s.default_l2_to_l3;
        } else if (s.default_l2_to_l3) {
          notes.push(`1 ${s.level_2_unit} = ${formatConv(s.default_l2_to_l3)} ${s.level_3_unit}`);
        }
      }
    } else if (s.default_l1_to_l2) {
      notes.push(`1 ${s.level_1_unit} = ${formatConv(s.default_l1_to_l2)} ${s.level_2_unit}`);
    }
  }
  return {
    purchase_unit: s.level_1_unit,
    level_2_unit: level2,
    level_3_unit: level3,
    packs_per_box: packs,
    pcs_per_pack: pcs,
    custom_conversion_note: notes.length > 0 ? notes.join(' · ') : null,
  };
}

/** Label satuan tingkat 2 sebuah material (data lama = "Pack"). */
export function getLevel2Label(mat: Pick<MaterialRecord, 'level_2_unit'> | undefined | null): string {
  return (mat?.level_2_unit || '').trim() || 'Pack';
}
