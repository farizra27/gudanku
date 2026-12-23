'use client';

import React, { useState } from 'react';
import { Printer } from 'lucide-react';
import { cn } from '@/lib/cn';
import { arusKas, dalamRentang, kelompokkan, PILIHAN_KELOMPOK, type Kelompok, type Pengelompokan } from '@/lib/kasku/analisa';
import { geserBulan, geserHari, namaBulan, persen, rupiah, titik } from '@/lib/kasku/hitung';
import type { XCell } from '@/lib/rab/xlsxWriter';
import { Chip, gayaTombol, GULIR, HalamanAdmin, Judul, Kartu, Kosong, kueriPeriode, PilihPeriode, sebutRentang, TANPA_CETAK, TombolExcel, usePeriode, type DataAdmin } from './Bagian';

export function LaporanApp() {
  return <HalamanAdmin judul="Laporan">{(d) => <Laporan data={d} />}</HalamanAdmin>;
}

function Laporan({ data }: { data: DataAdmin }) {
  const { isi, buku, material, hariIni } = data;
  const [periode, setPeriode] = usePeriode('BULAN_INI', hariIni);
  const [menurut, setMenurut] = useState<Pengelompokan>(() => PILIHAN_KELOMPOK.find((k) => k.id === new URLSearchParams(window.location.search).get('menurut'))?.id ?? 'PROYEK');
  const [rinci, setRinci] = useState(false);
  const arus = arusKas(buku, isi.catatan, periode);
  const baris = kelompokkan(isi.catatan.filter((c) => dalamRentang(c.tanggal, periode)), menurut, isi.proyek, material);
  const bulan = [...new Set(baris.flatMap((k) => Object.keys(k.perBulan)))].sort();
  const perBulan = rinci && menurut !== 'BULAN';
  const label = PILIHAN_KELOMPOK.find((k) => k.id === menurut)!.label;
  const jumlah = (f: (k: Kelompok) => number) => baris.reduce((t, k) => t + f(k), 0);

  const tautan = (k: Kelompok): string | undefined => {
    if (menurut === 'BULAN') return `/kasku/catatan${kueriPeriode({ periode: 'PILIH', dari: `${k.kunci}-01`, sampai: geserHari(`${geserBulan(k.kunci, 1)}-01`, -1) }, { jenis: 'keluar' })}`;
    const f: Record<string, string> = { PROYEK: { proyek: k.kunci }, JENIS: { kelompok: k.kunci }, PENCATAT: { jenis: 'keluar', pencatat: k.nama }, KETERANGAN: { jenis: 'keluar', cari: k.nama } }[menurut];
    return `/kasku/catatan${kueriPeriode(periode, f)}`;
  };

  const ARUS: [string, number, boolean?][] = [
    ['Sisa Laci di Awal', arus.saldoAwal],
    ['Uang Masuk', arus.masuk],
    ['Pengeluaran dari Laci', -arus.keluarLaci],
    ...(arus.selisih !== 0 ? [['Selisih Saat Dihitung', arus.selisih] as [string, number]] : []),
    ['Sisa Laci di Akhir', arus.saldoAkhir, true],
  ];

  const excel = () => {
    const uang = (n: number, tebal = false): XCell => ({ v: n || null, s: tebal ? 'plainMoneyBold' : 'plainMoney' });
    const kepala = (x: string[]): XCell[] => x.map((v) => ({ v, s: 'header' }));
    return [
      {
        name: `Menurut ${label}`,
        colWidths: [34, 10, 16, 16, 16, 10, ...bulan.map(() => 16)],
        rows: [
          [{ v: `Pengeluaran menurut ${label}, ${sebutRentang(periode)}`, s: 'title' as const }],
          kepala([label, 'Catatan', 'Dari Laci', 'Dari Bank', 'Total', 'Bagian (%)', ...(menurut === 'BULAN' ? [] : bulan.map(namaBulan))]),
          ...baris.map((k): XCell[] => [{ v: k.nama }, { v: k.jumlah }, uang(k.laci), uang(k.bank), uang(k.total), { v: Math.round(k.bagian * 10) / 10 }, ...(menurut === 'BULAN' ? [] : bulan.map((b) => uang(k.perBulan[b] ?? 0)))]),
          [{ v: 'Jumlah', s: 'bold' as const }, { v: jumlah((k) => k.jumlah) }, uang(arus.keluarLaci, true), uang(arus.keluarBank, true), uang(arus.keluar, true), { v: null }, ...(menurut === 'BULAN' ? [] : bulan.map((b) => uang(jumlah((k) => k.perBulan[b] ?? 0), true)))],
        ],
      },
      { name: 'Arus Kas Laci', colWidths: [30, 18], rows: [[{ v: `Arus kas laci, ${sebutRentang(periode)}`, s: 'title' as const }], ...ARUS.map(([l, n, t]): XCell[] => [{ v: l, s: t ? 'bold' : 'text' }, { v: n, s: t ? 'plainMoneyBold' : 'plainMoney' }])] },
    ];
  };

  const th = 'whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-600';
  const td = 'border-b border-slate-200 px-3 py-2.5 text-slate-700';
  const kanan = 'whitespace-nowrap text-right';
  const total = 'border-t border-slate-300 px-3 py-2.5 font-bold text-slate-900';
  const isiUang = (n: number) => (n ? titik(n) : '');
  return (
    <>
      {perBulan && bulan.length > 4 && <style>{'@page { size: A4 landscape; margin: 10mm; }'}</style>}
      <Judul judul="Laporan" ket={`Arus kas laci dan pengeluaran. ${sebutRentang(periode)}.`}>
        <button type="button" className={gayaTombol()} onClick={() => window.print()}><Printer aria-hidden="true" className="h-4 w-4" /> Cetak / PDF</button>
        <TombolExcel nama="laporan-kas" buat={excel} sukses={data.sukses} />
      </Judul>
      <PilihPeriode nilai={periode} ubah={setPeriode} hariIni={hariIni} />
      <div className="grid items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] print:block print:space-y-4">
        <Kartu judul="Arus Kas Laci" ket={sebutRentang(periode)}>
          <dl className="text-sm">
            {ARUS.map(([l, n, tebal]) => (
              <div key={l} className={cn('flex justify-between gap-3 py-2', tebal ? 'border-t border-slate-300 font-bold' : '')}>
                <dt className={tebal ? 'text-slate-900' : 'text-slate-600'}>{l}</dt>
                <dd className={cn('whitespace-nowrap font-semibold', tebal && n < 0 ? 'text-red-700 dark:text-red-300' : 'text-slate-900')}>{rupiah(n)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-slate-500">Dibayar dari bank {rupiah(arus.keluarBank)}, tidak mengurangi uang di laci.</p>
        </Kartu>
        <Kartu judul={`Pengeluaran menurut ${label}`} ket={menurut === 'JENIS' ? 'Dikelompokkan otomatis dari keterangan.' : menurut === 'KETERANGAN' ? 'Keterangan yang sama digabung.' : undefined}>
          <div role="group" aria-label="Kelompokkan menurut" className={cn('no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4', TANPA_CETAK)}>
            {PILIHAN_KELOMPOK.map((k) => <Chip key={k.id} aktif={menurut === k.id} klik={() => setMenurut(k.id)}>{k.label}</Chip>)}
            {menurut !== 'BULAN' && bulan.length > 1 && (
              <><span aria-hidden="true" className="mx-1 w-px self-stretch bg-slate-200" /><Chip aktif={rinci} klik={() => setRinci(!rinci)}>Rinci per Bulan</Chip></>
            )}
          </div>
          {baris.length === 0 ? (
            <Kosong>Belum ada pengeluaran di periode ini.</Kosong>
          ) : (
            <div className={GULIR}>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={cn(th, 'text-left')}>{label}</th>
                    <th className={cn(th, kanan)}>Catatan</th>
                    {perBulan ? bulan.map((b) => <th key={b} className={cn(th, kanan)}>{namaBulan(b).slice(0, 3)} {b.slice(0, 4)}</th>) : <><th className={cn(th, kanan)}>Dari Laci</th><th className={cn(th, kanan)}>Dari Bank</th></>}
                    <th className={cn(th, kanan)}>Total (Rp.)</th>
                    <th className={cn(th, kanan)}>Bagian</th>
                  </tr>
                </thead>
                <tbody>
                  {baris.map((k) => (
                    <tr key={k.kunci}>
                      <td className={cn(td, 'min-w-[9rem] font-semibold')}><a href={tautan(k)} className="text-slate-900 underline-offset-2 hover:underline">{k.nama}</a></td>
                      <td className={cn(td, kanan)}>{k.jumlah}</td>
                      {perBulan ? bulan.map((b) => <td key={b} className={cn(td, kanan)}>{isiUang(k.perBulan[b] ?? 0)}</td>) : <><td className={cn(td, kanan)}>{isiUang(k.laci)}</td><td className={cn(td, kanan)}>{isiUang(k.bank)}</td></>}
                      <td className={cn(td, kanan, 'font-bold text-slate-900')}>{titik(k.total)}</td>
                      <td className={cn(td, kanan)}>{persen(k.bagian)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className={total}>Jumlah</td>
                    <td className={cn(total, kanan)}>{jumlah((k) => k.jumlah)}</td>
                    {perBulan ? bulan.map((b) => <td key={b} className={cn(total, kanan)}>{titik(jumlah((k) => k.perBulan[b] ?? 0))}</td>) : <><td className={cn(total, kanan)}>{titik(arus.keluarLaci)}</td><td className={cn(total, kanan)}>{titik(arus.keluarBank)}</td></>}
                    <td className={cn(total, kanan)}>{titik(arus.keluar)}</td>
                    <td className={total} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Kartu>
      </div>
    </>
  );
}
