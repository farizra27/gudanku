'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, QrCode, History, Edit3, ArrowUpDown, X, BookOpen, Layers, MapPin, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, SlidersHorizontal, ArrowRight, Image as ImageIcon } from 'lucide-react';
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
import type { AreaBasis, MaterialRecord, MaterialStock, OpnameRoomEntry, ProjectRecord } from '@/types/database';
import { OpnameRoomPicker, type PickedRoom } from '@/components/RoomTools';
import {
  AREA_BASIS_OPTIONS,
  areaUnit,
  basisUsesRooms,
  describeRoomEntries,
  formatUsageRate,
  getMaterialReturnSuggestion,
  getMaterialUsageRates,
  returnHref,
  roomAreaFor,
  setTaskAreaBasis,
} from '@/lib/roomEngine';
import { NumberInput } from '@/components/ui/number-input';
import { ActionMenu } from '@/components/ActionMenu';
import { isOpnameTaskRuleOn, performProjectOpnameManualTask, setOpnameTaskRule } from '@/lib/notulen11Engine';
import { MaterialPhotoModal } from '@/components/Notulen10Shared';
import { detailHref } from '@/lib/notulen9Engine';
import { SearchInput } from '@/components/ui/search-input';
import {
  buildOpnameUsageSentence,
  findTaskMasterByName,
  getLastProjectMaterialChange,
  getProjectOpnameBlockReason,
  searchTaskMasters,
} from '@/lib/opnameUsage';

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

/** "12,5" / "12.5" → 12.5 (kosong / tidak valid → 0). */
function parseDec(v: string): number {
  const n = Number(String(v || '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function formatArea(n: number): string {
  return (Math.round(n * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });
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
  // Notulen 11: Nama Task manual saat aturan "wajib task berjalan" di-OFF-kan
  const [projOpnameManualTask, setProjOpnameManualTask] = useState('');
  // Update 2 Des 2026: luas area yang dikerjakan (P x L) — database untuk RaB.Ku
  const [projAreaL, setProjAreaL] = useState('');
  const [projAreaW, setProjAreaW] = useState('');
  const [ruleBusy, setRuleBusy] = useState(false);
  const [projTaskFocus, setProjTaskFocus] = useState(false);
  // PR Master Ruangan: dasar hitung luas (null = ikut Master Task) + ruangan yang dikerjakan
  const [projBasis, setProjBasis] = useState<AreaBasis | null>(null);
  const [projRooms, setProjRooms] = useState<PickedRoom[]>([]);
  const [opnameBusy, setOpnameBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editMat, setEditMat] = useState<MaterialRecord | null>(null);
  const [photoMat, setPhotoMat] = useState<MaterialRecord | null>(null);
  const router = useRouter();

  if (!snapshot || !activeUser) return null;

  const canEdit = ['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role);
  const nowMs = Date.now();

  // Notulen 10: filter dipakai juga untuk hitungan chip "Nama Filter · Jumlah"
  type MatFilter = typeof filter;
  const MAT_FILTERS: MatFilter[] = ['Semua', 'Stok Baru', 'FIFO', 'Ada Sisa Proyek', 'Stok Menipis'];
  const matchesFilter = (m: MaterialRecord, f: MatFilter) => {
    if (f === 'Semua') return true;
    const stocks = snapshot.material_stocks.filter((s) => s.material_id === m.material_id);
    if (f === 'Stok Menipis') {
      const totalAvail = getMaterialAvailableTotal(m.material_id, snapshot.material_stocks);
      return m.min_stock_alert > 0 && totalAvail <= m.min_stock_alert;
    }
    if (f === 'Stok Baru') return stocks.some((s) => isBatchNew(s, nowMs));
    if (f === 'FIFO') return Boolean(m.is_fifo);
    return stocks.filter((s) => s.stock_source === 'SISA_PROYEK').reduce((sum, s) => sum + s.qty_available, 0) > 0;
  };
  const q = search.toLowerCase();
  const matchesSearch = (m: MaterialRecord) =>
    !q ||
    m.material_id.toLowerCase().includes(q) ||
    m.material_name.toLowerCase().includes(q) ||
    m.category.toLowerCase().includes(q) ||
    (m.factory_code || '').toLowerCase().includes(q) ||
    (m.color_motif || '').toLowerCase().includes(q);
  const activeMaterials = snapshot.materials.filter((m) => !m.is_archived);
  const filterCounts = Object.fromEntries(
    MAT_FILTERS.map((f) => [f, activeMaterials.filter((m) => matchesFilter(m, f)).length])
  ) as Record<MatFilter, number>;

  const filtered = activeMaterials
    .filter((m) => matchesSearch(m) && matchesFilter(m, filter))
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
    setProjOpnameManualTask('');
    setProjAreaL('');
    setProjAreaW('');
    setProjBasis(null);
    setProjRooms([]);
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
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="Cari kode (KRM-RMN-KIH097), nama, kode pabrik, motif..."
          className="h-11 min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-3.5 text-sm"
        />
        <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto whitespace-nowrap px-3 md:mx-0 md:flex-wrap md:px-0">
          {MAT_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`min-h-[40px] shrink-0 rounded-full border px-3.5 text-xs font-bold ${
                filter === f ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {f} · {filterCounts[f]}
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
          const projectBalances = snapshot.projects
            .map((p) => getProjectMaterialBalance(snapshot, p.project_id, m.material_id))
            .filter((bal) => bal > 0);
          const projectCount = projectBalances.length;
          const projectTotal = projectBalances.reduce((sum, bal) => sum + bal, 0);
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
              role="link"
              tabIndex={0}
              aria-label={`Buka Detail Material ${m.material_name}`}
              onClick={() => router.push(detailHref(m.material_id))}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  router.push(detailHref(m.material_id));
                }
              }}
              className="flex cursor-pointer flex-col justify-between gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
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
                  {/* Notulen 10: kanan atas = ikon Gambar (seragam card SKU Master Aset) + menu hamburger */}
                  <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      title="Foto Material"
                      aria-label={`Foto ${m.material_name}`}
                      onClick={() => setPhotoMat(m)}
                      className="grid h-9 w-9 place-items-center rounded-control border border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                      <ImageIcon className="h-4 w-4" />
                    </button>
                    <ActionMenu
                      label={`Menu ${m.material_name}`}
                      items={[
                        // Notulen 11: Buku Besar pindah ke urutan teratas menu & berganti nama "Riwayat Mutasi"
                        { label: 'Riwayat Mutasi', icon: <History />, onSelect: () => setLedgerMat(m) },
                        { label: 'Foto Material', icon: <ImageIcon />, onSelect: () => setPhotoMat(m) },
                        {
                          label: 'Edit Material',
                          icon: <Edit3 />,
                          hidden: !canEdit,
                          onSelect: () => {
                            setEditMat(m);
                            setFormOpen(true);
                          },
                        },
                      ]}
                    />
                  </div>
                </div>

                {/* Notulen 10: Total Stok (semua gudang + semua proyek) tepat di bawah nama, latar abu-abu */}
                <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[0.6875rem] font-bold uppercase text-slate-500">Total Stok</span>
                    <strong className={`text-sm font-bold ${isLow ? 'text-red-700' : 'text-slate-900'}`}>
                      {formatPcsBreakdown(m, totalAvail + projectTotal)}
                    </strong>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {convText} · Harga terakhir: {formatRupiah(m.harga_beli_terakhir)} / {m.purchase_unit}
                  </div>
                  {transitTotal > 0 && (
                    <div className="mt-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
                      +{formatPcsBreakdown(m, transitTotal)} dalam perjalanan (menunggu Cross-Check)
                    </div>
                  )}
                </div>

                {/* Notulen 10: Stok Gudang (atas) & Stok Proyek (bawah) dalam 1 container tanpa background */}
                <div className="flex flex-col rounded-control border border-slate-200 text-xs">
                  <div className="flex items-baseline justify-between gap-2 px-3 py-2.5">
                    <span className="font-bold text-slate-600">Stok Gudang</span>
                    <strong className="text-slate-900">{formatPcsBreakdown(m, totalAvail)}</strong>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 border-t border-slate-200 px-3 py-2.5">
                    <span className="font-bold text-slate-600">
                      Stok Proyek{projectCount > 0 ? <span className="font-medium text-slate-500"> · {projectCount} proyek</span> : null}
                    </span>
                    <strong className="text-slate-900">{formatPcsBreakdown(m, projectTotal)}</strong>
                  </div>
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
                          <button type="button" onClick={(e) => { e.stopPropagation(); openOpname(s, m); }} className="font-bold text-blue-700 underline">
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
                          <Link href="/mutasi-barang?tab=crosscheck" onClick={(e) => e.stopPropagation()} className="font-bold text-blue-700 underline">
                            Cross-Check
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Notulen 10/11: Detail Stok (ikon buku) di kiri, QR Code pojok kanan bawah tanpa outline.
                  Buku Besar → menu hamburger "Riwayat Mutasi". */}
              <div className="flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setDetailMat(m)}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <BookOpen className="h-3.5 w-3.5" /> Detail Stok
                  </button>
                </div>
                <button
                  type="button"
                  title="QR Code"
                  aria-label={`Stiker QR ${m.material_id}`}
                  onClick={() => setQrTarget(m)}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-control border-0 bg-transparent text-slate-700 hover:text-slate-950"
                >
                  <QrCode className="h-8 w-8" />
                </button>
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
            aria-label={`Detail Stok ${detailMat.material_name}`}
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
                            <li key={s.stock_id} className="flex flex-col gap-2 p-3">
                              {/* Notulen 10: judul + jumlah di atas, tombol Opname di bawahnya (w-full di HP) */}
                              <div className="flex items-start justify-between gap-2">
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
                                <QtyStack mat={m} qty={s.qty_available} />
                              </div>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => openOpname(s, m)}
                                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1 rounded-control border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:w-auto sm:self-end"
                                >
                                  <SlidersHorizontal className="h-3.5 w-3.5" /> Opname
                                </button>
                              )}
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
                            <div className="flex flex-col gap-2 border-b bg-slate-50 px-3 py-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <span className="inline-flex items-center gap-1 text-sm font-bold text-slate-900">
                                  <MapPin className="h-4 w-4 text-blue-600" /> {p.project_name}
                                </span>
                                <QtyStack mat={m} qty={bal} className="text-sm" />
                              </div>
                              {/* Notulen 10: tombol Opname di bawah judul & jumlah (w-full di HP) */}
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => openProjectOpname(p, m, bal)}
                                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1 rounded-control border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:w-auto sm:self-end"
                                >
                                  <SlidersHorizontal className="h-3.5 w-3.5" /> Opname
                                </button>
                              )}
                            </div>
                            {(() => {
                              const sug = getMaterialReturnSuggestion(snapshot, p, m.material_id);
                              return sug ? (
                                <div className="flex flex-col gap-1.5 border-b border-amber-200 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                                  <span className="font-semibold">
                                    Saran retur: {sug.message} Sisa {formatPcsBreakdown(m, sug.qty)}.
                                  </span>
                                  {canEdit && (
                                    <Link href={returnHref(p)} className="self-start font-bold underline">
                                      Buat Retur ke Gudang
                                    </Link>
                                  )}
                                </div>
                              ) : null;
                            })()}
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
                                      {t.usage_note && <span className="mt-0.5 block text-[0.6875rem] italic text-slate-500">{t.usage_note}</span>}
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
              <h2 className="text-base font-bold text-slate-900">Riwayat Mutasi: {ledgerMat.material_name}</h2>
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
          const ruleOn = isOpnameTaskRuleOn(snapshot);
          const useManual = !ruleOn && !projOpnameTask;
          const canSubmit = ruleOn ? tasks.length > 0 && Boolean(projOpnameTask) : Boolean(projOpnameTask) || projOpnameManualTask.trim().length >= 3;
          // Update 2 Des 2026: alasan tombol Simpan belum aktif selalu ditampilkan (sebelumnya abu-abu tanpa pesan)
          const qtyBlock = getProjectOpnameBlockReason(current, projOpnameQty);
          const taskBlock = canSubmit
            ? null
            : ruleOn
            ? tasks.length > 0
              ? 'Pilih task berjalan yang memakai material ini.'
              : null
            : 'Isi atau cari Nama Task yang sedang dikerjakan (minimal 3 huruf).';
          const blockReason = taskBlock || qtyBlock;
          const chosenRunning = tasks.find((t) => t.checklist.checklist_id === projOpnameTask);
          const chosenTaskName = chosenRunning ? chosenRunning.checklist.task_name : projOpnameManualTask.trim();
          const lastChange = getLastProjectMaterialChange(snapshot, project.project_id, mat.material_id);
          const masterMatch = !ruleOn ? findTaskMasterByName(snapshot, projOpnameManualTask) : undefined;
          // PR Master Ruangan: dasar hitung luas dari Master Task (bisa diganti untuk opname ini)
          const chosenTaskMaster = chosenRunning
            ? snapshot.task_masters.find((t) => t.task_master_id === chosenRunning.checklist.task_master_id)
            : masterMatch;
          const basis: AreaBasis = projBasis || chosenTaskMaster?.area_basis || 'MANUAL';
          const roomEntries: OpnameRoomEntry[] = basisUsesRooms(basis)
            ? projRooms
                .map((pr) => {
                  const room = (snapshot.project_rooms || []).find((r) => r.project_room_id === pr.project_room_id);
                  return room
                    ? { project_room_id: room.project_room_id, room_name: room.room_name, sides: pr.sides, area: roomAreaFor(room, basis, pr.sides) }
                    : null;
                })
                .filter((x): x is OpnameRoomEntry => Boolean(x))
            : [];
          const extraArea = basis === 'LUAS_TANAH' ? 0 : basis === 'METER_LARI' ? parseDec(projAreaL) : parseDec(projAreaL) * parseDec(projAreaW);
          const areaM2 =
            basis === 'LUAS_TANAH'
              ? Number(project.land_area_m2 || 0)
              : roomEntries.reduce((sum, r) => sum + r.area, 0) + extraArea;
          const roomsText = describeRoomEntries(roomEntries);
          const usageSentence =
            diff < 0 && chosenTaskName ? buildOpnameUsageSentence(mat, -diff, chosenTaskName, areaM2, { basis, roomsText }) : '';
          const work = { basis, rooms: roomEntries, total: areaM2 };
          const usageRates = getMaterialUsageRates(snapshot, mat.material_id).filter(
            (r) => !chosenTaskMaster || r.task_master_id === chosenTaskMaster.task_master_id
          );
          const isOwner = activeUser?.role === 'OWNER';
          const taskSuggestions =
            !ruleOn && projTaskFocus && !masterMatch ? searchTaskMasters(snapshot, projOpnameManualTask) : [];
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setProjOpname(null)}>
              <form
                onClick={(e) => e.stopPropagation()}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (opnameBusy) return;
                  setOpnameBusy(true);
                  try {
                    if (useManual) {
                      const res = await performProjectOpnameManualTask(snapshot, {
                        project_id: project.project_id,
                        material_id: mat.material_id,
                        physical_qty: projOpnameQty,
                        manual_task_name: projOpnameManualTask,
                        notes: projOpnameNotes,
                        area: basis === 'MANUAL' ? { length: parseDec(projAreaL), width: parseDec(projAreaW) } : null,
                        usage_note: usageSentence,
                        work,
                      });
                      // OWNER: task baru / task tanpa Dasar Hitung Luas ikut menyimpan dasar hitung yang dipakai
                      if (isOwner && !masterMatch?.area_basis && basis !== 'MANUAL') {
                        await setTaskAreaBasis(snapshot, res.taskMasterId, basis).catch(() => undefined);
                      }
                      setProjOpname(null);
                      notify(
                        `Opname ${mat.material_name} di ${project.project_name} tersimpan · task "${projOpnameManualTask.trim()}" ${
                          res.createdTask ? 'disimpan ke Master Task (Input Manual)' : 'sudah ada di Master Task'
                        }.`,
                        'success'
                      );
                    } else {
                      await performProjectOpname(snapshot, {
                        project_id: project.project_id,
                        material_id: mat.material_id,
                        physical_qty: projOpnameQty,
                        task_checklist_id: projOpnameTask,
                        notes: projOpnameNotes,
                        area: basis === 'MANUAL' ? { length: parseDec(projAreaL), width: parseDec(projAreaW) } : null,
                        usage_note: usageSentence,
                        work,
                      });
                      if (isOwner && chosenTaskMaster && !chosenTaskMaster.area_basis && basis !== 'MANUAL') {
                        await setTaskAreaBasis(snapshot, chosenTaskMaster.task_master_id, basis).catch(() => undefined);
                      }
                      setProjOpname(null);
                      notify(`Opname ${mat.material_name} di ${project.project_name} tersimpan.`, 'success');
                    }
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
                  {project.project_name}
                </p>
                {/* Update 2 Des 2026: card Jumlah Stok Material Terakhir */}
                <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
                  <span className="block text-[0.625rem] font-bold uppercase tracking-wide text-slate-500">Jumlah Stok Material Terakhir</span>
                  <span className="mt-0.5 block text-lg font-bold text-slate-900">{formatPcsBreakdown(mat, current)}</span>
                  <span className="block text-[0.625rem] font-medium text-slate-500">
                    {lastChange ? `Perubahan terakhir ${formatShortDate(lastChange.created_at)}` : 'Belum ada riwayat di proyek ini'}
                  </span>
                </div>
                {/* Notulen 11: Toggle ON/OFF aturan "Opname hanya bila material punya task & task sedang berjalan" */}
                <div className="flex items-center justify-between gap-3 rounded-control border border-slate-200 bg-slate-50 p-2.5">
                  <span className="min-w-0 text-[0.6875rem] font-semibold text-slate-700">
                    Aturan: opname hanya bila material punya task yang sedang berjalan
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={ruleOn}
                    aria-label="Aturan opname wajib task berjalan"
                    disabled={!canEdit || ruleBusy}
                    onClick={async () => {
                      setRuleBusy(true);
                      try {
                        await setOpnameTaskRule(snapshot, !ruleOn);
                        notify(`Aturan opname task berjalan ${ruleOn ? 'OFF — boleh isi Nama Task manual' : 'ON'}.`, 'info');
                        await reload();
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'Gagal mengubah aturan', 'error');
                      } finally {
                        setRuleBusy(false);
                      }
                    }}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-0 transition disabled:opacity-50 ${
                      ruleOn ? 'bg-primary' : 'bg-slate-300'
                    }`}
                  >
                    <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${ruleOn ? 'translate-x-6' : 'translate-x-1'}`} />
                    <span className="sr-only">{ruleOn ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
                {!ruleOn && (
                  <div className="relative flex flex-col gap-1 font-bold text-slate-700">
                    <label htmlFor="opname-task-input">Nama Task yang sedang dikerjakan (ketik atau cari Master Task)</label>
                    <input
                      id="opname-task-input"
                      type="text"
                      autoComplete="off"
                      value={projOpnameManualTask}
                      onFocus={() => setProjTaskFocus(true)}
                      onBlur={() => setTimeout(() => setProjTaskFocus(false), 150)}
                      onChange={(e) => {
                        setProjOpnameManualTask(e.target.value);
                        setProjTaskFocus(true);
                        if (e.target.value) setProjOpnameTask('');
                      }}
                      placeholder={`Misal: Pasang ${mat.material_name}`}
                      className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm font-medium"
                    />
                    {taskSuggestions.length > 0 && (
                      <ul className="absolute left-0 right-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-control border border-slate-200 bg-white shadow-lg">
                        {taskSuggestions.map((t) => (
                          <li key={t.task_master_id}>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setProjOpnameManualTask(t.task_name);
                                setProjOpnameTask('');
                                setProjTaskFocus(false);
                              }}
                              className="flex min-h-[42px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50"
                            >
                              <span className="min-w-0 font-bold text-slate-900">{t.task_name}</span>
                              <span className="shrink-0 text-[0.625rem] font-semibold text-slate-500">
                                {t.is_manual_opname_input ? 'Input Manual' : 'Master Task'}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <span className="text-[0.625rem] font-medium text-slate-500">
                      {masterMatch
                        ? `Terhubung ke Master Task "${masterMatch.task_name}"${masterMatch.is_manual_opname_input ? ' (Input Manual)' : ''}.`
                        : projOpnameManualTask.trim().length >= 3
                        ? 'Task baru: otomatis masuk Master Task (filter Input Manual) beserta waktu inputnya.'
                        : 'Ketik untuk mencari task di Master Task. Bila tidak ada yang cocok, nama yang diketik disimpan sebagai task baru.'}
                    </span>
                  </div>
                )}
                {!ruleOn && tasks.length === 0 ? null : tasks.length === 0 ? (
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
                          onChange={() => {
                            setProjOpnameTask(checklist.checklist_id);
                            setProjOpnameManualTask('');
                          }}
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
                {/* PR Master Ruangan: Dasar Hitung Luas + ruangan yang dikerjakan + area tambahan (P x L) */}
                <div className="flex flex-col gap-2 rounded-control border border-slate-200 p-2.5">
                  <div className="flex flex-col gap-1">
                    <span className="font-bold text-slate-700">Dasar Hitung Luas</span>
                    <div className="flex flex-wrap gap-1">
                      {AREA_BASIS_OPTIONS.map((o) => (
                        <button
                          key={o.value}
                          type="button"
                          title={o.hint}
                          onClick={() => setProjBasis(o.value)}
                          className={`min-h-[34px] rounded-full border px-2.5 text-[0.6875rem] font-bold ${
                            basis === o.value ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-300 bg-white text-slate-600'
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                    <span className="text-[0.625rem] font-medium text-slate-500">
                      {AREA_BASIS_OPTIONS.find((o) => o.value === basis)?.hint}
                      {chosenTaskMaster?.area_basis
                        ? projBasis && projBasis !== chosenTaskMaster.area_basis
                          ? ' · diganti khusus opname ini'
                          : ' · dari Master Task'
                        : chosenTaskMaster && isOwner && basis !== 'MANUAL'
                        ? ' · akan disimpan ke Master Task'
                        : ''}
                    </span>
                  </div>
                  {basisUsesRooms(basis) && (
                    <OpnameRoomPicker project={project} basis={basis} value={projRooms} onChange={setProjRooms} canEdit={canEdit} />
                  )}
                  {basis === 'LUAS_TANAH' ? (
                    <p className="rounded-control bg-slate-100 p-2 font-semibold text-slate-800">
                      Luas tanah {project.project_name}:{' '}
                      {project.land_area_m2 ? `${formatArea(Number(project.land_area_m2))} m²` : 'belum diisi di Detail Proyek'}
                    </p>
                  ) : (
                    <div className="flex flex-col gap-1">
                      <span className="font-bold text-slate-700">
                        {basis === 'MANUAL'
                          ? 'Luas area dikerjakan (opsional)'
                          : basis === 'METER_LARI'
                          ? 'Panjang tambahan di luar ruangan (opsional)'
                          : 'Area tambahan di luar ruangan (opsional)'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label="Panjang (m)"
                          placeholder="P (m)"
                          value={projAreaL}
                          onChange={(e) => setProjAreaL(e.target.value.replace(/[^0-9.,]/g, ''))}
                          className="min-h-[44px] w-0 min-w-0 flex-1 rounded-control border border-slate-300 px-3 text-sm font-medium"
                        />
                        {basis !== 'METER_LARI' && (
                          <>
                            <span className="font-bold text-slate-500">×</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label="Lebar (m)"
                              placeholder="L (m)"
                              value={projAreaW}
                              onChange={(e) => setProjAreaW(e.target.value.replace(/[^0-9.,]/g, ''))}
                              className="min-h-[44px] w-0 min-w-0 flex-1 rounded-control border border-slate-300 px-3 text-sm font-medium"
                            />
                          </>
                        )}
                        <span className="shrink-0 rounded-control bg-slate-100 px-2.5 py-2 text-sm font-bold text-slate-900">
                          = {formatArea(extraArea)} {areaUnit(basis)}
                        </span>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 rounded-control bg-slate-900 px-3 py-2 text-white dark:bg-slate-700">
                    <span className="font-semibold">Total {basis === 'METER_LARI' ? 'panjang' : 'luas'} dikerjakan</span>
                    <strong className="text-sm">
                      {formatArea(areaM2)} {areaUnit(basis)}
                    </strong>
                  </div>
                  {usageRates.length > 0 && (
                    <span className="text-[0.625rem] font-medium text-slate-500">
                      Rata-rata pemakaian sebelumnya:{' '}
                      {usageRates
                        .slice(0, 2)
                        .map((r) => `${formatUsageRate(snapshot, mat.material_id, r)} (${r.task_name}, ${r.count}x opname)`)
                        .join(' · ')}
                    </span>
                  )}
                </div>
                <label className="flex flex-col gap-1 font-bold text-slate-700">
                  Stok Setelah Task Dilakukan ({getBaseUnitLabel(mat)})
                  <NumberInput
                    min={0}
                    decimals={2}
                    value={projOpnameQty}
                    onChange={(e) => setProjOpnameQty(Number(e.target.value))}
                    className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
                  />
                </label>
                {usageSentence && (
                  <p className="rounded-control border border-emerald-300 bg-emerald-50 p-2.5 font-semibold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
                    {usageSentence}
                  </p>
                )}
                <input
                  type="text"
                  value={projOpnameNotes}
                  onChange={(e) => setProjOpnameNotes(e.target.value)}
                  placeholder="Catatan opname..."
                  className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
                />
                {blockReason && (
                  <p role="status" className="rounded-control border border-amber-300 bg-amber-50 p-2.5 font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                    {blockReason}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setProjOpname(null)} className="rounded-control border px-4 py-2 font-bold">
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={!canSubmit || Boolean(qtyBlock) || opnameBusy}
                    className="rounded-control bg-primary px-4 py-2 font-bold text-primary-fg disabled:opacity-50"
                  >
                    Simpan Opname
                  </button>
                </div>
              </form>
            </div>
          );
        })()}

      {photoMat && (
        <MaterialPhotoModal
          material={snapshot.materials.find((x) => x.material_id === photoMat.material_id) || photoMat}
          canEdit={canEdit}
          onClose={() => setPhotoMat(null)}
        />
      )}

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
