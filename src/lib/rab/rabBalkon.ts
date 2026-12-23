/**
 * DWG Notulen 01 Balkon: balkon N sisi yang menempel ke dinding ruangan.
 * Sisi menempel mengikuti dinding ruangan (juga ruangan miring / tidak simetris); titik luar bebas.
 * Default struktur balkon: hanya balok induk (di sisi bebas) dan dak lantai; tanpa sloof, kolom opsional.
 * Balkon lama (tanpa `attach`) tidak disentuh: tetap kotak x/y/w/h.
 */
import type { RabArea, RabSiteModel } from '@/types/rab';
import { layoutSite, roomPolyOf } from './rabPlan';
import type { Prim } from './rabPlan';
import { polyArea, type Pt } from './rabGeom';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;

export const isAttachedBalkon = (a: RabArea): boolean => a.kind === 'BALKON' && !!a.attach;

export function defaultOuter(depth: number): { u: number; v: number }[] {
  return [
    { u: 1, v: depth },
    { u: 0, v: depth },
  ];
}

/** Poligon dunia balkon: titik 0-1 = sisi menempel di dinding, sisanya titik luar. Null bila ruangan tidak ditemukan. */
export function balkonPoly(site: RabSiteModel, a: RabArea, pos = layoutSite(site)): Pt[] | null {
  const at = a.attach;
  if (!at) return null;
  const room = site.rooms.find((r) => r.id === at.room_id);
  const rc = room ? pos.get(room.id) : null;
  if (!room || !rc) return null;
  const poly = roomPolyOf(room, rc);
  const n = poly.length;
  const P = poly[((at.side % n) + n) % n];
  const Q = poly[(((at.side % n) + n) % n + 1) % n];
  const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
  if (L < 1e-6) return null;
  const t: Pt = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L];
  let nrm: Pt = [-t[1], t[0]];
  const c: Pt = [poly.reduce((s, q) => s + q[0], 0) / n, poly.reduce((s, q) => s + q[1], 0) / n];
  const mid: Pt = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
  if ((mid[0] - c[0]) * nrm[0] + (mid[1] - c[1]) * nrm[1] < 0) nrm = [-nrm[0], -nrm[1]];
  const f = Math.max(0, Math.min(1, at.from ?? 0));
  const g = Math.max(f, Math.min(1, at.to ?? 1));
  const A: Pt = [P[0] + t[0] * L * f, P[1] + t[1] * L * f];
  const B: Pt = [P[0] + t[0] * L * g, P[1] + t[1] * L * g];
  const Lw = L * (g - f);
  const outer = a.outer && a.outer.length >= 1 ? a.outer : defaultOuter(Math.max(0.3, Number(at.depth) || 1.2));
  const pts: Pt[] = [A, B, ...outer.map((o) => [A[0] + t[0] * o.u * Lw + nrm[0] * o.v, A[1] + t[1] * o.u * Lw + nrm[1] * o.v] as Pt)];
  return pts.map((q) => [r3(q[0]), r3(q[1])] as Pt);
}

export function balkonArea(site: RabSiteModel, a: RabArea, pos?: ReturnType<typeof layoutSite>): number {
  const p = balkonPoly(site, a, pos);
  return p ? r2(polyArea(p)) : 0;
}

/** Sisi bebas (tanpa dinding): semua sisi kecuali sisi 0 (menempel). */
export function balkonFreeEdges(poly: Pt[]): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  for (let i = 1; i < poly.length; i++) out.push([poly[i], poly[(i + 1) % poly.length]]);
  return out;
}

export function balkonFreeLength(poly: Pt[]): number {
  return balkonFreeEdges(poly).reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
}

/** Totals semua balkon menempel (m, m2). */
export function balkonTotals(site: RabSiteModel): { n: number; area: number; beamM: number } {
  const pos = layoutSite(site);
  let area = 0;
  let beamM = 0;
  let n = 0;
  for (const a of site.areas || []) {
    if (!isAttachedBalkon(a)) continue;
    const p = balkonPoly(site, a, pos);
    if (!p) continue;
    n++;
    area += polyArea(p);
    beamM += balkonFreeLength(p);
  }
  return { n, area: r2(area), beamM: r2(beamM) };
}

/** Gambar garis balkon + label (layer AREA) dan balok induk (layer RING) di sisi bebas. */
export function balkonPrims(site: RabSiteModel, a: RabArea, pos?: ReturnType<typeof layoutSite>): { prims: Prim[]; pts: Pt[] } | null {
  const p = balkonPoly(site, a, pos);
  if (!p) return null;
  const prims: Prim[] = [];
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    prims.push({ k: 'L', layer: 'AREA', x1: p[i][0], y1: p[i][1], x2: q[0], y2: q[1] });
  }
  const cx = p.reduce((s, q) => s + q[0], 0) / p.length;
  const cy = p.reduce((s, q) => s + q[1], 0) / p.length;
  prims.push({ k: 'T', layer: 'TEKS', nm: 1, x: r3(cx), y: r3(cy - 0.1), h: 0.2, text: a.name || 'Balkon' });
  prims.push({ k: 'T', layer: 'TEKS', nm: 1, x: r3(cx), y: r3(cy + 0.2), h: 0.14, text: `${r2(polyArea(p))} m² \u00b7 ${p.length} sisi` });
  return { prims, pts: p };
}

/** Balok induk balkon (pita selebar balok) di sisi bebas, untuk filter Ring balok atap. */
export function balkonBeamPrims(site: RabSiteModel, floor: number, width: number, layer: 'BALOK' | 'RING' = 'RING'): Prim[] {
  const pos = layoutSite(site);
  const out: Prim[] = [];
  for (const a of site.areas || []) {
    if (!isAttachedBalkon(a) || (a.floor ?? 1) !== floor) continue;
    const p = balkonPoly(site, a, pos);
    if (!p) continue;
    for (const [s, e] of balkonFreeEdges(p)) {
      const L = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1;
      const nx = (-(e[1] - s[1]) / L) * (width / 2);
      const ny = ((e[0] - s[0]) / L) * (width / 2);
      out.push({ k: 'L', layer, x1: r3(s[0] + nx), y1: r3(s[1] + ny), x2: r3(e[0] + nx), y2: r3(e[1] + ny) });
      out.push({ k: 'L', layer, x1: r3(s[0] - nx), y1: r3(s[1] - ny), x2: r3(e[0] - nx), y2: r3(e[1] - ny) });
    }
  }
  return out;
}
