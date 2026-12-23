'use client';

import React, { useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { BookOpen, Building2, ChartColumn, FileText, HandCoins, LayoutDashboard, ListFilter, LogOut, Menu, Minus, Moon, Plus, Settings, ShieldAlert, Sun, X } from 'lucide-react';
import { modeOnline } from '@/lib/kasku/admin';
import { KASKU_HOME, KASKU_SETTINGS, roleLabel } from '@/lib/roles';
import { applyTheme, storeThemeMode, titipkanTema } from '@/lib/themeMode';
import { KonteksAkun, useAdmin } from './useKasKu';
import { useSinkron } from './Sinkron';
import s from './kasku.module.css';

/*
 * Sidebar KasKu: susunan dan gaya sama dengan AppShell (GudanKu & RaB.Ku). Di HP tulisannya sedikit lebih besar.
 * Semua tautan memakai <a> biasa, bukan <Link>: halaman dibuka penuh supaya service worker KasKu bisa
 * menyajikannya tanpa internet, dan sinkron GudanKu tidak ikut berjalan di /kasku.
 * Pindah ke GudanKu atau RaB.Ku lewat Settings KasKu, jadi tidak ada tautannya di sini.
 */
interface ItemMenu {
  href: string;
  label: string;
  ikon: React.ComponentType<{ className?: string }>;
}
const MENU_KAS: ItemMenu[] = [
  { href: '/kasku', label: 'Buku Kas', ikon: BookOpen },
  { href: '/kasku?aksi=masuk', label: 'Catat Uang Masuk', ikon: Plus },
  { href: '/kasku?aksi=hitung', label: 'Hitung Uang di Laci', ikon: HandCoins },
];
const MENU_ADMIN: ItemMenu[] = [
  { href: '/kasku/ringkasan', label: 'Ringkasan', ikon: LayoutDashboard },
  { href: '/kasku/catatan', label: 'Semua Catatan', ikon: ListFilter },
  { href: '/kasku/proyek', label: 'Rincian Proyek', ikon: Building2 },
  { href: '/kasku/laporan', label: 'Laporan', ikon: FileText },
  { href: '/kasku/periksa', label: 'Perlu Diperiksa', ikon: ShieldAlert },
  { href: '/kasku/pendamping', label: 'Pendamping', ikon: ChartColumn },
];

/** Dikirim menu saat buku sudah terbuka, supaya halaman tidak dimuat ulang dan ketikan tidak hilang. */
export const PERISTIWA_AKSI = 'kasku-aksi';

/** true = buku yang sedang terbuka sudah menanganinya, jadi tautannya tidak perlu dibuka. */
function aksiDiBuku(href: string): boolean {
  const aksi = new URLSearchParams(href.split('?')[1]).get('aksi');
  return Boolean(aksi) && window.location.pathname === KASKU_HOME && !window.dispatchEvent(new CustomEvent(PERISTIWA_AKSI, { detail: aksi, cancelable: true }));
}

const gayaItem = (aktif: boolean) =>
  `flex min-h-[52px] w-full items-center gap-3 rounded-control px-3.5 py-2 text-left text-base font-medium transition-colors md:min-h-[44px] md:text-sm ${
    aktif ? 'bg-white/10 font-semibold text-primary' : 'text-white/80 hover:bg-white/5 hover:text-white'
  }`;

function Item({ item, tutup }: { item: ItemMenu; tutup?: () => void }) {
  const aktif = usePathname() === item.href;
  const klik = (e: React.MouseEvent) => {
    tutup?.();
    if (aksiDiBuku(item.href)) e.preventDefault();
  };
  return (
    <a href={item.href} onClick={klik} aria-current={aktif ? 'page' : undefined} className={gayaItem(aktif)}>
      <item.ikon className="h-5 w-5 shrink-0 md:h-4.5 md:w-4.5" />
      <span className="flex-1">{item.label}</span>
    </a>
  );
}

function SakelarTema() {
  const admin = useAdmin();
  const akun = useContext(KonteksAkun);
  const [gelap, setGelap] = useState(false);
  // Dibaca dari halaman, bukan dari pilihan akun: skrip di <head> memasang tema terakhir di perangkat ini
  // dan tema juga bisa diganti dari Settings.
  useEffect(() => {
    const root = document.documentElement;
    const baca = () => setGelap(root.classList.contains('dark'));
    baca();
    const pengamat = new MutationObserver(baca);
    pengamat.observe(root, { attributeFilter: ['class'] });
    return () => pengamat.disconnect();
  }, []);
  const ganti = () => {
    const mode = gelap ? 'LIGHT' : 'DARK';
    storeThemeMode(mode, akun?.id);
    if (admin && akun?.id) titipkanTema(mode, akun.id);
    applyTheme(mode);
    setGelap(!gelap);
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={gelap}
      aria-label={gelap ? 'Mode Malam aktif. Ketuk untuk Mode Siang' : 'Mode Siang aktif. Ketuk untuk Mode Malam'}
      onClick={ganti}
      className="relative inline-flex h-8 w-[3.75rem] shrink-0 items-center rounded-full border border-white/15 bg-white/10 p-0.5 transition-colors"
    >
      <Sun aria-hidden="true" className="absolute left-1.5 h-3.5 w-3.5 text-white/60" />
      <Moon aria-hidden="true" className="absolute right-1.5 h-3.5 w-3.5 text-white/60" />
      <span className={`relative z-10 grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-fg shadow-sm transition-transform duration-300 ${gelap ? 'translate-x-[1.75rem]' : 'translate-x-0'}`}>
        {gelap ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
}

function IsiSidebar({ tutup, keluar }: { tutup?: () => void; keluar: () => void }) {
  const admin = useAdmin();
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="mb-3 flex items-center gap-3 border-b border-white/10 pb-3.5">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-primary text-sm font-bold text-primary-fg">KK</div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-bold text-white">KasKu</div>
          <div className="truncate text-xs text-white/60">Buku Kas</div>
        </div>
        <SakelarTema />
      </div>
      <a
        href="/kasku?aksi=keluar"
        onClick={(e) => {
          tutup?.();
          if (aksiDiBuku('/kasku?aksi=keluar')) e.preventDefault();
        }}
        className="mb-3 flex min-h-touch-lg items-center justify-center gap-2 rounded-control bg-primary px-3 py-2.5 text-center text-base font-bold text-primary-fg shadow-sm transition hover:bg-primary-hover md:text-sm"
      >
        <Minus className="h-4 w-4 shrink-0" />
        <span>Catat Uang Keluar</span>
      </a>
      <nav aria-label="Menu KasKu" className="flex flex-col gap-1">
        {MENU_KAS.map((m) => <Item key={m.href} item={m} tutup={tutup} />)}
        {admin && (
          <>
            <hr className={`my-1.5 border-white/10 ${s.pemisah}`} />
            {MENU_ADMIN.map((m) => <Item key={m.href} item={m} tutup={tutup} />)}
          </>
        )}
      </nav>
      {(admin || modeOnline) && (
        <div className="mt-auto border-t border-white/10 pt-2.5">
          {admin && <Item item={{ href: KASKU_SETTINGS, label: 'Settings', ikon: Settings }} tutup={tutup} />}
          {modeOnline && (
            <button type="button" className={gayaItem(false)} onClick={() => { tutup?.(); keluar(); }}>
              <LogOut className="h-5 w-5 shrink-0 md:h-4.5 md:w-4.5" />
              <span>Keluar</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const KonteksMenu = React.createContext<() => void>(() => undefined);

/** Top bar: tombol menu (HP) serta nama dan role akun, seperti GudanKu. */
export function Kop({ luas = false }: { luas?: boolean }) {
  const akun = useContext(KonteksAkun);
  const bukaMenu = useContext(KonteksMenu);
  return (
    <header className={`sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur ${s.tanpaCetak}`}>
      <div className={`mx-auto flex items-center ${luas ? 'max-w-[1680px]' : `max-w-6xl ${s.kopIsi}`} gap-3 px-4 py-2.5 md:min-h-[60px] md:px-6`}>
        <button
          type="button"
          aria-label="Buka menu navigasi"
          onClick={bukaMenu}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-control border border-slate-200 bg-white text-brand md:hidden"
        >
          <Menu className="h-6 w-6" />
        </button>
        <div className="min-w-0 md:hidden">
          <div className="text-base font-bold leading-tight text-brand">KasKu</div>
          {akun?.nama && <div className="truncate text-sm leading-tight text-slate-500">{akun.nama} ({roleLabel(akun.role)})</div>}
        </div>
        {akun?.role && (
          <div className="hidden md:block">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Role Aktif:</span>
            <span className="ml-1.5 inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">{roleLabel(akun.role)}</span>
          </div>
        )}
      </div>
    </header>
  );
}

function TanyaKeluar({ batal }: { batal: () => void }) {
  const { tertunda } = useSinkron();
  useEscape(batal);
  return (
    <div className={`fixed inset-0 z-50 grid place-items-center bg-brand/60 p-4 ${s.tanpaCetak}`} onClick={batal}>
      <div role="dialog" aria-modal="true" aria-label="Keluar dari akun?" className="flex w-full max-w-sm flex-col gap-3 rounded-card bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className={s.judul}>Keluar dari akun?</h2>
        <p>Untuk membuka buku kas lagi perlu email dan password.</p>
        {tertunda > 0 && <p><strong>{tertunda} catatan belum terkirim.</strong> Catatan itu tetap tersimpan di perangkat ini.</p>}
        <button type="button" autoFocus className={`${s.tombol} ${s.utama}`} onClick={batal}>Tidak jadi</button>
        <a className={s.tombol} href="/?keluar=1">Ya, keluar</a>
      </div>
    </div>
  );
}

function useEscape(tutup: () => void) {
  useEffect(() => {
    const tekan = (e: KeyboardEvent) => {
      if (e.key === 'Escape') tutup();
    };
    window.addEventListener('keydown', tekan);
    return () => window.removeEventListener('keydown', tekan);
  }, [tutup]);
}

function PanelGeser({ tutup, keluar }: { tutup: () => void; keluar: () => void }) {
  useEscape(tutup);
  return (
    <div className={`fixed inset-0 z-50 flex bg-brand/60 md:hidden ${s.tanpaCetak}`} onClick={tutup}>
      <aside className="flex h-full w-72 max-w-[84vw] flex-col bg-brand p-4 shadow-2xl" onClick={(e) => e.stopPropagation()} aria-label="Menu Navigasi Mobile">
        <div className="mb-2 flex justify-end">
          <button type="button" autoFocus aria-label="Tutup menu" onClick={tutup} className="grid h-12 w-12 place-items-center rounded-control text-white/80 hover:bg-white/10">
            <X className="h-6 w-6" />
          </button>
        </div>
        <IsiSidebar tutup={tutup} keluar={keluar} />
      </aside>
    </div>
  );
}

export function Kerangka({ children }: { children: React.ReactNode }) {
  const [panel, setPanel] = useState(false);
  const [tanya, setTanya] = useState(false);
  const bukaPanel = React.useCallback(() => setPanel(true), []);
  const tutupPanel = React.useCallback(() => setPanel(false), []);
  const bukaTanya = React.useCallback(() => setTanya(true), []);
  const tutupTanya = React.useCallback(() => setTanya(false), []);
  // Halaman yang dipulihkan browser lewat tombol Kembali tidak boleh muncul dengan panel masih terbuka
  useEffect(() => {
    window.addEventListener('pagehide', tutupPanel);
    return () => window.removeEventListener('pagehide', tutupPanel);
  }, [tutupPanel]);
  return (
    <KonteksMenu.Provider value={bukaPanel}>
      <aside aria-label="Sidebar KasKu" className={`hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-64 md:flex-col md:border-r md:border-white/5 md:bg-brand md:p-4 ${s.samping} ${s.tanpaCetak}`}>
        <IsiSidebar keluar={bukaTanya} />
      </aside>
      {panel && <PanelGeser tutup={tutupPanel} keluar={bukaTanya} />}
      {tanya && <TanyaKeluar batal={tutupTanya} />}
      <div className={`md:pl-64 ${s.isiHalaman}`}>{children}</div>
    </KonteksMenu.Provider>
  );
}
