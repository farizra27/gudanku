'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Archive, ArrowLeft, FileSpreadsheet, Plus, Search } from 'lucide-react';
import { ConfirmDialog, type ConfirmRequest } from '@/components/ConfirmDialog';
import { Badge, Button, Field, Input, Select, buttonVariants } from '@/components/ui';
import { useAppData } from '@/context/AppDataContext';
import {
  aturAktifTukang,
  bacaAbsen,
  bacaKeahlian,
  bacaTarif,
  bacaTukang,
  coretTarif,
  simpanTukang,
  tambahTarif,
  type BarisTarif,
  type Keahlian,
  type Tukang,
} from '@/lib/upahku/data';
import { hariIniWita, hitungUpah, periodePada, tarifPada } from '@/lib/upahku/hitung';
import { keAngka, rupiah, teksPeriode, tgl, titik } from '@/lib/upahku/format';
import { PesanMuat } from './Pesan';
import { useMuat } from './useMuat';
import { useProyek } from './useProyek';

interface Data {
  tukang: Tukang[];
  keahlian: Keahlian[];
  tarif: BarisTarif[];
}

export function TukangApp() {
  const param = useSearchParams();
  const { data, galat, muat } = useMuat<Data>(async () => {
    const [tukang, keahlian, tarif] = await Promise.all([bacaTukang(), bacaKeahlian(), bacaTarif()]);
    return { tukang, keahlian, tarif };
  });
  /** id tukang, 'baru', atau null = belum memilih */
  const [pilih, setPilih] = useState<string | null>(() => (param.get('baru') ? 'baru' : param.get('id')));
  const [cari, setCari] = useState('');
  const [keahlianId, setKeahlianId] = useState('');
  if (!data) return <PesanMuat galat={galat} ulang={() => void muat()} />;

  const aktif = data.tukang.filter((t) => t.aktif);
  const tampil = aktif.filter((t) => t.nama.toLowerCase().includes(cari.trim().toLowerCase()) && (!keahlianId || t.keahlian.includes(keahlianId)));
  const namaKeahlian = (id: string) => data.keahlian.find((k) => k.id === id)?.nama;
  const terpilih = data.tukang.find((t) => t.id === pilih) ?? null;
  const terbuka = pilih === 'baru' || terpilih !== null;
  const hariIni = hariIniWita();

  return (
    <div className="flex flex-col gap-4">
      <div className={`flex-wrap items-center justify-between gap-2 ${terbuka ? 'hidden lg:flex' : 'flex'}`}>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Tukang</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/upahku/import" className={buttonVariants()}>
            <FileSpreadsheet /> Import Excel
          </Link>
          <Button variant="primary" onClick={() => setPilih('baru')}>
            <Plus /> Tambah tukang
          </Button>
        </div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section aria-label="Daftar tukang" className={`flex-col gap-3 ${terbuka ? 'hidden lg:flex' : 'flex'}`}>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <Input type="search" aria-label="Cari nama tukang" placeholder="Cari nama" value={cari} onChange={(e) => setCari(e.target.value)} className="pl-9" />
            </div>
            {data.keahlian.length > 0 && (
              <Select aria-label="Saring keahlian" value={keahlianId} onChange={(e) => setKeahlianId(e.target.value)} className="w-auto max-w-[45%]">
                <option value="">Semua keahlian</option>
                {data.keahlian.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama}
                  </option>
                ))}
              </Select>
            )}
          </div>
          {tampil.length === 0 ? (
            <p className="rounded-card border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
              {aktif.length === 0 ? 'Belum ada tukang. Tekan "Tambah tukang" untuk mendaftarkan yang pertama.' : 'Tidak ada tukang yang cocok.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm">
              {tampil.map((t) => {
                const harian = tarifPada(data.tarif, t.id, hariIni);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setPilih(t.id)}
                      aria-current={t.id === pilih ? 'true' : undefined}
                      className={`flex min-h-[56px] w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50 md:px-4 ${t.id === pilih ? 'bg-primary-soft' : ''}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-semibold text-slate-900">{t.nama}</span>
                        <span className="block text-xs text-slate-600">{t.keahlian.map(namaKeahlian).filter(Boolean).join(', ') || 'Keahlian belum diisi'}</span>
                      </span>
                      {harian === null ? <Badge tone="warn">Belum ada tarif</Badge> : <span className="text-sm font-semibold tabular-nums text-slate-900">{rupiah(harian)}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        {terbuka ? (
          <div className="flex min-w-0 flex-col gap-4">
            <Button variant="ghost" className="self-start lg:hidden" onClick={() => setPilih(null)}>
              <ArrowLeft /> Daftar tukang
            </Button>
            <Formulir key={pilih} tukang={terpilih} data={data} muat={muat} pilih={setPilih} />
            {terpilih && <TarifTukang key={`tarif-${terpilih.id}`} tukang={terpilih} tarif={data.tarif} muat={muat} />}
            {terpilih && <PeriodeIni key={`periode-${terpilih.id}`} tukang={terpilih} tarif={data.tarif} />}
          </div>
        ) : (
          <p className="hidden rounded-card border border-dashed border-slate-300 p-10 text-center text-sm text-slate-600 lg:block">Pilih tukang untuk melihat tarif dan absennya.</p>
        )}
      </div>
    </div>
  );
}

const kartu = 'flex flex-col gap-4 rounded-card border border-slate-200 bg-white p-4 shadow-sm md:p-5';

function Formulir({ tukang, data, muat, pilih }: { tukang: Tukang | null; data: Data; muat: () => Promise<void>; pilih: (id: string | null) => void }) {
  const { notify } = useAppData();
  const [nama, setNama] = useState(tukang?.nama ?? '');
  const [telepon, setTelepon] = useState(tukang?.telepon ?? '');
  const [keahlian, setKeahlian] = useState<string[]>(tukang?.keahlian ?? []);
  const [harian, setHarian] = useState('');
  const [mulai, setMulai] = useState(() => periodePada(hariIniWita()).mulai);
  const [sibuk, setSibuk] = useState(false);
  const [tanya, setTanya] = useState<ConfirmRequest | null>(null);
  const kembar = data.tukang.find((t) => t.id !== tukang?.id && t.nama.toLowerCase() === nama.trim().toLowerCase());

  const kirim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sibuk || !nama.trim()) return;
    setSibuk(true);
    try {
      const id = await simpanTukang({ nama, telepon, keahlian }, tukang?.id);
      let pesan = tukang ? 'Data tukang diperbarui.' : 'Tukang ditambahkan.';
      let jenis: 'success' | 'error' = 'success';
      if (!tukang && keAngka(harian) > 0) {
        await tambahTarif(id, keAngka(harian), mulai).catch((g: Error) => {
          pesan = `Tukang ditambahkan, tetapi tarifnya belum tersimpan: ${g.message}`;
          jenis = 'error';
        });
      }
      notify(pesan, jenis);
      await muat();
      pilih(id);
    } catch (g) {
      notify((g as Error).message, 'error');
    } finally {
      setSibuk(false);
    }
  };
  const arsipkan = () =>
    setTanya({
      title: `Arsipkan ${tukang!.nama}?`,
      message: 'Tukang ini tidak muncul lagi di daftar absen. Riwayat absen dan upahnya tetap tersimpan. Admin bisa memulihkannya di Settings, Arsip Tukang.',
      confirmLabel: 'Arsipkan',
      onConfirm: async () => {
        try {
          await aturAktifTukang(tukang!.id, false);
          notify(`${tukang!.nama} diarsipkan.`, 'success');
          pilih(null);
          await muat();
        } catch (g) {
          notify((g as Error).message, 'error');
        }
      },
    });

  return (
    <form onSubmit={(e) => void kirim(e)} className={kartu}>
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 break-words text-lg font-bold text-slate-900">{tukang ? tukang.nama : 'Tukang baru'}</h2>
        {tukang && !tukang.aktif && <Badge>Diarsipkan</Badge>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama" htmlFor="tukang-nama" required hint={kembar ? `Nama ini sudah dipakai${kembar.aktif ? '' : ' tukang yang diarsipkan'}. Tambahkan pembeda bila orangnya berbeda.` : undefined}>
          <Input id="tukang-nama" required maxLength={100} value={nama} onChange={(e) => setNama(e.target.value)} />
        </Field>
        <Field label="Nomor telepon" htmlFor="tukang-telepon">
          <Input id="tukang-telepon" type="tel" maxLength={30} value={telepon} onChange={(e) => setTelepon(e.target.value)} />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-xs font-semibold text-slate-600">Keahlian</legend>
        <div className="flex flex-wrap gap-2">
          {data.keahlian
            .filter((k) => k.aktif || keahlian.includes(k.id))
            .map((k) => (
              <label key={k.id} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-control border border-slate-200 px-3 text-sm text-slate-800 has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
                <input type="checkbox" className="h-4 w-4 accent-brand" checked={keahlian.includes(k.id)} onChange={(e) => setKeahlian((d) => (e.target.checked ? [...d, k.id] : d.filter((x) => x !== k.id)))} />
                {k.nama}
              </label>
            ))}
          {data.keahlian.length === 0 && <p className="text-xs text-slate-600">Belum ada pilihan. Admin mengisinya di Settings, Master Data.</p>}
        </div>
      </fieldset>
      {!tukang && (
        <div className="grid gap-4 sm:grid-cols-2">
          <IsianTarif harian={harian} setHarian={setHarian} mulai={mulai} setMulai={setMulai} hint="Boleh dikosongkan dulu." />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={sibuk || !nama.trim()}>
          {sibuk ? 'Menyimpan...' : 'Simpan'}
        </Button>
        {!tukang && <Button onClick={() => pilih(null)}>Batal</Button>}
        {tukang?.aktif && (
          <Button variant="ghost" className="ml-auto" onClick={arsipkan}>
            <Archive /> Arsipkan
          </Button>
        )}
      </div>
      <ConfirmDialog request={tanya} onClose={() => setTanya(null)} />
    </form>
  );
}

function IsianTarif(p: { harian: string; setHarian: (v: string) => void; mulai: string; setMulai: (v: string) => void; hint?: string }) {
  const n = keAngka(p.harian);
  return (
    <>
      <Field label="Tarif per hari (Rp)" htmlFor="tarif-harian" hint={n > 0 ? `Per sesi ${rupiah(Math.round(n / 2))}` : p.hint}>
        <Input id="tarif-harian" inputMode="numeric" placeholder="0" value={p.harian} onChange={(e) => p.setHarian(keAngka(e.target.value) ? titik(keAngka(e.target.value)) : '')} />
      </Field>
      <Field label="Berlaku mulai" htmlFor="tarif-mulai">
        <Input id="tarif-mulai" type="date" required value={p.mulai} onChange={(e) => p.setMulai(e.target.value)} />
      </Field>
    </>
  );
}

function TarifTukang({ tukang, tarif, muat }: { tukang: Tukang; tarif: BarisTarif[]; muat: () => Promise<void> }) {
  const { notify } = useAppData();
  const [harian, setHarian] = useState('');
  const [mulai, setMulai] = useState(hariIniWita);
  const [sibuk, setSibuk] = useState(false);
  const [tanya, setTanya] = useState<ConfirmRequest | null>(null);
  const daftar = tarif.filter((t) => t.tukang_id === tukang.id).sort((a, b) => b.mulai.localeCompare(a.mulai));
  const berlaku = daftar.find((t) => t.mulai <= hariIniWita())?.id;

  const jalankan = async (kerja: () => Promise<void>, pesan: string) => {
    setSibuk(true);
    try {
      await kerja();
      notify(pesan, 'success');
      setHarian('');
      await muat();
    } catch (g) {
      notify((g as Error).message, 'error');
    } finally {
      setSibuk(false);
    }
  };
  const coret = (t: BarisTarif) =>
    setTanya({
      title: 'Coret tarif ini?',
      message: `${rupiah(t.harian)} mulai ${tgl(t.mulai)}. Hitungan hari-hari itu memakai tarif sebelumnya, atau tidak terhitung bila tidak ada.`,
      confirmLabel: 'Coret',
      tone: 'danger',
      onConfirm: () => jalankan(() => coretTarif(t.id), 'Tarif dicoret.'),
    });

  return (
    <section className={kartu}>
      <div>
        <h2 className="text-base font-bold text-slate-900">Tarif</h2>
        <p className="mt-1 text-xs text-slate-600">Kenaikan ditulis sebagai tarif baru, supaya hitungan hari sebelumnya tidak berubah.</p>
      </div>
      {daftar.length === 0 ? (
        <p className="text-sm text-amber-700">Belum ada tarif, jadi upahnya belum bisa dihitung.</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {daftar.map((t) => (
            <li key={t.id} className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 py-1">
              <span className="text-sm font-semibold tabular-nums text-slate-900">{rupiah(t.harian)}</span>
              <span className="text-xs text-slate-600">mulai {tgl(t.mulai)}</span>
              {t.id === berlaku && <Badge tone="ok">Berlaku</Badge>}
              {t.mulai > hariIniWita() && <Badge tone="info">Akan datang</Badge>}
              <Button variant="ghost" className="ml-auto" disabled={sibuk} aria-label={`Coret tarif mulai ${tgl(t.mulai)}`} onClick={() => coret(t)}>
                Coret
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid items-start gap-4 border-t border-slate-200 pt-4 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          if (keAngka(harian) > 0) void jalankan(() => tambahTarif(tukang.id, keAngka(harian), mulai), 'Tarif ditambahkan.');
        }}
      >
        <IsianTarif harian={harian} setHarian={setHarian} mulai={mulai} setMulai={setMulai} />
        <Button type="submit" className="sm:mt-[22px]" disabled={sibuk || keAngka(harian) === 0}>
          Tambah tarif
        </Button>
      </form>
      <ConfirmDialog request={tanya} onClose={() => setTanya(null)} />
    </section>
  );
}

function PeriodeIni({ tukang, tarif }: { tukang: Tukang; tarif: BarisTarif[] }) {
  const { namaProyek } = useProyek();
  const periode = periodePada(hariIniWita());
  const { data, galat, muat } = useMuat(() => bacaAbsen(periode));
  if (!data) return <PesanMuat galat={galat} ulang={() => void muat()} />;
  const h = hitungUpah({ tukangId: tukang.id, periode, absen: data, tarif });
  return (
    <section className={kartu}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">Periode ini</h2>
          <p className="mt-1 text-xs text-slate-600">{teksPeriode(periode)}</p>
        </div>
        <Link href="/upahku/absen/rekap" className={buttonVariants()}>
          Lihat rekap
        </Link>
      </div>
      {h.proyek.length === 0 ? (
        <p className="text-sm text-slate-600">Belum ada kehadiran.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-600">
            <tr>
              <th className="py-2 font-semibold">Proyek</th>
              <th className="py-2 text-right font-semibold">Sesi</th>
              <th className="py-2 text-right font-semibold">Upah harian</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 tabular-nums text-slate-900">
            {h.proyek.map((b) => (
              <tr key={b.proyek_id}>
                <td className="py-2">{namaProyek(b.proyek_id)}</td>
                <td className="py-2 text-right">{b.sesiHarian}</td>
                <td className="whitespace-nowrap py-2 text-right">{rupiah(b.harian)}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <td className="py-2">Jumlah</td>
              <td className="py-2 text-right">{h.sesiHarian}</td>
              <td className="whitespace-nowrap py-2 text-right">{rupiah(h.upahHarian)}</td>
            </tr>
          </tbody>
        </table>
      )}
      {h.tanpaTarif.length > 0 && <p className="text-sm text-amber-700">{h.tanpaTarif.length} sesi belum terhitung karena tarifnya belum ada.</p>}
    </section>
  );
}
