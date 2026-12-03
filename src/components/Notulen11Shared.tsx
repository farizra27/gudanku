'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Camera, CircleDot, GitMerge, ImageIcon, ImagePlus, MapPin, Package, Warehouse as WarehouseIcon, Wrench, X } from 'lucide-react';
import { DetailChevronLink } from '@/components/Notulen9Shared';
import { useAppData } from '@/context/AppDataContext';
import { SearchInput } from '@/components/ui/search-input';
import { compressEvidenceFile, formatBytes } from '@/lib/imageCompression';
import {
  formatPcsBreakdown,
  formatShortDate,
  getBatchRoute,
  getMaterialAvailableTotal,
  getProjectMaterialBalance,
  getPositionSuggestions,
  getProjectMapsUrl,
  getWarehouseMapsUrl,
  getWarehouses,
  isWarehouseLocation,
  normalizeLocation,
} from '@/lib/inventoryEngine';
import { detailHref } from '@/lib/notulen9Engine';
import {
  findSimilarTasks,
  getBatchLinePosition,
  getMasterPhotoRows,
  mergeTaskMasters,
  setAssetUnitPhoto,
  setMaterialPhoto,
  updateBatchLinePosition,
  type BatchLineRef,
  type MasterPhotoRow,
} from '@/lib/notulen11Engine';
import { DEFAULT_ASSET_PHOTO } from '@/lib/seedData';
import type { AppDatabaseSnapshot, MaterialRecord, SuratJalanBatch, TaskMaster } from '@/types/database';

// ============================================================================
// Modal sederhana (Design System: rounded-card, bg-white → surface di Mode Malam)
// ============================================================================

export function N11Modal({
  title,
  icon,
  onClose,
  children,
  z = 'z-[80]',
}: {
  title: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  z?: string;
}) {
  return (
    <div className={`fixed inset-0 ${z} flex items-center justify-center bg-slate-950/60 p-4`} onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-xs shadow-lg"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex min-w-0 items-center gap-2 text-base font-bold text-slate-900">
            {icon}
            <span className="truncate">{title}</span>
          </h2>
          <button type="button" aria-label="Tutup" onClick={onClose} className="grid h-10 w-10 shrink-0 place-items-center rounded-control text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ============================================================================
// EDIT FOTO (dipakai di modal Edit Unit) — foto lama langsung digantikan saat disimpan
// ============================================================================

export function PhotoEditField({
  label = 'Foto',
  value,
  onChange,
  hasUpload,
  disabled,
}: {
  label?: string;
  value: string | null;
  onChange: (dataUrl: string, sizeLabel: string) => void;
  /** true bila foto saat ini hasil unggah (tombol "Edit Foto"); false → "Tambah Foto". */
  hasUpload: boolean;
  disabled?: boolean;
}) {
  const { notify } = useAppData();
  const [busy, setBusy] = useState(false);
  const show = value && value !== DEFAULT_ASSET_PHOTO ? value : null;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-bold text-slate-700">{label}</span>
      <div className="flex items-center gap-3 rounded-control border border-slate-200 bg-slate-50 p-2">
        {show ? (
          <img src={show} alt={label} className="h-16 w-20 shrink-0 rounded-lg border border-slate-200 object-cover" />
        ) : (
          <div className="grid h-16 w-20 shrink-0 place-items-center rounded-lg border border-dashed border-slate-300 text-slate-400">
            <ImagePlus className="h-6 w-6" />
          </div>
        )}
        <label
          className={`inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 ${
            disabled || busy ? 'pointer-events-none opacity-50' : ''
          }`}
        >
          <Camera className="h-4 w-4" /> {busy ? 'Memproses...' : hasUpload ? 'Edit Foto' : 'Tambah Foto'}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={disabled || busy}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              setBusy(true);
              try {
                const c = await compressEvidenceFile(f);
                onChange(c.dataUrl, formatBytes(c.compressedBytes));
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Gagal memproses foto', 'error');
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
      </div>
    </div>
  );
}

// ============================================================================
// MASTER FOTO (Settings › Master Data)
// ============================================================================

export function MasterPhotoPanel() {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'ALL' | 'ASET' | 'MATERIAL'>('ALL');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const rows = useMemo(() => (snapshot ? getMasterPhotoRows(snapshot) : []), [snapshot]);
  if (!snapshot || !activeUser) return null;
  const canEdit = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser.role);
  const needle = query.trim().toLowerCase();
  const shown = rows
    .filter((r) => kind === 'ALL' || r.kind === kind)
    .filter((r) => !onlyMissing || !r.uploaded)
    .filter((r) => !needle || `${r.id} ${r.name} ${r.detail}`.toLowerCase().includes(needle));
  const missing = rows.filter((r) => !r.uploaded).length;

  const upload = async (r: MasterPhotoRow, file: File) => {
    setBusyId(`${r.kind}|${r.id}`);
    try {
      const c = await compressEvidenceFile(file);
      if (r.kind === 'ASET') {
        const res = await setAssetUnitPhoto(snapshot, r.id, c.dataUrl);
        notify(`Foto ${r.id} disimpan (${formatBytes(c.compressedBytes)})${res.skuSynced ? ' · foto Master SKU ikut diperbarui' : ''}.`, 'success');
      } else {
        await setMaterialPhoto(snapshot, r.id, c.dataUrl);
        notify(`Foto ${r.name} disimpan (${formatBytes(c.compressedBytes)}).`, 'success');
      }
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan foto', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Master Foto · {rows.length}</h3>
        <p className="text-xs text-slate-500">
          Unggah / ganti foto barang dari satu tempat. 1 baris = 1 Unit ID aset atau 1 Material. Foto Master SKU aset otomatis mengikuti foto
          Unit ID pertama. {missing > 0 ? `${missing} barang belum punya foto asli.` : 'Semua barang sudah punya foto asli.'}
        </p>
      </div>
      <SearchInput
        value={query}
        onValueChange={setQuery}
        placeholder="Cari nama, Unit ID, atau kode material..."
        className="min-h-[44px] w-full rounded-control border border-slate-300 px-3 text-base sm:text-sm"
      />
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 [&>*]:shrink-0">
        {(
          [
            ['ALL', 'Semua'],
            ['ASET', 'Unit Aset'],
            ['MATERIAL', 'Material'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={`min-h-[38px] rounded-control border px-3 text-xs font-bold ${
              kind === k ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            {l}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setOnlyMissing((v) => !v)}
          className={`min-h-[38px] rounded-control border px-3 text-xs font-bold ${
            onlyMissing ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'
          }`}
        >
          Belum ada foto asli
        </button>
      </div>
      <div className="flex max-h-[36rem] flex-col gap-1.5 overflow-y-auto">
        {shown.length === 0 && <div className="rounded-control bg-slate-50 p-3 text-xs text-slate-500">Tidak ada data.</div>}
        {shown.slice(0, 200).map((r) => {
          const key = `${r.kind}|${r.id}`;
          const busy = busyId === key;
          return (
            <div key={key} className="flex items-center gap-2.5 rounded-control border border-slate-200 bg-white p-2">
              {r.photo ? (
                <img
                  src={r.photo}
                  alt={`Foto ${r.name}`}
                  className={`h-14 w-14 shrink-0 rounded-lg border border-slate-200 object-cover ${r.uploaded ? '' : 'opacity-80'}`}
                />
              ) : (
                <div className="grid h-14 w-14 shrink-0 place-items-center rounded-lg border border-dashed border-slate-300 text-slate-400">
                  {r.kind === 'ASET' ? <Wrench className="h-5 w-5" /> : <Package className="h-5 w-5" />}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-slate-900">{r.name}</div>
                <Link href={detailHref(r.id)} className="block truncate font-mono text-[0.6875rem] font-bold text-slate-500 underline-offset-2 hover:underline">
                  {r.id}
                </Link>
                <div className="flex flex-wrap items-center gap-1 text-[0.6875rem] text-slate-500">
                  <span className="truncate">{r.detail}</span>
                  {!r.uploaded && <span className="rounded-full bg-amber-50 px-1.5 text-[0.625rem] font-medium text-amber-700">Foto sampel</span>}
                  {r.isFirstUnit && <span className="rounded-full bg-sky-50 px-1.5 text-[0.625rem] font-medium text-sky-700">Foto SKU</span>}
                </div>
              </div>
              {canEdit && (
                <label
                  className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1 rounded-control border px-2.5 text-xs font-bold ${
                    r.uploaded ? 'border-slate-300 bg-transparent text-slate-700' : 'border-primary bg-primary text-primary-fg'
                  } ${busy ? 'pointer-events-none opacity-50' : ''}`}
                >
                  <Camera className="h-3.5 w-3.5" /> {busy ? '...' : r.uploaded ? 'Edit Foto' : 'Tambah Foto'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void upload(r, f);
                    }}
                  />
                </label>
              )}
            </div>
          );
        })}
        {shown.length > 200 && <div className="p-2 text-center text-[0.6875rem] text-slate-500">Menampilkan 200 dari {shown.length}. Persempit pencarian.</div>}
      </div>
    </div>
  );
}

// ============================================================================
// ROUTE INPUT CARD (Origin → Destination) + Pin Lokasi Google Maps
// ============================================================================

export function getLocationMapsUrl(snapshot: AppDatabaseSnapshot, location: string): { url: string | null; kind: 'PROYEK' | 'GUDANG' | 'LAIN' } {
  const loc = normalizeLocation(location);
  const project = snapshot.projects.find((p) => p.project_name === loc);
  if (project) return { url: getProjectMapsUrl(project), kind: 'PROYEK' };
  if (isWarehouseLocation(loc)) {
    const w = getWarehouses(snapshot).find((x) => x.warehouse_name === loc);
    return { url: getWarehouseMapsUrl(w), kind: 'GUDANG' };
  }
  return { url: null, kind: 'LAIN' };
}

function RoutePoint({ snapshot, role, location }: { snapshot: AppDatabaseSnapshot; role: 'Asal' | 'Tujuan'; location: string }) {
  const maps = getLocationMapsUrl(snapshot, location);
  const sub = maps.kind === 'PROYEK' ? 'Proyek' : maps.kind === 'GUDANG' ? 'Gudang' : role === 'Asal' ? 'Suplier / lainnya' : 'Lokasi';
  return (
    <div className="flex min-h-[48px] items-center gap-2.5">
      <span className="relative z-[1] grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white">
        {role === 'Asal' ? <CircleDot className="h-4 w-4 text-slate-500" /> : <MapPin className="h-4 w-4 text-primary-ink" />}
      </span>
      <div className="min-w-0 flex-1 rounded-control border border-slate-200 bg-white px-3 py-1.5">
        <div className="text-[0.625rem] font-bold uppercase tracking-wide text-slate-400">
          {role === 'Asal' ? 'Origin · Asal' : 'Destination · Tujuan'} · {sub}
        </div>
        <div className="truncate text-sm font-semibold text-slate-900">{location || '-'}</div>
      </div>
      {maps.url ? (
        <a
          href={maps.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Buka rute Google Maps ke ${location}`}
          title="Buka rute di Google Maps"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-control border border-primary bg-primary-soft text-primary-ink hover:bg-primary hover:text-primary-fg"
        >
          <MapPin className="h-5 w-5" />
        </a>
      ) : (
        <span
          aria-label={maps.kind === 'GUDANG' ? 'Gudang belum punya link Google Maps' : 'Lokasi tanpa link Google Maps'}
          title={maps.kind === 'GUDANG' ? 'Gudang belum punya link Google Maps (isi di Settings › Master Data › Gudang)' : 'Tanpa link Google Maps'}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-control border border-slate-200 text-slate-400"
        >
          <MapPin className="h-5 w-5" />
        </span>
      )}
    </div>
  );
}

export function RouteInputCard({ snapshot, from, to }: { snapshot: AppDatabaseSnapshot; from: string; to: string }) {
  return (
    <div className="relative flex flex-col gap-1.5 rounded-control border border-slate-200 bg-slate-50 p-2.5">
      {/* garis penghubung Origin → Destination */}
      <span aria-hidden className="absolute bottom-[34px] left-[22px] top-[34px] w-0 border-l-2 border-dashed border-slate-300" />
      <RoutePoint snapshot={snapshot} role="Asal" location={from} />
      <RoutePoint snapshot={snapshot} role="Tujuan" location={to} />
    </div>
  );
}

// ============================================================================
// EDIT POSISI AKURAT PER ITEM (Detail Riwayat Mutasi)
// ============================================================================

export function EditPositionModal({
  batch,
  line,
  lineName,
  onClose,
}: {
  batch: SuratJalanBatch;
  line: BatchLineRef;
  lineName: string;
  onClose: () => void;
}) {
  const { snapshot, reload, notify } = useAppData();
  const dest = snapshot ? getBatchRoute(snapshot, batch).to : '';
  const current = snapshot ? getBatchLinePosition(snapshot, batch, line) : null;
  const [value, setValue] = useState(current && !/^\d+ posisi$/.test(current) ? current : '');
  const [units, setUnits] = useState<string[]>(line.unitIds);
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;
  const suggestions = getPositionSuggestions(snapshot, isWarehouseLocation(dest) ? dest : '__PROYEK__');
  return (
    <N11Modal title="Edit Posisi Akurat" icon={<MapPin className="h-5 w-5 text-primary-ink" />} onClose={() => !busy && onClose()}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const res = await updateBatchLinePosition(snapshot, batch.batch_id, line, value, line.kind === 'Aset' ? units : undefined);
            notify(
              `Posisi Akurat ${lineName} di ${dest}: ${value.trim() || '(dikosongkan)'}${
                res.skipped > 0 ? ` · ${res.skipped} unit dilewati (sudah pindah lokasi)` : ''
              }.`,
              res.updated > 0 ? 'success' : 'info'
            );
            await reload();
            onClose();
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Gagal menyimpan Posisi Akurat', 'error');
          } finally {
            setBusy(false);
          }
        }}
        className="flex flex-col gap-3"
      >
        <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
          <div className="text-sm font-bold text-slate-900">{lineName}</div>
          <div className="text-slate-500">
            Lokasi tujuan: <strong className="text-slate-800">{dest}</strong>
            {current ? ` · posisi saat ini ${current}` : ' · posisi belum diisi'}
          </div>
        </div>
        {line.kind === 'Aset' && line.unitIds.length > 1 && (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 font-bold text-slate-700">Unit yang diubah</legend>
            <div className="flex flex-wrap gap-1.5">
              {line.unitIds.map((u) => {
                const on = units.includes(u);
                return (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setUnits((prev) => (on ? prev.filter((x) => x !== u) : [...prev, u]))}
                    className={`min-h-[36px] rounded-control border px-2.5 font-mono text-[0.6875rem] font-bold ${
                      on ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 text-slate-500'
                    }`}
                  >
                    {u}
                    {getBatchLinePosition(snapshot, batch, line, u) ? ` · ${getBatchLinePosition(snapshot, batch, line, u)}` : ''}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        <label className="flex flex-col gap-1 font-bold text-slate-700">
          Posisi Akurat di {dest}
          <input
            list="n11-pos-list"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={isWarehouseLocation(dest) ? 'Misal Rak A-2' : 'Misal Lantai 2'}
            className="min-h-[44px] w-full rounded-control border border-slate-300 px-3 text-sm"
          />
          <datalist id="n11-pos-list">
            {suggestions.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {suggestions.slice(0, 12).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setValue(p)}
                className={`min-h-[34px] rounded-full border px-2.5 text-[0.6875rem] font-semibold ${
                  value === p ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 text-slate-700'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        )}
        <p className="text-[0.6875rem] text-slate-500">
          Untuk pindah posisi di dalam gudang / proyek yang sama (misal Rak A → Rak B), pakai Edit Unit di halaman Detail Unit.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="min-h-[44px] rounded-control border border-slate-300 font-bold text-slate-700">
            Batal
          </button>
          <button
            type="submit"
            disabled={busy || (line.kind === 'Aset' && units.length === 0)}
            className="min-h-[44px] rounded-control bg-primary text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
          >
            {busy ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>
    </N11Modal>
  );
}

// ============================================================================
// MASTER TASK: badge Input Manual + saran Merge
// ============================================================================

export function ManualTaskMergeBox({ task, canMerge }: { task: TaskMaster; canMerge: boolean }) {
  const { snapshot, reload, notify } = useAppData();
  const [confirm, setConfirm] = useState<TaskMaster | null>(null);
  const [busy, setBusy] = useState(false);
  if (!snapshot) return null;
  const similar = findSimilarTasks(snapshot, task).slice(0, 3);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700">
          Input Manual
        </span>
        {task.manual_input_at && <span className="text-[0.6875rem] text-slate-500">dicatat dari Opname {formatShortDate(task.manual_input_at)}</span>}
      </div>
      {similar.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-control border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          <span className="font-bold">Mirip dengan task yang sudah ada:</span>
          {similar.map(({ task: t, score }) => (
            <div key={t.task_master_id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">
                {t.task_name} <span className="opacity-70">({Math.round(score * 100)}% mirip)</span>
              </span>
              {canMerge && (
                <button
                  type="button"
                  onClick={() => setConfirm(t)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-control border border-amber-500 bg-transparent px-2.5 font-bold"
                >
                  <GitMerge className="h-3.5 w-3.5" /> Merge
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {confirm && (
        <N11Modal title="Merge Task" icon={<GitMerge className="h-5 w-5 text-primary-ink" />} onClose={() => !busy && setConfirm(null)}>
          <p className="text-sm text-slate-700">
            Gabungkan <strong>{task.task_name}</strong> (Input Manual) ke <strong>{confirm.task_name}</strong>?
          </p>
          <ul className="list-disc pl-5 text-slate-600">
            <li>Kebutuhan alat & material digabung (barang sama → jumlah terbesar).</li>
            <li>Progres Kerja, checklist proyek & riwayat opname pindah ke {confirm.task_name}.</li>
            <li>Task Input Manual disembunyikan dari daftar; riwayatnya tetap tersimpan.</li>
          </ul>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => setConfirm(null)} className="min-h-[44px] rounded-control border border-slate-300 font-bold text-slate-700">
              Batal
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await mergeTaskMasters(snapshot, confirm.task_master_id, task.task_master_id);
                  notify(`Task "${task.task_name}" digabung ke "${confirm.task_name}".`, 'success');
                  await reload();
                  setConfirm(null);
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Merge gagal', 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="min-h-[44px] rounded-control bg-primary text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
            >
              {busy ? 'Menggabungkan...' : 'Merge'}
            </button>
          </div>
        </N11Modal>
      )}
    </div>
  );
}


// ============================================================================
// CARD MATERIAL di Barang di Proyek / Barang di Gudang — Total Stok & baris lokasi = UI Master Material
// ============================================================================

export function getMaterialGrandTotal(snapshot: AppDatabaseSnapshot, mat: MaterialRecord): number {
  const wh = getMaterialAvailableTotal(mat.material_id, snapshot.material_stocks);
  const proj = snapshot.projects.reduce((s, p) => s + getProjectMaterialBalance(snapshot, p.project_id, mat.material_id), 0);
  return wh + proj;
}

export function MaterialStockBlock({
  snapshot,
  mat,
  rows,
}: {
  snapshot: AppDatabaseSnapshot;
  mat: MaterialRecord;
  rows: Array<{ key: string; location: string; position?: string | null; qty: number; kind: 'GUDANG' | 'PROYEK' }>;
}) {
  const total = getMaterialGrandTotal(snapshot, mat);
  const isLow = mat.min_stock_alert > 0 && getMaterialAvailableTotal(mat.material_id, snapshot.material_stocks) <= mat.min_stock_alert;
  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-control border border-slate-200 bg-slate-50 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-[0.6875rem] font-bold uppercase text-slate-500">Total Stok</span>
          <strong className={`text-sm font-bold ${isLow ? 'text-red-700' : 'text-slate-900'}`}>{formatPcsBreakdown(mat, total)}</strong>
        </div>
        <div className="mt-1 text-xs text-slate-500">Semua gudang + semua proyek</div>
      </div>
      <div className="flex flex-col rounded-control border border-slate-200 text-xs">
        {rows.map((r, i) => (
          <div key={r.key} className={`flex items-baseline justify-between gap-2 px-3 py-2.5 ${i > 0 ? 'border-t border-slate-200' : ''}`}>
            <span className="inline-flex min-w-0 items-center gap-1 font-bold text-slate-600">
              {r.kind === 'GUDANG' ? <WarehouseIcon className="h-3.5 w-3.5 shrink-0 self-center" /> : <MapPin className="h-3.5 w-3.5 shrink-0 self-center" />}
              <span className="min-w-0 truncate">
                {r.location}
                {r.position ? <span className="font-medium text-slate-500"> · {r.position}</span> : null}
              </span>
            </span>
            <strong className="shrink-0 text-right text-slate-900">{formatPcsBreakdown(mat, r.qty)}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Pojok kanan atas card: [tombol gambar] [Detail Unit]. */
export function CardTopActions({ id, name, onPhoto }: { id: string; name: string; onPhoto: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        aria-label={`Lihat foto ${name}`}
        title="View Gambar"
        onClick={onPhoto}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-control border border-slate-200 text-slate-600 hover:bg-slate-50"
      >
        <ImageIcon className="h-4 w-4" />
      </button>
      <DetailChevronLink id={id} label={name} />
    </div>
  );
}
