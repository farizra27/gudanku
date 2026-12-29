/**
 * Tampak & potongan interaktif: apa saja yang bisa dipegang di gambar tampak/potongan (bukaan, topian, garis lantai, lantai
 * ruangan yang terpotong) dan perubahan denah yang dihasilkannya. Murni hitungan; gambar & seretannya di ElevationEditor.
 */
import type { OpeningKind, RabOpeningType, RabRoom, RabRoomOpening, RabSiteModel, RabTopian } from '@/types/rab';
import { floorBases, floorWallH, elev0, roomElev, shiftPeil } from './rabElevation';
import { gateElev } from './rabFence';
import { finishT } from './rabFloorFinish';
import { linePoint, type Pt } from './rabGeom';
import { headHeight, holeH, holeW, openingZ } from './rabOpeningSize';
import type { OrthoAxes, OrthoResult } from './rabOrtho';
import { drawWallT, floorKey, floorsOf, layoutSite, patchOpeningPlacement, placeOpenings, roomPolyOf, type PlacedOpening, type Rect } from './rabPlan';
import { openingTypes } from './rabRooms';
import { rabUid } from './rabId';
import { isRooftopRoom } from './rabRooftopIds';
import { topianGeom, TOPIAN_SIDE } from './rabTopian';
import { wallSideH } from './rabWallShape';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const opKeyOf = (o: Pick<PlacedOpening, 'room_id' | 'opening_idx' | 'unit_idx'>) => `${o.room_id}:${o.opening_idx}:${o.unit_idx}`;

/** Kotak di gambar: h mendatar (m), z dari muka tanah (m). */
export interface ElevBox {
  h0: number;
  h1: number;
  z0: number;
  z1: number;
}
export interface OpeningHit extends ElevBox {
  key: string;
  o: PlacedOpening;
  floor: number;
  /** Dasar lantai (m dari tanah). */
  base: number;
  wallH: number;
  /** h bertambah per meter ke arah b (negatif = dinding digambar terbalik; |k| < 1 = dinding menyerong). */
  k: number;
  /** Batas dinding di gambar. */
  w0: number;
  w1: number;
  /** Kedalaman muka dinding (besar = dekat). */
  dep: number;
}
export interface TopianHit extends ElevBox {
  key: string;
  floor: number;
  op: OpeningHit | null;
  tp: RabTopian;
  /** Dilihat dari samping: arah keluar topian di gambar (+1 / −1). 0 = dilihat dari depan. */
  side: -1 | 0 | 1;
  /** Muka dinding (dari samping). */
  face: number;
  o: PlacedOpening;
  dep: number;
}

/** Seberapa banyak bidang di kedalaman `dep` yang tidak tertutup benda di depannya (0..1). */
export function seenShare(r: OrthoResult, b: ElevBox, dep: number, tol = 0.25): number {
  let [n, ok] = [0, 0];
  const N = 8;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const x = Math.floor((b.h0 + ((i + 0.5) / N) * (b.h1 - b.h0) - r.h0) / 0.01);
      const y = Math.floor((b.z0 + ((j + 0.5) / N) * (b.z1 - b.z0) - r.z0) / 0.01);
      n++;
      if (x >= 0 && y >= 0 && x < r.img.w && y < r.img.h && r.depth[y * r.img.w + x] <= dep + tol) ok++;
    }
  return ok / n;
}

function wallHOf(site: RabSiteModel, o: PlacedOpening): number {
  const r = site.rooms.find((x) => x.id === o.room_id);
  return r ? Math.max(0.05, wallSideH(r, o.side)) : floorWallH(site, 1);
}

/** Tinggi gambar satu bukaan dari dasar lantainya (m). */
function spanZ(site: RabSiteModel, o: PlacedOpening, wallH: number, pos: Map<string, Rect>, bases: Map<number, number>): [number, number] | null {
  if (o.type.kind === 'PAGAR') {
    const z = gateElev(site, o, pos, bases).z;
    return [z, z + Math.min(wallH + (o.sink ?? 0), Number(o.type.height) > 0 ? Number(o.type.height) : 1.2)];
  }
  return openingZ(o, wallH, headHeight(site));
}

/** Bukaan & topian yang terlihat di gambar, yang terdekat dengan penonton paling akhir. */
export function elevHits(site: RabSiteModel, ax: OrthoAxes, r: OrthoResult, cut?: number): { ops: OpeningHit[]; tops: TopianHit[] } {
  const pos = layoutSite(site);
  const bases = floorBases(site);
  const t2 = drawWallT(site) / 2;
  const ops: OpeningHit[] = [];
  const tops: TopianHit[] = [];
  const H = (p: Pt) => p[0] * ax.u[0] + p[1] * ax.u[1];
  const D = (p: Pt) => p[0] * ax.d[0] + p[1] * ax.d[1];
  for (const o of placeOpenings(site, pos)) {
    const room = site.rooms.find((x) => x.id === o.room_id);
    if (!room) continue;
    const floor = floorKey(room);
    const base = bases.get(floor) ?? 0;
    const at = (s: number) => linePoint(o.o, o.c, s, o.ang ?? (o.o === 'V' ? 90 : 0));
    const [A, B] = [at(o.a), at(o.b)];
    const wallH = wallHOf(site, o);
    const z = spanZ(site, o, wallH, pos, bases);
    if (!z) continue;
    const k = (H(B) - H(A)) / Math.max(0.001, o.b - o.a);
    const dep = Math.max(D(A), D(B)) + t2 * Math.sqrt(Math.max(0, 1 - Math.min(1, k * k))) + t2;
    let hit: OpeningHit | null = null;
    if (Math.abs(k) > 0.35 && (cut == null || dep - t2 < cut)) {
      const [ha, hb, wa, wb] = [H(A), H(B), H(at(o.wall_a)), H(at(o.wall_b))];
      hit = { key: o.corner ? `ks:${o.corner.id}` : opKeyOf(o), o, floor, base, wallH, k, h0: Math.min(ha, hb), h1: Math.max(ha, hb), z0: base + z[0], z1: base + z[1], w0: Math.min(wa, wb), w1: Math.max(wa, wb), dep };
      // Kaca di potongan tembus pandang, jadi kusennya yang diuji lewat kisi 8 × 8.
      if (seenShare(r, hit, dep) >= 0.12) ops.push(hit);
      else hit = null;
    }
    if (o.corner || !o.topian || o.topian.box) continue;
    const g = topianGeom(site, o, pos);
    if (!g) continue;
    const nh = g.n[0] * ax.u[0] + g.n[1] * ax.u[1];
    const nd = g.n[0] * ax.d[0] + g.n[1] * ax.d[1];
    const hs = g.pts.map(H);
    const zb = base + z[1] + g.gap;
    const q = { h0: Math.min(...hs), h1: Math.max(...hs), z0: zb, z1: zb + g.t };
    const td = Math.max(...g.pts.map(D));
    if (cut != null && td > cut + 0.02 && Math.min(...g.pts.map(D)) > cut) continue;
    const side = Math.abs(nh) > 0.7 ? (nh > 0 ? 1 : -1) : 0;
    if (!side && nd < 0.5) continue;
    if (seenShare(r, q, td, cut != null && td > cut ? 3 : 0.1) < 0.3) continue;
    tops.push({ ...q, key: opKeyOf(o), floor, op: hit, tp: o.topian, side, face: H(g.mid), o, dep: td });
  }
  return { ops: ops.sort((a, b) => a.dep - b.dep), tops: tops.sort((a, b) => a.dep - b.dep) };
}

/** Bukaan lain di dinding yang sama yang tertabrak kotak `b` (menurut gambar). */
export function clashOf(h: OpeningHit, b: ElevBox, all: OpeningHit[]): OpeningHit | null {
  return all.find((x) => x.key !== h.key && x.floor === h.floor && Math.abs(x.dep - h.dep) < 0.05 && Math.min(x.h1, b.h1) - Math.max(x.h0, b.h0) > 0.005 && Math.min(x.z1, b.z1) - Math.max(x.z0, b.z0) > 0.005) ?? null;
}

const offsetOf = (h: OpeningHit, b: ElevBox): number => {
  // Tepi a..b di dinding dari tepi kotak di gambar.
  const [s0, s1] = [(b.h0 - h.h0) / h.k, (b.h1 - h.h1) / h.k];
  const [a, bb] = h.k > 0 ? [h.o.a + s0, h.o.b + s1] : [h.o.a + s1, h.o.b + s0];
  return r3(Math.max(0, h.o.rev ? h.o.wall_b - bb : a - h.o.wall_a));
};

/** Geser bukaan ke kotak `b` (ukuran sama). */
export function moveOpeningTo(site: RabSiteModel, h: OpeningHit, b: ElevBox): RabSiteModel {
  const { o } = h;
  const dz = b.z0 - h.z0;
  const kind = o.type.kind;
  return patchOpeningPlacement(site, o.room_id, o.opening_idx, o.unit_idx, {
    ...(Math.abs(b.h0 - h.h0) > 0.0005 ? { offset: offsetOf(h, b) } : {}),
    ...(Math.abs(dz) > 0.0005 && kind !== 'PINTU' ? (kind === 'PAGAR' ? { elev: r3(b.z0 - h.base) } : { sill: r3(b.z0 - h.base) }) : {}),
  });
}

const unitsOf = (o: Pick<RabRoomOpening, 'count'>) => Math.max(1, Math.round(Number(o.count) || 1));
const typeUse = (site: RabSiteModel, id: string) => site.rooms.reduce((n, r) => n + (r.openings ?? []).filter((o) => o.type_id === id).reduce((a, o) => a + unitsOf(o), 0), 0);

/** Kode tipe berikutnya yang belum dipakai: P4, J2, … */
export function nextTypeCode(types: RabOpeningType[], kind: OpeningKind): string {
  const p = { PINTU: 'P', JENDELA: 'J', PAGAR: 'PG', ROSTER: 'R' }[kind];
  let k = 1;
  while (types.some((t) => t.code === `${p}${k}`)) k++;
  return `${p}${k}`;
}

/** Lebar & tinggi tipe (ukuran daun) untuk bolongan w × h. */
export function leafSize(t: RabOpeningType, w: number, h: number): { width: number; height: number } {
  return { width: r3(w - (holeW({ ...t, width: 1 }) - 1)), height: r3(h - (holeH({ ...t, height: 1 }) - 1)) };
}

/**
 * Ubah ukuran bukaan ke kotak `b`. all = tipenya yang diubah (semua bukaan setipe ikut); selain itu hanya bukaan ini:
 * tipe yang dipakai satu bukaan saja diubah langsung, tipe yang dipakai bersama disalin jadi tipe baru berkode sendiri.
 */
export function resizeOpeningTo(site0: RabSiteModel, h: OpeningHit, b: ElevBox, all: boolean): { site: RabSiteModel; key: string; code: string; fresh: boolean } {
  const { o } = h;
  // Menormalkan daftar tipe & bukaan lama (kolom doors/windows) lebih dulu.
  let site = moveOpeningTo(patchOpeningPlacement(site0, o.room_id, o.opening_idx, o.unit_idx, {}), h, { ...b });
  const width = Math.abs(b.h1 - b.h0 - (h.h1 - h.h0)) > 0.0005 ? (b.h1 - b.h0) / Math.abs(h.k) : o.b - o.a;
  if (o.type.kind !== 'PINTU' && Math.abs(b.z1 - b.z0 - (h.z1 - h.z0)) > 0.0005 && o.type.kind !== 'PAGAR') site = patchOpeningPlacement(site, o.room_id, o.opening_idx, o.unit_idx, { sill: r3(b.z0 - h.base) });
  if (width !== o.b - o.a) site = patchOpeningPlacement(site, o.room_id, o.opening_idx, o.unit_idx, { offset: offsetOf(h, b) });
  const types = openingTypes(site);
  const t = types.find((x) => x.id === o.type.id) ?? o.type;
  // Pintu garasi yang turun mengikuti lantai: tinggi tipe = tinggi gambar dikurangi turunnya.
  const size = leafSize(t, width, Math.max(0.5, b.z1 - b.z0 - (o.sink ?? 0)));
  if (Math.abs(h.z1 - h.z0 - (b.z1 - b.z0)) < 0.0005) size.height = t.height;
  if (width === o.b - o.a) size.width = t.width;
  const key = opKeyOf(o);
  const patchType = (s: RabSiteModel) => ({ ...s, opening_types: types.map((x) => (x.id === t.id ? { ...x, ...size } : x)) });
  if (all || typeUse(site, t.id) <= 1) return { site: patchType(site), key, code: t.code, fresh: false };
  // Tipe yang sudah ada dengan ukuran & bentuk persis sama dipakai lagi.
  const same = (x: RabOpeningType) => JSON.stringify({ ...x, id: '', code: '', name: '' }, Object.keys({ ...x, ...t }).sort()) === JSON.stringify({ ...t, ...size, id: '', code: '', name: '' }, Object.keys({ ...x, ...t }).sort());
  const old = types.find((x) => x.id !== t.id && same(x));
  const nt = old ?? { ...t, ...size, id: rabUid(), code: nextTypeCode(types, t.kind) };
  let nk = key;
  const next: RabSiteModel = {
    ...site,
    opening_types: old ? types : [...types, nt],
    rooms: site.rooms.map((r) => {
      if (r.id !== o.room_id) return r;
      const list = r.openings ?? [];
      const chip = list[o.opening_idx];
      const n = unitsOf(chip);
      const part = (a: number, z: number, type_id: string): RabRoomOpening[] => (z > a ? [{ ...chip, type_id, count: z - a, ...(chip.placements ? { placements: chip.placements.slice(a, z) } : {}) }] : []);
      const u = o.unit_idx;
      // Urutan bukaan dijaga supaya bukaan lain yang letaknya otomatis tidak bergeser.
      const head = part(0, u, chip.type_id);
      const cuts = [...head, ...part(u, u + 1, nt.id), ...part(u + 1, n, chip.type_id)];
      const place = (i: number, k: number): [number, number] => (i < o.opening_idx ? [i, k] : i > o.opening_idx ? [i + cuts.length - 1, k] : k < u ? [i, k] : k === u ? [i + head.length, 0] : [i + head.length + 1, k - u - 1]);
      nk = [r.id, ...place(o.opening_idx, u)].join(':');
      return {
        ...r,
        openings: [...list.slice(0, o.opening_idx), ...cuts, ...list.slice(o.opening_idx + 1)],
        ...(r.arches ? { arches: r.arches.map((a) => {
          const m = /^(\d+):(\d+)$/.exec(a.sit?.on ?? '');
          return m ? { ...a, sit: { ...a.sit!, on: place(Number(m[1]), Number(m[2])).join(':') } } : a;
        }) } : {}),
      };
    }),
  };
  return { site: next, key: nk, code: nt.code, fresh: !old };
}

/** Ubah topian dari kotaknya di gambar. */
export function patchTopian(site: RabSiteModel, t: TopianHit, b: ElevBox): RabSiteModel {
  const tp: RabTopian = { ...t.tp };
  const gap = r3(Math.max(0, (t.tp.gap ?? 0) + b.z0 - t.z0));
  if (gap > 0) tp.gap = gap;
  else delete tp.gap;
  const h = r3(b.z1 - b.z0);
  if (Math.abs(h - (t.z1 - t.z0)) > 0.0005) tp.t = h;
  if (t.side) {
    const d = r3(t.side > 0 ? b.h1 - t.face : t.face - b.h0);
    if (Math.abs(d - tp.depth) > 0.0005) {
      if (tp.pts) tp.pts = tp.pts.map((q) => [q[0], r3((q[1] * d) / (t.tp.depth || 1))] as [number, number]);
      tp.depth = d;
    }
  } else if (!tp.pts) {
    const ds = (b.h1 - b.h0 - (t.h1 - t.h0)) / 2;
    if (Math.abs(ds) > 0.0005) tp.side = r3(Math.max(0, (tp.side ?? TOPIAN_SIDE) + ds));
  }
  return patchOpeningPlacement(site, t.o.room_id, t.o.opening_idx, t.o.unit_idx, { topian: tp });
}

export interface LevelLine {
  id: string;
  z: number;
  name: string;
  /** BASE = ±0,00 (menaikkan rumah), FLOOR = tinggi dinding lantai `floor`, FIX = tidak bisa ditarik. */
  kind: 'BASE' | 'FLOOR' | 'FIX';
  floor?: number;
}

/** Garis tinggi: muka tanah, tiap lantai, dan puncak dinding lantai teratas. */
export function levelLines(site: RabSiteModel, nameOf: (f: number) => string): LevelLine[] {
  const bases = floorBases(site);
  const fl = floorsOf(site);
  const out: LevelLine[] = [{ id: 'tanah', z: 0, name: 'Muka tanah', kind: 'FIX' }];
  fl.forEach((f, i) => out.push({ id: `f${f}`, z: bases.get(f) ?? 0, name: nameOf(f), kind: i ? 'FLOOR' : 'BASE', ...(i ? { floor: fl[i - 1] } : {}) }));
  const top = fl[fl.length - 1];
  if (top != null && site.rooms.some((r) => floorKey(r) === top && !r.area && !isRooftopRoom(site, r))) out.push({ id: 'puncak', z: r3((bases.get(top) ?? 0) + floorWallH(site, top)), name: `Puncak dinding ${nameOf(top)}`, kind: 'FLOOR', floor: top });
  return out;
}

/** ±0,00 naik/turun ke e0 meter dari tanah: semua ruangan ikut, Area lantai terbawah (taman, carport) tetap di tempatnya. */
export function setGroundElev(site: RabSiteModel, e0: number): RabSiteModel {
  const d = r3(e0 - elev0(site));
  if (!d) return site;
  const low = floorsOf(site)[0];
  return {
    ...site,
    elev0: Math.abs(e0) > 0.0005 ? r3(e0) : undefined,
    rooms: site.rooms.map((r) => (!r.area || floorKey(r) !== low ? r : shiftPeil(r, r3((Number(r.peil) || 0) - d)))),
  };
}

export const FLOOR_H_LIM = [2, 8] as const;
/** Tinggi dinding satu lantai (m). Ruangan yang setinggi lantainya ikut; yang sengaja lebih rendah hanya dibatasi. */
export function setFloorWallH(site: RabSiteModel, floor: number, h0: number): RabSiteModel {
  const h = r3(clamp(h0, FLOOR_H_LIM[0], FLOOR_H_LIM[1]));
  const cur = floorWallH(site, floor);
  if (Math.abs(h - cur) < 0.0005) return site;
  const fit = (v: number) => (Math.abs(v - cur) < 0.0015 ? h : Math.min(v, h));
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      if (floorKey(r) !== floor || r.area) return r;
      return { ...r, height: Number(r.height) > 0 ? fit(Number(r.height)) : h, ...(r.side_h ? { side_h: Object.fromEntries(Object.entries(r.side_h).map(([k, v]) => [k, typeof v === 'number' && v > 0 ? fit(v) : v])) as RabRoom['side_h'] } : {}) };
    }),
  };
}

export interface FloorCut {
  key: string;
  room: RabRoom;
  h0: number;
  h1: number;
  /** Lantai jadi & lantai struktur dari tanah (m). */
  z: number;
  zs: number;
}

/** Lantai tiap ruangan yang kena bidang potong. */
export function floorCuts(site: RabSiteModel, ax: OrthoAxes, cut: number): FloorCut[] {
  const pos = layoutSite(site);
  const bases = floorBases(site);
  const out: FloorCut[] = [];
  const dot = (p: Pt, a: [number, number]) => p[0] * a[0] + p[1] * a[1];
  for (const room of site.rooms) {
    const rc = pos.get(room.id);
    if (!rc) continue;
    const P = roomPolyOf(room, rc);
    const xs: number[] = [];
    P.forEach((A, i) => {
      const B = P[(i + 1) % P.length];
      const [da, db] = [dot(A, ax.d), dot(B, ax.d)];
      if (da <= cut !== db <= cut) xs.push(dot(A, ax.u) + ((cut - da) / (db - da)) * (dot(B, ax.u) - dot(A, ax.u)));
    });
    xs.sort((a, b) => a - b);
    const zs = roomElev(site, room, bases);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 0.4) out.push({ key: `${room.id}:${i}`, room, h0: xs[i], h1: xs[i + 1], zs, z: r3(zs + (room.area ? 0 : finishT(site, room))) });
  }
  return out;
}

/** Titik tempel: nilai terdekat dari `to` dalam jarak `tol`, atau null. */
export function snapTo(v: number, to: number[], tol: number): number | null {
  let best: number | null = null;
  for (const x of to) if (Math.abs(x - v) <= tol && (best == null || Math.abs(x - v) < Math.abs(best - v))) best = x;
  return best;
}
