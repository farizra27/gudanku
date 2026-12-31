/** Update 22 Des: bahan dinding utama. Isi per m² sama dengan koefisien Lihat Saran (rabCoefficients). */
import type { RabSiteModel } from '@/types/rab';

export type WallMat = 'HEBEL' | 'BATA_MERAH' | 'BATAKO';
export const WALL_MAT: Record<WallMat, { label: string; size: string; row: string; perM2: number; t: number; note: string; /** Penjelasan istilah untuk pengguna awam. */ about: string }> = {
  HEBEL: { label: 'Hebel / bata ringan', size: '60×20×10 cm', row: 'Pasangan dinding bata ringan', perM2: 8.75, t: 0.1, note: 'termasuk ± 5% cadangan potong', about: 'Blok ringan panjang 60 cm, tinggi 20 cm, tebal 10 cm, dipasang dengan perekat tipis.' },
  BATA_MERAH: { label: 'Bata merah', size: 'tebal 11 cm (½ bata)', row: 'Pasangan dinding bata merah', perM2: 70, t: 0.11, note: '70 buah per m²', about: 'Pasangan ½ bata = satu lapis bata yang ditidurkan memanjang searah dinding. Tebal dindingnya sama dengan lebar satu bata, sekitar 11 cm, yaitu setengah dari panjang bata. Batanya tetap utuh, tidak dipotong dua. Pasangan 1 bata tebalnya dua kali lipat, sekitar 22 cm.' },
  BATAKO: { label: 'Batako', size: '40×20×10 cm', row: 'Pasangan dinding batako', perM2: 12.5, t: 0.1, note: 'belum termasuk cadangan pecah', about: 'Blok semen panjang 40 cm, tinggi 20 cm, tebal 10 cm, dipasang dengan adukan semen.' },
};
export const WALL_MATS = Object.keys(WALL_MAT) as WallMat[];

export const wallMatOfSite = (site: Pick<RabSiteModel, 'wall_mat'> | undefined): WallMat => (site?.wall_mat && WALL_MAT[site.wall_mat] ? site.wall_mat : 'HEBEL');

/** Lebar balok gantung (m): isian proyek, atau tebal bahan dindingnya (tanpa plester, acian & cat). */
export function hangW(site: Pick<RabSiteModel, 'wall_mat' | 'structure'>): number {
  const v = Number(site.structure?.hang_w);
  return v > 0 ? v : WALL_MAT[wallMatOfSite(site)].t;
}

/** Bahan dinding yang disebut di uraian; null bila tidak disebut. */
export function wallMatInName(name: string): WallMat | null {
  const t = (name || '').toLowerCase();
  if (/hebel|bata ringan|celcon|blok ringan/.test(t)) return 'HEBEL';
  if (/batako|bataco|conblock|con block/.test(t)) return 'BATAKO';
  if (/bata merah|batu bata/.test(t)) return 'BATA_MERAH';
  return null;
}

/** Harga / koefisien hebel, bata merah & batako tidak saling meniru. */
export function sameWallMat(a: string, b: string): boolean {
  const x = wallMatInName(a);
  const y = wallMatInName(b);
  return !x || !y || x === y;
}

/** Baris lembar bernama bawaan yang bahannya berbeda dari pilihan terbaru → nama baru; null = tidak perlu. */
export function syncWallName(sheetName: string, draftName: string): string | null {
  const rows = WALL_MATS.map((k) => WALL_MAT[k].row);
  return rows.includes(draftName) && rows.includes(sheetName.trim()) && sheetName.trim() !== draftName ? draftName : null;
}
