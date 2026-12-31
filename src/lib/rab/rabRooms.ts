/**
 * RaB.Ku Tahap 2: Ruangan & Ukuran → volume otomatis.
 *
 * Aturan hitung (keputusan brainstorm 5 Des 2026):
 * - Lantai & plafon = P × L per ruangan.
 * - Bata: dinding yang dipakai berdua dihitung sekali menurut denah (rabWallShare); ruangan tanpa posisi memakai
 *   jenis sisi: Luar ×1, Dempet ruang ×0,5, Dempet tetangga ×1.
 * - Plester / acian / cat: muka dalam tiap sisi ×1, sisi Luar tambah muka luar (×2 total).
 * - Bukaan (pintu/jendela) dikurangi bila pengaturan RAB "kurangi bukaan" aktif:
 *   bata ×1 luas bukaan, plester/acian/cat ×2 muka.
 * - Semua dikali jumlah unit kembar (tipe unit × jumlah).
 */
import { plotsTotal } from './rabPlot';
import { faceFactor, wallShare } from './rabWallShare';
import { headQty } from './rabOpenHead';
import { wallShapeArea, wallShapeOf } from './rabWallShape';
import { holeArea } from './rabOpeningSize';
import { sharedHoleArea } from './rabWindowGroup';
import type { RabFreeWall, RabOpeningType, RabRoom, RabSiteModel, RabUnitType, RabWorkItem, WallSide } from '@/types/rab';
import { normalizeWorkName } from './rabCalc';
import { paintStepOf } from './rabPaintCoats';
import { hasPoly, localPoly, polySideLen, roomArea } from './rabGeom';
import { hasRadius, roomFillets } from './rabRadius';
import { extraWallQty } from './rabExtraWall';
import { waterproofExplain, waterproofSummary, WP_TYPE_LABEL, type WpType } from './rabWaterproof';
import { floorOf } from './rabSheet';
import { tiledAreas, tileRoomFilter } from './rabFloorTile';
import { areaSize, groundAreaTotal } from './rabExterior';
import { overlayDeduction, roomVoidArea } from './rabRoomExtras';
import { hasPeil, peilWallExtra, slopeFactor } from './rabPeil';
import { parentUnitSite, rabUnitMultiplier } from './rabUnitRab';
import { columnFaceExtra, outerSlabExtra, structKindOf, structQtyForUnit, structureSummary, type StructKind } from './rabStructure';
import { calcView } from './rabAreaRoom';
import { plintRoom, plintSummary } from './rabPlint';
import { isRooftopRoom } from './rabRooftopIds';
import { archFieldArea } from './rabArch';
import { partsText, partsVolume } from './rabFoldParts';
import { rosterWallArea } from './rabRoster';
import { cornerGlassArea } from './rabCornerGlass';
import { gateOnOpenSide, layoutSite, roomPolyOf, sunkHoleArea } from './rabPlan';
import { areaPoly } from './rabAreaStruct';
import type { Pt } from './rabGeom';
import { isGrossDims, wallTOf } from './rabWallDefaults';

export type QtyKind = 'LANTAI' | 'PLAFON' | 'BATA' | 'PLESTER' | 'ACI' | 'CAT' | 'KELILING' | 'PINTU' | 'JENDELA';

export const QTY_LABEL: Record<QtyKind, string> = {
  LANTAI: 'Luas lantai',
  PLAFON: 'Luas plafon',
  BATA: 'Pasangan dinding',
  PLESTER: 'Plesteran',
  ACI: 'Acian',
  CAT: 'Cat dinding',
  KELILING: 'Keliling dinding',
  PINTU: 'Jumlah pintu',
  JENDELA: 'Jumlah jendela',
};

export const QTY_UNIT: Record<QtyKind, string> = {
  LANTAI: 'm²',
  PLAFON: 'm²',
  BATA: 'm²',
  PLESTER: 'm²',
  ACI: 'm²',
  CAT: 'm²',
  KELILING: "m'",
  PINTU: 'bh',
  JENDELA: 'bh',
};

export const SIDE_LABEL: Record<WallSide, string> = {
  LUAR: 'Luar',
  DEMPET_RUANG: 'Dempet ruang',
  DEMPET_TETANGGA: 'Dempet tetangga',
  TERBUKA: 'Tanpa dinding (menyatu)',
};

export const SIDE_NAMES = ['Depan', 'Kanan', 'Belakang', 'Kiri'] as const;

/** Jenis sisi bawaan ruangan baru; diubah per sisi di Penempatan Dinding. */
export const NEW_ROOM_SIDES: RabRoom['sides'] = ['LUAR', 'DEMPET_RUANG', 'DEMPET_RUANG', 'DEMPET_RUANG'];

export function emptySite(): RabSiteModel {
  return {
    dak_lantai: true,
    rooms: [],
    walls: [],
    unit_types: [],
    deduct_openings: false,
    door_w: 1,
    door_h: 2.5,
    window_w: 1,
    window_h: 1.2,
    opening_types: [
      { id: 'P1', code: 'P1', kind: 'PINTU', name: 'Pintu utama', width: 1, height: 2.5 },
      { id: 'P2', code: 'P2', kind: 'PINTU', name: 'Pintu kamar', width: 0.9, height: 2.2 },
      { id: 'P3', code: 'P3', kind: 'PINTU', name: 'Pintu kamar mandi', width: 0.8, height: 2.1 },
      { id: 'J1', code: 'J1', kind: 'JENDELA', name: 'Jendela', width: 1.2, height: 1.2 },
      { id: 'BV1', code: 'BV1', kind: 'JENDELA', name: 'Bouvenlight', width: 0.6, height: 0.4 },
    ],
  };
}

/** Bentuk teks ringkas ukuran ruangan, mis. "4 × 3 × 3 m". */
export function sizeText(r: Pick<RabRoom, 'length' | 'width' | 'height'>): string {
  return `${fmt(Number(r.length) || 0)} × ${fmt(Number(r.width) || 0)} × ${fmt(Number(r.height) || 0)} m`;
}

/** Tipe bukaan RAB; data lama tanpa daftar → P1 & J1 dari ukuran bawaan. */
export function openingTypes(site: RabSiteModel): RabOpeningType[] {
  if (site.opening_types && site.opening_types.length) return site.opening_types;
  return [
    { id: 'P1', code: 'P1', kind: 'PINTU', name: 'Pintu', width: Number(site.door_w) || 1, height: Number(site.door_h) || 2.5 },
    { id: 'J1', code: 'J1', kind: 'JENDELA', name: 'Jendela', width: Number(site.window_w) || 1, height: Number(site.window_h) || 1.2 },
  ];
}

/** Bukaan sebuah ruangan sebagai daftar (tipe, jumlah). */
export function roomOpenings(room: RabRoom, site: RabSiteModel): { type: RabOpeningType; count: number }[] {
  const types = openingTypes(site);
  const byId = new Map(types.map((t) => [t.id, t]));
  if (room.openings) return room.openings.map((o) => ({ type: byId.get(o.type_id)!, count: Number(o.count) || 0 })).filter((o) => o.type && o.count > 0);
  const p = types.find((t) => t.kind === 'PINTU' && !t.garage);
  const j = types.find((t) => t.kind === 'JENDELA');
  const out: { type: RabOpeningType; count: number }[] = [];
  if (p && room.doors > 0) out.push({ type: p, count: Number(room.doors) });
  if (j && room.windows > 0) out.push({ type: j, count: Number(room.windows) });
  return out;
}

/** Bukaan yang memotong dinding: pagar di sisi tanpa dinding tidak memotong apa pun. */
export function wallOpenings(room: RabRoom, site: RabSiteModel): { type: RabOpeningType; count: number }[] {
  if (!room.openings) return roomOpenings(room, site);
  return roomOpenings({ ...room, openings: room.openings.filter((o) => !gateOnOpenSide(site, room, o)) }, site);
}

const n = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

export function unitCount(types: RabUnitType[], id: string | null): number {
  if (!id) return 1;
  const t = types.find((u) => u.id === id);
  return t ? Math.max(0, Math.round(n(t.count))) : 1;
}

/** Panjang sisi ke-i: depan/belakang = lebar, kanan/kiri = panjang. */
export function sideLen(room: RabRoom, i: number): number {
  if (hasPoly(room)) return polySideLen(room, i);
  return i % 2 === 0 ? n(room.width) : n(room.length);
}

/** Gabungkan rentang [a, b] yang saling beririsan atau bersentuhan. */
export function mergeIntervals(list: [number, number][]): [number, number][] {
  const s = list.filter(([a, b]) => b - a > 1e-6).sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  for (const [a, b] of s) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export function subtractIntervals(list: [number, number][], holes: [number, number][]): [number, number][] {
  let cur = list;
  for (const [ha, hb] of holes) {
    const next: [number, number][] = [];
    for (const [a, b] of cur) {
      if (hb <= a || ha >= b) next.push([a, b]);
      else {
        if (ha > a) next.push([a, ha]);
        if (hb < b) next.push([hb, b]);
      }
    }
    cur = next;
  }
  return cur;
}

/** Rentang terbuka (relatif 0..len) pada sisi ke-i ruangan (mendukung full TERBUKA maupun open_segments per intersection). */
export function roomOpenIntervals(room: RabRoom, side: number, len = sideLen(room, side)): [number, number][] {
  if (len <= 0) return [];
  if (room.sides[side] === 'TERBUKA') return [[0, len]];
  const raw = room.open_segments?.[side];
  if (!raw || !raw.length) return [];
  const clamped: [number, number][] = raw
    .map(([a, b]) => [Math.max(0, Math.min(len, Number(a) || 0)), Math.max(0, Math.min(len, Number(b) || 0))] as [number, number])
    .filter(([a, b]) => b - a > 1e-4);
  return mergeIntervals(clamped);
}

/** Panjang dinding aktif (tertutup) pada sisi ke-i setelah dikurangi segmen terbuka. */
export function roomClosedLength(room: RabRoom, side: number, len = sideLen(room, side)): number {
  const open = roomOpenIntervals(room, side, len).reduce((s, [a, b]) => s + (b - a), 0);
  return Math.max(0, len - open);
}

const BATA_FACTOR: Record<WallSide, number> = { LUAR: 1, DEMPET_RUANG: 0.5, DEMPET_TETANGGA: 1, TERBUKA: 0 };
const FACE_FACTOR: Record<WallSide, number> = { LUAR: 2, DEMPET_RUANG: 1, DEMPET_TETANGGA: 1, TERBUKA: 0 };

/** Bagian bata sisi ke-i: menurut denah bila ruangan berposisi, selain itu menurut jenis sisi. */
const bataFactor = (room: RabRoom, side: number, site: RabSiteModel) => (room.sides[side] === 'TERBUKA' ? 0 : wallShare(site, room, side) ?? BATA_FACTOR[room.sides[side]]);

/** DWG Notulen 01 T1: ketebalan dinding jadi (m) untuk ukuran gross. */
export function wallThickness(site: Pick<RabSiteModel, 'wall_t'>): number {
  return wallTOf(site);
}

/** Ukuran dalam (inner) ruangan kotak bila ukuran gross aktif: (P − 2t) × (L − 2t). Ruangan poligon bebas tidak diubah. */
export function innerArea(room: RabRoom, site: Pick<RabSiteModel, 'gross_dims' | 'wall_t'>): number {
  if (!isGrossDims(site) || hasPoly(room)) return roomArea(room);
  const t = wallThickness(site);
  return Math.max(0, n(room.length) - 2 * t) * Math.max(0, n(room.width) - 2 * t);
}

/** Kuantitas satu ruangan untuk SATU unit (belum dikali jumlah unit). */
export function roomQty(room: RabRoom, site: RabSiteModel): Record<QtyKind, number> {
  const h = n(room.height);
  // DWG Notulen 01 T3: lantai/plafon dikurangi luas objek yang menimpanya (ruangan lebih kecil). Tangga tidak mengurangi (Notulen 02 E).
  let area = Math.max(0, innerArea(room, site) - overlayDeduction(site, room));
  let bata = 0;
  let faces = 0;
  let keliling = 0;
  room.sides.forEach((_, i) => {
    const side = i as number;
    const effLen = roomClosedLength(room, side);
    // Revisi 15 Des: tinggi per sisi (rooftop); kosong = tinggi ruangan.
    const hs = room.side_h?.[side] != null && Number(room.side_h[side]) >= 0 ? Number(room.side_h[side]) : h;
    // Update 22 Des malam: dinding yang diubah bentuknya di 3D memakai luas bentuknya.
    const shape = wallShapeOf(room, side);
    const wallA = shape && effLen > 0 ? wallShapeArea(shape, sideLen(room, side), hs, roomOpenIntervals(room, side)) : effLen * hs;
    bata += wallA * bataFactor(room, side, site);
    faces += wallA * faceFactor(site, room, side);
    keliling += effLen;
  });
  // Revisi 14 Des: radius sudut → keliling/dinding berubah (busur menggantikan potongan dua sisi).
  let rArea = 0;
  if (hasRadius(room)) {
    const fl = roomFillets(room, localPoly(room));
    const N = room.sides.length;
    for (const f of fl) {
      bata += f.dPerim * h * (bataFactor(room, (f.idx - 1 + N) % N, site) + bataFactor(room, f.idx % N, site)) / 2;
      faces += f.dPerim * h * (faceFactor(site, room, (f.idx - 1 + N) % N) + faceFactor(site, room, f.idx % N)) / 2;
      keliling += f.dPerim;
      rArea += f.dArea;
    }
    area = Math.max(0, area + rArea);
  }
  // Revisi 14 Des: Dinding Tambahan (lanjutan sisi, dak tidak bertambah).
  if (room.extra_walls?.length) {
    const xw = extraWallQty(room);
    bata += xw.bata;
    faces += xw.face;
  }
  // Notulen 02 revisi 4: ruangan lebih rendah → dinding turun sampai lantainya (rata-rata dua ujung tiap sisi).
  if (hasPeil(room)) {
    const ex = peilWallExtra(room, (i) => roomClosedLength(room, i), (i) => bataFactor(room, i, site));
    bata += ex.bata;
    faces += ex.face;
  }
  const ops = roomOpenings(room, site);
  const opening = site.deduct_openings ? wallOpenings(room, site).reduce((a, o) => a + o.count * holeArea(o.type), 0) - sharedHoleArea(room, site) + rosterWallArea(room) + cornerGlassArea(room) + sunkHoleArea(site, room) : 0;
  // Bukaan tanpa pintu yang diberi tinggi: pasangan & muka dinding di atas balok gantungnya.
  const above = headQty(site, room.id);
  const bataNet = Math.max(0, bata - opening) + above.bata;
  const faceNet = Math.max(0, faces - opening * 2) + above.face;
  // Revisi 14 Des: Rooftop — lantai dikurangi void (kuda-kuda, manhole), tanpa plafon.
  const roof = isRooftopRoom(site, room);
  // Revisi 15 Des: luas lantai = luas dikurangi void (semua ruangan). Rooftop = Dak (bukan pasangan lantai) → lantai 0.
  const floorNet = Math.max(0, area - roomVoidArea(room));
  return {
    // Lantai miring (garasi): luas finishing = panjang miring × lebar.
    LANTAI: roof ? 0 : hasPeil(room) ? floorNet * slopeFactor(room) : floorNet,
    PLAFON: roof ? 0 : area,
    BATA: bataNet,
    PLESTER: faceNet,
    ACI: faceNet,
    CAT: faceNet,
    KELILING: keliling,
    PINTU: ops.filter((o) => o.type.kind === 'PINTU').reduce((a, o) => a + o.count, 0),
    JENDELA: ops.filter((o) => o.type.kind === 'JENDELA').reduce((a, o) => a + o.count, 0),
  };
}

export function freeWallQty(w: RabFreeWall): Partial<Record<QtyKind, number>> {
  const a = n(w.length) * n(w.height);
  const aB = a * (w.calc_share ?? 1);
  const k = w.calc_face ?? FACE_FACTOR[w.side];
  if (w.calc_deduct == null && w.calc_extra == null) return { BATA: aB, PLESTER: a * k, ACI: a * k, CAT: a * k };
  // Revisi 10 Des malam: dinding sisi Area — tambahan beda peil & potongan bukaan (lubang memotong semua muka dindingnya).
  const d = n(w.calc_deduct);
  const bata = Math.max(0, aB + (w.calc_extra?.bata || 0) - d);
  const face = Math.max(0, (a + (w.calc_extra?.face || 0)) * k - d * (w.side === 'DEMPET_TETANGGA' ? 1 : w.calc_face != null ? 2 : FACE_FACTOR[w.side]));
  return { BATA: bata, PLESTER: face, ACI: face, CAT: face };
}

/** Tebak jenis kuantitas dari uraian. null = tidak dihitung otomatis. */
export function qtyKindOf(workName: string): QtyKind | null {
  const t = ` ${normalizeWorkName(workName)} `;
  if (/ (bongkar|bongkaran) /.test(t)) return null;
  if (/ plafon| plafond| gypsum| langit langit/.test(t)) return 'PLAFON';
  // Update 22 Des: pengamplasan dinding & cat alkali = luas muka yang sama dengan cat dinding.
  if (paintStepOf(workName) === 'AMPLAS') return 'CAT';
  if (/ plester| plesteran/.test(t)) return 'PLESTER';
  if (/ acian | aci /.test(t)) return 'ACI';
  if (/ (cat|pengecatan|pengecetan) /.test(t)) return / (kusen|pintu|jendela|besi|kayu|pagar|plafon|lantai|genteng|atap|railing)/.test(t) ? null : 'CAT';
  if (/ (bata|batu bata|hebel|bata ringan|batako|bataco|celcon)/.test(t) && / (pasang|pasangan|dinding|tembok)/.test(t)) return 'BATA';
  if (/ dinding (bata|hebel|batako)/.test(t)) return 'BATA';
  if (/ plint| list lantai/.test(t)) return 'KELILING';
  if (/ (keramik|granit|homogenous|vinyl|parket|teraso)/.test(t) || / (marmer|tegel|batu alam) lantai/.test(t)) return / dinding/.test(t) ? null : 'LANTAI';
  if (/ (screed|rabat|urug pasir bawah lantai|lantai kerja)/.test(t)) return 'LANTAI';
  if (/ (daun pintu|kusen pintu|pintu)/.test(t)) return / jendela/.test(t) ? null : 'PINTU';
  if (/ (daun jendela|kusen jendela|jendela)/.test(t)) return 'JENDELA';
  return null;
}

/** Satuan item cocok dengan satuan kuantitas? (m2 untuk luas, m' untuk panjang, bh/unit untuk jumlah). */
export function unitMatches(itemUnit: string, kind: QtyKind): boolean {
  const u = normalizeWorkName(itemUnit).replace(/\s/g, '');
  const want = QTY_UNIT[kind];
  if (want === 'm²') return ['m2', 'm²', 'meterpersegi'].includes(u);
  if (want === "m'") return ['m', 'm1', 'mlari', 'meter', 'ml'].includes(u) || itemUnit.trim() === "m'";
  return ['bh', 'buah', 'unit', 'set', 'pcs', 'titik', 'u'].includes(u);
}

export interface AutoVolume {
  kind: QtyKind | StructKind;
  value: number;
  /** Rincian untuk tooltip, mis. "K.Tidur 1: 12 + Ruang Tamu: 15". */
  explain: string;
  rooms: string[];
}

/**
 * Pilih ruangan untuk satu baris: nama ruangan yang disebut di uraian, kalau tidak ada di judul
 * Sub-bagian/Bagian (renovasi per ruangan), lalu filter lantai ("lt.2"). Tanpa penyebutan → semua.
 */
function pickRooms<T extends { name: string; floor: number | null }>(list: T[], text: string, heading: string): T[] {
  const has = (hay: string, name: string) => {
    const nm = normalizeWorkName(name);
    return nm.length >= 3 && ` ${normalizeWorkName(hay)} `.includes(` ${nm} `);
  };
  let picked = list.filter((r) => has(text, r.name));
  if (!picked.length) picked = list.filter((r) => has(heading, r.name));
  const fl = floorOf(text) ?? floorOf(heading);
  if (!picked.length) picked = fl != null ? list.filter((r) => (r.floor ?? 1) === fl) : list;
  else if (fl != null) picked = picked.filter((r) => (r.floor ?? 1) === fl);
  return picked;
}

/**
 * DWG Notulen 01 T2: rumus eksplisit volume dinding satu ruangan, mis.
 * "Ruang 1: (18 m × 3,2 m) − Pintu 1,89 m² − Jendela 2,4 m² = 53,31 m²". Null bila bukan jenis dinding.
 */
function wallFormulaPart(r: RabRoom, site: RabSiteModel, kind: QtyKind, value: number): string | null {
  if (kind !== 'BATA' && kind !== 'PLESTER' && kind !== 'ACI' && kind !== 'CAT') return null;
  let lenF = 0;
  r.sides.forEach((_, i) => (lenF += roomClosedLength(r, i) * (kind === 'BATA' ? bataFactor(r, i, site) : faceFactor(site, r, i))));
  const h = n(r.height);
  let txt = `${r.name}: (${fmt(r2(lenF))} m${kind === 'BATA' ? ' dinding efektif' : ' muka dinding'} × ${fmt(h)} m)`;
  if (site.deduct_openings) {
    const mult = kind === 'BATA' ? 1 : 2;
    const ops = wallOpenings(r, site);
    for (const k of ['PINTU', 'JENDELA'] as const) {
      const a = (ops.filter((o) => o.type.kind === k).reduce((acc, o) => acc + o.count * holeArea(o.type), 0) - (k === 'JENDELA' ? sharedHoleArea(r, site) : 0) + sunkHoleArea(site, r, k)) * mult;
      if (a > 0) txt += ` − ${k === 'PINTU' ? 'Pintu' : 'Jendela'} ${fmt(r2(a))} m²`;
    }
    const ra = rosterWallArea(r) * mult;
    if (ra > 0) txt += ` − Roster ${fmt(r2(ra))} m²`;
    const ga = cornerGlassArea(r) * mult;
    if (ga > 0) txt += ` − Kaca sudut ${fmt(r2(ga))} m²`;
  }
  const hq = headQty(site, r.id);
  const up = kind === 'BATA' ? hq.bata : hq.face;
  if (up > 0) txt += ` + atas bukaan tanpa pintu ${fmt(r2(up))} m²`;
  // Dinding Tambahan sudah termasuk; ditulis supaya terbaca di uraian.
  const xw = r.extra_walls?.length ? extraWallQty(r) : null;
  const xv = xw ? (kind === 'BATA' ? xw.bata : xw.face) : 0;
  if (xv > 0) txt += ` + dinding tambahan ${fmt(r2(xv))} m²`;
  return `${txt} = ${fmt(value)} m²`;
}

/**
 * Volume ⚡ dari denah. Update 10 Des: unit duplikat ber-RAB menambah (m − 1) × volume unit asli.
 * Tanpa duplikat ber-RAB hasilnya sama persis dengan autoVolumeFor1.
 */
export function autoVolumeFor(item: Pick<RabWorkItem, 'work_name' | 'unit' | 'detail' | 'unit_conv'>, heading: string, site: RabSiteModel | undefined): AutoVolume | null {
  if (item.unit_conv) return null; // satuannya diganti: volumenya hasil konversi, bukan hitungan ruangan
  const a = autoVolumeUnits(item, heading, site);
  // Baris gaya RAB lama: pecahan kuda-kuda & parapet (rincian) ikut dijumlahkan.
  const more = partsVolume(item.detail);
  return a && more > 0 ? { ...a, value: r2(a.value + more), explain: `${a.explain}${partsText(item.detail)}` } : a;
}

function autoVolumeUnits(item: Pick<RabWorkItem, 'work_name' | 'unit'>, heading: string, site: RabSiteModel | undefined): AutoVolume | null {
  const a = autoVolumeFor1(item, heading, site);
  const m = rabUnitMultiplier(site);
  if (!site || m === 1) return a;
  const pa = autoVolumeFor1(item, heading, parentUnitSite(site));
  if (!pa || !(pa.value > 0)) return a;
  const extra = (m - 1) * pa.value;
  const base = a ? a.value : 0;
  return {
    kind: (a ?? pa).kind,
    value: r2(base + extra),
    explain: `${(a ?? pa).explain} + ${m - 1} unit duplikat × ${fmt(pa.value)} = ${fmt(r2(base + extra))}`,
    rooms: (a ?? pa).rooms,
  };
}

function plintVolume(item: Pick<RabWorkItem, 'work_name' | 'unit'>, heading: string, site: RabSiteModel): AutoVolume | null {
  const cand = site.rooms.filter(plintRoom);
  const nm = (hay: string, name: string) => {
    const x = normalizeWorkName(name);
    return x.length >= 3 && ` ${normalizeWorkName(hay)} `.includes(` ${x} `);
  };
  const named = cand.some((r) => nm(item.work_name, r.name) || nm(heading, r.name));
  const picked = named ? pickRooms(cand, item.work_name, heading) : [];
  const fl = floorOf(item.work_name) ?? floorOf(heading);
  const sum = plintSummary(site, { floor: fl, roomIds: named ? new Set(picked.map((r) => r.id)) : null });
  if (!(sum.total > 0)) return null;
  const parts: string[] = [];
  for (const r of cand) {
    const v = sum.byRoom.get(r.id);
    if (v && v > 0) parts.push(`${r.name}: ${fmt(v)}`);
  }
  if (sum.stair > 0) parts.push(`tangga: ${fmt(sum.stair)}`);
  if (sum.manual > 0) parts.push(`manual: ${fmt(sum.manual)}`);
  return {
    kind: 'KELILING',
    value: r2(sum.total),
    explain: `Plint = muka dalam dinding − lebar pintu (tanpa KM/WC) + parapet Sisi Terbuka + tangga (injakan + optrede di sisi dinding) = ${parts.join(' + ')} = ${fmt(sum.total)} m'`,
    rooms: named ? picked.map((r) => r.name) : [],
  };
}

/** Volume ⚡ untuk denah apa adanya (tanpa pengali unit duplikat). */
export function autoVolumeFor1(item: Pick<RabWorkItem, 'work_name' | 'unit'>, heading: string, site: RabSiteModel | undefined): AutoVolume | null {
  if (!site || (!site.rooms.length && !site.walls.length)) return null;
  // Revisi 14 Des: plint memakai rumus baru (muka dalam − pintu, tanpa KM/WC, + parapet Sisi Terbuka + tangga + manual).
  if (/\bplint\b/.test(normalizeWorkName(item.work_name)) && unitMatches(item.unit || '', 'KELILING')) return plintVolume(item, heading, site);
  // Revisi 14 Des (Fariz 15 Des): waterproofing 2 jenis — cat eksterior (dinding luar selain fasad) & 2 komponen (dak, sudut dak, dinding 50–100 cm).
  {
    const t = ` ${normalizeWorkName(item.work_name)} `;
    if (/ water ?proof| waterproofing| kedap air/.test(t) && unitMatches(item.unit || '', 'LANTAI')) {
      const w = waterproofSummary(site);
      const type: WpType = / (cat|eksterior|exterior|mowilex|dinding luar)/.test(t) && !/ (2 komponen|dua komponen|sika|dak|lantai|kamar mandi)/.test(t) ? 'CAT' : 'SIKA';
      const v = type === 'CAT' ? w.cat : w.sika;
      if (!(v > 0)) return null;
      return { kind: 'LANTAI', value: r2(v), explain: `${WP_TYPE_LABEL[type]}: ${waterproofExplain(w, type)}`, rooms: [] };
    }
  }
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const sk = site.rooms.length ? structKindOf(item.work_name) : null;
  if (sk) {
    const fl = floorOf(item.work_name) ?? floorOf(heading);
    const sum = structureSummary(site, fl);
    const v = structQtyForUnit(sum.qty[sk], item.unit || '');
    if (v == null || v <= 0) return null;
    const STRUCT_LABEL: Record<StructKind, string> = {
      FOOTPLAT: 'Cakar ayam',
      KOLOM: 'Kolom induk',
      KOLOM_PRAKTIS: 'Kolom praktis',
      SLOOF: 'Sloof',
      RING_BALOK: 'Ring balok',
      DAK: 'Dak beton',
    };
    const n = sum.qty[sk].n;
    return {
      kind: sk,
      value: r2(v),
      explain:
        `${STRUCT_LABEL[sk]} dari denah${fl != null ? ` lantai ${fl}` : ''}${n != null ? `: ${n} titik` : ''} = ${fmt(v)} ${item.unit}` +
        (sk === 'KOLOM_PRAKTIS' && sum.kp_off > 0 ? ` *) ${sum.kp_off} kolom praktis otomatis di tengah dinding tidak dihitung (dimatikan; aktifkan di tab Struktur).` : ''),
      rooms: [],
    };
  }
  const kind = qtyKindOf(item.work_name);
  if (!kind || !unitMatches(item.unit || '', kind)) return null;
  // Batch 22: baris keramik berukuran hanya menghitung ruangan yang memakai ukuran itu.
  const sized = kind === 'LANTAI' ? tileRoomFilter(site, item.work_name) : null;
  // 29 Des: Area berkeramik sendiri ikut dihitung di baris keramik berukuran.
  const picked = pickRooms(sized ? [...site.rooms, ...tiledAreas(site)] : site.rooms, item.work_name, heading);
  // Baris yang menyebut nama ruangan ("keramik 30x30 kamar mandi") tetap milik ruangan itu.
  const byName = picked.some((r) => ` ${normalizeWorkName(item.work_name)} `.includes(` ${normalizeWorkName(r.name)} `));
  const tileOk = byName ? null : sized;
  const rooms = tileOk ? picked.filter(tileOk) : picked;
  if (tileOk && picked.length && !rooms.length) return { kind, value: 0, explain: 'Tidak ada ruangan yang memakai keramik ukuran ini', rooms: [] };
  const wallKinds: QtyKind[] = ['BATA', 'PLESTER', 'ACI', 'CAT'];
  const walls = wallKinds.includes(kind) ? pickRooms(site.walls, item.work_name, heading) : [];
  if (!rooms.length && !walls.length && !(kind === 'PINTU' || kind === 'JENDELA')) return null;
  const parts: string[] = [];
  let total = 0;
  for (const r of rooms) {
    const cnt = unitCount(site.unit_types, r.unit_type_id);
    const v = roomQty(r, site)[kind] * cnt;
    if (v <= 0) continue;
    total += v;
    parts.push(wallFormulaPart(r, site, kind, v / cnt) ? `${wallFormulaPart(r, site, kind, v / cnt)}${cnt !== 1 ? ` ×${cnt}` : ''}` : `${r.name}: ${fmt(v / cnt)}${cnt !== 1 ? ` ×${cnt}` : ''}`);
  }
  for (const w of walls) {
    const cnt = unitCount(site.unit_types, w.unit_type_id);
    const v = (freeWallQty(w)[kind] || 0) * cnt;
    if (v <= 0) continue;
    total += v;
    parts.push(`${w.name}: ${fmt(v / cnt)}${cnt !== 1 ? ` ×${cnt}` : ''}`);
  }
  // Revisi 15 Des: sisi kolom timbul dari dinding (hanya bila item mencakup seluruh ruangan bangunan).
  if ((kind === 'PLESTER' || kind === 'ACI' || kind === 'CAT') && rooms.length && rooms.length === site.rooms.length) {
    const cf = columnFaceExtra(site);
    if (cf > 0) {
      total += cf;
      parts.push(`Sisi kolom timbul: ${fmt(cf)}`);
    }
  }
  // Bidang ornamen arch punya baris cat sendiri; amplas & alkalinya tetap di baris dinding.
  if (kind === 'CAT' && paintStepOf(item.work_name) === 'CAT' && total > 0) {
    const cut = Math.min(total, rooms.reduce((a, r) => a + archFieldArea(r) * unitCount(site.unit_types, r.unit_type_id), 0));
    if (cut > 0.005) {
      total -= cut;
      parts.push(`(−${fmt(cut)} bidang ornamen arch, sudah di Cat bidang ornamen arch)`);
    }
  }
  // Batch 19: muka luar yang sudah punya baris "Cat waterproofing eksterior" tidak dicat dua kali.
  if (kind === 'CAT' && !site.wp_paint_both && paintStepOf(item.work_name) === 'CAT' && total > 0) {
    const wo = waterproofSummary(site).wallOut;
    const cut = Math.min(total, rooms.reduce((a, r) => a + (wo.get(r.id) || 0), 0));
    if (cut > 0.005) {
      total -= cut;
      parts.push(`(−${fmt(cut)} muka luar, sudah di Cat waterproofing eksterior)`);
    }
  }
  // Revisi 10 Des malam: pintu/jendela di Area ikut dihitung.
  const areaOps = kind === 'PINTU' || kind === 'JENDELA' ? pickRooms(site.calc_area_rooms || [], item.work_name, heading) : [];
  for (const r of areaOps) {
    const cnt = unitCount(site.unit_types, r.unit_type_id);
    const v1 = roomOpenings(r, site).filter((o) => o.type.kind === kind).reduce((a, o) => a + o.count, 0);
    if (v1 <= 0) continue;
    total += v1 * cnt;
    parts.push(`${r.name}: ${fmt(v1)}${cnt !== 1 ? ` ×${cnt}` : ''}`);
  }
  if (total <= 0) return null;
  const step = kind === 'CAT' ? paintStepOf(item.work_name) : null;
  const label = step === 'AMPLAS' ? 'Pengamplasan dinding' : step === 'ALKALI' ? 'Cat alkali' : QTY_LABEL[kind];
  return { kind, value: r2(total), explain: `${label} = ${parts.join(' + ')}`, rooms: rooms.map((r) => r.name) };
}

// Pemformat dibuat sekali: toLocaleString membuatnya lagi di setiap angka, dan denah memanggil ini ribuan kali.
const idNum = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
export function fmt(v: number): string {
  return idNum.format(r2(v));
}

/** Mode volume efektif: data lama tanpa volume_mode dianggap MANUAL bila volume sudah diisi (>1). */
export function volumeModeOf(item: Pick<RabWorkItem, 'volume_mode' | 'volume'>): 'AUTO' | 'MANUAL' {
  if (item.volume_mode) return item.volume_mode;
  return Number(item.volume) > 1 ? 'MANUAL' : 'AUTO';
}

/** Volume manual menyimpang jauh (>20%) dari hitungan ruangan → tandai kuning. */
export function isFarOff(manual: number, auto: number): boolean {
  if (auto <= 0) return false;
  return Math.abs(manual - auto) / auto > 0.2;
}

/** Ringkasan seluruh bangunan (dikali jumlah unit) untuk panel Ruangan. */
export function siteSummary(site: RabSiteModel): Record<QtyKind, number> {
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  const out = { LANTAI: 0, PLAFON: 0, BATA: 0, PLESTER: 0, ACI: 0, CAT: 0, KELILING: 0, PINTU: 0, JENDELA: 0 } as Record<QtyKind, number>;
  for (const r of site.rooms) {
    const q = roomQty(r, site);
    const c = unitCount(site.unit_types, r.unit_type_id);
    (Object.keys(out) as QtyKind[]).forEach((k) => (out[k] += q[k] * c));
  }
  for (const w of site.walls) {
    const q = freeWallQty(w);
    const c = unitCount(site.unit_types, w.unit_type_id);
    (Object.keys(q) as QtyKind[]).forEach((k) => (out[k] += (q[k] || 0) * c));
  }
  // Revisi 10 Des malam: pintu/jendela di Area ikut dijumlah.
  for (const r of site.calc_area_rooms || []) {
    const c = unitCount(site.unit_types, r.unit_type_id);
    for (const o of roomOpenings(r, site)) if (o.type.kind === 'PINTU' || o.type.kind === 'JENDELA') out[o.type.kind] += o.count * c;
  }
  // Revisi 15 Des: sisi kolom yang timbul dari dinding ikut diplester, diaci, dan dicat.
  const cf = site.rooms.length ? columnFaceExtra(site) : 0;
  out.PLESTER += cf;
  out.ACI += cf;
  out.CAT += cf;
  (Object.keys(out) as QtyKind[]).forEach((k) => (out[k] = r2(out[k])));
  return out;
}


export interface BuildingSummary {
  /** Total akumulasi luas seluruh ruangan (gross bila ukuran gross aktif), dikali jumlah unit. */
  luasBangunan: number;
  /** Luas Bangunan + total luas Area (Area baru ada di tahap berikutnya). */
  luasTanah: number;
  luasArea: number;
  /** Revisi 15 Des: luas dak rooftop (tidak termasuk pasangan lantai). */
  dakRooftop: number;
}

/** DWG Notulen 01 T1: isi card Ringkasan Bangunan. */
/** QA 11 Des 2026: info lantai untuk deskripsi denah (luas lantai, jumlah ruangan & area). */
export function floorInfo(site: RabSiteModel, floor: number): { luas: number; rooms: number; areas: number } {
  const of = (r: Pick<RabRoom, 'floor'>) => (r.floor ?? 1) === floor;
  const rooms = site.rooms.filter((r) => of(r) && !r.area).length;
  const areas = site.rooms.filter((r) => of(r) && !!r.area).length + (site.areas || []).filter((a) => ((a as { floor?: number | null }).floor ?? 1) === floor).length;
  const cv = calcView(site);
  let luas = 0;
  for (const r of cv.rooms) if (of(r)) luas += roomArea(r) * unitCount(cv.unit_types, r.unit_type_id);
  return { luas: r2(luas), rooms, areas };
}

/** Revisi 15 Des: luas dak rooftop (dikurangi void kuda-kuda / manhole); 0 bila tidak ada rooftop. */
export function rooftopDakArea(site: RabSiteModel): number {
  const rs = site.rooms.filter((r) => isRooftopRoom(site, r));
  // Revisi 17 Des: dak rooftop sampai sisi luar dinding (bukan as).
  return rs.reduce((a, r) => a + Math.max(0, roomArea(r) - roomVoidArea(r)), 0) + outerSlabExtra(site, rs); // Revisi 3D 17 Des: juga di mode Ukuran gross
}

/** Revisi 20 Des: luas gabungan beberapa poligon (scanline; tepat untuk sisi tegak/datar, sisi miring dihampiri halus). */
export function unionArea(polys: Pt[][]): number {
  const ps = polys.filter((p) => p.length >= 3);
  if (!ps.length) return 0;
  const ev = [...new Set(ps.flatMap((p) => p.map((q) => Math.round(q[1] * 1e4) / 1e4)))].sort((a, b) => a - b);
  let area = 0;
  const widthAt = (y: number) => {
    const iv: [number, number][] = [];
    for (const p of ps) {
      const xs: number[] = [];
      for (let i = 0; i < p.length; i++) {
        const [x1, y1] = p[i];
        const [x2, y2] = p[(i + 1) % p.length];
        if (y1 > y !== y2 > y) xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) iv.push([xs[k], xs[k + 1]]);
    }
    return mergeIntervals(iv).reduce((s, [a, b]) => s + (b - a), 0);
  };
  for (let i = 0; i + 1 < ev.length; i++) {
    const y0 = ev[i];
    const y1 = ev[i + 1];
    if (y1 - y0 < 1e-6) continue;
    // Simpson per irisan (tepat untuk lebar linear, cukup untuk sisi miring yang saling memotong).
    area += ((y1 - y0) / 6) * (widthAt(y0 + 1e-7) + 4 * widthAt((y0 + y1) / 2) + widthAt(y1 - 1e-7));
  }
  return area;
}

export function buildingSummary(site: RabSiteModel): BuildingSummary {
  const raw = site;
  site = calcView(site); // Revisi 10 Des malam: Area berformat Ruangan dihitung sebagai Area
  // Revisi 20 Des: Luas Bangunan tanpa ruangan Rooftop; Luas Tanah hanya Lantai 1 (ruangan + Area di Lantai 1).
  const rooms = site.rooms.filter((r) => !isRooftopRoom(raw, r));
  const lt1 = Math.min(1, ...rooms.map((r) => r.floor ?? 1));
  let b = 0;
  for (const r of rooms) b += roomArea(r) * unitCount(site.unit_types, r.unit_type_id);
  const luasArea = groundAreaTotal(site);
  // Luas Tanah = tapak Lantai 1 (gabungan ruangan + Area di Lantai 1; ruangan bertumpuk/overlay tidak dihitung dua kali).
  const pos = layoutSite(site);
  const polys: Pt[][] = [];
  let mult = 1;
  for (const r of rooms) {
    if ((r.floor ?? 1) !== lt1) continue;
    const rc = pos.get(r.id);
    if (rc) polys.push(roomPolyOf(r, rc));
    mult = Math.max(mult, unitCount(site.unit_types, r.unit_type_id));
  }
  for (const a of site.areas || []) {
    if ((a.floor ?? 1) !== lt1 || a.kind === 'ROOFTOP' || a.kind === 'ATAP' || a.kind === 'TOPIAN') continue;
    const pl = areaPoly(site, a, pos);
    if (pl && pl.length >= 3) polys.push(pl);
    else if (areaSize(a) > 0) polys.push([[a.x, a.y], [a.x + (Number(a.w) || 0), a.y], [a.x + (Number(a.w) || 0), a.y + (Number(a.h) || 0)], [a.x, a.y + (Number(a.h) || 0)]]);
  }
  return { luasBangunan: r2(b), luasArea, luasTanah: r2(raw.plots?.length ? plotsTotal(raw) : unionArea(polys) * mult), dakRooftop: r2(rooftopDakArea(raw)) };
}
