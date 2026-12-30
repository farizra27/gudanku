/**
 * HP sering menutup PWA di latar belakang karena memori penuh; saat dibuka lagi browser mulai dari start_url ("/"),
 * jadi pengguna yang sedang di Settings atau RaB.Ku mendadak berada di Dashboard GudanKu.
 * Halaman terakhir disimpan per perangkat dan dibuka kembali bila aplikasi dimulai ulang tidak lama sesudahnya.
 */
const KEY = 'gk_last_page_v1';
const RESTORED = 'gk_last_page_restored_v1';
const STARTED = 'gk_started_v1';
const FRESH_MS = 10 * 60_000;
/** Bila halaman yang dipulihkan langsung mati lagi, jangan diulang: mulai dari Dashboard. */
const LOOP_MS = 60_000;

export function rememberPage(): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ path: window.location.pathname + window.location.search, at: Date.now() }));
  } catch {
    /* abaikan (mode privat) */
  }
}

/** Alamat yang perlu dibuka kembali, atau null. Hanya berlaku sekali per pembukaan aplikasi (PWA terpasang). */
export function pageToRestore(): string | null {
  try {
    if (window.sessionStorage.getItem(STARTED)) return null;
    window.sessionStorage.setItem(STARTED, '1');
    if (window.location.pathname !== '/' || window.location.search || !window.matchMedia('(display-mode: standalone)').matches) return null;
    const last = JSON.parse(window.localStorage.getItem(KEY) || 'null') as { path?: string; at?: number } | null;
    if (!last?.path || !/^\/(?!\/)/.test(last.path) || last.path === '/' || Date.now() - Number(last.at) > FRESH_MS) return null;
    if (Date.now() - Number(window.localStorage.getItem(RESTORED) || 0) < LOOP_MS) return null;
    window.localStorage.setItem(RESTORED, String(Date.now()));
    return last.path;
  } catch {
    return null;
  }
}
