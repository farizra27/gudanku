/**
 * Update 5 Des 2026 — Task "Ulangi per Ruangan" (repetisi pengawasan di setiap ruangan).
 *
 *  - Master Task punya `repeat_per_room`. Bila belum pernah diatur (undefined), default ON untuk task
 *    finishing per ruangan: Acian, Plesteran, Kelistrikan, Pengecatan, Plafon, Pemipaan, Sanitasi,
 *    Waterproofing, Kusen/Pintu/Jendela (dicocokkan dari nama task, tidak peka huruf besar/kecil).
 *  - Di proyek, task ini dicentang per ruangan (`project_task_checklists.room_checks`).
 *    Ruangan = ruangan/area proyek yang dipilih di task (room_master_ids) bila ada, selain itu semua ruangan proyek.
 *    Bila fase punya Lantai, hanya ruangan di lantai itu (bila ada).
 *  - Task selesai bila semua ruangan sudah dicentang (dan semua sub-task, bila ada).
 *  - Proyek tanpa ruangan yang cocok → task dicentang biasa.
 *  File ini murni (tanpa Dexie) agar bisa dipakai di engine mana pun tanpa import melingkar.
 */
import type { AppDatabaseSnapshot, ProjectRoom, ProjectTaskChecklist, TaskMaster } from '@/types/database';

const DEFAULT_KEYWORDS = [
  'acian',
  'plesteran',
  'kelistrikan',
  'pengecatan',
  'plafon',
  'pemipaan',
  'sanitasi',
  'waterproof',
  'kusen',
];

/** true bila nama task termasuk daftar default pengawasan per ruangan. */
export function isDefaultRepeatName(name: string): boolean {
  const n = (name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  return DEFAULT_KEYWORDS.some((k) => n.includes(k));
}

export function masterRepeatsPerRoom(task: Pick<TaskMaster, 'task_name' | 'repeat_per_room'> | undefined | null): boolean {
  if (!task) return false;
  if (typeof task.repeat_per_room === 'boolean') return task.repeat_per_room;
  return isDefaultRepeatName(task.task_name);
}

export function checklistRepeatsPerRoom(snapshot: AppDatabaseSnapshot, c: ProjectTaskChecklist): boolean {
  if (typeof c.repeat_per_room === 'boolean') return c.repeat_per_room;
  const master = snapshot.task_masters.find((t) => t.task_master_id === c.task_master_id);
  return master ? masterRepeatsPerRoom(master) : isDefaultRepeatName(c.task_name);
}

function floorSort(snapshot: AppDatabaseSnapshot, floorId?: string | null): number {
  if (!floorId) return Number.MAX_SAFE_INTEGER;
  return (snapshot.floor_masters || []).find((f) => f.floor_master_id === floorId)?.sort_order ?? Number.MAX_SAFE_INTEGER - 1;
}

/** Ruangan proyek tempat task diawasi (kosong = tidak berlaku per ruangan). */
export function getTaskRooms(snapshot: AppDatabaseSnapshot, c: ProjectTaskChecklist): ProjectRoom[] {
  if (!checklistRepeatsPerRoom(snapshot, c)) return [];
  const inst = snapshot.project_progress_instances.find((i) => i.instance_id === c.instance_id);
  if (!inst) return [];
  let rooms = (snapshot.project_rooms || []).filter((r) => r.project_id === inst.project_id);
  const picked = c.room_master_ids || [];
  if (picked.length > 0) rooms = rooms.filter((r) => picked.includes(r.room_master_id));
  const phaseFloor = snapshot.work_progress_masters.find((w) => w.progress_master_id === inst.progress_master_id)?.floor_master_id;
  if (phaseFloor) {
    const onFloor = rooms.filter((r) => r.floor_master_id === phaseFloor);
    if (onFloor.length > 0) rooms = onFloor;
  }
  return [...rooms].sort(
    (a, b) => floorSort(snapshot, a.floor_master_id) - floorSort(snapshot, b.floor_master_id) || a.room_name.localeCompare(b.room_name)
  );
}

export function isRoomDone(c: ProjectTaskChecklist, projectRoomId: string): boolean {
  return Boolean((c.room_checks || []).find((x) => x.project_room_id === projectRoomId)?.is_done);
}

export function roomCheckProgress(snapshot: AppDatabaseSnapshot, c: ProjectTaskChecklist): { done: number; total: number } {
  const rooms = getTaskRooms(snapshot, c);
  return { done: rooms.filter((r) => isRoomDone(c, r.project_room_id)).length, total: rooms.length };
}
