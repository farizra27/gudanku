/**
 * QA 11 Des 2026: Setting Kontras per user & per perangkat (HP / Tablet / PC).
 * Monitor tua tidak bisa membedakan abu-abu muda (latar panel, garis tepi) dari putih.
 * Kontras diterapkan lewat atribut `data-contrast` di <html>; globals.css menimpa skala abu-abu
 * (--gk-slate-*) dan latar. Normal = tanpa atribut (tampilan tidak berubah).
 * Disimpan di users.contrast_by_device (tersinkron lewat sync_records, tanpa migrasi) + localStorage
 * untuk skrip anti-kedip sebelum render.
 */
import type { ContrastLevel, DeviceClass } from '@/types/database';
import { DEVICE_DESKTOP_MIN, DEVICE_TABLET_MIN } from './fontScale';

export type { ContrastLevel };
export type ContrastByDevice = Partial<Record<DeviceClass, ContrastLevel>>;

export const CONTRAST_OPTIONS: { value: ContrastLevel; label: string; hint: string }[] = [
  { value: 'NORMAL', label: 'Normal', hint: 'Tampilan standar bawaan.' },
  { value: 'HIGH', label: 'Tinggi', hint: 'Garis tepi, latar panel & teks abu-abu dibuat lebih gelap. Cocok untuk monitor tua.' },
  { value: 'MAX', label: 'Maksimal', hint: 'Garis tepi tegas & teks hampir hitam. Untuk layar yang sangat pucat atau di bawah sinar matahari.' },
];

export const CONTRAST_DEVICE_KEY = 'gk_contrast_by_device';

export function normalizeContrast(v: unknown): ContrastLevel {
  return v === 'HIGH' || v === 'MAX' ? v : 'NORMAL';
}

export function resolveContrast(map: ContrastByDevice | null | undefined, device: DeviceClass): ContrastLevel {
  return normalizeContrast(map?.[device]);
}

export function applyContrast(level: ContrastLevel) {
  if (typeof document === 'undefined') return;
  if (level === 'NORMAL') delete document.documentElement.dataset.contrast;
  else document.documentElement.dataset.contrast = level;
}

export function storeContrastMap(map: ContrastByDevice) {
  try {
    localStorage.setItem(CONTRAST_DEVICE_KEY, JSON.stringify(map));
  } catch {
    /* abaikan */
  }
}

export function readStoredContrastMap(): ContrastByDevice {
  try {
    const m = JSON.parse(localStorage.getItem(CONTRAST_DEVICE_KEY) || '{}') as Record<string, unknown>;
    return Object.fromEntries(Object.entries(m || {}).map(([k, v]) => [k, normalizeContrast(v)])) as ContrastByDevice;
  } catch {
    return {};
  }
}

/** Skrip inline <head>: pasang kontras perangkat ini sebelum render pertama (tanpa kedip). */
export const CONTRAST_INLINE_SCRIPT = `(function(){try{var m=JSON.parse(localStorage.getItem('${CONTRAST_DEVICE_KEY}')||'{}')||{};var w=window.innerWidth||0;var d=w>=${DEVICE_DESKTOP_MIN}?'DESKTOP':w>=${DEVICE_TABLET_MIN}?'TABLET':'MOBILE';var v=m[d];if(v==='HIGH'||v==='MAX'){document.documentElement.dataset.contrast=v;}}catch(e){}})();`;
