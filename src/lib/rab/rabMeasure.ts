/**
 * 28 Des: Ukur jarak di Editor DWG: dinding ke dinding, kolom ke kolom, kolom ke dinding, dinding tambahan, dan sisi tanah.
 *
 * - Tiap ujung bisa sampai As (garis tengah) atau Muka dalam (muka yang saling berhadapan). Muka dalam dinding memakai aturan
 *   yang sama dengan dimensi Sudut – Sudut Ruangan: ukuran gross = satu tebal dinding dari garis sisi.
 * - Yang disimpan adalah objeknya, bukan titiknya, jadi angkanya ikut berubah saat dinding atau kolom digeser.
 * - Hanya alat bantu: tidak ikut hitungan RAB.
 */
import type { RabMeasure, RabMeasureEnd, RabMeasureRef, RabRoom, RabSiteModel } from '@/types/rab';
import { areaColumnPoints } from './rabAreaStruct';
import { lineAt, pickTargets, type PickLine } from './rabCalcuPick';
import { centroidOf, distToSeg, linePoint, pointInPoly, rotatePt, type Pt } from './rabGeom';
import { floorKey, layoutSite, roomPolyOf, wallLines, type Prim } from './rabPlan';
import { dotName } from './rabRoomShape';
import { wallThickness } from './rabRooms';
import { columnDims, columnsOf, structureOf } from './rabStructure';
import { isGrossDims } from './rabWallDefaults';

export interface MeasureWall {
  k: 'W';
  ref: RabMeasureRef;
  id: string;
  name: string;
  a: Pt;
  b: Pt;
  /** Jarak garis as ke muka dalam (m). */
  face: number;
}
export interface MeasureCol {
  k: 'C';
  ref: RabMeasureRef;
  id: string;
  name: string;
  c: Pt;
  w: number;
  l: number;
  rot: number;
}
export type MeasureObj = MeasureWall | MeasureCol;
export interface MeasureTargets {
  walls: MeasureWall[];
  cols: MeasureCol[];
  lines: PickLine[];
}

export interface MeasureHit {
  floor: number;
  a: MeasureObj;
  b: MeasureObj;
  /** Ujung garis ukur. */
  p: Pt;
  q: Pt;
  /** Garis bantu dari objek ke ujung garis ukur. */
  ext: [Pt, Pt][];
  /** Panjang sesuai pilihan ujungnya, as ke as, dan muka dalam ke muka dalam (m). */
  len: number;
  as: number;
  inner: number;
  /** Dua dinding yang tidak sejajar: angkanya berlaku di titik ini saja. */
  skew: boolean;
  /** Dua kolom yang tidak segaris: arah ukurnya bisa dipilih. */
  free: boolean;
}

const EPS = 0.03;
/** Dua kolom yang melenceng kurang dari ini dianggap segaris (m). */
const IN_LINE = 0.15;
/** Jarak garis ukur dari kolom, supaya tidak menimpa dindingnya (m). */
const LIFT = 0.4;
/** Kolom dicari lagi di sekitar letak tersimpannya (m). */
const COL_FIND = 0.35;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const add = (a: Pt, d: Pt, t: number): Pt => [a[0] + d[0] * t, a[1] + d[1] * t];
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const size = (a: Pt) => Math.hypot(a[0], a[1]);
const unit = (a: Pt): Pt => {
  const n = size(a) || 1;
  return [a[0] / n, a[1] / n];
};
const perp = (u: Pt): Pt => [-u[1], u[0]];

/** Sumbu sisi ke-i ruangan: titik awal, arah, dan tegak lurusnya. */
function frameAt(poly: Pt[], i: number) {
  const p = poly[i];
  const u = unit(sub(poly[(i + 1) % poly.length], p));
  return { p, u, v: perp(u) };
}

/** Kolom disimpan relatif ke sudut ruangan terdekat, jadi ikut saat ruangannya digeser atau diputar. */
function columnRef(rooms: { r: RabRoom; poly: Pt[] }[], c: Pt): { ref: RabMeasureRef; name: string } | null {
  let best: { r: RabRoom; poly: Pt[]; i: number; d: number } | null = null;
  for (const { r, poly } of rooms)
    poly.forEach((p, i) => {
      const d = size(sub(p, c));
      if (!best || d < best.d - 0.001) best = { r, poly, i, d };
    });
  if (!best) return null;
  const { r, poly, i, d } = best as { r: RabRoom; poly: Pt[]; i: number; d: number };
  const f = frameAt(poly, i);
  const o = sub(c, f.p);
  return { ref: { k: 'KOLOM', room: r.id, i, du: r3(dot(o, f.u)), dv: r3(dot(o, f.v)) }, name: `${d < COL_FIND ? ` ${dotName(i)}` : ''} ${r.name}` };
}

/** Semua yang bisa diukur di satu lantai. */
export function measureTargets(site: RabSiteModel, floor: number, hidden: Set<string> = new Set()): MeasureTargets {
  const pos = layoutSite(site);
  const { lines } = pickTargets(site, floor, hidden);
  const t = isGrossDims(site) ? wallThickness(site) : 0;
  const real = wallLines(site, floor, pos).map((w) => [linePoint(w.o, w.c, w.a, w.ang), linePoint(w.o, w.c, w.b, w.ang)] as [Pt, Pt]);
  const thick = new Map(site.rooms.flatMap((r) => (r.extra_walls || []).map((w) => [w.id, Number(w.w) > 0 ? Number(w.w) : 0.15] as [string, number])));
  const plots = new Set((site.plots || []).map((p) => p.id));
  const walls = lines.map((l): MeasureWall => {
    const base = { k: 'W' as const, id: l.id, name: l.name, a: l.a, b: l.b };
    if (plots.has(l.own)) return { ...base, ref: { k: 'TANAH', room: l.own, i: l.i }, face: 0 };
    const [room, xw] = l.own.split('|');
    if (xw) return { ...base, ref: { k: 'TAMBAHAN', room, xw, i: l.i }, face: (thick.get(xw) ?? 0.15) / 2 };
    // Sisi tanpa dinding sama sekali tidak punya muka dalam.
    const has = [0.5, 0.25, 0.75].some((k) => real.some(([a, b]) => distToSeg(add(l.a, sub(l.b, l.a), k), a, b) < EPS));
    return { ...base, ref: { k: 'DINDING', room, i: l.i }, face: has ? t : 0 };
  });
  const rooms = site.rooms.flatMap((r) => {
    const rc = floorKey(r) === floor && !r.view_hidden && !hidden.has(r.id) ? pos.get(r.id) : undefined;
    return rc ? [{ r, poly: roomPolyOf(r, rc) }] : [];
  });
  const cols: MeasureCol[] = [];
  const push = (c: Pt, w: number, l: number, rot: number, kind: string) => {
    if (cols.some((q) => size(sub(q.c, c)) < EPS)) return;
    const at = columnRef(rooms, c);
    if (at) cols.push({ k: 'C', ref: at.ref, id: `K|${r3(c[0])}|${r3(c[1])}`, name: `${kind}${at.name}`, c, w, l, rot });
  };
  if (rooms.length) {
    const st = structureOf(site);
    for (const c of columnsOf(site, floor, pos)) {
      const d = columnDims(st, c);
      push([c.x, c.y], d.w, d.l, c.rot || 0, c.kind === 'K1' ? 'Kolom' : 'Kolom praktis');
    }
    for (const c of areaColumnPoints(site)) if (c.floor === floor) push(c.p, st.col_size, st.col_size, 0, 'Kolom');
  }
  return { walls, cols, lines };
}

export const columnPts = (c: MeasureCol): Pt[] =>
  ([[-c.w / 2, -c.l / 2], [c.w / 2, -c.l / 2], [c.w / 2, c.l / 2], [-c.w / 2, c.l / 2]] as Pt[]).map((p) => {
    const q = rotatePt(p, c.rot);
    return [c.c[0] + q[0], c.c[1] + q[1]];
  });

/** Objek di bawah kursor; kolom menang atas dinding tempatnya berdiri. */
export function measureAt(t: MeasureTargets, p: Pt, reach: number): MeasureObj | null {
  let col: MeasureCol | null = null;
  let bd = Infinity;
  for (const c of t.cols) {
    const pts = columnPts(c);
    const d = pointInPoly(pts, p[0], p[1]) ? 0 : Math.min(...pts.map((a, i) => distToSeg(p, a, pts[(i + 1) % 4])));
    if (d < bd) [col, bd] = [c, d];
  }
  if (col && bd <= reach * 0.45) return col;
  const l = lineAt(t.lines, p, reach);
  const w = l && t.walls.find((q) => q.id === l.id);
  return w ?? (bd <= reach ? col : null);
}

const same = (a: RabMeasureRef, b: RabMeasureRef) => a.k === b.k && a.room === b.room && a.i === b.i && a.xw === b.xw;

function findObj(t: MeasureTargets, polys: Map<string, Pt[]>, ref: RabMeasureRef): MeasureObj | null {
  if (ref.k !== 'KOLOM') return t.walls.find((w) => same(w.ref, ref)) ?? null;
  const poly = polys.get(ref.room);
  if (!poly || ref.i >= poly.length) return null;
  const f = frameAt(poly, ref.i);
  const at = add(add(f.p, f.u, ref.du || 0), f.v, ref.dv || 0);
  let best: MeasureCol | null = null;
  let bd = COL_FIND;
  for (const c of t.cols) {
    const d = size(sub(c.c, at));
    if (d < bd) [best, bd] = [c, d];
  }
  return best;
}

/** Setengah lebar kolom ke arah d: proyeksi penuh, atau titik keluarnya bila ditarik lurus antar pusat. */
function halfOf(c: MeasureCol, d: Pt, ray: boolean): number {
  const q = rotatePt(d, -c.rot);
  const [x, y] = [Math.abs(q[0]), Math.abs(q[1])];
  return ray ? Math.min(x > 1e-6 ? c.w / 2 / x : Infinity, y > 1e-6 ? c.l / 2 / y : Infinity) : (x * c.w + y * c.l) / 2;
}

type Opts = Pick<RabMeasure, 'ea' | 'eb' | 'at' | 'off' | 'axis'>;

/** Ukuran antara dua objek. null = keduanya segaris atau bertumpuk, jadi tidak ada jarak yang bisa diukur. */
export function measureBetween(a: MeasureObj, b: MeasureObj, o: Opts, floor: number, toward?: Pt): MeasureHit | null {
  let P: Pt;
  let Q: Pt;
  let fa = 0;
  let fb = 0;
  let skew = false;
  let free = false;
  let anchorA: Pt;
  let anchorB: Pt;
  const foot = (w: MeasureWall, p: Pt): Pt => {
    const u = sub(w.b, w.a);
    const t = Math.max(0, Math.min(1, dot(sub(p, w.a), u) / (dot(u, u) || 1)));
    return add(w.a, u, t);
  };
  /** Geseran garis ukur dari pusat kolom; bawaannya ke sisi ruangan supaya tidak menimpa dinding. */
  const lift = (from: Pt, side: Pt) => o.off ?? (toward && dot(sub(toward, from), side) < 0 ? -LIFT : LIFT);
  if (a.k === 'W' && b.k === 'W') {
    const [ua, ub] = [unit(sub(a.b, a.a)), unit(sub(b.b, b.a))];
    P = add(a.a, sub(a.b, a.a), o.at ?? 0.5);
    const nb = perp(ub);
    const t = dot(sub(b.a, P), nb);
    if (Math.abs(t) < EPS) return null;
    const d = t < 0 ? ([-nb[0], -nb[1]] as Pt) : nb;
    Q = add(P, d, Math.abs(t));
    skew = Math.abs(ua[0] * ub[1] - ua[1] * ub[0]) > 0.02;
    const c = Math.abs(dot(d, perp(ua)));
    fa = c > 0.3 ? a.face / c : 0;
    fb = b.face;
    anchorA = foot(a, P);
    anchorB = foot(b, Q);
  } else if (a.k === 'C' && b.k === 'C') {
    const v = sub(b.c, a.c);
    const ax = rotatePt([1, 0], a.rot) as Pt;
    const own: [number, Pt][] = [[dot(v, ax), ax], [dot(v, perp(ax)), perp(ax)]];
    own.sort((p, q) => Math.abs(q[0]) - Math.abs(p[0]));
    free = Math.abs(own[1][0]) >= IN_LINE && Math.min(Math.abs(v[0]), Math.abs(v[1])) >= IN_LINE;
    let e: Pt;
    let ray = false;
    if (free && o.axis) e = o.axis === 'X' ? [1, 0] : [0, 1];
    else if (Math.abs(own[1][0]) < IN_LINE) e = own[0][1];
    else {
      e = unit(v);
      ray = true;
    }
    const D = dot(v, e);
    if (Math.abs(D) < EPS) return null;
    const d: Pt = D < 0 ? [-e[0], -e[1]] : e;
    const side = perp(d);
    const s = ray && o.off == null ? 0 : lift(a.c, side);
    P = add(a.c, side, s);
    Q = add(P, d, Math.abs(D));
    fa = halfOf(a, d, ray);
    fb = halfOf(b, d, ray);
    anchorA = a.c;
    anchorB = b.c;
  } else {
    const [c, w] = a.k === 'C' ? [a, b as MeasureWall] : [b as MeasureCol, a as MeasureWall];
    const u = unit(sub(w.b, w.a));
    const nw = perp(u);
    const t = dot(sub(w.a, c.c), nw);
    if (Math.abs(t) < EPS) return null;
    const d = t < 0 ? ([-nw[0], -nw[1]] as Pt) : nw;
    const from = add(c.c, u, lift(c.c, u));
    const to = add(from, d, Math.abs(t));
    const near = foot(w, to);
    const [fc, fw] = [halfOf(c, d, false), w.face];
    if (a.k === 'C') [P, Q, fa, fb, anchorA, anchorB] = [from, to, fc, fw, c.c, near];
    else [P, Q, fa, fb, anchorA, anchorB] = [to, from, fw, fc, near, c.c];
  }
  const as = size(sub(Q, P));
  const d = unit(sub(Q, P));
  const inner = as - fa - fb;
  const len = as - (o.ea === 'DALAM' ? fa : 0) - (o.eb === 'DALAM' ? fb : 0);
  if (len < 0.005) return null;
  const p = add(P, d, o.ea === 'DALAM' ? fa : 0);
  const q = add(Q, d, o.eb === 'DALAM' ? -fb : 0);
  const ext: [Pt, Pt][] = [];
  if (size(sub(anchorA, P)) > EPS) ext.push([add(anchorA, d, o.ea === 'DALAM' ? fa : 0), p]);
  if (size(sub(anchorB, Q)) > EPS) ext.push([add(anchorB, d, o.eb === 'DALAM' ? -fb : 0), q]);
  return { floor, a, b, p, q, ext, len, as, inner: Math.max(0, inner), skew, free };
}

/** Letak garis ukur antar dua dinding (0–1 di sepanjang dinding pertama), dari titik yang diklik. */
export const measureStation = (a: MeasureObj, p: Pt): number | undefined => {
  if (a.k !== 'W') return undefined;
  const u = sub(a.b, a.a);
  return Math.round((dot(sub(p, a.a), u) / (dot(u, u) || 1)) * 10000) / 10000;
};

/** Garis ukur digeser ke samping: antar dinding pindah di sepanjang dinding pertama, selain itu menjauh dari kolomnya. */
export function moveMeasure(m: RabMeasure, h: MeasureHit, p: Pt): RabMeasure {
  if (h.a.k === 'W' && h.b.k === 'W') return { ...m, at: measureStation(h.a, p) };
  const side = h.a.k === 'C' && h.b.k === 'C' ? perp(unit(sub(h.q, h.p))) : unit(sub(((h.a.k === 'W' ? h.a : h.b) as MeasureWall).b, ((h.a.k === 'W' ? h.a : h.b) as MeasureWall).a));
  const c = (h.a.k === 'C' ? h.a : (h.b as MeasureCol)).c;
  const s = dot(sub(p, c), side);
  return { ...m, off: Math.abs(s) < 0.12 ? 0 : Math.round(s * 100) / 100 };
}

const polysOf = (site: RabSiteModel) => {
  const pos = layoutSite(site);
  return new Map(
    site.rooms.flatMap((r) => {
      const rc = pos.get(r.id);
      return rc ? [[r.id, roomPolyOf(r, rc)] as [string, Pt[]]] : [];
    })
  );
};

/** Lantai pemilik satu ukuran, dari ruangannya; `floor` tersimpan hanya dipakai bila kedua ujungnya sisi tanah. */
function measureFloor(site: RabSiteModel, m: RabMeasure): number | null {
  const ref = [m.a, m.b].find((q) => q.k !== 'TANAH');
  if (!ref) return m.floor ?? null;
  const room = site.rooms.find((q) => q.id === ref.room);
  return room ? floorKey(room) : null;
}

export interface MeasureRow {
  m: RabMeasure;
  /** null = objeknya sudah dihapus atau sedang disembunyikan. */
  hit: MeasureHit | null;
}

export function measureRows(site: RabSiteModel, list: RabMeasure[] | undefined, floor: number, targets?: MeasureTargets): MeasureRow[] {
  const mine = (list || []).filter((m) => measureFloor(site, m) === floor);
  if (!mine.length) return [];
  const t = targets ?? measureTargets(site, floor);
  const polys = polysOf(site);
  return mine.map((m) => {
    const [a, b] = [findObj(t, polys, m.a), findObj(t, polys, m.b)];
    const poly = polys.get((a?.k === 'C' ? m.a : m.b).room);
    return { m, hit: a && b ? measureBetween(a, b, m, floor, poly && centroidOf(poly)) : null };
  });
}

/** Pusat ruangan pemilik kolom, arah bawaan geseran garis ukurnya. */
export function measureToward(site: RabSiteModel, a: MeasureObj, b: MeasureObj): Pt | undefined {
  const poly = polysOf(site).get((a.k === 'C' ? a : b).ref.room);
  return poly && centroidOf(poly);
}

const nf = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const measureText = (v: number) => `${nf.format(Math.round(v * 100) / 100)} m`;
export const END_LABEL: Record<RabMeasureEnd, string> = { AS: 'As', DALAM: 'Muka dalam' };

/** Ukuran yang tampil di denah, untuk PDF, DXF, dan pratinjau. */
export function measurePrims(site: RabSiteModel, floor: number): Prim[] {
  if (site.measures_off || !site.measures?.length) return [];
  return measureRows(site, site.measures, floor).flatMap(({ hit: h }): Prim[] => {
    if (!h) return [];
    const L = (a: Pt, b: Pt): Prim => ({ k: 'L', layer: 'DIMENSI', x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]) });
    const u = unit(sub(h.q, h.p));
    const n = perp(u);
    let deg = (Math.atan2(u[1], u[0]) * 180) / Math.PI;
    if (deg > 89.5) deg -= 180;
    if (deg <= -90.5) deg += 180;
    const up = rotatePt([0, -1], deg);
    const mid = add(add(h.p, u, h.len / 2), up, 0.11);
    const tick = (p: Pt) => L(add(p, n, -0.09), add(p, n, 0.09));
    return [L(h.p, h.q), tick(h.p), tick(h.q), ...h.ext.map(([a, b]) => L(a, b)), { k: 'T', layer: 'DIMENSI', x: r3(mid[0]), y: r3(mid[1]), h: h.len < 1.2 ? 0.11 : 0.14, text: measureText(h.len), ...(Math.abs(deg) > 0.1 ? { rot: r3(deg) } : {}) }];
  });
}

/**
 * Titik sudut ditambah atau dihapus: nomor sisi bergeser, jadi sisi & sudut yang diukur dicari lagi di letak yang sama.
 * Ukuran yang ruangannya sudah dihapus ikut dibuang.
 */
export function carryMeasures(prev: RabSiteModel, next: RabSiteModel): RabSiteModel {
  if (!next.measures?.length || (prev.rooms === next.rooms && prev.plots === next.plots)) return next;
  const alive = new Set([...next.rooms.map((r) => r.id), ...(next.plots || []).map((p) => p.id)]);
  const used = new Set(next.measures.flatMap((m) => [m.a.room, m.b.room]));
  const count = (s: RabSiteModel) => new Map([...s.rooms.filter((r) => used.has(r.id)).map((r) => [r.id, r.poly?.length ?? 0] as [string, number]), ...(s.plots || []).filter((p) => used.has(p.id)).map((p) => [p.id, p.pts.length] as [string, number])]);
  const [n0, n1] = [count(prev), count(next)];
  const moved = [...n1].filter(([id, n]) => n0.has(id) && n0.get(id) !== n).map(([id]) => id);
  const lost = [...used].some((id) => !alive.has(id));
  if (!moved.length && !lost) return next;
  const [p0, p1] = [prev, next].map((s) => new Map([...polysOf(s), ...(s.plots || []).map((p) => [p.id, p.pts] as [string, Pt[]])]));
  const remap = (ref: RabMeasureRef): RabMeasureRef => {
    const [A, B] = [p0.get(ref.room), p1.get(ref.room)];
    if (!moved.includes(ref.room) || ref.k === 'TAMBAHAN' || !A || !B || ref.i >= A.length) return ref;
    if (ref.k === 'KOLOM') {
      const f = frameAt(A, ref.i);
      const at = add(add(f.p, f.u, ref.du || 0), f.v, ref.dv || 0);
      const i = B.reduce((k, p, j) => (size(sub(p, at)) < size(sub(B[k], at)) - 0.001 ? j : k), 0);
      const g = frameAt(B, i);
      return { ...ref, i, du: r3(dot(sub(at, g.p), g.u)), dv: r3(dot(sub(at, g.p), g.v)) };
    }
    const [a, b] = [A[ref.i], A[(ref.i + 1) % A.length]];
    const u = unit(sub(b, a));
    let best = ref.i % B.length;
    let score = -Infinity;
    B.forEach((c, i) => {
      const d = B[(i + 1) % B.length];
      const w = unit(sub(d, c));
      // Sisi baru yang paling banyak berimpit dengan sisi lama; bila tidak ada, yang paling dekat.
      const [s, t] = [dot(sub(c, a), u), dot(sub(d, a), u)].sort((x, y) => x - y);
      const lap = Math.min(t, size(sub(b, a))) - Math.max(s, 0);
      const v = Math.abs(dot(w, u)) > 0.999 && Math.abs(dot(sub(c, a), perp(u))) < EPS && lap > 0 ? 1000 + lap : -distToSeg([(c[0] + d[0]) / 2, (c[1] + d[1]) / 2], a, b);
      if (v > score) [best, score] = [i, v];
    });
    return { ...ref, i: best };
  };
  const list = next.measures.filter((m) => alive.has(m.a.room) && alive.has(m.b.room)).map((m) => ({ ...m, a: remap(m.a), b: remap(m.b) }));
  return { ...next, measures: list.length ? list : undefined };
}
