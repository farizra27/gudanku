'use client';

import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'danger' | 'warning';
  onConfirm: () => Promise<void> | void;
}

/**
 * Dialog konfirmasi ringan (pengganti window.confirm) — dipakai untuk
 * "Ulangi Progress" dan membatalkan centang task (Notulen 4 B.3).
 */
export function ConfirmDialog({ request, onClose }: { request: ConfirmRequest | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  if (!request) return null;
  const danger = request.tone === 'danger';
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => !busy && onClose()}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={request.title}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto flex w-full max-w-sm flex-col gap-3 rounded-card bg-white p-5 text-sm shadow-2xl"
      >
        <div className="flex items-start gap-2.5">
          <div
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-control ${
              danger ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
            }`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">{request.title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">{request.message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[40px] rounded-control border border-slate-300 px-4 text-xs font-bold text-slate-700"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await request.onConfirm();
              } finally {
                setBusy(false);
                onClose();
              }
            }}
            className={`min-h-[40px] rounded-control px-4 text-sm font-semibold disabled:opacity-60 ${
              danger ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-primary text-primary-fg hover:bg-primary-hover'
            }`}
          >
            {request.confirmLabel || 'Ya, Lanjutkan'}
          </button>
        </div>
      </div>
    </div>
  );
}
