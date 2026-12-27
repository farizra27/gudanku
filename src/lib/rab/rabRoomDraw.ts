/** Tambah Ruangan klik-tarik: tempel ke tepi ruangan lain, ukuran per 5 cm, lalu jadi ruangan biasa. */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { floorKey, layoutFloor } from './rabPlan';
import { openingTypes } from './rabRooms';

export interface Box {
  x: number;
  y: number;
  /** Lebar (m, mendatar). */
  w: number;
  /** Panjang (m, tegak). */
  h: number;
}
export interface NamedBox extends Box {
  id: string;
  name: string;
}

/** Sisi terpendek ruangan yang boleh digambar (m). */
export const MIN_ROOM = 0.5;
/** Jarak tempel ke tepi ruangan (m). */
const REACH = 0.2;
const STEP = 0.05;
const r2 = (v: number) => Math.round(v * 1000) / 1000;

/** Kotak ruangan & Area satu lantai (ruangan yang diputar atau bertitik bebas dilewati: tepinya tidak lurus sumbu). */
export function floorRects(site: RabSiteModel, floor: number): NamedBox[] {
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const pos = layoutFloor(rooms);
  return rooms.flatMap((r) => {
    const p = pos.get(r.id);
    return !p || (r.rot || 0) % 360 !== 0 || (r.poly && r.poly.length !== 4) ? [] : [{ ...p, id: r.id, name: r.name }];
  });
}

const near = (v: number, list: number[]): number | null => {
  let best: number | null = null;
  for (const c of list) if (Math.abs(c - v) <= REACH && (best == null || Math.abs(c - v) < Math.abs(best - v))) best = c;
  return best;
};
const edges = (rs: Box[], ax: 'x' | 'y') => rs.flatMap((r) => (ax === 'x' ? [r.x, r.x + r.w] : [r.y, r.y + r.h]));

/** Satu koordinat: tepi ruangan lantai ini, lalu lantai di bawahnya, lalu kelipatan 5 cm (dari titik awal bila ada). */
function snapAxis(v: number, ax: 'x' | 'y', here: Box[], below: Box[], from?: number): number {
  const e = near(v, edges(here, ax)) ?? near(v, edges(below, ax));
  if (e != null) return r2(e);
  const o = from ?? 0;
  return r2(o + Math.round((v - o) / STEP) * STEP);
}

export function drawBox(here: Box[], below: Box[], a: { x: number; y: number }, b: { x: number; y: number }, square = false): Box {
  const x0 = snapAxis(a.x, 'x', here, below);
  const y0 = snapAxis(a.y, 'y', here, below);
  let x1 = snapAxis(b.x, 'x', here, below, x0);
  let y1 = snapAxis(b.y, 'y', here, below, y0);
  if (square) {
    const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    x1 = r2(x0 + (b.x < a.x ? -s : s));
    y1 = r2(y0 + (b.y < a.y ? -s : s));
  }
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: r2(Math.abs(x1 - x0)), h: r2(Math.abs(y1 - y0)) };
}

/** Ruangan baru sebesar kotak: tinggi, tipe unit & bukaan bawaan sama seperti tombol Tambah Ruangan. */
export function addDrawnRoom(site: RabSiteModel, floor: number, id: string, b: Box): RabSiteModel {
  const types = openingTypes(site);
  const peers = site.rooms.filter((r) => floorKey(r) === floor);
  const like = [...peers].reverse().find((r) => !r.area) ?? site.rooms.filter((r) => !r.area).pop();
  const names = new Set(site.rooms.map((r) => r.name));
  let n = site.rooms.length + 1;
  while (names.has(`Ruang ${n}`)) n++;
  const first = (kind: 'PINTU' | 'JENDELA') => types.filter((t) => t.kind === kind && !t.garage).slice(0, 1).map((t) => ({ type_id: t.id, count: 1 }));
  const room: RabRoom = {
    id,
    name: `Ruang ${n}`,
    floor: peers.length ? peers[0].floor : floor,
    unit_type_id: like?.unit_type_id ?? null,
    width: b.w,
    length: b.h,
    height: like?.height || 3,
    sides: ['LUAR', 'LUAR', 'LUAR', 'LUAR'],
    doors: 0,
    windows: 0,
    openings: [...first('PINTU'), ...first('JENDELA')],
    x: b.x,
    y: b.y,
  };
  return { ...site, opening_types: site.opening_types?.length ? site.opening_types : types, rooms: [...site.rooms, room] };
}
