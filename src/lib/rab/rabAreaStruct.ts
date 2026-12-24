/**
 * DWG Notulen 01: Area disamakan dengan ruangan. Bentuk bebas (titik) + pilihan elemen struktur per area:
 * kolom (di tiap titik sudut), sloof, balok induk, balok anak, dak lantai, dinding.
 * Bawaan semua mati; balkon menempel dinding bawaannya balok induk + dak. Area lama tanpa pilihan tidak berubah.
 */
import type { RabArea, RabAreaOpts, RabSiteModel } from '@/types/rab';
import { balkonPoly, isAttachedBalkon } from './rabBalkon';
import { layoutSite } from './rabPlan';
import type { Prim } from './rabPlan';
import { polyArea, type Pt } from './rabGeom';
import { calcView } from './rabAreaRoom';
import { boxCorner } from './rabAreaCol';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function areaOpts(a: RabArea): RabAreaOpts {
  if (a.opts) return a.opts;
  return isAttachedBalkon(a) ? { induk: true, dak: true } : {};
}

/** Poligon dunia area. Menempel = balkon menempel; pts = bentuk bebas; selain itu kotak. */
export function areaPoly(site: RabSiteModel, a: RabArea, pos = layoutSite(site)): Pt[] | null {
  if (isAttachedBalkon(a)) return balkonPoly(site, a, pos);
  if (a.pts && a.pts.length >= 3) return a.pts.map((q) => [r3(a.x + q.x), r3(a.y + q.y)] as Pt);
  const w = n(a.w);
  const h = n(a.h);
  if (!w || !h) return null;
  return [[a.x, a.y], [a.x + w, a.y], [a.x + w, a.y + h], [a.x, a.y + h]];
}

/** Sisi yang dipakai struktur: area menempel membuang sisi dinding (sisi 0). */
export function areaEdges(a: RabArea, poly: Pt[]): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  for (let i = isAttachedBalkon(a) ? 1 : 0; i < poly.length; i++) out.push([poly[i], poly[(i + 1) % poly.length]]);
  return out;
}

const len = (e: [Pt, Pt][]) => e.reduce((s, [p, q]) => s + Math.hypot(q[0] - p[0], q[1] - p[1]), 0);

export interface AreaTotals {
  dakM2: number;
  indukM: number;
  /** Revisi 10 Des malam: ring balok area (m). */
  ringM: number;
  anakM: number;
  sloofM: number;
  kolomN: number;
  kolomM: number;
  dindingM: number;
  dindingM2: number;
  any: boolean;
}

export function areaStructTotals(site: RabSiteModel): AreaTotals {
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const t: AreaTotals = { dakM2: 0, indukM: 0, ringM: 0, anakM: 0, sloofM: 0, kolomN: 0, kolomM: 0, dindingM: 0, dindingM2: 0, any: false };
  const pos = layoutSite(site);
  for (const a of site.areas || []) {
    const o = areaOpts(a);
    if (!o.kolom && !o.sloof && !o.induk && !o.anak && !o.dak && !o.dinding && !o.ring) continue;
    const poly = areaPoly(site, a, pos);
    if (!poly) continue;
    const edges = areaEdges(a, poly);
    // Update 22 Des: balok / sloof area yang dihapus atau diganti user tidak dihitung lagi.
    const fl = a.floor ?? 1;
    const beamEdges = edges.filter((e) => !areaEdgeGone(site.beams_removed, fl, e));
    const sloofEdges = edges.filter((e) => !areaEdgeGone(site.sloof_removed, fl, e));
    const H = n(o.height) > 0 ? n(o.height) : 3;
    t.any = true;
    if (o.dak) t.dakM2 += polyArea(poly);
    if (o.induk) t.indukM += len(beamEdges);
    if (o.ring) t.ringM += len(beamEdges);
    if (o.anak) t.anakM += Math.max(0, n(o.anak_m));
    if (o.sloof) t.sloofM += len(sloofEdges);
    if (o.kolom) {
      const k = areaColumnIdx(a, poly).length;
      t.kolomN += k;
      t.kolomM += k * H;
    }
    if (o.dinding) {
      t.dindingM += len(edges);
      t.dindingM2 += len(edges) * H;
    }
  }
  return { ...t, dakM2: r2(t.dakM2), indukM: r2(t.indukM), ringM: r2(t.ringM), anakM: r2(t.anakM), sloofM: r2(t.sloofM), kolomM: r2(t.kolomM), dindingM: r2(t.dindingM), dindingM2: r2(t.dindingM2) };
}

const band = (layer: Prim['layer'], s: Pt, e: Pt, w: number): Prim[] => {
  const L = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1;
  const nx = (-(e[1] - s[1]) / L) * (w / 2);
  const ny = ((e[0] - s[0]) / L) * (w / 2);
  return [
    { k: 'L', layer, x1: r3(s[0] + nx), y1: r3(s[1] + ny), x2: r3(e[0] + nx), y2: r3(e[1] + ny) },
    { k: 'L', layer, x1: r3(s[0] - nx), y1: r3(s[1] - ny), x2: r3(e[0] - nx), y2: r3(e[1] - ny) },
  ];
};

/** Update 22 Des: sisi area ini sudah dihapus / diganti user? Kunci "A<lantai>:x1,y1-x2,y2" (cm). */
function areaEdgeGone(keys: string[] | undefined, floor: number, [p, q]: [Pt, Pt]): boolean {
  if (!keys?.length) return false;
  const c = (v: number) => Math.round(v * 100);
  return keys.includes(`A${floor}:${c(p[0])},${c(p[1])}-${c(q[0])},${c(q[1])}`) || keys.includes(`A${floor}:${c(q[0])},${c(q[1])}-${c(p[0])},${c(p[1])}`);
}

/** Sisi area yang berbalok induk/ring (BALOK/RING) atau bersloof (SLOOF) di lantai ini. withRemoved = termasuk yang dihapus user. */
export function areaBeamEdges(site: RabSiteModel, floor: number, layer: 'BALOK' | 'RING' | 'SLOOF', withRemoved = false): [Pt, Pt][] {
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const pos = layoutSite(site);
  const out: [Pt, Pt][] = [];
  for (const a of site.areas || []) {
    if ((a.floor ?? 1) !== floor) continue;
    const o = areaOpts(a);
    if (layer === 'SLOOF' ? !o.sloof : layer === 'RING' ? !(o.induk || o.ring) : !o.induk) continue;
    const poly = areaPoly(site, a, pos);
    if (!poly) continue;
    for (const e of areaEdges(a, poly)) if (withRemoved || !areaEdgeGone(layer === 'SLOOF' ? site.sloof_removed : site.beams_removed, floor, e)) out.push(e);
  }
  return out;
}

/** Balok induk (layer BALOK/RING) atau sloof (layer SLOOF) di sisi area lantai ini. */
export function areaBeamPrims(site: RabSiteModel, floor: number, layer: 'BALOK' | 'RING' | 'SLOOF', width: number): Prim[] {
  return areaBeamEdges(site, floor, layer).flatMap(([s, e]) => band(layer, s, e, width));
}

/** Nomor titik sudut yang berkolom: balkon menempel tanpa dua titik di dinding, dan tanpa yang dihapus user. */
function areaColumnIdx(a: RabArea, poly: Pt[]): number[] {
  const o = areaOpts(a);
  if (!o.kolom) return [];
  return poly.map((_, i) => i).filter((i) => (!isAttachedBalkon(a) || i >= 2) && !o.kolom_off?.includes(i));
}

export interface AreaColumn {
  floor: number;
  p: Pt;
  h: number;
  /** Area (atau ruangan ber-area) pemilik kolom ini & nomor titik sudutnya. */
  area_id: string;
  name: string;
  idx: number;
}

/** Titik & tinggi kolom area (opsi struktur Kolom). */
export function areaColumnPoints(site: RabSiteModel): AreaColumn[] {
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const pos = layoutSite(site);
  return (site.areas || []).flatMap((a) => {
    const o = areaOpts(a);
    const poly = o.kolom ? areaPoly(site, a, pos) : null;
    if (!poly) return [];
    return areaColumnIdx(a, poly).map((idx) => ({ floor: a.floor ?? 1, p: poly[idx], h: n(o.height) > 0 ? n(o.height) : 3, area_id: a.id, name: a.name, idx }));
  });
}

/** Hapus satu kolom area, atau semua kolom area itu (`all`). Kolom terakhir dihapus = opsi Kolom mati. */
export function removeAreaColumn(site: RabSiteModel, c: AreaColumn, all = false): RabSiteModel {
  const last = all || areaColumnPoints(site).filter((q) => q.area_id === c.area_id).length <= 1;
  const cut = (o: RabAreaOpts, idx: number): RabAreaOpts => (last ? { ...o, kolom: false, kolom_off: undefined } : { ...o, kolom_off: [...(o.kolom_off || []), idx].sort((a, b) => a - b) });
  return {
    ...site,
    rooms: site.rooms.map((r) => (r.area && r.id === c.area_id ? { ...r, area: { ...r.area, opts: cut(r.area.opts || {}, r.poly || r.rot ? c.idx : boxCorner(c.idx)) } } : r)),
    ...(site.areas ? { areas: site.areas.map((a) => (a.id === c.area_id ? { ...a, opts: cut(areaOpts(a), c.idx) } : a)) } : {}),
  };
}

/** Kolom area (kotak) di tiap titik sudut. */
export function areaColumnPrims(site: RabSiteModel, floor: number, size: number): Prim[] {
  const out: Prim[] = [];
  for (const { p: q } of areaColumnPoints(site).filter((c) => c.floor === floor)) {
    const h = size / 2;
    const c: Pt[] = [[q[0] - h, q[1] - h], [q[0] + h, q[1] - h], [q[0] + h, q[1] + h], [q[0] - h, q[1] + h]];
    for (let i = 0; i < 4; i++) out.push({ k: 'L', layer: 'KOLOM', x1: r3(c[i][0]), y1: r3(c[i][1]), x2: r3(c[(i + 1) % 4][0]), y2: r3(c[(i + 1) % 4][1]) });
  }
  return out;
}

export function areaPolyArea(site: RabSiteModel, a: RabArea): number {
  const p = areaPoly(site, a);
  return p ? r2(polyArea(p)) : 0;
}
