'use client';

import { phaseFloorSuffix } from '@/lib/phaseFloor';
import { isOwnerLike } from '@/lib/roles';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BatchDetailModal } from '@/components/BatchDetailModal';
import { SourcePickerDialog, buildAutofillUrl } from '@/components/SourcePickerDialog';
import {
  Truck,
  PackageCheck,
  SlidersHorizontal,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Wallet,
  Building2,
  Image as ImageIcon,
} from 'lucide-react';
import { PhotoPopup } from '@/components/PhotoPopup';
import type { MediaRef } from '@/lib/mediaRetention';
import { CrosscheckPanel } from '@/components/CrosscheckPanel';
import { getTodayOpnameSummary } from '@/lib/opnameHistory';
import { getTodayAssetMutation, getTodaySupplierArrivals } from '@/lib/dashboardCards';
import { SupplierArrivalsModal } from '@/components/SupplierArrivalsModal';
import { getOpenDiscrepancies } from '@/lib/crosscheckEngine';
import { useAppData } from '@/context/AppDataContext';
import {
  computeProjectRequirementStatuses,
  formatRupiah,
  formatUrgencyLabel,
  getCurrentProjectInstance,
  formatShortDate,
  getDashboardMetrics,
} from '@/lib/inventoryEngine';

export default function DashboardPage() {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [showLatestBatch, setShowLatestBatch] = useState(false);
  const [showSupplier, setShowSupplier] = useState(false);
  const [pickSource, setPickSource] = useState(false);
  const [photoCard, setPhotoCard] = useState<{ title: string; subtitle?: string; photo: string | null; media?: MediaRef | null } | null>(null);
  const router = useRouter();

  const visibleProjects = useMemo(() => {
    if (!snapshot) return [];
    const active = snapshot.projects.filter((p) => p.status === 'BERJALAN');
    return active;
  }, [snapshot]);

  const currentProject = useMemo(() => {
    if (visibleProjects.length === 0) return null;
    return (
      visibleProjects.find((p) => p.project_id === selectedProjectId) || visibleProjects[0]
    );
  }, [visibleProjects, selectedProjectId]);

  if (!snapshot || !activeUser) return null;

  const metrics = getDashboardMetrics(snapshot);
  const { kpi, damagedCards, totalAssetValuation } = metrics;
  const opnameToday = getTodayOpnameSummary(snapshot);
  // Update 3 Des 2026 12:03: Card 1 = Mutasi Aset Terakhir hari ini, Card 3 = Suplier Masuk Terakhir hari ini
  const assetMutation = getTodayAssetMutation(snapshot);
  const supplierToday = getTodaySupplierArrivals(snapshot);

  const activeInstance = currentProject
    ? getCurrentProjectInstance(snapshot, currentProject.project_id)
    : null;

  const projectReqs =
    currentProject && activeInstance
      ? computeProjectRequirementStatuses(snapshot, currentProject, activeInstance.progress_master_id)
      : [];
  // Update 4 Des 2026: jumlah kebutuhan tidak diisi lagi → ringkasan = jenis barang yang belum ada di proyek
  const reqMissingCount = projectReqs.filter((r) => r.urgency_status === 'URGENT').length;
  const canSend = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);

  return (
    <div className="flex flex-col gap-6">
      {/* SECTION 1: GRID 2x2 KPI CARDS (Full-area clickable w-full h-full + ↗ arrow top-right) */}
      <section aria-label="Ringkasan KPI Pergudangan">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {/* Card 1 (Kiri Atas) — Update 3 Des 2026 12:03: Mutasi Aset Terakhir hari ini → pop-up Detail Surat Jalan */}
          <button
            type="button"
            disabled={!assetMutation.batch}
            onClick={() => setShowLatestBatch(true)}
            className="group relative flex h-full w-full cursor-pointer flex-col items-start gap-1.5 rounded-card border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md disabled:cursor-default disabled:hover:border-slate-200 disabled:hover:shadow-sm sm:p-5"
          >
            {assetMutation.batch && (
              <ArrowUpRight
                aria-hidden="true"
                className="absolute right-3.5 top-3.5 h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-blue-600 sm:right-4 sm:top-4"
              />
            )}
            <div className="grid h-10 w-10 place-items-center rounded-control bg-blue-100 text-blue-700">
              <Truck className="h-5 w-5" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {assetMutation.units} Unit
            </h2>
            <h5 className="line-clamp-2 text-xs font-semibold text-slate-700" title={assetMutation.names}>
              {assetMutation.batch ? assetMutation.names : 'Belum ada mutasi hari ini'}
            </h5>
            <h5 className="text-[0.6875rem] font-medium text-slate-400">
              {assetMutation.batch ? `last update ${formatShortDate(assetMutation.batch.created_at)}` : 'last update -'}
            </h5>
            <p className="mt-0.5 text-xs font-bold text-slate-700 sm:text-sm">
              Mutasi Aset Terakhir
            </p>
          </button>

          {/* Card 2 (Kanan Atas) — Update 3 Des 2026 12:03: Material Opname Terakhir (tukar posisi dengan card lama no. 2) → Riwayat Opname (filter Hari Ini) */}
          <Link
            href="/riwayat-opname?range=today"
            className="group relative flex h-full w-full cursor-pointer flex-col items-start gap-1.5 rounded-card border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-emerald-400 hover:shadow-md sm:p-5"
          >
            <ArrowUpRight
              aria-hidden="true"
              className="absolute right-3.5 top-3.5 h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-emerald-600 sm:right-4 sm:top-4"
            />
            <div className="grid h-10 w-10 place-items-center rounded-control bg-emerald-100 text-emerald-700">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {opnameToday.materialCount} Material
            </h2>
            <h5 className="text-xs font-medium text-slate-500">
              {opnameToday.opnameCount} opname hari ini
            </h5>
            <h5 className="text-[0.6875rem] font-medium text-slate-400">
              last update {opnameToday.lastAt ? formatShortDate(opnameToday.lastAt) : '-'}
            </h5>
            <p className="mt-0.5 text-xs font-bold text-slate-700 sm:text-sm">
              Material Opname Terakhir
            </p>
          </Link>

          {/* Card 3 (Kiri Bawah) — Update 3 Des 2026 12:03: Suplier Masuk Terakhir hari ini (unit aset + jenis material) → pop-up per suplier */}
          <button
            type="button"
            disabled={supplierToday.batches.length === 0}
            onClick={() => setShowSupplier(true)}
            className="group relative flex h-full w-full cursor-pointer flex-col items-start gap-1.5 rounded-card border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-amber-400 hover:shadow-md disabled:cursor-default disabled:hover:border-slate-200 disabled:hover:shadow-sm sm:p-5"
          >
            {supplierToday.batches.length > 0 && (
              <ArrowUpRight
                aria-hidden="true"
                className="absolute right-3.5 top-3.5 h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-amber-600 sm:right-4 sm:top-4"
              />
            )}
            <div className="grid h-10 w-10 place-items-center rounded-control bg-amber-100 text-amber-700">
              <PackageCheck className="h-5 w-5" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {supplierToday.count} Unit
            </h2>
            <h5 className="line-clamp-2 text-xs font-semibold text-slate-700">
              {supplierToday.batches.length === 0
                ? 'Belum ada barang datang hari ini'
                : supplierToday.groups.length === 1
                ? supplierToday.groups[0].supplier
                : `${supplierToday.groups.length} suplier`}
            </h5>
            <h5 className="text-[0.6875rem] font-medium text-slate-400">
              {supplierToday.lastAt ? `last update ${formatShortDate(supplierToday.lastAt)}` : 'last update -'}
            </h5>
            <p className="mt-0.5 text-xs font-bold text-slate-700 sm:text-sm">
              Suplier Masuk Terakhir
            </p>
          </button>

          {/* Card 4 (Kanan Bawah): Klik -> /aset filter Rusak */}
          <Link
            href="/aset?filter=Rusak"
            className="group relative flex h-full w-full cursor-pointer flex-col items-start gap-1.5 rounded-card border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-red-400 hover:shadow-md sm:p-5"
          >
            <ArrowUpRight
              aria-hidden="true"
              className="absolute right-3.5 top-3.5 h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-red-600 sm:right-4 sm:top-4"
            />
            <div className="grid h-10 w-10 place-items-center rounded-control bg-red-100 text-red-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {kpi.totalDamagedPcs} Biji
            </h2>
            <h5 className="text-xs font-medium text-slate-500">
              last update {formatShortDate(kpi.lastDamagedDate)}
            </h5>
            <p className="mt-0.5 text-xs font-bold text-slate-700 sm:text-sm">Barang rusak</p>
          </Link>
        </div>
      </section>

      {/* Notulen 6: notifikasi Menunggu Cross-Check Bongkar Muat + peringatan selisih untuk OWNER */}
      <CrosscheckPanel snapshot={snapshot} activeUser={activeUser} notify={notify} onDone={reload} compact />
      {isOwnerLike(activeUser.role) && getOpenDiscrepancies(snapshot).length > 0 && (
        <Link
          href="/mutasi-barang?tab=crosscheck"
          className="flex items-center justify-between gap-2 rounded-card border border-red-300 bg-red-50 p-4 text-sm shadow-sm hover:bg-red-100"
        >
          <span className="font-bold text-red-900">
            ⚠ {getOpenDiscrepancies(snapshot).length} Laporan Selisih Bongkar Muat perlu ditindaklanjuti (klaim ke supplier / sopir)
          </span>
          <ArrowUpRight className="h-5 w-5 text-red-700" />
        </Link>
      )}

      {/* SECTION 2: BARANG YANG SEGERA DIBUTUHKAN */}
      <section aria-labelledby="sec-needs-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 id="sec-needs-heading" className="text-lg font-bold text-slate-900 sm:text-xl">
            Barang yang dibutuhkan
          </h1>
        </div>

        {/* Action Tabs Proyek Aktif */}
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Pilih proyek aktif">
          {visibleProjects.map((proj) => {
            const active = currentProject?.project_id === proj.project_id;
            const inst = getCurrentProjectInstance(snapshot, proj.project_id);
            const urgentCount = inst
              ? computeProjectRequirementStatuses(snapshot, proj, inst.progress_master_id).filter(
                  (r) => r.urgency_status === 'URGENT'
                ).length
              : 0;

            return (
              <button
                key={proj.project_id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedProjectId(proj.project_id)}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition ${
                  active
                    ? 'border-slate-900 bg-brand text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{proj.project_name}</span>
                {urgentCount > 0 && (
                  <span className="rounded-full bg-red-600 px-2 py-0.5 text-[0.6875rem] font-bold text-white">
                    {urgentCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Dynamic Stage & Deduplicated Needs Table */}
        <div className="overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm">
          {!currentProject || !activeInstance ? (
            <div className="p-6 text-center text-sm text-slate-500">
              Tidak ada Progres Kerja aktif pada proyek ini.
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                    <span className="text-sm font-bold text-slate-900">
                      Fase {activeInstance.sequence_order}: {activeInstance.progress_name}
                      {phaseFloorSuffix(snapshot, activeInstance.progress_master_id, activeInstance.project_id)}
                    </span>
                  </div>
                  <span className="pl-4.5 text-xs font-medium text-slate-500">
                    Target: {formatShortDate(activeInstance.due_date)}
                  </span>
                </div>
                {/* Notulen 7: total KUANTITAS barang dibutuhkan (bukan nominal rupiah) + tombol Kirim Barang
                    melebar penuh di HP (w-full sm:w-auto) */}
                <div className="flex w-full flex-col gap-2.5 sm:ml-auto sm:w-auto sm:flex-row sm:items-center">
                  <div className="flex items-baseline justify-between gap-2 leading-tight sm:block sm:text-right">
                    <div className="text-[0.625rem] font-bold uppercase tracking-wide text-slate-400">Belum ada di proyek</div>
                    <div className="text-sm font-bold text-slate-900">
                      {reqMissingCount.toLocaleString('id-ID')} barang
                      <span className="ml-1 text-xs font-semibold text-slate-500">(dari {projectReqs.length} jenis)</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canSend}
                    onClick={() => setPickSource(true)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-control bg-primary px-3.5 py-1.5 text-sm font-semibold text-primary-fg shadow-sm hover:bg-primary-hover disabled:opacity-50 sm:w-auto"
                  >
                    <Truck className="h-4 w-4" /> Kirim Barang
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-white text-xs font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">No</th>
                      <th className="px-4 py-3">Nama Barang</th>
                      <th className="px-4 py-3">Ukuran</th>
                      <th className="px-4 py-3">Di Proyek</th>
                      <th className="px-4 py-3">Status Urgensi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {projectReqs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                          Fase ini tidak memiliki kebutuhan alat/material tambahan.
                        </td>
                      </tr>
                    ) : (
                      projectReqs.map((req, idx) => (
                        <tr key={req.key} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-medium text-slate-600">{idx + 1}</td>
                          <td className="px-4 py-3 font-bold text-slate-900">
                            {req.item_name}
                            {req.sources.length > 1 && (
                              <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-[0.625rem] font-bold text-blue-700">
                                Digabung ({req.sources.length} sumber)
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{req.item_size}</td>
                          <td className="px-4 py-3 font-semibold text-slate-800">
                            {req.qty_at_project > 0 ? 'Sudah ada' : 'Belum ada'}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                                req.urgency_status === 'URGENT'
                                  ? 'bg-red-50 text-red-700'
                                  : req.urgency_status === 'TERSEDIA_DI_PROYEK'
                                  ? 'bg-blue-50 text-blue-700'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {formatUrgencyLabel(req.urgency_status)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>

      {/* SECTION 3: BARANG RUSAK (HORIZONTAL SCROLL CARDS) */}
      <section aria-labelledby="sec-damaged-heading" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h1 id="sec-damaged-heading" className="text-lg font-bold text-slate-900 sm:text-xl">
            Barang rusak
          </h1>
          <span className="text-xs font-semibold text-slate-500">{damagedCards.length} item</span>
        </div>

        <div className="flex snap-x gap-3 overflow-x-auto pb-2">
          {damagedCards.length === 0 ? (
            <div className="w-full rounded-card border border-dashed border-slate-300 bg-white p-5 text-center text-sm text-slate-500">
              Tidak ada barang rusak saat ini.
            </div>
          ) : (
            damagedCards.map((card) => (
              <article
                key={card.id}
                className="relative flex w-64 shrink-0 snap-start flex-col items-start gap-1 rounded-card border border-slate-200/60 bg-white p-4 pr-14 text-left shadow-sm"
              >
                {/* Notulen 8: outline tipis 4 sisi, judul = nama barang, keterangan kerusakan di bawahnya, ikon foto kanan atas */}
                <button
                  type="button"
                  title="Lihat foto"
                  aria-label={`Foto ${card.itemName}`}
                  onClick={() =>
                    setPhotoCard({
                      title: card.itemName,
                      photo: card.photo,
                      subtitle: card.damageTitle,
                      media: card.damagePhoto
                        ? { category: 'FOTO_RUSAK', table: 'asset_units', recordId: card.id, column: 'damage_photo_url' }
                        : null,
                    })
                  }
                  className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-control border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  <ImageIcon className="h-4 w-4" />
                </button>
                <h2 className="text-base font-bold leading-snug text-slate-900">{card.itemName}</h2>
                <p className="text-xs font-semibold text-red-700">{card.damageTitle}</p>
                {card.pendingRepair && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">Menunggu ACC Servis</span>
                )}
                <h5 className="mt-1 text-xs font-medium text-slate-500">
                  last update {formatShortDate(card.lastUpdate)}
                </h5>
                <p className="text-xs font-bold text-slate-700">
                  Jumlah barang keluar: {card.qtyDamaged} {card.unit}
                </p>
              </article>
            ))
          )}
        </div>
      </section>

      {photoCard && (
        <PhotoPopup photo={photoCard.photo} title={photoCard.title} subtitle={photoCard.subtitle} media={photoCard.media} onClose={() => setPhotoCard(null)} />
      )}

      {/* OWNER VALUATION SUMMARY (hanya unit Sehat/Aktif) */}
      {isOwnerLike(activeUser.role) && (
        <section className="rounded-card bg-brand p-4 text-white shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-control bg-amber-500/20 text-primary">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-400">
                  Total Valuasi Aset Sehat / Aktif (Owner)
                </div>
                <div className="text-xl font-bold text-primary">
                  {formatRupiah(totalAssetValuation)}
                </div>
              </div>
            </div>
            {/* Notulen 11: outline tanpa background, garis & teks warna Gradasi 2; selebar penuh di HP */}
            <Link
              href="/proyek"
              className="gk-outline-grad inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-control bg-transparent px-4 py-2 text-sm font-semibold md:w-auto"
            >
              Kelola Proyek <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      )}
      {pickSource && currentProject && (
        <SourcePickerDialog
          snapshot={snapshot}
          project={currentProject}
          onClose={() => setPickSource(false)}
          onConfirm={(src) => {
            setPickSource(false);
            router.push(buildAutofillUrl(currentProject, src));
          }}
        />
      )}
      {showLatestBatch && (
        <BatchDetailModal batch={assetMutation.batch} onClose={() => setShowLatestBatch(false)} />
      )}
      {showSupplier && (
        <SupplierArrivalsModal
          groups={supplierToday.groups}
          assetUnits={supplierToday.assetUnits}
          materialKinds={supplierToday.materialKinds}
          onClose={() => setShowSupplier(false)}
        />
      )}
    </div>
  );
}
