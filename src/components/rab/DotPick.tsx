'use client';
/** 27 Des: beberapa dots terpilih (Shift + klik, atau alat Pilih Dots di HP) digeser bersama di kanvas 2D. */
import React from 'react';
import { X } from 'lucide-react';
import type { Pt } from '@/lib/rab/rabGeom';
import { movedObjs, snapDots, type DotHit } from '@/lib/rab/rabDots';
import { Toggle } from './RabUi';

type XY = { x: number; y: number };
const C = '#1d4ed8';
const num = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function DotPickLayer({ all, picked, k, angle, tap, toWorld, nudge, onToggle, onMove }: { /** Geseran tombol panah yang belum disimpan. */ nudge?: Pt | null; /** Semua titik di lantai ini. */ all: DotHit[]; /** Titik yang ikut bergeser. */ picked: DotHit[]; k: number; angle: number; /** Ketuk tanpa Shift = pilih / lepas. */ tap: boolean; toWorld: (cx: number, cy: number) => XY; onToggle: (ref: string) => void; onMove: (d: Pt) => void }) {
  const [dg, setDg] = React.useState<{ h: DotHit; from: XY; cx: number; cy: number; d: Pt; hint: string; finger: number; moved: boolean; shift: boolean } | null>(null);
  const on = React.useMemo(() => new Set(picked.map((h) => h.ref)), [picked]);
  const still = React.useMemo(() => all.filter((h) => !on.has(h.ref) && !picked.some((m) => Math.hypot(m.p[0] - h.p[0], m.p[1] - h.p[1]) < 0.02)), [all, on, picked]);
  const by = dg?.moved ? dg.d : nudge;
  const live = by ? movedObjs(picked, by) : [];
  const [dx, dy] = by ?? [0, 0];
  const lead = dg?.moved ? dg.h : nudge ? picked[0] : undefined;
  const g = lead ? ([lead.p[0] + dx, lead.p[1] + dy] as Pt) : null;
  return (
    <g data-testid="dot-pick-layer">
      {still.map((h) => (
        <circle key={h.ref} cx={h.p[0]} cy={h.p[1]} r={0.09 * k} fill="#fff" stroke={C} strokeOpacity={0.7} strokeWidth={0.025 * k} pointerEvents="none" data-testid="dot-free" />
      ))}
      {live.map((o) =>
        o.closed ? (
          <polygon key={o.id} points={o.pts.map((p) => p.join(',')).join(' ')} fill={C} fillOpacity={0.1} stroke={C} strokeWidth={0.035 * k} strokeDasharray={`${0.12 * k} ${0.07 * k}`} pointerEvents="none" data-testid="dot-live" />
        ) : (
          <polyline key={o.id} points={o.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={C} strokeWidth={0.06 * k} pointerEvents="none" data-testid="dot-live" />
        ),
      )}
      {picked.map((h) => {
        const [x, y] = [h.p[0] + dx, h.p[1] + dy];
        return (
          <g
            key={h.ref}
            className="cursor-move"
            data-testid="dot-pick"
            data-ref={h.ref}
            onPointerDown={(e) => {
              if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
              e.stopPropagation();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              setDg({ h, from: toWorld(e.clientX, e.clientY), cx: e.clientX, cy: e.clientY, d: [0, 0], hint: '', finger: e.pointerId, moved: false, shift: e.shiftKey });
            }}
            onPointerMove={(e) => {
              if (!dg || e.pointerId !== dg.finger) return;
              e.stopPropagation();
              // Ketukan yang sedikit bergoyang tetap ketukan.
              if (!dg.moved && Math.hypot(e.clientX - dg.cx, e.clientY - dg.cy) < 5) return;
              const q = toWorld(e.clientX, e.clientY);
              setDg({ ...dg, ...snapDots(dg.h.p, [q.x - dg.from.x, q.y - dg.from.y], still.map((s) => s.p), e.shiftKey), moved: true });
            }}
            onPointerUp={(e) => {
              if (!dg || e.pointerId !== dg.finger) return;
              e.stopPropagation();
              if (!dg.moved) {
                if (tap || dg.shift) onToggle(h.ref);
              } else if (dg.d[0] || dg.d[1]) onMove(dg.d);
              setDg(null);
            }}
            onPointerCancel={() => setDg(null)}
          >
            <circle cx={x} cy={y} r={0.3 * k} fill="transparent" />
            <circle cx={x} cy={y} r={0.17 * k} fill={C} stroke="#fff" strokeWidth={0.04 * k} />
            <circle cx={x} cy={y} r={0.055 * k} fill="#fff" pointerEvents="none" />
          </g>
        );
      })}
      {g && (
        <text x={g[0]} y={g[1]} transform={`rotate(${-angle} ${g[0]} ${g[1]})`} dy={-0.32 * k} fontSize={0.2 * k} fontWeight={700} textAnchor="middle" fill={C} stroke="#fff" strokeWidth={0.06 * k} paintOrder="stroke" pointerEvents="none" data-testid="dot-delta">
          {num.format(Math.hypot(dx, dy))} m{dg?.hint ? ` · ${dg.hint}` : ''}
        </text>
      )}
    </g>
  );
}

export function DotPickBar({ count, joined, tap, mobile, onJoined, onClose }: { count: number; joined: boolean; tap: boolean; mobile: boolean; onJoined: (v: boolean) => void; onClose: () => void }) {
  return (
    <div className="absolute left-1/2 top-3 z-30 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-blue-300 bg-white px-3 py-1.5 text-xs text-slate-800 shadow-md" role="group" aria-label="Dots terpilih" data-testid="dot-bar">
      <span className="leading-tight">
        <b className="block text-slate-900" data-testid="dot-count">{count ? `${count} dots dipilih` : 'Pilih Dots'}</b>
        <span className="block text-slate-500">{count ? 'Tarik salah satunya untuk menggeser semua' : `${mobile ? 'Ketuk' : tap ? 'Klik' : 'Shift + klik'} dots yang ingin digeser`}</span>
      </span>
      <span className="flex items-center gap-2 font-semibold">
        Ikutkan dots yang menempel
        <Toggle checked={joined} label="Ikutkan dots yang menempel" onChange={onJoined} />
      </span>
      <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Selesai memilih dots" data-testid="dot-close">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
