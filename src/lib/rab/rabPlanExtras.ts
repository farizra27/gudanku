/**
 * RaB.Ku DWG Tahap 1:
 * - Dimensi panjang dinding dengan 3 mode ukur (CORNER, INTERSECTION, COLUMN_OUTER).
 * - Geometri kotak catatan (outline abu-abu, background putih) untuk tampilan SVG & ekspor DXF.
 */
import type { DimMode, RabPlanNote, RabSiteModel } from '@/types/rab';
import { edgesOf, floorKey, layoutSite, wallLines, type Prim, type Rect, type WallLine } from './rabPlan';
import { roomOpenIntervals, subtractIntervals } from './rabRooms';
import { columnsOf, structureOf, type ColumnPoint } from './rabStructure';

const EPS = 0.03;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const fmtLen = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const DIM_MODE_LABEL: Record<DimMode, string> = {
  CORNER: 'Sudut – Sudut Ruangan',
  INTERSECTION: 'Intersection – Intersection',
  COLUMN_OUTER: 'Kolom Luar – Kolom Luar',
};

function dimSegmentPrims(o: 'H' | 'V', c: number, a: number, b: number, offset: number, tickSpan = 0.08): Prim[] {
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

function pointInAnyRoom(rooms: Rect[], x: number, y: number): boolean {
  return rooms.some((rc) => x > rc.x + EPS && x < rc.x + rc.w - EPS && y > rc.y + EPS && y < rc.y + rc.h - EPS);
}

/** Pilih sisi offset garis dimensi agar sebisa mungkin menghadap ruang kosong (luar bangunan). */
function smartOffset(rooms: Rect[], o: 'H' | 'V', c: number, a: number, b: number, dist: number): number {
  const mid = (a + b) / 2;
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

function colOnWall(w: WallLine, c: ColumnPoint): boolean {
  const [coord, along] = w.o === 'H' ? [c.y, c.x] : [c.x, c.y];
  return Math.abs(coord - w.c) < EPS && along >= w.a - EPS && along <= w.b + EPS;
}

/** Hitung primitif dimensi panjang sisi dinding untuk lantai tertentu. */
export function dimensionPrims(site: RabSiteModel, floor: number, mode: DimMode): Prim[] {
  const pos = layoutSite(site);
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const rects = rooms.map((r) => pos.get(r.id)).filter((rc): rc is Rect => Boolean(rc));
  if (!rects.length) return [];

  if (mode === 'CORNER') {
    const out: Prim[] = [];
    for (const r of rooms) {
      const rc = pos.get(r.id);
      if (!rc) continue;
      for (const e of edgesOf(rc)) {
        const openWorld = roomOpenIntervals(r, e.side, e.b - e.a).map(([oa, ob]) => [e.a + oa, e.a + ob] as [number, number]);
        const closed = subtractIntervals([[e.a, e.b]], openWorld);
        if (!closed.length) continue;
        // Ditarik sedikit ke dalam masing-masing ruangan agar tiap ruangan tetap terbaca jelas walau dempet.
        const inward = e.side === 0 || e.side === 1 ? -0.26 : 0.26;
        for (const [ca, cb] of closed) out.push(...dimSegmentPrims(e.o, e.c, ca, cb, inward, 0.06));
      }
    }
    return out;
  }

  const walls = wallLines(site, floor, pos);
  if (mode === 'INTERSECTION') {
    const out: Prim[] = [];
    for (const w of walls) {
      const splits: number[] = [w.a, w.b];
      for (const p of walls) {
        if (p.o === w.o) continue;
        if (p.c > w.a + EPS && p.c < w.b - EPS && w.c >= p.a - EPS && w.c <= p.b + EPS) {
          splits.push(p.c);
        }
      }
      for (const rc of rects) {
        for (const e of edgesOf(rc)) {
          if (e.o === w.o) continue;
          if (e.c > w.a + EPS && e.c < w.b - EPS && w.c >= e.a - EPS && w.c <= e.b + EPS) {
            splits.push(e.c);
          }
        }
      }
      const pts = dedupSorted(splits);
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const off = smartOffset(rects, w.o, w.c, a, b, 0.34);
        out.push(...dimSegmentPrims(w.o, w.c, a, b, off));
      }
    }
    return out;
  }

  // COLUMN_OUTER: dari sisi terluar kolom ke sisi terluar kolom.
  const st = structureOf(site);
  const cols = columnsOf(site, floor, pos);
  const out: Prim[] = [];
  for (const w of walls) {
    const onW = cols.filter((c) => colOnWall(w, c));
    const k1s = onW.filter((c) => c.kind === 'K1');
    const picked = k1s.length >= 2 ? k1s : onW;
    if (picked.length < 2) continue;
    const sorted = [...picked].sort((p, q) => (w.o === 'H' ? p.x - q.x : p.y - q.y));
    const unique: ColumnPoint[] = [];
    for (const c of sorted) {
      const t = w.o === 'H' ? c.x : c.y;
      const prev = unique[unique.length - 1];
      const prevT = prev ? (w.o === 'H' ? prev.x : prev.y) : -Infinity;
      if (!prev || t - prevT > EPS) unique.push(c);
    }
    if (unique.length < 2) continue;
    const half = (c: ColumnPoint) => (c.kind === 'K1' ? st.col_size : st.prac_size) / 2;
    const posOf = (c: ColumnPoint) => (w.o === 'H' ? c.x : c.y);

    for (let i = 0; i + 1 < unique.length; i++) {
      const cA = unique[i];
      const cB = unique[i + 1];
      const a = r3(posOf(cA) - half(cA));
      const b = r3(posOf(cB) + half(cB));
      const off = smartOffset(rects, w.o, w.c, a, b, 0.36);
      out.push(...dimSegmentPrims(w.o, w.c, a, b, off));
    }
    if (unique.length > 2) {
      const cFirst = unique[0];
      const cLast = unique[unique.length - 1];
      const a = r3(posOf(cFirst) - half(cFirst));
      const b = r3(posOf(cLast) + half(cLast));
      const off = smartOffset(rects, w.o, w.c, a, b, 0.66);
      out.push(...dimSegmentPrims(w.o, w.c, a, b, off));
    }
  }
  return out;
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
