import { HttpError, getAdminClient, getSetupCode, jsonError, translateAuthError, validEmail } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/bootstrap — membuat akun ADMIN pertama.
 * Hanya bisa dipakai sekali (saat belum ada akun sama sekali) dan wajib Kode Setup
 * (env GUDANKU_SETUP_CODE) supaya orang lain yang tahu link tidak bisa mendaftar.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, string | undefined>;
    const setupCode = getSetupCode();
    if (!setupCode) throw new HttpError(503, 'GUDANKU_SETUP_CODE belum diisi di Environment Variables server.');
    if ((body.setup_code || '').trim() !== setupCode) throw new HttpError(403, 'Kode Setup salah.');

    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    const fullName = (body.full_name || '').trim();
    const appUserId = (body.app_user_id || '').trim() || crypto.randomUUID();
    if (!validEmail(email)) throw new HttpError(400, 'Format email tidak valid.');
    if (password.length < 6) throw new HttpError(400, 'Password minimal 6 karakter.');
    if (!fullName) throw new HttpError(400, 'Nama lengkap wajib diisi.');

    const admin = getAdminClient();
    const existing = await admin.from('app_accounts').select('auth_user_id').limit(1);
    if (existing.error) throw new HttpError(503, `Tidak bisa membaca app_accounts: ${existing.error.message || existing.error.code}`);
    if ((existing.data || []).length > 0) throw new HttpError(409, 'Setup sudah pernah dilakukan. Silakan login.');

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error || !data.user) throw new HttpError(400, translateAuthError(error?.message || 'Gagal membuat akun.'));

    const ins = await admin.from('app_accounts').insert({
      auth_user_id: data.user.id,
      app_user_id: appUserId,
      email,
      full_name: fullName,
      role: 'ADMIN', // Update 3 Des 2026: akun pertama = ADMIN (pengelola Daftar Pengguna)
      is_active: true,
    });
    if (ins.error) {
      await admin.auth.admin.deleteUser(data.user.id);
      throw new HttpError(500, ins.error.message);
    }
    return Response.json({ ok: true, app_user_id: appUserId });
  } catch (err) {
    return jsonError(err);
  }
}
