'use client';

import { isOwnerLike } from '@/lib/roles';
import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, CheckSquare, Square, Clock } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ConfirmDialog, type ConfirmRequest } from '@/components/ConfirmDialog';
import { formatProjectStatusLabel, toggleProjectTaskChecklist } from '@/lib/inventoryEngine';

type StatusFilter = 'Semua' | 'Belum Selesai' | 'Berjalan' | 'Selesai';

function GlobalTasksContent() {
  const searchParams = useSearchParams();
  const { snapshot, activeUser, reload, notify } = useAppData();

  const [projectFilter, setProjectFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('Semua');
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);

  useEffect(() => {
    const p = searchParams.get('project');
    const st = searchParams.get('status');
    if (p) setProjectFilter(p);
    if (st === 'Belum Selesai' || st === 'Berjalan' || st === 'Selesai' || st === 'Semua') {
      setStatusFilter(st);
    }
  }, [searchParams]);

  if (!snapshot || !activeUser) return null;

  const isOwner = isOwnerLike(activeUser.role);

  const allTaskRows = snapshot.project_task_checklists.map((task) => {
    const inst = snapshot.project_progress_instances.find((i) => i.instance_id === task.instance_id);
    const proj = inst ? snapshot.projects.find((p) => p.project_id === inst.project_id) : undefined;
    return { task, inst, proj };
  });

  const filtered = allTaskRows.filter(({ task, inst, proj }) => {
    if (projectFilter !== 'ALL' && proj?.project_id !== projectFilter) return false;
    if (statusFilter === 'Belum Selesai' && task.is_done) return false;
    if (statusFilter === 'Selesai' && !task.is_done) return false;
    if (statusFilter === 'Berjalan' && (task.is_done || inst?.status === 'SELESAI')) return false;
    return true;
  });

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/proyek"
        className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" /> Kembali ke Daftar Proyek
      </Link>

      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Semua Task Proyek</h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          Daftar global seluruh task dari semua proyek dengan filter proyek dan status penyelesaian.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-card border border-slate-200 bg-white p-3.5 shadow-sm">
        <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
          Proyek:
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="min-h-[40px] rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900"
          >
            <option value="ALL">Semua Proyek</option>
            {snapshot.projects.map((p) => (
              <option key={p.project_id} value={p.project_id}>
                {p.project_name} ({formatProjectStatusLabel(p.status)})
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap gap-1.5">
          {(['Semua', 'Belum Selesai', 'Berjalan', 'Selesai'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[38px] rounded-full border px-3.5 text-xs font-bold ${
                statusFilter === st
                  ? 'border-slate-900 bg-brand text-white'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Task List */}
      <div className="flex flex-col gap-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-card border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Tidak ada task yang sesuai filter.
          </div>
        ) : (
          filtered.map(({ task, inst, proj }) => (
            <div
              key={task.checklist_id}
              className={`flex items-start gap-3 rounded-card border bg-white p-4 shadow-sm ${
                task.is_done ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-200'
              }`}
            >
              <button
                type="button"
                disabled={!isOwner || inst?.status === 'SELESAI'}
                aria-label={`Checklist ${task.task_name}`}
                onClick={async () => {
                  const run = async (done: boolean) => {
                    try {
                      await toggleProjectTaskChecklist(snapshot, task.checklist_id, done);
                      await reload();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Gagal update task', 'error');
                    }
                  };
                  if (task.is_done) {
                    setConfirmReq({
                      title: 'Batalkan centang task?',
                      message: `Task "${task.task_name}" akan ditandai belum selesai.`,
                      confirmLabel: 'Ya, Batalkan Centang',
                      tone: 'danger',
                      onConfirm: () => run(false),
                    });
                    return;
                  }
                  await run(true);
                }}
                className="mt-0.5 shrink-0 disabled:cursor-default"
              >
                {task.is_done ? (
                  <CheckSquare className="h-5 w-5 text-emerald-600" />
                ) : (
                  <Square className="h-5 w-5 text-slate-400" />
                )}
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {proj?.project_name || '-'}
                  </span>
                  <span className="text-[0.6875rem] font-semibold text-amber-800">
                    Fase {inst?.sequence_order}: {inst?.progress_name}
                  </span>
                  <span className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-slate-500">
                    <Clock className="h-3.5 w-3.5" /> {task.estimated_duration_days} Hari
                  </span>
                </div>
                <h2
                  className={`mt-1 text-sm font-bold ${
                    task.is_done ? 'text-emerald-900 line-through' : 'text-slate-900'
                  }`}
                >
                  {task.task_name}
                </h2>
                {task.task_detail && <p className="mt-0.5 text-xs text-slate-600">{task.task_detail}</p>}
                {task.tools_used && (
                  <p className="mt-1 text-xs font-semibold text-amber-800">Kebutuhan: {task.tools_used}</p>
                )}
              </div>
            </div>
          ))
        )}
      </div>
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
