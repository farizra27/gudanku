'use client';

import { phaseFloorSuffix } from '@/lib/phaseFloor';
import { isOwnerLike } from '@/lib/roles';
import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SourcePickerDialog, buildAutofillUrl } from '@/components/SourcePickerDialog';
import type { ProjectRecord } from '@/types/database';
import {
  Plus,
  Calendar,
  MapPin,
  CheckSquare,
  Square,
  ArrowRight,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wrench,
  X,
  Search,
  ArrowUpDown,
} from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ConfirmDialog, type ConfirmRequest } from '@/components/ConfirmDialog';
import {
  canConfirmProgressPhase,
  computeProjectRequirementStatuses,
  confirmProjectProgressPhase,
  createProject,
  formatProjectStatusLabel,
  formatShortDate,
  getAllHealthyUnitsCountAtProject,
  getEffectiveToday,
  getProjectMapsUrl,
  setSimulatedToday,
  getCurrentProjectInstance,
  toggleProjectTaskChecklist,
} from '@/lib/inventoryEngine';
import { DistrictSelect } from '@/components/DistrictSelect';
import { OwnerInput } from '@/components/OwnerInput';
import { NumberInput } from '@/components/ui/number-input';
import { SearchInput } from '@/components/ui/search-input';

export default function ProyekPage() {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [addOpen, setAddOpen] = useState(false);
  // Notulen 8: bar kontrol Search + Filter status + Sort
  const [projSearch, setProjSearch] = useState('');
  const [projFilter, setProjFilter] = useState<'SEMUA' | ProjectRecord['status']>('SEMUA');
  const [projSort, setProjSort] = useState<'newest' | 'oldest' | 'name' | 'est_end'>('newest');
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [sendProject, setSendProject] = useState<ProjectRecord | null>(null);
  const router = useRouter();

  // Per-card swipeable carousel slide index (0: Progres Pekerjaan, 1: Kebutuhan Alat Urgent)
  const [cardSlides, setCardSlides] = useState<Record<string, number>>({});
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  // Add Project Form (tanpa Mandor/PIC, tambah Luas Tanah & Link Maps opsional)
  const [projName, setProjName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [district, setDistrict] = useState('');
  const [landArea, setLandArea] = useState('150');
  const [address, setAddress] = useState('');
  const [mapsLink, setMapsLink] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [startDate, setStartDate] = useState('2026-11-29');
  const [estEndDate, setEstEndDate] = useState('');

  if (!snapshot || !activeUser) return null;

  const todayStr = getEffectiveToday(snapshot);
  const isOwner = isOwnerLike(activeUser.role);
  const canAddProject = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);

  const q = projSearch.trim().toLowerCase();
  const visibleProjects = snapshot.projects
    .filter((p) => projFilter === 'SEMUA' || p.status === projFilter)
    .filter(
      (p) =>
        !q ||
        [p.project_name, p.owner_name, p.address].some((v) => (v || '').toLowerCase().includes(q))
    )
    .sort((a, b) => {
      if (projSort === 'name') return a.project_name.localeCompare(b.project_name);
      if (projSort === 'oldest') return (a.created_at || a.start_date).localeCompare(b.created_at || b.start_date);
      if (projSort === 'est_end') {
        const ea = a.estimated_end_date || '9999-12-31';
        const eb = b.estimated_end_date || '9999-12-31';
        return ea.localeCompare(eb);
      }
      return (b.created_at || b.start_date).localeCompare(a.created_at || a.start_date);
    });

  const setSlide = (projectId: string, idx: number) => {
    setCardSlides((prev) => ({ ...prev, [projectId]: idx }));
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header: Pada desktop/tablet (md:flex justify-between items-center), Kalender & + Tambah Proyek di kanan judul */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Daftar Proyek</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Progres fase aktif otomatis sesuai jadwal mulai. Geser carousel di card untuk melihat kebutuhan alat urgent.
          </p>
        </div>

        <div className="flex flex-col gap-2 md:shrink-0 md:flex-row md:flex-nowrap md:items-center">
          <div className="flex min-h-[42px] items-center gap-1.5 rounded-control border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <Calendar className="h-3.5 w-3.5 text-slate-500" />
            <span className="font-semibold text-slate-600">Kalender:</span>
            <input
              type="date"
              aria-label="Tanggal evaluasi jadwal proyek"
              value={todayStr}
              onChange={async (e) => {
                await setSimulatedToday(e.target.value || null);
                await reload();
                notify(`Kalender evaluasi diatur ke ${e.target.value}`, 'info');
              }}
              className="rounded border border-slate-200 px-1.5 py-0.5 text-xs font-bold text-slate-800"
            />
          </div>

          {canAddProject && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-control bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover md:w-auto"
            >
              <Plus className="h-4 w-4" /> Tambah Proyek
            </button>
          )}
        </div>
      </div>

      {/* Notulen 8: Search, Filter status & Sort. Notulen 8.1: Sort di bawah Filter, lebar penuh di HP */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <div className="relative md:flex-1">
          <Search className="pointer-events-none absolute z-[1] left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <SearchInput
            value={projSearch}
            onValueChange={setProjSearch}
            placeholder="Cari nama proyek, owner, alamat..."
            aria-label="Cari proyek"
            className="h-11 min-h-[44px] w-full rounded-control border border-slate-300 bg-white pl-9 pr-3"
          />
        </div>
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <div className="no-scrollbar -mx-3 flex min-w-0 gap-2 overflow-x-auto whitespace-nowrap px-3 md:mx-0 md:flex-1 md:px-0">
            {(
              [
                ['SEMUA', 'Semua'],
                ['BERJALAN', 'Berjalan'],
                ['TERJADWAL', 'Terjadwal'],
                ['SELESAI', 'Selesai'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setProjFilter(val)}
                className={`min-h-[40px] shrink-0 rounded-full border px-3.5 text-xs font-bold ${
                  projFilter === val ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex w-full shrink-0 items-center gap-1 rounded-control border border-slate-300 bg-white pl-2.5 md:w-auto">
            <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <select
              aria-label="Urutkan proyek"
              value={projSort}
              onChange={(e) => setProjSort(e.target.value as typeof projSort)}
              className="w-full flex-1 border-0 bg-transparent md:w-auto"
            >
              <option value="newest">Urutkan: Terbaru</option>
              <option value="oldest">Urutkan: Terlama</option>
              <option value="name">Urutkan: Nama A–Z</option>
              <option value="est_end">Urutkan: Estimasi Selesai</option>
            </select>
          </div>
        </div>
      </div>

      {/* Project Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {visibleProjects.length === 0 && (
          <div className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500 md:col-span-2">
            Tidak ada proyek yang cocok dengan pencarian / filter.
          </div>
        )}
        {visibleProjects.map((proj) => {
          const activeInstance = getCurrentProjectInstance(snapshot, proj.project_id, true);

          const checklists = activeInstance
            ? snapshot.project_task_checklists.filter((c) => c.instance_id === activeInstance.instance_id)
            : [];
          const doneCount = checklists.filter((c) => c.is_done).length;
          const pct = checklists.length > 0 ? Math.round((doneCount / checklists.length) * 100) : 0;

          const reqStatuses = activeInstance
            ? computeProjectRequirementStatuses(snapshot, proj, activeInstance.progress_master_id)
            : [];
          const urgentReqs = reqStatuses.filter((r) => r.urgency_status === 'URGENT');

          const showConfirmPhaseBtn =
            isOwner &&
            activeInstance &&
            activeInstance.status !== 'SELESAI' &&
            canConfirmProgressPhase(activeInstance, checklists, todayStr);

          const assetCountAtProject = getAllHealthyUnitsCountAtProject(snapshot, proj.project_name);
          const activeSlide = cardSlides[proj.project_id] ?? 0;
          const mapsUrl = getProjectMapsUrl(proj);

          return (
            <article
              key={proj.project_id}
              className="flex flex-col justify-between gap-3.5 rounded-card border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
            >
              {/* Card Header: Status Sentence Capitalized + Barang Urgent Badge + Google Maps button next to Name */}
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                      {proj.project_id}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        proj.status === 'BERJALAN'
                          ? 'bg-emerald-50 text-emerald-700'
                          : proj.status === 'TERJADWAL'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {formatProjectStatusLabel(proj.status)}
                    </span>
                    {urgentReqs.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                        <AlertTriangle className="h-3 w-3" /> Barang Urgent
                      </span>
                    )}
                  </div>
                  {proj.land_area_m2 && (
                    <span className="text-xs font-semibold text-slate-500">{proj.land_area_m2} m²</span>
                  )}
                </div>

                {/* Project Name kiri + tombol Google Maps rata kanan (Update 3 Des 2026 18:30) */}
                <div className="mt-1 flex items-start justify-between gap-2">
                  <Link
                    href={`/proyek/${proj.project_id}`}
                    className="min-w-0 break-words text-lg font-bold text-slate-900 hover:text-brand"
                  >
                    {proj.project_name}
                  </Link>
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Buka di Google Maps"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[0.6875rem] font-bold text-amber-900 hover:bg-amber-100"
                  >
                    <MapPin className="h-3.5 w-3.5" /> Maps
                  </a>
                </div>
                {proj.address && <p className="text-xs text-slate-500">{proj.address}</p>}
              </div>

              {/* Swipeable 2-Slide Carousel inside Card */}
              {proj.status === 'TERJADWAL' ? (
                <div className="rounded-control border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <div className="flex items-center gap-1.5 font-bold">
                    <Clock className="h-4 w-4" /> Dijadwalkan Mulai: {formatShortDate(proj.start_date)}
                  </div>
                  <p className="mt-1 text-amber-800">
                    Fase ke-1 muncul otomatis saat kalender mencapai {formatShortDate(proj.start_date)}.
                  </p>
                </div>
              ) : (
                <div
                  className="rounded-control border border-slate-200 bg-slate-50 p-3"
                  onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
                  onTouchEnd={(e) => {
                    if (touchStartX === null) return;
                    const diff = e.changedTouches[0].clientX - touchStartX;
                    if (diff < -40) setSlide(proj.project_id, 1);
                    else if (diff > 40) setSlide(proj.project_id, 0);
                    setTouchStartX(null);
                  }}
                >
                  {/* Carousel Header Pill Switcher + Dots */}
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 text-[0.6875rem] font-bold">
                      <button
                        type="button"
                        onClick={() => setSlide(proj.project_id, 0)}
                        className={`rounded-md px-2.5 py-1 transition ${
                          activeSlide === 0 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        Progres Pekerjaan
                      </button>
                      <button
                        type="button"
                        onClick={() => setSlide(proj.project_id, 1)}
                        className={`rounded-md px-2.5 py-1 transition ${
                          activeSlide === 1 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        Kebutuhan Alat ({urgentReqs.length})
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5" aria-label="Indikator slide carousel">
                      <button
                        type="button"
                        aria-label="Slide Progres Pekerjaan"
                        onClick={() => setSlide(proj.project_id, 0)}
                        className={`h-2 rounded-full transition-all ${
                          activeSlide === 0 ? 'w-4 bg-primary' : 'w-2 bg-slate-300'
                        }`}
                      />
                      <button
                        type="button"
                        aria-label="Slide Kebutuhan Alat Urgent"
                        onClick={() => setSlide(proj.project_id, 1)}
                        className={`h-2 rounded-full transition-all ${
                          activeSlide === 1 ? 'w-4 bg-primary' : 'w-2 bg-slate-300'
                        }`}
                      />
                    </div>
                  </div>

                  {/* SLIDE 1: PROGRES PEKERJAAN (max 3 tasks + Lihat Semua Task) */}
                  {activeSlide === 0 && activeInstance && (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-[0.625rem] font-bold uppercase text-slate-500">
                            Fase {activeInstance.sequence_order}
                            {phaseFloorSuffix(snapshot, activeInstance.progress_master_id, proj.project_id)}
                          </span>
                          <div className="text-sm font-bold text-slate-900">
                            {activeInstance.progress_name}
                          </div>
                        </div>
                        <span className="text-lg font-bold text-primary-ink">{pct}%</span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      {pct === 100 && (
                        <p className="text-left text-xs font-bold text-emerald-700">
                          Semua Progres Pekerjaan Selesai
                        </p>
                      )}

                      <div className="flex flex-col gap-1.5">
                        {checklists.slice(0, 3).map((task) => (
                          <button
                            key={task.checklist_id}
                            type="button"
                            disabled={!isOwner || activeInstance.status === 'SELESAI'}
                            onClick={async () => {
                              // Update 3 Des 2026: task ber-sub-task dicentang di detail task (Semua Task)
                              if ((task.subtasks || []).length > 0) {
                                router.push(`/proyek/tasks?project=${encodeURIComponent(proj.project_id)}&task=${encodeURIComponent(task.checklist_id)}`);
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
                            className={`flex min-h-[38px] w-full items-center gap-2 rounded-lg border px-2.5 py-1 text-left text-xs ${
                              task.is_done
                                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                                : 'border-slate-200 bg-white text-slate-800'
                            }`}
                          >
                            {task.is_done ? (
                              <CheckSquare className="h-4 w-4 shrink-0 text-emerald-600" />
                            ) : (
                              <Square className="h-4 w-4 shrink-0 text-slate-400" />
                            )}
                            <span className={`flex-1 truncate font-semibold ${task.is_done ? 'line-through opacity-75' : ''}`}>
                              {task.task_name}
                            </span>
                            {(task.subtasks || []).length > 0 && (
                              <span className="text-[0.6875rem] font-semibold text-slate-500">
                                {(task.subtasks || []).filter((x) => x.is_done).length}/{(task.subtasks || []).length}
                              </span>
                            )}
                            <span className="text-[0.6875rem] text-slate-500">{task.estimated_duration_days} hr</span>
                          </button>
                        ))}
                      </div>

                      {/* Notulen 8: jarak task terakhir → Lihat Semua Task = jarak toggle → teks Fase (10px) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <Link
                          href={`/proyek/tasks?project=${proj.project_id}`}
                          className="text-xs font-bold text-blue-700 hover:underline"
                        >
                          Lihat Semua Task →
                        </Link>
                        {showConfirmPhaseBtn && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await confirmProjectProgressPhase(snapshot, activeInstance.instance_id);
                              notify(
                                res.nextPhaseName
                                  ? `Fase selesai! Lanjut ke fase: ${res.nextPhaseName}.`
                                  : 'Fase akhir selesai dikonfirmasi!',
                                'success'
                              );
                              await reload();
                            }}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-control bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-4 w-4" /> Konfirmasi Progres Kerja
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* SLIDE 2: KEBUTUHAN ALAT URGENT */}
                  {activeSlide === 1 && (
                    <div className="flex flex-col gap-2.5">
                      {urgentReqs.length === 0 ? (
                        <p className="py-3 text-left text-xs font-bold text-slate-600">
                          Semua Aset dan Material Telah Terpenuhi
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-col gap-1.5">
                            {urgentReqs.map((r) => (
                              <div
                                key={r.key}
                                className="flex items-center justify-between rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs"
                              >
                                <span className="font-bold text-slate-900">
                                  {r.item_name} <small className="text-slate-500">({r.item_size})</small>
                                </span>
                                <span className="font-bold text-red-700">Belum ada</span>
                              </div>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSendProject(proj)}
                            className="inline-flex min-h-[40px] items-center justify-center rounded-control bg-primary px-3 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
                          >
                            Kirim Barang
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Jumlah Aset di Proyek + Text Button Lihat Detail */}
              <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                  <Wrench className="h-3.5 w-3.5 text-slate-400" />
                  Jumlah Aset di Proyek: <strong className="text-slate-900">{assetCountAtProject} Unit</strong>
                </span>
                <Link
                  href={`/proyek/${proj.project_id}`}
                  className="inline-flex items-center gap-1 font-bold text-brand hover:text-amber-800"
                >
                  Lihat Detail <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </article>
          );
        })}
      </div>

      {/* Modal + Tambah Proyek */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setAddOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Tambah Proyek Baru"
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-lg rounded-card bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">Tambah Proyek Baru</h2>
              <button type="button" onClick={() => setAddOpen(false)} className="rounded-lg border p-2">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const created = await createProject(snapshot, {
                    project_name: projName,
                    owner_name: ownerName,
                    district: district || null,
                    land_area_m2: landArea ? Number(landArea) : null,
                    address,
                    google_maps_link: mapsLink || null,
                    banner_photo_url: bannerUrl || null,
                    start_date: startDate,
                    estimated_end_date: estEndDate || null,
                  });
                  setAddOpen(false);
                  setProjName('');
                  setAddress('');
                  setDistrict('');
                  setMapsLink('');
                  setBannerUrl('');
                  notify(`Proyek ${created.project_name} (${formatProjectStatusLabel(created.status)}) dibuat.`, 'success');
                  await reload();
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Gagal buat proyek', 'error');
                }
              }}
              className="flex flex-col gap-3 p-5"
            >
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                Nama Proyek *
                <input
                  type="text"
                  required
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="Contoh: Pembangunan Vila Uluwatu"
                  className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 flex flex-col gap-1 text-xs font-bold text-slate-700">
                  Pemilik Rumah *
                  <OwnerInput required value={ownerName} onChange={setOwnerName} />
                </div>
                <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                  Lokasi (Kecamatan)
                  <DistrictSelect value={district} address={address} onChange={setDistrict} className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium" />
                </label>
                <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                  Luas Tanah Proyek (m²)
                  <NumberInput decimals={2}
                    min={1}
                    value={landArea}
                    onChange={(e) => setLandArea(e.target.value)}
                    placeholder="150"
                    className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                Alamat Lengkap (Opsional)
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Jl. Raya Uluwatu, Badung"
                  className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                Link Google Maps (Opsional)
                <input
                  type="url"
                  value={mapsLink}
                  onChange={(e) => setMapsLink(e.target.value)}
                  placeholder="https://maps.google.com/..."
                  className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                  Jadwal Mulai Proyek *
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                  Estimasi Selesai (Opsional)
                  <input
                    type="date"
                    value={estEndDate}
                    onChange={(e) => setEstEndDate(e.target.value)}
                    className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                URL Foto Banner Render 3D / AI (Opsional)
                <input
                  type="url"
                  value={bannerUrl}
                  onChange={(e) => setBannerUrl(e.target.value)}
                  placeholder="Kosongkan untuk banner arsitektur default"
                  className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
                />
              </label>
              <button
                type="submit"
                className="mt-2 min-h-[46px] rounded-control bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover"
              >
                Simpan Proyek
              </button>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
      {sendProject && (
        <SourcePickerDialog
          snapshot={snapshot}
          project={sendProject}
          onClose={() => setSendProject(null)}
          onConfirm={(src) => {
            const p = sendProject;
            setSendProject(null);
            router.push(buildAutofillUrl(p, src));
          }}
        />
      )}
    </div>
  );
}
