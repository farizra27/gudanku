'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ImageIcon,
  Package,
  Plus,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';
import { SignatureModalField } from '@/components/SignatureModalField';
import { useOverflowCompact } from '@/hooks/useOverflowCompact';
import { PhotoPopup } from '@/components/PhotoPopup';
import {
  compressEvidenceFile,
  formatBytes,
  generateSamplePhoto,
  type CompressedPhotoResult,
} from '@/lib/imageCompression';
import {
  convertToBasePcs,
  formatPcsBreakdown,
  formatProjectStatusLabel,
  formatShortDate,
  getBaseUnitLabel,
  getItemPhoto,
  getMaterialAvailableTotal,
  getPositionSuggestions,
  getProjectMaterialBalance,
  getSelectableUnits,
  getStockEntryDate,
  getWarehouseBatchesInOrder,
  getWarehouses,
  isTransitLocation,
  isWarehouseLocation,
  normalizeLocation,
  previewMaterialAllocation,
  submitInterProjectTransfer,
  submitOutboundCart,
  submitReturnCart,
  submitWarehouseTransfer,
} from '@/lib/inventoryEngine';
import { applyCrosscheckRule, CROSSCHECK_MIN_QTY } from '@/lib/crosscheckEngine';
import type { AppDatabaseSnapshot, UserRecord } from '@/types/database';
import { NumberInput } from '@/components/ui/number-input';
import { SearchInput } from '@/components/ui/search-input';

export type TransferMode = 'outbound' | 'inter' | 'return' | 'warehouse';

export const TRANSFER_MODE_LABEL: Record<TransferMode, string> = {
  outbound: 'Kirim Barang ke Proyek',
  inter: 'Transfer Antar Proyek',
  return: 'Retur Sisa & Alat',
  // Notulen 11: mode khusus Gudang → Gudang
  warehouse: 'Transfer antar Gudang',
};

export interface CartLine {
  key: string; // `${kind}|${id}|${origin}`
  kind: 'ASET' | 'MATERIAL';
  id: string;
  origin: string; // nama lokasi asal (gudang / proyek)
  qty: number;
  unit: string;
  condition?: 'Sehat' | 'Rusak';
  damage_detail?: string;
  preferred_stock_id?: string | null;
  suggestion_key?: string; // asal dari Saran Retur (anti duplikasi)
}

export type Carts = Record<TransferMode, CartLine[]>;
export const EMPTY_CARTS: Carts = { outbound: [], inter: [], return: [], warehouse: [] };
export const EMPTY_MODE_TEXT: Record<TransferMode, string> = { outbound: '', inter: '', return: '', warehouse: '' };

export function lineKey(kind: 'ASET' | 'MATERIAL', id: string, origin: string) {
  return `${kind}|${id}|${origin}`;
}

/** Lokasi asal yang valid per mode: Kirim & Antar Gudang = gudang; Antar Proyek & Retur = proyek. */
export function originKindForMode(mode: TransferMode): 'GUDANG' | 'PROYEK' {
  return mode === 'outbound' || mode === 'warehouse' ? 'GUDANG' : 'PROYEK';
}

interface ItemOption {
  value: string;
  kind: 'ASET' | 'MATERIAL';
  id: string;
  name: string;
  location: string;
  available: number;
  availableLabel: string;
  searchText: string;
}

/** Opsi dropdown barang: 1 baris = 1 barang di 1 lokasi. Pencarian mencakup ID, S/N, Kode Pabrik. */
export function buildItemOptions(snapshot: AppDatabaseSnapshot, mode: TransferMode): ItemOption[] {
  const out: ItemOption[] = [];
  const originKind = originKindForMode(mode);
  const projectByName = new Map(snapshot.projects.map((p) => [p.project_name, p]));
  // Aset: kelompokkan unit per SKU + lokasi
  const groups = new Map<string, { skuId: string; loc: string; units: typeof snapshot.asset_units }>();
  for (const u of snapshot.asset_units) {
    if (['Dibuang', 'Hilang'].includes(u.condition_status)) continue;
    if (mode !== 'return' && u.condition_status !== 'Sehat') continue;

    const loc = normalizeLocation(u.current_location);
    if (isTransitLocation(loc)) continue; // Notulen 6: unit Dalam Perjalanan belum bisa dikirim lagi
    const isWh = isWarehouseLocation(loc);
    if (originKind === 'GUDANG' ? !isWh : isWh) continue;
    const k = `${u.asset_id}|${loc}`;
    const g = groups.get(k) || { skuId: u.asset_id, loc, units: [] };
    g.units.push(u);
    groups.set(k, g);
  }
  for (const g of groups.values()) {
    const sku = snapshot.assets.find((a) => a.asset_id === g.skuId);
    if (!sku || sku.is_archived) continue;
    out.push({
      value: lineKey('ASET', sku.asset_id, g.loc),
      kind: 'ASET',
      id: sku.asset_id,
      name: `${sku.asset_name}${sku.size ? ` ${sku.size}` : ''}`,
      location: g.loc,
      available: g.units.length,
      availableLabel: `${g.units.length} Unit`,
      searchText: [
        sku.asset_name,
        sku.size,
        sku.asset_id,
        g.loc,
        ...g.units.map((u) => u.unit_id),
        ...g.units.map((u) => u.serial_number || ''),
      ]
        .join(' ')
        .toLowerCase(),
    });
  }
  // Material
  for (const m of snapshot.materials) {
    const base = [m.material_name, m.size, m.material_id, m.factory_code || '', m.color_motif || ''];
    if (originKind === 'GUDANG') {
      for (const w of getWarehouses(snapshot)) {
        const qty = getMaterialAvailableTotal(m.material_id, snapshot.material_stocks, w.warehouse_name);
        if (qty <= 0) continue;
        out.push({
          value: lineKey('MATERIAL', m.material_id, w.warehouse_name),
          kind: 'MATERIAL',
          id: m.material_id,
          name: `${m.material_name}${m.size ? ` ${m.size}` : ''}`,
          location: w.warehouse_name,
          available: qty,
          availableLabel: `${qty} ${getBaseUnitLabel(m)}`,
          searchText: [...base, w.warehouse_name].join(' ').toLowerCase(),
        });
      }
    } else {
      for (const p of projectByName.values()) {
        const bal = getProjectMaterialBalance(snapshot, p.project_id, m.material_id);
        if (bal <= 0) continue;
        out.push({
          value: lineKey('MATERIAL', m.material_id, p.project_name),
          kind: 'MATERIAL',
          id: m.material_id,
          name: `${m.material_name}${m.size ? ` ${m.size}` : ''}`,
          location: p.project_name,
          available: bal,
          availableLabel: `${bal} ${getBaseUnitLabel(m)}`,
          searchText: [...base, p.project_name].join(' ').toLowerCase(),
        });
      }
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.location.localeCompare(b.location));
}

/** Dropdown pencarian barang: kiri "[Nama] ([Lokasi])", kanan "[Jumlah]". ID tidak ditampilkan. */
function ItemSearchSelect({
  options,
  selected,
  onSelect,
  disabledReason,
  disabled,
}: {
  options: ItemOption[];
  selected: ItemOption | null;
  onSelect: (o: ItemOption) => void;
  disabledReason: (o: ItemOption) => string | null;
  disabled?: boolean;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle ? options.filter((o) => needle.split(/\s+/).every((w) => o.searchText.includes(w))) : options;
    return list.slice(0, 80);
  }, [options, q]);
  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 z-[1] h-4 w-4 text-slate-400" />
        <SearchInput
          value={open ? q : selected ? `${selected.name} (${selected.location})` : q}
          onValueChange={(v) => {
            setQ(v);
            setOpen(true);
          }}
          onFocus={() => {
            setOpen(true);
            setQ('');
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          disabled={disabled}
          placeholder="Cari nama, ID, S/N, atau Kode Pabrik..."
          className="min-h-[42px] w-full rounded-control border border-slate-300 bg-white pl-9 pr-3 text-xs font-medium"
        />
      </div>
      {open && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-control border border-slate-200 bg-white p-1 shadow-xl">
          {filtered.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-500">Barang tidak ditemukan.</div>
          ) : (
            filtered.map((o) => {
              const reason = disabledReason(o);
              return (
                <button
                  key={o.value}
                  type="button"
                  disabled={Boolean(reason)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onSelect(o);
                    setOpen(false);
                    setQ('');
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${
                    reason ? 'cursor-not-allowed opacity-50' : 'hover:bg-primary-soft'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {o.kind === 'ASET' ? (
                      <Wrench className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    ) : (
                      <Package className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}
                    <span className="truncate font-semibold text-slate-900">
                      {o.name} <span className="font-medium text-slate-500">({o.location})</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-right font-bold text-slate-700">
                    {reason ? <span className="text-[0.625rem] font-bold text-red-600">{reason}</span> : o.availableLabel}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function TransferCart({
  snapshot,
  activeUser,
  canTransact,
  mode,
  setMode,
  carts,
  setCarts,
  dest,
  setDest,
  position,
  setPosition,
  notify,
  onDone,
}: {
  snapshot: AppDatabaseSnapshot;
  activeUser: UserRecord;
  canTransact: boolean;
  mode: TransferMode;
  setMode: (m: TransferMode) => void;
  carts: Carts;
  setCarts: React.Dispatch<React.SetStateAction<Carts>>;
  dest: Record<TransferMode, string>;
  setDest: React.Dispatch<React.SetStateAction<Record<TransferMode, string>>>;
  position: Record<TransferMode, string>;
  setPosition: React.Dispatch<React.SetStateAction<Record<TransferMode, string>>>;
  notify: (m: string, k?: 'success' | 'error' | 'info') => void;
  onDone: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<ItemOption | null>(null);
  const {
    containerRef: modeBarRef,
    contentRef: modeToggleRef,
    labelRef: modeLabelRef,
    compact: modeCompact,
  } = useOverflowCompact<HTMLDivElement, HTMLDivElement, HTMLSpanElement>();
  const [qty, setQty] = useState(1);
  const [unit, setUnit] = useState('Unit');
  const [cond, setCond] = useState<'Sehat' | 'Rusak'>('Sehat');
  const [dmg, setDmg] = useState('');
  const [countedBy, setCountedBy] = useState('');
  const [carrier, setCarrier] = useState('Pak Made');
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<CompressedPhotoResult | null>(null);
  const [sig, setSig] = useState('');
  const [sigReset, setSigReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [photoView, setPhotoView] = useState<{ title: string; subtitle: string; photo: string | null } | null>(null);

  const lines = carts[mode] || [];
  const cartOrigin = lines[0]?.origin || null;
  const destination = dest[mode] || '';
  // Notulen 11: Transfer antar Gudang — pilihan Gudang Asal (keranjang terisi = terkunci ke asal keranjang)
  const [whOrigin, setWhOrigin] = useState('');
  const effectiveWhOrigin = mode === 'warehouse' ? cartOrigin || whOrigin : '';
  const allOptions = useMemo(() => buildItemOptions(snapshot, mode), [snapshot, mode]);
  const options = useMemo(
    () => (effectiveWhOrigin ? allOptions.filter((o) => o.location === effectiveWhOrigin) : allOptions),
    [allOptions, effectiveWhOrigin]
  );
  const projectByName = new Map(snapshot.projects.map((p) => [p.project_name, p]));
  const warehouses = getWarehouses(snapshot);

  // Opsi Lokasi Tujuan per mode
  const destOptions: Array<{ value: string; label: string; group: string; disabled: boolean }> = (() => {
    const projSorted = [...snapshot.projects].sort((a, b) => {
      const rank = (x: typeof a) => (x.status === 'BERJALAN' ? 0 : x.status === 'TERJADWAL' ? 1 : 2);
      return rank(a) - rank(b) || a.project_name.localeCompare(b.project_name);
    });
    const proj = projSorted.map((p) => {
      const same = p.project_name === cartOrigin;
      const notActive = p.status !== 'BERJALAN';
      return {
        value: p.project_name,
        group: 'Proyek Aktif',
        disabled: same || notActive,
        label: `${p.project_name}${
          same
            ? ' — lokasi sama dengan asal'
            : notActive
            ? p.status === 'TERJADWAL'
              ? ` — Belum Mulai (Terjadwal ${formatShortDate(p.start_date)})`
              : ` — ${formatProjectStatusLabel(p.status)} (tidak dapat dipilih)`
            : ''
        }`,
      };
    });
    const wh = warehouses.map((w) => {
      const same = w.warehouse_name === cartOrigin;
      return {
        value: w.warehouse_name,
        group: 'Gudang Tujuan',
        disabled: same,
        label: `${w.warehouse_name}${same ? ' — lokasi sama dengan asal' : ''}`,
      };
    });
    // Notulen 11: Gudang → Gudang kini punya mode sendiri (Transfer antar Gudang)
    if (mode === 'outbound') return proj;
    if (mode === 'inter') return proj;
    return wh;
  })();

  const destIsWarehouse = Boolean(destination) && isWarehouseLocation(destination) && !projectByName.has(destination);
  const positionOptions = destination ? getPositionSuggestions(snapshot, destIsWarehouse ? destination : '__PROYEK__') : [];

  const disabledReason = (o: ItemOption): string | null => {
    if (destination && o.location === destination) return 'Lokasi sama dengan tujuan';
    if (cartOrigin && o.location !== cartOrigin) return `Beda asal (keranjang: ${cartOrigin})`;
    return null;
  };

  const selectItem = (o: ItemOption) => {
    setSelected(o);
    if (o.kind === 'MATERIAL') {
      const m = snapshot.materials.find((x) => x.material_id === o.id);
      setUnit(getSelectableUnits(m)[0] || 'Biji');
    } else {
      setUnit('Unit');
    }
    setQty(1);
  };

  const addLine = () => {
    if (!selected) return;
    const reason = disabledReason(selected);
    if (reason) {
      notify(
        reason.startsWith('Beda asal')
          ? `1 keranjang wajib dari 1 lokasi asal (${cartOrigin}). Kirim barang dari ${selected.location} secara terpisah.`
          : `${selected.name}: lokasi asal sama dengan tujuan.`,
        'error'
      );
      return;
    }
    const n = Math.max(1, Number(qty || 1));
    const key = lineKey(selected.kind, selected.id, selected.location);
    setCarts((prev) => {
      const cur = prev[mode];
      const ex = cur.find((l) => l.key === key && (selected.kind === 'MATERIAL' ? l.unit === unit : l.condition === cond));
      const next = ex
        ? cur.map((l) => (l === ex ? { ...l, qty: l.qty + n } : l))
        : [
            ...cur,
            {
              key,
              kind: selected.kind,
              id: selected.id,
              origin: selected.location,
              qty: n,
              unit: selected.kind === 'ASET' ? 'Unit' : unit,
              condition: mode === 'return' && selected.kind === 'ASET' ? cond : undefined,
              damage_detail: mode === 'return' && cond === 'Rusak' ? dmg : undefined,
            },
          ];
      return { ...prev, [mode]: next };
    });
    setDmg('');
  };

  const removeLine = (idx: number) => setCarts((prev) => ({ ...prev, [mode]: prev[mode].filter((_, i) => i !== idx) }));

  const handlePhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const res = await compressEvidenceFile(file);
      setPhoto(res);
      notify(`Foto bukti terkompresi menjadi ${formatBytes(res.compressedBytes)}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal kompres foto', 'error');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cartOrigin) {
      notify('Keranjang masih kosong.', 'error');
      return;
    }
    if (!destination) {
      notify('Pilih Lokasi Tujuan.', 'error');
      return;
    }
    if (new Set(lines.map((l) => l.origin)).size > 1) {
      notify('Seluruh barang dalam 1 keranjang wajib berasal dari 1 lokasi asal yang sama.', 'error');
      return;
    }
    const header = {
      handed_by: countedBy || activeUser.full_name,
      received_by: carrier,
      notes,
      evidence_photo_url: photo?.dataUrl || '',
      signature_url: sig,
      destination_position: position[mode] || null,
    };
    const assetItems = lines.filter((l) => l.kind === 'ASET').map((l) => ({ asset_id: l.id, qty_moved: l.qty }));
    const materialItems = lines
      .filter((l) => l.kind === 'MATERIAL')
      .map((l) => ({ material_id: l.id, qty: l.qty, unit: l.unit, preferred_stock_id: l.preferred_stock_id || null }));
    setBusy(true);
    try {
      let res: { batchId: string; totalUnitsMoved: number };
      if (mode === 'outbound' || mode === 'warehouse') {
        const destProj = projectByName.get(destination);
        res = destProj
          ? await submitOutboundCart(snapshot, {
              ...header,
              project_id: destProj.project_id,
              origin_location: cartOrigin,
              assetItems,
              materialItems,
            })
          : await submitWarehouseTransfer(snapshot, {
              ...header,
              origin_warehouse: cartOrigin,
              destination_warehouse: destination,
              assetItems,
              materialItems,
            });
      } else if (mode === 'inter') {
        const from = projectByName.get(cartOrigin);
        const to = projectByName.get(destination);
        res = await submitInterProjectTransfer(snapshot, {
          ...header,
          origin_project_id: from?.project_id || '',
          destination_project_id: to?.project_id || '',
          assetItems,
          materialItems,
        });
      } else {
        const from = projectByName.get(cartOrigin);
        res = await submitReturnCart(snapshot, {
          ...header,
          project_id: from?.project_id || '',
          destination_warehouse: destination,
          assetReturns: lines
            .filter((l) => l.kind === 'ASET')
            .map((l) => ({ asset_id: l.id, qty_moved: l.qty, condition: l.condition || 'Sehat', damage_detail: l.damage_detail })),
          materialReturns: lines.filter((l) => l.kind === 'MATERIAL').map((l) => ({ material_id: l.id, qty: l.qty, unit: l.unit })),
        });
      }
      // Notulen 11: batch antar-lokasi ≤ 5 unit/item langsung pindah (tanpa antrean Cross-Check)
      const auto = await applyCrosscheckRule(
        res.batchId,
        lines.reduce((s, l) => s + Number(l.qty || 0), 0)
      );
      setCarts((prev) => ({ ...prev, [mode]: [] }));
      setPhoto(null);
      setNotes('');
      setSigReset((v) => v + 1);
      notify(
        auto.autoCompleted
          ? `${TRANSFER_MODE_LABEL[mode]} ${res.batchId} tersimpan (${cartOrigin} → ${destination}). Total ${auto.totalQty} unit/item (≤ ${CROSSCHECK_MIN_QTY}) — stok langsung pindah ke ${destination}.`
          : `${TRANSFER_MODE_LABEL[mode]} ${res.batchId} tersimpan (${cartOrigin} → ${destination}). Total ${auto.totalQty} unit/item — Dalam Perjalanan sampai Cross-Check Bongkar Muat di ${destination}.`,
        'success'
      );
      await onDone();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan transfer', 'error');
    } finally {
      setBusy(false);
    }
  };

  const selMat = selected?.kind === 'MATERIAL' ? snapshot.materials.find((m) => m.material_id === selected.id) : undefined;

  return (
    <div className="flex flex-col gap-4">
      {/* Notulen 7: toggle 3 mode di desktop; otomatis berubah jadi dropdown (h-11) saat lebar
          layar lebih sempit dari total lebar toggle (diukur ResizeObserver) */}
      <div
        ref={modeBarRef}
        className="relative flex flex-col gap-2 overflow-hidden rounded-card border border-slate-200 bg-white p-3 shadow-sm md:flex-row md:items-center md:justify-between md:gap-3"
      >
        <span ref={modeLabelRef} className="shrink-0 text-xs font-bold uppercase tracking-wide text-slate-500">
          Mode Transfer Barang:
        </span>
        <div
          ref={modeToggleRef}
          aria-hidden={modeCompact}
          className={`inline-flex flex-nowrap whitespace-nowrap rounded-control bg-slate-100 p-1 ${
            modeCompact ? 'pointer-events-none invisible absolute left-0 top-0 -z-10' : ''
          }`}
          role="group"
          aria-label="Pilih mode transfer"
        >
          {(Object.keys(TRANSFER_MODE_LABEL) as TransferMode[]).map((m) => (
            <button
              key={m}
              type="button"
              tabIndex={modeCompact ? -1 : undefined}
              onClick={() => {
                setMode(m);
                setSelected(null);
              }}
              className={`min-h-[38px] shrink-0 rounded-lg px-3.5 text-sm font-semibold transition ${
                mode === m ? 'bg-primary text-primary-fg shadow-sm' : 'text-slate-600 hover:text-primary-fg'
              }`}
            >
              {TRANSFER_MODE_LABEL[m]}
              {(carts[m] || []).length > 0 && (
                <span className={`ml-1.5 rounded-full px-1.5 text-[0.625rem] ${mode === m ? 'bg-white/25' : 'bg-slate-300 text-slate-800'}`}>
                  {(carts[m] || []).length}
                </span>
              )}
            </button>
          ))}
        </div>
        {modeCompact && (
          <select
            aria-label="Pilih mode transfer"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as TransferMode);
              setSelected(null);
            }}
            className="w-full rounded-control border border-slate-300 bg-white font-bold text-slate-900"
          >
            {(Object.keys(TRANSFER_MODE_LABEL) as TransferMode[]).map((m) => (
              <option key={m} value={m}>
                {TRANSFER_MODE_LABEL[m]}
                {(carts[m] || []).length > 0 ? ` (${(carts[m] || []).length} di keranjang)` : ''}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 1. KERANJANG (struktur sama untuk Kirim, Antar Proyek & Retur) */}
        <div className="flex flex-col gap-4 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <h2 className="text-base font-bold text-slate-900">1. Keranjang {TRANSFER_MODE_LABEL[mode]}</h2>
            <p className="text-xs text-slate-500">
              {mode === 'outbound'
                ? 'Barang diambil dari gudang. Tujuan: proyek aktif.'
                : mode === 'warehouse'
                ? 'Pilih Gudang Asal, lalu pindahkan Aset / Material ke Gudang Tujuan.'
                : mode === 'inter'
                ? 'Barang di proyek asal dipindah langsung ke proyek tujuan.'
                : 'Barang sisa / alat dari proyek dikembalikan ke gudang.'}{' '}
              1 keranjang = 1 lokasi asal.
            </p>
          </div>

          <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
            <div className="text-xs font-bold text-slate-700">Tambah Barang</div>
            {mode === 'warehouse' && (
              <label className="flex flex-col gap-1 text-[0.6875rem] font-bold text-slate-600">
                Gudang Asal *
                <select
                  value={effectiveWhOrigin}
                  disabled={!canTransact || Boolean(cartOrigin)}
                  onChange={(e) => {
                    setWhOrigin(e.target.value);
                    setSelected(null);
                  }}
                  className="min-h-[42px] w-full rounded-control border border-slate-300 bg-white px-3 text-xs font-semibold disabled:bg-slate-100"
                >
                  <option value="">Semua gudang</option>
                  {warehouses.map((w) => (
                    <option key={w.warehouse_id} value={w.warehouse_name}>
                      {w.warehouse_name}
                    </option>
                  ))}
                </select>
                {cartOrigin && (
                  <span className="text-[0.625rem] font-medium text-slate-400">
                    Terkunci ke {cartOrigin} (1 keranjang = 1 gudang asal).
                  </span>
                )}
              </label>
            )}
            <ItemSearchSelect
              options={options}
              selected={selected}
              onSelect={selectItem}
              disabledReason={disabledReason}
              disabled={!canTransact}
            />
            {selected && (
              <div className="flex flex-wrap items-center gap-2">
                <NumberInput
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(Number(e.target.value))}
                  aria-label="Jumlah"
                  className="min-h-[40px] w-20 rounded-control border border-slate-300 bg-white px-2 text-center text-xs"
                />
                {selected.kind === 'MATERIAL' ? (
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    aria-label="Satuan"
                    className="min-h-[40px] w-24 rounded-control border border-slate-300 bg-white px-2 text-xs"
                  >
                    {getSelectableUnits(selMat).map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-xs font-bold text-slate-600">Unit</span>
                )}
                {mode === 'return' && selected.kind === 'ASET' && (
                  <select
                    value={cond}
                    onChange={(e) => setCond(e.target.value as 'Sehat' | 'Rusak')}
                    aria-label="Kondisi"
                    className="min-h-[40px] rounded-control border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="Sehat">Sehat</option>
                    <option value="Rusak">Rusak</option>
                  </select>
                )}
                <button
                  type="button"
                  disabled={!canTransact}
                  onClick={addLine}
                  className="ml-auto inline-flex min-h-[40px] items-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" /> Tambah
                </button>
                {mode === 'return' && cond === 'Rusak' && selected.kind === 'ASET' && (
                  <input
                    type="text"
                    value={dmg}
                    onChange={(e) => setDmg(e.target.value)}
                    placeholder="Detail kerusakan..."
                    className="min-h-[38px] w-full rounded-control border border-red-300 bg-white px-3 text-xs"
                  />
                )}
              </div>
            )}
            {cartOrigin && (
              <div className="text-[0.6875rem] font-semibold text-slate-500">
                Lokasi asal keranjang: <strong className="text-slate-800">{cartOrigin}</strong>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            {lines.length === 0 && (
              <div className="rounded-control border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
                Keranjang {TRANSFER_MODE_LABEL[mode]} kosong.
              </div>
            )}
            {lines.map((line, idx) => {
              const isAsset = line.kind === 'ASET';
              const sku = isAsset ? snapshot.assets.find((a) => a.asset_id === line.id) : undefined;
              const m = !isAsset ? snapshot.materials.find((x) => x.material_id === line.id) : undefined;
              const name = sku ? `${sku.asset_name} ${sku.size}` : m ? `${m.material_name} ${m.size}` : line.id;
              const baseQty = m ? convertToBasePcs(m, line.qty, line.unit) : line.qty;
              const showAlloc = (mode === 'outbound' || mode === 'warehouse') && m;
              const plan = showAlloc
                ? previewMaterialAllocation(m.material_id, baseQty, snapshot.material_stocks, {
                    fifo: Boolean(m.is_fifo),
                    preferredStockId: line.preferred_stock_id || null,
                    location: line.origin,
                  })
                : null;
              const fifoBatches =
                showAlloc && m.is_fifo ? getWarehouseBatchesInOrder(m.material_id, snapshot.material_stocks, true, line.origin) : [];
              const baseLbl = m ? getBaseUnitLabel(m) : 'Unit';
              return (
                <div key={`${line.key}-${idx}`} className="flex flex-col gap-2 rounded-control border border-slate-200 p-3">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      aria-label={`Lihat foto ${name}`}
                      onClick={() =>
                        setPhotoView({ title: name, subtitle: line.origin, photo: getItemPhoto(snapshot, line.kind, line.id) })
                      }
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 hover:border-primary hover:text-brand"
                    >
                      <ImageIcon className="h-4.5 w-4.5" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-slate-900">{name}</div>
                      <div className="text-[0.6875rem] text-slate-500">
                        {isAsset ? 'Aset' : 'Material'} · dari {line.origin}
                        {line.condition ? ` · ${line.condition}` : ''}
                        {m && line.unit !== baseLbl ? ` · ${baseQty} ${baseLbl}` : ''}
                      </div>
                      {/* Notulen 9: isi kelengkapan Aset Set (cek saat Kirim / Retur Sisa & Alat) */}
                      {sku?.is_set && (
                        <div className="text-[0.6875rem] text-slate-600">
                          <strong>Isi Set:</strong> {sku.set_contents || '-'}
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 text-base font-bold text-slate-900">
                      {line.qty} <span className="text-xs font-bold text-slate-500">{line.unit}</span>
                    </span>
                    <button
                      type="button"
                      aria-label="Hapus dari keranjang"
                      onClick={() => removeLine(idx)}
                      className="shrink-0 rounded-lg p-2 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  {showAlloc && m && plan && (
                    <>
                      {m.is_fifo && fifoBatches.length > 1 && (
                        <label className="flex flex-col gap-1 text-[0.6875rem] font-bold text-slate-700">
                          Ambil dari batch
                          <select
                            value={line.preferred_stock_id || ''}
                            onChange={(e) =>
                              setCarts((prev) => ({
                                ...prev,
                                [mode]: prev[mode].map((x, i) => (i === idx ? { ...x, preferred_stock_id: e.target.value || null } : x)),
                              }))
                            }
                            className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold"
                          >
                            <option value="">Otomatis FIFO — batch terlama dulu (disarankan)</option>
                            {fifoBatches.map((b, bi) => (
                              <option key={b.stock_id} value={b.stock_id}>
                                {bi === 0 ? '★ Terlama' : `Lebih baru #${bi + 1}`} · Masuk {formatShortDate(getStockEntryDate(b))} ·{' '}
                                {formatPcsBreakdown(m, b.qty_available)}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {plan.usesNewerBatch && (
                        <div className="flex items-start gap-1.5 rounded-lg border border-red-300 bg-red-50 p-2 text-[0.6875rem] font-bold text-red-800">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          Peringatan FIFO: batch yang lebih baru dipilih padahal batch masuk{' '}
                          {fifoBatches[0] ? formatShortDate(getStockEntryDate(fifoBatches[0])) : '-'} masih ada stok.
                        </div>
                      )}
                      <div
                        className={`rounded-lg border border-dashed p-2 text-[0.6875rem] ${
                          m.is_fifo ? 'border-violet-400 bg-violet-50' : 'border-amber-400 bg-amber-50'
                        }`}
                      >
                        <div className={`font-bold ${m.is_fifo ? 'text-violet-900' : 'text-amber-900'}`}>
                          {m.is_fifo ? 'Alokasi FIFO & lokasi ambil:' : 'Alokasi stok & lokasi ambil:'}
                        </div>
                        {plan.allocations.map((al) => (
                          <div key={al.stock_id} className="flex justify-between gap-2 font-medium text-slate-900">
                            <span>
                              {al.stock_source === 'SISA_PROYEK' ? '★ Sisa Proyek' : '● Batch'} masuk {formatShortDate(al.entry_date)} —{' '}
                              <strong>{al.location_hint}</strong>
                            </span>
                            <strong className="shrink-0">
                              -{al.take_qty} {baseLbl}
                            </strong>
                          </div>
                        ))}
                        {plan.shortfall > 0 && (
                          <div className="mt-1 font-bold text-red-700">
                            Stok kurang {plan.shortfall} {baseLbl}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 2. SERAH TERIMA */}
        <form onSubmit={submit} className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">2. Serah Terima, Foto & Tanda Tangan</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              {mode === 'warehouse' ? 'Gudang Asal' : 'Lokasi Asal'}
              <div className="flex min-h-[44px] items-center rounded-control border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-700">
                {cartOrigin || <span className="font-medium text-slate-400">Otomatis dari barang di keranjang</span>}
              </div>
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              {mode === 'warehouse' ? 'Gudang Tujuan *' : 'Lokasi Tujuan *'}
              <select
                value={destination}
                onChange={(e) => {
                  const v = e.target.value;
                  setDest((prev) => ({ ...prev, [mode]: v }));
                  setPosition((prev) => ({ ...prev, [mode]: '' }));
                }}
                disabled={!canTransact}
                className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm font-medium"
              >
                <option value="">Pilih lokasi tujuan...</option>
                {Array.from(new Set(destOptions.map((o) => o.group))).map((g) => (
                  <optgroup key={g} label={g}>
                    {destOptions
                      .filter((o) => o.group === g)
                      .map((o) => (
                        <option key={o.value} value={o.value} disabled={o.disabled}>
                          {o.label}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>
          {destination && cartOrigin === destination && (
            <div className="rounded-lg border border-red-300 bg-red-50 p-2 text-[0.6875rem] font-bold text-red-800">
              Lokasi tujuan sama dengan lokasi asal ({cartOrigin}). Pilih tujuan lain.
            </div>
          )}
          <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
            Posisi Akurat Tujuan (opsional)
            <select
              value={position[mode] || ''}
              onChange={(e) => {
                const v = e.target.value;
                setPosition((prev) => ({ ...prev, [mode]: v }));
              }}
              disabled={!destination}
              className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm font-medium disabled:bg-slate-50"
            >
              <option value="">— Tanpa posisi akurat —</option>
              {positionOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <span className="text-[0.625rem] font-medium text-slate-400">
              {destination
                ? destIsWarehouse
                  ? `Posisi milik ${destination} (atur di Settings → Master Data).`
                  : 'Posisi Proyek (shared untuk semua proyek).'
                : 'Pilih lokasi tujuan dulu.'}
            </span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              Dihitung Oleh *
              <input
                type="text"
                value={countedBy || activeUser.full_name}
                onChange={(e) => setCountedBy(e.target.value)}
                disabled={!canTransact}
                className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm font-medium"
                required
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              Pembawa Barang *
              <input
                type="text"
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                disabled={!canTransact}
                className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm font-medium"
                required
              />
            </label>
          </div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={!canTransact}
            placeholder="Catatan..."
            className="min-h-[44px] rounded-control border border-slate-300 px-3 text-sm font-medium"
          />
          {/* Notulen 7: pasangan tombol foto berdampingan 50/50 di HP */}
          <div className="grid w-full grid-cols-2 gap-2 md:flex md:w-auto md:flex-wrap">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-control border border-slate-300 px-3 text-center text-xs font-bold text-slate-700">
              <Camera className="h-4 w-4" /> Foto Bukti
              <input
                type="file"
                accept="image/*"
                capture="environment"
                disabled={!canTransact}
                onChange={(e) => void handlePhoto(e.target.files?.[0])}
                className="hidden"
              />
            </label>
            <button
              type="button"
              disabled={!canTransact}
              onClick={() => void generateSamplePhoto(TRANSFER_MODE_LABEL[mode]).then(setPhoto)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-control border border-slate-300 px-3 text-center text-xs font-bold text-slate-700"
            >
              Ambil Foto Sampel Cepat
            </button>
          </div>
          {photo && (
            <div className="flex items-center gap-3 rounded-control border border-emerald-200 bg-emerald-50 p-2 text-xs">
              <img src={photo.dataUrl} alt="Bukti" className="h-10 w-14 rounded object-cover" />
              <span className="font-bold text-emerald-800">Siap ({formatBytes(photo.compressedBytes)})</span>
            </div>
          )}
          <SignatureModalField onChange={setSig} resetSignal={sigReset} />
          <button
            type="submit"
            disabled={!canTransact || busy || lines.length === 0}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-control bg-primary px-4 text-sm font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
          >
            <CheckCircle2 className="h-5 w-5" />
            {mode === 'warehouse'
              ? 'Simpan Transfer antar Gudang'
              : mode === 'outbound'
              ? 'Kirim Barang & Potong Stok'
              : mode === 'inter'
              ? 'Simpan Transfer Antar Proyek'
              : 'Simpan Retur ke Gudang'}
          </button>
        </form>
      </div>
      {photoView && (
        <PhotoPopup photo={photoView.photo} title={photoView.title} subtitle={photoView.subtitle} onClose={() => setPhotoView(null)} />
      )}
    </div>
  );
}
