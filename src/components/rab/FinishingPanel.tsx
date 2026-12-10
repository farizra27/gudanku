'use client';

/**
 * Revisi 10 Des malam (Grup 6): tab Finishing di Editor DWG — railing tepi void & Sisi Terbuka.
 * Pilihan: guardrail (tinggi), parapet (L × T), kaca (tebal mm + tinggi). Bisa digeser & dipendekkan seperti pintu.
 */
import React from 'react';
import { ChevronLeft, ChevronRight, Plus, RotateCw, Trash2 } from 'lucide-react';
import { FURNITURE_KINDS, FURNITURE_LABEL, furnSize } from '@/lib/rab/rabFurniture';
import { rabUid } from '@/lib/rab/rabStore';
import { FINISH_LABEL, defaultFinish, finishEdges, finishSpan, setFinish, type FinishEdge } from '@/lib/rab/rabFinishing';
import type { EdgeFinishKind, FurnitureKind, MasterFinishingAsset, RabEdgeFinish, RabFurniture, RabSiteModel } from '@/types/rab';
import { DraftNumber } from './RabUi';

const field =
  'h-8 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-xs tabular-nums text-slate-900 focus:border-primary focus:outline-none disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-[0.6875rem] font-semibold text-slate-600';
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

export function FinishingSection({ site, floor, readOnly, onSave, selKey, onSel, anchor, assets = [] }: { site: RabSiteModel; floor: number; readOnly: boolean; onSave: (s: RabSiteModel) => void; selKey?: string | null; onSel?: (k: string | null) => void; anchor?: { x: number; y: number }; assets?: MasterFinishingAsset[] }) {
  const edges = finishEdges(site, floor);
  const step = Math.max(1, Math.round(Number(site.opening_step_cm) || 10)) / 100;
  const put = (e: FinishEdge, f: RabEdgeFinish | undefined) => onSave({ ...site, rooms: site.rooms.map((r) => (r.id === e.room.id ? setFinish(r, e.ref, f) : r)) });
  const keyOf = (e: FinishEdge) => `${e.ref.room_id}|${e.ref.src}|${e.ref.vid || ''}|${e.ref.idx}`;
  const groups: [string, FinishEdge[]][] = [
    ['Sisi Terbuka', edges.filter((e) => e.ref.src === 'SIDE')],
    ['Tepi void', edges.filter((e) => e.ref.src !== 'SIDE')],
  ];
  const furn = (site.furniture || []).filter((f) => (f.floor ?? 1) === floor);
  const setF = (id: string, p: Partial<RabFurniture>) => onSave({ ...site, furniture: (site.furniture || []).map((f) => (f.id === id ? { ...f, ...p } : f)) });
  const addF = (kindRaw: string) => {
    const n = furn.length;
    const [kind, asset_id] = kindRaw.startsWith('ASET:') ? (['ASET', kindRaw.slice(5)] as const) : ([kindRaw as FurnitureKind, undefined] as const);
    const f: RabFurniture = { id: rabUid(), kind, ...(asset_id ? { asset_id } : {}), floor, x: Math.round(((anchor?.x ?? 1) + 0.6 + (n % 4) * 0.4) * 100) / 100, y: Math.round(((anchor?.y ?? 1) + 0.6 + (n % 4) * 0.4) * 100) / 100 };
    onSave({ ...site, furniture: [...(site.furniture || []), f] });
    onSel?.(`F|${f.id}`);
  };
  const [addKind, setAddKind] = React.useState<string>('MEJA_BETON');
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

      <div className="flex flex-col gap-2" data-testid="furniture-section">
        <span className="text-sm font-bold text-slate-900">
          Furnitur &amp; Meja Beton <span className="text-xs font-semibold text-slate-500">· {furn.length}</span>
        </span>
        <p className="text-xs text-slate-500">Geser di kanvas atau isi X/Y. Meja beton dan dinding meja beton ikut RAB; furnitur lain hanya gambar.</p>
        {!readOnly && (
          <div className="flex gap-1.5">
            <select className={field} value={addKind} onChange={(e) => setAddKind(e.target.value)} aria-label="Jenis furnitur" data-testid="furn-kind">
              {FURNITURE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {FURNITURE_LABEL[k]}
                </option>
              ))}
              {assets.map((a) => (
                <option key={a.asset_id} value={`ASET:${a.asset_id}`}>
                  Aset: {a.name}
                </option>
              ))}
            </select>
            <button type="button" className="inline-flex h-8 shrink-0 items-center gap-1 rounded-control border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 [&_svg]:h-3.5 [&_svg]:w-3.5" onClick={() => addF(addKind)} data-testid="furn-add">
              <Plus /> Tambah
            </button>
          </div>
        )}
        {furn.some((f) => f.kind === 'MEJA_BETON') && !readOnly && (
          <button type="button" className="self-start text-xs font-semibold text-sky-700 underline" onClick={() => addF('DINDING_MEJA')} data-testid="furn-add-wall">
            + Tambah Dinding Meja Beton
          </button>
        )}
        {furn.map((f) => {
          const { w, l } = furnSize(f);
          const k = `F|${f.id}`;
          return (
            <div key={f.id} className={`flex flex-col gap-2 rounded-card border-[1.5px] p-2.5 ${selKey === k ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200 bg-white'}`} data-testid="furn-card" onClick={() => onSel?.(k)}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">{f.kind === 'ASET' ? `Aset: ${assets.find((a) => a.asset_id === f.asset_id)?.name || '(terhapus)'}` : FURNITURE_LABEL[f.kind]}</span>
                {!readOnly && (
                  <span className="flex gap-1">
                    <button type="button" className="grid h-7 w-7 place-items-center rounded-control border border-slate-200 text-slate-600" aria-label="Putar 90°" onClick={() => setF(f.id, { rot: (((Number(f.rot) || 0) + 90) % 360) || undefined })}>
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" className="grid h-7 w-7 place-items-center rounded-control border border-slate-200 text-slate-500 hover:text-red-600" aria-label={`Hapus ${FURNITURE_LABEL[f.kind]}`} onClick={() => onSave({ ...site, furniture: (site.furniture || []).filter((x) => x.id !== f.id) })}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className={lbl}>
                  X (m)
                  <DraftNumber value={f.x} decimals={2} disabled={readOnly} onCommit={(v) => setF(f.id, { x: v })} className={`${field} text-right`} aria-label="X furnitur" />
                </label>
                <label className={lbl}>
                  Y (m)
                  <DraftNumber value={f.y} decimals={2} disabled={readOnly} onCommit={(v) => setF(f.id, { y: v })} className={`${field} text-right`} aria-label="Y furnitur" />
                </label>
                <label className={lbl}>
                  Putar (°)
                  <DraftNumber value={Number(f.rot) || 0} decimals={1} disabled={readOnly} onCommit={(v) => setF(f.id, { rot: ((v % 360) + 360) % 360 || undefined })} className={`${field} text-right`} aria-label="Putar furnitur" />
                </label>
                <label className={lbl}>
                  P (cm)
                  <DraftNumber value={Math.round(w * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && setF(f.id, { w: v / 100 })} className={`${field} text-right`} aria-label="P furnitur" />
                </label>
                <label className={lbl}>
                  L (cm)
                  <DraftNumber value={Math.round(l * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && setF(f.id, { l: v / 100 })} className={`${field} text-right`} aria-label="L furnitur" />
                </label>
                {f.kind === 'MEJA_BETON' && (
                  <label className={lbl}>
                    T (cm)
                    <DraftNumber value={Math.round((f.t ?? 0.08) * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && setF(f.id, { t: v / 100 })} className={`${field} text-right`} aria-label="T meja beton" />
                  </label>
                )}
                {f.kind === 'DINDING_MEJA' && (
                  <label className={lbl}>
                    Tinggi (cm)
                    <DraftNumber value={Math.round((f.h ?? 0.85) * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && setF(f.id, { h: v / 100 })} className={`${field} text-right`} aria-label="Tinggi dinding meja" />
                  </label>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
