/**
 * RaB.Ku — Historical Excel Scraper (Impor Excel RAB Lama).
 * Format kolom seragam: No | Uraian Pekerjaan | Volume | Satuan | Harga Satuan | Total.
 * 31 Des: kolom tambahan Proyek, Tanggal (atau Tahun), dan Bagian membuat satu file bisa memuat beberapa RAB lama.
 * Baris tanpa volume & harga = header fase; baris subtotal/jumlah dilewati.
 * File dibaca di browser dengan parser bawaan aplikasi (src/lib/spreadsheetParser.ts, .xlsx & .csv).
 */
import { parsePrice, parseSpreadsheetFile, type Row } from '@/lib/spreadsheetParser';

export interface ParsedImportRow {
  key: string;
  include: boolean;
  phase_name: string | null;
  no: string;
  work_name: string;
  volume: number;
  unit: string;
  unit_price: number;
  total: number;
  /** Dari kolom Proyek & Tanggal, bila ada. */
  project?: string;
  date?: string;
}

export interface ParsedImport {
  rows: ParsedImportRow[];
  phases: string[];
  headerFound: boolean;
}

/** Angka dari sel: "12.5" (nilai xlsx), "12,5" / "1.250,5" (CSV Indonesia), "Rp 12.500". */
export function parseCellNumber(raw: string | number | null | undefined, allowDecimal = true): number {
  if (typeof raw === 'number') return raw;
  const s = String(raw ?? '').trim();
  if (!s) return 0;
  if (/^-?\d+(\.\d+)?(e-?\d+)?$/i.test(s)) return Number(s); // nilai mentah xlsx
  if (allowDecimal) {
    const id = s.replace(/[^\d.,-]/g, '');
    if (/^-?\d{1,3}(\.\d{3})*(,\d+)?$/.test(id) || /^-?\d+,\d+$/.test(id)) {
      const n = Number(id.replace(/\./g, '').replace(',', '.'));
      if (Number.isFinite(n)) return n;
    }
  }
  return parsePrice(s);
}

const COLS = {
  no: /^(no|nomor|#)\.?$/i,
  uraian: /(uraian|pekerjaan|deskripsi|item)/i,
  volume: /^(vol|volume|qty|kuantitas)/i,
  satuan: /^(sat|satuan|unit)/i,
  harga: /(harga\s*sat|harga|unit\s*price)/i,
  total: /(total|jumlah)/i,
  proyek: /^(nama\s*)?proyek$/i,
  tanggal: /^(tanggal|tahun)(\s*rab)?$/i,
  bagian: /^(bagian|fase)$/i,
};

const SKIP_RE = /^(sub\s*-?\s*total|jumlah|total|grand\s*total|rekap|dibulatkan|terbilang|ppn|pajak)/i;

function detectHeader(rows: Row[]): { idx: number; map: Record<keyof typeof COLS, number> } | null {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const r = rows[i].map((c) => String(c || '').trim());
    const ur = r.findIndex((c) => COLS.uraian.test(c));
    if (ur < 0) continue;
    const find = (re: RegExp, exclude: number[] = []) => r.findIndex((c, j) => !exclude.includes(j) && re.test(c));
    const harga = find(/harga\s*sat/i) >= 0 ? find(/harga\s*sat/i) : find(COLS.harga, [ur]);
    const total = find(COLS.total, [ur, harga]);
    return {
      idx: i,
      map: {
        no: find(COLS.no),
        uraian: ur,
        volume: find(COLS.volume, [ur]),
        satuan: find(COLS.satuan, [ur]),
        harga,
        total,
        proyek: find(COLS.proyek),
        tanggal: find(COLS.tanggal),
        bagian: find(COLS.bagian),
      },
    };
  }
  return null;
}

function cleanPhaseName(s: string): string {
  return s
    .replace(/^\s*([IVXLC]+|[A-Z]|\d+)[.)]\s+/, '')
    .trim();
}

export function parseRabRows(rows: Row[]): ParsedImport {
  const header = detectHeader(rows);
  const map = header?.map || { no: 0, uraian: 1, volume: 2, satuan: 3, harga: 4, total: 5, proyek: -1, tanggal: -1, bagian: -1 };
  const start = header ? header.idx + 1 : 0;
  const out: ParsedImportRow[] = [];
  const phases: string[] = [];
  let phase: string | null = null;
  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    const cell = (j: number) => (j >= 0 ? String(r[j] ?? '').trim() : '');
    const uraian = cell(map.uraian);
    if (!uraian) continue;
    if (SKIP_RE.test(uraian)) continue;
    const volume = parseCellNumber(cell(map.volume));
    const price = parseCellNumber(cell(map.harga), false);
    const total = parseCellNumber(cell(map.total), false);
    if (price > 0 || (volume > 0 && total > 0)) {
      const unitPrice = price > 0 ? price : volume > 0 ? total / volume : 0;
      out.push({
        key: `r${i}`,
        include: unitPrice > 0,
        phase_name: cell(map.bagian) || phase,
        ...(cell(map.proyek) ? { project: cell(map.proyek), date: cell(map.tanggal) } : {}),
        no: cell(map.no),
        work_name: uraian.replace(/\s+/g, ' '),
        volume: volume || 1,
        unit: cell(map.satuan) || 'ls',
        unit_price: Math.round(unitPrice * 100) / 100,
        total: total || (volume || 1) * unitPrice,
      });
    } else if (!volume && !price) {
      phase = cleanPhaseName(uraian);
      if (phase && !phases.includes(phase)) phases.push(phase);
    }
  }
  return { rows: out, phases, headerFound: Boolean(header) };
}

/** "2026-01-28", "28/1/2026", "2024-10", "2023" → tahun & tanggal baku. Tahun 0 = tidak tertulis. */
export function parseRabDate(raw: string): { year: number; date: string | null } {
  const s = raw.trim();
  const p2 = (v: string) => v.padStart(2, '0');
  let m = s.match(/^((?:19|20)\d{2})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/);
  if (m) return { year: Number(m[1]), date: m[2] ? [m[1], p2(m[2]), m[3] && p2(m[3])].filter(Boolean).join('-') : null };
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-]((?:19|20)\d{2})$/);
  if (m) return { year: Number(m[3]), date: `${m[3]}-${p2(m[2])}-${p2(m[1])}` };
  // Sel bertipe tanggal di Excel terbaca sebagai nomor hari.
  const n = Number(s);
  if (n > 20000 && n < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10);
    return { year: Number(d.slice(0, 4)), date: d };
  }
  return { year: 0, date: null };
}

export interface ImportGroup {
  project: string;
  year: number;
  date: string | null;
  rows: ParsedImportRow[];
}

/** Baris per proyek bila filenya punya kolom Proyek; kosong = file satu proyek. */
export function importGroups(rows: ParsedImportRow[]): ImportGroup[] {
  const m = new Map<string, ImportGroup>();
  for (const r of rows) {
    if (!r.project) continue;
    const k = `${r.project}|${r.date || ''}`;
    const g = m.get(k) || { project: r.project, ...parseRabDate(r.date || ''), rows: [] };
    g.rows.push(r);
    m.set(k, g);
  }
  return [...m.values()];
}

export async function parseRabFile(file: File): Promise<ParsedImport> {
  return parseRabRows(await parseSpreadsheetFile(file));
}
