'use client';

import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { setUserPricePermission } from '@/lib/inventoryEngine';
import type { AppDatabaseSnapshot, UserRecord } from '@/types/database';

/**
 * Notulen 6 — switch "Izin Lihat & Input Harga" (can_view_prices) per akun ADMIN_GUDANG.
 * Default ON. Hanya OWNER yang melihat & mengubah switch ini (Settings › Daftar Pengguna).
 */
export function PricePermissionToggle({
  snapshot,
  user,
  notify,
  onDone,
}: {
  snapshot: AppDatabaseSnapshot;
  user: UserRecord;
  notify: (message: string, kind?: 'success' | 'error' | 'info') => void;
  onDone: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  if (user.role !== 'ADMIN_GUDANG') return null;
  const allowed = user.can_view_prices !== false;
  return (
    <span className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 text-[0.6875rem] font-bold text-slate-700">
      {allowed ? <Eye className="h-3.5 w-3.5 text-emerald-600" /> : <EyeOff className="h-3.5 w-3.5 text-slate-400" />}
      Izin Lihat & Input Harga
      <button
        type="button"
        role="switch"
        aria-checked={allowed}
        aria-label={`Izin Lihat & Input Harga untuk ${user.full_name}`}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await setUserPricePermission(snapshot, user.user_id, !allowed);
            notify(
              allowed
                ? `Harga disembunyikan untuk ${user.full_name}. Input jumlah barang tetap bisa dipakai.`
                : `${user.full_name} kembali bisa melihat & menginput harga.`,
              'success'
            );
            await onDone();
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Gagal mengubah izin harga', 'error');
          } finally {
            setBusy(false);
          }
        }}
        className={`relative h-5 w-9 rounded-full transition ${allowed ? 'bg-emerald-500' : 'bg-slate-300'} disabled:opacity-50`}
      >
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${allowed ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
      <span className={allowed ? 'text-emerald-700' : 'text-slate-500'}>{allowed ? 'Diizinkan' : 'Disembunyikan'}</span>
    </span>
  );
}
