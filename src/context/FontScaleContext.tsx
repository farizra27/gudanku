'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAppData } from '@/context/AppDataContext';
import { saveOwnFontScale } from '@/lib/inventoryEngine';
import {
  applyFontScale,
  normalizeFontScale,
  readStoredFontScale,
  storeFontScale,
  type FontScale,
} from '@/lib/fontScale';

interface FontScaleContextValue {
  fontScale: FontScale;
  /** Simpan ke profil user aktif (Users.font_scale + localStorage) dan terapkan ke seluruh aplikasi. */
  saveFontScale: (scale: FontScale) => Promise<void>;
}

const FontScaleContext = createContext<FontScaleContextValue | null>(null);

/**
 * Notulen 7: Global Font Provider. Mengikuti user yang sedang aktif/login sehingga pilihan
 * satu user tidak memengaruhi user lain (HP yang dipakai bergantian tetap benar).
 */
export function FontScaleProvider({ children }: { children: React.ReactNode }) {
  const { snapshot, activeUser, reload } = useAppData();
  const [fontScale, setFontScale] = useState<FontScale>(() => readStoredFontScale() ?? 'NORMAL');

  const userId = activeUser?.user_id ?? null;
  const userScale = activeUser?.font_scale;

  useEffect(() => {
    if (!userId) return;
    const next = userScale ? normalizeFontScale(userScale) : readStoredFontScale(userId) ?? 'NORMAL';
    setFontScale(next);
    applyFontScale(next);
    storeFontScale(next, userId);
  }, [userId, userScale]);

  const saveFontScale = useCallback(
    async (scale: FontScale) => {
      setFontScale(scale);
      applyFontScale(scale);
      storeFontScale(scale, userId);
      if (snapshot) {
        await saveOwnFontScale(snapshot, scale);
        await reload();
      }
    },
    [snapshot, userId, reload]
  );

  return <FontScaleContext.Provider value={{ fontScale, saveFontScale }}>{children}</FontScaleContext.Provider>;
}

export function useFontScale() {
  const ctx = useContext(FontScaleContext);
  if (!ctx) throw new Error('useFontScale must be used inside FontScaleProvider');
  return ctx;
}
