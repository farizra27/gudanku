'use client';

import React, { useEffect, useRef, useState } from 'react';
import { FileSpreadsheet, History, PenLine, Sparkles } from 'lucide-react';
import type { ImportInfo } from '@/types/database';
import {
  IMPORT_FILTER_LABEL,
  IMPORT_SOURCE_LABEL,
  formatImportTime,
  type ImportBatchSummary,
  type ImportFilter,
} from '@/lib/importInfo';

/**
 * Update 4 Des 2026: badge kecil "Impor" pada baris Master data hasil impor Excel/CSV/Google Sheet.
 * Diketuk → kartu kecil berisi sumber, nama file/link, waktu & siapa yang mengimpor.
 */
export function ImportBadge({ info, className = '' }: { info: ImportInfo | null | undefined; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
    };
  }, [open]);
  if (!info) return null;
  const quick = info.source === 'QUICK_CREATE';
  const isLink = /^https?:\/\//i.test(info.source_label);
  return (
    <span ref={ref} className={`relative inline-flex align-middle ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-label={quick ? 'Info data dibuat cepat' : 'Info data hasil impor'}
        title={quick ? `Dibuat cepat · ${info.source_label}` : `Diimpor dari ${IMPORT_SOURCE_LABEL[info.source]} · ${formatImportTime(info.imported_at)}`}
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[0.625rem] font-semibold ${
          quick ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-sky-200 bg-sky-50 text-sky-700'
        }`}
      >
        {quick ? <Sparkles className="h-3 w-3" /> : <FileSpreadsheet className="h-3 w-3" />}
        {quick ? 'Dibuat cepat' : 'Impor'}
        {info.edited_at && <PenLine className="h-3 w-3" aria-label="diubah manual" />}
      </button>
      {open && (
        <span
          role="dialog"
          className="absolute left-0 top-full z-40 mt-1 flex w-64 max-w-[80vw] flex-col gap-1 rounded-control border border-slate-200 bg-white p-2.5 text-left text-[0.6875rem] font-medium text-slate-600 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="font-bold text-slate-900">{quick ? 'Data dibuat cepat' : 'Data hasil impor'}</span>
          <span>
            Sumber: <strong className="text-slate-800">{IMPORT_SOURCE_LABEL[info.source]}</strong>
          </span>
          <span className="break-all">
            {quick ? 'Dari' : info.source === 'GOOGLE_SHEET' ? 'Link' : 'File'}:{' '}
            {isLink ? (
              <a href={info.source_label} target="_blank" rel="noreferrer" className="font-semibold text-primary-ink underline">
                {info.source_label}
              </a>
            ) : (
              <strong className="text-slate-800">{info.source_label}</strong>
            )}
          </span>
          <span>
            Waktu: <strong className="text-slate-800">{formatImportTime(info.imported_at)}</strong>
          </span>
          {info.imported_by && (
            <span>
              Oleh: <strong className="text-slate-800">{info.imported_by}</strong>
            </span>
          )}
          {!quick && (
            <span>
              Batch: {info.batch_created} masuk{info.batch_skipped ? `, ${info.batch_skipped} dilewati` : ''}
            </span>
          )}
          {info.edited_at && (
            <span className="mt-0.5 rounded bg-amber-50 px-1.5 py-1 font-semibold text-amber-800">
              Diubah manual setelah {quick ? 'dibuat' : 'impor'} · {formatImportTime(info.edited_at)}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

/** Chip filter Semua / Hasil Impor / Ketik Manual. */
export function ImportFilterChips({
  value,
  onChange,
  importedCount,
  className = '',
}: {
  value: ImportFilter;
  onChange: (v: ImportFilter) => void;
  importedCount?: number;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`} role="radiogroup" aria-label="Filter asal data">
      {(['ALL', 'IMPORT', 'MANUAL'] as ImportFilter[]).map((f) => (
        <button
          key={f}
          type="button"
          role="radio"
          aria-checked={value === f}
          onClick={() => onChange(f)}
          className={`inline-flex min-h-[32px] items-center gap-1 rounded-full border px-3 text-xs font-semibold ${
            value === f ? 'border-primary bg-primary text-primary-fg' : 'border-slate-300 bg-white text-slate-600'
          }`}
        >
          {f === 'IMPORT' && <FileSpreadsheet className="h-3.5 w-3.5" />}
          {IMPORT_FILTER_LABEL[f]}
          {f === 'IMPORT' && importedCount !== undefined ? ` (${importedCount})` : ''}
        </button>
      ))}
    </div>
  );
}

/** Daftar singkat batch impor terakhir (dipasang di panel Impor). */
export function ImportHistoryList({ batches }: { batches: ImportBatchSummary[] }) {
  if (batches.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 rounded-control border border-slate-200 bg-slate-50 p-2.5">
      <div className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase text-slate-500">
        <History className="h-3.5 w-3.5" /> Riwayat Impor
      </div>
      {batches.map(({ info, remaining }) => (
        <div key={info.batch_id} className="flex flex-col text-[0.6875rem] text-slate-600">
          <span>
            <strong className="text-slate-800">{formatImportTime(info.imported_at)}</strong> · {IMPORT_SOURCE_LABEL[info.source]} ·{' '}
            {info.batch_created} masuk{info.batch_skipped ? `, ${info.batch_skipped} dilewati` : ''}
            {info.imported_by ? ` · oleh ${info.imported_by}` : ''}
          </span>
          <span className="truncate text-slate-500" title={info.source_label}>
            {info.source_label}
            {remaining !== info.batch_created ? ` · ${remaining} data masih ada` : ''}
          </span>
        </div>
      ))}
    </div>
  );
}
