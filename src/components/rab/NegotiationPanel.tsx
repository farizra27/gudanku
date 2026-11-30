'use client';

/**
 * Alat Bantu Harga & Simulasi Tawar-Menawar Klien.
 *  - Input harga penawaran akhir klien → persentase potongan yang diminta.
 *  - Rekomendasi cerdas: item bermargin besar aman dipotong; margin tipis/nol dikunci merah.
 *  - Cara A (toggle ON/OFF): turunkan harga satuan item tercentang secara proporsional.
 *  - Cara B: baris potongan khusus di footer rekapitulasi.
 */
import React, { useMemo } from 'react';
import { Lock, Sparkles, Handshake } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { setDiscountableFlags, updateRabHeader } from '@/lib/rab/rabStore';
import { analyzeNegotiation, type RabTotals } from '@/lib/rab/rabCalc';
import { THIN_MARGIN_PCT } from '@/lib/rab/rabDefaults';
import type { RabHeader, RabWorkItem } from '@/types/rab';
import { MoneyInput, Toggle, btnSecondary, pct, rp } from './RabUi';

export function NegotiationPanel({
  header,
  items,
  totals,
  phaseName,
  readOnly,
}: {
  header: RabHeader;
  items: RabWorkItem[];
  totals: RabTotals;
  phaseName: (id: string | null) => string;
  readOnly: boolean;
}) {
  const { activeUser } = useAppData();
  const { run } = useRabData();
  const target = header.client_target_price;
  const analysis = useMemo(() => (target != null && target > 0 ? analyzeNegotiation(header, items, target) : null), [header, items, target]);
  const set = (p: Parameters<typeof updateRabHeader>[2]) => void run(() => updateRabHeader(activeUser, header.id, p));

  const applyRecommendation = () => {
    if (!analysis) return;
    const flags = new Map<string, boolean>();
    analysis.suggestions.forEach((s) => flags.set(s.calc.item.id, s.safe));
    void run(() => setDiscountableFlags(activeUser, header.id, flags), 'Rekomendasi item aman dipotong diterapkan.');
  };

  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <Handshake className="h-5 w-5 text-slate-700" />
        <h2 className="text-base font-bold text-slate-900">Simulasi Tawar-Menawar Klien</h2>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(240px,320px)_1fr]">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-slate-600">Harga tawar akhir dari klien (Grand Total)</span>
          <MoneyInput value={target || 0} disabled={readOnly} ariaLabel="Harga tawar klien" onCommit={(v) => set({ client_target_price: v > 0 ? v : null })} />
          {target != null && !readOnly && (
            <button type="button" className="self-start text-xs font-semibold text-slate-600 underline" onClick={() => set({ client_target_price: null, discount_mode_a_enabled: false })}>
              Hapus simulasi
            </button>
          )}
        </label>
        {analysis ? (
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <div className="rounded-control bg-slate-50 p-2.5">
              <div className="text-xs font-semibold text-slate-600">Grand Total sekarang</div>
              <div className="font-bold tabular-nums text-slate-900">{rp(analysis.currentGrand)}</div>
            </div>
            <div className="rounded-control bg-sky-50 p-2.5">
              <div className="text-xs font-semibold text-sky-700">Ditawar klien</div>
              <div className="font-bold tabular-nums text-slate-900">{rp(analysis.target)}</div>
            </div>
            <div className="rounded-control bg-amber-50 p-2.5">
              <div className="text-xs font-semibold text-amber-700">Potongan diminta</div>
              <div className="text-lg font-bold tabular-nums text-amber-800">{pct(analysis.requestedCutPct)}</div>
              <div className="text-xs tabular-nums text-amber-700">{rp(-analysis.requestedCut)}</div>
            </div>
            <div className={`rounded-control p-2.5 ${analysis.feasible ? 'bg-emerald-50' : 'bg-red-50'}`}>
              <div className={`text-xs font-semibold ${analysis.feasible ? 'text-emerald-700' : 'text-red-700'}`}>Ruang margin aman</div>
              <div className="font-bold tabular-nums text-slate-900">{rp(analysis.totalSafeRoom)}</div>
              <div className={`text-xs ${analysis.feasible ? 'text-emerald-700' : 'text-red-700'}`}>
                {analysis.feasible ? 'Cukup untuk dipotong' : `Kurang ${rp(analysis.requiredNetCut - analysis.totalSafeRoom)}`}
              </div>
            </div>
          </div>
        ) : (
          <p className="self-center text-sm text-slate-500">Isi harga tawar klien untuk melihat persentase potongan dan rekomendasi item yang aman dipotong.</p>
        )}
      </div>

      {analysis && (
        <>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-card border border-sky-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">Cara A · Sesuaikan harga satuan item tercentang</div>
                  <div className="text-xs text-slate-500">Harga asli tetap tersimpan; OFF = kembali normal. Tidak pernah di bawah harga RAP.</div>
                </div>
                <Toggle checked={header.discount_mode_a_enabled} disabled={readOnly} onChange={(v) => set({ discount_mode_a_enabled: v })} label="Cara A penyesuaian harga satuan" />
              </div>
              {header.discount_mode_a_enabled && (
                <div className="mt-2 text-xs text-slate-700">
                  Tercapai <b className="tabular-nums">{rp(totals.discountAResult.achievedCut)}</b> dari {rp(totals.discountAResult.requiredCut)}
                  {totals.discountAResult.shortfall > 0.5 && <span className="font-semibold text-red-700"> · kurang {rp(totals.discountAResult.shortfall)} (centang lebih banyak item / pakai Cara B)</span>}
                </div>
              )}
            </div>
            <div className="rounded-card border border-sky-200 p-3">
              <div className="text-sm font-bold text-slate-900">Cara B · Baris potongan khusus di rekapitulasi</div>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                <MoneyInput value={header.discount_mode_b_amount} disabled={readOnly} ariaLabel="Potongan khusus" onCommit={(v) => set({ discount_mode_b_amount: v })} className="sm:max-w-[240px]" />
                <button type="button" className={`${btnSecondary} w-full sm:w-auto`} disabled={readOnly} onClick={() => set({ discount_mode_b_amount: Math.round(analysis.requiredNetCut) })}>
                  Isi sesuai tawaran ({rp(analysis.requiredNetCut)})
                </button>
              </div>
              {header.discount_mode_a_enabled && <div className="mt-1 text-xs text-amber-700">Cara A sedang ON: mengisi Cara B akan mematikan Cara A agar tidak bentrok.</div>}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-900">Rekomendasi item (margin terbesar dulu)</div>
              {!readOnly && (
                <button type="button" className={`${btnSecondary} w-full md:w-auto`} onClick={applyRecommendation}>
                  <Sparkles /> Terapkan rekomendasi
                </button>
              )}
            </div>
            <div className="max-h-[360px] overflow-auto rounded-card border border-slate-200">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="w-24 px-2 py-2 text-center">Boleh dipotong</th>
                    <th className="px-2 py-2 text-left">Pekerjaan</th>
                    <th className="px-2 py-2 text-left">Fase</th>
                    <th className="px-2 py-2 text-right">Total RAB</th>
                    <th className="px-2 py-2 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.suggestions.map((s) => {
                    const it = s.calc.item;
                    const thin = s.calc.marginPct < THIN_MARGIN_PCT;
                    return (
                      <tr key={it.id} className={`border-t border-slate-100 ${thin ? 'bg-red-50' : ''}`}>
                        <td className="px-2 py-1.5 text-center">
                          {thin ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700" title={`Margin di bawah ${THIN_MARGIN_PCT}%: dikunci`}>
                              <Lock className="h-3.5 w-3.5" /> Kunci
                            </span>
                          ) : (
                            <input
                              type="checkbox"
                              className="h-5 w-5"
                              aria-label={`Boleh dipotong: ${it.work_name}`}
                              disabled={readOnly}
                              checked={it.is_discountable}
                              onChange={(e) => void run(() => setDiscountableFlags(activeUser, header.id, new Map([[it.id, e.target.checked]])))}
                            />
                          )}
                        </td>
                        <td className="px-2 py-1.5 font-medium text-slate-900">{it.work_name || '(tanpa nama)'}</td>
                        <td className="px-2 py-1.5 text-xs text-slate-500">{phaseName(it.progress_master_id)}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{rp(s.calc.totalRab)}</td>
                        <td className={`px-2 py-1.5 text-right tabular-nums font-semibold ${thin ? 'text-red-700' : 'text-emerald-700'}`}>
                          {rp(s.calc.margin)} · {pct(s.calc.marginPct)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
