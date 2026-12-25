'use client';

import React, { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { bacaBorongan, bacaSesiBorongan, bacaTarif, bacaTukang, bayarBorongan, type BarisAbsen, type BarisTarif, type StatusBorongan, type Tukang } from '@/lib/upahku/data';
import { TEKS_STATUS, awalBulan, banding, dariBaris, geserBulan, jadwal, ringkas, teksTanggal, type Banding, type Borongan } from '@/lib/upahku/borongan';
import { namaBulan, rupiah, titik } from '@/lib/upahku/format';
import { hariIniWita } from '@/lib/upahku/hitung';
import { FormBorongan } from './BoronganForm';
import { RincianBorongan } from './BoronganRincian';
import { Chip, Dialog, Layar, Tim, Tombol, useKabar, type NadaChip } from './desain';
import { PesanMuat } from './Pesan';
import { segarkanLencana } from './useLencana';
import { useMuat } from './useMuat';
import { useProyek } from './useProyek';

export interface DataBorongan {
  borongan: Borongan[];
  tukang: Tukang[];
  tarif: BarisTarif[];
  /** Hanya sesi borongan yang menunggu dibayar */
  sesi: BarisAbsen[];
}

const NADA: Record<StatusBorongan, NadaChip> = { selesai: 'borongan', berjalan: 'kasbon', dibayar: 'harian', batal: 'batal' };
const BATANG: Record<StatusBorongan, string> = { selesai: 'w-selesai', berjalan: 'w-jalan', dibayar: 'w-dibayar', batal: 'w-batal' };
export const ChipStatus = ({ status }: { status: StatusBorongan }) => <Chip nada={NADA[status]}>{TEKS_STATUS[status]}</Chip>;

/** Nilai borongan dan upah harian untuk sesi yang sama, sebagai dua batang. */
export const BatangBanding = ({ nilai, h }: { nilai: number; h: Banding }) => (
  <>
    <div>
      <div>
        <span>Nilai borongan</span>
        <b className="n">{titik(nilai)}</b>
      </div>
      <div className="bt cB" style={{ width: `${h.lebarNilai}%` }} />
    </div>
    {h.harian !== null && (
      <div>
        <div>
          <span>Kalau dibayar harian</span>
          <b className="n">{titik(h.harian)}</b>
        </div>
        <div className="bt cH" style={{ width: `${h.lebarHarian}%` }} />
      </div>
    )}
  </>
);

type Panel = { jenis: 'rincian' | 'ubah'; id: string } | { jenis: 'baru' } | null;

export function BoronganApp() {
  const param = useSearchParams();
  const { namaProyek } = useProyek();
  const { data, galat, muat } = useMuat<DataBorongan>(async () => {
    const [baris, tukang, tarif] = await Promise.all([bacaBorongan(), bacaTukang(), bacaTarif()]);
    const borongan = baris.map(dariBaris);
    return { borongan, tukang, tarif, sesi: await bacaSesiBorongan(borongan.filter((b) => b.status === 'selesai').map((b) => b.id)) };
  });
  const [panel, setPanel] = useState<Panel>(() => {
    const id = param.get('id');
    return id ? { jenis: 'rincian', id } : null;
  });
  const [bayar, setBayar] = useState<Borongan | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [galatBayar, setGalatBayar] = useState<string | null>(null);
  const hariIni = hariIniWita();
  const [bulan, setBulan] = useState(() => awalBulan(hariIni));
  const { kabar, beri } = useKabar();
  if (!data) return <PesanMuat galat={galat} ulang={() => void muat()} berkas="migration_upahku2.sql dan migration_upahku3_borongan.sql" />;

  const nama = (id: string) => data.tukang.find((t) => t.id === id)?.nama ?? 'Tukang';
  const proyek = (b: Borongan) => b.proyek_nama ?? namaProyek(b.proyek_id);
  const siap = data.borongan.filter((b) => b.status === 'selesai').sort((a, b) => (a.tgl_selesai ?? '').localeCompare(b.tgl_selesai ?? ''));
  const terpilih = panel && panel.jenis !== 'baru' ? data.borongan.find((b) => b.id === panel.id) ?? null : null;
  const buka = panel?.jenis === 'baru' || terpilih !== null;
  const tutup = () => setPanel(null);

  const segarkan = async (teks?: string) => {
    await muat();
    segarkanLencana();
    if (teks) beri(teks);
  };
  const tanyaBayar = (b: Borongan) => {
    setGalatBayar(null);
    setBayar(b);
  };
  const lunasi = async (b: Borongan) => {
    setSibuk(true);
    setGalatBayar(null);
    try {
      const { baru } = await bayarBorongan(b.id, b.nilai);
      setBayar(null);
      setPanel(null);
      await segarkan(baru ? `Dibayar ${rupiah(b.nilai)} ke ${nama(b.kepala_id)}` : `${b.nama} sudah dibayar lebih dulu`);
    } catch (e) {
      setGalatBayar((e as Error).message);
      void muat(); // nilainya mungkin baru diubah owner lain
    } finally {
      setSibuk(false);
    }
  };
  const yangDibayar = bayar && (data.borongan.find((b) => b.id === bayar.id) ?? bayar);

  return (
    <>
      <Layar judul="Borongan" buka={buka}>
        <div className="alat">
          <p className="rd" style={{ fontSize: '0.9375rem' }}>
            {ringkas(data.borongan)}
          </p>
          <Tombol utama onClick={() => setPanel({ jenis: 'baru' })}>
            <Plus size={18} aria-hidden="true" /> Buat borongan
          </Tombol>
        </div>
        {siap.map((b) => (
          <KartuTagihan key={b.id} b={b} proyek={proyek(b)} nama={nama} h={banding(b, data.sesi, data.tarif, nama)} bayar={() => tanyaBayar(b)} lihat={() => setPanel({ jenis: 'rincian', id: b.id })} />
        ))}
        {siap.length === 0 && (
          <p className="kartu rd">{data.borongan.length ? 'Tidak ada borongan yang menunggu dibayar.' : 'Belum ada borongan. Selama borongan, tim dibayar sekali sesuai nilainya, bukan harian.'}</p>
        )}
        <JadwalBorongan daftar={data.borongan} bulan={bulan} setBulan={setBulan} hariIni={hariIni} proyek={proyek} pilih={(id) => setPanel({ jenis: 'rincian', id })} />
      </Layar>

      {terpilih && panel?.jenis === 'rincian' && (
        <RincianBorongan
          key={terpilih.id}
          b={terpilih}
          data={data}
          nama={nama}
          proyek={proyek(terpilih)}
          tutup={tutup}
          ubah={() => setPanel({ jenis: 'ubah', id: terpilih.id })}
          bayar={() => tanyaBayar(terpilih)}
          segarkan={segarkan}
        />
      )}
      {buka && panel?.jenis !== 'rincian' && (
        <FormBorongan
          key={terpilih?.id ?? 'baru'}
          lama={terpilih}
          data={data}
          nama={nama}
          tutup={() => setPanel(terpilih ? { jenis: 'rincian', id: terpilih.id } : null)}
          segarkan={segarkan}
          tersimpan={(id) => setPanel(terpilih ? { jenis: 'rincian', id } : null)}
        />
      )}
      {yangDibayar && (
        <Dialog judul={`${yangDibayar.nama} sudah dibayar?`} ya="Ya, sudah" sibuk={sibuk} galat={galatBayar} onYa={() => void lunasi(yangDibayar)} tutup={() => setBayar(null)}>
          <p className="uang n" style={{ fontSize: '2.375rem' }}>
            {rupiah(yangDibayar.nilai)}
          </p>
          <p className="rd">Dibayar penuh sekali ke {nama(yangDibayar.kepala_id)}. Setelah ini nilainya terkunci.</p>
        </Dialog>
      )}
      {kabar}
    </>
  );
}

function KartuTagihan({ b, proyek, nama, h, bayar, lihat }: { b: Borongan; proyek: string; nama: (id: string) => string; h: Banding; bayar: () => void; lihat: () => void }) {
  const tim = b.anggota.map(nama);
  return (
    <section className="tagih" aria-label={`Menunggu dibayar: ${b.nama}`}>
      <div className="kiri">
        <div>
          <Chip nada="borongan">Selesai, belum dibayar</Chip>
          <h2>{b.nama}</h2>
          <p className="rd">
            {proyek}, {teksTanggal(b)}
          </p>
        </div>
        <p className="raja n">{rupiah(b.nilai)}</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Tombol utama onClick={bayar}>
            Bayar ke {tim[0]}
          </Tombol>
          <Tombol onClick={lihat}>Lihat rincian</Tombol>
        </div>
      </div>
      <div>
        <div className="bdg">
          <BatangBanding nilai={b.nilai} h={h} />
        </div>
        <p className="putus">{h.kalimat}</p>
        <div className="ujung tg">
          <Tim nama={tim.slice(0, 5)} />
          <span className="rd" style={{ flex: 1 }}>
            {tim.join(', ')}
          </span>
        </div>
      </div>
    </section>
  );
}

/** Semua borongan yang menyentuh satu bulan, dengan garis hari ini. */
function JadwalBorongan({ daftar, bulan, setBulan, hariIni, proyek, pilih }: { daftar: Borongan[]; bulan: string; setBulan: (awal: string) => void; hariIni: string; proyek: (b: Borongan) => string; pilih: (id: string) => void }) {
  const j = jadwal(daftar, bulan, hariIni);
  const kini = j.kini;
  const rel = { '--hari': j.hari } as React.CSSProperties;
  // "Hari ini" selebar kira-kira 6 hari di HP; angka tanggal yang tertimpa tidak ditulis
  const angka = [1, 8, 15, 22].map((t) => ({ t, x: ((t - 1) / j.hari) * 100 })).filter(({ x }) => kini === null || x < kini - 8 || x > kini + 20);
  return (
    <section style={{ display: 'grid', gap: 12 }}>
      <div className="ujung tg">
        <h3 style={{ fontSize: '1.125rem' }}>Jadwal {namaBulan(bulan)}</h3>
        <div style={{ display: 'flex' }}>
          <button type="button" className="ik" aria-label="Bulan sebelumnya" onClick={() => setBulan(geserBulan(bulan, -1))}>
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <button type="button" className="ik" aria-label="Bulan berikutnya" onClick={() => setBulan(geserBulan(bulan, 1))}>
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        </div>
      </div>
      {j.batang.length === 0 ? (
        <p className="kartu rd">Tidak ada borongan di bulan ini.</p>
      ) : (
        <div className="kartu jdw">
          <div className="brj kpl" aria-hidden="true">
            <span />
            <div className="rel">
              {angka.map(({ t, x }) => (
                <span key={t} style={{ left: `${x}%` }}>
                  {t}
                </span>
              ))}
              {kini !== null && (
                <span className="hi" style={kini > 82 ? { right: 0 } : { left: `${kini}%` }}>
                  Hari ini
                </span>
              )}
            </div>
          </div>
          {j.batang.map(({ borongan: b, kiri, lebar, teks }) => (
            <article key={b.id} className="brj">
              <div>
                <button type="button" className="nama" style={{ borderRadius: 0 }} onClick={() => pilih(b.id)}>
                  {b.nama}
                </button>
                <p className="rd kc">
                  {proyek(b)}, {teksTanggal(b)}
                </p>
              </div>
              <div className="rel" role="img" aria-label={teks} style={rel}>
                <i className={BATANG[b.status]} style={{ left: `${kiri}%`, width: `${lebar}%` }} />
                {kini !== null && <i className="now" style={{ left: `${kini}%` }} />}
              </div>
              <b className="n sts">{titik(b.nilai)}</b>
              <span className="sts">
                <ChipStatus status={b.status} />
              </span>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
