/**
 * QA 11 Des 2026: Database Proyek dipakai bersama GudanKu, RaB.Ku, dan UpahKu (25 Des 2026).
 * - GudanKu & RaB.Ku bisa membuat & mengubah semua proyek; UpahKu hanya mengubah proyek buatannya sendiri (lib/upahku/simpanProyek.ts) (tabel `projects` yang sama, tersinkron lewat sync_records).
 * - Hapus proyek hanya di aplikasi asalnya (`ProjectRecord.origin_app`, kosong = GudanKu).
 * - Keputusan Fariz 11 Des: hapus DITOLAK bila proyek sudah dipakai aplikasi lain (RAB / progres / stok).
 *   Data milik aplikasi asal yang menempel juga membuat hapus ditolak, kecuali RAB milik RaB.Ku sendiri
 *   (versi RAB ikut terhapus saat proyek RaB.Ku dihapus dari RaB.Ku).
 */
import type { AppDatabaseSnapshot, ProjectRecord } from '@/types/database';
import { db } from './dexieDb';

export type AppOrigin = 'GUDANKU' | 'RABKU' | 'UPAHKU';

export function projectOrigin(p: Pick<ProjectRecord, 'origin_app'>): AppOrigin {
  return p.origin_app === 'RABKU' || p.origin_app === 'UPAHKU' ? p.origin_app : 'GUDANKU';
}

export const ORIGIN_LABEL: Record<AppOrigin, string> = { GUDANKU: 'GudanKu', RABKU: 'RaB.Ku', UPAHKU: 'UpahKu' };

const LOCATION_KEYS = ['location_name', 'current_location', 'transit_destination', 'last_location', 'from_location', 'to_location'];

/** Tabel GudanKu yang memakai proyek ini (project_id atau nama lokasi). */
export function gudankuUsage(snapshot: AppDatabaseSnapshot, p: ProjectRecord): { table: string; count: number }[] {
  const out: { table: string; count: number }[] = [];
  const untouched = new Set(untouchedProgress(snapshot, p.project_id).instanceIds);
  for (const [table, rows] of Object.entries(snapshot as unknown as Record<string, unknown>)) {
    if (table === 'projects' || table.startsWith('rab_') || !Array.isArray(rows)) continue;
    let n = 0;
    for (const r of rows as Record<string, unknown>[]) {
      if (!r || typeof r !== 'object') continue;
      // Progres fase pertama yang dibuat otomatis GudanKu saat tanggal mulai tiba (belum ada centang) bukan "pemakaian"
      if (table === 'project_progress_instances' && untouched.has(String(r.instance_id))) continue;
      const hit = Object.entries(r).some(
        ([k, v]) => (k.endsWith('project_id') && v === p.project_id) || (LOCATION_KEYS.includes(k) && typeof v === 'string' && v === p.project_name)
      );
      if (hit) n += 1;
    }
    if (n) out.push({ table, count: n });
  }
  return out;
}

/**
 * Progres yang dibuat otomatis oleh penjadwal GudanKu (fase pertama saat tanggal mulai tiba) dan belum
 * disentuh sama sekali: belum dikonfirmasi owner dan tidak ada task/sub-task/cek ruangan yang dicentang.
 */
export function untouchedProgress(snapshot: AppDatabaseSnapshot, projectId: string): { instanceIds: string[]; checklistIds: string[] } {
  const instances = snapshot.project_progress_instances.filter((i) => i.project_id === projectId);
  if (instances.length !== 1) return { instanceIds: [], checklistIds: [] };
  const inst = instances[0];
  if (inst.status !== 'AKTIF' || inst.owner_confirmed_at) return { instanceIds: [], checklistIds: [] };
  const cls = snapshot.project_task_checklists.filter((c) => c.instance_id === inst.instance_id);
  const touched = cls.some((c) => c.is_done || (c.subtasks || []).some((st) => st.is_done) || (c.room_checks || []).length > 0);
  if (touched) return { instanceIds: [], checklistIds: [] };
  return { instanceIds: [inst.instance_id], checklistIds: cls.map((c) => c.checklist_id) };
}

export async function rabUsage(projectId: string): Promise<number> {
  return db.rab_headers.where('project_id').equals(projectId).count();
}

/**
 * Cek boleh hapus dari aplikasi `app`. Mengembalikan alasan penolakan (null = boleh).
 */
export async function deleteBlocker(snapshot: AppDatabaseSnapshot, p: ProjectRecord, app: AppOrigin): Promise<string | null> {
  const origin = projectOrigin(p);
  if (origin !== app) return `Proyek ini dibuat di ${ORIGIN_LABEL[origin]}, jadi hanya bisa dihapus dari ${ORIGIN_LABEL[origin]}.`;
  const used = gudankuUsage(snapshot, p);
  const rabCount = await rabUsage(p.project_id);
  if (app === 'RABKU') {
    if (used.length) return `Proyek sudah dipakai di GudanKu (${used.map((u) => `${u.table} ${u.count}`).join(', ')}). Hapus ditolak.`;
    return null;
  }
  if (rabCount) return `Proyek sudah dipakai di RaB.Ku (${rabCount} versi RAB). Hapus ditolak.`;
  if (used.length) return `Proyek masih punya data GudanKu (${used.map((u) => `${u.table} ${u.count}`).join(', ')}). Kosongkan dulu sebelum menghapus.`;
  return null;
}

/** Hapus proyek (setelah deleteBlocker === null). Dari RaB.Ku: semua versi RAB proyek ikut terhapus. */
export async function deleteSharedProject(snapshot: AppDatabaseSnapshot, projectId: string, app: AppOrigin) {
  const p = snapshot.projects.find((x) => x.project_id === projectId);
  if (!p) throw new Error('Proyek tidak ditemukan.');
  const why = await deleteBlocker(snapshot, p, app);
  if (why) throw new Error(why);
  const headers = await db.rab_headers.where('project_id').equals(projectId).primaryKeys();
  const items = headers.length ? await db.rab_work_items.where('rab_id').anyOf(headers as string[]).primaryKeys() : [];
  const bds = items.length ? await db.rab_rap_breakdowns.where('work_item_id').anyOf(items as string[]).primaryKeys() : [];
  const adds = headers.length ? await db.rab_addendums.where('rab_id').anyOf(headers as string[]).primaryKeys() : [];
  const addItems = adds.length ? await db.rab_addendum_items.where('addendum_id').anyOf(adds as string[]).primaryKeys() : [];
  const auto = untouchedProgress(snapshot, projectId);
  await db.transaction('rw', [db.projects, db.project_progress_instances, db.project_task_checklists, db.rab_headers, db.rab_work_items, db.rab_rap_breakdowns, db.rab_addendums, db.rab_addendum_items], async () => {
    if (addItems.length) await db.rab_addendum_items.bulkDelete(addItems as string[]);
    if (adds.length) await db.rab_addendums.bulkDelete(adds as string[]);
    if (bds.length) await db.rab_rap_breakdowns.bulkDelete(bds as string[]);
    if (items.length) await db.rab_work_items.bulkDelete(items as string[]);
    if (headers.length) await db.rab_headers.bulkDelete(headers as string[]);
    if (auto.checklistIds.length) await db.project_task_checklists.bulkDelete(auto.checklistIds);
    if (auto.instanceIds.length) await db.project_progress_instances.bulkDelete(auto.instanceIds);
    await db.projects.delete(projectId);
  });
}
