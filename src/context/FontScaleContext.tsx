'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAppData } from '@/context/AppDataContext';
import { saveOwnFontScale } from '@/lib/inventoryEngine';
import {
  applyFontScale,
  getDeviceClass,
  normalizeFontScale,
  readStoredFontScale,
  resolveDeviceFontScale,
  storeDeviceFontMap,
  storeFontScale,
  type DeviceClass,
  type FontScale,
  type FontScaleByDevice,
} from '@/lib/fontScale';

interface FontScaleContextValue {
  /** Ukuran yang sedang dipakai di perangkat ini (sesuai lebar layar). */
  fontScale: FontScale;
  /** Update 3 Des 2026 22:44: jenis perangkat saat ini (HP / Tablet / PC) menurut lebar layar. */
  deviceClass: DeviceClass;
  /** Ukuran per jenis perangkat (sudah diisi cadangan ukuran umum akun). */
  scaleFor: (device: DeviceClass) => FontScale;
  /** Simpan ukuran untuk satu jenis perangkat (default: perangkat ini) ke profil user aktif dan terapkan. */
  saveFontScale: (scale: FontScale, device?: DeviceClass) => Promise<void>;
}

const FontScaleContext = createContext<FontScaleContextValue | null>(null);

/**
 * Notulen 7: Global Font Provider. Mengikuti user yang sedang aktif/login sehingga pilihan
 * satu user tidak memengaruhi user lain (HP yang dipakai bergantian tetap benar).
 * Update 3 Des 2026 22:44: ukuran bisa berbeda untuk HP / Tablet / PC (Users.font_scale_by_device);
 * yang belum diatur memakai ukuran umum akun (Users.font_scale).
 */
export function FontScaleProvider({ children }: { children: React.ReactNode }) {
  const { snapshot, activeUser, reload } = useAppData();
  const [fontScale, setFontScale] = useState<FontScale>(() => readStoredFontScale() ?? 'NORMAL');
  const [deviceClass, setDeviceClass] = useState<DeviceClass>(() => getDeviceClass());

  const userId = activeUser?.user_id ?? null;
  const userScale = activeUser?.font_scale;
  const byDevice: FontScaleByDevice = activeUser?.font_scale_by_device || {};
  const byDeviceKey = JSON.stringify(byDevice);

  useEffect(() => {
    const onResize = () => setDeviceClass(getDeviceClass());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const fallback: FontScale | null = userScale ? normalizeFontScale(userScale) : userId ? readStoredFontScale(userId) : null;

  useEffect(() => {
    if (!userId) return;
    const map = JSON.parse(byDeviceKey) as FontScaleByDevice;
    const next = resolveDeviceFontScale(map, fallback, deviceClass);
    setFontScale(next);
    applyFontScale(next);
    // ukuran umum tetap disimpan (cadangan skrip anti-flicker), peta per perangkat terpisah
    storeFontScale(fallback ?? next, userId);
    storeDeviceFontMap(map);
  }, [userId, fallback, byDeviceKey, deviceClass]);

  const scaleFor = useCallback((device: DeviceClass) => resolveDeviceFontScale(byDevice, fallback, device), [byDevice, fallback]);

  const saveFontScale = useCallback(
    async (scale: FontScale, device?: DeviceClass) => {
      const target = device || deviceClass;
      if (target === deviceClass) {
        setFontScale(scale);
        applyFontScale(scale);
      }
      storeDeviceFontMap({ ...byDevice, [target]: scale });
      if (snapshot) {
        await saveOwnFontScale(snapshot, scale, target);
        await reload();
      }
    },
    [snapshot, reload, deviceClass, byDevice]
  );

  return (
    <FontScaleContext.Provider value={{ fontScale, deviceClass, scaleFor, saveFontScale }}>{children}</FontScaleContext.Provider>
  );
}

export function useFontScale() {
  const ctx = useContext(FontScaleContext);
  if (!ctx) throw new Error('useFontScale must be used inside FontScaleProvider');
  return ctx;
}
