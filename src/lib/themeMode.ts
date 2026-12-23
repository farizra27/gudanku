/**
 * Notulen 8.1: Mode Siang / Mode Malam / Otomatis (Sunrise / Sunset).
 * Tema diterapkan lewat class `dark` pada <html>. Token warna light & dark ada di globals.css
 * (design system Dsg.Sys-30.11.26). Preferensi disimpan per user:
 *   - users.theme_mode (Dexie → tersinkron ke semua HP lewat sync_records, kolom DB Users.theme_mode)
 *   - app_accounts.theme_mode (mode online, dibaca saat login di HP baru)
 *   - localStorage (diterapkan skrip inline di <head> sebelum render → tanpa kedip)
 */
import type { ThemeMode } from '@/types/database';

export type { ThemeMode };

export const THEME_MODE_OPTIONS: { value: ThemeMode; label: string; hint: string }[] = [
  { value: 'LIGHT', label: 'Mode Siang (Light)', hint: 'Latar terang, cocok di luar ruangan / siang hari.' },
  { value: 'DARK', label: 'Mode Malam (Dark)', hint: 'Latar gelap, nyaman di mata saat malam / ruangan redup.' },
  {
    value: 'AUTO_SUNRISE_SUNSET',
    label: 'Otomatis (Sunrise / Sunset)',
    hint: 'Siang saat matahari terbit (06:00), malam saat terbenam (18:00), atau mengikuti lokasi Anda bila diizinkan.',
  },
];

export const THEME_STORAGE_KEY = 'gk_theme_mode';
export const THEME_BY_USER_KEY = 'gk_theme_mode_by_user';
/** Jam terbit/terbenam hasil hitung lokasi (menit sejak 00:00 waktu lokal) untuk skrip anti-kedip. */
export const SUN_TIMES_KEY = 'gk_sun_times';
/** Koordinat terakhir (hanya bila user menekan "Pakai lokasi saya"). */
export const GEO_KEY = 'gk_geo';

export const DEFAULT_SUNRISE_MIN = 6 * 60;
export const DEFAULT_SUNSET_MIN = 18 * 60;

export function normalizeThemeMode(v: unknown): ThemeMode {
  return v === 'DARK' || v === 'AUTO_SUNRISE_SUNSET' ? v : 'LIGHT';
}

/**
 * Perkiraan jam terbit & terbenam (algoritma NOAA ringkas, akurasi ±2 menit) dalam menit waktu lokal.
 * Mengembalikan null untuk kondisi kutub (matahari tidak terbit/terbenam).
 */
export function computeSunTimes(lat: number, lng: number, date = new Date()): { rise: number; set: number } | null {
  const rad = Math.PI / 180;
  const start = Date.UTC(date.getFullYear(), 0, 0);
  const day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - start) / 86400000);
  const g = ((2 * Math.PI) / 365) * (day - 1);
  const eqTime =
    229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosHa =
    Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosHa > 1 || cosHa < -1) return null;
  const ha = Math.acos(cosHa) / rad;
  const tzOffset = -date.getTimezoneOffset(); // menit, mis. WIB = +420
  const riseUtc = 720 - 4 * (lng + ha) - eqTime;
  const setUtc = 720 - 4 * (lng - ha) - eqTime;
  const norm = (m: number) => ((Math.round(m + tzOffset) % 1440) + 1440) % 1440;
  return { rise: norm(riseUtc), set: norm(setUtc) };
}

export function readSunTimes(): { rise: number; set: number } {
  try {
    const raw = localStorage.getItem(SUN_TIMES_KEY);
    if (raw) {
      const v = JSON.parse(raw) as { rise?: number; set?: number };
      if (typeof v.rise === 'number' && typeof v.set === 'number') return { rise: v.rise, set: v.set };
    }
  } catch {
    /* abaikan */
  }
  return { rise: DEFAULT_SUNRISE_MIN, set: DEFAULT_SUNSET_MIN };
}

export function readGeo(): { lat: number; lng: number } | null {
  try {
    const raw = localStorage.getItem(GEO_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { lat?: number; lng?: number };
    return typeof v.lat === 'number' && typeof v.lng === 'number' ? { lat: v.lat, lng: v.lng } : null;
  } catch {
    return null;
  }
}

/** Hitung ulang jam matahari dari koordinat tersimpan (dipanggil tiap hari / saat lokasi baru). */
export function refreshSunTimes(geo = readGeo()): { rise: number; set: number } {
  const t = geo ? computeSunTimes(geo.lat, geo.lng) : null;
  const v = t ?? { rise: DEFAULT_SUNRISE_MIN, set: DEFAULT_SUNSET_MIN };
  try {
    localStorage.setItem(SUN_TIMES_KEY, JSON.stringify(v));
  } catch {
    /* abaikan */
  }
  return v;
}

export function formatMinutes(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Mode efektif saat ini: LIGHT atau DARK. */
export function resolveTheme(mode: ThemeMode, now = new Date()): 'LIGHT' | 'DARK' {
  if (mode !== 'AUTO_SUNRISE_SUNSET') return mode;
  const { rise, set } = readSunTimes();
  const m = now.getHours() * 60 + now.getMinutes();
  return m >= rise && m < set ? 'LIGHT' : 'DARK';
}

export function applyTheme(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const dark = resolveTheme(mode) === 'DARK';
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.dataset.themeMode = mode;
  root.style.colorScheme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#141414' : '#F4F6F9');
}

function readUserMap(): Record<string, ThemeMode> {
  try {
    const raw = localStorage.getItem(THEME_BY_USER_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, normalizeThemeMode(v)]));
  } catch {
    return {};
  }
}

export function readStoredThemeMode(userId?: string | null): ThemeMode | null {
  try {
    if (userId) return readUserMap()[userId] ?? null;
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    return v ? normalizeThemeMode(v) : null;
  } catch {
    return null;
  }
}

export function storeThemeMode(mode: ThemeMode, userId?: string | null) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
    if (userId) {
      const map = readUserMap();
      map[userId] = mode;
      localStorage.setItem(THEME_BY_USER_KEY, JSON.stringify(map));
    }
  } catch {
    /* mode privat: tetap berlaku untuk sesi ini */
  }
}

/**
 * Tema yang dipilih OWNER/ADMIN di KasKu, per user. KasKu tidak menulis data GudanKu, jadi GudanKu yang
 * menyimpannya ke akun saat dibuka (ThemeContext). Tanpa ini tema akun yang lama langsung menimpanya.
 */
const TITIPAN_KEY = 'gk_theme_titipan';
export const TITIPAN_EVENT = 'gk-theme-titipan';

export function titipkanTema(mode: ThemeMode, userId: string) {
  try {
    localStorage.setItem(TITIPAN_KEY, JSON.stringify({ userId, mode }));
    window.dispatchEvent(new Event(TITIPAN_EVENT));
  } catch {
    /* mode privat: abaikan */
  }
}

export function ambilTemaTitipan(userId: string): ThemeMode | null {
  try {
    const v = JSON.parse(localStorage.getItem(TITIPAN_KEY) || 'null') as { userId?: string; mode?: string } | null;
    if (v?.userId !== userId) return null;
    localStorage.removeItem(TITIPAN_KEY);
    return normalizeThemeMode(v.mode);
  } catch {
    return null;
  }
}

/** Skrip inline <head>: pasang class `dark` sebelum halaman tampil (tanpa kedip putih). */
export const THEME_INLINE_SCRIPT = `(function(){try{var v=localStorage.getItem('${THEME_STORAGE_KEY}')||'LIGHT';var d=v==='DARK';if(v==='AUTO_SUNRISE_SUNSET'){var r=${DEFAULT_SUNRISE_MIN},s=${DEFAULT_SUNSET_MIN};try{var t=JSON.parse(localStorage.getItem('${SUN_TIMES_KEY}')||'null');if(t&&typeof t.rise==='number'){r=t.rise;s=t.set;}}catch(e){}var n=new Date(),m=n.getHours()*60+n.getMinutes();d=!(m>=r&&m<s);}var h=document.documentElement;if(d){h.classList.add('dark');h.style.colorScheme='dark';}h.dataset.themeMode=v;}catch(e){}})();`;
