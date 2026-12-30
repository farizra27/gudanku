/** Menggambar garis, busur, dan teks denah sebagai SVG. Terpisah dari editor supaya pratinjau tidak ikut memuat seluruh Editor DWG. */
import React from 'react';
import type { Prim } from '@/lib/rab/rabPlan';

export const PLAN_STROKE: Record<Prim['layer'], string> = {
  TANAH: '#15803d', // 26 Des: batas bidang tanah
  LISPLANG: '#9a3412',
  TOPIAN: '#7c3aed', // Revisi 17 Des: topian / kanopi beton
  JALAN: '#57534e', // Revisi 17 Des: jalan
  AS: '#ef4444',
  DINDING: '#0f172a',
  PINTU: '#16a34a',
  JENDELA: '#ca8a04', // Revisi 15 Des: kuning emas (biru = pipa air bersih, coklat = air kotor)
  TEKS: '#334155',
  KOLOM: '#c026d3',
  PONDASI: '#64748b',
  DIMENSI: '#0284c7',
  CATATAN: '#64748b',
  TANGGA: '#b45309',
  SLOOF: '#0d9488',
  BALOK: '#7c3aed',
  RING: '#ea580c',
  AREA: '#16a34a',
  VEGETASI: '#15803d',
  KENDARAAN: '#475569',
  PAGAR: '#92400e',
  GANTUNG: '#be185d',
  PIPA: '#0284c7',
  SANITASI: '#a21caf',
  PEIL: '#b45309',
  FURNITUR: '#57534e',
  PLINT: '#c2410c',
  ATAP: '#7c3aed',
  PLAFON: '#7c3aed',
  LISTRIK: '#d97706',
  KABEL: '#c99500', // Update 22 Des: lampu & kelistrikan
};

export function planArcPath(p: Extract<Prim, { k: 'A' }>): string {
  const rad = (d: number) => (d * Math.PI) / 180;
  const x0 = p.cx + p.r * Math.cos(rad(p.a0));
  const y0 = p.cy + p.r * Math.sin(rad(p.a0));
  const x1 = p.cx + p.r * Math.cos(rad(p.a1));
  const y1 = p.cy + p.r * Math.sin(rad(p.a1));
  const sweep = (((p.a1 - p.a0) % 360) + 360) % 360;
  // Revisi 15 Des: busur > 180° (mis. lingkaran penuh 0–359,9°) perlu flag large-arc, kalau tidak hanya tergambar titik kecil.
  return `M ${x0} ${y0} A ${p.r} ${p.r} 0 ${sweep > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}

/** `textScale`: skala huruf nama & ukuran ruangan di kanvas, dari Settings top bar 2. Teks furnitur, pintu & jendela tidak ikut. */
export function renderPrim(p: Prim, i: number, textScale = 1) {
  if (p.k === 'L') {
    return (
      <line
        key={i}
        x1={p.x1}
        y1={p.y1}
        x2={p.x2}
        y2={p.y2}
        stroke={p.c ?? PLAN_STROKE[p.layer]}
        strokeWidth={(p.layer === 'AS' ? 0.012 : p.layer === 'DIMENSI' ? 0.016 : 0.025) * (p.w ?? 1)}
        strokeDasharray={p.layer === 'AS' ? '0.15 0.06 0.03 0.06' : p.layer === 'PONDASI' ? '0.08 0.05' : undefined}
      />
    );
  }
  if (p.k === 'A') {
    return <path key={i} d={planArcPath(p)} fill="none" stroke={PLAN_STROKE[p.layer]} strokeWidth={0.015} />;
  }
  return (
    <text
      key={i}
      x={p.x}
      y={p.y}
      fontSize={p.nm ? p.h * textScale : p.h}
      textAnchor="middle"
      dominantBaseline="middle"
      fill={p.c ?? PLAN_STROKE[p.layer]}
      {...(p.nm ? { stroke: '#fffdf2', strokeWidth: 0.05, strokeOpacity: 0.85, paintOrder: 'stroke', strokeLinejoin: 'round' as const } : {})}
      fontWeight={p.h > 0.2 ? 700 : p.layer === 'DIMENSI' ? 600 : 400}
      transform={p.rot ? `rotate(${p.rot} ${p.x} ${p.y})` : undefined}
    >
      {p.text}
    </text>
  );
}
