/**
 * Ekspor model 3D (Update 22 Des malam, batch 6) untuk dirender di Blender / SketchUp.
 *  - GLB: material PBR bertekstur, cat per muka, titik lampu. Blender & SketchUp 2024 ke atas.
 *  - DAE (Collada): warna polos tanpa tekstur, untuk SketchUp yang belum bisa membaca GLB.
 * Isi: seluruh bangunan (semua lantai), satuan meter, dikelompokkan per lantai lalu per bagian.
 */
import * as THREE from 'three';
import type { RabSiteModel } from '@/types/rab';
import { buildModel3, GROUND, type Item3 } from '@/lib/rab/rab3d';
import { floorName } from '@/lib/rab/rabFloors';
import { makeSeams } from './dwg3dEdges';
import { geomOf, sealTris } from './dwg3dGeom';
import { makePaint3 } from './dwg3dPaint';
import { planeUV, RealKit, tileUV, worldUV } from './dwg3dReal';

export type Format3D = 'GLB' | 'DAE';
export interface Export3DOpts {
  format: Format3D;
  /** Perabot, sanitasi, lampu, saklar & stopkontak. */
  furn: boolean;
  /** Rangka atap (kuda-kuda, gording, kaso) di bawah penutup atap. */
  truss: boolean;
  /** Jalan / akses di depan bangunan. */
  road: boolean;
}

/** Daya lampu LED (W) → candela: ±90 lm per watt, menyebar ke segala arah. */
const CD_PER_WATT = 90 / (4 * Math.PI);
const MAX_TEX = 1024;
const WALL_ITEM: Item3 = { kind: 'WALL', floor: 1, solid: { type: 'line', segs: [] } };

const PART: Record<Item3['kind'], string> = {
  WALL: 'Dinding',
  FLOOR: 'Lantai & dak',
  COLUMN: 'Kolom',
  STAIR: 'Tangga',
  ROOF: 'Atap',
  KUDA: 'Dinding kuda-kuda',
  RAIL: 'Railing',
  GLASS: 'Kaca',
  FRAME: 'Kusen',
  LEAF: 'Daun pintu & jendela',
  FURN: 'Perabot',
  PIPE: 'Pipa',
  SAN: 'Sanitasi',
  FOOT: 'Pondasi',
  SLOOF: 'Sloof',
  BEAM: 'Balok',
  TOPIAN: 'Topian',
  LISP: 'Lisplang beton',
  ROSTER: 'Roster',
  ARCH: 'Ornamen arch',
  ROAD: 'Jalan',
  FENCE: 'Pagar',
  CEIL: 'Plafon',
  LAMP: 'Lampu',
  ELEC: 'Saklar & stopkontak',
  CABLE: 'Kabel',
  TRUSS: 'Rangka atap',
  LAND: 'Taman & kolam',
};

const wanted = (it: Item3, o: Export3DOpts) => {
  if (it.floor === GROUND || it.low || it.solid.type === 'line' || it.kind === 'PIPE' || it.kind === 'CABLE') return false;
  if (it.kind === 'FURN' || it.kind === 'SAN' || it.kind === 'LAMP' || it.kind === 'ELEC') return o.furn;
  if (it.kind === 'TRUSS') return o.truss;
  if (it.kind === 'ROAD') return o.road;
  return true;
};

/** Muka selalu menghadap ke luar benda: SketchUp & Blender membedakan sisi depan dan belakang. */
function orient(g: THREE.BufferGeometry, it: Item3) {
  const t = it.solid.type;
  if (t === 'tris' || (it.solid.type === 'mesh' && it.solid.open)) return;
  const pa = g.getAttribute('position');
  const na = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const [A, B, C, n, m] = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
  let vol = 0;
  let up = 0;
  for (let i = 0; i + 2 < pa.count; i += 3) {
    A.fromBufferAttribute(pa, i);
    B.fromBufferAttribute(pa, i + 1);
    C.fromBufferAttribute(pa, i + 2);
    vol += A.dot(m.crossVectors(B, C));
    up += n.subVectors(B, A).cross(m.subVectors(C, A)).y;
  }
  const flip = t === 'face' ? up < 0 : vol < 0;
  const swap = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, j: number) => {
    for (let k = 0; k < a.itemSize; k++) {
      const v = a.getComponent(i, k);
      a.setComponent(i, k, a.getComponent(j, k));
      a.setComponent(j, k, v);
    }
  };
  for (let i = 0; i + 2 < pa.count; i += 3) {
    if (flip) for (const a of [pa, na, uv]) if (a) swap(a, i + 1, i + 2);
    A.fromBufferAttribute(pa, i);
    n.fromBufferAttribute(pa, i + 1).sub(A).cross(m.fromBufferAttribute(pa, i + 2).sub(A));
    for (let k = i; k < i + 3; k++) if (n.dot(m.fromBufferAttribute(na, k)) < 0) na.setXYZ(k, -m.x, -m.y, -m.z);
  }
}

/** Segitiga benda bercat dikelompokkan per warna; petak ±10 cm yang sewarna di satu muka balok disatukan lagi. */
function byColor(g: THREE.BufferGeometry, box: boolean): Map<string, number[]> {
  const col = g.getAttribute('color');
  const c = new THREE.Color();
  const hexAt = (i: number) => `#${c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).getHexString()}`;
  const out = new Map<string, number[]>();
  const push = (h: string, ids: number[]) => {
    const l = out.get(h);
    if (l) l.push(...ids);
    else out.set(h, ids);
  };
  const n = col.count;
  if (!box) {
    for (let i = 0; i + 2 < n; i += 3) push(hexAt(i), [i, i + 1, i + 2]);
    return out;
  }
  const na = g.getAttribute('normal');
  const same = (i: number, j: number) => na.getX(i) * na.getX(j) + na.getY(i) * na.getY(j) + na.getZ(i) * na.getZ(j) > 0.999;
  // Petak BoxGeometry: titik (a, b, d, b, c, d); petak sebelahnya menempel di tepi d–c.
  for (let q = 0; q + 5 < n; ) {
    const h = hexAt(q);
    if (hexAt(q + 3) !== h) {
      push(h, [q, q + 1, q + 2]);
      push(hexAt(q + 3), [q + 3, q + 4, q + 5]);
      q += 6;
      continue;
    }
    let e = q;
    while (e + 11 < n && hexAt(e + 6) === h && hexAt(e + 9) === h && same(q, e + 6)) e += 6;
    push(h, [q, q + 1, e + 2, q + 1, e + 4, e + 2]);
    q = e + 6;
  }
  return out;
}

const imgOf = async (t: THREE.Texture | null | undefined): Promise<CanvasImageSource | null> => {
  if (!t) return null;
  // Gambar Desain Lantai digambar ke kanvas keramiknya sesudah dimuat.
  if (t.userData?.ready) await t.userData.ready;
  const dl = Date.now() + 8000;
  // Foto desain pintu dimuat menyusul oleh TextureLoader.
  while (!t.image && Date.now() < dl) await new Promise((r) => setTimeout(r, 50));
  const im = t.image as HTMLImageElement | HTMLCanvasElement | undefined;
  if (!im) return null;
  if (im instanceof HTMLImageElement && !im.complete) await im.decode().catch(() => undefined);
  return im.width ? im : null;
};

/** Ciri tampilan material: dua material layar yang tampilannya sama menjadi satu material di file. */
const lookOf = (m: THREE.MeshPhysicalMaterial) =>
  [m.color.getHexString(), m.map?.source.uuid, m.map?.repeat.x, m.normalMap?.source.uuid, m.normalScale?.x, m.roughnessMap?.source.uuid, m.roughness, m.metalness, m.transparent ? m.opacity : 1].join('|');

/**
 * Benda digembungkan sepersekian milimeter, berbeda-beda per benda. Kolom, balok, dan dinding di 3D saling menumpuk dengan muka
 * tepat sebidang; di layar warnanya sama, tetapi perender (Cycles, V-Ray) menggambar muka yang berimpit sebagai bercak hitam.
 */
function inflate(g: THREE.BufferGeometry, e: number) {
  const pa = g.getAttribute('position');
  const [A, B, C, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const at = new Map<string, THREE.Vector3[]>();
  const keyOf = (i: number) => `${Math.round(pa.getX(i) * 2e4)},${Math.round(pa.getY(i) * 2e4)},${Math.round(pa.getZ(i) * 2e4)}`;
  const keys: string[] = [];
  for (let i = 0; i < pa.count; i++) keys.push(keyOf(i));
  for (let i = 0; i + 2 < pa.count; i += 3) {
    A.fromBufferAttribute(pa, i);
    B.fromBufferAttribute(pa, i + 1).sub(A);
    C.fromBufferAttribute(pa, i + 2).sub(A);
    n.crossVectors(B, C);
    if (n.lengthSq() < 1e-16) continue;
    n.normalize();
    for (let k = i; k < i + 3; k++) {
      const l = at.get(keys[k]) ?? [];
      // Hanya arah yang berbeda (muka-muka siku); sisi tabung yang hampir searah dihitung sekali.
      if (!l.some((q) => q.dot(n) > 0.5)) l.push(n.clone());
      at.set(keys[k], l);
    }
  }
  for (let i = 0; i < pa.count; i++) for (const q of at.get(keys[i]) ?? []) pa.setXYZ(i, pa.getX(i) + q.x * e, pa.getY(i) + q.y * e, pa.getZ(i) + q.z * e);
}

interface OutMat {
  mat: THREE.MeshStandardMaterial;
  /** Ulangan tekstur yang dipanggang ke UV (SketchUp tidak membaca KHR_texture_transform). */
  rep: [number, number];
  /** Warna rata-rata (untuk DAE). */
  flat: THREE.Color;
}

class MatBook {
  private byKey = new Map<string, Promise<OutMat>>();
  private maps = new Map<string, THREE.Texture>();
  private names = new Map<string, number>();
  all: OutMat[] = [];

  private name(n: string) {
    const k = (this.names.get(n) ?? 0) + 1;
    this.names.set(n, k);
    return k > 1 ? `${n} ${k}` : n;
  }

  private canvas(im: CanvasImageSource & { width: number; height: number }, tint: THREE.Color | null) {
    const k = Math.min(1, MAX_TEX / Math.max(im.width, im.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.width * k));
    c.height = Math.max(1, Math.round(im.height * k));
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(im, 0, 0, c.width, c.height);
    if (tint) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = `#${tint.getHexString()}`;
      g.fillRect(0, 0, c.width, c.height);
    }
    return c;
  }

  private async tex(src: THREE.Texture | null, tint: THREE.Color | null): Promise<THREE.Texture | null> {
    const im = (await imgOf(src)) as (CanvasImageSource & { width: number; height: number }) | null;
    if (!src || !im) return null;
    const key = `${src.source.uuid}|${tint?.getHexString() ?? ''}`;
    let t = this.maps.get(key);
    if (!t) {
      t = new THREE.CanvasTexture(this.canvas(im, tint));
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = src.colorSpace;
      t.userData.mimeType = 'image/jpeg';
      this.maps.set(key, t);
    }
    return t;
  }

  private avg(t: THREE.Texture): THREE.Color {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(t.image as HTMLCanvasElement, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data;
    const s = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k] / 64 / 255;
    return new THREE.Color().setRGB(s[0], s[1], s[2], THREE.SRGBColorSpace);
  }

  /** Material layar (RealKit) → material ekspor. `paint` = warna cat: warna polos + tekstur kasar plester. */
  get(src: THREE.Material, label: string, paint?: string): Promise<OutMat> {
    const glow = src.userData.glowOut as THREE.Color | undefined;
    const key = glow ? `glow|${glow.getHexString()}` : `${lookOf(src as THREE.MeshPhysicalMaterial)}|${paint ?? ''}`;
    let p = this.byKey.get(key);
    if (!p) {
      p = this.make(src as THREE.MeshPhysicalMaterial, this.name(paint ? `Cat ${paint.toUpperCase()}` : label), paint);
      this.byKey.set(key, p);
    }
    return p;
  }

  private async make(s: THREE.MeshPhysicalMaterial, name: string, paint?: string): Promise<OutMat> {
    const color = new THREE.Color(paint ?? s.color);
    const m = new THREE.MeshStandardMaterial({ name, color, roughness: s.roughness, metalness: s.metalness });
    const ref = s.map ?? s.normalMap;
    // SketchUp membuang warna dasar bila materialnya bertekstur → warna dicampur langsung ke gambarnya.
    if (s.map && !paint) {
      const white = color.r > 0.995 && color.g > 0.995 && color.b > 0.995;
      m.map = await this.tex(s.map, white ? null : color);
      if (m.map) m.color.set(0xffffff);
    }
    m.normalMap = await this.tex(s.normalMap, null);
    if (m.normalMap) m.normalScale.copy(s.normalScale);
    // Peta roughness abu-abu dipakai di kanal G; kanal B (metal) dinolkan oleh metalness 0.
    m.roughnessMap = await this.tex(s.roughnessMap, null);
    m.metalnessMap = m.roughnessMap;
    if (s.transparent) {
      m.transparent = true;
      m.opacity = s.opacity;
      m.side = THREE.DoubleSide;
    }
    if (s.userData.glowOut) m.emissive.copy(s.userData.glowOut as THREE.Color);
    const o: OutMat = { mat: m, rep: ref ? [ref.repeat.x, ref.repeat.y] : [1, 1], flat: m.map ? this.avg(m.map) : m.color.clone() };
    this.all.push(o);
    return o;
  }

  dispose() {
    for (const t of this.maps.values()) t.dispose();
    for (const o of this.all) o.mat.dispose();
  }
}

interface Chunk {
  mat: OutMat;
  pos: number[];
  nor: number[];
  uv: number[];
}
interface Part {
  floor: string;
  name: string;
  chunks: Map<OutMat, Chunk>;
}

async function collect(site: RabSiteModel, o: Export3DOpts, kit: RealKit, book: MatBook) {
  const model = buildModel3(site, { struct: true, show: { gantung: true }, plaster: true, tiles: true });
  const paint = makePaint3(site, model, true);
  const plaster = kit.matOf(WALL_ITEM, false);
  const parts = new Map<string, Part>();
  const put = (it: Item3, label: string, mat: OutMat, g: THREE.BufferGeometry, ids: number[] | null) => {
    const floor = floorName(site, it.floor);
    const name = it.furn ? `${label} ${it.furn.kind.toLowerCase().replace(/_/g, ' ')}` : label;
    // Perabot tetap terpisah per buah supaya mudah diganti model lain.
    const key = `${it.floor}|${name}|${it.furn?.id ?? ''}`;
    let p = parts.get(key);
    if (!p) parts.set(key, (p = { floor, name, chunks: new Map() }));
    let c = p.chunks.get(mat);
    if (!c) p.chunks.set(mat, (c = { mat, pos: [], nor: [], uv: [] }));
    const [pa, na, uv] = ['position', 'normal', 'uv'].map((k) => g.getAttribute(k));
    const n = ids ? ids.length : pa.count;
    for (let k = 0; k < n; k++) {
      const i = ids ? ids[k] : k;
      c.pos.push(pa.getX(i), pa.getY(i), pa.getZ(i));
      c.nor.push(na.getX(i), na.getY(i), na.getZ(i));
      c.uv.push(uv ? uv.getX(i) * mat.rep[0] : 0, uv ? uv.getY(i) * mat.rep[1] : 0);
    }
  };
  let tick = 0;
  for (const it of paint.items) {
    if (!wanted(it, o)) continue;
    // Beri napas ke layar supaya tulisan proses tetap berjalan di HP.
    if (++tick % 400 === 0) await new Promise((r) => setTimeout(r));
    const solid = it.solid.type !== 'face' && it.solid.type !== 'tris' && !(it.solid.type === 'mesh' && it.solid.open);
    const puff = 0.0002 + (tick % 83) * 0.00002;
    const label = it.sub === 'PARAPET' ? 'Parapet' : PART[it.kind];
    if (paint.painted(it)) {
      const g = paint.paintGeom(geomOf(it, 0.1), false, it);
      orient(g, it);
      if (solid) inflate(g, puff);
      worldUV(g);
      for (const [hex, ids] of byColor(g, it.solid.type === 'box')) put(it, label, await book.get(plaster, label, hex), g, ids);
      g.dispose();
      continue;
    }
    const src = kit.matOf(it, false) as THREE.MeshStandardMaterial;
    const g0 = geomOf(it, 0, true);
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (g !== g0) g0.dispose();
    if (!g.getAttribute('position').count) continue;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const s = it.solid;
    if (!src.userData.ownUV) {
      if (it.kind === 'ROOF' && s.type === 'face' && s.pts.length >= 3) planeUV(g, new THREE.Vector3(s.pts[0][0], s.pts[0][2], s.pts[0][1]), new THREE.Vector3(s.pts[1][0], s.pts[1][2], s.pts[1][1]));
      else worldUV(g);
    }
    if (it.tile) tileUV(g, it.tile);
    orient(g, it);
    if (solid) inflate(g, puff);
    if (it.glow) src.userData.glowOut = new THREE.Color(it.color ?? '#ffffff');
    put(it, label, await book.get(src, it.glow ? 'Cahaya lampu' : label), g, null);
    g.dispose();
    if (it.kind === 'FLOOR' && it.floor > Math.min(...model.base.keys())) {
      const eg = paint.slabEdgeGeom(it);
      if (eg) {
        worldUV(eg);
        for (const [hex, ids] of byColor(eg, false)) put(it, 'Tepi dak', await book.get(plaster, label, hex), eg, ids);
        eg.dispose();
      }
    }
  }
  return { model, parts: [...parts.values()] };
}

async function toGlb(title: string, site: RabSiteModel, parts: Part[], lamps: NonNullable<ReturnType<typeof buildModel3>['lamps']>): Promise<Blob> {
  const [{ GLTFExporter }, { mergeVertices }] = await Promise.all([import('three/examples/jsm/exporters/GLTFExporter.js'), import('three/examples/jsm/utils/BufferGeometryUtils.js')]);
  const root = new THREE.Group();
  root.name = title;
  const floors = new Map<string, THREE.Group>();
  const floorOf = (n: string) => {
    let g = floors.get(n);
    if (!g) {
      g = new THREE.Group();
      g.name = n;
      floors.set(n, g);
      root.add(g);
    }
    return g;
  };
  const geos: THREE.BufferGeometry[] = [];
  for (const p of parts) {
    const holder = p.chunks.size > 1 ? new THREE.Group() : null;
    if (holder) {
      holder.name = `${p.floor} - ${p.name}`;
      floorOf(p.floor).add(holder);
    }
    for (const c of p.chunks.values()) {
      const g0 = new THREE.BufferGeometry();
      g0.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3));
      g0.setAttribute('normal', new THREE.Float32BufferAttribute(c.nor, 3));
      if (c.mat.mat.map || c.mat.mat.normalMap) g0.setAttribute('uv', new THREE.Float32BufferAttribute(c.uv, 2));
      const g = mergeVertices(g0, 1e-5);
      g0.dispose();
      geos.push(g);
      const mesh = new THREE.Mesh(g, c.mat.mat);
      mesh.name = holder ? `${p.floor} - ${p.name} - ${c.mat.mat.name}` : `${p.floor} - ${p.name}`;
      (holder ?? floorOf(p.floor)).add(mesh);
    }
  }
  lamps.forEach((l, i) => {
    const pl = new THREE.PointLight(l.color, Math.max(1, l.watt) * CD_PER_WATT, 0, 2);
    pl.name = `Cahaya ${i + 1} (${Math.round(l.watt)} W)`;
    pl.position.set(l.at[0], l.at[2], l.at[1]);
    floorOf(floorName(site, l.floor)).add(pl);
  });
  try {
    const buf = (await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false })) as ArrayBuffer;
    return new Blob([buf], { type: 'model/gltf-binary' });
  } finally {
    for (const g of geos) g.dispose();
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const r5 = (v: number) => String(Math.round(v * 1e5) / 1e5);

/** Collada 1.4.1, Z ke atas, meter. Denah three (x, tinggi, z) → (x, −z, tinggi). */
function toDae(title: string, parts: Part[], mats: OutMat[]): Blob {
  const id = new Map(mats.map((m, i) => [m, `m${i}`]));
  const rgb = (c: THREE.Color) => {
    const q = c.clone().convertLinearToSRGB();
    return `${r5(q.r)} ${r5(q.g)} ${r5(q.b)}`;
  };
  const fx: string[] = [];
  const ms: string[] = [];
  for (const m of mats) {
    const k = id.get(m)!;
    const op = m.mat.transparent ? m.mat.opacity : 1;
    fx.push(`<effect id="${k}-fx"><profile_COMMON><technique sid="common"><lambert><diffuse><color>${rgb(m.flat)} 1</color></diffuse>${op < 1 ? `<transparent opaque="A_ONE"><color>1 1 1 1</color></transparent><transparency><float>${r5(op)}</float></transparency>` : ''}</lambert></technique></profile_COMMON></effect>`);
    ms.push(`<material id="${k}" name="${esc(m.mat.name)}"><instance_effect url="#${k}-fx"/></material>`);
  }
  const geo: string[] = [];
  const nodes = new Map<string, string[]>();
  parts.forEach((p, i) => {
    const idx = new Map<string, number>();
    const pos: string[] = [];
    const at = (x: number, y: number, z: number) => {
      const k = `${r5(x)} ${r5(-z)} ${r5(y)}`;
      let n = idx.get(k);
      if (n == null) {
        idx.set(k, (n = idx.size));
        pos.push(k);
      }
      return n;
    };
    const tris: string[] = [];
    const bind: string[] = [];
    for (const c of p.chunks.values()) {
      const ids: number[] = [];
      for (let k = 0; k + 8 < c.pos.length; k += 9) {
        const t = [0, 3, 6].map((d) => at(c.pos[k + d], c.pos[k + d + 1], c.pos[k + d + 2]));
        if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) ids.push(...t);
      }
      const k = id.get(c.mat)!;
      tris.push(`<triangles count="${ids.length / 3}" material="${k}"><input semantic="VERTEX" source="#g${i}-v" offset="0"/><p>${ids.join(' ')}</p></triangles>`);
      bind.push(`<instance_material symbol="${k}" target="#${k}"/>`);
    }
    const nm = esc(`${p.floor} - ${p.name}`);
    geo.push(
      `<geometry id="g${i}" name="${nm}"><mesh><source id="g${i}-p"><float_array id="g${i}-a" count="${pos.length * 3}">${pos.join(' ')}</float_array><technique_common><accessor source="#g${i}-a" count="${pos.length}" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source><vertices id="g${i}-v"><input semantic="POSITION" source="#g${i}-p"/></vertices>${tris.join('')}</mesh></geometry>`,
    );
    const l = nodes.get(p.floor) ?? [];
    l.push(`<node id="n${i}" name="${nm}"><instance_geometry url="#g${i}"><bind_material><technique_common>${bind.join('')}</technique_common></bind_material></instance_geometry></node>`);
    nodes.set(p.floor, l);
  });
  const now = new Date().toISOString();
  const scene = [...nodes].map(([f, l], i) => `<node id="f${i}" name="${esc(f)}">${l.join('')}</node>`).join('');
  return new Blob(
    [
      `<?xml version="1.0" encoding="utf-8"?>\n<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1"><asset><contributor><authoring_tool>RaB.Ku</authoring_tool></contributor><created>${now}</created><modified>${now}</modified><unit name="meter" meter="1"/><up_axis>Z_UP</up_axis></asset>`,
      `<library_effects>${fx.join('')}</library_effects><library_materials>${ms.join('')}</library_materials><library_geometries>`,
      ...geo,
      `</library_geometries><library_visual_scenes><visual_scene id="scene" name="${esc(title)}">${scene}</visual_scene></library_visual_scenes><scene><instance_visual_scene url="#scene"/></scene></COLLADA>`,
    ],
    { type: 'model/vnd.collada+xml' },
  );
}

export async function export3D(site: RabSiteModel, title: string, o: Export3DOpts): Promise<{ blob: Blob; name: string; tris: number }> {
  const renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas') });
  renderer.setSize(4, 4, false);
  const kit = new RealKit(renderer, true);
  const book = new MatBook();
  try {
    await kit.load();
    const { model, parts } = await collect(site, o, kit, book);
    if (!parts.length) throw new Error('Belum ada ruangan yang bisa diekspor.');
    const blob = o.format === 'GLB' ? await toGlb(title, site, parts, o.furn ? model.lamps ?? [] : []) : toDae(title, parts, book.all);
    const tris = parts.reduce((a, p) => a + [...p.chunks.values()].reduce((b, c) => b + c.pos.length / 9, 0), 0);
    return { blob, name: `3D ${title}.${o.format.toLowerCase()}`.replace(/[\\/:*?"<>|]/g, '-'), tris };
  } finally {
    book.dispose();
    kit.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

/** Susunan benda untuk foto: bahan & geometri sama persis dengan mode Realistis (Dicat) di layar 3D. */
async function realMeshes(site: RabSiteModel, model: ReturnType<typeof buildModel3>, kit: RealKit, mats: THREE.Material[]): Promise<THREE.Mesh[]> {
  const paint = makePaint3(site, model, true);
  const seams = makeSeams(paint.items, (it, x, y, z, nx, ny) => paint.sideColor(it, x, y, z, nx, ny, false));
  const base = kit.matOf(WALL_ITEM, false) as THREE.MeshStandardMaterial;
  const painted = (solid: boolean) => {
    const m = base.clone();
    m.vertexColors = true;
    m.color.set(0xffffff);
    m.userData = {};
    if (solid) {
      m.side = THREE.FrontSide;
      m.shadowSide = THREE.DoubleSide;
    }
    mats.push(m);
    return m;
  };
  const [solidMat, flatMat] = [painted(true), painted(false)];
  const lowest = Math.min(...model.base.keys());
  const out: THREE.Mesh[] = [];
  let tick = 0;
  for (const it of paint.items) {
    if (!wanted(it, { format: 'GLB', furn: true, truss: true, road: true })) continue;
    if (++tick % 400 === 0) await new Promise((r) => setTimeout(r));
    const pt = paint.painted(it);
    const g = pt ? paint.paintGeom(geomOf(it, 0.1), false, it) : geomOf(it, 0, true);
    if (pt) seams(it, g);
    const s = it.solid;
    if (it.kind === 'CEIL' && s.type === 'tris') sealTris(g);
    if (kit.textured(pt ? WALL_ITEM : it)) {
      if (it.kind === 'ROOF' && s.type === 'face' && s.pts.length >= 3) planeUV(g, new THREE.Vector3(s.pts[0][0], s.pts[0][2], s.pts[0][1]), new THREE.Vector3(s.pts[1][0], s.pts[1][2], s.pts[1][1]));
      else worldUV(g);
    }
    if (it.tile) tileUV(g, it.tile);
    const m = new THREE.Mesh(g, pt ? (s.type === 'box' || s.type === 'obox' ? solidMat : flatMat) : kit.matOf(it, false));
    m.castShadow = it.kind !== 'GLASS' && it.kind !== 'CEIL';
    m.receiveShadow = true;
    m.userData.road = it.kind === 'ROAD';
    if (it.kind === 'GLASS') m.renderOrder = 1;
    out.push(m);
    const eg = it.kind === 'FLOOR' && it.floor > lowest ? paint.slabEdgeGeom(it) : null;
    if (eg) {
      worldUV(eg);
      const em = new THREE.Mesh(eg, flatMat);
      em.receiveShadow = true;
      out.push(em);
    }
  }
  return out;
}

export type ViewKey = 'DEPAN_KIRI' | 'DEPAN_KANAN' | 'BELAKANG' | 'ATAS';
/** Arah mendatar kamera terhadap muka depan (derajat, + = ke kanan penonton) & tinggi pandangnya. */
const VIEW: Record<ViewKey, { turn: number; pitch: number }> = {
  DEPAN_KIRI: { turn: -35, pitch: 9 },
  DEPAN_KANAN: { turn: 35, pitch: 9 },
  BELAKANG: { turn: 145, pitch: 12 },
  ATAS: { turn: -30, pitch: 38 },
};
/** Arah keluar muka depan di denah (x, y). Muka depan = fasad yang dipilih, bawaan Selatan (bawah denah). */
const FRONT = { S: [0, 1], U: [0, -1], T: [1, 0], B: [-1, 0] } as const;

/** Batch 26: gambar perspektif seluruh bangunan (mode Dicat, siang) untuk surat penawaran, sebagai JPEG. */
export async function renderViews(site: RabSiteModel, views: ViewKey[], w = 1400, h = 800, onStep?: (i: number) => void): Promise<Map<ViewKey, Blob>> {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // Komputer: bayangan sudut & bayangan matahari halus seperti mode Realistis; HP memakai versi ringan.
  const kit = new RealKit(renderer, window.matchMedia('(pointer: coarse)').matches);
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const out = new Map<ViewKey, Blob>();
  try {
    await kit.load();
    const model = buildModel3(site, { struct: true, show: { gantung: true }, plaster: true, tiles: true });
    const scene = new THREE.Scene();
    const bound = new THREE.Box3();
    for (const m of await realMeshes(site, model, kit, mats)) {
      geos.push(m.geometry);
      scene.add(m);
      if (!m.userData.road) bound.expandByObject(m);
    }
    if (bound.isEmpty()) throw new Error('Belum ada ruangan yang bisa digambar.');
    const [fx, fy] = FRONT[site.wp_facade && site.wp_facade !== 'NONE' ? site.wp_facade : 'S'];
    // Pagi / sore menurut arah muka depan: matahari diletakkan serong di depan bangunan.
    const face = Math.atan2(fx, fy);
    const gr = model.ground;
    const gy = !gr || gr.e0 < 0.11 ? Math.min(0, (gr?.e0 ?? 0) - 0.11) : 0;
    const mid = bound.getCenter(new THREE.Vector3());
    kit.attach(scene, model, gy, null, new THREE.Vector3(mid.x, gy, mid.z));
    const dist0 = kit.sun.position.distanceTo(kit.sun.target.position);
    const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 2000);
    const corner = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? bound.max.x : bound.min.x, i & 2 ? bound.max.y : Math.max(gy, bound.min.y), i & 4 ? bound.max.z : bound.min.z));
    for (const [i, v] of views.entries()) {
      onStep?.(i);
      await new Promise((r) => setTimeout(r));
      const { turn, pitch } = VIEW[v];
      const at = face + THREE.MathUtils.degToRad(turn);
      const p = THREE.MathUtils.degToRad(pitch);
      const dir = new THREE.Vector3(Math.sin(at) * Math.cos(p), Math.sin(p), Math.cos(at) * Math.cos(p));
      // Cahaya sedikit di samping kamera supaya kedua muka yang difoto terang.
      const s = at + (turn < 0 ? 0.25 : -0.25);
      kit.sun.position.copy(kit.sun.target.position).add(new THREE.Vector3(Math.sin(s) * 0.75, 0.66, Math.cos(s) * 0.75).setLength(dist0));
      // Mundur secukupnya, lalu geser & rapatkan sampai kotak bangunan pas di tengah bingkai.
      const look = mid.clone();
      let d = bound.getSize(new THREE.Vector3()).length() * 1.6 + 2;
      for (let k = 0; k < 6; k++) {
        camera.position.copy(look).addScaledVector(dir, d);
        camera.lookAt(look);
        camera.updateMatrixWorld();
        const pr = corner.map((c) => c.clone().project(camera));
        const [x0, x1] = [Math.min(...pr.map((c) => c.x)), Math.max(...pr.map((c) => c.x))];
        const [y0, y1] = [Math.min(...pr.map((c) => c.y)), Math.max(...pr.map((c) => c.y))];
        const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d;
        look.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), ((x0 + x1) / 2) * tv * camera.aspect);
        look.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), ((y0 + y1) / 2) * tv);
        d *= Math.max((x1 - x0) / 2 / 0.92, (y1 - y0) / 2 / 0.9);
      }
      camera.position.copy(look).addScaledVector(dir, d);
      camera.position.y = Math.max(camera.position.y, gy + 1.5);
      camera.lookAt(look);
      kit.render(scene, camera);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.88));
      if (blob) out.set(v, blob);
    }
    return out;
  } finally {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    kit.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
