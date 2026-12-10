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
  return out as unknown as RabSiteModel;
}

/** Tukar lantai f dengan tetangganya (dir -1 = turun / ke atas daftar, +1 = naik). Nama ikut lantainya. */
export function moveFloor(site: RabSiteModel, f: number, dir: -1 | 1): RabSiteModel {
  const list = floorList(site);
  const i = list.indexOf(f);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return site;
  const g = list[j];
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
