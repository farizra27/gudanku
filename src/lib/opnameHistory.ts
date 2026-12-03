/**
 * Update 3 Des 2026 — Riwayat Opname material (gudang & proyek).
 * Dipakai halaman /riwayat-opname dan Card 3 Dashboard ("Material Opname Terakhir").
 */
import { getMaterialTrxRoute, getProjectName, getUserName } from './inventoryEngine';
import { getOpnameBeforeAfter, getOpnameEntryInfo, type OpnameEntryInfo } from './notulen9Engine';
import type { AppDatabaseSnapshot, MaterialRecord, MaterialTransaction } from '@/types/database';

export type OpnameRange = 'TODAY' | 'D7' | 'D30' | 'ALL';

export const OPNAME_RANGE_OPTIONS: { id: OpnameRange; label: string }[] = [
  { id: 'ALL', label: 'Semua' },
  { id: 'TODAY', label: 'Hari ini' },
  { id: 'D7', label: '7 Hari' },
  { id: 'D30', label: '30 Hari' },
];

export interface OpnameHistoryRow {
  trx: MaterialTransaction;
  mat: MaterialRecord;
  scope: 'PROYEK' | 'GUDANG';
  location: string;
  diff: number;
  before: number | null;
  after: number | null;
  task: string | null;
  pic: string;
  info: OpnameEntryInfo;
}

function isOpnameTrx(t: MaterialTransaction) {
  return t.trx_type === 'OPNAME_PROYEK' || t.trx_type === 'PENYESUAIAN_OPNAME';
}

/** Tanggal lokal (perangkat) YYYY-MM-DD. */
export function localDayKey(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isInOpnameRange(iso: string, range: OpnameRange, now = new Date()): boolean {
  if (range === 'ALL') return true;
  if (range === 'TODAY') return localDayKey(iso) === localDayKey(now);
  const days = range === 'D7' ? 7 : 30;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return new Date(iso).getTime() >= start.getTime();
}

/** Semua transaksi opname material (terbaru di atas). */
export function getOpnameHistory(snapshot: AppDatabaseSnapshot): OpnameHistoryRow[] {
  const rows: OpnameHistoryRow[] = [];
  for (const t of snapshot.material_transactions) {
    if (!isOpnameTrx(t)) continue;
    const mat = snapshot.materials.find((m) => m.material_id === t.material_id);
    if (!mat) continue;
    const ba = getOpnameBeforeAfter(t);
    const isProject = t.trx_type === 'OPNAME_PROYEK';
    rows.push({
      trx: t,
      mat,
      scope: isProject ? 'PROYEK' : 'GUDANG',
      location: isProject ? (t.project_id ? getProjectName(snapshot, t.project_id) : 'Proyek') : getMaterialTrxRoute(snapshot, t).from,
      diff: Number(t.quantity || 0),
      before: ba?.before ?? null,
      after: ba?.after ?? null,
      task: t.task_name || null,
      pic: getUserName(snapshot, t.pic_user_id),
      info: getOpnameEntryInfo(snapshot, mat, t),
    });
  }
  return rows.sort((a, b) => b.trx.created_at.localeCompare(a.trx.created_at));
}

/** Card 3 Dashboard: jumlah jenis material yang diopname hari ini + waktu opname terakhir. */
export function getTodayOpnameSummary(snapshot: AppDatabaseSnapshot, now = new Date()) {
  const all = getOpnameHistory(snapshot);
  const today = all.filter((r) => isInOpnameRange(r.trx.created_at, 'TODAY', now));
  return {
    materialCount: new Set(today.map((r) => r.mat.material_id)).size,
    opnameCount: today.length,
    lastAt: all[0]?.trx.created_at || null,
  };
}
