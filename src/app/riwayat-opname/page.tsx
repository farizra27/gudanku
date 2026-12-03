'use client';

/**
 * Update 3 Des 2026 — Riwayat Opname: semua opname material (gudang & proyek).
 * Dibuka dari tombol "Riwayat Opname" di Master Material dan Card 3 Dashboard (?range=today).
 */
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, MapPin, SlidersHorizontal } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { SearchInput } from '@/components/ui/search-input';
import { TimelineHighlightCard } from '@/components/TimelineHighlightCard';
import { formatPcsBreakdown, formatShortDate } from '@/lib/inventoryEngine';
import { detailHref } from '@/lib/notulen9Engine';
import { getOpnameHistory, isInOpnameRange, OPNAME_RANGE_OPTIONS, type OpnameRange } from '@/lib/opnameHistory';

type ScopeFilter = 'ALL' | 'PROYEK' | 'GUDANG';

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function RiwayatOpnamePage() {
  const { snapshot } = useAppData();
  const [range, setRange] = useState<OpnameRange>('ALL');
  const [scope, setScope] = useState<ScopeFilter>('ALL');
  const [search, setSearch] = useState('');

  useEffect(() => {
    try {
      const r = new URLSearchParams(window.location.search).get('range');
      if (r === 'today') setRange('TODAY');
      else if (r === '7') setRange('D7');
      else if (r === '30') setRange('D30');
    } catch {
      /* abaikan */
    }
  }, []);

  if (!snapshot) return null;

  const now = new Date();
  const q = search.trim().toLowerCase();
  const all = getOpnameHistory(snapshot).filter((r) => {
    if (scope !== 'ALL' && r.scope !== scope) return false;
    if (!q) return true;
    return [r.mat.material_name, r.mat.material_id, r.location, r.task, r.trx.usage_note, r.trx.notes, r.pic]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(q);
  });
  const counts = Object.fromEntries(OPNAME_RANGE_OPTIONS.map((o) => [o.id, all.filter((r) => isInOpnameRange(r.trx.created_at, o.id, now)).length])) as Record<
    OpnameRange,
    number
  >;
  const rows = all.filter((r) => isInOpnameRange(r.trx.created_at, range, now));
  const materialCount = new Set(rows.map((r) => r.mat.material_id)).size;

  const chip = (active: boolean) =>
    `min-h-[36px] shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-bold ${
      active ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
    }`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <Link href="/material" className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> Master Material
      </Link>
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Riwayat Opname</h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          Semua opname material di gudang dan proyek. {rows.length} opname · {materialCount} jenis material.
        </p>
      </div>

      <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3 shadow-sm">
        <SearchInput value={search} onValueChange={setSearch} placeholder="Cari material, proyek, task..." aria-label="Cari riwayat opname" />
        <div className="-mx-3 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex w-max gap-1.5">
            {OPNAME_RANGE_OPTIONS.map((o) => (
              <button key={o.id} type="button" onClick={() => setRange(o.id)} className={chip(range === o.id)}>
                {o.label} · {counts[o.id]}
              </button>
            ))}
            <span aria-hidden="true" className="mx-1 w-px self-stretch bg-slate-200" />
            {(
              [
                { id: 'ALL', label: 'Semua Lokasi' },
                { id: 'PROYEK', label: 'Proyek' },
                { id: 'GUDANG', label: 'Gudang' },
              ] as const
            ).map((o) => (
              <button key={o.id} type="button" onClick={() => setScope(o.id)} className={chip(scope === o.id)}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Belum ada opname untuk filter ini.
        </div>
      ) : (
        <ol className="flex flex-col gap-3">
          {rows.map((r) => {
            const sign = r.diff < 0 ? '-' : r.diff > 0 ? '+' : '';
            const rowsHl = [
              ...(r.task ? [{ label: 'Task', value: r.task }] : []),
              ...(r.before != null && r.after != null
                ? [
                    {
                      label: 'Stok sebelum → sesudah',
                      value: `${formatPcsBreakdown(r.mat, r.before)} → ${formatPcsBreakdown(r.mat, r.after)}`,
                      tone: r.after < r.before ? ('down' as const) : r.after > r.before ? ('up' as const) : undefined,
                    },
                    { label: 'Sisa stok', value: formatPcsBreakdown(r.mat, r.after) },
                  ]
                : []),
            ];
            const extraNote = (r.trx.notes || '').replace(/^.*?-?\d+(?:[.,]\d+)?\s*->\s*-?\d+(?:[.,]\d+)?\s*(·\s*)?/, '').trim();
            return (
              <li key={r.trx.trx_id} className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={detailHref(r.mat.material_id)} className="block text-sm font-bold text-slate-900 underline-offset-2 hover:underline">
                      {r.mat.material_name}
                    </Link>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-primary-ink" />
                      {r.scope === 'PROYEK' ? 'Opname Proyek' : 'Opname Gudang'} · {r.location}
                    </span>
                  </div>
                  <div className="shrink-0 text-right">
                    <strong className={`block text-base ${r.diff < 0 ? 'text-red-700 dark:text-red-300' : r.diff > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-900'}`}>
                      {sign}
                      {formatPcsBreakdown(r.mat, Math.abs(r.diff))}
                    </strong>
                    <span className="text-[0.6875rem] text-slate-500">
                      {formatShortDate(r.trx.created_at)} {formatTime(r.trx.created_at)}
                    </span>
                  </div>
                </div>
                {rowsHl.length > 0 && <TimelineHighlightCard highlight={{ kind: 'OPNAME', rows: rowsHl }} />}
                {r.trx.usage_note && <p className="text-xs italic text-slate-600">{r.trx.usage_note}</p>}
                <div className="flex flex-wrap items-center gap-x-2 text-[0.6875rem] text-slate-500">
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>PIC: {r.pic}</span>
                  {r.trx.batch_id && <span>· {r.trx.batch_id}</span>}
                  {extraNote && <span>· {extraNote}</span>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
