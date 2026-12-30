/** Memasang elemen Taman & Kolam dari halaman Ruangan & Ukuran (tanpa kanvas): diletakkan di kanan bangunan dan elemen yang sudah ada. */
import type { LandKind, RabSiteModel } from '@/types/rab';
import { landOf, newLand, saveLand } from './rabLand';
import { landPoly } from './rabLandGeom';
import { floorKey, floorsOf, layoutSite, roomPolyOf } from './rabPlan';

const GAP = 1;
export function addLandBeside(site: RabSiteModel, k: { kind: LandKind; mat?: string }, id: string): { site: RabSiteModel; id: string } {
  const floors = floorsOf(site);
  const floor = floors.includes(1) || !floors.length ? 1 : Math.min(...floors);
  const pos = layoutSite(site);
  const pts = [
    ...site.rooms.filter((r) => floorKey(r) === floor && pos.get(r.id)).flatMap((r) => roomPolyOf(r, pos.get(r.id)!)),
    ...landOf(site, floor).flatMap(landPoly),
    ...(site.areas || []).filter((a) => (a.floor ?? 1) === floor).flatMap((a) => [[a.x, a.y], [a.x + a.w, a.y + a.h]]),
  ];
  const e = newLand(k.kind, floor, 0, 0, id, k.mat);
  const x = pts.length ? Math.max(...pts.map((p) => p[0])) + GAP + e.w / 2 : e.w / 2;
  const y = pts.length ? Math.min(...pts.map((p) => p[1])) + e.l / 2 : e.l / 2;
  return { site: saveLand(site, { ...e, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }), id };
}
