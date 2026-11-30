'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Plus, Truck, MapPin, Wrench, Package, ArrowUpDown, ImageIcon, Warehouse } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { AddAssetModal } from '@/components/AddAssetModal';
import { PhotoPopup } from '@/components/PhotoPopup';
import {
  formatPcsBreakdown,
  formatRupiah,
  getDefaultWarehouseName,
  getItemPhoto,
  getMaterialAvailableTotal,
  getWarehouseStockSummary,
  getWarehouses,
  isWarehouseLocation,
  normalizeLocation,
} from '@/lib/inventoryEngine';

type SortOption = 'asc' | 'desc' | 'newest' | 'oldest' | 'price_high' | 'price_low';

export default function BarangDiGudangPage() {
  const { snapshot, activeUser } = useAppData();
  const [addOpen, setAddOpen] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [warehouseFilter, setWarehouseFilter] = useState<string>('ALL');
  const [photoItem, setPhotoItem] = useState<{ photo: string | null; title: string; subtitle: string } | null>(null);

  if (!snapshot || !activeUser) return null;

  const canEdit = ['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role);

  const warehouses = getWarehouses(snapshot);
  const warehouseNames = warehouses.map((w) => w.warehouse_name);
  const selectedWarehouses = warehouseFilter === 'ALL' ? warehouseNames : [warehouseFilter];

  // Unit aset satuan di semua gudang (Notulen 5: multi-gudang), kecuali Dibuang / Hilang
  const unitsInWarehouse = snapshot.asset_units.filter(
    (u) =>
      isWarehouseLocation(u.current_location) &&
      selectedWarehouses.includes(normalizeLocation(u.current_location)) &&
      !['Dibuang', 'Hilang'].includes(u.condition_status) &&
      !snapshot.assets.find((a) => a.asset_id === u.asset_id)?.is_archived
  );

  // Material tersedia per gudang (1 kartu per material per gudang)
  const materialsInWarehouse = snapshot.materials.flatMap((m) =>
    selectedWarehouses
      .map((wh) => ({ m, wh, avail: getMaterialAvailableTotal(m.material_id, snapshot.material_stocks, wh) }))
      .filter(({ avail }) => avail > 0)
  );

  const unifiedItems = [
    ...unitsInWarehouse.map((u) => {
      const sku = snapshot.assets.find((a) => a.asset_id === u.asset_id);
      return {
        key: u.unit_id,
        id: u.unit_id, // 1 ID = 1 barang (e.g. TGRORG500-01, BSCNVY002)
        skuId: u.asset_id,
        kind: 'Aset' as const,
        name: sku?.asset_name || u.asset_id,
        category: sku?.category || 'Peralatan',
        spec: `${sku?.size || '-'} · Warna ${u.color}`,
        qtyLabel: '1 Unit',
        status: u.condition_status === 'Rusak' ? 'Rusak' : u.arrival_status === 'Baru Tiba' ? 'Baru Tiba' : 'Sehat',
        lastLocation: normalizeLocation(u.current_location),
        position: u.position_detail || null,
        photo: u.photo_url || getItemPhoto(snapshot, 'ASET', u.asset_id),
        isDummy: Boolean(u.is_dummy || sku?.is_dummy),
        price: u.purchase_price || sku?.purchase_price || 0,
        updatedAt: u.updated_at,
        damageDetail: u.damage_detail,
      };
    }),
    ...materialsInWarehouse.map(({ m, wh, avail }) => ({
      key: `${m.material_id}@${wh}`,
      id: m.material_id,
      skuId: m.material_id,
      kind: 'Material' as const,
      name: m.material_name,
      category: m.category,
      spec: `${m.size}${m.color_motif ? ` · ${m.color_motif}` : ''}`,
      qtyLabel: formatPcsBreakdown(m, avail),
      status: m.status === 'Sebagian Rusak' ? 'Rusak' : 'Sehat',
      lastLocation: wh,
      position:
        snapshot.material_stocks.find(
          (st) => st.material_id === m.material_id && normalizeLocation(st.location_name) === wh && st.position_detail
        )?.position_detail || null,
      photo: getItemPhoto(snapshot, 'MATERIAL', m.material_id),
      isDummy: false,
      price: m.harga_beli_terakhir,
      updatedAt: m.updated_at,
      damageDetail: null as string | null,
    })),
  ];

  const categories = Array.from(new Set(unifiedItems.map((i) => i.category)));

  const filtered = unifiedItems
    .filter((i) => {
      if (categoryFilter !== 'ALL' && i.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && i.status !== statusFilter) return false;
      const q = search.toLowerCase();
      if (
        q &&
        !i.name.toLowerCase().includes(q) &&
        !i.id.toLowerCase().includes(q) &&
        !i.skuId.toLowerCase().includes(q)
      ) {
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
      {/* Header + Right-aligned Action Buttons (Outlined + Tambah Aset & Solid Orange Kirim Barang ke Proyek) */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Barang di Gudang</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Pelacakan unit satuan (1 ID = 1 fisik barang) dan stok material di setiap gudang.
          </p>
        </div>

        {/* Notulen 7: 2 tombol berdampingan 50/50 di HP; 1 tombol saja = lebar penuh */}
        <div className={`grid w-full gap-2 md:flex md:w-auto md:items-center md:justify-end ${canEdit ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {canEdit && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-center text-xs font-extrabold text-slate-800 hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" /> Tambah Aset
            </button>
          )}
          <Link
            href="/mutasi-barang?tab=transfer&mode=outbound"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 text-center text-xs font-extrabold text-white shadow-sm hover:bg-amber-700"
          >
            <Truck className="h-4 w-4" /> Kirim Barang ke Proyek
          </Link>
        </div>
      </div>

      {/* Kartu ringkasan per gudang (dinamis) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[{ name: 'ALL', label: 'Semua Gudang' }, ...warehouses.map((w) => ({ name: w.warehouse_name, label: w.warehouse_name }))].map(
          (w) => {
            const sums = (w.name === 'ALL' ? warehouseNames : [w.name]).map((n) => getWarehouseStockSummary(snapshot, n));
            const units = sums.reduce((a, x) => a + x.assetUnitCount, 0);
            const mats = sums.reduce((a, x) => a + x.materialCount, 0);
            const active = warehouseFilter === w.name;
            return (
              <button
                key={w.name}
                type="button"
                onClick={() => setWarehouseFilter(w.name)}
                className={`flex flex-col gap-1 rounded-2xl border p-4 text-left shadow-sm transition ${
                  active ? 'border-amber-500 bg-amber-50' : 'border-slate-200 bg-white hover:border-amber-300'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600">
                  <Warehouse className="h-3.5 w-3.5 text-amber-600" /> {w.label}
                </span>
                <span className="text-2xl font-extrabold text-slate-900">{units + mats} <span className="text-xs font-semibold text-slate-500">item</span></span>
                <span className="text-xs text-slate-500">
                  {units} unit aset · {mats} material
                </span>
              </button>
            );
          }
        )}
      </div>

      {/* Filters & Sort (NO Active Project Filter) */}
      {/* Notulen 7: di HP maksimal 2 dropdown sejajar per baris (grid-cols-2), pencarian selebar penuh */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm md:flex md:flex-wrap md:items-center">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama barang, ID unit satuan (TGRORG500-01), atau SKU..."
          className="col-span-2 min-h-[44px] min-w-0 rounded-xl border border-slate-300 px-3 text-base sm:text-xs md:min-w-[200px] md:flex-1"
        />

        <select
          aria-label="Filter Kategori"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="w-full min-w-0 rounded-xl border border-slate-300 bg-white text-xs font-bold md:w-auto"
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
          className="w-full min-w-0 rounded-xl border border-slate-300 bg-white text-xs font-bold md:w-auto"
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
            className="w-full min-w-0 rounded-xl border border-slate-300 bg-white !pl-8 text-xs font-bold md:w-auto"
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

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Tidak ada barang di gudang yang sesuai filter.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <article
              key={item.key}
              className="flex flex-col justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2 text-xs text-slate-500">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-700">
                      {item.kind === 'Aset' ? (
                        <Wrench className="h-3.5 w-3.5 text-slate-400" />
                      ) : (
                        <Package className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      {item.id}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[0.6875rem] ${
                        item.status === 'Rusak'
                          ? 'bg-red-50 font-medium text-red-700'
                          : item.status === 'Baru Tiba'
                          ? 'bg-blue-100 font-bold text-blue-800'
                          : 'bg-emerald-50 font-medium text-emerald-700'
                      }`}
                    >
                      {item.status}
                    </span>
                    {item.isDummy && (
                      <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[0.625rem] font-bold text-violet-800">DUMMY</span>
                    )}
                  </div>
                </div>

                <h2 className="mt-1 text-base font-extrabold leading-snug text-slate-900">{item.name}</h2>
                <div className="text-xs text-slate-500">
                  {item.spec} · {item.category}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {item.qtyLabel} · {formatRupiah(item.price)}
                </div>
                {item.damageDetail && (
                  <div className="mt-1.5 text-xs font-bold text-red-700">Kerusakan: {item.damageDetail}</div>
                )}
              </div>

              {/* Notulen 7: tombol View Gambar di pojok kanan bawah card */}
              <div className="flex items-end justify-between gap-2">
                <div className="inline-flex min-w-0 flex-wrap items-center gap-1 rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-extrabold text-slate-800">
                  <MapPin className="h-3.5 w-3.5 shrink-0" /> {item.lastLocation}
                  {item.position && <span className="font-medium text-slate-600">· {item.position}</span>}
                </div>
                <button
                  type="button"
                  aria-label={`Lihat foto ${item.name}`}
                  title="View Gambar"
                  onClick={() => setPhotoItem({ photo: item.photo, title: item.name, subtitle: `${item.id} · ${item.lastLocation}` })}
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
        defaultLocation={warehouseFilter === 'ALL' ? getDefaultWarehouseName() : warehouseFilter}
      />
      {photoItem && (
        <PhotoPopup photo={photoItem.photo} title={photoItem.title} subtitle={photoItem.subtitle} onClose={() => setPhotoItem(null)} />
      )}
    </div>
  );
}
