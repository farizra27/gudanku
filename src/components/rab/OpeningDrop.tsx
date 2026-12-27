'use client';

/**
 * Seret kartu Bukaan & Pagar ke dinding di denah 2D atau 3D: pegangan di kartu, pratinjau di denah, dan label sasaran.
 */
import React from 'react';
import { GripVertical } from 'lucide-react';
import type { RabOpeningType } from '@/types/rab';
import type { OpeningSpot } from '@/lib/rab/rabOpeningDrop';
import { OpeningThumb } from './CardThumbs';
import { PaletteItem, usePaletteDrag, type PlanPoint, type ToPlan } from './PaletteDrag';

export interface OpeningDrag {
  toPlan?: ToPlan;
  disabled?: boolean;
  /** Tipe yang menunggu klik dinding (ketuk pegangannya). */
  pick: string | null;
  onPick: (id: string | null) => void;
  onAim: (typeId: string, p: PlanPoint | null) => void;
  onDrop: (typeId: string, p: PlanPoint) => void;
}

const dragOf = (t: RabOpeningType, d: OpeningDrag) => ({
  toPlan: d.toPlan,
  disabled: d.disabled,
  above: true,
  preview: <OpeningThumb t={t} />,
  onAim: (p: PlanPoint | null) => d.onAim(t.id, p),
  onDrop: (p: PlanPoint) => d.onDrop(t.id, p),
});

/** Pegangan titik-titik: seret dengan mouse atau jari; ketuk = lalu ketuk dindingnya. */
export function OpeningGrip({ t, drag }: { t: RabOpeningType; drag: OpeningDrag }) {
  const on = drag.pick === t.id;
  return (
    <PaletteItem
      {...dragOf(t, drag)}
      testId="opening-grip"
      title={`Seret ${t.code} ke dinding, atau klik di sini lalu klik dindingnya`}
      className={`grid h-11 w-8 shrink-0 cursor-grab place-items-center rounded-control border disabled:cursor-not-allowed disabled:opacity-50 ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
      onTap={() => drag.onPick(on ? null : t.id)}
    >
      <span className="sr-only">Pasang {t.code} di dinding</span>
      <GripVertical className="h-4 w-4" />
    </PaletteItem>
  );
}

/** Badan kartu: bisa diseret dengan mouse, kliknya tetap seperti biasa. Sentuhan tetap menggulung daftar. */
export function OpeningDragBody({ t, drag, children, ...rest }: { t: RabOpeningType; drag?: OpeningDrag } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { handlers, click, node } = usePaletteDrag(drag ? { ...dragOf(t, drag), mouseOnly: true } : { disabled: true, onDrop: () => {} });
  return (
    <button type="button" {...rest} {...handlers} onClickCapture={click}>
      {children}
      {node}
    </button>
  );
}

const fmt = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const OK = '#16a34a';
const BAD = '#dc2626';

/** Pratinjau di denah: dinding yang dituju dan letak bolongannya. */
export function OpeningDropLayer({ spot, wallT }: { spot: OpeningSpot; wallT: number }) {
  const { A, B, rest, w } = spot;
  const u = [(B[0] - A[0]) / (w || 1), (B[1] - A[1]) / (w || 1)];
  const at = (s: number, n: number) => `${A[0] + u[0] * s - u[1] * n},${A[1] + u[1] * s + u[0] * n}`;
  const box = (s0: number, s1: number, h: number) => [at(s0, -h), at(s1, -h), at(s1, h), at(s0, h)].join(' ');
  const c = spot.error ? BAD : OK;
  const t = wallT / 2;
  return (
    <g pointerEvents="none" data-testid="opening-drop" data-ok={spot.error ? 0 : 1}>
      <polygon points={box(-rest[0], w + rest[1], t + 0.03)} fill={c} fillOpacity={0.18} />
      <polygon points={box(0, w, t + 0.05)} fill={c} fillOpacity={0.55} stroke={c} strokeWidth={0.03} />
    </g>
  );
}

/** Label sasaran di atas kanvas (2D & 3D). */
export function OpeningDropNote({ t, spot }: { t: RabOpeningType; spot: OpeningSpot | null }) {
  return (
    <div className={`pointer-events-none absolute left-1/2 top-2 z-[38] w-max max-w-[90%] -translate-x-1/2 rounded-control px-3 py-1.5 text-center text-xs font-semibold text-white shadow ${spot?.error ? 'bg-red-700/95' : 'bg-slate-900/90'}`} data-testid="opening-drop-note">
      {!spot ? `${t.code}: arahkan ke dinding` : spot.error ? `${spot.room}: ${spot.error}` : `${t.code} di ${spot.room} · sisa dinding ${fmt(spot.rest[0])} m dan ${fmt(spot.rest[1])} m`}
    </div>
  );
}
