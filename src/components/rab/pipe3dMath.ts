/** Hitungan sinar kursor untuk menyeret pipa & alat pemipaan di 3D. */
import type { RabSiteModel } from '@/types/rab';
import { roomPolyOf, floorKey, type Rect } from '@/lib/rab/rabPlan';
import { pointInPoly, type Pt } from '@/lib/rab/rabGeom';
import { sideFrame } from '@/lib/rab/rabElec';
import type { V3 } from '@/lib/rab/rabPipeShift';

export type Ray = { o: V3; d: V3 };

/** Jarak di sepanjang garis P + t·v yang paling dekat dengan sinar kursor. */
export function onAxis(r: Ray, P: V3, v: V3): number | null {
  const L = Math.hypot(...r.d) || 1;
  const d = r.d.map((x) => x / L);
  const w = [P[0] - r.o[0], P[1] - r.o[1], P[2] - r.o[2]];
  const b = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
  if (1 - b * b < 0.02) return null;
  return (b * (d[0] * w[0] + d[1] * w[1] + d[2] * w[2]) - (v[0] * w[0] + v[1] * w[1] + v[2] * w[2])) / (1 - b * b);
}

/** Titik sinar di bidang mendatar setinggi z. */
export function onLevel(r: Ray, z: number): Pt | null {
  if (Math.abs(r.d[2]) < 1e-6) return null;
  const t = (z - r.o[2]) / r.d[2];
  return t > 0 && t < 300 ? [r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t] : null;
}

/** Titik sinar di bidang lewat P yang tegak lurus sumbu `ax`. */
export function onPlane(r: Ray, P: V3, ax: 0 | 1 | 2): V3 | null {
  if (Math.abs(r.d[ax]) / (Math.hypot(...r.d) || 1) < 0.08) return null;
  const t = (P[ax] - r.o[ax]) / r.d[ax];
  return t > 0 && t < 300 ? (r.o.map((o, i) => o + r.d[i] * t) as V3) : null;
}

export interface WallHit {
  room: string;
  side: number;
  off: number;
  /** Muka luar dinding. */
  out: boolean;
  p: Pt;
  z: number;
}
/** Muka dinding ruangan (yang menghadap kamera) yang terkena sinar: dinding ruangan tempat alatnya sekarang; alat di luar rumah memakai muka luar. */
export function onWall(site: RabSiteModel, floor: number, at: Pt, r: Ray, pos: Map<string, Rect>, base: number, H: number, k: number): WallHit | null {
  const rooms = site.rooms.filter((x) => floorKey(x) === floor && pos.has(x.id));
  const home = rooms.filter((x) => pointInPoly(roomPolyOf(x, pos.get(x.id)!), at[0], at[1]));
  const out = !home.length;
  let best: { t: number; h: WallHit } | null = null;
  for (const m of out ? rooms : home) {
    const poly = roomPolyOf(m, pos.get(m.id)!);
    m.sides.forEach((kind, i) => {
      const f = kind === 'TERBUKA' ? null : sideFrame(poly, i);
      if (!f) return;
      const n: Pt = out ? [-f.n[0], -f.n[1]] : f.n;
      const dn = r.d[0] * n[0] + r.d[1] * n[1];
      if (dn > -1e-4) return;
      const t = ((f.A[0] + n[0] * k - r.o[0]) * n[0] + (f.A[1] + n[1] * k - r.o[1]) * n[1]) / dn;
      const p: Pt = [r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t];
      const z = r.o[2] + r.d[2] * t - base;
      const off = (p[0] - f.A[0]) * f.d[0] + (p[1] - f.A[1]) * f.d[1];
      if (t <= 0 || off < 0 || off > f.len || z < 0 || z > H || (best && t >= best.t)) return;
      best = { t, h: { room: m.id, side: i, off, out, p, z } };
    });
  }
  return (best as { h: WallHit } | null)?.h ?? null;
}
