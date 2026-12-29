'use client';

/**
 * Notulen 02 (C): tombol aksi kartu (Ruangan, Area, Bukaan & Pagar).
 * Layar lebar (> 1920 px): aksi masuk menu hamburger (urutan Edit, Hapus).
 * Layar ≤ 1920 px: tombol berjajar di bawah data kartu, urutan sama, tanpa hamburger.
 */
import React from 'react';
import { Menu } from 'lucide-react';
import { useMaxWidth } from './DwgTopBar2';

export interface CardAction {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  /** aria-label lengkap, mis. "Edit Ruang Tamu". */
  aria?: string;
  testId?: string;
}

/** true = tombol di bawah data kartu (layar ≤ 1920 px). */
export function useCardActionsBelow(): boolean {
  return useMaxWidth(1920);
}

/** true = mouse: seluruh kartu bisa diseret, jadi ikon geser tidak diperlukan. HP/tablet tetap memakainya (menyeret badan kartu = menggulung daftar). */
export function useMouseDrag(): boolean {
  const [m, setM] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
}

export function CardMenu({ actions, title }: { actions: CardAction[]; title: string }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={`Menu ${title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="card-menu"
        onClick={() => setOpen((o) => !o)}
        className="grid h-8 w-8 place-items-center rounded-control text-slate-500 hover:bg-slate-100 hover:text-slate-800"
      >
        <Menu className="h-4 w-4" />
      </button>
      {open && (
        <ul role="menu" className="absolute right-0 top-full z-40 mt-1 min-w-[9rem] rounded-card border border-slate-200 bg-white py-1 shadow-lg">
          {actions.map((a) => (
            <li key={a.label} role="none">
              <button
                type="button"
                role="menuitem"
                aria-label={a.aria}
                data-testid={a.testId}
                onClick={() => {
                  setOpen(false);
                  a.onClick();
                }}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-semibold [&_svg]:h-4 [&_svg]:w-4 ${a.danger ? 'text-red-700 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-50'}`}
              >
                {a.icon}
                {a.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CardActionRow({ actions }: { actions: CardAction[] }) {
  return (
    <div className="flex flex-wrap gap-2" data-testid="card-actions-below">
      {actions.map((a) => (
        <button
          key={a.label}
          type="button"
          aria-label={a.aria}
          data-testid={a.testId}
          onClick={a.onClick}
          className={`inline-flex min-h-[32px] flex-1 items-center justify-center gap-1.5 rounded-control border px-3 text-xs font-semibold [&_svg]:h-3.5 [&_svg]:w-3.5 ${
            a.danger ? 'border-red-200 text-red-700 hover:bg-red-50' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          {a.icon}
          {a.label}
        </button>
      ))}
    </div>
  );
}
