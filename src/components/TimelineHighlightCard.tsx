'use client';

/** Update 3 Des 2026: card sorotan di atas data riwayat (Opname / Suplier / Sopir / Status). */
import React from 'react';
import { SlidersHorizontal, Store, Truck, RefreshCw } from 'lucide-react';
import type { OpnameEntryInfo, TimelineHighlight } from '@/lib/notulen9Engine';

const KIND_STYLE: Record<TimelineHighlight['kind'], { label: string; box: string; icon: React.ReactNode }> = {
  OPNAME: {
    label: 'Opname',
    box: 'border-violet-200 bg-violet-50 dark:border-violet-500/40 dark:bg-violet-500/10',
    icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
  },
  SUPPLIER: {
    label: 'Barang Masuk',
    box: 'border-emerald-200 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-500/10',
    icon: <Store className="h-3.5 w-3.5" />,
  },
  CARRIER: {
    label: 'Pengiriman',
    box: 'border-sky-200 bg-sky-50 dark:border-sky-500/40 dark:bg-sky-500/10',
    icon: <Truck className="h-3.5 w-3.5" />,
  },
  STATUS: {
    label: 'Perubahan Status',
    box: 'border-amber-200 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10',
    icon: <RefreshCw className="h-3.5 w-3.5" />,
  },
};

export function TimelineHighlightCard({ highlight }: { highlight: TimelineHighlight }) {
  const st = KIND_STYLE[highlight.kind];
  return (
    <div className={`flex flex-col gap-1 rounded-control border px-3 py-2 ${st.box}`}>
      <span className="inline-flex items-center gap-1 text-[0.625rem] font-bold uppercase tracking-wide text-slate-600">
        {st.icon} {st.label}
      </span>
      {highlight.rows.map((r) => (
        <div key={r.label} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
          <span className="font-semibold text-slate-600">{r.label}</span>
          <strong
            className={`min-w-0 break-words text-right text-sm ${
              r.tone === 'down' ? 'text-red-700 dark:text-red-300' : r.tone === 'up' ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-900'
            }`}
          >
            {r.value}
          </strong>
        </div>
      ))}
    </div>
  );
}

/**
 * Update 3 Des 2026 18:30: isi entri opname (Riwayat Opname & timeline Detail Barang Material).
 * Tanpa kotak sorotan "OPNAME": Fase/Input Manual, task, kalimat pemakaian, lalu card terpisah Mutasi & Sisa Stok.
 */
export function OpnameEntryDetail({ info }: { info: OpnameEntryInfo }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-0.5 text-sm text-slate-700">
        <span>{info.phase}</span>
        {info.task && <span className="text-slate-900">{info.task}</span>}
        {info.usageNote && <p className="text-xs text-slate-600 sm:text-sm">{info.usageNote}</p>}
      </div>
      {(info.mutation || info.remain) && (
        <div className="flex flex-col gap-1 rounded-control border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          {info.mutation && (
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="text-slate-600">Mutasi</span>
              <span className="min-w-0 break-words text-right text-slate-900">{info.mutation}</span>
            </div>
          )}
          {info.remain && (
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="text-slate-600">SISA STOK</span>
              <strong className="min-w-0 break-words text-right text-slate-900">{info.remain}</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
