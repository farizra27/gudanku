/**
 * Pemipaan otomatis: pencari jalur. Jaringan titik siku (x, y, tingkat elevasi) dari muka dinding semua lantai; jalur termurah
 * menyusuri dinding, belok seperlunya, dan naik/turun hanya di muka dinding yang tidak ada pintu/jendelanya.
 */
import type { RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, floorsOf, layoutSite, placeOpenings, roomPolyOf, type Rect } from './rabPlan';
import { ceilingClear } from './rabFloorFinish';
import { floorBases, floorWallH } from './rabElevation';
import { roomOpenIntervals } from './rabRooms';
import { linePoint, pointInPoly, sideFromTo, type Pt } from './rabGeom';

interface Face {
  A: Pt;
  u: Pt;
  n: Pt;
  len: number;
  /** Rentang pintu/jendela/bukaan (m dari A). */
  gaps: [number, number][];
}
interface Storey {
  polys: Pt[][];
  faces: Face[];
}
/** Bentuk rumah yang dipakai semua jaringan pipa. */
export interface House {
  floors: number[];
  lowest: number;
  base: Map<number, number>;
  /** Puncak dinding (bawah balok) tiap lantai. */
  top: Map<number, number>;
  /** Elevasi plafon tertinggi tiap lantai (tanpa plafon: dianggap 15 cm di bawah balok). */
  ceil: Map<number, number>;
  /** Sisi bawah pelat lantai di atasnya. */
  under: Map<number, number>;
  st: Map<number, Storey>;
  k: number;
  pos: Map<string, Rect>;
  roof?: number;
}

export function houseOf(site: RabSiteModel): House {
  const pos = layoutSite(site);
  const floors = floorsOf(site);
  const base = floorBases(site);
  const st = new Map<number, Storey>(floors.map((f) => [f, { polys: [], faces: [] }]));
  const ops = placeOpenings(site, pos);
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    const s = st.get(floorKey(r));
    if (!rc || !s) continue;
    const pl = roomPolyOf(r, rc);
    s.polys.push(pl);
    pl.forEach((_, i) => {
      if (r.sides[i] == null || r.sides[i] === 'TERBUKA') return;
      const [ia, ib] = sideFromTo(pl.length, i);
      const [A, B] = [pl[ia], pl[ib]];
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (len < 0.05) return;
      const u: Pt = [(B[0] - A[0]) / len, (B[1] - A[1]) / len];
      const m: Pt = [(A[0] + B[0]) / 2 - u[1] * 0.02, (A[1] + B[1]) / 2 + u[0] * 0.02];
      const n: Pt = pointInPoly(pl, m[0], m[1]) ? [-u[1], u[0]] : [u[1], -u[0]];
      s.faces.push({ A, u, n, len, gaps: roomOpenIntervals(r, i, len).map(([a, b]) => [a, b] as [number, number]) });
    });
  }
  for (const o of ops) {
    const r = site.rooms.find((x) => x.id === o.room_id);
    const s = r && st.get(floorKey(r));
    if (!s) continue;
    const [P, Q] = [linePoint(o.o, o.c, o.a, o.ang), linePoint(o.o, o.c, o.b, o.ang)];
    // Pintu/jendela melubangi semua muka dinding yang segaris (kedua ruangan).
    for (const f of s.faces) {
      const t = [P, Q].map((p) => ({ a: (p[0] - f.A[0]) * f.u[0] + (p[1] - f.A[1]) * f.u[1], d: Math.abs((p[0] - f.A[0]) * f.n[0] + (p[1] - f.A[1]) * f.n[1]) }));
      if (t[0].d > 0.12 || t[1].d > 0.12) continue;
      const [a, b] = [Math.min(t[0].a, t[1].a), Math.max(t[0].a, t[1].a)];
      if (b > 0 && a < f.len) f.gaps.push([a - 0.04, b + 0.04]);
    }
  }
  const top = new Map(floors.map((f) => [f, (base.get(f) ?? 0) + floorWallH(site, f)]));
  const ceil = new Map(floors.map((f) => {
    const c = site.rooms.filter((r) => floorKey(r) === f && !r.area).map((r) => ceilingClear(site, r)).filter((v) => v > 0.001);
    return [f, top.get(f)! - (c.length ? Math.min(...c) : 0.15)];
  }));
  const slab = Number(site.structure?.slab_t) || 0.12;
  const under = new Map(floors.map((f, i) => [f, floors[i + 1] != null ? base.get(floors[i + 1])! - slab : Infinity]));
  return { floors, lowest: Math.min(...floors), base, top, ceil, under, st, k: drawWallT(site) / 2, pos, ...(site.rooftop?.floor != null ? { roof: site.rooftop.floor } : {}) };
}

/**
 * Tingkat elevasi: UNDER = tertanam di tanah, SLAB = di atas pelat, LOW = 50 cm di dinding, TOP = pipa buang di atas plafon;
 * pipa air bersih: TOP = di dalam dinding tepat di bawah balok, CEIL = menyeberang ruangan di atas plafon.
 */
export type LevelKind = 'UNDER' | 'SLAB' | 'LOW' | 'TOP' | 'CEIL';
export interface Level {
  kind: LevelKind;
  f: number;
  z: number;
}
/** Pipa tegak yang sudah dipakai jaringan lain. */
export type Taken = [x: number, y: number, z0: number, z1: number];
type Box = [x: number, y: number, r: number];

const IN_FACE = 1;
const IN_GAP = 2;
const IN_WALL = 4;
const IN_ROOM = 8;
/** Pertemuan dua dinding (kolom). */
const IN_COL = 16;

class Heap {
  private k: number[] = [];
  private v: number[] = [];
  get size() {
    return this.k.length;
  }
  push(key: number, val: number) {
    const { k, v } = this;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop(): [number, number] {
    const { k, v } = this;
    const out: [number, number] = [k[0], v[0]];
    const key = k.pop()!;
    const val = v.pop()!;
    const n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= key) break;
        k[i] = k[c];
        v[i] = v[c];
        i = c;
      }
      k[i] = key;
      v[i] = val;
    }
    return out;
  }
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export class PipeRouter {
  readonly xs: number[];
  readonly ys: number[];
  private readonly nx: number;
  private readonly ny: number;

  /** `off` = jarak as pipa dari muka dinding; `lane` = jarak pipa tegak dari sudut supaya tidak bertumpuk dengan jaringan lain. */
  constructor(
    private readonly h: House,
    readonly levels: Level[],
    private readonly off: number,
    lane: number,
    pts: Pt[],
    private readonly taken: Taken[],
    private readonly boxes: Box[],
    /** Pipa tertanam di tengah dinding (air bersih). */
    private readonly inWall = false,
  ) {
    const [X, Y]: number[][] = [[], []];
    for (const s of h.st.values())
      for (const f of s.faces) {
        const [ax, c] = Math.abs(f.u[0]) < 0.02 ? [X, f.A[0]] : Math.abs(f.u[1]) < 0.02 ? [Y, f.A[1]] : [null, 0];
        if (ax) for (const d of inWall ? [0, h.k + lane] : lane > 0 ? [h.k + off, h.k + off + lane] : [h.k + off]) ax.push(r3(c - d), r3(c + d));
      }
    const uniq = (a: number[], extra: number[]) => {
      const base = [...new Set(a)].sort((p, q) => p - q).filter((v, i, l) => !i || v - l[i - 1] > 0.004);
      for (const e of extra) if (!base.some((b) => Math.abs(b - e) < 0.03)) base.push(r3(e));
      return base.sort((p, q) => p - q);
    };
    this.xs = uniq(X, pts.map((p) => p[0]));
    this.ys = uniq(Y, pts.map((p) => p[1]));
    this.nx = this.xs.length;
    this.ny = this.ys.length;
  }

  /** Simpul terdekat dari titik denah di tingkat `l`. */
  node(p: Pt, l: number): number {
    const near = (a: number[], v: number) => a.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(a[b] - v) ? i : b), 0);
    return (l * this.ny + near(this.ys, p[1])) * this.nx + near(this.xs, p[0]);
  }
  at(id: number): [number, number, number] {
    const ix = id % this.nx;
    const r = Math.floor(id / this.nx);
    return [this.xs[ix], this.ys[r % this.ny], this.levels[Math.floor(r / this.ny)].z];
  }
  level(id: number): Level {
    return this.levels[Math.floor(id / this.nx / this.ny)];
  }

  private flags(f: number, x: number, y: number): number {
    const s = this.h.st.get(f);
    if (!s) return 0;
    let o = 0;
    const d0 = this.inWall ? 0 : this.h.k + this.off;
    let along: Pt | null = null;
    for (const q of s.faces) {
      const [dx, dy] = [x - q.A[0], y - q.A[1]];
      const t = dx * q.u[0] + dy * q.u[1];
      if (t < -d0 - 0.02 || t > q.len + d0 + 0.02) continue;
      const d = Math.abs(dx * q.n[0] + dy * q.n[1]);
      if (d > d0 + 0.045) continue;
      if (this.inWall && t > -0.02 && t < q.len + 0.02) {
        if (along && Math.abs(along[0] * q.u[0] + along[1] * q.u[1]) < 0.9) o |= IN_COL;
        along = q.u;
      }
      if (!this.inWall && d < this.h.k) o |= IN_WALL;
      else if (q.gaps.some(([a, b]) => t > a && t < b)) o |= IN_GAP;
      else o |= IN_FACE;
    }
    if (s.polys.some((p) => pointInPoly(p, x, y))) o |= IN_ROOM;
    return o;
  }

  /** Biaya per meter jalur mendatar dengan titik tengah (x, y). */
  private flat(l: Level, x: number, y: number): number {
    const c = this.flags(l.f, x, y);
    if (this.inWall && l.kind !== 'UNDER') {
      const wall = c & (IN_FACE | IN_GAP);
      if (l.kind === 'SLAB') return wall ? 1.7 : c & IN_ROOM ? 1.2 : 15;
      if (l.kind === 'LOW') return c & IN_GAP ? 40 : wall ? 1.1 : 40;
      if (l.kind === 'TOP') return wall ? 1 : 40;
      return wall ? 3 : c & IN_ROOM ? 1.6 : 14;
    }
    if (l.kind === 'UNDER') {
      const hit = this.boxes.some(([bx, by, r]) => Math.abs(x - bx) < r && Math.abs(y - by) < r);
      return hit ? 40 : c & IN_FACE ? (this.inWall ? 3 : 1) : c & IN_ROOM ? 1.4 : 1.2;
    }
    if (l.kind === 'SLAB') return c & IN_FACE ? 1 : c & IN_ROOM ? 1.3 : 15;
    if (l.kind === 'TOP') return c & (IN_FACE | IN_GAP) ? (c & IN_ROOM ? 1 : 1.6) : c & (IN_ROOM | IN_WALL) ? 2.5 : 14;
    return c & IN_GAP ? 40 : c & IN_FACE ? (c & IN_ROOM ? 1.2 : 2.4) : c & IN_WALL ? 3 : 40;
  }

  /** Biaya per meter pipa tegak antara dua tingkat berurutan. */
  private rise(a: Level, b: Level, x: number, y: number): number {
    const own = this.taken.some(([tx, ty, z0, z1]) => Math.abs(tx - x) < 0.1 && Math.abs(ty - y) < 0.1 && z0 < b.z - 0.05 && z1 > a.z + 0.05) ? 9 : 0;
    // Hanya menembus pelat (mis. atap dak ke atas plafon di bawahnya): boleh di mana saja di dalam rumah.
    const fl = this.h.base.get(b.f) ?? 0;
    if (b.z - fl < 0.3 && b.kind === 'SLAB' && a.kind !== 'UNDER') return 1.2 + own + (this.flags(b.f, x, y) & IN_ROOM ? 0 : 12);
    if (a.kind === 'UNDER' && b.kind === 'SLAB') return 1.2 + own;
    const c = this.flags(b.f, x, y);
    const on = c & IN_GAP ? 10 : c & IN_FACE ? (c & IN_ROOM ? 1 : 1.3) : 16;
    return on + own + (c & IN_COL ? 6 : 0);
  }

  /** Biaya tiap langkah dihitung sekali, saat pertama dilewati (−1 = belum). */
  private memo = new Map<number, Float32Array>();
  private costs(l: number, kind: 0 | 1 | 2): Float32Array {
    const key = l * 3 + kind;
    let c = this.memo.get(key);
    if (!c) this.memo.set(key, (c = new Float32Array(this.nx * this.ny).fill(-1)));
    return c;
  }

  private step(l: number, kind: 0 | 1 | 2, ix: number, iy: number): number {
    const m = this.costs(l, kind);
    const i = iy * this.nx + ix;
    if (m[i] >= 0) return m[i];
    const L = this.levels[l];
    let w: number;
    if (kind === 0) {
      const [a, b] = [this.xs[ix], this.xs[ix + 1]];
      w = (b - a) * this.flat(L, (a + b) / 2, this.ys[iy]);
    } else if (kind === 1) {
      const [a, b] = [this.ys[iy], this.ys[iy + 1]];
      w = (b - a) * this.flat(L, this.xs[ix], (a + b) / 2);
    } else {
      const U = this.levels[l + 1];
      w = Math.max(0.1, U.z - L.z) * this.rise(L, U, this.xs[ix], this.ys[iy]);
    }
    m[i] = w;
    return w;
  }

  /** Jalur termurah dari salah satu `from` ke salah satu `to`; `block` = simpul yang tidak boleh dilewati. */
  route(from: Iterable<number>, to: Set<number>, block?: Set<number>): number[] | null {
    const { nx, ny } = this;
    const N = nx * ny * this.levels.length;
    const D = new Float64Array(N * 4).fill(Infinity);
    const P = new Int32Array(N * 4).fill(-1);
    const q = new Heap();
    for (const i of from) {
      D[i * 4 + 3] = 0;
      q.push(0, i * 4 + 3);
    }
    const TURN = 0.35;
    while (q.size) {
      const [d, s] = q.pop();
      if (d > D[s]) continue;
      const id = s >> 2;
      const dir = s & 3;
      if (to.has(id)) {
        const path: number[] = [];
        for (let c = s; c >= 0; c = P[c]) path.unshift(c >> 2);
        return path.filter((v, i) => !i || v !== path[i - 1]);
      }
      const ix = id % nx;
      const r = Math.floor(id / nx);
      const iy = r % ny;
      const l = Math.floor(r / ny);
      const go = (j: number, k: 0 | 1 | 2, w: number) => {
        if (block?.has(j) && !to.has(j)) return;
        const nd = d + w + (dir !== 3 && dir !== k ? TURN : 0);
        const t = j * 4 + k;
        if (nd < D[t] - 1e-6) {
          D[t] = nd;
          P[t] = s;
          q.push(nd, t);
        }
      };
      if (ix + 1 < nx) go(id + 1, 0, this.step(l, 0, ix, iy));
      if (ix > 0) go(id - 1, 0, this.step(l, 0, ix - 1, iy));
      if (iy + 1 < ny) go(id + nx, 1, this.step(l, 1, ix, iy));
      if (iy > 0) go(id - nx, 1, this.step(l, 1, ix, iy - 1));
      if (l + 1 < this.levels.length) go(id + nx * ny, 2, this.step(l, 2, ix, iy));
      if (l > 0) go(id - nx * ny, 2, this.step(l - 1, 2, ix, iy));
    }
    return null;
  }
}
