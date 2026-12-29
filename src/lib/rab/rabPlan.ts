/**
 * RaB.Ku Tahap F: denah sederhana dari ruangan kotak (P × L).
 *
 * Koordinat denah dalam meter, x ke kanan, y ke bawah (seperti layar).
 * Ruangan = kotak x..x+lebar, y..y+panjang. Sisi: 0 depan (bawah), 1 kanan, 2 belakang (atas), 3 kiri.
 * Satu geometri (garis, busur, teks) dipakai untuk gambar di layar dan ekspor DXF.
 */
import { plotPrims } from './rabPlot';
import { landWallPrims } from './rabPlotFrame';
import { holeW, KUSEN } from './rabOpeningSize';
import { isCustom, paneLayout } from './rabWindowPanes';
import { CANOPY_OUT, isTrack, TRACK_R } from './rabGarage';
import { handleOf } from './rabHandle';
import { isUneven, splitOf } from './rabLeaves';
import { clampGap, lineUpGroups, patchPlacements, type GroupSlot } from './rabWindowGroup';
import type { RabDoorHandle, RabOpeningPlacement, RabOpeningType, RabRoom, RabRoomOpening, RabSiteModel, RabTopian, SwingDir, SwingHand, WallSide } from '@/types/rab';
import { mergeIntervals, openingTypes, roomOpenIntervals, subtractIntervals } from './rabRooms';
import {
  centroidOf,
  bboxOf,
  crossParam,
  pointInPoly,
  sideFromTo,
  freeRoomEdges,
  insideSign,
  inwardSign,
  isFreeRoom,
  lineKey,
  linePoint,
  lineParam,
  relToWorld,
  roomArea,
  roomWorldPoly,
  sameDir,
  worldToRel,
  type GEdge,
  type LineO,
  type Pt,
} from './rabGeom';
import { EXTERIOR_LAYERS, exteriorPrims } from './rabExterior';
import { roomToArea } from './rabAreaRoom';
import { parentUnitSite } from './rabUnitRab';
import { mergeParentOf, mergedChildren, mergedTotalArea } from './rabRoomExtras';
import { plumbingPrims } from './rabPlumbing';
import { hasPeil, peilAt, peilLabel, slopeAnchor } from './rabPeil';
import { elev0, fmtElev, floorBases, roomElev } from './rabElevation';
import { topianPrims } from './rabTopian';
import { lispPrims } from './rabLisplang';
import { cornerHole, cornerOpenings, cornerPrims, cornersOf, hasCorner } from './rabCornerGlass';
import { rosterPrims } from './rabRoster';
import { archItems, archPrims } from './rabArch';
import { rostersOf } from './rab3d';
import { roadPrims } from './rabRoad';
import { finishPrims } from './rabFinishing';
import { furniturePrims } from './rabFurniture';
import { stairBoundsPts, stairPrims, stairVoidPrims, stairsOn } from './rabStairs';
import { calcView } from './rabAreaRoom';
import { arcAngles, hasRadius, roomFillets } from './rabRadius';
import { ceilLevelPrims } from './rabCeilLevels';
import { lampPrims } from './rabLamp';
import { ledPrims } from './rabLed';
import { bathPrims } from './rabBath';
import { mezzPrims } from './rabMezz';
import { landPrims } from './rabLand';
import { decorPrims } from './rabWallDecor';
import { elecPrims } from './rabElec';
import { extraWallMiter, extraWallSegs } from './rabExtraWall';
import { rooftopPrims } from './rabRooftop';
import { roofPatternPrims } from './rabRoofMaterial';
import { wallTOf } from './rabWallDefaults';

export const WALL_T = 0.15; // tebal dinding bata + plester 2 muka (m)

/** Notulen 02 revisi: tebal dinding di gambar = tebal dinding proyek (site.wall_t) bila diisi; kosong = DEFAULT_WALL_T (12 cm, 20 Des). */
export function drawWallT(site: Pick<RabSiteModel, 'wall_t'>): number {
  return wallTOf(site);
}
const EPS = 0.02;
const MIN_OVERLAP = 0.05;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export const floorKey = (r: Pick<RabRoom, 'floor'>) => r.floor ?? 1;

/** Posisi semua ruangan satu lantai; ruangan tanpa x/y ditata berjajar (rak) di kanan ruangan yang sudah berposisi. */
export function layoutFloor(rooms: RabRoom[]): Map<string, Rect> {
  const out = new Map<string, Rect>();
  const placed = rooms.filter((r) => Number.isFinite(r.x) && Number.isFinite(r.y));
  const loose = rooms.filter((r) => !(Number.isFinite(r.x) && Number.isFinite(r.y)));
  let maxX = 0;
  for (const r of placed) {
    const rc = { x: Number(r.x), y: Number(r.y), w: num(r.width) || 1, h: num(r.length) || 1 };
    out.set(r.id, rc);
    if (!r.area) maxX = Math.max(maxX, rc.x + rc.w); // Revisi 10 Des malam: Area tidak menggeser ruangan tanpa posisi
  }
  const totalArea = loose.reduce((a, r) => a + (num(r.width) || 1) * (num(r.length) || 1), 0);
  const rowW = Math.max(8, Math.ceil(Math.sqrt(totalArea) * 1.3));
  let cx = 0;
  let cy = 0;
  let rowH = 0;
  for (const r of loose) {
    const w = num(r.width) || 1;
    const h = num(r.length) || 1;
    if (cx > 0 && cx + w > rowW + EPS) {
      cx = 0;
      cy += rowH;
      rowH = 0;
    }
    out.set(r.id, { x: r3(maxX + cx), y: r3(cy), w, h });
    cx += w;
    rowH = Math.max(rowH, h);
  }
  return out;
}

/** Tata letak seluruh denah per lantai. */
export function layoutSite(site: RabSiteModel): Map<string, Rect> {
  const out = new Map<string, Rect>();
  for (const fl of floorsOf(site)) layoutFloor(site.rooms.filter((r) => floorKey(r) === fl)).forEach((v, k) => out.set(k, v));
  return out;
}

export function floorsOf(site: RabSiteModel): number[] {
  return Array.from(new Set(site.rooms.map(floorKey))).sort((a, b) => a - b);
}

/** Garis sisi ke-i: o = orientasi (H mendatar / V tegak), c = koordinat tetap, a..b = rentang. */
export interface Edge {
  side: number;
  o: 'H' | 'V';
  c: number;
  a: number;
  b: number;
}

export function edgesOf(rc: Rect): Edge[] {
  return [
    { side: 0, o: 'H', c: rc.y + rc.h, a: rc.x, b: rc.x + rc.w },
    { side: 1, o: 'V', c: rc.x + rc.w, a: rc.y, b: rc.y + rc.h },
    { side: 2, o: 'H', c: rc.y, a: rc.x, b: rc.x + rc.w },
    { side: 3, o: 'V', c: rc.x, a: rc.y, b: rc.y + rc.h },
  ];
}

const OPP = [2, 3, 0, 1] as const;

/** Sisi ruangan (umum): kotak lama → edgesOf, ruangan diputar / bersisi miring → geometri bebas (Tahap 3). */
export function roomEdges(r: RabRoom, rc: Rect): GEdge[] {
  if (isFreeRoom(r)) return freeRoomEdges(r, rc);
  return edgesOf(rc).map((e) => ({
    ...e,
    ang: e.o === 'H' ? 0 : 90,
    rev: false,
    p0: linePoint(e.o, e.c, e.a),
    p1: linePoint(e.o, e.c, e.b),
  }));
}

/** Titik sudut ruangan di dunia (kotak: 4 pojok; bebas: poligon diputar). */
export function roomPolyOf(r: RabRoom, rc: Rect): Pt[] {
  if (isFreeRoom(r)) return roomWorldPoly(r, rc);
  return [
    [rc.x, rc.y + rc.h],
    [rc.x + rc.w, rc.y + rc.h],
    [rc.x + rc.w, rc.y],
    [rc.x, rc.y],
  ];
}

/** Dua sisi segaris (garis yang sama)? */
function onSameLine(e1: { o: LineO; c: number; ang?: number }, e2: { o: LineO; c: number; ang?: number }, eps = EPS): boolean {
  if (e1.o !== e2.o) return false;
  if (e1.o === 'D' && !sameDir('D', e1.ang ?? 0, 'D', e2.ang ?? 0)) return false;
  return Math.abs(e1.c - e2.c) <= eps;
}

export interface Contact {
  a: string;
  sa: number;
  b: string;
  sb: number;
  from: number;
  to: number;
  len: number;
}

/** Sisi-sisi yang menyatu/menempel antar ruangan di lantai yang sama. */
export function contacts(site: RabSiteModel, pos = layoutSite(site)): Contact[] {
  const out: Contact[] = [];
  const rooms = site.rooms;
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const A = rooms[i];
      const B = rooms[j];
      if (floorKey(A) !== floorKey(B)) continue;
      const ra = pos.get(A.id);
      const rb = pos.get(B.id);
      if (!ra || !rb) continue;
      if (!isFreeRoom(A) && !isFreeRoom(B)) {
        for (const ea of edgesOf(ra)) {
          const eb = edgesOf(rb)[OPP[ea.side]];
          if (Math.abs(ea.c - eb.c) > EPS) continue;
          const from = Math.max(ea.a, eb.a);
          const to = Math.min(ea.b, eb.b);
          if (to - from < MIN_OVERLAP) continue;
          out.push({ a: A.id, sa: ea.side, b: B.id, sb: eb.side, from: r3(from), to: r3(to), len: r3(to - from) });
        }
        continue;
      }
      // Tahap 3: ruangan diputar / bersisi miring → sisi segaris dengan arah dalam berlawanan.
      const pa = roomPolyOf(A, ra);
      const pb = roomPolyOf(B, rb);
      const eas = roomEdges(A, ra);
      const ebs = roomEdges(B, rb);
      for (const ea of eas) {
        for (const eb of ebs) {
          if (!onSameLine(ea, eb)) continue;
          if (insideSign(ea, pa) === insideSign(eb, pb)) continue;
          const from = Math.max(ea.a, eb.a);
          const to = Math.min(ea.b, eb.b);
          if (to - from < MIN_OVERLAP) continue;
          out.push({ a: A.id, sa: ea.side, b: B.id, sb: eb.side, from: r3(from), to: r3(to), len: r3(to - from) });
        }
      }
    }
  }
  return out;
}

/** Panjang sisi yang menempel ruangan lain (m), per ruangan per sisi. */
export function touchedLength(site: RabSiteModel, cs = contacts(site)): Map<string, number[]> {
  const m = new Map<string, number[]>();
  const add = (id: string, s: number, l: number) => {
    const arr = m.get(id) || [0, 0, 0, 0];
    arr[s] = (arr[s] || 0) + l;
    m.set(id, arr);
  };
  for (const c of cs) {
    add(c.a, c.sa, c.len);
    add(c.b, c.sb, c.len);
  }
  return m;
}

/** Pagar yang dipasang di sisi tanpa dinding (mis. muka garasi). */
export function gateOnOpenSide(site: RabSiteModel, r: RabRoom, o: RabRoomOpening): boolean {
  const t = openingTypes(site).find((x) => x.id === o.type_id);
  return t?.kind === 'PAGAR' && r.sides[o.side ?? defaultSide(r, t.kind)] === 'TERBUKA';
}

export interface SideFix {
  room_id: string;
  room: string;
  side: number;
  from: WallSide;
  to: WallSide;
}

/**
 * Usulan jenis sisi dari denah: sisi yang tertutup penuh ruangan lain → Dempet ruang;
 * sisi Dempet ruang yang tidak menempel apa pun → Luar. Tanpa dinding & Dempet tetangga tidak diubah,
 * kecuali Tanpa dinding yang tidak menempel apa pun (→ Luar).
 * Ruang terbuka (teras, carport: ada sisi tanpa dinding yang menghadap udara luar) bukan penutup: dinding ke sana tetap
 * Luar supaya topian & cat luar tetap bisa dipakai. Pasangannya tetap dihitung sekali (rabWallShare).
 */
export function sideFixes(site: RabSiteModel): SideFix[] {
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const pos = layoutSite(site);
  const cs = contacts(site, pos);
  const touched = touchedLength(site, cs);
  const openAir = new Set(site.rooms.filter((r) => r.sides.some((s, i) => s === 'TERBUKA' && (touched.get(r.id)?.[i] || 0) < MIN_OVERLAP)).map((r) => r.id));
  const indoor = touchedLength(site, cs.filter((c) => !openAir.has(c.a) && !openAir.has(c.b)));
  const out: SideFix[] = [];
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const t = touched.get(r.id) || [0, 0, 0, 0];
    r.sides.forEach((s, i) => {
      const ge = isFreeRoom(r) ? roomEdges(r, rc)[i] : null;
      if (isFreeRoom(r) && !ge) return;
      const len = ge ? ge.b - ge.a : i % 2 === 0 ? rc.w : rc.h;
      const ti = t[i] || 0;
      const full = (indoor.get(r.id)?.[i] || 0) >= len - EPS * 2;
      const kept = s === 'TERBUKA' && (!!r.open_edges?.[i] || (r.openings || []).some((o) => (o.side ?? 0) === i && gateOnOpenSide(site, r, o)));
      let to: WallSide = s;
      if (full && s === 'LUAR') to = 'DEMPET_RUANG';
      if (ti < MIN_OVERLAP && (s === 'DEMPET_RUANG' || s === 'TERBUKA') && !kept) to = 'LUAR';
      if (to !== s) out.push({ room_id: r.id, room: r.name, side: i as number, from: s, to });
    });
  }
  return out;
}

export function applySideFixes(site: RabSiteModel, fixes: SideFix[]): RabSiteModel {
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      const f = fixes.filter((x) => x.room_id === r.id);
      if (!f.length) return r;
      const sides = [...r.sides] as RabRoom['sides'];
      f.forEach((x) => (sides[x.side] = x.to));
      return { ...r, sides };
    }),
  };
}

export interface ClickableWallSegment {
  o: LineO;
  c: number;
  a: number;
  b: number;
  open: boolean;
  /** Arah garis miring (derajat), hanya untuk o = 'D' (Tahap 3). */
  ang?: number;
}

/**
 * Pecah semua dinding lantai menjadi segmen atomik berdasarkan titik pertemuan (intersection)
 * antar dinding dan pojok ruangan.
 */
export function wallClickableSegments(site: RabSiteModel, floor: number, pos = layoutSite(site)): ClickableWallSegment[] {
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const allEdges: { r: RabRoom; e: GEdge }[] = [];
  for (const r of rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    for (const e of roomEdges(r, rc)) allEdges.push({ r, e });
  }
  const buckets = new Map<string, { o: LineO; c: number; ang: number; items: { r: RabRoom; e: GEdge }[] }>();
  for (const it of allEdges) {
    const k = lineKey(it.e.o, it.e.c, it.e.ang);
    const B = buckets.get(k) || { o: it.e.o, c: it.e.c, ang: it.e.ang, items: [] };
    B.items.push(it);
    buckets.set(k, B);
  }

  const out: ClickableWallSegment[] = [];
  for (const B of Array.from(buckets.values())) {
    const splits: number[] = [];
    const coveredRaw: [number, number][] = [];
    const openRaw: [number, number][] = [];
    for (const { r, e } of B.items) {
      splits.push(e.a, e.b);
      coveredRaw.push([e.a, e.b]);
      for (const iv of roomOpenIntervals(r, e.side, e.b - e.a)) openRaw.push(relToWorld(e, iv));
    }
    for (const { e: perp } of allEdges) {
      if (sameDir(perp.o, perp.ang, B.o, B.ang)) continue;
      const t = crossParam(B.o, B.c, B.ang, perp.p0, perp.p1, EPS);
      if (t != null) splits.push(t);
    }
    splits.sort((p, q) => p - q);
    const pts: number[] = [];
    for (const s of splits) if (!pts.length || s - pts[pts.length - 1] > EPS) pts.push(r3(s));
    const covered = mergeIntervals(coveredRaw);
    const opened = mergeIntervals(openRaw);
    const closed = subtractIntervals(covered, opened);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (b - a < MIN_OVERLAP) continue;
      const inCovered = covered.some(([ca, cb]) => Math.min(cb, b) - Math.max(ca, a) > MIN_OVERLAP);
      if (!inCovered) continue;
      const closedOv = closed.reduce((sum, [ca, cb]) => sum + Math.max(0, Math.min(cb, b) - Math.max(ca, a)), 0);
      out.push({ o: B.o, c: B.c, a, b, open: closedOv < MIN_OVERLAP, ...(B.o === 'D' ? { ang: B.ang } : {}) });
    }
  }
  return out;
}

/**
 * Hapus / pasang kembali segmen dinding antar titik intersection.
 * Hanya memotong atau mengembalikan segmen [segA, segB] tanpa menghapus sisi ruangan lain yang menempel di ruas berbeda.
 */
export function toggleWallSegment(
  site: RabSiteModel,
  floor: number,
  o: LineO,
  c: number,
  segA: number,
  segB: number,
  ang = o === 'V' ? 90 : 0
): RabSiteModel {
  const pos = layoutSite(site);
  const cs = contacts(site, pos);
  const line = { o, c, ang };
  const current = wallClickableSegments(site, floor, pos).find(
    (s) => onSameLine(s, line) && Math.abs(s.a - segA) < EPS && Math.abs(s.b - segB) < EPS
  );
  const opening = current ? !current.open : true;

  // Cek posisi bukaan sebelum dinding dibuka agar bukaan yang berada di segmen terbuka ikut dibersihkan.
  const placedBefore = opening ? placeOpenings(site, pos) : [];

  return {
    ...site,
    rooms: site.rooms.map((r) => {
      if (floorKey(r) !== floor) return r;
      const rc = pos.get(r.id);
      if (!rc) return r;
      let changed = false;
      const sides = [...r.sides] as RabRoom['sides'];
      const openSegs: Partial<Record<number, [number, number][]>> = { ...(r.open_segments || {}) };
      const removedWorldRanges: { side: number; a: number; b: number }[] = [];

      for (const e of roomEdges(r, rc)) {
        if (!onSameLine(e, line)) continue;
        const ovA = Math.max(e.a, segA);
        const ovB = Math.min(e.b, segB);
        if (ovB - ovA < MIN_OVERLAP) continue;
        changed = true;
        const edgeLen = e.b - e.a;
        const relRaw = worldToRel(e, [ovA, ovB]);
        const rel: [number, number] = [r3(relRaw[0]), r3(relRaw[1])];
        const curOpen = roomOpenIntervals(r, e.side, edgeLen);
        const nextOpen = opening ? mergeIntervals([...curOpen, rel]) : subtractIntervals(curOpen, [rel]);
        const openLen = nextOpen.reduce((s, [a, b]) => s + (b - a), 0);

        if (openLen >= edgeLen - EPS) {
          sides[e.side] = 'TERBUKA';
          delete openSegs[e.side];
        } else if (openLen <= EPS) {
          if (sides[e.side] === 'TERBUKA') {
            const hasContact = cs.some((x) => (x.a === r.id && x.sa === e.side) || (x.b === r.id && x.sb === e.side));
            sides[e.side] = hasContact ? 'DEMPET_RUANG' : 'LUAR';
          }
          delete openSegs[e.side];
        } else {
          if (sides[e.side] === 'TERBUKA') {
            const hasContact = cs.some((x) => (x.a === r.id && x.sa === e.side) || (x.b === r.id && x.sb === e.side));
            sides[e.side] = hasContact ? 'DEMPET_RUANG' : 'LUAR';
          }
          openSegs[e.side] = nextOpen.map(([a, b]) => [r3(a), r3(b)] as [number, number]);
        }
        if (opening) removedWorldRanges.push({ side: e.side, a: ovA, b: ovB });
      }

      if (!changed) return r;

      let nextOpenings = r.openings;
      if (opening && nextOpenings && removedWorldRanges.length) {
        const roomPlaced = placedBefore.filter((p) => p.room_id === r.id);
        nextOpenings = nextOpenings
          .map((chip, chipIdx) => {
            const units = roomPlaced.filter((p) => p.opening_idx === chipIdx);
            if (!units.length) return chip;
            const keepIndices: number[] = [];
            for (const u of units) {
              const hitRemoved = removedWorldRanges.some(
                (rem) => rem.side === u.side && Math.min(u.b, rem.b) - Math.max(u.a, rem.a) > (u.b - u.a) * 0.4
              );
              if (!hitRemoved) keepIndices.push(u.unit_idx);
            }
            if (keepIndices.length === units.length) return chip;
            if (keepIndices.length === 0) return null;
            const nextPlacements = chip.placements ? keepIndices.map((idx) => chip.placements![idx] || {}) : undefined;
            return { ...chip, count: keepIndices.length, ...(nextPlacements ? { placements: nextPlacements } : {}) };
          })
          .filter((x): x is RabRoomOpening => x !== null && x.count > 0);
      }

      const hasAnySeg = Object.keys(openSegs).length > 0;
      const out: RabRoom = { ...r, sides, openings: nextOpenings };
      if (hasAnySeg) out.open_segments = openSegs;
      else delete out.open_segments;
      return out;
    }),
  };
}

/**
 * Hapus / pasang lagi dinding di sisi ruangan penuh (tetap dipertahankan untuk kompatibilitas).
 */
export function toggleWall(site: RabSiteModel, roomId: string, side: number): RabSiteModel {
  const pos = layoutSite(site);
  const room = site.rooms.find((r) => r.id === roomId);
  const rc = room ? pos.get(room.id) : undefined;
  if (!room || !rc) return site;
  const e = roomEdges(room, rc)[side];
  return toggleWallSegment(site, floorKey(room), e.o, e.c, e.a, e.b, e.ang);
}

/** Sisi bawaan bukaan: pintu di depan; jendela di sisi Luar pertama (atau depan). */
export function defaultSide(room: RabRoom, kind: RabOpeningType['kind']): number {
  if (kind === 'PINTU') return room.sides[0] === 'TERBUKA' ? ((room.sides.findIndex((s) => s !== 'TERBUKA') + 4) % 4 as number) : 0;
  const i = room.sides.findIndex((s) => s === 'LUAR');
  return (i >= 0 ? i : 0) as number;
}

export interface PlacedOpening {
  room_id: string;
  opening_idx: number;
  unit_idx: number;
  type: RabOpeningType;
  side: number;
  o: LineO;
  c: number;
  wall_a: number;
  wall_b: number;
  /** Rentang bukaan di sepanjang dinding (tepi luar kusen a .. b). */
  a: number;
  b: number;
  hand: SwingHand;
  dir: SwingDir;
  is_auto: boolean;
  /** Ruangan di balik dinding (pintu/jendela milik 2 ruangan), bila ada. */
  through: string | null;
  /** Tahap 3 (ruangan diputar / bersisi miring): arah garis, acuan jarak dari ujung b, dan sisi gambar setara. */
  ang?: number;
  rev?: boolean;
  dside?: number;
  /** Revisi 17 Des: Topian di atas bukaan (hanya bila sisi dinding = Luar). */
  topian?: RabTopian;
  /** Revisi 17 Des: elevasi jendela ini sendiri (m dari lantai jadi). Kosong = ikut tipe. */
  sill?: number;
  /** Setengah kaca sudut (bukaan semu, opening_idx negatif). end = ujung rentang yang berada di titik sudut: -1 = a, 1 = b. */
  corner?: { id: string; on: 'A' | 'B'; end: 1 | -1 };
  /** 28 Des: grup jendela (kunci grup di sisi ini) & jarak antar jendelanya (m). */
  group?: string;
  gap?: number;
  /** Gagang pintu yang berlaku (universal atau sendiri). */
  handle?: RabDoorHandle;
  /** 29 Des: kaki pintu garasi / pagar turun sejauh ini (m) dari ±0,00 lantainya; tinggi `type` sudah ditambah sebesar ini. */
  sink?: number;
}

/**
 * 29 Des: pintu garasi & pagar di ruangan yang lantainya lebih rendah / landai: kakinya turun ke lantai terendah di
 * sepanjang bukaan, ambang atasnya tetap (tinggi bertambah). Elevasi yang diisi sendiri: pintu garasi ikut, pagar hanya bergeser.
 */
function sinkOf(r: RabRoom, poly: Pt[], t: RabOpeningType, elev: number | undefined, A: Pt, B: Pt): number {
  const gar = t.kind === 'PINTU' && !!t.garage;
  if ((!gar && t.kind !== 'PAGAR') || r.area) return 0;
  if (elev != null && Number.isFinite(Number(elev))) return gar ? r3(-Number(elev)) : 0;
  if (!hasPeil(r)) return 0;
  return r3(Math.max(0, ...[0, 0.25, 0.5, 0.75, 1].map((k) => -peilAt(r, poly, A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k))));
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Sisi kotak setara untuk arah gambar (dalam/luar): H → 0/2, V → 1/3, D (bingkai lokal mendatar) → 0/2. */
function drawSideOf(e: GEdge, poly: Pt[]): number {
  const inS = inwardSign(e, poly);
  if (e.o === 'V') return inS < 0 ? 1 : 3;
  return inS < 0 ? 0 : 2;
}

/** Letak setiap pintu/jendela: pakai offset manual (dari tepi luar kusen) bila ada, sisanya dibagi rata di sepanjang sisi. */
export function placeOpenings(site: RabSiteModel, pos = layoutSite(site)): PlacedOpening[] {
  const typesList = openingTypes(site);
  const types = new Map(typesList.map((t) => [t.id, t]));
  const cs = contacts(site, pos);
  const names = new Map(site.rooms.map((r) => [r.id, r.name]));
  const out: PlacedOpening[] = [];
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const list: RabRoomOpening[] =
      r.openings ??
      [
        ...(r.doors > 0 ? [{ type_id: (typesList.find((t) => t.kind === 'PINTU' && !t.garage) || { id: '' }).id, count: r.doors }] : []),
        ...(r.windows > 0 ? [{ type_id: (typesList.find((t) => t.kind === 'JENDELA') || { id: '' }).id, count: r.windows }] : []),
      ];
    type Slot = { opening_idx: number; unit_idx: number; type: RabOpeningType; side: number; placement?: RabOpeningPlacement };
    const free = isFreeRoom(r);
    const edges = roomEdges(r, rc);
    const bySide: Slot[][] = Array.from({ length: Math.max(4, edges.length) }, () => []);
    list.forEach((o, opening_idx) => {
      const t = types.get(o.type_id);
      if (!t) return;
      const side = o.side ?? defaultSide(r, t.kind);
      const cnt = Math.max(0, Math.round(Number(o.count) || 0));
      for (let k = 0; k < cnt; k++) {
        bySide[side]?.push({ opening_idx, unit_idx: k, type: t, side, placement: o.placements?.[k] });
      }
    });
    const poly = free ? roomPolyOf(r, rc) : [];
    bySide.forEach((items, s) => {
      if (!items.length) return;
      const e = edges[s];
      if (!e) return;
      const len = e.b - e.a;
      const autoItems = items.filter((it) => !(it.placement?.offset != null && Number.isFinite(it.placement.offset)));
      let autoCursor = 0;
      // Jendela segrup: letak anggota kedua dst. diturunkan dari anggota pertama + lebar + jarak.
      const lined = new Map<Slot, GroupSlot>();
      for (const it of items) if (it.placement?.group && it.placement.offset != null) lined.set(it, { off: Number(it.placement.offset), w: Math.min(holeW(it.type), Math.max(0.2, len)), placement: it.placement });
      if (lined.size) lineUpGroups([...lined.values()], len);

      items.forEach((it) => {
        const hasManual = it.placement?.offset != null && Number.isFinite(it.placement.offset);
        const rawW = holeW(it.type);
        const w = hasManual ? Math.min(rawW, Math.max(0.2, len)) : Math.min(rawW, Math.max(0.2, len / Math.max(1, autoItems.length) - 0.1));
        let a: number;
        let b: number;
        if (hasManual) {
          const off = clamp(lined.get(it)?.off ?? Number(it.placement!.offset), 0, Math.max(0, len - w));
          a = e.rev ? r3(e.b - off - w) : r3(e.a + off);
          b = r3(a + w);
        } else {
          const k = autoCursor++;
          const mid = e.a + (len * (k + 1)) / (autoItems.length + 1);
          a = r3(clamp(mid - w / 2, e.a, e.b - w));
          b = r3(a + w);
        }
        const mid = (a + b) / 2;
        const c = cs.find((x) => ((x.a === r.id && x.sa === s) || (x.b === r.id && x.sb === s)) && x.from <= mid && mid <= x.to);
        const hand: SwingHand = it.placement?.hand ?? it.type.swing_hand ?? 'LEFT';
        const dir: SwingDir = it.placement?.dir ?? it.type.swing_dir ?? 'IN';
        const handle = handleOf(site, it.type, it.placement);
        const sink = it.type.garage || it.type.kind === 'PAGAR' ? sinkOf(r, roomPolyOf(r, rc), it.type, it.placement?.elev, linePoint(e.o, e.c, a, e.ang), linePoint(e.o, e.c, b, e.ang)) : 0;
        out.push({
          room_id: r.id,
          opening_idx: it.opening_idx,
          unit_idx: it.unit_idx,
          type: sink ? { ...it.type, height: r3(Math.max(0.5, (Number(it.type.height) || 2.1) + sink)) } : it.type,
          ...(sink ? { sink } : {}),
          side: s as number,
          o: e.o,
          c: e.c,
          wall_a: e.a,
          wall_b: e.b,
          a,
          b,
          hand,
          dir,
          is_auto: !hasManual,
          through: c ? names.get(c.a === r.id ? c.b : c.a) || null : null,
          ...(it.type.kind === 'JENDELA' && it.placement?.sill != null && Number(it.placement.sill) >= 0 ? { sill: Number(it.placement.sill) } : {}),
          ...(it.placement?.topian && r.sides[s] === 'LUAR' && Number(it.placement.topian.depth) > 0 ? { topian: it.placement.topian } : {}),
          ...(handle ? { handle } : {}),
          ...(lined.has(it) ? { group: it.placement!.group, gap: Number(it.placement!.gap) || 0 } : {}),
          ...(free ? { ang: e.ang, rev: e.rev, dside: drawSideOf(e, poly) } : {}),
        });
      });
    });
  }
  if (hasCorner(site)) out.push(...cornerOpenings(site, pos));
  return out;
}

const sunkCache = new WeakMap<RabSiteModel, PlacedOpening[]>();
/** Pintu garasi & pagar yang kakinya turun mengikuti lantai (tingginya beda dari tipenya). Kosong = tidak ada. */
export function sunkOpenings(site: RabSiteModel): PlacedOpening[] {
  let v = sunkCache.get(site);
  if (!v) {
    const ids = new Set((site.opening_types || []).filter((t) => t.garage || t.kind === 'PAGAR').map((t) => t.id));
    const any = ids.size > 0 && site.rooms.some((r) => !r.area && r.openings?.some((o) => ids.has(o.type_id) && (hasPeil(r) || o.placements?.some((p) => p?.elev != null))));
    v = any ? placeOpenings(site).filter((o) => !!o.sink) : [];
    sunkCache.set(site, v);
  }
  return v;
}
/** Tambahan luas bolongan dinding (m²) sebuah ruangan karena bukaannya turun; pagar di sisi tanpa dinding tidak dihitung. */
export const sunkHoleArea = (site: RabSiteModel, r: RabRoom, kind?: RabOpeningType['kind']): number =>
  sunkOpenings(site).reduce((a, o) => a + (o.room_id === r.id && r.sides[o.side] !== 'TERBUKA' && (!kind || o.type.kind === kind) ? (o.b - o.a) * o.sink! : 0), 0);

/** Jarak tepi kusen dari titik awal sisinya (m). */
export const offsetFromStart = (o: PlacedOpening) => r3(o.rev ? o.wall_b - o.b : o.a - o.wall_a);
const unitKey = (o: PlacedOpening) => `${o.opening_idx}:${o.unit_idx}`;
/** Anggota grup jendela tempat `o` berada, urut dari awal sisi. Kurang dari 2 = bukan grup. */
export function windowGroupOf(ops: PlacedOpening[], o: PlacedOpening | null | undefined): PlacedOpening[] {
  if (!o?.group) return [];
  const g = ops.filter((x) => x.room_id === o.room_id && x.side === o.side && x.group === o.group);
  return g.length < 2 ? [] : g.sort((a, b) => offsetFromStart(a) - offsetFromStart(b));
}

/** Pindahkan grup supaya unit ini berada di `offset` (null = grup di tengah sisi). Null bila unit ini tidak bergrup. */
function moveWindowGroup(site: RabSiteModel, roomId: string, openingIdx: number, unitIdx: number, offset: number | null): RabSiteModel | null {
  if (!site.rooms.find((r) => r.id === roomId)?.openings?.[openingIdx]?.placements?.[unitIdx]?.group) return null;
  const ops = placeOpenings(site).filter((o) => o.room_id === roomId);
  const me = ops.find((o) => o.opening_idx === openingIdx && o.unit_idx === unitIdx);
  const g = windowGroupOf(ops, me);
  if (!me || !g.length) return null;
  const len = me.wall_b - me.wall_a;
  const last = g[g.length - 1];
  const [lo, hi] = [offsetFromStart(g[0]), offsetFromStart(last) + last.b - last.a];
  const d = clamp(offset == null ? (len - (hi - lo)) / 2 - lo : offset - offsetFromStart(me), -lo, Math.max(-lo, len - hi));
  return patchPlacements(site, roomId, new Map(g.map((o) => [unitKey(o), { offset: r3(offsetFromStart(o) + d) }])));
}

/** Kenapa pilihan ini belum bisa dijadikan grup; kosong = bisa. */
export function windowGroupError(ops: PlacedOpening[]): string {
  if (ops.length < 2) return 'Pilih minimal 2 jendela.';
  const [f] = ops;
  if (ops.some((o) => o.type.kind !== 'JENDELA' || o.opening_idx < 0)) return 'Grup hanya untuk jendela.';
  if (ops.some((o) => o.room_id !== f.room_id || o.side !== f.side)) return 'Pilih jendela di sisi dinding dan ruangan yang sama.';
  if (ops.reduce((a, o) => a + o.b - o.a, 0) > f.wall_b - f.wall_a + 0.001) return 'Jumlah lebar jendelanya melebihi panjang dinding.';
  return '';
}

/** Jadikan grup / ganti jarak antar jendelanya (m). Titik tengah deretannya dipertahankan sejauh dindingnya cukup. */
export function groupWindows(site0: RabSiteModel, picked: PlacedOpening[], gap0: number, id: string): RabSiteModel {
  if (windowGroupError(picked)) return site0;
  const [f] = picked;
  // Data lama (jumlah pintu/jendela) dinormalkan dulu; indeksnya tetap.
  const site = site0.rooms.find((r) => r.id === f.room_id)?.openings && site0.opening_types?.length ? site0 : patchOpeningPlacement(site0, f.room_id, f.opening_idx, f.unit_idx, {});
  const all = placeOpenings(site).filter((o) => o.room_id === f.room_id && o.side === f.side && o.opening_idx >= 0);
  const g = [...picked].sort((a, b) => offsetFromStart(a) - offsetFromStart(b));
  const len = f.wall_b - f.wall_a;
  const sum = g.reduce((a, o) => a + o.b - o.a, 0);
  const gap = r3(Math.min(clampGap(gap0), (len - sum) / (g.length - 1)));
  const total = sum + gap * (g.length - 1);
  const last = g[g.length - 1];
  const mid = (offsetFromStart(g[0]) + offsetFromStart(last) + last.b - last.a) / 2;
  let at = clamp(mid - total / 2, 0, Math.max(0, len - total));
  const patch = new Map<string, Partial<RabOpeningPlacement>>();
  // Bukaan lain yang letaknya otomatis dikunci di tempatnya supaya tidak ikut bergeser.
  for (const o of all) if (o.is_auto) patch.set(unitKey(o), { offset: offsetFromStart(o) });
  for (const o of g) {
    patch.set(unitKey(o), { offset: r3(at), group: id, gap });
    at += o.b - o.a + gap;
  }
  return patchPlacements(site, f.room_id, patch);
}

/** Lepas grup; jendelanya tetap di tempat. */
export function ungroupWindows(site: RabSiteModel, g: PlacedOpening[]): RabSiteModel {
  if (!g.length) return site;
  return patchPlacements(site, g[0].room_id, new Map(g.map((o) => [unitKey(o), { offset: offsetFromStart(o), group: undefined, gap: undefined }])));
}

/** Ubah offset/hand/dir untuk satu unit pintu atau jendela di ruangan tertentu. */
export function patchOpeningPlacement(
  site: RabSiteModel,
  roomId: string,
  openingIdx: number,
  unitIdx: number,
  patch: Partial<RabOpeningPlacement> & { resetOffset?: boolean }
): RabSiteModel {
  // Jendela segrup selalu pindah bersama.
  if (patch.resetOffset || patch.offset !== undefined) {
    const { offset, resetOffset, ...rest } = patch;
    const moved = moveWindowGroup(site, roomId, openingIdx, unitIdx, resetOffset ? null : offset!);
    if (moved) return Object.keys(rest).length ? patchOpeningPlacement(moved, roomId, openingIdx, unitIdx, rest) : moved;
  }
  const typesList = openingTypes(site);
  const withTypes = site.opening_types && site.opening_types.length ? site : { ...site, opening_types: typesList };
  return {
    ...withTypes,
    rooms: withTypes.rooms.map((r) => {
      if (r.id !== roomId) return r;
      const list: RabRoomOpening[] = (
        r.openings ?? [
          ...(r.doors > 0 ? [{ type_id: (typesList.find((t) => t.kind === 'PINTU' && !t.garage) || { id: '' }).id, count: r.doors }] : []),
          ...(r.windows > 0 ? [{ type_id: (typesList.find((t) => t.kind === 'JENDELA') || { id: '' }).id, count: r.windows }] : []),
        ]
      ).map((o) => ({ ...o, placements: o.placements ? o.placements.map((p) => ({ ...p })) : undefined }));

      let targetIdx = openingIdx;
      if (targetIdx < 0 || targetIdx >= list.length) targetIdx = 0;
      const chip = list[targetIdx];
      if (!chip) return r;

      const cnt = Math.max(1, Math.round(Number(chip.count) || 1));
      const placements: RabOpeningPlacement[] = Array.from({ length: cnt }, (_, i) => ({ ...(chip.placements?.[i] || {}) }));
      const cur = { ...(placements[unitIdx] || {}) };
      if (patch.resetOffset) delete cur.offset;
      else if (patch.offset !== undefined) cur.offset = r3(Math.max(0, patch.offset));
      if (patch.hand !== undefined) cur.hand = patch.hand;
      if (patch.dir !== undefined) cur.dir = patch.dir;
      if ('topian' in patch) {
        if (patch.topian) cur.topian = patch.topian;
        else delete cur.topian;
      }
      if ('sill' in patch) {
        if (patch.sill != null && Number.isFinite(patch.sill)) cur.sill = r3(Math.max(0, patch.sill));
        else delete cur.sill;
      }
      if ('elev' in patch) {
        if (patch.elev != null && Number.isFinite(patch.elev)) cur.elev = r3(patch.elev);
        else delete cur.elev;
      }
      if ('handle' in patch) {
        if (patch.handle) cur.handle = patch.handle;
        else delete cur.handle;
      }
      if ('handle_free' in patch) {
        if (patch.handle_free) cur.handle_free = true;
        else delete cur.handle_free;
      }
      placements[unitIdx] = cur;
      list[targetIdx] = { ...chip, placements };
      return { ...r, openings: list, doors: 0, windows: 0 };
    }),
  };
}

/** Hapus unit pintu, jendela, atau pagar. Bukaan lain di dinding yang sama dikunci di tempatnya supaya tidak bergeser. */
export function removeOpenings(site0: RabSiteModel, units: PlacedOpening[]): RabSiteModel {
  let site = site0;
  for (const roomId of new Set(units.map((o) => o.room_id))) {
    const mine = units.filter((o) => o.room_id === roomId && o.opening_idx >= 0);
    if (!mine.length) continue;
    // Data lama (jumlah pintu/jendela) dinormalkan dulu; indeksnya tetap.
    if (!site.rooms.find((r) => r.id === roomId)?.openings || !site.opening_types?.length) site = patchOpeningPlacement(site, roomId, mine[0].opening_idx, mine[0].unit_idx, {});
    const sides = new Set(mine.map((o) => o.side));
    const gone = new Set(mine.map(unitKey));
    const hold = placeOpenings(site).filter((o) => o.room_id === roomId && o.opening_idx >= 0 && sides.has(o.side) && !gone.has(unitKey(o)) && (o.is_auto || o.group));
    site = patchPlacements(site, roomId, new Map(hold.map((o) => [unitKey(o), { offset: offsetFromStart(o) }])));
    site = {
      ...site,
      rooms: site.rooms.map((r) => {
        if (r.id !== roomId) return r;
        const openings = (r.openings ?? []).flatMap((o, i) => {
          const n = Math.max(0, Math.round(Number(o.count) || 0));
          const keep = Array.from({ length: n }, (_, k) => k).filter((k) => !gone.has(`${i}:${k}`));
          if (keep.length === n) return [o];
          return keep.length ? [{ ...o, count: keep.length, ...(o.placements ? { placements: keep.map((k) => o.placements![k] ?? {}) } : {}) }] : [];
        });
        return { ...r, openings, doors: 0, windows: 0 };
      }),
    };
  }
  return site;
}

/** Pindahkan satu unit bukaan ke sisi dinding lain di ruangan yang sama. */
export function moveOpeningToSide(
  site: RabSiteModel,
  roomId: string,
  openingIdx: number,
  unitIdx: number,
  newSide: number
): RabSiteModel {
  const typesList = openingTypes(site);
  const withTypes = site.opening_types && site.opening_types.length ? site : { ...site, opening_types: typesList };
  return {
    ...withTypes,
    rooms: withTypes.rooms.map((r) => {
      if (r.id !== roomId) return r;
      const list: RabRoomOpening[] = (r.openings ?? []).map((o) => ({ ...o, placements: o.placements ? [...o.placements] : undefined }));
      const chip = list[openingIdx];
      if (!chip) return r;
      const cnt = Math.max(1, Math.round(Number(chip.count) || 1));
      if (cnt === 1) {
        const placements = chip.placements ? [{ ...chip.placements[0], offset: undefined, group: undefined, gap: undefined }] : undefined;
        list[openingIdx] = { ...chip, side: newSide, placements };
      } else {
        const p = chip.placements?.[unitIdx] ? { ...chip.placements[unitIdx], offset: undefined, group: undefined, gap: undefined } : undefined;
        const restPlacements = chip.placements ? chip.placements.filter((_, i) => i !== unitIdx) : undefined;
        list[openingIdx] = { ...chip, count: cnt - 1, placements: restPlacements };
        list.push({ type_id: chip.type_id, count: 1, side: newSide, ...(p ? { placements: [p] } : {}) });
      }
      return { ...r, openings: list, doors: 0, windows: 0 };
    }),
  };
}

// ---------- Gambar ----------

export type Layer = 'TANAH' | 'JALAN' | 'TOPIAN' | 'LISPLANG' | 'AS' | 'DINDING' | 'PINTU' | 'JENDELA' | 'TEKS' | 'KOLOM' | 'PONDASI' | 'DIMENSI' | 'CATATAN' | 'TANGGA' | 'SLOOF' | 'BALOK' | 'RING' | 'AREA' | 'VEGETASI' | 'KENDARAAN' | 'PAGAR' | 'GANTUNG' | 'PIPA' | 'SANITASI' | 'PEIL' | 'FURNITUR' | 'PLINT' | 'ATAP' | 'LISTRIK' | 'KABEL' | 'PLAFON';
/** Notulen 02 revisi 4: gambar peil ruangan (label, arsir penahan tanah di luar ruangan, panah miring). Layer PEIL. */
export function peilPrims(r: RabRoom, poly: Pt[]): Prim[] {
  const out: Prim[] = [];
  const [cx, cy] = centroidOf(poly);
  out.push({ k: 'T', layer: 'PEIL', x: r3(cx), y: r3(cy + 0.44), h: 0.14, text: peilLabel(r) });
  const N = poly.length;
  for (const ret of r.retain || []) {
    const [ia, ib] = sideFromTo(N, ret.side);
    const A = poly[ia];
    const B = poly[ib];
    if (!A || !B) continue;
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (!(len > 0.05)) continue;
    const ux = (B[0] - A[0]) / len;
    const uy = (B[1] - A[1]) / len;
    // Normal keluar poligon: arah dari ruangan ke tanah yang lebih tinggi.
    const nxp = uy;
    const nyp = -ux;
    const mid: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    const inside = (cx - mid[0]) * nxp + (cy - mid[1]) * nyp > 0;
    const nx = inside ? -nxp : nxp;
    const ny = inside ? -nyp : nyp;
    const off = 0.12;
    const dep = 0.22;
    const k = Math.max(1, Math.floor(len / 0.25));
    // Arsir tanah di LUAR ruangan peil (sisi tanah yang lebih tinggi). Revisi 10 Des malam: layer PEIL (filter Tampilan "Peil").
    out.push({ k: 'L', layer: 'PEIL', x1: r3(A[0] + nx * off), y1: r3(A[1] + ny * off), x2: r3(B[0] + nx * off), y2: r3(B[1] + ny * off) });
    for (let j = 0; j <= k; j++) {
      const t = (j / k) * len;
      const px = A[0] + ux * t + nx * off;
      const py = A[1] + uy * t + ny * off;
      out.push({ k: 'L', layer: 'PEIL', x1: r3(px), y1: r3(py), x2: r3(px + nx * dep + ux * dep * 0.6), y2: r3(py + ny * dep + uy * dep * 0.6) });
    }
  }
  const sl = r.peil_slope;
  if (sl) {
    const [ia, ib] = sideFromTo(N, sl.side);
    const A = poly[ia];
    const B = poly[ib];
    if (A && B) {
      const mid: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      let dx = mid[0] - cx;
      let dy = mid[1] - cy;
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl;
      dy /= dl;
      const down = Number(sl.lip) <= Number(r.peil || 0);
      // Panah di dekat bibir (tidak menimpa nama/label di tengah), menunjuk ke arah turun.
      const L = Math.min(1, dl * 0.5);
      const nearX = mid[0] - dx * 0.3;
      const nearY = mid[1] - dy * 0.3;
      const [sx, sy, ex, ey] = down ? [nearX - dx * L, nearY - dy * L, nearX, nearY] : [nearX, nearY, nearX - dx * L, nearY - dy * L];
      const ux = (ex - sx) / L;
      const uy = (ey - sy) / L;
      out.push({ k: 'L', layer: 'PEIL', x1: r3(sx), y1: r3(sy), x2: r3(ex), y2: r3(ey) });
      const hx = -ux * 0.18;
      const hy = -uy * 0.18;
      out.push({ k: 'L', layer: 'PEIL', x1: r3(ex), y1: r3(ey), x2: r3(ex + hx - uy * 0.1), y2: r3(ey + hy + ux * 0.1) });
      out.push({ k: 'L', layer: 'PEIL', x1: r3(ex), y1: r3(ey), x2: r3(ex + hx + uy * 0.1), y2: r3(ey + hy - ux * 0.1) });
      out.push({ k: 'T', layer: 'PEIL', x: r3((sx + ex) / 2 - uy * 0.45), y: r3((sy + ey) / 2 + ux * 0.45), h: 0.12, text: 'miring' });
    }
    // Revisi 20 Des: anchor point awal kelandaian — garis putus-putus melintang + jarak sisi–anchor–sisi (m).
    const an = slopeAnchor(r, poly);
    if (an && an.S < an.D - 0.01) {
      const L = Math.hypot(an.b[0] - an.a[0], an.b[1] - an.a[1]);
      const n = Math.max(1, Math.floor(L / 0.2));
      for (let i = 0; i < n; i += 2) {
        const t0 = i / n;
        const t1 = Math.min(1, (i + 1) / n);
        out.push({ k: 'L', layer: 'PEIL', x1: r3(an.a[0] + (an.b[0] - an.a[0]) * t0), y1: r3(an.a[1] + (an.b[1] - an.a[1]) * t0), x2: r3(an.a[0] + (an.b[0] - an.a[0]) * t1), y2: r3(an.a[1] + (an.b[1] - an.a[1]) * t1) });
      }
      const m: Pt = [(an.a[0] + an.b[0]) / 2, (an.a[1] + an.b[1]) / 2];
      const f2 = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      out.push({ k: 'T', layer: 'PEIL', x: r3(m[0] - an.n[0] * an.S * 0.5), y: r3(m[1] - an.n[1] * an.S * 0.5), h: 0.11, text: `miring ${f2(an.S)} m` });
      out.push({ k: 'T', layer: 'PEIL', x: r3(m[0] + an.n[0] * Math.min(0.35, (an.D - an.S) / 2)), y: r3(m[1] + an.n[1] * Math.min(0.35, (an.D - an.S) / 2)), h: 0.11, text: `datar ${f2(an.D - an.S)} m` });
    }
  }
  return out;
}

/** `g` = benda tertanam di tanah (septictank dll.): di editor hanya tampil di tab Ground. */
export type Prim = (
  | { k: 'L'; layer: Layer; x1: number; y1: number; x2: number; y2: number; /** Revisi 10 Des malam: pengali tebal garis (kosong = 1). */ w?: number; /** Revisi 14 Des: warna khusus (mis. elevasi pipa). Kosong = warna layer. */ c?: string }
  | { k: 'A'; layer: Layer; cx: number; cy: number; r: number; a0: number; a1: number }
  | { k: 'T'; layer: Layer; x: number; y: number; h: number; text: string; rot?: number; /** Warna khusus. Kosong = warna layer. */ c?: string }
) & { g?: 1; /** Nama & ukuran ruangan/area: satu-satunya teks yang ikut slider Font ruangan. */ nm?: 1; /** Alat yang tersambung pipa (kran, shower, WC, dst.) di layer FURNITUR. */ fx?: 1; /** Garis & teks tanah yang dibawa ke depan denah. */ fr?: 1 };

const line = (layer: Layer, o: 'H' | 'V', c: number, a: number, b: number): Prim =>
  o === 'H' ? { k: 'L', layer, x1: a, y1: c, x2: b, y2: c } : { k: 'L', layer, x1: c, y1: a, x2: c, y2: b };

const normText = (deg: number) => {
  let d = ((deg % 360) + 360) % 360;
  if (d > 90 && d <= 270) d -= 180;
  if (d > 180) d -= 360;
  return Math.round(d * 10) / 10;
};

/**
 * Tahap 3: pindahkan primitif yang digambar di bingkai lokal mendatar (x = sepanjang garis, y = tegak lurus, garis di y = 0)
 * ke garis miring (c, ang) di dunia.
 */
export function mapPrimsToLine(prims: Prim[], c: number, ang: number): Prim[] {
  const P = (x: number, y: number) => linePoint('D', c, x, ang, y);
  return prims.map((p): Prim => {
    if (p.k === 'L') {
      const [x1, y1] = P(p.x1, p.y1);
      const [x2, y2] = P(p.x2, p.y2);
      return { ...p, x1: r3(x1), y1: r3(y1), x2: r3(x2), y2: r3(y2) };
    }
    if (p.k === 'A') {
      const [cx, cy] = P(p.cx, p.cy);
      return { ...p, cx: r3(cx), cy: r3(cy), a0: p.a0 + ang, a1: p.a1 + ang };
    }
    const [x, y] = P(p.x, p.y);
    const rot = normText((p.rot || 0) + ang);
    return { ...p, x: r3(x), y: r3(y), ...(rot ? { rot } : { rot: undefined }) };
  });
}

export interface WallLine {
  o: LineO;
  c: number;
  a: number;
  b: number;
  /** Arah garis miring (derajat), hanya untuk o = 'D' (Tahap 3). */
  ang?: number;
}

/** Garis as dinding satu lantai: sisi ruangan digabung (dinding bersama dihitung sekali), segmen yang dibuka dibuang. */
export function wallLines(site: RabSiteModel, floor: number, pos = layoutSite(site)): WallLine[] {
  const lines = new Map<string, { o: LineO; c: number; ang: number; iv: [number, number][]; open: [number, number][] }>();
  for (const r of site.rooms) {
    if (floorKey(r) !== floor) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    roomEdges(r, rc).forEach((e) => {
      const k = lineKey(e.o, e.c, e.ang);
      const L = lines.get(k) || { o: e.o, c: e.c, ang: e.ang, iv: [], open: [] };
      const openWorld = roomOpenIntervals(r, e.side, e.b - e.a).map((iv) => relToWorld(e, iv));
      const closedWorld = subtractIntervals([[e.a, e.b]], openWorld);
      L.iv.push(...closedWorld);
      // Revisi 10 Des malam: sisi Area tanpa dinding tidak menghapus dinding ruangan yang segaris.
      if (!r.area) L.open.push(...openWorld);
      lines.set(k, L);
    });
  }
  const out: WallLine[] = [];
  for (const L of Array.from(lines.values())) {
    for (const [a, b] of subtractIntervals(mergeIntervals(L.iv), mergeIntervals(L.open)))
      // Dinding miring: sisa pembulatan beberapa mm bukan dinding (dulu bisa memunculkan kolom).
      if (L.o !== 'D' || b - a > 0.005) out.push({ o: L.o, c: L.c, a: r3(a), b: r3(b), ...(L.o === 'D' ? { ang: L.ang } : {}) });
  }
  return out;
}

const frameCache = new WeakMap<RabSiteModel, RabSiteModel>();

/** Garis rangka struktur = garis dinding + sisi berpagar tanpa dinding (muka garasi tetap punya kolom, balok & sloof). */
export function frameLines(site: RabSiteModel, floor: number, pos = layoutSite(site)): WallLine[] {
  let v = frameCache.get(site);
  if (!v) {
    const rooms = site.rooms.map((r) => {
      const gates = new Set((r.openings || []).filter((o) => gateOnOpenSide(site, r, o)).map((o) => o.side ?? defaultSide(r, 'PAGAR')));
      return gates.size ? { ...r, sides: r.sides.map((s, i) => (gates.has(i) ? 'LUAR' : s)) as RabRoom['sides'] } : r;
    });
    v = rooms.some((r, i) => r !== site.rooms[i]) ? { ...site, rooms } : site;
    frameCache.set(site, v);
  }
  return wallLines(v, floor, pos);
}

export interface PlanDrawing {
  prims: Prim[];
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** Update 22 Des malam: batas bangunan + Area saja (zoom 100%), tanpa jalan, tanaman, dan kendaraan. */
  viewBounds?: { x0: number; y0: number; x1: number; y1: number };
  openings: PlacedOpening[];
  pos: Map<string, Rect>;
  /** DWG Notulen 01 T4b: batas bangunan tanpa Area/pagar/vegetasi (dasar penggandaan layout unit). */
  buildingBounds?: { x0: number; y0: number; x1: number; y1: number };
  /** Revisi 10 Des malam (tampilan Bersih): pita dinding tanpa bukaan + titik pertemuan as dinding. */
  bands?: Pt[][];
  junctions?: Pt[];
  wallT?: number;
}

/** Gambar daun ayun (untuk pintu swing maupun jendela swing horizontal) lengkap dengan busur 90° / 60°. */
function swingPrims(
  layer: Layer,
  o: 'H' | 'V',
  c: number,
  a: number,
  b: number,
  side: number,
  hand: SwingHand,
  dir: SwingDir,
  t2: number,
  angleDeg = 90
): Prim[] {
  const w = b - a;
  if (w <= 0.02) return [];
  const inward = side === 0 || side === 1 ? -1 : 1; // depan/kanan masuk ke negatif
  const sign = dir === 'IN' ? inward : -inward;
  const face = c + sign * t2;
  const rad = (angleDeg * Math.PI) / 180;
  const out: Prim[] = [];

  if (o === 'H') {
    const hx = hand === 'LEFT' ? a : b;
    const dx = hand === 'LEFT' ? Math.cos(rad) * w : -Math.cos(rad) * w;
    const dy = sign * Math.sin(rad) * w;
    out.push({ k: 'L', layer, x1: hx, y1: face, x2: r3(hx + dx), y2: r3(face + dy) });
    let a0: number;
    let a1: number;
    if (hand === 'LEFT') {
      a0 = sign < 0 ? 360 - angleDeg : 0;
      a1 = sign < 0 ? 360 : angleDeg;
    } else {
      a0 = sign < 0 ? 180 : 180 - angleDeg;
      a1 = sign < 0 ? 180 + angleDeg : 180;
    }
    out.push({ k: 'A', layer, cx: hx, cy: face, r: w, a0, a1 });
  } else {
    const hy = hand === 'LEFT' ? a : b;
    const dx = sign * Math.sin(rad) * w;
    const dy = hand === 'LEFT' ? Math.cos(rad) * w : -Math.cos(rad) * w;
    out.push({ k: 'L', layer, x1: face, y1: hy, x2: r3(face + dx), y2: r3(hy + dy) });
    let a0: number;
    let a1: number;
    if (hand === 'LEFT') {
      a0 = sign < 0 ? 90 : 90 - angleDeg;
      a1 = sign < 0 ? 90 + angleDeg : 90;
    } else {
      a0 = sign < 0 ? 270 - angleDeg : 270;
      a1 = sign < 0 ? 270 : 270 + angleDeg;
    }
    out.push({ k: 'A', layer, cx: face, cy: hy, r: w, a0, a1 });
  }
  return out;
}

function arrowHead(layer: Layer, tipX: number, tipY: number, dirX: number, dirY: number, size = 0.08): Prim[] {
  const len = Math.hypot(dirX, dirY) || 1;
  const ux = dirX / len;
  const uy = dirY / len;
  const px = -uy;
  const py = ux;
  return [
    { k: 'L', layer, x1: tipX, y1: tipY, x2: r3(tipX - ux * size + px * size * 0.55), y2: r3(tipY - uy * size + py * size * 0.55) },
    { k: 'L', layer, x1: tipX, y1: tipY, x2: r3(tipX - ux * size - px * size * 0.55), y2: r3(tipY - uy * size - py * size * 0.55) },
  ];
}

export function openingPrims(op0: PlacedOpening, t2: number): Prim[] {
  // Jendela kustom & daun yang tidak sama lebar dicerminkan bila arah unit ini berbeda dari bawaan tipenya.
  const op = isCustom(op0.type) || isUneven(op0.type) ? { ...op0, mir: op0.hand !== (op0.type.swing_hand ?? 'LEFT') } : op0;
  if (op.dside == null) return openingPrimsHV(op as PlacedOpening & { o: 'H' | 'V' }, t2);
  // Tahap 3: ruangan diputar / bersisi miring → arah dalam dari geometri, ayun kiri/kanan dihitung dari titik awal sisi.
  const hand: SwingHand = op.rev ? (op.hand === 'LEFT' ? 'RIGHT' : 'LEFT') : op.hand;
  if (op.o === 'D') {
    const local = { ...op, o: 'H' as const, c: 0, side: op.dside, hand };
    return mapPrimsToLine(openingPrimsHV(local, t2), op.c, op.ang ?? 0);
  }
  return openingPrimsHV({ ...op, o: op.o, side: op.dside, hand }, t2);
}

/** Sudut daun bifold terhadap dinding di gambar denah. */
const BIFOLD_ANG = (58 * Math.PI) / 180;

/** 28 Des: pintu garasi ber-rel. Garis pejal = daun tertutup; garis putus = letak daun saat terbuka (di atas kepala / di rel samping). */
function garagePrims(op: PlacedOpening & { o: 'H' | 'V' }, layer: Layer, t2: number): Prim[] {
  const out: Prim[] = [];
  const v = op.type.door_variant;
  const sign = (op.side === 0 || op.side === 1 ? -1 : 1) * (op.dir === 'IN' ? 1 : -1);
  const at = (s: number, off: number): [number, number] => (op.o === 'H' ? [r3(s), r3(op.c + sign * off)] : [r3(op.c + sign * off), r3(s)]);
  const seg = (s1: number, f1: number, s2: number, f2: number) => {
    const [[x1, y1], [x2, y2]] = [at(s1, f1), at(s2, f2)];
    out.push({ k: 'L', layer, x1, y1, x2, y2 });
  };
  const dash = (s1: number, f1: number, s2: number, f2: number) => {
    const n = Math.max(1, Math.round(Math.hypot(s2 - s1, f2 - f1) / 0.2));
    for (let i = 0; i < n; i++) {
      const g = (k: number) => [s1 + ((s2 - s1) * k) / n, f1 + ((f2 - f1) * k) / n];
      const [p, q] = [g(i), g(i + 0.6)];
      seg(p[0], p[1], q[0], q[1]);
    }
  };
  const head = (s: number, f: number, ds: number, df: number) => {
    const [x, y] = at(s, f);
    out.push(...(op.o === 'H' ? arrowHead(layer, x, y, ds, df * sign) : arrowHead(layer, x, y, df * sign, ds)));
  };
  const { a, b } = op;
  const H = Math.max(0.5, Number(op.type.height) || 2.2);
  const tilt = v === 'TILT' || v === 'CANOPY';
  const f0 = tilt ? 0 : t2 + 0.035;
  seg(a, f0 - 0.018, b, f0 - 0.018);
  seg(a, f0 + 0.018, b, f0 + 0.018);
  const m = (a + b) / 2;
  if (v === 'SECT_SIDE') {
    const [e, k] = op.hand === 'LEFT' ? [a, -1] : [b, 1];
    const [x, L] = [e + k * TRACK_R, b - a];
    dash(e, f0, e + k * TRACK_R * 0.7, f0 + TRACK_R * 0.3);
    dash(e + k * TRACK_R * 0.7, f0 + TRACK_R * 0.3, x, f0 + TRACK_R);
    dash(x, f0 + TRACK_R, x, f0 + L);
    head(x, f0 + L, 0, 1);
    return out;
  }
  if (v === 'ROLLING') {
    // Rumah gulungan di atas pintu.
    dash(a - 0.05, t2, a - 0.05, t2 + 0.32);
    dash(a - 0.05, t2 + 0.32, b + 0.05, t2 + 0.32);
    dash(b + 0.05, t2 + 0.32, b + 0.05, t2);
    return out;
  }
  const near = v === 'CANOPY' ? -H * CANOPY_OUT : tilt ? 0 : f0 + TRACK_R;
  const far = v === 'CANOPY' ? H * (1 - CANOPY_OUT) : near + H;
  for (const s of [a, b]) dash(s, tilt ? near : f0, s, far);
  dash(a, far, b, far);
  if (v === 'CANOPY') dash(a, near, b, near);
  dash(m, Math.max(near, f0 + 0.1), m, far - 0.25);
  head(m, far - 0.25, 0, 1);
  return out;
}

function openingPrimsHV(op: PlacedOpening & { o: 'H' | 'V'; mir?: boolean }, t2: number): Prim[] {
  const layer: Layer = op.type.kind === 'PINTU' ? 'PINTU' : op.type.kind === 'PAGAR' || op.type.kind === 'ROSTER' ? 'PAGAR' : 'JENDELA';
  const out: Prim[] = [];
  // Revisi 14 Des: pagar bisa bertampilan seperti pintu (swing/geser/...) di layer PAGAR (warna berbeda).
  const gate = op.type.kind === 'PAGAR' && !!op.type.door_variant;
  if ((op.type.kind === 'PAGAR' && !gate) || op.type.kind === 'ROSTER') return [...fenceOpeningPrims(op, t2, layer), ...openingLabel(op)];
  // Kusen (garis tegak lurus dinding di kedua ujung).
  for (const p of [op.a, op.b]) out.push(op.o === 'H' ? line(layer, 'V', p, op.c - t2, op.c + t2) : line(layer, 'H', p, op.c - t2, op.c + t2));
  // Revisi 16 Des: bolongan = daun + kusen 5 cm tiap sisi → garis dalam kusen, daun digambar di antara kusen.
  if (!gate && op.b - op.a > 2 * KUSEN + 0.1) {
    for (const p of [op.a + KUSEN, op.b - KUSEN]) out.push(op.o === 'H' ? line(layer, 'V', p, op.c - t2, op.c + t2) : line(layer, 'H', p, op.c - t2, op.c + t2));
    op = { ...op, a: op.a + KUSEN, b: op.b - KUSEN };
  }

  if (op.type.kind === 'PINTU' || gate) {
    const variant = op.type.door_variant || 'SWING';
    // Garis pisah daun: `split` diukur dari kiri dilihat dari luar, yaitu dari ujung b bila ujung a ada di kiri orang di dalam.
    const cut = ((op.side === 1 || op.side === 2) !== !!op.mir ? 1 - splitOf(op.type) : splitOf(op.type)) * (op.b - op.a) + op.a;
    if (isTrack(variant)) out.push(...garagePrims(op, layer, t2));
    else if (variant === 'SLIDING') {
      const mid = cut;
      const overlap = Math.min(0.06, (op.b - op.a) * 0.1);
      const off = t2 * 0.38;
      // Rel tengah + 2 panel geser paralel + panah arah geser
      out.push(line(layer, op.o, op.c, op.a, op.b));
      if (op.hand === 'LEFT') {
        out.push(line(layer, op.o, op.c - off, op.a, mid + overlap));
        out.push(line(layer, op.o, op.c + off, mid - overlap, op.b));
      } else {
        out.push(line(layer, op.o, op.c + off, op.a, mid + overlap));
        out.push(line(layer, op.o, op.c - off, mid - overlap, op.b));
      }
      const arrowSpan = Math.min(0.32, (op.b - op.a) * 0.45);
      const arrowDir = op.hand === 'LEFT' ? -1 : 1;
      const aStart = mid - (arrowDir * arrowSpan) / 2;
      const aEnd = mid + (arrowDir * arrowSpan) / 2;
      const inward = op.side === 0 || op.side === 1 ? -1 : 1;
      const sign = op.dir === 'IN' ? inward : -inward;
      const ac = op.c + sign * (t2 + 0.12);
      out.push(line(layer, op.o, ac, Math.min(aStart, aEnd), Math.max(aStart, aEnd)));
      out.push(...(op.o === 'H' ? arrowHead(layer, aEnd, ac, arrowDir, 0) : arrowHead(layer, ac, aEnd, 0, arrowDir)));
    } else if (variant === 'BARN') {
      // DWG Notulen 01 T4: barn door (geser menggantung di rel). dir IN = daun di dalam ruangan, OUT = di luar.
      const inward = op.side === 0 || op.side === 1 ? -1 : 1;
      const sign = op.dir === 'IN' ? inward : -inward;
      const w = op.b - op.a;
      const pc = op.c + sign * (t2 + 0.05); // daun
      const rc2 = op.c + sign * (t2 + 0.12); // rel
      const slide = op.hand === 'LEFT' ? -1 : 1;
      const pa = r3(op.a - 0.03);
      const pb = r3(op.b + 0.03);
      const th = 0.025;
      out.push(line(layer, op.o, r3(pc - th), pa, pb), line(layer, op.o, r3(pc + th), pa, pb));
      out.push(op.o === 'H' ? line(layer, 'V', pa, r3(pc - th), r3(pc + th)) : line(layer, 'H', pa, r3(pc - th), r3(pc + th)));
      out.push(op.o === 'H' ? line(layer, 'V', pb, r3(pc - th), r3(pc + th)) : line(layer, 'H', pb, r3(pc - th), r3(pc + th)));
      const ra = slide < 0 ? r3(op.a - w) : r3(op.a);
      const rb = slide < 0 ? r3(op.b) : r3(op.b + w);
      out.push(line(layer, op.o, r3(rc2), ra, rb));
      const tip = slide < 0 ? ra : rb;
      out.push(...(op.o === 'H' ? arrowHead(layer, tip, rc2, slide, 0) : arrowHead(layer, rc2, tip, 0, slide)));
    } else if (variant === 'DOUBLE_SWING') {
      // DWG Notulen 01 T4: dua daun ayun, engsel di kedua tepi kusen.
      const mid = r3(cut);
      out.push(line(layer, op.o, op.c, op.a, op.b));
      out.push(...swingPrims(layer, op.o, op.c, op.a, mid, op.side, 'LEFT', op.dir, t2, 90));
      out.push(...swingPrims(layer, op.o, op.c, mid, op.b, op.side, 'RIGHT', op.dir, t2, 90));
    } else if (variant === 'BIFOLD') {
      // 27 Des: double bifold = dua pasang daun lipat di rel tengah, digambar setengah terlipat ke arah bukanya.
      const inward = op.side === 0 || op.side === 1 ? -1 : 1;
      const sign = op.dir === 'IN' ? inward : -inward;
      const at = (s: number, off: number): [number, number] => (op.o === 'H' ? [r3(s), r3(op.c + off)] : [r3(op.c + off), r3(s)]);
      const leaf = ([x1, y1]: [number, number], [x2, y2]: [number, number]) => {
        const L = Math.hypot(x2 - x1, y2 - y1) || 1;
        const [nx, ny] = [(-(y2 - y1) / L) * 0.018, ((x2 - x1) / L) * 0.018];
        const q = [[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]];
        q.forEach((c, i) => {
          const e = q[(i + 1) % 4];
          out.push({ k: 'L', layer, x1: r3(c[0]), y1: r3(c[1]), x2: r3(e[0]), y2: r3(e[1]) });
        });
      };
      out.push(line(layer, op.o, op.c, op.a, op.b));
      for (const [h, k, p] of [[op.a, 1, (cut - op.a) / 2], [op.b, -1, (op.b - cut) / 2]] as const) {
        const [dx, dy] = [p * Math.cos(BIFOLD_ANG), sign * p * Math.sin(BIFOLD_ANG)];
        leaf(at(h, 0), at(h + k * dx, dy));
        leaf(at(h + k * dx, dy), at(h + k * 2 * dx, 0));
        const [cx, cy] = at(h + k * 2 * dx, 0);
        out.push({ k: 'A', layer, cx, cy, r: 0.03, a0: 0, a1: 359.9 });
      }
    } else if (variant === 'PIVOT') {
      // DWG Notulen 01 T4: satu daun ayun, engsel (pivot) tertanam di frame atas-bawah → poros di as dinding.
      out.push(...swingPrims(layer, op.o, op.c, op.a, op.b, op.side, op.hand, op.dir, 0, 90));
      const hp = op.hand === 'LEFT' ? op.a : op.b;
      out.push({ k: 'A', layer, cx: op.o === 'H' ? hp : op.c, cy: op.o === 'H' ? op.c : hp, r: 0.04, a0: 0, a1: 359.9 });
    } else {
      out.push(...swingPrims(layer, op.o, op.c, op.a, op.b, op.side, op.hand, op.dir, t2, 90));
    }
  } else {
    const variant = op.type.window_variant || 'STANDARD';
    if (isCustom(op.type)) out.push(...panePrims(op, layer, t2));
    else if (variant === 'SWING_H') {
      const count = Math.max(1, Math.min(6, Math.round(op.type.leaf_count || 1)));
      const totalW = op.b - op.a;
      const lw = totalW / count;
      // Garis kusen dasar + tiang pemisah (mullion) antar daun
      out.push(line(layer, op.o, op.c, op.a, op.b));
      for (let k = 1; k < count; k++) {
        const div = r3(op.a + k * lw);
        out.push(op.o === 'H' ? line(layer, 'V', div, op.c - t2, op.c + t2) : line(layer, 'H', div, op.c - t2, op.c + t2));
      }
      for (let k = 0; k < count; k++) {
        const la = r3(op.a + k * lw);
        const lb = r3(op.a + (k + 1) * lw);
        out.push(...swingPrims(layer, op.o, op.c, la, lb, op.side, op.hand, op.dir, t2, 55));
      }
    } else if (variant === 'DOUBLE_SWING') {
      // DWG Notulen 01 T4: jendela dua daun, engsel samping (kiri & kanan kusen).
      const mid = r3((op.a + op.b) / 2);
      out.push(line(layer, op.o, op.c, op.a, op.b));
      out.push(op.o === 'H' ? line(layer, 'V', mid, op.c - t2, op.c + t2) : line(layer, 'H', mid, op.c - t2, op.c + t2));
      out.push(...swingPrims(layer, op.o, op.c, op.a, mid, op.side, 'LEFT', op.dir, t2, 55));
      out.push(...swingPrims(layer, op.o, op.c, mid, op.b, op.side, 'RIGHT', op.dir, t2, 55));
    } else if (variant === 'SWING_V') {
      // Jendela swing vertikal (top-hung): 3 garis kusen + panah arah bukaan (atas/keluar atau dalam)
      out.push(line(layer, op.o, op.c - t2, op.a, op.b), line(layer, op.o, op.c, op.a, op.b), line(layer, op.o, op.c + t2, op.a, op.b));
      const mid = (op.a + op.b) / 2;
      const inward = op.side === 0 || op.side === 1 ? -1 : 1;
      const sign = op.dir === 'IN' ? inward : -inward;
      const p0 = op.c + sign * t2;
      const p1 = op.c + sign * (t2 + 0.24);
      if (op.o === 'H') {
        out.push({ k: 'L', layer, x1: mid, y1: p0, x2: mid, y2: p1 });
        out.push(...arrowHead(layer, mid, p1, 0, sign, 0.08));
      } else {
        out.push({ k: 'L', layer, x1: p0, y1: mid, x2: p1, y2: mid });
        out.push(...arrowHead(layer, p1, mid, sign, 0, 0.08));
      }
    } else {
      out.push(line(layer, op.o, op.c - t2, op.a, op.b), line(layer, op.o, op.c, op.a, op.b), line(layer, op.o, op.c + t2, op.a, op.b));
    }
  }

  out.push(...openingLabel(op));
  return out;
}

/** Jendela kustom di denah: kaca yang terpotong bidang setengah tinggi jendela. */
function panePrims(op: PlacedOpening & { o: 'H' | 'V'; mir?: boolean }, layer: Layer, t2: number): Prim[] {
  const out: Prim[] = [];
  const W = op.b - op.a;
  const inward = op.side === 0 || op.side === 1 ? -1 : 1;
  // Berdiri di dalam menghadap jendela: ujung a di kiri untuk sisi 1 & 2 (sumbu y ke bawah).
  const aLeft = (op.side === 1 || op.side === 2) !== !!op.mir;
  const H = Number(op.type.height) || 1;
  const { rects, joints } = paneLayout(op.type, W, H);
  const cutZ = H / 2 + 0.001;
  const S = (x: number) => r3(aLeft ? op.a + x : op.b - x);
  const across = (p: number, c0: number, c1: number) => (op.o === 'H' ? line(layer, 'V', p, r3(c0), r3(c1)) : line(layer, 'H', p, r3(c0), r3(c1)));
  const seg = (s0: number, c0: number, s1: number, c1: number): Prim =>
    op.o === 'H' ? { k: 'L', layer, x1: r3(s0), y1: r3(c0), x2: r3(s1), y2: r3(c1) } : { k: 'L', layer, x1: r3(c0), y1: r3(s0), x2: r3(c1), y2: r3(s1) };
  for (const j of joints) if (j.d === 'X' && j.from < cutZ && cutZ < j.to) for (const e of [-0.02, 0.02]) out.push(across(r3(S(j.at) + e), op.c - t2, op.c + t2));
  for (const q of rects) {
    if (!(q.z0 < cutZ && cutZ <= q.z1)) continue;
    const [la, lb] = [Math.min(S(q.x0), S(q.x1)), Math.max(S(q.x0), S(q.x1))];
    const w = lb - la;
    const sign = q.p.dir === 'IN' ? inward : -inward;
    // Engsel/arah kiri menurut orang di dalam ruangan (dibalik bila jendelanya dicerminkan).
    const low = (q.p.hand !== 'RIGHT') === aLeft;
    if (q.v === 'GESER' || q.rail != null) {
      const off = (q.rail ? 1 : -1) * t2 * 0.38;
      out.push(line(layer, op.o, r3(op.c + off), Math.max(op.a, r3(la - (q.v === 'GESER' ? 0.03 : 0))), Math.min(op.b, r3(lb + (q.v === 'GESER' ? 0.03 : 0)))));
      if (q.v === 'GESER') {
        const L = Math.min(0.32, w * 0.5);
        const k = low ? -1 : 1;
        const m = (la + lb) / 2;
        const c = op.c - inward * (t2 + 0.1);
        out.push(seg(m - (k * L) / 2, c, m + (k * L) / 2, c));
        out.push(...(op.o === 'H' ? arrowHead(layer, m + (k * L) / 2, c, k, 0) : arrowHead(layer, c, m + (k * L) / 2, 0, k)));
      }
      continue;
    }
    if (q.v === 'SWING') out.push(line(layer, op.o, op.c, la, lb), ...swingPrims(layer, op.o, op.c, la, lb, op.side, low ? 'LEFT' : 'RIGHT', q.p.dir === 'IN' ? 'IN' : 'OUT', t2, 55));
    else if (q.v === 'POROS_V') {
      const [dx, dy] = [Math.cos((55 * Math.PI) / 180) * (w / 2), Math.sin((55 * Math.PI) / 180) * (w / 2) * sign];
      const m = (la + lb) / 2;
      out.push(line(layer, op.o, op.c, la, lb), seg(m - dx, op.c - dy, m + dx, op.c + dy));
      const [cx, cy] = op.o === 'H' ? [m, op.c] : [op.c, m];
      out.push({ k: 'A', layer, cx: r3(cx), cy: r3(cy), r: 0.03, a0: 0, a1: 359.9 });
    } else if (q.v === 'LIPAT') {
      const [dx, dy] = [(w / 2) * Math.cos(BIFOLD_ANG), (w / 2) * Math.sin(BIFOLD_ANG) * sign];
      const [h, k] = low ? [la, 1] : [lb, -1];
      out.push(line(layer, op.o, op.c, la, lb), seg(h, op.c, h + k * dx, op.c + dy), seg(h + k * dx, op.c + dy, h + k * 2 * dx, op.c));
    } else {
      for (const c of [op.c - t2, op.c, op.c + t2]) out.push(line(layer, op.o, r3(c), la, lb));
      if (q.v !== 'MATI') {
        const m = (la + lb) / 2;
        for (const s of q.v === 'POROS_H' ? [1, -1] : [sign]) {
          const [p0, p1] = [op.c + s * t2, op.c + s * (t2 + 0.2)];
          out.push(seg(m, p0, m, p1), ...(op.o === 'H' ? arrowHead(layer, m, p1, 0, s, 0.07) : arrowHead(layer, p1, m, s, 0, 0.07)));
        }
      }
    }
  }
  return out;
}

function openingLabel(op: PlacedOpening & { o: 'H' | 'V' }): Prim[] {
  const mid = (op.a + op.b) / 2;
  const off = (op.side === 0 || op.side === 1 ? 1 : -1) * (WALL_T + 0.14);
  const codeLabel = op.type.kind === 'JENDELA' && op.type.window_variant === 'SWING_V' ? `${op.type.code} (TH)` : op.type.code;
  return [
    op.o === 'H'
      ? { k: 'T', layer: 'TEKS', x: mid, y: op.c + off, h: 0.14, text: codeLabel }
      : { k: 'T', layer: 'TEKS', x: op.c + off, y: mid, h: 0.14, text: codeLabel },
  ];
}

/**
 * Notulen 02 (B): gambar Pagar (besi) & Roster di dinding.
 * Pagar: dua garis tipis di as dinding + jeruji tiap ±12 cm. Roster: kotak setebal dinding berisi kisi-kisi blok ±20 cm.
 */
function fenceOpeningPrims(op: PlacedOpening & { o: 'H' | 'V' }, t2: number, layer: Layer): Prim[] {
  const out: Prim[] = [];
  const span = op.b - op.a;
  if (!(span > 0)) return out;
  const cross = (p: number, c0: number, c1: number) => (op.o === 'H' ? line(layer, 'V', r3(p), r3(c0), r3(c1)) : line(layer, 'H', r3(p), r3(c0), r3(c1)));
  const along = (c: number) => line(layer, op.o, r3(c), op.a, op.b);
  for (const p of [op.a, op.b]) out.push(cross(p, op.c - t2, op.c + t2));
  if (op.type.kind === 'PAGAR') {
    const h = Math.min(0.03, t2 * 0.4);
    out.push(along(op.c - h), along(op.c + h));
    const n = Math.max(1, Math.round(span / 0.12));
    for (let k = 1; k < n; k++) out.push(cross(op.a + (span * k) / n, op.c - h * 2, op.c + h * 2));
    return out;
  }
  out.push(along(op.c - t2), along(op.c + t2));
  const n = Math.max(1, Math.round(span / 0.2));
  for (let k = 1; k < n; k++) out.push(cross(op.a + (span * k) / n, op.c - t2, op.c + t2));
  out.push(along(op.c));
  return out;
}

/** DWG Notulen 01 T6b: nama ruangan; bila lebih lebar dari ruangannya dipecah 2 baris (nama pendek tidak berubah). */
function roomSpanW(poly: [number, number][]): number {
  const xs = poly.map((p) => p[0]);
  return Math.max(...xs) - Math.min(...xs);
}
/** Revisi 11 Des: skala huruf nama agar baris terpanjang muat di ruangan sempit (min 0,45). */
export function nameFit(name: string, width: number, scale = 1): number {
  const lines = roomNamePrims(name, 0, 0, width, scale).map((p) => (p.k === 'T' ? p.text.length : 0));
  const longest = Math.max(...lines, 1) * 0.22 * scale * 0.62;
  const room = Math.max(0.3, width - 0.3);
  return longest > room ? Math.max(0.45, Math.round((room / longest) * 100) / 100) : 1;
}

export function roomNamePrims(name: string, cx: number, cy: number, width: number, scale = 1, k = 1): Prim[] {
  const h = Math.round(0.22 * k * 1000) / 1000;
  // Revisi 10 Des malam: nama dibungkus ke baris sebanyak yang perlu agar muat selebar ruangan (ikut skala Font Ruangan).
  const est = (t: string) => t.length * h * scale * 0.58;
  const room = Math.max(0.3, width - 0.4);
  if (est(name) <= room || !name.includes(' ')) return [{ k: 'T', layer: 'TEKS', nm: 1, x: cx, y: r3(cy - 0.12), h, text: name }];
  const lines: string[] = [];
  let cur = '';
  for (const w of name.split(' ').filter(Boolean)) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && est(next) > room) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  const step = h * 1.1 * scale;
  const top = cy - 0.12 - ((lines.length - 1) * step) / 2;
  return lines.map((text, i) => ({ k: 'T', layer: 'TEKS', nm: 1, x: cx, y: r3(top + i * step), h, text }));
}

const NAME_OBSTACLE = new Set<Layer>(['TANGGA']);

/** Tengah bentang mendatar poligon di ketinggian y: yang memuat x (bila diberikan), atau yang terlebar. */
function midAt(poly: Pt[], y: number, need: number, x?: number, swap = false): number | null {
  const xs: number[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const [x1, y1, x2, y2] = swap ? [p[1], p[0], q[1], q[0]] : [p[0], p[1], q[0], q[1]];
    if (y1 > y !== y2 > y) xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
  });
  xs.sort((a, b) => a - b);
  let best: number | null = null;
  let w = need;
  for (let k = 0; k + 1 < xs.length; k += 2) {
    if (x != null && x >= xs[k] - 1e-6 && x <= xs[k + 1] + 1e-6) return (xs[k] + xs[k + 1]) / 2;
    if (xs[k + 1] - xs[k] > w) {
      w = xs[k + 1] - xs[k];
      best = (xs[k] + xs[k + 1]) / 2;
    }
  }
  return best;
}
/** Titik tengah ruangan untuk namanya: tengah ruangan, atau tengah bagian terlapangnya bila bentuknya cekung (L, U, ...). */
function midOf(poly: Pt[]): Pt {
  const settle = (x0: number, y0: number): Pt => {
    let [x, y] = [x0, y0];
    for (let i = 0; i < 3; i++) {
      y = midAt(poly, x + 1e-6, 0, y, true) ?? y;
      x = midAt(poly, y + 1e-6, 0, x) ?? x;
    }
    return [x, y];
  };
  const c = centroidOf(poly);
  const turns = poly.map((p, i) => {
    const [q, r] = [poly[(i + 1) % poly.length], poly[(i + 2) % poly.length]];
    return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
  });
  if (turns.every((t) => t > -1e-3) || turns.every((t) => t < 1e-3)) return settle(midAt(poly, c[1] + 1e-6, 0) ?? c[0], c[1]);
  const span = (x: number, y: number, swap: boolean) => {
    // Lebar ruangan melalui (x, y): mendatar, atau tegak bila swap.
    let [lo, hi] = [-Infinity, Infinity];
    const [u, v] = swap ? [y, x] : [x, y];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      const [x1, y1, x2, y2] = swap ? [p[1], p[0], q[1], q[0]] : [p[0], p[1], q[0], q[1]];
      if (y1 > v === y2 > v) return;
      const t = x1 + ((v - y1) * (x2 - x1)) / (y2 - y1);
      if (t <= u) lo = Math.max(lo, t);
      else hi = Math.min(hi, t);
    });
    return hi - lo;
  };
  const b = bboxOf(poly);
  let best: Pt = c;
  let score = -1;
  for (let i = 1; i < 12; i++)
    for (let j = 1; j < 12; j++) {
      const at: Pt = [b.x0 + ((b.x1 - b.x0) * i) / 12, b.y0 + ((b.y1 - b.y0) * j) / 12];
      if (!pointInPoly(poly, at[0], at[1])) continue;
      const q = settle(at[0], at[1]);
      if (!pointInPoly(poly, q[0], q[1])) continue;
      const w = span(q[0], q[1] + 1e-6, false) * span(q[0] + 1e-6, q[1], true) - 0.01 * Math.hypot(q[0] - c[0], q[1] - c[1]);
      if (Number.isFinite(w) && w > score + 1e-6) [best, score] = [q, w];
    }
  return best;
}

/** Revisi 10 Des malam: apakah gambar menabrak kotak label nama ruangan. */
function primHitsRect(p: Prim, r: { x0: number; y0: number; x1: number; y1: number }): boolean {
  const inR = (x: number, y: number) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
  if (p.k === 'T') return inR(p.x, p.y);
  if (p.k === 'A') return p.cx + p.r >= r.x0 && p.cx - p.r <= r.x1 && p.cy + p.r >= r.y0 && p.cy - p.r <= r.y1;
  // Garis: Liang-Barsky.
  let t0 = 0;
  let t1 = 1;
  const dx = p.x2 - p.x1;
  const dy = p.y2 - p.y1;
  for (const [q, d] of [[p.x1 - r.x0, -dx], [r.x1 - p.x1, dx], [p.y1 - r.y0, -dy], [r.y1 - p.y1, dy]] as const) {
    if (d === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / d;
    if (d < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

/** Toggle View per ruangan: salinan site khusus gambar tanpa ruangan tersembunyi (posisi tetap). Hitungan selalu pakai site asli. */
export function viewSite(site: RabSiteModel, mode: 'canvas' | 'export'): RabSiteModel {
  const hide = (r: RabRoom) => !!r.view_hidden || (mode === 'export' && !!r.export_hidden);
  if (!site.rooms.some(hide)) return site;
  const pos = layoutSite(site);
  const rooms = site.rooms.filter((r) => !hide(r)).map((r) => {
    if (Number.isFinite(r.x) && Number.isFinite(r.y)) return r;
    const p = pos.get(r.id);
    return p ? { ...r, x: p.x, y: p.y } : r;
  });
  return { ...site, rooms };
}

/**
 * Revisi 10 Des malam: sisi Dempet Tetangga digambar tebal di muka dinding yang menempel tetangga (muka luar).
 * Hanya tampilan; hitungan RAB tidak berubah.
 */
export function neighborWallPrims(rooms: RabRoom[], pos: Map<string, Rect>, t2: number): Prim[] {
  const out: Prim[] = [];
  for (const r of rooms) {
    const rc = pos.get(r.id);
    if (!rc || !r.sides?.includes('DEMPET_TETANGGA')) continue;
    const poly = roomPolyOf(r, rc);
    const N = poly.length;
    const [cx, cy] = centroidOf(poly);
    r.sides.forEach((sd, side) => {
      if (sd !== 'DEMPET_TETANGGA') return;
      const [ia, ib] = sideFromTo(N, side);
      const A = poly[ia];
      const B = poly[ib];
      if (!A || !B) return;
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (!(len > 0.05)) return;
      const ux = (B[0] - A[0]) / len;
      const uy = (B[1] - A[1]) / len;
      let nx = uy;
      let ny = -ux;
      const mid: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      if ((cx - mid[0]) * nx + (cy - mid[1]) * ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      // Revisi 11 Des: setengah lebih tipis (1,5×) dan tebalnya ke arah dalam agar tebal dinding tidak berubah.
      const W = 1.5;
      const o = t2 - (0.025 * W) / 2;
      const e = t2 - (0.025 * W) / 2;
      out.push({ k: 'L', layer: 'DINDING', x1: r3(A[0] + nx * o - ux * e), y1: r3(A[1] + ny * o - uy * e), x2: r3(B[0] + nx * o + ux * e), y2: r3(B[1] + ny * o + uy * e), w: W });
    });
  }
  return out;
}

/** Gambar satu lantai: dinding 3 garis (as + 2 muka), semua varian pintu/jendela, teks ruangan. */
export function drawFloor(site: RabSiteModel, floor: number, opts: { nameScale?: number; stairInd?: boolean; /** Kanvas: label tangga hanya untuk id ini (null = tidak ada). Kosong = semua (ekspor). */ stairLabel?: string | null } = {}): PlanDrawing {
  const nameScale = opts.nameScale ?? 1;
  const pos = layoutSite(site);
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const ids = new Set(rooms.map((r) => r.id));
  const ops = placeOpenings(site, pos).filter((o) => ids.has(o.room_id));
  const prims: Prim[] = [];
  const t2 = drawWallT(site) / 2;

  const WL = wallLines(site, floor, pos);
  const bands: Pt[][] = [];
  // Revisi 14 Des: radius sudut — potong dinding lurus di pojok lalu ganti dengan busur.
  const fillets = rooms.flatMap((r) => {
    const rc = pos.get(r.id);
    return rc && hasRadius(r) ? roomFillets(r, roomPolyOf(r, rc)) : [];
  });
  const filletCut = (w: WallLine, face: boolean): [number, number][] => {
    const out: [number, number][] = [];
    const ang = w.ang ?? (w.o === 'V' ? 90 : 0);
    for (const f of fillets) {
      const pp = lineParam(w.o, w.c, f.P[0], f.P[1], ang);
      if (Math.abs(pp.off) > 0.01) continue;
      for (const T of [f.T1, f.T2]) {
        const pt = lineParam(w.o, w.c, T[0], T[1], ang);
        if (Math.abs(pt.off) > 0.01) continue;
        const lo = Math.min(pp.t, pt.t);
        const hi = Math.max(pp.t, pt.t);
        const atEnd = Math.abs(pp.t - w.a) < 0.01 || Math.abs(pp.t - w.b) < 0.01;
        const ext = face && atEnd ? t2 : 0;
        out.push(pp.t < pt.t ? [lo - ext, hi] : [lo, hi + ext]);
      }
    }
    return out;
  };
  for (const f of fillets) {
    const [a0, a1] = arcAngles(f.C, f.T1, f.T2);
    prims.push({ k: 'A', layer: 'AS', cx: r3(f.C[0]), cy: r3(f.C[1]), r: r3(f.r), a0, a1 });
    if (f.r - t2 > 0.005) prims.push({ k: 'A', layer: 'DINDING', cx: r3(f.C[0]), cy: r3(f.C[1]), r: r3(f.r - t2), a0, a1 });
    prims.push({ k: 'A', layer: 'DINDING', cx: r3(f.C[0]), cy: r3(f.C[1]), r: r3(f.r + t2), a0, a1 });
  }
  // Revisi 14 Des: Dinding Tambahan (lanjutan sisi ruangan).
  for (const r of rooms) {
    if (!r.extra_walls?.length) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    const xs = extraWallSegs(r, roomPolyOf(r, rc));
    for (const sg of xs) {
      const L = Math.hypot(sg.B[0] - sg.A[0], sg.B[1] - sg.A[1]);
      const ux = (sg.B[0] - sg.A[0]) / L;
      const uy = (sg.B[1] - sg.A[1]) / L;
      const prev = xs.find((g) => g.w.id === sg.w.id && g.i === sg.i - 1);
      const next = xs.find((g) => g.w.id === sg.w.id && g.i === sg.i + 1);
      // Update 22 Des: di sudut, garis sisi luar diperpanjang & sisi dalam dipendekkan sampai bertemu ruas sebelahnya.
      const [e0, e1] = extraWallMiter(xs, sg, 2 * t2);
      const turn = (a: typeof sg, b: typeof sg) => Math.sign((a.B[0] - a.A[0]) * (b.B[1] - b.A[1]) - (a.B[1] - a.A[1]) * (b.B[0] - b.A[0]));
      const s0 = prev ? turn(prev, sg) * e0 : 0;
      const s1 = next ? turn(sg, next) * e1 : 0;
      // Titik di sisi sg (−1 / +1 kali ½ tebal) pada ujung A / B. Normal = (−uy, ux).
      const at = (end: 0 | 1, sd: -1 | 0 | 1): Pt => {
        const [p, d] = end ? [sg.B, -sd * s1] : [sg.A, sd * s0];
        return [r3(p[0] - uy * t2 * sd + ux * d), r3(p[1] + ux * t2 * sd + uy * d)];
      };
      const ln = (layer: Layer, a: Pt, b: Pt): Prim => ({ k: 'L', layer, x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
      prims.push(ln('AS', at(0, 0), at(1, 0)), ln('DINDING', at(0, -1), at(1, -1)), ln('DINDING', at(0, 1), at(1, 1)));
      if (!next) prims.push(ln('DINDING', at(1, -1), at(1, 1)));
      if (!prev && sg.w.pts) prims.push(ln('DINDING', at(0, -1), at(0, 1)));
      bands.push([at(0, -1), at(1, -1), at(1, 1), at(0, 1)]);
    }
  }
  for (const w of WL) {
    const holes = ops.filter((o) => onSameLine(o, w)).map((o) => cornerHole(o, t2));
    const asCut = fillets.length ? filletCut(w, false) : [];
    if (fillets.length) holes.push(...filletCut(w, true));
    // Revisi 10 Des malam: pita dinding (tanpa bukaan) untuk tampilan Bersih (arsir miring) di kanvas.
    const ang0 = w.ang ?? (w.o === 'V' ? 90 : 0);
    for (const [fa, fb] of subtractIntervals([[w.a - t2, w.b + t2]], holes))
      bands.push([linePoint(w.o, w.c, fa, ang0, -t2), linePoint(w.o, w.c, fb, ang0, -t2), linePoint(w.o, w.c, fb, ang0, t2), linePoint(w.o, w.c, fa, ang0, t2)]);
    if (w.o === 'D') {
      // Tahap 3: dinding miring digambar di bingkai lokal lalu diputar ke arah garisnya.
      const loc: Prim[] = subtractIntervals([[w.a, w.b]], asCut).map(([a, b]) => line('AS', 'H', 0, a, b));
      for (const [fa, fb] of subtractIntervals([[w.a - t2, w.b + t2]], holes)) {
        loc.push(line('DINDING', 'H', -t2, fa, fb));
        loc.push(line('DINDING', 'H', t2, fa, fb));
      }
      prims.push(...mapPrimsToLine(loc, w.c, w.ang ?? 0));
      continue;
    }
    for (const [a, b] of subtractIntervals([[w.a, w.b]], asCut)) prims.push(line('AS', w.o, w.c, a, b));
    for (const [fa, fb] of subtractIntervals([[w.a - t2, w.b + t2]], holes)) {
      prims.push(line('DINDING', w.o, w.c - t2, fa, fb));
      prims.push(line('DINDING', w.o, w.c + t2, fa, fb));
    }
  }

  const landW = landWallPrims(site, floor);
  prims.push(...landW.prims);
  bands.push(...landW.bands);
  for (const o of ops) if (!o.corner) prims.push(...openingPrims(o, t2));
  for (const c of cornersOf(site, pos, floor)) prims.push(...cornerPrims(site, c, t2));
  // Revisi 14 Des: rooftop (atap + garis atap, dinding kuda-kuda, manhole).
  if (site.rooftop?.floor === floor) prims.push(...rooftopPrims(site, floor, t2, pos), ...roofPatternPrims(site, floor, pos));

  // Tahap 4: tangga di lantai ini + void tangga dari lantai di bawahnya.
  const stairsHere = stairsOn(site.stairs, floor);
  const stairsBelow = stairsOn(site.stairs, floor - 1);
  for (const st of stairsHere) prims.push(...stairPrims(st, Number(site.structure?.sloof_w) || 0.15, opts.stairLabel === undefined || opts.stairLabel === st.id));
  // Revisi 10 Des malam: indikator tangga lantai bawah bisa disembunyikan (Tampilan → Sembunyikan Indikator Tangga).
  if (opts.stairInd !== false) for (const st of stairsBelow.filter((x) => x.kind !== 'TRAP')) prims.push(...stairVoidPrims(st, opts.stairLabel === undefined || opts.stairLabel === st.id));
  // Tahap 7: pemipaan & sanitasi (kosong bila belum digambar).
  prims.push(...plumbingPrims(site, floor));
  prims.push(...neighborWallPrims(rooms, pos, t2));
  // Revisi 10 Des malam: railing/parapet/kaca di Sisi Terbuka & tepi void.
  prims.push(...finishPrims(site, floor, pos));
  prims.push(...furniturePrims(site, floor), ...decorPrims(site, floor), ...bathPrims(site, floor, pos), ...mezzPrims(site, floor));
  const land = landPrims(site, floor);
  prims.push(...land.prims);

  // Nama ruangan.
  // Revisi 10 Des malam: nama + ukuran digeser ke tempat kosong di dalam ruangan bila menabrak gambar lain (pintu, tangga, sanitasi, ...).
  const ext = exteriorPrims(site.rooms.some((r) => r.area) ? { ...site, areas: [...(site.areas || []), ...site.rooms.filter((r) => r.area && floorKey(r) === floor).map(roomToArea)] } : site, floor);
  const obstacles = [...prims, ...ext.prims].filter((p) => NAME_OBSTACLE.has(p.layer));
  // Revisi 11 Des: label yang sudah ditaruh ikut jadi penghalang (nama tidak menabrak nama ruangan lain).
  const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const voids: typeof taken = [];
  // Void dak ruangan juga dihindari (nama tidak ditaruh di atas lubang void).
  for (const r of rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    for (const v of r.voids || []) {
      if (v.pts.length < 3) continue;
      const xs = v.pts.map((q) => rc.x + q.x);
      const ys = v.pts.map((q) => rc.y + q.y);
      voids.push({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
    }
  }
  const overlap = (a: (typeof taken)[number], b: (typeof taken)[number]) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  // Revisi 11 Des: label ukuran selalu di bawah baris nama terakhir (nama 3 baris tidak menimpa ukuran). Satu baris = posisi lama.
  const sizeY = (np: Prim[], ny: number, nk: number) => r3(Math.max(...np.map((t) => (t.k === 'T' ? t.y : ny - 0.12))) + 0.34 * nk);
  /**
   * 26 Des (Fariz): nama selalu di tengah ruangan. Pintu, jendela & furnitur tidak lagi menggesernya; hanya nama ruangan lain,
   * void, dan tangga yang membuatnya naik/turun, dan mendatarnya tetap di tengah.
   */
  const placeName = (name: string, width: number, poly: Pt[]) => {
    const box = bboxOf(poly);
    const k0 = nameFit(name, width, nameScale);
    const geo = (k: number) => {
      const np = roomNamePrims(name, 0, 0, width, nameScale, k);
      // lebar huruf tebal ≈ 0,62 × tinggi; kotak diberi jarak 0,05 m agar dua nama tidak berdempetan
      const hw = Math.max(...np.map((t) => (t.k === 'T' ? t.text.length : 0)), 6) * 0.22 * k * nameScale * 0.31 + 0.05;
      const top = Math.min(...np.map((t) => (t.k === 'T' ? t.y : 0))) - 0.22 * k * nameScale;
      const bottom = Math.max(...np.map((t) => (t.k === 'T' ? t.y : 0)));
      return (x: number, y: number) => ({ x0: x - hw, y0: y + top - 0.03, x1: x + hw, y1: y + bottom + (0.34 + 0.1) * k * nameScale + 0.03 });
    };
    const [cx, cy] = midOf(poly);
    const tries: [number, number][] = [[cx, cy]];
    for (let dy = 0.1; dy < box.y1 - box.y0; dy += 0.1)
      for (const y of [cy - dy, cy + dy]) {
        const x = midAt(poly, y, 0);
        if (x != null) tries.push([x, y]);
      }
    const ks = [k0, k0 * 0.85, k0 * 0.7, 0.55, 0.45].filter((k, i, arr) => k >= 0.45 && arr.indexOf(k) === i);
    for (const [k, strict] of [[k0, true] as const, ...ks.map((k) => [k, false] as const)]) {
      const rectAt = geo(k);
      for (const [x, y] of tries) {
        const r = rectAt(x, y);
        if (![[r.x0 + 0.04, r.y0 + 0.04], [r.x1 - 0.04, r.y0 + 0.04], [r.x1 - 0.04, r.y1 - 0.04], [r.x0 + 0.04, r.y1 - 0.04]].every(([a, b]) => pointInPoly(poly, a, b))) continue;
        if (taken.some((t) => overlap(t, r)) || (strict && (voids.some((t) => overlap(t, r)) || obstacles.some((o) => primHitsRect(o, r))))) continue;
        taken.push(r);
        return [r3(x), r3(y), Math.round(k * 100) / 100] as const;
      }
    }
    const kMin = ks[ks.length - 1] ?? k0;
    taken.push(geo(kMin)(cx, cy));
    return [r3(cx), r3(cy), Math.round(kMin * 100) / 100] as const;
  };
  for (const r of rooms) {
    const rc = pos.get(r.id);
    if (!rc || r.area) continue; // Area: label dari gambar Area
    if (isFreeRoom(r)) {
      const label = r.poly ? `${fmt2(roomArea(r))} m²` : `${fmt2(rc.w)} × ${fmt2(rc.h)} m`;
      if (mergeParentOf(site, r)) continue; // DWG Notulen 01 T3: Ruang Ekstra yang digabung → namanya menyatu dengan induk
      const kids = mergedChildren(site, r);
      const poly = roomPolyOf(r, rc);
      const [nx, ny, nk] = placeName(r.name, roomSpanW(poly), poly);
      const nmp = roomNamePrims(r.name, nx, ny, roomSpanW(poly), nameScale, nk);
      prims.push(...nmp);
      prims.push({ k: 'T', layer: 'TEKS', nm: 1, x: nx, y: sizeY(nmp, ny, nk), h: r3(0.15 * nk), text: kids.length ? `${fmt2(mergedTotalArea(site, r, roomArea))} m²` : label });
      continue;
    }
    if (mergeParentOf(site, r)) continue;
    const kids = mergedChildren(site, r);
    const [nx, ny, nk] = placeName(r.name, rc.w, roomPolyOf(r, rc));
    const nmp = roomNamePrims(r.name, nx, ny, rc.w, nameScale, nk);
    prims.push(...nmp);
    prims.push({ k: 'T', layer: 'TEKS', nm: 1, x: nx, y: sizeY(nmp, ny, nk), h: r3(0.15 * nk), text: kids.length ? `${fmt2(mergedTotalArea(site, r, roomArea))} m²` : `${fmt2(rc.w)} × ${fmt2(rc.h)} m` });
  }

  // Notulen 02 revisi 4: label peil, arsir penahan tanah dan panah kemiringan (hanya ruangan ber-peil).
  for (const r of rooms) {
    const rc = pos.get(r.id);
    if (rc && hasPeil(r) && !mergeParentOf(site, r)) prims.push(...peilPrims(r, roomPolyOf(r, rc)));
  }
  // Revisi 17 Des: topian di atas bukaan dinding Luar.
  prims.push(...topianPrims(site, ops, pos), ...lispPrims(site, floor), ...rosterPrims(rostersOf(site, floor), 2 * t2), ...archPrims(archItems(site, floor), 2 * t2));
  // Update 22 Des malam #2: tepi plafon bertingkat.
  prims.push(...ceilLevelPrims(site, rooms, pos));
  // Update 22 Des: titik lampu.
  prims.push(...lampPrims(site, rooms, ops, pos), ...ledPrims(site, floor), ...elecPrims(site, floor, pos));
  // Revisi 17 Des: elevasi lantai dari tanah (layer PEIL) bila bangunan dielevasi / berlantai atas.
  {
    const bases = floorBases(site);
    const showEl = elev0(site) !== 0 || floor !== floorsOf(site)[0] || rooms.some((r) => hasPeil(r));
    if (showEl)
      for (const r of rooms) {
        const rc = pos.get(r.id);
        if (!rc || mergeParentOf(site, r)) continue;
        const [cx, cy] = centroidOf(roomPolyOf(r, rc));
        prims.push({ k: 'T', layer: 'PEIL', x: r3(cx), y: r3(cy + (hasPeil(r) ? 0.66 : 0.44)), h: 0.13, text: `EL ${fmtElev(roomElev(site, r, bases))}` });
      }
  }

  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  rooms.forEach((r) => {
    const rc = pos.get(r.id);
    if (!rc || r.area) return; // Area tidak termasuk batas bangunan (sama seperti Area lama)
    if (isFreeRoom(r)) {
      for (const [px, py] of roomPolyOf(r, rc)) {
        x0 = Math.min(x0, px);
        y0 = Math.min(y0, py);
        x1 = Math.max(x1, px);
        y1 = Math.max(y1, py);
      }
      return;
    }
    x0 = Math.min(x0, rc.x);
    y0 = Math.min(y0, rc.y);
    x1 = Math.max(x1, rc.x + rc.w);
    y1 = Math.max(y1, rc.y + rc.h);
  });
  for (const st of [...stairsHere, ...stairsBelow]) {
    for (const [px, py] of stairBoundsPts(st)) {
      x0 = Math.min(x0, px);
      y0 = Math.min(y0, py);
      x1 = Math.max(x1, px);
      y1 = Math.max(y1, py);
    }
  }
  const buildingBounds = { x0, y0, x1, y1 };
  const { areaPts } = ext;
  const viewBounds = { x0: Math.min(x0, ...areaPts.map((q) => q[0])), y0: Math.min(y0, ...areaPts.map((q) => q[1])), x1: Math.max(x1, ...areaPts.map((q) => q[0])), y1: Math.max(y1, ...areaPts.map((q) => q[1])) };
  // DWG Notulen 01 T4b: Area, pagar, vegetasi, mobil/motor (kosong = tidak ada tambahan; denah lama tidak berubah).
  // Revisi 10 Des malam: Area berformat Ruangan digambar garis luar + label Area (seperti Area lama).
  if (ext.prims.length) {
    prims.push(...ext.prims);
    for (const [px, py] of ext.pts) {
      x0 = Math.min(x0, px);
      y0 = Math.min(y0, py);
      x1 = Math.max(x1, px);
      y1 = Math.max(y1, py);
    }
  }
  // 26 Des: bidang tanah paling belakang, dan ikut batas pandang supaya seluruhnya terlihat.
  const plot = plotPrims(site, floor);
  prims.unshift(...plot.prims);
  for (const [px, py] of plot.pts) {
    [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
    Object.assign(viewBounds, { x0: Math.min(viewBounds.x0, px), y0: Math.min(viewBounds.y0, py), x1: Math.max(viewBounds.x1, px), y1: Math.max(viewBounds.y1, py) });
  }
  for (const [px, py] of land.pts) [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
  // Revisi 17 Des: jalan + kelandaian (lantai terbawah), ikut batas gambar.
  if (floor === floorsOf(site)[0] && site.road) {
    const rp = roadPrims(site, pos);
    prims.push(...rp);
    for (const q of rp) {
      if (q.k !== 'L') continue;
      x0 = Math.min(x0, q.x1, q.x2);
      y0 = Math.min(y0, q.y1, q.y2);
      x1 = Math.max(x1, q.x1, q.x2);
      y1 = Math.max(y1, q.y1, q.y2);
    }
  }
  if (!Number.isFinite(x0)) {
    x0 = 0;
    y0 = 0;
    x1 = 4;
    y1 = 4;
  }
  // Titik pertemuan as dinding (ujung garis dinding yang menyentuh garis dinding lain).
  const segs = WL.map((w) => {
    const ang = w.ang ?? (w.o === 'V' ? 90 : 0);
    return [linePoint(w.o, w.c, w.a, ang), linePoint(w.o, w.c, w.b, ang)] as [Pt, Pt];
  });
  const junctions: Pt[] = [];
  segs.forEach(([p, q], i) =>
    [p, q].forEach((e) => {
      const hit = segs.some(([a, b], j) => {
        if (j === i) return false;
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const L2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((e[0] - a[0]) * dx + (e[1] - a[1]) * dy) / L2));
        return Math.hypot(e[0] - (a[0] + t * dx), e[1] - (a[1] + t * dy)) < 0.02;
      });
      if (hit && !junctions.some((k) => Math.hypot(k[0] - e[0], k[1] - e[1]) < 0.02)) junctions.push(e);
    })
  );
  return { prims, bounds: { x0, y0, x1, y1 }, ...(Number.isFinite(viewBounds.x0) ? { viewBounds } : {}), openings: ops.filter((o) => !o.corner), pos, buildingBounds: Number.isFinite(buildingBounds.x0) ? buildingBounds : undefined, bands, junctions, wallT: t2 * 2 };
}

const idNum = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const fmt2 = (v: number) => idNum.format(Math.round(v * 100) / 100);

// ---------- DXF (AutoCAD R12 ASCII) ----------

const LAYER_COLOR: Record<Layer, number> = { TANAH: 94, JALAN: 8, TOPIAN: 5, LISPLANG: 24, AS: 1, DINDING: 7, PINTU: 3, JENDELA: 42, TEKS: 2, KOLOM: 6, PONDASI: 8, DIMENSI: 4, CATATAN: 9, TANGGA: 30, SLOOF: 140, BALOK: 210, RING: 40, AREA: 94, VEGETASI: 82, KENDARAAN: 152, PAGAR: 24, GANTUNG: 200, PIPA: 150, SANITASI: 174, PEIL: 34, FURNITUR: 253, PLINT: 12, ATAP: 22, LISTRIK: 40, KABEL: 50, PLAFON: 9 };

/**
 * Ekspor DXF (dibuka AutoCAD, BricsCAD, LibreCAD, DraftSight). Satuan milimeter.
 * Sumbu Y dibalik (layar ke bawah, CAD ke atas).
 */
export function toDxf(drawings: { floor: number; d: PlanDrawing }[]): string {
  const mm = (v: number) => (Math.round(v * 1000 * 10) / 10).toString();
  const out: string[] = [];
  const g = (code: number | string, val: string | number) => out.push(String(code), String(val));
  g(0, 'SECTION');
  g(2, 'HEADER');
  g(9, '$ACADVER');
  g(1, 'AC1009');
  g(9, '$INSUNITS');
  g(70, 4);
  g(0, 'ENDSEC');
  g(0, 'SECTION');
  g(2, 'TABLES');
  g(0, 'TABLE');
  g(2, 'LAYER');
  // Layer tambahan (TANGGA Tahap 4; SLOOF, BALOK, RING Tahap 5) hanya ditulis bila dipakai, agar DXF denah lama tetap sama.
  const optional: Layer[] = ['TANGGA', 'SLOOF', 'BALOK', 'RING', 'AREA', 'VEGETASI', 'KENDARAAN', 'PAGAR', 'PIPA', 'SANITASI', 'ATAP', 'LISTRIK', 'KABEL', 'PLAFON'];
  const used = new Set(drawings.flatMap(({ d }) => d.prims.map((p) => p.layer)));
  const layers = (Object.keys(LAYER_COLOR) as Layer[]).filter((l) => !optional.includes(l) || used.has(l));
  g(70, layers.length);
  layers.forEach((l) => {
    g(0, 'LAYER');
    g(2, l);
    g(70, 0);
    g(62, LAYER_COLOR[l]);
    g(6, l === 'AS' ? 'CONTINUOUS' : 'CONTINUOUS');
  });
  g(0, 'ENDTAB');
  g(0, 'ENDSEC');
  g(0, 'SECTION');
  g(2, 'ENTITIES');
  let offX = 0;
  for (const { floor, d } of drawings) {
    const dx = offX - d.bounds.x0;
    const X = (x: number) => mm(x + dx);
    const Y = (y: number) => mm(-y);
    for (const p of d.prims) {
      if (p.k === 'L') {
        g(0, 'LINE');
        g(8, p.layer);
        g(10, X(p.x1));
        g(20, Y(p.y1));
        g(30, 0);
        g(11, X(p.x2));
        g(21, Y(p.y2));
        g(31, 0);
      } else if (p.k === 'A') {
        g(0, 'ARC');
        g(8, p.layer);
        g(10, X(p.cx));
        g(20, Y(p.cy));
        g(30, 0);
        g(40, mm(p.r));
        // Layar (y ke bawah) → CAD (y ke atas): sudut dicerminkan dan arahnya dibalik.
        g(50, ((360 - p.a1) % 360 + 360) % 360);
        g(51, ((360 - p.a0) % 360 + 360) % 360);
      } else {
        g(0, 'TEXT');
        g(8, p.layer);
        g(10, X(p.x));
        g(20, Y(p.y));
        g(30, 0);
        g(40, mm(p.h));
        g(1, p.text.replace(/[\r\n]/g, ' '));
        if (p.rot) g(50, ((-p.rot % 360) + 360) % 360);
        g(72, 1);
        g(11, X(p.x));
        g(21, Y(p.y));
        g(31, 0);
      }
    }
    // Judul lantai di bawah gambar.
    g(0, 'TEXT');
    g(8, 'TEKS');
    g(10, X(d.bounds.x0));
    g(20, Y(d.bounds.y1 + 1));
    g(30, 0);
    g(40, mm(0.35));
    g(1, `DENAH LANTAI ${floor}`);
    offX += d.bounds.x1 - d.bounds.x0 + 4;
  }
  g(0, 'ENDSEC');
  g(0, 'EOF');
  return out.join('\r\n') + '\r\n';
}


// ---------- DWG Notulen 01 T4a: penggandaan layout unit ----------

function flipX(p: Prim, axis: number): Prim {
  if (p.k === 'L') return { ...p, x1: r3(2 * axis - p.x1), x2: r3(2 * axis - p.x2) };
  if (p.k === 'A') return { ...p, cx: r3(2 * axis - p.cx), a0: 180 - p.a1, a1: 180 - p.a0 };
  return { ...p, x: r3(2 * axis - p.x) };
}

function shiftX(p: Prim, dx: number): Prim {
  if (p.k === 'L') return { ...p, x1: r3(p.x1 + dx), x2: r3(p.x2 + dx) };
  if (p.k === 'A') return { ...p, cx: r3(p.cx + dx) };
  return { ...p, x: r3(p.x + dx) };
}

/** Jumlah unit layout (>=1). */
export function unitCountOf(site: Pick<RabSiteModel, 'unit_layout'>): number {
  const n = Math.round(Number(site.unit_layout?.count));
  return Number.isFinite(n) && n > 1 ? Math.min(n, 12) : 1;
}

/**
 * Salinan layout unit ke-2, ke-3, ... berjajar ke kanan (dinding pemisah dipakai bersama). Mode MIRROR mencerminkan
 * tiap unit genap terhadap sisi kanan unit sebelumnya. Mengembalikan primitif tambahan + batas yang sudah diperlebar.
 */
export function unitCopyPrims(
  prims: Prim[],
  bounds: { x0: number; y0: number; x1: number; y1: number },
  layout: RabSiteModel['unit_layout']
): { prims: Prim[]; bounds: { x0: number; y0: number; x1: number; y1: number } } {
  const count = unitCountOf({ unit_layout: layout });
  if (count <= 1) return { prims: [], bounds };
  const W = bounds.x1 - bounds.x0;
  const out: Prim[] = [];
  const detached = new Set(layout?.detached || []);
  for (let k = 1; k < count; k++) {
    if (detached.has(k)) continue; // Update 10 Des: unit berbeda digambar dari ruangannya sendiri
    const mirror = layout!.mode === 'MIRROR' && k % 2 === 1;
    for (const p of prims) {
      if (mirror) out.push(shiftX(flipX(p, bounds.x0 + W / 2), k * W));
      else out.push(shiftX(p, k * W));
    }
  }
  // Notulen 02 (Tipe Unit): nama tiap unit di atas denahnya bila unit > 1.
  const labelY = bounds.y0 - 0.7;
  for (let k = 0; k < count; k++) {
    out.push({ k: 'T', layer: 'TEKS', x: bounds.x0 + k * W + W / 2, y: labelY, h: 0.3, text: unitNameOf(layout, k) });
  }
  return { prims: out, bounds: { ...bounds, y0: Math.min(bounds.y0, labelY - 0.4), x1: bounds.x1 + (count - 1) * W } };
}

/**
 * Update 10 Des: salinan unit dari denah unit asli saja (ruangan unit berbeda tidak ikut disalin).
 * `dr` = hasil drawFloor(site, floor); tanpa unit berbeda dipakai langsung (sama seperti sebelumnya).
 */
export function unitCopiesFor(site: RabSiteModel, floor: number, dr: ReturnType<typeof drawFloor>) {
  const ps = parentUnitSite(site);
  const dp = ps === site ? dr : drawFloor(ps, floor);
  return unitCopyPrims(dp.prims.filter((q) => !EXTERIOR_LAYERS.includes(q.layer)), dp.buildingBounds ?? dp.bounds, site.unit_layout);
}

/** Notulen 02: nama unit ke-k (0-based); kosong = "Unit k+1". */
export function unitNameOf(layout: RabSiteModel['unit_layout'], k: number): string {
  const n = layout?.names?.[k]?.trim();
  return n || `Unit ${k + 1}`;
}

/** Revisi 14 Des: ruangan & sisi pemilik segmen dinding (utamakan ruangan terpilih). */
export function roomSideAtSegment(
  site: RabSiteModel,
  floor: number,
  seg: { o: LineO; c: number; a: number; b: number; ang?: number },
  preferRoomId?: string | null,
  pos = layoutSite(site),
): { room: RabRoom; side: number } | null {
  const k = lineKey(seg.o, seg.c, seg.ang ?? (seg.o === 'V' ? 90 : 0));
  const mid = (seg.a + seg.b) / 2;
  const hits: { room: RabRoom; side: number }[] = [];
  for (const r of site.rooms) {
    if (floorKey(r) !== floor) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    for (const e of roomEdges(r, rc)) {
      if (lineKey(e.o, e.c, e.ang) !== k) continue;
      if (mid > e.a - EPS && mid < e.b + EPS) hits.push({ room: r, side: e.side });
    }
  }
  return hits.find((h) => h.room.id === preferRoomId) || hits[0] || null;
}
