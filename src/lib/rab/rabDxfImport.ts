/**
 * Import DXF (15 Des 2026): baca denah DXF → ruangan, nama ruangan, pintu & jendela.
 *
 * Alur:
 * 1. parseDxfFile: baca HEADER ($INSUNITS), BLOCKS dan ENTITIES (LINE, LWPOLYLINE + bulge, POLYLINE, ARC, CIRCLE,
 *    TEXT, MTEXT, INSERT diurai ke garis). DIMENSION, HATCH, dll. diabaikan.
 * 2. detectPlan: garis di layer dinding dirangkai jadi graf planar (dipotong di tiap persilangan, titik disatukan),
 *    celah pintu/jendela pada garis segaris ditutup sementara, lalu tiap "muka" tertutup yang cukup lebar = ruangan.
 *    Dinding garis ganda (muka dinding) digeser setengah tebal dinding ke as, karena P × L ruangan RaB.Ku diukur di as.
 *    Teks di dalam ruangan = nama ruangan. Pintu/jendela dari layer bernama pintu/door/jendela/window (garis, busur, block),
 *    atau busur ayun pintu di dekat celah dinding.
 * 3. buildImportSite: hasil deteksi → RabSiteModel baru (pengaturan disalin dari denah utama, ruangan di lantai tujuan).
 * 4. mergeImport / compareForMerge: masukkan ke canvas utama (Tambah / Timpa lantai) + laporan perubahan ukuran.
 *
 * Koordinat hasil: meter, sumbu y ke bawah (sama dengan denah RaB.Ku), titik (0,0) = pojok kiri-atas bangunan.
 */
import { KUSEN } from './rabOpeningSize';
import type { RabDxfImport, RabOpeningType, RabRoom, RabRoomOpening, RabSiteModel } from '@/types/rab';
import { polyArea, centroidOf, pointInPoly, sideFromTo, localPoly, type Pt } from './rabGeom';
import { applySideFixes, floorKey, sideFixes } from './rabPlan';
import { openingTypes } from './rabRooms';

// ---------- 1. Parser ----------

export interface DxfSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layer: string;
  /** Berasal dari block (INSERT). */
  blk?: boolean;
  /** Potongan busur. */
  arc?: boolean;
}
export interface DxfArc {
  cx: number;
  cy: number;
  r: number;
  sweep: number;
  layer: string;
}
export interface DxfText {
  x: number;
  y: number;
  text: string;
  h: number;
  layer: string;
}
export interface DxfData {
  segs: DxfSeg[];
  arcs: DxfArc[];
  texts: DxfText[];
  layers: string[];
  /** Nilai $INSUNITS (0 = tidak ada). */
  insunits: number;
}

type G = [number, string];
interface RawEnt {
  type: string;
  g: G[];
}

const INS_TO_M: Record<number, number> = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 14: 0.1 };

/** Meter per satuan menurut $INSUNITS (null = tidak diketahui). */
export function unitFromHeader(ins: number): number | null {
  return INS_TO_M[ins] ?? null;
}

/** Tebakan satuan dari lebar gambar bila header kosong. */
export function guessUnit(d: DxfData): number {
  const fromHdr = unitFromHeader(d.insunits);
  if (fromHdr) return fromHdr;
  const b = segBounds(d.segs);
  const span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  if (span > 3000) return 0.001;
  if (span > 300) return 0.01;
  return 1;
}

function segBounds(segs: Pick<DxfSeg, 'x1' | 'y1' | 'x2' | 'y2'>[]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of segs) {
    x0 = Math.min(x0, s.x1, s.x2);
    y0 = Math.min(y0, s.y1, s.y2);
    x1 = Math.max(x1, s.x1, s.x2);
    y1 = Math.max(y1, s.y1, s.y2);
  }
  if (!Number.isFinite(x0)) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return { x0, y0, x1, y1 };
}

function cleanMText(t: string): string {
  return t
    .replace(/\\P/g, ' ')
    .replace(/\\[A-Za-z][^;\\{}]*;/g, '')
    .replace(/\\[~]/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/%%[cC]/g, 'Ø')
    .replace(/%%[dD]/g, '°')
    .replace(/%%[pP]/g, '±')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Busur → potongan garis (derajat, berlawanan jarum jam). */
function arcPts(cx: number, cy: number, r: number, a0: number, a1: number): Pt[] {
  let sweep = a1 - a0;
  while (sweep <= 0) sweep += 360;
  const n = Math.max(2, Math.ceil(sweep / 15));
  const out: Pt[] = [];
  for (let k = 0; k <= n; k++) {
    const t = ((a0 + (sweep * k) / n) * Math.PI) / 180;
    out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
  }
  return out;
}

/** Busur dari bulge polyline (titik a → b). */
function bulgePts(a: Pt, b: Pt, bulge: number): Pt[] {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!bulge || d < 1e-9) return [a, b];
  const theta = 4 * Math.atan(bulge);
  const r = d / (2 * Math.sin(theta / 2));
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const h = Math.sqrt(Math.max(0, r * r - (d / 2) * (d / 2)));
  const ux = (b[0] - a[0]) / d;
  const uy = (b[1] - a[1]) / d;
  const sgn = bulge > 0 === Math.abs(theta) < Math.PI ? 1 : -1;
  const cx = mx - uy * h * sgn;
  const cy = my + ux * h * sgn;
  const s0 = Math.atan2(a[1] - cy, a[0] - cx);
  const n = Math.max(2, Math.ceil(Math.abs((theta * 180) / Math.PI) / 15));
  const out: Pt[] = [];
  for (let k = 0; k <= n; k++) {
    const t = s0 + (theta * k) / n;
    out.push([cx + Math.abs(r) * Math.cos(t), cy + Math.abs(r) * Math.sin(t)]);
  }
  out[0] = a;
  out[out.length - 1] = b;
  return out;
}

export function parseDxfFile(text: string): DxfData {
  const raw = text.split(/\r?\n/);
  const pairs: G[] = [];
  for (let i = 0; i + 1 < raw.length; i += 2) pairs.push([Number(raw[i].trim()), raw[i + 1].trim()]);

  let insunits = 0;
  const hi = pairs.findIndex((p) => p[0] === 9 && p[1] === '$INSUNITS');
  if (hi >= 0 && pairs[hi + 1]) insunits = Number(pairs[hi + 1][1]) || 0;

  // Pisah per section.
  const sections = new Map<string, RawEnt[]>();
  let cur: RawEnt[] | null = null;
  let ent: RawEnt | null = null;
  for (let i = 0; i < pairs.length; i++) {
    const [c, v] = pairs[i];
    if (c === 0 && v === 'SECTION') {
      const name = pairs[i + 1]?.[0] === 2 ? pairs[i + 1][1] : '';
      cur = [];
      sections.set(name, cur);
      ent = null;
      i++;
      continue;
    }
    if (c === 0 && v === 'ENDSEC') {
      cur = null;
      ent = null;
      continue;
    }
    if (!cur) continue;
    if (c === 0) {
      ent = { type: v, g: [] };
      cur.push(ent);
    } else if (ent) ent.g.push([c, v]);
  }

  const num = (g: G[], code: number, d = 0) => {
    const f = g.find((x) => x[0] === code);
    return f ? Number(f[1]) : d;
  };
  const str = (g: G[], code: number, d = '') => g.find((x) => x[0] === code)?.[1] ?? d;

  // BLOCKS: nama → daftar entitas + titik dasar.
  const blocks = new Map<string, { base: Pt; ents: RawEnt[] }>();
  {
    const list = sections.get('BLOCKS') || [];
    let b: { name: string; base: Pt; ents: RawEnt[] } | null = null;
    for (const e of list) {
      if (e.type === 'BLOCK') {
        b = { name: str(e.g, 2), base: [num(e.g, 10), num(e.g, 20)], ents: [] };
      } else if (e.type === 'ENDBLK') {
        if (b) blocks.set(b.name, { base: b.base, ents: b.ents });
        b = null;
      } else if (b) b.ents.push(e);
    }
  }

  const segs: DxfSeg[] = [];
  const arcs: DxfArc[] = [];
  const texts: DxfText[] = [];
  const layers = new Set<string>();

  type Xf = (p: Pt) => Pt;
  const ident: Xf = (p) => p;

  const walk = (list: RawEnt[], xf: Xf, scale: number, parentLayer: string | null, depth: number) => {
    let poly: { pts: Pt[]; bul: number[]; closed: boolean; layer: string } | null = null;
    const layerOf = (e: RawEnt) => {
      const l = str(e.g, 8, '0');
      return parentLayer && (l === '0' || !l) ? parentLayer : l;
    };
    const pushPts = (pts: Pt[], layer: string, arc = false) => {
      for (let k = 1; k < pts.length; k++) {
        const a = xf(pts[k - 1]);
        const b = xf(pts[k]);
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue;
        segs.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], layer, blk: depth > 0 || undefined, arc: arc || undefined });
      }
      layers.add(layer);
    };
    const polyPts = (pts: Pt[], bul: number[], closed: boolean): Pt[] => {
      const out: Pt[] = [];
      const n = pts.length;
      const last = closed ? n : n - 1;
      for (let k = 0; k < last; k++) {
        const a = pts[k];
        const b = pts[(k + 1) % n];
        const seg = bulgePts(a, b, bul[k] || 0);
        if (out.length) seg.shift();
        out.push(...seg);
      }
      if (!out.length && n) out.push(pts[0]);
      return out;
    };
    const flush = () => {
      if (poly && poly.pts.length > 1) pushPts(polyPts(poly.pts, poly.bul, poly.closed), poly.layer, poly.bul.some((b) => !!b));
      poly = null;
    };
    for (const e of list) {
      const layer = layerOf(e);
      switch (e.type) {
        case 'LINE':
          pushPts(
            [
              [num(e.g, 10), num(e.g, 20)],
              [num(e.g, 11), num(e.g, 21)],
            ],
            layer
          );
          break;
        case 'LWPOLYLINE': {
          const pts: Pt[] = [];
          const bul: number[] = [];
          let x: number | null = null;
          for (const [c, v] of e.g) {
            if (c === 10) x = Number(v);
            else if (c === 20 && x != null) {
              pts.push([x, Number(v)]);
              bul.push(0);
              x = null;
            } else if (c === 42 && pts.length) bul[pts.length - 1] = Number(v);
          }
          const closed = (num(e.g, 70) & 1) === 1;
          pushPts(polyPts(pts, bul, closed), layer, bul.some((b) => !!b));
          break;
        }
        case 'POLYLINE':
          flush();
          poly = { pts: [], bul: [], closed: (num(e.g, 70) & 1) === 1, layer };
          break;
        case 'VERTEX':
          if (poly) {
            poly.pts.push([num(e.g, 10), num(e.g, 20)]);
            poly.bul.push(num(e.g, 42));
          }
          break;
        case 'SEQEND':
          flush();
          break;
        case 'ARC':
        case 'CIRCLE': {
          const cx = num(e.g, 10);
          const cy = num(e.g, 20);
          const r = num(e.g, 40);
          const a0 = e.type === 'ARC' ? num(e.g, 50) : 0;
          const a1 = e.type === 'ARC' ? num(e.g, 51) : 360;
          pushPts(arcPts(cx, cy, r, a0, a1), layer, true);
          let sweep = a1 - a0;
          while (sweep <= 0) sweep += 360;
          const c = xf([cx, cy]);
          arcs.push({ cx: c[0], cy: c[1], r: r * scale, sweep, layer });
          break;
        }
        case 'TEXT':
        case 'MTEXT': {
          const aligned = e.type === 'TEXT' && (num(e.g, 72) || num(e.g, 73)) && e.g.some((x) => x[0] === 11);
          const p = xf(aligned ? [num(e.g, 11), num(e.g, 21)] : [num(e.g, 10), num(e.g, 20)]);
          const body = e.type === 'MTEXT' ? e.g.filter((x) => x[0] === 3).map((x) => x[1]).join('') + str(e.g, 1) : str(e.g, 1);
          const t = cleanMText(body);
          if (t) texts.push({ x: p[0], y: p[1], text: t, h: num(e.g, 40) * scale, layer });
          layers.add(layer);
          break;
        }
        case 'INSERT': {
          if (depth > 4) break;
          const b = blocks.get(str(e.g, 2));
          if (!b) break;
          const px = num(e.g, 10);
          const py = num(e.g, 20);
          const sx = num(e.g, 41, 1) || 1;
          const sy = num(e.g, 42, 1) || 1;
          const rot = (num(e.g, 50) * Math.PI) / 180;
          const cs = Math.cos(rot);
          const sn = Math.sin(rot);
          const [bx, by] = b.base;
          const inner: Xf = ([x, y]) => {
            const u = (x - bx) * sx;
            const v = (y - by) * sy;
            return xf([px + u * cs - v * sn, py + u * sn + v * cs]);
          };
          walk(b.ents, inner, scale * Math.sqrt(Math.abs(sx * sy)), layer, depth + 1);
          break;
        }
        default:
          break;
      }
    }
    flush();
  };
  walk(sections.get('ENTITIES') || [], ident, 1, null, 0);
  return { segs, arcs, texts, layers: Array.from(layers).sort((a, b) => a.localeCompare(b)), insunits };
}

// ---------- Pilihan layer ----------

const WALL_RE = /(dinding|wall|tembok|bata|^as$|a-wall|struktur)/i;
const DOOR_RE = /(pintu|door|kusen|a-door)/i;
const WIN_RE = /(jendela|window|jdl|a-glaz|kaca|bovenlicht|bouven)/i;

export function isDoorLayer(l: string): boolean {
  return DOOR_RE.test(l);
}
export function isWindowLayer(l: string): boolean {
  return WIN_RE.test(l);
}

/** Layer dinding bawaan: layer bernama dinding/wall; bila ada layer AS (as dinding) dari RaB.Ku, pakai itu saja. */
export function defaultWallLayers(d: DxfData): string[] {
  const used = new Set(d.segs.map((s) => s.layer));
  const ls = d.layers.filter((l) => used.has(l));
  if (ls.includes('AS') && ls.includes('DINDING')) return ['AS'];
  const named = ls.filter((l) => WALL_RE.test(l) && !DOOR_RE.test(l) && !WIN_RE.test(l));
  if (named.length) return named;
  return ls.filter((l) => !DOOR_RE.test(l) && !WIN_RE.test(l) && !/(teks|text|dim|furn|perabot|hatch|grid|sanit)/i.test(l));
}

// ---------- 2. Deteksi ----------

export interface DetRoom {
  key: string;
  name: string;
  /** Poligon as dinding (m, y ke bawah, koordinat gambar setelah dinormalkan). */
  poly: Pt[];
  area: number;
  /** Teks lain di dalam ruangan (untuk dipilih sebagai nama). */
  texts: string[];
}
export interface DetOpening {
  key: string;
  kind: 'PINTU' | 'JENDELA';
  /** Lebar (m). */
  width: number;
  /** Tengah bukaan (m). */
  cx: number;
  cy: number;
  /** Kode di gambar (mis. P1, J2) bila ada. */
  code?: string;
  room: number;
  side: number;
  /** Jarak dari titik awal sisi ke tepi kusen (m). */
  offset: number;
  /** true = ditebak dari busur/celah, bukan dari layer pintu/jendela. */
  guess?: boolean;
}
export interface Detection {
  rooms: DetRoom[];
  openings: DetOpening[];
  /** Garis jiplakan [x1,y1,x2,y2,...] di koordinat yang sama dengan ruangan. */
  underlay: number[];
  /** Perkiraan tebal dinding (m) dari garis ganda; 0 = garis tunggal. */
  wallT: number;
  wallSegs: number;
  /** Titik gambar (m, y ke atas) yang menjadi 0,0 denah. */
  origin: Pt;
  warnings: string[];
}

interface Opts {
  unit: number;
  wallLayers: string[];
}

const EPS = 0.005;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

interface S {
  a: Pt;
  b: Pt;
}

function segLen(s: S) {
  return Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
}

/** Celah pada garis segaris (pintu/jendela) ditutup dengan garis bantu. */
function bridgeGaps(segs: S[], minGap = 0.4, maxGap = 3.2): S[] {
  const out: S[] = [];
  // Kelompokkan per garis pembawa (arah + jarak dari titik asal).
  const groups = new Map<string, { s: S; t0: number; t1: number; ux: number; uy: number; c: number }[]>();
  for (const s of segs) {
    const L = segLen(s);
    if (L < 0.05) continue;
    let ux = (s.b[0] - s.a[0]) / L;
    let uy = (s.b[1] - s.a[1]) / L;
    if (ux < -1e-9 || (Math.abs(ux) < 1e-9 && uy < 0)) {
      ux = -ux;
      uy = -uy;
    }
    const ang = Math.round(((Math.atan2(uy, ux) * 180) / Math.PI) * 2) / 2; // 0,5°
    const c = s.a[0] * -uy + s.a[1] * ux; // jarak garis dari asal
    const key = `${ang}|${Math.round(c / 0.01)}`;
    const ta = s.a[0] * ux + s.a[1] * uy;
    const tb = s.b[0] * ux + s.b[1] * uy;
    const arr = groups.get(key) || [];
    arr.push({ s, t0: Math.min(ta, tb), t1: Math.max(ta, tb), ux, uy, c });
    groups.set(key, arr);
  }
  for (const arr of groups.values()) {
    if (arr.length < 2) continue;
    arr.sort((p, q) => p.t0 - q.t0);
    let reach = arr[0].t1;
    for (let k = 1; k < arr.length; k++) {
      const g = arr[k].t0 - reach;
      if (g >= minGap && g <= maxGap) {
        const { ux, uy, c } = arr[k];
        const P = (t: number): Pt => [t * ux - c * uy, t * uy + c * ux];
        out.push({ a: P(reach), b: P(arr[k].t0) });
      }
      reach = Math.max(reach, arr[k].t1);
    }
  }
  return out;
}

/** Potong semua garis di tiap persilangan & satukan titik yang berdekatan → graf planar. */
function planarGraph(segs: S[], tol = 0.01): { V: Pt[]; E: [number, number][] } {
  const n = segs.length;
  const cuts: number[][] = segs.map(() => [0, 1]);
  // Grid sederhana agar tidak O(n²) penuh.
  const cell = 1;
  const grid = new Map<string, number[]>();
  const box = segs.map((s) => ({ x0: Math.min(s.a[0], s.b[0]) - tol, y0: Math.min(s.a[1], s.b[1]) - tol, x1: Math.max(s.a[0], s.b[0]) + tol, y1: Math.max(s.a[1], s.b[1]) + tol }));
  box.forEach((b, i) => {
    for (let gx = Math.floor(b.x0 / cell); gx <= Math.floor(b.x1 / cell); gx++)
      for (let gy = Math.floor(b.y0 / cell); gy <= Math.floor(b.y1 / cell); gy++) {
        const k = `${gx},${gy}`;
        const arr = grid.get(k);
        if (arr) arr.push(i);
        else grid.set(k, [i]);
      }
  });
  const seen = new Set<number>();
  const proj = (p: Pt, s: S) => {
    const dx = s.b[0] - s.a[0];
    const dy = s.b[1] - s.a[1];
    const L2 = dx * dx + dy * dy;
    const t = ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy) / L2;
    const q: Pt = [s.a[0] + t * dx, s.a[1] + t * dy];
    return { t, d: Math.hypot(p[0] - q[0], p[1] - q[1]) };
  };
  for (const ids of grid.values()) {
    for (let x = 0; x < ids.length; x++)
      for (let y = x + 1; y < ids.length; y++) {
        const i = Math.min(ids[x], ids[y]);
        const j = Math.max(ids[x], ids[y]);
        const key = i * n + j;
        if (seen.has(key)) continue;
        seen.add(key);
        const A = box[i];
        const B = box[j];
        if (A.x1 < B.x0 || B.x1 < A.x0 || A.y1 < B.y0 || B.y1 < A.y0) continue;
        const s = segs[i];
        const t = segs[j];
        const d1x = s.b[0] - s.a[0];
        const d1y = s.b[1] - s.a[1];
        const d2x = t.b[0] - t.a[0];
        const d2y = t.b[1] - t.a[1];
        const den = d1x * d2y - d1y * d2x;
        const L1 = Math.hypot(d1x, d1y);
        const L2 = Math.hypot(d2x, d2y);
        if (Math.abs(den) > 1e-9 * L1 * L2) {
          const u = ((t.a[0] - s.a[0]) * d2y - (t.a[1] - s.a[1]) * d2x) / den;
          const v = ((t.a[0] - s.a[0]) * d1y - (t.a[1] - s.a[1]) * d1x) / den;
          const eu = tol / L1;
          const ev = tol / L2;
          if (u >= -eu && u <= 1 + eu && v >= -ev && v <= 1 + ev) {
            cuts[i].push(Math.min(1, Math.max(0, u)));
            cuts[j].push(Math.min(1, Math.max(0, v)));
          }
        } else {
          // Segaris & bertumpuk: potong di ujung masing-masing.
          for (const p of [t.a, t.b]) {
            const q = proj(p, s);
            if (q.d < tol && q.t > 0 && q.t < 1) cuts[i].push(q.t);
          }
          for (const p of [s.a, s.b]) {
            const q = proj(p, t);
            if (q.d < tol && q.t > 0 && q.t < 1) cuts[j].push(q.t);
          }
        }
      }
  }
  // Titik
  const V: Pt[] = [];
  const vgrid = new Map<string, number[]>();
  const vid = (p: Pt): number => {
    const gx = Math.floor(p[0] / tol);
    const gy = Math.floor(p[1] / tol);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        for (const k of vgrid.get(`${gx + a},${gy + b}`) || []) if (Math.hypot(V[k][0] - p[0], V[k][1] - p[1]) <= tol) return k;
      }
    V.push(p);
    const k = `${gx},${gy}`;
    const arr = vgrid.get(k);
    if (arr) arr.push(V.length - 1);
    else vgrid.set(k, [V.length - 1]);
    return V.length - 1;
  };
  const E: [number, number][] = [];
  const eset = new Set<string>();
  segs.forEach((s, i) => {
    const ts = Array.from(new Set(cuts[i].map((t) => Math.round(t * 1e6) / 1e6))).sort((a, b) => a - b);
    let prev = vid(s.a);
    for (let k = 1; k < ts.length; k++) {
      const p: Pt = [s.a[0] + (s.b[0] - s.a[0]) * ts[k], s.a[1] + (s.b[1] - s.a[1]) * ts[k]];
      const v = k === ts.length - 1 ? vid(s.b) : vid(p);
      if (v !== prev) {
        const key = prev < v ? `${prev}-${v}` : `${v}-${prev}`;
        if (!eset.has(key)) {
          eset.add(key);
          E.push([prev, v]);
        }
      }
      prev = v;
    }
  });
  return { V, E };
}

/** Muka-muka tertutup graf planar (poligon, berlawanan jarum jam di sumbu y ke atas). */
function faces(V: Pt[], E: [number, number][]): Pt[][] {
  // Buang ujung menggantung berulang.
  const adj: Set<number>[] = V.map(() => new Set());
  for (const [a, b] of E) {
    adj[a].add(b);
    adj[b].add(a);
  }
  const stack = V.map((_, i) => i).filter((i) => adj[i].size === 1);
  while (stack.length) {
    const v = stack.pop()!;
    if (adj[v].size !== 1) continue;
    const [u] = Array.from(adj[v]);
    adj[v].delete(u);
    adj[u].delete(v);
    if (adj[u].size === 1) stack.push(u);
  }
  // Urutkan tetangga per sudut.
  const order: number[][] = adj.map((s, v) =>
    Array.from(s).sort((p, q) => Math.atan2(V[p][1] - V[v][1], V[p][0] - V[v][0]) - Math.atan2(V[q][1] - V[v][1], V[q][0] - V[v][0]))
  );
  const used = new Set<string>();
  const out: Pt[][] = [];
  for (let u = 0; u < V.length; u++)
    for (const v0 of order[u]) {
      if (used.has(`${u}>${v0}`)) continue;
      const ring: number[] = [];
      let a = u;
      let b = v0;
      let guard = 0;
      while (!used.has(`${a}>${b}`) && guard++ < 100000) {
        used.add(`${a}>${b}`);
        ring.push(a);
        // Di b: tetangga berikutnya searah jarum jam dari arah balik (b→a) = belok paling kiri → muka di kiri.
        const ord = order[b];
        const k = ord.indexOf(a);
        const c = ord[(k - 1 + ord.length) % ord.length];
        a = b;
        b = c;
      }
      if (ring.length >= 3) {
        const pts = ring.map((i) => V[i]);
        let s = 0;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          const q = pts[(i + 1) % pts.length];
          s += p[0] * q[1] - q[0] * p[1];
        }
        if (s > 0) out.push(pts); // muka terbatas (CCW)
      }
    }
  return out;
}

/** Rapikan poligon: buang titik segaris & sisi sangat pendek. */
function simplify(poly: Pt[], angTol = 1.5, minLen = 0.02): Pt[] {
  let pts = poly.slice();
  for (let pass = 0; pass < 4; pass++) {
    const next: Pt[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[(i - 1 + pts.length) % pts.length];
      const c = pts[i];
      const n = pts[(i + 1) % pts.length];
      const l1 = Math.hypot(c[0] - p[0], c[1] - p[1]);
      const l2 = Math.hypot(n[0] - c[0], n[1] - c[1]);
      if (l1 < minLen) continue;
      const a1 = Math.atan2(c[1] - p[1], c[0] - p[0]);
      const a2 = Math.atan2(n[1] - c[1], n[0] - c[0]);
      let d = Math.abs(((a2 - a1) * 180) / Math.PI) % 360;
      if (d > 180) d = 360 - d;
      if (d < angTol && l2 > 0) continue;
      next.push(c);
    }
    if (next.length === pts.length || next.length < 3) {
      if (next.length >= 3) pts = next;
      break;
    }
    pts = next;
  }
  return pts;
}

/** Jarak garis sejajar di luar sisi (muka dinding seberang) → tebal dinding. 0 = tidak ada. */
function partnerDist(a: Pt, b: Pt, segs: S[]): number {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 0.05) return 0;
  const ux = (b[0] - a[0]) / L;
  const uy = (b[1] - a[1]) / L;
  // CCW: luar = kanan arah sisi.
  const nx = uy;
  const ny = -ux;
  const hits = new Map<number, number>();
  for (const s of segs) {
    const sl = segLen(s);
    if (sl < 0.05) continue;
    const vx = (s.b[0] - s.a[0]) / sl;
    const vy = (s.b[1] - s.a[1]) / sl;
    if (Math.abs(vx * ux + vy * uy) < 0.999) continue;
    const d1 = (s.a[0] - a[0]) * nx + (s.a[1] - a[1]) * ny;
    const d2 = (s.b[0] - a[0]) * nx + (s.b[1] - a[1]) * ny;
    const d = (d1 + d2) / 2;
    if (d < 0.04 || d > 0.45 || Math.abs(d1 - d2) > 0.005) continue;
    const t1 = (s.a[0] - a[0]) * ux + (s.a[1] - a[1]) * uy;
    const t2 = (s.b[0] - a[0]) * ux + (s.b[1] - a[1]) * uy;
    const ov = Math.min(L, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2));
    if (ov <= 0) continue;
    const k = Math.round(d * 200) / 200;
    hits.set(k, (hits.get(k) || 0) + ov);
  }
  let best = 0;
  let bestOv = 0;
  for (const [d, ov] of hits) if (ov > bestOv || (Math.abs(ov - bestOv) < 1e-6 && d < best)) {
    best = d;
    bestOv = ov;
  }
  return bestOv >= Math.min(0.3 * L, 0.5) ? best : 0;
}

/** Geser tiap sisi keluar sejauh d[i] (poligon CCW). */
function offsetPoly(poly: Pt[], d: number[]): Pt[] {
  const N = poly.length;
  const lines = poly.map((p, i) => {
    const q = poly[(i + 1) % N];
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const ux = (q[0] - p[0]) / L;
    const uy = (q[1] - p[1]) / L;
    const nx = uy;
    const ny = -ux;
    return { p: [p[0] + nx * d[i], p[1] + ny * d[i]] as Pt, u: [ux, uy] as Pt };
  });
  return poly.map((p, i) => {
    const A = lines[(i - 1 + N) % N];
    const B = lines[i];
    const den = A.u[0] * B.u[1] - A.u[1] * B.u[0];
    if (Math.abs(den) < 1e-6) return B.p;
    const t = ((B.p[0] - A.p[0]) * B.u[1] - (B.p[1] - A.p[1]) * B.u[0]) / den;
    return [A.p[0] + A.u[0] * t, A.p[1] + A.u[1] * t] as Pt;
  });
}

const DIM_TEXT = /^[\s\d.,×xX*/+\-=²'"mMcC()±]+$/;
const OPEN_CODE = /^([PJ]|BV|PJ|JP)\s?-?\d+[A-Za-z]?$/i;

export function detectPlan(d: DxfData, o: Opts): Detection {
  const u = o.unit || 1;
  const warnings: string[] = [];
  const wl = new Set(o.wallLayers);
  const toM = (s: DxfSeg): S => ({ a: [s.x1 * u, s.y1 * u], b: [s.x2 * u, s.y2 * u] });
  // Garis dinding: dari layer dinding, tanpa busur ayun pintu & tanpa isi block.
  const wall = d.segs.filter((s) => wl.has(s.layer) && !s.blk && !(s.arc && isDoorLayer(s.layer))).map(toM);
  if (!wall.length) warnings.push('Tidak ada garis di layer dinding yang dipilih.');
  if (wall.length > 40000) warnings.push(`Garis dinding sangat banyak (${wall.length}). Pilih layer dinding saja agar cepat.`);
  const bridges = bridgeGaps(wall);
  const g = planarGraph([...wall, ...bridges]);
  let fs = faces(g.V, g.E);
  // Saring: cukup luas & cukup lebar (bukan pita dinding).
  fs = fs
    .map((f) => simplify(f))
    .filter((f) => {
      if (f.length < 3) return false;
      const A = polyArea(f);
      let P = 0;
      for (let i = 0; i < f.length; i++) P += Math.hypot(f[(i + 1) % f.length][0] - f[i][0], f[(i + 1) % f.length][1] - f[i][1]);
      return A >= 0.8 && (2 * A) / P >= 0.45 && A <= 5000;
    });
  // Buang muka yang berada di dalam muka lain (perabot, kolom).
  fs.sort((a, b) => polyArea(b) - polyArea(a));
  const keep: Pt[][] = [];
  for (const f of fs) {
    const c = centroidOf(f);
    if (keep.some((k) => pointInPoly(k, c[0], c[1]) && f.every((p) => pointInPoly(k, p[0], p[1]) || nearPoly(k, p) < 0.02))) continue;
    keep.push(f);
  }
  // Tebal dinding per sisi → geser ke as.
  const allT: number[] = [];
  const axisPolys = keep.map((f) => {
    const ds = f.map((p, i) => {
      const t = partnerDist(p, f[(i + 1) % f.length], wall);
      if (t) allT.push(t);
      return t / 2;
    });
    return { face: f, axis: offsetPoly(f, ds) };
  });
  const wallT = allT.length ? allT.sort((a, b) => a - b)[Math.floor(allT.length / 2)] : 0;

  // Normalisasi: y ke bawah, pojok kiri-atas = 0,0 (pakai batas ruangan; bila tidak ada ruangan, batas gambar).
  const ref = axisPolys.length ? axisPolys.flatMap((a) => a.axis) : wall.flatMap((s) => [s.a, s.b]);
  let X0 = Infinity;
  let Y1 = -Infinity;
  for (const p of ref) {
    X0 = Math.min(X0, p[0]);
    Y1 = Math.max(Y1, p[1]);
  }
  if (!Number.isFinite(X0)) {
    X0 = 0;
    Y1 = 0;
  }
  const T = (p: Pt): Pt => [r3(p[0] - X0), r3(Y1 - p[1])];

  // Teks
  const texts = d.texts.map((t) => ({ ...t, p: [t.x * u, t.y * u] as Pt }));
  const rooms: DetRoom[] = axisPolys.map((a, i) => {
    const inside = texts.filter((t) => pointInPoly(a.face, t.p[0], t.p[1]));
    const names = inside.map((t) => t.text).filter((t) => !DIM_TEXT.test(t) && !OPEN_CODE.test(t) && t.length <= 40);
    // Poligon RaB.Ku (y ke bawah): urutan berlawanan → dibalik; titik awal = depan-kiri (y terbesar, lalu x terkecil).
    let poly = a.axis.map(T).reverse();
    let start = 0;
    poly.forEach((p, k) => {
      const s = poly[start];
      if (p[1] > s[1] + 0.01 || (Math.abs(p[1] - s[1]) <= 0.01 && p[0] < s[0])) start = k;
    });
    poly = [...poly.slice(start), ...poly.slice(0, start)];
    // Pastikan urutan sama dengan kotak bawaan (depan-kiri → depan-kanan → ...): luas bertanda negatif di y ke bawah.
    if (signed(poly) > 0) poly = [poly[0], ...poly.slice(1).reverse()];
    return { key: `R${i + 1}`, name: names[0] || `Ruang ${i + 1}`, poly, area: r3(polyArea(poly)), texts: names };
  });

  // ---- Pintu & jendela ----
  const openings: DetOpening[] = [];
  type Cl = { segs: S[]; kind: 'PINTU' | 'JENDELA'; arcs: DxfArc[] };
  const clusters: Cl[] = [];
  for (const kind of ['PINTU', 'JENDELA'] as const) {
    const test = kind === 'PINTU' ? isDoorLayer : isWindowLayer;
    const ss = d.segs.filter((s) => test(s.layer) && !(kind === 'JENDELA' && isDoorLayer(s.layer))).map(toM);
    const parent = ss.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < ss.length; i++)
      for (let j = i + 1; j < ss.length; j++) {
        if (find(i) === find(j)) continue;
        if (segDist(ss[i], ss[j]) < 0.03) parent[find(i)] = find(j);
      }
    const m = new Map<number, S[]>();
    ss.forEach((s, i) => {
      const r = find(i);
      const arr = m.get(r);
      if (arr) arr.push(s);
      else m.set(r, [s]);
    });
    for (const arr of m.values()) clusters.push({ segs: arr, kind, arcs: [] });
  }
  // Busur ayun pintu di luar layer pintu (mis. di layer 0) → tebakan pintu.
  const doorArcs = d.arcs
    .filter((a) => !isDoorLayer(a.layer) && !isWindowLayer(a.layer) && a.sweep >= 60 && a.sweep <= 100 && a.r * u >= 0.5 && a.r * u <= 1.3)
    .map((a) => ({ c: [a.cx * u, a.cy * u] as Pt, r: a.r * u }));

  const axisWorld = axisPolys.map((a) => a.axis);
  const place = (kind: 'PINTU' | 'JENDELA', pts: Pt[], centroid: Pt, guess: boolean) => {
    // Sisi ruangan terdekat.
    type Best = { room: number; side: number; dist: number; t0: number; t1: number; L: number; a: Pt; ux: number; uy: number };
    const found: Best[] = [];
    axisWorld.forEach((poly, ri) => {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 0.3) continue;
        const ux = (b[0] - a[0]) / L;
        const uy = (b[1] - a[1]) / L;
        let t0 = Infinity;
        let t1 = -Infinity;
        let dmin = Infinity;
        for (const p of pts) {
          const t = (p[0] - a[0]) * ux + (p[1] - a[1]) * uy;
          const off = Math.abs((p[0] - a[0]) * -uy + (p[1] - a[1]) * ux);
          t0 = Math.min(t0, t);
          t1 = Math.max(t1, t);
          dmin = Math.min(dmin, off);
        }
        const tm = (t0 + t1) / 2;
        if (tm < 0 || tm > L) continue;
        if (dmin > Math.max(0.3, wallT)) continue;
        // Pintu: pilih ruangan tempat daun pintu berayun (titik berat di dalam ruangan).
        const insideBonus = pointInPoly(poly, centroid[0], centroid[1]) ? -0.2 : 0;
        const score = dmin + insideBonus;
        found.push({ room: ri, side: i, dist: score, t0, t1, L, a, ux, uy });
      }
    });
    if (!found.length) return;
    const B = found.sort((p, q) => p.dist - q.dist)[0];
    let w = Math.min(B.t1, B.L) - Math.max(B.t0, 0);
    if (kind === 'PINTU') {
      // Simbol pintu ayun: proyeksi ke dinding ≈ lebar daun. Bulatkan 5 cm.
      w = Math.max(0.5, w);
    }
    w = Math.round(w / 0.05) * 0.05;
    if (w < 0.3 || w > 6) return;
    const cx = B.a[0] + B.ux * ((B.t0 + B.t1) / 2);
    const cy = B.a[1] + B.uy * ((B.t0 + B.t1) / 2);
    // Kode di dekatnya (P1, J2, ...).
    let code: string | undefined;
    let cd = 1.2;
    for (const t of texts) {
      if (!OPEN_CODE.test(t.text)) continue;
      const dd = Math.hypot(t.p[0] - cx, t.p[1] - cy);
      if (dd < cd && (t.text.toUpperCase().startsWith('P') === (kind === 'PINTU') || t.text.toUpperCase().startsWith('BV'))) {
        cd = dd;
        code = t.text.replace(/\s|-/g, '').toUpperCase();
      }
    }
    openings.push({ key: `O${openings.length + 1}`, kind, width: r3(w), cx, cy, code, room: B.room, side: B.side, offset: 0, guess: guess || undefined });
  };
  for (const c of clusters) {
    const pts = c.segs.flatMap((s) => [s.a, s.b]);
    const L = c.segs.reduce((a, s) => a + segLen(s), 0);
    if (L < 0.2) continue;
    const cen: Pt = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
    place(c.kind, pts, cen, false);
  }
  // Busur pintu yang tidak tertutup klaster pintu.
  for (const a of doorArcs) {
    if (openings.some((op) => Math.hypot(op.cx - a.c[0], op.cy - a.c[1]) < a.r)) continue;
    // Engsel di tepi celah; daun = jari-jari. Ambil titik engsel + titik ujung busur di dinding.
    const br = bridges.filter((b) => Math.min(Math.hypot(b.a[0] - a.c[0], b.a[1] - a.c[1]), Math.hypot(b.b[0] - a.c[0], b.b[1] - a.c[1])) < 0.15 && Math.abs(segLen(b) - a.r) < 0.35 * a.r);
    if (!br.length) continue;
    const b = br[0];
    const mid: Pt = [(b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2];
    place('PINTU', [b.a, b.b], mid, true);
  }
  // Satu bukaan dobel (garis ganda) bisa tercatat dua kali: buang yang bertumpuk.
  const uniq: DetOpening[] = [];
  for (const op of openings) {
    if (uniq.some((q) => q.kind === op.kind && Math.hypot(q.cx - op.cx, q.cy - op.cy) < Math.max(0.2, Math.min(q.width, op.width) / 2))) continue;
    uniq.push(op);
  }
  // Ubah posisi ke koordinat denah & hitung jarak dari awal sisi (acuan sisi RaB.Ku).
  const outOpen = uniq.map((op, i) => {
    const c = T([op.cx, op.cy]);
    const rm = rooms[op.room];
    const P = rm.poly;
    // Cari sisi poligon RaB.Ku terdekat ke titik tengah.
    let side = 0;
    let bd = Infinity;
    for (let k = 0; k < P.length; k++) {
      const dd = distSeg(c, P[k], P[(k + 1) % P.length]);
      if (dd < bd) {
        bd = dd;
        side = k;
      }
    }
    // Sisi ke-k poligon = Pk → Pk+1; untuk 4 titik, penomoran sisi RaB.Ku memakai acuan kotak lama.
    const N = P.length;
    let sideIdx = side;
    if (N === 4) sideIdx = [0, 1, 2, 3].find((s) => {
      const [a, b] = sideFromTo(4, s);
      return (a === side && b === (side + 1) % 4) || (b === side && a === (side + 1) % 4);
    }) ?? side;
    const [sa, sb] = sideFromTo(N, sideIdx);
    const A = P[sa];
    const B = P[sb];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    const t = ((c[0] - A[0]) * (B[0] - A[0]) + (c[1] - A[1]) * (B[1] - A[1])) / L;
    const offset = Math.max(0, Math.min(L - op.width, t - op.width / 2));
    return { ...op, key: `O${i + 1}`, cx: c[0], cy: c[1], side: sideIdx, offset: r3(offset) };
  });

  // Jiplakan: semua garis (dibatasi agar data tetap ringan).
  const MAX = 15000;
  const all = d.segs;
  if (all.length > MAX) warnings.push(`Jiplakan dipotong ke ${MAX} garis (dari ${all.length}).`);
  const underlay: number[] = [];
  for (const s of all.slice(0, MAX)) {
    const a = T([s.x1 * u, s.y1 * u]);
    const b = T([s.x2 * u, s.y2 * u]);
    underlay.push(Math.round(a[0] * 100) / 100, Math.round(a[1] * 100) / 100, Math.round(b[0] * 100) / 100, Math.round(b[1] * 100) / 100);
  }
  if (!rooms.length && wall.length) warnings.push('Belum ada ruangan tertutup yang terbaca. Coba pilih layer dinding lain atau periksa satuan gambar.');
  return { rooms, openings: outOpen, underlay, wallT: r3(wallT), wallSegs: wall.length, origin: [X0, Y1], warnings };
}

function signed(p: Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

function distSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function nearPoly(poly: Pt[], p: Pt): number {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, distSeg(p, poly[i], poly[(i + 1) % poly.length]));
  return d;
}

function segDist(s: S, t: S): number {
  return Math.min(distSeg(s.a, t.a, t.b), distSeg(s.b, t.a, t.b), distSeg(t.a, s.a, s.b), distSeg(t.b, s.a, s.b));
}

// ---------- 3. Bangun denah import ----------

export interface BuildOpts {
  floor: number;
  height: number;
  /** Ruangan yang dipakai (key). Kosong = semua. */
  rooms?: Set<string>;
  /** Nama ruangan yang diubah di layar tinjau. */
  names?: Record<string, string>;
  /** Bukaan: jenis/lebar yang diubah, atau 'SKIP' = abaikan. */
  openings?: Record<string, { kind?: 'PINTU' | 'JENDELA' | 'SKIP'; width?: number }>;
  uid: () => string;
}

/** Pengaturan denah utama yang ikut ke denah import (tanpa ruangan & objek). */
export function importBaseSite(main: RabSiteModel): RabSiteModel {
  return {
    dak_lantai: main.dak_lantai ?? true,
    floor_names: main.floor_names ? { ...main.floor_names } : undefined,
    rooms: [],
    walls: [],
    unit_types: [],
    deduct_openings: main.deduct_openings,
    door_w: main.door_w,
    door_h: main.door_h,
    window_w: main.window_w,
    window_h: main.window_h,
    opening_types: openingTypes(main).map((t) => ({ ...t })),
    railing_types: main.railing_types,
    structure: main.structure,
    gross_dims: main.gross_dims,
    wall_t: main.wall_t,
    dim_modes: main.dim_modes,
    show_dims: main.show_dims,
    wp_facade: main.wp_facade,
    wp_upstand_cm: main.wp_upstand_cm,
    paint_coats: main.paint_coats,
    paint_base: main.paint_base,
    paint_gable: main.paint_gable,
    wp_parapet_off: main.wp_parapet_off,
    wall_mat: main.wall_mat,
  };
}

export function buildImportSite(main: RabSiteModel, det: Detection, o: BuildOpts): RabSiteModel {
  const site = importBaseSite(main);
  const types: RabOpeningType[] = site.opening_types!;
  const typeFor = (kind: 'PINTU' | 'JENDELA', gap: number, code?: string): RabOpeningType => {
    // Revisi 16 Des: celah dinding DXF = bolongan (daun + kusen 2 × 5 cm); ukuran tipe = daun.
    const w = gap > 0.4 ? r3(gap - 2 * KUSEN) : gap;
    if (code) {
      const c = types.find((t) => t.code.toUpperCase() === code.toUpperCase() && Math.abs(t.width - w) <= 0.05);
      if (c) return c;
    }
    const m = types.find((t) => t.kind === kind && !t.garage && Math.abs(t.width - w) <= 0.025);
    if (m) return m;
    const prefix = kind === 'PINTU' ? 'P' : 'J';
    let n = 1;
    while (types.some((t) => t.code.toUpperCase() === `${prefix}${n}`)) n++;
    const cm = Math.round(w * 100);
    const t: RabOpeningType = {
      id: o.uid(),
      code: code && !types.some((x) => x.code.toUpperCase() === code.toUpperCase()) ? code : `${prefix}${n}`,
      kind,
      name: `${kind === 'PINTU' ? 'Pintu' : 'Jendela'} ${cm} (import)`,
      width: r3(w),
      height: kind === 'PINTU' ? 2.1 : 1.2,
    };
    types.push(t);
    return t;
  };
  const picked = det.rooms.map((r, i) => ({ r, i })).filter(({ r }) => !o.rooms || o.rooms.has(r.key));
  const rooms: RabRoom[] = picked.map(({ r, i }) => {
    const xs = r.poly.map((p) => p[0]);
    const ys = r.poly.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const w = r3(Math.max(...xs) - x0);
    const l = r3(Math.max(...ys) - y0);
    const local = r.poly.map(([x, y]) => [r3(x - x0), r3(y - y0)] as Pt);
    const box = localPoly({ width: w, length: l });
    const isBox = local.length === 4 && box.every((p, k) => Math.abs(p[0] - local[k][0]) < 0.002 && Math.abs(p[1] - local[k][1]) < 0.002);
    const N = local.length;
    const ops = det.openings.filter((op) => op.room === i);
    const openings: RabRoomOpening[] = [];
    for (const op of ops) {
      const ov = o.openings?.[op.key];
      const kind = ov?.kind ?? op.kind;
      if (kind === 'SKIP') continue;
      const wid = ov?.width ?? op.width;
      const t = typeFor(kind, wid, op.code);
      let g = openings.find((x) => x.type_id === t.id && x.side === op.side);
      if (!g) {
        g = { type_id: t.id, count: 0, side: op.side, placements: [] };
        openings.push(g);
      }
      g.count++;
      g.placements!.push({ offset: op.offset });
    }
    return {
      id: o.uid(),
      name: (o.names?.[r.key] ?? r.name).trim() || r.name,
      floor: o.floor,
      unit_type_id: null,
      length: l,
      width: w,
      height: o.height,
      sides: Array.from({ length: N }, () => 'LUAR' as const),
      doors: 0,
      windows: 0,
      openings,
      ...(isBox ? {} : { poly: local }),
      x: r3(x0),
      y: r3(y0),
    };
  });
  const s0: RabSiteModel = { ...site, opening_types: types, rooms };
  return applySideFixes(s0, sideFixes(s0));
}

// ---------- 4. Masuk ke canvas utama ----------

export interface MergeChange {
  kind: 'UBAH' | 'BARU' | 'HAPUS';
  name: string;
  before?: { w: number; l: number; area: number };
  after?: { w: number; l: number; area: number };
}
export interface MergeReport {
  changes: MergeChange[];
  areaBefore: number;
  areaAfter: number;
  /** Ruangan import yang bertumpuk dengan ruangan lama (mode Tambah). */
  overlaps: string[];
}

const normName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const dimsOf = (r: RabRoom) => ({ w: Number(r.width) || 0, l: Number(r.length) || 0, area: r3(roomAreaOf(r)) });
function roomAreaOf(r: RabRoom): number {
  return r.poly && r.poly.length >= 3 ? polyArea(r.poly as Pt[]) : (Number(r.width) || 0) * (Number(r.length) || 0);
}
export function worldPoly(r: RabRoom, dx = 0, dy = 0): Pt[] {
  return localPoly(r).map(([x, y]) => [x + (Number(r.x) || 0) + dx, y + (Number(r.y) || 0) + dy] as Pt);
}

export function compareForMerge(main: RabSiteModel, imp: RabDxfImport, mode: 'TAMBAH' | 'TIMPA', dx = 0, dy = 0): MergeReport {
  const f = imp.floor;
  const oldRooms = main.rooms.filter((r) => floorKey(r) === f && !r.area);
  const newRooms = imp.site.rooms.filter((r) => floorKey(r) === f && !r.area);
  const changes: MergeChange[] = [];
  const areaOld = oldRooms.reduce((a, r) => a + roomAreaOf(r), 0);
  const areaNew = newRooms.reduce((a, r) => a + roomAreaOf(r), 0);
  const overlaps: string[] = [];
  if (mode === 'TIMPA') {
    const left = new Map(oldRooms.map((r) => [r.id, r]));
    for (const n of newRooms) {
      const o = oldRooms.find((r) => left.has(r.id) && normName(r.name) === normName(n.name));
      if (!o) {
        changes.push({ kind: 'BARU', name: n.name, after: dimsOf(n) });
        continue;
      }
      left.delete(o.id);
      const a = dimsOf(o);
      const b = dimsOf(n);
      if (Math.abs(a.w - b.w) >= 0.005 || Math.abs(a.l - b.l) >= 0.005 || Math.abs(a.area - b.area) >= 0.01) changes.push({ kind: 'UBAH', name: n.name, before: a, after: b });
    }
    for (const r of left.values()) changes.push({ kind: 'HAPUS', name: r.name, before: dimsOf(r) });
  } else {
    for (const n of newRooms) {
      changes.push({ kind: 'BARU', name: n.name, after: dimsOf(n) });
      const pn = worldPoly(n, dx, dy);
      const c = centroidOf(pn);
      if (oldRooms.some((o) => {
        const po = worldPoly(o);
        return pointInPoly(po, c[0], c[1]) || pn.some((p) => pointInPoly(po, p[0], p[1]) && nearPoly(po, p) > 0.05);
      }))
        overlaps.push(n.name);
    }
  }
  return {
    changes,
    areaBefore: r3(areaOld),
    areaAfter: r3(mode === 'TIMPA' ? areaNew : areaOld + areaNew),
    overlaps,
  };
}

/** Geser agar tidak bertumpuk: taruh di kanan bangunan lantai itu (jarak 1 m). */
export function besideOffset(main: RabSiteModel, imp: RabDxfImport): { dx: number; dy: number } {
  const old = main.rooms.filter((r) => floorKey(r) === imp.floor);
  if (!old.length) return { dx: 0, dy: 0 };
  const x1 = Math.max(...old.flatMap((r) => worldPoly(r).map((p) => p[0])));
  const nx0 = Math.min(...imp.site.rooms.map((r) => Number(r.x) || 0));
  return { dx: r3(x1 + 1 - nx0), dy: 0 };
}

export function mergeImport(main: RabSiteModel, imp: RabDxfImport, mode: 'TAMBAH' | 'TIMPA', uid: () => string, dx = 0, dy = 0): RabSiteModel {
  const f = imp.floor;
  // Tipe bukaan baru dari import.
  const types = openingTypes(main).map((t) => ({ ...t }));
  for (const t of imp.site.opening_types || []) if (!types.some((x) => x.id === t.id)) types.push({ ...t });
  const oldOnFloor = main.rooms.filter((r) => floorKey(r) === f);
  const usedOld = new Set<string>();
  const idMap = new Map<string, string>();
  const incoming = imp.site.rooms
    .filter((r) => floorKey(r) === f)
    .map((r) => {
      let id = uid();
      if (mode === 'TIMPA') {
        const o = oldOnFloor.find((x) => !usedOld.has(x.id) && normName(x.name) === normName(r.name));
        if (o) {
          usedOld.add(o.id);
          id = o.id;
        }
      }
      idMap.set(r.id, id);
      return { ...r, id, floor: f, x: r3((Number(r.x) || 0) + dx), y: r3((Number(r.y) || 0) + dy) };
    });
  const remap = <T extends { id: string; floor: number | null }>(list: T[] | undefined) =>
    (list || []).filter((x) => (x.floor ?? 1) === f).map((x) => ({ ...x, id: uid(), floor: f, ...('x' in x && 'y' in x ? { x: r3(Number((x as unknown as { x: number }).x) + dx), y: r3(Number((x as unknown as { y: number }).y) + dy) } : {}) }));
  const impStairs = remap(imp.site.stairs);
  const impFurn = remap(imp.site.furniture);
  const impNotes = remap(imp.site.notes);
  const keepOther = <T extends { floor: number | null }>(list: T[] | undefined, replace: boolean) => (list || []).filter((x) => !(replace && (x.floor ?? 1) === f));
  const timpa = mode === 'TIMPA';
  const rooms = [...main.rooms.filter((r) => !(timpa && floorKey(r) === f)), ...incoming];
  const floor_names = { ...(main.floor_names || {}) };
  if (!floor_names[String(f)] && imp.site.floor_names?.[String(f)]) floor_names[String(f)] = imp.site.floor_names[String(f)];
  const next: RabSiteModel = {
    ...main,
    opening_types: types,
    floor_names: Object.keys(floor_names).length ? floor_names : main.floor_names,
    rooms,
    stairs: [...keepOther(main.stairs, timpa && impStairs.length > 0), ...impStairs],
    furniture: [...keepOther(main.furniture, timpa && impFurn.length > 0), ...impFurn],
    notes: [...keepOther(main.notes, timpa && impNotes.length > 0), ...impNotes],
  };
  if (!impStairs.length && !main.stairs) delete next.stairs;
  if (!impFurn.length && !main.furniture) delete next.furniture;
  if (!impNotes.length && !main.notes) delete next.notes;
  return applySideFixes(next, sideFixes(next));
}

// ---------- Arsip & hapus otomatis ----------

export const ARCHIVE_DAYS = 14;

/**
 * Arsip (sudah dimasukkan ke canvas utama) dihapus otomatis bila sudah ada 2 import yang lebih baru,
 * atau tidak diedit selama 14 hari. Draft tidak pernah dihapus otomatis.
 */
export function pruneImports(list: RabDxfImport[], now = Date.now()): { keep: RabDxfImport[]; removed: RabDxfImport[] } {
  const keep: RabDxfImport[] = [];
  const removed: RabDxfImport[] = [];
  for (const imp of list) {
    if (imp.status !== 'MASUK') {
      keep.push(imp);
      continue;
    }
    const newer = list.filter((x) => x.id !== imp.id && x.created_at > imp.created_at).length;
    const last = Date.parse(imp.updated_at || imp.merged_at || imp.created_at) || now;
    const idle = now - last >= ARCHIVE_DAYS * 86400000;
    if (newer >= 2 || idle) removed.push(imp);
    else keep.push(imp);
  }
  return { keep, removed };
}

/** Hari tersisa sebelum arsip dihapus otomatis karena tidak diedit. */
export function archiveDaysLeft(imp: RabDxfImport, now = Date.now()): number {
  const last = Date.parse(imp.updated_at || imp.merged_at || imp.created_at) || now;
  return Math.max(0, Math.ceil((last + ARCHIVE_DAYS * 86400000 - now) / 86400000));
}
