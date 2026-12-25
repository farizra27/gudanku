// Hitungan layar Biaya Proyek. Nama dan angka hanya contoh.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as b from '../src/lib/upahku/biaya.ts';
import { biayaProyek, geserHari, hitungUpah } from '../src/lib/upahku/hitung.ts';

const tarif = ['yono', 'budi'].map((tukang_id) => ({ tukang_id, harian: 180_000, mulai: '2026-01-01' }));
const hadir = (tukang_id, proyek_id, mulai, jumlah, x = {}) =>
  Array.from({ length: jumlah }, (_, i) => ({ tukang_id, proyek_id, tanggal: geserHari(mulai, Math.floor(i / 2)), sesi: i % 2 ? 'siang' : 'pagi', status: 'hadir', jenis: 'harian', ...x }));
const dasar = { hariIni: '2026-12-25', absen: [], tarif, tambahan: [], borongan: [], terkunci: [] };
const hitung = (x) => b.hitungBiaya({ ...dasar, ...x });
const semua = (h) => b.gabungProyek(h.periode);
const total = (h) => b.totalPorsi(b.jumlahPorsi(semua(h).values()));
const tambahan = [
  { tukang_id: 'yono', proyek_id: 'renon', tanggal: '2026-12-14', jenis: 'lembur', nominal: 360_000 },
  { tukang_id: 'budi', proyek_id: null, tanggal: '2026-12-26', jenis: 'bonus', nominal: 150_000 },
  { tukang_id: 'budi', proyek_id: 'sanur', tanggal: '2026-12-26', jenis: 'penyesuaian', nominal: -80_000 },
];
const absen = [...hadir('yono', 'renon', '2026-12-14', 8), ...hadir('yono', 'sanur', '2026-12-18', 3), ...hadir('budi', 'renon', '2026-12-14', 10), ...hadir('budi', 'renon', '2026-12-21', 4, { jenis: 'borongan' })];

test('jumlah semua proyek + tanpa proyek = upah penuh + borongan, sama dengan biayaProyek()', () => {
  const h = hitung({ absen, tambahan, borongan: [{ proyek_id: 'renon', nilai: 4_500_000, status: 'selesai', tgl_selesai: '2026-12-24' }] });
  const upah = ['yono', 'budi'].map((tukangId) => hitungUpah({ tukangId, periode: { mulai: '2026-12-13', selesai: '2026-12-26' }, absen, tarif, tambahan, sisaKasbon: 100_000 }));
  assert.equal(total(h), upah.reduce((s, u) => s + u.upahPenuh, 0) + 4_500_000);
  const acuan = biayaProyek(upah, [{ proyek_id: 'renon', nilai: 4_500_000 }]);
  assert.deepEqual(new Map([...semua(h)].map(([id, p]) => [id, b.totalPorsi(p)])), acuan);
  assert.deepEqual(semua(h).get('renon'), { harian: 1_620_000, lembur: 360_000, borongan: 4_500_000, bonus: 0 });
  assert.deepEqual(semua(h).get('sanur'), { harian: 270_000, lembur: 0, borongan: 0, bonus: -80_000 });
  assert.deepEqual(semua(h).get(null), { harian: 0, lembur: 0, borongan: 0, bonus: 150_000 });
});

test('borongan masuk pada tanggal selesai; yang berjalan dan batal tidak dihitung, yang dibayar tidak dobel', () => {
  const dua = (status, tgl_selesai) => ({ proyek_id: 'renon', nilai: 1_000_000, status, tgl_selesai });
  const h = hitung({ borongan: [dua('selesai', '2026-12-13'), dua('dibayar', '2026-12-12'), dua('berjalan', null), dua('batal', '2026-12-14')] });
  assert.deepEqual(h.periode.map((p) => [p.periode.mulai, p.proyek.get('renon').borongan]), [['2026-11-29', 1_000_000], ['2026-12-13', 1_000_000]]);
});

test('periode yang sudah dibayar memakai angka terkunci walau tarif berubah, tukang lain tetap dihitung', () => {
  const terkunci = [{ tukang_id: 'yono', periode_mulai: '2026-12-13', proyek: [{ proyek_id: 'renon', harian: 700_000, lembur: 10_000, bonus: 5_000, penyesuaian: -1_000 }] }];
  const h = hitung({ absen, tambahan: tambahan.slice(0, 1), terkunci });
  assert.deepEqual(semua(h).get('renon'), { harian: 700_000 + 900_000, lembur: 10_000, borongan: 0, bonus: 4_000 });
  assert.equal(semua(h).has('sanur'), false);
});

test('periode berurutan tanpa lompatan, dan tetap ada gajian berjalan saat belum ada data', () => {
  const h = hitung({ absen: hadir('yono', 'renon', '2026-11-16', 2) });
  assert.deepEqual(h.periode.map((p) => [p.periode.mulai, p.proyek.size]), [['2026-11-15', 1], ['2026-11-29', 0], ['2026-12-13', 0]]);
  assert.deepEqual(hitung({}).periode.map((p) => p.periode.selesai), ['2026-12-26']);
});

test('sesi tanpa tarif dilaporkan, tidak dianggap nol diam-diam; sesi borongan tidak perlu tarif', () => {
  const h = hitung({ absen: [...hadir('kadek', 'sanur', '2026-12-10', 6), ...hadir('kadek', 'sanur', '2026-12-21', 2, { jenis: 'borongan' })] });
  assert.deepEqual(h.tanpaTarif, [{ tukang_id: 'kadek', sesi: 6 }]);
  assert.equal(total(h), 0);
});

test('anggaran upah: hanya rincian Upah dari versi yang disetujui, dan alasan bila belum ada', () => {
  const versi = { rabId: 'r1', disetujui: true };
  const kerja = [
    { id: 'a', rab_id: 'r1', rap_mode: 'RINCI' }, { id: 'b', rab_id: 'r1', rap_mode: 'CEPAT' },
    { id: 'c', rab_id: 'r2', rap_mode: 'RINCI' }, { id: 'd', rab_id: 'r1', rap_mode: 'CEPAT', row_type: 'BAGIAN' },
  ];
  const r = (work_item_id, cost_category, qty, unit_price_rap) => ({ work_item_id, cost_category, qty, unit_price_rap });
  const rinci = [r('a', 'UPAH', 10, 150_000), r('a', 'MATERIAL', 5, 90_000), r('b', 'UPAH', 1, 999), r('c', 'UPAH', 1, 5_000_000)];
  assert.deepEqual(b.anggaranUpah(versi, kerja, rinci), { status: 'ada', rabId: 'r1', nilai: 1_500_000, belumDirinci: 1 });
  assert.deepEqual(b.anggaranUpah(versi, kerja, rinci.slice(1)), { status: 'belum_dirinci', rabId: 'r1' });
  assert.deepEqual(b.anggaranUpah({ ...versi, disetujui: false }, kerja, rinci), { status: 'belum_disetujui', rabId: 'r1' });
  assert.deepEqual(b.anggaranUpah(null, kerja, rinci), { status: 'belum_terhubung' });
});

test('persen anggaran tidak menulis 100% saat sudah lewat, dan tidak menulis 100% saat masih sisa', () => {
  assert.deepEqual(b.pemakaianAnggaran(18_850_000, 24_000_000), { persen: 79, sisa: 5_150_000, lewat: false });
  assert.deepEqual(b.pemakaianAnggaran(24_000_000, 24_000_000), { persen: 100, sisa: 0, lewat: false });
  assert.deepEqual(b.pemakaianAnggaran(24_010_000, 24_000_000), { persen: 101, sisa: -10_000, lewat: true });
  assert.equal(b.pemakaianAnggaran(23_999_999, 24_000_000).persen, 99);
});
