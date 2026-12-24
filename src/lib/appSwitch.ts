/**
 * Update 5 Des 2026: switch aplikasi GudanKu, RaB.Ku, dan UpahKu ada di Settings (KasKu berdiri sendiri).
 * Aplikasi terakhir yang dibuka disimpan per perangkat, supaya halaman Settings (di luar /rab dan /upahku)
 * tetap tampil dalam konteks aplikasi yang sedang dipakai.
 */
export type AppKind = 'gudanku' | 'rab' | 'upahku';

const KEY = 'gk_last_app_v1';
export const APP_SWITCH_EVENT = 'gk-app-switch';

export function getLastApp(): AppKind {
  if (typeof window === 'undefined') return 'gudanku';
  try {
    const app = window.localStorage.getItem(KEY);
    return app === 'rab' || app === 'upahku' ? app : 'gudanku';
  } catch {
    return 'gudanku';
  }
}

export function setLastApp(app: AppKind): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem(KEY) === app) return;
    window.localStorage.setItem(KEY, app);
  } catch {
    /* abaikan (mode privat) */
  }
  window.dispatchEvent(new Event(APP_SWITCH_EVENT));
}

/** Halaman bersama semua aplikasi (ikut konteks aplikasi terakhir). */
export function isSharedPath(pathname: string): boolean {
  return pathname === '/settings' || pathname.startsWith('/settings/');
}
