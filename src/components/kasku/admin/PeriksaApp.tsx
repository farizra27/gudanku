'use client';

import React, { useEffect } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { BATAS_HITUNG, hariSejakHitung, periksa } from '@/lib/kasku/analisa';
import { Badge, gayaTombol, HalamanAdmin, Judul, Kartu, Kosong, PilihPeriode, sebutRentang, usePeriode, type DataAdmin } from './Bagian';
import { DaftarCatatan } from './DetailCatatan';

const AWAL = 10;

export function PeriksaApp() {
  return <HalamanAdmin judul="Perlu Diperiksa">{(d) => <Periksa data={d} />}</HalamanAdmin>;
}

function Periksa({ data }: { data: DataAdmin }) {
  const { isi, buku, material, hariIni } = data;
  const [periode, setPeriode] = usePeriode('BULAN_INI', hariIni);
  const [penuh, setPenuh] = React.useState<string[]>([]);
  const temuan = periksa(buku, isi.catatan, periode, material);
  const ada = temuan.filter((t) => t.catatan.length > 0);
  const aman = temuan.filter((t) => t.catatan.length === 0);
  const sejak = hariSejakHitung(isi.hitung, hariIni);
  // Bagian baru ada setelah data terbaca, jadi tautan dari Ringkasan digulir di sini
  useEffect(() => {
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);
  return (
    <>
      <Judul judul="Perlu Diperiksa" ket={`Catatan yang sebaiknya dilihat lagi. Semuanya hanya petunjuk, belum tentu salah. ${sebutRentang(periode)}.`} />
      <PilihPeriode nilai={periode} ubah={setPeriode} hariIni={hariIni} />
      {(sejak === null || sejak > BATAS_HITUNG) && (
        <Kartu judul="Hitung Uang di Laci" ket={sejak === null ? 'Uang di laci belum pernah dicocokkan dengan catatan.' : `Terakhir dihitung ${sejak} hari lalu.`} aksi={<a href="/kasku?aksi=hitung" className={gayaTombol(true)}>Hitung Sekarang</a>}>{null}</Kartu>
      )}
      {ada.length === 0 && <Kosong>Tidak ada catatan yang perlu diperiksa di periode ini.</Kosong>}
      {ada.map((t) => {
        const semua = penuh.includes(t.id);
        return (
          <div key={t.id} id={t.id} className="scroll-mt-20">
            <Kartu judul={t.judul} ket={t.keterangan} aksi={<Badge nada={t.id === 'LACI_MINUS' ? 'merah' : t.id === 'DICORET' ? 'netral' : 'kuning'}>{t.catatan.length} catatan</Badge>}>
              <DaftarCatatan catatan={semua ? t.catatan : t.catatan.slice(0, AWAL)} data={data} />
              {!semua && t.catatan.length > AWAL && <button type="button" className={gayaTombol()} onClick={() => setPenuh([...penuh, t.id])}>Tampilkan Semua ({t.catatan.length})</button>}
            </Kartu>
          </div>
        );
      })}
      {aman.length > 0 && (
        <Kartu judul="Tidak Ada Temuan">
          <ul className="grid gap-2 text-sm text-slate-600 sm:grid-cols-2 lg:grid-cols-3">
            {aman.map((t) => <li key={t.id} className="flex items-center gap-2"><CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-600" />{t.judul}</li>)}
          </ul>
        </Kartu>
      )}
    </>
  );
}
