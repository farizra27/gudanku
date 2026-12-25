/**
 * Pekerjaan saran denah yang belum ada di lembar RAB (permintaan Fariz 25 Des): Update RAB menambah yang kurang saja,
 * tanpa menggandakan baris yang sudah ada. Murni hitungan; penulisannya di rabStore.addMissingRows.
 */
import type { RabWorkItem } from '@/types/rab';
import { dwgRefOf, type DraftRow, type DraftSection } from './autoRab';

export interface MissingRow {
  row: DraftRow;
  /** Baris lembar yang tidak lagi disarankan denah tetapi mirip, mis. tipe pintu berganti kode. Bawaannya tidak dicentang. */
  like: string | null;
}

export interface MissingSection {
  key: string;
  title: string;
  rows: MissingRow[];
}

const bodyOf = (ref: string) => ref.slice(ref.indexOf('|') + 1);
const keyOf = (ref: string) => ref.slice(0, ref.indexOf('|'));
/** Dua kata pertama yang bermakna: "Penutup atap genteng metal" → "penutup atap". */
const head = (ref: string) => (bodyOf(ref).match(/[\p{L}\d]+/gu) || []).slice(0, 2).join(' ');
/** Ukuran dalam kurung, mis. "(0,9 × 2,2 m)", untuk mengenali tipe yang berganti kode. */
const sizeOf = (name: string) => name.match(/\([^)]*×[^)]*\)/)?.[0] ?? null;
const isItem = (r: Pick<RabWorkItem, 'row_type'>) => (r.row_type || 'ITEM') === 'ITEM';

export function missingRows(rows: Pick<RabWorkItem, 'work_name' | 'row_type' | 'dwg_source_ref'>[], sections: DraftSection[]): MissingSection[] {
  const items = rows.filter((r) => isItem(r) && r.work_name.trim());
  const refs = new Set(items.map((r) => r.dwg_source_ref).filter(Boolean) as string[]);
  // Baris yang diketik sendiri dengan uraian yang sama juga dianggap sudah ada.
  const names = new Set(items.map((r) => bodyOf(dwgRefOf('', r.work_name))));
  const wanted = new Set(sections.flatMap((s) => s.rows.map((r) => r.ref)));
  const stale = items.filter((r) => r.dwg_source_ref && !wanted.has(r.dwg_source_ref));
  return sections
    .map((s) => ({
      key: s.key,
      title: s.title,
      rows: s.rows
        .filter((r) => r.type === 'ITEM' && !!r.ref && r.volume > 0 && !refs.has(r.ref) && !names.has(bodyOf(dwgRefOf('', r.name))))
        .map((row) => {
          const near = stale.filter((x) => keyOf(x.dwg_source_ref!) === keyOf(row.ref!) && head(x.dwg_source_ref!) === head(row.ref!));
          const size = sizeOf(row.name);
          return { row, like: ((size && near.find((x) => sizeOf(x.work_name) === size)) || near[0])?.work_name ?? null };
        }),
    }))
    .filter((s) => s.rows.length > 0);
}

/**
 * Letak sisipan (indeks) untuk satu Bagian: di bawah baris saran terakhir dari Bagian yang sama. Bila belum ada,
 * Bagian baru dibuat setelah Bagian saran sebelumnya, atau di akhir lembar.
 */
export function missingAnchor(list: Pick<RabWorkItem, 'row_type' | 'dwg_source_ref'>[], key: string, order: string[]): { at: number; newSection: boolean } {
  const lastOf = (k: string) => list.reduce((m, r, i) => (r.dwg_source_ref && keyOf(r.dwg_source_ref) === k ? i : m), -1);
  const own = lastOf(key);
  if (own >= 0) return { at: own + 1, newSection: false };
  for (let i = order.indexOf(key) - 1; i >= 0; i--) {
    let at = lastOf(order[i]);
    if (at < 0) continue;
    at++;
    while (at < list.length && (list[at].row_type || 'ITEM') !== 'BAGIAN') at++;
    return { at, newSection: true };
  }
  return { at: list.length, newSection: true };
}
