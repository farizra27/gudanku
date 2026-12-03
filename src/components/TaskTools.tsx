'use client';

/**
 * Update 3 Des 2026 — Sub-Task, Dependensi & detail task proyek.
 *  - SubTaskEditor: daftar sub-task berurutan (cari nama dari Master Sub-Task, saklar "Bisa paralel", urutkan, hapus).
 *  - DependencyPicker: pilih task yang harus selesai dulu ("Harus setelah").
 *  - ProjectTaskDetailModal: buka task proyek → centang sub-task (dengan kunci), Edit Task (tambah/hapus sub-task), Hapus.
 *  - AddProjectTaskModal: tambah task ke fase yang sedang berjalan (dari Master Task atau nama baru).
 */
import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  GitBranch,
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
import { formatProjectWithOwner, getTaskBlockers, toggleProjectTaskChecklist } from '@/lib/inventoryEngine';
import {
  addProjectTask,
  deleteProjectTask,
  getSubtaskBlockers,
  getSubtaskNameSuggestions,
  subtaskProgress,
  toggleProjectSubTask,
  saveTaskMasterSubtasks,
  updateProjectTask,
  type SubTaskDraft,
} from '@/lib/taskEngine';
import { normalizeText } from '@/lib/categoryEngine';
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
  if (!snapshot) return null;
  const suggestions = focus ? getSubtaskNameSuggestions(snapshot, name, value.map((v) => v.name)) : [];
  const add = (n: string) => {
    const clean = n.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    if (value.some((v) => normalizeText(v.name) === normalizeText(clean))) return;
    onChange([...value, { name: clean, is_parallel: false }]);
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
// Dependensi task
// ---------------------------------------------------------------------------
export function DependencyPicker({
  options,
  value,
  onChange,
  hint,
}: {
  options: Array<{ id: string; name: string }>;
  value: string[];
  onChange: (v: string[]) => void;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <div className="font-bold text-slate-700">Harus setelah (dependensi)</div>
      <p className="text-[0.6875rem] text-slate-500">
        {hint || 'Task ini baru bisa dicentang setelah task terpilih selesai. Kosongkan bila bisa jalan paralel.'}
      </p>
      {options.length === 0 ? (
        <span className="text-[0.6875rem] text-slate-400">Belum ada task lain.</span>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {options.map((o) => {
            const on = value.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
                className={`min-h-[34px] rounded-full border px-3 text-[0.6875rem] font-bold ${
                  on ? 'border-primary bg-primary-soft text-slate-900' : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                {o.name}
              </button>
            );
          })}
        </div>
      )}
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
  depends_on_task_ids: string[];
  saveToMaster: boolean;
}

function TaskFormFields({
  form,
  setForm,
  depOptions,
  masterHint,
}: {
  form: TaskFormState;
  setForm: (f: TaskFormState) => void;
  depOptions: Array<{ id: string; name: string }>;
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
      <SubTaskEditor value={form.subtasks} onChange={(subtasks) => setForm({ ...form, subtasks })} />
      <DependencyPicker
        options={depOptions}
        value={form.depends_on_task_ids}
        onChange={(depends_on_task_ids) => setForm({ ...form, depends_on_task_ids })}
      />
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
  const siblings = snapshot.project_task_checklists.filter((c) => c.instance_id === task.instance_id && c.checklist_id !== task.checklist_id);
  const depOptions = siblings.map((c) => ({ id: c.task_master_id, name: c.task_name }));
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
                        depends_on_task_ids: editing.depends_on_task_ids,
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
          depOptions={depOptions}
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
                  subtasks: subtasks.map((s) => ({ subtask_id: s.subtask_id, name: s.name, is_parallel: s.is_parallel })),
                  depends_on_task_ids: task.depends_on_task_ids || [],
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
        {taskBlockers.length > 0 && (
          <p className="inline-flex items-center gap-1.5 rounded-control bg-amber-50 p-2 font-semibold text-amber-800">
            <Lock className="h-3.5 w-3.5 shrink-0" /> Menunggu: {taskBlockers.map((b) => b.task_name).join(', ')}
          </p>
        )}
        {(task.depends_on_task_ids || []).length > 0 && taskBlockers.length === 0 && (
          <p className="inline-flex items-center gap-1.5 text-slate-500">
            <GitBranch className="h-3.5 w-3.5" /> Setelah:{' '}
            {siblings
              .filter((s) => (task.depends_on_task_ids || []).includes(s.task_master_id))
              .map((s) => s.task_name)
              .join(', ') || '-'}
          </p>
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
        ) : (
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
    depends_on_task_ids: [],
    saveToMaster: true,
  });
  const existingIds = useMemo(
    () => new Set((snapshot?.project_task_checklists || []).filter((c) => c.instance_id === instance.instance_id).map((c) => c.task_master_id)),
    [snapshot, instance.instance_id]
  );
  if (!snapshot) return null;
  const proj = snapshot.projects.find((p) => p.project_id === instance.project_id);
  const siblings = snapshot.project_task_checklists.filter((c) => c.instance_id === instance.instance_id);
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
                    depends_on_task_ids: form.depends_on_task_ids,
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
                        subtasks: (t.subtasks || []).map((s) => ({ name: s.name, is_parallel: s.is_parallel })),
                        depends_on_task_ids: (t.depends_on_task_ids || []).filter((d) => existingIds.has(d)),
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
          depOptions={siblings.map((c) => ({ id: c.task_master_id, name: c.task_name }))}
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
// Update 3 Des 2026 18:30: tab Master Sub-task (Progres Kerja > Task > Sub-task)
// ---------------------------------------------------------------------------
const NO_PROGRESS = '__none__';

function MasterSubTaskRow({ taskId, canEdit }: { taskId: string; canEdit: boolean }) {
  const { snapshot, reload, notify } = useAppData();
  const task = snapshot?.task_masters.find((t) => t.task_master_id === taskId);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<SubTaskDraft[] | null>(null);
  const [busy, setBusy] = useState(false);
  if (!snapshot || !task) return null;
  const saved: SubTaskDraft[] = (task.subtasks || []).map((st) => ({ ...st }));
  const value = draft ?? saved;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved);

  return (
    <li className="rounded-card border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-[52px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left"
      >
        <span className="min-w-0">
          <span className="block text-sm font-bold text-slate-900">{task.task_name}</span>
          <span className="block text-xs text-slate-500">
            {saved.length > 0 ? `${saved.length} sub-task: ${saved.map((x) => x.name).join(', ')}` : 'Belum ada sub-task'}
          </span>
        </span>
        {open ? <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" /> : <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />}
      </button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-slate-100 p-3">
          {canEdit ? (
            <>
              <SubTaskEditor value={value} onChange={setDraft} />
              <div className="flex justify-end gap-2">
                {dirty && (
                  <button
                    type="button"
                    onClick={() => setDraft(null)}
                    className="min-h-[40px] rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="button"
                  disabled={!dirty || busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const n = await saveTaskMasterSubtasks(snapshot, task.task_master_id, value);
                      await reload();
                      setDraft(null);
                      notify(`Sub-task "${task.task_name}" disimpan (${n} sub-task).`, 'success');
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Gagal simpan sub-task', 'error');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="min-h-[40px] rounded-control bg-primary px-4 text-xs font-bold text-primary-fg disabled:opacity-40"
                >
                  {busy ? 'Menyimpan...' : 'Simpan Sub-task'}
                </button>
              </div>
            </>
          ) : saved.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada sub-task.</p>
          ) : (
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-slate-800">
              {saved.map((st, i) => (
                <li key={st.subtask_id || i}>
                  {st.name}
                  {i > 0 && st.is_parallel && <span className="text-xs text-slate-500"> · paralel</span>}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </li>
  );
}

export function MasterSubTaskPanel() {
  const { snapshot, activeUser } = useAppData();
  const phases = useMemo(
    () => [...(snapshot?.work_progress_masters || [])].sort((a, b) => a.sequence_order - b.sequence_order),
    [snapshot?.work_progress_masters]
  );
  const [progressId, setProgressId] = useState<string>('');
  if (!snapshot) return null;
  const canEdit = isOwnerLike(activeUser?.role);
  const selected = progressId || phases[0]?.progress_master_id || NO_PROGRESS;
  const mapped = new Set(snapshot.progress_task_mappings.map((m) => m.task_master_id));
  const taskIds =
    selected === NO_PROGRESS
      ? snapshot.task_masters.filter((t) => !mapped.has(t.task_master_id)).map((t) => t.task_master_id)
      : snapshot.progress_task_mappings
          .filter((m) => m.progress_master_id === selected)
          .sort((a, b) => a.task_order - b.task_order)
          .map((m) => m.task_master_id)
          .filter((id, i, arr) => arr.indexOf(id) === i && snapshot.task_masters.some((t) => t.task_master_id === id));
  const unmappedCount = snapshot.task_masters.filter((t) => !mapped.has(t.task_master_id)).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5 rounded-card border border-slate-200 bg-white p-3 shadow-sm">
        <label htmlFor="msub-progress" className="text-xs font-bold text-slate-700">
          1. Pilih Progres Kerja
        </label>
        <select
          id="msub-progress"
          value={selected}
          onChange={(e) => setProgressId(e.target.value)}
          className="min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-3 text-sm font-medium"
        >
          {phases.map((p) => (
            <option key={p.progress_master_id} value={p.progress_master_id}>
              {p.sequence_order}. {p.progress_name}
            </option>
          ))}
          {unmappedCount > 0 && <option value={NO_PROGRESS}>Task belum masuk Progres Kerja ({unmappedCount})</option>}
        </select>
        <p className="text-xs text-slate-500">
          2. Buka Task, lalu 3. tambah / urutkan / hapus Sub-task. Perubahan berlaku untuk proyek yang fasenya dibuat setelah ini.
        </p>
      </div>
      {taskIds.length === 0 ? (
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
          Belum ada task di progres kerja ini.
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {taskIds.map((id) => (
            <MasterSubTaskRow key={`${selected}-${id}`} taskId={id} canEdit={canEdit} />
          ))}
        </ul>
      )}
    </div>
  );
}
