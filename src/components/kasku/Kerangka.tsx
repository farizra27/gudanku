'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { BookOpen, ChartColumn, LogOut, Menu, Moon, Plus, Settings, Sun, X } from 'lucide-react';
import { modeOnline } from '@/lib/kasku/admin';
import { KASKU_HOME } from '@/lib/roles';
import { applyTheme, hapusTemaTitipan, readStoredThemeMode, resolveTheme, storeThemeMode, titipkanTema } from '@/lib/themeMode';
import { KonteksAkses, useAdmin } from './useKasKu';
import s from './kasku.module.css';

// <a> biasa, bukan <Link>: tiap halaman dibuka penuh supaya service worker KasKu bisa menyajikannya tanpa internet
const MENU = [
  { href: KASKU_HOME, label: 'Buku Kas', ikon: BookOpen, admin: false },
  { href: '/kasku/pendamping', label: 'Pendamping', ikon: ChartColumn, admin: true },
];

/** Dikirim tombol "Catat Uang Keluar" saat buku sudah terbuka; dari halaman lain dipakai alamat ?catat=keluar. */
export const PERISTIWA_CATAT = 'kasku-catat-keluar';

const KonteksMenu = createContext<() => void>(() => undefined);

function Merek() {
  return (
    <div className={s.merek}>
      <span className={s.logo} aria-hidden="true">KK</span>
      <div>
        <strong className={s.namaApp}>KasKu</strong>
        <span className={s.ketApp}>Buku kas</span>
      </div>
    </div>
  );
}

/** Kop halaman di HP: tombol menu dan merek. Di laptop digantikan sidebar. */
export function Kop() {
  const bukaMenu = useContext(KonteksMenu);
  return (
    <header className={s.kop}>
      <button type="button" className={s.tombolMenu} aria-label="Buka menu" aria-haspopup="dialog" onClick={bukaMenu}>
        <Menu aria-hidden="true" />
      </button>
      <Merek />
    </header>
  );
}

/** Mode Siang/Malam di perangkat ini. KasKu tidak menulis data GudanKu, jadi pilihan OWNER & ADMIN dititipkan ke GudanKu. */
function useTema(admin: boolean) {
  const [malam, setMalam] = useState(false);
  useEffect(() => {
    const mode = readStoredThemeMode() ?? 'LIGHT';
    applyTheme(mode);
    setMalam(resolveTheme(mode) === 'DARK');
  }, []);
  const ganti = () => {
    const mode = malam ? 'LIGHT' : 'DARK';
    storeThemeMode(mode);
    if (admin) titipkanTema(mode);
    applyTheme(mode);
    setMalam(!malam);
  };
  return { malam, ganti };
}

/** Sidebar di laptop, bar atas di monitor ultrawide, dan panel geser di HP. Pindah aplikasi lewat Settings. */
export function Kerangka({ children }: { children: React.ReactNode }) {
  const admin = useAdmin();
  const staff = useContext(KonteksAkses) === 'staff';
  const pathname = usePathname();
  const { malam, ganti } = useTema(admin);
  // <dialog>: fokus terkunci di dalamnya, dan tombol Esc / Kembali HP menutupnya
  const laci = useRef<HTMLDialogElement>(null);
  const keluar = useRef<HTMLDialogElement>(null);

  const isi = (
    <>
      <div className={s.kepalaMenu}>
        <Merek />
        <button
          type="button"
          role="switch"
          aria-checked={malam}
          aria-label="Mode Malam"
          title={malam ? 'Mode Malam' : 'Mode Siang'}
          className={s.sakelar}
          onClick={ganti}
        >
          <Sun aria-hidden="true" />
          <Moon aria-hidden="true" />
          <span className={s.kenop}>{malam ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}</span>
        </button>
      </div>
      <a
        href={`${KASKU_HOME}?catat=keluar`}
        className={s.aksiMenu}
        onClick={(e) => {
          laci.current?.close();
          // Buku sudah terbuka: tidak perlu memuat ulang halaman
          if (pathname === KASKU_HOME && !window.dispatchEvent(new Event(PERISTIWA_CATAT, { cancelable: true }))) e.preventDefault();
        }}
      >
        <Plus aria-hidden="true" />
        Catat Uang Keluar
      </a>
      {MENU.filter((m) => admin || !m.admin).map((m) => (
        <a key={m.href} href={m.href} className={s.butir} aria-current={pathname === m.href ? 'page' : undefined}>
          <m.ikon aria-hidden="true" />
          {m.label}
        </a>
      ))}
      <div className={s.bawahMenu}>
        {admin && (
          <a href="/settings" className={s.butir}>
            <Settings aria-hidden="true" />
            Settings
          </a>
        )}
        {(staff || (admin && modeOnline)) && (
          <button
            type="button"
            className={s.butir}
            onClick={() => {
              laci.current?.close();
              keluar.current?.showModal();
            }}
          >
            <LogOut aria-hidden="true" />
            Keluar
          </button>
        )}
      </div>
    </>
  );

  return (
    <KonteksMenu.Provider value={() => laci.current?.showModal()}>
      <div className={s.bermenu}>
        <nav className={s.samping} aria-label="Menu KasKu">
          <div className={s.isiMenu}>{isi}</div>
        </nav>
        <dialog ref={laci} className={s.laci} aria-label="Menu KasKu" onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
          <nav className={s.isiMenu}>
            <button type="button" className={s.tutup} aria-label="Tutup menu" onClick={() => laci.current?.close()}>
              <X aria-hidden="true" />
            </button>
            {isi}
          </nav>
        </dialog>
        <dialog ref={keluar} className={s.dialog} aria-labelledby="kasku-keluar" onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
          <div className={s.isiDialog}>
            <h2 id="kasku-keluar" className={s.judul}>Keluar dari akun?</h2>
            <p>Catatan tetap ada di perangkat ini. Untuk membukanya lagi perlu email dan password.</p>
            <button type="button" className={`${s.tombol} ${s.utama}`} onClick={() => keluar.current?.close()}>Tidak jadi</button>
            <a className={s.tombol} href="/?keluar=1" onClick={hapusTemaTitipan}>Ya, keluar</a>
          </div>
        </dialog>
        {children}
      </div>
    </KonteksMenu.Provider>
  );
}
