/**
 * Genteng timbul di mode 3D Realistis: tiap keping digambar menurut bentuk & ukuran efektifnya (rabRoofTiles.ts), dipotong
 * di tepi bidang (jurai, nok). Warna tiap keping sedikit berbeda seperti hasil bakar glasir. Sumbu three: (x, z, y) denah.
 */
import * as THREE from 'three';
import type { Item3 } from '@/lib/rab/rab3d';
import { TILE_SECTION } from '@/lib/rab/rabRoofTiles';

/** Bibir bawah keping menumpang di atas baris di bawahnya (m), ujung atasnya rata bidang. */
const LIFT = 0.024;
const REST = 0.004;
/** Batas segitiga satu bidang; di atasnya potongan melintang disederhanakan. */
const MAX_TRIS = 60000;

type V2 = [number, number];

/** Potong poligon cembung dengan setengah bidang a·x + b·y + c ≥ 0. */
function cut(poly: V2[], [a, b, c]: [number, number, number]): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const dp = a * p[0] + b * p[1] + c;
    const dq = a * q[0] + b * q[1] + c;
    if (dp >= 0) out.push(p);
    if (dp >= 0 !== dq >= 0) {
      const k = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
    }
  }
  return out;
}

/** Geometri genteng satu bidang atap, atau null bila benda ini bukan bidang genteng berbentuk. */
export function roofTileGeom(it: Item3): THREE.BufferGeometry | null {
  const s = it.solid;
  if (!it.rt || !(it.rt.p > 0) || !(it.rt.l > 0) || s.type !== 'face' || s.pts.length < 3) return null;
  const { p: P, l: W, profile } = it.rt;
  const P3 = s.pts.map((q) => new THREE.Vector3(q[0], q[2], q[1]));
  const A = P3[0];
  const U = P3[1].clone().sub(A).normalize();
  const N = new THREE.Vector3().crossVectors(P3[1].clone().sub(A), P3[2].clone().sub(A));
  if (N.lengthSq() < 1e-10) return null;
  N.normalize();
  if (N.y < 0) N.negate();
  const V = new THREE.Vector3().crossVectors(N, U);
  if (V.dot(P3[2].clone().sub(A)) < 0) V.negate();
  // Bidang dalam koordinat (s sejajar lisplang, t naik ke nok).
  const poly: V2[] = P3.map((q) => {
    const d = q.clone().sub(A);
    return [d.dot(U), d.dot(V)];
  });
  const area = poly.reduce((a, q, i) => a + q[0] * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * q[1], 0) / 2;
  const planes = poly.map((q, i): [number, number, number] => {
    const r = poly[(i + 1) % poly.length];
    const [ex, ey] = [r[0] - q[0], r[1] - q[1]];
    const l = (Math.hypot(ex, ey) || 1) * (area < 0 ? -1 : 1);
    return [-ey / l, ex / l, (ey * q[0] - ex * q[1]) / l];
  });
  const [sMax, tMax] = [Math.max(...poly.map((q) => q[0])), Math.max(...poly.map((q) => q[1]))];
  const sMin = Math.min(...poly.map((q) => q[0]));
  const rows = Math.min(400, Math.ceil(tMax / P - 1e-6));
  const cols = Math.min(400, Math.ceil((sMax - sMin) / W - 1e-6));
  let sec = TILE_SECTION[profile];
  if ((Math.abs(area) / (P * W)) * sec.length * 4 > MAX_TRIS && sec.length > 6) sec = sec.filter((_, i) => i % 2 === 0);

  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const put = (sv: number, tv: number, h: number, n: THREE.Vector3, c: number) => {
    pos.push(A.x + U.x * sv + V.x * tv + N.x * h, A.y + U.y * sv + V.y * tv + N.y * h, A.z + U.z * sv + V.z * tv + N.z * h);
    nor.push(n.x, n.y, n.z);
    col.push(c, c, c);
  };
  const front = V.clone().negate();
  // Arah muka per titik potongan (rata-rata dua sisi) supaya gelombangnya halus; genteng datar tetap bersudut.
  const slopeAt = sec.map((_, i) => {
    const [a, b] = [sec[Math.max(0, i - 1)], sec[Math.min(sec.length - 1, i + 1)]];
    return (b[1] - a[1]) / ((b[0] - a[0]) * W);
  });
  const nOf = (slope: number) => N.clone().addScaledVector(U, -slope).addScaledVector(V, (LIFT - REST) / P).normalize();
  const smooth = profile !== 'FLAT';
  const nAt = slopeAt.map(nOf);
  const inside = (q: V2) => planes.every((e) => e[0] * q[0] + e[1] * q[1] + e[2] >= -1e-7);
  const sides: [THREE.Vector3, 1 | -1][] = [[U.clone().negate(), -1], [U, 1]];
  for (let i = 0; i < rows; i++) {
    const [t0, t1] = [i * P, Math.min(tMax, (i + 1) * P)];
    const lift = (t: number) => LIFT + ((REST - LIFT) * (t - i * P)) / P;
    const shift = profile === 'FLAT' && i % 2 ? 0.5 : 0;
    // Batas kiri & kanan bidang di garis bawah dan atas baris ini.
    const span = (t: number): V2 | null => {
      const c: V2[] = [[sMin - 1, t - 1e-5], [sMax + 1, t - 1e-5], [sMax + 1, t + 1e-5], [sMin - 1, t + 1e-5]];
      const r = planes.reduce((q, e) => (q.length ? cut(q, e) : q), c);
      return r.length ? [Math.min(...r.map((q) => q[0])), Math.max(...r.map((q) => q[0]))] : null;
    };
    const [b0, b1] = [span(t0 + 2e-5), span(t1 - 2e-5)];
    for (let j = shift ? -1 : 0; j < cols; j++) {
      const s0 = sMin + (j + shift) * W;
      const rnd = Math.sin((i + 1) * 127.1 + (j + 2) * 311.7) * 43758.5453;
      const tint = 0.9 + (rnd - Math.floor(rnd)) * 0.12;
      for (let k = 0; k + 1 < sec.length; k++) {
        const [u0, h0] = sec[k];
        const [u1, h1] = sec[k + 1];
        const [a, b] = [s0 + u0 * W, s0 + u1 * W];
        if (b <= sMin || a >= sMax) continue;
        // Alur sambungan genteng datar: gelap dan rata supaya tidak memantulkan langit.
        const groove = !smooth && h0 + h1 < 0;
        const flatN = smooth ? null : nOf(0);
        const quad: V2[] = [[a, t0], [b, t0], [b, t1], [a, t1]];
        const piece = quad.every(inside) ? quad : planes.reduce((q, e) => (q.length ? cut(q, e) : q), quad);
        const at = (q: V2) => {
          const f = (q[0] - a) / (b - a);
          put(q[0], q[1], h0 + (h1 - h0) * f + lift(q[1]), flatN ?? nAt[k].clone().lerp(nAt[k + 1], f).normalize(), groove ? tint * 0.5 : tint);
        };
        for (let m = 1; m + 1 < piece.length; m++) for (const q of [piece[0], piece[m], piece[m + 1]]) at(q);
        // Bibir depan keping di garis bawah baris.
        if (b0) {
          const [x0, x1] = [Math.max(a, b0[0]), Math.min(b, b0[1])];
          if (x1 - x0 > 1e-4) {
            const hh = (x: number) => h0 + ((h1 - h0) * (x - a)) / (b - a) + LIFT;
            const lo = i ? LIFT - REST : LIFT + 0.012;
            for (const [x, dz] of [[x0, 0], [x1, 0], [x1, lo], [x0, 0], [x1, lo], [x0, lo]] as V2[]) put(x, t0, hh(x) - dz, front, tint * 0.82);
          }
        }
      }
    }
    // Tepi samping bidang (pelana): menutup rongga di bawah gelombang.
    if (b0 && b1)
      for (const [n, k] of sides) {
        const [x0, x1] = k < 0 ? [b0[0], b1[0]] : [b0[1], b1[1]];
        const top = (x: number, t: number) => {
          const u = (x - sMin) / W - shift;
          const f = u - Math.floor(u + 1e-6);
          const q = Math.max(0, sec.findIndex((e, g) => g + 1 < sec.length && f <= sec[g + 1][0]));
          return sec[q][1] + ((sec[q + 1][1] - sec[q][1]) * (f - sec[q][0])) / (sec[q + 1][0] - sec[q][0]) + lift(t);
        };
        const Q: [number, number, number][] = [[x0, t0, -0.01], [x1, t1, -0.01], [x1, t1, top(x1, t1)], [x0, t0, top(x0, t0)]];
        for (const g of [0, 1, 2, 0, 2, 3]) put(Q[g][0], Q[g][1], Q[g][2], n, 0.85);
      }
  }
  // Urutan titik disamakan dengan arah mukanya; shader dua sisi membalik cahaya pada segitiga yang urutannya terbalik.
  const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  for (let i = 0; i < pos.length; i += 9) {
    a.fromArray(pos, i);
    b.fromArray(pos, i + 3).sub(a);
    c.fromArray(pos, i + 6).sub(a);
    n.fromArray(nor, i);
    if (b.cross(c).dot(n) >= 0) continue;
    for (const v of [pos, nor, col]) for (let k = 0; k < 3; k++) [v[i + 3 + k], v[i + 6 + k]] = [v[i + 6 + k], v[i + 3 + k]];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
