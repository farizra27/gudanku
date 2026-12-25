'use client';

import React from 'react';
import { Database, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui';
import type { GalatUpahku } from '@/lib/upahku/data';

/** Pengganti isi layar selama data belum ada: memuat, gagal, atau database belum dipasang. */
export function PesanMuat({ galat, ulang, berkas = 'migration_upahku1.sql' }: { galat: GalatUpahku | null; ulang: () => void; berkas?: string }) {
  if (!galat) return <p className="rounded-card border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Memuat data UpahKu...</p>;
  const belumDipasang = galat.jenis === 'belum_dipasang';
  const Icon = belumDipasang ? Database : TriangleAlert;
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-card border border-slate-200 bg-white p-6 text-center shadow-sm">
      <Icon className="h-8 w-8 text-slate-500" aria-hidden="true" />
      <p className="text-sm font-semibold text-slate-900">{galat.message}</p>
      {belumDipasang && (
        <p className="max-w-md text-sm text-slate-600">
          Jalankan <code>supabase/{berkas}</code> di Supabase, lalu coba lagi.
        </p>
      )}
      <Button onClick={ulang}>Coba lagi</Button>
    </div>
  );
}
