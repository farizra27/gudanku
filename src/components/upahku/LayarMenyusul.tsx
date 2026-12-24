'use client';

import React from 'react';
import { bacaTukang } from '@/lib/upahku/data';
import { PesanMuat } from './Pesan';
import { useMuat } from './useMuat';

/** Isi sementara sampai layar tahap 1 selesai (PR berikutnya). Sudah memeriksa apakah database siap. */
export function LayarMenyusul({ judul }: { judul: string }) {
  const { data, galat, muat } = useMuat(bacaTukang);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{judul}</h1>
      {data ? (
        <p className="rounded-card border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">Database sudah siap. Layar ini sedang disiapkan.</p>
      ) : (
        <PesanMuat galat={galat} ulang={() => void muat()} />
      )}
    </div>
  );
}
