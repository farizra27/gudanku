/**
 * Revisi 14 Des: waterproofing (Ringkasan bangunan + baris RAB). Dua jenis (Fariz, 15 Des):
 * 1. CAT  — cat waterproofing eksterior (mis. Mowilex) untuk dinding luar SELAIN fasad:
 *           muka luar sisi "Luar" yang tidak menempel ruangan lain (panjang × tinggi − bukaan), Dinding Tambahan sisi Luar
 *           (2 muka) dan dinding parapet (panjang × (2 × tinggi + lebar)).
 * 2. SIKA — waterproofing semen 2 komponen (mis. Sika) untuk area dak, sudut dak & dinding setinggi 50–100 cm:
 *           lantai kamar mandi, balkon, rooftop & dak outdoor + keliling dinding/parapetnya × tinggi naik dinding.
 * Semua sudah dikali jumlah unit seperti ringkasan lain. Hitungan RAB lain tidak berubah.
 */
import { wpWalls } from './rabBath';
import { archFieldArea } from './rabArch';
import { cornerGlassArea } from './rabCornerGlass';
import { wallShapeArea, wallShapeOf } from './rabWallShape';
import { holeArea } from './rabOpeningSize';
import { sharedHoleArea } from './rabWindowGroup';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { innerArea, roomClosedLength, roomOpenIntervals, sideLen, roomOpenings, unitCount } from './rabRooms';
import { floorKey, layoutSite, roomPolyOf } from './rabPlan';
import { finishEdges, finishSpan } from './rabFinishing';
import { extraWallParts } from './rabExtraWall';
import { sideFaces } from './rabWallShare';
import { hasSlab, roofless } from './rabStructure';
import { isWetRoom } from './rabPlint';
import { roomVoidArea } from './rabRoomExtras';
import { isRooftopRoom, kudaWallH } from './rabRooftopIds';
import { sideFromTo, type Pt } from './rabGeom';

export type WpKey = 'WALL_OUT' | 'PARAPET' | 'KM' | 'BALKON' | 'ROOFTOP' | 'DAK_OUT';
export type WpType = 'CAT' | 'SIKA';
export const WP_TYPE_OF: Record<WpKey, WpType> = { WALL_OUT: 'CAT', PARAPET: 'CAT', KM: 'SIKA', BALKON: 'SIKA', ROOFTOP: 'SIKA', DAK_OUT: 'SIKA' };
export const WP_TYPE_LABEL: Record<WpType, string> = {
  CAT: 'Cat waterproofing eksterior (dinding luar selain fasad)',
  SIKA: 'Waterproofing 2 komponen (dak, sudut dak & dinding)',
};
export const WP_LABEL: Record<WpKey, string> = {
  WALL_OUT: 'Dinding luar (selain fasad)',
  PARAPET: 'Dinding parapet',
  KM: 'Kamar mandi',
  BALKON: 'Balkon',
  ROOFTOP: 'Rooftop',
  DAK_OUT: 'Dak outdoor',
};
export const FACADE_LABEL: Record<NonNullable<RabSiteModel['wp_facade']>, string> = { S: 'Selatan', T: 'Timur', U: 'Utara', B: 'Barat', NONE: 'Tidak ada (semua dicat)' };
const FACADE_DIR: Record<string, Pt> = { S: [0, 1], T: [1, 0], U: [0, -1], B: [-1, 0] };

export interface WpItem {
  name: string;
  floor?: number;
  detail?: string;
  v: number;
}

export interface WaterproofSummary {
  total: number;
  cat: number;
  sika: number;
  /** Keliling sudut dak (m') yang ikut dilapis. */
  corner: number;
  upstand: number;
  by: Record<WpKey, number>;
  parts: Record<WpKey, string[]>;
  /** Isi `parts` yang belum dirangkai jadi kalimat, untuk daftar per ruangan. */
  items: Record<WpKey, WpItem[]>;
  /** Batch 19: luas muka luar bercat waterproofing per ruangan (sudah dikali unit), untuk mengurangi Pengecatan dinding. */
  wallOut: Map<string, number>;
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

export const upstandM = (site: Pick<RabSiteModel, 'wp_upstand_cm'>) => Math.min(100, Math.max(0, num(site.wp_upstand_cm, 50))) / 100;

/** Keliling yang naik ke dinding: sisi berdinding + sisi terbuka berparapet (m). */
function wetPerimeter(r: RabRoom): number {
  return r.sides.reduce((a, s, i) => {
    if (s !== 'TERBUKA') return a + roomClosedLength(r, i);
    const f = r.open_edges?.[i];
    return f?.kind === 'PARAPET' ? a + roomClosedLength({ ...r, sides: r.sides.map(() => 'LUAR') }, i) : a;
  }, 0);
}

export function waterproofSummary(site: RabSiteModel): WaterproofSummary {
  const by: Record<WpKey, number> = { WALL_OUT: 0, PARAPET: 0, KM: 0, BALKON: 0, ROOFTOP: 0, DAK_OUT: 0 };
  const parts: Record<WpKey, string[]> = { WALL_OUT: [], PARAPET: [], KM: [], BALKON: [], ROOFTOP: [], DAK_OUT: [] };
  const items: Record<WpKey, WpItem[]> = { WALL_OUT: [], PARAPET: [], KM: [], BALKON: [], ROOFTOP: [], DAK_OUT: [] };
  const pos = layoutSite(site);
  const up = upstandM(site);
  const fdir = FACADE_DIR[site.wp_facade ?? 'S'];
  let corner = 0;
  const add = (k: WpKey, v: number, name: string, detail?: string, floor?: number, sep = true) => {
    const label = !detail ? name : sep ? `${name} (${detail})` : `${name} ${detail}`;
    if (!(v > 0.0001)) return;
    by[k] += v;
    parts[k].push(`${label} ${f2(v)} m²`);
    items[k].push({ name, detail, floor, v });
  };
  const ops = (r: RabRoom, side: number) =>
    (r.openings || []).filter((o) => (o.side ?? 0) === side).reduce((a, o) => {
      const t = roomOpenings({ ...r, openings: [o] }, site)[0];
      return a + (t ? t.count * holeArea(t.type) : 0);
    }, 0) - sharedHoleArea(r, site, side) + cornerGlassArea(r, side);
  const wallOut = new Map<string, number>();
  /** Normal keluar sisi i searah fasad (± 45°)? */
  const isFacade = (poly: Pt[], i: number): boolean => {
    if (!fdir) return false;
    const [ia, ib] = sideFromTo(poly.length, i);
    const A = poly[ia];
    const B = poly[ib];
    const cx = poly.reduce((a, q) => a + q[0], 0) / poly.length;
    const cy = poly.reduce((a, q) => a + q[1], 0) / poly.length;
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    let nx = (B[1] - A[1]) / L;
    let ny = -(B[0] - A[0]) / L;
    const mx = (A[0] + B[0]) / 2;
    const my = (A[1] + B[1]) / 2;
    if ((cx - mx) * nx + (cy - my) * ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    return nx * fdir[0] + ny * fdir[1] > Math.SQRT1_2 - 1e-6;
  };

  for (const r of site.rooms) {
    const c = unitCount(site.unit_types, r.unit_type_id) || 1;
    const h = num(r.height);
    const rc = pos.get(r.id);
    const poly = rc ? roomPolyOf(r, rc) : null;
    // 1. Cat: dinding luar selain fasad (bukan Area).
    if (!r.area && poly) {
      let out = 0;
      /** Bagian yang memang ada di Pengecatan dinding (tanpa potong bukaan → muka utuh; dinding beton tidak ada di sana). */
      let painted = 0;
      r.sides.forEach((s, i) => {
        if (s !== 'LUAR' || isFacade(poly, i)) return;
        const shape = wallShapeOf(r, i);
        const full = roomClosedLength(r, i);
        const hs = r.side_h?.[i] != null && Number(r.side_h[i]) >= 0 ? Number(r.side_h[i]) : h;
        const wallA = shape && full > 0 ? wallShapeArea(shape, sideLen(r, i), hs, roomOpenIntervals(r, i)) : full * hs;
        // Batch 19: hanya ruas yang di denah menghadap udara luar (bukan ruangan, teras, atau balkon).
        const face = wallA * (sideFaces(site, r, i)?.free ?? 1);
        // Bidang arch dicat sendiri (lihat rabArch), jadi bukan bagian cat dinding ini.
        const arch = archFieldArea(r, i);
        const net = Math.max(0, face - ops(r, i) - arch);
        out += net;
        painted += site.deduct_openings ? net : Math.max(0, face - arch);
      });
      // Revisi Batch 19: Dinding Tambahan tetap ada penuh di baris cat dinding (seperti parapet), jadi tidak masuk `painted`.
      if (!site.wp_parapet_off) for (const g of extraWallParts(r)) if (g.kind === 'LUAR') out += 2 * g.len * (g.h || h);
      if (painted > 0) wallOut.set(r.id, painted * c);
      add('WALL_OUT', out * c, r.name, undefined, floorKey(r));
    }
    // 2. Sika: lantai + naik dinding.
    const sika = (k: 'KM' | 'BALKON' | 'ROOFTOP' | 'DAK_OUT') => {
      // Revisi 14 Des: dak rooftop dikurangi void (kuda-kuda di bawah atap & manhole).
      const floor = Math.max(0, innerArea(r, site) - (isRooftopRoom(site, r) ? roomVoidArea(r) : 0));
      let per = wetPerimeter(r);
      // Rooftop: dinding kuda-kuda di keliling void ikut dilapis setinggi naik dinding.
      if (isRooftopRoom(site, r)) for (const v of r.voids || []) if (v.kind === 'KUDA' && kudaWallH(v) > 0) { const xs = v.pts.map((q) => q.x); const ys = v.pts.map((q) => q.y); per += 2 * (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys)); }
      corner += per * c;
      // Kamar mandi dengan tinggi waterproofing sendiri: per sisi, dikurangi pintu & jendela.
      const own = k === 'KM' ? wpWalls(site, r, up, pos) : null;
      if (own) return add(k, (floor + own.area) * c, r.name, `lantai ${f2(floor)} + dinding ${own.parts.join(' + ')}`, floorKey(r));
      add(k, (floor + per * up) * c, r.name, `lantai ${f2(floor)} + keliling ${f2(per)} × ${f2(up)}`, floorKey(r));
    };
    const k = kindOf(r);
    if (k) {
      sika(k);
      continue;
    }
    if (!rc || !poly) continue;
    if (site.dak_lantai) {
      // Lantai ruangan ini dari dak, tidak beratap, dan sifatnya luar (Area / ada sisi terbuka / nama teras dll.).
      const outdoor = !!r.area || r.sides.includes('TERBUKA') || OUTDOOR_NAME.test(r.name);
      if (hasSlab(r, site) && outdoor && roofless(site, r, pos)) sika('DAK_OUT');
    } else if (hasSlab(r, site)) {
      // Aturan lama: dak di atas ruangan; terbuka bila tidak ada ruangan di lantai atasnya pada titik tengah.
      const cx = poly.reduce((a, q) => a + q[0], 0) / poly.length;
      const cy = poly.reduce((a, q) => a + q[1], 0) / poly.length;
      const covered = site.rooms.some((o) => {
        if (floorKey(o) !== floorKey(r) + 1) return false;
        const oc = pos.get(o.id);
        return !!oc && cx >= oc.x && cx <= oc.x + oc.w && cy >= oc.y && cy <= oc.y + oc.h;
      });
      if (!covered) {
        const floor = innerArea(r, site);
        add('DAK_OUT', floor * c, r.name, `dak atap ${f2(floor)}`, floorKey(r));
      }
    }
  }
  // Area lama (belum berformat ruangan): hanya lantai Balkon/Rooftop.
  for (const a of site.areas || []) {
    if (a.kind === 'BALKON' || a.kind === 'ROOFTOP') add(a.kind, num(a.w) * num(a.h), a.name, 'lantai');
  }
  // Parapet (Sisi Terbuka / tepi void / tepi dak jenis parapet): dua muka + bagian atas → cat eksterior.
  const floors = [...new Set(site.rooms.map(floorKey))];
  for (const fl of site.wp_parapet_off ? [] : floors)
    for (const e of finishEdges(site, fl, pos, true)) {
      const f = e.fin;
      if (!f || f.kind !== 'PARAPET') continue;
      const { len } = finishSpan(e, f);
      const hh = num(f.h, 1);
      const ww = num(f.w, 0.15);
      add('PARAPET', len * (2 * hh + ww) * (unitCount(site.unit_types, e.room.unit_type_id) || 1), e.label, `${f2(len)} × (2×${f2(hh)} + ${f2(ww)})`, fl, false);
    }
  const cat = by.WALL_OUT + by.PARAPET;
  const sika = by.KM + by.BALKON + by.ROOFTOP + by.DAK_OUT;
  return { total: cat + sika, cat, sika, corner, upstand: up, by, parts, items, wallOut };
}

/** Rincian satu jenis untuk keterangan baris RAB. */
export function waterproofExplain(w: WaterproofSummary, t: WpType): string {
  const keys = (Object.keys(WP_TYPE_OF) as WpKey[]).filter((k) => WP_TYPE_OF[k] === t && w.by[k] > 0);
  const body = keys.map((k) => `${WP_LABEL[k]}: ${w.parts[k].join(' + ')}`).join(' · ');
  return `${body} = ${f2(t === 'CAT' ? w.cat : w.sika)} m²`;
}
