'use client';
/** Pustaka Harga: semua harga pekerjaan yang tersimpan, dari RAB dan dari impor Excel. */
import React from 'react';
import { Search } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { normalizeWorkName } from '@/lib/rab/rabCalc';
import { RabModal, inputCls, rp } from './RabUi';

const PAGE = 60;

export function PriceLibraryModal({ onClose, initial = '' }: { onClose: () => void; initial?: string }) {
  const { snapshot } = useAppData();
  const { rab } = useRabData();
  const [q, setQ] = React.useState(initial);
  const [n, setN] = React.useState(PAGE);
  const rows = React.useMemo(() => {
    const imports = new Map((rab?.rab_historical_imports || []).map((i) => [i.id, i.old_project_name]));
    const projects = new Map((snapshot?.projects || []).map((p) => [p.project_id, p.project_name]));
    return [...(rab?.rab_work_masters || [])]
      .map((m) => ({ m, from: (m.import_id && imports.get(m.import_id)) || (m.project_id && projects.get(m.project_id)) || '' }))
      .sort((a, b) => a.m.work_name.localeCompare(b.m.work_name, 'id') || b.m.reference_year - a.m.reference_year);
  }, [rab, snapshot]);
  const words = normalizeWorkName(q).split(' ').filter(Boolean);
  const hit = rows.filter(({ m, from }) => {
    const hay = normalizeWorkName(`${m.work_name} ${from}`);
    return words.every((w) => hay.includes(w));
  });
  return (
    <RabModal title="Pustaka Harga" subtitle={`${rows.length} harga pekerjaan`} size="lg" onClose={onClose}>
      <div className="flex flex-col gap-3" data-testid="price-library">
        <label className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input type="search" className={`${inputCls} !pl-9`} value={q} onChange={(e) => { setQ(e.target.value); setN(PAGE); }} placeholder="Cari pekerjaan atau proyek…" aria-label="Cari pekerjaan atau proyek" />
        </label>
        {!hit.length && <p className="text-sm text-slate-500">{rows.length ? `Tidak ada harga yang cocok dengan "${q}".` : 'Belum ada harga. Simpan sebuah RAB atau impor Excel RAB lama.'}</p>}
        <ul className="divide-y divide-slate-200">
          {hit.slice(0, n).map(({ m, from }) => (
            <li key={m.id} className="flex items-start justify-between gap-3 py-2" data-testid="price-row">
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-900">{m.work_name}</span>
                <span className="text-xs text-slate-500">{[from, m.reference_year].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="shrink-0 text-right text-sm font-bold tabular-nums text-slate-900">
                {rp(m.unit_price)}
                <span className="block text-xs font-normal text-slate-500">per {m.unit || '-'}</span>
              </span>
            </li>
          ))}
        </ul>
        {hit.length > n && (
          <button type="button" className="min-h-[44px] rounded-control border border-slate-200 text-sm font-semibold text-slate-800 hover:bg-slate-50" onClick={() => setN(n + PAGE)}>
            Tampilkan {Math.min(PAGE, hit.length - n)} lagi
          </button>
        )}
      </div>
    </RabModal>
  );
}
