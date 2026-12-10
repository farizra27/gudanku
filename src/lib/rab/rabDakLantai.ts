/**
 * Revisi 10 Des malam: pindah dari aturan lama "dak di atas ruangan" ke "Ruangan Dak Lantai"
 * (dak = lantai ruangan itu sendiri; void dibuat di ruangan lantai atas).
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { floorKey, floorsOf, layoutSite, roomPolyOf } from './rabPlan';
import { pointInPoly } from './rabGeom';
import { structureSummary } from './rabStructure';

export interface DakLantaiPreview {
  next: RabSiteModel;
  /** Luas dak total (m²) sebelum & sesudah. */
  before: number;
  after: number;
  /** Bentuk dak/void yang dipindah ke ruangan lantai atas, dan yang tidak punya ruangan di atasnya (dibuang). */
  moved: number;
  dropped: string[];
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const slabTotal = (s: RabSiteModel) => Math.round(structureSummary(s).floors.reduce((a, f) => a + f.slab_area, 0) * 100) / 100;

export function previewDakLantai(site: RabSiteModel): DakLantaiPreview {
  const pos = layoutSite(site);
  const floors = floorsOf(site);
  const rooms: RabRoom[] = site.rooms.map((r) => {
    const { slab: _drop, inner_slab_polygon: _i, voids: _v, ...rest } = r;
    void _drop;
    void _i;
    void _v;
    return rest as RabRoom;
  });
  let moved = 0;
  const dropped: string[] = [];
  for (const r of site.rooms) {
    if (!r.inner_slab_polygon && !r.voids?.length) continue;
    const rc = pos.get(r.id);
    const above = floors.find((f) => f > floorKey(r));
    if (!rc || above == null) {
      dropped.push(r.name);
      continue;
    }
    const poly = roomPolyOf(r, rc);
    const cx = poly.reduce((a, q) => a + q[0], 0) / poly.length;
    const cy = poly.reduce((a, q) => a + q[1], 0) / poly.length;
    const target = site.rooms.find((t) => {
      const tr = pos.get(t.id);
      return floorKey(t) === above && tr && pointInPoly(roomPolyOf(t, tr), cx, cy);
    });
    const trc = target ? pos.get(target.id) : null;
    const k = target ? rooms.findIndex((x) => x.id === target.id) : -1;
    if (!target || !trc || k < 0) {
      dropped.push(r.name);
      continue;
    }
    const shift = <T extends { x: number; y: number }>(q: T): T => ({ ...q, x: r3(q.x + rc.x - trc.x), y: r3(q.y + rc.y - trc.y) });
    rooms[k] = {
      ...rooms[k],
      ...(r.inner_slab_polygon ? { inner_slab_polygon: r.inner_slab_polygon.map(shift) } : {}),
      ...(r.voids?.length ? { voids: [...(rooms[k].voids || []), ...r.voids.map((v) => ({ ...v, pts: v.pts.map(shift) }))] } : {}),
    };
    moved++;
  }
  const next: RabSiteModel = { ...site, dak_lantai: true, rooms };
  return { next, before: slabTotal(site), after: slabTotal(next), moved, dropped };
}
