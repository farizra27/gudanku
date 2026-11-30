/**
 * Notulen 7: Global Font Size Engine.
 * Ukuran font seluruh aplikasi diatur lewat `html { font-size }` sehingga semua ukuran berbasis
 * rem (Tailwind text-*, spacing) ikut membesar. Preferensi disimpan per user:
 *   - users.font_scale (Dexie → tersinkron ke semua HP lewat sync_records, kolom DB Users.font_scale)
 *   - app_accounts.font_scale (mode online, dibaca saat login di HP baru)
 *   - localStorage (diterapkan skrip inline di <head> sebelum render → tanpa flicker)
 */
import type { FontScale } from '@/types/database';

export type { FontScale };

export const FONT_SCALE_OPTIONS: { value: FontScale; label: string; percent: number; px: number; hint: string }[] = [
  { value: 'NORMAL', label: 'Normal', percent: 100, px: 16, hint: 'Ukuran standar bawaan.' },
  { value: 'LARGE', label: 'Besar', percent: 115, px: 18.4, hint: 'Lebih mudah dibaca di layar HP lapangan.' },
  { value: 'XLARGE', label: 'Sangat Besar', percent: 130, px: 20.8, hint: 'Kontras baca maksimal untuk keterbacaan tinggi.' },
];

/** Kunci localStorage: nilai yang dipakai skrip anti-flicker + peta per user (HP dipakai bergantian). */
export const FONT_SCALE_STORAGE_KEY = 'gk_font_scale';
export const FONT_SCALE_BY_USER_KEY = 'gk_font_scale_by_user';

export function normalizeFontScale(v: unknown): FontScale {
  return v === 'LARGE' || v === 'XLARGE' ? v : 'NORMAL';
}

export function fontScalePercent(scale: FontScale): number {
  return FONT_SCALE_OPTIONS.find((o) => o.value === scale)?.percent ?? 100;
}

export function applyFontScale(scale: FontScale) {
  if (typeof document === 'undefined') return;
  const pct = fontScalePercent(scale);
  document.documentElement.style.fontSize = pct === 100 ? '' : `${pct}%`;
  document.documentElement.dataset.fontScale = scale;
}

function readUserMap(): Record<string, FontScale> {
  try {
    const raw = localStorage.getItem(FONT_SCALE_BY_USER_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, normalizeFontScale(v)]));
  } catch {
    return {};
  }
}

export function readStoredFontScale(userId?: string | null): FontScale | null {
  try {
    if (userId) {
      const map = readUserMap();
      if (map[userId]) return map[userId];
      return null;
    }
    const v = localStorage.getItem(FONT_SCALE_STORAGE_KEY);
    return v ? normalizeFontScale(v) : null;
  } catch {
    return null;
  }
}

export function storeFontScale(scale: FontScale, userId?: string | null) {
  try {
    localStorage.setItem(FONT_SCALE_STORAGE_KEY, scale);
    if (userId) {
      const map = readUserMap();
      map[userId] = scale;
      localStorage.setItem(FONT_SCALE_BY_USER_KEY, JSON.stringify(map));
    }
  } catch {
    /* localStorage tidak tersedia (mode privat): tetap diterapkan untuk sesi ini */
  }
}

/** Skrip inline untuk <head>: terapkan ukuran terakhir di HP ini sebelum halaman tampil. */
export const FONT_SCALE_INLINE_SCRIPT = `(function(){try{var v=localStorage.getItem('${FONT_SCALE_STORAGE_KEY}');var p=v==='LARGE'?'115%':v==='XLARGE'?'130%':'';if(p){document.documentElement.style.fontSize=p;}if(v){document.documentElement.dataset.fontScale=v;}}catch(e){}})();`;
