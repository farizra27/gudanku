'use client';

import { EntrySourceRadio } from '@/components/EntrySourceRadio';
import { entrySourceNeedsStore } from '@/lib/entrySource';
import type { EntrySource } from '@/types/database';
import React, { useEffect, useMemo, useState } from 'react';
import { Camera, X, Lock, Unlock, Search } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { CategorySelect } from '@/components/CategorySelect';
import { compressEvidenceFile, formatBytes, generateSamplePhoto } from '@/lib/imageCompression';
import {
  isPriceVisible,
  createAssetWithUnits,
  findAssetSkuSuggestions,
  formatRupiah,
  getDefaultWarehouseName,
  getWarehouses,
  previewAssetIds,
  normalizeLocation,
  resolveCategory, formatProjectWithOwner } from '@/lib/inventoryEngine';
import { detectCategoryByKeywords, normalizeText } from '@/lib/categoryEngine';
import type { AssetRecord } from '@/types/database';
import { NumberInput } from '@/components/ui/number-input';
import { BrandInput } from '@/components/BrandInput';
import { setUnitsBrand } from '@/lib/unitTransferBrand';
import { attachUnitsToSet, getSetParentCandidates, isConsumableCategory, setUnitDependencies } from '@/lib/unitSetEngine';
import { DependencyPicker, ParentSearchPicker } from '@/components/UnitSetTools';

interface AddAssetModalProps {
  open: boolean;
  onClose: () => void;
  defaultLocation?: string;
  lockToProjectsOnly?: boolean;
}

const todayStr = () => new Date().toISOString().slice(0, 10);

export function AddAssetModal({
  open,
  onClose,
  defaultLocation,
  lockToProjectsOnly = false,
}: AddAssetModalProps) {
  const { snapshot, reload, notify } = useAppData();

  const [assetName, setAssetName] = useState('');
  const [nameFocus, setNameFocus] = useState(false);
  const [size, setSize] = useState('');
  const [sizeFocus, setSizeFocus] = useState(false);
  const [category, setCategory] = useState('');
  const [categoryManual, setCategoryManual] = useState(false);
  const [categoryAuto, setCategoryAuto] = useState(false);
  const [lockedSku, setLockedSku] = useState<AssetRecord | null>(null);
  const [color, setColor] = useState('');
  const [colorFocus, setColorFocus] = useState(false);
  const [qtyTotal, setQtyTotal] = useState(1);
  const [serials, setSerials] = useState<string[]>(['']);
  const [standby, setStandby] = useState<boolean | null>(null);
  const [purchaseDate, setPurchaseDate] = useState(todayStr());
  const [purchasePrice, setPurchasePrice] = useState(0);
  const [supplierName, setSupplierName] = useState('');
  const [entrySource, setEntrySource] = useState<EntrySource>('PEMBELIAN_BARU');
  const [targetLocation, setTargetLocation] = useState(defaultLocation || getDefaultWarehouseName());
  useEffect(() => {
    if (open) setTargetLocation(defaultLocation || getDefaultWarehouseName());
  }, [open, defaultLocation]);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoSizeLabel, setPhotoSizeLabel] = useState('');
  const [photoSource, setPhotoSource] = useState<'UPLOAD' | 'SAMPLE' | null>(null);
  const [saving, setSaving] = useState(false);
  // Notulen 9: Aset bertipe Set (null = ikut SKU yang dipilih)
  const [isSetChoice, setIsSetChoice] = useState<boolean | null>(null);
  const [setContents, setSetContents] = useState<string | null>(null);
  // Update 2 Des 2026: unit Consumable bisa langsung dimasukkan ke Unit Set unit lain (misal Mata Bor → Mesin Drill)
  const [joinSet, setJoinSet] = useState(false);
  const [parentSetId, setParentSetId] = useState('');
  // Update 2 Des 2026 12:51: dependensi unit baru → unit / Unit Set lain (toggle + saran)
  const [depOn, setDepOn] = useState(false);
  const [depIds, setDepIds] = useState<string[]>([]);
  // Update 2 Des 2026 20:52: Merk (khusus Consumables) — disimpan per unit, tidak memecah SKU
  const [brand, setBrand] = useState('');

  const nameSuggestions = useMemo(
    () => (snapshot && !lockedSku ? findAssetSkuSuggestions(snapshot, assetName) : []),
    [snapshot, assetName, lockedSku]
  );

  // SKU dengan nama yang cocok -> saran Ukuran/Spek & Warna (cegah SKU ganda)
  const sameNameSkus = useMemo(() => {
    if (!snapshot || !assetName.trim()) return [];
    const n = normalizeText(assetName);
    return snapshot.assets.filter((a) => normalizeText(a.asset_name).includes(n) || n.includes(normalizeText(a.asset_name)));
  }, [snapshot, assetName]);
  const sizeSuggestions = Array.from(new Set(sameNameSkus.map((a) => a.size))).filter(
    (s) => !size || normalizeText(s).includes(normalizeText(size))
  );
  const colorSuggestions = useMemo(() => {
    if (!snapshot) return [];
    const ids = new Set((lockedSku ? [lockedSku] : sameNameSkus).map((a) => a.asset_id));
    return Array.from(
      new Set(snapshot.asset_units.filter((u) => ids.has(u.asset_id)).map((u) => u.color).filter(Boolean))
    ).filter((c) => !color || normalizeText(c).includes(normalizeText(color)));
  }, [snapshot, lockedSku, sameNameSkus, color]);

  if (!open || !snapshot) return null;

  const activeProjects = snapshot.projects.filter((p) => p.status !== 'SELESAI');
  const effectiveCategory = lockedSku ? lockedSku.category : category;
  const isSet = isSetChoice !== null ? isSetChoice : Boolean(lockedSku?.is_set);
  const effectiveSetContents = setContents !== null ? setContents : lockedSku?.set_contents || '';
  const setScaleId =
    (snapshot.master_unit_scales || []).find((x) => x.item_scope === 'ASET' && /set/i.test(x.level_1_unit))?.scale_id || null;
  const consumable = isConsumableCategory(effectiveCategory);
  const parentCandidates = consumable ? getSetParentCandidates(snapshot) : [];
  const joining = consumable && joinSet;
  const parentPick = joining ? parentCandidates.find((c) => c.unit.unit_id === parentSetId) || null : null;
  const parentLocation = parentPick ? normalizeLocation(parentPick.unit.current_location) : null;
  const effectiveTarget = parentLocation || targetLocation;
  const catRec = resolveCategory(snapshot, effectiveCategory);
  const effectiveStandby =
    standby !== null ? standby : lockedSku ? Boolean(lockedSku.is_project_standby) : Boolean(catRec?.is_default_standby);
  const serialList = Array.from({ length: qtyTotal }, (_, i) => serials[i] || '');
  const preview = previewAssetIds(snapshot, {
    asset_name: lockedSku ? lockedSku.asset_name : assetName,
    size: lockedSku ? lockedSku.size : size,
    category: effectiveCategory,
    color: color || 'Standar',
    serials: serialList,
    existing_sku_id: lockedSku?.asset_id || null,
  });

  const resetForm = () => {
    setAssetName('');
    setSize('');
    setCategory('');
    setCategoryManual(false);
    setCategoryAuto(false);
    setLockedSku(null);
    setColor('');
    setQtyTotal(1);
    setSerials(['']);
    setStandby(null);
    setPurchasePrice(0);
    setSupplierName('');
    setEntrySource('PEMBELIAN_BARU');
    setPhotoUrl(null);
    setPhotoSizeLabel('');
    setPhotoSource(null);
    setIsSetChoice(null);
    setSetContents(null);
    setJoinSet(false);
    setParentSetId('');
    setBrand('');
    setDepOn(false);
    setDepIds([]);
  };

  const handleNameChange = (v: string) => {
    setAssetName(v);
    // Lapis 2: auto-select kategori dari kata kunci, kecuali user sudah memilih manual
    if (!categoryManual) {
      const det = detectCategoryByKeywords(v, snapshot.master_categories || [], 'ASET');
      if (det) {
        setCategory(det.category_name);
        setCategoryAuto(true);
      } else if (categoryAuto) {
        setCategory('');
        setCategoryAuto(false);
      }
    }
  };

  const pickSuggestion = (sku: AssetRecord) => {
    // Lapis 1: isi & kunci Kategori, Prefix/SKU, Ukuran/Spesifikasi dari data Master lama
    setLockedSku(sku);
    setAssetName(sku.asset_name);
    setSize(sku.size);
    setCategory(sku.category);
    setCategoryAuto(false);
    setCategoryManual(true);
    setStandby(null);
    setPurchasePrice(sku.purchase_price || 0);
    setNameFocus(false);
  };

  const handlePhotoChange = async (file?: File) => {
    if (!file) return;
    try {
      const res = await compressEvidenceFile(file);
      // foto lama di form langsung diganti (tidak ikut tersimpan)
      setPhotoUrl(res.dataUrl);
      setPhotoSizeLabel(formatBytes(res.compressedBytes));
      setPhotoSource('UPLOAD');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal proses foto aset', 'error');
    }
  };

  const identicalSku = !lockedSku && preview.existingSku;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tambah Aset dan Unit Satuan"
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-card bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Tambah Aset & Unit Satuan</h2>
            <p className="text-xs text-slate-500">
              ID SKU memakai tanda minus (MSN-MKT-001); ID unit ditulis rapat tanpa minus (MKTBRU738KHN).
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg border p-2">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (joining && !parentPick) {
              notify('Pilih unit induk untuk Unit Set, atau matikan toggle Masukkan ke Unit Set.', 'error');
              return;
            }
            setSaving(true);
            try {
              const res = await createAssetWithUnits(snapshot, {
                asset_name: lockedSku ? lockedSku.asset_name : assetName,
                size: lockedSku ? lockedSku.size : size,
                category: effectiveCategory,
                color: color.trim() || 'Standar',
                qty_total: qtyTotal,
                purchase_date: purchaseDate,
                purchase_price: purchasePrice,
                target_location: effectiveTarget,
                photo_url: photoUrl,
                photo_source: photoSource,
                serials: serialList,
                supplier_name: entrySourceNeedsStore(entrySource) ? supplierName : null,
                entry_source: entrySource,
                is_project_standby: effectiveStandby,
                existing_sku_id: lockedSku?.asset_id || null,
                is_set: isSet,
                set_contents: isSet ? effectiveSetContents : null,
                unit_scale_id: isSet ? setScaleId : null,
              });
              const savedBrand = consumable && brand.trim() ? await setUnitsBrand(snapshot, res.units.map((u) => u.unit_id), brand) : null;
              if (parentPick) await attachUnitsToSet(snapshot, res.units.map((u) => u.unit_id), parentPick.unit.unit_id);
              if (depOn && depIds.length > 0) await setUnitDependencies(snapshot, res.units.map((u) => u.unit_id), depIds);
              // Notulen 9: 1 pop-up feedback global saja (tanpa tombol OK)
              notify(`SKU ${res.sku.asset_id}: ${res.units.length} unit masuk ke ${effectiveTarget}.`, 'success', {
                title: 'Aset berhasil ditambahkan',
                lines: [
                  `${res.sku.asset_name} (${res.sku.asset_id})`,
                  `ID unit: ${res.units.map((u) => u.unit_id).join(', ')}`,
                  `Harga beli: ${formatRupiah(purchasePrice)} / unit`,
                  ...(savedBrand ? [`Merk: ${savedBrand}`] : []),
                  ...(parentPick ? [`Masuk Unit Set: ${parentPick.sku.asset_name} (${parentPick.unit.unit_id})`] : []),
                ],
              });
              resetForm();
              onClose();
              await reload();
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Gagal tambah aset', 'error');
            } finally {
              setSaving(false);
            }
          }}
          className="flex flex-col gap-3 overflow-y-auto p-5 text-xs"
        >
          {/* Nama Barang + Saran Data Master Lama (Lapis 1) */}
          <div className="relative flex flex-col gap-1">
            <label htmlFor="add-asset-name" className="font-bold text-slate-700">
              Nama Barang *
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                id="add-asset-name"
                type="text"
                required
                autoComplete="off"
                readOnly={Boolean(lockedSku)}
                value={assetName}
                onFocus={() => setNameFocus(true)}
                onBlur={() => setTimeout(() => setNameFocus(false), 180)}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Ketik: Gerinda Makita, Cangkul, Molen..."
                className={`h-11 min-h-[44px] w-full rounded-control border border-slate-300 pl-9 pr-3 text-sm font-medium ${
                  lockedSku ? 'bg-slate-100' : ''
                }`}
              />
            </div>
            {nameFocus && nameSuggestions.length > 0 && (
              <div className="absolute top-[66px] z-20 max-h-56 w-full overflow-y-auto rounded-control border border-slate-200 bg-white shadow-lg">
                <div className="px-3 pt-2 text-[0.625rem] font-bold uppercase text-slate-400">Data Master yang sudah ada</div>
                {nameSuggestions.map(({ sku, healthyCount, totalUnits, colors }) => (
                  <button
                    key={sku.asset_id}
                    type="button"
                    onMouseDown={() => pickSuggestion(sku)}
                    className="block w-full px-3 py-2 text-left hover:bg-primary-soft"
                  >
                    <div className="text-xs font-bold text-slate-900">
                      {sku.asset_name} <span className="font-medium text-slate-500">· {sku.size}</span>
                    </div>
                    <div className="text-[0.6875rem] text-slate-500">
                      <span className="font-mono">{sku.asset_id}</span> · {sku.category} · Sehat {healthyCount}/{totalUnits}
                      {healthyCount === 0 ? ' (stok 0 / Hilang / Dibuang)' : ''}
                      {colors.length ? ` · ${colors.join(', ')}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            )}
            {lockedSku && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-blue-200 bg-blue-50 px-3 py-2 text-[0.6875rem] text-blue-900">
                <span className="inline-flex items-center gap-1 font-bold">
                  <Lock className="h-3.5 w-3.5" /> Menambah unit ke SKU lama {lockedSku.asset_id} — Kategori, SKU & Ukuran dikunci.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setLockedSku(null);
                    setCategoryManual(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-white px-2 py-1 font-bold"
                >
                  <Unlock className="h-3 w-3" /> Lepas
                </button>
              </div>
            )}
          </div>

          <CategorySelect
            id="add-asset-cat"
            type="ASET"
            value={effectiveCategory}
            autoSelected={categoryAuto && !categoryManual}
            locked={Boolean(lockedSku)}
            lockedReason="Dari data Master"
            onChange={(name, manual) => {
              setCategory(name);
              if (manual) {
                setCategoryManual(true);
                setCategoryAuto(false);
              }
              setStandby(null);
            }}
          />

          <div className="grid grid-cols-2 gap-2.5">
            <div className="relative flex flex-col gap-1">
              <label htmlFor="add-asset-size" className="font-bold text-slate-700">
                Ukuran / Spek *
              </label>
              <input
                id="add-asset-size"
                type="text"
                required
                autoComplete="off"
                readOnly={Boolean(lockedSku)}
                value={size}
                onFocus={() => setSizeFocus(true)}
                onBlur={() => setTimeout(() => setSizeFocus(false), 180)}
                onChange={(e) => setSize(e.target.value)}
                placeholder="4 Inch (100 mm)"
                className={`h-11 min-h-[44px] rounded-control border border-slate-300 px-3 text-sm ${lockedSku ? 'bg-slate-100' : ''}`}
              />
              {sizeFocus && !lockedSku && sizeSuggestions.length > 0 && (
                <div className="absolute top-[62px] z-20 w-full rounded-control border border-slate-200 bg-white shadow-lg">
                  <div className="px-3 pt-2 text-[0.625rem] font-bold uppercase text-slate-400">Ukuran yang sudah ada</div>
                  {sizeSuggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onMouseDown={() => setSize(s)}
                      className="block w-full px-3 py-1.5 text-left text-xs font-semibold hover:bg-primary-soft"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="relative flex flex-col gap-1">
              <label htmlFor="add-asset-color" className="font-bold text-slate-700">
                Warna *
              </label>
              <input
                id="add-asset-color"
                type="text"
                required
                autoComplete="off"
                value={color}
                onFocus={() => setColorFocus(true)}
                onBlur={() => setTimeout(() => setColorFocus(false), 180)}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Biru / Orange / Navy"
                className="h-11 min-h-[44px] rounded-control border border-slate-300 px-3 text-sm"
              />
              {colorFocus && colorSuggestions.length > 0 && (
                <div className="absolute top-[62px] z-20 w-full rounded-control border border-slate-200 bg-white shadow-lg">
                  <div className="px-3 pt-2 text-[0.625rem] font-bold uppercase text-slate-400">Warna yang sudah ada</div>
                  {colorSuggestions.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onMouseDown={() => setColor(c)}
                      className="block w-full px-3 py-1.5 text-left text-xs font-semibold hover:bg-primary-soft"
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {identicalSku && (
            <div className="rounded-control border border-amber-300 bg-amber-50 px-3 py-2 text-[0.6875rem] font-semibold text-amber-900">
              SKU identik sudah ada ({identicalSku.asset_id}). Unit baru otomatis digabung ke SKU tersebut — tidak dibuat SKU ganda.
            </div>
          )}

          {/* Update 2 Des 2026 20:52: Merk khusus kategori Consumables (tidak memecah SKU) */}
          {consumable && (
            <div className="flex flex-col gap-1">
              <label htmlFor="add-asset-brand" className="font-bold text-slate-700">
                Merk
              </label>
              <BrandInput id="add-asset-brand" value={brand} onChange={setBrand} disabled={saving} />
              <span className="text-[0.6875rem] font-medium text-slate-500">
                Merk tidak memisah SKU. Misal Mata Bor S8 merk Bosch & Makita tetap 1 SKU, dan bisa dicari dengan kata &quot;Bosch&quot;.
              </span>
            </div>
          )}

          {/* Update 2 Des 2026: toggle Masukkan ke Unit Set (khusus kategori Consumable) */}
          {consumable && (
            <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col">
                  <span className="font-bold text-slate-700">Masukkan ke Unit Set</span>
                  <span className="text-[0.6875rem] font-medium text-slate-500">
                    Misal Mata Bor baru masuk ke Unit Set Mesin Drill. Unit tidak tampil sendiri di SKU Aset.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={joinSet}
                  aria-label="Masukkan ke Unit Set"
                  onClick={() => setJoinSet((v) => !v)}
                  className={`relative h-7 w-12 shrink-0 rounded-full border-0 p-0 shadow-none transition ${joinSet ? 'bg-emerald-500' : 'bg-slate-300'}`}
                >
                  <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${joinSet ? 'left-[22px]' : 'left-0.5'}`} />
                </button>
              </div>
              {joinSet &&
                (parentCandidates.length === 0 ? (
                  <span className="text-xs font-medium text-slate-500">
                    Belum ada unit kategori Alat Berat / Mesin & Power Tools yang bisa jadi induk.
                  </span>
                ) : (
                  <div className="flex flex-col gap-1">
                    <ParentSearchPicker value={parentSetId} onChange={setParentSetId} location={targetLocation} />
                    {parentLocation && (
                      <span className="text-[0.6875rem] font-medium text-slate-500">Lokasi ikut unit induk: {parentLocation}.</span>
                    )}
                  </div>
                ))}
            </div>
          )}

          {/* Update 2 Des 2026 12:51: Dependensi ke unit / Unit Set lain (switch + saran) */}
          <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col">
                <span className="font-bold text-slate-700">Dependensi</span>
                <span className="text-[0.6875rem] font-medium text-slate-500">Unit / Unit Set lain yang dibutuhkan barang ini, misal Mata Bor → Mesin Drill.</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={depOn}
                aria-label="Dependensi"
                onClick={() => setDepOn((v) => !v)}
                className={`relative h-7 w-12 shrink-0 rounded-full border-0 p-0 shadow-none transition ${depOn ? 'bg-emerald-500' : 'bg-slate-300'}`}
              >
                <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${depOn ? 'left-[22px]' : 'left-0.5'}`} />
              </button>
            </div>
            {depOn && (
              <DependencyPicker
                value={depIds}
                onChange={setDepIds}
                itemName={lockedSku ? lockedSku.asset_name : assetName}
                location={effectiveTarget}
              />
            )}
          </div>

          {/* Notulen 9: Satuan Set (Master Skala Satuan › Aset Satu Kesatuan) + Isi Kelengkapan Set */}
          <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
            <label className="flex items-center gap-2 font-bold text-slate-700">
              <input type="checkbox" checked={isSet} onChange={(e) => setIsSetChoice(e.target.checked)} className="h-4 w-4" />
              Satuan Set (1 ID = 1 set lengkap, misal Bor Charger Set / Kunci Ring-Pas Set)
            </label>
            {isSet && (
              <label className="flex flex-col gap-1 font-bold text-slate-700">
                Isi Kelengkapan Set
                <textarea
                  rows={3}
                  value={effectiveSetContents}
                  onChange={(e) => setSetContents(e.target.value)}
                  placeholder="1x Mesin Bor, 2x Baterai, 1x Charger, 1x Box Carrier, 1 Set Mata Bor"
                  className="rounded-control border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
                />
                <span className="text-[0.6875rem] font-medium text-slate-500">
                  Tampil di Detail Barang, Cross-Check bongkar muat, dan Retur Sisa & Alat.
                </span>
              </label>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              {isSet ? 'Total Set *' : 'Total Unit *'}
              <NumberInput
                min={1}
                max={200}
                required
                value={qtyTotal}
                onChange={(e) => {
                  const n = Math.min(200, Math.max(1, Number(e.target.value) || 1));
                  setQtyTotal(n);
                  setSerials((prev) => Array.from({ length: n }, (_, i) => prev[i] || ''));
                }}
                className="h-11 min-h-[44px] rounded-control border border-slate-300 px-3 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Alat Stand-by Proyek
              <select
                value={effectiveStandby ? 'Ya' : 'Tidak'}
                onChange={(e) => setStandby(e.target.value === 'Ya')}
                className="h-11 min-h-[44px] rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold"
              >
                <option value="Ya">Ya (tetap di proyek selama Berjalan)</option>
                <option value="Tidak">Tidak</option>
              </select>
            </label>
          </div>

          {/* S/N opsional per unit */}
          <div className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-slate-50 p-3">
            <span className="font-bold text-slate-700">
              Serial Number (S/N) per Unit <span className="font-normal text-slate-500">— opsional</span>
            </span>
            <div className="grid max-h-56 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {serialList.map((sn, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <span className="w-7 shrink-0 text-right font-mono text-[0.6875rem] text-slate-500">#{i + 1}</span>
                  <input
                    type="text"
                    value={sn}
                    onChange={(e) =>
                      setSerials((prev) => {
                        const next = Array.from({ length: qtyTotal }, (_, j) => prev[j] || '');
                        next[i] = e.target.value.toUpperCase();
                        return next;
                      })
                    }
                    placeholder="S/N (kosongkan bila tidak ada)"
                    className="h-11 min-h-[44px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs"
                  />
                  <span className="hidden w-28 shrink-0 truncate font-mono text-[0.625rem] font-bold text-slate-600 sm:inline">
                    {preview.unitIds[i] || ''}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Lokasi Tujuan *
              <select
                value={effectiveTarget}
                disabled={Boolean(parentLocation)}
                onChange={(e) => setTargetLocation(e.target.value)}
                className="h-11 min-h-[44px] rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold"
              >
                {!lockToProjectsOnly && (
                  <optgroup label="Gudang">
                    {getWarehouses(snapshot).map((w) => (
                      <option key={w.warehouse_id} value={w.warehouse_name}>
                        {w.warehouse_name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Proyek Aktif">
                  {activeProjects.map((p) => (
                    <option key={p.project_id} value={p.project_name}>
                      {formatProjectWithOwner(p)}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            {isPriceVisible() && (
              <label className="flex flex-col gap-1 font-bold text-slate-700">
                Harga Beli / Unit (Rp) *
                <NumberInput
                  min={0}
                  required
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(Number(e.target.value))}
                  className="h-11 min-h-[44px] rounded-control border border-slate-300 px-3 text-sm"
                />
              </label>
            )}
          </div>

          <EntrySourceRadio name="add-asset-entry-source" value={entrySource} onChange={setEntrySource} />
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              {entrySource === 'STOK_AWAL' ? 'Tanggal Didata' : 'Tanggal Beli'}
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="h-11 min-h-[44px] rounded-control border border-slate-300 px-3 text-sm"
              />
            </label>
            {entrySourceNeedsStore(entrySource) && (
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              {entrySource === 'SUPLIER' ? 'Nama Suplier' : 'Nama Toko'}
              <input
                type="text"
                list="add-asset-supplier-list"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Opsional"
                className="h-11 min-h-[44px] rounded-control border border-slate-300 px-3 text-sm"
              />
              <datalist id="add-asset-supplier-list">
                {Array.from(
                  new Set(snapshot.asset_units.map((u) => u.supplier_name || '').filter(Boolean))
                ).map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </label>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="font-bold text-slate-700">Foto Aset</span>
            {/* Notulen 8: tombol foto memenuhi lebar form (2 kolom) */}
            <div className="grid w-full grid-cols-2 gap-2">
              <label className="inline-flex h-11 min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-control border border-slate-300 px-3 font-bold text-slate-700">
                <Camera className="h-4 w-4" /> {photoUrl ? 'Ganti Foto' : 'Pilih Foto'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    void handlePhotoChange(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  void generateSamplePhoto(assetName || 'Foto Aset').then((r) => {
                    setPhotoUrl(r.dataUrl);
                    setPhotoSizeLabel(formatBytes(r.compressedBytes));
                    setPhotoSource('SAMPLE');
                  })
                }
                className="inline-flex h-11 min-h-[44px] w-full items-center justify-center rounded-control border border-slate-300 px-3 font-bold text-slate-700"
              >
                Foto Sampel Cepat
              </button>
            </div>
            {photoUrl && (
              <div className="flex items-center gap-2 rounded-control border border-emerald-200 bg-emerald-50 p-2">
                <img src={photoUrl} alt="Preview Aset" className="h-10 w-14 rounded object-cover" />
                <span className="font-bold text-emerald-800">Foto siap ({photoSizeLabel})</span>
              </div>
            )}
          </div>

          {preview.skuId && (
            <div className="rounded-control border border-slate-200 bg-brand px-3 py-2.5 text-[0.6875rem] text-slate-200">
              <div>
                ID SKU: <strong className="font-mono text-primary">{preview.skuId}</strong>
                {preview.existingSku ? ' (SKU lama)' : ' (baru)'}
              </div>
              <div className="mt-0.5 break-all">
                ID Unit: <span className="font-mono text-emerald-300">{preview.unitIds.join(', ')}</span>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={saving || !effectiveCategory}
            className="mt-1 min-h-[46px] rounded-control bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
          >
            Simpan & Generate {qtyTotal} Unit
          </button>
        </form>
      </div>
    </div>
  );
}
