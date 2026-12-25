'use client';

import { roomCheckProgress } from '@/lib/roomRepeat';
import { phaseFloorSuffix } from '@/lib/phaseFloor';
import { TaskStatusHint } from '@/components/TaskTools';

import { isOwnerLike } from '@/lib/roles';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { SourcePickerDialog, buildAutofillUrl } from '@/components/SourcePickerDialog';
import {
  ArrowLeft,
  MapPin,
  ExternalLink,
  CheckSquare,
  Square,
  CheckCircle2,
  AlertTriangle,
  Wrench,
  Package,
  Search,
  Calendar,
  Edit3,
  RotateCcw,
  Plus,
  ListChecks,
  ArrowUpDown,
} from 'lucide-react';
import { CrosscheckPanel } from '@/components/CrosscheckPanel';
import { useAppData } from '@/context/AppDataContext';
import { DEFAULT_PROJECT_BANNER } from '@/lib/seedData';
import { ConfirmDialog, type ConfirmRequest } from '@/components/ConfirmDialog';
import { EditProjectModal, ExtraUnitRequestModal } from '@/components/ProjectDetailModals';
import {
  canCompleteProject,
  canConfirmProgressPhase,
  completeProject,
  computeIdleReturnSuggestions,
  computeProjectRequirementStatuses,
  sortProjectTasksByStep,
  confirmProjectProgressPhase,
  formatPcsBreakdown,
  formatProjectStatusLabel,
  formatShortDate,
  formatUrgencyLabel,
  getActiveExtraUnitRequests,
  getCurrentProjectInstance,
  getEffectiveToday,
  getProjectMapsUrl,
  getProjectMaterialBalance,
  revertProjectProgress,
  toggleProjectTaskChecklist,
  updateProjectEstimatedEnd,
} from '@/lib/inventoryEngine';
import { getRequirementSuggestions, type QtySuggestion } from '@/lib/qtySuggestion';
import { SearchInput } from '@/components/ui/search-input';
import { ProjectRoomsPanel } from '@/components/RoomTools';

export default function DetailProyekPage() {
  const params = useParams<{ id: string }>();
  const projectId = params?.id || '';
  const { snapshot, activeUser, reload, notify } = useAppData();

  const [invSearch, setInvSearch] = useState('');
  const [invFilter, setInvFilter] = useState<'Semua' | 'Aset' | 'Material'>('Semua');
  // Notulen 8: sort inventaris di lokasi proyek
  const [invSort, setInvSort] = useState<'name_asc' | 'name_desc' | 'code' | 'kind'>('name_asc');
  const [estInput, setEstInput] = useState<string | null>(null);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [extraOpen, setExtraOpen] = useState(false);
  const [midTab, setMidTab] = useState<'kebutuhan' | 'task' | 'ruangan' | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const router = useRouter();

  const project = useMemo(
    () => snapshot?.projects.find((p) => p.project_id === projectId) || null,
    [snapshot, projectId]
  );

  if (!snapshot || !activeUser) return null;
  if (!project) {
    return (
      <div className="rounded-card border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-bold text-slate-700">Proyek tidak ditemukan.</p>
        <Link href="/proyek" className="mt-3 inline-block text-sm font-bold text-brand underline">
          Kembali ke Daftar Proyek
        </Link>
      </div>
    );
  }

  const todayStr = getEffectiveToday(snapshot);
  const isOwner = isOwnerLike(activeUser.role);
  const canEditInfo = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);

  const instances = snapshot.project_progress_instances
    .filter((i) => i.project_id === project.project_id)
    .sort((a, b) => a.sequence_order - b.sequence_order);

  const activeInstance = getCurrentProjectInstance(snapshot, project.project_id, true);
  const projectDone = project.status === 'SELESAI';
  // Ulangi Progress: hanya bila ada fase SELESAI sebelum fase aktif (proyek Berjalan)
  const canRevert =
    isOwner &&
    project.status === 'BERJALAN' &&
    !!activeInstance &&
    activeInstance.status !== 'SELESAI' &&
    instances.some((i) => i.sequence_order < activeInstance.sequence_order && i.status === 'SELESAI');
  const extraRequests = getActiveExtraUnitRequests(snapshot, project.project_id);

  // Update 4 Des 2026: task tampil sesuai urutan langkah Master Progres Kerja
  const checklists = activeInstance
    ? sortProjectTasksByStep(
        snapshot,
        snapshot.project_task_checklists.filter((c) => c.instance_id === activeInstance.instance_id)
      )
    : [];

  const requirements = activeInstance
    ? computeProjectRequirementStatuses(snapshot, project, activeInstance.progress_master_id)
    : [];

  // Update 4 Des 2026 (PR 2): saran jumlah dari data opname (material) / proyek luas mirip (aset)
  const reqSuggestions = activeInstance
    ? getRequirementSuggestions(snapshot, project, activeInstance.progress_master_id, requirements)
    : new Map<string, QtySuggestion>();
  const hasUnfulfilledTools = requirements.some((r) => !r.is_fulfilled);

  const showConfirmPhaseBtn =
    isOwner &&
    activeInstance &&
    activeInstance.status !== 'SELESAI' &&
    canConfirmProgressPhase(activeInstance, checklists, todayStr);

  const finishCheck = canCompleteProject(snapshot, project);
  const idleSuggestions = computeIdleReturnSuggestions(snapshot, project);
  const idleKeySet = new Set(idleSuggestions.map((s) => s.key));

  // Build map of item ID -> matched Work Progress / Task keywords for Search Bar
  const itemKeywordsMap = new Map<string, string[]>();
  for (const pm of snapshot.work_progress_masters) {
    const linkedTasks = snapshot.progress_task_mappings
      .filter((m) => m.progress_master_id === pm.progress_master_id)
      .map((m) => snapshot.task_masters.find((t) => t.task_master_id === m.task_master_id))
      .filter(Boolean);

    for (const t of linkedTasks) {
      if (!t) continue;
      const tReqs = snapshot.task_master_requirements.filter((r) => r.task_master_id === t.task_master_id);
      for (const r of tReqs) {
        const key = r.asset_id ? `ASET:${r.asset_id}` : r.material_id ? `MATERIAL:${r.material_id}` : '';
        if (key) {
          const list = itemKeywordsMap.get(key) || [];
          list.push(pm.progress_name, t.task_name);
          itemKeywordsMap.set(key, list);
        }
      }
    }
  }

  // Project Gallery Inventory (Units at project + Materials with balance at project)
  const unitsAtProj = snapshot.asset_units.filter(
    (u) =>
      u.current_location === project.project_name &&
      !['Dibuang', 'Hilang'].includes(u.condition_status)
  );

  const galleryItems = [
    ...unitsAtProj.map((u) => {
      const sku = snapshot.assets.find((a) => a.asset_id === u.asset_id);
      const itemKey = `ASET:${u.asset_id}`;
      return {
        key: `UNIT:${u.unit_id}`,
        idleKey: itemKey,
        kind: 'Aset' as const,
        code: u.unit_id,
        name: sku?.asset_name || u.asset_id,
        size: `${sku?.size || '-'} · Warna ${u.color}`,
        qtyText: `1 Unit (${u.condition_status})`,
        lastLocation: u.current_location,
        keywords: itemKeywordsMap.get(itemKey) || [],
        idleWarning: idleSuggestions.find((s) => s.key === itemKey) || null,
      };
    }),
    ...snapshot.materials
      .map((m) => {
        const bal = getProjectMaterialBalance(snapshot, project.project_id, m.material_id);
        return { m, bal };
      })
      .filter(({ bal }) => bal > 0)
      .map(({ m, bal }) => {
        const itemKey = `MATERIAL:${m.material_id}`;
        return {
          key: itemKey,
          idleKey: itemKey,
          kind: 'Material' as const,
          code: m.material_id,
          name: m.material_name,
          size: `${m.size}${m.color_motif ? ` · ${m.color_motif}` : ''}`,
          qtyText: formatPcsBreakdown(m, bal),
          lastLocation: project.project_name,
          keywords: itemKeywordsMap.get(itemKey) || [],
          idleWarning: idleSuggestions.find((s) => s.key === itemKey) || null,
        };
      }),
  ].filter((item) => {
    const matchType = invFilter === 'Semua' || item.kind === invFilter;
    const q = invSearch.toLowerCase();
    const matchSearch =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.code.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.toLowerCase().includes(q));
    return matchType && matchSearch;
  }).sort((a, b) => {
    if (invSort === 'name_desc') return b.name.localeCompare(a.name);
    if (invSort === 'code') return a.code.localeCompare(b.code);
    if (invSort === 'kind') return a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name) || a.code.localeCompare(b.code);
  });

  const mapsUrl = getProjectMapsUrl(project);
  const activeEstValue = estInput !== null ? estInput : project.estimated_end_date || '';

  const ToolsNeedsBlock = (
    <div key="tools-block" className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      {!hasUnfulfilledTools ? (
        <div className="mb-3 rounded-control bg-slate-100 px-3.5 py-2.5 text-xs font-bold text-slate-700">
          Semua Aset dan Material Telah Terpenuhi
        </div>
      ) : (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
              Prioritas Utama: Kebutuhan Belum Terpenuhi
            </span>
            <h3 className="mt-1 text-base font-bold text-slate-900">
              Kebutuhan Alat & Material Fase Aktif
            </h3>
          </div>
          {canEditInfo && (
            <button
              type="button"
              onClick={() => setSendOpen(true)}
              className="inline-flex min-h-[38px] items-center rounded-control bg-brand px-3 text-xs font-bold text-white"
            >
              Kirim Barang
            </button>
          )}
        </div>
      )}

      {canEditInfo && project.status === 'BERJALAN' && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-control border border-dashed border-slate-300 px-3 py-2">
          <span className="text-[0.6875rem] text-slate-500">
            {extraRequests.length > 0
              ? `${extraRequests.length} permintaan unit tambahan aktif (kerja paralel).`
              : 'Butuh unit lebih untuk kerja paralel?'}
          </span>
          <button
            type="button"
            onClick={() => setExtraOpen(true)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[0.6875rem] font-bold text-slate-800 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> Minta Unit Tambahan
          </button>
        </div>
      )}
      {requirements.length === 0 ? (
        <div className="text-sm text-slate-500">Tidak ada kebutuhan alat/material pada fase ini.</div>
      ) : (
        <div className="flex flex-col gap-2">
          {requirements.map((req) => (
            <div
              key={req.key}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-control border p-3 ${
                req.is_fulfilled
                  ? 'border-emerald-200 bg-emerald-50/50'
                  : 'border-red-200 bg-red-50/60'
              }`}
            >
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {req.item_name} <span className="font-medium text-slate-600">({req.item_size})</span>
                  {req.is_standby && (
                    <span className="ml-1.5 rounded bg-slate-200 px-1.5 py-0.5 text-[0.625rem] font-bold text-slate-700">
                      Stand-by Proyek
                    </span>
                  )}
                  {req.qty_extra_requested ? (
                    <span className="ml-1.5 rounded bg-blue-100 px-1.5 py-0.5 text-[0.625rem] font-bold text-blue-800">
                      +{req.qty_extra_requested} tambahan
                    </span>
                  ) : null}
                </div>
                <div className="text-xs text-slate-500">
                  {/* Update 4 Des 2026: tanpa jumlah dibutuhkan → status ada / belum ada di proyek */}
                  {req.qty_at_project > 0 ? (
                    <>
                      Sudah ada di proyek (<strong>{req.qty_at_project}{req.item_type === 'ASET' ? ' unit' : ''}</strong>)
                    </>
                  ) : (
                    <strong>Belum ada di proyek</strong>
                  )}{' '}
                  · Sumber: {req.sources.join(', ')}
                </div>
                {(() => {
                  const sg = reqSuggestions.get(req.key);
                  if (!sg) return null;
                  return (
                    <div className={`mt-1 text-[0.6875rem] ${sg.qty > 0 ? 'text-blue-800' : 'text-slate-400'}`}>
                      <strong>{sg.label}</strong>
                      {sg.qty > 0 && <span> · {sg.detail}</span>}
                      {sg.example && <div className="text-slate-500">{sg.example}</div>}
                    </div>
                  );
                })()}
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                  req.urgency_status === 'URGENT'
                    ? 'bg-red-50 text-red-700'
                    : req.urgency_status === 'TERSEDIA_DI_PROYEK'
                    ? 'bg-blue-50 text-blue-700'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {formatUrgencyLabel(req.urgency_status)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const TaskChecklistBlock = (
    <div key="tasks-block" className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          {/* Notulen 5: nama/nomor fase di atas judul, badge "Daftar Task Detail" dihapus */}
          <div className="text-[0.6875rem] font-bold uppercase tracking-wide text-blue-700">
            {activeInstance
              ? `Fase ${activeInstance.sequence_order} · ${activeInstance.progress_name}${phaseFloorSuffix(snapshot, activeInstance.progress_master_id, project.project_id)}`
              : 'Belum ada fase aktif'}
          </div>
          <h3 className="mt-0.5 text-base font-bold text-slate-900">Daftar Task Detail</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/proyek/tasks?project=${project.project_id}`}
            className="inline-flex min-h-[38px] items-center rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            Lihat Semua Task
          </Link>
          {canRevert && activeInstance && (
            <button
              type="button"
              onClick={() =>
                setConfirmReq({
                  title: 'Ulangi Progress?',
                  message: `Fase "${activeInstance.progress_name}" ditunda dan proyek kembali ke fase sebelumnya. Semua centang task tetap tersimpan, tidak ada yang dihapus.`,
                  confirmLabel: 'Ya, Ulangi Progress',
                  tone: 'warning',
                  onConfirm: async () => {
                    try {
                      const res = await revertProjectProgress(snapshot, project.project_id);
                      notify(`Progress dikembalikan ke fase: ${res.backToPhase}`, 'success');
                      await reload();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Gagal mengulang progress', 'error');
                    }
                  },
                })
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-control border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Ulangi Progress
            </button>
          )}
          {showConfirmPhaseBtn && activeInstance && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await confirmProjectProgressPhase(snapshot, activeInstance.instance_id);
                  notify(
                    res.nextPhaseName
                      ? `Fase selesai! Lanjut ke fase: ${res.nextPhaseName}`
                      : 'Fase akhir selesai dikonfirmasi!',
                    'success'
                  );
                  await reload();
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Gagal konfirmasi fase', 'error');
                }
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-control bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4" /> Konfirmasi Progres Kerja
            </button>
          )}
        </div>
      </div>

      {checklists.length === 0 ? (
        <div className="text-sm text-slate-500">Belum ada task aktif pada proyek ini.</div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {checklists.map((task) => (
            <div
              key={task.checklist_id}
              className={`flex items-start gap-3 rounded-control border p-3.5 ${
                task.is_done ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-white'
              }`}
            >
              <button
                type="button"
                disabled={!isOwner || activeInstance?.status === 'SELESAI' || projectDone}
                aria-label={`Tandai task ${task.task_name}`}
                onClick={async () => {
                  // Update 3 Des 2026: task ber-sub-task dicentang di detail task (Semua Task)
                  // Update 5 Des 2026: task per ruangan juga dicentang di detail task (per ruangan)
                  if ((task.subtasks || []).length > 0 || roomCheckProgress(snapshot, task).total > 0) {
                    router.push(`/proyek/tasks?project=${encodeURIComponent(project.project_id)}&task=${encodeURIComponent(task.checklist_id)}`);
                    return;
                  }
                  if (task.is_done) {
                    setConfirmReq({
                      title: 'Batalkan centang task?',
                      message: `Task "${task.task_name}" akan ditandai belum selesai.`,
                      confirmLabel: 'Ya, Batalkan Centang',
                      tone: 'danger',
                      onConfirm: async () => {
                        await toggleProjectTaskChecklist(snapshot, task.checklist_id, false);
                        notify(`Task "${task.task_name}" ditandai belum selesai.`, 'success');
                        await reload();
                      },
                    });
                    return;
                  }
                  try {
                    await toggleProjectTaskChecklist(snapshot, task.checklist_id, true);
                    notify(`Task "${task.task_name}" ditandai selesai.`, 'success');
                    await reload();
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Gagal update task', 'error');
                  }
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4
                    className={`text-sm font-bold ${
                      task.is_done ? 'text-emerald-900 line-through' : 'text-slate-900'
                    }`}
                  >
                    {task.task_name}
                  </h4>
                  {(() => {
                    const rp = roomCheckProgress(snapshot, task);
                    return rp.total > 0 ? (
                      <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700">
                        Ruangan {rp.done}/{rp.total}
                      </span>
                    ) : null;
                  })()}
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    Estimasi: {task.estimated_duration_days} Hari
                    {task.scale_by_land_area ? ' (Skala Luas Tanah)' : ''}
                  </span>
                </div>
                {task.task_detail && <p className="mt-1 text-xs text-slate-600">{task.task_detail}</p>}
                <TaskStatusHint task={task} />
                {task.tools_used && (
                  <div className="mt-1.5 text-xs font-semibold text-amber-800">
                    Alat/Material: {task.tools_used}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/proyek"
          className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Kembali ke Daftar Proyek
        </Link>
        {canEditInfo && (
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex min-h-[38px] items-center gap-1.5 px-1 text-sm font-semibold text-slate-800 hover:text-slate-950 hover:underline"
          >
            <Edit3 className="h-4 w-4" /> Edit Detail Proyek
          </button>
        )}
      </div>

      {/* Notulen 6: kiriman menuju proyek ini yang menunggu Cross-Check Bongkar Muat */}
      <CrosscheckPanel
        snapshot={snapshot}
        activeUser={activeUser}
        destination={project.project_name}
        notify={notify}
        onDone={reload}
        compact
        title="Menunggu Cross-Check Bongkar Muat di Proyek Ini"
      />

      {/* 1. BANNER & STATUS */}
      <section className="overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm">
        <div className="relative h-44 w-full bg-brand sm:h-56">
          <img
            src={project.banner_photo_url || DEFAULT_PROJECT_BANNER}
            alt={`Banner ${project.project_name}`}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent" />
          <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-3 text-white">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-white/20 px-2 py-0.5 font-mono text-xs font-bold backdrop-blur">
                  {project.project_id}
                </span>
                <span className="rounded-full bg-primary px-3 py-0.5 text-xs font-bold text-primary-fg">
                  {formatProjectStatusLabel(project.status)}
                </span>
                {activeInstance && (
                  <span
                    className={`rounded-full px-3 py-0.5 text-xs font-bold text-white ${
                      projectDone ? 'bg-emerald-600/90' : 'bg-blue-600/90'
                    }`}
                  >
                    Fase {activeInstance.sequence_order}: {activeInstance.progress_name}
                    {phaseFloorSuffix(snapshot, activeInstance.progress_master_id, project.project_id)}
                    {projectDone || activeInstance.status === 'SELESAI' ? ' · Selesai' : ''}
                  </span>
                )}
              </div>
              <h1 className="mt-1.5 text-2xl font-bold sm:text-3xl">{project.project_name}</h1>
            </div>
          </div>
        </div>

        {/* 2. INFORMASI PROYEK & GOOGLE MAPS HIGHLIGHT BAR */}
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          {/* Notulen 7: rute navigasi Google Maps langsung dari lokasi user ke proyek */}
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 rounded-control border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 transition hover:bg-amber-100"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <MapPin className="h-5 w-5 shrink-0 text-brand" />
              <div className="min-w-0">
                <div className="text-[0.6875rem] font-bold uppercase tracking-wide text-brand">Alamat Proyek</div>
                <div className="break-words text-sm font-bold">{project.address || project.project_name}</div>
                <div className="mt-0.5 text-[0.6875rem] font-medium text-amber-800/80">(Klik untuk navigasi di google maps)</div>
              </div>
            </div>
            <ExternalLink className="h-4 w-4 shrink-0 text-brand" />
          </a>

          {/* Notulen 7: di HP tersusun 2x2 seperti card 1–4 Dashboard */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
              <div className="text-[0.6875rem] font-bold uppercase text-slate-500">Pemilik Rumah</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900">{project.owner_name}</div>
            </div>
            <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
              <div className="text-[0.6875rem] font-bold uppercase text-slate-500">Luas Tanah</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900">
                {project.land_area_m2 ? `${project.land_area_m2} m²` : '-'}
              </div>
            </div>
            <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center gap-1 text-[0.6875rem] font-bold uppercase text-slate-500">
                <Calendar className="h-3.5 w-3.5" /> Tanggal Mulai
              </div>
              <div className="mt-0.5 text-sm font-bold text-slate-900">
                {formatShortDate(project.start_date)}
              </div>
            </div>
            <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
              <div className="text-[0.6875rem] font-bold uppercase text-slate-500">Estimasi Selesai</div>
              {canEditInfo ? (
                <div className="mt-1 flex flex-col gap-1.5 lg:flex-row lg:items-center">
                  <input
                    type="date"
                    aria-label="Estimasi selesai pengerjaan"
                    value={activeEstValue}
                    onChange={(e) => setEstInput(e.target.value)}
                    className="block h-11 min-h-[44px] w-full min-w-0 rounded-control border border-slate-300 bg-white px-2 py-1"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await updateProjectEstimatedEnd(snapshot, project.project_id, activeEstValue || null);
                      setEstInput(null);
                      notify('Estimasi selesai diperbarui.', 'success');
                      await reload();
                    }}
                    className="min-h-[40px] w-full rounded-control bg-brand px-2.5 py-1 text-sm font-semibold text-white lg:w-auto"
                  >
                    Simpan
                  </button>
                </div>
              ) : (
                <div className="mt-0.5 text-sm font-bold text-slate-900">
                  {formatShortDate(project.estimated_end_date)}
                </div>
              )}
            </div>
          </div>

          {/* Tombol Selesaikan Proyek + Tombol Lihat Task (Notulen 7: berdampingan 50/50 di HP) */}
          <div className="flex flex-col gap-3 rounded-control border border-slate-200 bg-slate-50 p-3 md:flex-row md:items-center md:justify-between">
            <div className="text-xs text-slate-600">
              Status Selesai Proyek: <strong>{finishCheck.reason}</strong>
            </div>
            <div className="grid w-full grid-cols-2 gap-2 md:flex md:w-auto">
            <Link
              href={
                finishCheck.allowed
                  ? `/proyek/tasks?project=${project.project_id}`
                  : `/proyek/tasks?project=${project.project_id}&status=Belum%20Selesai`
              }
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-control border border-slate-300 bg-white px-4 text-xs font-bold text-blue-700 hover:bg-slate-100"
            >
              <ListChecks className="h-4 w-4" /> Lihat Task
            </Link>
            <button
              type="button"
              disabled={!isOwner || !finishCheck.allowed}
              onClick={async () => {
                try {
                  await completeProject(snapshot, project.project_id);
                  notify(`Proyek ${project.project_name} resmi Selesai!`, 'success');
                  await reload();
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Gagal menyelesaikan proyek', 'error');
                }
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-control bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
            >
              <CheckCircle2 className="h-4 w-4" /> Selesaikan Proyek
            </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. PRIORITAS UTAMA — PROGRES PEKERJAAN (DYNAMIC PRIORITY) */}
      {/* Notulen 5: Kebutuhan Alat & Daftar Task Detail menjadi 2 tab (tab awal mengikuti prioritas dinamis) */}
      <section aria-label="Progres Pekerjaan Prioritas Dinamis" className="flex flex-col gap-3">
        {(() => {
          const currentTab = midTab || (hasUnfulfilledTools ? 'kebutuhan' : 'task');
          const urgentCount = requirements.filter((r) => r.urgency_status === 'URGENT').length;
          const doneCount = checklists.filter((c) => c.is_done).length;
          return (
            <>
              <div className="flex gap-1 rounded-control bg-slate-200/70 p-1" role="tablist" aria-label="Kebutuhan & Task">
                {[
                  { id: 'kebutuhan' as const, label: 'Kebutuhan Alat', badge: urgentCount > 0 ? `${urgentCount} Urgent` : null },
                  { id: 'task' as const, label: 'Daftar Task Detail', badge: `${doneCount}/${checklists.length}` },
                  // PR Master Ruangan: ukuran ruangan per proyek (luas lantai/dinding/plafon untuk opname)
                  {
                    id: 'ruangan' as const,
                    label: 'Ruangan',
                    badge: String((snapshot.project_rooms || []).filter((r) => r.project_id === project.project_id).length),
                  },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={currentTab === t.id}
                    onClick={() => setMidTab(t.id)}
                    className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                      currentTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                    {t.badge && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-xs font-medium ${
                          t.id === 'kebutuhan' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {t.badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              {currentTab === 'kebutuhan' ? (
                ToolsNeedsBlock
              ) : currentTab === 'ruangan' ? (
                <ProjectRoomsPanel project={project} canEdit={canEditInfo} />
              ) : (
                TaskChecklistBlock
              )}
            </>
          );
        })()}
      </section>

      {/* 4. INVENTARIS ASET & MATERIAL PROYEK (Highlight abu-abu HANYA pada last_location) */}
      <section aria-label="Inventaris Aset dan Material Proyek" className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Inventaris Aset & Material di Lokasi Proyek
          </h2>
          <p className="text-xs text-slate-500">
            Cari berdasarkan nama barang, kode unit, atau kata kunci Progres Kerja / Task (misal &quot;Galian Pondasi&quot;).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full min-w-0 flex-1 sm:min-w-[240px]">
            <Search className="pointer-events-none absolute z-[1] left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <SearchInput
              value={invSearch}
              onValueChange={setInvSearch}
              placeholder="Cari nama barang, kode, Progres Kerja, atau Task..."
              className="min-h-[42px] w-full rounded-control border border-slate-300 bg-white pl-9 pr-3 text-xs font-medium"
            />
          </div>
          <div className="flex w-full items-center gap-1.5 sm:w-auto">
            {(['Semua', 'Aset', 'Material'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setInvFilter(f)}
                className={`min-h-[42px] rounded-control border px-3.5 text-xs font-bold ${
                  invFilter === f
                    ? 'border-slate-900 bg-brand text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {f}
              </button>
            ))}
            <div className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-control border border-slate-300 bg-white pl-2.5">
              <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" />
              <select
                aria-label="Urutkan inventaris"
                value={invSort}
                onChange={(e) => setInvSort(e.target.value as typeof invSort)}
                className="border-0 bg-transparent"
              >
                <option value="name_asc">Nama A–Z</option>
                <option value="name_desc">Nama Z–A</option>
                <option value="code">Kode / ID</option>
                <option value="kind">Jenis (Aset / Material)</option>
              </select>
            </div>
          </div>
        </div>

        {galleryItems.length === 0 ? (
          <div className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            Tidak ada inventaris yang cocok di lokasi proyek ini.
          </div>
        ) : (
          // Update 5 Des 2026: HP = card bertumpuk 1 kolom (seperti Master Aset/Material); web = 3 kolom ke samping
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {galleryItems.map((item) => {
              const hasIdleWarn = idleKeySet.has(item.idleKey);
              return (
                <article
                  key={item.key}
                  className={`flex flex-col justify-between gap-2 rounded-card border bg-white p-3.5 shadow-sm ${
                    hasIdleWarn ? 'border-amber-400' : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1 text-[0.6875rem] text-slate-500">
                      <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-600">
                        {item.kind === 'Aset' ? (
                          <Wrench className="h-3 w-3 text-slate-400" />
                        ) : (
                          <Package className="h-3 w-3 text-slate-400" />
                        )}
                        {item.code}
                      </span>
                      <span>{item.kind}</span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900">{item.name}</h3>
                    <p className="text-xs text-slate-500">{item.size}</p>
                    <p className="mt-1 text-xs text-slate-500">{item.qtyText}</p>
                    {/* Highlight abu-abu HANYA pada last_location */}
                    <div className="mt-2 inline-flex items-center gap-1 rounded-lg bg-slate-200 px-2 py-1 text-[0.6875rem] font-bold text-slate-800">
                      <MapPin className="h-3 w-3" /> {item.lastLocation}
                    </div>
                  </div>

                  {item.idleWarning && (
                    <div className="mt-1 rounded-control border border-amber-300 bg-amber-100 p-2 text-[0.6875rem] text-amber-950">
                      <div className="flex items-center gap-1 font-bold">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-brand" />
                        Saran Kembalikan ke Gudang
                      </div>
                      <p className="mt-0.5 leading-snug">{item.idleWarning.reason}</p>
                      <Link
                        href={`/mutasi-barang?tab=transfer&mode=return&project=${project.project_id}`}
                        className="mt-1.5 inline-block rounded-lg bg-amber-700 px-2.5 py-1 text-[0.6875rem] font-bold text-white"
                      >
                        Retur ke Gudang →
                      </Link>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
      <EditProjectModal project={project} open={editOpen} onClose={() => setEditOpen(false)} onDeleted={() => router.push('/proyek')} />
      <ExtraUnitRequestModal project={project} open={extraOpen} onClose={() => setExtraOpen(false)} />
      {sendOpen && (
        <SourcePickerDialog
          snapshot={snapshot}
          project={project}
          onClose={() => setSendOpen(false)}
          onConfirm={(src) => {
            setSendOpen(false);
            router.push(buildAutofillUrl(project, src));
          }}
        />
      )}
    </div>
  );
}
