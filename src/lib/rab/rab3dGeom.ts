/**
 * Revisi 3D 17 Des: bantuan geometri murni untuk rab3d (tanpa three.js).
 * - Bidang miring lantai (kelandaian peil & keramik) → koefisien bidang z = a + gx·x + gy·y.
 * - Pelat dak diperlebar sampai sisi luar dinding di sisi luar bangunan.
 * - Langit-langit di bawah tangga (dinding di bawah tangga dipotong mengikuti bidang bawah tangga).
 */
import type { RabRoom, RabSiteModel, RabStair } from '@/types/rab';
import { lineParam, pointInPoly, sideFromTo, type LineO, type Pt } from './rabGeom';
import { peilAt } from './rabPeil';
import { finishT } from './rabFloorFinish';
import { stairGeometry } from './rabStairs';
import { soffitT } from './rabStairSoffit';

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Kuadrat terkecil: bidang dz = a + gx·x + gy·y lewat titik-titik (x, y, dz). null bila datar. */
export function fitPlane(pts: [number, number, number][]): [number, number, number] | null {
  if (pts.length < 3 || pts.every((p) => Math.abs(p[2]) < 1e-6)) return null;
  // Normal equations 3×3 (dengan pusat untuk kestabilan).
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const mz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  let sxz = 0;
  let syz = 0;
  for (const [x0, y0, z0] of pts) {
    const x = x0 - mx;
    const y = y0 - my;
    const z = z0 - mz;
    sxx += x * x;
    sxy += x * y;
    syy += y * y;
    sxz += x * z;
    syz += y * z;
  }
  const det = sxx * syy - sxy * sxy;
  if (Math.abs(det) < 1e-12) return null;
  const gx = (sxz * syy - syz * sxy) / det;
  const gy = (syz * sxx - sxz * sxy) / det;
  if (Math.abs(gx) < 1e-7 && Math.abs(gy) < 1e-7) return Math.abs(mz) > 1e-6 ? [mz, 0, 0] : null;
  return [mz - gx * mx - gy * my, gx, gy];
}

/** 1 di garis sisi `side`, 0 di titik sudut terjauh (dipakai kelandaian keramik). */
function sideT(poly: Pt[], side: number, x: number, y: number): number {
  const N = poly.length;
  if (N < 3) return 0;
  const [ia, ib] = sideFromTo(N, Math.max(0, Math.min(N - 1, Math.round(side))));
  const A = poly[ia];
  const B = poly[ib];
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  const dist = ([px, py]: Pt) => Math.abs((B[0] - A[0]) * (py - A[1]) - (B[1] - A[1]) * (px - A[0])) / len;
  const D = Math.max(...poly.map(dist));
  if (!(D > 1e-6)) return 0;
  return 1 - Math.max(0, Math.min(1, dist([x, y]) / D));
}

/**
 * Selisih tinggi muka lantai jadi di titik (x, y) terhadap muka datar (peil ruangan + tebal keramik penuh):
 * kelandaian peil (garasi menjorok ke jalan) + kelandaian keramik (kamar mandi ke floor drain).
 */
export function floorDz(site: RabSiteModel, r: RabRoom, roomPoly: Pt[], x: number, y: number, withFinish: boolean): number {
  let dz = 0;
  if (r.peil_slope) dz += peilAt(r, roomPoly, x, y) - n(r.peil);
  const s = r.floor_finish;
  if (withFinish && s && s.slope_side != null && n(s.slope_cm) > 0) {
    const fin = finishT(site, r);
    dz -= Math.min(fin, n(s.slope_cm) / 100) * sideT(roomPoly, s.slope_side, x, y);
  }
  return dz;
}

/** Bidang miring lantai ruangan (null bila datar). */
export function floorTilt(site: RabSiteModel, r: RabRoom, roomPoly: Pt[], withFinish: boolean): [number, number, number] | null {
  const hasPeilSlope = !!r.peil_slope && Math.abs(n(r.peil_slope.lip) - n(r.peil)) > 1e-6;
  const s = r.floor_finish;
  const hasFin = withFinish && !!s && s.slope_side != null && n(s.slope_cm) > 0;
  if (!hasPeilSlope && !hasFin) return null;
  return fitPlane(roomPoly.map(([x, y]) => [x, y, floorDz(site, r, roomPoly, x, y, withFinish)]));
}

export const tiltAt = (tl: [number, number, number] | null | undefined, x: number, y: number) => (tl ? tl[0] + tl[1] * x + tl[2] * y : 0);

/** Arah normal ke luar tiap sisi poligon (denah). */
function outward(poly: Pt[], i: number): Pt {
  const a = poly[i];
  const b = poly[(i + 1) % poly.length];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = -(b[1] - a[1]) / L;
  const ny = (b[0] - a[0]) / L;
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  return pointInPoly(poly, mx + nx * 0.01, my + ny * 0.01) ? [-nx, -ny] : [nx, ny];
}

/** Geser tiap sisi poligon ke luar sejauh d[i] (0 = tetap), titik sudut = potongan garis sisi berurutan. */
export function offsetPoly(poly: Pt[], d: number[]): Pt[] {
  const N = poly.length;
  if (N < 3 || d.every((x) => !(x > 0))) return poly;
  const lines = poly.map((a, i) => {
    const o = outward(poly, i);
    const b = poly[(i + 1) % N];
    return { p: [a[0] + o[0] * d[i], a[1] + o[1] * d[i]] as Pt, v: [b[0] - a[0], b[1] - a[1]] as Pt };
  });
  return poly.map((q, i) => {
    const L1 = lines[(i - 1 + N) % N];
    const L2 = lines[i];
    const den = L1.v[0] * L2.v[1] - L1.v[1] * L2.v[0];
    if (Math.abs(den) < 1e-9) return [q[0] + (L2.p[0] - poly[i][0]), q[1] + (L2.p[1] - poly[i][1])] as Pt;
    const t = ((L2.p[0] - L1.p[0]) * L2.v[1] - (L2.p[1] - L1.p[1]) * L2.v[0]) / den;
    return [L1.p[0] + L1.v[0] * t, L1.p[1] + L1.v[1] * t] as Pt;
  });
}

export interface WallLineLike {
  o: LineO;
  c: number;
  a: number;
  b: number;
  ang?: number;
}

/**
 * Pelat dak (lantai 2 ke atas & rooftop) sampai sisi luar dinding: sisi poligon yang di luarnya tidak ada ruangan
 * (lantai yang sama) dan berimpit dengan garis dinding (lantai ini atau di bawahnya) digeser keluar ½ tebal dinding.
 */
export function slabToOuterFace(poly: Pt[], others: Pt[][], walls: WallLineLike[], t2: number): Pt[] {
  const N = poly.length;
  const onWall = (x: number, y: number) =>
    walls.some((w) => {
      const p = lineParam(w.o, w.c, x, y, w.ang ?? (w.o === 'V' ? 90 : 0));
      return Math.abs(p.off) <= t2 + 0.03 && p.t >= w.a - 0.02 && p.t <= w.b + 0.02;
    });
  const d = poly.map((a, i) => {
    const b = poly[(i + 1) % N];
    const o = outward(poly, i);
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const outside = !others.some((pl) => pointInPoly(pl, mx + o[0] * 0.3, my + o[1] * 0.3));
    return outside && onWall(mx, my) ? t2 : 0;
  });
  return offsetPoly(poly, d);
}

/** Jarak titik ke tepi poligon. */
function edgeDist(poly: Pt[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const vx = b[0] - a[0];
    const vy = b[1] - a[1];
    const L2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / L2));
    best = Math.min(best, Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t));
  }
  return best;
}

export interface StairCeil {
  /** Ketinggian bidang bawah tangga di titik denah (relatif lantai tangga), atau null bila bukan di bawah tangga. */
  at: (x: number, y: number) => number | null;
}

/**
 * Bidang bawah tangga (soffit) lurus: tiap anak tangga ke-k (naik satu optrede) → bawah pelat miring
 * ≈ (k − 1)·R + u·R − t·√(1 + (R/G)²) (u = 0 di depan, 1 di belakang injakan); bordes = atas − t.
 * Titik harus di dalam tapak (≥ 1 cm dari tepi) supaya dinding di sepanjang tangga tidak ikut terpotong.
 */
export function stairCeil(st: RabStair, rise: number, edge = 0.01): StairCeil {
  const g = stairGeometry(st);
  const R = g.risers > 0 ? rise / g.risers : g.riser > 0 ? g.riser : 0.175;
  const t = soffitT(st);
  const pieces: { poly: Pt[]; f: (x: number, y: number) => number }[] = [];
  let k = 0;
  for (const p of g.pieces) {
    if (p.poly.length < 3) continue;
    k++;
    const zt = Math.min(rise - R, k * R);
    if (p.kind === 'BORDES') {
      pieces.push({ poly: p.poly, f: () => zt - t });
      continue;
    }
    if (p.kind === 'STEP' && p.poly.length === 4 && st.kind !== 'PUTAR') {
      const [FL, BL] = p.poly;
      const G = Math.max(0.01, Math.hypot(BL[0] - FL[0], BL[1] - FL[1]));
      const ux = (BL[0] - FL[0]) / G;
      const uy = (BL[1] - FL[1]) / G;
      const sk = Math.sqrt(1 + (R / G) ** 2);
      pieces.push({ poly: p.poly, f: (x, y) => zt - 2 * R + Math.max(0, Math.min(1, ((x - FL[0]) * ux + (y - FL[1]) * uy) / G)) * R - t * sk + R });
      continue;
    }
    pieces.push({ poly: p.poly, f: () => zt - R - t });
  }
  return {
    at: (x, y) => {
      let best: number | null = null;
      for (const p of pieces) {
        if (!pointInPoly(p.poly, x, y) || edgeDist(p.poly, x, y) < edge) continue;
        const z = Math.max(0, p.f(x, y));
        best = best == null ? z : Math.min(best, z);
      }
      return best;
    },
  };
}

/**
 * Potong atas satu potongan dinding [sa, sb] × [za, zb] oleh langit-langit `ceil(s)` (null = tanpa batas).
 * Hasil: daftar trapesium (s0, s1, zBawah, zAtas0, zAtas1).
 */
export function clipUnder(sa: number, sb: number, za: number, zb: number, ceil: (s: number) => number | null, step = 0.05): [number, number, number, number, number][] {
  const out: [number, number, number, number, number][] = [];
  const N = Math.max(1, Math.ceil((sb - sa) / step));
  const top = (s: number) => {
    const c = ceil(s);
    return c == null ? zb : Math.min(zb, c);
  };
  // Titik sampel; gabungkan ruas yang berderet lurus.
  const xs: number[] = [];
  for (let i = 0; i <= N; i++) xs.push(sa + ((sb - sa) * i) / N);
  const zs = xs.map(top);
  let i0 = 0;
  for (let i = 1; i <= N; i++) {
    const last = i === N;
    const lin = !last && (() => {
      const s0 = xs[i0];
      const s1 = xs[i + 1];
      const z0 = zs[i0];
      const z1 = zs[i + 1];
      const zi = z0 + ((z1 - z0) * (xs[i] - s0)) / (s1 - s0 || 1);
      return Math.abs(zi - zs[i]) < 0.004;
    })();
    if (lin) continue;
    if (Math.max(zs[i0], zs[i]) > za + 0.005) out.push([xs[i0], xs[i], za, Math.max(za, zs[i0]), Math.max(za, zs[i])]);
    i0 = i;
  }
  return out;
}

/** Elevasi ruangan dengan kelandaian: dipakai untuk penahan peil. */
export const roomHasLow = (r: RabRoom) => n(r.peil) < -1e-6 || (!!r.peil_slope && n(r.peil_slope.lip) < -1e-6);
