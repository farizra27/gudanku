'use client';

import React from 'react';
import { CheckCircle2 } from 'lucide-react';

export interface SuccessInfo {
  title: string;
  lines: string[];
}

/** Notulen 5: pop-up feedback sukses setelah Aset / Material baru berhasil disimpan. */
export function SuccessDialog({ info, onClose }: { info: SuccessInfo | null; onClose: () => void }) {
  if (!info) return null;
  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={info.title}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto flex w-full max-w-sm flex-col items-center gap-3 rounded-card bg-white p-6 text-center shadow-2xl"
      >
        <div className="grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-emerald-600">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">{info.title}</h2>
        <div className="flex flex-col gap-0.5 text-sm text-slate-600">
          {info.lines.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="mt-1 min-h-[44px] w-full rounded-control bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700"
        >
          OK
        </button>
      </div>
    </div>
  );
}
