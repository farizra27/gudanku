'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Link2 } from 'lucide-react';
import {
  JENIS_BIAYA,
  gabungProyek,
  hitungBiaya,
  jumlahPorsi,
  pemakaianAnggaran,
  porsiKosong,
  totalPorsi,
  type AnggaranUpah,
  type BiayaPeriode,
  type JenisBiaya,
  type Porsi,
  type PorsiProyek,
} from '@/lib/upahku/biaya';
import { bacaAbsen, bacaBayar, bacaBorongan, bacaTambahan, bacaTarif, bacaTukang } from '@/lib/upahku/data';
import { hariIniWita, periodeGajian } from '@/lib/upahku/hitung';
import { rupiah, teksPeriode, teksPeriodePendek, tgl } from '@/lib/upahku/format';
import { Chip, Hitungan, Layar, PanelRincian, PilihanSegmen, PitaPorsi, TitikWarna, angka } from './desain';
import { PesanMuat } from './Pesan';
import { useAnggaranUpah } from './useAnggaranUpah';
import { useMuat } from './useMuat';
import { useProyek } from './useProyek';

const NAMA: Record<JenisBiaya, string> = { harian: 'Harian', lembur: 'Lembur', borongan: 'Borongan', bonus: 'Bonus, koreksi' };
const SEJAK_AWAL = { mulai: '2000-01-01', selesai: '9999-12-31' };
const GAJIAN_TAMPIL = 6;

const isiPita = (p: Porsi) => JENIS_BIAYA.map((jenis) => ({ jenis, nilai: p[jenis] }));

async function baca() {
  const [tukang, tarif, absen, tambahan, borongan, bayar] = await Promise.all([bacaTukang(), bacaTarif(), bacaAbsen(SEJAK_AWAL), bacaTambahan(SEJAK_AWAL), bacaBorongan(), bacaBayar()]);
  const terkunci = bayar.map((b) => ({ tukang_id: b.tukang_id, periode_mulai: b.periode.mulai, proyek: b.rincian.proyek }));
  // Nama yang tersalin saat dibayar, untuk proyek yang sudah dihapus dari GudanKu
  const namaTersalin = new Map<string, string>();
  for (const p of [...borongan, ...bayar.flatMap((b) => b.rincian.proyek)]) if (p.proyek_id && p.proyek_nama) namaTersalin.set(p.proyek_id, p.proyek_nama);
  return { tukang, tarif, absen, tambahan, borongan, terkunci, namaTersalin };
}

interface BarisProyekBiaya {
  id: string | null;
  nama: string;
  /** null = tanpa proyek, atau proyeknya sudah dihapus dari GudanKu */
  selesai: boolean | null;
  /** Biaya sejak awal, selalu ini yang dibandingkan dengan anggaran */
  sejakAwal: number;
  anggaran: AnggaranUpah | null;
}

const pemakaian = (b: BarisProyekBiaya) => (b.anggaran?.status === 'ada' ? pemakaianAnggaran(b.sejakAwal, b.anggaran.nilai) : null);
const lewat = (b: BarisProyekBiaya) => pemakaian(b)?.lewat ?? false;

export function BiayaApp() {
  const { data, galat, muat } = useMuat(baca);
  const { proyek } = useProyek();
  const anggaran = useAnggaranUpah();
  const [mode, setMode] = useState<'awal' | 'periode'>('awal');
  const [pilihan, setPilihan] = useState<string | null>(null);
  const hariIni = hariIniWita();
  const kini = periodeGajian(hariIni);

  const hasil = useMemo(() => data && hitungBiaya({ ...data, hariIni }), [data, hariIni]);
  const sejakAwal = useMemo(() => gabungProyek(hasil?.periode ?? []), [hasil]);

  const baris = useMemo(() => {
    const kenal = new Map(proyek.map((p, urutan) => [p.id, { ...p, urutan }]));
    const urut = (id: string | null) => (id === null ? Infinity : (kenal.get(id)?.urutan ?? proyek.length));
    return [...sejakAwal]
      .map(([id, porsi]): BarisProyekBiaya => {
        const p = id === null ? undefined : kenal.get(id);
        return {
          id,
          nama: id === null ? 'Tanpa proyek' : (p?.nama ?? data?.namaTersalin.get(id) ?? 'Proyek yang sudah dihapus'),
          selesai: p ? p.selesai : null,
          sejakAwal: totalPorsi(porsi),
          anggaran: p && anggaran ? anggaran(p.id) : null,
        };
      })
      .sort((a, b) => Number(lewat(b)) - Number(lewat(a)) || (urut(a.id) === urut(b.id) ? 0 : urut(a.id) - urut(b.id)));
  }, [sejakAwal, proyek, anggaran, data]);

  if (!data || !hasil)
    return (
      <Layar judul="Biaya Proyek">
        <PesanMuat galat={galat} ulang={() => void muat()} berkas="migration_upahku2.sql" />
      </Layar>
    );

  const awal = mode === 'awal';
  const dipakai: PorsiProyek = awal ? sejakAwal : (hasil.periode.find((p) => p.periode.mulai === kini.mulai)?.proyek ?? new Map());
  const semua = jumlahPorsi(dipakai.values());
  const rentang = awal ? `Sejak awal sampai ${tgl(hariIni)}` : `Gajian ${teksPeriode(kini)}`;
  const terpilih = baris.find((b) => b.id !== null && b.id === pilihan);
  const tanpaProyek = dipakai.get(null);
  const namaTukang = new Map(data.tukang.map((t) => [t.id, t.nama]));

  return (
    <Layar judul="Biaya Proyek" buka={Boolean(terpilih)}>
      <div className="alat">
        <PilihanSegmen
          label="Rentang waktu"
          pilihan={[
            { id: 'awal', teks: 'Sejak awal' },
            { id: 'periode', teks: teksPeriodePendek(kini) },
          ]}
          nilai={mode}
          pilih={setMode}
        />
      </div>

      <section className="kartu ttl" aria-label="Total biaya upah">
        <div className="kpt">
          <p>Total biaya upah semua proyek</p>
          <p className="raja n" style={{ marginTop: 8 }}>
            {rupiah(totalPorsi(semua))}
          </p>
        </div>
        <PitaPorsi besar isi={isiPita(semua)} />
        <div className="lgn">
          {JENIS_BIAYA.filter((j) => j === 'harian' || semua[j] !== 0).map((j) => (
            <div key={j}>
              <p>
                <TitikWarna jenis={j} />
                {NAMA[j]}
              </p>
              <b className="n">{angka(semua[j])}</b>
            </div>
          ))}
        </div>
      </section>

      {baris.length === 0 ? (
        <section className="kartu" style={{ display: 'grid', gap: 12, justifyItems: 'start' }}>
          <p>Belum ada biaya. Biaya proyek muncul setelah absen diisi atau borongan ditandai selesai.</p>
          <Link href="/upahku/absen" className="btn utama">
            Isi absen
          </Link>
        </section>
      ) : (
        <>
          <h2 style={{ fontSize: '1.125rem', marginBottom: -6 }}>Anggaran per proyek{awal ? '' : ', sejak awal'}</h2>
          <div className="pry p4">
            {baris
              .filter((b) => b.id !== null)
              .map((b) => (
                <KartuAnggaran key={b.id} b={b} buka={() => setPilihan(b.id)} />
              ))}
          </div>
          <div className="bwh">
            <TabelBiaya baris={baris} dipakai={dipakai} semua={semua} />
            <section className="kartu">
              <h3>Per gajian</h3>
              <PerGajian isi={hasil.periode.map((p) => ({ periode: p.periode, porsi: jumlahPorsi(p.proyek.values()) }))} />
            </section>
          </div>
        </>
      )}

      <div className="kc rd">
        <p>
          Upah penuh sebelum dipotong kasbon. Borongan dihitung pada tanggal selesai.
          {tanpaProyek && totalPorsi(tanpaProyek) !== 0 && ` ${rupiah(totalPorsi(tanpaProyek))} tidak terikat proyek mana pun.`}
        </p>
        {hasil.tanpaTarif.length > 0 && (
          <p>
            Belum terhitung karena tarifnya belum ada: {hasil.tanpaTarif.map((t) => `${t.sesi} sesi ${namaTukang.get(t.tukang_id) ?? 'tukang'}`).join(', ')}.{' '}
            <Link href="/upahku/tukang" className="taut" style={{ minHeight: 44 }}>
              Isi tarif
            </Link>
          </p>
        )}
      </div>

      {terpilih && <RincianProyek b={terpilih} rentang={rentang} porsi={dipakai.get(terpilih.id) ?? porsiKosong()} periode={hasil.periode} tutup={() => setPilihan(null)} />}
    </Layar>
  );
}

const ChipProyek = ({ b }: { b: BarisProyekBiaya }) =>
  lewat(b) ? <Chip nada="masalah">Lewat anggaran</Chip> : b.selesai === null ? <Chip nada="batal">Sudah dihapus</Chip> : b.selesai ? <Chip nada="batal">Selesai</Chip> : <Chip nada="harian">Berjalan</Chip>;

/** Kenapa anggarannya belum ada, dan ke mana membereskannya. */
function tanpaAnggaran(b: BarisProyekBiaya): { alasan: string; tautan?: { href: string; teks: string } } {
  const a = b.anggaran;
  if (b.selesai === null) return { alasan: 'Proyeknya sudah tidak ada di GudanKu.' };
  if (!a || a.status === 'ada') return { alasan: 'Membaca anggaran dari RaB.Ku...' };
  if (a.status === 'belum_terhubung')
    return { alasan: 'Belum ada anggaran, RAB-nya belum terhubung.', tautan: { href: `/rab?aksi=baru&proyek=${encodeURIComponent(b.id ?? '')}`, teks: 'Hubungkan RAB' } };
  return {
    alasan: a.status === 'belum_disetujui' ? 'Belum ada anggaran, RAB-nya belum disetujui.' : 'Belum ada anggaran, upah di RAB-nya belum dirinci.',
    tautan: { href: `/rab/${encodeURIComponent(a.rabId)}`, teks: 'Buka RAB' },
  };
}

function KartuAnggaran({ b, buka }: { b: BarisProyekBiaya; buka: () => void }) {
  const pakai = pemakaian(b);
  const kosong = pakai ? null : tanpaAnggaran(b);
  return (
    <article className="pr">
      <div className="ujung">
        <button type="button" className="nama" style={{ fontSize: '1.125rem' }} onClick={buka}>
          {b.nama}
        </button>
        <span style={{ flex: 'none' }}>
          <ChipProyek b={b} />
        </span>
      </div>
      {pakai && (
        <div>
          <p>
            <b className={`uang psn${pakai.lewat ? ' err' : ''}`}>{pakai.persen}%</b> <span className="rd">dari anggaran upah</span>
          </p>
          <div className="ukr" style={{ margin: '12px 0 10px' }} aria-hidden="true">
            <i className={pakai.lewat ? 'm' : ''} style={{ width: `${Math.min(100, pakai.persen)}%` }} />
          </div>
          <div className="ujung">
            <span className="n rd">{rupiah(b.sejakAwal)}</span>
            <b className={`n${pakai.lewat ? ' err' : ''}`}>{pakai.lewat ? `lewat ${angka(-pakai.sisa)}` : `sisa ${angka(pakai.sisa)}`}</b>
          </div>
        </div>
      )}
      {kosong && (
        <div style={{ display: 'grid', gap: 12 }}>
          <div>
            <b className="uang n">{rupiah(b.sejakAwal)}</b>
            <p className="rd" style={{ marginTop: 5 }}>
              {kosong.alasan}
            </p>
          </div>
          {kosong.tautan && (
            <Link href={kosong.tautan.href} className="btn">
              <Link2 size={18} aria-hidden="true" /> {kosong.tautan.teks}
            </Link>
          )}
        </div>
      )}
    </article>
  );
}

/** Hanya di laptop dan ultrawide. Di HP angkanya sudah ada di kartu dan rinciannya. */
function TabelBiaya({ baris, dipakai, semua }: { baris: BarisProyekBiaya[]; dipakai: PorsiProyek; semua: Porsi }) {
  const sel = (p: Porsi) => (
    <>
      {JENIS_BIAYA.map((j) => (
        <td key={j} className="n">
          {angka(p[j])}
        </td>
      ))}
      <td className="n">{angka(totalPorsi(p))}</td>
    </>
  );
  return (
    <section className="kartu rincitabel">
      <h3 style={{ marginBottom: 6 }}>Ke mana uangnya</h3>
      <div className="tbl">
        <table>
          <thead>
            <tr>
              <th scope="col">Proyek</th>
              {JENIS_BIAYA.map((j) => (
                <th key={j} scope="col">
                  {NAMA[j]}
                </th>
              ))}
              <th scope="col">Jumlah</th>
            </tr>
          </thead>
          <tbody>
            {baris
              .filter((b) => dipakai.has(b.id))
              .map((b) => (
                <tr key={b.id ?? '-'}>
                  <td>{b.nama}</td>
                  {sel(dipakai.get(b.id) ?? porsiKosong())}
                </tr>
              ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Semua</td>
              {sel(semua)}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function PerGajian({ isi }: { isi: { periode: BiayaPeriode['periode']; porsi: Porsi }[] }) {
  const [lengkap, setLengkap] = useState(false);
  const tampil = lengkap ? isi : isi.slice(-GAJIAN_TAMPIL);
  const terbesar = Math.max(1, ...tampil.map((g) => totalPorsi(g.porsi)));
  return (
    <>
      <div className="prd">
        {tampil.map(({ periode, porsi }) => {
          const total = totalPorsi(porsi);
          return (
            <div key={periode.mulai}>
              <div className="ujung">
                <span>{teksPeriodePendek(periode)}</span>
                <b className="n">{angka(total)}</b>
              </div>
              <div style={{ width: `${Math.max(0, (total / terbesar) * 100)}%` }}>
                <PitaPorsi besar isi={isiPita(porsi)} />
              </div>
            </div>
          );
        })}
      </div>
      {isi.length > GAJIAN_TAMPIL && (
        <button type="button" className="btn" style={{ marginTop: 16, width: '100%' }} aria-expanded={lengkap} onClick={() => setLengkap(!lengkap)}>
          {lengkap ? `Tampilkan ${GAJIAN_TAMPIL} terakhir` : `Tampilkan semua, ${isi.length} gajian`}
        </button>
      )}
    </>
  );
}

function RincianProyek({ b, rentang, porsi, periode, tutup }: { b: BarisProyekBiaya; rentang: string; porsi: Porsi; periode: BiayaPeriode[]; tutup: () => void }) {
  const pakai = pemakaian(b);
  const kosong = pakai ? null : tanpaAnggaran(b);
  const mulai = periode.findIndex((p) => p.proyek.has(b.id));
  const belumDirinci = b.anggaran?.status === 'ada' ? b.anggaran.belumDirinci : 0;
  return (
    <PanelRincian
      judul={b.nama}
      tutup={tutup}
      kaki={
        <>
          <div className="ujung tg">
            <span>{pakai?.lewat ? 'Lewat anggaran' : pakai ? 'Sisa anggaran upah' : 'Anggaran upah'}</span>
            <b className={`uang n${pakai?.lewat ? ' err' : ''}`}>{pakai ? rupiah(Math.abs(pakai.sisa)) : 'Belum ada'}</b>
          </div>
          <p className="rd kc">
            {b.anggaran?.status === 'ada' ? `${rupiah(b.sejakAwal)} terpakai sejak awal, dari ${rupiah(b.anggaran.nilai)} di RaB.Ku.` : kosong?.alasan}
            {belumDirinci > 0 && ` ${belumDirinci} pekerjaan belum dirinci di RAB, jadi upahnya belum masuk anggaran ini.`}
          </p>
          {kosong?.tautan && (
            <Link href={kosong.tautan.href} className="btn utama">
              {kosong.tautan.teks}
            </Link>
          )}
        </>
      }
    >
      <div>
        <ChipProyek b={b} />
        <p className="uang n" style={{ fontSize: '2.375rem', margin: '12px 0 6px' }}>
          {rupiah(totalPorsi(porsi))}
        </p>
        <p className="rd">{rentang}</p>
      </div>
      <div>
        <h3>Asal biaya</h3>
        <Hitungan
          baris={JENIS_BIAYA.filter((j) => porsi[j] !== 0).map((j) => ({
            id: j,
            nama: (
              <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <TitikWarna jenis={j} />
                {j === 'harian' ? 'Upah harian' : NAMA[j]}
              </span>
            ),
            nilai: porsi[j],
          }))}
          jumlah={{ nama: 'Jumlah', nilai: totalPorsi(porsi) }}
        />
      </div>
      <div>
        <h3>Per gajian</h3>
        <PerGajian key={b.id} isi={periode.slice(Math.max(0, mulai)).map((p) => ({ periode: p.periode, porsi: p.proyek.get(b.id) ?? porsiKosong() }))} />
      </div>
    </PanelRincian>
  );
}
