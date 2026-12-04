/**
 * RaB.Ku — Historical Excel Scraper (Impor Excel RAB Lama).
 * Format kolom seragam: No | Uraian Pekerjaan | Volume | Satuan | Harga Satuan | Total.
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
  const map = header?.map || { no: 0, uraian: 1, volume: 2, satuan: 3, harga: 4, total: 5 };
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
        phase_name: phase,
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

export async function parseRabFile(file: File): Promise<ParsedImport> {
  return parseRabRows(await parseSpreadsheetFile(file));
}
