/**
 * Revisi 17 Des: edit titik & ruas pipa di kanvas, seperti titik dinding ruangan.
 * - Drag titik: titik lain di posisi yang sama (ruas naik/turun) ikut bergeser, elevasi tiap titik tetap.
 * - Tahan X + klik ruas = tambah titik (elevasi diinterpolasi); X + klik titik = hapus titik.
 * - Tahan X + klik kanan ruas = hapus ruas itu saja (pipa dipecah dua).
 */
import type { RabPlumbPipe } from '@/types/rab';
import type { Pt } from './rabGeom';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const same = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.005;
const zOf = (pp: RabPlumbPipe) => pp.pts.map((_, i) => Number(pp.z?.[i]) || 0);
const withZ = (pp: RabPlumbPipe, pts: [number, number][], z: number[]): RabPlumbPipe => {
  const next: RabPlumbPipe = { ...pp, pts };
  if (z.some((v) => v !== 0)) next.z = z;
  else delete next.z;
  return next;
};

/** Indeks titik yang bergerak bersama titik `idx` (rangkaian titik berurutan di posisi denah yang sama). */
export function pipeLinked(pp: RabPlumbPipe, idx: number): number[] {
  const out = [idx];
  for (let i = idx - 1; i >= 0 && same(pp.pts[i], pp.pts[idx]); i--) out.push(i);
  for (let i = idx + 1; i < pp.pts.length && same(pp.pts[i], pp.pts[idx]); i++) out.push(i);
  return out.sort((a, b) => a - b);
}

export function pipeMovePt(pp: RabPlumbPipe, idx: number, x: number, y: number): RabPlumbPipe {
  const ids = new Set(pipeLinked(pp, idx));
  return { ...pp, pts: pp.pts.map((q, i) => (ids.has(i) ? [r3(x), r3(y)] : q)) };
}

/** Ruas terdekat dari titik (x, y): indeks ruas (titik seg → seg+1), parameter t, dan jarak. */
export function pipeSegHit(pp: RabPlumbPipe, x: number, y: number): { seg: number; t: number; d: number } | null {
  let best: { seg: number; t: number; d: number } | null = null;
  for (let i = 0; i + 1 < pp.pts.length; i++) {
    const [ax, ay] = pp.pts[i];
    const [bx, by] = pp.pts[i + 1];
    const L2 = (bx - ax) ** 2 + (by - ay) ** 2;
    if (L2 < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2));
    const d = Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
    if (!best || d < best.d) best = { seg: i, t, d };
  }
  return best;
}

export function pipeInsertPt(pp: RabPlumbPipe, seg: number, t: number): RabPlumbPipe {
  const a = pp.pts[seg];
  const b = pp.pts[seg + 1];
  if (!a || !b) return pp;
  const z = zOf(pp);
  const q: [number, number] = [r3(a[0] + (b[0] - a[0]) * t), r3(a[1] + (b[1] - a[1]) * t)];
  const zq = Math.round(z[seg] + (z[seg + 1] - z[seg]) * t);
  return withZ(pp, [...pp.pts.slice(0, seg + 1), q, ...pp.pts.slice(seg + 1)], [...z.slice(0, seg + 1), zq, ...z.slice(seg + 1)]);
}

/** Hapus titik; null bila sisa < 2 titik (pipa dihapus). */
export function pipeDeletePt(pp: RabPlumbPipe, idx: number): RabPlumbPipe | null {
  if (pp.pts.length <= 2) return null;
  const z = zOf(pp);
  return withZ(pp, pp.pts.filter((_, i) => i !== idx), z.filter((_, i) => i !== idx));
}

/** Hapus satu ruas: pipa dipecah jadi 0–2 pipa (bagian < 2 titik dibuang). */
export function pipeDeleteSeg(pp: RabPlumbPipe, seg: number, newId: () => string): RabPlumbPipe[] {
  const z = zOf(pp);
  const out: RabPlumbPipe[] = [];
  const a = pp.pts.slice(0, seg + 1);
  const b = pp.pts.slice(seg + 1);
  if (a.length >= 2) out.push(withZ(pp, a, z.slice(0, seg + 1)));
  if (b.length >= 2) out.push(withZ({ ...pp, id: out.length ? newId() : pp.id }, b, z.slice(seg + 1)));
  return out;
}
