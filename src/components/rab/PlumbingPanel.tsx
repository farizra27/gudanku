'use client';

/**
 * RaB.Ku Tahap 7: tab "Pemipaan dan Sanitasi" di Editor DWG.
 * Pilih titik sanitasi atau jalur pipa lalu klik di denah; ringkasan panjang & jumlah dihitung otomatis
 * dan masuk ke Saran RAB (bagian Sanitasi & Plumbing).
 */
import React from 'react';
import { Trash2 } from 'lucide-react';
import {
  PIPE_COLOR,
  PIPE_DEFAULT_DIA,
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
  /** vert: Notulen 02 Pipa Tegak (klik satu titik); tanpa vert = pipa datar (klik titik demi titik). */
  | { mode: 'pipe'; kind: RabPipeKind; dia: number; vert?: { dir: 'NAIK' | 'TURUN'; h: number } };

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
}) {
  const pl = site.plumbing || { points: [], pipes: [] };
  const sum = plumbingSummary(site);
  const set = (next: typeof pl) => onSave({ ...site, plumbing: next.points.length || next.pipes.length ? next : undefined });
  const pipeKind = tool?.mode === 'pipe' ? tool.kind : null;
  const pipeDia = tool?.mode === 'pipe' ? tool.dia : 20;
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
                <button key={k} type="button" data-testid={`plumb-pipe-${k}`} className={chip(pipeKind === k)} onClick={() => onTool(pipeKind === k ? null : { mode: 'pipe', kind: k, dia: PIPE_DEFAULT_DIA[k] })}>
                  <span className="mr-1 inline-block h-2 w-3 rounded-sm align-middle" style={{ background: PIPE_COLOR[k] }} />
                  {PIPE_LABEL[k]}
                </button>
              ))}
            </div>
            {tool?.mode === 'pipe' && (
              <div className="mt-2 flex flex-col gap-2 text-xs font-semibold text-slate-600">
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Arah pipa">
                  <button type="button" role="radio" aria-checked={!tool.vert} className={chip(!tool.vert)} data-testid="plumb-flat" onClick={() => onTool({ ...tool, vert: undefined })}>
                    Pipa datar
                  </button>
                  <button type="button" role="radio" aria-checked={!!tool.vert} className={chip(!!tool.vert)} data-testid="plumb-vert" onClick={() => onTool({ ...tool, vert: tool.vert || { dir: 'NAIK', h: 3 } })}>
                    Pipa Tegak (naik/turun)
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  Diameter (mm)
                  <DraftNumber value={pipeDia} aria-label="Diameter pipa (mm)" className="h-8 w-20 rounded-control border border-slate-200 px-2 text-sm tabular-nums" onCommit={(v) => onTool({ ...tool, dia: Math.max(10, Math.round(v)) })} />
                </div>
                {tool.vert ? (
                  <div className="flex flex-wrap items-center gap-2" data-testid="plumb-vert-opts">
                    <button type="button" className={chip(tool.vert.dir === 'NAIK')} aria-pressed={tool.vert.dir === 'NAIK'} onClick={() => onTool({ ...tool, vert: { ...tool.vert!, dir: 'NAIK' } })}>
                      Naik
                    </button>
                    <button type="button" className={chip(tool.vert.dir === 'TURUN')} aria-pressed={tool.vert.dir === 'TURUN'} onClick={() => onTool({ ...tool, vert: { ...tool.vert!, dir: 'TURUN' } })}>
                      Turun
                    </button>
                    Tinggi (m)
                    <DraftNumber value={tool.vert.h} decimals={2} aria-label="Tinggi pipa tegak (m)" className="h-8 w-20 rounded-control border border-slate-200 px-2 text-sm tabular-nums" onCommit={(v) => v > 0 && onTool({ ...tool, vert: { ...tool.vert!, h: Math.round(v * 100) / 100 } })} />
                    <span className="w-full font-normal text-slate-500">Klik satu titik di denah untuk menaruh pipa tegak. Panjangnya = tinggi yang diisi.</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={btnPrimary} disabled={draftLen < 2} data-testid="plumb-finish" onClick={onFinish}>
                      Selesai pipa
                    </button>
                    <button type="button" className={btnSecondary} onClick={onCancel}>
                      Batal
                    </button>
                    <span className="text-primary">{draftLen} titik</span>
                    <span className="w-full font-normal text-slate-500">Arah pipa terkunci kelipatan 45° dan menempel ke muka dalam dinding bila didekatkan.</span>
                  </div>
                )}
              </div>
            )}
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
            Pipa {PIPE_LABEL[p.kind].toLowerCase()} Ø{p.dia}: <b className="tabular-nums">{fmt(p.m)} m</b>
          </div>
        ))}
        {!pl.points.length && !pl.pipes.length && <div className="text-xs text-slate-500">Belum ada gambar. Saran RAB memakai taksiran kasar sampai ada titik atau pipa.</div>}
      </div>

      {[...pl.points.filter((q) => q.floor === floor).map((q) => ({ id: q.id, label: `${POINT_LABEL[q.kind]} (${fmt(q.x)}, ${fmt(q.y)})`, del: () => set({ ...pl, points: pl.points.filter((x) => x.id !== q.id) }) })),
        ...pl.pipes.filter((q) => q.floor === floor).map((q) => ({ id: q.id, label: `${q.vert ? `Pipa tegak ${q.vert.dir === 'NAIK' ? 'naik' : 'turun'}` : 'Pipa'} ${PIPE_LABEL[q.kind].toLowerCase()} Ø${q.dia} · ${fmt(pipeLen(q))} m`, del: () => set({ ...pl, pipes: pl.pipes.filter((x) => x.id !== q.id) }) }))].map((r) => (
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
