'use client';

/** 28 Des: tampak depan pagar/gerbang dari Desainer Panel, dilihat dari luar. Satuan gambar: cm. */
import React from 'react';
import type { RabOpeningType, RabPane } from '@/types/rab';
import type { PaneJoint } from '@/lib/rab/rabWindowPanes';
import { fillText, moveJoint, panelLayout, panelLeaves, type PanelPart } from '@/lib/rab/rabPanel';
import { leafSpans } from '@/lib/rab/rabLeaves';
import { rectPoly } from '@/lib/rab/rabPanelShape';
import { grooveShapes } from '@/lib/rab/rabGroove';

const nss = { vectorEffect: 'non-scaling-stroke' } as const;
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('id-ID');

const tint = (q: PanelPart) => (q.k === 'GLASS' ? (q.frost ? '#d5dfe3' : '#bfdbfe') : q.color);
/** Garis tepi & lubang satu potongan (cm, y ke bawah). */
const path = (q: PanelPart, H: number) =>
  [q.poly ?? rectPoly(q), ...(q.holes ?? [])].map((r) => `M${r.map(([x, z]) => `${Math.round(x * 1e4) / 100} ${Math.round((H - z * 100) * 100) / 100}`).join('L')}Z`).join('');

export function PanelFace({ t, sel, onPick, onRoot, className, children }: { t: RabOpeningType; /** Bagian terpilih (path). */ sel?: string; onPick?: (path: number[]) => void; /** Garis pembagi bisa diseret. */ onRoot?: (root: RabPane) => void; className?: string; /** Lapisan sunting di atas gambar (cm, y ke bawah). */ children?: React.ReactNode }) {
  const svg = React.useRef<SVGSVGElement>(null);
  const uid = React.useId();
  const drag = React.useRef<{ j: PaneJoint; root: RabPane } | null>(null);
  const [w, h] = [Number(t.width) || 1, Number(t.height) || 1];
  const [W, H] = [w * 100, h * 100];
  const leaves = React.useMemo(() => panelLeaves(t), [t]);
  // Sentuhan di pegangan pembagi tidak boleh diambil alih gulir panel; touch-action tidak berlaku untuk bentuk di dalam SVG.
  React.useEffect(() => {
    const el = svg.current;
    if (!el || !onPick) return;
    const hold = (e: TouchEvent) => {
      if ((e.target as Element).closest('[data-joint]') && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchstart', hold, { passive: false });
    return () => el.removeEventListener('touchstart', hold);
  }, [onPick]);
  if (!t.panel) return null;
  const { rects, joints } = panelLayout(t.panel.root, { width: w, height: h });
  const edit = !!onPick;
  const m = edit ? Math.max(W, H) * 0.075 : 0;
  const fs = Math.max(W, H) * 0.038;
  const place = (e: React.PointerEvent) => {
    const c = svg.current?.getScreenCTM();
    if (!c) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(c.inverse());
    return { x: p.x / 100, z: (H - p.y) / 100 };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const p = d && place(e);
    // Langkah 1 cm; selalu dihitung dari susunan awal supaya tidak bergeser sendiri.
    if (d && p) onRoot?.(moveJoint(d.root, { width: w, height: h }, d.j, Math.round((d.j.d === 'X' ? p.x : p.z) * 100) / 100));
  };
  return (
    <svg ref={svg} viewBox={`${-m - 1} -2 ${W + m + 3} ${H + m + 4}`} className={`${className ?? ''} ${children ? 'overflow-visible' : ''}`} role="img" aria-label="Tampak panel dari luar" data-testid="panel-face">
      <rect x={0} y={0} width={W} height={H} fill="#eef0ec" />
      {leaves.flatMap((l, i) =>
        l.map((q, k) => q.poly || q.holes ? (
          <path key={`${i}.${k}`} d={path(q, H)} fillRule="evenodd" fill={tint(q)} stroke="#18181b" strokeOpacity={q.k === 'PERF' || q.k === 'SLAT' ? 0 : 0.35} strokeWidth={0.6} {...nss} pointerEvents="none" data-testid={q.holes ? 'panel-laser' : undefined} />
        ) : (
          <rect key={`${i}.${k}`} x={q.x0 * 100} y={H - q.z1 * 100} width={(q.x1 - q.x0) * 100} height={(q.z1 - q.z0) * 100} fill={tint(q)} stroke="#18181b" strokeOpacity={q.k === 'PERF' || q.k === 'SLAT' ? 0 : 0.35} strokeWidth={0.6} {...nss} pointerEvents="none" />
        )),
      )}
      {leaves.flatMap((l, i) =>
        l.flatMap((q, k) => (q.cuts ? [
          q.poly && (
            <clipPath key={`c${i}.${k}`} id={`${uid}${i}.${k}`}>
              <path d={path(q, H)} />
            </clipPath>
          ),
          ...grooveShapes(q, q.cuts).map((c, n) => <polygon key={`${i}.${k}.${n}`} clipPath={q.poly ? `url(#${uid}${i}.${k})` : undefined} points={c.pts.map(([x, z]) => `${x * 100},${H - z * 100}`).join(' ')} fill={c.color} stroke={c.color} strokeWidth={0.7} {...nss} pointerEvents="none" data-testid="panel-groove" />),
        ] : [])),
      )}
      {/* Batas daun. */}
      {leafSpans(t).slice(1).map(([u], i) => (
        <line key={i} x1={W * u} x2={W * u} y1={0} y2={H} stroke="#fff" strokeWidth={1.2} {...nss} pointerEvents="none" />
      ))}
      {edit &&
        rects.map((q, i) => {
          const id = q.path.join('.');
          const on = sel === id;
          const [x, y, cw, ch] = [q.x0 * 100, H - q.z1 * 100, (q.x1 - q.x0) * 100, (q.z1 - q.z0) * 100];
          return (
            <rect
              key={id}
              x={x}
              y={y}
              width={cw}
              height={ch}
              fill={on ? '#facc15' : '#fff'}
              fillOpacity={on ? 0.22 : 0}
              stroke={on ? '#facc15' : 'none'}
              strokeWidth={3}
              {...nss}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              aria-label={`Bagian ${i + 1}, ${n1(cw)} × ${n1(ch)} cm, ${fillText(q.p.f)}`}
              className="cursor-pointer outline-none focus-visible:stroke-[#141414]"
              onClick={() => onPick(q.path)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                onPick(q.path);
              }}
              data-testid="panel-cell"
            />
          );
        })}
      {onRoot &&
        joints.map((j, i) => {
          const X = j.d === 'X';
          const [x, y, mid] = [j.at * 100, H - j.at * 100, ((j.from + j.to) / 2) * 100];
          const g = Math.max(W, H) * 0.03;
          return (
            <g
              key={i}
              className={X ? 'cursor-ew-resize' : 'cursor-ns-resize'}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { j, root: t.panel!.root };
              }}
              onPointerMove={move}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
              data-joint=""
              data-testid={`panel-joint-${j.d}`}
            >
              {X ? <line x1={x} x2={x} y1={H - j.to * 100} y2={H - j.from * 100} stroke="transparent" strokeWidth={18} {...nss} /> : <line x1={j.from * 100} x2={j.to * 100} y1={y} y2={y} stroke="transparent" strokeWidth={18} {...nss} />}
              <circle cx={X ? x : mid} cy={X ? H - mid : y} r={g * 0.62} fill="#fff" stroke="#141414" strokeWidth={1.4} {...nss} />
              <path d={X ? `M${x - g * 0.3} ${H - mid}H${x + g * 0.3}` : `M${mid} ${y - g * 0.3}V${y + g * 0.3}`} stroke="#141414" strokeWidth={1.6} {...nss} />
            </g>
          );
        })}
      {children}
      {edit && (
        <g fontSize={fs} fontWeight={700} fill="#334155" textAnchor="middle" pointerEvents="none">
          <text x={W / 2} y={H + m * 0.8}>
            {n1(W)} cm
          </text>
          <text transform={`translate(${-m * 0.35} ${H / 2}) rotate(-90)`}>{n1(H)} cm</text>
        </g>
      )}
    </svg>
  );
}
