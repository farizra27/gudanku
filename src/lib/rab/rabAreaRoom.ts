/**
 * Revisi 10 Des malam: sub-tab Area memakai tampilan, fitur & pengaturan Ruangan.
 * Area disimpan sebagai RabRoom ber-`area`. Untuk hitungan RAB/struktur, `calcView` mengubahnya kembali menjadi
 * RabArea (pekerjaan Area lama: atap garasi, rabat, struktur area) + dinding tambahan untuk sisi yang berdinding,
 * sehingga ruangan bangunan dan hitungan Area lama tidak berubah.
 */
import { extraTop, extraWallParts } from './rabExtraWall';
import { faceFactor, wallShare } from './rabWallShare';
import { holeArea } from './rabOpeningSize';
import { sharedHoleArea } from './rabWindowGroup';
import type { RabArea, RabFreeWall, RabRoom, RabSiteModel, WallSide } from '@/types/rab';
import { isAttachedBalkon } from './rabBalkon';
import { boxCorner, mapKolomOff } from './rabAreaCol';
import { roomPolyOf } from './rabPlan';
import { bboxOf, sideFromTo, type Pt } from './rabGeom';
import { wallOpenings } from './rabRooms';
import { peilWallExtra } from './rabPeil';
import { areaHasDak } from './rabStructure';
import { landFreeWalls } from './rabPlotFrame';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export const isAreaRoom = (r: Pick<RabRoom, 'area'>) => !!r.area;

/** Area lama (bukan balkon menempel) → ruangan ber-area dengan semua sisi Tanpa Dinding (hitungan tetap). */
export function areaToRoom(a: RabArea): RabRoom {
  const pts = a.pts && a.pts.length >= 3 ? a.pts : null;
  return {
    id: a.id,
    name: a.name,
    floor: a.floor,
    unit_type_id: null,
    width: num(a.w),
    length: num(a.h),
    height: num(a.opts?.height) || 3,
    sides: Array.from({ length: pts ? pts.length : 4 }, () => 'TERBUKA' as WallSide) as RabRoom['sides'],
    doors: 0,
    windows: 0,
    x: a.x,
    y: a.y,
    slab: false,
    ...(pts ? { poly: toRoomPoly(pts) } : {}),
    ...(a.unit_k ? { unit_k: a.unit_k } : {}),
    area: {
      kind: a.kind,
      ...(a.roof ? { roof: a.roof } : {}),
      ...(a.glass_w != null ? { glass_w: a.glass_w } : {}),
      ...(a.glass_h != null ? { glass_h: a.glass_h } : {}),
      ...(a.opts ? { opts: pts ? a.opts : mapKolomOff(a.opts, boxCorner) } : {}),
    },
  };
}

/**
 * Titik bebas area (urutan bebas) → poligon ruangan. Ruangan memakai urutan P0.. dengan sisi i = Pi→Pi+1;
 * bentuknya tetap sama (luas & keliling identik).
 */
function toRoomPoly(pts: { x: number; y: number }[]): [number, number][] {
  return pts.map((q) => [r3(q.x), r3(q.y)] as [number, number]);
}

/** Ruangan ber-area → RabArea untuk hitungan (posisi & bentuk dunia). */
export function roomToArea(r: RabRoom): RabArea {
  const rc = { x: num(r.x), y: num(r.y), w: num(r.width) || 1, h: num(r.length) || 1 };
  const free = !!(r.poly || r.rot);
  const world: Pt[] = roomPolyOf(r, rc);
  const b = bboxOf(world);
  const ar = r.area!;
  return {
    id: r.id,
    name: r.name,
    kind: ar.kind,
    floor: r.floor,
    x: r3(b.x0),
    y: r3(b.y0),
    w: r3(b.x1 - b.x0),
    h: r3(b.y1 - b.y0),
    ...(free ? { pts: world.map((q) => ({ x: r3(q[0] - b.x0), y: r3(q[1] - b.y0) })) } : {}),
    ...(ar.roof ? { roof: ar.roof } : {}),
    ...(ar.glass_w != null ? { glass_w: ar.glass_w } : {}),
    ...(ar.glass_h != null ? { glass_h: ar.glass_h } : {}),
    ...(ar.opts ? { opts: free ? ar.opts : mapKolomOff(ar.opts, boxCorner) } : {}),
    ...(r.unit_k ? { unit_k: r.unit_k } : {}),
  };
}

/** Sisi area yang berdinding → dinding tambahan (bata/plester dihitung seperti dinding ruangan sisi itu). */
function areaSideWalls(r: RabRoom, site: RabSiteModel): RabFreeWall[] {
  const rc = { x: num(r.x), y: num(r.y), w: num(r.width) || 1, h: num(r.length) || 1 };
  const poly = roomPolyOf(r, rc);
  const N = poly.length;
  const out: RabFreeWall[] = [];
  const lenOf = (i: number) => {
    const [ia, ib] = sideFromTo(N, i);
    const A = poly[ia];
    const B = poly[ib];
    return A && B ? Math.hypot(B[0] - A[0], B[1] - A[1]) : 0;
  };
  // Revisi 10 Des malam (Fariz): bukaan di Area ikut RAB → dipotong dari dinding sisinya bila "potong bukaan" aktif.
  const walled = r.sides.map((s, i) => s !== 'TERBUKA' && lenOf(i) > 0.01);
  const firstWalled = walled.indexOf(true);
  const deduct = new Map<number, number>();
  if (site.deduct_openings)
    for (const o of r.openings || []) {
      const t = wallOpenings({ ...r, openings: [o] }, site)[0];
      if (!t) continue;
      const side = o.side != null && walled[o.side] ? o.side : firstWalled;
      if (side < 0) continue;
      deduct.set(side, (deduct.get(side) || 0) + t.count * holeArea(t.type));
    }
  for (const [i, v] of deduct) deduct.set(i, v - sharedHoleArea(r, site, i));
  r.sides.forEach((s, i) => {
    if (!walled[i]) return;
    const share = wallShare(site, r, i);
    const L = lenOf(i);
    // Beda peil Area: dinding sisi ini turun sampai lantai Area (aturan sama dengan ruangan).
    const ex = peilWallExtra({ ...r, sides: r.sides.map((q, j) => (j === i ? q : 'TERBUKA')) as RabRoom['sides'] }, () => L, () => 1);
    out.push({
      id: `${r.id}-s${i}`,
      name: `${r.name} sisi ${i + 1}`,
      floor: r.floor,
      unit_type_id: r.unit_type_id,
      length: r3(L),
      height: num(r.height) || 3,
      side: s === 'DEMPET_RUANG' ? 'DEMPET_RUANG' : s,
      ...(deduct.get(i) ? { calc_deduct: deduct.get(i) } : {}),
      ...(share != null && share < 1 ? { calc_share: share } : {}),
      ...(share != null ? { calc_face: faceFactor(site, r, i) } : {}),
      ...(ex.bata > 0 || ex.face > 0 ? { calc_extra: ex } : {}),
    });
  });
  // Dinding Tambahan milik Area (mis. sayap balkon): bata + muka, sama dengan milik ruangan (beton dihitung di autoRab).
  extraWallParts(r).forEach((g, k) => {
    if (g.w.mat === 'BETON' || !(g.len > 0.01)) return;
    out.push({ id: `${r.id}-x${k}`, name: `${r.name} dinding tambahan ${k + 1}`, floor: r.floor, unit_type_id: r.unit_type_id, length: r3(g.len), height: g.h, side: g.kind === 'DEMPET_TETANGGA' ? 'DEMPET_TETANGGA' : 'LUAR', ...(g.par ? { calc_extra: { bata: 0, face: extraTop(g) } } : {}) });
  });
  return out;
}

const cache = new WeakMap<RabSiteModel, RabSiteModel>();
const rawOf = new WeakMap<RabSiteModel, RabSiteModel>();
/** Denah lengkap (termasuk ruangan ber-area) di balik pandangan hitungan `calcView`. */
export const rawView = (site: RabSiteModel): RabSiteModel => rawOf.get(site) ?? site;

/**
 * Pandangan hitungan: ruangan ber-area dikeluarkan dari daftar ruangan dan menjadi Area (+ dinding sisi).
 * Tanpa ruangan ber-area → objek yang sama (hitungan lama identik).
 */
export function calcView(site: RabSiteModel): RabSiteModel {
  const land = site.calc_land || !site.plots?.length ? [] : landFreeWalls(site);
  if (!land.length && !site.rooms.some(isAreaRoom)) return site;
  const hit = cache.get(site);
  if (hit) return hit;
  const ar = site.rooms.filter(isAreaRoom);
  // Batch 19: Area yang sisinya sudah berdinding dihitung lewat sisi-sisinya; opsi "Dinding" (keliling penuh) tidak dihitung lagi.
  const walledIds = new Set(ar.filter((r) => r.sides.some((s) => s !== 'TERBUKA')).map((r) => r.id));
  const sideWalled = (a: RabArea): RabArea => (a.opts?.dinding && walledIds.has(a.id) ? { ...a, opts: { ...a.opts, dinding: false } } : a);
  const out: RabSiteModel = {
    ...site,
    rooms: site.rooms.filter((r) => !isAreaRoom(r)),
    // Dak Area di Dak Lantai dihitung bersama dak ruangan (structureSummary: void & sisi luar dinding ikut), jadi tidak dua kali.
    areas: [...(site.areas || []), ...ar.map((r) => (site.dak_lantai && r.area?.opts?.dak && areaHasDak(site, r) ? roomToArea({ ...r, area: { ...r.area, opts: { ...r.area.opts, dak: false } } }) : roomToArea(r))).map(sideWalled)],
    walls: [...site.walls, ...ar.flatMap((r) => areaSideWalls(r, site)), ...land],
    ...(land.length ? { calc_land: true as const } : {}),
    calc_area_rooms: ar.length ? ar : site.calc_area_rooms,
  };
  cache.set(site, out);
  rawOf.set(out, site);
  return out;
}

/** Area lama yang bisa dipindah ke format Ruangan (balkon menempel tetap format lama). */
export function legacyAreas(site: RabSiteModel): RabArea[] {
  return (site.areas || []).filter((a) => !isAttachedBalkon(a));
}

/** Pindahkan semua Area lama (kecuali balkon menempel) ke format Ruangan. */
export function convertLegacyAreas(site: RabSiteModel): RabSiteModel {
  const list = legacyAreas(site);
  if (!list.length) return site;
  const ids = new Set(list.map((a) => a.id));
  return { ...site, areas: (site.areas || []).filter((a) => !ids.has(a.id)), rooms: [...site.rooms, ...list.map(areaToRoom)] };
}
