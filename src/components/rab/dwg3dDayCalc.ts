/**
 * 30 Des: cahaya langit di dalam rumah (Realistis & Super Realistis). three.js memberi cahaya langit yang sama rata ke
 * semua bidang, jadi ruangan tanpa jendela seterang halaman. Di sini tiap titik kisi di bawah atap menembakkan sinar ke
 * segala arah: yang lolos lewat jendela/pintu membawa cahaya langit, yang mengenai dinding membawa pantulannya. Hasilnya
 * terang + arah datangnya cahaya per titik. Murni hitungan (dijalankan di Web Worker), koordinat three (y ke atas).
 */
import * as THREE from 'three';
import { MeshBVH, SAH } from 'three-mesh-bvh';

export interface DayJob {
  id: number;
  /** Segitiga (9 angka tiap segitiga) bidang padat, dan daun pintu/jendela yang tidak tembus cahaya. */
  solid: Float32Array;
  doors: Float32Array;
  /** Bagian cahaya yang lolos melewati daun tertutup (0 = pintu selalu tertutup). */
  pass: number;
  cell: number;
  /** Muka tertinggi pelat lantai terbawah: di bawah pelat itu hanya tanah. */
  floorY: number;
  /** Super Realistis: cahaya halaman tidak terbaca menembus dinding tipis. Realistis memakai hitungan ringan sebelum PR 315. */
  strict: boolean;
  rays: number;
}
export interface DayGrid {
  id: number;
  dims: [number, number, number];
  /** Titik kisi pertama & jarak antar titik (m). */
  min: [number, number, number];
  step: [number, number, number];
  /** Per titik: arah cahaya × terang (xyz) + terang (w), sudah dikali bobot. */
  light: Float32Array;
  /** 1 = titik terhitung, 0 = di dalam dinding / tepat di luar dinding (tidak dipakai). */
  mask: Uint8Array;
}

/** Terang tanah & halaman terhadap langit, dan pantulan dinding/lantai dalam rumah. */
const GROUND = 0.3;
const OUTSIDE = 0.35;
const ALBEDO = 0.62;

const geomOf = (pos: Float32Array) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new MeshBVH(g, { strategy: SAH });
};

export function dayGrid(job: DayJob): DayGrid | null {
  if (job.solid.length < 9) return null;
  const solid = geomOf(job.solid);
  const doors = job.doors.length >= 9 ? geomOf(job.doors) : null;
  const box = solid.getBoundingBox(new THREE.Box3());
  // Rumah besar: jarak titik direnggangkan supaya hitungannya tetap singkat.
  const h = Math.max(job.cell, Math.sqrt(((box.max.x - box.min.x) * (box.max.z - box.min.z)) / 5500));
  const step: [number, number, number] = [h, 0.6, h];
  const min: [number, number, number] = [box.min.x - h * 1.5, box.min.y - 0.25, box.min.z - h * 1.5];
  const dims = [0, 1, 2].map((i) => Math.min(192, Math.ceil((box.max.getComponent(i) - min[i]) / step[i]) + 3)) as [number, number, number];
  const [nx, ny, nz] = dims;
  const N = nx * ny * nz;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const ray = new THREE.Ray();
  const { origin: o, direction: d } = ray;
  const put = (c: number) => o.set(min[0] + (c % nx) * step[0], min[1] + (Math.floor(c / nx) % ny) * step[1], min[2] + Math.floor(c / nx / ny) * step[2]);

  // Titik yang tertutup atap/pelat di atasnya.
  const covered = new Uint8Array(N);
  const under = new Uint8Array(N);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      put(at(i, 0, k));
      d.set(0, 1, 0);
      let top = -Infinity;
      let low = Infinity;
      for (const q of solid.raycast(ray, THREE.DoubleSide)) {
        top = Math.max(top, q.point.y);
        low = Math.min(low, q.point.y);
      }
      for (let j = 0; j < ny; j++) {
        const y = min[1] + j * step[1];
        if (y < top) covered[at(i, j, k)] = 1;
        if (y < low && low < job.floorY) under[at(i, j, k)] = 1;
      }
    }
  // Titik luar yang bersebelahan dengan titik tertutup ikut dihitung bila tidak terhalang (tepi teras, depan jendela);
  // yang terhalang dinding dibuang supaya terang halaman tidak merembes ke dalam.
  const state = new Uint8Array(N); // 0 luar, 1 dihitung, 2 dibuang
  const probes: number[] = [];
  for (let c = 0; c < N; c++) {
    if (covered[c]) {
      if (under[c]) {
        state[c] = 2;
        continue;
      }
      state[c] = 1;
      probes.push(c);
      continue;
    }
    const [i, j, k] = [c % nx, Math.floor(c / nx) % ny, Math.floor(c / nx / ny)];
    let near = false;
    let open = false;
    for (let q = 0; q < 27 && !open; q++) {
      const [a, b, e] = [i + (q % 3) - 1, j + (Math.floor(q / 3) % 3) - 1, k + Math.floor(q / 9) - 1];
      if (a < 0 || b < 0 || e < 0 || a >= nx || b >= ny || e >= nz || !covered[at(a, b, e)]) continue;
      near = true;
      put(c);
      d.set((a - i) * step[0], (b - j) * step[1], (e - k) * step[2]);
      const len = d.length();
      d.divideScalar(len);
      open = !solid.raycastFirst(ray, THREE.DoubleSide, 0, len);
    }
    if (!near) continue;
    state[c] = open ? 1 : 2;
    if (open) probes.push(c);
  }

  // Arah sinar merata di bola; diputar acak per titik, lalu sisa bintiknya dihaluskan antar tetangga.
  const R = job.rays;
  const P = probes.length;
  const dirs = Array.from({ length: R }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / R;
    const a = i * 2.399963;
    const r = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  });
  const slot = new Int32Array(N).fill(-1);
  probes.forEach((c, i) => (slot[c] = i));
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  const spin = new THREE.Quaternion();
  const sky = new Float32Array(P * 4);
  /** Titik di dekat tempat sinar mendarat (pantulan dibaca dari sana), dan arahnya. */
  const land = new Int32Array(P * R).fill(-1);
  const turn = new Float32Array(P * 4);
  const p = new THREE.Vector3();
  const [OUT, DARK] = [-1, -2];
  /**
   * Titik kisi tempat pantulan dibaca: yang terdekat dari p dan berada di sisi bidang yang sama dengan sinarnya. Tanpa syarat
   * sisi itu, dinding batas & dinding luar yang tipis terbaca dari titik halaman di baliknya, jadi ruangan tanpa jendela
   * tetap mendapat cahaya luar. OUT = bidang itu ada di luar rumah, DARK = tidak ada titik yang cocok.
   */
  const landing = (hit: THREE.Vector3, nor: THREE.Vector3 | undefined, dir: THREE.Vector3, q: THREE.Vector3) => {
    const side = nor ? -Math.sign(nor.dot(dir)) : 0;
    const [i0, j0, k0] = [Math.floor((q.x - min[0]) / step[0]), Math.floor((q.y - min[1]) / step[1]), Math.floor((q.z - min[2]) / step[2])];
    let best = Infinity;
    let out = DARK;
    for (let c = 0; c < 8; c++) {
      const [i, j, k] = [i0 + (c & 1), j0 + ((c >> 1) & 1), k0 + (c >> 2)];
      const [x, y, z] = [min[0] + i * step[0], min[1] + j * step[1], min[2] + k * step[2]];
      if (nor && ((x - hit.x) * nor.x + (y - hit.y) * nor.y + (z - hit.z) * nor.z) * side <= 0) continue;
      const far = (x - q.x) ** 2 + (y - q.y) ** 2 + (z - q.z) ** 2;
      if (far >= best) continue;
      const cell = i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : at(i, j, k);
      if (cell >= 0 && covered[cell] && slot[cell] < 0) continue;
      best = far;
      out = cell >= 0 && covered[cell] ? slot[cell] : OUT;
    }
    return out;
  };
  probes.forEach((c, n) => {
    spin.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    spin.toArray(turn, n * 4);
    put(c);
    let back = 0;
    let hits = 0;
    for (let r = 0; r < R; r++) {
      d.copy(dirs[r]).applyQuaternion(spin);
      const hit = solid.raycastFirst(ray, THREE.DoubleSide);
      let L = d.y > 0 ? 1 : GROUND;
      let t = 1;
      if (doors) {
        const q = doors.raycastFirst(ray, THREE.DoubleSide, 0, hit ? hit.distance : Infinity);
        if (q) t = job.pass;
      }
      if (hit) {
        hits++;
        if (hit.face && hit.face.normal.dot(d) > 0) back++;
        let s = OUT;
        if (job.strict) {
          p.copy(hit.point).addScaledVector(d, -Math.min(h, hit.distance));
          s = landing(hit.point, hit.face?.normal, d, p);
          // Kena sisi belakang bidang = titik ini menempel di dalam badan dinding; bukan cahaya halaman.
          if (s === OUT && hit.face && hit.face.normal.dot(d) > 0) s = DARK;
        } else {
          p.copy(hit.point).addScaledVector(d, -h);
          const [i, j, k] = [Math.round((p.x - min[0]) / step[0]), Math.round((p.y - min[1]) / step[1]), Math.round((p.z - min[2]) / step[2])];
          const cell = i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : at(i, j, k);
          if (cell >= 0 && covered[cell]) s = slot[cell];
        }
        if (s !== OUT) {
          if (t === 1 && s !== DARK) land[n * R + r] = s;
          L = 0;
        } else L = OUTSIDE;
      }
      L *= t;
      sky[n * 4] += L * d.x;
      sky[n * 4 + 1] += L * d.y;
      sky[n * 4 + 2] += L * d.z;
      sky[n * 4 + 3] += L;
    }
    for (let q = 0; q < 4; q++) sky[n * 4 + q] /= R;
    // Titik di dalam badan dinding/pelat hanya melihat sisi belakang bidang.
    if (hits > R * 0.8 && back > hits * 0.6) state[c] = 2;
  });

  // Tetangga yang tidak terhalang dinding, untuk menghaluskan.
  const link = new Int32Array(P * 6).fill(-1);
  probes.forEach((c, n) => {
    if (state[c] !== 1) return;
    const ijk = [c % nx, Math.floor(c / nx) % ny, Math.floor(c / nx / ny)];
    for (let q = 0; q < 6; q++) {
      const [ax, s] = [q >> 1, q & 1 ? 1 : -1];
      const to = [...ijk];
      to[ax] += s;
      if (to[ax] < 0 || to[ax] >= dims[ax]) continue;
      const m = slot[at(to[0], to[1], to[2])];
      if (m < 0 || state[probes[m]] !== 1) continue;
      put(c);
      d.set(0, 0, 0).setComponent(ax, s);
      if (!solid.raycastFirst(ray, THREE.DoubleSide, 0, step[ax])) link[n * 6 + q] = m;
    }
  });
  const smooth = (src: Float32Array, times: number) => {
    let a = src;
    for (let t = 0; t < times; t++) {
      const b = new Float32Array(a.length);
      for (let n = 0; n < P; n++) {
        let w = 2;
        for (let v = 0; v < 4; v++) b[n * 4 + v] = 2 * a[n * 4 + v];
        for (let q = 0; q < 6; q++) {
          const m = link[n * 6 + q];
          if (m < 0) continue;
          w++;
          for (let v = 0; v < 4; v++) b[n * 4 + v] += a[m * 4 + v];
        }
        for (let v = 0; v < 4; v++) b[n * 4 + v] /= w;
      }
      a = b;
    }
    return a;
  };
  const direct = smooth(sky, 2);
  let all = direct;
  const total = new Float32Array(direct);
  // Tiga kali pantulan: dari dinding, lantai & plafon yang sudah kena cahaya.
  for (let b = 0; b < 3; b++) {
    const next = new Float32Array(P * 4);
    for (let n = 0; n < P; n++) {
      spin.fromArray(turn, n * 4);
      for (let r = 0; r < R; r++) {
        const s = land[n * R + r];
        if (s < 0) continue;
        d.copy(dirs[r]).applyQuaternion(spin);
        // Cahaya yang jatuh di bidang itu ≈ terang rata-rata di depannya, dari arah yang dihadapnya.
        const L = (ALBEDO * Math.max(0.2 * all[s * 4 + 3], all[s * 4 + 3] - (all[s * 4] * d.x + all[s * 4 + 1] * d.y + all[s * 4 + 2] * d.z))) / R;
        next[n * 4] += L * d.x;
        next[n * 4 + 1] += L * d.y;
        next[n * 4 + 2] += L * d.z;
        next[n * 4 + 3] += L;
      }
    }
    all = smooth(next, 1);
    for (let i = 0; i < total.length; i++) total[i] += all[i];
  }

  const light = new Float32Array(N * 4);
  const mask = new Uint8Array(N);
  for (let c = 0; c < N; c++) {
    if (state[c] === 2) continue;
    mask[c] = 1;
    const n = slot[c];
    if (n < 0) {
      // Halaman terbuka: langit penuh di atas, tanah di bawah.
      light[c * 4 + 1] = (1 - GROUND) / 4;
      light[c * 4 + 3] = (1 + GROUND) / 2;
    } else for (let v = 0; v < 4; v++) light[c * 4 + v] = total[n * 4 + v];
  }
  return { id: job.id, dims, min, step, light, mask };
}
