'use client';

/**
 * Update 22 Des: seret item dari panel ke denah (mouse & sentuh). Ketuk/klik tanpa menyeret = onTap.
 * Bayangan item mengikuti kursor dengan ukuran sebenarnya di denah saat berada di atas kanvas.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { toCssPx } from '@/lib/uiScale';

/** Titik layar → koordinat denah (m) dan piksel layar per meter; null bila di luar kanvas. */
export type ToPlan = (clientX: number, clientY: number) => { x: number; y: number; ppm: number } | null;

export function PaletteItem({
  toPlan,
  disabled,
  title,
  className,
  testId,
  size,
  preview,
  onTap,
  onAim,
  onDrop,
  children,
}: {
  toPlan?: ToPlan;
  disabled?: boolean;
  title?: string;
  className?: string;
  testId?: string;
  /** Ukuran asli (m) untuk bayangan di kanvas. */
  size?: { w: number; l: number };
  preview?: React.ReactNode;
  onTap?: () => void;
  onAim?: (p: { x: number; y: number } | null) => void;
  onDrop: (p: { x: number; y: number }) => void;
  children: React.ReactNode;
}) {
  const [ghost, setGhost] = React.useState<{ x: number; y: number; ppm: number | null } | null>(null);
  const st = React.useRef<{ id: number; x: number; y: number; on: boolean } | null>(null);
  const end = () => {
    st.current = null;
    setGhost(null);
    onAim?.(null);
  };
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      data-testid={testId}
      className={`${className || ''} touch-none select-none`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
        st.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
      }}
      onPointerMove={(e) => {
        const s = st.current;
        if (!s || s.id !== e.pointerId) return;
        if (!s.on && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return;
        s.on = true;
        const p = toPlan?.(e.clientX, e.clientY) || null;
        setGhost({ x: e.clientX, y: e.clientY, ppm: p?.ppm ?? null });
        onAim?.(p);
      }}
      onPointerUp={(e) => {
        const s = st.current;
        if (!s || s.id !== e.pointerId) return;
        const p = s.on ? toPlan?.(e.clientX, e.clientY) : null;
        end();
        if (!s.on) onTap?.();
        else if (p) onDrop({ x: p.x, y: p.y });
      }}
      onPointerCancel={end}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && onTap) {
          e.preventDefault();
          onTap();
        }
      }}
    >
      {children}
      {ghost &&
        createPortal(
          <div
            data-testid="palette-ghost"
            className="pointer-events-none fixed z-[90] grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-control border border-sky-600 bg-sky-100/60 text-xs font-semibold text-slate-900"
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
        )}
    </button>
  );
}
