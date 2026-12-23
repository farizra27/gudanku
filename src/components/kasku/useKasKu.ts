'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { liveQuery } from 'dexie';
import { akunPerangkat, type AkunPerangkat, type AksesKasKu } from '@/lib/kasku/admin';
import { bacaSemua } from '@/lib/kasku/db';
import type { IsiBuku } from '@/lib/kasku/hitung';

/** Isi buku yang ikut berubah saat data berubah (juga dari tab lain). undefined = masih dibaca. */
export function useIsiBuku(): { isi: IsiBuku | undefined; gagal: boolean } {
  const [isi, setIsi] = useState<IsiBuku>();
  const [gagal, setGagal] = useState(false);
  useEffect(() => {
    const s = liveQuery(bacaSemua).subscribe({ next: setIsi, error: () => setGagal(true) });
    return () => s.unsubscribe();
  }, []);
  return { isi, gagal };
}

/**
 * Tumpukan layar yang mengikuti tombol Kembali HP: tombol itu mundur satu layar,
 * bukan menutup aplikasi dan membuang ketikan.
 */
export function useLayar<T>(awal: T) {
  const [tumpukan, setTumpukan] = useState<T[]>([awal]);
  const dasar = useRef(awal);
  useEffect(() => {
    // Setelah dimuat ulang, layar dalam sudah hilang: anggap posisi ini sebagai buku.
    window.history.replaceState({ ...window.history.state, kasku: 0 }, '');
    const mundur = (e: PopStateEvent) => {
      const n = Number(e.state?.kasku ?? 0);
      setTumpukan((t) => (n < t.length ? t.slice(0, n + 1) : [dasar.current]));
      window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', mundur);
    return () => window.removeEventListener('popstate', mundur);
  }, []);
  const dalam = tumpukan.length - 1;
  const buka = useCallback(
    (l: T) => {
      window.history.pushState({ ...window.history.state, kasku: dalam + 1 }, '');
      setTumpukan((t) => [...t, l]);
      window.scrollTo(0, 0);
    },
    [dalam]
  );
  const kembali = useCallback(() => window.history.back(), []);
  const keAwal = useCallback(() => {
    if (dalam > 0) window.history.go(-dalam);
  }, [dalam]);
  return { layar: tumpukan[dalam], buka, kembali, keAwal };
}

export function useServiceWorker(): void {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/kasku-sw.js', { scope: '/kasku' }).catch(() => undefined);
    }
  }, []);
}

export const KonteksAkses = createContext<AksesKasKu | null>(null);
export const KonteksAkun = createContext<AkunPerangkat | null>(null);

/** null = masih diperiksa. Dibaca sekali oleh PenjagaAkses, lalu dibagikan lewat konteks. */
export function usePeriksaAkun(): AkunPerangkat | null {
  const [akun, setAkun] = useState<AkunPerangkat | null>(null);
  useEffect(() => {
    void akunPerangkat().then(setAkun);
  }, []);
  return akun;
}

/** true bila perangkat ini login sebagai OWNER atau ADMIN GudanKu; untuk Staff KasKu selalu false. */
export function useAdmin(): boolean {
  return useContext(KonteksAkses) === 'penuh';
}
