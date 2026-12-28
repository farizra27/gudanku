/**
 * 28 Des: pembagian daun satu bukaan. Pintu/pagar berdaun dua (double swing, lipat, pintu geser) bisa dipisah tidak di tengah.
 * `split` = bagian daun (atau pasangan daun) KIRI dilihat dari LUAR, 0..1 dari lebar bukaan; kosong = sama lebar.
 * Denah, 3D, kartu, desain panel, dan RAB membaca pembagian yang sama dari sini. Modul murni.
 */
import type { RabOpeningType } from '@/types/rab';

type T = Pick<RabOpeningType, 'kind' | 'door_variant' | 'split' | 'width'>;
/** Lebar terkecil satu daun atau pasangan daun (m). */
export const LEAF_MIN = 0.2;
/** Daun pintu geser menumpang sebanyak ini di garis pisahnya (bagian dari lebar bukaan). */
export const SLIDE_LAP = 0.05;

export const canSplit = (t: Pick<RabOpeningType, 'kind' | 'door_variant'>) =>
  (t.kind === 'PINTU' && t.door_variant === 'SLIDING') || ((t.kind === 'PINTU' || t.kind === 'PAGAR') && (t.door_variant === 'DOUBLE_SWING' || t.door_variant === 'BIFOLD'));

/** Letak pisah (0..1 dari kiri, dilihat dari luar); 0,5 bila tidak diatur. */
export function splitOf(t: T): number {
  const s = Number(t.split);
  if (!canSplit(t) || !(s > 0 && s < 1)) return 0.5;
  const min = Math.min(0.5, LEAF_MIN / (Number(t.width) || 1));
  return Math.max(min, Math.min(1 - min, s));
}
export const isUneven = (t: T) => Math.abs(splitOf(t) - 0.5) > 1e-4;

/** Rentang tiap daun (0..1) dari kiri dilihat dari luar. Pagar geser & garasi sectional dibaca sebagai satu bidang. */
export function leafSpans(t: T): [number, number][] {
  if (!canSplit(t)) return [[0, 1]];
  const s = splitOf(t);
  return t.door_variant === 'BIFOLD' ? [[0, s / 2], [s / 2, s], [s, (1 + s) / 2], [(1 + s) / 2, 1]] : [[0, s], [s, 1]];
}

const cm = (m: number) => (Math.round(m * 1000) / 10).toString().replace('.', ',');
/** " (90 + 50 cm)" bila daunnya tidak sama lebar. */
export const splitText = (t: T) => (isUneven(t) ? ` (${cm(splitOf(t) * t.width)} + ${cm((1 - splitOf(t)) * t.width)} cm)` : '');
