// Aturan layar Borongan. Nama dan angka hanya contoh.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as b from '../src/lib/upahku/borongan.ts';
import { geserHari } from '../src/lib/upahku/hitung.ts';

const nama = (id) => id[0].toUpperCase() + id.slice(1);
const tarif = ['yono', 'budi', 'agus'].map((tukang_id) => ({ tukang_id, harian: 180_000, mulai: '2026-01-01' }));
const buat = (x = {}) => ({
  id: 'keramik', nama: 'Keramik lantai 2', proyek_id: 'renon', nilai: 4_500_000, kepala_id: 'yono', status: 'selesai',
  tgl_mulai: '2026-12-21', tgl_selesai: '2026-12-26', tgl_dibayar: null, tgl_batal: null, anggota: ['yono', 'budi', 'agus'], ...x,
});
const sesi = (tukang_id, jumlah, borongan_id = 'keramik', x = {}) =>
  Array.from({ length: jumlah }, (_, i) => ({
    tukang_id, borongan_id, proyek_id: 'renon', tanggal: geserHari('2026-12-21', i >> 1), sesi: i % 2 ? 'siang' : 'pagi', status: 'hadir', jenis: 'borongan', ...x,
  }));
const HARI = '2026-12-27';

test('banding: 36 sesi x setengah tarif, borongan lebih mahal 1.260.000', () => {
  const h = b.banding(buat(), [...sesi('yono', 12), ...sesi('budi', 12), ...sesi('agus', 12), ...sesi('yono', 4, 'lain')], tarif, nama);
  assert.deepEqual([h.sesi, h.harian], [36, 3_240_000]);
  assert.equal(h.kalimat, 'Borongan lebih mahal Rp. 1.260.000 daripada membayar 36 sesi harian.');
  assert.deepEqual([h.lebarNilai, Math.round(h.lebarHarian)], [100, 72]);
});

test('banding: lebih murah, sama, tanpa sesi, absen tidak dihitung, dan tanpa tarif', () => {
  const s = sesi('yono', 12);
  const ket = (nilai, isi = s) => b.banding(buat({ nilai }), isi, tarif, nama);
  assert.match(ket(1_000_000).kalimat, /lebih murah Rp\. 80\.000 /);
  assert.equal(ket(1_080_000).kalimat, 'Borongan sama dengan membayar 12 sesi harian.');
  assert.equal(ket(1).lebarHarian, 100);
  assert.equal(ket(1, []).kalimat, 'Belum ada sesi yang tercatat.');
  assert.equal(ket(1, sesi('yono', 2, 'keramik', { status: 'absen' })).sesi, 0);
  const tanpa = ket(1, [...s, ...sesi('kadek', 2), ...sesi('made', 1)]);
  assert.deepEqual([tanpa.harian, tanpa.sesi], [null, 15]);
  assert.equal(tanpa.kalimat, 'Kadek dan Made belum punya tarif harian, jadi belum bisa dibandingkan.');
});

test('setara hari kerja tim', () => {
  assert.equal(b.teksSetara(4_500_000, ['yono', 'budi', 'agus'], tarif, HARI), 'Setara 8,3 hari kerja tim ini dengan upah harian.');
  assert.match(b.teksSetara(4_500_000, ['yono', 'kadek'], tarif, HARI), /tanpa tarif/);
  assert.match(b.teksSetara(0, ['yono'], tarif, HARI), /^Isi nilai/);
});

test('tulisan tanggal dan ringkasan', () => {
  assert.equal(b.teksTanggal(buat()), '21 - 26 Des');
  assert.equal(b.teksTanggal(buat({ status: 'berjalan', tgl_selesai: null })), 'mulai 21 Des');
  assert.equal(b.teksTanggal(buat({ status: 'batal', tgl_batal: '2026-12-12' })), 'dibatalkan 12 Des');
  assert.equal(b.rentang('2026-11-28', '2026-12-03'), '28 Nov - 3 Des');
  assert.equal(b.rentang('2026-12-03', '2026-12-03'), '3 Des');
  assert.equal(b.ringkas([buat(), buat({ status: 'berjalan' }), buat({ status: 'batal' })]), '1 belum dibayar, 1 berjalan');
});

test('jadwal: posisi, urutan, dan garis hari ini', () => {
  const j = b.jadwal([
    buat({ id: 'lama', status: 'dibayar', tgl_mulai: '2026-12-04', tgl_selesai: '2026-12-09' }),
    buat({ id: 'cat', status: 'berjalan', tgl_selesai: null }),
    buat(),
  ], '2026-12-01', HARI);
  assert.deepEqual(j.batang.map((x) => x.borongan.id), ['keramik', 'cat', 'lama']);
  assert.equal(j.hari, 31);
  assert.ok(Math.abs(j.batang[0].kiri - (20 / 31) * 100) < 1e-9 && Math.abs(j.batang[0].lebar - (6 / 31) * 100) < 1e-9);
  assert.ok(Math.abs(j.batang[1].lebar - (7 / 31) * 100) < 1e-9, 'yang berjalan sampai hari ini');
  assert.ok(Math.abs(j.kini - (26.5 / 31) * 100) < 1e-9);
});

test('jadwal: batang dipotong di tepi bulan dan bulan lain tidak ikut', () => {
  const x = buat({ tgl_mulai: '2026-11-28', tgl_selesai: '2026-12-03' });
  const des = b.jadwal([x], '2026-12-01', HARI).batang[0];
  assert.equal(des.kiri, 0);
  assert.ok(Math.abs(des.lebar - (3 / 31) * 100) < 1e-9);
  const nov = b.jadwal([x], '2026-11-01', HARI);
  assert.equal(nov.kini, null);
  assert.ok(Math.abs(nov.batang[0].kiri + nov.batang[0].lebar - 100) < 1e-9);
  assert.equal(b.jadwal([x], '2027-01-01', HARI).batang.length, 0);
  // Mulai besok: tetap satu hari, tidak pernah lebar negatif
  assert.ok(b.jadwal([buat({ status: 'berjalan', tgl_mulai: '2026-12-28', tgl_selesai: null })], '2026-12-01', HARI).batang[0].lebar > 0);
  assert.deepEqual([b.geserBulan('2026-12-01', 1), b.geserBulan('2026-03-01', -1), b.awalBulan('2026-12-25')], ['2027-01-01', '2026-02-01', '2026-12-01']);
});

test('isian: kosong, tukang masih di borongan lain, dan alasan ubah nilai', () => {
  const f = { nama: 'Cat', proyek_id: 'renon', nilai: 2_800_000, tgl_mulai: HARI, tim: ['yono'], alasan: '' };
  const cek = (x, lama = null, daftar = []) => b.periksaIsian({ ...f, ...x }, lama, daftar, nama);
  assert.deepEqual(cek({}), {});
  assert.deepEqual(Object.keys(cek({ nama: ' ', proyek_id: '', nilai: 0, tgl_mulai: '', tim: [] })), ['nama', 'proyek', 'nilai', 'mulai', 'tim']);
  const jalan = buat({ status: 'berjalan' });
  assert.equal(cek({}, null, [jalan]).tim, 'Yono masih mengerjakan Keramik lantai 2.');
  assert.deepEqual(cek({}, null, [buat()]), {}, 'borongan yang sudah selesai tidak menahan orangnya');
  assert.deepEqual(cek({ nilai: jalan.nilai }, jalan, [jalan]), {}, 'borongan itu sendiri tidak dihitung');
  assert.match(cek({}, jalan, [jalan]).alasan, /4\.500\.000 menjadi 2\.800\.000/);
  assert.deepEqual(cek({ alasan: 'tambah plint' }, jalan, [jalan]), {});
  assert.deepEqual(cek({ nilai: 4_500_000 }, buat(), [buat(), buat({ id: 'z', status: 'berjalan' })]), {});
});

test('kalimat riwayat', () => {
  const k = (kejadian, x = {}) => b.teksKejadian({ id: 1, kejadian, nilai_lama: null, nilai_baru: null, alasan: null, pada: '', oleh: null, ...x }, 'Yono');
  assert.equal(k('nilai', { nilai_lama: 4_200_000, nilai_baru: 4_500_000, alasan: 'tambah plint' }), 'Nilai diubah dari 4.200.000 menjadi 4.500.000 karena tambah plint');
  assert.equal(k('dibayar', { nilai_baru: 1_500_000 }), 'Dibayar 1.500.000 ke Yono');
  assert.equal(k('batal', { alasan: 'desain berubah' }), 'Dibatalkan karena desain berubah');
  assert.equal(k('diubah', { alasan: 'proyek, tanggal mulai, tim' }), 'Proyek, tanggal mulai dan tim diubah');
  assert.deepEqual([b.teksHari('2026-12-26', HARI), b.teksHari('2025-12-26', HARI)], ['26 Des', '26 Des 2025']);
});

test('baris database: kepala tim pertama, waktu menjadi tanggal Bali', () => {
  const x = b.dariBaris({
    id: 'k', nama: 'Cat', proyek_id: 'renon', proyek_nama: null, nilai: 1, kepala_id: 'yono', status: 'dibayar', tgl_mulai: '2026-12-01', tgl_selesai: '2026-12-02',
    dibayar_pada: '2026-12-10T17:30:00Z', dibatalkan_pada: null, alasan_batal: null, created_at: '', created_by: null, anggota: [{ tukang_id: 'budi' }, { tukang_id: 'yono' }],
  });
  assert.deepEqual([x.anggota, x.tgl_dibayar, x.tgl_batal], [['yono', 'budi'], '2026-12-11', null]);
});
