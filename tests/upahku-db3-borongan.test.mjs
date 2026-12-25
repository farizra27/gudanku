/** Uji fungsi borongan di Postgres sementara (`npm run test:upahku-db`). */
import assert from 'node:assert/strict';
import { AGUS, BUDI, YONO, ditolak, kirim, pakai, pakaiAsync, pasang, satu, sql, uji } from './upahku-db-alat.mjs';

pasang('migration_upahku1.sql', 'migration_upahku2.sql', 'migration_upahku3_borongan.sql');

const hari = (n) => new Date(Date.parse('2026-11-01T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
const P1 = [hari(0), hari(13)];
const B = (n) => `eeeeeeee-0000-4000-8000-00000000000${n}`;
const isi = (proyek, tukang, dari, jumlah) => {
  for (let n = 0; n < jumlah; n++) assert.equal(satu('owner1', proyek, hari(dari + (n >> 1)), n % 2 ? 'siang' : 'pagi', tukang, 'hadir').hasil, 'tersimpan');
};
const t = (x) => (x === null ? 'NULL' : `'${x}'`);
const qSimpan = (id, x = {}) => {
  const f = { nama: 'Keramik', proyek: 'renon', nilai: 4500000, mulai: hari(7), tim: [YONO, BUDI], dilihat: null, alasan: null, ...x };
  return `SELECT public.upahku_simpan_borongan('${id}', ${t(f.nama)}, ${t(f.proyek)}, ${f.nilai}, ${t(f.mulai)}, ARRAY[${f.tim.map(t)}]::UUID[], ${f.dilihat ?? 'NULL'}, ${t(f.alasan)})`;
};
const qSelesai = (id, n) => `SELECT public.upahku_selesai_borongan('${id}', '${hari(n)}')`;
const qBuka = (id) => `SELECT public.upahku_buka_borongan('${id}')`;
const qBayar = (id, nilai) => `SELECT json_agg(r) FROM public.upahku_bayar_borongan('${id}', ${nilai}) r`;
const qBatal = (id, alasan = 'desain berubah') => `SELECT public.upahku_batal_borongan('${id}', '${alasan}')`;
const qJenis = (id, tukang, n, sesi, jenis) => `SELECT public.upahku_ubah_jenis_sesi('${id}', '${tukang}', '${hari(n)}', '${sesi}', '${jenis}')`;
const qUpah = (tukang, penuh) => `SELECT json_agg(r) FROM public.upahku_tandai_dibayar('${tukang}', '${P1[0]}', '${P1[1]}', 0, ${penuh}, 0) r`;
const status = (id) => sql(`SELECT status FROM public.upahku_borongan WHERE id = '${id}'`);
/** Jumlah sesi borongan per tukang: Yono, Budi, Agus */
const sesi = (id) => [YONO, BUDI, AGUS].map((x) => Number(sql(`SELECT count(*) FROM public.upahku_absen WHERE borongan_id = '${id}' AND tukang_id = '${x}'`)));
const riwayat = (id) => sql(`SELECT string_agg(kejadian, ' ' ORDER BY id) FROM public.upahku_borongan_riwayat WHERE borongan_id = '${id}'`);

uji('membuat: sesi yang sudah ada ditandai, sesi sebelum mulai dan proyek lain tetap harian', () => {
  pakai('owner1', `INSERT INTO public.upahku_tarif (tukang_id, harian, mulai) VALUES ('${BUDI}', 180000, '2026-01-01')`);
  isi('renon', YONO, 5, 8); // hari 5 sampai 8; 4 sesi sejak hari 7
  isi('sanur', BUDI, 7, 2);
  isi('renon', BUDI, 8, 2);
  isi('renon', AGUS, 7, 2);
  assert.equal(pakai('owner1', qSimpan(B(1))), B(1));
  assert.deepEqual(sesi(B(1)), [4, 2, 0]);
  assert.equal(pakai('owner1', qSimpan(B(1), { nama: 'Kiriman ulang' })), B(1));
  assert.equal(sql(`SELECT count(*) || ' ' || max(nama) FROM public.upahku_borongan`), '1 Keramik');
  isi('renon', YONO, 9, 2); // sesudah dibuat ditandai saat absen disimpan
  assert.deepEqual(sesi(B(1)), [6, 2, 0]);
});

uji('isian yang salah ditolak tanpa meninggalkan apa pun', () => {
  ditolak('owner1', qSimpan(B(2), { tim: [YONO] }), /Yono masih mengerjakan Keramik/);
  ditolak('owner1', qSimpan(B(2), { nama: ' ', tim: [AGUS] }), /nama pekerjaan/);
  ditolak('owner1', qSimpan(B(2), { nilai: 0, tim: [AGUS] }), /nilai borongan/);
  ditolak('owner1', qSimpan(B(2), { tim: [] }), /kepala tim/);
  ditolak('owner1', qSimpan(B(2), { tim: [AGUS, AGUS] }), /kepala tim/);
  ditolak('owner1', qSimpan(B(2), { proyek: 'lama', tim: [AGUS] }), /Proyek tidak ditemukan/);
  assert.equal(status(B(2)), '');
});

uji('tanda per sesi bisa diubah dan tidak tertimpa saat borongan diubah', () => {
  pakai('owner1', qJenis(B(1), YONO, 7, 'pagi', 'harian'));
  assert.deepEqual(sesi(B(1)), [5, 2, 0]);
  ditolak('owner1', qJenis(B(1), YONO, 5, 'pagi', 'borongan'), /baru saja berubah/); // sebelum mulai
  ditolak('owner1', qJenis(B(1), AGUS, 7, 'pagi', 'borongan'), /baru saja berubah/); // bukan anggota
  pakai('owner1', qSimpan(B(1), { tim: [YONO, BUDI, AGUS], dilihat: 4500000 }));
  assert.deepEqual(sesi(B(1)), [5, 2, 2], 'anggota baru ditandai, pilihan harian Yono tetap');
  pakai('owner1', qSimpan(B(1), { tim: [YONO, BUDI], dilihat: 4500000 }));
  assert.deepEqual(sesi(B(1)), [5, 2, 0], 'yang keluar kembali harian');
  pakai('owner1', qSimpan(B(1), { mulai: hari(6), dilihat: 4500000 }));
  assert.deepEqual(sesi(B(1)), [7, 2, 0], 'mulai lebih awal hanya menambah hari 6');
  pakai('owner1', qSimpan(B(1), { dilihat: 4500000 }));
  assert.deepEqual(sesi(B(1)), [5, 2, 0]);
  pakai('owner1', qJenis(B(1), YONO, 7, 'pagi', 'borongan'));
});

uji('nilai: wajib alasan, tercatat, dan tidak menimpa perubahan owner lain', () => {
  ditolak('owner1', qSimpan(B(1), { nilai: 4800000, dilihat: 4500000 }), /alasan/);
  pakai('owner1', qSimpan(B(1), { nilai: 4800000, dilihat: 4500000, alasan: 'tambah plint' }));
  ditolak('owner2', qSimpan(B(1), { nilai: 5000000, dilihat: 4500000, alasan: 'x' }), /baru saja berubah menjadi Rp\. 4\.800\.000/);
  assert.equal(sql(`SELECT nilai_lama || ' ' || nilai_baru || ' ' || alasan FROM public.upahku_borongan_riwayat WHERE kejadian = 'nilai'`), '4500000 4800000 tambah plint');
});

uji('selesai, dibuka lagi, dan sesi sesudah tanggal selesai', () => {
  ditolak('owner1', qBayar(B(1), 4800000), /belum ditandai selesai/);
  ditolak('owner1', qSelesai(B(1), 6), /Tanggal selesai/);
  ditolak('owner1', `SELECT public.upahku_selesai_borongan('${B(1)}', '2099-01-01')`, /Tanggal selesai/);
  pakai('owner1', qSelesai(B(1), 8)); // hari 9 kembali harian
  assert.deepEqual([status(B(1)), ...sesi(B(1))], ['selesai', 4, 2, 0]);
  pakai('owner1', qSimpan(B(2), { nama: 'Cat', tim: [YONO], mulai: hari(10) })); // orangnya boleh pindah
  ditolak('owner1', qBuka(B(1)), /Yono masih mengerjakan Cat/);
  pakai('owner1', qBatal(B(2)));
  pakai('owner1', qBuka(B(1)));
  assert.deepEqual([status(B(1)), ...sesi(B(1))], ['berjalan', 6, 2, 0]);
  pakai('owner1', qSelesai(B(1), 9));
});

uji('bayar: ditekan tiga kali bersamaan tetap satu, lalu terkunci', async () => {
  ditolak('owner1', qBayar(B(1), 4500000), /baru saja berubah menjadi Rp\. 4\.800\.000/);
  const r = (await Promise.all(['owner1', 'owner2', 'admin'].map((s) => pakaiAsync(s, qBayar(B(1), 4800000))))).map((x) => JSON.parse(x)[0]);
  assert.equal(r.filter((x) => x.baru).length, 1);
  assert.equal(sql(`SELECT proyek_nama || ' ' || (dibayar_pada IS NOT NULL) FROM public.upahku_borongan WHERE id = '${B(1)}'`), 'Renon true');
  assert.equal(riwayat(B(1)).match(/dibayar/g).length, 1);
  for (const q of [qSimpan(B(1), { nilai: 1, dilihat: 4800000, alasan: 'x' }), qBuka(B(1)), qBatal(B(1)), qSelesai(B(1), 9), qJenis(B(1), YONO, 7, 'pagi', 'harian')]) ditolak('owner1', q, /terkunci/);
  assert.throws(() => sql(`UPDATE public.upahku_borongan SET nilai = 1 WHERE id = '${B(1)}'`), /terkunci/);
  assert.throws(() => sql(`DELETE FROM public.upahku_borongan_anggota WHERE borongan_id = '${B(1)}'`), /terkunci/);
});

uji('batal sebelum gajian: sesi kembali harian, tanpa penyesuaian', () => {
  isi('sanur', AGUS, 8, 2);
  pakai('owner1', qSimpan(B(3), { proyek: 'sanur', tim: [AGUS] }));
  assert.deepEqual(sesi(B(3)), [0, 0, 2]);
  ditolak('owner1', qBatal(B(3), ' '), /alasan/);
  assert.equal(pakai('owner1', qBatal(B(3))), '0');
  assert.deepEqual(sesi(B(3)), [0, 0, 0]);
  assert.equal(pakai('owner1', qBatal(B(3))), '0');
  assert.equal(riwayat(B(3)), 'dibuat batal');
  ditolak('owner1', qBuka(B(3)), /dibatalkan dan terkunci/);
});

uji('batal sesudah gajian: upah hariannya menjadi penyesuaian periode berikutnya, sekali saja', () => {
  // Budi: 2 sesi Sanur harian, 2 sesi Renon di borongan yang sudah dibayar, 3 sesi Sanur di borongan ini
  pakai('owner1', qSimpan(B(4), { nama: 'Plafon', proyek: 'sanur', tim: [BUDI, AGUS], mulai: hari(10) }));
  isi('sanur', BUDI, 10, 3);
  isi('sanur', AGUS, 10, 2);
  isi('sanur', BUDI, 14, 2); // periode kedua, belum dibayar
  pakai('owner1', qUpah(BUDI, 180000));
  ditolak('owner1', qSimpan(B(4), { nama: 'Plafon', proyek: 'sanur', tim: [AGUS], mulai: hari(10), dilihat: 4500000 }), /sudah masuk periode yang dibayar/);
  ditolak('owner1', qJenis(B(4), BUDI, 10, 'pagi', 'harian'), /sudah dibayar dan terkunci/);
  assert.equal(pakai('owner1', qBatal(B(4))), '1');
  assert.equal(sql(`SELECT string_agg(tukang_id || ' ' || proyek_id || ' ' || tanggal || ' ' || nominal || ' ' || jenis, ',') FROM public.upahku_tambahan WHERE borongan_id = '${B(4)}'`), `${BUDI} sanur ${hari(14)} 270000 penyesuaian`);
  assert.deepEqual(sesi(B(4)), [0, 3, 0], 'sesi yang sudah dibayar tidak disentuh');
  pakai('owner1', qBatal(B(4)));
  assert.equal(sql(`SELECT count(*) FROM public.upahku_tambahan WHERE borongan_id = '${B(4)}'`), '1');
});

uji('batal sesudah gajian untuk orang tanpa tarif: diminta mengisi tarif dulu', () => {
  const X = 'dddddddd-0000-4000-8000-000000000000';
  pakai('owner1', `INSERT INTO public.upahku_tukang (id, nama) VALUES ('${X}', 'Kadek')`);
  pakai('owner1', qSimpan(B(5), { nama: 'Pagar', tim: [X], mulai: hari(1) }));
  isi('renon', X, 1, 2);
  pakai('owner1', qUpah(X, 0));
  ditolak('owner1', qBatal(B(5)), /Isi tarif harian Kadek dulu/);
  assert.equal(status(B(5)), 'berjalan');
  pakai('owner1', `INSERT INTO public.upahku_tarif (tukang_id, harian, mulai) VALUES ('${X}', 160000, '${hari(14)}')`);
  assert.equal(pakai('owner1', qBatal(B(5))), '1');
  assert.equal(sql(`SELECT nominal FROM public.upahku_tambahan WHERE borongan_id = '${B(5)}'`), '160000');
});

uji('dua owner membuat borongan untuk orang yang sama bersamaan: satu ditahan', async () => {
  const r = await Promise.allSettled([[ 'owner1', 6], ['owner2', 7]].map(([s, n]) => pakaiAsync(s, qSimpan(B(n), { nama: `Uji ${n}`, tim: [AGUS, YONO], mulai: hari(20) }))));
  assert.deepEqual(r.map((x) => x.status).sort(), ['fulfilled', 'rejected']);
  assert.match(String(r.find((x) => x.status === 'rejected').reason), /masih mengerjakan Uji/);
});

uji('absen dan perubahan borongan yang bersamaan tidak saling mengunci', async () => {
  const id = sql(`SELECT id FROM public.upahku_borongan WHERE status = 'berjalan'`);
  const nama = sql(`SELECT nama FROM public.upahku_borongan WHERE id = '${id}'`);
  const kerja = [];
  for (let n = 20; n < 32; n++) {
    kerja.push(pakaiAsync('owner1', kirim('renon', hari(n), 'pagi', [AGUS, YONO].map((tukang_id) => ({ tukang_id, status: 'hadir', dasar: null })))));
    kerja.push(pakaiAsync('owner2', qSimpan(id, { nama, tim: n % 2 ? [AGUS, YONO] : [YONO, AGUS], mulai: hari(20), dilihat: 4500000 })));
  }
  const r = await Promise.allSettled(kerja);
  assert.deepEqual(r.filter((x) => x.status === 'rejected').map((x) => String(x.reason)), []);
  assert.deepEqual(sesi(id), [12, 0, 12]);
});

uji('role lain ditolak, dan fungsi bantu tidak bisa dipanggil', () => {
  for (const siapa of ['mandor', 'gudang', 'rab', 'kasku', 'nonaktif'])
    for (const q of [qSimpan(B(8)), qSelesai(B(1), 9), qBuka(B(1)), qBayar(B(1), 1), qBatal(B(1)), qJenis(B(1), YONO, 7, 'pagi', 'harian')]) ditolak(siapa, q, /Akses ditolak/);
  ditolak('anon', qBayar(B(1), 1), /permission denied/);
  for (const f of [`upahku_kunci_borongan('${B(1)}')`, `upahku_tandai_sesi('${B(1)}', '{}', '2026-01-01', NULL)`, `upahku_cek_satu_borongan('${B(1)}')`]) ditolak('owner1', `SELECT public.${f}`, /permission denied/);
});
