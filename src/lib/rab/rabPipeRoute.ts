/**
 * Pemipaan otomatis: pencari jalur. Jaringan titik siku (x, y, tingkat elevasi) dari muka dinding semua lantai; jalur termurah
 * menyusuri dinding di bawah lantai, belok seperlunya, dan naik/turun hanya di dinding yang tidak ada pintu/jendelanya.
 * Kolom, balok, sloof, dan tangga tidak bisa ditembus; hanya dak & pondasi yang boleh, dan pondasi hanya dilintasi (tidak disusuri).
 * Pipa tidak berjalan di tengah dinding; yang di dalam dinding hanya pipa tegak menuju alatnya (sambungan alat, bukan jalur ini).
 */
import { keepFew } from './keepFew';
import type { RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, floorsOf, layoutSite, placeOpenings, roomPolyOf, type Rect } from './rabPlan';
import { ceilingClear } from './rabFloorFinish';
import { buildModel3, type Item3 } from './rab3d';
import { tiltAt } from './rab3dGeom';
import { floorBases, floorWallH } from './rabElevation';
import { roomOpenIntervals } from './rabRooms';
import { linePoint, pointInPoly, sideFromTo, type Pt } from './rabGeom';
import { headHeight, openingZ } from './rabOpeningSize';

type BBox = [number, number, number, number];
const boxOf = (p: Pt[]): BBox => [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
const inBox = (b: BBox, x: number, y: number, m: number) => x >= b[0] - m && x <= b[2] + m && y >= b[1] - m && y <= b[3] + m;

interface Face {
  A: Pt;
  u: Pt;
  n: Pt;
  len: number;
  /** Rentang pintu/jendela/bukaan (m dari A). */
  gaps: [number, number][];
  /** Kotak pembatas: x0, y0, x1, y1. */
  box: BBox;
}
interface Storey {
  /** `clear` = Ceiling Clearance ruangan (m); 0 = tanpa plafon. */
  polys: { p: Pt[]; box: BBox; clear: number }[];
  faces: Face[];
}
/** Bentuk rumah yang dipakai semua jaringan pipa. */
export interface Obstacle {
  kind: 'KOLOM' | 'BALOK' | 'SLOOF' | 'TANGGA' | 'CAKAR' | 'BUKAAN';
  poly: Pt[];
  box: BBox;
  z0: number;
  z1: number;
}
export interface Footing {
  top: [number, number, number][];
  bot: [number, number, number][];
  /** Arah memanjang pondasi. */
  u: Pt;
  box: BBox;
}
export interface House {
  /** Pondasi menerus: boleh ditembus melintang, tidak boleh ada pipa di dalamnya. */
  footings: Footing[];
  /** Struktur yang tidak boleh ditembus pipa (pelat/dak boleh). */
  solids: Obstacle[];
  /** Pintu, jendela & bukaan (beserta ruang di depannya): dihindari pipa yang digeser user. */
  holes: Obstacle[];
  /** Muka lantai jadi di titik denah (void atau di luar rumah: -Infinity). */
  finish: (f: number, x: number, y: number) => number;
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

/** Kolom, balok, sloof, tangga & cakar ayam dari model 3D, jadi letaknya sama persis dengan yang terlihat. */
function solidsOf(items: Item3[]): Obstacle[] {
  const out: Obstacle[] = [];
  for (const it of items) {
    const kind = it.kind === 'COLUMN' ? 'KOLOM' : it.kind === 'BEAM' ? 'BALOK' : it.kind === 'SLOOF' ? 'SLOOF' : it.kind === 'STAIR' ? 'TANGGA' : it.kind === 'FOOT' && it.gsub === 'CAKAR' ? 'CAKAR' : null;
    if (!kind) continue;
    const s = it.solid;
    let poly: Pt[];
    let [z0, z1] = [0, 0];
    if (s.type === 'box') {
      const L = Math.hypot(s.p1[0] - s.p0[0], s.p1[1] - s.p0[1]) || 1;
      const [nx, ny] = [(-(s.p1[1] - s.p0[1]) / L) * (s.t / 2), ((s.p1[0] - s.p0[0]) / L) * (s.t / 2)];
      poly = [[s.p0[0] + nx, s.p0[1] + ny], [s.p1[0] + nx, s.p1[1] + ny], [s.p1[0] - nx, s.p1[1] - ny], [s.p0[0] - nx, s.p0[1] - ny]];
      [z0, z1] = [s.z0, s.z1];
    } else if (s.type === 'obox') {
      const a = (s.rot * Math.PI) / 180;
      const c = (u: number, v: number): Pt => [s.x + (u * s.w * Math.cos(a)) / 2 - (v * s.l * Math.sin(a)) / 2, s.y + (u * s.w * Math.sin(a)) / 2 + (v * s.l * Math.cos(a)) / 2];
      poly = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)];
      [z0, z1] = [s.z0, s.z1];
    } else if (s.type === 'prism') {
      poly = s.poly;
      [z0, z1] = [s.z0, s.z1];
    } else if (s.type === 'hexa') {
      poly = s.top.map((q) => [q[0], q[1]] as Pt);
      const zs = [...s.top, ...s.bot].map((q) => q[2]);
      [z0, z1] = [Math.min(...zs), Math.max(...zs)];
    } else continue;
    out.push({ kind, poly, z0, z1, box: boxOf(poly) });
  }
  return out;
}

/** Pondasi menerus (batu kali) dari model 3D. */
function footingsOf(items: Item3[]): Footing[] {
  const out: Footing[] = [];
  for (const it of items) {
    if (it.kind !== 'FOOT' || it.gsub === 'CAKAR' || it.solid.type !== 'hexa') continue;
    const { top, bot } = it.solid;
    let [u, L]: [Pt, number] = [[1, 0], 0];
    top.forEach((p, i) => {
      const q = top[(i + 1) % top.length];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l > L) [u, L] = [[(q[0] - p[0]) / l, (q[1] - p[1]) / l], l];
    });
    out.push({ top, bot, u, box: boxOf([...top, ...bot].map((q) => [q[0], q[1]] as Pt)) });
  }
  return out;
}
/** Puncak & dasar tiap pondasi. */
const tall = new WeakMap<Footing, [number, number]>();
/** Penampang pondasi pada elevasi `z`; null = di luar tingginya. */
export function footingAt(f: Footing, z: number, r: number): Pt[] | null {
  let e = tall.get(f);
  if (!e) tall.set(f, (e = [Math.max(...f.top.map((q) => q[2])), Math.min(...f.bot.map((q) => q[2]))]));
  const [zt, zb] = e;
  if (z > zt + r || z < zb - r) return null;
  const k = Math.max(0, Math.min(1, (zt - z) / Math.max(0.01, zt - zb)));
  return f.top.map((q, i) => [q[0] + (f.bot[i][0] - q[0]) * k, q[1] + (f.bot[i][1] - q[1]) * k] as Pt);
}
/** Pipa miring dipecah menjadi potongan yang hampir mendatar; null = mendatar atau tegak. */
function level(a: Q3, b: Q3): [Q3, Q3][] | null {
  const dz = Math.abs(a[2] - b[2]);
  if (dz < 0.01 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 4 * dz) return null;
  const n = Math.ceil(dz / 0.008);
  const at = (i: number, z: number): Q3 => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, z];
  return Array.from({ length: n }, (_, i) => {
    const z = a[2] + ((b[2] - a[2]) * (i + 0.5)) / n;
    return [at(i, z), at(i + 1, z)];
  });
}
/** Pipa mendatar yang menyusuri di dalam pondasi, atau pipa tegak yang berdiri di dalamnya. */
export function inFooting(h: House, a: Q3, b: Q3, r: number): boolean {
  const bits = level(a, b);
  if (bits) return bits.some(([p, q]) => inFooting(h, p, q, r));
  const flat = Math.abs(a[2] - b[2]) < 0.01;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return h.footings.some((f) => {
    if (!inBox(f.box, mx, my, L / 2 + r)) return false;
    if (flat && Math.abs((b[0] - a[0]) * f.u[0] + (b[1] - a[1]) * f.u[1]) < 0.7 * L) return false;
    const p = footingAt(f, Math.min(a[2], b[2]), flat ? r : 0);
    return !!p && segPoly([a[0], a[1]], [b[0], b[1]], p) < r - 0.004;
  });
}

const houses = new WeakMap<RabSiteModel, House>();
/** Denah dan pandangan hitungannya (calcView) dipakai bergantian, jadi disimpan beberapa. */
const recent = keepFew<House>(4);
/** Rumah tanpa alat & pipa: tidak dihitung ulang saat alat, ball valve, atau sisi pipa digeser. */
export function houseOf(site: RabSiteModel): House {
  const hit = houses.get(site);
  if (hit) return hit;
  const key = structKey(site);
  const h = recent.get(key) ?? recent.put(key, makeHouse(site));
  houses.set(site, h);
  return h;
}
/** Semua masukan denah & struktur (tanpa perabot, titik pemipaan, listrik, dan tampilan). */
export const structKey = (site: RabSiteModel): string =>
  JSON.stringify({ ...site, furniture: 0, plumbing: 0, pipe_edits: 0, pipe_boxes: 0, dxf_imports: 0, notes: 0, calc_area_rooms: 0, lisplang: 0, universal: { ceiling_cm: site.universal?.ceiling_cm }, rooms: site.rooms.map((r) => ({ ...r, lisp: 0, rosters: 0, arches: 0, screens: 0, niches: 0, wp: 0, elec: 0, leds: 0, wall_decor: 0, lamps: 0 })) });

function makeHouse(site: RabSiteModel): House {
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
    s.polys.push({ p: pl, box: boxOf(pl), clear: ceilingClear(site, r) });
    pl.forEach((_, i) => {
      if (r.sides[i] == null || r.sides[i] === 'TERBUKA') return;
      const [ia, ib] = sideFromTo(pl.length, i);
      const [A, B] = [pl[ia], pl[ib]];
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (len < 0.05) return;
      const u: Pt = [(B[0] - A[0]) / len, (B[1] - A[1]) / len];
      const m: Pt = [(A[0] + B[0]) / 2 - u[1] * 0.02, (A[1] + B[1]) / 2 + u[0] * 0.02];
      const n: Pt = pointInPoly(pl, m[0], m[1]) ? [-u[1], u[0]] : [u[1], -u[0]];
      s.faces.push({ A, u, n, len, box: boxOf([A, B]), gaps: roomOpenIntervals(r, i, len).map(([a, b]) => [a, b] as [number, number]) });
    });
  }
  const holes: Obstacle[] = [];
  for (const o of ops) {
    const r = site.rooms.find((x) => x.id === o.room_id);
    const s = r && st.get(floorKey(r));
    if (!s) continue;
    const [P, Q] = [linePoint(o.o, o.c, o.a, o.ang), linePoint(o.o, o.c, o.b, o.ang)];
    const zs = openingZ(o, floorWallH(site, floorKey(r)), headHeight(site));
    const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
    if (zs && L > 0.05) {
      const w = drawWallT(site) / 2 + 0.14;
      const [nx, ny] = [(-(Q[1] - P[1]) / L) * w, ((Q[0] - P[0]) / L) * w];
      const poly: Pt[] = [[P[0] + nx, P[1] + ny], [Q[0] + nx, Q[1] + ny], [Q[0] - nx, Q[1] - ny], [P[0] - nx, P[1] - ny]];
      const z = (base.get(floorKey(r)) ?? 0) + (Number(r.peil) || 0);
      // Pipa di bawah lantai boleh lewat di bawah pintu.
      holes.push({ kind: 'BUKAAN', poly, box: boxOf(poly), z0: z + Math.max(0.06, zs[0]), z1: z + zs[1] });
    }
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
  const model = buildModel3({ ...site, furniture: undefined, plumbing: undefined, pipe_boxes: undefined, universal: { ...site.universal, pipe_auto: false } }, { struct: true, show: {} });
  const slabs = model.items.flatMap((i) => (i.kind === 'FLOOR' && i.solid.type === 'prism' ? [{ f: i.floor, s: i.solid, box: boxOf(i.solid.poly) }] : []));
  const finish = (f: number, x: number, y: number) =>
    slabs.reduce((z, { f: g, s, box }) => (g === f && inBox(box, x, y, 0.001) && pointInPoly(s.poly, x, y) && !s.holes?.some((o) => pointInPoly(o, x, y)) ? Math.max(z, s.z1 + tiltAt(s.tilt, x, y)) : z), -Infinity);
  const solids = solidsOf(model.items);
  // Pertemuan kolom & balok setebal pelat: kolomnya menerus, jadi tidak bisa dilewati di bawah kakinya.
  for (const o of solids) if (o.kind === 'KOLOM' && o.z0 > (base.get(floors[0]) ?? 0) + 0.5) holes.push({ ...o, z0: o.z0 - 0.5, z1: o.z0 });
  return { solids, holes, footings: footingsOf(model.items), finish, floors, lowest: Math.min(...floors), base, top, ceil, under, st, k: drawWallT(site) / 2, pos, ...(site.rooftop?.floor != null ? { roof: site.rooftop.floor } : {}) };
}

/**
 * Tingkat elevasi: UNDER = tertanam di tanah, FLOOR = air bersih di bawah lantai (di dalam adukan, di atas pelat),
 * FREE = ketinggian lain yang dipakai pipa ubahan user, TOP = pipa buang di atas plafon; untuk air bersih hanya tempat pipa tegak bergeser dari samping balok ke dalam dinding.
 */
export type LevelKind = 'UNDER' | 'FLOOR' | 'TOP' | 'FREE';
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
/** Muka dinding & ruangan di sekitar satu titik; kotak 0,5 m supaya tidak semua dinding diperiksa untuk tiap titik. */
const CELL = 0.5;
interface Near {
  faces: Face[];
  polys: Storey['polys'];
}
const cells = new WeakMap<Storey, Map<number, Near>>();
function nearOf(s: Storey, x: number, y: number): Near {
  let m = cells.get(s);
  if (!m) cells.set(s, (m = new Map()));
  const [i, j] = [Math.floor(x / CELL), Math.floor(y / CELL)];
  const key = i * 100003 + j;
  let c = m.get(key);
  if (!c) {
    // Batas terjauh yang ditanyakan adalah 0,5 m (`beside`).
    const [cx, cy, g] = [(i + 0.5) * CELL, (j + 0.5) * CELL, CELL / 2 + REACH + 0.001];
    m.set(key, (c = { faces: s.faces.filter((q) => inBox(q.box, cx, cy, g)), polys: s.polys.filter((q) => inBox(q.box, cx, cy, g)) }));
  }
  return c;
}
/** Jangkauan `nearOf` dari sebuah titik (m). */
const REACH = 0.5;

/** Melintang terhadap dinding di dekatnya. */
const CROSS = 16;
/** Segaris di dalam tebal dinding, termasuk di bawah pintu & jendela. */
const IN_LINE = 32;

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

/** Jarak ruas a→b (denah) ke poligon cembung; 0 bila bersinggungan atau di dalamnya. */
function segPoly(a: Pt, b: Pt, poly: Pt[]): number {
  if (pointInPoly(poly, a[0], a[1]) || pointInPoly(poly, b[0], b[1])) return 0;
  const near = (p: Pt, q: Pt, r: Pt) => {
    const dx = r[0] - q[0];
    const dy = r[1] - q[1];
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / L)) : 0;
    return Math.hypot(p[0] - q[0] - dx * t, p[1] - q[1] - dy * t);
  };
  const side = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    if (side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0) return 0;
    d = Math.min(d, near(a, p, q), near(b, p, q), near(p, a, b), near(q, a, b));
  }
  return d;
}

type Q3 = [number, number, number];
/** Struktur yang tertabrak pipa a→b berjari-jari `r` (sejajar sumbu); undefined = bebas. */
export function pipeHit(obs: Obstacle[], a: Q3, b: Q3, r: number): Obstacle | undefined {
  const bits = level(a, b);
  if (bits) {
    for (const [p, q] of bits) {
      const o = pipeHit(obs, p, q, r);
      if (o) return o;
    }
    return undefined;
  }
  const z0 = Math.min(a[2], b[2]);
  const z1 = Math.max(a[2], b[2]);
  const m = r - 0.004;
  // Batas dihitung sekali di luar pengulangan: fungsi ini dipanggil ratusan ribu kali per denah.
  const g = z1 - z0 < 0.01 ? m : -0.01;
  const [zt, zb] = [z1 + g, z0 - g];
  const [x0, x1] = [Math.min(a[0], b[0]) - r, Math.max(a[0], b[0]) + r];
  const [y0, y1] = [Math.min(a[1], b[1]) - r, Math.max(a[1], b[1]) + r];
  for (const o of obs) {
    if (o.z0 > zt || o.z1 < zb) continue;
    const c = o.box;
    if (x1 < c[0] || x0 > c[2] || y1 < c[1] || y0 > c[3]) continue;
    if (segPoly([a[0], a[1]], [b[0], b[1]], o.poly) < m) return o;
  }
  return undefined;
}

/** Biaya per meter untuk menembus struktur: hanya dipakai bila sama sekali tidak ada jalan lain. */
const WALLED = 400;

export interface RouterOpt {
  /** Jarak as pipa dari as dinding untuk jalur di samping dinding (mulai dari yang terdekat). */
  lanes: number[];
  /** Pipa air bersih: mendatar di bawah lantai, tingkat TOP hanya untuk geser pendek ke dalam dinding. */
  inWall: boolean;
  /** Jari-jari pipa (m). */
  r: number;
  /** Perabot & alat sanitasi per lantai [lantai, x0, y0, x1, y1]: pipa tegak tidak berdiri di dalamnya. */
  stuff?: [number, number, number, number, number][];
  /** Menyambung ulang pipa ubahan user. */
  redo?: {
    /** Semua struktur & bukaan benar-benar tidak bisa ditembus. */
    hard: boolean;
    /** Belokan pendek mengitari penghalang: yang penting terpendek, bukan menyusuri dinding. */
    plain: boolean;
    /** Pipa ½" & ¾": boleh di dalam dinding. */
    slim: boolean;
    /** Pipa buangan: dari pembuangan ke arah alat hanya boleh naik. */
    upOnly: boolean;
    /** Sisi yang dihapus user: jangan dibuat lagi di garis itu. */
    bans: Ban[];
    /** Garis & elevasi pipa yang sudah ada (tidak dibulatkan). */
    xs: number[];
    ys: number[];
    /** Hanya daerah ini. */
    clip?: BBox;
  };
}
/** Bagian sisi pipa yang dihapus user. */
export interface Ban {
  ax: 0 | 1 | 2;
  at: [number, number, number];
  from: number;
  to: number;
}
/** Jarak sejajar terdekat pipa pengganti dari sisi yang dihapus (m). */
const BAN_R = 0.3;
/** Pipa mendatar pengganti tidak boleh hanya naik atau turun di garis denah yang sama (sampai BAN_R × BAN_Z m). */
const BAN_Z = 5;

export class PipeRouter {
  readonly xs: number[];
  readonly ys: number[];
  private readonly nx: number;
  private readonly ny: number;
  private readonly near: number;

  constructor(
    private readonly h: House,
    readonly levels: Level[],
    private readonly o: RouterOpt,
    pts: Pt[],
    private readonly taken: Taken[],
    private readonly boxes: Box[],
    /** Pipa mendatar jaringan lain: jangan ditumpuk. */
    private readonly laid: [Q3, Q3][],
  ) {
    const [X, Y]: number[][] = [[], []];
    this.near = Math.min(...o.lanes);
    for (const s of h.st.values())
      for (const f of s.faces) {
        const [ax, c] = Math.abs(f.u[0]) < 0.02 ? [X, f.A[0]] : Math.abs(f.u[1]) < 0.02 ? [Y, f.A[1]] : [null, 0];
        if (ax) for (const d of o.lanes) ax.push(r3(c - d), r3(c + d));
      }
    // Garis bantu di kiri-kanan kolom & balok supaya pipa bisa mengitarinya.
    const [EX, EY]: number[][] = [[], []];
    for (const b of h.solids) {
      if (b.kind !== 'KOLOM' && b.kind !== 'BALOK' && !o.redo) continue;
      const g = o.r + 0.012;
      const thin = b.kind === 'BALOK' ? 0.5 : Infinity;
      if (b.box[2] - b.box[0] < thin) EX.push(r3(b.box[0] - g), r3(b.box[2] + g));
      if (b.box[3] - b.box[1] < thin) EY.push(r3(b.box[1] - g), r3(b.box[3] + g));
    }
    // Di kiri-kanan pondasi, untuk pipa yang tertanam di tanah.
    if (o.redo)
      for (const b of h.holes) {
        EX.push(r3(b.box[0] - o.r - 0.012), r3(b.box[2] + o.r + 0.012));
        EY.push(r3(b.box[1] - o.r - 0.012), r3(b.box[3] + o.r + 0.012));
      }
    for (const l of levels) {
      if (l.kind !== 'UNDER') continue;
      for (const f of h.footings) {
        const p = footingAt(f, l.z, o.r);
        if (!p) continue;
        const b = boxOf(p);
        const g = o.r + 0.02;
        if (Math.abs(f.u[0]) > 0.98) EY.push(r3(b[1] - g), r3(b[3] + g));
        else if (Math.abs(f.u[1]) > 0.98) EX.push(r3(b[0] - g), r3(b[2] + g));
      }
    }
    const uniq = (a: number[], extra: number[], side: number[]) => {
      const base = [...new Set(a)].sort((p, q) => p - q).filter((v, i, l) => !i || v - l[i - 1] > 0.004);
      for (const e of extra) if (!base.some((b) => Math.abs(b - e) < 0.004)) base.push(r3(e));
      for (const e of [...new Set(side)]) if (!base.some((b) => Math.abs(b - e) < 0.025)) base.push(e);
      return base.sort((p, q) => p - q);
    };
    const w = o.redo;
    if (w) {
      // Garis pipa yang sudah ada dipakai apa adanya; garis lain dilewati bila hampir bertumpuk dengannya.
      const join = (own: number[], rest: number[], lo: number, hi: number) => {
        const out = [...new Set(own.map(r3))].filter((v) => v >= lo && v <= hi).sort((p, q) => p - q);
        for (const v of [...new Set(rest)].sort((p, q) => p - q)) if (v >= lo && v <= hi && !out.some((b) => Math.abs(b - v) < 0.004)) out.push(v);
        return out.sort((p, q) => p - q);
      };
      const c = w.clip ?? [-Infinity, -Infinity, Infinity, Infinity];
      this.xs = join(w.xs, [...X, ...EX], c[0], c[2]);
      this.ys = join(w.ys, [...Y, ...EY], c[1], c[3]);
    } else {
      this.xs = uniq(X, pts.map((p) => p[0]), EX);
      this.ys = uniq(Y, pts.map((p) => p[1]), EY);
    }
    this.nx = this.xs.length;
    this.ny = this.ys.length;
  }

  /** Simpul terdekat dari titik denah di tingkat `l`. */
  node(p: Pt, l: number): number {
    const near = (a: number[], v: number) => a.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(a[b] - v) ? i : b), 0);
    return (l * this.ny + near(this.ys, p[1])) * this.nx + near(this.xs, p[0]);
  }
  /** Simpul-simpul jaringan yang terletak tepat di ruas a→b (sejajar sumbu). */
  on(a: Q3, b: Q3): number[] {
    const pick = (l: number[], p: number, q: number) => l.flatMap((v, i) => (v > Math.min(p, q) - 0.002 && v < Math.max(p, q) + 0.002 ? [i] : []));
    const X = pick(this.xs, a[0], b[0]);
    const Y = pick(this.ys, a[1], b[1]);
    const Z = pick(this.levels.map((l) => l.z), a[2], b[2]);
    return Z.flatMap((l) => Y.flatMap((y) => X.map((x) => (l * this.ny + y) * this.nx + x)));
  }
  at(id: number): [number, number, number] {
    const ix = id % this.nx;
    const r = Math.floor(id / this.nx);
    return [this.xs[ix], this.ys[r % this.ny], this.levels[Math.floor(r / this.ny)].z];
  }
  level(id: number): Level {
    return this.levels[Math.floor(id / this.nx / this.ny)];
  }

  /** Letak titik terhadap dinding lantai f; `ax` = arah jalan (0 = x, 1 = y, 2 = tegak). */
  private flags(f: number, x: number, y: number, ax: 0 | 1 | 2 = 2): number {
    const s = this.h.st.get(f);
    if (!s) return 0;
    let o = 0;
    const far = this.near + 0.09;
    const c = far <= REACH ? nearOf(s, x, y) : s;
    for (const q of c.faces) {
      if (!inBox(q.box, x, y, far)) continue;
      const [dx, dy] = [x - q.A[0], y - q.A[1]];
      const t = dx * q.u[0] + dy * q.u[1];
      if (t < -0.02 || t > q.len + 0.02) continue;
      const d = Math.abs(dx * q.n[0] + dy * q.n[1]);
      if (d > this.near + 0.09) continue;
      const along = ax !== 2 && Math.abs(q.u[ax]) > 0.9;
      const gap = q.gaps.some(([a, b]) => t > a && t < b);
      if (d < this.h.k) {
        o |= ax === 2 || along ? (gap ? IN_GAP : IN_WALL) : CROSS;
        if (along) o |= IN_LINE;
        if (ax !== 2 && !along) o |= CROSS;
      } else if (ax === 2 || along) o |= gap ? IN_GAP : IN_FACE;
      else o |= CROSS;
    }
    if (c.polys.some((q) => inBox(q.box, x, y, 0.001) && pointInPoly(q.p, x, y))) o |= IN_ROOM;
    return o;
  }

  /** Biaya per meter jalur mendatar dengan titik tengah (x, y) searah sumbu `ax`. */
  private flat(l: Level, x: number, y: number, ax: 0 | 1): number {
    const c = this.flags(l.f, x, y, ax);
    const w = this.o.redo;
    if (w?.plain) return c & IN_LINE && !w.slim ? 6 : c & IN_ROOM ? 1 : 1.2;
    if (l.kind === 'FREE') return c & IN_LINE ? (w?.slim ? 1.5 : 30) : c & (IN_FACE | IN_GAP) ? 1.2 : c & IN_ROOM ? 3 : 6;
    if (l.kind === 'UNDER') {
      if (this.boxes.some(([bx, by, r]) => Math.abs(x - bx) < r && Math.abs(y - by) < r)) return 40;
      return c & IN_LINE ? 8 : c & IN_FACE ? 1 : c & IN_ROOM ? 1.5 : 1.2;
    }
    if (l.kind === 'FLOOR') {
      // Di bawah lantai (di dalam adukan di atas pelat), merapat ke dinding. Di lantai yang lebih rendah pipanya akan terlihat.
      const top = this.h.finish(l.f, x, y);
      if (top === -Infinity) return c & IN_LINE ? 30 : 15;
      const bare = l.f !== this.h.roof && top < l.z + this.o.r - 0.004 ? 2.5 : 1;
      return (c & IN_LINE ? 30 : c & (IN_FACE | IN_GAP) ? 1 : c & CROSS ? 1.2 : 1.9) * bare;
    }
    // TOP pipa air bersih: hanya geser pendek dari samping balok ke dalam dinding, tidak menyusuri bawah balok.
    if (this.o.inWall) return c & CROSS && !(c & IN_WALL) ? 4 : 60;
    if (c & IN_WALL) return 40;
    return c & (IN_FACE | IN_GAP) ? (c & IN_ROOM ? 1 : 1.6) : c & (IN_ROOM | CROSS) ? 2.5 : 14;
  }

  /** Biaya per meter pipa tegak antara dua tingkat berurutan. */
  private rise(a: Level, b: Level, x: number, y: number): number {
    const w = this.o.redo;
    if (w?.plain) return this.flags(b.f, x, y) & IN_WALL && !w.slim ? 6 : 1;
    const own = (this.taken.some(([tx, ty, z0, z1]) => Math.abs(tx - x) < 0.1 && Math.abs(ty - y) < 0.1 && z0 < b.z - 0.05 && z1 > a.z + 0.05) ? 9 : 0) + (b.kind === 'TOP' && this.o.stuff?.some(([f, x0, y0, x1, y1]) => f === b.f && x > x0 - this.o.r && x < x1 + this.o.r && y > y0 - this.o.r && y < y1 + this.o.r) ? 25 : 0);
    if (b.kind === 'FLOOR') {
      // Menembus pelat: di samping balok, di dalam rumah.
      const c = this.flags(b.f, x, y);
      return (c & IN_WALL ? 12 : this.h.finish(b.f, x, y) > -Infinity ? 1.2 : 12) + own;
    }
    const c = this.flags(b.f, x, y);
    // Pipa tegak menempel di muka dinding, tidak pernah di tengah dinding.
    return (c & IN_GAP ? (this.o.inWall ? 40 : 10) : c & IN_WALL ? 30 : c & IN_FACE ? (c & IN_ROOM ? 1 : 1.3) : this.beside(b.f, x, y)) + own;
  }

  /** Pipa tegak yang tidak bisa merapat (terhalang pondasi / balok): sedekat mungkin dari dinding, lebih baik di sudut, bukan di tengah ruangan. */
  private beside(f: number, x: number, y: number): number {
    let n = 0;
    const s = this.h.st.get(f);
    for (const q of s ? nearOf(s, x, y).faces : []) {
      if (!inBox(q.box, x, y, REACH)) continue;
      const [dx, dy] = [x - q.A[0], y - q.A[1]];
      const t = dx * q.u[0] + dy * q.u[1];
      if (t > 0 && t < q.len && Math.abs(dx * q.n[0] + dy * q.n[1]) < 0.5 && !q.gaps.some(([a, b]) => t > a && t < b)) n |= Math.abs(q.u[0]) > 0.7 ? 1 : 2;
    }
    return n === 3 ? 2.5 : n ? 4 : 16;
  }

  /** Struktur setinggi tingkat `l` (mendatar) atau di antara `l` dan `l + 1` (tegak). */
  private solids = new Map<number, Obstacle[]>();
  /** `solids` yang menyentuh satu garis jaringan (garis y untuk jalur searah x, garis x untuk yang lain). */
  private rows = new Map<number, Obstacle[]>();
  private hit(l: number, kind: 0 | 1 | 2, a: Pt, b: Pt, line: number): boolean {
    const key = kind === 2 ? -1 - l : l;
    const [z0, z1] = [this.levels[l].z, kind === 2 ? this.levels[l + 1].z : this.levels[l].z];
    let list = this.solids.get(key);
    if (!list) this.solids.set(key, (list = (this.o.redo ? [...this.h.solids, ...this.h.holes] : this.h.solids).filter((o) => o.z0 < z1 + this.o.r && o.z1 > z0 - this.o.r)));
    // Semua langkah di satu garis hanya bisa menyentuh struktur yang dilewati garis itu.
    const ax = kind === 0 ? 1 : 0;
    const rk = (key + this.levels.length + 1) * 200000 + (ax ? this.nx + line : line);
    let row = this.rows.get(rk);
    if (!row) this.rows.set(rk, (row = list.filter((o) => !(a[ax] + this.o.r < o.box[ax] || a[ax] - this.o.r > o.box[ax + 2]))));
    return row.length > 0 && !!pipeHit(row, [a[0], a[1], z0], [b[0], b[1], z1], this.o.r);
  }

  /** Menyusuri / berdiri di dalam pondasi: jalan terakhir. */
  private foot(a: Q3, b: Q3): number {
    if (this.o.redo?.hard) return (a[2] === b[2] ? inFooting(this.h, a, b, this.o.r) : [0, 0.25, 0.5, 0.75, 1].some((t) => inFooting(this.h, [a[0], a[1], a[2] + (b[2] - a[2]) * t], b, this.o.r))) ? Infinity : 0;
    return inFooting(this.h, a, b, this.o.r) ? 60 : 0;
  }

  private crowds = new Map<number, [Q3, Q3][]>();
  private crowd(l: number, kind: 0 | 1, a: Pt, b: Pt): number {
    const z = this.levels[l].z;
    const o = 1 - kind;
    const [m0, m1] = [Math.min(a[kind], b[kind]), Math.max(a[kind], b[kind])];
    const key = l * 2 + kind;
    let list = this.crowds.get(key);
    if (!list) this.crowds.set(key, (list = this.laid.filter(([p, q]) => Math.abs(p[2] - z) < 0.06 && Math.abs(p[o] - q[o]) < 0.01)));
    return list.some(([p, q]) => Math.abs(p[o] - a[o]) < 0.045 && Math.min(p[kind], q[kind]) < m1 - 0.02 && Math.max(p[kind], q[kind]) > m0 + 0.02) ? 2.5 : 0;
  }

  /** Biaya tiap langkah dihitung sekali, saat pertama dilewati (−1 = belum). */
  private memo = new Map<number, Float32Array>();
  private costs(l: number, kind: 0 | 1 | 2): Float32Array {
    const key = l * 3 + kind;
    let c = this.memo.get(key);
    if (!c) this.memo.set(key, (c = new Float32Array(this.nx * this.ny).fill(-1)));
    return c;
  }

  /** Sejajar & berdekatan dengan sisi yang dihapus user. */
  private banned(kind: 0 | 1 | 2, a: Q3, b: Q3): number {
    return this.o.redo?.bans.some((s) => s.ax === kind && Math.min(a[kind], b[kind]) < s.to - 0.01 && Math.max(a[kind], b[kind]) > s.from + 0.01 && (kind === 2 ? Math.hypot(a[0] - s.at[0], a[1] - s.at[1]) : Math.max(Math.abs(a[1 - kind] - s.at[1 - kind]), Math.abs(a[2] - s.at[2]) / BAN_Z)) < BAN_R) ? 40 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) : 0;
  }

  private step(l: number, kind: 0 | 1 | 2, ix: number, iy: number): number {
    const m = this.costs(l, kind);
    const i = iy * this.nx + ix;
    if (m[i] >= 0) return m[i];
    const L = this.levels[l];
    let w: number;
    const SOLID = this.o.redo?.hard ? Infinity : WALLED;
    const deep = L.kind === 'UNDER' || (!!this.o.redo && L.z < (this.h.base.get(this.h.lowest) ?? 0));
    if (kind === 0) {
      const [a, b] = [this.xs[ix], this.xs[ix + 1]];
      const y = this.ys[iy];
      w = (b - a) * (this.hit(l, 0, [a, y], [b, y], iy) ? SOLID : this.flat(L, (a + b) / 2, y, 0) + (deep ? this.foot([a, y, L.z], [b, y, L.z]) : 0) + this.crowd(l, 0, [a, y], [b, y]));
    } else if (kind === 1) {
      const [a, b] = [this.ys[iy], this.ys[iy + 1]];
      const x = this.xs[ix];
      w = (b - a) * (this.hit(l, 1, [x, a], [x, b], ix) ? SOLID : this.flat(L, x, (a + b) / 2, 1) + (deep ? this.foot([x, a, L.z], [x, b, L.z]) : 0) + this.crowd(l, 1, [x, a], [x, b]));
    } else {
      const U = this.levels[l + 1];
      const p: Pt = [this.xs[ix], this.ys[iy]];
      const up = Math.max(0.1, U.z - L.z);
      // Hanya kakinya yang berada di dalam pondasi, bukan seluruh tinggi pipa.
      w = this.hit(l, 2, p, p, ix) ? up * SOLID : up * this.rise(L, U, p[0], p[1]) + (deep ? Math.min(up, 0.6) * this.foot([p[0], p[1], L.z], [p[0], p[1], U.z]) : 0);
    }
    if (this.o.redo?.bans.length) {
      const U = kind === 2 ? this.levels[l + 1].z : L.z;
      w += this.banned(kind, [this.xs[ix], this.ys[iy], L.z], [this.xs[kind === 0 ? ix + 1 : ix], this.ys[kind === 1 ? iy + 1 : iy], U]);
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
    // Jarak siku ke tujuan terdekat (biaya termurah = 1 per meter), supaya pencarian mengarah ke tujuan.
    const ends = [...to].map((i) => this.at(i));
    const H = new Float64Array(N).fill(-1);
    const rest = (i: number) => {
      if (H[i] < 0) {
        const [x, y, z] = this.at(i);
        H[i] = ends.reduce((m, e) => Math.min(m, Math.abs(e[0] - x) + Math.abs(e[1] - y) + Math.abs(e[2] - z)), Infinity) * 0.999;
      }
      return H[i];
    };
    for (const i of from) {
      D[i * 4 + 3] = 0;
      q.push(rest(i), i * 4 + 3);
    }
    const TURN = 0.35;
    while (q.size) {
      const [d, s] = q.pop();
      const id = s >> 2;
      if (d > D[s] + rest(id) + 1e-9) continue;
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
        const nd = D[s] + w + (dir !== 3 && dir !== k ? TURN : 0);
        const t = j * 4 + k;
        if (nd < D[t] - 1e-6) {
          D[t] = nd;
          P[t] = s;
          q.push(nd + rest(j), t);
        }
      };
      if (ix + 1 < nx) go(id + 1, 0, this.step(l, 0, ix, iy));
      if (ix > 0) go(id - 1, 0, this.step(l, 0, ix - 1, iy));
      if (iy + 1 < ny) go(id + nx, 1, this.step(l, 1, ix, iy));
      if (iy > 0) go(id - nx, 1, this.step(l, 1, ix, iy - 1));
      if (l + 1 < this.levels.length) go(id + nx * ny, 2, this.step(l, 2, ix, iy));
      if (l > 0 && !this.o.redo?.upOnly) go(id - nx * ny, 2, this.step(l - 1, 2, ix, iy));
    }
    return null;
  }
}
