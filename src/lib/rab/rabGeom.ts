/**
 * RaB.Ku Tahap 3: geometri ruangan yang diputar (rotasi 360° per ruangan) dan ruangan bersisi miring
 * (poligon 4 titik sudut hasil drag vertex).
 *
 * Ruangan kotak tanpa putaran tetap memakai jalur lama (Rect + edgesOf) sehingga denah lama tidak berubah.
 *
 * Konvensi poligon lokal (meter, relatif terhadap x/y ruangan, sebelum diputar), 4 titik P0..P3:
 *   kotak L × P → P0 (0,P) · P1 (L,P) · P2 (L,0) · P3 (0,0)
 * Sisi ke-i (sama dengan `sides`): 0 depan P0–P1, 1 kanan P1–P2, 2 belakang P2–P3, 3 kiri P3–P0.
 * Jarak relatif di sisi (open_segments, offset pintu/jendela) diukur dari titik awal yang sama dengan
 * kotak lama: depan dari P0, kanan dari P2, belakang dari P3, kiri dari P3.
 *
 * Putaran (derajat, searah jarum jam di layar) berporos di tengah kotak pembatas poligon lokal.
 */
import type { RabRoom } from '@/types/rab';

export type Pt = [number, number];
export type LineO = 'H' | 'V' | 'D';

export interface RectLike {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Sisi ruangan dalam koordinat dunia. o = H mendatar, V tegak, D miring (ang = arah garis 0..180°). */
export interface GEdge {
  side: number;
  o: LineO;
  /** H: y garis · V: x garis · D: jarak garis dari titik (0,0) sepanjang normal. */
  c: number;
  /** Rentang parameter sepanjang garis (a < b). H: x · V: y · D: proyeksi ke arah garis. */
  a: number;
  b: number;
  /** Arah garis (derajat). H = 0, V = 90. */
  ang: number;
  /** true bila titik awal sisi (acuan jarak relatif) berada di ujung b. */
  rev: boolean;
  /** Titik awal & akhir sisi (dunia). */
  p0: Pt;
  p1: Pt;
}

const n = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function normRot(v: unknown): number {
  const d = Number(v);
  if (!Number.isFinite(d)) return 0;
  const m = ((d % 360) + 360) % 360;
  return Math.abs(m) < 1e-6 || Math.abs(m - 360) < 1e-6 ? 0 : Math.round(m * 1000) / 1000;
}

/** Poligon bebas valid (4 titik angka)? */
export function hasPoly(r: Pick<RabRoom, 'poly'>): boolean {
  return Array.isArray(r.poly) && r.poly.length >= 3 && r.poly.every((p) => Array.isArray(p) && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])));
}

/** Ruangan memakai geometri bebas (diputar atau bersisi miring)? */
export function isFreeRoom(r: Pick<RabRoom, 'poly' | 'rot'>): boolean {
  return hasPoly(r) || normRot(r.rot) !== 0;
}

/** Poligon lokal P0..P3 (lihat konvensi di atas). */
export function localPoly(r: Pick<RabRoom, 'poly' | 'width' | 'length'>, w = n(r.width) || 1, h = n(r.length) || 1): Pt[] {
  if (hasPoly(r)) return r.poly!.map((p) => [Number(p[0]), Number(p[1])] as Pt);
  return [
    [0, h],
    [w, h],
    [w, 0],
    [0, 0],
  ];
}

export function bboxOf(pts: Pt[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

export function rotatePt([x, y]: Pt, deg: number, [cx, cy]: Pt = [0, 0]): Pt {
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const dx = x - cx;
  const dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

/** Poros putar lokal = tengah kotak pembatas poligon lokal. */
function pivotOf(lp: Pt[]): Pt {
  const b = bboxOf(lp);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

/** Titik sudut ruangan di koordinat dunia (P0..P3). */
export function roomWorldPoly(r: Pick<RabRoom, 'poly' | 'rot' | 'width' | 'length'>, rc: RectLike): Pt[] {
  const lp = localPoly(r, rc.w, rc.h);
  const rot = normRot(r.rot);
  const pv = pivotOf(lp);
  return lp.map((p) => {
    const q = rot ? rotatePt(p, rot, pv) : p;
    return [r4(q[0] + rc.x), r4(q[1] + rc.y)] as Pt;
  });
}

/**
 * Kebalikan roomWorldPoly: dari 4 titik dunia + putaran, hitung poligon lokal (dinormalkan ke 0,0),
 * posisi x/y, serta lebar/panjang (kotak pembatas lokal).
 */
export function fromWorldPoly(world: Pt[], rotDeg: number): { poly: Pt[]; x: number; y: number; width: number; length: number } {
  const rot = normRot(rotDeg);
  const l2 = world.map((p) => (rot ? rotatePt(p, -rot) : p));
  const b = bboxOf(l2);
  const poly = l2.map(([x, y]) => [r3(x - b.x0), r3(y - b.y0)] as Pt);
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  const cLocal: Pt = [w / 2, h / 2];
  // world = R(rot)(L - c) + c + xy, dengan L = l2 - m  →  xy = R(rot)(m + c) - c
  const mc = rotatePt([b.x0 + cLocal[0], b.y0 + cLocal[1]], rot);
  return { poly, x: r3(mc[0] - cLocal[0]), y: r3(mc[1] - cLocal[1]), width: r3(w), length: r3(h) };
}

/** Luas poligon (rumus shoelace). */
export function polyArea(pts: Pt[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

export function centroidOf(pts: Pt[]): Pt {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    const f = x1 * y2 - x2 * y1;
    a += f;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const s = pts.reduce((p, q) => [p[0] + q[0], p[1] + q[1]] as Pt, [0, 0] as Pt);
    return [s[0] / pts.length, s[1] / pts.length];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

/** Titik awal & akhir sisi ke-i (sesuai acuan jarak relatif kotak lama). */
const SIDE_FROM_TO: [number, number][] = [
  [0, 1],
  [2, 1],
  [3, 2],
  [3, 0],
];

/**
 * Titik awal & akhir sisi ke-i untuk poligon N titik. N = 4 memakai acuan lama (SIDE_FROM_TO);
 * Notulen 02 T3b: N ≠ 4 (ruangan banyak sisi) → sisi i = Pi → P(i+1), diukur dari Pi.
 */
export function sideFromTo(N: number, i: number): [number, number] {
  if (N === 4) return SIDE_FROM_TO[i] ?? [i, (i + 1) % 4];
  return [i, (i + 1) % N];
}

/** Jumlah sisi ruangan (4 untuk kotak / poligon 4 titik). */
export function sideCount(r: Pick<RabRoom, 'poly'>): number {
  return hasPoly(r) ? r.poly!.length : 4;
}

/** Panjang sisi ke-i poligon lokal ruangan bebas. */
export function polySideLen(r: Pick<RabRoom, 'poly' | 'width' | 'length'>, i: number): number {
  const lp = localPoly(r);
  const [s, e] = sideFromTo(lp.length, i);
  return Math.hypot(lp[e][0] - lp[s][0], lp[e][1] - lp[s][1]);
}

/** Luas lantai ruangan: shoelace untuk poligon bebas, P × L untuk kotak. */
export function roomArea(r: Pick<RabRoom, 'poly' | 'width' | 'length'>): number {
  if (hasPoly(r)) return polyArea(localPoly(r));
  return n(r.length) * n(r.width);
}

// ---------- Garis umum (H/V/D) ----------

const dirOf = (ang: number): Pt => {
  const t = (ang * Math.PI) / 180;
  return [Math.cos(t), Math.sin(t)];
};

/** Titik di garis (o, c, ang) pada parameter t, digeser `off` sepanjang normal (H: +y, V: +x, D: normal kiri). */
export function linePoint(o: LineO, c: number, t: number, ang = o === 'V' ? 90 : 0, off = 0): Pt {
  if (o === 'H') return [t, c + off];
  if (o === 'V') return [c + off, t];
  const [dx, dy] = dirOf(ang);
  const cc = c + off;
  return [t * dx - cc * dy, t * dy + cc * dx];
}

/** Parameter t dan jarak tegak lurus titik (x, y) terhadap garis. */
export function lineParam(o: LineO, c: number, x: number, y: number, ang = o === 'V' ? 90 : 0): { t: number; off: number } {
  if (o === 'H') return { t: x, off: y - c };
  if (o === 'V') return { t: y, off: x - c };
  const [dx, dy] = dirOf(ang);
  return { t: x * dx + y * dy, off: -x * dy + y * dx - c };
}

/** Kunci garis untuk mengelompokkan sisi-sisi segaris. */
export function lineKey(o: LineO, c: number, ang = 0): string {
  return o === 'D' ? `D:${Math.round(ang * 10)}:${Math.round(c * 100)}` : `${o}:${Math.round(c * 100)}`;
}

/** Garis sejajar (searah)? */
export function sameDir(o1: LineO, a1: number, o2: LineO, a2: number): boolean {
  if (o1 !== 'D' && o2 !== 'D') return o1 === o2;
  const d = Math.abs((((a1 - a2) % 180) + 180) % 180);
  return d < 0.05 || d > 179.95;
}

/** Garis dari titik S ke E. */
export function edgeFromPts(side: number, S: Pt, E: Pt): GEdge {
  const ex = E[0] - S[0];
  const ey = E[1] - S[1];
  const len = Math.hypot(ex, ey) || 1;
  if (Math.abs(ey) / len < 1e-5) {
    const c = r4((S[1] + E[1]) / 2);
    return { side, o: 'H', c, a: Math.min(S[0], E[0]), b: Math.max(S[0], E[0]), ang: 0, rev: S[0] > E[0], p0: S, p1: E };
  }
  if (Math.abs(ex) / len < 1e-5) {
    const c = r4((S[0] + E[0]) / 2);
    return { side, o: 'V', c, a: Math.min(S[1], E[1]), b: Math.max(S[1], E[1]), ang: 90, rev: S[1] > E[1], p0: S, p1: E };
  }
  let ang = (Math.atan2(ey, ex) * 180) / Math.PI;
  ang = ((ang % 180) + 180) % 180;
  ang = Math.round(ang * 1000) / 1000;
  const ps = lineParam('D', 0, S[0], S[1], ang);
  const pe = lineParam('D', 0, E[0], E[1], ang);
  const c = r4((ps.off + pe.off) / 2);
  return { side, o: 'D', c, a: r4(Math.min(ps.t, pe.t)), b: r4(Math.max(ps.t, pe.t)), ang, rev: ps.t > pe.t, p0: S, p1: E };
}

/** Sisi-sisi ruangan bebas dalam koordinat dunia. */
export function freeRoomEdges(r: Pick<RabRoom, 'poly' | 'rot' | 'width' | 'length'>, rc: RectLike): GEdge[] {
  const W = roomWorldPoly(r, rc);
  return W.map((_, i) => {
    const [s, e] = sideFromTo(W.length, i);
    return edgeFromPts(i, W[s], W[e]);
  });
}

/** Rentang relatif (dari titik awal sisi) → rentang parameter garis dunia. */
export function relToWorld(e: Pick<GEdge, 'a' | 'b' | 'rev'>, [ra, rb]: [number, number]): [number, number] {
  return e.rev ? [e.b - rb, e.b - ra] : [e.a + ra, e.a + rb];
}

/** Rentang parameter garis dunia → rentang relatif (dari titik awal sisi). */
export function worldToRel(e: Pick<GEdge, 'a' | 'b' | 'rev'>, [wa, wb]: [number, number]): [number, number] {
  return e.rev ? [e.b - wb, e.b - wa] : [wa - e.a, wb - e.a];
}

/** Arah ke dalam ruangan terhadap normal garis sisi: +1 atau -1. */
export function inwardSign(e: Pick<GEdge, 'o' | 'c' | 'ang'>, poly: Pt[]): 1 | -1 {
  const [cx, cy] = centroidOf(poly);
  return lineParam(e.o, e.c, cx, cy, e.ang).off >= 0 ? 1 : -1;
}

/** Seperti inwardSign, tetapi dibaca di tengah sisinya: benar juga untuk ruangan bercoak (L, potongan kamar mandi). */
export function insideSign(e: Pick<GEdge, 'o' | 'c' | 'ang' | 'a' | 'b'>, poly: Pt[]): 1 | -1 {
  const m = (e.a + e.b) / 2;
  const [p, q] = [linePoint(e.o, e.c, m, e.ang, 0.02), linePoint(e.o, e.c, m, e.ang, -0.02)];
  const [ip, iq] = [pointInPoly(poly, p[0], p[1]), pointInPoly(poly, q[0], q[1])];
  if (ip === iq) return inwardSign(e, poly);
  const off = lineParam(e.o, e.c, p[0], p[1], e.ang).off >= 0 ? 1 : -1;
  return (ip ? off : -off) as 1 | -1;
}

/** Parameter perpotongan garis (o1,c1,ang1) dengan ruas p0–p1; null bila sejajar / di luar ruas. */
export function crossParam(o: LineO, c: number, ang: number, p0: Pt, p1: Pt, eps: number): number | null {
  const q0 = lineParam(o, c, p0[0], p0[1], ang);
  const q1 = lineParam(o, c, p1[0], p1[1], ang);
  const d = q1.off - q0.off;
  if (Math.abs(d) < 1e-9) return null;
  const k = -q0.off / d;
  const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
  const tol = eps / segLen;
  if (k < -tol || k > 1 + tol) return null;
  return q0.t + k * (q1.t - q0.t);
}

/** Titik di dalam poligon (ray casting)? */
export function pointInPoly(pts: Pt[], x: number, y: number): boolean {
  // Dipanggil jutaan kali per denah: sengaja tanpa bongkar-pasang array.
  let inside = false;
  const n = pts.length;
  if (!n) return false;
  let q = pts[n - 1];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const yi = p[1];
    const yj = q[1];
    if (yi > y !== yj > y && x < ((q[0] - p[0]) * (y - yi)) / (yj - yi) + p[0]) inside = !inside;
    q = p;
  }
  return inside;
}

/** Jarak titik ke ruas garis. */
export function distToSeg([px, py]: Pt, [ax, ay]: Pt, [bx, by]: Pt): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1e-12;
  const k = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + k * dx), py - (ay + k * dy));
}

/** Luas irisan dua poligon (m²). Tepat juga untuk poligon cekung & sisi miring: tiap irisan mendatar berlebar linear. */
export function interArea(A: Pt[], B: Pt[]): number {
  if (A.length < 3 || B.length < 3) return 0;
  const a = bboxOf(A);
  const b = bboxOf(B);
  const lo = Math.max(a.y0, b.y0);
  const hi = Math.min(a.y1, b.y1);
  if (hi - lo < 1e-9 || Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) < 1e-9) return 0;
  const ys = [lo, hi];
  for (const [, y] of [...A, ...B]) if (y > lo && y < hi) ys.push(y);
  A.forEach((p, i) => {
    const q = A[(i + 1) % A.length];
    B.forEach((r, j) => {
      const s = B[(j + 1) % B.length];
      const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
      if (Math.abs(d) < 1e-12) return;
      const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d;
      const u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
      const y = p[1] + t * (q[1] - p[1]);
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && y > lo && y < hi) ys.push(y);
    });
  });
  ys.sort((m, n2) => m - n2);
  const spans = (P: Pt[], y: number) => {
    const xs: number[] = [];
    P.forEach(([x1, y1], i) => {
      const [x2, y2] = P[(i + 1) % P.length];
      if (y1 > y !== y2 > y) xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
    });
    return xs.sort((m, n2) => m - n2);
  };
  let sum = 0;
  for (let i = 0; i + 1 < ys.length; i++) {
    const h = ys[i + 1] - ys[i];
    if (h < 1e-9) continue;
    const y = ys[i] + h / 2;
    const sa = spans(A, y);
    const sb = spans(B, y);
    for (let k = 0; k + 1 < sa.length; k += 2) for (let m = 0; m + 1 < sb.length; m += 2) sum += h * Math.max(0, Math.min(sa[k + 1], sb[m + 1]) - Math.max(sa[k], sb[m]));
  }
  return sum;
}
