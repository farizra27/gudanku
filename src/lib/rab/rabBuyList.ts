/**
 * Daftar belanja bernomor dari denah: bahan Saran RAB per tahap, dengan nomor yang sama di denah letak, PDF, dan Excel.
 * Murni: tidak mengubah volume maupun harga RAB.
 */
import type { RabRapBreakdown, RabSiteModel } from '@/types/rab';
import { buildAutoRab, type DraftRow, type DraftSection } from './autoRab';
import { cableTotals } from './rabCable';
import { learnedPrice } from './rabCoefficients';
import { materialNeeds, type MaterialNeed } from './rabMaterialNeeds';
import { BAR_STOCK, rebarSummary } from './rabRebar';
import { calcView } from './rabAreaRoom';
import { barName } from './rabRebar';
import { floorsOf } from './rabPlan';
import { columnsOf, structureOf } from './rabStructure';
import { wallMatOfSite } from './rabWallMat';
import { buildXlsx, type XCell, type XRow } from './xlsxWriter';

export const STAGES = ['Pondasi & struktur', 'Dinding, sebelum plester', 'Atap & sebelum plafon', 'Finishing', 'Setelah pengecatan'] as const;
export interface BuyItem {
  no: number;
  name: string;
  unit: string;
  /** Jumlah tiap tahap. */
  stage: number[];
  qty: number;
  /** Baris pekerjaan yang memakainya. */
  from: string[];
  /** Sama, dipisah tiap tahap. */
  at: string[][];
}
export interface BuyList { items: BuyItem[]; bars: { name: string; m: number; n: number; no: number }[]; left: string[] }

const r2 = (v: number) => Math.round(v * 100) / 100;
/** Pekerjaan tanpa barang yang dibeli. */
const NO_BUY = /^(pembersihan|direksi|air & listrik kerja|galian|urugan tanah|pengurugan tanah|pembongkaran|bongkar|instalasi titik lampu|pengamplasan|grounding|tes |uji )/i;
const LATE = /^(kloset|wastafel|shower|kran|lampu |instalasi (saklar|stop kontak)|kunci|sink|water heater|pompa)/i;
const stageOf = (key: string, row: DraftRow): number => {
  if (LATE.test(row.name)) return 4;
  if (/kolam renang/i.test(row.name)) return /^(beton|pembesian|bekisting|waterstop|pasangan|urugan)/i.test(row.name) ? 0 : /^(pipa|waterproof|skimmer|inlet|main drain)/i.test(row.name) ? 1 : /^pompa/i.test(row.name) ? 4 : 3;
  if (key === 'PERSIAPAN' || key === 'PONDASI' || key === 'STRUKTUR') return 0;
  if (key === 'DINDING' || key === 'SANITASI' || key === 'LISTRIK') return /^pasang keramik/i.test(row.name) ? 3 : 1;
  if (key === 'ATAP' || key === 'PLAFON' || key === 'WATERPROOF') return 2;
  return 3;
};
const WHOLE = new Set(['bh', 'lbr', 'btg', 'biji', 'lembar', 'unit', 'set', 'titik', 'keping', 'dus']);
const plain = (s: string) => s.replace(/^(Pasang|Instalasi) (\S)/, (_, __, c: string) => c.toUpperCase());

const cache = new WeakMap<RabSiteModel, BuyList>();
export function buyList(site: RabSiteModel): BuyList {
  const hit = cache.get(site);
  if (hit) return hit;
  const all = buildAutoRab(site);
  // Beton telapak ditulis per titik di RAB; di sini dihitung kubiknya supaya semen & pasirnya ikut dibeli.
  const st = structureOf(site);
  const pads = all.flatMap((s) => s.rows).find((r) => /^Pondasi footplat/.test(r.name));
  const map = new Map<string, Omit<BuyItem, 'no' | 'qty'>>();
  const put = (n: MaterialNeed, s: number) => {
    const k = `${n.name}|${n.unit}`;
    const e = map.get(k) || { name: n.name, unit: n.unit, stage: STAGES.map(() => 0), from: [], at: STAGES.map(() => [] as string[]) };
    e.stage[s] += n.qty;
    for (const f of n.from) { if (!e.from.includes(f)) e.from.push(f); if (!e.at[s].includes(f)) e.at[s].push(f); }
    map.set(k, e);
  };
  const mat = wallMatOfSite(site);
  const left: string[] = [];
  const bars = rebarSummary(site);
  const barRows = all.flatMap((s) => s.rows).filter((r) => /^Pembesian/.test(r.name) && !/kolam/i.test(r.name) && r.unit === 'kg');
  const barKg = all.flatMap((s) => s.rows.filter((r) => /^Pembesian/.test(r.name) && r.unit === 'kg' && stageOf(s.key, r) === 0)).reduce((s, r) => s + r.volume, 0);
  const cables = cableTotals(site).rows;
  STAGES.forEach((_, s) => {
    const sections: DraftSection[] = all.map((x) => ({ ...x, rows: x.rows.filter((r) => r.type === 'ITEM' && r.volume > 0 && stageOf(x.key, r) === s) })).filter((x) => x.rows.length);
    if (s === 0 && pads) sections.push({ key: 'STRUKTUR', title: '', rows: [{ ...pads, ref: undefined, name: 'Beton telapak (cakar ayam)', unit: 'm3', volume: r2(pads.volume * st.foot_size ** 2 * st.foot_t) }] });
    if (!sections.length) return;
    const { list, skipped } = materialNeeds(sections, mat, site);
    for (const n of list) {
      if (/^Besi beton/.test(n.name) && s === 0) {
        // Besi dibeli per batang tiap diameter; besi di luar hitungan itu (misalnya kolam) tetap dalam kg.
        const rest = r2(n.qty - n.qty * Math.min(1, bars.kg / Math.max(1, barKg)));
        for (const b of bars.buy) put({ name: `Besi beton ${barName(b.d, b.ulir)} (batang ${BAR_STOCK} m)`, unit: 'btg', qty: b.batang, from: barRows.map((r) => r.name) }, s);
        if (rest > n.qty * 0.02) { const pool = n.from.filter((f) => /kolam/i.test(f)); put({ ...n, name: pool.length ? 'Besi beton kolam renang' : 'Besi beton lainnya', qty: rest, from: pool.length ? pool : n.from }, s); }
        continue;
      }
      put(n, s);
    }
    const rows = sections.flatMap((x) => x.rows);
    for (const name of skipped) {
      if (/^Pondasi footplat/.test(name)) continue;
      if (NO_BUY.test(name)) { left.push(name); continue; }
      const r = rows.find((q) => q.name === name);
      if (r) put({ name: plain(name), unit: r.unit, qty: r.volume, from: [name] }, s);
    }
    if (s === 1) for (const c of cables) put({ name: `Kabel ${c.label}`, unit: "m'", qty: c.len, from: ['Kabel listrik'] }, s);
  });
  const items = [...map.values()]
    .map((e) => ({ ...e, stage: e.stage.map((v) => (WHOLE.has(e.unit) ? Math.ceil(v - 1e-6) : r2(v))) }))
    .map((e) => ({ ...e, first: e.stage.findIndex((v) => v > 0), qty: r2(e.stage.reduce((a, b) => a + b, 0)) }))
    .filter((e) => e.qty > 0)
    .sort((a, b) => a.first - b.first)
    .map(({ first: _f, ...e }, i): BuyItem => ({ no: i + 1, ...e }));
  const out: BuyList = {
    items, left,
    bars: bars.buy.map((b) => ({ name: barName(b.d, b.ulir), m: b.m, n: b.batang, no: items.find((i) => i.name.startsWith(`Besi beton ${barName(b.d, b.ulir)} (`))?.no ?? 0 })),
  };
  cache.set(site, out);
  return out;
}
/** Nomor barang yang dipakai pekerjaan yang cocok. */
export const buyNos = (l: BuyList, re: RegExp): number[] => l.items.filter((i) => re.test(i.name) || i.from.some((f) => re.test(f))).map((i) => i.no);
/** [1,2,3,7] → "1-3, 7" */
export const noText = (a: number[]): string => {
  const out: string[] = [];
  for (let i = 0; i < a.length; i++) { let j = i; while (a[j + 1] === a[j] + 1) j++; out.push(j > i + 1 ? `${a[i]}-${a[j]}` : j > i ? `${a[i]}, ${a[j]}` : String(a[i])); i = j; }
  return out.join(', ');
};
export const unitText = (u: string) => ({ bh: 'buah', lbr: 'lembar', btg: 'batang', m3: 'm³', m2: 'm²', "m'": 'm', ltr: 'liter' })[u] ?? u;

// ---------------------------------------------------------------- Excel

/** Excel belanja: jumlah tiap tahap, total, dan pemeriksaan memakai rumus, jadi ikut berubah saat harga atau jumlahnya diganti. */
export function buyXlsx(site: RabSiteModel, project: string, breakdowns: RabRapBreakdown[] = []): Blob {
  const l = buyList(site);
  const c = (v: string | number, s?: XCell['s']): XCell => ({ v, ...(s ? { s } : {}) });
  const fx = (f: string, v: number | string, s?: XCell['s']): XCell => ({ v, f, ...(s ? { s } : {}) });
  const head = (a: string[]): XRow => a.map((v) => c(v, 'headDark'));
  const date = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const price = l.items.map((i) => learnedPrice(i.name, i.unit, breakdowns) || 0);
  const first = 5;
  const last = first + l.items.length - 1;
  const R = (k: string) => `${k}${first}:${k}${last}`;
  const total = l.items.reduce((s, i, k) => s + i.qty * price[k], 0);
  const main: XRow[] = [
    [c('Daftar Belanja', 'title')],
    [c(`${project} · ${date} · nomor barang sama dengan denah letak di Gambar Kerja. Isi kolom Harga satuan yang masih kosong.`)],
    [],
    head(['No', 'Barang', 'Satuan', ...STAGES.map((s, i) => `${i + 1}. ${s}`), 'Jumlah', 'Harga satuan', 'Total', 'Sumber harga', 'Dipakai untuk']),
    ...l.items.map((i, k): XRow => {
      const n = first + k;
      return [c(i.no, 'plainMoney'), c(i.name, 'bold'), c(unitText(i.unit)), ...i.stage.map((v) => c(v, 'num')), fx(`SUM(D${n}:H${n})`, i.qty, 'num'), price[k] ? c(Math.round(price[k]), 'plainMoney') : { v: null, s: 'band' }, fx(`I${n}*J${n}`, i.qty * price[k], 'plainMoney'), c(price[k] ? 'Rincian modal RAB Anda' : 'Belum ada, isi sendiri'), c(i.from.join('; '))];
    }),
    [c('', 'bold'), c('Jumlah', 'bold'), ...Array.from({ length: 8 }, () => c('')), fx(`SUM(${R('K')})`, total, 'plainMoneyBold')],
  ];
  const stage: XRow[] = [[c('Belanja per tahap', 'title')], [], head(['Tahap', 'Kapan dibeli', 'Jenis barang', 'Biaya']),
    ...STAGES.map((s, i): XRow => { const k = 'DEFGH'[i]; return [c(i + 1, 'plainMoney'), c(s, 'bold'), fx(`COUNTIF('Daftar Belanja'!${R(k)},">0")`, l.items.filter((q) => q.stage[i] > 0).length, 'plainMoney'), fx(`SUMPRODUCT('Daftar Belanja'!${R(k)},'Daftar Belanja'!${R('J')})`, l.items.reduce((a, q, j) => a + q.stage[i] * price[j], 0), 'plainMoney')]; }),
    [c(''), c('Jumlah', 'bold'), c(''), fx('SUM(D4:D8)', total, 'plainMoneyBold')]];
  const empty = price.filter((p) => !p).length;
  const ok = (b: boolean) => (b ? 'COCOK' : 'PERIKSA');
  const checks: XRow[] = [[c('Pemeriksaan', 'title')], [c('Semua baris harus COCOK sebelum daftar ini dipakai belanja.')], [], head(['Yang diperiksa', 'Seharusnya', 'Yang ada', 'Hasil']),
    [c('Total daftar sama dengan jumlah semua tahap'), fx(`'Daftar Belanja'!K${last + 1}`, total, 'plainMoney'), fx(`'Per Tahap'!D9`, total, 'plainMoney'), fx('IF(ABS(B5-C5)<1,"COCOK","PERIKSA")', 'COCOK', 'centerBold')],
    [c('Tidak ada harga yang kosong'), c(0, 'plainMoney'), fx(`COUNTBLANK('Daftar Belanja'!${R('J')})+COUNTIF('Daftar Belanja'!${R('J')},0)`, empty, 'plainMoney'), fx('IF(C6=0,"COCOK","PERIKSA")', ok(!empty), 'centerBold')],
    [c('Tidak ada jumlah yang nol'), c(0, 'plainMoney'), fx(`COUNTIF('Daftar Belanja'!${R('I')},"<=0")`, 0, 'plainMoney'), fx('IF(C7=0,"COCOK","PERIKSA")', 'COCOK', 'centerBold')],
    ...l.bars.filter((b) => b.no).map((b, i): XRow => { const n = 8 + i; const has = b.n * BAR_STOCK; return [c(`Panjang batang besi ${b.name} cukup (m)`), c(r2(b.m), 'num'), fx(`'Daftar Belanja'!I${first + b.no - 1}*${BAR_STOCK}`, has, 'num'), fx(`IF(C${n}>=B${n},"COCOK","PERIKSA")`, ok(has >= b.m - 1e-6), 'centerBold')]; })];
  return buildXlsx([
    { name: 'Daftar Belanja', colWidths: [6, 42, 10, 14, 14, 14, 14, 14, 12, 16, 18, 24, 70], rows: main },
    { name: 'Per Tahap', colWidths: [8, 30, 14, 20], rows: stage },
    { name: 'CEK', colWidths: [48, 18, 18, 14], rows: checks },
  ]);
}
/** Pemeriksaan yang sama untuk lembar PDF. */
export function buyChecks(site: RabSiteModel): { item: string; need: string; have: string; ok: boolean }[] {
  const l = buyList(site);
  const n = (v: number) => r2(v).toLocaleString('id-ID');
  const low = floorsOf(site)[0];
  const cols = low == null ? 0 : columnsOf(calcView(site), low).filter((q) => q.kind === 'K1').length;
  const pads = buildAutoRab(site).flatMap((s) => s.rows).find((r) => /^Pondasi footplat/.test(r.name))?.volume ?? 0;
  return [
    ...l.bars.map((b) => ({ item: `Panjang batang besi ${b.name}`, need: `${n(b.m)} m`, have: `${b.n} batang = ${n(b.n * BAR_STOCK)} m`, ok: b.n * BAR_STOCK >= b.m - 1e-6 })),
    ...(cols || pads ? [{ item: 'Pondasi telapak sama dengan kolom induk lantai terbawah', need: `${cols} titik`, have: `${n(pads)} titik`, ok: Math.abs(cols - pads) < 0.01 }] : []),
    { item: 'Jumlah barang yang nol', need: '0', have: String(l.items.filter((i) => !(i.qty > 0)).length), ok: l.items.every((i) => i.qty > 0) },
  ];
}
