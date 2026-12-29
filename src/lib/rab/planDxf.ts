/** Unduh DXF denah semua lantai (dipakai preview Denah dan halaman DWG Editor). */
import type { DimMode, RabSiteModel } from '@/types/rab';
import { drawFloor, floorsOf, toDxf, unitCopiesFor, viewSite } from './rabPlan';
import { dimensionPrimsMulti, notePrims } from './rabPlanExtras';
import { measurePrims } from './rabMeasure';
import { beamFiltersFor, beamPrims, structurePrims } from './rabStructure';

/** Mode dimensi yang tersimpan di denah. */
export const siteDimModes = (site: RabSiteModel): DimMode[] => site.dim_modes ?? [site.dim_mode ?? 'INTERSECTION'];

/** Tahap 5: sloof / balok lantai / ring atap sesuai filter yang dinyalakan di Editor DWG. */
export const shownBeams = (site: RabSiteModel, f: number, pos: ReturnType<typeof drawFloor>['pos']) =>
  site.beam_view?.length ? beamFiltersFor(site, f).filter((k) => site.beam_view!.includes(k)).flatMap((k) => beamPrims(site, f, k, pos)) : [];

export function downloadPlanDxf(site: RabSiteModel, title: string, showDims = site.show_dims ?? true, dimModes = siteDimModes(site)) {
  const es = viewSite(site, 'export');
  const dxf = toDxf(
    floorsOf(site).map((f) => {
      const dr = drawFloor(es, f);
      return { floor: f, d: { ...dr, prims: [...structurePrims(es, f), ...shownBeams(es, f, dr.pos), ...dr.prims, ...(showDims ? [...dimensionPrimsMulti(site, f, dimModes), ...measurePrims(es, f)] : []), ...notePrims(es, f), ...unitCopiesFor(es, f, dr).prims] } };
    })
  );
  const url = URL.createObjectURL(new Blob([dxf], { type: 'application/dxf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `Denah ${title}.dxf`.replace(/[\\/:*?"<>|]/g, '-');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
