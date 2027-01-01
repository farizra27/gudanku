/**
 * Hanya untuk API route (server). Memakai SUPABASE_SERVICE_ROLE_KEY yang TIDAK boleh
 * diberi awalan NEXT_PUBLIC_ (tidak pernah dikirim ke browser).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type AppRole = 'OWNER' | 'ADMIN' | 'ADMIN_GUDANG' | 'MANDOR' | 'STAFF_RAB' | 'STAFF_KASKU';
export const APP_ROLES: AppRole[] = ['ADMIN', 'OWNER', 'ADMIN_GUDANG', 'MANDOR', 'STAFF_RAB', 'STAFF_KASKU'];

export interface AppAccountRow {
  auth_user_id: string;
  app_user_id: string;
  email: string;
  full_name: string;
  role: AppRole;
  is_active: boolean;
}

function env() {
  return {
    url: (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, ''),
    anonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim(),
    serviceKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    setupCode: (process.env.GUDANKU_SETUP_CODE || '').trim(),
  };
}

export function serverConfigStatus() {
  const e = env();
  return {
    online: Boolean(e.url && e.anonKey && e.serviceKey),
    setupCodeConfigured: Boolean(e.setupCode),
  };
}

/** Jenis kunci Supabase: 'secret' | 'publishable' | 'service_role' | 'anon' | 'unknown'. */
export function keyKind(key: string): string {
  if (key.startsWith('sb_secret_')) return 'secret';
  if (key.startsWith('sb_publishable_')) return 'publishable';
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
      if (payload.role === 'service_role') return 'service_role';
      if (payload.role === 'anon') return 'anon';
    } catch {
      /* abaikan */
    }
  }
  return 'unknown';
}

/** Cek kesalahan isi Environment Variables yang paling umum, dalam bahasa yang mudah dipahami. */
export function envProblems(): string[] {
  const e = env();
  const out: string[] = [];
  if (!e.url) out.push('NEXT_PUBLIC_SUPABASE_URL kosong.');
  else if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(e.url) && !/^http:\/\/(127\.0\.0\.1|localhost)/.test(e.url)) {
    out.push(`NEXT_PUBLIC_SUPABASE_URL tidak berbentuk https://xxxx.supabase.co (sekarang: "${e.url}").`);
  }
  const anon = keyKind(e.anonKey);
  const svc = keyKind(e.serviceKey);
  if (!e.anonKey) out.push('NEXT_PUBLIC_SUPABASE_ANON_KEY kosong.');
  else if (anon === 'secret' || anon === 'service_role') {
    out.push('BAHAYA: NEXT_PUBLIC_SUPABASE_ANON_KEY berisi Secret key. Ganti dengan Publishable key (sb_publishable_...), lalu buat Secret key baru di Supabase.');
  }
  if (!e.serviceKey) out.push('SUPABASE_SERVICE_ROLE_KEY kosong.');
  else if (svc === 'publishable' || svc === 'anon') {
    out.push('SUPABASE_SERVICE_ROLE_KEY berisi Publishable/anon key. Ganti dengan Secret key (sb_secret_...).');
  }
  return out;
}

export function getSetupCode(): string {
  return env().setupCode;
}

export function getAdminClient(): SupabaseClient {
  const e = env();
  if (!e.url || !e.serviceKey) {
    throw new HttpError(503, 'Server belum dikonfigurasi: isi NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY.');
  }
  return createClient(e.url, e.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function getAnonServerClient(): SupabaseClient {
  const e = env();
  return createClient(e.url, e.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function bearerToken(req: Request): string {
  return (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
}

/** Cek password tanpa mengganggu sesi pengguna di perangkat lain (hanya sesi pengecekan ini yang ditutup). */
export async function verifyPassword(email: string, password: string): Promise<boolean> {
  const anon = getAnonServerClient();
  const { data, error } = await anon.auth.signInWithPassword({ email, password });
  if (data.session) {
    await anon.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return true;
  }
  if (error && error.code !== 'invalid_credentials') {
    console.error('[GudanKu] Cek password gagal:', error.code, error.message);
    throw new HttpError(503, 'Server login sedang tidak bisa memeriksa kata sandi. Coba lagi sebentar lagi.');
  }
  return false;
}

/** Ganti password dengan sesi pemanggil sendiri, supaya perangkat ini tetap login. */
export async function updateOwnPassword(req: Request, currentPassword: string, password: string) {
  const e = env();
  const res = await fetch(`${e.url}/auth/v1/user`, {
    method: 'PUT',
    headers: { apikey: e.anonKey, Authorization: `Bearer ${bearerToken(req)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, current_password: currentPassword }),
  });
  if (res.ok) return;
  const body = (await res.json().catch(() => ({}))) as { error_code?: string; msg?: string };
  if (body.error_code === 'same_password') throw new HttpError(400, 'Kata sandi baru harus berbeda dari yang lama.');
  throw new HttpError(400, translateAuthError(body.msg || 'Gagal mengganti kata sandi.'));
}

/** Ambil akun pemanggil dari header Authorization: Bearer <access_token>. */
export async function getCaller(req: Request): Promise<AppAccountRow> {
  const token = bearerToken(req);
  if (!token) throw new HttpError(401, 'Silakan login terlebih dahulu.');
  const admin = getAdminClient();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Sesi login tidak valid. Silakan login ulang.');
  const { data: acc } = await admin.from('app_accounts').select('*').eq('auth_user_id', data.user.id).maybeSingle();
  if (!acc || !acc.is_active) throw new HttpError(403, 'Akun Anda belum terdaftar atau dinonaktifkan oleh ADMIN.');
  return acc as AppAccountRow;
}

export function jsonError(err: unknown) {
  const status = err instanceof HttpError ? err.status : 500;
  const message = err instanceof Error ? err.message : 'Terjadi kesalahan server.';
  return Response.json({ error: message }, { status });
}

export function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function translateAuthError(message: string): string {
  if (/already been registered|already exists/i.test(message)) return 'Email ini sudah dipakai akun lain.';
  if (/password/i.test(message) && /(short|least|weak)/i.test(message)) return 'Password terlalu pendek (minimal 6 karakter).';
  return message;
}
