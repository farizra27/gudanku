'use client';

import React, { useEffect, useState } from 'react';
import { Camera, MapPin, Video, Wrench, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { compressEvidenceFile, formatBytes } from '@/lib/imageCompression';
import {
  isPriceVisible, formatRupiah, formatShortDate, isDummyUnit, repairAssetUnit } from '@/lib/inventoryEngine';
import type { AssetRecord, AssetUnit } from '@/types/database';

/** Kartu unit satuan — desain sama seperti di halaman Barang di Gudang. */
export function UnitCard({ unit, sku }: { unit: AssetUnit; sku?: AssetRecord | null }) {
  const { snapshot } = useAppData();
  const status =
    unit.condition_status === 'Rusak'
      ? 'Rusak'
      : unit.condition_status === 'Dibuang' || unit.condition_status === 'Hilang'
      ? unit.condition_status
      : unit.arrival_status === 'Baru Tiba'
      ? 'Baru Tiba'
      : 'Sehat';
  const lastMove = snapshot?.asset_movements
    .filter((m) => m.unit_id === unit.unit_id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return (
    <article className="flex flex-col justify-between gap-2.5 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div>
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-700">
            <Wrench className="h-3.5 w-3.5 text-slate-400" />
            {unit.unit_id}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              status === 'Rusak'
                ? 'bg-red-50 text-red-700'
                : status === 'Baru Tiba'
                ? 'bg-blue-50 text-blue-700'
                : status === 'Sehat'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {status}
          </span>
        </div>
        <h3 className="mt-1.5 text-sm font-bold text-slate-900">{sku?.asset_name || unit.asset_id}</h3>
        <div className="text-xs text-slate-500">
          {sku?.size || '-'} · Warna {unit.color}
          {unit.serial_number ? ` · S/N ${unit.serial_number}` : ''}
        </div>
        <div className="mt-1 text-xs text-slate-500">
          Beli {formatShortDate(unit.purchase_date)} · {formatRupiah(unit.purchase_price)}
          {unit.supplier_name ? ` · ${unit.supplier_name}` : ''}
        </div>
        {/* Pembawa Terakhir dipindah ke detail riwayat unit (Notulen 4) */}
        <div className="mt-1 text-[0.6875rem] text-slate-400">
          Pembawa terakhir: {unit.last_carrier || '-'}
          {lastMove ? ` · ${lastMove.movement_type} ${formatShortDate(lastMove.created_at)}` : ''}
        </div>
        {unit.damage_detail && (
          <div className="mt-1.5 text-xs font-bold text-red-700">Kerusakan: {unit.damage_detail}</div>
        )}
      </div>
      <div className="inline-flex w-fit items-center gap-1 rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-800">
        <MapPin className="h-3.5 w-3.5" /> {unit.current_location}
      </div>
    </article>
  );
}

/** Pop-up Detail SKU: daftar kartu seluruh unit di bawah SKU (trace tanpa pindah halaman). */
export function SkuUnitsModal({ sku, onClose }: { sku: AssetRecord | null; onClose: () => void }) {
  const { snapshot } = useAppData();
  const [filter, setFilter] = useState<'Semua' | 'Sehat' | 'Rusak' | 'Dibuang/Hilang'>('Semua');
  if (!sku || !snapshot) return null;
  const units = snapshot.asset_units
    .filter((u) => u.asset_id === sku.asset_id)
    .filter((u) => {
      if (filter === 'Sehat') return u.condition_status === 'Sehat';
      if (filter === 'Rusak') return u.condition_status === 'Rusak';
      if (filter === 'Dibuang/Hilang') return u.condition_status === 'Dibuang' || u.condition_status === 'Hilang';
      return true;
    })
    .sort((a, b) => a.unit_id.localeCompare(b.unit_id));
  const repairs = (snapshot.asset_repairs || []).filter((r) => r.asset_id === sku.asset_id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detail unit ${sku.asset_name}`}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-card bg-slate-50 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <div>
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">{sku.asset_id}</span>
            <h2 className="mt-1 text-base font-bold text-slate-900">{sku.asset_name}</h2>
            <p className="text-xs text-slate-500">
              {sku.size} · {sku.category}
              {sku.is_project_standby ? ' · Alat Stand-by Proyek' : ''}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg border bg-white p-2">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-white px-5 py-2.5">
          {(['Semua', 'Sehat', 'Rusak', 'Dibuang/Hilang'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`min-h-[34px] rounded-full border px-3 text-xs font-bold ${
                filter === f ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
        <div className="overflow-y-auto p-4">
          {units.length === 0 ? (
            <div className="rounded-control border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              Tidak ada unit untuk filter ini.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {units.map((u) => (
                <UnitCard key={u.unit_id} unit={u} sku={sku} />
              ))}
            </div>
          )}
          {repairs.length > 0 && (
            <div className="mt-4 flex flex-col gap-2">
              <h3 className="text-sm font-bold text-slate-900">Riwayat Perbaikan</h3>
              {repairs
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .map((r) => (
                  <div key={r.repair_id} className="flex flex-wrap items-center gap-3 rounded-control border bg-white p-3 text-xs">
                    <img src={r.receipt_photo_url} alt="Nota part" className="h-14 w-14 rounded-lg border object-cover" />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold">
                        {r.unit_id} · {r.repair_place}
                        {r.repair_cost ? ` · ${formatRupiah(r.repair_cost)}` : ''}
                      </div>
                      <div className="text-slate-500">
                        {formatShortDate(r.created_at)} · oleh {r.repaired_by}
                      </div>
                    </div>
                    <video src={r.proof_video_url} controls className="h-20 rounded-lg border bg-black" />
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const MAX_VIDEO_BYTES = 30 * 1024 * 1024;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Gagal membaca file.'));
    r.readAsDataURL(file);
  });
}

/** Alur "Perbaiki": pilih ID unit spesifik -> wajib 3 bukti perbaikan. */
export function RepairUnitModal({ sku, onClose }: { sku: AssetRecord | null; onClose: () => void }) {
  const { snapshot, reload, notify } = useAppData();
  const [unitId, setUnitId] = useState('');
  const [receipt, setReceipt] = useState<{ url: string; label: string } | null>(null);
  const [video, setVideo] = useState<{ url: string; label: string } | null>(null);
  const [place, setPlace] = useState('');
  const [cost, setCost] = useState(0);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setUnitId('');
    setReceipt(null);
    setVideo(null);
    setPlace('');
    setCost(0);
    setNotes('');
  }, [sku]);
  if (!sku || !snapshot) return null;

  const damaged = snapshot.asset_units.filter((u) => u.asset_id === sku.asset_id && u.condition_status === 'Rusak');
  const selected = damaged.some((u) => u.unit_id === unitId) ? unitId : damaged[0]?.unit_id || '';
  const selectedUnit = damaged.find((u) => u.unit_id === selected);
  // Notulen 5: unit dummy QA boleh diperbaiki tanpa nota/video/nama tempat
  const proofOptional = Boolean(selectedUnit && isDummyUnit(snapshot, selectedUnit));
  const placeSuggestions = Array.from(new Set((snapshot.asset_repairs || []).map((r) => r.repair_place)));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3" onClick={onClose}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!proofOptional && (!receipt || !video || !place.trim())) {
            notify('Lengkapi 3 bukti perbaikan: nota part, video, dan nama tempat.', 'error');
            return;
          }
          setSaving(true);
          try {
            await repairAssetUnit(snapshot, selected, {
              receipt_photo_url: receipt?.url || '',
              proof_video_url: video?.url || '',
              repair_place: place,
              repair_cost: cost,
              notes,
            });
            notify(`Unit ${selected} selesai diperbaiki & kembali Sehat.`, 'success');
            onClose();
            await reload();
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Gagal simpan perbaikan', 'error');
          } finally {
            setSaving(false);
          }
        }}
        className="flex max-h-[92vh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Perbaiki: {sku.asset_name}</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg border p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="flex flex-col gap-1 font-bold text-slate-700">
          1. Pilih ID Unit yang Diperbaiki *
          <select
            required
            value={selected}
            onChange={(e) => setUnitId(e.target.value)}
            className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 font-mono text-sm"
          >
            {damaged.map((u) => (
              <option key={u.unit_id} value={u.unit_id}>
                {u.unit_id} · {u.damage_detail || 'Rusak'} · {u.current_location}
              </option>
            ))}
          </select>
        </label>
        {proofOptional && (
          <div className="rounded-control border border-violet-200 bg-violet-50 p-2.5 text-[0.6875rem] font-semibold text-violet-900">
            Unit DUMMY QA: bukti nota, video & tempat perbaikan boleh dikosongkan.
          </div>
        )}

        <div className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-slate-50 p-3">
          <span className="font-bold text-slate-700">2. Foto / Dokumen Nota Pembelian Part *</span>
          <label className="inline-flex min-h-[40px] w-fit cursor-pointer items-center gap-1.5 rounded-control border border-slate-300 bg-white px-3 font-bold text-slate-700">
            <Camera className="h-4 w-4" /> {receipt ? 'Ganti Nota' : 'Unggah Nota'}
            <input
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  if (f.type.startsWith('image/')) {
                    const c = await compressEvidenceFile(f);
                    setReceipt({ url: c.dataUrl, label: `${f.name} (${formatBytes(c.compressedBytes)})` });
                  } else {
                    if (f.size > 5 * 1024 * 1024) throw new Error('Dokumen nota maksimal 5 MB.');
                    setReceipt({ url: await readAsDataUrl(f), label: `${f.name} (${formatBytes(f.size)})` });
                  }
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Gagal proses nota', 'error');
                }
              }}
            />
          </label>
          {receipt && <span className="font-semibold text-emerald-700">✓ {receipt.label}</span>}
        </div>

        <div className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-slate-50 p-3">
          <span className="font-bold text-slate-700">3. Bukti Video Alat Kembali Sehat *</span>
          <label className="inline-flex min-h-[40px] w-fit cursor-pointer items-center gap-1.5 rounded-control border border-slate-300 bg-white px-3 font-bold text-slate-700">
            <Video className="h-4 w-4" /> {video ? 'Ganti Video' : 'Unggah / Rekam Video'}
            <input
              type="file"
              accept="video/*"
              capture="environment"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > MAX_VIDEO_BYTES) {
                  notify(`Video maksimal ${formatBytes(MAX_VIDEO_BYTES)} (file ${formatBytes(f.size)}).`, 'error');
                  return;
                }
                setVideo({ url: await readAsDataUrl(f), label: `${f.name} (${formatBytes(f.size)})` });
              }}
            />
          </label>
          {video && <video src={video.url} controls className="max-h-40 w-full rounded-lg bg-black" />}
        </div>

        <label className="flex flex-col gap-1 font-bold text-slate-700">
          4. Nama Tempat Perbaikan / Pembelian Part {proofOptional ? '(opsional untuk dummy)' : '*'}
          <input
            type="text"
            required={!proofOptional}
            list="repair-place-list"
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            placeholder="Misal: Bengkel Dinamo Jaya, Denpasar"
            className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
          />
          <datalist id="repair-place-list">
            {placeSuggestions.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>
        <div className="grid grid-cols-2 gap-3">
          {isPriceVisible() && (
            <label className="flex flex-col gap-1 font-bold text-slate-700">
              Biaya (Rp, opsional)
              <input
                type="number"
                min={0}
                value={cost}
                onChange={(e) => setCost(Number(e.target.value))}
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
              />
            </label>
          )}
          <label className="flex flex-col gap-1 font-bold text-slate-700">
            Catatan (opsional)
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={saving || !selected || (!proofOptional && (!receipt || !video || !place.trim()))}
          className="min-h-[46px] rounded-control bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          Simpan Perbaikan & Tandai Sehat
        </button>
      </form>
    </div>
  );
}
