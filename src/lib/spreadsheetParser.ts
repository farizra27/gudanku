/**
 * Notulen 5 — Parser ringan untuk impor Riwayat Harga dari Google Sheet (CSV) dan Excel (.xlsx / .csv).
 * Tanpa dependensi baru: .xlsx dibaca sebagai ZIP (DecompressionStream 'deflate-raw') + XML (DOMParser).
 */
import type { DiscountStatus } from '@/types/database';

export type Row = string[];

/** CSV parser (RFC 4180 sederhana): dukung tanda kutip, koma/titik koma/tab sebagai pemisah. */
export function parseCsv(text: string): Row[] {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] || '';
  const counts = [',', ';', '\t'].map((d) => ({ d, n: firstLine.split(d).length }));
  const delim = counts.sort((a, b) => b.n - a.n)[0].d;
  const rows: Row[] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// ---------------------------------------------------------------------------
// XLSX (ZIP + XML)
// ---------------------------------------------------------------------------

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  // End of Central Directory
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('File bukan .xlsx yang valid.');
  const count = view.getUint16(eocd + 10, true);
  let ptr = view.getUint32(eocd + 16, true);
  const files = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOff = view.getUint32(ptr + 42, true);
    const name = dec.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;
    if (!/^xl\/(sharedStrings\.xml|workbook\.xml|worksheets\/sheet\d+\.xml|_rels\/workbook\.xml\.rels)$/.test(name)) continue;
    const lNameLen = view.getUint16(localOff + 26, true);
    const lExtraLen = view.getUint16(localOff + 28, true);
    const start = localOff + 30 + lNameLen + lExtraLen;
    const raw = bytes.subarray(start, start + compSize);
    files.set(name, method === 0 ? raw : await inflateRaw(raw));
  }
  return files;
}

function colIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export async function parseXlsx(buf: ArrayBuffer): Promise<Row[]> {
  const files = await unzip(buf);
  const dec = new TextDecoder();
  const parser = new DOMParser();
  const shared: string[] = [];
  const ss = files.get('xl/sharedStrings.xml');
  if (ss) {
    const doc = parser.parseFromString(dec.decode(ss), 'application/xml');
    Array.from(doc.getElementsByTagName('si')).forEach((si) => {
      shared.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent || '').join(''));
    });
  }
  const sheetName =
    Array.from(files.keys())
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]))[0] || '';
  const sheet = files.get(sheetName);
  if (!sheet) throw new Error('Sheet tidak ditemukan di file Excel.');
  const doc = parser.parseFromString(dec.decode(sheet), 'application/xml');
  const rows: Row[] = [];
  Array.from(doc.getElementsByTagName('row')).forEach((r) => {
    const out: string[] = [];
    Array.from(r.getElementsByTagName('c')).forEach((c) => {
      const ref = c.getAttribute('r') || '';
      const type = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let val = v;
      if (type === 's') val = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') val = Array.from(c.getElementsByTagName('t')).map((t) => t.textContent || '').join('');
      else if (type === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
      const idx = ref ? colIndex(ref) : out.length;
      while (out.length < idx) out.push('');
      out[idx] = val;
    });
    if (out.some((x) => x.trim() !== '')) rows.push(out);
  });
  return rows;
}

export async function parseSpreadsheetFile(file: File): Promise<Row[]> {
  if (/\.xlsx$/i.test(file.name)) return parseXlsx(await file.arrayBuffer());
  if (/\.xls$/i.test(file.name)) throw new Error('Format .xls lama belum didukung. Simpan ulang sebagai .xlsx atau .csv.');
  return parseCsv(await file.text());
}

// ---------------------------------------------------------------------------
// Pemetaan kolom & normalisasi nilai
// ---------------------------------------------------------------------------

export interface ColumnMap {
  name: number;
  price: number;
  store: number;
  date: number;
  discount: number;
  url: number;
}

const HEADER_KEYS: Record<keyof ColumnMap, RegExp> = {
  name: /^(nama|item|barang|produk|material|aset|kode|sku|id)/i,
  price: /(harga|price|nominal|biaya)/i,
  store: /(toko|store|supplier|suplier|vendor|penjual|sumber)/i,
  date: /(tanggal|tgl|date|waktu)/i,
  discount: /(diskon|discount|member|potongan)/i,
  url: /(url|link|tautan)/i,
};

export function detectColumns(header: Row): ColumnMap {
  const find = (key: keyof ColumnMap) => header.findIndex((h) => HEADER_KEYS[key].test(h.trim()));
  const map: ColumnMap = {
    name: find('name'),
    price: find('price'),
    store: find('store'),
    date: find('date'),
    discount: find('discount'),
    url: find('url'),
  };
  if (map.name < 0) map.name = 0;
  if (map.price < 0) map.price = header.length > 1 ? 1 : 0;
  return map;
}

/** "Rp 12.500" / "12,500.00" / "12500" -> 12500 */
export function parsePrice(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') return raw;
  let s = String(raw || '').replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    const decimalSep = lastDot > lastComma ? '.' : ',';
    const thousandSep = decimalSep === '.' ? ',' : '.';
    s = s.split(thousandSep).join('').replace(decimalSep, '.');
  } else if (lastComma >= 0) {
    s = /,\d{1,2}$/.test(s) && (s.match(/,/g) || []).length === 1 ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if (lastDot >= 0) {
    s = /\.\d{1,2}$/.test(s) && (s.match(/\./g) || []).length === 1 ? s : s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/** YYYY-MM-DD / DD/MM/YYYY / DD-MM-YYYY / serial Excel -> YYYY-MM-DD */
export function parseDateCell(raw: string | null | undefined): string {
  const s = String(raw || '').trim();
  const today = new Date().toISOString().slice(0, 10);
  if (!s) return today;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? today : d.toISOString().slice(0, 10);
}

export function parseDiscountCell(raw: string | null | undefined): { status: DiscountStatus; percent: number | null } {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === '-' || /tidak diketahui|unknown|\?/.test(s)) return { status: 'UNKNOWN', percent: null };
  if (/tanpa|tidak ada|no|none|^0%?$/.test(s)) return { status: 'NO_DISCOUNT', percent: null };
  const pct = s.match(/(\d+(?:[.,]\d+)?)\s*%?/);
  return { status: 'MEMBER_DISCOUNT', percent: pct ? Number(pct[1].replace(',', '.')) : null };
}

/** Link Google Sheet biasa -> URL ekspor CSV publik. */
export function toGoogleSheetCsvUrl(url: string): string {
  const u = url.trim();
  const m = u.match(/docs\.google\.com\/spreadsheets\/d\/(e\/)?([a-zA-Z0-9-_]+)/);
  if (!m) return u;
  const gid = u.match(/[#&?]gid=(\d+)/)?.[1];
  if (m[1]) {
    // Link "Publish to web" (/d/e/...): pakai output=csv
    return `https://docs.google.com/spreadsheets/d/e/${m[2]}/pub?output=csv${gid ? `&gid=${gid}` : ''}`;
  }
  return `https://docs.google.com/spreadsheets/d/${m[2]}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
}
