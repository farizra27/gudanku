'use client';
/** Update 22 Des: lampu di denah — klik untuk memilih, seret untuk menggeser (Shift = satu kelompok). */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import type { Rect } from '@/lib/rab/rabPlan';
import type { Pt } from '@/lib/rab/rabGeom';
import { isTube, lampSymbol, type PlacedLamp } from '@/lib/rab/rabLamp';
import { moveLamp, snapLamp, type LampSnap } from '@/lib/rab/rabLampEdit';

export function LampLayer({
  site,
  lamps,
  pos,
  toWorld,
  k,
  selected,
  readOnly,
  disabled,
  symbols,
  renderSymbol,
  onSelect,
  onSite,
}: {
  site: RabSiteModel;
  lamps: PlacedLamp[];
  pos: Map<string, Rect>;
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  /** Skala label. */
  k: number;
  /** Kunci lampu terpilih; kelompoknya ikut disorot. */
  selected: string | null;
  readOnly?: boolean;
  disabled?: boolean;
  /** true = simbol digambar di sini (pratinjau kecil); kanvas utama sudah menggambarnya. */
  symbols?: boolean;
  renderSymbol: (p: ReturnType<typeof lampSymbol>[number], i: number) => React.ReactNode;
  onSelect: (l: PlacedLamp) => void;
  onSite: (next: RabSiteModel) => void;
}) {
  type Live = { l: PlacedLamp; grab: Pt; snap: LampSnap; all: boolean; moved: boolean };
  const [live, setLive] = React.useState<Live | null>(null);
  const ref = React.useRef<Live | null>(null);
  const put = (v: Live | null) => {
    ref.current = v;
    setLive(v);
  };
  const at = (e: React.PointerEvent): Pt => {
    const p = toWorld(e.clientX, e.clientY);
    return [p.x, p.y];
  };
  const selGid = lamps.find((l) => l.key === selected)?.gid;
  return (
    <g data-testid="lamp-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {live?.moved && live.snap.lines.map(([a, b], i) => <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#f59e0b" strokeWidth={0.018 * k} strokeDasharray={`${0.08 * k} ${0.05 * k}`} pointerEvents="none" />)}
      {lamps.map((l) => {
        const mv = live?.moved && live.l.gid === l.gid && live.l.roomId === l.roomId && (live.all || live.l.key === l.key) ? live : null;
        const x = mv ? l.x + mv.snap.p[0] - mv.l.x : l.x;
        const y = mv ? l.y + mv.snap.p[1] - mv.l.y : l.y;
        const on = l.key === selected;
        const mates = !on && selGid === l.gid;
        const tube = isTube(l.type);
        const R = Math.max(0.2, l.d / 2 + 0.06);
        const Hit = tube ? 'rect' : 'circle';
        const shape = tube ? { x: -R, y: -0.16, width: 2 * R, height: 0.32, rx: 0.06, transform: `rotate(${((l.ang ?? 0) * 180) / Math.PI})` } : { r: R };
        return (
          <g key={l.key} transform={`translate(${x} ${y})`}>
            {(symbols || mv) && <g pointerEvents="none">{lampSymbol({ ...l, x: 0, y: 0 }).map(renderSymbol)}</g>}
            <Hit
              {...shape}
              fill={l.outside ? '#dc2626' : '#f59e0b'}
              fillOpacity={on || mv ? 0.3 : mates || l.outside ? 0.15 : 0}
              stroke={l.outside ? '#dc2626' : '#b45309'}
              strokeOpacity={on || mv ? 1 : mates || l.outside ? 0.6 : 0}
              strokeWidth={0.02 * k}
              className={readOnly ? 'cursor-pointer' : 'cursor-move'}
              data-testid="lamp-hit"
              data-lamp={l.key}
              aria-label={`Lampu ${l.i + 1}`}
              onPointerDown={(e: React.PointerEvent) => {
                if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
                e.stopPropagation();
                onSelect(l);
                if (readOnly) return;
                try {
                  (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                } catch {
                  /* sentuhan tiruan (tahan lalu geser) tidak bisa ditangkap */
                }
                put({ l, grab: at(e), snap: { p: [l.x, l.y], hint: '', lines: [] }, all: e.shiftKey, moved: false });
              }}
              onPointerMove={(e: React.PointerEvent) => {
                const v = ref.current;
                if (!v || v.l.key !== l.key) return;
                const p = at(e);
                if (!v.moved && Math.hypot(p[0] - v.grab[0], p[1] - v.grab[1]) < 0.03 * k) return;
                put({ ...v, moved: true, all: e.shiftKey, snap: snapLamp(site, l, [l.x + p[0] - v.grab[0], l.y + p[1] - v.grab[1]], pos) });
              }}
              onPointerUp={() => {
                const v = ref.current;
                put(null);
                if (v?.moved) onSite(moveLamp(site, v.l, v.snap.p, v.all, pos));
              }}
              onPointerCancel={() => put(null)}
            />
          </g>
        );
      })}
      {live?.moved && live.snap.hint && (
        <text x={live.snap.p[0]} y={live.snap.p[1] - 0.32 * k} fontSize={0.14 * k} fontWeight={700} textAnchor="middle" fill="#b45309" stroke="#fff" strokeWidth={0.04 * k} paintOrder="stroke" pointerEvents="none" data-testid="lamp-hint">
          {live.snap.hint}
        </text>
      )}
    </g>
  );
}
