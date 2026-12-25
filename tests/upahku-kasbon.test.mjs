// Hitungan layar Kasbon. Nama dan angka hanya contoh.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as k from '../src/lib/upahku/kasbon.ts';

const beri = (id, tanggal, nominal, x = {}) => ({ id, tukang_id: 'agus', tanggal, nominal, created_at: `${tanggal}T03:00:00Z`, ...x });
const potong = { tukang_id: 'agus', mulai: '2026-11-29', selesai: '2026-12-12', potongan: 250_000, dibayar: '2026-12-13T02:00:00Z' };
const kasbon = [
  beri('a', '2026-12-03', 250_000),
  beri('b', '2026-12-15', 40_000, { dicoret: '2026-12-15T04:00:00Z' }),
  beri('c', '2026-12-15', 400_000, { created_at: '2026-12-15T05:00:00Z' }),
  beri('d', '2026-12-21', 300_000),
  beri('e', '2026-12-08', 500_000, { tukang_id: 'ketut' }),
];

test('sisa: yang dicoret dan milik tukang lain tidak dihitung, potongan mengurangi', () => {
  assert.equal(k.sisaKasbon(kasbon, [potong], 'agus'), 700_000);
  assert.equal(k.sisaKasbon(kasbon, [potong], 'ketut'), 500_000);
  assert.equal(k.sisaKasbon(kasbon, [potong], 'budi'), 0);
});

test('buku: urut dari yang lama dengan sisa berjalan, dan sisa terakhir sama dengan sisaKasbon', () => {
  const b = k.bukuKasbon([...kasbon].reverse(), [potong], 'agus');
  assert.deepEqual(b.map((x) => [x.jenis, x.tanggal, x.sisa]), [
    ['beri', '2026-12-03', 250_000], ['potong', '2026-12-13', 0], ['beri', '2026-12-15', 0], ['beri', '2026-12-15', 400_000], ['beri', '2026-12-21', 700_000],
  ]);
  assert.equal(b.at(-1).sisa, k.sisaKasbon(kasbon, [potong], 'agus'));
});

test('buku: hanya kasbon sesudah potongan terakhir yang bisa dicoret, dilihat dari waktu dicatat', () => {
  const susulan = beri('f', '2026-12-10', 50_000, { created_at: '2026-12-14T01:00:00Z' });
  const bisa = Object.fromEntries(k.bukuKasbon([...kasbon, susulan], [potong], 'agus').flatMap((x) => (x.jenis === 'beri' ? [[x.kasbon.id, x.bisaDicoret]] : [])));
  assert.deepEqual(bisa, { a: false, b: true, c: true, d: true, f: true });
});

test('buku: gajian tanpa potongan kasbon tidak mengunci dan tidak ditulis', () => {
  const b = k.bukuKasbon([kasbon[0]], [{ ...potong, potongan: 0 }], 'agus');
  assert.deepEqual(b.map((x) => [x.jenis, x.bisaDicoret]), [['beri', true]]);
});

test('buku: tanggal potongan menurut WITA, bukan UTC', () => {
  const b = k.bukuKasbon([], [{ ...potong, dibayar: '2026-12-13T17:00:00Z' }], 'agus');
  assert.equal(b[0].tanggal, '2026-12-14');
});

test('bagi: potongan paling banyak sebesar upah, sisanya terbawa', () => {
  const u = { upah: 450_000, tanpaTarif: false, sudahDibayar: false };
  assert.deepEqual(k.bagiKasbon(700_000, u), { sisa: 700_000, potong: 450_000, terbawa: 250_000 });
  assert.deepEqual(k.bagiKasbon(100_000, u), { sisa: 100_000, potong: 100_000, terbawa: 0 });
  assert.deepEqual(k.bagiKasbon(100_000, { ...u, upah: -80_000 }), { sisa: 100_000, potong: 0, terbawa: 100_000 });
  assert.deepEqual(k.bagiKasbon(100_000, { ...u, sudahDibayar: true }), { sisa: 100_000, potong: 0, terbawa: 100_000 });
});

test('jumlah: hanya tukang yang masih punya sisa', () => {
  const b = [[700_000, 450_000], [500_000, 1_670_000], [100_000, 1_440_000], [0, 900_000]].map(([s, upah]) => k.bagiKasbon(s, { upah, tanpaTarif: false, sudahDibayar: false }));
  assert.deepEqual(k.jumlahKasbon(b), { sisa: 1_300_000, potong: 1_050_000, terbawa: 250_000, orang: 3 });
});
