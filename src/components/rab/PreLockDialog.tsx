'use client';

/** Pre-Lock Guardrail "Periksa Dulu": tahan Kunci RAB bila ada harga kosong / material tanpa upah / cek harga. */
import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, Lock } from 'lucide-react';
import type { PreLockIssue } from '@/lib/rab/rabCalc';
import { RabModal, btnPrimary, btnSecondary } from './RabUi';

export function PreLockDialog({
  issues,
  onGoTo,
  onConfirm,
  onClose,
}: {
  issues: PreLockIssue[];
  onGoTo: (phaseId: string) => void;
  onConfirm: (skippedPhaseIds: string[]) => void;
  onClose: () => void;
}) {
  const [ack, setAck] = useState<Record<number, boolean>>({});
  const allAck = issues.every((_, i) => ack[i]);
  const clean = issues.length === 0;
  return (
    <RabModal
      size="md"
      title={clean ? 'Kunci RAB (LOCKED)?' : 'Periksa Dulu'}
      subtitle={
        clean
          ? 'Setelah dikunci, angka kontrak tidak bisa diubah. Perubahan berikutnya dicatat lewat Addendum (CCO).'
          : 'Proses kunci ditahan. Buka bagian yang ditandai, atau konfirmasi satu per satu bila memang disengaja.'
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${btnSecondary} w-full md:w-auto`} onClick={onClose}>
            Kembali ke Lembar Kerja
          </button>
          <button
            type="button"
            className={`${btnPrimary} w-full md:w-auto`}
            disabled={!clean && !allAck}
            onClick={() => onConfirm(issues.filter((x, i) => x.kind === 'FASE_KOSONG' && ack[i]).map((x) => x.phaseId))}
          >
            <Lock /> {clean ? 'Kunci RAB' : 'Tetap Kunci RAB'}
          </button>
        </>
      }
    >
      {clean ? (
        <p className="text-sm text-slate-700">Semua baris sudah punya harga dan tidak ada baris bertanda “Cek Harga”.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {issues.map((it, i) => (
            <li key={`${it.kind}-${it.phaseId}`} className={`rounded-card border p-3 ${ack[i] ? 'border-slate-200 bg-slate-50' : 'border-amber-200 bg-amber-50'}`}>
              <div className="flex items-start gap-2">
                <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${ack[i] ? 'text-slate-400' : 'text-amber-700'}`} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900">{it.message}</div>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <label className="flex min-h-[36px] items-center gap-2 text-xs font-medium text-slate-700">
                      <input type="checkbox" className="h-5 w-5" checked={Boolean(ack[i])} onChange={(e) => setAck((a) => ({ ...a, [i]: e.target.checked }))} />
                      {it.kind === 'FASE_KOSONG' ? 'Fase ini memang tidak dikerjakan' : 'Sudah saya periksa, lanjutkan'}
                    </label>
                    <button
                      type="button"
                      className="inline-flex min-h-[36px] items-center gap-1 self-start rounded-control px-2 text-xs font-semibold text-slate-800 underline"
                      onClick={() => {
                        onGoTo(it.phaseId);
                        onClose();
                      }}
                    >
                      {it.phaseName ? `Buka fase ${it.phaseName}` : 'Kembali ke lembar RAB'} <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </RabModal>
  );
}
