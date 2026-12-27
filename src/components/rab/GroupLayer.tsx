'use client';
/** 27 Des: grup ruangan di kanvas 2D: garis luar, satu anchor yang bisa digeser, dan pegangan putar. */
import React from 'react';
import type { RabRoomGroup, RabSiteModel } from '@/types/rab';
import { bboxOf, normRot, rotatePt, type Pt } from '@/lib/rab/rabGeom';
import { groupAnchor, groupPolys } from '@/lib/rab/rabGroup';

type XY = { x: number; y: number };
const str = (pts: Pt[]) => pts.map((p) => p.join(',')).join(' ');
const C = '#0369a1';
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Kelipatan 1°, menempel ke kelipatan 15° bila dekat; Shift = selalu kelipatan 15°. */
export const snapTurn = (deg: number, shift: boolean): number => {
  const n = Math.round(deg / 15) * 15;
  return normRot(shift || Math.abs(deg - n) < 3 ? n : Math.round(deg));
};

export function GroupLayer({ site, floor, group, k, angle, toWorld, readOnly, inside, bare, ghost, onTurn, onAnchor }: { site: RabSiteModel; floor: number; group: RabRoomGroup; k: number; angle: number; toWorld: (cx: number, cy: number) => XY; readOnly: boolean; /** Satu ruangan di dalam grup sedang diubah sendiri. */ inside: boolean; /** Pilihan sementara: garis luarnya sudah digambar kanvas, cukup tampil saat bergerak. */ bare?: boolean; ghost: Pt | null; onTurn: (deg: number) => void; onAnchor: (p: Pt | undefined) => void }) {
  const polys = React.useMemo(() => groupPolys(site, group.room_ids, floor).map((p) => p.poly), [site, group, floor]);
  const home = React.useMemo(() => groupAnchor(site, group), [site, group]);
  const [turn, setTurn] = React.useState<{ a0: number; deg: number; finger: number } | null>(null);
  const [pin, setPin] = React.useState<{ p: Pt; finger: number; moved: boolean; hint: string } | null>(null);
  const [dx, dy] = ghost ?? [0, 0];
  const c: Pt = pin?.p ?? [home[0] + dx, home[1] + dy];
  const rot0 = group.rot || 0;
  const deg = turn?.deg ?? 0;
  const live = polys.map((p) => p.map((q): Pt => (deg ? rotatePt(q, deg, home) : [q[0] + dx, q[1] + dy])));
  const busy = !!turn || !!ghost;
  // Pegangan putar di sisi atas layar, sedikit di luar grup.
  const up = rotatePt([0, -1], -angle);
  // Grup besar: lengannya dibatasi supaya pegangannya tidak keluar layar atau tertutup bar.
  const reach = Math.min(5 * k, Math.max(0.5 * k, ...polys.flat().map((q) => (q[0] - home[0]) * up[0] + (q[1] - home[1]) * up[1])) + 0.75 * k);
  const h: Pt = rotatePt([c[0] + up[0] * reach, c[1] + up[1] * reach], deg, c);
  const at = (e: React.PointerEvent) => toWorld(e.clientX, e.clientY);
  const ang = (q: XY) => (Math.atan2(q.y - home[1], q.x - home[0]) * 180) / Math.PI;

  const snapPin = (q: XY): { p: Pt; hint: string } => {
    const pts = polys.flat();
    const b = pts.length ? bboxOf(pts) : null;
    const list: [Pt, string][] = [
      ...pts.map((p): [Pt, string] => [p, 'Sudut ruangan']),
      ...(b ? ([[[r3((b.x0 + b.x1) / 2), r3((b.y0 + b.y1) / 2)], 'Titik tengah']] as [Pt, string][]) : []),
    ];
    const hit = list.map(([p, s]) => ({ p, s, d: Math.hypot(p[0] - q.x, p[1] - q.y) })).sort((x, y) => x.d - y.d)[0];
    if (hit && hit.d < 0.25) return { p: [r3(hit.p[0]), r3(hit.p[1])], hint: hit.s };
    return { p: [Math.round(q.x * 20) / 20, Math.round(q.y * 20) / 20], hint: '' };
  };
  const label = (p: Pt, text: string, id: string) => (
    <text x={p[0]} y={p[1]} transform={`rotate(${-angle} ${p[0]} ${p[1]})`} dy={-0.3 * k} fontSize={0.24 * k} fontWeight={700} textAnchor="middle" fill={C} stroke="#fff" strokeWidth={0.07 * k} paintOrder="stroke" pointerEvents="none" data-testid={id}>
      {text}
    </text>
  );
  return (
    <g data-testid="group-layer">
      {(!bare || busy) && live.map((p, i) => (
        <polygon key={i} points={str(p)} fill={C} fillOpacity={busy ? 0.16 : inside ? 0 : 0.07} stroke={C} strokeWidth={(inside ? 0.03 : 0.05) * k} strokeDasharray={inside ? `${0.12 * k} ${0.08 * k}` : undefined} strokeLinejoin="round" pointerEvents="none" data-testid="group-outline" />
      ))}
      {!readOnly && !inside && polys.length > 0 && (
        <>
          <line x1={c[0]} y1={c[1]} x2={h[0]} y2={h[1]} stroke={C} strokeWidth={0.025 * k} strokeDasharray={`${0.08 * k} ${0.06 * k}`} pointerEvents="none" />
          <g
            className="cursor-grab"
            data-testid="group-rotate"
            aria-label={`Putar ${group.name}`}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              setTurn({ a0: ang(at(e)), deg: 0, finger: e.pointerId });
            }}
            onPointerMove={(e) => {
              if (!turn || e.pointerId !== turn.finger) return;
              e.stopPropagation();
              setTurn({ ...turn, deg: normRot(snapTurn(rot0 + ang(at(e)) - turn.a0, e.shiftKey) - rot0) });
            }}
            onPointerUp={(e) => {
              if (!turn || e.pointerId !== turn.finger) return;
              e.stopPropagation();
              if (turn.deg) onTurn(turn.deg);
              setTurn(null);
            }}
            onPointerCancel={() => setTurn(null)}
          >
            <circle cx={h[0]} cy={h[1]} r={0.42 * k} fill="transparent" />
            <circle cx={h[0]} cy={h[1]} r={0.2 * k} fill={turn ? C : '#fff'} stroke={C} strokeWidth={0.04 * k} />
            <path d={`M${h[0] - 0.09 * k} ${h[1] + 0.03 * k}a${0.095 * k} ${0.095 * k} 0 1 1 ${0.05 * k} ${0.055 * k}M${h[0] - 0.13 * k} ${h[1] - 0.02 * k}l${0.04 * k} ${0.055 * k}l${0.055 * k} ${-0.04 * k}`} fill="none" stroke={turn ? '#fff' : C} strokeWidth={0.028 * k} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
          </g>
          {turn && label(h, `${normRot(rot0 + deg)}°`, 'group-live-deg')}
          <g
            className="cursor-move"
            data-testid="group-anchor"
            aria-label={`Anchor ${group.name}`}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              setPin({ p: home, finger: e.pointerId, moved: false, hint: '' });
            }}
            onPointerMove={(e) => {
              if (!pin || e.pointerId !== pin.finger) return;
              e.stopPropagation();
              const q = at(e);
              if (!pin.moved && Math.hypot(q.x - home[0], q.y - home[1]) < 0.06 * k) return;
              setPin({ ...pin, ...snapPin(q), moved: true });
            }}
            onPointerUp={(e) => {
              if (!pin || e.pointerId !== pin.finger) return;
              e.stopPropagation();
              if (pin.moved) onAnchor(pin.hint === 'Titik tengah' ? undefined : pin.p);
              setPin(null);
            }}
            onPointerCancel={() => setPin(null)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onAnchor(undefined);
            }}
          >
            <title>Anchor: titik putar. Seret untuk memindahkan, klik dua kali untuk kembali ke tengah.</title>
            <circle cx={c[0]} cy={c[1]} r={0.38 * k} fill="transparent" />
            <circle cx={c[0]} cy={c[1]} r={0.15 * k} fill="#fff" stroke={C} strokeWidth={0.045 * k} />
            <path d={`M${c[0] - 0.27 * k} ${c[1]}h${0.54 * k}M${c[0]} ${c[1] - 0.27 * k}v${0.54 * k}`} stroke={C} strokeWidth={0.035 * k} pointerEvents="none" />
            <circle cx={c[0]} cy={c[1]} r={0.045 * k} fill={C} pointerEvents="none" />
          </g>
          {pin?.hint && label(c, pin.hint, 'group-pin-hint')}
        </>
      )}
    </g>
  );
}
