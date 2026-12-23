'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { AppDataProvider } from '@/context/AppDataContext';
import { AppShell } from '@/components/AppShell';
import { FontScaleProvider } from '@/context/FontScaleContext';
import { UiScaleProvider } from '@/context/UiScaleContext';
import { ContrastProvider } from '@/context/ContrastContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { isKaskuPath } from '@/lib/roles';

/**
 * GudanKu & RaB.Ku memakai provider data (login, sinkron Supabase) dan AppShell.
 * KasKu (/kasku) berdiri sendiri: provider itu tidak dipasang, sehingga membuka KasKu
 * tidak pernah memicu login, sinkron, atau tulisan apa pun ke database GudanKu.
 * Kecuali /kasku/settings, yang memasangnya sendiri (SettingsKasKu).
 */
export function RootProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Halaman klien (/lihat/<token>) dibuka tanpa login: tidak memasang provider data, sinkron, maupun AppShell.
  if (isKaskuPath(pathname) || pathname?.startsWith('/lihat/')) return <>{children}</>;
  return (
    <AppDataProvider>
      <FontScaleProvider>
        <ThemeProvider>
          <ContrastProvider>
            <UiScaleProvider>
              <AppShell>{children}</AppShell>
            </UiScaleProvider>
          </ContrastProvider>
        </ThemeProvider>
      </FontScaleProvider>
    </AppDataProvider>
  );
}
