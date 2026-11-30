'use client';

/**
 * Rekapitulasi Akhir (footer): Subtotal RAB, Subtotal RAP + Contingency %, sakelar ON/OFF
 * Jasa Kontraktor / Management Fee (%), sakelar ON/OFF PPN (%), Estimasi Net Profit, Grand Total.
 */
import React from 'react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { updateRabHeader } from '@/lib/rab/rabStore';
import type { RabTotals } from '@/lib/rab/rabCalc';
import type { RabHeader } from '@/types/rab';
import { DraftNumber, Toggle, pct, rp } from './RabUi';

function PctInput({ value, disabled, onCommit, label }: { value: number; disabled: boolean; onCommit: (v: number) => void; label: string }) {
  return (
    <div className="flex h-11 w-24 items-center rounded-control border-[1.5px] border-slate-200 bg-white focus-within:border-primary">
      <DraftNumber value={value} decimals={2} disabled={disabled} aria-label={label} onCommit={onCommit} className="h-full w-full min-w-0 bg-transparent px-2 text-right text-sm tabular-nums outline-none" />
      <span className="pr-2 text-sm text-slate-500">%</span>
    </div>
  );
}

export function RecapCard({ header, totals, readOnly, compact = false }: { header: RabHeader; totals: RabTotals; readOnly: boolean; compact?: boolean }) {
  const { activeUser } = useAppData();
  const { run } = useRabData();
  const set = (p: Parameters<typeof updateRabHeader>[2]) => void run(() => updateRabHeader(activeUser, header.id, p));

  const Line = ({ label, value, strong, tone }: { label: React.ReactNode; value: number; strong?: boolean; tone?: string }) => (
    <div className={`flex items-center justify-between gap-3 py-1.5 ${strong ? 'font-bold' : ''}`}>
      <span className="min-w-0 text-sm text-slate-700">{label}</span>
      <span className={`shrink-0 tabular-nums text-sm ${tone || 'text-slate-900'}`}>{rp(value)}</span>
    </div>
  );

  return (
    <section className={`grid grid-cols-1 gap-3 ${compact ? 'xl:grid-cols-3' : 'lg:grid-cols-3'}`}>
      {/* Sisi klien */}
      <div className="rounded-card border border-sky-200 bg-white p-4 shadow-sm">
        <div className="mb-1 text-xs font-bold uppercase tracking-wide text-sky-700">Penawaran Klien (RAB)</div>
        <Line label="Subtotal RAB" value={totals.subtotalRabGross} />
        {totals.discountA > 0 && <Line label="Penyesuaian harga item (Cara A)" value={-totals.discountA} tone="text-sky-700" />}
        {totals.discountB > 0 && <Line label="Potongan khusus (Cara B)" value={-totals.discountB} tone="text-sky-700" />}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 py-2">
          <div className="flex items-center gap-2">
            <Toggle checked={header.enable_management_fee} disabled={readOnly} onChange={(v) => set({ enable_management_fee: v })} label="Jasa Kontraktor / Management Fee" />
            <span className="text-sm text-slate-700">Jasa Kontraktor / Mgmt Fee</span>
          </div>
          <div className="flex items-center gap-2">
            <PctInput value={header.management_fee_pct} disabled={readOnly || !header.enable_management_fee} label="Persen management fee" onCommit={(v) => set({ management_fee_pct: v })} />
            <span className="w-28 text-right text-sm tabular-nums">{rp(totals.managementFee)}</span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 py-2">
          <div className="flex items-center gap-2">
            <Toggle checked={header.enable_ppn} disabled={readOnly} onChange={(v) => set({ enable_ppn: v })} label="PPN" />
            <span className="text-sm text-slate-700">PPN</span>
          </div>
          <div className="flex items-center gap-2">
            <PctInput value={header.ppn_pct} disabled={readOnly || !header.enable_ppn} label="Persen PPN" onCommit={(v) => set({ ppn_pct: v })} />
            <span className="w-28 text-right text-sm tabular-nums">{rp(totals.ppn)}</span>
          </div>
        </div>
        <div className="mt-1 flex items-center justify-between rounded-control bg-sky-50 px-3 py-2.5">
          <span className="text-sm font-bold text-sky-800">Grand Total Penawaran Klien</span>
          <span className="text-lg font-bold tabular-nums text-slate-900">{rp(totals.grandTotal)}</span>
        </div>
      </div>

      {/* Sisi modal internal */}
      <div className="rounded-card border border-violet-200 bg-white p-4 shadow-sm">
        <div className="mb-1 text-xs font-bold uppercase tracking-wide text-violet-700">Modal Internal (RAP) · tidak tampil ke klien</div>
        <Line label="Subtotal RAP" value={totals.subtotalRap} />
        <div className="flex items-center justify-between gap-2 py-2">
          <span className="text-sm text-slate-700">Contingency (dana cadangan)</span>
          <div className="flex items-center gap-2">
            <PctInput value={header.contingency_pct} disabled={readOnly} label="Persen contingency" onCommit={(v) => set({ contingency_pct: v })} />
            <span className="w-28 text-right text-sm tabular-nums">{rp(totals.contingency)}</span>
          </div>
        </div>
        <div className="mt-1 flex items-center justify-between rounded-control bg-violet-50 px-3 py-2.5">
          <span className="text-sm font-bold text-violet-800">Total RAP + Contingency</span>
          <span className="text-lg font-bold tabular-nums text-slate-900">{rp(totals.totalRap)}</span>
        </div>
      </div>

      {/* Profit */}
      <div className={`rounded-card border p-4 shadow-sm ${totals.netProfit < 0 ? 'border-red-200 bg-red-50' : 'border-emerald-200 bg-emerald-50'}`}>
        <div className={`mb-1 text-xs font-bold uppercase tracking-wide ${totals.netProfit < 0 ? 'text-red-700' : 'text-emerald-700'}`}>Estimasi Net Profit</div>
        <div className={`text-2xl font-bold tabular-nums ${totals.netProfit < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{rp(totals.netProfit)}</div>
        <div className={`text-sm font-semibold ${totals.netProfit < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{pct(totals.netProfitPct)} dari nilai RAB + Fee</div>
        <p className="mt-2 text-xs text-slate-600">= (Subtotal RAB setelah potongan + Management Fee) − (RAP + Contingency). PPN tidak dihitung sebagai pendapatan.</p>
      </div>
    </section>
  );
}
