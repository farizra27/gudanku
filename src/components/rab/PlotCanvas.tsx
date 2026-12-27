'use client';
/** 26 Des: bidang tanah di kanvas 2D. `PlotFills` di bawah ruangan (warna, klik, geser), `PlotHandles` di atas ruangan (dots). */
import React from 'react';
import type { RabPlot, RabSiteModel } from '@/types/rab';
import { interArea, type Pt } from '@/lib/rab/rabGeom';
import { floorKey, layoutSite, roomPolyOf } from '@/lib/rab/rabPlan';
import { dotLabel } from '@/lib/rab/rabRoomExtras';
import { useSideFocus } from '@/lib/rab/sideFocus';
import { addPlotDot, delPlotDot, movePlot, plotColor, plotsOn, plotSides, PLOT_FILL, setPlot, stickToPlots } from '@/lib/rab/rabPlot';

type XY = { x: number; y: number };
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const grid = (v: number) => Math.round(v * 20) / 20;
const num = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const str = (pts: Pt[]) => pts.map((p) => p.join(',')).join(' ');

/** Bagi bentuk-bentuk menjadi kelompok yang isinya tidak saling menindih. */
export function holeGroups(polys: Pt[][]): Pt[][][] {
  const out: Pt[][][] = [];
  for (const p of polys) {
    const g = out.find((q) => q.every((x) => interArea(x, p) < 1e-5));
    if (g) g.push(p);
    else out.push([p]);
  }
  return out;
}

const cw = (p: Pt[]) => (p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0) > 0 ? p : [...p].reverse());

/**
 * Isi yang dilubangi bentuk bangunan. Sengaja clip-path dan bukan <mask>: dengan mask, browser memecah denah menjadi puluhan
 * lapisan sebesar denah yang diperbesar, sampai memori kartu grafis habis dan layar rusak saat denah digeser.
 * Kotak luar dan lubangnya berlawanan arah, jadi putarannya saling meniadakan; bentuk yang bertindihan ada di kelompok lain.
 */
export function PlotClip({ holes, box, children }: { holes: Pt[][][]; box: { x: number; y: number; w: number; h: number }; children: React.ReactNode }) {
  const id = React.useId().replace(/:/g, '');
  const { x, y, w, h } = box;
  return (
    <>
      {holes.map((g, i) => (
        <clipPath key={i} id={`${id}-${i}`} clipPathUnits="userSpaceOnUse">
          <path d={`M${x - 500},${y - 500} V${y + h + 500} H${x + w + 500} V${y - 500} Z ${g.map((p) => `M${cw(p).map((q) => q.join(',')).join(' L')} Z`).join(' ')}`} />
        </clipPath>
      ))}
      {holes.reduce<React.ReactNode>((c, _, i) => <g clipPath={`url(#${id}-${i})`}>{c}</g>, children)}
    </>
  );
}

/** Poligon ruangan lantai ini (untuk tempel). */
function usePolys(site: RabSiteModel, floor: number): Pt[][] {
  return React.useMemo(() => {
    const pos = layoutSite(site);
    return site.rooms.flatMap((r) => {
      const rc = floorKey(r) === floor && !r.view_hidden ? pos.get(r.id) : undefined;
      return rc ? [roomPolyOf(r, rc)] : [];
    });
  }, [site, floor]);
}

/** Tanah yang digeser menempel ke ruangan (kebalikan ruangan menempel ke tanah). */
function snapPlot(p: RabPlot, pts: Pt[], polys: Pt[][]): Pt[] {
  let best: { dx: number; dy: number; d: number } | null = null;
  for (const poly of polys) {
    const s = stickToPlots(poly, [{ ...p, pts, no_snap: undefined }]);
    if (s && s.d > 1e-6 && (!best || s.d < best.d)) best = s;
  }
  return best ? movePlot(pts, -best.dx, -best.dy) : pts;
}

export function PlotFills({ front, site, floor, selected, readOnly, disabled, toWorld, onSelect, onSite }: { /** Hanya bidang yang dibawa ke depan denah (true) atau yang di belakang (false). */ front: boolean; site: RabSiteModel; floor: number; selected: string | null; readOnly: boolean; disabled: boolean; toWorld: (cx: number, cy: number) => XY; onSelect: (id: string) => void; onSite: (s: RabSiteModel) => void }) {
  const [mv, setMv] = React.useState<{ id: string; from: XY; pts: Pt[]; now: Pt[]; finger: number } | null>(null);
  const polys = usePolys(site, floor);
  const plots = plotsOn(site, floor).filter((p) => !!p.front === front);
  if (!plots.length) return null;
  return (
    <g data-testid="plot-layer">
      {plots.map((p) => {
        const c = plotColor(p);
        const live = mv?.id === p.id ? mv.now : p.pts;
        const on = selected === p.id;
        const canMove = on && !readOnly && !p.lock;
        return (
          <polygon
            key={p.id}
            points={str(live)}
            fill={c}
            fillOpacity={(p.fill ?? PLOT_FILL) / 100}
            stroke={on ? c : 'none'}
            strokeOpacity={front ? 0.25 : 0.45}
            // Di depan denah: hanya garis batasnya yang bisa diklik, supaya ruangan di bawahnya tetap bisa dipilih.
            strokeWidth={front ? 0.3 : 0.09}
            strokeLinejoin="round"
            className={disabled ? '' : canMove ? 'cursor-move' : 'cursor-pointer'}
            pointerEvents={disabled ? 'none' : front ? 'stroke' : 'all'}
            data-testid="plot-fill"
            aria-label={p.name}
            onPointerDown={(e) => {
              if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
              if (!canMove) {
                // Belum terpilih: kanvas tetap bisa digeser jari; tanah terpilih hanya bila jarinya tidak bergerak.
                const [x, y] = [e.clientX, e.clientY];
                const up = (u: PointerEvent) => {
                  window.removeEventListener('pointerup', up);
                  if (Math.hypot(u.clientX - x, u.clientY - y) < 6) onSelect(p.id);
                };
                window.addEventListener('pointerup', up);
                return;
              }
              e.stopPropagation();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              setMv({ id: p.id, from: toWorld(e.clientX, e.clientY), pts: p.pts, now: p.pts, finger: e.pointerId });
            }}
            onPointerMove={(e) => {
              if (!mv || e.pointerId !== mv.finger) return;
              e.stopPropagation();
              const q = toWorld(e.clientX, e.clientY);
              const [dx, dy] = [q.x - mv.from.x, q.y - mv.from.y];
              if (Math.hypot(dx, dy) < 0.03 && mv.now === mv.pts) return;
              const raw = movePlot(mv.pts, grid(mv.pts[0][0] + dx) - mv.pts[0][0], grid(mv.pts[0][1] + dy) - mv.pts[0][1]);
              setMv({ ...mv, now: p.no_snap ? raw : snapPlot(p, raw, polys) });
            }}
            onPointerUp={(e) => {
              if (!mv || e.pointerId !== mv.finger) return;
              e.stopPropagation();
              if (mv.now !== mv.pts) onSite(setPlot(site, p.id, { pts: mv.now }));
              setMv(null);
            }}
            onPointerCancel={() => setMv(null)}
          >
            <title>{p.name}</title>
          </polygon>
        );
      })}
    </g>
  );
}

export function PlotHandles({ site, floor, plot, k, angle, toWorld, xHeld, onSite }: { site: RabSiteModel; floor: number; plot: RabPlot; k: number; angle: number; toWorld: (cx: number, cy: number) => XY; /** X ditahan = klik titik menghapus. */ xHeld: boolean; onSite: (s: RabSiteModel) => void }) {
  const [dg, setDg] = React.useState<{ i: number; pts: Pt[]; finger: number; add?: boolean; moved: boolean } | null>(null);
  const polys = usePolys(site, floor);
  const c = plotColor(plot);
  const pts = dg?.pts ?? plot.pts;
  const N = pts.length;
  const save = (next: Pt[]) => onSite(setPlot(site, plot.id, { pts: next }));

  /** Sudut ruangan → sejajar titik tetangga → kelipatan 5 cm. */
  const snap = (q: XY, i: number, list: Pt[]): Pt => {
    if (!plot.no_snap) for (const v of polys.flat()) if (Math.hypot(v[0] - q.x, v[1] - q.y) < 0.2) return [r3(v[0]), r3(v[1])];
    let [x, y] = [grid(q.x), grid(q.y)];
    for (const nb of [list[(i + N - 1) % list.length], list[(i + 1) % list.length]]) {
      if (Math.abs(nb[0] - q.x) < 0.12) x = nb[0];
      if (Math.abs(nb[1] - q.y) < 0.12) y = nb[1];
    }
    return [r3(x), r3(y)];
  };
  const events = (i: number, add: boolean) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
      e.stopPropagation();
      if (!add && xHeld) return save(delPlotDot(plot.pts, i));
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      setDg({ i: add ? i + 1 : i, pts: add ? addPlotDot(plot.pts, i) : plot.pts, finger: e.pointerId, add, moved: false });
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!dg || e.pointerId !== dg.finger) return;
      e.stopPropagation();
      const q = snap(toWorld(e.clientX, e.clientY), dg.i, dg.pts);
      setDg({ ...dg, moved: true, pts: dg.pts.map((p, j) => (j === dg.i ? q : p)) });
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (!dg || e.pointerId !== dg.finger) return;
      e.stopPropagation();
      if (dg.moved || dg.add) save(dg.pts);
      setDg(null);
    },
    onPointerCancel: () => setDg(null),
  });
  const sides = plotSides(pts);
  // Sisi yang sedang diisi di panel: garisnya tebal, titik yang akan bergeser terisi penuh.
  const sf = useSideFocus();
  const hot = !dg && sf?.roomId === plot.id ? sides[sf.side] : undefined;
  const hotDot = hot ? sf?.dot : undefined;
  return (
    <g data-testid="plot-handles">
      {dg && <polygon points={str(pts)} fill="none" stroke={c} strokeWidth={0.035 * k} pointerEvents="none" />}
      {hot && <line x1={hot.a[0]} y1={hot.a[1]} x2={hot.b[0]} y2={hot.b[1]} stroke={c} strokeWidth={0.09 * k} strokeLinecap="round" pointerEvents="none" data-testid="plot-hot-side" />}
      {dg &&
        [sides[(dg.i + N - 1) % N], sides[dg.i]].map((s, j) => {
          const [x, y] = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
          return (
            <text key={j} x={x} y={y} transform={`rotate(${-angle} ${x} ${y})`} fontSize={0.2 * k} fontWeight={700} textAnchor="middle" fill={c} stroke="#fff" strokeWidth={0.06 * k} paintOrder="stroke" pointerEvents="none" data-testid="plot-live-len">
              {num.format(s.len)} m
            </text>
          );
        })}
      {/* Tambah titik: tanda + di tengah sisi. Elemennya tetap ada selama ditarik supaya jarinya tidak terlepas. */}
      {plotSides(plot.pts).map((s, i) => {
        const [x, y] = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
        const r = 0.09 * k;
        return (
          <g key={`m${i}`} className="cursor-copy" opacity={dg ? 0 : 1} {...events(i, true)} data-testid="plot-add-dot">
            <circle cx={x} cy={y} r={r * 2} fill="transparent" />
            <circle cx={x} cy={y} r={r} fill={c} />
            <path d={`M${x - r * 0.55} ${y}h${r * 1.1}M${x} ${y - r * 0.55}v${r * 1.1}`} stroke="#fff" strokeWidth={0.025 * k} />
          </g>
        );
      })}
      {pts.map((p, i) => (
        <g key={i} className={xHeld ? 'cursor-pointer' : 'cursor-crosshair'} pointerEvents={dg?.add ? 'none' : undefined} {...events(i, false)} data-testid="plot-dot" aria-label={`Titik ${dotLabel(i)} ${plot.name}`}>
          {hotDot === i && <circle cx={p[0]} cy={p[1]} r={0.27 * k} fill={c} fillOpacity={0.25} pointerEvents="none" data-testid="plot-hot-dot" />}
          <circle cx={p[0]} cy={p[1]} r={0.17 * k} fill={hotDot === i ? c : '#fff'} stroke={xHeld && N > 3 ? '#dc2626' : c} strokeWidth={0.04 * k} />
          <text x={p[0]} y={p[1]} transform={`rotate(${-angle} ${p[0]} ${p[1]})`} fontSize={0.16 * k} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill={hotDot === i ? '#fff' : xHeld && N > 3 ? '#dc2626' : c} pointerEvents="none">
            {dotLabel(i)}
          </text>
        </g>
      ))}
    </g>
  );
}
