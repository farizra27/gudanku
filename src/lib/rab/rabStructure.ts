/**
 * RaB.Ku Tahap G: struktur dari denah.
 *
 * - Kolom induk (K1) di setiap pojok/pertemuan dinding; cakar ayam di bawah K1 lantai 1.
 * - Kolom praktis (KP) di sepanjang dinding bila jarak antar kolom > jarak maksimum.
 * - Tinggi K1 = tinggi dinding + tinggi balok induk + tebal dak (bila ruangan di sekitarnya berdak).
 *   Tinggi KP = tinggi dinding (sampai bawah ring balok).
 * - Sloof = panjang as dinding lantai 1; ring balok = panjang as dinding tiap lantai.
 * - Dak = luas ruangan berdak (lantai di atasnya ada; balkon default tanpa dak).
 */
import { hangW } from './rabWallMat';
import { landBeamPrims, landColumnPrims, landTotals } from './rabPlotFrame';
import { areaBeamEdges, areaBeamPrims, areaColumnPrims, areaStructTotals } from './rabAreaStruct';
import { hasInnerSlab, innerSlabArea, roomVoidArea, voidContains } from './rabRoomExtras';
import type { RabBeamAdded, RabRoom, RabSiteModel, RabStructure } from '@/types/rab';
import { extraWallJoints, extraWallSegs } from './rabExtraWall';
import { drawWallT, floorKey, floorsOf, layoutSite, roomEdges, roomPolyOf, frameLines, type PlacedOpening, type Prim, type Rect, type WallLine } from './rabPlan';
import { isFreeRoom, lineKey, lineParam, linePoint, pointInPoly, roomArea, sideFromTo } from './rabGeom';
import { depthAt, hasPeil } from './rabPeil';
import { beamDimsAt, buildingCenter, elev0, floorWallH, groundAt, isRingFloor, ringDims } from './rabElevation';
import { stairCenter, stairGeometry, stairSloofLen, stairsOn } from './rabStairs';
import { calcView, rawView } from './rabAreaRoom';
import { rabUid } from './rabId';
import { mergeIntervals, subtractIntervals } from './rabRooms';
import { shiftCornerCols } from './rabCornerGlass';
import { lintelDims } from './rabTopian';
import { columnUnderStair, stairCeil } from './rab3dGeom';
import { floorToFloor } from './rabStairAuto';
import { wallSideH, wallTopAt } from './rabWallShape';
import { voidBeamAxis, voidEdgeBeams } from './rabVoidBeam';
import { parapetColExtra, parapetFrames, parapetHeightNear, parapetSpans } from './rabParapetFrame';

export const DEFAULT_STRUCTURE: RabStructure = {
  col_size: 0.2,
  prac_size: 0.13,
  max_span: 3,
  beam_h: 0.3,
  beam_w: 0.15,
  slab_t: 0.12,
  foot_size: 0.8,
  foot_t: 0.2,
  foot_depth: 1,
  sloof_w: 0.15,
  sloof_h: 0.2,
};

export function structureOf(site: RabSiteModel): RabStructure {
  // Notulen 02 (F): col_l / prac_l kosong = sama dengan P (lihat columnDims).
  return { ...DEFAULT_STRUCTURE, ...(site.structure || {}) };
}

/** Notulen 02 (F): ukuran P × L (m) dan rotasi (derajat) satu kolom. */
export function columnDims(st: RabStructure, c: Pick<ColumnPoint, 'kind' | 'w' | 'l'>): { w: number; l: number } {
  const w = Number(c.w) > 0 ? Number(c.w) : c.kind === 'K1' ? st.col_size : st.prac_size;
  const l = Number(c.l) > 0 ? Number(c.l) : c.kind === 'K1' ? Number(st.col_l) || st.col_size : Number(st.prac_l) || st.prac_size;
  return { w, l };
}

const EPS = 0.03;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Ruangan berdak?
 * - Aturan lama (site.dak_lantai kosong): dak DI ATAS ruangan. Default: ada lantai di atasnya dan bukan balkon.
 * - Revisi 10 Des malam (site.dak_lantai = true): "Ruangan Dak Lantai" = lantai ruangan ini sendiri dari dak beton
 *   (seperti lantai 2 ke atas). Default: bukan lantai terbawah. Void dibuat di ruangan ini (lantainya bolong).
 */
export function hasSlab(room: RabRoom, site: RabSiteModel): boolean {
  if (typeof room.slab === 'boolean') return room.slab;
  if (site.dak_lantai) {
    const low = Math.min(...site.rooms.map(floorKey));
    return floorKey(room) > low;
  }
  if (/balkon|balcony/i.test(room.name)) return false;
  const top = Math.max(...site.rooms.map(floorKey));
  return floorKey(room) < top;
}

/**
 * Update 22 Des malam: Area memakai Dak Lantai? Topian & Atap punya hitungan sendiri, jadi hanya bila dipilih manual.
 * Centang "Dak lantai" di Struktur area = pilihan yang sama dengan Ruangan Dak Lantai › Dengan Dak.
 */
export function areaHasDak(site: RabSiteModel, r: RabRoom): boolean {
  if (!r.area || floorKey(r) <= Math.min(...site.rooms.map(floorKey))) return false;
  return r.slab === true || !!r.area.opts?.dak || (hasSlab(r, site) && r.area.kind !== 'TOPIAN' && r.area.kind !== 'ATAP');
}

/**
 * Lantai tempat ruangan pemilik dak yang menumpu di atas dinding lantai `floor`.
 * Aturan lama = lantai itu sendiri (dak di atas ruangan); dak_lantai = lantai berikutnya di atasnya (lantai ruangan atas).
 * null = tidak ada lantai di atasnya.
 */
export function roofless(site: RabSiteModel, room: RabRoom, pos = layoutSite(site)): boolean {
  // Ruangan tanpa dak di atasnya (butuh atap). Aturan lama: !hasSlab. dak_lantai: tidak ada ruangan berdak lantai di atas pusatnya.
  if (!site.dak_lantai) return !hasSlab(room, site);
  const of = slabOwnerFloor(site, floorKey(room));
  const rc = pos.get(room.id);
  if (of == null || !rc) return true;
  const [cx, cy] = centroid(roomPolyOf(room, rc));
  return !roomsAt(site, of, pos, cx, cy).some((r) => hasSlab(r, site));
}
const centroid = (p: [number, number][]): [number, number] => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];

export function slabOwnerFloor(site: RabSiteModel, floor: number): number | null {
  if (!site.dak_lantai) return floor;
  const above = floorsOf(site).filter((f) => f > floor);
  return above.length ? above[0] : null;
}

export interface ColumnPoint {
  x: number;
  y: number;
  kind: 'K1' | 'KP';
  floor: number;
  /** Tinggi kolom (m). */
  height: number;
  /** Tahap 5: saran awal sistem bila jenisnya diubah user (K1 ↔ KP). */
  suggested?: 'K1' | 'KP';
  /** Tahap 5: id kolom praktis manual. */
  manual_id?: string;
  /** Notulen 02 (F): rotasi (derajat) & ukuran P × L sendiri (m). */
  rot?: number;
  w?: number;
  l?: number;
  /** Notulen 02 (F): posisi asal kolom saran sistem (kunci ubahan) bila sudah digeser. */
  key?: { x: number; y: number };
  /** Notulen 02: letak kolom di cakar ayam 0..8 pilihan user (kosong = otomatis). */
  foot_anchor?: number;
  /** Revisi 17 Des: panjang kolom tanam di bawahnya (m) — K1 lantai terbawah: atas plat cakar ayam s/d lantai. */
  tanam?: number;
  /** Update 22 Des: kolom praktis Dinding Tambahan — berdiri bebas setinggi dindingnya, tanpa balok di atasnya. */
  free?: boolean;
  /** Update 22 Des malam: tinggi Dinding Parapet tempat kolom ini berdiri (m), bila bukan di dinding penuh. */
  par?: number;
  /** 1 Jan: Kolom Praktis otomatis Dinding Parapet; baru menjadi kolom user saat diubah. */
  auto_par?: boolean;
  /** Update 22 Des malam: tinggi yang diisi user (m) & tinggi penuh mengikuti dinding ruangan. */
  own_h?: number;
  full_h?: number;
}

function onLine(w: WallLine, x: number, y: number): boolean {
  if (w.o === 'D') {
    const q = lineParam('D', w.c, x, y, w.ang);
    return Math.abs(q.off) < EPS && q.t >= w.a - EPS && q.t <= w.b + EPS;
  }
  const [c, t] = w.o === 'H' ? [y, x] : [x, y];
  return Math.abs(c - w.c) < EPS && t >= w.a - EPS && t <= w.b + EPS;
}

function roomsAt(site: RabSiteModel, floor: number, pos: Map<string, Rect>, x: number, y: number): RabRoom[] {
  return site.rooms.filter((r) => {
    if (floorKey(r) !== floor) return false;
    const rc = pos.get(r.id);
    if (rc && isFreeRoom(r)) {
      const poly = roomPolyOf(r, rc);
      return pointInPoly(poly, x, y) || poly.some((p, i) => {
        const q = poly[(i + 1) % poly.length];
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const k = ((x - p[0]) * (q[0] - p[0]) + (y - p[1]) * (q[1] - p[1])) / (len * len);
        const kk = Math.max(0, Math.min(1, k));
        return Math.hypot(x - (p[0] + kk * (q[0] - p[0])), y - (p[1] + kk * (q[1] - p[1]))) <= EPS;
      });
    }
    return !!rc && x >= rc.x - EPS && x <= rc.x + rc.w + EPS && y >= rc.y - EPS && y <= rc.y + rc.h + EPS;
  });
}

/** Tebal dak di atas kolom lantai `floor` di titik (x, y); 0 bila tanpa dak. */
export function columnSlabT(site: RabSiteModel, floor: number, x: number, y: number, pos = layoutSite(site)): number {
  const of = slabOwnerFloor(site, floor);
  return of != null && roomsAt(site, of, pos, x, y).some((r) => hasSlab(r, site)) ? structureOf(site).slab_t : 0;
}

/** Tinggi bebas di bawah tangga untuk kolom di titik ini (m dari lantai); null = tidak di bawah tangga. */
function stairTopAt(site: RabSiteModel, floor: number, pos: Map<string, Rect>, x: number, y: number, half: number): number | null {
  let z: number | null = null;
  for (const t of stairsOn(site.stairs, floor)) {
    if (t.view_only || t.kind === 'TRAP') continue;
    const c = stairCeil(t, floorToFloor(site, floor, Number(t.height) || 3));
    if (!c.inside(x, y)) continue;
    const near = site.rooms
      .filter((r) => floorKey(r) === floor && pos.get(r.id))
      .map((r) => ({ id: r.id, pl: roomPolyOf(r, pos.get(r.id)!), a: roomArea(r) }))
      .sort((p, q) => p.a - q.a);
    const roomId = (q: [number, number]) => near.find((o) => pointInPoly(o.pl, q[0], q[1]))?.id ?? null;
    const host = c.foot ? roomId(c.foot) : null;
    const v = columnUnderStair(c, [x, y], half, half, (q) => host != null && roomId(q) === host);
    if (v != null) z = z == null ? v : Math.min(z, v);
  }
  return z;
}

/** Titik kolom satu lantai. */
export function columnsOf(site: RabSiteModel, floor: number, pos = layoutSite(site)): ColumnPoint[] {
  const raw = site;
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const st = structureOf(site);
  const walls = frameLines(site, floor, pos);
  let pts: { x: number; y: number }[] = [];
  const addPt = (x: number, y: number) => {
    if (!pts.some((p) => Math.abs(p.x - x) < EPS && Math.abs(p.y - y) < EPS)) pts.push({ x: r3(x), y: r3(y) });
  };
  // Pojok ruangan dan ujung dinding yang berada di garis dinding.
  for (const r of site.rooms) {
    if (floorKey(r) !== floor) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    const corners = isFreeRoom(r)
      ? roomPolyOf(r, rc)
      : [
          [rc.x, rc.y],
          [rc.x + rc.w, rc.y],
          [rc.x, rc.y + rc.h],
          [rc.x + rc.w, rc.y + rc.h],
        ];
    for (const [x, y] of corners) {
      if (walls.some((w) => onLine(w, x, y))) addPt(x, y);
    }
  }
  for (const w of walls) {
    if (w.o === 'D') {
      addPt(...linePoint('D', w.c, w.a, w.ang));
      addPt(...linePoint('D', w.c, w.b, w.ang));
    } else if (w.o === 'H') {
      addPt(w.a, w.c);
      addPt(w.b, w.c);
    } else {
      addPt(w.c, w.a);
      addPt(w.c, w.b);
    }
  }
  // Kaca mati sudut: kolom di titik sudutnya digeser ke tepi kaca.
  pts = shiftCornerCols(site, floor, pos, pts, columnDims(st, { kind: 'K1' }).w);
  // Notulen 02 revisi 4: kolom di lantai terbawah yang menyentuh ruangan rendah bertambah panjang sedalam beda peil di titik itu.
  const lowestFloor = floorsOf(site)[0];
  const peilExtra = (rs: RabRoom[], x: number, y: number) => {
    if (floor !== lowestFloor) return 0;
    let d = 0;
    for (const r of rs) {
      const rc = pos.get(r.id);
      if (!rc || !hasPeil(r)) continue;
      d = Math.max(d, depthAt(r, roomPolyOf(r, rc), x, y));
    }
    return d;
  };
  // QA 18 Des: kolom lantai tepat di bawah Rooftop yang berdiri di garis parapet rooftop diteruskan setinggi parapet.
  const rfl = site.rooftop?.floor;
  const pSpans = rfl != null && rfl === floor + 1 ? parapetSpans(site, rfl, pos) : [];
  const heightAt = (x: number, y: number, kind: 'K1' | 'KP') => {
    const rs = roomsAt(site, floor, pos, x, y);
    const pex = pSpans.length ? parapetColExtra(site, floor, x, y, pSpans) : 0;
    const wall = Math.max(0, ...rs.map((r) => Number(r.height) || 0));
    const ex = peilExtra(rs, x, y);
    // Revisi 17 Des: K1 & KP mengikuti dinding — tinggi cor = dinding + balok induk/ring + tebal dak di atasnya (bila ada).
    // Kolom tanam (di bawah lantai terbawah) dihitung terpisah (`tanam`).
    void kind;
    const of = slabOwnerFloor(site, floor);
    const slab = (of === floor ? rs : of == null ? [] : roomsAt(site, of, pos, x, y)).some((r) => hasSlab(r, site)) ? st.slab_t : 0;
    return r2(wall + beamDimsAt(site, floor).h + slab + ex + pex);
  };
  /** Kolom praktis mengikuti tinggi dinding: tinggi dinding tertinggi di titik itu bila lebih rendah dari dinding ruangannya. */
  const lowKp = (x: number, y: number): number | null => {
    let top = -1;
    for (const r of site.rooms) {
      const rc = floorKey(r) === floor ? pos.get(r.id) : undefined;
      if (!rc) continue;
      for (const e of roomEdges(r, rc)) {
        if (r.sides[e.side] === 'TERBUKA') continue;
        const q = lineParam(e.o, e.c, x, y, e.ang);
        if (Math.abs(q.off) > 0.05 || q.t < e.a - EPS || q.t > e.b + EPS) continue;
        top = Math.max(top, wallTopAt(r, e.side, (e.rev ? e.b - q.t : q.t - e.a) / Math.max(0.01, e.b - e.a)));
      }
    }
    const full = Math.max(0, ...roomsAt(site, floor, pos, x, y).map((r) => Number(r.height) || 0));
    return top >= 0 && top < full - 0.01 ? top : null;
  };
  /** Kolom apa pun berhenti di bidang bawah tangga; kolom praktis juga berhenti di puncak dinding rendah. */
  const fit = (c: ColumnPoint): ColumnPoint => {
    if (c.free) return c;
    const d = columnDims(st, c);
    const h = Math.min(c.kind === 'KP' ? (lowKp(c.x, c.y) ?? Infinity) : Infinity, stairTopAt(site, floor, pos, c.x, c.y, Math.max(d.w, d.l) / 2 - 0.005) ?? Infinity);
    return h < c.height - 0.01 ? { ...c, height: r2(h), free: true } : c;
  };
  const center = buildingCenter(site, pos);
  const e0 = elev0(site);
  /** Revisi 17 Des: kolom tanam K1 lantai terbawah = atas plat cakar ayam s/d lantai (otomatis + elevasi lantai dari tanah). */
  const tanamAt = (x: number, y: number) => {
    if (floor !== lowestFloor) return undefined;
    const base = Number(st.tanam_h) > 0 ? Number(st.tanam_h) : Math.max(0, st.foot_depth - st.foot_t);
    return r2(Math.max(0, base + e0 - groundAt(site, x, y, center) - peilExtra(roomsAt(site, floor, pos, x, y), x, y)));
  };
  const out: ColumnPoint[] = pts.map((p) => ({ ...p, kind: 'K1', floor, height: heightAt(p.x, p.y, 'K1') }));
  // Kolom praktis di sepanjang dinding (Notulen 02: bawaannya mati untuk semua proyek; nyalakan lewat auto_kp).
  const span = Math.max(1, Number(st.max_span) || 3);
  for (const w of st.auto_kp === true ? walls : []) {
    const along = pts
      .filter((p) => onLine(w, p.x, p.y))
      .map((p) => (w.o === 'D' ? lineParam('D', w.c, p.x, p.y, w.ang).t : w.o === 'H' ? p.x : p.y))
      .sort((a, b) => a - b);
    for (let i = 0; i + 1 < along.length; i++) {
      const gap = along[i + 1] - along[i];
      const n = Math.ceil(gap / span - 1e-6) - 1;
      for (let k = 1; k <= n; k++) {
        const t = r3(along[i] + (gap * k) / (n + 1));
        const [x, y] = w.o === 'D' ? linePoint('D', w.c, t, w.ang).map(r3) : w.o === 'H' ? [t, w.c] : [w.c, t];
        const c = fit({ x, y, kind: 'KP', floor, height: heightAt(x, y, 'KP') });
        if (c.height > 0.1) out.push(c);
      }
    }
  }
  // Tahap 5: ubahan user K1 ↔ KP (simpan saran awal) dan kolom praktis manual.
  // Update 22 Des: kolom praktis otomatis di tiap ujung & sudut Dinding Tambahan (kecuali yang sudah ada kolomnya).
  const freeH = new Map<string, number>();
  for (const r of site.rooms) {
    const rc = r.extra_walls?.length && floorKey(r) === floor ? pos.get(r.id) : undefined;
    if (!rc) continue;
    for (const j of extraWallJoints(extraWallSegs(r, roomPolyOf(r, rc)))) {
      if (out.some((c) => Math.hypot(c.x - j.x, c.y - j.y) < 0.1)) continue;
      out.push({ x: j.x, y: j.y, kind: 'KP', floor, height: r2(j.h), free: true });
      freeH.set(`${j.x},${j.y}`, r2(j.h));
    }
  }
  const ovs = (site.column_overrides || []).filter((o) => o.floor === floor && !o.par);
  const mans = (site.manual_columns || []).filter((m) => m.floor === floor);
  // Revisi 17 Des: kolom tanam hanya di bawah K1 lantai terbawah (posisi akhir setelah digeser).
  const withTanam = (list: ColumnPoint[]): ColumnPoint[] =>
    list.map((c) => {
      const t = c.kind === 'K1' ? tanamAt(c.x, c.y) : undefined;
      return t == null ? c : { ...c, tanam: t };
    });
  for (let i = 0; i < out.length; i++) if (out[i].kind === 'K1') out[i] = fit(out[i]);
  if (!ovs.length && !mans.length) return withTanam(out);
  // Update 22 Des malam: kolom di garis Dinding Parapet (bukan di dinding penuh) setinggi parapetnya. K1 tetap setinggi
  // lantai karena bisa memikul atap/dak, kecuali di Rooftop; tinggi yang diisi user selalu dipakai.
  const parHere = parapetSpans(raw, floor, pos);
  const limit = (c: ColumnPoint, h?: number): ColumnPoint => {
    const near = parHere.length && !walls.some((w) => onLine(w, c.x, c.y)) ? parapetHeightNear(parHere, c.x, c.y) : 0;
    const own = Number(h) > 0 ? Number(h) : 0;
    if (!near && !own) return c;
    const auto = near && (c.kind === 'KP' || rfl === floor) ? near : c.height;
    const height = r2(Math.min(own || auto, c.height));
    return { ...c, full_h: c.height, ...(near ? { par: near } : {}), ...(own ? { own_h: own } : {}), ...(height < c.height - 0.005 ? { height, free: true } : {}) };
  };
  const res: ColumnPoint[] = [];
  for (const c0 of out) {
    const ov = ovs.find((o) => Math.abs(o.x - c0.x) < EPS && Math.abs(o.y - c0.y) < EPS);
    if (!ov) {
      res.push(c0);
      continue;
    }
    if (ov.removed) continue;
    let c: ColumnPoint = c0;
    if (ov.kind !== c.kind) c = { ...c, kind: ov.kind, suggested: c.kind, height: freeH.get(`${c.x},${c.y}`) ?? heightAt(c.x, c.y, ov.kind), free: freeH.has(`${c.x},${c.y}`) || undefined };
    if (ov.to) c = { ...c, key: { x: c0.x, y: c0.y }, x: r3(ov.to.x), y: r3(ov.to.y), height: freeH.has(`${c0.x},${c0.y}`) ? c.height : heightAt(ov.to.x, ov.to.y, c.kind) };
    if (ov.rot) c = { ...c, rot: ov.rot };
    if (Number(ov.w) > 0) c = { ...c, w: ov.w };
    if (Number(ov.l) > 0) c = { ...c, l: ov.l };
    if (ov.foot_anchor != null) c = { ...c, foot_anchor: ov.foot_anchor };
    res.push(limit(fit(c), ov.h));
  }
  for (const m of mans) {
    if (res.some((c) => Math.abs(c.x - m.x) < EPS && Math.abs(c.y - m.y) < EPS)) continue;
    const kind = m.kind === 'K1' ? 'K1' : 'KP';
    res.push(limit(fit({
      x: r3(m.x),
      y: r3(m.y),
      kind,
      floor,
      height: heightAt(m.x, m.y, kind),
      manual_id: m.id,
      ...(m.rot ? { rot: m.rot } : {}),
      ...(Number(m.w) > 0 ? { w: m.w } : {}),
      ...(Number(m.l) > 0 ? { l: m.l } : {}),
      ...(m.foot_anchor != null ? { foot_anchor: m.foot_anchor } : {}),
    }), m.h));
  }
  return withTanam(res);
}

/** Tahap 5: ubah jenis kolom di titik (x, y) — simpan saran sistem; kembali ke saran = hapus ubahan. */
export function setColumnKind(site: RabSiteModel, floor: number, x: number, y: number, kind: 'K1' | 'KP'): RabSiteModel {
  const base = columnsOf({ ...site, column_overrides: [], manual_columns: [] }, floor).find(
    (c) => Math.abs(c.x - x) < EPS && Math.abs(c.y - y) < EPS
  );
  const cur = (site.column_overrides || []).find((o) => o.floor === floor && !o.par && Math.abs(o.x - x) < EPS && Math.abs(o.y - y) < EPS);
  const rest = (site.column_overrides || []).filter((o) => o !== cur);
  const extra = cur ? { ...(cur.removed ? { removed: true } : {}), ...(cur.rot ? { rot: cur.rot } : {}), ...(cur.w ? { w: cur.w } : {}), ...(cur.l ? { l: cur.l } : {}), ...(cur.h ? { h: cur.h } : {}), ...(cur.to ? { to: cur.to } : {}) } : {};
  if (!base) return { ...site, column_overrides: rest.length ? rest : undefined };
  if (base.kind === kind && !Object.keys(extra).length) return { ...site, column_overrides: rest.length ? rest : undefined };
  return { ...site, column_overrides: [...rest, { floor, x: r3(x), y: r3(y), kind, suggested: base.kind, ...extra }] };
}

/**
 * Notulen 02 (F): ubah satu kolom (rotasi, ukuran, posisi, jenis, hapus). Kolom manual diubah langsung;
 * kolom saran sistem disimpan sebagai ubahan di titik asalnya. Sloof manual yang ujungnya di kolom ikut digeser.
 */
export function patchColumn(
  site: RabSiteModel,
  floor: number,
  col: ColumnPoint,
  p: { kind?: 'K1' | 'KP'; rot?: number; w?: number; l?: number; h?: number; x?: number; y?: number; removed?: boolean; foot_anchor?: number | null }
): RabSiteModel {
  if (col.auto_par) {
    // KP parapet otomatis: aslinya dicoret, penggantinya kolom user biasa di titik yang sama / baru.
    const off = removeParapetCols(site, [col]);
    if (p.removed) return off;
    const m = { id: rabUid(), floor, x: r3(p.x ?? col.x), y: r3(p.y ?? col.y), ...(p.kind === 'K1' ? { kind: 'K1' as const } : {}), ...(p.rot ? { rot: norm360(p.rot) } : {}), ...(p.w ? { w: p.w } : {}), ...(p.l ? { l: p.l } : {}), ...(p.h ? { h: r3(p.h) } : {}) };
    return { ...off, manual_columns: [...(off.manual_columns || []), m] };
  }
  let next: RabSiteModel = site;
  const moved = p.x != null && p.y != null && (Math.abs(p.x - col.x) > 1e-4 || Math.abs(p.y - col.y) > 1e-4);
  if (col.manual_id) {
    if (p.removed) {
      const rest = (site.manual_columns || []).filter((m) => m.id !== col.manual_id);
      return { ...site, manual_columns: rest.length ? rest : undefined };
    }
    next = {
      ...site,
      manual_columns: (site.manual_columns || []).map((m) => {
        if (m.id !== col.manual_id) return m;
        const n = { ...m };
        if (p.kind) n.kind = p.kind === 'K1' ? 'K1' : undefined;
        if (p.rot != null) n.rot = norm360(p.rot) || undefined;
        if (p.w != null) n.w = p.w > 0 ? p.w : undefined;
        if (p.l != null) n.l = p.l > 0 ? p.l : undefined;
        if (p.h != null) n.h = p.h > 0 ? r3(p.h) : undefined;
        if (p.foot_anchor !== undefined) n.foot_anchor = p.foot_anchor ?? undefined;
        if (moved) {
          n.x = r3(p.x!);
          n.y = r3(p.y!);
        }
        return n;
      }),
    };
  } else {
    const k = col.key ?? { x: col.x, y: col.y };
    const base = columnsOf({ ...site, column_overrides: [], manual_columns: [] }, floor).find((c) => Math.abs(c.x - k.x) < EPS && Math.abs(c.y - k.y) < EPS);
    const cur = (site.column_overrides || []).find((o) => o.floor === floor && !o.par && Math.abs(o.x - k.x) < EPS && Math.abs(o.y - k.y) < EPS);
    const rest = (site.column_overrides || []).filter((o) => o !== cur);
    const suggested = base?.kind ?? col.suggested ?? col.kind;
    const o = { ...(cur || { floor, x: r3(k.x), y: r3(k.y), kind: col.kind, suggested }) };
    if (p.kind) o.kind = p.kind;
    if (p.removed) o.removed = true;
    if (p.rot != null) o.rot = norm360(p.rot) || undefined;
    if (p.w != null) o.w = p.w > 0 ? p.w : undefined;
    if (p.l != null) o.l = p.l > 0 ? p.l : undefined;
    if (p.h != null) o.h = p.h > 0 ? r3(p.h) : undefined;
    if (p.foot_anchor !== undefined) o.foot_anchor = p.foot_anchor ?? undefined;
    if (moved) o.to = Math.abs(p.x! - k.x) < 1e-4 && Math.abs(p.y! - k.y) < 1e-4 ? undefined : { x: r3(p.x!), y: r3(p.y!) };
    (Object.keys(o) as (keyof typeof o)[]).forEach((kk) => o[kk] === undefined && delete o[kk]);
    const trivial = o.kind === suggested && !o.removed && !o.rot && !o.w && !o.l && !o.h && !o.to && o.foot_anchor == null;
    next = { ...site, column_overrides: trivial ? (rest.length ? rest : undefined) : [...rest, o] };
  }
  if (moved && site.sloof_added?.length) {
    const near = (x: number, y: number) => Math.abs(x - col.x) < EPS && Math.abs(y - col.y) < EPS;
    next = {
      ...next,
      sloof_added: site.sloof_added.map((g) => ({
        ...g,
        ...(near(g.x1, g.y1) ? { x1: r3(p.x!), y1: r3(p.y!) } : {}),
        ...(near(g.x2, g.y2) ? { x2: r3(p.x!), y2: r3(p.y!) } : {}),
      })),
    };
  }
  return next;
}

/** 1 Jan: Kolom Praktis otomatis Dinding Parapet di lantai ini, sebagai kolom yang bisa dipilih di denah. */
export function parapetCols(site: RabSiteModel, floor: number, pos = layoutSite(site)): ColumnPoint[] {
  const view = calcView(site);
  const fr = parapetFrames(view, pos, parapetSkip(view, pos)).find((x) => x.floor === floor);
  return (fr?.kp || []).map((k) => ({ x: r3(k.p[0]), y: r3(k.p[1]), kind: 'KP', floor, height: r2(k.h), par: k.h, auto_par: true }));
}
/** Coret KP parapet otomatis di titik-titik ini. */
export function removeParapetCols(site: RabSiteModel, cols: Pick<ColumnPoint, 'x' | 'y' | 'floor'>[]): RabSiteModel {
  return { ...site, column_overrides: [...(site.column_overrides || []), ...cols.map((c) => ({ floor: c.floor, x: c.x, y: c.y, kind: 'KP' as const, suggested: 'KP' as const, removed: true, par: true }))] };
}
/** Kembalikan semua KP parapet otomatis di lantai ini. */
export function restoreParapetCols(site: RabSiteModel, floor: number): RabSiteModel {
  const rest = (site.column_overrides || []).filter((o) => !(o.par && o.floor === floor));
  return { ...site, column_overrides: rest.length ? rest : undefined };
}

const norm360 = (d: number) => {
  const v = ((Math.round(Number(d) || 0) % 360) + 360) % 360;
  return v;
};

/** Tahap 5: titik terdekat di as dinding (untuk menempelkan KP manual), null bila > maxDist. */
export function snapToWall(site: RabSiteModel, floor: number, x: number, y: number, maxDist = 0.4): { x: number; y: number } | null {
  let best: { x: number; y: number; d: number } | null = null;
  for (const w of frameLines(site, floor)) {
    const ang = w.ang ?? (w.o === 'V' ? 90 : 0);
    const q = lineParam(w.o, w.c, x, y, ang);
    const t = Math.max(w.a, Math.min(w.b, q.t));
    const [px, py] = linePoint(w.o, w.c, t, ang);
    const d = Math.hypot(px - x, py - y);
    if (d <= maxDist && (!best || d < best.d)) best = { x: r3(px), y: r3(py), d };
  }
  return best ? { x: best.x, y: best.y } : null;
}

export interface SloofSeg {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  len: number;
  manual_id?: string;
  w?: number;
  h?: number;
}

/** Tahap 5: segmen sloof otomatis (as dinding lantai terbawah dipecah di titik K1) + tambahan manual, dikurangi yang dihapus. */
export function sloofSegments(site: RabSiteModel, pos = layoutSite(site), withRemoved = false): (SloofSeg & { removed?: boolean })[] {
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const fl = floorsOf(site)[0];
  if (fl == null) return [];
  const walls = frameLines(site, fl, pos);
  const k1 = columnsOf(site, fl, pos).filter((c) => c.kind === 'K1');
  const removed = new Set(site.sloof_removed || []);
  const out: (SloofSeg & { removed?: boolean })[] = [];
  for (const w of walls) {
    const ang = w.ang ?? (w.o === 'V' ? 90 : 0);
    const ts = [w.a, w.b, ...k1.filter((c) => onLine(w, c.x, c.y)).map((c) => lineParam(w.o, w.c, c.x, c.y, ang).t)].sort((a, b) => a - b);
    const cuts: number[] = [];
    for (const t of ts) if (!cuts.length || t - cuts[cuts.length - 1] > EPS) cuts.push(r3(t));
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [x1, y1] = linePoint(w.o, w.c, cuts[i], ang).map(r3);
      const [x2, y2] = linePoint(w.o, w.c, cuts[i + 1], ang).map(r3);
      const key = `${Math.round(x1 * 100)},${Math.round(y1 * 100)}-${Math.round(x2 * 100)},${Math.round(y2 * 100)}`;
      const isRemoved = removed.has(key);
      if (isRemoved && !withRemoved) continue;
      out.push({ key, x1, y1, x2, y2, len: r3(cuts[i + 1] - cuts[i]), ...(isRemoved ? { removed: true } : {}) });
    }
  }
  for (const m of site.sloof_added || []) {
    const len = Math.hypot(m.x2 - m.x1, m.y2 - m.y1);
    if (len > 0.01) out.push({ key: `m:${m.id}`, x1: m.x1, y1: m.y1, x2: m.x2, y2: m.y2, len: r3(len), manual_id: m.id, ...(Number(m.w) > 0 ? { w: Number(m.w) } : {}), ...(Number(m.h) > 0 ? { h: Number(m.h) } : {}) });
  }
  return out;
}

export interface BuildingDims {
  floor: number | null;
  /** Total panjang (arah P, sumbu y) & total lebar (arah L, sumbu x), as ke as dan sisi luar dinding (m). */
  p_axis: number;
  l_axis: number;
  p_outer: number;
  l_outer: number;
}

/** Tahap 5: total panjang & lebar bangunan dari denah (per lantai + keseluruhan). */
export function buildingDims(site: RabSiteModel, pos = layoutSite(site)): { floors: BuildingDims[]; all: BuildingDims | null } {
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  // Revisi 20 Des: P × L dari sudut luar ke sudut luar = as ke as + tebal dinding (setengah di tiap sisi).
  const t = drawWallT(site);
  const ext = (rooms: RabRoom[]) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const r of rooms) {
      const rc = pos.get(r.id);
      if (!rc) continue;
      for (const [x, y] of roomPolyOf(r, rc)) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
    return Number.isFinite(x0) ? { l: x1 - x0, p: y1 - y0 } : null;
  };
  const mk = (floor: number | null, rooms: RabRoom[]): BuildingDims | null => {
    const e = ext(rooms);
    return e ? { floor, p_axis: r2(e.p), l_axis: r2(e.l), p_outer: r2(e.p + t), l_outer: r2(e.l + t) } : null;
  };
  const floors = floorsOf(site)
    .map((f) => mk(f, site.rooms.filter((r) => floorKey(r) === f)))
    .filter((x): x is BuildingDims => !!x);
  // Keseluruhan: denah yang ditumpuk (koordinat tiap lantai sama).
  return { floors, all: mk(null, site.rooms) };
}


/**
 * Tahap 4: luas void tangga di dak atas lantai `floor` (tapak tangga yang berdiri di lantai itu).
 * Otomatis bila pusat tangga berada di ruangan berdak; bisa dipaksa lewat RabStair.void.
 */
export function stairVoidArea(site: RabSiteModel, floor: number, pos = layoutSite(site)): number {
  let total = 0;
  // Revisi 10 Des malam: dengan dak_lantai, dak yang dibolongi tangga lantai ini = lantai ruangan di atasnya.
  const of = slabOwnerFloor(site, floor);
  if (of == null) return 0;
  for (const st of stairsOn(site.stairs, floor)) {
    if (st.void === false || st.view_only || st.kind === 'TRAP') continue;
    const g = stairGeometry(st);
    // DWG Notulen 01 T3: ruangan dengan Dak Ruangan Dalam sendiri sudah memuat void di bentuk poligonnya.
    {
      const [vx, vy] = stairCenter(g);
      if (roomsAt(site, of, pos, vx, vy).some((r) => hasInnerSlab(r) || voidContains(r, pos.get(r.id), vx, vy))) continue;
    }
    if (st.void !== true) {
      const [cx, cy] = stairCenter(g);
      const inSlab = roomsAt(site, of, pos, cx, cy).some((r) => hasSlab(r, site));
      if (!inSlab) continue;
    }
    total += g.area;
  }
  return total;
}

export interface FloorStructure {
  floor: number;
  k1: number;
  kp: number;
  k1_len: number;
  kp_len: number;
  /** Panjang as dinding (ring balok di lantai ini; sloof bila lantai terbawah). */
  wall_len: number;
  /** Revisi 20 Des: panjang balok di puncak dinding lantai ini (tanpa sisi ruangan yang Balok Lantainya OFF). */
  beam_len: number;
  slab_area: number;
  /** Tahap 4: luas void tangga yang sudah dikurangi dari dak lantai ini (m²). */
  void_area?: number;
  /** Tinggi kolom induk yang dipakai (unik), untuk keterangan. */
  k1_heights: number[];
  columns: ColumnPoint[];
  /** Revisi 17 Des: total kolom tanam di bawah K1 (m'), sudah termasuk di k1_len. */
  tanam_len?: number;
  /** Revisi 17 Des: tambahan dak sampai sisi luar dinding (m²), sudah termasuk di slab_area. */
  slab_ext?: number;
}

export type StructKind = 'FOOTPLAT' | 'KOLOM' | 'KOLOM_PRAKTIS' | 'SLOOF' | 'RING_BALOK' | 'DAK';

export interface StructureSummary {
  floors: FloorStructure[];
  foot_count: number;
  /**
   * Tahap 5: pemisahan balok (bagian dari RING_BALOK): balok struktur lantai (di atas dinding lantai yang
   * menopang lantai di atasnya) vs ring balok atap (di atas dinding lantai teratas).
   */
  beams: { floor_m: number; roof_m: number };
  /** Kuantitas per jenis: n = jumlah titik, m = panjang (m'), m2, m3. */
  qty: Record<StructKind, { n?: number; m?: number; m2?: number; m3: number }>;
  /** Notulen 02 (F): jumlah kolom praktis otomatis di tengah dinding yang tidak dihitung karena dimatikan. */
  kp_off: number;
  /** Selisih panjang pondasi batu kali terhadap panjang sloof (m'), dari tanah yang pondasi & sloofnya tidak sama panjang. */
  land_stone?: number;
}

/**
 * Revisi 15 Des: luas muka kolom yang TIMBUL dari dinding (m², per satu muka finishing). Muka kolom yang sebidang
 * dengan dinding sudah ikut luas dinding (panjang as ke as); sisi samping tonjolan belum. Tiap kolom yang lebih
 * tebal dari dinding: 2 sisi samping × (dimensi terbesar − tebal dinding) × tinggi kolom.
 */
export function columnFaceExtra(site: RabSiteModel): number {
  const st = structureOf(site);
  const t = drawWallT(site);
  let a = 0;
  for (const f of structureSummary(site).floors) {
    for (const c of f.columns) {
      const d = columnDims(st, c);
      const over = Math.max(0, Math.max(d.w, d.l) - t);
      if (over > 0.005) a += 2 * over * c.height;
    }
  }
  return r2(a);
}

/**
 * Revisi 17 Des: P × L dak sampai sisi LUAR dinding bangunan (bukan as). Tambahan = panjang tepi luar × ½ tebal dinding
 * + 4 pojok (½ t)². Tepi luar = bagian sisi ruangan berdak yang tidak berimpit dengan sisi ruangan berdak lain.
 */
export function outerSlabExtra(site: RabSiteModel, rooms: RabRoom[], pos = layoutSite(site)): number {
  if (!rooms.length) return 0;
  const h = drawWallT(site) / 2;
  const edges = rooms.flatMap((r) => {
    const rc = pos.get(r.id);
    return rc ? roomEdges(r, rc).map((e) => ({ id: r.id, k: lineKey(e.o, e.c, e.ang), a: e.a, b: e.b })) : [];
  });
  let ext = 0;
  for (const e of edges) {
    const cover = mergeIntervals(edges.filter((o) => o.id !== e.id && o.k === e.k).map((o) => [o.a, o.b] as [number, number]));
    ext += subtractIntervals([[e.a, e.b]], cover).reduce((a, [x, y]) => a + Math.max(0, y - x), 0);
  }
  return ext > 0 ? ext * h + 4 * h * h : 0;
}

/** Ruangan & Area ber-dak yang menumpu di atas dinding lantai `f`. `site` = hasil calcView dari `full`. */
export function slabRoomsOn(site: RabSiteModel, full: RabSiteModel, f: number): { slabRooms: RabRoom[]; dakAreas: RabRoom[] } {
  const of = slabOwnerFloor(site, f);
  // Update 22 Des malam: Area ber-dak ikut dihitung (setebal dak ruangan lain).
  const dakAreas = site.dak_lantai ? (site.calc_area_rooms || []).filter((r) => of != null && floorKey(r) === of && areaHasDak(full, r)) : [];
  return { slabRooms: [...site.rooms.filter((r) => of != null && floorKey(r) === of && hasSlab(r, site)), ...dakAreas], dakAreas };
}

export function structureSummary(site: RabSiteModel, onlyFloor?: number | null): StructureSummary {
  const full = rawView(site);
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const st = structureOf(site);
  const pos = layoutSite(site);
  const all = floorsOf(site);
  const floors = all.filter((f) => onlyFloor == null || f === onlyFloor);
  const fs: FloorStructure[] = floors.map((f) => {
    const cols = columnsOf(site, f, pos);
    const walls = frameLines(site, f, pos);
    const k1 = cols.filter((c) => c.kind === 'K1');
    const kp = cols.filter((c) => c.kind === 'KP');
    const { slabRooms, dakAreas } = slabRoomsOn(site, full, f);
    // Revisi 3D 17 Des: sisi luar dak lantai 2 ke atas sampai sisi luar dinding juga di mode Ukuran gross (ukuran ruangan = as).
    const slabExt = outerSlabExtra(site, slabRooms, dakAreas.length ? layoutSite(full) : pos);
    const slab = slabRooms.reduce((a, r) => a + Math.max(0, (hasInnerSlab(r) ? innerSlabArea(r) : r.poly ? roomArea(r) : (Number(r.length) || 0) * (Number(r.width) || 0)) - roomVoidArea(r)), 0) + slabExt;
    const tanamLen = k1.reduce((a, c) => a + (Number(c.tanam) || 0), 0);
    const voidArea = stairVoidArea(site, f, pos);
    return {
      floor: f,
      k1: k1.length,
      kp: kp.length,
      k1_len: r2(k1.reduce((a, c) => a + c.height, 0) + tanamLen),
      ...(tanamLen > 0 ? { tanam_len: r2(tanamLen) } : {}),
      ...(slabExt > 0 ? { slab_ext: r2(slabExt) } : {}),
      kp_len: r2(kp.reduce((a, c) => a + c.height, 0)),
      wall_len: r2(walls.reduce((a, w) => a + (w.b - w.a), 0)),
      beam_len: r2(walls.reduce((a, w) => a + slabBeamSpans(site, f, w, pos).reduce((s2, [x, y]) => s2 + (y - x), 0), 0)),
      slab_area: voidArea > 0 ? r2(Math.max(0, slab - voidArea)) : r2(slab),
      ...(voidArea > 0 ? { void_area: r2(Math.min(slab, voidArea)) } : {}),
      k1_heights: Array.from(new Set(k1.map((c) => c.height))).sort((a, b) => a - b),
      columns: cols,
    };
  });
  const lowest = all[0];
  const base = fs.find((f) => f.floor === lowest);
  const foot = base ? base.k1 : 0;
  const edited = (site.sloof_removed && site.sloof_removed.length) || (site.sloof_added && site.sloof_added.length);
  const stairSloofList = (site.stairs || []).filter((t) => t.sloof && !t.view_only && t.kind !== 'TRAP' && (t.floor ?? 1) === lowest);
  const stairSloof = stairSloofList.reduce((a, t) => a + stairSloofLen(t), 0);
  const stairSloofM3 = stairSloofList.reduce((a, t) => a + stairSloofLen(t) * (t.sloof_w ?? st.sloof_w) * (t.sloof_h ?? st.sloof_h), 0);
  const sloofLen = (base ? (edited ? r2(sloofSegments(site, pos).reduce((a, g) => a + g.len, 0)) : base.wall_len) : 0) + r2(stairSloof);
  // Update 22 Des: selisih volume sloof yang ukurannya diubah user.
  const sloofExtraM3 = base ? (site.sloof_added || []).reduce((a, m) => a + Math.hypot(m.x2 - m.x1, m.y2 - m.y1) * ((Number(m.w) > 0 ? Number(m.w) : st.sloof_w) * (Number(m.h) > 0 ? Number(m.h) : st.sloof_h) - st.sloof_w * st.sloof_h), 0) : 0;
  // Kolom, sloof & balok milik tanah, dihitung bersama lantai terbawah.
  const LT = floors.includes(lowest) ? landTotals(full) : null;
  const AT = areaStructTotals(site); // Area dengan pilihan struktur (balkon menempel: induk + dak); nol bila tidak ada
  const k1Len = fs.reduce((a, f) => a + f.k1_len, 0);
  const kpLen = fs.reduce((a, f) => a + f.kp_len, 0);
  const ringLen = fs.reduce((a, f) => a + f.beam_len, 0);
  // Revisi 20 Des: volume balok di puncak dinding per lantai dengan ukurannya sendiri (balok induk vs ring balok).
  const topBeamM3 = fs.reduce((a, f) => { const d = beamDimsAt(site, f.floor); return a + f.beam_len * d.w * d.h; }, 0);
  const RD = ringDims(st);
  // Balok di atas dinding Area.
  const AW = floors.flatMap((f) => areaWallBeams(full, f));
  const awLen = (ring: boolean) => AW.filter((b) => (b.kind === 'RING') === ring).reduce((a, b) => a + b.len, 0);
  const slabA = fs.reduce((a, f) => a + f.slab_area, 0);
  const k1Count = fs.reduce((a, f) => a + f.k1, 0);
  const kpCount = fs.reduce((a, f) => a + f.kp, 0);
  // Notulen 02 (F): volume kolom = Σ tinggi × P × L tiap kolom (ukuran sendiri bila diubah). Ukuran seragam = rumus lama.
  const custom = fs.some((f) => f.columns.some((c) => Number(c.w) > 0 || Number(c.l) > 0));
  const colM3 = (kind: 'K1' | 'KP') =>
    custom
      ? fs.reduce((a, f) => a + f.columns.filter((c) => c.kind === kind).reduce((b, c) => { const d = columnDims(st, c); return b + (c.height + (Number(c.tanam) || 0)) * d.w * d.l; }, 0), 0)
      : (kind === 'K1' ? k1Len * st.col_size * (Number(st.col_l) || st.col_size) : kpLen * st.prac_size * (Number(st.prac_l) || st.prac_size));
  // Notulen 02 (F): catatan kaki — berapa KP otomatis yang hilang karena fitur dimatikan (bawaan).
  let kpOff = 0;
  if (st.auto_kp !== true) {
    const on = { ...site, structure: { ...st, auto_kp: true } };
    const kpOn = floors.reduce((a, f) => a + columnsOf(on, f, pos).filter((c) => c.kind === 'KP').length, 0);
    kpOff = Math.max(0, kpOn - kpCount);
  }
  return {
    kp_off: kpOff,
    ...(LT && (LT.sloof.m > 0 || LT.stone > 0) ? { land_stone: r2(LT.stone - LT.sloof.m) } : {}),
    floors: fs,
    foot_count: foot,
    beams: {
      floor_m: r2(fs.filter((f) => !isRingFloor(site, f.floor)).reduce((a, f) => a + f.beam_len, 0) + awLen(false)),
      roof_m: r2(fs.filter((f) => isRingFloor(site, f.floor)).reduce((a, f) => a + f.beam_len, 0) + awLen(true)),
    },
    qty: {
      FOOTPLAT: { n: foot, m3: r2(foot * st.foot_size * st.foot_size * st.foot_t) },
      KOLOM: { n: k1Count + AT.kolomN + (LT?.k1.n ?? 0), m: r2(k1Len + AT.kolomM + (LT?.k1.m ?? 0)), m3: r2(colM3('K1') + AT.kolomM * st.col_size * (Number(st.col_l) || st.col_size) + (LT?.k1.m3 ?? 0)) },
      KOLOM_PRAKTIS: { n: kpCount + (LT?.kp.n ?? 0), m: r2(kpLen + (LT?.kp.m ?? 0)), m3: r2(colM3('KP') + (LT?.kp.m3 ?? 0)) },
      SLOOF: { m: r2(sloofLen + AT.sloofM + (LT?.sloof.m ?? 0)), m3: r2((LT?.sloof.m3 ?? 0) + (sloofLen - r2(stairSloof)) * st.sloof_w * st.sloof_h + sloofExtraM3 + stairSloofM3 + AT.sloofM * st.sloof_w * st.sloof_h) },
      RING_BALOK: {
        m: r2(ringLen + awLen(true) + awLen(false) + beamAddLen(site) + AT.indukM + AT.ringM + AT.anakM + (LT?.balok.m ?? 0)),
        m3: r2((LT?.balok.m3 ?? 0) + topBeamM3 + AW.reduce((a, b) => a + b.len * b.w * b.h, 0) + beamAddM3(site) + AT.indukM * st.beam_w * st.beam_h + AT.ringM * RD.w * RD.h + AT.anakM * Number(st.anak_w ?? 0.12) * Number(st.anak_h ?? 0.2)),
      },
      DAK: { m2: r2(slabA + AT.dakM2), m3: r2((slabA + AT.dakM2) * st.slab_t) },
    },
  };
}

/**
 * Balok tambahan ini berada di puncak dinding lantai `b.floor` sendiri? Selain itu di bawah dak lantai `b.floor`, yaitu di
 * puncak dinding lantai bawahnya. Bawaan: ring balok di puncak; induk/anak di bawah dak (bangunan satu lantai: di puncak).
 */
export const beamAtTop = (b: Pick<RabBeamAdded, 'kind' | 'at'>, single: boolean): boolean => (b.at ? b.at === 'TOP' : b.kind === 'RING' || single);
/** Lantai yang puncak dindingnya memikul balok ini. */
export const beamTopFloor = (b: Pick<RabBeamAdded, 'kind' | 'at' | 'floor'>, single: boolean): number => (beamAtTop(b, single) ? b.floor : b.floor - 1);

/** QA 18 Des: balok manual yang ikut dihitung — balok induk/anak di lantai terbawah (bangunan bertingkat) tidak tampil
 * di denah (lantai terbawah tidak punya Balok Struktur Lantai) dan tidak digambar 3D, jadi tidak dihitung. */
export function countedBeams(site: RabSiteModel) {
  const fl = floorsOf(site);
  return (site.beams_added || []).filter((b) => beamAtTop(b, fl.length < 2) || b.floor !== fl[0]);
}
function beamAddLen(site: RabSiteModel): number {
  return countedBeams(site).reduce((a, b) => a + Math.hypot(b.x2 - b.x1, b.y2 - b.y1), 0);
}
function beamAddM3(site: RabSiteModel): number {
  return countedBeams(site).reduce(
    (a, b) => a + Math.hypot(b.x2 - b.x1, b.y2 - b.y1) * (Number(b.w) > 0 ? Number(b.w) : manualBeamW(site, b.kind)) * (Number(b.h) > 0 ? Number(b.h) : manualBeamH(site, b.kind)),
    0
  );
}

/**
 * Revisi 20 Des: bagian garis dinding `wl` (lantai `floor`) yang diberi balok di puncaknya. Ruangan dengan opsi
 * "Balok Lantai untuk Dak Di Atas Ruangan Ini" OFF (slab_beam = false) tidak memberi balok di sisi-sisinya; sisi yang
 * dipakai bersama ruangan lain yang ON tetap berbalok, kecuali bagian yang di atasnya void (lihat offVoidSpans).
 */
export function slabBeamSpans(site: RabSiteModel, floor: number, wl: WallLine, pos = layoutSite(site)): [number, number][] {
  const raw = slabBeamSpansRaw(site, floor, wl, pos);
  if (!site.beams_removed?.length) return raw;
  // Update 22 Des: segmen balok asli yang dihapus / diganti user tidak ikut (denah, 3D, dan volume).
  const cut: [number, number][] = [];
  for (const k of site.beams_removed) {
    const g = parseBeamKey(k);
    if (!g || g.area || g.floor !== floor) continue;
    const a = lineParam(wl.o, wl.c, g.x1, g.y1, wl.ang);
    const b = lineParam(wl.o, wl.c, g.x2, g.y2, wl.ang);
    if (Math.abs(a.off) > 0.02 || Math.abs(b.off) > 0.02) continue;
    cut.push([Math.min(a.t, b.t) - 0.006, Math.max(a.t, b.t) + 0.006]);
  }
  return cut.length ? subtractIntervals(raw, mergeIntervals(cut)).filter(([x, y]) => y - x > 0.02) : raw;
}

/** Update 22 Des: kunci segmen balok otomatis "lantai:x1,y1-x2,y2" (cm). */
export function beamKey(floor: number, x1: number, y1: number, x2: number, y2: number, area = false): string {
  const c = (v: number) => Math.round(v * 100);
  return `${area ? 'A' : ''}${floor}:${c(x1)},${c(y1)}-${c(x2)},${c(y2)}`;
}
export function parseBeamKey(key: string): { floor: number; area: boolean; x1: number; y1: number; x2: number; y2: number } | null {
  const m = /^(A?)(-?\d+(?:\.\d+)?):(-?\d+),(-?\d+)-(-?\d+),(-?\d+)$/.exec(key);
  if (!m) return null;
  const [x1, y1, x2, y2] = m.slice(3).map((v) => Number(v) / 100);
  return { area: m[1] === 'A', floor: Number(m[2]), x1, y1, x2, y2 };
}

export interface AutoBeamSeg extends SloofSeg {
  removed?: boolean;
}

/**
 * Update 22 Des: balok otomatis lantai `floor` untuk satu filter, dipecah di kolom induk supaya tiap bentang bisa
 * dipilih & diedit sendiri. withRemoved = sertakan segmen yang sudah dihapus / diganti.
 */
export function autoBeamSegs(site: RabSiteModel, floor: number, kind: 'BALOK' | 'RING', pos = layoutSite(site), withRemoved = false): AutoBeamSeg[] {
  site = calcView(site);
  if (!beamFiltersFor(site, floor).includes(kind)) return [];
  const src = kind === 'BALOK' ? floor - 1 : floor;
  const k1 = columnsOf(site, src, pos).filter((c) => c.kind === 'K1');
  const gone = new Set(site.beams_removed || []);
  const out: AutoBeamSeg[] = [];
  const push = (key: string, p: [number, number], q: [number, number], size?: { w: number; h: number }) => {
    const removed = gone.has(key);
    if (removed && !withRemoved) return;
    out.push({ key, x1: r3(p[0]), y1: r3(p[1]), x2: r3(q[0]), y2: r3(q[1]), len: r3(Math.hypot(q[0] - p[0], q[1] - p[1])), ...size, ...(removed ? { removed: true } : {}) });
  };
  for (const w of frameLines(site, src, pos)) {
    const ang = w.ang ?? (w.o === 'V' ? 90 : 0);
    const cols = k1.filter((c) => onLine(w, c.x, c.y)).map((c) => lineParam(w.o, w.c, c.x, c.y, ang).t);
    for (const [a, b] of slabBeamSpansRaw(site, src, w, pos)) {
      const ts = [a, b, ...cols.filter((t) => t > a + 0.1 && t < b - 0.1)].sort((x, y) => x - y);
      for (let i = 0; i + 1 < ts.length; i++) {
        if (ts[i + 1] - ts[i] < 0.02) continue;
        const p = linePoint(w.o, w.c, ts[i], ang);
        const q = linePoint(w.o, w.c, ts[i + 1], ang);
        push(beamKey(src, p[0], p[1], q[0], q[1]), p, q);
      }
    }
  }
  // Balok tepi void (lubang tangga, void rooftop): ikut denah & bisa diedit seperti balok otomatis lain.
  for (const b of voidEdgeBeams(site, pos, true)) {
    if (b.floor !== src) continue;
    const [p, q] = voidBeamAxis(b);
    push(beamKey(src, p[0], p[1], q[0], q[1]), p, q, { w: b.w, h: b.h });
  }
  if (manualBeamKind(site, floor) === kind) for (const [p, q] of areaBeamEdges(site, floor, kind, true)) push(beamKey(floor, p[0], p[1], q[0], q[1], true), p, q);
  return out;
}

export interface AreaWallBeam {
  /** Kunci segmen (sama dengan balok dinding ruangan) untuk beams_removed. */
  key: string;
  /** Ring di puncak dinding Area yang lebih rendah dari dinding lantai. */
  low: boolean;
  floor: number;
  kind: 'INDUK' | 'RING';
  a: [number, number];
  b: [number, number];
  len: number;
  w: number;
  h: number;
  /** Dasar balok dari lantai (m) = puncak dinding Area. */
  z: number;
}

/**
 * Balok di atas dinding Area lantai `f` yang belum menjadi balok dinding ruangan. Dinding rendah: ring di puncak dindingnya.
 * Sisi Tanpa Dinding tidak diberi balok, juga bila berpagar; balok di sana hanya dari opsi Balok Induk / Ring milik Area.
 */
export function areaWallBeams(full: RabSiteModel, f: number, pos = layoutSite(full)): AreaWallBeam[] {
  const areas = full.rooms.filter((r) => r.area && !r.view_hidden && floorKey(r) === f && pos.get(r.id));
  if (!areas.length) return [];
  const site = calcView(full);
  const st = structureOf(full);
  const top = floorWallH(full, f);
  const taken = new Map<string, [number, number][]>();
  const take = (k: string, iv: [number, number]) => taken.set(k, [...(taken.get(k) || []), iv]);
  for (const wl of frameLines(site, f, pos)) for (const iv of slabBeamSpans(site, f, wl, pos)) take(lineKey(wl.o, wl.c, wl.ang ?? (wl.o === 'V' ? 90 : 0)), iv);
  const ringed = manualBeamKind(site, f) === 'RING' ? areaBeamEdges(site, f, 'RING') : [];
  const on = new Map<string, [number, number][]>();
  for (const wl of frameLines(full, f, pos)) on.set(lineKey(wl.o, wl.c, wl.ang ?? (wl.o === 'V' ? 90 : 0)), [...(on.get(lineKey(wl.o, wl.c, wl.ang ?? (wl.o === 'V' ? 90 : 0))) || []), ...slabBeamSpans(full, f, wl, pos)]);
  const out: AreaWallBeam[] = [];
  for (const r of areas)
    for (const e of roomEdges(r, pos.get(r.id)!)) {
      if (r.sides[e.side] === 'TERBUKA') continue;
      const k = lineKey(e.o, e.c, e.ang);
      const hw = wallSideH(r, e.side);
      const low = hw < top - 0.05;
      if (hw < 0.3) continue;
      const mine = (on.get(k) || []).map(([a, b]): [number, number] => [Math.max(a, e.a), Math.min(b, e.b)]).filter(([a, b]) => b - a > 0.05);
      const rings = low ? [] : ringed.flatMap(([p, q]): [number, number][] => {
        const [s, t] = [lineParam(e.o, e.c, p[0], p[1], e.ang), lineParam(e.o, e.c, q[0], q[1], e.ang)];
        return Math.abs(s.off) < 0.05 && Math.abs(t.off) < 0.05 ? [[Math.min(s.t, t.t), Math.max(s.t, t.t)]] : [];
      });
      for (const [a, b] of subtractIntervals(mergeIntervals(mine), mergeIntervals([...(taken.get(k) || []), ...rings]))) {
        if (b - a < 0.05) continue;
        take(k, [a, b]);
        const kind = low || isRingFloor(site, f) ? 'RING' : 'INDUK';
        const d = kind === 'RING' ? ringDims(st) : beamDimsAt(site, f);
        const h = low ? Math.min(d.h, r3(hw / 2)) : d.h;
        const p = linePoint(e.o, e.c, a, e.ang).map(r3) as [number, number];
        const q = linePoint(e.o, e.c, b, e.ang).map(r3) as [number, number];
        out.push({ key: beamKey(f, p[0], p[1], q[0], q[1]), low, floor: f, kind, a: p, b: q, len: r3(b - a), w: d.w, h, z: low ? r3(hw - h) : top });
      }
    }
  return out;
}

/**
 * Update 22 Des: bagian garis dinding `wl` di sisi ruangan yang Balok Lantainya OFF dan di atasnya tidak ada dak (void
 * tangga). Tidak ada yang ditopang di sana, jadi baloknya hilang walaupun ruangan di sebelahnya ON.
 */
export function offVoidSpans(site: RabSiteModel, floor: number, wl: WallLine, pos = layoutSite(site)): [number, number][] {
  if (!site.dak_lantai) return [];
  const off = site.rooms.filter((r) => floorKey(r) === floor && r.slab_beam === false && pos.get(r.id));
  const up = off.length ? floorsOf(site).find((f) => f > floor) : undefined;
  if (up == null) return [];
  const daks = site.rooms
    .filter((r) => floorKey(r) === up && !r.view_hidden && pos.get(r.id) && (!r.area || areaHasDak(site, r)))
    .map((r) => {
      const rc = pos.get(r.id)!;
      return { r, rc, poly: hasInnerSlab(r) ? r.inner_slab_polygon!.map((q) => [rc.x + q.x, rc.y + q.y] as [number, number]) : roomPolyOf(r, rc) };
    });
  const dak = (x: number, y: number) => daks.some((d) => pointInPoly(d.poly, x, y) && !voidContains(d.r, d.rc, x, y));
  const ang = wl.ang ?? (wl.o === 'V' ? 90 : 0);
  const k = lineKey(wl.o, wl.c, ang);
  const nx = -Math.sin((ang * Math.PI) / 180) * 0.05;
  const ny = Math.cos((ang * Math.PI) / 180) * 0.05;
  const out: [number, number][] = [];
  for (const r of off)
    for (const e of roomEdges(r, pos.get(r.id)!)) {
      if (lineKey(e.o, e.c, e.ang) !== k) continue;
      const a = Math.max(e.a, wl.a);
      const b = Math.min(e.b, wl.b);
      if (b - a < 0.05) continue;
      const n = Math.ceil((b - a) / 0.05);
      for (let i = 0; i < n; i++) {
        const [x, y] = linePoint(wl.o, wl.c, a + ((b - a) * (i + 0.5)) / n, wl.ang);
        if (!dak(x + nx, y + ny) && !dak(x - nx, y - ny)) out.push([a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n]);
      }
    }
  return mergeIntervals(out);
}

/**
 * Update 23 Des: bagian garis dinding `wl` di sisi ruangan yang Balok Lantainya dimatikan per sisi (slab_beam_off).
 * Dipilih langsung oleh user, jadi baloknya hilang walaupun ruangan di sebelahnya ON.
 */
function sideOffSpans(rooms: RabRoom[], wl: WallLine, pos: Map<string, Rect>): [number, number][] {
  const k = lineKey(wl.o, wl.c, wl.ang ?? (wl.o === 'V' ? 90 : 0));
  const out: [number, number][] = [];
  for (const r of rooms) {
    const rc = r.slab_beam !== false && r.slab_beam_off?.length ? pos.get(r.id) : undefined;
    if (!rc) continue;
    roomEdges(r, rc).forEach((e, i) => {
      if (!r.slab_beam_off!.includes(i) || lineKey(e.o, e.c, e.ang) !== k) return;
      const a = Math.max(e.a, wl.a);
      const b = Math.min(e.b, wl.b);
      if (b - a > 0.01) out.push([a, b]);
    });
  }
  return mergeIntervals(out);
}

/** Ada ruangan di daftar ini yang sebagian / seluruh Balok Lantainya OFF? */
export const anyBeamOff = (rooms: RabRoom[]) => rooms.some((r) => r.slab_beam === false || !!r.slab_beam_off?.length);

function slabBeamSpansRaw(site: RabSiteModel, floor: number, wl: WallLine, pos = layoutSite(site)): [number, number][] {
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const base = roomBeamSpans(site, rooms, floor, wl, pos);
  const cut = sideOffSpans(rooms, wl, pos);
  return cut.length ? subtractIntervals(base, cut).filter(([a, b]) => b - a > 0.05) : base;
}

function roomBeamSpans(site: RabSiteModel, rooms: RabRoom[], floor: number, wl: WallLine, pos: Map<string, Rect>): [number, number][] {
  if (!rooms.some((r) => r.slab_beam === false)) return [[wl.a, wl.b]];
  const k = lineKey(wl.o, wl.c, wl.ang ?? (wl.o === 'V' ? 90 : 0));
  const iv: [number, number][] = [];
  for (const r of rooms) {
    if (r.slab_beam === false) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    for (const e of roomEdges(r, rc)) {
      if (lineKey(e.o, e.c, e.ang) !== k) continue;
      const a = Math.max(e.a, wl.a);
      const b = Math.min(e.b, wl.b);
      if (b - a > 0.01) iv.push([a, b]);
    }
  }
  const cut = offVoidSpans(site, floor, wl, pos);
  return cut.length ? subtractIntervals(mergeIntervals(iv), cut).filter(([a, b]) => b - a > 0.05) : mergeIntervals(iv);
}

export interface SideBeam {
  /** Sekarang ada balok di sisi ini? */
  on: boolean;
  /** Bisa diberi balok (ada garis rangka di sana dan tidak dimatikan dari tempat lain)? */
  can: boolean;
  /** Dimatikan dari ruangan sebelah / Edit Struktur. */
  by?: string;
}

/** Update 23 Des: keadaan Balok Lantai tiap sisi satu ruangan, sesuai yang tergambar di denah & 3D. */
export function roomSideBeams(site: RabSiteModel, room: RabRoom, pos = layoutSite(site)): SideBeam[] {
  const rc = pos.get(room.id);
  if (!rc) return [];
  const f = floorKey(room);
  const swap = (x: RabSiteModel, p: (r: RabRoom) => RabRoom): RabSiteModel => ({ ...x, rooms: x.rooms.map(p) });
  const plain = (r: RabRoom): RabRoom => ({ ...r, slab_beam: undefined, slab_beam_off: undefined });
  const mine = swap(site, (r) => (r.id === room.id ? plain(r) : r));
  const none = swap(site, plain);
  const edges = roomEdges(room, rc);
  const lens = (s: RabSiteModel, spans: typeof slabBeamSpans) => {
    const lines = frameLines(s, f, pos).map((wl) => ({ k: lineKey(wl.o, wl.c, wl.ang ?? (wl.o === 'V' ? 90 : 0)), iv: spans(s, f, wl, pos) }));
    return edges.map((e) => {
      const k = lineKey(e.o, e.c, e.ang);
      return lines.reduce((n, l) => (l.k === k ? n + l.iv.reduce((m, [a, b]) => m + Math.max(0, Math.min(b, e.b) - Math.max(a, e.a)), 0) : n), 0);
    });
  };
  const now = lens(site, slabBeamSpans);
  const free = lens(mine, slabBeamSpans);
  const all = lens(none, slabBeamSpansRaw);
  const raw = lens(mine, slabBeamSpansRaw);
  return edges.map((e, i) => {
    const can = free[i] > 0.05;
    if (can || all[i] <= 0.05) return { on: now[i] > 0.05, can };
    if (raw[i] > 0.05) return { on: false, can, by: 'Edit Struktur' };
    const k = lineKey(e.o, e.c, e.ang);
    const other = site.rooms.find(
      (r) => r.id !== room.id && floorKey(r) === f && pos.get(r.id) && roomEdges(r, pos.get(r.id)!).some((x, j) => (r.slab_beam === false || r.slab_beam_off?.includes(j)) && lineKey(x.o, x.c, x.ang) === k && Math.min(x.b, e.b) - Math.max(x.a, e.a) > 0.05)
    );
    return { on: false, can, by: other?.name };
  });
}

/** Revisi 20 Des: panjang balok di puncak dinding lantai ini (as dinding dikurangi ruangan yang Balok Lantainya OFF). */
export function slabBeamLen(site: RabSiteModel, floor: number, pos = layoutSite(site)): number {
  return frameLines(site, floor, pos).reduce((a, w) => a + slabBeamSpans(site, floor, w, pos).reduce((s, [x, y]) => s + (y - x), 0), 0);
}

/** Tebak jenis pekerjaan struktur dari uraian. */
export function structKindOf(text: string): StructKind | null {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  if (/ bongkar/.test(t)) return null;
  if (/ (foot ?plat|footplate|cakar ayam|pondasi telapak|pondasi plat)/.test(t)) return 'FOOTPLAT';
  if (/ kolom praktis| kp /.test(t)) return 'KOLOM_PRAKTIS';
  if (/ kolom/.test(t)) return 'KOLOM';
  if (/ sloof| sloop| balok sloof/.test(t)) return 'SLOOF';
  if (/ (ring ?balk|ring ?balok|balok induk|balok latei|balok)/.test(t)) return 'RING_BALOK';
  if (/ (dak|plat lantai|plat beton|pelat lantai|pelat beton)/.test(t)) return 'DAK';
  return null;
}

/** Ambil kuantitas sesuai satuan baris: titik/bh → jumlah, m' → panjang, m2 → luas, m3 → volume. */
export function structQtyForUnit(q: StructureSummary['qty'][StructKind], unit: string): number | null {
  const u = unit.toLowerCase().replace(/\s/g, '');
  if (['m3', 'm³', 'kubik'].includes(u)) return q.m3;
  if (['m2', 'm²'].includes(u)) return q.m2 ?? null;
  if (['m', "m'", 'm1', 'ml', 'mlari', 'meter'].includes(u)) return q.m ?? null;
  if (['titik', 'bh', 'buah', 'unit', 'tt', 'pcs'].includes(u)) return q.n ?? null;
  return null;
}

/**
 * Notulen 02: letak kolom di cakar ayam (0..8). Otomatis: kolom di tepi bangunan → cakar ayam dibuang ke dalam
 * (kolom di sisi/sudut cakar ayam yang menghadap ke luar); kolom di dalam bangunan → tengah (4).
 */
export function footAnchor(site: RabSiteModel, st: RabStructure, c: ColumnPoint, pos = layoutSite(site)): number {
  if (c.foot_anchor != null && c.foot_anchor >= 0 && c.foot_anchor <= 8) return Math.round(c.foot_anchor);
  const d = Math.max(0.05, st.foot_size / 2);
  const inside = (x: number, y: number) => roomsAt(site, c.floor, pos, x, y).length > 0;
  // Revisi 15 Des: arah kiri/kanan/atas/bawah mengikuti rotasi kolom.
  const ra = ((c.rot || 0) * Math.PI) / 180;
  const at = (u: number, v: number) => inside(c.x + u * Math.cos(ra) - v * Math.sin(ra), c.y + u * Math.sin(ra) + v * Math.cos(ra));
  const L = at(-d, 0);
  const R = at(d, 0);
  const U = at(0, -d);
  const D = at(0, d);
  const col = L === R ? 1 : L ? 2 : 0;
  const row = U === D ? 1 : U ? 2 : 0;
  return row * 3 + col;
}

/** Notulen 02: titik tengah cakar ayam dari letak kolom (anchor) — sisi kolom rata dengan tepi cakar ayam. */
export function footCenter(site: RabSiteModel, st: RabStructure, c: ColumnPoint, pos = layoutSite(site)): { x: number; y: number; anchor: number } {
  const a = footAnchor(site, st, c, pos);
  const { w, l } = columnDims(st, c);
  const F = st.foot_size;
  const col = a % 3;
  const row = Math.floor(a / 3);
  const ox = col === 1 ? 0 : (col === 0 ? 1 : -1) * Math.max(0, F / 2 - w / 2);
  const oy = row === 1 ? 0 : (row === 0 ? 1 : -1) * Math.max(0, F / 2 - l / 2);
  // Revisi 15 Des: kolom diputar → cakar ayam ikut berputar sehingga sisi kolom tetap rata dengan tepi cakar ayam.
  const ra = ((c.rot || 0) * Math.PI) / 180;
  const cs = Math.cos(ra);
  const sn = Math.sin(ra);
  return { x: r3(c.x + ox * cs - oy * sn), y: r3(c.y + ox * sn + oy * cs), anchor: a };
}

/** Notulen 02 (F): kotak P (sumbu x) × L (sumbu y) diputar rot derajat di titik (x, y). */
function rectRot(layer: Prim['layer'], x: number, y: number, w: number, l: number, rot: number, cross: boolean): Prim[] {
  const a = (rot * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const pts = [
    [-w / 2, -l / 2],
    [w / 2, -l / 2],
    [w / 2, l / 2],
    [-w / 2, l / 2],
  ].map(([u, v]) => [r3(x + u * c - v * s), r3(y + u * s + v * c)]);
  const out: Prim[] = pts.map((p, i) => ({ k: 'L', layer, x1: p[0], y1: p[1], x2: pts[(i + 1) % 4][0], y2: pts[(i + 1) % 4][1] }) as Prim);
  if (cross) out.push({ k: 'L', layer, x1: pts[0][0], y1: pts[0][1], x2: pts[2][0], y2: pts[2][1] }, { k: 'L', layer, x1: pts[1][0], y1: pts[1][1], x2: pts[3][0], y2: pts[3][1] });
  return out;
}

function square(layer: Prim['layer'], x: number, y: number, size: number, cross: boolean): Prim[] {
  const h = size / 2;
  const [x0, y0, x1, y1] = [x - h, y - h, x + h, y + h];
  const out: Prim[] = [
    { k: 'L', layer, x1: x0, y1: y0, x2: x1, y2: y0 },
    { k: 'L', layer, x1: x1, y1: y0, x2: x1, y2: y1 },
    { k: 'L', layer, x1: x1, y1: y1, x2: x0, y2: y1 },
    { k: 'L', layer, x1: x0, y1: y1, x2: x0, y2: y0 },
  ];
  if (cross) out.push({ k: 'L', layer, x1: x0, y1: y0, x2: x1, y2: y1 }, { k: 'L', layer, x1: x1, y1: y0, x2: x0, y2: y1 });
  return out;
}

/** Gambar kolom (K1 bersilang, KP kotak) dan cakar ayam (lantai terbawah) untuk denah & DXF. */
export function structurePrims(site: RabSiteModel, floor: number): Prim[] {
  const raw = rawView(site);
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const st = structureOf(site);
  const cols = columnsOf(site, floor);
  const lowest = floorsOf(site)[0];
  const out: Prim[] = [];
  const pos = layoutSite(site);
  for (const c of cols) {
    if (c.kind === 'K1' && floor === lowest) {
      const f = footCenter(site, st, c, pos);
      out.push(...(c.rot ? rectRot('PONDASI', f.x, f.y, st.foot_size, st.foot_size, c.rot, false) : square('PONDASI', f.x, f.y, st.foot_size, false)));
    }
    const { w, l } = columnDims(st, c);
    out.push(...(w === l && !c.rot ? square('KOLOM', c.x, c.y, w, c.kind === 'K1') : rectRot('KOLOM', c.x, c.y, w, l, c.rot || 0, c.kind === 'K1')));
  }
  out.push(...areaColumnPrims(site, floor, st.col_size), ...landColumnPrims(raw, floor));
  // Revisi 20 Des: semua Dinding Parapet punya kolom — KP parapet (termasuk Rooftop) ikut tampil di denah; di Rooftop,
  // kolom lantai bawah yang diteruskan ke dalam parapet juga digambar.
  const fr = parapetFrames(site, pos, parapetSkip(site, pos)).find((x) => x.floor === floor);
  if (fr) for (const k of fr.kp) out.push(...square('KOLOM', r3(k.p[0]), r3(k.p[1]), fr.kpW, false));
  if (site.rooftop?.floor === floor) {
    const sp = parapetSpans(site, floor, pos);
    if (sp.length)
      for (const c of columnsOf(site, floor - 1, pos)) {
        if (!(parapetColExtra(site, floor - 1, c.x, c.y, sp) > 0)) continue;
        const { w, l } = columnDims(st, c);
        out.push(...(w === l && !c.rot ? square('KOLOM', c.x, c.y, w, c.kind === 'K1') : rectRot('KOLOM', c.x, c.y, w, l, c.rot || 0, c.kind === 'K1')));
      }
  }
  return out;
}

/**
 * Balok / sloof selebar w di ruas (x1,y1)–(x2,y2). Notulen 02: digambar sebagai persegi panjang penuh yang ujungnya
 * diperpanjang w/2 melewati as, sehingga menutupi persilangan (intersection) dengan balok/sloof lain.
 */
function bandPrims(layer: Prim['layer'], x1: number, y1: number, x2: number, y2: number, w: number): Prim[] {
  const L = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / L;
  const uy = (y2 - y1) / L;
  const e = w / 2;
  const ax = x1 - ux * e;
  const ay = y1 - uy * e;
  const bx = x2 + ux * e;
  const by = y2 + uy * e;
  const nx = -uy * (w / 2);
  const ny = ux * (w / 2);
  const P = (x: number, y: number) => [r3(x), r3(y)] as const;
  const [p1, p2, p3, p4] = [P(ax + nx, ay + ny), P(bx + nx, by + ny), P(bx - nx, by - ny), P(ax - nx, ay - ny)];
  return [
    { k: 'L', layer, x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1] },
    { k: 'L', layer, x1: p4[0], y1: p4[1], x2: p3[0], y2: p3[1] },
    { k: 'L', layer, x1: p1[0], y1: p1[1], x2: p4[0], y2: p4[1] },
    { k: 'L', layer, x1: p2[0], y1: p2[1], x2: p3[0], y2: p3[1] },
  ];
}

/**
 * DWG Notulen 01 T6: balok gantung di atas kusen pintu/jendela, selebar bahan dinding (hangW).
 * Panjang = lebar kusen + 2 × dudukan kiri/kanan (RabStructure.hang_seat, bawaan 15 cm).
 */
export function hangerPrims(site: RabSiteModel, openings: PlacedOpening[]): Prim[] {
  const seat = Math.max(0, Number(structureOf(site).hang_seat ?? 0.15));
  const t2 = hangW(site) / 2;
  const pos = layoutSite(site);
  const out: Prim[] = [];
  for (const op of openings) {
    const ang = op.ang ?? (op.o === 'V' ? 90 : 0);
    const [a, b] = lintelDims(site, op, pos)?.span ?? [op.a - seat, op.b + seat];
    const rect: [number, number][] = [
      [a, -t2],
      [b, -t2],
      [b, t2],
      [a, t2],
    ];
    const pts = rect.map(([u, v]) => {
      const [px, py] = linePoint(op.o, op.c, u, ang, v);
      return [r3(px), r3(py)] as [number, number];
    });
    for (let i = 0; i < 4; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % 4];
      out.push({ k: 'L', layer: 'GANTUNG', x1: p[0], y1: p[1], x2: q[0], y2: q[1] });
    }
  }
  return out;
}

export type BeamFilter = 'SLOOF' | 'BALOK' | 'RING';

/** Filter mana yang berlaku di lantai ini: sloof (lantai terbawah), balok lantai (lantai 2+), ring balok atap (lantai teratas). */
export function beamFiltersFor(site: RabSiteModel, floor: number): BeamFilter[] {
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const fl = floorsOf(site);
  if (!fl.length) return [];
  const out: BeamFilter[] = [];
  if (floor === fl[0]) out.push('SLOOF');
  if (floor !== fl[0] && fl.includes(floor - 1)) out.push('BALOK');
  if (floor === fl[fl.length - 1]) out.push('RING');
  // Revisi 15 Des: lantai tepat di bawah Rooftop juga punya filter Balok Ring (= Balok Struktur Lantai milik Rooftop).
  else if (belowRooftop(site, floor)) out.push('RING');
  return out;
}

/** Revisi 15 Des: lantai tepat di bawah lantai Rooftop → nomor lantai rooftop; selain itu null. */
export function belowRooftop(site: RabSiteModel, floor: number): number | null {
  const rf = site.rooftop?.floor;
  if (rf == null) return null;
  const fl = floorsOf(site);
  const i = fl.indexOf(rf);
  return i > 0 && fl[i - 1] === floor ? rf : null;
}

/** Tahap 5: gambar sloof / balok struktur lantai / ring balok atap dengan warna berbeda dari dinding. */
export function beamPrims(site: RabSiteModel, floor: number, kind: BeamFilter, pos = layoutSite(site)): Prim[] {
  const full = rawView(site);
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const st = structureOf(site);
  if (!beamFiltersFor(site, floor).includes(kind)) return [];
  if (kind === 'SLOOF') return [...sloofSegments(site, pos).flatMap((g) => bandPrims('SLOOF', g.x1, g.y1, g.x2, g.y2, g.w ?? st.sloof_w)), ...areaBeamPrims(site, floor, 'SLOOF', st.sloof_w), ...landBeamPrims(full, floor, 'SLOOF')];
  const src = kind === 'BALOK' ? floor - 1 : floor;
  const auto = frameLines(site, src, pos).flatMap((w) => {
    const ang = w.ang ?? (w.o === 'V' ? 90 : 0);
    // Revisi 20 Des: sisi ruangan yang Balok Lantainya OFF tidak digambar.
    return slabBeamSpans(site, src, w, pos).flatMap(([a, b]) => {
      const [x1, y1] = linePoint(w.o, w.c, a, ang);
      const [x2, y2] = linePoint(w.o, w.c, b, ang);
      return bandPrims(kind, x1, y1, x2, y2, beamDimsAt(site, src).w);
    });
  });
  const voids = voidEdgeBeams(site, pos)
    .filter((b) => b.floor === src)
    .flatMap((b) => {
      const [p, q] = voidBeamAxis(b);
      return bandPrims(kind, p[0], p[1], q[0], q[1], b.w);
    });
  const extra = [...manualBeamPrims(site, floor).filter((p) => p.layer === kind), ...(manualBeamKind(site, floor) === kind ? areaBeamPrims(site, floor, kind === 'BALOK' ? 'BALOK' : 'RING', kind === 'RING' ? ringDims(st).w : st.beam_w) : [])];
  // Revisi 15 Des: Balok Ring lantai bawah Rooftop ikut balok induk/anak manual di lantai Rooftop (ukuran sama).
  const rf = kind === 'RING' ? belowRooftop(site, floor) : null;
  const roofBeams = rf != null ? manualBeamPrims(site, rf).filter((p) => p.layer === 'BALOK').map((p) => ({ ...p, layer: 'RING' as const })) : [];
  const areaWalls = areaWallBeams(full, src).flatMap((b) => bandPrims(kind, b.a[0], b.a[1], b.b[0], b.b[1], b.w));
  return [...auto, ...areaWalls, ...voids, ...extra, ...roofBeams, ...landBeamPrims(full, src, kind)];
}

/** T6d: filter tempat balok manual lantai ini ditampilkan (BALOK bila ada, selain itu RING). */
export function manualBeamKind(site: RabSiteModel, floor: number): BeamFilter | null {
  const f = beamFiltersFor(site, floor);
  return f.includes('BALOK') ? 'BALOK' : f.includes('RING') ? 'RING' : null;
}

/** T6d: lebar balok manual — induk = lebar balok struktur, anak = anak_w (bawaan 12 cm). */
export function manualBeamW(site: RabSiteModel, kind: 'INDUK' | 'ANAK' | 'RING'): number {
  const st = structureOf(site);
  return kind === 'ANAK' ? Number(st.anak_w ?? 0.12) : kind === 'RING' ? ringDims(st).w : st.beam_w;
}

export function manualBeamH(site: RabSiteModel, kind: 'INDUK' | 'ANAK' | 'RING'): number {
  const st = structureOf(site);
  return kind === 'ANAK' ? Number(st.anak_h ?? 0.2) : kind === 'RING' ? ringDims(st).h : st.beam_h;
}

/** Lapisan gambar balok manual: ring balok tambahan = RING; balok induk/anak = BALOK (lantai teratas tanpa BALOK = RING, data lama). */
export function manualBeamLayer(site: RabSiteModel, floor: number, b: Pick<RabBeamAdded, 'kind' | 'at'>): 'RING' | 'BALOK' {
  if (b.at) return b.at === 'TOP' ? 'RING' : 'BALOK';
  if (b.kind === 'RING') return 'RING';
  return manualBeamKind(site, floor) === 'RING' ? 'RING' : 'BALOK';
}

export function manualBeamPrims(site: RabSiteModel, floor: number): Prim[] {
  return (site.beams_added || [])
    .filter((b) => b.floor === floor)
    .flatMap((b) => bandPrims(manualBeamLayer(site, floor, b), b.x1, b.y1, b.x2, b.y2, Number(b.w) > 0 ? Number(b.w) : manualBeamW(site, b.kind)));
}

/**
 * Revisi 14 Des: ujung balok tambahan (lantai ini & lantai atasnya yang menumpu kolom bawah), ring balok dan sloof
 * tambahan yang menempel di kolom ikut berpindah saat kolom digeser.
 */
export function moveAttachedToColumn(site: RabSiteModel, floor: number, from: [number, number], to: [number, number]): RabSiteModel {
  const near = (x: number, y: number) => Math.hypot(x - from[0], y - from[1]) < 0.03;
  const mv = <T extends { x1: number; y1: number; x2: number; y2: number }>(b: T): T => {
    let n = b;
    if (near(b.x1, b.y1)) n = { ...n, x1: to[0], y1: to[1] };
    if (near(b.x2, b.y2)) n = { ...n, x2: to[0], y2: to[1] };
    return n;
  };
  const beams = site.beams_added?.map((b) => (b.attach !== 'FREE' && ((b.floor === floor && b.attach !== 'BELOW') || (b.floor === floor + 1 && b.attach === 'BELOW')) ? mv(b) : b));
  const lowest = floorsOf(site)[0];
  const sloof = floor === lowest ? site.sloof_added?.map(mv) : site.sloof_added;
  // Update 22 Des: segmen asli yang dihapus / diganti dikenali dari titik ujungnya, jadi kuncinya ikut berpindah.
  const c = (v: number) => Math.round(v * 100);
  const rk = (key: string): string => {
    const m = /^(A?-?[\d.]+:|)(-?\d+),(-?\d+)-(-?\d+),(-?\d+)$/.exec(key);
    if (!m || m[1].startsWith('A') || (m[1] && parseFloat(m[1]) !== floor)) return key;
    const e = [[Number(m[2]), Number(m[3])], [Number(m[4]), Number(m[5])]].map(([x, y]) => (near(x / 100, y / 100) ? [c(to[0]), c(to[1])] : [x, y]));
    return `${m[1]}${e[0][0]},${e[0][1]}-${e[1][0]},${e[1][1]}`;
  };
  const withKey = <T extends { auto_key?: string }>(b: T): T => (b.auto_key ? { ...b, auto_key: rk(b.auto_key) } : b);
  return {
    ...site,
    ...(beams ? { beams_added: beams.map(withKey) } : {}),
    ...(sloof ? { sloof_added: floor === lowest ? sloof.map(withKey) : sloof } : {}),
    ...(site.beams_removed ? { beams_removed: site.beams_removed.map(rk) } : {}),
    ...(site.sloof_removed && floor === lowest ? { sloof_removed: site.sloof_removed.map(rk) } : {}),
  };
}

/** Revisi 14 Des: titik terdekat di dinding ATAU di Sisi Terbuka (railing/parapet/kaca) — kolom boleh berdiri di sana. */
export function snapToWallOrOpen(site: RabSiteModel, floor: number, x: number, y: number, maxDist = 0.4, pos = layoutSite(site)): { x: number; y: number } | null {
  const w = snapToWall(site, floor, x, y, maxDist);
  let best: { x: number; y: number; d: number } | null = w ? { ...w, d: Math.hypot(w.x - x, w.y - y) } : null;
  for (const r of site.rooms) {
    if (floorKey(r) !== floor || !r.open_edges) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    const N = poly.length;
    r.sides.forEach((sd, i) => {
      if (sd !== 'TERBUKA' || !r.open_edges?.[i]) return;
      const [ia, ib] = sideFromTo(N, i);
      const A = poly[ia];
      const B = poly[ib];
      if (!A || !B) return;
      const L2 = (B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((x - A[0]) * (B[0] - A[0]) + (y - A[1]) * (B[1] - A[1])) / L2));
      const px = A[0] + t * (B[0] - A[0]);
      const py = A[1] + t * (B[1] - A[1]);
      const d = Math.hypot(px - x, py - y);
      if (d <= maxDist && (!best || d < best.d)) best = { x: r3(px), y: r3(py), d };
    });
  }
  return best ? { x: best.x, y: best.y } : null;
}

/** QA 18 Des: titik parapet rooftop yang sudah ditempati kolom lantai bawah yang diteruskan (tidak dibuatkan KP parapet). */
export function parapetSkip(site: RabSiteModel, pos = layoutSite(site)): (floor: number, p: [number, number], extra?: boolean) => boolean {
  const rf = site.rooftop?.floor;
  const below = rf != null ? columnsOf(site, rf - 1, pos) : [];
  // Update 22 Des: ruas parapet Dinding Tambahan yang bertemu kolom lantai ini (sudut ruangan / ruas dinding penuh) memakai kolom itu.
  const own = new Map<number, ColumnPoint[]>();
  const colsAt = (f: number) => own.get(f) ?? (own.set(f, columnsOf(site, f, pos)), own.get(f)!);
  const off = (site.column_overrides || []).filter((o) => o.par);
  return (f, p, extra) => off.some((o) => o.floor === f && Math.hypot(o.x - p[0], o.y - p[1]) < 0.05) || (f === rf && below.some((c) => Math.hypot(c.x - p[0], c.y - p[1]) < 0.25)) || (!!extra && f !== rf && colsAt(f).some((c) => Math.hypot(c.x - p[0], c.y - p[1]) < 0.1)) ||
    // Update 22 Des malam: kolom yang sudah ditaruh user di garis parapet menggantikan KP parapet otomatis di titik itu.
    ((site.manual_columns?.length || site.column_overrides?.length) ? colsAt(f).some((c) => !!c.par && Math.hypot(c.x - p[0], c.y - p[1]) < 0.1) : false);
}
