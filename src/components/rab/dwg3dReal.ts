/**
 * Mode 3D Realistis (photorealistic) untuk Editor DWG.
 * Material PBR (MeshStandard/Physical) dengan tekstur foto Poly Haven CC0 (public/rab3d: warna + normal + roughness;
 * tekstur prosedural canvas dipakai sambil menunggu / bila gagal dimuat), langit foto (HDRI tonemapped) sebagai latar &
 * pantulan, matahari + bayangan lembut, ambient occlusion (GTAO), bloom halus, kabut jarak jauh & tanah rumput.
 * Koordinat: denah (x, y, z) = three (x, z, y); satuan meter.
 */
import * as THREE from 'three';
import { pointInPoly } from '@/lib/rab/rabGeom';
import { makeWallTex, type WallFinish, type WallTex } from './dwg3dWall';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SuperFx } from './dwg3dFx';
import { LampShade } from './dwg3dShade';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { POOL_WATER } from '@/lib/rab/rabPool';
import { Daylight } from './dwg3dDay';
import type { Item3, Model3 } from '@/lib/rab/rab3d';
import { tileRough } from '@/lib/rab/rabFloorTile';
import { assetById } from '@/lib/rab/rabAssets';

/**
 * Update 22 Des malam #2: cahaya pantul lampu. three.js hanya menghitung cahaya langsung, jadi bidang yang membelakangi lampu
 * (sisi dalam kusen, tepi lubang plafon) hitam pekat di malam hari. Setiap lampu titik kini memberi sedikit cahaya merata di
 * sekitarnya, seperti pantulan dinding & lantai.
 */
const BOUNCE = 0.16;
{
  const src = THREE.ShaderChunk.lights_fragment_begin;
  const i = src.indexOf('getPointLightInfo');
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const j = i < 0 ? -1 : src.indexOf(call, i);
  if (j >= 0 && !src.includes('PANTUL_LAMPU')) {
    const at = j + call.length;
    THREE.ShaderChunk.lights_fragment_begin = `${src.slice(0, at)}\n\t\t#ifdef STANDARD // PANTUL_LAMPU\n\t\treflectedLight.indirectDiffuse += directLight.color * ${BOUNCE} * BRDF_Lambert( material.diffuseColor );\n\t\t#endif${src.slice(at)}`;
  }
}

/**
 * Pengaman sebelum bloom: satu piksel "bukan angka" atau tak hingga (mis. pantulan matahari yang terlalu terang untuk
 * tekstur setengah presisi) disebar bloom menjadi kotak kosong hampir selayar. Piksel itu diganti rata-rata tetangganya.
 */
const SAFE_COLOR = {
  name: 'SafeColor',
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv;\nvoid main() {\n\tvUv = uv;\n\tgl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );\n}',
  fragmentShader: `uniform sampler2D tDiffuse;
varying vec2 vUv;
// Dibaca dari bit-nya: perbandingan biasa dengan NaN boleh dihapus oleh kompilator shader.
bool broken( vec3 c ) {
	return any( equal( floatBitsToUint( c ) & uvec3( 0x7f800000u ), uvec3( 0x7f800000u ) ) );
}
void main() {
	ivec2 size = textureSize( tDiffuse, 0 );
	ivec2 at = ivec2( vUv * vec2( size ) );
	vec3 c = texelFetch( tDiffuse, at, 0 ).rgb;
	if ( broken( c ) ) {
		vec3 sum = vec3( 0.0 );
		float n = 0.0;
		for ( int y = -2; y <= 2; y ++ ) for ( int x = -2; x <= 2; x ++ ) {
			vec3 q = texelFetch( tDiffuse, clamp( at + ivec2( x, y ), ivec2( 0 ), size - 1 ), 0 ).rgb;
			if ( ! broken( q ) ) { sum += q; n += 1.0; }
		}
		c = n > 0.0 ? sum / n : vec3( 0.0 );
	}
	gl_FragColor = vec4( clamp( c, 0.0, 1000.0 ), 1.0 );
}`,
};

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

export type TexName = 'plaster' | 'tile' | 'concrete' | 'wood' | 'grass' | 'roof' | 'asphalt' | 'stone' | 'pave' | 'brick' | 'leaf' | 'mosaic';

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
  pave: 0.8,
  mosaic: 0.48,
  brick: 0.88,
  leaf: 0.7,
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
  } else if (name === 'pave' || name === 'brick') {
    // Paving 20 × 10 cm / bata 22 × 5,5 cm, selang-seling; 4 kolom per ulangan.
    const rows = name === 'pave' ? 8 : 16;
    const [w, h] = [n / 4, n / rows];
    const r = rng(91);
    g.fillStyle = name === 'pave' ? '#8f8f8f' : '#d8d4cc';
    g.fillRect(0, 0, n, n);
    for (let i = 0; i < rows; i++)
      for (let j = -1; j < 4; j++) {
        // Keping yang terpotong tepi kanvas memakai warna yang sama di kedua ujungnya.
        const v = Math.round(190 + (j < 0 ? 0.5 : r()) * 45);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(j * w + (i % 2 ? w / 2 : 0) + 2, i * h + 2, w - 4, h - 4);
      }
    speckle(g, n, 12, 92);
  } else if (name === 'mosaic') {
    // Mosaik kolam 3 × 3 cm: tiap keping sedikit beda terang.
    const c = n / 16;
    const r = rng(97);
    g.fillStyle = '#e9eeee';
    g.fillRect(0, 0, n, n);
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 16; j++) {
        const v = Math.round(165 + r() * 70);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(i * c + 1.2, j * c + 1.2, c - 2.4, c - 2.4);
      }
  } else if (name === 'leaf') {
    g.fillStyle = '#6f6f6f';
    g.fillRect(0, 0, n, n);
    const r = rng(95);
    for (let i = 0; i < 2600; i++) {
      const v = Math.round(90 + r() * 150);
      g.fillStyle = `rgb(${v},${v},${Math.round(v * 0.9)})`;
      g.beginPath();
      g.ellipse(r() * n, r() * n, 11, 4.5, r() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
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

/** Normal map riak air (gelombang sinus berulang mulus, satu ulangan 1,6 m). */
function makeWaterNormal(): THREE.CanvasTexture {
  const n = 256;
  const [c, g] = canvas(n);
  const img = g.createImageData(n, n);
  const W = [[1, 2, 0.5], [2, -1, 1.7], [3, 2, 2.9], [-2, 4, 0.2], [5, 1, 4.1]];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let [nx, ny] = [0, 0];
      for (const [a, b, p] of W) {
        const s = Math.cos(((a * x + b * y) / n) * 2 * Math.PI + p + 1.2 * Math.sin((y / n) * 2 * Math.PI)) * 0.13;
        nx += s * a;
        ny += s * b;
      }
      const l = Math.hypot(nx, ny, 1.6);
      const i = (y * n + x) * 4;
      img.data[i] = ((nx / l) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / l) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1.6 / l) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 1.6, 1 / 1.6);
  return t;
}

/** Normal map nat keramik (2 × 2 keping per tekstur, sama dengan tekstur 'tile'): nat sedikit cekung. */
function makeTileNormal(): THREE.CanvasTexture {
  const n = 512;
  const s = n / 2;
  const [c, g] = canvas(n);
  const img = g.createImageData(n, n);
  // Tinggi: 1 di keping, turun ke 0 di nat (lebar ±4 px, tepi membulat).
  const h = (x: number, y: number) => {
    const dx = Math.min(x % s, s - (x % s));
    const dy = Math.min(y % s, s - (y % s));
    const d = Math.min(dx, dy);
    return d < 2 ? 0 : d < 6 ? (d - 2) / 4 : 1;
  };
  const k = 1.6;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const nx = (h((x - 1 + n) % n, y) - h((x + 1) % n, y)) * k;
      const ny = (h(x, (y - 1 + n) % n) - h(x, (y + 1) % n)) * k;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * n + x) * 4;
      img.data[i] = ((nx / l) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((-ny / l) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / TEX_M.tile, 1 / TEX_M.tile);
  return t;
}

/** Batch 22: tekstur keramik ruangan = 2 × 2 keping (ukuran, warna & pola sesuai data), satu ulangan UV. Dipakai ulang per tampilan keramik. */
const tileTex = new Map<string, { map: THREE.CanvasTexture; normal: THREE.CanvasTexture }>();
type Tile3 = NonNullable<Item3['tile']>;
const designStamp = (id: string) => `${id}:${assetById(id)?.image?.length ?? 0}`;
const tileKey = (t: Tile3) => `${t.s}|${t.l}|${t.color}|${t.granit}|${t.bond}${t.kind ? `|${t.kind}` : ''}${t.design ? `|${designStamp(t.design)}` : ''}${t.surface ? `|${t.surface}` : ''}`;
/** 29 Des: dipanggil setelah gambar Desain Lantai selesai dimuat, supaya layar 3D digambar ulang. */
export const onTileImage = new Set<() => void>();
const tileImg = new Map<string, Promise<HTMLImageElement | null>>();
function tileImage(id: string): Promise<HTMLImageElement | null> | null {
  const src = assetById(id)?.image;
  if (!src) return null;
  const k = designStamp(id);
  let p = tileImg.get(k);
  if (!p) {
    p = new Promise((res) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = src;
    });
    tileImg.set(k, p);
  }
  return p;
}
/** Gambar desain memenuhi satu keping (dipotong di tengah bila rasionya beda); gambar tegak direbahkan bila kepingnya memanjang. */
function paintDesign(g: CanvasRenderingContext2D, im: HTMLImageElement, x: number, y: number, tw: number, th: number) {
  const turn = tw > th * 1.05 && im.naturalHeight > im.naturalWidth * 1.05;
  const [w, h] = turn ? [th, tw] : [tw, th];
  const k = Math.max(w / im.naturalWidth, h / im.naturalHeight);
  const [sw, sh] = [w / k, h / k];
  g.save();
  g.translate(x + tw / 2, y + th / 2);
  if (turn) g.rotate(Math.PI / 2);
  g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, -w / 2, -h / 2, w, h);
  g.restore();
}
/**
 * 31 Des: permukaan Timbul. Gelap-terang motif dibaca sebagai tinggi (gelap = cekung) lalu diubah menjadi arah pantul cahaya,
 * jadi foto keramik yang diupload ikut punya bayangan halus dari lampu & matahari. Dihitung di ukuran kecil, relief tidak perlu setajam gambarnya.
 */
function relief(src: HTMLCanvasElement, normal: THREE.CanvasTexture) {
  const k = Math.min(1, 512 / Math.max(src.width, src.height));
  const [w, h] = [Math.max(16, Math.round(src.width * k)), Math.max(16, Math.round(src.height * k))];
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h);
  const px = img.data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < lum.length; i++) lum[i] = (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11) / 255;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [l, r, u, d] = [y * w + ((x - 1 + w) % w), y * w + ((x + 1) % w), ((y - 1 + h) % h) * w + x, ((y + 1) % h) * w + x];
      const nx = (lum[l] - lum[r]) * 4;
      const ny = (lum[d] - lum[u]) * 4;
      const n = Math.hypot(nx, ny, 1);
      const i = (y * w + x) * 4;
      px[i] = ((nx / n) * 0.5 + 0.5) * 255;
      px[i + 1] = ((ny / n) * 0.5 + 0.5) * 255;
      px[i + 2] = ((1 / n) * 0.5 + 0.5) * 255;
      px[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  // Ukuran kanvas normal yang sudah terkirim ke kartu grafis dipertahankan.
  const to = normal.image as HTMLCanvasElement;
  to.getContext('2d')!.drawImage(c, 0, 0, to.width, to.height);
  normal.needsUpdate = true;
}
export function floorTileTexture(t: Tile3) {
  const key = tileKey(t);
  const hit = tileTex.get(key);
  if (hit) return hit;
  // Skala sama di kedua arah supaya nat lebar & tinggi setebal di dunia (± 5 mm, supaya tetap terbaca dari jauh).
  const px = Math.min(1024 / (2 * t.l), 1400);
  const [w, h] = [Math.max(32, Math.round(2 * t.l * px)), Math.max(16, Math.round(2 * t.s * px))];
  const nat = Math.max(2, Math.round(0.005 * px));
  type Paint = (g: CanvasRenderingContext2D, x: number, y: number, tw: number, th: number, k: number) => void;
  const cells = (g: CanvasRenderingContext2D, paint: Paint) => {
    let k = 0;
    for (let j = 0; j < 2; j++) {
      const off = t.bond && j === 1 ? w / 4 : 0;
      // Keping yang melewati tepi digambar juga di sisi seberang (tekstur bersambung).
      for (let i = 0; i < 2; i++, k++) for (const wrap of [0, -w]) if (!wrap || off) paint(g, (i * w) / 2 + off + wrap + nat / 2, (j * h) / 2 + nat / 2, w / 2 - nat, h / 2 - nat, k);
    }
  };
  const make = (paint: Paint, bg: string) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    cells(g, paint);
    const x = new THREE.CanvasTexture(c);
    x.wrapS = x.wrapT = THREE.RepeatWrapping;
    x.anisotropy = 8;
    return x;
  };
  const base = new THREE.Color(t.color);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl, THREE.SRGBColorSpace);
  const shade = (d: number) => `#${new THREE.Color().setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + d)), THREE.SRGBColorSpace).getHexString()}`;
  // Nat sedikit lebih gelap; di keramik gelap lebih terang supaya tetap terbaca.
  const grout = shade(hsl.l > 0.35 ? -0.34 : 0.26);
  const map = make((g, x, y, tw, th, k) => {
    g.save();
    g.beginPath();
    g.rect(x, y, tw, th);
    g.clip();
    g.fillStyle = shade([0, -0.012, 0.012, -0.006][k]);
    g.fillRect(x, y, tw, th);
    const r = rng(101 + k * 7);
    // 29 Des: bahan lain. Teraso = butiran batu, vinyl & parket = serat kayu searah sisi panjang, batu alam = bercak kasar.
    if (t.kind && t.kind !== 'MARMER' && t.kind !== 'TEGEL') {
      const wood = t.kind === 'VINYL' || t.kind === 'PARKET';
      const chip = t.kind === 'TERASO';
      const n = wood ? 60 : chip ? 420 : 160;
      for (let q = 0; q < n; q++) {
        g.globalAlpha = wood ? 0.1 + r() * 0.14 : chip ? 0.55 : 0.18;
        g.fillStyle = shade((r() - 0.55) * (wood ? 0.24 : chip ? 0.5 : 0.36));
        const [cx, cy] = [x + r() * tw, y + r() * th];
        if (wood) g.fillRect(cx - tw * 0.3, cy, tw * (0.15 + r() * 0.7), Math.max(1, th * 0.012 * (0.5 + r())));
        else {
          const s = (chip ? 0.004 + r() * 0.009 : 0.02 + r() * 0.05) * px;
          g.beginPath();
          g.ellipse(cx, cy, s, s * (0.5 + r() * 0.5), r() * 3, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.restore();
      return;
    }
    // Granit: urat halus; keramik: bercak samar.
    for (let q = 0; q < (t.granit ? 5 : 10); q++) {
      g.globalAlpha = t.granit ? 0.16 : 0.05;
      if (t.granit) {
        g.strokeStyle = shade(q % 2 ? -0.12 : 0.08);
        g.lineWidth = 1 + r() * 2;
        g.beginPath();
        const y0 = y + r() * th;
        g.moveTo(x, y0);
        g.bezierCurveTo(x + tw * 0.3, y0 + (r() - 0.5) * th * 0.7, x + tw * 0.6, y0 + (r() - 0.5) * th * 0.7, x + tw, y + r() * th);
        g.stroke();
      } else {
        g.fillStyle = shade(q % 2 ? -0.1 : 0.08);
        g.beginPath();
        g.ellipse(x + r() * tw, y + r() * th, tw * (0.1 + r() * 0.25), th * (0.1 + r() * 0.25), r() * 3, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
  }, grout);
  map.colorSpace = THREE.SRGBColorSpace;
  // Nat cekung: tepi keping miring ke arah nat.
  const normal = make((g, x, y, tw, th) => {
    const e = Math.max(1, nat / 2);
    g.fillStyle = 'rgb(128,128,255)';
    g.fillRect(x, y, tw, th);
    for (const [col, a, b, c, d] of [['rgb(84,128,238)', x, y, e, th], ['rgb(172,128,238)', x + tw - e, y, e, th], ['rgb(128,172,238)', x, y, tw, e], ['rgb(128,84,238)', x, y + th - e, tw, e]] as const) {
      g.fillStyle = col;
      g.fillRect(a, b, c, d);
    }
  }, 'rgb(128,128,255)');
  const out = { map, normal };
  if (t.surface === 'TIMBUL') relief(map.image as HTMLCanvasElement, normal);
  const pic = t.design ? tileImage(t.design) : null;
  if (pic)
    map.userData.ready = pic.then((im) => {
      if (!im) return;
      const g = (map.image as HTMLCanvasElement).getContext('2d')!;
      cells(g, (gg, x, y, tw, th) => {
        gg.save();
        gg.beginPath();
        gg.rect(x, y, tw, th);
        gg.clip();
        paintDesign(gg, im, x, y, tw, th);
        gg.restore();
      });
      map.needsUpdate = true;
      if (t.surface === 'TIMBUL') relief(map.image as HTMLCanvasElement, normal);
      onTileImage.forEach((f) => f());
    });
  tileTex.set(key, out);
  return out;
}

/** UV keramik ruangan: kisi dari pojok dalam ruangan, sesuai arah pasangnya. Sisi & bawah pelat berwarna polos. */
export function tileUV(g: THREE.BufferGeometry, t: Tile3) {
  const pa = g.getAttribute('position');
  if (!pa) return;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const na = g.getAttribute('normal');
  const [c, s] = [Math.cos(t.ang), Math.sin(t.ang)];
  const uv = new Float32Array(pa.count * 2);
  if (t.wall) {
    // Dinding: a = mendatar ke kanan, b = naik dari lantai. Keping tegak memutar gambarnya seperempat putaran.
    const { e, z, turn } = t.wall;
    for (let i = 0; i < pa.count; i++) {
      const a0 = (pa.getX(i) - t.ox) * e[0] + (pa.getZ(i) - t.oy) * e[1];
      const b0 = pa.getY(i) - z;
      const [a, b] = [a0 * c + b0 * s, -a0 * s + b0 * c];
      uv[i * 2] = (turn ? b : a) / (2 * t.l);
      uv[i * 2 + 1] = turn ? 1 - a / (2 * t.s) : b / (2 * t.s);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return;
  }
  for (let i = 0; i < pa.count; i++) {
    const [dx, dy] = [pa.getX(i) - t.ox, pa.getZ(i) - t.oy];
    const top = na.getY(i) > 0.5;
    uv[i * 2] = top ? (dx * c + dy * s) / (2 * t.l) : 0.25;
    // Kanvas digambar dari atas (flipY), jadi baris pertama ada di v = 1.
    uv[i * 2 + 1] = top ? 1 - (-dx * s + dy * c) / (2 * t.s) : 0.75;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Set tekstur foto (public/rab3d/<nama>_diff|nor|rough.jpg) & ukuran satu ulangan di dunia (m). */
export type PhotoName = 'roof' | 'grass' | 'asphalt' | 'stone' | 'concrete' | 'laminate' | 'stonetile' | 'fabric';
const PHOTO_M: Record<PhotoName, number> = { roof: 2.2, grass: 3.5, asphalt: 4, stone: 1.6, concrete: 2.5, laminate: 2, stonetile: 1.6, fabric: 0.6 };
const ASSET = '/rab3d';
interface PhotoSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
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
    // Geometri tanpa indeks: arah proyeksi per segitiga (sudut membulat tidak tertarik).
    const t0 = g.index ? i : i - (i % 3);
    const av = (f: 'getX' | 'getY' | 'getZ') => (g.index ? na[f](i) : na[f](t0) + na[f](t0 + 1) + na[f](t0 + 2));
    const ax = Math.abs(av('getX'));
    const ay = Math.abs(av('getY'));
    const az = Math.abs(av('getZ'));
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

/** Posisi matahari: jam lokal (0–24, waktu matahari), hari ke-n dalam tahun (1–365), lintang (°, selatan negatif) & arah utara denah (° searah jarum jam dari atas denah). */
export interface SunOpts {
  hour: number;
  day: number;
  lat: number;
  north: number;
}

/** Arah ke matahari di koordinat three (x = denah x, z = denah y, y = atas) & elevasinya (°). Rumus deklinasi + sudut jam sederhana. */
export function sunDirection(o: SunOpts): { dir: THREE.Vector3; elev: number; az: number } {
  const rad = Math.PI / 180;
  const dec = 23.44 * Math.sin(((2 * Math.PI) / 365) * (284 + o.day)) * rad;
  const H = (o.hour - 12) * 15 * rad;
  const lat = o.lat * rad;
  const sinA = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H);
  const elev = Math.asin(Math.max(-1, Math.min(1, sinA)));
  // Azimut dari utara searah jarum jam.
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;
  const E = Math.cos(elev) * Math.sin(az);
  const N = Math.cos(elev) * Math.cos(az);
  // Denah: atas = −y. Utara diputar o.north° searah jarum jam dari atas denah.
  const th = o.north * rad;
  const nx = Math.sin(th);
  const ny = -Math.cos(th);
  const ex = Math.cos(th);
  const ey = Math.sin(th);
  const dir = new THREE.Vector3(E * ex + N * nx, Math.sin(elev), E * ey + N * ny).normalize();
  return { dir, elev: elev / rad, az: az / rad };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Langit malam (equirect): gradien biru gelap + bintang. */
function makeNightSky(): THREE.CanvasTexture {
  const w = 2048;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#02040c');
  gr.addColorStop(0.42, '#0a1230');
  gr.addColorStop(0.5, '#1c2648');
  gr.addColorStop(0.52, '#0c1022');
  gr.addColorStop(1, '#05070d');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  const r = rng(91);
  for (let i = 0; i < 2600; i++) {
    const x = r() * w;
    const y = r() * h * 0.48;
    const b = r();
    g.fillStyle = `rgba(255,255,255,${0.25 + b * 0.75})`;
    const s = b > 0.97 ? 2 : 1;
    g.fillRect(x, y, s, s);
  }
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Jenis lantai Super Realistis: keramik 60 × 60, keramik kamar mandi 30 × 30, batu alam (teras/garasi), parket kayu, beton. */
export type FloorStyle = 'tile' | 'bath' | 'stone' | 'wood' | 'concrete';

/** Tebak jenis lantai dari nama ruangan (data finishing belum menyimpan warna/jenis permukaan). */
export function floorStyleOf(name: string): FloorStyle {
  const n = name.toLowerCase();
  if (/rooftop|dak|atap|jemur/.test(n)) return 'concrete';
  if (/kamar mandi|\bkm\b|wc|toilet|bilas|shower/.test(n)) return 'bath';
  if (/teras|garasi|carport|parkir|balkon|halaman|taman|selasar/.test(n)) return 'stone';
  if (/kamar|tidur|bedroom/.test(n)) return 'wood';
  return 'tile';
}

/** Update 22 Des: warna input → albedo cat (×0,8 linear) supaya putih murni tetap putih, tidak silau. */
/** Pemipaan: kilap bahan alat sanitasi (keramik, logam, plastik/beton). */
const FIXTURE_LOOK: Record<string, { roughness: number; metalness: number }> = {
  KERAMIK: { roughness: 0.12, metalness: 0 },
  LOGAM: { roughness: 0.28, metalness: 0.45 },
  '': { roughness: 0.55, metalness: 0 },
};
/** Warna dibagi warna rata-rata foto laminate, supaya hasil akhirnya sama dengan warna kayu yang dipilih. */
const woodTint = (hex: string) => {
  const c = new THREE.Color(hex);
  return c.setRGB(c.r / 0.332, c.g / 0.216, c.b / 0.127, THREE.LinearSRGBColorSpace);
};
const paintColor = (hex: string) => new THREE.Color(hex).multiplyScalar(0.8);

/** Kumpulan sumber daya mode Realistis (tekstur, material, cahaya, langit, tanah, efek). Dibuat sekali, dibuang saat komponen lepas. */
/** Titik cahaya satu lampu (three: x, y = tinggi, z). */
export interface LampPt {
  key: string;
  at: THREE.Vector3;
  /** Update 22 Des malam: warna cahaya (dari Kelvin) & daya (watt). */
  color: string;
  watt: number;
  /** LED strip: tanpa pendar bundar (cahayanya digambar `setWashes`). */
  strip?: boolean;
}

/** Satu sumber cahaya: satu lampu, atau gabungan lampu yang berdekatan. */
interface LampSrc {
  at: THREE.Vector3;
  color: THREE.Color;
  reach: number;
  k: number;
  keys: string[];
  /** Sejauh apa sumbernya diturunkan saat pendarnya kecil (m). */
  sink: number;
  /** Gabungan beberapa ruangan: tidak bisa diberi penghalang dinding. */
  mixed: boolean;
}

/** Terang relatif terhadap lampu 12 W; akar ringan supaya 5 W dan 100 W sama-sama enak dilihat. */
const wattK = (w: number) => Math.max(0.12, Math.min(8, (w / 12) ** 0.85));

/** Pendar bundar lembut di sekitar lampu. */
function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,0.9)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.35)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** LED strip = cahaya tidak langsung: titik cahayanya redup, terangnya datang dari sapuan di permukaan. */
const STRIP_LIGHT = 0.22;
const WASH_LIGHT = 0.42;

/** Gradasi sapuan LED: terang di strip (v = 1), habis di tepi (v = 0). */
function washTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 128; y++) {
    const v = 1 - y / 127;
    g.fillStyle = `rgba(255,255,255,${(0.75 * v ** 2.6 + 0.25 * v ** 9).toFixed(4)})`;
    g.fillRect(0, y, 4, 1);
  }
  return new THREE.CanvasTexture(c);
}

/** Cahaya pantul di dalam ruangan: dari atas & dari lantai. */
const INDOOR_SKY = new THREE.Color(0xfffaf2);
const INDOOR_SOIL = new THREE.Color(0xe6dccd);

/** Pendar lampu bawaan. 1 = kekuatan sebelum 1 Jan, yang terlalu menyilaukan. */
export const LAMP_GLOW = 0.4;

export class RealKit {
  /** 29 Des: efek mode Super Realistis; null di mode Realistis. */
  fx: SuperFx | null = null;
  /** 30 Des: cahaya langit di dalam rumah, makin jauh dari jendela makin gelap. */
  readonly day: Daylight;
  private bloom: UnrealBloomPass | null = null;
  private bloomK = 0.12;
  /** Pendar lampu (0 = tanpa pendar). Hanya silaunya; terang ruangan tidak berubah. */
  private lampGlow = LAMP_GLOW;
  /** 0 malam … 1 siang, dari `applySun`. */
  private dayK = 1;
  private tex = new Map<TexName, THREE.CanvasTexture>();
  private tileNormal: THREE.CanvasTexture | null = null;
  private photos = new Map<PhotoName, PhotoSet>();
  private mats = new Map<string, THREE.Material>();
  private envRT: THREE.WebGLRenderTarget | null = null;
  private skyEnvRT: THREE.WebGLRenderTarget | null = null;
  private gradSky: THREE.CanvasTexture | null = null;
  private skyTex: THREE.Texture | null = null;
  private composer: EffectComposer | null = null;
  private gtao: GTAOPass | null = null;
  private loading: Promise<void> | null = null;
  readonly lights = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private nightTex: THREE.CanvasTexture | null = null;
  private nightEnvRT: THREE.WebGLRenderTarget | null = null;
  /** Sumber cahaya & pendar lampu tab Kelistrikan (mode malam). */
  private lamps = new THREE.Group();
  private washes = new THREE.Group();
  private washTex: THREE.CanvasTexture | null = null;
  private haloTex: THREE.CanvasTexture | null = null;
  /** 0 siang … 1 malam; nyala tiap lampu yang pernah disaklar (0 mati … 1 nyala). */
  private lampK = 0;
  private lampLv = new Map<string, number>();
  private lampKnown = new Set<string>();
  private lampKeys: string[] = [];
  /** 1 Jan: penghalang cahaya lampu (dinding, pelat, daun pintu). */
  readonly shade: LampShade;
  private lampMax: number;
  /** Sumber cahaya seluruh rumah (`far`, digabung antar ruangan bila terlalu banyak) & per ruangan (`near`). */
  private lampFar: LampSrc[] = [];
  private lampNear: LampSrc[] = [];
  private lampSet: LampSrc[] = [];
  private lampOff: ReadonlySet<string> = new Set();
  private glowOwn = new Map<string, THREE.MeshStandardMaterial>();
  private frame = { cx: 0, cy: 0, half: 10, z1: 3 };
  sunOpts: SunOpts = { hour: 10, day: 172, lat: -5.1, north: 0 };
  /** Paparan (exposure) tone mapping — naik di malam hari. */
  exposure = 0.95;
  /** Cahaya pantul lembut di plafon (0 = malam). */
  private ceilGlow = 0.3;
  /** Elevasi matahari terakhir (°): < 0 = malam. */
  elev = 45;
  ground: THREE.Mesh | null = null;
  /** Mode Super Realistis: jenis lantai per ruangan (dari nama ruangan). Kosong = keramik 60 × 60. */
  floorStyle = new Map<string, FloorStyle>();
  private bathTex: THREE.Texture | null = null;
  private waterNormal: THREE.Texture | null = null;
  private pitKey = '';
  /** true setelah tekstur foto & langit selesai dimuat (material dibuat ulang dengan foto). */
  photoReady = false;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private mobile: boolean,
    redraw: () => void = () => {},
  ) {
    this.day = new Daylight(mobile, redraw);
    this.lampMax = mobile ? 8 : 24;
    this.shade = new LampShade(mobile, this.lampMax, redraw);
    const hemi = new THREE.HemisphereLight(0xcfe0f5, 0x6b5d4a, 0.45);
    this.hemi = hemi;
    this.sun = new THREE.DirectionalLight(0xfff0dc, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(mobile ? 1024 : 4096, mobile ? 1024 : 4096);
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.radius = 3;
    // Peta bayangan hanya digambar ulang bila ada yang berubah (lihat `shadowMark`), bukan setiap kamera bergerak.
    this.sun.shadow.autoUpdate = false;
    this.lights.add(hemi, this.sun, this.sun.target, this.lamps, this.washes);
  }

  /** Muat tekstur foto & langit (sekali). Selesai → material lama dibuang supaya dibuat ulang dengan foto. */
  load(): Promise<void> {
    if (this.loading) return this.loading;
    const ld = new THREE.TextureLoader();
    const one = (url: string, srgb: boolean, rep: number) =>
      ld.loadAsync(url).then((t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        t.repeat.set(1 / rep, 1 / rep);
        return t;
      });
    const names = Object.keys(PHOTO_M) as PhotoName[];
    const sets = names.map((n) =>
      Promise.all([one(`${ASSET}/${n}_diff.jpg`, true, PHOTO_M[n]), one(`${ASSET}/${n}_nor.jpg`, false, PHOTO_M[n]), one(`${ASSET}/${n}_rough.jpg`, false, PHOTO_M[n])]).then(
        ([map, normalMap, roughnessMap]) => this.photos.set(n, { map, normalMap, roughnessMap }),
      ),
    );
    const sky = ld.loadAsync(`${ASSET}/sky.jpg`).then((t) => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      t.colorSpace = THREE.SRGBColorSpace;
      this.skyTex = t;
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.skyEnvRT = pm.fromEquirectangular(t);
      pm.dispose();
    });
    this.loading = Promise.all([...sets, sky]).then(
      () => {
        for (const m of this.mats.values()) m.dispose();
        this.mats.clear();
        this.photoReady = true;
      },
      (e) => {
        // Gagal (mis. offline tanpa cache): tetap pakai tekstur prosedural.
        console.warn('[Dwg3D] tekstur foto gagal dimuat, memakai tekstur sederhana', e);
      },
    );
    return this.loading;
  }

  texOf(n: TexName) {
    let t = this.tex.get(n);
    if (!t) {
      t = makeTex(n);
      this.tex.set(n, t);
    }
    return t;
  }

  /** Peta warna/normal/roughness foto bila sudah dimuat; selain itu tekstur prosedural sebagai pengganti. */
  private pbr(n: PhotoName, fb: TexName, normalScale = 1): THREE.MeshStandardMaterialParameters {
    const p = this.photos.get(n);
    if (!p) return { map: this.texOf(fb) };
    return { map: p.map, normalMap: p.normalMap, roughnessMap: p.roughnessMap, normalScale: new THREE.Vector2(normalScale, normalScale) };
  }

  /** Tekstur dinding pilihan pengguna (cat halus, roll, kamprot, semen). */
  private finish: WallFinish = 'HALUS';
  private walls = new Map<WallFinish, WallTex>();

  /** Penghalang cahaya lampu & ruangan hampir gelap (PR 315) hanya di Super Realistis; Realistis tetap ringan. */
  get full() {
    return !!this.fx;
  }

  /** Nyalakan/matikan efek Super Realistis; material dibuat ulang karena shadernya berbeda. */
  setFx(on: boolean) {
    if (on === !!this.fx) return;
    if (this.fx) {
      this.lights.remove(this.fx.dome);
      this.fx.dispose();
    }
    this.fx = on ? new SuperFx(this.mobile) : null;
    if (this.fx) this.lights.add(this.fx.dome);
    for (const m of this.mats.values()) m.dispose();
    this.mats.clear();
    if (this.ground) {
      (this.ground.material as THREE.Material).dispose();
      this.ground.material = new THREE.MeshStandardMaterial({ roughness: 1 });
    }
  }

  /** Ganti tekstur dinding; material lama dibuang supaya dibuat ulang. */
  setFinish(f: WallFinish) {
    if (f === this.finish) return;
    this.finish = f;
    for (const m of this.mats.values()) m.dispose();
    this.mats.clear();
  }

  private wallTex(): THREE.MeshStandardMaterialParameters {
    let t = this.walls.get(this.finish);
    if (!t) {
      t = makeWallTex(this.finish, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
      this.walls.set(this.finish, t);
    }
    return { ...t, normalScale: t.normalScale.clone() };
  }

  /** Material PBR untuk satu item model. */
  matOf(it: Item3, sel: boolean): THREE.Material {
    if (it.glow && !sel) return this.glowOf(it);
    const spec = this.specOf(it);
    const key = sel ? `sel|${spec.key}` : spec.key;
    let m = this.mats.get(key);
    if (!m) {
      m = spec.make();
      m.userData.kit = true;
      this.fx?.patch(m, this.fx.kindOf(it, m));
      // Pendar plafon meniru pantulan langit, jadi ikut meredup di ruangan yang tidak kena langit.
      if (it.kind === 'CEIL') m.userData.skyGlow = true;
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
    if (m.userData.ownUV) return false;
    return !!(m.map || m.normalMap);
  }

  private std(key: string, p: THREE.MeshStandardMaterialParameters) {
    return { key, make: () => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...p }) };
  }

  private tileMat(key: string, roughness: number) {
    if (!this.tileNormal) this.tileNormal = makeTileNormal();
    return this.std(key, { map: this.texOf('tile'), normalMap: this.tileNormal, normalScale: new THREE.Vector2(0.8, 0.8), roughness, metalness: 0 });
  }

  private panelSpec(mat: Item3['mat'], color: string) {
    // Kayu bercat (putih, hitam, abu-abu): polos tanpa serat.
    const hsl = { h: 0, s: 0, l: 0 };
    new THREE.Color(color).getHSL(hsl, THREE.SRGBColorSpace);
    if (mat === 'KAYU' && hsl.s < 0.15) return this.std(`panel-paint${color}`, { color: paintColor(color), roughness: 0.7, metalness: 0, envMapIntensity: 0.6 });
    if (mat === 'KAYU') return this.std(`panel-wood${color}`, { ...this.pbr('laminate', 'wood'), color: woodTint(color), roughness: 0.9 });
    return this.std(`panel-${mat}${color}`, { color: new THREE.Color(color), roughness: 0.5, metalness: mat === 'ALUMINIUM' ? 0.5 : 0.25 });
  }

  private specOf(it: Item3): { key: string; make: () => THREE.Material } {
    const col = (d: number) => (it.color ? new THREE.Color(it.color) : new THREE.Color(d));
    // Batch 22: keramik yang diatur mengalahkan tebakan dari nama ruangan (31 Des: juga keramik dinding).
    if (it.tile && !it.tx) {
      const t = it.tile;
      const tx = floorTileTexture(t);
      const bump = t.surface === 'TIMBUL' ? 1.1 : 0.6;
      return this.std(`floor-own${tileKey(t)}`, { map: tx.map, normalMap: tx.normal, normalScale: new THREE.Vector2(bump, bump), color: new THREE.Color(0.86, 0.86, 0.86), roughness: tileRough({ kind: t.kind ?? (t.granit ? 'GRANIT' : 'KERAMIK'), surface: t.surface }), metalness: 0, userData: { ownUV: true } });
    }
    switch (it.kind) {
      case 'WALL':
      case 'KUDA':
        // Dinding dicat: warna cat + tekstur plester halus (foto) + normal map plester.
        return it.color
          ? this.std('wall-stone', { ...this.pbr('stone', 'stone', 1.2), roughness: 1 })
          : this.std('wall', { ...this.wallTex(), color: 0xfff6ea });
      case 'TOPIAN':
      case 'LISP':
        return this.std('topian', { ...this.wallTex(), color: 0xf2ece2 });
      case 'FLOOR': {
        if (it.tx) return this.landMat(it);
        const st = it.roomId ? this.floorStyle.get(it.roomId) : undefined;
        if (st === 'stone') return this.std('floor-stone', { ...this.pbr('stonetile', 'concrete'), roughness: 1 });
        if (st === 'wood') return this.std('floor-wood', { ...this.pbr('laminate', 'wood', 0.6), color: 0xe8d2b6, roughness: 0.75 });
        if (st === 'concrete') return this.std('floor-conc', { ...this.pbr('concrete', 'concrete'), color: 0xd4d4d4, roughness: 1 });
        if (st === 'bath') {
          if (!this.bathTex) {
            this.bathTex = this.texOf('tile').clone();
            this.bathTex.repeat.set(1 / 0.6, 1 / 0.6);
            this.bathTex.needsUpdate = true;
          }
          if (!this.tileNormal) this.tileNormal = makeTileNormal();
          const nm = this.tileNormal.clone();
          nm.repeat.set(1 / 0.6, 1 / 0.6);
          nm.needsUpdate = true;
          return this.std('floor-bath', { map: this.bathTex, normalMap: nm, color: 0xc9d3da, roughness: 0.35 });
        }
        // Keramik mengilap 60 × 60: pantulan langit/ruang dari environment map.
        return this.tileMat('floor', 0.16);
      }
      case 'STAIR':
        if (it.mezz && it.color) return this.std(`mezz${it.color}`, { color: col(0xffffff), roughness: 0.95 });
        return this.tileMat('stair', 0.22);
      case 'COLUMN':
      case 'BEAM':
      case 'SLOOF':
        return this.std('concrete', { ...this.pbr('concrete', 'concrete'), roughness: 1 });
      case 'FOOT':
        return it.color ? this.std('stone', { ...this.pbr('stone', 'stone', 1.2), roughness: 1 }) : this.std('concrete', { ...this.pbr('concrete', 'concrete'), roughness: 1 });
      case 'ROOF':
        // Genteng berbentuk (keramik/premium): tiap keping timbul, berglasir mengilap atau doff. Nok (p = 0) tanpa warna per keping.
        if (it.rt) return this.std(`tile${it.color}${it.rt.matt ? 'd' : 'g'}${it.rt.p > 0 ? '' : 'n'}`, { color: paintColor(it.color ?? '#b4532f'), roughness: it.rt.matt ? 0.85 : 0.3, metalness: 0, envMapIntensity: it.rt.matt ? 0.5 : 0.8, vertexColors: it.rt.p > 0 });
        // Genteng: foto abu-abu diwarnai warna material atap.
        if (it.solid.type === 'face') return this.std(`roof${it.color}`, { ...this.pbr('roof', 'roof', 1.4), color: col(0xb45309), roughness: 1, metalness: 0 });
        if (it.solid.type === 'tube') return this.std(`ridge${it.color}`, { color: col(0x7c2d12), roughness: 0.6 });
        return this.std(`roofx${it.color}`, { ...this.wallTex(), color: col(0xf8fafc) });
      case 'TRUSS':
        return this.std(`truss${it.color ?? ''}`, { color: 0xb8c0c8, roughness: 0.45, metalness: 0.6 });
      case 'RAIL':
        // Revisi 20 Des: parapet = dinding bata berplester (sebelumnya ikut logam railing → tampak hitam).
        if (it.sub === 'PARAPET') return this.std('wall', { ...this.wallTex(), color: 0xfff6ea });
        return this.std('metal', { color: 0x2f2f33, roughness: 0.32, metalness: 0.9 });
      case 'ROSTER':
        return this.std(`roster${it.color ?? ''}`, { ...this.wallTex(), color: col(0xf1f0ec) });
      case 'ARCH':
        if (it.mat === 'KERAMIK') return this.std(`niche${it.color ?? ''}`, { color: col(0xe7e5e4), roughness: 0.35, metalness: 0 });
        return this.std(`arch${it.color ?? ''}`, { ...this.wallTex(), color: col(0xfafaf7) });
      case 'FENCE':
        // Desainer Panel: warna di 3D harus terbaca sama dengan warna yang dipilih (kayu disetel terhadap teksturnya, besi dicat, bukan logam polos).
        if (it.sub === 'PANEL' && it.color) return this.panelSpec(it.mat, it.color);
        // Revisi 20 Des: pagar bukaan — kayu (tekstur kayu diwarnai), aluminium, atau besi (warna sendiri).
        if (it.mat === 'KAYU') return this.std(`fence-wood${it.color}`, { ...this.pbr('laminate', 'wood'), color: col(0x8a6446), roughness: 1 });
        if (it.mat === 'ALUMINIUM') return this.std(`alu${it.color}`, { color: col(0x1f2937), roughness: 0.3, metalness: 0.7 });
        return this.std(`metal${it.color ?? ''}`, { color: col(0x2f2f33), roughness: 0.32, metalness: 0.9 });
      case 'GLASS':
        // Kaca buram shower screen: menyaring pandangan, tidak memantul.
        if (it.color) return { key: `glass${it.color}`, make: () => new THREE.MeshPhysicalMaterial({ color: col(0xeef4f6), roughness: 0.75, metalness: 0, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0.5 }) };
        return {
          key: 'glass',
          make: () =>
            new THREE.MeshPhysicalMaterial({
              color: 0xd6ecf5,
              roughness: 0.03,
              metalness: 0,
              transparent: true,
              opacity: 0.25,
              depthWrite: false,
              side: THREE.DoubleSide,
              envMapIntensity: 1.6,
              specularIntensity: 1,
            }),
        };
      case 'FRAME':
      case 'LEAF': {
        // Gagang pintu: logam bercat / berlapis.
        if (it.mat === 'LOGAM') return this.std(`fxLOGAM${it.color}`, { color: col(0x1f2328), ...FIXTURE_LOOK.LOGAM });
        if (it.kind === 'LEAF' && it.sub === 'PANEL' && it.color) return this.panelSpec(it.mat, it.color);
        // Revisi 20 Des: aluminium (hitam/putih, sedikit mengilap); kayu diwarnai warna pilihan; desain pintu = foto.
        // Update 22 Des: warna yang diinputkan tampil apa adanya (FFFFFF = putih, bukan silau): tanpa tekstur kayu berwarna,
        // tidak memantulkan langit seperti logam, dan sedikit diredupkan supaya tidak melewati batas terang (bloom).
        if (it.mat === 'ALUMINIUM' && !(it.kind === 'LEAF' && it.design)) return this.std(`alu${it.color}`, { color: paintColor(it.color ?? '#1f2937'), roughness: 0.45, metalness: 0, envMapIntensity: 0.6 });
        if (it.kind === 'LEAF' && it.design) {
          const d = it.design;
          return {
            key: `design-${d}-${assetById(d)?.image ? 1 : 0}`,
            make: () => {
              const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: 0xffffff, roughness: 0.85, map: designTexture(d) ?? undefined });
              m.userData.ownUV = true;
              return m;
            },
          };
        }
        if (it.color) {
          const { map: _map, ...grain } = this.pbr('laminate', 'wood', 0.35);
          return this.std(`door${it.color}`, { ...grain, color: paintColor(it.color), roughness: 0.8, metalness: 0, envMapIntensity: 0.5 });
        }
        if (it.kind === 'FRAME') return this.std(`frame${it.color ?? ''}`, { ...this.pbr('laminate', 'wood'), color: col(0x8a6446), roughness: 1 });
        return this.std(`leaf${it.color ?? ''}`, { ...this.pbr('laminate', 'wood', 0.6), color: col(0xd9b896), roughness: 1 });
      }
      case 'CEIL':
        // Update 22 Des: plafon gypsum putih, hanya terlihat dari bawah.
        return this.std(`${it.solid.type === 'tris' ? 'ceil' : 'ceil2'}${it.color ?? ''}`, { color: it.color ? paintColor(it.color) : 0xf4f3ef, roughness: 0.95, emissive: it.color ? paintColor(it.color) : 0xf4f3ef, emissiveIntensity: this.ceilGlow, side: it.solid.type === 'tris' ? THREE.FrontSide : THREE.DoubleSide });
      case 'FURN':
        if (it.mat === 'KAIN')
          return {
            key: `kain${it.color}`,
            make: () => new THREE.MeshPhysicalMaterial({ ...this.pbr('fabric', 'plaster', 2.2), side: THREE.DoubleSide, color: col(0xd6d3d1), roughness: 1, metalness: 0, sheen: 0.6, sheenRoughness: 0.7, sheenColor: col(0xd6d3d1) }),
          };
        // Batch 21: panel kisi & rak — serat kayu diwarnai warna pilihannya.
        if (it.mat === 'KAYU') return this.std(`wood${it.color}`, { ...this.pbr('laminate', 'wood', 0.6), roughnessMap: null, color: woodTint(it.color ?? '#a9713f'), roughness: 0.85 });
        if (it.color) return this.std(`fx${it.mat ?? ''}${it.color}`, { color: col(0xffffff), ...FIXTURE_LOOK[it.mat ?? ''] });
        return this.std('furn', { ...this.pbr('laminate', 'wood'), color: 0xf3e8da, roughness: 1 });
      case 'SAN':
        if (it.color) return this.std(`fx${it.mat ?? ''}${it.color}`, { color: col(0xffffff), ...FIXTURE_LOOK[it.mat ?? ''] });
        return this.std('san', { color: 0xf8fafc, roughness: 0.08, metalness: 0 });
      case 'LAMP':
        return this.std(`lamp${it.color}`, { color: col(0xf4f4f2), roughness: 0.35, metalness: it.color === '#b08d45' ? 0.8 : 0.1 });
      case 'ELEC':
        return this.std(`elec${it.color}`, { color: col(0xf7f7f5), roughness: 0.4 });
      case 'CABLE':
        // Sedikit menyala supaya warna kuningnya tetap terbaca di tempat teduh & malam hari.
        return this.std(`cable${it.color}`, { color: col(0xe6b000), emissive: col(0xe6b000), emissiveIntensity: 0.6, roughness: 0.5 });
      case 'PIPE':
        return this.std(`pipe${it.color}`, { color: col(0x0284c7), roughness: 0.4 });
      case 'LAND':
        return this.landMat(it);
      case 'ROAD':
        return this.std('road', { ...this.pbr('asphalt', 'asphalt'), roughness: 1 });
      default:
        return this.std('def', { color: 0xe5e7eb, roughness: 0.8 });
    }
  }

  /** Taman & kolam: rumput, paving, batu, air, daun. */
  private landMat(it: Item3): { key: string; make: () => THREE.Material } {
    const c = it.color ?? '#9ca3af';
    /** Warna dibagi terang rata-rata foto supaya hasilnya mendekati warna pilihan. */
    const tint = (lum: number) => new THREE.Color(c).multiplyScalar(1 / lum);
    const k = `land${it.tx}${c}`;
    switch (it.tx) {
      case 'GRASS':
        return this.std(k, { ...this.pbr('grass', 'grass', 1), color: new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.35).multiplyScalar(1.5), roughness: 1 });
      case 'TURF':
        return this.std(k, { map: this.texOf('grass'), color: tint(0.42), roughness: 0.95 });
      case 'LEAF':
        return this.std(k, { map: this.texOf('leaf'), color: tint(0.62), roughness: 0.85, flatShading: true });
      case 'PAVE':
        return this.std(k, { map: this.texOf('pave'), color: tint(0.8), roughness: 0.95 });
      case 'BRICK':
        return this.std(k, { map: this.texOf('brick'), color: tint(0.75), roughness: 0.95 });
      case 'STONE':
        return this.std(k, { ...this.pbr('stonetile', 'concrete'), color: tint(0.55), roughness: 1 });
      case 'PEBBLE':
        return this.std(k, { ...this.pbr('asphalt', 'asphalt', 1.4), color: tint(0.3), roughness: 1 });
      case 'ROCK':
        return this.std(k, { ...this.pbr('stone', 'stone', 1.2), color: tint(0.5), roughness: 1 });
      case 'CONCRETE':
        return this.std(k, { ...this.pbr('concrete', 'concrete'), color: tint(0.75), roughness: 1 });
      case 'PLASTER':
        return this.std(k, { ...this.wallTex(), color: paintColor(c) });
      case 'MOSAIC':
        return this.std(k, { map: this.texOf('mosaic'), color: tint(0.75), roughness: 0.35 });
      case 'METAL':
        return this.std(k, { color: new THREE.Color(c), roughness: 0.25, metalness: 0.9 });
      case 'GLOW':
        return this.std(k, { color: new THREE.Color(c), emissive: new THREE.Color(c), emissiveIntensity: 0.9, roughness: 0.4 });
      case 'WATER':
        return {
          key: k,
          make: () => {
            if (!this.waterNormal) this.waterNormal = makeWaterNormal();
            return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c), normalMap: this.waterNormal, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.06, metalness: 0, transparent: true, opacity: c === POOL_WATER ? 0.36 : 0.62, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.3 });
          },
        };
      default:
        return this.std(k, { color: new THREE.Color(c), roughness: it.tx === 'SOIL' ? 1 : 0.7 });
    }
  }

  /** Pasang lingkungan (pantulan), langit, kabut, cahaya & tanah ke scene. */
  attach(scene: THREE.Scene, model: Model3, groundY: number, groundRot: THREE.Euler | null, groundCenter: THREE.Vector3) {
    if (!this.skyTex && !this.envRT) {
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pm.fromScene(new RoomEnvironment(), 0.04);
      pm.dispose();
    }
    if (!this.skyTex && !this.gradSky) {
      const [c, g] = canvas(256);
      const gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, '#5b8fd1');
      gr.addColorStop(0.55, '#a9c8ea');
      gr.addColorStop(1, '#e6eef6');
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);
      this.gradSky = new THREE.CanvasTexture(c);
      this.gradSky.colorSpace = THREE.SRGBColorSpace;
    }
    const b = model.bounds;
    this.frame = { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, half: Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2 + 6, z1: Math.max(b.z1, 3) };
    this.setCovers(model);
    this.fx?.setModel(model);
    this.applySun(scene);
    if (!this.lights.parent) scene.add(this.lights);
    // Tanah rumput (luas), dimiringkan seperti grid bila tanah berkelandaian.
    if (!this.ground) {
      const size = 600;
      const g = new THREE.PlaneGeometry(size, size);
      g.rotateX(-Math.PI / 2);
      worldUV(g);
      this.ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ roughness: 1 }));
      this.ground.receiveShadow = true;
      this.ground.name = 'real-ground';
    }
    // Lubang kolam di muka tanah.
    const pits = model.ground?.pits ?? [];
    const pk = JSON.stringify([pits, groundCenter.x, groundCenter.z]);
    if (pk !== this.pitKey && (pits.length || this.pitKey)) {
      const S = 300;
      const q = new THREE.Shape([new THREE.Vector2(-S, -S), new THREE.Vector2(S, -S), new THREE.Vector2(S, S), new THREE.Vector2(-S, S)]);
      for (const h of pits) q.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x - groundCenter.x, y - groundCenter.z))));
      const g = new THREE.ShapeGeometry(q);
      // (x, y) denah → (x, 0, z); urutan segitiga dibalik supaya menghadap ke atas.
      g.rotateX(Math.PI / 2);
      const ix = g.index!;
      for (let i = 0; i < ix.count; i += 3) {
        const a = ix.getX(i + 1);
        ix.setX(i + 1, ix.getX(i + 2));
        ix.setX(i + 2, a);
      }
      g.computeVertexNormals();
      worldUV(g);
      this.ground.geometry.dispose();
      this.ground.geometry = g;
      this.pitKey = pits.length ? pk : '';
    }
    const gm = this.ground.material as THREE.MeshStandardMaterial;
    const gp = this.pbr('grass', 'grass', 1);
    if (gm.map !== gp.map) {
      Object.assign(gm, gp);
      gm.needsUpdate = true;
    }
    this.fx?.patch(gm, 'grass');
    this.ground.position.copy(groundCenter);
    this.ground.position.y = groundY - 0.01;
    if (groundRot) this.ground.rotation.copy(groundRot);
    else this.ground.rotation.set(0, 0, 0);
    if (!this.ground.parent) scene.add(this.ground);
  }

  /** Terapkan posisi matahari (jam, tanggal, lintang, arah utara): cahaya, warna, langit siang/malam, kabut, lampu. */
  applySun(scene: THREE.Scene) {
    const { cx, cy, half, z1 } = this.frame;
    const { dir, elev } = sunDirection(this.sunOpts);
    this.elev = elev;
    const day = smooth(-5, 8, elev); // 0 malam … 1 siang
    const dist = half * 3 + z1;
    // Matahari di atas cakrawala; malam: cahaya bulan redup dari arah berlawanan.
    const sunUp = elev > -1;
    const L = sunUp ? dir : new THREE.Vector3(-dir.x, Math.max(0.6, Math.abs(dir.y)), -dir.z).normalize();
    // Matahari sangat rendah: arah cahaya dinaikkan sedikit agar bayangan tidak tak terhingga.
    if (sunUp && L.y < 0.08) L.setY(0.08).normalize();
    this.sun.position.set(cx + L.x * dist, L.y * dist, cy + L.z * dist);
    this.sun.target.position.set(cx, 0, cy);
    this.sun.target.updateMatrixWorld();
    if (sunUp) {
      this.sun.intensity = 2.7 * smooth(-1, 10, elev);
      this.sun.color.setHex(0xff9a4d).lerp(new THREE.Color(0xfff0dc), smooth(2, 30, elev));
    } else {
      this.sun.intensity = 0.22;
      this.sun.color.setHex(0x9fb6ff);
    }
    // Update 22 Des: pantulan lantai/dinding lebih terang supaya warna cat di dalam rumah & plafon tidak gelap.
    this.hemi.intensity = 0.04 + 0.96 * day;
    this.ceilGlow = 0.3 * day;
    for (const [k, m] of this.mats) if (k.startsWith('ceil')) (m as THREE.MeshStandardMaterial).emissiveIntensity = this.ceilGlow;
    this.hemi.color.setHex(0x1b2440).lerp(new THREE.Color(0xe6edf6), day);
    this.hemi.groundColor.setHex(0x0b0d12).lerp(new THREE.Color(0xb3a591), day);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -half * 1.25;
    sc.right = sc.top = half * 1.25;
    sc.near = 0.5;
    sc.far = dist * 2 + z1;
    sc.updateProjectionMatrix();
    this.sun.shadow.needsUpdate = true;
    // Langit: foto siang (diredupkan & senja) ↔ langit malam berbintang.
    if (day > 0.15 || (!this.skyTex && !this.gradSky)) {
      scene.background = this.skyTex ?? this.gradSky;
      scene.backgroundIntensity = 0.12 + 0.88 * day;
      scene.environment = (this.skyEnvRT ?? this.envRT)?.texture ?? null;
      scene.environmentIntensity = (this.skyTex ? 0.45 : 0.3) * Math.max(0.15, day);
    } else {
      if (!this.nightTex) {
        this.nightTex = makeNightSky();
        const pm = new THREE.PMREMGenerator(this.renderer);
        this.nightEnvRT = pm.fromEquirectangular(this.nightTex);
        pm.dispose();
      }
      scene.background = this.nightTex;
      scene.backgroundIntensity = 1;
      scene.environment = this.nightEnvRT!.texture;
      scene.environmentIntensity = 0.6;
    }
    const fogDay = new THREE.Color(this.skyTex ? 0xb4bccb : 0xdfe8f2);
    scene.fog = new THREE.Fog(new THREE.Color(0x0b1022).lerp(fogDay, day).getHex(), half * 5, half * 18);
    this.fx?.setSun(dir, elev, day, this.sun, half, scene.background === this.skyTex || scene.background === this.nightTex ? (scene.background as THREE.Texture | null) : null, scene.backgroundIntensity);
    // Super Realistis: lampu & langit terang berpendar lebih kuat saat gelap.
    this.dayK = day;
    this.bloomK = this.fx ? 0.16 + 0.24 * (1 - day) : 0.12;
    this.exposure = 0.95 + 0.1 * (1 - day);
    // Lampu ruangan menyala saat senja/malam.
    // Update 22 Des malam: siang pun bisa dinyalakan; cahayanya kalah oleh matahari.
    this.lampK = 0.6 + 0.4 * (1 - smooth(-3, 6, elev));
    this.lightLamps();
  }

  /**
   * Revisi 22 Des #2: cahaya lampu tab Kelistrikan. Setiap lampu punya pendar sendiri; sumber cahayanya digabung per
   * kelompok berdekatan (ruangan yang sama lebih dulu) bila jumlahnya melebihi batas perangkat, jadi semua ruangan tetap terang.
   */
  setLamps(own: LampPt[]) {
    for (const o of [...this.lamps.children]) {
      this.lamps.remove(o);
      (o as THREE.PointLight).dispose?.();
      if ((o as THREE.Sprite).isSprite) (o as THREE.Sprite).material.dispose();
    }
    this.lampKeys = own.map((l) => l.key);
    type G = { at: THREE.Vector3; n: number; room: string; mixed: boolean; tone: string; dim: number; col: THREE.Color; k: number; keys: string[]; own: LampPt[] };
    const all: G[] = own.map((l) => ({ at: l.at.clone(), n: 1, room: l.key.split(/[|:]/)[0], mixed: false, tone: l.color, dim: l.strip ? STRIP_LIGHT : 1, col: new THREE.Color(l.color).multiplyScalar(wattK(l.watt)), k: wattK(l.watt), keys: [l.key], own: [l] }));
    /** Gabungkan pasangan terdekat sampai jumlahnya cukup. `across` = boleh antar ruangan & lantai. */
    const merge = (from: G[], across: boolean) => {
      let gs = from.map((g) => ({ ...g, at: g.at.clone(), col: g.col.clone(), keys: [...g.keys], own: [...g.own] }));
      while (gs.length > this.lampMax) {
        let best = Infinity;
        let pair: [number, number] | null = null;
        for (let i = 0; i < gs.length; i++)
          for (let j = i + 1; j < gs.length; j++) {
            const same = gs[i].room === gs[j].room;
            if (!same && !across) continue;
            const d = gs[i].at.distanceTo(gs[j].at) + Math.abs(gs[i].at.y - gs[j].at.y) * 3 + (same ? 0 : 6) + (gs[i].tone === gs[j].tone ? 0 : 3);
            if (d < best) {
              best = d;
              pair = [i, j];
            }
          }
        if (!pair) break;
        const [A, B] = [gs[pair[0]], gs[pair[1]]];
        A.at.multiplyScalar(A.n).addScaledVector(B.at, B.n).divideScalar(A.n + B.n);
        A.dim = (A.dim * A.k + B.dim * B.k) / (A.k + B.k);
        A.mixed ||= B.mixed || A.room !== B.room;
        A.n += B.n;
        A.col.add(B.col);
        A.k += B.k;
        A.keys.push(...B.keys);
        A.own.push(...B.own);
        gs = gs.filter((g) => g !== B);
      }
      return gs;
    };
    const src = (g: G): LampSrc => {
      // Titik tengah gabungan bisa jatuh di dalam dinding (ruangan berbentuk L); dipakai lampu terdekat dengannya.
      const at = g.n > 1 && !g.mixed && this.full ? g.own.reduce((a, b) => (b.at.distanceTo(g.at) < a.at.distanceTo(g.at) ? b : a)).at.clone() : g.at;
      // Lampu yang berdekatan berbagi terang supaya ruangan berlampu banyak tidak silau.
      const near = own.filter((o) => Math.hypot(o.at.x - at.x, o.at.z - at.z) < 3 && Math.abs(o.at.y - at.y) < 1.5).length;
      return {
        at,
        color: g.col.clone().multiplyScalar(1 / g.k),
        reach: (g.n > 1 ? 9 : 7) * Math.max(0.8, Math.min(1.8, (g.k / g.n) ** 0.35)),
        k: Math.max(0.15, Math.max(1, near) ** -0.75) * Math.min(2.5, g.n) * (g.k / g.n) * g.dim,
        keys: g.keys,
        // LED strip dan lampu kolam tidak diturunkan: bisa menembus lantai atau dasar kolam.
        sink: g.dim > 0.99 && !g.keys.some((k) => k.startsWith('pool:')) ? 0.7 : 0,
        mixed: g.mixed,
      };
    };
    // Realistis: lampu digabung sekali untuk seluruh rumah, tanpa penghalang.
    const rooms = merge(all, !this.full);
    this.lampNear = rooms.map(src);
    this.lampFar = rooms.length > this.lampMax ? merge(rooms, true).map(src) : this.lampNear;
    this.lampSet = [];
    for (let i = 0; i < Math.min(this.lampMax, this.lampFar.length); i++) this.lamps.add(new THREE.PointLight());
    this.putLamps(this.lampFar);
    this.haloTex ??= haloTexture();
    for (const o of own) {
      if (o.strip) continue;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloTex, color: o.color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
      s.position.copy(o.at);
      s.scale.setScalar(0.55 * Math.max(0.6, Math.min(1.8, wattK(o.watt) ** 0.35)));
      s.userData.keys = [o.key];
      this.lamps.add(s);
    }
    this.lightLamps();
  }

  /** Pasang sumber cahaya ke lampu scene (jumlah lampunya tetap, supaya shader tidak disusun ulang). */
  private putLamps(set: LampSrc[]) {
    if (set.length === this.lampSet.length && set.every((s) => this.lampSet.includes(s))) return;
    this.lampSet = set;
    this.lamps.children
      .filter((o): o is THREE.PointLight => (o as THREE.PointLight).isPointLight)
      .forEach((l, i) => {
        const s = set[i];
        l.position.copy(s.at);
        l.color.copy(s.color);
        l.distance = s.reach;
        l.userData = { k: s.k, keys: s.keys, y: s.at.y, sink: s.sink };
      });
  }

  /** Ruangan berlampu melebihi batas perangkat: di dalam rumah dipakai lampu ruangan terdekat, yang bisa diberi penghalang. */
  private pickLamps(p: THREE.Vector3) {
    if (this.lampNear === this.lampFar) return;
    const d = (s: LampSrc) => Math.hypot(s.at.x - p.x, s.at.z - p.z) + Math.abs(s.at.y - p.y - 1) * 2.5;
    this.putLamps(this.indoor > 0.5 ? [...this.lampNear].sort((a, b) => d(a) - d(b)).slice(0, this.lampMax) : this.lampFar);
    this.lightLamps();
  }

  /** Hitung penghalang untuk lampu yang terpasang sekarang. */
  setShade(parts: { it: Item3; mesh: THREE.Mesh }[]) {
    this.shade.setParts(parts, this.lampNear.map((s) => s.at));
  }

  /** Sidik semua yang membentuk bayangan matahari: arah matahari & benda yang tampil beserta letaknya. */
  private shadowMark(scene: THREE.Scene) {
    const p = this.sun.position;
    let h = 0;
    const add = (v: number) => (h = Math.imul(h ^ Math.round(v * 1000), 16777619));
    add(p.x);
    add(p.y);
    add(p.z);
    scene.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.castShadow) return;
      const e = m.matrixWorld.elements;
      add(m.id);
      add(m.geometry.id);
      add((m as THREE.InstancedMesh).count ?? 0);
      for (const i of [0, 2, 5, 8, 12, 13, 14]) add(e[i]);
    });
    return h;
  }
  private shadowKey = 0;

  /**
   * Update 22 Des malam #2: sapuan cahaya LED strip di plafon & dinding sebelahnya — bidang tipis bergradasi yang menambah
   * cahaya, jadi garis cahayanya mulus tanpa puluhan sumber cahaya (tetap ringan di HP).
   */
  setWashes(list: NonNullable<Model3['washes']>) {
    for (const m of [...this.washes.children] as THREE.Mesh[]) {
      this.washes.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    const by = new Map<string, typeof list>();
    for (const w of list) by.set(`${w.key}|${w.color}`, [...(by.get(`${w.key}|${w.color}`) || []), w]);
    this.washTex ??= washTexture();
    for (const ws of by.values()) {
      const [pos, uv, col]: number[][] = [[], [], []];
      for (const w of ws) {
        const [a, b, c, d] = w.pts;
        const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        // Redup menurut jarak sebenarnya: bidang yang terpotong dinding tidak memudar lebih cepat.
        const v1 = 1 - Math.min(1, dist(a, d) / 0.5);
        const e = w.fade ? Math.min(0.5, 0.25 / Math.max(0.01, dist(a, b))) : 0;
        const ts = e ? [0, e, 1 - e, 1] : [0, 1];
        const mix = (p: number[], q: number[], t: number) => [p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t, p[1] + (q[1] - p[1]) * t];
        for (let k = 1; k < ts.length; k++) {
          const [t0, t1] = [ts[k - 1], ts[k]];
          const lum = (t: number) => (e && (t === 0 || t === 1) ? 0 : 1);
          for (const [t, far] of [[t0, 0], [t1, 0], [t1, 1], [t0, 0], [t1, 1], [t0, 1]]) {
            pos.push(...(far ? mix(d, c, t) : mix(a, b, t)));
            uv.push(0.5, far ? v1 : 1);
            col.push(lum(t), lum(t), lum(t));
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.washTex, vertexColors: true, color: ws[0].color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, opacity: 0 }));
      m.userData = { keys: [ws[0].key], wash: true };
      m.renderOrder = 2;
      this.washes.add(m);
    }
    this.lightLamps();
  }

  /** Lampu yang dimatikan lewat tombol saklar (kunci lampu); perubahannya dianimasikan `stepLamps`. */
  setLampsOff(off: ReadonlySet<string>) {
    this.lampOff = off;
    // Lampu yang baru digambar langsung mati (tanpa animasi); yang sudah menyala meredup bertahap.
    for (const k of off) if (!this.lampLv.has(k)) this.lampLv.set(k, this.lampKnown.has(k) ? 1 : 0);
    this.lampKnown = new Set(this.lampKeys);
    this.lightLamps();
  }

  /** Redup/terangkan lampu bertahap (±0,25 dtk). true = masih berubah, gambar ulang. */
  stepLamps(dt: number): boolean {
    let busy = false;
    for (const [k, v] of this.lampLv) {
      const want = this.lampOff.has(k) ? 0 : 1;
      if (v === want) continue;
      this.lampLv.set(k, want > v ? Math.min(1, v + dt * 4) : Math.max(0, v - dt * 4));
      busy = true;
    }
    if (busy) this.lightLamps();
    return busy;
  }

  /** Slider Pendar lampu: lingkar cahaya, bercak di plafon, terang muka lampu, dan sebarannya di malam hari. */
  setLampGlow(k: number) {
    this.lampGlow = k;
    this.lightLamps();
  }

  /** Material muka lampu (satu per lampu): warnanya menurut Kelvin, menyala menurut saklar. */
  glowOf(it: Item3): THREE.Material {
    const key = it.lamp || '';
    let m = this.glowOwn.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ roughness: 0.4, side: THREE.DoubleSide, userData: { kit: true } });
      this.glowOwn.set(key, m);
    }
    m.emissive.set(it.color ?? '#ffffff');
    m.color.copy(m.emissive).lerp(new THREE.Color(0xffffff), 0.75);
    m.emissiveIntensity = this.glowK(key);
    return m;
  }

  private glowK(key: string) {
    // Tanpa pendar pun muka lampunya tetap terlihat menyala.
    return 0.08 + (0.9 + 1.8 * this.lampGlow) * this.lampK * (this.lampLv.get(key) ?? 1);
  }

  private lightLamps() {
    const K = this.lampK;
    const lv = (k: string) => this.lampLv.get(k) ?? 1;
    for (const [k, m] of this.glowOwn) m.emissiveIntensity = this.glowK(k);
    for (const o of this.lamps.children) {
      const keys = o.userData.keys as string[];
      const on = keys.reduce((a, k) => a + lv(k), 0) / keys.length;
      if ((o as THREE.PointLight).isPointLight) {
        (o as THREE.PointLight).intensity = 7 * K * (o.userData.k as number) * on;
        // Bercak putih di plafon muncul karena sumber cahayanya hampir menempel: makin kecil pendarnya, makin turun
        // sumbernya. Lantai & dinding tetap hampir sama terang.
        o.position.y = (o.userData.y as number) - (o.userData.sink as number) * Math.max(0, 1 - this.lampGlow);
      }
      else {
        (o as THREE.Sprite).material.opacity = Math.min(1, 0.55 * this.lampGlow * K * on);
        o.visible = this.lampGlow * K * on > 0.02;
      }
    }
    for (const o of this.washes.children as THREE.Mesh[]) {
      const on = lv((o.userData.keys as string[])[0]);
      (o.material as THREE.MeshBasicMaterial).opacity = WASH_LIGHT * K * K * on;
      o.visible = K * on > 0.02;
    }
  }

  /** Bidang penutup (pelat, plafon, atap) & dinding untuk menguji apakah kamera ada di dalam rumah. */
  private covers: { poly: [number, number][]; holes: [number, number][][]; z: number }[] = [];
  private rings: { a: readonly [number, number]; b: readonly [number, number]; z0: number; z1: number }[] = [];
  /** 0 = di luar … 1 = di dalam ruangan. */
  private indoor = 0;
  private indoorSeen = false;

  private setCovers(model: Model3) {
    this.covers = [];
    this.rings = [];
    this.indoorSeen = false;
    for (const it of model.items) {
      const so = it.solid;
      if (it.kind === 'FLOOR' && so.type === 'prism') this.covers.push({ poly: so.poly as [number, number][], holes: (so.holes ?? []) as [number, number][][], z: so.z0 });
      else if (it.kind === 'ROOF' && so.type === 'face') this.covers.push({ poly: so.pts.map((p) => [p[0], p[1]]), holes: [], z: Math.max(...so.pts.map((p) => p[2])) });
      else if (it.kind === 'WALL' && so.type === 'box') this.rings.push({ a: so.p0 as [number, number], b: so.p1 as [number, number], z0: so.z0, z1: so.z1 });
    }
  }

  /** Di bawah penutup dan dikelilingi dinding → 1; teras/carport terbuka tetap dianggap luar. */
  private indoorAt(p: THREE.Vector3): number {
    const [x, y, z] = [p.x, p.z, p.y];
    if (!this.covers.some((c) => c.z > z && c.z < z + 9 && pointInPoly(c.poly, x, y) && !c.holes.some((h) => pointInPoly(h, x, y)))) return 0;
    let hit = 0;
    const N = 16;
    for (let i = 0; i < N; i++) {
      const t = ((i + 0.5) / N) * Math.PI * 2;
      const [dx, dy] = [Math.cos(t), Math.sin(t)];
      // Dinding di lantai yang sama dengan kamera (bagian bawah jendela & atas pintu ikut dihitung).
      const on = this.rings.some(({ a, b, z0, z1 }) => {
        if (z0 > z + 2 || z1 < z - 2) return false;
        const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
        const d = dx * ey - dy * ex;
        if (Math.abs(d) < 1e-9) return false;
        const [ox, oy] = [a[0] - x, a[1] - y];
        const r = (ox * ey - oy * ex) / d;
        const u = (ox * dy - oy * dx) / d;
        return r > 0 && u >= 0 && u <= 1;
      });
      if (on) hit++;
    }
    return smooth(0.6, 0.95, hit / N);
  }

  /** Mata menyesuaikan saat kamera masuk/keluar rumah. true = masih berubah, perlu digambar lagi. */
  stepIndoor(dt: number, at: THREE.Vector3, open: boolean, topY = Infinity): boolean {
    // Tampilan satu lantai: di atas plafon lantai itu tidak ada apa-apa lagi, jadi kamera di luar.
    const to = at.y > topY ? 0 : this.indoorAt(at);
    // Dilihat dari luar tanpa atap / dinding terpotong: ruangan tetap harus terbaca.
    // Malam hari cahaya langit memang kecil, jadi tidak diredupkan penuh: rumah tanpa lampu masih samar terlihat.
    this.day.aim((open && to < 0.5 ? 0.3 : 1) * (0.5 + 0.5 * smooth(-5, 8, this.elev)));
    const lit = this.day.step(dt);
    if (!this.indoorSeen || Math.abs(to - this.indoor) < 0.005) {
      const moved = this.indoor !== to;
      this.indoor = to;
      this.indoorSeen = true;
      return moved || lit;
    }
    this.indoor += (to - this.indoor) * Math.min(1, dt * 4);
    return true;
  }

  detach(scene: THREE.Scene) {
    scene.environment = null;
    scene.background = null;
    scene.fog = null;
    scene.remove(this.lights);
    if (this.ground) scene.remove(this.ground);
  }

  /** Gambar satu frame: lewat efek (ambient occlusion + bloom) di desktop; langsung di HP (lebih ringan). */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, doors: ReadonlyMap<string, number> = new Map()) {
    this.pickLamps(camera.position);
    this.shade.before(this.lampSet.map((s, i) => (s.mixed || !this.full ? null : { at: s.at, drop: s.at.y - this.lamps.children[i].position.y })), doors);
    scene.updateMatrixWorld();
    const mark = this.shadowMark(scene);
    if (mark !== this.shadowKey) {
      this.shadowKey = mark;
      this.sun.shadow.needsUpdate = true;
    }
    // Di dalam rumah pada siang hari mata menyesuaikan (paparan naik, sama di semua ruangan). Redupnya tiap tempat diurus
    // `day`; selama hitungannya belum ada, dipakai cahaya pantul hangat yang sama rata.
    const k = this.indoor * smooth(-5, 8, this.elev);
    const { hemi } = this;
    const flat = k * (1 - this.day.on);
    // Dari luar rumah batas gelapnya dinaikkan: celah sambungan dinding tidak tampak sebagai garis hitam.
    this.day.low = this.full ? 0.2 - 0.188 * this.indoor : 0.09;
    const [env, power] = [scene.environmentIntensity, hemi.intensity];
    const [sky, soil] = [hemi.color.clone(), hemi.groundColor.clone()];
    scene.environmentIntensity = env * (1 - 0.6 * flat);
    hemi.intensity = power + 0.2 * flat;
    hemi.color.lerp(INDOOR_SKY, flat);
    hemi.groundColor.lerp(INDOOR_SOIL, flat);
    this.renderer.toneMappingExposure = this.exposure * (1 + 0.95 * k);
    this.fx?.before(this.renderer, scene, camera, this.indoor > 0.5);
    this.draw(scene, camera);
    scene.environmentIntensity = env;
    hemi.intensity = power;
    hemi.color.copy(sky);
    hemi.groundColor.copy(soil);
  }

  private draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    if (this.mobile) {
      this.renderer.render(scene, camera);
      return;
    }
    if (!this.composer) {
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
      const cp = new EffectComposer(this.renderer, rt);
      cp.addPass(new RenderPass(scene, camera));
      const ao = new GTAOPass(scene, camera, size.x, size.y);
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.5, scale: 1.1, samples: 16, distanceFallOff: 1 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      ao.blendIntensity = 0.85;
      // GTAOPass hanya menyembunyikan titik & garis; sprite cahaya lampu ikut terhitung sebagai bidang padat dan
      // meninggalkan kotak gelap di sekitar lampu.
      const pass = ao as unknown as { _overrideVisibility?: () => void; _visibilityCache?: THREE.Object3D[] };
      const hide = pass._overrideVisibility;
      if (hide && pass._visibilityCache) {
        pass._overrideVisibility = function () {
          hide.call(this);
          scene.traverse((o) => {
            if (!((o as THREE.Sprite).isSprite || o.userData.wash) || !o.visible) return;
            o.visible = false;
            pass._visibilityCache!.push(o);
          });
        };
      }
      cp.addPass(ao);
      cp.addPass(new ShaderPass(SAFE_COLOR));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.12, 0.4, 0.92);
      cp.addPass(this.bloom);
      cp.addPass(new OutputPass());
      this.composer = cp;
      this.gtao = ao;
    }
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    if (this.bloom) this.bloom.strength = this.bloomK * (this.dayK + (1 - this.dayK) * this.lampGlow);
    this.composer.render();
  }

  /** Ukuran kanvas berubah (piksel CSS). */
  setSize(w: number, h: number) {
    if (!this.composer) return;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  dispose() {
    for (const t of this.tex.values()) t.dispose();
    for (const m of this.mats.values()) m.dispose();
    for (const p of this.photos.values()) for (const t of [p.map, p.normalMap, p.roughnessMap]) t.dispose();
    this.tex.clear();
    this.mats.clear();
    this.photos.clear();
    for (const t of this.walls.values()) {
      t.map?.dispose();
      t.normalMap.dispose();
    }
    this.tileNormal?.dispose();
    this.envRT?.dispose();
    this.skyEnvRT?.dispose();
    this.skyTex?.dispose();
    this.gradSky?.dispose();
    this.composer?.dispose();
    this.gtao?.dispose();
    this.fx?.dispose();
    this.day.dispose();
    this.shade.dispose();
    this.sun.shadow.map?.dispose();
    this.nightTex?.dispose();
    this.nightEnvRT?.dispose();
    this.haloTex?.dispose();
    this.washTex?.dispose();
    this.glowOwn.forEach((m) => m.dispose());
    this.waterNormal?.dispose();
    if (this.ground) {
      this.ground.geometry.dispose();
      (this.ground.material as THREE.Material).dispose();
    }
  }
}

/**
 * Revisi 20 Des: tekstur foto desain pintu (Master Desain Pintu, data URL) — dipakai ulang per asset_id.
 * UV kotak bawaan: muka depan/belakang daun = seluruh foto.
 */
const designTex = new Map<string, THREE.Texture>();
export function designTexture(assetId: string): THREE.Texture | null {
  const hit = designTex.get(assetId);
  if (hit) return hit;
  const a = assetById(assetId);
  if (!a?.image) return null;
  const tx = new THREE.TextureLoader().load(a.image);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  designTex.set(assetId, tx);
  return tx;
}
