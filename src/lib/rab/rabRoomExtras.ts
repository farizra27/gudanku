/**
 * DWG Notulen 01 Tahap 3: pengurangan luas overlay (ruangan / tangga), Merge Ruang Ekstra,
 * Vector Dots berlabel (A, B, C, ...) dan Dak Ruangan Dalam terpisah.
 *
 * Semua fungsi murni. Perilaku lama tidak berubah selama field baru (merged_into_id, inner_slab_polygon)
 * kosong dan `gross_dims` mati (pengurangan overlay hanya aktif di mode Notulen 01).
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { floorKey, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { bboxOf, isFreeRoom, polyArea, pointInPoly, polySideLen, type Pt } from './rabGeom';
import { stairGeometry, stairsOn } from './rabStairs';

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

// ---------- Label huruf ----------

/** 0 → A, 25 → Z, 26 → AA, ... */
export function dotLabel(i: number): string {
  let s = '';
  let n = i;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

/** Huruf berikutnya yang belum dipakai pada daftar titik. */
export function nextDotLabel(used: string[]): string {
  const set = new Set(used);
  for (let i = 0; i < 1000; i++) {
    const l = dotLabel(i);
    if (!set.has(l)) return l;
  }
  return 'Z' + used.length;
}

// ---------- Titik sudut ruangan (A–D) ----------

export interface LabeledPt {
  label: string;
  x: number;
  y: number;
}

/** Titik sudut ruangan di dunia berlabel A.. (urutan P0..P3 sama dengan poligon ruangan). */
export function roomCornerDots(r: RabRoom, rc: Rect): LabeledPt[] {
  return roomPolyOf(r, rc).map(([x, y], i) => ({ label: dotLabel(i), x, y }));
}

export interface SegLen {
  from: string;
  to: string;
  len: number;
}

/** Panjang tiap segmen antar titik berurutan (A–B, B–C, ..., terakhir–A). */
export function segmentLengths(dots: { label: string; x: number; y: number }[]): SegLen[] {
  return dots.map((d, i) => {
    const e = dots[(i + 1) % dots.length];
    return { from: d.label, to: e.label, len: r2(Math.hypot(e.x - d.x, e.y - d.y)) };
  });
}

/** Panjang segmen kotak/poligon ruangan berlabel A–B, B–C, C–D, D–A (lokal, tanpa putaran). */
export function roomSegmentLengths(r: RabRoom, rc: Rect): SegLen[] {
  const dots = roomCornerDots(r, rc);
  return segmentLengths(dots);
}

// polySideLen kini hanya dipakai untuk ekspor kompatibilitas bila dibutuhkan UI lain.
export { polySideLen };

// ---------- Dak Ruangan Dalam ----------

export interface InnerDot {
  k: string;
  x: number;
  y: number;
}

/** Poligon dak dalam bawaan = kotak ruangan (A–D), dalam meter relatif x/y ruangan. */
export function defaultInnerPolygon(r: RabRoom, rc: Rect): InnerDot[] {
  return [
    { k: 'A', x: 0, y: r3(rc.h) },
    { k: 'B', x: r3(rc.w), y: r3(rc.h) },
    { k: 'C', x: r3(rc.w), y: 0 },
    { k: 'D', x: 0, y: 0 },
  ];
}

export function hasInnerSlab(r: Pick<RabRoom, 'inner_slab_polygon'>): boolean {
  return Array.isArray(r.inner_slab_polygon) && r.inner_slab_polygon.length >= 3;
}

export function innerSlabArea(r: Pick<RabRoom, 'inner_slab_polygon'>): number {
  if (!hasInnerSlab(r)) return 0;
  return polyArea(r.inner_slab_polygon!.map((d) => [d.x, d.y] as Pt));
}

/** Titik baru di tengah sisi ke-i (antara dot i dan i+1) dengan huruf berikutnya; urutan sisi dipertahankan. */
export function insertInnerDot(poly: InnerDot[], i: number): InnerDot[] {
  const a = poly[i];
  const b = poly[(i + 1) % poly.length];
  const dot: InnerDot = { k: nextDotLabel(poly.map((d) => d.k)), x: r3((a.x + b.x) / 2), y: r3((a.y + b.y) / 2) };
  const out = [...poly];
  out.splice(i + 1, 0, dot);
  return out;
}

/** Titik inner dak di dunia (translasi x/y ruangan). */
export function innerSlabWorld(r: RabRoom, rc: Rect): LabeledPt[] {
  return (r.inner_slab_polygon || []).map((d) => ({ label: d.k, x: r3(rc.x + d.x), y: r3(rc.y + d.y) }));
}

// ---------- Merge Ruang Ekstra ----------

/** Induk efektif (null bila tidak digabung atau induk tidak ada / bukan lantai yang sama). */
export function mergeParentOf(site: RabSiteModel, r: RabRoom): RabRoom | null {
  if (!r.merged_into_id || r.merged_into_id === r.id) return null;
  const p = site.rooms.find((x) => x.id === r.merged_into_id);
  if (!p || floorKey(p) !== floorKey(r) || p.merged_into_id) return null;
  return p;
}

export function mergedChildren(site: RabSiteModel, parent: RabRoom): RabRoom[] {
  return site.rooms.filter((x) => x.id !== parent.id && mergeParentOf(site, x)?.id === parent.id);
}

/** Luas gabungan induk + semua Ruang Ekstra yang digabung (luas kotak/poligon masing-masing). */
export function mergedTotalArea(site: RabSiteModel, parent: RabRoom, areaOf: (r: RabRoom) => number): number {
  return areaOf(parent) + mergedChildren(site, parent).reduce((a, c) => a + areaOf(c), 0);
}

// ---------- Pengurangan luas overlay ----------

/** Potong poligon cembung/sembarang terhadap kotak (Sutherland–Hodgman). */
function clipToRect(poly: Pt[], x0: number, y0: number, x1: number, y1: number): Pt[] {
  const edges: ((p: Pt) => boolean)[] = [(p) => p[0] >= x0, (p) => p[0] <= x1, (p) => p[1] >= y0, (p) => p[1] <= y1];
  const cut = (a: Pt, b: Pt, k: number): Pt => {
    if (k === 0) return [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])];
    if (k === 1) return [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])];
    if (k === 2) return [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0];
    return [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1];
  };
  let out = poly;
  for (let k = 0; k < 4 && out.length; k++) {
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const cur = inp[i];
      const prev = inp[(i + inp.length - 1) % inp.length];
      const ci = edges[k](cur);
      const pi = edges[k](prev);
      if (ci) {
        if (!pi) out.push(cut(prev, cur, k));
        out.push(cur);
      } else if (pi) out.push(cut(prev, cur, k));
    }
  }
  return out;
}

function boxOf(r: RabRoom, rc: Rect): { x0: number; y0: number; x1: number; y1: number } {
  if (isFreeRoom(r)) return bboxOf(roomPolyOf(r, rc));
  return { x0: rc.x, y0: rc.y, x1: rc.x + rc.w, y1: rc.y + rc.h };
}

const cache = new WeakMap<RabSiteModel, Map<string, number>>();

/**
 * Luas (m²) yang dikurangkan dari lantai/plafon ruangan karena tertimpa ruangan lain di lantai yang sama
 * (ruangan yang lebih besar dikurangi) atau tertimpa tangga. Tidak berlaku untuk objek di lantai atasnya.
 * Pasangan yang sudah di-Merge tidak saling mengurangi. Aktif hanya bila `gross_dims` (mode Notulen 01).
 */
export function overlayDeduction(site: RabSiteModel, room: RabRoom): number {
  if (!site.gross_dims) return 0;
  let m = cache.get(site);
  if (!m) {
    m = new Map();
    cache.set(site, m);
    const pos = layoutSite(site);
    const area = (r: RabRoom, rc: Rect) => {
      const b = boxOf(r, rc);
      return (b.x1 - b.x0) * (b.y1 - b.y0);
    };
    for (const a of site.rooms) {
      const ra = pos.get(a.id);
      if (!ra) continue;
      const ba = boxOf(a, ra);
      let ded = 0;
      for (const b of site.rooms) {
        if (b.id === a.id || floorKey(b) !== floorKey(a)) continue;
        if (mergeParentOf(site, a)?.id === b.id || mergeParentOf(site, b)?.id === a.id) continue;
        const rb = pos.get(b.id);
        if (!rb) continue;
        // Hanya ruangan yang lebih besar dikurangi oleh yang lebih kecil (sama besar: tidak ada yang dikurangi).
        if (!(area(a, ra) > area(b, rb) + 1e-6)) continue;
        const bb = boxOf(b, rb);
        const w = Math.min(ba.x1, bb.x1) - Math.max(ba.x0, bb.x0);
        const h = Math.min(ba.y1, bb.y1) - Math.max(ba.y0, bb.y0);
        if (w > 0.01 && h > 0.01) ded += w * h;
      }
      for (const st of stairsOn(site.stairs, floorKey(a))) {
        const g = stairGeometry(st);
        for (const fp of g.footprint) {
          const c = clipToRect(fp, ba.x0, ba.y0, ba.x1, ba.y1);
          if (c.length >= 3) ded += polyArea(c);
        }
      }
      m.set(a.id, r2(ded));
    }
  }
  return m.get(room.id) || 0;
}

// ---------- Void (lubang di dak) ----------

export interface RoomVoid {
  id: string;
  pts: InnerDot[];
}

/** Template void = seluas ruangan (A–D), relatif x/y ruangan. */
export function templateVoid(r: RabRoom, rc: Rect, id: string): RoomVoid {
  return { id, pts: defaultInnerPolygon(r, rc) };
}

export function hasVoids(r: Pick<RabRoom, 'voids'>): boolean {
  return Array.isArray(r.voids) && r.voids.some((v) => v.pts.length >= 3);
}

export function voidWorld(v: RoomVoid, rc: Rect): LabeledPt[] {
  return v.pts.map((d) => ({ label: d.k, x: r3(rc.x + d.x), y: r3(rc.y + d.y) }));
}

/** Total luas void ruangan (m2). */
export function roomVoidArea(r: Pick<RabRoom, 'voids'>): number {
  return (r.voids || []).reduce((a, v) => a + (v.pts.length >= 3 ? polyArea(v.pts.map((d) => [d.x, d.y] as Pt)) : 0), 0);
}

/** Titik (x,y) dunia ada di dalam salah satu void ruangan? */
export function voidContains(r: Pick<RabRoom, 'voids'>, rc: Rect | undefined, x: number, y: number): boolean {
  if (!rc || !hasVoids(r)) return false;
  return (r.voids || []).some((v) => v.pts.length >= 3 && pointInPoly(voidWorld(v, rc).map((q) => [q.x, q.y] as Pt), x, y));
}
