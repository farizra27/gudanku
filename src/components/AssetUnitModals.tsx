'use client';

import { isOwnerLike } from '@/lib/roles';
import { isFreshArrival } from '@/lib/arrivalBadge';
import React, { useEffect, useState } from 'react';
import { Camera, Check, Clock, MapPin, PlayCircle, Video, Wrench, X } from 'lucide-react';
import { ConfirmDialog, type ConfirmRequest } from '@/components/ConfirmDialog';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import type { MediaRef } from '@/lib/mediaRetention';
import { useAppData } from '@/context/AppDataContext';
import { UnitSetBadge } from '@/components/UnitSetTools';
import { compressEvidenceFile, formatBytes } from '@/lib/imageCompression';
import {
  isPriceVisible, formatRupiah, formatShortDate, isDummyUnit, repairAssetUnit, decideRepairApproval, getUnitConditionLabel,
} from '@/lib/inventoryEngine';
import type { AssetRecord, AssetRepairRecord, AssetUnit } from '@/types/database';
import { NumberInput } from '@/components/ui/number-input';
import { DetailChevronLink, SuperDeleteDialog, SUPER_DELETE_OUTLINE_CLASS, type SuperDeleteTarget } from '@/components/Notulen9Shared';
import { canSuperDeleteUnit } from '@/lib/notulen9Engine';
import { ShieldAlert, Truck } from 'lucide-react';
import { TransferUnitModal } from '@/components/UnitTransferBrand';
import { getUnitTransferBlock } from '@/lib/unitTransferBrand';

/** Kartu unit satuan — desain sama seperti di halaman Barang di Gudang. */
export function UnitCard({
  unit,
  sku,
  onTransfer,
  onSuperDelete,
}: {
  unit: AssetUnit;
  sku?: AssetRecord | null;
  // Update 2 Des 2026 20:58: tombol Transfer per unit (pop-up Detail SKU). Super Delete dipindah ke Settings.
  onTransfer?: (u: AssetUnit) => void;
  // Update 2 Des 2026 21:11: Super Delete per unit tetap ada, hanya untuk unit Hilang / Dibuang
  onSuperDelete?: (t: SuperDeleteTarget) => void;
}) {
  const { snapshot } = useAppData();
  const status =
    unit.condition_status === 'Rusak'
      ? getUnitConditionLabel(unit)
      : unit.condition_status === 'Dibuang' || unit.condition_status === 'Hilang'
      ? unit.condition_status
      : isFreshArrival(snapshot, unit)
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
                : status === 'Menunggu ACC Servis'
                ? 'bg-amber-50 text-amber-700'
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
        {/* Update 2 Des 2026 12:51: badge status Unit Set */}
        <UnitSetBadge unit={unit} className="mt-1 w-fit" />
        <div className="text-xs text-slate-500">
          {sku?.size || '-'} · Warna {unit.color}
          {unit.serial_number ? ` · S/N ${unit.serial_number}` : ''}
          {unit.brand ? ` · Merk ${unit.brand}` : ''}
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
      {/* lokasi (kiri) · Transfer (2 Des 2026 20:58) · panah kanan ke /detail-barang/[id] */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex min-w-0 items-center gap-1 rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-800">
          <MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{unit.current_location}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onSuperDelete && canSuperDeleteUnit(unit) && (
            <button
              type="button"
              onClick={() =>
                onSuperDelete({ kind: 'UNIT', id: unit.unit_id, name: sku?.asset_name || unit.asset_id, status: unit.condition_status })
              }
              className={SUPER_DELETE_OUTLINE_CLASS}
            >
              <ShieldAlert className="h-3.5 w-3.5 text-red-600" /> Super Delete
            </button>
          )}
          {onTransfer &&
            snapshot &&
            !unit.is_archived &&
            !['Dibuang', 'Hilang'].includes(unit.condition_status) &&
            (() => {
              const block = getUnitTransferBlock(snapshot, unit);
              return (
                <button
                  type="button"
                  disabled={Boolean(block)}
                  title={block || `Transfer ${unit.unit_id}`}
                  aria-label={block ? `Transfer ${unit.unit_id}: ${block}` : `Transfer ${unit.unit_id}`}
                  onClick={() => onTransfer(unit)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-control border border-slate-300 px-2.5 text-xs font-bold text-slate-700 disabled:opacity-40"
                >
                  <Truck className="h-3.5 w-3.5" /> Transfer
                </button>
              );
            })()}
          <DetailChevronLink id={unit.unit_id} label={sku?.asset_name} />
        </div>
      </div>
    </article>
  );
}

/** Pop-up Detail SKU: daftar kartu seluruh unit di bawah SKU (trace tanpa pindah halaman). */
export function SkuUnitsModal({ sku, onClose }: { sku: AssetRecord | null; onClose: () => void }) {
  const { snapshot } = useAppData();
  const [filter, setFilter] = useState<'Semua' | 'Sehat' | 'Rusak' | 'Dibuang/Hilang'>('Semua');
  const [lightbox, setLightbox] = useState<{ src: string; title: string; media?: MediaRef } | null>(null);
  const [transferUnit, setTransferUnit] = useState<AssetUnit | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SuperDeleteTarget | null>(null);
  const { activeUser } = useAppData();
  if (!sku || !snapshot) return null;
  const canEdit = ['OWNER', 'ADMIN', 'ADMIN_GUDANG'].includes(activeUser?.role || '');
  // Notulen 9: unit yang sudah di-Super Delete (Recycle Bin) tidak tampil di daftar aktif
  const units = snapshot.asset_units
    .filter((u) => u.asset_id === sku.asset_id && !u.is_archived)
    .filter((u) => {
      if (filter === 'Sehat') return u.condition_status === 'Sehat';
      if (filter === 'Rusak') return u.condition_status === 'Rusak';
      if (filter === 'Dibuang/Hilang') return u.condition_status === 'Dibuang' || u.condition_status === 'Hilang';
      return true;
    })
    .sort((a, b) => a.unit_id.localeCompare(b.unit_id));
  const repairs = (snapshot.asset_repairs || []).filter((r) => r.asset_id === sku.asset_id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detail unit ${sku.asset_name}`}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-4xl flex-col overflow-hidden rounded-card bg-slate-50 shadow-2xl"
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
            {sku.is_set && (
              <p className="mt-1 text-xs text-slate-600">
                <strong className="text-slate-800">Isi Kelengkapan Set:</strong> {sku.set_contents || '-'}
              </p>
            )}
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
                <UnitCard key={u.unit_id} unit={u} sku={sku} onTransfer={canEdit ? setTransferUnit : undefined} onSuperDelete={canEdit ? setDeleteTarget : undefined} />
              ))}
            </div>
          )}
          {repairs.length > 0 && (
            <div className="mt-4 flex flex-col gap-2">
              <h3 className="text-sm font-bold text-slate-900">Riwayat Perbaikan</h3>
              {repairs
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .map((r) => (
                  <RepairHistoryRow key={r.repair_id} repair={r} onOpenPhoto={(src, media, title) => setLightbox({ src, title, media })} />
                ))}
            </div>
          )}
        </div>
      </div>
      <PhotoLightbox src={lightbox?.src || null} title={lightbox?.title} media={lightbox?.media} onClose={() => setLightbox(null)} />
      <SuperDeleteDialog target={deleteTarget} onClose={() => setDeleteTarget(null)} />
      {transferUnit && <TransferUnitModal unit={transferUnit} onClose={() => setTransferUnit(null)} />}
    </div>
  );
}

/** Badge status ACC servis (data lama tanpa status = disetujui). */
export function RepairApprovalBadge({ status }: { status: AssetRepairRecord['approval_status'] }) {
  if (status === 'MENUNGGU_ACC_OWNER')
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
        <Clock className="h-3 w-3" /> Menunggu ACC Owner
      </span>
    );
  if (status === 'REJECTED')
    return <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">Ditolak</span>;
  return <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Disetujui</span>;
}

/** Notulen 8: tombol ACC / Tolak servis untuk OWNER (dipakai di detail unit & antrean Approval). */
export function RepairApprovalActions({ repair }: { repair: AssetRepairRecord }) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  if (!snapshot || !isOwnerLike(activeUser?.role) || repair.approval_status !== 'MENUNGGU_ACC_OWNER') return null;
  const decide = async (approve: boolean) => {
    try {
      await decideRepairApproval(snapshot, repair.repair_id, approve);
      notify(approve ? 'Update data berhasil' : `Perbaikan ${repair.unit_id} ditolak. Unit tetap Rusak.`, 'success');
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memproses ACC servis', 'error');
    }
  };
  return (
    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
      <button
        type="button"
        onClick={() =>
          setConfirmReq({
            title: 'Tolak perbaikan ini?',
            message: `Unit ${repair.unit_id} tetap berstatus Rusak dan bisa diajukan ulang.`,
            confirmLabel: 'Ya, Tolak',
            tone: 'danger',
            onConfirm: () => decide(false),
          })
        }
        className="min-h-[40px] rounded-control border border-red-300 bg-white px-3 text-sm font-medium text-red-700"
      >
        Tolak
      </button>
      <button
        type="button"
        onClick={() => void decide(true)}
        className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-control bg-primary px-3 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
      >
        <Check className="h-4 w-4" /> ACC Servis
      </button>
      <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
    </div>
  );
}

/** Satu baris riwayat perbaikan: foto nota bisa diketuk → layar penuh. */
export function RepairHistoryRow({
  repair: r,
  onOpenPhoto,
}: {
  repair: AssetRepairRecord;
  /** Notulen 8.1: media = rujukan media non-produk (nota / video servis) untuk Download + retensi 24 jam */
  onOpenPhoto: (src: string, media: MediaRef, title: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-control border bg-white p-3 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        {r.receipt_photo_url ? (
          <button
            type="button"
            onClick={() =>
              onOpenPhoto(
                r.receipt_photo_url,
                { category: 'NOTA_PEMBELIAN', table: 'asset_repairs', recordId: r.repair_id, column: 'receipt_photo_url' },
                `Nota ${r.unit_id}`
              )
            }
            aria-label={`Buka nota ${r.unit_id} layar penuh`}
            className="shrink-0 overflow-hidden rounded-lg border"
          >
            {r.receipt_photo_url.startsWith('data:image') ? (
              <img src={r.receipt_photo_url} alt="Nota part" className="h-14 w-14 object-cover" />
            ) : (
              <span className="grid h-14 w-14 place-items-center bg-slate-100 text-[0.6875rem] font-semibold text-slate-600">Dokumen</span>
            )}
          </button>
        ) : (
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg border bg-slate-50 text-[0.6875rem] text-slate-400">Tanpa nota</span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 font-bold">
            {r.unit_id} · {r.repair_place}
            {r.repair_cost ? ` · ${formatRupiah(r.repair_cost)}` : ''}
            <RepairApprovalBadge status={r.approval_status} />
          </div>
          <div className="text-slate-500">
            {formatShortDate(r.created_at)} · oleh {r.repaired_by}
            {r.notes ? ` · ${r.notes}` : ''}
          </div>
        </div>
        {r.proof_video_url && (
          // Notulen 8.1: video bukti servis dibuka di lightbox (Download + retensi 24 jam)
          <button
            type="button"
            onClick={() =>
              onOpenPhoto(
                r.proof_video_url,
                { category: 'VIDEO_SERVIS', table: 'asset_repairs', recordId: r.repair_id, column: 'proof_video_url' },
                `Video servis ${r.unit_id}`
              )
            }
            aria-label={`Putar video servis ${r.unit_id}`}
            className="relative h-20 shrink-0 overflow-hidden rounded-lg border bg-black"
          >
            <video src={r.proof_video_url} muted playsInline preload="metadata" className="pointer-events-none h-full" />
            <span className="absolute inset-0 grid place-items-center bg-black/30 text-white">
              <PlayCircle className="h-7 w-7" />
            </span>
          </button>
        )}
      </div>
      <RepairApprovalActions repair={r} />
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
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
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

  const isOwner = isOwnerLike(activeUser?.role);
  // Notulen 8: unit yang perbaikannya sudah diajukan (menunggu ACC) tidak bisa diajukan lagi
  const damaged = snapshot.asset_units.filter(
    (u) => u.asset_id === sku.asset_id && u.condition_status === 'Rusak' && !u.repair_pending_id
  );
  const pendingCount = snapshot.asset_units.filter((u) => u.asset_id === sku.asset_id && u.repair_pending_id).length;
  const submitRepair = async () => {
    setSaving(true);
    try {
      const rep = await repairAssetUnit(snapshot, selected, {
        receipt_photo_url: receipt?.url || '',
        proof_video_url: video?.url || '',
        repair_place: place,
        repair_cost: cost,
        notes,
      });
      notify(
        rep.approval_status === 'APPROVED'
          ? 'Update data berhasil'
          : `Perbaikan unit ${selected} diajukan. Menunggu ACC Owner sebelum unit kembali Sehat.`,
        'success'
      );
      onClose();
      await reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal simpan perbaikan', 'error');
    } finally {
      setSaving(false);
    }
  };
  const selected = damaged.some((u) => u.unit_id === unitId) ? unitId : damaged[0]?.unit_id || '';
  const selectedUnit = damaged.find((u) => u.unit_id === selected);
  // Notulen 5: unit dummy QA boleh diperbaiki tanpa nota/video/nama tempat
  const proofOptional = Boolean(selectedUnit && isDummyUnit(snapshot, selectedUnit));
  const placeSuggestions = Array.from(new Set((snapshot.asset_repairs || []).map((r) => r.repair_place)));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!proofOptional && (!receipt || !video || !place.trim())) {
            notify('Lengkapi 3 bukti perbaikan: nota part, video, dan nama tempat.', 'error');
            return;
          }
          if (isOwner) {
            // Notulen 8: OWNER — konfirmasi dulu, lalu langsung ter-ACC (Sehat)
            setConfirmReq({
              title: 'Apakah data sudah benar?',
              message: `Unit ${selected} akan langsung ter-ACC dan kembali berstatus Sehat.`,
              confirmLabel: 'Ya',
              tone: 'warning',
              onConfirm: submitRepair,
            });
            return;
          }
          await submitRepair();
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
              <NumberInput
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
          {isOwner ? 'Simpan Perbaikan & Tandai Sehat' : 'Simpan & Kirim ke ACC Owner'}
        </button>
        {!isOwner && (
          <p className="text-center text-[0.6875rem] text-slate-500">
            Unit tetap berstatus Rusak (Menunggu ACC Servis) sampai Owner menekan ACC.
          </p>
        )}
        {pendingCount > 0 && (
          <p className="rounded-control bg-amber-50 p-2 text-[0.6875rem] font-semibold text-amber-800">
            {pendingCount} unit lain dari SKU ini sedang menunggu ACC Servis.
          </p>
        )}
        <ConfirmDialog request={confirmReq} onClose={() => setConfirmReq(null)} />
      </form>
    </div>
  );
}
