/** 27 Des: angka denah untuk Kalkulator Editor DWG: ruangan, sisi, dinding tambahan, dan tanah di bawah kursor. */
import type { RabSiteModel } from '@/types/rab';
import { distToSeg, pointInPoly, polyArea, type Pt } from './rabGeom';
import { extraWallSegs } from './rabExtraWall';
import { floorKey, layoutSite, roomPolyOf } from './rabPlan';
import { plotAngle, plotsOn } from './rabPlot';
import { roomInfo } from './rabRoomInfo';
import { roomSideLabels, sideName } from './rabRoomShape';
import { roomQty } from './rabRooms';
import type { CalcVal } from './rabCalcu';

export type PickMode = 'LANTAI' | 'KOTOR' | 'KELILING' | 'SISI' | 'BATA' | 'CAT' | 'SUDUT';
export const PICK_LABEL: Record<Exclude<PickMode, 'SUDUT'>, string> = { LANTAI: 'Luas bersih', KOTOR: 'Luas kotor', KELILING: 'Keliling', SISI: 'Panjang sisi', BATA: 'Dinding bata', CAT: 'Dinding cat' };
export const PICK_HINT: Record<PickMode, string> = {
  LANTAI: 'ruangan atau tanah untuk mengambil luasnya',
  KOTOR: 'ruangan atau tanah untuk mengambil luas sampai garis sisinya',
  KELILING: 'ruangan atau tanah untuk mengambil kelilingnya',
  SISI: 'sisi ruangan, dinding, atau sisi tanah',
  BATA: 'ruangan untuk mengambil luas pasangan dindingnya',
  CAT: 'ruangan untuk mengambil luas dinding yang dicat',
  SUDUT: 'dua garis: sisi ruangan, dinding, atau sisi tanah',
};

export interface PickArea {
  id: string;
  name: string;
  poly: Pt[];
  plot: boolean;
}
export interface PickLine {
  id: string;
  /** Pemilik garis & nomor sisinya, untuk mengenali dua sisi yang bertemu di satu sudut. */
  own: string;
  i: number;
  poly: Pt[] | null;
  name: string;
  a: Pt;
  b: Pt;
}
export interface PickHit {
  /** Kunci objek + jenis angkanya. */
  id: string;
  label: string;
  val: CalcVal;
  pts: Pt[];
  closed: boolean;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const len = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function pickTargets(site: RabSiteModel, floor: number, hidden: Set<string>): { areas: PickArea[]; lines: PickLine[] } {
  const pos = layoutSite(site);
  const areas: PickArea[] = [];
  const lines: PickLine[] = [];
  const ring = (own: string, name: string, poly: Pt[], label: (i: number) => string) =>
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      if (len(a, b) > 0.01) lines.push({ id: `${own}|${i}`, own, i, poly, name: `${name} ${label(i)}`, a, b });
    });
  for (const r of site.rooms) {
    const rc = floorKey(r) === floor && !r.view_hidden && !hidden.has(r.id) ? pos.get(r.id) : undefined;
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    areas.push({ id: r.id, name: r.name, poly, plot: false });
    const sides = roomSideLabels(r, site);
    ring(r.id, r.name, poly, (i) => sides[i] ?? sideName(i, poly.length));
    extraWallSegs(r, poly).forEach((s) => lines.push({ id: `${r.id}|${s.w.id}|${s.i}`, own: `${r.id}|${s.w.id}`, i: s.i, poly: null, name: `${r.name} dinding tambahan`, a: s.A, b: s.B }));
  }
  for (const p of plotsOn(site, floor)) {
    areas.push({ id: p.id, name: p.name, poly: p.pts, plot: true });
    ring(p.id, p.name, p.pts, (i) => sideName(i, p.pts.length));
  }
  return { areas, lines };
}

/** Bidang di titik ini: ruangan menang atas tanah, lalu yang paling kecil (ruangan di dalam ruangan). */
export const areaAt = (areas: PickArea[], [x, y]: Pt, plots = true): PickArea | null =>
  areas.filter((q) => (plots || !q.plot) && pointInPoly(q.poly, x, y)).sort((a, b) => Number(a.plot) - Number(b.plot) || polyArea(a.poly) - polyArea(b.poly))[0] ?? null;

/** Garis terdekat; di dinding bersama, garis milik ruangan tempat kursor berada yang dipakai. */
export function lineAt(lines: PickLine[], p: Pt, reach: number): PickLine | null {
  let best: PickLine | null = null;
  let bd = Infinity;
  for (const l of lines) {
    const d = distToSeg(p, l.a, l.b);
    if (d > reach) continue;
    const s = d - (l.poly && pointInPoly(l.poly, p[0], p[1]) ? 0.02 : 0);
    if (s < bd) [best, bd] = [l, s];
  }
  return best;
}

export function areaHit(site: RabSiteModel, q: PickArea, mode: Exclude<PickMode, 'SISI' | 'SUDUT'>): PickHit | null {
  const out = (label: string, v: number, d: number): PickHit => ({ id: `${mode}|${q.id}`, label: `${q.name} ${label}`, val: { v: d === 1 ? r3(v) : r2(v), d }, pts: q.poly, closed: true });
  if (mode === 'KELILING') return out('keliling', q.poly.reduce((a, p, i) => a + len(p, q.poly[(i + 1) % q.poly.length]), 0), 1);
  const room = q.plot ? undefined : site.rooms.find((r) => r.id === q.id);
  if (!room) return mode === 'LANTAI' || mode === 'KOTOR' ? out('luas', polyArea(q.poly), 2) : null;
  if (mode === 'KOTOR') return out('luas kotor', polyArea(q.poly), 2);
  if (mode === 'LANTAI') return out('luas', roomInfo(site, room).luasBersih || polyArea(q.poly), 2);
  const n = roomQty(room, site);
  return mode === 'BATA' ? out('dinding bata', n.BATA, 2) : out('dinding cat', n.CAT, 2);
}

export const lineHit = (l: PickLine): PickHit => ({ id: `SISI|${l.id}`, label: l.name, val: { v: r3(len(l.a, l.b)), d: 1 }, pts: [l.a, l.b], closed: false });

export interface AngleHit {
  one: PickLine;
  two: PickLine;
  /** Sudut di antara kedua garis (derajat). */
  deg: number;
  /** Titik sudutnya bila kedua garis bertemu di satu titik. */
  at: Pt | null;
}
export function angleOf(one: PickLine, two: PickLine): AngleHit {
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const N = one.poly?.length ?? 0;
  if (one.poly && one.own === two.own) {
    // Dua sisi berurutan: sudut dalamnya, bisa lebih dari 180° di lekukan.
    if ((one.i + 1) % N === two.i) return { one, two, deg: plotAngle(one.poly, two.i), at: two.a };
    if ((two.i + 1) % N === one.i) return { one, two, deg: plotAngle(one.poly, one.i), at: one.a };
  }
  for (const [p, q] of [[one.a, one.b], [one.b, one.a]] as [Pt, Pt][])
    for (const [s, t] of [[two.a, two.b], [two.b, two.a]] as [Pt, Pt][])
      if (len(p, s) < 0.02) {
        const c = ((q[0] - p[0]) * (t[0] - s[0]) + (q[1] - p[1]) * (t[1] - s[1])) / (len(p, q) * len(s, t));
        return { one, two, deg: r1((Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI), at: p };
      }
  const c = Math.abs((one.b[0] - one.a[0]) * (two.b[0] - two.a[0]) + (one.b[1] - one.a[1]) * (two.b[1] - two.a[1])) / (len(one.a, one.b) * len(two.a, two.b));
  return { one, two, deg: r1((Math.acos(Math.min(1, c)) * 180) / Math.PI), at: null };
}
