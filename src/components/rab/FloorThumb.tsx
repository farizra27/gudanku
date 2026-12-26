'use client';

import React, { useMemo } from 'react';
import type { RabRoom } from '@/types/rab';
import { worldPoly } from '@/lib/rab/rabDxfImport';

/** Gambar kecil denah satu lantai. */
export function FloorThumb({ rooms, className = 'h-16 w-16' }: { rooms: RabRoom[]; className?: string }) {
  const polys = useMemo(() => rooms.map((r) => worldPoly(r)), [rooms]);
  const box = `${className} shrink-0 rounded-control border border-slate-200 bg-slate-50`;
  if (!polys.length) return <div className={`${box} grid place-items-center text-xs text-slate-500`}>Kosong</div>;
  const xs = polys.flatMap((p) => p.map((q) => q[0]));
  const ys = polys.flatMap((p) => p.map((q) => q[1]));
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const w = Math.max(...xs) - x || 1;
  const h = Math.max(...ys) - y || 1;
  const m = Math.max(w, h) * 0.04;
  return (
    <svg viewBox={`${x - m} ${y - m} ${w + 2 * m} ${h + 2 * m}`} className={box} aria-hidden>
      {polys.map((p, i) => (
        <polygon key={i} points={p.map((q) => q.join(',')).join(' ')} className="fill-primary/20 stroke-slate-700" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
