/**
 * Update 2 Des 2026 — Master Ruangan & Dasar Hitung Luas (opname proyek).
 *  - Nama ruangan GLOBAL (room_masters) bisa dipakai ulang di proyek lain.
 *  - Ukuran ruangan PER PROYEK (project_rooms): P × L lantai, tinggi dinding, pengurang pintu/jendela per sisi.
 *  - Sisi dinding: A & C = sisi panjang (P), B & D = sisi lebar (L).
 *  - Master Task punya Dasar Hitung Luas: Lantai / Dinding / Plafon / Meter lari / Luas tanah / Manual.
 *  - Rata-rata pemakaian material per m² (atau per m) dihitung dari total semua opname.
 *  - Saran retur sisa material & alat saat task / proyek selesai.
 * Semua perubahan lewat Dexie (offline-first) sehingga ikut sinkron lewat sync_records.
 */
import { db } from './dexieDb';
import { assertRole, getActiveUser, getProjectMaterialBalance, getBaseUnitLabel } from './inventoryEngine';
import { normalizeText } from './categoryEngine';
import type {
  AppDatabaseSnapshot,
  AreaBasis,
  FloorMaster,
  OpnameRoomEntry,
  ProjectRecord,
  ProjectRoom,
  RoomKind,
  RoomMaster,
  RoomSegment,
  WallSide,
} from '@/types/database';

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const WALL_SIDES: WallSide[] = ['A', 'B', 'C', 'D'];

export const AREA_BASIS_OPTIONS: Array<{ value: AreaBasis; label: string; hint: string }> = [
  { value: 'LANTAI', label: 'Lantai', hint: 'P × L lantai (mis. wiremesh, pengecoran, keramik lantai)' },
  { value: 'DINDING', label: 'Dinding', hint: 'Keliling × tinggi − pintu/jendela (mis. plester, acian, cat dinding)' },
  { value: 'PLAFON', label: 'Plafon', hint: 'P × L plafon (mis. rangka & papan plafon)' },
  { value: 'METER_LARI', label: 'Meter lari', hint: 'Panjang sisi (mis. list plafon, plint)' },
  { value: 'LUAS_TANAH', label: 'Luas tanah', hint: 'Luas tanah proyek' },
  { value: 'MANUAL', label: 'Manual', hint: 'Isi P × L sendiri' },
];

export function areaBasisLabel(b: AreaBasis | null | undefined): string {
  return AREA_BASIS_OPTIONS.find((o) => o.value === b)?.label || 'Manual';
}

/** Satuan luas/panjang untuk dasar hitung tertentu. */
export function areaUnit(b: AreaBasis | null | undefined): 'm²' | 'm' {
  return b === 'METER_LARI' ? 'm' : 'm²';
}

/** Dasar hitung yang memakai pilihan sisi dinding. */
export function basisUsesSides(b: AreaBasis | null | undefined): boolean {
  return b === 'DINDING' || b === 'METER_LARI';
}

/** Dasar hitung yang memakai ruangan. */
export function basisUsesRooms(b: AreaBasis | null | undefined): boolean {
  return b === 'LANTAI' || b === 'DINDING' || b === 'PLAFON' || b === 'METER_LARI';
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function fmtNum(n: number): string {
  return round2(n).toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

/** Panjang sisi dinding: A & C = panjang ruangan, B & D = lebar ruangan. */
export function sideLength(room: Pick<ProjectRoom, 'length_m' | 'width_m'>, side: WallSide): number {
  return side === 'A' || side === 'C' ? Number(room.length_m || 0) : Number(room.width_m || 0);
}

export function sideWallArea(room: ProjectRoom, side: WallSide): number {
  const gross = sideLength(room, side) * Number(room.height_m || 0);
  const open = Number(room.openings_m2?.[side] || 0);
  return Math.max(0, gross - open);
}

export function isAreaKind(r: { kind?: RoomKind | null } | null | undefined): boolean {
  return r?.kind === 'AREA';
}
export function roomKindLabel(r: { kind?: RoomKind | null } | null | undefined): string {
  return isAreaKind(r) ? 'Area' : 'Ruangan';
}

/** Update 4 Des 2026: ruangan gabungan (U/T/L) = punya potongan tambah/kurang. */
export function isCompoundRoom(room: Pick<ProjectRoom, 'segments'>): boolean {
  return (room.segments || []).some((s) => Number(s.length_m) > 0 && Number(s.width_m) > 0);
}

function validSegments(room: Pick<ProjectRoom, 'segments'>): RoomSegment[] {
  return (room.segments || []).filter((s) => Number(s.length_m) > 0 && Number(s.width_m) > 0);
}

/** Luas satu potongan (positif untuk Tambah, negatif untuk Kurangi). */
export function segmentArea(s: RoomSegment): number {
  const a = Number(s.length_m || 0) * Number(s.width_m || 0);
  return s.op === 'SUB' ? -a : a;
}

/** Tambahan keliling dari satu potongan: Tambah & Kurangi di tengah sisi = 2 × lebar; Kurangi di sudut = 0. */
export function segmentPerimeterDelta(s: RoomSegment): number {
  if (s.op === 'SUB' && s.position !== 'TENGAH') return 0;
  return 2 * Number(s.width_m || 0);
}

/**
 * Luas lantai/plafon, keliling & dinding.
 *  - Lantai = P × L (atau luas manual) ± potongan.
 *  - Keliling = keliling manual, atau 2 × (P + L) + perkiraan dari potongan.
 *  - Dinding: ruangan biasa = jumlah 4 sisi; ruangan gabungan = keliling × tinggi − semua pintu/jendela.
 */
export function computeRoomAreas(room: ProjectRoom) {
  const manual = Number(room.manual_area_m2 || 0);
  const segs = validSegments(room);
  const base = manual > 0 ? manual : Number(room.length_m || 0) * Number(room.width_m || 0);
  const floor = Math.max(0, base + segs.reduce((s, x) => s + segmentArea(x), 0));
  const autoPerimeter =
    2 * (Number(room.length_m || 0) + Number(room.width_m || 0)) + segs.reduce((s, x) => s + segmentPerimeterDelta(x), 0);
  const manualPerimeter = Number(room.manual_perimeter_m || 0);
  const perimeter = segs.length > 0 && manualPerimeter > 0 ? manualPerimeter : autoPerimeter;
  let wall: number;
  if (segs.length > 0) {
    const open = WALL_SIDES.reduce((s, x) => s + Number(room.openings_m2?.[x] || 0), 0);
    wall = Math.max(0, perimeter * Number(room.height_m || 0) - open);
  } else {
    wall = WALL_SIDES.reduce((sum, s) => sum + sideWallArea(room, s), 0);
  }
  return {
    floor: round2(floor),
    ceiling: round2(floor),
    perimeter: round2(perimeter),
    autoPerimeter: round2(autoPerimeter),
    wall: round2(wall),
  };
}

/**
 * Luas (atau panjang) satu ruangan menurut dasar hitung + sisi yang dipilih (kosong = semua sisi).
 * Ruangan gabungan: sisi A–D = ruangan utama; "semua sisi" = keliling/dinding total bentuk gabungan.
 */
export function roomAreaFor(room: ProjectRoom, basis: AreaBasis, sides: WallSide[]): number {
  const a = computeRoomAreas(room);
  if (basis === 'LANTAI' || basis === 'PLAFON') return a.floor;
  if (sides.length === 0 || sides.length === 4) {
    if (basis === 'DINDING') return a.wall;
    if (basis === 'METER_LARI') return a.perimeter;
    return 0;
  }
  if (basis === 'DINDING') return round2(sides.reduce((s, x) => s + sideWallArea(room, x), 0));
  if (basis === 'METER_LARI') return round2(sides.reduce((s, x) => s + sideLength(room, x), 0));
  return 0;
}

/** Ringkas potongan, mis. "5 × 4 + 3 × 2 − 1 × 1". */
export function describeRoomShape(room: ProjectRoom): string {
  const base = Number(room.manual_area_m2 || 0) > 0 ? `luas manual ${fmtNum(Number(room.manual_area_m2))} m²` : `${fmtNum(room.length_m)} × ${fmtNum(room.width_m)} m`;
  const segs = validSegments(room);
  return segs.reduce((txt, s) => `${txt} ${s.op === 'SUB' ? '−' : '+'} ${fmtNum(s.length_m)} × ${fmtNum(s.width_m)}`, base);
}

// ---------------------------------------------------------------------------
// Update 4 Des 2026 20:49 — ringkasan jumlah ruangan (nama sama = 2 kata awal sama)
// ---------------------------------------------------------------------------
export function roomCountKey(name: string): { key: string; label: string } {
  const words = cleanName(name).split(' ').filter(Boolean).slice(0, 2);
  const label = words.join(' ');
  return { key: normalizeText(label), label };
}

export function summarizeRoomCounts(rooms: Array<{ room_name: string }>): { label: string; count: number }[] {
  const map = new Map<string, { label: string; count: number }>();
  for (const r of rooms) {
    const { key, label } = roomCountKey(r.room_name);
    if (!key) continue;
    const cur = map.get(key) || { label, count: 0 };
    cur.count += 1;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'id'));
}

export function formatRoomCounts(list: { label: string; count: number }[]): string {
  return list.map((x) => `${x.count} ${x.label}`).join(' · ');
}

export function describeRoomEntries(entries: OpnameRoomEntry[] | null | undefined): string {
  return (entries || [])
    .map((e) => (e.sides.length > 0 && e.sides.length < 4 ? `${e.room_name} (sisi ${e.sides.join(', ')})` : e.room_name))
    .join(' + ');
}

// ---------------------------------------------------------------------------
// Master Ruangan (global) & ruangan per proyek
// ---------------------------------------------------------------------------

export function getProjectRooms(snapshot: AppDatabaseSnapshot, projectId: string): ProjectRoom[] {
  return (snapshot.project_rooms || []).filter((r) => r.project_id === projectId);
}

export function findRoomMasterByName(snapshot: AppDatabaseSnapshot, name: string): RoomMaster | undefined {
  const n = normalizeText(name);
  if (!n) return undefined;
  return (snapshot.room_masters || []).find((r) => normalizeText(r.room_name) === n);
}

export function searchRoomMasters(snapshot: AppDatabaseSnapshot, query: string, limit = 8): RoomMaster[] {
  const q = normalizeText(query);
  const list = snapshot.room_masters || [];
  if (!q) return list.slice(0, limit);
  return list
    .filter((r) => normalizeText(r.room_name).includes(q))
    .sort((a, b) => Number(!normalizeText(a.room_name).startsWith(q)) - Number(!normalizeText(b.room_name).startsWith(q)))
    .slice(0, limit);
}

function cleanName(s: string): string {
  return s.trim().replace(/\s+/g, ' ');
}

/** Tambah / ubah ruangan di proyek. Nama baru otomatis masuk Master Ruangan global (Input Manual). */
export async function saveProjectRoom(
  snapshot: AppDatabaseSnapshot,
  payload: {
    project_room_id?: string | null;
    project_id: string;
    room_name: string;
    length_m: number;
    width_m: number;
    height_m: number;
    openings_m2?: Partial<Record<WallSide, number>> | null;
    notes?: string | null;
    kind?: RoomKind;
    manual_area_m2?: number | null;
    floor_master_id?: string | null;
    segments?: RoomSegment[] | null;
    manual_perimeter_m?: number | null;
  }
): Promise<ProjectRoom> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Ruangan Proyek');
  const name = cleanName(payload.room_name);
  if (name.length < 2) throw new Error('Isi nama ruangan.');
  const project = snapshot.projects.find((p) => p.project_id === payload.project_id);
  if (!project) throw new Error('Proyek tidak ditemukan.');
  const L = Number(payload.length_m);
  const W = Number(payload.width_m);
  const H = Number(payload.height_m || 0);
  const kind: RoomKind = payload.kind === 'AREA' ? 'AREA' : 'RUANGAN';
  const manualArea = kind === 'AREA' ? Number(payload.manual_area_m2 || 0) : 0;
  if (kind === 'AREA') {
    if (!((L > 0 && W > 0) || manualArea > 0)) throw new Error('Isi Panjang dan Lebar area, atau Luas Manual (m²).');
  } else if (!(L > 0) || !(W > 0)) throw new Error('Isi Panjang dan Lebar ruangan (meter).');
  if (!(H >= 0)) throw new Error('Tinggi dinding tidak valid.');
  // Update 3 Des 2026 22:44: nama sama boleh di lantai berbeda (Kamar Tidur Lantai 1 & Lantai 2)
  const floorId = payload.floor_master_id || null;
  if (floorId && !(snapshot.floor_masters || []).some((f) => f.floor_master_id === floorId)) throw new Error('Lantai tidak ditemukan di Master Lantai.');
  const dup = getProjectRooms(snapshot, project.project_id).find(
    (r) =>
      normalizeText(r.room_name) === normalizeText(name) &&
      (r.floor_master_id || null) === floorId &&
      r.project_room_id !== payload.project_room_id
  );
  if (dup)
    throw new Error(
      `${roomKindLabel(dup)} "${dup.room_name}"${floorId ? ` di ${floorLabel(snapshot, floorId)}` : ''} sudah ada di ${project.project_name}.`
    );

  const now = new Date().toISOString();
  const master = findRoomMasterByName(snapshot, name);
  const masterId = master?.room_master_id || uuid();
  const prev = payload.project_room_id
    ? (snapshot.project_rooms || []).find((r) => r.project_room_id === payload.project_room_id)
    : undefined;
  const openings: Partial<Record<WallSide, number>> = {};
  for (const s of WALL_SIDES) {
    const v = Number(payload.openings_m2?.[s] || 0);
    if (v > 0) openings[s] = round2(v);
  }
  // Update 4 Des 2026: potongan bentuk U/T/L
  const segments: RoomSegment[] = (payload.segments || [])
    .filter((x) => Number(x.length_m) > 0 && Number(x.width_m) > 0)
    .map((x) => ({
      segment_id: x.segment_id || uuid(),
      op: x.op === 'SUB' ? 'SUB' : 'ADD',
      length_m: round2(Number(x.length_m)),
      width_m: round2(Number(x.width_m)),
      position: x.op === 'SUB' ? (x.position === 'TENGAH' ? 'TENGAH' : 'SUDUT') : null,
      label: x.label?.trim() || null,
    }));
  const manualPerimeter = segments.length > 0 ? Number(payload.manual_perimeter_m || 0) : 0;
  const room: ProjectRoom = {
    project_room_id: prev?.project_room_id || uuid(),
    project_id: project.project_id,
    room_master_id: masterId,
    room_name: master?.room_name || name,
    length_m: round2(L > 0 ? L : 0),
    width_m: round2(W > 0 ? W : 0),
    height_m: round2(H),
    openings_m2: Object.keys(openings).length ? openings : null,
    notes: payload.notes?.trim() || null,
    created_at: prev?.created_at || now,
    updated_at: now,
    kind,
    manual_area_m2: manualArea > 0 ? round2(manualArea) : null,
    floor_master_id: floorId,
    segments: segments.length ? segments : null,
    manual_perimeter_m: manualPerimeter > 0 ? round2(manualPerimeter) : null,
  };
  if (segments.length > 0 && !(computeRoomAreas(room).floor > 0)) throw new Error('Luas total jadi 0 m². Cek potongan Kurangi.');
  await db.transaction('rw', [db.room_masters, db.project_rooms], async () => {
    if (!master) {
      await db.room_masters.put({ room_master_id: masterId, room_name: name, is_manual_input: true, created_at: now, kind });
    }
    await db.project_rooms.put(room);
  });
  return room;
}

export async function deleteProjectRoom(snapshot: AppDatabaseSnapshot, projectRoomId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Hapus Ruangan Proyek');
  // Riwayat opname tetap menyimpan nama & luas ruangan (snapshot di transaksi), jadi aman dihapus.
  await db.project_rooms.delete(projectRoomId);
}

/** Tambah nama ruangan ke Master Ruangan (tanpa ukuran). */
export async function addRoomMaster(snapshot: AppDatabaseSnapshot, name: string, kind: RoomKind = 'RUANGAN'): Promise<RoomMaster> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Master Ruangan');
  const clean = cleanName(name);
  if (clean.length < 2) throw new Error('Isi nama ruangan.');
  const ex = findRoomMasterByName(snapshot, clean);
  if (ex) throw new Error(`"${ex.room_name}" sudah ada di Master ${roomKindLabel(ex)}.`);
  const row: RoomMaster = { room_master_id: uuid(), room_name: clean, is_manual_input: false, created_at: new Date().toISOString(), kind };
  await db.room_masters.put(row);
  return row;
}

/** Ganti nama di Master Ruangan; nama di semua proyek ikut berubah. */
export async function renameRoomMaster(snapshot: AppDatabaseSnapshot, roomMasterId: string, name: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Master Ruangan');
  const clean = cleanName(name);
  if (clean.length < 2) throw new Error('Isi nama ruangan.');
  const ex = findRoomMasterByName(snapshot, clean);
  if (ex && ex.room_master_id !== roomMasterId) throw new Error(`"${ex.room_name}" sudah ada di Master Ruangan.`);
  const now = new Date().toISOString();
  await db.transaction('rw', [db.room_masters, db.project_rooms], async () => {
    await db.room_masters.update(roomMasterId, { room_name: clean });
    const rooms = (snapshot.project_rooms || []).filter((r) => r.room_master_id === roomMasterId);
    for (const r of rooms) await db.project_rooms.update(r.project_room_id, { room_name: clean, updated_at: now });
  });
}

/** Hapus nama dari Master Ruangan — hanya bila tidak dipakai proyek mana pun. */
export async function deleteRoomMaster(snapshot: AppDatabaseSnapshot, roomMasterId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Master Ruangan');
  const used = (snapshot.project_rooms || []).filter((r) => r.room_master_id === roomMasterId);
  if (used.length > 0) throw new Error(`Masih dipakai di ${used.length} proyek. Hapus dulu ruangannya dari proyek.`);
  await db.room_masters.delete(roomMasterId);
}

/** OWNER: set Dasar Hitung Luas di Master Task. */
export async function setTaskAreaBasis(snapshot: AppDatabaseSnapshot, taskMasterId: string, basis: AreaBasis | null) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Dasar Hitung Luas Master Task');
  await db.task_masters.update(taskMasterId, { area_basis: basis });
}

// ---------------------------------------------------------------------------
// Rata-rata pemakaian per m² & saran retur
// ---------------------------------------------------------------------------

export interface UsageRate {
  task_master_id: string | null;
  task_name: string;
  basis: AreaBasis;
  used: number; // satuan dasar material
  area: number; // m² / m
  count: number;
  rate: number; // satuan dasar per m² / m
}

/** Rata-rata pemakaian material per luas dari total semua opname proyek yang mencatat luas. */
export function getMaterialUsageRates(snapshot: AppDatabaseSnapshot, materialId: string): UsageRate[] {
  const map = new Map<string, UsageRate>();
  for (const t of snapshot.material_transactions) {
    if (t.trx_type !== 'OPNAME_PROYEK' || t.material_id !== materialId) continue;
    const q = Number(t.quantity);
    if (!(q < 0)) continue;
    const area = Number(t.work_area_total ?? t.area_m2 ?? 0);
    if (!(area > 0)) continue;
    const basis: AreaBasis = (t.area_basis as AreaBasis) || 'MANUAL';
    const taskId = t.task_master_id || null;
    const tm = taskId ? snapshot.task_masters.find((x) => x.task_master_id === taskId) : undefined;
    const name = tm?.task_name || (t.task_name || 'Tanpa task').replace(/\s*\((Input Manual|Master Task)\)$/, '');
    const key = `${taskId || name}|${basis}`;
    const cur = map.get(key) || { task_master_id: taskId, task_name: name, basis, used: 0, area: 0, count: 0, rate: 0 };
    cur.used += -q;
    cur.area += area;
    cur.count += 1;
    map.set(key, cur);
  }
  return [...map.values()]
    .map((r) => ({ ...r, used: round2(r.used), area: round2(r.area), rate: r.area > 0 ? Math.round((r.used / r.area) * 10000) / 10000 : 0 }))
    .sort((a, b) => b.count - a.count);
}

export function formatUsageRate(snapshot: AppDatabaseSnapshot, materialId: string, r: UsageRate): string {
  const mat = snapshot.materials.find((m) => m.material_id === materialId);
  const unit = mat ? getBaseUnitLabel(mat) : '';
  return `${r.rate.toLocaleString('id-ID', { maximumFractionDigits: 4 })} ${unit}/${areaUnit(r.basis)} ${areaBasisLabel(r.basis).toLowerCase()}`;
}

export interface ReturnSuggestion {
  reason: 'PROYEK_SELESAI' | 'TASK_SELESAI';
  qty: number;
  assetUnits: number;
  message: string;
}

/**
 * Saran retur sisa material (dan alat) dari proyek:
 *  - proyek berstatus SELESAI, atau
 *  - semua task di proyek ini yang memakai material tersebut sudah dicentang selesai (minimal 1 task).
 */
export function getMaterialReturnSuggestion(
  snapshot: AppDatabaseSnapshot,
  project: ProjectRecord,
  materialId: string
): ReturnSuggestion | null {
  const qty = getProjectMaterialBalance(snapshot, project.project_id, materialId);
  if (!(qty > 0)) return null;
  const mat = snapshot.materials.find((m) => m.material_id === materialId);
  if (!mat) return null;
  const assetUnits = snapshot.asset_units.filter((u) => u.current_location === project.project_name).length;
  if (project.status === 'SELESAI') {
    return {
      reason: 'PROYEK_SELESAI',
      qty,
      assetUnits,
      message: `Proyek sudah selesai. Retur sisa ${mat.material_name}${assetUnits > 0 ? ` dan ${assetUnits} unit alat` : ''} ke gudang.`,
    };
  }
  const matName = normalizeText(mat.material_name);
  const taskIds = new Set(
    snapshot.task_master_requirements
      .filter((r) => {
        if (r.item_type !== 'MATERIAL') return false;
        if (r.material_id) return r.material_id === materialId;
        const n = normalizeText(r.item_name || '');
        return n.length >= 3 && (matName.includes(n) || n.includes(matName));
      })
      .map((r) => r.task_master_id)
  );
  const instanceIds = new Set(
    snapshot.project_progress_instances.filter((i) => i.project_id === project.project_id).map((i) => i.instance_id)
  );
  const checklists = snapshot.project_task_checklists.filter(
    (c) => instanceIds.has(c.instance_id) && c.task_master_id && taskIds.has(c.task_master_id)
  );
  if (checklists.length > 0 && checklists.every((c) => c.is_done)) {
    return {
      reason: 'TASK_SELESAI',
      qty,
      assetUnits,
      message: `Semua task yang memakai ${mat.material_name} di proyek ini sudah selesai. Pertimbangkan retur sisanya ke gudang.`,
    };
  }
  return null;
}

export function returnHref(project: ProjectRecord): string {
  const q = new URLSearchParams({ tab: 'transfer', mode: 'return', project: project.project_id, t: String(Date.now()) });
  return `/mutasi-barang?${q.toString()}`;
}

// ---------------------------------------------------------------------------
// Update 3 Des 2026 22:44 — Master Lantai (global). Induk Ruangan & Area: lantai dipilih per ruangan proyek.
// ---------------------------------------------------------------------------
export const FLOOR_SUGGESTIONS = ['Basement', 'Lantai 1', 'Lantai 2', 'Lantai 3', 'Mezanin', 'Rooftop'];

export function floorLabel(snapshot: AppDatabaseSnapshot, floorId: string | null | undefined): string {
  if (!floorId) return 'Tanpa Lantai';
  return (snapshot.floor_masters || []).find((f) => f.floor_master_id === floorId)?.floor_name || 'Tanpa Lantai';
}

/** Nama ruangan + lantai, mis. "Kamar Tidur (Lantai 2)". Tanpa lantai = nama saja. */
export function roomDisplayName(snapshot: AppDatabaseSnapshot, r: { room_name: string; floor_master_id?: string | null }): string {
  if (!r.floor_master_id) return r.room_name;
  const f = (snapshot.floor_masters || []).find((x) => x.floor_master_id === r.floor_master_id);
  return f ? `${r.room_name} (${f.floor_name})` : r.room_name;
}

/** Kelompokkan ruangan proyek per lantai (urutan Master Lantai; "Tanpa Lantai" paling bawah). */
export function groupRoomsByFloor<T extends { floor_master_id?: string | null }>(
  snapshot: AppDatabaseSnapshot,
  rooms: T[]
): { floorId: string | null; label: string; rooms: T[] }[] {
  const floors = snapshot.floor_masters || [];
  const out: { floorId: string | null; label: string; rooms: T[] }[] = [];
  for (const f of floors) {
    const rs = rooms.filter((r) => r.floor_master_id === f.floor_master_id);
    if (rs.length) out.push({ floorId: f.floor_master_id, label: f.floor_name, rooms: rs });
  }
  const known = new Set(floors.map((f) => f.floor_master_id));
  const rest = rooms.filter((r) => !r.floor_master_id || !known.has(r.floor_master_id));
  if (rest.length) out.push({ floorId: null, label: 'Tanpa Lantai', rooms: rest });
  return out;
}

function findFloorByName(snapshot: AppDatabaseSnapshot, name: string): FloorMaster | undefined {
  const n = normalizeText(name);
  return (snapshot.floor_masters || []).find((f) => normalizeText(f.floor_name) === n);
}

export async function addFloorMaster(snapshot: AppDatabaseSnapshot, name: string): Promise<FloorMaster> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Master Lantai');
  const clean = cleanName(name);
  if (clean.length < 2) throw new Error('Isi nama lantai.');
  const ex = findFloorByName(snapshot, clean);
  if (ex) throw new Error(`"${ex.floor_name}" sudah ada di Master Lantai.`);
  const maxOrder = Math.max(0, ...(snapshot.floor_masters || []).map((f) => Number(f.sort_order || 0)));
  const row: FloorMaster = { floor_master_id: uuid(), floor_name: clean, sort_order: maxOrder + 1, created_at: new Date().toISOString() };
  await db.floor_masters.put(row);
  return row;
}

export async function renameFloorMaster(snapshot: AppDatabaseSnapshot, floorId: string, name: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Master Lantai');
  const clean = cleanName(name);
  if (clean.length < 2) throw new Error('Isi nama lantai.');
  const ex = findFloorByName(snapshot, clean);
  if (ex && ex.floor_master_id !== floorId) throw new Error(`"${ex.floor_name}" sudah ada di Master Lantai.`);
  await db.floor_masters.update(floorId, { floor_name: clean });
}

/** Geser urutan lantai (naik / turun). */
export async function moveFloorMaster(snapshot: AppDatabaseSnapshot, floorId: string, dir: -1 | 1) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Master Lantai');
  const list = [...(snapshot.floor_masters || [])];
  const i = list.findIndex((f) => f.floor_master_id === floorId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await db.transaction('rw', db.floor_masters, async () => {
    for (let k = 0; k < list.length; k++) {
      if (list[k].sort_order !== k + 1) await db.floor_masters.update(list[k].floor_master_id, { sort_order: k + 1 });
    }
  });
}

/** Hapus lantai — hanya bila tidak dipakai ruangan proyek mana pun. */
export async function deleteFloorMaster(snapshot: AppDatabaseSnapshot, floorId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Master Lantai');
  const used = (snapshot.project_rooms || []).filter((r) => r.floor_master_id === floorId);
  if (used.length > 0) throw new Error(`Masih dipakai ${used.length} ruangan/area proyek. Ganti dulu lantainya di Detail Proyek.`);
  await db.floor_masters.delete(floorId);
}
