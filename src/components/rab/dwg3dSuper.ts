/**
 * Mode 3D Super Realistis: di atas mode Realistis ditambah lingkungan & isi rumah dari model 3D foto-scan
 * (Poly Haven CC0, public/rab3d/models — disederhanakan & dikompres meshopt + webp):
 * pohon, semak di sekeliling rumah, rumput 3D (instanced), dan perabot sungguhan menggantikan massa sederhana
 * (meja; kasur & sofa memakai massa berkain sejak Update 22 Des). Penempatan pohon/semak/rumput acak tetapi tetap (berbiji) sehingga sama setiap dibuka.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { SuperFx } from './dwg3dFx';
import type { Item3, Model3 } from '@/lib/rab/rab3d';
import { pointInPoly } from '@/lib/rab/rabGeom';

const DIR = '/rab3d/models';
type ModelName = 'tree1' | 'tree2' | 'shrub1' | 'shrub2' | 'grass' | 'plant' | 'tableRound' | 'table';
const FILES: Record<ModelName, string> = {
  tree1: 'island_tree_02',
  tree2: 'tree_small_02',
  shrub1: 'shrub_01',
  shrub2: 'shrub_03',
  grass: 'grass_medium_01',
  plant: 'potted_plant_04',
  tableRound: 'round_wooden_table_01',
  table: 'WoodenTable_01',
};

/** Jenis furnitur denah yang diganti model 3D (bagian massa sederhananya disembunyikan). */
export const FURN_MODEL: Partial<Record<string, ModelName>> = {
  MEJA_BUNDAR: 'tableRound',
  MEJA_PANJANG: 'table',
  MEJA_KOTAK: 'table',
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Model terkompresi memakai atribut terkuantisasi (int16/int8 ternormalisasi). Path tracer (Render Foto) menggabungkan
 * semua geometri menjadi satu, sehingga atribut diubah ke float32 biasa supaya cocok dengan geometri rumah.
 */
function floatGeometry(g: THREE.BufferGeometry) {
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name];
    if (a.array instanceof Float32Array && !a.normalized && !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) continue;
    const s = a.itemSize;
    const out = new Float32Array(a.count * s);
    for (let i = 0; i < a.count; i++) {
      out[i * s] = a.getX(i);
      if (s > 1) out[i * s + 1] = a.getY(i);
      if (s > 2) out[i * s + 2] = a.getZ(i);
      if (s > 3) out[i * s + 3] = a.getW(i);
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, s));
  }
}

interface Tpl {
  root: THREE.Group;
  /** Ukuran kotak pembatas (m) & titik bawah-tengah. */
  size: THREE.Vector3;
  base: THREE.Vector3;
  /** Jejak model di tanah (x, z dari titik bawah-tengah, m), untuk memeriksa apakah ada bagian yang masuk ke bangunan. */
  foot: [number, number][];
}

/** Petak yang benar-benar ditempati model, dibaca dari titik geometrinya (satu titik per petak). */
function footOf(root: THREE.Object3D, size: THREE.Vector3, base: THREE.Vector3): [number, number][] {
  const cell = Math.max(0.02, Math.max(size.x, size.z) / 24);
  const seen = new Map<string, [number, number]>();
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      const x = v.x - base.x;
      const z = v.z - base.z;
      const k = `${Math.round(x / cell)},${Math.round(z / cell)}`;
      if (!seen.has(k)) seen.set(k, [x, z]);
    }
  });
  return [...seen.values()];
}

export class SuperKit {
  private tpl = new Map<ModelName, Tpl>();
  private loading: Promise<void> | null = null;
  ready = false;
  /** Isi lingkungan & perabot yang sedang terpasang. */
  readonly group = new THREE.Group();
  /** Rumput instanced (disembunyikan saat Render Foto supaya path tracer ringan). */
  readonly grass: THREE.InstancedMesh[] = [];

  constructor(private mobile: boolean) {
    this.group.name = 'super-env';
  }

  load(): Promise<void> {
    if (this.loading) return this.loading;
    const ld = new GLTFLoader();
    ld.setMeshoptDecoder(MeshoptDecoder);
    const names = Object.keys(FILES) as ModelName[];
    this.loading = Promise.all(
      names.map((n) =>
        ld.loadAsync(`${DIR}/${FILES[n]}.glb`).then((g) => {
          const root = g.scene;
          root.updateMatrixWorld(true);
          root.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            floatGeometry(m.geometry);
            m.castShadow = n !== 'grass';
            m.receiveShadow = true;
            for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
              const sm = mat as THREE.MeshStandardMaterial;
              // Daun & rumput (tekstur ber-alpha) terlihat dari dua sisi.
              if (sm.alphaTest > 0 || sm.transparent || n === 'grass' || n.startsWith('tree') || n.startsWith('shrub')) sm.side = THREE.DoubleSide;
            }
          });
          const box = new THREE.Box3().setFromObject(root);
          const size = box.getSize(new THREE.Vector3());
          const base = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
          this.tpl.set(n, { root, size, base, foot: footOf(root, size, base) });
        }),
      ),
    ).then(() => {
      this.ready = true;
    });
    return this.loading;
  }

  /** 29 Des: efek daun tembus cahaya, tepi terang, & kabut pada model (sekali per material). */
  dress(fx: SuperFx) {
    fx.skip = this.grass;
    for (const [n, t] of this.tpl)
      t.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          // Efek lama terikat ke lapisan yang sudah dibuang (mode sempat diganti): pasang ulang dari awal.
          if (mat.userData.fxOf === fx) continue;
          mat.userData.fxOf = fx;
          delete mat.userData.fx;
          mat.onBeforeCompile = () => {};
          fx.patch(mat, n.startsWith('table') ? 'smooth' : 'leaf');
        }
      });
  }

  private clear() {
    for (const o of [...this.group.children]) this.group.remove(o);
    for (const g of this.grass) g.dispose();
    this.grass.length = 0;
  }

  /** Salinan model, diskalakan seragam ke tinggi h (m) atau agar muat di w × l, alas di (x, y, z). */
  private place(n: ModelName, x: number, y: number, z: number, o: { h?: number; w?: number; l?: number; rotDeg?: number; spin?: number }) {
    const t = this.tpl.get(n);
    if (!t) return null;
    const holder = new THREE.Group();
    const inner = t.root.clone(true);
    let sx = t.size.x;
    let sz = t.size.z;
    // Sisi panjang model searah sisi panjang furnitur.
    const swap = o.w != null && o.l != null && sx > sz !== o.w > o.l && Math.abs(o.w - o.l) > 0.05;
    if (swap) [sx, sz] = [sz, sx];
    const k = o.h != null ? o.h / Math.max(0.01, t.size.y) : Math.min((o.w ?? sx) / Math.max(0.01, sx), (o.l ?? sz) / Math.max(0.01, sz));
    // Alas-tengah model ke titik asal, lalu (bila perlu) diputar 90°, lalu diskalakan.
    inner.position.set(-t.base.x, -t.base.y, -t.base.z);
    const swapG = new THREE.Group();
    swapG.rotation.y = swap ? Math.PI / 2 : 0;
    swapG.add(inner);
    const pivot = new THREE.Group();
    pivot.add(swapG);
    pivot.scale.setScalar(k);
    holder.add(pivot);
    holder.position.set(x, z, y);
    holder.rotation.y = o.rotDeg != null ? (-o.rotDeg * Math.PI) / 180 : (o.spin ?? 0);
    this.group.add(holder);
    return holder;
  }

  /**
   * Bangun ulang isi: pohon & semak di sekeliling bangunan, rumput 3D, perabot model.
   * built = garis luar Ruangan, Area, & bidang tanah berdinding: tidak ada bagian tanaman yang boleh masuk ke sana.
   * groundY = tinggi muka tanah three; blocked = kotak (denah x0,y0,x1,y1) yang tidak boleh ditanami (jalan dll.).
   */
  populate(model: Model3, groundY: number, furn: Item3[], blocked: [number, number, number, number][], showEnv: boolean, trees: Item3[] = [], bare: [number, number, number, number][] = [], built: [number, number][][] = []) {
    this.clear();
    if (!this.ready) return;
    const b = model.bounds;
    const inBlocked = (x: number, y: number, pad = 0) =>
      blocked.some(([x0, y0, x1, y1]) => x > x0 - pad && x < x1 + pad && y > y0 - pad && y < y1 + pad) ||
      (x > b.x0 - pad && x < b.x1 + pad && y > b.y0 - pad && y < b.y1 + pad);
    // 29 Des: diperiksa seluruh jejak tanamannya, bukan hanya titik tanamnya (satu cetakan rumput panjangnya bisa beberapa meter).
    const zones = built.map((poly) => ({ poly, x0: Math.min(...poly.map((q) => q[0])), x1: Math.max(...poly.map((q) => q[0])), y0: Math.min(...poly.map((q) => q[1])), y1: Math.max(...poly.map((q) => q[1])) }));
    const intrudes = (n: ModelName, x: number, y: number, k: number, spin: number) => {
      const t = this.tpl.get(n);
      if (!t) return false;
      const rad = Math.hypot(t.size.x, t.size.z) * k;
      const near = zones.filter((q) => x > q.x0 - rad && x < q.x1 + rad && y > q.y0 - rad && y < q.y1 + rad);
      if (!near.length) return false;
      const c = Math.cos(spin) * k;
      const s = Math.sin(spin) * k;
      return t.foot.some(([fx, fz]) => {
        const px = x + fx * c + fz * s;
        const py = y - fx * s + fz * c;
        return near.some((q) => px > q.x0 && px < q.x1 && py > q.y0 && py < q.y1 && pointInPoly(q.poly, px, py));
      });
    };
    const scaleTo = (n: ModelName, h: number) => h / Math.max(0.01, this.tpl.get(n)?.size.y ?? 1);
    const doors = (model.openings || []).filter((o) => o.door).map((o) => [o.at[0], o.at[1]] as const);
    const nearDoor = (x: number, y: number) => doors.some(([dx, dy]) => Math.hypot(x - dx, y - dy) < 1.6);

    if (showEnv) {
      const r = rng(7);
      // Pohon: 5–7 batang di cincin 3–10 m dari bangunan.
      const trees: [number, number][] = [];
      const want = this.mobile ? 4 : 7;
      for (let i = 0; i < 200 && trees.length < want; i++) {
        const side = Math.floor(r() * 4);
        const d = 3 + r() * 7;
        const tpos = r();
        const x = side === 0 ? b.x0 - d : side === 1 ? b.x1 + d : b.x0 - 4 + tpos * (b.x1 - b.x0 + 8);
        const y = side === 2 ? b.y0 - d : side === 3 ? b.y1 + d : b.y0 - 4 + tpos * (b.y1 - b.y0 + 8);
        if (inBlocked(x, y, 2.5) || trees.some(([tx, ty]) => Math.hypot(tx - x, ty - y) < 4.5)) continue;
        const big = trees.length % 2 === 0;
        const n: ModelName = big ? 'tree1' : 'tree2';
        const h = big ? 6 + r() * 2 : 3.5 + r() * 1.2;
        const spin = r() * Math.PI * 2;
        if (intrudes(n, x, y, scaleTo(n, h), spin)) continue;
        trees.push([x, y]);
        this.place(n, x, y, groundY, { h, spin });
      }
      // Semak di sepanjang keliling bangunan (tidak di depan pintu / jalan).
      const off = 0.6;
      const edges: [number, number, number, number][] = [
        [b.x0 - off, b.y0 - off, b.x1 + off, b.y0 - off],
        [b.x1 + off, b.y0 - off, b.x1 + off, b.y1 + off],
        [b.x1 + off, b.y1 + off, b.x0 - off, b.y1 + off],
        [b.x0 - off, b.y1 + off, b.x0 - off, b.y0 - off],
      ];
      for (const [ax, ay, bx, by] of edges) {
        const L = Math.hypot(bx - ax, by - ay);
        const n = Math.floor(L / 1.5);
        for (let i = 1; i < n; i++) {
          if (r() < 0.3) continue;
          const t = i / n;
          const x = ax + (bx - ax) * t;
          const y = ay + (by - ay) * t;
          if (nearDoor(x, y) || blocked.some(([x0, y0, x1, y1]) => x > x0 - 0.5 && x < x1 + 0.5 && y > y0 - 0.5 && y < y1 + 0.5)) continue;
          const kind: ModelName = r() < 0.5 ? 'shrub1' : 'shrub2';
          const h = 0.6 + r() * 0.5;
          const spin = r() * Math.PI * 2;
          if (!intrudes(kind, x, y, scaleTo(kind, h), spin)) this.place(kind, x, y, groundY, { h, spin });
        }
      }
      // Rumput 3D (instanced) di sekitar bangunan.
      const gt = this.tpl.get('grass');
      if (gt) {
        const count = this.mobile ? 400 : 2600;
        const mats: THREE.Matrix4[] = [];
        const m4 = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const up = new THREE.Vector3(0, 1, 0);
        for (let i = 0; i < count * 3 && mats.length < count; i++) {
          const ang = r() * Math.PI * 2;
          const d = 0.4 + Math.pow(r(), 1.6) * 22;
          const cx = (b.x0 + b.x1) / 2;
          const cy = (b.y0 + b.y1) / 2;
          const hx = (b.x1 - b.x0) / 2 + d;
          const hy = (b.y1 - b.y0) / 2 + d;
          const x = cx + Math.cos(ang) * hx;
          const y = cy + Math.sin(ang) * hy;
          if (inBlocked(x, y, 0.2)) continue;
          const s = (0.35 + r() * 0.35) / Math.max(0.01, gt.size.y);
          const spin = r() * Math.PI * 2;
          // Satu cetakan = sebaris rumpun yang panjang: periksa sepanjang barisnya.
          const half = (gt.size.x * s) / 2;
          if (bare.length && [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].some((t) => bare.some(([x0, y0, x1, y1]) => { const [px, py] = [x + Math.cos(spin) * half * t, y - Math.sin(spin) * half * t]; return px > x0 - 0.2 && px < x1 + 0.2 && py > y0 - 0.2 && py < y1 + 0.2; }))) continue;
          if (intrudes('grass', x, y, s, spin)) continue;
          q.setFromAxisAngle(up, spin);
          m4.compose(new THREE.Vector3(x, groundY, y), q, new THREE.Vector3(s, s * (0.8 + r() * 0.5), s));
          mats.push(m4.clone());
        }
        gt.root.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const local = new THREE.Matrix4().makeTranslation(-gt.base.x, -gt.base.y, -gt.base.z).multiply(m.matrixWorld);
          const im = new THREE.InstancedMesh(m.geometry, m.material, mats.length);
          mats.forEach((mm, i) => im.setMatrixAt(i, mm.clone().multiply(local)));
          im.instanceMatrix.needsUpdate = true;
          im.receiveShadow = true;
          im.computeBoundingSphere();
          this.group.add(im);
          this.grass.push(im);
        });
      }
    }

    // Perabot model menggantikan massa sederhana.
    const seen = new Set<string>();
    // Pohon taman yang dipasang sendiri: tinggi & tajuk mengikuti isian.
    for (const it of trees) {
      const t = it.tree;
      if (!t || seen.has(it.land!)) continue;
      seen.add(it.land!);
      const n: ModelName = t.h > 3.5 ? 'tree1' : 'tree2';
      const h = this.place(n, t.x, t.y, t.z, { h: t.h, spin: t.x * 3 + t.y });
      const s = this.tpl.get(n)?.size;
      if (!h || !s) continue;
      const k = Math.max(0.5, Math.min(2, t.w / Math.max(0.1, (Math.max(s.x, s.z) * t.h) / Math.max(0.01, s.y))));
      h.scale.set(k, 1, k);
      h.userData.floor = it.floor;
    }
    for (const it of furn) {
      const f = it.furn;
      if (!f || seen.has(f.id)) continue;
      const n = FURN_MODEL[f.kind];
      if (!n) continue;
      seen.add(f.id);
      const h = this.place(n, f.x, f.y, f.z0, { w: f.w, l: f.l, rotDeg: f.rot });
      if (h) {
        h.userData.floor = it.floor;
        h.userData.furn = f.id;
      }
    }
  }

  /** Perabot hanya tampil bila lantainya tampil. */
  setFloorVisible(fn: (floor: number) => boolean) {
    for (const o of this.group.children) if (o.userData.floor != null) o.visible = fn(o.userData.floor as number);
  }

  dispose() {
    this.clear();
    for (const t of this.tpl.values())
      t.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
          mat.dispose();
        }
      });
    this.tpl.clear();
  }
}
