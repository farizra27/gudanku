/**
 * Setelan ukuran ruangan yang SAMA untuk semua proyek (20 Des).
 *
 * Sebelumnya `site.gross_dims` dan `site.wall_t` hanya terisi di proyek yang pernah dinyalakan manual,
 * sehingga proyek lain dihitung dengan cara lama (lantai bersih, dimensi as dinding, tebal 10/15 cm).
 * Sekarang bawaannya mengikuti proyek acuan (Resimuka Asri): ukuran gross (P × L sudah termasuk dinding)
 * dan tebal dinding jadi 12 cm. Hanya proyek yang SENGAJA mematikan Ukuran gross (false) memakai cara lama.
 */
import type { RabSiteModel } from '@/types/rab';

/** Tebal dinding jadi bawaan (m) untuk semua proyek. */
export const DEFAULT_WALL_T = 0.12;

/** Ukuran gross aktif kecuali proyek sengaja mematikannya. */
export function isGrossDims(site: Pick<RabSiteModel, 'gross_dims'>): boolean {
  return site.gross_dims !== false;
}

/** Tebal dinding jadi proyek (m); kosong/tidak valid = DEFAULT_WALL_T. */
export function wallTOf(site: Pick<RabSiteModel, 'wall_t'>): number {
  const t = Number(site.wall_t);
  return site.wall_t != null && Number.isFinite(t) && t > 0 && t < 1 ? t : DEFAULT_WALL_T;
}
