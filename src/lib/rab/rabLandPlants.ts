/** Jenis tanaman taman & bentuk 3D-nya (kelompok segitiga per warna supaya ringan). */
import type { P3 } from './rab3d';

export interface PlantInfo {
  label: string;
  /** Jarak tanam & tinggi bawaan (m). */
  gap: number;
  h: number;
  form: 'BOLA' | 'BUNGA' | 'PEDANG' | 'KERUCUT' | 'PALEM';
  color: string;
  flower?: string;
}
/** Isi pot & bak tanaman. */
export const PLANTS: Record<string, PlantInfo> = {
  SEMAK: { label: 'Semak hias', gap: 0.35, h: 0.45, form: 'BOLA', color: '#4f8a3c' },
  BUNGA: { label: 'Bunga', gap: 0.3, h: 0.4, form: 'BUNGA', color: '#4d8b3f', flower: '#db2777' },
  LIDAH: { label: 'Lidah mertua', gap: 0.25, h: 0.6, form: 'PEDANG', color: '#5b8f3e' },
  PUCUK: { label: 'Pucuk merah', gap: 0.5, h: 1.3, form: 'KERUCUT', color: '#5c8f3a', flower: '#b4472e' },
  PALEM: { label: 'Palem kecil', gap: 0.9, h: 1.4, form: 'PALEM', color: '#4e8c3b' },
};
export interface TreeInfo {
  label: string;
  /** Lebar tajuk & tinggi bawaan (m). */
  w: number;
  h: number;
  form: 'BULAT' | 'TINGKAT' | 'PALEM' | 'KERUCUT' | 'BAMBU';
  color: string;
  flower?: string;
}
export const TREES: Record<string, TreeInfo> = {
  KETAPANG: { label: 'Ketapang kencana', w: 3, h: 5, form: 'TINGKAT', color: '#5f9a45' },
  KAMBOJA: { label: 'Kamboja', w: 2.5, h: 3, form: 'BULAT', color: '#5b9148', flower: '#fdf2f8' },
  TABEBUYA: { label: 'Tabebuya', w: 3.5, h: 5, form: 'BULAT', color: '#6b9a45', flower: '#f0b429' },
  MANGGA: { label: 'Mangga', w: 4, h: 5, form: 'BULAT', color: '#3f7a35' },
  PALEM: { label: 'Palem', w: 3, h: 5, form: 'PALEM', color: '#4e8c3b' },
  CEMARA: { label: 'Cemara', w: 1.6, h: 5, form: 'KERUCUT', color: '#3d6f3a' },
  BAMBU: { label: 'Bambu hias', w: 1.2, h: 4, form: 'BAMBU', color: '#6f9f42' },
};

/** Acak tetapi tetap, 0..1. */
const noise = (a: number, b: number, c: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
export type Tris = Map<string, P3[]>;
const put = (o: Tris, color: string, ...t: P3[]) => {
  const l = o.get(color);
  if (l) l.push(...t);
  else o.set(color, t);
};
/** Gumpalan daun: bola pepat yang permukaannya tidak rata. `peak` > 0 = meruncing ke atas. */
function clump(o: Tris, color: string, x: number, y: number, z: number, rx: number, rz: number, seed: number, peak = 0, n = 9, m = 5) {
  const rings: P3[][] = [];
  for (let j = 1; j < m; j++) {
    const f = (j / m) * Math.PI;
    const k = Math.sin(f) * (1 - (peak * (1 - Math.cos(f))) / 2);
    rings.push(Array.from({ length: n }, (_, i): P3 => {
      const a = ((i + (j % 2) / 2) / n) * 2 * Math.PI;
      const q = 0.82 + 0.36 * noise(i, j, seed);
      return [x + Math.cos(a) * rx * k * q, y + Math.sin(a) * rx * k * q, z - Math.cos(f) * rz * (0.92 + 0.16 * noise(j, i, seed))];
    }));
  }
  const [lo, hi]: [P3, P3] = [[x, y, z - rz], [x, y, z + rz]];
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n;
    put(o, color, lo, rings[0][k], rings[0][i]);
    put(o, color, hi, rings[m - 2][i], rings[m - 2][k]);
    for (let j = 0; j + 1 < m - 1; j++) {
      const [a, b, c, d] = [rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]];
      put(o, color, a, b, c, a, c, d);
    }
  }
}
/** Batang lancip bersegi. */
function stem(o: Tris, color: string, a: P3, b: P3, ra: number, rb: number, n = 6) {
  const ring = (p: P3, r: number) => Array.from({ length: n }, (_, i): P3 => [p[0] + r * Math.cos((i / n) * 2 * Math.PI), p[1] + r * Math.sin((i / n) * 2 * Math.PI), p[2]]);
  const [A, B] = [ring(a, ra), ring(b, rb)];
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n;
    put(o, color, A[i], A[k], B[k], A[i], B[k], B[i]);
  }
}
/** Pelepah palem melengkung dari pucuk. */
function fronds(o: Tris, color: string, x: number, y: number, z: number, r: number, n: number, seed: number) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI + noise(i, 1, seed) * 0.4;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const up = 0.35 + 0.35 * noise(i, 2, seed);
    const at = (t: number, k: number): P3 => {
      const w = 0.16 * r * Math.sin(Math.PI * Math.min(0.97, 0.12 + t * 0.88)) * k;
      return [x + c * r * t - s * w, y + s * r * t + c * w, z + r * (up * t - 0.95 * t * t) - Math.abs(k) * 0.05 * r];
    };
    for (let j = 0; j < 5; j++) {
      const [t, u] = [j / 5, (j + 1) / 5];
      for (const k of [-1, 1]) put(o, color, at(t, 0), at(t, k), at(u, k), at(t, 0), at(u, k), at(u, 0));
    }
  }
}
const BARK = '#7a5b41';

/** Satu tanaman pot di (x, y), kakinya di z. */
export function plantTris(o: Tris, kind: string, x: number, y: number, z: number, h: number, gap: number, seed: number) {
  const p = PLANTS[kind];
  if (!p) return;
  const r = Math.min(gap * 0.58, h * 0.7);
  if (p.form === 'BOLA') clump(o, p.color, x, y, z + h * 0.52, r, h * 0.5, seed);
  else if (p.form === 'BUNGA') {
    clump(o, p.color, x, y, z + h * 0.42, r, h * 0.42, seed, 0, 8, 4);
    for (let i = 0; i < 5; i++) {
      const a = noise(seed, i, 3) * 6.28;
      const q = r * 0.75 * noise(seed, i, 4);
      clump(o, p.flower!, x + q * Math.cos(a), y + q * Math.sin(a), z + h * (0.78 + 0.14 * noise(seed, i, 5)), 0.05, 0.035, i, 0, 5, 3);
    }
  } else if (p.form === 'PEDANG') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.28 + noise(seed, i, 1);
      const k = h * (0.7 + 0.35 * noise(seed, i, 2));
      const [bx, by] = [x + 0.03 * Math.cos(a), y + 0.03 * Math.sin(a)];
      const [tx, ty] = [x + 0.12 * Math.cos(a), y + 0.12 * Math.sin(a)];
      const [nx, ny] = [-Math.sin(a) * 0.03, Math.cos(a) * 0.03];
      const M: [number, number, number] = [(bx + tx) / 2, (by + ty) / 2, z + k * 0.5];
      put(o, p.color, [bx - nx, by - ny, z], [bx + nx, by + ny, z], [M[0] + nx * 1.2, M[1] + ny * 1.2, M[2]], [bx - nx, by - ny, z], [M[0] + nx * 1.2, M[1] + ny * 1.2, M[2]], [M[0] - nx * 1.2, M[1] - ny * 1.2, M[2]], [M[0] - nx * 1.2, M[1] - ny * 1.2, M[2]], [M[0] + nx * 1.2, M[1] + ny * 1.2, M[2]], [tx, ty, z + k]);
    }
  } else if (p.form === 'KERUCUT') {
    clump(o, p.color, x, y, z + h * 0.45, r, h * 0.45, seed, 0.7);
    clump(o, p.flower!, x, y, z + h * 0.8, r * 0.55, h * 0.2, seed + 1, 0.7, 7, 4);
  } else {
    stem(o, BARK, [x, y, z], [x, y, z + h * 0.45], 0.04, 0.03);
    fronds(o, p.color, x, y, z + h * 0.45, Math.min(h * 0.75, gap * 0.9), 9, seed);
  }
}
/** Pohon: tajuk selebar w, tinggi h, kakinya di z. */
export function treeTris(kind: string, x: number, y: number, z: number, w: number, h: number): Tris {
  const o: Tris = new Map();
  const p = TREES[kind] ?? TREES.KETAPANG;
  const [r, R] = [w / 2, Math.max(0.05, h * 0.022)];
  if (p.form === 'PALEM') {
    stem(o, BARK, [x, y, z], [x + 0.04 * h, y, z + h * 0.8], R * 1.3, R * 0.8, 8);
    fronds(o, p.color, x + 0.04 * h, y, z + h * 0.8, r, 13, 3);
  } else if (p.form === 'KERUCUT') {
    stem(o, BARK, [x, y, z], [x, y, z + h * 0.3], R, R * 0.8);
    clump(o, p.color, x, y, z + h * 0.56, r, h * 0.45, 5, 0.85, 11, 8);
  } else if (p.form === 'BAMBU') {
    for (let i = 0; i < 9; i++) {
      const [a, q] = [noise(i, 1, 1) * 6.28, r * 0.6 * Math.sqrt(noise(i, 2, 1))];
      const [bx, by, k] = [x + q * Math.cos(a), y + q * Math.sin(a), h * (0.8 + 0.2 * noise(i, 3, 1))];
      const [tx, ty] = [bx + Math.cos(a) * r * 0.35, by + Math.sin(a) * r * 0.35];
      stem(o, '#a3b356', [bx, by, z], [tx, ty, z + k], 0.025, 0.012, 5);
      for (const t of [0.55, 0.75, 0.95]) clump(o, p.color, bx + (tx - bx) * t, by + (ty - by) * t, z + k * t, r * 0.35, h * 0.06, i * 3 + t, 0, 6, 3);
    }
  } else {
    const trunk = p.form === 'TINGKAT' ? h * 0.9 : h * 0.5;
    stem(o, BARK, [x, y, z], [x, y, z + trunk], R * 1.2, R * 0.7, 8);
    if (p.form === 'TINGKAT') [[0.45, 1], [0.62, 0.85], [0.78, 0.62], [0.92, 0.36]].forEach(([t, k], i) => clump(o, p.color, x, y, z + h * t, r * k, h * 0.065, i + 2, 0, 12, 4));
    else {
      const zc = z + h * 0.68;
      clump(o, p.color, x, y, zc + h * 0.06, r * 0.72, h * 0.26, 1, 0, 11, 6);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * 6.28 + 0.4;
        clump(o, p.color, x + r * 0.5 * Math.cos(a), y + r * 0.5 * Math.sin(a), zc - h * 0.04 + h * 0.08 * noise(i, 1, 9), r * 0.5, h * 0.16, i + 2, 0, 9, 5);
        stem(o, BARK, [x, y, z + h * 0.42], [x + r * 0.42 * Math.cos(a), y + r * 0.42 * Math.sin(a), zc - h * 0.06], R * 0.6, R * 0.3, 5);
      }
      if (p.flower)
        for (let i = 0; i < 26; i++) {
          const [a, t] = [noise(i, 1, 2) * 6.28, noise(i, 2, 2)];
          const q = r * 0.92 * Math.sqrt(1 - t * t * 0.7);
          clump(o, p.flower, x + q * Math.cos(a), y + q * Math.sin(a), zc + h * 0.27 * t, 0.12, 0.08, i, 0, 5, 3);
        }
    }
  }
  return o;
}
