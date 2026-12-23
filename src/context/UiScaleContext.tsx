'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { isKaskuPath } from '@/lib/roles';
import { useAppData } from '@/context/AppDataContext';
import { saveOwnUiScale } from '@/lib/inventoryEngine';
import { getDeviceClass, type DeviceClass } from '@/lib/fontScale';
import { applyUiZoom, readStoredUiScaleMap, resolveUiScale, storeUiScaleMap, uiZoomFor, type UiScale, type UiScaleByDevice } from '@/lib/uiScale';

interface UiScaleContextValue {
  /** Pilihan tersimpan untuk perangkat ini. */
  uiScale: UiScale;
  /** Faktor zoom yang sedang dipakai (1 = 100%). */
  zoom: number;
  deviceClass: DeviceClass;
  scaleFor: (device: DeviceClass) => UiScale;
  saveUiScale: (scale: UiScale, device?: DeviceClass) => Promise<void>;
  /** Pratinjau sementara (tidak disimpan); null = kembali ke yang tersimpan. */
  preview: (scale: UiScale | null) => void;
}

const UiScaleContext = createContext<UiScaleContextValue | null>(null);

/** 15 Des 2026: Skala UI mengikuti user aktif, jenis perangkat dan (mode Otomatis) lebar jendela. */
export function UiScaleProvider({ children }: { children: React.ReactNode }) {
  const { snapshot, activeUser, reload } = useAppData();
  const [width, setWidth] = useState<number>(() => (typeof window !== 'undefined' ? window.innerWidth : 1920));
  const [previewScale, setPreviewScale] = useState<UiScale | null>(null);
  const deviceClass = getDeviceClass(width);
  const userId = activeUser?.user_id ?? null;
  const map: UiScaleByDevice = activeUser ? activeUser.ui_scale_by_device || {} : readStoredUiScaleMap();
  const mapKey = JSON.stringify(map);
  const uiScale = resolveUiScale(map, deviceClass);
  // KasKu selalu 100%: pilihannya bisa disimpan dari sana, tetapi hanya dipakai GudanKu & RaB.Ku
  const diKasku = isKaskuPath(usePathname());
  const zoom = diKasku ? 1 : uiZoomFor(previewScale ?? uiScale, deviceClass, width);

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!userId) return;
    applyUiZoom(zoom);
    storeUiScaleMap(JSON.parse(mapKey) as UiScaleByDevice);
  }, [userId, mapKey, zoom]);

  const scaleFor = useCallback((device: DeviceClass) => resolveUiScale(JSON.parse(mapKey) as UiScaleByDevice, device), [mapKey]);

  const saveUiScale = useCallback(
    async (scale: UiScale, device?: DeviceClass) => {
      const target = device || deviceClass;
      storeUiScaleMap({ ...(JSON.parse(mapKey) as UiScaleByDevice), [target]: scale });
      if (snapshot) {
        await saveOwnUiScale(snapshot, scale, target);
        await reload();
      }
      setPreviewScale(null);
    },
    [snapshot, reload, deviceClass, mapKey]
  );

  return (
    <UiScaleContext.Provider value={{ uiScale, zoom, deviceClass, scaleFor, saveUiScale, preview: setPreviewScale }}>
      {children}
    </UiScaleContext.Provider>
  );
}

export function useUiScale() {
  const ctx = useContext(UiScaleContext);
  if (!ctx) throw new Error('useUiScale must be used inside UiScaleProvider');
  return ctx;
}
