/**
 * Besi tulangan & begel dari denah.
 * - Balok & sloof: panjang + hak di kedua ujung. Ruas segaris yang menyambung dihitung satu batang menerus.
 * - Kolom induk lantai terbawah (satu tulangan dengan kolom tanam): hak + anchorage + dalam galian + sloof + tinggi cor
 *   (dinding + balok + dak) + stek ke kolom di atasnya. Lantai atas: hak + tinggi cor + stek.
 * - Kolom praktis: hak + dinding + balok, ditambah stek yang ditanam ke sloof/balok.
 * - Begel = panjang kolom/balok ÷ jarak begel, dibulatkan ke atas.
 */
import type { RabRebar, RabRebarKind, RabRebarSpec, RabSiteModel } from '@/types/rab';
import { calcView } from './rabAreaRoom';
import { areaStructTotals } from './rabAreaStruct';
import { beamDimsAt, isRingFloor } from './rabElevation';
import { headRuns, OPEN_BEAM } from './rabOpenHead';
import { parapetFrames } from './rabParapetFrame';
import { floorKey, floorsOf, layoutSite, placeOpenings } from './rabPlan';
import { kudaFrame, rooftopRooms } from './rabRooftop';
import { stairSloofLen } from './rabStairs';
import { autoBeamSegs, beamFiltersFor, columnDims, columnSlabT, columnsOf, countedBeams, manualBeamH, manualBeamW, parapetSkip, sloofSegments, structureOf, type ColumnPoint } from './rabStructure';
import { lintelDims } from './rabTopian';
import { formedWallBeams, wallBeamDims } from './rabWallBeam';
import { hangW } from './rabWallMat';

export const REBAR_KINDS: RabRebarKind[] = ['K1', 'KP', 'SLOOF', 'INDUK', 'RING', 'ANAK', 'GANTUNG'];
export const REBAR_LABEL: Record<RabRebarKind, string> = {
  K1: 'Kolom Induk',
  KP: 'Kolom Praktis',
  SLOOF: 'Sloof',
  INDUK: 'Balok Induk',
  RING: 'Ring Balok',
  ANAK: 'Balok Anak',
  GANTUNG: 'Balok Gantung',
};
/** Panjang satu batang besi di toko (m) dan diameter yang umum dijual (mm). */
export const BAR_STOCK = 12;
export const BAR_DIAS = [6, 8, 10, 12, 13, 16, 19, 22];
/** Sambungan lewatan untuk tulangan yang lebih panjang dari satu batang: 40 × diameter. */
const LAP_D = 40;

export type RebarLengths = Required<Omit<RabRebar, 'spec'>>;
export const REBAR_LEN_DEFAULT: RebarLengths = { hook: 0.05, anchor: 0.3, stek: 0.3, stek_roof: 0.2, kp_stek: 1, begel_hook: 0.05, cover: 0.025 };
export const REBAR_SPEC_DEFAULT: Record<RabRebarKind, RabRebarSpec> = {
  K1: { n: 8, d: 12, begel_d: 8, begel_s: 0.15 },
  KP: { n: 4, d: 8, begel_d: 6, begel_s: 0.15 },
  SLOOF: { n: 4, d: 12, begel_d: 8, begel_s: 0.15 },
  INDUK: { n: 6, d: 12, begel_d: 8, begel_s: 0.15 },
  RING: { n: 4, d: 10, begel_d: 8, begel_s: 0.15 },
  ANAK: { n: 4, d: 10, begel_d: 8, begel_s: 0.15 },
  GANTUNG: { n: 4, d: 8, begel_d: 6, begel_s: 0.15 },
};

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;

export function rebarLengths(site: RabSiteModel): RebarLengths {
  const { spec: _spec, ...own } = site.structure?.rebar || {};
  return { ...REBAR_LEN_DEFAULT, ...own };
}
export const rebarSpec = (site: RabSiteModel, k: RabRebarKind): RabRebarSpec => ({ ...REBAR_SPEC_DEFAULT[k], ...site.structure?.rebar?.spec?.[k] });

/** Berat besi (kg per m) = d² ÷ 162. */
export const barKg = (d: number) => (d * d) / 162;
export const barName = (d: number, ulir?: boolean) => `${ulir ? 'D' : 'Ø'}${d}`;
/** "8 Ø12 · begel Ø8–15 cm" */
export const specText = (s: RabRebarSpec) => `${s.n} ${barName(s.d, s.ulir)} · begel Ø${s.begel_d}–${r2(s.begel_s * 100).toLocaleString('id-ID')} cm`;

/**
 * Letak tulangan di penampang (m dari pusat; u = lebar, v = tinggi): 4 sudut, sisanya dibagi rata di sisi tegak kiri & kanan.
 * Penampang yang lebih lebar daripada tingginya (kolom pipih): dibagi di dua sisi panjangnya.
 */
export function barLayout(n: number, w: number, h: number, cover: number, begelD: number, d: number): [number, number][] {
  if (w > h + 1e-6) return barLayout(n, h, w, cover, begelD, d).map(([x, y]) => [y, x]);
  const e = cover + begelD / 1000 + d / 2000;
  const x = Math.max(0.005, w / 2 - e);
  const y = Math.max(0.005, h / 2 - e);
  const out: [number, number][] = [[-x, -y], [x, -y], [x, y], [-x, y]];
  const rest = Math.max(0, n - 4);
  const left = Math.ceil(rest / 2);
  for (const [side, m] of [[-x, left], [x, rest - left]] as const) for (let i = 1; i <= m; i++) out.push([side, -y + (2 * y * i) / (m + 1)]);
  return out;
}

/** Panjang satu begel (m) = keliling dalam selimut beton + 2 hak. */
export const begelLen = (w: number, h: number, L: RebarLengths) => r3(2 * (Math.max(0.03, w - 2 * L.cover) + Math.max(0.03, h - 2 * L.cover)) + 2 * L.begel_hook);

export interface RebarPart {
  label: string;
  m: number;
}
export interface RebarPiece {
  kind: RabRebarKind;
  floor: number;
  /** Jumlah kolom/balok yang sama. */
  count: number;
  w: number;
  h: number;
  /** Panjang beton yang diberi begel (m). */
  len: number;
  /** Rincian panjang satu batang tulangan utama. */
  parts: RebarPart[];
  bar: number;
  begel: number;
  begel_len: number;
  /** Panjang satu batang stek (kolom praktis). */
  stek?: number;
  a?: [number, number];
  b?: [number, number];
}

const total = (p: RebarPart[]) => r3(p.reduce((s, x) => s + x.m, 0));

type Col = Pick<ColumnPoint, 'x' | 'y' | 'kind' | 'floor' | 'height' | 'tanam' | 'free' | 'w' | 'l'>;

/** Rincian panjang tulangan satu kolom. `above` = ada kolom induk yang menerus di lantai atasnya; `ground` = lantai terbawah. */
export function columnBarParts(site: RabSiteModel, c: Col, above: boolean, ground: boolean, slab: number): { parts: RebarPart[]; len: number } {
  const L = rebarLengths(site);
  const parts: RebarPart[] = [{ label: 'Hak', m: L.hook }];
  if (c.kind === 'KP') {
    const h = r3(c.free ? c.height : Math.max(0, c.height - slab));
    parts.push({ label: c.free ? 'Tinggi dinding' : 'Dinding + balok', m: h });
    return { parts, len: h };
  }
  let len = c.height;
  const lowest = c.tanam != null;
  // Hanya kolom lantai terbawah yang ber-anchorage; kolom lantai atas cukup hak, juga yang berdiri di atas balok.
  if (lowest || ground) parts.push({ label: 'Anchorage', m: L.anchor });
  if (lowest) {
    const st = structureOf(site);
    const base = Number(st.tanam_h) > 0 ? Number(st.tanam_h) : Math.max(0, st.foot_depth - st.foot_t);
    // Selisih kolom tanam terhadap galian = elevasi lantai dari tanah; sloof mengisi bagian itu.
    const up = Number(c.tanam) - base;
    const gali = r3(base + st.foot_t + Math.min(0, up));
    const sloof = r3(Math.max(st.sloof_h, up));
    parts.push({ label: 'Dalam galian', m: gali }, { label: up > st.sloof_h + 0.001 ? 'Sloof + elevasi lantai' : 'Tinggi sloof', m: sloof });
    len = c.height + gali + sloof;
  }
  const wall = r3(c.height - slab);
  parts.push({ label: c.free ? 'Tinggi kolom' : 'Dinding + balok', m: wall });
  if (slab > 0) parts.push({ label: 'Tebal dak', m: slab });
  parts.push(above ? { label: `Stek kolom Lt. ${c.floor + 1}`, m: L.stek } : { label: 'Stek atas', m: L.stek_roof });
  return { parts, len: r3(len) };
}

interface Seg {
  kind: RabRebarKind;
  floor: number;
  w: number;
  h: number;
  a: [number, number];
  b: [number, number];
}

/** Gabungkan ruas segaris yang menyambung dan berukuran sama menjadi satu balok menerus. */
function mergeSegs(list: Seg[]): Seg[] {
  const groups = new Map<string, { ux: number; uy: number; off: number; seg: Seg; iv: [number, number][] }[]>();
  for (const s of list) {
    const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    if (L < 0.02) continue;
    let ux = (s.b[0] - s.a[0]) / L;
    let uy = (s.b[1] - s.a[1]) / L;
    if (ux < -1e-6 || (Math.abs(ux) <= 1e-6 && uy < 0)) [ux, uy] = [-ux, -uy];
    const off = -s.a[0] * uy + s.a[1] * ux;
    const ts = [s.a[0] * ux + s.a[1] * uy, s.b[0] * ux + s.b[1] * uy].sort((p, q) => p - q) as [number, number];
    const k = `${s.kind}|${s.floor}|${r3(s.w)}|${r3(s.h)}`;
    const g = groups.get(k) || [];
    const hit = g.find((x) => Math.abs(x.off - off) < 0.02 && Math.abs(x.ux * uy - x.uy * ux) < 0.005);
    if (hit) hit.iv.push(ts);
    else g.push({ ux, uy, off, seg: s, iv: [ts] });
    groups.set(k, g);
  }
  const out: Seg[] = [];
  for (const g of groups.values())
    for (const x of g) {
      const at = (t: number): [number, number] => [r3(t * x.ux - x.off * x.uy), r3(t * x.uy + x.off * x.ux)];
      const iv = x.iv.sort((p, q) => p[0] - q[0]);
      let [a, b] = iv[0];
      for (const [c, d] of iv.slice(1)) {
        if (c <= b + 0.03) b = Math.max(b, d);
        else {
          out.push({ ...x.seg, a: at(a), b: at(b) });
          [a, b] = [c, d];
        }
      }
      out.push({ ...x.seg, a: at(a), b: at(b) });
    }
  return out;
}

const cache = new WeakMap<RabSiteModel, RebarPiece[]>();

/** Semua kolom & balok bertulang dari denah. */
export function rebarPieces(full: RabSiteModel): RebarPiece[] {
  const hit = cache.get(full);
  if (hit) return hit;
  const site = calcView(full);
  const st = structureOf(site);
  const L = rebarLengths(site);
  const pos = layoutSite(site);
  const floors = floorsOf(site);
  const out: RebarPiece[] = [];
  const add = (p: Omit<RebarPiece, 'bar' | 'begel' | 'begel_len' | 'count'> & { count?: number }) => {
    if (!(p.len > 0)) return;
    const s = rebarSpec(site, p.kind);
    out.push({ count: 1, ...p, len: r3(p.len), bar: total(p.parts), begel: Math.ceil(p.len / Math.max(0.02, s.begel_s) - 1e-6), begel_len: begelLen(p.w, p.h, L) });
  };

  // Stek kolom praktis pendek (parapet) cukup setinggi kolomnya ditambah bagian yang tertanam.
  const stekOf = (h: number) => r3(Math.min(L.kp_stek, h + L.anchor));
  // Kolom.
  const cols = new Map(floors.map((f) => [f, columnsOf(site, f, pos)]));
  const k1At = (f: number | undefined, c: ColumnPoint) => f != null && !!cols.get(f)?.some((q) => q.kind === 'K1' && Math.hypot(q.x - c.x, q.y - c.y) < 0.15);
  floors.forEach((f, i) => {
    for (const c of cols.get(f)!) {
      const d = columnDims(st, c);
      const slab = c.free ? 0 : columnSlabT(site, f, c.x, c.y, pos);
      const { parts, len } = columnBarParts(site, c, k1At(floors[i + 1], c), i === 0, slab);
      add({ kind: c.kind, floor: f, w: d.w, h: d.l, len, parts, a: [c.x, c.y], ...(c.kind === 'KP' ? { stek: stekOf(len) } : {}) });
    }
  });
  const AT = areaStructTotals(site);
  if (AT.kolomN > 0) {
    const h = r3(AT.kolomM / AT.kolomN);
    add({ kind: 'K1', floor: floors[0] ?? 1, count: AT.kolomN, w: st.col_size, h: Number(st.col_l) || st.col_size, len: h, parts: [{ label: 'Hak', m: L.hook }, { label: 'Anchorage', m: L.anchor }, { label: 'Tinggi kolom area', m: h }] });
  }

  // Sloof & balok struktur.
  const segs: Seg[] = [];
  for (const g of sloofSegments(site, pos)) segs.push({ kind: 'SLOOF', floor: floors[0], w: g.w ?? st.sloof_w, h: g.h ?? st.sloof_h, a: [g.x1, g.y1], b: [g.x2, g.y2] });
  const seen = new Set<string>();
  for (const f of floors)
    for (const k of beamFiltersFor(site, f)) {
      if (k !== 'BALOK' && k !== 'RING') continue;
      const src = k === 'BALOK' ? f - 1 : f;
      for (const g of autoBeamSegs(site, f, k, pos)) {
        if (seen.has(g.key)) continue;
        seen.add(g.key);
        const area = g.key.startsWith('A');
        const kind: RabRebarKind = !area && isRingFloor(site, src) ? 'RING' : 'INDUK';
        const d = area ? { w: st.beam_w, h: st.beam_h } : beamDimsAt(site, src);
        segs.push({ kind, floor: src, w: g.w ?? d.w, h: g.h ?? d.h, a: [g.x1, g.y1], b: [g.x2, g.y2] });
      }
    }
  // Balok lantai N berada di puncak lantai N − 1, sama dengan balok otomatis.
  for (const b of countedBeams(site)) segs.push({ kind: b.kind, floor: b.kind === 'RING' || floors.length < 2 ? b.floor : b.floor - 1, w: Number(b.w) > 0 ? Number(b.w) : manualBeamW(site, b.kind), h: Number(b.h) > 0 ? Number(b.h) : manualBeamH(site, b.kind), a: [b.x1, b.y1], b: [b.x2, b.y2] });
  // Ring dinding parapet & dinding kuda-kuda memakai isi besi Ring Balok; kolomnya kolom praktis.
  const smallCol = (floor: number, p: [number, number], h: number, w: number) => add({ kind: 'KP', floor, w, h: w, len: h, parts: [{ label: 'Hak', m: L.hook }, { label: 'Tinggi dinding', m: r3(h) }], stek: stekOf(h), a: p });
  for (const fr of parapetFrames(site, pos, parapetSkip(site, pos))) {
    for (const g of fr.ring) segs.push({ kind: 'RING', floor: fr.floor, w: fr.ringW, h: g.rh, a: g.A, b: g.B });
    for (const k of fr.kp) smallCol(fr.floor, k.p, k.h, fr.kpW);
  }
  for (const r of rooftopRooms(site)) {
    const fr = kudaFrame(site, r, pos);
    if (!fr) continue;
    for (const [a, b] of fr.ring) segs.push({ kind: 'RING', floor: floorKey(r), w: fr.ringW, h: fr.ringH, a, b });
    for (const p of fr.kp) smallCol(floorKey(r), p, fr.h, fr.kpW);
  }
  // Balok gantung & balok anak di dinding.
  const seat = st.hang_seat != null && Number(st.hang_seat) >= 0 ? Number(st.hang_seat) : 0.15;
  const free: Seg[] = [];
  const along = (o: { o: 'H' | 'V' | 'D'; c: number; ang?: number }, t: number): [number, number] => {
    if (o.o === 'H') return [t, o.c];
    if (o.o === 'V') return [o.c, t];
    const g = ((o.ang || 0) * Math.PI) / 180;
    return [t * Math.cos(g) - o.c * Math.sin(g), t * Math.sin(g) + o.c * Math.cos(g)];
  };
  const floorOfRoom = new Map(site.rooms.map((r) => [r.id, floorKey(r)]));
  for (const o of placeOpenings(site, pos)) {
    const d = lintelDims(site, o, pos);
    if (d) free.push({ kind: 'GANTUNG', floor: floorOfRoom.get(o.room_id) ?? 1, w: hangW(site), h: d.h, a: along(o, o.a - d.seat), b: along(o, o.b + d.seat) });
  }
  for (const h of headRuns(site)) free.push({ kind: 'GANTUNG', floor: h.floor, w: hangW(site), h: OPEN_BEAM, a: along(h, h.a - seat), b: along(h, h.b + seat) });
  for (const b of formedWallBeams(site)) {
    const d = wallBeamDims(site, b);
    free.push({ kind: b.kind, floor: b.floor, w: d.w, h: d.h, a: [b.x1, b.y1], b: [b.x2, b.y2] });
  }
  for (const s of [...mergeSegs(segs), ...free]) {
    const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    add({ ...s, len, parts: [{ label: 'Hak', m: L.hook }, { label: 'Panjang balok', m: r3(len) }, { label: 'Hak', m: L.hook }] });
  }
  for (const t of site.stairs || []) {
    if (!t.sloof || t.view_only || t.kind === 'TRAP' || (t.floor ?? 1) !== floors[0]) continue;
    const len = stairSloofLen(t);
    add({ kind: 'SLOOF', floor: floors[0], w: t.sloof_w ?? st.sloof_w, h: t.sloof_h ?? st.sloof_h, len, parts: [{ label: 'Hak', m: L.hook }, { label: 'Panjang sloof tangga', m: r3(len) }, { label: 'Hak', m: L.hook }] });
  }
  cache.set(full, out);
  return out;
}

/** Potongan yang lebih panjang dari satu batang disambung dengan lewatan 40 × diameter. */
function cutBar(m: number, d: number): number[] {
  if (m <= BAR_STOCK + 1e-6) return [m];
  const lap = (LAP_D * d) / 1000;
  const out: number[] = [];
  let rest = m;
  while (rest > BAR_STOCK + 1e-6) {
    out.push(BAR_STOCK);
    rest = rest - BAR_STOCK + lap;
  }
  out.push(rest);
  return out;
}

export interface RebarRow {
  kind: RabRebarKind;
  spec: RabRebarSpec;
  /** Jumlah kolom/balok & panjang betonnya (m). */
  n: number;
  len: number;
  main_m: number;
  stek_m: number;
  begel_n: number;
  begel_m: number;
  kg: number;
}
export interface RebarBuy {
  d: number;
  ulir: boolean;
  m: number;
  kg: number;
  /** Jumlah batang 12 m setelah potongan disusun. */
  batang: number;
}
export interface RebarSummary {
  rows: RebarRow[];
  buy: RebarBuy[];
  kg: number;
  begel_n: number;
}

const sumCache = new WeakMap<RabSiteModel, RebarSummary>();

export function rebarSummary(site: RabSiteModel): RebarSummary {
  const hit = sumCache.get(site);
  if (hit) return hit;
  const pieces = rebarPieces(site);
  const cuts = new Map<string, { d: number; ulir: boolean; list: Map<number, number> }>();
  const cut = (d: number, ulir: boolean, m: number, n: number) => {
    const k = `${d}|${ulir ? 1 : 0}`;
    const c = cuts.get(k) || { d, ulir, list: new Map<number, number>() };
    const v = Math.ceil(m * 100 - 1e-6) / 100;
    c.list.set(v, (c.list.get(v) || 0) + n);
    cuts.set(k, c);
  };
  const rows: RebarRow[] = [];
  for (const kind of REBAR_KINDS) {
    const ps = pieces.filter((p) => p.kind === kind);
    if (!ps.length) continue;
    const s = rebarSpec(site, kind);
    const row: RebarRow = { kind, spec: s, n: 0, len: 0, main_m: 0, stek_m: 0, begel_n: 0, begel_m: 0, kg: 0 };
    for (const p of ps) {
      const main = cutBar(p.bar, s.d);
      row.n += p.count;
      row.len += p.count * p.len;
      row.main_m += p.count * s.n * main.reduce((a, v) => a + v, 0);
      for (const v of main) cut(s.d, !!s.ulir, v, p.count * s.n);
      if (p.stek) {
        row.stek_m += p.count * s.n * p.stek;
        cut(s.d, !!s.ulir, p.stek, p.count * s.n);
      }
      row.begel_n += p.count * p.begel;
      row.begel_m += p.count * p.begel * p.begel_len;
      cut(s.begel_d, false, p.begel_len, p.count * p.begel);
    }
    row.kg = (row.main_m + row.stek_m) * barKg(s.d) + row.begel_m * barKg(s.begel_d);
    for (const k of ['len', 'main_m', 'stek_m', 'begel_m', 'kg'] as const) row[k] = r2(row[k]);
    rows.push(row);
  }
  const buy = [...cuts.values()]
    .map(({ d, ulir, list }): RebarBuy => {
      const m = [...list].reduce((a, [v, n]) => a + v * n, 0);
      return { d, ulir, m: r2(m), kg: r2(m * barKg(d)), batang: packBars(list) };
    })
    .sort((a, b) => a.d - b.d || Number(a.ulir) - Number(b.ulir));
  const res = { rows, buy, kg: r2(rows.reduce((a, r) => a + r.kg, 0)), begel_n: rows.reduce((a, r) => a + r.begel_n, 0) };
  sumCache.set(site, res);
  return res;
}

/** Susun potongan ke batang 12 m: potongan terpanjang dulu, ke sisa batang pertama yang muat. */
function packBars(list: Map<number, number>): number {
  const bins = new Map<number, number>();
  for (const [v, n] of [...list].sort((a, b) => b[0] - a[0])) {
    const cm = Math.min(BAR_STOCK * 100, Math.round(v * 100));
    let left = n;
    for (const free of [...bins.keys()].sort((a, b) => a - b)) {
      if (!left) break;
      const each = Math.floor(free / cm);
      if (!each) continue;
      const have = bins.get(free)!;
      const use = Math.min(have, Math.ceil(left / each));
      bins.set(free, have - use);
      if (!(have - use)) bins.delete(free);
      const put = Math.min(left, use * each);
      const fullBins = Math.floor(put / each);
      const rem = put - fullBins * each;
      const push = (f: number, k: number) => k > 0 && bins.set(f, (bins.get(f) || 0) + k);
      push(free - each * cm, fullBins);
      if (rem) push(free - rem * cm, 1);
      left -= put;
    }
    if (left > 0) {
      const each = Math.max(1, Math.floor((BAR_STOCK * 100) / cm));
      const fullBins = Math.floor(left / each);
      const rem = left - fullBins * each;
      const push = (f: number, k: number) => k > 0 && bins.set(f, (bins.get(f) || 0) + k);
      push(BAR_STOCK * 100 - each * cm, fullBins);
      if (rem) push(BAR_STOCK * 100 - rem * cm, 1);
    }
  }
  return [...bins.values()].reduce((a, b) => a + b, 0);
}

/** Panjang tulangan kolom yang sama per lantai, untuk tabel rincian. */
export function columnBarGroups(site: RabSiteModel): { kind: 'K1' | 'KP'; floor: number; n: number; parts: RebarPart[]; bar: number; begel: number }[] {
  const map = new Map<string, { kind: 'K1' | 'KP'; floor: number; n: number; parts: RebarPart[]; bar: number; begel: number }>();
  for (const p of rebarPieces(site)) {
    if (p.kind !== 'K1' && p.kind !== 'KP') continue;
    const k = `${p.kind}|${p.floor}|${p.parts.map((x) => `${x.label}${x.m}`).join()}`;
    const cur = map.get(k);
    if (cur) cur.n += p.count;
    else map.set(k, { kind: p.kind, floor: p.floor, n: p.count, parts: p.parts, bar: p.bar, begel: p.begel });
  }
  return [...map.values()].sort((a, b) => a.floor - b.floor || a.kind.localeCompare(b.kind) || b.n - a.n);
}

/** Tulangan satu kolom (panel Edit Kolom). */
export const columnRebar = (site: RabSiteModel, c: Pick<ColumnPoint, 'x' | 'y' | 'floor' | 'kind'>): RebarPiece | null =>
  rebarPieces(site).find((p) => p.kind === c.kind && p.floor === c.floor && !!p.a && !p.b && Math.hypot(p.a[0] - c.x, p.a[1] - c.y) < 0.02) || null;

/** Ubah isi besi satu jenis; nilai yang sama dengan bawaan tidak disimpan. */
export function setRebarSpec(site: RabSiteModel, k: RabRebarKind, p: Partial<RabRebarSpec>): RabRebar | undefined {
  const cur = site.structure?.rebar || {};
  const next: Partial<RabRebarSpec> = { ...cur.spec?.[k], ...p };
  for (const q of Object.keys(next) as (keyof RabRebarSpec)[]) if ((next[q] || false) === (REBAR_SPEC_DEFAULT[k][q] || false)) delete next[q];
  const spec = { ...cur.spec, [k]: next };
  if (!Object.keys(next).length) delete spec[k];
  return clean({ ...cur, spec });
}
export function setRebarLen(site: RabSiteModel, k: keyof RebarLengths, v: number): RabRebar | undefined {
  const next: RabRebar = { ...site.structure?.rebar, [k]: v };
  if (v === REBAR_LEN_DEFAULT[k]) delete next[k];
  return clean(next);
}
function clean(r: RabRebar): RabRebar | undefined {
  if (r.spec && !Object.keys(r.spec).length) delete r.spec;
  return Object.keys(r).length ? r : undefined;
}
