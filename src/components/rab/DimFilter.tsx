'use client';

/**
 * DWG Notulen 01 T1: filter dimensi sebagai checklist button (multi-select toggle).
 * Aktifkan semua, pilih satu / beberapa, atau matikan semuanya sekaligus.
 */
import React from 'react';
import type { DimMode } from '@/types/rab';
import { DIM_MODE_LABEL } from '@/lib/rab/rabPlanExtras';

const ALL = Object.keys(DIM_MODE_LABEL) as DimMode[];

export function DimFilter({ modes, disabled, onChange }: { modes: DimMode[]; disabled?: boolean; onChange: (next: DimMode[]) => void }) {
  const toggle = (m: DimMode) => onChange(ALL.filter((x) => (x === m ? !modes.includes(x) : modes.includes(x))));
  const chip = (on: boolean) =>
    `h-7 rounded-full border px-2.5 text-xs font-semibold group-data-[flat=true]/bar:px-2 ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-700'} disabled:opacity-50`;
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter dimensi" data-testid="dim-filter">
      {ALL.map((m) => (
        <button key={m} type="button" aria-pressed={modes.includes(m)} disabled={disabled} onClick={() => toggle(m)} className={chip(modes.includes(m))}>
          {DIM_MODE_LABEL[m]}
        </button>
      ))}
      <button type="button" disabled={disabled} onClick={() => onChange([...ALL])} className={chip(false)}>
        Semua
      </button>
      <button type="button" disabled={disabled} onClick={() => onChange([])} className={chip(false)}>
        Tidak ada
      </button>
    </div>
  );
}
