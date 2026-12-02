/**
 * Update 2 Des 2026 21:19 — Edit Harga / Input Harga Awal Beli dari menu Edit Unit (Detail Unit).
 * Mengganti harga beli unit (asset_units.purchase_price) yang diisi saat Tambah Aset, beserta tanggal belinya.
 * Harga lama tidak hilang: setiap perubahan dicatat di asset_units.price_log sehingga kenaikan / penurunan
 * harga bisa dilihat seperti data inflasi (Detail Unit & Riwayat Harga). Offline-first lewat Dexie, tanpa SQL.
 */
import { db } from './dexieDb';
import { assertRole, getActiveUser } from './inventoryEngine';
import { buildAssetSkuId, normalizeText } from './categoryEngine';
import type { AppDatabaseSnapshot, AssetUnit, UnitPriceLog } from '@/types/database';

const MAX_LOG = 50;

export async function updateUnitPurchasePrice(
  snapshot: AppDatabaseSnapshot,
  unitId: string,
  price: number,
  date?: string | null
): Promise<void> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Edit Harga Unit');
  const unit = (await db.asset_units.get(unitId)) || snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit) throw new Error('Unit aset tidak ditemukan.');
  const value = Math.round(Number(price || 0));
  if (!(value > 0)) throw new Error('Harga wajib lebih dari 0.');
  const newDate = (date || unit.purchase_date || '').slice(0, 10) || null;
  const oldPrice = Number(unit.purchase_price || 0);
  const oldDate = unit.purchase_date || null;
  if (oldPrice === value && oldDate === newDate) return;
  const now = new Date().toISOString();
  const entry: UnitPriceLog = { from_price: oldPrice, to_price: value, from_date: oldDate, to_date: newDate, at: now, by: user!.user_id };
  await db.asset_units.update(unitId, {
    purchase_price: value,
    ...(newDate ? { purchase_date: newDate } : {}),
    price_log: [entry, ...(unit.price_log || [])].slice(0, MAX_LOG),
    updated_at: now,
  });
}

export interface PriceChangeRow extends UnitPriceLog {
  unit_id: string;
  /** Persen perubahan dari harga lama; null bila harga lama Rp0 (Input Harga Awal Beli). */
  pct: number | null;
}

export function priceChangePct(from: number, to: number): number | null {
  if (!(from > 0)) return null;
  return Math.round(((to - from) / from) * 1000) / 10;
}

/** Riwayat perubahan harga satu unit, atau semua unit satu SKU (terbaru dulu). */
export function getPriceChanges(snapshot: AppDatabaseSnapshot, opts: { unitId?: string; assetId?: string }): PriceChangeRow[] {
  const units: AssetUnit[] = opts.unitId
    ? snapshot.asset_units.filter((u) => u.unit_id === opts.unitId)
    : snapshot.asset_units.filter((u) => u.asset_id === opts.assetId);
  return units
    .flatMap((u) => (u.price_log || []).map((l) => ({ ...l, unit_id: u.unit_id, pct: priceChangePct(l.from_price, l.to_price) })))
    .sort((a, b) => b.at.localeCompare(a.at));
}

// ============================================================================
// EDIT SPESIFIKASI / UKURAN (khusus unit ini)
// ============================================================================

/**
 * Update 2 Des 2026 21:21: ubah Spesifikasi / Ukuran satu unit (misal Mesin Molen 500 Liter → 350 Liter).
 * Ukuran tersimpan di SKU, jadi unit dipindah ke SKU lain: SKU yang sudah ada dengan nama, kategori & ukuran sama,
 * atau SKU baru (salinan data SKU lama dengan ukuran baru). ID unit tetap; unit lain di SKU lama tidak berubah.
 * Mengembalikan ID SKU tujuan.
 */
export async function changeUnitSpec(snapshot: AppDatabaseSnapshot, unitId: string, newSize: string): Promise<{ skuId: string; created: boolean }> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Edit Spesifikasi Unit');
  const unit = (await db.asset_units.get(unitId)) || snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit) throw new Error('Unit aset tidak ditemukan.');
  const oldSku = snapshot.assets.find((a) => a.asset_id === unit.asset_id);
  if (!oldSku) throw new Error('SKU unit ini tidak ditemukan.');
  const size = newSize.trim();
  if (!size) throw new Error('Spesifikasi / Ukuran wajib diisi.');
  if (normalizeText(size) === normalizeText(oldSku.size || '')) throw new Error('Spesifikasi sama dengan sebelumnya.');

  const now = new Date().toISOString();
  const existing = snapshot.assets.find(
    (a) =>
      !a.is_archived &&
      a.asset_id !== oldSku.asset_id &&
      normalizeText(a.category) === normalizeText(oldSku.category) &&
      normalizeText(a.asset_name) === normalizeText(oldSku.asset_name) &&
      normalizeText(a.size || '') === normalizeText(size)
  );
  const isRusak = unit.condition_status === 'Rusak';
  const cat = (snapshot.master_categories || []).find((c) => c.category_id === oldSku.category_id || normalizeText(c.category_name) === normalizeText(oldSku.category));
  const skuId = existing
    ? existing.asset_id
    : buildAssetSkuId(cat?.prefix_code || oldSku.asset_id.split('-')[0] || 'AST', oldSku.asset_name, new Set(snapshot.assets.map((a) => a.asset_id)));

  await db.transaction('rw', [db.assets, db.asset_units], async () => {
    if (existing) {
      await db.assets.update(existing.asset_id, {
        qty_total: Number(existing.qty_total || 0) + 1,
        qty_damaged: Number(existing.qty_damaged || 0) + (isRusak ? 1 : 0),
        updated_at: now,
      });
    } else {
      await db.assets.put({
        ...oldSku,
        asset_id: skuId,
        size,
        qty_total: 1,
        qty_damaged: isRusak ? 1 : 0,
        last_location: unit.current_location,
        purchase_price: Number(unit.purchase_price || oldSku.purchase_price || 0),
        purchase_date: unit.purchase_date || oldSku.purchase_date,
        photo_url: unit.photo_url || oldSku.photo_url,
        initial_price: undefined,
        initial_price_date: null,
        is_archived: false,
        archived_at: null,
        updated_at: now,
      });
    }
    await db.assets.update(oldSku.asset_id, {
      qty_total: Math.max(0, Number(oldSku.qty_total || 0) - 1),
      qty_damaged: Math.max(0, Number(oldSku.qty_damaged || 0) - (isRusak ? 1 : 0)),
      updated_at: now,
    });
    await db.asset_units.update(unitId, {
      asset_id: skuId,
      spec_log: [
        { from_sku: oldSku.asset_id, to_sku: skuId, from_size: oldSku.size || '', to_size: size, at: now, by: user!.user_id },
        ...(unit.spec_log || []),
      ].slice(0, MAX_LOG),
      updated_at: now,
    });
  });
  return { skuId, created: !existing };
}
