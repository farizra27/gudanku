/** Rumput: jenis, tinggi helai, dan rumput sebagai lantai Area (Taman & Kolam memakai jenis yang sama). */
import type { RabLand, RabRoom, RabSiteModel } from '@/types/rab';

export type GrassMat = 'GAJAH_MINI' | 'JEPANG' | 'SINTETIS';
/** Tinggi helai bawaan (m), warna, dan tekstur hamparannya. */
export const GRASS: Record<GrassMat, { label: string; h: number; color: string; tx: 'GRASS' | 'TURF' }> = {
  GAJAH_MINI: { label: 'Gajah mini', h: 0.05, color: '#7ba04a', tx: 'GRASS' },
  JEPANG: { label: 'Jepang', h: 0.04, color: '#86a94e', tx: 'GRASS' },
  SINTETIS: { label: 'Sintetis', h: 0.03, color: '#6fae4c', tx: 'TURF' },
};
export const GRASS_MATS = Object.keys(GRASS) as GrassMat[];
/** Batas tinggi rumput (m). */
export const GRASS_H: [number, number] = [0.01, 0.6];
/** Tebal tanah subur bawaan (m). */
export const GRASS_SOIL = 0.1;

export interface GrassLook {
  mat: GrassMat;
  h: number;
  /** Tebal tanah subur (m); 0 untuk rumput sintetis. */
  t: number;
  color: string;
  tx: 'GRASS' | 'TURF';
}
const look = (m: string | undefined, h?: number, t?: number, color?: string): GrassLook => {
  const mat = (GRASS_MATS as string[]).includes(m ?? '') ? (m as GrassMat) : 'GAJAH_MINI';
  const g = GRASS[mat];
  return { mat, h: Math.min(GRASS_H[1], Math.max(GRASS_H[0], h ?? g.h)), t: mat === 'SINTETIS' ? 0 : (t ?? GRASS_SOIL), color: color ?? g.color, tx: g.tx };
};
/** Rumput sebagai lantai Area; null = Area itu tidak berumput. */
export const areaGrass = (r: RabRoom): GrassLook | null => (r.area && r.floor_grass ? look(r.floor_grass.mat, r.floor_grass.h, r.floor_grass.t, r.floor_grass.color) : null);
export const landGrass = (e: RabLand): GrassLook => look(e.mat, e.h, e.t, e.color);
/** Area berumput, baik dari denah maupun dari tampilan hitungan RAB. */
export const grassAreas = (site: RabSiteModel): RabRoom[] => [...site.rooms, ...(site.calc_area_rooms || [])].filter((r) => !!areaGrass(r));
