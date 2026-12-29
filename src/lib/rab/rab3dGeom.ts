/**
 * Revisi 3D 17 Des: bantuan geometri murni untuk rab3d (tanpa three.js).
 * - Bidang miring lantai (kelandaian peil & keramik) → koefisien bidang z = a + gx·x + gy·y.
 * - Pelat dak diperlebar sampai sisi luar dinding di sisi luar bangunan.
 * - Langit-langit di bawah tangga (dinding di bawah tangga dipotong mengikuti bidang bawah tangga).
 */
import { drainDz, drainFloor } from './rabDrain';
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
  if (withFinish && s?.drain_pct) {
    const g = drainFloor(site, r, roomPoly, finishT(site, r));
    if (g) return dz + drainDz(g, x, y);
  }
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

/** Seperti offsetPoly, tetapi tiap sisi boleh terbagi: spans[i] = potongan [dari, sampai, jarak keluar] di sepanjang sisi i. */
export function growPoly(poly: Pt[], spans: [number, number, number][][]): Pt[] {
  const segs = poly.flatMap((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) return [];
    const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const o = outward(poly, i);
    const at = (t: number, d: number): Pt => [a[0] + u[0] * t + o[0] * d, a[1] + u[1] * t + o[1] * d];
    const cuts = spans[i].filter((q) => q[1] - q[0] > 1e-6 && q[2] > 0).sort((p, q) => p[0] - q[0]);
    const out: { p: Pt; q: Pt; u: Pt }[] = [];
    let t = 0;
    for (const [s0, s1, d] of cuts) {
      if (s0 - t > 1e-6) out.push({ p: at(t, 0), q: at(s0, 0), u });
      out.push({ p: at(s0, d), q: at(s1, d), u });
      t = s1;
    }
    if (L - t > 1e-6) out.push({ p: at(t, 0), q: at(L, 0), u });
    return out;
  });
  const out: Pt[] = [];
  const push = (q: Pt) => {
    const l = out[out.length - 1];
    if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 1e-6) out.push(q);
  };
  segs.forEach((S, k) => {
    const P = segs[(k - 1 + segs.length) % segs.length];
    const den = P.u[0] * S.u[1] - P.u[1] * S.u[0];
    if (Math.abs(den) < 0.02) {
      // Segaris: anak tangga siku antara dua jarak yang berbeda.
      push(P.q);
      push(S.p);
      return;
    }
    const t = ((S.p[0] - P.p[0]) * S.u[1] - (S.p[1] - P.p[1]) * S.u[0]) / den;
    push([P.p[0] + P.u[0] * t, P.p[1] + P.u[1] * t]);
  });
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-6) out.pop();
  return out;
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

export interface StairCeil {
  /** Ketinggian bidang bawah tangga di titik denah (relatif lantai tangga), atau null bila bukan di bawah tangga. */
  at: (x: number, y: number) => number | null;
  /** Titik di dalam tapak tangga (gabungan semua anak tangga & bordes), minimal `margin` m dari tepi LUAR tangga. */
  inside: (x: number, y: number, margin?: number) => boolean;
  /** Titik tengah anak tangga pertama (penentu ruangan tempat tangga berdiri). */
  foot: Pt | null;
  /** Anak tangga/bordes: tapak + tinggi muka atasnya. */
  treads: { poly: Pt[]; z: number }[];
}

const RING16: Pt[] = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)] as Pt);

/**
 * Bidang bawah tangga (soffit) lurus: tiap anak tangga ke-k (naik satu optrede) → bawah pelat miring
 * ≈ (k − 1)·R + u·R − t·√(1 + (R/G)²) (u = 0 di depan, 1 di belakang injakan); bordes = atas − t.
 *
 * Update 22 Des: jarak ke tepi dihitung dari tepi LUAR gabungan anak tangga. Sebelumnya dihitung per anak tangga, jadi
 * dinding & kolom di dekat sambungan antar anak tangga lolos dari pemotongan dan menembus tangga.
 */
export function stairCeil(st: RabStair, rise: number): StairCeil {
  const g = stairGeometry(st);
  const R = g.risers > 0 ? rise / g.risers : g.riser > 0 ? g.riser : 0.175;
  const t = soffitT(st);
  const pieces: { poly: Pt[]; z: number; f: (x: number, y: number) => number }[] = [];
  for (const p of g.pieces) {
    if (p.poly.length < 3) continue;
    const zt = Math.min(rise - R, p.lv * R);
    if (p.kind === 'BORDES') {
      pieces.push({ poly: p.poly, z: zt, f: () => zt - t });
      continue;
    }
    if (p.kind === 'STEP' && p.poly.length === 4 && st.kind !== 'PUTAR') {
      const [FL, BL] = p.poly;
      const G = Math.max(0.01, Math.hypot(BL[0] - FL[0], BL[1] - FL[1]));
      const ux = (BL[0] - FL[0]) / G;
      const uy = (BL[1] - FL[1]) / G;
      const sk = Math.sqrt(1 + (R / G) ** 2);
      pieces.push({ poly: p.poly, z: zt, f: (x, y) => zt - 2 * R + Math.max(0, Math.min(1, ((x - FL[0]) * ux + (y - FL[1]) * uy) / G)) * R - t * sk + R });
      continue;
    }
    pieces.push({ poly: p.poly, z: zt, f: () => zt - R - t });
  }
  // Kotak seluruh tangga (+4 mm untuk titik uji di sekitarnya): kebanyakan dinding jauh dari tangga.
  const xs = pieces.flatMap((p) => p.poly.map((q) => q[0]));
  const ys = pieces.flatMap((p) => p.poly.map((q) => q[1]));
  const [bx0, bx1, by0, by1] = [Math.min(...xs) - 0.004, Math.max(...xs) + 0.004, Math.min(...ys) - 0.004, Math.max(...ys) + 0.004];
  const far = (x: number, y: number) => x < bx0 || x > bx1 || y < by0 || y > by1;
  const has = (x: number, y: number) => pieces.some((p) => pointInPoly(p.poly, x, y));
  // Titik tepat di garis sambungan dua anak tangga: coba 4 titik ±3 mm di sekitarnya.
  const near = (x: number, y: number) => !far(x, y) && (has(x, y) || has(x + 0.003, y + 0.002) || has(x - 0.003, y - 0.002) || has(x + 0.002, y - 0.003) || has(x - 0.002, y + 0.003));
  const p0 = pieces[0]?.poly;
  return {
    foot: p0 ? [p0.reduce((a, q) => a + q[0], 0) / p0.length, p0.reduce((a, q) => a + q[1], 0) / p0.length] : null,
    treads: pieces.map((p) => ({ poly: p.poly, z: p.z })),
    inside: (x, y, margin = 0) => near(x, y) && (margin <= 0 || RING16.every(([cx, cy]) => near(x + cx * margin, y + cy * margin))),
    at: (x, y) => {
      if (far(x, y)) return null;
      let best: number | null = null;
      for (const [dx, dy] of [[0, 0], [0.003, 0.002], [-0.003, -0.002], [0.002, -0.003], [-0.002, 0.003]])
        for (const p of pieces) {
          if (!pointInPoly(p.poly, x + dx, y + dy)) continue;
          const z = Math.max(0, p.f(x + dx, y + dy));
          best = best == null ? z : Math.min(best, z);
        }
      return best;
    },
  };
}

/**
 * Update 22 Des: batas atas dinding (as q, normal n, ½ tebal t2) di bawah tangga; null = dinding tidak dipotong.
 * - Kedua muka dinding di dalam tapak tangga → dipotong di bidang bawah tangga.
 * - Hanya satu muka (dinding di tepi tangga): dipotong bila sisi seberangnya ruangan tempat tangga itu berdiri (dinding
 *   ruangan di bawah tangga, mis. kamar mandi). Dinding pembatas ruangan tangga / bangunan tetap penuh: tangga menempel.
 */
export function wallUnderStair(c: StairCeil, q: Pt, n: Pt, t2: number, isHost: (p: Pt) => boolean): number | null {
  const at = (d: number): Pt => [q[0] + n[0] * d, q[1] + n[1] * d];
  const zOf = (ds: number[]) => {
    let z: number | null = null;
    for (const d of ds) {
      const v = c.at(...at(d));
      if (v != null) z = z == null ? v : Math.min(z, v);
    }
    return z;
  };
  const e = t2 - 0.005;
  const a = c.inside(...at(e));
  const b = c.inside(...at(-e));
  if (!a && !b) return null;
  if (a && b) return zOf([e, 0, -e]);
  return isHost(at(a ? -(t2 + 0.12) : t2 + 0.12)) ? zOf([e, 0, -e]) : null;
}

/** Update 22 Des: batas atas kolom (pusat q, setengah sisi hw × hl) di bawah tangga; null = tidak dipotong. */
export function columnUnderStair(c: StairCeil, q: Pt, hw: number, hl: number, isHost: (p: Pt) => boolean): number | null {
  if (!c.inside(q[0], q[1])) return null;
  const r = Math.max(hw, hl) + 0.12;
  if (!RING16.every(([cx, cy]) => c.inside(q[0] + cx * r, q[1] + cy * r) || isHost([q[0] + cx * r, q[1] + cy * r]))) return null;
  let z: number | null = null;
  for (const sx of [-1, 0, 1])
    for (const sy of [-1, 0, 1]) {
      const v = c.at(q[0] + sx * hw, q[1] + sy * hl);
      if (v != null) z = z == null ? v : Math.min(z, v);
    }
  return z;
}

/**
 * Potong atas satu potongan dinding [sa, sb] × [za, zb] oleh langit-langit `ceil(s)` (null = tanpa batas).
 * Hasil: daftar trapesium (s0, s1, zBawah, zAtas0, zAtas1).
 */
export function clipUnder(sa: number, sb: number, za: number, zb: number, ceil: (s: number) => number | null, step = 0.02): [number, number, number, number, number][] {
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

/** Muka jadi lantai ruangan atau Area (carport, teras) di satu titik; null = di luar keduanya (muka tanah). */
export function coverZ(site: RabSiteModel, polyOf: (r: RabRoom) => Pt[] | null, base: Map<number, number>, floor: number, x: number, y: number): number | null {
  const at = (area: boolean) => {
    for (const r of site.rooms) {
      if ((r.floor ?? 1) !== floor || !!r.area !== area) continue;
      const poly = polyOf(r);
      if (!poly || !pointInPoly(poly, x, y)) continue;
      const fin = finishT(site, r);
      return (base.get(floor) ?? 0) + n(r.peil) + fin + floorDz(site, r, poly, x, y, fin > 0);
    }
    return null;
  };
  return at(false) ?? at(true);
}
