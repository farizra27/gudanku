/**
 * Update 22 Des: plafon 3D. Titik 0 Ceiling Clearance = tepat di bawah balok induk lantai itu; clearance c > 0 →
 * plafon digambar c m di bawah balok dan menutup balok dari bawah. Murni hitungan denah (tanpa three.js).
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { floorKey, floorsOf, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { floorWallH } from './rabElevation';
import { distToSeg, pointInPoly, type Pt } from './rabGeom';
import { hasInnerSlab } from './rabRoomExtras';
import { isRooftopRoom } from './rabRooftopIds';
import { stairGeometry, stairsOn } from './rabStairs';
import { parentCeiling } from './rabUniversal';

const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const signed = (p: Pt[]) => p.reduce((s, q, i) => s + q[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * q[1], 0) / 2;

/** Elevasi bawah balok induk (m) di ruangan r = titik 0 Ceiling Clearance. Area memakai tinggi Area sendiri. */
export function ceilingTopZ(site: RabSiteModel, r: RabRoom, base: Map<number, number>): number {
  const b = base.get(floorKey(r)) ?? 0;
  if (r.area) return b + (Number(r.peil) || 0) + (Number(r.height) > 0 ? Number(r.height) : 3);
  return b + floorWallH(site, floorKey(r));
}

/** Pecah poligon sederhana menjadi segitiga (ear clipping), semua berorientasi positif. */
export function triangulate(poly: Pt[]): Pt[][] {
  const p = poly.filter((q, i) => Math.hypot(q[0] - poly[(i + 1) % poly.length][0], q[1] - poly[(i + 1) % poly.length][1]) > 1e-6);
  if (p.length < 3) return [];
  if (signed(p) < 0) p.reverse();
  const out: Pt[][] = [];
  let guard = 0;
  while (p.length > 3 && guard++ < 500) {
    let cut = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length];
      const b = p[i];
      const c = p[(i + 1) % p.length];
      const k = cross(a, b, c);
      if (Math.abs(k) < 1e-9) {
        p.splice(i, 1);
        cut = true;
        break;
      }
      if (k < 0) continue;
      if (p.some((q) => q !== a && q !== b && q !== c && cross(a, b, q) > -1e-9 && cross(b, c, q) > -1e-9 && cross(c, a, q) > -1e-9)) continue;
      out.push([a, b, c]);
      p.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (p.length === 3 && cross(p[0], p[1], p[2]) > 1e-9) out.push([p[0], p[1], p[2]]);
  return out;
}

/** Potong poligon cembung dengan setengah bidang di kiri (keep = 1) / kanan (−1) garis A→B. */
function clip(poly: Pt[], A: Pt, B: Pt, keep: 1 | -1): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i];
    const Q = poly[(i + 1) % poly.length];
    const a = cross(A, B, P) * keep;
    const b = cross(A, B, Q) * keep;
    if (a >= 0) out.push(P);
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) {
      const t = a / (a - b);
      out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]);
    }
  }
  return out;
}

/** Selisih poligon-poligon cembung `list` − segitiga `hole` (hasil tetap cembung). */
function subtractTri(list: Pt[][], hole: Pt[]): Pt[][] {
  const out: Pt[][] = [];
  for (const p of list) {
    let rest = p;
    const parts: Pt[][] = [];
    for (let i = 0; i < 3 && rest.length >= 3; i++) {
      const A = hole[i];
      const B = hole[(i + 1) % 3];
      const o = clip(rest, A, B, -1);
      if (o.length >= 3 && Math.abs(signed(o)) > 1e-5) parts.push(o);
      rest = clip(rest, A, B, 1);
    }
    if (rest.length < 3 || Math.abs(signed(rest)) < 1e-5) out.push(p);
    else out.push(...parts);
  }
  return out;
}

export const subtractPolys = (poly: Pt[], holes: Pt[][]): Pt[][] => holes.flatMap(triangulate).reduce(subtractTri, triangulate(poly));

/** Potongan (cembung) A ∩ B. */
export const intersectPolys = (a: Pt[], b: Pt[]) => {
  const out = subtractPolys(a, [b]);
  return out.length ? subtractPolys(a, out) : subtractPolys(a, []);
};

/** Plafon Ceiling Clearance 0 di void rooftop digambar setipis ini di bawah balok induk (m) supaya mukanya tidak berimpit. */
export const CAP_GAP = 0.005;
const caps = new WeakMap<RabSiteModel, Map<number, Pt[][]>>();

/**
 * Void rooftop di atas lantai `floor` yang tidak menghilangkan plafon: void kuda-kuda & void biasa. Manhole dan void
 * tempat tangga naik tetap terbuka. Tinggi plafonnya mengikuti Ceiling Clearance (0 = tepat di bawah balok induk).
 */
export function roofCaps(site: RabSiteModel, floor: number): Pt[][] {
  if (!site.rooftop) return [];
  let m = caps.get(site);
  if (!m) caps.set(site, (m = new Map()));
  const hit = m.get(floor);
  if (hit) return hit;
  const up = floorsOf(site).find((x) => x > floor);
  const roofs = site.rooms.filter((r) => !r.view_hidden && isRooftopRoom(site, r) && r.voids?.length && (site.dak_lantai ? floorKey(r) === up : floorKey(r) === floor));
  const pos = roofs.length ? layoutSite(site) : new Map<string, Rect>();
  const steps = roofs.length ? stairsOn(site.stairs, floor).filter((s) => !s.view_only).flatMap((s) => stairGeometry(s).pieces.map((p) => p.poly)) : [];
  const mid = (q: Pt[]): Pt => [q.reduce((n, p) => n + p[0], 0) / q.length, q.reduce((n, p) => n + p[1], 0) / q.length];
  const out = roofs.flatMap((r) => {
    const rc = pos.get(r.id);
    return rc ? r.voids!.filter((v) => v.kind !== 'MANHOLE' && v.pts.length >= 3).map((v) => v.pts.map((q) => [rc.x + q.x, rc.y + q.y] as Pt)) : [];
  }).filter((v) => !steps.some((q) => q.length >= 3 && pointInPoly(v, ...mid(q))));
  m.set(floor, out);
  return out;
}

/** Bagian lantai atas yang tidak berdak: void ruangan + bagian ruangan di luar garis dak dalam. */
export function upperVoids(site: RabSiteModel, upper: RabRoom[], pos: Map<string, Rect>, voids: Pt[][]): Pt[][] {
  const out = [...voids];
  if (site.dak_lantai)
    for (const r of upper) {
      const rc = pos.get(r.id);
      if (!rc || !hasInnerSlab(r)) continue;
      out.push(...subtractPolys(roomPolyOf(r, rc), [r.inner_slab_polygon!.map((d) => [rc.x + d.x, rc.y + d.y] as Pt)]));
    }
  return out;
}

/**
 * Bagian ruangan terbuka (mis. teras yang digambar sebagai Ruangan) yang di atasnya tidak ada lantai: plafon dari Ceiling
 * Clearance universal tidak punya dak untuk digantungi, jadi tidak digambar di sana. Ruangan terbuka = punya sisi tanpa
 * dinding yang menghadap ke luar. Ruangan yang diputus dari induk atau diberi lampu/level plafon sendiri tetap berplafon.
 * `same` = ruangan selantai, `upper` = denah lantai tepat di atasnya; keduanya termasuk ruangan yang disembunyikan.
 */
export function bareCeilings(site: RabSiteModel, r: RabRoom, poly: Pt[], same: Pt[][], upper: Pt[][]): Pt[][] {
  if (!site.dak_lantai || !upper.length || parentCeiling(site, r) == null || r.ceil_levels?.length || r.lamps?.length || r.leds?.length) return [];
  const toOutside = poly.some((A, i) => {
    if (r.sides[i] !== 'TERBUKA') return false;
    const B = poly[(i + 1) % poly.length];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 0.3) return false;
    const m: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    const n: Pt = [(-(B[1] - A[1]) / L) * 0.2, ((B[0] - A[0]) / L) * 0.2];
    return ![1, -1].every((k) => same.some((q) => pointInPoly(q, m[0] + n[0] * k, m[1] + n[1] * k)));
  });
  if (!toOutside) return [];
  // Sisa sempit di tepi dak (selisih as/muka dinding) bukan bagian tanpa dak.
  const bare = subtractPolys(poly, upper);
  const area = bare.reduce((s, p) => s + Math.abs(signed(p)), 0);
  const full = Math.abs(signed(poly));
  if (area < Math.max(0.3, full * 0.05)) return [];
  return full - area < Math.max(0.3, full * 0.05) ? [poly] : bare;
}

/**
 * Bidang plafon satu ruangan: segitiga datar (orientasi positif = menghadap ke bawah di 3D) dan ruas tepi lubang yang
 * perlu ditutup bidang tegak. `nested` = ruangan lebih kecil di dalam ruangan ini (punya plafon sendiri).
 */
export function ceilingParts(room: Pt[], cuts: Pt[][], nested: Pt[][], t2: number): { tris: Pt[]; skirts: [Pt, Pt][] } {
  const near = nested.filter((n) => n.every(([x, y]) => pointInPoly(room, x, y) || room.some((a, i) => distToSeg([x, y], a, room[(i + 1) % room.length]) < 0.02)));
  const parts = subtractPolys(room, [...cuts, ...near]);
  const tri = parts.flatMap((p) => (signed(p) < 0 ? [...p].reverse() : p).slice(1, -1).map((_, i, a) => [p[0], a[i], p[i + 2]] as Pt[]));
  const skirts: [Pt, Pt][] = [];
  const inCeil = (x: number, y: number) => parts.some((p) => pointInPoly(p, x, y));
  const inNested = (x: number, y: number) => near.some((p) => pointInPoly(p, x, y));
  for (const p of parts)
    p.forEach((A, i) => {
      const B = p[(i + 1) % p.length];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 0.01) return;
      const n = Math.max(1, Math.ceil(L / 0.06));
      const nx = -(B[1] - A[1]) / L;
      const ny = (B[0] - A[0]) / L;
      let s0: number | null = null;
      const at = (k: number): Pt => [A[0] + ((B[0] - A[0]) * k) / n, A[1] + ((B[1] - A[1]) * k) / n];
      for (let k = 0; k <= n; k++) {
        const m = at(k + 0.5);
        const open =
          k < n &&
          !(inCeil(m[0] + nx * 0.012, m[1] + ny * 0.012) && inCeil(m[0] - nx * 0.012, m[1] - ny * 0.012)) &&
          !inNested(m[0] + nx * 0.012, m[1] + ny * 0.012) &&
          !inNested(m[0] - nx * 0.012, m[1] - ny * 0.012) &&
          room.every((a, j) => distToSeg(m, a, room[(j + 1) % room.length]) > t2 + 0.02);
        if (open && s0 == null) s0 = k;
        if (!open && s0 != null) {
          skirts.push([at(s0), at(k)]);
          s0 = null;
        }
      }
    });
  return { tris: tri.flat(), skirts };
}
