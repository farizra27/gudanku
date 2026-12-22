/**
 * Garis tepi mode Dicat: dinding, balok & kolom dianggap satu benda berplester. Garis di sambungan yang rata (mis. dinding
 * bertemu balok) tidak digambar; hanya sudut yang benar-benar terlihat yang tersisa.
 */
import * as THREE from 'three';
import { SLAB_IN, type Item3, type Solid3 } from '@/lib/rab/rab3d';
import { pointInPoly } from '@/lib/rab/rabGeom';

type V3 = [number, number, number];
interface Body {
  it: Item3;
  lo: V3;
  hi: V3;
  has: (x: number, y: number, z: number) => boolean;
}

const E = 0.012;
const STEP = 0.1;
const BODY = new Set<Item3['kind']>(['WALL', 'COLUMN', 'BEAM', 'KUDA', 'FLOOR']);

function bodyOf(it: Item3): Body | null {
  const s = it.solid;
  if (s.type === 'box' || s.type === 'obox') {
    const f = frameOf(s)!;
    const [cx, cy, a, b] = s.type === 'box' ? [(s.p0[0] + s.p1[0]) / 2, (s.p0[1] + s.p1[1]) / 2, Math.hypot(s.p1[0] - s.p0[0], s.p1[1] - s.p0[1]) / 2, s.t / 2] : [s.x, s.y, s.w / 2, s.l / 2];
    const [rx, ry] = [Math.abs(f[0]) * a + Math.abs(f[1]) * b, Math.abs(f[1]) * a + Math.abs(f[0]) * b];
    return {
      it,
      lo: [cx - rx, cy - ry, s.z0],
      hi: [cx + rx, cy + ry, s.z1],
      has: (x, y, z) => z > s.z0 && z < s.z1 && Math.abs((x - cx) * f[0] + (y - cy) * f[1]) < a && Math.abs((y - cy) * f[0] - (x - cx) * f[1]) < b,
    };
  }
  if (s.type === 'prism') {
    const [xs, ys] = [s.poly.map((q) => q[0]), s.poly.map((q) => q[1])];
    return { it, lo: [Math.min(...xs), Math.min(...ys), s.z0], hi: [Math.max(...xs), Math.max(...ys), s.z1], has: (x, y, z) => z > s.z0 && z < s.z1 && pointInPoly(s.poly, x, y) && !s.holes?.some((h) => pointInPoly(h, x, y)) };
  }
  if (s.type === 'hexa') {
    // Potongan dinding miring: tapak sama di atas & bawah, tinggi berubah lurus di sepanjang sisi 0→1.
    const f = frameOf(s);
    if (!f) return null;
    const all = [...s.bot, ...s.top];
    const [b0, b1, b3] = [s.bot[0], s.bot[1], s.bot[3]];
    const L = Math.hypot(b1[0] - b0[0], b1[1] - b0[1]);
    const W = (b3[0] - b0[0]) * -f[1] + (b3[1] - b0[1]) * f[0];
    return {
      it,
      lo: [0, 1, 2].map((k) => Math.min(...all.map((q) => q[k]))) as V3,
      hi: [0, 1, 2].map((k) => Math.max(...all.map((q) => q[k]))) as V3,
      has: (x, y, z) => {
        const u = ((x - b0[0]) * f[0] + (y - b0[1]) * f[1]) / L;
        const v = ((y - b0[1]) * f[0] - (x - b0[0]) * f[1]) / W;
        return u > 0 && u < 1 && v > 0 && v < 1 && z > b0[2] + (b1[2] - b0[2]) * u && z < s.top[0][2] + (s.top[1][2] - s.top[0][2]) * u;
      },
    };
  }
  return null;
}

/** Arah mendatar benda (searah panjangnya). */
function frameOf(s: Solid3): [number, number] | null {
  if (s.type === 'obox') return [Math.cos((s.rot * Math.PI) / 180), Math.sin((s.rot * Math.PI) / 180)];
  const [a, b] = s.type === 'box' ? [s.p0, s.p1] : s.type === 'hexa' ? [s.bot[0], s.bot[1]] : [null, null];
  if (!a || !b) return null;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return L > 1e-4 ? [(b[0] - a[0]) / L, (b[1] - a[1]) / L] : [1, 0];
}

const bodiesOf = (items: Item3[]) => items.filter((it) => BODY.has(it.kind) || it.sub === 'PARAPET').flatMap((it) => bodyOf(it) ?? []);
/** Benda yang menempel `it`. Dinding rendah (mode Potong/Rendah) hanya berdampingan dengan dinding rendah & lantai. */
const nearOf = (all: Body[], it: Item3, me: Body) =>
  all.filter((b) => (it.low ? b.it.low || b.it.kind === 'FLOOR' : !b.it.low) && [0, 1, 2].every((k) => b.lo[k] < me.hi[k] + 0.02 && b.hi[k] > me.lo[k] - 0.02));

/**
 * Muka benda yang tertanam di benda lain diberi arah & warna permukaan luar yang disentuhnya, supaya sambungan dinding,
 * balok & kolom yang rata tidak tampak sebagai garis putus-putus. Mukanya tetap ada karena dinding tetangganya bisa
 * disembunyikan (mode Potong).
 */
export function makeSeams(items: Item3[], color: (it: Item3, x: number, y: number, z: number, nx: number, ny: number) => [number, number, number]) {
  const all = bodiesOf(items);
  return (it: Item3, g: THREE.BufferGeometry) => {
    const s = it.solid;
    const f = frameOf(s);
    const me = (s.type === 'box' || s.type === 'obox') && f ? bodyOf(it) : null;
    if (!me || !f || g.index || (s.type !== 'box' && s.type !== 'obox')) return;
    const near = nearOf(all, it, me).filter((b) => b.it !== it);
    if (!near.length) return;
    const [cx, cy, a, b] = s.type === 'box' ? [(s.p0[0] + s.p1[0]) / 2, (s.p0[1] + s.p1[1]) / 2, Math.hypot(s.p1[0] - s.p0[0], s.p1[1] - s.p0[1]) / 2, s.t / 2] : [s.x, s.y, s.w / 2, s.l / 2];
    const half = [a, b, (s.z1 - s.z0) / 2];
    const cz = (s.z0 + s.z1) / 2;
    const pa = g.getAttribute('position') as THREE.BufferAttribute;
    const nr = g.getAttribute('normal') as THREE.BufferAttribute;
    const col = g.getAttribute('color') as THREE.BufferAttribute;
    const loc = (i: number) => {
      const [x, y] = [pa.getX(i) - cx, pa.getZ(i) - cy];
      return [x * f[0] + y * f[1], y * f[0] - x * f[1], pa.getY(i) - cz];
    };
    // Muka kotak = petak 2 segitiga (6 titik); diuji per petak supaya batasnya tidak bergerigi.
    for (let i = 0; i + 5 < pa.count; i += 6) {
      const v = [0, 1, 2, 3, 4, 5].map((j) => loc(i + j));
      const ax = [0, 1, 2].find((k) => v.every((q) => Math.abs(q[k] - v[0][k]) < 1e-4 && Math.abs(Math.abs(q[k]) - half[k]) < 1e-3));
      if (ax == null) continue;
      const m = [0, 1, 2].map((k) => v.reduce((n, q) => n + q[k], 0) / 6 + (k === ax ? Math.sign(v[0][k]) * E : 0));
      const [x, y] = [cx + m[0] * f[0] - m[1] * f[1], cy + m[0] * f[1] + m[1] * f[0]];
      const by = near.filter((o) => o.has(x, y, cz + m[2]));
      if (!by.length) continue;
      if (by.every((o) => o.it.kind === 'FLOOR')) {
        // Tertutup dak: dak bisa disembunyikan, jadi muka ini tetap menghadap atas/bawah; cukup ditarik dari tepi
        // (tepi dak yang dicat menutup celahnya).
        v.forEach((q, j) => {
          const n = Math.max(SLAB_IN - half[1], Math.min(half[1] - SLAB_IN, q[1]));
          if (ax !== 1) pa.setXYZ(i + j, cx + q[0] * f[0] - n * f[1], cz + q[2], cy + q[0] * f[1] + n * f[0]);
        });
        continue;
      }
      v.forEach((q, j) => {
        for (const k of [1, 0]) {
          if (k === ax || Math.abs(Math.abs(q[k]) - half[k]) > 1e-3) continue;
          const sg = Math.sign(q[k]);
          // Titik 1 cm ke dalam dari pojok; terbuka di arah k = titik ini berada di permukaan luar.
          const c = q.map((w, n) => (n === k ? w : Math.sign(w) * Math.max(0, Math.abs(w) - 0.01)));
          const d = [k === 0 ? f[0] * sg : -f[1] * sg, k === 0 ? f[1] * sg : f[0] * sg];
          const [px, py, pz] = [cx + c[0] * f[0] - c[1] * f[1], cy + c[0] * f[1] + c[1] * f[0], cz + c[2]];
          if (near.some((o) => o.has(px + d[0] * E, py + d[1] * E, pz))) continue;
          nr.setXYZ(i + j, d[0], 0, d[1]);
          const h = color(it, px, py, pz, d[0], d[1]);
          col.setXYZ(i + j, h[0], h[1], h[2]);
          break;
        }
      });
    }
  };
}

export function makeUnionEdges(items: Item3[]) {
  const all = bodiesOf(items);
  /** Garis tepi item ini tanpa sambungan rata; null = pakai garis biasa. */
  return (it: Item3): THREE.BufferGeometry | null => {
    const s = it.solid;
    const f = frameOf(s) ?? [1, 0];
    const me = s.type === 'prism' && s.tilt ? null : bodyOf(it);
    if (!me) return null;
    const near = nearOf(all, it, me);
    const c: V3[] =
      s.type === 'hexa'
        ? ([...s.bot, ...s.top] as V3[])
        : (() => {
            const [cx, cy, a, b] = s.type === 'box' ? [(s.p0[0] + s.p1[0]) / 2, (s.p0[1] + s.p1[1]) / 2, Math.hypot(s.p1[0] - s.p0[0], s.p1[1] - s.p0[1]) / 2, s.t / 2] : s.type === 'obox' ? [s.x, s.y, s.w / 2, s.l / 2] : [0, 0, 0, 0];
            const [z0, z1] = 'z0' in s ? [s.z0, s.z1] : [0, 0];
            return [z0, z1].flatMap((z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): V3 => [cx + f[0] * a * i - f[1] * b * j, cy + f[1] * a * i + f[0] * b * j, z]));
          })();
    const out: number[] = [];
    const U: V3 = [f[0], f[1], 0];
    const N: V3 = [-f[1], f[0], 0];
    const seg = (A: V3, B: V3, p: V3, q: V3) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      if (L < 0.004) return;
      const n = Math.max(1, Math.ceil(L / STEP));
      const at = (t: number): V3 => [0, 1, 2].map((k) => A[k] + (B[k] - A[k]) * t) as V3;
      const show = (t: number) => {
        const m = at(t);
        const on = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => {
          const [x, y, z] = [0, 1, 2].map((k) => m[k] + (p[k] * i + q[k] * j) * E);
          return near.some((b) => b.has(x, y, z));
        });
        const k = on.filter(Boolean).length;
        return k === 1 || k === 3 || (k === 2 && on[0] === on[2]);
      };
      let from = -1;
      for (let i = 0; i <= n; i++) {
        const v = i < n && show((i + 0.5) / n);
        if (v && from < 0) from = i;
        if (!v && from >= 0) {
          const [a, b] = [at(from / n), at(i / n)];
          out.push(a[0], a[2], a[1], b[0], b[2], b[1]);
          from = -1;
        }
      }
    };
    const Z: V3 = [0, 0, 1];
    const done = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
      return g;
    };
    if (s.type === 'prism') {
      for (const pl of [s.poly, ...(s.holes || [])])
        pl.forEach((A, i) => {
          const B = pl[(i + 1) % pl.length];
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
          if (L < 0.004) return;
          const u: V3 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L, 0];
          const n: V3 = [-u[1], u[0], 0];
          for (const z of [s.z0, s.z1]) seg([A[0], A[1], z], [B[0], B[1], z], n, Z);
          seg([A[0], A[1], s.z0], [A[0], A[1], s.z1], u, n);
        });
      return done();
    }
    for (const o of [0, 4]) {
      seg(c[o], c[o + 1], N, Z);
      seg(c[o + 3], c[o + 2], N, Z);
      seg(c[o], c[o + 3], U, Z);
      seg(c[o + 1], c[o + 2], U, Z);
    }
    for (let k = 0; k < 4; k++) seg(c[k], c[k + 4], U, N);
    return done();
  };
}
