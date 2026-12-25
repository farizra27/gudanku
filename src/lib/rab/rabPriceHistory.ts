/**
 * Revisi 25 Des 2026: riwayat Harga Satuan satu pekerjaan dari RAB lain (dan Excel RAB lama yang diimpor),
 * untuk saran saat kolom Harga Satuan diklik.
 */
import type { ProjectRecord } from '@/types/database';
import type { RabDataSnapshot } from '@/types/rab';
import { workMatch } from './autoRab';
import { isItemRow } from './rabSheet';
import { fmtDateDmy } from './rabVersions';

export interface PriceHistoryRow {
  key: string;
  price: number;
  work: string;
  project: string;
  /** Tanggal pembuatan RAB, atau tahunnya saja bila tanggal tidak tersimpan. */
  date: string;
  score: number;
  /** Untuk mengurutkan terbaru dulu. */
  at: string;
}

/** `rab` = data RaB.Ku; versi RAB yang sedang dibuka tidak ikut. Uraian mirip & satuan sama. */
export function priceHistory(
  rab: Pick<RabDataSnapshot, 'rab_headers' | 'rab_work_items' | 'rab_work_masters' | 'rab_historical_imports'>,
  projects: Pick<ProjectRecord, 'project_id' | 'project_name'>[],
  name: string,
  unit: string,
  rabId: string,
  limit = 12
): PriceHistoryRow[] {
  if (!name.trim()) return [];
  const nameOf = new Map(projects.map((p) => [p.project_id, p.project_name]));
  const heads = new Map(rab.rab_headers.map((h) => [h.id, h]));
  const rows: PriceHistoryRow[] = [];
  for (const it of rab.rab_work_items) {
    const price = Number(it.unit_price_rab);
    const h = heads.get(it.rab_id);
    if (!h || it.rab_id === rabId || !(price > 0) || !isItemRow(it)) continue;
    const score = workMatch(name, unit, it.work_name, it.unit);
    if (score > 0) rows.push({ key: it.id, price, work: it.work_name.trim(), project: nameOf.get(h.project_id) || 'Proyek terhapus', date: fmtDateDmy(h.created_at), score, at: h.created_at || '' });
  }
  const files = new Map(rab.rab_historical_imports.map((i) => [i.id, i]));
  for (const m of rab.rab_work_masters) {
    const price = Number(m.unit_price);
    if (m.source_type !== 'EXCEL_IMPORT' || !(price > 0)) continue; // PROJECT_RAB sudah terbaca dari barisnya
    const score = workMatch(name, unit, m.work_name, m.unit);
    if (score > 0) rows.push({ key: m.id, price, work: m.work_name.trim(), project: files.get(m.import_id || '')?.old_project_name || 'RAB lama', date: String(m.reference_year), score, at: String(m.reference_year) });
  }
  rows.sort((a, b) => (Math.abs(b.score - a.score) > 0.05 ? b.score - a.score : b.at.localeCompare(a.at)));
  // Versi berbeda dari proyek yang sama sering memuat harga yang sama: tampil sekali (yang teratas).
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = `${r.project}|${r.price}|${r.work.toLowerCase()}`;
    return !seen.has(k) && seen.add(k);
  }).slice(0, limit);
}
