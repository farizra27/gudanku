/**
 * Nomor patch A.B.C, satu nomor per hari:
 *  A = tahun jalan aplikasi (tahun ke-1 mulai 30 Nov 2026),
 *  B = naik bila hari itu ada 5 batch atau lebih (major), C kembali ke 0,
 *  C = naik bila hari itu kurang dari 5 batch (minor).
 *  B dan C kembali ke 0 saat A naik.
 */
import type { PatchEntry } from './patchNotes.data';

export const MAJOR_FROM = 5;

export interface PatchDay {
  /** YYYY-MM-DD (WITA). */
  date: string;
  version: string;
  major: boolean;
  /** Terbaru dulu. */
  entries: PatchEntry[];
}

/** Tahun jalan pada tanggal `date`, dihitung dari hari pertama `start`. */
export function appYear(start: string, date: string): number {
  const years = Number(date.slice(0, 4)) - Number(start.slice(0, 4));
  return years + (date.slice(5) >= start.slice(5) ? 1 : 0);
}

/** Hari terbaru dulu. */
export function patchDays(entries: PatchEntry[]): PatchDay[] {
  const byDay = new Map<string, PatchEntry[]>();
  for (const e of [...entries].sort((a, b) => a.at.localeCompare(b.at))) {
    const d = e.at.slice(0, 10);
    byDay.set(d, [...(byDay.get(d) || []), e]);
  }
  const start = [...byDay.keys()][0];
  let year = 1;
  let major = 0;
  let minor = 0;
  const out: PatchDay[] = [];
  for (const [date, list] of byDay) {
    const y = appYear(start, date);
    if (y !== year) {
      year = y;
      major = 0;
      minor = 0;
    }
    const big = list.length >= MAJOR_FROM;
    if (out.length === 0 || out[out.length - 1].version.split('.')[0] !== String(y)) {
      // Hari pertama tiap tahun jalan = A.0.0.
    } else if (big) {
      major += 1;
      minor = 0;
    } else minor += 1;
    out.push({ date, version: `${year}.${major}.${minor}`, major: big, entries: [...list].reverse() });
  }
  return out.reverse();
}
