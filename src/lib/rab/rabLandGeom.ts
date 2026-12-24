/** Bentuk elemen taman & kolam: kotak, oval, atau titik bebas. Koordinat lokal: u = searah w, v = searah l, pusat di tengah. */
import type { RabLand, RabSiteModel } from '@/types/rab';
import type { Item3 } from './rab3d';
import { bathHosts } from './rabBath';
import { clipHalf } from './rabClip';
import { pointInPoly, type Pt } from './rabGeom';
import { drawWallT, floorKey, layoutSite, roomPolyOf } from './rabPlan';

export const r2 = (v: number) => Math.round(v * 100) / 100;
export const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export type LandSide = 0 | 1 | 2 | 3;
export const LAND_SIDES: LandSide[] = [0, 1, 2, 3];
export const LAND_SIZE: [number, number] = [0.2, 60];
const OVAL_N = 32;
/** Jarak tarik magnet ke tepi ruangan & elemen lain (m). */
const SNAP = 0.15;

type Frame = Pick<RabLand, 'x' | 'y' | 'rot'>;
export const landWorld = (e: Frame, u: number, v: number): Pt => {
  const a = ((Number(e.rot) || 0) * Math.PI) / 180;
  return [r3(e.x + u * Math.cos(a) - v * Math.sin(a)), r3(e.y + u * Math.sin(a) + v * Math.cos(a))];
};
export const landLocal = (e: Frame, x: number, y: number): Pt => {
  const a = ((Number(e.rot) || 0) * Math.PI) / 180;
  const [dx, dy] = [x - e.x, y - e.y];
  return [dx * Math.cos(a) + dy * Math.sin(a), -dx * Math.sin(a) + dy * Math.cos(a)];
};

/** Garis tepi (lokal). */
export function landShape(e: RabLand): Pt[] {
  if (e.shape === 'BEBAS' && e.pts && e.pts.length >= 3) return e.pts;
  const [a, b] = [e.w / 2, e.l / 2];
  if (e.shape === 'OVAL' || e.kind === 'POHON') return Array.from({ length: OVAL_N }, (_, i) => [a * Math.cos((i / OVAL_N) * 2 * Math.PI), b * Math.sin((i / OVAL_N) * 2 * Math.PI)] as Pt);
  return [[-a, -b], [a, -b], [a, b], [-a, b]];
}
export const toWorld = (e: Frame, l: Pt[]): Pt[] => l.map((c) => landWorld(e, c[0], c[1]));
export const landPoly = (e: RabLand): Pt[] => toWorld(e, landShape(e));

export const signedArea = (l: Pt[]) => l.reduce((a, p, i) => a + p[0] * l[(i + 1) % l.length][1] - l[(i + 1) % l.length][0] * p[1], 0) / 2;
export const polyArea = (l: Pt[]) => Math.abs(signedArea(l));
export const polyLen = (l: Pt[]) => l.reduce((a, p, i) => a + Math.hypot(l[(i + 1) % l.length][0] - p[0], l[(i + 1) % l.length][1] - p[1]), 0);

/** Geser semua sisi sejauh `d` (+ = ke luar), sudut runcing dibatasi. */
export function offsetLoop(l: Pt[], d: number): Pt[] {
  const s = signedArea(l) >= 0 ? 1 : -1;
  const n = l.length;
  return l.map((p, i) => {
    const [a, b] = [l[(i + n - 1) % n], l[(i + 1) % n]];
    const nrm = (q: Pt, w: Pt): Pt => {
      const L = Math.hypot(w[0] - q[0], w[1] - q[1]) || 1;
      return [((w[1] - q[1]) / L) * s, (-(w[0] - q[0]) / L) * s];
    };
    const [m, k] = [nrm(a, p), nrm(p, b)];
    const c = Math.max(0.3, 1 + m[0] * k[0] + m[1] * k[1]);
    return [p[0] + ((m[0] + k[0]) * d) / c, p[1] + ((m[1] + k[1]) * d) / c] as Pt;
  });
}
/** Jarak ke dalam yang masih menyisakan ruang (m). */
export const maxInset = (e: RabLand) => Math.min(e.w, e.l) / 2 - 0.05;

// ---------------------------------------------------------------- luas bersih & potongan

const spans = (l: Pt[], y: number): [number, number][] => {
  const xs: number[] = [];
  for (let i = 0; i < l.length; i++) {
    const [p, q] = [l[i], l[(i + 1) % l.length]];
    if (p[1] > y !== q[1] > y) xs.push(p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1]));
  }
  xs.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
  return out;
};
const less = (a: [number, number][], b: [number, number][]) => {
  let out = a;
  for (const [p, q] of b) out = out.flatMap(([x, y]): [number, number][] => (q <= x || p >= y ? [[x, y]] : [[x, Math.min(y, p)], [Math.max(x, q), y]])).filter(([x, y]) => y - x > 1e-9);
  return out;
};
/** A dikurangi semua B: luasnya, dan potongannya sebagai bidang segi empat (tepat, dipotong di tiap titik sudut & persilangan). */
export function minusPolys(A: Pt[], B: Pt[][]): { area: number; quads: Pt[][] } {
  const box = (l: Pt[]) => [Math.min(...l.map((p) => p[0])), Math.min(...l.map((p) => p[1])), Math.max(...l.map((p) => p[0])), Math.max(...l.map((p) => p[1]))];
  const a = box(A);
  const near = B.filter((l) => {
    const b = box(l);
    return b[0] < a[2] && b[2] > a[0] && b[1] < a[3] && b[3] > a[1];
  });
  if (!near.length) return { area: polyArea(A), quads: [] };
  const all = [A, ...near];
  const ys = all.flat().map((p) => p[1]);
  const segs = all.flatMap((l, k) => l.map((p, i) => ({ k, p, q: l[(i + 1) % l.length] })));
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      const [s, t] = [segs[i], segs[j]];
      if (s.k === t.k) continue;
      const [ux, uy, vx, vy] = [s.q[0] - s.p[0], s.q[1] - s.p[1], t.q[0] - t.p[0], t.q[1] - t.p[1]];
      const den = ux * vy - uy * vx;
      if (Math.abs(den) < 1e-12) continue;
      const m = ((t.p[0] - s.p[0]) * vy - (t.p[1] - s.p[1]) * vx) / den;
      const n = ((t.p[0] - s.p[0]) * uy - (t.p[1] - s.p[1]) * ux) / den;
      if (m > 0 && m < 1 && n > 0 && n < 1) ys.push(s.p[1] + uy * m);
    }
  const Y = [...new Set(ys.map((y) => Math.round(y * 1e6) / 1e6))].sort((p, q) => p - q).filter((y) => y >= a[1] - 1e-6 && y <= a[3] + 1e-6);
  let area = 0;
  const quads: Pt[][] = [];
  for (let i = 0; i + 1 < Y.length; i++) {
    const [y0, y1] = [Y[i], Y[i + 1]];
    if (y1 - y0 < 1e-5) continue;
    const at = (y: number) => less(spans(A, y), near.flatMap((l) => spans(l, y)));
    const mid = at((y0 + y1) / 2);
    area += mid.reduce((s, [p, q]) => s + q - p, 0) * (y1 - y0);
    // Tepi lurus di dalam satu lapis: ambil dua ketinggian lalu perpanjang ke batas lapis.
    const h = y1 - y0;
    const [lo, hi] = [at(y0 + h * 0.25), at(y1 - h * 0.25)];
    if (lo.length !== mid.length || hi.length !== mid.length) continue;
    mid.forEach((_, k) => {
      const ex = (s: 0 | 1, t: number) => lo[k][s] + (hi[k][s] - lo[k][s]) * t;
      const quad: Pt[] = [[ex(0, -0.5), y0], [ex(1, -0.5), y0], [ex(1, 1.5), y1], [ex(0, 1.5), y1]];
      quads.push(quad);
    });
  }
  return { area, quads };
}
export const overlapArea = (a: Pt[], b: Pt[]) => polyArea(a) - minusPolys(a, [b]).area;

// ---------------------------------------------------------------- ubah bentuk

/** BEBAS: titik tengah & ukuran selalu mengikuti kotak pembatas titik-titiknya. */
export function recenter(e: RabLand): RabLand {
  if (e.shape !== 'BEBAS' || !e.pts?.length) return e;
  const [us, vs] = [e.pts.map((p) => p[0]), e.pts.map((p) => p[1])];
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const [cu, cv] = [(u0 + u1) / 2, (v0 + v1) / 2];
  const [x, y] = landWorld(e, cu, cv);
  return { ...e, x, y, w: r3(u1 - u0), l: r3(v1 - v0), pts: e.pts.map((p) => [r3(p[0] - cu), r3(p[1] - cv)]) };
}
export const outwardOf = (e: Frame, s: LandSide): Pt => landWorld({ x: 0, y: 0, rot: e.rot }, ...(([[0, 1], [1, 0], [0, -1], [-1, 0]] as Pt[])[s]));
export const sideMid = (e: RabLand, s: LandSide): Pt => landWorld(e, ...(([[0, e.l / 2], [e.w / 2, 0], [0, -e.l / 2], [-e.w / 2, 0]] as Pt[])[s]));

/** Garis tepi tegak & mendatar yang bisa ditempeli: muka luar ruangan dan tepi elemen lain. */
function marks(site: RabSiteModel, e: RabLand): { x: number[]; y: number[] } {
  const out = { x: [] as number[], y: [] as number[] };
  const pos = layoutSite(site);
  const t2 = drawWallT(site) / 2;
  const put = (l: Pt[], k: number) => {
    const [xs, ys] = [l.map((p) => p[0]), l.map((p) => p[1])];
    for (const s of [-k, k]) {
      out.x.push(Math.min(...xs) + s, Math.max(...xs) + s);
      out.y.push(Math.min(...ys) + s, Math.max(...ys) + s);
      if (!k) break;
    }
  };
  for (const r of site.rooms) if (floorKey(r) === e.floor && pos.get(r.id)) put(roomPolyOf(r, pos.get(r.id)!), r.area ? 0 : t2);
  for (const o of site.land || []) if (o.floor === e.floor && o.id !== e.id && o.kind !== 'POHON') put(landPoly(o), 0);
  return out;
}
const pull = (v: number[], m: number[]): number => {
  let best = 0;
  let gap = SNAP;
  for (const a of v) for (const b of m) if (Math.abs(b - a) < gap) [gap, best] = [Math.abs(b - a), b - a];
  return best;
};
export function moveLand(site: RabSiteModel, e: RabLand, x: number, y: number, free = false): RabLand {
  const q = (v: number) => (free ? r2(v) : Math.round(v * 20) / 20);
  const n = { ...e, x: q(x), y: q(y) };
  if (free || e.kind === 'POHON') return n;
  const P = landPoly({ ...e, x, y });
  const m = marks(site, e);
  const [xs, ys] = [P.map((p) => p[0]), P.map((p) => p[1])];
  const [dx, dy] = [pull([Math.min(...xs), Math.max(...xs)], m.x), pull([Math.min(...ys), Math.max(...ys)], m.y)];
  return { ...n, x: dx ? r3(x + dx) : n.x, y: dy ? r3(y + dy) : n.y };
}
export const landLimits = (e: Pick<RabLand, 'kind'>): [number, number] => (e.kind === 'POHON' ? [0.5, 15] : e.kind === 'POT' ? [0.25, 20] : e.kind === 'IKAN' ? [0.8, 30] : e.kind === 'RENANG' ? [1.5, 50] : LAND_SIZE);
/** Tarik satu sisi sejauh `d` ke luar; sisi seberangnya diam (pohon: tajuknya membesar dari tengah). */
export function sizeLand(site: RabSiteModel, e: RabLand, s: LandSide, d: number, free = false): RabLand {
  const [lo, hi] = landLimits(e);
  const step = free ? 100 : 20;
  if (e.kind === 'POHON') {
    const w = r3(clamp(Math.round((e.w + 2 * d) * step) / step, lo, hi));
    return { ...e, w, l: w };
  }
  const from = s % 2 ? e.w : e.l;
  let to = Math.round((from + d) * step) / step;
  const o = outwardOf(e, s);
  const axis: 0 | 1 | -1 = Math.abs(o[0]) > 0.999 ? 0 : Math.abs(o[1]) > 0.999 ? 1 : -1;
  if (!free && axis !== -1) {
    const m = marks(site, e);
    const at = sideMid(e, s)[axis] + o[axis] * d;
    const k = pull([at], axis ? m.y : m.x);
    if (k) to = from + d + k * o[axis];
  }
  to = r3(clamp(to, lo, hi));
  return resize(e, s % 2 ? to : e.w, s % 2 ? e.l : to, s);
}
/** Ubah ukuran dengan satu sisi diam; bentuk bebas ikut diregangkan. */
export function resize(e: RabLand, w: number, l: number, s?: LandSide): RabLand {
  const [lo, hi] = landLimits(e);
  const [W, L] = [r3(clamp(w, lo, hi)), r3(clamp(l, lo, hi))];
  if (e.kind === 'POHON') return { ...e, w: W, l: W };
  const o = s == null ? [0, 0] : ([[0, 1], [1, 0], [0, -1], [-1, 0]] as Pt[])[s];
  const [x, y] = landWorld(e, (o[0] * (W - e.w)) / 2, (o[1] * (L - e.l)) / 2);
  const pts = e.pts?.map(([u, v]): [number, number] => [r3((u * W) / (e.w || 1)), r3((v * L) / (e.l || 1))]);
  return { ...e, x, y, w: W, l: L, ...(pts ? { pts } : {}) };
}
export function setShape(e: RabLand, k: 'KOTAK' | 'OVAL' | 'BEBAS'): RabLand {
  const { shape: _s, pts: _p, ...o } = e;
  if (e.shape === 'BEBAS' && k === 'BEBAS') return e;
  if (k !== 'BEBAS' || e.shape === 'OVAL') delete o.inf;
  if (k === 'KOTAK') return o;
  if (k === 'OVAL') return { ...o, shape: 'OVAL' };
  // Oval menjadi 8 titik, kotak menjadi 4 titik.
  const src = landShape(e);
  return recenter({ ...o, shape: 'BEBAS', pts: (e.shape === 'OVAL' ? src.filter((_, i) => i % 4 === 0) : src).map((p) => [r3(p[0]), r3(p[1])]) });
}
/** Sisi infinity ikut menyesuaikan saat titik ditambah / dihapus atau dicerminkan. */
export const infAdd = (inf: number[] | undefined, i: number) => inf?.flatMap((k) => (k < i ? [k] : k === i ? [i, i + 1] : [k + 1]));
export const infDrop = (inf: number[] | undefined, i: number, n: number) => inf && [...new Set(inf.filter((k) => k !== i).map((k) => (k > i ? k - 1 : k)))].filter((k) => k < n - 1);
export const infFlip = (inf: number[] | undefined, n: number, pts: boolean) => inf?.map((k) => (pts ? (n - 2 - k + n) % n : k === 1 ? 3 : k === 3 ? 1 : k));
const crossing = (l: Pt[]) => {
  const n = l.length;
  const cr = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, d] = [l[i], l[i + 1], l[j], l[(j + 1) % n]];
      if (cr(a, b, c) * cr(a, b, d) < 0 && cr(c, d, a) * cr(c, d, b) < 0) return true;
    }
  return false;
};
/** Seret satu titik; null = bentuknya jadi menyilang atau terlalu kecil. Tetap sejajar titik tetangga bila hampir lurus. */
export function dotLand(e: RabLand, i: number, x: number, y: number, free = false): RabLand | null {
  if (!e.pts) return null;
  let [u, v] = landLocal(e, x, y);
  const n = e.pts.length;
  if (!free) {
    [u, v] = [Math.round(u * 20) / 20, Math.round(v * 20) / 20];
    for (const q of [e.pts[(i + n - 1) % n], e.pts[(i + 1) % n]]) {
      if (Math.abs(q[0] - u) < 0.08) u = q[0];
      if (Math.abs(q[1] - v) < 0.08) v = q[1];
    }
  }
  const pts = e.pts.map((p, k): [number, number] => (k === i ? [r3(u), r3(v)] : p));
  if (crossing(pts) || polyArea(pts) < 0.05) return null;
  return recenter({ ...e, pts });
}
export function addDot(e: RabLand, i: number): RabLand {
  if (!e.pts) return e;
  const [p, q] = [e.pts[i], e.pts[(i + 1) % e.pts.length]];
  return { ...e, ...(e.inf ? { inf: infAdd(e.inf, i) } : {}), pts: [...e.pts.slice(0, i + 1), [r3((p[0] + q[0]) / 2), r3((p[1] + q[1]) / 2)], ...e.pts.slice(i + 1)] };
}
export function dropDot(e: RabLand, i: number): RabLand {
  if (!e.pts || e.pts.length <= 3) return e;
  const pts = e.pts.filter((_, k) => k !== i);
  return crossing(pts) || polyArea(pts) < 0.05 ? e : recenter({ ...e, ...(e.inf ? { inf: infDrop(e.inf, i, e.pts.length) } : {}), pts });
}
/** Dicerminkan kiri-kanan (unit salinan). */
export const mirrorLand = (e: RabLand): RabLand => ({ ...e, ...(e.rot ? { rot: -e.rot } : {}), ...(e.kind === 'RENANG' ? { rev: !e.rev || undefined, ...(e.inf ? { inf: infFlip(e.inf, e.pts?.length ?? 4, !!e.pts) } : {}) } : {}), ...(e.pts ? { pts: e.pts.map((p): [number, number] => [-p[0], p[1]]).reverse() } : {}) });

/** Tepinya menembus dinding ruangan? */
export function hitsWall(site: RabSiteModel, e: RabLand, poly = landPoly(e)): boolean {
  const P = offsetLoop(poly, -0.03);
  const hosts = bathHosts(site).filter((h) => h.floor === e.floor);
  const n = P.length;
  for (let i = 0; i < n; i++) {
    const [a, b] = [P[i], P[(i + 1) % n]];
    const k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1));
    for (let j = 0; j < k; j++) {
      const [x, y] = [a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k];
      for (const h of hosts) {
        const [dx, dy] = [x - h.f.A[0], y - h.f.A[1]];
        const o = dx * h.f.d[0] + dy * h.f.d[1];
        if (o > 0 && o < h.f.len && Math.abs(dx * h.f.n[0] + dy * h.f.n[1]) < h.t2) return true;
      }
    }
  }
  return false;
}
/** Ruangan (bukan Area) di bawah titik ini. */
export function roomUnder(site: RabSiteModel, floor: number, x: number, y: number, area = false) {
  const pos = layoutSite(site);
  return site.rooms.find((r) => !!r.area === area && floorKey(r) === floor && pos.get(r.id) && pointInPoly(roomPolyOf(r, pos.get(r.id)!), x, y));
}

/** Lubangi lantai ruangan yang ditembus kolam (diubah di tempat). */
export function cutPits(items: Item3[], floor: number, pits: Pt[][]) {
  if (!pits.length) return;
  for (const it of items) {
    if (it.kind !== 'FLOOR' || it.floor !== floor || it.solid.type !== 'prism') continue;
    const s = it.solid;
    const ccw = signedArea(s.poly) >= 0 ? 1 : -1;
    const add: Pt[][] = [];
    for (const h of pits) {
      let q = h;
      // Kolam yang keluar dari ruangan dipotong di tepinya (disisakan 2 mm supaya lubangnya tetap di dalam).
      for (let i = 0; i < s.poly.length && q.length; i++) {
        const [a, b] = [s.poly[i], s.poly[(i + 1) % s.poly.length]];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 1e-6) continue;
        if (q.every((p) => pointInPoly(s.poly, p[0], p[1]))) break;
        q = clipHalf(q, (p) => (ccw * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]))) / L - 0.002);
      }
      if (q.length >= 3 && polyArea(q) > 1e-3 && !s.holes?.some((o) => overlapArea(q, o) > 1e-4)) add.push(q);
    }
    if (add.length) it.solid = { ...s, holes: [...(s.holes || []), ...add] };
  }
}
