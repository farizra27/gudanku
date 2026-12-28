/**
 * 28 Des: tali air & bevel di isian plat Desainer Panel. Pola berulang atau garis bebas (dots) diubah menjadi potongan alur;
 * gambar kartu, 3D, dan RAB membaca potongan yang sama. Setelan disimpan dalam mm, koordinat hitungan dalam m
 * (x dari kiri dilihat dari luar, z dari bawah, y ke arah luar). Modul murni.
 */
import earcut from 'three/src/extras/lib/earcut.js';
import type { RabGroove, RabGrooveLine } from '@/types/rab';
import { lengthIn } from './rabPanelShape';

export type XZ = [number, number];
export type V3 = [number, number, number];
export interface GBox {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
/** Ujung alur: siku, landai (dasarnya naik sepanjang `len`), atau dipotong miring supaya menyambung ke ruas berikutnya. */
type End = { k: 'FLAT' } | { k: 'TAPER'; len: number } | { k: 'MITRE'; n: XZ };
/** Satu ruas alur lurus di muka panel (m). */
export interface Cut {
  a: XZ;
  b: XZ;
  ea: End;
  eb: End;
  w: number;
  d: number;
  /** Susut setengah lebar per meter kedalaman (0 = dinding tegak). */
  k: number;
  color: string;
  /** Alur juga di muka dalam. */
  both: boolean;
  /** Tekukan bibir alur; warnanya ikut panel. */
  lip?: true;
}

export const GROOVE_TYPE = { U_GROOVE: 'Kotak (U)', V_GROOVE: 'Bevel penuh (V)', TRAPEZOID: 'Bevel datar (trapesium)' } as const;
export const GROOVE_MAX = 80;
/** Radius di bawah ini tidak terlihat, jadi tidak digambar (mm). */
export const LIP_MIN = 1;
export const DOTS_MAX = 40;

export const newGroove = (p: Partial<RabGroove> = {}): RabGroove => ({
  mode: 'POLA',
  profile: { type: 'U_GROOVE', width: 10, depth: 5, bevelAngle: 45, cornerRadius: 0.5 },
  spanAndCaps: { lengthMode: 'FULL', customLength: 500, endCapStyle: 'FLAT' },
  layoutAndArray: { orientation: 'HORIZONTAL', diagonalAngle: 45, distributionMode: 'FIXED_SPACING', spacing: 200, count: 5, edgeMargin: 30, alignment: 'CENTER', offsetX: 0, offsetY: 0 },
  visual: { innerColor: '#222222' },
  ...p,
});

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
const r1 = (v: number) => Math.floor(v * 10 + 1e-6) / 10;
const rad = (g: number) => (g * Math.PI) / 180;

/** Kedalaman terbesar (mm): (lebar / 2) / tan(sudut) untuk V & trapesium, 40 mm untuk kotak. */
export const maxDepth = (p: RabGroove['profile']) => (p.type === 'U_GROOVE' ? 40 : Math.min(40, Math.max(0.5, r1(p.width / 2 / Math.tan(rad(clamp(p.bevelAngle, 15, 75)))))));
/** Panjang alur terbesar (mm) di bidang w × h (m) menurut arahnya. */
export function maxLength(g: RabGroove, w: number, h: number): number {
  const l = g.layoutAndArray;
  const [W, H] = [Math.max(0, w * 1000 - 2 * l.edgeMargin), Math.max(0, h * 1000 - 2 * l.edgeMargin)];
  return Math.floor(l.orientation === 'HORIZONTAL' ? W : l.orientation === 'VERTICAL' ? H : Math.hypot(W, H));
}

/** Setelan yang semua nilainya sah untuk bidang w × h (m); dipakai saat menyimpan dan saat menggambar. */
export function normGroove(g0: RabGroove, w: number, h: number): RabGroove {
  const d = newGroove();
  const p = { ...d.profile, ...g0.profile };
  const s = { ...d.spanAndCaps, ...g0.spanAndCaps };
  const l = { ...d.layoutAndArray, ...g0.layoutAndArray };
  const g: RabGroove = {
    ...g0,
    profile: { type: p.type in GROOVE_TYPE ? p.type : 'U_GROOVE', width: clamp(num(p.width, 10), 1, 100), depth: Math.max(0.5, num(p.depth, 5)), bevelAngle: clamp(num(p.bevelAngle, 45), 15, 75), cornerRadius: clamp(num(p.cornerRadius, 0.5), 0, 10) },
    layoutAndArray: { ...l, diagonalAngle: clamp(num(l.diagonalAngle, 45), 5, 85), spacing: clamp(num(l.spacing, 200), 10, 5000), count: Math.round(clamp(num(l.count, 5), 1, GROOVE_MAX)), edgeMargin: clamp(num(l.edgeMargin, 30), 0, Math.max(0, Math.min(w, h) * 500 - 10)), offsetX: clamp(num(l.offsetX, 0), -10000, 10000), offsetY: clamp(num(l.offsetY, 0), -10000, 10000) },
    spanAndCaps: s,
    visual: { innerColor: /^#[0-9a-f]{6}$/i.test(g0.visual?.innerColor ?? '') ? g0.visual.innerColor.toLowerCase() : d.visual.innerColor },
  };
  g.profile.depth = Math.min(g.profile.depth, maxDepth(g.profile));
  g.spanAndCaps = { ...s, customLength: clamp(num(s.customLength, 500), 10, Math.max(10, maxLength(g, w, h))) };
  return g;
}

/** Bagian ruas di dalam kotak, atau null. */
function inBox(a: XZ, b: XZ, c: GBox): [XZ, XZ] | null {
  let [t0, t1] = [0, 1];
  const d: XZ = [b[0] - a[0], b[1] - a[1]];
  for (const [p, q] of [[-d[0], a[0] - c.x0], [d[0], c.x1 - a[0]], [-d[1], a[1] - c.z0], [d[1], c.z1 - a[1]]]) {
    if (Math.abs(p) < 1e-12) {
      if (q < -1e-9) return null;
    } else if (p < 0) t0 = Math.max(t0, q / p);
    else t1 = Math.min(t1, q / p);
  }
  if (t1 - t0 < 1e-9) return null;
  return [[a[0] + d[0] * t0, a[1] + d[1] * t0], [a[0] + d[0] * t1, a[1] + d[1] * t1]];
}

/** Letak n garis berjarak s di bentang L menurut perataannya. */
function fixed(L: number, w: number, s: number, al: RabGroove['layoutAndArray']['alignment']): number[] {
  const free = L - w;
  if (free < -1e-9) return [];
  const n = Math.min(GROOVE_MAX, Math.floor(free / s + 1e-6) + 1);
  const o = al === 'START' ? w / 2 : al === 'END' ? L - w / 2 - (n - 1) * s : (L - (n - 1) * s) / 2;
  return Array.from({ length: n }, (_, i) => o + i * s);
}

/** Garis tengah pola di bidang `b` (m): titik awal & akhir tiap alur. */
export function patternLines(g: RabGroove, b: GBox): { a: XZ; b: XZ; ma?: XZ; mb?: XZ }[] {
  const l = g.layoutAndArray;
  const m = l.edgeMargin / 1000;
  const core: GBox = { x0: b.x0 + m, x1: b.x1 - m, z0: b.z0 + m, z1: b.z1 - m };
  const [W, H] = [core.x1 - core.x0, core.z1 - core.z0];
  if (W < 0.01 || H < 0.01) return [];
  const w = g.profile.width / 1000;
  const [ox, oz] = [l.offsetX / 1000, -l.offsetY / 1000];
  const cap = g.spanAndCaps.lengthMode === 'CUSTOM' ? g.spanAndCaps.customLength / 1000 : Infinity;
  const al = l.alignment;
  const eq = l.distributionMode === 'EQUAL_DIVISION';
  /** Potong ke panjang custom menurut perataan (a = pangkal kiri/atas). */
  const trim = (p: XZ, q: XZ): [XZ, XZ] => {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L <= cap) return [p, q];
    const s = al === 'START' ? 0 : al === 'END' ? L - cap : (L - cap) / 2;
    const at = (v: number): XZ => [p[0] + ((q[0] - p[0]) * v) / L, p[1] + ((q[1] - p[1]) * v) / L];
    return [at(s), at(s + cap)];
  };
  const out: { a: XZ; b: XZ; ma?: XZ; mb?: XZ }[] = [];
  const push = (p: XZ, q: XZ, c: GBox) => {
    const r = inBox([p[0] + ox, p[1] + oz], [q[0] + ox, q[1] + oz], c);
    if (r && Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]) > 0.004) out.push({ a: r[0], b: r[1] });
  };
  if (l.orientation !== 'DIAGONAL') {
    const hor = l.orientation === 'HORIZONTAL';
    // Sama rata dihitung dari seluruh bidang (bukan dari dalam margin) supaya panel di tepi ikut sama lebar.
    const full = hor ? b.z1 - b.z0 : b.x1 - b.x0;
    const at = eq ? Array.from({ length: l.count }, (_, i) => ((i + 1) * full) / (l.count + 1) - m) : fixed(hor ? H : W, w, l.spacing / 1000, al);
    for (const v of at) {
      const [p, q] = hor ? trim([core.x0, core.z1 - v], [core.x1, core.z1 - v]) : trim([core.x0 + v, core.z1], [core.x0 + v, core.z0]);
      push(p, q, core);
    }
    return out;
  }
  // Diagonal: garis sejajar bersudut dari mendatar; chevron = separuh kiri dicerminkan ke kanan.
  const mid = (core.x0 + core.x1) / 2;
  const half: GBox = l.chevron ? { ...core, x1: mid } : core;
  const t = rad(l.diagonalAngle);
  const u: XZ = [Math.cos(t), Math.sin(t)];
  const n: XZ = [u[1], -u[0]];
  const pr = [[half.x0, half.z0], [half.x1, half.z0], [half.x0, half.z1], [half.x1, half.z1]].map((p) => p[0] * n[0] + p[1] * n[1]);
  const [lo, hi] = [Math.min(...pr), Math.max(...pr)];
  const at = eq ? Array.from({ length: l.count }, (_, i) => ((i + 1) * (hi - lo)) / (l.count + 1)) : fixed(hi - lo, w, l.spacing / 1000, al);
  const far = Math.hypot(W, H) + 1;
  for (const v of at) {
    const c = lo + v;
    const o: XZ = [n[0] * c + u[0] * (half.x0 * u[0] + half.z0 * u[1]), n[1] * c + u[1] * (half.x0 * u[0] + half.z0 * u[1])];
    const r = inBox([o[0] - u[0] * far, o[1] - u[1] * far], [o[0] + u[0] * far, o[1] + u[1] * far], half);
    if (!r) continue;
    const [p, q] = trim(r[0], r[1]);
    push(p, q, core);
    if (!l.chevron) continue;
    push([2 * mid - p[0], p[1]], [2 * mid - q[0], q[1]], core);
  }
  if (l.chevron)
    // Ujung yang bertemu di poros dipotong tegak supaya kedua sisinya menyatu.
    for (const q of out) {
      if (Math.abs(q.a[0] - mid - ox) < 1e-6) q.ma = [Math.sign(q.a[0] - q.b[0]) || 1, 0];
      if (Math.abs(q.b[0] - mid - ox) < 1e-6) q.mb = [Math.sign(q.b[0] - q.a[0]) || 1, 0];
    }
  return out;
}

const unit = (a: XZ, b: XZ): XZ => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
};

/** Garis bebas → ruas; belokannya dipotong miring di garis bagi sudutnya. */
function freeLines(lines: readonly RabGrooveLine[], b: GBox): { a: XZ; b: XZ; ma?: XZ; mb?: XZ }[] {
  const [W, H] = [b.x1 - b.x0, b.z1 - b.z0];
  return lines.flatMap((l) => {
    const P = l.pts.map((p): XZ => [b.x0 + p.x * W, b.z0 + p.z * H]).filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-4);
    if (P.length < 2) return [];
    const loop = !!l.closed && P.length > 2;
    const n = loop ? P.length : P.length - 1;
    const U = Array.from({ length: n }, (_, i) => unit(P[i], P[(i + 1) % P.length]));
    const mitre = (p: XZ, q: XZ): XZ | undefined => {
      const s: XZ = [p[0] + q[0], p[1] + q[1]];
      const L = Math.hypot(...s);
      return L > 0.25 ? [s[0] / L, s[1] / L] : undefined;
    };
    return U.map((u, i) => {
      const prev = i ? U[i - 1] : loop ? U[n - 1] : null;
      const next = i < n - 1 ? U[i + 1] : loop ? U[0] : null;
      const [m0, mb] = [prev ? mitre(prev, u) : undefined, next ? mitre(u, next) : undefined];
      return { a: P[i], b: P[(i + 1) % P.length], ...(m0 ? { ma: [-m0[0], -m0[1]] as XZ } : {}), ...(mb ? { mb } : {}) };
    });
  });
}

/** Semua ruas alur di bidang `b` (bidang terlihat bagian ini, tanpa rangka). */
export function grooveCuts(g0: RabGroove | undefined, b: GBox): Cut[] {
  if (!g0 || g0.mode === 'OFF' || b.x1 - b.x0 < 0.02 || b.z1 - b.z0 < 0.02) return [];
  const g = normGroove(g0, b.x1 - b.x0, b.z1 - b.z0);
  const p = g.profile;
  const [w, d] = [p.width / 1000, p.depth / 1000];
  const k = p.type === 'U_GROOVE' ? 0 : p.type === 'V_GROOVE' ? w / 2 / d : Math.tan(rad(p.bevelAngle));
  const cap: End = g.spanAndCaps.endCapStyle === 'TAPERED' ? { k: 'TAPER', len: Math.max(6 * d, w) } : { k: 'FLAT' };
  const src = g.mode === 'BEBAS' ? freeLines(g.lines ?? [], b) : patternLines(g, b);
  const cuts = src.map((s): Cut => ({ a: s.a, b: s.b, ea: s.ma ? { k: 'MITRE', n: s.ma } : cap, eb: s.mb ? { k: 'MITRE', n: s.mb } : cap, w, d, k, color: g.visual.innerColor, both: g0.both !== false }));
  const r = p.cornerRadius / 1000;
  if (p.cornerRadius < LIP_MIN || cuts.length > 40) return cuts;
  // Bibir melengkung didekati satu tekukan 45° selebar radiusnya.
  return [...cuts, ...cuts.map((c): Cut => ({ ...c, w: w + 2 * r, d: Math.min(r, d), k: 1, lip: true }))];
}
/** Panjang alur yang jatuh di dalam kotak (m), satu muka. */
export const cutLength = (cuts: Cut[], b: GBox, poly?: XZ[]) =>
  cuts.reduce((v, c) => {
    const r = c.lip ? null : inBox(c.a, c.b, b);
    return v + (r && poly ? lengthIn(r[0], r[1], poly) : r ? Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]) : 0);
  }, 0);
export const shiftCuts = (cuts: Cut[], dx: number) => cuts.map((c): Cut => ({ ...c, a: [c.a[0] + dx, c.a[1]], b: [c.b[0] + dx, c.b[1]] }));

// ---- Bentuk 3D: tiap alur = benda cembung yang dibuang dari pelat; yang disimpan hanya mukanya. ----

/** n·p ≤ d = sisi dalam. */
type Plane = [number, number, number, number];
const dot = (n: Plane, p: V3) => n[0] * p[0] + n[1] * p[1] + n[2] * p[2] - n[3];
const EPS = 1e-7;

function planesOf(c: Cut, S: number, s: 1 | -1): Plane[] {
  const u = unit(c.a, c.b);
  const v: XZ = [-u[1], u[0]];
  const va = v[0] * c.a[0] + v[1] * c.a[1];
  const end = (e: End, p: XZ, q: XZ): Plane => {
    const o = e.k === 'MITRE' ? e.n : q;
    const m = e.k === 'TAPER' ? e.len / c.d : 0;
    return [o[0], -m * s, o[1], o[0] * p[0] + o[1] * p[1] - m * S];
  };
  return [
    [v[0], -c.k * s, v[1], c.w / 2 + va - c.k * S],
    [-v[0], -c.k * s, -v[1], c.w / 2 - va - c.k * S],
    [0, -s, 0, c.d - S],
    end(c.ea, c.a, [-u[0], -u[1]]),
    end(c.eb, c.b, u),
  ];
}
/** Belah poligon cembung: [bagian di dalam bidang, bagian di luar]. */
function cutPoly(P: V3[], n: Plane, shift = 0): [V3[] | null, V3[] | null] {
  const D = P.map((p) => dot(n, p) - shift);
  if (D.every((v) => v <= EPS)) return [P, null];
  if (D.every((v) => v >= -EPS)) return [null, P];
  const [i, o]: [V3[], V3[]] = [[], []];
  P.forEach((p, k) => {
    const j = (k + 1) % P.length;
    if (D[k] <= 0) i.push(p);
    if (D[k] >= 0) o.push(p);
    if ((D[k] < 0 && D[j] > 0) || (D[k] > 0 && D[j] < 0)) {
      const t = D[k] / (D[k] - D[j]);
      const q: V3 = [p[0] + (P[j][0] - p[0]) * t, p[1] + (P[j][1] - p[1]) * t, p[2] + (P[j][2] - p[2]) * t];
      i.push(q);
      o.push(q);
    }
  });
  return [i.length > 2 ? i : null, o.length > 2 ? o : null];
}
const inside = (P: V3[] | null, list: Plane[]) => list.reduce<V3[] | null>((q, n) => (q ? cutPoly(q, n)[0] : null), P);
/** Poligon dikurangi satu alur. `shift` > 0: muka yang berimpit dengan alur itu ikut dibuang. */
function minus(P: V3[], G: Plane[], shift: number): V3[][] {
  if (G.some((n) => P.every((p) => dot(n, p) >= shift - EPS / 2))) return [P];
  const out: V3[][] = [];
  let rest: V3[] | null = P;
  for (const n of G) {
    if (!rest) break;
    const [i, o]: [V3[] | null, V3[] | null] = cutPoly(rest, n, shift);
    if (o) out.push(o);
    rest = i;
  }
  return out;
}
/** Ruas garis dikurangi satu alur. */
function lineMinus([a, b]: [V3, V3], G: Plane[]): [V3, V3][] {
  let [t0, t1] = [0, 1];
  for (const n of G) {
    const [p, q] = [dot(n, a) + 1e-6, dot(n, b) + 1e-6];
    if (p >= 0 && q >= 0) return [[a, b]];
    if (p > 0) t0 = Math.max(t0, p / (p - q));
    else if (q > 0) t1 = Math.min(t1, p / (p - q));
  }
  if (t1 <= t0) return [[a, b]];
  const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  return [...(t0 > 1e-4 ? [[a, at(t0)] as [V3, V3]] : []), ...(t1 < 1 - 1e-4 ? [[at(t1), b] as [V3, V3]] : [])];
}

export interface GrooveMesh {
  /** Segitiga (3 titik per segitiga), muka luar berlawanan arah jarum jam di sumbu x, y, z kanan. */
  face: V3[];
  inner: { color: string; tris: V3[]; lines: [V3, V3][] }[];
  lines: [V3, V3][];
}
const cache = new Map<string, GrooveMesh>();
/** Segitiga berlawanan arah jarum jam dari satu poligon. */
function earcutTris(p: XZ[]): XZ[][] {
  const idx = earcut(p.flat());
  return Array.from({ length: idx.length / 3 }, (_, i) => {
    const [a, b, c] = [p[idx[3 * i]], p[idx[3 * i + 1]], p[idx[3 * i + 2]]];
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0 ? [a, c, b] : [a, b, c];
  });
}

/** Pelat setebal th (y −th/2..th/2) yang beralur: kotak `b`, atau poligon berlawanan arah jarum jam di dalam kotak itu. */
export function grooveMesh(b: GBox, th: number, cuts: Cut[], poly?: XZ[]): GrooveMesh {
  const key = JSON.stringify([b.x0, b.x1, b.z0, b.z1, th, cuts, poly]);
  const hit = cache.get(key);
  if (hit) return hit;
  const S = th / 2;
  const box: Plane[] = [[1, 0, 0, b.x1], [-1, 0, 0, -b.x0], [0, 1, 0, S], [0, -1, 0, S], [0, 0, 1, b.z1], [0, 0, -1, -b.z0]];
  const G = cuts.flatMap((c) => (c.both ? ([1, -1] as const) : ([1] as const)).map((s) => ({ c, P: planesOf(c, S, s) }))).filter(({ P }) => {
    // Alur yang tidak menyentuh pelat ini dilewati.
    const front: V3[] = [[b.x0, 0, b.z0], [b.x1, 0, b.z0], [b.x1, 0, b.z1], [b.x0, 0, b.z1]];
    const y = -Math.sign(P[2][1]) * S;
    return !!inside(front.map((p): V3 => [p[0], y, p[2]]), P);
  });
  /** Bentuk bebas dipecah menjadi segitiga; tiap segitiga = tiga bidang tegak. */
  const tris = poly ? earcutTris(poly) : null;
  const wall = (p: XZ, q: XZ): Plane => {
    const u = unit(p, q);
    return [u[1], 0, -u[0], u[1] * p[0] - u[0] * p[1]];
  };
  const walls = tris?.map((t) => t.map((p, i) => wall(p, t[(i + 1) % 3])));
  /** Potongan ruas di dalam bentuknya. */
  const trim = (s: [V3, V3]): [V3, V3][] =>
    !walls ? [s] : walls.flatMap((w) => {
      let [t0, t1] = [0, 1];
      for (const n of w) {
        const [p, q] = [dot(n, s[0]), dot(n, s[1])];
        if (p > EPS && q > EPS) return [];
        if (p > EPS) t0 = Math.max(t0, p / (p - q));
        else if (q > EPS) t1 = Math.min(t1, p / (p - q));
      }
      const at = (t: number): V3 => [s[0][0] + (s[1][0] - s[0][0]) * t, s[0][1] + (s[1][1] - s[0][1]) * t, s[0][2] + (s[1][2] - s[0][2]) * t];
      return t1 - t0 > 1e-4 ? [[at(t0), at(t1)] as [V3, V3]] : [];
    });
  const out: GrooveMesh = { face: [], inner: [], lines: [] };
  const fan = (P: V3[], n: V3, to: V3[]) => {
    const N: V3 = [0, 0, 0];
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length];
      N[0] += (p[1] - q[1]) * (p[2] + q[2]);
      N[1] += (p[2] - q[2]) * (p[0] + q[0]);
      N[2] += (p[0] - q[0]) * (p[1] + q[1]);
    });
    if (Math.hypot(...N) < 2e-9) return;
    const Q = N[0] * n[0] + N[1] * n[1] + N[2] * n[2] >= 0 ? P : [...P].reverse();
    for (let i = 1; i + 1 < Q.length; i++) to.push(Q[0], Q[i], Q[i + 1]);
  };
  const big = (n: Plane): V3[] => {
    // Bidang luas di sekitar pelat: titik di bidang yang terdekat dengan pusat pelat.
    const c: V3 = [(b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2];
    const L2 = n[0] ** 2 + n[1] ** 2 + n[2] ** 2;
    const h = dot(n, c) / L2;
    const o: V3 = [c[0] - n[0] * h, c[1] - n[1] * h, c[2] - n[2] * h];
    const e: V3 = Math.abs(n[1]) < Math.max(Math.abs(n[0]), Math.abs(n[2])) ? [0, 1, 0] : [1, 0, 0];
    const cross = (p: V3, q: V3 | Plane): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const nrm = (p: V3): V3 => p.map((x) => (x / Math.hypot(...p)) * 60) as V3;
    const f = nrm(cross(e, n));
    const g = nrm(cross(f, n));
    return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]): V3 => [o[0] + f[0] * i + g[0] * j, o[1] + f[1] * i + g[1] * j, o[2] + f[2] * i + g[2] * j]);
  };
  const edge = (P: V3[]) => P.map((p, i): [V3, V3] => [p, P[(i + 1) % P.length]]);
  if (poly && tris) {
    const put = (P: V3[], n: V3) => {
      let list = [P];
      for (const g of G) list = list.flatMap((p) => minus(p, g.P, 0));
      for (const p of list) fan(p, n, out.face);
    };
    const line = (s: [V3, V3]) => out.lines.push(...G.reduce<[V3, V3][]>((L, g) => L.flatMap((x) => lineMinus(x, g.P)), [s]));
    for (const y of [S, -S]) for (const t of tris) put(t.map((p): V3 => [p[0], y, p[1]]), [0, y, 0]);
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      const n = wall(p, q);
      put([[p[0], -S, p[1]], [q[0], -S, q[1]], [q[0], S, q[1]], [p[0], S, p[1]]], [n[0], 0, n[2]]);
      for (const y of [S, -S]) line([[p[0], y, p[1]], [q[0], y, q[1]]]);
      line([[p[0], -S, p[1]], [p[0], S, p[1]]]);
    });
  } else box.forEach((n, i) => {
    let list = [[...(inside(big(n), box.filter((_, j) => j !== i)) ?? [])]].filter((p) => p.length > 2);
    // Tiap rusuk pelat dimiliki dua muka; cukup digambar dari muka depan, belakang, dan sisi atas-bawah yang tegak.
    if (list[0]) for (const e of edge(list[0])) if (i === 2 || i === 3 || (i < 2 && Math.abs(e[0][2] - e[1][2]) < 1e-9)) out.lines.push(...G.reduce<[V3, V3][]>((L, g) => L.flatMap((s) => lineMinus(s, g.P)), [e]));
    for (const g of G) list = list.flatMap((p) => minus(p, g.P, 0));
    for (const p of list) fan(p, [n[0], n[1], n[2]], out.face);
  });
  const inner = new Map<string, GrooveMesh['inner'][number]>();
  G.forEach((g, i) => {
    let to = out.face;
    let lines = out.lines;
    if (!g.c.lip) {
      const q = inner.get(g.c.color) ?? { color: g.c.color, tris: [], lines: [] };
      inner.set(g.c.color, q);
      to = q.tris;
      lines = q.lines;
    }
    g.P.forEach((n, k) => {
      // Ujung yang menyambung ke ruas berikutnya: hanya sisa yang tidak tertutup ruas itu.
      const joint = (g.c.ea.k === 'MITRE' && k === 3) || (g.c.eb.k === 'MITRE' && k === 4);
      const whole = inside(inside(big(n), g.P.filter((_, j) => j !== k)), box);
      if (!whole) return;
      let list: V3[][] = walls ? walls.map((w) => inside(whole, w)).filter((p): p is V3[] => !!p) : [whole];
      // Muka yang berimpit (dua alur sedalam sama bersilangan) hanya diambil dari alur yang lebih dulu.
      G.forEach((h, j) => {
        if (j !== i) list = list.flatMap((p) => minus(p, h.P, joint || j < i ? 2 * EPS : -2 * EPS));
      });
      for (const p of list) fan(p, [-n[0], -n[1], -n[2]], to);
      if (!g.c.lip && !joint) for (const s of edge(whole).flatMap(trim)) lines.push(...G.reduce<[V3, V3][]>((L, h, j) => (j === i ? L : L.flatMap((x) => lineMinus(x, h.P))), [s]));
    });
  });
  out.inner = [...inner.values()].filter((q) => q.tris.length);
  if (cache.size > 300) cache.clear();
  cache.set(key, out);
  return out;
}

/** Bukaan tiap alur di muka panel (poligon x, z) untuk gambar tampak depan. */
export function grooveShapes(b: GBox, cuts: Cut[]): { color: string; pts: XZ[] }[] {
  const front: V3[] = [[b.x0, 0, b.z0], [b.x1, 0, b.z0], [b.x1, 0, b.z1], [b.x0, 0, b.z1]];
  return cuts.flatMap((c) => {
    if (c.lip) return [];
    const p = inside(front, planesOf(c, 0, 1));
    return p ? [{ color: c.color, pts: p.map((q): XZ => [q[0], q[2]]) }] : [];
  });
}

// ---- Dots garis bebas ----

/** Tempelkan titik (pecahan 0..1) ke dots tetangganya (tegak/mendatar), dots lain, tepi, dan tengah; `tol` = jarak (m). */
export function snapDot(lines: readonly RabGrooveLine[], li: number, pi: number, x: number, z: number, W: number, H: number, tol: number): { x: number; z: number; gx?: number; gz?: number } {
  const L = lines[li];
  const n = L.pts.length;
  const near = [pi - 1, pi + 1].map((i) => (L.closed ? (i + n) % n : i)).filter((i) => i >= 0 && i < n && i !== pi).map((i) => L.pts[i]);
  const rest = lines.flatMap((l, a) => l.pts.filter((_, i) => a !== li || i !== pi));
  const pick = (v: number, len: number, key: 'x' | 'z'): number | undefined => {
    for (const list of [near.map((p) => p[key]), rest.map((p) => p[key]), [0, 0.5, 1]]) {
      const best = list.reduce<number | undefined>((b, c) => (Math.abs(c - v) * len <= tol && (b == null || Math.abs(c - v) < Math.abs(b - v)) ? c : b), undefined);
      if (best != null) return best;
    }
    return undefined;
  };
  const [gx, gz] = [pick(x, W, 'x'), pick(z, H, 'z')];
  const cm = (v: number, len: number) => clamp(Math.round(v * len * 100) / 100 / len, 0, 1);
  return { x: gx ?? cm(x, W), z: gz ?? cm(z, H), ...(gx != null ? { gx } : {}), ...(gz != null ? { gz } : {}) };
}
