'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Plus, QrCode, History, Edit3, ArrowUpDown, X, Eye, Layers, MapPin, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, SlidersHorizontal, ArrowRight } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { QrStickerModal } from '@/components/QrStickerModal';
import { MaterialFormModal } from '@/components/MaterialFormModal';
import {
  describeStockLocation,
  formatPcsBreakdown,
  formatRupiah,
  formatShortDate,
  getBaseUnitLabel,
  getMaterialAvailableTotal,
  getMaterialTrxRoute,
  getWarehouses,
  MATERIAL_TRX_LABEL,
  getProjectMaterialBalance,
  getProjectName,
  getStockEntryDate,
  getUserName,
  getWarehouseBatchesInOrder,
  isBatchNew,
  isWarehouseLocation,
  getRunningTasksForMaterial,
  performProjectOpname,
  performStockOpname,
} from '@/lib/inventoryEngine';
import type { MaterialRecord, MaterialStock, ProjectRecord } from '@/types/database';
import { NumberInput } from '@/components/ui/number-input';
import { DetailChevronLink } from '@/components/Notulen9Shared';

type SortOption = 'asc' | 'desc' | 'newest' | 'oldest' | 'price_high' | 'price_low';

/** Notulen 5: jumlah biji di atas, rincian kemasan "(1 Box · 2 Pack)" di bawahnya (abu-abu, tidak tebal). */
function QtyStack({ mat, qty, className = '' }: { mat: MaterialRecord; qty: number; className?: string }) {
  const text = formatPcsBreakdown(mat, qty);
  const idx = text.indexOf(' (');
  const main = idx >= 0 ? text.slice(0, idx) : text;
  const sub = idx >= 0 ? text.slice(idx + 1) : '';
  return (
    <span className={`flex shrink-0 flex-col items-end text-right ${className}`}>
      <strong className="text-slate-900">{main}</strong>
      {sub && <span className="text-[0.6875rem] font-normal text-slate-500">{sub}</span>}
    </span>
  );
}

export default function MaterialPage() {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'Semua' | 'Ada Sisa Proyek' | 'Stok Baru' | 'FIFO' | 'Stok Menipis'>('Semua');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const [qrTarget, setQrTarget] = useState<MaterialRecord | null>(null);
  const [ledgerMat, setLedgerMat] = useState<MaterialRecord | null>(null);
  const [detailMat, setDetailMat] = useState<MaterialRecord | null>(null);
  const [opnameStock, setOpnameStock] = useState<{ stock: MaterialStock; mat: MaterialRecord } | null>(null);
  const [opnameQty, setOpnameQty] = useState(0);
  const [opnameNotes, setOpnameNotes] = useState('');
  // Opname material di proyek (dari menu Detail) — wajib pilih task berjalan
  const [projOpname, setProjOpname] = useState<{ project: ProjectRecord; mat: MaterialRecord; current: number } | null>(null);
  const [projOpnameQty, setProjOpnameQty] = useState(0);
  const [projOpnameTask, setProjOpnameTask] = useState('');
  const [projOpnameNotes, setProjOpnameNotes] = useState('');
  const [opnameBusy, setOpnameBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editMat, setEditMat] = useState<MaterialRecord | null>(null);

  if (!snapshot || !activeUser) return null;

  const canEdit = ['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role);
  const nowMs = Date.now();

  const filtered = snapshot.materials
    .filter((m) => !m.is_archived)
    .filter((m) => {
      const stocks = snapshot.material_stocks.filter((s) => s.material_id === m.material_id);
      const totalAvail = getMaterialAvailableTotal(m.material_id, snapshot.material_stocks);
      const sisaTotal = stocks
        .filter((s) => s.stock_source === 'SISA_PROYEK')
        .reduce((sum, s) => sum + s.qty_available, 0);
      const isLow = m.min_stock_alert > 0 && totalAvail <= m.min_stock_alert;
      const hasNew = stocks.some((s) => isBatchNew(s, nowMs));

      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        m.material_id.toLowerCase().includes(q) ||
        m.material_name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        (m.factory_code || '').toLowerCase().includes(q) ||
        (m.color_motif || '').toLowerCase().includes(q);
      const matchFilter =
        filter === 'Semua' ||
        (filter === 'Stok Menipis' && isLow) ||
        (filter === 'Stok Baru' && hasNew) ||
        (filter === 'FIFO' && Boolean(m.is_fifo)) ||
        (filter === 'Ada Sisa Proyek' && sisaTotal > 0);

      return matchSearch && matchFilter;
    })
    .sort((a, b) => {
      if (sortBy === 'asc') return a.material_name.localeCompare(b.material_name);
      if (sortBy === 'desc') return b.material_name.localeCompare(a.material_name);
      if (sortBy === 'oldest') return a.updated_at.localeCompare(b.updated_at);
      if (sortBy === 'price_high') return b.harga_beli_terakhir - a.harga_beli_terakhir;
      if (sortBy === 'price_low') return a.harga_beli_terakhir - b.harga_beli_terakhir;
      return b.updated_at.localeCompare(a.updated_at);
    });

  const openOpname = (s: MaterialStock, m: MaterialRecord) => {
    setOpnameStock({ stock: s, mat: m });
    setOpnameQty(s.qty_available);
    setOpnameNotes('');
  };

  const openProjectOpname = (project: ProjectRecord, m: MaterialRecord, current: number) => {
    const tasks = getRunningTasksForMaterial(snapshot, project.project_id, m.material_id);
    setProjOpname({ project, mat: m, current });
    setProjOpnameQty(current);
    setProjOpnameTask(tasks.length === 1 ? tasks[0].checklist.checklist_id : '');
    setProjOpnameNotes('');
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Master Material & Batch Stok</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Setiap penambahan tercatat sebagai batch (Tanggal Masuk, Harga, Toko/Supplier). Material FIFO dipotong dari batch terlama.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setEditMat(null);
              setFormOpen(true);
            }}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-control bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover md:w-auto"
          >
            <Plus className="h-4 w-4" /> Tambah Material
          </button>
        )}
      </div>

      {/* Notulen 8.1: Baris 1 Search (w-full) → Baris 2 Filter (scroll horizontal di HP) → Baris 3 Sort (w-full di HP) */}
      <div className="flex flex-col gap-2.5">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari kode (KRM-RMN-KIH097), nama, kode pabrik, motif..."
          className="h-11 min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-3.5 text-sm"
        />
        <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto whitespace-nowrap px-3 md:mx-0 md:flex-wrap md:px-0">
          {(['Semua', 'Stok Baru', 'FIFO', 'Ada Sisa Proyek', 'Stok Menipis'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`min-h-[40px] shrink-0 rounded-full border px-3.5 text-xs font-bold ${
                filter === f ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
        <div className="flex w-full items-center gap-1 rounded-control border border-slate-300 bg-white pl-2.5 md:w-auto md:self-start">
          <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <select
            aria-label="Urutkan material"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="w-full flex-1 border-0 bg-transparent text-sm font-medium md:w-auto"
          >
            <option value="newest">Urutkan: Terbaru</option>
            <option value="oldest">Urutkan: Terlama</option>
            <option value="asc">Urutkan: Nama A-Z</option>
            <option value="desc">Urutkan: Nama Z-A</option>
            <option value="price_high">Urutkan: Harga Tertinggi</option>
            <option value="price_low">Urutkan: Harga Terendah</option>
          </select>
        </div>
      </div>

      {/* Material Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {filtered.map((m) => {
          const stocks = snapshot.material_stocks.filter((s) => s.material_id === m.material_id);
          const totalAvail = getMaterialAvailableTotal(m.material_id, snapshot.material_stocks);
          const batches = getWarehouseBatchesInOrder(m.material_id, snapshot.material_stocks, Boolean(m.is_fifo));
          // Batch Masuk Suplier / retur yang masih "Dalam Perjalanan": stok baru masuk (dan bisa di-Opname)
          // setelah Cross-Check Bongkar Muat. Ditampilkan supaya tidak terlihat seperti barang hilang.
          const transitBatches = stocks.filter(
            (s) => Number(s.qty_in_transit || 0) > 0 && isWarehouseLocation(s.location_name)
          );
          const transitTotal = transitBatches.reduce((sum, s) => sum + Number(s.qty_in_transit || 0), 0);
          const isLow = m.min_stock_alert > 0 && totalAvail <= m.min_stock_alert;
          const hasNew = stocks.some((s) => isBatchNew(s, nowMs));
          const baseUnit = getBaseUnitLabel(m);
          const projectCount = snapshot.projects.filter(
            (p) => getProjectMaterialBalance(snapshot, p.project_id, m.material_id) > 0
          ).length;
          // Notulen 9: nama satuan tingkat 2/3 dari Master Skala Satuan (data lama: Pack/Biji)
          const convText =
            m.packs_per_box > 1 && m.pcs_per_pack > 1
              ? `1 ${m.purchase_unit} = ${m.packs_per_box} ${m.level_2_unit || 'Pack'} × ${m.pcs_per_pack} ${baseUnit}`
              : m.packs_per_box > 1 || m.pcs_per_pack > 1
              ? `1 ${m.purchase_unit} = ${m.packs_per_box * m.pcs_per_pack} ${baseUnit}`
              : `Satuan: ${m.purchase_unit}${m.custom_conversion_note ? ` (${m.custom_conversion_note})` : ''}`;

          return (
            <article
              key={m.material_id}
              className="flex flex-col justify-between gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-3">
                    {m.motif_photo_url && (
                      <img
                        src={m.motif_photo_url}
                        alt={`Motif ${m.material_name}`}
                        className="h-12 w-12 shrink-0 rounded-control border object-cover"
                      />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
                          {m.material_id}
                        </span>
                        {hasNew && (
                          <span className="rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-0.5 text-[0.6875rem] font-medium text-sky-700 dark:text-sky-300">
                            Stok Baru
                          </span>
                        )}
                        {m.is_fifo && (
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                            FIFO
                          </span>
                        )}
                        {isLow && (
                          <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                            Stok Menipis
                          </span>
                        )}
                      </div>
                      <h2 className="mt-1.5 text-base font-bold text-slate-900">{m.material_name}</h2>
                      <div className="text-xs text-slate-500">
                        {m.size} · {m.category}
                        {m.factory_code ? ` · Kode ${m.factory_code}` : ''}
                        {m.color_motif ? ` · ${m.color_motif}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Stiker QR ${m.material_id}`}
                      onClick={() => setQrTarget(m)}
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-control border border-slate-200 text-slate-700"
                    >
                      <QrCode className="h-5 w-5" />
                    </button>
                    {/* Notulen 9: panah kanan → /detail-barang/[id] */}
                    <DetailChevronLink id={m.material_id} label={m.material_name} className="h-10 w-10" />
                  </div>
                </div>

                <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[0.6875rem] font-bold uppercase text-slate-500">Stok Gudang</span>
                    <strong className={`text-sm font-bold ${isLow ? 'text-red-700' : 'text-slate-900'}`}>
                      {formatPcsBreakdown(m, totalAvail)}
                    </strong>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {convText} · Harga terakhir: {formatRupiah(m.harga_beli_terakhir)} / {m.purchase_unit}
                    {projectCount > 0 ? ` · Tersebar di ${projectCount} proyek` : ''}
                  </div>
                  {transitTotal > 0 && (
                    <div className="mt-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
                      +{formatPcsBreakdown(m, transitTotal)} dalam perjalanan (menunggu Cross-Check)
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  {batches.slice(0, 3).map((s, idx) => (
                    <div
                      key={s.stock_id}
                      className={`flex items-center justify-between gap-2 rounded-control border px-3 py-2 text-xs ${
                        s.stock_source === 'SISA_PROYEK' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[0.625rem] font-bold ${
                              s.stock_source === 'SISA_PROYEK' ? 'bg-amber-200 text-amber-950' : 'bg-slate-200 text-slate-800'
                            }`}
                          >
                            {s.stock_source === 'SISA_PROYEK' ? 'SISA PROYEK' : 'BATCH'} · Masuk {formatShortDate(getStockEntryDate(s))}
                          </span>
                          {m.is_fifo && idx === 0 && (
                            <span className="rounded bg-violet-600 px-1.5 py-0.5 text-[0.625rem] font-bold text-white">
                              Ambil duluan
                            </span>
                          )}
                          {isBatchNew(s, nowMs) && (
                            <span className="rounded border border-sky-500/20 bg-sky-500/10 px-1.5 py-0.5 text-[0.625rem] font-medium text-sky-700 dark:text-sky-300">Stok Baru</span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-slate-600">
                          {s.stock_source === 'SISA_PROYEK' && s.origin_project_id
                            ? `${getProjectName(snapshot, s.origin_project_id)} · `
                            : ''}
                          {describeStockLocation(s)}
                          {s.supplier_name ? ` · ${s.supplier_name}` : ''}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <strong className="block text-slate-900">{formatPcsBreakdown(m, s.qty_available)}</strong>
                        {canEdit && (
                          <button type="button" onClick={() => openOpname(s, m)} className="font-bold text-blue-700 underline">
                            Opname
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {batches.length > 3 && (
                    <div className="text-[0.6875rem] font-semibold text-slate-500">+{batches.length - 3} batch lain — lihat Detail</div>
                  )}
                  {transitBatches.map((s) => (
                    <div
                      key={s.stock_id}
                      className="flex items-center justify-between gap-2 rounded-control border border-dashed border-amber-300 bg-amber-50 px-3 py-2 text-xs dark:border-amber-500/40 dark:bg-amber-500/10"
                    >
                      <div className="min-w-0">
                        <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[0.625rem] font-bold text-amber-950">
                          DALAM PERJALANAN · Masuk {formatShortDate(getStockEntryDate(s))}
                        </span>
                        <div className="mt-0.5 truncate text-slate-600">
                          {describeStockLocation(s)}
                          {s.supplier_name ? ` · ${s.supplier_name}` : ''}
                          {s.transit_batch_id ? ` · Nota ${s.transit_batch_id}` : ''}
                        </div>
                        <div className="mt-0.5 text-[0.6875rem] text-amber-800 dark:text-amber-300">
                          Opname tersedia setelah Cross-Check Bongkar Muat.
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <strong className="block text-slate-900">{formatPcsBreakdown(m, Number(s.qty_in_transit || 0))}</strong>
                        {canEdit && (
                          <Link href="/mutasi-barang?tab=crosscheck" className="font-bold text-blue-700 underline">
                            Cross-Check
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setDetailMat(m)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="h-3.5 w-3.5" /> Detail
                </button>
                <button
                  type="button"
                  onClick={() => setLedgerMat(m)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
                >
                  <History className="h-3.5 w-3.5" /> Buku Besar
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditMat(m);
                      setFormOpen(true);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {qrTarget && (
        <QrStickerModal
          open={Boolean(qrTarget)}
          onClose={() => setQrTarget(null)}
          code={qrTarget.material_id}
          title={qrTarget.material_name}
          subtitle={`${qrTarget.size}${qrTarget.color_motif ? ` · ${qrTarget.color_motif}` : ''}`}
          location={qrTarget.project_location}
        />
      )}

      {/* Detail Sebaran Stok: tiap gudang + tiap proyek, beserta rincian batch FIFO */}
      {detailMat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setDetailMat(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Detail ${detailMat.material_name}`}
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-card bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b px-5 py-4">
              <div>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                  {detailMat.material_id}
                </span>
                <h2 className="mt-1 text-base font-bold text-slate-900">{detailMat.material_name}</h2>
                <p className="text-xs text-slate-500">
                  {detailMat.size} · {detailMat.category} · {detailMat.is_fifo ? 'Metode FIFO (batch terlama keluar dulu)' : 'Prioritas Sisa Proyek'}
                </p>
              </div>
              <button type="button" onClick={() => setDetailMat(null)} aria-label="Tutup" className="rounded-lg border p-2">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col gap-4 overflow-y-auto p-5 text-xs">
              {(() => {
                const m = detailMat;
                const whRows = getWarehouses(snapshot)
                  .map((w) => ({
                    name: w.warehouse_name,
                    batches: getWarehouseBatchesInOrder(m.material_id, snapshot.material_stocks, Boolean(m.is_fifo), w.warehouse_name),
                    total: getMaterialAvailableTotal(m.material_id, snapshot.material_stocks, w.warehouse_name),
                  }))
                  .filter((r, i) => i === 0 || r.total > 0);
                const projectRows = snapshot.projects
                  .map((p) => ({ p, bal: getProjectMaterialBalance(snapshot, p.project_id, m.material_id) }))
                  .filter(
                    (r) =>
                      r.bal > 0 ||
                      snapshot.material_transactions.some(
                        (t) => t.material_id === m.material_id && t.project_id === r.p.project_id
                      ) ||
                      snapshot.material_stocks.some(
                        (st) => st.material_id === m.material_id && st.location_name === r.p.project_name
                      )
                  );
                return (
                  <>
                    {whRows.map(({ name: whName, batches: wh, total: whTotal }) => (
                    <section key={whName} className="rounded-control border border-slate-200">
                      <div className="flex items-center justify-between gap-2 border-b bg-slate-50 px-3 py-2.5">
                        <span className="inline-flex items-center gap-1 text-sm font-bold text-slate-900">
                          <MapPin className="h-4 w-4 text-primary-ink" /> {whName}
                        </span>
                        <QtyStack mat={m} qty={whTotal} className="text-sm" />
                      </div>
                      {wh.length === 0 ? (
                        <div className="p-3 text-slate-500">Tidak ada stok di {whName}.</div>
                      ) : (
                        <ol className="divide-y">
                          {wh.map((s, idx) => (
                            <li key={s.stock_id} className="flex items-start justify-between gap-2 p-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1 font-bold text-slate-800">
                                  <Layers className="h-3.5 w-3.5 text-slate-400" />
                                  {m.is_fifo ? `FIFO #${idx + 1}` : s.stock_source === 'SISA_PROYEK' ? 'Sisa Proyek' : 'Batch'} · Masuk{' '}
                                  {formatShortDate(getStockEntryDate(s))}
                                  {isBatchNew(s, nowMs) && (
                                    <span className="rounded border border-sky-500/20 bg-sky-500/10 px-1.5 py-0.5 text-[0.625rem] font-medium text-sky-700 dark:text-sky-300">Stok Baru</span>
                                  )}
                                </div>
                                <div className="text-slate-500">
                                  Ambil di: {describeStockLocation(s)}
                                  {s.supplier_name ? ` · Toko: ${s.supplier_name}` : ''}
                                  {s.purchase_price ? ` · ${formatRupiah(s.purchase_price)}/${m.purchase_unit}` : ''}
                                </div>
                              </div>
                              <div className="flex shrink-0 flex-col items-end gap-1">
                                <QtyStack mat={m} qty={s.qty_available} />
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => openOpname(s, m)}
                                    className="inline-flex min-h-[32px] items-center gap-1 rounded-control border border-slate-300 bg-white px-2.5 text-[0.6875rem] font-bold text-slate-700 hover:bg-slate-50"
                                  >
                                    <SlidersHorizontal className="h-3.5 w-3.5" /> Opname
                                  </button>
                                )}
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}
                    </section>
                    ))}
                    {projectRows.length === 0 ? (
                      <div className="rounded-control border border-dashed p-3 text-center text-slate-500">
                        Belum ada stok material ini di proyek mana pun.
                      </div>
                    ) : (
                      projectRows.map(({ p, bal }) => {
                        const outs = snapshot.material_transactions
                          .filter(
                            (t) =>
                              t.material_id === m.material_id &&
                              t.project_id === p.project_id &&
                              (t.trx_type === 'KELUAR_PROYEK' || t.trx_type === 'MASUK_SUPPLIER' || t.trx_type === 'OPNAME_PROYEK')
                          )
                          .sort((a, b) => b.created_at.localeCompare(a.created_at));
                        return (
                          <section key={p.project_id} className="rounded-control border border-slate-200">
                            <div className="flex items-center justify-between gap-2 border-b bg-slate-50 px-3 py-2.5">
                              <span className="inline-flex items-center gap-1 text-sm font-bold text-slate-900">
                                <MapPin className="h-4 w-4 text-blue-600" /> {p.project_name}
                              </span>
                              <div className="flex shrink-0 flex-col items-end gap-1">
                                <QtyStack mat={m} qty={bal} className="text-sm" />
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => openProjectOpname(p, m, bal)}
                                    className="inline-flex min-h-[32px] items-center gap-1 rounded-control border border-slate-300 bg-white px-2.5 text-[0.6875rem] font-bold text-slate-700 hover:bg-slate-50"
                                  >
                                    <SlidersHorizontal className="h-3.5 w-3.5" /> Opname
                                  </button>
                                )}
                              </div>
                            </div>
                            <ul className="divide-y">
                              {outs.slice(0, 6).map((t) => {
                                const st = snapshot.material_stocks.find((x) => x.stock_id === t.stock_id);
                                return (
                                  <li key={t.trx_id} className="flex justify-between gap-2 p-3">
                                    <span className="text-slate-600">
                                      {formatShortDate(t.created_at)} ·{' '}
                                      {t.trx_type === 'OPNAME_PROYEK'
                                        ? `Opname${t.task_name ? ` · Task ${t.task_name}` : ''}`
                                        : t.trx_type === 'KELUAR_PROYEK'
                                        ? 'Kirim Barang ke Proyek'
                                        : 'Masuk langsung'}
                                      {st && t.trx_type !== 'OPNAME_PROYEK' ? ` · dari batch masuk ${formatShortDate(getStockEntryDate(st))}` : ''}
                                    </span>
                                    {t.trx_type === 'OPNAME_PROYEK' ? (
                                      <strong className={Number(t.quantity) < 0 ? 'text-red-700' : 'text-emerald-700'}>
                                        {Number(t.quantity) < 0 ? '−' : '+'}
                                        {Math.abs(Number(t.quantity))} {getBaseUnitLabel(m)}
                                      </strong>
                                    ) : (
                                      <QtyStack mat={m} qty={Math.abs(t.quantity)} />
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          </section>
                        );
                      })
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Ledger Modal */}
      {ledgerMat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setLedgerMat(null)}>
          <div
            role="dialog"
            aria-modal="true"
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-card bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">Buku Besar: {ledgerMat.material_name}</h2>
              <button type="button" onClick={() => setLedgerMat(null)} className="rounded-lg border p-2">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col gap-2.5 overflow-y-auto p-5 text-xs">
              {snapshot.material_transactions
                .filter((t) => t.material_id === ledgerMat.material_id)
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .map((t) => {
                  const route = getMaterialTrxRoute(snapshot, t);
                  const qty = Number(t.quantity);
                  const isSupplier = t.trx_type === 'MASUK_SUPPLIER';
                  const perBase = Number(t.unit_price || 0);
                  const totalPrice = Math.round(perBase * Math.abs(qty));
                  const Icon =
                    t.trx_type === 'PENYESUAIAN_OPNAME' || t.trx_type === 'OPNAME_PROYEK'
                      ? SlidersHorizontal
                      : t.trx_type === 'TRANSFER_GUDANG'
                      ? ArrowLeftRight
                      : qty >= 0 && t.trx_type !== 'KELUAR_PROYEK'
                      ? ArrowDownLeft
                      : ArrowUpRight;
                  const iconTone =
                    t.trx_type === 'PENYESUAIAN_OPNAME' || t.trx_type === 'OPNAME_PROYEK'
                      ? 'bg-slate-200 text-slate-700'
                      : t.trx_type === 'TRANSFER_GUDANG'
                      ? 'bg-violet-100 text-violet-700'
                      : t.trx_type === 'KELUAR_PROYEK'
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-emerald-100 text-emerald-700';
                  return (
                    <div key={t.trx_id} className="flex items-start gap-3 rounded-control border bg-slate-50 p-3">
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${iconTone}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                          <span className="font-bold text-slate-900">{MATERIAL_TRX_LABEL[t.trx_type] || t.trx_type}</span>
                          <span className="inline-flex min-w-0 items-center gap-1 text-[0.6875rem] font-semibold text-slate-600">
                            <span className="truncate">{route.from}</span>
                            <ArrowRight className="h-3 w-3 shrink-0" />
                            <span className="truncate">{route.to}</span>
                          </span>
                        </div>
                        <div className="mt-1 flex items-end justify-between gap-2">
                          <div>
                            <div className="text-lg font-bold leading-tight text-slate-900">
                              {qty > 0 && t.trx_type !== 'KELUAR_PROYEK' ? '+' : ''}
                              {qty} {getBaseUnitLabel(ledgerMat)}
                            </div>
                            <div className="text-slate-500">
                              {formatShortDate(t.created_at)} · PIC: {getUserName(snapshot, t.pic_user_id)}
                            </div>
                          </div>
                          {isSupplier && perBase > 0 && (
                            <div className="text-right">
                              <div className="text-sm font-bold text-slate-900">{formatRupiah(totalPrice)}</div>
                              <div className="text-[0.6875rem] text-slate-500">
                                {formatRupiah(perBase)} / {getBaseUnitLabel(ledgerMat)}
                              </div>
                            </div>
                          )}
                        </div>
                        {t.notes && <div className="mt-1 text-slate-600">{t.notes}</div>}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Opname Modal */}
      {opnameStock && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setOpnameStock(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (opnameBusy) return;
              setOpnameBusy(true);
              try {
                await performStockOpname(snapshot, {
                  stock_id: opnameStock.stock.stock_id,
                  physical_qty: opnameQty,
                  notes: opnameNotes,
                });
                setOpnameStock(null);
                notify('Penyesuaian stok opname tersimpan.', 'success');
                await reload();
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Opname gagal disimpan.', 'error');
              } finally {
                setOpnameBusy(false);
              }
            }}
            className="flex w-full max-w-sm flex-col gap-3 rounded-card bg-white p-5 shadow-2xl text-xs"
          >
            <h2 className="text-base font-bold text-slate-900">Stok Opname: {opnameStock.mat.material_name}</h2>
            <p className="text-slate-500">
              {describeStockLocation(opnameStock.stock)} · Stok sistem {formatPcsBreakdown(opnameStock.mat, opnameStock.stock.qty_available)}
            </p>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Jumlah Fisik ({getBaseUnitLabel(opnameStock.mat)})
              <NumberInput
                min={0}
                value={opnameQty}
                onChange={(e) => setOpnameQty(Number(e.target.value))}
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
              />
            </label>
            <input
              type="text"
              value={opnameNotes}
              onChange={(e) => setOpnameNotes(e.target.value)}
              placeholder="Catatan opname..."
              className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpnameStock(null)} className="rounded-control border px-4 py-2 font-bold">
                Batal
              </button>
              <button type="submit" className="rounded-control bg-primary px-4 py-2 font-bold text-primary-fg">
                Simpan Opname
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Opname Material di Proyek — wajib terkait task berjalan yang memakai material ini */}
      {projOpname &&
        (() => {
          const { project, mat, current } = projOpname;
          const tasks = getRunningTasksForMaterial(snapshot, project.project_id, mat.material_id);
          const diff = projOpnameQty - current;
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setProjOpname(null)}>
              <form
                onClick={(e) => e.stopPropagation()}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (opnameBusy) return;
                  setOpnameBusy(true);
                  try {
                    await performProjectOpname(snapshot, {
                      project_id: project.project_id,
                      material_id: mat.material_id,
                      physical_qty: projOpnameQty,
                      task_checklist_id: projOpnameTask,
                      notes: projOpnameNotes,
                    });
                    setProjOpname(null);
                    notify(`Opname ${mat.material_name} di ${project.project_name} tersimpan.`, 'success');
                    await reload();
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Opname gagal disimpan.', 'error');
                  } finally {
                    setOpnameBusy(false);
                  }
                }}
                className="flex max-h-[calc(100dvh-2rem)] w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-xs shadow-2xl"
              >
                <h2 className="text-base font-bold text-slate-900">Opname Proyek: {mat.material_name}</h2>
                <p className="text-slate-500">
                  {project.project_name} · Stok sistem {formatPcsBreakdown(mat, current)}
                </p>
                {tasks.length === 0 ? (
                  <div className="rounded-control border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                    Belum ada task berjalan di {project.project_name} yang memakai {mat.material_name}. Opname material di
                    proyek harus terkait task yang sedang berjalan (fase progres aktif). Tambahkan {mat.material_name} ke
                    kebutuhan material di Master Task, lalu pastikan fase task tersebut sedang berjalan di proyek ini.
                  </div>
                ) : (
                  <fieldset className="flex flex-col gap-1.5">
                    <legend className="mb-1 font-bold text-slate-700">Task berjalan yang memakai material ini</legend>
                    {tasks.map(({ checklist, instance }) => (
                      <label
                        key={checklist.checklist_id}
                        className={`flex min-h-[42px] cursor-pointer items-center gap-2 rounded-control border px-3 py-2 ${
                          projOpnameTask === checklist.checklist_id ? 'border-primary bg-primary/10' : 'border-slate-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="proj-opname-task"
                          checked={projOpnameTask === checklist.checklist_id}
                          onChange={() => setProjOpnameTask(checklist.checklist_id)}
                        />
                        <span className="min-w-0">
                          <span className="block font-bold text-slate-900">{checklist.task_name}</span>
                          <span className="block text-slate-500">
                            {instance.progress_name}
                            {checklist.is_done ? ' · sudah dicentang selesai' : ''}
                          </span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}
                <label className="flex flex-col gap-1 font-bold text-slate-700">
                  Jumlah Fisik di Proyek ({getBaseUnitLabel(mat)})
                  <NumberInput
                    min={0}
                    value={projOpnameQty}
                    onChange={(e) => setProjOpnameQty(Number(e.target.value))}
                    className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
                  />
                </label>
                {diff !== 0 && (
                  <p className={diff < 0 ? 'font-semibold text-red-700' : 'font-semibold text-emerald-700'}>
                    Selisih {diff < 0 ? '−' : '+'}
                    {Math.abs(diff)} {getBaseUnitLabel(mat)} {diff < 0 ? '(terpakai / berkurang)' : '(lebih dari catatan)'}
                  </p>
                )}
                <input
                  type="text"
                  value={projOpnameNotes}
                  onChange={(e) => setProjOpnameNotes(e.target.value)}
                  placeholder="Catatan opname..."
                  className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setProjOpname(null)} className="rounded-control border px-4 py-2 font-bold">
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={tasks.length === 0 || !projOpnameTask || diff === 0 || opnameBusy}
                    className="rounded-control bg-primary px-4 py-2 font-bold text-primary-fg disabled:opacity-50"
                  >
                    Simpan Opname
                  </button>
                </div>
              </form>
            </div>
          );
        })()}

      <MaterialFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditMat(null);
        }}
        editMaterial={editMat}
      />
    </div>
  );
}
