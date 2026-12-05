/**
 * Update 3 Des 2026 — Sub-Task, Dependensi & task tambahan saat progres berjalan.
 *
 *  - Sub-task disimpan sebagai array di Master Task (`task_masters.subtasks`) dan disalin ke task proyek
 *    (`project_task_checklists.subtasks`) saat fase dibuat. Tidak ada tabel baru (aman untuk sync_records).
 *  - Sub-task berurutan: sub-task baru bisa dicentang setelah sub-task sebelumnya selesai, kecuali yang
 *    ditandai `is_parallel` (boleh jalan bersamaan dengan sub-task sebelumnya → satu "kelompok").
 *  - Task dengan sub-task otomatis selesai saat semua sub-task dicentang.
 *  - Dependensi task (`depends_on_task_ids`) sudah diganti (4 Des 2026) dengan urutan/paralel task di Master Progres
 *    Kerja (`progress_task_mappings.task_order` + `is_parallel`), lihat getTaskBlockers di inventoryEngine.
 *  - "Master Sub-Task" = katalog global `subtask_masters` (nama unik, reusable; lihat subtaskCatalog.ts).
 */
import { markEditedAfterImport } from './importInfo';
import { db } from './dexieDb';
import {
  addDaysToDate,
  assertRole,
  getActiveUser,
  getTaskBlockers,
  recalculateAllProgressDurationsInDb,
} from './inventoryEngine';
import { normalizeText } from './categoryEngine';
import { getTaskRooms, isRoomDone } from './roomRepeat';
import { cleanSubtaskName, ensureSubtaskCatalog, subtaskMasterIdForName } from './subtaskCatalog';
import type {
  AppDatabaseSnapshot,
  MasterSubTask,
  ProjectSubTask,
  ProjectTaskChecklist,
  SubtaskMaster,
  TaskMaster,
} from '@/types/database';

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface SubTaskDraft {
  subtask_id?: string;
  name: string;
  is_parallel?: boolean;
  subtask_master_id?: string | null;
  room_master_ids?: string[] | null;
}

// ---------------------------------------------------------------------------
// Aturan kunci
// ---------------------------------------------------------------------------

/** Nomor kelompok tiap sub-task: sub-task non-paralel memulai kelompok baru. */
export function subtaskGroupIndex(subtasks: Array<Pick<MasterSubTask, 'is_parallel'>>): number[] {
  let g = -1;
  return subtasks.map((st, i) => {
    if (i === 0 || !st.is_parallel) g += 1;
    return g;
  });
}

/** Sub-task yang harus selesai dulu sebelum sub-task ke-`index` bisa dicentang. */
export function getSubtaskBlockers(subtasks: ProjectSubTask[], index: number): ProjectSubTask[] {
  const groups = subtaskGroupIndex(subtasks);
  const g = groups[index];
  return subtasks.filter((st, i) => groups[i] < g && !st.is_done);
}

export function subtaskProgress(task: Pick<ProjectTaskChecklist, 'subtasks'>): { done: number; total: number } {
  const list = task.subtasks || [];
  return { done: list.filter((s) => s.is_done).length, total: list.length };
}

/** Teks "Menunggu: …" untuk task (dependensi task) — kosong bila tidak menunggu apa pun. */
export function taskWaitingLabel(snapshot: AppDatabaseSnapshot, task: ProjectTaskChecklist): string {
  if (task.is_done) return '';
  const b = getTaskBlockers(snapshot, task);
  return b.length ? `Menunggu: ${b.map((x) => x.task_name).join(', ')}` : '';
}

/** Master Sub-Task: nama sub-task unik dari semua Master Task (untuk saran nama). */
export function getSubtaskNameSuggestions(snapshot: AppDatabaseSnapshot, query: string, exclude: string[] = [], limit = 6): string[] {
  const seen = new Map<string, string>();
  for (const m of snapshot.subtask_masters || []) if (m.subtask_name) seen.set(normalizeText(m.subtask_name), m.subtask_name);
  for (const t of snapshot.task_masters) for (const st of t.subtasks || []) if (st.name) seen.set(normalizeText(st.name), st.name);
  for (const c of snapshot.project_task_checklists) for (const st of c.subtasks || []) if (st.name) seen.set(normalizeText(st.name), st.name);
  const q = normalizeText(query);
  const ex = new Set(exclude.map(normalizeText));
  return [...seen.entries()]
    .filter(([k]) => !ex.has(k) && (!q || k.includes(q)))
    .sort((a, b) => Number(!a[0].startsWith(q)) - Number(!b[0].startsWith(q)) || a[1].localeCompare(b[1]))
    .slice(0, limit)
    .map(([, v]) => v);
}

function cleanSubtasks(list: SubTaskDraft[], prev: ProjectSubTask[] = []): ProjectSubTask[] {
  return list
    .map((d) => ({ ...d, name: d.name.trim().replace(/\s+/g, ' ') }))
    .filter((d) => d.name)
    .map((d) => {
      const old = d.subtask_id ? prev.find((p) => p.subtask_id === d.subtask_id) : undefined;
      return {
        subtask_id: d.subtask_id || uuid(),
        name: d.name,
        is_parallel: Boolean(d.is_parallel),
        subtask_master_id: d.subtask_master_id || old?.subtask_master_id || null,
        room_master_ids: d.room_master_ids?.length ? [...d.room_master_ids] : null,
        is_done: old?.is_done || false,
        completed_at: old?.completed_at || null,
        completed_by: old?.completed_by || null,
      };
    });
}

function toMasterSubtasks(list: ProjectSubTask[]): MasterSubTask[] {
  return list.map((s) => ({
    subtask_id: s.subtask_id,
    name: s.name,
    is_parallel: Boolean(s.is_parallel),
    subtask_master_id: s.subtask_master_id || null,
    room_master_ids: s.room_master_ids?.length ? [...s.room_master_ids] : null,
  }));
}

function getInstance(snapshot: AppDatabaseSnapshot, instanceId: string) {
  const inst = snapshot.project_progress_instances.find((i) => i.instance_id === instanceId);
  if (!inst) throw new Error('Fase proyek tidak ditemukan.');
  return inst;
}

// ---------------------------------------------------------------------------
// Aksi
// ---------------------------------------------------------------------------

export async function toggleProjectSubTask(
  snapshot: AppDatabaseSnapshot,
  checklistId: string,
  subtaskId: string,
  isDone: boolean
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Checklist Sub-Task');
  const task = snapshot.project_task_checklists.find((c) => c.checklist_id === checklistId);
  if (!task) throw new Error('Task tidak ditemukan.');
  const inst = getInstance(snapshot, task.instance_id);
  if (inst.status === 'SELESAI') throw new Error('Fase ini sudah selesai.');
  const list = [...(task.subtasks || [])];
  const idx = list.findIndex((s) => s.subtask_id === subtaskId);
  if (idx < 0) throw new Error('Sub-task tidak ditemukan.');
  if (isDone) {
    const waitTask = getTaskBlockers(snapshot, task);
    if (waitTask.length) throw new Error(`Task "${task.task_name}" menunggu: ${waitTask.map((w) => w.task_name).join(', ')}.`);
    const waitSub = getSubtaskBlockers(list, idx);
    if (waitSub.length) throw new Error(`Sub-task "${list[idx].name}" menunggu: ${waitSub.map((w) => w.name).join(', ')}.`);
  }
  const now = new Date().toISOString();
  list[idx] = { ...list[idx], is_done: isDone, completed_at: isDone ? now : null, completed_by: isDone ? user!.user_id : null };
  // Update 5 Des 2026: task per ruangan juga menunggu semua ruangan dicentang
  const rooms = getTaskRooms(snapshot, task);
  const allDone = list.length > 0 && list.every((s) => s.is_done) && rooms.every((r) => isRoomDone(task, r.project_room_id));
  await db.project_task_checklists.update(checklistId, {
    subtasks: list,
    is_done: allDone,
    completed_at: allDone ? task.completed_at || now : null,
    completed_by: allDone ? task.completed_by || user!.user_id : null,
  });
  return { taskDone: allDone };
}

/** Update 5 Des 2026: centang / batal centang satu ruangan pada task "Ulangi per Ruangan". */
export async function toggleProjectTaskRoom(
  snapshot: AppDatabaseSnapshot,
  checklistId: string,
  projectRoomId: string,
  isDone: boolean
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Checklist Ruangan Task');
  const task = snapshot.project_task_checklists.find((c) => c.checklist_id === checklistId);
  if (!task) throw new Error('Task tidak ditemukan.');
  const inst = getInstance(snapshot, task.instance_id);
  if (inst.status === 'SELESAI') throw new Error('Fase ini sudah selesai.');
  const rooms = getTaskRooms(snapshot, task);
  if (!rooms.some((r) => r.project_room_id === projectRoomId)) throw new Error('Ruangan tidak ada di task ini.');
  if (isDone) {
    const waitTask = getTaskBlockers(snapshot, task);
    if (waitTask.length) throw new Error(`Task "${task.task_name}" menunggu: ${waitTask.map((w) => w.task_name).join(', ')}.`);
  }
  const now = new Date().toISOString();
  const checks = (task.room_checks || []).filter((x) => x.project_room_id !== projectRoomId);
  checks.push({ project_room_id: projectRoomId, is_done: isDone, completed_at: isDone ? now : null, completed_by: isDone ? user!.user_id : null });
  const next = { ...task, room_checks: checks };
  const subs = task.subtasks || [];
  const allDone = rooms.every((r) => isRoomDone(next, r.project_room_id)) && subs.every((s) => s.is_done);
  await db.project_task_checklists.update(checklistId, {
    room_checks: checks,
    is_done: allDone,
    completed_at: allDone ? task.completed_at || now : null,
    completed_by: allDone ? task.completed_by || user!.user_id : null,
  });
  return { taskDone: allDone };
}

export interface ProjectTaskPayload {
  task_name: string;
  task_detail: string;
  estimated_duration_days: number;
  subtasks: SubTaskDraft[];
  /** LEGACY: diabaikan sejak 4 Des 2026 (urutan task dari Master Progres Kerja) */
  depends_on_task_ids?: string[];
  room_master_ids?: string[];
}

/** Edit task proyek (salinan). saveToMaster = ikut perbarui Master Task untuk proyek berikutnya. */
export async function updateProjectTask(
  snapshot: AppDatabaseSnapshot,
  checklistId: string,
  payload: ProjectTaskPayload,
  saveToMaster: boolean
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Edit Task Proyek');
  const task = snapshot.project_task_checklists.find((c) => c.checklist_id === checklistId);
  if (!task) throw new Error('Task tidak ditemukan.');
  const name = payload.task_name.trim();
  if (name.length < 2) throw new Error('Isi nama task.');
  const inst = getInstance(snapshot, task.instance_id);
  const days = Math.max(1, Math.round(Number(payload.estimated_duration_days || 1)));
  const subtasks = cleanSubtasks(payload.subtasks, task.subtasks || []);
  const now = new Date().toISOString();
  const roomsOk = getTaskRooms(snapshot, { ...task, room_master_ids: payload.room_master_ids ?? task.room_master_ids }).every((r) =>
    isRoomDone(task, r.project_room_id)
  );
  const allDone = subtasks.length > 0 ? subtasks.every((s) => s.is_done) && roomsOk : task.is_done;
  const master = snapshot.task_masters.find((t) => t.task_master_id === task.task_master_id);

  await db.transaction('rw', [db.project_task_checklists, db.project_progress_instances, db.task_masters, db.work_progress_masters, db.progress_task_mappings], async () => {
    await db.project_task_checklists.update(checklistId, {
      task_name: name,
      task_detail: payload.task_detail.trim() || null,
      estimated_duration_days: days,
      subtasks,
      ...(payload.room_master_ids !== undefined ? { room_master_ids: payload.room_master_ids.length ? [...payload.room_master_ids] : null } : {}),
      is_done: allDone,
      completed_at: allDone ? task.completed_at || now : null,
      completed_by: allDone ? task.completed_by || user!.user_id : null,
    });
    const delta = days - Number(task.estimated_duration_days || 0);
    if (delta !== 0 && inst.status !== 'SELESAI') {
      await db.project_progress_instances.update(inst.instance_id, { due_date: addDaysToDate(inst.due_date, delta) });
    }
    if (saveToMaster && master) {
      const patch: Partial<TaskMaster> = {
        task_name: name,
        task_detail: payload.task_detail.trim() || null,
        subtasks: toMasterSubtasks(subtasks),
        ...(payload.room_master_ids !== undefined ? { room_master_ids: payload.room_master_ids.length ? [...payload.room_master_ids] : null } : {}),
      };
      // Durasi master hanya diubah bila task ini tidak diskalakan dengan luas tanah
      if (!master.scale_by_land_area) {
        patch.estimated_duration_days = days;
        patch.duration_unit = 'HARI';
        patch.duration_value = days;
      }
      await db.task_masters.update(master.task_master_id, patch);
      await recalculateAllProgressDurationsInDb();
    }
  });
  if (saveToMaster && master) await ensureSubtaskCatalog();
}

/** Tambah task ke fase yang sedang berjalan (dari Master Task atau nama baru). */
export async function addProjectTask(
  snapshot: AppDatabaseSnapshot,
  instanceId: string,
  payload: ProjectTaskPayload & { task_master_id?: string | null },
  saveToMaster: boolean
): Promise<ProjectTaskChecklist> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Tambah Task Proyek');
  const inst = getInstance(snapshot, instanceId);
  if (inst.status === 'SELESAI') throw new Error('Fase ini sudah selesai. Pilih fase yang sedang berjalan.');
  const name = payload.task_name.trim();
  if (name.length < 2) throw new Error('Isi nama task.');
  const days = Math.max(1, Math.round(Number(payload.estimated_duration_days || 1)));
  const existing = payload.task_master_id ? snapshot.task_masters.find((t) => t.task_master_id === payload.task_master_id) : undefined;
  if (
    existing &&
    snapshot.project_task_checklists.some((c) => c.instance_id === instanceId && c.task_master_id === existing.task_master_id)
  ) {
    throw new Error(`Task "${existing.task_name}" sudah ada di fase ini.`);
  }
  const subtasks = cleanSubtasks(payload.subtasks);
  const now = new Date().toISOString();
  const masterId = existing?.task_master_id || (saveToMaster ? uuid() : `manual-${uuid()}`);
  const reqs = existing ? snapshot.task_master_requirements.filter((r) => r.task_master_id === existing.task_master_id) : [];

  const row: ProjectTaskChecklist = {
    checklist_id: uuid(),
    instance_id: instanceId,
    task_master_id: masterId,
    task_name: name,
    task_detail: payload.task_detail.trim() || null,
    tools_used: reqs.length ? reqs.map((r) => `${r.item_name} (${r.item_size})`).join(', ') : null,
    estimated_duration_days: days,
    scale_by_land_area: existing?.scale_by_land_area || false,
    is_done: false,
    completed_at: null,
    completed_by: null,
    subtasks,
    room_master_ids: payload.room_master_ids?.length ? [...payload.room_master_ids] : existing?.room_master_ids || null,
    added_mid_phase: true,
  };

  await db.transaction('rw', [db.project_task_checklists, db.project_progress_instances, db.task_masters, db.progress_task_mappings, db.work_progress_masters], async () => {
    await db.project_task_checklists.put(row);
    await db.project_progress_instances.update(instanceId, { due_date: addDaysToDate(inst.due_date, days) });
    if (saveToMaster) {
      if (!existing) {
        const master: TaskMaster = {
          task_master_id: masterId,
          task_name: name,
          task_detail: row.task_detail,
          estimated_duration_days: days,
          scale_by_land_area: false,
          created_at: now,
          duration_unit: 'HARI',
          duration_value: days,
          subtasks: toMasterSubtasks(subtasks),
          room_master_ids: row.room_master_ids || null,
        };
        await db.task_masters.put(master);
      }
      const mapped = snapshot.progress_task_mappings.some(
        (m) => m.progress_master_id === inst.progress_master_id && m.task_master_id === masterId
      );
      if (!mapped) {
        const order =
          Math.max(0, ...snapshot.progress_task_mappings.filter((m) => m.progress_master_id === inst.progress_master_id).map((m) => m.task_order)) + 1;
        await db.progress_task_mappings.put({
          mapping_id: uuid(),
          progress_master_id: inst.progress_master_id,
          task_master_id: masterId,
          task_order: order,
        });
      }
      await recalculateAllProgressDurationsInDb();
    }
  });
  if (saveToMaster) await ensureSubtaskCatalog();
  return row;
}

export async function deleteProjectTask(snapshot: AppDatabaseSnapshot, checklistId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Hapus Task Proyek');
  const task = snapshot.project_task_checklists.find((c) => c.checklist_id === checklistId);
  if (!task) return;
  await db.transaction('rw', [db.project_task_checklists], async () => {
    await db.project_task_checklists.delete(checklistId);
    // Task lain yang menunggu task ini tidak lagi terkunci olehnya
    const others = snapshot.project_task_checklists.filter(
      (c) => c.instance_id === task.instance_id && (c.depends_on_task_ids || []).includes(task.task_master_id)
    );
    for (const o of others) {
      const deps = (o.depends_on_task_ids || []).filter((d) => d !== task.task_master_id);
      await db.project_task_checklists.update(o.checklist_id, { depends_on_task_ids: deps.length ? deps : null });
    }
  });
}

/** Kosongkan Task: hapus SEMUA task proyek (semua fase, termasuk yang sudah selesai). */
export async function clearProjectTasks(snapshot: AppDatabaseSnapshot, projectId: string): Promise<number> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Kosongkan Task Proyek');
  const instIds = new Set(snapshot.project_progress_instances.filter((i) => i.project_id === projectId).map((i) => i.instance_id));
  const ids = snapshot.project_task_checklists.filter((c) => instIds.has(c.instance_id)).map((c) => c.checklist_id);
  if (ids.length) await db.project_task_checklists.bulkDelete(ids);
  return ids.length;
}

// ---------------------------------------------------------------------------
// Update 3 Des 2026 18:30: tab Master Sub-task (Progres Kerja > Task > Sub-task)
// ---------------------------------------------------------------------------
/** Simpan daftar sub-task satu Master Task tanpa membuka Edit Task. Task proyek yang sudah berjalan tidak berubah. */
export async function saveTaskMasterSubtasks(snapshot: AppDatabaseSnapshot, taskMasterId: string, drafts: SubTaskDraft[]) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Master Sub-task');
  const prev = snapshot.task_masters.find((t) => t.task_master_id === taskMasterId);
  if (!prev) throw new Error('Master Task tidak ditemukan.');
  const seen = new Set<string>();
  const subtasks: MasterSubTask[] = [];
  for (const d of drafts) {
    const name = d.name.trim().replace(/\s+/g, ' ');
    if (!name || seen.has(normalizeText(name))) continue;
    seen.add(normalizeText(name));
    subtasks.push({
      subtask_id: d.subtask_id || uuid(),
      name,
      is_parallel: subtasks.length > 0 && Boolean(d.is_parallel),
      subtask_master_id: d.subtask_master_id || null,
      room_master_ids: d.room_master_ids?.length ? [...d.room_master_ids] : null,
    });
  }
  await db.task_masters.put({ ...prev, subtasks, ...(prev.import_info ? { import_info: markEditedAfterImport(prev.import_info) } : {}) });
  await ensureSubtaskCatalog();
  return subtasks.length;
}

// ---------------------------------------------------------------------------
// Update 3 Des 2026 21:00: CRUD Master Sub-task global (reusable, nama unik)
// ---------------------------------------------------------------------------
export interface SubtaskMasterPayload {
  subtask_master_id?: string;
  subtask_name: string;
  subtask_detail: string;
  /** Master Task yang memakai sub-task ini (urutan di task diatur di Edit Task). */
  task_master_ids: string[];
}

/** Master Task yang memakai sebuah entri katalog (via tautan, atau nama sama untuk data lama). */
export function tasksUsingSubtaskMaster(snapshot: AppDatabaseSnapshot, entry: SubtaskMaster): TaskMaster[] {
  const k = normalizeText(entry.subtask_name);
  return snapshot.task_masters.filter((t) =>
    (t.subtasks || []).some((st) => st.subtask_master_id === entry.subtask_master_id || (!st.subtask_master_id && normalizeText(st.name) === k))
  );
}

export async function saveSubtaskMaster(snapshot: AppDatabaseSnapshot, payload: SubtaskMasterPayload): Promise<SubtaskMaster> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Master Sub-task');
  const name = cleanSubtaskName(payload.subtask_name);
  if (name.length < 2) throw new Error('Isi nama sub-task.');
  const prev = payload.subtask_master_id
    ? snapshot.subtask_masters.find((m) => m.subtask_master_id === payload.subtask_master_id)
    : undefined;
  const clash = snapshot.subtask_masters.find(
    (m) => normalizeText(m.subtask_name) === normalizeText(name) && m.subtask_master_id !== prev?.subtask_master_id
  );
  if (clash) throw new Error(`Sub-task "${clash.subtask_name}" sudah ada di Master Sub-task.`);
  const now = new Date().toISOString();
  let id = prev?.subtask_master_id || subtaskMasterIdForName(name);
  if (!prev && snapshot.subtask_masters.some((m) => m.subtask_master_id === id)) id = `${id}-${uuid().slice(0, 6)}`;
  const entry: SubtaskMaster = {
    subtask_master_id: id,
    subtask_name: name,
    subtask_detail: payload.subtask_detail.trim() || null,
    created_at: prev?.created_at || now,
    updated_at: now,
  };
  const oldKey = prev ? normalizeText(prev.subtask_name) : normalizeText(name);
  const wanted = new Set(payload.task_master_ids);
  await db.transaction('rw', [db.subtask_masters, db.task_masters], async () => {
    await db.subtask_masters.put(entry);
    for (const t of snapshot.task_masters) {
      const list = t.subtasks || [];
      const idx = list.findIndex((st) => st.subtask_master_id === id || (!st.subtask_master_id && normalizeText(st.name) === oldKey));
      const has = idx >= 0;
      if (wanted.has(t.task_master_id)) {
        const next = has
          ? list.map((st, i) => (i === idx ? { ...st, name, subtask_master_id: id } : st))
          : [...list, { subtask_id: uuid(), name, is_parallel: false, subtask_master_id: id }];
        await db.task_masters.update(t.task_master_id, { subtasks: next });
      } else if (has) {
        await db.task_masters.update(t.task_master_id, { subtasks: list.filter((_, i) => i !== idx) });
      }
    }
  });
  return entry;
}

/** Hapus dari katalog + lepas dari semua Master Task. Task proyek yang sudah berjalan tidak berubah. */
export async function deleteSubtaskMaster(snapshot: AppDatabaseSnapshot, subtaskMasterId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Master Sub-task');
  const entry = snapshot.subtask_masters.find((m) => m.subtask_master_id === subtaskMasterId);
  if (!entry) return;
  const users = tasksUsingSubtaskMaster(snapshot, entry);
  const k = normalizeText(entry.subtask_name);
  await db.transaction('rw', [db.subtask_masters, db.task_masters], async () => {
    for (const t of users) {
      await db.task_masters.update(t.task_master_id, {
        subtasks: (t.subtasks || []).filter((st) => !(st.subtask_master_id === subtaskMasterId || (!st.subtask_master_id && normalizeText(st.name) === k))),
      });
    }
    await db.subtask_masters.delete(subtaskMasterId);
  });
}
