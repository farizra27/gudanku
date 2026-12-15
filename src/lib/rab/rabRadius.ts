/**
 * Revisi 14 Des: radius sudut ruangan/area 0–100% per titik sudut.
 *
 * Rumus (sudut dalam θ di titik P, sisi tetangga L1 & L2):
 *   t_maks = min(L1, L2) / 2            (panjang tangen maksimum: setengah sisi terpendek)
 *   t      = % × t_maks                 (jarak titik singgung dari P)
 *   r      = t × tan(θ / 2)             (jari-jari lengkung; θ = 90° → r = t)
 *   ΔLuas  = r × t − r² × (π − θ) / 2   (luas yang terpotong; sudut cekung menambah luas)
 *   ΔKeliling = r × (π − θ) − 2t        (busur menggantikan dua potong sisi)
 * Data lama tanpa radius tidak berubah.
 */
import type { RabRoom } from '@/types/rab';
import type { Pt } from './rabGeom';

export interface Fillet {
  idx: number;
  pct: number;
  P: Pt;
  T1: Pt;
  T2: Pt;
  C: Pt;
  r: number;
  t: number;
  /** Sudut dalam (radian). */
  theta: number;
  /** true = sudut cekung (busur keluar, luas bertambah). */
  reflex: boolean;
  dArea: number;
  dPerim: number;
}

function signedArea(poly: Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export const hasRadius = (r: Pick<RabRoom, 'corner_r'>) => !!r.corner_r && Object.values(r.corner_r).some((v) => Number(v) > 0);

/** Lengkung tiap sudut berradius pada poligon dunia ruangan (urutan titik = urutan poligon). */
export function roomFillets(room: Pick<RabRoom, 'corner_r'>, poly: Pt[]): Fillet[] {
  if (!hasRadius(room)) return [];
  const N = poly.length;
  const ccw = signedArea(poly) > 0;
  const out: Fillet[] = [];
  for (let i = 0; i < N; i++) {
    const pct = Math.max(0, Math.min(100, Number(room.corner_r?.[i]) || 0));
    if (!(pct > 0)) continue;
    const P = poly[i];
    const A = poly[(i - 1 + N) % N];
    const B = poly[(i + 1) % N];
    const L1 = Math.hypot(A[0] - P[0], A[1] - P[1]);
    const L2 = Math.hypot(B[0] - P[0], B[1] - P[1]);
    if (!(L1 > 0.01 && L2 > 0.01)) continue;
    const u1: Pt = [(A[0] - P[0]) / L1, (A[1] - P[1]) / L1];
    const u2: Pt = [(B[0] - P[0]) / L2, (B[1] - P[1]) / L2];
    const cos = Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1]));
    const theta = Math.acos(cos); // sudut antara dua sisi (0..π)
    if (!(theta > 0.05 && theta < Math.PI - 0.05)) continue;
    // Cekung bila belokan berlawanan arah orientasi poligon.
    const cross = (P[0] - A[0]) * (B[1] - P[1]) - (P[1] - A[1]) * (B[0] - P[0]);
    const reflex = ccw ? cross < 0 : cross > 0;
    const t = (Math.min(L1, L2) / 2) * (pct / 100);
    const r = t * Math.tan(theta / 2);
    const bis: Pt = [u1[0] + u2[0], u1[1] + u2[1]];
    const bl = Math.hypot(bis[0], bis[1]) || 1;
    const dC = r / Math.sin(theta / 2);
    const C: Pt = [P[0] + (bis[0] / bl) * dC, P[1] + (bis[1] / bl) * dC];
    const cut = r * t - (r * r * (Math.PI - theta)) / 2;
    out.push({
      idx: i,
      pct,
      P,
      T1: [P[0] + u1[0] * t, P[1] + u1[1] * t],
      T2: [P[0] + u2[0] * t, P[1] + u2[1] * t],
      C,
      r,
      t,
      theta: reflex ? 2 * Math.PI - theta : theta,
      reflex,
      dArea: reflex ? cut : -cut,
      dPerim: r * (Math.PI - theta) - 2 * t,
    });
  }
  return out;
}

/** Busur dari a ke b (derajat layar) yang < 180°, arah naik (searah jarum jam di layar). */
export function arcAngles(C: Pt, a: Pt, b: Pt): [number, number] {
  const deg = (p: Pt) => (Math.atan2(p[1] - C[1], p[0] - C[0]) * 180) / Math.PI;
  const a0 = deg(a);
  const a1 = deg(b);
  const sweep = (((a1 - a0) % 360) + 360) % 360;
  return sweep <= 180 ? [a0, a0 + sweep] : [a1, a1 + (360 - sweep)];
}

/** Total perubahan luas & keliling karena radius (m², m). */
export function radiusDelta(r: Pick<RabRoom, 'corner_r'>, poly: Pt[]): { dArea: number; dPerim: number } {
  return roomFillets(r, poly).reduce((s, f) => ({ dArea: s.dArea + f.dArea, dPerim: s.dPerim + f.dPerim }), { dArea: 0, dPerim: 0 });
}

/** Path SVG poligon dengan sudut melengkung (untuk warna isi ruangan di kanvas). */
export function roundedPolyPath(poly: Pt[], fillets: Fillet[]): string {
  const by = new Map(fillets.map((f) => [f.idx, f]));
  const parts: string[] = [];
  poly.forEach((P, i) => {
    const f = by.get(i);
    const cmd = i === 0 ? 'M' : 'L';
    if (!f) {
      parts.push(`${cmd}${P[0]},${P[1]}`);
      return;
    }
    const cr = (f.T1[0] - f.C[0]) * (f.T2[1] - f.C[1]) - (f.T1[1] - f.C[1]) * (f.T2[0] - f.C[0]);
    parts.push(`${cmd}${f.T1[0]},${f.T1[1]}`, `A${f.r},${f.r} 0 0 ${cr > 0 ? 1 : 0} ${f.T2[0]},${f.T2[1]}`);
  });
  return parts.join(' ') + ' Z';
}
