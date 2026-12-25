'use client';

import { useEffect, useState } from 'react';
import { bacaBelumDibayar, hitungBoronganMenunggu } from '@/lib/upahku/data';

const PERISTIWA = 'upahku-lencana';
/** Panggil sesudah membayar atau mengubah status borongan, supaya angka di menu ikut berubah. */
export const segarkanLencana = () => window.dispatchEvent(new Event(PERISTIWA));

const KOSONG: Record<string, number> = {};

/**
 * Angka merah di menu UpahKu, menurut alamatnya. Bayar Upah = tukang yang belum dibayar di periode yang sudah selesai;
 * Borongan = pekerjaan selesai yang belum dibayar. Bila gagal dibaca, angkanya cukup tidak tampil.
 */
export function useLencanaUpahku(aktif: boolean): Record<string, number> {
  const [angka, setAngka] = useState(KOSONG);
  useEffect(() => {
    if (!aktif) return setAngka(KOSONG);
    let masih = true;
    const muat = async () => {
      const [bayar, borongan] = await Promise.all([bacaBelumDibayar().catch(() => []), hitungBoronganMenunggu().catch(() => 0)]);
      if (masih) setAngka({ '/upahku/bayar': bayar.reduce((n, p) => n + p.jumlah, 0), '/upahku/borongan': borongan });
    };
    const tampak = () => {
      if (document.visibilityState === 'visible') void muat();
    };
    void muat();
    window.addEventListener(PERISTIWA, muat);
    document.addEventListener('visibilitychange', tampak);
    return () => {
      masih = false;
      window.removeEventListener(PERISTIWA, muat);
      document.removeEventListener('visibilitychange', tampak);
    };
  }, [aktif]);
  return angka;
}
