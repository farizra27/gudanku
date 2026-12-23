import test from 'node:test';
import assert from 'node:assert/strict';
import * as k from '../src/lib/kasku/hitung.ts';

const buku = { id: 'b', nama: 'Buku', saldo_awal: 1_000_000, tanggal_mulai: '2026-11-01', diubah: '1' };
let n = 0;
const c = (x) => ({ id: `c${++n}`, tanggal: '2026-12-10', jenis: 'keluar', nominal: 1000, proyek_id: null, dari: 'laci', keterangan: 'x', foto: null, dibuat: String(1000 + n), dicoret: null, ...x });
const p = { id: 'p', nama: 'Proyek A', nilai_kontrak: 100_000_000, diterima_klien: 40_000_000, status: 'berjalan', diubah: '1' };
const isi = (x) => ({ buku, proyek: [], catatan: [], hitung: [], ...x });

test('saldo laci: bank dan coretan tidak dihitung, selisih boleh negatif', () => {
  assert.equal(k.saldoLaci(buku, [
    c({ jenis: 'masuk', nominal: 500_000 }), c({ nominal: 20_000 }), c({ nominal: 9_000_000, dari: 'bank' }),
    c({ nominal: 70_000, dicoret: 'x' }), c({ jenis: 'selisih', nominal: -5_000 }),
  ]), 1_475_000);
});

test('contoh di rancangan: untung 30 juta, margin 30%; terlewat biaya besar jadi 92%', () => {
  const kecil = c({ proyek_id: 'p', nominal: 8_000_000 });
  const besar = c({ proyek_id: 'p', nominal: 62_000_000, dari: 'bank' });
  const lain = [c({ nominal: 1 }), c({ jenis: 'masuk', nominal: 9 }), c({ proyek_id: 'q', nominal: 7 }), c({ proyek_id: 'p', nominal: 5, dicoret: 'x' })];
  const r = k.rekapProyek(p, [kecil, besar, ...lain]);
  assert.deepEqual([r.biaya, r.keuntungan, r.margin, r.belumDiterima], [70_000_000, 30_000_000, 30, 60_000_000]);
  assert.equal(k.rekapProyek(p, [kecil]).margin, 92);
  assert.equal(k.rekapProyek({ ...p, nilai_kontrak: 0 }, [kecil]).margin, null);
});

test('halaman bulan: saldo pindahan, saldo berjalan, urut tanggal lalu waktu', () => {
  const cat = [
    c({ tanggal: '2026-12-20', nominal: 3_000 }), c({ tanggal: '2026-12-01', nominal: 2_000 }),
    c({ tanggal: '2026-11-30', nominal: 100_000 }), c({ tanggal: '2027-01-01', nominal: 1 }),
  ];
  const h = k.halamanBulan(buku, cat, '2026-12');
  assert.equal(h.saldoAwal, 900_000);
  assert.deepEqual(h.baris.map((b) => b.saldo), [898_000, 895_000]);
  assert.equal(h.saldoAkhir, 895_000);
  assert.equal(k.halamanBulan(buku, cat, '2027-01').saldoAwal, h.saldoAkhir);
});

test('harian terpisah dari proyek', () => {
  assert.equal(k.totalHarian([c({ nominal: 5 }), c({ nominal: 7, proyek_id: 'p' }), c({ nominal: 9, tanggal: '2026-11-02' })], '2026-12'), 5);
});

test('format dan tombol angka', () => {
  assert.equal(k.rupiah(1245000), 'Rp. 1.245.000');
  assert.equal(k.rupiah(-5000), '-Rp. 5.000');
  assert.equal(k.bertanda(-5000), '− 5.000');
  assert.equal(k.angka('1.250.000'), 1250000);
  assert.equal(k.tekanAngka(20, '000'), 20000);
  assert.equal(k.tekanAngka(0, '000'), 0);
  assert.equal(k.tekanAngka(205, 'Hapus'), 20);
  assert.equal(k.tekanAngka(k.NOMINAL_MAKS, '9'), k.NOMINAL_MAKS);
  assert.equal(k.persen(33.333), '33,3%');
});

test('tanggal melewati bulan dan tahun', () => {
  assert.equal(k.geserHari('2027-01-01', -1), '2026-12-31');
  assert.equal(k.geserBulan('2026-12', 1), '2027-01');
  assert.equal(k.geserBulan('2026-01', -1), '2025-12');
  assert.equal(k.sebutTanggal('2026-12-22', '2026-12-23'), 'Kemarin');
});

test('saran: yang sering dulu, tanpa ganda, harian dan proyek tidak tercampur', () => {
  const cat = [c({ keterangan: 'Es batu' }), c({ keterangan: 'parkir' }), c({ keterangan: 'Parkir' }), c({ keterangan: 'Semen', proyek_id: 'p' })];
  const s = k.saranKeterangan(cat, 'keluar', null);
  assert.deepEqual(s.slice(0, 3), ['parkir', 'Es batu', 'Galon air']);
  assert.ok(!s.includes('Semen') && !s.includes('Parkir'));
});

test('gabung: aman diulang, coretan menang, yang terbaru menang', () => {
  const x = c({}), y = c({});
  const a = isi({ catatan: [x, y], proyek: [{ ...p, nama: 'Baru', diubah: '3' }] });
  const b = isi({ catatan: [{ ...x, dicoret: 'z' }], proyek: [{ ...p, nama: 'Lama', diubah: '2' }] });
  for (const g of [k.gabung(a, b), k.gabung(b, a), k.gabung(k.gabung(a, b), b)]) {
    assert.equal(g.catatan.length, 2);
    assert.equal(g.catatan.find((i) => i.id === x.id).dicoret, 'z');
    assert.equal(g.proyek[0].nama, 'Baru');
  }
  assert.throws(() => k.gabung(a, isi({ buku: { ...buku, id: 'lain' } })), /buku kas yang lain/);
});

test('salinan: bolak-balik utuh, berkas rusak ditolak', () => {
  const a = isi({ catatan: [c({})], proyek: [p] });
  assert.deepEqual(k.bacaSalinan(k.tulisSalinan(a)), a);
  assert.throws(() => k.bacaSalinan('halo'), /bukan salinan/);
  for (const buruk of [{ nominal: -1 }, { nominal: 1.5 }, { tanggal: '2026-13-01' }, { foto: 'https://x.y/z.png' }, { dari: 'x' }]) {
    assert.throws(() => k.bacaSalinan(k.tulisSalinan(isi({ catatan: [c(buruk)] }))), /rusak/);
  }
});

test('nama proyek mengikuti GudanKu/RaB.Ku tanpa menyentuh isian KasKu', () => {
  const lama = [{ ...p, nama: 'Lama' }, { ...p, id: 'q', nama: 'Dihapus' }];
  const acuan = [{ id: 'p', nama: 'Baru', status: 'SELESAI' }, { id: 'r', nama: 'Proyek R', status: 'BERJALAN' }];
  const u = Object.fromEntries(k.cocokkanProyek(lama, acuan).map((x) => [x.id, x]));
  assert.deepEqual([u.p.nama, u.p.nilai_kontrak, u.p.status, u.p.diubah], ['Baru', 100_000_000, 'berjalan', '1']);
  assert.equal(u.q.hilang, true);
  assert.deepEqual([u.r.nama, u.r.nilai_kontrak, u.r.diubah], ['Proyek R', 0, k.BELUM_DIUBAH]);
  const kini = lama.map((x) => u[x.id] ?? x).concat(u.r);
  assert.deepEqual(k.cocokkanProyek(kini, acuan), []);
  assert.equal(k.cocokkanProyek(kini, [...acuan, { id: 'q', nama: 'Dihapus', status: null }])[0].hilang, false);
});

test('cari material', () => {
  const n = ['Semen Gresik', 'Lem semen', 'semen gresik', 'Besi 10'];
  assert.equal(k.cariMaterial(n, 'semen').length, 2);
  assert.match(k.cariMaterial(n, 'semen')[0], /^semen gresik$/i);
  assert.deepEqual(k.cariMaterial(n, 'gres sem').length, 1);
  assert.deepEqual(k.cariMaterial(n, 'cat'), []);
});
