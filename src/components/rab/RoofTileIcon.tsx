/** Gambar kecil genteng: tiga baris keping dengan lengkung sesuai bentuknya (rabRoofTiles.ts). */
import React from 'react';
import type { RoofTileProfile } from '@/types/rab';
import { tileHeight, tileLine } from '@/lib/rab/rabRoofTiles';

const [W, H, COLS, ROWS] = [120, 64, 4, 3];

export function RoofTileIcon({ profile, color, className }: { profile: RoofTileProfile; color: string; className?: string }) {
  const w = W / COLS;
  const h = H / ROWS;
  const line = tileLine(color);
  const id = React.useId();
  const amp = profile === 'FLAT' ? 0 : 220;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      <defs>
        {/* Terang di punggung, gelap di lembah. */}
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={w} y1={0} y2={0} spreadMethod="repeat">
          {(profile === 'FLAT' ? [0, 1] : [0, 0.12, 0.25, 0.4, 0.5, 0.75, 1]).map((u) => {
            const k = profile === 'FLAT' ? 0.1 : Math.max(0, tileHeight(profile, u)) / (profile === 'S' ? 0.046 : 0.026);
            return <stop key={u} offset={u} stopColor={k > 0.5 ? '#fff' : '#000'} stopOpacity={k > 0.5 ? (k - 0.5) * 0.6 : (0.5 - k) * 0.6} />;
          })}
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={color} />
      {Array.from({ length: ROWS + 1 }, (_, r) => {
        const y = r * h + 4;
        const shift = profile === 'FLAT' && r % 2 ? w / 2 : 0;
        // Bibir bawah baris: punggung gelombang tampak lebih tinggi.
        const pts = Array.from({ length: COLS * 12 + 1 }, (_, i) => `${((i / 12) * w).toFixed(1)},${(y - tileHeight(profile, (i % 12) / 12) * amp).toFixed(1)}`);
        return (
          <g key={r}>
            {profile === 'FLAT' && Array.from({ length: COLS + 1 }, (_, c) => <line key={c} x1={c * w + shift} x2={c * w + shift} y1={y - h} y2={y} stroke={line} strokeWidth={1.2} />)}
            <polyline points={pts.join(' ')} fill="none" stroke={line} strokeWidth={2} strokeLinejoin="round" />
          </g>
        );
      })}
      <rect width={W} height={H} fill={`url(#${id})`} />
    </svg>
  );
}
