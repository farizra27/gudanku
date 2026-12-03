'use client';

/**
 * Update 3 Des 2026 — Riwayat Mutasi & Status semua unit aset (dibuka dari Master Aset).
 * Isi sama dengan Riwayat Mutasi & Status di Detail Unit, digabung untuk semua unit (terbaru di atas).
 */
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { SearchInput } from '@/components/ui/search-input';
import { TimelineHighlightCard } from '@/components/TimelineHighlightCard';
import { formatShortDate } from '@/lib/inventoryEngine';
import { detailHref, getUnitTimeline, type ItemTimelineEntry } from '@/lib/notulen9Engine';

type Filter = 'ALL' | 'MUTASI' | 'STATUS' | 'MASUK' | 'LAINNYA';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'ALL', label: 'Semua' },
  { id: 'MUTASI', label: 'Perpindahan' },
  { id: 'STATUS', label: 'Perubahan Status' },
  { id: 'MASUK', label: 'Barang Masuk' },
  { id: 'LAINNYA', label: 'Lainnya' },
];

const PAGE = 60;

function entryFilter(e: ItemTimelineEntry): Filter {
  if (e.highlight?.kind === 'STATUS' || e.key.startsWith('dp:') || e.key.startsWith('rp:')) return 'STATUS';
  if (e.highlight?.kind === 'SUPPLIER') return 'MASUK';
  if (e.key.startsWith('mv:')) return 'MUTASI';
  return 'LAINNYA';
}

export default function RiwayatMutasiAsetPage() {
  const { snapshot } = useAppData();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const all = useMemo(() => {
    if (!snapshot) return [];
    const rows: { e: ItemTimelineEntry; unitId: string; name: string; group: Filter }[] = [];
    for (const u of snapshot.asset_units) {
      const sku = snapshot.assets.find((a) => a.asset_id === u.asset_id);
      const name = sku?.asset_name || u.asset_id;
      for (const e of getUnitTimeline(snapshot, u)) rows.push({ e, unitId: u.unit_id, name, group: entryFilter(e) });
    }
    return rows.sort((a, b) => b.e.at.localeCompare(a.e.at));
  }, [snapshot]);

  if (!snapshot) return null;

  const q = search.trim().toLowerCase();
  const searched = q
    ? all.filter((r) =>
        [r.name, r.unitId, r.e.title, r.e.from, r.e.to, r.e.carrier, r.e.note, r.e.batchId, ...(r.e.highlight?.rows.map((x) => x.value) || [])]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
    : all;
  const counts = Object.fromEntries(FILTERS.map((f) => [f.id, f.id === 'ALL' ? searched.length : searched.filter((r) => r.group === f.id).length])) as Record<
    Filter,
    number
  >;
  const rows = filter === 'ALL' ? searched : searched.filter((r) => r.group === filter);

  return (
    <div className="flex w-full flex-col gap-4">
      <Link href="/aset" className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> Master Aset
      </Link>
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Riwayat Mutasi & Status Aset</h1>
        <p className="text-xs text-slate-500 sm:text-sm">Perpindahan, barang masuk, servis, dan perubahan status semua unit aset.</p>
      </div>

      <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3 shadow-sm">
        <SearchInput
          value={search}
          onValueChange={(v) => {
            setSearch(v);
            setLimit(PAGE);
          }}
          placeholder="Cari nama, ID unit, sopir, proyek..."
          aria-label="Cari riwayat mutasi aset"
          className="h-11 min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-3.5 text-sm"
        />
        <div className="-mx-3 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex w-max gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setFilter(f.id);
                  setLimit(PAGE);
                }}
                className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-bold ${
                  filter === f.id ? 'border-slate-900 bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {f.label} · {counts[f.id]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-card border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Belum ada riwayat untuk filter ini.
        </div>
      ) : (
        <ol className="flex flex-col gap-3">
          {rows.slice(0, limit).map(({ e, unitId, name }) => (
            <li key={`${unitId}:${e.key}`} className="flex flex-col gap-1.5 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={detailHref(unitId)} className="block text-sm font-bold text-slate-900 underline-offset-2 hover:underline">
                    {name}
                  </Link>
                  <span className="font-mono text-[0.6875rem] font-bold text-slate-500">{unitId}</span>
                </div>
                <span className="shrink-0 text-xs text-slate-500">{formatShortDate(e.at)}</span>
              </div>
              <span className="text-sm font-bold text-slate-800">{e.title}</span>
              {e.highlight && <TimelineHighlightCard highlight={e.highlight} />}
              {(e.from || e.to) && (
                <div className="flex flex-wrap items-center gap-1 text-xs font-semibold text-slate-700">
                  {e.from && <span>{e.from}</span>}
                  {e.from && e.to && <ArrowRight className="h-3 w-3 text-slate-400" />}
                  {e.to && <span>{e.to}</span>}
                </div>
              )}
              <div className="text-xs text-slate-500">
                {[e.carrier ? `Pembawa/PIC: ${e.carrier}` : null, e.batchId, e.note].filter(Boolean).join(' · ')}
              </div>
            </li>
          ))}
        </ol>
      )}
      {rows.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="min-h-[44px] rounded-control border border-slate-300 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50"
        >
          Tampilkan lebih banyak ({rows.length - limit} lagi)
        </button>
      )}
    </div>
  );
}
