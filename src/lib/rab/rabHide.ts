/**
 * Revisi 24 Des: sembunyikan isi denah tanpa mengubah hitungan.
 * - Kanvas (Mode Tampilan): "Hide Furniture & Aksesoris" = furnitur, lampu, alat listrik, kran & alat sanitasi sekaligus;
 *   mode Bersih ikut menyembunyikannya. Filter Kelistrikan / Pemipaan yang sedang dinyalakan tetap menampilkan alatnya.
 * - Unduh PDF: Furniture, Kelistrikan, Topian, dan Pemipaan dipisah.
 */
import type { Prim } from './rabPlan';

export type HideExtra = 'NO_FURN' | 'NO_LISTRIK' | 'NO_TOPIAN' | 'NO_PIPA';

/** Mode "Hide Furniture & Aksesoris" sedang berlaku di kanvas. */
export const accHidden = (extra: readonly string[]) => extra.includes('NO_FURN') || extra.includes('BERSIH');

/** Kelompok alat yang disembunyikan di kanvas 2D & 3D. */
export function hiddenGroups(extra: readonly string[], pipes = false): { furn: boolean; elec: boolean; pipe: boolean } {
  const h = accHidden(extra);
  return { furn: h, elec: h && !extra.includes('LISTRIK'), pipe: h && !pipes && !extra.includes('PIPA') };
}

/** Apakah gambar ini disembunyikan menurut kelompoknya. */
export function primHidden(p: Prim, g: { furn?: boolean; elec?: boolean; pipe?: boolean; topian?: boolean }): boolean {
  if (p.layer === 'FURNITUR') return p.fx ? !!g.pipe : !!g.furn;
  if (p.layer === 'LISTRIK' || p.layer === 'KABEL') return !!g.elec;
  if (p.layer === 'SANITASI' || p.layer === 'PIPA') return !!g.pipe;
  if (p.layer === 'TOPIAN') return !!g.topian;
  return false;
}
