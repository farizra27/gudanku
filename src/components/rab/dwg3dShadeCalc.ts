/**
 * 1 Jan: peta penghalang lampu. three.js menerangi semua bidang dalam jangkauan lampu tanpa memeriksa dinding, jadi cahaya
 * dan kilapnya di lantai menembus ke ruangan sebelah. Di sini tiap lampu menembakkan sinar ke segala arah sekali saja dan
 * mencatat bidang dinding/pelat terdekat serta daun pintu di depannya. Murni hitungan (Web Worker), koordinat three.
 */
import * as THREE from 'three';
import { MeshBVH, SAH } from 'three-mesh-bvh';

export interface ShadeJob {
  id: number;
  /** Segitiga (9 angka tiap segitiga) bidang padat & daun pintu/jendela dalam keadaan tertutup. */
  solid: Float32Array;
  doors: Float32Array;
  /** Nomor pintu tiap segitiga `doors`. */
  doorOf: Uint16Array;
  /** Titik lampu (xyz). */
  lamps: Float32Array;
  /** Sisi peta tiap lampu (texel). */
  size: number;
}
export interface ShadeMap {
  id: number;
  size: number;
  /**
   * Setengah presisi, dua lapis size × size per lampu. Lapis 1 = bidang penghalang (normal ke arah lampu + jaraknya dari
   * lampu), lapis 2 = bidang daun pintu (normal x, normal z, jarak, nomor pintu; −1 = tidak ada). Yang disimpan bidangnya,
   * bukan jarak sinarnya, supaya sudut ruangan & lantai yang disinari miring tidak bergerigi.
   */
  data: Uint16Array;
  /** 0 = titik lampu ada di dalam dinding; petanya tidak bisa dipakai. */
  ok: Uint8Array;
}

/** Lebih jauh dari jangkauan lampu mana pun. */
export const FAR = 60;

/** Texel peta oktahedral → arah (kebalikan rumus di dwg3dShade). */
export function octDir(x: number, y: number, size: number, out: THREE.Vector3) {
  const [u, v] = [((x + 0.5) / size) * 2 - 1, ((y + 0.5) / size) * 2 - 1];
  const h = 1 - Math.abs(u) - Math.abs(v);
  if (h >= 0) out.set(u, h, v);
  else out.set((1 - Math.abs(v)) * (u >= 0 ? 1 : -1), h, (1 - Math.abs(u)) * (v >= 0 ? 1 : -1));
  return out.normalize();
}

const bvh = (pos: Float32Array) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // Tanpa mengacak urutan segitiga: nomor muka dipakai untuk mencari pintunya.
  return new MeshBVH(g, { strategy: SAH, indirect: true });
};

/** Bidang yang kena sinar: normal menghadap lampu & jaraknya dari lampu. Tidak kena apa-apa = selalu di depan bidang. */
const plane = (hit: THREE.Intersection | null | undefined, ray: THREE.Ray): [number, number, number, number] => {
  if (!hit?.face) return [0, 0, 0, 1];
  const n = hit.face.normal;
  const c = n.dot(ray.direction);
  const s = c > 0 ? -1 : 1;
  return [n.x * s, n.y * s, n.z * s, Math.abs(c) * hit.distance];
};

export function shadeMap(job: ShadeJob): ShadeMap | null {
  const { size } = job;
  const L = job.lamps.length / 3;
  if (!L || job.solid.length < 9) return null;
  const solid = bvh(job.solid);
  const doors = job.doors.length >= 9 ? bvh(job.doors) : null;
  const data = new Uint16Array(L * size * size * 8);
  const ok = new Uint8Array(L);
  const half = THREE.DataUtils.toHalfFloat;
  const ray = new THREE.Ray();
  for (let l = 0; l < L; l++) {
    ray.origin.fromArray(job.lamps, l * 3);
    let back = 0;
    let w = l * size * size * 8;
    let v = w + size * size * 4;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        octDir(x, y, size, ray.direction);
        const hit = solid.raycastFirst(ray, THREE.DoubleSide, 0, FAR);
        if (hit?.face && hit.distance < 0.6 && hit.face.normal.dot(ray.direction) > 0) back++;
        const q = doors?.raycastFirst(ray, THREE.DoubleSide, 0, hit ? hit.distance : FAR);
        const [a, b] = [plane(hit, ray), plane(q, ray)];
        for (const k of a) data[w++] = half(k);
        for (const k of [b[0], b[2], b[3], q ? job.doorOf[q.faceIndex!] : -1]) data[v++] = half(k);
      }
    ok[l] = back < size * size * 0.6 ? 1 : 0;
  }
  return { id: job.id, size, data, ok };
}
