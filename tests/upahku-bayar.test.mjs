/** Uji susunan layar Bayar Upah (`npm run test:upahku`). Nama dan angka hanya contoh, sama dengan rancangan bagian 10. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { kelompokTarif, susunAmplop } from '../src/lib/upahku/bayar.ts';

const P = { mulai: '2026-12-13', selesai: '2026-12-26' };
const tgl = (n) => `2026-12-${n}`;
/** Dua huruf per hari (pagi, siang) mulai 13 Des. R/S harian, B borongan, A absen, titik = tidak ada catatan */
const absen = (tukang_id, teks) =>
  [...teks].flatMap((c, i) =>
    c === '.' ? [] : [{ tukang_id, tanggal: tgl(13 + (i >> 1)), sesi: i % 2 ? 'siang' : 'pagi', proyek_id: c === 'S' ? 'sanur' : 'renon', status: c === 'A' ? 'absen' : 'hadir', jenis: c === 'B' ? 'borongan' : 'harian' }]
  );
const tukang = ['yono', 'budi', 'agus', 'nyoman', 'arsip'].map((id) => ({ id, nama: id, aktif: id !== 'arsip' }));
const tarif = ['yono', 'budi', 'agus'].map((tukang_id) => ({ tukang_id, harian: 180000, mulai: '2026-01-01' }));
const susun = (x) => Object.fromEntries(susunAmplop({ periode: P, tukang, tarif, absen: [], tambahan: [], kasbon: [], bayar: [], ...x }).map((a) => [a.tukangId, a]));

test('A, B, D: tiga amplop contoh, kolomnya, dan tukang tanpa catatan tidak ikut', () => {
  const a = susun({
    absen: [...absen('yono', '..RRRRRRRRSSSS..BBBBBBBBBBBB'), ...absen('budi', '..RRRRRRRRRRA...BBBBBBBBBBBB'), ...absen('agus', '..RRRRRAAAAAAA..BBBBBBBBBBBB')],
    tambahan: [{ tukang_id: 'yono', proyek_id: 'renon', tanggal: tgl(14), jenis: 'lembur', nominal: 360000 }],
    kasbon: [{ tukang_id: 'yono', nominal: 100000 }, { tukang_id: 'agus', nominal: 700000 }],
  });
  assert.deepEqual(Object.keys(a).sort(), ['agus', 'budi', 'yono']);
  assert.deepEqual([a.yono.upahPenuh, a.yono.potongan, a.yono.isiAmplop, a.yono.kolom], [1440000, 100000, 1340000, 'siap']);
  assert.deepEqual([a.budi.isiAmplop, a.budi.kolom, a.budi.masalah, a.budi.kosong], [900000, 'cek', 'kosong', [{ tukang_id: 'budi', tanggal: tgl(19), sesi: 'siang' }]]);
  assert.equal(a.budi.hari[6].siang, 'kosong');
  assert.equal(a.budi.hari[0].pagi, 'libur');
  assert.deepEqual([a.agus.potongan, a.agus.isiAmplop], [450000, 0]);
});

test('potongan kasbon pilihan owner: boleh lebih kecil, yang kelebihan tidak mengubah amplop di luar batas', () => {
  const dasar = { absen: absen('yono', 'RR'), kasbon: [{ tukang_id: 'yono', nominal: 500000 }] };
  assert.equal(susun({ ...dasar, potongan: { yono: 50000 } }).yono.isiAmplop, 130000);
  assert.equal(susun({ ...dasar, potongan: { yono: 0 } }).yono.isiAmplop, 180000);
  const lebih = susun({ ...dasar, potongan: { yono: 999999 } }).yono;
  assert.deepEqual([lebih.potongan > lebih.potonganMaks, lebih.isiAmplop], [true, 0]);
});

test('yang sudah dibayar memakai salinan pembayaran, bukan hitungan ulang', () => {
  const b = { tukang_id: 'yono', upah_penuh: 180000, potongan_kasbon: 30000, isi_amplop: 150000, periode: P };
  const y = susun({ absen: absen('yono', 'RR'), tarif: [{ tukang_id: 'yono', harian: 999000, mulai: '2026-01-01' }], kasbon: [{ tukang_id: 'yono', nominal: 30000 }], bayar: [b] }).yono;
  assert.deepEqual([y.upahPenuh, y.potongan, y.isiAmplop, y.kolom, y.masalah], [180000, 30000, 150000, 'sudah', null]);
  // Potongan periode lain mengurangi sisa kasbon periode ini
  const lain = { ...b, periode: { mulai: '2026-11-29', selesai: '2026-12-12' } };
  assert.equal(susun({ absen: absen('yono', 'RR'), kasbon: [{ tukang_id: 'yono', nominal: 100000 }], bayar: [lain] }).yono.sisaKasbon, 70000);
});

test('tanpa tarif dan upah minus masuk Perlu dicek; tukang arsip tetap dibayar tanpa sesi kosong', () => {
  const a = susun({
    absen: [...absen('nyoman', 'RR'), ...absen('yono', 'RR'), ...absen('arsip', 'R')],
    tarif: [...tarif, { tukang_id: 'arsip', harian: 100000, mulai: '2026-01-01' }],
    tambahan: [{ tukang_id: 'yono', proyek_id: 'renon', tanggal: tgl(13), jenis: 'penyesuaian', nominal: -200000 }],
  });
  assert.deepEqual([a.nyoman.masalah, a.yono.masalah, a.yono.upahPenuh, a.arsip.kolom, a.arsip.isiAmplop], ['tarif', 'minus', -20000, 'siap', 50000]);
});

test('E: tarif naik di tengah periode menjadi dua baris, dan barisnya pas dijumlahkan walau tarifnya ganjil', () => {
  const naik = [{ tukang_id: 'yono', harian: 180001, mulai: '2026-01-01' }, { tukang_id: 'yono', harian: 200001, mulai: tgl(15) }];
  const xs = absen('yono', 'RRR.RRR.');
  const k = kelompokTarif('yono', P, xs, naik);
  assert.deepEqual(k.map((x) => [x.tarif, x.sesi]), [[180001, 3], [200001, 3]]);
  assert.equal(k.reduce((n, x) => n + x.nilai, 0), susun({ absen: xs, tarif: naik }).yono.upahPenuh);
});
