'use client';

import { roomCheckProgress } from '@/lib/roomRepeat';
import { phaseFloorSuffix } from '@/lib/phaseFloor';
import { isOwnerLike } from '@/lib/roles';
import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, CheckSquare, Clock, Eraser, Lock, MapPin, Plus, Square } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ConfirmDialog, type ConfirmRequest } from '@/components/ConfirmDialog';
import { AddProjectTaskModal, ProjectTaskDetailModal } from '@/components/TaskTools';
import { formatProjectStatusLabel, formatProjectWithOwner, getCurrentProjectInstance, getProjectTaskStep, getTaskBlockers } from '@/lib/inventoryEngine';
import { clearProjectTasks, getSubtaskBlockers } from '@/lib/taskEngine';

type StatusFilter = 'Semua' | 'Belum Selesai' | 'Berjalan' | 'Selesai';

function GlobalTasksContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { snapshot, activeUser, reload, notify } = useAppData();

  const [projectFilter, setProjectFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('Semua');
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  // Update 3 Des 2026: card task dibuka (tanpa tombol tambahan) → detail task + sub-task
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    const p = searchParams.get('project');
    const st = searchParams.get('status');
    const t = searchParams.get('task');
    if (p) setProjectFilter(p);
    if (st === 'Belum Selesai' || st === 'Berjalan' || st === 'Selesai' || st === 'Semua') {
      setStatusFilter(st);
    }
    if (t) setOpenTask(t);
  }, [searchParams]);

  if (!snapshot || !activeUser) return null;

  const isOwner = isOwnerLike(activeUser.role);

  const allTaskRows = snapshot.project_task_checklists.map((task) => {
    const inst = snapshot.project_progress_instances.find((i) => i.instance_id === task.instance_id);
    const proj = inst ? snapshot.projects.find((p) => p.project_id === inst.project_id) : undefined;
    return { task, inst, proj };
  });

  const filtered = allTaskRows
    .filter(({ task, inst, proj }) => {
      if (projectFilter !== 'ALL' && proj?.project_id !== projectFilter) return false;
      if (statusFilter === 'Belum Selesai' && task.is_done) return false;
      if (statusFilter === 'Selesai' && !task.is_done) return false;
      if (statusFilter === 'Berjalan' && (task.is_done || inst?.status === 'SELESAI')) return false;
      return true;
    })
    .sort(
      (a, b) =>
        (a.proj?.project_name || '').localeCompare(b.proj?.project_name || '') ||
        (a.inst?.sequence_order || 0) - (b.inst?.sequence_order || 0) ||
        // Update 4 Des 2026: dalam satu fase, urut sesuai langkah Master Progres Kerja
        (getProjectTaskStep(snapshot, a.task) ?? 9999) - (getProjectTaskStep(snapshot, b.task) ?? 9999)
    );

  const selectedProject = projectFilter !== 'ALL' ? snapshot.projects.find((p) => p.project_id === projectFilter) : undefined;
  const activeInstance = selectedProject ? getCurrentProjectInstance(snapshot, selectedProject.project_id) : null;
  const projectTaskCount = selectedProject
    ? allTaskRows.filter((r) => r.proj?.project_id === selectedProject.project_id).length
    : 0;

  const closeDetail = () => {
    setOpenTask(null);
    if (searchParams.get('task')) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete('task');
      router.replace(`/proyek/tasks${params.toString() ? `?${params}` : ''}`);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/proyek"
        className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" /> Kembali ke Daftar Proyek
      </Link>

      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Semua Task Proyek</h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          Daftar task dari semua proyek. Ketuk card untuk melihat sub-task, mencentang, dan mengedit task.
        </p>
      </div>

      {/* Update 3 Des 2026: filter proyek + status dalam 1 baris horizontal (geser di HP) */}
      <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3 shadow-sm">
        <div className="no-scrollbar -mx-3 flex items-center gap-2 overflow-x-auto px-3">
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filter proyek"
            className="min-h-[40px] w-[11.5rem] shrink-0 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 sm:w-[16rem]"
          >
            <option value="ALL">Semua Proyek</option>
            {snapshot.projects.map((p) => (
              <option key={p.project_id} value={p.project_id}>
                {formatProjectWithOwner(p)} ({formatProjectStatusLabel(p.status)})
              </option>
            ))}
          </select>
          {(['Semua', 'Belum Selesai', 'Berjalan', 'Selesai'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full border px-3.5 text-xs font-bold ${
                statusFilter === st ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        {selectedProject && isOwner && (
          <div className="flex flex-wrap items-center gap-2">
            {activeInstance && (
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800"
              >
                <Plus className="h-4 w-4" /> Tambah Task ke Fase {activeInstance.sequence_order}
              </button>
            )}
            <button
              type="button"
              disabled={projectTaskCount === 0}
              onClick={() =>
                setConfirmReq({
                  title: 'Kosongkan semua task?',
                  message: `Semua ${projectTaskCount} task di ${selectedProject.project_name} (semua fase, termasuk yang sudah selesai) akan dihapus beserta sub-task-nya. Master Task tidak berubah. Tindakan ini tidak bisa dibatalkan.`,
                  confirmLabel: 'Ya, Kosongkan Task',
                  tone: 'danger',
                  onConfirm: async () => {
                    try {
                      const n = await clearProjectTasks(snapshot, selectedProject.project_id);
                      await reload();
                      notify(`${n} task di ${selectedProject.project_name} dihapus.`, 'success');
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Gagal mengosongkan task', 'error');
                    }
                  },
                })
              }
              className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-control border border-slate-300 bg-transparent px-3 text-xs font-bold text-slate-500 hover:bg-slate-50 disabled:opacity-40"
            >
              <Eraser className="h-4 w-4" /> Kosongkan Task
            </button>
          </div>
        )}
      </div>

      {/* Task List — card: [Fase | Estimasi] · Nama · Deskripsi · Sub-task · Lokasi proyek */}
      <div className="flex flex-col gap-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-card border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Tidak ada task yang sesuai filter.
          </div>
        ) : (
          filtered.map(({ task, inst, proj }) => {
            const subtasks = task.subtasks || [];
            const done = subtasks.filter((x) => x.is_done).length;
            const blockers = task.is_done ? [] : getTaskBlockers(snapshot, task);
            return (
              <button
                key={task.checklist_id}
                type="button"
                onClick={() => setOpenTask(task.checklist_id)}
                className={`flex w-full flex-col gap-1.5 rounded-card border p-4 text-left shadow-sm transition hover:border-slate-400 ${
                  task.is_done ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-[0.6875rem] font-semibold text-amber-800">
                    Fase {inst?.sequence_order}: {inst?.progress_name}
                    {phaseFloorSuffix(snapshot, inst?.progress_master_id, inst?.project_id)}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-slate-500">
                    <Clock className="h-3.5 w-3.5" /> {task.estimated_duration_days} Hari
                  </span>
                </div>
                <h2
                  className={`flex items-start gap-1.5 text-sm font-bold ${
                    task.is_done ? 'text-emerald-900 line-through' : 'text-slate-900'
                  }`}
                >
                  {task.is_done && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />}
                  {!task.is_done && blockers.length > 0 && <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />}
                  <span>{task.task_name}</span>
                </h2>
                {task.task_detail && <p className="text-xs text-slate-600">{task.task_detail}</p>}
                {blockers.length > 0 && (
                  <p className="text-[0.6875rem] font-semibold text-amber-700">Menunggu: {blockers.map((b) => b.task_name).join(', ')}</p>
                )}
                {(() => {
                  const rp = roomCheckProgress(snapshot, task);
                  return rp.total > 0 ? (
                    <span className="w-fit rounded-full bg-violet-50 px-2.5 py-0.5 text-[0.6875rem] font-medium text-violet-700">
                      Per ruangan: {rp.done}/{rp.total} selesai
                    </span>
                  ) : null;
                })()}
                {subtasks.length > 0 && (
                  <div className="flex flex-col gap-0.5 rounded-control bg-slate-50 p-2">
                    <span className="text-[0.6875rem] font-bold text-slate-600">
                      Sub-task {done}/{subtasks.length}
                    </span>
                    {subtasks.slice(0, 3).map((x, i) => {
                      const locked = !x.is_done && getSubtaskBlockers(subtasks, i).length > 0;
                      return (
                        <span key={x.subtask_id} className="flex items-center gap-1.5 text-xs text-slate-700">
                          {x.is_done ? (
                            <CheckSquare className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          ) : locked ? (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          ) : (
                            <Square className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          )}
                          <span className={x.is_done ? 'line-through opacity-70' : ''}>{x.name}</span>
                        </span>
                      );
                    })}
                    {subtasks.length > 3 && (
                      <span className="pl-5 text-[0.6875rem] font-semibold text-slate-500">+{subtasks.length - 3} lainnya</span>
                    )}
                  </div>
                )}
                {proj && (
                  <span className="inline-flex items-start gap-1 text-[0.6875rem] text-slate-500">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {formatProjectWithOwner(proj)}
                      {proj.address ? ` · ${proj.address}` : ''}
                    </span>
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
      {openTask && <ProjectTaskDetailModal checklistId={openTask} onClose={closeDetail} />}
      {addOpen && activeInstance && <AddProjectTaskModal instance={activeInstance} onClose={() => setAddOpen(false)} />}
      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </div>
  );
}

export default function ProyekTasksPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-card border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Memuat daftar task proyek...
        </div>
      }
    >
      <GlobalTasksContent />
    </Suspense>
  );
}
