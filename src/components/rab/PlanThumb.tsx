'use client';
/**
 * Denah kecil bergaya gambar teknik untuk card DWG Editor: dinding berarsir, pintu & jendela, kolom induk, dan dimensi P × L.
 * `angle` = putaran denah (derajat) yang terakhir dipakai di editor; kompas card memakai angka yang sama.
 */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import { calcView } from '@/lib/rab/rabAreaRoom';
import { drawFloor, drawWallT, floorKey, floorsOf, roomPolyOf } from '@/lib/rab/rabPlan';
import { fmt } from '@/lib/rab/rabRooms';
import { buildingDims, columnsOf } from '@/lib/rab/rabStructure';

type Pt = [number, number];
/** Ukuran kotak gambar, jarak garis dimensi dari dinding, dan ruang di keempat sisi denah (dimensi termasuk di dalamnya). */
const [BOX, DIM, PAD] = [200, 13, 38];
const DIM_LINE = '#E0AC00';

const angleKey = (rabId: string) => `rabku.dwg.angle.${rabId}`;
/** Putaran denah terakhir di editor, disimpan per perangkat (bukan data denah). */
export function savedPlanAngle(rabId?: string): number {
  if (!rabId || typeof window === 'undefined') return 0;
  try {
    const v = Number(window.localStorage.getItem(angleKey(rabId)));
    return v > 0 && v < 360 ? v : 0;
  } catch {
    return 0;
  }
}
export function savePlanAngle(rabId: string, deg: number) {
  try {
    if (deg) window.localStorage.setItem(angleKey(rabId), String(deg));
    else window.localStorage.removeItem(angleKey(rabId));
  } catch {
    /* abaikan */
  }
}

export function PlanThumb({ site: full, angle = 0, className }: { site: RabSiteModel; angle?: number; className?: string }) {
  const hatch = `h${React.useId().replace(/\W/g, '')}`;
  const g = React.useMemo(() => {
    const site = calcView(full);
    const low = floorsOf(site)[0];
    const d = drawFloor(full, low, { stairInd: false });
    const t = drawWallT(full);
    const polys = site.rooms.flatMap((r) => {
      const rc = d.pos.get(r.id);
      return rc ? [{ low: floorKey(r) === low, pts: roomPolyOf(r, rc) as Pt[] }] : [];
    });
    const dims = buildingDims(full).all;
    if (!dims || !polys.length) return null;
    const range = (ps: Pt[], i: 0 | 1) => [Math.min(...ps.map((p) => p[i])) - t / 2, Math.max(...ps.map((p) => p[i])) + t / 2];
    const all = polys.flatMap((p) => p.pts);
    const [[x0, x1], [y0, y1]] = [range(all, 0), range(all, 1)];
    const doors = d.prims.filter((p) => p.layer === 'PINTU' || p.layer === 'JENDELA');
    return { d, t, dims, box: [x0, y0, x1, y1], doors, upper: polys.filter((p) => !p.low), cols: columnsOf(full, low, d.pos).filter((c) => c.kind === 'K1') };
  }, [full]);
  if (!g) return null;
  const [x0, y0, x1, y1] = g.box;
  const rad = (angle * Math.PI) / 180;
  const [c, s] = [Math.abs(Math.cos(rad)), Math.abs(Math.sin(rad))];
  const [w, h] = [x1 - x0, y1 - y0];
  const room = BOX - 2 * PAD * (c + s);
  const k = Math.min(room / (c * w + s * h), room / (s * w + c * h));
  const X = (x: number) => (x - x0) * k;
  const Y = (y: number) => (y - y0) * k;
  const pts = (ps: readonly (readonly number[])[]) => ps.map(([x, y]) => `${X(x).toFixed(2)},${Y(y).toFixed(2)}`).join(' ');
  const [W, H] = [w * k, h * k];
  /** Angka dimensi selalu terbaca dari bawah atau kanan walau denah diputar. */
  const upright = (deg: number) => {
    const a = (((deg + angle) % 360) + 360) % 360;
    return a >= 90 && a < 270 ? deg + 180 : deg;
  };
  const tick = (x: number, y: number) => `M ${x - 3} ${y + 3} L ${x + 3} ${y - 3}`;
  const col = Math.max(g.t * k, 4.5);
  const label = (v: number, x: number, y: number, deg: number) => (
    <text transform={`translate(${x} ${y}) rotate(${upright(deg)})`} textAnchor="middle" dominantBaseline="central" fontSize={9.5} fontWeight={600} className="fill-[#7a5c00] dark:fill-[#FAD000]">
      {fmt(v)} m
    </text>
  );
  return (
    <svg viewBox={`0 0 ${BOX} ${BOX}`} className={className} role="img" aria-label={`Denah ${fmt(g.dims.l_outer)} × ${fmt(g.dims.p_outer)} m${angle ? `, diputar ${angle}°` : ''}`} data-testid="plan-thumb" data-angle={angle}>
      <defs>
        <pattern id={hatch} width={2.6} height={2.6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M 0 0 V 2.6" className="stroke-slate-400" strokeWidth={0.7} />
        </pattern>
      </defs>
      <g transform={`translate(${BOX / 2} ${BOX / 2}) rotate(${angle}) translate(${-W / 2} ${-H / 2})`}>
        {g.upper.map((p, i) => (
          <polygon key={`u${i}`} points={pts(p.pts)} fill="none" className="stroke-slate-300" strokeWidth={0.6} strokeDasharray="3 2" />
        ))}
        <g className="fill-surface stroke-slate-700" strokeWidth={0.8} strokeLinejoin="round">
          {(g.d.bands || []).map((b, i) => (
            <polygon key={i} points={pts(b)} />
          ))}
        </g>
        {/* Isi putih di atas garis menutup sambungan antar ruas, lalu arsir. */}
        <g stroke="none">
          {(g.d.bands || []).map((b, i) => (
            <polygon key={i} points={pts(b)} className="fill-surface" />
          ))}
          {(g.d.bands || []).map((b, i) => (
            <polygon key={i} points={pts(b)} fill={`url(#${hatch})`} />
          ))}
        </g>
        <g fill="none" className="stroke-slate-500" strokeWidth={0.6}>
          {g.doors.map((p, i) => {
            if (p.k === 'L') return <path key={i} d={`M ${X(p.x1)} ${Y(p.y1)} L ${X(p.x2)} ${Y(p.y2)}`} />;
            if (p.k !== 'A') return null;
            const at = (a: number) => `${X(p.cx + p.r * Math.cos((a * Math.PI) / 180))} ${Y(p.cy + p.r * Math.sin((a * Math.PI) / 180))}`;
            const sweep = (((p.a1 - p.a0) % 360) + 360) % 360;
            return <path key={i} d={`M ${at(p.a0)} A ${p.r * k} ${p.r * k} 0 ${sweep > 180 ? 1 : 0} 1 ${at(p.a1)}`} />;
          })}
        </g>
        <g className="fill-slate-100 stroke-slate-700" strokeWidth={0.8}>
          {g.cols.map((q, i) => (
            <rect key={i} x={X(q.x) - col / 2} y={Y(q.y) - col / 2} width={col} height={col} />
          ))}
        </g>
        <path
          d={`M 0 ${-DIM} H ${W} M ${-DIM} 0 V ${H} M 0 ${-DIM - 5} V ${-DIM + 7} M ${W} ${-DIM - 5} V ${-DIM + 7} M ${-DIM - 5} 0 H ${-DIM + 7} M ${-DIM - 5} ${H} H ${-DIM + 7} ${tick(0, -DIM)} ${tick(W, -DIM)} ${tick(-DIM, 0)} ${tick(-DIM, H)}`}
          stroke={DIM_LINE}
          strokeWidth={0.9}
          fill="none"
        />
        {label(g.dims.l_outer, W / 2, -DIM - 8.5, 0)}
        {label(g.dims.p_outer, -DIM - 8.5, H / 2, -90)}
      </g>
    </svg>
  );
}

/** Kompas card: jarum dan huruf U ikut putaran denah, hurufnya tetap tegak. */
export function PlanCompass({ angle = 0, className }: { angle?: number; className?: string }) {
  const rad = (angle * Math.PI) / 180;
  return (
    <svg viewBox="-28 -28 56 56" className={className} role="img" aria-label={angle ? `Utara diputar ${angle}°` : 'Utara di atas'} data-testid="dwg-compass" data-angle={angle}>
      <g transform={`rotate(${angle})`} fill="none">
        <path d="M 0 -19 V 19 M -19 0 H 19" stroke={DIM_LINE} strokeWidth={0.7} />
        <circle r={15} className="fill-surface stroke-slate-800" strokeWidth={1.1} />
        <circle r={12} stroke={DIM_LINE} strokeOpacity={0.6} strokeWidth={0.7} />
        <path d="M 0 -9.5 L 3.4 0 H -3.4 Z" fill="#F5B800" className="stroke-slate-800" strokeWidth={0.8} strokeLinejoin="round" />
        <path d="M 0 9.5 L 3.4 0 H -3.4 Z" className="fill-surface stroke-slate-800" strokeWidth={0.8} strokeLinejoin="round" />
      </g>
      <text x={Math.sin(rad) * 23.5} y={-Math.cos(rad) * 23.5} textAnchor="middle" dominantBaseline="central" fontSize={9} fontWeight={700} className="fill-[#7a5c00] dark:fill-[#FAD000]">
        U
      </text>
    </svg>
  );
}
