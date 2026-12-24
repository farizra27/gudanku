'use client';

import React from 'react';
import Link from 'next/link';
import { CalendarCheck, CloudOff, Table2, TriangleAlert, UserPlus } from 'lucide-react';
import { buttonVariants } from '@/components/ui';
import { bacaAbsen, bacaTarif, bacaTukang } from '@/lib/upahku/data';
import { useDraf } from '@/lib/upahku/antrean';
import { SEMUA_SESI, hariIniWita, hitungUpah, periodePada, sesiBelumDiisi, tarifPada } from '@/lib/upahku/hitung';
import { rupiah, teksPeriode, tglPanjang, tglPendek } from '@/lib/upahku/format';
import { PesanMuat } from './Pesan';
import { useMuat } from './useMuat';
import { useProyek } from './useProyek';

const kartu = 'flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm md:p-5';

export function BerandaApp() {
  const hariIni = hariIniWita();
  const periode = periodePada(hariIni);
  const { data, galat, muat } = useMuat(async () => {
    const [absen, tukang, tarif] = await Promise.all([bacaAbsen(periode), bacaTukang(), bacaTarif()]);
    return { absen, tukang, tarif };
  });
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Beranda</h1>
        <p className="text-sm text-slate-600">{tglPanjang(hariIni)}</p>
      </div>
      <IsianTertahan />
      {data ? <Isi {...data} hariIni={hariIni} periode={periode} /> : <PesanMuat galat={galat} ulang={() => void muat()} />}
    </div>
  );
}

/** Absen di perangkat ini yang belum sampai ke database, per lembar. */
function IsianTertahan() {
  const draf = useDraf();
  const { namaProyek } = useProyek();
  const lembar = Object.values(draf).sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  if (lembar.length === 0) return null;
  return (
    <section className="rounded-card border border-amber-200 bg-amber-50 p-4 text-amber-800">
      <h2 className="flex items-center gap-2 text-sm font-bold">
        <CloudOff className="h-4 w-4" aria-hidden="true" /> Absen yang belum tersimpan
      </h2>
      <ul className="mt-1">
        {lembar.map((l) => {
          const baris = Object.values(l.baris);
          const status = baris.some((b) => b.masalah) ? 'perlu diperiksa' : baris.some((b) => !b.antre) ? 'belum disimpan' : 'belum terkirim';
          return (
            <li key={`${l.proyek_id}${l.tanggal}${l.sesi}`}>
              <Link href={`/upahku/absen?proyek=${encodeURIComponent(l.proyek_id)}&tanggal=${l.tanggal}&sesi=${l.sesi}`} className="flex min-h-[44px] items-center text-sm underline underline-offset-2">
                {namaProyek(l.proyek_id)}, {tglPendek(l.tanggal)} {l.sesi}: {baris.length} isian {status}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Isi({ absen, tukang, tarif, hariIni, periode }: { absen: Awaited<ReturnType<typeof bacaAbsen>>; tukang: Awaited<ReturnType<typeof bacaTukang>>; tarif: Awaited<ReturnType<typeof bacaTarif>>; hariIni: string; periode: ReturnType<typeof periodePada> }) {
  const { namaProyek } = useProyek();
  const aktif = tukang.filter((t) => t.aktif);
  if (aktif.length === 0) {
    return (
      <section className={`${kartu} items-center text-center`}>
        <h2 className="text-base font-bold text-slate-900">Mulai dengan mendaftarkan tukang</h2>
        <p className="max-w-md text-sm text-slate-600">Isi nama dan tarif hariannya sekali saja. Setelah itu absen bisa langsung dicentang per proyek.</p>
        <Link href="/upahku/tukang?baru=1" className={buttonVariants({ variant: 'primary' })}>
          <UserPlus /> Tambah tukang
        </Link>
      </section>
    );
  }
  const hadirKini = absen.filter((a) => a.tanggal === hariIni && a.status === 'hadir');
  const proyekKini = [...new Set(hadirKini.map((a) => a.proyek_id))].sort((a, b) => namaProyek(a).localeCompare(namaProyek(b), 'id'));
  const upah = tukang.map((t) => hitungUpah({ tukangId: t.id, periode, absen, tarif }));
  const sesi = upah.reduce((n, u) => n + u.sesiHarian, 0);
  const jumlah = upah.reduce((n, u) => n + u.upahHarian, 0);
  const belum = sesiBelumDiisi(periode, aktif.map((t) => t.id), absen, tarif).kosong.length;
  const tanpaTarif = aktif.filter((t) => tarifPada(tarif, t.id, hariIni) === null);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section className={kartu}>
        <h2 className="text-base font-bold text-slate-900">Hadir hari ini</h2>
        <dl className="grid grid-cols-2 gap-3">
          {SEMUA_SESI.map((s) => (
            <div key={s} className="rounded-control bg-slate-50 p-3">
              <dt className="text-xs text-slate-600">{s === 'pagi' ? 'Pagi' : 'Siang'}</dt>
              <dd className="text-2xl font-bold tabular-nums text-slate-900">{hadirKini.filter((a) => a.sesi === s).length}</dd>
            </div>
          ))}
        </dl>
        {proyekKini.length > 0 ? (
          <ul className="divide-y divide-slate-200 text-sm text-slate-900">
            {proyekKini.map((id) => (
              <li key={id}>
                <Link href={`/upahku/absen?proyek=${encodeURIComponent(id)}`} className="flex min-h-[44px] items-center gap-3 hover:underline">
                  <span className="min-w-0 flex-1 font-semibold">{namaProyek(id)}</span>
                  <span className="shrink-0 text-xs text-slate-600">
                    {SEMUA_SESI.map((s) => `${s} ${hadirKini.filter((a) => a.proyek_id === id && a.sesi === s).length}`).join(', ')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-600">Belum ada yang dicatat hadir hari ini.</p>
        )}
        <Link href="/upahku/absen" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
          <CalendarCheck /> Isi Absen
        </Link>
      </section>
      <section className={kartu}>
        <div>
          <h2 className="text-base font-bold text-slate-900">Periode gaji ini</h2>
          <p className="text-xs text-slate-600">{teksPeriode(periode)}</p>
        </div>
        <dl className="grid grid-cols-2 gap-3">
          <div className="rounded-control bg-slate-50 p-3">
            <dt className="text-xs text-slate-600">Sesi hadir</dt>
            <dd className="text-2xl font-bold tabular-nums text-slate-900">{sesi}</dd>
          </div>
          <div className="min-w-0 rounded-control bg-slate-50 p-3">
            <dt className="text-xs text-slate-600">Upah harian sementara</dt>
            <dd className="break-words text-lg font-bold tabular-nums text-slate-900 sm:text-2xl">{rupiah(jumlah)}</dd>
          </div>
        </dl>
        {(belum > 0 || tanpaTarif.length > 0) && (
          <ul className="rounded-control bg-amber-50 px-3 text-sm font-semibold text-amber-800">
            {belum > 0 && (
              <li>
                <Link href="/upahku/absen/rekap" className="flex min-h-[44px] items-center gap-2 underline-offset-2 hover:underline">
                  <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" /> {belum} sesi belum diisi
                </Link>
              </li>
            )}
            {tanpaTarif.length > 0 && (
              <li>
                <Link href={`/upahku/tukang?id=${tanpaTarif[0].id}`} className="flex min-h-[44px] items-center gap-2 underline-offset-2 hover:underline">
                  <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" /> {tanpaTarif.length} tukang belum punya tarif
                </Link>
              </li>
            )}
          </ul>
        )}
        <Link href="/upahku/absen/rekap" className={buttonVariants({ size: 'lg' })}>
          <Table2 /> Lihat rekap
        </Link>
      </section>
    </div>
  );
}
