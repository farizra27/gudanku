/**
 * Kaca mati sudut: satu jendela yang menyambung di dua sisi lewat titik sudut ruangan.
 *
 * Sisi A = sisi yang berakhir di titik sudut v (sisi v − 1), sisi B = sisi yang mulai di titik itu (sisi v).
 * Lebar diukur dari as sudut dinding. Tiap sisi ikut `placeOpenings` sebagai bukaan semu (`corner`), jadi lubang dinding,
 * balok gantung, roster, pipa, dan alat listrik memperlakukannya seperti jendela biasa.
 */
import type { RabCornerGlass, RabOpeningType, RabRoom, RabSiteModel } from '@/types/rab';
import type { DoorAnim, Item3, Solid3 } from './rab3d';
import { inwardSign, lineParam, linePoint, pointInPoly, type GEdge, type Pt } from './rabGeom';
import { headHeight, KUSEN, openingZ } from './rabOpeningSize';
import { floorKey, layoutSite, placeOpenings, roomEdges, roomPolyOf, type PlacedOpening, type Prim, type Rect } from './rabPlan';
import { hasRadius } from './rabRadius';
import { unitCount } from './rabRooms';
import { floorWallH } from './rabElevation';

export type CornerSide = 'A' | 'B';
export const CORNER_SIDES: CornerSide[] = ['A', 'B'];
export const CG_DEFAULT = { near: 0.6, far: 1, h: 1.5, sash: 0.4 };
export const CG_MIN = 0.2;
const ALU_K = '#1f2937';
const ALU_W = '#f8fafc';
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface CornerSpot {
  /** `${ruangan}:${titik}` */
  key: string;
  room: RabRoom;
  floor: number;
  v: number;
  V: Pt;
  poly: Pt[];
  edge: Record<CornerSide, GEdge & { side: number }>;
  /** Arah menjauhi sudut di sepanjang sisi. */
  d: Record<CornerSide, Pt>;
  /** Normal ke luar rumah. */
  n: Record<CornerSide, Pt>;
  len: Record<CornerSide, number>;
  /** Sisi yang ada di kiri sudut bila dilihat dari luar. */
  left: CornerSide;
  wallH: number;
}
export interface CornerGeom extends CornerSpot {
  g: RabCornerGlass;
  /** `${ruangan}:${id}` */
  id: string;
  w: Record<CornerSide, number>;
  z0: number;
  z1: number;
}

export const other = (s: CornerSide): CornerSide => (s === 'A' ? 'B' : 'A');
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];

/** Titik di sisi `on`: s meter dari sudut, off meter ke luar dari as dinding. */
export const cornerAt = (c: CornerSpot, on: CornerSide, s: number, off = 0): Pt => [c.V[0] + c.d[on][0] * s + c.n[on][0] * off, c.V[1] + c.d[on][1] * s + c.n[on][1] * off];
/** Titik pertemuan (miter) kedua sisi pada jarak `off` dari as. */
export const cornerMiter = (c: CornerSpot, off: number): Pt => {
  const k = off / (1 + dot(c.n.A, c.n.B));
  return [c.V[0] + (c.n.A[0] + c.n.B[0]) * k, c.V[1] + (c.n.A[1] + c.n.B[1]) * k];
};
/** Titik denah → [jarak dari sudut, jarak ke luar] di sisi `on`. */
export const cornerLocal = (c: CornerSpot, on: CornerSide, p: Pt): [number, number] => {
  const q: Pt = [p[0] - c.V[0], p[1] - c.V[1]];
  return [dot(q, c.d[on]), dot(q, c.n[on])];
};

/** Sudut ke-v sebuah ruangan. Teks = alasan sudut itu tidak bisa dipasangi kaca. */
export function cornerSpot(site: RabSiteModel, r: RabRoom, v: number, pos: Map<string, Rect>): CornerSpot | string {
  const rc = pos.get(r.id);
  if (!rc) return 'Ruangan tidak ditemukan';
  if (r.area) return 'Hanya untuk sudut ruangan';
  const poly = roomPolyOf(r, rc);
  const N = poly.length;
  if (!(v >= 0 && v < N)) return 'Sudutnya sudah tidak ada';
  const sA = (v - 1 + N) % N;
  if (r.sides[sA] !== 'LUAR' || r.sides[v] !== 'LUAR') return 'Kedua sisi sudut harus dinding Luar';
  if (hasRadius(r)) return 'Tidak bisa di ruangan bersudut lengkung';
  const V = poly[v];
  const dir = (q: Pt): [Pt, number] => {
    const L = Math.hypot(q[0] - V[0], q[1] - V[1]) || 1;
    return [[(q[0] - V[0]) / L, (q[1] - V[1]) / L], L];
  };
  const [dA, lA] = dir(poly[sA]);
  const [dB, lB] = dir(poly[(v + 1) % N]);
  const nOf = (d: Pt): Pt => {
    const n: Pt = [-d[1], d[0]];
    const m: Pt = [V[0] + d[0] * 0.05, V[1] + d[1] * 0.05];
    return pointInPoly(poly, m[0] + n[0] * 0.01, m[1] + n[1] * 0.01) ? [-n[0], -n[1]] : n;
  };
  const [nA, nB] = [nOf(dA), nOf(dB)];
  // Sudut cembung: sisi B menjauh ke arah dalam sisi A. Terlalu lurus atau terlalu runcing tidak bisa disambung siku.
  if (dot(nA, dB) > -0.17) return 'Hanya untuk sudut yang menonjol ke luar';
  if (1 + dot(nA, nB) < 0.3) return 'Sudutnya terlalu runcing';
  const edges = roomEdges(r, rc);
  const eg = (s: number) => ({ ...edges[s], side: s });
  const f = floorKey(r);
  const c: CornerSpot = {
    key: `${r.id}:${v}`, room: r, floor: f, v, V, poly,
    edge: { A: eg(sA), B: eg(v) }, d: { A: dA, B: dB }, n: { A: nA, B: nB }, len: { A: lA, B: lB },
    left: dot(dA, [nA[1], -nA[0]]) < 0 ? 'A' : 'B',
    wallH: Math.max(0.5, Number(r.height) || floorWallH(site, f)),
  };
  for (const q of site.rooms) {
    if (q.id === r.id || q.area || floorKey(q) !== f) continue;
    const qc = pos.get(q.id);
    const pl = qc && roomPolyOf(q, qc);
    if (pl && CORNER_SIDES.some((s) => [0.05, 0.3, 0.6].some((t) => t < c.len[s] && pointInPoly(pl, ...cornerAt(c, s, t, 0.12))))) return `Sudut ini menempel ke ${q.name}`;
  }
  return c;
}

/** Semua sudut lantai ini yang bisa dipasangi kaca. */
export function cornerSpots(site: RabSiteModel, floor: number, pos = layoutSite(site)): CornerSpot[] {
  return site.rooms.flatMap((r) => (floorKey(r) !== floor || r.view_hidden || !pos.has(r.id) ? [] : roomPolyOf(r, pos.get(r.id)!).map((_, v) => cornerSpot(site, r, v, pos)).filter((c): c is CornerSpot => typeof c !== 'string')));
}
export function nearestSpot(site: RabSiteModel, floor: number, p: { x: number; y: number }, max = 1): CornerSpot | null {
  let best: CornerSpot | null = null;
  let bd = max;
  for (const c of cornerSpots(site, floor)) {
    const d = Math.hypot(c.V[0] - p.x, c.V[1] - p.y);
    if (d < bd) [bd, best] = [d, c];
  }
  return best;
}

/** Lebar paling jauh satu sisi: sisakan 20 cm dinding di ujung sebelahnya. */
export const cornerMax = (c: CornerSpot, on: CornerSide) => Math.max(CG_MIN, r3(c.len[on] - 0.2));

export function cornerGeom(site: RabSiteModel, c: CornerSpot, g: RabCornerGlass): CornerGeom {
  const w = { A: cl(Number(g.a) || CG_DEFAULT.near, CG_MIN, cornerMax(c, 'A')), B: cl(Number(g.b) || CG_DEFAULT.far, CG_MIN, cornerMax(c, 'B')) };
  const top = c.wallH - 0.02;
  const h = cl(Number(g.h) || CG_DEFAULT.h, 0.3, top);
  const z0 = r3(cl(g.z != null ? Number(g.z) : headHeight(site) - h, 0, top - h));
  return { ...c, g, id: `${c.room.id}:${g.id}`, w, z0, z1: r3(z0 + h) };
}

export const hasCorner = (site: RabSiteModel) => site.rooms.some((r) => r.corner_glass?.length);
/** Kaca sudut yang sah di posisi `pos`. */
export function cornersOf(site: RabSiteModel, pos = layoutSite(site), floor?: number): CornerGeom[] {
  return site.rooms.flatMap((r) =>
    !r.corner_glass?.length || (floor != null && floorKey(r) !== floor) ? [] : r.corner_glass.flatMap((g) => {
      const c = cornerSpot(site, r, g.v, pos);
      return typeof c === 'string' ? [] : [cornerGeom(site, c, g)];
    }),
  );
}
/** Kaca yang sudutnya tidak lagi sah (mis. sisinya diubah menjadi Dempet): tidak digambar, hanya ditandai. */
export function brokenCorners(site: RabSiteModel, floor: number, pos = layoutSite(site)): { id: string; at: Pt; why: string }[] {
  return site.rooms.flatMap((r) =>
    floorKey(r) !== floor || !pos.has(r.id) ? [] : (r.corner_glass ?? []).flatMap((g) => {
      const c = cornerSpot(site, r, g.v, pos);
      const pl = roomPolyOf(r, pos.get(r.id)!);
      return typeof c === 'string' ? [{ id: `${r.id}:${g.id}`, at: pl[g.v] ?? pl[0], why: c }] : [];
    }),
  );
}

/** Dua bukaan semu (sisi A & B) untuk `placeOpenings`. Nomor bukaannya negatif supaya tidak tertukar dengan bukaan ruangan. */
export function cornerOpenings(site: RabSiteModel, pos: Map<string, Rect>): PlacedOpening[] {
  if (!hasCorner(site)) return [];
  const codes = cornerCodes(site);
  return cornersOf(site, pos).flatMap((c) =>
    CORNER_SIDES.map((on, k): PlacedOpening => {
      const e = c.edge[on];
      const t = lineParam(e.o, e.c, c.V[0], c.V[1], e.ang).t;
      const end: 1 | -1 = Math.abs(t - e.a) < Math.abs(t - e.b) ? -1 : 1;
      const [a, b] = end < 0 ? [e.a, e.a + c.w[on]] : [e.b - c.w[on], e.b];
      const inS = inwardSign(e, c.poly);
      const type: RabOpeningType = { id: `KS:${c.id}:${on}`, code: codes.get(c.id) ?? 'KS', name: 'Kaca sudut', kind: 'JENDELA', width: r3(c.w[on] - 2 * KUSEN), height: r3(c.z1 - c.z0 - 2 * KUSEN), ...(c.z0 < 0.02 ? { to_floor: true } : {}) };
      return {
        room_id: c.room.id, opening_idx: -100 - 2 * c.room.corner_glass!.indexOf(c.g) - k, unit_idx: 0, type, side: e.side,
        o: e.o, c: e.c, wall_a: e.a, wall_b: e.b, a: r3(a), b: r3(b), hand: 'LEFT', dir: 'OUT', is_auto: false, through: null,
        ang: e.ang, rev: e.rev, dside: e.o === 'V' ? (inS < 0 ? 1 : 3) : inS < 0 ? 0 : 2, sill: c.z0, corner: { id: c.id, on, end },
      };
    }),
  );
}

/** Rentang balok gantung: dudukan di kedua ujung, tetapi di titik sudut kaca hanya sampai muka balok sisi sebelahnya. */
export function lintelSpan(o: PlacedOpening, seat: number, w: number): [number, number] {
  if (!o.corner) return [o.a - seat, o.b + seat];
  const e = (o.corner.on === 'A' ? 1 : -1) * (w / 2);
  return o.corner.end < 0 ? [o.a - e, o.b + seat] : [o.a - seat, o.b + e];
}
/** Lubang dinding: di titik sudut diteruskan setebal dinding supaya sudutnya ikut terbuka. */
export const cornerHole = (o: PlacedOpening, t2: number): [number, number] => (!o.corner ? [o.a, o.b] : o.corner.end < 0 ? [o.a - t2 - 0.001, o.b] : [o.a, o.b + t2 + 0.001]);

/** Alasan bentuk/posisi ini ditolak: menabrak pintu, jendela, atau kaca sudut lain. '' = boleh. */
export function cornerClash(site: RabSiteModel, c: CornerGeom, pos = layoutSite(site)): string {
  for (const o of placeOpenings(site, pos)) {
    if (o.corner?.id === c.id) continue;
    const r = site.rooms.find((x) => x.id === o.room_id);
    if (!r || floorKey(r) !== c.floor) continue;
    const z = openingZ(o, c.wallH, headHeight(site));
    if (!z || z[1] <= c.z0 + 0.005 || z[0] >= c.z1 - 0.005) continue;
    for (const on of CORNER_SIDES) {
      const [p, q] = [o.a, o.b].map((t) => cornerLocal(c, on, linePoint(o.o, o.c, t, o.ang)));
      if (Math.abs(p[1]) > 0.15 || Math.abs(q[1]) > 0.15) continue;
      if (Math.max(p[0], q[0]) > 0.005 && Math.min(p[0], q[0]) < c.w[on] - 0.005) return `Menabrak ${o.type.code || o.type.name}`;
    }
  }
  return '';
}

// ---------------------------------------------------------------- kolom

/** Sisi tempat kolom sudut berdiri. Bawaan: di tepi sisi yang lebih sempit supaya balok yang menggantung sependek mungkin. */
export const cornerColSides = (c: CornerGeom): CornerSide[] => (c.g.col === 'AB' ? ['A', 'B'] : [c.g.col ?? (c.w.B < c.w.A ? 'B' : 'A')]);

/** Titik kolom sudut dipindah ke tepi kaca. `size` = lebar K1. */
export function shiftCornerCols(site: RabSiteModel, floor: number, pos: Map<string, Rect>, pts: { x: number; y: number }[], size: number): { x: number; y: number }[] {
  if (!hasCorner(site)) return pts;
  let out = pts;
  for (const c of cornersOf(site, pos, floor)) {
    out = out.filter((p) => Math.hypot(p.x - c.V[0], p.y - c.V[1]) > 0.03);
    for (const on of cornerColSides(c)) {
      const s = c.w[on] + size / 2;
      const q = cornerAt(c, on, s);
      if (s < c.len[on] - size && !out.some((p) => Math.hypot(p.x - q[0], p.y - q[1]) < size)) out = [...out, { x: r3(q[0]), y: r3(q[1]) }];
    }
  }
  return out;
}

/** Peringatan struktur: kolom lantai atas di sudut kaca, dan kolom geseran yang berdiri di bukaan lain. */
export function cornerWarn(site: RabSiteModel, c: CornerGeom, colsUp: { x: number; y: number; kind: string }[], size: number, pos = layoutSite(site)): string[] {
  const out: string[] = [];
  const up = colsUp.find((k) => k.kind === 'K1' && Math.hypot(k.x - c.V[0], k.y - c.V[1]) < 0.2);
  if (up) out.push('Kolom lantai atas berdiri di sudut ini. Di bawahnya hanya ada balok yang menggantung, jadi mintalah perencana struktur memeriksanya.');
  const zones = cornerColSides(c).map((on) => ({ on, s: [c.w[on], c.w[on] + size] }));
  for (const o of placeOpenings(site, pos)) {
    if (o.corner?.id === c.id || floorKey(site.rooms.find((r) => r.id === o.room_id) ?? { floor: -99 }) !== c.floor) continue;
    const hit = zones.some(({ on, s }) => {
      const [p, q] = [o.a, o.b].map((t) => cornerLocal(c, on, linePoint(o.o, o.c, t, o.ang)));
      return Math.abs(p[1]) < 0.15 && Math.abs(q[1]) < 0.15 && Math.max(p[0], q[0]) > s[0] + 0.01 && Math.min(p[0], q[0]) < s[1] - 0.01;
    });
    if (hit) {
      out.push(`Kolom di tepi kaca terkena bukaan ${o.type.code || o.type.name}. Beri jarak minimal ${Math.round(size * 100)} cm.`);
      break;
    }
  }
  return out;
}

// ---------------------------------------------------------------- ubah data

export const patchCorner = (site: RabSiteModel, id: string, fn: (g: RabCornerGlass) => RabCornerGlass | null): RabSiteModel => ({
  ...site,
  rooms: site.rooms.map((r) => {
    if (!r.corner_glass?.some((g) => `${r.id}:${g.id}` === id)) return r;
    const list = r.corner_glass.flatMap((g) => (`${r.id}:${g.id}` === id ? (fn(g) ?? []) : [g]));
    return { ...r, corner_glass: list.length ? list : undefined };
  }),
});
/** Pasang kaca di sudut c (mengganti yang sudah ada di sudut itu). */
export const putCorner = (site: RabSiteModel, c: CornerSpot, g: RabCornerGlass): RabSiteModel => ({
  ...site,
  rooms: site.rooms.map((r) => (r.id === c.room.id ? { ...r, corner_glass: [...(r.corner_glass ?? []).filter((x) => x.v !== c.v && x.id !== g.id), { ...g, v: c.v }] } : r)),
});
const swap = (g: RabCornerGlass): RabCornerGlass => ({ ...g, a: g.b, b: g.a, ...(g.sash ? { sash: { ...g.sash, on: other(g.sash.on) } } : {}), ...(g.col && g.col !== 'AB' ? { col: other(g.col) } : {}) });
/** Tukar lebar kiri & kanan. */
export const mirrorCorner = swap;
/** Pindahkan ke sudut lain; kiri dan kanan (dilihat dari luar) dipertahankan. */
export function moveCorner(site: RabSiteModel, from: CornerGeom, to: CornerSpot): RabSiteModel {
  const g = from.left === to.left ? from.g : swap(from.g);
  return putCorner(patchCorner(site, from.id, () => null), to, { ...g, a: Math.min(g.a, cornerMax(to, 'A')), b: Math.min(g.b, cornerMax(to, 'B')) });
}
/** Kaca baru: sisi kiri 60 cm, sisi kanan 100 cm. */
export function newCorner(c: CornerSpot, id: string, o: Partial<RabCornerGlass> = {}): RabCornerGlass {
  const w = (on: CornerSide) => Math.min(on === c.left ? CG_DEFAULT.near : CG_DEFAULT.far, cornerMax(c, on));
  const g: RabCornerGlass = { id, v: c.v, a: w('A'), b: w('B'), h: CG_DEFAULT.h, ...o };
  return g.sash ? { ...g, sash: { ...g.sash, on: other(c.left) } } : g;
}
/** Lebar daun yang muat di sisinya. */
export const sashW = (c: CornerGeom): number => (c.g.sash ? r3(cl(Number(c.g.sash.w) || CG_DEFAULT.sash, 0.2, Math.max(0.2, c.w[c.g.sash.on] - 0.15))) : 0);

/** Ikuti perubahan titik sudut ruangan (tambah/hapus dots, mirror). null = kacanya ikut hilang. */
export function mapCorners(list: RabRoom['corner_glass'], to: (v: number) => number | null, flip = false): { corner_glass?: RabCornerGlass[] } {
  if (!list) return {};
  const out = list.flatMap((g) => {
    const v = to(g.v);
    return v == null ? [] : [{ ...(flip ? swap(g) : g), v }];
  });
  return { corner_glass: out.length ? out : undefined };
}

// ---------------------------------------------------------------- hitungan

const okSides = (r: RabRoom, g: RabCornerGlass) => {
  const N = r.sides.length;
  return r.sides[g.v] === 'LUAR' && r.sides[(g.v - 1 + N) % N] === 'LUAR';
};
/** Luas bolongan kaca sudut (m²), semua sisi atau satu sisi saja. */
export function cornerGlassArea(r: RabRoom, side?: number): number {
  const N = r.sides.length;
  return (r.corner_glass ?? []).filter((g) => okSides(r, g)).reduce((a, g) => a + (side == null ? g.a + g.b : side === g.v ? g.b : side === (g.v - 1 + N) % N ? g.a : 0) * g.h, 0);
}

export interface CornerRow { code: string; name: string; n: number; alu: number; glass: number; seal: number; white: boolean; parts: string[]; ids: string[] }
const cache = new WeakMap<RabSiteModel, CornerRow[]>();
const f0 = (m: number) => (Math.round(m * 1000) / 10).toLocaleString('id-ID');
/** Satu baris per tipe (ukuran, pertemuan, daun, dan warna sama; cerminannya dianggap sama). */
export function cornerRows(site: RabSiteModel): CornerRow[] {
  const hit = cache.get(site);
  if (hit) return hit;
  const map = new Map<string, CornerRow>();
  for (const c of hasCorner(site) ? cornersOf(site) : []) {
    const [lo, hi] = [Math.min(c.w.A, c.w.B), Math.max(c.w.A, c.w.B)];
    const h = c.z1 - c.z0;
    const sw = sashW(c);
    const key = [lo, hi, h].map(r3).join('|') + `|${c.g.joint ?? ''}|${sw}|${c.g.sash ? r3(c.w[c.g.sash.on]) : ''}|${c.g.white ? 1 : 0}`;
    const row = map.get(key) ?? {
      code: `KS${map.size + 1}`, name: '', n: 0, white: !!c.g.white, parts: [], ids: [],
      // Kusen atas & bawah, 2 tiang ujung, tiang sudut & tiang batas daun bila ada, dan rangka daunnya.
      alu: 2 * (lo + hi) + 2 * h + (c.g.joint ? h : 0) + (sw ? h + 2 * (sw + h) : 0),
      glass: (lo + hi) * h,
      seal: 2 * (2 * (lo + hi) + 2 * h) + (c.g.joint ? 4 * h : 2 * h) + (sw ? 4 * h : 0),
    };
    row.name = `Kusen & kaca sudut tipe ${row.code} (${f0(lo)} + ${f0(hi)} × ${f0(h)} cm)`;
    const n = unitCount(site.unit_types, c.room.unit_type_id);
    row.n += n;
    row.parts.push(`${c.room.name.trim()}${n !== 1 ? ` × ${n} unit` : ''}`);
    row.ids.push(c.id);
    map.set(key, row);
  }
  const out = [...map.values()];
  cache.set(site, out);
  return out;
}
const cornerCodes = (site: RabSiteModel) => new Map(cornerRows(site).flatMap((r) => r.ids.map((i) => [i, r.code] as const)));
export const cornerCode = (site: RabSiteModel, id: string) => cornerCodes(site).get(id) ?? 'KS';
export const ALU_BAR = 6;
/** Panjang garis sealant per tabung 300 ml (nat 5 × 5 mm). */
export const SEAL_PER_TUBE = 12;
/** Bahan untuk n unit tipe ini. */
export function cornerNeeds(r: CornerRow, n = r.n): { name: string; unit: string; qty: number }[] {
  return [
    { name: `Kusen aluminium 4" ${r.white ? 'putih' : 'hitam'} (batang ${ALU_BAR} m)`, unit: 'btg', qty: (r.alu * n) / ALU_BAR },
    { name: 'Kaca bening 8 mm', unit: 'm2', qty: r.glass * n },
    { name: 'Sealant silikon 300 ml', unit: 'bh', qty: (r.seal * n) / SEAL_PER_TUBE },
  ];
}

// ---------------------------------------------------------------- denah

export function cornerPrims(site: RabSiteModel, c: CornerGeom, t2: number): Prim[] {
  const out: Prim[] = [];
  const ln = (a: Pt, b: Pt) => out.push({ k: 'L', layer: 'JENDELA', x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]) });
  const sw = sashW(c);
  for (const on of CORNER_SIDES) {
    const W = c.w[on];
    for (const off of [t2, -t2, 0.012, -0.012]) ln(cornerAt(c, on, W, off), cornerMiter(c, off));
    for (const s of [W, W - KUSEN]) ln(cornerAt(c, on, s, -t2), cornerAt(c, on, s, t2));
    if (c.g.joint) ln(cornerAt(c, on, KUSEN, -t2), cornerAt(c, on, KUSEN, t2));
    if (sw && c.g.sash!.on === on) {
      const s = W - sw;
      ln(cornerAt(c, on, s, -t2), cornerAt(c, on, s, t2));
      // Daun terbuka ke luar, engsel di tepi kaca.
      const H = cornerAt(c, on, W - KUSEN, t2);
      const R = sw - KUSEN;
      const at = (deg: number): Pt => [H[0] - c.d[on][0] * R * Math.cos((deg * Math.PI) / 180) + c.n[on][0] * R * Math.sin((deg * Math.PI) / 180), H[1] - c.d[on][1] * R * Math.cos((deg * Math.PI) / 180) + c.n[on][1] * R * Math.sin((deg * Math.PI) / 180)];
      ln(H, at(80));
      for (let k = 0; k < 8; k++) ln(at(k * 10), at(k * 10 + 10));
    }
  }
  const q = cornerMiter(c, t2 + 0.2);
  out.push({ k: 'T', layer: 'TEKS', x: r3(q[0]), y: r3(q[1]), h: 0.14, text: cornerCode(site, c.id) });
  return out;
}

// ---------------------------------------------------------------- 3D

/** Kusen, kaca, dan daun di satu sisi. Kusen atas/bawah dan kaca dipotong miring di sudut sehingga menerus ke sisi sebelahnya. */
export function cornerSide3(c: CornerGeom, on: CornerSide, base: number, wallT: number): Pick<Item3, 'kind' | 'solid' | 'color' | 'mat' | 'anim' | 'op'>[] {
  const out: Pick<Item3, 'kind' | 'solid' | 'color' | 'mat' | 'anim' | 'op'>[] = [];
  const op = `ks:${c.id}`;
  const color = c.g.white ? ALU_W : ALU_K;
  const [z0, z1] = [base + c.z0, base + c.z1];
  const W = c.w[on];
  const fd = Math.min(wallT, 0.1) / 2;
  const K = KUSEN;
  const put = (kind: 'FRAME' | 'GLASS' | 'LEAF', solid: Solid3, anim?: DoorAnim) => out.push({ kind, op, solid, ...(kind !== 'GLASS' ? { color, mat: 'ALUMINIUM' as const } : {}), ...(anim ? { anim } : {}) });
  /** Batang dari sudut (dipotong miring) sampai s. */
  const miter = (kind: 'FRAME' | 'GLASS', s: number, half: number, za: number, zb: number) => {
    const ring = [cornerMiter(c, half), cornerAt(c, on, s, half), cornerAt(c, on, s, -half), cornerMiter(c, -half)];
    put(kind, { type: 'hexa', bot: ring.map((q) => [...q, za] as [number, number, number]), top: ring.map((q) => [...q, zb] as [number, number, number]) });
  };
  const box = (kind: 'FRAME' | 'GLASS' | 'LEAF', s0: number, s1: number, za: number, zb: number, t: number, off = 0, anim?: DoorAnim) => put(kind, { type: 'box', p0: cornerAt(c, on, s0, off), p1: cornerAt(c, on, s1, off), t, z0: za, z1: zb }, anim);
  miter('FRAME', W - K, fd, z0, z0 + K);
  miter('FRAME', W - K, fd, z1 - K, z1);
  box('FRAME', W - K, W, z0, z1, 2 * fd);
  if (c.g.joint) miter('FRAME', K, fd, z0 + K, z1 - K);
  const sw = c.g.sash?.on === on ? sashW(c) : 0;
  const end = sw ? W - sw : W - K;
  if (c.g.joint) box('GLASS', K, end, z0 + K, z1 - K, 0.008);
  else miter('GLASS', end, 0.004, z0 + K, z1 - K);
  if (sw) {
    box('FRAME', end, end + K, z0 + K, z1 - K, 2 * fd);
    const [s0, s1, za, zb, b] = [end + K, W - K, z0 + K, z1 - K, 0.04];
    const off = fd - b / 2;
    const H = cornerAt(c, on, s1, fd);
    // Engsel di tepi kaca, daun berayun ke luar.
    const v = c.d[on];
    const n = c.n[on];
    const anim: DoorAnim = { mode: 'ROT', px: H[0], py: H[1], ang: (-v[0] * n[1] + v[1] * n[0] >= 0 ? 1 : -1) * ((Math.PI * 80) / 180) };
    box('LEAF', s0, s0 + b, za, zb, b, off, anim);
    box('LEAF', s1 - b, s1, za, zb, b, off, anim);
    box('LEAF', s0 + b, s1 - b, za, za + b, b, off, anim);
    box('LEAF', s0 + b, s1 - b, zb - b, zb, b, off, anim);
    box('GLASS', s0 + b, s1 - b, za + b, zb - b, 0.008, off, anim);
  }
  return out;
}
