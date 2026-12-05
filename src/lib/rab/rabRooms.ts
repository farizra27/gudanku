/**
 * RaB.Ku Tahap 2: Ruangan & Ukuran → volume otomatis.
 *
 * Aturan hitung (keputusan brainstorm 5 Des 2026):
 * - Lantai & plafon = P × L per ruangan.
 * - Bata: sisi Luar ×1, Dempet ruang ×0,5 (dinding dipakai berdua), Dempet tetangga ×1.
 * - Plester / acian / cat: muka dalam tiap sisi ×1, sisi Luar tambah muka luar (×2 total).
 * - Bukaan (pintu/jendela) dikurangi bila pengaturan RAB "kurangi bukaan" aktif:
 *   bata ×1 luas bukaan, plester/acian/cat ×2 muka.
 * - Semua dikali jumlah unit kembar (tipe unit × jumlah).
 */
import type { RabFreeWall, RabRoom, RabSiteModel, RabUnitType, RabWorkItem, WallSide } from '@/types/rab';
import { normalizeWorkName } from './rabCalc';
import { floorOf } from './rabSheet';

export type QtyKind = 'LANTAI' | 'PLAFON' | 'BATA' | 'PLESTER' | 'ACI' | 'CAT' | 'KELILING' | 'PINTU' | 'JENDELA';

export const QTY_LABEL: Record<QtyKind, string> = {
  LANTAI: 'Luas lantai',
  PLAFON: 'Luas plafon',
  BATA: 'Pasangan dinding',
  PLESTER: 'Plesteran',
  ACI: 'Acian',
  CAT: 'Cat dinding',
  KELILING: 'Keliling (plint)',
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
};

export const SIDE_NAMES = ['Depan', 'Kanan', 'Belakang', 'Kiri'] as const;

export type RoomPreset = 'TENGAH' | 'PINGGIR' | 'POJOK' | 'MENONJOL';
export const PRESETS: Record<RoomPreset, { label: string; hint: string; sides: RabRoom['sides'] }> = {
  TENGAH: { label: 'Tengah', hint: 'semua sisi dempet ruang', sides: ['DEMPET_RUANG', 'DEMPET_RUANG', 'DEMPET_RUANG', 'DEMPET_RUANG'] },
  PINGGIR: { label: 'Pinggir', hint: '1 sisi luar', sides: ['LUAR', 'DEMPET_RUANG', 'DEMPET_RUANG', 'DEMPET_RUANG'] },
  POJOK: { label: 'Pojok', hint: '2 sisi luar', sides: ['LUAR', 'LUAR', 'DEMPET_RUANG', 'DEMPET_RUANG'] },
  MENONJOL: { label: 'Menonjol', hint: '3 sisi luar', sides: ['LUAR', 'LUAR', 'DEMPET_RUANG', 'LUAR'] },
};

export function emptySite(): RabSiteModel {
  return { rooms: [], walls: [], unit_types: [], deduct_openings: false, door_w: 1, door_h: 2.5, window_w: 1, window_h: 1.2 };
}

const n = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

function unitCount(types: RabUnitType[], id: string | null): number {
  if (!id) return 1;
  const t = types.find((u) => u.id === id);
  return t ? Math.max(0, Math.round(n(t.count))) : 1;
}

/** Panjang sisi ke-i: depan/belakang = lebar, kanan/kiri = panjang. */
function sideLen(room: RabRoom, i: number): number {
  return i % 2 === 0 ? n(room.width) : n(room.length);
}

const BATA_FACTOR: Record<WallSide, number> = { LUAR: 1, DEMPET_RUANG: 0.5, DEMPET_TETANGGA: 1 };
const FACE_FACTOR: Record<WallSide, number> = { LUAR: 2, DEMPET_RUANG: 1, DEMPET_TETANGGA: 1 };

/** Kuantitas satu ruangan untuk SATU unit (belum dikali jumlah unit). */
export function roomQty(room: RabRoom, site: RabSiteModel): Record<QtyKind, number> {
  const h = n(room.height);
  const area = n(room.length) * n(room.width);
  let bata = 0;
  let faces = 0;
  room.sides.forEach((s, i) => {
    bata += sideLen(room, i) * h * BATA_FACTOR[s];
    faces += sideLen(room, i) * h * FACE_FACTOR[s];
  });
  const opening = site.deduct_openings ? n(room.doors) * n(site.door_w) * n(site.door_h) + n(room.windows) * n(site.window_w) * n(site.window_h) : 0;
  const bataNet = Math.max(0, bata - opening);
  const faceNet = Math.max(0, faces - opening * 2);
  return {
    LANTAI: area,
    PLAFON: area,
    BATA: bataNet,
    PLESTER: faceNet,
    ACI: faceNet,
    CAT: faceNet,
    KELILING: 2 * (n(room.length) + n(room.width)),
    PINTU: n(room.doors),
    JENDELA: n(room.windows),
  };
}

export function freeWallQty(w: RabFreeWall): Partial<Record<QtyKind, number>> {
  const a = n(w.length) * n(w.height);
  return { BATA: a, PLESTER: a * FACE_FACTOR[w.side], ACI: a * FACE_FACTOR[w.side], CAT: a * FACE_FACTOR[w.side] };
}

/** Tebak jenis kuantitas dari uraian. null = tidak dihitung otomatis. */
export function qtyKindOf(workName: string): QtyKind | null {
  const t = ` ${normalizeWorkName(workName)} `;
  if (/ (bongkar|bongkaran) /.test(t)) return null;
  if (/ plafon| plafond| gypsum| langit langit/.test(t)) return 'PLAFON';
  if (/ plester| plesteran/.test(t)) return 'PLESTER';
  if (/ acian | aci /.test(t)) return 'ACI';
  if (/ (cat|pengecatan|pengecetan) /.test(t)) return / (kusen|pintu|jendela|besi|kayu|pagar|plafon|lantai|genteng|atap|railing)/.test(t) ? null : 'CAT';
  if (/ (bata|batu bata|hebel|bata ringan|batako|bataco|celcon)/.test(t) && / (pasang|pasangan|dinding|tembok)/.test(t)) return 'BATA';
  if (/ dinding (bata|hebel|batako)/.test(t)) return 'BATA';
  if (/ plint| list lantai/.test(t)) return 'KELILING';
  if (/ (keramik|granit|homogenous|vinyl|parket|teraso)/.test(t)) return / dinding/.test(t) ? null : 'LANTAI';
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
  kind: QtyKind;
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

export function autoVolumeFor(item: Pick<RabWorkItem, 'work_name' | 'unit'>, heading: string, site: RabSiteModel | undefined): AutoVolume | null {
  if (!site || (!site.rooms.length && !site.walls.length)) return null;
  const kind = qtyKindOf(item.work_name);
  if (!kind || !unitMatches(item.unit || '', kind)) return null;
  const rooms = pickRooms(site.rooms, item.work_name, heading);
  const wallKinds: QtyKind[] = ['BATA', 'PLESTER', 'ACI', 'CAT'];
  const walls = wallKinds.includes(kind) ? pickRooms(site.walls, item.work_name, heading) : [];
  if (!rooms.length && !walls.length) return null;
  const parts: string[] = [];
  let total = 0;
  for (const r of rooms) {
    const cnt = unitCount(site.unit_types, r.unit_type_id);
    const v = roomQty(r, site)[kind] * cnt;
    if (v <= 0) continue;
    total += v;
    parts.push(`${r.name}: ${fmt(v / cnt)}${cnt !== 1 ? ` ×${cnt}` : ''}`);
  }
  for (const w of walls) {
    const cnt = unitCount(site.unit_types, w.unit_type_id);
    const v = (freeWallQty(w)[kind] || 0) * cnt;
    if (v <= 0) continue;
    total += v;
    parts.push(`${w.name}: ${fmt(v / cnt)}${cnt !== 1 ? ` ×${cnt}` : ''}`);
  }
  if (total <= 0) return null;
  return { kind, value: r2(total), explain: `${QTY_LABEL[kind]} = ${parts.join(' + ')}`, rooms: rooms.map((r) => r.name) };
}

export function fmt(v: number): string {
  return r2(v).toLocaleString('id-ID', { maximumFractionDigits: 2 });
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
  (Object.keys(out) as QtyKind[]).forEach((k) => (out[k] = r2(out[k])));
  return out;
}
