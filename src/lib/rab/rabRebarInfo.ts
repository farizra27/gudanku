/** Informasi besi satu kolom / ruas balok yang diklik di denah atau 3D, dan kebutuhan begel per lantai. */
import type { RabRebarKind, RabSiteModel } from '@/types/rab';
import { GROUND, type Item3, type P3 } from './rab3d';
import { beamSpanZ } from './rab3dRebar';
import { calcView, rawView } from './rabAreaRoom';
import { floorName } from './rabFloors';
import { floorsOf } from './rabPlan';
import { barKg, barsAt, isColKind, REBAR_LABEL, kindLengths, rebarPieces, rebarSpec, type RebarPiece, type RebarSpan } from './rabRebar';
import { floorWallH, isRingFloor } from './rabElevation';
import { snapToWall } from './rabStructure';

export interface RebarEl {
  key: string;
  kind: RabRebarKind;
  floor: number;
  p: RebarPiece;
  s: RebarSpan;
}

const cache = new WeakMap<RabSiteModel, RebarEl[]>();
/** Semua kolom & ruas balok yang bisa diklik. */
export function rebarEls(site: RabSiteModel): RebarEl[] {
  const hit = cache.get(site);
  if (hit) return hit;
  const seen = new Set<string>();
  const out = rebarPieces(site).flatMap((p) => p.spans.map((s) => ({ key: s.key, kind: p.kind, floor: p.floor, p, s }))).filter((e) => !seen.has(e.key) && !!seen.add(e.key));
  cache.set(site, out);
  return out;
}
export const rebarEl = (site: RabSiteModel, key: string | null | undefined) => (key ? rebarEls(site).find((e) => e.key === key) ?? null : null);

const segDist = (s: RebarSpan, x: number, y: number) => {
  if (!s.b) return Math.hypot(x - s.a[0], y - s.a[1]);
  const d = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
  const t = Math.max(0, Math.min(1, ((x - s.a[0]) * d[0] + (y - s.a[1]) * d[1]) / (s.len * s.len || 1)));
  return Math.hypot(x - s.a[0] - d[0] * t, y - s.a[1] - d[1] * t);
};

/** Lantai denah tempat elemen ini digambar: balok lantai N berada di puncak lantai N − 1. */
export function planShows(e: { kind: RabRebarKind; floor: number; slab?: boolean }, floor: number, lowest: boolean, site: RabSiteModel): boolean {
  if (e.kind === 'SLOOF') return lowest;
  if (e.kind === 'INDUK' || e.kind === 'ANAK') return e.floor === floor - 1 || (e.floor === floor && floorsOf(site).at(-1) === floor);
  // Ring balok pengganti balok induk/anak di bawah dak lantai biasa ikut lantai di atasnya.
  if (e.kind === 'RING' && e.slab && !isRingFloor(site, e.floor)) return e.floor === floor - 1;
  return e.floor === floor;
}
export const elShows = (e: RebarEl, floor: number, lowest: boolean, site: RabSiteModel) => planShows({ kind: e.kind, floor: e.floor, slab: e.p.slab }, floor, lowest, site);

/** Elemen di bawah titik denah, yang paling tepat dulu; kolom didahulukan. `tol` = toleransi klik (m). */
export function rebarAt(site: RabSiteModel, floor: number, lowest: boolean, x: number, y: number, tol = 0.06): RebarEl[] {
  return rebarEls(site)
    .filter((e) => elShows(e, floor, lowest, site))
    .map((e) => ({ e, d: segDist(e.s, x, y) - (e.s.b ? e.p.w : Math.max(e.p.w, e.p.h)) / 2 }))
    .filter((q) => q.d <= tol)
    .sort((a, b) => Number(!!a.e.s.b) - Number(!!b.e.s.b) || a.d - b.d)
    .map((q) => q.e);
}
/** Pilihan untuk satu klik: kolom saja bila mengenai kolom, selain itu satu ruas tiap jenis balok yang bertumpuk. */
export function rebarPicks(site: RabSiteModel, floor: number, lowest: boolean, x: number, y: number): RebarEl[] {
  const hit = rebarAt(site, floor, lowest, x, y);
  const cols = hit.filter((e) => !e.s.b);
  return cols.length ? cols.slice(0, 1) : hit.filter((e, i) => hit.findIndex((q) => q.kind === e.kind) === i);
}

/** Balok gantung di atas satu pintu/jendela. */
export function lintelEl(site: RabSiteModel, floor: number, o: { o: 'H' | 'V' | 'D'; c: number; ang?: number; a: number; b: number }): RebarEl | null {
  const t = (o.a + o.b) / 2;
  const g = ((o.ang || 0) * Math.PI) / 180;
  const [x, y] = o.o === 'H' ? [t, o.c] : o.o === 'V' ? [o.c, t] : [t * Math.cos(g) - o.c * Math.sin(g), t * Math.sin(g) + o.c * Math.cos(g)];
  return rebarAt(site, floor, false, x, y).find((e) => e.kind === 'GANTUNG') ?? null;
}

const kindOf3 = (it: Item3): RabRebarKind[] => (it.kind === 'SLOOF' ? ['SLOOF'] : it.hang ? ['GANTUNG', 'ANAK', 'INDUK'] : it.sub === 'RING' || it.sub === 'PARAPET' ? ['RING', 'INDUK'] : ['INDUK', 'ANAK', 'RING', 'GANTUNG']);

/** Elemen pemilik beton 3D yang diklik di titik `at`. */
export function rebarAt3(site: RabSiteModel, it: Item3, at: P3): RebarEl | null {
  const lowest = floorsOf(site)[0];
  const col = it.kind === 'COLUMN';
  const kinds = kindOf3(it);
  const z = it.solid.type === 'box' ? it.solid.z1 - it.solid.z0 : null;
  let best: { e: RebarEl; d: number } | null = null;
  for (const e of rebarEls(site)) {
    if (col !== !e.s.b) continue;
    if (!col && !kinds.includes(e.kind)) continue;
    if (e.kind !== 'SLOOF' && e.floor !== (it.floor === GROUND ? lowest : it.floor)) continue;
    if (it.floor === GROUND && col && e.kind !== 'K1') continue;
    const [x, y] = col && it.solid.type === 'obox' ? [it.solid.x, it.solid.y] : [at[0], at[1]];
    const off = segDist(e.s, x, y);
    if (off > (col ? 0.15 : e.p.w / 2 + 0.06)) continue;
    const d = off + (col ? 0 : kinds.indexOf(e.kind) * 0.05 + (z == null ? 0 : Math.abs(z - e.p.h) * 0.5));
    if (!best || d < best.d) best = { e, d };
  }
  return best?.e ?? null;
}

export interface Box3 {
  x: number;
  y: number;
  z0: number;
  z1: number;
  w: number;
  l: number;
  /** Putaran (derajat) di denah; `w` searah as balok. */
  rot: number;
}
/** Kotak beton elemen terpilih di 3D, untuk sorotan. */
export function rebarBoxes(items: Item3[], e: RebarEl, lowest: number): Box3[] {
  const [a, b] = [e.s.a, e.s.b];
  if (!b) {
    const floors = e.kind === 'K1' && e.floor === lowest ? [e.floor, GROUND] : [e.floor];
    return items.flatMap(({ kind, floor, solid: q }) => (kind === 'COLUMN' && floors.includes(floor) && q.type === 'obox' && Math.hypot(q.x - a[0], q.y - a[1]) < 0.05 ? [{ x: q.x, y: q.y, z0: q.z0, z1: q.z1, w: q.w, l: q.l, rot: q.rot }] : []));
  }
  const z = beamSpanZ(items, e.p, e.s);
  return z ? [{ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z0: z[0], z1: z[1], w: e.s.len, l: e.p.w, rot: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI }] : [];
}

/** Dinding di bawah balok: true bila sebagian besar ruasnya ditumpu dinding lantai itu. */
export function wallUnder(site: RabSiteModel, e: RebarEl): boolean | null {
  const { a, b } = e.s;
  if (!b || e.kind === 'SLOOF' || e.kind === 'GANTUNG') return null;
  if (!e.p.slab) return true;
  const full = rawView(site);
  if (!(floorWallH(full, e.floor) > 0)) return false;
  const n = 5;
  let on = 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    if (snapToWall(full, e.floor, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.1)) on++;
  }
  return on * 2 > n;
}

/** Letak tulangan di penampang: "4 sudut + 1 atas + 1 bawah". */
export function barsText(site: RabSiteModel, k: RabRebarKind): string {
  const at = barsAt(k, rebarSpec(site, k));
  const n = { atas: 0, bawah: 0, kiri: 0, kanan: 0 };
  for (const [u, v] of at) n[Math.abs(v) >= Math.abs(u) ? (v > 0 ? 'atas' : 'bawah') : u > 0 ? 'kanan' : 'kiri']++;
  return ['4 sudut', ...Object.entries(n).flatMap(([s, c]) => (c ? [`${c} ${s}`] : []))].join(' + ');
}

/** Alasan tiap bagian panjang tulangan. */
export function partWhy(e: RebarEl, label: string): string {
  const col = isColKind(e.kind);
  if (label === 'Hak') return col ? 'tekukan ujung supaya batang terkunci di beton' : 'tekukan di ujung balok supaya batang terkunci di beton';
  if (label === 'Masuk balok penumpu') return 'dari muka balok penumpu sampai sisi luarnya, dikurangi selimut beton';
  if (label === 'Panjang bersih') return e.p.spans.length > 1 ? `dari muka ke muka balok penumpu, menerus melewati ${e.p.spans.length} ruas` : 'jarak bersih dari muka ke muka balok penumpu';
  if (label === 'Anchorage') return 'kaki mendatar di dalam cakar ayam, menahan kolom tercabut';
  if (label === 'Dalam galian') return 'kolom tanam dari dasar cakar ayam sampai bawah sloof';
  if (label.startsWith('Sloof +')) return 'melewati sloof dan urugan sampai muka lantai';
  if (label === 'Tinggi sloof') return 'melewati sloof sampai muka lantai';
  if (label === 'Balok induk di bawah dak') return 'ditanam di balok lantai ini, jadi tidak perlu stek dari kolom di bawahnya';
  if (label === 'Dak lantai') return 'melewati dak lantai ini';
  if (label === 'Sloof') return 'ditanam di sloof';
  if (label === 'Dinding') return 'setinggi dindingnya';
  if (label === 'Balok induk' || label === 'Ring balok') return 'masuk ke balok di atas dinding';
  if (label.endsWith('parapet')) return 'menerus ke atas setinggi dinding parapet';
  if (label.startsWith('Tinggi')) return 'mengikuti tinggi dinding atau kolomnya';
  if (label === 'Tebal dak') return 'menembus dak supaya menyatu dengan lantai di atas';
  if (label.startsWith('Stek kolom')) return 'lebihan untuk disambung ke kolom di atasnya';
  if (label === 'Tekukan atas') return 'tidak ada kolom di atasnya, jadi ujungnya ditekuk masuk ke balok';
  return e.p.spans.length > 1 ? `menerus melewati ${e.p.spans.length} ruas, supaya tidak putus di atas kolom` : 'sepanjang balok dari ujung ke ujung';
}

/** Berat besi elemen ini (kg): bagian tulangan utama sesuai panjang ruasnya, stek, dan begelnya. */
export function rebarElKg(site: RabSiteModel, e: RebarEl): number {
  const s = rebarSpec(site, e.kind);
  return s.n * barKg(s.d) * ((e.p.bar * e.s.len) / e.p.len + (e.p.stek ?? 0)) + e.s.begel * e.p.begel_len * barKg(e.s.d);
}

/** Keterangan hak, anchorage & stek yang dipakai elemen ini. */
export function hookList(site: RabSiteModel, e: RebarEl): { label: string; m: number }[] {
  const L = kindLengths(site, e.kind);
  const has = (t: string) => e.p.parts.find((x) => x.label.startsWith(t));
  return [
    { label: 'Hak', m: L.hook },
    ...(has('Anchorage') ? [{ label: 'Anchorage', m: L.anchor }] : []),
    ...(has('Stek kolom') ? [{ label: 'Stek', m: L.stek }] : []),
    ...(has('Tekukan') ? [{ label: 'Tekukan atas', m: L.stek_roof }] : []),
    ...(e.p.stek ? [{ label: `Stek (hak + ${Math.round((e.p.bury ?? 0) * 100)} cm tertanam + menonjol)`, m: e.p.stek }] : []),
    { label: 'Hak begel', m: L.begel_hook },
  ];
}

export interface BegelRow {
  kind: RabRebarKind;
  /** Jumlah kolom / ruas balok. */
  n: number;
  begel: number;
  /** Panjang besi begel (m). */
  m: number;
  /** Yang jarak begelnya diatur sendiri. */
  own: number;
}
export interface BegelGroup {
  id: string;
  name: string;
  rows: BegelRow[];
  begel: number;
  m: number;
}
/** "Lantai 1", "Dak Lantai 2", atau "Atas Lantai 2" untuk balok di puncak lantai teratas. */
function placeName(site: RabSiteModel, p: Pick<RebarPiece, 'slab' | 'floor'>): string {
  if (!p.slab) return floorName(site, p.floor);
  const up = floorsOf(calcView(site)).find((f) => f > p.floor);
  return up != null ? `Dak ${floorName(site, up)}` : `Atas ${floorName(site, p.floor)}`;
}
const ORDER: RabRebarKind[] = ['SLOOF', 'K1', 'KP', 'INDUK', 'ANAK', 'RING', 'GANTUNG'];

/** Kebutuhan begel tiap lantai (sloof, kolom, balok gantung) dan tiap dak (balok di bawahnya). */
export function begelByFloor(full: RabSiteModel): BegelGroup[] {
  const map = new Map<string, BegelGroup & { at: number }>();
  for (const p of rebarPieces(full)) {
    const id = p.slab ? `D${p.floor}` : `L${p.floor}`;
    const g = map.get(id) ?? { id, name: placeName(full, p), rows: [], begel: 0, m: 0, at: p.floor + (p.slab ? 0.5 : 0) };
    map.set(id, g);
    let r = g.rows.find((x) => x.kind === p.kind);
    if (!r) g.rows.push((r = { kind: p.kind, n: 0, begel: 0, m: 0, own: 0 }));
    const m = p.count * p.begel * p.begel_len;
    r.n += p.count * Math.max(1, p.spans.length);
    r.begel += p.count * p.begel;
    r.m += m;
    r.own += p.spans.filter((s) => s.own).length;
    g.begel += p.count * p.begel;
    g.m += m;
  }
  return [...map.values()].sort((a, b) => a.at - b.at).map(({ at: _at, ...g }) => ({ ...g, rows: g.rows.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)) }));
}

/** Ruas lain yang sejenis & sama keadaannya (ada dinding di bawahnya / menggantung). */
export const sameEls = (site: RabSiteModel, e: RebarEl): RebarEl[] => {
  const w = wallUnder(site, e);
  return rebarEls(site).filter((q) => q.kind === e.kind && (w == null || wallUnder(site, q) === w));
};
export const elTitle = (site: RabSiteModel, e: RebarEl) => `${REBAR_LABEL[e.kind]} · ${placeName(site, e.p)}`;
