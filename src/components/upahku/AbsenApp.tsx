'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Check, ChevronLeft, ChevronRight, CloudOff, FileSpreadsheet, Table2, TriangleAlert, UserPlus, X } from 'lucide-react';
import { Badge, Button, Input, Select, buttonVariants } from '@/components/ui';
import { useAppData } from '@/context/AppDataContext';
import { bacaAbsen, bacaHadirTerakhir, bacaTukang, type BarisAbsen } from '@/lib/upahku/data';
import { bacaSalinan, dengarHasil, isiLembar, kirimAntrean, tulisSalinan, ubahDraf, useDraf } from '@/lib/upahku/antrean';
import { antrekan, aturBaris, type BarisDraf } from '@/lib/upahku/draf';
import { SEMUA_SESI, geserHari, hariIniWita, type Sesi, type StatusAbsen } from '@/lib/upahku/hitung';
import { tglPanjang } from '@/lib/upahku/format';
import { PesanMuat } from './Pesan';
import { useMuat } from './useMuat';
import { useProyek } from './useProyek';

const NAMA_SESI: Record<Sesi, string> = { pagi: 'Pagi', siang: 'Siang' };
const KUNCI_PROYEK = 'upahku-proyek-terakhir';
const sesiSekarang = (): Sesi => (new Date(Date.now() + 8 * 3_600_000).getUTCHours() < 12 ? 'pagi' : 'siang');
const tanggalSah = (t: string | null): t is string => !!t && /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) && t <= hariIniWita();

export function AbsenApp() {
  const param = useSearchParams();
  const { proyek, namaProyek } = useProyek();
  const [pilihan, setPilihan] = useState<string | null>(() => param.get('proyek') || (typeof window === 'undefined' ? null : window.localStorage.getItem(KUNCI_PROYEK)));
  const [tanggal, setTanggal] = useState(() => (tanggalSah(param.get('tanggal')) ? param.get('tanggal')! : hariIniWita()));
  const [sesi, setSesi] = useState<Sesi>(() => (param.get('sesi') === 'pagi' || param.get('sesi') === 'siang' ? (param.get('sesi') as Sesi) : sesiSekarang()));
  const proyekId = proyek.some((p) => p.id === pilihan) ? pilihan! : proyek[0]?.id ?? '';
  const pilihProyek = (id: string) => {
    setPilihan(id);
    try {
      window.localStorage.setItem(KUNCI_PROYEK, id);
    } catch {
      /* hanya pilihan tampilan */
    }
  };

  if (proyek.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-card border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
        <p>Belum ada proyek.</p>
        <Link href="/upahku/proyek?baru=1" className={buttonVariants({ variant: 'primary' })}>
          Buat proyek
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Absen</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/upahku/import" className={buttonVariants()}>
            <FileSpreadsheet /> Import Excel
          </Link>
          <Link href="/upahku/absen/rekap" className={buttonVariants()}>
            <Table2 /> Rekap
          </Link>
        </div>
      </div>
      <div className="grid gap-3 rounded-card border border-slate-200 bg-white p-3 shadow-sm md:grid-cols-[minmax(0,1fr)_auto_auto] md:p-4">
        <Select aria-label="Proyek" value={proyekId} onChange={(e) => pilihProyek(e.target.value)}>
          {proyek.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nama}
              {p.selesai ? ' (selesai)' : ''}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-1">
          <Button size="icon" aria-label="Hari sebelumnya" onClick={() => setTanggal(geserHari(tanggal, -1))}>
            <ChevronLeft />
          </Button>
          <Input type="date" aria-label="Tanggal" value={tanggal} max={hariIniWita()} onChange={(e) => tanggalSah(e.target.value) && setTanggal(e.target.value)} className="min-w-0 flex-1 text-center" />
          <Button size="icon" aria-label="Hari berikutnya" disabled={tanggal >= hariIniWita()} onClick={() => setTanggal(geserHari(tanggal, 1))}>
            <ChevronRight />
          </Button>
        </div>
        <div role="group" aria-label="Sesi" className="grid grid-cols-2 gap-1 rounded-control bg-slate-100 p-1">
          {SEMUA_SESI.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={sesi === s}
              onClick={() => setSesi(s)}
              className={`min-h-[44px] rounded-control px-6 text-sm font-semibold ${sesi === s ? 'bg-brand text-brand-fg' : 'text-slate-700 hover:bg-white'}`}
            >
              {NAMA_SESI[s]}
            </button>
          ))}
        </div>
      </div>
      <Lembar key={`${proyekId}|${tanggal}`} proyekId={proyekId} tanggal={tanggal} sesi={sesi} namaProyek={namaProyek} pilihProyek={pilihProyek} />
    </div>
  );
}

interface Hari {
  tukang: { id: string; nama: string; aktif: boolean }[];
  absen: BarisAbsen[];
  terakhir: string[];
}

function Lembar({ proyekId, tanggal, sesi, namaProyek, pilihProyek }: { proyekId: string; tanggal: string; sesi: Sesi; namaProyek: (id: string) => string; pilihProyek: (id: string) => void }) {
  const { notify } = useAppData();
  const draf = useDraf();
  const { data, galat, muat, setData } = useMuat<Hari>(async () => {
    const [tukang, absen, terakhir] = await Promise.all([bacaTukang(), bacaAbsen({ mulai: tanggal, selesai: tanggal }), bacaHadirTerakhir(proyekId, tanggal)]);
    const ringkas = tukang.map(({ id, nama, aktif }) => ({ id, nama, aktif }));
    tulisSalinan({ tukang: ringkas, terakhir: { ...bacaSalinan()?.terakhir, [proyekId]: terakhir } });
    return { tukang: ringkas, absen, terakhir };
  });
  const [ditambah, setDitambah] = useState<string[]>([]);
  const [menyimpan, setMenyimpan] = useState(false);

  // Tanpa sinyal: pakai salinan nama di perangkat ini, supaya absen tetap bisa diisi
  const [salinan, setSalinan] = useState<Hari | null>(null);
  const tanpaSinyal = !data && galat?.jenis === 'jaringan';
  useEffect(() => {
    if (!tanpaSinyal) return;
    const s = bacaSalinan();
    if (s) setSalinan({ tukang: s.tukang, absen: [], terakhir: s.terakhir[proyekId] ?? [] });
  }, [tanpaSinyal, proyekId]);
  const hari = data ?? (tanpaSinyal ? salinan : null);

  const lembar = { proyek_id: proyekId, tanggal, sesi };
  const isi = isiLembar(draf, lembar);
  useEffect(
    () =>
      dengarHasil((l, hasil) => {
        if (l.tanggal !== tanggal) return;
        setData((d) => {
          if (!d) return d;
          const ganti = new Set(hasil.map((h) => h.tukang_id));
          const catatanBaru = hasil.flatMap((h): BarisAbsen[] =>
            h.proyek_id && h.status && h.versi !== null ? [{ tukang_id: h.tukang_id, tanggal, sesi: l.sesi, proyek_id: h.proyek_id, status: h.status, versi: h.versi }] : []
          );
          return { ...d, absen: [...d.absen.filter((a) => a.sesi !== l.sesi || !ganti.has(a.tukang_id)), ...catatanBaru] };
        });
      }),
    [tanggal, setData]
  );

  const barisTukang = useMemo(() => {
    if (!hari) return [];
    const ids = new Set([...hari.terakhir, ...hari.absen.filter((a) => a.proyek_id === proyekId).map((a) => a.tukang_id), ...ditambah, ...Object.keys(isi)]);
    return hari.tukang.filter((t) => ids.has(t.id) && (t.aktif || isi[t.id] || hari.absen.some((a) => a.tukang_id === t.id))).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [hari, proyekId, ditambah, isi]);

  if (!hari) return <PesanMuat galat={galat} ulang={() => void muat()} />;

  const catatan = (id: string) => hari.absen.find((a) => a.tukang_id === id && a.sesi === sesi) ?? null;
  const diProyekIni = (id: string) => {
    const c = catatan(id);
    return c?.proyek_id === proyekId ? c : null;
  };
  const hadirDiTempatLain = (id: string) => {
    const c = catatan(id);
    return c && c.proyek_id !== proyekId && c.status === 'hadir' ? c : null;
  };
  const statusKini = (id: string): StatusAbsen | null => (isi[id] ? isi[id].status : diProyekIni(id)?.status ?? null);

  const drafUntuk = (id: string, status: StatusAbsen | null): BarisDraf | null => {
    const c = diProyekIni(id);
    return (c?.status ?? null) === status ? null : { status, dasar: c?.versi ?? null, antre: false };
  };
  const ketuk = (id: string, status: StatusAbsen) => ubahDraf((d) => aturBaris(d, lembar, { [id]: drafUntuk(id, statusKini(id) === status ? null : status) }));
  const kosong = barisTukang.filter((t) => statusKini(t.id) === null && !hadirDiTempatLain(t.id) && !isi[t.id]?.masalah);
  const semuaHadir = () => ubahDraf((d) => aturBaris(d, lembar, Object.fromEntries(kosong.map((t) => [t.id, drafUntuk(t.id, 'hadir')]))));

  const simpan = async () => {
    setMenyimpan(true);
    ubahDraf((d) => antrekan(d, lembar));
    const l = await kirimAntrean();
    if (l.bermasalah > 0) notify(`${l.bermasalah} tukang perlu diperiksa.`, 'error');
    else if (l.galat) notify(l.galat.jenis === 'jaringan' ? 'Belum terkirim. Isian aman di HP ini dan dikirim sendiri saat sinyal kembali.' : l.galat.message, 'error');
    else notify('Absen tersimpan.', 'success');
    if (!data) void muat();
    setMenyimpan(false);
  };
  const tetapPakai = (id: string, b: BarisDraf) => {
    ubahDraf((d) => aturBaris(d, lembar, { [id]: { status: b.status, dasar: b.masalah?.versi ?? null, antre: false } }));
    void simpan();
  };
  const buang = (id: string) => {
    ubahDraf((d) => aturBaris(d, lembar, { [id]: null }));
    void muat();
  };

  const nilai = Object.values(isi);
  const antre = nilai.filter((b) => b.antre && !b.masalah).length;
  const baru = nilai.filter((b) => !b.antre && !b.masalah).length;
  const hadir = barisTukang.filter((t) => statusKini(t.id) === 'hadir').length;
  const absen = barisTukang.filter((t) => statusKini(t.id) === 'absen').length;
  const bisaDitambah = hari.tukang.filter((t) => t.aktif && !barisTukang.some((b) => b.id === t.id));

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section aria-label={`Daftar absen ${namaProyek(proyekId)}`} className="flex min-w-0 flex-col gap-3">
        {tanpaSinyal && (
          <p role="status" className="flex items-start gap-2 rounded-card border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> Tidak ada sinyal. Absen tetap bisa diisi, tetapi catatan yang sudah tersimpan belum terlihat.
          </p>
        )}
        <div className="rounded-card border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-3 md:px-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">{tglPanjang(tanggal)}</h2>
              <p className="text-xs text-slate-600">
                {NAMA_SESI[sesi]}: {hadir} hadir, {absen} absen, {barisTukang.length - hadir - absen} belum diisi
              </p>
            </div>
            <Button onClick={semuaHadir} disabled={kosong.length === 0}>
              <Check /> Semua hadir
            </Button>
          </div>
          {barisTukang.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-600">
              {hari.tukang.some((t) => t.aktif) ? 'Belum ada tukang di proyek ini. Tambahkan lewat pilihan di bawah.' : 'Belum ada tukang terdaftar.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {barisTukang.map((t) => {
                const lain = hadirDiTempatLain(t.id);
                const b = isi[t.id];
                const s = statusKini(t.id);
                return (
                  <li key={t.id} data-testid={`baris-${t.nama}`} className="flex flex-col gap-2 px-3 py-2 md:px-4">
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold text-slate-900">{t.nama}</p>
                        {lain && !b ? (
                          <p className="text-xs text-slate-600">Hadir di {namaProyek(lain.proyek_id)}</p>
                        ) : b?.antre ? (
                          <p className="text-xs font-medium text-amber-700">Belum terkirim</p>
                        ) : b && !b.masalah ? (
                          <p className="text-xs text-slate-600">Belum disimpan</p>
                        ) : null}
                      </div>
                      {!(lain && !b) && (
                        <div role="group" aria-label={`Absen ${t.nama}`} className="flex shrink-0 gap-1.5">
                          <TombolStatus aktif={s === 'hadir'} nada="hadir" onClick={() => ketuk(t.id, 'hadir')} />
                          <TombolStatus aktif={s === 'absen'} nada="absen" onClick={() => ketuk(t.id, 'absen')} />
                        </div>
                      )}
                    </div>
                    {b?.masalah && (
                      <div role="alert" className="flex flex-col gap-2 rounded-control bg-red-50 p-2.5 text-xs text-red-800 sm:flex-row sm:items-center">
                        <span className="flex flex-1 items-start gap-1.5">
                          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {b.masalah.pesan} Isianmu belum disimpan.
                        </span>
                        <span className="flex gap-1.5">
                          {b.masalah.jenis === 'berubah' && (
                            <Button disabled={menyimpan} onClick={() => tetapPakai(t.id, b)}>
                              Pakai isianku
                            </Button>
                          )}
                          <Button onClick={() => buang(t.id)}>{b.masalah.jenis === 'ditolak' ? 'Buang isianku' : 'Pakai yang tersimpan'}</Button>
                        </span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <div className="border-t border-slate-200 p-3 md:px-4">
            {bisaDitambah.length > 0 ? (
              <Select aria-label="Tambah tukang ke proyek ini" value="" onChange={(e) => e.target.value && setDitambah((d) => [...d, e.target.value])}>
                <option value="">+ Tambah tukang ke proyek ini</option>
                {bisaDitambah.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nama}
                  </option>
                ))}
              </Select>
            ) : (
              <Link href="/upahku/tukang?baru=1" className={buttonVariants({ block: true })}>
                <UserPlus /> Daftarkan tukang baru
              </Link>
            )}
          </div>
        </div>
        {baru + antre > 0 && (
          <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 rounded-card border border-slate-200 bg-white p-3 shadow-lg md:bottom-4">
            <p role="status" className="min-w-0 flex-1 text-sm font-semibold text-slate-900">
              {baru > 0 ? `${baru} isian belum disimpan` : `${antre} isian belum terkirim`}
            </p>
            <Button variant="primary" size="lg" disabled={menyimpan} onClick={() => void simpan()}>
              {menyimpan ? 'Menyimpan...' : baru > 0 ? 'Simpan' : 'Kirim lagi'}
            </Button>
          </div>
        )}
      </section>
      <RingkasHari absen={hari.absen} namaProyek={namaProyek} proyekId={proyekId} pilihProyek={pilihProyek} />
    </div>
  );
}

function TombolStatus({ aktif, nada, onClick }: { aktif: boolean; nada: StatusAbsen; onClick: () => void }) {
  const Icon = nada === 'hadir' ? Check : X;
  const warna = nada === 'hadir' ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-red-600 bg-red-600 text-white';
  return (
    <button
      type="button"
      aria-pressed={aktif}
      onClick={onClick}
      className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-control border-[1.5px] px-3 text-sm font-semibold transition-colors ${aktif ? warna : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" /> {nada === 'hadir' ? 'Hadir' : 'Absen'}
    </button>
  );
}

/** Semua proyek pada hari itu, supaya terlihat mana yang sudah diisi. */
function RingkasHari({ absen, namaProyek, proyekId, pilihProyek }: { absen: BarisAbsen[]; namaProyek: (id: string) => string; proyekId: string; pilihProyek: (id: string) => void }) {
  const ids = [...new Set(absen.map((a) => a.proyek_id))].sort((a, b) => namaProyek(a).localeCompare(namaProyek(b), 'id'));
  const jumlah = (id: string, s: Sesi) => absen.filter((a) => a.proyek_id === id && a.sesi === s && a.status === 'hadir').length;
  return (
    <section aria-label="Semua proyek hari itu" className="rounded-card border border-slate-200 bg-white shadow-sm">
      <h2 className="border-b border-slate-200 p-3 text-sm font-bold text-slate-900 md:px-4">Tersimpan hari itu</h2>
      {ids.length === 0 ? (
        <p className="p-4 text-sm text-slate-600">Belum ada absen tersimpan pada tanggal ini.</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {ids.map((id) => (
            <li key={id}>
              <button type="button" onClick={() => pilihProyek(id)} aria-pressed={id === proyekId} className={`flex min-h-[52px] w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 md:px-4 ${id === proyekId ? 'bg-primary-soft' : ''}`}>
                <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{namaProyek(id)}</span>
                <Badge>Pagi {jumlah(id, 'pagi')}</Badge>
                <Badge>Siang {jumlah(id, 'siang')}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

