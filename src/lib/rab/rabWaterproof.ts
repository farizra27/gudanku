/**
 * Revisi 14 Des: luas waterproofing (Ringkasan bangunan). Hanya informasi; tidak mengubah hitungan lain.
 * - Dinding luar   : muka luar sisi "Luar" yang tidak menempel ruangan lain (panjang × tinggi − bukaan di sisi itu) + Dinding Tambahan sisi Luar (2 muka).
 * - Kamar mandi    : lantai + muka dalam dinding tertutup × tinggi (KM/WC/toilet).
 * - Balkon/Rooftop : lantai + muka dalam dinding tertutup × tinggi (Area Balkon/Rooftop atau nama "balkon"/"rooftop").
 * - Dinding parapet: Sisi Terbuka jenis parapet, panjang × (2 × tinggi + lebar) (dua muka + atas).
 * - Dak outdoor    : dak beton yang langsung terkena cuaca, di luar Balkon/Rooftop.
 * Semua sudah dikali jumlah unit seperti ringkasan lain.
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { innerArea, roomClosedLength, roomOpenings, unitCount } from './rabRooms';
import { contacts, floorKey, layoutSite, roomPolyOf } from './rabPlan';
import { finishEdges, finishSpan } from './rabFinishing';
import { extraWallKind } from './rabExtraWall';
import { hasSlab, roofless } from './rabStructure';
import { isWetRoom } from './rabPlint';

export type WpKey = 'WALL_OUT' | 'KM' | 'BALKON' | 'ROOFTOP' | 'PARAPET' | 'DAK_OUT';
export const WP_LABEL: Record<WpKey, string> = {
  WALL_OUT: 'Dinding luar',
  KM: 'Kamar mandi (lantai + dinding)',
  BALKON: 'Balkon (lantai + dinding)',
  ROOFTOP: 'Rooftop (lantai + dinding)',
  PARAPET: 'Dinding parapet',
  DAK_OUT: 'Dak outdoor',
};

export interface WaterproofSummary {
  total: number;
  by: Record<WpKey, number>;
  parts: Record<WpKey, string[]>;
}

const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');

const kindOf = (r: RabRoom): 'KM' | 'BALKON' | 'ROOFTOP' | null => {
  if (r.area?.kind === 'BALKON' || /balkon|balcony/i.test(r.name)) return 'BALKON';
  if (r.area?.kind === 'ROOFTOP' || /rooftop|roof top/i.test(r.name)) return 'ROOFTOP';
  if (!r.area && isWetRoom(r.name)) return 'KM';
  return null;
};
const OUTDOOR_NAME = /teras|jemuran|carport|dak|void/i;

function innerWallArea(r: RabRoom): number {
  const h = num(r.height);
  return r.sides.reduce((a, s, i) => a + (s === 'TERBUKA' ? 0 : roomClosedLength(r, i) * h), 0);
}

export function waterproofSummary(site: RabSiteModel): WaterproofSummary {
  const by: Record<WpKey, number> = { WALL_OUT: 0, KM: 0, BALKON: 0, ROOFTOP: 0, PARAPET: 0, DAK_OUT: 0 };
  const parts: Record<WpKey, string[]> = { WALL_OUT: [], KM: [], BALKON: [], ROOFTOP: [], PARAPET: [], DAK_OUT: [] };
  const pos = layoutSite(site);
  const add = (k: WpKey, v: number, label: string) => {
    if (!(v > 0.0001)) return;
    by[k] += v;
    parts[k].push(`${label} ${f2(v)} m²`);
  };
  const ops = (r: RabRoom, side: number) =>
    (r.openings || []).filter((o) => (o.side ?? 0) === side).reduce((a, o) => {
      const t = roomOpenings({ ...r, openings: [o] }, site)[0];
      return a + (t ? t.count * num(t.type.width) * num(t.type.height) : 0);
    }, 0);

  // Sisi yang menempel ruangan lain bukan muka luar.
  const touch = new Map<string, number>();
  for (const ct of contacts(site, pos)) {
    touch.set(`${ct.a}:${ct.sa}`, (touch.get(`${ct.a}:${ct.sa}`) || 0) + ct.len);
    touch.set(`${ct.b}:${ct.sb}`, (touch.get(`${ct.b}:${ct.sb}`) || 0) + ct.len);
  }
  for (const r of site.rooms) {
    const c = unitCount(site.unit_types, r.unit_type_id) || 1;
    const h = num(r.height);
    // Dinding luar (bukan Area): muka luar sisi Luar dikurangi bukaan di sisi itu.
    if (!r.area) {
      let out = 0;
      r.sides.forEach((s, i) => {
        if (s === 'LUAR') out += Math.max(0, Math.max(0, roomClosedLength(r, i) - (touch.get(`${r.id}:${i}`) || 0)) * h - ops(r, i));
      });
      for (const w of r.extra_walls || []) if (extraWallKind(r, w.side) === 'LUAR') out += 2 * num(w.len) * num(w.h, h);
      add('WALL_OUT', out * c, r.name);
    }
    const k = kindOf(r);
    if (k) {
      const floor = innerArea(r, site);
      const wall = innerWallArea(r);
      add(k, (floor + wall) * c, `${r.name} (lantai ${f2(floor)} + dinding ${f2(wall)})`);
      continue;
    }
    // Dak outdoor: dak beton terbuka ke langit.
    const rc = pos.get(r.id);
    if (!rc) continue;
    if (site.dak_lantai) {
      // Lantai ruangan ini dari dak, tidak beratap, dan sifatnya luar (Area / ada sisi terbuka / nama teras dll.).
      const outdoor = !!r.area || r.sides.includes('TERBUKA') || OUTDOOR_NAME.test(r.name);
      if (hasSlab(r, site) && outdoor && roofless(site, r, pos)) add('DAK_OUT', innerArea(r, site) * c, r.name);
    } else if (hasSlab(r, site)) {
      // Aturan lama: dak di atas ruangan; terbuka bila tidak ada ruangan di lantai atasnya pada titik tengah.
      const poly = roomPolyOf(r, rc);
      const cx = poly.reduce((a, q) => a + q[0], 0) / poly.length;
      const cy = poly.reduce((a, q) => a + q[1], 0) / poly.length;
      const covered = site.rooms.some((o) => {
        if (floorKey(o) !== floorKey(r) + 1) return false;
        const oc = pos.get(o.id);
        return !!oc && cx >= oc.x && cx <= oc.x + oc.w && cy >= oc.y && cy <= oc.y + oc.h;
      });
      if (!covered) add('DAK_OUT', innerArea(r, site) * c, r.name);
    }
  }
  // Area lama (belum berformat ruangan): hanya lantai Balkon/Rooftop.
  for (const a of site.areas || []) {
    if (a.kind === 'BALKON' || a.kind === 'ROOFTOP') add(a.kind, num(a.w) * num(a.h), `${a.name} (lantai)`);
  }
  // Parapet (Sisi Terbuka / tepi void / tepi dak jenis parapet): dua muka + bagian atas.
  const floors = [...new Set(site.rooms.map(floorKey))];
  for (const fl of floors)
    for (const e of finishEdges(site, fl, pos, true)) {
      const f = e.fin;
      if (!f || f.kind !== 'PARAPET') continue;
      const { len } = finishSpan(e, f);
      const hh = num(f.h, 1);
      const ww = num(f.w, 0.15);
      add('PARAPET', len * (2 * hh + ww) * (unitCount(site.unit_types, e.room.unit_type_id) || 1), `${e.label} ${f2(len)} × (2×${f2(hh)} + ${f2(ww)})`);
    }
  const total = Object.values(by).reduce((a, b) => a + b, 0);
  return { total, by, parts };
}
