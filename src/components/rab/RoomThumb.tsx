'use client';

/**
 * Gambar kecil ruangan persis seperti di Editor DWG: bentuk lantainya, dinding, pintu, jendela, tangga, dan perabotnya.
 * Tiap lantai digambar sekali lalu dipotong per ruangan menjadi dua garis SVG, jadi ringan walau ruangannya banyak.
 */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import { drawFloor, floorKey, roomPolyOf } from '@/lib/rab/rabPlan';

type Pt = [number, number];
export interface RoomShot {
  box: string;
  floor: string;
  walls: string;
  lines: string;
}
const LINES = new Set(['PINTU', 'JENDELA', 'TANGGA', 'FURNITUR', 'SANITASI']);
const n2 = (v: number) => Math.round(v * 100) / 100;
const path = (ps: readonly (readonly number[])[]) => `M${ps.map((p) => `${n2(p[0])} ${n2(p[1])}`).join('L')}Z`;

export function roomShots(site: RabSiteModel): Map<string, RoomShot> {
  const out = new Map<string, RoomShot>();
  for (const f of new Set(site.rooms.map(floorKey))) {
    const d = drawFloor(site, f, { stairInd: false, stairLabel: null });
    const bands = (d.bands || []).map((b) => ({ d: path(b), x0: Math.min(...b.map((p) => p[0])), x1: Math.max(...b.map((p) => p[0])), y0: Math.min(...b.map((p) => p[1])), y1: Math.max(...b.map((p) => p[1])) }));
    const lines = d.prims.flatMap((p) => {
      if (!LINES.has(p.layer)) return [];
      if (p.k === 'L') return [{ d: `M${n2(p.x1)} ${n2(p.y1)}L${n2(p.x2)} ${n2(p.y2)}`, x0: Math.min(p.x1, p.x2), x1: Math.max(p.x1, p.x2), y0: Math.min(p.y1, p.y2), y1: Math.max(p.y1, p.y2) }];
      if (p.k !== 'A') return [];
      const sweep = (((p.a1 - p.a0) % 360) + 360) % 360 || 360;
      const at = (a: number) => `${n2(p.cx + p.r * Math.cos((a * Math.PI) / 180))} ${n2(p.cy + p.r * Math.sin((a * Math.PI) / 180))}`;
      const arc = sweep > 359.9 ? `M${at(0)}A${n2(p.r)} ${n2(p.r)} 0 1 1 ${at(180)}A${n2(p.r)} ${n2(p.r)} 0 1 1 ${at(0)}` : `M${at(p.a0)}A${n2(p.r)} ${n2(p.r)} 0 ${sweep > 180 ? 1 : 0} 1 ${at(p.a1)}`;
      return [{ d: arc, x0: p.cx - p.r, x1: p.cx + p.r, y0: p.cy - p.r, y1: p.cy + p.r }];
    });
    for (const r of site.rooms) {
      const rc = floorKey(r) === f ? d.pos.get(r.id) : undefined;
      if (!rc) continue;
      const poly = roomPolyOf(r, rc) as Pt[];
      const [x0, x1, y0, y1] = [Math.min(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[1]))];
      const m = Math.max(0.2, Math.max(x1 - x0, y1 - y0) * 0.07);
      const near = (q: { x0: number; x1: number; y0: number; y1: number }) => q.x1 > x0 - m && q.x0 < x1 + m && q.y1 > y0 - m && q.y0 < y1 + m;
      out.set(r.id, {
        box: `${n2(x0 - m)} ${n2(y0 - m)} ${n2(x1 - x0 + 2 * m)} ${n2(y1 - y0 + 2 * m)}`,
        floor: path(poly),
        walls: bands.filter(near).map((b) => b.d).join(''),
        lines: lines.filter(near).map((l) => l.d).join(''),
      });
    }
  }
  return out;
}

export const RoomThumb = React.memo(function RoomThumb({ shot, name }: { shot: RoomShot; name: string }) {
  return (
    <svg viewBox={shot.box} role="img" aria-label={`Denah ${name}`} className="h-16 w-16 shrink-0 rounded-control border border-slate-200 bg-slate-50 p-1" data-testid="room-thumb">
      <path d={shot.floor} className="fill-primary/20" />
      <path d={shot.walls} className="fill-slate-600" />
      <path d={shot.lines} fill="none" className="stroke-slate-500" strokeWidth={0.9} vectorEffect="non-scaling-stroke" />
    </svg>
  );
});
