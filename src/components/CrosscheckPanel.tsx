'use client';

import React, { useMemo, useState } from 'react';
import { Camera, CheckCircle2, ClipboardCheck, ListChecks, Truck, UserCheck, X } from 'lucide-react';
import {
  BATCH_TYPE_LABEL,
  CROSSCHECK_ROLES,
  confirmCrosscheck,
  getBatchDestination,
  getCrosscheckLines,
  getPendingCrosscheckBatches,
  isCrosscheckPhotoOptional,
  type AssetCheckResult,
} from '@/lib/crosscheckEngine';
import { compressEvidenceFile, formatBytes, generateSamplePhoto, type CompressedPhotoResult } from '@/lib/imageCompression';
import { formatPcsBreakdown, getBaseUnitLabel, getBatchRoute } from '@/lib/inventoryEngine';
import type { AppDatabaseSnapshot, SuratJalanBatch, UserRecord } from '@/types/database';
import { NumberInput } from '@/components/ui/number-input';

type Notify = (message: string, kind?: 'success' | 'error' | 'info') => void;

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function canCrosscheck(user: UserRecord | null | undefined): boolean {
  return Boolean(user && (CROSSCHECK_ROLES as readonly string[]).includes(user.role));
}

/**
 * Notulen 6 — daftar "Menunggu Cross-Check Bongkar Muat" + modal verifikasi.
 * Dipakai di Dashboard, tab Mutasi Barang › Cross-Check, dan Detail Proyek (filter `destination`).
 */
export function CrosscheckPanel({
  snapshot,
  activeUser,
  destination,
  notify,
  onDone,
  compact = false,
  title = 'Menunggu Cross-Check Bongkar Muat',
}: {
  snapshot: AppDatabaseSnapshot;
  activeUser: UserRecord;
  destination?: string | null;
  notify: Notify;
  onDone: () => Promise<void> | void;
  compact?: boolean;
  title?: string;
}) {
  const pending = getPendingCrosscheckBatches(snapshot, destination || null);
  const [open, setOpen] = useState<{ batch: SuratJalanBatch; mode: 'quick' | 'detail' } | null>(null);
  const allowed = canCrosscheck(activeUser);

  if (compact && pending.length === 0) return null;

  return (
    <section className="rounded-card border border-sky-200 bg-white p-4 shadow-sm">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 text-base font-bold text-slate-900">
          <Truck className="h-5 w-5 text-sky-600" /> {title}
          <span
            className={`rounded-full px-2 py-0.5 text-[0.6875rem] font-bold ${
              pending.length > 0 ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {pending.length}
          </span>
        </h2>
        {!allowed && pending.length > 0 && (
          <span className="text-[0.6875rem] text-slate-500">Konfirmasi dilakukan Admin / Owner / Staff Gudang / Mandor.</span>
        )}
      </div>
      {pending.length === 0 ? (
        <div className="rounded-control border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
          Tidak ada barang dalam perjalanan{destination ? ` menuju ${destination}` : ''}.
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {(compact ? pending.slice(0, 4) : pending).map((b) => {
            const route = getBatchRoute(snapshot, b);
            const lines = getCrosscheckLines(snapshot, b);
            const itemCount = lines.assets.length + lines.materials.length;
            // Notulen 8: judul = nama barang (1 jenis) atau "Pengiriman Batch (X Jenis Barang)"; total unit di kanan
            const typeKeys = new Set([
              ...lines.assets.map((l) => `A:${l.unit.asset_id}`),
              ...lines.materials.map((l) => `M:${l.material.material_id}`),
            ]);
            const totalQty = lines.assets.length + lines.materials.reduce((sum, l) => sum + l.expected, 0);
            let headline = `Pengiriman Batch (${typeKeys.size} Jenis Barang)`;
            let qtyUnit = 'Unit';
            if (typeKeys.size === 1) {
              if (lines.assets.length > 0) {
                headline = lines.assets[0].sku?.asset_name || lines.assets[0].unit.asset_id;
              } else if (lines.materials.length > 0) {
                headline = lines.materials[0].material.material_name;
                qtyUnit = getBaseUnitLabel(lines.materials[0].material);
              }
            } else if (typeKeys.size === 0) {
              headline = b.items_summary || `${itemCount} jenis barang`;
            }
            return (
              <div key={b.batch_id} className="flex flex-col gap-2.5 rounded-control border border-sky-100 bg-sky-50/60 p-3 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                      Dalam Perjalanan
                    </span>
                    <span className="text-[0.6875rem] font-bold text-slate-500">{BATCH_TYPE_LABEL[b.batch_type]}</span>
                    <span className="font-mono text-[0.6875rem] text-slate-400">{b.batch_id}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="min-w-0 text-sm font-bold text-slate-900">{headline}</span>
                    <span className="shrink-0 text-sm font-bold text-slate-900">
                      {totalQty.toLocaleString('id-ID')} {qtyUnit}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-slate-700">
                    {route.from} - {getBatchDestination(snapshot, b)}
                  </div>
                  <div className="text-xs text-slate-500">
                    Pembawa: {b.received_by || '-'} · {formatDateTime(b.created_at)}
                  </div>
                </div>
                {allowed && (
                  <div className="grid w-full grid-cols-2 gap-2 md:flex md:w-auto">
                    <button
                      type="button"
                      onClick={() => setOpen({ batch: b, mode: 'quick' })}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-control bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Semua Sesuai
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpen({ batch: b, mode: 'detail' })}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <ListChecks className="h-4 w-4" /> Verifikasi Rincian
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {compact && pending.length > 4 && (
            <a href="/mutasi-barang?tab=crosscheck" className="text-center text-xs font-bold text-sky-700 underline">
              Lihat semua ({pending.length})
            </a>
          )}
        </div>
      )}
      {open && (
        <CrosscheckModal
          snapshot={snapshot}
          activeUser={activeUser}
          batch={open.batch}
          initialMode={open.mode}
          notify={notify}
          onClose={() => setOpen(null)}
          onDone={async () => {
            setOpen(null);
            await onDone();
          }}
        />
      )}
    </section>
  );
}

function CrosscheckModal({
  snapshot,
  activeUser,
  batch,
  initialMode,
  notify,
  onClose,
  onDone,
}: {
  snapshot: AppDatabaseSnapshot;
  activeUser: UserRecord;
  batch: SuratJalanBatch;
  initialMode: 'quick' | 'detail';
  notify: Notify;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const lines = useMemo(() => getCrosscheckLines(snapshot, batch), [snapshot, batch]);
  const [mode, setMode] = useState(initialMode);
  const [pic, setPic] = useState(activeUser.full_name);
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<CompressedPhotoResult | null>(null);
  const photoOptional = isCrosscheckPhotoOptional(activeUser.role);
  const [busy, setBusy] = useState(false);
  const [assetRes, setAssetRes] = useState<Record<string, AssetCheckResult>>({});
  const [matRes, setMatRes] = useState<Record<string, { good: number; damaged: number }>>(() =>
    Object.fromEntries(lines.materials.map((m) => [m.material.material_id, { good: m.expected, damaged: 0 }]))
  );
  const route = getBatchRoute(snapshot, batch);
  const dest = getBatchDestination(snapshot, batch);

  const handlePhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const res = await compressEvidenceFile(file);
      setPhoto(res);
      notify(`Foto terkompresi menjadi ${formatBytes(res.compressedBytes)}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal kompres foto', 'error');
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      const res = await confirmCrosscheck(snapshot, batch.batch_id, {
        pic_name: pic,
        photo_url: photo?.dataUrl || '',
        notes,
        assetResults: mode === 'detail' ? assetRes : undefined,
        materialResults: mode === 'detail' ? matRes : undefined,
      });
      notify(
        res.status === 'SESUAI'
          ? `Cross-Check ${batch.batch_id} selesai: semua sesuai. Stok ${dest} sudah bertambah.`
          : `Cross-Check ${batch.batch_id} selesai dengan ${res.discrepancies} selisih. Laporan dikirim ke OWNER.`,
        res.status === 'SESUAI' ? 'success' : 'info'
      );
      await onDone();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan Cross-Check', 'error');
    } finally {
      setBusy(false);
    }
  };

  const inputCls = 'min-h-[40px] rounded-control border border-slate-300 bg-white px-2.5 text-sm';

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cross-Check Bongkar Muat"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-card"
      >
        <div className="flex items-start justify-between gap-2 border-b border-slate-200 p-4">
          <div>
            <h2 className="inline-flex items-center gap-2 text-base font-bold text-slate-900">
              <ClipboardCheck className="h-5 w-5 text-sky-600" /> Cross-Check Bongkar Muat
            </h2>
            <p className="text-xs text-slate-500">
              {BATCH_TYPE_LABEL[batch.batch_type]} · {batch.batch_id} · {route.from} → {dest}
            </p>
          </div>
          <button type="button" aria-label="Tutup" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto p-4 text-sm">
          <div className="flex gap-2" role="tablist">
            {(['quick', 'detail'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={`min-h-[38px] flex-1 rounded-control border px-3 text-xs font-bold ${
                  mode === m ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {m === 'quick' ? 'Semua Sesuai (1 klik)' : 'Verifikasi Rincian Per Item'}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-1.5 rounded-control border border-slate-200 p-3">
            <div className="text-xs font-bold text-slate-700">
              Isi surat jalan ({lines.assets.length + lines.materials.length} baris)
            </div>
            {lines.assets.length === 0 && lines.materials.length === 0 && (
              <div className="text-xs text-slate-500">Tidak ada barang yang masih dalam perjalanan pada surat jalan ini.</div>
            )}
            {lines.assets.map((l) => {
              const r = assetRes[l.unit.unit_id] || 'DITERIMA';
              return (
                <div key={l.unit.unit_id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5 first:border-0 first:pt-0">
                  <div className="min-w-0 text-xs">
                    <div className="font-bold text-slate-900">
                      {l.sku?.asset_name || l.unit.asset_id} <span className="font-mono text-[0.6875rem] text-slate-500">{l.unit.unit_id}</span>
                    </div>
                    <div className="text-slate-500">Dikirim: {l.sentCondition}</div>
                    {/* Notulen 9: cek kelengkapan isi set saat bongkar muat */}
                    {l.sku?.is_set && (
                      <div className="text-slate-600">
                        <strong>Isi Set:</strong> {l.sku.set_contents || '-'}
                      </div>
                    )}
                  </div>
                  {mode === 'detail' ? (
                    <select
                      aria-label={`Hasil cek ${l.unit.unit_id}`}
                      value={r}
                      onChange={(e) => setAssetRes((p) => ({ ...p, [l.unit.unit_id]: e.target.value as AssetCheckResult }))}
                      className={`${inputCls} text-xs font-bold ${
                        r === 'DITERIMA' ? 'text-emerald-700' : r === 'RUSAK' ? 'text-red-700' : 'text-amber-800'
                      }`}
                    >
                      <option value="DITERIMA">{l.sentCondition === 'Sehat' ? 'Diterima Sehat' : 'Diterima (tetap Rusak)'}</option>
                      {l.sentCondition === 'Sehat' && <option value="RUSAK">Tiba Rusak</option>}
                      <option value="HILANG">Tidak Ada / Kurang</option>
                    </select>
                  ) : (
                    <span className="text-xs font-bold text-emerald-700">1 Unit ✓</span>
                  )}
                </div>
              );
            })}
            {lines.materials.map((l) => {
              const id = l.material.material_id;
              const v = matRes[id] || { good: l.expected, damaged: 0 };
              const unit = getBaseUnitLabel(l.material);
              const missing = Math.max(0, l.expected - v.good - v.damaged);
              return (
                <div key={id} className="flex flex-col gap-1.5 border-t border-slate-100 pt-1.5 first:border-0 first:pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{l.material.material_name}</div>
                      <div className="text-slate-500">
                        Surat jalan: {l.expected} {unit} ({formatPcsBreakdown(l.material, l.expected)})
                      </div>
                    </div>
                    {mode === 'quick' && (
                      <span className="font-bold text-emerald-700">
                        {l.expected} {unit} ✓
                      </span>
                    )}
                  </div>
                  {mode === 'detail' && (
                    <div className="grid grid-cols-3 gap-2">
                      <label className="flex flex-col gap-0.5 text-[0.6875rem] font-bold text-slate-600">
                        Sehat diterima ({unit})
                        <NumberInput decimals={2}
                          min={0}
                          max={l.expected}
                          value={v.good}
                          onChange={(e) =>
                            setMatRes((p) => ({
                              ...p,
                              [id]: { good: Math.min(l.expected, Math.max(0, Number(e.target.value))), damaged: Math.min(v.damaged, l.expected - Math.max(0, Number(e.target.value))) },
                            }))
                          }
                          className={inputCls}
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[0.6875rem] font-bold text-slate-600">
                        Rusak saat bongkar
                        <NumberInput decimals={2}
                          min={0}
                          value={v.damaged}
                          onChange={(e) =>
                            setMatRes((p) => ({
                              ...p,
                              [id]: { ...v, damaged: Math.min(l.expected - v.good, Math.max(0, Number(e.target.value))) },
                            }))
                          }
                          className={inputCls}
                        />
                      </label>
                      <div className="flex flex-col gap-0.5 text-[0.6875rem] font-bold text-slate-600">
                        Kurang (otomatis)
                        <div className={`grid min-h-[40px] place-items-center rounded-control ${missing > 0 ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-500'}`}>
                          {missing}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
            PIC Cross-Check (Pemeriksa Fisik) *
            <div className="flex gap-1.5">
              <input
                type="text"
                value={pic}
                onChange={(e) => setPic(e.target.value)}
                placeholder="Nama pemeriksa / tukang / kuli"
                className={`${inputCls} flex-1`}
              />
              <button
                type="button"
                onClick={() => setPic(activeUser.full_name)}
                title="Isi dengan nama saya"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-control border border-slate-300 px-2.5 text-[0.6875rem] font-bold text-slate-700"
              >
                <UserCheck className="h-4 w-4" /> Saya
              </button>
            </div>
            <span className="text-[0.6875rem] font-medium text-slate-500">
              Boleh diketik manual bila yang menghitung fisik adalah tukang / kuli (mis. pasir, barang sedikit).
            </span>
          </label>

          <div className="flex flex-col gap-1.5">
            <div className="text-xs font-bold text-slate-700">Foto Tumpukan Barang Setelah Diturunkan {photoOptional ? '(opsional)' : '*'}</div>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-control border border-slate-300 px-3 text-xs font-bold">
                <Camera className="h-4 w-4" /> Ambil / Unggah Foto
                <input type="file" accept="image/*" capture="environment" onChange={(e) => void handlePhoto(e.target.files?.[0])} className="hidden" />
              </label>
              <button
                type="button"
                onClick={() => void generateSamplePhoto('Tumpukan Bongkar Muat').then(setPhoto)}
                className="inline-flex min-h-[42px] items-center rounded-control border border-slate-300 px-3 text-xs font-bold"
              >
                Foto Sampel Cepat
              </button>
            </div>
            {photo && (
              <div className="flex items-center gap-3 rounded-control border border-emerald-200 bg-emerald-50 p-2 text-xs">
                <img src={photo.dataUrl} alt="Tumpukan barang" className="h-10 w-14 rounded object-cover" />
                <span className="font-bold text-emerald-800">Siap ({formatBytes(photo.compressedBytes)})</span>
              </div>
            )}
          </div>

          <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
            Catatan (opsional)
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="rounded-control border border-slate-300 p-2.5 text-sm" />
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 p-3">
          <button type="button" disabled={busy} onClick={onClose} className="min-h-[44px] rounded-control border border-slate-300 px-4 text-xs font-bold text-slate-700">
            Batal
          </button>
          <button
            type="button"
            disabled={busy || (!photo && !photoOptional) || !pic.trim()}
            onClick={() => void submit()}
            className="min-h-[44px] rounded-control bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {mode === 'quick' ? 'Konfirmasi Semua Sesuai' : 'Simpan Hasil Cross-Check'}
          </button>
        </div>
      </div>
    </div>
  );
}
