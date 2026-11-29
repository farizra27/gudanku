import { getAdminClient, jsonError, serverConfigStatus } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

/** GET /api/auth/status -> apakah server siap & apakah sudah ada akun (untuk layar Setup pertama). */
export async function GET() {
  try {
    const cfg = serverConfigStatus();
    if (!cfg.online) return Response.json({ ...cfg, hasAccounts: false });
    const { count, error } = await getAdminClient().from('app_accounts').select('auth_user_id', { count: 'exact', head: true });
    if (error) {
      return Response.json(
        { ...cfg, hasAccounts: false, error: `Tabel app_accounts belum ada. Jalankan supabase/migration_online1.sql. (${error.message})` },
        { status: 503 }
      );
    }
    return Response.json({ ...cfg, hasAccounts: (count || 0) > 0 });
  } catch (err) {
    return jsonError(err);
  }
}
