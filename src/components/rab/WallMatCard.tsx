'use client';
/** Bahan Dinding di Struktur > Ukuran Struktur > Dinding. Pilihannya sama dengan Kebutuhan Material di Saran RAB. */
import React from 'react';
import { Check } from 'lucide-react';
import { WALL_MAT, WALL_MATS, wallMatOfSite, type WallMat } from '@/lib/rab/rabWallMat';
import type { RabSiteModel } from '@/types/rab';

const LOOK: Record<WallMat, { fill: string; line: string; w: number; h: number }> = {
  HEBEL: { fill: '#e7e9ec', line: '#9aa3af', w: 30, h: 10 },
  BATA_MERAH: { fill: '#c8603f', line: '#f1dccf', w: 13, h: 4.6 },
  BATAKO: { fill: '#b4b8bd', line: '#7c838c', w: 20, h: 10 },
};
/** Susunan bahan dilihat dari depan, dengan perbandingan ukuran sebenarnya. */
export function WallMatArt({ mat, className }: { mat: WallMat; className?: string }) {
  const { fill, line, w, h } = LOOK[mat];
  const uid = React.useId();
  const rows = Math.ceil(44 / h);
  return (
    <svg viewBox="0 0 72 44" className={className} aria-hidden>
      <clipPath id={uid}><rect width="72" height="44" rx="4" /></clipPath>
      <g clipPath={`url(#${uid})`}>
        <rect width="72" height="44" fill={line} />
        {Array.from({ length: rows }, (_, r) => Array.from({ length: Math.ceil(72 / w) + 1 }, (_, c) => <rect key={`${r}-${c}`} x={c * w - (r % 2 ? w / 2 : 0) + 0.45} y={r * h + 0.45} width={w - 0.9} height={h - 0.9} fill={fill} rx="0.4" />))}
      </g>
    </svg>
  );
}

/** Pasangan ½ bata & 1 bata dilihat dari atas. */
export function HalfBrickArt({ className }: { className?: string }) {
  const brick = { fill: '#c8603f', stroke: '#f1dccf', strokeWidth: 1 };
  const dim = { stroke: 'currentColor', strokeWidth: 1, fill: 'none' };
  return (
    <svg viewBox="0 0 260 96" className={className} role="img" aria-label="Pasangan setengah bata tebalnya sekitar 11 cm, pasangan satu bata sekitar 22 cm, dilihat dari atas">
      <g>
        {[0, 1, 2].map((i) => <rect key={i} x={6 + i * 32} y={30} width={32} height={16} {...brick} />)}
        <path d="M108 30v16M105 30h6M105 46h6" {...dim} />
        <text x="114" y="42" fontSize="9" fill="currentColor">11 cm</text>
        <text x="6" y="66" fontSize="10" fontWeight="700" fill="currentColor">½ bata</text>
        <text x="6" y="79" fontSize="8.5" fill="currentColor">satu lapis memanjang</text>
      </g>
      <g transform="translate(144 0)">
        {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={4 + i * 16} y={16} width={16} height={32} {...brick} />)}
        <path d="M89 16v32M86 16h6M86 48h6" {...dim} />
        <text x="93" y="35" fontSize="9" fill="currentColor">22</text>
        <text x="4" y="66" fontSize="10" fontWeight="700" fill="currentColor">1 bata</text>
        <text x="4" y="79" fontSize="8.5" fill="currentColor">dua kali lebih tebal</text>
      </g>
    </svg>
  );
}

export function WallMatCard({ site, readOnly, onPick }: { site: RabSiteModel; readOnly: boolean; onPick: (m: WallMat) => void }) {
  const cur = wallMatOfSite(site);
  const M = WALL_MAT[cur];
  return (
    <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-3 shadow-sm" data-testid="wall-mat-card">
      <div className="text-sm font-semibold text-slate-900" id="wall-mat-cap">Bahan Dinding</div>
      <div role="radiogroup" aria-labelledby="wall-mat-cap" className="grid grid-cols-3 gap-2">
        {WALL_MATS.map((k) => {
          const on = k === cur;
          return (
            <button key={k} type="button" role="radio" aria-checked={on} disabled={readOnly} onClick={() => !on && onPick(k)} data-testid={`wall-mat-${k}`}
              className={`relative flex min-w-0 flex-col gap-1.5 rounded-control border-[1.5px] p-1.5 text-left disabled:opacity-70 ${on ? 'border-primary bg-primary/10' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
              <WallMatArt mat={k} className="w-full rounded" />
              <span className="text-xs font-semibold leading-tight text-slate-900">{WALL_MAT[k].label}</span>
              <span className="text-[0.6875rem] leading-tight text-slate-600">{WALL_MAT[k].size}</span>
              {on && <span className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-[#141414] text-[#fff]"><Check className="h-3 w-3" /></span>}
            </button>
          );
        })}
      </div>
      <p className="text-xs leading-relaxed text-slate-600" data-testid="wall-mat-about">
        {M.about} Kebutuhannya {String(M.perM2).replace('.', ',')} buah tiap m² dinding.
      </p>
      {cur === 'BATA_MERAH' && <HalfBrickArt className="w-full max-w-[20rem] text-slate-700" />}
      <p className="text-xs leading-relaxed text-slate-500">Berlaku untuk seluruh proyek. Jumlah bahan di Saran RAB dan lebar balok gantung ikut berubah.</p>
    </div>
  );
}
