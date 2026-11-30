/**
 * Notulen 7: Global Font Size Engine.
 * Ukuran font seluruh aplikasi diatur lewat `html { font-size }` (Notulen 8: Kecil 87,5% / Normal 100% / Besar 115% / Sangat Besar 130%) sehingga semua ukuran berbasis
 * rem (Tailwind text-*, spacing) ikut membesar. Preferensi disimpan per user:
 *   - users.font_scale (Dexie → tersinkron ke semua HP lewat sync_records, kolom DB Users.font_scale)
 *   - app_accounts.font_scale (mode online, dibaca saat login di HP baru)
 *   - localStorage (diterapkan skrip inline di <head> sebelum render → tanpa flicker)
 */
import type { FontScale } from '@/types/database';

export type { FontScale };

/**
 * Notulen 8.1: Kecil = teks isi 10px (html 90,909% ≈ 14,55px; sebelumnya 87,5% / teks isi 9,6px).
 * Notulen 8 (2026-11-30): ukuran dasar html Kecil 87,5% (14px) / Normal 100% (16px) /
 * Besar 115% (18,4px) / Sangat Besar 130% (20,8px). Keputusan user: teks isi (text-xs) pada Normal
 * tetap 11px, sehingga text-xs = 0.6875rem (tailwind.config.ts) dan ikut skala di ukuran lain.
 */
export const FONT_SCALE_OPTIONS: { value: FontScale; label: string; percent: number; px: number; bodyPx: number; hint: string }[] = [
  { value: 'SMALL', label: 'Kecil', percent: 90.909, px: 14.55, bodyPx: 10, hint: 'Muat lebih banyak isi di layar.' },
  { value: 'NORMAL', label: 'Normal', percent: 100, px: 16, bodyPx: 11, hint: 'Ukuran standar bawaan. Teks isi 11px.' },
  { value: 'LARGE', label: 'Besar', percent: 115, px: 18.4, bodyPx: 12.7, hint: 'Lebih mudah dibaca di layar HP lapangan.' },
  { value: 'XLARGE', label: 'Sangat Besar', percent: 130, px: 20.8, bodyPx: 14.3, hint: 'Kontras baca maksimal untuk keterbacaan tinggi.' },
];

/** Persentase html font-size default (Normal) — sama dengan nilai di globals.css. */
export const DEFAULT_FONT_PERCENT = 100;

/** Kunci localStorage: nilai yang dipakai skrip anti-flicker + peta per user (HP dipakai bergantian). */
export const FONT_SCALE_STORAGE_KEY = 'gk_font_scale';
export const FONT_SCALE_BY_USER_KEY = 'gk_font_scale_by_user';

export function normalizeFontScale(v: unknown): FontScale {
  return v === 'SMALL' || v === 'LARGE' || v === 'XLARGE' ? v : 'NORMAL';
}

export function fontScalePercent(scale: FontScale): number {
  return FONT_SCALE_OPTIONS.find((o) => o.value === scale)?.percent ?? DEFAULT_FONT_PERCENT;
}

export function applyFontScale(scale: FontScale) {
  if (typeof document === 'undefined') return;
  const pct = fontScalePercent(scale);
  // Normal = nilai default di globals.css, jadi cukup dikosongkan
  document.documentElement.style.fontSize = scale === 'NORMAL' ? '' : `${pct}%`;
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
export const FONT_SCALE_INLINE_SCRIPT = `(function(){try{var v=localStorage.getItem('${FONT_SCALE_STORAGE_KEY}');var p=v==='SMALL'?'90.909%':v==='LARGE'?'115%':v==='XLARGE'?'130%':'';if(p){document.documentElement.style.fontSize=p;}if(v){document.documentElement.dataset.fontScale=v;}}catch(e){}})();`;
