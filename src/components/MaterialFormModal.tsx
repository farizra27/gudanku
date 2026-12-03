'use client';

import { EntrySourceRadio } from '@/components/EntrySourceRadio';
import { entrySourceNeedsStore } from '@/lib/entrySource';
import type { EntrySource } from '@/types/database';
import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Lock, Search, Unlock, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { CategorySelect } from '@/components/CategorySelect';
import { compressEvidenceFile, formatBytes, generateSamplePhoto } from '@/lib/imageCompression';
import {
  isPriceVisible,
  findMaterialSuggestions,
  getDefaultWarehouseName,
  getPositionSuggestions,
  getWarehouses,
  isWarehouseLocation,
  getMaterialAvailableTotal,
  previewMaterialId,
  saveMaterialRecord, formatProjectWithOwner } from '@/lib/inventoryEngine';
import { detectCategoryByKeywords, sanitizeFactoryCode } from '@/lib/categoryEngine';
import type { MaterialRecord, PurchaseUnit } from '@/types/database';
import { NumberInput } from '@/components/ui/number-input';
import { getScalesForScope } from '@/lib/notulen9Engine';
import { getManualUnits, materialFieldsFromScale } from '@/lib/unitScales';

interface MaterialFormModalProps {
  open: boolean;
  onClose: () => void;
  editMaterial?: MaterialRecord | null;
}

const todayStr = () => new Date().toISOString().slice(0, 10);

/**
 * Form Tambah / Edit Material (Notulen 3 & 4):
 * - Lapis 1: saran data Master lama (termasuk stok 0) -> kunci Kategori, Prefix, Ukuran, Kemasan.
 *   Gabung ke record lama hanya jika Kode Pabrik / Motif sama; beda kode -> ID Material baru.
 * - Lapis 2: auto-select kategori dari kata kunci (badge "Dipilih Otomatis"), pilihan manual dikunci.
 * - Metode FIFO, Lokasi Penempatan + Posisi Akurat, Tanggal Masuk, Satuan Beli Box/Sak/Pickup.
 * - Setiap penambahan dicatat sebagai Batch terpisah (tanggal, harga, toko/supplier).
 */
export function MaterialFormModal({ open, onClose, editMaterial = null }: MaterialFormModalProps) {
  const { snapshot, reload, notify } = useAppData();
  const isEdit = Boolean(editMaterial);

  const [name, setName] = useState('');
  const [nameFocus, setNameFocus] = useState(false);
  const [size, setSize] = useState('');
  const [category, setCategory] = useState('');
  const [categoryManual, setCategoryManual] = useState(false);
  const [categoryAuto, setCategoryAuto] = useState(false);
  const [baseMat, setBaseMat] = useState<MaterialRecord | null>(null);
  const [factoryCode, setFactoryCode] = useState('');
  const [colorMotif, setColorMotif] = useState('');
  const [motifPhoto, setMotifPhoto] = useState('');
  const [photoSource, setPhotoSource] = useState<'UPLOAD' | 'SAMPLE' | null>(null);
  const [motifPhotoSize, setMotifPhotoSize] = useState('');
  const [purchaseUnit, setPurchaseUnit] = useState<PurchaseUnit>('Sak');
  const [packsPerBox, setPacksPerBox] = useState(1);
  const [pcsPerPack, setPcsPerPack] = useState(1);
  // Notulen 9: Master Skala Satuan (nilai konversi terisi otomatis, tetap bisa diedit per barang/merk/toko)
  const [scaleId, setScaleId] = useState('');
  const [level2Unit, setLevel2Unit] = useState('');
  const [level3Unit, setLevel3Unit] = useState('');
  const [convNote, setConvNote] = useState('');
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(0);
  const [isFifo, setIsFifo] = useState(false);
  const [entryDate, setEntryDate] = useState(todayStr());
  const [placement, setPlacement] = useState(getDefaultWarehouseName());
  const [position, setPosition] = useState('');
  const [supplier, setSupplier] = useState('');
  const [entrySource, setEntrySource] = useState<EntrySource>('PEMBELIAN_BARU');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const m = editMaterial;
    setName(m?.material_name || '');
    setSize(m?.size || '');
    setCategory(m?.category || '');
    setCategoryManual(Boolean(m));
    setCategoryAuto(false);
    setBaseMat(null);
    setFactoryCode(m?.factory_code || '');
    setColorMotif(m?.color_motif || '');
    setMotifPhoto(m?.motif_photo_url || '');
    setPhotoSource(m?.photo_source ?? null);
    setPurchaseUnit(m ? ((m.purchase_unit as string) === 'Dus' ? 'Box' : m.purchase_unit) : 'Sak');
    setPacksPerBox(m?.packs_per_box || 1);
    setPcsPerPack(m?.pcs_per_pack || 1);
    setScaleId(m?.unit_scale_id || '');
    setLevel2Unit(m?.level_2_unit || '');
    setLevel3Unit(m?.level_3_unit || '');
    setConvNote(m?.custom_conversion_note || '');
    setQty(1);
    setPrice(m?.harga_beli_terakhir || 0);
    setIsFifo(Boolean(m?.is_fifo));
    setEntryDate(todayStr());
    setPlacement(getDefaultWarehouseName());
    setPosition('');
    setSupplier('');
    setEntrySource('PEMBELIAN_BARU');
  }, [open, editMaterial]);

  const suggestions = useMemo(
    () => (snapshot && !isEdit && !baseMat ? findMaterialSuggestions(snapshot, name) : []),
    [snapshot, name, isEdit, baseMat]
  );

  if (!open || !snapshot) return null;

  const activeProjects = snapshot.projects.filter((p) => p.status === 'BERJALAN');
  // Notulen 5: saran Posisi Akurat mengikuti Lokasi Penempatan (posisi gudang tsb / posisi proyek shared)
  const positionSuggestions = getPositionSuggestions(snapshot, placement);
  const scaled = Boolean(scaleId);
  const isBox = purchaseUnit === 'Box' && !scaled;
  const materialScales = getScalesForScope(snapshot, 'MATERIAL');
  // Notulen 10: satuan pilihan "Manual" diambil dari skala Manual di Master Skala Satuan (bisa ditambah Batang, Lembar, ...)
  const manualUnits = (() => {
    const list = getManualUnits(snapshot.master_unit_scales);
    return purchaseUnit && !scaled && !list.includes(purchaseUnit) ? [...list, purchaseUnit] : list;
  })();
  const applyScale = (id: string) => {
    setScaleId(id);
    const sc = materialScales.find((x) => x.scale_id === id);
    if (!sc) {
      setLevel2Unit('');
      setLevel3Unit('');
      setConvNote('');
      const manualList = getManualUnits(snapshot.master_unit_scales);
      if (!manualList.includes(purchaseUnit)) setPurchaseUnit(manualList.includes('Sak') ? 'Sak' : manualList[0]);
      return;
    }
    const f = materialFieldsFromScale(sc);
    setPurchaseUnit(f.purchase_unit);
    setLevel2Unit(f.level_2_unit || '');
    setLevel3Unit(f.level_3_unit || '');
    setPacksPerBox(f.packs_per_box);
    setPcsPerPack(f.pcs_per_pack);
    setConvNote(f.custom_conversion_note || '');
  };
  const preview = !isEdit
    ? previewMaterialId(snapshot, { material_name: name, size, category, factory_code: factoryCode })
    : { materialId: editMaterial!.material_id, mergeTarget: null };
  const differentCode =
    baseMat && sanitizeFactoryCode(baseMat.factory_code) !== sanitizeFactoryCode(factoryCode);

  const handleNameChange = (v: string) => {
    setName(v);
    if (!categoryManual) {
      const det = detectCategoryByKeywords(v, snapshot.master_categories || [], 'MATERIAL');
      if (det) {
        setCategory(det.category_name);
        setCategoryAuto(true);
        if (/semen|mortar|sika|waterproof|aquaproof|acian|perekat/i.test(v)) setIsFifo(true);
      } else if (categoryAuto) {
        setCategory('');
        setCategoryAuto(false);
      }
    }
  };

  const pickSuggestion = (m: MaterialRecord) => {
    setBaseMat(m);
    setName(m.material_name);
    setSize(m.size);
    setCategory(m.category);
    setCategoryManual(true);
    setCategoryAuto(false);
    setFactoryCode(m.factory_code || '');
    setColorMotif(m.color_motif || '');
    setMotifPhoto(m.motif_photo_url || '');
    setPhotoSource(m.photo_source ?? null);
    setPurchaseUnit((m.purchase_unit as string) === 'Dus' ? 'Box' : m.purchase_unit);
    setPacksPerBox(m.packs_per_box);
    setPcsPerPack(m.pcs_per_pack);
    setScaleId(m.unit_scale_id || '');
    setLevel2Unit(m.level_2_unit || '');
    setLevel3Unit(m.level_3_unit || '');
    setConvNote(m.custom_conversion_note || '');
    setPrice(m.harga_beli_terakhir);
    setIsFifo(Boolean(m.is_fifo));
    setNameFocus(false);
  };

  const locked = Boolean(baseMat);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? 'Edit Material' : 'Tambah Material'}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-card bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {isEdit ? `Edit Material: ${editMaterial!.material_id}` : 'Tambah Material'}
            </h2>
            <p className="text-xs text-slate-500">
              {isEdit
                ? 'Mengubah data master saja. Stok baru ditambahkan lewat Tambah Material / Masuk Suplier (batch terpisah).'
                : 'Setiap penambahan dicatat sebagai batch terpisah (Tanggal Masuk, Harga Beli, Toko/Supplier).'}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg border p-2">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              const res = await saveMaterialRecord(
                snapshot,
                {
                  material_id: editMaterial?.material_id,
                  material_name: name,
                  size,
                  category,
                  factory_code: factoryCode || null,
                  color_motif: colorMotif || null,
                  motif_photo_url: motifPhoto || null,
                  photo_source: motifPhoto ? photoSource : null,
                  purchase_unit: purchaseUnit,
                  packs_per_box: isBox || (scaled && level2Unit) ? packsPerBox : 1,
                  pcs_per_pack: isBox || (scaled && level3Unit) ? pcsPerPack : 1,
                  unit_scale_id: scaled ? scaleId : null,
                  level_2_unit: scaled ? level2Unit || null : null,
                  level_3_unit: scaled ? level3Unit || null : null,
                  custom_conversion_note: convNote || null,
                  qty_purchased: qty,
                  price_per_unit: price,
                  is_fifo: isFifo,
                  entry_date: entryDate,
                  placement_location: placement,
                  position_detail: position || null,
                  supplier_name: entrySourceNeedsStore(entrySource) ? supplier || null : null,
                  entry_source: entrySource,
                },
                !isEdit
              );
              // Notulen 9: 1 pop-up feedback global saja (tanpa tombol OK)
              notify(
                isEdit
                  ? `Material ${res.material_id} diperbarui.`
                  : res.merged
                  ? `Batch baru ditambahkan ke material lama ${res.material_id}.`
                  : `Material baru ${res.material_id} tersimpan.`,
                'success',
                isEdit
                  ? undefined
                  : {
                      title: res.merged ? 'Batch material berhasil ditambahkan' : 'Material berhasil ditambahkan',
                      lines: [
                        `${name} (${res.material_id})`,
                        `${qty} ${purchaseUnit} masuk ke ${placement}${position ? ` · ${position}` : ''}`,
                        ...(res.merged ? ['Digabung ke record material lama (kode/motif sama).'] : []),
                      ],
                    }
              );
              onClose();
              await reload();
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Gagal simpan material', 'error');
            } finally {
              setSaving(false);
            }
          }}
          className="flex flex-col gap-3 overflow-y-auto p-5 text-xs"
        >
          <div className="relative flex flex-col gap-1">
            <label htmlFor="mat-name" className="font-bold text-slate-700">
              Nama Barang *
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                id="mat-name"
                type="text"
                required
                autoComplete="off"
                readOnly={locked}
                value={name}
                onFocus={() => setNameFocus(true)}
                onBlur={() => setTimeout(() => setNameFocus(false), 180)}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Ketik: Semen Tiga Roda, Keramik Roman, Lem Pipa..."
                className={`min-h-[42px] w-full rounded-control border border-slate-300 pl-9 pr-3 text-sm ${locked ? 'bg-slate-100' : ''}`}
              />
            </div>
            {nameFocus && suggestions.length > 0 && (
              <div className="absolute top-[66px] z-20 max-h-56 w-full overflow-y-auto rounded-control border border-slate-200 bg-white shadow-lg">
                <div className="px-3 pt-2 text-[0.625rem] font-bold uppercase text-slate-400">Data Master yang sudah ada</div>
                {suggestions.map(({ mat, stock }) => (
                  <button
                    key={mat.material_id}
                    type="button"
                    onMouseDown={() => pickSuggestion(mat)}
                    className="block w-full px-3 py-2 text-left hover:bg-primary-soft"
                  >
                    <div className="text-xs font-bold text-slate-900">
                      {mat.material_name} <span className="font-medium text-slate-500">· {mat.size}</span>
                    </div>
                    <div className="text-[0.6875rem] text-slate-500">
                      <span className="font-mono">{mat.material_id}</span> · {mat.category}
                      {mat.factory_code ? ` · Kode ${mat.factory_code}` : ''} · Stok gudang {stock}
                      {stock === 0 ? ' (habis)' : ''}
                      {['Dibuang', 'Hilang'].includes(mat.status) ? ` · ${mat.status}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            )}
            {locked && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-blue-200 bg-blue-50 px-3 py-2 text-[0.6875rem] text-blue-900">
                <span className="inline-flex items-center gap-1 font-bold">
                  <Lock className="h-3.5 w-3.5" /> Dari data Master {baseMat!.material_id}: Kategori, Prefix, Ukuran & Kemasan dikunci.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBaseMat(null);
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
            id="mat-cat"
            type="MATERIAL"
            value={category}
            autoSelected={categoryAuto && !categoryManual}
            locked={locked}
            lockedReason="Dari data Master"
            onChange={(n, manual) => {
              setCategory(n);
              if (manual) {
                setCategoryManual(true);
                setCategoryAuto(false);
              }
            }}
          />

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Ukuran / Spesifikasi *
              <input
                type="text"
                required
                readOnly={locked}
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="50 kg / 40 x 40 cm"
                className={`min-h-[42px] rounded-control border border-slate-300 px-3 text-sm ${locked ? 'bg-slate-100' : ''}`}
              />
            </label>
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Kode Pabrik / Motif
              <input
                type="text"
                value={factoryCode}
                onChange={(e) => setFactoryCode(e.target.value.toUpperCase())}
                placeholder="Misal: KIH097 (opsional)"
                className="min-h-[42px] rounded-control border border-slate-300 px-3 font-mono text-sm"
              />
            </label>
          </div>
          {differentCode && (
            <div className="rounded-control border border-amber-300 bg-amber-50 px-3 py-2 text-[0.6875rem] font-semibold text-amber-900">
              Kode Pabrik / Motif berbeda dari {baseMat!.material_id} → akan dibuat ID Material baru.
            </div>
          )}

          {/* Notulen 11: Warna / Motif selebar penuh → di bawahnya Foto (Upload/Ganti Foto + Sample, responsif)
              → card pratinjau foto (seperti form Tambah Aset). Ganti foto = foto lama langsung dibuang. */}
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Warna / Motif
            <input
              type="text"
              value={colorMotif}
              onChange={(e) => setColorMotif(e.target.value)}
              placeholder="Putih Marmer / Abu Matte"
              className="min-h-[42px] w-full rounded-control border border-slate-300 px-3 text-sm"
            />
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="font-bold text-slate-700">Foto Warna / Motif (Foto Produk)</span>
            <div className="grid w-full grid-cols-2 gap-2">
              <label className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-control border border-slate-300 px-3 font-bold text-slate-700">
                <Camera className="h-4 w-4" /> {motifPhoto ? 'Ganti Foto' : 'Upload'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    try {
                      const c = await compressEvidenceFile(f);
                      setMotifPhoto(c.dataUrl);
                      setPhotoSource('UPLOAD');
                      setMotifPhotoSize(formatBytes(c.compressedBytes));
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Gagal memproses foto', 'error');
                    }
                  }}
                />
              </label>
              <button
                type="button"
                onClick={async () => {
                  const r = await generateSamplePhoto(colorMotif || name || 'Motif');
                  setMotifPhoto(r.dataUrl);
                  setPhotoSource('SAMPLE');
                  setMotifPhotoSize(formatBytes(r.compressedBytes));
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-control border border-slate-300 px-3 font-bold text-slate-700"
              >
                Sample
              </button>
            </div>
            {motifPhoto && (
              <div className="flex items-center gap-2 rounded-control border border-emerald-200 bg-emerald-50 p-2">
                <img src={motifPhoto} alt="Pratinjau foto material" className="h-10 w-14 rounded object-cover" />
                <span className="min-w-0 flex-1 font-bold text-emerald-800">
                  {photoSource === 'SAMPLE' ? 'Foto sampel siap' : 'Foto siap'}
                  {motifPhotoSize ? ` (${motifPhotoSize})` : ''}
                </span>
                <button
                  type="button"
                  aria-label="Hapus foto"
                  onClick={() => {
                    setMotifPhoto('');
                    setPhotoSource(null);
                    setMotifPhotoSize('');
                  }}
                  className="grid h-9 w-9 place-items-center rounded-control text-slate-500 hover:bg-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Notulen 9: Skala Satuan dari Master Skala Satuan — konversi otomatis, tetap bisa diedit */}
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Skala Satuan
            <select
              value={scaleId}
              disabled={locked}
              onChange={(e) => applyScale(e.target.value)}
              className="min-h-[42px] w-full rounded-control border border-slate-300 bg-white px-2 text-sm disabled:bg-slate-100"
            >
              <option value="">Manual ({getManualUnits(snapshot.master_unit_scales).slice(0, 4).join(' / ')}{getManualUnits(snapshot.master_unit_scales).length > 4 ? ' / ...' : ''})</option>
              {materialScales.map((sc) => (
                <option key={sc.scale_id} value={sc.scale_id}>
                  {sc.scale_name}
                </option>
              ))}
            </select>
          </label>

          {scaled ? (
            <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 font-bold text-slate-700">
                  Satuan Beli (tingkat 1)
                  <input
                    type="text"
                    value={purchaseUnit}
                    readOnly={locked}
                    onChange={(e) => setPurchaseUnit(e.target.value)}
                    className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm"
                  />
                </label>
                {level2Unit && (
                  <label className="flex flex-col gap-1 font-bold text-slate-700">
                    {level2Unit} / {purchaseUnit}
                    <NumberInput
                      min={1}
                      readOnly={locked}
                      value={packsPerBox}
                      onChange={(e) => setPacksPerBox(Math.max(1, Math.round(Number(e.target.value) || 1)))}
                      className={`min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm ${locked ? 'bg-slate-100' : ''}`}
                    />
                  </label>
                )}
                {level2Unit && level3Unit && (
                  <label className="col-span-2 flex flex-col gap-1 font-bold text-slate-700">
                    {level3Unit} / {level2Unit}
                    <NumberInput
                      min={1}
                      readOnly={locked}
                      value={pcsPerPack}
                      onChange={(e) => setPcsPerPack(Math.max(1, Math.round(Number(e.target.value) || 1)))}
                      className={`min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm ${locked ? 'bg-slate-100' : ''}`}
                    />
                  </label>
                )}
              </div>
              <label className="flex flex-col gap-1 font-bold text-slate-700">
                Catatan konversi (per merk / toko)
                <input
                  type="text"
                  value={convNote}
                  onChange={(e) => setConvNote(e.target.value)}
                  placeholder="Misal: 1 Botol = 0,5 Liter · Pail merk X isi 25 Kg"
                  className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm"
                />
              </label>
              <span className="text-[0.6875rem] font-medium text-slate-500">
                Stok dihitung dalam satuan terkecil ({level3Unit || level2Unit || purchaseUnit}). Angka konversi dari master boleh diubah
                untuk barang ini saja.
              </span>
            </div>
          ) : (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Satuan Beli *
              <select
                value={purchaseUnit}
                disabled={locked}
                onChange={(e) => setPurchaseUnit(e.target.value as PurchaseUnit)}
                className="min-h-[42px] rounded-control border border-slate-300 bg-white px-2 text-sm disabled:bg-slate-100"
              >
                {manualUnits.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
            {isBox && (
              <>
                <label className="flex flex-col gap-1 font-bold text-slate-700">
                  Pack / Box
                  <NumberInput
                    min={1}
                    readOnly={locked}
                    value={packsPerBox}
                    onChange={(e) => setPacksPerBox(Math.max(1, Number(e.target.value)))}
                    className={`min-h-[42px] rounded-control border border-slate-300 px-3 text-sm ${locked ? 'bg-slate-100' : ''}`}
                  />
                </label>
                <label className="flex flex-col gap-1 font-bold text-slate-700">
                  Biji / Pack
                  <NumberInput
                    min={1}
                    readOnly={locked}
                    value={pcsPerPack}
                    onChange={(e) => setPcsPerPack(Math.max(1, Number(e.target.value)))}
                    className={`min-h-[42px] rounded-control border border-slate-300 px-3 text-sm ${locked ? 'bg-slate-100' : ''}`}
                  />
                </label>
              </>
            )}
          </div>
          )}

          <label className="flex items-start gap-2 rounded-control border border-slate-200 bg-slate-50 p-3 font-semibold text-slate-700">
            <input type="checkbox" checked={isFifo} onChange={(e) => setIsFifo(e.target.checked)} className="mt-0.5" />
            <span>
              Metode FIFO
              <span className="block text-[0.6875rem] font-normal text-slate-500">
                Untuk material yang bisa mengeras/kedaluwarsa (semen, Sika waterproofing, dll). Kirim Barang ke Proyek otomatis
                memotong batch dengan Tanggal Masuk terlama lebih dulu.
              </span>
            </span>
          </label>

          {!isEdit && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1 font-bold text-slate-700">
                  Jumlah ({purchaseUnit}) *
                  <NumberInput decimals={2}
                    min={0}
                    required
                    value={qty}
                    onChange={(e) => setQty(Number(e.target.value))}
                    className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
                  />
                </label>
                {isPriceVisible() && (
                  <label className="col-span-2 flex flex-col gap-1 font-bold text-slate-700">
                    Harga Beli / {purchaseUnit} (Rp) *
                    <NumberInput
                      min={0}
                      required
                      value={price}
                      onChange={(e) => setPrice(Number(e.target.value))}
                      className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
                    />
                  </label>
                )}
              </div>
              <EntrySourceRadio name="mat-entry-source" value={entrySource} onChange={setEntrySource} />
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 font-bold text-slate-700">
                  Tanggal Masuk *
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
                  />
                </label>
                {entrySourceNeedsStore(entrySource) && (
                <label className="flex flex-col gap-1 font-bold text-slate-700">
                  {entrySource === 'SUPLIER' ? 'Nama Suplier' : 'Nama Toko'}
                  <input
                    type="text"
                    list="mat-supplier-list"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder="Opsional"
                    className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
                  />
                  <datalist id="mat-supplier-list">
                    {Array.from(new Set(snapshot.material_stocks.map((s) => s.supplier_name || '').filter(Boolean))).map(
                      (s) => (
                        <option key={s} value={s} />
                      )
                    )}
                  </datalist>
                </label>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 font-bold text-slate-700">
                  Lokasi Penempatan *
                  <select
                    value={placement}
                    onChange={(e) => {
                      const next = e.target.value;
                      // Posisi lama tidak relevan bila jenis lokasi berubah (gudang <-> proyek / gudang lain)
                      if (next !== placement) setPosition('');
                      setPlacement(next);
                    }}
                    className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold"
                  >
                    <optgroup label="Gudang">
                      {getWarehouses(snapshot).map((w) => (
                        <option key={w.warehouse_id} value={w.warehouse_name}>
                          {w.warehouse_name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Proyek Aktif">
                      {activeProjects.map((p) => (
                        <option key={p.project_id} value={p.project_name}>
                          {formatProjectWithOwner(p)}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>
                <label className="flex flex-col gap-1 font-bold text-slate-700">
                  Posisi Akurat
                  <input
                    type="text"
                    list="mat-position-list"
                    value={position}
                    onChange={(e) => setPosition(e.target.value)}
                    placeholder={isWarehouseLocation(placement) ? 'di gudang bagian depan' : 'di lantai 1'}
                    className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
                  />
                  <datalist id="mat-position-list">
                    {positionSuggestions.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </label>
              </div>
            </>
          )}

          {preview.materialId && (
            <div className="rounded-control bg-brand px-3 py-2.5 text-[0.6875rem] text-slate-200">
              ID Material: <strong className="font-mono text-primary">{preview.materialId}</strong>
              {isEdit
                ? ' (tetap)'
                : preview.mergeTarget
                ? ` — digabung sebagai batch baru (stok gudang saat ini ${getMaterialAvailableTotal(
                    preview.mergeTarget.material_id,
                    snapshot.material_stocks
                  )})`
                : ' (baru)'}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || !category}
            className="mt-1 min-h-[46px] rounded-control bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
          >
            {isEdit ? 'Simpan Perubahan Material' : preview.mergeTarget ? 'Tambah Batch ke Material Lama' : 'Simpan Material & Batch'}
          </button>
        </form>
      </div>
    </div>
  );
}
