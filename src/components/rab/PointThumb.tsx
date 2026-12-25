'use client';
/** Gambar kecil titik pemipaan: tampak denah (2D) & isometrik (3D), dari bentuk yang sama dengan di kanvas. */
import React from 'react';
import type { RabPlumbPoint } from '@/types/rab';
import type { P3 } from '@/lib/rab/rab3d';
import { pointParts } from '@/lib/rab/rab3dSan';
import { sanPrims } from '@/lib/rab/rabPlumbing';

type XY = [number, number];
const iso = ([x, y, z]: P3): XY => [(x - y) * 0.866, (x + y) * 0.5 - z];
const tone = (c: string, k: number) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('')}`;
const fit = (pts: XY[], pad: number) => {
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.max(x1 - x0, y1 - y0) || 1;
  return { s, box: `${x0 - s * pad} ${y0 - s * pad} ${x1 - x0 + 2 * s * pad} ${y1 - y0 + 2 * s * pad}` };
};
const poly = (p: XY[]) => p.map((q) => q.map((v) => v.toFixed(4)).join()).join(' ');

/** Tampak denah. */
export function PointPlan({ q, className = 'h-12 w-full' }: { q: RabPlumbPoint; className?: string }) {
  const prims = sanPrims(q).filter((p) => p.k !== 'T');
  const pts = prims.flatMap((p): XY[] => (p.k === 'L' ? [[p.x1, p.y1], [p.x2, p.y2]] : p.k === 'A' ? [[p.cx - p.r, p.cy - p.r], [p.cx + p.r, p.cy + p.r]] : []));
  const { s, box } = fit(pts, 0.06);
  return (
    <svg viewBox={box} className={`text-slate-600 ${className}`} aria-hidden>
      {prims.map((p, i) =>
        p.k === 'L' ? <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke="currentColor" strokeWidth={s * (p.w ? 0.026 : 0.016)} strokeLinecap="round" /> : p.k === 'A' ? <circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill="none" stroke="currentColor" strokeWidth={s * 0.018} /> : null
      )}
    </svg>
  );
}

/** Tampak 3D (isometrik). */
export function PointIso({ q, className = 'h-12 w-full' }: { q: RabPlumbPoint; className?: string }) {
  const { box, shapes } = React.useMemo(() => {
    const pts: XY[] = [];
    const list: { d: number; el: React.ReactNode }[] = [];
    pointParts(q, 0).forEach((p, i) => {
      const s = p.solid;
      if (s.type === 'obox') {
        const [a, b, c, e] = [s.x - s.w / 2, s.x + s.w / 2, s.y - s.l / 2, s.y + s.l / 2];
        const top = ([[a, c], [b, c], [b, e], [a, e]] as XY[]).map(([x, y]) => iso([x, y, s.z1]));
        const right = [iso([b, c, s.z1]), iso([b, e, s.z1]), iso([b, e, s.z0]), iso([b, c, s.z0])];
        const front = [iso([a, e, s.z1]), iso([b, e, s.z1]), iso([b, e, s.z0]), iso([a, e, s.z0])];
        pts.push(...top, ...right, ...front);
        list.push({ d: b + e + (s.z0 + s.z1) * 0.9, el: <g key={i}><polygon points={poly(front)} fill={tone(p.color, 0.86)} /><polygon points={poly(right)} fill={tone(p.color, 0.7)} /><polygon points={poly(top)} fill={p.color} /></g> });
      } else if (s.type === 'tube') {
        const [m, n] = [iso(s.a), iso(s.b)];
        for (const v of [m, n]) pts.push([v[0] - s.r, v[1] - s.r], [v[0] + s.r, v[1] + s.r]);
        list.push({ d: Math.max(s.a[0] + s.a[1], s.b[0] + s.b[1]) + (s.a[2] + s.b[2]) * 0.9 + s.r, el: <g key={i} strokeLinecap="round"><line x1={m[0]} y1={m[1]} x2={n[0]} y2={n[1]} stroke={tone(p.color, 0.72)} strokeWidth={s.r * 2} /><line x1={m[0]} y1={m[1]} x2={n[0]} y2={n[1]} stroke={p.color} strokeWidth={s.r * 1.1} /></g> });
      } else if (s.type === 'cyl') {
        const [m, n] = [iso([s.x, s.y, s.z0]), iso([s.x, s.y, s.z1])];
        const [rx, ry] = [s.r * 1.22, s.r * 0.707];
        pts.push([m[0] - rx, m[1] + ry], [n[0] + rx, n[1] - ry]);
        list.push({ d: s.x + s.y + (s.z0 + s.z1) * 0.9 + s.r, el: <g key={i}><path d={`M${n[0] - rx} ${n[1]} V${m[1]} A${rx} ${ry} 0 0 0 ${m[0] + rx} ${m[1]} V${n[1]} Z`} fill={tone(p.color, 0.74)} /><ellipse cx={n[0]} cy={n[1]} rx={rx} ry={ry} fill={p.color} /></g> });
      }
    });
    return { box: fit(pts, 0.05).box, shapes: (q.kind === 'FLOOR_DRAIN' ? list : list.sort((a, b) => a.d - b.d)).map((x) => x.el) };
  }, [q]);
  return (
    <svg viewBox={box} className={className} aria-hidden>
      {shapes}
    </svg>
  );
}
