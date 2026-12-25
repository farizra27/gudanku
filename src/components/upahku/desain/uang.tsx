'use client';

import React from 'react';
import { titik } from '@/lib/upahku/format';
import { lembaran, type Lembaran, type Pecahan } from '@/lib/upahku/uang';

const kelas = (p: Pecahan) => `p${p / 1000}`;

/** Lembar besar dengan nominal tertulis. Dengan `onTambah` menjadi tombol, untuk memberi kasbon. */
export function UangKertas({ pecahan, satu = false, onTambah }: { pecahan: Pecahan; satu?: boolean; onTambah?: (p: Pecahan) => void }) {
  const cls = `uk ${kelas(pecahan)}${satu ? ' satu' : ''}`;
  return onTambah ? (
    <button type="button" className={cls} aria-label={`Tambah ${titik(pecahan)}`} onClick={() => onTambah(pecahan)}>
      {titik(pecahan)}
    </button>
  ) : (
    <span className={cls}>{titik(pecahan)}</span>
  );
}

const teksLembar = (l: Lembaran) => [...l.lembar.map((x) => `${x.jumlah} lembar ${titik(x.pecahan)}`), ...(l.logam ? [`${titik(l.logam)} uang logam`] : [])].join(', ');

/** Isi satu amplop dalam lembar kecil. `rinci` menulis pecahannya juga, untuk panel dan dialog. */
export function LembarAmplop({ nominal, rinci = false }: { nominal: number; rinci?: boolean }) {
  const l = lembaran(nominal);
  if (l.lembar.length === 0 && l.logam === 0) return null;
  return (
    <div className="lbrs" role="img" aria-label={`Isi amplop: ${teksLembar(l)}`}>
      {l.lembar.map((x) => (
        <span key={x.pecahan} className={`lbr ${kelas(x.pecahan)}`}>
          {rinci ? `${x.jumlah} x ${x.pecahan / 1000} rb` : x.jumlah}
        </span>
      ))}
      {l.logam > 0 && <span className="kc rd n">+ {titik(l.logam)}</span>}
    </div>
  );
}
