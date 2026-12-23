'use client';

import React from 'react';
import { arusKas, dalamRentang, hariSejakHitung, kelompokkan, pengeluaranPerBulan, periksa, rentangSebelum, urutkan, BATAS_HITUNG } from '@/lib/kasku/analisa';
import { persen, rupiah, saldoLaci, geserHari, geserBulan } from '@/lib/kasku/hitung';
import { Angka, Badge, DaftarBagian, GrafikBulan, HalamanAdmin, Judul, Kartu, kueriPeriode, PilihPeriode, sebutRentang, TautanKartu, usePeriode, type DataAdmin } from './Bagian';
import { DaftarCatatan } from './DetailCatatan';

export function RingkasanApp() {
  return <HalamanAdmin judul="Ringkasan">{(d) => <Ringkasan data={d} />}</HalamanAdmin>;
}

/** "Naik 12% dari 1 Nov 2026 sampai 23 Nov 2026" */
function banding(kini: number, lalu: number, sebutan: string): string {
  if (lalu === 0) return kini === 0 ? '' : `Tidak ada di ${sebutan}`;
  const beda = ((kini - lalu) / lalu) * 100;
  if (Math.abs(beda) < 0.05) return `Sama dengan ${sebutan}`;
  return `${beda > 0 ? 'Naik' : 'Turun'} ${persen(Math.abs(beda))} dari ${sebutan}`;
}

function Ringkasan({ data }: { data: DataAdmin }) {
  const { isi, buku, material, hariIni } = data;
  const [periode, setPeriode] = usePeriode('BULAN_INI', hariIni);
  const arus = arusKas(buku, isi.catatan, periode);
  const sebelum = periode.periode === 'SEMUA' ? null : rentangSebelum(periode);
  // Periode sebelum buku dimulai tidak punya data yang utuh, jadi tidak dibandingkan
  const lalu = sebelum && sebelum.dari >= buku.tanggal_mulai ? arusKas(buku, isi.catatan, sebelum) : null;
  const sebutan = sebelum ? sebutRentang(sebelum) : '';
  const dipakai = isi.catatan.filter((c) => dalamRentang(c.tanggal, periode));
  const sisa = saldoLaci(buku, isi.catatan);
  const temuan = periksa(buku, isi.catatan, periode, material).filter((t) => t.catatan.length > 0);
  const sejak = hariSejakHitung(isi.hitung, hariIni);
  const bulanIni = hariIni.slice(0, 7);
  return (
    <>
      <Judul judul="Ringkasan" ket={`Uang masuk, pengeluaran, dan sisa laci. ${sebutRentang(periode)}.`} />
      <PilihPeriode nilai={periode} ubah={setPeriode} hariIni={hariIni} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="col-span-2 grid lg:col-span-1">
          <Angka
            label="Sisa di Laci Sekarang" nilai={rupiah(sisa)} minus={sisa < 0} href="/kasku?aksi=hitung"
            ket={sejak === null ? 'Uang di laci belum pernah dihitung' : sejak === 0 ? 'Sudah dihitung hari ini' : `Terakhir dihitung ${sejak} hari lalu`}
          />
        </div>
        <Angka label="Uang Masuk Laci" nilai={rupiah(arus.masuk)} ket={lalu && banding(arus.masuk, lalu.masuk, sebutan)} href={`/kasku/catatan${kueriPeriode(periode, { jenis: 'masuk' })}`} />
        <Angka label="Pengeluaran" nilai={rupiah(arus.keluar)} ket={lalu && banding(arus.keluar, lalu.keluar, sebutan)} href={`/kasku/catatan${kueriPeriode(periode, { jenis: 'keluar' })}`} />
        <Angka label="Untuk Proyek" nilai={rupiah(arus.proyek)} ket={arus.keluar > 0 && `${persen((arus.proyek / arus.keluar) * 100)} dari pengeluaran`} href="/kasku/proyek" />
        <Angka label="Pengeluaran Harian" nilai={rupiah(arus.harian)} ket={arus.keluar > 0 && `${persen((arus.harian / arus.keluar) * 100)} dari pengeluaran`} href={`/kasku/catatan${kueriPeriode(periode, { proyek: 'harian' })}`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Kartu className="lg:col-span-2" judul="Pengeluaran per Bulan" ket="Paling lama 12 bulan terakhir. Ketuk satu bulan untuk melihat catatannya." aksi={<TautanKartu href="/kasku/laporan?periode=SEMUA&menurut=BULAN">Lihat Laporan</TautanKartu>}>
          <GrafikBulan
            data={pengeluaranPerBulan(isi.catatan, buku.tanggal_mulai.slice(0, 7), bulanIni)}
            href={(b) => `/kasku/catatan${kueriPeriode({ periode: 'PILIH', dari: `${b}-01`, sampai: geserHari(`${geserBulan(b, 1)}-01`, -1) }, { jenis: 'keluar' })}`}
          />
        </Kartu>
        <Kartu judul="Perlu Diperiksa" ket={sebutRentang(periode)} aksi={<TautanKartu href={`/kasku/periksa${kueriPeriode(periode)}`}>Lihat Semua</TautanKartu>}>
          {(sejak === null || sejak > BATAS_HITUNG) && (
            <a href="/kasku?aksi=hitung" className="flex min-h-[44px] items-center justify-between gap-3 text-sm font-semibold text-slate-900">Hitung Uang di Laci <Badge nada="kuning">{sejak === null ? 'Belum pernah' : `${sejak} hari lalu`}</Badge></a>
          )}
          {temuan.length === 0 ? (
            <p className="text-sm text-slate-500">Tidak ada catatan yang perlu diperiksa.</p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {temuan.map((t) => (
                <li key={t.id}><a href={`/kasku/periksa${kueriPeriode(periode)}#${t.id}`} className="flex min-h-[44px] items-center justify-between gap-3 text-sm font-semibold text-slate-900 hover:underline">{t.judul}<Badge nada={t.id === 'LACI_MINUS' ? 'merah' : t.id === 'DICORET' ? 'netral' : 'kuning'}>{t.catatan.length} catatan</Badge></a></li>
              ))}
            </ul>
          )}
        </Kartu>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Kartu judul="Pengeluaran per Proyek" aksi={<TautanKartu href={`/kasku/laporan${kueriPeriode(periode, { menurut: 'PROYEK' })}`}>Lihat Laporan</TautanKartu>}>
          <DaftarBagian data={kelompokkan(dipakai, 'PROYEK', isi.proyek, material)} href={(k) => `/kasku/catatan${kueriPeriode(periode, { proyek: k.kunci })}`} sisa="proyek lain" />
        </Kartu>
        <Kartu judul="Pengeluaran per Jenis" ket="Dikelompokkan otomatis dari keterangan." aksi={<TautanKartu href={`/kasku/laporan${kueriPeriode(periode, { menurut: 'JENIS' })}`}>Lihat Laporan</TautanKartu>}>
          <DaftarBagian data={kelompokkan(dipakai, 'JENIS', isi.proyek, material)} maks={7} href={(k) => `/kasku/catatan${kueriPeriode(periode, { kelompok: k.kunci })}`} />
        </Kartu>
      </div>
      <Kartu judul="Catatan Terakhir" aksi={<TautanKartu href={`/kasku/catatan${kueriPeriode(periode)}`}>Lihat Semua</TautanKartu>}>
        {dipakai.length === 0 ? <p className="text-sm text-slate-500">Belum ada catatan di periode ini.</p> : <DaftarCatatan catatan={urutkan(dipakai, 'BARU').slice(0, 8)} data={data} />}
      </Kartu>
    </>
  );
}
