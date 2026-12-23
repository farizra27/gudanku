import type { Pt } from './rabGeom';

/** Revisi 20 Des: potong poligon dengan setengah bidang f(q) ≥ 0 (Sutherland–Hodgman). */
export function clipHalf(poly: Pt[], f: (q: Pt) => number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i];
    const Q = poly[(i + 1) % poly.length];
    const a = f(P);
    const b = f(Q);
    if (a >= 0) out.push(P);
    if ((a >= 0) !== (b >= 0)) {
      const t = a / (a - b);
      out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]);
    }
  }
  return out;
}
