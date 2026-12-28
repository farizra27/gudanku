'use client';

/** 28 Des: bentuk bebas rangka Desainer Panel: bentuk cepat, tambah/hapus dots, dan letak dot. Dots di gambarnya memakai GrooveDots. */
import React from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { DOTS_MAX } from '@/lib/rab/rabGroove';
import { DraftNumber } from './RabUi';

export type Dot = { x: number; z: number };
export const BOX: readonly Dot[] = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 1 }];
/** Sisi atas melengkung: z di x (0..1). */
const arc = (z: (x: number) => number): Dot[] => [BOX[0], BOX[1], ...Array.from({ length: 13 }, (_, i) => 1 - i / 12).map((x) => ({ x, z: z(x) }))];
const SHAPES: { id: string; label: string; pts: readonly Dot[] }[] = [
  { id: 'MIRING_KANAN', label: 'Miring, tinggi di kanan', pts: [BOX[0], BOX[1], BOX[2], { x: 0, z: 0.75 }] },
  { id: 'MIRING_KIRI', label: 'Miring, tinggi di kiri', pts: [BOX[0], BOX[1], { x: 1, z: 0.75 }, BOX[3]] },
  { id: 'PUNCAK', label: 'Puncak di tengah', pts: [BOX[0], BOX[1], { x: 1, z: 0.78 }, { x: 0.5, z: 1 }, { x: 0, z: 0.78 }] },
  { id: 'LENGKUNG', label: 'Lengkung naik di tengah', pts: arc((x) => 0.78 + 0.22 * Math.sin(Math.PI * x)) },
  { id: 'CEKUNG', label: 'Lengkung turun di tengah', pts: arc((x) => 1 - 0.22 * Math.sin(Math.PI * x)) },
];
const sel = 'h-9 w-full rounded-control border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const btn = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-control border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0';

export function FrameTools({ pts, W, H, at, bad, onAt, onChange }: { pts: readonly Dot[]; W: number; H: number; at: number; /** Bentuk terakhir ditolak. */ bad: boolean; onAt: (i: number) => void; onChange: (pts: readonly Dot[] | undefined) => void }) {
  const i = Math.min(at, pts.length - 1);
  const p = pts[i];
  const c01 = (v: number) => Math.max(0, Math.min(1, v));
  const setAt = (v: Partial<Dot>) => onChange(pts.map((q, k) => (k === i ? { ...q, ...v } : q)));
  const add = () => {
    const q = pts[(i + 1) % pts.length];
    onChange([...pts.slice(0, i + 1), { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }, ...pts.slice(i + 1)]);
    onAt(i + 1);
  };
  const field = (label: string, v: number, id: string, set: (v: number) => void) => (
    <label className={lbl}>
      {label}
      <DraftNumber value={Math.round(v * 1000) / 10} decimals={1} aria-label={label} data-testid={`frame-${id}`} onCommit={(n) => set(n / 100)} className={`${sel} text-right tabular-nums`} />
    </label>
  );
  return (
    <div className="grid grid-cols-2 gap-2" data-testid="frame-tools">
      <p className="col-span-2 text-xs text-slate-500">Seret dots di sudut rangka. Seret titik kecil di tengah sisi untuk menambah dot. Dots menempel saat lurus tegak atau mendatar.</p>
      <label className={`${lbl} col-span-2`}>
        Bentuk cepat
        <select className={sel} value="" data-testid="frame-shape" onChange={(e) => { onChange(SHAPES.find((s) => s.id === e.target.value)?.pts); onAt(0); }}>
          <option value="">Pilih bentuk sisi atas</option>
          {SHAPES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className={btn} disabled={pts.length >= DOTS_MAX} onClick={add} data-testid="frame-add">
        <Plus /> Tambah dot
      </button>
      <button type="button" className={btn} disabled={pts.length <= 3} onClick={() => { onChange(pts.filter((_, k) => k !== i)); onAt(Math.max(0, i - 1)); }} data-testid="frame-del">
        <Trash2 /> Hapus dot
      </button>
      {field('Dot dari kiri (cm)', p.x * W, 'x', (v) => setAt({ x: c01(v / W) }))}
      {field('Dot dari bawah (cm)', p.z * H, 'z', (v) => setAt({ z: c01(v / H) }))}
      <button type="button" className={`${btn} col-span-2`} onClick={() => { onChange(undefined); onAt(0); }} data-testid="frame-reset">
        <RotateCcw /> Kembali ke kotak
      </button>
      <p className={`col-span-2 text-xs ${bad ? 'font-semibold text-red-700' : 'sr-only'}`} role="status">
        {bad ? 'Bentuk itu tidak dipakai: garisnya bersilangan atau terlalu sempit untuk rangkanya.' : ''}
      </p>
    </div>
  );
}
