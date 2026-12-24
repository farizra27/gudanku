'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react';
import { Button, Select, buttonVariants } from '@/components/ui';
import { bacaAbsen, bacaTarif, bacaTukang, type BarisAbsen, type BarisTarif, type Tukang } from '@/lib/upahku/data';
import {
  SEMUA_SESI,
  geserHari,
  geserPeriode,
  hariIniWita,
  hitungUpah,
  periodePada,
  sesiBelumDiisi,
  tanggalDalam,
  type HasilUpah,
  type Periode,
  type Sesi,
} from '@/lib/upahku/hitung';
import { angkaHari, hariSingkat, namaBulan, rupiah, teksPeriode, tglPanjang, tglPendek } from '@/lib/upahku/format';
import { PesanMuat } from './Pesan';
import { useMuat } from './useMuat';
import { useProyek } from './useProyek';

type Mode = 'harian' | 'periode' | 'bulanan';
const MODE: { id: Mode; label: string }[] = [
  { id: 'harian', label: 'Harian' },
  { id: 'periode', label: 'Periode gaji' },
  { id: 'bulanan', label: 'Bulanan' },
];

const bulanPada = (t: string): Periode => {
  const mulai = `${t.slice(0, 7)}-01`;
  return { mulai, selesai: geserHari(`${geserHari(mulai, 31).slice(0, 7)}-01`, -1) };
};
const rentangPada = (m: Mode, t: string): Periode => (m === 'harian' ? { mulai: t, selesai: t } : m === 'periode' ? periodePada(t) : bulanPada(t));
const geserRentang = (m: Mode, r: Periode, n: 1 | -1): Periode =>
  m === 'periode' ? geserPeriode(r, n) : rentangPada(m, n === 1 ? geserHari(r.selesai, 1) : geserHari(r.mulai, -1));

export function RekapApp() {
  const [mode, setMode] = useState<Mode>('periode');
  const [rentang, setRentang] = useState<Periode>(() => periodePada(hariIniWita()));
  const [proyekId, setProyekId] = useState('');
  const { proyek } = useProyek();
  const hariIni = hariIniWita();
  const judul = mode === 'harian' ? tglPanjang(rentang.mulai) : mode === 'periode' ? teksPeriode(rentang) : namaBulan(rentang.mulai);
  const gantiMode = (m: Mode) => {
    setMode(m);
    setRentang(rentangPada(m, hariIni >= rentang.mulai && hariIni <= rentang.selesai ? hariIni : rentang.mulai));
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Rekap absen</h1>
        <Link href="/upahku/absen" className={buttonVariants()}>
          Isi absen
        </Link>
      </div>
      <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-3 shadow-sm lg:flex-row lg:items-center md:p-4">
        <div role="group" aria-label="Jenis rekap" className="grid grid-cols-3 gap-1 rounded-control bg-slate-100 p-1">
          {MODE.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mode === m.id}
              onClick={() => gantiMode(m.id)}
              className={`min-h-[44px] rounded-control px-3 text-sm font-semibold ${mode === m.id ? 'bg-brand text-brand-fg' : 'text-slate-700 hover:bg-white'}`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="flex flex-1 items-center justify-center gap-2">
          <Button size="icon" aria-label="Sebelumnya" onClick={() => setRentang(geserRentang(mode, rentang, -1))}>
            <ChevronLeft />
          </Button>
          <p aria-live="polite" className="min-w-0 flex-1 text-center text-sm font-bold text-slate-900 lg:max-w-[260px]">
            {judul}
          </p>
          <Button size="icon" aria-label="Berikutnya" disabled={rentang.selesai >= hariIni} onClick={() => setRentang(geserRentang(mode, rentang, 1))}>
            <ChevronRight />
          </Button>
        </div>
        <Select aria-label="Saring proyek" value={proyekId} onChange={(e) => setProyekId(e.target.value)} className="lg:w-64">
          <option value="">Semua proyek</option>
          {proyek.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nama}
            </option>
          ))}
        </Select>
      </div>
      <IsiRekap key={`${rentang.mulai}|${rentang.selesai}`} mode={mode} rentang={rentang} proyekId={proyekId} />
    </div>
  );
}

interface Baris {
  tukang: Tukang;
  hasil: HasilUpah;
  absenSesi: number;
}

function IsiRekap({ mode, rentang, proyekId }: { mode: Mode; rentang: Periode; proyekId: string }) {
  const { namaProyek } = useProyek();
  const { data, galat, muat } = useMuat(async () => {
    const [absen, tukang, tarif] = await Promise.all([bacaAbsen(rentang), bacaTukang(), bacaTarif()]);
    return { absen, tukang, tarif };
  });
  const olahan = useMemo(() => (data ? olah(data, rentang, proyekId) : null), [data, rentang, proyekId]);
  if (!data || !olahan) return <PesanMuat galat={galat} ulang={() => void muat()} />;
  const { baris, belum, sel } = olahan;
  const tanpaTarif = baris.filter((b) => b.hasil.tanpaTarif.length > 0);
  const totalSesi = baris.reduce((n, b) => n + b.hasil.sesiHarian, 0);
  const totalUpah = baris.reduce((n, b) => n + b.hasil.upahHarian, 0);
  const namaTukang = (id: string) => data.tukang.find((t) => t.id === id)?.nama ?? '';

  return (
    <>
      {(belum.length > 0 || tanpaTarif.length > 0) && (
        <details className="rounded-card border border-amber-200 bg-amber-50 text-sm text-amber-800">
          <summary className="flex min-h-[48px] cursor-pointer items-center gap-2 px-4 py-2 font-semibold">
            <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            {[belum.length > 0 && `${belum.length} sesi belum diisi`, tanpaTarif.length > 0 && `${tanpaTarif.length} tukang belum punya tarif`].filter(Boolean).join(', ')}
            <span className="ml-auto text-xs underline">Periksa</span>
          </summary>
          <ul className="grid gap-x-6 border-t border-amber-200 px-4 py-2 sm:grid-cols-2 xl:grid-cols-3">
            {belum.map((b) => (
              <li key={`${b.tukang_id}${b.tanggal}${b.sesi}`}>
                <Link href={`/upahku/absen?tanggal=${b.tanggal}&sesi=${b.sesi}`} className="flex min-h-[44px] items-center underline-offset-2 hover:underline">
                  {namaTukang(b.tukang_id)}, {tglPendek(b.tanggal)} {b.sesi}
                </Link>
              </li>
            ))}
            {tanpaTarif.map((b) => (
              <li key={b.tukang.id}>
                <Link href={`/upahku/tukang?id=${b.tukang.id}`} className="flex min-h-[44px] items-center underline-offset-2 hover:underline">
                  Isi tarif {b.tukang.nama}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      {baris.length === 0 ? (
        <p className="rounded-card border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">Belum ada absen pada rentang ini.</p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3 rounded-card border border-slate-200 bg-white p-4 text-sm shadow-sm">
            <Angka label="Tukang" isi={String(baris.length)} />
            <Angka label="Sesi hadir" isi={String(totalSesi)} />
            <Angka label="Upah harian" isi={rupiah(totalUpah)} />
          </dl>
          {mode === 'harian' ? (
            <RekapHarian absen={data.absen} proyekId={proyekId} namaProyek={namaProyek} namaTukang={namaTukang} />
          ) : (
            <RekapRentang mode={mode} rentang={rentang} baris={baris} sel={sel} namaProyek={namaProyek} />
          )}
        </>
      )}
    </>
  );
}

function Angka({ label, isi }: { label: string; isi: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-600">{label}</dt>
      <dd className="break-words text-base font-bold tabular-nums text-slate-900 sm:text-lg">{isi}</dd>
    </div>
  );
}

function olah(data: { absen: BarisAbsen[]; tukang: Tukang[]; tarif: BarisTarif[] }, rentang: Periode, proyekId: string) {
  const absen = proyekId ? data.absen.filter((a) => a.proyek_id === proyekId) : data.absen;
  const sel = new Map(absen.map((a) => [`${a.tukang_id}|${a.tanggal}|${a.sesi}`, a]));
  const ada = new Set(absen.map((a) => a.tukang_id));
  const baris: Baris[] = data.tukang
    .filter((t) => ada.has(t.id))
    .map((tukang) => ({
      tukang,
      hasil: hitungUpah({ tukangId: tukang.id, periode: rentang, absen, tarif: data.tarif }),
      absenSesi: absen.filter((a) => a.tukang_id === tukang.id && a.status === 'absen').length,
    }));
  // Dihitung dari semua proyek: tukang yang tercatat di proyek lain berarti sudah diisi
  const belum = proyekId ? [] : sesiBelumDiisi(rentang, data.tukang.filter((t) => t.aktif).map((t) => t.id), data.absen, data.tarif).kosong;
  return { baris, belum, sel };
}

function RekapHarian({ absen, proyekId, namaProyek, namaTukang }: { absen: BarisAbsen[]; proyekId: string; namaProyek: (id: string) => string; namaTukang: (id: string) => string }) {
  const ids = [...new Set(absen.map((a) => a.proyek_id))].filter((id) => !proyekId || id === proyekId).sort((a, b) => namaProyek(a).localeCompare(namaProyek(b), 'id'));
  const nama = (id: string, sesi: Sesi, status: string) =>
    absen
      .filter((a) => a.proyek_id === id && a.sesi === sesi && a.status === status)
      .map((a) => namaTukang(a.tukang_id))
      .sort((a, b) => a.localeCompare(b, 'id'));
  return (
    <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      {ids.map((id) => (
        <section key={id} className="rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">{namaProyek(id)}</h2>
          <div className="mt-3 grid grid-cols-2 gap-4">
            {SEMUA_SESI.map((s) => {
              const hadir = nama(id, s, 'hadir');
              const tidak = nama(id, s, 'absen');
              return (
                <div key={s} className="min-w-0 text-sm">
                  <h3 className="text-xs font-semibold text-slate-600">
                    {s === 'pagi' ? 'Pagi' : 'Siang'}: {hadir.length} hadir
                  </h3>
                  <ul className="mt-1 space-y-1 text-slate-900">
                    {hadir.map((n) => (
                      <li key={n} className="break-words">{n}</li>
                    ))}
                  </ul>
                  {tidak.length > 0 && <p className="mt-2 break-words text-xs text-red-700">Absen: {tidak.join(', ')}</p>}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function Tanda({ a, sesi }: { a?: BarisAbsen; sesi: Sesi }) {
  const huruf = sesi === 'pagi' ? 'P' : 'S';
  const warna = !a ? 'text-slate-400' : a.status === 'hadir' ? 'bg-emerald-50 font-bold text-emerald-700' : 'bg-red-50 text-red-700 line-through';
  return (
    <span className={`inline-grid h-6 w-6 place-items-center rounded text-xs ${warna}`}>
      <span aria-hidden="true">{a ? huruf : '·'}</span>
      <span className="sr-only">
        {sesi} {a ? a.status : 'belum diisi'}
      </span>
    </span>
  );
}

function RekapRentang({ mode, rentang, baris, sel, namaProyek }: { mode: Mode; rentang: Periode; baris: Baris[]; sel: Map<string, BarisAbsen>; namaProyek: (id: string | null) => string }) {
  const hari = tanggalDalam(rentang);
  const cari = (t: string, h: string, s: Sesi) => sel.get(`${t}|${h}|${s}`);
  const rincian = (b: Baris) => b.hasil.proyek.map((p) => `${namaProyek(p.proyek_id)} ${p.sesiHarian}`).join(', ');
  const upah = (b: Baris) => (b.hasil.tanpaTarif.length > 0 ? 'Belum ada tarif' : rupiah(b.hasil.upahHarian));
  return (
    <>
      <p className="text-xs text-slate-600">
        P = pagi, S = siang. <span className="font-semibold text-emerald-700">Hijau</span> hadir, <span className="text-red-700 line-through">dicoret</span> absen, titik belum diisi.
      </p>
      {/* HP dan tablet: satu kartu per tukang */}
      <ul className="grid gap-3 md:grid-cols-2 xl:hidden">
        {baris.map((b) => (
          <li key={b.tukang.id} className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="break-words text-sm font-bold text-slate-900">{b.tukang.nama}</h2>
                <p className="text-xs text-slate-600">
                  {b.hasil.sesiHarian} sesi hadir, {b.absenSesi} absen
                </p>
              </div>
              <p className="shrink-0 text-sm font-bold tabular-nums text-slate-900">{upah(b)}</p>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: new Date(`${hari[0]}T00:00:00Z`).getUTCDay() }, (_, i) => (
                <span key={`kosong-${i}`} aria-hidden="true" />
              ))}
              {hari.map((h) => (
                <div key={h} className="flex flex-col items-center rounded bg-slate-50 py-1">
                  <span className="text-center text-[0.6875rem] leading-tight text-slate-600">
                    <span className="block">{hariSingkat(h)}</span>
                    {angkaHari(h)}
                  </span>
                  {SEMUA_SESI.map((s) => (
                    <Tanda key={s} a={cari(b.tukang.id, h, s)} sesi={s} />
                  ))}
                </div>
              ))}
            </div>
            <p className="break-words text-xs text-slate-600">{rincian(b)}</p>
          </li>
        ))}
      </ul>
      {/* Laptop dan monitor lebar: tabel tukang x tanggal */}
      <div className="hidden overflow-x-auto rounded-card border border-slate-200 bg-white shadow-sm xl:block">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-600">
              <th scope="col" className="sticky left-0 z-10 bg-white px-4 py-2 text-left font-semibold">
                Tukang
              </th>
              {hari.map((h) => (
                <th key={h} scope="col" className={`px-0.5 py-2 text-center font-semibold ${h === hariIniWita() ? 'bg-primary-soft text-slate-900' : ''}`}>
                  <span className="block">{hariSingkat(h)}</span>
                  {angkaHari(h)}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-right font-semibold">Hadir</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Absen</th>
              {mode === 'periode' && <th scope="col" className="hidden px-3 py-2 text-left font-semibold min-[1600px]:table-cell">Sesi per proyek</th>}
              <th scope="col" className="px-4 py-2 text-right font-semibold">Upah harian</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {baris.map((b) => (
              <tr key={b.tukang.id}>
                <th scope="row" className="sticky left-0 z-10 max-w-[200px] break-words bg-white px-4 py-1.5 text-left font-semibold text-slate-900">
                  {b.tukang.nama}
                </th>
                {hari.map((h) => (
                  <td key={h} className={`px-0.5 py-1.5 text-center ${h === hariIniWita() ? 'bg-primary-soft' : ''}`}>
                    <span className={`inline-flex ${mode === 'bulanan' ? 'flex-col' : ''}`}>
                      {SEMUA_SESI.map((s) => (
                        <Tanda key={s} a={cari(b.tukang.id, h, s)} sesi={s} />
                      ))}
                    </span>
                  </td>
                ))}
                <td className="px-3 py-1.5 text-right tabular-nums text-slate-900">{b.hasil.sesiHarian}</td>
                <td className="px-3 py-1.5 text-right tabular-nums text-slate-900">{b.absenSesi}</td>
                {mode === 'periode' && <td className="hidden px-3 py-1.5 text-xs text-slate-600 min-[1600px]:table-cell">{rincian(b)}</td>}
                <td className="whitespace-nowrap px-4 py-1.5 text-right font-semibold tabular-nums text-slate-900">{upah(b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
