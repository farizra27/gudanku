/**
 * Update 22 Des: lampu (tab Kelistrikan). Tata letak otomatis simetris di plafon ruangan, posisi hasil seret, lampu tempel di
 * bawah topian, simbol denah (layer LISTRIK), titik pasang 3D, dan jumlah untuk RAB. Murni hitungan (tanpa three.js).
 */
import type { RabLampGroup, RabLampType, RabRoom, RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, floorsOf, layoutSite, placeOpenings, roomPolyOf, type PlacedOpening, type Prim, type Rect } from './rabPlan';
import { beamDimsAt } from './rabElevation';
import { ceilingClear } from './rabFloorFinish';
import { CAP_GAP, ceilingTopZ, roofCaps } from './rabCeiling';
import { ceilDropAt } from './rabCeilLevels';
import { pointInPoly, sideFromTo, type Pt } from './rabGeom';
import { underStair } from './rabUnderStair';
import { topianGeom } from './rabTopian';
import { parentKelvin, parentWatt } from './rabUniversal';

export const LAMP_META: Record<RabLampType, { label: string; short: string; d: number; drop: number; hint: string }> = {
  DOWNLIGHT_TANAM: { label: 'Downlight Tanam', short: 'DT', d: 0.1, drop: 0, hint: 'Rata dengan plafon, tidak menonjol' },
  DOWNLIGHT_TEMPEL: { label: 'Downlight Tempel', short: 'DP', d: 0.17, drop: 0, hint: 'Menempel di bawah plafon' },
  PENDANT: { label: 'Pendant Light', short: 'PL', d: 0.3, drop: 0.6, hint: 'Menggantung dengan kabel' },
  CHANDELIER: { label: 'Chandelier', short: 'CH', d: 0.7, drop: 0.5, hint: 'Lampu gantung bercabang' },
  SOROT: { label: 'Lampu Sorot', short: 'LS', d: 0.08, drop: 0, hint: 'Kepala lampu miring' },
  TL_LED: { label: 'TL Neon LED', short: 'TL', d: 1.2, drop: 0, hint: 'Tubular Lamp LED ramping, menempel di bawah plafon' },
  TL_FLUO: { label: 'TL Fluorescent Tube', short: 'TF', d: 1.2, drop: 0, hint: 'Tabung neon dengan rumah lampu & ballast' },
};
/** Lampu tabung (TL): `d` = panjang tabung, gambarnya memanjang searah barisan. */
export const isTube = (t: RabLampType) => t === 'TL_LED' || t === 'TL_FLUO';
export const LAMP_TYPES = Object.keys(LAMP_META) as RabLampType[];

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
export const lampCount = (g: Pick<RabLampGroup, 'n'>) => Math.max(1, Math.min(60, Math.round(num(g.n)) || 1));
export const lampDia = (g: Pick<RabLampGroup, 'd' | 'type'>) => num(g.d) || LAMP_META[g.type].d;
export const lampDrop = (g: Pick<RabLampGroup, 'drop' | 'type'>) => (LAMP_META[g.type].drop ? num(g.drop) || LAMP_META[g.type].drop : 0);

/** Kotak pasang lampu: sudut putar bingkai & rentangnya di bingkai itu (jarak dari muka dalam dinding). */
export interface LampFrame {
  ang: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const rotBy = (p: Pt, a: number): Pt => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
export const toFrame = (f: LampFrame, p: Pt): Pt => rotBy(p, -f.ang);
export const fromFrame = (f: LampFrame, p: Pt): Pt => rotBy(p, f.ang);

/** Kotak terbesar di dalam poligon (bingkai tegak) yang sisi-sisinya diambil dari garis xs / ys. */
function biggestBox(P: Pt[], xs: number[], ys: number[]): [number, number, number, number] | null {
  const X = [...new Set(xs.map(r3))].sort((a, b) => a - b);
  const Y = [...new Set(ys.map(r3))].sort((a, b) => a - b);
  // Petak dianggap di dalam bila sudut, tengah tepi, dan pusatnya di dalam (toleransi 1%).
  const cell = (i: number, j: number) => {
    const [a, b, c, d] = [X[i], X[i + 1], Y[j], Y[j + 1]];
    for (const u of [0.01, 0.5, 0.99]) for (const v of [0.01, 0.5, 0.99]) if (!pointInPoly(P, a + (b - a) * u, c + (d - c) * v)) return 0;
    return 1;
  };
  const S = Array.from({ length: X.length }, () => new Array<number>(Y.length).fill(0));
  for (let i = 1; i < X.length; i++) for (let j = 1; j < Y.length; j++) S[i][j] = cell(i - 1, j - 1) + S[i - 1][j] + S[i][j - 1] - S[i - 1][j - 1];
  let best: [number, number, number, number] | null = null;
  let area = 1e-4;
  for (let i = 0; i < X.length; i++)
    for (let k = i + 1; k < X.length; k++)
      for (let j = 0; j < Y.length; j++)
        for (let l = j + 1; l < Y.length; l++) {
          const A = (X[k] - X[i]) * (Y[l] - Y[j]);
          if (A > area && S[k][l] - S[i][l] - S[k][j] + S[i][j] === (k - i) * (l - j)) {
            area = A;
            best = [X[i], Y[j], X[k], Y[l]];
          }
        }
  return best;
}

/**
 * Kotak pasang lampu ruangan. Persegi: seluruh ruangan. Ruangan tidak simetris / bersudut bukan 90°: kotak terbesar yang
 * tepinya di sudut-sudut ruangan, sehingga margin diukur dari sudut terdekat dan lampu tidak keluar ruangan.
 */
export function lampFrame(r: RabRoom, poly: Pt[], wallT: number): LampFrame {
  const N = poly.length;
  // Arah bingkai: arah dinding dominan (bobot panjang, kelipatan 90° dianggap sama); mendatar/tegak menang bila ada.
  const dirs = poly.map((p, i) => {
    const q = poly[(i + 1) % N];
    return { a: ((Math.atan2(q[1] - p[1], q[0] - p[0]) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2), l: Math.hypot(q[0] - p[0], q[1] - p[1]) };
  });
  const near = (a: number, b: number) => Math.min(Math.abs(a - b), Math.PI / 2 - Math.abs(a - b)) < 0.01;
  const w = (a: number) => dirs.filter((d) => near(d.a, a)).reduce((s, d) => s + d.l, 0);
  let ang = 0;
  let bw = w(0);
  if (bw < 0.35 * dirs.reduce((s, d) => s + d.l, 0)) for (const d of dirs) if (w(d.a) > bw + 1e-6) [ang, bw] = [d.a, w(d.a)];
  const P = poly.map((p) => rotBy(p, -ang));
  const xs = P.map((p) => p[0]);
  const ys = P.map((p) => p[1]);
  const [bx0, by0, bx1, by1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const rect = N === 4 && P.every((p) => (Math.abs(p[0] - bx0) < 0.005 || Math.abs(p[0] - bx1) < 0.005) && (Math.abs(p[1] - by0) < 0.005 || Math.abs(p[1] - by1) < 0.005));
  let box: [number, number, number, number] = [bx0, by0, bx1, by1];
  if (!rect) {
    const A = Math.abs(P.reduce((s, p, i) => s + p[0] * P[(i + 1) % N][1] - P[(i + 1) % N][0] * p[1], 0)) / 2;
    let b = biggestBox(P, xs, ys);
    if (!b || (b[2] - b[0]) * (b[3] - b[1]) < 0.3 * A) {
      // Segitiga & bentuk serupa: tidak ada kotak antar-sudut → garis bantu tiap 1/16 bentang.
      const grid = (a: number, c: number) => Array.from({ length: 17 }, (_, i) => a + ((c - a) * i) / 16);
      b = biggestBox(P, [...xs, ...grid(bx0, bx1)], [...ys, ...grid(by0, by1)]) ?? b;
    }
    if (b) box = b;
  }
  // Margin dihitung dari muka dalam dinding: sisi kotak yang berimpit dinding dikurangi ½ tebal dinding.
  const closed = (axis: 0 | 1, v: number) =>
    r.sides.some((s, i) => {
      if (s === 'TERBUKA') return false;
      const [ia, ib] = sideFromTo(N, i);
      return !!P[ia] && !!P[ib] && Math.abs(P[ia][axis] - v) < 0.01 && Math.abs(P[ib][axis] - v) < 0.01;
    });
  const h = wallT / 2;
  return { ang, x0: box[0] + (closed(0, box[0]) ? h : 0), y0: box[1] + (closed(1, box[1]) ? h : 0), x1: box[2] - (closed(0, box[2]) ? h : 0), y1: box[3] - (closed(1, box[3]) ? h : 0) };
}

/** Jarak antar-lampu & margin satu arah: L = bentang, c = jumlah. Margin/jarak yang diisi menentukan pasangannya. */
export function spread(L: number, c: number, gap?: number, margin?: number): { gap: number; margin: number } {
  // Satu lampu / satu baris: margin = jarak dari kiri atau atas; sisanya otomatis di sisi seberangnya.
  if (c <= 1) return { gap: 0, margin: margin != null && margin >= 0 ? Math.min(margin, L) : L / 2 };
  if (margin != null && margin >= 0) {
    const m = Math.min(margin, L / 2);
    return { gap: (L - 2 * m) / (c - 1), margin: m };
  }
  const g = num(gap) ? Math.min(num(gap), L / (c - 1)) : L / c;
  return { gap: g, margin: (L - g * (c - 1)) / 2 };
}

export interface LampLayout {
  axis: 'X' | 'Y';
  rows: number;
  cols: number;
  gap: number;
  margin: number;
  gap2: number;
  margin2: number;
  /** Titik dunia tiap lampu menurut hitungan otomatis. */
  pts: Pt[];
}

/** Tata letak otomatis satu kelompok (posisi hasil seret tidak dipakai di sini). */
export function lampLayout(g: RabLampGroup, f: LampFrame): LampLayout {
  const n = lampCount(g);
  const [W, H] = [Math.max(0, f.x1 - f.x0), Math.max(0, f.y1 - f.y0)];
  const axis = g.axis ?? (W >= H ? 'X' : 'Y');
  const rows = Math.max(1, Math.min(n, Math.round(num(g.rows)) || 1));
  const cols = Math.ceil(n / rows);
  const [L, D] = axis === 'X' ? [W, H] : [H, W];
  const a = spread(L, cols, g.gap, g.margin);
  const b = spread(D, rows, g.gap2, g.margin2);
  const pts: Pt[] = [];
  for (let k = 0; k < rows; k++) {
    // Sisa lampu dibagi ke baris awal; baris yang kurang tetap di tengah.
    const c = Math.floor(n / rows) + (k < n % rows ? 1 : 0);
    const s0 = (L - (c - 1) * a.gap) / 2;
    for (let i = 0; i < c; i++) {
      const u = cols === 1 ? a.margin : c === 1 ? L / 2 : s0 + i * a.gap;
      const v = b.margin + k * b.gap;
      const q: Pt = axis === 'X' ? [f.x0 + u, f.y0 + v] : [f.x0 + v, f.y0 + u];
      const p = fromFrame(f, q);
      pts.push([r3(p[0]), r3(p[1])]);
    }
  }
  return { axis, rows, cols, gap: a.gap, margin: a.margin, gap2: b.gap, margin2: b.margin, pts };
}

const originOf = (poly: Pt[]): Pt => [Math.min(...poly.map((q) => q[0])), Math.min(...poly.map((q) => q[1]))];

/** Titik dunia satu kelompok lampu (posisi seret bila ada). */
export function lampPts(g: RabLampGroup, poly: Pt[], f: LampFrame): Pt[] {
  if (g.pts?.length === lampCount(g)) {
    const o = originOf(poly);
    return g.pts.map((q) => [r3(o[0] + q[0]), r3(o[1] + q[1])] as Pt);
  }
  return lampLayout(g, f).pts;
}

export const lampRel = (world: Pt[], poly: Pt[]): [number, number][] => {
  const o = originOf(poly);
  return world.map((q) => [r3(q[0] - o[0]), r3(q[1] - o[1])]);
};

/** Update 22 Des malam: daya & temperatur warna bawaan tiap jenis lampu, dan lumen per watt-nya. */
const LAMP_LIGHT: Record<RabLampType, { watt: number; kelvin: number; lm: number }> = {
  DOWNLIGHT_TANAM: { watt: 9, kelvin: 3000, lm: 90 },
  DOWNLIGHT_TEMPEL: { watt: 12, kelvin: 3000, lm: 90 },
  PENDANT: { watt: 12, kelvin: 3000, lm: 90 },
  CHANDELIER: { watt: 36, kelvin: 3000, lm: 90 },
  SOROT: { watt: 7, kelvin: 3000, lm: 90 },
  TL_LED: { watt: 16, kelvin: 6500, lm: 100 },
  TL_FLUO: { watt: 36, kelvin: 6500, lm: 70 },
};
export const KELVIN_MIN = 1000;
export const KELVIN_MAX = 6500;
export const WATT_MAX = 500;
type LightOf = { watt?: number; watt_free?: boolean; kelvin?: number; kelvin_free?: boolean };
/** Watt yang berlaku: universal jenisnya bila lampu tersambung, lalu milik lampu, lalu bawaan jenisnya. */
export const lampWatt = (g: LightOf, type: RabLampType, site: Pick<RabSiteModel, 'universal'>) => Math.min(WATT_MAX, parentWatt(site, g, type) ?? (num(g.watt) || LAMP_LIGHT[type].watt));
/** Kelvin yang berlaku: universal bila lampu tersambung, lalu milik lampu, lalu bawaan jenisnya. */
export const lampKelvin = (g: LightOf, type: RabLampType, site: Pick<RabSiteModel, 'universal'>) =>
  Math.max(KELVIN_MIN, Math.min(KELVIN_MAX, parentKelvin(site, g) ?? (num(g.kelvin) || LAMP_LIGHT[type].kelvin)));
/** Perkiraan terang satu lampu (lumen). */
export const lampLumen = (g: LightOf, type: RabLampType, site: Pick<RabSiteModel, 'universal'>) => Math.round(lampWatt(g, type, site) * LAMP_LIGHT[type].lm);

export const KELVIN_CHIPS = [
  { k: 3000, label: 'Warm White' },
  { k: 4000, label: 'Neutral White' },
  { k: 5000, label: 'Cool White' },
  { k: 6500, label: 'Daylight' },
] as const;

/** Catatan singkat: seberapa kuning / putih cahaya pada satu nilai Kelvin. */
export function kelvinNote(k: number): string {
  if (k < 1800) return 'Jingga kemerahan seperti nyala lilin. Hanya untuk suasana, bukan penerangan utama.';
  if (k < 2600) return 'Kuning pekat seperti bohlam pijar redup. Cocok untuk lampu hias & sudut santai.';
  if (k < 3500) return 'Kuning hangat. Cocok untuk kamar tidur, ruang keluarga, dan ruang makan.';
  if (k < 4600) return 'Putih netral, sedikit kekuningan. Cocok untuk dapur, kamar mandi, dan ruang kerja.';
  if (k < 5800) return 'Putih bersih, hampir tanpa warna kuning. Cocok untuk ruang kerja, garasi, dan toko.';
  return 'Putih terang sedikit kebiruan seperti siang hari. Cocok untuk area kerja, gudang, dan teras.';
}

/** Warna cahaya (sRGB hex) pada satu nilai Kelvin, menurut mata yang sudah beradaptasi (5000 K = putih). */
export function kelvinHex(k: number): string {
  // Pendekatan benda hitam (Tanner Helland), lalu dinormalkan ke 5000 K di ruang linear.
  const rgb = (K: number) => {
    const t = K / 100;
    const c = (v: number) => Math.max(0, Math.min(255, v)) / 255;
    return [
      t <= 66 ? 1 : c(329.7 * (t - 60) ** -0.1332),
      c(t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755),
      t >= 66 ? 1 : t <= 19 ? 0 : c(138.52 * Math.log(t - 10) - 305.04),
    ].map((v) => v ** 2.2);
  };
  const w = rgb(5000);
  const v = rgb(k).map((x, i) => x / w[i]);
  const m = Math.max(...v);
  return `#${v.map((x) => Math.round(255 * (x / m) ** (1 / 2.2)).toString(16).padStart(2, '0')).join('')}`;
}

export interface PlacedLamp {
  watt: number;
  kelvin: number;
  /** Kunci lampu: `<id ruangan>|<id kelompok>#<urutan>`. */
  key: string;
  gid: string;
  i: number;
  type: RabLampType;
  floor: number;
  x: number;
  y: number;
  d: number;
  drop: number;
  roomId: string;
  /** Lampu TL: arah tabung di denah (rad). */
  ang?: number;
  /** Lampu topian: kunci bukaannya (room_id:opening_idx:unit_idx). */
  op?: string;
  /** LED strip: nama & elevasi titik sambungnya. */
  led?: string;
  z?: number;
  /** Di luar ruangan (hasil seret / ruangan mengecil). */
  outside?: boolean;
}

/** Semua lampu satu ruangan (tanpa topian). */
export function roomLamps(site: RabSiteModel, r: RabRoom, rc: Rect): PlacedLamp[] {
  if (!r.lamps?.length) return [];
  const poly = roomPolyOf(r, rc);
  const f = lampFrame(r, poly, drawWallT(site));
  return r.lamps.flatMap((g) => {
    const ang = isTube(g.type) ? f.ang + ((lampLayout(g, f).axis === 'Y') !== !!g.turn ? Math.PI / 2 : 0) : undefined;
    return lampPts(g, poly, f).map((p, i) => ({
      key: `${r.id}|${g.id}#${i}`,
      gid: g.id,
      i,
      type: g.type,
      floor: floorKey(r),
      x: p[0],
      y: p[1],
      d: lampDia(g),
      drop: lampDrop(g),
      watt: lampWatt(g, g.type, site),
      kelvin: lampKelvin(g, g.type, site),
      roomId: r.id,
      ...(ang != null ? { ang } : {}),
      ...(pointInPoly(poly, p[0], p[1]) ? {} : { outside: true }),
    }));
  });
}

export const topianLampKey = (o: Pick<PlacedOpening, 'room_id' | 'opening_idx' | 'unit_idx'>) => `${o.room_id}:${o.opening_idx}:${o.unit_idx}`;

/** Lampu tempel di bawah topian satu bukaan: berjajar sepanjang topian; margin X/Y kosong = di tengah. */
export function topianLamps(site: RabSiteModel, o: PlacedOpening, pos: Map<string, Rect>): PlacedLamp[] {
  const L = o.topian?.lamp;
  const g = L ? topianGeom(site, o, pos) : null;
  const r = site.rooms.find((x) => x.id === o.room_id);
  if (!L || !g || !r) return [];
  const n = lampCount(L);
  const s = spread(g.len, n, L.gap, L.margin);
  const manual = L.pts?.length === n ? L.pts : null;
  return Array.from({ length: n }, (_, i) => {
    const [t, d0] = manual ? manual[i] : [n === 1 ? Math.min(g.len, L.margin ?? g.len / 2) : s.margin + i * s.gap, Math.min(g.depth, L.margin2 ?? g.depth / 2)];
    // Bentuk bebas: lampu yang jatuh di luar pelat ditarik ke arah dinding sampai masuk.
    let d = d0;
    while (g.custom && d > 0.03 && !pointInPoly(g.pts, g.o[0] + g.u[0] * t + g.n[0] * d, g.o[1] + g.u[1] * t + g.n[1] * d)) d *= 0.85;
    return {
      key: `${r.id}|${L.id}#${i}`,
      gid: L.id,
      i,
      type: 'DOWNLIGHT_TEMPEL' as const,
      floor: floorKey(r),
      x: r3(g.o[0] + g.u[0] * t + g.n[0] * d),
      y: r3(g.o[1] + g.u[1] * t + g.n[1] * d),
      d: num(L.d) || LAMP_META.DOWNLIGHT_TEMPEL.d,
      drop: 0,
      watt: lampWatt(L, 'DOWNLIGHT_TEMPEL', site),
      kelvin: lampKelvin(L, 'DOWNLIGHT_TEMPEL', site),
      roomId: r.id,
      op: topianLampKey(o),
    };
  });
}

/** Semua lampu satu lantai (atau semua lantai), termasuk topian. */
export function allLamps(site: RabSiteModel, floor?: number, pos: Map<string, Rect> = layoutSite(site), ops?: PlacedOpening[]): PlacedLamp[] {
  const rooms = site.rooms.filter((r) => floor == null || floorKey(r) === floor);
  const ids = new Set(rooms.map((r) => r.id));
  const list = rooms.flatMap((r) => {
    const rc = pos.get(r.id);
    return rc ? roomLamps(site, r, rc) : [];
  });
  const hasTop = rooms.some((r) => r.openings?.some((o) => o.placements?.some((p) => p?.topian?.lamp)));
  return hasTop ? [...list, ...(ops ?? placeOpenings(site, pos)).filter((o) => ids.has(o.room_id)).flatMap((o) => topianLamps(site, o, pos))] : list;
}

/** Elevasi titik pasang lampu ruangan (m): bawah plafon; tanpa Ceiling Clearance = bawah dak (atau bawah balok bila tanpa dak). */
export function lampMountZ(site: RabSiteModel, r: RabRoom, base: Map<number, number>, at?: { poly: Pt[]; x: number; y: number }): number {
  const top = ceilingTopZ(site, r, base);
  const c = ceilingClear(site, r);
  // Plafon bertingkat: lampu menempel di level yang ada di atasnya.
  const drop = at ? ceilDropAt(site, r, at.poly, at.x, at.y) : null;
  if (drop != null) return top - c - drop;
  if (c > 0) return top - c;
  // Clearance 0 di bawah void rooftop: plafonnya tepat di bawah balok induk.
  if (at && roofCaps(site, floorKey(r)).some((v) => pointInPoly(v, at.x, at.y))) return top - CAP_GAP;
  const upper = !r.area && floorsOf(site).some((f) => f > floorKey(r));
  return upper ? top + beamDimsAt(site, floorKey(r)).h : top;
}

/** Titik pasang satu lampu: seperti lampMountZ, tetapi di bawah tangga menempel di bidang bawah tangganya. */
export function lampZAt(site: RabSiteModel, r: RabRoom, base: Map<number, number>, pos: Map<string, Rect>, at: { poly: Pt[]; x: number; y: number }): number {
  const z = lampMountZ(site, r, base, at);
  const under = underStair(site, floorKey(r), pos, base)?.at([at.x, at.y], r.id);
  return under != null ? Math.min(z, under) : z;
}

/** Simbol denah satu lampu. */
export function lampSymbol(l: Pick<PlacedLamp, 'x' | 'y' | 'type' | 'd' | 'ang'>): Prim[] {
  const { x, y } = l;
  const A = (r: number): Prim => ({ k: 'A', layer: 'LISTRIK', cx: r3(x), cy: r3(y), r: r3(r), a0: 0, a1: 359.9 });
  const S = (x1: number, y1: number, x2: number, y2: number): Prim => ({ k: 'L', layer: 'LISTRIK', x1: r3(x + x1), y1: r3(y + y1), x2: r3(x + x2), y2: r3(y + y2), w: 0.7 });
  const spokes = (n: number, a: number, b: number, off = 0) =>
    Array.from({ length: n }, (_, i) => {
      const t = off + (i * 2 * Math.PI) / n;
      return S(Math.cos(t) * a, Math.sin(t) * a, Math.cos(t) * b, Math.sin(t) * b);
    });
  switch (l.type) {
    case 'DOWNLIGHT_TANAM':
      return [A(0.1), A(0.05), ...spokes(4, 0.1, 0.15)];
    case 'DOWNLIGHT_TEMPEL': {
      const h = 0.11;
      return [S(-h, -h, h, -h), S(h, -h, h, h), S(h, h, -h, h), S(-h, h, -h, -h), A(0.07)];
    }
    case 'PENDANT': {
      const R = Math.max(0.12, l.d / 2);
      return [A(R), A(0.03), ...spokes(4, 0.03, R, Math.PI / 4)];
    }
    case 'CHANDELIER': {
      const R = Math.max(0.2, l.d / 2);
      return [A(R * 0.35), ...spokes(6, R * 0.35, R * 0.82), ...Array.from({ length: 6 }, (_, i): Prim => ({ k: 'A', layer: 'LISTRIK', cx: r3(x + Math.cos((i * Math.PI) / 3) * R), cy: r3(y + Math.sin((i * Math.PI) / 3) * R), r: r3(R * 0.18), a0: 0, a1: 359.9 }))];
    }
    case 'TL_LED':
    case 'TL_FLUO': {
      const [c, s] = [Math.cos(l.ang ?? 0), Math.sin(l.ang ?? 0)];
      const T = (a: number, b: number, e: number, g: number) => S(a * c - b * s, a * s + b * c, e * c - g * s, e * s + g * c);
      const [h, w] = [l.d / 2, l.type === 'TL_LED' ? 0.04 : 0.065];
      const box = [T(-h, -w, h, -w), T(h, -w, h, w), T(h, w, -h, w), T(-h, w, -h, -w)];
      return l.type === 'TL_LED' ? [...box, T(-h, 0, h, 0)] : [...box, T(-h + 0.05, -0.02, h - 0.05, -0.02), T(-h + 0.05, 0.02, h - 0.05, 0.02), T(-h + 0.05, -w, -h + 0.05, w), T(h - 0.05, -w, h - 0.05, w)];
    }
    default:
      return [A(0.06), S(0.06, -0.03, 0.2, -0.1), S(0.06, 0.03, 0.2, 0.1), S(0.2, -0.1, 0.2, 0.1)];
  }
}

export function lampPrims(site: RabSiteModel, rooms: RabRoom[], ops: PlacedOpening[], pos: Map<string, Rect>): Prim[] {
  const list = [
    ...rooms.flatMap((r) => {
      const rc = pos.get(r.id);
      return rc ? roomLamps(site, r, rc) : [];
    }),
    ...ops.filter((o) => o.topian?.lamp).flatMap((o) => topianLamps(site, o, pos)),
  ];
  return list.flatMap(lampSymbol);
}

/** Jumlah lampu tergambar per jenis & ruangan mana saja yang sudah punya lampu. */
export function lampTotals(site: Pick<RabSiteModel, 'universal'>, list: RabRoom[]): { n: number; byType: Map<RabLampType, number>; /** Jumlah lampu per watt, tiap jenis. */ watts: Map<RabLampType, Map<number, number>>; rooms: Set<string>; topian: number } {
  const byType = new Map<RabLampType, number>();
  const watts = new Map<RabLampType, Map<number, number>>();
  const rooms = new Set<string>();
  let n = 0;
  let topian = 0;
  const add = (t: RabLampType, c: number, g: LightOf) => {
    const w = watts.get(t) ?? new Map<number, number>();
    watts.set(t, w.set(lampWatt(g, t, site), (w.get(lampWatt(g, t, site)) || 0) + c));
    byType.set(t, (byType.get(t) || 0) + c);
    n += c;
  };
  for (const r of list) {
    for (const g of r.lamps || []) {
      add(g.type, lampCount(g), g);
      rooms.add(r.id);
    }
    r.openings?.forEach((o) =>
      o.placements?.slice(0, o.count).forEach((p) => {
        if (p?.topian?.lamp && Number(p.topian.depth) > 0 && !p.topian.box?.off?.includes('T') && r.sides[o.side ?? 0] === 'LUAR') {
          const c = lampCount(p.topian.lamp);
          add('DOWNLIGHT_TEMPEL', c, p.topian.lamp);
          topian += c;
        }
      }),
    );
  }
  return { n, byType, watts, rooms, topian };
}
