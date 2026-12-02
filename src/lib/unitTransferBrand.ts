/**
 * Update 2 Des 2026 20:52 — Transfer Unit dari menu hamburger Detail Unit + Merk unit Consumables.
 *
 * - Transfer Unit: unit aset langsung masuk keranjang Transfer Barang (halaman Mutasi) lewat URL
 *   `/mutasi-barang?tab=transfer&mode=<mode>&unit=<unit_id>`. Jenis transfer dipilih dulu sesuai lokasi unit.
 * - Merk: disimpan per unit (asset_units.brand), TIDAK memecah SKU. Dicari di search bar Aset → yang tampil SKU-nya.
 */
import { db } from './dexieDb';
import { assertRole, getActiveUser, getWarehouses, isTransitLocation, isWarehouseLocation, normalizeLocation } from './inventoryEngine';
import type { AppDatabaseSnapshot, AssetUnit } from '@/types/database';
import type { TransferMode } from '@/components/TransferCart';

// ---------------------------------------------------------------------------- Transfer Unit

export interface UnitTransferChoice {
  mode: TransferMode;
  label: string;
  hint: string;
  disabledReason: string | null;
}

/** Alasan unit tidak bisa ditransfer sama sekali (null = bisa, minimal 1 jenis transfer). */
export function getUnitTransferBlock(snapshot: AppDatabaseSnapshot, unit: AssetUnit): string | null {
  if (unit.is_archived) return 'Unit ada di Recycle Bin';
  if (unit.condition_status === 'Hilang') return 'Unit berstatus Hilang';
  if (unit.condition_status === 'Dibuang') return 'Unit berstatus Dibuang';
  if (isTransitLocation(unit.current_location)) return 'Unit sedang Dalam Perjalanan (tunggu Cross-Check)';
  if (unit.parent_set_unit_id) return `Unit ada di Unit Set ${unit.parent_set_unit_id} (ikut induknya)`;
  const choices = getUnitTransferChoices(snapshot, unit);
  if (choices.length > 0 && choices.every((c) => c.disabledReason)) return choices[0].disabledReason;
  return null;
}

/** Jenis transfer yang cocok untuk lokasi unit: Gudang → Proyek / Gudang lain; Proyek → Proyek lain / Retur ke Gudang. */
export function getUnitTransferChoices(snapshot: AppDatabaseSnapshot, unit: AssetUnit): UnitTransferChoice[] {
  const loc = normalizeLocation(unit.current_location);
  const sehat = unit.condition_status === 'Sehat';
  const notSehat = sehat ? null : `Unit ${unit.condition_status}: hanya bisa Retur ke Gudang dari proyek`;
  const otherWarehouses = getWarehouses(snapshot).filter((w) => w.warehouse_name !== loc);
  const activeProjects = snapshot.projects.filter((p) => p.status === 'BERJALAN' && p.project_name !== loc);
  if (isWarehouseLocation(loc)) {
    return [
      {
        mode: 'outbound',
        label: 'Kirim ke Proyek',
        hint: `${loc} → proyek aktif`,
        disabledReason: notSehat || (activeProjects.length === 0 ? 'Belum ada proyek aktif (Berjalan)' : null),
      },
      {
        mode: 'warehouse',
        label: 'Transfer antar Gudang',
        hint: `${loc} → gudang lain`,
        disabledReason: notSehat || (otherWarehouses.length === 0 ? 'Belum ada gudang lain' : null),
      },
    ];
  }
  return [
    {
      mode: 'inter',
      label: 'Transfer antar Proyek',
      hint: `${loc} → proyek aktif lain`,
      disabledReason: notSehat || (activeProjects.length === 0 ? 'Belum ada proyek aktif lain' : null),
    },
    { mode: 'return', label: 'Retur ke Gudang', hint: `${loc} → gudang`, disabledReason: null },
  ];
}

export function unitTransferHref(mode: TransferMode, unitId: string) {
  return `/mutasi-barang?tab=transfer&mode=${mode}&unit=${encodeURIComponent(unitId)}`;
}

// ---------------------------------------------------------------------------- Merk (brand)

export function cleanBrand(v: string | null | undefined): string | null {
  const s = (v || '').replace(/\s+/g, ' ').trim();
  return s ? s : null;
}

/**
 * Daftar merk yang pernah diinput (untuk saran otomatis). Ejaan pertama yang tersimpan dipakai,
 * jadi "bosch" & "Bosch" tidak jadi dua merk berbeda di saran.
 */
export function getBrandSuggestions(snapshot: AppDatabaseSnapshot, query = ''): string[] {
  const seen = new Map<string, string>();
  for (const u of snapshot.asset_units) {
    const b = cleanBrand(u.brand);
    if (!b) continue;
    const k = b.toLowerCase();
    if (!seen.has(k)) seen.set(k, b);
  }
  const q = query.trim().toLowerCase();
  return Array.from(seen.values())
    .filter((b) => !q || (b.toLowerCase().includes(q) && b.toLowerCase() !== q))
    .sort((a, b) => a.localeCompare(b))
    .slice(0, 8);
}

/** Samakan ejaan dengan merk yang sudah ada (misal "bosch" → "Bosch"). */
export function canonicalBrand(snapshot: AppDatabaseSnapshot, v: string | null | undefined): string | null {
  const b = cleanBrand(v);
  if (!b) return null;
  const hit = snapshot.asset_units.find((u) => cleanBrand(u.brand)?.toLowerCase() === b.toLowerCase());
  return cleanBrand(hit?.brand) || b;
}

export async function setUnitsBrand(snapshot: AppDatabaseSnapshot, unitIds: string[], brand: string | null | undefined) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Merk Unit');
  const value = canonicalBrand(snapshot, brand);
  const now = new Date().toISOString();
  await db.transaction('rw', [db.asset_units], async () => {
    for (const id of unitIds) await db.asset_units.update(id, { brand: value, updated_at: now });
  });
  return value;
}

/** SKU (asset_id) → merk unit yang cocok dengan kata kunci. Unit di Recycle Bin diabaikan. */
export function findSkuBrandMatches(snapshot: AppDatabaseSnapshot, query: string): Map<string, string[]> {
  const q = query.trim().toLowerCase();
  const out = new Map<string, string[]>();
  if (!q) return out;
  for (const u of snapshot.asset_units) {
    if (u.is_archived) continue;
    const b = cleanBrand(u.brand);
    if (!b || !b.toLowerCase().includes(q)) continue;
    const list = out.get(u.asset_id) || [];
    if (!list.some((x) => x.toLowerCase() === b.toLowerCase())) list.push(b);
    out.set(u.asset_id, list);
  }
  return out;
}
