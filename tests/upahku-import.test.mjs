// Import Excel UpahKu. Nama dan angka hanya contoh.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as i from '../src/lib/upahku/importExcel.ts';

const JUDUL_TUKANG = ['Nama', 'Keahlian', 'Telepon', 'Tarif per hari', 'Berlaku mulai'];
const JUDUL_ABSEN = ['Tanggal', 'Proyek', 'Nama', 'Pagi', 'Siang'];
const sheet = (name, judul, baris) => ({ name, rows: [judul, ...baris].map((cells, n) => ({ number: n + 1, cells })) });
const buku = (tukang, absen, x = {}) => ({ date1904: false, sheets: [sheet('Tukang', JUDUL_TUKANG, tukang), sheet('Absen', JUDUL_ABSEN, absen)], ...x });
const data = (x = {}) => ({
  proyek: [{ id: 'renon', nama: 'Proyek Renon' }, { id: 'sanur', nama: 'Proyek Sanur' }],
  tukang: [{ id: 'yono', nama: 'Yono', keahlian: [], telepon: '', aktif: true }],
  keahlian: [{ id: 'k1', nama: 'Batu', aktif: true }],
  tarif: [{ tukang_id: 'yono', harian: 180_000, mulai: '2026-12-13' }],
  hariIni: '2026-12-24',
  ...x,
});
const susun = (tukang, absen, x) => { let n = 0; return i.susunRencana(buku(tukang, absen), data(x), () => `baru${++n}`); };
const pesan = (r) => r.galat.map((g) => `${g.sheet} ${g.baris}: ${g.pesan}`);

test('tanggal: sel Excel dan tulisan Indonesia; yang meragukan tidak ditebak', () => {
  for (const s of ['46380', '46380.5', '24/12/2026', '24-12-26', '2026-12-24', '24 Des 2026', '24 Desember 2026']) assert.equal(i.bacaTanggal(s), '2026-12-24', s);
  assert.equal(i.bacaTanggal('44918', true), '2026-12-24');
  for (const s of ['', '12/24/2026', '31/02/2026', 'kemarin', '24']) assert.equal(i.bacaTanggal(s), null, s);
});

test('rupiah: titik ribuan, Rp., dan angka Excel', () => {
  for (const s of ['180000', '180.000', 'Rp. 180.000', 'Rp180,000', '1.8E5', '180.000,-', '180000.0']) assert.equal(i.bacaRupiah(s), 180_000, s);
  for (const s of ['', '180000.5', '18 ribu', '-180000', '180rb']) assert.equal(i.bacaRupiah(s), null, s);
});

test('tukang baru, keahlian baru, dan kenaikan tarif di baris kedua', () => {
  const r = susun([
    ['Budi  Contoh', 'batu, Keramik', '81200000000', '170.000', '13/12/2026'],
    ['budi contoh', '', '', '200000', '20/12/2026'],
  ], [['14/12/2026', 'proyek renon', 'BUDI CONTOH', 'H', 'a']]);
  assert.deepEqual(pesan(r), []);
  assert.deepEqual(r.keahlian, ['Keramik']);
  assert.deepEqual(r.tukang, [{ id: 'baru1', nama: 'Budi Contoh', telepon: '081200000000', keahlian: ['Batu', 'Keramik'] }]);
  assert.deepEqual(r.tarif, [{ tukang_id: 'baru1', harian: 170_000, mulai: '2026-12-13' }, { tukang_id: 'baru1', harian: 200_000, mulai: '2026-12-20' }]);
  assert.deepEqual(r.absen.map((a) => [a.tukang_id, a.proyek_id, a.sesi, a.status]), [['baru1', 'renon', 'pagi', 'hadir'], ['baru1', 'renon', 'siang', 'absen']]);
});

test('tukang dan tarif yang sudah ada tidak ditambah atau ditimpa', () => {
  const sama = susun([['yono', '', '', '180000', '13/12/2026']], []);
  assert.deepEqual([sama.tukang, sama.tarif, sama.sudahAda, sama.peringatan], [[], [], { tukang: 1, tarif: 1, absen: 0 }, []]);
  const beda = susun([['yono', '', '', '190000', '13/12/2026']], []);
  assert.deepEqual([beda.tarif, beda.galat, beda.peringatan.length], [[], [], 1]);
});

test('kesalahan menunjuk sheet dan baris Excel', () => {
  const r = susun([['Budi', '', '', '180', '13/12/2026'], ['Agus', '', '', '180000', ''], ['', 'Batu', '', '', '']], [
    ['25/12/2026', 'Proyek Renon', 'Yono', 'H', ''],
    ['14/12/2026', 'Proyek Kuta', 'Yono', 'H', ''],
    ['14/12/2026', 'Proyek Renon', 'Yonoo', 'H', ''],
    ['14/12/2026', 'Proyek Renon', 'Yono', 'x', ''],
  ]);
  const p = pesan(r);
  const pola = [/^Tukang 2: .*tidak wajar/, /^Tukang 3: .*wajib/, /^Tukang 4: Nama/, /^Absen 2: .*belum tiba/, /^Absen 3: .*Kuta/, /^Absen 4: .*Yonoo/, /^Absen 5: .*"x"/];
  assert.equal(p.length, pola.length, p.join('\n'));
  pola.forEach((re, n) => assert.match(p[n], re));
});

test('nama kembar di UpahKu ditolak, bukan dipilih salah satu', () => {
  const kembar = data().tukang.concat({ id: 'yono2', nama: 'yono', keahlian: [], telepon: '', aktif: false });
  assert.match(pesan(susun([], [['14/12/2026', 'Proyek Renon', 'Yono', 'H', '']], { tukang: kembar }))[0], /Ada 2 tukang/);
});

test('satu sesi satu proyek: pindah siang boleh, dua proyek di sesi sama ditolak, hadir mengalahkan absen', () => {
  const b = (proyek, pagi, siang) => ['14/12/2026', proyek, 'Yono', pagi, siang];
  assert.deepEqual(susun([], [b('Proyek Renon', 'H', ''), b('Proyek Sanur', '', 'H')]).absen.map((a) => a.proyek_id), ['renon', 'sanur']);
  assert.match(pesan(susun([], [b('Proyek Renon', 'H', ''), b('Proyek Sanur', 'H', '')]))[0], /^Absen 3: .*baris 2/);
  const r = susun([], [b('Proyek Renon', 'A', ''), b('Proyek Sanur', 'H', '')]);
  assert.deepEqual([r.galat, r.absen.map((a) => [a.proyek_id, a.status])], [[], [['sanur', 'hadir']]]);
});

test('hadir sebelum tarif berlaku diberi peringatan', () => {
  const r = susun([], [['01/12/2026', 'Proyek Renon', 'Yono', 'H', 'H']]);
  assert.equal(r.absen.length, 2);
  assert.match(r.peringatan[0].pesan, /Yono hadir 2 sesi tanpa tarif/);
});

test('dibandingkan dengan absen tersimpan: sama dilewati, berbeda dipertahankan, absen di proyek lain boleh diganti hadir', () => {
  const r = susun([], [['14/12/2026', 'Proyek Renon', 'Yono', 'H', 'H'], ['15/12/2026', 'Proyek Renon', 'Yono', 'H', 'H'], ['16/12/2026', 'Proyek Renon', 'Yono', 'A', 'H']]);
  const ada = (tanggal, sesi, proyek_id, status) => ({ tukang_id: 'yono', tanggal, sesi, proyek_id, status, versi: 1 });
  const h = i.bandingkanAbsen(r, [
    ada('2026-12-14', 'pagi', 'renon', 'hadir'), ada('2026-12-14', 'siang', 'renon', 'absen'),
    ada('2026-12-15', 'pagi', 'sanur', 'hadir'), ada('2026-12-15', 'siang', 'sanur', 'absen'),
    ada('2026-12-16', 'pagi', 'sanur', 'hadir'),
  ], (id) => id);
  assert.deepEqual(h.absen.map((a) => `${a.tanggal} ${a.sesi}`), ['2026-12-15 siang', '2026-12-16 siang']);
  assert.equal(h.sudahAda.absen, 2);
  assert.deepEqual(h.peringatan.map((p) => p.baris), [2, 3]);
  assert.equal(i.kelompokAbsen(r.absen).length, 6);
});

test('judul kolom boleh bertukar urutan dan didahului judul lain; sheet asing ditolak', () => {
  const absen = { name: 'ABSEN', rows: [{ number: 1, cells: ['CV Contoh'] }, { number: 3, cells: ['Nama Tukang', 'Siang', 'Pagi (H/A)', 'TANGGAL *', 'Proyek'] }, { number: 7, cells: ['Yono', '', 'H', '14/12/2026', 'Proyek Renon'] }] };
  const r = i.susunRencana({ date1904: false, sheets: [absen] }, data(), () => '');
  assert.deepEqual([r.galat, r.absen.map((a) => [a.baris, a.sesi])], [[], [[7, 'pagi']]]);
  assert.match(i.susunRencana({ date1904: false, sheets: [{ name: 'Sheet1', rows: [] }] }, data(), () => '').galat[0].pesan, /Tukang.*Absen/);
});

test('template yang diunduh bisa langsung diunggah lagi tanpa perubahan', () => {
  const d = data();
  const sheets = i.templateImport(d).map((s) => ({ name: s.name, rows: s.rows.map((c, n) => ({ number: n + 1, cells: c.map((x) => String(x.v ?? '')) })) }));
  const r = i.susunRencana({ date1904: false, sheets }, d, () => '');
  assert.deepEqual([r.galat, r.peringatan, r.tukang, r.tarif, r.absen, r.sudahAda], [[], [], [], [], [], { tukang: 1, tarif: 1, absen: 0 }]);
});
