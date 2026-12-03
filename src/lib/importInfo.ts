/**
 * Update 4 Des 2026: penanda data hasil Impor (Excel/CSV/Google Sheet) di Master data.
 * Info disimpan di field `import_info` pada record (task_masters, work_progress_masters,
 * assets, materials, price_references) sehingga ikut tersinkron tanpa migrasi SQL.
 */
import type { ImportInfo, ImportSourceKind } from '@/types/database';

/** Sumber impor yang dikirim BulkImportPanel / ExternalPriceImport ke fungsi impor. */
export interface ImportSourceMeta {
  source: Exclude<ImportSourceKind, 'QUICK_CREATE'> | 'QUICK_CREATE';
  source_label: string;
}

export type ImportFilter = 'ALL' | 'IMPORT' | 'MANUAL';

export const IMPORT_FILTER_LABEL: Record<ImportFilter, string> = {
  ALL: 'Semua',
  IMPORT: 'Hasil Impor',
  MANUAL: 'Ketik Manual',
};

export const IMPORT_SOURCE_LABEL: Record<ImportSourceKind, string> = {
  FILE: 'File Excel / CSV',
  GOOGLE_SHEET: 'Google Sheet',
  QUICK_CREATE: 'Dibuat cepat',
};

export function newImportBatchId(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `IMP-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
}

export function buildImportInfo(meta: ImportSourceMeta, importedBy: string | null, created: number, skipped: number): ImportInfo {
  return {
    batch_id: newImportBatchId(),
    source: meta.source,
    source_label: meta.source_label.trim() || IMPORT_SOURCE_LABEL[meta.source],
    imported_at: new Date().toISOString(),
    imported_by: importedBy,
    batch_created: created,
    batch_skipped: skipped,
    edited_at: null,
  };
}

/** Dipakai di fungsi simpan/edit: pertahankan penanda impor & catat waktu diubah manual. */
export function markEditedAfterImport(info: ImportInfo | null | undefined): ImportInfo | null {
  if (!info) return null;
  return { ...info, edited_at: new Date().toISOString() };
}

export function isImported(info: ImportInfo | null | undefined): boolean {
  return Boolean(info && (info.source === 'FILE' || info.source === 'GOOGLE_SHEET'));
}

export function matchesImportFilter(info: ImportInfo | null | undefined, filter: ImportFilter): boolean {
  if (filter === 'ALL') return true;
  return filter === 'IMPORT' ? isImported(info) : !isImported(info);
}

export interface ImportBatchSummary {
  info: ImportInfo;
  /** jumlah record dari batch ini yang masih ada sekarang */
  remaining: number;
}

/** Kelompokkan record per batch impor, terbaru dulu. */
export function listImportBatches(infos: Array<ImportInfo | null | undefined>, limit = 5): ImportBatchSummary[] {
  const map = new Map<string, ImportBatchSummary>();
  for (const info of infos) {
    if (!info || !isImported(info)) continue;
    const prev = map.get(info.batch_id);
    if (prev) prev.remaining++;
    else map.set(info.batch_id, { info, remaining: 1 });
  }
  return Array.from(map.values())
    .sort((a, b) => b.info.imported_at.localeCompare(a.info.imported_at))
    .slice(0, limit);
}

export function formatImportTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
