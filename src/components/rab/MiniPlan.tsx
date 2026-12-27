'use client';
/** Denah kecil di atas kartu hitam: garis luar bangunan, dimensi P × L, dan mata angin. Denah yang tinggi direbahkan supaya muat. */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import { calcView } from '@/lib/rab/rabAreaRoom';
import { drawWallT, floorKey, floorsOf, layoutSite, roomPolyOf } from '@/lib/rab/rabPlan';
import { fmt } from '@/lib/rab/rabRooms';
import { buildingDims, columnsOf } from '@/lib/rab/rabStructure';

const [W, H] = [240, 136];
/** Kiri: ruang kompas + jarak + garis dimensi. */
const M = { l: 62, t: 24, r: 6, b: 8 };
const YELLOW = '#FAD000';

export function MiniPlan({ site: full, columns, className }: { site: RabSiteModel; columns?: boolean; className?: string }) {
  const g = React.useMemo(() => {
    const site = calcView(full);
    const pos = layoutSite(site);
    const dims = buildingDims(full).all;
    const low = floorsOf(site)[0];
    const polys = site.rooms.flatMap((r) => {
      const rc = pos.get(r.id);
      return rc ? [{ low: floorKey(r) === low, pts: roomPolyOf(r, rc) as [number, number][] }] : [];
    });
    if (!dims || !polys.length) return null;
    const cols = columns ? columnsOf(site, low, pos).filter((c) => c.kind === 'K1').map((c): [number, number] => [c.x, c.y]) : [];
    const all = polys.flatMap((p) => p.pts);
    const tall = Math.max(...all.map((q) => q[1])) - Math.min(...all.map((q) => q[1])) > Math.max(...all.map((q) => q[0])) - Math.min(...all.map((q) => q[0])) + 1e-6;
    // Rebah: utara berputar ke kiri.
    const turn = ([x, y]: [number, number]): [number, number] => (tall ? [y, -x] : [x, y]);
    const t = drawWallT(site) / 2;
    const q = all.map(turn);
    const [x0, x1, y0, y1] = [Math.min(...q.map((p) => p[0])) - t, Math.max(...q.map((p) => p[0])) + t, Math.min(...q.map((p) => p[1])) - t, Math.max(...q.map((p) => p[1])) + t];
    const k = Math.min((W - M.l - M.r) / (x1 - x0), (H - M.t - M.b) / (y1 - y0));
    const [ox, oy] = [M.l + (W - M.l - M.r - (x1 - x0) * k) / 2, M.t + (H - M.t - M.b - (y1 - y0) * k) / 2];
    const at = (p: [number, number]): [number, number] => {
      const [x, y] = turn(p);
      return [ox + (x - x0) * k, oy + (y - y0) * k];
    };
    return { tall, box: [ox, oy, ox + (x1 - x0) * k, oy + (y1 - y0) * k], polys: polys.map((p) => ({ ...p, d: p.pts.map(at).map((v) => v.map((n) => n.toFixed(1)).join(',')).join(' ') })), cols: cols.map(at), hor: tall ? dims.p_outer : dims.l_outer, ver: tall ? dims.l_outer : dims.p_outer, wall: Math.max(1.6, 2 * t * k) };
  }, [full, columns]);
  if (!g) return null;
  const [x0, y0, x1, y1] = g.box;
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const [dx, dy] = [x0 - 9, y0 - 9];
  const tip = (x: number, y: number, a: number) => <path d="M 4 -3 L 0 0 L 4 3" transform={`translate(${x} ${y}) rotate(${a})`} fill="none" stroke={YELLOW} strokeWidth={1.2} />;
  const [cx, cy] = [Math.max(24, dx - 34), my];
  const north = ((g.tall ? 270 : 0) + (full.north ?? 0)) % 360;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} role="img" aria-label={`Denah ${fmt(g.hor)} × ${fmt(g.ver)} m, ${north ? `utara ${north}° dari atas` : 'utara di atas'}`} data-testid="mini-plan" data-turned={g.tall}>
      {g.polys.filter((p) => !p.low).map((p, i) => (
        <polygon key={`u${i}`} points={p.d} fill="#ffffff" fillOpacity={0.05} stroke="#ffffff" strokeOpacity={0.3} strokeWidth={0.8} strokeDasharray="3 2" />
      ))}
      {g.polys.filter((p) => p.low).map((p, i) => (
        <polygon key={i} points={p.d} fill="#ffffff" fillOpacity={0.1} stroke="#ffffff" strokeWidth={g.wall} strokeLinejoin="round" />
      ))}
      {columns && <path d={`M ${mx} ${y0 - 5} V ${y1 + 5} M ${x0 - 5} ${my} H ${x1 + 5}`} stroke="#ffffff" strokeOpacity={0.35} strokeWidth={0.7} strokeDasharray="4 3" />}
      {g.cols.map(([x, y], i) => (
        <rect key={i} x={x - 2.8} y={y - 2.8} width={5.6} height={5.6} fill={YELLOW} stroke="#141414" strokeWidth={0.8} />
      ))}
      <path d={`M ${x0} ${dy} H ${x1} M ${dx} ${y0} V ${y1} M ${x0} ${dy - 4} V ${dy + 4} M ${x1} ${dy - 4} V ${dy + 4} M ${dx - 4} ${y0} H ${dx + 4} M ${dx - 4} ${y1} H ${dx + 4}`} stroke={YELLOW} strokeWidth={1.2} fill="none" />
      {tip(x0, dy, 0)}
      {tip(x1, dy, 180)}
      {tip(dx, y0, 90)}
      {tip(dx, y1, -90)}
      <text x={mx} y={dy - 5} textAnchor="middle" fontSize={10} fontWeight={600} fill="#ffffff">
        {fmt(g.hor)} m
      </text>
      <text transform={`translate(${dx - 5} ${my}) rotate(-90)`} textAnchor="middle" fontSize={10} fontWeight={600} fill="#ffffff">
        {fmt(g.ver)} m
      </text>
      <g transform={`translate(${cx} ${cy})`} data-testid="mini-compass">
        <circle r={10} fill="none" stroke="#ffffff" strokeOpacity={0.35} />
        <g transform={`rotate(${north})`}>
          <path d="M 0 -8 L 3 0 H -3 Z" fill={YELLOW} />
          <path d="M 0 8 L 3 0 H -3 Z" fill="#ffffff" fillOpacity={0.4} />
        </g>
        <text x={Math.sin((north * Math.PI) / 180) * 15.5} y={-Math.cos((north * Math.PI) / 180) * 15.5} textAnchor="middle" dominantBaseline="central" fontSize={8} fontWeight={700} fill={YELLOW}>
          U
        </text>
      </g>
    </svg>
  );
}
