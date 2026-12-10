/**
 * Update 10 Des 2026 — Skala satuan di Mutasi Barang › Masuk Suplier.
 *
 *  - Material berjenjang (Box → Pack → Biji, Kubik → Lonjor, ...) bisa diinput di satuan mana pun
 *    dari skalanya; jumlah diubah ke satuan dasar dan harga ke harga per Satuan Beli.
 *  - Skala "konversi tidak pasti" (hebel Kubik → Biji): nota diisi DUA satuan — jumlah Kubik dan
 *    jumlah Biji nyata yang datang. Stok bertambah sebanyak Biji; harga diisi per Kubik dan
 *    harga per Biji = total ÷ jumlah Biji.
 *  - Alat "Ubah Stok ke Satuan Terkecil": material lama yang stoknya masih dihitung per Kubik
 *    dipindah ke skala hebel (stok & riwayat transaksi × isi per Kubik), dengan pratinjau.
 *
 * Semua perubahan lewat Dexie (offline-first) sehingga ikut sinkron ke Supabase lewat sync_records.
 */
import { db } from './dexieDb';
import { assertRole, getActiveUser, getBaseUnitLabel } from './inventoryEngine';
import type { AppDatabaseSnapshot, MasterUnitScale, MaterialRecord, MaterialStock, MaterialTransaction } from '@/types/database';

type ScaleList = MasterUnitScale[] | null | undefined;

/** Skala "konversi tidak pasti" yang ditautkan ke material (kosong bila tidak ada). */
export function getUncertainScale(mat: MaterialRecord | null | undefined, scales: ScaleList): MasterUnitScale | null {
  if (!mat?.unit_scale_id) return null;
  const sc = (scales || []).find((s) => s.scale_id === mat.unit_scale_id);
  return sc?.uncertain_conversion && sc.level_2_unit ? sc : null;
}

/** Stok material sudah dihitung di satuan tingkat 2 (Biji) — syarat mode isi dua satuan. */
export function isStockInLevel2(mat: MaterialRecord | null | undefined): boolean {
  return Boolean(mat?.level_2_unit) && Number(mat?.packs_per_box || 1) > 1 && Number(mat?.pcs_per_pack || 1) <= 1;
}

/** Masuk Suplier memakai mode "isi Kubik & Biji" untuk material ini. */
export function isUncertainMaterial(mat: MaterialRecord | null | undefined, scales: ScaleList): boolean {
  if (!mat || !isStockInLevel2(mat)) return false;
  return Boolean(mat.uncertain_conversion) || Boolean(getUncertainScale(mat, scales));
}

/** Skala material tidak pasti, tetapi stok lamanya masih per satuan tingkat 1 → perlu Ubah Stok dulu. */
export function needsBaseConversion(mat: MaterialRecord | null | undefined, scales: ScaleList): boolean {
  if (!mat) return false;
  return Boolean(getUncertainScale(mat, scales)) && !isStockInLevel2(mat);
}

/** Isi satuan dasar per 1 satuan tertentu (Box = packs×pcs, Pack = pcs, dasar = 1). */
export function basePerUnit(mat: MaterialRecord, unit: string): number {
  const packs = Math.max(1, Number(mat.packs_per_box || 1));
  const pcs = Math.max(1, Number(mat.pcs_per_pack || 1));
  if (unit === mat.purchase_unit) return packs * pcs;
  const l2 = (mat.level_2_unit || '').trim() || 'Pack';
  if (unit === l2 && packs > 1 && pcs > 1) return pcs;
  return 1;
}

export interface SupplierMatLineInput {
  qty: number; // dalam Satuan Beli (boleh pecahan, misal 0,5 Box)
  price_per_unit: number; // per Satuan Beli
  base_qty?: number | null; // jumlah satuan dasar yang masuk stok (dipakai bila terisi)
  input_unit?: string | null;
  input_qty?: number | null;
  l1_qty?: number | null; // jumlah Kubik nyata (mode isi dua satuan)
}

/** Label jumlah sebuah baris nota: "10 Kubik (832 Biji)" / "5 Pack (0,5 Box)" / "3 Sak". */
export function supplierQtyLabel(mat: MaterialRecord | undefined, line: SupplierMatLineInput): string {
  if (!mat) return `${line.qty}`;
  const fmt = (n: number) => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 3 });
  const base = getBaseUnitLabel(mat);
  if (line.l1_qty && line.base_qty) return `${fmt(line.l1_qty)} ${mat.purchase_unit} (${fmt(line.base_qty)} ${base})`;
  if (line.input_unit && line.input_unit !== mat.purchase_unit && line.input_qty) {
    return `${fmt(line.input_qty)} ${line.input_unit} (${fmt(line.qty)} ${mat.purchase_unit})`;
  }
  return `${fmt(line.qty)} ${mat.purchase_unit}`;
}

/** Label jumlah batch/transaksi yang sudah tersimpan (Riwayat Harga, Detail Batch, Detail Material). */
export function storedQtyLabel(
  mat: MaterialRecord | undefined,
  rec: Pick<MaterialStock, 'input_unit' | 'input_qty' | 'l1_qty'> | Pick<MaterialTransaction, 'input_unit' | 'input_qty' | 'l1_qty'>,
  baseQty: number
): string | null {
  if (!mat) return null;
  const fmt = (n: number) => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 3 });
  if (rec.l1_qty) return `${fmt(rec.l1_qty)} ${mat.purchase_unit} (${fmt(baseQty)} ${getBaseUnitLabel(mat)})`;
  if (rec.input_unit && rec.input_qty && rec.input_unit !== mat.purchase_unit) {
    const factor = Math.max(1, Number(mat.packs_per_box || 1)) * Math.max(1, Number(mat.pcs_per_pack || 1));
    return `${fmt(rec.input_qty)} ${rec.input_unit} (${fmt(Math.round((baseQty / factor) * 1000) / 1000)} ${mat.purchase_unit})`;
  }
  return null;
}

// ============================================================================
// UBAH STOK KE SATUAN TERKECIL (material lama per Kubik → skala hebel per Biji)
// ============================================================================

export interface BaseConversionPreview {
  material: MaterialRecord;
  scale: MasterUnitScale;
  factor: number;
  stocks: Array<{ stock: MaterialStock; before: number; after: number; transitBefore: number; transitAfter: number }>;
  trxCount: number;
  totalBefore: number;
  totalAfter: number;
}

/** Hanya material yang stoknya masih di satuan tunggal (isi per Satuan Beli = 1) yang bisa diubah. */
export function canConvertToBase(mat: MaterialRecord | undefined): boolean {
  return Boolean(mat) && Number(mat!.packs_per_box || 1) <= 1 && Number(mat!.pcs_per_pack || 1) <= 1;
}

const mul = (n: number | null | undefined, f: number) =>
  n === null || n === undefined ? n : Math.round(Number(n) * f);

export function previewBaseConversion(
  snapshot: AppDatabaseSnapshot,
  materialId: string,
  scaleId: string,
  factorInput: number
): BaseConversionPreview {
  const material = snapshot.materials.find((m) => m.material_id === materialId);
  if (!material) throw new Error('Material tidak ditemukan.');
  const scale = (snapshot.master_unit_scales || []).find((s) => s.scale_id === scaleId);
  if (!scale || !scale.level_2_unit) throw new Error('Pilih skala 2 tingkat (misal Hebel Kubik → Biji).');
  if (!canConvertToBase(material)) {
    throw new Error(`${material.material_name} sudah dihitung per ${getBaseUnitLabel(material)}; tidak perlu diubah.`);
  }
  const factor = Math.round(Number(factorInput || 0));
  if (!(factor >= 2)) throw new Error(`Isi per ${scale.level_1_unit} minimal 2 ${scale.level_2_unit}.`);
  const stocks = snapshot.material_stocks
    .filter((s) => s.material_id === materialId)
    .map((s) => ({
      stock: s,
      before: Number(s.qty_available || 0),
      after: Math.round(Number(s.qty_available || 0) * factor),
      transitBefore: Number(s.qty_in_transit || 0),
      transitAfter: Math.round(Number(s.qty_in_transit || 0) * factor),
    }));
  const trxCount = snapshot.material_transactions.filter((t) => t.material_id === materialId).length;
  return {
    material,
    scale,
    factor,
    stocks,
    trxCount,
    totalBefore: stocks.reduce((a, s) => a + s.before + s.transitBefore, 0),
    totalAfter: stocks.reduce((a, s) => a + s.after + s.transitAfter, 0),
  };
}

/**
 * Terapkan Ubah Stok: material dipindah ke skala (Kubik → Biji, isi = factor), lalu semua jumlah
 * yang tersimpan di satuan lama (stok, riwayat transaksi, selisih bongkar muat) dikali factor.
 * Harga per satuan dasar di transaksi dibagi factor; harga per Satuan Beli (Kubik) tetap.
 */
export async function applyBaseConversion(snapshot: AppDatabaseSnapshot, preview: BaseConversionPreview): Promise<void> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Ubah Stok ke Satuan Terkecil');
  const { material, scale, factor } = preview;
  const fresh = await db.materials.get(material.material_id);
  if (!fresh || !canConvertToBase(fresh)) throw new Error('Material sudah diubah sebelumnya. Muat ulang halaman.');
  const now = new Date().toISOString();
  await db.transaction('rw', [db.materials, db.material_stocks, db.material_transactions, db.unloading_discrepancies], async () => {
    await db.materials.put({
      ...fresh,
      purchase_unit: scale.level_1_unit,
      unit_scale_id: scale.scale_id,
      level_2_unit: scale.level_2_unit,
      level_3_unit: null,
      conv_2_to_3: null,
      packs_per_box: factor,
      pcs_per_pack: 1,
      uncertain_conversion: Boolean(scale.uncertain_conversion),
      custom_conversion_note: `±${factor} ${scale.level_2_unit} per ${scale.level_1_unit} (hitung nyata saat datang)`,
      total_pcs_initial: Number(mul(fresh.total_pcs_initial, factor) || 0),
      qty_remaining: Number(mul(fresh.qty_remaining, factor) || 0),
      min_stock_alert: Number(mul(fresh.min_stock_alert, factor) || 0),
      updated_at: now,
    });
    const stocks = await db.material_stocks.where('material_id').equals(material.material_id).toArray();
    for (const s of stocks) {
      await db.material_stocks.put({
        ...s,
        qty_available: Number(mul(s.qty_available, factor) || 0),
        qty_received: mul(s.qty_received, factor) ?? undefined,
        qty_in_transit: mul(s.qty_in_transit, factor) ?? undefined,
        l1_qty: s.l1_qty ?? (s.qty_received ? Number(s.qty_received) : null),
        updated_at: now,
      });
    }
    const trxs = await db.material_transactions.where('material_id').equals(material.material_id).toArray();
    for (const t of trxs) {
      await db.material_transactions.put({
        ...t,
        quantity: Number(mul(t.quantity, factor) || 0),
        unit_price: Math.round((Number(t.unit_price || 0) / factor) * 100) / 100,
        qty_sent: mul(t.qty_sent, factor) ?? undefined,
        qty_received_good: mul(t.qty_received_good, factor) ?? undefined,
        qty_missing: mul(t.qty_missing, factor) ?? undefined,
        qty_damaged: mul(t.qty_damaged, factor) ?? undefined,
        qty_before: mul(t.qty_before, factor),
        qty_after: mul(t.qty_after, factor),
        l1_qty: t.l1_qty ?? (t.trx_type === 'MASUK_SUPPLIER' ? Number(t.quantity || 0) : null),
      });
    }
    const disc = await db.unloading_discrepancies.filter((d) => d.material_id === material.material_id).toArray();
    for (const d of disc) {
      await db.unloading_discrepancies.put({
        ...d,
        qty_expected: Number(mul(d.qty_expected, factor) || 0),
        qty_actual_good: Number(mul(d.qty_actual_good, factor) || 0),
        qty_variance: Number(mul(d.qty_variance, factor) || 0),
      });
    }
  });
}
