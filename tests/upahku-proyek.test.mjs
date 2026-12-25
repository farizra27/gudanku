// Isian dan penghapusan proyek dari UpahKu. Nama hanya contoh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alasanTidakBisaHapus, bacaLuas, isianProyek, pasangUbahan, periksaProyek } from '../src/lib/upahku/proyek.ts';

const isian = (x = {}) => ({ ...isianProyek(null, '2026-12-25'), nama: 'Rumah Contoh', pemilik: 'Pemilik Contoh', ...x });
const kosong = { absen: 0, borongan: 0, tambahan: 0, kas: 0, rab: 0, gudanku: false };

test('isian lengkap diterima, yang boleh kosong tidak ditagih', () => {
  assert.deepEqual(periksaProyek(isian(), ['Renon', 'Gudang Utama']), {});
  assert.deepEqual(Object.keys(periksaProyek(isianProyek(null, '2026-12-25'), [])), ['nama', 'pemilik']);
});

test('nama yang sama dengan proyek atau gudang lain ditolak, walau beda huruf besar dan spasi', () => {
  assert.ok(periksaProyek(isian({ nama: ' rumah  contoh ' }), ['Rumah Contoh']).nama);
  assert.ok(periksaProyek(isian({ nama: 'gudang utama' }), ['Gudang Utama']).nama);
});

test('tanggal, luas, dan tautan yang salah ditolak', () => {
  assert.ok(periksaProyek(isian({ selesai: '2026-12-24' }), []).selesai);
  assert.ok(periksaProyek(isian({ mulai: '' }), []).mulai);
  assert.ok(periksaProyek(isian({ luas: '150 m' }), []).luas);
  assert.ok(periksaProyek(isian({ luas: '0' }), []).luas);
  assert.ok(periksaProyek(isian({ maps: 'javascript:alert(1)' }), []).maps);
  assert.deepEqual([bacaLuas('150,5'), bacaLuas('150'), bacaLuas(' ')], [150.5, 150, null]);
});

test('isian dari proyek lama kembali sama', () => {
  const p = { project_name: 'Renon', owner_name: 'Pemilik', address: '', google_maps_link: null, land_area_m2: 120.5, start_date: '2026-12-01', estimated_end_date: null };
  assert.deepEqual(isianProyek(p, '2026-12-25'), { nama: 'Renon', pemilik: 'Pemilik', alamat: '', maps: '', luas: '120,5', mulai: '2026-12-01', selesai: '' });
});

test('perubahan dari aplikasi lain selama formulir terbuka tidak tertimpa', () => {
  const awal = isian();
  const f = { ...awal, nama: 'Nama Baru' };
  assert.deepEqual(pasangUbahan({ ...awal, alamat: 'Diisi dari GudanKu', nama: 'Nama Lain' }, awal, f), { ...awal, alamat: 'Diisi dari GudanKu', nama: 'Nama Baru' });
});

test('hapus hanya boleh bila belum dipakai aplikasi mana pun', () => {
  assert.equal(alasanTidakBisaHapus(kosong), null);
  assert.match(alasanTidakBisaHapus({ ...kosong, absen: 3 }), /UpahKu \(3 absen\)/);
  for (const [x, nama] of [[{ borongan: 1 }, 'UpahKu'], [{ tambahan: 1 }, 'UpahKu'], [{ gudanku: true }, 'GudanKu'], [{ rab: 2 }, 'RaB.Ku'], [{ kas: 1 }, 'KasKu']]) assert.ok(alasanTidakBisaHapus({ ...kosong, ...x }).includes(nama));
});
