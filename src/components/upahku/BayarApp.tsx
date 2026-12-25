'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Lock, Plus, Printer } from 'lucide-react';
import { susunAmplop, type Amplop, type Kolom } from '@/lib/upahku/bayar';
import {
  GalatUpahku,
  bacaAbsen,
  bacaBayar,
  bacaBelumDibayar,
  bacaKasbon,
  bacaKeahlian,
  bacaPencatat,
  bacaTambahan,
  bacaTarif,
  bacaTukang,
  coretTambahan,
  tambahTambahan,
  tandaiDibayar,
  type BarisAbsen,
  type BarisBayar,
  type BarisTambahan,
  type BarisTarif,
  type Tukang,
} from '@/lib/upahku/data';
import { geserPeriode, hariIniWita, periodeGajian, periodePada, type JenisTambahan, type Periode } from '@/lib/upahku/hitung';
import { rupiah, teksPeriode, tglPendek, titik } from '@/lib/upahku/format';
import { gabungLembaran, lembaran } from '@/lib/upahku/uang';
import {
  Chip,
  Dialog,
  Hitungan,
  Isian,
  IsianNominal,
  KalenderKehadiran,
  LembarAmplop,
  Layar,
  PanelRincian,
  Peringatan,
  PilihanSegmen,
  StripKehadiran,
  Tombol,
  UangKertas,
  angka,
  jumlahSesi,
  teksSesi,
  useKabar,
  type BarisHitungan,
} from './desain';
import { PesanMuat } from './Pesan';
import { segarkanLencana } from './useLencana';
import { useMuat } from './useMuat';
import { useProyek, type ProyekUpah } from './useProyek';

type AmplopTukang = Amplop<BarisBayar> & { tukang: Tukang; ahli: string };
type NamaProyek = (id: string | null) => string;

const KOLOM: { id: Kolom; judul: string; pendek: string; hampa: string }[] = [
  { id: 'cek', judul: 'Perlu dicek', pendek: 'Dicek', hampa: 'Semua absen dan tarif sudah lengkap.' },
  { id: 'siap', judul: 'Siap dibayar', pendek: 'Siap', hampa: 'Tidak ada amplop yang menunggu.' },
  { id: 'sudah', judul: 'Sudah dibayar', pendek: 'Dibayar', hampa: 'Belum ada yang dibayar.' },
];

const pesan = (e: unknown) => (e instanceof Error ? e.message : 'Terjadi kesalahan.');
const waktuBayar = (b: BarisBayar) => tglPendek(hariIniWita(new Date(b.created_at)));

export function BayarApp() {
  const hariIni = hariIniWita();
  const [periode, setPeriode] = useState<Periode>(() => periodeGajian(hariIni));
  const { proyek, namaProyek } = useProyek();
  const { data, galat, muat } = useMuat(async () => {
    const p = periode;
    const [absen, tukang, keahlian, tarif, tambahan, kasbon, bayar, belum, pencatat] = await Promise.all([
      bacaAbsen(p),
      bacaTukang(),
      bacaKeahlian(),
      bacaTarif(),
      bacaTambahan(p),
      bacaKasbon(),
      bacaBayar(),
      bacaBelumDibayar(),
      bacaPencatat(),
    ]);
    return { periode: p, absen, tukang, keahlian: new Map(keahlian.map((k) => [k.id, k.nama])), tarif, tambahan, kasbon, bayar, belum, pencatat };
  });
  const [potongan, setPotongan] = useState<Record<string, number>>({});
  const [tab, setTab] = useState<Kolom>('siap');
  const [dibuka, setDibuka] = useState<string | null>(null);
  const [ditanya, setDitanya] = useState<string | null>(null);
  const { kabar, beri } = useKabar();

  const mulaiLama = useRef(periode.mulai);
  useEffect(() => {
    if (mulaiLama.current === periode.mulai) return; // muatan pertama sudah dijalankan useMuat
    mulaiLama.current = periode.mulai;
    void muat();
  }, [periode.mulai, muat]);
  const gantiPeriode = (p: Periode) => {
    setPeriode(p);
    setPotongan({});
    setDibuka(null);
  };

  const isi = data?.periode.mulai === periode.mulai ? data : null;
  const amplop = useMemo<AmplopTukang[]>(() => {
    if (!isi) return [];
    const tukang = new Map(isi.tukang.map((t) => [t.id, t]));
    return susunAmplop({ ...isi, potongan }).map((a) => {
      const t = tukang.get(a.tukangId)!;
      return { ...a, tukang: t, ahli: t.keahlian.flatMap((k) => isi.keahlian.get(k) ?? []).join(', ') || 'Tukang' };
    });
  }, [isi, potongan]);

  const selesai = periode.selesai <= hariIni;
  const berikut = geserPeriode(periode, 1);
  const terbuka = amplop.find((a) => a.tukangId === dibuka) ?? null;
  const tanya = amplop.find((a) => a.tukangId === ditanya && !a.bayar) ?? null;
  const per = (k: Kolom) => amplop.filter((a) => a.kolom === k);
  const lama = (isi?.belum ?? []).filter((b) => b.mulai !== periode.mulai && b.jumlah > 0);

  return (
    <Layar judul="Bayar Upah" buka={!!terbuka}>
      <div className="alat">
        <div className="per">
          <button type="button" className="ik" aria-label="Periode sebelumnya" onClick={() => gantiPeriode(geserPeriode(periode, -1))}>
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <span>{teksPeriode(periode)}</span>
          <button type="button" className="ik" aria-label="Periode berikutnya" disabled={berikut.mulai > hariIni} style={{ opacity: berikut.mulai > hariIni ? 0.35 : 1 }} onClick={() => gantiPeriode(berikut)}>
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        </div>
        <Tombol className="lebarsaja" disabled={amplop.length === 0} onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" /> Cetak daftar amplop
        </Tombol>
      </div>

      {lama.map((b) => (
        <button key={b.mulai} type="button" className="taut lama" onClick={() => gantiPeriode(periodePada(b.mulai))}>
          {b.jumlah} tukang belum dibayar di {teksPeriode(periodePada(b.mulai))}
        </button>
      ))}

      {!isi ? (
        <PesanMuat galat={galat} ulang={() => void muat()} berkas="migration_upahku2.sql" />
      ) : amplop.length === 0 ? (
        <p className="kartu rd">Belum ada absen di periode ini, jadi belum ada upah yang perlu dibayar.</p>
      ) : (
        <>
          <PanelTunai amplop={amplop} periode={periode} selesai={selesai} />
          <PilihanSegmen className="hpk" label="Keadaan amplop" nilai={tab} pilih={setTab} pilihan={KOLOM.map((k) => ({ id: k.id, teks: `${k.pendek} ${per(k.id).length}` }))} />
          <div className="papan">
            {KOLOM.map((k) => (
              <section key={k.id} className={`kol ${k.id}${tab === k.id ? ' on' : ''}`} aria-label={k.judul}>
                <h3>
                  <b>{k.judul}</b>
                  <b className="rd n">{per(k.id).length}</b>
                </h3>
                {per(k.id).map((a) => (
                  <KartuAmplop key={a.tukangId} a={a} dibuka={a.tukangId === dibuka} bolehBayar={selesai} absen={isi.absen} buka={() => setDibuka(a.tukangId)} tanya={() => setDitanya(a.tukangId)} />
                ))}
                {per(k.id).length === 0 && (
                  <p className="rd" style={{ padding: '18px 6px' }}>
                    {k.hampa}
                  </p>
                )}
              </section>
            ))}
          </div>
          <DaftarCetak amplop={amplop} periode={periode} />
        </>
      )}

      {isi && terbuka && (
        <Rincian
          key={terbuka.tukangId}
          a={terbuka}
          periode={periode}
          hariIni={hariIni}
          absen={isi.absen}
          tarif={isi.tarif}
          tambahan={isi.tambahan.filter((t) => t.tukang_id === terbuka.tukangId)}
          proyek={proyek}
          namaProyek={namaProyek}
          pembayar={terbuka.bayar?.created_by ? isi.pencatat.get(terbuka.bayar.created_by) : undefined}
          ubahPotongan={(n) => setPotongan((p) => ({ ...p, [terbuka.tukangId]: n }))}
          tanya={() => setDitanya(terbuka.tukangId)}
          tutup={() => setDibuka(null)}
          muat={muat}
          beri={beri}
        />
      )}
      {tanya && (
        <TanyaBayar
          a={tanya}
          periode={periode}
          muat={muat}
          tutup={() => setDitanya(null)}
          selesai={(teks) => {
            setDitanya(null);
            setDibuka(null);
            beri(teks);
            segarkanLencana();
          }}
        />
      )}
      {kabar}
    </Layar>
  );
}

/** Berapa uang yang diambil, dan pecahannya apa saja. */
function PanelTunai({ amplop, periode, selesai }: { amplop: AmplopTukang[]; periode: Periode; selesai: boolean }) {
  const belum = amplop.filter((a) => !a.bayar);
  const tertahan = belum.filter((a) => a.masalah === 'tarif' || a.masalah === 'minus').length;
  const siap = belum.filter((a) => a.masalah !== 'tarif' && a.masalah !== 'minus');
  const isi = siap.map((a) => a.isiAmplop);
  const jumlah = (xs: number[]) => xs.reduce((n, x) => n + x, 0);
  const uang = gabungLembaran(isi);
  const potong = jumlah(siap.map((a) => Math.min(a.potongan, a.potonganMaks)));
  const beres = belum.length === 0;
  return (
    <section className="tunai" aria-label="Uang tunai yang perlu diambil">
      <div>
        <p>{beres ? `Semua ${amplop.length} amplop sudah dibayar` : `${selesai ? 'Ambil tunai' : 'Sementara'} untuk ${isi.filter((n) => n > 0).length} amplop`}</p>
        <p className="raja n">{rupiah(jumlah(beres ? amplop.map((a) => a.isiAmplop) : isi))}</p>
        <p className="rd">Sudah dipotong kasbon {titik(beres ? jumlah(amplop.map((a) => a.potongan)) : potong)}</p>
        {tertahan > 0 && <p className="rd">Belum termasuk {tertahan} tukang yang hitungannya belum bisa dibayar</p>}
        {!selesai && <p className="rd">Periode belum selesai. Bisa dibayar mulai {tglPendek(periode.selesai)}.</p>}
      </div>
      {!beres && (
        <ul className="tump">
          {uang.lembar.map((l) => (
            <li key={l.pecahan}>
              <UangKertas pecahan={l.pecahan} satu={l.jumlah === 1} />
              <div>
                <b className="n">{l.jumlah}</b>
                <p>lembar</p>
              </div>
            </li>
          ))}
          {uang.logam > 0 && (
            <li>
              <div>
                <b className="n">{titik(uang.logam)}</b>
                <p>uang logam</p>
              </div>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

const teksMasalah = (a: AmplopTukang) =>
  a.masalah === 'tarif' ? 'Tarif harian belum ada' : a.masalah === 'minus' ? `Upah minus ${titik(a.upahPenuh)}` : `${a.kosong.length} sesi belum diisi`;

/** Lembar absen pertama yang belum diisi, di proyek terakhir tukang itu bekerja. */
function alamatAbsen(a: AmplopTukang, absen: BarisAbsen[]): string {
  const k = a.kosong[0];
  const terakhir = absen.filter((x) => x.tukang_id === a.tukangId && x.tanggal <= k.tanggal).pop() ?? absen.find((x) => x.tukang_id === a.tukangId);
  return `/upahku/absen?tanggal=${k.tanggal}&sesi=${k.sesi}${terakhir ? `&proyek=${encodeURIComponent(terakhir.proyek_id)}` : ''}`;
}

function KartuAmplop({ a, dibuka, bolehBayar, absen, buka, tanya }: { a: AmplopTukang; dibuka: boolean; bolehBayar: boolean; absen: BarisAbsen[]; buka: () => void; tanya: () => void }) {
  const potong = Math.min(a.potongan, a.potonganMaks);
  const dipotong = a.bayar ? a.potongan : potong;
  return (
    <article className={`amp${a.bayar ? ' lns' : ''}${dibuka ? ' on' : ''}`}>
      <div className="ujung">
        <div>
          <button type="button" className="nama" onClick={buka}>
            {a.tukang.nama}
          </button>
          <p className="rd">{a.ahli}</p>
        </div>
        <b className="uang n">{angka(a.masalah === 'tarif' ? null : a.isiAmplop)}</b>
      </div>
      <StripKehadiran hari={a.hari} />
      <p className="rd kc">
        {teksSesi(a.hari)}
        {dipotong > 0 && `. Potong kasbon ${titik(dipotong)}`}
      </p>
      {a.masalah && <Peringatan>{teksMasalah(a)}</Peringatan>}
      <div className="ujung tg">
        {a.bayar ? <p className="rd kc">Dibayar {waktuBayar(a.bayar)}</p> : a.isiAmplop === 0 || a.masalah === 'tarif' || a.masalah === 'minus' ? <span /> : <LembarAmplop nominal={a.isiAmplop} />}
        {a.bayar ? (
          <Chip nada="harian">
            <Lock size={14} aria-hidden="true" /> Terkunci
          </Chip>
        ) : a.masalah === 'tarif' ? (
          <Link className="btn" href={`/upahku/tukang?id=${a.tukangId}`}>
            Isi tarif
          </Link>
        ) : a.masalah === 'kosong' ? (
          <Link className="btn" href={alamatAbsen(a, absen)}>
            Isi absen
          </Link>
        ) : a.masalah === 'minus' ? (
          <Tombol onClick={buka}>Periksa koreksi</Tombol>
        ) : (
          bolehBayar && (
            <Tombol utama aria-label={`Bayar ${a.tukang.nama}`} onClick={tanya}>
              {a.isiAmplop > 0 ? 'Bayar' : 'Tutup'}
            </Tombol>
          )
        )}
      </div>
    </article>
  );
}

const NAMA_TAMBAHAN: Record<JenisTambahan, string> = { lembur: 'Lembur', bonus: 'Bonus', penyesuaian: 'Koreksi' };

function Rincian({
  a,
  periode,
  hariIni,
  absen,
  tarif,
  tambahan,
  proyek,
  namaProyek,
  pembayar,
  ubahPotongan,
  tanya,
  tutup,
  muat,
  beri,
}: {
  a: AmplopTukang;
  periode: Periode;
  hariIni: string;
  absen: BarisAbsen[];
  tarif: BarisTarif[];
  tambahan: BarisTambahan[];
  proyek: ProyekUpah[];
  namaProyek: NamaProyek;
  pembayar?: string;
  ubahPotongan: (n: number) => void;
  tanya: () => void;
  tutup: () => void;
  muat: () => Promise<void>;
  beri: (teks: string) => void;
}) {
  const [menambah, setMenambah] = useState(false);
  const [mencoret, setMencoret] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const selesai = periode.selesai <= hariIni;
  const salahPotong = !a.bayar && a.potongan > a.potonganMaks;
  // Nama proyek pada pembayaran disalin saat dibayar, jadi tetap ada walau proyeknya kemudian dihapus
  const nama: NamaProyek = (id) => a.bayar?.rincian.proyek.find((p) => p.proyek_id === id)?.proyek_nama ?? namaProyek(id);

  const coret = async (t: BarisTambahan) => {
    setMencoret(t.id);
    setGalat(null);
    try {
      await coretTambahan(t.id);
      await muat();
      beri(`${NAMA_TAMBAHAN[t.jenis]} ${a.tukang.nama} dicoret`);
    } catch (e) {
      setGalat(pesan(e));
    }
    setMencoret(null);
  };

  const tarifku = tarif.filter((t) => t.tukang_id === a.tukangId && t.mulai <= periode.selesai);
  const awal = tarifku.filter((t) => t.mulai <= periode.mulai).pop();
  const naik = tarifku.filter((t) => t.mulai > periode.mulai);
  const teksTarif = [awal && `${rupiah(awal.harian)} per hari`, ...naik.map((t) => `${titik(t.harian)} mulai ${tglPendek(t.mulai)}`)].filter(Boolean).join(', ') || 'belum ada tarif';

  const baris: BarisHitungan[] = [
    ...a.kelompok.map((k) => ({
      id: `${k.proyek_id}|${k.tarif}`,
      nama: `${nama(k.proyek_id)}, ${k.sesi} sesi`,
      cara: k.tarif === null ? 'Tarif belum ada' : k.tarif % 2 === 0 ? `${titik(k.tarif / 2)} per sesi` : `${titik(k.tarif)} per hari`,
      nilai: k.tarif === null ? null : k.nilai,
    })),
    ...tambahan.map((t) => ({
      id: t.id,
      nama: t.proyek_id ? `${NAMA_TAMBAHAN[t.jenis]} ${nama(t.proyek_id)}` : NAMA_TAMBAHAN[t.jenis],
      cara: (
        <>
          {tglPendek(t.tanggal)}. {t.keterangan}
          {!a.bayar && (
            <div>
              <button type="button" className="taut" disabled={mencoret !== null} onClick={() => void coret(t)}>
                {mencoret === t.id ? 'Mencoret...' : 'Coret'}
              </button>
            </div>
          )}
        </>
      ),
      nilai: t.nominal,
    })),
    ...(a.hasil.sesiBorongan > 0 ? [{ id: 'borongan', nama: `Borongan, ${a.hasil.sesiBorongan} sesi`, cara: 'Dibayar terpisah ke kepala tim', nilai: 0 }] : []),
  ];

  const terbawa = a.sisaKasbon - Math.min(a.potongan, a.potonganMaks);
  const kaki = (
    <>
      <div className="ujung tg">
        <span>Isi amplop</span>
        <b className="uang n">{a.masalah === 'tarif' ? 'Belum ada' : rupiah(a.isiAmplop)}</b>
      </div>
      {a.masalah !== 'tarif' && a.masalah !== 'minus' && <LembarAmplop nominal={a.isiAmplop} rinci />}
      {a.bayar ? (
        <p className="rd">
          Dibayar {waktuBayar(a.bayar)}
          {pembayar && ` oleh ${pembayar}`}. Hitungannya terkunci. Koreksi diisi di periode berikutnya.
        </p>
      ) : a.masalah === 'tarif' ? (
        <Link className="btn utama" href={`/upahku/tukang?id=${a.tukangId}`}>
          Isi tarif dulu
        </Link>
      ) : a.masalah === 'minus' ? (
        <p className="err">Upah tidak boleh minus. Coret koreksinya, lalu bagi sebagian ke periode berikutnya.</p>
      ) : !selesai ? (
        <p className="rd">Bisa dibayar mulai {tglPendek(periode.selesai)}, saat periode selesai.</p>
      ) : (
        <>
          {a.masalah === 'kosong' && (
            <Link className="btn" href={alamatAbsen(a, absen)}>
              Isi {a.kosong.length} sesi yang kosong
            </Link>
          )}
          {salahPotong && (
            <p className="err" role="alert">
              Potongan kasbon paling banyak {rupiah(a.potonganMaks)}.
            </p>
          )}
          <Tombol utama disabled={salahPotong} onClick={tanya}>
            {a.isiAmplop > 0 ? `Bayar ${a.tukang.nama}` : `Tutup hitungan ${a.tukang.nama}`}
          </Tombol>
        </>
      )}
    </>
  );

  return (
    <PanelRincian judul={a.tukang.nama} tutup={tutup} kaki={kaki}>
      <p className="rd">
        {a.ahli}, {teksTarif}
      </p>
      <KalenderKehadiran
        hari={a.hari.map((h) => {
          const di = (sesi: 'pagi' | 'siang') => {
            const x = absen.find((b) => b.tukang_id === a.tukangId && b.tanggal === h.tanggal && b.sesi === sesi && b.status === 'hadir');
            return x && nama(x.proyek_id);
          };
          return { ...h, proyek: { pagi: di('pagi'), siang: di('siang') } };
        })}
      />
      <section>
        <div className="ujung tg">
          <h3>Hitungan upah</h3>
          {!a.bayar && !menambah && (
            <button type="button" className="taut" onClick={() => setMenambah(true)}>
              <Plus size={18} aria-hidden="true" /> Lembur, bonus, koreksi
            </button>
          )}
        </div>
        {menambah && !a.bayar && (
          <FormTambahan
            a={a}
            periode={periode}
            hariIni={hariIni}
            proyek={proyek}
            tutup={() => setMenambah(false)}
            simpan={async (t) => {
              await tambahTambahan({ ...t, tukang_id: a.tukangId });
              await muat();
              setMenambah(false);
              beri(`${NAMA_TAMBAHAN[t.jenis]} ${a.tukang.nama} disimpan, ${rupiah(t.nominal)}`);
            }}
          />
        )}
        {galat && (
          <p className="err" role="alert">
            {galat}
          </p>
        )}
        <Hitungan baris={baris} jumlah={{ nama: 'Upah penuh', nilai: a.masalah === 'tarif' ? null : a.upahPenuh }} />
      </section>
      {a.bayar
        ? a.potongan > 0 && <Hitungan baris={[{ id: 'potong', nama: 'Potong kasbon', nilai: -a.potongan }]} />
        : a.sisaKasbon > 0 && (
            <Isian
              label="Potong kasbon (Rp)"
              bantu={`Kasbon ${titik(a.sisaKasbon)}, ${terbawa > 0 ? `${titik(terbawa)} terbawa ke gajian berikutnya` : 'lunas'}`}
            >
              <IsianNominal nilai={a.potongan} ubah={ubahPotongan} nolTampil aria-invalid={salahPotong} />
            </Isian>
          )}
    </PanelRincian>
  );
}

type PilihanTambahan = 'lembur' | 'bonus' | 'tambah' | 'kurang';
const PILIHAN_TAMBAHAN: { id: PilihanTambahan; teks: string; jenis: JenisTambahan }[] = [
  { id: 'lembur', teks: 'Lembur', jenis: 'lembur' },
  { id: 'bonus', teks: 'Bonus', jenis: 'bonus' },
  { id: 'tambah', teks: 'Koreksi +', jenis: 'penyesuaian' },
  { id: 'kurang', teks: 'Koreksi -', jenis: 'penyesuaian' },
];

function FormTambahan({
  a,
  periode,
  hariIni,
  proyek,
  simpan,
  tutup,
}: {
  a: AmplopTukang;
  periode: Periode;
  hariIni: string;
  proyek: ProyekUpah[];
  simpan: (t: Pick<BarisTambahan, 'proyek_id' | 'tanggal' | 'jenis' | 'nominal' | 'keterangan'>) => Promise<void>;
  tutup: () => void;
}) {
  // Proyek yang paling banyak dikerjakan periode ini menjadi pilihan awal
  const seringnya = [...a.hasil.proyek].sort((x, y) => y.sesiHarian - x.sesiHarian)[0]?.proyek_id;
  const akhir = periode.selesai < hariIni ? periode.selesai : hariIni;
  const [pilihan, setPilihan] = useState<PilihanTambahan>('lembur');
  const [nominal, setNominal] = useState(0);
  const [proyekId, setProyekId] = useState(() => (proyek.some((p) => p.id === seringnya) ? seringnya! : ''));
  const [tanggal, setTanggal] = useState(akhir);
  const [keterangan, setKeterangan] = useState('');
  const [salah, setSalah] = useState<string | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const jenis = PILIHAN_TAMBAHAN.find((p) => p.id === pilihan)!.jenis;

  const kirim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (menyimpan) return;
    if (!nominal || !keterangan.trim()) return setSalah('Isi nominal dan keterangannya dulu.');
    if (jenis !== 'bonus' && !proyekId) return setSalah('Pilih proyeknya dulu.');
    if (!tanggal || tanggal < periode.mulai || tanggal > akhir) return setSalah(`Tanggalnya antara ${tglPendek(periode.mulai)} dan ${tglPendek(akhir)}.`);
    setMenyimpan(true);
    setSalah(null);
    try {
      await simpan({ proyek_id: proyekId || null, tanggal, jenis, nominal: pilihan === 'kurang' ? -nominal : nominal, keterangan: keterangan.trim() });
    } catch (err) {
      setSalah(pesan(err));
      setMenyimpan(false);
    }
  };
  return (
    <form className="tumpuk" style={{ background: 'var(--kotak)', borderRadius: 14, padding: 14, gap: 14, margin: '8px 0' }} noValidate onSubmit={(e) => void kirim(e)}>
      <div className="jns" role="group" aria-label="Jenis">
        {PILIHAN_TAMBAHAN.map((p) => (
          <Tombol key={p.id} utama={p.id === pilihan} aria-pressed={p.id === pilihan} onClick={() => setPilihan(p.id)}>
            {p.teks}
          </Tombol>
        ))}
      </div>
      <Isian label="Nominal (Rp)">
        <IsianNominal nilai={nominal} ubah={setNominal} autoFocus />
      </Isian>
      <Isian label={jenis === 'bonus' ? 'Proyek (boleh kosong)' : 'Proyek'}>
        <select className="isian" value={proyekId} onChange={(e) => setProyekId(e.target.value)}>
          <option value="">{jenis === 'bonus' ? 'Tanpa proyek' : 'Pilih proyek'}</option>
          {proyek.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nama}
              {p.selesai ? ' (selesai)' : ''}
            </option>
          ))}
        </select>
      </Isian>
      <Isian label="Tanggal">
        <input type="date" className="isian" min={periode.mulai} max={akhir} value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
      </Isian>
      <Isian label="Keterangan" salah={salah}>
        <input className="isian" maxLength={200} value={keterangan} onChange={(e) => setKeterangan(e.target.value)} />
      </Isian>
      <div className="dg">
        <Tombol disabled={menyimpan} onClick={tutup}>
          Batal
        </Tombol>
        <Tombol utama type="submit" disabled={menyimpan}>
          {menyimpan ? 'Menyimpan...' : 'Simpan'}
        </Tombol>
      </div>
    </form>
  );
}

function TanyaBayar({ a, periode, muat, tutup, selesai }: { a: AmplopTukang; periode: Periode; muat: () => Promise<void>; tutup: () => void; selesai: (teks: string) => void }) {
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const nama = a.tukang.nama;
  const potongan = Math.min(a.potongan, a.potonganMaks);
  const bayar = async () => {
    setSibuk(true);
    setGalat(null);
    try {
      const b = await tandaiDibayar(a.tukangId, periode, { potongan, upahPenuh: a.upahPenuh, kasbon: a.sisaKasbon });
      await muat();
      selesai(b.baru ? `Amplop ${nama} dibayar, ${rupiah(b.isi_amplop)}` : `Amplop ${nama} sudah dibayar lebih dulu, ${rupiah(b.isi_amplop)}`);
    } catch (e) {
      // Hitungannya bisa berubah karena owner lain; tampilkan angka terbaru sebelum ditekan lagi
      if (e instanceof GalatUpahku && e.jenis === 'ditolak') await muat();
      setGalat(e instanceof GalatUpahku && e.jenis === 'jaringan' ? 'Tidak ada sambungan, jadi belum pasti tersimpan. Tekan lagi saat sinyal kembali; tidak akan terbayar dua kali.' : pesan(e));
      setSibuk(false);
    }
  };
  const kosong = jumlahSesi(a.hari).kosong;
  return (
    <Dialog judul={a.isiAmplop > 0 ? `Amplop ${nama} sudah diserahkan?` : `Tutup hitungan ${nama}?`} ya={a.isiAmplop > 0 ? 'Ya, sudah' : 'Ya, tutup'} sibuk={sibuk} galat={galat} onYa={() => void bayar()} tutup={tutup}>
      <p className="raja n" style={{ fontSize: '2.625rem' }}>
        {rupiah(a.isiAmplop)}
      </p>
      <LembarAmplop nominal={a.isiAmplop} rinci />
      <p className="rd">
        {a.isiAmplop === 0 && potongan > 0 && `Seluruh upahnya, ${titik(potongan)}, dipakai melunasi kasbon. `}
        {kosong > 0 && `${kosong} sesi belum diisi dan tidak bisa diisi lagi setelah ini. `}
        Hitungan {nama} akan terkunci.
      </p>
    </Dialog>
  );
}

/** Hanya terlihat di kertas. Kolom paraf dikosongkan untuk tanda terima. */
function DaftarCetak({ amplop, periode }: { amplop: AmplopTukang[]; periode: Periode }) {
  const [siap, setSiap] = useState(false);
  useEffect(() => setSiap(true), []);
  if (!siap) return null;
  const isi = amplop.filter((a) => a.masalah !== 'tarif' && a.masalah !== 'minus');
  const potong = (a: AmplopTukang) => (a.bayar ? a.potongan : Math.min(a.potongan, a.potonganMaks));
  const jumlah = (f: (a: AmplopTukang) => number) => titik(isi.reduce((n, a) => n + f(a), 0));
  return createPortal(
    <div className="cetak-upahku" aria-hidden="true">
      <h1>Daftar amplop</h1>
      <p>{teksPeriode(periode)}</p>
      <table>
        <thead>
          <tr>
            <th>No</th>
            <th>Nama</th>
            <th className="kanan">Upah penuh</th>
            <th className="kanan">Potong kasbon</th>
            <th className="kanan">Isi amplop</th>
            <th>Lembar</th>
            <th>Keadaan</th>
            <th style={{ width: '18%' }}>Paraf</th>
          </tr>
        </thead>
        <tbody>
          {isi.map((a, i) => (
            <tr key={a.tukangId}>
              <td>{i + 1}</td>
              <td>{a.tukang.nama}</td>
              <td className="kanan">{angka(a.upahPenuh)}</td>
              <td className="kanan">{potong(a) ? `-${titik(potong(a))}` : '0'}</td>
              <td className="kanan">{angka(a.isiAmplop)}</td>
              <td>
                {lembaran(a.isiAmplop)
                  .lembar.map((l) => `${l.jumlah} x ${l.pecahan / 1000} rb`)
                  .join(', ')}
              </td>
              <td>{a.bayar ? `Dibayar ${waktuBayar(a.bayar)}` : a.masalah === 'kosong' ? teksMasalah(a) : 'Belum dibayar'}</td>
              <td />
            </tr>
          ))}
          <tr>
            <th colSpan={2}>Jumlah</th>
            <th className="kanan">{jumlah((a) => a.upahPenuh)}</th>
            <th className="kanan">-{jumlah(potong)}</th>
            <th className="kanan">{jumlah((a) => a.isiAmplop)}</th>
            <th colSpan={3} />
          </tr>
        </tbody>
      </table>
    </div>,
    document.body
  );
}
