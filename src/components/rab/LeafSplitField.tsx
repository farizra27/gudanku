'use client';

/** 28 Des: posisi pisah daun untuk pintu/pagar berdaun dua: lebar daun kiri & kanan, jumlahnya selalu selebar bukaan. */
import React from 'react';
import type { RabOpeningType } from '@/types/rab';
import { canSplit, isUneven, LEAF_MIN, splitOf } from '@/lib/rab/rabLeaves';
import { DraftNumber } from './RabUi';

const num = 'h-9 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-medium tabular-nums text-slate-800 disabled:bg-slate-50 disabled:text-slate-500';

export function LeafSplitField({ t, put, readOnly }: { t: RabOpeningType; put: (p: Partial<RabOpeningType>) => void; readOnly: boolean }) {
  const W = Number(t.width) || 0;
  if (!canSplit(t) || W < 2 * LEAF_MIN) return null;
  const s = splitOf(t);
  const pair = t.door_variant === 'BIFOLD' ? 'Pasangan daun' : 'Daun';
  const set = (left: number) => {
    const m = Math.max(LEAF_MIN, Math.min(W - LEAF_MIN, left));
    const v = Math.round((m / W) * 1e6) / 1e6;
    put({ split: Math.abs(v - 0.5) < 1e-4 ? undefined : v });
  };
  const show = (m: number) => Math.round(m * 1000) / 10;
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-white p-2.5" data-testid="leaf-split">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <span className="text-xs text-slate-500">
          <span className="font-bold text-slate-900">Posisi pisah daun</span> (dilihat dari luar)
        </span>
        {isUneven(t) && !readOnly && (
          <button type="button" className="min-h-7 shrink-0 rounded-control border border-slate-200 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={() => put({ split: undefined })} data-testid="split-even">
            Sama lebar
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[
          { l: `${pair} kiri (cm)`, v: s * W, on: (v: number) => set(v / 100), id: 'split-left' },
          { l: `${pair} kanan (cm)`, v: (1 - s) * W, on: (v: number) => set(W - v / 100), id: 'split-right' },
        ].map((f) => (
          <label key={f.id} className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600">
            {f.l}
            <DraftNumber value={show(f.v)} decimals={1} disabled={readOnly} aria-label={`${f.l} ${t.code}`} data-testid={f.id} onCommit={(v) => v > 0 && f.on(v)} className={num} />
          </label>
        ))}
      </div>
    </div>
  );
}
