/**
 * Update 22 Des: Kebutuhan Material (tombol di Saran RAB lengkap).
 * - Bahan dinding utama (hebel / bata merah / batako): luas dinding bata per ruangan (m²) × isi per m² = jumlah buah.
 * - Bahan lain: baris Saran RAB × koefisien Lihat Saran (rabCoefficients), dijumlah per bahan.
 * Hanya informasi: tidak mengubah volume maupun harga RAB.
 */
import { BATH_NEED_ROWS, bathNeeds } from './rabBath';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import type { DraftSection } from './autoRab';
import { calcView } from './rabAreaRoom';
import { seedFor } from './rabCoefficients';
import { freeWallQty, roomQty, unitCount } from './rabRooms';
import { ROOF_NEED_ROWS, roofNeeds, roofParts } from './rabRoofFrame';
import { hasWallTiles, wallTileRows } from './rabWallTile';
import { hasFloorTiles, tileColorText, tileLabel, tileProducts, tileRef, tileRowName } from './rabFloorTile';
import { DECOR_NEED_ROWS, decorNeeds } from './rabWallDecor';
import { rosterBuy, rosterRows } from './rabRoster';
import { cornerNeeds, cornerRows } from './rabCornerGlass';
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

/** Baris RAB dinding bata di luar dinding ruangan: parapet & dinding kuda-kuda. */
const isSideWallRow = (name: string) => /^Pasangan bata (parapet|dinding kuda-kuda|ampig)/.test(name);

/** Kebutuhan bata satu ruangan (untuk Informasi Ruangan). */
export function roomWallNeed(site: RabSiteModel, room: RabRoom): { mat: WallMat; m2: number; pcs: number } {
  const mat = wallMatOfSite(site);
  const m2 = r2(roomQty(room, site).BATA);
  return { mat, m2, pcs: wallPcs(m2, mat) };
}

/** `totalM2` = volume baris pasangan dinding di Saran RAB; selisihnya (unit duplikat) ditulis sebagai baris sendiri. */
export function wallNeed(site: RabSiteModel, totalM2?: number, sections: DraftSection[] = []): WallNeed {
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
  const main = totalM2 && totalM2 > 0 ? r2(totalM2) : sum;
  if (main - sum > 0.05) rows.push({ id: 'dup', name: 'Unit duplikat', floor: 99, m2: r2(main - sum), pcs: wallPcs(main - sum, mat) });
  // Dinding yang punya baris RAB sendiri (parapet, kuda-kuda) memakai bahan dinding yang sama.
  let m2 = main;
  for (const x of sections.flatMap((s) => s.rows)) {
    if (!isSideWallRow(x.name) || !(x.volume > 0)) continue;
    m2 = r2(m2 + x.volume);
    rows.push({ id: x.name, name: x.name.replace(/^Pasangan bata (\w)/, (_, c: string) => c.toUpperCase()), floor: 99, m2: r2(x.volume), pcs: wallPcs(x.volume, mat) });
  }
  // Total dihitung dari luas total (bukan jumlah pembulatan tiap ruangan).
  return { mat, rows, m2, pcs: wallPcs(m2, mat), m3: r2(m2 * WALL_MAT[mat].t) };
}

export interface MaterialNeed {
  name: string;
  unit: string;
  qty: number;
  from: string[];
}

/** Perkiraan bahan satu ruangan (Informasi Ruang → Rincian Material): luas pekerjaannya × koefisien Lihat Saran. */
export function roomMaterials(site: RabSiteModel, room: RabRoom): MaterialNeed[] {
  const q = roomQty(room, site);
  const rows: [string, string, number][] = [
    ['Plesteran 1:4', 'm2', q.PLESTER],
    ['Acian', 'm2', q.ACI],
    ['Rangka & plafon gypsum 9mm', 'm2', q.PLAFON],
    ['Pasang keramik lantai 60x60', 'm2', q.LANTAI],
    ['Pengamplasan dinding', 'm2', q.CAT],
    ['Cat alkali dinding', 'm2', q.CAT],
    ['Pengecatan dinding', 'm2', q.CAT],
    ['Pengecatan plafon', 'm2', q.PLAFON],
  ];
  const wall = roomWallNeed(site, room);
  if (wall.m2 > 0) rows.unshift([WALL_MAT[wall.mat].row, 'm2', wall.m2]);
  const sec: DraftSection = { key: 'RUANG', title: room.name, rows: rows.map(([name, unit, volume]) => ({ type: 'ITEM', name, unit, volume: r2(volume), source: 'AUTO' as DraftSection['rows'][number]['source'], explain: '', price: 0, priceFrom: null })) };
  return materialNeeds([sec], wall.mat).list;
}

/** Jumlah bahan dari baris Saran RAB. `skipped` = baris yang belum punya koefisien bahan. `site` = rincian atap (batang, buah). */
export function materialNeeds(sections: DraftSection[], mat: WallMat = 'HEBEL', site?: RabSiteModel): { list: MaterialNeed[]; skipped: string[] } {
  const map = new Map<string, MaterialNeed>();
  const skipped: string[] = [];
  // Batch 18: atap dihitung dari geometrinya (batang & buah), dikali jumlah unit bila ada unit duplikat ber-RAB.
  const roofRows = sections.find((s) => s.key === 'ATAP')?.rows || [];
  const frame = roofRows.find((r) => r.name === 'Rangka atap baja ringan');
  const parts = site?.rooftop && frame ? roofParts(calcView(site)) : null;
  const roof = parts && frame ? roofNeeds(calcView(site!), parts.area > 0 ? Math.round((frame.volume / parts.area) * 100) / 100 : 1) : [];
  for (const n of roof) map.set(`${n.name}|${n.unit}`, { ...n, from: ['Pekerjaan Atap'] });
  // Batch 21: batang kisi, lembar multiplek & HPL dari ukuran panel dan rak.
  const decor = site && sections.some((s) => s.key === 'INTERIOR') ? decorNeeds(calcView(site)) : [];
  for (const n of decor) map.set(`${n.name}|${n.unit}`, { ...n, from: ['Pekerjaan Interior'] });
  const bath = site && sections.some((s) => s.key === 'KAMAR_MANDI') ? bathNeeds(calcView(site)) : [];
  for (const n of bath) map.set(`${n.name}|${n.unit}`, { ...n, from: ['Pekerjaan Kamar Mandi'] });
  // Batch 22: keramik lantai per produk (dus) dari susunan kepingnya; unit duplikat menambah sebanding volumenya.
  const cv = site && hasFloorTiles(site) ? calcView(site) : null;
  const tiles = cv ? tileProducts(cv, (r) => roomQty(r, cv).LANTAI, (r) => unitCount(cv.unit_types, r.unit_type_id)) : [];
  const wcv = site && hasWallTiles(site) ? calcView(site) : null;
  const wallRows = wcv ? wallTileRows(wcv, (r) => roomQty(r, wcv).KELILING) : [];
  const tiled = new Set<string>();
  const rosters = site ? rosterRows(calcView(site)) : [];
  const corners = site ? cornerRows(calcView(site)) : [];
  for (const s of sections)
    for (const row of s.rows) {
      if (row.type !== 'ITEM' || !(row.volume > 0)) continue;
      if (decor.length && s.key === 'INTERIOR' && DECOR_NEED_ROWS.test(row.name)) continue;
      if (bath.length && s.key === 'KAMAR_MANDI' && BATH_NEED_ROWS.test(row.name)) continue;
      if (roof.length && s.key === 'ATAP' && ROOF_NEED_ROWS.test(row.name)) continue;
      if (roof.length && s.key === 'ATAP' && row.name.startsWith('Penutup atap ') && row.unit !== 'm2') {
        map.set(row.name, { name: row.name.replace(/^Penutup atap /, ''), unit: row.unit, qty: row.volume, from: [row.name] });
        continue;
      }
      const cg = corners.find((x) => x.name === row.name);
      if (cg) {
        for (const l of cornerNeeds(cg, row.volume)) {
          const k = `${l.name}|${l.unit}`;
          const cur = map.get(k) || { name: l.name, unit: l.unit, qty: 0, from: [] };
          cur.qty += l.qty;
          cur.from.push(row.name);
          map.set(k, cur);
        }
        continue;
      }
      const t = row.name.toLowerCase();
      // Cat waterproofing tidak memakai koefisien cat tembok; urugan tanah memakai tanah galian, bukan pasir urug.
      const seeds = /waterproof|kedap air|urugan tanah/.test(t) ? [] : [seedFor(isSideWallRow(row.name) ? WALL_MAT[mat].row : row.name, row.unit, { hasAlkaliRow: true })];
      // "Plester & acian …" = dua pekerjaan dalam satu baris.
      if (/plester/.test(t) && /\baci(an)?\b/.test(t)) seeds.push(seedFor('Acian', row.unit));
      const lines = seeds.flatMap((x) => (x ? x.lines : []));
      if (!lines.length && !wallRows.some((w) => w.ref === row.ref)) skipped.push(row.name);
      const rs = rosters.find((x) => x.name === row.name);
      if (rs) map.set(rs.size, { name: rs.size, unit: 'keping', qty: rosterBuy(rs, row.volume), from: [row.name] });
      const own = wallRows.find((w) => w.ref === row.ref)?.products ?? tiles.filter((p) => tileRef(tileRowName(p.tile)) === row.ref);
      if (own.length && !tiled.has(row.ref!)) {
        tiled.add(row.ref!);
        const k = row.volume / own.reduce((a, p) => a + p.m2, 0);
        for (const p of own) {
          const pcs = Math.ceil(p.buy * (Math.abs(k - 1) > 0.001 ? k : 1) - 1e-9);
          const pack = Number(p.tile.pack) || 0;
          map.set(`tile|${p.key}`, { name: `${tileLabel(p.tile)} cm${tileColorText(p.tile) ? `, warna ${tileColorText(p.tile)}` : ''}`, unit: pack ? 'dus' : 'keping', qty: pack ? Math.ceil(pcs / pack - 1e-9) : pcs, from: [`${row.name}: ${p.rooms.map((r) => r.name).join(', ')}`] });
        }
      }
      for (const l of lines) {
        if (l.cat !== 'MATERIAL') continue;
        if (own.length && /^Keramik \/ granit/.test(l.name)) continue;
        const k = `${l.name}|${l.unit}`;
        const cur = map.get(k) || { name: l.name, unit: l.unit, qty: 0, from: [] };
        cur.qty += l.coef * row.volume;
        if (!cur.from.includes(row.name)) cur.from.push(row.name);
        map.set(k, cur);
      }
    }
  const whole = new Set(['bh', 'lbr', 'btg', 'biji', 'lembar']);
  return { list: [...map.values()].map((m) => ({ ...m, qty: whole.has(m.unit) ? up(m.qty) : r2(m.qty) })), skipped };
}
