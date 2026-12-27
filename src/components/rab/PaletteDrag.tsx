'use client';

/**
 * Update 22 Des: seret item dari panel ke denah (mouse & sentuh). Ketuk/klik tanpa menyeret = onTap.
 * Bayangan item mengikuti kursor dengan ukuran sebenarnya di denah saat berada di atas kanvas.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { toCssPx } from '@/lib/uiScale';

/** Titik layar → koordinat denah (m) dan piksel layar per meter (0 = tanpa skala, di 3D); null bila di luar kanvas. */
export interface PlanPoint {
  x: number;
  y: number;
  /** Di 3D: lantai dinding yang terkena, bila bukan lantai aktif. */
  floor?: number;
}
export type ToPlan = (clientX: number, clientY: number) => (PlanPoint & { ppm: number }) | null;

interface DragOpt {
  toPlan?: ToPlan;
  disabled?: boolean;
  /** Ukuran asli (m) untuk bayangan di kanvas. */
  size?: { w: number; l: number };
  preview?: React.ReactNode;
  /** Bayangan di atas kursor supaya dinding yang dituju tetap terlihat. */
  above?: boolean;
  /** Hanya mouse: sentuhan dibiarkan menggulung daftar. */
  mouseOnly?: boolean;
  onTap?: () => void;
  onAim?: (p: PlanPoint | null) => void;
  onDrop: (p: PlanPoint) => void;
}

/** Penangan seret untuk satu elemen. `click` = pasang di onClickCapture elemen yang juga punya onClick sendiri. */
export function usePaletteDrag({ toPlan, disabled, size, preview, above, mouseOnly, onTap, onAim, onDrop }: DragOpt) {
  const [ghost, setGhost] = React.useState<{ x: number; y: number; ppm: number | null } | null>(null);
  const st = React.useRef<{ id: number; x: number; y: number; on: boolean } | null>(null);
  const dragged = React.useRef(false);
  const end = () => {
    st.current = null;
    setGhost(null);
    onAim?.(null);
  };
  const at = (p: NonNullable<ReturnType<ToPlan>>): PlanPoint => ({ x: p.x, y: p.y, ...(p.floor != null ? { floor: p.floor } : {}) });
  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      dragged.current = false;
      if (disabled || e.button !== 0 || (mouseOnly && e.pointerType !== 'mouse')) return;
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      st.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = st.current;
      if (!s || s.id !== e.pointerId) return;
      if (!s.on && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return;
      s.on = true;
      dragged.current = true;
      const p = toPlan?.(e.clientX, e.clientY) || null;
      setGhost({ x: e.clientX, y: e.clientY, ppm: p?.ppm || null });
      onAim?.(p && at(p));
    },
    onPointerUp: (e: React.PointerEvent) => {
      const s = st.current;
      if (!s || s.id !== e.pointerId) return;
      const p = s.on ? toPlan?.(e.clientX, e.clientY) : null;
      end();
      if (!s.on) onTap?.();
      else if (p) onDrop(at(p));
    },
    onPointerCancel: () => st.current && end(),
  };
  /** Klik yang muncul setelah menyeret bukan klik. */
  const click = (e: React.MouseEvent) => {
    if (!dragged.current) return;
    dragged.current = false;
    e.preventDefault();
    e.stopPropagation();
  };
  const node =
    ghost &&
    createPortal(
      <div
        data-testid="palette-ghost"
        className={`pointer-events-none fixed z-[90] grid place-items-center rounded-control border border-sky-600 bg-sky-100/60 text-xs font-semibold text-slate-900 ${above ? 'translate-x-[14px] -translate-y-[calc(100%+14px)]' : '-translate-x-1/2 -translate-y-1/2'}`}
        style={{
          left: toCssPx(ghost.x),
          top: toCssPx(ghost.y),
          width: size && ghost.ppm ? toCssPx(size.w * ghost.ppm) : 56,
          height: size && ghost.ppm ? toCssPx(size.l * ghost.ppm) : 56,
        }}
      >
        {preview}
      </div>,
      document.body
    );
  return { handlers, click, node };
}

export function PaletteItem({ title, className, testId, children, ...opt }: DragOpt & { title?: string; className?: string; testId?: string; children: React.ReactNode }) {
  const { handlers, node } = usePaletteDrag(opt);
  const { onTap } = opt;
  return (
    <button
      type="button"
      disabled={opt.disabled}
      title={title}
      data-testid={testId}
      className={`${className || ''} touch-none select-none`}
      {...handlers}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && onTap) {
          e.preventDefault();
          onTap();
        }
      }}
    >
      {children}
      {node}
    </button>
  );
}
