'use client';

import { useMemo } from 'react';
import { useAppData } from '@/context/AppDataContext';

export interface ProyekUpah {
  id: string;
  nama: string;
  selesai: boolean;
}

/** Semua proyek, dari aplikasi mana pun dibuatnya. Membuat dan mengubahnya ada di layar Proyek. */
export function useProyek() {
  const { snapshot } = useAppData();
  return useMemo(() => {
    const daftar: ProyekUpah[] = (snapshot?.projects ?? [])
      .map((p) => ({ id: p.project_id, nama: p.project_name, selesai: p.status === 'SELESAI' }))
      .sort((a, b) => Number(a.selesai) - Number(b.selesai) || a.nama.localeCompare(b.nama, 'id'));
    const nama = new Map(daftar.map((p) => [p.id, p.nama]));
    return { proyek: daftar, namaProyek: (id: string | null) => (id === null ? 'Tanpa proyek' : nama.get(id) ?? 'Proyek yang sudah dihapus') };
  }, [snapshot?.projects]);
}
