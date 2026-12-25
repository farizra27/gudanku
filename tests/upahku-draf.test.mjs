import test from 'node:test';
import assert from 'node:assert/strict';
import { antrekan, aturBaris, barisKirim, hitungDraf, kunciLembar, terapkanHasil, tolakKiriman } from '../src/lib/upahku/draf.ts';

const L = { proyek_id: 'renon', tanggal: '2026-12-14', sesi: 'pagi' };
const isi = (status, dasar = null) => ({ status, dasar, antre: false });
const jawab = (tukang_id, hasil, lain = {}) => ({ tukang_id, hasil, proyek_id: 'renon', proyek_nama: 'Renon', status: 'hadir', versi: 7, oleh: 'Owner 2', ...lain });
const siap = () => antrekan(aturBaris({}, L, { a: isi('hadir'), b: isi('absen') }), L);
const baris = (d) => d[kunciLembar(L)]?.baris;

test('isian baru dikirim setelah Simpan ditekan', () => {
  const d = aturBaris({}, L, { a: isi('hadir') });
  assert.deepEqual(barisKirim(d[kunciLembar(L)]), []);
  assert.deepEqual(hitungDraf(d), { belumDisimpan: 1, belumTerkirim: 0, bermasalah: 0 });
  assert.deepEqual(barisKirim(antrekan(d, L)[kunciLembar(L)]), [{ tukang_id: 'a', status: 'hadir', dasar: null }]);
});

test('lembar yang kosong dibuang', () => {
  assert.deepEqual(aturBaris(aturBaris({}, L, { a: isi('hadir') }), L, { a: null }), {});
});

test('yang tersimpan hilang dari draf, yang bentrok menunggu pilihan dan tidak dikirim ulang', () => {
  const d = siap();
  const h = terapkanHasil(d, L, barisKirim(d[kunciLembar(L)]), [jawab('a', 'bentrok', { proyek_id: 'sanur', proyek_nama: 'Sanur' }), jawab('b', 'tersimpan')]);
  assert.deepEqual(Object.keys(baris(h)), ['a']);
  assert.match(baris(h).a.masalah.pesan, /Sudah hadir di Sanur.*Owner 2/);
  assert.deepEqual(barisKirim(antrekan(h, L)[kunciLembar(L)]), []);
  assert.equal(hitungDraf(h).bermasalah, 1);
});

test('isian yang diubah selama pengiriman tidak hilang dan memakai versi terbaru', () => {
  const d = siap();
  const kirim = barisKirim(d[kunciLembar(L)]);
  const h = terapkanHasil(aturBaris(d, L, { a: isi('absen') }), L, kirim, [jawab('a', 'tersimpan', { versi: 9 }), jawab('b', 'tersimpan')]);
  assert.deepEqual(baris(h), { a: { status: 'absen', dasar: 9, antre: false } });
});

test('kiriman yang ditolak tidak dicoba terus-menerus', () => {
  const d = siap();
  const h = tolakKiriman(d, L, barisKirim(d[kunciLembar(L)]), 'Proyek tidak ditemukan.');
  assert.deepEqual(barisKirim(h[kunciLembar(L)]), []);
  assert.equal(baris(h).a.masalah.pesan, 'Proyek tidak ditemukan.');
});

test('absen di periode yang sudah dibayar: isian ditahan dan hanya bisa dibuang', () => {
  const d = siap();
  const h = terapkanHasil(d, L, barisKirim(d[kunciLembar(L)]), [jawab('a', 'terkunci'), jawab('b', 'tersimpan')]);
  assert.deepEqual([baris(h).a.masalah.jenis, baris(h).b], ['ditolak', undefined]);
  assert.match(baris(h).a.masalah.pesan, /sudah dibayar/);
});
