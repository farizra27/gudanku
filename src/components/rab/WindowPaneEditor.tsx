'use client';

/** 28 Des: atur jendela kustom per kaca: ukuran, jenis bukaan, arah, tambah & hapus kaca. */
import React, { useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, PanelBottom, PanelTop, Trash2 } from 'lucide-react';
import type { PaneKind, RabOpeningType } from '@/types/rab';
import { addFullRow, addPane, PANE_LABEL, PANE_MAX, paneHasDir, paneHasHand, paneRects, patchPane, removePane, setPaneSize, type PaneSide } from '@/lib/rab/rabWindowPanes';
import { DraftNumber } from './RabUi';
import { PaneFace } from './PaneFace';

const sel = 'h-9 w-full rounded-control border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 disabled:bg-slate-50';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const btn = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-control border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0';
const SIDES: { s: PaneSide; l: string; i: React.ReactNode }[] = [
  { s: 'KIRI', l: 'Kiri', i: <ArrowLeft /> },
  { s: 'KANAN', l: 'Kanan', i: <ArrowRight /> },
  { s: 'ATAS', l: 'Atas', i: <ArrowUp /> },
  { s: 'BAWAH', l: 'Bawah', i: <ArrowDown /> },
];

export function WindowPaneEditor({ t, put, readOnly }: { t: RabOpeningType; put: (p: Partial<RabOpeningType>) => void; readOnly: boolean }) {
  const [key, setKey] = useState('');
  const rects = paneRects(t);
  const q = rects.find((x) => x.path.join('.') === key) ?? rects[0];
  const path = q.path;
  const full = readOnly || rects.length >= PANE_MAX;
  const pick = (p: number[]) => setKey(p.join('.'));
  const add = (r: Partial<RabOpeningType> & { path: number[] }) => {
    const { path: np, ...rest } = r;
    put(rest);
    pick(np);
  };
  const size = (d: 'X' | 'Z', v: number) => v > 0 && put(setPaneSize(t, path, d, v / 100));
  const n = rects.indexOf(q) + 1;
  return (
    <div className="flex flex-col gap-2.5 rounded-control border border-slate-200 bg-white p-2.5" data-testid="pane-editor">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-bold text-slate-900">Susunan kaca ({rects.length})</span>
        <span className="text-xs text-slate-500">Dilihat dari dalam ruangan</span>
      </div>
      <PaneFace t={t} sel={path.join('.')} onPick={pick} sizes className="mx-auto max-h-64 w-full max-w-sm" />
      <p className="text-xs text-slate-500">Klik salah satu kaca untuk mengaturnya.</p>
      <div className="grid grid-cols-2 gap-2">
        <span className="col-span-2 text-xs font-bold text-slate-900" data-testid="pane-title">
          Kaca {n} dari {rects.length}
        </span>
        <label className={lbl}>
          Lebar kaca (cm)
          <DraftNumber value={Math.round((q.x1 - q.x0) * 1000) / 10} decimals={1} disabled={readOnly} aria-label="Lebar kaca (cm)" data-testid="pane-w" onCommit={(v) => size('X', v)} className={`${sel} text-right tabular-nums`} />
        </label>
        <label className={lbl}>
          Tinggi kaca (cm)
          <DraftNumber value={Math.round((q.z1 - q.z0) * 1000) / 10} decimals={1} disabled={readOnly} aria-label="Tinggi kaca (cm)" data-testid="pane-h" onCommit={(v) => size('Z', v)} className={`${sel} text-right tabular-nums`} />
        </label>
        <label className={`${lbl} col-span-2`}>
          Jenis bukaan
          <select className={sel} disabled={readOnly} value={q.v} data-testid="pane-kind" onChange={(e) => put({ panes: patchPane(t, path, { v: e.target.value as PaneKind }) })}>
            {Object.entries(PANE_LABEL).map(([k, s]) => (
              <option key={k} value={k}>
                {s}
              </option>
            ))}
          </select>
        </label>
        {paneHasHand(q.v) && (
          <label className={lbl}>
            {q.v === 'GESER' ? 'Geser ke' : q.v === 'LIPAT' ? 'Melipat ke' : 'Engsel di'}
            <select className={sel} disabled={readOnly} value={q.p.hand ?? 'LEFT'} data-testid="pane-hand" onChange={(e) => put({ panes: patchPane(t, path, { hand: e.target.value as 'LEFT' | 'RIGHT' }) })}>
              <option value="LEFT">Kiri</option>
              <option value="RIGHT">Kanan</option>
            </select>
          </label>
        )}
        {paneHasDir(q.v) && (
          <label className={lbl}>
            Membuka ke
            <select className={sel} disabled={readOnly} value={q.p.dir ?? 'OUT'} data-testid="pane-dir" onChange={(e) => put({ panes: patchPane(t, path, { dir: e.target.value as 'IN' | 'OUT' }) })}>
              <option value="OUT">Luar</option>
              <option value="IN">Dalam</option>
            </select>
          </label>
        )}
        {q.v === 'GESER' && !q.run && <p className="col-span-2 text-xs text-amber-700">Belum ada kaca di sisi itu, jadi kaca ini tidak punya ruang geser. Ganti arahnya atau tambah kaca di sebelahnya.</p>}
      </div>
      {!readOnly && (
        <>
          <span className="text-xs font-semibold text-slate-600">Tambah kaca di sebelah kaca ini</span>
          <div className="grid grid-cols-4 gap-1.5">
            {SIDES.map(({ s, l, i }) => (
              <button key={s} type="button" className={btn} disabled={full} onClick={() => add(addPane(t, path, s))} aria-label={`Tambah kaca di ${l.toLowerCase()}`} data-testid={`pane-add-${s}`}>
                {i} {l}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" className={btn} disabled={full} onClick={() => add(addFullRow(t, 'ATAS'))} data-testid="pane-row-ATAS">
              <PanelTop /> Baris penuh atas
            </button>
            <button type="button" className={btn} disabled={full} onClick={() => add(addFullRow(t, 'BAWAH'))} data-testid="pane-row-BAWAH">
              <PanelBottom /> Baris penuh bawah
            </button>
          </div>
          <button
            type="button"
            className={`${btn} text-red-700 hover:bg-red-50`}
            disabled={rects.length < 2}
            onClick={() => {
              put(removePane(t, path));
              setKey('');
            }}
            data-testid="pane-del"
          >
            <Trash2 /> Hapus kaca ini
          </button>
        </>
      )}
    </div>
  );
}
