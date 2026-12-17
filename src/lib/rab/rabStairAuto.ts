/**
 * Revisi 17 Des: tangga otomatis.
 *
 * User memilih void tujuan di lantai atas (dan boleh memilih titik awal di lantai bawah). Sistem menghitung
 * jumlah anak tangga dari tinggi lantai ke lantai, memilih bentuk (lurus / L / U) dan memutar + menggeser tangga
 * sehingga ujung atas anak tangga terakhir menempel ke pinggir void, naik keluar dari void ke dak lantai atas.
 * "Tempel ke void" memakai cara yang sama tetapi bentuk & jumlah anak tangga tangga yang ada dipertahankan.
 */
import type { RabSiteModel, RabStair, RabStairSegment } from '@/types/rab';
import { pointInPoly, type Pt } from './rabGeom';
import { floorKey, floorsOf, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { floorBases } from './rabElevation';
import { autoSegments, stairGeometry, type StairPreset } from './rabStairs';
import { voidWorld } from './rabRoomExtras';

export interface VoidTarget {
  key: string;
  label: string;
  poly: Pt[];
}

const r2 = (v: number) => Math.round(v * 100) / 100;
// Tanpa impor rabStore (Dexie) supaya modul ini tetap murni.
const rabUid = () => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `st${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);

/** Lantai tepat di atas `floor` (null bila tidak ada). */
export function floorAbove(site: RabSiteModel, floor: number): number | null {
  return floorsOf(site).find((f) => f > floor) ?? null;
}

/** Tinggi lantai ke lantai dari elevasi lantai (dinding + balok + dak), fallback `fallback`. */
export function floorToFloor(site: RabSiteModel, floor: number, fallback: number): number {
  const up = floorAbove(site, floor);
  if (up == null) return fallback;
  const b = floorBases(site);
  const h = (b.get(up) ?? 0) - (b.get(floor) ?? 0);
  return h > 0.5 ? r2(h) : fallback;
}

/** Void biasa (bukan kuda-kuda / manhole) di ruangan lantai atas, koordinat dunia. */
export function upperVoids(site: RabSiteModel, floor: number, pos: Map<string, Rect> = layoutSite(site)): VoidTarget[] {
  const up = floorAbove(site, floor);
  if (up == null) return [];
  const out: VoidTarget[] = [];
  for (const r of site.rooms) {
    if (floorKey(r) !== up || r.view_hidden) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    (r.voids || []).forEach((v, i) => {
      if (v.kind || v.pts.length < 3) return;
      const poly = voidWorld(v, rc).map((q) => [q.x, q.y] as Pt);
      const xs = poly.map((q) => q[0]);
      const ys = poly.map((q) => q[1]);
      const w = Math.max(...xs) - Math.min(...xs);
      const l = Math.max(...ys) - Math.min(...ys);
      const fm = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
      out.push({ key: `${r.id}:${v.id}`, label: `${r.name} · void ${i + 1} (${fm(r2(w))} × ${fm(r2(l))} m)`, poly });
    });
  }
  return out;
}

export type AutoShape = 'AUTO' | StairPreset;

const mirror = (segs: RabStairSegment[]): RabStairSegment[] => segs.map((s) => (s.turn ? { ...s, turn: -s.turn } : { ...s }));

interface Cand {
  st: RabStair;
  score: number;
}

/** Ujung atas (titik terakhir garis jalan) & arah naik terakhir (derajat) di koordinat lokal (x = y = rot = 0). */
function endOf(st: RabStair): { E: Pt; h: number } | null {
  const g = stairGeometry({ ...st, x: 0, y: 0, rot: 0 });
  const w = g.walk;
  if (w.length < 2) return null;
  const a = w[w.length - 2];
  const b = w[w.length - 1];
  return { E: b, h: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
}

/**
 * Pasang tangga ke void: dicoba tiap tepi void × tiap bentuk (dan cerminannya); skor terkecil menang.
 * Skor: jarak titik naik ke titik awal pilihan user, + tapak di luar ruangan lantai bawah, + anak tangga atas
 * yang tidak berada di bawah void (ruang kepala), + sedikit bobot untuk bentuk yang lebih rumit.
 */
export function fitStairToVoid(
  base: RabStair,
  target: Pt[],
  opts: { shapes: (RabStairSegment[] | null)[]; start?: Pt | null; lower: Pt[][]; keepWidth?: boolean },
): RabStair | null {
  if (target.length < 3) return null;
  const cands: Cand[] = [];
  const W0 = Number(base.width) || 1;
  for (let i = 0; i < target.length; i++) {
    const A = target[i];
    const B = target[(i + 1) % target.length];
    const Le = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (Le < 0.5) continue;
    const e: Pt = [(B[0] - A[0]) / Le, (B[1] - A[1]) / Le];
    let n: Pt = [-e[1], e[0]];
    const mid: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    if (pointInPoly(target, mid[0] + n[0] * 0.02, mid[1] + n[1] * 0.02)) n = [-n[0], -n[1]];
    const W = opts.keepWidth ? W0 : Math.min(W0, Le);
    const dDeg = (Math.atan2(n[1], n[0]) * 180) / Math.PI;
    const along = (s: number) => Math.min(Math.max(s, W / 2), Le - W / 2);
    const sPos = new Set<number>([r2(along(Le / 2)), r2(along(W / 2)), r2(along(Le - W / 2))]);
    opts.shapes.forEach((segs0, si) => {
      const variants = segs0 ? (segs0.some((s) => s.turn) ? [segs0, mirror(segs0)] : [segs0]) : [null];
      for (const segs of variants) {
        const probe: RabStair = { ...base, width: W, ...(segs ? { segments: segs } : {}) };
        const end = endOf(probe);
        if (!end) continue;
        const rot = (((dDeg - end.h) % 360) + 360) % 360;
        const rr = (rot * Math.PI) / 180;
        const RE: Pt = [end.E[0] * Math.cos(rr) - end.E[1] * Math.sin(rr), end.E[0] * Math.sin(rr) + end.E[1] * Math.cos(rr)];
        for (const s of sPos) {
          const Ee: Pt = [A[0] + e[0] * s, A[1] + e[1] * s];
          const st: RabStair = { ...probe, x: r2(Ee[0] - RE[0]), y: r2(Ee[1] - RE[1]), rot: Math.round(rot * 10) / 10 };
          const g = stairGeometry(st);
          let score = si * 0.3;
          if (opts.start) score += 2 * Math.hypot(st.x - opts.start[0], st.y - opts.start[1]);
          if (opts.lower.length) {
            const pts = g.footprint.flat();
            const out = pts.filter((q) => !opts.lower.some((pl) => pointInPoly(pl, q[0], q[1]))).length;
            score += (out / Math.max(1, pts.length)) * 10;
          }
          const half = Math.floor(g.pieces.length / 2);
          g.pieces.forEach((p, k) => {
            if (k < half) return;
            const c = p.poly.reduce((a, q) => [a[0] + q[0] / p.poly.length, a[1] + q[1] / p.poly.length] as Pt, [0, 0] as Pt);
            if (!pointInPoly(target, c[0], c[1])) score += 0.6;
          });
          cands.push({ st, score });
        }
      }
    });
  }
  if (!cands.length) return null;
  cands.sort((a, b) => a.score - b.score);
  return cands[0].st;
}

const PRESETS: StairPreset[] = ['LURUS', 'L_BORDES', 'L_WINDER', 'U_BORDES'];

/** Poligon ruangan di lantai `floor` (untuk skor tapak). */
function floorPolys(site: RabSiteModel, floor: number, pos: Map<string, Rect>): Pt[][] {
  return site.rooms
    .filter((r) => floorKey(r) === floor && pos.has(r.id))
    .map((r) => roomPolyOf(r, pos.get(r.id)!));
}

/** Buat tangga baru otomatis ke void `voidKey`. Kembalikan site baru + id tangga, atau null bila gagal. */
export function createAutoStair(
  site: RabSiteModel,
  floor: number,
  voidKey: string,
  shape: AutoShape,
  start: Pt | null,
  fallbackH: number,
): { site: RabSiteModel; id: string } | null {
  const pos = layoutSite(site);
  const tv = upperVoids(site, floor, pos).find((v) => v.key === voidKey);
  if (!tv) return null;
  const height = floorToFloor(site, floor, fallbackH);
  const width = 1;
  const presets = shape === 'AUTO' ? PRESETS : [shape];
  const base: RabStair = {
    id: rabUid(),
    name: `Tangga ${(site.stairs || []).length + 1}`,
    floor,
    kind: 'LURUS',
    x: 0,
    y: 0,
    rot: 0,
    height,
    width,
  };
  const st = fitStairToVoid(base, tv.poly, { shapes: presets.map((p) => autoSegments(height, width, p)), start, lower: floorPolys(site, floor, pos) });
  if (!st) return null;
  return { site: { ...site, stairs: [...(site.stairs || []), st] }, id: st.id };
}

/** Void lantai atas yang paling dekat dengan ujung atas tangga. */
export function nearestVoid(site: RabSiteModel, st: RabStair, pos: Map<string, Rect> = layoutSite(site)): VoidTarget | null {
  const g = stairGeometry(st);
  const E = g.walk[g.walk.length - 1];
  if (!E) return null;
  let best: VoidTarget | null = null;
  let bd = Infinity;
  for (const v of upperVoids(site, st.floor ?? 1, pos)) {
    for (let i = 0; i < v.poly.length; i++) {
      const A = v.poly[i];
      const B = v.poly[(i + 1) % v.poly.length];
      const L2 = (B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((E[0] - A[0]) * (B[0] - A[0]) + (E[1] - A[1]) * (B[1] - A[1])) / L2));
      const d = Math.hypot(E[0] - A[0] - t * (B[0] - A[0]), E[1] - A[1] - t * (B[1] - A[1]));
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
  }
  return best;
}

/** Tempel ujung atas tangga yang ada ke pinggir void lantai atas (bentuk & jumlah anak tangga tetap). */
export function attachStairToVoid(site: RabSiteModel, id: string): RabSiteModel | null {
  const st = (site.stairs || []).find((s) => s.id === id);
  if (!st || st.kind !== 'LURUS') return null;
  const pos = layoutSite(site);
  const tv = nearestVoid(site, st, pos);
  if (!tv) return null;
  const fit = fitStairToVoid(st, tv.poly, { shapes: [st.segments || []], start: [Number(st.x) || 0, Number(st.y) || 0], lower: [], keepWidth: true });
  if (!fit) return null;
  return { ...site, stairs: (site.stairs || []).map((s) => (s.id === id ? { ...s, x: fit.x, y: fit.y, rot: fit.rot, segments: fit.segments } : s)) };
}
