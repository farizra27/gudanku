/**
 * 30 Des: memasang hasil dwg3dDayCalc ke bahan mode Realistis & Super Realistis. Cahaya langit (hemisphere + environment)
 * tiap piksel dikalikan bagian langit yang benar-benar sampai ke sana, jadi makin jauh dari jendela makin gelap. Matahari
 * (sudah punya bayangan) dan lampu tidak diubah. Selama belum selesai dihitung, tampilannya memakai hasil sebelumnya.
 */
import * as THREE from 'three';
import type { Item3 } from '@/lib/rab/rab3d';
import type { DayGrid, DayJob } from './dwg3dDayCalc';

/** Benda yang menahan cahaya langit. Perabot, pipa & lampu diabaikan: kecil, dan sering digeser. */
export const SOLID: Item3['kind'][] = ['WALL', 'FLOOR', 'ROOF', 'KUDA', 'STAIR', 'BEAM', 'COLUMN', 'TOPIAN', 'LISP', 'ROSTER', 'CEIL'];

const HEAD = /* glsl */ `
uniform highp sampler3D dayTex;
uniform highp sampler3D dayMask;
uniform vec3 dayMin;
uniform vec3 dayInv;
uniform vec3 dayStep;
uniform float dayK;
uniform float dayLow;
/** Bagian cahaya langit yang sampai ke titik p bermuka n: 1 = halaman terbuka. */
float dayAt(vec3 p, vec3 n) {
  if (dayK <= 0.0) return 1.0;
  // Dibaca satu langkah di depan muka bidang, jadi titik di balik dinding tidak ikut.
  vec3 q = (p + n * dayStep - dayMin) * dayInv;
  if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0;
  float w = texture(dayMask, q).r;
  if (w < 0.04) return 1.0;
  vec4 s = texture(dayTex, q) / w;
  float e = max(s.a + 2.0 * dot(s.rgb, n), s.a * 0.35) / (0.65 + 0.35 * n.y);
  // Mata & kamera memampatkan beda terang, dan ruangan yang masih kebagian sedikit cahaya tetap remang supaya terbaca.
  // Ruangan yang tidak dicapai langit sama sekali (mis. kamar mandi tanpa jendela) dibiarkan hampir gelap (dayLow).
  float k = clamp(e, 0.0, 1.0);
  return mix(1.0, mix(dayLow, max(dayLow, 0.09), smoothstep(0.0002, 0.0015, k)) + 0.91 * pow(k, 0.55), dayK);
}
`;
const BODY = /* glsl */ `
  vec3 dayP = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
  float dayF = dayAt(dayP, normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz));
  // Tepi pelat & dinding yang mengintip di celah sambungan menghadap ke luar rumah; tanpa ini tampak sebagai bintik putih.
  dayF = min(dayF, dayLow + 2.0 * dayAt(dayP, normalize(cameraPosition - dayP)));
  {
    // Di dalam rumah birunya langit bercampur pantulan dinding & lantai yang hangat.
    vec3 dayTint = mix(vec3(1.1, 1.0, 0.86), vec3(1.0), smoothstep(0.35, 0.95, dayF)) * dayF;
    irradiance *= dayTint;
    iblIrradiance *= dayTint;
    radiance *= dayTint;
    clearcoatRadiance *= dayTint;
  #ifdef DAY_GLOW
    totalEmissiveRadiance *= dayF;
  #endif
  }
`;

const blank = (rgba: boolean) => {
  const t = new THREE.Data3DTexture(new Uint8Array(rgba ? [0, 0, 0, 255] : [255]), 1, 1, 1);
  t.format = rgba ? THREE.RGBAFormat : THREE.RedFormat;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
};

/** Semua segitiga mesh menurut saringan, dalam koordinat dunia tanpa gerak daun pintu. */
export function soup(list: { mesh: THREE.Mesh }[]): Float32Array {
  let n = 0;
  for (const { mesh: { geometry: g } } of list) n += g.index ? g.index.count : g.attributes.position.count;
  const out = new Float32Array(n * 3);
  let w = 0;
  for (const { mesh: { geometry: g } } of list) {
    const p = g.attributes.position;
    const ix = g.index;
    for (let i = 0, m = ix ? ix.count : p.count; i < m; i++) {
      const k = ix ? ix.getX(i) : i;
      out[w++] = p.getX(k);
      out[w++] = p.getY(k);
      out[w++] = p.getZ(k);
    }
  }
  return out;
}
/** Sidik bentuk, supaya memilih ruangan atau mengganti warna tidak menghitung ulang. */
export function mark(a: Float32Array, h = 2166136261): number {
  for (let i = 0; i < a.length; i++) h = Math.imul(h ^ Math.round(a[i] * 500), 16777619);
  return h;
}

export class Daylight {
  private u = {
    dayTex: { value: blank(true) },
    dayMask: { value: blank(false) },
    dayMin: { value: new THREE.Vector3() },
    dayInv: { value: new THREE.Vector3(1, 1, 1) },
    dayStep: { value: new THREE.Vector3() },
    dayK: { value: 0 },
    dayLow: { value: 0.09 },
  };
  private done = new WeakSet<THREE.Material>();
  private worker: Worker | null = null;
  private dead = typeof Worker === 'undefined';
  private seq = 0;
  private key = '';
  private timer = 0;
  private ready = false;
  /** 0 = cahaya merata seperti dulu … 1 = penuh. */
  private want = 1;

  constructor(
    private mobile: boolean,
    private changed: () => void,
  ) {}

  /** Hitung ulang bila dinding, lantai, atap, atau bukaan berubah. */
  setParts(parts: { it: Item3; mesh: THREE.Mesh }[], door: 'AUTO' | 'OPEN' | 'CLOSED', strict: boolean) {
    if (this.dead) return;
    const solid = soup(parts.filter(({ it }) => SOLID.includes(it.kind) && !it.low && it.floor > -90));
    const doors = soup(parts.filter(({ it }) => it.kind === 'LEAF' && !!it.op && door !== 'OPEN'));
    const slabs = parts.filter(({ it }) => it.kind === 'FLOOR' && it.floor > -90);
    const low = Math.min(...slabs.map(({ it }) => it.floor));
    let floorY = -Infinity;
    for (const { it, mesh } of slabs) {
      if (it.floor !== low) continue;
      mesh.geometry.computeBoundingBox();
      floorY = Math.max(floorY, mesh.geometry.boundingBox!.max.y);
    }
    const key = `${mark(doors, mark(solid))}|${solid.length}|${door}|${strict}`;
    if (key === this.key) return;
    this.key = key;
    window.clearTimeout(this.timer);
    // Saat titik ruangan sedang diseret, tunggu sampai berhenti.
    this.timer = window.setTimeout(() => this.start({ id: ++this.seq, solid, doors, pass: door === 'CLOSED' ? 0.04 : 0.4, cell: 0.28, floorY, strict, rays: this.mobile ? 40 : 64 }), this.ready ? 500 : 0);
  }

  private start(job: DayJob) {
    // Hitungan lama yang belum selesai sudah tidak berguna.
    this.worker?.terminate();
    try {
      this.worker = new Worker(new URL('./dwg3dDay.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      this.dead = true;
      return;
    }
    const w = this.worker;
    const stop = () => {
      w.terminate();
      if (this.worker === w) this.worker = null;
    };
    w.onerror = (e) => {
      console.warn('[Dwg3D] cahaya dalam rumah gagal dihitung', e.message);
      stop();
    };
    w.onmessage = (e: MessageEvent<(DayGrid | { id: number }) & { last: boolean }>) => {
      if (e.data.last) stop();
      if (e.data.id === this.seq && 'light' in e.data) this.put(e.data);
    };
    w.postMessage(job, [job.solid.buffer, job.doors.buffer]);
  }

  private put(g: DayGrid) {
    const [nx, ny, nz] = g.dims;
    const half = new Uint16Array(g.light.length);
    for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(g.light[i]);
    const tex = (d: Uint16Array | Uint8Array, rgba: boolean) => {
      const t = new THREE.Data3DTexture(d as Uint8Array<ArrayBuffer>, nx, ny, nz);
      t.format = rgba ? THREE.RGBAFormat : THREE.RedFormat;
      t.type = rgba ? THREE.HalfFloatType : THREE.UnsignedByteType;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.unpackAlignment = 1;
      t.needsUpdate = true;
      return t;
    };
    const u = this.u;
    u.dayTex.value.dispose();
    u.dayMask.value.dispose();
    u.dayTex.value = tex(half, true);
    u.dayMask.value = tex(g.mask.map((v) => v * 255), false);
    u.dayStep.value.set(...g.step);
    // Titik kisi berada di tengah texel.
    u.dayMin.value.set(g.min[0] - g.step[0] / 2, g.min[1] - g.step[1] / 2, g.min[2] - g.step[2] / 2);
    u.dayInv.value.set(1 / (nx * g.step[0]), 1 / (ny * g.step[1]), 1 / (nz * g.step[2]));
    this.ready = true;
    this.changed();
  }

  /** 0 = belum ada hitungan … 1 = penuh. */
  get on() {
    return this.u.dayK.value;
  }

  /** Terang tersisa di ruangan yang tidak dicapai langit sama sekali. */
  set low(v: number) {
    this.u.dayLow.value = v;
  }

  /** Kekuatan yang dituju (lebih lemah saat rumah dilihat dari atas tanpa atap). */
  aim(k: number) {
    this.want = k;
  }
  /** Berubah perlahan. true = perlu digambar lagi. */
  step(dt: number): boolean {
    const to = this.ready ? this.want : 0;
    const k = this.u.dayK;
    if (Math.abs(to - k.value) < 0.004) {
      const moved = k.value !== to;
      k.value = to;
      return moved;
    }
    k.value += (to - k.value) * Math.min(1, dt * 5);
    return true;
  }

  /** Tempelkan ke semua bahan di bawah `root` (sekali per bahan). */
  dress(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      for (const x of Array.isArray(m) ? m : m ? [m] : []) this.patch(x);
    });
  }

  patch(mat: THREE.Material) {
    if (!(mat instanceof THREE.MeshStandardMaterial) || this.done.has(mat)) return;
    this.done.add(mat);
    const glow = !!mat.userData.skyGlow;
    const prev = mat.onBeforeCompile;
    const key = mat.customProgramCacheKey();
    mat.onBeforeCompile = (sh, r) => {
      prev.call(mat, sh, r);
      Object.assign(sh.uniforms, this.u);
      sh.fragmentShader = `#define DAY_ON\n${glow ? '#define DAY_GLOW\n' : ''}${sh.fragmentShader}`
        .replace('#include <common>', `#include <common>\n${HEAD}`)
        .replace('#include <lights_fragment_end>', `${BODY}\n#include <lights_fragment_end>`);
    };
    mat.customProgramCacheKey = () => `${key}|day${glow ? 1 : 0}`;
    mat.needsUpdate = true;
  }

  dispose() {
    window.clearTimeout(this.timer);
    this.worker?.terminate();
    this.u.dayTex.value.dispose();
    this.u.dayMask.value.dispose();
  }
}
