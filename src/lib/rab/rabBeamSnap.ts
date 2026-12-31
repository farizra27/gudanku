/**
 * Revisi 15 Des: tahan Shift saat meletakkan ujung kedua balok (induk/anak/ring) → arah balok dikunci ke kelipatan 45°
 * (0°, 45°, 90°, 135°, …) dari titik awal, dan ujungnya menempel ke as dinding/balok yang dilintasi (mis. balok
 * melintang di antara dua balok sejajar jadi siku 90°).
 */
import type { RabSiteModel } from '@/types/rab';
import { layoutSite, frameLines } from './rabPlan';
import { linePoint, type Pt } from './rabGeom';

export function snapAngleStep(from: Pt, p: Pt, step = 45): { u: Pt; deg: number; t: number } {
  const raw = (Math.atan2(p[1] - from[1], p[0] - from[0]) * 180) / Math.PI;
  const deg = ((Math.round(raw / step) * step) % 360 + 360) % 360;
  const a = (deg * Math.PI) / 180;
  const u: Pt = [Math.round(Math.cos(a) * 1e9) / 1e9, Math.round(Math.sin(a) * 1e9) / 1e9];
  const t = (p[0] - from[0]) * u[0] + (p[1] - from[1]) * u[1];
  return { u, deg, t };
}

/** Segmen acuan: as dinding `floor` + balok manual milik `beamFloor`. */
function refSegments(site: RabSiteModel, floor: number, beamFloor = floor, pos = layoutSite(site)): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  for (const w of frameLines(site, floor, pos)) {
    const ang = w.ang ?? (w.o === 'V' ? 90 : 0);
    out.push([linePoint(w.o, w.c, w.a, ang), linePoint(w.o, w.c, w.b, ang)]);
  }
  for (const b of site.beams_added || []) {
    if (b.floor !== beamFloor) continue;
    out.push([[b.x1, b.y1], [b.x2, b.y2]]);
  }
  return out;
}

/** Ujung kedua balok dengan kunci sudut. Menempel ke perpotongan terdekat (≤ tol m) dengan dinding/balok; selain itu grid 5 cm sepanjang arah. */
export function beamAngleEnd(site: RabSiteModel, floor: number, from: Pt, p: Pt, beamFloor = floor, tol = 0.5): { q: Pt; deg: number } {
  const { u, deg, t } = snapAngleStep(from, p);
  let best: { q: Pt; d: number } | null = null;
  for (const [A, B] of refSegments(site, floor, beamFloor)) {
    const ex = B[0] - A[0];
    const ey = B[1] - A[1];
    const den = u[0] * ey - u[1] * ex;
    if (Math.abs(den) < 1e-9) continue; // sejajar
    const wx = A[0] - from[0];
    const wy = A[1] - from[1];
    const s = (wx * ey - wy * ex) / den; // jarak sepanjang arah balok
    const k = (wx * u[1] - wy * u[0]) / den; // posisi di segmen (0..1)
    if (s < 0.05 || k < -1e-6 || k > 1 + 1e-6) continue;
    const d = Math.abs(s - t);
    if (d <= tol && (!best || d < best.d)) best = { q: [from[0] + u[0] * s, from[1] + u[1] * s], d };
  }
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  if (best) return { q: [r3(best.q[0]), r3(best.q[1])], deg };
  const tt = Math.max(0.05, Math.round(t * 20) / 20);
  return { q: [r3(from[0] + u[0] * tt), r3(from[1] + u[1] * tt)], deg };
}

/**
 * QA 18 Des: mode "Buat Secara Bebas" — ujung balok tidak menempel ke kolom, hanya ke sesama balok
 * (ujung balok manual lain, lalu titik terdekat di balok manual / balok di as dinding). Selain itu grid 5 cm.
 */
export function beamFreeSnap(site: RabSiteModel, floor: number, p: Pt, excludeId?: string, beamFloor = floor, tolEnd = 0.3, tolLine = 0.2): Pt {
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  let best: { q: Pt; d: number } | null = null;
  for (const b of site.beams_added || []) {
    if (b.floor !== beamFloor || b.id === excludeId) continue;
    for (const q of [[b.x1, b.y1], [b.x2, b.y2]] as Pt[]) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d <= tolEnd && (!best || d < best.d)) best = { q, d };
    }
  }
  if (best) return [r3(best.q[0]), r3(best.q[1])];
  const segs = refSegments(site, floor, beamFloor);
  const own = (site.beams_added || []).find((b) => b.id === excludeId);
  for (const [A, B] of segs) {
    if (own && ((A[0] === own.x1 && A[1] === own.y1 && B[0] === own.x2 && B[1] === own.y2) || (A[0] === own.x2 && A[1] === own.y2 && B[0] === own.x1 && B[1] === own.y1))) continue;
    const dx = B[0] - A[0];
    const dy = B[1] - A[1];
    const L2 = dx * dx + dy * dy;
    if (L2 < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / L2));
    const q: Pt = [A[0] + dx * t, A[1] + dy * t];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d <= tolLine && (!best || d < best.d)) best = { q, d };
  }
  if (best) return [r3(best.q[0]), r3(best.q[1])];
  return [r3(Math.round(p[0] * 20) / 20), r3(Math.round(p[1] * 20) / 20)];
}
