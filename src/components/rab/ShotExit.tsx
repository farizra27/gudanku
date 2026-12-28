'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';

/** Lama petunjuk tampil sebelum hilang sendiri (ms). */
const SHOW_MS = 3000;
/** Jarak dari tepi atas layar yang memunculkan petunjuk saat didekati mouse (px). */
const TOP_EDGE = 24;

/**
 * Mode Screenshot Editor DWG: satu-satunya kontrol yang tersisa di layar. Tampil sebentar, lalu hilang supaya
 * screenshot bersih. Muncul lagi saat layar diketuk atau mouse menyentuh tepi atas. Esc = selesai.
 */
export function ShotExit({ onExit }: { onExit: () => void }) {
  const [seen, setSeen] = useState(true);
  const [nonce, setNonce] = useState(0);
  const exit = useRef(onExit);
  exit.current = onExit;

  useEffect(() => {
    if (!seen) return;
    const t = window.setTimeout(() => setSeen(false), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [seen, nonce]);

  useEffect(() => {
    const show = () => {
      setSeen(true);
      setNonce((n) => n + 1);
    };
    let from: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      from = e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
    };
    const up = (e: PointerEvent) => {
      // Hanya ketukan; geser, putar, dan cubit tidak memunculkan petunjuk.
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 8) show();
      from = null;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && !e.buttons && e.clientY <= TOP_EDGE) show();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        exit.current();
      } else if (e.ctrlKey || e.metaKey || /^[ku]$/i.test(e.key)) {
        // Pintasan editor (undo, tempel, kalkulator, ukur) dimatikan; pintasan browser tetap jalan.
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('keydown', key, true);
    };
  }, []);

  if (!seen) return null;
  return (
    <div className="absolute inset-x-0 top-3 z-[90] flex justify-center px-3" data-shot-keep="" data-testid="shot-exit">
      <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1.5 pl-3.5 pr-1.5 text-xs text-slate-700 shadow-lg">
        <Camera className="h-4 w-4 shrink-0 text-slate-900" />
        <span role="status">
          <b className="text-slate-900">Mode Screenshot.</b> <span className="max-sm:hidden">Petunjuk ini hilang sendiri. Tekan Esc untuk selesai.</span>
          <span className="sm:hidden">Ketuk layar untuk memunculkan ini.</span>
        </span>
        <button type="button" className="min-h-[32px] shrink-0 rounded-full bg-action px-3.5 text-xs font-bold text-slate-900 hover:brightness-95" onClick={onExit} data-testid="shot-exit-btn">
          Selesai
        </button>
      </div>
    </div>
  );
}
