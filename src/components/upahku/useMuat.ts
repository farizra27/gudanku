'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { GalatUpahku } from '@/lib/upahku/data';

/** Muat data UpahKu saat layar dibuka dan saat jendela aktif lagi, karena tiga owner mengubah data yang sama. */
export function useMuat<T>(ambil: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [galat, setGalat] = useState<GalatUpahku | null>(null);
  const ambilRef = useRef(ambil);
  ambilRef.current = ambil;
  const ke = useRef(0);

  const muat = useCallback(async () => {
    const nomor = ++ke.current;
    try {
      const d = await ambilRef.current();
      if (nomor !== ke.current) return; // sudah ada permintaan yang lebih baru
      setData(d);
      setGalat(null);
    } catch (e) {
      if (nomor === ke.current) setGalat(e instanceof GalatUpahku ? e : new GalatUpahku((e as Error).message));
    }
  }, []);

  useEffect(() => {
    void muat();
    const lagi = () => {
      if (document.visibilityState === 'visible') void muat();
    };
    document.addEventListener('visibilitychange', lagi);
    return () => {
      ke.current += 1;
      document.removeEventListener('visibilitychange', lagi);
    };
  }, [muat]);

  return { data, galat, muat, setData };
}
