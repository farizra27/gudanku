/**
 * 28 Des: bentuk bebas rangka Desainer Panel (dots di garis luar): potong poligon, lebar rangka ke dalam, dan pemeriksaan bentuk.
 * Koordinat [x dari kiri dilihat dari luar, z dari bawah] dalam m; poligon berlawanan arah jarum jam. Modul murni.
 */
import type { GBox, XZ } from './rabGroove';
import { distToSeg, pointInPoly } from './rabGeom';

export const signedArea = (p: readonly XZ[]) => p.reduce((s, q, i) => s + q[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * q[1], 0) / 2;
export const areaOf = (p: readonly XZ[]) => Math.abs(signedArea(p));
export const rectPoly = (b: GBox): XZ[] => [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]];
export function boxOf(p: readonly XZ[]): GBox {
  const [X, Z] = [p.map((q) => q[0]), p.map((q) => q[1])];
  return { x0: Math.min(...X), x1: Math.max(...X), z0: Math.min(...Z), z1: Math.max(...Z) };
}

/** Buang titik kembar & titik yang segaris, dan putar berlawanan arah jarum jam. */
export function cleanPoly(p0: readonly XZ[]): XZ[] {
  let p = p0.filter((q, i) => Math.hypot(q[0] - p0[(i + 1) % p0.length][0], q[1] - p0[(i + 1) % p0.length][1]) > 1e-6);
  p = p.filter((q, i) => {
    const [a, b] = [p[(i + p.length - 1) % p.length], p[(i + 1) % p.length]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return L < 1e-9 || Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / L > 1e-6;
  });
  return signedArea(p) < 0 ? [...p].reverse() : p;
}

/** Bagian poligon di sisi s·koordinat ≤ s·v; poligon cekung bisa menghasilkan beberapa potong. */
function cutHalf(poly: XZ[], ax: 0 | 1, v0: number, s: 1 | -1): XZ[][] {
  let v = v0;
  // Garis potong yang tepat mengenai titik digeser sedikit ke luar supaya tiap rusuk jelas di satu sisi.
  for (let n = 0; n < 8 && poly.some((p) => Math.abs(p[ax] - v) < 1e-8); n++) v += s * 3e-8;
  const keep = poly.map((p) => s * (p[ax] - v) < 0);
  if (keep.every(Boolean)) return [poly];
  if (!keep.some(Boolean)) return [];
  const cross = (i: number): XZ => {
    const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
    const t = (v - a[ax]) / (b[ax] - a[ax]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const n = poly.length;
  const first = keep.findIndex((k, i) => k && !keep[(i + n - 1) % n]);
  const runs: XZ[][] = [];
  for (let j = 0; j < n; j++) {
    const i = (first + j) % n;
    if (!keep[i]) continue;
    const prev = (i + n - 1) % n;
    if (!keep[prev]) runs.push([cross(prev)]);
    const run = runs[runs.length - 1];
    run.push(poly[i]);
    if (!keep[(i + 1) % n]) run.push(cross(i));
  }
  // Titik potong berurutan di garisnya berpasangan: di antara pasangan itu ada bidang.
  const o = ax ? 0 : 1;
  const ends = runs.flatMap((r, i) => [{ i, start: true, at: r[0][o] }, { i, start: false, at: r[r.length - 1][o] }]).sort((a, b) => a.at - b.at);
  const next = new Map<number, number>();
  for (let i = 0; i + 1 < ends.length; i += 2) {
    const [a, b] = ends[i].start ? [ends[i + 1], ends[i]] : [ends[i], ends[i + 1]];
    if (!a.start && b.start) next.set(a.i, b.i);
  }
  const done = new Set<number>();
  const out: XZ[][] = [];
  runs.forEach((_, i) => {
    const p: XZ[] = [];
    for (let k: number | undefined = i; k != null && !done.has(k); k = next.get(k)) {
      done.add(k);
      p.push(...runs[k]);
    }
    if (p.length > 2) out.push(p);
  });
  return out;
}

/** Potongan poligon di dalam kotak. */
export function clipToBox(poly: XZ[], b: GBox): XZ[][] {
  let list = [poly];
  for (const [ax, v, s] of [[0, b.x1, 1], [0, b.x0, -1], [1, b.z1, 1], [1, b.z0, -1]] as const) list = list.flatMap((p) => cutHalf(p, ax, v, s));
  return list.map(cleanPoly).filter((p) => p.length > 2 && areaOf(p) > 1e-6);
}

const cr = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Garis tepinya tidak saling memotong atau menyentuh? */
export function isSimple(p: readonly XZ[]): boolean {
  const n = p.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const near = j === i + 1 || (i === 0 && j === n - 1);
      const [a, b, c, d] = [p[i], p[(i + 1) % n], p[j], p[(j + 1) % n]];
      if (near) {
        // Rusuk bersebelahan yang berbalik arah menumpuk di garis yang sama.
        const [q, m, r] = j === i + 1 ? [a, b, d] : [c, d, b];
        if (Math.abs(cr(q, m, r)) < 1e-9 && (q[0] - m[0]) * (r[0] - m[0]) + (q[1] - m[1]) * (r[1] - m[1]) > 0) return false;
        continue;
      }
      if (cr(a, b, c) * cr(a, b, d) <= 0 && cr(c, d, a) * cr(c, d, b) <= 0 && Math.min(distToSeg(a, c, d), distToSeg(b, c, d), distToSeg(c, a, b), distToSeg(d, a, b), cr(a, b, c) * cr(a, b, d) < 0 ? 0 : 1) < 1e-6) return false;
    }
  return true;
}

/** Tepi yang digeser ke dalam sejauh d (sudutnya bertemu miring), atau null bila bentuknya terlalu sempit. */
export function insetPoly(p: XZ[], d: number): XZ[] | null {
  const n = p.length;
  const N = p.map((a, i): XZ => {
    const b = p[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
  });
  const out = p.map((q, i): XZ => {
    const [m, k] = [N[(i + n - 1) % n], N[i]];
    const c = 1 + m[0] * k[0] + m[1] * k[1];
    return c < 1e-3 ? [NaN, NaN] : [q[0] + ((m[0] + k[0]) * d) / c, q[1] + ((m[1] + k[1]) * d) / c];
  });
  if (out.some((q) => !Number.isFinite(q[0]))) return null;
  // Rusuk yang berbalik arah = habis termakan lebar rangkanya.
  const ok = out.every((a, i) => {
    const b = out[(i + 1) % n];
    return (b[0] - a[0]) * N[i][1] - (b[1] - a[1]) * N[i][0] > 1e-4;
  });
  return ok && signedArea(out) > 1e-4 && isSimple(out) ? out : null;
}

/** Garis luar (pecahan 0..1) dalam m; null = kotak biasa. */
export function outlineOf(pts: readonly { x: number; z: number }[] | undefined, W: number, H: number): XZ[] | null {
  if (!pts || pts.length < 3) return null;
  const p = cleanPoly(pts.map((q): XZ => [Math.max(0, Math.min(1, Number(q.x) || 0)) * W, Math.max(0, Math.min(1, Number(q.z) || 0)) * H]));
  return p.length > 2 && areaOf(p) > 1e-3 && isSimple(p) ? p : null;
}

/** Bentuk ini bisa dibuat: tidak menyilang, dan tiap daun satu bidang yang muat rangkanya. */
export function outlineOk(pts: readonly { x: number; z: number }[], W: number, H: number, fw: number, spans: readonly (readonly [number, number])[]): boolean {
  const raw = pts.map((q): XZ => [q.x * W, q.z * H]);
  if (raw.some((a, i) => Math.hypot(a[0] - raw[(i + 1) % raw.length][0], a[1] - raw[(i + 1) % raw.length][1]) < 0.01)) return false;
  const p = outlineOf(pts, W, H);
  if (!p || !isSimple(raw)) return false;
  return spans.every(([u0, u1]) => {
    const r = clipToBox(p, { x0: u0 * W, x1: u1 * W, z0: -1, z1: H + 1 });
    return r.length === 1 && !!insetPoly(r[0], Math.max(fw, 0.01));
  });
}

/** Panjang ruas a–b yang jatuh di dalam poligon. */
export function lengthIn(a: XZ, b: XZ, poly: XZ[]): number {
  const T = [0, 1];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const [u, v] = [cr(p, q, a), cr(p, q, b)];
    if (u * v < 0) T.push(u / (u - v));
  });
  T.sort((x, y) => x - y);
  let sum = 0;
  for (let i = 0; i + 1 < T.length; i++) {
    const m = (T[i] + T[i + 1]) / 2;
    if (pointInPoly(poly, a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m)) sum += T[i + 1] - T[i];
  }
  return sum * Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/** Lubang yang utuh di dalam bidang ini dan berjarak ≥ `gap` dari tepinya. */
export function holesIn(holes: XZ[][], region: XZ[], gap: number): XZ[][] {
  const e = region.map((a, i) => [a, region[(i + 1) % region.length]] as const);
  return holes.filter((h) => h.every((q) => pointInPoly(region, q[0], q[1]) && e.every(([a, b]) => distToSeg(q, a, b) >= gap - 1e-6)) && !region.some((q) => pointInPoly(h, q[0], q[1])));
}
