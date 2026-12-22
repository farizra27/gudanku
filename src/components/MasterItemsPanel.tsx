'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, Banknote, Cable, Check, Edit3, GitMerge, Package, Wrench, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { BulkImportPanel } from '@/components/BulkImportPanel';
import { ImportBadge, ImportFilterChips } from '@/components/ImportBadge';
import { isImported, listImportBatches, matchesImportFilter, type ImportFilter } from '@/lib/importInfo';
import { DetailChevronLink } from '@/components/Notulen9Shared';
import { InitialPriceModal } from '@/components/Notulen10Shared';
import { formatPcsBreakdown, formatRupiah, formatShortDate, getSkuAggregateStats, isPriceVisible, updateSkuMasterInfo } from '@/lib/inventoryEngine';
import {
  bulkCreateAssetSkus,
  bulkCreateMaterials,
  findAssetDuplicateGroups,
  findMaterialDuplicateGroups,
  getMaterialTotalStock,
  mergeAssetSkus,
  mergeMaterials,
  updateMaterialMasterInfo,
  type DuplicateGroup,
} from '@/lib/notulen9Engine';
import { missingCables, seedCables } from '@/lib/cableMaterials';
import type { AssetRecord, ImportInfo, MaterialRecord } from '@/types/database';
import { SearchInput } from '@/components/ui/search-input';
import { MaterialSpecInfo } from '@/components/MasterMaterialSpecPanel';

type Kind = 'ASET' | 'MATERIAL';

interface Row {
  id: string;
  name: string;
  size: string;
  category: string;
  photo: string | null;
  info: string;
  // Notulen 10: Harga Awal
  initialPrice: number;
  initialDate: string | null;
  // Update 4 Des 2026: penanda data hasil impor
  importInfo: ImportInfo | null;
  /** Material saja: lama pesan (hari). */
  leadTime: number | null;
}

/**
 * Notulen 9: Settings › Master Data › Master Barang.
 * Tab Master Barang Aset & Master Barang Material: impor Excel/Google Sheet, daftar nama barang yang bisa diedit
 * langsung, deteksi duplikat (Nama + Ukuran/Spesifikasi sama) + Merge dengan pilihan data yang dipertahankan.
 */
export function MasterItemsPanel() {
  const [kind, setKind] = useState<Kind>('ASET');
  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label="Master Barang" className="grid grid-cols-2 gap-2 md:flex">
        {(
          [
            { id: 'ASET', label: 'Master Barang Aset', icon: Wrench },
            { id: 'MATERIAL', label: 'Master Barang Material', icon: Package },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={kind === t.id}
            onClick={() => setKind(t.id)}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border px-3 text-xs font-bold ${
              kind === t.id ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <t.icon className="h-4 w-4 shrink-0" /> {t.label}
          </button>
        ))}
      </div>
      <MasterItemsTab key={kind} kind={kind} />
    </div>
  );
}

function MasterItemsTab({ kind }: { kind: Kind }) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [query, setQuery] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editSize, setEditSize] = useState('');
  const [editLead, setEditLead] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [mergeGroup, setMergeGroup] = useState<DuplicateGroup<AssetRecord> | DuplicateGroup<MaterialRecord> | null>(null);
  const [onlyDup, setOnlyDup] = useState(false);
  const [importFilter, setImportFilter] = useState<ImportFilter>('ALL');
  const [seeding, setSeeding] = useState(false);
  const [priceTarget, setPriceTarget] = useState<{ id: string; name: string } | null>(null);

  const groups = useMemo(
    () => (!snapshot ? [] : kind === 'ASET' ? findAssetDuplicateGroups(snapshot) : findMaterialDuplicateGroups(snapshot)),
    [snapshot, kind]
  );
  if (!snapshot || !activeUser) return null;
  const canEdit = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);
  const showPrices = isPriceVisible();
  const dupIds = new Set(groups.flatMap((g) => g.items.map((x) => ('asset_id' in x ? x.asset_id : x.material_id))));
  const categories = (snapshot.master_categories || []).filter((c) => c.category_type === kind);

  const rows: Row[] =
    kind === 'ASET'
      ? snapshot.assets
          .filter((a) => !a.is_archived)
          .map((a) => {
            const st = getSkuAggregateStats(a, snapshot.asset_units);
            return {
              id: a.asset_id,
              name: a.asset_name,
              size: a.size,
              category: a.category,
              photo: a.photo_url,
              info: `${st.units.length} unit (${st.healthyCount} Sehat)${a.is_set ? ' · Set' : ''}`,
              initialPrice: Number(a.initial_price || 0),
              initialDate: a.initial_price_date || null,
              importInfo: a.import_info || null,
              leadTime: null as number | null,
            };
          })
      : snapshot.materials
          .filter((m) => !m.is_archived)
          .map((m) => ({
            id: m.material_id,
            name: m.material_name,
            size: m.size,
            category: m.category,
            photo: m.motif_photo_url,
            info: `Stok ${formatPcsBreakdown(m, getMaterialTotalStock(snapshot, m.material_id))}`,
            initialPrice: Number(m.initial_price || 0),
            importInfo: m.import_info || null,
            initialDate: m.initial_price_date || null,
            leadTime: m.lead_time_days ?? null,
          }));
  const q = query.trim().toLowerCase();
  const shown = rows
    .filter((r) => !onlyDup || dupIds.has(r.id))
    .filter((r) => matchesImportFilter(r.importInfo, importFilter))
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || r.size.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name) || a.size.localeCompare(b.size));

  const saveEdit = async (id: string) => {
    try {
      if (kind === 'ASET') {
        const a = snapshot.assets.find((x) => x.asset_id === id)!;
        await updateSkuMasterInfo(snapshot, {
          asset_id: id,
          asset_name: editName,
          size: editSize,
          category: editCategory || a.category,
          purchase_date: a.purchase_date,
          purchase_price: a.purchase_price,
        });
      } else {
        await updateMaterialMasterInfo(snapshot, id, { material_name: editName, size: editSize, category: editCategory || undefined, lead_time_days: editLead.trim() === '' ? null : Number(editLead) });
      }
      notify(`${editName} (${id}) diperbarui.`, 'success');
      setEditId(null);
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Deteksi duplikat & Merge */}
      {groups.length > 0 ? (
        <section className="flex flex-col gap-2 rounded-card border border-amber-300 bg-amber-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-amber-800">
              <AlertTriangle className="h-4 w-4" /> Duplikat terdeteksi
              <span className="rounded-full bg-amber-600 px-2 py-0.5 text-xs font-bold text-white">{groups.length}</span>
            </h3>
            <button
              type="button"
              onClick={() => setOnlyDup((v) => !v)}
              className="min-h-[36px] rounded-control border border-amber-400 bg-white px-3 text-xs font-bold text-slate-900"
            >
              {onlyDup ? 'Tampilkan semua' : 'Hanya duplikat'}
            </button>
          </div>
          <p className="text-xs text-amber-800">Nama + Ukuran/Spesifikasi sama. Gabungkan agar stok & riwayat tidak terpecah.</p>
          <div className="flex flex-col gap-1.5">
            {groups.map((g) => (
              <div key={g.key} className="flex items-center justify-between gap-2 rounded-control border border-amber-200 bg-white px-3 py-2 text-xs">
                <div className="min-w-0">
                  <strong className="block truncate text-slate-900">
                    {g.name} · {g.size}
                  </strong>
                  <span className="text-slate-500">
                    {g.items.length} data: {g.items.map((x) => ('asset_id' in x ? x.asset_id : x.material_id)).join(', ')}
                  </span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setMergeGroup(g)}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-control bg-primary px-3 text-xs font-semibold text-primary-fg hover:bg-primary-hover"
                  >
                    <GitMerge className="h-3.5 w-3.5" /> Merge
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      ) : (
        <div className="rounded-control border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
          Tidak ada duplikat nama + ukuran.
        </div>
      )}

      {canEdit && (
        <BulkImportPanel
          title={`Impor ${kind === 'ASET' ? 'Nama Aset' : 'Nama Material'} (Excel / Google Sheet)`}
          description={
            kind === 'ASET'
              ? 'Buat banyak Master SKU Aset sekaligus (tanpa unit). Unit ditambahkan nanti lewat Tambah Aset. Nama + ukuran yang sudah ada dilewati.'
              : 'Buat banyak Master Material sekaligus (stok 0). Kolom Satuan cocok dengan Master Skala Satuan (Kubik, Box, Botol, Kaleng, Pail, Kg, Sak...).'
          }
          columns={[
            { key: 'name', label: 'Nama', aliases: ['nama barang', 'nama aset', 'nama material', 'nama', 'barang'], required: true },
            { key: 'size', label: 'Ukuran / Spesifikasi', aliases: ['ukuran', 'spesifikasi', 'spek', 'size', 'tipe'] },
            { key: 'category', label: 'Kategori', aliases: ['kategori', 'category'] },
            { key: 'unit', label: 'Satuan', aliases: ['satuan', 'unit'] },
            ...(kind === 'ASET' ? [{ key: 'setContents', label: 'Isi Set', aliases: ['isi set', 'kelengkapan', 'isi'] }] : []),
          ]}
          history={listImportBatches(rows.map((r) => r.importInfo))}
          onImport={async (recs, meta) => {
            const rowsIn = recs.map((r) => ({ name: r.name, size: r.size || '-', category: r.category || '', unit: r.unit, setContents: r.setContents }));
            const res =
              kind === 'ASET'
                ? await bulkCreateAssetSkus(snapshot, rowsIn, meta)
                : await bulkCreateMaterials(snapshot, rowsIn, categories[0]?.category_name || 'Material Umum', meta);
            notify(`${res.created} ${kind === 'ASET' ? 'SKU Aset' : 'Material'} diimpor${res.skipped ? `, ${res.skipped} sudah ada dilewati` : ''}.`, 'success');
            await reload();
          }}
        />
      )}

      {/* Update 22 Des: kabel NYM Eterna & Supreme sesuai jenis kabel di Editor DWG RaB.Ku */}
      {canEdit && kind === 'MATERIAL' && missingCables(snapshot).length > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm" data-testid="cable-seed">
          <div className="min-w-0 flex-1 basis-60">
            <h3 className="text-sm font-bold text-slate-900">Kabel NYM Eterna & Supreme</h3>
            <p className="text-xs text-slate-500">
              Tambahkan {missingCables(snapshot).length} barang: 2 × 1,5, 3 × 1,5, 2 × 2,5, 3 × 2,5, dan 4 × 6 mm². Satuan 1 Roll = 50 Meter, stok 0, harga kosong. Isi roll dan harga bisa diubah per barang.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-control bg-primary px-3 text-xs font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
            data-testid="cable-seed-btn"
            onClick={async () => {
              setSeeding(true);
              try {
                const n = await seedCables(snapshot);
                notify(`${n} jenis kabel ditambahkan ke Master Barang.`, 'success');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal menambahkan kabel', 'error');
              } finally {
                await reload();
                setSeeding(false);
              }
            }}
          >
            <Cable className="h-4 w-4" /> {seeding ? 'Menambahkan…' : 'Tambahkan kabel'}
          </button>
        </section>
      )}

      {/* Database nama barang (edit langsung) */}
      <section className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            {kind === 'ASET' ? 'Database Nama Aset (SKU)' : 'Database Nama Material'} · {rows.length}
          </h3>
        </div>
        <SearchInput
          value={query}
          onValueChange={setQuery}
          placeholder="Cari nama, kode, atau ukuran..."
          className="min-h-[44px] w-full rounded-control border border-slate-300 px-3"
        />
        <ImportFilterChips value={importFilter} onChange={setImportFilter} importedCount={rows.filter((r) => isImported(r.importInfo)).length} />
        <div className="flex max-h-[36rem] flex-col gap-1.5 overflow-y-auto">
          {shown.length === 0 && <div className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">Tidak ada data.</div>}
          {shown.map((r) =>
            editId === r.id ? (
              <form
                key={r.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveEdit(r.id);
                }}
                className="flex flex-col gap-2 rounded-control border border-primary bg-primary-soft p-3 text-xs"
              >
                <span className="font-mono font-bold text-slate-700">{r.id}</span>
                <input
                  required
                  aria-label="Nama"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-3"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    aria-label="Ukuran / Spesifikasi"
                    value={editSize}
                    onChange={(e) => setEditSize(e.target.value)}
                    placeholder="Ukuran / Spesifikasi"
                    className="min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-3"
                  />
                  <select
                    aria-label="Kategori"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-2"
                  >
                    {!categories.some((c) => c.category_name === editCategory) && <option value={editCategory}>{editCategory}</option>}
                    {categories.map((c) => (
                      <option key={c.category_id} value={c.category_name}>
                        {c.category_name}
                      </option>
                    ))}
                  </select>
                </div>
                {kind === 'MATERIAL' && (
                  <label className="flex items-center gap-2 font-semibold text-slate-700">
                    Lama pesan (hari)
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      aria-label="Lama pesan (hari)"
                      value={editLead}
                      onChange={(e) => setEditLead(e.target.value)}
                      placeholder="1"
                      className="min-h-[44px] w-24 rounded-control border border-slate-300 bg-white px-3 text-right"
                    />
                    <span className="font-normal text-slate-500">dipakai Daftar Belanja RaB.Ku untuk saran beli duluan</span>
                  </label>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setEditId(null)} className="min-h-[40px] rounded-control border border-slate-300 bg-white font-bold text-slate-700">
                    Batal
                  </button>
                  <button type="submit" className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-control bg-primary font-semibold text-primary-fg">
                    <Check className="h-4 w-4" /> Simpan
                  </button>
                </div>
              </form>
            ) : (
              <div
                key={r.id}
                className={`flex items-center gap-2.5 rounded-control border px-3 py-2 text-xs ${
                  dupIds.has(r.id) ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-slate-50'
                }`}
              >
                {r.photo ? (
                  <img src={r.photo} alt="" className="h-10 w-10 shrink-0 rounded-control border object-cover" />
                ) : (
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control border border-slate-200 bg-white text-slate-400">
                    {kind === 'ASET' ? <Wrench className="h-4 w-4" /> : <Package className="h-4 w-4" />}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <strong className="min-w-0 truncate text-slate-900">{r.name}</strong>
                    <ImportBadge info={r.importInfo} className="shrink-0" />
                  </div>
                  <div className="truncate text-slate-500">
                    {r.id} · {r.size || '-'} · {r.category}
                  </div>
                  <div className="truncate text-slate-400">{r.info}</div>
                  {/* Revisi 16 Des: spek ukuran per biji dari RaB.Ku (baca saja) + riwayat versi */}
                  {kind === 'MATERIAL' && <MaterialSpecInfo materialId={r.id} />}
                  {showPrices && r.initialPrice > 0 && (
                    <div className="truncate text-slate-500">
                      Harga Awal: {formatRupiah(r.initialPrice)}
                      {r.initialDate ? ` · ${formatShortDate(r.initialDate)}` : ''}
                    </div>
                  )}
                  {/* Notulen 10: Edit Harga Awal per barang → ikut tercatat di Riwayat Harga */}
                  {canEdit && showPrices && (
                    <button
                      type="button"
                      onClick={() => setPriceTarget({ id: r.id, name: r.name })}
                      className="mt-1 inline-flex min-h-[32px] items-center gap-1 rounded-control border border-slate-300 px-2.5 text-[0.6875rem] font-bold text-slate-700"
                    >
                      <Banknote className="h-3.5 w-3.5" /> Edit Harga Awal
                    </button>
                  )}
                </div>
                {canEdit && (
                  <button
                    type="button"
                    aria-label={`Edit ${r.name}`}
                    onClick={() => {
                      setEditId(r.id);
                      setEditName(r.name);
                      setEditSize(r.size);
                      setEditCategory(r.category);
                      setEditLead(r.leadTime != null ? String(r.leadTime) : '');
                    }}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-control border border-slate-200 bg-white text-slate-700"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                )}
                {kind === 'MATERIAL' && <DetailChevronLink id={r.id} label={r.name} />}
              </div>
            )
          )}
        </div>
      </section>

      <MergeDialog kind={kind} group={mergeGroup} onClose={() => setMergeGroup(null)} />
      {priceTarget && <InitialPriceModal kind={kind} id={priceTarget.id} name={priceTarget.name} onClose={() => setPriceTarget(null)} />}
    </div>
  );
}

/** Pop-up konfirmasi Merge dengan "Pilih Data yang Dipertahankan" (foto & kategori record utama dipakai). */
function MergeDialog({
  kind,
  group,
  onClose,
}: {
  kind: Kind;
  group: DuplicateGroup<AssetRecord> | DuplicateGroup<MaterialRecord> | null;
  onClose: () => void;
}) {
  const { snapshot, reload, notify } = useAppData();
  const [keepId, setKeepId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  if (!group || !snapshot) return null;
  const items = group.items.map((x) => {
    if ('asset_id' in x) {
      const st = getSkuAggregateStats(x, snapshot.asset_units);
      return { id: x.asset_id, photo: x.photo_url, category: x.category, detail: `${st.units.length} unit · ${st.healthyCount} Sehat` };
    }
    return {
      id: x.material_id,
      photo: x.motif_photo_url,
      category: x.category,
      detail: `Stok ${formatPcsBreakdown(x, getMaterialTotalStock(snapshot, x.material_id))} · ${x.purchase_unit}`,
    };
  });
  const keep = keepId || items[0]?.id;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => !busy && onClose()}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label="Konfirmasi Merge"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-sm shadow-lg"
      >
        <div className="flex items-start justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <GitMerge className="h-5 w-5 text-primary-ink" /> Merge {kind === 'ASET' ? 'SKU Aset' : 'Material'}
          </h2>
          <button type="button" aria-label="Tutup" onClick={onClose} className="rounded-lg border p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-xs text-slate-600">
          <strong>{group.name}</strong> · {group.size}. Pilih Data yang Dipertahankan: foto & kategorinya dipakai, seluruh{' '}
          {kind === 'ASET' ? 'unit' : 'stok/batch'} dan riwayat data lain pindah ke data ini. Data lain masuk Recycle Bin.
        </p>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-xs font-bold text-slate-700">Pilih Data yang Dipertahankan</legend>
          {items.map((it) => (
            <label
              key={it.id}
              className={`flex cursor-pointer items-center gap-3 rounded-control border-2 p-2.5 text-xs ${
                keep === it.id ? 'border-primary bg-primary-soft' : 'border-slate-200 bg-white'
              }`}
            >
              <input type="radio" name="keep" checked={keep === it.id} onChange={() => setKeepId(it.id)} className="h-4 w-4" />
              {it.photo ? (
                <img src={it.photo} alt="" className="h-11 w-11 shrink-0 rounded-control border object-cover" />
              ) : (
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-control border bg-slate-50 text-slate-400">
                  <Package className="h-4 w-4" />
                </span>
              )}
              <span className="min-w-0">
                <strong className="block font-mono text-slate-900">{it.id}</strong>
                <span className="block text-slate-600">{it.category}</span>
                <span className="block text-slate-500">{it.detail}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="min-h-[44px] rounded-control border border-slate-300 text-xs font-bold text-slate-700">
            Batal
          </button>
          <button
            type="button"
            disabled={busy || !keep}
            onClick={async () => {
              setBusy(true);
              try {
                const ids = items.map((x) => x.id);
                if (kind === 'ASET') {
                  const r = await mergeAssetSkus(snapshot, keep, ids);
                  notify(`${r.archived} SKU digabung ke ${keep} (${r.movedUnits} unit dipindah).`, 'success', { title: 'Data berhasil digabung' });
                } else {
                  const r = await mergeMaterials(snapshot, keep, ids);
                  notify(`${r.archived} material digabung ke ${keep} (${r.movedBatches} batch stok dipindah).`, 'success', { title: 'Data berhasil digabung' });
                }
                setKeepId('');
                onClose();
                await reload();
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Merge gagal', 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="min-h-[44px] rounded-control bg-primary text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
          >
            {busy ? 'Menggabungkan...' : 'Ya, Merge'}
          </button>
        </div>
      </div>
    </div>
  );
}
