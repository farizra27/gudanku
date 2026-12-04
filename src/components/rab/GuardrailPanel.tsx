'use client';

/**
 * [HIGHLIGHT TRACE: GUARDRAIL-V1]
 * Budget Guardrail Dual-Mode — badge "[Beta • Kontrol Budget v1]" sengaja mencolok agar mudah dilacak
 * dan direvisi setelah uji lapangan. Logika hitung ada di computeBudgetGuardrail() (gudangkuRead.ts).
 */
import React, { useMemo } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { computeBudgetGuardrail } from '@/lib/rab/gudangkuRead';
import type { PhaseRef } from '@/lib/rab/rabCalc';
import type { RabHeader, RabRapBreakdown, RabWorkItem } from '@/types/rab';
import { pct, rp, vol } from './RabUi';

const STATUS_CLS = {
  AMAN: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  WASPADA: 'bg-amber-50 text-amber-700 border-amber-200',
  LEWAT: 'bg-red-50 text-red-700 border-red-200',
};

export function GuardrailBadge() {
  return (
    <span
      data-trace="GUARDRAIL-V1"
      className="inline-flex items-center gap-1 rounded-full border-2 border-dashed border-fuchsia-300 bg-fuchsia-50 px-2.5 py-0.5 text-xs font-bold text-fuchsia-700"
    >
      [Beta • Kontrol Budget v1]
    </span>
  );
}

export function GuardrailPanel({ header, phases, items, breakdowns }: { header: RabHeader; phases: PhaseRef[]; items: RabWorkItem[]; breakdowns: RabRapBreakdown[] }) {
  const { snapshot } = useAppData();
  const g = useMemo(() => (snapshot ? computeBudgetGuardrail(snapshot, header, phases, items, breakdowns) : null), [snapshot, header, phases, items, breakdowns]);
  if (!g) return null;
  const shown = g.rows.filter((r) => r.rapPhase > 0 || r.usedRp !== 0);

  return (
    <section data-trace="GUARDRAIL-V1" className="flex flex-col gap-3 rounded-card border-2 border-fuchsia-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-fuchsia-700" />
          <h2 className="text-base font-bold text-slate-900">Budget Guardrail</h2>
          <GuardrailBadge />
        </div>
        <div className="text-xs text-slate-600">
          Pemakaian material bersih gudang <b className="tabular-nums">{rp(g.totalUsedRp)}</b> dari RAP <b className="tabular-nums">{rp(g.totalRap)}</b>
        </div>
      </div>
      <p className="text-xs text-slate-500">
        Realisasi = Kirim Barang ke Proyek (KELUAR_PROYEK, sudah cross-check) − Retur Sisa (RETUR_SISA_PROYEK), dipetakan ke fase menurut tanggal transaksi.
        Mode Cepat: RAP fase vs rupiah pemakaian. Mode Rinci: sisa kuota volume per material.
      </p>

      {shown.length === 0 ? (
        <p className="rounded-card border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">Belum ada RAP atau pemakaian material untuk proyek ini.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((r) => (
            <div key={r.phaseId} className={`flex flex-col gap-2 rounded-card border p-3 ${r.isActivePhase ? 'border-primary ring-2 ring-primary/30' : 'border-slate-200'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-slate-900">{r.phaseName}</div>
                  {r.isActivePhase && <div className="text-xs font-semibold text-primary-ink">Fase aktif proyek</div>}
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_CLS[r.status]}`}>
                  {r.status === 'AMAN' ? 'Aman' : r.status === 'WASPADA' ? 'Waspada' : 'Lewat Budget'}
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" aria-label={`Terpakai ${pct(r.pct, 0)}`}>
                <div
                  className={`h-full rounded-full ${r.status === 'LEWAT' ? 'bg-red-500' : r.status === 'WASPADA' ? 'bg-amber-500' : 'bg-emerald-500'}`}
                  style={{ width: `${Math.min(100, Math.max(0, r.pct))}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-1 text-xs">
                <div>
                  <div className="text-slate-500">RAP fase</div>
                  <div className="font-semibold tabular-nums text-slate-900">{rp(r.rapPhase)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Terpakai</div>
                  <div className="font-semibold tabular-nums text-slate-900">{rp(r.usedRp)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Sisa</div>
                  <div className={`font-semibold tabular-nums ${r.rapPhase - r.usedRp < 0 ? 'text-red-700' : 'text-slate-900'}`}>{rp(r.rapPhase - r.usedRp)}</div>
                </div>
              </div>
              {r.rinciMaterials.length > 0 && (
                <div className="rounded-control bg-slate-50 p-2">
                  <div className="mb-1 text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">Mode Rinci · kuota material</div>
                  <ul className="flex flex-col gap-1">
                    {r.rinciMaterials.map((m) => {
                      const left = m.quotaQty - m.usedQty;
                      return (
                        <li key={m.materialId} className="flex items-center justify-between gap-2 text-xs">
                          <span className="min-w-0 truncate text-slate-800">{m.name}</span>
                          <span className={`shrink-0 tabular-nums ${left < 0 ? 'font-semibold text-red-700' : 'text-slate-700'}`}>
                            sisa {vol(left)} / {vol(m.quotaQty)} {m.unit} · {rp(m.quotaRp - m.usedRp)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {g.unmappedRp !== 0 && <p className="text-xs text-amber-700">Pemakaian {rp(g.unmappedRp)} terjadi sebelum fase pertama proyek dimulai (tidak terpetakan ke fase).</p>}
    </section>
  );
}
