/**
 * Alat uji migrasi UpahKu: Postgres SEMENTARA di folder sementara, dihapus sesudahnya. Tidak pernah menyentuh Supabase.
 * Dilewati bila Postgres tidak terpasang. Lokasi program bisa diatur lewat PG_BIN.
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
export const sql = (q) => execFileSync('psql', [...ARG(), '-c', q], { encoding: 'utf8', stdio: 'pipe' }).trim();
export const berkas = (f) => execFileSync('psql', [...ARG(), '-f', resolve('supabase', f)], { encoding: 'utf8', stdio: 'pipe' });

export const AKUN = { owner1: 1, owner2: 2, admin: 3, mandor: 4, gudang: 5, rab: 6, kasku: 7, nonaktif: 8 };
export const uid = (n) => `00000000-0000-0000-0000-00000000000${n}`;
export const [YONO, BUDI, AGUS] = ['a', 'b', 'c'].map((x) => `${x.repeat(8)}-0000-4000-8000-000000000000`);
const sebagai = (siapa, q) => `BEGIN; SET LOCAL ROLE ${siapa === 'anon' ? 'anon' : 'authenticated'}; SET LOCAL "request.jwt.claim.sub" = '${siapa === 'anon' ? '' : uid(AKUN[siapa])}'; ${q}; COMMIT;`;
export const pakai = (siapa, q) => sql(sebagai(siapa, q));
export const pakaiAsync = (siapa, q) => new Promise((ok, gagal) => execFile('psql', [...ARG(), '-c', sebagai(siapa, q)], (e, out, err) => (e ? gagal(new Error(err)) : ok(out.trim()))));
export const ditolak = (siapa, q, pola) => assert.throws(() => pakai(siapa, q), (e) => pola.test(String(e.stderr)), `${siapa}: ${q}`);

export const kirim = (proyek, tanggal, sesi, baris) =>
  `SELECT coalesce(json_agg(r), '[]') FROM public.upahku_simpan_absen('${proyek}', '${tanggal}', '${sesi}', '${JSON.stringify(baris)}') r`;
export const simpan = (siapa, ...a) => JSON.parse(pakai(siapa, kirim(...a)));
export const satu = (siapa, proyek, tanggal, sesi, tukang_id, status, dasar = null) => simpan(siapa, proyek, tanggal, sesi, [{ tukang_id, status, dasar }])[0];

/** Nyalakan server dan jalankan migrasi UpahKu yang diminta, masing-masing dua kali (harus aman diulang). */
export const pasang = (...migrasi) => {
  before(() => {
    if (lewati) return;
    dir = mkdtempSync(join(tmpdir(), 'upahku-'));
    if (root) execFileSync('chown', ['postgres', dir]);
    else chmodSync(dir, 0o700);
    server('initdb', ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-sync']);
    server('pg_ctl', ['-D', join(dir, 'data'), '-w', '-l', join(dir, 'log'), '-o', `-p ${PORT} -k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    // Tiruan bagian Supabase yang dipakai migrasi, termasuk hak bawaan yang longgar untuk tabel dan fungsi baru
    sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA extensions; CREATE SCHEMA auth; CREATE TABLE auth.users (id UUID PRIMARY KEY, email TEXT);
      CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', TRUE), '')::UUID $$;
      GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;`);
    for (const f of ['migration_online1.sql', 'migration_online1_grants.sql', 'migration_role_admin.sql', 'migration_role_staff_rab.sql', 'migration_role_staff_kasku.sql']) berkas(f);
    for (const f of migrasi) for (let ke = 0; ke < 2; ke++) berkas(f);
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
};

export const uji = (nama, f) => test(nama, { skip: lewati }, f);
