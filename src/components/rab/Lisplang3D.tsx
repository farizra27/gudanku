'use client';
/**
 * Lisplang beton diedit langsung di 3D: tepi atas & bawah (tinggi), muka luar (tebal), badan (naik-turun & maju-mundur),
 * serta dots di sepanjang tepinya. Panel ukurannya sama dengan di denah (LisplangPanel).
 */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { addLispDot, clampLisp, dragLispBody, dragLispDot, lispLocal, lispOuter, lispPoly, lispPtsError, lispRuns, lispWorld, setLispPts, setLispSide, withLisp, type LispRun } from '@/lib/rab/rabLisplang';
import type { WallCam, WallShapeHandle } from './WallShape3D';

type P3 = [number, number, number];
type Mode = 'top' | 'bottom' | 'face' | 'out' | 'lift' | number;
type Live = { mode: Mode; g: LispRun; from: Pt[]; grab: number | Pt; pts: Pt[]; t: number; h: number; up: number; dirty: boolean };

const f1 = (v: number) => (Math.round(v * 1000) / 10).toLocaleString('id-ID');
const f2 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

export const Lisplang3D = React.forwardRef<WallShapeHandle, { site: RabSiteModel; runKey: string; floor: number; base: number; dot: number | null; mobile?: boolean; onSite: (s: RabSiteModel) => void; onDot: (i: number | null) => void; requestDraw: () => void }>(function Lisplang3D({ site, runKey, floor, base, dot, mobile, onSite, onDot, requestDraw }, ref) {
  const runs = React.useMemo(() => lispRuns(site, floor), [site, floor]);
  const g0 = runs.find((r) => r.key === runKey && r.on) ?? null;
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [live, setLive] = React.useState<Live | null>(null);
  const liveRef = React.useRef<Live | null>(null);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, runKey]);
  const put = (l: Live | null) => {
    liveRef.current = l;
    setLive(l);
  };
  const dragRef = React.useRef<{ move: (e: PointerEvent) => void; up: () => void }>({ move: () => {}, up: () => {} });
  const dragging = !!live;
  React.useEffect(() => {
    if (!dragging) return;
    const mv = (e: PointerEvent) => dragRef.current.move(e);
    const up = () => dragRef.current.up();
    const no = () => put(null);
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', no);
    return () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', no);
    };
  }, [dragging]);
  // Browser HP mengabaikan touch-action pada <circle>: tanpa ini geseran jari dianggap gulir halaman.
  const svgRef = React.useRef<SVGSVGElement>(null);
  const shown = !!g0;
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, [shown]);
  if (!g0) return null;
  const g = live ? withLisp(g0, { pts: live.pts, t: live.t, h: live.h, up: live.up }, runs) : g0;
  const outer = lispOuter(g);
  const zt = base + g.z1;
  const zb = base + g.z0;
  const at = (s: number, o: number, z: number): P3 => [...lispWorld(g, s, o), z] as P3;
  const px = (p: P3) => cam?.project(...p) ?? null;
  const path = (f: number, P = g.pts): Pt => {
    const [a, b] = [P[0][0], P[P.length - 1][0]];
    const s = a + (b - a) * f;
    const i = Math.max(0, Math.min(P.length - 2, P.findIndex((p) => p[0] >= s) - 1));
    const [p, q] = [P[i], P[i + 1]];
    return [s, p[1] + ((q[1] - p[1]) * (s - p[0])) / (q[0] - p[0] || 1)];
  };
  /** Posisi kursor di sepanjang garis lurus (titik p, arah d): untuk tinggi, tebal & maju-mundur. */
  const onAxis = (e: { clientX: number; clientY: number }, p: P3, d: P3): number | null => {
    if (!cam) return null;
    const r = cam.ray(e.clientX, e.clientY);
    const w = [0, 1, 2].map((i) => p[i] - r.o[i]);
    const dot3 = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const [b, dd, rr] = [dot3(d, r.d), dot3(d, d), dot3(r.d, r.d)];
    const den = dd * rr - b * b;
    if (Math.abs(den) < 1e-3) return null;
    return (b * dot3(r.d, w) - rr * dot3(d, w)) / den;
  };
  const onPlane = (e: { clientX: number; clientY: number }, z: number): Pt | null => {
    if (!cam) return null;
    const r = cam.ray(e.clientX, e.clientY);
    if (Math.abs(r.d[2]) < 0.03) return null;
    const t = (z - r.o[2]) / r.d[2];
    return t > 0 && t < 200 ? lispLocal(g0, r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t) : null;
  };
  // Sumbu tarikan memakai bentuk semula supaya tidak ikut bergerak selama diseret.
  const mid = path(0.5, g0.pts);
  const axisOf = (mode: Mode): [P3, P3] => (mode === 'face' || mode === 'out' ? [at(mid[0], mid[1], base + (g0.z0 + g0.z1) / 2), [g.n[0], g.n[1], 0]] : [at(mid[0], mid[1] + lispOuter(g0), 0), [0, 0, 1]]);
  const start = (e: React.PointerEvent, mode: Mode, pts: Pt[] = g0.pts) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const grab = typeof mode === 'number' ? onPlane(e, zt) : onAxis(e, ...axisOf(mode));
    if (typeof mode === 'number') onDot(mode);
    if (grab == null) return;
    put({ mode, g: g0, from: pts, grab, pts, t: g0.t, h: g0.h, up: g0.up, dirty: pts !== g0.pts });
  };
  dragRef.current = {
    move: (e) => {
      const l = liveRef.current;
      if (!l) return;
      const free = e.shiftKey;
      if (typeof l.mode === 'number') {
        const p = onPlane(e, base + l.g.z1);
        const q = l.grab as Pt;
        if (p) put({ ...l, dirty: true, pts: dragLispDot(l.g, l.from, l.mode, [l.from[l.mode][0] + p[0] - q[0], l.from[l.mode][1] + p[1] - q[1]], free) });
        return;
      }
      const v = onAxis(e, ...axisOf(l.mode));
      if (v == null) return;
      const d = v - (l.grab as number);
      const r = (x: number) => (free ? x : Math.round(x * 100) / 100);
      const near = (x: number, to: number) => (!free && Math.abs(x - to) < 0.03 ? to : r(x));
      if (l.mode === 'face') put({ ...l, dirty: true, t: clampLisp('t', r(l.g.t + d)) });
      else if (l.mode === 'out') put({ ...l, dirty: true, pts: dragLispBody(l.g, l.from, 0, d, free) });
      else if (l.mode === 'lift') put({ ...l, dirty: true, up: clampLisp('up', near(l.g.up + d, 0)) });
      else if (l.mode === 'top') {
        const low = l.g.up - l.g.h;
        const h = clampLisp('h', near(l.g.up + d, 0) - low);
        put({ ...l, dirty: true, h, up: clampLisp('up', low + h) });
      } else put({ ...l, dirty: true, h: clampLisp('h', near(l.g.h - d, l.g.h0)) });
    },
    up: () => {
      const l = liveRef.current;
      put(null);
      if (!l?.dirty) return;
      if (typeof l.mode === 'number' || l.mode === 'out') {
        if (!lispPtsError(l.pts)) onSite(setLispPts(site, l.g, l.pts));
      } else if (l.mode === 'face') onSite(setLispSide(site, l.g.roomId, l.g.side, { t: l.t }));
      else if (l.mode === 'lift') onSite(setLispSide(site, l.g.roomId, l.g.side, { up: l.up }));
      else onSite(setLispSide(site, l.g.roomId, l.g.side, { h: l.h, up: l.up }));
    },
  };
  const R = mobile ? 13 : 9;
  const poly = lispPoly(g);
  const N = g.nodes.length;
  // Muka luar: separuh kedua lispPoly (urutan terbalik).
  const face = [...poly.slice(N)].reverse();
  const scrTop = face.map((p) => px([...p, zt] as P3));
  const scrBot = face.map((p) => px([...p, zb] as P3));
  const okay = [...scrTop, ...scrBot].every(Boolean);
  const inTop = poly.slice(0, N).map((p) => px([...p, zt] as P3));
  const cls = 'pointer-events-auto';
  const tip = live && (typeof live.mode === 'number' ? `${f2(live.pts[live.mode][0])} m · keluar ${f1(live.pts[live.mode][1])} cm` : live.mode === 'face' ? `tebal ${f1(live.t)} cm` : live.mode === 'out' ? `keluar ${f1(Math.min(...live.pts.map((p) => p[1])))} cm` : live.mode === 'lift' ? `${live.up < 0 ? 'turun' : 'naik'} ${f1(Math.abs(live.up))} cm dari dak` : `tinggi ${f1(live.h)} cm`);
  // Letak pegangan dipilih supaya tidak bertumpuk dengan '+' di tengah ruas (½, ¼, ¾).
  const [mt, mb, m5, m7] = [path(0.15), path(0.36), path(0.63), path(0.87)];
  const hTop = px(at(mt[0], mt[1] + outer, zt));
  const hBot = px(at(mb[0], mb[1] + outer, zb));
  const hFace = px(at(m7[0], m7[1] + outer, (zt + zb) / 2));
  const hOut = px(at(m5[0], m5[1] + outer, (zt + zb) / 2));
  const tipAt = !live ? null : typeof live.mode === 'number' ? scrTop[live.mode] : live.mode === 'bottom' ? hBot : live.mode === 'face' ? hFace : live.mode === 'out' ? hOut : hTop;
  const box = (q: [number, number] | null, mode: Mode, d: string, label: string, id: string) =>
    q && (
      <g opacity={live && live.mode !== mode ? 0.25 : 1}>
        <rect x={q[0] - R} y={q[1] - R} width={2 * R} height={2 * R} rx={4} fill="#fff" stroke="#0369a1" strokeWidth={2} className={`${cls} cursor-move`} style={{ touchAction: 'none' }} aria-label={label} data-testid={id} onPointerDown={(e) => start(e, mode)}>
          <title>{label}</title>
        </rect>
        <path d={d} transform={`translate(${q[0]} ${q[1]}) scale(${R / 9})`} fill="none" stroke="#0369a1" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
      </g>
    );
  return (
    <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-20 h-full w-full" data-testid="lisp3d-svg">
      {okay && (
        <>
          <polygon points={[...scrTop, ...[...scrBot].reverse()].map((q) => q!.join(',')).join(' ')} fill="#facc15" fillOpacity={0.25} stroke="#ca8a04" strokeWidth={2} className={`${cls} cursor-ns-resize`} style={{ touchAction: 'none' }} data-testid="lisp3d-body" aria-label="Seret untuk menaikkan atau menurunkan lisplang" onPointerDown={(e) => start(e, 'lift')} />
          {inTop.every(Boolean) && <polygon points={[...inTop, ...[...scrTop].reverse()].map((q) => q!.join(',')).join(' ')} fill="#facc15" fillOpacity={0.35} stroke="#ca8a04" strokeWidth={1.5} pointerEvents="none" />}
          {box(hTop, 'top', 'M0 4V-4M-3-1L0-4L3-1M-4 4H4', 'Tepi atas: seret untuk tinggi', 'lisp3d-top')}
          {box(hBot, 'bottom', 'M0-4V4M-3 1L0 4L3 1M-4-4H4', 'Tepi bawah: seret untuk tinggi', 'lisp3d-bottom')}
          {!cam?.flat && box(hOut, 'out', 'M-5 0H5M-3-2.5L-5 0L-3 2.5M3-2.5L5 0L3 2.5', 'Badan: seret maju-mundur', 'lisp3d-out')}
          {!cam?.flat && box(hFace, 'face', 'M-4-4V4M4-4V4M-2 0H2', 'Muka luar: seret untuk tebal', 'lisp3d-face')}
          {g0.pts.slice(1).map((_, i) => {
            const [a, b] = [scrTop[i], scrTop[i + 1]];
            if (live || cam?.flat || !a || !b || Math.hypot(a[0] - b[0], a[1] - b[1]) < 80) return null;
            const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
            return (
              <g key={`+${i}`}>
                <circle cx={m[0]} cy={m[1]} r={R - 1} fill="#2563eb" stroke="#fff" strokeWidth={2} className={`${cls} cursor-copy`} style={{ touchAction: 'none' }} data-testid="lisp3d-plus" aria-label={`Tambah dots di ruas ${i + 1}`} onPointerDown={(e) => start(e, i + 1, addLispDot(g0.pts, i))} />
                <path d={`M${m[0] - 4} ${m[1]}h8M${m[0]} ${m[1] - 4}v8`} stroke="#fff" strokeWidth={2} pointerEvents="none" />
              </g>
            );
          })}
          {!cam?.flat && scrTop.map((q, i) => (
            <circle key={i} cx={q![0]} cy={q![1]} r={R} fill={(live ? live.mode : dot) === i ? '#facc15' : '#fff'} stroke="#b45309" strokeWidth={2.5} className={`${cls} cursor-move`} style={{ touchAction: 'none' }} data-testid="lisp3d-dot" aria-label={`Dots ${i + 1} lisplang`} onPointerDown={(e) => start(e, i)} />
          ))}
          {tip && tipAt && (
            <text x={tipAt[0]} y={tipAt[1] - 20} fontSize={13} fontWeight={700} textAnchor="middle" fill="#fff" stroke="#0f172a" strokeWidth={3} paintOrder="stroke" data-testid="lisp3d-hint">
              {tip}
            </text>
          )}
        </>
      )}
    </svg>
  );
});
