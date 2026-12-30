/** Kolam renang & infinity pool: badan beton miring, dinding, bibir, bak limpahan, tangga, bangku, lampu, dan volume RAB. */
import type { RabLand } from '@/types/rab';
import type { P3, Solid3 } from './rab3d';
import { clipHalf } from './rabClip';
import { pointInPoly, type Pt } from './rabGeom';
import type { LandPart, LandRow, LandTex } from './rabLand';
import { clamp, landShape, landWorld, maxInset, offsetLoop, polyArea, polyLen, r3, signedArea, toWorld } from './rabLandGeom';

const f = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');

export const POOL_D: [number, number] = [0.4, 4];
export const POOL_H: [number, number] = [-0.2, 3];
export const POOL_MATS: [string, string][] = [['MOSAIK', 'Mosaik'], ['KERAMIK', 'Keramik'], ['BATU', 'Batu hijau'], ['PEBBLE', 'Pebble']];
const LOOK: Record<string, [string, LandTex]> = { MOSAIK: ['#8adcec', 'MOSAIC'], KERAMIK: ['#a9dcec', 'MOSAIC'], BATU: ['#5f8f7f', 'STONE'], PEBBLE: ['#9fb7ad', 'PEBBLE'] };
/** Tebal pelat dasar bawaan & batasnya, jarak air dari bibir (kolam biasa / infinity), dan bibir kolam (m). */
export const POOL_BASE = 0.2;
export const POOL_BASE_R: [number, number] = [0.1, 0.6];
export const POOL_WP_N: [number, number] = [1, 5];
const FREE = 0.12;
const FREE_INF = 0.06;
const COPING = 0.04;
/** Bak limpahan: jarak bibirnya di bawah muka air, lebar bersih, dalam, dan tebal dindingnya (m). */
const BAK = { drop: 0.45, w: 0.6, d: 0.6, t: 0.15 };
const TREAD = 0.3;
const RISER = 0.28;
const BENCH = { w: 0.45, d: 0.45 };
/** Air kolam renang lebih bening daripada kolam ikan. */
export const POOL_WATER = '#35b6cf';
const WATER = POOL_WATER;

export function poolDims(e: RabLand) {
  const d = e.d ?? 1.2;
  const d2 = e.d2 ?? 1.6;
  const h = e.h ?? 0.05;
  const n = e.shape === 'OVAL' ? 0 : landShape(e).length;
  const inf = [...new Set(e.inf || [])].filter((i) => i >= 0 && i < n).sort((a, b) => a - b);
  const wz = h - (inf.length ? FREE_INF : FREE);
  return { mat: POOL_MATS.some(([k]) => k === e.mat) ? e.mat! : 'MOSAIK', t: Math.min(e.t ?? 0.2, Math.max(0.05, maxInset(e))), d, d2, avg: (d + d2) / 2, max: Math.max(d, d2), h, inf, wz, lights: e.lights ?? 0, base: clamp(e.base ?? POOL_BASE, ...POOL_BASE_R), wpN: clamp(Math.round(e.wp_n ?? 2), ...POOL_WP_N) };
}
/** Kedalaman dari bibir di titik lokal `u` (lurus dari sisi dangkal ke sisi dalam). */
export function poolDepth(e: RabLand, u: number): number {
  const D = poolDims(e);
  const k = clamp(u / Math.max(0.1, e.w) + 0.5, 0, 1);
  return D.d + (D.d2 - D.d) * (e.rev ? 1 - k : k);
}
/** Sisi dangkal & dalam: tanda arah u. */
export const poolDir = (e: RabLand): 1 | -1 => (e.rev ? -1 : 1);
/** Pusat pegangan kedalaman (lokal). */
export const poolGripU = (e: RabLand, deep: boolean) => (deep ? 1 : -1) * poolDir(e) * e.w * 0.32;

/** Jumlah anak tangga di sisi dangkal. */
export const poolSteps = (e: RabLand) => (e.steps === false ? 0 : Math.max(1, Math.ceil(poolDims(e).d / RISER) - 1));
const innerOf = (e: RabLand) => offsetLoop(landShape(e), -poolDims(e).t);
/** Bagian ruang air sejauh `a` dari sisi dangkal. */
function shallow(e: RabLand, a: number): Pt[] {
  const I = innerOf(e);
  const s = poolDir(e);
  const lo = Math.min(...I.map((p) => p[0] * s));
  return clipHalf(I, (p) => lo + a - p[0] * s);
}
function benchOf(e: RabLand): Pt[] {
  if (!e.bench) return [];
  const I = innerOf(e);
  const s = poolDir(e);
  const lo = Math.min(...I.map((p) => p[0] * s)) + poolSteps(e) * TREAD;
  // Bangku menempel di sisi panjang yang bukan sisi infinity.
  const side = poolDims(e).inf.includes(2) ? -1 : 1;
  const top = Math.max(...I.map((p) => p[1] * side));
  return clipHalf(clipHalf(I, (p) => p[1] * side - (top - BENCH.w)), (p) => p[0] * s - lo);
}
/** Garis anak tangga & bangku untuk denah (lokal). */
export function poolLines(e: RabLand): Pt[][] {
  const I = innerOf(e);
  const lo = Math.min(...I.map((c) => c[0] * poolDir(e)));
  const b = benchOf(e);
  return [...Array.from({ length: poolSteps(e) }, (_, i) => clipHalf(shallow(e, (i + 1) * TREAD), (p) => p[0] * poolDir(e) - (lo + i * TREAD))), ...(b.length >= 3 ? [b] : [])];
}
/** Titik lampu di dinding (lokal) dan arah masuknya. */
function lightSpots(e: RabLand): { p: Pt; n: Pt }[] {
  const D = poolDims(e);
  if (!D.lights) return [];
  const I = innerOf(e);
  const sg = signedArea(I) >= 0 ? 1 : -1;
  const L = polyLen(I);
  const out: { p: Pt; n: Pt }[] = [];
  for (let k = 0; k < D.lights; k++) {
    let at = ((k + 0.5) / D.lights) * L;
    for (let i = 0; i < I.length; i++) {
      const [a, b] = [I[i], I[(i + 1) % I.length]];
      const q = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (at > q) {
        at -= q;
        continue;
      }
      const t = at / (q || 1);
      out.push({ p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], n: [(-(b[1] - a[1]) / (q || 1)) * sg, ((b[0] - a[0]) / (q || 1)) * sg] });
      break;
    }
  }
  return out;
}
export const poolLamps = (e: RabLand, z: number): P3[] =>
  lightSpots(e).map(({ p, n }) => {
    const D = poolDims(e);
    const [x, y] = landWorld(e, p[0] + n[0] * 0.25, p[1] + n[1] * 0.25);
    return [x, y, r3(z + D.wz - 0.35)];
  });

/** Garis luar bak limpahan tiap sisi infinity (lokal), urut: sisi kolam a → b, lalu sisi luar. */
export function bakOf(e: RabLand): { i: number; out: Pt[]; inn: Pt[]; len: number; n: Pt }[] {
  const S = landShape(e);
  const sg = signedArea(S) >= 0 ? 1 : -1;
  const list = poolDims(e).inf;
  return list.map((i) => {
    // Dua sisi infinity bertemu di sudut: bak yang pertama diteruskan sampai menutup sudutnya.
    const j = (i + 1) % S.length;
    const c = S[(i + 2) % S.length];
    const turn = (S[j][0] - S[i][0]) * (c[1] - S[j][1]) - (S[j][1] - S[i][1]) * (c[0] - S[j][0]);
    const ext = list.includes(j) && turn * sg > 0 ? BAK.w + BAK.t : 0;
    const [a, b] = [S[i], S[(i + 1) % S.length]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [d, n]: [Pt, Pt] = [[(b[0] - a[0]) / L, (b[1] - a[1]) / L], [((b[1] - a[1]) / L) * sg, (-(b[0] - a[0]) / L) * sg]];
    const at = (s: number, o: number): Pt => [a[0] + d[0] * s + n[0] * o, a[1] + d[1] * s + n[1] * o];
    const E = L + ext;
    return { i, len: E, n, out: [at(0, 0), at(E, 0), at(E, BAK.w + BAK.t), at(0, BAK.w + BAK.t)], inn: [at(BAK.t, 0.001), at(E - BAK.t, 0.001), at(E - BAK.t, BAK.w), at(BAK.t, BAK.w)] };
  });
}
/** Muka bibir bak limpahan dari muka tanah. */
export const bakTop = (e: RabLand) => poolDims(e).wz - BAK.drop;
/** Garis luar semua galian (denah): badan kolam + bak yang masuk tanah. */
export function poolPits(e: RabLand): Pt[][] {
  const D = poolDims(e);
  return [...(D.h - Math.max(D.d, D.d2) < 0.02 ? [toWorld(e, landShape(e))] : []), ...(D.inf.length && bakTop(e) - BAK.d < 0.02 ? bakOf(e).map((b) => toWorld(e, b.out)) : [])];
}

export function poolParts(e: RabLand, z: number, outZ = 0): LandPart[] {
  const D = poolDims(e);
  const S = landShape(e);
  const I = innerOf(e);
  const n = S.length;
  const W = (l: Pt[]) => toWorld(e, l);
  const [tc, tx] = [e.color ?? LOOK[D.mat][0], LOOK[D.mat][1]];
  const out: LandPart[] = [];
  const push = (solid: Solid3, color: string, t: LandTex) => out.push({ solid, color, tx: t });
  const prism = (poly: Pt[], a: number, b: number, color: string, t: LandTex, holes?: Pt[][]) => {
    if (b - a > 0.002 && poly.length >= 3) push({ type: 'prism', poly: W(poly), ...(holes ? { holes: holes.map(W) } : {}), z0: r3(z + a), z1: r3(z + b) }, color, t);
  };
  // Kemiringan dasar di koordinat denah: turun ke arah sisi dalam.
  const g = (-(D.d2 - D.d) / Math.max(0.1, e.w)) * poolDir(e);
  const ax = landWorld({ x: 0, y: 0, rot: e.rot }, 1, 0);
  const tilt: [number, number, number] = [-(g * ax[0] * e.x + g * ax[1] * e.y), g * ax[0], g * ax[1]];
  const mid = z + D.h - D.avg;
  const bed = (p: Pt) => D.h - poolDepth(e, p[0]);
  push({ type: 'prism', poly: W(S), z0: r3(mid - D.base), z1: r3(mid), tilt }, '#8a8f93', 'CONCRETE');
  push({ type: 'prism', poly: W(offsetLoop(I, 0.004)), z0: r3(mid - 0.002), z1: r3(mid + 0.012), tilt }, tc, tx);
  const isInf = (i: number) => D.inf.includes(i);
  const smooth = e.shape === 'OVAL';
  /** Cincin antara dua garis, dari `lo` (boleh mengikuti dasar) sampai `hi`; sisi yang dilewati tidak digambar. */
  const ring = (A: Pt[], B: Pt[], lo: ((p: Pt) => number) | number, hi: number, color: string, t: LandTex, skip?: (i: number) => boolean) => {
    if (smooth) return prism(A, typeof lo === 'number' ? lo : D.h - D.max, hi, color, t, [B]);
    for (let i = 0; i < n; i++) {
      if (skip?.(i)) continue;
      const j = (i + 1) % n;
      const q = [A[i], A[j], B[j], B[i]];
      const zb = q.map((p) => (typeof lo === 'number' ? lo : lo(p)));
      if (hi - Math.min(...zb) < 0.002) continue;
      const w = W(q);
      push({ type: 'hexa', bot: w.map((p, k): P3 => [p[0], p[1], r3(z + zb[k])]), top: w.map((p): P3 => [p[0], p[1], r3(z + hi)]) }, color, t);
    }
  };
  ring(S, I, bed, D.wz, '#8a8f93', 'CONCRETE');
  ring(S, I, D.wz, D.h, '#8a8f93', 'CONCRETE', isInf);
  const L = offsetLoop(I, -0.012);
  ring(I, L, bed, D.wz, tc, tx);
  ring(I, L, D.wz, D.h, tc, tx, isInf);
  // Sisi infinity: puncak & muka luar dilapisi bahan yang sama, tertutup air tipis yang jatuh ke bak.
  const F = offsetLoop(S, 0.015);
  if (D.h > 0.1) ring(F, S, Math.min(outZ, 0) - 0.1, D.h, '#7d7a72', 'ROCK', isInf);
  for (const b of bakOf(e)) {
    const [zt, zb] = [bakTop(e), bakTop(e) - BAK.d];
    const j = (b.i + 1) % n;
    prism([S[b.i], S[j], I[j], I[b.i]], D.wz, D.wz + 0.006, tc, tx);
    const lip = (o: number): Pt[] => [S[b.i], S[j], [S[j][0] + b.n[0] * o, S[j][1] + b.n[1] * o], [S[b.i][0] + b.n[0] * o, S[b.i][1] + b.n[1] * o]];
    prism(lip(0.015), zb, D.wz + 0.006, tc, tx);
    prism(lip(0.028), zt - 0.12, D.wz + 0.012, WATER, 'WATER');
    prism(b.out, zb - 0.15, zb, '#8a8f93', 'CONCRETE');
    const [o, q] = [b.out, b.inn];
    for (const w of [[o[1], o[2], q[2], q[1]], [o[2], o[3], q[3], q[2]], [o[3], o[0], q[0], q[3]]] as Pt[][]) {
      prism(w, zb, zt, '#8a8f93', 'CONCRETE');
      prism(w, zt, zt + 0.02, '#5f6366', 'STONE');
    }
    prism(q, zb, zb + 0.01, tc, tx);
    prism(q, zt - 0.16, zt - 0.14, WATER, 'WATER');
  }
  // Tangga & bangku.
  const k = poolSteps(e);
  for (let i = 0; i < k; i++) {
    const top = D.h - ((i + 1) * D.d) / (k + 1);
    const a = clipHalf(shallow(e, (i + 1) * TREAD), (p) => p[0] * poolDir(e) - (Math.min(...I.map((c) => c[0] * poolDir(e))) + i * TREAD));
    prism(a, Math.min(...a.map(bed)), top, tc, tx);
  }
  const bn = benchOf(e);
  if (bn.length >= 3) prism(bn, Math.min(...bn.map(bed)), D.h - Math.min(BENCH.d + (D.h - D.wz), D.d * 0.6), tc, tx);
  prism(offsetLoop(I, D.inf.length ? 0 : -0.012), D.wz - 0.012, D.wz, WATER, 'WATER');
  if (D.inf.length) for (const i of D.inf) prism([S[i], S[(i + 1) % n], I[(i + 1) % n], I[i]], D.wz + 0.006, D.wz + 0.012, WATER, 'WATER');
  ring(offsetLoop(S, 0.06), offsetLoop(I, -0.03), D.h, D.h + COPING, '#8c8a84', 'STONE', isInf);
  // Tangga stainless di sisi dalam.
  if (e.ladder) {
    const s = poolDir(e);
    const u = Math.max(...I.map((p) => p[0] * s)) * s;
    const v = isInf(s > 0 ? 1 : 3) ? null : 0;
    if (v != null && pointInPoly(I, u - s * 0.1, 0)) {
      const P = (uu: number, vv: number, h: number): P3 => [...landWorld(e, uu, vv), r3(z + h)];
      const bot = Math.max(D.h - D.max + 0.1, D.wz - 1.1);
      for (const w of [-0.25, 0.25]) {
        push({ type: 'tube', a: P(u - s * 0.1, w, bot), b: P(u - s * 0.1, w, D.h + 0.75), r: 0.02 }, '#d5dade', 'METAL');
        push({ type: 'tube', a: P(u - s * 0.1, w, D.h + 0.75), b: P(u + s * (D.t + 0.12), w, D.h + 0.75), r: 0.02 }, '#d5dade', 'METAL');
        push({ type: 'tube', a: P(u + s * (D.t + 0.12), w, D.h + 0.75), b: P(u + s * (D.t + 0.12), w, D.h), r: 0.02 }, '#d5dade', 'METAL');
      }
      for (let h = D.wz - 0.25; h > bot; h -= 0.28) push({ type: 'tube', a: P(u - s * 0.1, -0.25, h), b: P(u - s * 0.1, 0.25, h), r: 0.025 }, '#d5dade', 'METAL');
    }
  }
  for (const { p, n: m } of lightSpots(e)) {
    const A: Pt = [p[0] - m[1] * 0.12, p[1] + m[0] * 0.12];
    const B: Pt = [p[0] + m[1] * 0.12, p[1] - m[0] * 0.12];
    prism([A, B, [B[0] + m[0] * 0.03, B[1] + m[1] * 0.03], [A[0] + m[0] * 0.03, A[1] + m[1] * 0.03]], D.wz - 0.47, D.wz - 0.23, '#fff6cf', 'GLOW');
  }
  return out;
}

/** Air di kolam (m³), tanpa tangga & bangku. */
export function poolWater(e: RabLand): number {
  const D = poolDims(e);
  return Math.max(0, polyArea(innerOf(e)) * (D.avg - (D.h - D.wz)) - stepVol(e));
}
function stepVol(e: RabLand): number {
  const D = poolDims(e);
  const k = poolSteps(e);
  const I = innerOf(e);
  const lo = Math.min(...I.map((c) => c[0] * poolDir(e)));
  let v = 0;
  for (let i = 0; i < k; i++) v += polyArea(clipHalf(shallow(e, (i + 1) * TREAD), (p) => p[0] * poolDir(e) - (lo + i * TREAD))) * (D.d - ((i + 1) * D.d) / (k + 1));
  const b = benchOf(e);
  if (b.length >= 3) v += polyArea(b) * Math.max(0, D.avg - BENCH.d);
  return v;
}

/** Semua ukuran hitungan kolam renang; dipakai bersama oleh baris RAB dan tab Kolam Renang di Data Denah. `kg` = besi per m² satu lapis. */
export function poolQty(e: RabLand, kg: number, dak: boolean) {
  const D = poolDims(e);
  const S = landShape(e);
  const I = innerOf(e);
  const [area, per, ia, ip] = [polyArea(S), polyLen(S), polyArea(I), polyLen(I)];
  const mid = polyLen(offsetLoop(S, -D.t / 2));
  const baks = bakOf(e);
  const bl = baks.reduce((a, b) => a + b.len, 0);
  /** Panjang dinding bak limpahan. */
  const bw = bl + 2 * BAK.w * baks.length;
  const deep = dak ? 0 : Math.max(0, D.avg + D.base - D.h);
  const pit = polyArea(offsetLoop(S, 0.3));
  const bakDeep = dak || !bl ? 0 : Math.max(0, BAK.d + 0.15 - bakTop(e));
  const dig = (deep > 0.01 ? pit * (deep + 0.1) : 0) + (bakDeep > 0.01 ? bl * (BAK.w + BAK.t + 0.3) * bakDeep : 0);
  const fill = (deep > 0.01 ? (pit - area) * deep : 0) + (bakDeep > 0.01 ? bl * 0.3 * bakDeep : 0);
  /** Panjang sisi infinity (tanpa terusan bak di sudut). */
  const il = D.inf.reduce((a, i) => a + Math.hypot(S[(i + 1) % S.length][0] - S[i][0], S[(i + 1) % S.length][1] - S[i][1]), 0);
  // Dasar (panjang miringnya), dinding, dan sisi tegak anak tangga; pijakan = dasar yang tertutup.
  const floor = ia * Math.hypot(1, (D.d2 - D.d) / Math.max(0.1, e.w));
  const wall = ip * D.avg;
  const rise = poolSteps(e) ? (polyArea(shallow(e, TREAD)) / TREAD) * D.d : 0;
  const bakIn = bl * (BAK.w + 2 * BAK.d) + 2 * BAK.w * BAK.d * baks.length;
  const outer = il * (D.wz - bakTop(e) + D.t);
  return {
    area, per, ia, ip, mid, bl, il, deep, pit, bakDeep, dig, fill, floor, wall, rise, bakIn, outer,
    concBase: area * D.base,
    concWall: mid * D.t * D.avg - il * (D.h - D.wz) * D.t,
    concBak: bl * (BAK.w + BAK.t) * 0.15 + bw * BAK.t * BAK.d,
    steel: 2 * kg * (area + mid * D.avg) + kg * (bl * (BAK.w + BAK.t) + bw * BAK.d),
    form: (per + ip) * D.avg + per * D.base + 2 * bw * BAK.d,
    steps: stepVol(e),
    wp: floor + wall + bakIn,
    tile: floor + wall + rise + bakIn + outer,
    water: poolWater(e) + bl * (BAK.w - BAK.t) * (BAK.d - 0.14),
  };
}

/** Ukuran keramik bawaan tiap bahan: lembar mosaik 30 × 30, keramik 20 × 20, batu 10 × 20 (cm). Pebble tidak memakai keping. */
const TILE0: Record<string, { p: number; l: number; pcs: string } | undefined> = { MOSAIK: { p: 30, l: 30, pcs: 'lembar' }, KERAMIK: { p: 20, l: 20, pcs: 'keping' }, BATU: { p: 10, l: 20, pcs: 'keping' } };
export const POOL_TILE_CM: [number, number] = [2, 120];
/** Cadangan pecah & potongan keramik kolam (%). */
export const POOL_SPARE = 5;
export function poolTile(e: RabLand): { p: number; l: number; pcs: string; pack: number } | null {
  const t = TILE0[poolDims(e).mat];
  return t ? { p: clamp(e.tile?.p || t.p, ...POOL_TILE_CM), l: clamp(e.tile?.l || t.l, ...POOL_TILE_CM), pcs: t.pcs, pack: Math.max(0, Math.round(e.tile?.pack || 0)) } : null;
}

/** Baris RAB kolam renang; `kg` = berat besi per m² satu lapis (tipe Dak Lantai proyek). */
export function poolRows(e: RabLand, kg: number, dak: boolean): LandRow[] {
  const rows: LandRow[] = [];
  const add = (name: string, unit: string, volume: number, explain: string) => {
    if (volume > 0.0005) rows.push({ name, unit, volume, explain });
  };
  const D = poolDims(e);
  const q = poolQty(e, kg, dak);
  const { bl, il, deep, bakDeep } = q;
  const size = e.shape === 'BEBAS' ? `${f(q.area)} m²` : `${f(e.w)} × ${f(e.l)} m${e.shape === 'OVAL' ? ' oval' : ''}`;
  const dep = D.d === D.d2 ? `dalam ${f(D.d)} m` : `dalam ${f(D.d)}–${f(D.d2)} m`;
  add('Galian tanah kolam renang', 'm3', q.dig, `${size} + ruang kerja 30 cm tiap sisi × rata-rata ${f(deep + 0.1)} m${bakDeep > 0.01 ? ' + bak limpahan' : ''}`);
  add('Urugan tanah kembali kolam renang', 'm3', q.fill, 'ruang kerja di sekeliling badan kolam');
  add('Buang tanah sisa galian kolam renang', 'm3', Math.max(0, q.dig - q.fill), 'galian dikurangi urugan kembali');
  if (deep > 0.01) {
    add('Urugan pasir bawah kolam renang t=5cm', 'm3', q.pit * 0.05, 'dasar galian × 5 cm');
    add('Lantai kerja kolam renang t=5cm', 'm3', q.pit * 0.05, 'dasar galian × 5 cm');
  }
  add('Beton kedap air K-300 kolam renang', 'm3', q.concBase + q.concWall + q.concBak, `dasar ${f(D.base * 100)} cm + dinding ${f(D.t * 100)} cm, ${dep}${bl ? ' + bak limpahan' : ''}`);
  add('Pembesian kolam renang', 'kg', q.steel, 'dua lapis tipe besi Dak Lantai proyek di dasar & dinding, +10% sambungan (perkiraan)');
  add('Bekisting kolam renang', 'm2', q.form, 'muka dalam & luar dinding, tepi pelat dasar');
  add('Waterstop sambungan dinding kolam renang', "m'", q.mid, `keliling ${f(q.mid)} m`);
  add('Pasangan bata tangga & bangku kolam renang', 'm3', q.steps, `${poolSteps(e)} anak tangga${e.bench ? ' + bangku' : ''}`);
  add(`Waterproofing kolam renang (${D.wpN} lapis)`, 'm2', q.wp, 'dasar + dinding + bak limpahan, muka dalam');
  add('Plester & acian kolam renang', 'm2', q.tile, 'muka dalam, tangga, bak limpahan');
  const tl = e.tile && poolTile(e);
  add({ MOSAIK: 'Pasang mosaik kolam renang', KERAMIK: 'Pasang keramik kolam renang', BATU: 'Pasang batu alam hijau kolam renang', PEBBLE: 'Pasang pebble wash kolam renang' }[D.mat]!, 'm2', q.tile, `dasar, dinding, tangga${bl ? ', bak limpahan & muka sisi infinity' : ''}${tl ? `, ${tl.pcs} ${f(tl.p)} × ${f(tl.l)} cm` : ''}`);
  if (D.h > 0.1) add('Pasang batu alam luar kolam renang', 'm2', (q.per - il) * D.h, `keliling ${f(q.per - il)} m × ${f(D.h)} m di atas tanah`);
  add('Pasang bibir kolam (coping) anti selip', "m'", q.per - il, `keliling ${size}${bl ? ' tanpa sisi infinity' : ''}`);
  if (e.pump !== false) {
    add('Pompa sirkulasi & filter pasir kolam renang', 'set', 1, `air ± ${f(Math.round(q.water * 10) / 10)} m³, berputar tiap 6 jam = ${f(Math.ceil((q.water / 6) * 2) / 2)} m³/jam`);
    if (!bl) add('Skimmer kolam renang', 'bh', Math.max(1, Math.ceil(q.ia / 30)), '1 per 30 m² muka air');
    add('Inlet kolam renang', 'bh', Math.max(2, Math.ceil(q.ia / 12)), '1 per 12 m² muka air, minimal 2');
    add('Main drain kolam renang', 'bh', 2, 'dua titik supaya tidak menyedot orang');
    add('Pipa PVC sirkulasi kolam renang', "m'", q.ip + 20, 'keliling kolam + 20 m ke ruang pompa (perkiraan)');
    if (bl) add('Pompa bak limpahan infinity', 'set', 1, `sisi infinity ${f(il)} m`);
  }
  if (D.lights) add('Lampu kolam renang LED 12V', 'bh', D.lights, `${D.lights} titik, termasuk trafo`);
  if (e.ladder) add('Tangga stainless kolam renang', 'bh', 1, '1 bh');
  add('Uji rendam & isi air pertama kolam renang', 'm3', q.water, `air ± ${f(q.water)} m³`);
  return rows;
}

/** Pasang / lepas sisi infinity; bibir dinaikkan supaya air bisa jatuh ke bak. */
export function toggleInf(e: RabLand, i: number): RabLand {
  const on = (e.inf || []).includes(i);
  const inf = on ? (e.inf || []).filter((k) => k !== i) : [...(e.inf || []), i];
  return { ...e, inf: inf.length ? inf : undefined, ...(!on && (e.h ?? 0.05) < 0.4 ? { h: 0.5 } : {}) };
}
/** Tombol sisi infinity: nama arahnya di denah dan titik tombolnya (lokal, seperempat sisi, sedikit di luar tepi). */
export function infToggles(e: RabLand): { i: number; label: string; at: Pt }[] {
  if (e.shape === 'OVAL') return [];
  const S = landShape(e);
  const sg = signedArea(S) >= 0 ? 1 : -1;
  return S.map((a, i) => {
    const b = S[(i + 1) % S.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n: Pt = [((b[1] - a[1]) / L) * sg, (-(b[0] - a[0]) / L) * sg];
    const w = landWorld({ x: 0, y: 0, rot: e.rot }, n[0], n[1]);
    const dir = Math.abs(w[0]) > Math.abs(w[1]) ? (w[0] > 0 ? 'Kanan' : 'Kiri') : w[1] > 0 ? 'Bawah' : 'Atas';
    return { i, label: S.length === 4 && e.shape !== 'BEBAS' ? dir : `${i + 1} (${dir.toLowerCase()})`, at: [a[0] + (b[0] - a[0]) * 0.25 + n[0] * 0.02, a[1] + (b[1] - a[1]) * 0.25 + n[1] * 0.02] as Pt };
  });
}
