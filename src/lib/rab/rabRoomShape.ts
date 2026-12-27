/**
 * DWG Notulen 02 · Tahap 3b: ruangan banyak sisi (N titik sudut).
 *
 * Menggantikan "Gabung Ruangan": titik sudut ruangan bisa ditambah (klik dinding) dan dihapus, sehingga
 * ruangan bisa punya lebih dari 4 sisi. Data:
 *   - `poly` = N titik lokal (meter, relatif x/y, sebelum diputar). Sisi ke-i = Pi → P(i+1).
 *   - `sides`, `open_segments`, `openings[].side` diindeks per sisi (N entri).
 *
 * Ruangan 4 titik tetap memakai acuan jarak lama (lihat rabGeom: sisi 1 & 2 diukur dari ujung akhirnya),
 * jadi denah lama identik. Saat 4 → 5 titik (atau 5 → 4) data relatif sisi 1 & 2 dibalik arahnya.
 */
import { mapBath } from './rabBath';
import { mapArches } from './rabArch';
import { mapCorners } from './rabCornerGlass';
import { mapRoomKolomOff } from './rabAreaCol';
import { mapHeads } from './rabOpenHead';
import { mapLisp } from './rabLisplang';
import { mapRosters } from './rabRoster';
import { mapShapes, splitShapes } from './rabWallShape';
import { holeW } from './rabOpeningSize';
import type { RabOpeningType, RabRoom, RabRoomOpening } from '@/types/rab';
import { fromWorldPoly, hasPoly, localPoly, normRot, roomWorldPoly, sideCount, type Pt, type RectLike } from './rabGeom';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Label titik ke-i: A, B, C, ... Z, AA, AB, ... */
export function dotName(i: number): string {
  let s = '';
  let k = i;
  do {
    s = String.fromCharCode(65 + (k % 26)) + s;
    k = Math.floor(k / 26) - 1;
  } while (k >= 0);
  return s;
}

/** Label sisi ke-i untuk poligon N titik, mis. "A-B", "E-A". */
export function sideName(i: number, N: number): string {
  return `${dotName(i)}-${dotName((i + 1) % N)}`;
}

/** Ruangan bukan 4 sisi? */
export function isMultiSide(r: Pick<RabRoom, 'poly'>): boolean {
  return sideCount(r) !== 4;
}

/**
 * 26 Des (Fariz): ukuran ruangan diisi per sisi (A-B, B-C, ...) bila titiknya bukan 4, atau 4 titik tetapi ada sudut
 * yang bukan 90° (toleransi ±0,1°). Kotak tegak lurus tetap memakai Panjang × Lebar.
 */
export function sizedPerSide(r: Pick<RabRoom, 'poly'>): boolean {
  if (isMultiSide(r)) return true;
  if (!hasPoly(r)) return false;
  const P = r.poly as Pt[];
  return P.some((p, i) => {
    const a = P[(i + P.length - 1) % P.length];
    const b = P[(i + 1) % P.length];
    const la = dist(p, a);
    const lb = dist(p, b);
    if (la < 1e-6 || lb < 1e-6) return true;
    return Math.abs(((a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1])) / (la * lb)) > 0.00175;
  });
}

/** Panjang sisi alami (Pi → P(i+1)) poligon lokal. */
function natLens(lp: Pt[]): number[] {
  return lp.map((p, i) => dist(p, lp[(i + 1) % lp.length]));
}

/** Buka tiap bukaan ber-count > 1 menjadi baris count 1 (tiap unit bisa pindah sisi sendiri). */
function explodeOpenings(list: RabRoomOpening[]): RabRoomOpening[] {
  const out: RabRoomOpening[] = [];
  for (const o of list) {
    const c = Math.max(0, Math.round(Number(o.count) || 0));
    if (c <= 1) {
      out.push({ ...o, placements: o.placements ? o.placements.map((p) => ({ ...p })) : undefined });
      continue;
    }
    for (let k = 0; k < c; k++) {
      const p = o.placements?.[k];
      out.push({ ...o, count: 1, placements: p ? [{ ...p }] : undefined });
    }
  }
  return out;
}

type WidthOf = (typeId: string) => number;

/**
 * Balik arah acuan jarak relatif sisi 1 & 2 ruangan 4 titik (lama: dari ujung akhir ↔ alami: dari Pi).
 * Fungsi ini involusi: dipakai saat 4 → banyak sisi dan banyak sisi → 4.
 */
function flip12(r: RabRoom, lp: Pt[], widthOf: WidthOf): RabRoom {
  const lens = natLens(lp);
  const segs = { ...(r.open_segments || {}) };
  for (const s of [1, 2]) {
    const L = lens[s];
    const iv = segs[s];
    if (iv?.length) segs[s] = iv.map(([a, b]) => [r3(L - b), r3(L - a)] as [number, number]);
  }
  const openings = r.openings?.map((o) => {
    if (o.side !== 1 && o.side !== 2) return o;
    const L = lens[o.side];
    const w = widthOf(o.type_id);
    return { ...o, placements: o.placements?.map((p) => (p.offset != null && Number.isFinite(p.offset) ? { ...p, offset: r3(Math.max(0, L - Number(p.offset) - w)) } : p)) };
  });
  const ws = r.wall_shape ? { wall_shape: mapShapes(r.wall_shape, (s) => ({ side: s, flip: s === 1 || s === 2 })) } : {};
  return { ...r, open_segments: Object.keys(segs).length ? segs : undefined, ...(openings ? { openings } : {}), ...ws, ...mapLisp(r.lisp, (s) => [{ side: s, flip: s === 1 || s === 2 }]), ...mapRosters(r.rosters, (s) => ({ side: s, flip: s === 1 || s === 2 ? lens[s] : undefined })), ...mapArches(r.arches, (s) => ({ side: s, flip: s === 1 || s === 2 ? lens[s] : undefined })), ...mapBath(r, (s) => ({ side: s, flip: s === 1 || s === 2 ? lens[s] : undefined })) };
}

function withLocalPoly(r: RabRoom): Pt[] {
  return localPoly(r).map(([x, y]) => [r3(x), r3(y)] as Pt);
}

function baseSides(r: RabRoom, N: number): RabRoom['sides'] {
  return Array.from({ length: N }, (_, i) => r.sides[i] ?? 'LUAR');
}

/**
 * Tambah titik sudut di sisi ke-i pada posisi t (0..1 dari Pi ke P(i+1)).
 * `openingsOf` memberi daftar bukaan ruangan saat ini (termasuk data lama doors/windows).
 */
export function insertRoomDot(r: RabRoom, i: number, t: number, openingsOf: RabRoomOpening[], types: RabOpeningType[], /** Tepat di t (Potong Garis); bawaan ditahan 2% dari ujung. */ exact = false): RabRoom {
  const widthOf: WidthOf = (id) => {
    const t = types.find((x) => x.id === id);
    return t ? holeW(t) : 0.8;
  };
  let lp = withLocalPoly(r);
  const N = lp.length;
  if (i < 0 || i >= N) return r;
  const tt = exact ? t : Math.max(0.02, Math.min(0.98, t));
  let cur: RabRoom = { ...r, openings: explodeOpenings(openingsOf), doors: 0, windows: 0 };
  if (N === 4) cur = flip12(cur, lp, widthOf);
  if (exact) {
    if (N === 4) cur = flipElec(cur, lp);
    cur = { ...cur, ...shiftRest(cur, i, natLens(lp)[i] * t) };
  }
  const lens = natLens(lp);
  const L = lens[i];
  const sAt = L * tt;
  const a = lp[i];
  const b = lp[(i + 1) % N];
  const q: Pt = [r3(a[0] + (b[0] - a[0]) * tt), r3(a[1] + (b[1] - a[1]) * tt)];
  lp = [...lp.slice(0, i + 1), q, ...lp.slice(i + 1)];
  const sides = baseSides(cur, N);
  const nextSides = [...sides.slice(0, i + 1), sides[i], ...sides.slice(i + 1)];
  const shift = (s: number) => (s > i ? s + 1 : s);
  const segs: Partial<Record<number, [number, number][]>> = {};
  for (const [k, iv] of Object.entries(cur.open_segments || {})) {
    const s = Number(k);
    if (!iv?.length) continue;
    if (s !== i) {
      segs[shift(s)] = iv;
      continue;
    }
    const left = iv.map(([x0, x1]) => [Math.max(0, x0), Math.min(sAt, x1)] as [number, number]).filter(([x0, x1]) => x1 - x0 > 1e-3);
    const right = iv.map(([x0, x1]) => [Math.max(0, x0 - sAt), Math.min(L - sAt, x1 - sAt)] as [number, number]).filter(([x0, x1]) => x1 - x0 > 1e-3);
    if (left.length) segs[i] = left.map(([x0, x1]) => [r3(x0), r3(x1)]);
    if (right.length) segs[i + 1] = right.map(([x0, x1]) => [r3(x0), r3(x1)]);
  }
  const openings = (cur.openings || []).map((o) => {
    if (o.side == null) return o;
    if (o.side !== i) return { ...o, side: shift(o.side) };
    const off = o.placements?.[0]?.offset;
    if (off != null && Number.isFinite(off) && Number(off) >= sAt) {
      return { ...o, side: i + 1, placements: o.placements!.map((p, k) => (k === 0 ? { ...p, offset: r3(Number(off) - sAt) } : p)) };
    }
    return o;
  });
  return { ...cur, poly: lp, sides: nextSides, open_segments: Object.keys(segs).length ? segs : undefined, openings, ...mapHeads(cur, (s) => (s === i ? [i, i + 1] : [shift(s)])), ...mapLisp(cur.lisp, (s) => (s === i ? [{ side: i }, { side: i + 1 }] : [{ side: shift(s) }])), ...mapRosters(cur.rosters, (s, mid) => (s === i && mid > sAt ? { side: i + 1, shift: -sAt } : { side: shift(s) })), ...mapArches(cur.arches, (s, mid) => (s === i && mid > sAt ? { side: i + 1, shift: -sAt } : { side: shift(s) })), ...mapBath(cur, (s, mid) => (s === i && mid > sAt ? { side: i + 1, shift: -sAt } : { side: shift(s) })), ...mapCorners(cur.corner_glass, (v) => (v > i ? v + 1 : v)), ...mapRoomKolomOff(cur, (v) => (v > i ? v + 1 : v)), ...(cur.wall_shape ? { wall_shape: splitShapes(cur.wall_shape, i, tt) } : {}) };
}

/** Hapus titik sudut ke-j (minimal tersisa 3 titik). Dua sisi yang bertemu di titik itu menjadi satu sisi. */
export function deleteRoomDot(r: RabRoom, j: number, openingsOf: RabRoomOpening[], types: RabOpeningType[]): RabRoom {
  const widthOf: WidthOf = (id) => {
    const t = types.find((x) => x.id === id);
    return t ? holeW(t) : 0.8;
  };
  const lp0 = withLocalPoly(r);
  const N = lp0.length;
  if (N <= 3 || j < 0 || j >= N) return r;
  let cur: RabRoom = { ...r, openings: explodeOpenings(openingsOf), doors: 0, windows: 0 };
  if (N === 4) cur = flipElec(flip12(cur, lp0, widthOf), lp0);
  const lens = natLens(lp0);
  const prev = (j - 1 + N) % N; // sisi P(j-1) → Pj
  const next = j; // sisi Pj → P(j+1)
  const La = lens[prev];
  const Lb = lens[next];
  const Lm = dist(lp0[prev], lp0[(j + 1) % N]);
  const k = La + Lb > 1e-6 ? Lm / (La + Lb) : 1;
  const lp = lp0.filter((_, idx) => idx !== j);
  const M = lp.length;
  // Indeks sisi baru untuk sisi lama s (selain prev & next).
  const newIdx = (s: number) => (s < j ? s : s - 1);
  const merged = j === 0 ? M - 1 : j - 1;
  const mapSide = (s: number): number => (s === prev || s === next ? merged : newIdx(s));
  const mapRel = (s: number, v: number) => r3(s === prev ? v * k : s === next ? (La + v) * k : v);
  const sides0 = baseSides(cur, N);
  const sides: RabRoom['sides'] = Array.from({ length: M }, () => 'LUAR');
  sides0.forEach((sd, s) => {
    if (s === next) return; // sisi gabungan memakai jenis sisi sebelumnya
    sides[mapSide(s)] = sd;
  });
  const segs: Partial<Record<number, [number, number][]>> = {};
  for (const [key, iv] of Object.entries(cur.open_segments || {})) {
    const s = Number(key);
    if (!iv?.length) continue;
    const ns = mapSide(s);
    segs[ns] = [...(segs[ns] || []), ...iv.map(([a, b]) => [mapRel(s, a), mapRel(s, b)] as [number, number])];
  }
  const openings = (cur.openings || []).map((o) => {
    if (o.side == null) return o;
    const s = o.side;
    return { ...o, side: mapSide(s), placements: o.placements?.map((p) => (p.offset != null && Number.isFinite(p.offset) ? { ...p, offset: mapRel(s, Number(p.offset)) } : p)) };
  });
  // Bentuk dinding dua sisi yang digabung dilepas: dinding gabungannya utuh lagi.
  const ws = cur.wall_shape ? { wall_shape: mapShapes(cur.wall_shape, (s) => (s === prev || s === next ? null : { side: newIdx(s), flip: false })) } : {};
  let out: RabRoom = { ...cur, poly: lp, sides, open_segments: Object.keys(segs).length ? segs : undefined, openings, ...mapHeads(cur, (s) => [mapSide(s)]), ...mapLisp(cur.lisp, (s) => [{ side: mapSide(s) }]), ...mapRosters(cur.rosters, (s) => ({ side: mapSide(s), shift: s === next ? La * k : 0 })), ...mapArches(cur.arches, (s) => ({ side: mapSide(s), shift: s === next ? La * k : 0 })), ...mapBath(cur, (s) => ({ side: mapSide(s), shift: s === next ? La * k : 0 })), ...mapCorners(cur.corner_glass, (v) => (v === j ? null : v > j ? v - 1 : v)), ...mapRoomKolomOff(cur, (v) => (v === j ? null : v > j ? v - 1 : v)), ...ws, ...dropRest(cur, j, next, mapSide, mapRel) };
  if (M === 4) out = flipElec(flip12(out, lp, widthOf), lp);
  return out;
}

/** Panjang sisi alami ke-i (Pi → P(i+1)) dalam meter. */
export function naturalSideLens(r: RabRoom): number[] {
  return natLens(withLocalPoly(r));
}

/**
 * Ubah panjang sisi ke-i (Pi → P(i+1)) dengan menggeser P(i+1) searah sisi itu.
 * Mengembalikan patch poly + posisi (koordinat dunia tetap untuk titik lain).
 */
export function setSideLength(r: RabRoom, rc: RectLike, i: number, L: number, moveStart = false): Partial<RabRoom> {
  if (!(L > 0.05) || !hasPoly(r)) return {};
  const w = roomWorldPoly(r, rc);
  const N = w.length;
  const a = w[i];
  const b = w[(i + 1) % N];
  const cur = dist(a, b) || 1;
  // Revisi 10 Des malam: pilih titik yang bergeser. Bawaan = titik akhir (B-C → C); moveStart = titik awal (B).
  const [fix, mov, k0] = moveStart ? [b, a, i] : [a, b, (i + 1) % N];
  const nb: Pt = [fix[0] + ((mov[0] - fix[0]) * L) / cur, fix[1] + ((mov[1] - fix[1]) * L) / cur];
  const world = w.map((q, k) => (k === k0 ? nb : q));
  const f = fromWorldPoly(world, normRot(r.rot));
  return { poly: f.poly, x: f.x, y: f.y, width: f.width, length: f.length };
}

/** "Kembalikan kotak": hapus poligon. Ruangan banyak sisi dikembalikan ke 4 sisi (posisi bukaan diatur ulang). */
export function resetToBox(r: RabRoom): Partial<RabRoom> {
  if (!isMultiSide(r)) return { poly: undefined };
  const sides = Array.from({ length: 4 }, (_, i) => r.sides[i] ?? 'LUAR') as RabRoom['sides'];
  const openings = r.openings?.map((o) => ({ ...o, side: o.side != null && o.side > 3 ? undefined : o.side, placements: o.placements?.map((p) => ({ ...p, offset: undefined })) }));
  return { poly: undefined, sides, open_segments: undefined, open_head: undefined, slab_beam_off: undefined, wall_shape: undefined, lisp: undefined, rosters: undefined, arches: undefined, corner_glass: undefined, ...mapRoomKolomOff(r, () => null), ...(openings ? { openings } : {}) };
}

const COMPASS8 = ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut'] as const;

/**
 * Notulen 02 (A.5): nama tiap sisi ruangan. 4 sisi → mata angin (Utara di atas denah atau menurut `site.north`; Depan = Selatan,
 * Kanan = Timur, Belakang = Utara, Kiri = Barat; ikut putaran ruangan per 45°). Banyak sisi → "A-B", "B-C", ...
 */
export function roomSideLabels(r: Pick<RabRoom, 'poly' | 'rot'>, site: { north?: number }): string[] {
  const N = sideCount(r);
  if (N !== 4) return Array.from({ length: N }, (_, i) => sideName(i, N));
  const k = Math.round(normRot(normRot(r.rot) - (site.north ?? 0)) / 45);
  return [4, 2, 0, 6].map((base) => COMPASS8[(((base + k) % 8) + 8) % 8]);
}

/**
 * Setelah hapus titik: hitung ulang poly/x/y/P/L dari posisi dunia titik yang tersisa (posisi denah tidak bergeser),
 * lalu bila hasilnya kotak lurus (4 titik di pojok kotak pembatas) kembalikan ke ruangan kotak biasa.
 */
export function settleAfterDelete(before: RabRoom, out: RabRoom, rc: RectLike, j: number): RabRoom {
  const world = roomWorldPoly(before, rc).filter((_, k) => k !== j);
  if (world.length < 3) return out;
  const f = fromWorldPoly(world, normRot(before.rot));
  let res: RabRoom = { ...out, poly: f.poly, x: f.x, y: f.y, width: f.width, length: f.length };
  if (f.poly.length === 4) {
    const box = localPoly({ width: f.width, length: f.length });
    const same = box.every((p, k) => Math.abs(p[0] - f.poly[k][0]) < 1e-3 && Math.abs(p[1] - f.poly[k][1]) < 1e-3);
    if (same) res = { ...res, poly: undefined };
  }
  return res;
}

/** Simpul potongan ruangan: titik sudut lama (nomor) atau titik baru di dalam ruangan (lokal). */
export type PieceDot = number | Pt;

/**
 * 26 Des (Potong Garis): potongan ruangan dari sebagian titik sudutnya. Sisi yang utuh membawa bukaan, roster, cat, alat listrik,
 * dst.; sisi baru (bekas potongan) polos berjenis `edge`. `dots` berurutan searah titik ruangan.
 */
export function subRoom(r0: RabRoom, dots: PieceDot[], edge: RabRoom['sides'][number], openingsOf: RabRoomOpening[], types: RabOpeningType[]): RabRoom {
  const widthOf: WidthOf = (id) => {
    const t = types.find((x) => x.id === id);
    return t ? holeW(t) : 0.8;
  };
  const lp0 = withLocalPoly(r0);
  const N = lp0.length;
  let cur: RabRoom = { ...r0, openings: explodeOpenings(openingsOf), doors: 0, windows: 0 };
  if (N === 4) cur = flipElec(flip12(cur, lp0, widthOf), lp0);
  const lp = dots.map((q) => (typeof q === 'number' ? lp0[q] : q));
  const M = lp.length;
  const lens = natLens(lp);
  const side = new Map<number, number>();
  const vert = new Map<number, number>();
  dots.forEach((q, k) => {
    if (typeof q !== 'number') return;
    vert.set(q, k);
    if (dots[(k + 1) % M] === (q + 1) % N) side.set(q, k);
  });
  const has = (s: number) => side.has(s);
  const to = (s: number) => ({ side: side.get(s)! });
  const rec = <T,>(o: Record<number, T> | Partial<Record<number, T>> | undefined, m: Map<number, number>): Record<number, T> | undefined => {
    const e = Object.entries(o || {}).filter(([k]) => m.has(Number(k)));
    return e.length ? Object.fromEntries(e.map(([k, v]) => [m.get(Number(k))!, v as T])) : undefined;
  };
  const rosters = cur.rosters?.filter((p) => {
    const m = /^(?:S:|E:SIDE::)(\d+)$/.exec(p.on);
    return !m || has(Number(m[1]));
  });
  const openings = (cur.openings || []).flatMap((o) => {
    if (o.side == null) return [o];
    if (!has(o.side)) return [];
    const s = side.get(o.side)!;
    const w = widthOf(o.type_id);
    if (w > lens[s] + 1e-6) return [];
    // Bukaan yang tersentuh ujung potongan digeser masuk ke sisinya.
    return [{ ...o, side: s, placements: o.placements?.map((p) => (p.offset != null && Number.isFinite(p.offset) ? { ...p, offset: r3(Math.max(0, Math.min(lens[s] - w, Number(p.offset)))) } : p)) }];
  });
  let out: RabRoom = {
    ...cur,
    poly: lp.map((p) => [r3(p[0]), r3(p[1])] as Pt),
    sides: dots.map((q, k) => (typeof q === 'number' && side.get(q) === k ? cur.sides[q] ?? 'LUAR' : edge)),
    openings,
    open_segments: rec(cur.open_segments, side),
    ...mapHeads(cur, (s) => (has(s) ? [side.get(s)!] : [])),
    ...mapLisp(cur.lisp, (s) => (has(s) ? [to(s)] : [])),
    ...mapRosters(rosters, to),
    ...mapArches(cur.arches?.filter((a) => has(a.side)), to),
    ...mapBath({ ...cur, ...(cur.niches ? { niches: cur.niches.filter((q) => has(q.side)) } : {}), ...(cur.screens ? { screens: cur.screens.filter((q) => has(q.side)) } : {}) }, to),
    ...mapCorners(cur.corner_glass, (v) => vert.get(v) ?? null),
    ...mapRoomKolomOff(cur, (v) => vert.get(v) ?? null),
    ...(cur.wall_shape ? { wall_shape: mapShapes(cur.wall_shape, (s) => (has(s) ? { side: side.get(s)!, flip: false } : null)) } : {}),
    ...(cur.side_h ? { side_h: rec(cur.side_h, side) } : {}),
    ...(cur.open_edges ? { open_edges: rec(cur.open_edges, side) } : {}),
    ...(cur.corner_r ? { corner_r: rec(cur.corner_r, vert) } : {}),
    ...(cur.retain ? { retain: cur.retain.filter((q) => has(q.side)).map((q) => ({ ...q, side: side.get(q.side)! })) } : {}),
    ...(cur.sloof_drop ? { sloof_drop: cur.sloof_drop.filter(has).map((s) => side.get(s)!) } : {}),
    ...(cur.elec ? { elec: cur.elec.filter((q) => has(q.side)).map((q) => ({ ...q, side: side.get(q.side)!, off: r3(Math.max(0, Math.min(lens[side.get(q.side)!], q.off))) })) } : {}),
    ...(cur.extra_walls ? { extra_walls: cur.extra_walls.filter((q) => q.pts || has(q.side)).map((q) => (q.pts ? q : { ...q, side: side.get(q.side)! })) } : {}),
    ...(cur.peil_slope ? { peil_slope: has(cur.peil_slope.side) ? { ...cur.peil_slope, side: side.get(cur.peil_slope.side)! } : undefined } : {}),
    inner_slab_polygon: undefined,
    dak_rail: undefined,
  };
  if (M === 4) out = flipElec(flip12(out, lp, widthOf), lp);
  return out;
}

/** Jarak alat listrik di sisi 1 & 2 ruangan 4 titik diukur dari ujung akhirnya, sama dengan bukaan (lihat flip12). */
function flipElec(r: RabRoom, lp: Pt[]): RabRoom {
  if (!r.elec?.length) return r;
  const lens = natLens(lp);
  return { ...r, elec: r.elec.map((q) => (q.side === 1 || q.side === 2 ? { ...q, off: r3(Math.max(0, lens[q.side] - q.off)) } : q)) };
}

/** Data per sisi lain saat titik j dihapus: sisi `gone` lebur ke sisi sebelumnya. */
function dropRest(r: RabRoom, j: number, gone: number, side: (s: number) => number, rel: (s: number, v: number) => number): Partial<RabRoom> {
  const rec = <T,>(o: Record<number, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => Number(k) !== gone).map(([k, v]) => [side(Number(k)), v])) as Record<number, T>;
  return {
    ...(r.elec ? { elec: r.elec.map((q) => ({ ...q, side: side(q.side), off: rel(q.side, q.off) })) } : {}),
    ...(r.side_h ? { side_h: rec(r.side_h) } : {}),
    ...(r.open_edges ? { open_edges: rec(r.open_edges) } : {}),
    ...(r.corner_r ? { corner_r: Object.fromEntries(Object.entries(r.corner_r).filter(([k]) => Number(k) !== j).map(([k, v]) => [Number(k) > j ? Number(k) - 1 : Number(k), v])) } : {}),
    ...(r.retain ? { retain: r.retain.filter((q) => q.side !== gone).map((q) => ({ ...q, side: side(q.side) })) } : {}),
    ...(r.sloof_drop ? { sloof_drop: Array.from(new Set(r.sloof_drop.map(side))) } : {}),
    ...(r.extra_walls ? { extra_walls: r.extra_walls.map((q) => ({ ...q, side: side(q.side) })) } : {}),
    ...(r.peil_slope ? { peil_slope: { ...r.peil_slope, side: side(r.peil_slope.side) } } : {}),
  };
}

/** Data per sisi yang tidak ikut dipindah insertRoomDot: titik baru di sisi i, `at` m dari awal sisi. */
function shiftRest(r: RabRoom, i: number, at: number): Partial<RabRoom> {
  const to = (s: number) => (s === i ? [i, i + 1] : [s > i ? s + 1 : s]);
  const rec = <T,>(o: Record<number, T>) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => to(Number(k)).map((s) => [s, v] as const))) as Record<number, T>;
  return {
    ...(r.elec ? { elec: r.elec.map((q) => (q.side === i && q.off > at ? { ...q, side: i + 1, off: r3(q.off - at) } : { ...q, side: q.side > i ? q.side + 1 : q.side })) } : {}),
    ...(r.side_h ? { side_h: rec(r.side_h) } : {}),
    ...(r.open_edges ? { open_edges: rec(r.open_edges) } : {}),
    ...(r.corner_r ? { corner_r: Object.fromEntries(Object.entries(r.corner_r).map(([k, v]) => [Number(k) > i ? Number(k) + 1 : Number(k), v])) } : {}),
    ...(r.retain ? { retain: r.retain.flatMap((q) => to(q.side).map((side) => ({ ...q, side }))) } : {}),
    ...(r.sloof_drop ? { sloof_drop: r.sloof_drop.flatMap(to) } : {}),
    ...(r.extra_walls ? { extra_walls: r.extra_walls.map((q) => ({ ...q, side: q.side > i || (q.side === i && q.at === 'END') ? q.side + 1 : q.side })) } : {}),
    ...(r.peil_slope && r.peil_slope.side > i ? { peil_slope: { ...r.peil_slope, side: r.peil_slope.side + 1 } } : {}),
  };
}
