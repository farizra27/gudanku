'use client';

/** Patch Note di dalam Editor DWG (Settings top bar 2): riwayat yang sama dengan Settings aplikasi, tanpa keluar dari denah. */
import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, X } from 'lucide-react';
import { PatchNotePage } from '@/components/PatchNotePage';
import { useModalKeys } from './useModalKeys';

export function PatchNoteDialog({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useModalKeys(box, onClose);
  return createPortal(
    <div ref={box} tabIndex={-1} className="fixed inset-0 z-[80] flex flex-col bg-slate-50 outline-none" role="dialog" aria-modal="true" aria-label="Patch Note" data-testid="dwg-patch">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
        <Sparkles className="h-5 w-5 text-slate-700" aria-hidden />
        <h2 className="flex-1 text-base font-bold text-slate-900">Patch Note</h2>
        <button type="button" className="inline-flex min-h-[44px] items-center gap-2 rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50" onClick={onClose} data-testid="dwg-patch-close">
          <X className="h-4 w-4" aria-hidden /> Tutup
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5">
        <PatchNotePage embed app="RaB.Ku" />
      </div>
    </div>,
    document.body
  );
}
