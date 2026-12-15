/** Revisi 14 Des: nama furnitur = [nama furnitur] + [nama ruangan tempat furnitur diletakkan]. */
import type { RabFurniture, RabSiteModel } from '@/types/rab';
import { floorKey, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { pointInPoly } from './rabGeom';
import { FURNITURE_LABEL, furnAsset } from './rabFurniture';

export function furnitureBaseName(f: RabFurniture): string {
  if (f.kind === 'ASET') return furnAsset(f)?.name || 'Aset';
  return FURNITURE_LABEL[f.kind] || f.kind;
}

/** Ruangan (lantai sama) yang memuat titik tengah furnitur; ruangan terkecil bila bertumpuk. */
export function furnitureRoom(site: RabSiteModel, f: RabFurniture, pos: Map<string, Rect> = layoutSite(site)) {
  let best: { name: string; area: number; isArea: boolean } | null = null;
  for (const r of site.rooms) {
    if (floorKey(r) !== (f.floor ?? 1)) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    if (!pointInPoly(roomPolyOf(r, rc), f.x, f.y)) continue;
    const area = rc.w * rc.h;
    if (!best || area < best.area) best = { name: r.name, area, isArea: !!r.area };
  }
  return best;
}

export function furnitureName(site: RabSiteModel, f: RabFurniture, pos?: Map<string, Rect>): string {
  const base = furnitureBaseName(f);
  const r = furnitureRoom(site, f, pos);
  if (!r) return base;
  const prefix = r.isArea ? (/^area\b/i.test(r.name) ? '' : 'Area ') : /^ruang/i.test(r.name) ? '' : 'Ruangan ';
  return `${base} ${prefix}${r.name}`;
}
