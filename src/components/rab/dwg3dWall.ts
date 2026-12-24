/**
 * Tekstur dinding mode Realistis: relief cat dibuat dengan rumus (tanpa foto), jadi bersih, tanpa noda,
 * dan ulangannya tidak terlihat. Warna selalu mengikuti warna cat.
 */
import * as THREE from 'three';

export const WALL_FINISHES = ['HALUS', 'ROLL', 'KAMPROT', 'SEMEN'] as const;
export type WallFinish = (typeof WALL_FINISHES)[number];

/** Ukuran satu ulangan di dunia (m), sisi tekstur (px), kuat relief & kekasaran permukaan. */
const SPEC: Record<WallFinish, { m: number; n: number; bump: number; rough: number }> = {
  HALUS: { m: 0.8, n: 512, bump: 0.1, rough: 0.88 },
  ROLL: { m: 0.6, n: 512, bump: 0.55, rough: 0.9 },
  KAMPROT: { m: 1.2, n: 512, bump: 1, rough: 1 },
  SEMEN: { m: 3.2, n: 1024, bump: 0.3, rough: 0.82 },
};

/** Noise nilai yang bersambung di tepinya: `c` petak per sisi, hasil 0..1. */
function noise(n: number, c: number, seed: number): Float32Array {
  let s = seed >>> 0;
  const g = Float32Array.from({ length: c * c }, () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  // Satu baris indeks & bobot dipakai untuk kedua arah.
  const i0 = new Int32Array(n);
  const i1 = new Int32Array(n);
  const w = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const t = (k * c) / n;
    i0[k] = Math.floor(t);
    i1[k] = (i0[k] + 1) % c;
    const f = t - i0[k];
    w[k] = f * f * (3 - 2 * f);
  }
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = g[i0[y] * c + i0[x]] * (1 - w[x]) + g[i0[y] * c + i1[x]] * w[x];
      const b = g[i1[y] * c + i0[x]] * (1 - w[x]) + g[i1[y] * c + i1[x]] * w[x];
      out[y * n + x] = a * (1 - w[y]) + b * w[y];
    }
  return out;
}

/** Jumlah beberapa lapis noise: [petak per sisi, bobot]. */
function layers(n: number, ls: [number, number][], seed: number): Float32Array {
  const out = new Float32Array(n * n);
  ls.forEach(([c, k], i) => {
    const a = noise(n, c, seed + i * 7919);
    for (let j = 0; j < out.length; j++) out[j] += a[j] * k;
  });
  return out;
}

const ease = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Tinggi relief (satuan bebas) per tekstur. */
function heightOf(f: WallFinish, n: number): Float32Array {
  if (f === 'HALUS') return layers(n, [[90, 1], [180, 0.6]], 11);
  if (f === 'ROLL') return layers(n, [[70, 1.6], [130, 1]], 23);
  if (f === 'KAMPROT') {
    // Gumpalan semprotan: puncak noise dibulatkan, dasarnya rata, ditambah butiran pasir.
    const a = layers(n, [[34, 0.65], [66, 0.35]], 37);
    const b = noise(n, 200, 41);
    return a.map((v, i) => ease(0.42, 0.74, v) * 5 + b[i] * 0.9);
  }
  return layers(n, [[9, 3], [120, 0.7], [256, 0.4]], 53);
}

function texture(n: number, m: number, srgb: boolean, aniso: number, px: (i: number, x: number, y: number) => [number, number, number]) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const img = g.createImageData(n, n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const [r, gg, b] = px(i, x, y);
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = gg;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / m, 1 / m);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface WallTex {
  map: THREE.CanvasTexture | null;
  normalMap: THREE.CanvasTexture;
  normalScale: THREE.Vector2;
  roughness: number;
}

export function makeWallTex(f: WallFinish, aniso: number): WallTex {
  const { m, n, bump, rough } = SPEC[f];
  const h = heightOf(f, n);
  const at = (x: number, y: number) => h[((y + n) % n) * n + ((x + n) % n)];
  const normalMap = texture(n, m, false, aniso, (_, x, y) => {
    const nx = at(x - 1, y) - at(x + 1, y);
    const ny = at(x, y - 1) - at(x, y + 1);
    const l = Math.hypot(nx, ny, 1);
    return [(nx / l) * 127.5 + 127.5, (-ny / l) * 127.5 + 127.5, (1 / l) * 127.5 + 127.5];
  });
  let map: THREE.CanvasTexture | null = null;
  if (f === 'SEMEN') {
    // Acian semen tanpa cat: awan abu-abu lembut, tanpa noda yang bisa dikenali berulang.
    const big = layers(n, [[4, 0.4], [9, 0.3], [21, 0.18], [48, 0.12]], 61);
    const fine = noise(n, 340, 67);
    map = texture(n, m, true, aniso, (i) => {
      const v = 190 + (big[i] - 0.5) * 56 + (fine[i] - 0.5) * 9;
      return [v, v - 1, v - 4];
    });
  }
  return { map, normalMap, normalScale: new THREE.Vector2(bump, bump), roughness: rough };
}
