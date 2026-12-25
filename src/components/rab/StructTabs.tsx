'use client';
/** Tab menu Struktur: Ukuran Struktur (template dari Master Ukuran Struktur) & Besi Tulangan. */
import React from 'react';
import type { RabSiteModel, RabStructure } from '@/types/rab';
import { RebarSection } from './RebarSection';
import { StructureSpecSection } from './StructureSpecSection';

const TABS = [
  { id: 'size', label: 'Ukuran Struktur' },
  { id: 'rebar', label: 'Besi Tulangan' },
] as const;

export function StructTabs({ site, readOnly, onChange }: { site: RabSiteModel; readOnly: boolean; onChange: (p: { structure?: RabStructure; wall_t?: number }) => void }) {
  const [tab, setTab] = React.useState<(typeof TABS)[number]['id']>('size');
  const id = React.useId();
  return (
    <div className="flex flex-col gap-3" data-testid="struct-tabs">
      <div role="tablist" aria-label="Struktur" className="flex rounded-control border border-slate-200 bg-slate-50 p-0.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`${id}-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`${id}-panel`}
            onClick={() => setTab(t.id)}
            className={`min-h-[40px] flex-1 rounded-[6px] px-2 text-sm font-semibold ${tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
            data-testid={`struct-tab-${t.id}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`}>
        {tab === 'size' ? <StructureSpecSection site={site} readOnly={readOnly} onChange={onChange} /> : <RebarSection site={site} readOnly={readOnly} onChange={(structure) => onChange({ structure })} />}
      </div>
    </div>
  );
}
