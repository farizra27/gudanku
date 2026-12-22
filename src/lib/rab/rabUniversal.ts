/**
 * Update 22 Des malam #2: pengaturan universal (induk) di tab Finishing — temperatur warna & daya lampu, dan Ceiling Clearance.
 * Selama induknya menyala, semua lampu / ruangan mengikutinya kecuali yang diputus (`kelvin_free` / `ceiling_free`).
 * Nilai masing-masing tetap tersimpan, jadi mematikan induk mengembalikan keadaan semula.
 */
import type { RabLampType, RabRoom, RabSiteModel } from '@/types/rab';
import { isRooftopRoom } from './rabRooftopIds';

type Uni = Pick<RabSiteModel, 'universal'>;
type CeilSite = Pick<RabSiteModel, 'universal' | 'rooftop'>;

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function setUniversal(site: RabSiteModel, p: NonNullable<RabSiteModel['universal']>): RabSiteModel {
  const next = { ...site.universal, ...p };
  (Object.keys(next) as (keyof typeof next)[]).forEach((k) => next[k] === undefined && delete next[k]);
  return { ...site, universal: Object.keys(next).length ? next : undefined };
}

/** Kelvin induk yang berlaku untuk lampu ini; null = lampu memakai nilainya sendiri. */
export const parentKelvin = (site: Uni, g: { kelvin_free?: boolean }): number | null => (site.universal?.kelvin != null && !g.kelvin_free ? site.universal.kelvin : null);

/** Watt induk yang berlaku untuk jenis lampu ini; null = memakai nilainya sendiri. */
export const parentWatt = (site: Uni, g: { watt_free?: boolean }, type: RabLampType | 'LED'): number | null => {
  const w = g.watt_free ? undefined : site.universal?.watt?.[type];
  return w != null && w > 0 ? w : null;
};

/** Area (teras, carport) dan Rooftop tidak ikut Ceiling Clearance universal. */
export const ceilingCanFollow = (site: CeilSite, r: RabRoom): boolean => !r.area && !isRooftopRoom(site, r);

/** Ceiling Clearance induk (cm) yang berlaku untuk ruangan ini; null = ruangan memakai nilainya sendiri. */
export const parentCeiling = (site: CeilSite, r: RabRoom): number | null => (site.universal?.ceiling_cm != null && !r.ceiling_free && ceilingCanFollow(site, r) ? site.universal.ceiling_cm : null);

/** Ceiling Clearance yang berlaku (cm). */
export const ceilingCm = (site: CeilSite, r: RabRoom): number => Math.max(0, n(parentCeiling(site, r) ?? r.ceiling_cm));

/** Sambungkan / putuskan ruangan dari induk. Saat diputus, nilai yang sedang berlaku disalin supaya plafon tidak melompat. */
export function linkCeiling(site: RabSiteModel, roomId: string, linked: boolean): RabSiteModel {
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      if (r.id !== roomId) return r;
      if (!linked) return { ...r, ceiling_free: true, ceiling_cm: ceilingCm(site, r) || undefined };
      const next = { ...r };
      delete next.ceiling_free;
      return next;
    }),
  };
}

/** Nilai terbanyak (untuk angka awal saat induk dinyalakan). */
export function mostCommon(list: number[], fallback: number): number {
  const c = new Map<number, number>();
  list.forEach((v) => c.set(v, (c.get(v) || 0) + 1));
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallback;
}
