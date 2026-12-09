'use client';

/**
 * DWG Notulen 01 T4a: Tipe Unit. Penggandaan layout unit untuk proyek multi-unit (2 unit atau lebih):
 * Layout Sama (Duplikat) atau Layout Pencerminan (Mirroring). Anggaran RAB dihitung dan ditampilkan PER UNIT.
 */
import React from 'react';
import { Copy, FlipHorizontal2 } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { unitCountOf, unitNameOf } from '@/lib/rab/rabPlan';
import { DraftNumber, DraftText } from './RabUi';

export function UnitLayoutSection({ site, readOnly, onSave }: { site: RabSiteModel; readOnly: boolean; onSave: (next: RabSiteModel) => void }) {
  const count = unitCountOf(site);
  const mode = site.unit_layout?.mode ?? 'DUPLIKAT';
  const names = site.unit_layout?.names;
  const set = (p: Partial<NonNullable<RabSiteModel['unit_layout']>>) => onSave({ ...site, unit_layout: { count, mode, ...(names ? { names } : {}), ...p } });
  const setName = (k: number, v: string) => {
    const next = Array.from({ length: count }, (_, i) => names?.[i] ?? '');
    next[k] = v.trim();
    set({ names: next });
  };
  const btn = (on: boolean) =>
    `inline-flex min-h-[36px] items-center gap-1.5 rounded-control border px-3 text-xs font-semibold [&_svg]:h-4 [&_svg]:w-4 ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'} disabled:opacity-50`;
  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm" data-testid="unit-layout">
      <h3 className="text-sm font-bold text-slate-900">
        Tipe Unit <span className="font-normal text-slate-500">(layout multi-unit)</span>
      </h3>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
          Jumlah unit
          <DraftNumber
            value={count}
            disabled={readOnly}
            aria-label="Jumlah unit layout"
            onCommit={(v) => set({ count: Math.max(1, Math.min(12, Math.round(v) || 1)) })}
            className="h-9 w-16 rounded-control border-[1.5px] border-slate-200 px-2 text-right text-sm"
          />
        </label>
      </div>
      {/* Notulen 02: tombol mode bertumpuk vertikal */}
      <div className="flex flex-col items-stretch gap-2 text-xs" data-testid="unit-mode">
        <button type="button" disabled={readOnly || count < 2} className={btn(mode === 'DUPLIKAT')} aria-pressed={mode === 'DUPLIKAT'} onClick={() => set({ mode: 'DUPLIKAT' })}>
          <Copy /> Layout Sama (Duplikat)
        </button>
        <button type="button" disabled={readOnly || count < 2} className={btn(mode === 'MIRROR')} aria-pressed={mode === 'MIRROR'} onClick={() => set({ mode: 'MIRROR' })}>
          <FlipHorizontal2 /> Layout Pencerminan (Mirroring)
        </button>
      </div>
      {count >= 2 && (
        <div className="flex flex-col gap-1.5" data-testid="unit-names">
          <span className="text-xs font-semibold text-slate-700">Nama unit</span>
          {Array.from({ length: count }, (_, k) => (
            <label key={k} className="flex items-center gap-2 text-xs text-slate-600">
              <span className="w-14 shrink-0">Unit {k + 1}</span>
              <DraftText
                value={names?.[k] ?? ''}
                placeholder={unitNameOf(undefined, k)}
                disabled={readOnly}
                onCommit={(v) => setName(k, v)}
                className="h-9 min-w-0 flex-1 rounded-control border-[1.5px] border-slate-200 px-2 text-sm"
                aria-label={`Nama unit ${k + 1}`}
              />
            </label>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">
        {count >= 2
          ? `Denah menampilkan ${count} unit berjajar (${mode === 'MIRROR' ? 'unit genap dicerminkan' : 'layout sama'}). Anggaran RAB tetap dihitung per 1 unit.`
          : 'Isi 2 atau lebih untuk menggandakan layout unit. Anggaran RAB selalu dihitung per 1 unit.'}
      </p>
    </section>
  );
}
