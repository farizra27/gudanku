'use client';

import React, { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { NumberInput } from '@/components/ui/number-input';
import { SearchInput } from '@/components/ui/search-input';
import {
  adaNota, arusKas, daftarPencatat, HARIAN, JENIS_PENGELUARAN, jenisPengeluaran, saring, SARINGAN_KOSONG, urutkan, type Saringan, type Urutan,
} from '@/lib/kasku/analisa';
import { rupiah } from '@/lib/kasku/hitung';
import type { XCell } from '@/lib/rab/xlsxWriter';
import { gayaIsian, gayaTombol, HalamanAdmin, Isian, Judul, Kartu, Kosong, PilihPeriode, sebutRentang, TANPA_CETAK, TombolExcel, usePeriode, type DataAdmin } from './Bagian';
import { DaftarCatatan, untuk, waktu } from './DetailCatatan';

const HALAMAN = 100;
type Pilihan = Omit<Saringan, 'dari' | 'sampai' | 'cari'>;
const { dari: _d, sampai: _s, cari: _c, ...PILIHAN_KOSONG } = SARINGAN_KOSONG;

export function SemuaCatatanApp() {
  return <HalamanAdmin judul="Semua Catatan">{(d) => <SemuaCatatan data={d} />}</HalamanAdmin>;
}

/** Hanya nilai yang dikenal yang diambil dari alamat halaman. */
function dariAlamat(): Pilihan {
  const q = new URLSearchParams(window.location.search);
  const satu = <T extends string>(k: string, boleh: readonly T[]) => boleh.find((b) => b === q.get(k));
  return {
    ...PILIHAN_KOSONG,
    jenis: satu('jenis', ['masuk', 'keluar', 'selisih'] as const) ?? '',
    sumber: satu('sumber', ['laci', 'bank'] as const) ?? '',
    kelompok: satu('kelompok', JENIS_PENGELUARAN) ?? '',
    proyek: q.get('proyek') ?? '',
    pencatat: q.get('pencatat') ?? '',
  };
}

function SemuaCatatan({ data }: { data: DataAdmin }) {
  const { isi, material, hariIni } = data;
  const [periode, setPeriode] = usePeriode('BULAN_INI', hariIni);
  const [cari, setCari] = useState(() => new URLSearchParams(window.location.search).get('cari') ?? '');
  const [f, setF] = useState<Pilihan>(dariAlamat);
  const [buka, setBuka] = useState(false);
  const [urutan, setUrutan] = useState<Urutan>('BARU');
  const [batas, setBatas] = useState(HALAMAN);
  const atur = (x: Partial<Pilihan>) => { setF({ ...f, ...x }); setBatas(HALAMAN); };

  const terpasang = (Object.keys(PILIHAN_KOSONG) as (keyof Pilihan)[]).filter((k) => f[k] !== PILIHAN_KOSONG[k]).length;
  const hasil = urutkan(saring(isi.catatan, { ...f, dari: periode.dari, sampai: periode.sampai, cari }, isi.proyek, material), urutan);
  const jumlah = arusKas({ ...data.buku, saldo_awal: 0 }, hasil, { dari: '', sampai: '' });
  const nama = new Map(isi.proyek.map((p) => [p.id, p]));
  const pencatat = daftarPencatat(isi);

  const excel = () => [{
    name: 'Semua Catatan',
    colWidths: [13, 34, 26, 18, 14, 16, 16, 20, 20, 12, 20],
    rows: [
      [{ v: `Semua Catatan, ${sebutRentang(periode)}`, s: 'title' as const }],
      ['Tanggal', 'Keterangan', 'Untuk', 'Jenis Pengeluaran', 'Dibayar dari', 'Masuk', 'Keluar', 'Dicatat oleh', 'Waktu dicatat', 'Foto nota', 'Status'].map((v): XCell => ({ v, s: 'header' })),
      ...hasil.map((c): XCell[] => {
        const keluar = c.jenis === 'keluar';
        const n = Math.abs(c.nominal);
        const minus = keluar || c.nominal < 0;
        return [
          { v: c.tanggal }, { v: c.keterangan }, { v: untuk(c, nama) }, { v: keluar ? jenisPengeluaran(c.keterangan, material) : '' }, { v: keluar ? (c.dari === 'laci' ? 'Laci' : 'Bank') : '' },
          { v: minus ? null : n, s: 'plainMoney' }, { v: minus ? n : null, s: 'plainMoney' }, { v: c.oleh ?? '' }, { v: waktu(c.dibuat) }, { v: adaNota(c) ? 'Ada' : '' }, { v: c.dicoret ? 'Dicoret, tidak dihitung' : '' },
        ];
      }),
    ],
  }];

  return (
    <>
      <Judul judul="Semua Catatan" ket={<>Cari dan saring seluruh isi buku kas. {hasil.length} catatan · {sebutRentang(periode)}.</>}>
        <TombolExcel nama="semua-catatan" buat={excel} mati={hasil.length === 0} sukses={data.sukses} />
      </Judul>
      <Kartu className={TANPA_CETAK}>
        <div className="flex gap-2">
          <SearchInput value={cari} onValueChange={(t) => { setCari(t); setBatas(HALAMAN); }} placeholder="Cari keterangan, proyek, jumlah..." aria-label="Cari catatan" className={gayaIsian} wrapperClassName="flex-1" />
          <button type="button" aria-expanded={buka} onClick={() => setBuka(!buka)} className={gayaTombol()}>
            <SlidersHorizontal aria-hidden="true" className="h-4 w-4" /> Filter{terpasang > 0 && ` · ${terpasang}`}
          </button>
        </div>
        <PilihPeriode nilai={periode} ubah={(p) => { setPeriode(p); setBatas(HALAMAN); }} hariIni={hariIni} />
        {(buka || terpasang > 0) && (
          <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 md:grid-cols-3 lg:grid-cols-5">
            <Isian label="Jenis Catatan">
              <select className={gayaIsian} value={f.jenis} onChange={(e) => atur({ jenis: e.target.value as Pilihan['jenis'] })}>
                <option value="">Semua</option><option value="keluar">Uang Keluar</option><option value="masuk">Uang Masuk</option><option value="selisih">Selisih Laci</option>
              </select>
            </Isian>
            <Isian label="Untuk">
              <select className={gayaIsian} value={f.proyek} onChange={(e) => atur({ proyek: e.target.value })}>
                <option value="">Semua</option><option value={HARIAN}>Pengeluaran Harian</option>
                {[...isi.proyek].sort((a, b) => a.nama.localeCompare(b.nama, 'id')).map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
              </select>
            </Isian>
            <Isian label="Jenis Pengeluaran">
              <select className={gayaIsian} value={f.kelompok} onChange={(e) => atur({ kelompok: e.target.value as Pilihan['kelompok'] })}>
                <option value="">Semua</option>{JENIS_PENGELUARAN.map((j) => <option key={j}>{j}</option>)}
              </select>
            </Isian>
            <Isian label="Dibayar dari">
              <select className={gayaIsian} value={f.sumber} onChange={(e) => atur({ sumber: e.target.value as Pilihan['sumber'] })}>
                <option value="">Semua</option><option value="laci">Laci</option><option value="bank">Bank</option>
              </select>
            </Isian>
            <Isian label="Dicatat oleh">
              <select className={gayaIsian} value={f.pencatat} onChange={(e) => atur({ pencatat: e.target.value })}>
                <option value="">Semua</option>{pencatat.map((p) => <option key={p}>{p}</option>)}
              </select>
            </Isian>
            <Isian label="Foto Nota">
              <select className={gayaIsian} value={f.nota} onChange={(e) => atur({ nota: e.target.value as Pilihan['nota'] })}>
                <option value="">Semua</option><option value="ada">Ada Nota</option><option value="tanpa">Tanpa Nota</option>
              </select>
            </Isian>
            <Isian label="Status">
              <select className={gayaIsian} value={f.status} onChange={(e) => atur({ status: e.target.value as Pilihan['status'] })}>
                <option value="aktif">Dihitung</option><option value="dicoret">Dicoret</option><option value="semua">Semua</option>
              </select>
            </Isian>
            <Isian label="Jumlah Minimal"><NumberInput inputMode="numeric" placeholder="Rp. 0" className={gayaIsian} value={f.min || ''} onChange={(e) => atur({ min: Number(e.target.value) || 0 })} /></Isian>
            <Isian label="Jumlah Maksimal"><NumberInput inputMode="numeric" placeholder="Tanpa batas" className={gayaIsian} value={f.maks || ''} onChange={(e) => atur({ maks: Number(e.target.value) || 0 })} /></Isian>
            <button type="button" className={`${gayaTombol()} self-end`} disabled={terpasang === 0} onClick={() => atur(PILIHAN_KOSONG)}>Hapus Filter</button>
          </div>
        )}
      </Kartu>
      {hasil.length === 0 ? (
        <Kosong>{isi.catatan.length === 0 ? 'Belum ada catatan di buku kas.' : 'Tidak ada catatan untuk filter ini.'}</Kosong>
      ) : (
        <Kartu>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
              <span>Masuk <strong className="text-slate-900">{rupiah(jumlah.masuk)}</strong></span>
              <span>Keluar <strong className="text-slate-900">{rupiah(jumlah.keluar)}</strong></span>
              {jumlah.selisih !== 0 && <span>Selisih laci <strong className="text-slate-900">{rupiah(jumlah.selisih)}</strong></span>}
              {f.status !== 'aktif' && <span>Catatan dicoret tidak dijumlah.</span>}
            </p>
            <select aria-label="Urutkan catatan" className={`${gayaIsian} sm:w-44`} value={urutan} onChange={(e) => setUrutan(e.target.value as Urutan)}>
              <option value="BARU">Terbaru</option><option value="LAMA">Terlama</option><option value="BESAR">Jumlah Terbesar</option><option value="KECIL">Jumlah Terkecil</option>
            </select>
          </div>
          <DaftarCatatan catatan={hasil.slice(0, batas)} data={data} />
          {hasil.length > batas && <button type="button" className={gayaTombol()} onClick={() => setBatas(batas + HALAMAN)}>Tampilkan {Math.min(HALAMAN, hasil.length - batas)} Lagi</button>}
        </Kartu>
      )}
    </>
  );
}
