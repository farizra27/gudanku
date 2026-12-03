/**
 * Notulen 7: Global Font Size Engine.
 * Ukuran font seluruh aplikasi diatur lewat `html { font-size }` (Notulen 8: Kecil 87,5% / Normal 100% / Besar 115% / Sangat Besar 130%) sehingga semua ukuran berbasis
 * rem (Tailwind text-*, spacing) ikut membesar. Preferensi disimpan per user:
 *   - users.font_scale (Dexie → tersinkron ke semua HP lewat sync_records, kolom DB Users.font_scale)
 *   - app_accounts.font_scale (mode online, dibaca saat login di HP baru)
 *   - localStorage (diterapkan skrip inline di <head> sebelum render → tanpa flicker)
 */
import type { DeviceClass, FontScale } from '@/types/database';

export type { DeviceClass, FontScale };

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

// ---------------------------------------------------------------------------
// Update 3 Des 2026 22:44 — ukuran font per jenis perangkat (HP / Tablet / PC)
// ---------------------------------------------------------------------------
export const DEVICE_TABLET_MIN = 768;
export const DEVICE_DESKTOP_MIN = 1280;
export const FONT_SCALE_DEVICE_KEY = 'gk_font_scale_by_device';

export const DEVICE_CLASS_OPTIONS: { value: DeviceClass; label: string; hint: string }[] = [
  { value: 'MOBILE', label: 'HP', hint: 'Lebar layar di bawah 768px' },
  { value: 'TABLET', label: 'Tablet', hint: 'Lebar layar 768–1279px' },
  { value: 'DESKTOP', label: 'PC / Laptop', hint: 'Lebar layar 1280px ke atas' },
];

export function getDeviceClass(width?: number): DeviceClass {
  const w = width ?? (typeof window !== 'undefined' ? window.innerWidth : 0);
  if (w >= DEVICE_DESKTOP_MIN) return 'DESKTOP';
  if (w >= DEVICE_TABLET_MIN) return 'TABLET';
  return 'MOBILE';
}

export type FontScaleByDevice = Partial<Record<DeviceClass, FontScale>>;

/** Ukuran untuk perangkat tertentu: pilihan khusus perangkat → ukuran umum akun → Normal. */
export function resolveDeviceFontScale(byDevice: FontScaleByDevice | null | undefined, fallback: FontScale | null | undefined, device: DeviceClass): FontScale {
  const v = byDevice?.[device];
  return v ? normalizeFontScale(v) : fallback ? normalizeFontScale(fallback) : 'NORMAL';
}

/** Simpan peta per perangkat ke localStorage (dipakai skrip anti-flicker sebelum render). */
export function storeDeviceFontMap(map: FontScaleByDevice) {
  try {
    localStorage.setItem(FONT_SCALE_DEVICE_KEY, JSON.stringify(map));
  } catch {
    /* abaikan */
  }
}

/** Skrip inline untuk <head>: terapkan ukuran terakhir di HP ini sebelum halaman tampil.
 * Update 3 Des 2026 22:44: pilih ukuran sesuai lebar layar (peta per perangkat), fallback ukuran umum. */
export const FONT_SCALE_INLINE_SCRIPT = `(function(){try{var v=localStorage.getItem('${FONT_SCALE_STORAGE_KEY}');var m=JSON.parse(localStorage.getItem('${FONT_SCALE_DEVICE_KEY}')||'{}')||{};var w=window.innerWidth||0;var d=w>=${DEVICE_DESKTOP_MIN}?'DESKTOP':w>=${DEVICE_TABLET_MIN}?'TABLET':'MOBILE';if(m[d]){v=m[d];}var p=v==='SMALL'?'90.909%':v==='LARGE'?'115%':v==='XLARGE'?'130%':'';if(p){document.documentElement.style.fontSize=p;}if(v){document.documentElement.dataset.fontScale=v;}}catch(e){}})();`;
