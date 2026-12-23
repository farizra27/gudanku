'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAppData } from '@/context/AppDataContext';
import { saveOwnThemeMode } from '@/lib/inventoryEngine';
import {
  ambilTemaTitipan,
  applyTheme,
  normalizeThemeMode,
  readStoredThemeMode,
  refreshSunTimes,
  resolveTheme,
  storeThemeMode,
  GEO_KEY,
  type ThemeMode,
} from '@/lib/themeMode';

interface ThemeContextValue {
  themeMode: ThemeMode;
  /** Tema yang sedang tampil (hasil Otomatis sudah dihitung). */
  resolved: 'LIGHT' | 'DARK';
  saveThemeMode: (mode: ThemeMode) => Promise<void>;
  /** Toggle cepat di Sidebar: Siang ⇄ Malam (keluar dari mode Otomatis). */
  toggleQuick: () => Promise<void>;
  /** Minta lokasi HP sekali untuk menghitung jam terbit/terbenam yang tepat. */
  locateMe: () => Promise<{ rise: number; set: number }>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Notulen 8.1: Theme Provider per user (mengikuti user aktif, seperti FontScaleProvider). */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { snapshot, activeUser, reload, onlineMode, authStatus, account } = useAppData();
  // Nilai awal sama dengan render server (hindari hydration mismatch); tema sebenarnya sudah
  // dipasang skrip inline di <head>, lalu state disamakan saat mount.
  const [themeMode, setThemeMode] = useState<ThemeMode>('LIGHT');
  const [resolved, setResolved] = useState<'LIGHT' | 'DARK'>('LIGHT');

  const userId = activeUser?.user_id ?? null;
  const userMode = activeUser?.theme_mode;

  const apply = useCallback((mode: ThemeMode) => {
    applyTheme(mode);
    setResolved(resolveTheme(mode));
  }, []);

  useEffect(() => {
    refreshSunTimes();
    const stored = readStoredThemeMode() ?? 'LIGHT';
    setThemeMode(stored);
    apply(stored);
  }, [apply]);

  useEffect(() => {
    if (!userId) return;
    const next = userMode ? normalizeThemeMode(userMode) : readStoredThemeMode(userId) ?? readStoredThemeMode() ?? 'LIGHT';
    setThemeMode(next);
    apply(next);
    storeThemeMode(next, userId);
  }, [userId, userMode, apply]);

  // Mode Otomatis: cek tiap menit & saat aplikasi dibuka lagi dari background
  useEffect(() => {
    if (themeMode !== 'AUTO_SUNRISE_SUNSET') return;
    const tick = () => {
      refreshSunTimes();
      apply('AUTO_SUNRISE_SUNSET');
    };
    const id = window.setInterval(tick, 60_000);
    const onVis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [themeMode, apply]);

  const saveThemeMode = useCallback(
    async (mode: ThemeMode) => {
      setThemeMode(mode);
      apply(mode);
      storeThemeMode(mode, userId);
      if (snapshot) {
        await saveOwnThemeMode(snapshot, mode);
        await reload();
      }
    },
    [snapshot, userId, reload, apply]
  );

  // Tema yang diganti OWNER/ADMIN di KasKu disimpan ke akun di sini (KasKu tidak menulis data GudanKu)
  const akunSiap = Boolean(userId) && (!onlineMode || (authStatus === 'ready' && account?.app_user_id === userId));
  useEffect(() => {
    if (!akunSiap) return;
    const titipan = ambilTemaTitipan();
    if (titipan) void saveThemeMode(titipan);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [akunSiap]);

  const toggleQuick = useCallback(
    () => saveThemeMode(resolveTheme(themeMode) === 'DARK' ? 'LIGHT' : 'DARK'),
    [themeMode, saveThemeMode]
  );

  const locateMe = useCallback(
    () =>
      new Promise<{ rise: number; set: number }>((resolve, reject) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          reject(new Error('Lokasi tidak tersedia di perangkat ini.'));
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const geo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            try {
              localStorage.setItem(GEO_KEY, JSON.stringify(geo));
            } catch {
              /* abaikan */
            }
            const t = refreshSunTimes(geo);
            apply(themeMode);
            resolve(t);
          },
          () => reject(new Error('Izin lokasi ditolak. Jam 06:00 / 18:00 tetap dipakai.')),
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 86_400_000 }
        );
      }),
    [apply, themeMode]
  );

  return (
    <ThemeContext.Provider value={{ themeMode, resolved, saveThemeMode, toggleQuick, locateMe }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
