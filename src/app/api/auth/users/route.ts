import {
  APP_ROLES,
  HttpError,
  getAdminClient,
  getCaller,
  jsonError,
  translateAuthError,
  validEmail,
  type AppRole,
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

/** GET /api/auth/users -> daftar akun login (OWNER). */
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req);
    if (caller.role !== 'OWNER') throw new HttpError(403, 'Khusus OWNER.');
    const { data, error } = await getAdminClient().from('app_accounts').select('*').order('created_at');
    if (error) throw new HttpError(500, error.message);
    return Response.json({ accounts: data });
  } catch (err) {
    return jsonError(err);
  }
}

/**
 * POST /api/auth/users { action, ... } — khusus OWNER.
 *  create       : { app_user_id, email, password, full_name, role }
 *  update       : { app_user_id, role?, is_active?, full_name?, email? }
 *  set_password : { app_user_id, password }
 *  delete       : { app_user_id }
 */
export async function POST(req: Request) {
  try {
    const caller = await getCaller(req);
    if (caller.role !== 'OWNER') throw new HttpError(403, 'Khusus OWNER.');
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || '');
    const appUserId = String(body.app_user_id || '').trim();
    if (!appUserId) throw new HttpError(400, 'app_user_id wajib.');
    const admin = getAdminClient();

    const findAccount = async () => {
      const { data } = await admin.from('app_accounts').select('*').eq('app_user_id', appUserId).maybeSingle();
      return data as { auth_user_id: string; role: AppRole; is_active: boolean } | null;
    };
    const activeOwnerCount = async () => {
      const { count } = await admin
        .from('app_accounts')
        .select('auth_user_id', { count: 'exact', head: true })
        .eq('role', 'OWNER')
        .eq('is_active', true);
      return count || 0;
    };

    if (action === 'create') {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const fullName = String(body.full_name || '').trim();
      const role = String(body.role || '') as AppRole;
      if (!validEmail(email)) throw new HttpError(400, 'Format email tidak valid.');
      if (password.length < 6) throw new HttpError(400, 'Password minimal 6 karakter.');
      if (!APP_ROLES.includes(role)) throw new HttpError(400, 'Role tidak valid.');
      if (await findAccount()) throw new HttpError(409, 'Pengguna ini sudah punya akun login.');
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
        role,
        is_active: true,
      });
      if (ins.error) {
        await admin.auth.admin.deleteUser(data.user.id);
        throw new HttpError(500, ins.error.message);
      }
      return Response.json({ ok: true });
    }

    const acc = await findAccount();
    if (!acc) throw new HttpError(404, 'Pengguna ini belum punya akun login.');
    const isSelf = acc.auth_user_id === caller.auth_user_id;

    if (action === 'update') {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.role !== undefined) {
        const role = String(body.role) as AppRole;
        if (!APP_ROLES.includes(role)) throw new HttpError(400, 'Role tidak valid.');
        if (acc.role === 'OWNER' && role !== 'OWNER' && acc.is_active && (await activeOwnerCount()) <= 1) {
          throw new HttpError(400, 'Minimal harus ada 1 OWNER aktif.');
        }
        patch.role = role;
      }
      if (body.is_active !== undefined) {
        const active = Boolean(body.is_active);
        if (!active && isSelf) throw new HttpError(400, 'Tidak dapat menonaktifkan akun sendiri.');
        if (!active && acc.role === 'OWNER' && (await activeOwnerCount()) <= 1) throw new HttpError(400, 'Minimal harus ada 1 OWNER aktif.');
        patch.is_active = active;
        await admin.auth.admin.updateUserById(acc.auth_user_id, { ban_duration: active ? 'none' : '876000h' });
      }
      if (body.full_name !== undefined) patch.full_name = String(body.full_name).trim();
      if (body.email !== undefined) {
        const email = String(body.email).trim().toLowerCase();
        if (!validEmail(email)) throw new HttpError(400, 'Format email tidak valid.');
        const { error } = await admin.auth.admin.updateUserById(acc.auth_user_id, { email, email_confirm: true });
        if (error) throw new HttpError(400, translateAuthError(error.message));
        patch.email = email;
      }
      const { error } = await admin.from('app_accounts').update(patch).eq('app_user_id', appUserId);
      if (error) throw new HttpError(500, error.message);
      return Response.json({ ok: true });
    }

    if (action === 'set_password') {
      const password = String(body.password || '');
      if (password.length < 6) throw new HttpError(400, 'Password minimal 6 karakter.');
      const { error } = await admin.auth.admin.updateUserById(acc.auth_user_id, { password });
      if (error) throw new HttpError(400, translateAuthError(error.message));
      return Response.json({ ok: true });
    }

    if (action === 'delete') {
      if (isSelf) throw new HttpError(400, 'Tidak dapat menghapus akun sendiri.');
      if (acc.role === 'OWNER' && acc.is_active && (await activeOwnerCount()) <= 1) throw new HttpError(400, 'Minimal harus ada 1 OWNER aktif.');
      const { error } = await admin.auth.admin.deleteUser(acc.auth_user_id);
      if (error) throw new HttpError(500, error.message);
      return Response.json({ ok: true });
    }

    throw new HttpError(400, 'Aksi tidak dikenal.');
  } catch (err) {
    return jsonError(err);
  }
}
