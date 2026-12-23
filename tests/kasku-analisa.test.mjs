import test from 'node:test';
import assert from 'node:assert/strict';
import * as a from '../src/lib/kasku/analisa.ts';
import { halamanBulan } from '../src/lib/kasku/hitung.ts';

const buku = { id: 'b', nama: 'Buku', saldo_awal: 1_000_000, tanggal_mulai: '2026-11-01', diubah: '1' };
let n = 0;
const c = (x) => ({ id: `c${++n}`, tanggal: '2026-12-10', jenis: 'keluar', nominal: 1000, proyek_id: null, dari: 'laci', keterangan: 'x', foto: null, dibuat: '2026-12-10T04:00:00.000Z', dicoret: null, ...x });
const SEMUA = { dari: '', sampai: '' };
const DES = { dari: '2026-12-01', sampai: '2026-12-31' };
const proyek = [{ id: 'p', nama: 'Rumah Pak Budi', nilai_kontrak: 0, diterima_klien: 0, status: 'berjalan', diubah: '1' }];
const kosong = new Set();
const temuan = (cat, id, r = SEMUA) => a.periksa(buku, cat, r, kosong).find((t) => t.id === id).catatan.map((x) => x.id);

test('periode dan pembandingnya', () => {
  assert.deepEqual(a.rentangPeriode('BULAN_LALU', '2027-01-15'), { dari: '2026-12-01', sampai: '2026-12-31' });
  assert.deepEqual(a.rentangPeriode('HARI_30', '2026-12-30'), { dari: '2026-12-01', sampai: '2026-12-30' });
  assert.deepEqual(a.rentangSebelum({ dari: '2026-12-01', sampai: '2026-12-23' }), { dari: '2026-11-01', sampai: '2026-11-23' });
  assert.deepEqual(a.rentangSebelum(DES), { dari: '2026-11-01', sampai: '2026-11-30' });
  assert.deepEqual(a.rentangSebelum({ dari: '2026-11-01', sampai: '2026-11-30' }), { dari: '2026-10-01', sampai: '2026-10-31' });
  assert.deepEqual(a.rentangSebelum({ dari: '2027-03-01', sampai: '2027-03-30' }), { dari: '2027-02-01', sampai: '2027-02-28' });
  assert.deepEqual(a.rentangSebelum({ dari: '2026-01-01', sampai: '2026-12-23' }), { dari: '2025-01-01', sampai: '2025-12-23' });
  assert.deepEqual(a.rentangSebelum({ dari: '2026-12-10', sampai: '2026-12-12' }), { dari: '2026-12-07', sampai: '2026-12-09' });
  assert.equal(a.rentangSebelum(SEMUA), null);
});

test('jenis pengeluaran: urutan aturan, kata utuh, dan nama Master Material', () => {
  const j = (t, m) => a.jenisPengeluaran(t, m);
  assert.deepEqual(
    ['Makan tukang', 'Upah pasang keramik', 'Ongkir semen', 'Sewa alat', 'Paku, kawat', 'Catering', 'Token listrik', 'Kabel listrik', 'Galon air', ''].map((t) => j(t)),
    ['Makan & Minum', 'Upah', 'Transport', 'Sewa Alat', 'Material', 'Lainnya', 'Operasional', 'Material', 'Makan & Minum', 'Lainnya']
  );
  assert.equal(j(' Bondek 0.75 '), 'Lainnya');
  assert.equal(j(' Bondek 0.75 ', a.daftarMaterial(['BONDEK 0.75'])), 'Material');
});

test('arus kas sama dengan halaman buku; coretan tidak dihitung', () => {
  const cat = [
    c({ tanggal: '2026-11-20', nominal: 100_000 }), c({ jenis: 'masuk', nominal: 500_000 }), c({ nominal: 30_000, proyek_id: 'p' }),
    c({ nominal: 70_000, dari: 'bank', proyek_id: 'p' }), c({ nominal: 9_000, dicoret: '2026-12-11T00:00:00Z' }), c({ jenis: 'selisih', nominal: -5_000 }),
  ];
  const r = a.arusKas(buku, cat, DES);
  const h = halamanBulan(buku, cat, '2026-12');
  assert.deepEqual([r.saldoAwal, r.masuk, r.keluarLaci, r.keluarBank, r.selisih, r.saldoAkhir], [h.saldoAwal, h.masuk, h.keluarLaci, h.keluarBank, h.selisih, h.saldoAkhir]);
  assert.deepEqual([r.keluar, r.proyek, r.harian, r.jumlah], [100_000, 100_000, 0, 4]);
  assert.equal(r.saldoAwal + r.masuk - r.keluarLaci + r.selisih, r.saldoAkhir);
  const k = a.kelompokkan(cat, 'PROYEK', proyek, kosong);
  assert.deepEqual(k.map((x) => [x.nama, x.laci, x.bank, x.total]), [['Pengeluaran Harian', 100_000, 0, 100_000], ['Rumah Pak Budi', 30_000, 70_000, 100_000]]);
  assert.equal(k.reduce((t, x) => t + x.bagian, 0), 100);
});

test('grafik: bulan kosong tetap ada dan tidak lebih awal dari buku', () => {
  const g = a.pengeluaranPerBulan([c({ tanggal: '2026-11-02' }), c({ tanggal: '2027-01-02', dari: 'bank', nominal: 7 })], '2026-11', '2027-01');
  assert.deepEqual(g, [{ bulan: '2026-11', laci: 1000, bank: 0 }, { bulan: '2026-12', laci: 0, bank: 0 }, { bulan: '2027-01', laci: 0, bank: 7 }]);
});

test('saring: cari nama proyek dan jumlah, saringan pengeluaran membuang uang masuk', () => {
  const cat = [c({ keterangan: 'Semen', proyek_id: 'p', nominal: 1_250_000, oleh: 'Ibu', ada_foto: true }), c({ keterangan: 'Dari bank', jenis: 'masuk', nominal: 5_000_000 }), c({ keterangan: 'Parkir', dicoret: 'x' })];
  const s = (x) => a.saring(cat, { ...a.SARINGAN_KOSONG, ...x }, proyek, kosong).map((y) => y.keterangan);
  assert.deepEqual(s({}), ['Semen', 'Dari bank']);
  assert.deepEqual(s({ cari: 'budi semen' }), ['Semen']);
  assert.deepEqual(s({ cari: 'Rp. 1.250.000' }), ['Semen']);
  assert.deepEqual(s({ nota: 'tanpa' }), []);
  assert.deepEqual(s({ nota: 'tanpa', status: 'semua' }), ['Parkir']);
  assert.deepEqual(s({ proyek: a.HARIAN, status: 'dicoret' }), ['Parkir']);
  assert.deepEqual(s({ min: 2_000_000 }), ['Dari bank']);
  assert.deepEqual(s({ kelompok: 'Material', pencatat: 'Ibu' }), ['Semen']);
});

test('pindah proyek bukan catatan terlambat, bukan coretan, dan bukan kembar', () => {
  const jam = '2026-12-20T01:00:00.000Z';
  const lama = c({ proyek_id: 'p', dicoret: jam });
  const baru = c({ proyek_id: 'q', dibuat: '2026-12-20T01:00:00.004Z' });
  assert.equal(a.pasanganPindah([lama, baru]).get(baru.id), lama);
  for (const id of ['TERLAMBAT', 'DICORET', 'KEMBAR']) assert.deepEqual(temuan([lama, baru], id), []);
  const coret = c({ dicoret: jam });
  assert.deepEqual(temuan([coret], 'DICORET'), [coret.id]);
});

test('perlu diperiksa: minus akhir hari, kembar, besar, nota, terlambat', () => {
  // Dalam sehari keluar dicatat sebelum masuk: akhir hari tidak minus
  assert.deepEqual(temuan([c({ nominal: 1_500_000 }), c({ jenis: 'masuk', nominal: 600_000, dibuat: '2026-12-10T05:00:00.000Z' })], 'LACI_MINUS'), []);
  const lebih = c({ nominal: 1_500_000 });
  assert.deepEqual(temuan([lebih], 'LACI_MINUS'), [lebih.id]);
  assert.deepEqual(temuan([lebih], 'TANPA_NOTA'), [lebih.id]);
  const k = [c({ nominal: 50_000 }), c({ nominal: 50_000 }), c({ nominal: 50_000, proyek_id: 'p' })];
  assert.deepEqual(temuan(k, 'KEMBAR'), [k[0].id, k[1].id]);
  const biasa = [1, 2, 3, 4, 5].map((i) => c({ nominal: 20_000 + i }));
  const besar = c({ nominal: 200_000 });
  assert.deepEqual(temuan([...biasa, besar], 'BESAR'), [besar.id]);
  const telat = c({ dibuat: '2026-12-13T04:00:00.000Z' });
  assert.deepEqual(temuan([telat, c({ dibuat: '2026-12-12T04:00:00.000Z' })], 'TERLAMBAT'), [telat.id]);
  assert.deepEqual(temuan([lebih], 'LACI_MINUS', { dari: '2027-01-01', sampai: '' }), []);
});

test('status kontrak memakai batas Kontrol Budget RaB.Ku', () => {
  assert.deepEqual([79, 80, 100, 101].map((b) => a.statusKontrak(b, 100).status), ['Aman', 'Waspada', 'Waspada', 'Lewat Kontrak']);
  assert.equal(a.statusKontrak(5, 0), null);
});
