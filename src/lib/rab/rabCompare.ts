/**
 * Revisi 16 Des (B6): bandingkan dua versi RAB per baris pekerjaan (uraian + satuan).
 */
import type { RabWorkItem } from '@/types/rab';

export type CompareStatus = 'SAMA' | 'BERUBAH' | 'BARU' | 'HILANG';
export interface CompareRow {
  key: string;
  name: string;
  unit: string;
  /** Baris di versi pembanding (lama) & versi yang dibuka. */
  a?: RabWorkItem;
  b?: RabWorkItem;
  volA: number;
  volB: number;
  priceA: number;
  priceB: number;
  totalA: number;
  totalB: number;
  status: CompareStatus;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const isItem = (i: RabWorkItem) => (i.row_type || 'ITEM') === 'ITEM' && i.work_name.trim() !== '';

/** a = versi pembanding (mis. Disetujui), b = versi yang dibuka. */
export function compareVersions(aItems: RabWorkItem[], bItems: RabWorkItem[]): { rows: CompareRow[]; totalA: number; totalB: number } {
  const keyed = (list: RabWorkItem[]) => {
    const m = new Map<string, RabWorkItem[]>();
    for (const i of [...list].filter(isItem).sort((x, y) => x.sort_order - y.sort_order)) {
      const k = `${norm(i.work_name)}|${norm(i.unit)}`;
      m.set(k, [...(m.get(k) || []), i]);
    }
    return m;
  };
  const A = keyed(aItems);
  const B = keyed(bItems);
  const keys = [...new Set([...B.keys(), ...A.keys()])];
  const rows: CompareRow[] = [];
  for (const k of keys) {
    const la = A.get(k) || [];
    const lb = B.get(k) || [];
    const len = Math.max(la.length, lb.length);
    for (let j = 0; j < len; j++) {
      const a = la[j];
      const b = lb[j];
      const volA = n(a?.volume);
      const volB = n(b?.volume);
      const priceA = n(a?.unit_price_rab);
      const priceB = n(b?.unit_price_rab);
      const status: CompareStatus = !a ? 'BARU' : !b ? 'HILANG' : Math.abs(volA - volB) > 1e-6 || Math.abs(priceA - priceB) > 1e-6 ? 'BERUBAH' : 'SAMA';
      rows.push({ key: `${k}#${j}`, name: (b || a)!.work_name, unit: (b || a)!.unit, a, b, volA, volB, priceA, priceB, totalA: volA * priceA, totalB: volB * priceB, status });
    }
  }
  return { rows, totalA: rows.reduce((s, r) => s + r.totalA, 0), totalB: rows.reduce((s, r) => s + r.totalB, 0) };
}
