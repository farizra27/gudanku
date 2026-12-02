'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { compressEvidenceFile, formatBytes, type CompressedPhotoResult } from '@/lib/imageCompression';
import {
  Plus,
  QrCode,
  Image as ImageIcon,
  MapPin,
  History,
  Wrench,
  Edit3,
  ArrowUpDown,
  X,
  BookOpen,
  Anchor,
  ShieldAlert,
} from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { QrStickerModal } from '@/components/QrStickerModal';
import { AddAssetModal } from '@/components/AddAssetModal';
import { CategorySelect } from '@/components/CategorySelect';
import { RepairUnitModal, SkuUnitsModal, UnitCard } from '@/components/AssetUnitModals';
import { ActionMenu } from '@/components/ActionMenu';
import { DEFAULT_ASSET_PHOTO } from '@/lib/seedData';
import {
  isPriceVisible,
  canSuperDeleteSku,
  getDefaultWarehouseName,
  isTransitLocation,
  isWarehouseLocation,
  superDeleteSku,
  formatRupiah,
  formatShortDate,
  getSkuAggregateStats,
  getSkuRecentTransferBadge,
  recordUnitDamage,
  requestUnitDisposal,
  updateSkuMasterInfo,
} from '@/lib/inventoryEngine';
import type { AssetRecord } from '@/types/database';
import { NumberInput } from '@/components/ui/number-input';
import { SearchInput } from '@/components/ui/search-input';
import { findSkuBrandMatches } from '@/lib/unitTransferBrand';


type FilterKind = 'Semua' | 'Di Proyek' | 'Di Gudang' | 'Sehat' | 'Baru Tiba' | 'Rusak' | 'Dibuang' | 'Hilang';
type SortOption = 'asc' | 'desc' | 'newest' | 'oldest' | 'price_high' | 'price_low';

const FILTER_OPTIONS: FilterKind[] = ['Semua', 'Di Proyek', 'Di Gudang', 'Sehat', 'Baru Tiba', 'Rusak', 'Dibuang', 'Hilang'];

type SkuStats = ReturnType<typeof getSkuAggregateStats>;

/** Notulen 9: unit yang sesuai filter status (untuk counter tombol filter & angka besar di card SKU). */
function unitsForFilter(stats: SkuStats, f: FilterKind) {
  switch (f) {
    case 'Semua':
      return stats.units;
    case 'Di Proyek':
      return stats.inProjectHealthy;
    case 'Di Gudang':
      return stats.inWarehouseHealthy;
    case 'Sehat':
      return stats.healthyUnits;
    case 'Baru Tiba':
      return stats.newArrivalUnits;
    case 'Rusak':
      return stats.damagedUnits;
    case 'Dibuang':
      return stats.disposedUnits.filter((u) => u.condition_status === 'Dibuang');
    case 'Hilang':
      return stats.disposedUnits.filter((u) => u.condition_status === 'Hilang');
  }
}

/** Angka besar card: filter Rusak/Dibuang/Hilang/… menampilkan jumlah unit sesuai filter, bukan unit Sehat. */
function bigNumberFor(stats: SkuStats, f: FilterKind): { count: number; label: string; tone: string } {
  if (f === 'Semua' || f === 'Sehat') return { count: stats.healthyCount, label: 'Unit Sehat', tone: 'text-emerald-700' };
  const n = unitsForFilter(stats, f).length;
  if (f === 'Rusak') return { count: n, label: 'Unit Rusak', tone: 'text-red-700' };
  if (f === 'Hilang') return { count: n, label: 'Unit Hilang', tone: 'text-red-700' };
  if (f === 'Dibuang') return { count: n, label: 'Unit Dibuang', tone: 'text-slate-700' };
  if (f === 'Baru Tiba') return { count: n, label: 'Unit Baru Tiba', tone: 'text-blue-700' };
  return { count: n, label: `Unit Sehat ${f}`, tone: 'text-emerald-700' };
}

function AsetCatalogContent() {
  const searchParams = useSearchParams();
  const { snapshot, activeUser, reload, notify } = useAppData();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterKind>('Semua');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const [addOpen, setAddOpen] = useState(false);
  const [qrTarget, setQrTarget] = useState<AssetRecord | null>(null);
  const [photoPreviewAsset, setPhotoPreviewAsset] = useState<AssetRecord | null>(null);
  const [historyAsset, setHistoryAsset] = useState<AssetRecord | null>(null);
  const [detailSku, setDetailSku] = useState<AssetRecord | null>(null);
  const [repairSku, setRepairSku] = useState<AssetRecord | null>(null);
  // Notulen 5: Super Delete (arsip SKU ganda tanpa unit Sehat/Rusak), wajib konfirmasi OWNER
  const [superDeleteTarget, setSuperDeleteTarget] = useState<AssetRecord | null>(null);
  const [ownerPassword, setOwnerPassword] = useState('');

  // Edit SKU Modal (WITHOUT Total Unit or Rusak fields!)
  const [editSku, setEditSku] = useState<{
    asset_id: string;
    asset_name: string;
    size: string;
    category: string;
    purchase_date: string;
    purchase_price: number;
    is_project_standby: boolean;
    // Notulen 9: Aset bertipe Set
    is_set: boolean;
    set_contents: string;
  } | null>(null);

  // Catat Rusak Modal: Location -> Specific Unit ID -> Hold at Project vs Transfer to Warehouse
  const [damageModalSku, setDamageModalSku] = useState<AssetRecord | null>(null);
  const [damageLocation, setDamageLocation] = useState(getDefaultWarehouseName());
  const [damageUnitId, setDamageUnitId] = useState('');
  const [damageDetail, setDamageDetail] = useState('');
  const [damagePhoto, setDamagePhoto] = useState<CompressedPhotoResult | null>(null);
  const [damageHandling, setDamageHandling] = useState<'HOLD_AT_PROJECT' | 'TRANSFER_TO_WAREHOUSE'>('TRANSFER_TO_WAREHOUSE');

  // Disposal Modal: Location -> Specific Unit ID -> Dibuang / Hilang
  const [disposeSku, setDisposeSku] = useState<AssetRecord | null>(null);
  const [disposeLocation, setDisposeLocation] = useState(getDefaultWarehouseName());
  const [disposeUnitId, setDisposeUnitId] = useState('');
  const [disposeStatus, setDisposeStatus] = useState<'Dibuang' | 'Hilang'>('Dibuang');
  const [disposeReason, setDisposeReason] = useState('');

  useEffect(() => {
    const f = searchParams.get('filter');
    if (f && (FILTER_OPTIONS as string[]).includes(f)) {
      setStatusFilter(f as FilterKind);
    }
  }, [searchParams]);

  if (!snapshot || !activeUser) return null;

  const canEdit = ['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role);

  const isOwner = activeUser.role === 'OWNER';
  // Update 2 Des 2026: unit yang sudah masuk Unit Set unit lain tidak tampil sendiri di SKU Aset
  // (tampil di card Unit Set pada Detail Unit induknya). SKU yang semua unitnya di dalam set ikut disembunyikan.
  const standaloneUnits = snapshot.asset_units.filter((u) => !u.parent_set_unit_id);
  const enrichedSkus = snapshot.assets
    .filter((sku) => !sku.is_archived)
    .filter(
      (sku) =>
        !snapshot.asset_units.some((u) => u.asset_id === sku.asset_id && u.parent_set_unit_id) ||
        standaloneUnits.some((u) => u.asset_id === sku.asset_id)
    )
    .map((sku) => ({
      sku,
      stats: getSkuAggregateStats(sku, standaloneUnits),
    }));

  const filterCounts = Object.fromEntries(
    FILTER_OPTIONS.map((f) => [f, enrichedSkus.reduce((sum, { stats }) => sum + unitsForFilter(stats, f).length, 0)])
  ) as Record<FilterKind, number>;

  // Update 2 Des 2026 20:52: cari merk unit (misal "Bosch") → tampil SKU-nya (merk tidak memecah SKU)
  const brandMatches = findSkuBrandMatches(snapshot, search);
  const filtered = enrichedSkus
    .filter(({ sku, stats }) => {
      // Notulen 9: hanya SKU yang punya unit dengan status filter aktif
      if (statusFilter !== 'Semua' && unitsForFilter(stats, statusFilter).length === 0) return false;

      const q = search.toLowerCase();
      if (
        q &&
        !sku.asset_id.toLowerCase().includes(q) &&
        !sku.asset_name.toLowerCase().includes(q) &&
        !sku.category.toLowerCase().includes(q) &&
        !stats.locationSummary.toLowerCase().includes(q) &&
        !brandMatches.has(sku.asset_id)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'asc') return a.sku.asset_name.localeCompare(b.sku.asset_name);
      if (sortBy === 'desc') return b.sku.asset_name.localeCompare(a.sku.asset_name);
      if (sortBy === 'oldest') return a.sku.updated_at.localeCompare(b.sku.updated_at);
      if (sortBy === 'price_high') return b.stats.aggregateValuation - a.stats.aggregateValuation;
      if (sortBy === 'price_low') return a.stats.aggregateValuation - b.stats.aggregateValuation;
      return b.sku.updated_at.localeCompare(a.sku.updated_at);
    });

  const locationOptionsForSku = (assetId: string) => {
    const locs = new Set(
      snapshot.asset_units
        .filter((u) => u.asset_id === assetId && u.condition_status === 'Sehat' && !isTransitLocation(u.current_location))
        .map((u) => u.current_location)
    );
    return Array.from(locs);
  };

  const unitsAtSelectedDamageLoc = damageModalSku
    ? snapshot.asset_units.filter(
        (u) =>
          u.asset_id === damageModalSku.asset_id &&
          u.current_location === damageLocation &&
          u.condition_status === 'Sehat'
      )
    : [];

  const unitsAtSelectedDisposeLoc = disposeSku
    ? snapshot.asset_units.filter(
        (u) =>
          u.asset_id === disposeSku.asset_id &&
          u.current_location === disposeLocation &&
          !['Dibuang', 'Hilang'].includes(u.condition_status)
      )
    : [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Master Aset (Katalog SKU)
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Menggabungkan unit berdasarkan Kategori + Nama + Ukuran (warna diabaikan). Valuasi & stok agregat hanya menghitung unit <strong>Sehat</strong>.
          </p>
        </div>
        {/* Update 3 Des 2026: Riwayat Mutasi & Status semua aset, di kiri tombol Tambah Aset */}
        <div className="flex w-full shrink-0 gap-2 md:w-auto">
          <Link
            href="/aset/riwayat-mutasi"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 md:flex-none"
          >
            <History className="h-4 w-4" /> Riwayat Mutasi
          </Link>
          {canEdit && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-control bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover md:flex-none"
            >
              <Plus className="h-4 w-4" /> Tambah Aset
            </button>
          )}
        </div>
      </div>

      {/* Notulen 8.1: Baris 1 Search (w-full) → Baris 2 Filter (scroll horizontal di HP) → Baris 3 Sort (w-full di HP) */}
      <div className="flex flex-col gap-2.5">
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="Cari kode SKU (MSN-TGR-500), nama barang, kategori, lokasi..."
          className="min-h-[42px] w-full rounded-control border border-slate-300 bg-white px-3.5 text-sm"
        />

        <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto whitespace-nowrap px-3 md:mx-0 md:flex-wrap md:px-0">
          {FILTER_OPTIONS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[38px] shrink-0 rounded-full border px-3.5 text-xs font-bold ${
                statusFilter === st
                  ? 'border-slate-900 bg-brand text-white'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {st} · {filterCounts[st]}
            </button>
          ))}
        </div>

        <div className="flex w-full items-center gap-1 rounded-control border border-slate-300 bg-white px-2.5 md:w-auto md:self-start">
          <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <select
            aria-label="Urutkan SKU"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="min-h-[40px] w-full flex-1 border-0 bg-transparent text-xs font-bold md:w-auto"
          >
            <option value="newest">Urutkan: Terbaru</option>
            <option value="oldest">Urutkan: Terlama</option>
            <option value="asc">Urutkan: Nama A-Z</option>
            <option value="desc">Urutkan: Nama Z-A</option>
            <option value="price_high">Urutkan: Valuasi Tertinggi</option>
            <option value="price_low">Urutkan: Valuasi Terendah</option>
          </select>
        </div>
      </div>

      {/* Update 2 Des 2026 12:51: unit di dalam Unit Set ikut dicari — yang ditampilkan card unit induknya */}
      {(() => {
        const q = search.trim().toLowerCase();
        if (!q) return null;
        const parents = Array.from(
          new Set(
            snapshot.asset_units
              .filter((u) => u.parent_set_unit_id && !u.is_archived)
              .filter((u) => {
                const sk = snapshot.assets.find((a) => a.asset_id === u.asset_id);
                return `${sk?.asset_name || ''} ${sk?.size || ''} ${u.unit_id} ${u.serial_number || ''} ${u.brand || ''}`.toLowerCase().includes(q);
              })
              .map((u) => u.parent_set_unit_id as string)
          )
        )
          .map((id) => snapshot.asset_units.find((u) => u.unit_id === id))
          .filter((u): u is NonNullable<typeof u> => Boolean(u));
        if (parents.length === 0) return null;
        return (
          <section aria-label="Ditemukan di Unit Set" className="flex flex-col gap-2">
            <h2 className="text-sm font-bold text-slate-900">Ditemukan di dalam Unit Set ({parents.length} unit induk)</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {parents.map((p) => (
                <UnitCard key={p.unit_id} unit={p} sku={snapshot.assets.find((a) => a.asset_id === p.asset_id) || null} />
              ))}
            </div>
          </section>
        );
      })()}

      {/* SKU Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {filtered.map(({ sku, stats }) => {
          const recentBadge = getSkuRecentTransferBadge(snapshot, sku.asset_id);
          return (
          <article
            key={sku.asset_id}
            className="flex flex-col justify-between gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                      {sku.asset_id}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        stats.derivedStatus === 'Sehat'
                          ? 'bg-emerald-50 text-emerald-700'
                          : stats.derivedStatus === 'Rusak'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {stats.derivedStatus}
                    </span>
                    {sku.is_dummy && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">DUMMY</span>
                    )}
                  </div>
                  <h2 className="mt-1.5 text-base font-bold text-slate-900">{sku.asset_name}</h2>
                  <div className="text-xs text-slate-500">
                    {sku.size} · {sku.category}
                  </div>
                  {brandMatches.has(sku.asset_id) && (
                    <div className="mt-1 inline-flex w-fit rounded-full bg-primary-soft px-2 py-0.5 text-[0.6875rem] font-semibold text-slate-800">
                      Cocok merk: {brandMatches.get(sku.asset_id)!.join(', ')}
                    </div>
                  )}
                </div>

                {/* Notulen 8: kanan atas = ikon Gambar SKU + ikon menu (Riwayat / Edit SKU / Detail) */}
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    title="Gambar SKU"
                    aria-label={`Gambar SKU ${sku.asset_name}`}
                    onClick={() => setPhotoPreviewAsset(sku)}
                    className="grid h-9 w-9 place-items-center rounded-control border border-slate-200 text-slate-600 hover:bg-slate-50"
                  >
                    <ImageIcon className="h-4 w-4" />
                  </button>
                  {/* Notulen 8: Riwayat, Edit SKU & Detail disatukan dalam 1 menu pop-up (ikon hamburger) */}
                  <ActionMenu
                    label={`Menu ${sku.asset_name}`}
                    items={[
                      // Notulen 9: urutan menu Riwayat → Detail → Edit SKU
                      { label: 'Riwayat', icon: <History />, onSelect: () => setHistoryAsset(sku) },
                      { label: 'Detail', icon: <BookOpen />, onSelect: () => setDetailSku(sku) },
                      // Notulen 10: QR Code SKU dipindah ke menu hamburger
                      { label: 'QR Code', icon: <QrCode />, onSelect: () => setQrTarget(sku) },
                      {
                        label: 'Edit SKU',
                        icon: <Edit3 />,
                        hidden: !canEdit,
                        onSelect: () =>
                          setEditSku({
                            asset_id: sku.asset_id,
                            asset_name: sku.asset_name,
                            size: sku.size,
                            category: sku.category,
                            purchase_date: sku.purchase_date,
                            purchase_price: sku.purchase_price,
                            is_project_standby: Boolean(sku.is_project_standby),
                            is_set: Boolean(sku.is_set),
                            set_contents: sku.set_contents || '',
                          }),
                      },
                    ]}
                  />
                </div>
              </div>

              {/* Angka unit Sehat diperbesar. Notulen 10: QR Code SKU dipindah ke menu hamburger. */}
              <div>
              <div className="flex min-w-0 flex-col gap-1.5 text-xs text-slate-500">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  {(() => {
                    const big = bigNumberFor(stats, statusFilter);
                    const showHealthyNote = !['Semua', 'Sehat'].includes(statusFilter);
                    return (
                      <div className="flex flex-wrap items-baseline gap-1.5">
                        <span className={`text-3xl font-bold leading-none ${big.tone}`}>{big.count}</span>
                        <span className="font-bold text-slate-600">{big.label}</span>
                        {showHealthyNote && <span className="text-slate-400">· {stats.healthyCount} Sehat</span>}
                        {!showHealthyNote && stats.damagedCount > 0 && (
                          <span className="font-semibold text-red-600">· {stats.damagedCount} Rusak</span>
                        )}
                        {!showHealthyNote && stats.disposedUnits.length > 0 && (
                          <span className="text-slate-400">· {stats.disposedUnits.length} Dibuang/Hilang</span>
                        )}
                      </div>
                    );
                  })()}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span>Beli terakhir: {formatShortDate(sku.purchase_date)}</span>
                  {sku.is_project_standby && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                      <Anchor className="h-3 w-3" /> Stand-by Proyek
                    </span>
                  )}
                </div>
              </div>
              </div>

              {/* Badge Tujuan Proyek dari unit yang terakhir ditransfer — tampil 24 jam saja */}
              <div className="min-h-[26px] text-xs">
                {recentBadge && (
                  <span className="inline-flex w-fit items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-sm font-semibold text-primary-fg">
                    <MapPin className="h-3.5 w-3.5" /> Tujuan Proyek: {recentBadge.project}
                  </span>
                )}
              </div>
            </div>

            {/* Notulen 8: Valuasi Sehat sejajar tengah dengan tombol Catat Rusak & Dibuang/Hilang */}
            <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {canEdit && (
                <>
                  {stats.healthyCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const locs = locationOptionsForSku(sku.asset_id);
                        const firstLoc = locs[0] || getDefaultWarehouseName();
                        const firstUnit = snapshot.asset_units.find(
                          (u) =>
                            u.asset_id === sku.asset_id &&
                            u.current_location === firstLoc &&
                            u.condition_status === 'Sehat'
                        );
                        setDamageModalSku(sku);
                        setDamageLocation(firstLoc);
                        setDamageUnitId(firstUnit?.unit_id || '');
                        setDamageDetail('');
                        setDamagePhoto(null);
                        setDamageHandling(
                          isWarehouseLocation(firstLoc) ? 'TRANSFER_TO_WAREHOUSE' : 'HOLD_AT_PROJECT'
                        );
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-amber-400 bg-white px-2.5 text-xs font-bold text-slate-900 hover:bg-primary-soft"
                    >
                      <Wrench className="h-3.5 w-3.5 text-primary-ink" /> Catat Rusak
                    </button>
                  )}

                  {stats.damagedUnits.some((u) => !u.repair_pending_id) && (
                    <button
                      type="button"
                      onClick={() => setRepairSku(sku)}
                      className="inline-flex min-h-[38px] items-center rounded-control bg-emerald-100 px-2.5 text-xs font-bold text-emerald-800"
                    >
                      Perbaiki ({stats.damagedUnits.filter((u) => !u.repair_pending_id).length} unit rusak)
                    </button>
                  )}
                  {stats.damagedUnits.some((u) => u.repair_pending_id) && (
                    <button
                      type="button"
                      onClick={() => setDetailSku(sku)}
                      className="inline-flex min-h-[38px] items-center rounded-control bg-amber-50 px-2.5 text-xs font-medium text-amber-700"
                    >
                      Menunggu ACC Servis ({stats.damagedUnits.filter((u) => u.repair_pending_id).length})
                    </button>
                  )}

                  {stats.units.some((u) => !['Dibuang', 'Hilang'].includes(u.condition_status)) && (
                    <button
                      type="button"
                      onClick={() => {
                        const activeUnits = stats.units.filter(
                          (u) => !['Dibuang', 'Hilang'].includes(u.condition_status)
                        );
                        const firstLoc = activeUnits[0]?.current_location || getDefaultWarehouseName();
                        setDisposeSku(sku);
                        setDisposeLocation(firstLoc);
                        setDisposeUnitId(activeUnits[0]?.unit_id || '');
                        setDisposeStatus('Dibuang');
                        setDisposeReason('');
                      }}
                      className="inline-flex min-h-[38px] items-center rounded-control border border-red-400 bg-white px-2.5 text-xs font-bold text-slate-900 hover:bg-red-50"
                    >
                      Dibuang / Hilang
                    </button>
                  )}

                  {/* Update 2 Des 2026 20:58: Super Delete SKU hanya di Settings › Arsip SKU */}
                </>
              )}
            </div>
            <div className="shrink-0 text-right text-xs text-slate-500">
              Valuasi Sehat:
              <div className="text-sm font-bold text-slate-800">{formatRupiah(stats.aggregateValuation)}</div>
            </div>
            </div>
          </article>
          );
        })}
      </div>

      {/* Add Asset Modal */}
      <AddAssetModal open={addOpen} onClose={() => setAddOpen(false)} />
      <SkuUnitsModal sku={detailSku} onClose={() => setDetailSku(null)} />
      <RepairUnitModal sku={repairSku} onClose={() => setRepairSku(null)} />

      {/* Super Delete (arsip, bukan hapus permanen) */}
      {superDeleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await superDeleteSku(snapshot, superDeleteTarget.asset_id, ownerPassword);
                notify(`SKU ${superDeleteTarget.asset_name} (${superDeleteTarget.asset_id}) diarsipkan.`, 'success');
                setSuperDeleteTarget(null);
                await reload();
              } catch (err) {
                notify((err as Error).message, 'error');
              }
            }}
            className="flex w-full max-w-md flex-col gap-3 rounded-card bg-white p-5 text-sm shadow-2xl"
          >
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <ShieldAlert className="h-5 w-5 text-red-600" /> Super Delete SKU
            </h2>
            <p className="text-xs text-slate-600">
              SKU <strong>{superDeleteTarget.asset_name}</strong> ({superDeleteTarget.asset_id}) tidak punya unit Sehat/Rusak dan
              namanya ganda. SKU akan <strong>diarsipkan</strong>: hilang dari Master Aset dan saran Tambah Barang, tetapi riwayat
              tetap tersimpan dan bisa dipulihkan OWNER di Settings › Master Data › Arsip SKU.
            </p>
            {!isOwner && (
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
                Password OWNER (konfirmasi) *
                <input
                  type="password"
                  required
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
                />
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSuperDeleteTarget(null)} className="rounded-control border px-4 py-2 font-bold">
                Batal
              </button>
              <button type="submit" className="rounded-control bg-red-600 px-4 py-2 font-bold text-white">
                {isOwner ? 'Ya, Arsipkan (OWNER)' : 'Konfirmasi & Arsipkan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QR Sticker */}
      {qrTarget && (
        <QrStickerModal
          open={Boolean(qrTarget)}
          onClose={() => setQrTarget(null)}
          code={qrTarget.asset_id}
          title={qrTarget.asset_name}
          subtitle={`${qrTarget.size} · ${qrTarget.category}`}
          location={qrTarget.last_location}
        />
      )}

      {/* Photo Preview Modal */}
      {photoPreviewAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setPhotoPreviewAsset(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-card bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <h2 className="text-sm font-bold text-slate-900">
                Foto Aset: {photoPreviewAsset.asset_name}
              </h2>
              <button type="button" onClick={() => setPhotoPreviewAsset(null)} className="rounded-lg border p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4">
              <img
                src={photoPreviewAsset.photo_url || DEFAULT_ASSET_PHOTO}
                alt={photoPreviewAsset.asset_name}
                className="w-full rounded-control border object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Edit SKU Modal (Tanpa input Total Unit & tanpa input Rusak!) */}
      {editSku && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setEditSku(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await updateSkuMasterInfo(snapshot, {
                  ...editSku,
                  unit_scale_id: editSku.is_set
                    ? snapshot.master_unit_scales.find((x) => x.item_scope === 'ASET' && /set/i.test(x.level_1_unit))?.scale_id || null
                    : null,
                });
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal simpan SKU', 'error');
                return;
              }
              setEditSku(null);
              notify('Info Master SKU berhasil diperbarui.', 'success');
              await reload();
            }}
            className="flex w-full max-w-md flex-col gap-3 rounded-card bg-white p-5 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Edit SKU: {editSku.asset_id}</h2>
              <button type="button" onClick={() => setEditSku(null)} className="rounded-lg border p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Nama Barang *
              <input
                type="text"
                required
                value={editSku.asset_name}
                onChange={(e) => setEditSku({ ...editSku, asset_name: e.target.value })}
                className="min-h-[40px] rounded-control border border-slate-300 px-3 text-sm"
              />
            </label>
            <CategorySelect
              id="edit-sku-cat"
              type="ASET"
              value={editSku.category}
              onChange={(name) => setEditSku({ ...editSku, category: name })}
            />
            <p className="-mt-1 text-[0.6875rem] text-slate-500">
              Mengganti kategori tidak mengubah ID SKU {editSku.asset_id} (stiker QR tetap berlaku).
            </p>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 font-bold text-slate-700">
                Alat Stand-by Proyek
                <select
                  value={editSku.is_project_standby ? 'Ya' : 'Tidak'}
                  onChange={(e) => setEditSku({ ...editSku, is_project_standby: e.target.value === 'Ya' })}
                  className="min-h-[40px] rounded-control border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="Ya">Ya</option>
                  <option value="Tidak">Tidak</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 font-bold text-slate-700">
                Ukuran / Spek *
                <input
                  type="text"
                  required
                  value={editSku.size}
                  onChange={(e) => setEditSku({ ...editSku, size: e.target.value })}
                  className="min-h-[40px] rounded-control border border-slate-300 px-3 text-sm"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 font-bold text-slate-700">
                Tanggal Beli
                <input
                  type="date"
                  value={editSku.purchase_date}
                  onChange={(e) => setEditSku({ ...editSku, purchase_date: e.target.value })}
                  className="min-h-[40px] rounded-control border border-slate-300 px-3 text-sm"
                />
              </label>
              {isPriceVisible() && (
                <label className="flex flex-col gap-1 font-bold text-slate-700">
                  Harga Beli / Unit (Rp)
                  <NumberInput
                    min={0}
                    value={editSku.purchase_price}
                    onChange={(e) => setEditSku({ ...editSku, purchase_price: Number(e.target.value) })}
                    className="min-h-[40px] rounded-control border border-slate-300 px-3 text-sm"
                  />
                </label>
              )}
            </div>
            {/* Notulen 9: satuan Set + Isi Kelengkapan Set */}
            <label className="flex items-center gap-2 font-bold text-slate-700">
              <input
                type="checkbox"
                checked={editSku.is_set}
                onChange={(e) => setEditSku({ ...editSku, is_set: e.target.checked })}
                className="h-4 w-4"
              />
              Satuan Set (1 ID = 1 set lengkap)
            </label>
            {editSku.is_set && (
              <label className="flex flex-col gap-1 font-bold text-slate-700">
                Isi Kelengkapan Set
                <textarea
                  rows={3}
                  value={editSku.set_contents}
                  onChange={(e) => setEditSku({ ...editSku, set_contents: e.target.value })}
                  placeholder="1x Mesin Bor, 2x Baterai, 1x Charger, 1x Box Carrier, 1 Set Mata Bor"
                  className="rounded-control border border-slate-300 px-3 py-2 text-sm font-medium"
                />
              </label>
            )}
            <button type="submit" className="min-h-[44px] rounded-control bg-primary text-sm font-bold text-primary-fg">
              Simpan Perubahan SKU
            </button>
          </form>
        </div>
      )}

      {/* Catat Rusak Modal (Lokasi -> Pilih ID Unit spesifik -> Ditahan di Proyek vs Transfer ke Gudang) */}
      {damageModalSku && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setDamageModalSku(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!damageUnitId) {
                notify('Pilih ID Unit spesifik terlebih dahulu.', 'error');
                return;
              }
              await recordUnitDamage(snapshot, {
                unit_id: damageUnitId,
                damage_detail: damageDetail,
                handling: damageHandling,
                damage_photo_url: damagePhoto?.dataUrl || null,
              });
              setDamageModalSku(null);
              notify(`Unit ${damageUnitId} dicatat Rusak.`, 'success');
              await reload();
            }}
            className="flex w-full max-w-md flex-col gap-3 rounded-card bg-white p-5 shadow-2xl text-xs"
          >
            <h2 className="text-base font-bold text-slate-900">
              Catat Rusak: {damageModalSku.asset_name}
            </h2>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              1. Pilih Lokasi Unit *
              <select
                value={damageLocation}
                onChange={(e) => {
                  const loc = e.target.value;
                  setDamageLocation(loc);
                  const first = snapshot.asset_units.find(
                    (u) =>
                      u.asset_id === damageModalSku.asset_id &&
                      u.current_location === loc &&
                      u.condition_status === 'Sehat'
                  );
                  setDamageUnitId(first?.unit_id || '');
                }}
                className="min-h-[40px] rounded-control border border-slate-300 bg-white px-3 text-sm"
              >
                {locationOptionsForSku(damageModalSku.asset_id).map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 font-bold text-slate-700">
              2. Pilih ID Unit Spesifik *
              <select
                value={damageUnitId}
                onChange={(e) => setDamageUnitId(e.target.value)}
                required
                className="min-h-[40px] rounded-control border border-slate-300 bg-white px-3 font-mono text-sm"
              >
                {unitsAtSelectedDamageLoc.map((u) => (
                  <option key={u.unit_id} value={u.unit_id}>
                    {u.unit_id} (Warna: {u.color})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 font-bold text-slate-700">
              3. Detail Kerusakan *
              <input
                type="text"
                required
                value={damageDetail}
                onChange={(e) => setDamageDetail(e.target.value)}
                placeholder="Misal: Motor Terbakar / Selang Bocor"
                className="min-h-[40px] rounded-control border border-slate-300 px-3 text-sm"
              />
            </label>

            {/* Notulen 8.1: Foto Barang Rusak (opsional) — media non-produk, terhapus 24 jam setelah dilihat Owner */}
            <div className="flex flex-col gap-1.5">
              <span className="font-bold text-slate-700">Foto Kerusakan (opsional)</span>
              <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-control border border-dashed border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <ImageIcon className="h-4 w-4" /> {damagePhoto ? 'Ganti foto' : 'Ambil / pilih foto'}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      setDamagePhoto(await compressEvidenceFile(f));
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Foto gagal diproses', 'error');
                    }
                  }}
                />
              </label>
              {damagePhoto && (
                <div className="flex items-center gap-3 rounded-control border border-emerald-200 bg-emerald-50 p-2 text-xs">
                  <img src={damagePhoto.dataUrl} alt="Foto kerusakan" className="h-10 w-14 rounded object-cover" />
                  <span className="flex-1 font-bold text-emerald-800">Siap ({formatBytes(damagePhoto.compressedBytes)})</span>
                  <button type="button" onClick={() => setDamagePhoto(null)} className="rounded-control px-2 py-1 font-semibold text-red-700">
                    Hapus
                  </button>
                </div>
              )}
            </div>

            {!isWarehouseLocation(damageLocation) && (
              <div className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-slate-50 p-3">
                <span className="font-bold text-slate-700">4. Penanganan Lokasi Unit Rusak:</span>
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="radio"
                    checked={damageHandling === 'HOLD_AT_PROJECT'}
                    onChange={() => setDamageHandling('HOLD_AT_PROJECT')}
                  />
                  Ditahan di Proyek (stok proyek tetap, status jadi Rusak)
                </label>
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="radio"
                    checked={damageHandling === 'TRANSFER_TO_WAREHOUSE'}
                    onChange={() => setDamageHandling('TRANSFER_TO_WAREHOUSE')}
                  />
                  Langsung Ditransfer ke Gudang (pindah ke {getDefaultWarehouseName()})
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDamageModalSku(null)} className="rounded-control border px-4 py-2 font-bold">
                Batal
              </button>
              <button type="submit" className="rounded-control bg-primary px-4 py-2 font-bold text-primary-fg">
                Simpan Kerusakan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Disposal Modal (Lokasi -> ID Unit spesifik -> Dibuang/Hilang) */}
      {disposeSku && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setDisposeSku(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!disposeUnitId) return;
              const res = await requestUnitDisposal(snapshot, {
                unit_id: disposeUnitId,
                requested_status: disposeStatus,
                reason: disposeReason,
              });
              setDisposeSku(null);
              notify(
                res.approval_status === 'APPROVED'
                  ? `Unit ${disposeUnitId} resmi ${disposeStatus} dan dihapus dari Gudang/Proyek.`
                  : `Pengajuan ${disposeStatus} untuk ${disposeUnitId} dikirim ke OWNER.`,
                'success'
              );
              await reload();
            }}
            className="flex w-full max-w-md flex-col gap-3 rounded-card bg-white p-5 shadow-2xl text-xs"
          >
            <h2 className="text-base font-bold text-slate-900">
              Dibuang / Hilang: {disposeSku.asset_name}
            </h2>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Pilih Lokasi *
              <select
                value={disposeLocation}
                onChange={(e) => {
                  const loc = e.target.value;
                  setDisposeLocation(loc);
                  const first = snapshot.asset_units.find(
                    (u) =>
                      u.asset_id === disposeSku.asset_id &&
                      u.current_location === loc &&
                      !['Dibuang', 'Hilang'].includes(u.condition_status)
                  );
                  setDisposeUnitId(first?.unit_id || '');
                }}
                className="min-h-[40px] rounded-control border border-slate-300 bg-white px-3 text-sm"
              >
                {Array.from(
                  new Set(
                    snapshot.asset_units
                      .filter(
                        (u) =>
                          u.asset_id === disposeSku.asset_id &&
                          !['Dibuang', 'Hilang'].includes(u.condition_status) &&
                          !isTransitLocation(u.current_location)
                      )
                      .map((u) => u.current_location)
                  )
                ).map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Pilih ID Unit Spesifik *
              <select
                value={disposeUnitId}
                onChange={(e) => setDisposeUnitId(e.target.value)}
                required
                className="min-h-[40px] rounded-control border border-slate-300 bg-white px-3 font-mono text-sm"
              >
                {unitsAtSelectedDisposeLoc.map((u) => (
                  <option key={u.unit_id} value={u.unit_id}>
                    {u.unit_id} ({u.color} · {u.condition_status})
                  </option>
                ))}
              </select>
            </label>
            <select
              value={disposeStatus}
              onChange={(e) => setDisposeStatus(e.target.value as 'Dibuang' | 'Hilang')}
              className="min-h-[40px] rounded-control border border-slate-300 px-3 text-sm font-bold"
            >
              <option value="Dibuang">Dibuang</option>
              <option value="Hilang">Hilang</option>
            </select>
            <textarea
              required
              rows={2}
              value={disposeReason}
              onChange={(e) => setDisposeReason(e.target.value)}
              placeholder="Alasan / kronologi..."
              className="rounded-control border border-slate-300 p-2.5 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDisposeSku(null)} className="rounded-control border px-4 py-2 font-bold">
                Batal
              </button>
              <button type="submit" className="rounded-control bg-red-600 px-4 py-2 font-bold text-white">
                {activeUser.role === 'OWNER' ? 'Konfirmasi' : 'Kirim Approval Owner'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Movement History Modal */}
      {historyAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setHistoryAsset(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-card bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Riwayat Mutasi SKU: {historyAsset.asset_name}
                </h2>
                <p className="text-xs text-slate-500">{historyAsset.asset_id}</p>
              </div>
              <button type="button" onClick={() => setHistoryAsset(null)} className="rounded-lg border p-2">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col gap-2.5 overflow-y-auto p-5 text-xs">
              {snapshot.asset_movements
                .filter((m) => m.asset_id === historyAsset.asset_id)
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .map((m) => (
                  <div key={m.movement_id} className="rounded-control border bg-slate-50 p-3">
                    <div className="flex justify-between font-bold">
                      <span>
                        {m.movement_type} {m.unit_id ? `[${m.unit_id}]` : ''}
                      </span>
                      <span className="text-slate-500">{formatShortDate(m.created_at)}</span>
                    </div>
                    <div className="mt-1">
                      {m.from_location} → <strong>{m.to_location}</strong>
                    </div>
                    <div className="text-slate-500">
                      Dihitung: {m.handed_by} · Pembawa: {m.received_by}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AsetPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-card border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Memuat Master Aset...
        </div>
      }
    >
      <AsetCatalogContent />
    </Suspense>
  );
}
