/**
 * Besi tulangan & begel dari denah.
 * - Balok & sloof: panjang + hak di kedua ujung. Ruas segaris yang menyambung dihitung satu batang menerus.
 * - Kolom induk lantai terbawah (satu tulangan dengan kolom tanam): hak + anchorage + dalam galian + sloof + dinding + balok.
 * - Besi kolom lantai atas (`RabRebar.col_join`), permintaan 24 Des:
 *   BALOK = ditanam di balok induk lantai bawahnya (hak + balok + dak + dinding + balok); kolom di bawahnya berhenti di baloknya.
 *   DAK (bawaan) = berdiri di atas dak (hak + dinding + balok + dak + stek), disambung ke stek kolom di bawahnya.
 *   Kolom teratas menerus setinggi parapet bila ada; tanpa parapet ujungnya ditekuk ke balok (DAK).
 * - Kolom praktis: hak + sloof (lantai terbawah) + dinding + bagian yang masuk ke balok. Lantai atas ikut `col_join`.
 *   Stek terpisah (hak + balok + stek) hanya untuk yang besinya tidak ditanam: di atas dak, parapet, kuda-kuda.
 * - Begel = panjang kolom/ruas balok ÷ jarak begel, dibulatkan ke atas. Tulangan balok menerus, begelnya dihitung per ruas
 *   antar kolom, dan jarak begel tiap ruas bisa dilepas dari pengaturan universal (`RabRebar.own`).
 * - Cakar ayam, tangga, dak & topian: tulangan utama + tulangan bagi; tiap anak tangga ditambah tulangan siku (lihat rabRebarMat).
 */
import type { RabColJoin, RabHookStd, RabRebar, RabRebarKind, RabRebarMatKind, RabRebarSpec, RabSiteModel, RabStair } from '@/types/rab';
import { calcView, rawView } from './rabAreaRoom';
import { landFrame } from './rabPlotFrame';
import { areaColumnPoints, areaStructTotals } from './rabAreaStruct';
import { beamDimsAt, isRingFloor, floorBases, groundAt } from './rabElevation';
import { headRuns, OPEN_BEAM } from './rabOpenHead';
import { parapetColExtra, parapetFrames, parapetSpans } from './rabParapetFrame';
import { drawWallT, floorKey, floorsOf, layoutSite, placeOpenings, roomPolyOf } from './rabPlan';
import { kudaFrame, rooftopRooms } from './rabRooftop';
import { stairSloofRect } from './rabStairs';
import { floorToFloor } from './rabStairAuto';
import { barLen, cantileverBars, isMat, MAT_KINDS, meshLines, stairBars, type MatBar } from './rabRebarMat';
import { areaWallBeams, autoBeamSegs, beamFiltersFor, beamTopFloor, columnDims, columnSlabT, columnsOf, countedBeams, manualBeamH, manualBeamW, parapetSkip, sloofSegments, slabRoomsOn, structureOf, structureSummary, type ColumnPoint } from './rabStructure';
import { lispOn, lispQty } from './rabLisplang';
import { cantsOf, cantSupports, cantWorld, plateArea, plateFlat } from './rabCantilever';
import { lintelDims, topianGeom } from './rabTopian';
import { formedWallBeams, wallBeamDims } from './rabWallBeam';
import { hangW } from './rabWallMat';

export const REBAR_KINDS: RabRebarKind[] = ['K1', 'KP', 'SLOOF', 'INDUK', 'RING', 'ANAK', 'GANTUNG', ...MAT_KINDS];
export const REBAR_LABEL: Record<RabRebarKind, string> = {
  K1: 'Kolom Induk',
  KP: 'Kolom Praktis',
  SLOOF: 'Sloof',
  INDUK: 'Balok Induk',
  RING: 'Ring Balok',
  ANAK: 'Balok Anak',
  GANTUNG: 'Balok Gantung',
  CAKAR: 'Cakar Ayam',
  TANGGA: 'Tangga',
  DAK: 'Dak Lantai',
  TOPIAN: 'Topian',
  LISPLANG: 'Lisplang Beton',
};
/** Panjang satu batang besi di toko (m) dan diameter yang umum dijual (mm). */
export const BAR_STOCK = 12;
export const BAR_DIAS = [6, 8, 10, 12, 13, 16, 19, 22];
/** Sambungan lewatan untuk tulangan yang lebih panjang dari satu batang: 40 × diameter. */
const LAP_D = 40;

export type RebarLengths = Required<Omit<RabRebar, 'spec' | 'own' | 'own_d' | 'begel_uni' | 'col_join' | 'kp_stek' | 'hook_std' | 'begel_std'>>;
export const REBAR_LEN_DEFAULT: RebarLengths = { hook: 0.05, anchor: 0.3, stek: 0.5, stek_roof: 0.2, kp_beam: 0.3, kp_out: 0.5, begel_hook: 0.05, cover: 0.025 };
export const REBAR_SPEC_DEFAULT: Record<RabRebarKind, RabRebarSpec> = {
  K1: { n: 8, d: 12, begel_d: 8, begel_s: 0.15 },
  KP: { n: 4, d: 8, begel_d: 6, begel_s: 0.15 },
  SLOOF: { n: 4, d: 12, begel_d: 8, begel_s: 0.15 },
  INDUK: { n: 6, d: 12, begel_d: 8, begel_s: 0.15 },
  RING: { n: 4, d: 10, begel_d: 8, begel_s: 0.15 },
  ANAK: { n: 4, d: 10, begel_d: 8, begel_s: 0.15 },
  GANTUNG: { n: 4, d: 8, begel_d: 6, begel_s: 0.15 },
  CAKAR: { n: 2, d: 12, begel_d: 12, begel_s: 0.15 },
  TANGGA: { n: 1, d: 10, begel_d: 8, begel_s: 0.15, siku: 4 },
  DAK: { n: 2, d: 10, begel_d: 10, begel_s: 0.15 },
  TOPIAN: { n: 1, d: 8, begel_d: 8, begel_s: 0.15 },
  LISPLANG: { n: 1, d: 8, begel_d: 8, begel_s: 0.15 },
};

/** Jumlah batang paling sedikit tiap jenis (pelat: lapis). Isian di bawahnya ditolak. */
export const REBAR_MIN_N: Record<RabRebarKind, number> = { K1: 8, KP: 4, SLOOF: 4, INDUK: 6, RING: 4, ANAK: 4, GANTUNG: 4, CAKAR: 2, TANGGA: 1, DAK: 1, TOPIAN: 1, LISPLANG: 1 };

/** Jumlah tulangan siku tiap anak tangga: paling sedikit & paling banyak. */
export const SIKU_N: [number, number] = [4, 8];

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;

export function rebarLengths(site: RabSiteModel): RebarLengths {
  const { spec: _spec, own: _own, own_d: _ownD, begel_uni: _uni, col_join: _join, kp_stek: _old, hook_std: _hook, begel_std: _begel, ...own } = site.structure?.rebar || {};
  return { ...REBAR_LEN_DEFAULT, ...own };
}
/** Pilihan panjang hak SNI 2847:2019 (Tabel 25.3.1 & 25.3.2): `m` dari diameter besi (mm). */
export const HOOK_STD: Record<RabHookStd, { label: string; m: (d: number) => number }> = {
  SNI90: { label: 'SNI kait 90°: 12 × diameter', m: (d) => (12 * d) / 1000 },
  SNI180: { label: 'SNI kait 180°: 4 × diameter, min. 6,5 cm', m: (d) => Math.max((4 * d) / 1000, 0.065) },
  SNI135: { label: 'SNI kait 135°: 6 × diameter, min. 7,5 cm', m: (d) => Math.max((6 * d) / 1000, 0.075) },
};
/** Hak ujung satu batang berdiameter `d` mm (m). */
export const hookLen = (site: RabSiteModel, d: number): number => {
  const std = site.structure?.rebar?.hook_std;
  return std && HOOK_STD[std] ? r3(HOOK_STD[std].m(d)) : rebarLengths(site).hook;
};
/** Hak begel berdiameter `d` mm (m). */
export const begelHookLen = (site: RabSiteModel, d: number): number => {
  const std = site.structure?.rebar?.begel_std;
  return std && HOOK_STD[std] ? r3(HOOK_STD[std].m(d)) : rebarLengths(site).begel_hook;
};
/** Panjang-panjang untuk satu jenis elemen: haknya sudah mengikuti diameter besi & begel jenis itu. */
export function kindLengths(site: RabSiteModel, k: RabRebarKind): RebarLengths {
  const s = rebarSpec(site, k);
  return { ...rebarLengths(site), hook: hookLen(site, s.d), begel_hook: begelHookLen(site, s.begel_d) };
}
/** `std` kosong = memakai angka cm (bawaan 5 cm atau isian sendiri). */
export function setHookStd(site: RabSiteModel, k: 'hook' | 'begel_hook', std: RabHookStd | undefined): RabRebar | undefined {
  const next: RabRebar = { ...site.structure?.rebar };
  const at = k === 'hook' ? 'hook_std' : 'begel_std';
  if (std) next[at] = std;
  else delete next[at];
  return clean(next);
}
/** Cara pasang besi kolom lantai atas. */
export const colJoinOf = (site: RabSiteModel): RabColJoin => site.structure?.rebar?.col_join ?? 'DAK';
export function setColJoin(site: RabSiteModel, v: RabColJoin): RabRebar | undefined {
  const next: RabRebar = { ...site.structure?.rebar, col_join: v };
  if (v === 'DAK') delete next.col_join;
  return clean(next);
}
/** Ukuran Begel Universal (mm); undefined = tiap jenis memakai diameternya sendiri. */
export const begelUni = (site: RabSiteModel): number | undefined => site.structure?.rebar?.begel_uni || undefined;
export function rebarSpec(site: RabSiteModel, k: RabRebarKind): RabRebarSpec {
  const s = { ...REBAR_SPEC_DEFAULT[k], ...site.structure?.rebar?.spec?.[k] };
  if (s.siku != null) s.siku = Math.max(SIKU_N[0], Math.min(SIKU_N[1], Math.round(s.siku)));
  const uni = begelUni(site);
  if (uni && !isMat(k) && !s.begel_free) s.begel_d = uni;
  if (s.at) s.n = 4 + s.at.length;
  if (s.n < REBAR_MIN_N[k]) return { ...s, n: REBAR_MIN_N[k], at: undefined };
  return s;
}
/** Selimut beton sampai sisi luar begel (m). Kolom praktis & balok gantung 10 × 10 memakai 1 cm, jadi begelnya 8 × 8. */
export const COVER_SMALL = 0.01;
/** Selimut [sisi pendek, sisi panjang] kolom atau [samping, atas & bawah] balok. */
export type Cover = [number, number];
export function coverOf(site: RabSiteModel, k: RabRebarKind): Cover {
  const own = site.structure?.rebar?.spec?.[k];
  const L = rebarLengths(site);
  const c = own?.cover ?? (k === 'KP' || k === 'GANTUNG' ? Math.min(COVER_SMALL, L.cover) : L.cover);
  return [c, own?.cover_l ?? c];
}
/** Selimut searah [lebar, tinggi] penampang ini: kolom yang rebah ditukar supaya sisi panjangnya tetap sama. */
export const coverAt = (site: RabSiteModel, k: RabRebarKind, w: number, h: number): Cover => {
  const [a, b] = coverOf(site, k);
  return isColKind(k) && w > h + 1e-6 ? [b, a] : [a, b];
};
/** Kolom: sisa batang di sisi panjangnya. Balok: di sisi atas & bawah. */
export const isColKind = (k: RabRebarKind) => k === 'K1' || k === 'KP';

/** Jenis yang memakai begel (bukan pelat anyaman). */
export const isBegelKind = (k: RabRebarKind) => !isMat(k);

/** Berat besi (kg per m) = d² ÷ 162. */
export const barKg = (d: number) => (d * d) / 162;
export const barName = (d: number, ulir?: boolean) => `${ulir ? 'D' : 'Ø'}${d}`;
/** "8 Ø12 · begel Ø8–15 cm" */
export const specText = (s: RabRebarSpec) => `${s.n} ${barName(s.d, s.ulir)} · begel Ø${s.begel_d}–${r2(s.begel_s * 100).toLocaleString('id-ID')} cm`;
/** Pelat: "2 lapis Ø10–15 cm · bagi Ø10–15 cm" */
export const kindText = (k: RabRebarKind, s: RabRebarSpec) => {
  if (!isMat(k)) return specText(s);
  const cm = r2(s.begel_s * 100).toLocaleString('id-ID');
  return `${k === 'CAKAR' ? 'mangkok + penutup ' : s.n > 1 ? `${s.n} lapis ` : ''}${barName(s.d, s.ulir)}–${cm} cm · bagi Ø${s.begel_d}–${cm} cm${s.siku ? ` · ${s.siku} siku/anak tangga` : ''}`;
};

/** Batang selain 4 sudut, pecahan [lebar, tinggi] -1..1. Balok: dibagi rata di atas & bawah; kolom: di kedua sisi panjangnya. */
export function autoBars(k: RabRebarKind, n: number): [number, number][] {
  const rest = Math.max(0, n - 4);
  const first = Math.ceil(rest / 2);
  const row = (side: number, m: number) => Array.from({ length: m }, (_, i): [number, number] => {
    const t = r3(-1 + (2 * (i + 1)) / (m + 1));
    return isColKind(k) ? [side, t] : [t, side];
  });
  return [...row(-1, first), ...row(1, rest - first)];
}
export const barsAt = (k: RabRebarKind, s: RabRebarSpec): [number, number][] => s.at ?? autoBars(k, s.n);

/** Letak pusat tulangan di penampang (m dari pusat; u = lebar, v = tinggi, atas = +), menempel di sisi dalam begel. Kolom pipih: v = sisi panjangnya. */
export function barLayout(k: RabRebarKind, s: RabRebarSpec, w: number, h: number, cover: Cover): [number, number][] {
  if (isColKind(k) && w > h + 1e-6) return barLayout(k, s, h, w, [cover[1], cover[0]]).map(([x, y]) => [y, x]);
  const e = s.begel_d / 1000 + s.d / 2000;
  const x = Math.max(0.005, w / 2 - cover[0] - e);
  const y = Math.max(0.005, h / 2 - cover[1] - e);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1], ...barsAt(k, s)].map(([u, v]) => [u * x, v * y]);
}

/** Ukuran luar begel (m): penampang beton dikurangi selimut di kedua sisi. */
export const begelSize = (w: number, h: number, cover: Cover): [number, number] => [r3(Math.max(0.03, w - 2 * cover[0])), r3(Math.max(0.03, h - 2 * cover[1]))];
/** Panjang satu begel (m) = keliling dalam selimut beton + 2 hak. */
export const begelLen = (w: number, h: number, L: RebarLengths, cover: Cover) => {
  const [a, b] = begelSize(w, h, cover);
  return r3(2 * (a + b) + 2 * L.begel_hook);
};

export interface RebarPart {
  label: string;
  m: number;
}
/** Kolom, atau ruas balok antar kolom, dengan begelnya sendiri. */
export interface RebarSpan {
  key: string;
  a: [number, number];
  b?: [number, number];
  /** Jarak dari ujung awal balok & panjang ruas ini (m). */
  from: number;
  len: number;
  /** Jarak begel (m); `own` = dilepas dari pengaturan universal. */
  s: number;
  own: boolean;
  /** Diameter begel (mm); `own_d` = diputus dari jenisnya / Begel Universal. */
  d: number;
  own_d: boolean;
  begel: number;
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
  spans: RebarSpan[];
  /** Balok di bawah dak lantai atas (bukan balok di dalam/di puncak dinding rendah). */
  slab?: boolean;
  /** Panjang satu batang stek (kolom praktis): hak + `bury` (tertanam di balok/sloof) + yang menonjol. */
  stek?: number;
  bury?: number;
  /** Kolom: besi & begel mulai sejauh ini di bawah lantai, dan besi (tanpa stek) berakhir setinggi `top` di atasnya (m). */
  sink?: number;
  begel_from?: number;
  top?: number;
  a?: [number, number];
  b?: [number, number];
  /** Balok: tulangan utama melewati ujung a & b sejauh ini, sampai sisi luar balok penumpunya dikurangi selimut (m). */
  ends?: [number, number];
}

const total = (p: RebarPart[]) => r3(p.reduce((s, x) => s + x.m, 0));

type Col = Pick<ColumnPoint, 'x' | 'y' | 'kind' | 'floor' | 'height' | 'tanam' | 'free' | 'w' | 'l'>;

/** Beton tempat besi kolom ditanam di bawah lantainya (m). */
interface Host {
  beam: number;
  slab: number;
}
interface ColCtx {
  /** Kolom induk menerus di lantai atasnya. */
  above: boolean;
  ground: boolean;
  /** Tebal dak & balok di atas kolom, dan tinggi parapet di atas dak yang ikut dicor bersama kolomnya. */
  slab: number;
  beam: number;
  ring: boolean;
  par: number;
  host: Host;
}
type ColBar = Pick<RebarPiece, 'parts' | 'len' | 'stek' | 'bury' | 'sink' | 'begel_from' | 'top'>;

/** Rincian panjang tulangan satu kolom. */
export function columnBarParts(site: RabSiteModel, c: Col, x: ColCtx): ColBar {
  const L = kindLengths(site, c.kind);
  const inBeam = colJoinOf(site) === 'BALOK';
  const parts: RebarPart[] = [{ label: 'Hak', m: L.hook }];
  const put = (label: string, m: number) => {
    if (m > 0.0005) parts.push({ label, m: r3(m) });
  };
  const beamName = x.ring ? 'Ring balok' : 'Balok induk';
  // Kolom bebas/terpotong (di bawah tangga, dinding rendah) tidak sampai ke balok.
  const beam = c.free ? 0 : Math.min(x.beam, Math.max(0, c.height - x.slab - x.par));
  const wall = c.free ? c.height : r3(c.height - x.slab - x.par - beam);
  const embed = !x.ground && inBeam;
  const sunk = () => {
    put('Balok induk di bawah dak', x.host.beam);
    put('Dak lantai', x.host.slab);
    return r3(x.host.beam + x.host.slab);
  };
  if (c.kind === 'KP') {
    let sink = 0;
    if (embed) sink = sunk();
    else if (x.ground) put('Sloof', (sink = x.host.beam));
    put(c.free ? 'Tinggi dinding' : 'Dinding', wall);
    const into = x.par > 0 ? beam : Math.min(beam, L.kp_beam);
    put(beamName, into);
    if (x.par > 0) {
      put('Tebal dak', x.slab);
      put('Dinding parapet', x.par);
    }
    const top = r3(wall + into + (x.par > 0 ? x.slab + x.par : 0));
    return { parts, len: r3(wall + beam + (x.par > 0 ? x.slab + x.par : 0)), sink, begel_from: 0, top, ...(sink > 0 ? {} : stekOf(L, x.host.beam, wall)) };
  }
  // Hanya kolom lantai terbawah yang ber-anchorage.
  if (c.tanam != null || x.ground) parts.push({ label: 'Anchorage', m: L.anchor });
  let sink = 0;
  let from = 0;
  if (c.tanam != null) {
    const st = structureOf(site);
    const base = Number(st.tanam_h) > 0 ? Number(st.tanam_h) : Math.max(0, st.foot_depth - st.foot_t);
    // Selisih kolom tanam terhadap galian = elevasi lantai dari tanah; sloof mengisi bagian itu.
    const up = Number(c.tanam) - base;
    const gali = r3(base + st.foot_t + Math.min(0, up));
    const sloof = r3(Math.max(st.sloof_h, up));
    parts.push({ label: 'Dalam galian', m: gali }, { label: up > st.sloof_h + 0.001 ? 'Sloof + elevasi lantai' : 'Tinggi sloof', m: sloof });
    sink = from = r3(gali + sloof);
  } else if (embed) {
    sink = sunk();
    // Begel di dalam balok sudah milik kolom di bawahnya.
    from = x.host.slab;
  }
  put(c.free ? 'Tinggi kolom' : 'Dinding', wall);
  put(beamName, beam);
  let top = wall + beam;
  if (x.par > 0 || !inBeam) {
    put('Tebal dak', x.slab);
    top += x.slab;
  }
  if (x.par > 0) {
    put('Stek dinding parapet', x.par);
    top += x.par;
  } else if (!inBeam || c.free) parts.push(x.above ? { label: `Stek kolom Lt. ${c.floor + 1}`, m: L.stek } : { label: 'Tekukan atas', m: L.stek_roof });
  return { parts, len: r3(top + from), sink, begel_from: from, top: r3(top) };
}
/** Stek kolom praktis: hak + tertanam di balok/sloof + menonjol, tidak melebihi tinggi kolomnya. */
const stekOf = (L: RebarLengths, bury: number, h: number) => ({ stek: r3(L.hook + bury + Math.min(L.kp_out, h)), bury: r3(bury) });

interface Seg {
  slab?: boolean;
  /** Batas ruas di dalam balok menerus (m dari ujung a). */
  cuts?: number[];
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
      // Potongan sisa yang sangat pendek ikut ruas sebelahnya.
      const put = (a: number, b: number) => {
        const cuts: number[] = [];
        for (const t of iv.flat().sort((p, q) => p - q)) if (t - (cuts.length ? a + cuts[cuts.length - 1] : a) > SPAN_MIN && b - t > SPAN_MIN) cuts.push(r3(t - a));
        out.push({ ...x.seg, a: at(a), b: at(b), cuts });
      };
      let [a, b] = iv[0];
      for (const [c, d] of iv.slice(1)) {
        if (c <= b + 0.03) b = Math.max(b, d);
        else {
          put(a, b);
          [a, b] = [c, d];
        }
      }
      put(a, b);
    }
  return out;
}

interface Seat {
  /** Dari muka dalam balok penumpu ke ujung balok ini, dan dari ujung itu ke besi terluar (sisi luar − selimut). */
  near: number;
  out: number;
}
/** Balok melintang yang menumpu satu ujung `s`. Ujungnya boleh di as atau di muka balok penumpu; null = tanpa penumpu. */
function seatIn(s: Seg, end: 'a' | 'b', all: Seg[], cover: (k: RabRebarKind) => number): Seat | null {
  const [p, q] = end === 'a' ? [s.a, s.b] : [s.b, s.a];
  const len = Math.hypot(p[0] - q[0], p[1] - q[1]);
  if (len < 0.02) return null;
  const [ux, uy] = [(p[0] - q[0]) / len, (p[1] - q[1]) / len];
  let best: { d: number; seat: Seat } | null = null;
  for (const h of all) {
    if (h === s || h.floor !== s.floor || (h.kind === 'SLOOF') !== (s.kind === 'SLOOF')) continue;
    const hl = Math.hypot(h.b[0] - h.a[0], h.b[1] - h.a[1]);
    if (hl < 0.02) continue;
    const [vx, vy] = [(h.b[0] - h.a[0]) / hl, (h.b[1] - h.a[1]) / hl];
    // Sudut pertemuan minimal 30°.
    const sin = Math.abs(ux * vy - uy * vx);
    if (sin < 0.5) continue;
    const [dx, dy] = [p[0] - h.a[0], p[1] - h.a[1]];
    const t = dx * vx + dy * vy;
    if (t < -s.w / 2 - 0.03 || t > hl + s.w / 2 + 0.03) continue;
    // Jarak ujung dari as penumpu, positif = sudah melewati asnya.
    const n = (ux * -vy + uy * vx > 0 ? 1 : -1) * (dx * -vy + dy * vx);
    if (Math.abs(n) > h.w / 2 + 0.03) continue;
    const seat = { near: Math.max(0, r3((n + h.w / 2) / sin)), out: Math.max(0, r3((h.w / 2 - n) / sin - cover(h.kind))) };
    if (seat.near < len / 2 && (!best || Math.abs(n) < best.d - 1e-6)) best = { d: Math.abs(n), seat };
  }
  return best && best.seat;
}

/** Ruas begel terpendek (m). */
const SPAN_MIN = 0.3;
const cmKey = (p: [number, number]) => p.map((v) => Math.round(v * 100)).join(',');
/** Kunci kolom / ruas balok untuk jarak begel sendiri. Kolom: tanpa jenis, supaya tetap berlaku bila K1 ↔ KP. */
const spanKey = (kind: RabRebarKind, floor: number, a: [number, number], b?: [number, number]) => (b ? `${kind}|${floor}|${[cmKey(a), cmKey(b)].sort().join('_')}` : `KOLOM|${floor}|${cmKey(a)}`);

const cache = new WeakMap<RabSiteModel, RebarPiece[]>();

/** Semua kolom & balok bertulang dari denah. */
export function rebarPieces(full: RabSiteModel): RebarPiece[] {
  full = rawView(full);
  const hit = cache.get(full);
  if (hit) return hit;
  const site = calcView(full);
  const st = structureOf(site);
  const L = rebarLengths(site);
  const lens = new Map<RabRebarKind, RebarLengths>();
  const LK = (k: RabRebarKind) => lens.get(k) ?? lens.set(k, kindLengths(site, k)).get(k)!;
  const pos = layoutSite(site);
  const floors = floorsOf(site);
  const out: RebarPiece[] = [];
  const own = site.structure?.rebar?.own || {};
  const ownD = site.structure?.rebar?.own_d || {};
  const add = ({ cuts, ...p }: Omit<RebarPiece, 'bar' | 'begel' | 'begel_len' | 'count' | 'spans'> & { count?: number; cuts?: number[] }) => {
    if (!(p.len > 0)) return;
    const s = rebarSpec(site, p.kind);
    const { a, b } = p;
    const at = (t: number): [number, number] => (a && b ? [a[0] + ((b[0] - a[0]) * t) / p.len, a[1] + ((b[1] - a[1]) * t) / p.len] : a!);
    const ts = b ? [0, ...(cuts || []), p.len] : [0, p.len];
    const spans = !a ? [] : ts.slice(1).map((t, i): RebarSpan => {
      const len = r3(t - ts[i]);
      const [q, r] = [at(ts[i]), b && at(t)];
      const key = spanKey(p.kind, p.floor, q, r);
      const gap = own[key] ?? s.begel_s;
      return { key, a: q, ...(r ? { b: r } : {}), from: ts[i], len, s: gap, own: own[key] != null, d: ownD[key] ?? s.begel_d, own_d: ownD[key] != null, begel: Math.ceil(len / Math.max(0.02, gap) - 1e-6) };
    });
    out.push({ count: 1, ...p, len: r3(p.len), bar: total(p.parts), spans, begel: spans.reduce((n, x) => n + x.begel, 0), begel_len: begelLen(p.w, p.h, LK(p.kind), coverAt(site, p.kind, p.w, p.h)) });
  };

  /** Beton di bawah lantai `f`: sloof di lantai terbawah, selain itu balok & dak lantai di bawahnya. */
  const hostAt = (f: number, x: number, y: number): Host => {
    const below = floors[floors.indexOf(f) - 1];
    return below == null ? { beam: st.sloof_h, slab: 0 } : { beam: beamDimsAt(site, below).h, slab: columnSlabT(site, below, x, y, pos) };
  };
  // Kolom.
  const roofPar = site.rooftop?.floor != null ? parapetSpans(site, site.rooftop.floor, pos) : [];
  const cols = new Map(floors.map((f) => [f, columnsOf(site, f, pos)]));
  const k1At = (f: number | undefined, c: ColumnPoint) => f != null && !!cols.get(f)?.some((q) => q.kind === 'K1' && Math.hypot(q.x - c.x, q.y - c.y) < 0.15);
  floors.forEach((f, i) => {
    for (const c of cols.get(f)!) {
      const d = columnDims(st, c);
      const slab = c.free ? 0 : columnSlabT(site, f, c.x, c.y, pos);
      const bar = columnBarParts(site, c, {
        above: !c.free && k1At(floors[i + 1], c),
        ground: i === 0,
        slab,
        beam: beamDimsAt(site, f).h,
        ring: isRingFloor(site, f),
        par: c.free ? 0 : parapetColExtra(site, f, c.x, c.y, roofPar),
        host: hostAt(f, c.x, c.y),
      });
      add({ kind: c.kind, floor: f, w: d.w, h: d.l, a: [c.x, c.y], ...bar });
    }
  });
  for (const c of areaColumnPoints(site)) {
    const ground = c.floor === floors[0];
    add({ kind: 'K1', floor: c.floor, w: st.col_size, h: Number(st.col_l) || st.col_size, len: c.h, parts: [{ label: 'Hak', m: LK('K1').hook }, ...(ground ? [{ label: 'Anchorage', m: L.anchor }] : []), { label: 'Tinggi kolom area', m: c.h }], a: c.p });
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
        segs.push({ kind, slab: true, floor: src, w: g.w ?? d.w, h: g.h ?? d.h, a: [g.x1, g.y1], b: [g.x2, g.y2] });
      }
    }
  for (const f of floors) for (const b of areaWallBeams(full, f)) segs.push({ kind: b.kind, slab: b.kind !== 'RING', floor: f, w: b.w, h: b.h, a: b.a, b: b.b });
  // Balok lantai N berada di puncak lantai N − 1, sama dengan balok otomatis.
  for (const b of countedBeams(site)) segs.push({ kind: b.kind, slab: true, floor: beamTopFloor(b, floors.length < 2), w: Number(b.w) > 0 ? Number(b.w) : manualBeamW(site, b.kind), h: Number(b.h) > 0 ? Number(b.h) : manualBeamH(site, b.kind), a: [b.x1, b.y1], b: [b.x2, b.y2] });
  // Ring dinding parapet & dinding kuda-kuda memakai isi besi Ring Balok; kolomnya kolom praktis.
  const smallCol = (floor: number, p: [number, number], h: number, w: number, bury = hostAt(floor, p[0], p[1]).beam) => add({ kind: 'KP', floor, w, h: w, len: h, parts: [{ label: 'Hak', m: LK('KP').hook }, { label: 'Tinggi dinding', m: r3(h) }], ...stekOf(LK('KP'), bury, h), a: p });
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
  const floorOfRoom = new Map(full.rooms.map((r) => [r.id, floorKey(r)]));
  // Bukaan di dinding Area ikut: denah penuh, bukan pandangan hitungan ruangan.
  const allPos = layoutSite(full);
  for (const o of placeOpenings(full, allPos)) {
    const d = lintelDims(full, o, allPos);
    if (d) free.push({ kind: 'GANTUNG', floor: floorOfRoom.get(o.room_id) ?? 1, w: hangW(site), h: d.h, a: along(o, d.span[0]), b: along(o, d.span[1]) });
  }
  // Kantilever: balok ambang bawah & kolom praktis yang menahan bingkainya.
  for (const g of cantsOf(full, undefined, allPos)) {
    const sp = cantSupports(site, g);
    const at = (s: number) => cantWorld(g, s, -drawWallT(site) / 2);
    if (sp.sill) free.push({ kind: 'GANTUNG', floor: g.floor, w: sp.w, h: sp.sill.h, a: at(sp.sill.s0), b: at(sp.sill.s1) });
    for (const q of sp.posts) smallCol(g.floor, at(q.s), q.h, sp.w, sp.sill?.h ?? 0.1);
  }
  for (const h of headRuns(site)) free.push({ kind: 'GANTUNG', floor: h.floor, w: hangW(site), h: OPEN_BEAM, a: along(h, h.a - seat), b: along(h, h.b + seat) });
  for (const b of formedWallBeams(site)) {
    const d = wallBeamDims(site, b);
    free.push({ kind: b.kind, floor: b.floor, w: d.w, h: d.h, a: [b.x1, b.y1], b: [b.x2, b.y2] });
  }
  // Milik tanah: kolomnya berdiri di muka tanah, balok & sloofnya sendiri-sendiri.
  const LF = landFrame(full);
  const e0 = floorBases(full).get(floors[0]) ?? 0;
  for (const c of LF.cols) {
    const below = r3(e0 - groundAt(full, c.p[0], c.p[1]));
    if (c.kind === 'KP') smallCol(floors[0], c.p, c.h, c.w, st.sloof_h);
    else add({ kind: 'K1', floor: floors[0], w: c.w, h: c.l, len: c.h, sink: below, begel_from: below, top: r3(c.h - below), parts: [{ label: 'Hak', m: LK('K1').hook }, { label: 'Anchorage', m: L.anchor }, { label: 'Tinggi kolom tanah', m: c.h }], a: c.p });
  }
  for (const b of LF.beams) free.push({ kind: b.kind, floor: floors[0], w: b.w, h: b.h, a: b.a, b: b.b });
  const joined = mergeSegs(segs);
  const cover = new Map<RabRebarKind, number>();
  const coverSide = (k: RabRebarKind) => cover.get(k) ?? cover.set(k, coverOf(site, k)[0]).get(k)!;
  for (const s of [...joined, ...free]) {
    const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const hak: RebarPart = { label: 'Hak', m: LK(s.kind).hook };
    const [A, B] = joined.includes(s) ? [seatIn(s, 'a', joined, coverSide), seatIn(s, 'b', joined, coverSide)] : [null, null];
    if (!A && !B) add({ ...s, len, parts: [hak, { label: 'Panjang balok', m: r3(len) }, hak] });
    else {
      const seat = (q: Seat | null): RebarPart[] => (q ? [{ label: 'Masuk balok penumpu', m: r3(q.near + q.out) }] : []);
      add({ ...s, len, ends: [A?.out ?? 0, B?.out ?? 0], parts: [hak, ...seat(A), { label: 'Panjang bersih', m: r3(len - (A?.near ?? 0) - (B?.near ?? 0)) }, ...seat(B), hak] });
    }
  }
  for (const t of site.stairs || []) {
    if (t.view_only || t.kind === 'TRAP' || (t.floor ?? 1) !== floors[0]) continue;
    const q = stairSloofRect(t, st.sloof_w);
    if (!q) continue;
    const len = q.p;
    const mid = (i: number, j: number): [number, number] => [(q.poly[i][0] + q.poly[j][0]) / 2, (q.poly[i][1] + q.poly[j][1]) / 2];
    add({ kind: 'SLOOF', floor: floors[0], w: t.sloof_w ?? st.sloof_w, h: t.sloof_h ?? st.sloof_h, len, parts: [{ label: 'Hak', m: LK('SLOOF').hook }, { label: 'Panjang sloof tangga', m: r3(len) }, { label: 'Hak', m: LK('SLOOF').hook }], a: mid(0, 3), b: mid(1, 2) });
  }
  cache.set(full, out);
  return out;
}

/** Besi pelat yang sama bentuknya: `bars` = potongan besi satu buah. */
export interface MatPiece {
  kind: RabRebarMatKind;
  floor: number;
  count: number;
  /** Luas pelat satu buah (m²). */
  m2: number;
  bars: { role: MatBar['role']; d: number; ulir: boolean; len: number; n: number }[];
}

/** Besi satu tangga beton di denah; z relatif terhadap lantai tangga. */
export function stairRebar(site: RabSiteModel, t: RabStair): MatBar[] {
  if (t.view_only) return [];
  const L = rebarLengths(site);
  return stairBars(t, floorToFloor(site, t.floor ?? 1, Number(t.height) || 3), rebarSpec(site, 'TANGGA'), rebarSpec(site, 'ANAK'), L.cover, kindLengths(site, 'ANAK').begel_hook);
}

export interface TopianRebar {
  /** Bukaan pemiliknya "ruangan:bukaan:unit"; `i` = urutan pelat datar di bukaan itu (kantilever: atas, bawah). */
  key: string;
  i: number;
  floor: number;
  m2: number;
  /** z relatif terhadap dasar pelat. */
  bars: MatBar[];
}

/** Besi topian & pelat datar kantilever: ditambatkan ke balok gantung (pelat bawah: ke balok ambang). */
export function topianRebar(site: RabSiteModel): TopianRebar[] {
  const pos = layoutSite(site);
  const L = kindLengths(site, 'TOPIAN');
  const s = rebarSpec(site, 'TOPIAN');
  const beam = rebarSpec(site, 'GANTUNG');
  const [cs, cb] = coverOf(site, 'GANTUNG').map((c) => c + beam.begel_d / 1000);
  const back = drawWallT(site) / 2 + hangW(site) / 2 - cs - s.d / 2000;
  const out: TopianRebar[] = [];
  const keyOf = (o: { room_id: string; opening_idx: number; unit_idx: number }) => `${o.room_id}:${o.opening_idx}:${o.unit_idx}`;
  for (const o of placeOpenings(site, pos)) {
    const g = o.topian?.box ? null : topianGeom(site, o, pos);
    if (!g) continue;
    const anchor = lintelDims(site, o, pos) ? { back, bottom: -g.gap + cb } : null;
    out.push({ key: keyOf(o), i: 0, floor: floorKey(site.rooms.find((r) => r.id === o.room_id) ?? { floor: 1 }), m2: r3(g.r || g.custom ? g.area : g.len * g.depth), bars: cantileverBars(g, s, L.cover, L.hook, anchor) });
  }
  for (const g of cantsOf(site, undefined, pos)) {
    const sill = cantSupports(site, g).sill;
    g.plates.filter((p) => p.side === 'T' || p.side === 'B').forEach((p, i) => {
      const [z0, z1] = [p.bot[0][2], p.top[0][2]];
      const foot = p.side === 'T' ? g.hz[1] : sill?.z0;
      const fr = { pts: p.top.map((q) => cantWorld(g, q[0], q[1])), mid: g.mid, u: g.u, n: g.n, t: z1 - z0 };
      out.push({ key: keyOf(g.op), i, floor: g.floor, m2: r3(plateArea(p)), bars: cantileverBars(fr, s, L.cover, L.hook, foot == null ? null : { back, bottom: foot - z0 + cb }) });
    });
  }
  return out;
}

/** Stek tulangan lisplang yang ditanam ke balok/dak (m). */
const LISP_STEK = 0.2;

const matCache = new WeakMap<RabSiteModel, MatPiece[]>();

/** Cakar ayam, tangga beton, dak lantai & topian dari denah. */
export function matPieces(full: RabSiteModel): MatPiece[] {
  full = rawView(full);
  const hit = matCache.get(full);
  if (hit) return hit;
  const site = calcView(full);
  const st = structureOf(site);
  const L = rebarLengths(site);
  const pos = layoutSite(site);
  const floors = floorsOf(site);
  const out: MatPiece[] = [];
  const S = (k: RabRebarMatKind) => rebarSpec(site, k);
  const pair = (k: RabRebarMatKind, main: { len: number; n: number }[], sec: { len: number; n: number }[]): MatPiece['bars'] => {
    const s = S(k);
    const of = (role: MatBar['role'], d: number, ulir: boolean, l: { len: number; n: number }[]) => l.filter((x) => x.len > 0 && x.n > 0).map((x) => ({ role, d, ulir, len: r3(x.len + 2 * hookLen(site, d)), n: x.n * s.n }));
    return [...of('UTAMA', s.d, !!s.ulir, main), ...of('BAGI', s.begel_d, false, sec)];
  };
  // Cakar ayam: satu di bawah tiap kolom induk yang bertanam.
  const feet = (floors.length ? columnsOf(site, floors[0], pos) : []).filter((c) => c.kind === 'K1').length;
  if (feet && st.foot_size > 0) {
    const sq: [number, number][] = [[0, 0], [st.foot_size, 0], [st.foot_size, st.foot_size], [0, st.foot_size]];
    const inset = L.cover + S('CAKAR').d / 1000;
    const m = meshLines(sq, [], [1, 0], S('CAKAR').begel_s, inset);
    // Mangkok (kaki ke atas) & penutup (kaki ke bawah): tiap batang = bentang + 2 kaki setebal cakar ayam + hak.
    const leg = Math.max(0.03, st.foot_t - 2 * L.cover - S('CAKAR').d / 1000);
    const one = [{ len: st.foot_size - 2 * inset + 2 * leg, n: m.length }];
    out.push({ kind: 'CAKAR', floor: floors[0], count: feet, m2: r3(st.foot_size ** 2), bars: pair('CAKAR', one, one) });
  }
  for (const t of site.stairs || []) {
    const bars = stairRebar(site, t);
    if (bars.length) out.push({ kind: 'TANGGA', floor: t.floor ?? 1, count: 1, m2: 0, bars: bars.map((b) => ({ role: b.role, d: b.d, ulir: b.ulir, len: r3(barLen(b) + (b.hook ? 2 * hookLen(site, b.d) : 0)), n: 1 })) });
  }
  // Dak: luas sama dengan baris beton dak; potongan sepanjang bentang tiap ruangan.
  const slabs = new Map(structureSummary(full).floors.map((x) => [x.floor, x.slab_area]));
  for (const f of floors) {
    const m2 = slabs.get(f) ?? 0;
    const { slabRooms } = slabRoomsOn(site, full, f);
    const rooms = slabRooms.flatMap((r) => {
      const rc = pos.get(r.id) ?? layoutSite(full).get(r.id);
      if (!rc) return [];
      const pl = roomPolyOf(r, rc);
      const [xs, ys] = [pl.map((q) => q[0]), pl.map((q) => q[1])];
      return [{ w: Math.max(...xs) - Math.min(...xs), l: Math.max(...ys) - Math.min(...ys) }];
    });
    const box = rooms.reduce((a, r) => a + r.w * r.l, 0);
    if (!(m2 > 0) || !(box > 0)) continue;
    const s = Math.max(0.03, S('DAK').begel_s);
    // Tulangan utama searah bentang pendek.
    const bar = (r: { w: number; l: number }, len: number) => ({ len, n: Math.ceil(((m2 / box) * r.w * r.l) / len / s - 1e-6) });
    out.push({ kind: 'DAK', floor: f, count: 1, m2, bars: pair('DAK', rooms.map((r) => bar(r, Math.min(r.w, r.l))), rooms.map((r) => bar(r, Math.max(r.w, r.l)))) });
  }
  const at = st.slab_t > 0 ? areaStructTotals(site).dakM2 : 0;
  if (at > 0) {
    const s = Math.max(0.03, S('DAK').begel_s);
    const e = Math.sqrt(at);
    out.push({ kind: 'DAK', floor: floors[0] ?? 1, count: 1, m2: at, bars: pair('DAK', [{ len: e, n: Math.ceil(e / s) }], [{ len: e, n: Math.ceil(e / s) }]) });
  }
  for (const t of topianRebar(full)) out.push({ kind: 'TOPIAN', floor: t.floor, count: 1, m2: t.m2, bars: t.bars.map((b) => ({ role: b.role, d: b.d, ulir: b.ulir, len: r3(barLen(b)), n: 1 })) });
  // Pelat samping kantilever memakai isi besi topian: tulangan utama keluar dari dinding, tulangan bagi tegak.
  for (const g of cantsOf(full)) {
    for (const p of g.plates) {
      if (p.side === 'T' || p.side === 'B') continue;
      const poly = plateFlat(p);
      const lens = (u: [number, number]) => meshLines(poly, [], u, S('TOPIAN').begel_s, L.cover).map(([a, b]) => ({ len: Math.hypot(b[0] - a[0], b[1] - a[1]), n: 1 }));
      out.push({ kind: 'TOPIAN', floor: g.floor, count: 1, m2: r3(plateArea(p)), bars: pair('TOPIAN', lens([0, 1]), lens([1, 0])) });
    }
  }
  // Lisplang beton: tulangan utama tegak dengan stek 20 cm ke balok/dak + tulangan bagi memanjang.
  for (const g of lispOn(full)) {
    const q = lispQty(g);
    const s = Math.max(0.03, S('LISPLANG').begel_s);
    const count = (v: number) => Math.floor(Math.max(0, v - 2 * L.cover) / s + 1e-6) + 1;
    out.push({
      kind: 'LISPLANG', floor: g.floor, count: 1, m2: r3(q.mid * g.h),
      bars: pair('LISPLANG', [{ len: Math.max(0.05, g.h - 2 * L.cover) + LISP_STEK + q.plate / (q.mid || 1), n: count(q.mid) }], [{ len: Math.max(0.05, q.mid - 2 * L.cover), n: count(g.h) }]),
    });
  }
  matCache.set(full, out);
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
  /** Begel, atau tulangan bagi untuk pelat (m). */
  begel_m: number;
  kg: number;
  /** Luas pelat (m²). */
  m2?: number;
  /** Tulangan siku anak tangga: jumlah & panjang (m). */
  siku_n?: number;
  siku_m?: number;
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
      for (const q of p.spans) {
        row.kg += p.count * q.begel * p.begel_len * barKg(q.d);
        cut(q.d, false, p.begel_len, p.count * q.begel);
      }
    }
    row.kg += (row.main_m + row.stek_m) * barKg(s.d);
    for (const k of ['len', 'main_m', 'stek_m', 'begel_m', 'kg'] as const) row[k] = r2(row[k]);
    rows.push(row);
  }
  const mats = matPieces(site);
  for (const kind of MAT_KINDS) {
    const ps = mats.filter((p) => p.kind === kind);
    if (!ps.length) continue;
    const row: RebarRow = { kind, spec: rebarSpec(site, kind), n: 0, len: 0, main_m: 0, stek_m: 0, begel_n: 0, begel_m: 0, kg: 0, m2: 0 };
    for (const p of ps) {
      row.n += p.count;
      row.m2! += p.count * p.m2;
      for (const b of p.bars) {
        const list = cutBar(b.len, b.d);
        const m = p.count * b.n * list.reduce((a, v) => a + v, 0);
        if (b.role === 'SIKU') {
          row.siku_n = (row.siku_n ?? 0) + p.count * b.n;
          row.siku_m = (row.siku_m ?? 0) + m;
        } else row[b.role === 'UTAMA' ? 'main_m' : 'begel_m'] += m;
        row.kg += m * barKg(b.d);
        for (const v of list) cut(b.d, b.ulir, v, p.count * b.n);
      }
    }
    if (row.siku_m) row.siku_m = r2(row.siku_m);
    for (const k of ['main_m', 'begel_m', 'kg', 'm2'] as const) row[k] = r2(row[k]!);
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
export type ColumnBarGroup = Pick<RebarPiece, 'floor' | 'parts' | 'bar' | 'begel' | 'stek' | 'bury'> & { kind: 'K1' | 'KP'; n: number };
export function columnBarGroups(site: RabSiteModel): ColumnBarGroup[] {
  const map = new Map<string, ColumnBarGroup>();
  for (const p of rebarPieces(site)) {
    if (p.kind !== 'K1' && p.kind !== 'KP') continue;
    const k = `${p.kind}|${p.floor}|${p.stek ?? 0}|${p.parts.map((x) => `${x.label}${x.m}`).join()}`;
    const cur = map.get(k);
    if (cur) cur.n += p.count;
    else map.set(k, { kind: p.kind, floor: p.floor, n: p.count, parts: p.parts, bar: p.bar, begel: p.begel, stek: p.stek, bury: p.bury });
  }
  return [...map.values()].sort((a, b) => a.floor - b.floor || a.kind.localeCompare(b.kind) || b.n - a.n);
}

/** Tulangan satu kolom (panel Edit Kolom). */
export const columnRebar = (site: RabSiteModel, c: Pick<ColumnPoint, 'x' | 'y' | 'floor' | 'kind'>): RebarPiece | null =>
  rebarPieces(site).find((p) => p.kind === c.kind && p.floor === c.floor && !!p.a && !p.b && Math.hypot(p.a[0] - c.x, p.a[1] - c.y) < 0.02) || null;

/** Diameter & jarak begel kolom ini, termasuk yang diatur sendiri. */
export const columnBegel = (site: RabSiteModel, c: Parameters<typeof columnRebar>[1]): Partial<RabRebarSpec> => {
  const q = columnRebar(site, c)?.spans[0];
  return q ? { begel_d: q.d, begel_s: q.s } : {};
};

/** Ubah isi besi satu jenis; nilai yang sama dengan bawaan tidak disimpan. */
export function setRebarSpec(site: RabSiteModel, k: RabRebarKind, p: Partial<RabRebarSpec>): RabRebar | undefined {
  const cur = site.structure?.rebar || {};
  const next: Partial<RabRebarSpec> = { ...cur.spec?.[k], ...p };
  if (next.n != null) next.n = Math.max(REBAR_MIN_N[k], next.n);
  if (next.siku != null) next.siku = Math.max(SIKU_N[0], Math.min(SIKU_N[1], Math.round(next.siku)));
  for (const q of Object.keys(next) as (keyof RabRebarSpec)[]) if ((next[q] || false) === (REBAR_SPEC_DEFAULT[k][q] || false)) delete next[q];
  const spec = { ...cur.spec, [k]: next };
  if (!Object.keys(next).length) delete spec[k];
  return clean({ ...cur, spec });
}
/** Jarak begel satu kolom/ruas balok (m); null = kembali ke pengaturan universal. */
export function setSpanGap(site: RabSiteModel, keys: string[], gap: number | null): RabRebar | undefined {
  const own = { ...site.structure?.rebar?.own };
  for (const k of keys) {
    if (gap == null) delete own[k];
    else own[k] = gap;
  }
  return clean({ ...site.structure?.rebar, own });
}
/** Diameter begel satu kolom/ruas balok (mm); null = ikut jenisnya / Begel Universal lagi. */
export function setSpanDia(site: RabSiteModel, keys: string[], d: number | null): RabRebar | undefined {
  const own_d = { ...site.structure?.rebar?.own_d };
  for (const k of keys) {
    if (d == null) delete own_d[k];
    else own_d[k] = d;
  }
  return clean({ ...site.structure?.rebar, own_d });
}
/** Nyalakan / ubah / matikan (undefined) Ukuran Begel Universal. */
export const setBegelUni = (site: RabSiteModel, d: number | undefined): RabRebar | undefined => clean({ ...site.structure?.rebar, begel_uni: d });
/** Sambungkan lagi semua jenis & titik ke Begel Universal. */
export function linkAllBegel(site: RabSiteModel): RabRebar | undefined {
  const cur = site.structure?.rebar || {};
  const spec = Object.fromEntries(Object.entries(cur.spec || {}).flatMap(([k, v]) => {
    const { begel_free: _free, ...rest } = v!;
    return Object.keys(rest).length ? [[k, rest]] : [];
  }));
  return clean({ ...cur, spec, own_d: {} });
}
/** Batas ukuran luar begel (m) di penampang selebar `side`: selimut 0,5 cm sampai begel 3 cm. */
export const begelRange = (side: number): [number, number] => [0.03, r3(side - 0.01)];
/** Ukuran luar begel (m) di penampang proyek `w` × `h` (kolom: sisi pendek × panjang); disimpan sebagai selimut, jadi ikut penampang lain yang ukurannya berbeda. */
export function setBegelSize(site: RabSiteModel, k: RabRebarKind, w: number, h: number, size: { w?: number; h?: number }): RabRebar | undefined {
  const c = coverOf(site, k);
  const at = (side: number, v: number) => Math.round(((side - v) / 2) * 1e5) / 1e5;
  const next: Cover = [size.w != null ? at(w, size.w) : c[0], size.h != null ? at(h, size.h) : c[1]];
  return setRebarSpec(site, k, { cover: next[0], cover_l: next[1] === next[0] ? undefined : next[1] });
}
export function setRebarLen(site: RabSiteModel, k: keyof RebarLengths, v: number): RabRebar | undefined {
  const next: RabRebar = { ...site.structure?.rebar, [k]: v };
  if (k === 'hook') delete next.hook_std;
  if (k === 'begel_hook') delete next.begel_std;
  if (v === REBAR_LEN_DEFAULT[k]) delete next[k];
  return clean(next);
}
function clean(r: RabRebar): RabRebar | undefined {
  if (r.spec && !Object.keys(r.spec).length) delete r.spec;
  if (r.own && !Object.keys(r.own).length) delete r.own;
  if (r.own_d && !Object.keys(r.own_d).length) delete r.own_d;
  if (!r.begel_uni) delete r.begel_uni;
  return Object.keys(r).length ? r : undefined;
}
