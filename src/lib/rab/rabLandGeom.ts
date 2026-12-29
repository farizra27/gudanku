/** Bentuk elemen taman & kolam: kotak, oval, atau titik bebas. Koordinat lokal: u = searah w, v = searah l, pusat di tengah. */
import type { RabLand, RabSiteModel } from '@/types/rab';
import type { Item3 } from './rab3d';
import { offsetPoly } from './rab3dGeom';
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
/** 29 Des: sisi ikut miring mengikuti dinding / elemen yang ditempeli bila beda arahnya sampai segini (derajat). */
const TURN = 20;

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
interface Seg {
  a: Pt;
  b: Pt;
  /** Ujungnya sudut sungguhan (tepi oval tidak punya sudut). */
  corner: boolean;
}
/** Kotak yang membungkus elemen; bentuk bebas memakai titik-titiknya sendiri. */
const boxPoly = (e: RabLand): Pt[] => (e.shape === 'BEBAS' ? landPoly(e) : ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Pt[]).map(([i, j]) => landWorld(e, (i * e.w) / 2, (j * e.l) / 2)));
const isRound = (e: RabLand) => e.shape === 'OVAL';
/** 29 Des: sisi yang bisa ditempeli: muka luar & dalam dinding ruangan, tepi Area, dan sisi elemen lain. Miring pun bisa. */
const segCache = new WeakMap<RabSiteModel, Map<string, Seg[]>>();
function landSegs(site: RabSiteModel, e: RabLand): Seg[] {
  let c = segCache.get(site);
  if (!c) segCache.set(site, (c = new Map()));
  const key = `${e.floor}|${e.id}`;
  const hit = c.get(key);
  if (hit) return hit;
  const out: Seg[] = [];
  const put = (l: Pt[], corner = true) => l.forEach((a, i) => {
    const b = l[(i + 1) % l.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.05) out.push({ a, b, corner });
  });
  const pos = layoutSite(site);
  const t2 = drawWallT(site) / 2;
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc || floorKey(r) !== e.floor) continue;
    const poly = roomPolyOf(r, rc);
    // Sisi Tanpa Dinding ditempeli di tepi lantainya, sisi berdinding di muka luar dindingnya.
    const off = poly.map((_, i) => (r.sides[i] === 'TERBUKA' || (r.area && !r.sides[i]) ? 0 : t2));
    put(offsetPoly(poly, off));
    if (!r.area && off.some((v) => v > 0)) put(offsetLoop(poly, -t2));
  }
  for (const o of site.land || []) if (o.floor === e.floor && o.id !== e.id && o.kind !== 'POHON') put(boxPoly(o), !isRound(o));
  c.set(key, out);
  return out;
}
const unit = (a: Pt, b: Pt): [number, number, number] => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / L, (b[1] - a[1]) / L, L];
};
/** Selisih arah dua garis (derajat, -90..90). */
const angDiff = (a: [number, number, number], b: [number, number, number]) => {
  const d = ((Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0])) * 180) / Math.PI;
  return ((((d + 90) % 180) + 180) % 180) - 90;
};
/** Geseran terdekat di sepanjang (ux, uy) supaya sudut / sisi elemen bertemu sudut / sisi sasaran. */
function slideTo(P: Pt[], segs: Seg[], u: Pt, from: Seg): number {
  let best = 0;
  let gap = SNAP;
  const n: Pt = [-u[1], u[0]];
  const s = (q: Pt) => q[0] * u[0] + q[1] * u[1];
  const o = (q: Pt) => q[0] * n[0] + q[1] * n[1];
  const c0 = o(from.a);
  const take = (d: number) => {
    if (Math.abs(d) < gap) [gap, best] = [Math.abs(d), d];
  };
  const edge = P.filter((q) => Math.abs(o(q) - c0) < 0.02).map(s);
  const [o0, o1] = [Math.min(...P.map(o)), Math.max(...P.map(o))];
  const [s0, s1] = [Math.min(...P.map(s)), Math.max(...P.map(s))];
  for (const g of segs) {
    // Sudut ke sudut di garis yang sama.
    if (g.corner) for (const q of [g.a, g.b]) if (Math.abs(o(q) - c0) < 0.02) for (const v of edge) take(s(q) - v);
    // Sisi tegak lurus: ujung elemen berhenti di muka dinding / elemen sebelahnya.
    if (Math.abs(s(g.a) - s(g.b)) < 0.01 && Math.max(o(g.a), o(g.b)) > o0 + 0.03 && Math.min(o(g.a), o(g.b)) < o1 - 0.03) for (const v of [s0, s1]) take(s(g.a) - v);
  }
  return best;
}
/** Tempelkan sisi (atau sudut) elemen ke sisi terdekat; null = tidak ada yang cukup dekat. */
function attach(site: RabSiteModel, e: RabLand): { e: RabLand; dir: Pt | null; slid: boolean } | null {
  const segs = landSegs(site, e);
  if (!segs.length) return null;
  const P0 = boxPoly(e);
  const reach = Math.hypot(e.w, e.l) / 2 + 2 * SNAP;
  const near = segs.filter((g) => {
    const [ux, uy, L] = unit(g.a, g.b);
    const t = clamp((e.x - g.a[0]) * ux + (e.y - g.a[1]) * uy, 0, L);
    return Math.hypot(g.a[0] + ux * t - e.x, g.a[1] + uy * t - e.y) < reach;
  });
  let best: { k: number; e: RabLand; dir: Pt; seg: Seg } | null = null;
  const turned = new Map<number, Pt[]>();
  for (const g of near) {
    const gu = unit(g.a, g.b);
    for (let i = 0; i < P0.length; i++) {
      const d = angDiff(unit(P0[i], P0[(i + 1) % P0.length]), gu);
      if (Math.abs(d) > (isRound(e) && e.w === e.l ? 0.05 : TURN)) continue;
      const rot = Math.abs(d) < 0.05 ? e.rot : r3(((Number(e.rot) || 0) + d + 360) % 360) || undefined;
      const key = Math.round(d * 100);
      const P = turned.get(key) ?? boxPoly({ ...e, rot });
      turned.set(key, P);
      const [A, B] = [P[i], P[(i + 1) % P.length]];
      const off = (q: Pt) => -(q[0] - g.a[0]) * gu[1] + (q[1] - g.a[1]) * gu[0];
      const along = (q: Pt) => (q[0] - g.a[0]) * gu[0] + (q[1] - g.a[1]) * gu[1];
      const dist = (off(A) + off(B)) / 2;
      if (Math.abs(dist) >= SNAP) continue;
      if (Math.min(gu[2], Math.max(along(A), along(B))) - Math.max(0, Math.min(along(A), along(B))) < -SNAP) continue;
      const k = Math.abs(dist) + Math.abs(d) * 0.004;
      if (!best || k < best.k - 1e-6) best = { k, dir: [gu[0], gu[1]], seg: g, e: { ...e, rot, x: r3(e.x + gu[1] * dist), y: r3(e.y - gu[0] * dist) } };
    }
  }
  if (best) {
    const s = slideTo(boxPoly(best.e), near, best.dir, best.seg);
    const n = best.e;
    if (!n.rot) delete n.rot;
    return { e: s ? { ...n, x: r3(n.x + best.dir[0] * s), y: r3(n.y + best.dir[1] * s) } : n, dir: best.dir, slid: s !== 0 };
  }
  if (isRound(e)) return null;
  // Arahnya terlalu beda: cukup sudutnya yang menempel, ke sudut lebih dulu lalu ke sisi.
  let gap = SNAP;
  let mv: Pt | null = null;
  for (const only of [true, false]) {
    for (const q of P0)
      for (const g of near) {
        const [ux, uy, L] = unit(g.a, g.b);
        const t = (q[0] - g.a[0]) * ux + (q[1] - g.a[1]) * uy;
        const at: Pt[] = only ? (g.corner ? [g.a, g.b] : []) : t > 0 && t < L ? [[g.a[0] + ux * t, g.a[1] + uy * t]] : [];
        for (const w of at) {
          const d = Math.hypot(w[0] - q[0], w[1] - q[1]);
          if (d < gap) [gap, mv] = [d, [w[0] - q[0], w[1] - q[1]]];
        }
      }
    if (mv) return { e: { ...e, x: r3(e.x + mv[0]), y: r3(e.y + mv[1]) }, dir: null, slid: true };
  }
  return null;
}
/** Bagian sisi & sudut yang sedang menempel, untuk ditandai saat diseret. */
export function landTouch(site: RabSiteModel, e: RabLand): { lines: [Pt, Pt][]; dots: Pt[] } {
  const out = { lines: [] as [Pt, Pt][], dots: [] as Pt[] };
  if (e.kind === 'POHON') return out;
  const P = boxPoly(e);
  for (const g of landSegs(site, e)) {
    const gu = unit(g.a, g.b);
    P.forEach((A, i) => {
      const B = P[(i + 1) % P.length];
      if (g.corner) for (const q of [g.a, g.b]) if (Math.hypot(q[0] - A[0], q[1] - A[1]) < 0.006) out.dots.push(A);
      const f = (q: Pt): [number, number] => [(q[0] - g.a[0]) * gu[0] + (q[1] - g.a[1]) * gu[1], -(q[0] - g.a[0]) * gu[1] + (q[1] - g.a[1]) * gu[0]];
      const [a, b] = [f(A), f(B)];
      if (Math.abs(a[1]) > 0.006 || Math.abs(b[1]) > 0.006) return;
      const [t0, t1] = [Math.max(0, Math.min(a[0], b[0])), Math.min(gu[2], Math.max(a[0], b[0]))];
      if (t1 - t0 > 0.02) out.lines.push([[g.a[0] + gu[0] * t0, g.a[1] + gu[1] * t0], [g.a[0] + gu[0] * t1, g.a[1] + gu[1] * t1]]);
    });
  }
  return out;
}
export function moveLand(site: RabSiteModel, e: RabLand, x: number, y: number, free = false): RabLand {
  const q = (v: number) => (free ? r2(v) : Math.round(v * 20) / 20);
  const n = { ...e, x: q(x), y: q(y) };
  if (free || e.kind === 'POHON') return n;
  const hit = attach(site, { ...e, x, y });
  if (hit) {
    // Menempel ke dinding lurus tanpa bertemu sudut: arah satunya tetap ke kelipatan 5 cm / sejajar elemen lain.
    if (hit.slid || !hit.dir || hit.e.rot !== e.rot) return hit.e;
    const ax: 0 | 1 | null = Math.abs(hit.dir[0]) > 0.9999 ? 0 : Math.abs(hit.dir[1]) > 0.9999 ? 1 : null;
    if (ax == null) return hit.e;
    const v = boxPoly(hit.e).map((c) => c[ax]);
    const d = pull([Math.min(...v), Math.max(...v)], marks(site, e)[ax ? 'y' : 'x']);
    return ax ? { ...hit.e, y: d ? r3(y + d) : n.y } : { ...hit.e, x: d ? r3(x + d) : n.x };
  }
  const P = landPoly({ ...e, x, y });
  const m = marks(site, e);
  const [xs, ys] = [P.map((p) => p[0]), P.map((p) => p[1])];
  const [dx, dy] = [pull([Math.min(...xs), Math.max(...xs)], m.x), pull([Math.min(...ys), Math.max(...ys)], m.y)];
  return { ...n, x: dx ? r3(x + dx) : n.x, y: dy ? r3(y + dy) : n.y };
}
export const landLimits = (e: Pick<RabLand, 'kind'>): [number, number] => (e.kind === 'POHON' ? [0.5, 15] : e.kind === 'POT' ? [0.25, 20] : e.kind === 'IKAN' ? [0.8, 30] : e.kind === 'RENANG' ? [1.5, 50] : LAND_SIZE);
/** Jarak tarik (mendekati `d`) yang membuat sisi atau sudutnya tepat menyentuh sasaran; null = tidak ada yang dekat. */
function sideStop(site: RabSiteModel, e: RabLand, s: LandSide, o: Pt, d: number): number | null {
  if (e.shape === 'BEBAS') return null;
  const half = (s % 2 ? e.l : e.w) / 2;
  const m = sideMid(e, s);
  const u: Pt = [-o[1], o[0]];
  let best: number | null = null;
  let gap = SNAP;
  const take = (t: number) => {
    if (Math.abs(t - d) < gap) [gap, best] = [Math.abs(t - d), t];
  };
  for (const g of landSegs(site, e)) {
    const f = (q: Pt): [number, number] => [(q[0] - m[0]) * o[0] + (q[1] - m[1]) * o[1], (q[0] - m[0]) * u[0] + (q[1] - m[1]) * u[1]];
    const [a, b] = [f(g.a), f(g.b)];
    const [w0, w1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    if (Math.abs(a[0] - b[0]) < 0.004) {
      if (w1 > -half - SNAP && w0 < half + SNAP) take((a[0] + b[0]) / 2);
      continue;
    }
    if (isRound(e)) continue;
    // Sudut yang lebih dulu menyentuh sisi miring.
    for (const v of [-half, half]) if (v >= w0 && v <= w1 && w1 - w0 > 0.02) take(a[0] + ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]));
  }
  return best;
}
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
  // 29 Des: sisi yang ditarik berhenti di dinding / elemen di depannya, juga yang miring.
  const stop = free ? null : sideStop(site, e, s, o, d);
  if (stop != null) to = from + stop;
  else if (!free && axis !== -1) {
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
/** Titik menempel ke sudut terdekat, lalu ke sisi terdekat. */
function pointSnap(site: RabSiteModel, e: RabLand, x: number, y: number): Pt | null {
  let best: Pt | null = null;
  let gap = SNAP;
  const segs = landSegs(site, e);
  const take = (q: Pt) => {
    const d = Math.hypot(q[0] - x, q[1] - y);
    if (d < gap) [gap, best] = [d, q];
  };
  for (const g of segs) if (g.corner) [g.a, g.b].forEach(take);
  if (best) return best;
  for (const g of segs) {
    const [ux, uy, L] = unit(g.a, g.b);
    const t = (x - g.a[0]) * ux + (y - g.a[1]) * uy;
    if (t > 0 && t < L) take([g.a[0] + ux * t, g.a[1] + uy * t]);
  }
  return best;
}
/** Seret satu titik; null = bentuknya jadi menyilang atau terlalu kecil. Tetap sejajar titik tetangga bila hampir lurus. */
export function dotLand(e: RabLand, i: number, x: number, y: number, free = false, site?: RabSiteModel): RabLand | null {
  if (!e.pts) return null;
  const at = !free && site ? pointSnap(site, e, x, y) : null;
  let [u, v] = landLocal(e, ...(at ?? [x, y]));
  const n = e.pts.length;
  if (!free && !at) {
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
