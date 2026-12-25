/** Uji migrasi UpahKu tahap 2 di Postgres sementara: kunci periode, kasbon, dan pembayaran (`npm run test:upahku-db`). */
import assert from 'node:assert/strict';
import { AGUS, BUDI, YONO, ditolak, kirim, pakai, pakaiAsync, pasang, satu, sql, uid, uji } from './upahku-db-alat.mjs';
import { hitungUpah } from '../src/lib/upahku/hitung.ts';

pasang('migration_upahku1.sql', 'migration_upahku2.sql');

const hari = (n) => new Date(Date.parse('2026-11-01T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
const P1 = [hari(0), hari(13)];
const P2 = [hari(14), hari(27)];
const isi = (proyek, tukang, dari, jumlah, status = 'hadir') => {
  for (let n = 0; n < jumlah; n++) assert.equal(satu('owner1', proyek, hari(dari + (n >> 1)), n % 2 ? 'siang' : 'pagi', tukang, status).hasil, 'tersimpan');
};
const tambah = (tukang, proyek, tanggal, jenis, nominal) =>
  pakai('owner1', `INSERT INTO public.upahku_tambahan (tukang_id, proyek_id, tanggal, jenis, nominal, keterangan) VALUES ('${tukang}', ${proyek ? `'${proyek}'` : 'NULL'}, '${tanggal}', '${jenis}', ${nominal}, 'uji')`);
const qKasbon = (tukang, nominal, dilihat, tanggal = hari(3)) => `SELECT public.upahku_catat_kasbon('${tukang}', '${tanggal}', ${nominal}, '', ${dilihat})`;
const qBayar = (tukang, [mulai, selesai], potong, penuh, kasbon) =>
  `SELECT json_agg(r) FROM public.upahku_tandai_dibayar('${tukang}', '${mulai}', '${selesai}', ${potong}, ${penuh}, ${kasbon}) r`;
const bayar = (siapa, ...a) => JSON.parse(pakai(siapa, qBayar(...a)))[0];
const TABEL = ['upahku_borongan', 'upahku_borongan_anggota', 'upahku_borongan_riwayat', 'upahku_kasbon', 'upahku_tambahan', 'upahku_periode', 'upahku_bayar'];

uji('A: Yono 8 sesi Renon, 4 sesi Sanur, lembur 360.000, kasbon 100.000', () => {
  isi('renon', YONO, 0, 8);
  isi('sanur', YONO, 4, 4);
  tambah(YONO, 'renon', hari(1), 'lembur', 360000);
  pakai('owner1', qKasbon(YONO, 100000, 0));
  ditolak('owner1', qBayar(YONO, P1, 100000, 1440000, 0), /baru saja berubah/); // layar belum melihat kasbonnya
  ditolak('owner1', qBayar(YONO, P1, 100001, 1440000, 100000), /paling banyak Rp\. 100\.000/);
  const b = bayar('owner1', YONO, P1, 100000, 1440000, 100000);
  assert.deepEqual([b.upah_penuh, b.potongan_kasbon, b.isi_amplop, b.baru], [1440000, 100000, 1340000, true]);
  const r = JSON.parse(sql(`SELECT rincian FROM public.upahku_bayar WHERE id = '${b.bayar_id}'`));
  assert.deepEqual(r.proyek.map((p) => [p.proyek_nama, p.sesi, p.harian, p.lembur, p.jumlah]), [['Renon', 8, 720000, 360000, 1080000], ['Sanur', 4, 360000, 0, 360000]]);
  assert.deepEqual(r.tarif, [{ proyek_id: 'renon', tarif: 180000, sesi: 8 }, { proyek_id: 'sanur', tarif: 180000, sesi: 4 }]);
});

uji('ditekan dua kali, juga oleh owner lain, tetap satu pembayaran', async () => {
  const b = bayar('owner2', YONO, P1, 0, 1, 1);
  assert.deepEqual([b.baru, b.isi_amplop], [false, 1340000]);
  pakai('owner1', `INSERT INTO public.upahku_tarif (tukang_id, harian, mulai) VALUES ('${BUDI}', 180000, '2026-01-01'), ('${AGUS}', 180000, '2026-01-01')`);
  isi('renon', BUDI, 0, 10);
  const r = (await Promise.all(['owner1', 'owner2', 'admin'].map((s) => pakaiAsync(s, qBayar(BUDI, P1, 0, 900000, 0))))).map((x) => JSON.parse(x)[0]);
  assert.equal(r.filter((x) => x.baru).length, 1);
  assert.equal(new Set(r.map((x) => x.bayar_id)).size, 1);
  assert.equal(sql(`SELECT count(*) FROM public.upahku_bayar WHERE tukang_id = '${BUDI}'`), '1');
});

uji('periode terbayar terkunci: absen, tambahan, dan tarif', () => {
  const lama = satu('owner1', 'renon', hari(0), 'pagi', YONO, 'hadir'); // kiriman ulang yang sama tetap aman
  assert.equal(lama.hasil, 'tersimpan');
  assert.equal(satu('owner1', 'renon', hari(0), 'pagi', YONO, 'absen', lama.versi).hasil, 'terkunci');
  assert.equal(satu('owner1', 'renon', hari(9), 'pagi', YONO, 'hadir').hasil, 'terkunci');
  assert.equal(satu('owner1', 'renon', hari(9), 'pagi', AGUS, 'absen').hasil, 'tersimpan'); // tukang lain tidak ikut terkunci
  assert.throws(() => sql(`UPDATE public.upahku_absen SET status = 'absen' WHERE tukang_id = '${YONO}'`), /terkunci/);
  assert.throws(() => sql(`DELETE FROM public.upahku_absen WHERE tukang_id = '${YONO}'`), /terkunci/);
  assert.throws(() => tambah(YONO, 'renon', hari(2), 'lembur', 1000), /terkunci/);
  ditolak('owner1', `UPDATE public.upahku_tambahan SET dicoret = now() WHERE tukang_id = '${YONO}'`, /terkunci/);
  ditolak('owner1', `INSERT INTO public.upahku_tarif (tukang_id, harian, mulai) VALUES ('${YONO}', 200000, '${hari(5)}')`, /sudah dibayar/);
  ditolak('owner1', `INSERT INTO public.upahku_tarif (tukang_id, harian, mulai) VALUES ('${YONO}', 200000, '2026-02-01')`, /sudah dibayar/);
  ditolak('owner1', `UPDATE public.upahku_tarif SET dicoret = now() WHERE tukang_id = '${YONO}'`, /sudah dibayar/);
  pakai('owner1', `INSERT INTO public.upahku_tarif (tukang_id, harian, mulai) VALUES ('${YONO}', 200000, '${P2[0]}')`);
  for (const t of TABEL) ditolak('owner1', `DELETE FROM public.${t}`, /permission denied/);
  ditolak('owner1', `UPDATE public.upahku_bayar SET upah_penuh = 1`, /permission denied/);
  ditolak('owner1', `INSERT INTO public.upahku_kasbon (tukang_id, tanggal, nominal) VALUES ('${YONO}', '${hari(1)}', 5)`, /permission denied/);
});

uji('D: kasbon 700.000 lebih besar dari upah, amplop 0, sisanya terbawa', () => {
  isi('renon', AGUS, 0, 5);
  pakai('owner1', qKasbon(AGUS, 700000, 0));
  assert.equal(bayar('owner1', AGUS, P1, 450000, 450000, 700000).isi_amplop, 0);
  assert.equal(sql(`SELECT public.upahku_sisa_kasbon('${AGUS}')`), '250000');
});

uji('dua owner mencatat kasbon yang sama: yang kedua ditahan', async () => {
  const r = await Promise.allSettled(['owner1', 'owner2'].map((s) => pakaiAsync(s, qKasbon(BUDI, 50000, 0, hari(20)))));
  assert.deepEqual(r.map((x) => x.status).sort(), ['fulfilled', 'rejected']);
  assert.match(String(r.find((x) => x.status === 'rejected').reason), /baru saja berubah menjadi Rp\. 50\.000/);
});

uji('coret kasbon: wajib beralasan, bisa dibatalkan, dan tidak untuk yang sudah dipotong', () => {
  const id = (t) => sql(`SELECT id FROM public.upahku_kasbon WHERE tukang_id = '${t}' LIMIT 1`);
  ditolak('owner1', `SELECT public.upahku_coret_kasbon('${id(BUDI)}', ' ')`, /alasan/);
  pakai('owner1', `SELECT public.upahku_coret_kasbon('${id(BUDI)}', 'salah orang')`);
  assert.equal(sql(`SELECT public.upahku_sisa_kasbon('${BUDI}') || ' ' || (SELECT dicoret_oleh = '${uid(1)}' FROM public.upahku_kasbon WHERE id = '${id(BUDI)}')`), '0 true');
  pakai('owner2', `SELECT public.upahku_batal_coret_kasbon('${id(BUDI)}')`);
  assert.equal(sql(`SELECT public.upahku_sisa_kasbon('${BUDI}')`), '50000');
  ditolak('owner1', `SELECT public.upahku_coret_kasbon('${id(AGUS)}', 'salah')`, /sudah ikut dipotong/);
});

uji('E: tarif naik di tengah periode, dan hitungan database sama dengan layar', () => {
  // 180.000 lalu 200.000, dengan angka ganjil supaya pembulatan ikut diuji
  pakai('owner1', `INSERT INTO public.upahku_tarif (tukang_id, harian, mulai) VALUES ('${BUDI}', 200001, '${hari(16)}')`);
  isi('renon', BUDI, 14, 4);
  isi('sanur', BUDI, 16, 3);
  tambah(BUDI, null, hari(20), 'bonus', 150000);
  tambah(BUDI, 'sanur', hari(20), 'penyesuaian', -80000);
  const baca = (t, kolom, tabel) => JSON.parse(sql(`SELECT coalesce(json_agg(x), '[]') FROM (SELECT ${kolom} FROM public.${tabel} WHERE tukang_id = '${t}') x`));
  const u = hitungUpah({
    tukangId: BUDI,
    periode: { mulai: P2[0], selesai: P2[1] },
    absen: baca(BUDI, '*', 'upahku_absen'),
    tarif: baca(BUDI, '*', 'upahku_tarif'),
    tambahan: baca(BUDI, '*', 'upahku_tambahan'),
    sisaKasbon: 50000,
  });
  assert.equal(u.upahPenuh, 360000 + 300002 + 150000 - 80000);
  const b = bayar('owner1', BUDI, P2, u.potongKasbon, u.upahPenuh, 50000);
  assert.equal(b.isi_amplop, u.isiAmplop);
  assert.equal(sql(`SELECT sum((p->>'jumlah')::BIGINT) = upah_penuh FROM public.upahku_bayar, jsonb_array_elements(rincian->'proyek') p WHERE id = '${b.bayar_id}' GROUP BY upah_penuh`), 't');
});

uji('pembayaran ditolak: tanpa tarif, upah minus, tanpa catatan, periode salah atau belum selesai', () => {
  const X = 'dddddddd-0000-4000-8000-000000000000';
  pakai('owner1', `INSERT INTO public.upahku_tukang (id, nama) VALUES ('${X}', 'Nyoman')`);
  ditolak('owner1', qBayar(X, P1, 0, 0, 0), /tidak punya catatan/);
  isi('renon', X, 0, 2);
  ditolak('owner1', qBayar(X, P1, 0, 0, 0), /Tarif harian Nyoman belum ada untuk 2 sesi/);
  pakai('owner1', `INSERT INTO public.upahku_tarif (tukang_id, harian, mulai) VALUES ('${X}', 100000, '2026-01-01')`);
  tambah(X, 'renon', hari(1), 'penyesuaian', -150000);
  ditolak('owner1', qBayar(X, P1, 0, -50000, 0), /minus Rp\. 50\.000/);
  ditolak('owner1', qBayar(YONO, [hari(1), hari(14)], 0, 1260000, 0), /bertumpuk/);
  ditolak('owner1', qBayar(X, [hari(0), hari(12)], 0, 0, 0), /14 hari/);
  const besok = sql(`SELECT (now() AT TIME ZONE 'Asia/Makassar')::DATE + 1`);
  ditolak('owner1', qBayar(X, [sql(`SELECT DATE '${besok}' - 13`), besok], 0, 0, 0), /belum selesai/);
  assert.equal(pakai('owner1', `SELECT string_agg(mulai || ' ' || jumlah, ', ') FROM public.upahku_belum_dibayar('2026-12-13')`), `${P1[0]} 1`);
});

uji('absen di proyek borongan otomatis menjadi borongan dan tidak menambah upah', () => {
  const B = 'eeeeeeee-0000-4000-8000-000000000000';
  sql(`INSERT INTO public.upahku_borongan (id, proyek_id, nama, nilai, kepala_id, tgl_mulai) VALUES ('${B}', 'renon', 'Keramik', 4500000, '${YONO}', '${hari(16)}');
    INSERT INTO public.upahku_borongan_anggota VALUES ('${B}', '${YONO}')`);
  isi('renon', YONO, 14, 8); // 4 sesi sebelum mulai, 4 sesudahnya
  isi('sanur', YONO, 18, 2); // proyek lain tetap harian
  assert.equal(sql(`SELECT string_agg(jenis || ' ' || n, ', ' ORDER BY jenis) FROM (SELECT jenis, count(*) n FROM public.upahku_absen WHERE tukang_id = '${YONO}' AND tanggal >= '${P2[0]}' GROUP BY 1) x`), 'borongan 4, harian 6');
  assert.equal(bayar('owner1', YONO, P2, 0, 600000, 0).isi_amplop, 600000);
});

uji('absen yang disimpan bersamaan dengan pembayaran tidak pernah lolos', async () => {
  isi('renon', AGUS, 14, 2);
  const [b, a] = await Promise.allSettled([
    pakaiAsync('owner1', qBayar(AGUS, P2, 180000, 180000, 250000)),
    pakaiAsync('owner2', kirim('renon', hari(20), 'pagi', [{ tukang_id: AGUS, status: 'hadir', dasar: null }])),
  ]);
  const h = JSON.parse(a.value)[0].hasil;
  // Entah absennya terkunci, atau pembayarannya ditahan karena hitungannya berubah
  assert.ok((b.status === 'fulfilled' && h === 'terkunci') || (b.status === 'rejected' && h === 'tersimpan'), `${b.status} ${h}`);
});

uji('role selain OWNER dan ADMIN tidak bisa membaca atau memakai apa pun', () => {
  for (const siapa of ['mandor', 'gudang', 'rab', 'kasku', 'nonaktif']) {
    for (const t of TABEL) assert.equal(pakai(siapa, `SELECT count(*) FROM public.${t}`), '0', `${siapa} ${t}`);
    for (const q of [qKasbon(YONO, 1, 0), qBayar(YONO, P1, 0, 0, 0), `SELECT public.upahku_coret_kasbon('${YONO}', 'x')`]) ditolak(siapa, q, /Akses ditolak/);
    ditolak(siapa, `INSERT INTO public.upahku_tambahan (tukang_id, tanggal, jenis, nominal, keterangan) VALUES ('${YONO}', '2026-12-24', 'bonus', 1, 'x')`, /row-level security/);
    assert.equal(pakai(siapa, 'SELECT count(*) FROM public.upahku_pencatat()'), '0');
  }
  for (const t of TABEL) ditolak('anon', `SELECT count(*) FROM public.${t}`, /permission denied/);
  ditolak('anon', qBayar(YONO, P1, 0, 0, 0), /permission denied/);
  for (const f of [`upahku_sisa_kasbon('${YONO}')`, `upahku_kunci_tukang('${YONO}')`, `upahku_atur_coret_kasbon('${YONO}', TRUE, 'x')`]) ditolak('owner1', `SELECT public.${f}`, /permission denied/);
  assert.equal(pakai('owner1', `SELECT nama FROM public.upahku_pencatat() WHERE id = '${uid(1)}'`), 'owner1');
});
