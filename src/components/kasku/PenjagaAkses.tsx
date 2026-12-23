'use client';

import React, { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { KASKU_HOME } from '@/lib/roles';
import { perbaruiAcuan } from '@/lib/kasku/acuan';
import { mulaiSinkron } from '@/lib/kasku/sinkron';
import { KonteksAkses, KonteksAkun, usePeriksaAkun } from './useKasKu';
import { Kerangka } from './Kerangka';
import s from './kasku.module.css';

/** Dipasang di layout, jadi berlaku untuk semua halaman di bawah /kasku. */
export function PenjagaAkses({ children }: { children: React.ReactNode }) {
  const akun = usePeriksaAkun();
  const akses = akun?.akses ?? null;
  const pathname = usePathname();
  // Staff KasKu hanya memakai buku; halaman pendamping (nilai kontrak, margin) khusus OWNER & ADMIN
  const staffSalahAlamat = akses === 'staff' && pathname !== KASKU_HOME;
  useEffect(() => {
    if (staffSalahAlamat) window.location.replace(KASKU_HOME);
  }, [staffSalahAlamat]);
  const boleh = akses === 'penuh' || akses === 'staff' || akses === 'lokal';
  useEffect(() => {
    if (!boleh) return;
    // Nama proyek & material diperbarui saat dibuka, saat kembali ke aplikasi, dan saat internet tersambung lagi
    const segarkan = () => {
      if (document.visibilityState === 'visible') void perbaruiAcuan();
    };
    segarkan();
    const hentikanSinkron = mulaiSinkron();
    window.addEventListener('online', segarkan);
    document.addEventListener('visibilitychange', segarkan);
    return () => {
      hentikanSinkron();
      window.removeEventListener('online', segarkan);
      document.removeEventListener('visibilitychange', segarkan);
    };
  }, [boleh]);
  if (akses === null || staffSalahAlamat) return <main className={s.hp} aria-busy="true" />;
  if (akses === 'ditolak') {
    return (
      <main className={s.hp}>
        <div className={s.isi}>
          <h1 className={s.judul}>Buku kas ini hanya untuk Owner, Admin, dan Staff KasKu</h1>
          <p>Akun GudanKu yang sedang dipakai di perangkat ini tidak punya akses.</p>
          <a className={`${s.tombol} ${s.utama}`} href="/">Kembali ke GudanKu</a>
        </div>
      </main>
    );
  }
  if (akses === 'login') {
    return (
      <main className={s.hp}>
        <div className={s.isi}>
          <h1 className={s.judul}>Masuk dulu untuk membuka buku kas</h1>
          <p>Cukup sekali di HP ini. Setelah itu buku langsung terbuka, juga tanpa internet.</p>
          <a className={`${s.tombol} ${s.utama}`} href="/">Masuk</a>
        </div>
      </main>
    );
  }
  return (
    <KonteksAkun.Provider value={akun}>
      <KonteksAkses.Provider value={akses}>
        <Kerangka>{children}</Kerangka>
      </KonteksAkses.Provider>
    </KonteksAkun.Provider>
  );
}
