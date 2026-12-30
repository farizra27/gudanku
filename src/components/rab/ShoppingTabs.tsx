'use client';

/** Halaman belanja: Menu Belanja (semua bahan dari denah) dan Jadwal & Stok (rincian modal, stok gudang, batas beli, centang sudah dibeli). */
import dynamic from 'next/dynamic';
import React, { useState } from 'react';
import { CalendarClock, ShoppingCart } from 'lucide-react';
import type { RabHeader, RabRapBreakdown, RabWorkItem } from '@/types/rab';
import { ShoppingPanel } from './ShoppingPanel';

const BuyMenuPanel = dynamic(() => import('./BuyMenuPanel').then((m) => m.BuyMenuPanel), { ssr: false, loading: () => <p className="rounded-card border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Menghitung bahan dari denah…</p> });
const TABS = [
  { key: 'MENU', label: 'Menu Belanja', icon: <ShoppingCart /> },
  { key: 'JADWAL', label: 'Jadwal & Stok', icon: <CalendarClock /> },
] as const;

export function ShoppingTabs(p: { header: RabHeader; items: RabWorkItem[]; breakdowns: RabRapBreakdown[]; projectName: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>(p.header.site?.rooms.length ? 'MENU' : 'JADWAL');
  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Belanja" className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            data-testid={`belanja-tab-${t.key}`}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-2 text-sm [&>svg]:h-4 [&>svg]:w-4 ${tab === t.key ? 'bg-[#141414] font-semibold text-[#fff] [&>svg]:text-[#FAD000]' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'MENU' ? <BuyMenuPanel header={p.header} items={p.items} projectName={p.projectName} /> : <ShoppingPanel header={p.header} items={p.items} breakdowns={p.breakdowns} />}
    </div>
  );
}
