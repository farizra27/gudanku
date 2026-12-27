/**
 * 27 Des: arah bangunan. Kode mata angin di data (U/T/S/B) = letak di denah: U atas, S bawah. Arah sebenarnya diatur dengan
 * memutar kompasnya saja (`site.north`, denah tetap) atau memutar seluruh denah (`turnSite` di rabGroup.ts).
 * Nama arah yang dibaca user selalu lewat `trueCompass`; sebutan Depan / Belakang mengikuti sisi fasad.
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

/** Arah sebenarnya dari satu sisi denah, setelah arah utara diperhitungkan. */
export const trueCompass = (site: { north?: number }, c: Compass): Compass => ORDER[(ORDER.indexOf(c) - Math.round((site.north ?? 0) / 90) + 8) % 4];
export const trueName = (site: { north?: number }, c: Compass): string => COMPASS_NAME[trueCompass(site, c)];

/** Arah utara di denah (derajat dari atas, searah jarum jam). */
export const setNorth = (site: RabSiteModel, deg: number): RabSiteModel => ({ ...site, north: normRot(deg) || undefined });
/** Kompas diputar supaya fasad menghadap `to`; denah tetap. */
export const faceByCompass = (site: RabSiteModel, to: Compass): RabSiteModel => setNorth(site, (ORDER.indexOf(facadeOf(site)) - ORDER.indexOf(to)) * 90);

/** Putaran (derajat) yang dibutuhkan supaya fasad menghadap `to`. */
export function degToFace(site: RabSiteModel, to: Compass): number {
  const now = site.turned?.deg ?? 0;
  const step = ORDER.indexOf(to) - ORDER.indexOf(facadeOf(site));
  return normRot((Math.round(now / 90) + step) * 90 - now);
}
