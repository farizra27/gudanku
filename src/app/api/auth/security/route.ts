import { isOwnerLike } from '@/lib/roles';
import { normalizeAnswer } from '@/lib/securityAnswer';
import {
  HttpError,
  getAdminClient,
  getCaller,
  jsonError,
  updateOwnPassword,
  verifyPassword,
  type AppAccountRow,
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

const MAX_LEN = 200;

/** Panggil fungsi gk_keamanan_* (supabase/migration_keamanan.sql), yang hanya bisa dijalankan server. */
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getAdminClient().rpc(`gk_keamanan_${fn}`, args);
  if (error?.code === 'PGRST202') {
    throw new HttpError(503, 'Fitur ini menunggu pembaruan database. Hubungi Admin.');
  }
  if (error) {
    console.error(`[GudanKu] gk_keamanan_${fn} gagal:`, error.code, error.message);
    throw new HttpError(500, 'Server gagal memproses keamanan akun. Coba lagi.');
  }
  return data as T;
}

function text(value: unknown, label: string): string {
  const s = String(value ?? '').trim();
  if (!s) throw new HttpError(400, `${label} wajib diisi.`);
  if (s.length > MAX_LEN) throw new HttpError(400, `${label} maksimal ${MAX_LEN} karakter.`);
  return s;
}

/**
 * Password lama + satu jawaban pertanyaan keamanan (bila sudah diatur). Percobaan dicatat sebelum diperiksa,
 * dan pesan gagal sengaja tidak menyebut mana yang salah.
 */
async function verifyCaller(caller: AppAccountRow, body: Record<string, unknown>) {
  const oldPassword = String(body.old_password || '');
  if (!oldPassword) throw new HttpError(400, 'Kata sandi lama wajib diisi.');
  const uid = caller.auth_user_id;
  const [attempt] = await rpc<{ sisa: number; tunggu: number }[]>('coba', { p_uid: uid });
  const minutes = Math.ceil(attempt.tunggu / 60);
  if (attempt.sisa < 0) throw new HttpError(429, `Terlalu banyak percobaan. Coba lagi ${minutes} menit lagi.`);

  const answer = await rpc<string>('cocok', {
    p_uid: uid,
    p_nomor: Number(body.question_no) || null,
    p_jawaban: normalizeAnswer(String(body.answer || '')).slice(0, MAX_LEN),
  });
  if (answer === 'kurang') throw new HttpError(400, 'Jawab pertanyaan keamanan dulu. Bila pertanyaannya tidak tampil, sinkronkan lalu coba lagi.');
  const passwordOk = await verifyPassword(caller.email, oldPassword);
  if (!passwordOk || answer === 'salah') {
    const what = answer === 'tidak_perlu' ? 'Kata sandi lama salah.' : 'Kata sandi lama atau jawaban pertanyaan keamanan salah.';
    throw new HttpError(403, `${what} ${attempt.sisa > 0 ? `Sisa ${attempt.sisa} percobaan.` : `Coba lagi ${minutes} menit lagi.`}`);
  }
  await rpc('lolos', { p_uid: uid });
}

/**
 * POST /api/auth/security { action, ... } — keamanan akun sendiri; jawaban hanya dicocokkan di server.
 *  save_questions  : { q1, a1, q2, a2 } + { old_password, question_no, answer } bila sudah pernah diatur
 *  change_password : { new_password, old_password, question_no?, answer? }
 *  reset_questions : { app_user_id } (OWNER / ADMIN, untuk pengguna lain)
 */
export async function POST(req: Request) {
  try {
    const caller = await getCaller(req);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const uid = caller.auth_user_id;

    if (body.action === 'save_questions') {
      const q1 = text(body.q1, 'Pertanyaan 1');
      const q2 = text(body.q2, 'Pertanyaan 2');
      const a1 = normalizeAnswer(text(body.a1, 'Jawaban 1'));
      const a2 = normalizeAnswer(text(body.a2, 'Jawaban 2'));
      if (normalizeAnswer(q1) === normalizeAnswer(q2)) throw new HttpError(400, 'Pertanyaan 1 dan 2 harus berbeda.');
      const replace = await rpc<boolean>('sudah_diatur', { p_uid: uid });
      if (replace) await verifyCaller(caller, body);
      const saved = await rpc<boolean>('simpan', { p_uid: uid, p_t1: q1, p_j1: a1, p_t2: q2, p_j2: a2, p_ganti: replace });
      if (!saved) throw new HttpError(409, 'Pertanyaan keamanan baru saja diatur dari perangkat lain.');
      return Response.json({ ok: true });
    }

    if (body.action === 'change_password') {
      const password = String(body.new_password || '');
      if (password.length < 6) throw new HttpError(400, 'Kata sandi baru minimal 6 karakter.');
      await verifyCaller(caller, body);
      await updateOwnPassword(req, String(body.old_password), password);
      return Response.json({ ok: true });
    }

    if (body.action === 'reset_questions') {
      if (!isOwnerLike(caller.role)) throw new HttpError(403, 'Khusus Owner / Admin.');
      const target = String(body.app_user_id || '').trim();
      if (!target) throw new HttpError(400, 'app_user_id wajib.');
      if (target === caller.app_user_id) throw new HttpError(400, 'Pertanyaan keamanan sendiri hanya bisa di-reset oleh Owner / Admin lain.');
      const { data, error } = await getAdminClient().from('app_accounts').select('auth_user_id').eq('app_user_id', target).maybeSingle();
      if (error) throw new HttpError(500, error.message);
      if (!data) throw new HttpError(404, 'Pengguna ini belum punya akun login.');
      await rpc('hapus', { p_uid: data.auth_user_id });
      return Response.json({ ok: true });
    }

    throw new HttpError(400, 'Aksi tidak dikenal.');
  } catch (err) {
    return jsonError(err);
  }
}
