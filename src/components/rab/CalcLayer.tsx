'use client';
/** 27 Des: lapisan kanvas saat Kalkulator mengambil angka: klik ruangan, sisi, dinding, atau tanah. Tidak pernah mengubah denah. */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import { centroidOf, pointInPoly, bboxOf, type Pt } from '@/lib/rab/rabGeom';
import { angleOf, areaAt, areaHit, lineAt, lineHit, pickTargets, type PickHit, type PickLine, type PickMode } from '@/lib/rab/rabCalcuPick';
import { calc, useCalc } from '@/lib/rab/rabCalcuStore';
import { calcNum, calcText } from '@/lib/rab/rabCalcu';

const C = '#1d4ed8';
const path = (p: Pt[]) => p.map((q) => q.join(',')).join(' ');

export function CalcLayer({ site, floor, mode, hidden, toWorld, k, angle }: { site: RabSiteModel; floor: number; mode: PickMode; hidden: Set<string>; toWorld: (cx: number, cy: number) => { x: number; y: number }; k: number; angle: number }) {
  const { marks, angle: ang } = useCalc();
  const { areas, lines } = React.useMemo(() => pickTargets(site, floor, hidden), [site, floor, hidden]);
  const [hot, setHot] = React.useState<{ h: PickHit; line?: PickLine } | null>(null);
  const [first, setFirst] = React.useState<PickLine | null>(null);
  React.useEffect(() => {
    setFirst(null);
    setHot(null);
  }, [mode, floor]);
  const memo = React.useMemo(() => new Map<string, PickHit | null>(), [site, floor, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = (cx: number, cy: number, touch: boolean): { h: PickHit; line?: PickLine } | null => {
    const w = toWorld(cx, cy);
    const p: Pt = [w.x, w.y];
    if (mode === 'SISI' || mode === 'SUDUT') {
      const q = toWorld(cx + (touch ? 26 : 14), cy);
      const l = lineAt(lines, p, Math.hypot(q.x - w.x, q.y - w.y));
      return l && { h: lineHit(l), line: l };
    }
    const a = areaAt(areas, p, mode !== 'BATA' && mode !== 'CAT');
    if (!a) return null;
    // Kursor bergerak terus di ruangan yang sama: angkanya cukup dihitung sekali.
    if (!memo.has(a.id)) memo.set(a.id, areaHit(site, a, mode));
    const h = memo.get(a.id);
    return h ? { h } : null;
  };
  const press = React.useRef<{ id: number; x: number; y: number; off: () => void } | null>(null);
  React.useEffect(() => () => press.current?.off(), []);
  const hit = (cx: number, cy: number, touch: boolean) => {
    const q = at(cx, cy, touch);
    if (!q) return;
    if (mode !== 'SUDUT') return calc.toggle(q.h);
    const l = q.line!;
    if (!first) {
      calc.angle(null);
      return setFirst(l);
    }
    if (first.id !== l.id) calc.angle(angleOf(first, l));
    setFirst(null);
  };
  const live = React.useRef(hit);
  live.current = hit;

  const lbl = (h: Pick<PickHit, 'pts' | 'closed'>, t: string, key: string) => {
    let [x, y] = h.closed ? centroidOf(h.pts) : [(h.pts[0][0] + h.pts[1][0]) / 2, (h.pts[0][1] + h.pts[1][1]) / 2];
    if (h.closed && !pointInPoly(h.pts, x, y)) {
      const b = bboxOf(h.pts);
      [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    }
    return (
      <text key={key} x={x} y={y} transform={`rotate(${-angle} ${x} ${y})`} dy={(h.closed ? 0.62 : -0.16) * k} fontSize={0.24 * k} fontWeight={700} textAnchor="middle" fill={C} stroke="#fff" strokeWidth={0.08 * k} paintOrder="stroke">
        {t}
      </text>
    );
  };
  const shape = (h: Pick<PickHit, 'pts' | 'closed'>, key: string, strong: boolean) =>
    h.closed ? (
      <polygon key={key} points={path(h.pts)} fill={C} fillOpacity={strong ? 0.18 : 0.08} stroke={C} strokeWidth={0.05 * k} />
    ) : (
      <line key={key} x1={h.pts[0][0]} y1={h.pts[0][1]} x2={h.pts[1][0]} y2={h.pts[1][1]} stroke={C} strokeOpacity={strong ? 1 : 0.5} strokeWidth={0.12 * k} strokeLinecap="round" />
    );
  const shown = mode === 'SUDUT' ? [] : marks.filter((m) => areas.some((q) => m.id.split('|')[1] === q.id));
  const lit = mode === 'SUDUT' ? (first ? [first] : ang ? [ang.one, ang.two].filter((l) => lines.some((q) => q.id === l.id)) : []) : [];
  return (
    <g data-testid="calc-layer">
      <rect
        x={-1000}
        y={-1000}
        width={2000}
        height={2000}
        fill="transparent"
        className="cursor-crosshair"
        data-testid="calc-catch"
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' && !e.buttons) setHot(at(e.clientX, e.clientY, false));
        }}
        onPointerLeave={() => setHot(null)}
        onPointerDown={(e) => {
          // Geser & cubit denah tetap milik kanvas; hanya ketukan yang diam yang mengambil angka.
          press.current?.off();
          if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
          const touch = e.pointerType !== 'mouse';
          const [id, x, y] = [e.pointerId, e.clientX, e.clientY];
          const up = (v: PointerEvent) => {
            if (v.pointerId !== id) return;
            press.current?.off();
            if (v.type === 'pointerup' && Math.hypot(v.clientX - x, v.clientY - y) < (touch ? 10 : 6)) live.current(x, y, touch);
          };
          const second = (v: PointerEvent) => {
            if (v.pointerId !== id) press.current?.off();
          };
          const off = () => {
            window.removeEventListener('pointerup', up, true);
            window.removeEventListener('pointercancel', up, true);
            window.removeEventListener('pointerdown', second, true);
            press.current = null;
          };
          window.addEventListener('pointerup', up, true);
          window.addEventListener('pointercancel', up, true);
          window.addEventListener('pointerdown', second, true);
          press.current = { id, x, y, off };
        }}
      />
      <g pointerEvents="none">
        {shown.map((m) => shape(m, m.id, true))}
        {lit.map((l) => shape({ pts: [l.a, l.b], closed: false }, l.id, true))}
        {hot && !shown.some((m) => m.id === hot.h.id) && shape(hot.h, 'hot', false)}
        {shown.map((m) => lbl(m, calcText(m.val), `t${m.id}`))}
        {hot && !shown.some((m) => m.id === hot.h.id) && lbl(hot.h, calcText(hot.h.val), 'thot')}
        {mode === 'SUDUT' && !first && ang?.at && lit.length === 2 && (
          <g>
            <circle cx={ang.at[0]} cy={ang.at[1]} r={0.12 * k} fill="#fff" stroke={C} strokeWidth={0.05 * k} />
            {lbl({ pts: [ang.at, ang.at], closed: false }, `${calcNum(ang.deg, 1)}°`, 'ang')}
          </g>
        )}
      </g>
    </g>
  );
}
