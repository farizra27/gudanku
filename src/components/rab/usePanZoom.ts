'use client';

import { useEffect, useRef, useState } from 'react';

export interface Vb {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Geser (1 jari / mouse), cubit, dan roda untuk SVG ber-viewBox. `pan1` = false: 1 jari dipakai alat lain, 2 jari tetap menggeser & zoom. */
export function usePanZoom(home: Vb, minW = home.w / 20) {
  const ref = useRef<SVGSVGElement>(null);
  const [vb, setVbRaw] = useState(home);
  const cur = useRef(vb);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const setVb = (v: Vb) => {
    cur.current = v;
    setVbRaw(v);
  };
  /** Skala tampilan: piksel layar per satuan gambar. */
  const k = () => {
    const r = ref.current?.getBoundingClientRect();
    return r && r.width ? Math.min(r.width / cur.current.w, r.height / cur.current.h) : 1;
  };
  const toWorld = (cx: number, cy: number): [number, number] => {
    const r = ref.current!.getBoundingClientRect();
    const v = cur.current;
    const s = k();
    return [v.x + v.w / 2 + (cx - r.left - r.width / 2) / s, v.y + v.h / 2 + (cy - r.top - r.height / 2) / s];
  };
  /** Perbesar f× dengan titik layar (cx, cy) tetap di tempatnya. */
  const zoom = (f: number, cx?: number, cy?: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const v = cur.current;
    const w = Math.min(home.w * 3, Math.max(minW, v.w / f));
    const h = (w / v.w) * v.h;
    const [px, py] = toWorld(cx ?? r.left + r.width / 2, cy ?? r.top + r.height / 2);
    setVb({ x: px - ((px - v.x) * w) / v.w, y: py - ((py - v.y) * h) / v.h, w, h });
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });
  const down = (e: React.PointerEvent) => {
    ref.current?.setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  /** true = gerakan dipakai untuk menggeser / zoom. */
  const move = (e: React.PointerEvent, pan1 = true): boolean => {
    const p = pts.current.get(e.pointerId);
    if (!p) return false;
    const other = [...pts.current.entries()].find(([id]) => id !== e.pointerId)?.[1];
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!other && !pan1) return false;
    if (other) {
      const a = Math.hypot(p.x - other.x, p.y - other.y);
      const b = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (a > 10) zoom(b / a, (e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
    }
    const s = k() * (other ? 2 : 1);
    const v = cur.current;
    setVb({ ...v, x: v.x - (e.clientX - p.x) / s, y: v.y - (e.clientY - p.y) / s });
    return true;
  };
  const up = (e: React.PointerEvent) => void pts.current.delete(e.pointerId);
  return { ref, vb, setVb, zoom, toWorld, k, down, move, up, fingers: () => pts.current.size };
}
