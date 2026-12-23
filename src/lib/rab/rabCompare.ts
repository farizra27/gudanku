/**
 * Revisi 16 Des (B6): bandingkan dua versi RAB per baris pekerjaan (uraian + satuan).
 * Batch 25: selisih dipecah menjadi akibat volume & akibat harga, dikelompokkan per Bagian, dan baris yang ganti nama
 * dicocokkan lewat kunci denahnya (dwg_source_ref).
 */
import type { RabWorkItem } from '@/types/rab';
import { rowTypeOf } from './rabSheet';
import { rowTabId } from './rabVersions';
import { buildXlsx, type XRow } from './xlsxWriter';

export type CompareStatus = 'SAMA' | 'BERUBAH' | 'BARU' | 'HILANG';
export interface CompareRow {
  key: string;
  name: string;
  /** Uraian di versi pembanding bila berbeda. */
  oldName?: string;
  unit: string;
  /** Bagian (judul) tempat baris ini berada. */
  section: string;
  /** Baris di versi pembanding (lama) & versi yang dibuka. */
  a?: RabWorkItem;
  b?: RabWorkItem;
  volA: number;
  volB: number;
  priceA: number;
  priceB: number;
  totalA: number;
  totalB: number;
  /** Selisih jumlah = byVolume + byPrice. Baris baru / hilang seluruhnya masuk byVolume. */
  diff: number;
  byVolume: number;
  byPrice: number;
  status: CompareStatus;
}
export interface CompareSection {
  name: string;
  totalA: number;
  totalB: number;
  diff: number;
  rows: CompareRow[];
}
export interface CompareResult {
  rows: CompareRow[];
  /** Per Bagian, urutan versi yang dibuka lalu Bagian yang hanya ada di pembanding. */
  sections: CompareSection[];
  totalA: number;
  totalB: number;
  byVolume: number;
  byPrice: number;
  /** Bagian byVolume yang berasal dari baris baru & baris yang hilang. */
  added: number;
  removed: number;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const NO_SECTION = 'Tanpa Bagian';

/** Baris pekerjaan berurutan beserta judul Bagiannya (tiap tab lembar punya judul sendiri). */
function itemsWithSection(list: RabWorkItem[]): { it: RabWorkItem; section: string }[] {
  const tabs = new Map<string, RabWorkItem[]>();
  for (const i of [...list].sort((x, y) => x.sort_order - y.sort_order)) tabs.set(rowTabId(i), [...(tabs.get(rowTabId(i)) || []), i]);
  return [...tabs.values()].flatMap((rows) => {
    // Lembar yang hanya memakai Sub-bagian dikelompokkan menurut sub-bagiannya.
    const head = rows.some((r) => rowTypeOf(r) === 'BAGIAN') ? 'BAGIAN' : 'SUB';
    let section = NO_SECTION;
    return rows.flatMap((it) => {
      if (rowTypeOf(it) === head && it.work_name.trim()) section = it.work_name.trim();
      return rowTypeOf(it) === 'ITEM' && it.work_name.trim() !== '' ? [{ it, section }] : [];
    });
  });
}

/** a = versi pembanding (mis. Disetujui), b = versi yang dibuka. */
export function compareVersions(aItems: RabWorkItem[], bItems: RabWorkItem[]): CompareResult {
  type E = { it: RabWorkItem; section: string };
  const la = itemsWithSection(aItems);
  const lb = itemsWithSection(bItems);
  const pair = new Map<E, E>();
  const free = new Set(la);
  /** Pasangkan baris yang belum berpasangan dan kuncinya sama, berurutan. */
  const match = (keyOf: (e: E) => string | null) => {
    const by = new Map<string, E[]>();
    for (const e of free) {
      const k = keyOf(e);
      if (k) by.set(k, [...(by.get(k) || []), e]);
    }
    for (const e of lb) {
      if (pair.has(e)) continue;
      const k = keyOf(e);
      const hit = k ? by.get(k)?.shift() : undefined;
      if (!hit) continue;
      pair.set(e, hit);
      free.delete(hit);
    }
  };
  const nameKey = (e: E) => `${norm(e.it.work_name)}|${norm(e.it.unit)}`;
  // Uraian yang sama di Bagian yang sama lebih dulu, lalu di Bagian mana pun, lalu kunci denah untuk baris yang ganti nama.
  match((e) => `${norm(e.section)}|${nameKey(e)}`);
  match(nameKey);
  match((e) => (e.it.dwg_source_ref ? `${e.it.dwg_source_ref}|${norm(e.it.unit)}` : null));

  const seen = new Map<string, number>();
  const make = (a: E | undefined, b: E | undefined): CompareRow => {
    const e = (b || a)!;
    const k = nameKey(e);
    const j = seen.get(k) ?? 0;
    seen.set(k, j + 1);
    const [volA, volB, priceA, priceB] = [n(a?.it.volume), n(b?.it.volume), n(a?.it.unit_price_rab), n(b?.it.unit_price_rab)];
    const [totalA, totalB] = [volA * priceA, volB * priceB];
    const status: CompareStatus = !a ? 'BARU' : !b ? 'HILANG' : Math.abs(volA - volB) > 1e-6 || Math.abs(priceA - priceB) > 1e-6 ? 'BERUBAH' : 'SAMA';
    const byPrice = a && b ? volB * (priceB - priceA) : 0;
    const old = a && b && norm(a.it.work_name) !== norm(b.it.work_name) ? { oldName: a.it.work_name } : {};
    return { key: `${k}#${j}`, name: e.it.work_name, ...old, unit: e.it.unit, section: e.section, a: a?.it, b: b?.it, volA, volB, priceA, priceB, totalA, totalB, diff: totalB - totalA, byVolume: totalB - totalA - byPrice, byPrice, status };
  };
  const rows = [...lb.map((e) => make(pair.get(e), e)), ...la.filter((e) => free.has(e)).map((e) => make(e, undefined))];
  const secs = new Map<string, CompareSection>();
  for (const r of rows) {
    const k = norm(r.section);
    const s = secs.get(k) || { name: r.section, totalA: 0, totalB: 0, diff: 0, rows: [] };
    s.totalA += r.totalA;
    s.totalB += r.totalB;
    s.diff += r.diff;
    s.rows.push(r);
    secs.set(k, s);
  }
  const sum = (f: (r: CompareRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  return {
    rows,
    sections: [...secs.values()],
    totalA: sum((r) => r.totalA),
    totalB: sum((r) => r.totalB),
    byVolume: sum((r) => r.byVolume),
    byPrice: sum((r) => r.byPrice),
    added: sum((r) => (r.status === 'BARU' ? r.diff : 0)),
    removed: sum((r) => (r.status === 'HILANG' ? r.diff : 0)),
  };
}

/** Persentase perubahan terhadap harga lama; null bila harga lamanya nol (baris baru). */
export const diffPct = (a: number, b: number): number | null => (Math.abs(a) < 0.5 ? null : ((b - a) / a) * 100);

export const STATUS_LABEL: Record<CompareStatus, string> = { SAMA: 'Sama', BERUBAH: 'Berubah', BARU: 'Baru', HILANG: 'Dihapus' };

/** Berkas Excel: lembar Ringkasan per Bagian + lembar Rincian per baris. */
export function compareXlsx(cmp: CompareResult, names: { project: string; a: string; b: string }): Blob {
  const head = (list: string[]): XRow => list.map((v) => ({ v, s: 'header' }));
  const pct = (a: number, b: number): XRow[number] => {
    const p = diffPct(a, b);
    return p === null ? { v: null, s: 'text' } : { v: Math.round(p * 100) / 100, s: 'num' };
  };
  const title: XRow[] = [[{ v: `Perbandingan RAB ${names.project}`.trim(), s: 'title' }], [{ v: `${names.a} dibandingkan dengan ${names.b}. Sebelum diskon dan pajak.` }], []];
  const recap: XRow[] = [
    ...title,
    head(['Bagian', names.a, names.b, 'Selisih', 'Selisih %']),
    ...cmp.sections.map((s): XRow => [{ v: s.name }, { v: s.totalA, s: 'plainMoney' }, { v: s.totalB, s: 'plainMoney' }, { v: s.diff, s: 'plainMoney' }, pct(s.totalA, s.totalB)]),
    [{ v: 'TOTAL', s: 'bold' }, { v: cmp.totalA, s: 'plainMoneyBold' }, { v: cmp.totalB, s: 'plainMoneyBold' }, { v: cmp.totalB - cmp.totalA, s: 'plainMoneyBold' }, pct(cmp.totalA, cmp.totalB)],
    [],
    [{ v: 'Akibat volume (termasuk baris baru & dihapus)' }, { v: null }, { v: null }, { v: cmp.byVolume, s: 'plainMoney' }],
    [{ v: 'Akibat harga satuan' }, { v: null }, { v: null }, { v: cmp.byPrice, s: 'plainMoney' }],
  ];
  const detail: XRow[] = [
    ...title,
    head(['Bagian', 'Uraian', 'Satuan', 'Status', 'Volume lama', 'Volume baru', 'Selisih volume', 'Harga lama', 'Harga baru', 'Jumlah lama', 'Jumlah baru', 'Selisih', 'Selisih %', 'Akibat volume', 'Akibat harga']),
    ...cmp.sections.flatMap((s) =>
      s.rows.map((r): XRow => [
        { v: s.name },
        { v: r.oldName ? `${r.name} (dulu: ${r.oldName})` : r.name },
        { v: r.unit },
        { v: STATUS_LABEL[r.status] },
        { v: r.a ? r.volA : null, s: r.a ? 'num' : 'text' },
        { v: r.b ? r.volB : null, s: r.b ? 'num' : 'text' },
        { v: Math.round((r.volB - r.volA) * 1000) / 1000, s: 'num' },
        { v: r.a ? r.priceA : null, s: r.a ? 'plainMoney' : 'text' },
        { v: r.b ? r.priceB : null, s: r.b ? 'plainMoney' : 'text' },
        { v: r.totalA, s: 'plainMoney' },
        { v: r.totalB, s: 'plainMoney' },
        { v: r.diff, s: 'plainMoney' },
        pct(r.totalA, r.totalB),
        { v: r.byVolume, s: 'plainMoney' },
        { v: r.byPrice, s: 'plainMoney' },
      ])
    ),
  ];
  return buildXlsx([
    { name: 'Ringkasan', rows: recap, colWidths: [46, 20, 20, 20, 12] },
    { name: 'Rincian', rows: detail, colWidths: [28, 52, 9, 11, 12, 12, 13, 15, 15, 17, 17, 17, 12, 17, 17] },
  ]);
}
