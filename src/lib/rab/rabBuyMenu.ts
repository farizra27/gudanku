/**
 * Menu Belanja: barang bernomor dari denah (rabBuyList) dalam satuan beli toko, harga & sumbernya, 14 kelompok, dan 5 tahap.
 * Jumlah beli = kebutuhan semua tahap × (1 + cadangan) ÷ isi kemasan, dibulatkan ke atas sekali saja.
 * Murni: tidak mengubah RAB, stok gudang, batas beli, maupun centang sudah dibeli.
 */
import type { AppDatabaseSnapshot, MaterialRecord } from '@/types/database';
import type { RabBuySheet, RabRapBreakdown, RabSiteModel, RabWorkItem } from '@/types/rab';
import { getBaseUnitLabel, getUnitPricePerBase } from '@/lib/inventoryEngine';
import { workMatch } from './autoRab';
import { buyChecks, buyList, STAGES, unitText, type BuyItem } from './rabBuyList';
import { normalizeWorkName } from './rabCalc';
import { normUnit } from './rabCoefficients';
import { isItemRow } from './rabSheet';
import { buildXlsx, type XCell, type XRow } from './xlsxWriter';

export const GROUPS = [
  'Tanah, pasir, batu & semen', 'Beton, besi & cetakan', 'Plafon & atap', 'Kabel listrik', 'Saklar, stop kontak & dos', 'Pipa kabel', 'Panel & pengaman',
  'Lampu & kipas buang', 'Pembumian', 'Pipa air & sambungan', 'Sanitair & alat air', 'Lantai, dinding & cat', 'Kusen, kaca & besi', 'Bahan bantu',
] as const;
/** Aturan pertama yang cocok dipakai. Angka = letak di GROUPS. */
const GROUP_RULE: [RegExp, number][] = [
  [/^kabel /i, 3], [/^(saklar|stop kontak|dos |tedos|grid )/i, 4], [/conduit|pipa kabel|klem kabel/i, 5], [/mcb|meteran listrik|rccb|panel listrik/i, 6],
  [/^lampu|exhaust|kipas|led strip/i, 7], [/grounding|pembumian|arde/i, 8],
  [/talang|kanal |reng |nok|genteng|lisplang|dynabolt|sekrup|hollow|gypsum|plafon|penutup atap|manhole|insulasi|atap/i, 2],
  [/^(kusen|kunci|engsel)|kaca|pagar|railing|gagang|handle|pintu|jendela/i, 12],
  [/keramik|granit|nat$|plint|\bcat\b|amplas|plamir|paving|kanstin|coping|roster|waterproof|batu alam|parket|vinyl/i, 11],
  [/kloset|wastafel|kran|shower|floor drain|sink|water heater|pompa|tandon|tower air|septic|bak |skimmer|main drain|inlet/i, 10],
  [/pipa|knee|tee\)|valve|fitting|sambungan pipa/i, 9],
  [/besi beton|kawat|multiplek|kayu|paku|bekisting|beton kedap|ready|waterstop/i, 1],
  [/pasir|batu|kerikil|split|semen|bata|urug|tanah|perekat/i, 0],
];
export const groupOf = (name: string): number => GROUP_RULE.find(([re]) => re.test(name))?.[1] ?? 13;

/** Isi satu kemasan dalam satuan hitungan. `unit` = satuan yang dibeli di toko. */
interface Pack { per: number; unit: string; note: string }
const PACK_RULE: [RegExp, string, Pack][] = [
  [/^semen pc/i, 'kg', { per: 50, unit: 'sak', note: 'sak 50 kg' }],
  [/^perekat bata/i, 'kg', { per: 40, unit: 'sak', note: 'sak 40 kg' }],
  [/^cat (penutup|alkali|dasar)/i, 'kg', { per: 25, unit: 'pail', note: 'pail 25 kg' }],
  [/^plamir/i, 'kg', { per: 25, unit: 'pail', note: 'pail 25 kg' }],
  [/^sekrup gypsum/i, 'bh', { per: 1000, unit: 'dus', note: 'dus 1.000 buah' }],
  [/^sekrup baja/i, 'bh', { per: 500, unit: 'dus', note: 'dus 500 buah' }],
  [/^keramik dinding/i, 'm2', { per: 1, unit: 'dus', note: 'dus isi 1 m²' }],
  [/^keramik \/ granit/i, 'm2', { per: 1.44, unit: 'dus', note: 'dus isi 1,44 m²' }],
  [/^kabel nym/i, 'm', { per: 50, unit: 'rol', note: 'rol 50 m' }],
  [/^pipa/i, 'm', { per: 4, unit: 'btg', note: 'batang 4 m' }],
];
/** Cadangan: kabel & pipa 10%, dos & keramik dinding 5%, lainnya 0% karena sudah ada di koefisiennya. */
const spareOf = (name: string, unit: string): number => {
  const u = normUnit(unit);
  if (/^kabel /i.test(name) || (/^pipa/i.test(name) && u === 'm')) return 0.1;
  return /^(dos |tedos|keramik dinding)/i.test(name) ? 0.05 : 0;
};
/** Baris yang dibeli sebagai pekerjaan (bahan dan upah jadi satu harga), bukan barang di toko. */
const JOB = /^(pasangan |pengerasan |lantai |septictank|panel mcb|waterproofing |cat waterproofing )/i;
const isJob = (i: Pick<BuyItem, 'name' | 'unit'>) => JOB.test(i.name) || i.unit === 'ls' || (i.unit === 'titik' && /^pipa/i.test(i.name));

export type SourceKind = 'ISIAN' | 'GUDANG' | 'MODAL' | 'RAB' | 'KOSONG';
export interface MenuItem {
  key: string;
  no: number;
  name: string;
  job: boolean;
  group: number;
  need: number;
  needUnit: string;
  spare: number;
  pack: Pack | null;
  unit: string;
  /** Hasil hitungan & jumlah yang dipakai (boleh diganti pengguna). */
  calc: number;
  qty: number;
  price: number;
  source: SourceKind;
  sourceText: string;
  /** Harga lebih dari 6 bulan. */
  old: boolean;
  total: number;
  /** Biaya tiap tahap; jumlahnya persis `total`. */
  stage: number[];
  from: string[];
}
export interface BuyMenu { goods: MenuItem[]; jobs: MenuItem[]; total: number; jobTotal: number; stage: number[]; group: number[]; empty: number; old: number; left: string[] }

const OLD_MS = 183 * 86_400_000;
export const buyKey = (name: string, unit: string) => `${normalizeWorkName(name)}|${normUnit(unit)}`;
const dayText = (s: string) => new Date(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const SYNONYM: [RegExp, string][] = [
  [/\b(hebel|bata ringan|celcon|citicon)\b/g, 'hebel'], [/\bsplit\b|\bkoral\b/g, 'kerikil'], [/\b(portland|gresik|tiga roda|tonasa|bosowa|holcim|dynamix)\b/g, ' '],
  [/\btriplek\b|\btripleks\b|\bplywood\b/g, 'multiplek'], [/\b(zak|pc|sak|harga|per|ready|stok|full|sni|ukuran|uk|cm|mm|dan|untuk)\b/g, ' '], [/\bcat (tembok|interior|penutup)\b/g, 'cat tembok'],
  [/\bgipsum\b|\bgibsum\b/g, 'gypsum'], [/\bmortar\b|\bperekat bata\b|\bperekat hebel\b/g, 'perekat'], [/\bbendrat\b/g, 'kawat bendrat'], [/\bclosed?\b|\bcloset\b/g, 'kloset'], [/\bkeran\b/g, 'kran'],
  [/\bbesi (beton )?(polos |ulir )?(\d+)\b/g, 'besi beton d$3'], [/\bbesi beton o?(\d+)\b/g, 'besi beton d$1'], [/\bkawat kawat\b/g, 'kawat'],
];
/** Kata kunci satu nama barang; "besi 10", "Besi beton Ø10" → besi, beton, d10. */
export function buyTokens(s: string): Set<string> {
  let t = normalizeWorkName(s.replace(/\([^)]*\)/g, ' ').replace(/\b\d+([.,]\d+)?\s*(kg|ltr|liter)\b/gi, ' ').replace(/[Øø⌀]\s*/g, '').replace(/(\d)[x×](?=\d)/gi, '$1x'));
  for (const [re, to] of SYNONYM) t = t.replace(re, to);
  const mm = s.match(/(\d+)\s*mm\b/i);
  return new Set([...t.split(/\s+/).filter((x) => x.length > 1 && !(mm && (x === mm[1] || x === `${mm[1]}mm`))), ...(mm ? [`t${mm[1]}`] : [])]);
}
/** Kemiripan dua nama barang (0–1). Diameter besi dan tebal (mm) harus sama. */
export function buyScore(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  const dia = (x: Set<string>) => [...x].find((q) => /^d\d+$/.test(q));
  if (dia(a) !== dia(b)) return 0;
  const mm = (x: Set<string>) => [...x].find((q) => /^t\d+$/.test(q));
  if (mm(a) && mm(b) && mm(a) !== mm(b)) return 0;
  let n = 0;
  a.forEach((x) => { if (b.has(x)) n++; });
  // Merek dan keterangan tambahan di daftar toko tidak mengurangi nilai sebanyak kata barang yang hilang.
  return n / (a.size + 0.35 * (b.size - n));
}

/** Harga dari master Gudangku: satuannya harus sama dengan satuan beli atau satuan hitungan. */
function fromStore(list: { m: MaterialRecord; t: Set<string> }[], name: string, needUnit: string, unit: string, per: number): { price: number; text: string; at: string } | null {
  const t = buyTokens(name);
  let best: { s: number; at: string; price: number; text: string } | null = null;
  for (const { m, t: mt } of list) {
    const s = buyScore(t, mt);
    if (s < 0.75) continue;
    const price = normUnit(m.purchase_unit) === normUnit(unit) ? Number(m.harga_beli_terakhir) : normUnit(getBaseUnitLabel(m)) === normUnit(needUnit) ? getUnitPricePerBase(m) * per : 0;
    if (!(price > 0)) continue;
    const at = m.purchase_date || m.updated_at || '';
    if (!best || s > best.s + 0.05 || (s >= best.s - 0.05 && at > best.at)) best = { s, at, price, text: m.material_name };
  }
  return best;
}

export interface MenuInput { site: RabSiteModel; sheet?: RabBuySheet; items: RabWorkItem[]; breakdowns: RabRapBreakdown[]; snapshot: Pick<AppDatabaseSnapshot, 'materials'> | null; now?: number }

export function buyMenu({ site, sheet, items, breakdowns, snapshot, now = Date.now() }: MenuInput): BuyMenu {
  const l = buyList(site);
  const store = (snapshot?.materials || []).filter((m) => !m.is_archived && Number(m.harga_beli_terakhir) > 0).map((m) => ({ m, t: buyTokens(`${m.material_name} ${m.size && m.size !== '-' ? m.size : ''}`) }));
  const modal = new Map<string, RabRapBreakdown>();
  for (const b of breakdowns) {
    if (!(Number(b.unit_price_rap) > 0)) continue;
    const k = buyKey(b.item_name, b.unit);
    const cur = modal.get(k);
    if (!cur || b.created_at > cur.created_at) modal.set(k, b);
  }
  const rows = items.filter((i) => isItemRow(i) && (Number(i.unit_price_rap) > 0 || Number(i.unit_price_rab) > 0));
  const make = (i: BuyItem): MenuItem => {
    const job = isJob(i);
    const pack = job ? null : PACK_RULE.find(([re, u]) => re.test(i.name) && normUnit(i.unit) === u)?.[2] ?? null;
    const spare = job ? 0 : spareOf(i.name, i.unit);
    const per = pack?.per ?? 1;
    const unit = pack?.unit ?? i.unit;
    const raw = (i.qty * (1 + spare)) / per;
    const calc = job ? i.qty : /kayu/i.test(i.name) && i.unit === 'm3' ? Math.ceil(raw * 10 - 1e-6) / 10 : Math.ceil(raw - 1e-6);
    const key = buyKey(i.name, i.unit);
    const own = sheet?.price?.[key];
    const mine = sheet?.qty?.[key];
    const qty = mine != null && mine >= 0 ? mine : calc;
    let [price, source, sourceText, at]: [number, SourceKind, string, string] = [0, 'KOSONG', 'Belum ada harga', ''];
    if (own && own.price > 0 && normUnit(own.unit) === normUnit(unit)) [price, source, sourceText, at] = [own.price, 'ISIAN', own.src || 'Isian Anda', own.at];
    else if (job) {
      let hit: { s: number; r: RabWorkItem } | null = null;
      for (const r of rows) { const s = Math.max(...i.from.map((f) => workMatch(f, i.unit, r.work_name, r.unit)), workMatch(i.name, i.unit, r.work_name, r.unit)); if (s > (hit?.s ?? 0.6)) hit = { s, r }; }
      if (hit) { const cost = Number(hit.r.unit_price_rap) > 0; [price, source, sourceText, at] = [Number(cost ? hit.r.unit_price_rap : hit.r.unit_price_rab), 'RAB', cost ? 'Modal di RAB ini' : 'Harga jual di RAB ini', '']; }
    } else {
      const g = fromStore(store, i.name, i.unit, unit, per);
      const b = modal.get(key);
      if (g) [price, source, sourceText, at] = [g.price, 'GUDANG', `GudanKu: ${g.text}`, g.at];
      else if (b) [price, source, sourceText, at] = [Number(b.unit_price_rap) * per, 'MODAL', 'Rincian modal RAB', b.created_at];
    }
    price = Math.round(price);
    const old = price > 0 && !!at && now - Date.parse(at) > OLD_MS;
    const total = Math.round(qty * price);
    const sum = i.stage.reduce((a, b) => a + b, 0) || 1;
    const stage = i.stage.map((v) => Math.floor((total * v) / sum));
    const last = i.stage.reduce((k, v, n) => (v > 0 ? n : k), 0);
    stage[last] += total - stage.reduce((a, b) => a + b, 0);
    return { key, no: i.no, name: i.name, job, group: groupOf(i.name), need: i.qty, needUnit: i.unit, spare, pack, unit, calc, qty, price, source, sourceText: at ? `${sourceText}, ${dayText(at)}` : sourceText, old, total, stage, from: i.from };
  };
  const all = l.items.map(make);
  const goods = all.filter((i) => !i.job);
  const jobs = all.filter((i) => i.job);
  const sumOf = (a: MenuItem[]) => a.reduce((s, i) => s + i.total, 0);
  return {
    goods, jobs, total: sumOf(goods), jobTotal: sumOf(jobs),
    stage: STAGES.map((_, k) => goods.reduce((s, i) => s + i.stage[k], 0)),
    group: GROUPS.map((_, g) => sumOf(goods.filter((i) => i.group === g))),
    empty: goods.filter((i) => !(i.price > 0)).length, old: goods.filter((i) => i.old).length, left: l.left,
  };
}

export interface MenuCheck { item: string; need: string; have: string; ok: boolean }
/** Lembar periksa: jumlah biaya, harga kosong, dan besi. */
export function menuChecks(site: RabSiteModel, m: BuyMenu): MenuCheck[] {
  const n = (v: number) => Math.round(v).toLocaleString('id-ID');
  const [g, s] = [m.group.reduce((a, b) => a + b, 0), m.stage.reduce((a, b) => a + b, 0)];
  const cut = m.goods.filter((i) => i.qty < i.calc);
  return [
    { item: 'Total semua kelompok sama dengan total bahan', need: n(m.total), have: n(g), ok: g === m.total },
    { item: 'Total lima tahap sama dengan total bahan', need: n(m.total), have: n(s), ok: s === m.total },
    { item: 'Barang yang belum ada harga', need: '0', have: String(m.empty), ok: !m.empty },
    { item: 'Barang yang jumlahnya Anda kurangi dari hitungan', need: '0', have: cut.length ? `${cut.length} (nomor ${cut.slice(0, 6).map((i) => i.no).join(', ')}${cut.length > 6 ? ', …' : ''})` : '0', ok: !cut.length },
    ...buyChecks(site),
  ];
}

// ------------------------------------------------------- Baca daftar harga

export interface PriceLine { text: string; name: string; unit: string; price: number }
export interface PriceMatch extends PriceLine { key: string | null; level: 'COCOK' | 'RAGU' | 'TIDAK'; why: string }
const UNIT = 'sak|zak|kg|btg|batang|lonjor|lbr|lembar|m3|m³|kubik|m2|m²|dus|dos|bh|buah|pcs|biji|pail|rol|roll|unit|set|ltr|liter|truk|rit|pick ?up|galon|meter|m';
const unitName = (u: string) => { const x = u.toLowerCase().replace(/\s/g, ''); return x === 'lonjor' ? 'btg' : x === 'roll' ? 'rol' : x === 'meter' ? 'm' : normUnit(x); };

/** "62rb", "1,2 jt", "Rp 62.000", "62.000,-" → rupiah. */
export function priceOf(num: string, suf = ''): number {
  const s = suf.toLowerCase();
  if (s) {
    const v = Number(num.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
    return Math.round(v * (/^(jt|juta)/.test(s) ? 1e6 : 1e3));
  }
  const v = Number(num.replace(/,00$/, '').replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(v) ? Math.round(v) : 0;
}
/** Satu baris chat atau tabel tanpa judul kolom. Harga = angka rupiah terakhir di baris itu. */
export function readLine(raw: string): PriceLine | null {
  // Penanda WhatsApp "[30/12/26 10.15] Nama:" dan "30/12/26 10.15 - Nama:" dibuang.
  const text = raw.replace(/^\s*\[[^\]]*\]\s*[^:]{1,40}:\s*/, '').replace(/^\s*\d{1,2}[/.]\d{1,2}[/.]\d{2,4},?\s+\d{1,2}[.:]\d{2}\s*-\s*[^:]{1,40}:\s*/, '').replace(/[*_~]/g, '').trim();
  const re = /(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+(?:,\d{2})?|\d+(?:[.,]\d+)?)\s*(ribu|rb|k|juta|jt)?(?![\w²³])/gi;
  let hit: { at: number; end: number; price: number } | null = null;
  for (const m of text.matchAll(re)) {
    if (/^0\d{7,}/.test(m[1])) continue; // nomor telepon
    const price = priceOf(m[1], m[2] || ''); if (price >= 500 && (m[2] || /[.,]\d{3}/.test(m[1]) || /rp/i.test(m[0]) || price >= 1000)) hit = { at: m.index!, end: m.index! + m[0].length, price }; }
  if (!hit) return null;
  const tail = text.slice(hit.end);
  const head = text.slice(0, hit.at).replace(/^\s*(?:[-•*]|\d{1,3}[.)])\s*/, '').replace(/[\s:=@|;,.-]+$/, '');
  const u = tail.match(new RegExp(`^[\\s,.-]*(?:/|per)\\s*(${UNIT})\\b`, 'i')) || head.match(new RegExp(`(?:/|per |\\t|\\b1 ?)(${UNIT})\\s*$`, 'i'));
  const name = head.replace(new RegExp(`(?:/|per |\\t|\\b1 ?)(${UNIT})\\s*$`, 'i'), '').replace(/\t+/g, ' ').trim();
  return name.length > 2 ? { text: text.replace(/\t+/g, ' · '), name, unit: u ? unitName(u[1]) : '', price: hit.price } : null;
}
export const readText = (s: string): PriceLine[] => s.split(/\r?\n/).flatMap((x) => readLine(x) ?? []);
/** Tabel Excel/CSV: kolom dikenali dari judulnya; tanpa judul dibaca seperti teks. */
export function readTable(rows: string[][]): PriceLine[] {
  const cell = (c: unknown) => String(c ?? '').trim();
  const h = rows.findIndex((r) => r.some((c) => /^(nama )?(barang|bahan|material|uraian|item|pekerjaan)/i.test(cell(c))) && r.some((c) => /harga/i.test(cell(c))));
  if (h < 0) return rows.flatMap((r) => readLine(r.map(cell).filter(Boolean).join('\t')) ?? []);
  const col = (re: RegExp) => rows[h].findIndex((c) => re.test(cell(c)));
  const [cn, cu] = [col(/^(nama )?(barang|bahan|material|uraian|item|pekerjaan)/i), col(/^sat/i)];
  const cp = col(/harga\s*(sat|per)/i) >= 0 ? col(/harga\s*(sat|per)/i) : col(/harga/i);
  return rows.slice(h + 1).flatMap((r) => {
    const v = cell(r[cp]);
    const m = v.match(/(\d[\d.,]*)\s*(ribu|rb|k|juta|jt)?/i);
    // Sel angka Excel ("62000" atau "62000.5") dibaca apa adanya.
    const price = /^\d+(\.\d+)?$/.test(v) && !/^\d{1,3}\.\d{3}$/.test(v) ? Math.round(Number(v)) : m ? priceOf(m[1], m[2] || '') : 0;
    const name = cell(r[cn]);
    return name && price > 0 && !/^(jumlah|total)/i.test(name) ? [{ text: name, name, unit: cu >= 0 ? unitName(cell(r[cu])) : '', price }] : [];
  });
}
/** Cocokkan ke barang di daftar. Yang ragu tidak diisi sampai pengguna memilih. */
export function matchPrices(lines: PriceLine[], list: MenuItem[]): PriceMatch[] {
  const cand = list.map((i) => ({ i, t: buyTokens(i.name) }));
  const out = lines.map((q): PriceMatch => {
    const exact = list.find((i) => normalizeWorkName(i.name) === normalizeWorkName(q.name));
    const t = buyTokens(q.name);
    const rank = exact ? [{ i: exact, s: 1 }] : cand.map((c) => ({ i: c.i, s: buyScore(c.t, t) })).filter((c) => c.s >= 0.4).sort((a, b) => b.s - a.s);
    const [a, b] = rank;
    if (!a) return { ...q, key: null, level: 'TIDAK', why: 'Tidak ada barang yang mirip' };
    const why = q.unit && normUnit(q.unit) !== normUnit(a.i.unit) ? `Satuan toko ${unitText(q.unit)}, di daftar ${unitText(a.i.unit)}`
      : a.s < 0.75 ? 'Namanya hanya mirip'
      : b && b.s > a.s - 0.1 ? `Mirip juga dengan ${b.i.name}`
      : a.i.price > 0 && (q.price > a.i.price * 3 || q.price < a.i.price / 3) ? 'Jauh berbeda dari harga sekarang'
      : '';
    return { ...q, key: a.i.key, level: why ? 'RAGU' : 'COCOK', why };
  });
  // Dua harga untuk barang yang sama: pengguna yang memilih.
  const n = new Map<string, number>();
  for (const o of out) if (o.level === 'COCOK') n.set(o.key!, (n.get(o.key!) || 0) + 1);
  return out.map((o) => (o.level === 'COCOK' && n.get(o.key!)! > 1 ? { ...o, level: 'RAGU', why: 'Ada lebih dari satu harga untuk barang ini' } : o));
}

// ------------------------------------------------------------------ Excel

const c = (v: string | number | null, s?: XCell['s']): XCell => ({ v, ...(s ? { s } : {}) });
const fx = (f: string, v: number | string, s?: XCell['s']): XCell => ({ v, f, ...(s ? { s } : {}) });
const head = (a: string[]): XRow => a.map((v) => c(v, 'headDark'));
const today = () => new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const size = (i: MenuItem) => i.pack?.note ?? '';

/** Daftar untuk diisi toko: tanpa harga lama, tanpa modal. Setelah diisi bisa dimasukkan lagi. */
export function shopXlsx(list: MenuItem[], project: string): Blob {
  return buildXlsx([{ name: 'Daftar Harga', colWidths: [6, 46, 18, 10, 12, 18, 34], rows: [
    [c('Permintaan Harga', 'title')], [c(`${project} · ${today()} · mohon isi kolom Harga satuan dan Merek.`)], [],
    head(['No', 'Barang', 'Kemasan', 'Satuan', 'Jumlah', 'Harga satuan', 'Merek / catatan']),
    ...list.map((i): XRow => [c(i.no, 'plainMoney'), c(i.name), c(size(i)), c(unitText(i.unit)), c(i.qty, 'num'), c(null, 'band'), c('')]),
  ] }]);
}
/** Daftar lengkap dengan harga; total, tahap, dan pemeriksaan memakai rumus. */
export function menuXlsx(m: BuyMenu, project: string, sheets: Map<number, string>): Blob {
  const rows: XRow[] = [[c('Menu Belanja', 'title')], [c(`${project} · ${today()} · hanya bahan. Belum termasuk upah, alat, dan ongkos kirim.`)], [], head(['No', 'Barang', 'Kemasan', 'Satuan', 'Jumlah', 'Harga satuan', 'Total', ...STAGES.map((s, k) => `${k + 1}. ${s}`), 'Lembar', 'Sumber harga'])];
  const lines: number[] = [];
  GROUPS.forEach((g, k) => {
    const list = m.goods.filter((i) => i.group === k);
    if (!list.length) return;
    rows.push([c(''), c(g, 'bold')]);
    for (const i of list) {
      const n = rows.length + 1;
      lines.push(n);
      const sum = i.total || 1;
      rows.push([c(i.no, 'plainMoney'), c(i.name), c(size(i)), c(unitText(i.unit)), c(i.qty, 'num'), i.price > 0 ? c(i.price, 'plainMoney') : c(null, 'band'), fx(`E${n}*F${n}`, i.total, 'plainMoney'),
        ...i.stage.map((v, s) => (v ? fx(`G${n}*${v / sum}`, v, 'plainMoney') : c(''))), c(sheets.get(i.no) || ''), c(i.sourceText)]);
    }
  });
  const [a, z] = [5, rows.length];
  rows.push([c(''), c('Jumlah', 'bold'), c(''), c(''), c(''), c(''), ...'GHIJKL'.split('').map((k, i) => fx(`SUM(${k}${a}:${k}${z})`, i ? m.stage[i - 1] : m.total, 'plainMoneyBold'))]);
  const t = rows.length;
  const jobs: XRow[] = [[c('Biaya menurut harga pekerjaan', 'title')], [c('Bahan dan upah dalam satu harga. Tidak dijumlahkan ke total bahan.')], [], head(['No', 'Pekerjaan', 'Satuan', 'Jumlah', 'Harga satuan', 'Total', 'Sumber harga']),
    ...m.jobs.map((i, k): XRow => [c(i.no, 'plainMoney'), c(i.name), c(unitText(i.unit)), c(i.qty, 'num'), i.price > 0 ? c(i.price, 'plainMoney') : c(null, 'band'), fx(`D${k + 5}*E${k + 5}`, i.total, 'plainMoney'), c(i.sourceText)])];
  const cek: XRow[] = [[c('Pemeriksaan', 'title')], [], head(['Yang diperiksa', 'Seharusnya', 'Yang ada', 'Hasil']),
    [c('Total lima tahap sama dengan total bahan'), fx(`'Menu Belanja'!G${t}`, m.total, 'plainMoney'), fx(`SUM('Menu Belanja'!H${t}:L${t})`, m.total, 'plainMoney'), fx('IF(ABS(B4-C4)<1,"COCOK","PERIKSA")', 'COCOK', 'centerBold')],
    [c('Barang yang belum ada harga'), c(0, 'plainMoney'), fx(`${lines.length}-COUNTIF('Menu Belanja'!F${a}:F${z},">0")`, m.empty, 'plainMoney'), fx('IF(C5=0,"COCOK","PERIKSA")', m.empty ? 'PERIKSA' : 'COCOK', 'centerBold')]];
  return buildXlsx([
    { name: 'Menu Belanja', colWidths: [6, 42, 18, 10, 12, 16, 18, 16, 16, 16, 16, 16, 24, 36], rows },
    ...(m.jobs.length ? [{ name: 'Harga Pekerjaan', colWidths: [6, 46, 10, 12, 16, 18, 30], rows: jobs }] : []),
    { name: 'CEK', colWidths: [44, 18, 18, 14], rows: cek },
  ]);
}
