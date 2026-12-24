/**
 * Uji migrasi UpahKu di Postgres SEMENTARA (`npm run test:upahku-db`). Tidak pernah menyentuh Supabase:
 * uji ini membuat server sendiri di folder sementara, lalu menghapusnya. Dilewati bila Postgres tidak terpasang.
 * Lokasi program bisa diatur lewat PG_BIN.
 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const akar = '/usr/lib/postgresql';
const BIN = process.env.PG_BIN || (existsSync(akar) ? join(akar, readdirSync(akar).sort((a, b) => b - a)[0], 'bin') : '');
const lewati = BIN && existsSync(join(BIN, 'initdb')) ? false : 'Postgres tidak terpasang';
const root = process.getuid?.() === 0; // Postgres menolak berjalan sebagai root
const PORT = String(55000 + (process.pid % 5000));
let dir;

const server = (prog, args) =>
  root ? execFileSync('runuser', ['-u', 'postgres', '--', join(BIN, prog), ...args], { stdio: 'pipe' }) : execFileSync(join(BIN, prog), args, { stdio: 'pipe' });
const ARG = () => ['-h', dir, '-p', PORT, '-U', 'postgres', '-d', 'postgres', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'];
const sql = (q) => execFileSync('psql', [...ARG(), '-c', q], { encoding: 'utf8', stdio: 'pipe' }).trim();
const berkas = (f) => execFileSync('psql', [...ARG(), '-f', resolve('supabase', f)], { encoding: 'utf8', stdio: 'pipe' });

const AKUN = { owner1: 1, owner2: 2, admin: 3, mandor: 4, gudang: 5, rab: 6, kasku: 7, nonaktif: 8 };
const uid = (n) => `00000000-0000-0000-0000-00000000000${n}`;
const [YONO, BUDI, AGUS] = ['a', 'b', 'c'].map((x) => `${x.repeat(8)}-0000-4000-8000-000000000000`);
const sebagai = (siapa, q) => `BEGIN; SET LOCAL ROLE ${siapa === 'anon' ? 'anon' : 'authenticated'}; SET LOCAL "request.jwt.claim.sub" = '${siapa === 'anon' ? '' : uid(AKUN[siapa])}'; ${q}; COMMIT;`;
const pakai = (siapa, q) => sql(sebagai(siapa, q));
const pakaiAsync = (siapa, q) => new Promise((ok, gagal) => execFile('psql', [...ARG(), '-c', sebagai(siapa, q)], (e, out, err) => (e ? gagal(new Error(err)) : ok(out.trim()))));
const ditolak = (siapa, q, pola) => assert.throws(() => pakai(siapa, q), (e) => pola.test(String(e.stderr)), `${siapa}: ${q}`);

const kirim = (proyek, tanggal, sesi, baris) =>
  `SELECT coalesce(json_agg(r), '[]') FROM public.upahku_simpan_absen('${proyek}', '${tanggal}', '${sesi}', '${JSON.stringify(baris)}') r`;
const simpan = (siapa, ...a) => JSON.parse(pakai(siapa, kirim(...a)));
const satu = (siapa, proyek, tanggal, sesi, tukang_id, status, dasar = null) => simpan(siapa, proyek, tanggal, sesi, [{ tukang_id, status, dasar }])[0];

before(() => {
  if (lewati) return;
  dir = mkdtempSync(join(tmpdir(), 'upahku-'));
  if (root) execFileSync('chown', ['postgres', dir]);
  else chmodSync(dir, 0o700);
  server('initdb', ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-sync']);
  server('pg_ctl', ['-D', join(dir, 'data'), '-w', '-l', join(dir, 'log'), '-o', `-p ${PORT} -k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
  // Tiruan bagian Supabase yang dipakai migrasi, termasuk hak bawaan yang longgar untuk tabel dan fungsi baru
  sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users (id UUID PRIMARY KEY, email TEXT);
    CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', TRUE), '')::UUID $$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;`);
  for (const f of ['migration_online1.sql', 'migration_online1_grants.sql', 'migration_role_admin.sql', 'migration_role_staff_rab.sql', 'migration_role_staff_kasku.sql']) berkas(f);
  berkas('migration_upahku1.sql');
  berkas('migration_upahku1.sql'); // aman diulang
  const role = { owner1: 'OWNER', owner2: 'OWNER', admin: 'ADMIN', mandor: 'MANDOR', gudang: 'ADMIN_GUDANG', rab: 'STAFF_RAB', kasku: 'STAFF_KASKU', nonaktif: 'OWNER' };
  for (const [nama, n] of Object.entries(AKUN)) {
    sql(`INSERT INTO auth.users VALUES ('${uid(n)}', '${nama}@contoh.test');
      INSERT INTO public.app_accounts (auth_user_id, app_user_id, email, full_name, role, is_active) VALUES ('${uid(n)}', '${nama}', '${nama}@contoh.test', '${nama}', '${role[nama]}', ${nama !== 'nonaktif'})`);
  }
  sql(`INSERT INTO public.sync_records (table_name, row_id, data, deleted) VALUES
    ('projects', 'renon', '{"project_name":"Renon"}', FALSE), ('projects', 'sanur', '{"project_name":"Sanur"}', FALSE), ('projects', 'lama', '{}', TRUE)`);
  pakai('owner1', `INSERT INTO public.upahku_tukang (id, nama) VALUES ('${YONO}', 'Yono'), ('${BUDI}', 'Budi'), ('${AGUS}', 'Agus')`);
  pakai('owner1', `INSERT INTO public.upahku_tarif (tukang_id, harian, mulai) VALUES ('${YONO}', 180000, '2026-01-01')`);
}, { timeout: 60_000 });

after(() => {
  if (!dir) return;
  try {
    server('pg_ctl', ['-D', join(dir, 'data'), '-m', 'immediate', 'stop']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const uji = (nama, f) => test(nama, { skip: lewati }, f);
const TABEL = ['upahku_keahlian', 'upahku_tukang', 'upahku_tarif', 'upahku_absen', 'upahku_absen_riwayat'];

uji('role selain OWNER dan ADMIN aktif tidak bisa membaca satu baris pun', () => {
  satu('owner1', 'renon', '2026-11-30', 'pagi', YONO, 'hadir');
  sql(`INSERT INTO public.upahku_absen_riwayat (tukang_id, tanggal, sesi, proyek_id, status, dicatat) VALUES ('${YONO}', '2026-11-30', 'pagi', 'x', 'absen', now())`);
  pakai('owner1', `INSERT INTO public.upahku_keahlian (nama) VALUES ('Batu')`);
  for (const t of TABEL) {
    for (const siapa of ['mandor', 'gudang', 'rab', 'kasku', 'nonaktif']) assert.equal(pakai(siapa, `SELECT count(*) FROM public.${t}`), '0', `${siapa} ${t}`);
    ditolak('anon', `SELECT count(*) FROM public.${t}`, /permission denied/);
    for (const siapa of ['owner1', 'admin']) assert.notEqual(pakai(siapa, `SELECT count(*) FROM public.${t}`), '0', `${siapa} ${t}`);
  }
});

uji('role lain tidak bisa menulis, langsung maupun lewat fungsi', () => {
  for (const siapa of ['mandor', 'gudang', 'rab', 'kasku', 'nonaktif']) {
    ditolak(siapa, `INSERT INTO public.upahku_tukang (nama) VALUES ('X')`, /row-level security/);
    ditolak(siapa, kirim('renon', '2026-12-01', 'pagi', [{ tukang_id: YONO, status: 'hadir', dasar: null }]), /Akses ditolak/);
  }
  ditolak('anon', kirim('renon', '2026-12-01', 'pagi', []), /permission denied/);
});

uji('owner pun tidak bisa menghapus, menulis absen langsung, mengubah tarif, atau memalsukan pencatat', () => {
  for (const t of TABEL) ditolak('owner1', `DELETE FROM public.${t}`, /permission denied/);
  ditolak('owner1', `INSERT INTO public.upahku_absen (tukang_id, tanggal, sesi, proyek_id, status) VALUES ('${YONO}', '2026-12-01', 'pagi', 'renon', 'hadir')`, /permission denied/);
  ditolak('owner1', `UPDATE public.upahku_absen SET status = 'absen'`, /permission denied/);
  ditolak('owner1', `UPDATE public.upahku_tarif SET harian = 1`, /permission denied/);
  ditolak('owner1', `UPDATE public.upahku_tukang SET created_by = NULL`, /permission denied/);
  assert.equal(sql(`SELECT created_by = '${uid(1)}' AND updated_by = '${uid(1)}' FROM public.upahku_tukang WHERE id = '${YONO}'`), 't');
});

uji('tarif: satu per tanggal mulai, salah ketik dicoret lalu diganti', () => {
  ditolak('owner2', `INSERT INTO public.upahku_tarif (tukang_id, harian, mulai) VALUES ('${YONO}', 190000, '2026-01-01')`, /upahku_tarif_mulai_unik/);
  pakai('owner2', `UPDATE public.upahku_tarif SET dicoret = '2000-01-01' WHERE tukang_id = '${YONO}'`);
  assert.equal(sql(`SELECT dicoret > now() - interval '1 minute' FROM public.upahku_tarif WHERE tukang_id = '${YONO}'`), 't');
  ditolak('owner2', `UPDATE public.upahku_tarif SET dicoret = NULL WHERE tukang_id = '${YONO}'`, /sudah dicoret/);
  pakai('owner2', `INSERT INTO public.upahku_tarif (tukang_id, harian, mulai) VALUES ('${YONO}', 190000, '2026-01-01')`);
});

uji('F: hadir di Renon pagi, ditolak di Sanur pagi dengan nama proyek dan pencatat, diterima di Sanur siang', () => {
  const T = '2026-12-02';
  assert.equal(satu('owner1', 'renon', T, 'pagi', BUDI, 'hadir').hasil, 'tersimpan');
  const b = satu('owner2', 'sanur', T, 'pagi', BUDI, 'hadir');
  assert.deepEqual([b.hasil, b.proyek_nama, b.oleh, b.status], ['bentrok', 'Renon', 'owner1', 'hadir']);
  assert.equal(satu('owner2', 'sanur', T, 'siang', BUDI, 'hadir').hasil, 'tersimpan');
  assert.equal(sql(`SELECT string_agg(sesi || ' ' || proyek_id, ', ' ORDER BY sesi) FROM public.upahku_absen WHERE tukang_id = '${BUDI}' AND tanggal = '${T}'`), 'pagi renon, siang sanur');
});

uji('hadir mengalahkan absen di proyek lain, dan catatan lamanya tersimpan', () => {
  const T = '2026-12-03';
  satu('owner1', 'renon', T, 'pagi', AGUS, 'absen');
  const b = satu('owner2', 'sanur', T, 'pagi', AGUS, 'hadir');
  assert.deepEqual([b.hasil, b.proyek_id], ['tersimpan', 'sanur']);
  assert.equal(satu('owner1', 'renon', T, 'pagi', AGUS, 'absen').hasil, 'proyek_lain');
  assert.equal(sql(`SELECT proyek_id || ' ' || status || ' ' || (diganti_oleh = '${uid(2)}') FROM public.upahku_absen_riwayat WHERE tukang_id = '${AGUS}' AND tanggal = '${T}'`), 'renon absen true');
});

uji('perubahan owner lain tidak ditimpa diam-diam, kiriman ulang aman', () => {
  const T = '2026-12-04';
  const a = satu('owner1', 'renon', T, 'pagi', YONO, 'hadir');
  const ulang = satu('owner1', 'renon', T, 'pagi', YONO, 'hadir');
  assert.deepEqual([ulang.hasil, ulang.versi], ['tersimpan', a.versi]);
  assert.equal(satu('owner2', 'renon', T, 'pagi', YONO, 'absen').hasil, 'berubah'); // layarnya belum memuat catatan owner1
  const b = satu('owner2', 'renon', T, 'pagi', YONO, 'absen', a.versi);
  assert.deepEqual([b.hasil, b.status], ['tersimpan', 'absen']);
  assert.equal(satu('owner1', 'renon', T, 'pagi', YONO, null, a.versi).hasil, 'berubah');
  assert.equal(satu('owner1', 'renon', T, 'pagi', YONO, null, b.versi).hasil, 'tersimpan');
  assert.equal(sql(`SELECT count(*) FROM public.upahku_absen WHERE tukang_id = '${YONO}' AND tanggal = '${T}'`), '0');
  assert.equal(satu('owner2', 'renon', T, 'pagi', YONO, 'hadir', b.versi).hasil, 'berubah'); // sudah dikosongkan
});

uji('dua owner menyimpan bersamaan: hanya satu yang tersimpan per tukang, tanpa macet', async () => {
  const baris = [YONO, BUDI, AGUS].map((tukang_id) => ({ tukang_id, status: 'hadir', dasar: null }));
  for (let hari = 10; hari < 20; hari++) {
    const T = `2026-11-${hari}`;
    const r = (await Promise.all([
      pakaiAsync('owner1', kirim('renon', T, 'pagi', baris)),
      pakaiAsync('owner2', kirim('sanur', T, 'pagi', [...baris].reverse())),
    ])).flatMap((x) => JSON.parse(x));
    for (const { tukang_id } of baris) {
      const h = r.filter((x) => x.tukang_id === tukang_id);
      assert.deepEqual(h.map((x) => x.hasil).sort(), ['bentrok', 'tersimpan']);
      assert.equal(h[0].proyek_id, h[1].proyek_id);
    }
  }
});

uji('isian yang salah ditolak seluruhnya', () => {
  const ok = [{ tukang_id: YONO, status: 'hadir', dasar: null }];
  const besok = sql(`SELECT (now() AT TIME ZONE 'Asia/Makassar')::DATE + 1`);
  ditolak('owner1', kirim('renon', besok, 'pagi', ok), /belum tiba/);
  ditolak('owner1', kirim('lama', '2026-12-05', 'pagi', ok), /Proyek tidak ditemukan/);
  ditolak('owner1', kirim('renon', '2026-12-05', 'malam', ok), /pagi atau siang/);
  ditolak('owner1', kirim('renon', '2026-12-05', 'pagi', [...ok, { tukang_id: BUDI, status: 'sakit' }]), /tidak terbaca/);
  assert.equal(sql(`SELECT count(*) FROM public.upahku_absen WHERE tanggal = '2026-12-05'`), '0');
});
