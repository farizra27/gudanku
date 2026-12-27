/**
 * DWG Notulen 01 Tahap 3: pengurangan luas overlay (ruangan / tangga), Merge Ruang Ekstra,
 * Vector Dots berlabel (A, B, C, ...) dan Dak Ruangan Dalam terpisah.
 *
 * Semua fungsi murni. Perilaku lama tidak berubah selama field baru (merged_into_id, inner_slab_polygon)
 * kosong dan `gross_dims` mati (pengurangan overlay hanya aktif di mode Notulen 01).
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { floorKey, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { interArea, polyArea, pointInPoly, polySideLen, type Pt } from './rabGeom';
import { isGrossDims } from './rabWallDefaults';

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

/** Poligon dak dalam bawaan = bentuk ruangan (huruf titiknya sama), dalam meter relatif x/y ruangan. */
export function defaultInnerPolygon(r: RabRoom, rc: Rect): InnerDot[] {
  return roomCornerDots(r, rc).map((q) => ({ k: q.label, x: r3(q.x - rc.x), y: r3(q.y - rc.y) }));
}

/** Dak ruangan ini sama persis dengan bentuk ruangannya (tanpa void)? */
export function innerIsRoom(r: RabRoom, rc: Rect): boolean {
  const a = r.inner_slab_polygon || [];
  const b = defaultInnerPolygon(r, rc);
  return a.length === b.length && b.every((p) => a.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.005));
}

/** Titik dak untuk diedit: bentuk yang tersimpan, atau bentuk ruangan bila belum pernah diubah. */
export function dakDots(r: RabRoom, rc: Rect): InnerDot[] {
  return hasInnerSlab(r) ? r.inner_slab_polygon! : defaultInnerPolygon(r, rc);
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
  return dakDots(r, rc).map((d) => ({ label: d.k, x: r3(rc.x + d.x), y: r3(rc.y + d.y) }));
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

const cache = new WeakMap<RabSiteModel, Map<string, number>>();

/**
 * Luas (m²) yang dikurangkan dari lantai/plafon ruangan karena tertimpa ruangan lain di lantai yang sama
 * (ruangan yang lebih besar dikurangi). Tangga tidak mengurangi luas (Notulen 02 E). Tidak berlaku untuk objek di lantai atasnya.
 * Pasangan yang sudah di-Merge tidak saling mengurangi. Aktif hanya bila `gross_dims` (mode Notulen 01).
 */
export function overlayDeduction(site: RabSiteModel, room: RabRoom): number {
  if (!isGrossDims(site)) return 0;
  let m = cache.get(site);
  if (!m) {
    m = new Map();
    cache.set(site, m);
    const pos = layoutSite(site);
    // 26 Des: bentuk asli ruangan, bukan kotak pembatasnya (ruangan bentuk L / miring dulu terpotong ruangan yang tidak ditimpanya).
    const shapes = site.rooms.flatMap((r) => {
      const rc = pos.get(r.id);
      if (!rc) return [];
      const poly = roomPolyOf(r, rc);
      return [{ r, poly, area: polyArea(poly) }];
    });
    for (const { r: a, poly: pa, area: aa } of shapes) {
      let ded = 0;
      for (const { r: b, poly: pb, area: ab } of shapes) {
        if (b.id === a.id || floorKey(b) !== floorKey(a)) continue;
        if (mergeParentOf(site, a)?.id === b.id || mergeParentOf(site, b)?.id === a.id) continue;
        // Hanya ruangan yang lebih besar dikurangi oleh yang lebih kecil (sama besar: tidak ada yang dikurangi).
        if (!(aa > ab + 1e-6)) continue;
        const cut = interArea(pa, pb);
        // Bersinggungan / selisih gambar di bawah 1 cm sepanjang dinding bukan tumpang tindih.
        if (cut > 0.05) ded += cut;
      }
      // DWG Notulen 02 (E): tangga TIDAK lagi mengurangi luas ruangan. Ruangan di bawah tangga
      // (mis. KM bawah tangga) tetap punya lantai & luas penuh.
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
