/**
 * Update 5 Des 2026: switch aplikasi GudanKu ⇄ RaB.Ku pindah ke Settings.
 * Aplikasi terakhir yang dibuka disimpan per perangkat, supaya halaman Settings (di luar /rab)
 * tetap tampil dalam konteks aplikasi yang sedang dipakai.
 */
export type AppKind = 'gudanku' | 'rab';

const KEY = 'gk_last_app_v1';
export const APP_SWITCH_EVENT = 'gk-app-switch';

export function getLastApp(): AppKind {
  if (typeof window === 'undefined') return 'gudanku';
  try {
    return window.localStorage.getItem(KEY) === 'rab' ? 'rab' : 'gudanku';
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

/** Halaman bersama kedua aplikasi (ikut konteks aplikasi terakhir). */
export function isSharedPath(pathname: string): boolean {
  return pathname === '/settings' || pathname.startsWith('/settings/');
}
