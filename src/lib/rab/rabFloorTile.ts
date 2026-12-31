/**
 * Batch 22: keramik per ruangan — ukuran, warna, pola & arah, dipakai bersama oleh tekstur 3D dan RAB.
 *
 * - Keramik ruangan = RabRoom.floor_tile, selain itu RabSiteModel.floor_tile ("keramik rumah"). Selama keduanya kosong,
 *   proyek memakai perilaku lama (satu baris 60x60, tekstur bawaan).
 * - Jumlah keping dihitung dari susunan sebenarnya: kisi keramik mulai dari pojok pertama ruangan, bagian dalam dinding.
 *   Keping utuh + potongan > ½ keping = 1 keping; dua potongan ≤ ½ keping diambil dari 1 keping.
 * - Volume pekerjaan RAB tetap m²; dus dan sisa potongan ditulis di penjelasan baris & Kebutuhan Material.
 */
import type { RabFloorTile, RabRoom, RabSiteModel, RabTileKind, RabTileSurface } from '@/types/rab';
import { normalizeWorkName } from './rabCalc';
import { hasPoly, polyArea, type Pt } from './rabGeom';
import { floorKey, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { isRooftopRoom } from './rabRooftopIds';
import { isGrossDims, wallTOf } from './rabWallDefaults';

export const TILE_KIND_LABEL: Record<RabTileKind, string> = { KERAMIK: 'Keramik', GRANIT: 'Granit', MARMER: 'Marmer', TERASO: 'Teraso', TEGEL: 'Tegel', BATU_ALAM: 'Batu alam', VINYL: 'Vinyl', PARKET: 'Parket' };
/** Warna bawaan bahan yang tidak berwarna krem. */
const KIND_COLOR: Partial<Record<RabTileKind, string>> = { MARMER: '#eceae6', TERASO: '#d3cec5', TEGEL: '#a9a49a', BATU_ALAM: '#8c8a84', VINYL: '#b48a60', PARKET: '#a87445' };
/** Kekasaran permukaan di Realistis / Super Realistis (0 = cermin). */
export const TILE_ROUGH: Record<RabTileKind, number> = { KERAMIK: 0.22, GRANIT: 0.12, MARMER: 0.12, TERASO: 0.28, TEGEL: 0.5, BATU_ALAM: 0.85, VINYL: 0.5, PARKET: 0.42 };
/** 31 Des: permukaan pilihan menggantikan kekasaran bawaan bahannya. */
export const TILE_SURFACE: Record<RabTileSurface, { label: string; hint: string; rough: number }> = {
  GLOSSY: { label: 'Glossy', hint: 'Mengilap, memantulkan lampu dan jendela', rough: 0.08 },
  SATIN: { label: 'Satin', hint: 'Pantulan lembut', rough: 0.36 },
  MATT: { label: 'Matt', hint: 'Tidak memantul', rough: 0.78 },
  TIMBUL: { label: 'Timbul', hint: 'Matt bertekstur, bagian gelap motif jadi cekungan', rough: 0.62 },
};
export const tileRough = (t: Pick<RabFloorTile, 'kind' | 'surface'>) => (t.surface ? TILE_SURFACE[t.surface].rough : TILE_ROUGH[t.kind]);

export interface TileMotif {
  id: string;
  name: string;
  look: RabTileKind;
  color: string;
  surface: RabTileSurface;
}
/** Motif bawaan sistem: hanya tampilan, bahan dan ukuran keping tetap pilihan pengguna. */
export const TILE_MOTIFS: TileMotif[] = [
  { id: 'putih', name: 'Putih polos', look: 'KERAMIK', color: '#f3f2ee', surface: 'GLOSSY' },
  { id: 'krem', name: 'Krem polos', look: 'KERAMIK', color: '#e4d9c3', surface: 'SATIN' },
  { id: 'abu', name: 'Abu polos', look: 'KERAMIK', color: '#a9abad', surface: 'MATT' },
  { id: 'hitam', name: 'Granit hitam', look: 'GRANIT', color: '#2d2d30', surface: 'GLOSSY' },
  { id: 'marmer-putih', name: 'Marmer putih', look: 'MARMER', color: '#eceae6', surface: 'GLOSSY' },
  { id: 'marmer-krem', name: 'Marmer krem', look: 'MARMER', color: '#dccdb2', surface: 'GLOSSY' },
  { id: 'marmer-abu', name: 'Marmer abu', look: 'MARMER', color: '#b3b1ae', surface: 'SATIN' },
  { id: 'teraso-putih', name: 'Teraso putih', look: 'TERASO', color: '#dcd8d0', surface: 'SATIN' },
  { id: 'teraso-abu', name: 'Teraso abu', look: 'TERASO', color: '#9c9a96', surface: 'SATIN' },
  { id: 'oak', name: 'Kayu oak', look: 'PARKET', color: '#c49a6c', surface: 'SATIN' },
  { id: 'jati', name: 'Kayu jati', look: 'PARKET', color: '#8a5a34', surface: 'SATIN' },
  { id: 'andesit', name: 'Batu andesit', look: 'BATU_ALAM', color: '#5d5f62', surface: 'TIMBUL' },
  { id: 'palimanan', name: 'Batu palimanan', look: 'BATU_ALAM', color: '#d6c096', surface: 'TIMBUL' },
];
export const motifOf = (t: Pick<RabFloorTile, 'motif'>) => TILE_MOTIFS.find((m) => m.id === t.motif);
/** Motif = tampilan; ukuran, bahan, pola pasang & isi dus tidak berubah. */
export function withMotif<T extends RabFloorTile>(t: T, m: TileMotif): T {
  const { design_id, name, ...rest } = t;
  // Nama produk dari Master Spesifikasi tetap; nama gambar upload ikut lepas bersama gambarnya.
  return { ...rest, ...(name && !design_id ? { name } : {}), motif: m.id, look: m.look, color: m.color, surface: m.surface } as T;
}
/** Gambar upload = tampilan + ukuran, bahan & isi dus yang diisi saat upload. */
export function withDesign<T extends RabFloorTile>(t: T, d: RabFloorTile): T {
  const { motif: _m, look: _l, color: _c, surface: _s, spec_id: _p, pack: _k, name: _n, ...rest } = t;
  return { ...rest, ...d } as T;
}

const KIND_RE: [RabTileKind, RegExp][] = [['KERAMIK', /keramik/], ['MARMER', /marmer|marble/], ['TERASO', /teraso|terrazzo/], ['TEGEL', /tegel/], ['BATU_ALAM', /batu alam/], ['VINYL', /vinyl/], ['PARKET', /parket|parquet/], ['GRANIT', /granit|homogen|porcelain/]];
/** Bahan yang disebut di nama produk atau uraian; null = bukan penutup lantai. */
export const tileKindIn = (name: string): RabTileKind | null => KIND_RE.find(([, re]) => re.test(name.toLowerCase()))?.[0] ?? null;
export const TILE_PATTERN_LABEL: Record<NonNullable<RabFloorTile['pattern']>, string> = { LURUS: 'Lurus', DIAGONAL: 'Diagonal 45°', BATA: 'Susun bata (geser ½)' };
export const TILE_COLOR = '#e4ded2';
/** Cadangan pecah (%) di atas jumlah keping hasil susunan. */
export const TILE_SPARE = 3;

/** Isi per dus = kemasan yang umum di pasaran; bisa diubah per ruangan. */
export const TILE_PRESETS: RabFloorTile[] = [
  { kind: 'KERAMIK', p_cm: 30, l_cm: 30, pack: 11 },
  { kind: 'KERAMIK', p_cm: 40, l_cm: 40, pack: 6 },
  { kind: 'KERAMIK', p_cm: 60, l_cm: 60, pack: 4 },
  { kind: 'KERAMIK', p_cm: 80, l_cm: 80, pack: 3 },
  { kind: 'KERAMIK', p_cm: 100, l_cm: 100, pack: 2 },
  { kind: 'GRANIT', p_cm: 60, l_cm: 60, pack: 4 },
  { kind: 'GRANIT', p_cm: 60, l_cm: 120, pack: 2 },
  { kind: 'GRANIT', p_cm: 80, l_cm: 80, pack: 3 },
  { kind: 'GRANIT', p_cm: 100, l_cm: 100, pack: 2 },
];
/** Lantai tanpa pengaturan sendiri di proyek yang sudah memakai keramik per ruangan. */
export const FALLBACK_TILE: RabFloorTile = { kind: 'KERAMIK', p_cm: 60, l_cm: 60, pack: 4 };

const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });
/** Ukuran selalu ditulis kecil × besar supaya 60x120 dan 120x60 satu baris. */
export const tileDims = (t: Pick<RabFloorTile, 'p_cm' | 'l_cm'>): [number, number] => {
  const a = Math.max(5, num(t.p_cm) || 60);
  const b = Math.max(5, num(t.l_cm) || 60);
  return a <= b ? [a, b] : [b, a];
};
export const tileSizeText = (t: Pick<RabFloorTile, 'p_cm' | 'l_cm'>, sep = 'x') => tileDims(t).map(f2).join(sep);
export const tileLabel = (t: RabFloorTile) => `${t.name || TILE_KIND_LABEL[t.kind]} ${t.name && /\d\s*[x×]\s*\d/.test(t.name) ? '' : tileSizeText(t, '×')}`.trim();
/** Uraian baris RAB, mis. "Pasang granit lantai 60x120". */
export const tileRowName = (t: RabFloorTile) => `Pasang ${TILE_KIND_LABEL[t.kind].toLowerCase()} lantai ${tileSizeText(t)}`;
const rowKey = (t: RabFloorTile) => `${t.kind}|${tileSizeText(t)}`;

/** Barang yang sama di toko: bahan, ukuran, motif/warna, permukaan & isi dus sama. */
export const tileProductKey = (t: RabFloorTile) => `${rowKey(t)}|${tileColor(t)}|${t.design_id || t.spec_id || t.name || ''}|${num(t.pack)}${t.motif || t.surface ? `|${t.motif || ''}|${t.surface || ''}` : ''}`;

/** Proyek memakai keramik per ruangan? */
export const hasFloorTiles = (site: Pick<RabSiteModel, 'floor_tile' | 'rooms' | 'calc_area_rooms'>) => !!site.floor_tile || site.rooms.some((r) => !!r.floor_tile) || !!site.calc_area_rooms?.some((r) => !!r.floor_tile);

/** Ruangan yang lantainya dipasangi keramik (bukan dak Rooftop). Area hanya bila keramiknya dipilih di Area itu sendiri. */
export const tileRoom = (site: RabSiteModel, r: RabRoom) => (!r.area || !!r.floor_tile) && !isRooftopRoom(site, r);
/** Area berkeramik sendiri; di pandangan hitungan (calcView) Area sudah dikeluarkan dari daftar ruangan. */
export const tiledAreas = (site: RabSiteModel): RabRoom[] => {
  const extra = (site.calc_area_rooms || []).filter((r) => r.floor_tile);
  return extra.length ? extra.filter((r) => !site.rooms.some((x) => x.id === r.id)) : [];
};

/** Keramik yang diatur untuk ruangan ini; null = belum diatur (3D memakai tekstur bawaan). */
export function roomTile(site: RabSiteModel, r: RabRoom): RabFloorTile | null {
  return tileRoom(site, r) ? r.floor_tile || site.floor_tile || null : null;
}
/** Keramik ruangan untuk hitungan (belum diatur = 60×60). */
const countedTile = (site: RabSiteModel, r: RabRoom) => roomTile(site, r) || FALLBACK_TILE;

/** Ukuran & jenis yang disebut di uraian baris lembar. */
export function tileInName(name: string, wall = false): { size: string; kind: RabTileKind | null } | null {
  const t = normalizeWorkName(name);
  const kind = tileKindIn(t);
  if (!kind || /(plint|trap|tangga)/.test(t) || /dinding/.test(t) !== wall) return null;
  const m = /(\d{1,3}(?:[.,]\d+)?)\s*(?:cm)?\s*[x×]\s*(\d{1,3}(?:[.,]\d+)?)/i.exec(name);
  if (!m) return null;
  const [p_cm, l_cm] = [m[1], m[2]].map((v) => Number(v.replace(',', '.')));
  if (!(p_cm >= 5 && l_cm >= 5)) return null;
  return { size: tileSizeText({ p_cm, l_cm }), kind };
}

/**
 * Ruangan yang dimaksud satu baris lantai: hanya yang ukuran & jenis keramiknya sama dengan uraian.
 * Baris tanpa ukuran, atau proyek tanpa keramik per ruangan, tetap menghitung semuanya (null).
 */
export function tileRoomFilter(site: RabSiteModel, workName: string): ((r: RabRoom) => boolean) | null {
  if (!hasFloorTiles(site)) return null;
  const q = tileInName(workName);
  if (!q) return null;
  return (r) => {
    const t = countedTile(site, r);
    return tileSizeText(t) === q.size && (!q.kind || t.kind === q.kind);
  };
}

export interface TileFrame {
  /** Titik awal kisi & arah sisi panjang keramik (rad, koordinat denah). */
  o: Pt;
  ang: number;
}

/** Kisi keramik: mulai dari pojok dalam pertama ruangan, sejajar sisi pertamanya. */
export function tileFrame(site: RabSiteModel, r: RabRoom, t: RabFloorTile, poly: Pt[]): TileFrame {
  const inner = innerPoly(site, r, poly);
  const [A, B] = [inner[0], inner[1]];
  const ang = Math.atan2(B[1] - A[1], B[0] - A[0]) + (t.turn ? Math.PI / 2 : 0) + (t.pattern === 'DIAGONAL' ? Math.PI / 4 : 0);
  return { o: A, ang };
}

/** Bagian dalam dinding: ukuran gross dikurangi tebal dinding tiap sisi (sama dengan luas lantai RAB). */
function innerPoly(site: RabSiteModel, r: RabRoom, poly: Pt[]): Pt[] {
  if (!isGrossDims(site) || hasPoly(r) || poly.length !== 4) return poly;
  const t = wallTOf(site);
  const [A, B, , D] = poly;
  const [w, h] = [Math.hypot(B[0] - A[0], B[1] - A[1]), Math.hypot(D[0] - A[0], D[1] - A[1])];
  if (w <= 2 * t || h <= 2 * t) return poly;
  const u: Pt = [(B[0] - A[0]) / w, (B[1] - A[1]) / w];
  const v: Pt = [(D[0] - A[0]) / h, (D[1] - A[1]) / h];
  const at = (a: number, b: number): Pt => [A[0] + u[0] * a + v[0] * b, A[1] + u[1] * a + v[1] * b];
  return [at(t, t), at(w - t, t), at(w - t, h - t), at(t, h - t)];
}

/** Potong poligon dengan rentang [lo, hi] pada satu sumbu. */
function clipBand(poly: Pt[], axis: 0 | 1, lo: number, hi: number): Pt[] {
  const half = (src: Pt[], f: (q: Pt) => number) => {
    const out: Pt[] = [];
    src.forEach((P, i) => {
      const Q = src[(i + 1) % src.length];
      const [a, b] = [f(P), f(Q)];
      if (a >= 0) out.push(P);
      if ((a >= 0) !== (b >= 0)) {
        const k = a / (a - b);
        out.push([P[0] + (Q[0] - P[0]) * k, P[1] + (Q[1] - P[1]) * k]);
      }
    });
    return out;
  };
  return half(half(poly, (q) => q[axis] - lo), (q) => hi - q[axis]);
}
const areaOf = (p: Pt[]) => (p.length < 3 ? 0 : Math.abs(polyArea(p)));

export interface TileCount {
  /** Luas lantai (m²) seperti di RAB. */
  m2: number;
  full: number;
  cut: number;
  /** Keping terpakai (utuh + yang dipotong). */
  pcs: number;
  /** Sisa potongan terbuang (m²). */
  scrap: number;
}

/** Hitung keping satu ruangan dari susunannya. `m2` = luas lantai RAB (dipakai menyamakan luas miring & objek yang menimpa). */
export function countTiles(site: RabSiteModel, r: RabRoom, t: RabFloorTile, rc: Rect | undefined, m2: number): TileCount {
  const [s, l] = tileDims(t).map((v) => v / 100);
  const one = s * l;
  if (!(m2 > 0)) return { m2: 0, full: 0, cut: 0, pcs: 0, scrap: 0 };
  const poly = rc ? roomPolyOf(r, rc) : [];
  const inner = poly.length >= 3 ? innerPoly(site, r, poly) : poly;
  if (inner.length < 3) {
    const pcs = Math.ceil(m2 / one - 1e-9);
    return { m2, full: pcs, cut: 0, pcs, scrap: Math.max(0, pcs * one - m2) };
  }
  const { o, ang } = tileFrame(site, r, t, poly);
  const [c, si] = [Math.cos(ang), Math.sin(ang)];
  // Sumbu lokal: x = sisi panjang keping, y = sisi pendek.
  const loc = (q: Pt): Pt => [(q[0] - o[0]) * c + (q[1] - o[1]) * si, -(q[0] - o[0]) * si + (q[1] - o[1]) * c];
  const P = inner.map(loc);
  const holes = (r.voids || []).filter((v) => v.pts.length >= 3).map((v) => v.pts.map((q) => loc([rc!.x + q.x, rc!.y + q.y])));
  const ys = P.map((q) => q[1]);
  let [full, small, big, sum] = [0, 0, 0, 0];
  for (let j = Math.floor(Math.min(...ys) / s + 1e-6); j * s < Math.max(...ys) - 1e-6; j++) {
    const row = clipBand(P, 1, j * s, (j + 1) * s);
    if (areaOf(row) < 1e-6) continue;
    const hs = holes.map((h) => clipBand(h, 1, j * s, (j + 1) * s)).filter((h) => areaOf(h) > 1e-6);
    const off = t.pattern === 'BATA' && j % 2 !== 0 ? l / 2 : 0;
    const xs = row.map((q) => q[0]);
    for (let i = Math.floor((Math.min(...xs) - off) / l + 1e-6); i * l + off < Math.max(...xs) - 1e-6; i++) {
      const x = i * l + off;
      const a = areaOf(clipBand(row, 0, x, x + l)) - hs.reduce((k, h) => k + areaOf(clipBand(h, 0, x, x + l)), 0);
      const k = a / one;
      if (k < 0.002) continue;
      sum += a;
      if (k > 0.998) full++;
      else if (k > 0.5 + 1e-6) big++;
      else small++;
    }
  }
  // Lantai miring / tertimpa objek: luas RAB berbeda dari luas denah.
  const ratio = sum > 0 ? m2 / sum : 1;
  const adj = Math.abs(ratio - 1) > 0.005 ? ratio : 1;
  const pcs = Math.ceil((full + big + Math.ceil(small / 2)) * adj - 1e-9);
  const fullN = Math.min(pcs, Math.round(full * adj));
  return { m2, full: fullN, cut: Math.round((big + small) * adj), pcs, scrap: Math.max(0, pcs * one - m2) };
}

/** Satu produk yang dibeli (jenis, ukuran, warna, merek sama = dus yang sama). */
export interface TileProduct {
  key: string;
  tile: RabFloorTile;
  rooms: { id: string; name: string; floor: number; n: number; c: TileCount }[];
  m2: number;
  pcs: number;
  cut: number;
  scrap: number;
  /** Keping dibeli termasuk cadangan. */
  buy: number;
  dus: number | null;
}

export const tileSpare = (site: Pick<RabSiteModel, 'floor_tile_spare'>) => (site.floor_tile_spare != null && Number(site.floor_tile_spare) >= 0 ? Number(site.floor_tile_spare) : TILE_SPARE);
export const tileColor = (t: RabFloorTile) => (t.color || KIND_COLOR[t.kind] || TILE_COLOR).toLowerCase();
/** Warna yang ditulis di daftar belanja; keramik bergambar disebut dengan nama desainnya. */
export const tileColorText = (t: RabFloorTile) => (t.design_id ? '' : motifOf(t) && motifOf(t)!.color === t.color ? `motif ${motifOf(t)!.name.toLowerCase()}` : tileColor(t).toUpperCase());

/** `floorM2` = luas lantai satu ruangan (roomQty.LANTAI), `units` = jumlah unit kembarnya. */
export function tileProducts(site: RabSiteModel, floorM2: (r: RabRoom) => number, units: (r: RabRoom) => number = () => 1, mult = 1): TileProduct[] {
  if (!hasFloorTiles(site)) return [];
  const areas = tiledAreas(site);
  const all = areas.length ? [...site.rooms, ...areas] : site.rooms;
  const pos = layoutSite(areas.length ? { ...site, rooms: all } : site);
  const map = new Map<string, TileProduct>();
  for (const r of all) {
    if (!tileRoom(site, r)) continue;
    const m2 = floorM2(r);
    const n = units(r) * mult;
    if (!(m2 > 0 && n > 0)) continue;
    const t = countedTile(site, r);
    const c = countTiles(site, r, t, pos.get(r.id), m2);
    const key = tileProductKey(t);
    let p = map.get(key);
    if (!p) map.set(key, (p = { key, tile: t, rooms: [], m2: 0, pcs: 0, cut: 0, scrap: 0, buy: 0, dus: null }));
    p.rooms.push({ id: r.id, name: r.name, floor: floorKey(r), n, c });
    p.m2 += c.m2 * n;
    p.pcs += c.pcs * n;
    p.cut += c.cut * n;
    p.scrap += c.scrap * n;
  }
  const spare = 1 + tileSpare(site) / 100;
  for (const p of map.values()) {
    p.buy = Math.ceil(p.pcs * spare - 1e-9);
    p.dus = num(p.tile.pack) ? Math.ceil(p.buy / num(p.tile.pack) - 1e-9) : null;
  }
  return [...map.values()].sort((a, b) => b.m2 - a.m2);
}

/** Produk dikelompokkan per baris RAB (jenis + ukuran). */
export function tileRows(products: TileProduct[]): { name: string; products: TileProduct[] }[] {
  const by = new Map<string, TileProduct[]>();
  for (const p of products) by.set(tileRowName(p.tile), [...(by.get(tileRowName(p.tile)) || []), p]);
  return [...by].map(([name, list]) => ({ name, products: list }));
}

export const tileBuyText = (p: TileProduct) => (p.dus != null ? `${f2(p.dus)} dus` : `${f2(p.buy)} keping`);
/** Penjelasan pembelian, mis. "Keramik 40×40 #E4DED2: 164 keping (18 dipotong) + cadangan 3% = 169 keping ÷ 6 = 29 dus, sisa potongan 0,82 m²". */
export function tileDetail(site: RabSiteModel, p: TileProduct): string {
  const pack = num(p.tile.pack);
  return `${`${tileLabel(p.tile)} ${tileColorText(p.tile)}`.trim()}: ${f2(p.pcs)} keping (${f2(p.cut)} dipotong) + cadangan ${f2(tileSpare(site))}% = ${f2(p.buy)} keping${pack ? ` ÷ ${f2(pack)} per dus = ${f2(p.dus!)} dus` : ''}, sisa potongan ${f2(p.scrap)} m²`;
}

/** Kunci sinkron baris RAB; keramik 60x60 memakai kunci lama supaya lembar yang sudah ada tetap tersambung. */
export const tileRef = (name: string) => (name === 'Pasang keramik lantai 60x60' ? 'LANTAI|pasang keramik lantai' : `LANTAI|${name.toLowerCase()}`);
const FLOOR_REF = /^LANTAI\|pasang (keramik|granit|marmer|teraso|tegel|batu alam|vinyl|parket) lantai( [\d.,]+x[\d.,]+)?$/;
/** 31 Des: baris keramik dinding; bentuk lamanya "… dinding kamar mandi" (25x40) tetap dikenali. */
const WALL_REF = /^DINDING\|pasang (keramik|granit|marmer|teraso|tegel|batu alam|vinyl|parket) dinding( kamar mandi| [\d.,]+x[\d.,]+)$/;
export const isWallTileRef = (ref?: string | null) => WALL_REF.test(ref || '');
export const isTileRef = (ref?: string | null) => FLOOR_REF.test(ref || '') || isWallTileRef(ref);

type SyncRow = { ref?: string; name?: string; unit?: string; volume: number; explain?: string; price?: number };
/**
 * Selisih baris keramik lembar dengan denah: `add` = ukuran baru yang belum ada di lembar, `gone` = kunci ukuran yang tidak
 * dipakai lagi (volumenya jadi 0). Kosong bila lembar belum pernah menerima baris keramik dari Saran RAB.
 */
export function tileSync(sheetRefs: (string | null | undefined)[], sections: { rows: SyncRow[] }[]): { add: SyncRow[]; gone: Set<string> } {
  const out: { add: SyncRow[]; gone: Set<string> } = { add: [], gone: new Set() };
  // Lantai & dinding diperiksa terpisah: lembar tanpa baris keramik dinding tidak tiba-tiba mendapatkannya dari sini.
  for (const re of [FLOOR_REF, WALL_REF]) {
    const have = new Set(sheetRefs.filter((k): k is string => re.test(k || '')));
    const want = sections.flatMap((s) => s.rows).filter((r) => re.test(r.ref || ''));
    if (!have.size || !want.length) continue;
    out.add.push(...want.filter((r) => !have.has(r.ref!)));
    for (const k of have) if (!want.some((r) => r.ref === k)) out.gone.add(k);
  }
  return out;
}

/** Harga keramik beda ukuran atau beda bahan tidak saling meniru. */
export function sameTile(a: string, b: string): boolean {
  return [false, true].every((wall) => {
    const x = tileInName(a, wall);
    const y = tileInName(b, wall);
    return !x || !y || (x.size === y.size && x.kind === y.kind);
  });
}
