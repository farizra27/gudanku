'use client';

import { useEffect } from 'react';
import { useAppData } from '@/context/AppDataContext';
import { adaAntrean, kirimAntrean, pakaiAkun } from '@/lib/upahku/antrean';

/** Mengirim absen "Belum terkirim" sendiri: saat aplikasi dibuka, sinyal kembali, dan tiap 30 detik selama masih ada. */
export function PengirimAbsen() {
  const { account } = useAppData();
  const id = account?.auth_user_id ?? null;
  useEffect(() => {
    pakaiAkun(id);
    if (!id) return;
    const kirim = () => {
      if (adaAntrean() && navigator.onLine) void kirimAntrean();
    };
    kirim();
    window.addEventListener('online', kirim);
    const jam = setInterval(kirim, 30_000);
    return () => {
      window.removeEventListener('online', kirim);
      clearInterval(jam);
    };
  }, [id]);
  return null;
}
