import { HttpError, getAdminClient, getAnonServerClient, getCaller, jsonError } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

/** POST /api/auth/verify-owner { password } -> cek password salah satu OWNER / ADMIN aktif (konfirmasi OWNER di HP admin). */
export async function POST(req: Request) {
  try {
    await getCaller(req);
    const { password } = (await req.json().catch(() => ({}))) as { password?: string };
    if (!password) throw new HttpError(400, 'Isi password OWNER.');
    const { data: owners } = await getAdminClient()
      .from('app_accounts')
      .select('email')
      .in('role', ['OWNER', 'ADMIN'])
      .eq('is_active', true);
    for (const o of owners || []) {
      const anon = getAnonServerClient();
      const { data, error } = await anon.auth.signInWithPassword({ email: o.email, password });
      if (!error && data.session) {
        await anon.auth.signOut().catch(() => undefined);
        return Response.json({ ok: true });
      }
    }
    return Response.json({ ok: false });
  } catch (err) {
    return jsonError(err);
  }
}
