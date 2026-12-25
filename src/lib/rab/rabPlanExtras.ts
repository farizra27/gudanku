/**
 * RaB.Ku DWG Tahap 1:
 * - Dimensi panjang dinding dengan 3 mode ukur (CORNER, INTERSECTION, COLUMN_OUTER).
 * - Geometri kotak catatan (outline abu-abu, background putih) untuk tampilan SVG & ekspor DXF.
 */
import type { DimMode, RabPlanNote, RabRoom, RabSiteModel } from '@/types/rab';
import { drawWallT, edgesOf, floorKey, layoutSite, mapPrimsToLine, roomEdges, roomPolyOf, wallLines, type Prim, type Rect, type WallLine } from './rabPlan';
import { crossParam, inwardSign, isFreeRoom, lineParam, linePoint, pointInPoly, relToWorld, sameDir, type LineO, type Pt } from './rabGeom';
import { roomOpenIntervals, subtractIntervals, wallThickness } from './rabRooms';
import { isGrossDims } from './rabWallDefaults';
import { columnDims, columnsOf, structureOf } from './rabStructure';
import { calcView } from './rabAreaRoom';

const EPS = 0.03;
/** Jarak terjauh kolom dari sudut ruangan yang masih dianggap kolom sudut itu (m). */
const COL_NEAR = 0.3;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const fmtLen = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const DIM_MODE_LABEL: Record<DimMode, string> = {
  CORNER: 'Sudut – Sudut Ruangan',
  INTERSECTION: 'Intersection – Intersection',
  COLUMN_OUTER: 'Kolom Luar – Kolom Luar',
  BUILDING: 'Keliling Bangunan',
};

function dimSegmentPrims(o: LineO, c: number, a: number, b: number, offset: number, tickSpan = 0.08, ang = 0): Prim[] {
  if (o === 'D') return mapPrimsToLine(dimSegmentPrimsHV('H', 0, a, b, offset, tickSpan), c, ang);
  return dimSegmentPrimsHV(o, c, a, b, offset, tickSpan);
}

function dimSegmentPrimsHV(o: 'H' | 'V', c: number, a: number, b: number, offset: number, tickSpan = 0.08): Prim[] {
  const len = b - a;
  if (len <= 0.05) return [];
  const lineC = r3(c + offset);
  const textOff = offset + (offset >= 0 ? 0.13 : -0.13);
  const mid = r3((a + b) / 2);
  const label = `${fmtLen(len)} m`;
  const h = len < 1.2 ? 0.11 : 0.13;
  if (o === 'H') {
    return [
      { k: 'L', layer: 'DIMENSI', x1: r3(a), y1: r3(lineC - tickSpan), x2: r3(a), y2: r3(lineC + tickSpan) },
      { k: 'L', layer: 'DIMENSI', x1: r3(b), y1: r3(lineC - tickSpan), x2: r3(b), y2: r3(lineC + tickSpan) },
      { k: 'L', layer: 'DIMENSI', x1: r3(a), y1: lineC, x2: r3(b), y2: lineC },
      { k: 'T', layer: 'DIMENSI', x: mid, y: r3(c + textOff), h, text: label },
    ];
  }
  return [
    { k: 'L', layer: 'DIMENSI', x1: r3(lineC - tickSpan), y1: r3(a), x2: r3(lineC + tickSpan), y2: r3(a) },
    { k: 'L', layer: 'DIMENSI', x1: r3(lineC - tickSpan), y1: r3(b), x2: r3(lineC + tickSpan), y2: r3(b) },
    { k: 'L', layer: 'DIMENSI', x1: lineC, y1: r3(a), x2: lineC, y2: r3(b) },
    { k: 'T', layer: 'DIMENSI', x: r3(c + textOff), y: mid, h, text: label, rot: -90 },
  ];
}

/** Area ruangan untuk uji titik: kotak lama atau poligon (ruangan diputar / bersisi miring, Tahap 3). */
type Area = Rect | Pt[];

function pointInAnyRoom(rooms: Area[], x: number, y: number): boolean {
  return rooms.some((rc) =>
    Array.isArray(rc) ? pointInPoly(rc, x, y) : x > rc.x + EPS && x < rc.x + rc.w - EPS && y > rc.y + EPS && y < rc.y + rc.h - EPS
  );
}

/** Pilih sisi offset garis dimensi agar sebisa mungkin menghadap ruang kosong (luar bangunan). */
function smartOffset(rooms: Area[], o: LineO, c: number, a: number, b: number, dist: number, ang = 0): number {
  const mid = (a + b) / 2;
  if (o === 'D') {
    const posIn = pointInAnyRoom(rooms, ...linePoint('D', c, mid, ang, dist));
    const negIn = pointInAnyRoom(rooms, ...linePoint('D', c, mid, ang, -dist));
    if (!negIn && posIn) return -dist;
    if (!posIn && negIn) return dist;
    return -dist;
  }
  const posIn = o === 'H' ? pointInAnyRoom(rooms, mid, c + dist) : pointInAnyRoom(rooms, c + dist, mid);
  const negIn = o === 'H' ? pointInAnyRoom(rooms, mid, c - dist) : pointInAnyRoom(rooms, c - dist, mid);
  if (!negIn && posIn) return -dist;
  if (!posIn && negIn) return dist;
  return o === 'H' ? -dist : dist;
}

function dedupSorted(vals: number[]): number[] {
  const sorted = [...vals].sort((p, q) => p - q);
  const out: number[] = [];
  for (const v of sorted) {
    if (!out.length || v - out[out.length - 1] > EPS) out.push(r3(v));
  }
  return out;
}

/** Hitung primitif dimensi panjang sisi dinding untuk lantai tertentu. */
export function dimensionPrims(site: RabSiteModel, floor: number, mode: DimMode, lane = 0): Prim[] {
  // lane = jalur ke-n saat beberapa filter dimensi aktif bersamaan: garis digeser keluar agar tidak bertumpuk.
  const laneOff = lane * 0.32;
  // Ukuran gross (DWG Notulen 01 T1): ketebalan dinding jadi dikurangkan di muka dalam / titik pertemuan.
  const gt = isGrossDims(site) ? wallThickness(site) : 0;
  const pos = layoutSite(site);
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const rectsOnly = rooms.map((r) => pos.get(r.id)).filter((rc): rc is Rect => Boolean(rc));
  if (!rectsOnly.length) return [];
  const anyFree = rooms.some(isFreeRoom);
  const rects: Area[] = anyFree
    ? rooms.flatMap((r) => {
        const rc = pos.get(r.id);
        if (!rc) return [];
        return [isFreeRoom(r) ? roomPolyOf(r, rc) : rc];
      })
    : rectsOnly;

  if (mode === 'CORNER') {
    const out: Prim[] = [];
    for (const r of rooms) {
      const rc = pos.get(r.id);
      if (!rc) continue;
      const free = isFreeRoom(r);
      const poly = free ? roomPolyOf(r, rc) : [];
      for (const e of roomEdges(r, rc)) {
        const openWorld = roomOpenIntervals(r, e.side, e.b - e.a).map((iv) => relToWorld(e, iv));
        const closed = subtractIntervals([[e.a, e.b]], openWorld);
        if (!closed.length) continue;
        // Ditarik sedikit ke dalam masing-masing ruangan agar tiap ruangan tetap terbaca jelas walau dempet.
        const base = 0.26 + laneOff;
        const inward = free ? inwardSign(e, poly) * base : e.side === 0 || e.side === 1 ? -base : base;
        for (const [ca, cb] of closed) {
          // Gross: ukur antar muka dalam dinding (kurangi t di ujung yang bertemu sudut ruangan).
          const a = gt && ca <= e.a + EPS ? ca + gt : ca;
          const b = gt && cb >= e.b - EPS ? cb - gt : cb;
          out.push(...dimSegmentPrims(e.o, e.c, a, b, inward, 0.06, e.ang));
        }
      }
    }
    return out;
  }

  const walls = wallLines(site, floor, pos);
  if (mode === 'INTERSECTION') {
    const out: Prim[] = [];
    for (const w of walls) {
      const splits: number[] = [w.a, w.b];
      if (!anyFree && w.o !== 'D') {
        for (const p of walls) {
          if (p.o === w.o) continue;
          if (p.c > w.a + EPS && p.c < w.b - EPS && w.c >= p.a - EPS && w.c <= p.b + EPS) {
            splits.push(p.c);
          }
        }
        for (const rc of rectsOnly) {
          for (const e of edgesOf(rc)) {
            if (e.o === w.o) continue;
            if (e.c > w.a + EPS && e.c < w.b - EPS && w.c >= e.a - EPS && w.c <= e.b + EPS) {
              splits.push(e.c);
            }
          }
        }
      } else {
        // Tahap 3: perpotongan umum (dinding & sisi ruangan miring / diputar).
        const wAng = w.ang ?? (w.o === 'V' ? 90 : 0);
        const segs: [Pt, Pt][] = walls.map((p) => [
          linePoint(p.o, p.c, p.a, p.ang ?? (p.o === 'V' ? 90 : 0)),
          linePoint(p.o, p.c, p.b, p.ang ?? (p.o === 'V' ? 90 : 0)),
        ]);
        for (const r of rooms) {
          const rc = pos.get(r.id);
          if (!rc) continue;
          for (const e of roomEdges(r, rc)) if (!sameDir(e.o, e.ang, w.o, wAng)) segs.push([e.p0, e.p1]);
        }
        for (const [p0, p1] of segs) {
          const pp = lineParam(w.o, w.c, p0[0], p0[1], wAng);
          const pq = lineParam(w.o, w.c, p1[0], p1[1], wAng);
          if (Math.abs(pp.off) < EPS && Math.abs(pq.off) < EPS) continue; // segaris
          const t = crossParam(w.o, w.c, wAng, p0, p1, EPS);
          if (t != null && t > w.a + EPS && t < w.b - EPS) splits.push(t);
        }
      }
      const pts = dedupSorted(splits);
      for (let i = 0; i + 1 < pts.length; i++) {
        // Revisi 10 Des malam: selalu as dinding ke as dinding (juga dinding bersama & mode gross).
        const a = pts[i];
        const b = pts[i + 1];
        const off = smartOffset(rects, w.o, w.c, a, b, 0.34 + laneOff, w.ang);
        out.push(...dimSegmentPrims(w.o, w.c, a, b, off, 0.08, w.ang));
      }
    }
    return out;
  }

  if (mode === 'BUILDING') return buildingOutlineDims(rooms.filter((r) => !r.area), pos, laneOff, drawWallT(site));

  // Revisi 25 Des: Kolom Luar = muka luar kolom ke muka luar kolom tiap ruangan. Di kolom yang dipakai dua ruangan,
  // ujung dimensi keduanya bertumpuk selebar kolom itu. Sudut tanpa kolom memakai muka luar dinding.
  // Garis ditaruh di sisi yang menghadap luar; bila dinding dipakai bersama, sisi terluar yang dipilih.
  const out: Prim[] = [];
  const polys: Pt[][] = rooms.flatMap((r) => {
    const rc = pos.get(r.id);
    return rc ? [roomPolyOf(r, rc)] : [];
  });
  const st = structureOf(site);
  const half = drawWallT(site) / 2;
  const cols = columnsOf(calcView(site), floor).map((c) => {
    const { w, l } = columnDims(st, c);
    const a = ((c.rot || 0) * Math.PI) / 180;
    const [cs, sn] = [Math.cos(a), Math.sin(a)];
    return { c, pts: [[-w, -l], [w, -l], [w, l], [-w, l]].map(([u, v]): Pt => [c.x + (u * cs - v * sn) / 2, c.y + (u * sn + v * cs) / 2]) };
  });
  /** Titik ujung t (arah dir) sisi e: muka luar kolom di sudut itu. */
  const face = (e: { o: LineO; c: number; ang: number }, t: number, dir: 1 | -1): number => {
    let best: { d: number; at: number } | null = null;
    for (const { c, pts } of cols) {
      const q = lineParam(e.o, e.c, c.x, c.y, e.ang);
      if (Math.abs(q.t - t) > COL_NEAR || Math.abs(q.off) > COL_NEAR) continue;
      const d = Math.hypot(q.t - t, q.off) + (c.kind === 'K1' ? 0 : COL_NEAR);
      const ts = pts.map((p) => lineParam(e.o, e.c, p[0], p[1], e.ang).t);
      if (!best || d < best.d) best = { d, at: dir > 0 ? Math.max(...ts) : Math.min(...ts) };
    }
    return best ? best.at : t + dir * half;
  };
  for (const r of rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    const edges = roomEdges(r, rc);
    const outSide = (e: (typeof edges)[number]) => -inwardSign(e, poly);
    const isFree = (e: (typeof edges)[number]) => !pointInPolys(polys, linePoint(e.o, e.c, (e.a + e.b) / 2, e.ang, outSide(e) * 0.3));
    let pick = edges;
    if (!isFreeRoom(r)) {
      const choose = (o: 'H' | 'V') => {
        const es = edges.filter((e) => e.o === o).sort((p, q) => p.c - q.c);
        return es.find(isFree) ?? es[0];
      };
      pick = [choose('H'), choose('V')].filter(Boolean);
    }
    for (const e of pick) out.push(...dimSegmentPrims(e.o, e.c, face(e, e.a, -1), face(e, e.b, 1), outSide(e) * (0.36 + laneOff), 0.08, e.ang));
  }
  return out;
}

function pointInPolys(polys: Pt[][], [x, y]: Pt): boolean {
  return polys.some((p) => pointInPoly(p, x, y));
}

/**
 * Revisi 10 Des malam: Keliling Bangunan = ukuran garis luar gabungan semua ruangan di lantai itu
 * (tidak berhenti di as dinding). Bangunan persegi → 2 ukuran (atas & kiri); lebih dari 4 sisi → semua sisi.
 * Revisi 25 Des: ujung garis & angkanya sampai muka luar dinding, sama dengan P × L di Ringkasan Bangunan.
 */
function buildingOutlineDims(rooms: RabRoom[], pos: Map<string, Rect>, laneOff: number, wallT: number): Prim[] {
  const items = rooms.flatMap((r) => {
    const rc = pos.get(r.id);
    return rc ? [{ r, rc, poly: roomPolyOf(r, rc) }] : [];
  });
  const polys = items.map((q) => q.poly);
  const verts = polys.flat();
  type Piece = { o: LineO; c: number; ang: number; a: number; b: number; out: 1 | -1 };
  const pieces: Piece[] = [];
  for (const { r, rc, poly } of items) {
    for (const e of roomEdges(r, rc)) {
      const out = (-inwardSign(e, poly)) as 1 | -1;
      const ts = [e.a, e.b];
      for (const v of verts) {
        const q = lineParam(e.o, e.c, v[0], v[1], e.ang);
        if (Math.abs(q.off) < EPS && q.t > e.a + EPS && q.t < e.b - EPS) ts.push(q.t);
      }
      for (const p of polys)
        for (let i = 0; i < p.length; i++) {
          const t = crossParam(e.o, e.c, e.ang, p[i], p[(i + 1) % p.length], EPS);
          if (t != null && t > e.a + EPS && t < e.b - EPS) ts.push(t);
        }
      const s = dedupSorted(ts);
      for (let i = 0; i + 1 < s.length; i++) {
        const mid = (s[i] + s[i + 1]) / 2;
        if (pointInPolys(polys, linePoint(e.o, e.c, mid, e.ang, out * 0.05))) continue;
        pieces.push({ o: e.o, c: e.c, ang: e.ang, a: s[i], b: s[i + 1], out });
      }
    }
  }
  const groups = new Map<string, Piece[]>();
  for (const p of pieces) {
    const k = `${p.o}|${r3(p.c)}|${Math.round(p.ang * 10)}|${p.out}`;
    (groups.get(k) || groups.set(k, []).get(k)!).push(p);
  }
  const merged: Piece[] = [];
  for (const list of groups.values()) {
    list.sort((p, q) => p.a - q.a);
    let cur = { ...list[0] };
    for (const p of list.slice(1)) {
      if (p.a <= cur.b + EPS) cur.b = Math.max(cur.b, p.b);
      else {
        merged.push(cur);
        cur = { ...p };
      }
    }
    merged.push(cur);
  }
  // Muka luar dinding: tiap sisi maju setengah tebal dinding; ujungnya ditarik ke pertemuan dengan sisi sebelahnya
  // (sudut keluar memanjang, sudut masuk memendek, sudut miring sesuai kemiringannya).
  const h = wallT / 2;
  const geo = merged.map((p) => {
    const [p0, p1] = [linePoint(p.o, p.c, p.a, p.ang), linePoint(p.o, p.c, p.b, p.ang)];
    const q = linePoint(p.o, p.c, p.a, p.ang, p.out);
    return { p0, p1, n: [q[0] - p0[0], q[1] - p0[1]] as Pt };
  });
  const near = (u: Pt, v: Pt) => Math.hypot(u[0] - v[0], u[1] - v[1]) < 2 * EPS;
  const reach = (i: number, end: 'p0' | 'p1'): number => {
    const { p0, p1, n } = geo[i];
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
    const s = end === 'p1' ? 1 : -1;
    const d = [((p1[0] - p0[0]) / len) * s, ((p1[1] - p0[1]) / len) * s];
    for (let j = 0; j < geo.length; j++) {
      if (j === i || !(near(geo[j].p0, geo[i][end]) || near(geo[j].p1, geo[i][end]))) continue;
      const m = geo[j].n;
      const k = d[0] * m[0] + d[1] * m[1];
      if (Math.abs(k) > 0.05) return Math.max(-3 * h, Math.min(3 * h, (h * (1 - n[0] * m[0] - n[1] * m[1])) / k));
    }
    return h;
  };
  merged.forEach((p, i) => {
    const [a, b] = [p.a - reach(i, 'p0'), p.b + reach(i, 'p1')];
    p.a = a;
    p.b = b;
  });
  let show = merged;
  if (merged.length === 4 && merged.every((p) => p.o !== 'D')) {
    show = [merged.find((p) => p.o === 'H' && p.out === -1), merged.find((p) => p.o === 'V' && p.out === -1)].filter((p): p is Piece => !!p);
  }
  return show.flatMap((p) => dimSegmentPrims(p.o, p.c, p.a, p.b, p.out * (0.95 + laneOff), 0.1, p.ang));
}

/** Filter dimensi aktif: dim_modes (multi) bila ada, kalau tidak dim_mode lama (satu pilihan). */
export function activeDimModes(site: Pick<RabSiteModel, 'dim_modes' | 'dim_mode'>, fallback: DimMode = 'INTERSECTION'): DimMode[] {
  if (site.dim_modes) return site.dim_modes;
  return [site.dim_mode ?? fallback];
}

/** Gabungan dimensi untuk beberapa filter sekaligus (tiap filter mendapat jalurnya sendiri). */
export function dimensionPrimsMulti(site: RabSiteModel, floor: number, modes: DimMode[]): Prim[] {
  if (modes.length === 1) return dimensionPrims(site, floor, modes[0]);
  return modes.flatMap((m, i) => dimensionPrims(site, floor, m, i));
}

export interface NoteBox {
  x: number;
  y: number;
  w: number;
  h: number;
  lines: string[];
}

export function noteBoxOf(note: RabPlanNote): NoteBox {
  const raw = (note.text || 'Catatan').split(/\r?\n/).map((l) => l.trimEnd());
  const lines = raw.length ? raw : ['Catatan'];
  const maxChars = Math.max(8, ...lines.map((l) => l.length));
  const w = r3(Math.max(1.4, Math.min(8, maxChars * 0.11 + 0.36)));
  const h = r3(Math.max(0.5, lines.length * 0.25 + 0.26));
  return { x: note.x, y: note.y, w, h, lines };
}

export function boundsWithNotes(
  bounds: { x0: number; y0: number; x1: number; y1: number },
  notes: RabPlanNote[]
): { x0: number; y0: number; x1: number; y1: number } {
  let { x0, y0, x1, y1 } = bounds;
  for (const n of notes) {
    const b = noteBoxOf(n);
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x0, y0, x1, y1 };
}

/** Primitif DXF/gambar untuk kotak catatan (outline abu-abu + teks). */
export function notePrims(site: RabSiteModel, floor: number): Prim[] {
  const notes = (site.notes || []).filter((n) => (n.floor ?? 1) === floor);
  const out: Prim[] = [];
  for (const n of notes) {
    const b = noteBoxOf(n);
    out.push(
      { k: 'L', layer: 'CATATAN', x1: b.x, y1: b.y, x2: r3(b.x + b.w), y2: b.y },
      { k: 'L', layer: 'CATATAN', x1: r3(b.x + b.w), y1: b.y, x2: r3(b.x + b.w), y2: r3(b.y + b.h) },
      { k: 'L', layer: 'CATATAN', x1: r3(b.x + b.w), y1: r3(b.y + b.h), x2: b.x, y2: r3(b.y + b.h) },
      { k: 'L', layer: 'CATATAN', x1: b.x, y1: r3(b.y + b.h), x2: b.x, y2: b.y }
    );
    b.lines.forEach((line, idx) => {
      out.push({
        k: 'T',
        layer: 'CATATAN',
        x: r3(b.x + b.w / 2),
        y: r3(b.y + 0.24 + idx * 0.25),
        h: 0.14,
        text: line,
      });
    });
  }
  return out;
}
