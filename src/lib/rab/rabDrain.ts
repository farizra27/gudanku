/**
 * Kemiringan lantai ke floor drain: tepi ruangan tetap setinggi keramik jadi, lantainya turun dari semua sisi ke floor drain.
 * Beberapa floor drain = tiap bagian lantai turun ke floor drain terdekat. Yang miring pasangan lantainya, bukan daknya.
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { pointInPoly, type Pt } from './rabGeom';
import { clipHalf } from './rabClip';

export const DRAIN_PCT = 1;
/** Pasangan lantai paling tipis di floor drain (m). */
const MIN_T = 0.015;

export interface DrainFacet {
  tri: [Pt, Pt, Pt];
  /** Selisih tinggi di tiap sudut (m, ≤ 0). */
  dz: [number, number, number];
}
export interface DrainFloor {
  facets: DrainFacet[];
  drains: { at: Pt; drop: number; far: number }[];
  /** Turunan dibatasi tebal pasangan lantai (m yang dibutuhkan). */
  need?: number;
  /** Ada tepi ruangan yang tidak terlihat dari floor drain-nya (ruangan bentuk L). */
  blocked?: boolean;
}

const area2 = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Floor drain di dalam ruangan (m). */
export function drainsIn(site: Pick<RabSiteModel, 'plumbing'>, r: Pick<RabRoom, 'floor'>, poly: Pt[]) {
  return (site.plumbing?.points || []).filter((p) => p.kind === 'FLOOR_DRAIN' && p.floor === (r.floor ?? 1) && pointInPoly(poly, p.x, p.y));
}

export function drainFloor(site: Pick<RabSiteModel, 'plumbing'>, r: Pick<RabRoom, 'floor' | 'floor_finish'>, poly: Pt[], fin: number): DrainFloor | null {
  const pct = Number(r.floor_finish?.drain_pct) || 0;
  if (!(pct > 0) || !(fin > 0) || poly.length < 3) return null;
  const pts = drainsIn(site, r, poly).map((p): Pt => [p.x, p.y]);
  if (!pts.length) return null;
  const sign = Math.sign(poly.reduce((a, p, i) => a + p[0] * poly[(i + 1) % poly.length][1] - p[1] * poly[(i + 1) % poly.length][0], 0)) || 1;
  const out: DrainFloor = { facets: [], drains: [] };
  const max = Math.max(0, fin - MIN_T);
  for (const D of pts) {
    let cell = poly;
    for (const E of pts) if (E !== D && Math.hypot(E[0] - D[0], E[1] - D[1]) > 0.01) cell = clipHalf(cell, (q) => (q[0] - E[0]) ** 2 + (q[1] - E[1]) ** 2 - (q[0] - D[0]) ** 2 - (q[1] - D[1]) ** 2);
    if (cell.length < 3) continue;
    const far = Math.max(...cell.map((q) => Math.hypot(q[0] - D[0], q[1] - D[1])));
    const want = (far * pct) / 100;
    if (want > max + 1e-6) out.need = Math.max(out.need ?? 0, want + MIN_T);
    const drop = Math.min(max, want);
    out.drains.push({ at: D, drop, far });
    cell.forEach((a, i) => {
      const b = cell[(i + 1) % cell.length];
      const s = area2(D, a, b) * sign;
      if (s < -1e-4) out.blocked = true;
      if (s > 1e-5) out.facets.push({ tri: [D, a, b], dz: [-drop, 0, 0] });
    });
  }
  return out.blocked || !out.facets.length ? { ...out, facets: [] } : out;
}

/** Selisih tinggi lantai di titik (x, y) terhadap tepinya (m, ≤ 0). */
export function drainDz(d: DrainFloor, x: number, y: number): number {
  for (const { tri: [a, b, c], dz } of d.facets) {
    const t = area2(a, b, c);
    const [u, v, w] = [area2([x, y], b, c) / t, area2(a, [x, y], c) / t, area2(a, b, [x, y]) / t];
    if (u > -0.002 && v > -0.002 && w > -0.002) return u * dz[0] + v * dz[1] + w * dz[2];
  }
  return 0;
}
