/**
 * Mode 3D Editor DWG (tahap awal): model massa bangunan dari data denah yang sama dengan kanvas 2D.
 * Satuan meter. Denah (x, y) → 3D (x, z, y): sumbu tegak = z (di three.js menjadi Y).
 * Isi: dinding per garis as (bolong pintu/jendela), pelat lantai per ruangan (bolong void), kolom,
 * tangga (blok per anak tangga), dinding kuda-kuda & bidang atap rooftop, railing/parapet sisi terbuka.
 * Murni hitungan (tanpa three.js) supaya bisa dipakai ulang & diuji.
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, layoutSite, placeOpenings, roomEdges, roomPolyOf, type PlacedOpening, type Rect } from './rabPlan';
import { lineKey, linePoint, pointInPoly, relToWorld, type LineO, type Pt } from './rabGeom';
import { mergeIntervals, roomOpenIntervals, subtractIntervals } from './rabRooms';
import { columnDims, columnsOf, structureOf } from './rabStructure';
import { stairGeometry, stairsOn } from './rabStairs';
import { extraWallSegs } from './rabExtraWall';
import { kudaVoid, voidBox } from './rabRooftop';
import { isRooftopRoom, kudaWallH, roofOf } from './rabRooftopIds';
import { roofPlanesOf } from './rabRoofMaterial';

export type P3 = [number, number, number];

export type Solid3 =
  /** Balok tegak dari p0 ke p1 (denah), tebal t, tinggi z0..z1. */
  | { type: 'box'; p0: Pt; p1: Pt; t: number; z0: number; z1: number }
  /** Prisma poligon denah (boleh berlubang), z0..z1. */
  | { type: 'prism'; poly: Pt[]; holes?: Pt[][]; z0: number; z1: number }
  /** Bidang datar 3D (cembung), mis. bidang atap. */
  | { type: 'face'; pts: P3[] };

export type Kind3 = 'WALL' | 'FLOOR' | 'COLUMN' | 'STAIR' | 'ROOF' | 'KUDA' | 'RAIL';

export interface Item3 {
  kind: Kind3;
  floor: number;
  solid: Solid3;
  /** Pelat lantai: ruangan pemiliknya (untuk klik/pilih). */
  roomId?: string;
  /** Dinding: kunci garis as (kelompok untuk filter Potong). */
  wallKey?: string;
  /** Dinding: varian tinggi penuh atau rendah (filter Dinding Rendah / Potong). */
  low?: boolean;
}

export interface Wall3 {
  key: string;
  floor: number;
  a: Pt;
  b: Pt;
  /** Dinding luar: arah normal ke luar bangunan (denah). null = dinding dalam (ada ruangan di kedua sisi). */
  out: Pt | null;
}

export interface Model3 {
  items: Item3[];
  walls: Wall3[];
  /** Ketinggian dasar tiap lantai (m) & tinggi dinding lantai. */
  base: Map<number, number>;
  height: Map<number, number>;
  bounds: { x0: number; y0: number; x1: number; y1: number; z1: number };
  /** Label ruangan (pusat denah & tinggi lantai). */
  labels: { roomId: string; floor: number; name: string; at: P3 }[];
}

const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const EPS = 0.03;
/** Tinggi atas kusen jendela dari lantai (m) — standar umum 2,10 m. */
export const WINDOW_HEAD = 2.1;
/** Tinggi dinding varian rendah (filter Dinding Rendah / Potong), m. */
export const LOW_WALL_H = 0.45;

/** Ketinggian dasar tiap lantai: lantai terbawah = 0, naik sebesar tinggi dinding tertinggi + tebal dak. */
export function floorLevels(site: RabSiteModel): { base: Map<number, number>; height: Map<number, number>; slab: number } {
  const fl = [...new Set(site.rooms.map(floorKey))].sort((a, b) => a - b);
  const slab = num(site.structure?.slab_t, 0.12);
  const base = new Map<number, number>();
  const height = new Map<number, number>();
  let z = 0;
  for (const f of fl) {
    const hs = site.rooms.filter((r) => floorKey(r) === f && !r.area).map((r) => num(r.height));
    const h = hs.length ? Math.max(...hs) : 3;
    base.set(f, z);
    height.set(f, h);
    z += h + slab;
  }
  return { base, height, slab };
}

/** Rentang tegak bukaan (dari lantai): pintu 0..T, jendela dengan kepala kusen 2,10 m (atau mepet lantai). */
export function openingZ(o: Pick<PlacedOpening, 'type'>, wallH: number): [number, number] | null {
  const t = o.type;
  const h = num(t.height, t.kind === 'PINTU' ? 2.1 : 1.2);
  if (t.kind === 'PINTU') return [0, Math.min(h, wallH - 0.02)];
  if (t.kind === 'JENDELA') {
    if (t.to_floor) return [0, Math.min(h, wallH - 0.02)];
    const head = Math.min(Math.max(WINDOW_HEAD, h), wallH - 0.05);
    return [Math.max(0, head - h), head];
  }
  return null;
}

/** Kurangi rentang [0, H] dengan rentang-rentang lubang. */
function subtractZ(H: number, holes: [number, number][]): [number, number][] {
  return subtractIntervals([[0, H]], mergeIntervals(holes)).filter(([a, b]) => b - a > 0.005);
}

/**
 * Potongan dinding satu garis (rentang s0..s1 sepanjang garis) dengan lubang bukaan.
 * Hasil: daftar [sa, sb, za, zb] — kotak padat.
 */
export function wallPieces(s0: number, s1: number, H: number, holes: { a: number; b: number; z: [number, number] }[]): [number, number, number, number][] {
  const cuts = new Set<number>([s0, s1]);
  for (const h of holes) {
    if (h.b <= s0 || h.a >= s1) continue;
    cuts.add(Math.max(s0, h.a));
    cuts.add(Math.min(s1, h.b));
  }
  const xs = [...cuts].sort((a, b) => a - b);
  const out: [number, number, number, number][] = [];
  let prev: { sa: number; sb: number; zs: [number, number][] } | null = null;
  const flush = () => {
    if (prev) for (const [za, zb] of prev.zs) out.push([prev.sa, prev.sb, za, zb]);
  };
  for (let i = 0; i + 1 < xs.length; i++) {
    const sa = xs[i];
    const sb = xs[i + 1];
    if (sb - sa < 0.002) continue;
    const mid = (sa + sb) / 2;
    const zs = subtractZ(
      H,
      holes.filter((h) => h.a < mid && mid < h.b).map((h) => h.z)
    );
    const same = prev && prev.zs.length === zs.length && prev.zs.every((z, k) => Math.abs(z[0] - zs[k][0]) < 1e-6 && Math.abs(z[1] - zs[k][1]) < 1e-6);
    if (prev && same && Math.abs(prev.sb - sa) < 1e-6) prev.sb = sb;
    else {
      flush();
      prev = { sa, sb, zs };
    }
  }
  flush();
  return out;
}

const sameLine = (o: { o: LineO; c: number; ang?: number }, w: { o: LineO; c: number; ang: number }) => {
  if (o.o !== w.o || Math.abs(o.c - w.c) > EPS) return false;
  if (w.o !== 'D') return true;
  const d = Math.abs((((o.ang ?? 0) - w.ang) % 180) + 180) % 180;
  return d < 0.5 || d > 179.5;
};

/** Membangun model 3D seluruh bangunan (semua lantai). Filter lantai dilakukan di tampilan. */
export function buildModel3(site: RabSiteModel, opts: { struct?: boolean } = {}): Model3 {
  const pos = layoutSite(site);
  const { base, height } = floorLevels(site);
  const t = drawWallT(site);
  const t2 = t / 2;
  const items: Item3[] = [];
  const walls: Wall3[] = [];
  const labels: Model3['labels'] = [];
  const ops = placeOpenings(site, pos);
  const floors = [...base.keys()];
  const lowest = floors.length ? Math.min(...floors) : 1;
  const slabT = num(site.structure?.slab_t, 0.12);
  const visibleRooms = site.rooms.filter((r) => !r.view_hidden && pos.get(r.id));
  const roomZ = (r: RabRoom) => (base.get(floorKey(r)) ?? 0) + (Number(r.peil) || 0);

  for (const f of floors) {
    const z0 = base.get(f) ?? 0;
    const rooms = visibleRooms.filter((r) => floorKey(r) === f);
    const polys = new Map<string, Pt[]>(rooms.map((r) => [r.id, roomPolyOf(r, pos.get(r.id) as Rect)]));
    const solidPolys = rooms.filter((r) => !r.area).map((r) => polys.get(r.id)!);

    // 1) Pelat lantai per ruangan (dengan lubang void ruangan & void tangga lantai bawah).
    const stairVoids = stairsOn(site.stairs, f - 1).flatMap((st) => stairGeometry(st).footprint);
    for (const r of rooms) {
      const poly = polys.get(r.id)!;
      const rc = pos.get(r.id)!;
      const holes: Pt[][] = [];
      for (const v of r.voids || []) if (v.pts.length >= 3) holes.push(v.pts.map((q) => [rc.x + q.x, rc.y + q.y] as Pt));
      for (const fp of stairVoids) {
        if (fp.length < 3) continue;
        const cx = fp.reduce((s, q) => s + q[0], 0) / fp.length;
        const cy = fp.reduce((s, q) => s + q[1], 0) / fp.length;
        if (pointInPoly(poly, cx, cy)) holes.push(fp);
      }
      const top = roomZ(r);
      const thick = r.area ? 0.03 : f === lowest ? 0.1 : slabT;
      items.push({ kind: 'FLOOR', floor: f, roomId: r.id, solid: { type: 'prism', poly, holes: holes.length ? holes : undefined, z0: top - thick, z1: top } });
      const cx = poly.reduce((s, q) => s + q[0], 0) / poly.length;
      const cy = poly.reduce((s, q) => s + q[1], 0) / poly.length;
      labels.push({ roomId: r.id, floor: f, name: r.name, at: [cx, cy, top + 0.05] });
    }

    // 2) Dinding: gabungkan sisi ruangan segaris (dinding bersama sekali), buang sisi/segmen terbuka.
    const lines = new Map<string, { o: LineO; c: number; ang: number; iv: [number, number][]; open: [number, number][]; hs: { a: number; b: number; h: number }[] }>();
    for (const r of rooms) {
      const rc = pos.get(r.id)!;
      roomEdges(r, rc).forEach((e) => {
        const k = lineKey(e.o, e.c, e.ang);
        const L = lines.get(k) || { o: e.o, c: e.c, ang: e.ang, iv: [], open: [], hs: [] };
        const openW = roomOpenIntervals(r, e.side, e.b - e.a).map((iv) => relToWorld(e, iv));
        const closed = subtractIntervals([[e.a, e.b]], openW);
        L.iv.push(...closed);
        if (!r.area) L.open.push(...openW);
        const h = num(r.side_h?.[e.side], num(r.height, 3));
        L.hs.push({ a: e.a, b: e.b, h });
        lines.set(k, L);
      });
    }
    const fOps = ops.filter((o) => rooms.some((r) => r.id === o.room_id));
    for (const [key, L] of lines) {
      const segs = subtractIntervals(mergeIntervals(L.iv), mergeIntervals(L.open));
      segs.forEach(([a, b], si) => {
        if (b - a < 0.01) return;
        const mid = (a + b) / 2;
        const H = Math.max(0.05, ...L.hs.filter((x) => x.a - EPS <= mid && mid <= x.b + EPS).map((x) => x.h));
        const holes = fOps
          .filter((o) => sameLine(o, L) && o.b > a - EPS && o.a < b + EPS)
          .map((o) => ({ a: o.a, b: o.b, z: openingZ(o, H) }))
          .filter((h): h is { a: number; b: number; z: [number, number] } => !!h.z);
        const wk = `${f}|${key}|${si}`;
        const P = (s: number): Pt => linePoint(L.o, L.c, s, L.ang);
        for (const low of [false, true]) {
          const HH = low ? Math.min(H, LOW_WALL_H) : H;
          for (const [sa, sb, za, zb] of wallPieces(a - t2, b + t2, HH, holes))
            items.push({ kind: 'WALL', floor: f, wallKey: wk, low, solid: { type: 'box', p0: P(sa), p1: P(sb), t, z0: z0 + za, z1: z0 + zb } });
        }
        // Dinding luar / dalam: cek ruangan di kedua sisi titik tengah.
        const pa = P(a);
        const pb = P(b);
        const dx = pb[0] - pa[0];
        const dy = pb[1] - pa[1];
        const len = Math.hypot(dx, dy) || 1;
        const n: Pt = [-dy / len, dx / len];
        const m: Pt = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
        const inside = (s: number) => solidPolys.some((pl) => pointInPoly(pl, m[0] + n[0] * 0.3 * s, m[1] + n[1] * 0.3 * s));
        const iL = inside(1);
        const iR = inside(-1);
        walls.push({ key: wk, floor: f, a: pa, b: pb, out: iL && iR ? null : iL ? [-n[0], -n[1]] : iR ? n : [0, 0] });
      });
    }

    // 2b) Dinding Tambahan (lanjutan sisi).
    for (const r of rooms) {
      for (const sg of extraWallSegs(r, polys.get(r.id)!)) {
        const H = num(sg.w.h, num(r.height, 3));
        const wk = `${f}|xw|${r.id}|${sg.w.id}`;
        for (const low of [false, true])
          items.push({ kind: 'WALL', floor: f, wallKey: wk, low, solid: { type: 'box', p0: sg.A, p1: sg.B, t: num(sg.w.w, t), z0, z1: z0 + (low ? Math.min(H, LOW_WALL_H) : H) } });
        walls.push({ key: wk, floor: f, a: sg.A, b: sg.B, out: [0, 0] });
      }
    }

    // 2c) Railing / parapet di sisi terbuka.
    for (const r of rooms) {
      if (!r.open_edges) continue;
      const poly = polys.get(r.id)!;
      const N = poly.length;
      for (const [k, e] of Object.entries(r.open_edges)) {
        const i = Number(k);
        if (!e || !(i >= 0 && i < N)) continue;
        const A = poly[i];
        const B = poly[(i + 1) % N];
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (L < 0.05) continue;
        const u: Pt = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
        const s0 = Math.max(0, Number(e.from) || 0);
        const s1 = Math.min(L, s0 + (num(e.len) || L));
        const h = num(e.h_custom ?? e.h, 1);
        const isPar = e.kind === 'PARAPET';
        const rz = roomZ(r);
        const p0: Pt = [A[0] + u[0] * s0, A[1] + u[1] * s0];
        const p1: Pt = [A[0] + u[0] * s1, A[1] + u[1] * s1];
        const wk = `${f}|rail|${r.id}|${i}`;
        // Railing/parapet ikut filter dinding (Potong/Rendah) seperti dinding.
        for (const low of [false, true])
          items.push({ kind: 'RAIL', floor: f, wallKey: wk, low, solid: { type: 'box', p0, p1, t: isPar ? num(e.w, 0.15) : 0.05, z0: rz, z1: rz + (low ? Math.min(h, LOW_WALL_H) : h) } });
        const nx = -u[1];
        const ny = u[0];
        const mx = (p0[0] + p1[0]) / 2;
        const my = (p0[1] + p1[1]) / 2;
        const inL = pointInPoly(poly, mx + nx * 0.3, my + ny * 0.3);
        walls.push({ key: wk, floor: f, a: p0, b: p1, out: inL ? [-nx, -ny] : [nx, ny] });
      }
    }

    // 3) Kolom (bila struktur ditampilkan).
    if (opts.struct) {
      const st = structureOf(site);
      for (const c of columnsOf(site, f, pos)) {
        const { w, l } = columnDims(st, c);
        const rot = ((Number(c.rot) || 0) * Math.PI) / 180;
        const u: Pt = [Math.cos(rot), Math.sin(rot)];
        const h = Math.max(0.2, num(c.height, height.get(f) ?? 3));
        items.push({ kind: 'COLUMN', floor: f, solid: { type: 'box', p0: [c.x - (u[0] * w) / 2, c.y - (u[1] * w) / 2], p1: [c.x + (u[0] * w) / 2, c.y + (u[1] * w) / 2], t: l, z0, z1: z0 + h } });
      }
    }

    // 4) Tangga: blok per anak tangga, naik setinggi optrede.
    for (const stx of stairsOn(site.stairs, f)) {
      const g = stairGeometry(stx);
      const R = g.riser > 0 ? g.riser : 0.175;
      let k = 0;
      for (const p of g.pieces) {
        if (p.poly.length < 3) continue;
        if (p.kind !== 'BORDES') k++;
        items.push({ kind: 'STAIR', floor: f, solid: { type: 'prism', poly: p.poly, z0, z1: z0 + Math.max(R, k * R) } });
      }
    }
  }

  // 5) Rooftop: dinding kuda-kuda keliling void KUDA + bidang atap.
  for (const r of visibleRooms) {
    if (!isRooftopRoom(site, r)) continue;
    const roof = roofOf(site, r);
    const rc = pos.get(r.id);
    if (!roof || !rc) continue;
    const f = floorKey(r);
    const z = base.get(f) ?? 0;
    const kv = kudaVoid(r);
    let eave = z + num(r.height, 1);
    if (kv) {
      const b = voidBox(kv);
      const kh = kudaWallH(kv);
      const x0 = rc.x + b.x;
      const y0 = rc.y + b.y;
      const x1 = x0 + b.w;
      const y1 = y0 + b.l;
      if (kh > 0) {
        const ring: [Pt, Pt][] = [
          [[x0, y0], [x1, y0]],
          [[x1, y0], [x1, y1]],
          [[x1, y1], [x0, y1]],
          [[x0, y1], [x0, y0]],
        ];
        for (const [p0, p1] of ring) items.push({ kind: 'KUDA', floor: f, solid: { type: 'box', p0, p1, t, z0: z, z1: z + kh } });
      }
      eave = z + kh;
    }
    for (const p of roofPlanesOf(site, r, pos)) {
      const u: Pt = p.eave > 0 ? [(p.B[0] - p.A[0]) / p.eave, (p.B[1] - p.A[1]) / p.eave] : [1, 0];
      const off = (p.eave - p.top) / 2;
      const at = (s: number, tt: number): P3 => [p.A[0] + u[0] * s + p.n[0] * tt, p.A[1] + u[1] * s + p.n[1] * tt, eave + (p.run > 0 ? (tt / p.run) * p.rise : 0)];
      const pts = p.top > 1e-6 ? [at(0, 0), at(p.eave, 0), at(p.eave - off, p.run), at(off, p.run)] : [at(0, 0), at(p.eave, 0), at(p.eave / 2, p.run)];
      items.push({ kind: 'ROOF', floor: f, solid: { type: 'face', pts } });
    }
  }

  // Batas model.
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let zt = 0;
  const grow = (x: number, y: number, z = 0) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
    zt = Math.max(zt, z);
  };
  for (const it of items) {
    const s = it.solid;
    if (s.type === 'box') {
      grow(s.p0[0], s.p0[1], s.z1);
      grow(s.p1[0], s.p1[1], s.z1);
    } else if (s.type === 'prism') s.poly.forEach((q) => grow(q[0], q[1], s.z1));
    else s.pts.forEach((q) => grow(q[0], q[1], q[2]));
  }
  if (!Number.isFinite(x0)) {
    x0 = 0;
    y0 = 0;
    x1 = 10;
    y1 = 10;
  }
  return { items, walls, base, height, bounds: { x0, y0, x1, y1, z1: zt }, labels };
}

/** Dua ruas denah berpotongan? */
export function segCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * Filter Potong (ala Sims): dinding dipendekkan bila menghalangi pandangan —
 * dinding luar yang menghadap kamera, atau dinding apa pun di antara kamera dan titik yang dilihat.
 */
export function wallCut(w: Wall3, cam: Pt, target: Pt): boolean {
  if (w.out && (w.out[0] !== 0 || w.out[1] !== 0)) {
    const m: Pt = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    if ((cam[0] - m[0]) * w.out[0] + (cam[1] - m[1]) * w.out[1] > 0) return true;
  }
  return segCross(cam, target, w.a, w.b);
}
