/**
 * Revisi 17 Des: elevasi ruangan dari muka tanah.
 * - `site.elev0` (m) = elevasi ±0,00 (lantai utama Lt. 1) dari tanah. Elevasi ruangan = dasar lantainya + `room.peil`.
 * - Lantai terbawah: dasar = elev0. Lantai di atasnya: dasar = dasar lantai bawah + tinggi dinding + balok induk + tebal dak
 *   (sehingga bila Lt. 1 naik 50 cm, Lt. 2 ikut naik 50 cm).
 * - Mengatur elevasi beberapa ruangan Lt. 1 sekaligus: ±0,00 baru = elevasi tertinggi ruangan (bukan Area) Lt. 1; ruangan lain
 *   tetap di elevasi mutlaknya (peil disesuaikan), jadi taman/parkir yang tidak dipilih tetap di muka tanah.
 * - Kelandaian tanah (`site.ground`): tanah turun `slope_pct` % ke arah sisi `dir`, diukur dari titik tengah bangunan (tanah 0).
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { floorKey, floorsOf, layoutSite, type Rect } from './rabPlan';
import { isRooftopRoom } from './rabRooftopIds';

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Elevasi ±0,00 dari tanah (m). */
export const elev0 = (site: Pick<RabSiteModel, 'elev0'>): number => n(site.elev0);

/** Balok induk & tebal dak proyek (m) — sama dengan bawaan Struktur. */
function beamSlab(site: RabSiteModel): { beam: number; slab: number } {
  const st = site.structure;
  return { beam: n(st?.beam_h) > 0 ? n(st?.beam_h) : 0.3, slab: n(st?.slab_t) > 0 ? n(st?.slab_t) : 0.12 };
}

/**
 * Revisi 20 Des: balok di puncak dinding lantai `f` = Ring Balok bila lantai teratas atau tepat di bawah lantai Rooftop;
 * selain itu Balok Induk (balok struktur lantai di atasnya).
 */
export function isRingFloor(site: Pick<RabSiteModel, 'rooms' | 'rooftop'> & Partial<RabSiteModel>, f: number): boolean {
  const fl = floorsOf(site as RabSiteModel);
  const up = fl.filter((x) => x > f).sort((a, b) => a - b);
  return !up.length || (site.rooftop?.floor != null && site.rooftop.floor === up[0]);
}

/** Revisi 20 Des: ukuran Ring Balok (m); kosong = sama dengan balok induk. */
export function ringDims(st: { beam_w?: number; beam_h?: number; ring_w?: number; ring_h?: number } | undefined): { w: number; h: number } {
  const bw = n(st?.beam_w) > 0 ? n(st?.beam_w) : 0.15;
  const bh = n(st?.beam_h) > 0 ? n(st?.beam_h) : 0.3;
  return { w: n(st?.ring_w) > 0 ? n(st?.ring_w) : bw, h: n(st?.ring_h) > 0 ? n(st?.ring_h) : bh };
}

/** Revisi 20 Des: ukuran balok di puncak dinding lantai `f` (ring balok atau balok induk), m. */
export function beamDimsAt(site: RabSiteModel, f: number): { w: number; h: number } {
  const st = site.structure;
  if (isRingFloor(site, f)) return ringDims(st);
  return { w: n(st?.beam_w) > 0 ? n(st?.beam_w) : 0.15, h: n(st?.beam_h) > 0 ? n(st?.beam_h) : 0.3 };
}

/** Tinggi dinding lantai (m): tertinggi dari ruangan bukan Area, bawaan 3 m. */
export function floorWallH(site: RabSiteModel, f: number): number {
  const hs = site.rooms.filter((r) => floorKey(r) === f && !r.area).map((r) => n(r.height)).filter((h) => h > 0);
  return hs.length ? Math.max(...hs) : 3;
}

/** Selisih (m) tinggi dinding ruangan ke tinggi lantainya; 0 = sudah sampai balok, Area, atau rooftop. */
export function lowWallGap(site: RabSiteModel, r: RabRoom): number {
  if (r.area || r.view_hidden || isRooftopRoom(site, r) || !(n(r.height) > 0)) return 0;
  const d = r3(floorWallH(site, floorKey(r)) - n(r.height));
  return d > 0.02 ? d : 0;
}

/** Dasar (atas lantai jadi struktur) tiap lantai dari muka tanah (m). */
export function floorBases(site: RabSiteModel): Map<number, number> {
  const { slab } = beamSlab(site);
  const out = new Map<number, number>();
  let z = elev0(site);
  for (const f of floorsOf(site)) {
    out.set(f, r3(z));
    z += floorWallH(site, f) + beamDimsAt(site, f).h + slab;
  }
  return out;
}

/** Elevasi lantai ruangan dari tanah (m). */
export function roomElev(site: RabSiteModel, r: RabRoom, bases = floorBases(site)): number {
  return r3((bases.get(floorKey(r)) ?? elev0(site)) + n(r.peil));
}

export const roomElevCm = (site: RabSiteModel, r: RabRoom, bases?: Map<number, number>) => Math.round(roomElev(site, r, bases) * 100);

/** Ganti peil ruangan; bibir kelandaian & sloof bibirnya ikut bergeser sama banyak supaya kemiringannya tetap. */
export function shiftPeil(r: RabRoom, p: number): RabRoom {
  const peil = Math.abs(p) < 0.0005 ? undefined : r3(p);
  const d = (peil ?? 0) - (Number(r.peil) || 0);
  if (Math.abs(d) < 0.0005) return r;
  return {
    ...r,
    peil,
    ...(r.peil_slope ? { peil_slope: { ...r.peil_slope, lip: r3((Number(r.peil_slope.lip) || 0) + d) } } : {}),
    ...(r.sloof_lip != null ? { sloof_lip: r3(Number(r.sloof_lip) + d) } : {}),
  };
}

/**
 * Atur elevasi (cm dari tanah) ruangan-ruangan `ids`. Lt. terbawah: ±0,00 ikut elevasi tertinggi ruangan bukan Area,
 * ruangan lain tetap di elevasi mutlaknya. Lantai atas: peil = elevasi − dasar lantai (dasar ikut Lt. bawah).
 */
export function setRoomsElevCm(site: RabSiteModel, ids: string[], cm: number): RabSiteModel {
  const want = new Set(ids);
  const target = Math.round(cm) / 100;
  const fl = floorsOf(site);
  const lowest = fl[0];
  const bases = floorBases(site);
  const abs = new Map(site.rooms.map((r) => [r.id, roomElev(site, r, bases)]));
  for (const id of want) abs.set(id, target);
  // ±0,00 baru dari ruangan bukan Area di lantai terbawah.
  const main = site.rooms.filter((r) => floorKey(r) === lowest && !r.area);
  const e0 = main.length ? Math.max(...main.map((r) => abs.get(r.id) ?? 0)) : elev0(site);
  const next: RabSiteModel = { ...site, elev0: e0 > 0.0005 || e0 < -0.0005 ? r3(e0) : undefined };
  const nb = floorBases(next);
  return {
    ...next,
    rooms: site.rooms.map((r) => {
      const f = floorKey(r);
      // Lantai atas yang tidak dipilih: tetap relatif terhadap lantainya (ikut naik bersama Lt. 1).
      if (f !== lowest && !want.has(r.id)) return r;
      return shiftPeil(r, r3((abs.get(r.id) ?? 0) - (nb.get(f) ?? e0)));
    }),
  };
}

/** Titik tengah bangunan (denah) — acuan tanah 0 untuk kelandaian. */
export function buildingCenter(site: RabSiteModel, pos: Map<string, Rect> = layoutSite(site)): { x: number; y: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc || r.area) continue;
    x0 = Math.min(x0, rc.x);
    y0 = Math.min(y0, rc.y);
    x1 = Math.max(x1, rc.x + rc.w);
    y1 = Math.max(y1, rc.y + rc.h);
  }
  return Number.isFinite(x0) ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } : { x: 0, y: 0 };
}

/** Arah turun tanah (vektor denah): depan = +y, kanan = +x, belakang = −y, kiri = −x. */
export const GROUND_DIR: Record<NonNullable<RabSiteModel['ground']>['dir'], [number, number]> = {
  DEPAN: [0, 1],
  KANAN: [1, 0],
  BELAKANG: [0, -1],
  KIRI: [-1, 0],
};

/** Tinggi muka tanah di titik (x, y) terhadap tanah di tengah bangunan (m). */
export function groundAt(site: RabSiteModel, x: number, y: number, center = buildingCenter(site)): number {
  const g = site.ground;
  if (!g || !(n(g.slope_pct) > 0)) return 0;
  const [dx, dy] = GROUND_DIR[g.dir] || GROUND_DIR.DEPAN;
  return r3(-(n(g.slope_pct) / 100) * ((x - center.x) * dx + (y - center.y) * dy));
}

/** Teks elevasi, mis. "+0,50" / "−0,15" / "±0,00" (m). */
export function fmtElev(m: number): string {
  if (Math.abs(m) < 0.0005) return '±0,00';
  return `${m > 0 ? '+' : '−'}${Math.abs(m).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
