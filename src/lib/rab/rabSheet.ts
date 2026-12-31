/**
 * RaB.Ku — Lembar RAB ala Excel (Update 5 Des 2026, tahap 1 desain ulang menu Buat RAB).
 *
 * Fungsi murni (tanpa I/O):
 * - urutan baris satu lembar (data lama per tab fase diurutkan per fase + judul Bagian virtual),
 * - penomoran A / A.1 / 1 dan baris Sub.Total otomatis,
 * - tebakan fase Gudangku dari uraian (pembuat RAB tidak pernah memilih fase).
 */
import type { RabHeader, RabRowType, RabWorkItem, RabWorkMaster } from '@/types/rab';
import { normalizeWorkName, type PhaseRef, type RabTotals } from './rabCalc';

export const ROW_TYPE_LABEL: Record<RabRowType, string> = {
  BAGIAN: 'Bagian',
  SUB: 'Sub-bagian',
  ITEM: 'Item pekerjaan',
  CATATAN: 'Catatan',
};

export const rowTypeOf = (it: Pick<RabWorkItem, 'row_type'>): RabRowType => it.row_type || 'ITEM';
export const isItemRow = (it: Pick<RabWorkItem, 'row_type'>) => rowTypeOf(it) === 'ITEM';

/** Huruf Bagian: 0 → A, 25 → Z, 26 → AA. */
export function sectionLetter(idx: number): string {
  let n = idx;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

const VIRTUAL_PREFIX = 'virt-';
export const isVirtualRow = (id: string) => id.startsWith(VIRTUAL_PREFIX);

/**
 * Urutan baris lembar. Lembar baru (`sheet_layout`) cukup diurutkan sort_order. Data lama (sort_order
 * per tab fase) diurutkan menurut urutan fase dan diberi judul Bagian virtual (nama fase), supaya
 * tampil sama seperti hasil konversi — dipakai untuk RAB lama yang sudah LOCKED / arsip (hanya baca).
 */
export function orderedSheetRows(header: Pick<RabHeader, 'sheet_layout'>, rows: RabWorkItem[], phases: PhaseRef[]): RabWorkItem[] {
  const bySort = [...rows].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  if (header.sheet_layout) return bySort;
  return legacyToSheet(bySort, phases, (pid, name) => ({
    id: `${VIRTUAL_PREFIX}${pid || 'lain'}`,
    rab_id: rows[0]?.rab_id || '',
    progress_master_id: null,
    sort_order: 0,
    work_name: name,
    block_group: null,
    volume: 0,
    unit: '',
    unit_price_rab: 0,
    rap_mode: 'CEPAT',
    unit_price_rap: 0,
    highlight_status: 'FIX',
    is_discountable: false,
    created_at: '',
    updated_at: '',
    row_type: 'BAGIAN',
  }));
}

/** Gabungkan baris lama per fase menjadi satu urutan + judul Bagian per fase (pembuat judul disuntik). */
export function legacyToSheet(
  rowsBySort: RabWorkItem[],
  phases: PhaseRef[],
  makeHeading: (phaseId: string | null, name: string) => RabWorkItem
): RabWorkItem[] {
  const order = [...phases.map((p) => p.id), ''];
  const known = new Set(phases.map((p) => p.id));
  const out: RabWorkItem[] = [];
  for (const pid of order) {
    const list = rowsBySort.filter((r) => {
      const k = r.progress_master_id && known.has(r.progress_master_id) ? r.progress_master_id : '';
      return k === pid;
    });
    if (list.length === 0) continue;
    const name = pid ? phases.find((p) => p.id === pid)?.name || 'Pekerjaan' : 'Pekerjaan Lain-lain';
    out.push(makeHeading(pid || null, name.toUpperCase()));
    out.push(...list);
  }
  return out;
}

export type SheetRowKind = RabRowType | 'SUBTOTAL';

export interface SheetRow {
  key: string;
  kind: SheetRowKind;
  item?: RabWorkItem;
  /** Nomor tampil: "A", "A.1", "3", atau "" (catatan / subtotal). */
  no: string;
  /** Label subtotal, mis. "Sub.Total A.1". */
  label?: string;
  rab: number;
  rap: number;
  /** Indeks baris ITEM (0..n) untuk navigasi Enter ala Excel; -1 untuk baris lain. */
  itemIndex: number;
}

/** Susun baris tampil + Sub.Total otomatis dari baris yang sudah urut. */
export function buildSheet(rows: RabWorkItem[], totals: Pick<RabTotals, 'byId'>): SheetRow[] {
  const out: SheetRow[] = [];
  let bagianIdx = -1;
  let bag: { no: string; rab: number; rap: number; id: string } | null = null;
  let sub: { no: string; rab: number; rap: number; id: string } | null = null;
  let subIdx = 0;
  let itemNo = 0;
  let itemIndex = 0;
  const closeSub = () => {
    if (sub) out.push({ key: `st-${sub.id}`, kind: 'SUBTOTAL', no: '', label: `Sub.Total ${sub.no}`, rab: sub.rab, rap: sub.rap, itemIndex: -1 });
    sub = null;
  };
  const closeBag = () => {
    closeSub();
    if (bag) out.push({ key: `st-${bag.id}`, kind: 'SUBTOTAL', no: '', label: `Sub.Total ${bag.no}`, rab: bag.rab, rap: bag.rap, itemIndex: -1 });
    bag = null;
  };
  for (const it of rows) {
    const kind = rowTypeOf(it);
    if (kind === 'BAGIAN') {
      closeBag();
      bagianIdx += 1;
      subIdx = 0;
      itemNo = 0;
      bag = { no: sectionLetter(bagianIdx), rab: 0, rap: 0, id: it.id };
      out.push({ key: it.id, kind, item: it, no: bag.no, rab: 0, rap: 0, itemIndex: -1 });
    } else if (kind === 'SUB') {
      closeSub();
      subIdx += 1;
      itemNo = 0;
      const no = bag ? `${(bag as { no: string }).no}.${subIdx}` : String(subIdx);
      sub = { no, rab: 0, rap: 0, id: it.id };
      out.push({ key: it.id, kind, item: it, no, rab: 0, rap: 0, itemIndex: -1 });
    } else if (kind === 'CATATAN') {
      out.push({ key: it.id, kind, item: it, no: '', rab: 0, rap: 0, itemIndex: -1 });
    } else {
      itemNo += 1;
      const c = totals.byId.get(it.id);
      const rab = c?.totalRab || 0;
      const rap = c?.totalRap || 0;
      if (sub) {
        (sub as { rab: number }).rab += rab;
        (sub as { rap: number }).rap += rap;
      }
      if (bag) {
        (bag as { rab: number }).rab += rab;
        (bag as { rap: number }).rap += rap;
      }
      out.push({ key: it.id, kind: 'ITEM', item: it, no: String(itemNo), rab, rap, itemIndex: itemIndex++ });
    }
  }
  closeBag();
  // Fill totals on heading rows (dipakai di tampilan HP)
  const totalById = new Map(out.filter((r) => r.kind === 'SUBTOTAL').map((r) => [r.key.slice(3), r]));
  for (const r of out) {
    if ((r.kind === 'BAGIAN' || r.kind === 'SUB') && totalById.has(r.key)) {
      const t = totalById.get(r.key)!;
      r.rab = t.rab;
      r.rap = t.rap;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tebakan fase otomatis (fase Gudangku tidak pernah dipilih pembuat RAB)
// ---------------------------------------------------------------------------
export interface PhaseGuessContext {
  phases: PhaseRef[];
  /** Task Gudangku → fase (dari progress_task_mappings). */
  tasks: { name: string; phaseId: string }[];
  /** Pustaka harga historis (phase_name dari RAB yang sudah dikunci). */
  masters: Pick<RabWorkMaster, 'normalized_name' | 'phase_name'>[];
}

const STOP = new Set([
  'pekerjaan', 'pek', 'pasang', 'pemasangan', 'dan', 'atau', 'untuk', 'dengan', 'di', 'ke', 'yang', 'lengkap', 'ex', 'setara', 'cm', 'mm', 'm', 'lt', 'lantai',
  'ukuran', 'type', 'tipe', 'baru', 'bagian', 'area', 'ruang', 'ruangan', 'by', 'owner', 'oleh', 'pemilik', 'supply', 'x',
]);
const tokens = (s: string) => normalizeWorkName(s).split(' ').filter((t) => t.length > 1 && !STOP.has(t) && !/^\d+$/.test(t));

/** Kata kunci uraian → kata kunci nama fase (urutan = prioritas). */
const BUCKETS: { re: RegExp; phaseKeys: string[] }[] = [
  { re: /\b(survey|survei|pengukuran|bouw ?plank|bow ?plank|uitset|direksi|barak|gudang material|listrik kerja|air kerja|gambar|imb|pbg|mobilisasi|pagar (seng|pengaman|proyek))/, phaseKeys: ['persiapan'] },
  { re: /\b(bongkar|bongkaran|bobok|pembongkaran)/, phaseKeys: ['bongkar', 'persiapan'] },
  { re: /\b(galian|pondasi|fondasi|sloof|balok|plat|ring|bekisting|begesting|pembesian|besi|cor|urugan|pemadatan|rabat|dack|dak|struktur|tapak|cycloop|batu kali|waterstop)/, phaseKeys: ['struktur', 'pondasi'] },
  { re: /\bkolom(?! praktis)/, phaseKeys: ['struktur'] },
  { re: /\b(dinding|bata|batako|bataco|hebel|kolom praktis|roster)/, phaseKeys: ['dinding', 'struktur'] },
  { re: /\b(atap|genteng|baja ringan|lisplank|listplank|bubungan|talang|nok)/, phaseKeys: ['atap', 'struktur'] },
  { re: /\bkusen\b(?!.*alumin)/, phaseKeys: ['kusen', 'dinding', 'struktur'] },
  { re: /\b(alumin|kaca|rayband|pintu|jendela)/, phaseKeys: ['kusen', 'finishing'] },
  { re: /\b(plester|acian|amplas|pengamplasan|benangan|tali air|cat|keramik|granit|plafon|plafond|gypsum|gipsum|polytur|plint|waterproof|kedap air|nat|homogenous|parket|marmer|teraso|tegel|vinyl|batu alam lantai)/, phaseKeys: ['finishing'] },
  { re: /\b(instalasi|listrik|lampu|downlight|stop ?kontak|saklar|kabel|mcb|panel|penangkal petir|arde|grounding)/, phaseKeys: ['listrik', 'elektrikal', 'mep', 'instalasi', 'finishing'] },
  { re: /\b(pipa|plumbing|sanitair|closet|kloset|kran|floor ?drain|wastafel|water ?heater|exhaust|pompa|septic|septik|peresapan|tandon|toren|tangki|ground tank)/, phaseKeys: ['plumbing', 'sanitair', 'mep', 'instalasi', 'finishing'] },
  { re: /\b(kolam|pool|skimmer|skimer)/, phaseKeys: ['kolam', 'luar'] },
  { re: /\b(taman|paving|carport|car port|pagar|septic|got|gorong|pooldeck|halaman)/, phaseKeys: ['luar', 'taman', 'finishing'] },
  { re: /\b(pembersihan akhir|serah terima)/, phaseKeys: ['serah', 'pembersihan', 'finishing'] },
];

/** Nomor lantai dari teks ("lt.2", "lantai 2", "Lt 1"). */
export function floorOf(text: string): number | null {
  const t = normalizeWorkName(text);
  const m = t.match(/\b(?:lt|lantai)\s*(\d{1,2})\b/);
  return m ? Number(m[1]) : /\blantai dasar\b/.test(t) ? 1 : null;
}

/**
 * Tebak fase Gudangku untuk satu baris item. Urutan bukti: pustaka harga historis (nama sama),
 * kemiripan dengan nama task Gudangku, lalu kata kunci; label lantai di uraian / judul Bagian
 * menggeser pilihan ke fase lantai yang sama. Mengembalikan null bila tidak yakin (= Lain-lain).
 */
export function guessPhase(workName: string, headingContext: string, ctx: PhaseGuessContext): string | null {
  const name = normalizeWorkName(workName);
  if (!name || ctx.phases.length === 0) return null;
  const score = new Map<string, number>();
  const add = (pid: string, v: number) => score.set(pid, (score.get(pid) || 0) + v);
  const phaseNorm = ctx.phases.map((p) => ({ id: p.id, n: normalizeWorkName(`${p.name} ${p.floorName || ''}`) }));

  // 1. Pustaka historis: nama pekerjaan identik → fase yang dipakai di RAB lama
  const hist = ctx.masters.filter((m) => m.normalized_name === name && m.phase_name);
  for (const m of hist) {
    const pn = normalizeWorkName(m.phase_name || '');
    const hit = phaseNorm.find((p) => p.n === pn) || phaseNorm.find((p) => p.n.includes(pn) || pn.includes(p.n));
    if (hit) add(hit.id, 5);
  }

  // 2. Kemiripan dengan task Gudangku
  const tk = new Set(tokens(workName));
  if (tk.size) {
    for (const t of ctx.tasks) {
      const tt = tokens(t.name);
      if (!tt.length) continue;
      const inter = tt.filter((x) => tk.has(x)).length;
      const ratio = inter / Math.max(tt.length, Math.min(tk.size, 4));
      if (inter > 0 && ratio >= 0.5) add(t.phaseId, 4 * ratio);
    }
  }

  // 3. Kata kunci (uraian dulu, judul Bagian sebagai cadangan)
  const kwFor = (text: string, weight: number) => {
    const n = normalizeWorkName(text);
    for (const b of BUCKETS) {
      if (!b.re.test(n)) continue;
      for (let i = 0; i < b.phaseKeys.length; i++) {
        const hits = phaseNorm.filter((p) => p.n.includes(b.phaseKeys[i]));
        if (hits.length) {
          hits.forEach((h) => add(h.id, weight - i * 0.2));
          break;
        }
      }
    }
  };
  kwFor(workName, 3);
  if (headingContext) kwFor(headingContext, 1.5);

  if (score.size === 0) return null;

  // 4. Lantai: "lt.2" di uraian (atau judul) → fase berlabel lantai yang sama
  const floor = floorOf(workName) ?? floorOf(headingContext);
  if (floor !== null) {
    for (const p of phaseNorm) {
      if (!score.has(p.id)) continue;
      const pf = floorOf(p.n);
      if (pf === floor) add(p.id, 2);
      else if (pf !== null) add(p.id, -2.5);
    }
  }

  let best: string | null = null;
  let bestScore = 0;
  for (const p of ctx.phases) {
    const s = score.get(p.id) || 0;
    if (s > bestScore + 1e-9) {
      best = p.id;
      bestScore = s;
    }
  }
  return bestScore >= 2 ? best : null;
}

/** Judul Bagian / Sub-bagian beserta baris di bawahnya, sampai judul setingkat berikutnya. Kosong bila bukan judul. */
export function sectionBlock(rows: RabWorkItem[], headingId: string): RabWorkItem[] {
  const start = rows.findIndex((r) => r.id === headingId);
  const kind = rows[start]?.row_type || 'ITEM';
  if (start < 0 || (kind !== 'BAGIAN' && kind !== 'SUB')) return [];
  let end = start + 1;
  while (end < rows.length && rows[end].row_type !== 'BAGIAN' && !(kind === 'SUB' && rows[end].row_type === 'SUB')) end++;
  return rows.slice(start, end);
}

/** Teks judul (Bagian + Sub) terdekat di atas sebuah baris — konteks tebakan fase. */
export function headingContextFor(rows: RabWorkItem[], itemId: string): string {
  const idx = rows.findIndex((r) => r.id === itemId);
  let bag = '';
  let sub = '';
  for (let i = idx - 1; i >= 0; i--) {
    const k = rowTypeOf(rows[i]);
    if (k === 'SUB' && !sub && !bag) sub = rows[i].work_name;
    if (k === 'BAGIAN') {
      bag = rows[i].work_name;
      break;
    }
  }
  return `${bag} ${sub}`.trim();
}
