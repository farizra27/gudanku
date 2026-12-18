/**
 * Mode 3D Realistis (photorealistic) untuk Editor DWG.
 * Material PBR (MeshStandard/Physical) dengan tekstur prosedural (dibuat di canvas, tanpa unduhan),
 * cahaya matahari + bayangan, cahaya langit, pantulan lingkungan, langit, kabut jarak jauh & tanah rumput.
 * Koordinat: denah (x, y, z) = three (x, z, y); satuan meter.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Item3, Model3 } from '@/lib/rab/rab3d';

/** Generator angka acak berbiji (pola tekstur sama setiap kali dibuka). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvas(n = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return [c, c.getContext('2d')!];
}

/** Bintik halus (noise) di atas warna dasar: amp = simpangan terang (0..255). */
function speckle(g: CanvasRenderingContext2D, n: number, amp: number, seed: number, size = 1) {
  const r = rng(seed);
  const img = g.getImageData(0, 0, n, n);
  const d = img.data;
  for (let y = 0; y < n; y += size)
    for (let x = 0; x < n; x += size) {
      const k = (r() - 0.5) * 2 * amp;
      for (let yy = y; yy < Math.min(n, y + size); yy++)
        for (let xx = x; xx < Math.min(n, x + size); xx++) {
          const i = (yy * n + xx) * 4;
          d[i] = Math.max(0, Math.min(255, d[i] + k));
          d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + k));
          d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + k));
        }
    }
  g.putImageData(img, 0, 0);
}

/** Bercak lembut acak (variasi warna besar, mis. rumput, beton). */
function blotches(g: CanvasRenderingContext2D, n: number, count: number, rMax: number, rgba: () => string, seed: number) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const x = r() * n;
    const y = r() * n;
    const rad = rMax * (0.3 + r() * 0.7);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, rgba());
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    // Gambar juga di sisi seberang supaya tekstur bersambung (tileable).
    for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) g.fillRect(x - rad + ox, y - rad + oy, rad * 2, rad * 2);
  }
}

export type TexName = 'plaster' | 'tile' | 'concrete' | 'wood' | 'grass' | 'roof' | 'asphalt' | 'stone';

/** Ukuran satu ulangan tekstur di dunia (m). */
const TEX_M: Record<TexName, number> = {
  plaster: 2,
  tile: 1.2, // 2 × 2 keramik 60 × 60
  concrete: 2,
  wood: 0.8,
  grass: 7,
  roof: 1.2,
  asphalt: 3,
  stone: 1.2,
};

function makeTex(name: TexName): THREE.CanvasTexture {
  const n = 512;
  const [c, g] = canvas(n);
  if (name === 'plaster') {
    g.fillStyle = '#efe9df';
    g.fillRect(0, 0, n, n);
    blotches(g, n, 40, 90, () => `rgba(${200 + Math.random() * 30},${195 + Math.random() * 30},${185 + Math.random() * 25},0.035)`, 11);
    speckle(g, n, 5, 12);
  } else if (name === 'tile') {
    // Keramik 60 × 60 (2 × 2 per tekstur) dengan nat & variasi warna per keping.
    const r = rng(21);
    const s = n / 2;
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        const v = Math.round(228 + (r() - 0.5) * 14);
        g.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
        g.fillRect(i * s, j * s, s, s);
      }
    blotches(g, n, 60, 50, () => `rgba(170,160,145,${0.05 + Math.random() * 0.05})`, 22);
    speckle(g, n, 5, 23);
    g.fillStyle = '#b9b1a5';
    for (let k = 0; k <= 2; k++) {
      g.fillRect(k * s - 2, 0, 4, n);
      g.fillRect(0, k * s - 2, n, 4);
    }
  } else if (name === 'concrete') {
    g.fillStyle = '#b8b5ae';
    g.fillRect(0, 0, n, n);
    blotches(g, n, 70, 70, () => `rgba(${120 + Math.random() * 60},${118 + Math.random() * 55},${112 + Math.random() * 50},0.12)`, 31);
    speckle(g, n, 16, 32);
  } else if (name === 'wood') {
    // Serat kayu memanjang ke arah u.
    const r = rng(41);
    g.fillStyle = '#9a6a3f';
    g.fillRect(0, 0, n, n);
    for (let y = 0; y < n; y += 2) {
      const v = Math.sin(y * 0.09 + Math.sin(y * 0.013) * 4) * 0.5 + 0.5;
      g.fillStyle = `rgba(60,35,15,${0.05 + v * 0.18 + r() * 0.04})`;
      g.fillRect(0, y, n, 2);
    }
    speckle(g, n, 6, 42);
  } else if (name === 'grass') {
    g.fillStyle = '#5f8a3a';
    g.fillRect(0, 0, n, n);
    blotches(g, n, 120, 70, () => (Math.random() < 0.5 ? 'rgba(120,150,65,0.08)' : 'rgba(60,90,35,0.08)'), 51);
    const r = rng(52);
    for (let i = 0; i < 14000; i++) {
      const x = r() * n;
      const y = r() * n;
      g.strokeStyle = r() < 0.5 ? 'rgba(140,180,85,0.28)' : 'rgba(45,75,28,0.28)';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 3, y - 3 - r() * 4);
      g.stroke();
    }
  } else if (name === 'roof') {
    // Genteng: baris-baris dengan bayangan di tepi bawah tiap baris (diwarnai warna material atap).
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, n, n);
    const rows = 5;
    const h = n / rows;
    const cols = 4;
    const w = n / cols;
    for (let i = 0; i < rows; i++) {
      const gr = g.createLinearGradient(0, i * h, 0, (i + 1) * h);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.75, 'rgba(0,0,0,0.12)');
      gr.addColorStop(1, 'rgba(0,0,0,0.45)');
      g.fillStyle = gr;
      g.fillRect(0, i * h, n, h);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      const off = i % 2 ? w / 2 : 0;
      for (let j = 0; j <= cols; j++) g.fillRect(j * w + off - 1.5, i * h, 3, h);
    }
    speckle(g, n, 8, 61);
  } else if (name === 'asphalt') {
    g.fillStyle = '#6b6b6b';
    g.fillRect(0, 0, n, n);
    blotches(g, n, 50, 60, () => `rgba(40,40,40,0.12)`, 71);
    speckle(g, n, 22, 72);
  } else {
    // stone (batu kali)
    g.fillStyle = '#8f8a80';
    g.fillRect(0, 0, n, n);
    const r = rng(81);
    for (let i = 0; i < 90; i++) {
      const x = r() * n;
      const y = r() * n;
      const rad = 18 + r() * 34;
      const v = 120 + r() * 70;
      g.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
      g.beginPath();
      g.ellipse(x, y, rad, rad * (0.6 + r() * 0.4), r() * Math.PI, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(60,55,50,0.6)';
      g.lineWidth = 3;
      g.stroke();
    }
    speckle(g, n, 10, 82);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.repeat.set(1 / TEX_M[name], 1 / TEX_M[name]);
  return t;
}

/** UV per titik dari koordinat dunia (m), diproyeksikan menurut sumbu normal yang dominan (box mapping). */
export function worldUV(g: THREE.BufferGeometry) {
  const pa = g.getAttribute('position');
  if (!pa || !pa.count) return;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const na = g.getAttribute('normal');
  const uv = new Float32Array(pa.count * 2);
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i);
    const y = pa.getY(i);
    const z = pa.getZ(i);
    const ax = Math.abs(na.getX(i));
    const ay = Math.abs(na.getY(i));
    const az = Math.abs(na.getZ(i));
    if (ay >= ax && ay >= az) {
      uv[i * 2] = x;
      uv[i * 2 + 1] = z;
    } else if (ax >= az) {
      uv[i * 2] = z;
      uv[i * 2 + 1] = y;
    } else {
      uv[i * 2] = x;
      uv[i * 2 + 1] = y;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** UV bidang miring (atap): u searah garis tepi a→b (lisplang), v naik searah kemiringan — baris genteng sejajar lisplang. */
export function planeUV(g: THREE.BufferGeometry, a: THREE.Vector3, b: THREE.Vector3) {
  const pa = g.getAttribute('position');
  if (!pa || pa.count < 3) return;
  const e = b.clone().sub(a).normalize();
  const n = new THREE.Vector3();
  const p1 = new THREE.Vector3(pa.getX(1), pa.getY(1), pa.getZ(1)).sub(a);
  const p2 = new THREE.Vector3(pa.getX(2), pa.getY(2), pa.getZ(2)).sub(a);
  n.crossVectors(p1, p2);
  if (n.lengthSq() < 1e-12) return worldUV(g);
  n.normalize();
  const s = new THREE.Vector3().crossVectors(n, e).normalize();
  if (s.y < 0) s.negate();
  const uv = new Float32Array(pa.count * 2);
  const q = new THREE.Vector3();
  for (let i = 0; i < pa.count; i++) {
    q.set(pa.getX(i), pa.getY(i), pa.getZ(i)).sub(a);
    uv[i * 2] = q.dot(e);
    uv[i * 2 + 1] = q.dot(s);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Kumpulan sumber daya mode Realistis (tekstur, material, cahaya, langit, tanah). Dibuat sekali, dibuang saat keluar mode. */
export class RealKit {
  private tex = new Map<TexName, THREE.CanvasTexture>();
  private mats = new Map<string, THREE.Material>();
  private envRT: THREE.WebGLRenderTarget | null = null;
  private sky: THREE.CanvasTexture | null = null;
  readonly lights = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  ground: THREE.Mesh | null = null;

  constructor(
    private renderer: THREE.WebGLRenderer,
    mobile: boolean,
  ) {
    const hemi = new THREE.HemisphereLight(0xcfe0f5, 0x6b5d4a, 0.55);
    this.sun = new THREE.DirectionalLight(0xffefd6, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.lights.add(hemi, this.sun, this.sun.target);
  }

  texOf(n: TexName) {
    let t = this.tex.get(n);
    if (!t) {
      t = makeTex(n);
      this.tex.set(n, t);
    }
    return t;
  }

  /** Material PBR untuk satu item model. */
  matOf(it: Item3, sel: boolean): THREE.Material {
    const spec = this.specOf(it);
    const key = sel ? `sel|${spec.key}` : spec.key;
    let m = this.mats.get(key);
    if (!m) {
      m = spec.make();
      m.userData.kit = true;
      if (sel && m instanceof THREE.MeshStandardMaterial) {
        m.emissive = new THREE.Color(0xfacc15);
        m.emissiveIntensity = 0.35;
      }
      this.mats.set(key, m);
    }
    return m;
  }

  /** Item yang tidak digambar di mode Realistis (motif garis atap sudah diwakili tekstur). */
  skip(it: Item3) {
    return it.solid.type === 'line';
  }

  /** Apakah item ini memakai tekstur (perlu UV dunia). */
  textured(it: Item3) {
    const m = this.matOf(it, false) as THREE.MeshStandardMaterial;
    return !!m.map;
  }

  private std(key: string, p: THREE.MeshStandardMaterialParameters) {
    return { key, make: () => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...p }) };
  }

  private specOf(it: Item3): { key: string; make: () => THREE.Material } {
    const col = (d: number) => (it.color ? new THREE.Color(it.color) : new THREE.Color(d));
    switch (it.kind) {
      case 'WALL':
        return it.color
          ? this.std('wall-stone', { map: this.texOf('stone'), roughness: 0.95 })
          : this.std('wall', { map: this.texOf('plaster'), roughness: 0.92 });
      case 'FLOOR':
        return this.std('floor', { map: this.texOf('tile'), roughness: 0.32, metalness: 0 });
      case 'STAIR':
        return this.std('stair', { map: this.texOf('tile'), roughness: 0.4 });
      case 'COLUMN':
      case 'BEAM':
      case 'KUDA':
      case 'SLOOF':
        return this.std('concrete', { map: this.texOf('concrete'), roughness: 0.9 });
      case 'FOOT':
        return it.color ? this.std('stone', { map: this.texOf('stone'), roughness: 0.95 }) : this.std('concrete', { map: this.texOf('concrete'), roughness: 0.9 });
      case 'ROOF':
        if (it.solid.type === 'face') return this.std(`roof${it.color}`, { color: col(0xb45309), map: this.texOf('roof'), roughness: 0.62, metalness: 0.05 });
        if (it.solid.type === 'tube') return this.std(`ridge${it.color}`, { color: col(0x7c2d12), roughness: 0.6 });
        return this.std(`roofx${it.color}`, { color: col(0xf8fafc), roughness: 0.7 });
      case 'TRUSS':
        return this.std('truss', { map: this.texOf('wood'), color: 0xc8a27a, roughness: 0.75 });
      case 'RAIL':
      case 'FENCE':
        return this.std('metal', { color: 0x3f3f46, roughness: 0.35, metalness: 0.85 });
      case 'GLASS':
        return {
          key: 'glass',
          make: () =>
            new THREE.MeshPhysicalMaterial({
              color: 0xd6ecf5,
              roughness: 0.04,
              metalness: 0,
              transparent: true,
              opacity: 0.28,
              depthWrite: false,
              side: THREE.DoubleSide,
              envMapIntensity: 1.4,
              specularIntensity: 1,
            }),
        };
      case 'FRAME':
        return this.std('frame', { map: this.texOf('wood'), color: 0x8a6a4c, roughness: 0.55 });
      case 'LEAF':
        return this.std('leaf', { map: this.texOf('wood'), color: 0xd9b48c, roughness: 0.5 });
      case 'FURN':
        return this.std('furn', { map: this.texOf('wood'), color: 0xe8dccb, roughness: 0.6 });
      case 'SAN':
        return this.std('san', { color: 0xf8fafc, roughness: 0.12, metalness: 0 });
      case 'PIPE':
        return this.std(`pipe${it.color}`, { color: col(0x0284c7), roughness: 0.45 });
      case 'TOPIAN':
        return this.std('topian', { map: this.texOf('plaster'), color: 0xece6dc, roughness: 0.9 });
      case 'ROAD':
        return this.std('road', { map: this.texOf('asphalt'), roughness: 0.95 });
      default:
        return this.std('def', { color: 0xe5e7eb, roughness: 0.8 });
    }
  }

  /** Pasang lingkungan (pantulan), langit, kabut, cahaya & tanah ke scene. */
  attach(scene: THREE.Scene, model: Model3, groundY: number, groundRot: THREE.Euler | null, groundCenter: THREE.Vector3) {
    if (!this.envRT) {
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pm.fromScene(new RoomEnvironment(), 0.04);
      pm.dispose();
    }
    scene.environment = this.envRT.texture;
    scene.environmentIntensity = 0.3;
    if (!this.sky) {
      const [c, g] = canvas(256);
      const gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, '#5b8fd1');
      gr.addColorStop(0.55, '#a9c8ea');
      gr.addColorStop(1, '#e6eef6');
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);
      this.sky = new THREE.CanvasTexture(c);
      this.sky.colorSpace = THREE.SRGBColorSpace;
    }
    scene.background = this.sky;
    const b = model.bounds;
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const half = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2 + 6;
    scene.fog = new THREE.Fog(0xdfe8f2, half * 6, half * 20);
    // Matahari dari kiri-depan atas (±45°) supaya fasad depan terang & bayangan jatuh ke kanan-belakang (terlihat dari kamera awal).
    const dir = new THREE.Vector3(-0.7, 1.05, 0.45).normalize();
    const dist = half * 3 + Math.max(b.z1, 3);
    this.sun.position.set(cx + dir.x * dist, dir.y * dist, cy + dir.z * dist);
    this.sun.target.position.set(cx, 0, cy);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -half * 1.25;
    sc.right = sc.top = half * 1.25;
    sc.near = 0.5;
    sc.far = dist * 2 + b.z1;
    sc.updateProjectionMatrix();
    this.sun.shadow.needsUpdate = true;
    if (!this.lights.parent) scene.add(this.lights);
    // Tanah rumput (luas), dimiringkan seperti grid bila tanah berkelandaian.
    if (!this.ground) {
      const size = 600;
      const g = new THREE.PlaneGeometry(size, size);
      g.rotateX(-Math.PI / 2);
      worldUV(g);
      this.ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: this.texOf('grass'), roughness: 1 }));
      this.ground.receiveShadow = true;
      this.ground.name = 'real-ground';
    }
    this.ground.position.copy(groundCenter);
    this.ground.position.y = groundY - 0.01;
    if (groundRot) this.ground.rotation.copy(groundRot);
    else this.ground.rotation.set(0, 0, 0);
    if (!this.ground.parent) scene.add(this.ground);
  }

  detach(scene: THREE.Scene) {
    scene.environment = null;
    scene.background = null;
    scene.fog = null;
    scene.remove(this.lights);
    if (this.ground) scene.remove(this.ground);
  }

  dispose() {
    for (const t of this.tex.values()) t.dispose();
    for (const m of this.mats.values()) m.dispose();
    this.tex.clear();
    this.mats.clear();
    this.envRT?.dispose();
    this.sky?.dispose();
    this.sun.shadow.map?.dispose();
    if (this.ground) {
      this.ground.geometry.dispose();
      (this.ground.material as THREE.Material).dispose();
    }
  }
}
