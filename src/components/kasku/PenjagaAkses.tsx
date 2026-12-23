'use client';

import React from 'react';
import { KonteksAkses, usePeriksaAkses } from './useKasKu';
import s from './kasku.module.css';

/** Dipasang di layout, jadi berlaku untuk semua halaman di bawah /kasku. */
export function PenjagaAkses({ children }: { children: React.ReactNode }) {
  const akses = usePeriksaAkses();
  if (akses === null) return <main className={s.hp} aria-busy="true" />;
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
  return <KonteksAkses.Provider value={akses}>{children}</KonteksAkses.Provider>;
}
