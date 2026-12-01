'use client';

import React, { useEffect, useState } from 'react';
import { PenLine, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { SignaturePadBox } from '@/components/SignaturePadBox';

/**
 * Notulen 8.1: Tanda Tangan Digital lewat Window/Modal terpisah.
 * Form utama hanya menampilkan tombol "Tanda Tangan Digital" + pratinjau mini, sehingga area TTD
 * tidak tersentuh tanpa sengaja (misstouch) saat user men-scroll form di HP.
 * Antarmuka sama dengan SignaturePadBox: onChange(dataUrl) & resetSignal.
 */
export function SignatureModalField({
  onChange,
  resetSignal = 0,
  label = 'Tanda Tangan Digital',
}: {
  onChange: (dataUrl: string) => void;
  resetSignal?: number;
  label?: string;
}) {
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [padKey, setPadKey] = useState(0);

  useEffect(() => {
    setValue('');
    onChange('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  const openModal = () => {
    setDraft('');
    setPadKey((k) => k + 1);
    setOpen(true);
  };

  return (
    <div className="flex flex-col gap-1.5">
      {value ? (
        /* Notulen 10: TTD terisi — pratinjau selebar penuh & lebih tinggi, tombol Ulangi TTD + Hapus berdampingan di bawahnya */
        <div className="flex flex-col gap-2">
          <img
            src={value}
            alt="Pratinjau tanda tangan"
            className="h-44 min-h-[160px] w-full rounded-control border border-slate-300 bg-[#fff] object-contain"
          />
          <div className="grid w-full grid-cols-2 gap-2">
            <button
              type="button"
              onClick={openModal}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-transparent px-3 text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              <PenLine className="h-4 w-4" /> Ulangi TTD
            </button>
            <button
              type="button"
              onClick={() => {
                setValue('');
                onChange('');
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border border-slate-400 bg-transparent px-3 text-xs font-bold text-red-700"
            >
              <Trash2 className="h-4 w-4" /> Hapus
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-control border border-slate-300 p-2">
          <span className="grid h-12 w-28 shrink-0 place-items-center rounded border border-dashed border-slate-300 text-[0.6875rem] text-slate-400">
            Belum TTD
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={openModal}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-transparent px-3 text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              <PenLine className="h-4 w-4" /> {label}
            </button>
          </div>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Window Tanda Tangan Digital"
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-lg flex-col gap-3 rounded-card bg-white p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <PenLine className="h-4 w-4 text-primary-ink" /> {label}
              </h2>
              <button type="button" aria-label="Tutup" onClick={() => setOpen(false)} className="grid h-10 w-10 place-items-center rounded-control text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500">Tanda tangani di kotak putih. Tekan Simpan TTD bila sudah sesuai.</p>
            <SignaturePadBox key={padKey} onChange={setDraft} />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft('');
                  setPadKey((k) => k + 1);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700"
              >
                <RotateCcw className="h-4 w-4" /> Hapus / Ulangi
              </button>
              <button
                type="button"
                disabled={!draft}
                onClick={() => {
                  setValue(draft);
                  onChange(draft);
                  setOpen(false);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control bg-primary px-3 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
              >
                <Save className="h-4 w-4" /> Simpan TTD
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
