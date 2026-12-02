'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, Clock, Edit3, Layers, Link2, MapPin, Package, QrCode, ShieldAlert, Truck, User, Wrench } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { SkuUnitsModal } from '@/components/AssetUnitModals';
import { PhotoPopup } from '@/components/PhotoPopup';
import { ActionMenu, type ActionMenuItem } from '@/components/ActionMenu';
import { SuperDeleteDialog, type SuperDeleteTarget } from '@/components/Notulen9Shared';
import { QrStickerModal } from '@/components/QrStickerModal';
import { UnitEditModal } from '@/components/Notulen10Shared';
import { PriceChangeHistory } from '@/components/UnitPriceTools';
import { ParentSetNotice, UnitSetSection } from '@/components/UnitSetSection';
import { DependencyModal, DependencySection, EditUnitSetModal, ParentSuggestionCard, UnitSetBadge } from '@/components/UnitSetTools';
import { getAttachedUnits, isParentEligibleCategory, unitHasSet } from '@/lib/unitSetEngine';
import { formatPcsBreakdown, formatRupiah, formatShortDate, getBaseUnitLabel, getStockEntryDate } from '@/lib/inventoryEngine';
import {
  canSuperDeleteUnit,
  describeUnitLocation,
  getLastCarrierInfo,
  getMaterialLocationSummary,
  getMaterialTimeline,
  getMaterialTotalStock,
  getUnitDisplayStatus,
  getUnitTimeline,
  resolveDetailTarget,
  statusBadgeClass,
  type ItemTimelineEntry,
} from '@/lib/notulen9Engine';
import { describeScale } from '@/lib/unitScales';
import { TransferUnitModal } from '@/components/UnitTransferBrand';
import { cleanBrand, getUnitTransferBlock } from '@/lib/unitTransferBrand';
import type { AssetRecord } from '@/types/database';

/** Ikon / ilustrasi kategori bila foto barang belum diunggah. */
function PhotoBanner({ src, alt, kind, onOpen }: { src: string | null; alt: string; kind: 'ASET' | 'MATERIAL'; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Lihat foto ${alt}`}
      className="relative block w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
    >
      {src ? (
        <img src={src} alt={alt} className="aspect-[16/9] w-full object-cover sm:aspect-[21/9]" />
      ) : (
        <div className="grid aspect-[16/9] w-full place-items-center text-slate-400 sm:aspect-[21/9]">
          <div className="flex flex-col items-center gap-2">
            {kind === 'ASET' ? <Wrench className="h-12 w-12" /> : <Package className="h-12 w-12" />}
            <span className="text-xs font-medium">Foto belum diunggah</span>
          </div>
        </div>
      )}
    </button>
  );
}

function TimelineList({ entries }: { entries: ItemTimelineEntry[] }) {
  if (entries.length === 0) {
    return <div className="rounded-control border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">Belum ada riwayat mutasi.</div>;
  }
  return (
    <ol className="relative flex flex-col gap-0">
      {entries.map((e, i) => (
        <li key={e.key} className="relative flex gap-3 pb-4 last:pb-0">
          {/* garis waktu */}
          {i < entries.length - 1 && <span aria-hidden="true" className="absolute left-[7px] top-4 h-full w-px bg-slate-200" />}
          <span
            aria-hidden="true"
            className={`relative z-[1] mt-1 h-[15px] w-[15px] shrink-0 rounded-full border-2 ${i === 0 ? 'border-primary bg-primary' : 'border-slate-300 bg-white'}`}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-start justify-between gap-2">
              <span className="text-sm font-bold text-slate-900">{e.title}</span>
              <span className="shrink-0 text-xs text-slate-500">{formatShortDate(e.at)}</span>
            </div>
            {(e.from || e.to) && (
              <div className="flex flex-wrap items-center gap-1 text-xs font-semibold text-slate-700">
                {e.from && <span>{e.from}</span>}
                {e.from && e.to && <ArrowRight className="h-3 w-3 text-slate-400" />}
                {e.to && <span>{e.to}</span>}
              </div>
            )}
            <div className="text-xs text-slate-500">
              {[e.carrier ? `Pembawa/PIC: ${e.carrier}` : null, e.batchId, e.note].filter(Boolean).join(' · ')}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function DetailBarangPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { snapshot, activeUser } = useAppData();
  const [skuModal, setSkuModal] = useState<AssetRecord | null>(null);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [editUnitOpen, setEditUnitOpen] = useState(false);
  const [setModalOpen, setSetModalOpen] = useState(false);
  const [depOpen, setDepOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SuperDeleteTarget | null>(null);

  if (!snapshot || !activeUser) return null;
  const target = resolveDetailTarget(snapshot, String(params?.id || ''));
  const canEdit = ['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role);

  const backBar = (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))}
      className="inline-flex min-h-[40px] w-fit items-center gap-1.5 border-0 bg-transparent px-0 text-xs font-bold text-slate-600 shadow-none hover:text-slate-900"
    >
      <ArrowLeft className="h-4 w-4" /> Kembali
    </button>
  );

  if (!target) {
    return (
      <div className="flex flex-col gap-4">
        {backBar}
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Barang dengan ID <strong className="font-mono">{decodeURIComponent(String(params?.id || ''))}</strong> tidak ditemukan.
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------- data per jenis
  let photo: string | null;
  let idLabel: string;
  let status: string;
  let name: string;
  let spec: string;
  let color: string;
  let purchaseDate: string;
  let source: string;
  let location: string;
  let price: number;
  let priceSuffix = '';
  let timeline: ItemTimelineEntry[];
  let fallbackCarrier: string | null = null;
  let kindLabel: 'ASET' | 'MATERIAL';

  if (target.kind === 'ASET') {
    const { unit, sku } = target;
    kindLabel = 'ASET';
    photo = unit.photo_url || sku?.photo_url || null;
    idLabel = unit.unit_id;
    status = getUnitDisplayStatus(unit);
    name = sku?.asset_name || unit.asset_id;
    spec = [sku?.size, unit.serial_number ? `S/N ${unit.serial_number}` : null].filter(Boolean).join(' · ') || '-';
    color = unit.color || 'Standar';
    purchaseDate = unit.purchase_date;
    source = unit.supplier_name || '-';
    location = describeUnitLocation(unit);
    price = unit.purchase_price || sku?.purchase_price || 0;
    priceSuffix = sku?.is_set ? ' / set' : ' / unit';
    timeline = getUnitTimeline(snapshot, unit);
    fallbackCarrier = unit.last_carrier;
  } else {
    const mat = target.material;
    kindLabel = 'MATERIAL';
    const total = getMaterialTotalStock(snapshot, mat.material_id);
    const stocks = snapshot.material_stocks
      .filter((s) => s.material_id === mat.material_id)
      .sort((a, b) => getStockEntryDate(b).localeCompare(getStockEntryDate(a)));
    const latest = stocks[0];
    photo = mat.motif_photo_url || null;
    idLabel = mat.material_id;
    status = mat.is_archived ? 'Recycle Bin' : total <= 0 ? 'Stok Habis' : mat.min_stock_alert > 0 && total <= mat.min_stock_alert ? 'Stok Menipis' : mat.status === 'Sebagian Rusak' ? 'Rusak' : 'Sehat';
    name = mat.material_name;
    spec = [mat.size, mat.factory_code ? `Kode ${mat.factory_code}` : null].filter(Boolean).join(' · ') || '-';
    color = mat.color_motif || '-';
    purchaseDate = latest ? getStockEntryDate(latest) : mat.purchase_date;
    source = latest?.supplier_name || '-';
    const locs = getMaterialLocationSummary(snapshot, mat);
    location = locs.length > 0 ? locs.map((l) => `${l.location}${l.position ? ` · ${l.position}` : ''}`).join(', ') : 'Stok habis';
    price = mat.harga_beli_terakhir;
    priceSuffix = ` / ${mat.purchase_unit}`;
    timeline = getMaterialTimeline(snapshot, mat);
  }

  const carrier = getLastCarrierInfo(snapshot, timeline, fallbackCarrier);

  // Notulen 10: menu hamburger pojok kanan atas (Edit Unit · SKU Induk · Super Delete khusus Hilang/Dibuang)
  const menuItems: ActionMenuItem[] =
    target.kind === 'ASET'
      ? [
          // Update 2 Des 2026 20:52: urutan baru — Transfer Unit, Dependensi, Edit Unit, Unit Set, Rincian SKU Induk, Super Delete
          {
            label: 'Transfer Unit',
            icon: <Truck />,
            hidden: !canEdit,
            disabledReason: getUnitTransferBlock(snapshot, target.unit),
            onSelect: () => setTransferOpen(true),
          },
          {
            label: target.unit.dependency_unit_ids?.length ? 'Edit Dependensi' : 'Tambah Dependensi',
            icon: <Link2 />,
            hidden: !canEdit,
            onSelect: () => setDepOpen(true),
          },
          { label: 'Edit Unit', icon: <Edit3 />, hidden: !canEdit, onSelect: () => setEditUnitOpen(true) },
          // Update 2 Des 2026 12:51: Edit Unit Set (sudah punya set) / Tambah Unit Set (induk Alat Berat / Mesin & Power Tools)
          {
            label: getAttachedUnits(snapshot, target.unit.unit_id).length > 0 || unitHasSet(snapshot, target.unit) ? 'Edit Unit Set' : 'Tambah Unit Set',
            icon: <Layers />,
            hidden: !canEdit || Boolean(target.unit.parent_set_unit_id) || !isParentEligibleCategory(target.sku?.category),
            onSelect: () => setSetModalOpen(true),
          },
          { label: 'Rincian SKU Induk', icon: <BookOpen />, hidden: !target.sku, onSelect: () => setSkuModal(target.sku) },
          // Update 2 Des 2026 21:11: Super Delete per unit hanya untuk unit Hilang / Dibuang (Material tidak ada di sini)
          {
            label: 'Super Delete',
            icon: <ShieldAlert className="text-red-600" />,
            hidden: !canEdit || !canSuperDeleteUnit(target.unit),
            onSelect: () =>
              setDeleteTarget({ kind: 'UNIT', id: target.unit.unit_id, name: target.sku?.asset_name || target.unit.asset_id, status: target.unit.condition_status }),
          },
        ]
      : [
          { label: inspectOpen ? 'Tutup Rincian Stok' : 'Rincian Stok & Satuan', icon: <Layers />, onSelect: () => setInspectOpen((v) => !v) },
        ];
  const hasMenu = menuItems.some((i) => !i.hidden);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="flex items-center justify-between gap-2">{backBar}</div>

      {/* Section 1 — Banner foto barang (center top) */}
      <PhotoBanner src={photo} alt={name} kind={kindLabel} onOpen={() => setPhotoOpen(true)} />

      <section aria-label="Informasi Unit" className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        {/* Section 2 — ID + status (kiri) · tombol rincian (kanan) */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">{idLabel}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass(status === 'Stok Habis' ? 'Dibuang' : status)}`}>{status}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${kindLabel === 'ASET' ? 'bg-sky-50 text-sky-700' : 'bg-violet-50 text-violet-700'}`}>
              {kindLabel === 'ASET' ? (target.kind === 'ASET' && target.sku?.is_set ? 'Aset · Set' : 'Aset') : 'Material'}
            </span>
            {target.kind === 'ASET' && <UnitSetBadge unit={target.unit} />}
          </div>
          {/* Notulen 11: menu hamburger pindah ke pojok kanan atas card Informasi Unit */}
          <div className="flex shrink-0 items-center gap-1.5">
          {/* Notulen 10: panah kanan dihapus untuk Aset (rincian SKU induk ada di menu hamburger) */}
          {target.kind === 'MATERIAL' && (
            <button
              type="button"
              onClick={() => setInspectOpen((v) => !v)}
              aria-label="Lihat rincian stok material"
              title="Rincian stok & satuan"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-control border border-slate-200 text-slate-700 hover:border-primary hover:bg-primary-soft"
            >
              <ChevronRight className={`h-5 w-5 transition ${inspectOpen ? 'rotate-90' : ''}`} />
            </button>
          )}
          {hasMenu && <ActionMenu label={target.kind === 'ASET' ? `Menu unit ${idLabel}` : `Menu material ${idLabel}`} items={menuItems} />}
          </div>
        </div>

        {/* Section 3 — Info utama (stacking vertikal, rata kiri) */}
        <div className="flex flex-col gap-1">
          {/* Notulen 10: tombol QR (1 ID = 1 QR) sejajar Nama Unit, tanpa outline & tanpa background */}
          <div className="flex items-start justify-between gap-2">
            <h1 className="min-w-0 text-xl font-bold leading-snug text-slate-900 sm:text-2xl">{name}</h1>
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              title={`QR Code ${idLabel}`}
              aria-label={`QR Code ${idLabel}`}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-control border-0 bg-transparent text-slate-700 hover:text-slate-950"
            >
              <QrCode className="h-7 w-7" />
            </button>
          </div>
          <div className="text-sm text-slate-600">{spec}</div>
          <div className="text-sm text-slate-600">Warna / Motif: {color}</div>
          {target.kind === 'ASET' && cleanBrand(target.unit.brand) && (
            <div className="text-sm text-slate-600">
              Merk: <strong className="font-semibold text-slate-800">{cleanBrand(target.unit.brand)}</strong>
            </div>
          )}
        </div>

        {/* Section 4 — Info pembelian */}
        <div className="text-sm text-slate-700">
          Beli: <strong>{formatShortDate(purchaseDate)}</strong> · {source}
        </div>

        {/* Section 5 — Lokasi saat ini (kiri) · Harga beli (kanan) */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
          <div className="flex min-w-0 items-start gap-1.5 text-sm font-semibold text-slate-800">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary-ink" />
            <span className="min-w-0 break-words">{location}</span>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-base font-bold text-slate-900">{formatRupiah(price)}</div>
            <div className="text-xs text-slate-500">Harga beli{priceSuffix}</div>
          </div>
        </div>


        {/* Mode inspect material: stok per lokasi + skala satuan */}
        {target.kind === 'MATERIAL' && inspectOpen && (
          <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="font-bold text-slate-900">
              Total stok: {formatPcsBreakdown(target.material, getMaterialTotalStock(snapshot, target.material.material_id))}
            </div>
            {getMaterialLocationSummary(snapshot, target.material).map((l) => (
              <div key={l.location} className="flex items-center justify-between gap-2">
                <span className="text-slate-700">
                  {l.location}
                  {l.position ? ` · ${l.position}` : ''}
                </span>
                <span className="font-semibold text-slate-900">
                  {l.qty} {getBaseUnitLabel(target.material)}
                  {l.transit > 0 ? ` (+${l.transit} dalam perjalanan)` : ''}
                </span>
              </div>
            ))}
            <div className="text-slate-500">
              Satuan: {target.material.purchase_unit}
              {target.material.unit_scale_id
                ? ` · Skala: ${(() => {
                    const sc = snapshot.master_unit_scales.find((x) => x.scale_id === target.material.unit_scale_id);
                    return sc ? `${sc.scale_name} (${describeScale(sc)})` : '-';
                  })()}`
                : ''}
              {target.material.custom_conversion_note ? ` · ${target.material.custom_conversion_note}` : ''}
            </div>
            <Link href="/material" className="inline-flex w-fit items-center gap-1 font-bold text-slate-900 underline">
              Buka Master Material <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </section>

      {/* Update 2 Des 2026: daftar Unit Set (isi kelengkapan) + status per barang, di bawah Informasi Unit */}
      {target.kind === 'ASET' && <UnitSetSection unit={target.unit} sku={target.sku} />}
      {target.kind === 'ASET' && target.unit.parent_set_unit_id && <ParentSetNotice unit={target.unit} />}
      {target.kind === 'ASET' && <ParentSuggestionCard unit={target.unit} />}
      {target.kind === 'ASET' && <DependencySection unit={target.unit} />}
      {target.kind === 'ASET' && <PriceChangeHistory unitId={target.unit.unit_id} />}

      {/* Section 6 — Card Pembawa & Riwayat Mutasi */}
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-start gap-2 text-sm font-bold text-slate-900">
          <User className="mt-0.5 h-4 w-4 shrink-0 text-primary-ink" />
          <span>
            Pembawa: {carrier.carrier}, <span className="font-semibold text-slate-600">{carrier.status}</span>
          </span>
        </h2>
        <div className="flex items-center gap-1.5 border-t border-slate-200 pt-3 text-xs font-bold uppercase tracking-wide text-slate-500">
          <Clock className="h-3.5 w-3.5" /> Riwayat Mutasi & Status
          <Truck className="ml-auto h-3.5 w-3.5" />
          <span className="normal-case">{timeline.length} catatan</span>
        </div>
        <TimelineList entries={timeline} />
      </section>

      <SkuUnitsModal sku={skuModal} onClose={() => setSkuModal(null)} />
      {photoOpen && <PhotoPopup photo={photo} title={name} subtitle={`${idLabel} · ${location}`} onClose={() => setPhotoOpen(false)} />}
      <QrStickerModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        code={idLabel}
        title={name}
        subtitle={target.kind === 'ASET' ? `${spec !== '-' ? `${spec} · ` : ''}Warna ${color}` : spec !== '-' ? spec : undefined}
        location={location}
      />
      {editUnitOpen && target.kind === 'ASET' && <UnitEditModal unit={target.unit} onClose={() => setEditUnitOpen(false)} />}
      {setModalOpen && target.kind === 'ASET' && <EditUnitSetModal parent={target.unit} onClose={() => setSetModalOpen(false)} />}
      {depOpen && target.kind === 'ASET' && <DependencyModal unit={target.unit} onClose={() => setDepOpen(false)} />}
      <SuperDeleteDialog target={deleteTarget} onClose={() => setDeleteTarget(null)} />
      {transferOpen && target.kind === 'ASET' && <TransferUnitModal unit={target.unit} onClose={() => setTransferOpen(false)} />}
    </div>
  );
}
