'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { BookOpen, ChartColumn, Warehouse } from 'lucide-react';
import { useAdmin } from './useKasKu';
import s from './kasku.module.css';

// <a> biasa, bukan <Link>: tiap halaman dibuka penuh supaya service worker KasKu bisa menyajikannya tanpa internet
const MENU = [
  { href: '/kasku', label: 'Buku Kas', singkat: 'Buku', ikon: BookOpen },
  { href: '/kasku/pendamping', label: 'Pendamping', singkat: 'Pendamping', ikon: ChartColumn },
];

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

/** Kop halaman di HP. OWNER & ADMIN mendapat tab ke kedua halaman; Staff KasKu hanya melihat mereknya. */
export function Kop() {
  const admin = useAdmin();
  const pathname = usePathname();
  return (
    <header className={s.kop}>
      <Merek />
      {admin && (
        <nav className={s.tab} aria-label="Halaman KasKu">
          {MENU.map((m) => (
            <a key={m.href} href={m.href} aria-current={pathname === m.href ? 'page' : undefined}>{m.singkat}</a>
          ))}
        </nav>
      )}
    </header>
  );
}

/** Menu samping di laptop seperti GudanKu, hanya untuk OWNER & ADMIN. */
export function Kerangka({ children }: { children: React.ReactNode }) {
  const admin = useAdmin();
  const pathname = usePathname();
  if (!admin) return <>{children}</>;
  return (
    <div className={s.bermenu}>
      <nav className={s.samping} aria-label="Menu KasKu">
        <Merek />
        {MENU.map((m) => (
          <a key={m.href} href={m.href} aria-current={pathname === m.href ? 'page' : undefined}>
            <m.ikon aria-hidden="true" />
            {m.label}
          </a>
        ))}
        <a href="/">
          <Warehouse aria-hidden="true" />
          Ke GudanKu
        </a>
      </nav>
      {children}
    </div>
  );
}
