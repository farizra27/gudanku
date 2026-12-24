'use client';
/** Tambah pipa sendiri di denah: klik awal di pipa otomatis, lalu klik titik-titik berikutnya, sama seperti menambah dinding. */
import React from 'react';
import { X } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { houseOf } from '@/lib/rab/rabPipeRoute';
import { netColor, netInch, pipeNetOf } from '@/lib/rab/rabPipeNet';
import { INCH_LABEL } from '@/lib/rab/rabPlumbing';
import { drains, pipeNext, pipeStart, runViews, type PipeStart } from '@/lib/rab/rabPipeDrag';
import type { V3 } from '@/lib/rab/rabPipeShift';
import { DraftNumber } from './RabUi';

const SIZES = ['0.5', '0.75', '1', '1.5', '2', '3', '4'];
export interface PipeDraft {
  start: PipeStart | null;
  pts: V3[];
  inch: string;
  /** Elevasi titik berikutnya (m, mutlak). */
  z: number;
}
export const NEW_DRAFT: PipeDraft = { start: null, pts: [], inch: '0.5', z: 0 };
export const draftFrom = (site: RabSiteModel, start: PipeStart): PipeDraft => ({ start, pts: [], z: start.at[2], inch: start.kind === 'BERSIH' ? (Number(start.inch) > Number(netInch(site).BRANCH) ? netInch(site).BRANCH : start.inch) : start.inch });
const lastOf = (d: PipeDraft): V3 | null => d.pts.at(-1) ?? d.start?.at ?? null;
/** Semua titik, termasuk pipa tegak bila elevasinya diganti sesudah titik terakhir. */
export const draftPts = (d: PipeDraft): V3[] => {
  const l = lastOf(d);
  return l && Math.abs(d.z - l[2]) > 0.004 ? [...d.pts, [l[0], l[1], d.z]] : d.pts;
};
const lenOf = (d: PipeDraft) => {
  const l = d.start ? [d.start.at, ...draftPts(d)] : [];
  return l.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1], p[2] - l[i - 1][2]) : 0), 0);
};
const m2 = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function PipeAddLayer({ site, floor, ground, draft, toWorld, k, onDraft, onDone, onError }: { site: RabSiteModel; floor: number; ground: boolean; draft: PipeDraft; toWorld: (cx: number, cy: number) => { x: number; y: number }; k: number; onDraft: (d: PipeDraft) => void; onDone: (d: PipeDraft) => void; onError: (t: string) => void }) {
  const [cur, setCur] = React.useState<Pt | null>(null);
  const net = pipeNetOf(site);
  const views = React.useMemo(() => runViews(net, floor, ground), [net, floor, ground]);
  const last = lastOf(draft);
  const tol = 0.05 * k;
  const aim = !draft.start && cur ? pipeStart(site, views, floor, ground, cur, Math.max(0.15, 0.12 * k)) : null;
  const next = last && cur ? pipeNext(site, last, draft.inch, floor, cur, tol) : null;
  const color = netColor((draft.start ?? aim)?.kind ?? 'BERSIH');
  const click = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    onError('');
    const w = toWorld(e.clientX, e.clientY);
    if (!draft.start) {
      const s = pipeStart(site, views, floor, ground, [w.x, w.y], Math.max(e.pointerType === 'touch' ? 0.35 : 0.15, 0.12 * k));
      return s ? onDraft(draftFrom(site, s)) : onError('Awal pipa harus di pipa otomatis. Klik tepat di pipanya.');
    }
    const l = lastOf(draft)!;
    const { p } = pipeNext(site, l, draft.inch, floor, [w.x, w.y], tol);
    // Klik lagi di titik terakhir = selesai.
    if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 0.04) return void (draftPts(draft).length && onDone(draft));
    onDraft({ ...draft, pts: [...draftPts(draft), [p[0], p[1], draft.z]] });
  };
  const line = draft.start ? [draft.start.at, ...draft.pts] : [];
  return (
    <g data-testid="pipe-add-layer">
      <rect x={-1000} y={-1000} width={2000} height={2000} fill="transparent" className="cursor-crosshair" data-testid="pipe-add-catch" onPointerMove={(e) => {
        const w = toWorld(e.clientX, e.clientY);
        setCur([w.x, w.y]);
      }} onPointerLeave={() => setCur(null)} onPointerDown={click} onContextMenu={(e) => {
        e.preventDefault();
        if (draftPts(draft).length) onDone(draft);
      }} />
      <g pointerEvents="none">
        {!draft.start && views.filter((v) => !v.run.lock && v.run.net !== 'ANGIN').map((v) => (v.run.ax === 2 ? <circle key={v.run.id} cx={v.a[0]} cy={v.a[1]} r={0.08} fill="#facc15" fillOpacity={0.35} /> : <line key={v.run.id} x1={v.a[0]} y1={v.a[1]} x2={v.b[0]} y2={v.b[1]} stroke="#facc15" strokeOpacity={0.4} strokeWidth={0.12} strokeLinecap="round" />))}
        {line.slice(1).map((q, i) => <line key={i} x1={line[i][0]} y1={line[i][1]} x2={q[0]} y2={q[1]} stroke={color} strokeWidth={0.045 * k} strokeLinecap="round" />)}
        {line.map((q, i) => <circle key={i} cx={q[0]} cy={q[1]} r={0.06 * k} fill={i ? '#fff' : '#facc15'} stroke={color} strokeWidth={0.02 * k} />)}
        {aim && <circle cx={aim.at[0]} cy={aim.at[1]} r={0.09 * k} fill="#facc15" stroke="#854d0e" strokeWidth={0.02 * k} data-testid="pipe-add-aim" />}
        {last && next && (
          <>
            <line x1={last[0]} y1={last[1]} x2={next.p[0]} y2={next.p[1]} stroke={color} strokeWidth={0.035 * k} strokeDasharray={`${0.08 * k} ${0.05 * k}`} />
            <circle cx={next.p[0]} cy={next.p[1]} r={0.05 * k} fill={color} />
            <text x={next.p[0]} y={next.p[1] - 0.16 * k} fontSize={0.14 * k} fontWeight={700} textAnchor="middle" fill="#0369a1" stroke="#fff" strokeWidth={0.04 * k} paintOrder="stroke" data-testid="pipe-add-hint">
              {Math.hypot(next.p[0] - last[0], next.p[1] - last[1]) < 0.04 ? 'Klik: selesai' : `${m2(Math.hypot(next.p[0] - last[0], next.p[1] - last[1]))} m${next.hint ? ` · ${next.hint}` : ''}`}
            </text>
          </>
        )}
      </g>
    </g>
  );
}

export function PipeAddCard({ site, floor, ground, draft, error, onDraft, onDone, onClose }: { site: RabSiteModel; floor: number; ground: boolean; draft: PipeDraft; error: string; onDraft: (d: PipeDraft) => void; onDone: (d: PipeDraft) => void; onClose: () => void }) {
  const base = ground ? 0 : (houseOf(site).base.get(floor) ?? 0);
  const { start } = draft;
  const fld = 'h-11 rounded-control border border-slate-200 bg-slate-50 px-2 text-sm font-semibold text-slate-900';
  const setZ = (cm: number) => {
    const z = Math.round((base + cm / 100) * 1000) / 1000;
    // Awal di pipa tegak: elevasinya langsung mengikuti letak sambungannya.
    if (start?.z && !draft.pts.length && z >= start.z[0] && z <= start.z[1]) return onDraft({ ...draft, z, start: { ...start, at: [start.at[0], start.at[1], z] } });
    onDraft({ ...draft, z });
  };
  const btn = 'min-h-[36px] rounded-control border px-3 text-xs font-semibold disabled:opacity-50';
  return (
    <div className="absolute left-1/2 top-3 z-30 sm:bottom-4 sm:top-auto flex w-max max-w-[min(44rem,94%)] -translate-x-1/2 flex-col gap-2 rounded-card border border-yellow-400 bg-white px-3 py-2 text-xs text-slate-800 shadow-md" data-testid="pipe-add-card" data-sheet-keep>
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <b>Tambah pipa</b> · {!start ? 'Klik pipa otomatis (disorot kuning) sebagai awal pipa baru.' : draft.pts.length ? 'Klik titik berikutnya, atau klik titik terakhir untuk selesai.' : 'Klik titik berikutnya. Pipa selalu siku.'}
        </span>
        <button type="button" aria-label="Batal tambah pipa" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} data-testid="pipe-add-cancel">
          <X size={16} />
        </button>
      </div>
      {start && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 font-semibold text-slate-600">
            Ukuran
            <select className={fld} value={draft.inch} onChange={(e) => onDraft({ ...draft, inch: e.target.value })} data-testid="pipe-add-inch">
              {SIZES.map((s) => (
                <option key={s} value={s}>
                  {INCH_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-semibold text-slate-600">
            Elevasi dari {ground ? 'muka tanah' : 'lantai'} (cm)
            <DraftNumber value={Math.round((draft.z - base) * 1000) / 10} decimals={1} allowNegative onCommit={setZ} className={`${fld} w-32 text-right`} aria-label="Elevasi titik berikutnya (cm)" data-testid="pipe-add-z" />
          </label>
          <span className="flex min-h-[36px] items-center font-semibold tabular-nums text-slate-900" data-testid="pipe-add-len">
            {m2(lenOf(draft))} m
          </span>
          <span className="flex-1" />
          <button type="button" className={`${btn} border-slate-300 bg-white text-slate-700`} onClick={() => onDraft(draft.pts.length ? { ...draft, pts: draft.pts.slice(0, -1), z: (draft.pts.at(-2) ?? start.at)[2] } : NEW_DRAFT)} data-testid="pipe-add-undo">
            Mundur satu titik
          </button>
          <button type="button" className={`${btn} border-primary bg-primary text-slate-900`} disabled={!draftPts(draft).length} onClick={() => onDone(draft)} data-testid="pipe-add-done">
            Selesai
          </button>
        </div>
      )}
      {start && Number(draft.inch) > Number(start.inch) && <p className="text-slate-600">Pipa yang ditempeli ikut dibesarkan menjadi {INCH_LABEL[draft.inch]}.</p>}
      {start && drains(start.net) && <p className="text-slate-600">Pipa buangan: airnya mengalir dari ujung baru menuju pipa yang ditempeli.</p>}
      {error && (
        <p role="alert" className="rounded-control bg-red-50 px-2 py-1.5 font-semibold text-red-700" data-testid="pipe-add-error">
          {error}
        </p>
      )}
    </div>
  );
}
