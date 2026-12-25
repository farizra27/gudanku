/** Uji migrasi UpahKu tahap 1 di Postgres sementara (`npm run test:upahku-db`), sendirian maupun sesudah tahap 2 dipasang. */
import assert from 'node:assert/strict';
import { AGUS, BUDI, YONO, ditolak, kirim, pakai, pakaiAsync, pasang, satu, sql, uid, uji } from './upahku-db-alat.mjs';

pasang('migration_upahku1.sql', ...(process.env.UPAHKU_TAHAP2 ? ['migration_upahku2.sql'] : []));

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
