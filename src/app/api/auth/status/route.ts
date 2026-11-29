import { envProblems, getAdminClient, jsonError, serverConfigStatus } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

/** GET /api/auth/status -> apakah server siap & apakah sudah ada akun (untuk layar Setup pertama). */
export async function GET() {
  try {
    const cfg = serverConfigStatus();
    const problems = envProblems();
    if (problems.length > 0) {
      return Response.json(
        { ...cfg, hasAccounts: false, error: `Environment Variables di Vercel perlu diperbaiki: ${problems.join(' ')} Setelah diubah, lakukan Redeploy.` },
        { status: 503 }
      );
    }
    const { data, error, status } = await getAdminClient().from('app_accounts').select('auth_user_id').limit(1);
    if (error) {
      const detail = [error.code, error.message, `HTTP ${status}`].filter(Boolean).join(' / ');
      const missing = error.code === 'PGRST205' || error.code === '42P01' || /could not find the table|does not exist/i.test(error.message || '');
      const badKey = status === 401 || /invalid api key|jwt/i.test(error.message || '');
      const hint = missing
        ? 'Tabel app_accounts tidak ditemukan di proyek Supabase ini. Pastikan migration_online1.sql dijalankan di proyek yang sama dengan NEXT_PUBLIC_SUPABASE_URL (SQL Editor, sumber "Primary Database").'
        : badKey
        ? 'Kunci Supabase ditolak. Periksa SUPABASE_SERVICE_ROLE_KEY (Secret key) dan NEXT_PUBLIC_SUPABASE_URL milik proyek yang sama, lalu Redeploy.'
        : 'Server tidak bisa membaca tabel app_accounts.';
      return Response.json({ ...cfg, hasAccounts: false, error: `${hint} (Detail: ${detail})` }, { status: 503 });
    }
    return Response.json({ ...cfg, hasAccounts: (data || []).length > 0 });
  } catch (err) {
    return jsonError(err);
  }
}
