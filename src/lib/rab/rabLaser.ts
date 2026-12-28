/** 28 Des: motif cutting laser: lubang-lubang di plat. Koordinat m di bidang bagiannya; polanya tetap untuk ukuran yang sama. Modul murni. */
import type { LaserMotif } from '@/types/rab';
import type { GBox, XZ } from './rabGroove';
import { holesIn, insetPoly, rectPoly, signedArea } from './rabPanelShape';

export const LASER_LABEL: Record<LaserMotif, string> = {
  DAUN: 'Daun',
  BINTANG: 'Bintang segi delapan',
  SEGITIGA: 'Segitiga',
  HEKSAGON: 'Sarang lebah',
  GARIS: 'Garis tegak acak',
  GELOMBANG: 'Gelombang',
  LINGKARAN: 'Gelembung',
};
/** Batas lubang per bagian supaya 3D tetap ringan. */
export const LASER_MAX = 300;

const TAU = Math.PI * 2;
/** Acak yang selalu sama untuk urutan yang sama. */
function seeded(n: number) {
  let s = n >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ring = (cx: number, cz: number, r: number, n: number, a0 = 0): XZ[] => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(a0 + (TAU * i) / n), cz + r * Math.sin(a0 + (TAU * i) / n)]);
const shrink = (p: XZ[], d: number) => insetPoly(signedArea(p) < 0 ? [...p].reverse() : p, d);

function draw(m: LaserMotif, W: number, H: number, w: number, gap: number): XZ[][] {
  const out: XZ[][] = [];
  const add = (p: XZ[] | null) => p && out.push(p);
  /** Letak n langkah berjarak s yang rata tengah di bentang L, lebih satu di tiap ujung. */
  const steps = (L: number, s: number) => {
    const n = Math.ceil(L / s) + 2;
    return Array.from({ length: n }, (_, i) => L / 2 + (i - (n - 1) / 2) * s);
  };
  if (m === 'HEKSAGON') {
    const [dx, dz] = [w, (w * Math.sqrt(3)) / 2];
    steps(H, dz).forEach((z, j) => steps(W, dx).forEach((x) => add(shrink(ring(x + (j % 2 ? dx : -dx) / 4, z, w / Math.sqrt(3), 6, Math.PI / 6), gap / 2))));
  } else if (m === 'SEGITIGA') {
    const h = (w * Math.sqrt(3)) / 2;
    steps(H, h).forEach((z, j) =>
      steps(W, w).forEach((x0) => {
        const x = x0 + (j % 2 ? w : -w) / 4;
        add(shrink([[x - w / 2, z - h / 2], [x + w / 2, z - h / 2], [x, z + h / 2]], gap / 2));
        add(shrink([[x, z + h / 2], [x + w / 2, z - h / 2], [x + w, z + h / 2]], gap / 2));
      }),
    );
  } else if (m === 'BINTANG') {
    const R = w / 2;
    const q = (R * Math.cos(Math.PI / 4)) / Math.cos(Math.PI / 8);
    const tip = (cx: number, cz: number, i: number): XZ => {
      const r = i % 2 ? q : R;
      return [cx + r * Math.cos((TAU * i) / 16), cz + r * Math.sin((TAU * i) / 16)];
    };
    for (const z of steps(H, w))
      for (const x of steps(W, w)) {
        add(shrink(Array.from({ length: 16 }, (_, i) => tip(x, z, i)), gap / 2));
        // Salib di antara empat bintang.
        const c: XZ[] = [];
        for (const [cx, cz, a] of [[x, z, 0], [x + w, z, 4], [x + w, z + w, 8], [x, z + w, 12]] as const) for (let i = 4; i > 0; i--) c.push(tip(cx, cz, a + i));
        add(shrink(c, gap / 2));
      }
  } else if (m === 'GARIS') {
    const rnd = seeded(7);
    const s = Math.max(0.008, w / 4);
    for (const x of steps(W, s + gap)) {
      for (let z = -rnd() * w; z < H; ) {
        const l = w * (0.6 + rnd() * 2.6);
        out.push([[x - s / 2, z], [x + s / 2, z], [x + s / 2, z + l], [x - s / 2, z + l]]);
        z += l + gap;
      }
    }
  } else if (m === 'GELOMBANG') {
    const s = Math.max(0.008, w / 4);
    const A = w * 0.18;
    const L = w * 2.2;
    steps(H, s + gap).forEach((z, j) => {
      for (let x = -((j * 0.38) % 1) * L; x < W; x += L) {
        const n = 14;
        const [lo, hi]: [XZ[], XZ[]] = [[], []];
        for (let i = 0; i <= n; i++) {
          const u = x + gap / 2 + ((L - gap) * i) / n;
          const c = z + A * Math.sin((TAU * u) / (w * 2.6));
          lo.push([u, c - s / 2]);
          hi.unshift([u, c + s / 2]);
        }
        out.push([...lo, ...hi]);
      }
    });
  } else if (m === 'DAUN') {
    const len = w * 0.95;
    const [half, rib] = [w * 0.2, Math.min(gap, w * 0.05) / 2];
    const a = (48 * Math.PI) / 180;
    const [u, v]: [XZ, XZ] = [[Math.sin(a), Math.cos(a)], [-Math.cos(a), Math.sin(a)]];
    const P = 2 * (len * u[0] + gap);
    steps(W, P).forEach((x, i) =>
      steps(H, w * 0.4 / u[0] + gap / u[0]).forEach((z0) => {
        for (const k of [1, -1]) {
          const z = z0 + (i % 2 ? w * 0.28 : 0);
          for (const side of [1, -1]) {
            // Separuh daun: punggung lurus di tulang daun, tepi luar melengkung.
            const p: XZ[] = [];
            const at = (t: number, o: number): XZ => [x + k * (gap / 2 + len * t * u[0] + side * o * v[0]), z + len * t * u[1] + side * o * v[1]];
            for (let q = 0; q <= 8; q++) p.push(at(0.04 + (0.96 * q) / 8, rib + half * Math.sin(Math.PI * (q / 8) ** 0.8)));
            out.push(signedArea(p) < 0 ? p.reverse() : p);
          }
        }
      }),
    );
  } else {
    const rnd = seeded(11);
    const c: { x: number; z: number; r: number }[] = [];
    for (let i = 0; i < 5000 && c.length <= LASER_MAX; i++) {
      // Lingkaran besar dulu, lalu yang makin kecil mengisi selanya.
      const r = w * (0.5 - 0.36 * Math.min(1, i / 3500));
      const [x, z] = [rnd() * W, rnd() * H];
      if (x < r + gap || z < r + gap || x > W - r - gap || z > H - r - gap || c.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + gap)) continue;
      c.push({ x, z, r });
      out.push(ring(x, z, r, 16));
    }
  }
  return out;
}

const cache = new Map<string, XZ[][]>();
/** Lubang motif di bidang `b`; motif yang terlalu kecil untuk bidangnya digambar lebih besar. */
export function laserHoles(m: LaserMotif, b: GBox, w0: number, gap: number): XZ[][] {
  const [W, H] = [b.x1 - b.x0, b.z1 - b.z0];
  const key = [m, W.toFixed(5), H.toFixed(5), w0, gap].join();
  let hit = cache.get(key);
  if (!hit) {
    const region = rectPoly({ x0: 0, x1: W, z0: 0, z1: H });
    // Perkiraan kasar dulu supaya bidang besar bermotif kecil tidak menggambar puluhan ribu lubang.
    // Motif yang lebih besar dari bidangnya dikecilkan sampai muat.
    let w = Math.min(Math.max(w0, gap * 1.5, Math.sqrt((W * H) / (LASER_MAX * 9))), Math.max(gap * 1.5, Math.min(W, H) * 0.45));
    hit = holesIn(draw(m, W, H, w, gap), region, gap);
    for (let n = 0; !hit.length && n < 5; n++) hit = holesIn(draw(m, W, H, (w = Math.max(gap, w * 0.7)), gap), region, gap);
    while (hit.length > LASER_MAX) {
      w *= 1.12;
      hit = holesIn(draw(m, W, H, w, gap), region, gap);
    }
    if (cache.size > 200) cache.clear();
    cache.set(key, hit);
  }
  return hit.map((h) => h.map((q): XZ => [q[0] + b.x0, q[1] + b.z0]));
}
