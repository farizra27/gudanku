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
import { formatPcsBreakdown, formatRupiah, formatShortDate, getBaseUnitLabel, getItemPhoto, getItemsAtProjectsSummary, getUnitConditionLabel } from '@/lib/inventoryEngine';
import { DetailChevronLink, QtyNominalStack } from '@/components/Notulen9Shared';
import { splitQtyBreakdown } from '@/lib/notulen9Engine';

type SortOption = 'asc' | 'desc' | 'newest' | 'oldest' | 'price_high' | 'price_low';

/**
 * Notulen 10: card Material di Barang di Proyek — tata letak sama dengan card Master Material,
 * tetapi rincian stoknya berisi nama-nama proyek aktif beserta jumlah material di tiap proyek.
 */
function MaterialProjectCard({
  code,
  name,
  spec,
  category,
  rows,
  materialId,
  onPhoto,
}: {
  code: string;
  name: string;
  spec: string;
  category: string;
  rows: Array<{ project: string; qty: { value: string; unit: string; breakdown: string } | null; label: string }>;
  materialId: string;
  onPhoto: () => void;
}) {
  return (
    <article className="flex flex-col justify-between gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">{code}</span>
              <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">Material</span>
            </div>
            <h2 className="mt-1.5 text-base font-bold leading-snug text-slate-900">{name}</h2>
            <div className="text-xs text-slate-500">
              {spec} · {category}
            </div>
          </div>
          <button
            type="button"
            title="View Gambar"
            aria-label={`Lihat foto ${name}`}
            onClick={onPhoto}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-control border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <ImageIcon className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-col rounded-control border border-slate-200">
          {rows.map((r, i) => (
            <div key={r.project} className={`flex items-start justify-between gap-2 px-3 py-2.5 text-xs ${i > 0 ? 'border-t border-slate-200' : ''}`}>
              <span className="inline-flex min-w-0 items-center gap-1 font-bold text-slate-800">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-primary-ink" />
                <span className="truncate">{r.project}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end text-right">
                <strong className="text-sm text-slate-900">{r.qty ? `${r.qty.value} ${r.qty.unit}` : r.label}</strong>
                {r.qty?.breakdown && <span className="text-[0.6875rem] font-normal text-slate-500">{r.qty.breakdown}</span>}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-end">
        <DetailChevronLink id={materialId} label={name} />
      </div>
    </article>
  );
}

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
        code: u.unit_id,
        kind: 'Aset' as const,
        name: sku?.asset_name || u.asset_id,
        category: sku?.category || 'Peralatan',
        spec: `${sku?.size || '-'} · Warna ${u.color}`,
        qtyLabel: '1 Unit',
        qty: null as null | { value: string; unit: string; breakdown: string },
        status: u.condition_status === 'Rusak' ? getUnitConditionLabel(u) : u.arrival_status === 'Baru Tiba' ? 'Baru Tiba' : 'Sehat',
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
      code: m.material_id,
      kind: 'Material' as const,
      name: m.material_name,
      category: m.category,
      spec: `${m.size}${m.color_motif ? ` · ${m.color_motif}` : ''}`,
      qtyLabel: formatPcsBreakdown(m, bal),
      qty: splitQtyBreakdown(formatPcsBreakdown(m, bal), bal, getBaseUnitLabel(m)),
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

  // Notulen 10: total barang (unit aset + item material) di proyek terpilih; "Semua Proyek" = akumulasi semua proyek aktif
  const activeProjectNames = new Set(activeProjects.map((p) => p.project_name));
  const projectItemTotal = unifiedItems.filter((i) =>
    projectFilter === 'ALL' ? activeProjectNames.has(i.lastLocation) : i.lastLocation === projectFilter
  ).length;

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

  // Notulen 10: card Material = desain Master Material, 1 card per material berisi daftar proyek aktif + stok tiap proyek
  type Row = (typeof filtered)[number];
  type Card = { key: string; kind: 'Aset'; item: Row } | { key: string; kind: 'Material'; item: Row; rows: Row[] };
  const cards: Card[] = [];
  const matIndex = new Map<string, number>();
  for (const item of filtered) {
    if (item.kind === 'Aset') {
      cards.push({ key: item.id, kind: 'Aset', item });
      continue;
    }
    const at = matIndex.get(item.code);
    if (at === undefined) {
      matIndex.set(item.code, cards.length);
      cards.push({ key: `mat-${item.code}`, kind: 'Material', item, rows: [item] });
    } else {
      const c = cards[at];
      if (c.kind === 'Material') c.rows.push(item);
    }
  }

  const renderAssetCard = (item: Row, cardKey: string) => (
            <article
              key={cardKey}
              className="flex flex-col justify-between gap-2.5 rounded-card border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div>
                {/* Notulen 8: desain = Master Aset. ID asli di atas judul, sejajar badge Aset/Material */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">{item.code}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      item.kind === 'Aset' ? 'bg-sky-50 text-sky-700' : 'bg-violet-50 text-violet-700'
                    }`}
                  >
                    {item.kind}
                  </span>
                  {item.kind === 'Aset' && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        item.status === 'Rusak'
                          ? 'bg-red-50 text-red-700'
                          : item.status === 'Menunggu ACC Servis'
                          ? 'bg-amber-50 text-amber-700'
                          : item.status === 'Baru Tiba'
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {item.status}
                    </span>
                  )}
                </div>

                {/* Notulen 9: card Material — jumlah rata kanan sejajar judul, nominal seukuran judul, satuan di bawahnya */}
                <div className="mt-1.5 flex items-start justify-between gap-3">
                  <h2 className="min-w-0 text-base font-bold leading-snug text-slate-900">{item.name}</h2>
                  {item.qty && <QtyNominalStack value={item.qty.value} unit={item.qty.unit} />}
                </div>
                <div className="text-xs text-slate-500">
                  {item.spec} · {item.category}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {item.qty
                    ? `${item.qty.breakdown ? `${item.qty.breakdown} · ` : ''}${formatRupiah(item.price)}`
                    : `Jumlah: ${item.qtyLabel} · ${formatRupiah(item.price)}`}
                </div>
                {item.damageDetail && (
                  <div className="mt-1.5 text-xs font-bold text-red-700">Kerusakan: {item.damageDetail}</div>
                )}
              </div>

              {/* Gray Highlight ONLY on last_location + Notulen 7: tombol View Gambar di pojok kanan bawah */}
              <div className="flex items-end justify-between gap-2">
                {/* Notulen 8: badge outline Lokasi Proyek di pojok bawah card */}
                <div className="inline-flex min-w-0 items-center gap-1 rounded-full border border-slate-300 bg-transparent px-2.5 py-1 text-xs font-semibold text-slate-700">
                  <MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{item.lastLocation}</span>
                </div>
                <button
                  type="button"
                  aria-label={`Lihat foto ${item.name}`}
                  title="View Gambar"
                  onClick={() => setPhotoItem({ photo: item.photo, title: item.name, subtitle: `${item.lastLocation}` })}
                  className="ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  <ImageIcon className="h-4 w-4" />
                </button>
                <DetailChevronLink id={item.code} label={item.name} />
              </div>
            </article>
  );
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
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-transparent px-3.5 text-center text-xs font-bold text-slate-800 hover:bg-white/60"
            >
              <Plus className="h-4 w-4" /> Tambah Aset
            </button>
          )}
          <Link
            href="/mutasi-barang?tab=transfer&mode=return"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control bg-primary px-4 text-center text-sm font-semibold text-primary-fg shadow-sm hover:bg-primary-hover"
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
              <Truck className="h-4 w-4 shrink-0 text-blue-600" /> Barang ke Proyek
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

      {/* Filters & Sort — Notulen 8: pencarian selebar penuh, baris filter scroll horizontal di HP */}
      <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3.5 shadow-sm">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama barang, ID unit, atau proyek..."
          className="h-11 min-h-[44px] w-full min-w-0 rounded-control border border-slate-300 px-3"
        />
        {/* Notulen 10: dropdown Semua Proyek dipisah dari baris filter — di bawah Search Bar, selebar penuh,
            jumlah total barang di proyek terpilih rata kanan */}
        <div className="flex flex-col gap-1">
          <select
            aria-label="Filter Proyek Aktif"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="min-h-[44px] w-full min-w-0 rounded-control border border-slate-300 bg-white"
          >
            <option value="ALL">Semua Proyek</option>
            {activeProjects.map((p) => (
              <option key={p.project_id} value={p.project_name}>
                {p.project_name}
              </option>
            ))}
          </select>
          <span className="self-end whitespace-nowrap text-right text-xs font-bold text-slate-700">{projectItemTotal} barang</span>
        </div>
        <div className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 [&>*]:shrink-0">
        <select
          aria-label="Filter Kategori"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="w-auto max-w-[14rem] rounded-control border border-slate-300 bg-white"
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
          className="w-auto max-w-[14rem] rounded-control border border-slate-300 bg-white"
        >
          <option value="ALL">Semua Status</option>
          <option value="Baru Tiba">Baru Tiba</option>
          <option value="Sehat">Sehat</option>
          <option value="Rusak">Rusak</option>
        </select>

        <div className="relative flex items-center">
          <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-500" />
          <select
            aria-label="Urutkan barang"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="w-auto rounded-control border border-slate-300 bg-white !pl-8"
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
      </div>

      {/* Cards: Highlight abu-abu HANYA pada last_location, de-highlight sisanya */}
      {filtered.length === 0 ? (
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Tidak ada barang di proyek yang sesuai filter.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) =>
            card.kind === 'Material' ? (
              <MaterialProjectCard
                key={card.key}
                code={card.item.code}
                name={card.item.name}
                spec={card.item.spec}
                category={card.item.category}
                rows={card.rows.map((r) => ({ project: r.lastLocation, qty: r.qty, label: r.qtyLabel }))}
                materialId={card.item.code}
                onPhoto={() => setPhotoItem({ photo: card.item.photo, title: card.item.name, subtitle: card.rows.map((r) => r.lastLocation).join(', ') })}
              />
            ) : (
            renderAssetCard(card.item, card.key)
            )
          )}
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
