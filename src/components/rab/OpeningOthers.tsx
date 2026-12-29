'use client';
/** 29 Des: dropdown di sub-menu Bukaan & Pagar: tipe yang belum dipasang, dan tipe yang dipakai proyek lain. */
import React from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { fmt } from '@/lib/rab/rabRooms';
import { otherOpenings, specLabel } from '@/lib/rab/rabOpeningUse';
import type { RabOpeningType, RabSiteModel } from '@/types/rab';
import { OpeningThumb } from './CardThumbs';
import { btnSecondary } from './RabUi';

export function Fold({ title, n, open: start = false, testId, children }: { title: string; n: number; open?: boolean; testId: string; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(start);
  return (
    <div className="rounded-card border border-slate-200 bg-slate-50" data-testid={testId}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-card px-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100" data-testid={`${testId}-toggle`}>
        <span>
          {title} <span className="font-normal text-slate-500">({n})</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && <div className="flex flex-col gap-2 p-2 pt-0">{children}</div>}
    </div>
  );
}

export function OtherOpenings({ site, rabId, match, onUse }: { site: RabSiteModel; rabId?: string; match: (t: RabOpeningType) => boolean; onUse: (t: RabOpeningType) => void }) {
  const { rab } = useRabData();
  const { snapshot } = useAppData();
  const matchRef = React.useRef(match);
  matchRef.current = match;
  const list = React.useMemo(() => {
    const names = new Map((snapshot?.projects || []).map((p) => [p.project_id, p.project_name]));
    return otherOpenings(rab?.rab_headers || [], site, rabId, (id) => names.get(id), (t) => matchRef.current(t));
  }, [rab?.rab_headers, snapshot?.projects, site, rabId]);
  if (!list.length) return null;
  return (
    <Fold title="Dari proyek lain" n={list.length} testId="opening-others">
      {list.map(({ type: t, projects, n }) => (
        <div key={t.id} className="flex items-center gap-2.5 rounded-card border border-slate-200 bg-white px-3 py-2" data-testid="opening-other">
          <OpeningThumb t={t} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="line-clamp-2 text-sm font-semibold text-slate-900">{t.name}</span>
            <span className="text-xs tabular-nums text-slate-600">
              {fmt(t.width)} × {fmt(t.height)} m{specLabel(t) ? ` · ${specLabel(t)}` : ''}
            </span>
            <span className="line-clamp-2 text-xs text-slate-500">
              {projects.join(', ')} · {n} bh
            </span>
          </span>
          <button type="button" className={`${btnSecondary} shrink-0`} onClick={() => onUse(t)} aria-label={`Pakai ${t.name} di proyek ini`} data-testid="opening-other-use">
            <Plus /> Pakai
          </button>
        </div>
      ))}
    </Fold>
  );
}
