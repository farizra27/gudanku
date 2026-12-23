'use client';

import React from 'react';
import { useAkses } from './useKasKu';
import s from './kasku.module.css';

/** Dipasang di layout, jadi berlaku untuk semua halaman di bawah /kasku. */
export function PenjagaAkses({ children }: { children: React.ReactNode }) {
  const akses = useAkses();
  if (akses === null) return <main className={s.hp} aria-busy="true" />;
  if (akses === 'ditolak') {
    return (
      <main className={s.hp}>
        <div className={s.isi}>
          <h1 className={s.judul}>Buku kas ini hanya untuk Owner dan Admin</h1>
          <p>Akun GudanKu yang sedang dipakai di perangkat ini tidak punya akses.</p>
          <a className={`${s.tombol} ${s.utama}`} href="/">Kembali ke GudanKu</a>
        </div>
      </main>
    );
  }
  return <>{children}</>;
}
