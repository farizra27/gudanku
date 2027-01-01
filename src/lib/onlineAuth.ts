/**
 * Login Mode Online (Supabase Auth) — sisi browser.
 * Sesi disimpan Supabase di localStorage, jadi setelah sekali login aplikasi tetap bisa
 * dibuka & dipakai saat offline. Data akun (role) di-cache di app_meta untuk offline.
 */
import { db } from './dexieDb';
import { getAuthClient } from './supabaseClient';
import type { FontScale, ThemeMode, UserRecord, UserRole } from '@/types/database';

export interface OnlineAccount {
  auth_user_id: string;
  app_user_id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  font_scale?: FontScale | null; // Notulen 7 (kolom app_accounts.font_scale)
  theme_mode?: ThemeMode | null; // Notulen 8.1 (kolom app_accounts.theme_mode)
  notif_read_at?: string | null; // Update 3 Des 2026 (kolom app_accounts.notif_read_at)
}

const ACCOUNT_CACHE_KEY = 'online_account';

function client() {
  const c = getAuthClient();
  if (!c) throw new Error('Mode online belum dikonfigurasi.');
  return c;
}

export async function getSessionUser(): Promise<{ id: string; email: string } | null> {
  const { data } = await client().auth.getSession();
  const u = data.session?.user;
  return u ? { id: u.id, email: u.email || '' } : null;
}

export async function getAccessToken(): Promise<string> {
  const { data } = await client().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sesi login habis. Silakan login ulang.');
  return token;
}

function translateLoginError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Email atau password salah.';
  if (/banned/i.test(message)) return 'Akun ini dinonaktifkan oleh ADMIN.';
  if (/fetch|network/i.test(message)) return 'Tidak bisa terhubung ke server. Periksa koneksi internet.';
  return message;
}

export async function signIn(email: string, password: string) {
  const { error } = await client().auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw new Error(translateLoginError(error.message));
}

export async function signOut() {
  await client().auth.signOut().catch(() => undefined);
  await db.app_meta.delete(ACCOUNT_CACHE_KEY);
}

/** Ambil akun aplikasi (role dsb.). Online: dari server lalu di-cache. Offline: dari cache. */
export async function loadMyAccount(authUserId: string): Promise<OnlineAccount | null> {
  const online = typeof navigator === 'undefined' || navigator.onLine;
  if (online) {
    const { data, error } = await client().from('app_accounts').select('*').eq('auth_user_id', authUserId).maybeSingle();
    if (!error) {
      if (!data) {
        await db.app_meta.delete(ACCOUNT_CACHE_KEY);
        return null;
      }
      await db.app_meta.put({ key: ACCOUNT_CACHE_KEY, value: JSON.stringify(data) });
      return data as OnlineAccount;
    }
  }
  const cached = (await db.app_meta.get(ACCOUNT_CACHE_KEY))?.value;
  if (typeof cached === 'string') {
    try {
      const acc = JSON.parse(cached) as OnlineAccount;
      if (acc.auth_user_id === authUserId) return acc;
    } catch {
      /* abaikan */
    }
  }
  return null;
}

/** Pastikan record users lokal untuk akun ini ada & role/email/status sama dengan server. */
/** true bila ada yang ditulis, jadi data di layar perlu dimuat ulang. */
export async function ensureOwnUserRecord(acc: OnlineAccount, extra: Partial<UserRecord> = {}): Promise<boolean> {
  let changed = true;
  const existing = await db.users.get(acc.app_user_id);
  if (!existing) {
    await db.users.put({
      user_id: acc.app_user_id,
      full_name: acc.full_name || acc.email,
      email: acc.email,
      role: acc.role,
      phone: '',
      is_active: acc.is_active,
      created_at: new Date().toISOString(),
      has_set_security_questions: false,
      ...extra,
    });
  } else if (
    existing.role !== acc.role ||
    existing.email !== acc.email ||
    existing.is_active !== acc.is_active ||
    Object.keys(extra).length > 0
  ) {
    await db.users.update(acc.app_user_id, { role: acc.role, email: acc.email, is_active: acc.is_active, ...extra });
  } else {
    changed = false;
  }
  if ((await db.app_meta.get('active_user_id'))?.value === acc.app_user_id) return changed;
  await db.app_meta.put({ key: 'active_user_id', value: acc.app_user_id });
  return true;
}

/** Kesalahan dari API route. status 0 = tidak terhubung ke server. */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function api<T>(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (init.auth !== false) headers.Authorization = `Bearer ${await getAccessToken()}`;
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
  } catch {
    throw new ApiError(0, 'Tidak bisa terhubung ke server. Periksa koneksi internet.');
  }
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(res.status, body.error || `Server error ${res.status}`);
  return body;
}

export function getServerStatus() {
  return api<{ online: boolean; setupCodeConfigured: boolean; hasAccounts: boolean; error?: string }>('/api/auth/status', {
    auth: false,
  });
}

export function bootstrapOwner(payload: { setup_code: string; email: string; password: string; full_name: string }) {
  return api<{ ok: boolean; app_user_id: string }>('/api/auth/bootstrap', {
    method: 'POST',
    auth: false,
    body: JSON.stringify(payload),
  });
}

export function listLoginAccounts() {
  return api<{ accounts: OnlineAccount[] }>('/api/auth/users');
}

export function manageLoginAccount(payload: Record<string, unknown> & { action: string; app_user_id: string }) {
  return api<{ ok: boolean }>('/api/auth/users', { method: 'POST', body: JSON.stringify(payload) });
}

/** Bukti pemilik akun: password lama + jawaban salah satu pertanyaan keamanan (bila sudah diatur). */
export interface OwnerProof {
  old_password: string;
  question_no?: 1 | 2;
  answer?: string;
}

function accountSecurity(payload: Record<string, unknown> & { action: string }) {
  return api<{ ok: boolean }>('/api/auth/security', { method: 'POST', body: JSON.stringify(payload) });
}

export function changeMyPassword(payload: OwnerProof & { new_password: string }) {
  return accountSecurity({ action: 'change_password', ...payload });
}

export function saveMySecurityQuestions(payload: { q1: string; a1: string; q2: string; a2: string } & Partial<OwnerProof>) {
  return accountSecurity({ action: 'save_questions', ...payload });
}

export function resetSecurityQuestionsOnline(appUserId: string) {
  return accountSecurity({ action: 'reset_questions', app_user_id: appUserId });
}

export async function verifyOwnerPasswordOnline(password: string): Promise<boolean> {
  const res = await api<{ ok: boolean }>('/api/auth/verify-owner', { method: 'POST', body: JSON.stringify({ password }) });
  return res.ok;
}

/**
 * Notulen 7: simpan ukuran font akun yang login ke app_accounts.font_scale (lewat fungsi
 * SECURITY DEFINER gk_set_my_font_scale, hanya baris milik sendiri). Best-effort: bila offline
 * atau migrasi belum dijalankan, preferensi tetap tersinkron lewat record users.
 */
export async function saveMyFontScaleOnline(scale: FontScale): Promise<void> {
  const c = getAuthClient();
  if (!c) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const { error } = await c.rpc('gk_set_my_font_scale', { p_scale: scale });
  if (error) console.warn('[GudanKu] Simpan font_scale ke app_accounts gagal:', error.message);
  else {
    const cached = (await db.app_meta.get(ACCOUNT_CACHE_KEY))?.value;
    if (typeof cached === 'string') {
      try {
        const acc = JSON.parse(cached) as OnlineAccount;
        await db.app_meta.put({ key: ACCOUNT_CACHE_KEY, value: JSON.stringify({ ...acc, font_scale: scale }) });
      } catch {
        /* abaikan */
      }
    }
  }
}

/**
 * Notulen 8.1: simpan tema akun yang login ke app_accounts.theme_mode (fungsi SECURITY DEFINER
 * gk_set_my_theme_mode, hanya baris milik sendiri). Best-effort seperti ukuran font.
 */
export async function saveMyThemeModeOnline(mode: ThemeMode): Promise<void> {
  const c = getAuthClient();
  if (!c) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const { error } = await c.rpc('gk_set_my_theme_mode', { p_mode: mode });
  if (error) {
    console.warn('[GudanKu] Simpan theme_mode ke app_accounts gagal:', error.message);
    return;
  }
  const cached = (await db.app_meta.get(ACCOUNT_CACHE_KEY))?.value;
  if (typeof cached === 'string') {
    try {
      const acc = JSON.parse(cached) as OnlineAccount;
      await db.app_meta.put({ key: ACCOUNT_CACHE_KEY, value: JSON.stringify({ ...acc, theme_mode: mode }) });
    } catch {
      /* abaikan */
    }
  }
}

/**
 * Update 3 Des 2026: tanda "notifikasi sudah dibaca" akun yang login → app_accounts.notif_read_at
 * (fungsi SECURITY DEFINER gk_set_my_notif_read_at, hanya baris milik sendiri, nilai tidak mundur).
 * Best-effort: offline / migrasi belum dijalankan = cukup tersimpan di HP ini.
 */
export async function saveMyNotifReadAtOnline(readAt: string): Promise<void> {
  const c = getAuthClient();
  if (!c) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const { error } = await c.rpc('gk_set_my_notif_read_at', { p_read_at: readAt });
  if (error) {
    console.warn('[GudanKu] Simpan notif_read_at ke app_accounts gagal:', error.message);
    return;
  }
  const cached = (await db.app_meta.get(ACCOUNT_CACHE_KEY))?.value;
  if (typeof cached === 'string') {
    try {
      const acc = JSON.parse(cached) as OnlineAccount;
      await db.app_meta.put({ key: ACCOUNT_CACHE_KEY, value: JSON.stringify({ ...acc, notif_read_at: readAt }) });
    } catch {
      /* abaikan */
    }
  }
}
