/**
 * Kemiringan pipa kotor, buangan & air hujan: air mengalir sendiri dari alat ke pembuangan, jadi tiap rangkaian pipa mendatar
 * dimiringkan mulai dari ujung rendahnya. Jalur & sisi pipa tetap dihitung mendatar; hanya letak akhirnya yang miring.
 */
import { inFooting, pipeHit, type House } from './rabPipeRoute';
import type { V3 } from './rabPipeShift';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Kemiringan bawaan (%). */
export const PIPE_SLOPE = 2;
/** Turun paling jauh untuk menghindari balok, pelat, atau penutup tanah (m). */
const MAX_DROP = 0.6;

export interface SlopeOpt {
  h: House;
  /** Turun per meter. */
  k: number;
  /** Jari-jari pipa. */
  r: number;
  /** IN = air menuju akar pohon, OUT = menjauhinya. */
  flow: 'IN' | 'OUT';
  /** Elevasi mendatar yang dipilih sistem; akar di luar ini elevasinya tetap (ujung pipa di muka dinding). */
  free: number[];
  /** Ujung alat: elevasinya tidak boleh naik. */
  loads: Iterable<number>;
  soil: (x: number, y: number) => number | null;
}

/** Elevasi tiap titik pohon sesudah dimiringkan. */
export function slopeZ(T: { v: V3[]; parent: number[] }, o: SlopeOpt): number[] {
  const { h, k, r } = o;
  const out = T.v.map((p) => p[2]);
  if (!(k > 0)) return out;
  const sign = o.flow === 'IN' ? 1 : -1;
  // Rangkaian mendatar: titik paling dekat akar (`top`) & jarak tiap titik darinya. Induk selalu lebih dulu dari anaknya.
  const top: number[] = [];
  const far: number[] = [];
  const group = new Map<number, number[]>();
  T.v.forEach((p, i) => {
    const q = T.parent[i];
    const same = q >= 0 && Math.abs(T.v[q][2] - p[2]) < 0.004;
    top[i] = same ? top[q] : i;
    far[i] = same ? far[q] + Math.hypot(p[0] - T.v[q][0], p[1] - T.v[q][1]) : 0;
    if (same) group.get(top[i])!.push(i);
    else group.set(i, [i]);
  });
  const loads = new Set(o.loads);
  const low = h.base.get(h.lowest) ?? 0;
  for (const [t, list] of group) {
    if (list.every((i) => far[i] < 0.004)) {
      // Titik di pipa tegak: hanya dijaga supaya tidak lebih rendah dari hilirnya.
      const p = T.parent[t];
      if (p >= 0 && o.flow === 'IN' && T.v[t][2] >= T.v[p][2]) for (const i of list) out[i] = Math.max(out[i], out[p]);
      continue;
    }
    const z0 = T.v[t][2];
    const p = T.parent[t];
    const pinned = p < 0 && !o.free.some((z) => Math.abs(z - z0) < 0.004);
    let from = 0;
    if (o.flow === 'IN') for (const i of list) if (loads.has(i)) from = Math.min(from, -k * far[i]);
    const floor = p >= 0 && o.flow === 'IN' && z0 >= T.v[p][2] ? out[p] - z0 : -Infinity;
    from = pinned ? 0 : Math.max(from, floor);
    // Potongan pendek: beda tingginya < 1 cm, jadi diperiksa seperti pipa mendatar.
    const bits: { a: V3; b: V3; d: number; cap: number }[] = [];
    for (const i of list) {
      const q = T.parent[i];
      if (i === t || far[i] - far[q] < 0.004) continue;
      const n = Math.max(1, Math.ceil(((far[i] - far[q]) * k) / 0.008));
      const at = (s: number): V3 => T.v[q].map((x, c) => x + ((T.v[i][c] - x) * s) / n) as V3;
      for (let s = 0; s < n; s++) {
        const [a, b] = [at(s), at(s + 1)];
        if (pipeHit(h.solids, a, b, r) || inFooting(h, a, b, r)) continue;
        const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        // Batas atas: di bawah pelat lantai di atasnya, di bawah lantai terbawah, dan tertutup tanah 5 cm; kecuali jalur asalnya memang di atas batas itu.
        const f = h.floors.reduce((m, g) => (z0 >= (h.base.get(g) ?? 0) - 0.02 ? g : m), h.floors[0]);
        const soil = z0 < low + 0.6 ? o.soil(x, y) : null;
        const caps = [z0 < low - 0.02 ? low : h.under.get(f) ?? Infinity, ...(soil != null ? [soil - 0.045] : [])].map((c) => c - r).filter((c) => z0 <= c);
        bits.push({ a, b, d: far[q] + ((far[i] - far[q]) * (s + 0.5)) / n, cap: Math.min(Infinity, ...caps) });
      }
    }
    const bad = (off: number) =>
      bits.filter((s) => {
        const z = z0 + off + sign * k * s.d;
        if (z > s.cap + 0.001) return true;
        const [a, b] = [s.a, s.b].map((x) => [x[0], x[1], z] as V3);
        return !!pipeHit(h.solids, a, b, r) || inFooting(h, a, b, r);
      }).length;
    let best = { off: from, n: bad(from) };
    if (!pinned) for (let off = from - 0.01; best.n && off > Math.max(floor, from - MAX_DROP) - 1e-6; off -= 0.01) {
      const n = bad(off);
      if (n < best.n) best = { off, n };
    }
    for (const i of list) out[i] = r3(z0 + best.off + sign * k * far[i]);
  }
  return out;
}
