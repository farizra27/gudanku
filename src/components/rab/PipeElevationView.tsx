'use client';

/**
 * Revisi 14 Des: Tampak pemipaan dari mata angin (Utara/Selatan/Timur/Barat). Sumbu tegak = tinggi dari ±0,00
 * (dasar lantai + elevasi titik). Titik pipa bisa diseret ke atas/bawah untuk mengubah elevasinya (kelipatan 5 cm).
 */
import React, { useMemo, useRef, useState } from 'react';
import type { RabSiteModel } from '@/types/rab';
import { elevColor, elevMax, floorBase, pipeKnees, zAt } from '@/lib/rab/rabPlumbing';
import { floorKey, layoutSite, roomPolyOf } from '@/lib/rab/rabPlan';
import { floorName } from '@/lib/rab/rabFloors';
import { PIPE_VIEW_LABEL, type PipeView } from './PlumbingPanel';

type Side = Exclude<PipeView, 'PLAN'>;
/** Sumbu mendatar tampak: Selatan → x, Utara → −x, Timur → −y, Barat → y (kanan gambar = tangan kanan pengamat). */
const H: Record<Side, (x: number, y: number) => number> = { S: (x) => x, U: (x) => -x, T: (_x, y) => -y, B: (_x, y) => y };

export function PipeElevationView({ site, view, readOnly, onChange }: { site: RabSiteModel; view: Side; readOnly?: boolean; onChange: (s: RabSiteModel) => void }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ pid: string; i: number; z: number } | null>(null);
  const h = H[view];
  const floors = useMemo(() => [...new Set(site.rooms.map(floorKey))].sort((a, b) => a - b), [site.rooms]);
  const pos = useMemo(() => layoutSite(site), [site]);
  const pipes = (site.plumbing?.pipes || []).filter((p) => !p.vert && p.pts.length >= 1);
  const zOf = (pid: string, i: number, base: number) => (drag && drag.pid === pid && drag.i === i ? drag.z : base);

  // Batas gambar: lantai (kotak ruangan per lantai) + pipa.
  const blocks = floors.map((f) => {
    const hs = site.rooms.filter((r) => floorKey(r) === f);
    let a = Infinity;
    let b = -Infinity;
    for (const r of hs) {
      const rc = pos.get(r.id);
      if (!rc) continue;
      for (const [x, y] of roomPolyOf(r, rc)) {
        a = Math.min(a, h(x, y));
        b = Math.max(b, h(x, y));
      }
    }
    const base = floorBase(site, f);
    return { f, a, b, base, top: base + elevMax(site, f) / 100 };
  });
  let x0 = Math.min(...blocks.map((k) => k.a), Infinity);
  let x1 = Math.max(...blocks.map((k) => k.b), -Infinity);
  let y0 = -1;
  let y1 = Math.max(3, ...blocks.map((k) => k.top));
  for (const p of pipes) {
    const base = floorBase(site, p.floor);
    p.pts.forEach(([x, y], i) => {
      x0 = Math.min(x0, h(x, y));
      x1 = Math.max(x1, h(x, y));
      y0 = Math.min(y0, base + zAt(p, i) / 100);
      y1 = Math.max(y1, base + zAt(p, i) / 100);
    });
  }
  if (!Number.isFinite(x0)) {
    x0 = 0;
    x1 = 10;
  }
  const pad = 1;
  const vb = { x: x0 - pad, y: -(y1 + pad), w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };

  const toZ = (clientY: number, base: number): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const pt = svg.createSVGPoint();
    pt.x = 0;
    pt.y = clientY;
    const m = svg.getScreenCTM();
    if (!m) return 0;
    const w = pt.matrixTransform(m.inverse());
    return Math.round(((-w.y - base) * 100) / 5) * 5;
  };

  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-white" data-testid="pipe-elevation-view">
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700">
        {PIPE_VIEW_LABEL[view]}
        <span className="text-xs font-normal text-slate-500">tinggi dari ±0,00 · {readOnly ? 'hanya lihat' : 'seret titik pipa ke atas/bawah untuk ubah elevasi'}</span>
      </div>
      <svg
        ref={svgRef}
        className="min-h-0 flex-1 touch-none"
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerMove={(e) => {
          if (!drag) return;
          const p = pipes.find((x) => x.id === drag.pid);
          if (!p) return;
          const base = floorBase(site, p.floor);
          const z = Math.max(-300, Math.min(elevMax(site, p.floor), toZ(e.clientY, base)));
          if (z !== drag.z) setDrag({ ...drag, z });
        }}
        onPointerUp={() => {
          if (!drag || !site.plumbing) return setDrag(null);
          const pl = site.plumbing;
          onChange({
            ...site,
            plumbing: {
              ...pl,
              pipes: pl.pipes.map((p) => {
                if (p.id !== drag.pid) return p;
                const z = p.pts.map((_, i) => (i === drag.i ? drag.z : zAt(p, i)));
                return { ...p, z };
              }),
            },
          });
          setDrag(null);
        }}
      >
        {/* tanah & lantai */}
        <line x1={vb.x} x2={vb.x + vb.w} y1={0} y2={0} stroke="#78716c" strokeWidth={0.03} />
        <text x={vb.x + 0.1} y={-0.08} fontSize={0.18} fill="#57534e">±0,00</text>
        {blocks.map((k) =>
          Number.isFinite(k.a) ? (
            <g key={k.f}>
              <rect x={k.a} y={-k.top} width={k.b - k.a} height={k.top - k.base} fill="#fef9c3" fillOpacity={0.35} stroke="#cbd5e1" strokeWidth={0.02} />
              <line x1={vb.x} x2={vb.x + vb.w} y1={-k.base} y2={-k.base} stroke="#94a3b8" strokeWidth={0.015} strokeDasharray="0.1 0.08" />
              <text x={k.a + 0.1} y={-k.base - 0.1} fontSize={0.16} fill="#475569">
                {floorName(site, k.f)} (+{k.base.toLocaleString('id-ID', { maximumFractionDigits: 2 })})
              </text>
            </g>
          ) : null
        )}
        {pipes.map((p) => {
          const base = floorBase(site, p.floor);
          const mx = elevMax(site, p.floor);
          const P = p.pts.map(([x, y], i) => ({ u: h(x, y), v: base + zOf(p.id, i, zAt(p, i)) / 100, z: zOf(p.id, i, zAt(p, i)) }));
          const knees = new Map(pipeKnees({ ...p, z: P.map((q) => q.z) }).map((k) => [k.i, k.deg]));
          return (
            <g key={p.id} data-testid="elev-pipe">
              {P.slice(1).map((q, i) => (
                <line key={i} x1={P[i].u} y1={-P[i].v} x2={q.u} y2={-q.v} stroke={elevColor(p.kind, (P[i].z + q.z) / 2, mx)} strokeWidth={0.06} strokeLinecap="round" />
              ))}
              {P.map((q, i) => (
                <g key={i}>
                  <circle
                    cx={q.u}
                    cy={-q.v}
                    r={0.09}
                    fill="#ffffff"
                    stroke={elevColor(p.kind, q.z, mx)}
                    strokeWidth={0.04}
                    className={readOnly ? '' : 'cursor-ns-resize'}
                    data-testid="elev-pt"
                    onPointerDown={(e) => {
                      if (readOnly) return;
                      e.stopPropagation();
                      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                      setDrag({ pid: p.id, i, z: q.z });
                    }}
                  />
                  <text x={q.u + 0.13} y={-q.v - 0.1} fontSize={0.13} fill="#334155">
                    {`${q.z > 0 ? '+' : ''}${q.z}`}
                    {knees.has(i) ? ` · K${knees.get(i)}` : ''}
                  </text>
                </g>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
