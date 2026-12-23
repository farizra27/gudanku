/**
 * Update 22 Des malam: bentuk dinding per sisi ruangan (diedit di 3D lewat dots). Titik disimpan sebagai pecahan
 * [sepanjang sisi 0..1, tinggi 0..1] supaya tetap pas saat ukuran ruangan berubah. Batasnya bidang dinding itu sendiri:
 * tidak bisa lebih panjang dari sisi ruangan atau lebih tinggi dari dinding, tetapi boleh ditarik turun di bawah lantai
 * (tinggi negatif) sampai muka tanah.
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { polyArea, sideFromTo, type Pt } from './rabGeom';
import { floorKey, layoutSite, roomPolyOf, type Rect } from './rabPlan';

export type WallShapePts = [number, number][];
export const WALL_RECT: WallShapePts = [[0, 0], [1, 0], [1, 1], [0, 1]];
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Tinggi dinding penuh sisi ke-i (m). */
export const wallSideH = (r: RabRoom, i: number): number => (r.side_h?.[i] != null && n(r.side_h[i]) >= 0 ? n(r.side_h[i]) : n(r.height));

/** Tinggi dinding sisi ke-i (m) di pecahan panjang `u` (0..1), mengikuti bentuk dinding yang diedit. */
export function wallTopAt(r: RabRoom, i: number, u: number): number {
  const s = wallShapeOf(r, i);
  if (!s) return wallSideH(r, i);
  const x = Math.max(0.002, Math.min(0.998, u));
  const zs = s.flatMap(([a, z], k) => {
    const [b, w] = s[(k + 1) % s.length];
    return a > x !== b > x ? [z + ((w - z) * (x - a)) / (b - a)] : [];
  });
  return Math.max(0, ...zs) * wallSideH(r, i);
}

export const wallShapeOf = (r: RabRoom, i: number): WallShapePts | null => {
  const s = r.wall_shape?.[i];
  return s && s.length >= 3 ? s : null;
};

/** Potong poligon di antara dua garis tegak s = a..b (Sutherland–Hodgman). */
export function clipStrip(P: Pt[], a: number, b: number): Pt[] {
  const cut = (Q: Pt[], x: number, keepRight: boolean) => {
    const inn = (p: Pt) => (keepRight ? p[0] >= x : p[0] <= x);
    return Q.flatMap((p, i): Pt[] => {
      const q = Q[(i + 1) % Q.length];
      const t = (x - p[0]) / (q[0] - p[0] || 1e-9);
      const m: Pt = [x, p[1] + (q[1] - p[1]) * t];
      return inn(p) ? (inn(q) ? [q] : [m]) : inn(q) ? [m, q] : [];
    });
  };
  const L = cut(P, a, true);
  return L.length < 3 ? [] : cut(L, b, false);
}

/** Luas dinding sisi ke-i (m², satu muka) di luar bagian terbuka `open` (m sepanjang sisi). */
export function wallShapeArea(shape: WallShapePts, L: number, H: number, open: [number, number][] = []): number {
  const all = Math.abs(polyArea(shape as Pt[]));
  const gone = open.reduce((a, [x, y]) => {
    const Q = L > 0 ? clipStrip(shape as Pt[], x / L, y / L) : [];
    return a + (Q.length >= 3 ? Math.abs(polyArea(Q)) : 0);
  }, 0);
  return Math.max(0, all - gone) * L * H;
}

const crosses = (a: Pt, b: Pt, c: Pt, d: Pt) => {
  const s = (p: Pt, q: Pt, r: Pt) => Math.sign(Math.round(((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) * 1e9));
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
};

export function wallShapeError(P: WallShapePts): string | null {
  if (P.length < 3) return 'Dinding minimal 3 dots.';
  for (let i = 0; i < P.length; i++)
    for (let j = i + 1; j < P.length; j++) if (crosses(P[i], P[(i + 1) % P.length], P[j], P[(j + 1) % P.length])) return 'Sisi dinding tidak boleh bersilangan.';
  if (Math.abs(polyArea(P as Pt[])) < 0.01) return 'Dinding terlalu kecil.';
  return null;
}

/** Batasi titik ke bidang dinding: 0..1 sepanjang sisi, puncak dinding, dan paling bawah `minZ` (pecahan, ≤ 0). */
export const clampWallPt = (p: Pt, minZ: number): Pt => [r4(Math.max(0, Math.min(1, p[0]))), r4(Math.max(Math.min(0, minZ), Math.min(1, p[1])))];

const isRect = (P: WallShapePts) => P.length === 4 && WALL_RECT.every((q) => P.some((p) => Math.abs(p[0] - q[0]) < 0.002 && Math.abs(p[1] - q[1]) < 0.002));

const putShape = (r: RabRoom, side: number, s: WallShapePts | null): RabRoom => {
  const next = { ...(r.wall_shape || {}) };
  if (s) next[side] = s;
  else delete next[side];
  return { ...r, wall_shape: Object.keys(next).length ? next : undefined };
};

/** Simpan bentuk dinding (null = kembali utuh). Dinding bersama ruangan sebelah yang sama persis ikut berubah. */
export function setWallShape(site: RabSiteModel, roomId: string, side: number, shape: WallShapePts | null, pos: Map<string, Rect> = layoutSite(site)): RabSiteModel {
  const r0 = site.rooms.find((r) => r.id === roomId);
  const rc0 = pos.get(roomId);
  if (!r0 || !rc0) return site;
  const s = shape && !isRect(shape) ? shape.map((p) => [r4(p[0]), r4(p[1])] as [number, number]) : null;
  const P0 = roomPolyOf(r0, rc0);
  const [a0, b0] = sideFromTo(P0.length, side).map((k) => P0[k]);
  const near = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05;
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      if (r.id === roomId) return putShape(r, side, s);
      const rc = pos.get(r.id);
      if (!rc || floorKey(r) !== floorKey(r0) || r.area) return r;
      const P = roomPolyOf(r, rc);
      for (let i = 0; i < P.length; i++) {
        const [a, b] = sideFromTo(P.length, i).map((k) => P[k]);
        if (near(a, a0) && near(b, b0)) return putShape(r, i, s);
        if (near(a, b0) && near(b, a0)) return putShape(r, i, s && flipShape(s));
      }
      return r;
    }),
  };
}

export const flipShape = (s: WallShapePts): WallShapePts => s.map((p) => [r4(1 - p[0]), p[1]] as [number, number]).reverse();

/** Sudut baru di sisi i pada pecahan t: bentuk dinding dibelah dua. */
export function splitShapes(ws: RabRoom['wall_shape'], i: number, t: number): RabRoom['wall_shape'] {
  if (!ws) return undefined;
  const out: NonNullable<RabRoom['wall_shape']> = {};
  for (const [k, s] of Object.entries(ws)) {
    const j = Number(k);
    if (!s) continue;
    if (j !== i) out[j > i ? j + 1 : j] = s;
    else
      for (const [side, a, b] of [[i, 0, t], [i + 1, t, 1]] as const) {
        const Q = clipStrip(s as Pt[], a, b).map((p) => [r4((p[0] - a) / (b - a)), r4(p[1])] as [number, number]);
        const U = Q.filter((p, m) => Math.hypot(p[0] - Q[(m + 1) % Q.length][0], p[1] - Q[(m + 1) % Q.length][1]) > 1e-3);
        if (!wallShapeError(U) && !isRect(U)) out[side] = U;
      }
  }
  return Object.keys(out).length ? out : undefined;
}

/** Ganti nomor sisi; `to` null = bentuk sisi itu dilepas (dinding utuh lagi). */
export function mapShapes(ws: RabRoom['wall_shape'], to: (i: number) => { side: number; flip: boolean } | null): RabRoom['wall_shape'] {
  if (!ws) return undefined;
  const out: NonNullable<RabRoom['wall_shape']> = {};
  for (const [k, s] of Object.entries(ws)) {
    const m = to(Number(k));
    if (m && s) out[m.side] = m.flip ? flipShape(s) : s;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Bentuk dinding di garis denah: rentang a..b (m), titik [posisi garis, tinggi m]. */
export interface LineShape {
  a: number;
  b: number;
  pts: Pt[];
}

/**
 * Potongan dinding persegi [sa, sb, za, zb] dipotong bentuk → trapesium [s0, s1, bawah0, bawah1, atas0, atas1].
 * Di luar rentang bentuk, titik ujung terdekat yang dipakai (perpanjangan ½ tebal di sudut).
 */
export function clipPiece(piece: [number, number, number, number], shapes: LineShape[], ends: [number, number]): [number, number, number, number, number, number][] {
  const [sa, sb, za, zb] = piece;
  const out: [number, number, number, number, number, number][] = [];
  const marks = new Set<number>([sa, sb]);
  for (const sh of shapes) for (const v of [sh.a, sh.b]) if (v > sa && v < sb && v > ends[0] + 0.005 && v < ends[1] - 0.005) marks.add(v);
  const xs = [...marks].sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) {
    const [x0, x1] = [xs[i], xs[i + 1]];
    if (x1 - x0 < 0.002) continue;
    const mid = Math.max(ends[0] + 0.001, Math.min(ends[1] - 0.001, (x0 + x1) / 2));
    const sh = shapes.find((q) => mid >= q.a && mid <= q.b);
    if (!sh) {
      const lo = Math.max(0, za);
      if (zb - lo > 0.002) out.push([x0, x1, lo, lo, zb, zb]);
      continue;
    }
    const N = sh.pts.length;
    // Tepi bentuk di ujung dinding diteruskan sampai ujung perpanjangan sudut.
    const P = sh.pts.map((p): Pt => [Math.abs(p[0] - sh.a) < 0.002 && x0 < sh.a ? x0 : Math.abs(p[0] - sh.b) < 0.002 && x1 > sh.b ? x1 : p[0], p[1]]);
    const cuts = new Set<number>([x0, x1]);
    const put = (v: number) => v > x0 + 0.001 && v < x1 - 0.001 && cuts.add(v);
    for (let k = 0; k < N; k++) {
      const [p, q] = [P[k], P[(k + 1) % N]];
      put(p[0]);
      for (const z of [za, zb]) if ((p[1] - z) * (q[1] - z) < 0) put(p[0] + ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]));
    }
    const cs = [...cuts].sort((a, b) => a - b);
    for (let k = 0; k + 1 < cs.length; k++) {
      const [c0, c1] = [cs[k], cs[k + 1]];
      if (c1 - c0 < 0.002) continue;
      const m = (c0 + c1) / 2;
      const at = (e: [Pt, Pt], x: number) => e[0][1] + ((e[1][1] - e[0][1]) * (x - e[0][0])) / (e[1][0] - e[0][0]);
      const ed = P.map((p, j): [Pt, Pt] => [p, P[(j + 1) % N]])
        .filter(([p, q]) => (p[0] < m && q[0] > m) || (q[0] < m && p[0] > m))
        .sort((e, g) => at(e, m) - at(g, m));
      for (let j = 0; j + 1 < ed.length; j += 2) {
        const c = (v: number) => Math.max(za, Math.min(zb, v));
        const [b0, b1, t0, t1] = [c(at(ed[j], c0)), c(at(ed[j], c1)), c(at(ed[j + 1], c0)), c(at(ed[j + 1], c1))];
        if (Math.max(t0 - b0, t1 - b1) > 0.003) out.push([c0, c1, b0, b1, t0, t1]);
      }
    }
  }
  return out;
}
