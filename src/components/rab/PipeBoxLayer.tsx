'use client';
/** Pembungkus pipa di denah: klik untuk memilih, seret badannya (pipanya ikut), tarik keempat sisinya. */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { BOX_LABEL, crossOf, padBox, pipeBoxes, type BoxPart } from '@/lib/rab/rabPipeBox';
import { tryMoveBox } from '@/lib/rab/rabPipeDrag';
import { rabUid } from '@/lib/rab/rabStore';

type Live = { t: 'MOVE'; p: BoxPart; grab: Pt; d: Pt; moved: boolean } | { t: 'PAD'; p: BoxPart; side: number; grab: Pt; v: number; moved: boolean };
const INK = '#0369a1';

export function PipeBoxLayer({ site, floor, toWorld, k, selected, readOnly, disabled, onSelect, onSite, onError }: { site: RabSiteModel; floor: number; toWorld: (cx: number, cy: number) => { x: number; y: number }; k: number; selected: string | null; readOnly?: boolean; disabled?: boolean; onSelect: (key: string) => void; onSite: (s: RabSiteModel) => void; onError: (t: string) => void }) {
  const [live, setLive] = React.useState<Live | null>(null);
  const ref = React.useRef<Live | null>(null);
  const put = (v: Live | null) => {
    ref.current = v;
    setLive(v);
  };
  const parts = pipeBoxes(site).filter((p) => p.floor === floor);
  if (!parts.length) return null;
  const at = (e: React.PointerEvent): Pt => {
    const p = toWorld(e.clientX, e.clientY);
    return [p.x, p.y];
  };
  const start = (e: React.PointerEvent, v: Live) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    onError('');
    onSelect(`B|${v.p.id}`);
    if (readOnly) return;
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      /* sentuhan tiruan tidak bisa ditangkap */
    }
    put(v);
  };
  const move = (e: React.PointerEvent) => {
    const v = ref.current;
    if (!v) return;
    const p = at(e);
    const d: Pt = [p[0] - v.grab[0], p[1] - v.grab[1]];
    if (!v.moved && Math.hypot(...d) < 0.03 * k) return;
    if (v.t === 'MOVE') return put({ ...v, moved: true, d: [0, 1].map((i) => (v.p.ax === i ? 0 : Math.round(d[i] * 100) / 100)) as Pt });
    const ax = crossOf(v.p.ax)[v.side >> 1] as 0 | 1;
    put({ ...v, moved: true, v: Math.max(0.02, Math.min(1, Math.round((v.p.pad[v.side] + d[ax] * (v.side % 2 ? 1 : -1)) * 100) / 100)) });
  };
  const end = () => {
    const v = ref.current;
    put(null);
    if (!v?.moved) return;
    if (v.t === 'PAD') return onSite(padBox(site, v.p.id, v.side, v.v));
    if (!v.d[0] && !v.d[1]) return;
    const r = tryMoveBox(site, v.p.id, [v.d[0], v.d[1], 0], rabUid);
    if ('error' in r) onError(r.error);
    else onSite(r.site);
  };
  const on = { onPointerMove: move, onPointerUp: end, onPointerCancel: () => put(null) };
  return (
    <g data-testid="pipe-box-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {parts.map((p) => {
        const sel = selected === `B|${p.id}`;
        const mv = live?.moved && live.p.id === p.id ? live : null;
        const shown = mv?.t === 'PAD' ? (pipeBoxes(padBox(site, p.id, mv.side, mv.v)).find((q) => q.id === p.id && q.floor === floor) ?? p) : p;
        const d = mv?.t === 'MOVE' ? mv.d : [0, 0];
        const [x0, y0, x1, y1] = [shown.a[0] + d[0], shown.a[1] + d[1], shown.b[0] + d[0], shown.b[1] + d[1]];
        const mid: Pt = [(x0 + x1) / 2, (y0 + y1) / 2];
        const cross = crossOf(p.ax);
        return (
          <g key={`${p.id}${p.floor}`}>
            <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="#0ea5e9" fillOpacity={sel ? 0.18 : 0} stroke={INK} strokeOpacity={sel ? 1 : 0} strokeWidth={0.02 * k} pointerEvents={disabled ? 'none' : 'all'} className={readOnly ? 'cursor-pointer' : 'cursor-move'} data-testid="pipe-box-hit" data-box={p.id} aria-label={`Pembungkus pipa ${BOX_LABEL[p.mat]}`} onPointerDown={(e) => start(e, { t: 'MOVE', p, grab: at(e), d: [0, 0], moved: false })} {...on}>
              <title>{`Pembungkus pipa · ${BOX_LABEL[p.mat]}`}</title>
            </rect>
            {sel &&
              !readOnly &&
              mv?.t !== 'MOVE' &&
              [0, 1, 2, 3].map((i) => {
                const ax = cross[i >> 1];
                if (ax === 2) return null;
                const c: Pt = [ax === 0 ? (i % 2 ? x1 : x0) : mid[0], ax === 1 ? (i % 2 ? y1 : y0) : mid[1]];
                return <circle key={i} cx={c[0]} cy={c[1]} r={0.05 * k} fill="#fff" stroke={INK} strokeWidth={0.02 * k} pointerEvents={disabled ? 'none' : 'all'} className={ax === 0 ? 'cursor-ew-resize' : 'cursor-ns-resize'} data-testid={`pipe-box-side-${i}`} aria-label="Tarik sisi pembungkus" onPointerDown={(e) => start(e, { t: 'PAD', p, side: i, grab: at(e), v: p.pad[i], moved: false })} {...on} />;
              })}
            {(sel || mv) && (
              <text x={mid[0]} y={y0 - 0.08 * k} fontSize={0.12 * k} fontWeight={700} textAnchor="middle" fill={INK} stroke="#fff" strokeWidth={0.035 * k} paintOrder="stroke" pointerEvents="none">
                {mv?.t === 'MOVE' ? `Geser ${Math.round(Math.hypot(mv.d[0], mv.d[1]) * 100)} cm` : `${Math.round((x1 - x0) * 100)} × ${Math.round((y1 - y0) * 100)} cm`}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
