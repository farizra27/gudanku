/**
 * 31 Des: keramik dinding.
 *
 * - Induk = RabSiteModel.wall_tile, berlaku untuk semua kamar mandi. Kamar mandi yang diputus memakai RabRoom.wall_tile
 *   (atau wall_tile_off = tanpa keramik dinding). Ruangan lain, mis. dapur, hanya bila wall_tile diisi di ruangan itu.
 * - Belum diatur sama sekali = hitungan lama: keramik 25x40 setinggi 1,8 m di kamar mandi, dan tidak digambar di 3D.
 * - Luas = keliling dinding × tinggi (sama dengan rumus lama, bukaan pintu tidak dikurangi).
 * - Panel 3D dibuat dari dinding yang sudah dipotong bukaan, jadi pintu, jendela & niche tetap terlihat.
 */
import type { RabRoom, RabSiteModel, RabWallTile } from '@/types/rab';
import { TILE_KIND_LABEL, tileBuyText, tileColor, tileColorText, tileDims, tileLabel, tileProductKey, tileSizeText, tileSpare, type TileProduct } from './rabFloorTile';
import type { Pt } from './rabGeom';
import { pointInPoly } from './rabGeom';
import { isWetRoom } from './rabPlint';
import { isRooftopRoom } from './rabRooftopIds';
import { floorKey, roomPolyOf, type Rect } from './rabPlan';
import type { Item3 } from './rab3d';

/** Tinggi pasang bawaan (m). */
export const WALL_TILE_H = 1.8;
export const [WALL_TILE_MIN, WALL_TILE_MAX] = [0.1, 6];
/** Hitungan lama, juga nilai awal saat keramik dinding pertama kali diatur. */
export const FALLBACK_WALL: RabWallTile = { kind: 'KERAMIK', p_cm: 25, l_cm: 40, h: WALL_TILE_H, turn: true };
const LEGACY_ROW = 'Pasang keramik dinding kamar mandi 25x40 (t=1,8m)';

const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });
type WallSite = Pick<RabSiteModel, 'wall_tile' | 'rooms'>;

export const wallTileH = (t: Pick<RabWallTile, 'h'>) => Math.min(WALL_TILE_MAX, Math.max(WALL_TILE_MIN, Number(t.h) > 0 ? Number(t.h) : WALL_TILE_H));
/** Ruangan yang ikut induk keramik dinding. */
export const wallTileWet = (r: RabRoom) => isWetRoom(r.name);
export const hasWallTiles = (site: WallSite) => !!site.wall_tile || site.rooms.some((r) => !!r.wall_tile || !!r.wall_tile_off);
/** Diputus dari induk (punya keramik sendiri atau sengaja tanpa). */
export const wallTileFree = (r: RabRoom) => !!r.wall_tile || !!r.wall_tile_off;

/** Keramik dinding yang diatur untuk ruangan ini; null = tidak diatur atau tanpa keramik dinding. */
export function roomWallTile(site: WallSite, r: RabRoom): RabWallTile | null {
  if (r.wall_tile_off) return null;
  return r.wall_tile || (wallTileWet(r) ? site.wall_tile || null : null);
}
/** Untuk hitungan: kamar mandi yang belum diatur = 25x40 setinggi 1,8 m. */
const counted = (site: WallSite, r: RabRoom) => (r.wall_tile_off ? null : roomWallTile(site, r) || (wallTileWet(r) ? FALLBACK_WALL : null));

/** Keping satu bidang dinding sepanjang L, tinggi h: kisi dari pojok & lantai; potongan ≤ ½ keping diambil dua dari satu keping. */
export function countWall(t: RabWallTile, L: number, h: number) {
  const [s, l] = tileDims(t).map((v) => v / 100);
  const [w, th] = t.turn ? [s, l] : [l, s];
  const m2 = L * h;
  const nx = Math.floor(L / w + 1e-6);
  const ny = Math.floor(h / th + 1e-6);
  const [rx, ry] = [Math.max(0, L / w - nx), Math.max(0, h / th - ny)].map((v) => (v < 0.002 ? 0 : v));
  let [big, small] = [0, 0];
  for (const [k, n] of [[rx, rx ? ny : 0], [ry, ry ? nx : 0], [rx * ry, rx && ry ? 1 : 0]]) if (k > 0.5) big += n; else small += n;
  const full = nx * ny;
  const pcs = full + big + Math.ceil(small / 2);
  return { m2, full, cut: big + small, pcs, scrap: Math.max(0, pcs * s * l - m2) };
}

/** `run` = keliling dinding satu ruangan (roomQty.KELILING). */
export function wallTileProducts(site: RabSiteModel, run: (r: RabRoom) => number): TileProduct[] {
  const map = new Map<string, TileProduct>();
  for (const r of site.rooms) {
    const t = counted(site, r);
    const L = t ? run(r) : 0;
    if (!t || !(L > 0)) continue;
    const c = countWall(t, L, wallTileH(t));
    const key = tileProductKey(t);
    let p = map.get(key);
    if (!p) map.set(key, (p = { key, tile: t, rooms: [], m2: 0, pcs: 0, cut: 0, scrap: 0, buy: 0, dus: null }));
    p.rooms.push({ id: r.id, name: r.name, floor: floorKey(r), n: 1, c });
    p.m2 += c.m2;
    p.pcs += c.pcs;
    p.cut += c.cut;
    p.scrap += c.scrap;
  }
  for (const p of map.values()) {
    p.buy = Math.ceil(p.pcs * (1 + tileSpare(site) / 100) - 1e-9);
    const pack = Number(p.tile.pack) || 0;
    p.dus = pack > 0 ? Math.ceil(p.buy / pack - 1e-9) : null;
  }
  return [...map.values()].sort((a, b) => b.m2 - a.m2);
}

/** Baris RAB per bahan & ukuran. Keramik 25x40 memakai kunci baris lama supaya lembar yang sudah ada tetap tersambung. */
export function wallTileRows(site: RabSiteModel, run: (r: RabRoom) => number): { name: string; ref: string; m2: number; explain: string; products: TileProduct[] }[] {
  const by = new Map<string, TileProduct[]>();
  for (const p of wallTileProducts(site, run)) {
    const k = `Pasang ${TILE_KIND_LABEL[p.tile.kind].toLowerCase()} dinding ${tileSizeText(p.tile)}`;
    by.set(k, [...(by.get(k) || []), p]);
  }
  return [...by].map(([k, products]) => {
    const old = k === 'Pasang keramik dinding 25x40';
    const ids = new Set(products.flatMap((p) => p.rooms.map((x) => x.id)));
    const rooms = site.rooms.filter((r) => ids.has(r.id));
    const plain = old && rooms.every((r) => wallTileWet(r) && wallTileH(counted(site, r)!) === WALL_TILE_H);
    const parts = rooms.map((r) => `${r.name} ${f2(run(r))} × ${f2(wallTileH(counted(site, r)!))} m`);
    return {
      name: plain ? LEGACY_ROW : k,
      ref: old ? 'DINDING|pasang keramik dinding kamar mandi' : `DINDING|${k.toLowerCase()}`,
      m2: products.reduce((a, p) => a + p.m2, 0),
      explain: `keliling dinding × tinggi keramik: ${parts.join(' + ')} · beli ≈ ${products.map((p) => wallTileDetail(site, p)).join(' · ')}`,
      products,
    };
  });
}

export function wallTileDetail(site: RabSiteModel, p: TileProduct): string {
  return `${`${tileLabel(p.tile)} ${tileColorText(p.tile)}`.trim()}: ${f2(p.pcs)} keping (${f2(p.cut)} dipotong) + cadangan ${f2(tileSpare(site))}% = ${tileBuyText(p)}`;
}

/** Sambungkan (hapus pilihan sendiri) atau putuskan (salin yang sedang berlaku). */
export function linkWallTile(site: RabSiteModel, roomId: string, linked: boolean): RabSiteModel {
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      if (r.id !== roomId) return r;
      const { wall_tile: _t, wall_tile_off: _o, ...rest } = r;
      return linked ? rest : { ...rest, wall_tile: roomWallTile(site, r) || r.wall_tile || site.wall_tile || FALLBACK_WALL };
    }),
  };
}
/** null = tanpa keramik dinding. */
export function setWallTile(site: RabSiteModel, roomId: string, t: RabWallTile | null): RabSiteModel {
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      if (r.id !== roomId) return r;
      const { wall_tile: _t, wall_tile_off: _o, ...rest } = r;
      return t ? { ...rest, wall_tile: t } : wallTileWet(r) ? { ...rest, wall_tile_off: true } : rest;
    }),
  };
}

// ---------- 3D ----------
/** Tebal panel keramik di 3D (m). */
const SKIN = 0.008;

/** Panel keramik di muka dalam dinding ruangan. `items` = model yang dindingnya sudah dipotong bukaan. */
export function wallTileItems(site: RabSiteModel, items: Item3[], pos: Map<string, Rect>): Item3[] {
  const rooms = site.rooms.flatMap((r) => {
    const rc = pos.get(r.id);
    const t = !r.area && !isRooftopRoom(site, r) && rc ? roomWallTile(site, r) : null;
    if (!t) return [];
    const slab = items.filter((i) => i.kind === 'FLOOR' && i.roomId === r.id && i.solid.type === 'prism');
    if (!slab.length) return [];
    const poly = roomPolyOf(r, rc!);
    const xs = poly.map((q) => q[0]);
    const ys = poly.map((q) => q[1]);
    return [{ r, t, poly, floor: floorKey(r), z: Math.max(...slab.map((i) => (i.solid as { z1: number }).z1)), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }];
  });
  if (!rooms.length) return [];
  type Box = { type: 'box'; p0: Pt; p1: Pt; t: number; z0: number; z1: number };
  const walls = items.flatMap((it) => (it.kind === 'WALL' && !it.plotPart && !it.color && it.solid.type === 'box' ? [{ it, so: it.solid as Box }] : []));
  const frameOf = (so: Box) => {
    const L = Math.hypot(so.p1[0] - so.p0[0], so.p1[1] - so.p0[1]);
    return { L, u: [(so.p1[0] - so.p0[0]) / L, (so.p1[1] - so.p0[1]) / L] as Pt };
  };
  const out: Item3[] = [];
  for (const R of rooms) {
    const [bx0, by0, bx1, by1] = R.box;
    const near = walls.filter(({ it, so }) => it.floor === R.floor && Math.max(so.p0[0], so.p1[0]) > bx0 - 0.3 && Math.min(so.p0[0], so.p1[0]) < bx1 + 0.3 && Math.max(so.p0[1], so.p1[1]) > by0 - 0.3 && Math.min(so.p0[1], so.p1[1]) < by1 + 0.3);
    // Dinding lain yang menutup muka ini: panel berhenti di mukanya.
    const solid = near.filter((x) => !x.it.low).map((x) => ({ so: x.so, ...frameOf(x.so) })).filter((x) => x.L > 0.01);
    const top = R.z + wallTileH(R.t);
    const [s, l] = tileDims(R.t).map((v) => v / 100);
    const lines = new Map<string, { n: Pt; at: number; list: { it: Item3; so: Box; a: number; b: number; z0: number; z1: number }[] }>();
    for (const { it, so } of near) {
      const { L, u } = frameOf(so);
      const [z0, z1] = [Math.max(so.z0, R.z), Math.min(so.z1, top)];
      if (L < 0.01 || z1 - z0 < 0.01) continue;
      for (const k of [1, -1]) {
        const n: Pt = [-u[1] * k, u[0] * k];
        const off = so.t / 2 + 0.012;
        const at = (q: number): Pt => [so.p0[0] + u[0] * q + n[0] * off, so.p0[1] + u[1] * q + n[1] * off];
        // Titik potong muka ini dengan sisi ruangan & dinding lain; ruas di antaranya seragam.
        const cuts = [0, L];
        const hit = (A: Pt, B: Pt) => {
          const P = at(0);
          const d: Pt = [B[0] - A[0], B[1] - A[1]];
          const den = u[0] * d[1] - u[1] * d[0];
          if (Math.abs(den) < 1e-9) return;
          const q = ((A[0] - P[0]) * d[1] - (A[1] - P[1]) * d[0]) / den;
          if (q > 1e-4 && q < L - 1e-4) cuts.push(q);
        };
        R.poly.forEach((A, i) => hit(A, R.poly[(i + 1) % R.poly.length]));
        const others = solid.filter((o) => o.so !== so && Math.abs(o.u[0] * u[1] - o.u[1] * u[0]) > 0.02 && o.so.z1 > z0 + 0.01 && o.so.z0 < z1 - 0.01);
        const quad = (o: (typeof others)[number]): Pt[] => [[0, 1], [o.L, 1], [o.L, -1], [0, -1]].map(([q, d]) => [o.so.p0[0] + o.u[0] * q - o.u[1] * d * (o.so.t / 2), o.so.p0[1] + o.u[1] * q + o.u[0] * d * (o.so.t / 2)]);
        const quads = others.map(quad);
        quads.forEach((Q) => Q.forEach((A, i) => hit(A, Q[(i + 1) % 4])));
        cuts.sort((a, b) => a - b);
        for (let i = 1; i < cuts.length; i++) {
          const [a, b] = [cuts[i - 1], cuts[i]];
          if (b - a < 0.005) continue;
          const m = at((a + b) / 2);
          if (!pointInPoly(R.poly, m[0], m[1]) || quads.some((Q) => pointInPoly(Q, m[0], m[1]))) continue;
          // Arah kanan bila dinding dilihat dari dalam ruangan.
          const e: Pt = [n[1], -n[0]];
          const P = at(0);
          const key = `${n.map((v) => v.toFixed(3)).join()}|${(P[0] * n[0] + P[1] * n[1]).toFixed(2)}`;
          const g = lines.get(key) ?? lines.set(key, { n, at: Infinity, list: [] }).get(key)!;
          g.at = Math.min(g.at, ...[a, b].map((q) => at(q)[0] * e[0] + at(q)[1] * e[1]));
          g.list.push({ it, so, a, b, z0, z1 });
        }
      }
    }
    for (const { n, at, list } of lines.values()) {
      const e: Pt = [n[1], -n[0]];
      const tile: Item3['tile'] = {
        s, l, color: tileColor(R.t), granit: ['GRANIT', 'MARMER'].includes(R.t.look ?? R.t.kind), bond: R.t.pattern === 'BATA', ox: e[0] * at, oy: e[1] * at, ang: R.t.pattern === 'DIAGONAL' ? Math.PI / 4 : 0,
        kind: R.t.look ?? R.t.kind, ...(R.t.design_id ? { design: R.t.design_id } : {}), ...(R.t.surface ? { surface: R.t.surface } : {}), wall: { e, z: R.z, ...(R.t.turn ? { turn: true } : {}) },
      };
      for (const { it, so, a, b, z0, z1 } of list) {
        const { u } = frameOf(so);
        const d = so.t / 2 + SKIN / 2;
        const P = (q: number): Pt => [so.p0[0] + u[0] * q + n[0] * d, so.p0[1] + u[1] * q + n[1] * d];
        out.push({ kind: 'WALL', floor: it.floor, ...(it.wallKey ? { wallKey: it.wallKey } : {}), ...(it.low != null ? { low: it.low } : {}), tile, solid: { type: 'box', p0: P(a), p1: P(b), t: SKIN, z0, z1 } });
      }
    }
  }
  return out;
}
