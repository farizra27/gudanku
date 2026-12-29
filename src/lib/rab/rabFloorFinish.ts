/**
 * Revisi 17 Des: pasangan lantai/keramik & plafon.
 * - Tebal pasangan lantai diukur dari dak/lantai struktur sampai keramik jadi (bawaan 5 cm, sudah termasuk keramik).
 *   Jenis tebal = daftar CRUD per proyek (`site.floor_finish_types`). Ruangan boleh tebal sendiri & miring ke satu sisi.
 * - Ceiling Clearance = jarak bawah balok induk ke plafon. Tinggi dinding ruangan = lantai struktur s/d bawah balok, jadi
 *   Tinggi bersih = tinggi dinding − tebal pasangan lantai − Ceiling Clearance.
 */
import type { RabFloorFinishType, RabRoom, RabSiteModel } from '@/types/rab';
import { floorBases, floorWallH, roomElev } from './rabElevation';
import { floorKey } from './rabPlan';
import { maxLevelDrop } from './rabCeilLevels';
import { ceilingCm } from './rabUniversal';

export const DEFAULT_FINISH: RabFloorFinishType = { id: 'KERAMIK_5', name: 'Keramik + spesi', t_cm: 5 };

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function finishTypes(site: Pick<RabSiteModel, 'floor_finish_types'>): RabFloorFinishType[] {
  return site.floor_finish_types?.length ? site.floor_finish_types : [DEFAULT_FINISH];
}

/** Jenis pasangan lantai ruangan (yang dipilih, atau jenis pertama proyek). */
export function roomFinishType(site: RabSiteModel, r: RabRoom): RabFloorFinishType {
  const list = finishTypes(site);
  return list.find((t) => t.id === r.floor_finish?.type_id) || list[0];
}

/** Tebal pasangan lantai ruangan (m) di sisi tertinggi. Area tanpa pengaturan = 0 (lantainya rata peil). */
export function finishT(site: RabSiteModel, r: RabRoom): number {
  if (r.area && !r.floor_finish) return 0;
  const own = r.floor_finish?.t_cm;
  const cm = own != null && n(own) >= 0 ? n(own) : n(roomFinishType(site, r).t_cm);
  return Math.max(0, cm) / 100;
}

/** Tebal di sisi miring (m): tebal − selisih (min 0). */
export function finishTLow(site: RabSiteModel, r: RabRoom): number {
  const s = r.floor_finish;
  if (!s || s.slope_side == null || !(n(s.slope_cm) > 0)) return finishT(site, r);
  return Math.max(0, finishT(site, r) - n(s.slope_cm) / 100);
}

/** Ceiling Clearance yang berlaku (m): universal bila ruangan tersambung, selain itu milik ruangan. */
export const ceilingClear = (site: Pick<RabSiteModel, 'universal' | 'rooftop'>, r: RabRoom) => ceilingCm(site, r) / 100;

export interface RoomHeights {
  /** Tinggi dinding (lantai struktur s/d bawah balok), m. */
  wall: number;
  finish: number;
  finishLow: number;
  ceiling: number;
  /** Tinggi bersih keramik jadi s/d plafon (m). */
  clear: number;
  /** Tinggi bersih di bawah level plafon terendah (m); sama dengan `clear` bila plafonnya rata. */
  clearLow: number;
  /** Elevasi dari tanah (m): lantai struktur, keramik jadi, plafon. */
  elevStruct: number;
  elevFinish: number;
  elevCeiling: number;
}

export function roomHeights(site: RabSiteModel, r: RabRoom, bases = floorBases(site)): RoomHeights {
  const elevStruct = roomElev(site, r, bases);
  // Update 22 Des: titik 0 Ceiling Clearance = bawah balok induk lantai itu, juga untuk ruangan yang peilnya beda.
  const wall = r.area ? Math.max(0, n(r.height)) : Math.max(0, Math.round(((bases.get(floorKey(r)) ?? elevStruct) + floorWallH(site, floorKey(r)) - elevStruct) * 1000) / 1000);
  const finish = finishT(site, r);
  const ceiling = ceilingClear(site, r);
  return {
    wall,
    finish,
    finishLow: finishTLow(site, r),
    ceiling,
    clear: Math.max(0, Math.round((wall - finish - ceiling) * 1000) / 1000),
    clearLow: Math.max(0, Math.round((wall - finish - ceiling - maxLevelDrop(site, r)) * 1000) / 1000),
    elevStruct,
    elevFinish: Math.round((elevStruct + finish) * 1000) / 1000,
    elevCeiling: Math.round((elevStruct + wall - ceiling) * 1000) / 1000,
  };
}
