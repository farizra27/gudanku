/**
 * Render Foto (mode 3D Realistis): path tracing di browser (three-gpu-pathtracer, WebGL).
 * Cahaya dihitung memantul (global illumination), bayangan lembut, pantulan kaca & keramik.
 * Gambar disempurnakan bertahap (sampel demi sampel) dari posisi kamera saat tombol ditekan.
 */
import * as THREE from 'three';

type PT = import('three-gpu-pathtracer').WebGLPathTracer;

export interface PhotoProgress {
  /** Sampel yang sudah dihitung. */
  samples: number;
  /** Target sampel (selesai bila tercapai). */
  target: number;
  /** Menyiapkan scene (BVH) — belum mulai menghitung. */
  preparing: boolean;
}

/** Langit (gambar sRGB) → DataTexture float linear equirect 1024 × 512, yang dibutuhkan path tracer untuk cahaya langit. */
function envFromImage(img: CanvasImageSource & { width: number; height: number }): THREE.DataTexture {
  const w = 1024;
  const h = 512;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d')!;
  g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  const lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  const out = new Float32Array(w * h * 4);
  // Baris dibalik: DataTexture mulai dari bawah (flipY tidak berlaku).
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const si = (y * w + x) * 4;
      const di = ((h - 1 - y) * w + x) * 4;
      out[di] = lin[px[si]];
      out[di + 1] = lin[px[si + 1]];
      out[di + 2] = lin[px[si + 2]];
      out[di + 3] = 1;
    }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class PhotoRender {
  private pt: PT | null = null;
  private cancelled = false;
  private pose = '';
  /** Environment real time (PMREM) disimpan; path tracer memakai langit equirect langsung. */
  private envSaved: THREE.Texture | null | undefined = undefined;
  private envTex: THREE.DataTexture | null = null;
  /** Objek yang disembunyikan selama path tracing (mis. rumput instanced) & status tampil semula. */
  private hidden: [THREE.Object3D, boolean][] = [];
  private denoise: import('three-gpu-pathtracer').DenoiseMaterial | null = null;
  readonly target: number;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private mobile: boolean,
    /** Super Realistis: lebih banyak sampel & pantulan, hasil dihaluskan (denoise) dan di-tone-map seperti tampilan real time. */
    private opts: { hq?: boolean; hide?: THREE.Object3D[]; /** Dibuat hanya untuk foto (mis. rumput yang disatukan); dibuang begitu salinannya masuk ke path tracer. */ extra?: () => THREE.Object3D } = {},
  ) {
    this.target = opts.hq ? (mobile ? 256 : 2000) : mobile ? 128 : 600;
  }

  /** Siapkan path tracer (dimuat terpisah supaya halaman tidak bertambah berat sebelum dipakai). */
  async prepare(): Promise<boolean> {
    const { WebGLPathTracer, DenoiseMaterial } = await import('three-gpu-pathtracer');
    if (this.cancelled) return false;
    const pt = new WebGLPathTracer(this.renderer);
    pt.renderScale = this.mobile ? 0.6 : 1;
    pt.tiles.set(this.mobile ? 3 : 2, this.mobile ? 3 : 2);
    pt.bounces = this.opts.hq ? (this.mobile ? 6 : 10) : this.mobile ? 4 : 8;
    if (this.opts.hq) {
      // Denoise (smart denoise) + tone mapping ACES & sRGB dari renderer, sama seperti tampilan real time.
      const dm = new DenoiseMaterial({ sigma: 2.5, kSigma: 1, threshold: 0.12, blending: THREE.NoBlending });
      this.denoise = dm;
      pt.renderToCanvasCallback = (target, renderer, quad) => {
        const q = quad as unknown as { material: THREE.Material; render: (r: THREE.WebGLRenderer) => void };
        const prev = q.material;
        // Makin banyak sampel → derau makin sedikit → penghalusan makin ringan (detail tetap tajam).
        dm.threshold = Math.max(0.025, 0.12 / Math.sqrt(Math.max(1, pt.samples / 16)));
        dm.map = target.texture;
        q.material = dm;
        const ac = renderer.autoClear;
        renderer.autoClear = false;
        q.render(renderer);
        renderer.autoClear = ac;
        q.material = prev;
      };
    }
    pt.transmissiveBounces = 6;
    pt.filterGlossyFactor = 0.4;
    pt.minSamples = 0;
    pt.renderDelay = 0;
    pt.fadeDuration = 0;
    pt.dynamicLowRes = false;
    pt.multipleImportanceSampling = true;
    this.camera.updateMatrixWorld();
    // Beri kesempatan UI menampilkan "Menyiapkan…" sebelum BVH dibangun (sinkron, bisa ±1 detik).
    await new Promise((r) => setTimeout(r, 30));
    if (this.cancelled) {
      pt.dispose();
      return false;
    }
    for (const o of this.opts.hide || []) {
      this.hidden.push([o, o.visible]);
      o.visible = false;
    }
    const bg = this.scene.background as THREE.Texture | null;
    if (bg && bg.isTexture && bg.mapping === THREE.EquirectangularReflectionMapping && bg.image) {
      this.envSaved = this.scene.environment;
      this.envTex = envFromImage(bg.image as CanvasImageSource & { width: number; height: number });
      this.scene.environment = this.envTex;
    }
    const extra = this.opts.extra?.();
    if (extra) this.scene.add(extra);
    try {
      pt.setScene(this.scene, this.camera);
    } finally {
      if (extra) {
        this.scene.remove(extra);
        extra.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      }
    }
    if (this.cancelled) {
      pt.dispose();
      return false;
    }
    this.pt = pt;
    this.pose = this.poseOf();
    return true;
  }

  private poseOf() {
    const e = this.camera.matrixWorld.elements;
    return e.map((v) => v.toFixed(4)).join(',');
  }

  /** Kamera bergeser sejak mulai → render dibatalkan (kembali ke tampilan real time). */
  moved() {
    return !!this.pt && this.poseOf() !== this.pose;
  }

  get samples() {
    return this.pt ? Math.floor(this.pt.samples) : 0;
  }

  get done() {
    return this.samples >= this.target;
  }

  /** Hitung satu sampel (satu ubin). */
  step() {
    if (!this.pt || this.done) return;
    this.pt.renderSample();
  }

  dispose() {
    this.cancelled = true;
    if (this.envSaved !== undefined) {
      this.scene.environment = this.envSaved;
      this.envSaved = undefined;
    }
    this.envTex?.dispose();
    this.envTex = null;
    for (const [o, v] of this.hidden) o.visible = v;
    this.hidden = [];
    this.denoise?.dispose();
    this.denoise = null;
    this.pt?.dispose();
    this.pt = null;
  }
}
