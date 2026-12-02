'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Menu } from 'lucide-react';

export interface ActionMenuItem {
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
  hidden?: boolean;
  // Update 2 Des 2026 20:52: menu tetap tampil tapi abu-abu + alasan (misal Transfer Unit saat Dalam Perjalanan)
  disabledReason?: string | null;
}

/** Notulen 8: tombol ikon hamburger yang membuka 1 menu pop-up (mis. Riwayat, Edit SKU, Detail). */
export function ActionMenu({ items, label = 'Menu' }: { items: ActionMenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const visible = items.filter((i) => !i.hidden);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="grid h-9 w-9 place-items-center rounded-control border border-slate-200 text-slate-600 hover:bg-slate-50"
      >
        <Menu className="h-4 w-4" />
      </button>
      {open && (
        <div
          role="menu"
          className="gk-pop absolute right-0 top-full z-30 mt-1 flex min-w-[11rem] flex-col overflow-hidden rounded-card border border-slate-200 bg-white py-1 shadow-xl"
        >
          {visible.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              aria-disabled={item.disabledReason ? true : undefined}
              onClick={() => {
                if (item.disabledReason) return;
                setOpen(false);
                item.onSelect();
              }}
              className={`flex min-h-[44px] items-center gap-2.5 px-3.5 text-left text-sm font-medium ${
                item.disabledReason ? 'cursor-not-allowed py-1.5 text-slate-400' : 'text-slate-800 hover:bg-slate-50'
              }`}
            >
              {item.icon && (
                <span className={`shrink-0 [&_svg]:h-4 [&_svg]:w-4 ${item.disabledReason ? 'opacity-50' : 'text-slate-500'}`}>{item.icon}</span>
              )}
              {item.disabledReason ? (
                <span className="flex min-w-0 flex-col">
                  <span>{item.label}</span>
                  <span className="max-w-[14rem] text-[0.6875rem] font-normal leading-snug">{item.disabledReason}</span>
                </span>
              ) : (
                item.label
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
