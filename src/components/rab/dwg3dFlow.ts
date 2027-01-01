/**
 * Garis berjalan di sepanjang kabel & pipa (Mode MEP 3D). Semua ruas digabung menjadi satu benda dan digerakkan di kartu
 * grafis, jadi tiap gambar hanya mengganti satu angka waktu.
 */
import * as THREE from 'three';
import { FLOW_GAP as GAP, FLOW_TONE, toneOf, type FlowSeg, type FlowTone } from '@/lib/rab/rabFlow';

/** Kecepatan garis (m per detik). */
const SPEED = 1.1;
const SIDES = 6;
const TONES = Object.keys(FLOW_TONE) as FlowTone[];
/** Warna apa adanya di layar (shader ini tidak lewat pengubah warna three). */
const rgb = (hex: string) => new THREE.Vector3(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]));

export class FlowLayer {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;

  constructor(segs: FlowSeg[]) {
    const N = segs.length * SIDES * 2;
    const [at, nrm, s, rad, tone] = [new Float32Array(N * 3), new Float32Array(N * 3), new Float32Array(N), new Float32Array(N), new Float32Array(N)];
    const idx: number[] = [];
    const [d, u, w] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let v = 0;
    for (const g of segs) {
      d.set(g.b[0] - g.a[0], g.b[2] - g.a[2], g.b[1] - g.a[1]).normalize();
      u.set(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize();
      w.crossVectors(d, u);
      const v0 = v;
      const k0 = TONES.indexOf(toneOf(g.kind));
      for (let i = 0; i < SIDES; i++) {
        const t = (i / SIDES) * Math.PI * 2;
        const [c, k] = [Math.cos(t), Math.sin(t)];
        for (const [p, q] of [[g.a, g.s0], [g.b, g.s1]] as const) {
          at.set([p[0], p[2], p[1]], v * 3);
          nrm.set([u.x * c + w.x * k, u.y * c + w.y * k, u.z * c + w.z * k], v * 3);
          s[v] = q;
          tone[v] = k0;
          // Di dalam kotak MCB (jari-jari di bawah 5 mm) garisnya tetap tipis.
          rad[v] = g.r < 0.005 ? g.r * 1.5 : Math.max(g.r * 1.12, g.r + 0.006);
          v++;
        }
        const [a, b] = [v0 + i * 2, v0 + ((i + 1) % SIDES) * 2];
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(at, 3));
    geo.setAttribute('nrm', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('s', new THREE.BufferAttribute(s, 1));
    geo.setAttribute('rad', new THREE.BufferAttribute(rad, 1));
    geo.setAttribute('tone', new THREE.BufferAttribute(tone, 1));
    geo.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, px: { value: 0.001 }, lo: { value: TONES.map((k) => rgb(FLOW_TONE[k].edge)) }, hi: { value: TONES.map((k) => rgb(FLOW_TONE[k].core)) } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // Dari jauh garisnya tidak pernah lebih tipis dari ± 2,5 piksel.
      vertexShader: `
        attribute vec3 nrm; attribute float s; attribute float rad; attribute float tone;
        uniform float px; uniform vec3 lo[${TONES.length}]; uniform vec3 hi[${TONES.length}];
        varying float vS; varying float vF; varying vec3 vLo; varying vec3 vHi;
        void main() {
          vec4 c = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * nrm);
          c.xyz += n * max(rad, -c.z * px * 1.25);
          int k = int(tone + 0.5); vLo = lo[k]; vHi = hi[k];
          vS = s; vF = abs(dot(n, normalize(-c.xyz)));
          gl_Position = projectionMatrix * c;
          gl_Position.z -= 0.00002 * gl_Position.w;
        }`,
      // Kepala potongan terang dan ekornya memudar, jadi arahnya terbaca juga saat dijeda.
      fragmentShader: `
        uniform float t; varying float vS; varying float vF; varying vec3 vLo; varying vec3 vHi;
        void main() {
          float u = fract(vS / ${GAP.toFixed(2)} - t);
          float a = smoothstep(0.5, 0.8, u);
          if (a < 0.03) discard;
          vec3 col = mix(vLo, vHi, smoothstep(0.25, 0.6, vF));
          gl_FragColor = vec4(col, a);
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  /** Maju `dt` detik. */
  step(dt: number) {
    this.mat.uniforms.t.value = (this.mat.uniforms.t.value + (dt * SPEED) / GAP) % 1;
  }

  /** Ukuran satu piksel di jarak 1 m, menurut kamera & tinggi layar. */
  fit(camera: THREE.PerspectiveCamera, height: number) {
    this.mat.uniforms.px.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, height);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
