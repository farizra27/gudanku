/**
 * 27 Des: setelan bersama grup ruangan. Nilai grup ditulis ke setelan milik tiap ruangan yang tersambung (dan diputus dari
 * nilai universal proyek), jadi 3D, gambar & RAB membacanya seperti biasa. Ruangan yang diubah sendiri otomatis terputus.
 */
import type { RabElecDevice, RabRoom, RabRoomGroup, RabRoomPaint, RabSiteModel } from '@/types/rab';
import { withElecZ, zRange } from './rabElec';
import { patchDevice } from './rabElecEdit';
import { floorBases, roomElevCm, setRoomsElevCm } from './rabElevation';
import { pointInPoly, type Pt } from './rabGeom';
import { cleanGroups, groupById, groupsOf, patchGroup, setGroupRooms } from './rabGroup';
import { handleFromKey, handleKey } from './rabHandle';
import { doorHandle, roomDoors, setDoorHandle } from './rabHandleSet';
import { KELVIN_MAX, KELVIN_MIN, LAMP_TYPES, WATT_MAX } from './rabLamp';
import { lightKelvin, lightKind, lightWatt, roomLights, type RoomLight, type WattKey } from './rabLights';
import { normHex, PAINT_OUT_DEFAULT, paintInParent } from './rabPaint';
import { splitPaintParts } from './rabPaintFaces';
import { valveZ } from './rabPipeNet';
import { patchValve, valveEdit } from './rabPipeShift';
import { floorKey, floorsOf, layoutSite, roomPolyOf } from './rabPlan';
import { ceilingCanFollow, ceilingCm, elecZKind, type ElecZKind } from './rabUniversal';

/** `elev|<lantai>`, `watt|<jenis>`, `z|<SAKLAR…>`, atau nama tunggal. Elevasi, plafon & tinggi alat dalam cm. */
export type GroupKey = `elev|${number}` | 'paint_in' | 'paint_out' | `watt|${WattKey}` | 'kelvin' | 'ceiling' | `z|${ElecZKind}` | 'valve' | 'handle';
export type GroupValue = number | string;

const r1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Warna → hex baku; gagang pintu → teks bakunya; angka dibatasi. null = tidak sah. */
function cleanValue(key: GroupKey, v: GroupValue): GroupValue | null {
  if (typeof v === 'number') return groupLimit(key, v);
  return key === 'handle' ? (handleFromKey(v) ? v : null) : normHex(v);
}

/** Batas isian tiap setelan angka. */
export function groupLimit(key: GroupKey, v: number): number {
  if (key === 'kelvin') return clamp(Math.round(v), KELVIN_MIN, KELVIN_MAX);
  if (key.startsWith('watt|')) return clamp(v, 1, key === 'watt|LED' ? 60 : WATT_MAX);
  if (key === 'ceiling') return clamp(v, 0, 300);
  if (key === 'valve') return clamp(v, 10, 300);
  if (key.startsWith('z|')) return clamp(v, 1, 600);
  return Math.round(v);
}

/** Jenis lampu yang dipakai ruangan-ruangan ini, urut daftar baku. */
export function groupWattKeys(rooms: RabRoom[]): WattKey[] {
  const used = new Set(rooms.flatMap((r) => roomLights(r).map(lightKind)));
  return ([...LAMP_TYPES, 'LED'] as WattKey[]).filter((k) => used.has(k));
}

const TAPS = new Set(['KRAN', 'SHOWER', 'KRAN_WC']);
const valveCache = new WeakMap<RabSiteModel, Set<string>>();
/** Ruangan yang punya kran / shower, jadi punya ball valve sendiri. */
function valveRooms(site: RabSiteModel): Set<string> {
  const hit = valveCache.get(site);
  if (hit) return hit;
  const out = new Set<string>();
  const taps = (site.furniture || []).filter((f) => TAPS.has(f.kind));
  if (taps.length) {
    const pos = layoutSite(site);
    const polys = site.rooms.flatMap((r) => {
      const rc = pos.get(r.id);
      return rc ? [{ id: r.id, f: floorKey(r), p: roomPolyOf(r, rc) as Pt[] }] : [];
    });
    for (const t of taps) {
      const o = polys.find((q) => q.f === (t.floor ?? 1) && pointInPoly(q.p, t.x, t.y));
      if (o) out.add(o.id);
    }
  }
  valveCache.set(site, out);
  return out;
}

interface Item {
  id: string;
  v: GroupValue;
  /** Nilai yang seharusnya bila ikut grup (dibatasi tinggi dinding, dll.). */
  fit: (v: GroupValue) => GroupValue;
  put: (s: RabSiteModel, v: GroupValue) => RabSiteModel;
}
const same = (a: GroupValue, b: GroupValue) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.06 : a === b);

const baseCache = new WeakMap<RabSiteModel, Map<number, number>>();
const basesOf = (site: RabSiteModel) => {
  const b = baseCache.get(site) ?? floorBases(site);
  baseCache.set(site, b);
  return b;
};

const allSides = (r: RabRoom, hex: string) => Object.fromEntries(r.sides.map((_, i) => [String(i), hex]));
function paintRoom(r: RabRoom, out: boolean, hex: string): RabRoomPaint {
  const p = r.paint || {};
  const inside = { all: hex, sides: allSides(r, hex), beam_in: allSides(r, hex) };
  if (!out) return { ...p, ...inside, in_free: r.sides.map((_, i) => i) };
  return { ...p, ...(r.area ? inside : {}), ext: allSides(r, hex), beam: allSides(r, hex), slab: allSides(r, hex), slab_under: hex, parapet: { ...p.parapet, out: { '*': hex } } };
}
/** Warna yang mewakili ruangan; '' = beragam. */
function roomColor(site: RabSiteModel, r: RabRoom, out: boolean): string {
  const p = r.paint;
  const parent = out ? (normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT) : paintInParent(site, r);
  const uni = !out && !!normHex(site.universal?.paint_in);
  const c = new Set(r.sides.map((_, i) => (uni && !p?.in_free?.includes(i) ? parent : (normHex((out ? p?.ext : p?.sides)?.[String(i)]) ?? parent))));
  return c.size === 1 ? [...c][0] : '';
}

/** Hal-hal di ruangan ini yang diatur oleh `key`. Kosong = tidak ada (mis. tidak punya lampu). */
function items(site: RabSiteModel, r: RabRoom, key: GroupKey): Item[] {
  if (key === 'paint_in' || key === 'paint_out') {
    const out = key === 'paint_out';
    if (!out && r.area) return [];
    return [
      {
        id: key,
        v: roomColor(site, r, out),
        fit: (v) => v,
        put: (s, v) => {
          const b = splitPaintParts(s);
          return { ...b, rooms: b.rooms.map((x) => (x.id === r.id ? { ...x, paint: paintRoom(x, out, String(v)) } : x)) };
        },
      },
    ];
  }
  if (key === 'kelvin' || key.startsWith('watt|')) {
    const kelvin = key === 'kelvin';
    const mine = (l: RoomLight) => (kelvin ? !l.led?.rgb : key === `watt|${lightKind(l)}`);
    return roomLights(r)
      .filter(mine)
      .map((l) => ({
        id: l.key,
        v: kelvin ? lightKelvin(site, l) : lightWatt(site, l),
        fit: (v) => v,
        put: (s, v) => l.put(s, kelvin ? { kelvin: Number(v), kelvin_free: true } : { watt: Number(v), watt_free: true }),
      }));
  }
  if (key === 'ceiling')
    return ceilingCanFollow(site, r)
      ? [{ id: key, v: ceilingCm(site, r), fit: (v) => v, put: (s, v) => ({ ...s, rooms: s.rooms.map((x) => (x.id === r.id ? { ...x, ceiling_cm: Number(v) || undefined, ceiling_free: true } : x)) }) }]
      : [];
  if (key === 'valve') {
    if (!valveRooms(site).has(r.id)) return [];
    const k = `ruangan:${r.id}`;
    return [{ id: key, v: r1(valveZ(site, valveEdit(site, k)) * 100), fit: (v) => v, put: (s, v) => patchValve(s, k, { z: Number(v) / 100, z_free: true }) }];
  }
  if (key === 'handle')
    return roomDoors(site, r).map((d) => ({
      id: `${d.opening_idx}:${d.unit_idx}`,
      v: handleKey(doorHandle(site, d)),
      fit: (v) => v,
      put: (s, v) => {
        const h = handleFromKey(String(v));
        return h ? setDoorHandle(s, r.id, d, h, true) : s;
      },
    }));
  if (key.startsWith('z|'))
    return (r.elec || [])
      .filter((d) => elecZKind(d) === key.slice(2))
      .map((d: RabElecDevice) => {
        const [a, b] = zRange(site, r, d);
        const fit = (v: GroupValue) => r1(clamp(Number(v), a * 100, b * 100));
        return { id: d.id, v: r1(withElecZ(site, r, d).z * 100), fit, put: (s, v) => patchDevice(s, d.id, { z: Number(fit(v)) / 100, z_free: true }) };
      });
  // Elevasi
  return floorKey(r) === Number(key.slice(5)) ? [{ id: key, v: roomElevCm(site, r, basesOf(site)), fit: (v) => v, put: (s, v) => setRoomsElevCm(s, [r.id], Number(v)) }] : [];
}

const roomsOf = (site: RabSiteModel, g: RabRoomGroup) => {
  const ids = new Set(g.room_ids);
  return site.rooms.filter((r) => ids.has(r.id));
};
export const isLinked = (g: RabRoomGroup, key: GroupKey, roomId: string) => !g.free?.[key]?.includes(roomId);

export interface RoomSetting {
  room: RabRoom;
  linked: boolean;
  /** null = nilainya beragam di dalam ruangan ini. */
  value: GroupValue | null;
}
export interface GroupSetting {
  /** Nilai bersama; null = ruangan yang tersambung masih berbeda-beda. */
  value: GroupValue | null;
  /** Sudah pernah diatur lewat grup (hal baru di ruangan akan mengikutinya). */
  on: boolean;
  rooms: RoomSetting[];
}

const common = (l: Item[]): GroupValue | null => (l.length && l[0].v !== '' && l.every((x) => same(x.v, l[0].v)) ? l[0].v : null);

/** Keadaan satu setelan untuk panel: nilai bersama + tiap ruangan yang memilikinya. */
export function groupSetting(site: RabSiteModel, g: RabRoomGroup, key: GroupKey): GroupSetting {
  const rows = roomsOf(site, g).flatMap((room) => {
    const l = items(site, room, key);
    return l.length ? [{ room, linked: isLinked(g, key, room.id), value: common(l), l }] : [];
  });
  const set = g.set?.[key];
  const linked = rows.filter((r) => r.linked).flatMap((r) => r.l);
  return { value: set ?? common(linked), on: set != null, rooms: rows.map(({ room, linked: k, value }) => ({ room, linked: k, value })) };
}

function write(site: RabSiteModel, roomIds: string[], key: GroupKey, v: GroupValue): RabSiteModel {
  if (key.startsWith('elev|')) {
    const f = Number(key.slice(5));
    const ids = site.rooms.filter((r) => roomIds.includes(r.id) && floorKey(r) === f).map((r) => r.id);
    return ids.length ? setRoomsElevCm(site, ids, Number(v)) : site;
  }
  return site.rooms.filter((r) => roomIds.includes(r.id)).reduce((s, r) => items(site, r, key).reduce((t, it) => it.put(t, v), s), site);
}

const drop = <T,>(rec: Record<string, T> | undefined, k: string): Record<string, T> | undefined => {
  const out = Object.fromEntries(Object.entries(rec || {}).filter(([x]) => x !== k));
  return Object.keys(out).length ? out : undefined;
};
const setFree = (g: RabRoomGroup, key: GroupKey, ids: string[]): Partial<RabRoomGroup> => ({ free: ids.length ? { ...g.free, [key]: ids } : drop(g.free, key) });

/** Atur nilai grup: ditulis ke semua ruangan yang tersambung. */
export function setGroupValue(site: RabSiteModel, id: string, key: GroupKey, v: GroupValue): RabSiteModel {
  const g = groupById(site, id);
  if (!g) return site;
  const val = cleanValue(key, v);
  if (val == null) return site;
  const ids = g.room_ids.filter((x) => isLinked(g, key, x));
  let next = write(site, ids, key, val);
  // Pilihan sementara boleh memuat grup utuh: nilainya menjadi nilai grup itu juga, supaya sambungannya tidak putus.
  for (const h of groupsOf(site))
    if (h.id !== id && h.room_ids.every((x) => ids.includes(x))) next = patchGroup(next, h.id, { free: drop(h.free, key), ...(key.startsWith('elev|') ? {} : { set: { ...h.set, [key]: val } }) });
  // Elevasi tidak disimpan di grup: lantai atas ikut naik bersama lantai bawahnya, jadi nilainya dibaca dari ruangannya.
  return key.startsWith('elev|') ? next : patchGroup(next, id, { set: { ...g.set, [key]: val } });
}

/** Nilai satu ruangan yang sudah diputus. */
export function setRoomValue(site: RabSiteModel, roomId: string, key: GroupKey, v: GroupValue): RabSiteModel {
  const val = cleanValue(key, v);
  return val == null ? site : write(site, [roomId], key, val);
}

/** Putuskan (nilainya tetap) atau sambungkan lagi (memakai nilai grup). */
export function linkRoom(site: RabSiteModel, id: string, key: GroupKey, roomIds: string[], linked: boolean): RabSiteModel {
  const g = groupById(site, id);
  if (!g) return site;
  const rest = (g.free?.[key] || []).filter((x) => !roomIds.includes(x));
  if (!linked) return patchGroup(site, id, setFree(g, key, [...rest, ...roomIds]));
  const v = groupSetting(site, g, key).value;
  return patchGroup(v == null ? site : write(site, roomIds, key, v), id, setFree(g, key, rest));
}

const keysOf = (g: RabRoomGroup) => Object.keys(g.set || {}) as GroupKey[];

/** Ubah anggota grup; ruangan yang baru masuk memakai setelan grup yang sudah ada. */
export function changeRooms(site: RabSiteModel, id: string, roomIds: string[]): RabSiteModel {
  const g = groupById(site, id);
  if (!g) return site;
  const fresh = roomIds.filter((x) => !g.room_ids.includes(x));
  let next = setGroupRooms(site, id, roomIds);
  if (groupById(next, id)) for (const k of keysOf(g)) if (fresh.length) next = write(next, fresh, k, g.set![k]);
  return next;
}

const paintSig = (r: RabRoom, out: boolean): string[] => {
  const p = r.paint;
  if (!p) return [];
  const flat = (n: string, o?: Record<string, string>) => Object.entries(o || {}).map(([k, v]) => `${n}${k}${normHex(v)}`);
  const inside = [...flat('s', p.sides), `a${normHex(p.all)}`, ...flat('i', p.beam_in)];
  return out ? [...flat('e', p.ext), ...flat('b', p.beam), ...flat('d', p.slab), `u${normHex(p.slab_under)}`, ...(r.area ? inside : [])] : [...inside, ...(p.in_free || []).map((i) => `f${i}`)];
};

/**
 * Dipanggil setiap denah diubah dari editor: ruangan yang setelannya diubah sendiri dikeluarkan dari sambungan itu,
 * dan benda baru (mis. lampu yang baru dipasang) langsung memakai nilai grup.
 */
export function carryGroups(prev: RabSiteModel, raw: RabSiteModel): RabSiteModel {
  let next = cleanGroups(raw);
  if (!next.room_groups?.length || !prev.room_groups?.length) return next;
  const old = new Map(prev.rooms.map((r) => [r.id, r]));
  const pipes = prev.pipe_edits !== raw.pipe_edits || prev.furniture !== raw.furniture;
  const uni = prev.universal !== raw.universal;
  for (const g0 of groupsOf(next)) {
    const was = groupById(prev, g0.id);
    if (!was) continue;
    const changed = roomsOf(next, g0).filter((r) => was.room_ids.includes(r.id) && old.has(r.id) && old.get(r.id) !== r);
    for (const key of keysOf(g0)) {
      const v = g0.set![key];
      // Nilai grupnya sendiri yang baru diganti: sudah ditulis ke semua ruangan.
      if (was.set?.[key] !== v) continue;
      const list = key === 'valve' ? (pipes ? roomsOf(next, g0) : []) : uni ? roomsOf(next, g0) : changed;
      for (const r of list) {
        const o = old.get(r.id);
        const g = groupById(next, g0.id)!;
        if (!o || !isLinked(g, key, r.id) || !isLinked(was, key, r.id)) continue;
        let own = false;
        let fresh = false;
        if (key === 'paint_in' || key === 'paint_out') {
          if (o.paint !== r.paint) {
            const [a, b] = [new Set(paintSig(o, key === 'paint_out')), paintSig(r, key === 'paint_out')];
            own = a.size !== b.length || b.some((x) => !a.has(x));
          }
          fresh = !own && r.sides.length > o.sides.length;
        } else {
          const before = new Map(items(prev, o, key).map((x) => [x.id, x]));
          for (const it of items(next, r, key)) {
            if (same(it.v, it.fit(v))) continue;
            const p = before.get(it.id);
            if (p && same(p.v, p.fit(v)) && it.fit(v) === p.fit(v)) own = true;
            else fresh = true;
          }
        }
        if (own) next = patchGroup(next, g.id, setFree(g, key, [...(g.free?.[key] || []), r.id]));
        else if (fresh) next = write(next, [r.id], key, v);
      }
    }
    next = carryElev(prev, next, was, g0.id);
  }
  return next;
}

/** Elevasi: bila semula sama lalu hanya sebagian yang berubah, yang berubah itu diputus. */
function carryElev(prev: RabSiteModel, next: RabSiteModel, was: RabRoomGroup, id: string): RabSiteModel {
  if (prev.rooms === next.rooms && prev.elev0 === next.elev0) return next;
  const [ba, bb] = [basesOf(prev), basesOf(next)];
  for (const f of floorsOf(next)) {
    const key: GroupKey = `elev|${f}`;
    const g = groupById(next, id)!;
    const rows = roomsOf(next, g).flatMap((r) => {
      const o = prev.rooms.find((x) => x.id === r.id);
      return floorKey(r) === f && o && floorKey(o) === f && was.room_ids.includes(r.id) && isLinked(g, key, r.id) && isLinked(was, key, r.id) ? [{ id: r.id, a: roomElevCm(prev, o, ba), b: roomElevCm(next, r, bb) }] : [];
    });
    if (rows.length < 2 || rows.some((x) => x.a !== rows[0].a) || rows.every((x) => x.b === rows[0].b)) continue;
    const stay = rows.some((x) => x.a === x.b) ? rows[0].a : rows[0].b;
    next = patchGroup(next, id, setFree(g, key, [...(g.free?.[key] || []), ...rows.filter((x) => x.b !== stay).map((x) => x.id)]));
  }
  return next;
}
