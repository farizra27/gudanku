'use client';

/**
 * Live di kanvas Editor DWG: kursor & pilihan orang lain, siaran kursor/pandangan sendiri, dan mode ikuti.
 * Posisi memakai koordinat denah (m), jadi kursor orang di 3D juga terlihat di 2D dan sebaliknya.
 * Gerakan ditulis langsung ke DOM (bukan state) supaya editor tidak ikut dirender ulang.
 */
import React, { useEffect, useRef } from 'react';
import type { WallCam } from '@/components/rab/WallShape3D';
import { liveSnapshot, publishMotion, setFollow, type LiveCanvas, type LiveMotion, type LiveView } from '@/lib/live/session';
import { useLive } from '@/lib/live/hooks';
import { getUiZoom } from '@/lib/uiScale';

export interface LiveCam {
  get: () => [number, number, number, number, number];
  set: (v: [number, number, number, number, number]) => void;
}

export interface LiveCanvasProps {
  boxRef: React.RefObject<HTMLDivElement | null>;
  worldRef: React.RefObject<SVGGElement | null>;
  camRef: React.MutableRefObject<WallCam | null>;
  liveCam: React.MutableRefObject<LiveCam | null>;
  canvas: LiveCanvas;
  floor: number;
  /** Elevasi lantai (m) untuk menaruh kursor di 3D. */
  baseOf: (floor: number) => number;
  level3d: string;
  view: { cx: number; cy: number; w: number; angle: number };
  toPlan: (cx: number, cy: number) => { x: number; y: number } | null;
  sel: LiveMotion['sel'];
  onFollow: (d: NonNullable<LiveView['dwg']>) => void;
}

export function LiveCanvasLayer(p: LiveCanvasProps) {
  const { peers, follow } = useLive();
  const live = useRef(p);
  live.current = p;
  const els = useRef(new Map<string, HTMLDivElement>());
  const polys = useRef(new Map<string, SVGPolygonElement>());
  const tags = useRef(new Map<string, HTMLDivElement>());
  const has = peers.length > 0;

  // Siaran kursor + berhenti mengikuti begitu kanvas disentuh sendiri.
  useEffect(() => {
    const box = p.boxRef.current;
    if (!box) return;
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const move = (e: PointerEvent) => {
      if (!liveSnapshot().peers.length) return;
      const { toPlan, floor, baseOf } = live.current;
      const q = toPlan(e.clientX, e.clientY);
      publishMotion({ cur: q && Number.isFinite(q.x + q.y) ? { x: r2(q.x), y: r2(q.y), z: r2(baseOf(floor)), f: floor } : null });
    };
    const leave = () => publishMotion({ cur: null });
    const stop = () => setFollow(null);
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (live.current.canvas === '3D' && /^[wasdqe]$/i.test(e.key) && !t?.closest?.('input,textarea,select')) stop();
    };
    window.addEventListener('keydown', key);
    box.addEventListener('pointermove', move, true);
    box.addEventListener('pointerleave', leave);
    box.addEventListener('pointerdown', stop, true);
    box.addEventListener('wheel', stop, { capture: true, passive: true });
    return () => {
      window.removeEventListener('keydown', key);
      box.removeEventListener('pointermove', move, true);
      box.removeEventListener('pointerleave', leave);
      box.removeEventListener('pointerdown', stop, true);
      box.removeEventListener('wheel', stop, true);
      publishMotion({ cur: null, sel: null, view: { page: 'RUANGAN' } });
    };
  }, [p.boxRef]);

  const selKey = JSON.stringify(p.sel ?? null);
  useEffect(() => publishMotion({ sel: JSON.parse(selKey) as LiveMotion['sel'] }), [selKey]);
  const { cx, cy, w, angle } = p.view;
  useEffect(() => {
    publishMotion({ view: { page: 'RUANGAN', dwg: { floor: p.floor, canvas: p.canvas, level3d: p.level3d, cx, cy, w, angle }, cam: p.liveCam.current?.get() } });
  }, [p.floor, p.canvas, p.level3d, cx, cy, w, angle, p.liveCam]);

  useEffect(() => {
    if (!has) return;
    let raf = 0;
    let lastCam = '';
    let camAt = 0;
    let applied = '';
    const at = new Map<string, [number, number]>();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const { boxRef, worldRef, camRef, liveCam, canvas, floor, baseOf, onFollow } = live.current;
      const box = boxRef.current;
      if (!box) return;
      const { peers: list, follow: fol } = liveSnapshot();
      const cam = canvas === '3D' ? liveCam.current?.get() : undefined;
      if (cam && now - camAt > 120) {
        camAt = now;
        const k = cam.map((v) => v.toFixed(2)).join();
        if (k !== lastCam) {
          lastCam = k;
          const d = live.current;
          publishMotion({ view: { page: 'RUANGAN', dwg: { floor: d.floor, canvas: d.canvas, level3d: d.level3d, ...d.view }, cam: cam.map((v) => Math.round(v * 1000) / 1000) as LiveView['cam'] } });
        }
      }
      const f = fol ? list.find((x) => x.cid === fol) : undefined;
      if (f?.view?.dwg) {
        const k = JSON.stringify(f.view.dwg);
        if (k !== applied) {
          applied = k;
          onFollow(f.view.dwg);
        }
        if (cam && f.view.cam && f.view.dwg.canvas === '3D') {
          const t = f.view.cam;
          let dy = (t[3] - cam[3]) % (Math.PI * 2);
          if (dy > Math.PI) dy -= Math.PI * 2;
          if (dy < -Math.PI) dy += Math.PI * 2;
          const step = [t[0] - cam[0], t[1] - cam[1], t[2] - cam[2], dy, t[4] - cam[4]];
          if (step.some((v) => Math.abs(v) > 0.002)) liveCam.current?.set(cam.map((v, i) => v + step[i] * 0.2) as NonNullable<LiveView['cam']>);
        }
      } else applied = '';

      // Denah (m) → piksel CSS di dalam kanvas.
      const uz = getUiZoom();
      const br = box.getBoundingClientRect();
      const m = canvas === '2D' ? worldRef.current?.getScreenCTM() : null;
      const toPx = (x: number, y: number, z: number, fl: number): [number, number] | null => {
        if (canvas === '3D') return camRef.current?.project(x, y, z) ?? null;
        if (!m || fl !== floor) return null;
        return [(m.a * x + m.c * y + m.e - br.left) / uz, (m.b * x + m.d * y + m.f - br.top) / uz];
      };
      for (const q of list) {
        const el = els.current.get(q.cid);
        if (el) {
          const to = q.cur ? toPx(q.cur.x, q.cur.y, q.cur.z, q.cur.f) : null;
          if (!to) {
            el.style.display = 'none';
            at.delete(q.cid);
          } else {
            const a = at.get(q.cid) || to;
            const n: [number, number] = [a[0] + (to[0] - a[0]) * 0.35, a[1] + (to[1] - a[1]) * 0.35];
            at.set(q.cid, n);
            el.style.display = '';
            el.style.transform = `translate(${n[0].toFixed(1)}px, ${n[1].toFixed(1)}px)`;
          }
        }
        const poly = polys.current.get(q.cid);
        const tag = tags.current.get(q.cid);
        if (poly && tag) {
          const s = q.sel;
          const pts = s ? s.pts.map((v) => toPx(v[0], v[1], baseOf(s.f), s.f)) : [];
          const ok = pts.length > 1 && pts.every(Boolean);
          poly.style.display = tag.style.display = ok ? '' : 'none';
          if (ok) {
            const P = pts as [number, number][];
            poly.setAttribute('points', P.map((v) => `${v[0].toFixed(1)},${v[1].toFixed(1)}`).join(' '));
            const top = P.reduce((a, b) => (b[1] < a[1] ? b : a));
            tag.style.transform = `translate(${top[0].toFixed(1)}px, ${(top[1] - 20).toFixed(1)}px)`;
          }
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [has, follow]);

  if (!has) return null;
  const keep = <T,>(m: React.MutableRefObject<Map<string, T>>, id: string) => (el: T | null) => {
    if (el) m.current.set(id, el);
    else m.current.delete(id);
  };
  return (
    <div className="pointer-events-none absolute inset-0 z-[36] overflow-hidden" aria-hidden data-testid="live-layer">
      <svg className="absolute inset-0 h-full w-full">
        {peers.map((q) => (
          <polygon key={q.cid} ref={keep(polys, q.cid)} fill={q.color} fillOpacity={0.08} stroke={q.color} strokeWidth={2} style={{ display: 'none' }} data-testid="live-sel" />
        ))}
      </svg>
      {peers.map((q) => (
        <React.Fragment key={q.cid}>
          <div ref={keep(tags, q.cid)} className="absolute left-0 top-0 whitespace-nowrap rounded-t px-1.5 text-[0.625rem] font-semibold leading-5 text-white" style={{ background: q.color, display: 'none' }}>
            {q.name}
          </div>
          <div ref={keep(els, q.cid)} className="absolute left-0 top-0 will-change-transform" style={{ display: 'none' }} data-testid="live-cursor">
            <svg width="18" height="20" viewBox="0 0 18 20" className="drop-shadow">
              <path d="M1 1l5.5 17 3-7 7.2-2.6z" fill={q.color} stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
            </svg>
            <span className="absolute left-4 top-4 whitespace-nowrap rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold text-white shadow" style={{ background: q.color }}>
              {q.name}
            </span>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}
