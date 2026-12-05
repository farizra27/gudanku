'use client';

/**
 * Update 3 Des 2026 — Sub-Task, Dependensi & detail task proyek.
 *  - SubTaskEditor: daftar sub-task berurutan (cari nama dari Master Sub-Task, saklar "Bisa paralel", urutkan, hapus).
 *  - (4 Des 2026) DependencyPicker dihapus: urutan task kini diatur di Master Progres Kerja (TaskOrderList).
 *  - ProjectTaskDetailModal: buka task proyek → centang sub-task (dengan kunci), Edit Task (tambah/hapus sub-task), Hapus.
 *  - AddProjectTaskModal: tambah task ke fase yang sedang berjalan (dari Master Task atau nama baru).
 */
import { getTaskRooms, isRoomDone } from '@/lib/roomRepeat';
import { roomDisplayName } from '@/lib/roomEngine';
import { phaseFloorSuffix } from '@/lib/phaseFloor';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  Clock,
  GitBranch,
  Home,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ConfirmDialog, type ConfirmRequest } from '@/components/ConfirmDialog';
import { SearchInput } from '@/components/ui/search-input';
import { isOwnerLike } from '@/lib/roles';
import { formatProjectWithOwner, getProjectTaskStep, getTaskBlockers, toggleProjectTaskChecklist } from '@/lib/inventoryEngine';
import {
  addProjectTask,
  deleteProjectTask,
  getSubtaskBlockers,
  getSubtaskNameSuggestions,
  subtaskProgress,
  toggleProjectSubTask,
  toggleProjectTaskRoom,
  deleteSubtaskMaster,
  saveSubtaskMaster,
  tasksUsingSubtaskMaster,
  updateProjectTask,
  type SubTaskDraft,
} from '@/lib/taskEngine';
import { normalizeText } from '@/lib/categoryEngine';
import { ensureSubtaskCatalog, findSubtaskMasterByName } from '@/lib/subtaskCatalog';
import { ListToolbar, RoomAreaPicker, SearchPickList, SelectedChips, matchesQuery, roomLabels } from '@/components/ProgresKerjaTools';
import type { ProjectProgressInstance, ProjectTaskChecklist } from '@/types/database';

const inputCls = 'min-h-[42px] w-full min-w-0 rounded-control border border-slate-300 px-3 text-sm font-medium';

function draftKey(d: SubTaskDraft, i: number) {
  return d.subtask_id || `new-${i}`;
}

// ---------------------------------------------------------------------------
// Editor sub-task
// ---------------------------------------------------------------------------
export function SubTaskEditor({ value, onChange }: { value: SubTaskDraft[]; onChange: (v: SubTaskDraft[]) => void }) {
  const { snapshot } = useAppData();
  const [name, setName] = useState('');
  const [focus, setFocus] = useState(false);
  const [roomsOpen, setRoomsOpen] = useState<number | null>(null);
  if (!snapshot) return null;
  const suggestions = focus ? getSubtaskNameSuggestions(snapshot, name, value.map((v) => v.name)) : [];
  const add = (n: string) => {
    const clean = n.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    if (value.some((v) => normalizeText(v.name) === normalizeText(clean))) return;
    // Sub-task reusable: nama yang sudah ada di Master Sub-task ditautkan (ejaan mengikuti katalog)
    const entry = findSubtaskMasterByName(snapshot.subtask_masters || [], clean);
    onChange([
      ...value,
      { name: entry?.subtask_name || clean, is_parallel: false, subtask_master_id: entry?.subtask_master_id || null },
    ]);
    setName('');
  };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3 text-xs">
      <div>
        <div className="font-bold text-slate-700">Sub-Task (berurutan)</div>
        <p className="text-[0.6875rem] text-slate-500">
          Sub-task dikerjakan dari atas ke bawah. Nyalakan <strong>Bisa paralel</strong> bila boleh dikerjakan bersamaan dengan
          sub-task di atasnya. Task otomatis selesai saat semua sub-task dicentang.
        </p>
      </div>
      {value.length > 0 && (
        <ol className="flex flex-col gap-1.5">
          {value.map((st, i) => (
            <li key={draftKey(st, i)} className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-white p-2">
              <div className="flex items-center gap-1.5">
                <span className="w-5 shrink-0 text-center font-bold text-slate-500">{i + 1}</span>
                <input
                  type="text"
                  value={st.name}
                  aria-label={`Nama sub-task ${i + 1}`}
                  onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))}
                  className="min-h-[38px] w-full min-w-0 rounded-control border border-slate-300 px-2.5 text-sm font-medium"
                />
                <button
                  type="button"
                  aria-label="Naikkan"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-control border border-slate-300 disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Turunkan"
                  disabled={i === value.length - 1}
                  onClick={() => move(i, 1)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-control border border-slate-300 disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Hapus sub-task ${st.name}`}
                  onClick={() => onChange(value.filter((_, k) => k !== i))}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-control border border-red-300 text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {i > 0 && (
                <label className="flex items-center gap-2 pl-6 font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={Boolean(st.is_parallel)}
                    onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, is_parallel: e.target.checked } : x)))}
                    className="h-4 w-4"
                  />
                  Bisa paralel dengan &quot;{value[i - 1].name || 'sub-task sebelumnya'}&quot;
                </label>
              )}
              {/* Update 3 Des 2026 21:00: Ruangan/Area per sub-task (bisa > 1) */}
              <div className="pl-6">
                <button
                  type="button"
                  onClick={() => setRoomsOpen(roomsOpen === i ? null : i)}
                  aria-expanded={roomsOpen === i}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 text-[0.6875rem] font-bold text-slate-700"
                >
                  <MapPin className="h-3 w-3" /> Ruang/Area ({(st.room_master_ids || []).length})
                </button>
                {roomsOpen === i && (
                  <div className="mt-1.5">
                    <RoomAreaPicker
                      compact
                      value={st.room_master_ids || []}
                      onChange={(ids) => onChange(value.map((x, k) => (k === i ? { ...x, room_master_ids: ids } : x)))}
                    />
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="relative flex gap-1.5">
        <SearchInput
          value={name}
          onValueChange={(v) => {
            setName(v);
            setFocus(true);
          }}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(name);
            }
          }}
          placeholder="Cari Master Sub-Task atau ketik baru, mis. Potong besi"
          className={inputCls}
        />
        <button
          type="button"
          onClick={() => add(name)}
          className="inline-flex min-h-[42px] shrink-0 items-center gap-1 rounded-control border border-slate-300 bg-white px-3 font-bold text-slate-800"
        >
          <Plus className="h-3.5 w-3.5" /> Sub-task
        </button>
        {suggestions.length > 0 && (
          <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-control border border-slate-200 bg-white shadow-lg">
            {suggestions.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    add(s);
                    setFocus(false);
                  }}
                  className="flex min-h-[40px] w-full items-center justify-between px-3 text-left hover:bg-slate-50"
                >
                  <span className="font-bold text-slate-900">{s}</span>
                  <span className="text-[0.625rem] font-semibold text-slate-500">Master Sub-Task</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Form task proyek (dipakai Edit & Tambah)
// ---------------------------------------------------------------------------
interface TaskFormState {
  task_master_id: string | null;
  task_name: string;
  task_detail: string;
  estimated_duration_days: number;
  subtasks: SubTaskDraft[];
  room_master_ids: string[];
  saveToMaster: boolean;
}

function TaskFormFields({
  form,
  setForm,
  masterHint,
}: {
  form: TaskFormState;
  setForm: (f: TaskFormState) => void;
  masterHint: string;
}) {
  return (
    <div className="flex flex-col gap-3 text-xs">
      <label className="flex flex-col gap-1 font-bold text-slate-700">
        Nama Task *
        <input type="text" value={form.task_name} onChange={(e) => setForm({ ...form, task_name: e.target.value })} className={inputCls} />
      </label>
      <label className="flex flex-col gap-1 font-bold text-slate-700">
        Deskripsi
        <textarea
          rows={2}
          value={form.task_detail}
          onChange={(e) => setForm({ ...form, task_detail: e.target.value })}
          className="rounded-control border border-slate-300 p-2.5 text-sm"
        />
      </label>
      <label className="flex flex-col gap-1 font-bold text-slate-700">
        Estimasi Durasi (hari)
        <input
          type="number"
          min={1}
          inputMode="numeric"
          value={form.estimated_duration_days}
          onChange={(e) => setForm({ ...form, estimated_duration_days: Math.max(1, Number(e.target.value || 1)) })}
          className={inputCls}
        />
      </label>
      <RoomAreaPicker value={form.room_master_ids} onChange={(room_master_ids) => setForm({ ...form, room_master_ids })} />
      <SubTaskEditor value={form.subtasks} onChange={(subtasks) => setForm({ ...form, subtasks })} />
      <label className="flex items-start gap-2 rounded-control border border-slate-200 bg-white p-2.5 font-semibold text-slate-700">
        <input
          type="checkbox"
          checked={form.saveToMaster}
          onChange={(e) => setForm({ ...form, saveToMaster: e.target.checked })}
          className="mt-0.5 h-4 w-4"
        />
        <span>
          Simpan juga ke Master Task
          <span className="block text-[0.6875rem] font-medium text-slate-500">{masterHint}</span>
        </span>
      </label>
    </div>
  );
}

function ModalShell({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[calc(100dvh-1rem)] w-full max-w-xl flex-col overflow-hidden rounded-t-card bg-white shadow-2xl sm:rounded-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <h2 className="min-w-0 truncate text-base font-bold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="grid h-10 w-10 shrink-0 place-items-center rounded-control border border-slate-200">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 p-3">{footer}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Detail task proyek
// ---------------------------------------------------------------------------
export function ProjectTaskDetailModal({ checklistId, onClose }: { checklistId: string; onClose: () => void }) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [editing, setEditing] = useState<TaskFormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  if (!snapshot || !activeUser) return null;
  const task = snapshot.project_task_checklists.find((c) => c.checklist_id === checklistId);
  if (!task) return null;
  const inst = snapshot.project_progress_instances.find((i) => i.instance_id === task.instance_id);
  const proj = inst ? snapshot.projects.find((p) => p.project_id === inst.project_id) : undefined;
  const canEdit = isOwnerLike(activeUser.role);
  const phaseDone = inst?.status === 'SELESAI';
  const subtasks = task.subtasks || [];
  const prog = subtaskProgress(task);
  const taskBlockers = getTaskBlockers(snapshot, task);
  const taskRooms = getTaskRooms(snapshot, task);
  const taskStep = getProjectTaskStep(snapshot, task);
  const siblings = snapshot.project_task_checklists.filter((c) => c.instance_id === task.instance_id && c.checklist_id !== task.checklist_id);
  const masterExists = snapshot.task_masters.some((t) => t.task_master_id === task.task_master_id);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      if (ok) notify(ok, 'success');
      return true;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <ModalShell
        title={`Edit Task · ${task.task_name}`}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className="min-h-[42px] rounded-control border border-slate-300 px-4 text-sm font-bold">
              Batal
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const ok = await run(
                  () =>
                    updateProjectTask(
                      snapshot,
                      task.checklist_id,
                      {
                        task_name: editing.task_name,
                        task_detail: editing.task_detail,
                        estimated_duration_days: editing.estimated_duration_days,
                        subtasks: editing.subtasks,
                        room_master_ids: editing.room_master_ids,
                      },
                      editing.saveToMaster && masterExists
                    ),
                  'Task diperbarui.'
                );
                if (ok) setEditing(null);
              }}
              className="min-h-[42px] rounded-control bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-50"
            >
              Simpan Task
            </button>
          </>
        }
      >
        <TaskFormFields
          form={editing}
          setForm={setEditing}
          masterHint={
            masterExists
              ? 'Proyek berikutnya ikut memakai nama, sub-task & dependensi ini. Proyek lain yang sedang berjalan tidak berubah.'
              : 'Task ini tidak ada di Master Task (input manual), jadi hanya berlaku di proyek ini.'
          }
        />
      </ModalShell>
    );
  }

  return (
    <ModalShell
      title={task.task_name}
      onClose={onClose}
      footer={
        canEdit && !phaseDone ? (
          <>
            <button
              type="button"
              onClick={() =>
                setConfirmReq({
                  title: 'Hapus task ini?',
                  message: `Task "${task.task_name}" beserta sub-task-nya dihapus dari ${proj?.project_name || 'proyek'}. Master Task tidak berubah.`,
                  confirmLabel: 'Ya, Hapus Task',
                  tone: 'danger',
                  onConfirm: async () => {
                    const ok = await run(() => deleteProjectTask(snapshot, task.checklist_id), 'Task dihapus dari proyek.');
                    if (ok) onClose();
                  },
                })
              }
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-control border border-red-300 px-3 text-sm font-bold text-red-700"
            >
              <Trash2 className="h-4 w-4" /> Hapus
            </button>
            <button
              type="button"
              onClick={() =>
                setEditing({
                  task_master_id: task.task_master_id,
                  task_name: task.task_name,
                  task_detail: task.task_detail || '',
                  estimated_duration_days: task.estimated_duration_days,
                  subtasks: subtasks.map((s) => ({
                    subtask_id: s.subtask_id,
                    name: s.name,
                    is_parallel: s.is_parallel,
                    subtask_master_id: s.subtask_master_id,
                    room_master_ids: s.room_master_ids,
                  })),
                  room_master_ids: task.room_master_ids || [],
                  saveToMaster: masterExists,
                })
              }
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-control bg-primary px-4 text-sm font-bold text-primary-fg"
            >
              <Pencil className="h-4 w-4" /> Edit Task
            </button>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-amber-800">
            Fase {inst?.sequence_order}: {inst?.progress_name}
            {phaseFloorSuffix(snapshot, inst?.progress_master_id, inst?.project_id)}
          </span>
          <span className="inline-flex items-center gap-1 font-bold text-slate-600">
            <Clock className="h-3.5 w-3.5" /> {task.estimated_duration_days} Hari
          </span>
        </div>
        {task.task_detail && <p className="text-sm text-slate-700">{task.task_detail}</p>}
        {proj && (
          <p className="inline-flex items-start gap-1 text-slate-600">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {formatProjectWithOwner(proj)}
              {proj.address ? ` · ${proj.address}` : ''}
            </span>
          </p>
        )}
        {task.tools_used && <p className="font-semibold text-amber-800">Kebutuhan: {task.tools_used}</p>}
        {roomLabels(snapshot.room_masters, task.room_master_ids).length > 0 && (
          <p className="inline-flex items-start gap-1 font-semibold text-slate-700">
            <Home className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>Ruang/Area: {roomLabels(snapshot.room_masters, task.room_master_ids).join(', ')}</span>
          </p>
        )}
        {taskBlockers.length > 0 && (
          <p className="inline-flex items-center gap-1.5 rounded-control bg-amber-50 p-2 font-semibold text-amber-800">
            <Lock className="h-3.5 w-3.5 shrink-0" /> Menunggu: {taskBlockers.map((b) => b.task_name).join(', ')}
          </p>
        )}
        {/* Update 4 Des 2026: dependensi diganti nomor langkah dari urutan Master Progres Kerja */}
        {taskStep !== null && (
          <p className="inline-flex items-center gap-1.5 text-slate-500">
            <GitBranch className="h-3.5 w-3.5" /> Langkah {taskStep}
            {siblings.filter((s) => s.checklist_id !== task.checklist_id && getProjectTaskStep(snapshot, s) === taskStep).length > 0
              ? ` · bareng ${siblings
                  .filter((s) => s.checklist_id !== task.checklist_id && getProjectTaskStep(snapshot, s) === taskStep)
                  .map((s) => s.task_name)
                  .join(', ')}`
              : ''}
          </p>
        )}

        {/* Update 5 Des 2026: pengawasan per ruangan (Ulangi per Ruangan) */}
        {taskRooms.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="flex items-center justify-between font-bold text-slate-800">
              <span>Per Ruangan</span>
              <span className="text-slate-500">
                {taskRooms.filter((r) => isRoomDone(task, r.project_room_id)).length}/{taskRooms.length} selesai
              </span>
            </h3>
            <ul className="flex flex-col gap-1.5">
              {taskRooms.map((r) => {
                const done = isRoomDone(task, r.project_room_id);
                const locked = !done && taskBlockers.length > 0;
                return (
                  <li key={r.project_room_id}>
                    <button
                      type="button"
                      disabled={!canEdit || phaseDone || busy || locked}
                      onClick={() => {
                        const label = roomDisplayName(snapshot, r);
                        if (done) {
                          setConfirmReq({
                            title: 'Batalkan centang ruangan?',
                            message: `${task.task_name} di "${label}" akan ditandai belum selesai.`,
                            confirmLabel: 'Ya, Batalkan Centang',
                            tone: 'danger',
                            onConfirm: () => void run(() => toggleProjectTaskRoom(snapshot, task.checklist_id, r.project_room_id, false)),
                          });
                          return;
                        }
                        void run(async () => {
                          const res = await toggleProjectTaskRoom(snapshot, task.checklist_id, r.project_room_id, true);
                          notify(
                            res.taskDone ? `Semua ruangan selesai — task "${task.task_name}" selesai.` : `${label} selesai.`,
                            'success'
                          );
                        });
                      }}
                      className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-control border px-3 py-2 text-left ${
                        done ? 'border-emerald-200 bg-emerald-50/60' : locked ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'
                      } disabled:cursor-default`}
                    >
                      {done ? (
                        <CheckSquare className="h-5 w-5 shrink-0 text-emerald-600" />
                      ) : locked ? (
                        <Lock className="h-[18px] w-[18px] shrink-0 text-slate-400" />
                      ) : (
                        <Square className="h-5 w-5 shrink-0 text-slate-400" />
                      )}
                      <span className={`min-w-0 flex-1 text-sm font-semibold ${done ? 'text-emerald-900 line-through' : 'text-slate-900'}`}>
                        {roomDisplayName(snapshot, r)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {subtasks.length > 0 ? (
          <section className="flex flex-col gap-1.5">
            <h3 className="flex items-center justify-between font-bold text-slate-800">
              <span>Sub-Task</span>
              <span className="text-slate-500">
                {prog.done}/{prog.total} selesai
              </span>
            </h3>
            <ul className="flex flex-col gap-1.5">
              {subtasks.map((st, i) => {
                const blockers = st.is_done ? [] : getSubtaskBlockers(subtasks, i);
                const locked = !st.is_done && (blockers.length > 0 || taskBlockers.length > 0);
                const disabled = !canEdit || phaseDone || busy || locked;
                return (
                  <li key={st.subtask_id}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        if (st.is_done) {
                          setConfirmReq({
                            title: 'Batalkan centang sub-task?',
                            message: `Sub-task "${st.name}" akan ditandai belum selesai.`,
                            confirmLabel: 'Ya, Batalkan Centang',
                            tone: 'danger',
                            onConfirm: () => void run(() => toggleProjectSubTask(snapshot, task.checklist_id, st.subtask_id, false)),
                          });
                          return;
                        }
                        void run(async () => {
                          const res = await toggleProjectSubTask(snapshot, task.checklist_id, st.subtask_id, true);
                          if (res.taskDone) notify(`Semua sub-task selesai — task "${task.task_name}" selesai.`, 'success');
                        });
                      }}
                      className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-control border px-3 py-2 text-left ${
                        st.is_done
                          ? 'border-emerald-200 bg-emerald-50/60'
                          : locked
                          ? 'border-slate-200 bg-slate-50'
                          : 'border-slate-200 bg-white'
                      } disabled:cursor-default`}
                    >
                      {st.is_done ? (
                        <CheckSquare className="h-5 w-5 shrink-0 text-emerald-600" />
                      ) : locked ? (
                        <Lock className="h-[18px] w-[18px] shrink-0 text-slate-400" />
                      ) : (
                        <Square className="h-5 w-5 shrink-0 text-slate-400" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm font-semibold ${st.is_done ? 'text-emerald-900 line-through' : locked ? 'text-slate-500' : 'text-slate-900'}`}>
                          {i + 1}. {st.name}
                          {st.is_parallel && i > 0 && (
                            <span className="ml-1.5 rounded-full bg-blue-50 px-1.5 py-0.5 text-[0.625rem] font-semibold text-blue-700">paralel</span>
                          )}
                        </span>
                        {roomLabels(snapshot.room_masters, st.room_master_ids).length > 0 && (
                          <span className="block text-[0.6875rem] text-slate-500">
                            Ruang/Area: {roomLabels(snapshot.room_masters, st.room_master_ids).join(', ')}
                          </span>
                        )}
                        {locked && blockers.length > 0 && (
                          <span className="block text-[0.6875rem] text-slate-500">Menunggu: {blockers.map((b) => b.name).join(', ')}</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : taskRooms.length > 0 ? null : (
          <div className="flex flex-col gap-2 rounded-control border border-dashed border-slate-300 p-3 text-slate-500">
            <span>Task ini belum punya sub-task.{canEdit && !phaseDone ? ' Tambahkan lewat Edit Task.' : ''}</span>
            {canEdit && !phaseDone && (
              <button
                type="button"
                disabled={busy || (!task.is_done && taskBlockers.length > 0)}
                onClick={() => void run(() => toggleProjectTaskChecklist(snapshot, task.checklist_id, !task.is_done))}
                className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-control border px-3 text-sm font-bold disabled:opacity-50 ${
                  task.is_done ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                {task.is_done ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                {task.is_done ? 'Selesai (ketuk untuk batal)' : 'Tandai Task Selesai'}
              </button>
            )}
          </div>
        )}
      </div>
      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Tambah task ke fase berjalan
// ---------------------------------------------------------------------------
export function AddProjectTaskModal({ instance, onClose }: { instance: ProjectProgressInstance; onClose: () => void }) {
  const { snapshot, reload, notify } = useAppData();
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<TaskFormState>({
    task_master_id: null,
    task_name: '',
    task_detail: '',
    estimated_duration_days: 1,
    subtasks: [],
    room_master_ids: [],
    saveToMaster: true,
  });
  const existingIds = useMemo(
    () => new Set((snapshot?.project_task_checklists || []).filter((c) => c.instance_id === instance.instance_id).map((c) => c.task_master_id)),
    [snapshot, instance.instance_id]
  );
  if (!snapshot) return null;
  const proj = snapshot.projects.find((p) => p.project_id === instance.project_id);
  const q = normalizeText(query);
  const matches = focus
    ? snapshot.task_masters
        .filter((t) => !t.merged_into_task_id && !existingIds.has(t.task_master_id) && (!q || normalizeText(t.task_name).includes(q)))
        .slice(0, 8)
    : [];

  return (
    <ModalShell
      title={`Tambah Task · Fase ${instance.sequence_order}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="min-h-[42px] rounded-control border border-slate-300 px-4 text-sm font-bold">
            Batal
          </button>
          <button
            type="button"
            disabled={busy || form.task_name.trim().length < 2}
            onClick={async () => {
              setBusy(true);
              try {
                await addProjectTask(
                  snapshot,
                  instance.instance_id,
                  {
                    task_master_id: form.task_master_id,
                    task_name: form.task_name,
                    task_detail: form.task_detail,
                    estimated_duration_days: form.estimated_duration_days,
                    subtasks: form.subtasks,
                    room_master_ids: form.room_master_ids,
                  },
                  form.saveToMaster
                );
                await reload();
                notify(
                  `Task "${form.task_name.trim()}" ditambahkan ke ${proj?.project_name || 'proyek'}. Due date fase +${form.estimated_duration_days} hari.`,
                  'success'
                );
                onClose();
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal menambah task', 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="min-h-[42px] rounded-control bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-50"
          >
            Tambah Task
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-xs">
        <p className="text-slate-600">
          {proj ? formatProjectWithOwner(proj) : ''} · Fase {instance.sequence_order}: {instance.progress_name}. Pilih dari Master Task atau
          ketik nama baru. Due date fase bertambah sesuai durasi task.
        </p>
        <div className="relative flex flex-col gap-1 font-bold text-slate-700">
          <span>Ambil dari Master Task (opsional)</span>
          <SearchInput
            value={query}
            onValueChange={(v) => {
              setQuery(v);
              setFocus(true);
            }}
            onFocus={() => setFocus(true)}
            onBlur={() => setTimeout(() => setFocus(false), 150)}
            placeholder="Cari Master Task..."
            className={inputCls}
          />
          {matches.length > 0 && (
            <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-control border border-slate-200 bg-white shadow-lg">
              {matches.map((t) => (
                <li key={t.task_master_id}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setForm({
                        task_master_id: t.task_master_id,
                        task_name: t.task_name,
                        task_detail: t.task_detail || '',
                        estimated_duration_days: t.estimated_duration_days,
                        subtasks: (t.subtasks || []).map((s) => ({
                          name: s.name,
                          is_parallel: s.is_parallel,
                          subtask_master_id: s.subtask_master_id,
                          room_master_ids: s.room_master_ids,
                        })),
                        room_master_ids: t.room_master_ids || [],
                        saveToMaster: true,
                      });
                      setQuery('');
                      setFocus(false);
                    }}
                    className="flex min-h-[40px] w-full items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-slate-50"
                  >
                    <span className="font-bold text-slate-900">{t.task_name}</span>
                    <span className="shrink-0 text-[0.625rem] font-semibold text-slate-500">
                      {t.estimated_duration_days} hari{t.subtasks?.length ? ` · ${t.subtasks.length} sub-task` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {form.task_master_id && (
            <span className="text-[0.6875rem] font-semibold text-emerald-700">
              Dari Master Task.{' '}
              <button type="button" className="underline" onClick={() => setForm({ ...form, task_master_id: null })}>
                Jadikan task baru
              </button>
            </span>
          )}
        </div>
        <TaskFormFields
          form={form}
          setForm={setForm}
          masterHint={
            form.task_master_id
              ? 'Task ini dimasukkan ke fase yang sama di Master Progres Kerja, jadi proyek berikutnya ikut punya task ini.'
              : 'Task baru masuk Master Task & fase ini di Master Progres Kerja, jadi proyek berikutnya ikut punya task ini.'
          }
        />
      </div>
    </ModalShell>
  );
}

/** Label kecil progres sub-task / kunci untuk daftar task. */
export function TaskStatusHint({ task }: { task: ProjectTaskChecklist }) {
  const { snapshot } = useAppData();
  if (!snapshot) return null;
  const prog = subtaskProgress(task);
  const blockers = task.is_done ? [] : getTaskBlockers(snapshot, task);
  if (prog.total === 0 && blockers.length === 0) return null;
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-[0.6875rem] font-semibold">
      {prog.total > 0 && <span className="text-slate-600">{prog.done}/{prog.total} sub-task</span>}
      {blockers.length > 0 && (
        <span className="inline-flex items-center gap-1 text-amber-700">
          <Lock className="h-3 w-3" /> Menunggu: {blockers.map((b) => b.task_name).join(', ')}
        </span>
      )}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Update 3 Des 2026 21:00: tab Master Sub-task = katalog global (reusable, nama unik)
// Tampilan disamakan dengan tab Master Progres Kerja & Master Task (search + sort, kartu grid).
// ---------------------------------------------------------------------------
type SubSort = 'NAME_ASC' | 'NAME_DESC' | 'NEWEST' | 'OLDEST' | 'MOST_USED';
const SUB_SORTS: ReadonlyArray<readonly [SubSort, string]> = [
  ['NAME_ASC', 'Nama A-Z'],
  ['NAME_DESC', 'Nama Z-A'],
  ['NEWEST', 'Terbaru'],
  ['OLDEST', 'Terlama'],
  ['MOST_USED', 'Paling banyak dipakai'],
];

interface SubtaskForm {
  subtask_master_id?: string;
  subtask_name: string;
  subtask_detail: string;
  task_master_ids: string[];
}

function SubtaskMasterModal({ form, setForm, onClose }: { form: SubtaskForm; setForm: (f: SubtaskForm) => void; onClose: () => void }) {
  const { snapshot, reload, notify } = useAppData();
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;
  const tasks = snapshot.task_masters.filter((t) => !t.merged_into_task_id);
  const selected = form.task_master_ids
    .map((id) => tasks.find((t) => t.task_master_id === id))
    .filter((t): t is (typeof tasks)[number] => Boolean(t));
  const available = tasks.filter((t) => !form.task_master_ids.includes(t.task_master_id)).map((t) => ({ id: t.task_master_id, label: t.task_name }));
  const dup = (snapshot.subtask_masters || []).find(
    (m) => normalizeText(m.subtask_name) === normalizeText(form.subtask_name) && m.subtask_master_id !== form.subtask_master_id
  );
  return (
    <ModalShell
      title={form.subtask_master_id ? 'Edit Master Sub-task' : 'Tambah Master Sub-task'}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="min-h-[42px] rounded-control border border-slate-300 px-4 text-sm font-bold">
            Batal
          </button>
          <button
            type="button"
            disabled={busy || form.subtask_name.trim().length < 2 || Boolean(dup)}
            onClick={async () => {
              setBusy(true);
              try {
                await saveSubtaskMaster(snapshot, form);
                await reload();
                notify(`Master Sub-task "${form.subtask_name.trim()}" disimpan (dipakai di ${form.task_master_ids.length} task).`, 'success');
                onClose();
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal simpan sub-task', 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="min-h-[42px] rounded-control bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-50"
          >
            Simpan Sub-task
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-xs">
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Nama Sub-task *
          <input
            type="text"
            value={form.subtask_name}
            onChange={(e) => setForm({ ...form, subtask_name: e.target.value })}
            placeholder="mis. Potong besi"
            className={inputCls}
          />
          {dup && <span className="font-semibold text-red-700">Nama ini sudah ada: &quot;{dup.subtask_name}&quot;. Sub-task tidak boleh dobel.</span>}
        </label>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Detail (opsional)
          <textarea
            rows={2}
            value={form.subtask_detail}
            onChange={(e) => setForm({ ...form, subtask_detail: e.target.value })}
            className="rounded-control border border-slate-300 p-2.5 text-sm"
          />
        </label>
        <div className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-slate-50 p-3">
          <span className="font-bold text-slate-700">Dipakai di Master Task</span>
          <span className="text-[0.6875rem] text-slate-500">
            Satu sub-task bisa dipakai di banyak task. Sub-task baru ditaruh paling bawah; urutan & paralel diatur di Edit Master Task.
          </span>
          <SelectedChips
            items={selected.map((t) => ({ id: t.task_master_id, label: t.task_name }))}
            onRemove={(id) => setForm({ ...form, task_master_ids: form.task_master_ids.filter((x) => x !== id) })}
          />
          <SearchPickList
            options={available}
            suggestions={available.slice(0, 5)}
            onPick={(o) => setForm({ ...form, task_master_ids: [...form.task_master_ids, o.id] })}
            placeholder="Cari Master Task..."
          />
        </div>
      </div>
    </ModalShell>
  );
}

export function MasterSubTaskPanel() {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SubSort>('NAME_ASC');
  const [form, setForm] = useState<SubtaskForm | null>(null);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const canEdit = isOwnerLike(activeUser?.role);
  // Sub-task lama (tersimpan di Master Task) otomatis masuk katalog saat tab dibuka (idempoten, ID deterministik)
  useEffect(() => {
    if (!canEdit) return;
    void ensureSubtaskCatalog().then((n) => (n > 0 ? reload() : undefined));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit]);
  if (!snapshot) return null;
  const catalog = snapshot.subtask_masters || [];
  const rows = catalog
    .map((m) => ({ m, users: tasksUsingSubtaskMaster(snapshot, m) }))
    .filter(({ m, users }) => matchesQuery(query, m.subtask_name, m.subtask_detail, ...users.map((u) => u.task_name)))
    .sort((a, b) => {
      switch (sort) {
        case 'NAME_DESC':
          return b.m.subtask_name.localeCompare(a.m.subtask_name);
        case 'NEWEST':
          return (b.m.created_at || '').localeCompare(a.m.created_at || '');
        case 'OLDEST':
          return (a.m.created_at || '').localeCompare(b.m.created_at || '');
        case 'MOST_USED':
          return b.users.length - a.users.length || a.m.subtask_name.localeCompare(b.m.subtask_name);
        default:
          return a.m.subtask_name.localeCompare(b.m.subtask_name);
      }
    });

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar query={query} onQuery={setQuery} sort={sort} onSort={setSort} sortOptions={SUB_SORTS} placeholder="Cari sub-task atau task...">
        {canEdit && (
          <button
            type="button"
            onClick={() => setForm({ subtask_name: '', subtask_detail: '', task_master_ids: [] })}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-control bg-primary px-3 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
          >
            <Plus className="h-4 w-4" /> Sub-task
          </button>
        )}
      </ListToolbar>
      {rows.length === 0 ? (
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
          {catalog.length === 0 ? 'Belum ada Master Sub-task.' : 'Tidak ada sub-task yang cocok.'}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map(({ m, users }) => (
            <article key={m.subtask_master_id} className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                    <GitBranch className="h-3.5 w-3.5" /> Dipakai di {users.length} task
                  </span>
                  <h2 className="mt-1.5 break-words text-base font-bold text-slate-900">{m.subtask_name}</h2>
                  {m.subtask_detail && <p className="mt-1 break-words text-sm text-slate-600">{m.subtask_detail}</p>}
                </div>
                {canEdit && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      aria-label={`Edit ${m.subtask_name}`}
                      onClick={() =>
                        setForm({
                          subtask_master_id: m.subtask_master_id,
                          subtask_name: m.subtask_name,
                          subtask_detail: m.subtask_detail || '',
                          task_master_ids: users.map((u) => u.task_master_id),
                        })
                      }
                      className="rounded-lg border p-2 text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus ${m.subtask_name}`}
                      onClick={() =>
                        setConfirmReq({
                          title: 'Hapus Master Sub-task?',
                          message: `"${m.subtask_name}" dihapus dari katalog dan dilepas dari ${users.length} Master Task. Task proyek yang sudah berjalan tidak berubah.`,
                          confirmLabel: 'Ya, Hapus',
                          tone: 'danger',
                          onConfirm: async () => {
                            try {
                              await deleteSubtaskMaster(snapshot, m.subtask_master_id);
                              await reload();
                              notify('Master Sub-task dihapus.', 'success');
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
                            }
                          },
                        })
                      }
                      className="rounded-lg bg-red-50 p-2 text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[0.6875rem] font-bold uppercase text-slate-400">Dipakai di Task:</span>
                {users.length === 0 ? (
                  <span className="text-xs text-slate-400">- Belum dipakai -</span>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {users.map((u) => (
                      <span key={u.task_master_id} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        {u.task_name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {form && <SubtaskMasterModal form={form} setForm={setForm} onClose={() => setForm(null)} />}
      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </div>
  );
}
