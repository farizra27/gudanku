/**
 * 1 Jan: memasang peta penghalang lampu (dwg3dShadeCalc) ke bahan mode Realistis & Super Realistis. Cahaya, kilap, dan
 * pantulan lampu berhenti di dinding & pelat, dan hanya lewat pintu sebanyak bukaannya. Selama peta belum selesai dihitung
 * (atau perangkat tidak mendukung), lampu tampil seperti sebelumnya.
 */
import * as THREE from 'three';
import type { Item3 } from '@/lib/rab/rab3d';
import { mark, SOLID, soup } from './dwg3dDay';
import type { ShadeJob, ShadeMap } from './dwg3dShadeCalc';

/** Pintu yang bukaannya dilacak; pintu selebihnya dianggap tertutup. */
const MAX_DOOR = 128;

{
  // Dipasang tepat setelah terang lampu di titik itu dihitung, jadi cahaya baur, kilap & pantulannya ikut terhalang.
  const src = THREE.ShaderChunk.lights_fragment_begin;
  const call = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
  if (src.includes(call) && !src.includes('LAMP_SHADE'))
    THREE.ShaderChunk.lights_fragment_begin = src.replace(
      call,
      `${call}\n\t\t#ifdef LAMP_SHADE\n\t\tif ( directLight.visible ) directLight.color *= lampSeen( UNROLLED_LOOP_INDEX, pointLight.position - geometryPosition, nonPerturbedNormal );\n\t\t#endif`,
    );
}

const HEAD = /* glsl */ `
uniform highp sampler2DArray shTex;
uniform float shLayer[SH_LAMPS];
// Sumber cahaya diturunkan dari letak lampunya (Pendar lampu), sedangkan petanya dihitung dari letak lampu.
uniform float shDrop[SH_LAMPS];
uniform vec4 shDoor[${MAX_DOOR / 4}];
/** Titik w (dari lampu) terhalang bidang n·x + d = 0: di baliknya & lebih jauh dari titik yang kena sinar texel u. */
bool lampHid(vec3 w, float far, vec3 u, vec3 n, float d) {
  return dot(w, n) + d < -0.03 && far * -dot(u, n) > d + 0.03 * -dot(u, n);
}
/** Bagian cahaya lampu i yang sampai: toLamp di ruang kamera. */
float lampSeen(int i, vec3 toLamp, vec3 n) {
  int layer = int(shLayer[i]) * 2;
  if (layer < 0) return 1.0;
  int S = textureSize(shTex, 0).x;
  // Digeser menjauhi permukaannya selebar ±1 texel, supaya tepi cembung (anak tangga, tiang) tidak bergerigi.
  vec3 w = (vec4(n * (0.01 + 3.0 / float(S) * length(toLamp)) - toLamp, 0.0) * viewMatrix).xyz;
  w.y -= shDrop[i];
  vec3 v = w / (abs(w.x) + abs(w.y) + abs(w.z));
  vec2 o = v.y >= 0.0 ? v.xz : (1.0 - abs(v.zx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.z >= 0.0 ? 1.0 : -1.0);
  vec2 p = (o * 0.5 + 0.5) * float(S) - 0.5;
  ivec2 b = ivec2(floor(p));
  vec2 f = fract(p);
  float sum = 0.0;
  float far = length(w);
  for (int k = 0; k < 4; k++) {
    ivec2 c = ivec2(k & 1, k >> 1);
    ivec2 t = b + c;
    // Tepi peta oktahedral menyambung ke sisi yang sama, terbalik.
    if (t.x < 0 || t.x >= S) t = ivec2(t.x < 0 ? 0 : S - 1, S - 1 - t.y);
    if (t.y < 0 || t.y >= S) t = ivec2(S - 1 - t.x, t.y < 0 ? 0 : S - 1);
    t = clamp(t, ivec2(0), ivec2(S - 1));
    // Arah sinar texel ini = octDir di dwg3dShadeCalc.
    vec2 e = (vec2(t) + 0.5) / float(S) * 2.0 - 1.0;
    vec3 u = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y);
    if (u.y < 0.0) u.xz = (1.0 - abs(e.yx)) * vec2(e.x >= 0.0 ? 1.0 : -1.0, e.y >= 0.0 ? 1.0 : -1.0);
    u = normalize(u);
    vec4 m = texelFetch(shTex, ivec3(t, layer), 0);
    if (lampHid(w, far, u, m.xyz, m.w)) continue;
    vec4 q = texelFetch(shTex, ivec3(t, layer + 1), 0);
    float s = 1.0;
    if (q.w > -0.5 && lampHid(w, far, u, vec3(q.x, 0.0, q.y), q.z)) {
      int n = int(q.w + 0.5);
      s = n < ${MAX_DOOR} ? shDoor[n >> 2][n & 3] : 0.0;
    }
    vec2 g = mix(1.0 - f, f, vec2(c));
    sum += s * g.x * g.y;
  }
  return sum;
}
`;

const blank = () => {
  const t = new THREE.DataArrayTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, 1);
  t.needsUpdate = true;
  return t;
};
const at = (p: THREE.Vector3) => `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`;

export class LampShade {
  private u: { shTex: { value: THREE.DataArrayTexture }; shLayer: { value: number[] }; shDrop: { value: number[] }; shDoor: { value: THREE.Vector4[] } };
  private done = new WeakSet<THREE.Material>();
  private worker: Worker | null = null;
  private dead = typeof Worker === 'undefined';
  private seq = 0;
  private key = '';
  private timer = 0;
  private ready = false;
  /** Titik lampu → lapisan peta. */
  private layers = new Map<string, number>();
  private doorKeys: string[] = [];

  constructor(
    private mobile: boolean,
    /** Banyaknya lampu yang digambar sekaligus. */
    private max: number,
    private changed: () => void,
  ) {
    this.u = {
      shTex: { value: blank() },
      shLayer: { value: Array.from({ length: max }, () => -1) },
      shDrop: { value: Array.from({ length: max }, () => 0) },
      shDoor: { value: Array.from({ length: MAX_DOOR / 4 }, () => new THREE.Vector4()) },
    };
  }

  /** Hitung ulang bila dinding, lantai, bukaan, atau letak lampu berubah. */
  setParts(parts: { it: Item3; mesh: THREE.Mesh }[], lamps: THREE.Vector3[]) {
    if (this.dead) return;
    // Plafon tidak ikut: lampu tanam & LED strip berada di dalam atau di baliknya, dan pelat di atasnya sudah menahan.
    const solid = soup(parts.filter(({ it }) => SOLID.includes(it.kind) && it.kind !== 'CEIL' && !it.low && it.floor > -90));
    const leaf = parts.filter(({ it }) => it.kind === 'LEAF' && !!it.op);
    const doors = soup(leaf);
    const keys = [...new Set(leaf.map(({ it }) => it.op!))];
    const pts = new Float32Array(lamps.flatMap((p) => [p.x, p.y, p.z]));
    const key = `${mark(pts, mark(doors, mark(solid)))}|${solid.length}|${pts.length}|${keys.join()}`;
    if (key === this.key) return;
    this.key = key;
    window.clearTimeout(this.timer);
    if (!pts.length) return;
    const doorOf = new Uint16Array(doors.length / 9);
    let w = 0;
    for (const { it, mesh: { geometry: g } } of leaf) {
      const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
      doorOf.fill(Math.min(2000, keys.indexOf(it.op!)), w, w + n);
      w += n;
    }
    const names = lamps.map(at);
    // Saat titik ruangan sedang diseret, tunggu sampai berhenti.
    this.timer = window.setTimeout(() => this.start({ id: ++this.seq, solid, doors, doorOf, lamps: pts, size: this.mobile ? 64 : 128 }, names, keys), this.ready ? 400 : 0);
  }

  private start(job: ShadeJob, names: string[], keys: string[]) {
    this.worker?.terminate();
    try {
      this.worker = new Worker(new URL('./dwg3dShade.worker.ts', import.meta.url), { type: 'module' });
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
      console.warn('[Dwg3D] penghalang lampu gagal dihitung', e.message);
      stop();
    };
    w.onmessage = (e: MessageEvent<ShadeMap | { id: number }>) => {
      stop();
      if (e.data.id !== this.seq || !('data' in e.data)) return;
      const { size, data, ok } = e.data;
      const t = new THREE.DataArrayTexture(data as Uint16Array<ArrayBuffer>, size, size, ok.length * 2);
      t.format = THREE.RGBAFormat;
      t.type = THREE.HalfFloatType;
      t.needsUpdate = true;
      this.u.shTex.value.dispose();
      this.u.shTex.value = t;
      this.layers = new Map(names.flatMap((k, i) => (ok[i] ? [[k, i] as const] : [])));
      this.doorKeys = keys.slice(0, MAX_DOOR);
      this.ready = true;
      this.changed();
    };
    w.postMessage(job, [job.solid.buffer, job.doors.buffer, job.doorOf.buffer, job.lamps.buffer]);
  }

  /** Sebelum menggambar: lampu yang terpasang (urutan sama dengan di scene; null = tanpa penghalang) & bukaan pintu 0…1. */
  before(lamps: ({ at: THREE.Vector3; drop: number } | null)[], doors: ReadonlyMap<string, number>) {
    const { shLayer, shDrop, shDoor } = this.u;
    for (let i = 0; i < this.max; i++) {
      const p = lamps[i];
      shLayer.value[i] = p ? (this.layers.get(at(p.at)) ?? -1) : -1;
      shDrop.value[i] = p?.drop ?? 0;
    }
    this.doorKeys.forEach((k, i) => shDoor.value[i >> 2].setComponent(i & 3, doors.get(k) ?? 0));
  }

  /** Tempelkan ke semua bahan di bawah `root` (sekali per bahan). */
  dress(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      for (const x of Array.isArray(m) ? m : m ? [m] : []) this.patch(x);
    });
  }

  private patch(mat: THREE.Material) {
    if (!(mat instanceof THREE.MeshStandardMaterial) || this.done.has(mat)) return;
    this.done.add(mat);
    const prev = mat.onBeforeCompile;
    const key = mat.customProgramCacheKey();
    mat.onBeforeCompile = (sh, r) => {
      prev.call(mat, sh, r);
      Object.assign(sh.uniforms, this.u);
      sh.fragmentShader = `#define LAMP_SHADE\n#define SH_LAMPS ${this.max}\n${sh.fragmentShader}`.replace('#include <common>', `#include <common>\n${HEAD}`);
    };
    mat.customProgramCacheKey = () => `${key}|lamp`;
    mat.needsUpdate = true;
  }

  dispose() {
    window.clearTimeout(this.timer);
    this.worker?.terminate();
    this.u.shTex.value.dispose();
  }
}
