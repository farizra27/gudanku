'use client';

/**
 * Revisi 10 Des malam (Grup 6): tab Finishing di Editor DWG — railing tepi void & Sisi Terbuka.
 * Pilihan: guardrail (tinggi), parapet (L × T), kaca (tebal mm + tinggi). Bisa digeser & dipendekkan seperti pintu.
 */
import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { FINISH_LABEL, defaultFinish, finishEdges, finishSpan, setFinish, type FinishEdge } from '@/lib/rab/rabFinishing';
import type { EdgeFinishKind, RabEdgeFinish, RabSiteModel } from '@/types/rab';
import { DraftNumber } from './RabUi';

const field =
  'h-8 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-xs tabular-nums text-slate-900 focus:border-primary focus:outline-none disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-[0.6875rem] font-semibold text-slate-600';
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

export function FinishingSection({ site, floor, readOnly, onSave, selKey, onSel }: { site: RabSiteModel; floor: number; readOnly: boolean; onSave: (s: RabSiteModel) => void; selKey?: string | null; onSel?: (k: string | null) => void }) {
  const edges = finishEdges(site, floor);
  const step = Math.max(1, Math.round(Number(site.opening_step_cm) || 10)) / 100;
  const put = (e: FinishEdge, f: RabEdgeFinish | undefined) => onSave({ ...site, rooms: site.rooms.map((r) => (r.id === e.room.id ? setFinish(r, e.ref, f) : r)) });
  const keyOf = (e: FinishEdge) => `${e.ref.room_id}|${e.ref.src}|${e.ref.vid || ''}|${e.ref.idx}`;
  const groups: [string, FinishEdge[]][] = [
    ['Sisi Terbuka', edges.filter((e) => e.ref.src === 'SIDE')],
    ['Tepi void', edges.filter((e) => e.ref.src !== 'SIDE')],
  ];
  return (
    <div className="flex flex-col gap-3" data-testid="finishing-section">
      <p className="text-xs text-slate-500">
        Railing untuk tepi void dan Sisi Terbuka. Sisi Terbuka dipilih di form Ruangan (Penempatan Dinding). Void dibuat di Dak Ruangan. Masuk RAB di bagian Railing, Parapet & Kaca.
      </p>
      {groups.map(([title, list]) => (
        <div key={title} className="flex flex-col gap-2">
          <span className="text-sm font-bold text-slate-900">
            {title} <span className="text-xs font-semibold text-slate-500">· {list.length}</span>
          </span>
          {!list.length && (
            <span className="text-xs text-slate-500">
              {title === 'Sisi Terbuka' ? 'Belum ada. Pilih "Sisi Terbuka" di Penempatan Dinding ruangan.' : 'Belum ada void di lantai ini.'}
            </span>
          )}
          {list.map((e) => {
            const f = e.fin;
            const k = keyOf(e);
            const sp = f ? finishSpan(e, f) : null;
            const patch = (p: Partial<RabEdgeFinish>) => f && put(e, { ...f, ...p });
            return (
              <div
                key={k}
                className={`flex flex-col gap-2 rounded-card border-[1.5px] p-2.5 ${selKey === k ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200 bg-white'}`}
                data-testid="finish-card"
                onClick={() => onSel?.(k)}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{e.label}</span>
                  <span className="shrink-0 text-xs text-slate-500">{fmt(e.L)} m</span>
                </div>
                <select
                  className={field}
                  disabled={readOnly}
                  value={f?.kind || ''}
                  aria-label={`Jenis finishing ${e.label}`}
                  data-testid="finish-kind"
                  onChange={(ev) => {
                    const v = ev.target.value as EdgeFinishKind | '';
                    if (!v) put(e, e.ref.src === 'SIDE' ? defaultFinish('GUARDRAIL') : undefined);
                    else put(e, { ...defaultFinish(v), from: f?.from, len: f?.len });
                  }}
                >
                  {e.ref.src !== 'SIDE' && <option value="">Tanpa railing</option>}
                  {(Object.keys(FINISH_LABEL) as EdgeFinishKind[]).map((x) => (
                    <option key={x} value={x}>
                      {FINISH_LABEL[x]}
                    </option>
                  ))}
                </select>
                {f && (
                  <div className="grid grid-cols-2 gap-2">
                    {f.kind === 'PARAPET' && (
                      <label className={lbl}>
                        Lebar L (cm)
                        <DraftNumber value={Math.round((f.w ?? 0.15) * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && patch({ w: v / 100 })} className={`${field} text-right`} aria-label="Lebar parapet" />
                      </label>
                    )}
                    <label className={lbl}>
                      {f.kind === 'PARAPET' ? 'Tinggi T (cm)' : 'Tinggi (cm)'}
                      <DraftNumber value={Math.round((f.h ?? 1) * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && patch({ h: v / 100 })} className={`${field} text-right`} aria-label="Tinggi finishing" />
                    </label>
                    {f.kind === 'KACA' && (
                      <label className={lbl}>
                        Tebal kaca (mm)
                        <DraftNumber value={f.mm ?? 10} disabled={readOnly} onCommit={(v) => v > 0 && patch({ mm: Math.round(v) })} className={`${field} text-right`} aria-label="Tebal kaca" />
                      </label>
                    )}
                    <label className={lbl}>
                      Geser dari awal (m)
                      <span className="flex items-center gap-1">
                        <button type="button" disabled={readOnly} className="grid h-8 w-7 shrink-0 place-items-center rounded-control border border-slate-200" aria-label="Geser mundur" onClick={() => patch({ from: Math.max(0, Math.round(((f.from || 0) - step) * 100) / 100) || undefined })}>
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <DraftNumber value={f.from ?? 0} decimals={2} disabled={readOnly} onCommit={(v) => patch({ from: v > 0 ? Math.min(v, e.L) : undefined })} className={`${field} text-right`} aria-label="Geser finishing" />
                        <button type="button" disabled={readOnly} className="grid h-8 w-7 shrink-0 place-items-center rounded-control border border-slate-200" aria-label="Geser maju" onClick={() => patch({ from: Math.min(e.L, Math.round(((f.from || 0) + step) * 100) / 100) })}>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    </label>
                    <label className={lbl}>
                      Panjang (m)
                      <DraftNumber value={sp ? Math.round(sp.len * 100) / 100 : e.L} decimals={2} disabled={readOnly} onCommit={(v) => patch({ len: v > 0 && v < e.L - (f.from || 0) - 0.005 ? v : undefined })} className={`${field} text-right`} aria-label="Panjang finishing" />
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
