'use client';

/**
 * ATURAN: setiap dropdown, menu, dan panel mengambang yang dibuka lewat tombol harus memakai hook ini,
 * supaya klik atau ketukan di area lain (dan Esc) menutupnya. Diperiksa oleh tests/dropdown.test.mjs.
 *
 * Jangan memakai lapisan `fixed inset-0`: di dalam top bar yang memakai backdrop-blur, lapisan itu hanya
 * seluas top bar, jadi klik di isi halaman tidak menutup menunya.
 *
 * Pasang ref di pembungkus tombol DAN panelnya. Bila tombolnya di luar pembungkus, sebut selektornya di `keep`.
 * `tap` = panel yang menemani kanvas: hanya klik yang menutup, menggeser denah atau memutar 3D tidak, dan Esc tetap milik editor.
 */
import { useEffect, useRef, type RefObject } from 'react';

/** HP: ketukan yang menutup menu tidak ikut menekan benda di bawah jari (baris lembar, denah). Tombol menu lain tetap langsung terbuka. */
function swallow(e: PointerEvent) {
  e.stopPropagation();
  const stop = (c: MouseEvent) => {
    c.preventDefault();
    c.stopPropagation();
    done();
  };
  const later = () => window.setTimeout(done, 350);
  const done = () => {
    window.removeEventListener('click', stop, true);
    window.removeEventListener('pointerup', later, true);
    window.removeEventListener('pointercancel', later, true);
  };
  window.addEventListener('click', stop, true);
  window.addEventListener('pointerup', later, true);
  window.addEventListener('pointercancel', later, true);
}

export function useClickAway<T extends HTMLElement = HTMLDivElement>(open: boolean, close: () => void, { tap = false, keep }: { tap?: boolean; keep?: string } = {}): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const fn = useRef(close);
  fn.current = close;
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => !!ref.current && !e.composedPath().includes(ref.current) && !(keep && e.target instanceof Element && e.target.closest(keep));
    let from: { id: number; x: number; y: number } | null = null;
    // Fase capture: tetap jalan walaupun kanvas menghentikan event-nya.
    const down = (e: PointerEvent) => {
      if (!outside(e)) from = null;
      else if (tap) from = e.isPrimary ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
      else {
        if (e.pointerType === 'touch' && !(e.target instanceof Element && e.target.closest('[aria-haspopup]'))) swallow(e);
        fn.current();
      }
    };
    const up = (e: PointerEvent) => {
      if (from?.id === e.pointerId && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) fn.current();
      from = null;
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Hanya menutup menunya, bukan halaman atau editor di baliknya.
      e.stopPropagation();
      fn.current();
    };
    window.addEventListener('pointerdown', down, true);
    if (tap) window.addEventListener('pointerup', up, true);
    if (!tap) window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [open, tap, keep]);
  return ref;
}
