/**
 * Gambar isometri Gambar Kerja. Bendanya diambil dari model yang sama dengan mode 3D editor (buildModel3), lalu yang tertutup
 * dihitung per titik gambar (z-buffer), jadi benda di belakang tidak pernah tergambar di depan. Tanpa kartu grafis.
 */
import type { Item3 } from '@/lib/rab/rab3d';
import type { Pt } from '@/lib/rab/rabGeom';
import type { Rgb, SheetOp } from '@/lib/rab/rabSheetPdf';
import { geomOf } from './dwg3dGeom';

export type P3 = readonly [number, number, number];
const [C30, S30] = [Math.cos(Math.PI / 6), 0.5];
/** Titik bangunan (m) → bidang isometri: sumbu X & Y denah miring 30°, sumbu Z tegak. Mata melihat dari arah (1, 1, 1). */
export const isoAt = (x: number, y: number, z: number): Pt => [(x - y) * C30, (x + y) * S30 - z];

/** Warna muka benda: tetap, atau menurut letak & arah mukanya. */
export type IsoColor = Rgb | ((x: number, y: number, z: number, nx: number, ny: number) => Rgb);
export interface IsoPart {
  it: Pick<Item3, 'kind' | 'solid'>;
  c: IsoColor;
  /** Tembus pandang (0..1 = kepekatan). */
  a?: number;
}
export interface IsoDot { at: P3; c: Rgb; /** Garis tegak sampai tinggi ini (muka lantai). */ foot?: number }
export interface IsoLine { a: P3; b: P3; c: Rgb; w: number }
export interface IsoScene { parts: IsoPart[]; /** Selalu terlihat, digambar di atas benda. */ dots?: IsoDot[]; lines?: IsoLine[]; /** Tepi ruangan sebagai alas, di belakang semua benda. */ base?: Pt[][] }

/** Titik gambar per mm kertas & penghalus tepi. */
const DPMM = 7;
const SS = 2;
const ROUND = new Set(['tube', 'cyl', 'cone', 'loft']);

interface Tris { v: Float32Array; part: IsoPart; round: boolean }
/** Bentuk yang sama dipakai banyak isometri: segitiganya cukup dibuat sekali. */
const shapes = new WeakMap<object, Float32Array>();
const trisOf = (p: IsoPart): Tris => {
  const round = ROUND.has(p.it.solid.type);
  const had = shapes.get(p.it.solid);
  if (had) return { v: had, part: p, round };
  const g = geomOf(p.it as Item3);
  const q = g.index ? g.toNonIndexed() : g;
  const v = new Float32Array(q.getAttribute('position').array);
  if (q !== g) q.dispose();
  g.dispose();
  // three.js (x, tinggi, y) → denah (x, y, tinggi).
  for (let i = 0; i < v.length; i += 3) [v[i + 1], v[i + 2]] = [v[i + 2], v[i + 1]];
  shapes.set(p.it.solid, v);
  return { v, part: p, round };
};

/** Kotak pembungkus tiap benda (m). */
export const isoBoxes = (items: IsoPart['it'][]) => items.map((it) => {
  const { v } = trisOf({ it, c: [0, 0, 0] });
  const b = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  for (let i = 0; i < v.length; i += 3) { b.x0 = Math.min(b.x0, v[i]); b.x1 = Math.max(b.x1, v[i]); b.y0 = Math.min(b.y0, v[i + 1]); b.y1 = Math.max(b.y1, v[i + 1]); b.z0 = Math.min(b.z0, v[i + 2]); b.z1 = Math.max(b.z1, v[i + 2]); }
  return b;
});

export interface IsoReady { tris: Tris[]; scene: IsoScene; box: { x0: number; y0: number; x1: number; y1: number } }
export function isoReady(scene: IsoScene): IsoReady {
  const tris = scene.parts.map(trisOf).filter((t) => t.v.length);
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const put = ([x, y]: Pt) => { b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y); };
  for (const t of tris) for (let i = 0; i < t.v.length; i += 3) put(isoAt(t.v[i], t.v[i + 1], t.v[i + 2]));
  for (const d of scene.dots || []) put(isoAt(...d.at));
  for (const l of scene.lines || []) { put(isoAt(...l.a)); put(isoAt(...l.b)); }
  for (const p of scene.base || []) p.forEach(put);
  return { tris, scene, box: { x0: b.x0 - 0.1, y0: b.y0 - 0.1, x1: b.x1 + 0.1, y1: b.y1 + 0.1 } };
}

/** Gambar satu pemandangan ke piksel RGB. `k` = mm per meter. */
function raster(r: IsoReady, k: number, pw: number, ph: number): Uint8Array {
  const { box } = r;
  const [W, H] = [pw * SS, ph * SS];
  const q = k * DPMM * SS;
  /** Muka: arah, jarak bidang, warna dasar. Muka 0 = kosong. */
  const nx: number[] = [0], ny: number[] = [0], nz: number[] = [0], off: number[] = [0], own: number[] = [-1];
  const col: IsoColor[] = [[255, 255, 255]];
  const layer = (see: boolean) => {
    const dep = new Float32Array(W * H).fill(-Infinity);
    const id = new Int32Array(W * H);
    r.tris.forEach((t, ti) => {
      if ((t.part.a != null) !== see) return;
      const v = t.v;
      for (let i = 0; i + 8 < v.length; i += 9) {
        const e = [v[i + 3] - v[i], v[i + 4] - v[i + 1], v[i + 5] - v[i + 2]];
        const f = [v[i + 6] - v[i], v[i + 7] - v[i + 1], v[i + 8] - v[i + 2]];
        let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
        const L = Math.hypot(n[0], n[1], n[2]);
        if (L < 1e-9) continue;
        n = n.map((a) => a / L);
        const face = n[0] + n[1] + n[2];
        if (Math.abs(face) < 1e-5) continue;
        // Arah muka selalu dibaca dari sisi yang terlihat.
        if (face < 0) n = n.map((a) => -a);
        const px: number[] = [], py: number[] = [], pd: number[] = [];
        for (let j = 0; j < 9; j += 3) { const [x, y, z] = [v[i + j], v[i + j + 1], v[i + j + 2]]; px.push(((x - y) * C30 - box.x0) * q); py.push(((x + y) * S30 - z - box.y0) * q); pd.push(x + y + z); }
        const area = (px[1] - px[0]) * (py[2] - py[0]) - (px[2] - px[0]) * (py[1] - py[0]);
        if (Math.abs(area) < 1e-6) continue;
        const [y0, y1] = [Math.max(0, Math.ceil(Math.min(...py) - 0.5)), Math.min(H - 1, Math.floor(Math.max(...py) - 0.5))];
        const [x0, x1] = [Math.max(0, Math.ceil(Math.min(...px) - 0.5)), Math.min(W - 1, Math.floor(Math.max(...px) - 0.5))];
        if (y1 < y0 || x1 < x0) continue;
        const fi = nx.length;
        nx.push(n[0]); ny.push(n[1]); nz.push(n[2]); off.push(n[0] * v[i] + n[1] * v[i + 1] + n[2] * v[i + 2]); own.push(t.round ? ti : -1); col.push(t.part.c);
        const [ax, bx] = [(py[1] - py[2]) / area, (py[2] - py[0]) / area];
        const [ay, by] = [(px[2] - px[1]) / area, (px[0] - px[2]) / area];
        const dx = ax * pd[0] + bx * pd[1] - (ax + bx) * pd[2];
        for (let y = y0; y <= y1; y++) {
          const cy = y + 0.5 - py[2];
          // Batas kiri & kanan baris ini dihitung langsung, jadi titik di luar segitiga tidak pernah diperiksa.
          let [lo, hi] = [x0 as number, x1 as number];
          for (let e1 = 0; e1 < 3; e1++) {
            const [gx, g0] = e1 === 0 ? [ax, ay * cy] : e1 === 1 ? [bx, by * cy] : [-ax - bx, 1 - (ay + by) * cy];
            const t = g0 + 1e-6 + gx * (0.5 - px[2]);
            if (gx > 1e-12) lo = Math.max(lo, Math.ceil(-t / gx)); else if (gx < -1e-12) hi = Math.min(hi, Math.floor(-t / gx)); else if (t < 0) hi = -1;
          }
          if (lo > hi) continue;
          const a0 = ax * (lo + 0.5 - px[2]) + ay * cy;
          const b0 = bx * (lo + 0.5 - px[2]) + by * cy;
          let d = a0 * pd[0] + b0 * pd[1] + (1 - a0 - b0) * pd[2];
          for (let o = y * W + lo, end = y * W + hi; o <= end; o++, d += dx) if (d > dep[o] + 1e-4) { dep[o] = d; id[o] = fi; }
        }
      }
    });
    return { dep, id };
  };
  const rgb = new Uint8Array(W * H * 3).fill(255);
  // Alas: tepi ruangan.
  const thin = (a: Pt, b: Pt, c: Rgb) => {
    const [x0, y0, x1, y1] = [(a[0] - box.x0) * q, (a[1] - box.y0) * q, (b[0] - box.x0) * q, (b[1] - box.y0) * q];
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) { const [x, y] = [Math.floor(x0 + ((x1 - x0) * i) / n), Math.floor(y0 + ((y1 - y0) * i) / n)]; for (const [m, l] of [[x, y], [x + 1, y], [x, y + 1]]) if (m >= 0 && l >= 0 && m < W && l < H) rgb.set(c, (l * W + m) * 3); }
  };
  for (const p of r.scene.base || []) p.forEach((a, i) => thin(a, p[(i + 1) % p.length], [176, 186, 200]));
  /** Titik gambar + dalamnya → letak di bangunan. */
  const world = (o: number, d: number): [number, number, number] => {
    const u = ((o % W) + 0.5) / q + box.x0;
    const w = (Math.floor(o / W) + 0.5) / q + box.y0;
    const sum = (w + d) / (1 + S30);
    const dif = u / C30;
    return [(sum + dif) / 2, (sum - dif) / 2, d - sum];
  };
  const paint = ({ dep, id }: { dep: Float32Array; id: Int32Array }, front: Float32Array | null) => {
    /** Warna menurut letak: cukup sekali tiap petak 10 cm. */
    const spot = new Map<string, Rgb>();
    const at = (o: number): Rgb => { const f = id[o]; const c = col[f]; if (typeof c !== 'function') return c; const p = world(o, dep[o]); const key = `${f}|${Math.round(p[0] * 10)}|${Math.round(p[1] * 10)}|${Math.round(p[2] * 2)}`; let v = spot.get(key); if (!v) spot.set(key, (v = c(p[0], p[1], p[2], nx[f], ny[f]))); return v; };
    // Garis tepi: arah muka berganti, bidangnya berbeda, atau warnanya berganti. Sambungan rata di bidang yang sama tidak bergaris.
    const edge = (o: number, p: number): number => {
      const f = id[o];
      const g = id[p];
      if (f === g) return -1;
      if (!f || !g) return f ? o : p;
      const near = dep[o] >= dep[p] ? o : p;
      if (own[f] >= 0 || own[g] >= 0) return own[f] === own[g] ? -1 : near;
      if (nx[f] * nx[g] + ny[f] * ny[g] + nz[f] * nz[g] < 0.985 || Math.abs(off[f] - off[g]) > 0.025) return near;
      return -1;
    };
    const line = new Int32Array(W * H).fill(-1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = y * W + x;
      if (!id[o] && !(x + 1 < W && id[o + 1]) && !(y + 1 < H && id[o + W])) continue;
      if (x + 1 < W) { const e = edge(o, o + 1); if (e >= 0) line[o] = line[o + 1] = e; }
      if (y + 1 < H) { const e = edge(o, o + W); if (e >= 0) line[o] = line[o + W] = e; }
    }
    // Warna muka yang tetap dihitung sekali saja.
    const N = nx.length;
    const [flat, dark] = [new Uint8Array(N * 3), new Uint8Array(N * 3)];
    const shade = (f: number, c: Rgb, j: number) => { const m = 0.62 * nz[f] * nz[f] + 0.28 * nx[f] * nx[f] + 0.45 * ny[f] * ny[f]; return c[j] + (255 - c[j]) * m; };
    for (let f = 1; f < N; f++) { const c = col[f]; if (typeof c !== 'function') for (let j = 0; j < 3; j++) { flat[f * 3 + j] = shade(f, c, j); dark[f * 3 + j] = c[j] * 0.72; } }
    for (let o = 0; o < W * H; o++) {
      const e = line[o];
      const s = e >= 0 ? e : o;
      const f = id[s];
      if (!f || (front && dep[s] < front[o] - 0.02)) continue;
      const own1 = typeof col[f] === 'function' ? at(s) : null;
      const a = front && e < 0 ? 0.42 : 1;
      for (let j = 0; j < 3; j++) {
        const c = own1 ? (e >= 0 ? own1[j] * 0.72 : shade(f, own1, j)) : e >= 0 ? dark[f * 3 + j] : flat[f * 3 + j];
        rgb[o * 3 + j] = a === 1 ? c : rgb[o * 3 + j] * (1 - a) + c * a;
      }
    }
  };
  const solid = layer(false);
  paint(solid, null);
  if (r.tris.some((t) => t.part.a != null)) paint(layer(true), solid.dep);
  // Empat titik halus menjadi satu piksel.
  const out = new Uint8Array(pw * ph * 3);
  const row = W * 3;
  for (let y = 0, k1 = 0; y < ph; y++) for (let x = 0, i = y * SS * row; x < pw; x++, i += 6) for (let j = 0; j < 3; j++, k1++) out[k1] = (rgb[i + j] + rgb[i + j + 3] + rgb[i + j + row] + rgb[i + j + row + 3] + 2) >> 2;
  return out;
}

/** Pemandangan siap pakai → isi lembar di (x, y) mm. Pikselnya baru dibuat saat PDF ditulis. */
export function isoOps(r: IsoReady, k: number, x: number, y: number): SheetOp[] {
  const [w, h] = [(r.box.x1 - r.box.x0) * k, (r.box.y1 - r.box.y0) * k];
  const [pw, ph] = [Math.max(1, Math.round(w * DPMM)), Math.max(1, Math.round(h * DPMM))];
  const T = (p: P3): [number, number] => { const [u, v] = isoAt(...p); return [x + (u - r.box.x0) * k, y + (v - r.box.y0) * k]; };
  const ops: SheetOp[] = [{ t: 'img', x, y, w, h, pw, ph, get data() { return raster(r, k, pw, ph); } }];
  for (const l of r.scene.lines || []) { const [a, b] = [T(l.a), T(l.b)]; ops.push({ t: 'line', x1: a[0], y1: a[1], x2: b[0], y2: b[1], w: l.w, c: l.c }); }
  for (const d of r.scene.dots || []) if (d.foot != null && d.at[2] - d.foot > 0.05) { const [a, b] = [T(d.at), T([d.at[0], d.at[1], d.foot])]; ops.push({ t: 'line', x1: a[0], y1: a[1], x2: b[0], y2: b[1], w: 0.1, c: d.c, dash: [0.8, 0.6] }); }
  for (const d of r.scene.dots || []) { const [u, v] = T(d.at); ops.push({ t: 'poly', pts: Array.from({ length: 16 }, (_, i): [number, number] => [u + 0.75 * Math.cos((i * Math.PI) / 8), v + 0.75 * Math.sin((i * Math.PI) / 8)]), w: 0.15, c: [255, 255, 255], closed: true, fill: d.c }); }
  return ops;
}
