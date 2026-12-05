/**
 * RaB.Ku Tahap F: denah sederhana dari ruangan kotak (P × L).
 *
 * Koordinat denah dalam meter, x ke kanan, y ke bawah (seperti layar).
 * Ruangan = kotak x..x+lebar, y..y+panjang. Sisi: 0 depan (bawah), 1 kanan, 2 belakang (atas), 3 kiri.
 * Satu geometri (garis, busur, teks) dipakai untuk gambar di layar dan ekspor DXF.
 */
import type { RabOpeningType, RabRoom, RabRoomOpening, RabSiteModel, WallSide } from '@/types/rab';
import { openingTypes } from './rabRooms';

export const WALL_T = 0.15; // tebal dinding bata + plester 2 muka (m)
const EPS = 0.02;
const MIN_OVERLAP = 0.05;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export const floorKey = (r: Pick<RabRoom, 'floor'>) => r.floor ?? 1;

/** Posisi semua ruangan satu lantai; ruangan tanpa x/y ditata berjajar (rak) di kanan ruangan yang sudah berposisi. */
export function layoutFloor(rooms: RabRoom[]): Map<string, Rect> {
  const out = new Map<string, Rect>();
  const placed = rooms.filter((r) => Number.isFinite(r.x) && Number.isFinite(r.y));
  const loose = rooms.filter((r) => !(Number.isFinite(r.x) && Number.isFinite(r.y)));
  let maxX = 0;
  for (const r of placed) {
    const rc = { x: Number(r.x), y: Number(r.y), w: num(r.width) || 1, h: num(r.length) || 1 };
    out.set(r.id, rc);
    maxX = Math.max(maxX, rc.x + rc.w);
  }
  const totalArea = loose.reduce((a, r) => a + (num(r.width) || 1) * (num(r.length) || 1), 0);
  const rowW = Math.max(8, Math.ceil(Math.sqrt(totalArea) * 1.3));
  let cx = 0;
  let cy = 0;
  let rowH = 0;
  for (const r of loose) {
    const w = num(r.width) || 1;
    const h = num(r.length) || 1;
    if (cx > 0 && cx + w > rowW + EPS) {
      cx = 0;
      cy += rowH;
      rowH = 0;
    }
    out.set(r.id, { x: r3(maxX + cx), y: r3(cy), w, h });
    cx += w;
    rowH = Math.max(rowH, h);
  }
  return out;
}

/** Tata letak seluruh denah per lantai. */
export function layoutSite(site: RabSiteModel): Map<string, Rect> {
  const out = new Map<string, Rect>();
  for (const fl of floorsOf(site)) layoutFloor(site.rooms.filter((r) => floorKey(r) === fl)).forEach((v, k) => out.set(k, v));
  return out;
}

export function floorsOf(site: RabSiteModel): number[] {
  return Array.from(new Set(site.rooms.map(floorKey))).sort((a, b) => a - b);
}

/** Garis sisi ke-i: o = orientasi (H mendatar / V tegak), c = koordinat tetap, a..b = rentang. */
export interface Edge {
  side: 0 | 1 | 2 | 3;
  o: 'H' | 'V';
  c: number;
  a: number;
  b: number;
}

export function edgesOf(rc: Rect): Edge[] {
  return [
    { side: 0, o: 'H', c: rc.y + rc.h, a: rc.x, b: rc.x + rc.w },
    { side: 1, o: 'V', c: rc.x + rc.w, a: rc.y, b: rc.y + rc.h },
    { side: 2, o: 'H', c: rc.y, a: rc.x, b: rc.x + rc.w },
    { side: 3, o: 'V', c: rc.x, a: rc.y, b: rc.y + rc.h },
  ];
}

const OPP = [2, 3, 0, 1] as const;

export interface Contact {
  a: string;
  sa: 0 | 1 | 2 | 3;
  b: string;
  sb: 0 | 1 | 2 | 3;
  from: number;
  to: number;
  len: number;
}

/** Sisi-sisi yang menyatu/menempel antar ruangan di lantai yang sama. */
export function contacts(site: RabSiteModel, pos = layoutSite(site)): Contact[] {
  const out: Contact[] = [];
  const rooms = site.rooms;
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const A = rooms[i];
      const B = rooms[j];
      if (floorKey(A) !== floorKey(B)) continue;
      const ra = pos.get(A.id);
      const rb = pos.get(B.id);
      if (!ra || !rb) continue;
      for (const ea of edgesOf(ra)) {
        const eb = edgesOf(rb)[OPP[ea.side]];
        if (Math.abs(ea.c - eb.c) > EPS) continue;
        const from = Math.max(ea.a, eb.a);
        const to = Math.min(ea.b, eb.b);
        if (to - from < MIN_OVERLAP) continue;
        out.push({ a: A.id, sa: ea.side, b: B.id, sb: eb.side, from: r3(from), to: r3(to), len: r3(to - from) });
      }
    }
  }
  return out;
}

/** Panjang sisi yang menempel ruangan lain (m), per ruangan per sisi. */
export function touchedLength(site: RabSiteModel, cs = contacts(site)): Map<string, number[]> {
  const m = new Map<string, number[]>();
  const add = (id: string, s: number, l: number) => {
    const arr = m.get(id) || [0, 0, 0, 0];
    arr[s] += l;
    m.set(id, arr);
  };
  for (const c of cs) {
    add(c.a, c.sa, c.len);
    add(c.b, c.sb, c.len);
  }
  return m;
}

export interface SideFix {
  room_id: string;
  room: string;
  side: 0 | 1 | 2 | 3;
  from: WallSide;
  to: WallSide;
}

/**
 * Usulan jenis sisi dari denah: sisi yang tertutup penuh ruangan lain → Dempet ruang;
 * sisi Dempet ruang yang tidak menempel apa pun → Luar. Tanpa dinding & Dempet tetangga tidak diubah,
 * kecuali Tanpa dinding yang tidak menempel apa pun (→ Luar).
 */
export function sideFixes(site: RabSiteModel): SideFix[] {
  const pos = layoutSite(site);
  const touched = touchedLength(site, contacts(site, pos));
  const out: SideFix[] = [];
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const t = touched.get(r.id) || [0, 0, 0, 0];
    r.sides.forEach((s, i) => {
      const len = i % 2 === 0 ? rc.w : rc.h;
      const full = t[i] >= len - EPS * 2;
      let to: WallSide = s;
      if (full && s === 'LUAR') to = 'DEMPET_RUANG';
      if (t[i] < MIN_OVERLAP && (s === 'DEMPET_RUANG' || s === 'TERBUKA')) to = 'LUAR';
      if (to !== s) out.push({ room_id: r.id, room: r.name, side: i as 0 | 1 | 2 | 3, from: s, to });
    });
  }
  return out;
}

export function applySideFixes(site: RabSiteModel, fixes: SideFix[]): RabSiteModel {
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      const f = fixes.filter((x) => x.room_id === r.id);
      if (!f.length) return r;
      const sides = [...r.sides] as RabRoom['sides'];
      f.forEach((x) => (sides[x.side] = x.to));
      return { ...r, sides };
    }),
  };
}

/**
 * Hapus / pasang lagi dinding di sisi ruangan. Sisi ruangan sebelah yang menempel ikut diubah,
 * supaya dinding bersama tidak dihitung di satu sisi saja.
 */
export function toggleWall(site: RabSiteModel, roomId: string, side: 0 | 1 | 2 | 3): RabSiteModel {
  const room = site.rooms.find((r) => r.id === roomId);
  if (!room) return site;
  const opening = room.sides[side] !== 'TERBUKA';
  const pos = layoutSite(site);
  const cs = contacts(site, pos).filter((c) => (c.a === roomId && c.sa === side) || (c.b === roomId && c.sb === side));
  const next: WallSide = opening ? 'TERBUKA' : cs.length ? 'DEMPET_RUANG' : 'LUAR';
  const change = new Map<string, number>([[roomId, side]]);
  for (const c of cs) change.set(c.a === roomId ? c.b : c.a, c.a === roomId ? c.sb : c.sa);
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      if (!change.has(r.id)) return r;
      const sides = [...r.sides] as RabRoom['sides'];
      sides[change.get(r.id)!] = next;
      // Bukaan di dinding yang dihapus tidak mungkin ada.
      const openings = next === 'TERBUKA' && r.openings ? r.openings.filter((o) => o.side !== change.get(r.id)) : r.openings;
      return { ...r, sides, openings };
    }),
  };
}

/** Sisi bawaan bukaan: pintu di depan; jendela di sisi Luar pertama (atau depan). */
export function defaultSide(room: RabRoom, kind: RabOpeningType['kind']): 0 | 1 | 2 | 3 {
  if (kind === 'PINTU') return room.sides[0] === 'TERBUKA' ? ((room.sides.findIndex((s) => s !== 'TERBUKA') + 4) % 4 as 0 | 1 | 2 | 3) : 0;
  const i = room.sides.findIndex((s) => s === 'LUAR');
  return (i >= 0 ? i : 0) as 0 | 1 | 2 | 3;
}

export interface PlacedOpening {
  room_id: string;
  type: RabOpeningType;
  side: 0 | 1 | 2 | 3;
  o: 'H' | 'V';
  c: number;
  /** Rentang bukaan di sepanjang dinding. */
  a: number;
  b: number;
  /** Ruangan di balik dinding (pintu/jendela milik 2 ruangan), bila ada. */
  through: string | null;
}

/** Letak setiap pintu/jendela: dibagi rata di sepanjang sisinya. */
export function placeOpenings(site: RabSiteModel, pos = layoutSite(site)): PlacedOpening[] {
  const types = new Map(openingTypes(site).map((t) => [t.id, t]));
  const cs = contacts(site, pos);
  const names = new Map(site.rooms.map((r) => [r.id, r.name]));
  const out: PlacedOpening[] = [];
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const list: RabRoomOpening[] =
      r.openings ??
      [
        ...(r.doors > 0 ? [{ type_id: (openingTypes(site).find((t) => t.kind === 'PINTU') || { id: '' }).id, count: r.doors }] : []),
        ...(r.windows > 0 ? [{ type_id: (openingTypes(site).find((t) => t.kind === 'JENDELA') || { id: '' }).id, count: r.windows }] : []),
      ];
    const bySide: { type: RabOpeningType; side: 0 | 1 | 2 | 3 }[][] = [[], [], [], []];
    for (const o of list) {
      const t = types.get(o.type_id);
      if (!t) continue;
      const side = o.side ?? defaultSide(r, t.kind);
      for (let k = 0; k < Math.max(0, Math.round(Number(o.count) || 0)); k++) bySide[side].push({ type: t, side });
    }
    const edges = edgesOf(rc);
    bySide.forEach((items, s) => {
      if (!items.length) return;
      const e = edges[s];
      const len = e.b - e.a;
      items.forEach((it, k) => {
        const w = Math.min(num(it.type.width) || 0.8, len / items.length - 0.1);
        const mid = e.a + (len * (k + 1)) / (items.length + 1);
        const a = r3(mid - w / 2);
        const b = r3(mid + w / 2);
        const c = cs.find((x) => ((x.a === r.id && x.sa === s) || (x.b === r.id && x.sb === s)) && x.from <= mid && mid <= x.to);
        out.push({ room_id: r.id, type: it.type, side: s as 0 | 1 | 2 | 3, o: e.o, c: e.c, a, b, through: c ? names.get(c.a === r.id ? c.b : c.a) || null : null });
      });
    });
  }
  return out;
}

// ---------- Gambar ----------

export type Layer = 'AS' | 'DINDING' | 'PINTU' | 'JENDELA' | 'TEKS' | 'KOLOM' | 'PONDASI' | 'DIMENSI' | 'CATATAN';
export type Prim =
  | { k: 'L'; layer: Layer; x1: number; y1: number; x2: number; y2: number }
  | { k: 'A'; layer: Layer; cx: number; cy: number; r: number; a0: number; a1: number }
  | { k: 'T'; layer: Layer; x: number; y: number; h: number; text: string; rot?: number };

/** Gabung rentang yang bertumpuk, lalu kurangi rentang bukaan. */
function mergeIntervals(list: [number, number][]): [number, number][] {
  const s = list.filter(([a, b]) => b - a > 1e-6).sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  for (const [a, b] of s) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

function subtract(list: [number, number][], holes: [number, number][]): [number, number][] {
  let cur = list;
  for (const [ha, hb] of holes) {
    const next: [number, number][] = [];
    for (const [a, b] of cur) {
      if (hb <= a || ha >= b) next.push([a, b]);
      else {
        if (ha > a) next.push([a, ha]);
        if (hb < b) next.push([hb, b]);
      }
    }
    cur = next;
  }
  return cur;
}

const line = (layer: Layer, o: 'H' | 'V', c: number, a: number, b: number): Prim =>
  o === 'H' ? { k: 'L', layer, x1: a, y1: c, x2: b, y2: c } : { k: 'L', layer, x1: c, y1: a, x2: c, y2: b };

export interface WallLine {
  o: 'H' | 'V';
  c: number;
  a: number;
  b: number;
}

/** Garis as dinding satu lantai: sisi ruangan digabung (dinding bersama dihitung sekali), dinding yang dihapus dibuang. */
export function wallLines(site: RabSiteModel, floor: number, pos = layoutSite(site)): WallLine[] {
  const lines = new Map<string, { o: 'H' | 'V'; c: number; iv: [number, number][]; open: [number, number][] }>();
  const keyOf = (o: string, c: number) => `${o}:${Math.round(c * 100)}`;
  for (const r of site.rooms) {
    if (floorKey(r) !== floor) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    edgesOf(rc).forEach((e) => {
      const k = keyOf(e.o, e.c);
      const L = lines.get(k) || { o: e.o, c: e.c, iv: [], open: [] };
      if (r.sides[e.side] === 'TERBUKA') L.open.push([e.a, e.b]);
      else L.iv.push([e.a, e.b]);
      lines.set(k, L);
    });
  }
  const out: WallLine[] = [];
  for (const L of Array.from(lines.values())) {
    for (const [a, b] of subtract(mergeIntervals(L.iv), mergeIntervals(L.open))) out.push({ o: L.o, c: L.c, a: r3(a), b: r3(b) });
  }
  return out;
}

export interface PlanDrawing {
  prims: Prim[];
  bounds: { x0: number; y0: number; x1: number; y1: number };
  openings: PlacedOpening[];
  pos: Map<string, Rect>;
}

/** Gambar satu lantai: dinding 3 garis (as + 2 muka), pintu (daun + busur), jendela (3 garis), teks ruangan. */
export function drawFloor(site: RabSiteModel, floor: number): PlanDrawing {
  const pos = layoutSite(site);
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const ids = new Set(rooms.map((r) => r.id));
  const ops = placeOpenings(site, pos).filter((o) => ids.has(o.room_id));
  const prims: Prim[] = [];
  const t2 = WALL_T / 2;

  for (const w of wallLines(site, floor, pos)) {
    const holes = ops.filter((o) => o.o === w.o && Math.abs(o.c - w.c) < EPS).map((o) => [o.a, o.b] as [number, number]);
    prims.push(line('AS', w.o, w.c, w.a, w.b));
    for (const [fa, fb] of subtract([[w.a - t2, w.b + t2]], holes)) {
      prims.push(line('DINDING', w.o, w.c - t2, fa, fb));
      prims.push(line('DINDING', w.o, w.c + t2, fa, fb));
    }
  }

  // Bukaan.
  for (const o of ops) {
    const layer: Layer = o.type.kind === 'PINTU' ? 'PINTU' : 'JENDELA';
    // Kusen (garis tegak lurus dinding di kedua ujung).
    for (const p of [o.a, o.b]) prims.push(o.o === 'H' ? line(layer, 'V', p, o.c - t2, o.c + t2) : line(layer, 'H', p, o.c - t2, o.c + t2));
    if (o.type.kind === 'JENDELA') {
      prims.push(line(layer, o.o, o.c - t2, o.a, o.b), line(layer, o.o, o.c, o.a, o.b), line(layer, o.o, o.c + t2, o.a, o.b));
    } else {
      // Daun pintu membuka ke dalam ruangan pemilik, berengsel di ujung a.
      const w = o.b - o.a;
      const inward = o.side === 0 || o.side === 1 ? -1 : 1; // depan/kanan → masuk ke arah negatif
      const face = o.c + inward * t2;
      if (o.o === 'H') {
        prims.push({ k: 'L', layer, x1: o.a, y1: face, x2: o.a, y2: face + inward * w });
        // Busur dari ujung daun ke ujung b.
        const a0 = inward < 0 ? 270 : 0;
        prims.push({ k: 'A', layer, cx: o.a, cy: face, r: w, a0, a1: a0 + 90 });
      } else {
        prims.push({ k: 'L', layer, x1: face, y1: o.a, x2: face + inward * w, y2: o.a });
        const a0 = inward < 0 ? 90 : 0;
        prims.push({ k: 'A', layer, cx: face, cy: o.a, r: w, a0, a1: a0 + 90 });
      }
    }
    const mid = (o.a + o.b) / 2;
    const off = (o.side === 0 || o.side === 1 ? 1 : -1) * (WALL_T + 0.12);
    prims.push(o.o === 'H' ? { k: 'T', layer: 'TEKS', x: mid, y: o.c + off, h: 0.14, text: o.type.code } : { k: 'T', layer: 'TEKS', x: o.c + off, y: mid, h: 0.14, text: o.type.code });
  }

  // Nama ruangan.
  for (const r of rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const cx = rc.x + rc.w / 2;
    const cy = rc.y + rc.h / 2;
    prims.push({ k: 'T', layer: 'TEKS', x: cx, y: cy - 0.12, h: 0.22, text: r.name });
    prims.push({ k: 'T', layer: 'TEKS', x: cx, y: cy + 0.22, h: 0.15, text: `${fmt2(rc.w)} × ${fmt2(rc.h)} m` });
  }

  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  rooms.forEach((r) => {
    const rc = pos.get(r.id);
    if (!rc) return;
    x0 = Math.min(x0, rc.x);
    y0 = Math.min(y0, rc.y);
    x1 = Math.max(x1, rc.x + rc.w);
    y1 = Math.max(y1, rc.y + rc.h);
  });
  if (!Number.isFinite(x0)) {
    x0 = 0;
    y0 = 0;
    x1 = 4;
    y1 = 4;
  }
  return { prims, bounds: { x0, y0, x1, y1 }, openings: ops, pos };
}

const fmt2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

// ---------- DXF (AutoCAD R12 ASCII) ----------

const LAYER_COLOR: Record<Layer, number> = { AS: 1, DINDING: 7, PINTU: 3, JENDELA: 5, TEKS: 2, KOLOM: 6, PONDASI: 8, DIMENSI: 4, CATATAN: 9 };

/**
 * Ekspor DXF (dibuka AutoCAD, BricsCAD, LibreCAD, DraftSight). Satuan milimeter.
 * Sumbu Y dibalik (layar ke bawah, CAD ke atas).
 */
export function toDxf(drawings: { floor: number; d: PlanDrawing }[]): string {
  const mm = (v: number) => (Math.round(v * 1000 * 10) / 10).toString();
  const out: string[] = [];
  const g = (code: number | string, val: string | number) => out.push(String(code), String(val));
  g(0, 'SECTION');
  g(2, 'HEADER');
  g(9, '$ACADVER');
  g(1, 'AC1009');
  g(9, '$INSUNITS');
  g(70, 4);
  g(0, 'ENDSEC');
  g(0, 'SECTION');
  g(2, 'TABLES');
  g(0, 'TABLE');
  g(2, 'LAYER');
  g(70, Object.keys(LAYER_COLOR).length);
  (Object.keys(LAYER_COLOR) as Layer[]).forEach((l) => {
    g(0, 'LAYER');
    g(2, l);
    g(70, 0);
    g(62, LAYER_COLOR[l]);
    g(6, l === 'AS' ? 'CONTINUOUS' : 'CONTINUOUS');
  });
  g(0, 'ENDTAB');
  g(0, 'ENDSEC');
  g(0, 'SECTION');
  g(2, 'ENTITIES');
  let offX = 0;
  for (const { floor, d } of drawings) {
    const dx = offX - d.bounds.x0;
    const X = (x: number) => mm(x + dx);
    const Y = (y: number) => mm(-y);
    for (const p of d.prims) {
      if (p.k === 'L') {
        g(0, 'LINE');
        g(8, p.layer);
        g(10, X(p.x1));
        g(20, Y(p.y1));
        g(30, 0);
        g(11, X(p.x2));
        g(21, Y(p.y2));
        g(31, 0);
      } else if (p.k === 'A') {
        g(0, 'ARC');
        g(8, p.layer);
        g(10, X(p.cx));
        g(20, Y(p.cy));
        g(30, 0);
        g(40, mm(p.r));
        // Layar (y ke bawah) → CAD (y ke atas): sudut dicerminkan dan arahnya dibalik.
        g(50, ((360 - p.a1) % 360 + 360) % 360);
        g(51, ((360 - p.a0) % 360 + 360) % 360);
      } else {
        g(0, 'TEXT');
        g(8, p.layer);
        g(10, X(p.x));
        g(20, Y(p.y));
        g(30, 0);
        g(40, mm(p.h));
        g(1, p.text.replace(/[\r\n]/g, ' '));
        if (p.rot) g(50, ((-p.rot % 360) + 360) % 360);
        g(72, 1);
        g(11, X(p.x));
        g(21, Y(p.y));
        g(31, 0);
      }
    }
    // Judul lantai di bawah gambar.
    g(0, 'TEXT');
    g(8, 'TEKS');
    g(10, X(d.bounds.x0));
    g(20, Y(d.bounds.y1 + 1));
    g(30, 0);
    g(40, mm(0.35));
    g(1, `DENAH LANTAI ${floor}`);
    offX += d.bounds.x1 - d.bounds.x0 + 4;
  }
  g(0, 'ENDSEC');
  g(0, 'EOF');
  return out.join('\r\n') + '\r\n';
}
