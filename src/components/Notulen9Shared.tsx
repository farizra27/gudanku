'use client';

import { isOwnerLike } from '@/lib/roles';
import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, ShieldAlert } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { detailHref, superDeleteAssetUnit, superDeleteMaterial } from '@/lib/notulen9Engine';

/** Notulen 9: tombol panah kanan (ChevronRight) menuju /detail-barang/[id] pada setiap card unit / barang. */
export function DetailChevronLink({ id, label, className = '' }: { id: string; label?: string; className?: string }) {
  return (
    <Link
      href={detailHref(id)}
      aria-label={`Buka detail ${label || id}`}
      title="Detail Barang"
      onClick={(e) => e.stopPropagation()}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-control border border-slate-200 text-slate-600 hover:border-primary hover:bg-primary-soft hover:text-slate-900 ${className}`}
    >
      <ChevronRight className="h-4 w-4" />
    </Link>
  );
}

/** Gaya tombol Super Delete = tombol Dibuang/Hilang di Master Aset (outline berwarna, teks hitam). */
export const SUPER_DELETE_OUTLINE_CLASS =
  'inline-flex min-h-[38px] items-center gap-1 rounded-control border border-red-400 bg-white px-2.5 text-xs font-bold text-slate-900 hover:bg-red-50';

export interface SuperDeleteTarget {
  kind: 'UNIT' | 'MATERIAL';
  id: string;
  name: string;
  status?: string;
}

/**
 * Notulen 9: dialog konfirmasi Super Delete → Recycle Bin.
 * UNIT: hanya unit Hilang/Dibuang. MATERIAL: hanya Master Material berstok 0.
 * OWNER langsung; ADMIN_GUDANG wajib password OWNER. Riwayat mutasi tetap tersimpan.
 */
export function SuperDeleteDialog({ target, onClose, onDone }: { target: SuperDeleteTarget | null; onClose: () => void; onDone?: () => void }) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  if (!target || !snapshot || !activeUser) return null;
  const isOwner = isOwnerLike(activeUser.role);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => !busy && onClose()}>
      <form
        role="alertdialog"
        aria-modal="true"
        aria-label="Konfirmasi Super Delete"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            if (target.kind === 'UNIT') await superDeleteAssetUnit(snapshot, target.id, pw);
            else await superDeleteMaterial(snapshot, target.id, pw);
            notify(`${target.name} (${target.id}) dipindah ke Recycle Bin (Super Delete).`, 'success', {
              title: 'Masuk Recycle Bin',
              lines: ['Riwayat mutasi & data tetap tersimpan. Bisa dipulihkan OWNER di Settings › Arsip SKU & Material.'],
            });
            setPw('');
            onClose();
            onDone?.();
            await reload();
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Super Delete gagal', 'error');
          } finally {
            setBusy(false);
          }
        }}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 text-sm shadow-lg"
      >
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <ShieldAlert className="h-5 w-5 text-red-600" /> Super Delete {target.kind === 'UNIT' ? 'Unit Aset' : 'Master Material'}
        </h2>
        <p className="text-xs leading-relaxed text-slate-600">
          <strong>{target.name}</strong> ({target.id}){target.status ? ` berstatus ${target.status}` : ''} akan dipindah ke{' '}
          <strong>Recycle Bin</strong>: hilang dari daftar aktif, tetapi riwayat mutasi & datanya tetap tersimpan
          {target.kind === 'UNIT' ? ' selama SKU induknya aktif' : ''}.
        </p>
        {/* Update 2 Des 2026 21:11: unit Hilang — pastikan bukan salah pencet */}
        {target.status === 'Hilang' && (
          <p className="rounded-control border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            Unit ini berstatus Hilang. Yakin sudah tidak akan ditemukan lagi? Tekan Batal bila salah pencet.
          </p>
        )}
        {!isOwner && (
          <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
            Password OWNER (konfirmasi) *
            <input
              type="password"
              required
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
            />
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="min-h-[44px] rounded-control border border-slate-300 text-xs font-bold text-slate-700">
            Batal
          </button>
          <button type="submit" disabled={busy} className="min-h-[44px] rounded-control bg-red-600 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
            {busy ? 'Memproses...' : 'Ya, Super Delete'}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Nominal besar + satuan bertumpuk di bawahnya (Notulen 9: card Material di Barang di Gudang/Proyek). */
export function QtyNominalStack({ value, unit, className = '' }: { value: string | number; unit: string; className?: string }) {
  return (
    <span className={`flex shrink-0 flex-col items-end text-right leading-tight ${className}`}>
      <span className="text-base font-bold leading-snug text-slate-900">{value}</span>
      <span className="text-xs font-medium text-slate-500">{unit}</span>
    </span>
  );
}
