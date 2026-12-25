'use client';

import { useCallback, useEffect, useState } from 'react';
import { db } from '@/lib/dexieDb';
import { primaryVersion, projectVersions } from '@/lib/rab/rabVersions';
import { onRemoteChange } from '@/lib/syncEngine';
import { anggaranUpah, type AnggaranUpah } from '@/lib/upahku/biaya';

/** Anggaran upah tiap proyek dari RaB.Ku. Hanya membaca salinan di perangkat. null = belum selesai dibaca. */
export function useAnggaranUpah(): ((proyekId: string) => AnggaranUpah) | null {
  const [rab, setRab] = useState<Awaited<ReturnType<typeof baca>> | null>(null);
  useEffect(() => {
    let hidup = true;
    const muat = () => void baca().then((d) => hidup && setRab(d), (e) => console.warn('[UpahKu] RAB gagal dibaca:', e));
    muat();
    const lepas = onRemoteChange(muat);
    return () => {
      hidup = false;
      lepas();
    };
  }, []);
  const cari = useCallback(
    (proyekId: string): AnggaranUpah => {
      const { header, approved } = primaryVersion(projectVersions(rab?.headers ?? [], proyekId));
      return anggaranUpah(header && { rabId: header.id, disetujui: approved }, rab?.pekerjaan ?? [], rab?.rincian ?? []);
    },
    [rab]
  );
  return rab ? cari : null;
}

async function baca() {
  const [headers, pekerjaan, rincian] = await Promise.all([db.rab_headers.toArray(), db.rab_work_items.toArray(), db.rab_rap_breakdowns.toArray()]);
  return { headers, pekerjaan, rincian };
}
