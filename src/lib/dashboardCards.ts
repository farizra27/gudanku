// Update 3 Des 2026 12:03 — data Card 1 (Mutasi Aset Terakhir) & Card 3 (Suplier Masuk Terakhir) di Dashboard.
import type { AppDatabaseSnapshot, SuratJalanBatch } from '@/types/database';
import { getBatchItemLines, getBatchRoute } from '@/lib/inventoryEngine';

export function isSameLocalDay(iso: string | null | undefined, now = new Date()): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

function batchNames(snapshot: AppDatabaseSnapshot, batch: SuratJalanBatch, onlyAsset = false): string {
  const lines = getBatchItemLines(snapshot, batch).filter((l) => !onlyAsset || l.kind === 'Aset');
  const names = Array.from(new Set(lines.map((l) => l.name).filter(Boolean)));
  if (names.length === 0) return batch.items_summary || '-';
  return names.length === 1 ? names[0] : `${names[0]} +${names.length - 1} barang lain`;
}

/**
 * Card 1: batch mutasi terakhir HARI INI yang berisi aset (keluar ke proyek, retur, transfer antar gudang/proyek).
 * Masuk Suplier tidak dihitung (sudah ada di Card 3).
 */
export function getTodayAssetMutation(snapshot: AppDatabaseSnapshot, now = new Date()) {
  const batchIdsWithAsset = new Set(
    snapshot.asset_movements.filter((m) => m.batch_id && m.unit_id).map((m) => m.batch_id as string),
  );
  const today = snapshot.surat_jalan_batches
    .filter(
      (b) =>
        b.batch_type !== 'MASUK_SUPPLIER' &&
        isSameLocalDay(b.created_at, now) &&
        (batchIdsWithAsset.has(b.batch_id) || Number(b.asset_count || 0) > 0),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const latest = today[0] || null;
  if (!latest) return { batch: null, units: 0, names: '-', route: null as { from: string; to: string } | null, todayCount: 0 };
  const units = getBatchItemLines(snapshot, latest)
    .filter((l) => l.kind === 'Aset')
    .reduce((s, l) => s + l.qtyNumber, 0);
  return {
    batch: latest,
    units: units || Number(latest.asset_count || 0),
    names: batchNames(snapshot, latest, true),
    route: getBatchRoute(snapshot, latest),
    todayCount: today.length,
  };
}

export interface SupplierArrivalGroup {
  supplier: string;
  batches: Array<{
    batch: SuratJalanBatch;
    assetUnits: number;
    materialKinds: number;
    names: string;
    total: number;
  }>;
  assetUnits: number;
  materialKinds: number;
  total: number;
}

/**
 * Card 3: semua batch Masuk Suplier HARI INI. Jumlah = unit aset + jenis material (material dihitung per jenis).
 * Dikelompokkan per suplier / toko untuk pop-up.
 */
export function getTodaySupplierArrivals(snapshot: AppDatabaseSnapshot, now = new Date()) {
  const batches = snapshot.surat_jalan_batches
    .filter((b) => b.batch_type === 'MASUK_SUPPLIER' && isSameLocalDay(b.created_at, now))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const unitPrice = new Map(snapshot.asset_units.map((u) => [u.unit_id, Number(u.purchase_price || 0)]));
  const groups = new Map<string, SupplierArrivalGroup>();
  let assetUnits = 0;
  let materialKinds = 0;
  for (const b of batches) {
    const lines = getBatchItemLines(snapshot, b);
    const aUnits = lines.filter((l) => l.kind === 'Aset').reduce((s, l) => s + l.qtyNumber, 0);
    const mKinds = lines.filter((l) => l.kind === 'Material').length;
    const assetTotal = snapshot.asset_movements
      .filter((m) => m.batch_id === b.batch_id && m.unit_id)
      .reduce((s, m) => s + (unitPrice.get(m.unit_id as string) || 0), 0);
    const matTotal = snapshot.material_transactions
      .filter((t) => t.batch_id === b.batch_id && t.trx_type === 'MASUK_SUPPLIER')
      .reduce((s, t) => s + Math.abs(Number(t.quantity || 0)) * Number(t.unit_price || 0), 0);
    const supplier = (getBatchRoute(snapshot, b).from || 'Suplier').trim() || 'Suplier';
    const key = supplier.toLowerCase();
    const g = groups.get(key) || { supplier, batches: [], assetUnits: 0, materialKinds: 0, total: 0 };
    g.batches.push({ batch: b, assetUnits: aUnits, materialKinds: mKinds, names: batchNames(snapshot, b), total: assetTotal + matTotal });
    g.assetUnits += aUnits;
    g.materialKinds += mKinds;
    g.total += assetTotal + matTotal;
    groups.set(key, g);
    assetUnits += aUnits;
    materialKinds += mKinds;
  }
  return {
    batches,
    groups: Array.from(groups.values()),
    assetUnits,
    materialKinds,
    count: assetUnits + materialKinds,
    lastAt: batches[0]?.created_at || null,
  };
}
