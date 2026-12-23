'use client';

import React, { useEffect, useState } from 'react';
import { ImageIcon, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { coretCatatan, pindahkanCatatan } from '@/lib/kasku/db';
import { ambilPencoret } from '@/lib/kasku/sinkron';
import { modeOnline } from '@/lib/kasku/admin';
import { adaNota, jenisPengeluaran, pasanganPindah } from '@/lib/kasku/analisa';
import { dampakLaci, rupiah, saldoLaci, tanggalPendek, type Catatan, type Proyek } from '@/lib/kasku/hitung';
import { FotoCatatan } from '../Sinkron';
import { Badge, gayaIsian, gayaTombol, Isian, TANPA_CETAK, type DataAdmin } from './Bagian';

export const tanggalPenuh = (t: string) => `${tanggalPendek(t)} ${t.slice(0, 4)}`;
export const waktu = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const HARIAN = 'Pengeluaran Harian';
export function untuk(c: Catatan, proyek: Map<string, Proyek>): string {
  if (c.jenis === 'masuk') return 'Uang Masuk';
  if (c.jenis === 'selisih') return 'Selisih Laci';
  return c.proyek_id ? proyek.get(c.proyek_id)?.nama ?? 'Proyek' : HARIAN;
}

export function Nominal({ c }: { c: Catatan }) {
  const n = c.jenis === 'keluar' ? -c.nominal : c.nominal;
  return (
    <strong className={cn('whitespace-nowrap font-bold', c.dicoret ? 'text-slate-500 line-through' : n < 0 ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300')}>
      {n < 0 ? '-' : '+'}{rupiah(Math.abs(n))}
    </strong>
  );
}

/** Dialog standar GudanKu: di tengah, jarak 16px, tutup dengan Escape atau ketuk di luar. */
export function Dialog({ judul, tutup, children, kaki }: { judul: string; tutup: () => void; children: React.ReactNode; kaki?: React.ReactNode }) {
  useEffect(() => {
    const tekan = (e: KeyboardEvent) => { if (e.key === 'Escape') tutup(); };
    const semula = document.activeElement as HTMLElement | null;
    window.addEventListener('keydown', tekan);
    return () => {
      window.removeEventListener('keydown', tekan);
      semula?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className={cn('fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4', TANPA_CETAK)} onClick={tutup}>
      <div role="dialog" aria-modal="true" aria-label={judul} onClick={(e) => e.stopPropagation()} className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-sheet bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <h2 className="min-w-0 py-2 text-base font-bold text-slate-900 [overflow-wrap:anywhere]">{judul}</h2>
          <button type="button" autoFocus aria-label="Tutup" onClick={tutup} className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex flex-col gap-3 overflow-y-auto p-4 text-sm text-slate-700">{children}</div>
        {kaki && <div className="flex gap-2 border-t border-slate-200 p-4 [&>*]:flex-1">{kaki}</div>}
      </div>
    </div>
  );
}

const Baris = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex justify-between gap-4 border-b border-slate-200 py-2 last:border-0">
    <dt className="shrink-0 text-slate-500">{label}</dt>
    <dd className="min-w-0 text-right font-semibold text-slate-900 [overflow-wrap:anywhere]">{children}</dd>
  </div>
);

export function DetailCatatan({ c, data, tutup }: { c: Catatan; data: DataAdmin; tutup: () => void }) {
  const { isi, buku, material, sukses } = data;
  const [langkah, setLangkah] = useState<'lihat' | 'coret' | 'pindah'>('lihat');
  const [tujuan, setTujuan] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const [gagal, setGagal] = useState(false);
  const [pencoret, setPencoret] = useState<string | null>(null);
  useEffect(() => {
    if (!c.dicoret || !modeOnline) return;
    let batal = false;
    ambilPencoret(c.id).then((n) => { if (!batal) setPencoret(n); }, () => undefined);
    return () => { batal = true; };
  }, [c.id, c.dicoret]);
  const proyek = new Map(isi.proyek.map((p) => [p.id, p]));
  const pindah = pasanganPindah(isi.catatan);
  const asal = pindah.get(c.id);
  const jadi = [...pindah].find(([, l]) => l.id === c.id)?.[0];
  const baru = jadi ? isi.catatan.find((x) => x.id === jadi) : undefined;
  const pilihan = isi.proyek.filter((p) => p.status === 'berjalan' && !p.hilang && p.id !== c.proyek_id).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  const sisa = saldoLaci(buku, isi.catatan);

  const kerjakan = async (kerja: () => Promise<void>, pesan: string) => {
    setSibuk(true);
    setGagal(false);
    try {
      await kerja();
      sukses(pesan);
      tutup();
    } catch {
      setGagal(true);
      setSibuk(false);
    }
  };

  if (langkah === 'coret') {
    return (
      <Dialog
        judul="Coret Catatan?"
        tutup={tutup}
        kaki={
          <>
            <button type="button" className={gayaTombol()} disabled={sibuk} onClick={() => setLangkah('lihat')}>Batal</button>
            <button type="button" disabled={sibuk} className={cn(gayaTombol(), 'border-transparent bg-red-600 text-white hover:bg-red-700')} onClick={() => kerjakan(() => coretCatatan(c.id), 'Catatan berhasil dicoret.')}>Ya, Coret</button>
          </>
        }
      >
        <p><strong>{c.keterangan}</strong>, {rupiah(c.nominal)}</p>
        <p>Catatan tetap terlihat bergaris, tetapi tidak dihitung lagi. Coretan tidak bisa dibatalkan.</p>
        {dampakLaci(c) !== 0 && <p>Sisa uang di laci menjadi <strong>{rupiah(sisa - dampakLaci(c))}</strong>.</p>}
        {gagal && <p role="alert" className="font-semibold text-red-700 dark:text-red-300">Belum tersimpan. Coba lagi.</p>}
      </Dialog>
    );
  }
  if (langkah === 'pindah') {
    return (
      <Dialog
        judul="Pindahkan Catatan"
        tutup={tutup}
        kaki={
          <>
            <button type="button" className={gayaTombol()} disabled={sibuk} onClick={() => setLangkah('lihat')}>Batal</button>
            <button type="button" className={gayaTombol(true)} disabled={sibuk || !tujuan} onClick={() => kerjakan(() => pindahkanCatatan(c.id, tujuan === 'harian' ? null : tujuan), 'Catatan berhasil dipindahkan.')}>Pindahkan</button>
          </>
        }
      >
        <p><strong>{c.keterangan}</strong>, {rupiah(c.nominal)}, sekarang di <strong>{untuk(c, proyek)}</strong>.</p>
        <Isian label="Pindahkan ke">
          <select className={gayaIsian} value={tujuan} onChange={(e) => setTujuan(e.target.value)}>
            <option value="">Pilih proyek</option>
            {c.proyek_id && <option value="harian">{HARIAN}</option>}
            {pilihan.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
          </select>
        </Isian>
        <p className="text-xs text-slate-500">Catatan lama dicoret dan catatan baru dibuat dengan tanggal serta jumlah yang sama.</p>
        {gagal && <p role="alert" className="font-semibold text-red-700 dark:text-red-300">Belum tersimpan. Coba lagi.</p>}
      </Dialog>
    );
  }
  return (
    <Dialog
      judul={c.keterangan || 'Detail Catatan'}
      tutup={tutup}
      kaki={
        c.dicoret ? undefined : (
          <>
            {c.jenis === 'keluar' && (pilihan.length > 0 || c.proyek_id) && <button type="button" className={gayaTombol()} onClick={() => setLangkah('pindah')}>Pindahkan</button>}
            <button type="button" className={cn(gayaTombol(), 'text-red-700 dark:text-red-300')} onClick={() => setLangkah('coret')}>Coret</button>
          </>
        )
      }
    >
      <div className="flex items-center justify-between gap-3 text-lg">
        <Nominal c={c} />
        {c.dicoret && <Badge nada="merah">{baru ? 'Dipindahkan' : 'Dicoret'}</Badge>}
      </div>
      <dl>
        <Baris label="Tanggal">{tanggalPenuh(c.tanggal)}</Baris>
        <Baris label="Untuk">{untuk(c, proyek)}</Baris>
        {c.jenis === 'keluar' && <Baris label="Jenis Pengeluaran">{jenisPengeluaran(c.keterangan, material)}</Baris>}
        {c.jenis === 'keluar' && <Baris label="Dibayar dari">{c.dari === 'laci' ? 'Laci' : 'Bank'}</Baris>}
        <Baris label="Dicatat">{waktu(c.dibuat)}</Baris>
        {c.oleh && <Baris label="Dicatat oleh">{c.oleh}</Baris>}
        {asal && <Baris label="Dipindah dari">{untuk(asal, proyek)}</Baris>}
        {baru && <Baris label="Dipindah ke">{untuk(baru, proyek)}</Baris>}
        {c.dicoret && <Baris label={baru ? 'Dipindahkan' : 'Dicoret'}>{waktu(c.dicoret)}</Baris>}
        {pencoret && <Baris label={baru ? 'Dipindahkan oleh' : 'Dicoret oleh'}>{pencoret}</Baris>}
      </dl>
      {adaNota(c) ? <FotoCatatan key={c.id} c={c} /> : c.jenis === 'keluar' && <p className="text-xs text-slate-500">Belum ada foto nota.</p>}
    </Dialog>
  );
}

const Tanda = ({ c }: { c: Catatan }) => (
  <>
    {adaNota(c) && <ImageIcon aria-label="Ada foto nota" className="h-3.5 w-3.5 shrink-0 text-slate-500" />}
    {c.dicoret && <Badge nada="merah">Dicoret</Badge>}
  </>
);

/** Tabel di web, kartu di HP. Ketuk satu catatan untuk membuka detailnya. */
export function DaftarCatatan({ catatan, data }: { catatan: Catatan[]; data: DataAdmin }) {
  const [buka, setBuka] = useState<string | null>(null);
  const proyek = new Map(data.isi.proyek.map((p) => [p.id, p]));
  const terbuka = buka ? data.isi.catatan.find((c) => c.id === buka) : undefined;
  const th = 'whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-semibold text-slate-600';
  const td = 'border-b border-slate-200 px-3 py-2.5 align-middle text-slate-700';
  return (
    <>
      <ul className="flex flex-col divide-y divide-slate-200 md:hidden print:hidden">
        {catatan.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => setBuka(c.id)} className="flex min-h-[60px] w-full items-center justify-between gap-3 py-2.5 text-left">
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex items-center gap-1.5"><span className={cn('truncate text-sm font-semibold text-slate-900', c.dicoret && 'text-slate-500 line-through')}>{c.keterangan}</span><Tanda c={c} /></span>
                <span className="text-xs text-slate-500">{tanggalPenuh(c.tanggal)} · {untuk(c, proyek)}{c.jenis === 'keluar' && c.dari === 'bank' && ' · Bank'}</span>
                {c.oleh && <span className="text-xs text-slate-500">Dicatat oleh {c.oleh}</span>}
              </span>
              <span className="shrink-0 text-sm"><Nominal c={c} /></span>
            </button>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block print:block">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className={th}>Tanggal</th><th className={th}>Keterangan</th><th className={th}>Untuk</th><th className={th}>Jenis Pengeluaran</th><th className={th}>Dibayar dari</th><th className={th}>Dicatat oleh</th><th className={cn(th, 'text-right')}>Jumlah</th>
            </tr>
          </thead>
          <tbody>
            {catatan.map((c) => (
              <tr key={c.id} onClick={() => setBuka(c.id)} className="cursor-pointer hover:bg-slate-50">
                <td className={cn(td, 'whitespace-nowrap')}>{tanggalPenuh(c.tanggal)}</td>
                <td className={td}>
                  <span className="flex items-center gap-1.5">
                    <button type="button" className={cn('min-h-[28px] text-left font-semibold text-slate-900 underline-offset-2 hover:underline', c.dicoret && 'text-slate-500 line-through')}>{c.keterangan}</button>
                    <Tanda c={c} />
                  </span>
                </td>
                <td className={td}>{untuk(c, proyek)}</td>
                <td className={td}>{c.jenis === 'keluar' && jenisPengeluaran(c.keterangan, data.material)}</td>
                <td className={td}>{c.jenis === 'keluar' && (c.dari === 'laci' ? 'Laci' : 'Bank')}</td>
                <td className={td}>{c.oleh}</td>
                <td className={cn(td, 'text-right')}><Nominal c={c} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {terbuka && <DetailCatatan key={terbuka.id} c={terbuka} data={data} tutup={() => setBuka(null)} />}
    </>
  );
}

