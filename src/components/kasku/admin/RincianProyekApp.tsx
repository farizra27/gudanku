'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { NumberInput } from '@/components/ui/number-input';
import { SearchInput } from '@/components/ui/search-input';
import { simpanNilaiProyek } from '@/lib/kasku/db';
import { kelompokkan, pengeluaranPerBulan, statusKontrak, urutkan } from '@/lib/kasku/analisa';
import { NOMINAL_MAKS, persen, rekapProyek, rupiah, type Proyek } from '@/lib/kasku/hitung';
import { Angka, Badge, DaftarBagian, gayaIsian, gayaTombol, GrafikBulan, HalamanAdmin, Isian, Judul, Kartu, Kosong, TANPA_CETAK, TautanKartu, type DataAdmin } from './Bagian';
import { DaftarCatatan, Dialog, tanggalPenuh } from './DetailCatatan';

export function RincianProyekApp() {
  return <HalamanAdmin judul="Rincian Proyek">{(d) => <RincianProyek data={d} />}</HalamanAdmin>;
}

const NADA = { Aman: 'hijau', Waspada: 'kuning', 'Lewat Kontrak': 'merah' } as const;
const idAlamat = () => new URLSearchParams(window.location.search).get('id');

function RincianProyek({ data }: { data: DataAdmin }) {
  const [id, setId] = useState(idAlamat);
  // Tombol Kembali browser dan HP menutup rincian, bukan keluar dari halaman
  useEffect(() => {
    const mundur = () => setId(idAlamat());
    window.addEventListener('popstate', mundur);
    return () => window.removeEventListener('popstate', mundur);
  }, []);
  const buka = (x: string | null) => {
    window.history.pushState(null, '', x ? `/kasku/proyek?id=${encodeURIComponent(x)}` : '/kasku/proyek');
    setId(x);
    window.scrollTo(0, 0);
  };
  const p = id ? data.isi.proyek.find((x) => x.id === id) : undefined;
  return p ? <SatuProyek key={p.id} p={p} data={data} kembali={() => buka(null)} /> : <DaftarProyek data={data} buka={buka} />;
}

function BatangKontrak({ biaya, kontrak }: { biaya: number; kontrak: number }) {
  const st = statusKontrak(biaya, kontrak);
  if (!st) return <p className="text-xs text-slate-500">Nilai kontrak belum diisi, jadi keuntungan belum bisa dihitung.</p>;
  const warna = { Aman: 'bg-emerald-600', Waspada: 'bg-amber-500', 'Lewat Kontrak': 'bg-red-600' }[st.status];
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-xs text-slate-600"><span>Biaya terpakai {persen(st.persen)} dari nilai kontrak</span><Badge nada={NADA[st.status]}>{st.status}</Badge></div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200"><i className={`block h-2 ${warna}`} style={{ width: `${Math.min(100, st.persen)}%` }} /></div>
    </div>
  );
}

function DaftarProyek({ data, buka }: { data: DataAdmin; buka: (id: string) => void }) {
  const { isi } = data;
  const [cari, setCari] = useState('');
  const semua = isi.proyek.map((p) => ({ p, r: rekapProyek(p, isi.catatan) })).filter(({ p, r }) => !p.hilang || r.biaya > 0 || p.nilai_kontrak > 0);
  const hasil = semua.filter(({ p }) => p.nama.toLowerCase().includes(cari.trim().toLowerCase())).sort((a, b) => a.p.status.localeCompare(b.p.status) || b.r.biaya - a.r.biaya || a.p.nama.localeCompare(b.p.nama, 'id'));
  return (
    <>
      <Judul judul="Rincian Proyek" ket={`Biaya, keuntungan, dan catatan tiap proyek. ${semua.length} proyek dari GudanKu, RaB.Ku, dan UpahKu.`} />
      <SearchInput value={cari} onValueChange={setCari} placeholder="Cari proyek..." aria-label="Cari proyek" className={gayaIsian} wrapperClassName={TANPA_CETAK} />
      {hasil.length === 0 ? (
        <Kosong>{semua.length === 0 ? 'Belum ada proyek di GudanKu atau RaB.Ku.' : 'Tidak ada proyek dengan nama ini.'}</Kosong>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {hasil.map(({ p, r }) => (
            <li key={p.id}>
              <button type="button" onClick={() => buka(p.id)} className="flex h-full w-full flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 text-left shadow-sm hover:border-slate-400">
                <span className="flex w-full items-start justify-between gap-2"><strong className="min-w-0 text-sm font-bold text-slate-900 [overflow-wrap:anywhere]">{p.nama}</strong><Badge nada={p.status === 'berjalan' ? 'kuning' : 'hijau'}>{p.status === 'berjalan' ? 'Berjalan' : 'Ditutup'}</Badge></span>
                <span className="grid w-full grid-cols-2 gap-2 text-xs text-slate-500">
                  <span>Biaya<strong className="block text-sm text-slate-900">{rupiah(r.biaya)}</strong></span>
                  <span>Keuntungan<strong className={`block text-sm ${r.margin !== null && r.keuntungan < 0 ? 'text-red-700 dark:text-red-300' : 'text-slate-900'}`}>{r.margin === null ? 'Belum bisa dihitung' : rupiah(r.keuntungan)}</strong></span>
                </span>
                <span className="mt-auto block w-full"><BatangKontrak biaya={r.biaya} kontrak={p.nilai_kontrak} /></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function SatuProyek({ p, data, kembali }: { p: Proyek; data: DataAdmin; kembali: () => void }) {
  const { isi, material, hariIni } = data;
  const [ubah, setUbah] = useState(false);
  const catatan = isi.catatan.filter((c) => c.jenis === 'keluar' && c.proyek_id === p.id);
  const aktif = catatan.filter((c) => !c.dicoret);
  const r = rekapProyek(p, isi.catatan);
  const ada = r.margin !== null;
  const tanggal = aktif.map((c) => c.tanggal).sort();
  const semua = `/kasku/catatan?periode=SEMUA&proyek=${encodeURIComponent(p.id)}`;
  return (
    <>
      <button type="button" onClick={kembali} className={`inline-flex min-h-[44px] w-fit items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 ${TANPA_CETAK}`}><ArrowLeft className="h-4 w-4" /> Semua Proyek</button>
      <Judul judul={p.nama} ket={tanggal.length === 0 ? 'Belum ada biaya yang dicatat untuk proyek ini.' : `${aktif.length} catatan biaya · ${tanggalPenuh(tanggal[0])} sampai ${tanggalPenuh(tanggal[tanggal.length - 1])}`}>
        <button type="button" className={gayaTombol(true)} onClick={() => setUbah(true)}>Edit Nilai Proyek</button>
      </Judul>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
        <Angka label="Nilai Kontrak" nilai={ada ? rupiah(p.nilai_kontrak) : 'Belum diisi'} />
        <Angka label="Biaya" nilai={rupiah(r.biaya)} href={semua} />
        <Angka label="Keuntungan" nilai={ada ? rupiah(r.keuntungan) : '-'} minus={ada && r.keuntungan < 0} ket={ada && (p.status === 'berjalan' ? 'Sementara' : 'Final')} />
        <Angka label="Margin" nilai={r.margin === null ? '-' : persen(r.margin)} minus={r.margin !== null && r.margin < 0} />
        <Angka label="Sudah Diterima" nilai={rupiah(p.diterima_klien)} ket="Dari klien" />
        <Angka label="Belum Diterima" nilai={ada ? rupiah(r.belumDiterima) : '-'} ket="Dari klien" />
      </div>
      <Kartu><BatangKontrak biaya={r.biaya} kontrak={p.nilai_kontrak} /></Kartu>
      <div className="grid gap-4 lg:grid-cols-3">
        <Kartu judul="Biaya per Bulan">
          {tanggal.length === 0 ? <p className="text-sm text-slate-500">Belum ada biaya.</p> : <GrafikBulan data={pengeluaranPerBulan(aktif, tanggal[0].slice(0, 7), p.status === 'berjalan' ? hariIni.slice(0, 7) : tanggal[tanggal.length - 1].slice(0, 7))} />}
        </Kartu>
        <Kartu judul="Biaya per Jenis" ket="Dikelompokkan otomatis dari keterangan."><DaftarBagian data={kelompokkan(aktif, 'JENIS', isi.proyek, material)} maks={7} href={(k) => `${semua}&kelompok=${encodeURIComponent(k.kunci)}`} /></Kartu>
        <Kartu judul="Biaya Terbesar" ket="Keterangan yang sama digabung."><DaftarBagian data={kelompokkan(aktif, 'KETERANGAN', isi.proyek, material)} sisa="keterangan lain" /></Kartu>
      </div>
      <Kartu judul="Catatan Terakhir" aksi={<TautanKartu href={semua}>Lihat Semua</TautanKartu>}>
        {catatan.length === 0 ? <p className="text-sm text-slate-500">Belum ada catatan untuk proyek ini.</p> : <DaftarCatatan catatan={urutkan(catatan, 'BARU').slice(0, 15)} data={data} />}
      </Kartu>
      {ubah && <EditNilai p={p} tutup={() => setUbah(false)} sukses={data.sukses} />}
    </>
  );
}

function EditNilai({ p, tutup, sukses }: { p: Proyek; tutup: () => void; sukses: (t: string) => void }) {
  const [nilai, setNilai] = useState(p.nilai_kontrak);
  const [terima, setTerima] = useState(p.diterima_klien);
  const [status, setStatus] = useState(p.status);
  const [gagal, setGagal] = useState('');
  const simpan = async () => {
    if (Math.max(nilai, terima) > NOMINAL_MAKS) return setGagal('Jumlahnya terlalu besar. Periksa jumlah nolnya.');
    try {
      await simpanNilaiProyek(p.id, { nilai_kontrak: nilai, diterima_klien: terima, status });
      sukses('Nilai proyek berhasil diperbarui.');
      tutup();
    } catch {
      setGagal('Belum tersimpan. Coba lagi.');
    }
  };
  return (
    <Dialog
      judul="Edit Nilai Proyek"
      tutup={tutup}
      kaki={<><button type="button" className={gayaTombol()} onClick={tutup}>Batal</button><button type="button" className={gayaTombol(true)} onClick={() => void simpan()}>Simpan</button></>}
    >
      <p className="font-semibold text-slate-900">{p.nama}</p>
      <Isian label="Nilai Kontrak (termasuk tambahan)"><NumberInput inputMode="numeric" placeholder="Rp. 0" className={gayaIsian} value={nilai || ''} onChange={(e) => setNilai(Number(e.target.value) || 0)} /></Isian>
      <Isian label="Sudah Diterima dari Klien"><NumberInput inputMode="numeric" placeholder="Rp. 0" className={gayaIsian} value={terima || ''} onChange={(e) => setTerima(Number(e.target.value) || 0)} /></Isian>
      <Isian label="Status">
        <select className={gayaIsian} value={status} onChange={(e) => setStatus(e.target.value as Proyek['status'])}><option value="berjalan">Berjalan</option><option value="ditutup">Ditutup</option></select>
      </Isian>
      {gagal && <p role="alert" className="font-semibold text-red-700 dark:text-red-300">{gagal}</p>}
    </Dialog>
  );
}
