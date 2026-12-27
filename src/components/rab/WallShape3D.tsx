'use client';
/**
 * Update 22 Des malam: ubah ukuran P × T satu dinding ruangan langsung di 3D. Dots hanya bergerak di bidang dinding itu
 * (sepanjang dinding & naik-turun): tidak bisa lebih panjang dari sisi ruangan atau lebih tinggi dari dindingnya.
 */
import React from 'react';
import { X } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { sideFromTo, type Pt } from '@/lib/rab/rabGeom';
import { layoutSite, roomPolyOf } from '@/lib/rab/rabPlan';
import { roomOpenIntervals } from '@/lib/rab/rabRooms';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { WALL_RECT, clampWallPt, setWallShape, wallShapeArea, wallShapeError, wallShapeOf, wallSideH, type WallShapePts } from '@/lib/rab/rabWallShape';
import { DraftNumber } from './RabUi';

/** Kamera 3D: titik dunia (x, y denah, z tinggi) → piksel, dan sinar dari piksel layar. */
export interface WallCam {
  project: (x: number, y: number, z: number) => [number, number] | null;
  ray: (cx: number, cy: number) => { o: [number, number, number]; d: [number, number, number] };
  eye: [number, number, number];
  /** Gambar tampak/potongan (tegak lurus): pegangan maju-mundur tidak ditampilkan karena arahnya tidak terlihat. */
  flat?: boolean;
}
export interface WallShapeHandle {
  place: (cam: WallCam) => void;
}

const f2 = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cm = (m: number) => Math.round(m * 1000) / 10;

export const WallShape3D = React.forwardRef<WallShapeHandle, { site: RabSiteModel; roomId: string; base: number; mobile?: boolean; onSite: (s: RabSiteModel) => void; onClose: () => void; requestDraw: () => void }>(function WallShape3D({ site, roomId, base, mobile, onSite, onClose, requestDraw }, ref) {
  const room = site.rooms.find((r) => r.id === roomId);
  const pos = React.useMemo(() => layoutSite(site), [site]);
  const rc = pos.get(roomId);
  const poly = React.useMemo(() => (room && rc ? roomPolyOf(room, rc) : []), [room, rc]);
  const sides = React.useMemo(() => (room ? room.sides.map((s, i) => ({ s, i })).filter((q) => q.s !== 'TERBUKA' && q.i < poly.length) : []), [room, poly]);
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [side, setSide] = React.useState<number | null>(null);
  const [dot, setDot] = React.useState<number | null>(null);
  const [live, setLive] = React.useState<{ i: number; pts: WallShapePts } | null>(null);
  const liveRef = React.useRef<typeof live>(null);
  const [err, setErr] = React.useState('');
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, roomId]);
  const cx = poly.reduce((a, q) => a + q[0], 0) / (poly.length || 1);
  const cy = poly.reduce((a, q) => a + q[1], 0) / (poly.length || 1);
  // Awal: dinding yang muka luarnya paling menghadap kamera.
  React.useEffect(() => {
    if (side != null || !cam || !sides.length) return;
    const score = (i: number) => {
      const [a, b] = sideFromTo(poly.length, i).map((k) => poly[k]);
      const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let nrm: Pt = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
      if (nrm[0] * (m[0] - cx) + nrm[1] * (m[1] - cy) < 0) nrm = [-nrm[0], -nrm[1]];
      const v: Pt = [cam.eye[0] - m[0], cam.eye[1] - m[1]];
      return (nrm[0] * v[0] + nrm[1] * v[1]) / (Math.hypot(v[0], v[1]) || 1);
    };
    setSide(sides.reduce((x, q) => (score(q.i) > score(x.i) ? q : x)).i);
  }, [side, cam, sides, poly, cx, cy]);
  // Tarikan didengar di window supaya tidak putus saat dots digambar ulang (mouse maupun jari).
  const dragRef = React.useRef<{ move: (e: PointerEvent) => void; up: () => void; cancel: () => void } | null>(null);
  const dragging = !!live;
  React.useEffect(() => {
    if (!dragging) return;
    const mv = (e: PointerEvent) => dragRef.current?.move(e);
    const up = () => dragRef.current?.up();
    const no = () => dragRef.current?.cancel();
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', no);
    return () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', no);
    };
  }, [dragging]);
  // Browser HP mengabaikan touch-action pada <circle>: tanpa ini geseran jari dianggap gulir halaman dan tarikan terputus.
  const hasRoom = !!room && !!rc;
  const svgRef = React.useRef<SVGSVGElement>(null);
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, [hasRoom]);
  if (!room || !rc) return null;
  const cur = side != null && sides.some((q) => q.i === side) ? side : null;
  const [A, B] = cur != null ? sideFromTo(poly.length, cur).map((k) => poly[k]) : [[0, 0] as Pt, [1, 0] as Pt];
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  const H = cur != null ? wallSideH(room, cur) || 0.01 : 1;
  const minZ = -Math.max(0, base) / H;
  const saved: WallShapePts = (cur != null && wallShapeOf(room, cur)) || WALL_RECT;
  const pts = live?.pts ?? saved;
  const open = cur != null ? roomOpenIntervals(room, cur) : [];
  const area = wallShapeArea(pts, L, H, open);
  const full = wallShapeArea(WALL_RECT, L, H, open);
  const world = (p: Pt): [number, number, number] => [A[0] + (B[0] - A[0]) * p[0], A[1] + (B[1] - A[1]) * p[0], base + p[1] * H];
  const px = (p: Pt) => cam?.project(...world(p)) ?? null;
  const save = (P: WallShapePts, sel: number | null) => {
    if (cur == null) return;
    const e = wallShapeError(P);
    setErr(e ?? '');
    if (e) return;
    onSite(setWallShape(site, roomId, cur, P, pos));
    setDot(sel);
  };
  /** Titik di bidang dinding di bawah kursor (pecahan panjang & tinggi). */
  const onWall = (e: PointerEvent): Pt | null => {
    if (!cam) return null;
    const { o, d } = cam.ray(e.clientX, e.clientY);
    const nrm: Pt = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L];
    const k = d[0] * nrm[0] + d[1] * nrm[1];
    if (Math.abs(k) < 1e-4) return null;
    const t = ((A[0] - o[0]) * nrm[0] + (A[1] - o[1]) * nrm[1]) / k;
    if (t <= 0) return null;
    const q = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    return [((q[0] - A[0]) * (B[0] - A[0]) + (q[1] - A[1]) * (B[1] - A[1])) / (L * L), (q[2] - base) / H];
  };
  const snap = (p: Pt, i: number, P: WallShapePts): Pt => {
    const near = (v: number, list: number[], tol: number) => list.filter((x) => Math.abs(x - v) < tol).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
    const others = P.filter((_, k) => k !== i);
    const s = near(p[0], [0, 1, ...others.map((q) => q[0])], 0.06 / L) ?? (Math.round((p[0] * L) / 0.05) * 0.05) / L;
    const z = near(p[1], [0, 1, ...others.map((q) => q[1])], 0.06 / H) ?? (Math.round((p[1] * H) / 0.05) * 0.05) / H;
    return clampWallPt([s, z], minZ);
  };
  const put = (l: typeof live) => {
    liveRef.current = l;
    setLive(l);
  };
  const start = (e: React.PointerEvent, i: number, P: WallShapePts) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    setErr('');
    setDot(i);
    put({ i, pts: P });
  };
  dragRef.current = {
    move: (e: PointerEvent) => {
      const l = liveRef.current;
      const p = l && onWall(e);
      if (!l || !p) return;
      const q = snap(p, l.i, l.pts);
      put({ ...l, pts: l.pts.map((x, k) => (k === l.i ? (q as [number, number]) : x)) });
    },
    up: () => {
      const l = liveRef.current;
      if (!l) return;
      put(null);
      if (l.pts.length !== saved.length || l.pts.some((p, k) => p[0] !== saved[k][0] || p[1] !== saved[k][1])) save(l.pts, l.i);
    },
    cancel: () => put(null),
  };
  const insert = (i: number): WallShapePts => {
    const [a, b] = [saved[i], saved[(i + 1) % saved.length]];
    return [...saved.slice(0, i + 1), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ...saved.slice(i + 1)];
  };
  const R = mobile ? 13 : 10;
  const scr = pts.map((p) => px(p as Pt));
  const okScr = scr.every(Boolean);
  const labels = roomSideLabels(room, site);
  const btn = 'min-h-[34px] rounded-control border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
  const inp = 'h-8 w-16 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold';
  const sel = dot != null && dot < saved.length ? dot : null;
  return (
    <>
      <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-20 h-full w-full" data-testid="wall3d-svg">
        {cur != null && okScr && (
          <>
            <polygon points={scr.map((q) => q!.join(',')).join(' ')} fill="#facc15" fillOpacity={0.22} stroke="#ca8a04" strokeWidth={2.5} data-testid="wall3d-poly" />
            {saved.map((a, i) => {
                const b = saved[(i + 1) % saved.length];
                const m = px([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
                const [pa, pb] = [px(a as Pt), px(b as Pt)];
                if (!m || !pa || !pb || Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) < 70) return null;
                return (
                  <g key={`p${i}`} opacity={live ? 0 : 1}>
                    <circle cx={m[0]} cy={m[1]} r={R - 2} fill="#2563eb" stroke="#fff" strokeWidth={2} className="pointer-events-auto cursor-copy" style={{ touchAction: 'none' }} data-testid="wall3d-plus" aria-label={`Tambah dots di tepi ${i + 1}`} onPointerDown={(e) => start(e, i + 1, insert(i))} />
                    <text x={m[0]} y={m[1]} fontSize={14} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#fff">
                      +
                    </text>
                  </g>
                );
              })}
            {scr.map((q, i) => (
              <g key={`d${i}`}>
                <circle cx={q![0]} cy={q![1]} r={R} fill={(live ? live.i : sel) === i ? '#facc15' : '#fff'} stroke="#b45309" strokeWidth={2.5} className="pointer-events-auto cursor-move" style={{ touchAction: 'none' }} data-testid="wall3d-dot" aria-label={`Dots ${i + 1} dinding`} onPointerDown={(e) => start(e, i, saved)} />
                <text x={q![0]} y={q![1]} fontSize={11} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#92400e">
                  {i + 1}
                </text>
              </g>
            ))}
            {live && scr[live.i] && (
              <text x={scr[live.i]![0]} y={scr[live.i]![1] - 20} fontSize={13} fontWeight={700} textAnchor="middle" fill="#fff" stroke="#0f172a" strokeWidth={3} paintOrder="stroke" data-testid="wall3d-hint">
                {f2(pts[live.i][0] * L)} m · tinggi {f2(pts[live.i][1] * H)} m · {f2(area)} m²
              </text>
            )}
          </>
        )}
      </svg>
      <div className={`absolute z-30 flex flex-col gap-2 rounded-card border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur ${mobile ? 'inset-x-2 bottom-2 max-h-[38vh] overflow-y-auto' : 'bottom-4 left-4 w-[22rem]'}`} data-testid="wall3d-panel">
        <div className="flex items-start justify-between gap-2">
          <div>
            <b className="text-sm text-slate-900">Edit Dinding · {room.name}</b>
            <div className="text-slate-500" data-testid="wall3d-info">
              {cur != null ? `${f2(L)} × ${f2(H)} m · luas ${f2(area)} m²${Math.abs(area - full) > 0.005 ? ` (semula ${f2(full)} m²)` : ''}` : 'Ruangan ini tidak punya dinding.'}
            </div>
          </div>
          <button type="button" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Selesai edit dinding" onClick={onClose} data-testid="wall3d-close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Pilih dinding">
          {sides.map(({ i }) => (
            <button key={i} type="button" role="radio" aria-checked={cur === i} onClick={() => { setSide(i); setDot(null); setErr(''); }} className={`min-h-[32px] rounded-full border px-2.5 font-semibold ${cur === i ? 'border-primary bg-primary/20 text-slate-900' : 'border-slate-200 bg-white text-slate-600'}`} data-testid={`wall3d-side-${i}`}>
              {labels[i] ?? `Sisi ${i + 1}`}
            </button>
          ))}
        </div>
        {sel != null && cur != null ? (
          <div className="flex flex-wrap items-center gap-1.5" data-testid="wall3d-dot-edit">
            <b className="text-slate-700">Dots {sel + 1}</b>
            <label className="inline-flex items-center gap-1 text-slate-600">
              Mendatar
              <DraftNumber value={cm(saved[sel][0] * L)} decimals={1} onCommit={(v) => save(saved.map((q, k) => (k === sel ? (clampWallPt([v / 100 / L, q[1]], minZ) as [number, number]) : q)), sel)} className={inp} aria-label="Jarak dots dari awal dinding (cm)" data-testid="wall3d-dot-x" />
            </label>
            <label className="inline-flex items-center gap-1 text-slate-600">
              Tinggi
              <DraftNumber value={cm(saved[sel][1] * H)} decimals={1} allowNegative onCommit={(v) => save(saved.map((q, k) => (k === sel ? (clampWallPt([q[0], v / 100 / H], minZ) as [number, number]) : q)), sel)} className={inp} aria-label="Tinggi dots dari lantai (cm)" data-testid="wall3d-dot-z" />
            </label>
            <span className="text-slate-500">cm</span>
            <button type="button" className={btn} onClick={() => save(insert(sel), sel + 1)} data-testid="wall3d-add">
              Tambah dots
            </button>
            <button type="button" className={`${btn} text-red-600`} disabled={saved.length <= 3} onClick={() => save(saved.filter((_, k) => k !== sel), null)} data-testid="wall3d-del">
              Hapus dots
            </button>
          </div>
        ) : (
          <span className="text-slate-500">Seret dots di dinding. Dinding tidak bisa melebihi panjang sisi dan tinggi ruangan{minZ < -0.001 ? ', tetapi bisa ditarik ke bawah lantai sampai muka tanah' : ''}. RAB mengikuti luasnya.</span>
        )}
        {err && (
          <span className="font-semibold text-red-600" role="alert" data-testid="wall3d-error">
            {err}
          </span>
        )}
        {cur != null && wallShapeOf(room, cur) && (
          <button type="button" className={`${btn} self-start`} onClick={() => { onSite(setWallShape(site, roomId, cur, null, pos)); setDot(null); setErr(''); }} data-testid="wall3d-reset">
            Kembalikan dinding utuh
          </button>
        )}
      </div>
    </>
  );
});
