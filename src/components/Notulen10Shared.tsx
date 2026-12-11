'use client';

import { isOwnerLike } from '@/lib/roles';
import React, { useMemo, useState } from 'react';
import { Banknote, Camera, ImageOff, Package, Plus, Search, Wrench, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { NumberInput } from '@/components/ui/number-input';
import { SearchInput } from '@/components/ui/search-input';
import { PhotoEditField } from '@/components/Notulen11Shared';
import { UnitPriceEditor, UnitSpecEditor } from '@/components/UnitPriceTools';
import { hasUploadedPhoto, setAssetUnitPhoto } from '@/lib/notulen11Engine';
import { formatRupiah, formatShortDate, isPriceVisible } from '@/lib/inventoryEngine';
import { bulkCreateAssetSkus, bulkCreateMaterials } from '@/lib/notulen9Engine';
import { getInitialPrice, saveInitialPrice, updateAssetUnitInfo, updateMaterialPhoto } from '@/lib/notulen10Engine';
import { compressEvidenceFile, formatBytes } from '@/lib/imageCompression';
import { normalizeText } from '@/lib/categoryEngine';
import { describeScale, getManualUnits, isManualScale } from '@/lib/unitScales';
import type { AssetUnit, MaterialRecord } from '@/types/database';
import { BrandInput } from '@/components/BrandInput';
import { isConsumableCategory } from '@/lib/unitSetEngine';

type Kind = 'ASET' | 'MATERIAL';

const todayStr = () => new Date().toISOString().slice(0, 10);

// ============================================================================
// Modal sederhana (Design System: rounded-card, bg-white → surface di Mode Malam)
// ============================================================================

export function ModalShell({ title, icon, onClose, children }: { title: string; icon?: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-xs shadow-lg"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            {icon}
            {title}
          </h2>
          <button type="button" aria-label="Tutup" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-control text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const inputCls = 'min-h-[44px] w-full rounded-control border border-slate-300 px-3 text-sm';

// ============================================================================
// EDIT HARGA AWAL (Master Data › Master Barang)
// ============================================================================

export function InitialPriceModal({ kind, id, name, onClose }: { kind: Kind; id: string; name: string; onClose: () => void }) {
  const { snapshot, reload, notify } = useAppData();
  const current = snapshot ? getInitialPrice(snapshot, kind, id) : { price: 0, date: null };
  const [price, setPrice] = useState<number>(current.price);
  const [date, setDate] = useState<string>(current.date || todayStr());
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;
  return (
    <ModalShell title="Edit Harga Awal" icon={<Banknote className="h-5 w-5 text-primary-ink" />} onClose={() => !busy && onClose()}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await saveInitialPrice(snapshot, kind, id, price, date);
            notify(`Harga Awal ${name} disimpan & tercatat di Riwayat Harga.`, 'success');
            await reload();
            onClose();
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Gagal menyimpan Harga Awal', 'error');
          } finally {
            setBusy(false);
          }
        }}
        className="flex flex-col gap-3"
      >
        <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
          <div className="font-mono text-[0.6875rem] font-bold text-slate-500">{id}</div>
          <div className="text-sm font-bold text-slate-900">{name}</div>
          {current.price > 0 && (
            <div className="text-slate-500">
              Saat ini: {formatRupiah(current.price)}
              {current.date ? ` · ${formatShortDate(current.date)}` : ''}
            </div>
          )}
        </div>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Harga Awal (Rp) *
          <NumberInput min={0} required value={price} onChange={(e) => setPrice(Number(e.target.value))} placeholder="0" className={inputCls} />
        </label>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Tanggal Harga Awal *
          <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </label>
        <p className="text-[0.6875rem] text-slate-500">
          Disimpan ke data barang dan dicatat sebagai entri <strong>Harga Awal</strong> di Riwayat Harga. Mengubahnya lagi memperbarui entri yang
          sama.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="min-h-[44px] rounded-control border border-slate-300 font-bold text-slate-700">
            Batal
          </button>
          <button type="submit" disabled={busy || !(price > 0)} className="min-h-[44px] rounded-control bg-primary text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50">
            {busy ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

// ============================================================================
// SEARCH BAR PILIH MATERIAL / ASET + SARAN "Buat database baru" (Masuk Suplier)
// ============================================================================

export interface PickerOption {
  id: string;
  name: string;
  detail: string;
  /** Notulen 11: wajib diisi bila picker memakai kind 'ALL' (Aset + Material sekaligus) */
  kind?: Kind;
}

/** Minimal huruf sebelum saran "+ Buat database ... baru" muncul. */
export const QUICK_CREATE_MIN_CHARS = 3;

export function ItemSearchPicker({
  kind,
  options,
  selectedId,
  onSelect,
  onClear,
  onCreateNew,
  canCreate,
}: {
  kind: Kind | 'ALL';
  options: PickerOption[];
  selectedId: string;
  onSelect: (id: string, kind: Kind) => void;
  onClear: () => void;
  onCreateNew: (keyword: string) => void;
  canCreate: boolean;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.id === selectedId) || null;
  const needle = q.trim().toLowerCase();
  const filtered = useMemo(() => {
    const words = needle.split(/\s+/).filter(Boolean);
    const list = words.length
      ? options.filter((o) => {
          const hay = `${o.id} ${o.name} ${o.detail}`.toLowerCase();
          return words.every((w) => hay.includes(w));
        })
      : options;
    return list.slice(0, 60);
  }, [options, needle]);
  const exactName = options.some((o) => normalizeText(o.name) === normalizeText(q));
  const showCreate = canCreate && q.trim().length >= QUICK_CREATE_MIN_CHARS && !exactName;
  const label = kind === 'ASET' ? 'Aset' : kind === 'MATERIAL' ? 'Material' : 'Barang (Aset / Material)';
  const kindOf = (o: PickerOption): Kind => o.kind || (kind === 'ALL' ? 'MATERIAL' : kind);
  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 z-[1] h-4 w-4 text-slate-400" />
        <SearchInput
          value={open ? q : selected ? `${selected.name} · ${selected.detail}` : q}
          onValueChange={(v) => {
            setQ(v);
            setOpen(true);
          }}
          onClear={() => {
            if (selected && !open) onClear();
          }}
          onFocus={() => {
            setOpen(true);
            setQ('');
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            // Enter di kolom cari tidak boleh mengirim form Nota Kedatangan
            if (e.key === 'Enter') {
              e.preventDefault();
              if (filtered.length === 1) {
                onSelect(filtered[0].id, kindOf(filtered[0]));
                setOpen(false);
                setQ('');
              }
            }
          }}
          placeholder={
            kind === 'ASET' ? 'Cari nama / kode SKU aset...' : kind === 'MATERIAL' ? 'Cari nama / kode material...' : 'Cari Aset atau Material (nama / kode)...'
          }
          aria-label={`Cari ${label}`}
          className="min-h-[42px] w-full rounded-control border border-slate-300 bg-white pl-9 text-xs font-medium"
        />
      </div>
      {open && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-control border border-slate-200 bg-white p-1 shadow-xl">
          {filtered.length === 0 && !showCreate && (
            <div className="px-3 py-2.5 text-xs text-slate-500">
              {label} tidak ditemukan.
              {canCreate && q.trim().length < QUICK_CREATE_MIN_CHARS ? ` Ketik minimal ${QUICK_CREATE_MIN_CHARS} huruf untuk membuat ${label} baru.` : ''}
            </div>
          )}
          {filtered.map((o) => (
            <button
              key={`${kindOf(o)}|${o.id}`}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onSelect(o.id, kindOf(o));
                setOpen(false);
                setQ('');
              }}
              className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-primary-soft"
            >
              {kindOf(o) === 'ASET' ? <Wrench className="h-3.5 w-3.5 shrink-0 text-slate-400" /> : <Package className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
              <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">
                {o.name} <span className="font-medium text-slate-500">· {o.detail}</span>
              </span>
              {kind === 'ALL' && (
                <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[0.625rem] font-medium text-slate-700">
                  {kindOf(o) === 'ASET' ? 'Aset' : 'Material'}
                </span>
              )}
            </button>
          ))}
          {showCreate && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onCreateNew(q.trim());
                setOpen(false);
                setQ('');
              }}
              className="mt-0.5 flex w-full items-center gap-1.5 rounded-lg border-t border-slate-200 px-2.5 py-2.5 text-left text-xs font-bold text-primary-ink hover:bg-primary-soft"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="min-w-0 break-words">
                Buat database {kind === 'ALL' ? 'barang' : label} baru: &lsquo;{q.trim()}&rsquo;
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// POP-UP BUAT BARANG CEPAT (langsung dari Mutasi Barang › Masuk Suplier)
// ============================================================================

export interface QuickCreatedLine {
  kind: Kind;
  id: string;
  qty: number;
  price: number;
  color: string;
  isFifo: boolean;
  /** satuan beli material yang dipilih di pop-up (Aset = Unit) */
  unit?: string;
  /** Update 11 Des 2026: skala "hitung nyata" (hebel) — jumlah Biji nyata yang datang */
  baseQty?: number | null;
}

export function QuickCreateItemModal({
  kind: initialKind,
  initialName,
  onClose,
  onCreated,
  allowKindSwitch = false,
  purpose = 'SUPPLIER',
  originLabel,
}: {
  kind: Kind;
  initialName: string;
  onClose: () => void;
  onCreated: (line: QuickCreatedLine) => void;
  /** Notulen 11: tampilkan pilihan tipe barang Aset / Material di dalam pop-up */
  allowKindSwitch?: boolean;
  /** Update 4 Des 2026: 'REQUIREMENT' = dari Kebutuhan Alat/Material Master Progres/Task (tanpa jumlah, harga, FIFO) */
  purpose?: 'SUPPLIER' | 'REQUIREMENT';
  /** asal pembuatan, disimpan sebagai penanda "Dibuat cepat" (mis. "Master Task: Pengecoran") */
  originLabel?: string;
}) {
  const forReq = purpose === 'REQUIREMENT';
  const { snapshot, reload, notify } = useAppData();
  const [kind, setKind] = useState<Kind>(initialKind);
  const categories = (snapshot?.master_categories || []).filter((c) => c.category_type === kind);
  const units = snapshot ? getManualUnits(snapshot.master_unit_scales) : [];
  const [name, setName] = useState(initialName);
  const [size, setSize] = useState('');
  const [category, setCategory] = useState(categories[0]?.category_name || '');
  const switchKind = (k: Kind) => {
    setKind(k);
    const cats = (snapshot?.master_categories || []).filter((c) => c.category_type === k);
    setCategory(cats[0]?.category_name || '');
    if (k === 'ASET') setQty((v) => Math.max(1, Math.round(v)));
  };
  const [unit, setUnit] = useState(units.includes('Sak') ? 'Sak' : units[0] || 'Sak');
  // Update 11 Des 2026: pilih skala dari Master Skala Satuan (bukan hanya Manual)
  const scaleList = (snapshot?.master_unit_scales || []).filter((s) => s.item_scope === 'MATERIAL' && !isManualScale(s));
  const [scaleId, setScaleId] = useState('');
  const [baseQty, setBaseQty] = useState<number | null>(null);
  const [color, setColor] = useState('');
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(0);
  const [isFifo, setIsFifo] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;
  const label = kind === 'ASET' ? 'Aset' : 'Material';
  const showPrices = isPriceVisible();
  const scale = kind === 'MATERIAL' ? scaleList.find((s) => s.scale_id === scaleId) : undefined;
  const buyUnit = kind === 'ASET' ? 'Unit' : scale ? scale.level_1_unit : unit;
  const uncertain = Boolean(scale?.uncertain_conversion && scale.level_2_unit && !scale.level_3_unit && !forReq);
  const baseSuggest = uncertain ? Math.round(qty * Math.max(1, Math.round(Number(scale?.default_l1_to_l2 || 1)))) : 0;
  const baseValue = baseQty ?? baseSuggest;

  return (
    <ModalShell
      title={`Buat ${label} Baru`}
      icon={kind === 'ASET' ? <Wrench className="h-5 w-5 text-primary-ink" /> : <Package className="h-5 w-5 text-primary-ink" />}
      onClose={() => !busy && onClose()}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          setBusy(true);
          try {
            const row = {
              name: name.trim(),
              size: size.trim() || '-',
              category,
              unit: kind === 'MATERIAL' ? buyUnit : undefined,
              scaleId: kind === 'MATERIAL' ? scale?.scale_id || null : null,
            };
            const meta = originLabel ? { source: 'QUICK_CREATE' as const, source_label: originLabel } : undefined;
            const res =
              kind === 'ASET'
                ? await bulkCreateAssetSkus(snapshot, [row], meta)
                : await bulkCreateMaterials(snapshot, [row], categories[0]?.category_name || 'Material Umum', meta);
            let id = res.ids[0];
            if (!id) {
              // Nama + ukuran sudah ada: pakai data yang ada (tidak membuat data ganda)
              const k = `${normalizeText(row.name)}|${normalizeText(row.size)}`;
              id =
                kind === 'ASET'
                  ? snapshot.assets.find((a) => !a.is_archived && `${normalizeText(a.asset_name)}|${normalizeText(a.size)}` === k)?.asset_id || ''
                  : snapshot.materials.find((m) => !m.is_archived && `${normalizeText(m.material_name)}|${normalizeText(m.size)}` === k)?.material_id || '';
              if (!id) throw new Error(`${label} gagal dibuat.`);
              notify(`${label} "${row.name}" sudah ada di database — dipakai data yang ada.`, 'info');
            } else {
              notify(forReq ? `${label} baru ${id} dibuat & dipilih sebagai kebutuhan.` : `${label} baru ${id} dibuat & dimasukkan ke keranjang Masuk Suplier.`, 'success');
            }
            await reload();
            onCreated({
              kind,
              id,
              qty: kind === 'ASET' ? Math.max(1, Math.round(qty)) : qty,
              price,
              color: color.trim() || 'Standar',
              isFifo,
              unit: buyUnit,
              baseQty: uncertain ? Math.round(baseValue) : null,
            });
            onClose();
          } catch (err) {
            notify(err instanceof Error ? err.message : `Gagal membuat ${label}`, 'error');
          } finally {
            setBusy(false);
          }
        }}
        className="flex flex-col gap-3"
      >
        {allowKindSwitch && (
          <div className="flex flex-col gap-1">
            <span className="font-bold text-slate-700">Tipe Barang *</span>
            <div className="grid grid-cols-2 gap-1 rounded-control bg-slate-100 p-1" role="radiogroup" aria-label="Tipe barang">
              {(['ASET', 'MATERIAL'] as Kind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => switchKind(k)}
                  className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-sm font-semibold ${
                    kind === k ? 'bg-primary text-primary-fg shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {k === 'ASET' ? <Wrench className="h-4 w-4" /> : <Package className="h-4 w-4" />}
                  {k === 'ASET' ? 'Aset' : 'Material'}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Nama {label} *
          <input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Ukuran / Spesifikasi
            <input value={size} onChange={(e) => setSize(e.target.value)} placeholder="Misal 3 inch" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Kategori
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputCls} bg-white px-2`}>
              {categories.length === 0 && <option value="">{kind === 'ASET' ? 'Peralatan' : 'Material Umum'}</option>}
              {categories.map((c) => (
                <option key={c.category_id} value={c.category_name}>
                  {c.category_name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {kind === 'MATERIAL' ? (
          <div className={`grid gap-2 ${scale ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Skala Satuan
              <select
                value={scaleId}
                onChange={(e) => {
                  setScaleId(e.target.value);
                  setBaseQty(null);
                }}
                className={`${inputCls} bg-white px-2`}
              >
                <option value="">Manual (satuan bebas)</option>
                {scaleList.map((s) => (
                  <option key={s.scale_id} value={s.scale_id}>
                    {s.scale_name}
                  </option>
                ))}
              </select>
              {scale && <span className="text-[0.6875rem] font-medium text-slate-500">{describeScale(scale)}</span>}
            </label>
            {!scale && (
              <label className="flex flex-col gap-1 font-bold text-slate-700">
                Satuan Beli
                <select value={unit} onChange={(e) => setUnit(e.target.value)} className={`${inputCls} bg-white px-2`}>
                  {units.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        ) : (
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Warna
            <input value={color} onChange={(e) => setColor(e.target.value)} placeholder="Standar" className={inputCls} />
          </label>
        )}
        {!forReq && (
        <div className={`grid gap-2 ${showPrices ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Jumlah ({buyUnit})
            <NumberInput min={kind === 'ASET' ? 1 : 0} decimals={kind === 'ASET' ? 0 : uncertain ? 3 : 2} value={qty} onChange={(e) => setQty(Number(e.target.value))} className={inputCls} />
          </label>
          {uncertain && (
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Jumlah {scale?.level_2_unit} nyata
              <NumberInput min={0} value={baseValue} onChange={(e) => setBaseQty(Number(e.target.value))} className={inputCls} />
            </label>
          )}
          {showPrices && (
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Harga / {buyUnit} (Rp)
              <NumberInput min={0} value={price} onChange={(e) => setPrice(Number(e.target.value))} className={inputCls} />
            </label>
          )}
        </div>
        )}
        {kind === 'MATERIAL' && !forReq && (
          <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <input type="checkbox" checked={isFifo} onChange={(e) => setIsFifo(e.target.checked)} />
            Metode FIFO (material bisa mengeras)
          </label>
        )}
        <p className="text-[0.6875rem] text-slate-500">
          {forReq
            ? `${label} baru disimpan ke database (stok awal 0) lalu langsung dipilih sebagai kebutuhan; isi Jumlah dibutuhkan setelahnya.`
            : `${label} baru disimpan ke database (stok awal 0), lalu langsung masuk keranjang Masuk Suplier.`}{' '}
          Detail lain (foto) bisa dilengkapi nanti di Master {label}.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="min-h-[44px] rounded-control border border-slate-300 font-bold text-slate-700">
            Batal
          </button>
          <button
            type="submit"
            disabled={busy || !name.trim() || (!forReq && !(qty > 0)) || (uncertain && !(baseValue >= 1))}
            className="min-h-[44px] rounded-control bg-primary text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
          >
            {busy ? 'Menyimpan...' : forReq ? 'Simpan & Pilih' : 'Simpan & Masukkan'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

// ============================================================================
// EDIT UNIT (halaman Detail Unit, menu hamburger)
// ============================================================================

export function UnitEditModal({ unit, onClose }: { unit: AssetUnit; onClose: () => void }) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const fixedStatus = ['Dibuang', 'Hilang'].includes(unit.condition_status);
  const [color, setColor] = useState(unit.color || '');
  const [serial, setSerial] = useState(unit.serial_number || '');
  const [position, setPosition] = useState(unit.position_detail || '');
  const [condition, setCondition] = useState<'Sehat' | 'Rusak'>(unit.condition_status === 'Rusak' ? 'Rusak' : 'Sehat');
  const [damage, setDamage] = useState(unit.damage_detail || '');
  const [brand, setBrand] = useState(unit.brand || '');
  // Notulen 11: Edit Foto langsung dari form Edit Unit (foto lama diganti saat Simpan)
  const [newPhoto, setNewPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!snapshot || !activeUser) return null;
  const isOwner = isOwnerLike(activeUser.role);
  const lockHealthy = unit.condition_status === 'Rusak' && !isOwner;
  // Update 2 Des 2026 20:52: Merk hanya untuk kategori Consumables (atau unit yang sudah punya merk)
  const unitSku = snapshot.assets.find((a) => a.asset_id === unit.asset_id);
  const showBrand = isConsumableCategory(unitSku?.category) || Boolean(unit.brand);
  return (
    <ModalShell title={`Edit Unit ${unit.unit_id}`} icon={<Wrench className="h-5 w-5 text-primary-ink" />} onClose={() => !busy && onClose()}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await updateAssetUnitInfo(snapshot, unit.unit_id, {
              color,
              serial_number: serial,
              position_detail: position,
              condition_status: condition,
              damage_detail: damage,
              brand: showBrand ? brand : undefined,
            });
            let skuSynced = false;
            if (newPhoto) skuSynced = (await setAssetUnitPhoto(snapshot, unit.unit_id, newPhoto)).skuSynced;
            notify(`Unit ${unit.unit_id} diperbarui${newPhoto ? ` · foto baru disimpan${skuSynced ? ' (foto Master SKU ikut berganti)' : ''}` : ''}.`, 'success');
            await reload();
            onClose();
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Gagal menyimpan unit', 'error');
          } finally {
            setBusy(false);
          }
        }}
        className="flex flex-col gap-3"
      >
        <PhotoEditField
          label="Foto Unit"
          value={newPhoto || unit.photo_url}
          hasUpload={Boolean(newPhoto) || hasUploadedPhoto(unit.photo_url, unit.photo_source)}
          onChange={(url) => setNewPhoto(url)}
          disabled={busy}
        />
        {/* Update 2 Des 2026 21:19: Edit Harga / Input Harga Awal Beli (simpan terpisah, tercatat di riwayat harga) */}
        <UnitPriceEditor unit={unit} />
        <UnitSpecEditor unit={unit} />
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Warna
            <input value={color} onChange={(e) => setColor(e.target.value)} placeholder="Standar" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Nomor Seri (S/N)
            <input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="Opsional" className={inputCls} />
          </label>
        </div>
        {showBrand && (
          <div className="flex flex-col gap-1">
            <label htmlFor="edit-unit-brand" className="font-bold text-slate-700">
              Merk
            </label>
            <BrandInput id="edit-unit-brand" value={brand} onChange={setBrand} disabled={busy} />
            <span className="text-[0.6875rem] text-slate-500">Merk tidak memisah SKU; bisa dicari di search bar Aset.</span>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <span className="font-bold text-slate-700">Lokasi saat ini</span>
          <div className="rounded-control border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-800">{unit.current_location}</div>
          <span className="text-[0.6875rem] text-slate-500">Pindah gudang / proyek lewat Mutasi Barang agar riwayat & Cross-Check tercatat.</span>
        </div>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Posisi Akurat (rak / area)
          <input value={position} onChange={(e) => setPosition(e.target.value)} placeholder="Misal Rak A-2" className={inputCls} />
        </label>
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Kondisi
          {fixedStatus ? (
            <div className="rounded-control border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-800">{unit.condition_status}</div>
          ) : (
            <select value={condition} onChange={(e) => setCondition(e.target.value as 'Sehat' | 'Rusak')} className={`${inputCls} bg-white px-2`}>
              <option value="Sehat" disabled={lockHealthy}>
                Sehat{lockHealthy ? ' (lewat Perbaikan + ACC Owner)' : ''}
              </option>
              <option value="Rusak">Rusak</option>
            </select>
          )}
        </label>
        {!fixedStatus && condition === 'Rusak' && (
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Detail Kerusakan
            <input value={damage} onChange={(e) => setDamage(e.target.value)} placeholder="Misal kabel putus" className={inputCls} />
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="min-h-[44px] rounded-control border border-slate-300 font-bold text-slate-700">
            Batal
          </button>
          <button type="submit" disabled={busy} className="min-h-[44px] rounded-control bg-primary text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50">
            {busy ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

// ============================================================================
// FOTO MATERIAL (lihat / unggah) — menu hamburger card Master Material
// ============================================================================

export function MaterialPhotoModal({ material, canEdit, onClose }: { material: MaterialRecord; canEdit: boolean; onClose: () => void }) {
  const { snapshot, reload, notify } = useAppData();
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;
  const photo = material.motif_photo_url;
  return (
    <ModalShell title="Foto Material" onClose={() => !busy && onClose()}>
      <div>
        <div className="font-mono text-[0.6875rem] font-bold text-slate-500">{material.material_id}</div>
        <div className="text-sm font-bold text-slate-900">{material.material_name}</div>
        {material.color_motif && <div className="text-slate-500">{material.color_motif}</div>}
      </div>
      {photo ? (
        <img src={photo} alt={`Foto ${material.material_name}`} className="max-h-[55dvh] w-full rounded-control border border-slate-200 object-contain" />
      ) : (
        <div className="grid aspect-[4/3] w-full place-items-center rounded-control border border-dashed border-slate-300 text-slate-400">
          <div className="flex flex-col items-center gap-2">
            <ImageOff className="h-10 w-10" />
            <span className="text-xs font-medium">Foto belum diunggah</span>
          </div>
        </div>
      )}
      {canEdit && (
        <div className={`grid gap-2 ${photo ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-control bg-primary px-3 text-sm font-semibold text-primary-fg hover:bg-primary-hover">
            <Camera className="h-4 w-4" /> {busy ? 'Menyimpan...' : photo ? 'Ganti Foto' : 'Unggah Foto'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={busy}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setBusy(true);
                try {
                  const c = await compressEvidenceFile(f);
                  await updateMaterialPhoto(snapshot, material.material_id, c.dataUrl);
                  notify(`Foto material disimpan (${formatBytes(c.compressedBytes)}).`, 'success');
                  await reload();
                  onClose();
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Gagal mengunggah foto', 'error');
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
          {photo && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await updateMaterialPhoto(snapshot, material.material_id, null);
                  notify('Foto material dihapus.', 'success');
                  await reload();
                  onClose();
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Gagal menghapus foto', 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="min-h-[44px] rounded-control border border-slate-400 bg-transparent text-xs font-bold text-red-700"
            >
              Hapus Foto
            </button>
          )}
        </div>
      )}
    </ModalShell>
  );
}
