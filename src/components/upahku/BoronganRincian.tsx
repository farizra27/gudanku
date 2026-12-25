'use client';

import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { bacaPencatat, bacaRiwayatBorongan, bacaSesiTim, batalBorongan, bukaBorongan, selesaiBorongan, ubahJenisSesi, type BarisAbsen } from '@/lib/upahku/data';
import { banding, sesiPerTukang, teksHari, teksKejadian, teksTanggal, type Borongan } from '@/lib/upahku/borongan';
import { rupiah, tglPendek } from '@/lib/upahku/format';
import { hariIniWita } from '@/lib/upahku/hitung';
import { BatangBanding, ChipStatus, type DataBorongan } from './BoronganApp';
import { Inisial, Isian, PanelRincian, Riwayat, TitikWarna, Tombol } from './desain';
import { useMuat } from './useMuat';

export function RincianBorongan({ b, data, nama, proyek, tutup, ubah, bayar, segarkan }: { b: Borongan; data: DataBorongan; nama: (id: string) => string; proyek: string; tutup: () => void; ubah: () => void; bayar: () => void; segarkan: (teks?: string) => Promise<void> }) {
  const hariIni = hariIniWita();
  const { data: rinci, galat: galatMuat, muat } = useMuat(async () => {
    const [sesi, riwayat, pencatat] = await Promise.all([bacaSesiTim(b), bacaRiwayatBorongan(b.id), bacaPencatat()]);
    return { sesi, riwayat, pencatat };
  });
  const [tanggal, setTanggal] = useState(hariIni);
  /** null = tidak sedang membatalkan */
  const [alasan, setAlasan] = useState<string | null>(null);
  const [terbuka, setTerbuka] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  const bisaDiubah = b.status === 'berjalan' || b.status === 'selesai';
  /** Hasilnya terlihat di panel ini, jadi kabar hanya untuk yang tidak terlihat: di HP kabar menutupi tombol di kaki panel. */
  const jalankan = async (kerja: () => Promise<string | null>) => {
    setSibuk(true);
    setGalat(null);
    try {
      const teks = await kerja();
      await segarkan(teks ?? undefined);
      await muat();
      return true;
    } catch (e) {
      setGalat((e as Error).message);
      return false;
    } finally {
      setSibuk(false);
    }
  };
  const selesai = () => jalankan(() => selesaiBorongan(b.id, tanggal));
  const belumSelesai = () => jalankan(() => bukaBorongan(b.id));
  const ubahSesi = (s: BarisAbsen) => jalankan(() => ubahJenisSesi(b.id, s, s.jenis === 'borongan' ? 'harian' : 'borongan'));
  const batalkan = async () => {
    const berhasil = await jalankan(async () => {
      const n = await batalBorongan(b.id, alasan ?? '');
      return n > 0 ? `${b.nama} dibatalkan, penyesuaian untuk ${n} orang masuk periode berikutnya` : `${b.nama} dibatalkan`;
    });
    if (berhasil) setAlasan(null);
  };

  const pesanGalat = galat && (
    <p className="err" role="alert">
      {galat}
    </p>
  );

  if (alasan !== null) {
    return (
      <PanelRincian
        judul={`Batalkan ${b.nama}`}
        tutup={() => setAlasan(null)}
        kaki={
          <>
            {pesanGalat}
            <Tombol utama disabled={sibuk || !alasan.trim()} onClick={() => void batalkan()}>
              {sibuk ? 'Membatalkan...' : 'Batalkan borongan'}
            </Tombol>
            <Tombol disabled={sibuk} onClick={() => setAlasan(null)}>
              Kembali
            </Tombol>
          </>
        }
      >
        <p>Sesi borongannya kembali dihitung harian. Untuk periode yang upahnya sudah dibayar, selisihnya masuk sebagai penyesuaian di periode berikutnya.</p>
        <p className="tb">Borongan yang batal tidak bisa dibuka lagi.</p>
        <Isian label="Alasan">
          <input className="isian" value={alasan} maxLength={200} onChange={(e) => setAlasan(e.target.value)} />
        </Isian>
      </PanelRincian>
    );
  }

  const h = rinci && banding(b, rinci.sesi, data.tarif, nama);
  return (
    <PanelRincian
      judul={b.nama}
      tutup={tutup}
      kaki={
        bisaDiubah ? (
          <>
            {pesanGalat}
            {b.status === 'berjalan' ? (
              <>
                <Isian label="Selesai tanggal">
                  <input type="date" className="isian" value={tanggal} min={b.tgl_mulai} max={hariIni} onChange={(e) => setTanggal(e.target.value)} />
                </Isian>
                <Tombol utama disabled={sibuk || !tanggal || tanggal < b.tgl_mulai || tanggal > hariIni} onClick={() => void selesai()}>
                  Tandai selesai
                </Tombol>
                <Tombol disabled={sibuk} onClick={ubah}>
                  Ubah
                </Tombol>
              </>
            ) : (
              <>
                <Tombol utama disabled={sibuk} onClick={bayar}>
                  Bayar ke {nama(b.kepala_id)}
                </Tombol>
                <div className="dg">
                  <Tombol disabled={sibuk} onClick={ubah}>
                    Ubah
                  </Tombol>
                  <Tombol disabled={sibuk} onClick={() => void belumSelesai()}>
                    Belum selesai
                  </Tombol>
                </div>
              </>
            )}
          </>
        ) : undefined
      }
    >
      <div>
        <ChipStatus status={b.status} />
        <p className="uang n" style={{ fontSize: '2.375rem', margin: '12px 0 6px' }}>
          {rupiah(b.nilai)}
        </p>
        <p className="rd">
          {proyek}, {teksTanggal(b)}
        </p>
      </div>
      {!rinci || !h ? (
        galatMuat ? (
          <div>
            <p className="err" role="alert" style={{ marginBottom: 10 }}>
              {galatMuat.message}
            </p>
            <Tombol onClick={() => void muat()}>Coba lagi</Tombol>
          </div>
        ) : (
          <p className="rd">Memuat rincian...</p>
        )
      ) : (
        <>
          {b.status !== 'batal' && (
            <div className="bdg">
              <BatangBanding nilai={b.nilai} h={h} />
              <p>{h.kalimat}</p>
            </div>
          )}
          <div>
            <h3>Tim</h3>
            {b.anggota.map((id, i) => {
              const milik = rinci.sesi.filter((s) => s.tukang_id === id && (!s.borongan_id || s.borongan_id === b.id));
              const jumlah = `${sesiPerTukang(b, rinci.sesi, id)} sesi`;
              const bisaBuka = bisaDiubah && milik.length > 0;
              return (
                <div key={id}>
                  <div className="or">
                    <Inisial nama={nama(id)} />
                    <div>
                      <b>{nama(id)}</b>
                      <p className="rd kc">{i ? 'Anggota' : 'Kepala tim'}</p>
                    </div>
                    {bisaBuka ? (
                      <button type="button" className="taut" style={{ minHeight: 44 }} aria-expanded={terbuka === id} aria-label={`${jumlah} ${nama(id)}, ubah tanda per sesi`} onClick={() => setTerbuka(terbuka === id ? null : id)}>
                        <span className="n">{jumlah}</span>
                        <ChevronDown size={18} aria-hidden="true" style={{ transform: terbuka === id ? 'rotate(180deg)' : undefined }} />
                      </button>
                    ) : (
                      <span className="n">{jumlah}</span>
                    )}
                  </div>
                  {bisaBuka && terbuka === id && <SesiOrang sesi={milik} sibuk={sibuk} ubah={(s) => void ubahSesi(s)} />}
                </div>
              );
            })}
          </div>
          <div>
            <h3 style={{ marginBottom: 12 }}>Riwayat</h3>
            <Riwayat
              isi={rinci.riwayat.map((k) => ({
                id: String(k.id),
                apa: <p>{teksKejadian(k, nama(b.kepala_id))}</p>,
                kapan: `${teksHari(hariIniWita(new Date(k.pada)), hariIni)}${k.oleh && rinci.pencatat.has(k.oleh) ? `, ${rinci.pencatat.get(k.oleh)}` : ''}`,
              }))}
            />
          </div>
          {bisaDiubah && (
            <button type="button" className="taut" style={{ minHeight: 44, justifySelf: 'start' }} disabled={sibuk} onClick={() => { setGalat(null); setAlasan(''); }}>
              Batalkan borongan ini
            </button>
          )}
        </>
      )}
    </PanelRincian>
  );
}

const BARIS_SESI: React.CSSProperties = { display: 'grid', gridTemplateColumns: '72px minmax(0,1fr) minmax(0,1fr)', gap: 8, alignItems: 'center', padding: '4px 0' };

/** Tanda tiap sesi hadir: borongan atau harian. Sekali ketuk mengubahnya. */
function SesiOrang({ sesi, sibuk, ubah }: { sesi: BarisAbsen[]; sibuk: boolean; ubah: (s: BarisAbsen) => void }) {
  const hari = [...new Set(sesi.map((s) => s.tanggal))];
  return (
    <div style={{ background: 'var(--kotak)', borderRadius: 'var(--sudut-kotak)', padding: '10px 14px', marginBottom: 8 }}>
      <p className="rd kc" style={{ marginBottom: 6 }}>
        Ketuk sesi untuk menggantinya antara borongan dan harian. Sesi harian ikut dihitung di Bayar Upah.
      </p>
      <div className="rd kc" style={BARIS_SESI} aria-hidden="true">
        <span />
        <span>Pagi</span>
        <span>Siang</span>
      </div>
      {hari.map((t) => (
        <div key={t} style={BARIS_SESI}>
          <span className="kc">{tglPendek(t)}</span>
          {(['pagi', 'siang'] as const).map((p) => {
            const s = sesi.find((x) => x.tanggal === t && x.sesi === p);
            if (!s) return <span key={p} />;
            const jenis = s.jenis === 'borongan' ? 'borongan' : 'harian';
            return (
              <Tombol key={p} className="kc" disabled={sibuk} style={{ padding: '0 8px', gap: 6 }} aria-label={`${tglPendek(t)} ${p}, sekarang ${jenis}`} onClick={() => ubah(s)}>
                <TitikWarna jenis={jenis} /> {jenis === 'borongan' ? 'Borongan' : 'Harian'}
              </Tombol>
            );
          })}
        </div>
      ))}
    </div>
  );
}
