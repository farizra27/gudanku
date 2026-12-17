/**
 * Revisi 17 Des: jalan di sisi kavling + kelandaian memanjang.
 * Koordinat denah (m, y ke bawah). Elevasi (m) relatif muka tanah di tengah bangunan (= z 0 di Mode 3D).
 */
import type { RabRoad, RabSiteModel } from '@/types/rab';
import type { Pt } from './rabGeom';
import { layoutSite, type Prim, type Rect } from './rabPlan';
import { buildingCenter, fmtElev, groundAt } from './rabElevation';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);

export const ROAD_SIDE_LABEL: Record<RabRoad['side'], string> = { DEPAN: 'Depan', KANAN: 'Kanan', BELAKANG: 'Belakang', KIRI: 'Kiri' };

export interface RoadGeom {
  /** Sudut jalan: [awal-dekat, akhir-dekat, akhir-jauh, awal-jauh] (dekat = sisi bangunan). */
  poly: Pt[];
  /** Elevasi di tiap sudut poly (m). */
  z: number[];
  /** Arah memanjang (awal → akhir), true = mendatar di denah (sumbu x). */
  horiz: boolean;
  width: number;
  length: number;
  slope: number;
  zMid: number;
  /** Garis tengah awal → akhir. */
  a: Pt;
  b: Pt;
}

function bbox(site: RabSiteModel, pos: Map<string, Rect>): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    x0 = Math.min(x0, rc.x);
    y0 = Math.min(y0, rc.y);
    x1 = Math.max(x1, rc.x + rc.w);
    y1 = Math.max(y1, rc.y + rc.h);
  }
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : null;
}

export function roadGeom(site: RabSiteModel, pos: Map<string, Rect> = layoutSite(site)): RoadGeom | null {
  const rd = site.road;
  if (!rd) return null;
  const bb = bbox(site, pos);
  if (!bb) return null;
  const W = Math.max(1, num(rd.width, 5));
  const gap = Math.max(0, num(rd.gap, 2));
  const ext = gap + W + 2;
  const horiz = rd.side === 'DEPAN' || rd.side === 'BELAKANG';
  let a: Pt, b: Pt, near: number, far: number;
  if (horiz) {
    near = rd.side === 'DEPAN' ? bb.y1 + gap : bb.y0 - gap;
    far = rd.side === 'DEPAN' ? near + W : near - W;
    a = [bb.x0 - ext, (near + far) / 2];
    b = [bb.x1 + ext, (near + far) / 2];
  } else {
    near = rd.side === 'KANAN' ? bb.x1 + gap : bb.x0 - gap;
    far = rd.side === 'KANAN' ? near + W : near - W;
    a = [(near + far) / 2, bb.y0 - ext];
    b = [(near + far) / 2, bb.y1 + ext];
  }
  const poly: Pt[] = horiz
    ? [
        [a[0], near],
        [b[0], near],
        [b[0], far],
        [a[0], far],
      ]
    : [
        [near, a[1]],
        [near, b[1]],
        [far, b[1]],
        [far, a[1]],
      ];
  const length = horiz ? b[0] - a[0] : b[1] - a[1];
  const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const zMid = rd.elev_cm != null && Number.isFinite(Number(rd.elev_cm)) ? Number(rd.elev_cm) / 100 : groundAt(site, mid[0], mid[1], buildingCenter(site, pos));
  const slope = Math.max(0, num(rd.slope_pct, 0)) / 100;
  const sgn = rd.up === 'AWAL' ? -1 : 1;
  const zAt = (q: Pt) => r3(zMid + sgn * slope * ((horiz ? q[0] - mid[0] : q[1] - mid[1])));
  return { poly: poly.map((q) => [r3(q[0]), r3(q[1])] as Pt), z: poly.map(zAt), horiz, width: W, length, slope, zMid: r3(zMid), a, b };
}

/** Gambar denah jalan: tepi, marka tengah putus-putus, label + panah naik, elevasi di kedua ujung. */
export function roadPrims(site: RabSiteModel, pos?: Map<string, Rect>): Prim[] {
  const g = roadGeom(site, pos);
  if (!g) return [];
  const out: Prim[] = [];
  const L = (p: Pt, q: Pt, w?: number) => out.push({ k: 'L', layer: 'JALAN', x1: r3(p[0]), y1: r3(p[1]), x2: r3(q[0]), y2: r3(q[1]), ...(w ? { w } : {}) });
  const [p0, p1, p2, p3] = g.poly;
  L(p0, p1, 1.4);
  L(p3, p2, 1.4);
  // Marka tengah putus-putus 1 m / 1 m.
  const u: Pt = g.horiz ? [1, 0] : [0, 1];
  for (let s = 0.5; s + 1 <= g.length; s += 2) L([g.a[0] + u[0] * s, g.a[1] + u[1] * s], [g.a[0] + u[0] * (s + 1), g.a[1] + u[1] * (s + 1)], 0.6);
  const mid: Pt = [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2];
  const pct = (g.slope * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 });
  const up = site.road?.up === 'AWAL' ? -1 : 1;
  const rot = g.horiz ? 0 : 90;
  const off = g.width / 4;
  const tp: Pt = g.horiz ? [mid[0], mid[1] - off + 0.1] : [mid[0] + off - 0.1, mid[1]];
  out.push({ k: 'T', layer: 'JALAN', x: r3(tp[0]), y: r3(tp[1]), h: 0.3, rot, text: `JALAN · lebar ${g.width.toLocaleString('id-ID')} m${g.slope > 0 ? ` · kelandaian ${pct}%` : ''}` });
  if (g.slope > 0) {
    // Panah naik di bawah label.
    const c: Pt = g.horiz ? [mid[0], mid[1] + off] : [mid[0] - off, mid[1]];
    const d: Pt = [u[0] * up, u[1] * up];
    const A: Pt = [c[0] - d[0] * 1.2, c[1] - d[1] * 1.2];
    const B: Pt = [c[0] + d[0] * 1.2, c[1] + d[1] * 1.2];
    L(A, B);
    const n: Pt = [-d[1], d[0]];
    L(B, [B[0] - d[0] * 0.35 + n[0] * 0.2, B[1] - d[1] * 0.35 + n[1] * 0.2]);
    L(B, [B[0] - d[0] * 0.35 - n[0] * 0.2, B[1] - d[1] * 0.35 - n[1] * 0.2]);
    out.push({ k: 'T', layer: 'JALAN', x: r3(B[0] + d[0] * 0.3 + (g.horiz ? 0 : 0.2)), y: r3(B[1] + d[1] * 0.3 + (g.horiz ? 0.1 : 0)), h: 0.2, rot, text: 'naik' });
  }
  // Elevasi ujung jalan.
  const zA = (g.z[0] + g.z[3]) / 2;
  const zB = (g.z[1] + g.z[2]) / 2;
  const pv: Pt = g.horiz ? [0, -off + 0.1] : [off - 0.1, 0];
  const ea: Pt = [g.a[0] + u[0] * 1.2 + pv[0], g.a[1] + u[1] * 1.2 + pv[1]];
  const eb: Pt = [g.b[0] - u[0] * 1.2 + pv[0], g.b[1] - u[1] * 1.2 + pv[1]];
  out.push({ k: 'T', layer: 'JALAN', x: r3(ea[0]), y: r3(ea[1]), h: 0.2, rot, text: `EL ${fmtElev(zA)}` });
  out.push({ k: 'T', layer: 'JALAN', x: r3(eb[0]), y: r3(eb[1]), h: 0.2, rot, text: `EL ${fmtElev(zB)}` });
  return out;
}
