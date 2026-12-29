'use client';

/**
 * 29 Des: rumput berhelai di 3D (Area berlantai rumput & Taman). Rumpun kecil yang sama digambar berulang (instanced)
 * di muka atas hamparannya; tinggi helai mengikuti isian. Bagian yang tertutup lantai, paving, pot, kolam, atau tutup bak
 * tidak ditumbuhi.
 */
import * as THREE from 'three';
import { pointInPoly, type Pt } from '@/lib/rab/rabGeom';
import { tiltAt } from '@/lib/rab/rab3dGeom';
import type { Item3, Solid3 } from '@/lib/rab/rab3d';

/** Jumlah rumpun terbanyak satu tampilan & kerapatannya (per m²). */
const MAX = { pc: 26000, hp: 5000 };
const DENSE = { pc: 300, hp: 150 };
const BLADES = 9;

/** Lebar helai (m), kecondongan, dan ragam tingginya per jenis. */
const TYPE: Record<string, { w: number; lean: number; vary: number }> = {
  GAJAH_MINI: { w: 0.0075, lean: 0.55, vary: 0.5 },
  JEPANG: { w: 0.0045, lean: 0.35, vary: 0.4 },
  SINTETIS: { w: 0.004, lean: 0.3, vary: 0.15 },
};

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Satu rumpun setinggi `h` m dengan jari-jari `rad`: helai melengkung, gelap di pangkal, terang di ujung. */
function tuft(mat: string, h: number, rad: number, wide: number): THREE.BufferGeometry {
  const T = TYPE[mat] ?? TYPE.GAJAH_MINI;
  const r = rng(11);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < BLADES; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * rad;
    const [bx, bz] = [Math.cos(a) * d, Math.sin(a) * d];
    const turn = r() * Math.PI * 2;
    const [dx, dz] = [Math.cos(turn), Math.sin(turn)];
    const H = h * (1 - T.vary * r());
    const lean = H * T.lean * (0.4 + 0.6 * r());
    // Helai yang tinggi sedikit lebih lebar supaya tidak menjadi benang tipis.
    const w = (T.w * wide * (0.8 + 0.4 * r()) * (1 + Math.min(1.2, h * 2.5))) / 2;
    const at = (t: number, s: number): [number, number, number] => [bx + dx * lean * t * t - dz * s, H * t * (1 - 0.12 * t), bz + dz * lean * t * t + dx * s];
    const [m, k] = [0.55, 0.75];
    const [A, B, C, D, E] = [at(0, -w), at(0, w), at(m, -w * k), at(m, w * k), at(1, 0)];
    const shade = 0.88 + 0.24 * r();
    const [lo, mid, hi] = [0.42 * shade, 0.85 * shade, 1.18 * shade];
    const put = (p: [number, number, number], c: number) => {
      pos.push(...p);
      // Normal condong ke atas: cahaya rata seperti hamparan, bukan berkilat per helai.
      const n = new THREE.Vector3(dx * 0.35, 1, dz * 0.35).normalize();
      nor.push(n.x, n.y, n.z);
      col.push(c, c, c);
    };
    for (const [p, c] of [[A, lo], [B, lo], [D, mid], [A, lo], [D, mid], [C, mid], [C, mid], [D, mid], [E, hi]] as [[number, number, number], number][]) put(p, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Jejak denah benda yang menutupi rumput. */
function footprint(s: Solid3): { poly: Pt[]; holes?: Pt[][]; z0: number; z1: number } | null {
  if (s.type === 'prism') return { poly: s.poly, holes: s.holes, z0: s.z0, z1: s.z1 };
  if (s.type === 'cyl' || s.type === 'cone') {
    const r = s.type === 'cyl' ? s.r : Math.max(s.r0, s.r1);
    return { poly: Array.from({ length: 12 }, (_, i): Pt => [s.x + r * Math.cos((i * Math.PI) / 6), s.y + r * Math.sin((i * Math.PI) / 6)]), z0: s.z0, z1: s.z1 };
  }
  if (s.type === 'box') {
    const L = Math.hypot(s.p1[0] - s.p0[0], s.p1[1] - s.p0[1]) || 1;
    const [nx, ny] = [(-(s.p1[1] - s.p0[1]) / L) * (s.t / 2), ((s.p1[0] - s.p0[0]) / L) * (s.t / 2)];
    return { poly: [[s.p0[0] + nx, s.p0[1] + ny], [s.p1[0] + nx, s.p1[1] + ny], [s.p1[0] - nx, s.p1[1] - ny], [s.p0[0] - nx, s.p0[1] - ny]], z0: s.z0, z1: s.z1 };
  }
  return null;
}
const boxOf = (P: Pt[]) => ({ x0: Math.min(...P.map((p) => p[0])), x1: Math.max(...P.map((p) => p[0])), y0: Math.min(...P.map((p) => p[1])), y1: Math.max(...P.map((p) => p[1])) });
const areaOf = (P: Pt[]) => Math.abs(P.reduce((a, p, i) => a + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0)) / 2;

export class GrassLayer {
  readonly group = new THREE.Group();
  /** Bagian yang tidak ikut Render Foto secara langsung (diganti `photo()`). */
  readonly meshes: THREE.InstancedMesh[] = [];

  /** `items` = bagian yang sedang tampil di layar; `real` = mode Realistis / Super Realistis. */
  constructor(items: Item3[], private mobile: boolean, real: boolean, patch?: (m: THREE.Material) => void) {
    this.group.name = 'grass';
    const lawns = items.filter((it) => it.blade && it.solid.type === 'prism');
    const total = lawns.reduce((a, it) => a + areaOf((it.solid as Extract<Solid3, { type: 'prism' }>).poly), 0);
    if (total < 0.01) return;
    const lim = mobile ? 'hp' : 'pc';
    const dense = Math.min(DENSE[lim], MAX[lim] / total);
    const step = 1 / Math.sqrt(dense);
    // Rumput yang sangat luas: rumpunnya lebih jarang, jadi dilebarkan supaya tanahnya tetap tertutup.
    const wide = Math.min(2.4, Math.max(1, Math.sqrt(DENSE.pc / dense)));
    const cover = items.flatMap((it) => {
      if (it.blade || !(it.kind === 'FLOOR' || it.kind === 'LAND' || it.kind === 'SAN' || it.kind === 'STAIR')) return [];
      const q = footprint(it.solid);
      return q ? [{ ...q, ...boxOf(q.poly) }] : [];
    });
    const groups = new Map<string, { mat: string; h: number; color: string; at: THREE.Matrix4[]; tone: number[] }>();
    const [m4, q, v, sc, up] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)];
    for (const it of lawns) {
      const s = it.solid as Extract<Solid3, { type: 'prism' }>;
      const B = boxOf(s.poly);
      const near = cover.filter((o) => o.z1 > s.z1 - 0.02 && o.z0 < s.z1 + 0.05 && o.x1 > B.x0 && o.x0 < B.x1 && o.y1 > B.y0 && o.y0 < B.y1);
      const key = `${it.blade!.mat}|${it.blade!.h}|${it.color}`;
      const g = groups.get(key) ?? { mat: it.blade!.mat, h: it.blade!.h, color: it.color ?? '#7ba04a', at: [], tone: [] };
      groups.set(key, g);
      // Letak & acaknya tetap per titik denah, jadi rumput tidak berpindah saat model dibangun ulang.
      for (let i = Math.floor(B.x0 / step); i * step < B.x1; i++)
        for (let j = Math.floor(B.y0 / step); j * step < B.y1; j++) {
          const r = rng((i * 73856093) ^ (j * 19349663));
          const x = (i + r()) * step;
          const y = (j + r()) * step;
          if (!pointInPoly(s.poly, x, y) || s.holes?.some((h) => pointInPoly(h, x, y))) continue;
          if (near.some((o) => x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1 && pointInPoly(o.poly, x, y) && !o.holes?.some((h) => pointInPoly(h, x, y)))) continue;
          q.setFromAxisAngle(up, r() * Math.PI * 2);
          const k = 0.85 + 0.3 * r();
          m4.compose(v.set(x, s.z1 + tiltAt(s.tilt, x, y) - 0.002, y), q, sc.set(k, k, k));
          g.at.push(m4.clone());
          // Bercak lebar yang lembut + sedikit acak, seperti rumput sungguhan.
          g.tone.push(0.94 + 0.08 * Math.sin(x * 1.7 + Math.sin(y * 1.1) * 1.3) * Math.cos(y * 1.5) + 0.12 * (r() - 0.5));
        }
    }
    for (const g of groups.values()) {
      if (!g.at.length) continue;
      const mat = real
        ? new THREE.MeshStandardMaterial({ vertexColors: true, color: new THREE.Color(g.color).multiplyScalar(0.92), roughness: 0.9, side: THREE.DoubleSide })
        : new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(g.color), side: THREE.DoubleSide });
      // Sisi belakang helai diterangi sama dengan depannya (tanpa ini separuh helai tampak hitam).
      if (real)
        mat.onBeforeCompile = (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
        };
      patch?.(mat);
      const im = new THREE.InstancedMesh(tuft(g.mat, g.h, step * 0.75, wide), mat, g.at.length);
      const c = new THREE.Color();
      g.at.forEach((m, i) => {
        im.setMatrixAt(i, m);
        const t = g.mat === 'SINTETIS' ? 1 : g.tone[i];
        im.setColorAt(i, c.setRGB(t, t, t * 0.94));
      });
      im.receiveShadow = real;
      im.raycast = () => {};
      im.computeBoundingSphere();
      this.meshes.push(im);
      this.group.add(im);
    }
  }

  /** Render Foto tidak mengenal gambar berulang: rumpunnya disatukan menjadi satu bentuk, paling banyak `max` rumpun. */
  photo(max = 9000): THREE.Group {
    const out = new THREE.Group();
    const n = this.meshes.reduce((a, m) => a + m.count, 0);
    const every = Math.max(1, n / max);
    for (const im of this.meshes) {
      const src = im.geometry;
      const [p, nr, cl] = ['position', 'normal', 'color'].map((k) => src.getAttribute(k) as THREE.BufferAttribute);
      const count = Math.floor(im.count / every);
      const [P, N, C] = [0, 1, 2].map(() => new Float32Array(count * p.count * 3));
      const [m, v, c] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Color()];
      let o = 0;
      for (let i = 0; i < count; i++) {
        const k = Math.floor(i * every);
        im.getMatrixAt(k, m);
        im.getColorAt(k, c);
        for (let j = 0; j < p.count; j++, o += 3) {
          v.fromBufferAttribute(p, j).applyMatrix4(m).toArray(P, o);
          v.fromBufferAttribute(nr, j).transformDirection(m).toArray(N, o);
          C[o] = cl.getX(j) * c.r;
          C[o + 1] = cl.getY(j) * c.g;
          C[o + 2] = cl.getZ(j) * c.b;
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      g.setAttribute('color', new THREE.BufferAttribute(C, 3));
      out.add(new THREE.Mesh(g, im.material));
    }
    return out;
  }

  dispose() {
    for (const m of this.meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
    this.meshes.length = 0;
    this.group.clear();
  }
}
