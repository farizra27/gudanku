'use client';

import React, { useState } from 'react';
import { ChevronDown, FileSpreadsheet, Link2, Upload } from 'lucide-react';
import { parseCsv, parseSpreadsheetFile, type Row } from '@/lib/spreadsheetParser';
import { normalizeText } from '@/lib/categoryEngine';
import type { ImportBatchSummary, ImportSourceMeta } from '@/lib/importInfo';
import { ImportHistoryList } from '@/components/ImportBadge';

export interface ImportColumn {
  key: string;
  label: string;
  /** kata kunci judul kolom (huruf kecil) untuk deteksi otomatis */
  aliases: string[];
  required?: boolean;
}

export type ImportRecord = Record<string, string>;

/**
 * Notulen 9: panel impor massal dari Excel (.xlsx / .csv) atau link Google Sheet, lengkap dengan pratinjau
 * sebelum disimpan. Baris pertama = judul kolom; kolom dikenali dari kata kunci (urutan bebas).
 * Dipakai di Progres Kerja (Master Progres & Master Task) dan Settings › Master Barang.
 */
export function BulkImportPanel({
  title,
  description,
  columns,
  onImport,
  disabled = false,
  history = [],
}: {
  title: string;
  description: string;
  columns: ImportColumn[];
  /** meta = sumber impor (nama file / link Google Sheet) untuk penanda "Impor" di data. */
  onImport: (rows: ImportRecord[], meta: ImportSourceMeta) => Promise<void>;
  disabled?: boolean;
  /** Update 4 Des 2026: batch impor terakhir untuk panel ini */
  history?: ImportBatchSummary[];
}) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [records, setRecords] = useState<ImportRecord[] | null>(null);
  const [mappedCols, setMappedCols] = useState<string[]>([]);
  const [sourceMeta, setSourceMeta] = useState<ImportSourceMeta | null>(null);

  const ingest = (rows: Row[]) => {
    if (rows.length < 2) throw new Error('Data kosong. Baris pertama harus judul kolom, mulai baris kedua berisi data.');
    const header = rows[0].map((h) => normalizeText(h || ''));
    const map: Record<string, number> = {};
    for (const c of columns) {
      const idx = header.findIndex((h) => c.aliases.some((a) => h === a || h.includes(a)));
      if (idx >= 0 && !Object.values(map).includes(idx)) map[c.key] = idx;
    }
    // kolom wajib pertama tanpa judul dikenal → pakai kolom A
    const firstRequired = columns.find((c) => c.required);
    if (firstRequired && map[firstRequired.key] === undefined) map[firstRequired.key] = 0;
    const out: ImportRecord[] = rows
      .slice(1)
      .map((r) => Object.fromEntries(columns.map((c) => [c.key, map[c.key] !== undefined ? String(r[map[c.key]] ?? '').trim() : ''])))
      .filter((rec) => columns.filter((c) => c.required).every((c) => rec[c.key]));
    if (out.length === 0) throw new Error('Tidak ada baris yang lengkap (kolom wajib kosong).');
    setRecords(out);
    setMappedCols(columns.filter((c) => map[c.key] !== undefined).map((c) => c.label));
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <FileSpreadsheet className="h-4 w-4 text-primary-ink" /> {title}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="flex flex-col gap-2.5 text-xs">
          <p className="text-slate-500">{description}</p>
          <ImportHistoryList batches={history} />
          <p className="text-slate-500">
            Judul kolom (baris 1):{' '}
            {columns.map((c, i) => (
              <span key={c.key}>
                <strong className="text-slate-700">
                  {c.label}
                  {c.required ? '*' : ''}
                </strong>
                {i < columns.length - 1 ? ', ' : ''}
              </span>
            ))}
          </p>
          <label className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-control border border-dashed border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-700 hover:border-primary">
            <Upload className="h-4 w-4" /> Pilih file Excel (.xlsx) / .csv
            <input
              type="file"
              accept=".xlsx,.csv,text/csv"
              className="sr-only"
              disabled={busy || disabled}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f)
                  void run(async () => {
                    ingest(await parseSpreadsheetFile(f));
                    setSourceMeta({ source: 'FILE', source_label: f.name });
                  });
              }}
            />
          </label>
          <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2">
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Tempel link Google Sheet (akses: siapa saja dengan link)"
              className="min-h-[44px] w-full rounded-control border border-slate-300 px-3"
            />
            <button
              type="button"
              disabled={busy || disabled || !url.trim()}
              onClick={() =>
                void run(async () => {
                  const res = await fetch(`/api/price-import/sheet?url=${encodeURIComponent(url.trim())}`);
                  const json = (await res.json()) as { csv?: string; error?: string };
                  if (!res.ok || !json.csv) throw new Error(json.error || 'Gagal mengambil Google Sheet (butuh koneksi internet).');
                  ingest(parseCsv(json.csv));
                  setSourceMeta({ source: 'GOOGLE_SHEET', source_label: url.trim() });
                })
              }
              className="inline-flex min-h-[44px] items-center gap-1 rounded-control bg-brand px-3 font-bold text-white disabled:opacity-50"
            >
              <Link2 className="h-4 w-4" /> Ambil
            </button>
          </div>
          {error && <div className="rounded-control border border-red-200 bg-red-50 p-2.5 font-semibold text-red-700">{error}</div>}
          {records && (
            <div className="flex flex-col gap-2">
              <div className="font-bold text-slate-900">
                Pratinjau: {records.length} baris · kolom terbaca: {mappedCols.join(', ') || '-'}
              </div>
              <div className="max-h-64 overflow-auto rounded-control border border-slate-200">
                <table className="w-full min-w-max border-collapse text-left">
                  <thead className="sticky top-0 bg-slate-100">
                    <tr>
                      <th className="px-2 py-1.5 font-bold text-slate-600">#</th>
                      {columns.map((c) => (
                        <th key={c.key} className="px-2 py-1.5 font-bold text-slate-600">
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {records.slice(0, 100).map((r, i) => (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="px-2 py-1 text-slate-400">{i + 1}</td>
                        {columns.map((c) => (
                          <td key={c.key} className="max-w-[14rem] truncate px-2 py-1 text-slate-700">
                            {r[c.key] || '-'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {records.length > 100 && <div className="text-slate-500">Menampilkan 100 baris pertama.</div>}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRecords(null)}
                  className="min-h-[44px] rounded-control border border-slate-300 font-bold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busy || disabled}
                  onClick={() =>
                    void run(async () => {
                      await onImport(records, sourceMeta || { source: 'FILE', source_label: 'File Excel / CSV' });
                      setRecords(null);
                      setUrl('');
                    })
                  }
                  className="min-h-[44px] rounded-control bg-primary text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
                >
                  {busy ? 'Menyimpan...' : `Simpan ${records.length} Data`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
