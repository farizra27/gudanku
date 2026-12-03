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
  OpnameRoomEntry,
  ProjectRecord,
  ProjectRoom,
  RoomKind,
  RoomMaster,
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

export function computeRoomAreas(room: ProjectRoom) {
  const manual = Number(room.manual_area_m2 || 0);
  const floor = manual > 0 ? manual : Number(room.length_m || 0) * Number(room.width_m || 0);
  const perimeter = 2 * (Number(room.length_m || 0) + Number(room.width_m || 0));
  const wall = WALL_SIDES.reduce((sum, s) => sum + sideWallArea(room, s), 0);
  return { floor: round2(floor), ceiling: round2(floor), perimeter: round2(perimeter), wall: round2(wall) };
}

/** Luas (atau panjang) satu ruangan menurut dasar hitung + sisi yang dipilih (kosong = semua sisi). */
export function roomAreaFor(room: ProjectRoom, basis: AreaBasis, sides: WallSide[]): number {
  const useSides = sides.length > 0 ? sides : WALL_SIDES;
  if (basis === 'LANTAI' || basis === 'PLAFON') return computeRoomAreas(room).floor;
  if (basis === 'DINDING') return round2(useSides.reduce((s, x) => s + sideWallArea(room, x), 0));
  if (basis === 'METER_LARI') return round2(useSides.reduce((s, x) => s + sideLength(room, x), 0));
  return 0;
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
  const dup = getProjectRooms(snapshot, project.project_id).find(
    (r) => normalizeText(r.room_name) === normalizeText(name) && r.project_room_id !== payload.project_room_id
  );
  if (dup) throw new Error(`${roomKindLabel(dup)} "${dup.room_name}" sudah ada di ${project.project_name}.`);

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
  };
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
