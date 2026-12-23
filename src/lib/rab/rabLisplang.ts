/**
 * Lisplang beton: bibir beton tegak di tepi dak lantai & balok yang tampak dari luar. Tepinya dihitung otomatis dari denah
 * (tepi dak yang tidak berimpit dak ruangan lain dan tidak menempel tetangga), jadi ikut bergeser bila ruangan diubah.
 * Pengaturan lantai ada di RabSiteModel.lisplang, pengaturan satu sisi di RabRoom.lisp.
 */
import type { RabLispFloor, RabLispShape, RabLispSide, RabLispStyle, RabRoom, RabSiteModel } from '@/types/rab';
import { beamDimsAt } from './rabElevation';
import { distToSeg, linePoint, pointInPoly, polyArea, sideFromTo, type Pt } from './rabGeom';
import { drawWallT, floorKey, floorsOf, frameLines, layoutSite, roomPolyOf, type Prim, type Rect } from './rabPlan';
import { areaHasDak, slabBeamSpans } from './rabStructure';

export const LISP_T = 0.08;
export const LISP_H = 0.3;
export const LISP_SHAPE_LABEL: Record<RabLispShape, string> = { POLOS: 'Polos', BERTINGKAT: 'Bertingkat', KLASIK: 'Profil klasik' };
/** Batas isian (m). */
export const LISP_LIM = { t: [0.05, 0.4], h: [0.1, 2], up: [-1, 1.5], out: [0, 1.5] } as const;
export const clampLisp = (k: keyof typeof LISP_LIM, v: number) => Math.round(Math.max(LISP_LIM[k][0], Math.min(LISP_LIM[k][1], v)) * 1000) / 1000;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r4 = (v: number) => Math.round(v * 10000) / 10000;

export interface LispRun {
  /** "ruangan:sisi:ruas" */
  key: string;
  roomId: string;
  side: number;
  k: number;
  floor: number;
  on: boolean;
  /** Tepi menempel tetangga: hanya berlisplang bila dinyalakan sendiri. */
  neighbor: boolean;
  A: Pt;
  B: Pt;
  L: number;
  u: Pt;
  /** Arah keluar bangunan. */
  n: Pt;
  /** Jarak muka dak dari garis sisi (½ tebal dinding, atau 0 bila tanpa dinding). */
  half: number;
  /** Rentang tepi luar otomatis di sisi ini (m dari A). */
  span: [number, number];
  /** Garis denah: [m dari A, m keluar dari muka dak]. */
  pts: Pt[];
  /** Titik muka dalam & arah tebalnya (siku di sudut), sejajar `pts`. */
  nodes: { q: Pt; m: Pt }[];
  t: number;
  h: number;
  /** Tinggi bawaan (balok + dak, atau 30 cm tanpa balok). */
  h0: number;
  /** Muka atas dak dari dasar lantai (m), biasanya peil ruangan. */
  dak: number;
  /** Tebal dak (m). */
  slab: number;
  /** Tepi atas & bawah dari dasar lantai (m). */
  z1: number;
  z0: number;
  up: number;
  shape: RabLispShape;
  color?: string;
  name: string;
}

/** Semua ruangan (termasuk Area yang dipisah calcView). */
const allRooms = (site: RabSiteModel): RabRoom[] => {
  const ids = new Set(site.rooms.map((r) => r.id));
  return [...site.rooms, ...(site.calc_area_rooms || []).filter((r) => !ids.has(r.id))];
};

const anyOn = (site: RabSiteModel) => Object.values(site.lisplang || {}).some((f) => f.on) || allRooms(site).some((r) => Object.values(r.lisp || {}).some((s) => s?.on));

/** Lantai yang punya dak beton di atas lantai lain. */
export const lispFloors = (site: RabSiteModel): number[] => floorsOf(site).slice(1);

const cache = new WeakMap<RabSiteModel, Map<number, LispRun[]>>();

const cross = (a: Pt, b: Pt) => a[0] * b[1] - a[1] * b[0];
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const meet = (p: Pt, u: Pt, q: Pt, v: Pt): Pt | null => {
  const d = cross(u, v);
  if (Math.abs(d) < 0.02) return null;
  const t = cross([q[0] - p[0], q[1] - p[1]], v) / d;
  return [p[0] + u[0] * t, p[1] + u[1] * t];
};
/** Arah siku antara dua muka: satu langkah keluar di kedua normal. null = terlalu lancip. */
const miter = (n1: Pt, n2: Pt): Pt | null => {
  const k = 1 + dot(n1, n2);
  return k < 0.25 ? null : [(n1[0] + n2[0]) / k, (n1[1] + n2[1]) / k];
};

/** Semua tepi dak tampak luar di satu lantai, termasuk yang lisplangnya mati (`on` = false). */
export function lispRuns(site: RabSiteModel, floor: number): LispRun[] {
  let byFloor = cache.get(site);
  if (!byFloor) cache.set(site, (byFloor = new Map()));
  const hit = byFloor.get(floor);
  if (hit) return hit;
  const out = build(site, floor);
  byFloor.set(floor, out);
  return out;
}

function build(site: RabSiteModel, floor: number): LispRun[] {
  const floors = floorsOf(site);
  const below = floors.filter((f) => f < floor).pop();
  if (below == null) return [];
  const list = allRooms(site);
  const pos: Map<string, Rect> = layoutSite({ ...site, rooms: list });
  const dak = list.filter((r) => floorKey(r) === floor && pos.get(r.id) && (!r.area || areaHasDak({ ...site, rooms: list }, r)) && r.slab !== false);
  const poly = new Map(dak.map((r) => [r.id, roomPolyOf(r, pos.get(r.id)!)]));
  const half = drawWallT(site) / 2;
  const slab = Number(site.structure?.slab_t) > 0 ? Number(site.structure?.slab_t) : 0.12;
  const seg = (o: Parameters<typeof linePoint>[0], c: number, a: number, b: number, ang?: number): [Pt, Pt] => [linePoint(o, c, a, ang), linePoint(o, c, b, ang)];
  const wallsBelow = frameLines(site, below, pos);
  const walls = [...frameLines(site, floor, pos), ...wallsBelow].map((w) => seg(w.o, w.c, w.a, w.b, w.ang));
  const beams = wallsBelow.flatMap((w) => slabBeamSpans(site, below, w, pos).map(([a, b]) => seg(w.o, w.c, a, b, w.ang)));
  const beamH = beamDimsAt(site, below).h;
  const near = (l: [Pt, Pt][], p: Pt) => l.some(([a, b]) => distToSeg(p, a, b) < 0.05);
  const next: [Pt, Pt][] = [];
  for (const r of list) {
    const rc = floorKey(r) === floor || floorKey(r) === below ? pos.get(r.id) : undefined;
    if (!rc) continue;
    const P = roomPolyOf(r, rc);
    r.sides.forEach((s, i) => {
      if (s !== 'DEMPET_TETANGGA' || i >= P.length) return;
      const [a, b] = sideFromTo(P.length, i);
      next.push([P[a], P[b]]);
    });
  }
  const F: RabLispFloor = site.lisplang?.[floor] || {};
  const runs: LispRun[] = [];
  for (const r of dak) {
    const P = poly.get(r.id)!;
    for (let i = 0; i < P.length; i++) {
      const [ia, ib] = sideFromTo(P.length, i);
      const [A, B] = [P[ia], P[ib]];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 0.05) continue;
      const u: Pt = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      let n: Pt = [-u[1], u[0]];
      const at = (s: number, d: number): Pt => [A[0] + u[0] * s + n[0] * d, A[1] + u[1] * s + n[1] * d];
      if (pointInPoly(P, ...at(L / 2, 0.01))) n = [-n[0], -n[1]];
      // Ruas yang 10 cm di luarnya bukan dak ruangan lain.
      const cuts = [0, L];
      const O = at(0, 0.1);
      const others = dak.filter((x) => x.id !== r.id).map((x) => poly.get(x.id)!);
      for (const Q of others)
        Q.forEach((a, k) => {
          const b = Q[(k + 1) % Q.length];
          const [da, db] = [(a[0] - O[0]) * n[0] + (a[1] - O[1]) * n[1], (b[0] - O[0]) * n[0] + (b[1] - O[1]) * n[1]];
          if (da > 0 === db > 0) return;
          const t = da / (da - db);
          const s = (a[0] + (b[0] - a[0]) * t - A[0]) * u[0] + (a[1] + (b[1] - a[1]) * t - A[1]) * u[1];
          if (s > 0.02 && s < L - 0.02) cuts.push(s);
        });
      cuts.sort((a, b) => a - b);
      const spans: [number, number][] = [];
      for (let k = 0; k + 1 < cuts.length; k++) {
        const [a, b] = [cuts[k], cuts[k + 1]];
        if (b - a < 0.05 || others.some((Q) => pointInPoly(Q, ...at((a + b) / 2, 0.1)))) continue;
        const last = spans[spans.length - 1];
        if (last && a - last[1] < 0.001) last[1] = b;
        else spans.push([a, b]);
      }
      const S: RabLispSide = r.lisp?.[i] || {};
      spans.forEach((span, k) => {
        const mid = at((span[0] + span[1]) / 2, 0);
        const neighbor = near(next, mid);
        const h0 = near(beams, mid) ? r3(beamH + slab) : LISP_H;
        const own = S.pts?.[k];
        const pts: Pt[] = own && own.length >= 2 ? own.map(([f, o]) => [f * L, o] as Pt) : [[span[0], 0], [span[1], 0]];
        const pick = <K extends keyof RabLispStyle>(key: K) => S[key] ?? F[key];
        const h = Number(pick('h')) > 0 ? Number(pick('h')) : h0;
        const up = Number(pick('up')) || 0;
        const top = Number(r.peil) || 0;
        runs.push({
          key: `${r.id}:${i}:${k}`, roomId: r.id, side: i, k, floor,
          on: S.on ?? (!!F.on && !neighbor),
          neighbor, A, B, L, u, n,
          half: near(walls, mid) ? half : 0,
          span, pts, nodes: [],
          t: Number(pick('t')) > 0 ? Number(pick('t')) : LISP_T,
          h, h0, up, dak: top, slab,
          z1: r3(top + up),
          z0: r3(top + up - h),
          shape: pick('shape') ?? 'POLOS',
          color: pick('color'),
          name: r.name,
        });
      });
    }
  }
  for (const g of runs) g.nodes = nodesOf(g, runs);
  return runs;
}

/** Titik muka dalam & arah sikunya di tiap dots; ujung di sudut dak bertemu lisplang sisi sebelahnya. */
function nodesOf(g: LispRun, runs: LispRun[]): LispRun['nodes'] {
  const base = (r: LispRun, p: Pt): Pt => [r.A[0] + r.u[0] * p[0] + r.n[0] * (r.half + p[1]), r.A[1] + r.u[1] * p[0] + r.n[1] * (r.half + p[1])];
  const Q = g.pts.map((p) => base(g, p));
  const dir = (r: LispRun, q: Pt[], i: number) => {
    const [a, b] = [q[i], q[i + 1]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const d: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const m: Pt = [-d[1], d[0]];
    return { d, n: dot(m, r.n) < 0 ? ([-m[0], -m[1]] as Pt) : m };
  };
  const last = Q.length - 1;
  return Q.map((q, i) => {
    if (i > 0 && i < last) {
      const [a, b] = [dir(g, Q, i - 1), dir(g, Q, i)];
      return { q, m: miter(a.n, b.n) ?? b.n };
    }
    const me = dir(g, Q, i ? last - 1 : 0);
    const flat = { q, m: me.n };
    const corner = i ? g.span[1] : g.span[0];
    if (Math.abs(g.pts[i][0] - corner) > 0.011) return flat;
    const c: Pt = [g.A[0] + g.u[0] * corner, g.A[1] + g.u[1] * corner];
    for (const o of runs) {
      if (o === g) continue;
      for (const e of [0, 1] as const) {
        const s = o.span[e];
        const p: Pt = [o.A[0] + o.u[0] * s, o.A[1] + o.u[1] * s];
        if (Math.hypot(p[0] - c[0], p[1] - c[1]) > 0.03) continue;
        if (Math.abs(cross(g.u, o.u)) < 0.02) {
          // Segaris dengan tepi tanpa dinding (balkon): menutup sampai muka luar dinding di sudutnya.
          const k = dot(g.n, o.n) > 0 && o.half < g.half - 0.01 ? (i ? g.half : -g.half) : 0;
          if (k) return { q: [q[0] + g.u[0] * k, q[1] + g.u[1] * k], m: me.n };
          continue;
        }
        const oq = o.pts.map((x) => base(o, x));
        const oi = e ? o.pts.length - 1 : 0;
        if (o.on && Math.abs(o.pts[oi][0] - s) <= 0.011) {
          const you = dir(o, oq, e ? oi - 1 : 0);
          const m = miter(me.n, you.n);
          const x = m && meet(q, me.d, oq[oi], you.d);
          if (m && x) return { q: x, m };
        }
        // Sisi sebelahnya tanpa lisplang: berhenti rata dengan muka sisi itu.
        const x = meet(q, me.d, base(o, [s, 0]), o.u);
        if (x && Math.hypot(x[0] - q[0], x[1] - q[1]) < 0.6) return { q: x, m: me.n };
      }
    }
    return flat;
  });
}

/** Irisan melintang dari bawah ke atas: [tinggi bawah, tinggi atas, keluar bawah, keluar atas] (m, keluar dari muka dak). */
export function lispSlices(g: Pick<LispRun, 't' | 'h' | 'shape'>): [number, number, number, number][] {
  const { t, h } = g;
  if (g.shape === 'BERTINGKAT') {
    const s = Math.max(0.03, t * 0.4);
    return [[0, h * 0.4, t, t], [h * 0.4, h * 0.72, t + s, t + s], [h * 0.72, h, t + 2 * s, t + 2 * s]];
  }
  if (g.shape === 'KLASIK') {
    const k = Math.min(1, h / 0.42);
    const w = 0.1 * k;
    // Dari atas: bibir, lengkung S, list tipis, badan polos, list bawah.
    const top: [number, number, number][] = [[0.035, 1, 1], [0.02, 0.92, 0.98], [0.03, 0.68, 0.92], [0.03, 0.42, 0.68], [0.02, 0.34, 0.42], [0.018, 0.44, 0.44]];
    const out: [number, number, number, number][] = [];
    let z = h;
    for (const [dz, a, b] of top) {
      out.unshift([z - dz * k, z, t + w * a, t + w * b]);
      z -= dz * k;
    }
    const low = 0.045 * k;
    out.unshift([low, z, t, t]);
    out.unshift([0, low, t + w * 0.25, t + w * 0.25]);
    return out;
  }
  return [[0, h, t, t]];
}

/** Tebal terluar (termasuk undakan / profil). */
export const lispOuter = (g: Pick<LispRun, 't' | 'h' | 'shape'>) => Math.max(...lispSlices(g).flatMap((s) => [s[2], s[3]]));

const off = (p: { q: Pt; m: Pt }, d: number): Pt => [p.q[0] + p.m[0] * d, p.q[1] + p.m[1] * d];

/** Lisplang yang maju dari muka dak disambung pelat setebal dak: bidang denah tiap ruas. */
export function lispPlates(g: LispRun): Pt[][] {
  const N = g.nodes.length - 1;
  const base = g.nodes.map(({ q, m }, i): Pt => {
    const [s, o] = lispLocal(g, ...q);
    return i && i < N ? lispWorld(g, s, 0) : [q[0] - m[0] * o, q[1] - m[1] * o];
  });
  return g.nodes.slice(1).flatMap((b, i) => (Math.max(g.pts[i][1], g.pts[i + 1][1]) > 0.004 ? [[base[i], base[i + 1], b.q, g.nodes[i].q] as Pt[]] : []));
}
/** Tinggi pelat penyambung (bawah, atas) dari dasar lantai; tidak lebih tinggi dari lisplangnya. */
const plateZ = (g: LispRun): [number, number] => {
  const z1 = Math.max(g.z0 + Math.min(g.slab, g.h), Math.min(g.dak, g.z1));
  return [z1 - Math.min(g.slab, g.h), z1];
};

/** Kotak-kotak bersudut siku: muka bawah & atas (titik denah + tinggi dari dasar lantai). `grow` = tebal plester. */
export function lispHexas(g: LispRun, grow = 0): { bot: [number, number, number][]; top: [number, number, number][] }[] {
  const out: { bot: [number, number, number][]; top: [number, number, number][] }[] = [];
  for (let i = 0; i + 1 < g.nodes.length; i++) {
    const [a, b] = [g.nodes[i], g.nodes[i + 1]];
    for (const [z0, z1, o0, o1] of lispSlices(g)) {
      const ring = (z: number, o: number) => [off(a, 0), off(b, 0), off(b, o + grow), off(a, o + grow)].map((p) => [p[0], p[1], r4(g.z0 + z)] as [number, number, number]);
      out.push({ bot: ring(z0, o0), top: ring(z1, o1) });
    }
  }
  const [a, b] = plateZ(g);
  for (const q of lispPlates(g)) out.push({ bot: q.map((p) => [p[0], p[1], r4(a - grow)]), top: q.map((p) => [p[0], p[1], r4(b)]) });
  return out;
}

/** Bidang denah lisplang (muka dalam → muka luar). */
export function lispPoly(g: LispRun): Pt[] {
  const o = lispOuter(g);
  return [...g.nodes.map((p) => off(p, 0)), ...[...g.nodes].reverse().map((p) => off(p, o))];
}

const pathLen = (g: LispRun, d: number) => g.nodes.slice(1).reduce((a, p, i) => { const [x, y] = [off(g.nodes[i], d), off(p, d)]; return a + Math.hypot(y[0] - x[0], y[1] - x[1]); }, 0);

export interface LispQty {
  /** Panjang muka luar & panjang rata-rata (m). */
  len: number;
  mid: number;
  m3: number;
  /** Muka luar + bawah (m²). */
  form: number;
  /** Muka luar + bawah + atas (m²): plester, aci, cat. */
  face: number;
  /** Profil klasik (m'). */
  list: number;
  /** Pelat penyambung bila lisplang maju dari muka dak (m²), sudah termasuk di m3, form & face. */
  plate: number;
}

export function lispQty(g: LispRun): LispQty {
  const klasik = g.shape === 'KLASIK';
  // Profil klasik = badan beton polos + list profil tempel (baris sendiri, m').
  const S = lispSlices(klasik ? { ...g, shape: 'POLOS' } : g);
  const len = pathLen(g, g.t);
  let [m3, face, step] = [0, 0, 0];
  S.forEach(([z0, z1, a, b], i) => {
    const w = (a + b) / 2;
    m3 += pathLen(g, w / 2) * w * (z1 - z0);
    face += pathLen(g, w) * Math.hypot(z1 - z0, b - a);
    if (i) step += pathLen(g, a) * Math.abs(a - S[i - 1][3]);
  });
  const [bot, top] = [S[0][2], S[S.length - 1][3]];
  const form = face + step + pathLen(g, bot / 2) * bot;
  const plate = lispPlates(g).reduce((a, q) => a + Math.abs(polyArea(q)), 0);
  return { len, mid: pathLen(g, g.t / 2), m3: m3 + plate * Math.min(g.slab, g.h), form: form + plate, face: form + pathLen(g, top / 2) * top + 2 * plate, list: klasik ? len : 0, plate };
}

export const lispOn = (site: RabSiteModel, floor?: number): LispRun[] => (anyOn(site) ? (floor == null ? lispFloors(site) : [floor]).flatMap((f) => lispRuns(site, f)).filter((g) => g.on) : []);

const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');

export function lispTotals(site: RabSiteModel): LispQty & { n: number; why: string } {
  const T = { n: 0, len: 0, mid: 0, m3: 0, form: 0, face: 0, list: 0, plate: 0, why: '' };
  const groups = new Map<string, number>();
  for (const g of lispOn(site)) {
    const q = lispQty(g);
    T.n++;
    for (const k of ['len', 'mid', 'm3', 'form', 'face', 'list', 'plate'] as const) T[k] += q[k];
    const k = `lantai ${g.floor} ${LISP_SHAPE_LABEL[g.shape].toLowerCase()} ${f2(g.t * 100)} × ${f2(g.h * 100)} cm`;
    groups.set(k, (groups.get(k) || 0) + q.mid);
  }
  for (const k of ['len', 'mid', 'm3', 'form', 'face', 'list', 'plate'] as const) T[k] = r3(T[k]);
  T.why = [...groups].map(([k, m]) => `${k}: ${f2(m)} m'`).join(' · ') + (T.plate > 0.005 ? ` · termasuk pelat penyambung ke dak ${f2(T.plate)} m²` : '');
  return T;
}

/** Garis denah: muka luar & ujung-ujungnya. */
export function lispPrims(site: RabSiteModel, floor: number): Prim[] {
  return lispOn(site, floor).flatMap((g): Prim[] => {
    const o = lispOuter(g);
    const line = (a: Pt, b: Pt, w?: number): Prim => ({ k: 'L', layer: 'LISPLANG', x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]), ...(w ? { w } : {}) });
    const ds = o > g.t + 0.005 ? [o, g.t] : [o];
    const N = g.nodes;
    const out = ds.flatMap((d, k) => N.slice(1).map((p, i) => line(off(N[i], d), off(p, d), k ? 0.5 : undefined)));
    return [...out, line(off(N[0], 0), off(N[0], o)), line(off(N[N.length - 1], 0), off(N[N.length - 1], o))];
  });
}

// ---------------------------------------------------------------- ubah

const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export function setLispFloor(site: RabSiteModel, floor: number, p: Partial<RabLispFloor>): RabSiteModel {
  const v = clean({ ...site.lisplang?.[floor], ...p });
  const all: Record<string, RabLispFloor> = { ...site.lisplang, [floor]: v };
  if (!Object.keys(v).length) delete all[floor];
  return { ...site, lisplang: Object.keys(all).length ? all : undefined };
}

export function setLispSide(site: RabSiteModel, roomId: string, side: number, p: Partial<RabLispSide> | null): RabSiteModel {
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      if (r.id !== roomId) return r;
      const v = p ? clean({ ...r.lisp?.[side], ...p }) : {};
      const all = { ...r.lisp, [side]: v };
      if (!Object.keys(v).length) delete all[side];
      return { ...r, lisp: Object.keys(all).length ? all : undefined };
    }),
  };
}

/** Lantai dinyalakan / dimatikan: pilihan nyala-mati per sisi dilepas, ukurannya tetap. */
export function toggleLispFloor(site: RabSiteModel, floor: number, on: boolean): RabSiteModel {
  const rooms = site.rooms.map((r) => {
    if (!r.lisp || floorKey(r) !== floor) return r;
    const all = Object.fromEntries(Object.entries(r.lisp).map(([k, v]) => [k, clean({ ...v, on: undefined })]).filter(([, v]) => Object.keys(v as object).length));
    return { ...r, lisp: Object.keys(all).length ? all : undefined };
  });
  return setLispFloor({ ...site, rooms }, floor, { on: on || undefined });
}

/** Tidak ada yang bersilangan, urut dari awal ke akhir, minimal 10 cm. Hasil null = geseran ditolak. */
export function lispPtsError(pts: Pt[]): string | null {
  if (pts.length < 2) return 'Lisplang minimal 2 dots.';
  for (let i = 1; i < pts.length; i++) if (pts[i][0] - pts[i - 1][0] < (pts.length === 2 ? 0.1 : 0.01)) return 'Dots harus berurutan dan lisplang minimal 10 cm.';
  return null;
}

/** Simpan garis denah satu ruas; kembali ke bentuk otomatis bila sama dengan tepi dak. */
export function setLispPts(site: RabSiteModel, g: LispRun, pts: Pt[]): RabSiteModel {
  const mine = lispRuns(site, g.floor).filter((x) => x.roomId === g.roomId && x.side === g.side);
  const list = mine.map((x) => (x.k === g.k ? pts : x.pts));
  const auto = list.every((p, i) => p.length === 2 && [0, 1].every((e) => Math.abs(p[e][0] - mine[i].span[e]) < 0.004 && Math.abs(p[e][1]) < 0.004));
  return setLispSide(site, g.roomId, g.side, { pts: auto ? undefined : list.map((p) => p.map(([s, o]) => [r4(s / g.L), r3(o)] as [number, number])) });
}

/** Nomor sisi berubah (dots ruangan ditambah/dihapus, cermin). Sisi yang dibelah/digabung kembali mengikuti tepi dak. */
export function mapLisp(l: RabRoom['lisp'], to: (side: number) => { side: number; flip?: boolean }[]): { lisp?: RabRoom['lisp'] } {
  if (!l) return {};
  const out: NonNullable<RabRoom['lisp']> = {};
  for (const [k, v] of Object.entries(l)) {
    if (!v) continue;
    const t = to(Number(k));
    for (const { side, flip } of t) {
      if (out[side]) {
        out[side] = clean({ ...out[side], pts: undefined });
        continue;
      }
      out[side] = t.length > 1 ? clean({ ...v, pts: undefined }) : flip && v.pts ? { ...v, pts: v.pts.map((p) => p.map(([s, o]) => [r4(1 - s), o] as [number, number]).reverse()).reverse() } : v;
    }
  }
  return { lisp: Object.keys(out).length ? out : undefined };
}

/** Ruas dengan ubahan sementara (saat diseret), sikunya dihitung ulang terhadap ruas lain. */
export function withLisp(g: LispRun, p: Partial<LispRun>, runs: LispRun[]): LispRun {
  const next = { ...g, ...p };
  next.z1 = r3(next.dak + next.up);
  next.z0 = r3(next.z1 - next.h);
  return { ...next, nodes: nodesOf(next, runs.map((x) => (x === g || x.key === g.key ? next : x)).filter((x) => x !== next).concat(next)) };
}

/** Titik denah → [m dari awal sisi, m keluar dari muka dak]. */
export const lispLocal = (g: LispRun, x: number, y: number): Pt => [(x - g.A[0]) * g.u[0] + (y - g.A[1]) * g.u[1], (x - g.A[0]) * g.n[0] + (y - g.A[1]) * g.n[1] - g.half];
/** Kebalikannya. */
export const lispWorld = (g: LispRun, s: number, o: number): Pt => [g.A[0] + g.u[0] * s + g.n[0] * (g.half + o), g.A[1] + g.u[1] * s + g.n[1] * (g.half + o)];

/** Tepi dak terdekat dari satu titik (untuk seret dari panel). */
export function nearestLisp(runs: LispRun[], x: number, y: number, max = 0.7): LispRun | null {
  let best: LispRun | null = null;
  let bd = max;
  for (const g of runs) {
    const d = distToSeg([x, y], lispWorld(g, g.span[0], 0), lispWorld(g, g.span[1], 0));
    if (d < bd) [best, bd] = [g, d];
  }
  return best;
}

const stick = (v: number, list: number[], tol: number) => list.filter((x) => Math.abs(x - v) < tol).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];

/** Geser satu dots: menempel ke ujung tepi dak & sejajar dots lain; `free` = tanpa tempel. */
export function dragLispDot(g: LispRun, pts: Pt[], i: number, [s, o]: Pt, free = false): Pt[] {
  const others = pts.filter((_, k) => k !== i);
  const lo = i ? pts[i - 1][0] + 0.05 : g.span[0] - 1;
  const hi = i < pts.length - 1 ? pts[i + 1][0] - 0.05 : g.span[1] + 1;
  const s1 = free ? s : (stick(s, g.span, 0.1) ?? Math.round(s / 0.05) * 0.05);
  const o1 = free ? o : (stick(o, [0, ...others.map((p) => p[1])], 0.04) ?? Math.round(o * 100) / 100);
  return pts.map((p, k) => (k === i ? [r4(Math.max(lo, Math.min(hi, s1))), clampLisp('out', o1)] : p));
}

/** Geser seluruh ruas keluar-masuk; ruas yang lebih pendek dari tepinya juga bisa digeser menyusur. */
export function dragLispBody(g: LispRun, pts: Pt[], ds: number, dout: number, free = false): Pt[] {
  const [a, b] = [pts[0][0], pts[pts.length - 1][0]];
  const low = Math.min(...pts.map((p) => p[1]));
  let o = low + dout;
  if (!free) o = Math.abs(o) < 0.03 ? 0 : Math.round(o * 100) / 100;
  o = Math.max(0, Math.min(LISP_LIM.out[1], o)) - low;
  let d = 0;
  if (b - a < g.span[1] - g.span[0] - 0.02) {
    d = Math.max(g.span[0] - a, Math.min(g.span[1] - b, ds));
    if (!free) d = Math.abs(a + d - g.span[0]) < 0.1 ? g.span[0] - a : Math.abs(b + d - g.span[1]) < 0.1 ? g.span[1] - b : Math.round((a + d) / 0.05) * 0.05 - a;
  }
  return pts.map((p) => [r4(p[0] + d), clampLisp('out', p[1] + o)] as Pt);
}

export const addLispDot = (pts: Pt[], i: number): Pt[] => [...pts.slice(0, i + 1), [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2], ...pts.slice(i + 1)];
