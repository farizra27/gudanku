'use client';

/**
 * RaB.Ku Tahap 7: tab "Pemipaan dan Sanitasi" di Editor DWG.
 * Pilih titik sanitasi atau jalur pipa lalu klik di denah; ringkasan panjang & jumlah dihitung otomatis
 * dan masuk ke Saran RAB (bagian Sanitasi & Plumbing).
 */
import React from 'react';
import { Trash2 } from 'lucide-react';
import {
  elevMax,
  INCH_CHIP,
  INCH_MM,
  INCH_SIZES,
  PIPE_DEFAULT_INCH,
  pipeSize,
  zAt,
  PIPE_COLOR,
  PIPE_KINDS,
  PIPE_LABEL,
  POINT_KINDS,
  POINT_LABEL,
  pipeLen,
  plumbingSummary,
} from '@/lib/rab/rabPlumbing';
import type { RabPipeKind, RabPlumbPointKind, RabSiteModel } from '@/types/rab';
import { DraftNumber, btnGhostSm, btnPrimary, btnSecondary } from './RabUi';

export type PlumbTool =
  | null
  | { mode: 'point'; kind: RabPlumbPointKind }
  /** Revisi 14 Des: ukuran inci + elevasi titik berikutnya (cm). Pipa Tegak diganti ruas naik/turun elevasi. */
  | { mode: 'pipe'; kind: RabPipeKind; dia: number; inch: string; z: number };

/** Revisi 14 Des: tampilan pemipaan — denah lantai atau tampak dari mata angin. */
export type PipeView = 'PLAN' | 'U' | 'S' | 'T' | 'B';
export const PIPE_VIEW_LABEL: Record<Exclude<PipeView, 'PLAN'>, string> = { U: 'Tampak Utara', S: 'Tampak Selatan', T: 'Tampak Timur', B: 'Tampak Barat' };

const chip = (on: boolean) =>
  `rounded-full border px-2.5 py-1 text-xs font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');

export function PlumbingSection({
  site,
  floor,
  readOnly,
  tool,
  onTool,
  draftLen,
  onFinish,
  onCancel,
  onSave,
  fade,
  onFade,
  onRise,
  lastZ,
  view,
  onView,
  floors,
  floorLabel,
  onFloor,
}: {
  site: RabSiteModel;
  floor: number;
  readOnly?: boolean;
  tool: PlumbTool;
  onTool: (t: PlumbTool) => void;
  draftLen: number;
  onFinish: () => void;
  onCancel: () => void;
  onSave: (s: RabSiteModel) => void;
  /** Notulen 02: opasitas denah saat menggambar pemipaan (0,1–1). */
  fade: number;
  onFade: (v: number) => void;
  /** Revisi 14 Des: tambah ruas naik/turun di titik terakhir draf ke elevasi alat. */
  onRise: () => void;
  /** Elevasi titik terakhir draf (cm), null = belum ada titik. */
  lastZ: number | null;
  view: PipeView;
  onView: (v: PipeView) => void;
  floors: number[];
  floorLabel: (f: number) => string;
  onFloor: (f: number) => void;
}) {
  const pl = site.plumbing || { points: [], pipes: [] };
  const sum = plumbingSummary(site);
  const set = (next: typeof pl) => onSave({ ...site, plumbing: next.points.length || next.pipes.length ? next : undefined });
  const pipeKind = tool?.mode === 'pipe' ? tool.kind : null;
  const zMax = elevMax(site, floor);
  return (
    <div className="flex flex-col gap-3" data-testid="plumbing-panel">
      {!readOnly && (
        <>
          <div>
            <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Titik sanitasi (klik di denah)</div>
            <div className="flex flex-wrap gap-1.5">
              {POINT_KINDS.map((k) => (
                <button key={k} type="button" data-testid={`plumb-point-${k}`} className={chip(tool?.mode === 'point' && tool.kind === k)} onClick={() => onTool(tool?.mode === 'point' && tool.kind === k ? null : { mode: 'point', kind: k })}>
                  {POINT_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Jalur pipa (klik titik demi titik)</div>
            <div className="flex flex-wrap gap-1.5">
              {PIPE_KINDS.map((k) => (
                <button key={k} type="button" data-testid={`plumb-pipe-${k}`} className={chip(pipeKind === k)} onClick={() => onTool(pipeKind === k ? null : { mode: 'pipe', kind: k, inch: PIPE_DEFAULT_INCH[k], dia: INCH_MM[PIPE_DEFAULT_INCH[k]], z: tool?.mode === 'pipe' ? tool.z : 0 })}>
                  <span className="mr-1 inline-block h-2 w-3 rounded-sm align-middle" style={{ background: PIPE_COLOR[k] }} />
                  {PIPE_LABEL[k]}
                </button>
              ))}
            </div>
            {tool?.mode === 'pipe' && (
              <div className="mt-2 flex flex-col gap-2 text-xs font-semibold text-slate-600">
                <div className="flex flex-col gap-1">
                  Ukuran pipa (inci)
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Ukuran pipa (inci)">
                    {INCH_SIZES.map((k) => (
                      <button key={k} type="button" role="radio" aria-checked={tool.inch === k} className={chip(tool.inch === k)} data-testid={`pipe-inch-${k}`} onClick={() => onTool({ ...tool, inch: k, dia: INCH_MM[k] })}>
                        {INCH_CHIP[k]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2" data-testid="pipe-elev">
                  Elevasi titik berikutnya (cm)
                  <DraftNumber value={tool.z} decimals={0} aria-label="Elevasi pipa (cm)" className="h-8 w-24 rounded-control border border-slate-200 px-2 text-sm tabular-nums" onCommit={(v) => onTool({ ...tool, z: Math.max(-300, Math.min(zMax, Math.round(v))) })} />
                  <span className="w-full font-normal text-slate-500">
                    Minus = di bawah lantai. Maks. {zMax} cm (tinggi dinding + ½ tinggi balok). Contoh: −30 lalu 315 → pipa tegak 345 cm.
                  </span>
                </div>
                {lastZ != null && lastZ !== tool.z && (
                  <button type="button" className={`${btnSecondary} self-start`} data-testid="pipe-rise" onClick={onRise}>
                    {tool.z > lastZ ? 'Naik' : 'Turun'} di titik terakhir: {lastZ} → {tool.z} cm ({Math.abs(tool.z - lastZ)} cm)
                  </button>
                )}
                {(
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={btnPrimary} disabled={draftLen < 2} data-testid="plumb-finish" onClick={onFinish}>
                      Selesai pipa
                    </button>
                    <button type="button" className={btnSecondary} onClick={onCancel}>
                      Batal
                    </button>
                    <span className="text-primary">{draftLen} titik</span>
                    <span className="w-full font-normal text-slate-500">Arah pipa terkunci kelipatan 45° dan menempel ke muka dalam dinding. Klik titik pipa lama untuk melanjutkan dari elevasinya; klik lagi titik terakhir setelah mengubah elevasi untuk membuat ruas naik/turun.</span>
                  </div>
                )}
              </div>
            )}
          </div>
          <div data-testid="pipe-views">
            <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Tampilan pemipaan</div>
            <div className="flex flex-wrap gap-1.5">
              {floors.map((f) => (
                <button key={f} type="button" className={chip(view === 'PLAN' && f === floor)} onClick={() => { onView('PLAN'); onFloor(f); }} data-testid={`pipe-view-floor-${f}`}>
                  Denah {floorLabel(f)}
                </button>
              ))}
              {(Object.keys(PIPE_VIEW_LABEL) as Exclude<PipeView, 'PLAN'>[]).map((v) => (
                <button key={v} type="button" className={chip(view === v)} onClick={() => onView(v)} data-testid={`pipe-view-${v}`}>
                  {PIPE_VIEW_LABEL[v]}
                </button>
              ))}
            </div>
            {view !== 'PLAN' && <p className="mt-1 text-xs text-slate-500">Seret titik pipa ke atas/bawah untuk mengubah elevasinya (kelipatan 5 cm).</p>}
          </div>
          <div>
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
              <span>
                Transparansi denah saat menggambar <span className="tabular-nums text-slate-900">{Math.round(fade * 100)}%</span>
              </span>
              <input type="range" min={10} max={100} step={5} value={Math.round(fade * 100)} onChange={(e) => onFade(Number(e.target.value) / 100)} className="accent-primary" aria-label="Transparansi denah saat menggambar pemipaan" data-testid="plumb-fade" />
            </label>
          </div>
        </>
      )}

      <div className="rounded-control border border-slate-200 bg-white p-2.5" data-testid="plumb-summary">
        <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Ringkasan (semua lantai)</div>
        <ul className="grid grid-cols-2 gap-x-3 text-sm text-slate-700">
          {POINT_KINDS.filter((k) => sum.points[k] > 0).map((k) => (
            <li key={k}>
              {POINT_LABEL[k]}: <b className="tabular-nums">{sum.points[k]}</b>
            </li>
          ))}
        </ul>
        {sum.pipes.map((p) => (
          <div key={`${p.kind}${p.dia}`} className="text-sm text-slate-700">
            Pipa {PIPE_LABEL[p.kind].toLowerCase()} {p.size}: <b className="tabular-nums">{fmt(p.m)} m</b>
          </div>
        ))}
        {sum.knees.map((k) => (
          <div key={`${k.kind}${k.size}${k.deg}`} className="text-sm text-slate-700" data-testid="plumb-knee">
            Knee {k.deg}° {PIPE_LABEL[k.kind].toLowerCase()} {k.size}: <b className="tabular-nums">{k.n} bh</b>
          </div>
        ))}
        {!pl.points.length && !pl.pipes.length && <div className="text-xs text-slate-500">Belum ada gambar. Saran RAB memakai taksiran kasar sampai ada titik atau pipa.</div>}
      </div>

      {[...pl.points.filter((q) => q.floor === floor).map((q) => ({ id: q.id, label: `${POINT_LABEL[q.kind]} (${fmt(q.x)}, ${fmt(q.y)})`, del: () => set({ ...pl, points: pl.points.filter((x) => x.id !== q.id) }) })),
        ...pl.pipes.filter((q) => q.floor === floor).map((q) => ({ id: q.id, label: `${q.vert ? `Pipa tegak ${q.vert.dir === 'NAIK' ? 'naik' : 'turun'}` : 'Pipa'} ${PIPE_LABEL[q.kind].toLowerCase()} ${pipeSize(q)} · ${fmt(pipeLen(q))} m${q.z?.length ? ` · EL ${zAt(q, 0)}→${zAt(q, q.pts.length - 1)} cm` : ''}`, del: () => set({ ...pl, pipes: pl.pipes.filter((x) => x.id !== q.id) }) }))].map((r) => (
        <div key={r.id} className="flex items-center justify-between gap-2 rounded-control bg-slate-50 px-2 py-1 text-sm" data-testid="plumb-item">
          <span className="min-w-0 truncate">{r.label}</span>
          {!readOnly && (
            <button type="button" className={btnGhostSm} aria-label="Hapus" onClick={r.del}>
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
