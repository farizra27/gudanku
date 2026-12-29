'use client';
/** Putar furniture langsung di kanvas: pegangan putar & tombol 90° di denah 2D dan di 3D. */
import React from 'react';
import type { Pt } from '@/lib/rab/rabGeom';
import { normRot, rotatePt } from '@/lib/rab/rabGeom';
import { furniturePrims1, furnSize } from '@/lib/rab/rabFurniture';
import type { Prim } from '@/lib/rab/rabPlan';
import type { RabFurniture } from '@/types/rab';
import { snapTurn } from './GroupLayer';
import { useWindowDrag } from './RosterTools';
import type { WallCam, WallShapeHandle } from './WallShape3D';

const C = '#0369a1';
const rotOf = (f: RabFurniture) => normRot(f.rot);
const withRot = (f: RabFurniture, deg: number): RabFurniture => ({ ...f, rot: normRot(deg) || undefined });
/** Seperempat putaran searah jarum jam, sama dengan tombol putar di panel Furniture. */
export const quarterTurn = (f: RabFurniture) => withRot(f, rotOf(f) + 90);

/** Panah melingkar di dalam pegangan; r = jari-jari lingkarannya. */
function TurnIcon({ x, y, r, on }: { x: number; y: number; r: number; on: boolean }) {
  return (
    <g pointerEvents="none">
      <circle cx={x} cy={y} r={r} fill={on ? C : '#fff'} stroke={C} strokeWidth={r * 0.2} />
      <path d={`M${x + r * 0.42} ${y - r * 0.2}A${r * 0.48} ${r * 0.48} 0 1 0 ${x + r * 0.46} ${y + r * 0.16}M${x + r * 0.5} ${y - r * 0.58}V${y - r * 0.14}H${x + r * 0.06}`} fill="none" stroke={on ? '#fff' : C} strokeWidth={r * 0.18} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

/** Denah 2D: pegangan di sisi atas layar; seret untuk memutar, tombol 90° untuk seperempat putaran. */
export function FurnTurn2D({ f, k, angle, toWorld, renderPrim, onTurn }: { f: RabFurniture; k: number; angle: number; toWorld: (cx: number, cy: number) => { x: number; y: number }; renderPrim: (p: Prim, i: number) => React.ReactNode; onTurn: (f: RabFurniture) => void }) {
  const [live, setLive] = React.useState<{ a0: number; deg: number } | null>(null);
  const ref = React.useRef(live);
  const put = (v: typeof live) => {
    ref.current = v;
    setLive(v);
  };
  const ang = (e: { clientX: number; clientY: number }) => {
    const p = toWorld(e.clientX, e.clientY);
    return (Math.atan2(p.y - f.y, p.x - f.x) * 180) / Math.PI;
  };
  const r0 = rotOf(f);
  useWindowDrag(
    !!live,
    (e) => ref.current && put({ ...ref.current, deg: normRot(snapTurn(r0 + ang(e) - ref.current.a0, e.shiftKey) - r0) }),
    () => {
      const d = ref.current?.deg;
      put(null);
      if (d) onTurn(withRot(f, r0 + d));
    },
    () => put(null),
  );
  const deg = live?.deg ?? 0;
  const { w, l } = furnSize(f);
  const up = rotatePt([0, -1], -angle);
  const side = rotatePt([1, 0], -angle);
  const a = (r0 * Math.PI) / 180;
  const [u, v]: Pt[] = [
    [Math.cos(a), Math.sin(a)],
    [-Math.sin(a), Math.cos(a)],
  ];
  // Jarak tepi benda ke arah atas layar.
  const reach = (Math.abs(u[0] * up[0] + u[1] * up[1]) * w + Math.abs(v[0] * up[0] + v[1] * up[1]) * l) / 2 + 0.62 * k;
  const h0: Pt = [f.x + up[0] * reach, f.y + up[1] * reach];
  const h = rotatePt(h0, deg, [f.x, f.y]);
  const b: Pt = [h0[0] + side[0] * 0.62 * k, h0[1] + side[1] * 0.62 * k];
  const now = normRot(r0 + deg);
  return (
    <g data-testid="furn-turn">
      {live && <g opacity={0.6} pointerEvents="none">{furniturePrims1(withRot(f, now)).map((p, i) => renderPrim(p, i))}</g>}
      <line x1={f.x} y1={f.y} x2={h[0]} y2={h[1]} stroke={C} strokeWidth={0.02 * k} strokeDasharray={`${0.08 * k} ${0.06 * k}`} pointerEvents="none" />
      <g
        className="cursor-grab"
        style={{ touchAction: 'none' }}
        data-testid="furn-turn-grip"
        aria-label="Putar furniture"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          put({ a0: ang(e), deg: 0 });
        }}
      >
        <title>Seret untuk memutar. Tahan Shift untuk kelipatan 15°.</title>
        <circle cx={h[0]} cy={h[1]} r={0.32 * k} fill="transparent" />
        <TurnIcon x={h[0]} y={h[1]} r={0.19 * k} on={!!live} />
      </g>
      {live ? (
        <text x={h[0]} y={h[1]} transform={`rotate(${-angle} ${h[0]} ${h[1]})`} dy={-0.32 * k} fontSize={0.24 * k} fontWeight={700} textAnchor="middle" fill={C} stroke="#fff" strokeWidth={0.07 * k} paintOrder="stroke" pointerEvents="none" data-testid="furn-turn-deg">
          {now}°
        </text>
      ) : (
        <g
          className="cursor-pointer"
          transform={`rotate(${-angle} ${b[0]} ${b[1]})`}
          data-testid="furn-turn-90"
          role="button"
          aria-label="Putar 90°"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            onTurn(quarterTurn(f));
          }}
        >
          <title>Putar 90°</title>
          <rect x={b[0] - 0.3 * k} y={b[1] - 0.19 * k} width={0.6 * k} height={0.38 * k} rx={0.19 * k} fill="#fff" stroke={C} strokeWidth={0.035 * k} />
          <text x={b[0]} y={b[1]} dy={0.075 * k} fontSize={0.21 * k} fontWeight={700} textAnchor="middle" fill={C} pointerEvents="none">
            90°
          </text>
        </g>
      )}
    </g>
  );
}

export type FurnPose = {
  /** Tinggi alas benda (m). */
  z0: (id: string) => number;
  /** Putar model 3D sementara; null = kembali seperti semula. */
  turn: (id: string, rot: number | null) => void;
};

/** 3D: cincin di lantai dengan pegangan di depan benda; seret mengelilingi benda untuk memutar. */
export const FurnTurn3D = React.forwardRef<WallShapeHandle, { f: RabFurniture; mobile?: boolean; pose: React.RefObject<FurnPose | null>; onTurn: (f: RabFurniture) => void; requestDraw: () => void }>(function FurnTurn3D({ f, mobile, pose, onTurn, requestDraw }, ref) {
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [live, setLive] = React.useState<{ a0: number; deg: number } | null>(null);
  const lv = React.useRef(live);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, f]);
  const svg = React.useRef<SVGSVGElement>(null);
  React.useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, []);
  const put = (v: typeof live) => {
    lv.current = v;
    setLive(v);
  };
  const z = (pose.current?.z0(f.id) ?? 0) + 0.02;
  const r0 = rotOf(f);
  const ang = (e: { clientX: number; clientY: number }): number | null => {
    const r = cam?.ray(e.clientX, e.clientY);
    if (!r || Math.abs(r.d[2]) < 1e-5) return null;
    const t = (z - r.o[2]) / r.d[2];
    return t > 0 && t < 80 ? (Math.atan2(r.o[1] + r.d[1] * t - f.y, r.o[0] + r.d[0] * t - f.x) * 180) / Math.PI : null;
  };
  useWindowDrag(
    !!live,
    (e) => {
      const a = ang(e);
      if (a == null || !lv.current) return;
      const deg = normRot(snapTurn(r0 + a - lv.current.a0, e.shiftKey) - r0);
      put({ ...lv.current, deg });
      pose.current?.turn(f.id, normRot(r0 + deg));
    },
    () => {
      const d = lv.current?.deg;
      put(null);
      if (d) onTurn(withRot(f, r0 + d));
      else pose.current?.turn(f.id, null);
    },
    () => {
      put(null);
      pose.current?.turn(f.id, null);
    },
  );
  const now = normRot(r0 + (live?.deg ?? 0));
  const { w, l } = furnSize(f);
  const R = Math.hypot(w, l) / 2 + 0.2;
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return cam?.project(f.x + R * Math.cos(a), f.y + R * Math.sin(a), z) ?? null;
  };
  // Depan benda = sumbu +v lokal.
  const h = at(now + 90);
  const ring = Array.from({ length: 49 }, (_, i) => at(i * 7.5));
  const s = mobile ? 16 : 12;
  return (
    <svg ref={svg} className="pointer-events-none absolute inset-0 z-10 h-full w-full" data-testid="furn-turn3d">
      {ring.map((p, i) => {
        const q = ring[i + 1];
        return p && q ? <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke={C} strokeOpacity={0.7} strokeWidth={1.5} strokeDasharray="5 4" /> : null;
      })}
      {h && (
        <g
          className="pointer-events-auto cursor-grab"
          style={{ touchAction: 'none' }}
          data-testid="furn-turn3d-grip"
          aria-label="Putar furniture"
          onPointerDown={(e) => {
            const a = e.button === 0 ? ang(e) : null;
            if (a == null) return;
            e.stopPropagation();
            e.preventDefault();
            // Kursor tetap milik pegangan ini, supaya nama benda lain di 3D tidak ikut muncul.
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* sentuhan tiruan tidak bisa ditangkap */
            }
            put({ a0: a, deg: 0 });
          }}
        >
          <circle cx={h[0]} cy={h[1]} r={s * 1.6} fill="transparent" />
          <TurnIcon x={h[0]} y={h[1]} r={s} on={!!live} />
        </g>
      )}
      {live && h && (
        <text x={h[0]} y={h[1] - s * 1.7} textAnchor="middle" fontSize={14} fontWeight={700} fill={C} stroke="#fff" strokeWidth={3} paintOrder="stroke" data-testid="furn-turn3d-deg">
          {now}°
        </text>
      )}
    </svg>
  );
});
