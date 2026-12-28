'use client';
/** 28 Des: lapisan kanvas alat Ukur: garis ukur yang tersimpan, serta pilih dua objek saat panelnya terbuka. */
import React from 'react';
import type { Pt } from '@/lib/rab/rabGeom';
import { columnPts, measureAt, measureBetween, measureText, measureToward, moveMeasure, type MeasureHit, type MeasureObj } from '@/lib/rab/rabMeasure';
import type { RabMeasure, RabSiteModel } from '@/types/rab';
import { useCanvasTap } from './CalcLayer';
import type { MeasureTool } from './useMeasure';

const INK = '#141414';
const HOT = '#1d4ed8';
/** Tinggi huruf terkecil di layar (px). */
const MIN_TEXT = 10.5;
const path = (p: Pt[]) => p.map((q) => q.join(',')).join(' ');

export function MeasureLayer({ tool, site, floor, toWorld, k: k0, angle }: { tool: MeasureTool; site: RabSiteModel; floor: number; toWorld: (cx: number, cy: number) => { x: number; y: number }; k: number; angle: number }) {
  const { targets, rows, first, sel } = tool;
  /** Meter per piksel layar: tulisan ukuran tetap terbaca walau denahnya diperkecil. */
  const [mpp, setMpp] = React.useState(0);
  React.useLayoutEffect(() => {
    const [o, q] = [toWorld(0, 0), toWorld(100, 0)];
    const v = Math.hypot(q.x - o.x, q.y - o.y) / 100;
    if (v > 0 && Math.abs(v - mpp) > mpp * 0.02) setMpp(v);
  });
  const k = Math.max(k0, (MIN_TEXT * mpp) / 0.2);
  const [hot, setHot] = React.useState<{ o: MeasureObj; p: Pt } | null>(null);
  /** Garis ukur yang sedang digeser. */
  const [move, setMove] = React.useState<{ m: RabMeasure; hit: MeasureHit } | null>(null);
  const grab = React.useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  React.useEffect(() => setHot(null), [targets]);
  const at = (cx: number, cy: number, touch: boolean) => {
    if (!targets) return null;
    const w = toWorld(cx, cy);
    const q = toWorld(cx + (touch ? 26 : 14), cy);
    const p: Pt = [w.x, w.y];
    const o = measureAt(targets, p, Math.hypot(q.x - w.x, q.y - w.y));
    return o && { o, p };
  };
  const down = useCanvasTap((cx, cy, touch) => {
    const h = at(cx, cy, touch);
    setHot(null);
    if (h) tool.pick(h.o, h.p);
  });

  const mark = (o: MeasureObj, key: string, strong: boolean) =>
    o.k === 'W' ? (
      <line key={key} x1={o.a[0]} y1={o.a[1]} x2={o.b[0]} y2={o.b[1]} stroke={HOT} strokeOpacity={strong ? 0.9 : 0.45} strokeWidth={0.12 * k} strokeLinecap="round" />
    ) : (
      <polygon key={key} points={path(columnPts(o))} fill={HOT} fillOpacity={strong ? 0.85 : 0.4} stroke={HOT} strokeWidth={0.05 * k} />
    );
  const draw = (h: MeasureHit, no: number | null, m: RabMeasure | null) => {
    const on = !!m && sel === m.id && !!targets;
    const [dx, dy] = [(h.q[0] - h.p[0]) / h.len, (h.q[1] - h.p[1]) / h.len];
    const t = 0.1 * k;
    const tick = (p: Pt) => `M${p[0] - dy * t} ${p[1] + dx * t}L${p[0] + dy * t} ${p[1] - dx * t}`;
    const d = `M${h.p.join(' ')}L${h.q.join(' ')}${tick(h.p)}${tick(h.q)}`;
    const text = measureText(h.len);
    const [tw, bw] = [text.length * 0.108 * k + 0.14 * k, no == null ? 0 : (0.16 + 0.1 * String(no).length) * k];
    const [W, H] = [tw + bw, 0.3 * k];
    const [x, y] = [(h.p[0] + h.q[0]) / 2, (h.p[1] + h.q[1]) / 2];
    return (
      <g key={m?.id ?? 'draft'} data-testid={m ? 'measure-item' : 'measure-draft'}>
        <g pointerEvents="none" fill="none">
          <path d={d} stroke="#fff" strokeOpacity={0.85} strokeWidth={0.07 * k} />
          {h.ext.map(([a, b], i) => (
            <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={INK} strokeOpacity={0.6} strokeWidth={0.015 * k} strokeDasharray={`${0.06 * k} ${0.05 * k}`} />
          ))}
          <path d={d} stroke={m ? INK : HOT} strokeWidth={(on ? 0.035 : 0.02) * k} />
        </g>
        <g
          transform={`translate(${x} ${y}) rotate(${-angle})`}
          pointerEvents={m && targets && !first ? 'all' : 'none'}
          className="cursor-move"
          style={{ touchAction: 'none' }}
          data-testid={m ? 'measure-label' : undefined}
          onPointerDown={(e) => {
            if (!m || e.button !== 0) return;
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            grab.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
          }}
          onPointerMove={(e) => {
            const g = grab.current;
            if (!m || g?.id !== e.pointerId) return;
            if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return;
            if (!g.moved) tool.setSel(m.id);
            g.moved = true;
            const w = toWorld(e.clientX, e.clientY);
            const next = moveMeasure(m, h, [w.x, w.y]);
            const hit = measureBetween(h.a, h.b, next, floor, measureToward(site, h.a, h.b));
            if (hit) setMove({ m: next, hit });
          }}
          onPointerUp={(e) => {
            const g = grab.current;
            grab.current = null;
            if (m && g && !g.moved) {
              // Label yang menutupi kolom tidak menghalangi kolom itu dipilih.
              const o = at(e.clientX, e.clientY, false);
              if (o?.o.k === 'C') tool.pick(o.o, o.p);
              else tool.setSel(m.id);
            }
            if (move) tool.patch(move.m.id, { at: move.m.at, off: move.m.off });
            setMove(null);
          }}
          onPointerCancel={() => {
            grab.current = null;
            setMove(null);
          }}
        >
          <rect x={-W / 2 - 0.08 * k} y={-H / 2 - 0.1 * k} width={W + 0.16 * k} height={H + 0.2 * k} fill="transparent" />
          <rect x={-W / 2} y={-H / 2} width={W} height={H} rx={0.06 * k} fill={on ? '#fff3b0' : '#fff'} stroke={m ? INK : HOT} strokeWidth={(on ? 0.035 : 0.02) * k} />
          {no != null && (
            <>
              <rect x={-W / 2} y={-H / 2} width={bw} height={H} rx={0.06 * k} fill={INK} />
              <text x={-W / 2 + bw / 2} y={0.065 * k} fontSize={0.18 * k} fontWeight={700} textAnchor="middle" fill="#fff">
                {no}
              </text>
            </>
          )}
          <text x={-W / 2 + bw + tw / 2} y={0.07 * k} fontSize={0.2 * k} fontWeight={700} textAnchor="middle" fill={m ? INK : HOT}>
            {text}
          </text>
        </g>
      </g>
    );
  };

  const next = hot && first ? tool.preview(hot.o, hot.p) : null;
  const chosen = targets && !first ? rows.find((r) => r.m.id === sel)?.hit : null;
  return (
    <g data-testid="measure-layer">
      {targets && (
        <>
          <rect
            x={-1000}
            y={-1000}
            width={2000}
            height={2000}
            fill="transparent"
            className="cursor-crosshair"
            data-testid="measure-catch"
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse' && !e.buttons) setHot(at(e.clientX, e.clientY, false));
            }}
            onPointerLeave={() => setHot(null)}
            onPointerDown={down}
          />
          <g pointerEvents="none">
            {targets.cols.map((c) => (
              <polygon key={c.id} points={path(columnPts(c))} fill={INK} fillOpacity={0.12} stroke={INK} strokeOpacity={0.55} strokeWidth={0.015 * k} />
            ))}
            {chosen && [mark(chosen.a, 'sa', false), mark(chosen.b, 'sb', false)]}
            {first && mark(first, 'first', true)}
            {hot && hot.o.id !== first?.id && mark(hot.o, 'hot', false)}
          </g>
        </>
      )}
      {tool.shown || targets ? rows.map((r, i) => (r.hit ? draw(move?.m.id === r.m.id ? move.hit : r.hit, targets || rows.length > 1 ? i + 1 : null, r.m) : null)) : null}
      {next && draw(next, null, null)}
    </g>
  );
}
