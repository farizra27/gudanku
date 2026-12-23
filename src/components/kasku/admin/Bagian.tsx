'use client';

/** Bagian yang dipakai bersama oleh halaman Admin KasKu. Token dan gaya mengikuti GudanKu (Dsg.Sys-30.11.26). */
import React, { useEffect, useMemo, useState } from 'react';
import { liveQuery } from 'dexie';
import { CheckCircle2, ChevronRight, Download, Home, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { namaMaterial } from '@/lib/kasku/db';
import { unduh } from '@/lib/kasku/berkas';
import { buildXlsx, type XSheet } from '@/lib/rab/xlsxWriter';
import {
  daftarMaterial, PILIHAN_PERIODE, rentangPeriode, sebutRentang, type Kelompok, type Periode, type Rentang, type TitikBulan,
} from '@/lib/kasku/analisa';
import { namaBulan, persen, rupiah, tanggalLokal, type Buku, type IsiBuku } from '@/lib/kasku/hitung';
import { useIsiBuku, useServiceWorker } from '../useKasKu';
import { BarisSinkron, PilihanBuku, useMenungguBuku } from '../Sinkron';
import { Kop } from '../Kerangka';
import s from '../kasku.module.css';

export const TANPA_CETAK = s.tanpaCetak;
export const GULIR = s.gulir;
export const HANYA_CETAK = s.hanyaCetak;

export const gayaTombol = (utama = false) =>
  cn(
    'inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-control px-4 text-sm font-semibold disabled:opacity-50',
    utama ? 'bg-primary text-primary-fg hover:bg-primary-hover' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
  );
export const gayaIsian = 'h-11 min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900';

export interface DataAdmin {
  isi: IsiBuku;
  buku: Buku;
  material: Set<string>;
  hariIni: string;
  sukses: (teks: string) => void;
}

/** Nama Master Material di perangkat ini, dipakai untuk mengelompokkan pengeluaran. */
function useMaterial(): Set<string> {
  const [nama, setNama] = useState<string[]>([]);
  useEffect(() => {
    const l = liveQuery(namaMaterial).subscribe({ next: setNama, error: () => undefined });
    return () => l.unsubscribe();
  }, []);
  return useMemo(() => daftarMaterial(nama), [nama]);
}

export function HalamanAdmin({ judul, children }: { judul: string; children: (d: DataAdmin) => React.ReactNode }) {
  useServiceWorker();
  const { isi, gagal } = useIsiBuku();
  const material = useMaterial();
  const menunggu = useMenungguBuku();
  const [pesan, setPesan] = useState('');
  return (
    <div className={s.settings}>
      <Kop luas />
      <main className={cn('mx-auto flex w-full max-w-[1680px] flex-col gap-4 px-3 py-3 md:px-6 md:py-4', s.lembar)} aria-busy={!isi && !gagal}>
        <nav aria-label="Breadcrumb" className={cn('text-xs font-semibold', s.tanpaCetak)}>
          <ol className="flex items-center gap-1">
            <li>
              <a href="/kasku" className="inline-flex min-h-[28px] items-center gap-1 rounded-md px-1 text-slate-600 hover:bg-slate-200 hover:text-slate-900">
                <Home aria-hidden="true" className="h-3.5 w-3.5" /> KasKu
              </a>
            </li>
            <li className="flex items-center gap-1">
              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />
              <span aria-current="page" className="px-1 font-bold text-slate-900">{judul}</span>
            </li>
          </ol>
        </nav>
        {gagal ? (
          <Kosong>Data di browser ini tidak bisa dibaca. Tutup tab lain, lalu muat ulang.</Kosong>
        ) : !isi ? null : isi.buku ? (
          <>
            <PilihanBuku isi={isi} />
            {children({ isi, buku: isi.buku, material, hariIni: tanggalLokal(), sukses: setPesan })}
          </>
        ) : (
          <div className="flex flex-col items-start gap-3 rounded-card border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
            {menunggu ?? (
              <>
                <h1 className="text-xl font-bold text-slate-900">Buku kas belum dimulai</h1>
                <p>{judul} terisi sendiri setelah ada catatan di buku kas.</p>
                <a href="/kasku" className={gayaTombol(true)}>Mulai Buku Kas</a>
              </>
            )}
          </div>
        )}
      </main>
      {pesan && <PopSukses key={pesan} teks={pesan} tutup={() => setPesan('')} />}
    </div>
  );
}

/** Pop-up sukses GudanKu: tengah layar di HP, bar bawah di web. Hilang sendiri setelah 5 detik. */
function PopSukses({ teks, tutup }: { teks: string; tutup: () => void }) {
  useEffect(() => {
    const t = setTimeout(tutup, 5000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className={cn('pointer-events-none fixed inset-0 z-[80] flex items-center justify-center p-4 md:items-end md:p-6', s.tanpaCetak)}>
      <div role="status" className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-card border border-emerald-200 bg-white p-4 text-sm font-semibold text-slate-900 shadow-2xl md:max-w-2xl">
        <CheckCircle2 aria-hidden="true" className="h-6 w-6 shrink-0 text-emerald-600" />
        <span className="flex-1">{teks}</span>
        <button type="button" aria-label="Tutup" onClick={tutup} className="grid h-11 w-11 place-items-center rounded-control text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

export function Judul({ judul, ket, children }: { judul: string; ket: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{judul}</h1>
        <p className="text-xs text-slate-500 sm:text-sm">{ket}</p>
        <div className={s.tanpaCetak}><BarisSinkron /></div>
      </div>
      {children && <div className={cn('flex w-full gap-2 sm:w-auto [&>*]:flex-1', s.tanpaCetak)}>{children}</div>}
    </div>
  );
}

export function Kartu({ judul, ket, aksi, className, children }: { judul?: string; ket?: React.ReactNode; aksi?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn('flex min-w-0 flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm', className)}>
      {judul && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">{judul}</h2>
            {ket && <p className="text-xs text-slate-500">{ket}</p>}
          </div>
          {aksi}
        </div>
      )}
      {children}
    </section>
  );
}

export const Kosong = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-card border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">{children}</div>
);

export const TautanKartu = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} className={cn('inline-flex min-h-[44px] shrink-0 items-center text-xs font-bold text-slate-700 underline underline-offset-2 hover:text-slate-900', s.tanpaCetak)}>{children}</a>
);

const NADA = {
  netral: 'bg-slate-100 text-slate-700',
  hijau: 'bg-emerald-50 text-emerald-700',
  kuning: 'bg-amber-50 text-amber-700',
  merah: 'bg-red-50 text-red-700',
};
export const Badge = ({ nada = 'netral', children }: { nada?: keyof typeof NADA; children: React.ReactNode }) => (
  <span className={cn('inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium', NADA[nada])}>{children}</span>
);

export function Angka({ label, nilai, ket, minus, href }: { label: string; nilai: string; ket?: React.ReactNode; minus?: boolean; href?: string }) {
  const isi = (
    <>
      <span className="text-xs font-semibold text-slate-500">{label}</span>
      <strong className={cn('text-base font-bold leading-tight [overflow-wrap:anywhere] sm:text-lg 2xl:text-xl', minus ? 'text-red-700 dark:text-red-300' : 'text-slate-900')}>{nilai.replace('Rp. ', 'Rp.\u00a0')}</strong>
      {ket && <span className="text-xs text-slate-500">{ket}</span>}
    </>
  );
  const gaya = 'flex min-w-0 flex-col gap-1 rounded-card border border-slate-200 bg-white p-3.5 shadow-sm';
  return href ? <a href={href} className={cn(gaya, 'hover:border-slate-400')}>{isi}</a> : <div className={gaya}>{isi}</div>;
}

// ---------- Periode ----------

export function Chip({ aktif, klik, children }: { aktif: boolean; klik: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={aktif}
      onClick={klik}
      className={cn('min-h-[44px] shrink-0 whitespace-nowrap rounded-full border px-3.5 text-xs font-bold md:min-h-[36px]', aktif ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700')}
    >
      {children}
    </button>
  );
}

export interface PilihanPeriode extends Rentang {
  periode: Periode;
}

/** Nilai awal dari alamat halaman, supaya angka di halaman lain bisa membuka daftar dengan periode yang sama. */
export function usePeriode(awal: Exclude<Periode, 'PILIH'>, hariIni: string): [PilihanPeriode, (p: PilihanPeriode) => void] {
  return useState<PilihanPeriode>(() => {
    const q = new URLSearchParams(window.location.search);
    const p = q.get('periode');
    if (p === 'PILIH') return { periode: 'PILIH', dari: q.get('dari') ?? '', sampai: q.get('sampai') ?? '' };
    const kenal = PILIHAN_PERIODE.find((x) => x.id === p)?.id as Exclude<Periode, 'PILIH'> | undefined;
    return { periode: kenal ?? awal, ...rentangPeriode(kenal ?? awal, hariIni) };
  });
}

export function kueriPeriode(p: PilihanPeriode, lain: Record<string, string> = {}): string {
  return `?${new URLSearchParams({ periode: p.periode, ...(p.periode === 'PILIH' ? { dari: p.dari, sampai: p.sampai } : {}), ...lain })}`;
}

export function PilihPeriode({ nilai, ubah, hariIni }: { nilai: PilihanPeriode; ubah: (p: PilihanPeriode) => void; hariIni: string }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-2', s.tanpaCetak)}>
      <div role="group" aria-label="Periode" className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 md:mx-0 md:px-0">
        {PILIHAN_PERIODE.map((o) => (
          <Chip key={o.id} aktif={nilai.periode === o.id} klik={() => ubah(o.id === 'PILIH' ? { ...nilai, periode: 'PILIH' } : { periode: o.id, ...rentangPeriode(o.id, hariIni) })}>
            {o.label}
          </Chip>
        ))}
      </div>
      {nilai.periode === 'PILIH' && (
        <div className="grid grid-cols-2 gap-2 md:max-w-md">
          <Isian label="Dari Tanggal"><input type="date" className={gayaIsian} value={nilai.dari} max={nilai.sampai || undefined} onChange={(e) => ubah({ ...nilai, dari: e.target.value })} /></Isian>
          <Isian label="Sampai Tanggal"><input type="date" className={gayaIsian} value={nilai.sampai} min={nilai.dari || undefined} onChange={(e) => ubah({ ...nilai, sampai: e.target.value })} /></Isian>
        </div>
      )}
    </div>
  );
}

export const Isian = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600">{label}{children}</label>
);

// ---------- Grafik ----------

/** Lolos pemeriksaan buta warna dan kontras di latar Mode Siang (#fff) dan Mode Malam (#202020). */
const WARNA = { laci: '#2563eb', bank: '#d97706' };

function skala(maks: number): number[] {
  if (maks <= 0) return [0];
  const p = 10 ** Math.floor(Math.log10(maks / 3));
  const langkah = [1, 2, 5, 10].map((x) => x * p).find((x) => maks / x <= 4) ?? 10 * p;
  return Array.from({ length: Math.ceil(maks / langkah) + 1 }, (_, i) => i * langkah);
}

export function ringkasRupiah(n: number): string {
  for (const [batas, akhiran] of [[1e9, 'M'], [1e6, 'jt'], [1e3, 'rb']] as const) {
    if (n >= batas) return `${(Math.round((n / batas) * 10) / 10).toString().replace('.', ',')} ${akhiran}`;
  }
  return String(n);
}

/** Batang bertumpuk per bulan. Rinciannya muncul saat ditunjuk, diketuk, atau difokus, dan selalu ada di Laporan. */
export function GrafikBulan({ data, href }: { data: TitikBulan[]; href?: (bulan: string) => string }) {
  const [pilih, setPilih] = useState<number | null>(null);
  const tanda = skala(Math.max(0, ...data.map((d) => d.laci + d.bank)));
  const puncak = tanda[tanda.length - 1] || 1;
  const d = data[pilih ?? data.length - 1];
  if (!d) return <p className="py-6 text-center text-sm text-slate-500">Belum ada pengeluaran.</p>;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-slate-600">
        <div className="flex gap-3">
          {(['laci', 'bank'] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: WARNA[k] }} />{k === 'laci' ? 'Dari Laci' : 'Dari Bank'}</span>
          ))}
        </div>
        <span aria-live="polite"><strong className="text-slate-900">{namaBulan(d.bulan)}: {rupiah(d.laci + d.bank)}</strong> · Laci {rupiah(d.laci)} · Bank {rupiah(d.bank)}</span>
      </div>
      <div className="relative ml-12 h-44">
        {tanda.map((t) => (
          <div key={t} className="absolute inset-x-0 border-t border-slate-200" style={{ bottom: `${(t / puncak) * 100}%` }}>
            <span className="absolute -left-12 -top-2 w-10 text-right text-[0.6875rem] leading-4 text-slate-500">{ringkasRupiah(t)}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex" onMouseLeave={() => setPilih(null)}>
          {data.map((x, i) => {
            const isi = (
              <span className="flex h-full w-full max-w-[24px] flex-col justify-end gap-[2px]">
                {x.bank > 0 && <i className="block rounded-t" style={{ height: `${(x.bank / puncak) * 100}%`, background: WARNA.bank }} />}
                {x.laci > 0 && <i className={cn('block', x.bank === 0 && 'rounded-t')} style={{ height: `${(x.laci / puncak) * 100}%`, background: WARNA.laci }} />}
              </span>
            );
            const gaya = cn('flex h-full min-w-0 flex-1 justify-center px-0.5', pilih === i && 'bg-slate-100/60');
            const prop = { onMouseEnter: () => setPilih(i), onFocus: () => setPilih(i), className: gaya, 'aria-label': `${namaBulan(x.bulan)}, ${rupiah(x.laci + x.bank)}` };
            return href ? <a key={x.bulan} href={href(x.bulan)} {...prop}>{isi}</a> : <button key={x.bulan} type="button" onClick={() => setPilih(i)} {...prop}>{isi}</button>;
          })}
        </div>
      </div>
      <div aria-hidden="true" className="ml-12 flex text-[0.6875rem] text-slate-500">
        {data.map((x) => <span key={x.bulan} className="min-w-0 flex-1 text-center">{namaBulan(x.bulan).slice(0, 3)}</span>)}
      </div>
    </div>
  );
}

/** Daftar terbesar dengan batang satu warna. */
export function DaftarBagian({ data, maks = 6, href, sisa }: { data: Kelompok[]; maks?: number; href?: (k: Kelompok) => string; sisa?: string }) {
  if (data.length === 0) return <p className="py-6 text-center text-sm text-slate-500">Belum ada pengeluaran di periode ini.</p>;
  const lain = data.slice(maks);
  const puncak = data[0].total;
  return (
    <ul className="flex flex-col gap-1">
      {data.slice(0, maks).map((k) => {
        const isi = (
          <>
            <span className="flex justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-semibold text-slate-900">{k.nama}</span>
              <span className="shrink-0 font-bold text-slate-900">{rupiah(k.total)}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="h-2 flex-1"><i className="block h-2 rounded-r" style={{ width: `${Math.max(1, (k.total / puncak) * 100)}%`, background: WARNA.laci }} /></span>
              <span className="w-28 shrink-0 text-right text-xs text-slate-500">{persen(k.bagian)} · {k.jumlah} catatan</span>
            </span>
          </>
        );
        const gaya = 'flex min-h-[44px] flex-col justify-center gap-1 rounded-control px-1.5 py-1';
        return <li key={k.kunci}>{href ? <a href={href(k)} className={cn(gaya, 'hover:bg-slate-50')}>{isi}</a> : <div className={gaya}>{isi}</div>}</li>;
      })}
      {lain.length > 0 && <li className="px-1.5 pt-1 text-xs text-slate-500">{lain.length} {sisa ?? 'lainnya'}: {rupiah(lain.reduce((t, k) => t + k.total, 0))}</li>}
    </ul>
  );
}

// ---------- Excel ----------

export function TombolExcel({ nama, buat, mati, sukses }: { nama: string; buat: () => XSheet[]; mati?: boolean; sukses: (t: string) => void }) {
  return (
    <button
      type="button"
      disabled={mati}
      className={gayaTombol()}
      onClick={() => {
        unduh(buildXlsx(buat()), `${nama}-${tanggalLokal()}.xlsx`);
        sukses('Excel berhasil diunduh.');
      }}
    >
      <Download aria-hidden="true" className="h-4 w-4" /> Unduh Excel
    </button>
  );
}

export { sebutRentang };
