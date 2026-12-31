/**
 * 29 Des: lapisan efek mode Super Realistis (langit & kabut mengikuti matahari, noise bahan, cahaya tembus daun, tepi
 * terang, pantulan bidang datar di air & lantai mengilap, kaustik kolam). Semuanya ditempelkan ke material three yang
 * sudah ada lewat onBeforeCompile, jadi mode lain, warna cat, dan Render Foto (path tracing) tidak berubah.
 */
import * as THREE from 'three';
import type { Item3, Model3 } from '@/lib/rab/rab3d';
import { pointInPoly } from '@/lib/rab/rabGeom';

export type FxKind = 'wall' | 'rough' | 'smooth' | 'floor' | 'grass' | 'leaf' | 'cloth' | 'land' | 'water' | 'plain';

/** Kekuatan noise warna per jenis (± bagian dari warna asli; rata-ratanya nol sehingga warna cat tidak bergeser). */
const NOISE: Record<FxKind, number> = { wall: 0.05, rough: 0.14, smooth: 0.05, floor: 0.05, grass: 0.22, leaf: 0.16, cloth: 0.05, land: 0.12, water: 0, plain: 0 };
const MAX_POOL = 4;

const SKY = /* glsl */ `
uniform vec3 fxSun;
uniform vec3 fxHaze;
uniform vec3 fxGlow;
uniform float fxLow;
/** Warna udara ke arah d: kabut dasar, menghangat ke arah matahari. */
vec3 fxAir(vec3 d) {
  float m = max(dot(d, fxSun), 0.0);
  return mix(fxHaze, fxGlow, clamp((0.18 + 0.5 * fxLow) * pow(m, 5.0) + 0.45 * fxLow * pow(m, 1.5), 0.0, 1.0));
}
`;

const NOISE_GLSL = /* glsl */ `
uniform sampler3D fxNz;
// Noise acak dibaca dari tekstur 3D siap pakai: jauh lebih ringan daripada dihitung per piksel.
float fxNoise(vec3 p) {
  vec3 f = fract(p);
  return texture(fxNz, (floor(p) + f * f * (3.0 - 2.0 * f) + 0.5) * 0.03125).r;
}
float fxFbm(vec3 p) {
  float s = fxNoise(p) * 0.55 + fxNoise(p * 2.7 + 7.1) * 0.3;
#ifdef FX_HQ
  s += fxNoise(p * 7.3 + 3.7) * 0.15;
#else
  s += 0.075;
#endif
  return s;
}
`;

const HEAD = /* glsl */ `
${SKY}
uniform vec2 fxFog;
uniform vec4 fxPool[${MAX_POOL}];
uniform float fxPoolY[${MAX_POOL}];
uniform int fxPoolN;
uniform float fxTime;
uniform vec3 fxSunCol;
uniform vec3 fxRim;
#ifdef FX_GLOSS
uniform sampler2D fxMir;
uniform mat4 fxMirM;
uniform vec2 fxMirY;
#endif
${NOISE_GLSL}
#ifdef FX_CAUSTIC
float fxCaustic(vec2 q) {
  vec2 p = mod(q * 3.6, 6.2831853) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float t = fxTime * 0.5 * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / 0.005), p.y / (cos(i.y + t) / 0.005)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 1.6);
}
#endif
`;

/** Rumput: gambar yang sama diambil dua kali pada skala & arah berbeda supaya pola ubinnya tidak terlihat. */
const GRASS_MAP = /* glsl */ `
#ifdef USE_MAP
  vec4 fxA = texture2D(map, vMapUv);
  vec4 fxB = texture2D(map, mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.37);
  diffuseColor *= mix(fxA, fxB, smoothstep(0.35, 0.65, fxNoise(fxW * 0.45)));
#endif
`;

const MAP_TAIL = /* glsl */ `
#ifdef FX_GRASS
  float fxN = fxFbm(fxW * 0.16);
  diffuseColor.rgb *= mix(vec3(0.72, 0.86, 0.66), vec3(1.26, 1.14, 1.06), smoothstep(0.25, 0.75, fxN));
#else
  float fxN = fxFbm(fxW * FX_SCALE);
  diffuseColor.rgb *= 1.0 + (fxN - 0.5) * 2.0 * FX_NOISE;
#endif
`;

const LIGHT_TAIL = /* glsl */ `
#if defined(FX_LEAF) && NUM_DIR_LIGHTS > 0
  // Subsurface sederhana: daun/kain yang membelakangi matahari ikut menyala.
  vec3 fxL = directionalLights[0].direction;
  float fxThru = saturate(-dot(normal, fxL)) * 0.1 + pow(saturate(dot(normalize(vViewPosition), -fxL)), 4.0) * 0.14;
  reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * fxThru * FX_LEAF
#ifdef DAY_ON
    * dayF
#endif
  ;
#endif
`;

const OUT_HEAD = /* glsl */ `
  vec3 fxDir = normalize(fxW - cameraPosition);
#ifdef FX_CAUSTIC
  for (int i = 0; i < ${MAX_POOL}; i++) {
    if (i >= fxPoolN) break;
    vec4 b = fxPool[i];
    float dep = fxPoolY[i] - fxW.y;
    if (dep > 0.015 && fxW.x > b.x && fxW.z > b.y && fxW.x < b.z && fxW.z < b.w) {
      outgoingLight = outgoingLight * 0.72 + (0.25 + diffuseColor.rgb) * fxSunCol * fxCaustic(fxW.xz + fxW.y * 0.6) * 0.7;
      outgoingLight *= exp(-dep * vec3(0.42, 0.1, 0.06));
      break;
    }
  }
#endif
#ifdef FX_RIM
  outgoingLight += fxRim * pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 3.0) * (0.35 + 0.65 * saturate(dot(fxDir, fxSun))) * FX_RIM * (0.25 + diffuseColor.rgb)
#ifdef DAY_ON
    * dayF
#endif
  ;
#endif
#ifdef FX_GLOSS
  vec3 fxNw = (vec4(normal, 0.0) * viewMatrix).xyz;
  if (fxMirY.y > 0.0 && abs(fxW.y - fxMirY.x) < fxMirY.y && abs(fxNw.y) > 0.7) {
    vec4 q = fxMirM * vec4(fxW, 1.0);
    vec2 uv = q.xy / q.w + fxNw.xz * 0.05;
    float cosV = saturate(-fxDir.y);
    float gl = saturate(1.0 - roughnessFactor * 1.5);
    float F = (FX_GLOSS + (1.0 - FX_GLOSS) * pow(1.0 - cosV, 5.0)) * gl;
    outgoingLight = (outgoingLight - reflectedLight.indirectSpecular * gl) * (1.0 - F) + textureLod(fxMir, uv, roughnessFactor * 9.0).rgb * F;
#ifdef FX_WATER
    diffuseColor.a = mix(diffuseColor.a, 1.0, F);
#endif
  }
#endif
  {
    float fxD = max(length(fxW - cameraPosition) - fxFog.x, 0.0) / fxFog.y;
    outgoingLight = mix(outgoingLight, fxAir(fxDir), 1.0 - exp(-pow(fxD, 1.35)));
  }
`;

const DOME_VS = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  // Sedikit di depan batas jauh: tepat di batasnya, sebagian kartu grafis memotong segitiga langit.
  gl_Position = vec4(p.xy, p.w * 0.999998, p.w);
}
`;
const DOME_FS = /* glsl */ `
${SKY}
uniform float fxDay;
uniform sampler2D fxSky;
uniform float fxSkyK;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float m = max(dot(d, fxSun), 0.0);
  // Udara di kaki langit tebal; saat matahari rendah seluruh langit ikut menghangat.
  float a = max(exp(-up * 9.0), fxLow * 0.5 * exp(-up * 1.6)) * fxDay;
  float halo = (0.35 * pow(m, 40.0) + 0.9 * pow(m, 900.0)) * fxDay;
  vec3 c = mix(fxAir(d), fxGlow * 1.8, clamp(halo, 0.0, 1.0));
  float k = clamp(a + halo, 0.0, 1.0);
  if (fxSkyK > 0.0) {
    vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
    c = mix(textureLod(fxSky, uv, 0.0).rgb * fxSkyK, c, k);
    k = 1.0;
  }
  gl_FragColor = vec4(c, k);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

interface Plane {
  poly: [number, number][];
  y: number;
  water: boolean;
  box: THREE.Box3;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Kubus 32³ angka acak (selalu sama), berulang tanpa sambungan. */
function noiseTexture() {
  const n = 32;
  const d = new Uint8Array(n * n * n);
  let a = 20261229;
  for (let i = 0; i < d.length; i++) {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    d[i] = (t ^ (t >>> 14)) & 255;
  }
  const x = new THREE.Data3DTexture(d, n, n, n);
  x.format = THREE.RedFormat;
  x.minFilter = x.magFilter = THREE.LinearFilter;
  x.wrapS = x.wrapT = x.wrapR = THREE.RepeatWrapping;
  x.unpackAlignment = 1;
  x.needsUpdate = true;
  return x;
}

export class SuperFx {
  /** Lengkung langit: kabut kaki langit & pendar matahari di atas foto langit. */
  readonly dome: THREE.Mesh;
  private planes: Plane[] = [];
  private rt: THREE.WebGLRenderTarget | null = null;
  private none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private noise = noiseTexture();
  private cam = new THREE.PerspectiveCamera();
  /** Rumput kecil: tidak digambar di pantulan (tidak terlihat, tapi berat). */
  skip: THREE.Object3D[] = [];
  private u = {
    fxSun: { value: new THREE.Vector3(0, 1, 0) },
    fxHaze: { value: new THREE.Color(0xb4bccb) },
    fxGlow: { value: new THREE.Color(0xffe2b8) },
    fxLow: { value: 0 },
    fxDay: { value: 1 },
    fxSky: { value: this.none as THREE.Texture },
    /** Terang foto langit; 0 = foto belum ada, langit bawaan yang tampil. */
    fxSkyK: { value: 0 },
    fxFog: { value: new THREE.Vector2(60, 200) },
    fxPool: { value: Array.from({ length: MAX_POOL }, () => new THREE.Vector4()) },
    fxPoolY: { value: Array.from({ length: MAX_POOL }, () => 0) },
    fxPoolN: { value: 0 },
    fxTime: { value: 0 },
    fxNz: { value: this.noise as THREE.Texture },
    fxSunCol: { value: new THREE.Color(1, 1, 1) },
    fxRim: { value: new THREE.Color(1, 1, 1) },
    fxMir: { value: this.none as THREE.Texture },
    fxMirM: { value: new THREE.Matrix4() },
    /** x = tinggi bidang pantul, y = toleransi (0 = tidak ada pantulan). */
    fxMirY: { value: new THREE.Vector2(0, 0) },
  };

  constructor(private mobile: boolean) {
    this.none.needsUpdate = true;
    const { fxSun, fxHaze, fxGlow, fxLow, fxDay, fxSky, fxSkyK } = this.u;
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(10, 48, 32),
      new THREE.ShaderMaterial({ uniforms: { fxSun, fxHaze, fxGlow, fxLow, fxDay, fxSky, fxSkyK }, vertexShader: DOME_VS, fragmentShader: DOME_FS, side: THREE.BackSide, transparent: true, depthWrite: false }),
    );
    this.dome.name = 'fx-sky';
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    this.dome.raycast = () => {};
    // Tidak ikut dihitung ambient occlusion (lihat RealKit.draw).
    this.dome.userData.wash = true;
  }

  /** Jenis bahan item model → efek yang ditempelkan. */
  kindOf(it: Item3, m: THREE.Material): FxKind {
    if (it.tx === 'WATER') return 'water';
    if (it.tx === 'LEAF') return 'leaf';
    if (it.tx === 'GRASS' || it.tx === 'TURF') return 'grass';
    if (it.tx === 'GLOW' || it.tx === 'METAL') return 'plain';
    if (it.tx === 'PLASTER') return 'wall';
    if (it.kind === 'LAND') return 'land';
    if (it.kind === 'FLOOR' || it.kind === 'STAIR') return 'floor';
    if (it.tile) return 'smooth';
    if (it.kind === 'WALL' || it.kind === 'KUDA' || it.kind === 'TOPIAN' || it.kind === 'LISP') return it.color && it.kind !== 'TOPIAN' && it.kind !== 'LISP' ? 'rough' : 'wall';
    const s = m as THREE.MeshPhysicalMaterial;
    if (s.sheen > 0) return 'cloth';
    if (s.transparent || s.metalness > 0.3) return 'plain';
    if (it.kind === 'COLUMN' || it.kind === 'BEAM' || it.kind === 'SLOOF' || it.kind === 'FOOT' || it.kind === 'ROOF' || it.kind === 'ROAD') return 'rough';
    return s.map ? 'smooth' : 'plain';
  }

  /** Tempelkan efek ke material standar (sekali per material). */
  patch(mat: THREE.Material, kind: FxKind) {
    if (!(mat instanceof THREE.MeshStandardMaterial) || mat.userData.fx) return;
    mat.userData.fx = kind;
    const gloss = !this.mobile && (kind === 'water' || (kind === 'floor' && mat.roughness < 0.6));
    if (mat.normalMap && !mat.userData.fxNormal && kind !== 'water' && kind !== 'floor') mat.normalScale.multiplyScalar(kind === 'wall' ? 1.15 : 1.35);
    // Kilau matahari di air dilebarkan supaya tidak menjadi titik-titik putih.
    if (kind === 'water') mat.roughness = Math.max(mat.roughness, 0.14);
    mat.userData.fxNormal = true;
    const defs = [
      this.mobile ? '' : '#define FX_HQ',
      `#define FX_NOISE ${NOISE[kind].toFixed(3)}`,
      `#define FX_SCALE ${kind === 'leaf' ? '1.7' : kind === 'wall' ? '0.55' : '1.1'}`,
      kind === 'grass' ? '#define FX_GRASS' : '',
      kind === 'leaf' ? '#define FX_LEAF vec3(1.15, 1.25, 0.5)' : kind === 'cloth' ? '#define FX_LEAF vec3(0.6)' : '',
      kind === 'leaf' ? '#define FX_RIM 0.5' : kind === 'cloth' || kind === 'smooth' ? '#define FX_RIM 0.25' : '',
      kind === 'land' ? '#define FX_CAUSTIC' : '',
      gloss ? `#define FX_GLOSS ${kind === 'water' ? '0.08' : '0.05'}` : '',
      kind === 'water' ? '#define FX_WATER' : '',
    ].filter(Boolean);
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      prev.call(mat, sh, r);
      Object.assign(sh.uniforms, this.u);
      sh.fragmentShader = `${defs.join('\n')}\n${sh.fragmentShader}`
        .replace('#include <common>', `#include <common>\n${HEAD}`)
        .replace('#include <map_fragment>', `vec3 fxW = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;\n${kind === 'grass' ? GRASS_MAP : '#include <map_fragment>'}\n${NOISE[kind] ? MAP_TAIL : ''}`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LIGHT_TAIL}`)
        .replace('#include <opaque_fragment>', `${OUT_HEAD}\n#include <opaque_fragment>`)
        // Kabut sudah dihitung di atas, sebelum tone mapping.
        .replace('#include <fog_fragment>', '');
    };
    mat.customProgramCacheKey = () => `fx|${defs.join('|')}`;
    mat.needsUpdate = true;
  }

  /** Bidang yang bisa memantul (air & lantai datar) dan kolam untuk kaustik. */
  setModel(model: Model3) {
    this.planes = [];
    const pools: { b: THREE.Box3; y: number }[] = [];
    for (const it of model.items) {
      const s = it.solid;
      if (s.type !== 'prism' || s.tilt) continue;
      const water = it.tx === 'WATER';
      if (!water && it.kind !== 'FLOOR') continue;
      const poly = s.poly as [number, number][];
      const box = new THREE.Box3().setFromPoints(poly.map(([x, y]) => new THREE.Vector3(x, s.z1, y)));
      this.planes.push({ poly, y: s.z1, water, box });
      if (water) pools.push({ b: box, y: s.z1 });
    }
    // Kolam terluas lebih dulu; bibir limpahan yang tipis tidak memakan jatah.
    const area = (b: THREE.Box3) => (b.max.x - b.min.x) * (b.max.z - b.min.z);
    pools.sort((a, b) => area(b.b) - area(a.b));
    this.u.fxPoolN.value = Math.min(MAX_POOL, pools.length);
    pools.slice(0, MAX_POOL).forEach(({ b, y }, i) => {
      this.u.fxPool.value[i].set(b.min.x - 0.03, b.min.z - 0.03, b.max.x + 0.03, b.max.z + 0.03);
      this.u.fxPoolY.value[i] = y;
    });
  }

  /** Warna langit, kabut & cahaya dari posisi matahari. dir = arah ke matahari, elev = derajat, day = 0 malam … 1 siang. */
  setSun(dir: THREE.Vector3, elev: number, day: number, sun: THREE.DirectionalLight, half: number, sky: THREE.Texture | null, skyK: number) {
    const u = this.u;
    u.fxSky.value = sky ?? this.none;
    u.fxSkyK.value = sky ? skyK : 0;
    const t = Math.min(1, Math.max(0, (elev - 4) / 24));
    const low = (1 - t * t * (3 - 2 * t)) * day;
    u.fxSun.value.copy(dir).normalize();
    u.fxLow.value = low;
    u.fxDay.value = day;
    u.fxHaze.value.setHex(0xb9c6d8).lerp(new THREE.Color(0xc9a58c), low * 0.8).lerp(new THREE.Color(0x0b1022), 1 - day);
    u.fxGlow.value.setHex(0xfff0d6).lerp(new THREE.Color(0xffa55a), low).lerp(new THREE.Color(0x141c36), 1 - day);
    u.fxFog.value.set(half * (3 - 1.4 * low), half * (9 - 3 * low));
    u.fxSunCol.value.copy(sun.color).multiplyScalar(sun.intensity * day * 0.5);
    u.fxRim.value.copy(sun.color).multiplyScalar(day * (0.25 + 0.6 * low));
  }

  /** Bidang pantul untuk kamera ini: lantai di bawah kaki bila di dalam rumah, selain itu air/lantai terdekat yang terlihat. */
  private pick(camera: THREE.PerspectiveCamera, indoor: boolean): Plane | null {
    const p = camera.position;
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let best: Plane | null = null;
    let score = Infinity;
    for (const q of this.planes) {
      if (q.y > p.y - 0.15 || !fr.intersectsBox(q.box)) continue;
      const under = pointInPoly(q.poly, p.x, p.z);
      if (indoor && (q.water || p.y - q.y > 4)) continue;
      const d = q.box.distanceToPoint(p) + (indoor ? (under ? 0 : 5) : q.water ? 0 : 12);
      if (d < score) [best, score] = [q, d];
    }
    return score < 60 ? best : null;
  }

  /** Sebelum tiap frame: gambar pantulan cermin (desktop saja) ke tekstur setengah ukuran. */
  before(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, indoor: boolean) {
    const u = this.u;
    u.fxTime.value = (performance.now() / 1000) % 1000;
    u.fxMir.value = this.none;
    u.fxMirY.value.set(0, 0);
    if (this.mobile) return;
    const pl = this.pick(camera, indoor);
    if (!pl) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(0.5);
    // Layar 4K: tekstur pantulan cukup selebar 1024 piksel.
    size.multiplyScalar(Math.min(1, 1024 / Math.max(size.x, size.y))).floor().max(new THREE.Vector2(2, 2));
    if (!this.rt) this.rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    else if (this.rt.width !== size.x || this.rt.height !== size.y) this.rt.setSize(size.x, size.y);
    // Kamera cermin (cara Reflector three): posisi, arah & sumbu atas dicerminkan terhadap bidang y = pl.y.
    const flip = (v: THREE.Vector3) => v.setY(2 * pl.y - v.y);
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
    const cam = this.cam;
    cam.position.copy(flip(camera.position.clone()));
    cam.up.copy(UP).applyQuaternion(camera.quaternion).reflect(UP);
    cam.lookAt(flip(look));
    cam.near = camera.near;
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    cam.projectionMatrix.elements[8] *= -1;
    cam.projectionMatrix.elements[12] *= -1;
    const M = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // Bidang dekat dimiringkan ke muka air/lantai, jadi yang ada di bawahnya tidak ikut terpantul.
    const pn = new THREE.Plane().setFromNormalAndCoplanarPoint(UP, new THREE.Vector3(0, pl.y + 0.004, 0)).applyMatrix4(cam.matrixWorldInverse);
    const clip = new THREE.Vector4(pn.normal.x, pn.normal.y, pn.normal.z, pn.constant);
    const e = cam.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1;
    e[14] = clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const [old, auto] = [renderer.getRenderTarget(), renderer.shadowMap.autoUpdate];
    renderer.shadowMap.autoUpdate = false;
    const hid = this.skip.filter((o) => o.visible);
    for (const o of hid) o.visible = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, cam);
    for (const o of hid) o.visible = true;
    renderer.setRenderTarget(old);
    renderer.shadowMap.autoUpdate = auto;
    u.fxMir.value = this.rt.texture;
    u.fxMirM.value.copy(M);
    u.fxMirY.value.set(pl.y, 0.025);
  }

  dispose() {
    this.rt?.dispose();
    this.none.dispose();
    this.noise.dispose();
    this.dome.geometry.dispose();
    (this.dome.material as THREE.Material).dispose();
  }
}
