/**
 * Batch 20: lembar gambar kerja (PDF A3/A4 berkop & berskala): denah tiap lantai, tampak 4 arah, potongan A–A & B–B,
 * denah listrik, dan detail kusen. Tampak, potongan & detail kusen diambil dari model 3D yang sama dengan Editor 3D,
 * jadi selalu cocok dengan denah.
 */
import { isPanel, panelText } from '@/lib/rab/rabPanel';
import { facadeOf, sideName, trueName } from '@/lib/rab/rabFacing';
import * as THREE from 'three';
import type { DimMode, RabSiteModel, RabWorkSheet } from '@/types/rab';
import { buildModel3, GROUND, type Item3, type Model3 } from '@/lib/rab/rab3d';
import { MEZZ_BRICK, MEZZ_SOIL } from '@/lib/rab/rabMezz';
import { TANK_BRICK, TANK_WATER } from '@/lib/rab/rab3dSan';
import { floorName } from '@/lib/rab/rabFloors';
import { orthoDraw, VIEW_AXES, type OrthoAxes, type OrthoItem, type OrthoResult, type OrthoView, type V3 } from '@/lib/rab/rabOrtho';
import { drawFloor, floorKey, floorsOf, layoutSite, roomPolyOf, type Prim } from '@/lib/rab/rabPlan';
import { pointInPoly, type Pt } from '@/lib/rab/rabGeom';
import { PDF_STROKE, viewPrims } from '@/lib/rab/rabPdf';
import { openingTypes, roomOpenings, unitCount } from '@/lib/rab/rabRooms';
import { buildSheetPdf, textWidth, type Rgb, type SheetOp, type SheetPage } from '@/lib/rab/rabSheetPdf';
import { stairGeometry, stairHit } from '@/lib/rab/rabStairs';
import { cablesOf, nymLabel } from '@/lib/rab/rabCable';
import { allElec, elecSymbol, type PlacedElec } from '@/lib/rab/rabElec';
import { allLamps, LAMP_META, lampSymbol } from '@/lib/rab/rabLamp';
import { calcView } from '@/lib/rab/rabAreaRoom';
import { cornerRows } from '@/lib/rab/rabCornerGlass';
import { cmOf, HAND_NOTE, matLabel, mirrorNote, modelLabel, openingRows, placeSummary, sillSummary, swingSummary } from '@/lib/rab/rabOpeningTable';
import { makeUnionEdges } from './dwg3dEdges';
import { geomOf, meshLines } from './dwg3dGeom';

export type SheetKind = 'DENAH' | 'TAMPAK' | 'POTONGAN' | 'LISTRIK' | 'KUSEN' | 'TABEL';
export const SHEET_LABEL: Record<SheetKind, string> = { DENAH: 'Denah', TAMPAK: 'Tampak', POTONGAN: 'Potongan', LISTRIK: 'Denah listrik', KUSEN: 'Detail kusen', TABEL: 'Tabel pintu & jendela' };
export const SHEET_KINDS = Object.keys(SHEET_LABEL) as SheetKind[];
export const SCALES = [10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500];
/** Tampak Depan = sisi fasad. */
export const orthoLabel = (site: RabSiteModel, v: OrthoView) => `Tampak ${sideName(facadeOf(site), v)} (${trueName(site, v)})`;

export interface WorkDrawingOpts {
  kinds: SheetKind[];
  ws: RabWorkSheet;
  mono?: boolean;
  /** Arsir warna pada tampak & potongan. */
  shade: boolean;
  /** Perabot di denah & potongan. */
  furn: boolean;
}

const INK: Rgb = [15, 23, 42];
const GREY: Rgb = [100, 116, 139];
const BLUE: Rgb = [2, 132, 199];
const hexRgb = (c: string): Rgb => {
  const n = parseInt(c.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lev = (v: number) => (Math.abs(v) < 0.005 ? '±0,00' : `${v > 0 ? '+' : '-'}${f2(Math.abs(v))}`);
const cm = (v: number) => String(Math.round(v * 100));

// ---------------------------------------------------------------- model 3D → benda proyeksi

const KIND_RGB: Partial<Record<Item3['kind'], Rgb>> = {
  WALL: [226, 232, 240], KUDA: [226, 232, 240], COLUMN: [226, 232, 240], BEAM: [226, 232, 240], FLOOR: [226, 232, 240], STAIR: [214, 220, 229], ROOF: [148, 163, 184], RAIL: [100, 116, 139],
  GLASS: [186, 230, 253], FRAME: [148, 163, 184], LEAF: [214, 199, 178], FENCE: [100, 116, 139], TOPIAN: [214, 220, 229], LISP: [214, 220, 229], ROSTER: [241, 240, 236], ARCH: [250, 250, 247], FURN: [231, 229, 228], SAN: [241, 245, 249], FOOT: [203, 213, 225], SLOOF: [226, 232, 240], CEIL: [241, 245, 249], TRUSS: [148, 163, 184],
};
const CONCRETE = new Set<Item3['kind']>(['COLUMN', 'BEAM', 'FLOOR', 'STAIR', 'SLOOF', 'FOOT', 'TOPIAN', 'LISP']);
const OPEN_SOLID = new Set(['face', 'tris', 'line', 'loft']);

/** Segitiga & garis tepi satu benda dalam koordinat denah (z tinggi). `see` = benda di balik kaca ikut terlihat. */
function toOrtho(it: Item3, union: ReturnType<typeof makeUnionEdges> | null, see = false): OrthoItem | null {
  const s = it.solid;
  const rgb = it.sub === 'PARAPET' ? KIND_RGB.WALL! : it.color && it.kind !== 'WALL' ? hexRgb(it.color) : (KIND_RGB[it.kind] ?? [226, 232, 240]);
  if (s.type === 'line') return { tri: [], edges: s.segs as [V3, V3][], rgb, cut: 4, solid: false, thin: true };
  const g0 = geomOf(it);
  const g = g0.index ? g0.toNonIndexed() : g0;
  const pa = g.getAttribute('position');
  const tri = new Float64Array(pa.count * 3);
  for (let i = 0; i < pa.count; i++) {
    tri[i * 3] = pa.getX(i);
    tri[i * 3 + 1] = pa.getZ(i);
    tri[i * 3 + 2] = pa.getY(i);
  }
  const eg = (union && union(it)) || meshLines(it) || new THREE.EdgesGeometry(g, 28);
  const ea = eg.getAttribute('position');
  const edges: [V3, V3][] = [];
  if (ea) for (let i = 0; i + 1 < ea.count; i += 2) edges.push([[ea.getX(i), ea.getZ(i), ea.getY(i)], [ea.getX(i + 1), ea.getZ(i + 1), ea.getY(i + 1)]]);
  g0.dispose();
  eg.dispose();
  return {
    tri,
    edges,
    rgb,
    cut: it.kind === 'LAND' ? (it.tx === 'CONCRETE' ? 1 : it.tx === 'BRICK' || it.tx === 'PLASTER' || it.tx === 'ROCK' ? 2 : 4) : it.mezz && it.color ? (it.color === MEZZ_SOIL ? 4 : it.color === MEZZ_BRICK ? 2 : 1) : it.tank && !it.mat ? (it.color === TANK_WATER ? 4 : it.color === TANK_BRICK ? 2 : 1) : CONCRETE.has(it.kind) || it.sub === 'PARAPET' ? (it.sub === 'PARAPET' ? 2 : 1) : it.kind === 'WALL' || it.kind === 'KUDA' ? 2 : it.kind === 'FRAME' || it.kind === 'LEAF' || it.kind === 'GLASS' ? 3 : 4,
    solid: !OPEN_SOLID.has(s.type) && !(s.type === 'mesh' && s.open) && !(it.kind === 'LAND' && (it.tree || it.tx === 'LEAF' || (it.tx === 'WATER' && s.type === 'cone'))),
    ...(it.kind === 'LAND' ? { eps: 5e-3 } : {}),
    glass: it.kind === 'GLASS' && see,
  };
}

export function sceneOf(m: Model3, furn: boolean, section: boolean): OrthoItem[] {
  const list = m.items.filter((it) => {
    if (it.low || it.ghost || it.kind === 'PIPE' || it.kind === 'CABLE' || it.kind === 'ELEC' || it.kind === 'LAMP' || it.kind === 'ROAD') return false;
    // Rangka atap hanya terlihat di potongan; pondasi & sloof hanya digambar di potongan.
    if (it.kind === 'TRUSS') return section;
    // Ground tank selalu ikut di potongan.
    if (it.tank) return section;
    if (it.kind === 'FURN' || it.kind === 'SAN') return furn && it.floor !== GROUND;
    if (it.kind === 'CEIL') return section;
    if (it.floor === GROUND) return section && (it.kind === 'FOOT' || it.kind === 'SLOOF' || it.kind === 'COLUMN');
    return true;
  });
  const union = makeUnionEdges(list);
  const body = new Set<Item3['kind']>(['WALL', 'COLUMN', 'BEAM', 'KUDA', 'FLOOR']);
  return list.map((it) => toOrtho(it, body.has(it.kind) || it.sub === 'PARAPET' ? union : null, section)).filter((x): x is OrthoItem => !!x);
}

// ---------------------------------------------------------------- satu gambar di lembar

interface Fig {
  title: string;
  /** Ukuran di kertas (mm) tanpa judul. */
  w: number;
  h: number;
  scale: number | null;
  draw: (x: number, y: number) => SheetOp[];
  note?: string;
}

const line = (x1: number, y1: number, x2: number, y2: number, w = 0.13, c: Rgb = INK, dash?: number[]): SheetOp => ({ t: 'line', x1, y1, x2, y2, w, c, dash });
const text = (x: number, y: number, h: number, s: string, o: Partial<Extract<SheetOp, { t: 'text' }>> = {}): SheetOp => ({ t: 'text', x, y, h, s, c: INK, ...o });

/** Garis ukuran mendatar / tegak dengan tanda miring di tiap titik; angka dalam cm. */
function dimChain(pts: number[], at: number, dir: 'H' | 'V', unit: number, from?: number): SheetOp[] {
  const out: SheetOp[] = [];
  const P = [...pts].sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 0.05);
  if (P.length < 2) return out;
  const seg = (a: number, b: number, c: number, d: number, w = 0.1) => out.push(dir === 'H' ? line(a, b, c, d, w, BLUE) : line(b, a, d, c, w, BLUE));
  seg(P[0], at, P[P.length - 1], at);
  P.forEach((p) => {
    seg(p - 0.8, at + 0.8, p + 0.8, at - 0.8, 0.2);
    if (from != null) seg(p, at + (from > at ? 0.8 : -0.8), p, from, 0.06);
  });
  for (let i = 0; i + 1 < P.length; i++) {
    const L = P[i + 1] - P[i];
    const s = cm(L / unit);
    const h = Math.min(1.8, L / (s.length * 0.9));
    if (h < 0.9) continue;
    const m = (P[i] + P[i + 1]) / 2;
    out.push(dir === 'H' ? text(m, at - 0.7, h, s, { align: 'C', c: BLUE }) : text(at - 0.7, m, h, s, { align: 'C', c: BLUE, rot: -90 }));
  }
  return out;
}

/** Tanda elevasi: segitiga + tinggi + keterangan, garis putus-putus ke arah gambar. */
function levelMark(x0: number, x1: number, y: number, v: number, label: string): SheetOp[] {
  return [
    line(x0, y, x1, y, 0.08, GREY, [2, 1]),
    { t: 'poly', pts: [[x1 + 1, y], [x1 + 3, y - 2], [x1 - 1, y - 2]], w: 0.13, c: INK, closed: true },
    text(x1 + 4, y - 0.4, 2, lev(v), { bold: true }),
    text(x1 + 4, y + 2.2, 1.5, label, { c: GREY, max: 21 }),
  ];
}

/** Elevasi sama dengan label EL di denah: ±0,00 = muka tanah. */
export interface Levels {
  ground: number;
  floors: { z: number; name: string }[];
  top: number;
}
export function levelsOf(site: RabSiteModel, m: Model3): Levels {
  const fl = [...m.base].sort((a, b) => a[1] - b[1]);
  const top = Math.max(...m.items.filter((i) => i.kind === 'ROOF' && i.solid.type === 'face').flatMap((i) => (i.solid as { pts: V3[] }).pts.map((p) => p[2])), 0);
  return { ground: 0, floors: fl.map(([f, z]) => ({ z, name: floorName(site, f) })), top };
}

const LEFT = 16;
const RIGHT = 27;
/** Tampak / potongan menjadi gambar berukuran kertas. */
function orthoFig(title: string, r: OrthoResult, scale: number, lv: Levels, o: { shade: boolean; section: boolean; grids?: number[]; rooms?: { h: number; z: number; name: string }[] }): Fig {
  const k = 1000 / scale;
  const zb = Math.min(r.z0, lv.ground);
  const zt = r.z1;
  const W = (r.h1 - r.h0) * k;
  const H = (zt - zb) * k;
  return {
    title,
    scale,
    w: LEFT + W + RIGHT,
    h: H + 12,
    draw: (x, y) => {
      const X = (h: number) => x + LEFT + (h - r.h0) * k;
      const Y = (z: number) => y + (zt - z) * k;
      const ops: SheetOp[] = [];
      if (o.shade) ops.push({ t: 'img', x: X(r.h0), y: Y(r.z0 + r.img.h * 0.01), w: r.img.w * 0.01 * k, h: r.img.h * 0.01 * k, pw: r.img.w, ph: r.img.h, data: r.img.data });
      for (const fl of r.fills) {
        const loops = fl.loops.map((l) => l.map((p): [number, number] => [X(p[0]), Y(p[1])]));
        if (fl.cut === 1) ops.push({ t: 'hatch', loops, fill: [71, 85, 105], gap: 0, c: INK, w: 0 });
        else if (fl.cut === 2) ops.push({ t: 'hatch', loops, fill: [255, 255, 255], gap: 0.9, c: [71, 85, 105], w: 0.09 });
        else ops.push({ t: 'hatch', loops, fill: fl.cut === 3 ? [203, 213, 225] : [241, 245, 249], gap: 0, c: INK, w: 0 });
      }
      for (const l of r.lines) ops.push(line(X(l.a[0]), Y(l.a[1]), X(l.b[0]), Y(l.b[1]), l.k === 'CUT' ? 0.35 : l.k === 'THIN' ? 0.05 : 0.13, l.k === 'THIN' ? GREY : INK));
      // Muka tanah.
      const [ga, gb] = [X(r.h0) - 6, X(r.h1) + 6];
      ops.push(line(ga, Y(lv.ground), gb, Y(lv.ground), 0.5));
      if (o.section) for (let h = ga; h < gb - 1; h += 3) ops.push(line(h + 1.5, Y(lv.ground), h, Y(lv.ground) + 1.5, 0.09, GREY));
      // Elevasi (kanan) & rantai tinggi (kiri).
      const marks = [{ z: lv.ground, name: 'Muka tanah' }, ...lv.floors, ...(lv.top > 0 ? [{ z: lv.top, name: 'Puncak atap' }] : [])].filter((q) => q.z < zt + 0.15).filter((q, i, a) => a.findIndex((s) => Math.abs(s.z - q.z) < 0.02) === i);
      for (const q of marks) ops.push(...levelMark(X(r.h1), X(r.h1) + 1.5, Y(q.z), q.z, q.name));
      ops.push(...dimChain(marks.map((q) => Y(q.z)), x + LEFT - 6, 'V', k, X(r.h0)));
      const g = o.grids && o.grids.length > 1 ? o.grids : [r.h0 + 0.05, r.h1 - 0.05];
      ops.push(...dimChain(g.map(X), y + H + 6, 'H', k));
      if (g.length > 2) ops.push(...dimChain([X(g[0]), X(g[g.length - 1])], y + H + 10.5, 'H', k));
      for (const q of o.rooms || []) {
        const s = q.name;
        const w = textWidth(s, 1.8) + 2;
        ops.push({ t: 'poly', pts: [[X(q.h) - w / 2, Y(q.z) - 2.6], [X(q.h) + w / 2, Y(q.z) - 2.6], [X(q.h) + w / 2, Y(q.z) + 0.8], [X(q.h) - w / 2, Y(q.z) + 0.8]], w: 0.09, c: GREY, closed: true, fill: [255, 255, 255] });
        ops.push(text(X(q.h), Y(q.z), 1.8, s, { align: 'C' }));
      }
      return ops;
    },
  };
}

// ---------------------------------------------------------------- denah

const PLAN_W: Partial<Record<Prim['layer'], number>> = { DINDING: 0.3, PINTU: 0.18, JENDELA: 0.18, DIMENSI: 0.09, AS: 0.09, FURNITUR: 0.09, KABEL: 0.13, LISTRIK: 0.18 };
const ELEC_ONLY = new Set<Prim['layer']>(['LISTRIK', 'KABEL']);
/** Lapisan yang bukan bagian denah arsitektur. */
const PLAN_OFF = new Set<Prim['layer']>(['LISTRIK', 'KABEL', 'PIPA', 'SANITASI', 'PLINT', 'PLAFON', 'AS', 'KOLOM', 'PONDASI', 'SLOOF', 'BALOK', 'RING', 'GANTUNG', 'VEGETASI', 'KENDARAAN', 'JALAN', 'CATATAN']);
const ELEC_BASE = new Set<Prim['layer']>(['DINDING', 'PINTU', 'JENDELA', 'TEKS', 'TANGGA']);

function primOps(prims: Prim[], X: (x: number) => number, Y: (y: number) => number, k: number, color: (p: Prim) => Rgb): SheetOp[] {
  const out: SheetOp[] = [];
  for (const p of prims) {
    const c = color(p);
    const w = (PLAN_W[p.layer] ?? 0.13) * (p.k === 'L' && p.w ? Math.max(0.6, p.w) : 1);
    if (p.k === 'L') out.push(line(X(p.x1), Y(p.y1), X(p.x2), Y(p.y2), w, c));
    else if (p.k === 'A') {
      const n = Math.max(8, Math.ceil(Math.abs(p.a1 - p.a0) / 10));
      out.push({ t: 'poly', pts: Array.from({ length: n + 1 }, (_, i): [number, number] => { const a = ((p.a0 + ((p.a1 - p.a0) * i) / n) * Math.PI) / 180; return [X(p.cx + p.r * Math.cos(a)), Y(p.cy + p.r * Math.sin(a))]; }), w, c });
    } else {
      const h = Math.max(1.1, Math.min(3, p.h * k * 0.72));
      const a = ((p.rot || 0) * Math.PI) / 180;
      out.push(text(X(p.x) - Math.sin(a) * h * 0.45, Y(p.y) + Math.cos(a) * h * 0.45, h, p.text, { align: 'C', rot: p.rot, c }));
    }
  }
  return out;
}

/** Rantai ukuran di luar bangunan saja, supaya isi ruangan tetap terbaca. */
const PLAN_DIMS: DimMode[] = ['INTERSECTION', 'BUILDING'];
const PLAN_PAD = 0.9;
function planFig(site: RabSiteModel, floor: number, scale: number, o: WorkDrawingOpts, elec: boolean, cuts: Cuts | null): Fig {
  const v = viewPrims(site, floor, { showStruct: false, beam: [], extra: elec ? ['LISTRIK', 'NO_PEIL', 'NO_STAIR_IND'] : [], viewStair: false, viewRoom: false, dims: !elec, dimModes: PLAN_DIMS });
  const prims = v.prims
    // Ukuran di semua lembar ditulis dalam cm.
    .map((p) => (p.k === 'T' && p.layer === 'DIMENSI' && /^[\d.,]+ m$/.test(p.text) ? { ...p, text: cm(Number(p.text.slice(0, -2).replace(/\./g, '').replace(',', '.'))) } : p))
    .filter((p) => (elec ? (ELEC_BASE.has(p.layer) && !(p.k === 'T' && /NAIK$|optrede/.test(p.text))) || ELEC_ONLY.has(p.layer) : !PLAN_OFF.has(p.layer) && (o.furn || p.layer !== 'FURNITUR')));
  const pad = elec ? 0.2 : cuts ? PLAN_PAD : 0.3;
  const k = 1000 / scale;
  // Batas gambar = yang benar-benar tergambar (jalan, taman, dll. yang tidak dicetak tidak ikut).
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const grow = (x: number, y: number) => { b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y); };
  for (const p of prims) {
    if (p.k === 'L') { grow(p.x1, p.y1); grow(p.x2, p.y2); } else if (p.k === 'A') { grow(p.cx - p.r, p.cy - p.r); grow(p.cx + p.r, p.cy + p.r); } else grow(p.x, p.y);
  }
  if (!Number.isFinite(b.x0)) Object.assign(b, v.bounds);
  b.x0 -= pad; b.y0 -= pad; b.x1 += pad; b.y1 += pad;
  const name = floorName(site, floor);
  return {
    title: `${elec ? 'Denah Listrik' : 'Denah'} ${name}`,
    scale,
    w: (b.x1 - b.x0) * k,
    h: (b.y1 - b.y0) * k,
    draw: (x, y) => {
      const X = (q: number) => x + (q - b.x0) * k;
      const Y = (q: number) => y + (q - b.y0) * k;
      // Denah listrik: bangunan abu-abu supaya titik & jalur kabelnya menonjol.
      const ops = primOps(prims, X, Y, k, (p) => (p.k === 'L' && p.c ? hexRgb(p.c) : elec && !ELEC_ONLY.has(p.layer) ? [148, 163, 184] : p.layer === 'LISTRIK' ? [180, 83, 9] : hexRgb(PDF_STROKE[p.layer])));
      if (cuts) {
        const mark = (cx: number, cy: number, dx: number, dy: number, s: string) => {
          // Panah = arah pandang potongan.
          ops.push({ t: 'poly', pts: [[cx + dx * 4, cy + dy * 4], [cx + dy * 2.2, cy + dx * 2.2], [cx - dy * 2.2, cy - dx * 2.2]], w: 0.1, c: INK, closed: true, fill: INK });
          ops.push(text(cx - dx * 2.8, cy - dy * 2.8 + 1.1, 2.4, s, { bold: true, align: 'C' }));
        };
        const cx = X(cuts.x);
        const cy = Y(cuts.y);
        const [t0, t1, l0, l1] = [y + 5, y + (b.y1 - b.y0) * k - 5, x + 5, x + (b.x1 - b.x0) * k - 5];
        for (const [a, c] of [[t0, t0 + 6], [t1 - 6, t1]]) ops.push(line(cx, a, cx, c, 0.45));
        ops.push(line(cx, t0 + 6, cx, t1 - 6, 0.09, INK, [5, 1.2, 0.8, 1.2]));
        mark(cx, t0, -1, 0, 'A');
        mark(cx, t1, -1, 0, 'A');
        for (const [a, c] of [[l0, l0 + 6], [l1 - 6, l1]]) ops.push(line(a, cy, c, cy, 0.45));
        ops.push(line(l0 + 6, cy, l1 - 6, cy, 0.09, INK, [5, 1.2, 0.8, 1.2]));
        mark(l0, cy, 0, -1, 'B');
        mark(l1, cy, 0, -1, 'B');
      }
      return ops;
    },
  };
}

// ---------------------------------------------------------------- letak potongan otomatis

export interface Cuts {
  x: number;
  y: number;
}
/** Garis potong otomatis: melewati tangga & sebanyak mungkin ruangan, tidak berimpit dengan dinding sejajar. */
export function autoCuts(site: RabSiteModel): Cuts {
  const pos = layoutSite(site);
  const rooms = site.rooms.filter((r) => !r.area && pos.get(r.id)).map((r) => ({ r, poly: roomPolyOf(r, pos.get(r.id)!) }));
  if (!rooms.length) return { x: 0, y: 0 };
  const stairs = (site.stairs || []).map((s) => stairGeometry(s));
  const best = (ax: 0 | 1) => {
    const all = rooms.flatMap((q) => q.poly);
    const [lo, hi] = [Math.min(...all.map((p) => p[ax])), Math.max(...all.map((p) => p[ax]))];
    const [mo, mi] = [Math.min(...all.map((p) => p[1 - ax])), Math.max(...all.map((p) => p[1 - ax]))];
    let top = { s: -1e9, v: (lo + hi) / 2 };
    for (let v = lo + 0.3; v <= hi - 0.29; v += 0.1) {
      let s = -Math.abs(v - (lo + hi) / 2) / (hi - lo);
      const at = (m: number): Pt => (ax === 0 ? [v, m] : [m, v]);
      const hit = new Set<string>();
      let st = 0;
      for (let m = mo; m <= mi; m += 0.15) {
        const p = at(m);
        for (const q of rooms) if (pointInPoly(q.poly, p[0], p[1])) hit.add(q.r.id);
        if (stairs.some((g) => stairHit(g, p[0], p[1]))) st++;
      }
      s += hit.size + Math.min(3, st * 0.35);
      // Puncak atap ikut terpotong.
      for (const q of site.rooms) for (const w of q.voids || []) if (w.kind === 'KUDA') {
        const o0 = pos.get(q.id);
        const c = w.pts.map((p) => (ax === 0 ? p.x + (o0?.x ?? 0) : p.y + (o0?.y ?? 0)));
        const mid = (Math.min(...c) + Math.max(...c)) / 2;
        s += Math.max(0, 1 - Math.abs(v - mid) / ((Math.max(...c) - Math.min(...c)) / 2 || 1));
      }
      for (const q of rooms) for (let i = 0; i < q.poly.length; i++) {
        const [A, B] = [q.poly[i], q.poly[(i + 1) % q.poly.length]];
        if (Math.abs(A[ax] - B[ax]) < 0.02 && Math.abs(A[ax] - v) < 0.2) s -= 1.5;
      }
      if (s > top.s + 1e-6) top = { s, v };
    }
    return Math.round(top.v * 100) / 100;
  };
  return { x: best(0), y: best(1) };
}
export const cutsOf = (site: RabSiteModel, ws: RabWorkSheet = site.work_sheet || {}): Cuts => {
  const a = ws.cut_x != null && ws.cut_y != null ? { x: 0, y: 0 } : autoCuts(site);
  return { x: ws.cut_x ?? a.x, y: ws.cut_y ?? a.y };
};

/** Batas ruangan & namanya di sepanjang garis potong. */
function alongCut(site: RabSiteModel, m: Model3, view: 'T' | 'S', at: number): { grids: number[]; rooms: { h: number; z: number; name: string }[] } {
  const pos = layoutSite(site);
  const ax = view === 'T' ? 0 : 1;
  const H = (q: number) => (view === 'T' ? -q : q);
  const rooms: { h: number; z: number; name: string }[] = [];
  const grids: number[] = [];
  const fl = floorsOf(site);
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    const xs: number[] = [];
    poly.forEach((A, i) => {
      const B = poly[(i + 1) % poly.length];
      if (A[ax] <= at !== B[ax] <= at) xs.push(A[1 - ax] + ((at - A[ax]) / (B[ax] - A[ax])) * (B[1 - ax] - A[1 - ax]));
    });
    xs.sort((a, b) => a - b);
    const f = floorKey(r);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      if (f === fl[0]) grids.push(H(xs[i]), H(xs[i + 1]));
      if (xs[i + 1] - xs[i] > 0.7) rooms.push({ h: H((xs[i] + xs[i + 1]) / 2), z: (m.base.get(f) ?? 0) + Math.min(1.9, (m.height.get(f) ?? 3) * 0.62), name: r.name });
    }
  }
  return { grids: [...new Set(grids.map((g) => Math.round(g * 100) / 100))].sort((a, b) => a - b), rooms };
}

// ---------------------------------------------------------------- detail kusen

const MAT_LABEL = { KAYU: 'Kayu', ALUMINIUM: 'Aluminium', BESI: 'Besi' } as const;
function kusenFigs(site: RabSiteModel, m: Model3, scale: number, o: WorkDrawingOpts): Fig[] {
  const pos = layoutSite(site);
  const ops = floorsOf(site).flatMap((f) => drawFloor(site, f).openings.map((q) => ({ q, f })));
  const cs = calcView(site);
  const use = new Map<string, { n: number; rooms: Map<string, number> }>();
  for (const r of [...cs.rooms, ...(cs.calc_area_rooms || [])])
    for (const { type, count } of roomOpenings(r, site)) {
      const e = use.get(type.id) || { n: 0, rooms: new Map<string, number>() };
      const n = count * (unitCount(site.unit_types, r.unit_type_id) || 1);
      e.n += n;
      e.rooms.set(r.name.trim(), (e.rooms.get(r.name.trim()) || 0) + n);
      use.set(type.id, e);
    }
  const k = 1000 / scale;
  const out: Fig[] = [];
  for (const t of openingTypes(site)) {
    const u = use.get(t.id);
    const at = ops.find((q) => q.q.type.id === t.id);
    if (!u || !at) continue;
    const key = `${at.q.room_id}:${at.q.opening_idx}:${at.q.unit_idx}`;
    const items = m.items.filter((it) => !it.low && (it.op === key || it.op === key.replace(/:/g, '|')));
    if (!items.length) continue;
    const ang = ((at.q.ang ?? (at.q.o === 'V' ? 90 : 0)) * Math.PI) / 180;
    const uu: [number, number] = [Math.cos(ang), Math.sin(ang)];
    // Dilihat dari luar ruangannya.
    const room = site.rooms.find((r) => r.id === at.q.room_id)!;
    const poly = roomPolyOf(room, pos.get(room.id)!);
    const box = items.flatMap((it) => (it.solid.type === 'box' ? [it.solid.p0, it.solid.p1] : it.solid.type === 'obox' ? [[it.solid.x, it.solid.y] as Pt] : []));
    const c: Pt = [box.reduce((a, p) => a + p[0], 0) / (box.length || 1), box.reduce((a, p) => a + p[1], 0) / (box.length || 1)];
    let d: [number, number] = [-uu[1], uu[0]];
    if (pointInPoly(poly, c[0] + d[0] * 0.2, c[1] + d[1] * 0.2)) d = [-d[0], -d[1]];
    // Mendatar gambar = kanan penonton: u × d harus searah tampak lain (S: u = +x, d = +y).
    const ax: OrthoAxes = { u: uu[0] * d[1] - uu[1] * d[0] > 0 ? uu : [-uu[0], -uu[1]], d };
    const its = items.map((it) => toOrtho(it, null)).filter((x): x is OrthoItem => !!x);
    const front = orthoDraw(its, ax, { pad: 0.02 });
    const mid = (front.h0 + front.h1) / 2;
    // Potongan tegak: dipotong di seperempat lebar supaya kena daun, bukan pertemuan dua daun.
    const side = orthoDraw(its, { u: d, d: ax.u }, { pad: 0.02, cut: mid + (front.h1 - front.h0) * 0.2 });
    const zf = m.base.get(at.f) ?? 0;
    const sill = front.z0 + 0.02 - zf;
    const [W, H, S] = [(front.h1 - front.h0) * k, (front.z1 - front.z0) * k, (side.h1 - side.h0) * k];
    const info = [
      isPanel(t) ? `${t.name} · ${panelText(t.panel)}${t.kind === 'PINTU' ? ` · kusen ${t.mat ? MAT_LABEL[t.mat].toLowerCase() : 'kayu'}` : ''}` : `${t.name}${t.mat ? ` · ${MAT_LABEL[t.mat]}` : t.kind === 'PAGAR' ? ' · Besi' : ' · Kayu'}`,
      `Ukuran ${cm(t.width)} × ${cm(t.height)} cm${t.kind === 'JENDELA' ? `, ambang bawah +${cm(Math.max(0, sill))} cm` : ''}`,
      `Jumlah ${u.n.toLocaleString('id-ID')} unit`,
      ...wrap([...u.rooms].map(([n, q]) => (q > 1 ? `${n} (${q})` : n)).join(', '), 62, 1.6).slice(0, 3),
    ];
    const w = Math.max(66, 12 + W + 14 + S + 6);
    out.push({
      title: `${t.code}`,
      scale,
      w,
      h: H + 12 + info.length * 3.2 + 2,
      draw: (x, y) => {
        const ops: SheetOp[] = [];
        const paint = (r: OrthoResult, x0: number) => {
          const X = (h: number) => x0 + (h - r.h0) * k;
          const Y = (z: number) => y + (front.z1 - z) * k;
          if (o.shade) ops.push({ t: 'img', x: X(r.h0), y: Y(r.z0 + r.img.h * 0.01), w: r.img.w * 0.01 * k, h: r.img.h * 0.01 * k, pw: r.img.w, ph: r.img.h, data: r.img.data });
          for (const fl of r.fills) ops.push({ t: 'hatch', loops: fl.loops.map((l) => l.map((p): [number, number] => [X(p[0]), Y(p[1])])), fill: [148, 163, 184], gap: 0, c: INK, w: 0 });
          for (const l of r.lines) ops.push(line(X(l.a[0]), Y(l.a[1]), X(l.b[0]), Y(l.b[1]), l.k === 'CUT' ? 0.3 : 0.15));
          return { X, Y };
        };
        const A = paint(front, x + 12);
        const [l, r, b, tp] = [A.X(front.h0 + 0.02), A.X(front.h1 - 0.02), A.Y(front.z0 + 0.02), A.Y(front.z1 - 0.02)];
        ops.push(...dimChain([l, r], y + H + 6, 'H', k, b), ...dimChain([tp, b], x + 6, 'V', k, l));
        paint(side, x + 12 + W + 14);
        ops.push(text(x + 12 + W / 2, y + H + 10.5, 1.5, 'Tampak luar', { align: 'C', c: GREY }), text(x + 12 + W + 14 + S / 2, y + H + 10.5, 1.5, 'Potongan', { align: 'C', c: GREY }));
        info.forEach((s, i) => ops.push(text(x, y + H + 15.5 + i * 3.2, i ? 1.6 : 1.9, s, { bold: !i, c: i > 2 ? GREY : INK })));
        return ops;
      },
    });
  }
  return out;
}

/** Tabel Pintu & Jendela selebar lembar; bersambung ke lembar berikutnya bila barisnya banyak. */
function openingTableFigs(site: RabSiteModel, paper: keyof typeof PAPER): Fig[] {
  const U = usable(paper);
  const rows = openingRows(site).filter((q) => q.n > 0);
  const corner = cornerRows(site);
  if (!rows.length && !corner.length) return [];
  const th = paper === 'A4' ? 1.75 : 2.1;
  const COLS: [string, number, 'L' | 'C'][] = [['KODE', 6, 'C'], ['NAMA & MODEL', 17, 'L'], ['JML', 5, 'C'], ['DAUN (cm)', 10, 'C'], ['KUSEN LUAR (cm)', 11, 'C'], ['AMBANG BAWAH', 8, 'C'], ['BAHAN', 11, 'L'], ['ARAH BUKAAN', 14, 'L'], ['LETAK', 18, 'L']];
  const W = COLS.map((c) => (c[1] / 100) * U.w);
  const X = W.map((_, i) => W.slice(0, i).reduce((a, b) => a + b, 0));
  const lh = th * 1.7;
  const body: string[][][] = [
    ...rows.map((q) => [[q.type.code], [q.type.name, modelLabel(q.type)], [q.n.toLocaleString('id-ID')], [`${cmOf(q.type.width)} x ${cmOf(q.type.height)}`], [`${cmOf(q.fw)} x ${cmOf(q.fh)}`], [q.sill == null ? '-' : `+${sillSummary(q)}`], [matLabel(q.type)], [swingSummary(q)], [placeSummary(site, q)]]),
    ...corner.map((c) => [[c.code], ['Kaca sudut'], [c.n.toLocaleString('id-ID')], ['-'], [c.name.match(/\((.*?) cm\)/)?.[1].replace(/×/g, 'x') ?? '-'], ['-'], [`Aluminium ${c.white ? 'putih' : 'hitam'}`], ['-'], [c.parts.join('; ')]]),
  ].map((r) => r.map((c, i) => c.flatMap((s) => wrap(s, W[i] - 3, th))));
  const hOf = (r: string[][]) => Math.max(...r.map((c) => c.length)) * lh + th * 1.3;
  const headH = 2 * lh + th;
  const out: Fig[] = [];
  let part: string[][][] = [];
  const flush = (last: boolean) => {
    const rs = part;
    part = [];
    const foot = last ? lh * 2 : 0;
    out.push({
      title: '',
      scale: null,
      w: U.w,
      // Setinggi lembar, supaya tabelnya mulai dari atas.
      h: Math.max(U.h, headH + rs.reduce((a, r) => a + hOf(r), 0) + foot),
      draw: (x, y) => {
        const ops: SheetOp[] = [{ t: 'poly', pts: [[x, y], [x + U.w, y], [x + U.w, y + headH], [x, y + headH]], w: 0.3, c: INK, closed: true, fill: [241, 245, 249] }];
        COLS.forEach(([s], i) => {
          const l = wrap(s, W[i] - 3, th * 0.9);
          l.forEach((v, j) => ops.push(text(x + X[i] + W[i] / 2, y + headH / 2 + (j - (l.length - 1) / 2) * lh + th * 0.45, th * 0.9, v, { bold: true, align: 'C' })));
        });
        let cy = y + headH;
        rs.forEach((r) => {
          const h = hOf(r);
          r.forEach((c, i) => c.forEach((s, j) => {
            const ty = cy + h / 2 + (j - (c.length - 1) / 2) * lh + th * 0.5;
            const center = COLS[i][2] === 'C';
            ops.push(text(x + X[i] + (center ? W[i] / 2 : 1.5), ty, th, s, { bold: i === 0 || i === 2, align: center ? 'C' : 'L', c: i === 1 && j === c.length - 1 && c.length > 1 ? GREY : INK }));
          }));
          cy += h;
          ops.push(line(x, cy, x + U.w, cy, 0.13));
        });
        for (const v of [...X, U.w]) ops.push(line(x + v, y, x + v, cy, v === 0 || v === U.w ? 0.3 : 0.13));
        ops.push(line(x, cy, x + U.w, cy, 0.3));
        if (last) ops.push(text(x, cy + lh * 1.4, th * 0.9, `Kusen luar = bolongan dinding (daun + kusen 5 cm). ${HAND_NOTE} ${mirrorNote(site)} Periksa ulang bolongan di lapangan sebelum memotong.`.replace('  ', ' '), { c: GREY }));
        return ops;
      },
    });
  };
  let h = headH;
  body.forEach((r) => {
    if (part.length && h + hOf(r) + lh * 2 > U.h) {
      flush(false);
      h = headH;
    }
    part.push(r);
    h += hOf(r);
  });
  flush(true);
  return out;
}

function wrap(s: string, w: number, h: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const p of s.split(' ')) {
    const n = cur ? `${cur} ${p}` : p;
    if (cur && textWidth(n, h) > w) {
      out.push(cur);
      cur = p;
    } else cur = n;
  }
  if (cur) out.push(cur);
  return out;
}

// ---------------------------------------------------------------- legenda listrik

function elecLegend(site: RabSiteModel, floor: number): Fig | null {
  const rows: { sym: Prim[]; cable?: string[]; s: string }[] = [];
  const lamps = allLamps(site, floor);
  const seen = new Map<string, { l: (typeof lamps)[number]; n: number; w: Set<number> }>();
  for (const l of lamps) {
    const e = seen.get(l.type) || { l, n: 0, w: new Set<number>() };
    e.n++;
    e.w.add(l.watt);
    seen.set(l.type, e);
  }
  for (const [t, e] of seen) rows.push({ sym: lampSymbol({ type: e.l.type, x: 0, y: 0, d: Math.min(0.36, e.l.d), ang: 0 }), s: `${LAMP_META[t as keyof typeof LAMP_META].label}: ${e.n} bh${e.w.size ? ` (${[...e.w].sort((a, b) => a - b).join(' / ')} W)` : ''}` });
  const dev = allElec(site, floor);
  const at = (p: PlacedElec): PlacedElec => ({ ...p, x: 0, y: 0.08, u: [1, 0], n: [0, -1] });
  const group = (f: (p: PlacedElec) => boolean, s: string) => {
    const l = dev.filter(f);
    if (l.length) rows.push({ sym: elecSymbol(at(l[0])).filter((q) => q.k !== 'T'), s: `${s}: ${l.length} bh` });
  };
  group((p) => p.d.kind === 'SAKLAR', 'Saklar');
  group((p) => p.d.kind === 'STOPKONTAK' && p.d.use !== 'AC', 'Stopkontak');
  group((p) => p.d.kind === 'STOPKONTAK' && p.d.use === 'AC', 'Stopkontak AC');
  group((p) => p.d.kind === 'PANEL', 'Rumah MCB');
  group((p) => p.d.kind === 'METER', 'Meteran listrik');
  // Satu baris per ukuran kabel; warnanya mengikuti MCB masing-masing.
  const cables = new Map<string, Set<string>>();
  for (const c of cablesOf(site)) if (c.segs.some((q) => q.floor === floor)) cables.set(nymLabel(c.kind), (cables.get(nymLabel(c.kind)) || new Set()).add(c.color));
  for (const [s, c] of cables) rows.push({ sym: [], cable: [...c], s: `Kabel ${s}` });
  if (!rows.length) return null;
  const K = 20; // simbol 1:50
  return {
    title: '',
    scale: null,
    w: 70,
    h: 8 + rows.length * 8,
    draw: (x, y) => {
      const ops: SheetOp[] = [text(x, y + 4, 2.4, 'Keterangan', { bold: true })];
      rows.forEach((r, i) => {
        const cy = y + 11 + i * 8;
        if (r.cable) r.cable.forEach((c, j, a) => { const q = cy + (j - (a.length - 1) / 2) * 1.5; ops.push(line(x + 1, q, x + 11, q, 0.7, [51, 65, 85]), line(x + 1, q, x + 11, q, 0.45, hexRgb(c))); });
        else ops.push(...primOps(r.sym, (q) => x + 6 + q * K, (q) => cy + q * K, K, () => [180, 83, 9]));
        ops.push(text(x + 15, cy + 0.8, 1.9, r.s, { max: 54 }));
      });
      return ops;
    },
  };
}

// ---------------------------------------------------------------- susunan lembar

const PAPER = { A3: { w: 420, h: 297, kop: 62 }, A4: { w: 297, h: 210, kop: 50 } } as const;
const EDGE = 8;
const GAP = 10;
const TITLE_H = 11;

const usable = (p: keyof typeof PAPER) => ({ w: PAPER[p].w - EDGE * 2 - PAPER[p].kop - 8, h: PAPER[p].h - EDGE * 2 - 8 });

/** Skala terbesar (gambar paling besar) yang tiap gambarnya masih muat di satu lembar. */
function fitScale(make: (s: number) => Fig[], paper: keyof typeof PAPER, from: number, fixed?: number): { figs: Fig[]; scale: number } {
  const U = usable(paper);
  let last: { figs: Fig[]; scale: number } | null = null;
  for (const s of SCALES.filter((v) => v >= (fixed ?? from))) {
    const figs = make(s);
    last = { figs, scale: s };
    if (figs.every((g) => g.w <= U.w && g.h + (g.title ? TITLE_H : 0) <= U.h)) return last;
  }
  return last ?? { figs: [], scale: from };
}

interface Sheet {
  title: string;
  scales: number[];
  ops: SheetOp[];
}
/** Susun gambar dari kiri ke kanan, lalu baris berikutnya, lalu lembar berikutnya. */
function pack(title: string, figs: Fig[], paper: keyof typeof PAPER): Sheet[] {
  const U = usable(paper);
  const pages: { f: Fig; x: number; y: number }[][] = [];
  let cur: { f: Fig; x: number; y: number }[] = [];
  let [x, y, row] = [0, 0, 0];
  const H = (g: Fig) => g.h + (g.title ? TITLE_H : 0);
  for (const g of figs) {
    if (x > 0 && x + g.w > U.w + 0.01) [x, y, row] = [0, y + row + GAP * 0.6, 0];
    if (cur.length && y + H(g) > U.h + 0.01) {
      pages.push(cur);
      cur = [];
      [x, y, row] = [0, 0, 0];
    }
    cur.push({ f: g, x, y });
    x += g.w + GAP;
    row = Math.max(row, H(g));
  }
  if (cur.length) pages.push(cur);
  return pages.map((p, i) => {
    const [w, h] = [Math.max(...p.map((q) => q.x + q.f.w)), Math.max(...p.map((q) => q.y + H(q.f)))];
    const [ox, oy] = [EDGE + 4 + Math.max(0, (U.w - w) / 2), EDGE + 4 + Math.max(0, (U.h - h) / 2)];
    const ops: SheetOp[] = [];
    for (const q of p) {
      ops.push(...q.f.draw(ox + q.x, oy + q.y));
      if (!q.f.title) continue;
      const [cx, ty] = [ox + q.x + q.f.w / 2, oy + q.y + q.f.h + 5];
      const tw = Math.max(textWidth(q.f.title, 3, true), 26);
      ops.push(text(cx, ty, 3, q.f.title, { bold: true, align: 'C' }), line(cx - tw / 2 - 2, ty + 1.4, cx + tw / 2 + 2, ty + 1.4, 0.35));
      if (q.f.scale) ops.push(text(cx, ty + 4.6, 1.9, `Skala 1 : ${q.f.scale}`, { align: 'C' }));
    }
    return { title: pages.length > 1 ? `${title} (${i + 1}/${pages.length})` : title, scales: [...new Set(p.map((q) => q.f.scale).filter((s): s is number => !!s))], ops };
  });
}

/** Bingkai & kop di sisi kanan lembar. */
function kop(paper: keyof typeof PAPER, s: Sheet, no: number, total: number, name: string, ws: RabWorkSheet, date: string): SheetOp[] {
  const P = PAPER[paper];
  const [x0, y0, x1, y1] = [EDGE, EDGE, P.w - EDGE, P.h - EDGE];
  const kx = x1 - P.kop;
  const ops: SheetOp[] = [
    { t: 'poly', pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], w: 0.6, c: INK, closed: true },
    line(kx, y0, kx, y1, 0.6),
  ];
  const W = P.kop - 6;
  let y = y0;
  const cell = (label: string, val: string, h: number, big = 2.4, bold = true, lines = 2) => {
    ops.push(text(kx + 3, y + 4, 1.5, label, { c: GREY }));
    wrap(val || '-', W, big).slice(0, lines).forEach((t, i) => ops.push(text(kx + 3, y + 6.4 + big + i * big * 1.55, big, t, { bold, max: W })));
    y += h;
    ops.push(line(kx, y, x1, y, 0.25));
  };
  ops.push(text(kx + P.kop / 2, y + 9, 3.6, ws.company || 'GAMBAR KERJA', { bold: true, align: 'C', max: W }));
  if (ws.company) ops.push(text(kx + P.kop / 2, y + 14, 1.8, 'GAMBAR KERJA', { align: 'C', c: GREY }));
  y += 18;
  ops.push(line(kx, y, x1, y, 0.25));
  const small = paper === 'A4';
  cell('NAMA PROYEK', name, small ? 20 : 24, small ? 2.4 : 3, true, 3);
  cell('PEMILIK', ws.owner || '', small ? 13 : 16);
  cell('LOKASI', ws.location || '', small ? 16 : 20, 2, false, 3);
  // Ruang kosong untuk catatan / revisi.
  const foot = small ? 92 : 112;
  ops.push(text(kx + 3, y + 4, 1.5, 'CATATAN', { c: GREY }));
  ['Semua ukuran dalam cm, elevasi dalam m.', 'Ukuran di lapangan diperiksa ulang', 'sebelum pekerjaan dimulai.'].forEach((t, i) => ops.push(text(kx + 3, y + 8.4 + i * 3, 1.6, t, { max: W })));
  y = y1 - foot;
  ops.push(line(kx, y, x1, y, 0.25));
  cell('JUDUL GAMBAR', s.title, small ? 20 : 24, small ? 2.6 : 3.2, true, 3);
  cell('SKALA', s.scales.length ? s.scales.map((v) => `1 : ${v}`).join(', ') : '-', small ? 13 : 15);
  cell('TANGGAL', date, small ? 13 : 15, 2.2, false);
  const half = P.kop / 2;
  const h2 = small ? 22 : 28;
  ops.push(text(kx + 3, y + 4, 1.5, 'DIGAMBAR', { c: GREY }), text(kx + half + 3, y + 4, 1.5, 'DIPERIKSA', { c: GREY }));
  ops.push(text(kx + 3, y + h2 - 3, 1.9, ws.drawn || '', { max: half - 6 }), text(kx + half + 3, y + h2 - 3, 1.9, ws.checked || '', { max: half - 6 }));
  ops.push(line(kx + half, y, kx + half, y + h2, 0.25));
  y += h2;
  ops.push(line(kx, y, x1, y, 0.25));
  ops.push(text(kx + 3, y + 4, 1.5, 'NO. LEMBAR', { c: GREY }), text(kx + P.kop / 2, y1 - (small ? 7 : 9), small ? 6 : 7.5, `${String(no).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, { bold: true, align: 'C' }));
  return ops;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

export async function workDrawingPdf(full: RabSiteModel, name: string, o: WorkDrawingOpts, onStep?: (s: string) => void): Promise<{ bytes: Uint8Array; sheets: string[] }> {
  // Gambar kerja selalu lengkap: ruangan yang disembunyikan di layar atau dari ekspor tetap digambar.
  const site: RabSiteModel = { ...full, rooms: full.rooms.map((q) => ({ ...q, view_hidden: undefined, export_hidden: undefined })) };
  const paper = o.ws.paper ?? 'A3';
  const fixed = o.ws.scale;
  const sheets: Sheet[] = [];
  const floors = floorsOf(site);
  const has = (k: SheetKind) => o.kinds.includes(k);
  const step = async (s: string) => {
    onStep?.(s);
    await tick();
  };
  const cuts = cutsOf(site, o.ws);
  if (has('DENAH')) {
    await step('Denah');
    const r = fitScale((s) => floors.map((f) => planFig(site, f, s, o, false, has('POTONGAN') ? cuts : null)), paper, 50, fixed);
    sheets.push(...pack('Denah', r.figs, paper));
  }
  const model = has('TAMPAK') || has('POTONGAN') || has('KUSEN') ? buildModel3(site, { plaster: true, show: { kolom: true, balok: true, ring: true, gantung: true, cakar: true, sloof: true } }) : null;
  const lv = model ? levelsOf(site, model) : null;
  if (has('TAMPAK') && model && lv) {
    await step('Tampak');
    const scene = sceneOf(model, false, false);
    const res: [OrthoView, OrthoResult][] = [];
    for (const v of ['S', 'U', 'T', 'B'] as OrthoView[]) {
      res.push([v, orthoDraw(scene, v, { zMin: lv.ground - 0.01 })]);
      await tick();
    }
    // Lebar bangunan = tepi luar ruangan lantai terbawah.
    const pos = layoutSite(site);
    const pts = site.rooms.filter((q) => pos.get(q.id)).flatMap((q) => roomPolyOf(q, pos.get(q.id)!));
    const outer = (v: OrthoView) => {
      const h = pts.map((p) => p[0] * VIEW_AXES[v].u[0] + p[1] * VIEW_AXES[v].u[1]);
      return [Math.min(...h), Math.max(...h)];
    };
    const r = fitScale((s) => res.map(([v, q]) => orthoFig(orthoLabel(site, v), q, s, lv, { shade: o.shade, section: false, grids: outer(v) })), paper, 50, fixed);
    sheets.push(...pack('Tampak', r.figs, paper));
  }
  if (has('POTONGAN') && model && lv) {
    await step('Potongan');
    const scene = sceneOf(model, o.furn, true);
    const mk = (v: 'T' | 'S', at: number) => ({ r: orthoDraw(scene, v, { cut: at }), a: alongCut(site, model, v, at) });
    const [A, B] = [mk('T', cuts.x), mk('S', cuts.y)];
    const r = fitScale((s) => [orthoFig('Potongan A - A', A.r, s, lv, { shade: o.shade, section: true, ...A.a }), orthoFig('Potongan B - B', B.r, s, lv, { shade: o.shade, section: true, ...B.a })], paper, 50, fixed);
    sheets.push(...pack('Potongan', r.figs, paper));
  }
  if (has('LISTRIK')) {
    await step('Denah listrik');
    const fl = floors.filter((f) => allLamps(site, f).length || allElec(site, f).length);
    // Denah + keterangannya selalu berpasangan di lembar yang sama.
    const r = fitScale((s) => fl.map((f): Fig => {
      const p = planFig(site, f, s, o, true, null);
      const l = elecLegend(site, f);
      return l ? { ...p, w: p.w + 8 + l.w, h: Math.max(p.h, l.h), draw: (x, y) => [...p.draw(x, y), ...l.draw(x + p.w + 8, y)] } : p;
    }), paper, 50, fixed);
    if (r.figs.length) sheets.push(...pack('Denah Listrik', r.figs, paper));
  }
  if (has('KUSEN') && model) {
    await step('Detail kusen');
    const r = fitScale((s) => kusenFigs(site, model, s, o), paper, 25);
    if (r.figs.length) sheets.push(...pack('Detail Kusen', r.figs, paper));
  }
  if (has('TABEL')) {
    await step('Tabel pintu & jendela');
    const figs = openingTableFigs(site, paper);
    if (figs.length) sheets.push(...pack('Tabel Pintu & Jendela', figs, paper));
  }
  await step('Menyusun PDF');
  if (!sheets.length) throw new Error('Tidak ada gambar yang bisa dibuat dari pilihan ini.');
  const date = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const pages: SheetPage[] = sheets.map((s, i) => ({ w: PAPER[paper].w, h: PAPER[paper].h, ops: [...s.ops, ...kop(paper, s, i + 1, sheets.length, name, o.ws, date)] }));
  return { bytes: await buildSheetPdf(pages, `Gambar Kerja ${name}`, !!o.mono), sheets: sheets.map((s) => s.title) };
}
