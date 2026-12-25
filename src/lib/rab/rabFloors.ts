/**
 * Revisi 10 Des malam: daftar lantai bernama & urutan (atas daftar = lantai paling bawah).
 * Lantai disimpan sebagai nomor (kecil = bawah). Naik/turun = tukar nomor dua lantai beserta seluruh isinya.
 */
import type { RabSiteModel } from '@/types/rab';
import { floorKey, floorsOf } from './rabPlan';

export function defaultFloorName(f: number): string {
  if (f >= 1) return `Lantai ${f}`;
  return f === 0 ? 'Basement' : `Basement ${1 - f}`;
}

export function floorName(site: Pick<RabSiteModel, 'floor_names'>, f: number): string {
  return site.floor_names?.[String(f)] || defaultFloorName(f);
}

/** Semua lantai (yang berisi ruangan + lantai kosong bernama), dari bawah ke atas. */
export function floorList(site: RabSiteModel): number[] {
  const set = new Set<number>(floorsOf(site));
  Object.keys(site.floor_names || {}).forEach((k) => Number.isFinite(Number(k)) && set.add(Number(k)));
  if (!set.size) set.add(1);
  return [...set].sort((a, b) => a - b);
}

/** Ganti nomor lantai di semua data yang punya `floor` (ruangan, tangga, area, pagar, objek, catatan, struktur, pipa ...). */
export function remapFloors(site: RabSiteModel, map: Map<number, number>): RabSiteModel {
  const mapF = (v: unknown) => {
    const k = v == null ? 1 : Number(v);
    return map.has(k) ? map.get(k)! : v;
  };
  const out: Record<string, unknown> = { ...site };
  for (const [key, val] of Object.entries(site)) {
    if (!Array.isArray(val)) continue;
    out[key] = val.map((it) => (it && typeof it === 'object' && 'floor' in it ? { ...it, floor: mapF((it as { floor: unknown }).floor) } : it));
  }
  if (site.plumbing) {
    const pl = site.plumbing;
    out.plumbing = {
      ...pl,
      points: pl.points.map((it) => ({ ...it, floor: mapF(it.floor) as number })),
      pipes: pl.pipes.map((it) => ({ ...it, floor: mapF(it.floor) as number })),
    };
  }
  // Revisi 14 Des: nomor lantai rooftop ikut.
  if (site.rooftop && map.has(site.rooftop.floor)) out.rooftop = { ...site.rooftop, floor: map.get(site.rooftop.floor)! };
  // Jarak begel per titik: nomor lantai ada di kuncinya.
  const rebar = site.structure?.rebar;
  if (rebar?.own || rebar?.own_d) {
    const remap = (own: Record<string, number>) => Object.fromEntries(Object.entries(own).map(([k, v]) => [k.replace(/^(\w+)\|(-?\d+)\|/, (_, a, f) => `${a}|${mapF(Number(f))}|`), v]));
    out.structure = { ...site.structure!, rebar: { ...rebar, ...(rebar.own ? { own: remap(rebar.own) } : {}), ...(rebar.own_d ? { own_d: remap(rebar.own_d) } : {}) } };
  }
  return out as unknown as RabSiteModel;
}

/** Revisi 14 Des: Rooftop selalu paling atas dan tidak bisa dipindah. */
export const isRooftopFloor = (site: Pick<RabSiteModel, 'rooftop'>, f: number) => site.rooftop?.floor === f;

/** Tukar lantai f dengan tetangganya (dir -1 = turun / ke atas daftar, +1 = naik). Nama ikut lantainya. */
export function moveFloor(site: RabSiteModel, f: number, dir: -1 | 1): RabSiteModel {
  const list = floorList(site);
  const i = list.indexOf(f);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return site;
  const g = list[j];
  if (isRooftopFloor(site, f) || isRooftopFloor(site, g)) return site;
  const names = { ...(site.floor_names || {}) };
  const nf = floorName(site, f);
  const ng = floorName(site, g);
  names[String(g)] = nf;
  names[String(f)] = ng;
  const next = remapFloors(site, new Map([[f, g], [g, f]]));
  return { ...next, floor_names: names };
}

export function addFloor(site: RabSiteModel, where: 'top' | 'bottom'): { site: RabSiteModel; floor: number } {
  const list = floorList(site);
  if (where === 'top' && site.rooftop) {
    // Lantai baru disisipkan tepat di bawah Rooftop; Rooftop naik satu nomor.
    const rf = site.rooftop.floor;
    const names = { ...(site.floor_names || {}) };
    const rname = floorName(site, rf);
    const moved = remapFloors(site, new Map([[rf, rf + 1]]));
    delete names[String(rf)];
    names[String(rf + 1)] = rname;
    names[String(rf)] = defaultFloorName(Math.max(1, rf));
    return { site: { ...moved, floor_names: names }, floor: rf };
  }
  const f = where === 'top' ? list[list.length - 1] + 1 : list[0] - 1;
  return { site: { ...site, floor_names: { ...(site.floor_names || {}), [String(f)]: where === 'top' ? defaultFloorName(Math.max(1, f)) : defaultFloorName(Math.min(0, f)) } }, floor: f };
}

export function renameFloor(site: RabSiteModel, f: number, name: string): RabSiteModel {
  return { ...site, floor_names: { ...(site.floor_names || {}), [String(f)]: name.trim() || defaultFloorName(f) } };
}

/** Hapus lantai kosong (tanpa ruangan). */
export function removeEmptyFloor(site: RabSiteModel, f: number): RabSiteModel {
  if (site.rooms.some((r) => floorKey(r) === f)) return site;
  const names = { ...(site.floor_names || {}) };
  delete names[String(f)];
  return { ...site, floor_names: names };
}

const floorOfItem = (it: unknown): number | undefined => {
  if (!it || typeof it !== 'object' || !('floor' in it)) return undefined;
  const v = (it as { floor: unknown }).floor;
  return v == null ? 1 : Number(v);
};

/** Isi sebuah lantai (untuk teks konfirmasi hapus). */
export function floorContents(site: RabSiteModel, f: number): { rooms: number; stairs: number; other: number } {
  let other = 0;
  for (const [key, val] of Object.entries(site)) {
    if (!Array.isArray(val) || key === 'rooms' || key === 'stairs') continue;
    other += val.filter((it) => floorOfItem(it) === f).length;
  }
  if (site.plumbing) other += [...site.plumbing.points, ...site.plumbing.pipes].filter((it) => floorOfItem(it) === f).length;
  return {
    rooms: site.rooms.filter((r) => floorOfItem(r) === f).length,
    stairs: (site.stairs || []).filter((r) => floorOfItem(r) === f).length,
    other,
  };
}

/**
 * Revisi 11 Des: hapus satu lantai beserta SELURUH isinya (ruangan, tangga, area, objek, kolom manual, balok, pipa, catatan ...).
 * Lantai di atasnya turun satu nomor (atau basement di bawahnya naik satu) supaya nomor lantai tetap berurutan.
 */
export function deleteFloor(site: RabSiteModel, f: number): RabSiteModel {
  const list = floorList(site);
  if (list.length <= 1 || !list.includes(f)) return site;
  const dropRoof = isRooftopFloor(site, f);
  const out: Record<string, unknown> = { ...site };
  for (const [key, val] of Object.entries(site)) {
    if (!Array.isArray(val)) continue;
    out[key] = val.filter((it) => floorOfItem(it) !== f);
  }
  if (site.plumbing) {
    const gone = new Set(site.plumbing.points.filter((it) => floorOfItem(it) === f).map((p) => p.id));
    out.plumbing = {
      ...site.plumbing,
      points: site.plumbing.points.filter((it) => !gone.has(it.id)),
      pipes: site.plumbing.pipes.filter((it) => floorOfItem(it) !== f),
    };
  }
  const names = { ...(site.floor_names || {}) };
  delete names[String(f)];
  let next: RabSiteModel = { ...(out as unknown as RabSiteModel), floor_names: names };
  if (dropRoof) next = { ...next, rooftop: undefined };
  // Rapatkan nomor: lantai >= 1 di atas f turun; basement di bawah f (f <= 0) naik.
  const rest = list.filter((g) => g !== f);
  const shift = new Map<number, number>();
  for (const g of rest) {
    if (f >= 1 && g > f) shift.set(g, g - 1);
    if (f <= 0 && g < f) shift.set(g, g + 1);
  }
  if (shift.size) {
    const order = [...shift.keys()].sort((a, b) => (f >= 1 ? a - b : b - a));
    const nn: Record<string, string> = { ...next.floor_names };
    for (const g of order) {
      const to = shift.get(g)!;
      const custom = site.floor_names?.[String(g)];
      delete nn[String(g)];
      if (custom && custom !== defaultFloorName(g)) nn[String(to)] = custom;
      else delete nn[String(to)];
    }
    next = { ...remapFloors(next, shift), floor_names: nn };
  }
  if (next.floor_names && !Object.keys(next.floor_names).length) next = { ...next, floor_names: undefined };
  return next;
}
