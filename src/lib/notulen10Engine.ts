/**
 * Notulen 10 — QA 01 Des 2026 (iPhone):
 *  - Edit Harga Awal (Master Data › Master Barang) → field initial_price/initial_price_date + entri Riwayat Harga
 *  - Edit Unit dari halaman Detail Unit (warna, S/N, posisi akurat, kondisi Sehat/Rusak)
 *  - Draf keranjang Masuk Suplier (localStorage, retensi 24 jam)
 * Semua perubahan memakai Dexie (offline-first) sehingga ikut sinkron lewat sync_records.
 */
import { isOwnerLike } from '@/lib/roles';
import { db } from './dexieDb';
import { assertRole, getActiveUser } from './inventoryEngine';
import { canonicalBrand } from './unitTransferBrand';
import type { AppDatabaseSnapshot, AssetUnit, PriceReference } from '@/types/database';

// ============================================================================
// EDIT HARGA AWAL
// ============================================================================

/** ID tetap per barang: Edit Harga Awal berikutnya memperbarui entri yang sama (bukan menambah baris baru). */
export function initialPriceRefId(kind: 'ASET' | 'MATERIAL', id: string): string {
  return `HARGA-AWAL-${kind}-${id}`;
}

export function getInitialPrice(
  snapshot: AppDatabaseSnapshot,
  kind: 'ASET' | 'MATERIAL',
  id: string
): { price: number; date: string | null } {
  const rec = kind === 'ASET' ? snapshot.assets.find((a) => a.asset_id === id) : snapshot.materials.find((m) => m.material_id === id);
  return { price: Number(rec?.initial_price || 0), date: rec?.initial_price_date || null };
}

export async function saveInitialPrice(
  snapshot: AppDatabaseSnapshot,
  kind: 'ASET' | 'MATERIAL',
  id: string,
  price: number,
  date: string
): Promise<void> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Edit Harga Awal');
  const value = Math.round(Number(price || 0));
  if (!(value > 0)) throw new Error('Harga Awal wajib lebih dari 0.');
  if (!date) throw new Error('Tanggal Harga Awal wajib diisi.');
  const now = new Date().toISOString();
  const refId = initialPriceRefId(kind, id);
  const existingRef = (snapshot.price_references || []).find((r) => r.ref_id === refId);

  let name = '-';
  if (kind === 'ASET') {
    const sku = snapshot.assets.find((a) => a.asset_id === id);
    if (!sku) throw new Error('SKU aset tidak ditemukan.');
    name = sku.asset_name;
  } else {
    const mat = snapshot.materials.find((m) => m.material_id === id);
    if (!mat) throw new Error('Material tidak ditemukan.');
    name = mat.material_name;
  }

  const ref: PriceReference = {
    ref_id: refId,
    item_type: kind,
    asset_id: kind === 'ASET' ? id : null,
    material_id: kind === 'MATERIAL' ? id : null,
    item_name: name,
    price: value,
    store_name: 'Harga Awal',
    price_date: date,
    source_category: 'HARGA_AWAL',
    is_member_discount: false,
    discount_percent: null,
    discount_status: 'UNKNOWN',
    source_url: null,
    notes: 'Harga Awal (Master Barang)',
    created_by: existingRef?.created_by || user!.full_name,
    created_at: existingRef?.created_at || now,
  };

  await db.transaction('rw', [db.assets, db.materials, db.price_references], async () => {
    if (kind === 'ASET') {
      const sku = snapshot.assets.find((a) => a.asset_id === id)!;
      await db.assets.update(id, {
        initial_price: value,
        initial_price_date: date,
        // SKU tanpa harga beli sama sekali memakai Harga Awal sebagai harga acuannya
        ...(Number(sku.purchase_price || 0) <= 0 ? { purchase_price: value } : {}),
        updated_at: now,
      });
    } else {
      const mat = snapshot.materials.find((m) => m.material_id === id)!;
      await db.materials.update(id, {
        initial_price: value,
        initial_price_date: date,
        ...(Number(mat.harga_beli_terakhir || 0) <= 0 ? { harga_beli_terakhir: value } : {}),
        updated_at: now,
      });
    }
    await db.price_references.put(ref);
  });
}

// ============================================================================
// EDIT UNIT (halaman Detail Unit)
// ============================================================================

export interface UnitEditPatch {
  color: string;
  serial_number: string;
  position_detail: string;
  condition_status: 'Sehat' | 'Rusak';
  damage_detail: string;
  // Update 2 Des 2026 20:52: Merk (khusus Consumables). undefined = tidak diubah.
  brand?: string;
}

/**
 * Edit info unit aset. Pindah lokasi tetap lewat Mutasi Barang (agar riwayat & Cross-Check tercatat);
 * di sini yang diedit adalah Posisi Akurat di lokasi saat ini.
 * Kondisi: Sehat → Rusak boleh oleh Owner/Admin; Rusak → Sehat langsung hanya Owner
 * (Admin Gudang tetap lewat Perbaikan + ACC Servis Owner, sesuai Notulen 8).
 */
export async function updateAssetUnitInfo(snapshot: AppDatabaseSnapshot, unitId: string, patch: UnitEditPatch) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Edit Unit Aset');
  const unit = snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit) throw new Error('Unit aset tidak ditemukan.');
  if (['Dibuang', 'Hilang'].includes(unit.condition_status) && patch.condition_status !== unit.condition_status) {
    // Kondisi Dibuang / Hilang tidak diubah dari sini.
    patch = { ...patch, condition_status: unit.condition_status as 'Sehat' };
  }
  const now = new Date().toISOString();
  const next: Partial<AssetUnit> = {
    color: patch.color.trim() || 'Standar',
    serial_number: patch.serial_number.trim() || null,
    position_detail: patch.position_detail.trim() || null,
    updated_at: now,
  };
  if (patch.brand !== undefined) next.brand = canonicalBrand(snapshot, patch.brand);
  const wasRusak = unit.condition_status === 'Rusak';
  if (!['Dibuang', 'Hilang'].includes(unit.condition_status)) {
    if (patch.condition_status === 'Rusak') {
      next.condition_status = 'Rusak';
      next.damage_detail = patch.damage_detail.trim() || unit.damage_detail || 'Kerusakan Operasional';
      if (!wasRusak) next.service_date = now.slice(0, 10);
    } else if (wasRusak) {
      if (!isOwnerLike(user!.role)) {
        throw new Error('Mengubah Rusak → Sehat oleh Staff Gudang lewat menu Perbaikan (menunggu ACC Servis Owner).');
      }
      next.condition_status = 'Sehat';
      next.damage_detail = null;
      next.repair_pending_id = null;
    }
  }
  await db.transaction('rw', [db.asset_units, db.assets], async () => {
    await db.asset_units.update(unitId, next);
    const sku = snapshot.assets.find((a) => a.asset_id === unit.asset_id);
    if (sku && next.condition_status && next.condition_status !== unit.condition_status) {
      const delta = next.condition_status === 'Rusak' ? 1 : -1;
      await db.assets.update(sku.asset_id, {
        qty_damaged: Math.max(0, Number(sku.qty_damaged || 0) + delta),
        updated_at: now,
      });
    }
  });
}

// ============================================================================
// DRAF KERANJANG MASUK SUPLIER (localStorage, retensi 24 jam)
// ============================================================================

export const SUPPLIER_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

export interface SupplierCartDraft<T> {
  createdAt: number;
  expiresAt: number;
  updatedAt: number;
  data: T;
}

function draftKey(userId: string | null | undefined) {
  return `gk_masuk_suplier_draft${userId ? `:${userId}` : ''}`;
}

export function loadSupplierDraft<T>(userId: string | null | undefined, nowMs = Date.now()): SupplierCartDraft<T> | null {
  try {
    const raw = window.localStorage.getItem(draftKey(userId));
    if (!raw) return null;
    const d = JSON.parse(raw) as SupplierCartDraft<T>;
    if (!d || typeof d.expiresAt !== 'number' || d.expiresAt <= nowMs) {
      window.localStorage.removeItem(draftKey(userId));
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

/** Simpan draf; createdAt dipertahankan dari draf lama sehingga 24 jam dihitung sejak item pertama masuk. */
export function saveSupplierDraft<T>(userId: string | null | undefined, data: T, createdAt?: number): SupplierCartDraft<T> | null {
  const now = Date.now();
  const start = createdAt && createdAt + SUPPLIER_DRAFT_TTL_MS > now ? createdAt : now;
  const draft: SupplierCartDraft<T> = { createdAt: start, expiresAt: start + SUPPLIER_DRAFT_TTL_MS, updatedAt: now, data };
  try {
    window.localStorage.setItem(draftKey(userId), JSON.stringify(draft));
    return draft;
  } catch {
    return null;
  }
}

export function clearSupplierDraft(userId: string | null | undefined) {
  try {
    window.localStorage.removeItem(draftKey(userId));
  } catch {
    /* abaikan */
  }
}

// ============================================================================
// FOTO MATERIAL (menu hamburger card Master Material)
// ============================================================================

export async function updateMaterialPhoto(snapshot: AppDatabaseSnapshot, materialId: string, photo: string | null) {
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Unggah Foto Material');
  const m = snapshot.materials.find((x) => x.material_id === materialId);
  if (!m) throw new Error('Material tidak ditemukan.');
  await db.materials.update(materialId, { motif_photo_url: photo, updated_at: new Date().toISOString() });
}
