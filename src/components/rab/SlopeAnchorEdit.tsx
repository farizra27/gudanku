'use client';
/**
 * Revisi 20 Des: anchor point kelandaian di kanvas denah (ruangan terpilih yang lantainya miring).
 * Garis melintang (sejajar sisi bibir) bisa di-drag; posisinya snap tiap 5 cm & ke tengah ruangan.
 * Label: jarak sisi bibir → anchor (bagian miring) dan anchor → sisi seberang (bagian datar), dalam meter.
 */
import React from 'react';
import type { RabRoom } from '@/types/rab';
import { slopeAnchor } from '@/lib/rab/rabPeil';
import type { Pt } from '@/lib/rab/rabGeom';

const f2 = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Snap jarak anchor: kelipatan 5 cm, menempel ke tengah (±8 cm) dan ke sisi seberang. */
export function snapAnchor(S: number, D: number): number {
  let s = Math.round(S / 0.05) * 0.05;
  if (Math.abs(S - D / 2) < 0.08) s = D / 2;
  if (D - S < 0.08) s = D;
  return Math.round(Math.max(0.05, Math.min(D, s)) * 1000) / 1000;
}

export function SlopeAnchorEdit({
  room,
  poly,
  toWorld,
  k,
  onCommit,
}: {
  room: RabRoom;
  poly: Pt[];
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  /** Skala ukuran (font dots / 100). */
  k: number;
  onCommit: (S: number | undefined) => void;
}) {
  const [live, setLive] = React.useState<number | null>(null);
  const an0 = slopeAnchor(room, poly);
  if (!an0) return null;
  const S = live ?? an0.S;
  const P = (t: number, s: number): Pt => [an0.A[0] + (an0.B[0] - an0.A[0]) * t + an0.n[0] * s, an0.A[1] + (an0.B[1] - an0.A[1]) * t + an0.n[1] * s];
  // Ujung garis anchor = proyeksi lebar ruangan (dari slopeAnchor) digeser ke jarak S.
  const a: Pt = [an0.a[0] + an0.n[0] * (S - an0.S), an0.a[1] + an0.n[1] * (S - an0.S)];
  const b: Pt = [an0.b[0] + an0.n[0] * (S - an0.S), an0.b[1] + an0.n[1] * (S - an0.S)];
  const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  void P;
  const sAt = (cx: number, cy: number) => {
    const w = toWorld(cx, cy);
    return snapAnchor((w.x - an0.A[0]) * an0.n[0] + (w.y - an0.A[1]) * an0.n[1], an0.D);
  };
  const lipMid: Pt = [m[0] - an0.n[0] * S, m[1] - an0.n[1] * S];
  const farMid: Pt = [m[0] + an0.n[0] * (an0.D - S), m[1] + an0.n[1] * (an0.D - S)];
  const fs = 0.13 * k;
  const off = 0.18 * k;
  const ux = (b[0] - a[0]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
  const uy = (b[1] - a[1]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
  return (
    <g data-testid="slope-anchor">
      {/* dimensi sisi bibir – anchor – sisi seberang */}
      <line x1={lipMid[0] + ux * off} y1={lipMid[1] + uy * off} x2={m[0] + ux * off} y2={m[1] + uy * off} stroke="#0284c7" strokeWidth={0.02 * k} />
      <line x1={m[0] + ux * off} y1={m[1] + uy * off} x2={farMid[0] + ux * off} y2={farMid[1] + uy * off} stroke="#64748b" strokeWidth={0.02 * k} strokeDasharray={`${0.06 * k} ${0.05 * k}`} />
      <text
        x={(lipMid[0] + m[0]) / 2 + ux * (off + 0.16 * k)}
        y={(lipMid[1] + m[1]) / 2 + uy * (off + 0.16 * k)}
        fontSize={fs}
        fontWeight={800}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#0369a1"
        pointerEvents="none"
        data-testid="slope-anchor-miring"
      >
        miring {f2(S)} m
      </text>
      <text
        x={(m[0] + farMid[0]) / 2 + ux * (off + 0.16 * k)}
        y={(m[1] + farMid[1]) / 2 + uy * (off + 0.16 * k)}
        fontSize={fs}
        fontWeight={700}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#475569"
        pointerEvents="none"
        data-testid="slope-anchor-datar"
      >
        datar {f2(Math.max(0, an0.D - S))} m
      </text>
      <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#0284c7" strokeWidth={0.035 * k} strokeDasharray={`${0.12 * k} ${0.07 * k}`} pointerEvents="none" />
      {/* garis tebal transparan = area drag */}
      <line
        x1={a[0]}
        y1={a[1]}
        x2={b[0]}
        y2={b[1]}
        stroke="transparent"
        strokeWidth={0.25 * k}
        style={{ cursor: Math.abs(an0.n[0]) > Math.abs(an0.n[1]) ? 'ew-resize' : 'ns-resize' }}
        data-testid="slope-anchor-line"
        onPointerDown={(e) => {
          if (e.ctrlKey || e.metaKey) return;
          e.stopPropagation();
          (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
          setLive(sAt(e.clientX, e.clientY));
        }}
        onPointerMove={(e) => {
          if (live == null) return;
          e.stopPropagation();
          setLive(sAt(e.clientX, e.clientY));
        }}
        onPointerUp={(e) => {
          if (live == null) return;
          e.stopPropagation();
          const v = sAt(e.clientX, e.clientY);
          setLive(null);
          onCommit(v >= an0.D - 1e-3 ? undefined : v);
        }}
        onPointerCancel={() => setLive(null)}
      />
      <circle cx={m[0]} cy={m[1]} r={0.12 * k} fill="#ffffff" stroke="#0284c7" strokeWidth={0.035 * k} pointerEvents="none" />
      <text x={m[0]} y={m[1]} fontSize={0.1 * k} fontWeight={900} textAnchor="middle" dominantBaseline="central" fill="#0284c7" pointerEvents="none">
        ⚓
      </text>
    </g>
  );
}
