// Update 3 Des 2026 12:03: badge "Baru Tiba" hanya tampil 12 jam sejak barang tiba.
// Aturan tampilan saja: field asset_units.arrival_status tidak diubah.
import type { AppDatabaseSnapshot, AssetUnit } from '@/types/database';

export const NEW_ARRIVAL_HOURS = 12;

const cache = new WeakMap<AppDatabaseSnapshot, Map<string, string>>();

/** Waktu tiba terakhir per unit: mutasi terakhir unit, atau waktu Cross-Check selesai bila batch-nya di-cross-check. */
export function getUnitArrivalTimes(snapshot: AppDatabaseSnapshot): Map<string, string> {
  const hit = cache.get(snapshot);
  if (hit) return hit;
  const crossAt = new Map<string, string>();
  for (const b of snapshot.surat_jalan_batches) if (b.crosscheck_at) crossAt.set(b.batch_id, b.crosscheck_at);
  const out = new Map<string, string>();
  for (const m of snapshot.asset_movements) {
    if (!m.unit_id) continue;
    const c = m.batch_id ? crossAt.get(m.batch_id) : undefined;
    const t = c && c > m.created_at ? c : m.created_at;
    const prev = out.get(m.unit_id);
    if (!prev || t > prev) out.set(m.unit_id, t);
  }
  cache.set(snapshot, out);
  return out;
}

export function isFreshArrival(snapshot: AppDatabaseSnapshot | null | undefined, unit: AssetUnit, now = Date.now()): boolean {
  if (unit.arrival_status !== 'Baru Tiba') return false;
  if (!snapshot) return true;
  const at = getUnitArrivalTimes(snapshot).get(unit.unit_id) || unit.updated_at;
  const t = at ? new Date(at).getTime() : NaN;
  if (Number.isNaN(t)) return true;
  return now - t < NEW_ARRIVAL_HOURS * 3600 * 1000;
}
