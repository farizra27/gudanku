/**
 * 15 Des 2026: Skala UI untuk monitor dengan resolusi di bawah 1920x1080.
 * Tampilan RaB.Ku & GudanKu dirancang untuk 1920px. Di laptop 1366/1440/1536px menu, tabel dan panel
 * terasa sesak. Skala UI mengecilkan SELURUH tampilan (teks, tombol, jarak, ikon, garis) seperti
 * zoom browser (Ctrl -), lewat CSS `zoom` di <html> sehingga lebih banyak isi muat di layar.
 *
 * - Disimpan per user & per jenis perangkat (users.ui_scale_by_device, tersinkron lewat sync_records,
 *   tanpa migrasi) + localStorage untuk skrip anti-kedip sebelum render.
 * - Hanya untuk Tablet & PC/Laptop. HP tidak memakai Skala UI (Editor DWG HP punya skala UI sendiri).
 * - Kosong = Otomatis (keputusan Fariz 15 Des): ikut lebar jendela, acuan 1600px (1920px tetap 100%).
 *
 * Efek samping CSS zoom yang sudah ditangani:
 *   - satuan vh/dvh ikut diperkecil → kelas tinggi berbasis layar dikoreksi di globals.css (html[data-ui-scale]).
 *   - posisi pop-up `fixed` yang dihitung dari getBoundingClientRect (piksel layar) harus dibagi skala:
 *     pakai toCssPx() / getUiZoom().
 */
import type { DeviceClass, UiScale } from '@/types/database';
import { DEVICE_DESKTOP_MIN, DEVICE_TABLET_MIN } from './fontScale';

export type { UiScale };
export type UiScaleByDevice = Partial<Record<DeviceClass, UiScale>>;

/** Lebar acuan mode Otomatis: jendela selebar ini atau lebih = 100%. */
export const UI_AUTO_REF_WIDTH = 1600;
export const UI_AUTO_MIN = 0.8;

export const UI_SCALE_OPTIONS: { value: UiScale; label: string; hint: string }[] = [
  { value: 'AUTO', label: 'Otomatis', hint: 'Mengikuti lebar jendela: 1600px ke atas 100%, 1536px 95%, 1440px 90%, 1366px 85%, 1280px 80%.' },
  { value: 100, label: '100%', hint: 'Ukuran penuh tanpa pengecilan (cocok untuk 1920x1080 ke atas).' },
  { value: 95, label: '95%', hint: 'Sedikit lebih rapat. Cocok untuk 1600x900.' },
  { value: 90, label: '90%', hint: 'Cocok untuk 1536x864 / 1440x900.' },
  { value: 85, label: '85%', hint: 'Cocok untuk laptop 1366x768.' },
  { value: 80, label: '80%', hint: 'Lebih banyak isi muat. Cocok untuk 1280x720/800.' },
  { value: 75, label: '75%', hint: 'Paling rapat. Teks ikut mengecil, pastikan masih terbaca.' },
];

/** Jenis perangkat yang bisa memakai Skala UI. */
export const UI_SCALE_DEVICES: DeviceClass[] = ['TABLET', 'DESKTOP'];

/** Monitor ultrawide: sidebar menjadi bar menu di atas (AppShell; batas yang sama ada di kasku.module.css). */
export const ULTRAWIDE_QUERY = '(min-aspect-ratio: 21/10) and (min-width: 1800px)';

export const UI_SCALE_DEVICE_KEY = 'gk_ui_scale_by_device';

export function normalizeUiScale(v: unknown): UiScale {
  if (v === 'AUTO' || v === undefined || v === null || v === '') return 'AUTO';
  const n = Number(v);
  return n === 75 || n === 80 || n === 85 || n === 90 || n === 95 ? (n as UiScale) : 100;
}

/** Skala Otomatis untuk lebar jendela tertentu (kelipatan 0,05; 0,8–1). */
export function autoUiZoom(width?: number): number {
  const w = width ?? (typeof window !== 'undefined' ? window.innerWidth : UI_AUTO_REF_WIDTH);
  if (!w || w >= UI_AUTO_REF_WIDTH) return 1;
  const z = Math.floor((w / UI_AUTO_REF_WIDTH) * 20 + 1e-6) / 20;
  return Math.max(UI_AUTO_MIN, Math.min(1, z));
}

/** Faktor zoom (0,75–1) untuk pilihan di perangkat tertentu. HP selalu 1. */
export function uiZoomFor(scale: UiScale, device: DeviceClass, width?: number): number {
  if (!UI_SCALE_DEVICES.includes(device)) return 1;
  return scale === 'AUTO' ? autoUiZoom(width) : scale / 100;
}

export function resolveUiScale(map: UiScaleByDevice | null | undefined, device: DeviceClass): UiScale {
  return normalizeUiScale(map?.[device]);
}

export function applyUiZoom(z: number) {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  if (!z || Math.abs(z - 1) < 0.001) {
    delete el.dataset.uiScale;
    el.style.removeProperty('--gk-ui-zoom');
  } else {
    el.dataset.uiScale = String(Math.round(z * 100));
    el.style.setProperty('--gk-ui-zoom', String(z));
  }
}

/** Skala UI yang sedang aktif di halaman (1 bila tidak ada). */
export function getUiZoom(): number {
  if (typeof document === 'undefined') return 1;
  const v = parseFloat(document.documentElement.style.getPropertyValue('--gk-ui-zoom'));
  return v > 0 ? v : 1;
}

/** Ubah piksel layar (getBoundingClientRect / clientX) menjadi piksel CSS untuk elemen di dalam <html> yang di-zoom. */
export function toCssPx(screenPx: number): number {
  return screenPx / getUiZoom();
}

/** Lebar/tinggi jendela dalam piksel CSS (setelah Skala UI). */
export function viewportCssSize(): { w: number; h: number } {
  if (typeof window === 'undefined') return { w: 1200, h: 800 };
  const z = getUiZoom();
  return { w: window.innerWidth / z, h: window.innerHeight / z };
}

export function storeUiScaleMap(map: UiScaleByDevice) {
  try {
    localStorage.setItem(UI_SCALE_DEVICE_KEY, JSON.stringify(map));
  } catch {
    /* abaikan */
  }
}

export function readStoredUiScaleMap(): UiScaleByDevice {
  try {
    const m = JSON.parse(localStorage.getItem(UI_SCALE_DEVICE_KEY) || '{}') as Record<string, unknown>;
    return Object.fromEntries(Object.entries(m || {}).map(([k, v]) => [k, normalizeUiScale(v)])) as UiScaleByDevice;
  } catch {
    return {};
  }
}

/** Skrip inline <head>: pasang Skala UI perangkat ini sebelum render pertama (tanpa kedip). */
export const UI_SCALE_INLINE_SCRIPT = `(function(){try{var m=JSON.parse(localStorage.getItem('${UI_SCALE_DEVICE_KEY}')||'{}')||{};var w=window.innerWidth||0;var d=w>=${DEVICE_DESKTOP_MIN}?'DESKTOP':w>=${DEVICE_TABLET_MIN}?'TABLET':'MOBILE';if(d==='MOBILE')return;var v=m[d];var z=1;if(v==null||v==='AUTO'){z=w>=${UI_AUTO_REF_WIDTH}?1:Math.max(${UI_AUTO_MIN},Math.floor(w/${UI_AUTO_REF_WIDTH}*20+1e-6)/20);}else{var n=Number(v);if(n>=75&&n<100)z=n/100;}if(z<1){var e=document.documentElement;e.dataset.uiScale=String(Math.round(z*100));e.style.setProperty('--gk-ui-zoom',String(z));}}catch(e){}})();`;
