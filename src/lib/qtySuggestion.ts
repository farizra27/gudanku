/**
 * Update 4 Des 2026 (PR 2) — Saran jumlah Kebutuhan Alat/Material dari data lapangan.
 *  A. Material: rata-rata pemakaian per m² (dari semua Opname Proyek yang mencatat luas) × luas proyek ini,
 *     plus contoh opname dengan luas paling mirip ("70 m² lantai pakai 8 Lembar").
 *  B. Luas proyek mengikuti Dasar Hitung Luas task: Lantai/Plafon/Dinding/Meter lari dari Ruangan & Area proyek;
 *     bila ruangan belum diisi (atau Luas tanah / Manual) → Luas Tanah proyek.
 *  C. Aset: jumlah unit terbanyak yang pernah ada di proyek lain dengan luas tanah mirip (selisih ±20%).
 *  D. Ditampilkan di Kebutuhan Detail Proyek & dipakai mengisi otomatis jumlah Kirim Barang / Ajukan PR.
 * Hanya membaca data (tanpa tabel / SQL baru).
 */
import {
  computeProjectRequirementStatuses,
  convertToBasePcs,
  formatPcsBreakdown,
  getBaseUnitLabel,
  getCurrentProjectInstance,
  getProjectShortfallItems,
  type ShortfallItem,
} from './inventoryEngine';
import { areaBasisLabel, areaUnit, computeRoomAreas, getMaterialUsageRates, type UsageRate } from './roomEngine';
import type { AppDatabaseSnapshot, AreaBasis, ItemType, ProjectRecord, ProjectRequirementStatus } from '@/types/database';

export interface QtySuggestion {
  /** Saran jumlah (aset: unit; material: satuan dasar). 0 = belum ada data. */
  qty: number;
  /** Teks utama, mis. "Saran ±9 Lembar". */
  label: string;
  /** Penjelasan sumber angka. */
  detail: string;
  /** Contoh data paling mirip (opsional). */
  example?: string;
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

/** Luas (m²) / panjang (m) proyek menurut dasar hitung. Ruangan kosong → Luas Tanah. */
export function getProjectAreaForBasis(
  snapshot: AppDatabaseSnapshot,
  project: ProjectRecord,
  basis: AreaBasis
): { area: number; source: 'RUANGAN' | 'LUAS_TANAH' | 'NONE' } {
  const land = Number(project.land_area_m2 || 0);
  if (basis === 'LANTAI' || basis === 'PLAFON' || basis === 'DINDING' || basis === 'METER_LARI') {
    const rooms = (snapshot.project_rooms || []).filter((r) => r.project_id === project.project_id);
    const total = rooms.reduce((sum, r) => {
      const a = computeRoomAreas(r);
      if (basis === 'DINDING') return sum + a.wall;
      if (basis === 'METER_LARI') return sum + a.perimeter;
      return sum + a.floor;
    }, 0);
    if (total > 0) return { area: total, source: 'RUANGAN' };
  }
  if (land > 0) return { area: land, source: 'LUAS_TANAH' };
  return { area: 0, source: 'NONE' };
}

/** Task (Master) di fase ini yang memakai barang tsb (dari kebutuhan Master Task & kebutuhan progres yang diinduk-kan). */
function tasksUsingItem(
  snapshot: AppDatabaseSnapshot,
  progressMasterId: string,
  itemType: ItemType,
  itemId: string
): Set<string> {
  const taskIds = new Set(
    snapshot.progress_task_mappings.filter((m) => m.progress_master_id === progressMasterId).map((m) => m.task_master_id)
  );
  const matches = (r: { item_type: ItemType; asset_id: string | null; material_id: string | null }) =>
    r.item_type === itemType && (itemType === 'ASET' ? r.asset_id === itemId : r.material_id === itemId);
  const out = new Set<string>();
  for (const r of snapshot.task_master_requirements) if (taskIds.has(r.task_master_id) && matches(r)) out.add(r.task_master_id);
  for (const r of snapshot.progress_master_requirements) {
    if (r.progress_master_id === progressMasterId && r.parent_task_master_id && matches(r)) out.add(r.parent_task_master_id);
  }
  return out;
}

export function suggestMaterialQty(
  snapshot: AppDatabaseSnapshot,
  project: ProjectRecord,
  materialId: string,
  taskIds: Set<string> = new Set()
): QtySuggestion {
  const mat = snapshot.materials.find((m) => m.material_id === materialId);
  const rates = getMaterialUsageRates(snapshot, materialId);
  if (!mat || rates.length === 0) return { qty: 0, label: 'Belum ada data opname', detail: 'Saran muncul setelah ada opname material ini yang mencatat luas.' };

  // Utamakan rata-rata dari task yang sama di fase ini; bila tidak ada, pakai rata-rata yang datanya terbanyak
  const pick: UsageRate = rates.find((r) => r.task_master_id && taskIds.has(r.task_master_id)) || rates[0];
  const { area, source } = getProjectAreaForBasis(snapshot, project, pick.basis);
  const unit = getBaseUnitLabel(mat);
  const rateText = `${fmt(pick.rate)} ${unit}/${areaUnit(pick.basis)}`;
  if (!(area > 0)) {
    return {
      qty: 0,
      label: 'Luas proyek belum diisi',
      detail: `Rata-rata ${rateText} (${pick.task_name}, ${pick.count} opname). Isi Luas Tanah atau Ruangan proyek untuk menghitung saran.`,
    };
  }
  const qty = Math.max(1, Math.ceil(pick.rate * area));
  const areaText = `${fmt(area)} ${areaUnit(pick.basis)} ${source === 'RUANGAN' ? areaBasisLabel(pick.basis).toLowerCase() : 'luas tanah'}`;

  // Contoh opname dengan luas paling mirip (dasar hitung yang sama)
  let example: string | undefined;
  let best: { diff: number; text: string } | null = null;
  for (const t of snapshot.material_transactions) {
    if (t.trx_type !== 'OPNAME_PROYEK' || t.material_id !== materialId || !(Number(t.quantity) < 0)) continue;
    if (((t.area_basis as AreaBasis) || 'MANUAL') !== pick.basis) continue;
    const a = Number(t.work_area_total ?? t.area_m2 ?? 0);
    if (!(a > 0)) continue;
    const diff = Math.abs(a - area);
    if (best && diff >= best.diff) continue;
    const dims = t.area_length_m && t.area_width_m ? `${fmt(t.area_length_m)}×${fmt(t.area_width_m)} m` : `${fmt(a)} ${areaUnit(pick.basis)}`;
    const projName = snapshot.projects.find((p) => p.project_id === t.project_id)?.project_name;
    best = { diff, text: `${dims} pakai ${formatPcsBreakdown(mat, -Number(t.quantity))}${projName ? ` (${projName})` : ''}` };
  }
  if (best) example = `Contoh paling mirip: ${best.text}`;

  return {
    qty,
    label: `Saran ±${formatPcsBreakdown(mat, qty)}`,
    detail: `${rateText} × ${areaText} · dari ${pick.count} opname ${pick.task_name}`,
    example,
  };
}

/** Jumlah unit SKU terbanyak yang pernah berada di sebuah proyek (riwayat mutasi + posisi sekarang). */
function peakAssetUnitsAtProject(snapshot: AppDatabaseSnapshot, projectName: string, assetId: string): number {
  const moves = snapshot.asset_movements
    .filter((m) => m.asset_id === assetId && (m.to_location === projectName || m.from_location === projectName))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  let cur = 0;
  let peak = 0;
  for (const m of moves) {
    const q = Number(m.qty_received_good ?? m.qty_moved ?? 1) || 0;
    if (m.to_location === projectName) cur += q;
    if (m.from_location === projectName) cur = Math.max(0, cur - Number(m.qty_moved || 1));
    peak = Math.max(peak, cur);
  }
  const now = snapshot.asset_units.filter((u) => u.asset_id === assetId && u.current_location === projectName).length;
  return Math.max(peak, now);
}

export function suggestAssetQty(snapshot: AppDatabaseSnapshot, project: ProjectRecord, assetId: string): QtySuggestion {
  const land = Number(project.land_area_m2 || 0);
  if (!(land > 0)) return { qty: 0, label: 'Luas tanah belum diisi', detail: 'Isi Luas Tanah proyek untuk mencari proyek dengan luas mirip.' };
  let best: { qty: number; name: string; land: number } | null = null;
  for (const p of snapshot.projects) {
    if (p.project_id === project.project_id) continue;
    const l = Number(p.land_area_m2 || 0);
    if (!(l > 0) || Math.abs(l - land) > land * 0.2) continue;
    const peak = peakAssetUnitsAtProject(snapshot, p.project_name, assetId);
    if (peak > 0 && (!best || peak > best.qty)) best = { qty: peak, name: p.project_name, land: l };
  }
  if (!best) return { qty: 0, label: 'Belum ada data proyek mirip', detail: `Belum ada proyek lain dengan luas tanah ±20% dari ${fmt(land)} m² yang memakai aset ini.` };
  return {
    qty: best.qty,
    label: `Saran ±${best.qty} unit`,
    detail: `${best.name} (${fmt(best.land)} m²) pernah memakai ${best.qty} unit sekaligus`,
  };
}

export function suggestRequirementQty(
  snapshot: AppDatabaseSnapshot,
  project: ProjectRecord,
  progressMasterId: string,
  req: { item_type: ItemType; asset_id: string | null; material_id: string | null }
): QtySuggestion | null {
  if (req.item_type === 'ASET' && req.asset_id) return suggestAssetQty(snapshot, project, req.asset_id);
  if (req.item_type === 'MATERIAL' && req.material_id) {
    return suggestMaterialQty(snapshot, project, req.material_id, tasksUsingItem(snapshot, progressMasterId, 'MATERIAL', req.material_id));
  }
  return null;
}

/** Kebutuhan fase aktif + saran jumlah per baris. */
export function getRequirementSuggestions(
  snapshot: AppDatabaseSnapshot,
  project: ProjectRecord,
  progressMasterId: string,
  reqs: ProjectRequirementStatus[] = computeProjectRequirementStatuses(snapshot, project, progressMasterId)
): Map<string, QtySuggestion> {
  const out = new Map<string, QtySuggestion>();
  for (const r of reqs) {
    const s = suggestRequirementQty(snapshot, project, progressMasterId, r);
    if (s) out.set(r.key, s);
  }
  return out;
}

/**
 * Kekurangan barang fase aktif dengan jumlah dari saran (dipakai isi otomatis Kirim Barang ke Proyek).
 * Tanpa data saran → jumlah lama (1 unit / 1 satuan).
 */
export function getProjectShortfallItemsWithSuggestion(snapshot: AppDatabaseSnapshot, project: ProjectRecord): ShortfallItem[] {
  const items = getProjectShortfallItems(snapshot, project);
  const inst = getCurrentProjectInstance(snapshot, project.project_id);
  if (!inst) return items;
  return items.map((it) => {
    const s = suggestRequirementQty(snapshot, project, inst.progress_master_id, it);
    if (!s || s.qty <= 0) return it;
    let qty = s.qty;
    if (it.item_type === 'ASET' && it.asset_id) {
      const atProj = snapshot.asset_units.filter(
        (u) => u.asset_id === it.asset_id && u.current_location === project.project_name && u.condition_status === 'Sehat'
      ).length;
      qty = Math.max(it.qty, s.qty - atProj);
    }
    return { ...it, qty, value: Math.round(qty * it.unit_price) };
  });
}

/** Jumlah saran dalam satuan kebutuhan (untuk Ajukan PR). */
export function suggestionInReqUnit(
  snapshot: AppDatabaseSnapshot,
  req: { item_type: ItemType; material_id: string | null; unit: string },
  s: QtySuggestion | undefined
): number | null {
  if (!s || s.qty <= 0) return null;
  if (req.item_type === 'ASET') return s.qty;
  const mat = snapshot.materials.find((m) => m.material_id === req.material_id);
  if (!mat) return null;
  const perUnit = convertToBasePcs(mat, 1, req.unit) || 1;
  return Math.max(1, Math.ceil(s.qty / perUnit));
}
