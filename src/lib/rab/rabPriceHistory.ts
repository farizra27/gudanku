/**
 * Revisi 25 Des 2026: riwayat Harga Satuan satu pekerjaan dari RAB lain (dan Excel RAB lama yang diimpor),
 * untuk saran saat kolom Harga Satuan diklik.
 */
import type { ProjectRecord } from '@/types/database';
import type { RabDataSnapshot } from '@/types/rab';
import { importAt, oldSource, workMatch } from './autoRab';
import { normUnit } from './rabCoefficients';
import { isLaborOnly, workKey } from './rabWorkKey';
import { isItemRow } from './rabSheet';
import { fmtDateDmy } from './rabVersions';

export interface PriceHistoryRow {
  key: string;
  price: number;
  unit: string;
  work: string;
  project: string;
  /** Tanggal RAB, atau tahunnya saja bila tanggal tidak tersimpan. */
  date: string;
  score: number;
  /** Untuk mengurutkan terbaru dulu. */
  at: string;
  /** Dari Excel RAB lama: keterangan asal yang disimpan di baris bila dipilih. */
  source: string | null;
  /** Harganya hanya ongkos pasang. */
  labor: boolean;
  /** Satuannya berbeda dari baris; memilihnya ikut mengganti satuan. */
  other: boolean;
}

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
/** "2024-10" → "Okt 2024", "2026-01-28" → "28 Jan 2026". */
export function oldDate(at: string): string {
  const [y, m, d] = at.split('-');
  if (!Number(y)) return 'tanpa tahun';
  return [d ? String(Number(d)) : '', BULAN[Number(m) - 1] || '', y].filter(Boolean).join(' ');
}

/** `rab` = data RaB.Ku; versi RAB yang sedang dibuka tidak ikut. `used` = harga baris sekarang, selalu ikut tampil bila ada di riwayat. */
export function priceHistory(
  rab: Pick<RabDataSnapshot, 'rab_headers' | 'rab_work_items' | 'rab_work_masters' | 'rab_historical_imports'>,
  projects: Pick<ProjectRecord, 'project_id' | 'project_name'>[],
  name: string,
  unit: string,
  rabId: string,
  limit = 12,
  used?: { price: number; source?: string | null }
): PriceHistoryRow[] {
  if (!name.trim()) return [];
  const nameOf = new Map(projects.map((p) => [p.project_id, p.project_name]));
  const heads = new Map(rab.rab_headers.map((h) => [h.id, h]));
  const rows: PriceHistoryRow[] = [];
  const key = workKey(name);
  /** Pekerjaan yang sama dengan satuan lain tetap ditampilkan, di bawah yang satuannya sama. */
  const match = (work: string, u: string) => {
    const s = workMatch(name, unit, work, u);
    if (s) return { score: s, other: false };
    if (key && workKey(work) === key && normUnit(u) !== normUnit(unit)) {
      const o = workMatch(name, u, work, u);
      if (o) return { score: o, other: true };
    }
    return null;
  };
  for (const it of rab.rab_work_items) {
    const price = Number(it.unit_price_rab);
    const h = heads.get(it.rab_id);
    if (!h || it.rab_id === rabId || !(price > 0) || !isItemRow(it)) continue;
    const m = match(it.work_name, it.unit);
    if (m) rows.push({ key: it.id, price, unit: it.unit, work: it.work_name.trim(), project: nameOf.get(h.project_id) || 'Proyek terhapus', date: fmtDateDmy(h.created_at), at: h.created_at || '', source: null, labor: false, ...m });
  }
  const files = new Map(rab.rab_historical_imports.map((i) => [i.id, i]));
  for (const w of rab.rab_work_masters) {
    const price = Number(w.unit_price);
    if (w.source_type !== 'EXCEL_IMPORT' || !(price > 0)) continue; // PROJECT_RAB sudah terbaca dari barisnya
    const m = match(w.work_name, w.unit);
    const f = files.get(w.import_id || '');
    const at = importAt(f, w.reference_year);
    if (m) rows.push({ key: w.id, price, unit: w.unit, work: w.work_name.trim(), project: f?.old_project_name || 'RAB lama', date: oldDate(at), at, source: oldSource(f, w), labor: isLaborOnly(w.work_name), ...m });
  }
  rows.sort((a, b) => (a.other !== b.other ? (a.other ? 1 : -1) : Math.abs(b.score - a.score) > 0.051 ? b.score - a.score : b.at.localeCompare(a.at) || b.score - a.score));
  // Versi berbeda dari proyek yang sama sering memuat harga yang sama: tampil sekali (yang teratas).
  const seen = new Set<string>();
  const out = rows.filter((r) => {
    const k = `${r.project}|${r.price}|${normUnit(r.unit)}`;
    return !seen.has(k) && seen.add(k);
  });
  const cut = out.slice(0, limit);
  const at = used ? usedIndex(out, used.price, used.source) : -1;
  if (at >= limit) cut[limit - 1] = out[at];
  return cut;
}

/** Baris riwayat yang harganya sedang dipakai; -1 = harganya diketik sendiri. */
export function usedIndex(rows: PriceHistoryRow[], price: number, source?: string | null): number {
  if (!(price > 0)) return -1;
  const same = (r: PriceHistoryRow) => !r.other && Math.abs(r.price - price) < 0.01;
  const exact = source ? rows.findIndex((r) => same(r) && r.source === source) : -1;
  return exact >= 0 ? exact : rows.findIndex(same);
}
