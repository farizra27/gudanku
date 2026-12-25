/**
 * Update 22 Des malam: sloof & pondasi yang keluar dari tanah dan tampak dari luar bangunan. Bila diaktifkan
 * (site.paint_base) mukanya diplester, diaci & dicat: digambar di 3D mode Dicat dan dihitung di RAB.
 */
import type { RabBaseFinish, RabSiteModel } from '@/types/rab';
import { floorKey, floorsOf, layoutSite, roomPolyOf } from './rabPlan';
import { buildingCenter, elev0, groundAt } from './rabElevation';
import { peilAt } from './rabPeil';
import { pointInPoly, sideFromTo, type Pt } from './rabGeom';
import { sloofSegments, structureOf } from './rabStructure';

export interface BaseFace {
  /** Luas muka tampak (m²), panjangnya (m') dan tinggi rata-ratanya (m). */
  area: number;
  len: number;
  h: number;
  /** Bagian luas itu: muka sloof & muka pondasi di bawahnya (m²). */
  sloof: number;
  pondasi: number;
}

export const BASE_PARTS: [RabBaseFinish, string][] = [['SLOOF', 'Sloof'], ['PONDASI', 'Pondasi']];
/** Nyalakan / matikan satu bagian atau pekerjaan. */
export function toggleBase(site: RabSiteModel, k: RabBaseFinish): RabSiteModel {
  const cur = site.paint_base;
  const off = baseOn(site, k) ? [...(cur?.off || []), k] : (cur?.off || []).filter((x) => x !== k);
  return { ...site, paint_base: { ...(cur?.color ? { color: cur.color } : {}), ...(off.length ? { off } : {}) } };
}
export const BASE_STEPS: [RabBaseFinish, string][] = [['PLESTER', 'Plester'], ['ACI', 'Aci'], ['ALKALI', 'Amplas & alkali'], ['CAT', 'Cat']];

/** Bagian / tahap ini dikerjakan? */
export const baseOn = (site: Pick<RabSiteModel, 'paint_base'>, k: RabBaseFinish) => !!site.paint_base && !site.paint_base.off?.includes(k);
/** Luas yang dikerjakan (m²) menurut bagian yang aktif. */
export const baseArea = (site: Pick<RabSiteModel, 'paint_base'>, f: BaseFace) => Math.round(((baseOn(site, 'SLOOF') ? f.sloof : 0) + (baseOn(site, 'PONDASI') ? f.pondasi : 0)) * 100) / 100;

/** Muka luar sloof & pondasi di atas tanah. Sisi Dempet Tetangga tidak dihitung (tidak tampak). */
export function exposedBase(site: RabSiteModel): BaseFace {
  const pos = layoutSite(site);
  const low = floorsOf(site)[0];
  const st = structureOf(site);
  const c = buildingCenter(site);
  const top = elev0(site);
  const rooms = site.rooms
    .filter((r) => !r.area && !r.view_hidden && floorKey(r) === low && pos.get(r.id))
    .map((r) => {
      const pl = roomPolyOf(r, pos.get(r.id)!);
      const nb = r.sides.flatMap((s, i) => {
        const [a, b] = sideFromTo(pl.length, i);
        return s === 'DEMPET_TETANGGA' && pl[a] && pl[b] ? [[pl[a], pl[b]] as [Pt, Pt]] : [];
      });
      const own = r.peil_slope && r.sloof_lip != null && Number.isFinite(Number(r.sloof_lip)) ? { ...r, peil_slope: { ...r.peil_slope, lip: Number(r.sloof_lip) } } : r;
      return { r: own, pl, nb };
    });
  const onSeg = (p: Pt, u: Pt, [a, b]: [Pt, Pt]) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (Math.abs(u[0] * (b[1] - a[1]) - u[1] * (b[0] - a[0])) / L > 0.05) return false; // sisi lain di sudut
    const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L);
    return t > -0.001 && t < 1.001 && Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / L < 0.05;
  };
  let area = 0;
  let sloof = 0;
  let len = 0;
  for (const s of sloofSegments(site, pos)) {
    const L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    if (L < 0.05) continue;
    const u: Pt = [(s.x2 - s.x1) / L, (s.y2 - s.y1) / L];
    const n: Pt = [-(s.y2 - s.y1) / L, (s.x2 - s.x1) / L];
    const w = (s.w ?? st.sloof_w) / 2;
    const N = Math.max(1, Math.ceil(L / 0.1));
    const d = L / N;
    for (let k = 0; k < N; k++) {
      const p: Pt = [s.x1 + ((s.x2 - s.x1) * (k + 0.5)) / N, s.y1 + ((s.y2 - s.y1) * (k + 0.5)) / N];
      const at = (sg: number) => rooms.find((o) => pointInPoly(o.pl, p[0] + n[0] * sg * 0.2, p[1] + n[1] * sg * 0.2));
      const side = [at(1), at(-1)];
      side.forEach((hit, i) => {
        const other = side[1 - i];
        // Tampak = satu sisi di luar bangunan, sisi lainnya ruangan yang tidak dempet tetangga di situ.
        if (hit || !other || other.nb.some((g) => onSeg(p, u, g))) return;
        const sg = i === 0 ? 1 : -1;
        const drop = Math.max(0, -peilAt(other.r, other.pl, p[0], p[1]));
        const h = top - drop - groundAt(site, p[0] + n[0] * sg * w, p[1] + n[1] * sg * w, c);
        if (h <= 0.005) return;
        area += h * d;
        sloof += Math.min(h, Number(st.sloof_h) || 0.2) * d;
        len += d;
      });
    }
  }
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return { sloof: r2(sloof), pondasi: r2(r2(area) - r2(sloof)), area: r2(area), len: Math.round(len * 100) / 100, h: len > 0 ? Math.round((area / len) * 1000) / 1000 : 0 };
}
