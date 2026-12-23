'use client';

import React, { useEffect } from 'react';
import { AppDataProvider, useAppData } from '@/context/AppDataContext';
import { ContrastProvider } from '@/context/ContrastContext';
import { FontScaleProvider } from '@/context/FontScaleContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { UiScaleProvider } from '@/context/UiScaleContext';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { SecurityQuestionGate } from '@/components/SecurityQuestionGate';
import { SettingsPage } from '@/components/SettingsPage';
import { KASKU_HOME } from '@/lib/roles';
import { ULTRAWIDE_QUERY } from '@/lib/uiScale';
import { useAdmin, useServiceWorker } from './useKasKu';
import { Kop } from './Kerangka';
import s from './kasku.module.css';

/**
 * Settings GudanKu & RaB.Ku di dalam KasKu: komponen dan datanya sama persis, hanya kerangkanya KasKu.
 * Satu-satunya halaman KasKu yang memasang provider data GudanKu (login, sinkron), jadi hanya untuk
 * OWNER & ADMIN, dan semua tautan keluar membuka halaman penuh supaya provider itu berhenti.
 */
export function SettingsKasKu() {
  useServiceWorker();
  const admin = useAdmin();
  useEffect(() => {
    if (!admin) window.location.replace(KASKU_HOME);
  }, [admin]);
  // Letak pop-up mengikuti sidebar atau bar atas, seperti di AppShell
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia(ULTRAWIDE_QUERY);
    const pasang = () => root.setAttribute('data-gk-shell', mq.matches ? 'top' : '1');
    pasang();
    mq.addEventListener('change', pasang);
    return () => {
      mq.removeEventListener('change', pasang);
      root.removeAttribute('data-gk-shell');
    };
  }, []);
  if (!admin) return <main className={s.hp} aria-busy="true" />;
  return (
    <div className={s.settings} onClickCapture={bukaPenuh}>
      <Kop />
      <AppDataProvider>
        <FontScaleProvider>
          <ThemeProvider>
            <ContrastProvider>
              <UiScaleProvider>
                <Isi />
              </UiScaleProvider>
            </ContrastProvider>
          </ThemeProvider>
        </FontScaleProvider>
      </AppDataProvider>
    </div>
  );
}

function bukaPenuh(e: React.MouseEvent) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element).closest('a');
  if (!a || a.target === '_blank' || a.hasAttribute('download') || a.origin !== window.location.origin || a.pathname === window.location.pathname) return;
  e.preventDefault();
  window.location.assign(a.href);
}

function Isi() {
  const { snapshot, activeUser, authStatus } = useAppData();
  const siap = snapshot && activeUser && (authStatus === 'ready' || authStatus === 'local');
  return (
    <main className="mx-auto w-full max-w-6xl px-3 py-3 md:px-6 md:py-4">
      <Breadcrumbs snapshot={snapshot} />
      {siap ? (
        <>
          <SettingsPage />
          <SecurityQuestionGate />
        </>
      ) : authStatus === 'signed_out' || authStatus === 'needs_init' ? (
        <div className="flex flex-col items-start gap-3 rounded-card border border-slate-200 bg-white p-5 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">{authStatus === 'signed_out' ? 'Masuk lagi untuk membuka Settings' : 'Siapkan perangkat ini dulu'}</h1>
          <p className="text-sm text-slate-600">
            {authStatus === 'signed_out'
              ? 'Sesi login di perangkat ini sudah berakhir. Catatan buku kas tetap tersimpan.'
              : 'Data GudanKu belum pernah diambil di perangkat ini. Buka GudanKu sekali, lalu kembali ke sini.'}
          </p>
          <a href="/" className="inline-flex min-h-[44px] items-center rounded-control bg-primary px-4 text-sm font-bold text-primary-fg hover:bg-primary-hover">
            {authStatus === 'signed_out' ? 'Masuk' : 'Buka GudanKu'}
          </a>
        </div>
      ) : (
        <div className="rounded-card border border-slate-200 bg-white p-8 text-center text-sm font-medium text-slate-500">Membuka Settings...</div>
      )}
    </main>
  );
}
