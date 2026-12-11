'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAppData } from '@/context/AppDataContext';
import { saveOwnContrast } from '@/lib/inventoryEngine';
import { getDeviceClass, type DeviceClass } from '@/lib/fontScale';
import { applyContrast, readStoredContrastMap, resolveContrast, storeContrastMap, type ContrastByDevice, type ContrastLevel } from '@/lib/contrast';

interface ContrastContextValue {
  contrast: ContrastLevel;
  deviceClass: DeviceClass;
  contrastFor: (device: DeviceClass) => ContrastLevel;
  saveContrast: (level: ContrastLevel, device?: DeviceClass) => Promise<void>;
  /** Pratinjau sementara (tidak disimpan); null = kembali ke yang tersimpan. */
  preview: (level: ContrastLevel | null) => void;
}

const ContrastContext = createContext<ContrastContextValue | null>(null);

/** QA 11 Des 2026: kontras mengikuti user aktif dan jenis perangkat (lebar layar). */
export function ContrastProvider({ children }: { children: React.ReactNode }) {
  const { snapshot, activeUser, reload } = useAppData();
  const [deviceClass, setDeviceClass] = useState<DeviceClass>(() => getDeviceClass());
  const [previewLevel, setPreviewLevel] = useState<ContrastLevel | null>(null);
  const userId = activeUser?.user_id ?? null;
  const map: ContrastByDevice = activeUser ? activeUser.contrast_by_device || {} : readStoredContrastMap();
  const mapKey = JSON.stringify(map);
  const contrast = resolveContrast(map, deviceClass);

  useEffect(() => {
    const onResize = () => setDeviceClass(getDeviceClass());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!userId) return;
    const m = JSON.parse(mapKey) as ContrastByDevice;
    applyContrast(previewLevel ?? resolveContrast(m, deviceClass));
    storeContrastMap(m);
  }, [userId, mapKey, deviceClass, previewLevel]);

  const contrastFor = useCallback((device: DeviceClass) => resolveContrast(JSON.parse(mapKey) as ContrastByDevice, device), [mapKey]);

  const saveContrast = useCallback(
    async (level: ContrastLevel, device?: DeviceClass) => {
      const target = device || deviceClass;
      storeContrastMap({ ...(JSON.parse(mapKey) as ContrastByDevice), [target]: level });
      if (snapshot) {
        await saveOwnContrast(snapshot, level, target);
        await reload();
      }
      setPreviewLevel(null);
    },
    [snapshot, reload, deviceClass, mapKey]
  );

  return (
    <ContrastContext.Provider value={{ contrast, deviceClass, contrastFor, saveContrast, preview: setPreviewLevel }}>
      {children}
    </ContrastContext.Provider>
  );
}

export function useContrast() {
  const ctx = useContext(ContrastContext);
  if (!ctx) throw new Error('useContrast must be used inside ContrastProvider');
  return ctx;
}
