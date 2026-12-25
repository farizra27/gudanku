'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, CircleCheck, Download, FileSpreadsheet, TriangleAlert } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui';
import { buildXlsx, downloadBlob } from '@/lib/rab/xlsxWriter';
import { parseXlsxBook, type XlsxBook } from '@/lib/spreadsheetParser';
import { bacaAbsen, bacaKeahlian, bacaTarif, bacaTukang, kirimAbsen, tambahBanyakKeahlian, tambahBanyakTarif, tambahBanyakTukang } from '@/lib/upahku/data';
import { PETUNJUK, bandingkanAbsen, kelompokAbsen, susunRencana, templateImport, type Catatan, type Rencana } from '@/lib/upahku/importExcel';
import { hariIniWita } from '@/lib/upahku/hitung';
import { rupiah, tgl } from '@/lib/upahku/format';
import { useProyek } from './useProyek';

const KIRIM_BERSAMAAN = 4;
const kartu = 'flex flex-col gap-4 rounded-card border border-slate-200 bg-white p-4 shadow-sm md:p-5';

type Selesai = { tukang: number; tarif: number; absen: number; dilewati: Catatan[] };

export function ImportApp() {
  const { proyek, namaProyek } = useProyek();
  const pilihFile = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ nama: string; buku: XlsxBook } | null>(null);
  const [rencana, setRencana] = useState<Rencana | null>(null);
  const [galat, setGalat] = useState('');
  const [kerja, setKerja] = useState('');
  const [selesai, setSelesai] = useState<Selesai | null>(null);
  /** Yang sudah tersimpan dari file ini, termasuk sebelum sambungan putus */
  const tersimpan = useRef<Selesai>({ tukang: 0, tarif: 0, absen: 0, dilewati: [] });

  const dataUpahku = async () => {
    const [tukang, keahlian, tarif] = await Promise.all([bacaTukang(), bacaKeahlian(), bacaTarif()]);
    return { proyek, tukang, keahlian, tarif, hariIni: hariIniWita() };
  };

  /** Selalu dibandingkan dengan data terbaru, jadi yang sudah tersimpan tidak dikirim dua kali. */
  const periksa = async (buku: XlsxBook): Promise<Rencana> => {
    const r = susunRencana(buku, await dataUpahku(), () => crypto.randomUUID());
    if (r.absen.length === 0) return r;
    const tanggal = r.absen.map((a) => a.tanggal).sort();
    return bandingkanAbsen(r, await bacaAbsen({ mulai: tanggal[0], selesai: tanggal[tanggal.length - 1] }), namaProyek);
  };

  const jalankan = async (teks: string, tugas: () => Promise<void>) => {
    setKerja(teks);
    setGalat('');
    try {
      await tugas();
    } catch (e) {
      setGalat((e as Error).message);
    } finally {
      setKerja('');
    }
  };

  const unduhTemplate = () =>
    jalankan('Menyiapkan template...', async () => downloadBlob(buildXlsx(templateImport(await dataUpahku())), `import-upahku-${hariIniWita()}.xlsx`));

  const buka = (f: File) =>
    jalankan('Memeriksa file...', async () => {
      setFile(null);
      setRencana(null);
      setSelesai(null);
      if (!/\.xlsx$/i.test(f.name)) throw new Error('Pilih file .xlsx. File .xls atau .csv perlu disimpan ulang sebagai .xlsx.');
      const buku = await parseXlsxBook(await f.arrayBuffer()).catch(() => {
        throw new Error('File ini tidak bisa dibaca. Buka di Excel, simpan ulang sebagai .xlsx tanpa kata sandi, lalu coba lagi.');
      });
      tersimpan.current = { tukang: 0, tarif: 0, absen: 0, dilewati: [] };
      setFile({ nama: f.name, buku });
      setRencana(await periksa(buku));
    });

  const simpan = () =>
    jalankan('Menyimpan...', async () => {
      if (!file || !rencana) return;
      const catat = tersimpan.current;
      try {
        await tambahBanyakKeahlian(rencana.keahlian);
        const idKeahlian = new Map((await bacaKeahlian()).map((k) => [k.nama.toLowerCase(), k.id]));
        await tambahBanyakTukang(rencana.tukang.map((t) => ({ ...t, keahlian: t.keahlian.flatMap((k) => idKeahlian.get(k.toLowerCase()) ?? []) })));
        catat.tukang += rencana.tukang.length;
        await tambahBanyakTarif(rencana.tarif);
        catat.tarif += rencana.tarif.length;

        const antre = kelompokAbsen(rencana.absen);
        const jumlah = antre.length;
        let beres = 0;
        const pekerja = async () => {
          for (let k = antre.shift(); k; k = antre.shift()) {
            const hasil = await kirimAbsen(k, k.baris.map((a) => ({ tukang_id: a.tukang_id, status: a.status, dasar: null })));
            for (const h of hasil) {
              // Hanya terjadi bila owner lain mencatat sesi yang sama setelah file diperiksa
              if (h.hasil === 'bentrok' || h.hasil === 'berubah' || h.hasil === 'terkunci')
                catat.dilewati.push({
                  sheet: 'Absen',
                  baris: k.baris.find((a) => a.tukang_id === h.tukang_id)?.baris ?? null,
                  pesan: `${rencana.namaTukang.get(h.tukang_id)}, ${tgl(k.tanggal)} ${k.sesi}, ${h.hasil === 'terkunci' ? 'upahnya sudah dibayar dan terkunci.' : `baru saja dicatat ${h.oleh ?? 'owner lain'}. Catatan itu dipertahankan.`}`,
                });
              else catat.absen += 1;
            }
            beres += 1;
            setKerja(`Menyimpan absen ${beres} dari ${jumlah}...`);
          }
        };
        const kiriman = await Promise.allSettled(Array.from({ length: KIRIM_BERSAMAAN }, pekerja));
        const gagal = kiriman.find((k) => k.status === 'rejected');
        if (gagal) throw gagal.reason;
        setSelesai(catat);
        setRencana(null);
        setFile(null);
      } catch (e) {
        // Sebagian mungkin sudah tersimpan: hitung ulang sisanya supaya tombol Import melanjutkan, bukan mengulang
        const sisa = await periksa(file.buku).catch(() => null);
        if (sisa) setRencana(sisa);
        throw new Error(`${(e as Error).message} Import belum selesai. Tekan Import lagi untuk melanjutkan; yang sudah tersimpan tidak dobel.`);
      }
    });

  const adaIsi = !!rencana && rencana.tukang.length + rencana.tarif.length + rencana.absen.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Import Excel</h1>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className={kartu}>
          <p className="text-sm text-slate-700">Masukkan tukang, tarif, dan absen sekaligus dari satu file Excel. Isinya ditampilkan dulu sebelum disimpan.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!!kerja} onClick={() => void unduhTemplate()}>
              <Download /> Unduh template
            </Button>
            <Button variant={rencana ? 'secondary' : 'primary'} disabled={!!kerja} onClick={() => pilihFile.current?.click()}>
              <FileSpreadsheet /> Pilih file Excel
            </Button>
          </div>
          <input
            ref={pilihFile}
            type="file"
            accept=".xlsx"
            aria-label="File Excel"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = ''; // file yang sama bisa dipilih lagi setelah diperbaiki
              if (f) void buka(f);
            }}
          />
          <p className="text-xs text-slate-600">Template berisi tukang yang sudah terdaftar dan pilihan nama proyek. Data yang sudah ada di UpahKu tidak ditimpa.</p>
          <details className="group text-sm">
            <summary className="flex min-h-[44px] cursor-pointer items-center gap-2 font-semibold text-slate-800">
              Cara mengisi kolom <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            {['Tukang', 'Absen'].map((s) => (
              <div key={s} className="mb-3">
                <h2 className="mb-1 text-xs font-semibold text-slate-600">Sheet {s}</h2>
                <dl className="divide-y divide-slate-200">
                  {PETUNJUK.filter((p) => p[0] === s).map(([, kolom, wajib, cara]) => (
                    <div key={kolom} className="py-2">
                      <dt className="font-semibold text-slate-900">
                        {kolom} <span className="text-xs font-normal text-slate-600">(wajib: {wajib.toLowerCase()})</span>
                      </dt>
                      <dd className="text-slate-700">{cara}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </details>
        </section>

        <div className="flex min-w-0 flex-col gap-4">
          {kerja && (
            <p role="status" className="rounded-card border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-900">
              {kerja}
            </p>
          )}
          {galat && (
            <p role="alert" className="flex items-start gap-2 rounded-card border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {galat}
            </p>
          )}
          {selesai && (
            <section role="status" className={kartu}>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <CircleCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" /> Import selesai
              </h2>
              <p className="text-sm text-slate-700">
                Tersimpan {selesai.tukang} tukang, {selesai.tarif} tarif, dan {selesai.absen} sesi absen.
              </p>
              <DaftarCatatan judul="Tidak disimpan" catatan={selesai.dilewati} nada="peringatan" />
              <div className="flex flex-wrap gap-2">
                <Link href="/upahku/absen/rekap" className={buttonVariants()}>
                  Lihat rekap
                </Link>
                <Link href="/upahku/tukang" className={buttonVariants()}>
                  Lihat tukang
                </Link>
              </div>
            </section>
          )}
          {file && rencana && (
            <section aria-label="Hasil pemeriksaan" className={kartu}>
              <h2 className="break-words text-base font-bold text-slate-900">{file.nama}</h2>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-600">
                  <tr>
                    <th className="py-2 font-semibold">Data</th>
                    <th className="py-2 text-right font-semibold">Baru</th>
                    <th className="py-2 text-right font-semibold">Sudah ada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums text-slate-900">
                  {(
                    [
                      ['Tukang', rencana.tukang.length, rencana.sudahAda.tukang],
                      ['Tarif', rencana.tarif.length, rencana.sudahAda.tarif],
                      ['Sesi absen', rencana.absen.length, rencana.sudahAda.absen],
                    ] as const
                  ).map(([label, baru, ada]) => (
                    <tr key={label}>
                      <td className="py-2">{label}</td>
                      <td className="py-2 text-right font-bold">{baru}</td>
                      <td className="py-2 text-right">{ada}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <DaftarCatatan judul="Perbaiki di Excel, lalu pilih filenya lagi" catatan={rencana.galat} nada="galat" />
              <DaftarCatatan judul="Perlu diketahui" catatan={rencana.peringatan} nada="peringatan" />
              {rencana.galat.length === 0 && <Rincian r={rencana} namaProyek={namaProyek} />}
              {rencana.galat.length === 0 &&
                (adaIsi ? (
                  <Button variant="primary" size="lg" className="self-start" disabled={!!kerja} onClick={() => void simpan()}>
                    Import
                  </Button>
                ) : (
                  <p className="text-sm text-slate-700">Tidak ada data baru di file ini.</p>
                ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function DaftarCatatan({ judul, catatan, nada }: { judul: string; catatan: Catatan[]; nada: 'galat' | 'peringatan' }) {
  if (catatan.length === 0) return null;
  return (
    <div role={nada === 'galat' ? 'alert' : undefined} className={`rounded-control border p-3 text-sm ${nada === 'galat' ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
      <h3 className="font-semibold">
        {judul} ({catatan.length})
      </h3>
      <ul className="mt-2 max-h-72 space-y-1.5 overflow-y-auto">
        {catatan.map((c, i) => (
          <li key={i} className="break-words">
            <b>
              {c.sheet}
              {c.baris !== null && ` baris ${c.baris}`}:
            </b>{' '}
            {c.pesan}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Isi yang akan disimpan, diringkas per tukang dan per proyek supaya bisa dicocokkan dengan buku. */
function Rincian({ r, namaProyek }: { r: Rencana; namaProyek: (id: string) => string }) {
  const nama = (id: string) => r.namaTukang.get(id) ?? '';
  const ids = [...new Set([...r.tukang.map((t) => t.id), ...r.tarif.map((t) => t.tukang_id), ...r.absen.map((a) => a.tukang_id)])].sort((a, b) => nama(a).localeCompare(nama(b), 'id'));
  if (ids.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-900">Yang akan disimpan</h3>
      {r.keahlian.length > 0 && <p className="mt-1 text-xs text-slate-600">Keahlian baru: {r.keahlian.join(', ')}</p>}
      <ul className="mt-2 max-h-96 divide-y divide-slate-200 overflow-y-auto">
        {ids.map((id) => {
          const hadir = new Map<string, number>();
          let absen = 0;
          for (const a of r.absen) {
            if (a.tukang_id !== id) continue;
            if (a.status === 'hadir') hadir.set(a.proyek_id, (hadir.get(a.proyek_id) ?? 0) + 1);
            else absen += 1;
          }
          const sesi = [...[...hadir].map(([p, n]) => `${namaProyek(p)} ${n} sesi hadir`), ...(absen ? [`${absen} sesi absen`] : [])];
          return (
            <li key={id} className="py-2 text-sm">
              <p className="break-words font-semibold text-slate-900">
                {nama(id)} {r.tukang.some((t) => t.id === id) && <span className="text-xs font-normal text-slate-600">(tukang baru)</span>}
              </p>
              {r.tarif
                .filter((t) => t.tukang_id === id)
                .map((t) => (
                  <p key={t.mulai} className="text-xs text-slate-700">
                    {rupiah(t.harian)} per hari, mulai {tgl(t.mulai)}
                  </p>
                ))}
              {sesi.length > 0 && <p className="text-xs text-slate-700">{sesi.join(', ')}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
