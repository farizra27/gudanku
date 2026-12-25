// Contoh A sampai F di rancangan UpahKu bagian 4. Nama dan angka hanya contoh.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as u from '../src/lib/upahku/hitung.ts';
import * as uang from '../src/lib/upahku/uang.ts';

const periode = { mulai: '2026-12-13', selesai: '2026-12-26' };
const tarif = ['yono', 'budi', 'agus'].map((tukang_id) => ({ tukang_id, harian: 180_000, mulai: '2026-01-01' }));
/** `jumlah` sesi hadir berurutan (pagi, siang, pagi, ...) mulai tanggal tertentu */
const hadir = (tukang_id, proyek_id, mulai, jumlah, x = {}) =>
  Array.from({ length: jumlah }, (_, i) => ({
    tukang_id, proyek_id, tanggal: u.geserHari(mulai, Math.floor(i / 2)), sesi: i % 2 ? 'siang' : 'pagi', status: 'hadir', jenis: 'harian', ...x,
  }));
const borongan = { jenis: 'borongan' };
const lembur = { tukang_id: 'yono', proyek_id: 'renon', tanggal: '2026-12-14', jenis: 'lembur', nominal: 360_000 };
const absen = [
  ...hadir('yono', 'renon', '2026-12-14', 8), ...hadir('yono', 'sanur', '2026-12-18', 4), ...hadir('yono', 'renon', '2026-12-21', 12, borongan),
  ...hadir('budi', 'renon', '2026-12-14', 10), ...hadir('budi', 'renon', '2026-12-21', 12, borongan),
  ...hadir('agus', 'renon', '2026-12-14', 5), ...hadir('agus', 'renon', '2026-12-21', 12, borongan),
];
const hitung = (tukangId, x = {}) => u.hitungUpah({ tukangId, periode, absen, tarif, ...x });

test('A: Yono di dua proyek, lembur, dan kasbon', () => {
  const h = hitung('yono', { tambahan: [lembur], sisaKasbon: 100_000 });
  assert.deepEqual([h.upahHarian, h.lembur, h.upahPenuh, h.potongKasbon, h.isiAmplop, h.sisaKasbon], [1_080_000, 360_000, 1_440_000, 100_000, 1_340_000, 0]);
  assert.deepEqual(h.proyek.map((p) => [p.proyek_id, p.sesiHarian, p.harian, p.jumlah]), [['renon', 8, 720_000, 1_080_000], ['sanur', 4, 360_000, 360_000]]);
});

test('B: sesi borongan bernilai nol pada upah harian', () => {
  const h = hitung('budi');
  assert.deepEqual([h.sesiHarian, h.sesiBorongan, h.isiAmplop], [10, 12, 900_000]);
});

test('C: borongan masuk biaya proyek, isi amplop tidak berubah', () => {
  const upah = [hitung('yono', { tambahan: [lembur] }), hitung('budi'), hitung('agus')];
  assert.deepEqual(upah.map((h) => h.isiAmplop), [1_440_000, 900_000, 450_000]);
  const tanpa = u.biayaProyek(upah, []);
  const dengan = u.biayaProyek(upah, [{ proyek_id: 'renon', nilai: 4_500_000 }]);
  assert.equal(dengan.get('renon') - tanpa.get('renon'), 4_500_000);
  assert.equal(dengan.get('sanur'), tanpa.get('sanur'));
  assert.deepEqual(u.seandainyaHarian(absen.filter((a) => a.jenis === 'borongan'), tarif), { sesi: 36, nilai: 3_240_000 });
});

test('D: kasbon lebih besar dari upah, sisanya terbawa', () => {
  const h = hitung('agus', { sisaKasbon: 700_000 });
  assert.deepEqual([h.upahPenuh, h.potongKasbon, h.isiAmplop, h.sisaKasbon], [450_000, 450_000, 0, 250_000]);
});

test('E: tarif naik di tengah periode', () => {
  const h = u.hitungUpah({
    tukangId: 'yono', periode, absen: hadir('yono', 'renon', '2026-12-14', 8),
    tarif: [...tarif, { tukang_id: 'yono', harian: 200_000, mulai: '2026-12-16' }],
  });
  assert.equal(h.isiAmplop, 760_000);
});

test('F: bentrok hanya bila hadir di proyek lain pada sesi yang sama', () => {
  const renon = { proyek_id: 'renon', status: 'hadir' };
  assert.equal(u.putusanAbsen(renon, { proyek_id: 'sanur', status: 'hadir' }), 'bentrok');
  assert.equal(u.putusanAbsen(null, { proyek_id: 'sanur', status: 'hadir' }), 'simpan');
  assert.equal(u.putusanAbsen({ ...renon, status: 'absen' }, { proyek_id: 'sanur', status: 'hadir' }), 'ganti');
  assert.equal(u.putusanAbsen(renon, { proyek_id: 'sanur', status: 'absen' }), 'abaikan');
  assert.equal(u.putusanAbsen(renon, { proyek_id: 'renon', status: 'absen' }), 'simpan');
});

test('jumlah biaya semua proyek dan bonus tanpa proyek = upah penuh + borongan', () => {
  const tambahan = [
    lembur,
    { tukang_id: 'budi', proyek_id: null, tanggal: '2026-12-26', jenis: 'bonus', nominal: 50_000 },
    { tukang_id: 'agus', proyek_id: 'sanur', tanggal: '2026-12-26', jenis: 'penyesuaian', nominal: -30_000 },
  ];
  const upah = ['yono', 'budi', 'agus'].map((id) => hitung(id, { tambahan, sisaKasbon: 80_000 }));
  const biaya = u.biayaProyek(upah, [{ proyek_id: 'renon', nilai: 4_500_000 }]);
  assert.equal(biaya.get(null), 50_000);
  assert.equal([...biaya.values()].reduce((a, b) => a + b), upah.reduce((s, h) => s + h.upahPenuh, 0) + 4_500_000);
});

test('tarif ganjil dibulatkan sekali per proyek, bukan per sesi', () => {
  const ganjil = [{ tukang_id: 'yono', harian: 175_001, mulai: '2026-01-01' }];
  const h = (n) => u.hitungUpah({ tukangId: 'yono', periode, absen: hadir('yono', 'renon', '2026-12-14', n), tarif: ganjil }).isiAmplop;
  assert.equal(h(2), 175_001);
  assert.equal(h(3), 262_502); // 262.501,5
});

test('potongan kasbon boleh dikecilkan, tidak boleh melebihi upah atau sisa kasbon', () => {
  assert.equal(hitung('agus', { sisaKasbon: 700_000, potongan: 200_000 }).sisaKasbon, 500_000);
  for (const potongan of [450_001, -1, 0.5]) assert.throws(() => hitung('agus', { sisaKasbon: 700_000, potongan }), RangeError);
});

test('tidak boleh dibayar bila tarif belum ada atau upah penuh minus', () => {
  const tanpa = u.hitungUpah({ tukangId: 'kadek', periode, absen: hadir('kadek', 'sanur', '2026-12-14', 1), tarif });
  assert.deepEqual([tanpa.bolehDibayar, tanpa.tanpaTarif], [false, [{ tanggal: '2026-12-14', sesi: 'pagi' }]]);
  const minus = hitung('agus', { sisaKasbon: 100, tambahan: [{ tukang_id: 'agus', proyek_id: 'renon', tanggal: '2026-12-20', jenis: 'penyesuaian', nominal: -500_000 }] });
  assert.deepEqual([minus.upahPenuh, minus.potongKasbon, minus.bolehDibayar], [-50_000, 0, false]);
});

test('yang dicoret, absen, dan di luar periode tidak dihitung', () => {
  const lain = [...hadir('yono', 'renon', '2026-12-12', 2), ...hadir('yono', 'renon', '2026-12-27', 2), ...hadir('yono', 'renon', '2026-12-26', 2, { status: 'absen' })];
  const h = u.hitungUpah({ tukangId: 'yono', periode, absen: lain, tarif, tambahan: [{ ...lembur, dicoret: 'x' }, { ...lembur, tanggal: '2026-12-27' }] });
  assert.equal(h.upahPenuh, 0);
  assert.equal(u.tarifPada([...tarif, { tukang_id: 'yono', harian: 1, mulai: '2026-02-01', dicoret: 'x' }], 'yono', '2026-12-14'), 180_000);
});

test('periode 2 minggu dari Minggu sampai Sabtu, maju dan mundur', () => {
  for (const t of ['2026-12-13', '2026-12-24', '2026-12-26']) assert.deepEqual(u.periodePada(t), periode);
  assert.deepEqual(u.periodePada('2026-12-12'), { mulai: '2026-11-29', selesai: '2026-12-12' });
  assert.deepEqual(u.geserPeriode(periode, 1), { mulai: '2026-12-27', selesai: '2027-01-09' });
  assert.equal(new Date(`${periode.mulai}T00:00:00Z`).getUTCDay(), 0);
  assert.equal(u.tanggalDalam(periode).length, 14);
});

test('hari ini mengikuti WITA', () => {
  assert.equal(u.hariIniWita(new Date('2026-12-24T15:59:00Z')), '2026-12-24');
  assert.equal(u.hariIniWita(new Date('2026-12-24T16:00:00Z')), '2026-12-25');
});

test('sesi belum diisi: hanya bila tukang lain sudah dicatat, dan hari kosong dianggap libur', () => {
  const p = { mulai: '2026-12-14', selesai: '2026-12-15' };
  const isi = hadir('yono', 'renon', '2026-12-14', 2).concat(hadir('budi', 'renon', '2026-12-14', 1, { status: 'absen' }));
  const r = u.sesiBelumDiisi(p, ['yono', 'budi', 'kadek'], isi, tarif);
  assert.deepEqual(r.kosong, [{ tukang_id: 'budi', tanggal: '2026-12-14', sesi: 'siang' }]);
  assert.deepEqual(r.hariTanpaCatatan, ['2026-12-15']);
});

test('periode gajian: tiga hari sesudah periode selesai masih membuka periode itu', () => {
  for (const [hari, selesai] of [['2026-12-25', '2026-12-26'], ['2026-12-26', '2026-12-26'], ['2026-12-29', '2026-12-26'], ['2026-12-30', '2027-01-09']]) {
    assert.equal(u.periodeGajian(hari).selesai, selesai, hari);
  }
});

test('sisa kasbon: yang dicoret tidak dihitung, semua potongan dikurangkan', () => {
  const kasbon = [{ tukang_id: 'a', nominal: 500000 }, { tukang_id: 'a', nominal: 200000 }, { tukang_id: 'a', nominal: 9000, dicoret: 'x' }, { tukang_id: 'b', nominal: 70000 }];
  assert.equal(u.sisaKasbon('a', kasbon, [{ tukang_id: 'a', potongan_kasbon: 450000 }, { tukang_id: 'b', potongan_kasbon: 70000 }]), 250000);
});

test('lembar uang: tiap amplop pas, dan totalnya jumlah semua amplop', () => {
  assert.deepEqual(uang.lembaran(1_340_000), { lembar: [{ pecahan: 100000, jumlah: 13 }, { pecahan: 20000, jumlah: 2 }], logam: 0 });
  assert.deepEqual(uang.lembaran(0), { lembar: [], logam: 0 });
  const amplop = [1_340_000, 988_500, 60_000, 1_777_001];
  const g = uang.gabungLembaran(amplop);
  assert.equal(g.lembar.reduce((n, l) => n + l.pecahan * l.jumlah, 0) + g.logam, amplop.reduce((a, b) => a + b));
  assert.equal(g.lembar.find((l) => l.pecahan === 50000).jumlah, 3); // 60.000 + 60.000 tidak digabung menjadi 100.000 + 20.000
});
