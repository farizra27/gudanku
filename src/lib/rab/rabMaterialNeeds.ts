/**
 * Update 22 Des: Kebutuhan Material (tombol di Saran RAB lengkap).
 * - Bahan dinding utama (hebel / bata merah / batako): luas dinding bata per ruangan (m²) × isi per m² = jumlah buah.
 * - Bahan lain: baris Saran RAB × koefisien Lihat Saran (rabCoefficients), dijumlah per bahan.
 * Hanya informasi: tidak mengubah volume maupun harga RAB.
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import type { DraftSection } from './autoRab';
import { calcView } from './rabAreaRoom';
import { seedFor } from './rabCoefficients';
import { freeWallQty, roomQty, unitCount } from './rabRooms';
import { WALL_MAT, wallMatOfSite, type WallMat } from './rabWallMat';

export interface WallNeedRow {
  id: string;
  name: string;
  floor: number;
  m2: number;
  pcs: number;
}
export interface WallNeed {
  mat: WallMat;
  rows: WallNeedRow[];
  m2: number;
  pcs: number;
  /** m³ (hebel dibeli per kubik). */
  m3: number;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const up = (v: number) => Math.ceil(r2(v) - 1e-9);

/** Jumlah buah untuk satu luas dinding. */
export const wallPcs = (m2: number, mat: WallMat) => up(m2 * WALL_MAT[mat].perM2);

/** Kebutuhan bata satu ruangan (untuk Informasi Ruangan). */
export function roomWallNeed(site: RabSiteModel, room: RabRoom): { mat: WallMat; m2: number; pcs: number } {
  const mat = wallMatOfSite(site);
  const m2 = r2(roomQty(room, site).BATA);
  return { mat, m2, pcs: wallPcs(m2, mat) };
}

/** `totalM2` = volume baris pasangan dinding di Saran RAB; selisihnya (unit duplikat) ditulis sebagai baris sendiri. */
export function wallNeed(site: RabSiteModel, totalM2?: number): WallNeed {
  const mat = wallMatOfSite(site);
  const cv = calcView(site);
  const rows: WallNeedRow[] = [];
  const add = (id: string, name: string, floor: number | null | undefined, one: number, n: number) => {
    const m2 = r2(one * n);
    if (m2 > 0) rows.push({ id, name: n !== 1 ? `${name} (×${n} unit)` : name, floor: floor ?? 1, m2, pcs: wallPcs(m2, mat) });
  };
  for (const r of cv.rooms) add(r.id, r.name, r.floor, roomQty(r, cv).BATA, unitCount(cv.unit_types, r.unit_type_id));
  for (const w of cv.walls) add(w.id, w.name, w.floor, freeWallQty(w).BATA || 0, unitCount(cv.unit_types, w.unit_type_id));
  rows.sort((a, b) => a.floor - b.floor);
  const sum = r2(rows.reduce((a, r) => a + r.m2, 0));
  const m2 = totalM2 && totalM2 > 0 ? r2(totalM2) : sum;
  if (m2 - sum > 0.05) rows.push({ id: 'dup', name: 'Unit duplikat', floor: 99, m2: r2(m2 - sum), pcs: wallPcs(m2 - sum, mat) });
  // Total dihitung dari luas total (bukan jumlah pembulatan tiap ruangan).
  return { mat, rows, m2, pcs: wallPcs(m2, mat), m3: r2(m2 * WALL_MAT[mat].t) };
}

export interface MaterialNeed {
  name: string;
  unit: string;
  qty: number;
  from: string[];
}

/** Jumlah bahan dari baris Saran RAB. `skipped` = baris yang belum punya koefisien bahan. */
export function materialNeeds(sections: DraftSection[]): { list: MaterialNeed[]; skipped: string[] } {
  const map = new Map<string, MaterialNeed>();
  const skipped: string[] = [];
  for (const s of sections)
    for (const row of s.rows) {
      if (row.type !== 'ITEM' || !(row.volume > 0)) continue;
      const t = row.name.toLowerCase();
      // Cat waterproofing tidak memakai koefisien cat tembok; urugan tanah memakai tanah galian, bukan pasir urug.
      const seeds = /waterproof|kedap air|urugan tanah/.test(t) ? [] : [seedFor(row.name, row.unit, { hasAlkaliRow: true })];
      // "Plester & acian …" = dua pekerjaan dalam satu baris.
      if (/plester/.test(t) && /\baci(an)?\b/.test(t)) seeds.push(seedFor('Acian', row.unit));
      const lines = seeds.flatMap((x) => (x ? x.lines : []));
      if (!lines.length) skipped.push(row.name);
      for (const l of lines) {
        if (l.cat !== 'MATERIAL') continue;
        const k = `${l.name}|${l.unit}`;
        const cur = map.get(k) || { name: l.name, unit: l.unit, qty: 0, from: [] };
        cur.qty += l.coef * row.volume;
        if (!cur.from.includes(row.name)) cur.from.push(row.name);
        map.set(k, cur);
      }
    }
  const whole = new Set(['bh', 'lbr', 'btg']);
  return { list: [...map.values()].map((m) => ({ ...m, qty: whole.has(m.unit) ? up(m.qty) : r2(m.qty) })), skipped };
}
