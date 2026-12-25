'use client';

import React from 'react';
import { TriangleAlert } from 'lucide-react';
import { keAngka, titik } from '@/lib/upahku/format';

/** harian = netral dan selesai, borongan, kasbon = kasbon dan pekerjaan berjalan, masalah, batal. Paling banyak satu per kartu. */
export type NadaChip = 'harian' | 'borongan' | 'kasbon' | 'masalah' | 'batal';
const CHIP: Record<NadaChip, string> = { harian: 'chip h', borongan: 'chip u', kasbon: 'chip k', masalah: 'chip m', batal: 'chip' };
export const Chip = ({ nada, children }: { nada: NadaChip; children: React.ReactNode }) => <span className={CHIP[nada]}>{children}</span>;

/** Angka tanpa "Rp.", untuk kartu dan tabel. null = belum ada nilainya. */
export const angka = (n: number | null) => (n === null ? '-' : `${n < 0 ? '-' : ''}${titik(n)}`);

export const Tombol = ({ utama = false, className = '', ...lain }: React.ButtonHTMLAttributes<HTMLButtonElement> & { utama?: boolean }) => (
  <button type="button" className={`btn${utama ? ' utama' : ''} ${className}`} {...lain} />
);

/** Label di atas isian, pesan salah tepat di bawahnya. */
export function Isian({ label, salah, bantu, children }: { label: string; salah?: string | null; bantu?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <label className="lbl">
        {label}
        {children}
      </label>
      {bantu && <p className="kc rd">{bantu}</p>}
      {salah && (
        <p className="err" role="alert">
          {salah}
        </p>
      )}
    </div>
  );
}

/** Isian nominal dengan titik ribuan. 0 tampil kosong kecuali `nolTampil`. */
export function IsianNominal({ nilai, ubah, nolTampil = false, besar = false, ...lain }: { nilai: number; ubah: (n: number) => void; nolTampil?: boolean; besar?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return <input className={`isian n${besar ? ' nil' : ''}`} inputMode="numeric" autoComplete="off" value={nilai || nolTampil ? titik(nilai) : ''} onChange={(e) => ubah(keAngka(e.target.value))} {...lain} />;
}

/** Asal sebuah jumlah, baris demi baris. Baris `jumlah` harus sama dengan penjumlahan di atasnya. */
export interface BarisHitungan {
  id: string;
  nama: React.ReactNode;
  cara?: React.ReactNode;
  nilai: number | null;
}
export function Hitungan({ baris, jumlah }: { baris: BarisHitungan[]; jumlah?: { nama: string; nilai: number | null } }) {
  return (
    <div>
      {baris.map((b) => (
        <div key={b.id} className="hit">
          <div>
            {b.nama}
            {b.cara && <div className="kc rd">{b.cara}</div>}
          </div>
          <span className="n">{angka(b.nilai)}</span>
        </div>
      ))}
      {jumlah && (
        <div className="hit jm">
          <span>{jumlah.nama}</span>
          <span className="n">{angka(jumlah.nilai)}</span>
        </div>
      )}
    </div>
  );
}

/** Masalah yang menahan pembayaran. Selalu didampingi tombol untuk membereskannya. */
export const Peringatan = ({ children }: { children: React.ReactNode }) => (
  <p className="ingat">
    <TriangleAlert size={18} aria-hidden="true" /> <span>{children}</span>
  </p>
);

/** Dua sampai tiga tampilan dari data yang sama. */
export function PilihanSegmen<T extends string>({ label, pilihan, nilai, pilih, className = '' }: { label: string; pilihan: { id: T; teks: string }[]; nilai: T; pilih: (id: T) => void; className?: string }) {
  const geser = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const arah = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!arah) return;
    e.preventDefault();
    const ke = (pilihan.findIndex((p) => p.id === nilai) + arah + pilihan.length) % pilihan.length;
    pilih(pilihan[ke].id);
    (e.currentTarget.children[ke] as HTMLElement).focus();
  };
  return (
    <div className={`pilah ${className}`} role="tablist" aria-label={label} onKeyDown={geser}>
      {pilihan.map((p) => (
        <button key={p.id} type="button" role="tab" aria-selected={p.id === nilai} tabIndex={p.id === nilai ? 0 : -1} onClick={() => pilih(p.id)}>
          {p.teks}
        </button>
      ))}
    </div>
  );
}

/** Kejadian terbaru di atas. */
export const Riwayat = ({ isi }: { isi: { id: string; apa: React.ReactNode; kapan: React.ReactNode }[] }) => (
  <ul className="rw">
    {isi.map((r) => (
      <li key={r.id}>
        {r.apa}
        <p className="kc rd">{r.kapan}</p>
      </li>
    ))}
  </ul>
);

const inisial = (nama: string) => {
  const kata = nama.trim().split(/\s+/);
  return (kata.length > 1 ? kata[0][0] + kata[1][0] : kata[0].slice(0, 2)).toUpperCase();
};
export const Inisial = ({ nama }: { nama: string }) => (
  <span className="ft" aria-hidden="true">
    {inisial(nama)}
  </span>
);
export const Tim = ({ nama }: { nama: string[] }) => (
  <div className="tim" role="img" aria-label={`Tim: ${nama.join(', ')}`}>
    {nama.map((n, i) => (
      <Inisial key={`${n}${i}`} nama={n} />
    ))}
  </div>
);

export type JenisPorsi = 'harian' | 'lembur' | 'borongan' | 'kasbon' | 'bonus' | 'masalah';
const PORSI: Record<JenisPorsi, string> = { harian: 'cH', lembur: 'cL', borongan: 'cB', kasbon: 'cK', bonus: 'cX', masalah: 'cM' };
export const TitikWarna = ({ jenis }: { jenis: JenisPorsi }) => <i className={`ttk ${PORSI[jenis]}`} aria-hidden="true" />;
/** Membagi satu jumlah menurut jenisnya. Nominalnya wajib ditulis di dekatnya, karena potongan kecil tidak terbaca. */
export const PitaPorsi = ({ isi, besar = false }: { isi: { jenis: JenisPorsi; nilai: number }[]; besar?: boolean }) => (
  <div className={besar ? 'pj' : 'pita'} aria-hidden="true">
    {isi
      .filter((x) => x.nilai > 0)
      .map((x) => (
        <i key={x.jenis} className={PORSI[x.jenis]} style={{ flex: `${x.nilai} 0 0` }} />
      ))}
  </div>
);
