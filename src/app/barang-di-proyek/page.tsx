'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Plus,
  RotateCcw,
  MapPin,
  Wrench,
  Package,
  AlertTriangle,
  Truck,
  ArrowUpDown,
  ImageIcon,
} from 'lucide-react';
import { PhotoPopup } from '@/components/PhotoPopup';
import { useAppData } from '@/context/AppDataContext';
import { AddAssetModal } from '@/components/AddAssetModal';
import { formatPcsBreakdown, formatRupiah, formatShortDate, getItemPhoto, getItemsAtProjectsSummary } from '@/lib/inventoryEngine';

type SortOption = 'asc' | 'desc' | 'newest' | 'oldest' | 'price_high' | 'price_low';

export default function BarangDiProyekPage() {
  const { snapshot, activeUser } = useAppData();
  const [addOpen, setAddOpen] = useState(false);

  const [projectFilter, setProjectFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [photoItem, setPhotoItem] = useState<{ photo: string | null; title: string; subtitle: string } | null>(null);

  const activeProjects = useMemo(
    () => (snapshot ? snapshot.projects.filter((p) => p.status !== 'SELESAI') : []),
    [snapshot]
  );

  if (!snapshot || !activeUser) return null;

  const canEdit = ['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role);
  const projectNamesSet = new Set(snapshot.projects.map((p) => p.project_name));

  // Sumber data yang sama dengan Card 1 Dashboard (Notulen 4 A.1)
  const atProjects = getItemsAtProjectsSummary(snapshot);
  const unitsInProjects = atProjects.units;
  const materialsInProjects = atProjects.materialEntries;

  // Build unified item cards
  const unifiedItems = [
    ...unitsInProjects.map((u) => {
      const sku = snapshot.assets.find((a) => a.asset_id === u.asset_id);
      return {
        id: u.unit_id,
        kind: 'Aset' as const,
        name: sku?.asset_name || u.asset_id,
        category: sku?.category || 'Peralatan',
        spec: `${sku?.size || '-'} · Warna ${u.color}`,
        qtyLabel: '1 Unit',
        status: u.condition_status === 'Rusak' ? 'Rusak' : u.arrival_status === 'Baru Tiba' ? 'Baru Tiba' : 'Sehat',
        rawCondition: u.condition_status,
        lastLocation: u.current_location,
        price: u.purchase_price || sku?.purchase_price || 0,
        updatedAt: u.updated_at,
        damageDetail: u.damage_detail,
        photo: u.photo_url || getItemPhoto(snapshot, 'ASET', u.asset_id),
      };
    }),
    ...materialsInProjects.map(({ m, bal, proj }) => ({
      id: `${m.material_id}-${proj.project_id}`,
      kind: 'Material' as const,
      name: m.material_name,
      category: m.category,
      spec: `${m.size}${m.color_motif ? ` · ${m.color_motif}` : ''}`,
      qtyLabel: formatPcsBreakdown(m, bal),
      status: m.status === 'Sebagian Rusak' ? 'Rusak' : 'Sehat',
      rawCondition: m.status,
      lastLocation: proj.project_name,
      price: m.harga_beli_terakhir,
      updatedAt: m.updated_at,
      damageDetail: null as string | null,
      photo: getItemPhoto(snapshot, 'MATERIAL', m.material_id),
    })),
  ];

  // Top 4 Single-Row Summary Cards Data
  const totalInProjects = atProjects.total;
  const latestOutboundBatch = [...snapshot.surat_jalan_batches]
    .filter((b) => b.batch_type === 'KELUAR_PROYEK' || b.batch_type === 'TRANSFER_PROYEK')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const damagedInProjects = unitsInProjects.filter((u) => u.condition_status === 'Rusak');
  // Card 3: kerusakan terbaru yang berada di proyek (fallback ke semua lokasi jika tidak ada)
  const latestDamagedAll = [...(damagedInProjects.length > 0
    ? damagedInProjects
    : snapshot.asset_units.filter((u) => u.condition_status === 'Rusak'))]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  const latestDamagedSku = latestDamagedAll
    ? snapshot.assets.find((a) => a.asset_id === latestDamagedAll.asset_id)
    : null;

  const categories = Array.from(new Set(unifiedItems.map((i) => i.category)));

  const filtered = unifiedItems
    .filter((i) => {
      if (projectFilter !== 'ALL' && i.lastLocation !== projectFilter) return false;
      if (categoryFilter !== 'ALL' && i.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && i.status !== statusFilter) return false;
      const q = search.toLowerCase();
      if (q && !i.name.toLowerCase().includes(q) && !i.id.toLowerCase().includes(q) && !i.lastLocation.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'asc') return a.name.localeCompare(b.name);
      if (sortBy === 'desc') return b.name.localeCompare(a.name);
      if (sortBy === 'oldest') return a.updatedAt.localeCompare(b.updatedAt);
      if (sortBy === 'price_high') return b.price - a.price;
      if (sortBy === 'price_low') return a.price - b.price;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

  return (
    <div className="flex flex-col gap-5">
      {/* Header + Right-aligned Action Buttons */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Barang di Proyek</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Seluruh aset unit & material yang aktif berada di lokasi proyek (otomatis terkurangi dari Gudang).
          </p>
        </div>

        {/* Notulen 7: 2 tombol berdampingan 50/50 di HP; 1 tombol saja = lebar penuh */}
        <div className={`grid w-full gap-2 md:flex md:w-auto md:items-center md:justify-end ${canEdit ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {canEdit && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-white px-3.5 text-center text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" /> Tambah Aset
            </button>
          )}
          <Link
            href="/mutasi-barang?tab=transfer&mode=return"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control bg-primary px-4 text-center text-xs font-bold text-primary-fg shadow-sm hover:bg-primary-hover"
          >
            <RotateCcw className="h-4 w-4" /> Retur Sisa & Alat
          </Link>
        </div>
      </div>

      {/* Notulen 7: 4 card ringkasan = grid 2x2 di HP, 1 baris di layar lebar */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex min-h-[2rem] items-start gap-2 text-xs font-bold text-slate-500">
            <Wrench className="h-4 w-4 shrink-0 text-primary-ink" /> Total di Proyek
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">{totalInProjects} Item</div>
          <div className="text-[0.6875rem] text-slate-400">
            {unitsInProjects.length} unit aset · {materialsInProjects.length} item material
          </div>
        </div>

        <div className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex min-h-[2rem] flex-col items-start gap-0.5 text-xs font-bold text-slate-500 sm:flex-row sm:justify-between sm:gap-2">
            <span className="flex items-center gap-2">
              <Truck className="h-4 w-4 shrink-0 text-blue-600" /> Barang Terakhir ke Proyek
            </span>
            <span className="shrink-0 whitespace-nowrap text-[0.6875rem] font-medium text-slate-400">
              {latestOutboundBatch ? formatShortDate(latestOutboundBatch.created_at) : ''}
            </span>
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">
            {latestOutboundBatch ? `${latestOutboundBatch.total_units_moved} Unit` : '-'}
          </div>
          <div className="truncate text-[0.6875rem] text-slate-400">
            {latestOutboundBatch
              ? snapshot.projects.find((p) => p.project_id === latestOutboundBatch.project_id)?.project_name || 'Proyek'
              : 'Belum ada pengiriman'}
          </div>
        </div>

        <div className="rounded-card border border-red-200 bg-white p-4 shadow-sm">
          <div className="flex min-h-[2rem] items-start gap-2 text-xs font-bold text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" /> Barang Rusak Terbaru
          </div>
          {/* Baris utama sejajar dengan "N Item" di Card 1, baris bawah sejajar teks proyek di Card 2 */}
          <div className="mt-1.5 flex h-8 items-center truncate text-2xl font-bold text-slate-900">
            {latestDamagedAll ? (
              <span className="truncate text-sm font-bold">{latestDamagedSku?.asset_name || latestDamagedAll.unit_id}</span>
            ) : (
              '-'
            )}
          </div>
          <div className="truncate text-[0.6875rem] text-slate-400">
            {latestDamagedAll
              ? `${latestDamagedAll.damage_detail || 'Rusak'} — ${latestDamagedAll.unit_id} (${latestDamagedAll.current_location})`
              : 'Tidak Ada Kerusakan'}
          </div>
        </div>

        <div className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex min-h-[2rem] items-start gap-2 text-xs font-bold text-slate-500">
            <AlertTriangle className="h-4 w-4 shrink-0 text-primary-ink" /> Total Rusak di Proyek
          </div>
          <div
            className={`mt-1.5 text-2xl ${
              damagedInProjects.length > 0 ? 'font-bold text-red-700' : 'font-normal text-slate-700'
            }`}
          >
            {damagedInProjects.length} Unit
          </div>
          <div className="text-[0.6875rem] text-slate-400">Dari total {projectNamesSet.size} proyek terdaftar</div>
        </div>
      </div>

      {/* Filters & Sort */}
      {/* Notulen 7: di HP maksimal 2 dropdown sejajar per baris (grid-cols-2), pencarian selebar penuh */}
      <div className="grid grid-cols-2 gap-2 rounded-card border border-slate-200 bg-white p-3.5 shadow-sm md:flex md:flex-wrap md:items-center">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama barang, ID unit, atau proyek..."
          className="col-span-2 min-h-[44px] min-w-0 rounded-control border border-slate-300 px-3 text-base sm:text-xs md:min-w-[200px] md:flex-1"
        />

        <select
          aria-label="Filter Proyek Aktif"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="w-full min-w-0 rounded-control border border-slate-300 bg-white text-xs font-bold md:w-auto"
        >
          <option value="ALL">Semua Proyek Aktif</option>
          {activeProjects.map((p) => (
            <option key={p.project_id} value={p.project_name}>
              {p.project_name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter Kategori"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="w-full min-w-0 rounded-control border border-slate-300 bg-white text-xs font-bold md:w-auto"
        >
          <option value="ALL">Semua Kategori</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full min-w-0 rounded-control border border-slate-300 bg-white text-xs font-bold md:w-auto"
        >
          <option value="ALL">Semua Status</option>
          <option value="Baru Tiba">Baru Tiba</option>
          <option value="Sehat">Sehat</option>
          <option value="Rusak">Rusak</option>
        </select>

        <div className="relative flex min-w-0 items-center md:inline-flex">
          <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-500" />
          <select
            aria-label="Urutkan barang"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="w-full min-w-0 rounded-control border border-slate-300 bg-white !pl-8 text-xs font-bold md:w-auto"
          >
            <option value="newest">Terbaru</option>
            <option value="oldest">Terlama</option>
            <option value="asc">Nama A-Z</option>
            <option value="desc">Nama Z-A</option>
            <option value="price_high">Harga Tertinggi</option>
            <option value="price_low">Harga Terendah</option>
          </select>
        </div>
      </div>

      {/* Cards: Highlight abu-abu HANYA pada last_location, de-highlight sisanya */}
      {filtered.length === 0 ? (
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Tidak ada barang di proyek yang sesuai filter.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between gap-2.5 rounded-card border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2 text-xs text-slate-500">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    {/* Notulen 7: ID aset/material tidak ditampilkan di card; status hanya untuk Aset */}
                    <span className="inline-flex items-center gap-1 font-bold text-slate-600">
                      {item.kind === 'Aset' ? (
                        <Wrench className="h-3.5 w-3.5 text-slate-400" />
                      ) : (
                        <Package className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      {item.kind}
                    </span>
                    {item.kind === 'Aset' && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${
                        item.status === 'Rusak'
                          ? 'bg-red-50 font-medium text-red-700'
                          : item.status === 'Baru Tiba'
                          ? 'bg-blue-50 font-medium text-blue-700'
                          : 'bg-emerald-50 font-medium text-emerald-700'
                      }`}
                    >
                      {item.status}
                    </span>
                    )}
                  </div>
                </div>

                <h2 className="mt-1 text-base font-bold leading-snug text-slate-900">{item.name}</h2>
                <div className="text-xs text-slate-500">
                  {item.spec} · {item.category}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Jumlah: {item.qtyLabel} · {formatRupiah(item.price)}
                </div>
                {item.damageDetail && (
                  <div className="mt-1.5 text-xs font-bold text-red-700">Kerusakan: {item.damageDetail}</div>
                )}
              </div>

              {/* Gray Highlight ONLY on last_location + Notulen 7: tombol View Gambar di pojok kanan bawah */}
              <div className="flex items-end justify-between gap-2">
                <div className="inline-flex min-w-0 items-center gap-1 rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-800">
                  <MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{item.lastLocation}</span>
                </div>
                <button
                  type="button"
                  aria-label={`Lihat foto ${item.name}`}
                  title="View Gambar"
                  onClick={() => setPhotoItem({ photo: item.photo, title: item.name, subtitle: `${item.lastLocation}` })}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  <ImageIcon className="h-4 w-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <AddAssetModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        defaultLocation={activeProjects[0]?.project_name || 'Proyek Gatsu'}
        lockToProjectsOnly
      />
      {photoItem && (
        <PhotoPopup photo={photoItem.photo} title={photoItem.title} subtitle={photoItem.subtitle} onClose={() => setPhotoItem(null)} />
      )}
    </div>
  );
}
