/** Uji migration_keamanan.sql di Postgres sementara (`npm run test:keamanan-db`). */
import assert from 'node:assert/strict';
import { berkas, ditolak, pakai, pasang, sql, uid, uji } from './upahku-db-alat.mjs';

pasang('migration_upahku1.sql', 'migration_keamanan.sql');

const OWNER = uid(1);
const MANDOR = uid(4);
const server = (q) => sql(`SET ROLE service_role; ${q}`);
const isi = (u, j1 = 'denpasar', ganti = false) => server(`SELECT public.gk_keamanan_simpan('${u}', 'Kota lahir?', '${j1}', 'Hewan?', 'si belang', ${ganti})`);
const cocok = (u, no, j) => server(`SELECT public.gk_keamanan_cocok('${u}', ${no}, ${j === null ? 'NULL' : `'${j}'`})`);
const coba = (u) => server(`SELECT sisa FROM public.gk_keamanan_coba('${u}')`);
const data = (siapa) => JSON.parse(sql(`SELECT data FROM public.sync_records WHERE table_name = 'users' AND row_id = '${siapa}'`));
const kirimUser = (siapa, d) =>
  pakai(siapa, `INSERT INTO public.sync_records (table_name, row_id, data) VALUES ('users', '${siapa}', '${JSON.stringify(d)}') ON CONFLICT (table_name, row_id) DO UPDATE SET data = EXCLUDED.data`);

uji('jawaban lama dibuang dan semua pengguna harus mengisi ulang', () => {
  sql(`ALTER TABLE public.sync_records DISABLE TRIGGER USER;
    INSERT INTO public.sync_records (table_name, row_id, data, updated_at) VALUES ('users', 'mandor', '{"role":"MANDOR","full_name":"M","security_question_1":"Q","security_answer_1":"rahasia","security_question_2":"R","security_answer_2":"rahasia2","has_set_security_questions":true}', '2026-01-01');
    ALTER TABLE public.sync_records ENABLE TRIGGER USER`);
  berkas('migration_keamanan.sql');
  assert.deepEqual(data('mandor'), { role: 'MANDOR', full_name: 'M', security_question_1: null, security_question_2: null, has_set_security_questions: false });
  assert.equal(sql(`SELECT updated_at > now() - interval '1 minute' FROM public.sync_records WHERE row_id = 'mandor'`), 't');
});

uji('browser tidak bisa mengirim jawaban atau memalsukan tanda sudah diatur', () => {
  kirimUser('mandor', { role: 'MANDOR', security_question_1: 'Q', security_answer_1: 'x', security_answer_2: 'y', has_set_security_questions: true });
  assert.equal(data('mandor').has_set_security_questions, false);
  assert.doesNotMatch(JSON.stringify(data('mandor')), /security_answer/);
  assert.equal(sql(`SELECT updated_by FROM public.sync_records WHERE row_id = 'mandor'`), MANDOR);
});

uji('tabel dan fungsi tertutup untuk semua akun; service_role hanya lewat fungsi', () => {
  isi(OWNER);
  for (const siapa of ['owner1', 'admin', 'mandor', 'anon']) {
    for (const t of ['gk_pertanyaan_keamanan', 'gk_percobaan_keamanan']) ditolak(siapa, `SELECT * FROM public.${t}`, /permission denied/);
    ditolak(siapa, `SELECT public.gk_keamanan_cocok('${OWNER}', 1, 'denpasar')`, /permission denied/);
    ditolak(siapa, `SELECT public.gk_keamanan_lolos('${OWNER}')`, /permission denied/);
    ditolak(siapa, `SELECT public.gk_keamanan_simpan('${OWNER}', 'a', 'a', 'b', 'b', TRUE)`, /permission denied/);
    ditolak(siapa, `SELECT public.gk_keamanan_hapus('${OWNER}')`, /permission denied/);
  }
  assert.throws(() => server('SELECT * FROM public.gk_pertanyaan_keamanan'), /permission denied/);
});

uji('jawaban tersimpan teracak dan dicocokkan per nomor', () => {
  isi(MANDOR);
  assert.match(sql(`SELECT jawaban_1 FROM public.gk_pertanyaan_keamanan WHERE auth_user_id = '${MANDOR}'`), /^\$2a\$10\$/);
  assert.equal(sql('SELECT count(DISTINCT jawaban_1) FROM public.gk_pertanyaan_keamanan'), '2'); // jawaban sama, hash beda
  assert.deepEqual([cocok(MANDOR, 1, 'denpasar'), cocok(MANDOR, 2, 'si belang')], ['benar', 'benar']);
  assert.deepEqual([cocok(MANDOR, 1, 'si belang'), cocok(MANDOR, 2, 'x')], ['salah', 'salah']);
  assert.deepEqual([cocok(MANDOR, 1, null), cocok(MANDOR, 3, 'denpasar'), cocok(MANDOR, 'NULL', 'denpasar')], ['kurang', 'kurang', 'kurang']);
  assert.equal(cocok(uid(5), 1, 'denpasar'), 'tidak_perlu');
  const d = data('mandor');
  assert.deepEqual([d.security_question_1, d.security_question_2, d.has_set_security_questions], ['Kota lahir?', 'Hewan?', true]);
});

uji('kiriman lama dari perangkat lain tidak menghapus pertanyaan yang sudah diatur', () => {
  kirimUser('mandor', { role: 'MANDOR', has_set_security_questions: false });
  assert.equal(data('mandor').has_set_security_questions, true);
  assert.equal(data('mandor').security_question_1, 'Kota lahir?');
});

uji('yang sudah diatur tidak bisa ditimpa tanpa izin ganti', () => {
  assert.equal(isi(MANDOR, 'gianyar'), 'f');
  assert.equal(cocok(MANDOR, 1, 'denpasar'), 'benar');
  assert.equal(isi(MANDOR, 'gianyar', true), 't');
  assert.equal(cocok(MANDOR, 1, 'gianyar'), 'benar');
});

uji('5 percobaan per 15 menit, terpisah per akun', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(() => coba(MANDOR)), ['4', '3', '2', '1', '0', '-1', '-1']);
  assert.equal(coba(OWNER), '4');
  sql(`UPDATE public.gk_percobaan_keamanan SET mulai = now() - interval '14 minutes' WHERE auth_user_id = '${MANDOR}'`);
  assert.equal(coba(MANDOR), '-1');
  sql(`UPDATE public.gk_percobaan_keamanan SET mulai = now() - interval '15 minutes' WHERE auth_user_id = '${MANDOR}'`);
  assert.equal(coba(MANDOR), '4');
  server(`SELECT public.gk_keamanan_lolos('${MANDOR}')`);
  assert.equal(coba(MANDOR), '4');
});

uji('tidak diminta bila dimatikan Owner, dan bisa di-reset', () => {
  pakai('owner1', `INSERT INTO public.sync_records (table_name, row_id, data) VALUES ('app_settings', 'enable_security_questions', '{"value":false}')`);
  assert.equal(cocok(MANDOR, 1, 'x'), 'tidak_perlu');
  pakai('owner1', `UPDATE public.sync_records SET data = '{"value":true}' WHERE row_id = 'enable_security_questions'`);
  assert.equal(cocok(MANDOR, 1, 'x'), 'salah');
  server(`SELECT public.gk_keamanan_hapus('${MANDOR}')`);
  assert.equal(server(`SELECT public.gk_keamanan_sudah_diatur('${MANDOR}')`), 'f');
  assert.equal(data('mandor').has_set_security_questions, false);
});
