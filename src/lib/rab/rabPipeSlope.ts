/**
 * Kemiringan pipa kotor, buangan & air hujan: air mengalir sendiri dari alat ke pembuangan, jadi tiap rangkaian pipa mendatar
 * dimiringkan mulai dari ujung rendahnya. Jalur & sisi pipa tetap dihitung mendatar; hanya letak akhirnya yang miring.
 * Air hujan: elevasinya dihitung dari knee terakhir sebelum pipa turun ke pembuangan, lalu naik ke tiap roof drain.
 */
import { inFooting, pipeHit, type House } from './rabPipeRoute';
import type { V3 } from './rabPipeShift';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Kemiringan bawaan (%). */
export const PIPE_SLOPE = 2;
/** Turun paling jauh untuk menghindari balok, pelat, atau penutup tanah (m). */
const MAX_DROP = 0.6;

/** Roof drain: pipa turun dari dak sampai pipa mendatarnya. */
export interface DrainIn {
  id: string;
  /** Titik alatnya di pohon pipa. */
  i: number;
  /** Elevasi atas dak. */
  deck: number;
  /** Panjang pipa turun pilihan user (m). */
  want?: number;
}
export interface RoofDrainInfo {
  /** Panjang pipa turun yang terpasang (m). */
  len: number;
  /** Batasnya: pipa mendatar tetap di bawah pelat & di atas kepala. */
  min: number;
  max: number;
  /** Panjang otomatis: terpendek yang tidak menembus struktur. */
  auto: number;
  /** Elevasi knee terakhir sebelum pipa turun ke pembuangan. */
  knee: number;
  /** Roof drain di rangkaian pipa yang sama bernilai sama. */
  group: string;
  /** Mengikuti panjang pilihan user (miliknya atau roof drain lain di rangkaian ini). */
  set: boolean;
  /** Banyaknya struktur yang ditembus rangkaian ini. */
  hits: number;
}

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
  drains?: DrainIn[];
  tell?: (d: RoofDrainInfo & { id: string }) => void;
}

/** Elevasi tiap titik pohon sesudah dimiringkan. */
export function slopeZ(T: { v: V3[]; parent: number[] }, o: SlopeOpt): number[] {
  const { h, k, r } = o;
  const out = T.v.map((p) => p[2]);
  const drains = o.drains ?? [];
  if (!(k > 0) && !drains.length) return out;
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
  // Roof drain → titik pertama di pipa mendatarnya, tepat di bawah drain itu.
  const taps = drains.flatMap((d) => {
    let c = d.i;
    while (c >= 0 && Math.hypot(T.v[c][0] - T.v[d.i][0], T.v[c][1] - T.v[d.i][1]) < 0.02) {
      if (T.v[c][2] < T.v[d.i][2] - 0.004 && (group.get(top[c])?.some((i) => far[i] > 0.004) ?? false)) return [{ ...d, c }];
      c = T.parent[c];
    }
    return [];
  });
  const low = h.base.get(h.lowest) ?? 0;
  for (const [t, list] of group) {
    const mine = taps.filter((d) => top[d.c] === t);
    if (!(k > 0) && !mine.length) continue;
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
    if (o.flow === 'IN' && !mine.length) for (const i of list) if (loads.has(i)) from = Math.min(from, -k * far[i]);
    const floor = p >= 0 && o.flow === 'IN' && z0 >= T.v[p][2] ? out[p] - z0 : -Infinity;
    from = pinned ? 0 : Math.max(from, floor);
    // Potongan pendek: beda tingginya < 1 cm, jadi diperiksa seperti pipa mendatar.
    const bits: { a: V3; b: V3; d: number; cap: number }[] = [];
    /** Semua potongan, termasuk yang jalurnya sudah terpaksa menembus struktur. */
    const every: typeof bits = [];
    const f = h.floors.reduce((m, g) => (z0 >= (h.base.get(g) ?? 0) - 0.02 ? g : m), h.floors[0]);
    for (const i of list) {
      const q = T.parent[i];
      if (i === t || far[i] - far[q] < 0.004) continue;
      const n = Math.max(1, Math.ceil(((far[i] - far[q]) * k) / 0.008));
      const at = (s: number): V3 => T.v[q].map((x, c) => x + ((T.v[i][c] - x) * s) / n) as V3;
      for (let s = 0; s < n; s++) {
        const [a, b] = [at(s), at(s + 1)];
        const stuck = !!pipeHit(h.solids, a, b, r) || inFooting(h, a, b, r);
        if (stuck && !mine.length) continue;
        const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        // Batas atas: di bawah pelat lantai di atasnya, di bawah lantai terbawah, dan tertutup tanah 5 cm; kecuali jalur asalnya memang di atas batas itu.
        const soil = z0 < low + 0.6 ? o.soil(x, y) : null;
        const caps = [z0 < low - 0.02 ? low : h.under.get(f) ?? Infinity, ...(soil != null ? [soil - 0.045] : [])].map((c) => c - r).filter((c) => z0 <= c);
        const bit = { a, b, d: far[q] + ((far[i] - far[q]) * (s + 0.5)) / n, cap: Math.min(Infinity, ...caps) };
        if (!stuck) bits.push(bit);
        every.push(bit);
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
    if (!pinned) for (let off = from - 0.01; best.n && off > Math.max(floor, from - MAX_DROP - (mine.length ? k * Math.max(...list.map((i) => far[i])) : 0)) - 1e-6; off -= 0.01) {
      const n = bad(off);
      if (n < best.n) best = { off, n };
    }
    let off = best.off;
    if (mine.length) {
      const len = (d: (typeof mine)[number], x: number) => r3(d.deck - z0 - x - k * far[d.c]);
      const hi = pinned ? off : Math.min(...every.map((s) => s.cap - z0 - k * s.d), ...mine.map((d) => d.deck - r - z0 - k * far[d.c]));
      const lo = pinned ? off : Math.min(off, Math.max(floor, (h.base.get(f) ?? 0) + 1 + r - z0));
      // Panjang pilihan user dipakai apa adanya dalam batas itu; bila ada beberapa, yang paling rendah menang.
      const want = mine.flatMap((d) => (d.want == null ? [] : [d.deck - d.want - z0 - k * far[d.c]]));
      if (want.length) off = Math.max(lo, Math.min(hi, ...want));
      const at = (s: (typeof bits)[number]) => [s.a, s.b].map((x) => [x[0], x[1], z0 + off + k * s.d] as V3);
      const hits = h.solids.filter((x) => every.some((s) => pipeHit([x], ...(at(s) as [V3, V3]), r))).length;
      for (const d of mine) o.tell?.({ id: d.id, len: len(d, off), min: len(d, Math.max(hi, off)), max: len(d, lo), auto: len(d, best.off), knee: r3(z0 + off), group: T.v[t].join(), set: want.length > 0, hits });
    }
    for (const i of list) out[i] = r3(z0 + off + sign * k * far[i]);
  }
  return out;
}
