/**
 * 27 Des: arah bangunan. Utara denah selalu di atas; bila fasad aslinya menghadap arah lain, seluruh denah semua lantai
 * diputar bersama tanah, taman & jalannya (`turnSite` di rabGroup.ts), dan sebutan Depan / Belakang mengikuti sisi fasad.
 */
import type { RabRoad, RabSiteModel } from '@/types/rab';
import { normRot } from './rabGeom';

export type Compass = 'U' | 'T' | 'S' | 'B';
const ORDER: Compass[] = ['U', 'T', 'S', 'B'];
export const COMPASS_NAME: Record<Compass, string> = { U: 'Utara', T: 'Timur', S: 'Selatan', B: 'Barat' };
const SIDE_AT: Record<RabRoad['side'], Compass> = { DEPAN: 'S', KANAN: 'T', BELAKANG: 'U', KIRI: 'B' };

/** Sisi fasad di denah sekarang. */
export const facadeOf = (site: Pick<RabSiteModel, 'wp_facade' | 'turned'>): Compass =>
  site.wp_facade && site.wp_facade !== 'NONE' ? site.wp_facade : ORDER[(2 + Math.round((site.turned?.deg ?? 0) / 90)) % 4];

/** "Depan" / "Kanan" / "Belakang" / "Kiri" untuk satu mata angin, dilihat dari jalan ke arah fasad. */
export const sideName = (front: Compass, c: Compass): string => ['Depan', 'Kiri', 'Belakang', 'Kanan'][(ORDER.indexOf(c) - ORDER.indexOf(front) + 4) % 4];

/** Nama sisi jalan & kemiringan tanah (disimpan menurut letaknya di denah). */
export const roadSideName = (front: Compass, side: RabRoad['side']): string => sideName(front, SIDE_AT[side]);

/** Putaran (derajat) yang dibutuhkan supaya fasad menghadap `to`. */
export function degToFace(site: RabSiteModel, to: Compass): number {
  const now = site.turned?.deg ?? 0;
  const step = ORDER.indexOf(to) - ORDER.indexOf(facadeOf(site));
  return normRot((Math.round(now / 90) + step) * 90 - now);
}
