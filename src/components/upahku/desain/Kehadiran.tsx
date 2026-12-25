'use client';

import React from 'react';
import { angkaHari, hariSingkat, tglPendek } from '@/lib/upahku/format';

export type KeadaanSesi = 'harian' | 'borongan' | 'absen' | 'kosong' | 'libur';
export interface HariHadir {
  tanggal: string;
  pagi: KeadaanSesi;
  siang: KeadaanSesi;
  /** Nama proyek, untuk keterangan */
  proyek?: { pagi?: string; siang?: string };
}

const KELAS: Record<KeadaanSesi, string> = { harian: 'qH', borongan: 'qB', absen: 'qA', kosong: 'qQ', libur: 'qL' };
const NAMA: Record<KeadaanSesi, string> = { harian: 'harian', borongan: 'borongan', absen: 'absen', kosong: 'belum diisi', libur: 'tidak ada catatan' };

export function jumlahSesi(hari: HariHadir[]): Record<KeadaanSesi, number> {
  const n: Record<KeadaanSesi, number> = { harian: 0, borongan: 0, absen: 0, kosong: 0, libur: 0 };
  for (const h of hari) {
    n[h.pagi] += 1;
    n[h.siang] += 1;
  }
  return n;
}
/** "10 harian, 12 borongan, 1 absen" */
export function teksSesi(hari: HariHadir[]): string {
  const n = jumlahSesi(hari);
  const isi = (['harian', 'borongan', 'absen', 'kosong'] as const).filter((k) => n[k] > 0).map((k) => `${n[k]} ${NAMA[k]}`);
  return isi.length ? isi.join(', ') : 'Belum ada absen';
}

/** 14 hari satu periode, dua sesi per hari: kotak atas pagi, kotak bawah siang. */
export const StripKehadiran = ({ hari }: { hari: HariHadir[] }) => (
  <div className="hadir" role="img" aria-label={`Kehadiran ${hari.length} hari: ${teksSesi(hari)}`}>
    {hari.map((h) => (
      <span key={h.tanggal}>
        <i className={KELAS[h.pagi]} />
        <i className={KELAS[h.siang]} />
      </span>
    ))}
  </div>
);

const teksHari = (h: HariHadir) => {
  const sesi = (s: 'pagi' | 'siang') => `${s}: ${NAMA[h[s]]}${h.proyek?.[s] ? ` (${h.proyek[s]})` : ''}`;
  return `${tglPendek(h.tanggal)}, ${sesi('pagi')}, ${sesi('siang')}`;
};

/** Bentuk kalender 7 kolom untuk panel rincian, lengkap dengan keterangan warnanya. */
export function KalenderKehadiran({ hari }: { hari: HariHadir[] }) {
  const n = jumlahSesi(hari);
  return (
    <section>
      <div className="kalen" role="img" aria-label={hari.map(teksHari).join('. ')}>
        {hari.slice(0, 7).map((h) => (
          <span key={h.tanggal} className="rd kc">
            {hariSingkat(h.tanggal)}
          </span>
        ))}
        {hari.map((h) => (
          <span key={h.tanggal} title={teksHari(h)}>
            {angkaHari(h.tanggal)}
            <i className={KELAS[h.pagi]} />
            <i className={KELAS[h.siang]} />
          </span>
        ))}
      </div>
      <div className="lgd">
        {(['harian', 'borongan', 'absen', 'kosong'] as const)
          .filter((k) => k === 'harian' || n[k] > 0)
          .map((k) => (
            <span key={k}>
              <i className={`ttk ${KELAS[k]}`} />
              {n[k]} {NAMA[k]}
            </span>
          ))}
      </div>
      <p className="rd kc" style={{ marginTop: 8 }}>
        Kotak atas pagi, kotak bawah siang. Satu sesi sama dengan setengah hari.
      </p>
    </section>
  );
}
