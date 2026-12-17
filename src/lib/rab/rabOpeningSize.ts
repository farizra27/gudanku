/**
 * Revisi 16 Des (mode 3D tahap 2): ukuran P × L tipe pintu/jendela = ukuran DAUN.
 * Bolongan dinding = daun + kusen: lebar + 2 × 5 cm; pintu tinggi + 5 cm (kusen atas saja),
 * jendela tinggi + 2 × 5 cm (kusen atas & bawah). Mis. pintu 90 × 240 cm → bolongan 100 × 245 cm.
 * Pagar & roster tidak berkusen (ukuran = bolongan).
 */
import type { RabOpeningType, RabSiteModel } from '@/types/rab';

/** Lebar muka kusen (m). */
export const KUSEN = 0.05;

const n = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

export const hasKusen = (t: Pick<RabOpeningType, 'kind'>) => t.kind === 'PINTU' || t.kind === 'JENDELA';

/** Lebar bolongan dinding (m). */
export function holeW(t: Pick<RabOpeningType, 'kind' | 'width'>, fallback = 0.8): number {
  const w = n(t.width, fallback);
  return hasKusen(t) ? w + 2 * KUSEN : w;
}

/** Tinggi bolongan dinding (m). */
export function holeH(t: Pick<RabOpeningType, 'kind' | 'height'>): number {
  const h = n(t.height, t.kind === 'PINTU' ? 2.1 : 1.2);
  if (t.kind === 'PINTU') return h + KUSEN;
  if (t.kind === 'JENDELA') return h + 2 * KUSEN;
  return h;
}

/** Luas bolongan dinding (m²) — dipakai pengurang luas dinding. */
export const holeArea = (t: Pick<RabOpeningType, 'kind' | 'width' | 'height'>) => holeW(t, 0) * holeH(t);

/**
 * Tinggi atas bolongan (ambang atas) dari lantai: semua jendela sejajar ambang atas pintu.
 * = bolongan pintu tertinggi di daftar tipe proyek; tanpa tipe pintu = 2,15 m (pintu 2,10 + kusen).
 */
export function headHeight(site: Pick<RabSiteModel, 'opening_types'>): number {
  const doors = (site.opening_types || []).filter((t) => t.kind === 'PINTU');
  return doors.length ? Math.max(...doors.map(holeH)) : 2.1 + KUSEN;
}

/**
 * Revisi 17 Des: elevasi jendela = sisi bawah bolongan (kusen bawah) dari lantai/keramik jadi (m).
 * `t.sill` kosong = sejajar ambang atas pintu (ambang atas = headHeight). Mepet lantai = 0.
 */
export function windowSill(site: Pick<RabSiteModel, 'opening_types'>, t: Pick<RabOpeningType, 'kind' | 'height' | 'sill' | 'to_floor'>): number {
  if (t.to_floor) return 0;
  if (t.sill != null && Number(t.sill) >= 0) return Number(t.sill);
  return Math.max(0, Math.round((headHeight(site) - holeH(t)) * 1000) / 1000);
}

/** Revisi 17 Des: ambang atas jendela = sisi atas bolongan (kusen atas) dari lantai jadi (m). */
export const windowHead = (site: Pick<RabSiteModel, 'opening_types'>, t: Pick<RabOpeningType, 'kind' | 'height' | 'sill' | 'to_floor'>) =>
  Math.round((windowSill(site, t) + holeH(t)) * 1000) / 1000;
