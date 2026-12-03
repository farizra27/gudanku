'use client';

import { isFreshArrival } from '@/lib/arrivalBadge';
import React, { useState } from 'react';
import Link from 'next/link';
import { Plus, Truck, ArrowUpDown, Warehouse } from 'lucide-react';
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
  getUnitConditionLabel,
  getBaseUnitLabel,
} from '@/lib/inventoryEngine';
import { splitQtyBreakdown } from '@/lib/notulen9Engine';
import { SearchInput } from '@/components/ui/search-input';
import { UnitSetBadgeById } from '@/components/UnitSetTools';
import { getSetSearchText } from '@/lib/unitSetEngine';
import { MaterialStockBlock } from '@/components/Notulen11Shared';
import {
  CardPhotoButton,
  CardTransferButton,
  CardWarehouseOpnameButton,
  CartIndicator,
  ClickableCard,
  useTransferCartLookup,
} from '@/components/UnitCardTools';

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
  const cart = useTransferCartLookup();

  if (!snapshot || !activeUser) return null;

  const canEdit = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);

  const warehouses = getWarehouses(snapshot);
  const warehouseNames = warehouses.map((w) => w.warehouse_name);
  const selectedWarehouses = warehouseFilter === 'ALL' ? warehouseNames : [warehouseFilter];

  // Unit aset satuan di semua gudang (Notulen 5: multi-gudang), kecuali Dibuang / Hilang
  const unitsInWarehouse = snapshot.asset_units.filter(
    (u) =>
      isWarehouseLocation(u.current_location) &&
      selectedWarehouses.includes(normalizeLocation(u.current_location)) &&
      !['Dibuang', 'Hilang'].includes(u.condition_status) &&
      !snapshot.assets.find((a) => a.asset_id === u.asset_id)?.is_archived &&
      // Update 2 Des 2026 12:51: unit di dalam Unit Set tampil lewat card induknya (bisa dicari dari search bar)
      !u.parent_set_unit_id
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
        qty: null as null | { value: string; unit: string; breakdown: string },
        baseQty: null as number | null,
        status: u.condition_status === 'Rusak' ? getUnitConditionLabel(u) : isFreshArrival(snapshot, u) ? 'Baru Tiba' : 'Sehat',
        lastLocation: normalizeLocation(u.current_location),
        position: u.position_detail || null,
        photo: u.photo_url || getItemPhoto(snapshot, 'ASET', u.asset_id),
        isDummy: Boolean(u.is_dummy || sku?.is_dummy),
        price: u.purchase_price || sku?.purchase_price || 0,
        updatedAt: u.updated_at,
        damageDetail: u.damage_detail,
        setText: getSetSearchText(snapshot, u),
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
      qty: splitQtyBreakdown(formatPcsBreakdown(m, avail), avail, getBaseUnitLabel(m)),
      baseQty: avail as number | null,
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
      setText: '',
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
        !i.skuId.toLowerCase().includes(q) &&
        !i.setText.includes(q)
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
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Barang di Gudang</h1>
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
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-transparent px-3.5 text-center text-xs font-bold text-slate-800 hover:bg-white/60"
            >
              <Plus className="h-4 w-4" /> Tambah Aset
            </button>
          )}
          <Link
            href="/mutasi-barang?tab=transfer&mode=outbound"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control bg-primary px-4 text-center text-sm font-semibold text-primary-fg shadow-sm hover:bg-primary-hover"
          >
            <Truck className="h-4 w-4" /> Kirim Barang ke Proyek
          </Link>
        </div>
      </div>

      {/* Kartu ringkasan per gudang (dinamis). Notulen 8: menyamping (grid); bila > 1 gudang, di HP scroll horizontal */}
      <div
        className={
          warehouses.length > 1
            ? 'no-scrollbar -mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-1 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0 lg:grid-cols-4 [&>*]:w-[44%] [&>*]:min-w-[150px] [&>*]:shrink-0 [&>*]:snap-start md:[&>*]:w-auto md:[&>*]:min-w-0'
            : 'grid grid-cols-2 gap-3 lg:grid-cols-4'
        }
      >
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
                className={`flex flex-col gap-1 rounded-card border p-4 text-left shadow-sm transition ${
                  active ? 'border-primary bg-primary-soft' : 'border-slate-200 bg-white hover:border-primary'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600">
                  <Warehouse className="h-3.5 w-3.5 text-primary-ink" /> {w.label}
                </span>
                <span className="text-2xl font-bold text-slate-900">{units + mats} <span className="text-xs font-semibold text-slate-500">item</span></span>
                <span className="text-xs text-slate-500">
                  {units} unit aset · {mats} material
                </span>
              </button>
            );
          }
        )}
      </div>

      {/* Filters & Sort (NO Active Project Filter).
          Notulen 8: pencarian selebar penuh, baris filter scroll horizontal di HP / layar sempit */}
      <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3.5 shadow-sm">
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="Cari nama barang, ID unit satuan (TGRORG500-01), atau SKU..."
          className="h-11 min-h-[44px] w-full min-w-0 rounded-control border border-slate-300 px-3"
        />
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
            className="w-auto rounded-control border border-slate-300 bg-white"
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

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Tidak ada barang di gudang yang sesuai filter.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const unit = item.kind === 'Aset' ? snapshot.asset_units.find((u) => u.unit_id === item.id) : undefined;
            const mat = item.kind === 'Material' ? snapshot.materials.find((m) => m.material_id === item.id) : undefined;
            const cartMode = item.kind === 'Aset' ? cart.unit(item.id) : cart.material(item.id, [item.lastLocation]);
            return (
            <ClickableCard
              key={item.key}
              id={item.id}
              label={item.name}
              className="flex flex-col justify-between gap-2.5 rounded-card border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div>
                {/* Update 3 Des 2026 12:03: badge langsung di atas nama barang (satu container), tombol Gambar
                    terpisah di kanan. Tombol Detail dihapus — seluruh card membuka Detail Barang. */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">{item.id}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          item.kind === 'Aset' ? 'bg-sky-50 text-sky-700' : 'bg-violet-50 text-violet-700'
                        }`}
                      >
                        {item.kind}
                      </span>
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
                      {item.kind === 'Aset' && <UnitSetBadgeById unitId={item.id} />}
                      {item.isDummy && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">DUMMY</span>
                      )}
                    </div>
                    <h2 className="mt-1 min-w-0 text-base font-bold leading-snug text-slate-900">{item.name}</h2>
                  </div>
                  <CardPhotoButton
                    name={item.name}
                    onPhoto={() => setPhotoItem({ photo: item.photo, title: item.name, subtitle: `${item.id} · ${item.lastLocation}` })}
                  />
                </div>
                <div className="text-xs text-slate-500">
                  {item.spec} · {item.category}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {item.kind === 'Material' ? `Harga terakhir ${formatRupiah(item.price)}` : `${item.qtyLabel} · ${formatRupiah(item.price)}`}
                </div>
                {item.damageDetail && (
                  <div className="mt-1.5 text-xs font-bold text-red-700">Kerusakan: {item.damageDetail}</div>
                )}
              </div>

              {item.kind === 'Material' && item.baseQty !== null && mat ? (
                <div className="flex flex-col gap-2">
                  {/* Notulen 11: Total Stok + baris [Lokasi] [Jumlah] = UI Stok Gudang di card Master Material */}
                  <MaterialStockBlock
                    snapshot={snapshot}
                    mat={mat}
                    rows={[{ key: item.lastLocation, location: item.lastLocation, position: item.position, qty: item.baseQty, kind: 'GUDANG' }]}
                  />
                  {(canEdit || cartMode) && (
                    <div className="flex items-center justify-end gap-2">
                      {canEdit && <CardWarehouseOpnameButton mat={mat} warehouse={item.lastLocation} />}
                      <CartIndicator mode={cartMode} />
                    </div>
                  )}
                </div>
              ) : (
                /* Bawah: badge lokasi gudang di kiri; shortcut Transfer + ikon keranjang di pojok kanan bawah */
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex min-w-0 flex-wrap items-center gap-1 rounded-full border border-slate-300 bg-transparent px-2.5 py-1 text-xs font-semibold text-slate-700">
                    <Warehouse className="h-3.5 w-3.5 shrink-0" /> {item.lastLocation}
                    {item.position && <span className="font-medium text-slate-600">· {item.position}</span>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {canEdit && unit && <CardTransferButton unit={unit} />}
                    <CartIndicator mode={cartMode} />
                  </div>
                </div>
              )}
            </ClickableCard>
            );
          })}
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
