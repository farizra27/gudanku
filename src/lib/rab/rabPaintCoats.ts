/**
 * Update 22 Des: proses pengecatan dinding berurutan:
 * Plester → Acian → Pengamplasan → Cat alkali (cat dasar) → Cat dinding (beberapa lapis).
 *
 * - Volume tiap baris tetap luas muka dinding (m²). Jumlah lapis ditulis di uraian "(3 lapis)" dan hanya
 *   mengalikan kebutuhan material & upah di Lihat Saran (modal / RAP), bukan volume penawaran.
 * - Harga baris pengamplasan & alkali tidak pernah meniru harga cat dinding (mencegah tagihan ganda).
 */
import type { RabSiteModel } from '@/types/rab';
import { normalizeWorkName } from './rabCalc';

export type CoatKey = 'ALKALI' | 'DINDING' | 'PLAFON';
export const COAT_LABEL: Record<CoatKey, string> = { ALKALI: 'Cat alkali', DINDING: 'Cat dinding', PLAFON: 'Cat plafon' };
export const COAT_DEFAULT: Record<CoatKey, number> = { ALKALI: 1, DINDING: 3, PLAFON: 3 };
export const COAT_MAX = 5;

/** Jumlah lapis dari pengaturan RAB (Ringkasan bangunan). */
export function coatsOf(site: Pick<RabSiteModel, 'paint_coats'> | undefined, k: CoatKey): number {
  const v = Math.round(Number(site?.paint_coats?.[k]));
  return v >= 1 ? Math.min(COAT_MAX, v) : COAT_DEFAULT[k];
}

const COAT_RE = /(\d+)\s*(?:x\s*)?lapis/i;
/** "Cat dinding (3 lapis)" → 3; null bila tidak ditulis. */
export function coatsInName(name: string): number | null {
  const m = COAT_RE.exec(name || '');
  const v = m ? Number(m[1]) : 0;
  return v >= 1 && v <= 10 ? v : null;
}
export const withCoats = (name: string, n: number) => `${name} (${n} lapis)`;
/** Uraian tanpa keterangan lapis cat & tanpa keterangan besi "(8 Ø12 · …)" (untuk mencari harga & riwayat yang mirip). */
export const stripCoats = (name: string) => name.replace(/\s*\(\s*\d+\s*(?:x\s*)?lapis\s*\)/gi, '').replace(/\s*\([^()]*Ø[^()]*\)/g, '');

/**
 * Uraian baris lembar yang disesuaikan dengan jumlah lapis hitungan terbaru; null = sudah sesuai.
 * Baris lama tanpa keterangan lapis dianggap memakai jumlah lapis bawaan (uraian tidak diubah selama masih bawaan).
 */
export function syncCoats(sheetName: string, draftName: string): string | null {
  const want = coatsInName(draftName);
  if (want == null) return null;
  const have = coatsInName(sheetName);
  if (have != null) return have === want ? null : sheetName.replace(/\d+(\s*(?:x\s*)?lapis)/i, `${want}$1`);
  const key: CoatKey = /alkali/i.test(draftName) ? 'ALKALI' : /plafon/i.test(draftName) ? 'PLAFON' : 'DINDING';
  return want === COAT_DEFAULT[key] ? null : withCoats(sheetName.trim(), want);
}

export type PaintStep = 'AMPLAS' | 'ALKALI' | 'CAT';
/**
 * Tahap cat tembok/plafon dari uraian. null = bukan pekerjaan cat tembok (cat besi, kusen, waterproofing, dst.).
 * "Cat tembok termasuk alkali" = CAT (satu harga), bukan ALKALI.
 */
export function paintStepOf(name: string): PaintStep | null {
  const t = ` ${normalizeWorkName(name)} `;
  if (/ (bongkar|bongkaran|pembersihan|kusen|pintu|jendela|besi|kayu|pagar|railing|genteng|atap|lantai kayu|parket)/.test(t)) return null;
  if (/ water ?proof| kedap air/.test(t)) return null;
  const cat = / (cat|pengecatan|pengecetan) /.test(t);
  const dasar = / (alkali|cat dasar|sealer|primer) /.test(t);
  if (cat && dasar && (/ (termasuk|incl|include|dan|plus) (cat )?(alkali|dasar|sealer|primer) | (alkali|dasar|sealer|primer) (dan|plus) cat /.test(t) || /[+&]\s*(cat\s+)?(alkali|dasar|sealer|primer)|(alkali|dasar|sealer|primer)\s*[+&]/i.test(name))) return 'CAT';
  if (/ (amplas|pengamplasan|ngamplas) /.test(t) && !cat) return 'AMPLAS';
  if (dasar) return 'ALKALI';
  return cat ? 'CAT' : null;
}

/** Dua uraian boleh saling meniru harga / koefisien? Amplas & alkali hanya dengan sesamanya. */
export function samePaintStep(a: string, b: string): boolean {
  const sa = paintStepOf(a);
  const sb = paintStepOf(b);
  if (sa === sb) return true;
  return !['AMPLAS', 'ALKALI'].includes(sa || '') && !['AMPLAS', 'ALKALI'].includes(sb || '');
}
