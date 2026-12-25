import { getTaskRooms, masterRepeatsPerRoom } from './roomRepeat';
import { canonicalOwner, ownerCategories } from './projectFacets';
import { ensureSubtaskCatalog } from './subtaskCatalog';
import { buildImportInfo, markEditedAfterImport, type ImportSourceMeta } from './importInfo';
import { isOnlineMode } from './supabaseClient';
import { isOwnerLike, roleLabel } from '@/lib/roles';
import {
  changeMyPassword,
  resetSecurityQuestionsOnline,
  saveMyFontScaleOnline,
  saveMySecurityQuestions,
  saveMyThemeModeOnline,
  verifyOwnerPasswordOnline,
  type OwnerProof,
} from './onlineAuth';
import { normalizeAnswer } from './securityAnswer';
import { db, DEFAULT_WAREHOUSE_NAME, migrateToNotulen34, migrateToNotulen5 } from './dexieDb';
import {
  buildAssetSkuId,
  buildMaterialId,
  buildUnitIds,
  findCategoryByName,
  normalizeText,
  sanitizeFactoryCode,
  sanitizePrefix,
  sanitizeSerial,
} from './categoryEngine';
import { createSeedBundle, DEFAULT_ASSET_PHOTO } from './seedData';
import { entrySourceNeedsStore, entrySourceOrigin } from './entrySource';
import { ensureNotulen10ManualScale, ensureNotulen9Scales, getLevel2Label } from './unitScales';
import { buildQueueItem, isNetworkOnline, syncPendingQueue } from './supabaseClient';
import type {
  DeviceClass,
  EntrySource,
  FontScale,
  AreaBasis,
  OpnameRoomEntry,
  ThemeMode,
  ContrastLevel,
  UiScale,
  AccuratePosition,
  AppDatabaseSnapshot,
  DiscountStatus,
  PositionScope,
  PriceReference,
  PriceSourceCategory,
  WarehouseRecord,
  ProcPoItem,
  ProcPoReceiptLink,
  ProcPrItem,
  ProcPurchaseOrder,
  ProcPurchaseRequest,
  ProcSupplier,
  UnloadingDiscrepancy,
  AssetDisposalRequest,
  AssetMovement,
  AssetRecord,
  DurationUnit,
  AssetRepairRecord,
  AssetUnit,
  CategoryType,
  DeduplicatedRequirement,
  IdleReturnSuggestion,
  ItemType,
  MasterCategory,
  MaterialRecord,
  MaterialStock,
  MaterialTransaction,
  MaterialTrxType,
  OfflineSyncQueueItem,
  ProgressMasterRequirement,
  ProgressTaskMapping,
  ProjectProgressInstance,
  ProjectRecord,
  ProjectRequirementStatus,
  ProjectTaskChecklist,
  ProjectUnitRequest,
  PurchaseUnit,
  RemainingUnit,
  SuratJalanBatch,
  TaskMaster,
  MasterSubTask,
  TaskMasterRequirement,
  UserRecord,
  UserRole,
  WorkProgressMaster,
} from '@/types/database';

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

// ============================================================================
// NOTULEN 5: MULTI-GUDANG — lokasi barang tetap berupa NAMA lokasi (gudang / proyek).
// Cache nama gudang diperbarui setiap loadFullSnapshot() agar helper tanpa snapshot tetap akurat.
// ============================================================================

let warehouseNameCache = new Set<string>([DEFAULT_WAREHOUSE_NAME]);
let warehouseIdByName = new Map<string, string>();
let defaultWarehouseName = DEFAULT_WAREHOUSE_NAME;

function setWarehouseCache(list: WarehouseRecord[]) {
  if (list.length === 0) return;
  warehouseNameCache = new Set(list.map((w) => w.warehouse_name));
  warehouseIdByName = new Map(list.map((w) => [w.warehouse_name, w.warehouse_id]));
  defaultWarehouseName = (list.find((w) => w.is_default) || list[0]).warehouse_name;
}

// ============================================================================
// NOTULEN 6: STATUS "DALAM PERJALANAN" (menunggu Cross-Check Bongkar Muat)
// Unit aset yang dikirim berada di lokasi semu TRANSIT_LOCATION (bukan gudang, bukan proyek)
// sehingga belum terhitung di lokasi tujuan. Batch material tujuan dibuat dengan qty_available 0
// (jumlahnya di qty_in_transit) dan transaksi kirim ke proyek ditandai MENUNGGU_CROSSCHECK.
// ============================================================================
export const TRANSIT_LOCATION = 'Dalam Perjalanan';

export function isTransitLocation(loc: string | null | undefined): boolean {
  return (loc || '').trim() === TRANSIT_LOCATION;
}

/** Lokasi proyek = bukan gudang dan bukan "Dalam Perjalanan". */
export function isProjectLocation(loc: string | null | undefined): boolean {
  return !isWarehouseLocation(loc) && !isTransitLocation(loc);
}

/** Batch lama (tanpa field) dianggap sudah selesai cross-check. */
export function isBatchPendingCrosscheck(b: Pick<SuratJalanBatch, 'crosscheck_status'>): boolean {
  return b.crosscheck_status === 'MENUNGGU_CROSSCHECK';
}

function toTransitUnit(u: AssetUnit, destination: string, position: string | null, batchId: string, now: string): AssetUnit {
  return {
    ...u,
    previous_location: u.current_location,
    current_location: TRANSIT_LOCATION,
    warehouse_id: null,
    position_detail: null,
    transit_batch_id: batchId,
    transit_destination: destination,
    transit_position: position,
    updated_at: now,
  };
}

// ============================================================================
// NOTULEN 6: IZIN LIHAT & INPUT HARGA (can_view_prices) per akun ADMIN_GUDANG
// Disimpan di record users (ikut sinkron). Saat izin OFF, formatRupiah() menampilkan "Rp •••"
// di seluruh UI dan kolom input harga disembunyikan (input kuantitas tetap jalan).
// ============================================================================
let priceVisible = true;

export function canUserViewPrices(user: UserRecord | null | undefined): boolean {
  if (!user) return true;
  if (user.role !== 'ADMIN_GUDANG') return true;
  return user.can_view_prices !== false;
}

export function canViewPrices(snapshot: AppDatabaseSnapshot | null | undefined): boolean {
  if (!snapshot) return priceVisible;
  return canUserViewPrices(getActiveUser(snapshot));
}

/** Dipanggil setiap snapshot dimuat agar formatRupiah() mengikuti izin user aktif. */
export function applyPriceVisibility(snapshot: AppDatabaseSnapshot | null | undefined) {
  priceVisible = canViewPrices(snapshot);
}

export const HIDDEN_PRICE_LABEL = 'Rp. •••';

/** Izin harga user aktif (mengikuti snapshot terakhir yang dimuat). */
export function isPriceVisible(): boolean {
  return priceVisible;
}

export async function setUserPricePermission(snapshot: AppDatabaseSnapshot, targetUserId: string, allowed: boolean) {
  const actor = getActiveUser(snapshot);
  assertRole(actor, ['OWNER'], 'Mengatur Izin Lihat & Input Harga');
  const target = snapshot.users.find((u) => u.user_id === targetUserId);
  if (!target) throw new Error('Pengguna tidak ditemukan.');
  await db.users.update(targetUserId, { can_view_prices: allowed });
}

/** Nama gudang default (awalnya "Gudang Utama"). */
export function getDefaultWarehouseName(): string {
  return defaultWarehouseName;
}

/** true bila lokasi adalah salah satu gudang (lokasi kosong dianggap gudang default — data lama). */
export function isWarehouseLocation(loc: string | null | undefined): boolean {
  return !loc || warehouseNameCache.has(loc);
}

export function getWarehouseIdByName(name: string | null | undefined): string | null {
  if (!name) return warehouseIdByName.get(defaultWarehouseName) || null;
  return warehouseIdByName.get(name) || null;
}

/** Daftar gudang: gudang default di urutan pertama. */
export function getWarehouses(snapshot: AppDatabaseSnapshot): WarehouseRecord[] {
  const list = snapshot.warehouses || [];
  return [...list].sort((a, b) =>
    a.is_default === b.is_default ? a.warehouse_name.localeCompare(b.warehouse_name) : a.is_default ? -1 : 1
  );
}

/** Lokasi barang dinormalkan: kosong -> gudang default. */
export function normalizeLocation(loc: string | null | undefined): string {
  return loc && loc.trim() ? loc : defaultWarehouseName;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDate(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  dt.setDate(dt.getDate() + Math.max(0, days));
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatShortDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '-';
  const d = new Date(isoOrDate.length === 10 ? `${isoOrDate}T00:00:00` : isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Notulen 8: angka dengan titik pemisah ribuan (1500000 → "1.500.000"). */
export function formatThousands(amount: number | string | null | undefined, maxDecimals = 0): string {
  const n = Number(amount || 0);
  if (!Number.isFinite(n)) return '0';
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: maxDecimals }).format(n);
}

/** Notulen 8: format Rupiah selalu "Rp. 1.500.000" (titik setelah Rp, titik pemisah ribuan). */
export function formatRupiah(amount: number): string {
  if (!priceVisible) return HIDDEN_PRICE_LABEL;
  const n = Math.round(Number(amount || 0));
  const abs = formatThousands(Math.abs(n));
  return n < 0 ? `-Rp. ${abs}` : `Rp. ${abs}`;
}

export function formatProjectStatusLabel(status: ProjectRecord['status']): string {
  if (status === 'BERJALAN') return 'Berjalan';
  if (status === 'TERJADWAL') return 'Terjadwal';
  return 'Selesai';
}

/** Notulen 7: ambil koordinat "lat,lng" dari link Google Maps (format @lat,lng / q= / ll= / destination=). */
export function extractMapsCoordinates(link: string | null | undefined): string | null {
  let text = (link || '').trim();
  if (!text) return null;
  try {
    text = decodeURIComponent(text);
  } catch {
    /* link tidak valid untuk di-decode: pakai apa adanya */
  }
  const patterns = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /[?&](?:q|query|ll|destination|daddr)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    /^(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)$/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) return `${m[1]},${m[2]}`;
  }
  return null;
}

/**
 * Notulen 7: selalu berupa URL RUTE navigasi Google Maps (dari lokasi user saat ini ke proyek).
 * Prioritas tujuan: koordinat dari link Maps proyek → alamat proyek → link Maps asli → nama proyek.
 */
export function getProjectMapsUrl(project: ProjectRecord): string {
  const dir = (dest: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
  const coords = extractMapsCoordinates(project.google_maps_link);
  if (coords) return dir(coords);
  if (project.address?.trim()) return dir(project.address.trim());
  if (project.google_maps_link?.trim()) return project.google_maps_link.trim();
  return dir(project.project_name);
}

/**
 * Notulen 11: URL rute Google Maps sebuah gudang (dari lokasi user saat ini). null bila gudang
 * belum punya link Google Maps — tombol Pin Lokasi tampil statis tanpa link.
 */
export function getWarehouseMapsUrl(w: Pick<WarehouseRecord, 'google_maps_url'> | null | undefined): string | null {
  const link = w?.google_maps_url?.trim();
  if (!link) return null;
  const coords = extractMapsCoordinates(link);
  if (coords) return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(coords)}`;
  return link;
}

export function getActiveUser(snapshot: AppDatabaseSnapshot): UserRecord | null {
  const activeId = snapshot.meta?.active_user_id;
  return (
    snapshot.users.find((u) => u.user_id === activeId) ||
    snapshot.users.find((u) => u.is_active) ||
    snapshot.users[0] ||
    null
  );
}

export function assertRole(user: UserRecord | null, allowed: UserRole[], actionLabel: string) {
  if (!user || !user.is_active) {
    throw new Error('Akun pengguna tidak aktif atau tidak ditemukan.');
  }
  // Update 3 Des 2026: ADMIN dapat mengakses semua data & aksi
  if (user.role === 'ADMIN') return;
  if (!allowed.includes(user.role)) {
    throw new Error(
      `Akses ditolak (${roleLabel(user.role)}): Aksi "${actionLabel}" khusus untuk role ${allowed.map(roleLabel).join(' / ')}.`
    );
  }
}

export function getUserName(snapshot: AppDatabaseSnapshot, userId: string | null | undefined): string {
  if (!userId) return '-';
  return snapshot.users.find((u) => u.user_id === userId)?.full_name || userId;
}

export function getProjectName(snapshot: AppDatabaseSnapshot, projectId: string | null | undefined): string {
  if (!projectId) return getDefaultWarehouseName();
  return snapshot.projects.find((p) => p.project_id === projectId)?.project_name || projectId;
}

// ============================================================================
// SKU & UNIT ID GENERATORS (Sections 6 & 7)
// ============================================================================

const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

export function extractConsonants(word: string, len = 3): string {
  const clean = word.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (!clean) return 'XXX'.slice(0, len);
  const consonants = clean.split('').filter((ch) => !VOWELS.has(ch));
  if (consonants.length >= len) {
    return consonants.slice(0, len).join('');
  }
  // Fallback when fewer than 3 consonants exist (e.g., "Alat" -> "ALT")
  const combined = [clean[0], ...clean.slice(1).split('').filter((ch) => !VOWELS.has(ch))];
  for (const ch of clean.slice(1)) {
    if (combined.length >= len) break;
    if (!combined.includes(ch)) combined.push(ch);
  }
  while (combined.length < len) combined.push('X');
  return combined.slice(0, len).join('');
}

export function extractColorCode(color: string): string {
  const clean = color.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (!clean) return 'STD';
  const first = clean[0];
  const restConsonants = clean
    .slice(1)
    .split('')
    .filter((ch) => !VOWELS.has(ch));
  const out = [first, ...restConsonants.slice(0, 2)];
  for (const ch of clean.slice(1)) {
    if (out.length >= 3) break;
    out.push(ch);
  }
  while (out.length < 3) out.push('X');
  return out.slice(0, 3).join('');
}

function parseNameWordAndDigits(assetName: string): { baseWord: string; digits: string | null } {
  const words = assetName
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, ''))
    .filter(Boolean);
  if (words.length === 0) return { baseWord: 'AST', digits: null };

  const lastWord = words[words.length - 1];
  const digitMatch = lastWord.match(/\d+/);
  if (digitMatch) {
    const digits = digitMatch[0].slice(0, 3).padStart(3, '0');
    const secondLast = words.length >= 2 ? words[words.length - 2] : lastWord;
    return { baseWord: secondLast, digits };
  }
  return { baseWord: lastWord, digits: null };
}

export function generateSkuCode(
  category: string,
  assetName: string,
  existingSkuIds: Set<string>
): string {
  const catFirstWord = category.trim().split(/\s+/)[0] || category;
  const catPart = extractConsonants(catFirstWord, 3);
  const { baseWord, digits } = parseNameWordAndDigits(assetName);
  const namePart = extractConsonants(baseWord, 3);
  const baseDigits = digits || '001';

  let candidate = `${catPart}-${namePart}-${baseDigits}`;
  if (!existingSkuIds.has(candidate)) return candidate;

  let seq = Number(baseDigits) || 1;
  while (existingSkuIds.has(candidate)) {
    seq += 1;
    candidate = `${catPart}-${namePart}-${String(seq).padStart(3, '0')}`;
  }
  return candidate;
}

export function generateUnitCodes(
  assetName: string,
  color: string,
  qty: number,
  existingUnitIds: Set<string>
): string[] {
  const { baseWord, digits } = parseNameWordAndDigits(assetName);
  const namePart = extractConsonants(baseWord, 3);
  const colorPart = extractColorCode(color);
  const results: string[] = [];

  if (digits) {
    const base = `${namePart}${colorPart}${digits}`;
    if (qty === 1 && !existingUnitIds.has(base) && !existingUnitIds.has(`${base}-01`)) {
      return [base];
    }
    let idx = 1;
    while (results.length < qty) {
      const candidate = `${base}-${String(idx).padStart(2, '0')}`;
      if (!existingUnitIds.has(candidate) && !results.includes(candidate)) {
        results.push(candidate);
      }
      idx += 1;
    }
    return results;
  }

  // No digits in name: BSCNVY001, BSCNVY002, ...
  const prefix = `${namePart}${colorPart}`;
  let seq = 1;
  while (results.length < qty) {
    const candidate = `${prefix}${String(seq).padStart(3, '0')}`;
    if (!existingUnitIds.has(candidate) && !results.includes(candidate)) {
      results.push(candidate);
    }
    seq += 1;
  }
  return results;
}

export function getSkuAggregateStats(
  sku: AssetRecord,
  assetUnits: AssetUnit[],
  // Update 3 Des 2026: cek "Baru Tiba" 12 jam (isFreshArrival) dari pemanggil yang punya snapshot
  isNewArrival: (u: AssetUnit) => boolean = (u) => u.arrival_status === 'Baru Tiba',
) {
  // Notulen 9: unit yang sudah di-Super Delete (Recycle Bin) tidak dihitung di daftar aktif
  const units = assetUnits.filter((u) => u.asset_id === sku.asset_id && !u.is_archived);
  const healthyUnits = units.filter((u) => u.condition_status === 'Sehat');
  const damagedUnits = units.filter((u) => u.condition_status === 'Rusak');
  const disposedUnits = units.filter(
    (u) => u.condition_status === 'Dibuang' || u.condition_status === 'Hilang'
  );
  const inProjectHealthy = healthyUnits.filter((u) => isProjectLocation(u.current_location));
  const inWarehouseHealthy = healthyUnits.filter((u) => isWarehouseLocation(u.current_location));
  const newArrivalUnits = healthyUnits.filter(isNewArrival);

  // Aggregate quantity and valuation ONLY count healthy/active units
  const healthyCount = healthyUnits.length;
  const aggregateValuation = healthyUnits.reduce(
    (sum, u) => sum + Number(u.purchase_price || sku.purchase_price || 0),
    0
  );

  // Determine location summary
  const locCounts = new Map<string, number>();
  for (const u of healthyUnits) {
    locCounts.set(u.current_location, (locCounts.get(u.current_location) || 0) + 1);
  }
  const locationSummary =
    locCounts.size > 0
      ? Array.from(locCounts.entries())
          .map(([loc, cnt]) => `${loc} (${cnt})`)
          .join(', ')
      : sku.last_location;

  let derivedStatus: AssetRecord['status'] = 'Sehat';
  if (healthyCount === 0 && damagedUnits.length > 0) derivedStatus = 'Rusak';
  else if (healthyCount === 0 && disposedUnits.length > 0) {
    derivedStatus = disposedUnits[0].condition_status;
  } else if (damagedUnits.length > 0) {
    derivedStatus = 'Rusak';
  }

  return {
    units,
    healthyUnits,
    damagedUnits,
    disposedUnits,
    inProjectHealthy,
    inWarehouseHealthy,
    newArrivalUnits,
    healthyCount,
    damagedCount: damagedUnits.length,
    aggregateValuation,
    locationSummary,
    derivedStatus,
  };
}

// ============================================================================
// DATABASE BOOTSTRAP, SEEDING & SCHEDULE EVALUATION
// ============================================================================

export async function seedIfEmpty(): Promise<void> {
  const userCount = await db.users.count();
  if (userCount > 0) return;

  const seed = createSeedBundle();
  await db.transaction(
    'rw',
    [
      db.users,
      db.assets,
      db.asset_units,
      db.materials,
      db.material_stocks,
      db.task_masters,
      db.task_master_requirements,
      db.work_progress_masters,
      db.progress_task_mappings,
      db.progress_master_requirements,
      db.projects,
      db.project_progress_instances,
      db.project_task_checklists,
      db.asset_movements,
      db.asset_disposal_requests,
      db.material_transactions,
      db.surat_jalan_batches,
      db.app_meta,
    ],
    async () => {
      await db.users.bulkPut(seed.users);
      await db.assets.bulkPut(seed.assets);
      await db.asset_units.bulkPut(seed.asset_units);
      await db.materials.bulkPut(seed.materials);
      await db.material_stocks.bulkPut(seed.material_stocks);
      await db.task_masters.bulkPut(seed.task_masters);
      await db.task_master_requirements.bulkPut(seed.task_master_requirements);
      await db.work_progress_masters.bulkPut(seed.work_progress_masters);
      await db.progress_task_mappings.bulkPut(seed.progress_task_mappings);
      await db.progress_master_requirements.bulkPut(seed.progress_master_requirements);
      await db.projects.bulkPut(seed.projects);
      await db.project_progress_instances.bulkPut(seed.project_progress_instances);
      await db.project_task_checklists.bulkPut(seed.project_task_checklists);
      await db.asset_movements.bulkPut(seed.asset_movements);
      await db.asset_disposal_requests.bulkPut(seed.asset_disposal_requests);
      await db.material_transactions.bulkPut(seed.material_transactions);
      await db.surat_jalan_batches.bulkPut(seed.surat_jalan_batches);
      await db.app_meta.put({ key: 'active_user_id', value: seed.users[0].user_id });
      await db.app_meta.put({ key: 'offline_simulated', value: false });
      await db.app_meta.put({ key: 'last_seen_history_at', value: '2026-11-25T16:00:00+08:00' });
    }
  );
}

/**
 * Update 3 Des 2026: Daftar Pengguna kini khusus role ADMIN. Mode lokal (QA di PC) yang belum punya akun ADMIN
 * mendapat 1 akun "Admin (Lokal)" agar Daftar Pengguna tetap bisa dibuka (pilih lewat ganti user).
 * Idempoten & non-destruktif. Mode online tidak disentuh (akun ADMIN diatur lewat migrasi Supabase).
 */
export async function ensureLocalAdminUser(): Promise<void> {
  if (isOnlineMode()) return;
  const users = await db.users.toArray();
  if (users.length === 0 || users.some((u) => u.role === 'ADMIN')) return;
  await db.users.put({
    user_id: '00000000-0000-4000-8000-0000000000ad',
    full_name: 'Admin (Lokal)',
    email: 'admin@gudanku.id',
    role: 'ADMIN',
    phone: '-',
    is_active: true,
    created_at: new Date().toISOString(),
  });
}

/** Pastikan data Notulen 3 & 4 (Master Kategori dst.) tersedia — idempoten, non-destruktif. */
export async function ensureNotulen34Data(): Promise<void> {
  const catCount = await db.master_categories.count();
  if (catCount > 0) return;
  await db.transaction(
    'rw',
    [db.master_categories, db.assets, db.materials, db.material_stocks],
    async (tx) => {
      await migrateToNotulen34(tx);
    }
  );
}

/** Pastikan data Notulen 5 (Gudang Utama, Master Posisi Akurat) tersedia — idempoten, non-destruktif. */
export async function ensureNotulen5Data(): Promise<void> {
  const whCount = await db.warehouses.count();
  const posCount = await db.accurate_positions.count();
  if (whCount > 0 && posCount > 0) return;
  await db.transaction(
    'rw',
    [db.warehouses, db.accurate_positions, db.asset_units, db.material_stocks],
    async (tx) => {
      await migrateToNotulen5(tx);
    }
  );
}

export async function resetDatabaseToSeed(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      await table.clear();
    }
  });
  await seedIfEmpty();
}

export function getEffectiveTaskDuration(
  task: Pick<TaskMaster, 'estimated_duration_days' | 'scale_by_land_area'>,
  project: Pick<ProjectRecord, 'land_area_m2'> | null | undefined
): number {
  const base = Math.max(1, Number(task.estimated_duration_days || 1));
  if (task.scale_by_land_area && project?.land_area_m2 && project.land_area_m2 > 0) {
    return Math.max(1, Math.ceil(base * (project.land_area_m2 / 100)));
  }
  return base;
}

async function evaluateScheduledProjects(todayStr: string): Promise<void> {
  // Staff RaB.Ku tidak menjalankan progres GudanKu: status proyek diubah perangkat Owner / Admin / Staff Gudang.
  const activeId = (await db.app_meta.get('active_user_id'))?.value;
  if (typeof activeId === 'string' && (await db.users.get(activeId))?.role === 'STAFF_RAB') return;
  const projects = await db.projects.toArray();
  const masters = (await db.work_progress_masters.toArray()).sort(
    (a, b) => a.sequence_order - b.sequence_order
  );
  if (masters.length === 0) return;

  const firstMaster = masters[0];
  const instances = await db.project_progress_instances.toArray();
  const mappings = await db.progress_task_mappings.toArray();
  const tasks = await db.task_masters.toArray();
  const taskReqs = await db.task_master_requirements.toArray();

  for (const proj of projects) {
    const hasInstances = instances.some((i) => i.project_id === proj.project_id);
    if (proj.status === 'TERJADWAL' && todayStr >= proj.start_date) {
      await db.projects.update(proj.project_id, { status: 'BERJALAN' });
      if (!hasInstances) {
        await instantiateProgressPhaseInDb(proj, firstMaster, proj.start_date, mappings, tasks, taskReqs);
      }
    } else if (proj.status === 'BERJALAN' && !hasInstances) {
      await instantiateProgressPhaseInDb(proj, firstMaster, proj.start_date, mappings, tasks, taskReqs);
    }
  }
}

async function instantiateProgressPhaseInDb(
  project: ProjectRecord,
  master: WorkProgressMaster,
  startedAt: string,
  mappings: Array<{ progress_master_id: string; task_master_id: string; task_order: number }>,
  tasks: TaskMaster[],
  taskReqs: TaskMasterRequirement[]
) {
  const instanceId = uuid();
  const linkedMappings = mappings
    .filter((m) => m.progress_master_id === master.progress_master_id)
    .sort((a, b) => a.task_order - b.task_order);

  let totalDays = 0;
  const checklists: ProjectTaskChecklist[] = [];

  for (const m of linkedMappings) {
    const task = tasks.find((t) => t.task_master_id === m.task_master_id);
    if (!task) continue;
    const effDuration = getEffectiveTaskDuration(task, project);
    totalDays += effDuration;
    const reqs = taskReqs.filter((r) => r.task_master_id === task.task_master_id);
    const toolsSummary =
      reqs.length > 0 ? reqs.map((r) => `${r.item_name} (${r.item_size})`).join(', ') : null;

    checklists.push({
      checklist_id: uuid(),
      instance_id: instanceId,
      task_master_id: task.task_master_id,
      task_name: task.task_name,
      task_detail: task.task_detail,
      tools_used: toolsSummary,
      estimated_duration_days: effDuration,
      scale_by_land_area: task.scale_by_land_area,
      is_done: false,
      completed_at: null,
      completed_by: null,
      // Update 3 Des 2026: sub-task & dependensi ikut tersalin ke proyek
      subtasks: (task.subtasks || []).map((st) => ({
        subtask_id: st.subtask_id,
        name: st.name,
        is_parallel: Boolean(st.is_parallel),
        subtask_master_id: st.subtask_master_id || null,
        room_master_ids: st.room_master_ids?.length ? [...st.room_master_ids] : null,
        is_done: false,
        completed_at: null,
        completed_by: null,
      })),
      // Update 4 Des 2026: dependensi diganti urutan langkah dari Master Progres Kerja (dibaca langsung, tidak disalin)
      room_master_ids: task.room_master_ids?.length ? [...task.room_master_ids] : null,
      // Update 5 Des 2026: pengawasan per ruangan ikut tersalin dari Master Task
      repeat_per_room: masterRepeatsPerRoom(task),
      room_checks: [],
    });
  }

  const instance: ProjectProgressInstance = {
    instance_id: instanceId,
    project_id: project.project_id,
    progress_master_id: master.progress_master_id,
    sequence_order: master.sequence_order,
    progress_name: master.progress_name,
    started_at: startedAt,
    due_date: addDaysToDate(startedAt, totalDays || master.duration_days),
    status: 'AKTIF',
    owner_confirmed_at: null,
  };

  await db.project_progress_instances.put(instance);
  if (checklists.length > 0) {
    await db.project_task_checklists.bulkPut(checklists);
  }
}

// Template tipe field wajib per tabel, diturunkan dari seed (field yang di seed selalu
// berupa string/number non-null dianggap wajib). Dipakai untuk menormalkan data lama.
let legacyTemplates: Record<string, Record<string, 'string' | 'number'>> | null = null;

function getLegacyTemplates(): Record<string, Record<string, 'string' | 'number'>> {
  if (legacyTemplates) return legacyTemplates;
  const seed = createSeedBundle() as unknown as Record<string, Array<Record<string, unknown>>>;
  const out: Record<string, Record<string, 'string' | 'number'>> = {};
  for (const [table, rows] of Object.entries(seed)) {
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const tpl: Record<string, 'string' | 'number'> = {};
    const keys = new Set(rows.flatMap((r) => Object.keys(r)));
    for (const k of keys) {
      const types = new Set(rows.map((r) => (r[k] === null || r[k] === undefined ? 'null' : typeof r[k])));
      if (types.size === 1 && (types.has('string') || types.has('number'))) {
        tpl[k] = types.has('string') ? 'string' : 'number';
      }
    }
    out[table] = tpl;
  }
  legacyTemplates = out;
  return out;
}

function normalizeLegacyRows(table: string, rows: Array<Record<string, unknown>>): void {
  const tpl = getLegacyTemplates()[table];
  if (!tpl) return;
  for (const rec of rows) {
    if (!rec || typeof rec !== 'object') continue;
    const fallbackTs =
      (typeof rec.updated_at === 'string' && rec.updated_at) ||
      (typeof rec.created_at === 'string' && rec.created_at) ||
      (typeof rec.purchase_date === 'string' && rec.purchase_date) ||
      '';
    for (const [k, t] of Object.entries(tpl)) {
      const v = rec[k];
      if (t === 'string') {
        if (v === null || v === undefined) rec[k] = k === 'created_at' || k === 'updated_at' ? fallbackTs : '';
        else if (typeof v !== 'string') rec[k] = String(v);
      } else if (v === null || v === undefined || Number.isNaN(Number(v))) {
        rec[k] = 0;
      } else if (typeof v !== 'number') {
        rec[k] = Number(v);
      }
    }
  }
}

export async function loadFullSnapshot(): Promise<AppDatabaseSnapshot> {
  await seedIfEmpty();
  try {
    await ensureNotulen34Data();
  } catch (err) {
    console.warn('[GudanKu] Migrasi Notulen 3 & 4 gagal:', err);
  }
  try {
    await ensureNotulen5Data();
  } catch (err) {
    console.warn('[GudanKu] Migrasi Notulen 5 gagal:', err);
  }
  try {
    await ensureNotulen9Scales();
  } catch (err) {
    console.warn('[GudanKu] Seed Master Skala Satuan gagal:', err);
  }
  try {
    await ensureNotulen10ManualScale();
  } catch (err) {
    console.warn('[GudanKu] Seed skala Manual gagal:', err);
  }
  try {
    await ensureLocalAdminUser();
  } catch (err) {
    console.warn('[GudanKu] Tambah akun ADMIN lokal gagal:', err);
  }
  const metaRows = await db.app_meta.toArray();
  const meta: Record<string, string | boolean> = Object.fromEntries(metaRows.map((m) => [m.key, m.value]));
  const simulatedDate =
    typeof meta.simulated_today === 'string' && meta.simulated_today ? meta.simulated_today : getTodayIsoDate();
  await evaluateScheduledProjects(simulatedDate);

  const [
    users,
    task_masters,
    task_master_requirements,
    work_progress_masters,
    progress_task_mappings,
    progress_master_requirements,
    projects,
    project_progress_instances,
    project_task_checklists,
    assets,
    asset_units,
    asset_movements,
    asset_disposal_requests,
    materials,
    material_stocks,
    material_transactions,
    surat_jalan_batches,
    offline_sync_queue,
    master_categories,
    asset_repairs,
    project_unit_requests,
    warehouses,
    accurate_positions,
    price_references,
    proc_suppliers,
    proc_purchase_requests,
    proc_pr_items,
    proc_purchase_orders,
    proc_po_items,
    proc_po_receipt_links,
    unloading_discrepancies,
    media_retention_logs,
    master_unit_scales,
    room_masters,
    project_rooms,
    subtask_masters,
    floor_masters,
  ] = await Promise.all([
    db.users.toArray(),
    db.task_masters.toArray(),
    db.task_master_requirements.toArray(),
    db.work_progress_masters.toArray(),
    db.progress_task_mappings.toArray(),
    db.progress_master_requirements.toArray(),
    db.projects.toArray(),
    db.project_progress_instances.toArray(),
    db.project_task_checklists.toArray(),
    db.assets.toArray(),
    db.asset_units.toArray(),
    db.asset_movements.toArray(),
    db.asset_disposal_requests.toArray(),
    db.materials.toArray(),
    db.material_stocks.toArray(),
    db.material_transactions.toArray(),
    db.surat_jalan_batches.toArray(),
    db.offline_sync_queue.toArray(),
    db.master_categories.toArray(),
    db.asset_repairs.toArray(),
    db.project_unit_requests.toArray(),
    db.warehouses.toArray(),
    db.accurate_positions.toArray(),
    db.price_references.toArray(),
    db.proc_suppliers.toArray(),
    db.proc_purchase_requests.toArray(),
    db.proc_pr_items.toArray(),
    db.proc_purchase_orders.toArray(),
    db.proc_po_items.toArray(),
    db.proc_po_receipt_links.toArray(),
    db.unloading_discrepancies.toArray(),
    db.media_retention_logs.toArray(),
    db.master_unit_scales.toArray(),
    db.room_masters.toArray(),
    db.project_rooms.toArray(),
    db.subtask_masters.toArray(),
    db.floor_masters.toArray(),
  ]);

  setWarehouseCache(warehouses);
  // Self-heal warehouse_id: unit/batch di gudang selalu terhubung ke warehouse_id gudangnya.
  try {
    const unitFix: AssetUnit[] = [];
    for (const u of asset_units) {
      const id = isWarehouseLocation(u.current_location) ? getWarehouseIdByName(normalizeLocation(u.current_location)) : null;
      if ((u.warehouse_id || null) !== id) {
        u.warehouse_id = id;
        unitFix.push(u);
      }
    }
    const stockFix: MaterialStock[] = [];
    for (const st of material_stocks) {
      const id = isWarehouseLocation(st.location_name) ? getWarehouseIdByName(normalizeLocation(st.location_name)) : null;
      if ((st.warehouse_id || null) !== id) {
        st.warehouse_id = id;
        stockFix.push(st);
      }
    }
    if (unitFix.length > 0) await db.asset_units.bulkPut(unitFix);
    if (stockFix.length > 0) await db.material_stocks.bulkPut(stockFix);
  } catch (err) {
    console.warn('[GudanKu] Sinkron warehouse_id gagal:', err);
  }

  // Normalisasi data lama (QA update 1 / input manual) agar field teks yang dipakai
  // untuk sort/search tidak pernah undefined/null — mencegah "Application error".
  const legacyTables: Record<string, unknown[]> = {
    users, task_masters, task_master_requirements, work_progress_masters, progress_task_mappings,
    progress_master_requirements, projects, project_progress_instances, project_task_checklists,
    assets, asset_units, asset_movements, asset_disposal_requests, materials, material_stocks,
    material_transactions, surat_jalan_batches, offline_sync_queue,
  };
  try {
    for (const [name, rows] of Object.entries(legacyTables)) {
      normalizeLegacyRows(name, rows as Array<Record<string, unknown>>);
    }
  } catch (err) {
    console.warn('[GudanKu] Normalisasi data lama gagal:', err);
  }

  const snap: AppDatabaseSnapshot = {
    users,
    // Notulen 11: task yang sudah di-Merge ke task lain disembunyikan (riwayatnya tetap di database)
    task_masters: task_masters.filter((t) => !t.merged_into_task_id),
    task_master_requirements,
    work_progress_masters: work_progress_masters.sort((a, b) => a.sequence_order - b.sequence_order),
    progress_task_mappings,
    progress_master_requirements,
    projects,
    project_progress_instances,
    project_task_checklists,
    assets,
    asset_units,
    asset_movements,
    asset_disposal_requests,
    materials,
    material_stocks,
    material_transactions,
    surat_jalan_batches,
    offline_sync_queue,
    master_categories: master_categories.sort((a, b) =>
      a.category_type === b.category_type
        ? a.created_at.localeCompare(b.created_at)
        : a.category_type === 'ASET'
        ? -1
        : 1
    ),
    asset_repairs,
    project_unit_requests,
    warehouses,
    accurate_positions,
    price_references,
    proc_suppliers: proc_suppliers.sort((a, b) => a.supplier_name.localeCompare(b.supplier_name)),
    proc_purchase_requests: proc_purchase_requests.sort((a, b) => b.created_at.localeCompare(a.created_at)),
    proc_pr_items,
    proc_purchase_orders: proc_purchase_orders.sort((a, b) => b.created_at.localeCompare(a.created_at)),
    proc_po_items,
    proc_po_receipt_links,
    unloading_discrepancies: unloading_discrepancies.sort((a, b) => b.created_at.localeCompare(a.created_at)),
    media_retention_logs,
    master_unit_scales: master_unit_scales.sort(
      (a, b) => a.item_scope.localeCompare(b.item_scope) || a.scale_name.localeCompare(b.scale_name)
    ),
    room_masters: room_masters.sort((a, b) => (a.room_name || '').localeCompare(b.room_name || '')),
    project_rooms: project_rooms.sort((a, b) => (a.room_name || '').localeCompare(b.room_name || '')),
    subtask_masters: subtask_masters.sort((a, b) => (a.subtask_name || '').localeCompare(b.subtask_name || '')),
    floor_masters: floor_masters.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.floor_name || '').localeCompare(b.floor_name || '')),
    meta,
  };
  applyPriceVisibility(snap);
  return snap;
}

export function getEffectiveToday(snapshot: AppDatabaseSnapshot): string {
  const sim = snapshot.meta?.simulated_today;
  return typeof sim === 'string' && sim.length === 10 ? sim : getTodayIsoDate();
}

export async function setSimulatedToday(dateStr: string | null): Promise<void> {
  if (!dateStr) await db.app_meta.delete('simulated_today');
  else await db.app_meta.put({ key: 'simulated_today', value: dateStr });
}

export async function switchActiveUser(userId: string): Promise<void> {
  await db.app_meta.put({ key: 'active_user_id', value: userId });
}

export async function setOfflineSimulation(enabled: boolean): Promise<void> {
  await db.app_meta.put({ key: 'offline_simulated', value: enabled });
}

export async function saveSupabaseSettings(url: string, anonKey: string): Promise<void> {
  await db.app_meta.put({ key: 'supabase_url', value: url.trim() });
  await db.app_meta.put({ key: 'supabase_anon_key', value: anonKey.trim() });
}

export async function markHistorySeen(): Promise<void> {
  await db.app_meta.put({ key: 'last_seen_history_at', value: new Date().toISOString() });
}

export async function markIdleSuggestionsSeen(keys: string[]): Promise<void> {
  await db.app_meta.put({ key: 'seen_idle_keys', value: JSON.stringify(keys) });
}

export function getUnseenHistoryCount(snapshot: AppDatabaseSnapshot): number {
  const lastSeen = typeof snapshot.meta?.last_seen_history_at === 'string' ? snapshot.meta.last_seen_history_at : '';
  if (!lastSeen) return snapshot.surat_jalan_batches.length;
  return snapshot.surat_jalan_batches.filter((b) => b.created_at > lastSeen).length;
}

// ============================================================================
// DEDUPLICATION ("DIBACA SATU") & PROJECT INVENTORY (+1 SKIP RULE)
// ============================================================================

function getReqCanonicalKey(req: {
  item_type: ItemType;
  asset_id: string | null;
  material_id: string | null;
  item_name: string;
  item_size: string;
}): string {
  if (req.asset_id) return `ASET:${req.asset_id}`;
  if (req.material_id) return `MATERIAL:${req.material_id}`;
  return `${req.item_type}:${req.item_name.trim().toLowerCase()}|${req.item_size.trim().toLowerCase()}`;
}

export function computeProgressDeduplicatedRequirements(
  snapshot: AppDatabaseSnapshot,
  progressMasterId: string
): DeduplicatedRequirement[] {
  const map = new Map<string, DeduplicatedRequirement>();

  const mergeReq = (
    req: {
      item_type: ItemType;
      asset_id: string | null;
      material_id: string | null;
      item_name: string;
      item_size: string;
      qty_required: number;
      unit: string;
    },
    sourceLabel: string
  ) => {
    const key = getReqCanonicalKey(req);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        item_type: req.item_type,
        asset_id: req.asset_id,
        material_id: req.material_id,
        item_name: req.item_name,
        item_size: req.item_size,
        // Update 4 Des 2026: jumlah kebutuhan tidak lagi diisi → cukup "harus ada di proyek" (1)
        qty_required: 1,
        unit: req.item_type === 'ASET' ? 'Unit' : req.unit,
        sources: [sourceLabel],
      });
    } else {
      if (!existing.sources.includes(sourceLabel)) existing.sources.push(sourceLabel);
    }
  };

  const mappings = snapshot.progress_task_mappings
    .filter((m) => m.progress_master_id === progressMasterId)
    .sort((a, b) => a.task_order - b.task_order);

  for (const m of mappings) {
    const task = snapshot.task_masters.find((t) => t.task_master_id === m.task_master_id);
    const tReqs = snapshot.task_master_requirements.filter((r) => r.task_master_id === m.task_master_id);
    for (const r of tReqs) {
      mergeReq(r, task ? `Task: ${task.task_name}` : 'Task');
    }
  }

  const pReqs = snapshot.progress_master_requirements.filter(
    (r) => r.progress_master_id === progressMasterId
  );
  for (const r of pReqs) {
    const parent = r.parent_task_master_id
      ? snapshot.task_masters.find((t) => t.task_master_id === r.parent_task_master_id)
      : undefined;
    mergeReq(r, parent ? `Task: ${parent.task_name}` : 'Input Progres Langsung');
  }

  return Array.from(map.values());
}

export function getProjectMaterialBalance(
  snapshot: AppDatabaseSnapshot,
  projectId: string,
  materialId: string
): number {
  const projectName = getProjectName(snapshot, projectId);
  const directStock = snapshot.material_stocks
    .filter((s) => s.material_id === materialId && s.location_name === projectName)
    .reduce((sum, s) => sum + s.qty_available, 0);

  const trxs = snapshot.material_transactions.filter(
    (t) => t.project_id === projectId && t.material_id === materialId
  );
  const issued = trxs
    // Notulen 6: kiriman yang belum di-cross-check belum menambah saldo proyek tujuan
    .filter((t) => t.trx_type === 'KELUAR_PROYEK' && t.crosscheck_status !== 'MENUNGGU_CROSSCHECK')
    .reduce((s, t) => s + Number(t.quantity || 0), 0);
  const returned = trxs
    .filter((t) => t.trx_type === 'RETUR_SISA_PROYEK')
    .reduce((s, t) => s + Number(t.quantity || 0), 0);
  // Opname Proyek: selisih fisik vs sistem (negatif = terpakai/hilang, positif = lebih)
  const opnameAdj = trxs
    .filter((t) => t.trx_type === 'OPNAME_PROYEK')
    .reduce((s, t) => s + Number(t.quantity || 0), 0);

  return Math.max(0, Math.max(0, issued - returned) + directStock + opnameAdj);
}

/**
 * Task berjalan di proyek yang memakai material ini (syarat Opname Proyek).
 * Berjalan = task di fase progres berstatus AKTIF. Cocok bila kebutuhan Master Task memuat
 * material_id yang sama, atau nama kebutuhan material ada di nama material (mis. "Semen" ↔ "Semen Gresik 40kg").
 */
export function getRunningTasksForMaterial(
  snapshot: AppDatabaseSnapshot,
  projectId: string,
  materialId: string
): Array<{ checklist: ProjectTaskChecklist; instance: ProjectProgressInstance }> {
  const mat = snapshot.materials.find((m) => m.material_id === materialId);
  if (!mat) return [];
  const matName = mat.material_name.trim().toLowerCase();
  const usesMaterial = new Set(
    snapshot.task_master_requirements
      .filter((r) => {
        if (r.item_type !== 'MATERIAL') return false;
        if (r.material_id) return r.material_id === materialId;
        const reqName = (r.item_name || '').trim().toLowerCase();
        return reqName.length >= 3 && (matName.includes(reqName) || reqName.includes(matName));
      })
      .map((r) => r.task_master_id)
  );
  const active = snapshot.project_progress_instances.filter((i) => i.project_id === projectId && i.status === 'AKTIF');
  const out: Array<{ checklist: ProjectTaskChecklist; instance: ProjectProgressInstance }> = [];
  for (const instance of active) {
    for (const checklist of snapshot.project_task_checklists) {
      if (checklist.instance_id === instance.instance_id && usesMaterial.has(checklist.task_master_id)) {
        out.push({ checklist, instance });
      }
    }
  }
  return out;
}

export function getAssetQtyAtProject(
  snapshot: AppDatabaseSnapshot,
  projectName: string,
  assetId: string
): number {
  return snapshot.asset_units.filter(
    (u) =>
      u.asset_id === assetId &&
      u.current_location === projectName &&
      u.condition_status === 'Sehat'
  ).length;
}

export function getAllHealthyUnitsCountAtProject(
  snapshot: AppDatabaseSnapshot,
  projectName: string
): number {
  return snapshot.asset_units.filter(
    (u) => u.current_location === projectName && u.condition_status === 'Sehat'
  ).length;
}

export function getActiveExtraUnitRequests(
  snapshot: AppDatabaseSnapshot,
  projectId: string
): ProjectUnitRequest[] {
  return (snapshot.project_unit_requests || []).filter(
    (r) => r.project_id === projectId && r.status === 'AKTIF'
  );
}

/**
 * Kebutuhan fase aktif + Smart Stock Check (Notulen 3 A.2):
 * - Aset: cek dulu unit Sehat SKU tsb di Barang di Proyek. Jika cukup -> "Tersedia di Proyek"
 *   (tidak memicu Urgent / pengiriman ganda).
 * - "+ Minta Unit Tambahan" (kerja paralel) menambah jumlah kebutuhan unit SKU tsb.
 */
export function computeProjectRequirementStatuses(
  snapshot: AppDatabaseSnapshot,
  project: ProjectRecord,
  progressMasterId: string
): ProjectRequirementStatus[] {
  const dedup = computeProgressDeduplicatedRequirements(snapshot, progressMasterId);
  const extras = getActiveExtraUnitRequests(snapshot, project.project_id);
  const extraByAsset = new Map<string, number>();
  for (const ex of extras) {
    extraByAsset.set(ex.asset_id, (extraByAsset.get(ex.asset_id) || 0) + Number(ex.qty_extra || 0));
  }

  const rows: ProjectRequirementStatus[] = dedup.map((req) => {
    if (req.item_type === 'MATERIAL' && req.material_id) {
      const mat = snapshot.materials.find((m) => m.material_id === req.material_id);
      const baseBal = getProjectMaterialBalance(snapshot, project.project_id, req.material_id);
      // Update 4 Des 2026: tanpa jumlah → terpenuhi bila material sudah ada di proyek
      void mat;
      const fulfilled = baseBal > 0;
      return {
        ...req,
        qty_at_project: baseBal,
        is_fulfilled: fulfilled,
        urgency_status: fulfilled ? 'TERPENUHI' : 'URGENT',
      };
    }

    let qtyAtProj = 0;
    let standby = false;
    let extra = 0;
    if (req.item_type === 'ASET' && req.asset_id) {
      qtyAtProj = getAssetQtyAtProject(snapshot, project.project_name, req.asset_id);
      standby = Boolean(snapshot.assets.find((a) => a.asset_id === req.asset_id)?.is_project_standby);
      extra = extraByAsset.get(req.asset_id) || 0;
      extraByAsset.delete(req.asset_id);
    }
    const totalNeed = Number(req.qty_required) + extra;
    const fulfilled = qtyAtProj >= totalNeed;
    return {
      ...req,
      qty_required: totalNeed,
      sources: extra > 0 ? [...req.sources, `Minta Unit Tambahan (+${extra})`] : req.sources,
      qty_at_project: qtyAtProj,
      is_fulfilled: fulfilled,
      urgency_status: fulfilled ? (req.item_type === 'ASET' ? 'TERSEDIA_DI_PROYEK' : 'TERPENUHI') : 'URGENT',
      qty_extra_requested: extra,
      is_standby: standby,
    };
  });

  // Permintaan unit tambahan untuk SKU yang tidak ada di daftar kebutuhan fase aktif
  for (const [assetId, extra] of extraByAsset.entries()) {
    const sku = snapshot.assets.find((a) => a.asset_id === assetId);
    if (!sku || extra <= 0) continue;
    const qtyAtProj = getAssetQtyAtProject(snapshot, project.project_name, assetId);
    const fulfilled = qtyAtProj >= extra;
    rows.push({
      key: `ASET:${assetId}`,
      item_type: 'ASET',
      asset_id: assetId,
      material_id: null,
      item_name: sku.asset_name,
      item_size: sku.size,
      qty_required: extra,
      unit: 'Unit',
      sources: [`Minta Unit Tambahan (+${extra})`],
      qty_at_project: qtyAtProj,
      is_fulfilled: fulfilled,
      urgency_status: fulfilled ? 'TERSEDIA_DI_PROYEK' : 'URGENT',
      qty_extra_requested: extra,
      is_standby: Boolean(sku.is_project_standby),
    });
  }
  return rows;
}

export function formatUrgencyLabel(status: ProjectRequirementStatus['urgency_status']): string {
  if (status === 'URGENT') return 'Urgent';
  if (status === 'TERSEDIA_DI_PROYEK') return 'Tersedia di Proyek';
  return 'Terpenuhi';
}

export function computeIdleReturnSuggestions(
  snapshot: AppDatabaseSnapshot,
  project: ProjectRecord
): IdleReturnSuggestion[] {
  // Proyek Selesai: SEMUA barang di proyek (termasuk Alat Stand-by) disarankan kembali ke Gudang
  if (project.status === 'SELESAI') {
    const out: IdleReturnSuggestion[] = [];
    for (const sku of snapshot.assets) {
      const qty = getAssetQtyAtProject(snapshot, project.project_name, sku.asset_id);
      if (qty <= 0) continue;
      out.push({
        key: `ASET:${sku.asset_id}`,
        item_type: 'ASET',
        asset_id: sku.asset_id,
        material_id: null,
        item_name: sku.asset_name,
        item_size: sku.size,
        qty_at_project: qty,
        unit: 'Unit',
        project_id: project.project_id,
        project_name: project.project_name,
        reason: sku.is_project_standby
          ? 'Proyek sudah Selesai — Alat Stand-by Proyek kini wajib dikembalikan ke Gudang.'
          : 'Proyek sudah Selesai — kembalikan ke Gudang.',
      });
    }
    for (const mat of snapshot.materials) {
      const bal = getProjectMaterialBalance(snapshot, project.project_id, mat.material_id);
      if (bal <= 0) continue;
      out.push({
        key: `MATERIAL:${mat.material_id}`,
        item_type: 'MATERIAL',
        asset_id: null,
        material_id: mat.material_id,
        item_name: mat.material_name,
        item_size: mat.size,
        qty_at_project: bal,
        unit: getBaseUnitLabel(mat),
        project_id: project.project_id,
        project_name: project.project_name,
        reason: 'Proyek sudah Selesai — kembalikan sisa material ke Gudang.',
      });
    }
    return out;
  }

  const instances = snapshot.project_progress_instances
    .filter((i) => i.project_id === project.project_id)
    .sort((a, b) => a.sequence_order - b.sequence_order);

  const completed = instances.filter((i) => i.status === 'SELESAI');
  if (completed.length === 0) return [];

  const lastCompletedSeq = Math.max(...completed.map((c) => c.sequence_order));
  const futureMasters = snapshot.work_progress_masters
    .filter((w) => w.sequence_order > lastCompletedSeq)
    .sort((a, b) => a.sequence_order - b.sequence_order);

  if (futureMasters.length < 3) return [];

  const plusOnePhase = futureMasters[0];
  const afterPlusOnePhases = futureMasters.slice(1);

  const plusOneReqs = new Set(
    computeProgressDeduplicatedRequirements(snapshot, plusOnePhase.progress_master_id).map((r) => r.key)
  );
  const afterReqSets = afterPlusOnePhases.map((pm) => ({
    keys: new Set(
      computeProgressDeduplicatedRequirements(snapshot, pm.progress_master_id).map((r) => r.key)
    ),
  }));

  const suggestions: IdleReturnSuggestion[] = [];

  for (const sku of snapshot.assets) {
    // Alat Stand-by Proyek tetap tinggal di proyek selama proyek Berjalan (dikecualikan dari +1 skip rule)
    if (sku.is_project_standby) continue;
    const qtyAtProj = getAssetQtyAtProject(snapshot, project.project_name, sku.asset_id);
    if (qtyAtProj <= 0) continue;

    const key = `ASET:${sku.asset_id}`;
    if (plusOneReqs.has(key)) continue;

    let consecutiveUnused = 0;
    for (const phaseSet of afterReqSets) {
      if (!phaseSet.keys.has(key)) consecutiveUnused += 1;
      else break;
    }

    if (consecutiveUnused >= 2) {
      suggestions.push({
        key,
        item_type: 'ASET',
        asset_id: sku.asset_id,
        material_id: null,
        item_name: sku.asset_name,
        item_size: sku.size,
        qty_at_project: qtyAtProj,
        unit: 'Unit',
        project_id: project.project_id,
        project_name: project.project_name,
        reason: `Tidak dipakai di fase +1 (${plusOnePhase.progress_name}) maupun ${consecutiveUnused} fase berikutnya.`,
      });
    }
  }

  for (const mat of snapshot.materials) {
    const bal = getProjectMaterialBalance(snapshot, project.project_id, mat.material_id);
    if (bal <= 0) continue;
    const key = `MATERIAL:${mat.material_id}`;
    if (plusOneReqs.has(key)) continue;

    let consecutiveUnused = 0;
    for (const phaseSet of afterReqSets) {
      if (!phaseSet.keys.has(key)) consecutiveUnused += 1;
      else break;
    }

    if (consecutiveUnused >= 2) {
      suggestions.push({
        key,
        item_type: 'MATERIAL',
        asset_id: null,
        material_id: mat.material_id,
        item_name: mat.material_name,
        item_size: mat.size,
        qty_at_project: bal,
        unit: getBaseUnitLabel(mat),
        project_id: project.project_id,
        project_name: project.project_name,
        reason: `Tidak dipakai di fase +1 (${plusOnePhase.progress_name}) maupun ${consecutiveUnused} fase berikutnya.`,
      });
    }
  }

  return suggestions;
}

// ============================================================================
// MATERIAL TIERED UNIT CONVERSION & FIFO ALLOCATION
// ============================================================================

export function getBaseUnitLabel(mat: MaterialRecord | undefined): string {
  if (!mat) return 'Biji';
  const packs = Number(mat.packs_per_box || 1);
  const pcs = Number(mat.pcs_per_pack || 1);
  const hasSub = packs > 1 || pcs > 1;
  if (!hasSub) return mat.purchase_unit;
  // Notulen 9: material dengan Master Skala Satuan memakai nama satuan dari skala (Lonjor, Liter, Biji, ...)
  if (mat.level_2_unit) return pcs > 1 ? mat.level_3_unit || 'Biji' : mat.level_2_unit;
  return 'Biji';
}

export function getSelectableUnits(mat: MaterialRecord | undefined): string[] {
  if (!mat) return ['Biji'];
  const units: string[] = [];
  if (mat.level_2_unit) {
    // Notulen 9: satuan berjenjang dari Master Skala Satuan
    units.push(mat.purchase_unit);
    if (mat.packs_per_box > 1) units.push(mat.level_2_unit);
    if (mat.pcs_per_pack > 1) units.push(mat.level_3_unit || 'Biji');
  } else if (mat.purchase_unit === 'Box') {
    units.push('Box');
    if (mat.packs_per_box > 1 || mat.pcs_per_pack > 1) units.push('Pack');
    if (mat.pcs_per_pack > 1 || mat.packs_per_box > 1) units.push('Biji');
  } else if (mat.purchase_unit === 'Dus') {
    units.push('Dus');
    if (mat.pcs_per_pack > 1) units.push('Biji');
  } else {
    units.push(mat.purchase_unit);
  }
  return Array.from(new Set(units));
}

export function convertToBasePcs(mat: MaterialRecord, qty: number, unit: string): number {
  const n = Number(qty || 0);
  if (n <= 0) return 0;
  const packs = Math.max(1, Number(mat.packs_per_box || 1));
  const pcs = Math.max(1, Number(mat.pcs_per_pack || 1));
  if (unit === mat.purchase_unit || unit === 'Box' || unit === 'Dus') return n * packs * pcs;
  if (unit === 'Pack' || (mat.level_2_unit && unit === mat.level_2_unit)) return n * pcs;
  return n;
}

export function formatPcsBreakdown(mat: MaterialRecord, totalBase: number): string {
  const total = Math.max(0, Number(totalBase || 0));
  const baseLabel = getBaseUnitLabel(mat);
  const packs = Math.max(1, Number(mat.packs_per_box || 1));
  const pcs = Math.max(1, Number(mat.pcs_per_pack || 1));
  const perPurchase = packs * pcs;
  if (perPurchase <= 1) return `${total} ${baseLabel}`;
  // Update 10 Des 2026: konversi tidak pasti (hebel) — stok tetap dibaca per Biji, Kubik hanya perkiraan
  if (mat.uncertain_conversion) {
    return `${total.toLocaleString('id-ID')} ${baseLabel} (±${(Math.round((total / perPurchase) * 100) / 100).toLocaleString('id-ID')} ${mat.purchase_unit})`;
  }

  const boxes = Math.floor(total / perPurchase);
  const remAfterBox = total % perPurchase;
  const packCount = pcs > 1 ? Math.floor(remAfterBox / pcs) : 0;
  const biji = pcs > 1 ? remAfterBox % pcs : remAfterBox;

  const parts: string[] = [];
  if (boxes > 0) parts.push(`${boxes} ${mat.purchase_unit}`);
  if (packCount > 0 && packs > 1) parts.push(`${packCount} ${getLevel2Label(mat)}`);
  if (biji > 0 || parts.length === 0) parts.push(`${biji} ${baseLabel}`);

  return `${total} ${baseLabel} (${parts.join(' · ')})`;
}

export function getUnitPricePerBase(mat: MaterialRecord): number {
  const denom = Math.max(1, mat.packs_per_box) * Math.max(1, mat.pcs_per_pack);
  return Math.round((Number(mat.harga_beli_terakhir || 0) / denom) * 100) / 100;
}

/** Total stok material di gudang. `location` = nama gudang tertentu; kosong = semua gudang. */
export function getMaterialAvailableTotal(materialId: string, stocks: MaterialStock[], location?: string | null): number {
  return stocks
    .filter(
      (s) =>
        s.material_id === materialId &&
        (location ? normalizeLocation(s.location_name) === location : isWarehouseLocation(s.location_name))
    )
    .reduce((sum, s) => sum + Number(s.qty_available || 0), 0);
}

export function getStockEntryDate(s: MaterialStock): string {
  return (s.entry_date || s.received_at || s.updated_at || '').slice(0, 10);
}

/** Lokasi pengambilan yang mudah dibaca: "Gudang Utama · Rak A-02 · di gudang bagian depan". */
export function describeStockLocation(s: MaterialStock): string {
  const parts = [normalizeLocation(s.location_name)];
  if (s.rack_location && s.rack_location !== s.position_detail) parts.push(s.rack_location);
  if (s.position_detail) parts.push(s.position_detail);
  return parts.join(' · ');
}

/**
 * Batch material di gudang yang masih ada stok, diurutkan sesuai metode (FIFO = tanggal masuk terlama).
 * `location` = nama gudang asal (Notulen 5 multi-gudang); kosong = semua gudang.
 */
export function getWarehouseBatchesInOrder(
  materialId: string,
  stocks: MaterialStock[],
  fifo: boolean,
  location?: string | null
): MaterialStock[] {
  return stocks
    .filter(
      (s) =>
        s.material_id === materialId &&
        s.qty_available > 0 &&
        (location ? normalizeLocation(s.location_name) === location : isWarehouseLocation(s.location_name))
    )
    .sort((a, b) => {
      if (fifo) {
        const d = getStockEntryDate(a).localeCompare(getStockEntryDate(b));
        if (d !== 0) return d;
        return (a.received_at || a.updated_at).localeCompare(b.received_at || b.updated_at);
      }
      const pA = a.stock_source === 'SISA_PROYEK' ? 0 : 1;
      const pB = b.stock_source === 'SISA_PROYEK' ? 0 : 1;
      if (pA !== pB) return pA - pB;
      return a.updated_at.localeCompare(b.updated_at);
    });
}

export function previewMaterialAllocation(
  materialId: string,
  neededBaseQty: number,
  stocks: MaterialStock[],
  opts: { fifo?: boolean; preferredStockId?: string | null; location?: string | null } = {}
) {
  const needed = Number(neededBaseQty || 0);
  const ordered = getWarehouseBatchesInOrder(materialId, stocks, Boolean(opts.fifo), opts.location || null);
  const oldest = ordered[0] || null;
  if (needed <= 0) {
    return {
      allocations: [],
      fulfilled: 0,
      shortfall: 0,
      totalAvailable: 0,
      oldestStockId: oldest?.stock_id || null,
      usesNewerBatch: false,
    };
  }

  let sortedBuckets = ordered;
  if (opts.preferredStockId) {
    const pref = ordered.find((s) => s.stock_id === opts.preferredStockId);
    if (pref) sortedBuckets = [pref, ...ordered.filter((s) => s.stock_id !== pref.stock_id)];
  }
  // Peringatan FIFO: admin memilih batch yang lebih baru padahal batch lama masih ada stok
  const usesNewerBatch = Boolean(
    opts.fifo &&
      opts.preferredStockId &&
      oldest &&
      opts.preferredStockId !== oldest.stock_id &&
      sortedBuckets[0]?.stock_id === opts.preferredStockId &&
      getStockEntryDate(sortedBuckets[0]) > getStockEntryDate(oldest)
  );

  const totalAvailable = sortedBuckets.reduce((s, b) => s + b.qty_available, 0);
  let remaining = needed;
  const allocations: Array<{
    stock_id: string;
    stock_source: 'STOK_BARU' | 'SISA_PROYEK';
    origin_project_id: string | null;
    rack_location: string;
    entry_date: string;
    location_hint: string;
    take_qty: number;
    available_after: number;
  }> = [];

  for (const bucket of sortedBuckets) {
    if (remaining <= 0) break;
    const take = Math.min(bucket.qty_available, remaining);
    allocations.push({
      stock_id: bucket.stock_id,
      stock_source: bucket.stock_source,
      origin_project_id: bucket.origin_project_id,
      rack_location: bucket.rack_location,
      entry_date: getStockEntryDate(bucket),
      location_hint: describeStockLocation(bucket),
      take_qty: take,
      available_after: bucket.qty_available - take,
    });
    remaining -= take;
  }

  return {
    allocations,
    fulfilled: needed - remaining,
    shortfall: remaining,
    totalAvailable,
    oldestStockId: oldest?.stock_id || null,
    usesNewerBatch,
  };
}

export function computeMaterialStatus(mat: MaterialRecord, totalAvail: number): MaterialRecord['status'] {
  if (mat.status === 'Dibuang' || mat.status === 'Hilang') return mat.status;
  if (mat.qty_damaged > 0) return 'Sebagian Rusak';
  if (totalAvail <= mat.min_stock_alert) return 'Stok Menipis';
  return 'Sehat';
}

// ============================================================================
// MASTER TASK & MASTER PROGRES KERJA CRUD (ONLY ON /progres-kerja, OWNER ONLY)
// ============================================================================

export async function recalculateAllProgressDurationsInDb() {
  const masters = await db.work_progress_masters.toArray();
  const mappings = await db.progress_task_mappings.toArray();
  const tasks = await db.task_masters.toArray();

  for (const pm of masters) {
    const linked = mappings.filter((m) => m.progress_master_id === pm.progress_master_id);
    const totalDays = linked.reduce((sum, m) => {
      const t = tasks.find((tk) => tk.task_master_id === m.task_master_id);
      return sum + (t ? t.estimated_duration_days : 0);
    }, 0);
    await db.work_progress_masters.update(pm.progress_master_id, { duration_days: totalDays });
  }
}

/** Notulen 8: 1 Minggu = 7 hari, 1 Bulan = 30 hari. */
export const DURATION_UNIT_DAYS: Record<DurationUnit, number> = { HARI: 1, MINGGU: 7, BULAN: 30 };
export const DURATION_UNIT_LABEL: Record<DurationUnit, string> = { HARI: 'Hari', MINGGU: 'Minggu', BULAN: 'Bulan' };

export function durationToDays(value: number, unit: DurationUnit): number {
  return Math.max(1, Math.round(Math.max(1, Number(value || 1)) * DURATION_UNIT_DAYS[unit]));
}

/** Label durasi Master Task sesuai satuan input ("2 Minggu"), data lama = "X Hari". */
/** Update 3 Des 2026: label lokasi proyek = "Nama Proyek · Nama Owner" (pilihan lokasi tujuan, breadcrumb). */
export function formatProjectWithOwner(p: Pick<ProjectRecord, 'project_name' | 'owner_name'>): string {
  return p.owner_name ? `${p.project_name} · ${p.owner_name}` : p.project_name;
}

export function formatTaskDuration(t: Pick<TaskMaster, 'estimated_duration_days' | 'duration_unit' | 'duration_value'>): string {
  const unit = t.duration_unit || 'HARI';
  if (unit === 'HARI' || !t.duration_value) return `${t.estimated_duration_days} Hari`;
  return `${formatThousands(t.duration_value, 1)} ${DURATION_UNIT_LABEL[unit]} (${t.estimated_duration_days} hari)`;
}

export async function saveTaskMaster(
  snapshot: AppDatabaseSnapshot,
  payload: {
    task_master_id?: string;
    task_name: string;
    task_detail: string;
    estimated_duration_days: number;
    scale_by_land_area: boolean;
    duration_unit?: DurationUnit;
    duration_value?: number;
    area_basis?: AreaBasis | null;
    subtasks?: Array<Omit<MasterSubTask, 'subtask_id'> & { subtask_id?: string }> | null;
    depends_on_task_ids?: string[] | null;
    room_master_ids?: string[] | null;
    /** Update 5 Des 2026: Ulangi per Ruangan (undefined = pertahankan) */
    repeat_per_room?: boolean | null;
    requirements: Array<{
      item_type: ItemType;
      asset_id: string | null;
      material_id: string | null;
      item_name: string;
      item_size: string;
      qty_required: number;
      unit: string;
    }>;
  }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'CRUD Master Task');

  const taskId = payload.task_master_id || uuid();
  const prevTask = snapshot.task_masters.find((t) => t.task_master_id === taskId);
  const task: TaskMaster = {
    // Notulen 11: penanda Input Manual (Opname) tetap terjaga saat task diedit
    ...(prevTask?.is_manual_opname_input
      ? { is_manual_opname_input: true, manual_input_at: prevTask.manual_input_at || null, merged_into_task_id: prevTask.merged_into_task_id || null }
      : {}),
    task_master_id: taskId,
    task_name: payload.task_name.trim(),
    task_detail: payload.task_detail.trim() || null,
    estimated_duration_days: payload.duration_unit
      ? durationToDays(payload.duration_value ?? payload.estimated_duration_days, payload.duration_unit)
      : Math.max(1, Number(payload.estimated_duration_days || 1)),
    scale_by_land_area: Boolean(payload.scale_by_land_area),
    duration_unit: payload.duration_unit || 'HARI',
    duration_value: Math.max(1, Number(payload.duration_value ?? payload.estimated_duration_days ?? 1)),
    // PR Master Ruangan: Dasar Hitung Luas (undefined dari form lama = pertahankan nilai sebelumnya)
    area_basis: payload.area_basis !== undefined ? payload.area_basis || null : prevTask?.area_basis || null,
    // Update 3 Des 2026: sub-task & dependensi (undefined = pertahankan nilai sebelumnya)
    subtasks:
      payload.subtasks !== undefined
        ? (payload.subtasks || [])
            .map((st) => ({
              subtask_id: st.subtask_id || uuid(),
              name: st.name.trim(),
              is_parallel: Boolean(st.is_parallel),
              subtask_master_id: st.subtask_master_id || null,
              room_master_ids: st.room_master_ids?.length ? [...st.room_master_ids] : null,
            }))
            .filter((st) => st.name)
        : prevTask?.subtasks || null,
    // Update 4 Des 2026: dependensi tidak diedit lagi (legacy) → nilai lama dipertahankan apa adanya
    depends_on_task_ids: prevTask?.depends_on_task_ids || null,
    room_master_ids:
      payload.room_master_ids !== undefined
        ? payload.room_master_ids?.length
          ? [...payload.room_master_ids]
          : null
        : prevTask?.room_master_ids || null,
    ...(payload.repeat_per_room !== undefined
      ? { repeat_per_room: payload.repeat_per_room }
      : prevTask && typeof prevTask.repeat_per_room === 'boolean'
      ? { repeat_per_room: prevTask.repeat_per_room }
      : {}),
    created_at:
      snapshot.task_masters.find((t) => t.task_master_id === taskId)?.created_at ||
      new Date().toISOString(),
    // Update 4 Des 2026: penanda Impor tetap ada, dicatat "diubah manual"
    ...(prevTask?.import_info ? { import_info: markEditedAfterImport(prevTask.import_info) } : {}),
  };

  const reqs: TaskMasterRequirement[] = payload.requirements.map((r) => ({
    task_req_id: uuid(),
    task_master_id: taskId,
    item_type: r.item_type,
    asset_id: r.asset_id,
    material_id: r.material_id,
    item_name: r.item_name.trim(),
    item_size: r.item_size.trim() || '-',
    qty_required: Math.max(1, Number(r.qty_required || 1)),
    unit: r.unit.trim() || 'Unit',
  }));

  await db.transaction(
    'rw',
    [db.task_masters, db.task_master_requirements, db.work_progress_masters, db.progress_task_mappings],
    async () => {
      await db.task_masters.put(task);
      await db.task_master_requirements.where('task_master_id').equals(taskId).delete();
      if (reqs.length > 0) await db.task_master_requirements.bulkPut(reqs);
      await recalculateAllProgressDurationsInDb();
    }
  );
  // Update 3 Des 2026 21:00: sub-task baru otomatis masuk katalog Master Sub-task (nama unik)
  await ensureSubtaskCatalog();
  return task;
}

export async function deleteTaskMaster(snapshot: AppDatabaseSnapshot, taskMasterId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Hapus Master Task');

  await db.transaction(
    'rw',
    [db.task_masters, db.task_master_requirements, db.progress_task_mappings, db.work_progress_masters],
    async () => {
      await db.task_master_requirements.where('task_master_id').equals(taskMasterId).delete();
      await db.progress_task_mappings.where('task_master_id').equals(taskMasterId).delete();
      await db.task_masters.delete(taskMasterId);
      await recalculateAllProgressDurationsInDb();
    }
  );
}

export async function saveWorkProgressMaster(
  snapshot: AppDatabaseSnapshot,
  payload: {
    progress_master_id?: string;
    sequence_order: number;
    progress_name: string;
    description: string;
    task_master_ids: string[];
    /** Update 4 Des 2026: task yang dikerjakan bareng task sebelumnya (nomor langkah sama) */
    parallel_task_ids?: string[];
    /** Update 5 Des 2026: Lantai fase (undefined = tidak diubah, null/'' = tanpa lantai) */
    floor_master_id?: string | null;
    direct_requirements: Array<{
      item_type: ItemType;
      asset_id: string | null;
      material_id: string | null;
      item_name: string;
      item_size: string;
      qty_required?: number;
      unit: string;
      parent_task_master_id?: string | null;
    }>;
  }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'CRUD Master Progres Kerja');
  const parallelSet = new Set(payload.parallel_task_ids || []);

  const progressId = payload.progress_master_id || uuid();
  const uniqueTaskIds = Array.from(new Set(payload.task_master_ids));

  const durationDays = uniqueTaskIds.reduce((sum, tid) => {
    const t = snapshot.task_masters.find((x) => x.task_master_id === tid);
    return sum + (t ? t.estimated_duration_days : 0);
  }, 0);

  const prevProgress = snapshot.work_progress_masters.find((w) => w.progress_master_id === progressId);
  const prevProgressImport = prevProgress?.import_info;
  const floorId = payload.floor_master_id === undefined ? prevProgress?.floor_master_id || null : payload.floor_master_id || null;
  const progress: WorkProgressMaster = {
    progress_master_id: progressId,
    sequence_order: Math.max(1, Number(payload.sequence_order || 1)),
    progress_name: payload.progress_name.trim(),
    duration_days: durationDays,
    description: payload.description.trim() || null,
    created_at:
      snapshot.work_progress_masters.find((w) => w.progress_master_id === progressId)?.created_at ||
      new Date().toISOString(),
    // Update 4 Des 2026: penanda Impor tetap ada, dicatat "diubah manual"
    ...(prevProgressImport ? { import_info: markEditedAfterImport(prevProgressImport) } : {}),
    ...(floorId ? { floor_master_id: floorId } : {}),
  };

  const mappings = uniqueTaskIds.map((tid, idx) => ({
    mapping_id: uuid(),
    progress_master_id: progressId,
    task_master_id: tid,
    task_order: idx + 1,
    is_parallel: idx > 0 && parallelSet.has(tid),
  }));

  const directReqs: ProgressMasterRequirement[] = payload.direct_requirements.map((r) => ({
    req_master_id: uuid(),
    progress_master_id: progressId,
    item_type: r.item_type,
    asset_id: r.asset_id,
    material_id: r.material_id,
    item_name: r.item_name.trim(),
    item_size: r.item_size.trim() || '-',
    qty_required: Math.max(1, Number(r.qty_required || 1)),
    unit: r.unit.trim() || 'Unit',
    parent_task_master_id:
      r.parent_task_master_id && uniqueTaskIds.includes(r.parent_task_master_id) ? r.parent_task_master_id : null,
  }));

  await db.transaction(
    'rw',
    [db.work_progress_masters, db.progress_task_mappings, db.progress_master_requirements],
    async () => {
      await db.work_progress_masters.put(progress);
      await db.progress_task_mappings.where('progress_master_id').equals(progressId).delete();
      if (mappings.length > 0) await db.progress_task_mappings.bulkPut(mappings);
      await db.progress_master_requirements.where('progress_master_id').equals(progressId).delete();
      if (directReqs.length > 0) await db.progress_master_requirements.bulkPut(directReqs);
    }
  );
  return progress;
}

export async function deleteWorkProgressMaster(snapshot: AppDatabaseSnapshot, progressMasterId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Hapus Master Progres Kerja');

  await db.transaction(
    'rw',
    [db.work_progress_masters, db.progress_task_mappings, db.progress_master_requirements],
    async () => {
      await db.progress_task_mappings.where('progress_master_id').equals(progressMasterId).delete();
      await db.progress_master_requirements.where('progress_master_id').equals(progressMasterId).delete();
      await db.work_progress_masters.delete(progressMasterId);
    }
  );
}

// ============================================================================
// PROJECTS, TASK CHECKLISTS, & PHASE CONFIRMATION
// ============================================================================

export async function createProject(
  snapshot: AppDatabaseSnapshot,
  payload: {
    project_name: string;
    owner_name: string;
    address?: string;
    google_maps_link?: string | null;
    land_area_m2?: number | null;
    banner_photo_url?: string | null;
    start_date: string;
    estimated_end_date?: string | null;
    district?: string | null;
    storeys?: number | null;
  },
  /** QA 11 Des 2026: aplikasi asal proyek (hapus hanya dari aplikasi asal). */
  opts: { origin_app?: ProjectRecord['origin_app'] } = {}
) {
  const user = getActiveUser(snapshot);
  assertRole(user, opts.origin_app === 'RABKU' ? ['OWNER', 'ADMIN_GUDANG', 'STAFF_RAB'] : ['OWNER', 'ADMIN_GUDANG'], 'Menambah Proyek');
  const byStaffRab = user?.role === 'STAFF_RAB';

  const todayStr = getEffectiveToday(snapshot);
  const projectId = `PRJ-${new Date().getFullYear()}-${String(snapshot.projects.length + 1).padStart(2, '0')}-${Math.floor(10 + Math.random() * 89)}`;
  const shouldStartNow = !byStaffRab && todayStr >= payload.start_date;

  const project: ProjectRecord = {
    project_id: projectId,
    project_name: payload.project_name.trim(),
    owner_name: canonicalOwner(payload.owner_name, ownerCategories(snapshot.projects)),
    address: (payload.address || '').trim(),
    google_maps_link: payload.google_maps_link?.trim() || null,
    land_area_m2: payload.land_area_m2 ? Number(payload.land_area_m2) : null,
    banner_photo_url: payload.banner_photo_url?.trim() || null,
    start_date: payload.start_date,
    estimated_end_date: payload.estimated_end_date || null,
    pic_mandor_id: null,
    status: shouldStartNow ? 'BERJALAN' : 'TERJADWAL',
    created_at: new Date().toISOString(),
    origin_app: opts.origin_app || 'GUDANKU',
    district: payload.district || null,
    storeys: payload.storeys || null,
    created_by: user?.user_id || null,
    created_role: user?.role || null,
  };

  await db.projects.put(project);
  if (shouldStartNow && snapshot.work_progress_masters.length > 0) {
    await instantiateProgressPhaseInDb(
      project,
      snapshot.work_progress_masters[0],
      payload.start_date,
      snapshot.progress_task_mappings,
      snapshot.task_masters,
      snapshot.task_master_requirements
    );
  }
  return project;
}

export async function updateProjectEstimatedEnd(
  snapshot: AppDatabaseSnapshot,
  projectId: string,
  estimatedEndDate: string | null
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Mengubah Estimasi Selesai Proyek');
  await db.projects.update(projectId, { estimated_end_date: estimatedEndDate || null });
}

export async function toggleProjectTaskChecklist(
  snapshot: AppDatabaseSnapshot,
  checklistId: string,
  isDone: boolean
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Checklist Task Progres Proyek');

  // Update 3 Des 2026: task ber-sub-task dicentang lewat sub-task-nya; task dengan dependensi menunggu task lain
  const task = snapshot.project_task_checklists.find((c) => c.checklist_id === checklistId);
  if (task && isDone) {
    if ((task.subtasks || []).length > 0) {
      throw new Error(`Task "${task.task_name}" punya sub-task. Centang sub-task-nya di Semua Task › detail task.`);
    }
    // Update 5 Des 2026: task per ruangan dicentang per ruangan
    if (getTaskRooms(snapshot, task).length > 0) {
      throw new Error(`Task "${task.task_name}" diawasi per ruangan. Centang ruangannya di Semua Task › detail task.`);
    }
    const waiting = getTaskBlockers(snapshot, task);
    if (waiting.length > 0) throw new Error(`Task "${task.task_name}" menunggu: ${waiting.map((w) => w.task_name).join(', ')}.`);
  }

  await db.project_task_checklists.update(checklistId, {
    is_done: isDone,
    completed_at: isDone ? new Date().toISOString() : null,
    completed_by: isDone ? user!.user_id : null,
  });
}

/**
 * Update 4 Des 2026: nomor langkah tiap task di sebuah Master Progres Kerja (urutan + paralel).
 * Task yang ditandai is_parallel memakai nomor yang sama dengan task sebelumnya.
 */
export function getProgressTaskSteps(
  mappings: Array<Pick<ProgressTaskMapping, 'progress_master_id' | 'task_master_id' | 'task_order' | 'is_parallel'>>,
  progressMasterId: string
): Map<string, number> {
  const out = new Map<string, number>();
  let step = 0;
  mappings
    .filter((m) => m.progress_master_id === progressMasterId)
    .sort((a, b) => a.task_order - b.task_order)
    .forEach((m, i) => {
      if (i === 0 || !m.is_parallel) step += 1;
      out.set(m.task_master_id, step);
    });
  return out;
}

/** Nomor langkah sebuah task proyek (null = task tambahan di luar urutan Master → bebas dicentang). */
export function getProjectTaskStep(snapshot: AppDatabaseSnapshot, task: ProjectTaskChecklist): number | null {
  const inst = snapshot.project_progress_instances.find((i) => i.instance_id === task.instance_id);
  if (!inst) return null;
  return getProgressTaskSteps(snapshot.progress_task_mappings, inst.progress_master_id).get(task.task_master_id) ?? null;
}

/** Urutkan task proyek sesuai langkah Master Progres Kerja (task tambahan di akhir). */
export function sortProjectTasksByStep<T extends ProjectTaskChecklist>(snapshot: AppDatabaseSnapshot, tasks: T[]): T[] {
  const stepOf = (t: T) => getProjectTaskStep(snapshot, t) ?? Number.MAX_SAFE_INTEGER;
  return tasks
    .map((t, i) => ({ t, i, s: stepOf(t) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.t);
}

/**
 * Update 4 Des 2026 (ganti dependensi): task yang harus selesai dulu = semua task di fase yang sama dengan
 * nomor langkah lebih kecil (urutan dari Master Progres Kerja, ikut berubah bila urutan Master diubah).
 */
export function getTaskBlockers(snapshot: AppDatabaseSnapshot, task: ProjectTaskChecklist): ProjectTaskChecklist[] {
  const inst = snapshot.project_progress_instances.find((i) => i.instance_id === task.instance_id);
  if (!inst) return [];
  const steps = getProgressTaskSteps(snapshot.progress_task_mappings, inst.progress_master_id);
  const mine = steps.get(task.task_master_id);
  if (mine === undefined) return [];
  return snapshot.project_task_checklists.filter((c) => {
    if (c.instance_id !== task.instance_id || c.checklist_id === task.checklist_id || c.is_done) return false;
    const s = steps.get(c.task_master_id);
    return s !== undefined && s < mine;
  });
}

/** Update 4 Des 2026: simpan urutan & paralel task langsung dari card Progres Kerja (geser). */
export async function saveProgressTaskOrder(
  snapshot: AppDatabaseSnapshot,
  progressMasterId: string,
  orderedTaskIds: string[],
  parallelTaskIds: string[]
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Ubah Urutan Task Progres Kerja');
  const par = new Set(parallelTaskIds);
  const existing = snapshot.progress_task_mappings.filter((m) => m.progress_master_id === progressMasterId);
  await db.transaction('rw', [db.progress_task_mappings], async () => {
    for (const m of existing) {
      const idx = orderedTaskIds.indexOf(m.task_master_id);
      if (idx < 0) continue;
      await db.progress_task_mappings.update(m.mapping_id, { task_order: idx + 1, is_parallel: idx > 0 && par.has(m.task_master_id) });
    }
  });
}

export function canConfirmProgressPhase(
  instance: ProjectProgressInstance,
  checklists: ProjectTaskChecklist[],
  todayStr: string
): boolean {
  if (instance.status === 'SELESAI') return false;
  const allDone = checklists.length > 0 && checklists.every((c) => c.is_done);
  const overdue = todayStr > instance.due_date;
  return allDone || overdue;
}

export async function confirmProjectProgressPhase(
  snapshot: AppDatabaseSnapshot,
  instanceId: string
): Promise<{ nextPhaseName: string | null }> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Konfirmasi Perpindahan Fase Progres Kerja');

  const instance = snapshot.project_progress_instances.find((i) => i.instance_id === instanceId);
  if (!instance) throw new Error('Fase proyek tidak ditemukan.');
  const project = snapshot.projects.find((p) => p.project_id === instance.project_id);
  if (!project) throw new Error('Proyek tidak ditemukan.');

  const todayStr = getEffectiveToday(snapshot);
  const checklists = snapshot.project_task_checklists.filter((c) => c.instance_id === instanceId);
  if (!canConfirmProgressPhase(instance, checklists, todayStr)) {
    throw new Error('Semua task harus dicentang (100%) atau melewati batas due date.');
  }

  await db.project_progress_instances.update(instanceId, {
    status: 'SELESAI',
    owner_confirmed_at: new Date().toISOString(),
  });

  const nextMaster = snapshot.work_progress_masters
    .filter((w) => w.sequence_order > instance.sequence_order)
    .sort((a, b) => a.sequence_order - b.sequence_order)[0];

  if (nextMaster) {
    // Fase berikutnya yang sempat dibuka lalu dikembalikan (Ulangi Progress) diaktifkan lagi
    // beserta centang task-nya — tidak dibuat ulang.
    const existingNext = snapshot.project_progress_instances.find(
      (i) => i.project_id === project.project_id && i.progress_master_id === nextMaster.progress_master_id
    );
    if (existingNext) {
      await db.project_progress_instances.update(existingNext.instance_id, {
        status: 'AKTIF',
        owner_confirmed_at: null,
      });
      return { nextPhaseName: nextMaster.progress_name };
    }
    await instantiateProgressPhaseInDb(
      project,
      nextMaster,
      todayStr,
      snapshot.progress_task_mappings,
      snapshot.task_masters,
      snapshot.task_master_requirements
    );
    return { nextPhaseName: nextMaster.progress_name };
  }
  return { nextPhaseName: null };
}

/**
 * Fase yang sedang berjalan untuk proyek: urutan terkecil yang belum SELESAI dan tidak DITUNDA.
 * Bila semua fase selesai, kembalikan fase terakhir (fallbackLast) agar UI tetap punya konteks.
 */
export function getCurrentProjectInstance(
  snapshot: AppDatabaseSnapshot,
  projectId: string,
  fallbackLast = false
): ProjectProgressInstance | null {
  const instances = snapshot.project_progress_instances
    .filter((i) => i.project_id === projectId)
    .sort((a, b) => a.sequence_order - b.sequence_order);
  const current = instances.find((i) => i.status !== 'SELESAI' && i.status !== 'DITUNDA');
  if (current) return current;
  return fallbackLast ? instances[instances.length - 1] || null : null;
}

/**
 * Ulangi Progress (Notulen 4 B.3): kembali ke fase sebelumnya.
 * - Fase sebelumnya diaktifkan lagi TANPA me-reset centang task-nya.
 * - Fase saat ini menjadi DITUNDA dan centang task-nya tetap tersimpan.
 */
export async function revertProjectProgress(
  snapshot: AppDatabaseSnapshot,
  projectId: string
): Promise<{ backToPhase: string }> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Ulangi Progress');
  const project = snapshot.projects.find((p) => p.project_id === projectId);
  if (!project) throw new Error('Proyek tidak ditemukan.');
  if (project.status !== 'BERJALAN') throw new Error('Ulangi Progress hanya untuk proyek berstatus Berjalan.');

  const instances = snapshot.project_progress_instances
    .filter((i) => i.project_id === projectId)
    .sort((a, b) => a.sequence_order - b.sequence_order);
  const current = instances.find((i) => i.status !== 'SELESAI' && i.status !== 'DITUNDA');
  if (!current) throw new Error('Tidak ada fase aktif.');
  const previous = [...instances]
    .filter((i) => i.sequence_order < current.sequence_order && i.status === 'SELESAI')
    .sort((a, b) => b.sequence_order - a.sequence_order)[0];
  if (!previous) throw new Error('Fase aktif adalah fase pertama — tidak ada fase sebelumnya.');

  await db.transaction('rw', [db.project_progress_instances], async () => {
    await db.project_progress_instances.update(current.instance_id, { status: 'DITUNDA' });
    await db.project_progress_instances.update(previous.instance_id, {
      status: 'AKTIF',
      owner_confirmed_at: null,
    });
  });
  return { backToPhase: previous.progress_name };
}

export async function updateProjectDetails(
  snapshot: AppDatabaseSnapshot,
  projectId: string,
  payload: {
    project_name: string;
    owner_name: string;
    address: string;
    google_maps_link: string | null;
    land_area_m2: number | null;
    banner_photo_url: string | null;
    start_date: string;
    estimated_end_date: string | null;
    district?: string | null;
    storeys?: number | null;
  }
) {
  const user = getActiveUser(snapshot);
  const project = snapshot.projects.find((p) => p.project_id === projectId);
  if (!project) throw new Error('Proyek tidak ditemukan.');
  assertRole(user, project.created_role === 'STAFF_RAB' ? ['OWNER', 'ADMIN_GUDANG', 'STAFF_RAB'] : ['OWNER', 'ADMIN_GUDANG'], 'Edit Detail Proyek');
  const newName = payload.project_name.trim();
  if (!newName) throw new Error('Nama proyek wajib diisi.');
  if (
    snapshot.projects.some(
      (p) => p.project_id !== projectId && normalizeText(p.project_name) === normalizeText(newName)
    )
  ) {
    throw new Error(`Nama proyek "${newName}" sudah dipakai proyek lain.`);
  }
  const oldName = project.project_name;
  // Nama proyek dipakai sebagai lokasi barang di GudanKu, dan Staff RaB.Ku tidak memegang data barang itu.
  if (user?.role === 'STAFF_RAB' && newName !== oldName && project.status !== 'TERJADWAL') {
    throw new Error('Nama proyek yang sudah berjalan hanya bisa diganti Owner atau Admin, karena dipakai sebagai lokasi barang di GudanKu.');
  }
  const now = new Date().toISOString();

  await db.transaction('rw', [db.projects, db.asset_units, db.material_stocks, db.assets], async () => {
    await db.projects.update(projectId, {
      project_name: newName,
      owner_name: canonicalOwner(payload.owner_name, ownerCategories(snapshot.projects.filter((p) => p.project_id !== projectId))),
      address: payload.address.trim(),
      google_maps_link: payload.google_maps_link?.trim() || null,
      land_area_m2: payload.land_area_m2 ? Number(payload.land_area_m2) : null,
      banner_photo_url: payload.banner_photo_url || project.banner_photo_url,
      start_date: payload.start_date || project.start_date,
      estimated_end_date: payload.estimated_end_date || null,
      ...(payload.district !== undefined && { district: payload.district }),
      ...(payload.storeys !== undefined && { storeys: payload.storeys }),
    });
    // Lokasi unit & stok memakai nama proyek -> ikut diganti agar inventaris proyek tidak "hilang"
    if (oldName !== newName) {
      const units = snapshot.asset_units.filter((u) => u.current_location === oldName);
      for (const u of units) await db.asset_units.update(u.unit_id, { current_location: newName, updated_at: now });
      // Notulen 6: unit "Dalam Perjalanan" menuju proyek ini ikut memakai nama baru
      for (const u of snapshot.asset_units.filter((x) => x.transit_destination === oldName)) {
        await db.asset_units.update(u.unit_id, { transit_destination: newName, updated_at: now });
      }
      const stocks = snapshot.material_stocks.filter((st) => st.location_name === oldName);
      for (const st of stocks) await db.material_stocks.update(st.stock_id, { location_name: newName });
      const skus = snapshot.assets.filter((a) => a.last_location === oldName);
      for (const a of skus) await db.assets.update(a.asset_id, { last_location: newName });
    }
  });
}

export async function requestExtraProjectUnits(
  snapshot: AppDatabaseSnapshot,
  payload: { project_id: string; asset_id: string; qty_extra: number; note: string }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Minta Unit Tambahan');
  const qty = Math.max(1, Math.floor(Number(payload.qty_extra || 1)));
  if (!snapshot.assets.some((a) => a.asset_id === payload.asset_id)) throw new Error('SKU aset tidak ditemukan.');
  const rec: ProjectUnitRequest = {
    request_id: uuid(),
    project_id: payload.project_id,
    asset_id: payload.asset_id,
    qty_extra: qty,
    note: payload.note.trim() || null,
    requested_by: user!.user_id,
    status: 'AKTIF',
    created_at: new Date().toISOString(),
  };
  await db.project_unit_requests.put(rec);
  return rec;
}

export async function cancelExtraProjectUnits(snapshot: AppDatabaseSnapshot, requestId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Batalkan Minta Unit Tambahan');
  await db.project_unit_requests.update(requestId, { status: 'DIBATALKAN' });
}

export function canCompleteProject(
  snapshot: AppDatabaseSnapshot,
  project: ProjectRecord
): { allowed: boolean; reason: string } {
  if (project.status === 'SELESAI') return { allowed: false, reason: 'Proyek sudah selesai.' };
  if (project.status === 'TERJADWAL') return { allowed: false, reason: 'Proyek belum dimulai.' };

  const instances = snapshot.project_progress_instances.filter((i) => i.project_id === project.project_id);
  if (instances.length === 0) return { allowed: false, reason: 'Belum ada fase progres berjalan.' };

  const checklists = snapshot.project_task_checklists.filter((c) =>
    instances.some((i) => i.instance_id === c.instance_id)
  );
  const uncheckedCount = checklists.filter((c) => !c.is_done).length;
  if (uncheckedCount > 0) {
    return { allowed: false, reason: 'Masih ada task belum selesai' };
  }

  const maxSeqStarted = Math.max(...instances.map((i) => i.sequence_order));
  const remainingMasters = snapshot.work_progress_masters.filter((w) => w.sequence_order > maxSeqStarted);
  if (remainingMasters.length > 0) {
    return {
      allowed: false,
      reason: `Masih tersisa ${remainingMasters.length} fase berikutnya.`,
    };
  }

  return { allowed: true, reason: 'Semua fase dan task telah selesai (100%).' };
}

export async function completeProject(snapshot: AppDatabaseSnapshot, projectId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Selesaikan Proyek');

  const project = snapshot.projects.find((p) => p.project_id === projectId);
  if (!project) throw new Error('Proyek tidak ditemukan.');

  const check = canCompleteProject(snapshot, project);
  if (!check.allowed) throw new Error(check.reason);

  const activeInstances = snapshot.project_progress_instances.filter(
    (i) => i.project_id === projectId && i.status !== 'SELESAI'
  );
  for (const inst of activeInstances) {
    await db.project_progress_instances.update(inst.instance_id, {
      status: 'SELESAI',
      owner_confirmed_at: new Date().toISOString(),
    });
  }
  await db.projects.update(projectId, { status: 'SELESAI' });
}

// ============================================================================
// MASTER SKU & UNIT SATUAN CRUD + KERANJANG SURAT JALAN
// ============================================================================

function makeBatchId(prefix: string) {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rnd = Math.floor(100 + Math.random() * 899);
  return `${prefix}-${ymd}-${rnd}`;
}

// ============================================================================
// NOTULEN 3: MASTER KATEGORI CRUD
// ============================================================================

export function getCategoryUsage(snapshot: AppDatabaseSnapshot, cat: MasterCategory) {
  const n = normalizeText(cat.category_name);
  const assetSkus = snapshot.assets.filter(
    (a) => a.category_id === cat.category_id || normalizeText(a.category) === n
  );
  const activeAssetSkus = assetSkus.filter((a) =>
    snapshot.asset_units.some(
      (u) => u.asset_id === a.asset_id && !['Dibuang', 'Hilang'].includes(u.condition_status)
    )
  );
  const materials = snapshot.materials.filter(
    (m) => m.category_id === cat.category_id || normalizeText(m.category) === n
  );
  const activeMaterials = materials.filter((m) => !['Dibuang', 'Hilang'].includes(m.status));
  return {
    assetSkus,
    materials,
    activeCount: activeAssetSkus.length + activeMaterials.length,
    totalCount: assetSkus.length + materials.length,
  };
}

export function getCategoriesByType(snapshot: AppDatabaseSnapshot, type: CategoryType): MasterCategory[] {
  return (snapshot.master_categories || []).filter((c) => c.category_type === type);
}

export function resolveCategory(snapshot: AppDatabaseSnapshot, nameOrId: string): MasterCategory | undefined {
  const cats = snapshot.master_categories || [];
  return cats.find((c) => c.category_id === nameOrId) || findCategoryByName(cats, nameOrId);
}

export async function saveMasterCategory(
  snapshot: AppDatabaseSnapshot,
  payload: {
    category_id?: string;
    category_name: string;
    category_type: CategoryType;
    prefix_code: string;
    is_default_standby: boolean;
    auto_keywords: string;
    rack_note: string | null;
  }
): Promise<MasterCategory> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Master Kategori');
  const cats = snapshot.master_categories || [];
  const existing = payload.category_id ? cats.find((c) => c.category_id === payload.category_id) : undefined;
  const name = payload.category_name.trim();
  if (!name) throw new Error('Nama kategori wajib diisi.');
  if (cats.some((c) => c.category_id !== existing?.category_id && normalizeText(c.category_name) === normalizeText(name))) {
    throw new Error(`Nama kategori "${name}" sudah ada.`);
  }
  // Prefix dikunci (immutable) setelah disimpan agar stiker QR yang sudah tercetak tidak berubah
  const prefix = existing ? existing.prefix_code : sanitizePrefix(payload.prefix_code);
  if (!existing) {
    if (prefix.length !== 3) throw new Error('Prefix kode wajib 3 huruf.');
    if (cats.some((c) => c.prefix_code === prefix)) throw new Error(`Prefix ${prefix} sudah dipakai kategori lain.`);
  }

  const rec: MasterCategory = {
    category_id: existing?.category_id || uuid(),
    category_name: name,
    category_type: existing ? existing.category_type : payload.category_type,
    prefix_code: prefix,
    is_default_standby: payload.category_type === 'ASET' ? Boolean(payload.is_default_standby) : false,
    auto_keywords: payload.auto_keywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
      .join(', '),
    rack_note: payload.rack_note?.trim() || null,
    created_at: existing?.created_at || new Date().toISOString(),
  };

  await db.transaction('rw', [db.master_categories, db.assets, db.materials], async () => {
    await db.master_categories.put(rec);
    // Ganti nama kategori -> ikut perbarui label kategori pada SKU/Material (ID tidak berubah)
    if (existing && normalizeText(existing.category_name) !== normalizeText(name)) {
      const usage = getCategoryUsage(snapshot, existing);
      for (const a of usage.assetSkus) await db.assets.update(a.asset_id, { category: name, category_id: rec.category_id });
      for (const m of usage.materials) await db.materials.update(m.material_id, { category: name, category_id: rec.category_id });
    }
  });
  return rec;
}

export async function deleteMasterCategory(snapshot: AppDatabaseSnapshot, categoryId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Hapus Master Kategori');
  const cat = (snapshot.master_categories || []).find((c) => c.category_id === categoryId);
  if (!cat) throw new Error('Kategori tidak ditemukan.');
  const usage = getCategoryUsage(snapshot, cat);
  if (usage.totalCount > 0) {
    throw new Error(
      `Kategori "${cat.category_name}" masih dipakai ${usage.assetSkus.length} SKU Aset & ${usage.materials.length} Material. Pindahkan dulu kategorinya.`
    );
  }
  await db.master_categories.delete(categoryId);
}

// ============================================================================
// MASTER SKU ASET + UNIT SATUAN (Notulen 3 A.4 & Notulen 4 B.4)
// ============================================================================

/** Saran nama barang dari data Master lama (termasuk stok 0 / Hilang / Dibuang). */
export function findAssetSkuSuggestions(snapshot: AppDatabaseSnapshot, query: string, limit = 6) {
  const q = normalizeText(query);
  if (q.length < 2) return [];
  return snapshot.assets
    .filter((a) => !a.is_archived)
    .filter((a) => normalizeText(a.asset_name).includes(q) || a.asset_id.toLowerCase().includes(q))
    .slice(0, limit)
    .map((a) => {
      const stats = getSkuAggregateStats(a, snapshot.asset_units);
      const colors = Array.from(new Set(stats.units.map((u) => u.color))).filter(Boolean);
      return { sku: a, healthyCount: stats.healthyCount, totalUnits: stats.units.length, colors };
    });
}

export function previewAssetIds(
  snapshot: AppDatabaseSnapshot,
  payload: { asset_name: string; size: string; category: string; color: string; serials: string[]; existing_sku_id?: string | null }
) {
  const norm = (x: string) => normalizeText(x);
  const existingSku = payload.existing_sku_id
    ? snapshot.assets.find((a) => a.asset_id === payload.existing_sku_id)
    : snapshot.assets.find(
        (a) =>
          !a.is_archived &&
          norm(a.category) === norm(payload.category) &&
          norm(a.asset_name) === norm(payload.asset_name) &&
          norm(a.size) === norm(payload.size)
      );
  const cat = resolveCategory(snapshot, payload.category);
  const skuId = existingSku
    ? existingSku.asset_id
    : payload.asset_name.trim()
    ? buildAssetSkuId(cat?.prefix_code || 'AST', payload.asset_name, new Set(snapshot.assets.map((a) => a.asset_id)))
    : '';
  const unitIds = payload.asset_name.trim()
    ? buildUnitIds(
        payload.asset_name,
        payload.color || 'Standar',
        payload.serials,
        new Set(snapshot.asset_units.map((u) => u.unit_id))
      )
    : [];
  return { skuId, unitIds, existingSku: existingSku || null };
}

export async function createAssetWithUnits(
  snapshot: AppDatabaseSnapshot,
  payload: {
    asset_name: string;
    size: string;
    category: string;
    color: string;
    qty_total: number;
    purchase_date: string;
    purchase_price: number;
    target_location: string; // 'Gudang Utama' or project_name
    photo_url?: string | null;
    photo_source?: 'UPLOAD' | 'SAMPLE' | null; // Notulen 11: foto hasil unggah vs foto sampel
    serials?: string[]; // S/N opsional per unit
    supplier_name?: string | null;
    entry_source?: EntrySource | null; // Update 3 Des 2026: Sumber Barang
    is_project_standby?: boolean;
    existing_sku_id?: string | null; // dari saran data Master lama (Lapis 1)
    record_inbound_batch?: boolean; // default true: dicatat sebagai Barang Masuk di Riwayat
    // Notulen 9: Aset bertipe Set + skala satuan
    is_set?: boolean;
    set_contents?: string | null;
    unit_scale_id?: string | null;
  }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Tambah Aset & Unit Satuan');

  const qty = Math.max(1, Number(payload.qty_total || 1));
  const now = new Date().toISOString();
  const serials = Array.from({ length: qty }, (_, i) => sanitizeSerial(payload.serials?.[i]));
  const dupSerial = serials.filter(Boolean).find((sn, i, arr) => arr.indexOf(sn) !== i);
  if (dupSerial) throw new Error(`S/N ${dupSerial} diinput lebih dari sekali.`);
  const takenSerial = serials
    .filter(Boolean)
    .find((sn) => snapshot.asset_units.some((u) => sanitizeSerial(u.serial_number) === sn));
  if (takenSerial) throw new Error(`S/N ${takenSerial} sudah terdaftar pada unit lain.`);

  const preview = previewAssetIds(snapshot, {
    asset_name: payload.asset_name,
    size: payload.size,
    category: payload.category,
    color: payload.color,
    serials,
    existing_sku_id: payload.existing_sku_id,
  });
  const existingSku = preview.existingSku;
  const cat = resolveCategory(snapshot, existingSku?.category || payload.category);
  const categoryName = existingSku?.category || cat?.category_name || payload.category.trim();
  if (!categoryName) throw new Error('Kategori wajib dipilih.');
  const skuId = preview.skuId;
  const entrySource: EntrySource = payload.entry_source || 'PEMBELIAN_BARU';
  const supplier = entrySourceNeedsStore(entrySource) ? payload.supplier_name?.trim() || null : null;
  const origin = entrySourceOrigin(entrySource, supplier);
  const location = payload.target_location || getDefaultWarehouseName();

  const newUnits: AssetUnit[] = preview.unitIds.map((uid, i) => ({
    unit_id: uid,
    asset_id: skuId,
    color: payload.color.trim() || 'Standar',
    condition_status: 'Sehat',
    arrival_status: 'Baru Tiba',
    current_location: location,
    previous_location: null,
    last_carrier: user!.full_name,
    damage_detail: null,
    service_date: null,
    purchase_date: payload.purchase_date || now.slice(0, 10),
    purchase_price: Number(payload.purchase_price || 0),
    photo_url: payload.photo_url || existingSku?.photo_url || DEFAULT_ASSET_PHOTO,
    photo_source: payload.photo_url ? payload.photo_source || 'UPLOAD' : null,
    updated_at: now,
    serial_number: serials[i] || null,
    supplier_name: supplier,
    entry_source: entrySource,
  }));

  const updatedSku: AssetRecord = existingSku
    ? {
        ...existingSku,
        qty_total: existingSku.qty_total + qty,
        last_location: location,
        // Notulen 11: foto Master SKU mengikuti Unit ID pertama — unit baru tidak menimpa foto SKU yang sudah ada
        photo_url:
          existingSku.photo_url && existingSku.photo_url !== DEFAULT_ASSET_PHOTO
            ? existingSku.photo_url
            : payload.photo_url || existingSku.photo_url,
        purchase_price: Number(payload.purchase_price || existingSku.purchase_price),
        purchase_date: payload.purchase_date || existingSku.purchase_date,
        ...(payload.is_set !== undefined
          ? {
              is_set: Boolean(payload.is_set),
              set_contents: payload.is_set ? payload.set_contents?.trim() || existingSku.set_contents || null : null,
              unit_scale_id: payload.unit_scale_id ?? existingSku.unit_scale_id ?? null,
            }
          : {}),
        updated_at: now,
      }
    : {
        asset_id: skuId,
        asset_name: payload.asset_name.trim(),
        size: payload.size.trim(),
        qty_total: qty,
        purchase_date: payload.purchase_date || now.slice(0, 10),
        qty_damaged: 0,
        service_date: null,
        status: 'Sehat',
        last_location: location,
        previous_location: null,
        last_carrier: user!.full_name,
        category: categoryName,
        category_id: cat?.category_id || null,
        purchase_price: Number(payload.purchase_price || 0),
        damage_detail: null,
        photo_url: payload.photo_url || DEFAULT_ASSET_PHOTO,
        updated_at: now,
        is_project_standby:
          typeof payload.is_project_standby === 'boolean'
            ? payload.is_project_standby
            : Boolean(cat?.is_default_standby),
        is_set: Boolean(payload.is_set),
        set_contents: payload.is_set ? payload.set_contents?.trim() || null : null,
        unit_scale_id: payload.unit_scale_id || null,
      };

  const recordBatch = payload.record_inbound_batch !== false;
  const batchId = makeBatchId('MSK');
  const targetProj = snapshot.projects.find((p) => p.project_name === location);

  await db.transaction('rw', [db.assets, db.asset_units, db.asset_movements, db.surat_jalan_batches], async () => {
    await db.assets.put(updatedSku);
    await db.asset_units.bulkPut(newUnits);
    if (recordBatch) {
      for (const u of newUnits) {
        await db.asset_movements.add({
          movement_id: uuid(),
          batch_id: batchId,
          asset_id: skuId,
          unit_id: u.unit_id,
          direction: 'MASUK',
          movement_type: 'MASUK_SUPPLIER',
          from_location: origin,
          to_location: location,
          handed_by: origin,
          received_by: user!.full_name,
          confirmation_status: 'TERKONFIRMASI',
          qty_moved: 1,
          evidence_photo_url: null,
          signature_url: null,
          notes: `Unit baru ${u.unit_id}${u.serial_number ? ` (S/N ${u.serial_number})` : ''} @ ${formatRupiah(u.purchase_price)}`,
          created_at: now,
        });
      }
      await db.surat_jalan_batches.add({
        batch_id: batchId,
        batch_type: 'MASUK_SUPPLIER',
        direction: 'MASUK',
        items_summary: `${updatedSku.asset_name} (${newUnits.length} Unit)`,
        origin_location: origin,
        destination_location: location,
        entry_source: entrySource,
        project_id: targetProj ? targetProj.project_id : null,
        handed_by: origin,
        received_by: user!.full_name,
        asset_count: 1,
        material_count: 0,
        total_units_moved: newUnits.length,
        confirmation_status: 'TERKONFIRMASI',
        evidence_photo_url: null,
        signature_url: null,
        notes: `Tambah Aset ${skuId} → ${location}`,
        created_at: now,
      });
    }
  });

  return { sku: updatedSku, units: newUnits, batchId: recordBatch ? batchId : null };
}

export async function updateSkuMasterInfo(
  snapshot: AppDatabaseSnapshot,
  payload: {
    asset_id: string;
    asset_name: string;
    size: string;
    category: string;
    purchase_date: string;
    purchase_price: number;
    photo_url?: string | null;
    is_project_standby?: boolean;
    // Notulen 9
    is_set?: boolean;
    set_contents?: string | null;
    unit_scale_id?: string | null;
  }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Edit Master SKU Aset');
  const existing = snapshot.assets.find((a) => a.asset_id === payload.asset_id);
  if (!existing) throw new Error('Master SKU tidak ditemukan.');
  const cat = resolveCategory(snapshot, payload.category);

  await db.assets.put({
    ...existing,
    asset_name: payload.asset_name.trim(),
    size: payload.size.trim(),
    category: cat?.category_name || payload.category.trim(),
    category_id: cat?.category_id || existing.category_id || null,
    is_project_standby:
      typeof payload.is_project_standby === 'boolean'
        ? payload.is_project_standby
        : Boolean(existing.is_project_standby),
    purchase_date: payload.purchase_date,
    purchase_price: Number(payload.purchase_price || 0),
    photo_url: payload.photo_url !== undefined ? payload.photo_url : existing.photo_url,
    ...(payload.is_set !== undefined
      ? {
          is_set: Boolean(payload.is_set),
          set_contents: payload.is_set ? payload.set_contents?.trim() || null : null,
          unit_scale_id: payload.unit_scale_id ?? existing.unit_scale_id ?? null,
        }
      : {}),
    ...(existing.import_info ? { import_info: markEditedAfterImport(existing.import_info) } : {}),
    updated_at: new Date().toISOString(),
  });
}

export async function recordUnitDamage(
  snapshot: AppDatabaseSnapshot,
  payload: {
    unit_id: string;
    damage_detail: string;
    handling: 'HOLD_AT_PROJECT' | 'TRANSFER_TO_WAREHOUSE';
    damage_photo_url?: string | null; // Notulen 8.1
  }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Catat Kerusakan Unit Aset');
  const unit = snapshot.asset_units.find((u) => u.unit_id === payload.unit_id);
  if (!unit) throw new Error('Unit aset tidak ditemukan.');

  const now = new Date().toISOString();
  const isTransfer = payload.handling === 'TRANSFER_TO_WAREHOUSE';
  const nextLocation = isTransfer ? getDefaultWarehouseName() : unit.current_location;

  const updatedUnit: AssetUnit = {
    ...unit,
    condition_status: 'Rusak',
    damage_detail: payload.damage_detail.trim() || 'Kerusakan Operasional',
    service_date: now.slice(0, 10),
    previous_location: isTransfer ? unit.current_location : unit.previous_location,
    current_location: nextLocation,
    damage_photo_url: payload.damage_photo_url || null,
    updated_at: now,
  };

  await db.transaction('rw', [db.asset_units, db.assets, db.asset_movements], async () => {
    await db.asset_units.put(updatedUnit);
    const sku = snapshot.assets.find((a) => a.asset_id === unit.asset_id);
    if (sku) {
      await db.assets.update(sku.asset_id, {
        qty_damaged: sku.qty_damaged + 1,
        damage_detail: updatedUnit.damage_detail,
        service_date: updatedUnit.service_date,
        status: 'Rusak',
        updated_at: now,
      });
    }
    await db.asset_movements.add({
      movement_id: uuid(),
      batch_id: makeBatchId('RSK'),
      asset_id: unit.asset_id,
      unit_id: unit.unit_id,
      direction: isTransfer ? 'REFUND' : 'KELUAR',
      movement_type: 'MASUK_SERVIS',
      from_location: unit.current_location,
      to_location: nextLocation,
      handed_by: user!.full_name,
      received_by: isTransfer ? getDefaultWarehouseName() : unit.current_location,
      confirmation_status: 'TERKONFIRMASI',
      qty_moved: 1,
      evidence_photo_url: payload.damage_photo_url || null,
      signature_url: null,
      notes: `${unit.unit_id}: ${updatedUnit.damage_detail} (${isTransfer ? 'Ditransfer ke Gudang' : 'Ditahan di Proyek'})`,
      created_at: now,
    });
  });
}

/**
 * Perbaiki unit spesifik (Notulen 4 B.4) — wajib 3 bukti:
 * (1) Foto/Dokumen Nota Pembelian Part, (2) Bukti Video alat kembali sehat,
 * (3) Nama Tempat Perbaikan / Pembelian Part.
 *
 * Notulen 8: bila diinput ADMIN_GUDANG, perbaikan masuk antrean "Menunggu ACC Servis"
 * (unit tetap Rusak, ditandai repair_pending_id) sampai OWNER menekan ACC.
 * Bila diinput OWNER (setelah konfirmasi "Apakah data sudah benar?"), langsung ter-ACC → Sehat.
 */
export async function repairAssetUnit(
  snapshot: AppDatabaseSnapshot,
  unitId: string,
  proof: {
    receipt_photo_url: string;
    proof_video_url: string;
    repair_place: string;
    repair_cost?: number;
    notes?: string;
  }
): Promise<AssetRepairRecord> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Perbaikan Unit Aset');
  const unit = snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit) throw new Error('Unit tidak ditemukan.');
  if (unit.condition_status !== 'Rusak') throw new Error(`Unit ${unitId} tidak berstatus Rusak.`);
  if (unit.repair_pending_id) throw new Error(`Perbaikan unit ${unitId} sudah diajukan dan menunggu ACC Owner.`);
  // Notulen 5: unit dummy QA tidak wajib upload nota/video asli
  const isDummy = isDummyUnit(snapshot, unit);
  if (!isDummy) {
    if (!proof?.receipt_photo_url) throw new Error('Foto/Dokumen Nota Pembelian Part wajib diunggah.');
    if (!proof?.proof_video_url) throw new Error('Bukti Video hasil perbaikan wajib diunggah.');
    if (!proof?.repair_place?.trim()) throw new Error('Nama Tempat Perbaikan / Pembelian Part wajib diisi.');
  }
  const now = new Date().toISOString();
  const isOwner = isOwnerLike(user!.role);

  const repair: AssetRepairRecord = {
    repair_id: uuid(),
    unit_id: unit.unit_id,
    asset_id: unit.asset_id,
    receipt_photo_url: proof?.receipt_photo_url || '',
    proof_video_url: proof?.proof_video_url || '',
    repair_place: proof?.repair_place?.trim() || (isDummy ? 'QA Dummy (tanpa bukti)' : '-'),
    repair_cost: Math.max(0, Number(proof.repair_cost || 0)),
    notes: proof.notes?.trim() || null,
    repaired_by: user!.full_name,
    created_at: now,
    approval_status: isOwner ? 'APPROVED' : 'MENUNGGU_ACC_OWNER',
    submitted_by: user!.user_id,
    approved_by: isOwner ? user!.user_id : null,
    approved_at: isOwner ? now : null,
  };

  if (!isOwner) {
    await db.transaction('rw', [db.asset_units, db.asset_repairs], async () => {
      await db.asset_repairs.put(repair);
      await db.asset_units.update(unitId, { repair_pending_id: repair.repair_id, updated_at: now });
    });
    return repair;
  }

  await finalizeRepair(snapshot, unit, repair, user!.full_name, now);
  return repair;
}

/** Unit kembali Sehat + catat SELESAI_SERVIS (dipakai OWNER langsung & saat ACC). */
async function finalizeRepair(
  snapshot: AppDatabaseSnapshot,
  unit: AssetUnit,
  repair: AssetRepairRecord,
  actorName: string,
  now: string
) {
  await db.transaction('rw', [db.asset_units, db.assets, db.asset_movements, db.asset_repairs], async () => {
    await db.asset_repairs.put(repair);
    await db.asset_units.update(unit.unit_id, {
      condition_status: 'Sehat',
      damage_detail: null,
      repair_pending_id: null,
      updated_at: now,
    });
    const sku = snapshot.assets.find((a) => a.asset_id === unit.asset_id);
    if (sku) {
      const remDamaged = Math.max(0, sku.qty_damaged - 1);
      await db.assets.update(sku.asset_id, {
        qty_damaged: remDamaged,
        status: remDamaged > 0 ? 'Rusak' : 'Sehat',
        damage_detail: remDamaged > 0 ? sku.damage_detail : null,
        updated_at: now,
      });
    }
    await db.asset_movements.add({
      movement_id: uuid(),
      batch_id: makeBatchId('FIX'),
      asset_id: unit.asset_id,
      unit_id: unit.unit_id,
      direction: 'MASUK',
      movement_type: 'SELESAI_SERVIS',
      from_location: unit.current_location,
      to_location: unit.current_location,
      handed_by: actorName,
      received_by: repair.repair_place,
      confirmation_status: 'TERKONFIRMASI',
      qty_moved: 1,
      evidence_photo_url: repair.receipt_photo_url || null,
      signature_url: null,
      notes: `Unit ${unit.unit_id} selesai diperbaiki di ${repair.repair_place}${
        repair.repair_cost ? ` (${formatRupiah(repair.repair_cost)})` : ''
      } dan kembali Sehat.`,
      created_at: now,
    });
  });
}

/** Notulen 8: daftar perbaikan yang menunggu ACC OWNER. */
export function getPendingRepairs(snapshot: AppDatabaseSnapshot): AssetRepairRecord[] {
  return (snapshot.asset_repairs || [])
    .filter((r) => r.approval_status === 'MENUNGGU_ACC_OWNER')
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Notulen 8: OWNER ACC (approve=true → unit Sehat) atau tolak (unit tetap Rusak, bisa diajukan ulang). */
export async function decideRepairApproval(
  snapshot: AppDatabaseSnapshot,
  repairId: string,
  approve: boolean,
  note?: string
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'ACC Servis Aset');
  const repair = (snapshot.asset_repairs || []).find((r) => r.repair_id === repairId);
  if (!repair) throw new Error('Data perbaikan tidak ditemukan.');
  if (repair.approval_status !== 'MENUNGGU_ACC_OWNER') throw new Error('Perbaikan ini sudah diproses.');
  const unit = snapshot.asset_units.find((u) => u.unit_id === repair.unit_id);
  if (!unit) throw new Error('Unit tidak ditemukan.');
  const now = new Date().toISOString();
  const decided: AssetRepairRecord = {
    ...repair,
    approval_status: approve ? 'APPROVED' : 'REJECTED',
    approved_by: user!.user_id,
    approved_at: now,
    rejection_note: approve ? null : note?.trim() || null,
  };
  if (!approve) {
    await db.transaction('rw', [db.asset_units, db.asset_repairs], async () => {
      await db.asset_repairs.put(decided);
      await db.asset_units.update(unit.unit_id, { repair_pending_id: null, updated_at: now });
    });
    return;
  }
  if (unit.condition_status !== 'Rusak') {
    // Unit sudah tidak rusak (mis. dibuang): cukup tandai keputusan
    await db.transaction('rw', [db.asset_units, db.asset_repairs], async () => {
      await db.asset_repairs.put(decided);
      await db.asset_units.update(unit.unit_id, { repair_pending_id: null, updated_at: now });
    });
    return;
  }
  await finalizeRepair(snapshot, unit, decided, user!.full_name, now);
}

/** Label kondisi unit untuk UI (Notulen 8: "Menunggu ACC Servis"). */
export function getUnitConditionLabel(unit: Pick<AssetUnit, 'condition_status' | 'repair_pending_id'>): string {
  if (unit.condition_status === 'Rusak' && unit.repair_pending_id) return 'Menunggu ACC Servis';
  return unit.condition_status;
}

export async function requestUnitDisposal(
  snapshot: AppDatabaseSnapshot,
  payload: {
    unit_id: string;
    requested_status: 'Dibuang' | 'Hilang';
    reason: string;
  }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Dibuang / Hilang Unit Aset');
  const unit = snapshot.asset_units.find((u) => u.unit_id === payload.unit_id);
  if (!unit) throw new Error('Unit tidak ditemukan.');

  const now = new Date().toISOString();
  const isOwner = isOwnerLike(user!.role);

  const req: AssetDisposalRequest = {
    request_id: uuid(),
    asset_id: unit.asset_id,
    unit_id: unit.unit_id,
    requested_status: payload.requested_status,
    requested_by: user!.user_id,
    reason: payload.reason.trim(),
    evidence_photo_url: null,
    approval_status: isOwner ? 'APPROVED' : 'PENDING',
    approved_by: isOwner ? user!.user_id : null,
    reviewed_at: isOwner ? now : null,
    created_at: now,
  };

  await db.transaction('rw', [db.asset_disposal_requests, db.asset_units, db.asset_movements], async () => {
    await db.asset_disposal_requests.put(req);
    if (isOwner) {
      await db.asset_units.update(unit.unit_id, {
        condition_status: payload.requested_status,
        updated_at: now,
      });
      await db.asset_movements.add({
        movement_id: uuid(),
        batch_id: makeBatchId('DEL'),
        asset_id: unit.asset_id,
        unit_id: unit.unit_id,
        direction: 'KELUAR',
        movement_type: 'HAPUS_ASET',
        from_location: unit.current_location,
        to_location: payload.requested_status,
        handed_by: user!.full_name,
        received_by: 'Disetujui OWNER',
        confirmation_status: 'TERKONFIRMASI',
        qty_moved: 1,
        evidence_photo_url: null,
        signature_url: null,
        notes: `${unit.unit_id}: ${req.reason}`,
        created_at: now,
      });
    }
  });
  return req;
}

export async function reviewAssetDisposal(
  snapshot: AppDatabaseSnapshot,
  requestId: string,
  decision: 'APPROVED' | 'REJECTED'
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Persetujuan Status Dibuang / Hilang');
  const req = snapshot.asset_disposal_requests.find((r) => r.request_id === requestId);
  if (!req || req.approval_status !== 'PENDING') throw new Error('Permintaan approval tidak valid.');

  const now = new Date().toISOString();
  await db.transaction('rw', [db.asset_disposal_requests, db.asset_units, db.assets, db.asset_movements], async () => {
    await db.asset_disposal_requests.update(requestId, {
      approval_status: decision,
      approved_by: user!.user_id,
      reviewed_at: now,
    });
    if (decision === 'APPROVED') {
      if (req.unit_id) {
        await db.asset_units.update(req.unit_id, {
          condition_status: req.requested_status,
          updated_at: now,
        });
      } else {
        await db.assets.update(req.asset_id, { status: req.requested_status, updated_at: now });
      }
      await db.asset_movements.add({
        movement_id: uuid(),
        batch_id: makeBatchId('APR'),
        asset_id: req.asset_id,
        unit_id: req.unit_id || null,
        direction: 'KELUAR',
        movement_type: 'HAPUS_ASET',
        from_location: normalizeLocation(
          req.unit_id ? snapshot.asset_units.find((u) => u.unit_id === req.unit_id)?.current_location : null
        ),
        to_location: req.requested_status,
        handed_by: getUserName(snapshot, req.requested_by),
        received_by: `Approved by ${user!.full_name} (OWNER)`,
        confirmation_status: 'TERKONFIRMASI',
        qty_moved: 1,
        evidence_photo_url: null,
        signature_url: null,
        notes: req.reason,
        created_at: now,
      });
    }
  });
}

export async function submitOutboundCart(
  snapshot: AppDatabaseSnapshot,
  payload: {
    project_id: string;
    handed_by: string; // Dihitung Oleh
    received_by: string; // Pembawa Barang
    notes: string;
    evidence_photo_url: string;
    signature_url: string;
    assetItems: Array<{ asset_id: string; qty_moved: number; unit_ids?: string[] }>;
    materialItems: Array<{ material_id: string; qty: number; unit: string; preferred_stock_id?: string | null }>;
    origin_location?: string | null; // Notulen 5: gudang asal (1 keranjang = 1 lokasi asal)
    destination_position?: string | null; // Notulen 5: Posisi Akurat Tujuan (opsional)
  }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Kirim Barang ke Proyek');
  const origin = normalizeLocation(payload.origin_location);
  if (!isWarehouseLocation(origin)) throw new Error(`Lokasi asal ${origin} bukan gudang.`);
  const destPosition = payload.destination_position?.trim() || null;

  if (!payload.project_id) throw new Error('Pilih proyek tujuan.');
  const destProject = snapshot.projects.find((p) => p.project_id === payload.project_id);
  if (destProject && destProject.status !== 'BERJALAN') {
    throw new Error(
      `Proyek ${destProject.project_name} berstatus ${formatProjectStatusLabel(destProject.status)} — tidak bisa menerima kiriman barang.`
    );
  }
  if (!payload.handed_by.trim() || !payload.received_by.trim()) {
    throw new Error('Nama Dihitung Oleh dan Pembawa Barang wajib diisi.');
  }
  if (payload.assetItems.length === 0 && payload.materialItems.length === 0) {
    throw new Error('Keranjang Kirim Barang masih kosong.');
  }
  if (!payload.signature_url) {
    throw new Error('Tanda tangan digital wajib diisi.');
  }

  const projectName = getProjectName(snapshot, payload.project_id);
  if (projectName === origin) throw new Error('Lokasi asal dan tujuan sama.');
  const now = new Date().toISOString();
  const batchId = makeBatchId('SJ');
  const syncOps: Array<{ table: string; method: 'UPSERT' | 'INSERT'; payload: unknown }> = [];
  const summaryParts: string[] = [];
  let totalUnitsMoved = 0;

  // Validate asset unit picks
  const pickedUnitsByItem = payload.assetItems.map((aItem) => {
    const sku = snapshot.assets.find((a) => a.asset_id === aItem.asset_id);
    if (!sku) throw new Error(`SKU ${aItem.asset_id} tidak ditemukan.`);

    let chosenUnits: AssetUnit[] = [];
    if (aItem.unit_ids && aItem.unit_ids.length > 0) {
      chosenUnits = aItem.unit_ids
        .map((id) => snapshot.asset_units.find((u) => u.unit_id === id))
        .filter((u): u is AssetUnit => Boolean(u && u.condition_status === 'Sehat'));
    } else {
      const availInWarehouse = snapshot.asset_units.filter(
        (u) =>
          u.asset_id === aItem.asset_id &&
          normalizeLocation(u.current_location) === origin &&
          u.condition_status === 'Sehat'
      );
      chosenUnits = availInWarehouse.slice(0, Math.max(1, Number(aItem.qty_moved || 1)));
    }

    if (chosenUnits.length === 0) {
      throw new Error(`Tidak ada unit sehat ${sku.asset_name} di ${origin} untuk dikirim.`);
    }
    return { sku, chosenUnits };
  });

  const matPlans = payload.materialItems.map((item) => {
    const mat = snapshot.materials.find((m) => m.material_id === item.material_id);
    if (!mat) throw new Error(`Material ${item.material_id} tidak ditemukan.`);
    const baseQty = convertToBasePcs(mat, item.qty, item.unit);
    if (baseQty <= 0) throw new Error(`Jumlah ${mat.material_name} harus > 0.`);
    const plan = previewMaterialAllocation(mat.material_id, baseQty, snapshot.material_stocks, {
      fifo: Boolean(mat.is_fifo),
      preferredStockId: item.preferred_stock_id || null,
      location: origin,
    });
    if (plan.shortfall > 0) {
      throw new Error(`Stok ${mat.material_name} di ${origin} kurang ${plan.shortfall} ${getBaseUnitLabel(mat)}.`);
    }
    return { mat, item, baseQty, plan };
  });

  await db.transaction(
    'rw',
    [
      db.assets,
      db.asset_units,
      db.asset_movements,
      db.materials,
      db.material_stocks,
      db.material_transactions,
      db.surat_jalan_batches,
      db.offline_sync_queue,
    ],
    async () => {
      for (const { sku, chosenUnits } of pickedUnitsByItem) {
        totalUnitsMoved += chosenUnits.length;
        summaryParts.push(`${sku.asset_name} (${chosenUnits.length} Unit)`);

        for (const unit of chosenUnits) {
          // Notulen 6: unit "Dalam Perjalanan" sampai Cross-Check Bongkar Muat di proyek tujuan
          const updatedUnit: AssetUnit = {
            ...toTransitUnit(unit, projectName, destPosition, batchId, now),
            last_carrier: payload.received_by.trim(),
          };
          await db.asset_units.put(updatedUnit);
          syncOps.push({ table: 'asset_units', method: 'UPSERT', payload: updatedUnit });

          const mov: AssetMovement = {
            movement_id: uuid(),
            batch_id: batchId,
            asset_id: sku.asset_id,
            unit_id: unit.unit_id,
            direction: 'KELUAR',
            movement_type: 'KELUAR_PROYEK',
            from_location: unit.current_location,
            to_location: projectName,
            handed_by: payload.handed_by.trim(),
            received_by: payload.received_by.trim(),
            confirmation_status: 'TERKONFIRMASI',
            qty_moved: 1,
            evidence_photo_url: payload.evidence_photo_url || null,
            signature_url: payload.signature_url,
            notes:
              payload.notes ||
              `Unit ${unit.unit_id} dikirim ${origin} → ${projectName}${destPosition ? ` (${destPosition})` : ''}`,
            created_at: now,
            crosscheck_status: 'MENUNGGU_CROSSCHECK',
            qty_sent: 1,
          };
          await db.asset_movements.add(mov);
          syncOps.push({ table: 'asset_movements', method: 'INSERT', payload: mov });
        }

        await db.assets.update(sku.asset_id, {
          previous_location: sku.last_location,
          last_location: projectName,
          last_carrier: payload.received_by.trim(),
          updated_at: now,
        });
      }

      for (const { mat, item, baseQty, plan } of matPlans) {
        totalUnitsMoved += baseQty;
        summaryParts.push(`${mat.material_name} (${item.qty} ${item.unit})`);
        const unitPriceBase = getUnitPricePerBase(mat);

        for (const alloc of plan.allocations) {
          const stockRow = snapshot.material_stocks.find((s) => s.stock_id === alloc.stock_id)!;
          const updatedStock: MaterialStock = {
            ...stockRow,
            qty_available: alloc.available_after,
            updated_at: now,
          };
          await db.material_stocks.put(updatedStock);
          syncOps.push({ table: 'material_stocks', method: 'UPSERT', payload: updatedStock });

          const trx: MaterialTransaction = {
            trx_id: uuid(),
            batch_id: batchId,
            stock_id: alloc.stock_id,
            material_id: mat.material_id,
            direction: 'KELUAR',
            trx_type: 'KELUAR_PROYEK',
            project_id: payload.project_id,
            quantity: alloc.take_qty,
            unit_price: unitPriceBase,
            pic_user_id: user!.user_id,
            confirmation_status: 'TERKONFIRMASI',
            document_photo_url: payload.evidence_photo_url || null,
            signature_url: payload.signature_url,
            notes: `${item.qty} ${item.unit} (${
              mat.is_fifo
                ? `FIFO batch masuk ${alloc.entry_date || '-'}`
                : alloc.stock_source === 'SISA_PROYEK'
                ? 'Prioritas Sisa Proyek'
                : 'Stok Baru'
            }) · ambil di ${alloc.location_hint}${destPosition ? ` · tujuan ${destPosition}` : ''}${
              plan.usesNewerBatch ? ' · ⚠ batch lebih baru dipilih manual' : ''
            }`,
            created_at: now,
            crosscheck_status: 'MENUNGGU_CROSSCHECK',
            qty_sent: alloc.take_qty,
          };
          await db.material_transactions.add(trx);
          syncOps.push({ table: 'material_transactions', method: 'INSERT', payload: trx });
        }

        const nextTotal = plan.totalAvailable - baseQty;
        const updatedMat: MaterialRecord = {
          ...mat,
          status: computeMaterialStatus(mat, nextTotal),
          project_location: projectName,
          updated_at: now,
        };
        await db.materials.put(updatedMat);
      }

      const itemsSummary = summaryParts.join(', ');
      const batch: SuratJalanBatch = {
        batch_id: batchId,
        batch_type: 'KELUAR_PROYEK',
        direction: 'KELUAR',
        items_summary: itemsSummary,
        project_id: payload.project_id,
        origin_location: origin,
        destination_location: projectName,
        handed_by: payload.handed_by.trim(),
        received_by: payload.received_by.trim(),
        asset_count: payload.assetItems.length,
        material_count: payload.materialItems.length,
        total_units_moved: totalUnitsMoved,
        confirmation_status: 'TERKONFIRMASI',
        evidence_photo_url: payload.evidence_photo_url || null,
        signature_url: payload.signature_url,
        notes: payload.notes || `${origin} → ${projectName}`,
        created_at: now,
        crosscheck_status: 'MENUNGGU_CROSSCHECK',
      };
      await db.surat_jalan_batches.add(batch);

      const qItem: OfflineSyncQueueItem = buildQueueItem(
        'KELUAR_PROYEK',
        `${batchId}: ${itemsSummary} → ${projectName}`,
        syncOps
      );
      await db.offline_sync_queue.put(qItem);
    }
  );

  if (isNetworkOnline(snapshot.meta)) await syncPendingQueue(snapshot.meta);
  return { batchId, totalUnitsMoved };
}

export async function submitReturnCart(
  snapshot: AppDatabaseSnapshot,
  payload: {
    project_id: string;
    handed_by: string; // Dihitung Oleh
    received_by: string; // Pembawa Barang
    notes: string;
    evidence_photo_url: string;
    signature_url: string;
    assetReturns: Array<{
      asset_id: string;
      qty_moved: number;
      unit_ids?: string[];
      condition: 'Sehat' | 'Rusak';
      damage_detail?: string;
    }>;
    materialReturns: Array<{
      material_id: string;
      qty: number;
      unit: string;
      rack_location?: string;
    }>;
    destination_warehouse?: string | null; // Notulen 5: gudang tujuan retur (default Gudang Utama)
    destination_position?: string | null; // Notulen 5: Posisi Akurat Tujuan (opsional)
  }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Menerima Retur Sisa & Alat');
  const destWh = normalizeLocation(payload.destination_warehouse);
  if (!isWarehouseLocation(destWh)) throw new Error(`${destWh} bukan gudang.`);
  const destPosition = payload.destination_position?.trim() || null;

  if (!payload.project_id) throw new Error('Pilih asal proyek.');
  if (!payload.handed_by.trim() || !payload.received_by.trim()) {
    throw new Error('Nama Dihitung Oleh dan Pembawa Barang wajib diisi.');
  }
  if (payload.assetReturns.length === 0 && payload.materialReturns.length === 0) {
    throw new Error('Keranjang retur masih kosong.');
  }
  if (!payload.signature_url) throw new Error('Tanda tangan digital wajib diisi.');

  const projectName = getProjectName(snapshot, payload.project_id);
  const now = new Date().toISOString();
  const todayDate = now.slice(0, 10);
  const batchId = makeBatchId('RET');
  const syncOps: Array<{ table: string; method: 'UPSERT' | 'INSERT'; payload: unknown }> = [];
  const summaryParts: string[] = [];
  let totalUnitsMoved = 0;

  await db.transaction(
    'rw',
    [
      db.assets,
      db.asset_units,
      db.asset_movements,
      db.materials,
      db.material_stocks,
      db.material_transactions,
      db.surat_jalan_batches,
      db.offline_sync_queue,
    ],
    async () => {
      const usedUnitIds = new Set<string>();
      for (const aRet of payload.assetReturns) {
        const sku = snapshot.assets.find((a) => a.asset_id === aRet.asset_id);
        if (!sku) throw new Error(`Aset ${aRet.asset_id} tidak ditemukan.`);

        const unitsAtProj = aRet.unit_ids?.length
          ? snapshot.asset_units.filter((u) => aRet.unit_ids!.includes(u.unit_id))
          : snapshot.asset_units
              .filter(
                (u) =>
                  u.asset_id === aRet.asset_id &&
                  u.current_location === projectName &&
                  !usedUnitIds.has(u.unit_id) &&
                  !['Dibuang', 'Hilang'].includes(u.condition_status)
              )
              // retur "Rusak" mendahulukan unit yang memang sudah Rusak, retur "Sehat" mendahulukan unit Sehat
              .sort((x, y) => Number(x.condition_status !== aRet.condition) - Number(y.condition_status !== aRet.condition))
              .slice(0, Math.max(1, Number(aRet.qty_moved || 1)));
        unitsAtProj.forEach((u) => usedUnitIds.add(u.unit_id));

        const fallbackUnits =
          unitsAtProj.length > 0
            ? unitsAtProj
            : snapshot.asset_units
                .filter((u) => u.asset_id === aRet.asset_id && !['Dibuang', 'Hilang'].includes(u.condition_status))
                .slice(0, Math.max(1, Number(aRet.qty_moved || 1)));

        const isDamaged = aRet.condition === 'Rusak';
        totalUnitsMoved += fallbackUnits.length;
        summaryParts.push(`${sku.asset_name} (${fallbackUnits.length} Unit)`);

        for (const u of fallbackUnits) {
          const updatedUnit: AssetUnit = {
            ...toTransitUnit(u, destWh, destPosition, batchId, now),
            last_carrier: payload.received_by.trim(),
            arrival_status: 'Baru Tiba',
            condition_status: isDamaged ? 'Rusak' : 'Sehat',
            damage_detail: isDamaged ? aRet.damage_detail?.trim() || 'Kerusakan Lapangan' : u.damage_detail,
            service_date: isDamaged ? todayDate : u.service_date,
            updated_at: now,
          };
          await db.asset_units.put(updatedUnit);
          syncOps.push({ table: 'asset_units', method: 'UPSERT', payload: updatedUnit });

          const mov: AssetMovement = {
            movement_id: uuid(),
            batch_id: batchId,
            asset_id: sku.asset_id,
            unit_id: u.unit_id,
            direction: 'REFUND',
            movement_type: isDamaged ? 'MASUK_SERVIS' : 'KEMBALI_GUDANG',
            from_location: projectName,
            to_location: destWh,
            handed_by: payload.handed_by.trim(),
            received_by: payload.received_by.trim(),
            confirmation_status: 'TERKONFIRMASI',
            qty_moved: 1,
            evidence_photo_url: payload.evidence_photo_url || null,
            signature_url: payload.signature_url,
            notes: payload.notes || `Retur unit ${u.unit_id} dari ${projectName}`,
            created_at: now,
            crosscheck_status: 'MENUNGGU_CROSSCHECK',
            qty_sent: 1,
          };
          await db.asset_movements.add(mov);
          syncOps.push({ table: 'asset_movements', method: 'INSERT', payload: mov });
        }

        await db.assets.update(sku.asset_id, {
          previous_location: sku.last_location,
          last_location: destWh,
          last_carrier: payload.received_by.trim(),
          status: isDamaged ? 'Rusak' : sku.status,
          updated_at: now,
        });
      }

      for (const mRet of payload.materialReturns) {
        const mat = snapshot.materials.find((m) => m.material_id === mRet.material_id);
        if (!mat) throw new Error(`Material ${mRet.material_id} tidak ditemukan.`);

        const baseQty = convertToBasePcs(mat, mRet.qty, mRet.unit);
        if (baseQty <= 0) throw new Error(`Jumlah retur ${mat.material_name} harus > 0.`);
        totalUnitsMoved += baseQty;
        summaryParts.push(`${mat.material_name} (${mRet.qty} ${mRet.unit})`);

        // Notulen 6: retur selalu jadi batch sisa baru berstatus "Dalam Perjalanan" (qty_available 0)
        // sampai Cross-Check Bongkar Muat di gudang tujuan.
        const stockRow: MaterialStock = {
              stock_id: uuid(),
              material_id: mat.material_id,
              stock_source: 'SISA_PROYEK',
              origin_project_id: payload.project_id,
              location_name: destWh,
              warehouse_id: getWarehouseIdByName(destWh),
              rack_location: mRet.rack_location?.trim() || destPosition || 'Rak Sisa Proyek',
              position_detail: destPosition,
              qty_available: 0,
              qty_in_transit: baseQty,
              transit_batch_id: batchId,
              updated_at: now,
              entry_date: todayDate,
              purchase_price: Number(mat.harga_beli_terakhir || 0),
              supplier_name: null,
              qty_received: baseQty,
              received_at: now,
            };

        await db.material_stocks.put(stockRow);
        syncOps.push({ table: 'material_stocks', method: 'UPSERT', payload: stockRow });

        const nextTotal = getMaterialAvailableTotal(mat.material_id, snapshot.material_stocks);
        await db.materials.put({
          ...mat,
          qty_remaining: Number(mRet.qty),
          remaining_unit: mRet.unit as RemainingUnit,
          project_location: destWh,
          status: computeMaterialStatus(mat, nextTotal),
          updated_at: now,
        });

        const trx: MaterialTransaction = {
          trx_id: uuid(),
          batch_id: batchId,
          stock_id: stockRow.stock_id,
          material_id: mat.material_id,
          direction: 'REFUND',
          trx_type: 'RETUR_SISA_PROYEK',
          project_id: payload.project_id,
          quantity: baseQty,
          unit_price: getUnitPricePerBase(mat),
          pic_user_id: user!.user_id,
          confirmation_status: 'TERKONFIRMASI',
          document_photo_url: payload.evidence_photo_url || null,
          signature_url: payload.signature_url,
          notes: `Retur sisa ${mRet.qty} ${mRet.unit}: ${projectName} → ${destWh}${destPosition ? ` (${destPosition})` : ''}`,
          created_at: now,
          crosscheck_status: 'MENUNGGU_CROSSCHECK',
          qty_sent: baseQty,
        };
        await db.material_transactions.add(trx);
        syncOps.push({ table: 'material_transactions', method: 'INSERT', payload: trx });
      }

      const itemsSummary = summaryParts.join(', ');
      await db.surat_jalan_batches.add({
        batch_id: batchId,
        batch_type: 'RETUR_PROYEK',
        direction: 'REFUND',
        items_summary: itemsSummary,
        project_id: payload.project_id,
        origin_location: projectName,
        destination_location: destWh,
        handed_by: payload.handed_by.trim(),
        received_by: payload.received_by.trim(),
        asset_count: payload.assetReturns.length,
        material_count: payload.materialReturns.length,
        total_units_moved: totalUnitsMoved,
        confirmation_status: 'TERKONFIRMASI',
        evidence_photo_url: payload.evidence_photo_url || null,
        signature_url: payload.signature_url,
        notes: payload.notes || `Retur ${projectName} → ${destWh}`,
        created_at: now,
        crosscheck_status: 'MENUNGGU_CROSSCHECK',
      });

      await db.offline_sync_queue.put(
        buildQueueItem('RETUR_PROYEK', `${batchId}: ${itemsSummary}`, syncOps)
      );
    }
  );

  if (isNetworkOnline(snapshot.meta)) await syncPendingQueue(snapshot.meta);
  return { batchId, totalUnitsMoved };
}

// ============================================================================
// NOTULEN 5: TRANSFER ANTAR GUDANG & TRANSFER ANTAR PROYEK (1 keranjang = 1 lokasi asal)
// ============================================================================

interface TransferHeader {
  handed_by: string;
  received_by: string;
  notes: string;
  evidence_photo_url: string;
  signature_url: string;
  destination_position?: string | null;
  assetItems: Array<{ asset_id: string; qty_moved: number; unit_ids?: string[] }>;
  materialItems: Array<{ material_id: string; qty: number; unit: string; preferred_stock_id?: string | null }>;
}

function validateTransferHeader(p: TransferHeader, origin: string, destination: string) {
  if (!origin || !destination) throw new Error('Lokasi asal dan tujuan wajib dipilih.');
  if (origin === destination) throw new Error(`Lokasi asal dan tujuan sama (${origin}).`);
  if (!p.handed_by.trim() || !p.received_by.trim()) throw new Error('Nama Dihitung Oleh dan Pembawa Barang wajib diisi.');
  if (p.assetItems.length === 0 && p.materialItems.length === 0) throw new Error('Keranjang transfer masih kosong.');
  if (!p.signature_url) throw new Error('Tanda tangan digital wajib diisi.');
}

function pickUnitsAt(
  snapshot: AppDatabaseSnapshot,
  item: { asset_id: string; qty_moved: number; unit_ids?: string[] },
  location: string
): { sku: AssetRecord; units: AssetUnit[] } {
  const sku = snapshot.assets.find((a) => a.asset_id === item.asset_id);
  if (!sku) throw new Error(`SKU ${item.asset_id} tidak ditemukan.`);
  const pool = snapshot.asset_units.filter(
    (u) =>
      u.asset_id === item.asset_id &&
      normalizeLocation(u.current_location) === location &&
      u.condition_status === 'Sehat'
  );
  const units = item.unit_ids?.length
    ? pool.filter((u) => item.unit_ids!.includes(u.unit_id))
    : pool.slice(0, Math.max(1, Number(item.qty_moved || 1)));
  if (units.length === 0) throw new Error(`Tidak ada unit sehat ${sku.asset_name} di ${location}.`);
  if (units.length < Number(item.qty_moved || 1)) {
    throw new Error(`Unit sehat ${sku.asset_name} di ${location} hanya ${units.length} (diminta ${item.qty_moved}).`);
  }
  return { sku, units };
}

/** Transfer antar gudang (Kirim Barang ke Proyek → tujuan "Gudang Lainnya"). */
export async function submitWarehouseTransfer(
  snapshot: AppDatabaseSnapshot,
  payload: TransferHeader & { origin_warehouse: string; destination_warehouse: string }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Transfer Antar Gudang');
  const origin = normalizeLocation(payload.origin_warehouse);
  const dest = normalizeLocation(payload.destination_warehouse);
  if (!isWarehouseLocation(origin) || !isWarehouseLocation(dest)) throw new Error('Asal & tujuan harus gudang.');
  validateTransferHeader(payload, origin, dest);
  const destPosition = payload.destination_position?.trim() || null;
  const now = new Date().toISOString();
  const batchId = makeBatchId('TRG');
  const syncOps: Array<{ table: string; method: 'UPSERT' | 'INSERT'; payload: unknown }> = [];
  const summary: string[] = [];
  let total = 0;

  const assetPlans = payload.assetItems.map((it) => pickUnitsAt(snapshot, it, origin));
  const matPlans = payload.materialItems.map((it) => {
    const mat = snapshot.materials.find((m) => m.material_id === it.material_id);
    if (!mat) throw new Error(`Material ${it.material_id} tidak ditemukan.`);
    const baseQty = convertToBasePcs(mat, it.qty, it.unit);
    if (baseQty <= 0) throw new Error(`Jumlah ${mat.material_name} harus > 0.`);
    const plan = previewMaterialAllocation(mat.material_id, baseQty, snapshot.material_stocks, {
      fifo: Boolean(mat.is_fifo),
      preferredStockId: it.preferred_stock_id || null,
      location: origin,
    });
    if (plan.shortfall > 0) throw new Error(`Stok ${mat.material_name} di ${origin} kurang ${plan.shortfall} ${getBaseUnitLabel(mat)}.`);
    return { mat, it, baseQty, plan };
  });

  await db.transaction(
    'rw',
    [db.assets, db.asset_units, db.asset_movements, db.materials, db.material_stocks, db.material_transactions, db.surat_jalan_batches, db.offline_sync_queue],
    async () => {
      for (const { sku, units } of assetPlans) {
        total += units.length;
        summary.push(`${sku.asset_name} (${units.length} Unit)`);
        for (const u of units) {
          const upd: AssetUnit = {
            ...toTransitUnit(u, dest, destPosition, batchId, now),
            last_carrier: payload.received_by.trim(),
          };
          await db.asset_units.put(upd);
          const mov: AssetMovement = {
            movement_id: uuid(),
            batch_id: batchId,
            asset_id: sku.asset_id,
            unit_id: u.unit_id,
            direction: 'KELUAR',
            movement_type: 'TRANSFER_GUDANG',
            from_location: origin,
            to_location: dest,
            handed_by: payload.handed_by.trim(),
            received_by: payload.received_by.trim(),
            confirmation_status: 'TERKONFIRMASI',
            qty_moved: 1,
            evidence_photo_url: payload.evidence_photo_url || null,
            signature_url: payload.signature_url,
            notes: payload.notes || `Transfer gudang ${u.unit_id}: ${origin} → ${dest}`,
            created_at: now,
            crosscheck_status: 'MENUNGGU_CROSSCHECK',
            qty_sent: 1,
          };
          await db.asset_movements.add(mov);
          syncOps.push({ table: 'asset_units', method: 'UPSERT', payload: upd }, { table: 'asset_movements', method: 'INSERT', payload: mov });
        }
        await db.assets.update(sku.asset_id, { previous_location: sku.last_location, last_location: dest, updated_at: now });
      }

      for (const { mat, it, baseQty, plan } of matPlans) {
        total += baseQty;
        summary.push(`${mat.material_name} (${it.qty} ${it.unit})`);
        const perBase = getUnitPricePerBase(mat);
        for (const al of plan.allocations) {
          const src = snapshot.material_stocks.find((x) => x.stock_id === al.stock_id)!;
          const srcUpd: MaterialStock = { ...src, qty_available: al.available_after, updated_at: now };
          await db.material_stocks.put(srcUpd);
          const destStock: MaterialStock = {
            ...src,
            stock_id: uuid(),
            location_name: dest,
            warehouse_id: getWarehouseIdByName(dest),
            rack_location: destPosition || dest,
            position_detail: destPosition,
            qty_available: 0,
            qty_in_transit: al.take_qty,
            transit_batch_id: batchId,
            qty_received: al.take_qty,
            updated_at: now,
            received_at: now,
          };
          await db.material_stocks.put(destStock);
          const out: MaterialTransaction = {
            trx_id: uuid(),
            batch_id: batchId,
            stock_id: src.stock_id,
            material_id: mat.material_id,
            direction: 'KELUAR',
            trx_type: 'TRANSFER_GUDANG',
            project_id: null,
            quantity: -al.take_qty,
            unit_price: perBase,
            pic_user_id: user!.user_id,
            confirmation_status: 'TERKONFIRMASI',
            document_photo_url: payload.evidence_photo_url || null,
            signature_url: payload.signature_url,
            notes: `Transfer gudang ${origin} → ${dest} (batch masuk ${al.entry_date || '-'})`,
            created_at: now,
          };
          const inn: MaterialTransaction = {
            ...out,
            trx_id: uuid(),
            stock_id: destStock.stock_id,
            direction: 'MASUK',
            quantity: al.take_qty,
            crosscheck_status: 'MENUNGGU_CROSSCHECK',
            qty_sent: al.take_qty,
          };
          await db.material_transactions.bulkAdd([out, inn]);
          syncOps.push(
            { table: 'material_stocks', method: 'UPSERT', payload: srcUpd },
            { table: 'material_stocks', method: 'UPSERT', payload: destStock },
            { table: 'material_transactions', method: 'INSERT', payload: out },
            { table: 'material_transactions', method: 'INSERT', payload: inn }
          );
        }
        await db.materials.update(mat.material_id, { project_location: dest, updated_at: now });
      }

      const itemsSummary = summary.join(', ');
      await db.surat_jalan_batches.add({
        batch_id: batchId,
        batch_type: 'TRANSFER_GUDANG',
        direction: 'KELUAR',
        items_summary: itemsSummary,
        project_id: null,
        origin_location: origin,
        destination_location: dest,
        handed_by: payload.handed_by.trim(),
        received_by: payload.received_by.trim(),
        asset_count: payload.assetItems.length,
        material_count: payload.materialItems.length,
        total_units_moved: total,
        confirmation_status: 'TERKONFIRMASI',
        evidence_photo_url: payload.evidence_photo_url || null,
        signature_url: payload.signature_url,
        notes: payload.notes || `${origin} → ${dest}`,
        created_at: now,
        crosscheck_status: 'MENUNGGU_CROSSCHECK',
      });
      await db.offline_sync_queue.put(buildQueueItem('TRANSFER_GUDANG', `${batchId}: ${itemsSummary} (${origin} → ${dest})`, syncOps));
    }
  );
  if (isNetworkOnline(snapshot.meta)) await syncPendingQueue(snapshot.meta);
  return { batchId, totalUnitsMoved: total };
}

/** Transfer Antar Proyek: barang (unit Sehat & sisa material) pindah langsung dari proyek A ke proyek B. */
export async function submitInterProjectTransfer(
  snapshot: AppDatabaseSnapshot,
  payload: TransferHeader & { origin_project_id: string; destination_project_id: string }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Transfer Antar Proyek');
  const fromProj = snapshot.projects.find((p) => p.project_id === payload.origin_project_id);
  const toProj = snapshot.projects.find((p) => p.project_id === payload.destination_project_id);
  if (!fromProj || !toProj) throw new Error('Pilih proyek asal dan proyek tujuan.');
  if (toProj.status !== 'BERJALAN') {
    throw new Error(`Proyek tujuan ${toProj.project_name} berstatus ${formatProjectStatusLabel(toProj.status)}.`);
  }
  const origin = fromProj.project_name;
  const dest = toProj.project_name;
  validateTransferHeader(payload, origin, dest);
  const destPosition = payload.destination_position?.trim() || null;
  const now = new Date().toISOString();
  const batchId = makeBatchId('TRP');
  const syncOps: Array<{ table: string; method: 'UPSERT' | 'INSERT'; payload: unknown }> = [];
  const summary: string[] = [];
  let total = 0;

  const assetPlans = payload.assetItems.map((it) => pickUnitsAt(snapshot, it, origin));
  const matPlans = payload.materialItems.map((it) => {
    const mat = snapshot.materials.find((m) => m.material_id === it.material_id);
    if (!mat) throw new Error(`Material ${it.material_id} tidak ditemukan.`);
    const baseQty = convertToBasePcs(mat, it.qty, it.unit);
    const bal = getProjectMaterialBalance(snapshot, fromProj.project_id, mat.material_id);
    if (baseQty <= 0) throw new Error(`Jumlah ${mat.material_name} harus > 0.`);
    if (baseQty > bal) throw new Error(`Sisa ${mat.material_name} di ${origin} hanya ${bal} ${getBaseUnitLabel(mat)}.`);
    const direct = snapshot.material_stocks.filter(
      (s2) => s2.material_id === mat.material_id && s2.location_name === origin && s2.qty_available > 0
    );
    const lastOut = snapshot.material_transactions
      .filter((t) => t.material_id === mat.material_id && t.project_id === fromProj.project_id && t.trx_type === 'KELUAR_PROYEK')
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const refStockId =
      direct[0]?.stock_id || lastOut?.stock_id || snapshot.material_stocks.find((x) => x.material_id === mat.material_id)?.stock_id;
    if (!refStockId) throw new Error(`Batch referensi ${mat.material_name} tidak ditemukan.`);
    return { mat, it, baseQty, direct, refStockId };
  });

  await db.transaction(
    'rw',
    [db.assets, db.asset_units, db.asset_movements, db.materials, db.material_stocks, db.material_transactions, db.surat_jalan_batches, db.offline_sync_queue],
    async () => {
      for (const { sku, units } of assetPlans) {
        total += units.length;
        summary.push(`${sku.asset_name} (${units.length} Unit)`);
        for (const u of units) {
          const upd: AssetUnit = {
            ...toTransitUnit(u, dest, destPosition, batchId, now),
            last_carrier: payload.received_by.trim(),
          };
          await db.asset_units.put(upd);
          const mov: AssetMovement = {
            movement_id: uuid(),
            batch_id: batchId,
            asset_id: sku.asset_id,
            unit_id: u.unit_id,
            direction: 'KELUAR',
            movement_type: 'TRANSFER_PROYEK',
            from_location: origin,
            to_location: dest,
            handed_by: payload.handed_by.trim(),
            received_by: payload.received_by.trim(),
            confirmation_status: 'TERKONFIRMASI',
            qty_moved: 1,
            evidence_photo_url: payload.evidence_photo_url || null,
            signature_url: payload.signature_url,
            notes: payload.notes || `Transfer antar proyek ${u.unit_id}: ${origin} → ${dest}`,
            created_at: now,
            crosscheck_status: 'MENUNGGU_CROSSCHECK',
            qty_sent: 1,
          };
          await db.asset_movements.add(mov);
          syncOps.push({ table: 'asset_units', method: 'UPSERT', payload: upd }, { table: 'asset_movements', method: 'INSERT', payload: mov });
        }
        await db.assets.update(sku.asset_id, { previous_location: sku.last_location, last_location: dest, updated_at: now });
      }

      for (const { mat, it, baseQty, direct, refStockId } of matPlans) {
        total += baseQty;
        summary.push(`${mat.material_name} (${it.qty} ${it.unit})`);
        const perBase = getUnitPricePerBase(mat);
        // 1) potong stok yang ditempatkan langsung di proyek asal, 2) sisanya dari saldo kiriman (retur virtual)
        let remaining = baseQty;
        for (const st of direct) {
          if (remaining <= 0) break;
          const take = Math.min(st.qty_available, remaining);
          remaining -= take;
          const upd = { ...st, qty_available: st.qty_available - take, updated_at: now };
          await db.material_stocks.put(upd);
          syncOps.push({ table: 'material_stocks', method: 'UPSERT', payload: upd });
        }
        const base: MaterialTransaction = {
          trx_id: uuid(),
          batch_id: batchId,
          stock_id: refStockId,
          material_id: mat.material_id,
          direction: 'KELUAR',
          trx_type: 'RETUR_SISA_PROYEK',
          project_id: fromProj.project_id,
          quantity: remaining,
          unit_price: perBase,
          pic_user_id: user!.user_id,
          confirmation_status: 'TERKONFIRMASI',
          document_photo_url: payload.evidence_photo_url || null,
          signature_url: payload.signature_url,
          notes: `Transfer antar proyek ${origin} → ${dest}`,
          created_at: now,
        };
        const trxs: MaterialTransaction[] = [];
        if (remaining > 0) trxs.push(base);
        trxs.push({
          ...base,
          trx_id: uuid(),
          trx_type: 'KELUAR_PROYEK',
          project_id: toProj.project_id,
          quantity: baseQty,
          notes: `${it.qty} ${it.unit} transfer antar proyek ${origin} → ${dest}${destPosition ? ` · tujuan ${destPosition}` : ''}`,
          crosscheck_status: 'MENUNGGU_CROSSCHECK',
          qty_sent: baseQty,
        });
        await db.material_transactions.bulkAdd(trxs);
        trxs.forEach((t) => syncOps.push({ table: 'material_transactions', method: 'INSERT', payload: t }));
        await db.materials.update(mat.material_id, { project_location: dest, updated_at: now });
      }

      const itemsSummary = summary.join(', ');
      await db.surat_jalan_batches.add({
        batch_id: batchId,
        batch_type: 'TRANSFER_PROYEK',
        direction: 'KELUAR',
        items_summary: itemsSummary,
        project_id: toProj.project_id,
        origin_location: origin,
        destination_location: dest,
        handed_by: payload.handed_by.trim(),
        received_by: payload.received_by.trim(),
        asset_count: payload.assetItems.length,
        material_count: payload.materialItems.length,
        total_units_moved: total,
        confirmation_status: 'TERKONFIRMASI',
        evidence_photo_url: payload.evidence_photo_url || null,
        signature_url: payload.signature_url,
        notes: payload.notes || `${origin} → ${dest}`,
        created_at: now,
        crosscheck_status: 'MENUNGGU_CROSSCHECK',
      });
      await db.offline_sync_queue.put(buildQueueItem('TRANSFER_PROYEK', `${batchId}: ${itemsSummary} (${origin} → ${dest})`, syncOps));
    }
  );
  if (isNetworkOnline(snapshot.meta)) await syncPendingQueue(snapshot.meta);
  return { batchId, totalUnitsMoved: total };
}

/** Lokasi asal / tujuan sebuah batch (Riwayat & Buku Besar). */
export function getBatchRoute(snapshot: AppDatabaseSnapshot, b: SuratJalanBatch): { from: string; to: string } {
  if (b.origin_location && b.destination_location) return { from: b.origin_location, to: b.destination_location };
  const proj = getProjectName(snapshot, b.project_id);
  if (b.batch_type === 'MASUK_SUPPLIER') return { from: b.handed_by || 'Suplier', to: b.project_id ? proj : getDefaultWarehouseName() };
  if (b.batch_type === 'RETUR_PROYEK') return { from: proj, to: getDefaultWarehouseName() };
  return { from: getDefaultWarehouseName(), to: proj };
}

export const MATERIAL_TRX_LABEL: Record<MaterialTrxType, string> = {
  MASUK_SUPPLIER: 'Masuk Suplier',
  KELUAR_PROYEK: 'Kirim ke Proyek',
  RETUR_SISA_PROYEK: 'Retur Sisa Proyek',
  PENYESUAIAN_OPNAME: 'Penyesuaian Opname',
  TRANSFER_GUDANG: 'Transfer Antar Gudang',
  OPNAME_PROYEK: 'Opname Proyek',
};

/** Notulen 5 — Buku Besar: rute "Asal → Tujuan" untuk satu transaksi material. */
export function getMaterialTrxRoute(snapshot: AppDatabaseSnapshot, t: MaterialTransaction): { from: string; to: string } {
  const st = snapshot.material_stocks.find((x) => x.stock_id === t.stock_id);
  const stockLoc = normalizeLocation(st?.location_name);
  const batch = t.batch_id ? snapshot.surat_jalan_batches.find((b) => b.batch_id === t.batch_id) : undefined;
  const proj = t.project_id ? getProjectName(snapshot, t.project_id) : '';
  if (t.trx_type === 'PENYESUAIAN_OPNAME') return { from: stockLoc, to: stockLoc };
  if (t.trx_type === 'OPNAME_PROYEK') return { from: proj || 'Proyek', to: proj || 'Proyek' };
  if (batch && batch.origin_location && batch.destination_location) {
    return { from: batch.origin_location, to: batch.destination_location };
  }
  if (t.trx_type === 'MASUK_SUPPLIER') return { from: st?.supplier_name || batch?.handed_by || 'Suplier', to: proj || stockLoc };
  if (t.trx_type === 'KELUAR_PROYEK') return { from: stockLoc, to: proj || 'Proyek' };
  if (t.trx_type === 'RETUR_SISA_PROYEK') return { from: proj || 'Proyek', to: stockLoc };
  return batch ? getBatchRoute(snapshot, batch) : { from: stockLoc, to: stockLoc };
}

// ============================================================================
// NOTULEN 4: BATCH MATERIAL (Tanggal Masuk, Harga Beli, Toko/Supplier) & MASUK SUPLIER MULTI-ITEM
// ============================================================================

function makeMaterialBatchRows(
  mat: MaterialRecord,
  input: {
    qty_purchase_unit: number;
    price_per_purchase_unit: number;
    entry_date: string;
    supplier_name: string | null;
    location: string;
    position_detail: string | null;
    project_id: string | null;
    // Update 10 Des 2026 (Skala di Masuk Suplier): jumlah satuan dasar persis + satuan yang diketik
    base_qty?: number | null;
    input_unit?: string | null;
    input_qty?: number | null;
    l1_qty?: number | null;
  },
  ctx: { batchId: string; now: string; userId: string }
) {
  const qtyPurchased = Math.max(0, Number(input.qty_purchase_unit || 0));
  const baseOverride = Number(input.base_qty || 0) > 0 ? Math.round(Number(input.base_qty)) : 0;
  const addedBase = baseOverride || convertToBasePcs(mat, qtyPurchased, mat.purchase_unit);
  const price = Math.max(0, Number(input.price_per_purchase_unit || 0));
  const perBase =
    baseOverride > 0
      ? Math.round(((qtyPurchased * price) / baseOverride) * 100) / 100
      : Math.round((price / (Math.max(1, mat.packs_per_box) * Math.max(1, mat.pcs_per_pack))) * 100) / 100;
  const l1Qty = Number(input.l1_qty || 0) > 0 ? Number(input.l1_qty) : null;
  const inputUnit = input.input_unit?.trim() || null;
  const inputQty = inputUnit && Number(input.input_qty || 0) > 0 ? Number(input.input_qty) : null;
  const fmtN = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 3 });
  const qtyText = l1Qty
    ? `${fmtN(l1Qty)} ${mat.purchase_unit} (${fmtN(addedBase)} ${getBaseUnitLabel(mat)})`
    : inputUnit && inputQty && inputUnit !== mat.purchase_unit
    ? `${fmtN(inputQty)} ${inputUnit}`
    : `${fmtN(qtyPurchased)} ${mat.purchase_unit}`;
  const position = input.position_detail?.trim() || null;
  const stock: MaterialStock = {
    stock_id: uuid(),
    material_id: mat.material_id,
    stock_source: 'STOK_BARU',
    origin_project_id: null,
    location_name: input.location || getDefaultWarehouseName(),
    rack_location: position || input.location || getDefaultWarehouseName(),
    qty_available: addedBase,
    updated_at: ctx.now,
    entry_date: input.entry_date || ctx.now.slice(0, 10),
    purchase_price: price,
    supplier_name: input.supplier_name?.trim() || null,
    position_detail: position,
    qty_received: addedBase,
    received_at: ctx.now,
    input_unit: inputUnit,
    input_qty: inputQty,
    l1_qty: l1Qty,
  };
  const trx: MaterialTransaction = {
    trx_id: uuid(),
    batch_id: ctx.batchId,
    stock_id: stock.stock_id,
    material_id: mat.material_id,
    direction: 'MASUK',
    trx_type: 'MASUK_SUPPLIER',
    project_id: input.project_id,
    quantity: addedBase,
    unit_price: perBase,
    pic_user_id: ctx.userId,
    confirmation_status: 'TERKONFIRMASI',
    document_photo_url: null,
    signature_url: null,
    notes: `Batch masuk ${stock.entry_date}: ${qtyText} @ ${formatRupiah(price)}/${mat.purchase_unit}${
      stock.supplier_name ? ` dari ${stock.supplier_name}` : ''
    } → ${stock.location_name}${position ? ` (${position})` : ''}`,
    created_at: ctx.now,
    input_unit: inputUnit,
    input_qty: inputQty,
    l1_qty: l1Qty,
  };
  return { stock, trx, addedBase, qtyPurchased, price, qtyText };
}

/**
 * Saran Posisi Akurat (Notulen 5): bila `location` = gudang -> hanya posisi milik gudang tsb;
 * bila `location` = proyek -> posisi Proyek (shared lintas proyek). Tanpa lokasi -> semua.
 */
export function getPositionSuggestions(snapshot: AppDatabaseSnapshot, location?: string | null): string[] {
  const all = snapshot.accurate_positions || [];
  if (location === undefined) {
    return Array.from(new Set(all.map((p) => p.position_name))).slice(0, 60);
  }
  const loc = normalizeLocation(location);
  if (isWarehouseLocation(loc)) {
    const whId = getWarehouseIdByName(loc);
    return Array.from(
      new Set(all.filter((p) => p.scope_type === 'GUDANG' && p.warehouse_id === whId).map((p) => p.position_name))
    );
  }
  return Array.from(new Set(all.filter((p) => p.scope_type === 'PROYEK').map((p) => p.position_name)));
}

export async function submitSupplierBatch(
  snapshot: AppDatabaseSnapshot,
  payload: {
    supplier_name: string;
    entry_date: string;
    target_location: string; // 'Gudang Utama' / nama proyek / teks manual
    notes: string;
    document_photo_url: string;
    signature_url: string;
    materialItems: Array<{
      material_id: string;
      qty: number;
      price_per_unit: number;
      is_fifo: boolean;
      position_detail?: string;
      po_item_id?: string | null; // Notulen 6: baris PO yang dikirim
      // Update 10 Des 2026: skala di Masuk Suplier (lihat src/lib/supplierUnitInput.ts)
      base_qty?: number | null;
      input_unit?: string | null;
      input_qty?: number | null;
      l1_qty?: number | null;
    }>;
    assetItems: Array<{
      asset_id: string;
      color: string;
      qty: number;
      price_per_unit: number;
      serials?: string[];
      po_item_id?: string | null;
    }>;
    po_id?: string | null; // Notulen 6: Tautkan Nomor PO (opsional — kosong = beli eceran tanpa PO)
    invoice_number?: string | null;
  }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Input Barang Masuk Suplier');
  const po = payload.po_id ? snapshot.proc_purchase_orders.find((p) => p.po_id === payload.po_id) : undefined;
  if (payload.po_id && !po) throw new Error('PO yang ditautkan tidak ditemukan.');
  if (po && !['DIKIRIM', 'DITERIMA_SEBAGIAN'].includes(po.status)) {
    throw new Error(`PO ${po.po_number} berstatus ${po.status} — hanya PO DIKIRIM / DITERIMA_SEBAGIAN yang bisa ditautkan.`);
  }
  if (payload.materialItems.length === 0 && payload.assetItems.length === 0) {
    throw new Error('Tambahkan minimal 1 item material atau aset ke nota kedatangan.');
  }

  const targetLoc = payload.target_location.trim() || getDefaultWarehouseName();
  const targetProj = snapshot.projects.find((p) => p.project_name.toLowerCase() === targetLoc.toLowerCase());
  const now = new Date().toISOString();
  const entryDate = payload.entry_date || now.slice(0, 10);
  const supplier = payload.supplier_name.trim() || null;
  const batchId = makeBatchId('SUP');
  const summaryParts: string[] = [];
  const syncOps: Array<{ table: string; method: 'UPSERT' | 'INSERT'; payload: unknown }> = [];
  let totalUnits = 0;

  const matRows = payload.materialItems.map((it) => {
    const mat = snapshot.materials.find((m) => m.material_id === it.material_id);
    if (!mat) throw new Error(`Material ${it.material_id} tidak ditemukan.`);
    if (Number(it.qty) <= 0) throw new Error(`Jumlah ${mat.material_name} harus > 0.`);
    if (it.base_qty !== undefined && it.base_qty !== null && Number(it.base_qty) < 1) {
      throw new Error(`Jumlah ${getBaseUnitLabel(mat)} ${mat.material_name} minimal 1.`);
    }
    const rows = makeMaterialBatchRows(
      mat,
      {
        qty_purchase_unit: it.qty,
        price_per_purchase_unit: it.price_per_unit,
        entry_date: entryDate,
        supplier_name: supplier,
        location: targetProj ? targetProj.project_name : targetLoc,
        position_detail: it.position_detail || null,
        project_id: targetProj ? targetProj.project_id : null,
        base_qty: it.base_qty ?? null,
        input_unit: it.input_unit ?? null,
        input_qty: it.input_qty ?? null,
        l1_qty: it.l1_qty ?? null,
      },
      { batchId, now, userId: user!.user_id }
    );
    rows.trx.document_photo_url = payload.document_photo_url || null;
    rows.trx.signature_url = payload.signature_url || null;
    // Notulen 6: batch baru "Dalam Perjalanan" — stok bertambah setelah Cross-Check Bongkar Muat
    rows.stock.qty_in_transit = rows.stock.qty_available;
    rows.stock.qty_available = 0;
    rows.stock.transit_batch_id = batchId;
    rows.trx.crosscheck_status = 'MENUNGGU_CROSSCHECK';
    rows.trx.qty_sent = rows.addedBase;
    rows.trx.po_item_id = po ? it.po_item_id || null : null;
    return { mat, it, rows };
  });

  const takenUnitIds = new Set(snapshot.asset_units.map((u) => u.unit_id));
  const assetRows = payload.assetItems.map((it) => {
    const sku = snapshot.assets.find((a) => a.asset_id === it.asset_id);
    if (!sku) throw new Error(`SKU ${it.asset_id} tidak ditemukan.`);
    const qty = Math.max(1, Math.floor(Number(it.qty || 1)));
    const serials = Array.from({ length: qty }, (_, i) => sanitizeSerial(it.serials?.[i]));
    const ids = buildUnitIds(sku.asset_name, it.color || 'Standar', serials, takenUnitIds);
    ids.forEach((id) => takenUnitIds.add(id));
    const units: AssetUnit[] = ids.map((uid, i) => ({
      unit_id: uid,
      asset_id: sku.asset_id,
      color: it.color.trim() || 'Standar',
      condition_status: 'Sehat',
      arrival_status: 'Baru Tiba',
      // Notulen 6: unit baru "Dalam Perjalanan" sampai Cross-Check Bongkar Muat di lokasi tujuan
      current_location: TRANSIT_LOCATION,
      transit_batch_id: batchId,
      transit_destination: targetProj ? targetProj.project_name : targetLoc,
      transit_position: null,
      previous_location: null,
      last_carrier: user!.full_name,
      damage_detail: null,
      service_date: null,
      purchase_date: entryDate,
      purchase_price: Number(it.price_per_unit || 0),
      photo_url: sku.photo_url,
      updated_at: now,
      serial_number: serials[i] || null,
      supplier_name: supplier,
    }));
    return { sku, units, it };
  });

  await db.transaction(
    'rw',
    [
      db.material_stocks,
      db.materials,
      db.material_transactions,
      db.assets,
      db.asset_units,
      db.asset_movements,
      db.surat_jalan_batches,
      db.offline_sync_queue,
    ],
    async () => {
      for (const { mat, it, rows } of matRows) {
        await db.material_stocks.put(rows.stock);
        await db.material_transactions.add(rows.trx);
        const updatedMat: MaterialRecord = {
          ...mat,
          is_fifo: Boolean(it.is_fifo),
          qty_initial_purchased: rows.qtyPurchased,
          total_pcs_initial: rows.addedBase,
          purchase_date: entryDate,
          harga_beli_terakhir: rows.price,
          project_location: rows.stock.location_name || getDefaultWarehouseName(),
          status: mat.status === 'Dibuang' || mat.status === 'Hilang' ? 'Sehat' : mat.status,
          updated_at: now,
        };
        await db.materials.put(updatedMat);
        totalUnits += rows.addedBase;
        summaryParts.push(`${mat.material_name} (${rows.qtyText})`);
        syncOps.push(
          { table: 'material_stocks', method: 'UPSERT', payload: rows.stock },
          { table: 'materials', method: 'UPSERT', payload: updatedMat },
          { table: 'material_transactions', method: 'INSERT', payload: rows.trx }
        );
      }

      for (const { sku, units, it } of assetRows) {
        await db.asset_units.bulkPut(units);
        for (const u of units) {
          const mov: AssetMovement = {
            movement_id: uuid(),
            batch_id: batchId,
            asset_id: sku.asset_id,
            unit_id: u.unit_id,
            direction: 'MASUK',
            movement_type: 'MASUK_SUPPLIER',
            from_location: supplier || 'Supplier',
            to_location: u.transit_destination || targetLoc,
            handed_by: supplier || 'Supplier',
            received_by: user!.full_name,
            confirmation_status: 'TERKONFIRMASI',
            qty_moved: 1,
            evidence_photo_url: payload.document_photo_url || null,
            signature_url: payload.signature_url || null,
            notes: `Unit baru ${u.unit_id}${u.serial_number ? ` (S/N ${u.serial_number})` : ''}${
              canViewPrices(snapshot) ? ` @ ${formatRupiah(u.purchase_price)}` : ''
            }`,
            created_at: now,
            crosscheck_status: 'MENUNGGU_CROSSCHECK',
            qty_sent: 1,
            po_item_id: po ? it.po_item_id || null : null,
          };
          await db.asset_movements.add(mov);
          syncOps.push({ table: 'asset_units', method: 'UPSERT', payload: u }, { table: 'asset_movements', method: 'INSERT', payload: mov });
        }
        await db.assets.update(sku.asset_id, {
          qty_total: sku.qty_total + units.length,
          purchase_price: Number(it.price_per_unit || sku.purchase_price),
          purchase_date: entryDate,
          last_location: units[0]?.transit_destination || sku.last_location,
          updated_at: now,
        });
        totalUnits += units.length;
        summaryParts.push(`${sku.asset_name} (${units.length} Unit)`);
      }

      const itemsSummary = summaryParts.join(', ');
      await db.surat_jalan_batches.add({
        batch_id: batchId,
        batch_type: 'MASUK_SUPPLIER',
        direction: 'MASUK',
        items_summary: itemsSummary,
        project_id: targetProj ? targetProj.project_id : null,
        origin_location: supplier || 'Supplier',
        destination_location: targetProj ? targetProj.project_name : targetLoc,
        handed_by: supplier || 'Supplier',
        received_by: user!.full_name,
        asset_count: assetRows.length,
        material_count: matRows.length,
        total_units_moved: totalUnits,
        confirmation_status: 'TERKONFIRMASI',
        evidence_photo_url: payload.document_photo_url || null,
        signature_url: payload.signature_url || null,
        notes:
          payload.notes ||
          `Masuk dari ${supplier || 'Supplier'} (${entryDate}) → ${targetLoc}${po ? ` · PO ${po.po_number}` : ''}${
            payload.invoice_number?.trim() ? ` · Nota ${payload.invoice_number.trim()}` : ''
          }`,
        created_at: now,
        crosscheck_status: 'MENUNGGU_CROSSCHECK',
        po_id: po?.po_id || null,
        invoice_number: payload.invoice_number?.trim() || null,
      });
      await db.offline_sync_queue.put(
        buildQueueItem('MASUK_SUPPLIER', `${batchId}: ${itemsSummary} → ${targetLoc}`, syncOps)
      );
    }
  );

  if (isNetworkOnline(snapshot.meta)) await syncPendingQueue(snapshot.meta);
  return { batchId, totalUnits, itemCount: matRows.length + assetRows.length };
}

/** Saran nama material dari data Master lama (Lapis 1), termasuk stok 0 / Dibuang / Hilang. */
export function findMaterialSuggestions(snapshot: AppDatabaseSnapshot, query: string, limit = 6) {
  const q = normalizeText(query);
  if (q.length < 2) return [];
  return snapshot.materials
    .filter((m) => normalizeText(m.material_name).includes(q) || m.material_id.toLowerCase().includes(q))
    .slice(0, limit)
    .map((m) => ({ mat: m, stock: getMaterialAvailableTotal(m.material_id, snapshot.material_stocks) }));
}

export function findMaterialMergeTarget(
  snapshot: AppDatabaseSnapshot,
  name: string,
  size: string,
  factoryCode: string | null | undefined
): MaterialRecord | undefined {
  const fc = sanitizeFactoryCode(factoryCode);
  return snapshot.materials.find(
    (m) =>
      normalizeText(m.material_name) === normalizeText(name) &&
      normalizeText(m.size) === normalizeText(size) &&
      sanitizeFactoryCode(m.factory_code) === fc
  );
}

export function previewMaterialId(
  snapshot: AppDatabaseSnapshot,
  payload: { material_name: string; size: string; category: string; factory_code: string | null }
): { materialId: string; mergeTarget: MaterialRecord | null } {
  const target = findMaterialMergeTarget(snapshot, payload.material_name, payload.size, payload.factory_code);
  if (target) return { materialId: target.material_id, mergeTarget: target };
  if (!payload.material_name.trim()) return { materialId: '', mergeTarget: null };
  const cat = resolveCategory(snapshot, payload.category);
  return {
    materialId: buildMaterialId(
      cat?.prefix_code || 'MAT',
      payload.material_name,
      payload.factory_code,
      new Set(snapshot.materials.map((m) => m.material_id)),
      cat?.category_name || payload.category
    ),
    mergeTarget: null,
  };
}

export async function saveMaterialRecord(
  snapshot: AppDatabaseSnapshot,
  payload: {
    material_id?: string; // wajib saat edit
    material_name: string;
    size: string;
    category: string;
    factory_code: string | null;
    color_motif: string | null;
    motif_photo_url: string | null;
    photo_source?: 'UPLOAD' | 'SAMPLE' | null; // Notulen 11
    purchase_unit: PurchaseUnit;
    packs_per_box: number;
    pcs_per_pack: number;
    qty_purchased: number;
    price_per_unit: number;
    is_fifo: boolean;
    entry_date: string;
    placement_location: string; // 'Gudang Utama' atau nama proyek aktif
    position_detail: string | null;
    supplier_name: string | null;
    entry_source?: EntrySource | null; // Update 3 Des 2026: Sumber Barang
    // Notulen 9: Master Skala Satuan (opsional)
    unit_scale_id?: string | null;
    level_2_unit?: string | null;
    level_3_unit?: string | null;
    custom_conversion_note?: string | null;
  },
  isNew: boolean
): Promise<{ material_id: string; merged: boolean; batchId: string | null }> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'CRUD Master Material');

  // Notulen 9: skala satuan berjenjang (Kubik → Lonjor, Box → Pack → Biji, ...) memakai kolom isi yang sama
  const level2 = payload.level_2_unit?.trim() || null;
  const level3 = level2 ? payload.level_3_unit?.trim() || null : null;
  const isBox = payload.purchase_unit === 'Box' || Boolean(level2);
  const packs = isBox ? Math.max(1, Math.round(Number(payload.packs_per_box || 1))) : 1;
  const pcs = isBox && (!level2 || level3) ? Math.max(1, Math.round(Number(payload.pcs_per_pack || 1))) : 1;
  const scaleFields: Partial<MaterialRecord> = {
    unit_scale_id: payload.unit_scale_id || null,
    level_2_unit: level2,
    level_3_unit: level3,
    conv_2_to_3: level3 ? pcs : null,
    custom_conversion_note: payload.custom_conversion_note?.trim() || null,
    // Update 10 Des 2026: skala "konversi tidak pasti" (hebel) → Masuk Suplier isi dua satuan
    uncertain_conversion: Boolean(
      level2 &&
        payload.unit_scale_id &&
        (snapshot.master_unit_scales || []).find((sc) => sc.scale_id === payload.unit_scale_id)?.uncertain_conversion
    ),
  };
  const now = new Date().toISOString();
  const cat = resolveCategory(snapshot, payload.category);
  const categoryName = cat?.category_name || payload.category.trim();
  if (!categoryName) throw new Error('Kategori wajib dipilih.');
  if (!payload.material_name.trim()) throw new Error('Nama material wajib diisi.');

  if (!isNew) {
    const existing = snapshot.materials.find((m) => m.material_id === payload.material_id);
    if (!existing) throw new Error('Material tidak ditemukan.');
    // Update 10 Des 2026: stok lama per satuan besar (misal hebel per Kubik) jangan langsung dibaca sebagai Biji
    const oldFactor = Math.max(1, Number(existing.packs_per_box || 1)) * Math.max(1, Number(existing.pcs_per_pack || 1));
    const hasStock = snapshot.material_stocks.some(
      (st) => st.material_id === existing.material_id && Number(st.qty_available || 0) + Number(st.qty_in_transit || 0) > 0
    );
    if (oldFactor === 1 && packs * pcs > 1 && hasStock) {
      throw new Error(
        `Stok ${existing.material_name} masih dihitung per ${existing.purchase_unit}. Pakai tombol "Ubah stok barang lama ke skala ini" di Master Skala Satuan agar stoknya ikut dikonversi.`
      );
    }
    await db.materials.put({
      ...existing,
      material_name: payload.material_name.trim(),
      size: payload.size.trim(),
      category: categoryName,
      category_id: cat?.category_id || existing.category_id || null,
      factory_code: sanitizeFactoryCode(payload.factory_code) || null,
      color_motif: payload.color_motif?.trim() || null,
      motif_photo_url: payload.motif_photo_url || null,
      photo_source: payload.motif_photo_url
        ? payload.photo_source !== undefined
          ? payload.photo_source
          : existing.photo_source ?? null
        : null,
      purchase_unit: payload.purchase_unit,
      packs_per_box: packs,
      pcs_per_pack: pcs,
      ...scaleFields,
      harga_beli_terakhir: Number(payload.price_per_unit || existing.harga_beli_terakhir || 0),
      is_fifo: Boolean(payload.is_fifo),
      updated_at: now,
      ...(existing.import_info ? { import_info: markEditedAfterImport(existing.import_info) } : {}),
    });
    return { material_id: existing.material_id, merged: false, batchId: null };
  }

  // Pembelian ulang: gabung ke record lama HANYA jika Nama + Ukuran + Kode Pabrik/Motif sama
  const preview = previewMaterialId(snapshot, payload);
  const mergeTarget = preview.mergeTarget;
  const location = payload.placement_location || getDefaultWarehouseName();
  const proj = snapshot.projects.find((p) => p.project_name === location);
  const batchId = makeBatchId('MSK');

  const mat: MaterialRecord = mergeTarget
    ? {
        ...mergeTarget,
        harga_beli_terakhir: Number(payload.price_per_unit || 0),
        purchase_date: payload.entry_date || now.slice(0, 10),
        is_fifo: Boolean(payload.is_fifo) || Boolean(mergeTarget.is_fifo),
        status: ['Dibuang', 'Hilang'].includes(mergeTarget.status) ? 'Sehat' : mergeTarget.status,
        project_location: location,
        // Notulen 9: pembelian ulang memulihkan material dari Recycle Bin
        is_archived: false,
        archived_at: null,
        updated_at: now,
      }
    : {
        material_id: preview.materialId,
        material_name: payload.material_name.trim(),
        size: payload.size.trim(),
        purchase_unit: payload.purchase_unit,
        packs_per_box: packs,
        pcs_per_pack: pcs,
        qty_initial_purchased: Math.max(0, Number(payload.qty_purchased || 0)),
        total_pcs_initial: Math.max(0, Number(payload.qty_purchased || 0)) * packs * pcs,
        qty_remaining: 0,
        remaining_unit: (isBox ? (level2 ? level3 || level2 : 'Biji') : payload.purchase_unit) as RemainingUnit,
        purchase_date: payload.entry_date || now.slice(0, 10),
        qty_damaged: 0,
        service_date: null,
        status: 'Sehat',
        project_location: location,
        category: categoryName,
        category_id: cat?.category_id || null,
        color_motif: payload.color_motif?.trim() || null,
        motif_photo_url: payload.motif_photo_url || null,
        photo_source: payload.motif_photo_url ? payload.photo_source || 'UPLOAD' : null,
        min_stock_alert: 0,
        harga_beli_terakhir: Number(payload.price_per_unit || 0),
        updated_at: now,
        is_fifo: Boolean(payload.is_fifo),
        factory_code: sanitizeFactoryCode(payload.factory_code) || null,
        ...scaleFields,
      };

  const qty = Math.max(0, Number(payload.qty_purchased || 0));
  const entrySource: EntrySource = payload.entry_source || 'PEMBELIAN_BARU';
  const rows =
    qty > 0
      ? makeMaterialBatchRows(
          mat,
          {
            qty_purchase_unit: qty,
            price_per_purchase_unit: payload.price_per_unit,
            entry_date: payload.entry_date,
            supplier_name: entrySourceNeedsStore(entrySource) ? payload.supplier_name : null,
            location,
            position_detail: payload.position_detail,
            project_id: proj ? proj.project_id : null,
          },
          { batchId, now, userId: user!.user_id }
        )
      : null;

  await db.transaction(
    'rw',
    [db.materials, db.material_stocks, db.material_transactions, db.surat_jalan_batches],
    async () => {
      await db.materials.put(mat);
      if (rows) {
        await db.material_stocks.put({ ...rows.stock, entry_source: entrySource });
        await db.material_transactions.add(rows.trx);
        await db.surat_jalan_batches.add({
          batch_id: batchId,
          batch_type: 'MASUK_SUPPLIER',
          direction: 'MASUK',
          items_summary: `${mat.material_name} (${rows.qtyPurchased} ${mat.purchase_unit})`,
          origin_location: entrySourceOrigin(entrySource, payload.supplier_name),
          destination_location: location,
          entry_source: entrySource,
          project_id: proj ? proj.project_id : null,
          handed_by: entrySourceOrigin(entrySource, payload.supplier_name),
          received_by: user!.full_name,
          asset_count: 0,
          material_count: 1,
          total_units_moved: rows.addedBase,
          confirmation_status: 'TERKONFIRMASI',
          evidence_photo_url: null,
          signature_url: null,
          notes: `Tambah Material ${mat.material_id}${mergeTarget ? ' (batch baru pada record lama)' : ''} → ${location}`,
          created_at: now,
        });
      }
    }
  );
  // Notulen 5: posisi yang diketik manual otomatis masuk Master Posisi Akurat
  await rememberPosition(location, payload.position_detail).catch(() => undefined);
  return { material_id: mat.material_id, merged: Boolean(mergeTarget), batchId: rows ? batchId : null };
}

export async function performStockOpname(
  snapshot: AppDatabaseSnapshot,
  payload: { stock_id: string; physical_qty: number; notes: string }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Stok Opname Material');

  const stock = snapshot.material_stocks.find((s) => s.stock_id === payload.stock_id);
  if (!stock) throw new Error('Kantong stok tidak ditemukan.');
  const mat = snapshot.materials.find((m) => m.material_id === stock.material_id)!;
  const nextQty = Math.max(0, Number(payload.physical_qty));
  const diff = nextQty - stock.qty_available;
  const now = new Date().toISOString();

  await db.transaction('rw', [db.material_stocks, db.materials, db.material_transactions], async () => {
    await db.material_stocks.put({ ...stock, qty_available: nextQty, updated_at: now });
    const nextTotal = getMaterialAvailableTotal(mat.material_id, snapshot.material_stocks) + diff;
    await db.materials.put({ ...mat, status: computeMaterialStatus(mat, nextTotal), updated_at: now });
    await db.material_transactions.add({
      trx_id: uuid(),
      batch_id: makeBatchId('OPN'),
      stock_id: stock.stock_id,
      material_id: mat.material_id,
      direction: diff >= 0 ? 'MASUK' : 'KELUAR',
      trx_type: 'PENYESUAIAN_OPNAME',
      project_id: stock.origin_project_id,
      quantity: diff,
      unit_price: getUnitPricePerBase(mat),
      pic_user_id: user!.user_id,
      confirmation_status: 'TERKONFIRMASI',
      document_photo_url: null,
      signature_url: null,
      notes: payload.notes || `Stok opname ${stock.rack_location}: ${stock.qty_available} -> ${nextQty}`,
      created_at: now,
      qty_before: stock.qty_available,
      qty_after: nextQty,
    });
  });
}

/**
 * Opname material di proyek: saldo sistem disamakan dengan jumlah fisik. Wajib memilih task berjalan
 * yang memakai material ini (getRunningTasksForMaterial). Selisih dicatat sebagai transaksi OPNAME_PROYEK.
 */
/** Update 2 Des 2026: luas area opname proyek (P x L meter). Kosong / 0 = tidak dicatat. */
/** PR Master Ruangan: dasar hitung luas + ruangan yang dikerjakan + total luas pekerjaan. */
export interface WorkAreaPayload {
  basis: AreaBasis | null;
  rooms: OpnameRoomEntry[];
  total: number;
}
export function workAreaFields(work?: WorkAreaPayload | null) {
  if (!work) return {};
  const total = Math.round(Number(work.total || 0) * 100) / 100;
  return {
    area_basis: work.basis || null,
    opname_rooms: work.rooms && work.rooms.length ? work.rooms : null,
    work_area_total: total > 0 ? total : null,
  };
}

export function areaFields(area?: { length: number; width: number } | null) {
  const l = Number(area?.length || 0);
  const w = Number(area?.width || 0);
  if (!(l > 0) || !(w > 0)) return {};
  return { area_length_m: l, area_width_m: w, area_m2: Math.round(l * w * 100) / 100 };
}

export async function performProjectOpname(
  snapshot: AppDatabaseSnapshot,
  payload: {
    project_id: string;
    material_id: string;
    physical_qty: number;
    task_checklist_id: string;
    notes: string;
    area?: { length: number; width: number } | null;
    usage_note?: string | null;
    work?: WorkAreaPayload | null;
  }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Opname Material Proyek');
  const mat = snapshot.materials.find((m) => m.material_id === payload.material_id);
  if (!mat) throw new Error('Material tidak ditemukan.');
  const project = snapshot.projects.find((p) => p.project_id === payload.project_id);
  if (!project) throw new Error('Proyek tidak ditemukan.');
  const task = getRunningTasksForMaterial(snapshot, project.project_id, mat.material_id).find(
    (t) => t.checklist.checklist_id === payload.task_checklist_id
  );
  if (!task) throw new Error(`Pilih task berjalan di ${project.project_name} yang memakai ${mat.material_name}.`);

  const physical = Number(payload.physical_qty);
  if (!Number.isFinite(physical) || physical < 0) throw new Error('Jumlah fisik tidak valid.');
  const current = getProjectMaterialBalance(snapshot, project.project_id, mat.material_id);
  const diff = physical - current;
  if (Math.abs(diff) < 1e-9) throw new Error('Belum ada pemakaian: Stok Setelah Task Dilakukan masih sama dengan stok terakhir.');
  // Update 2 Des 2026: opname proyek hanya mencatat pemakaian — stok bertambah wajib lewat Transfer / Barang Masuk
  if (diff > 0) throw new Error('Stok tidak bisa bertambah lewat opname. Penambahan stok di proyek harus lewat Transfer / Barang Masuk.');

  // Batch referensi (FK stock_id): stok yang ditaruh langsung di proyek, atau batch kiriman terakhir.
  const refStockId =
    snapshot.material_stocks.find((s) => s.material_id === mat.material_id && s.location_name === project.project_name)?.stock_id ||
    snapshot.material_transactions
      .filter((t) => t.material_id === mat.material_id && t.project_id === project.project_id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.stock_id ||
    snapshot.material_stocks.find((s) => s.material_id === mat.material_id)?.stock_id;
  if (!refStockId) throw new Error(`Batch referensi ${mat.material_name} tidak ditemukan.`);

  const now = new Date().toISOString();
  const taskLabel = `${task.checklist.task_name} (${task.instance.progress_name})`;
  await db.transaction('rw', [db.materials, db.material_transactions], async () => {
    await db.material_transactions.add({
      trx_id: uuid(),
      batch_id: makeBatchId('OPP'),
      stock_id: refStockId,
      material_id: mat.material_id,
      direction: diff >= 0 ? 'MASUK' : 'KELUAR',
      trx_type: 'OPNAME_PROYEK',
      project_id: project.project_id,
      quantity: diff,
      unit_price: getUnitPricePerBase(mat),
      pic_user_id: user!.user_id,
      confirmation_status: 'TERKONFIRMASI',
      document_photo_url: null,
      signature_url: null,
      notes: `Opname ${project.project_name} · Task ${taskLabel}: ${current} -> ${physical}${
        payload.notes.trim() ? ` · ${payload.notes.trim()}` : ''
      }`,
      created_at: now,
      task_checklist_id: task.checklist.checklist_id,
      task_name: taskLabel,
      task_master_id: task.checklist.task_master_id || null,
      qty_before: current,
      qty_after: physical,
      usage_note: payload.usage_note?.trim() || null,
      ...areaFields(payload.area),
      ...workAreaFields(payload.work),
    });
    await db.materials.put({ ...mat, updated_at: now });
  });
}

// ============================================================================
// USERS & PROFILE MANAGEMENT (Settings Page)
// ============================================================================

export async function updateOwnProfile(
  snapshot: AppDatabaseSnapshot,
  payload: { full_name: string; phone: string; email: string }
) {
  const user = getActiveUser(snapshot);
  if (!user) throw new Error('Tidak ada pengguna aktif.');

  if (isOnlineMode()) {
    // Mode online: email login diatur OWNER (Daftar Pengguna).
    await db.users.update(user.user_id, { full_name: payload.full_name.trim(), phone: payload.phone.trim() });
    return;
  }
  await db.users.update(user.user_id, {
    full_name: payload.full_name.trim(),
    phone: payload.phone.trim(),
    email: payload.email.trim(),
  });
}

/** Notulen 7: simpan preferensi ukuran font milik user aktif sendiri (tidak memengaruhi user lain). */
export async function saveOwnFontScale(snapshot: AppDatabaseSnapshot, scale: FontScale, device?: DeviceClass) {
  const user = getActiveUser(snapshot);
  if (!user) throw new Error('Tidak ada pengguna aktif.');
  if (device) {
    // Update 3 Des 2026 22:44: simpan khusus perangkat (HP / Tablet / PC); ukuran umum tetap jadi cadangan
    const fresh = await db.users.get(user.user_id);
    const map = { ...(fresh?.font_scale_by_device || user.font_scale_by_device || {}), [device]: scale };
    await db.users.update(user.user_id, { font_scale_by_device: map });
    if (isOnlineMode() && device === 'MOBILE') await saveMyFontScaleOnline(scale);
    return;
  }
  await db.users.update(user.user_id, { font_scale: scale });
  if (isOnlineMode()) await saveMyFontScaleOnline(scale);
}

/** QA 11 Des 2026: simpan kontras untuk satu jenis perangkat milik user aktif sendiri. */
export async function saveOwnContrast(snapshot: AppDatabaseSnapshot, level: ContrastLevel, device: DeviceClass) {
  const user = getActiveUser(snapshot);
  if (!user) throw new Error('Tidak ada pengguna aktif.');
  const fresh = await db.users.get(user.user_id);
  const map = { ...(fresh?.contrast_by_device || user.contrast_by_device || {}), [device]: level };
  await db.users.update(user.user_id, { contrast_by_device: map });
}

/** 15 Des 2026: simpan Skala UI untuk satu jenis perangkat milik user aktif sendiri. */
export async function saveOwnUiScale(snapshot: AppDatabaseSnapshot, scale: UiScale, device: DeviceClass) {
  const user = getActiveUser(snapshot);
  if (!user) throw new Error('Tidak ada pengguna aktif.');
  const fresh = await db.users.get(user.user_id);
  const map = { ...(fresh?.ui_scale_by_device || user.ui_scale_by_device || {}), [device]: scale };
  await db.users.update(user.user_id, { ui_scale_by_device: map });
}

/** Notulen 8.1: simpan preferensi tema (Siang/Malam/Otomatis) milik user aktif sendiri. */
export async function saveOwnThemeMode(snapshot: AppDatabaseSnapshot, mode: ThemeMode) {
  const user = getActiveUser(snapshot);
  if (!user) throw new Error('Tidak ada pengguna aktif.');
  await db.users.update(user.user_id, { theme_mode: mode });
  if (isOnlineMode()) await saveMyThemeModeOnline(mode);
}

export async function saveUserByOwner(
  snapshot: AppDatabaseSnapshot,
  payload: {
    user_id?: string;
    full_name: string;
    email: string;
    role: UserRole;
    phone: string;
    is_active: boolean;
  }
) {
  const actor = getActiveUser(snapshot);
  assertRole(actor, ['ADMIN'], 'Manajemen Daftar Pengguna');

  const userId = payload.user_id || uuid();
  const prev = snapshot.users.find((u) => u.user_id === userId);
  await db.users.put({
    ...(prev || {}),
    user_id: userId,
    full_name: payload.full_name.trim(),
    email: payload.email.trim(),
    role: payload.role,
    phone: payload.phone.trim(),
    is_active: payload.is_active,
    created_at:
      snapshot.users.find((u) => u.user_id === userId)?.created_at || new Date().toISOString(),
  });
}

export async function deleteUserByOwner(snapshot: AppDatabaseSnapshot, targetUserId: string) {
  const actor = getActiveUser(snapshot);
  assertRole(actor, ['ADMIN'], 'Hapus Akun Pengguna');
  if (actor!.user_id === targetUserId) throw new Error('Tidak dapat menghapus akun yang sedang aktif.');
  await db.users.delete(targetUserId);
}

// ============================================================================
// DASHBOARD & PROYEK KPI COMPUTATION
// ============================================================================

/**
 * Barang yang SAAT INI berada di proyek — sumber tunggal untuk halaman Barang di Proyek
 * dan Card 1 Dashboard (Notulen 4 B.1) agar angkanya selalu sama.
 */
/** Notulen 7: unit milik SKU yang diarsipkan (Super Delete) ikut disembunyikan dari operasional aktif. */
export function isUnitOfArchivedSku(snapshot: AppDatabaseSnapshot, unit: { asset_id: string }): boolean {
  return Boolean(snapshot.assets.find((a) => a.asset_id === unit.asset_id)?.is_archived);
}

export function getItemsAtProjectsSummary(snapshot: AppDatabaseSnapshot) {
  const units = snapshot.asset_units.filter(
    (u) =>
      isProjectLocation(u.current_location) &&
      !['Dibuang', 'Hilang'].includes(u.condition_status) &&
      !isUnitOfArchivedSku(snapshot, u)
  );
  const materialEntries = snapshot.projects.flatMap((proj) =>
    snapshot.materials
      .map((m) => ({ m, bal: getProjectMaterialBalance(snapshot, proj.project_id, m.material_id), proj }))
      .filter(({ bal }) => bal > 0)
  );
  const dates = [
    ...units.map((u) => u.updated_at),
    ...snapshot.material_transactions.filter((t) => t.trx_type === 'KELUAR_PROYEK').map((t) => t.created_at),
  ]
    .filter(Boolean)
    .sort()
    .reverse();
  return {
    units,
    materialEntries,
    unitCount: units.length,
    materialCount: materialEntries.length,
    total: units.length + materialEntries.length,
    lastUpdate: dates[0] || null,
  };
}

export function getBatchDirection(b: SuratJalanBatch): 'MASUK' | 'KELUAR' | 'REFUND' {
  if (b.direction) return b.direction;
  if (b.batch_type === 'MASUK_SUPPLIER') return 'MASUK';
  if (b.batch_type === 'RETUR_PROYEK') return 'REFUND';
  return 'KELUAR';
}

/** Rincian barang terstruktur per Surat Jalan / Nota (dipakai modal Detail Riwayat). */
export function getBatchItemLines(snapshot: AppDatabaseSnapshot, batch: SuratJalanBatch) {
  const lines: Array<{
    key: string;
    kind: 'Aset' | 'Material';
    code: string;
    name: string;
    spec: string;
    qtyLabel: string;
    qtyNumber: number;
    unitIds: string[];
    detail: string | null;
  }> = [];
  const moves = snapshot.asset_movements.filter((m) => m.batch_id === batch.batch_id);
  const bySku = new Map<string, AssetMovement[]>();
  for (const m of moves) {
    const arr = bySku.get(m.asset_id) || [];
    arr.push(m);
    bySku.set(m.asset_id, arr);
  }
  for (const [assetId, arr] of bySku.entries()) {
    const sku = snapshot.assets.find((a) => a.asset_id === assetId);
    const unitIds = arr.map((m) => m.unit_id).filter((x): x is string => Boolean(x));
    const qty = arr.reduce((s, m) => s + Number(m.qty_moved || 1), 0);
    lines.push({
      key: `A:${assetId}`,
      kind: 'Aset',
      code: assetId,
      name: sku?.asset_name || assetId,
      spec: sku?.size || '-',
      qtyLabel: `${qty} Unit`,
      qtyNumber: qty,
      unitIds,
      detail: null,
    });
  }
  const trxs = snapshot.material_transactions.filter(
    (t) =>
      t.batch_id === batch.batch_id &&
      // Transfer: hanya hitung sisi masuk ke tujuan (hindari hitung ganda keluar + masuk)
      (t.trx_type !== 'TRANSFER_GUDANG' || t.direction === 'MASUK' || Number(t.quantity) > 0) &&
      (batch.batch_type !== 'TRANSFER_PROYEK' || t.trx_type === 'KELUAR_PROYEK')
  );
  const byMat = new Map<string, MaterialTransaction[]>();
  for (const t of trxs) {
    const arr = byMat.get(t.material_id) || [];
    arr.push(t);
    byMat.set(t.material_id, arr);
  }
  for (const [matId, arr] of byMat.entries()) {
    const mat = snapshot.materials.find((m) => m.material_id === matId);
    // Notulen 6: jumlah di surat jalan = qty_sent (jumlah fisik sehat diterima ditampilkan di detail)
    const qty = arr.reduce((s, t) => s + Math.abs(Number(t.qty_sent ?? t.quantity ?? 0)), 0);
    const goodQty = arr.reduce((s, t) => s + Number(t.qty_received_good ?? t.qty_sent ?? Math.abs(Number(t.quantity || 0))), 0);
    const hints = arr
      .map((t) => {
        const st = snapshot.material_stocks.find((x) => x.stock_id === t.stock_id);
        return st ? `${formatShortDate(getStockEntryDate(st))} · ${describeStockLocation(st)}` : null;
      })
      .filter((x): x is string => Boolean(x));
    // Update 10 Des 2026: nota Masuk Suplier menampilkan satuan yang diketik ("10 Kubik (832 Biji)" / "5 Pack (0,5 Box)")
    const l1Sum = arr.reduce((s, t) => s + Number(t.l1_qty || 0), 0);
    const inputUnits = Array.from(new Set(arr.map((t) => t.input_unit || '')));
    const inputSum = arr.reduce((s, t) => s + Number(t.input_qty || 0), 0);
    const fmtN = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 3 });
    const typedLabel = !mat
      ? null
      : l1Sum > 0 && arr.every((t) => Number(t.l1_qty || 0) > 0)
      ? `${fmtN(l1Sum)} ${mat.purchase_unit} (${fmtN(qty)} ${getBaseUnitLabel(mat)})`
      : inputUnits.length === 1 && inputUnits[0] && inputUnits[0] !== mat.purchase_unit && inputSum > 0
      ? `${fmtN(inputSum)} ${inputUnits[0]} (${formatPcsBreakdown(mat, qty)})`
      : null;
    lines.push({
      key: `M:${matId}`,
      kind: 'Material',
      code: matId,
      name: mat?.material_name || matId,
      spec: mat ? `${mat.size}${mat.color_motif ? ` · ${mat.color_motif}` : ''}` : '-',
      qtyLabel: typedLabel || (mat ? formatPcsBreakdown(mat, qty) : `${qty}`),
      qtyNumber: qty,
      unitIds: [],
      detail:
        [
          hints.length > 0 ? `Batch: ${Array.from(new Set(hints)).join(' | ')}` : null,
          arr.some((t) => t.crosscheck_status === 'SELISIH') && mat ? `Diterima sehat: ${formatPcsBreakdown(mat, goodQty)}` : null,
        ]
          .filter(Boolean)
          .join(' · ') || null,
    });
  }
  return lines;
}

/** Badge "Tujuan Proyek" dari unit SKU yang terakhir ditransfer — hanya tampil 24 jam. */
export function getSkuRecentTransferBadge(
  snapshot: AppDatabaseSnapshot,
  assetId: string,
  nowMs = Date.now()
): { project: string; at: string } | null {
  const last = snapshot.asset_movements
    .filter((m) => m.asset_id === assetId && m.movement_type === 'KELUAR_PROYEK')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!last) return null;
  const t = new Date(last.created_at).getTime();
  if (Number.isNaN(t) || nowMs - t > 24 * 3600 * 1000 || nowMs - t < 0) return null;
  return { project: last.to_location, at: last.created_at };
}

export function isBatchNew(stock: MaterialStock, nowMs = Date.now()): boolean {
  const ts = stock.received_at;
  if (!ts) return false;
  const t = new Date(ts).getTime();
  return !Number.isNaN(t) && nowMs - t >= 0 && nowMs - t <= 24 * 3600 * 1000;
}

// ============================================================================
// NOTULEN 4 B.6: RIWAYAT HARGA (unit aset & batch material)
// ============================================================================

export interface PricePoint {
  id: string;
  date: string; // YYYY-MM-DD
  ts: string;
  price: number; // per unit aset / per Satuan Beli material
  supplier: string;
  qty: number;
  qtyLabel: string;
}

export function getPriceHistory(
  snapshot: AppDatabaseSnapshot,
  kind: 'ASET' | 'MATERIAL',
  id: string
): PricePoint[] {
  if (kind === 'ASET') {
    const groups = new Map<string, PricePoint>();
    for (const u of snapshot.asset_units.filter((x) => x.asset_id === id)) {
      const date = (u.purchase_date || u.updated_at || '').slice(0, 10);
      const supplier = u.supplier_name?.trim() || '-';
      const price = Number(u.purchase_price || 0);
      const key = `${date}|${price}|${supplier}`;
      const g = groups.get(key);
      if (g) {
        g.qty += 1;
        g.qtyLabel = `${g.qty} Unit`;
      } else {
        groups.set(key, { id: key, date, ts: date, price, supplier, qty: 1, qtyLabel: '1 Unit' });
      }
    }
    return Array.from(groups.values())
      .filter((p) => p.date)
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  const mat = snapshot.materials.find((m) => m.material_id === id);
  if (!mat) return [];
  const factor = Math.max(1, mat.packs_per_box) * Math.max(1, mat.pcs_per_pack);
  return snapshot.material_transactions
    .filter((t) => t.material_id === id && t.trx_type === 'MASUK_SUPPLIER' && Number(t.quantity) > 0)
    .map((t) => {
      const st = snapshot.material_stocks.find((x) => x.stock_id === t.stock_id);
      const b = t.batch_id ? snapshot.surat_jalan_batches.find((x) => x.batch_id === t.batch_id) : undefined;
      const price =
        st && typeof st.purchase_price === 'number' && st.received_at
          ? st.purchase_price
          : Math.round(Number(t.unit_price || 0) * factor);
      const date = (st?.received_at && st.entry_date ? st.entry_date : t.created_at).slice(0, 10);
      // Update 10 Des 2026: batch hebel = Kubik nyata dari nota (bukan jumlah Biji ÷ isi perkiraan)
      const l1 = Number(t.l1_qty ?? st?.l1_qty ?? 0);
      const qtyPurchase = l1 > 0 ? l1 : Math.round((Number(t.quantity) / factor) * 100) / 100;
      const fmtN = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 3 });
      const inUnit = t.input_unit ?? st?.input_unit ?? null;
      const inQty = Number(t.input_qty ?? st?.input_qty ?? 0);
      const qtyLabel =
        l1 > 0
          ? `${fmtN(l1)} ${mat.purchase_unit} (${fmtN(Number(t.quantity))} ${getBaseUnitLabel(mat)} · ${formatRupiah(
              Math.round((l1 * price) / Math.max(1, Number(t.quantity)))
            )}/${getBaseUnitLabel(mat)})`
          : inUnit && inQty > 0 && inUnit !== mat.purchase_unit
          ? `${fmtN(qtyPurchase)} ${mat.purchase_unit} (${fmtN(inQty)} ${inUnit})`
          : `${fmtN(qtyPurchase)} ${mat.purchase_unit}`;
      return {
        id: t.trx_id,
        date,
        ts: t.created_at,
        price,
        supplier: st?.supplier_name || (b && b.batch_type === 'MASUK_SUPPLIER' ? b.handed_by : '') || '-',
        qty: qtyPurchase,
        qtyLabel,
      };
    })
    .sort((a, b) => (a.date === b.date ? a.ts.localeCompare(b.ts) : a.date.localeCompare(b.date)));
}

export function getDashboardMetrics(snapshot: AppDatabaseSnapshot) {
  const outboundAssetMoves = snapshot.asset_movements.filter((m) => m.movement_type === 'KELUAR_PROYEK');
  const outboundMatTrx = snapshot.material_transactions.filter((t) => t.trx_type === 'KELUAR_PROYEK');

  // Card 1: sinkron 100% dengan halaman Barang di Proyek
  const atProjects = getItemsAtProjectsSummary(snapshot);
  const totalOutUnits = atProjects.total;

  const allOutDates = [...outboundAssetMoves, ...outboundMatTrx]
    .map((x) => x.created_at)
    .sort()
    .reverse();

  const outboundBatches = [...snapshot.surat_jalan_batches]
    .filter((b) => b.batch_type === 'KELUAR_PROYEK')
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const latestBatch = outboundBatches[0] || null;

  // Card 3: sinkron 100% dengan akumulasi batch Barang Masuk (filter Riwayat "Barang Masuk / Datang")
  const inboundBatchList = snapshot.surat_jalan_batches.filter((b) => getBatchDirection(b) === 'MASUK');
  const latestInbound = [...inboundBatchList].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const totalInboundUnits = inboundBatchList.reduce((s, b) => s + Number(b.total_units_moved || 0), 0);

  // Damaged units from Asset_Units + Materials
  const damagedUnits = snapshot.asset_units.filter((u) => u.condition_status === 'Rusak' && !isUnitOfArchivedSku(snapshot, u));
  const damagedMaterials = snapshot.materials.filter((m) => m.qty_damaged > 0);
  const totalDamagedPcs =
    damagedUnits.length + damagedMaterials.reduce((s, m) => s + Number(m.qty_damaged || 0), 0);

  const damagedDates = [
    ...damagedUnits.map((u) => u.service_date || u.updated_at),
    ...damagedMaterials.map((m) => m.service_date || m.updated_at),
  ]
    .filter((x): x is string => Boolean(x))
    .sort()
    .reverse();

  const damagedCards = [
    ...damagedUnits.map((u) => {
      const sku = snapshot.assets.find((a) => a.asset_id === u.asset_id);
      return {
        id: u.unit_id,
        damageTitle: u.damage_detail || 'Perlu Perbaikan',
        // Notulen 8: judul card = nama barang saja (ID tidak ditampilkan)
        itemName: sku?.asset_name || u.asset_id,
        lastUpdate: u.service_date || u.updated_at,
        qtyDamaged: 1,
        unit: 'Biji',
        location: u.current_location,
        photo: u.damage_photo_url || u.photo_url || sku?.photo_url || null,
        // Notulen 8.1: foto kerusakan = media non-produk (Download + retensi 24 jam); foto SKU = produk (permanen)
        damagePhoto: Boolean(u.damage_photo_url),
        pendingRepair: Boolean(u.repair_pending_id),
      };
    }),
    ...damagedMaterials.map((m) => ({
      id: m.material_id,
      damageTitle: 'Material Rusak',
      itemName: m.material_name,
      lastUpdate: m.service_date || m.updated_at,
      qtyDamaged: m.qty_damaged,
      unit: 'Biji',
      location: m.project_location,
      photo: m.motif_photo_url || null,
      damagePhoto: false,
      pendingRepair: false,
    })),
  ];

  // Valuation ONLY counts Sehat active units
  const totalAssetValuation = snapshot.asset_units
    .filter((u) => u.condition_status === 'Sehat')
    .reduce((sum, u) => sum + Number(u.purchase_price || 0), 0);

  return {
    kpi: {
      totalOutUnits,
      outUnitCount: atProjects.unitCount,
      outMaterialCount: atProjects.materialCount,
      lastOutDate: atProjects.lastUpdate || allOutDates[0] || null,
      latestBatchUnits: latestBatch ? latestBatch.total_units_moved : 0,
      latestBatchId: latestBatch ? latestBatch.batch_id : '-',
      latestBatchDate: latestBatch ? latestBatch.created_at : null,
      totalInboundUnits,
      inboundBatchCount: inboundBatchList.length,
      latestInboundDate: latestInbound ? latestInbound.created_at : null,
      totalDamagedPcs,
      lastDamagedDate: damagedDates[0] || null,
    },
    damagedCards,
    totalAssetValuation,
  };
}

// ============================================================================
// NOTULEN 5: GUDANG (CRUD) & RINGKASAN STOK PER GUDANG
// ============================================================================

export function getWarehouseStockSummary(snapshot: AppDatabaseSnapshot, warehouseName: string) {
  const units = snapshot.asset_units.filter(
    (u) => normalizeLocation(u.current_location) === warehouseName && !['Dibuang', 'Hilang'].includes(u.condition_status)
  );
  const stocks = snapshot.material_stocks.filter(
    (st) => normalizeLocation(st.location_name) === warehouseName && Number(st.qty_available) > 0
  );
  const materialIds = new Set(stocks.map((st) => st.material_id));
  return {
    assetUnitCount: units.length,
    healthyUnitCount: units.filter((u) => u.condition_status === 'Sehat').length,
    damagedUnitCount: units.filter((u) => u.condition_status === 'Rusak').length,
    assetSkuCount: new Set(units.map((u) => u.asset_id)).size,
    materialCount: materialIds.size,
    materialBaseQty: stocks.reduce((sum, st) => sum + Number(st.qty_available || 0), 0),
    totalItems: units.length + materialIds.size,
  };
}

export async function saveWarehouse(
  snapshot: AppDatabaseSnapshot,
  payload: {
    warehouse_id?: string;
    warehouse_name: string;
    address?: string | null;
    pic_name?: string | null;
    google_maps_url?: string | null;
  }
): Promise<WarehouseRecord> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Kelola Gudang');
  const name = payload.warehouse_name.trim();
  if (!name) throw new Error('Nama gudang wajib diisi.');
  const list = snapshot.warehouses || [];
  const existing = payload.warehouse_id ? list.find((w) => w.warehouse_id === payload.warehouse_id) : undefined;
  if (list.some((w) => w.warehouse_id !== existing?.warehouse_id && normalizeText(w.warehouse_name) === normalizeText(name))) {
    throw new Error(`Nama gudang "${name}" sudah ada.`);
  }
  if (snapshot.projects.some((p) => normalizeText(p.project_name) === normalizeText(name))) {
    throw new Error(`"${name}" sudah dipakai sebagai nama proyek. Gunakan nama lain.`);
  }
  if (isTransitLocation(name)) throw new Error(`"${TRANSIT_LOCATION}" adalah status pengiriman, tidak bisa dipakai sebagai nama gudang.`);
  const rec: WarehouseRecord = {
    warehouse_id: existing?.warehouse_id || uuid(),
    warehouse_name: name,
    address: payload.address?.trim() || null,
    pic_name: payload.pic_name?.trim() || null,
    // Notulen 11: link Google Maps gudang (rute dari Detail Riwayat Mutasi). undefined = pertahankan nilai lama.
    google_maps_url:
      payload.google_maps_url === undefined ? existing?.google_maps_url ?? null : payload.google_maps_url?.trim() || null,
    is_default: existing ? existing.is_default : list.length === 0,
    created_at: existing?.created_at || new Date().toISOString(),
  };
  const oldName = existing?.warehouse_name;
  await db.transaction('rw', [db.warehouses, db.asset_units, db.assets, db.material_stocks, db.materials], async () => {
    await db.warehouses.put(rec);
    // Ganti nama gudang -> label lokasi barang ikut diperbarui (riwayat lama tetap apa adanya)
    if (oldName && oldName !== name) {
      const now = new Date().toISOString();
      for (const u of snapshot.asset_units) {
        const patch: Partial<AssetUnit> = {};
        if (u.current_location === oldName) patch.current_location = name;
        if (u.transit_destination === oldName) patch.transit_destination = name;
        if (u.previous_location === oldName) patch.previous_location = name;
        if (Object.keys(patch).length) await db.asset_units.update(u.unit_id, { ...patch, updated_at: now });
      }
      for (const a of snapshot.assets) {
        const patch: Partial<AssetRecord> = {};
        if (a.last_location === oldName) patch.last_location = name;
        if (a.previous_location === oldName) patch.previous_location = name;
        if (Object.keys(patch).length) await db.assets.update(a.asset_id, patch);
      }
      for (const st of snapshot.material_stocks) {
        if (st.location_name === oldName) {
          await db.material_stocks.update(st.stock_id, {
            location_name: name,
            rack_location: st.rack_location === oldName ? name : st.rack_location,
          });
        }
      }
      for (const m of snapshot.materials) {
        if (m.project_location === oldName) await db.materials.update(m.material_id, { project_location: name });
      }
    }
  });
  return rec;
}

export async function deleteWarehouse(snapshot: AppDatabaseSnapshot, warehouseId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Hapus Gudang');
  const wh = (snapshot.warehouses || []).find((w) => w.warehouse_id === warehouseId);
  if (!wh) throw new Error('Gudang tidak ditemukan.');
  if (wh.is_default) throw new Error('Gudang default tidak bisa dihapus.');
  const sum = getWarehouseStockSummary(snapshot, wh.warehouse_name);
  if (sum.assetUnitCount > 0 || sum.materialCount > 0) {
    throw new Error(
      `Gudang ${wh.warehouse_name} masih berisi ${sum.assetUnitCount} unit aset & ${sum.materialCount} material. Transfer dulu barangnya.`
    );
  }
  await db.transaction('rw', [db.warehouses, db.accurate_positions], async () => {
    await db.warehouses.delete(warehouseId);
    const pos = (snapshot.accurate_positions || []).filter((p) => p.warehouse_id === warehouseId);
    await db.accurate_positions.bulkDelete(pos.map((p) => p.position_id));
  });
}

/** Opsi lokasi penempatan / tujuan: semua gudang + proyek (status opsional). */
export function getLocationOptions(snapshot: AppDatabaseSnapshot, opts: { includeProjects?: 'ACTIVE' | 'ALL' | 'NONE' } = {}) {
  const mode = opts.includeProjects || 'ACTIVE';
  const wh = getWarehouses(snapshot).map((w) => ({ value: w.warehouse_name, label: w.warehouse_name, kind: 'GUDANG' as const }));
  const projects =
    mode === 'NONE'
      ? []
      : snapshot.projects
          .filter((p) => (mode === 'ALL' ? true : p.status !== 'SELESAI'))
          .map((p) => ({ value: p.project_name, label: p.project_name, kind: 'PROYEK' as const }));
  return [...wh, ...projects];
}

// ============================================================================
// NOTULEN 5: MASTER POSISI AKURAT (GUDANG per gudang, PROYEK shared)
// ============================================================================

export async function saveAccuratePosition(
  snapshot: AppDatabaseSnapshot,
  payload: { position_id?: string; scope_type: PositionScope; warehouse_id: string | null; position_name: string }
): Promise<AccuratePosition> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Master Posisi Akurat');
  const name = payload.position_name.trim();
  if (!name) throw new Error('Nama posisi akurat wajib diisi.');
  const whId = payload.scope_type === 'GUDANG' ? payload.warehouse_id : null;
  if (payload.scope_type === 'GUDANG' && !whId) throw new Error('Pilih gudang untuk posisi akurat gudang.');
  const list = snapshot.accurate_positions || [];
  const existing = payload.position_id ? list.find((p) => p.position_id === payload.position_id) : undefined;
  if (
    list.some(
      (p) =>
        p.position_id !== existing?.position_id &&
        p.scope_type === payload.scope_type &&
        (p.warehouse_id || null) === whId &&
        normalizeText(p.position_name) === normalizeText(name)
    )
  ) {
    throw new Error(`Posisi "${name}" sudah ada.`);
  }
  const rec: AccuratePosition = {
    position_id: existing?.position_id || uuid(),
    scope_type: payload.scope_type,
    warehouse_id: whId,
    position_name: name,
    created_at: existing?.created_at || new Date().toISOString(),
  };
  await db.accurate_positions.put(rec);
  return rec;
}

export async function deleteAccuratePosition(snapshot: AppDatabaseSnapshot, positionId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Hapus Posisi Akurat');
  await db.accurate_positions.delete(positionId);
}

/** Simpan posisi baru yang diketik manual di form agar muncul sebagai saran berikutnya. */
async function rememberPosition(location: string, position: string | null | undefined) {
  const name = position?.trim();
  if (!name) return;
  const isWh = isWarehouseLocation(location);
  const whId = isWh ? getWarehouseIdByName(normalizeLocation(location)) : null;
  const scope: PositionScope = isWh ? 'GUDANG' : 'PROYEK';
  const all = await db.accurate_positions.toArray();
  if (all.some((p) => p.scope_type === scope && (p.warehouse_id || null) === whId && normalizeText(p.position_name) === normalizeText(name))) return;
  await db.accurate_positions.put({
    position_id: uuid(),
    scope_type: scope,
    warehouse_id: whId,
    position_name: name,
    created_at: new Date().toISOString(),
  });
}
export { rememberPosition };

// ============================================================================
// NOTULEN 5: SUPER DELETE SKU (RECYCLE BIN — arsip tersembunyi, tanpa hapus permanen)
// ============================================================================

export function canSuperDeleteSku(snapshot: AppDatabaseSnapshot, sku: AssetRecord): { allowed: boolean; reason: string } {
  if (sku.is_archived) return { allowed: false, reason: 'SKU sudah diarsipkan.' };
  const stats = getSkuAggregateStats(sku, snapshot.asset_units);
  if (stats.healthyCount > 0 || stats.damagedCount > 0) {
    return { allowed: false, reason: 'Masih ada unit Sehat/Rusak.' };
  }
  const dup = snapshot.assets.some(
    (a) => a.asset_id !== sku.asset_id && !a.is_archived && normalizeText(a.asset_name) === normalizeText(sku.asset_name)
  );
  if (!dup) return { allowed: false, reason: 'Tidak ada SKU lain dengan nama yang sama.' };
  return { allowed: true, reason: 'Semua unit Dibuang/Hilang & nama SKU ganda.' };
}

/** Verifikasi password salah satu akun OWNER (untuk konfirmasi OWNER saat user aktif bukan OWNER). */
export function verifyOwnerPassword(snapshot: AppDatabaseSnapshot, password: string): boolean {
  const pw = password.trim();
  if (!pw) return false;
  return snapshot.users.some(
    (u) => isOwnerLike(u.role) && u.is_active && (u.password === pw || u.password_display === pw)
  );
}

export async function superDeleteSku(snapshot: AppDatabaseSnapshot, assetId: string, ownerPassword?: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Super Delete SKU');
  const ownerOk = isOnlineMode()
    ? await verifyOwnerPasswordOnline(ownerPassword || '')
    : verifyOwnerPassword(snapshot, ownerPassword || '');
  if (!isOwnerLike(user!.role) && !ownerOk) {
    throw new Error('Konfirmasi OWNER gagal: password OWNER salah atau belum dibuat.');
  }
  const sku = snapshot.assets.find((a) => a.asset_id === assetId);
  if (!sku) throw new Error('SKU tidak ditemukan.');
  const check = canSuperDeleteSku(snapshot, sku);
  if (!check.allowed) throw new Error(`Super Delete tidak diizinkan: ${check.reason}`);
  await db.assets.update(assetId, { is_archived: true, archived_at: new Date().toISOString() });
}

/** Notulen 7: jumlah unit yang masih terhubung dengan SKU (selain Dibuang/Hilang) — untuk peringatan Tahap 1. */
export function getSkuLinkedUnitStats(snapshot: AppDatabaseSnapshot, assetId: string) {
  const units = snapshot.asset_units.filter((u) => u.asset_id === assetId);
  const active = units.filter((u) => !['Dibuang', 'Hilang'].includes(u.condition_status));
  return {
    totalUnits: units.length,
    activeUnits: active.length,
    healthy: active.filter((u) => u.condition_status === 'Sehat').length,
    damaged: active.filter((u) => u.condition_status === 'Rusak').length,
    locations: Array.from(new Set(active.map((u) => normalizeLocation(u.current_location)))),
  };
}

export const FORCE_ARCHIVE_PHRASE = 'HAPUS SKU';

/**
 * Notulen 7: Super Delete dari tab Arsip SKU (khusus OWNER). Berbeda dari Super Delete di Master Aset,
 * SKU tetap diarsipkan paksa ke Recycle Bin (is_archived = TRUE) walau masih punya unit. Unit tidak
 * dihapus; ikut tersembunyi dari menu utama, autocomplete, transfer & QR sampai SKU dipulihkan.
 */
export async function forceArchiveSku(snapshot: AppDatabaseSnapshot, assetId: string, confirmPhrase: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Super Delete SKU (Arsip Paksa)');
  if (confirmPhrase.trim() !== FORCE_ARCHIVE_PHRASE) {
    throw new Error(`Ketik frasa "${FORCE_ARCHIVE_PHRASE}" untuk melanjutkan.`);
  }
  const sku = snapshot.assets.find((a) => a.asset_id === assetId);
  if (!sku) throw new Error('SKU tidak ditemukan.');
  if (sku.is_archived) throw new Error('SKU sudah ada di Recycle Bin.');
  // Update 2 Des 2026 21:11: hanya bila SKU tanpa unit aktif atau semua unitnya Hilang / Dibuang
  const notDisposed = snapshot.asset_units.filter(
    (u) => u.asset_id === assetId && !u.is_archived && u.condition_status !== 'Dibuang' && u.condition_status !== 'Hilang'
  );
  if (notDisposed.length > 0) throw new Error(`Super Delete ditolak: masih ada ${notDisposed.length} unit yang belum Hilang/Dibuang.`);
  await db.assets.update(assetId, { is_archived: true, archived_at: new Date().toISOString() });
}

export async function restoreArchivedSku(snapshot: AppDatabaseSnapshot, assetId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Pulihkan SKU dari Arsip');
  await db.assets.update(assetId, { is_archived: false, archived_at: null });
}

// ============================================================================
// NOTULEN 5: DATA DUMMY QA (OWNER) — uji cepat alur Perbaiki [ID] tanpa nota/video asli
// ============================================================================

export function isDummyUnit(snapshot: AppDatabaseSnapshot, unit: AssetUnit): boolean {
  if (unit.is_dummy) return true;
  return Boolean(snapshot.assets.find((a) => a.asset_id === unit.asset_id)?.is_dummy);
}

const DUMMY_NAMES = ['Bor Dummy QA', 'Gerinda Dummy QA', 'Molen Dummy QA', 'Waterpass Dummy QA', 'Genset Dummy QA'];

export async function generateDummyAssets(
  snapshot: AppDatabaseSnapshot,
  payload: { mode: 'SATUAN' | 'BATCH'; count: number; damaged: number; location?: string | null; name?: string }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Generate Data Dummy QA');
  const count = payload.mode === 'SATUAN' ? 1 : Math.min(50, Math.max(1, Math.floor(Number(payload.count || 1))));
  const damaged = Math.min(count, Math.max(0, Math.floor(Number(payload.damaged || 0))));
  const location = normalizeLocation(payload.location);
  const now = new Date().toISOString();
  const idx = snapshot.assets.filter((a) => a.is_dummy).length;
  const name = payload.name?.trim() || `${DUMMY_NAMES[idx % DUMMY_NAMES.length]} ${idx + 1}`;
  const cat = getCategoriesByType(snapshot, 'ASET')[0];
  const skuId = buildAssetSkuId('DMY', name, new Set(snapshot.assets.map((a) => a.asset_id)));
  const unitIds = buildUnitIds(name, 'Dummy', Array.from({ length: count }, () => ''), new Set(snapshot.asset_units.map((u) => u.unit_id)));
  const units: AssetUnit[] = unitIds.map((id, i) => {
    const isBroken = i < damaged;
    return {
      unit_id: id,
      asset_id: skuId,
      color: 'Dummy',
      condition_status: isBroken ? 'Rusak' : 'Sehat',
      arrival_status: 'Normal',
      current_location: location,
      previous_location: null,
      last_carrier: user!.full_name,
      damage_detail: isBroken ? 'Kerusakan dummy QA' : null,
      service_date: isBroken ? now.slice(0, 10) : null,
      purchase_date: now.slice(0, 10),
      purchase_price: 100000,
      photo_url: DEFAULT_ASSET_PHOTO,
      updated_at: now,
      serial_number: null,
      supplier_name: 'QA Dummy',
      is_dummy: true,
      warehouse_id: getWarehouseIdByName(location),
    };
  });
  const sku: AssetRecord = {
    asset_id: skuId,
    asset_name: name,
    size: 'Dummy',
    qty_total: count,
    purchase_date: now.slice(0, 10),
    qty_damaged: damaged,
    service_date: null,
    status: damaged > 0 ? 'Rusak' : 'Sehat',
    last_location: location,
    previous_location: null,
    last_carrier: user!.full_name,
    category: cat?.category_name || 'Perkakas Tangan',
    category_id: cat?.category_id || null,
    purchase_price: 100000,
    damage_detail: damaged > 0 ? 'Kerusakan dummy QA' : null,
    photo_url: DEFAULT_ASSET_PHOTO,
    updated_at: now,
    is_project_standby: false,
    is_dummy: true,
  };
  await db.transaction('rw', [db.assets, db.asset_units], async () => {
    await db.assets.put(sku);
    await db.asset_units.bulkPut(units);
  });
  return { sku, units };
}

export function getDummyUnits(snapshot: AppDatabaseSnapshot): AssetUnit[] {
  return snapshot.asset_units.filter((u) => isDummyUnit(snapshot, u));
}

async function purgeDummyRows(snapshot: AppDatabaseSnapshot, unitIds: string[]) {
  const ids = new Set(unitIds);
  await db.transaction(
    'rw',
    [db.assets, db.asset_units, db.asset_movements, db.asset_repairs, db.asset_disposal_requests],
    async () => {
      await db.asset_units.bulkDelete(unitIds);
      const movs = snapshot.asset_movements.filter((m) => m.unit_id && ids.has(m.unit_id)).map((m) => m.movement_id);
      await db.asset_movements.bulkDelete(movs);
      const reps = snapshot.asset_repairs.filter((r) => ids.has(r.unit_id)).map((r) => r.repair_id);
      await db.asset_repairs.bulkDelete(reps);
      const reqs = snapshot.asset_disposal_requests.filter((r) => r.unit_id && ids.has(r.unit_id)).map((r) => r.request_id);
      await db.asset_disposal_requests.bulkDelete(reqs);
      // SKU dummy tanpa unit tersisa ikut dihapus
      for (const a of snapshot.assets.filter((x) => x.is_dummy)) {
        const left = snapshot.asset_units.filter((u) => u.asset_id === a.asset_id && !ids.has(u.unit_id)).length;
        if (left === 0) await db.assets.delete(a.asset_id);
        else await db.assets.update(a.asset_id, { qty_total: left });
      }
    }
  );
}

export async function deleteDummyUnit(snapshot: AppDatabaseSnapshot, unitId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Hapus Data Dummy QA');
  const unit = snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit || !isDummyUnit(snapshot, unit)) throw new Error('Hanya unit dummy yang bisa dihapus di sini.');
  await purgeDummyRows(snapshot, [unitId]);
}

export async function deleteAllDummyData(snapshot: AppDatabaseSnapshot) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Hapus Semua Data Dummy QA');
  const ids = getDummyUnits(snapshot).map((u) => u.unit_id);
  await purgeDummyRows(snapshot, ids);
  return ids.length;
}

// ============================================================================
// NOTULEN 5: RIWAYAT HARGA MANUAL, DISKON MEMBER & SUMBER EKSTERNAL
// ============================================================================

export const PRICE_SOURCE_LABEL: Record<PriceSourceCategory, string> = {
  TRANSAKSI_MANUAL: 'Input Manual',
  GOOGLE_SHEET: 'Google Sheet',
  EXCEL: 'Excel / CSV',
  INTERNET: 'Internet',
  HARGA_AWAL: 'Harga Awal',
};

export function formatDiscountBadge(ref: Pick<PriceReference, 'discount_status' | 'discount_percent'>): string {
  if (ref.discount_status === 'MEMBER_DISCOUNT') {
    return ref.discount_percent ? `Diskon Member ${ref.discount_percent}%` : 'Diskon Member';
  }
  if (ref.discount_status === 'NO_DISCOUNT') return 'Tanpa Diskon';
  return 'Diskon Tidak Diketahui';
}

export function getPriceReferences(
  snapshot: AppDatabaseSnapshot,
  kind: 'ASET' | 'MATERIAL',
  id: string,
  group: 'MANUAL' | 'EXTERNAL' | 'ALL' = 'ALL'
): PriceReference[] {
  return (snapshot.price_references || [])
    .filter((r) => (kind === 'ASET' ? r.asset_id === id : r.material_id === id))
    .filter((r) =>
      group === 'ALL'
        ? true
        : group === 'MANUAL'
        ? r.source_category === 'TRANSAKSI_MANUAL' || r.source_category === 'HARGA_AWAL'
        : r.source_category !== 'TRANSAKSI_MANUAL' && r.source_category !== 'HARGA_AWAL'
    )
    .sort((a, b) => a.price_date.localeCompare(b.price_date));
}

export interface PriceReferenceInput {
  item_type: 'ASET' | 'MATERIAL';
  item_id: string;
  price: number;
  store_name: string;
  price_date: string;
  source_category: PriceSourceCategory;
  discount_status: DiscountStatus;
  discount_percent?: number | null;
  source_url?: string | null;
  notes?: string | null;
}

function buildPriceRef(snapshot: AppDatabaseSnapshot, input: PriceReferenceInput, userName: string): PriceReference {
  const isAsset = input.item_type === 'ASET';
  const sku = isAsset ? snapshot.assets.find((a) => a.asset_id === input.item_id) : undefined;
  const mat = !isAsset ? snapshot.materials.find((m) => m.material_id === input.item_id) : undefined;
  if (!sku && !mat) throw new Error('Pilih aset/material terlebih dahulu.');
  const price = Math.round(Number(input.price || 0));
  if (!(price > 0)) throw new Error('Harga wajib lebih dari 0.');
  const pct = input.discount_status === 'MEMBER_DISCOUNT' ? Number(input.discount_percent || 0) || null : null;
  if (pct !== null && (pct < 0 || pct > 100)) throw new Error('Persentase diskon harus 0–100%.');
  return {
    ref_id: uuid(),
    item_type: input.item_type,
    asset_id: sku?.asset_id || null,
    material_id: mat?.material_id || null,
    item_name: sku?.asset_name || mat?.material_name || '-',
    price,
    store_name: input.store_name.trim() || '-',
    price_date: input.price_date || getTodayIsoDate(),
    source_category: input.source_category,
    is_member_discount: input.discount_status === 'MEMBER_DISCOUNT',
    discount_percent: pct,
    discount_status: input.discount_status,
    source_url: input.source_url?.trim() || null,
    notes: input.notes?.trim() || null,
    created_by: userName,
    created_at: new Date().toISOString(),
  };
}

export async function savePriceReference(snapshot: AppDatabaseSnapshot, input: PriceReferenceInput) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Tambah Riwayat Harga');
  const rec = buildPriceRef(snapshot, input, user!.full_name);
  await db.price_references.put(rec);
  await db.offline_sync_queue.put(
    buildQueueItem('PRICE_REFERENCE', `Harga ${rec.item_name} ${formatRupiah(rec.price)} (${rec.store_name})`, [
      { table: 'external_price_references', method: 'INSERT', payload: rec },
    ])
  );
  if (isNetworkOnline(snapshot.meta)) await syncPendingQueue(snapshot.meta);
  return rec;
}

export async function importPriceReferences(snapshot: AppDatabaseSnapshot, inputs: PriceReferenceInput[], meta?: ImportSourceMeta) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Impor Riwayat Harga');
  const rows: PriceReference[] = [];
  const errors: string[] = [];
  inputs.forEach((inp, i) => {
    try {
      rows.push(buildPriceRef(snapshot, inp, user!.full_name));
    } catch (err) {
      errors.push(`Baris ${i + 1}: ${err instanceof Error ? err.message : 'tidak valid'}`);
    }
  });
  if (meta && rows.length > 0) {
    const info = buildImportInfo(meta, user?.full_name || null, rows.length, errors.length);
    for (const r of rows) r.import_info = info;
  }
  if (rows.length > 0) {
    await db.price_references.bulkPut(rows);
    await db.offline_sync_queue.put(
      buildQueueItem(
        'PRICE_REFERENCE_IMPORT',
        `Impor ${rows.length} referensi harga`,
        rows.map((r) => ({ table: 'external_price_references', method: 'INSERT' as const, payload: r }))
      )
    );
  }
  return { saved: rows.length, errors };
}

export async function deletePriceReference(snapshot: AppDatabaseSnapshot, refId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Hapus Riwayat Harga');
  await db.price_references.delete(refId);
}

/** Cari aset/material (bukan arsip) berdasarkan nama/ID — dipakai impor harga dari Sheet/Excel. */
export function matchItemByName(
  snapshot: AppDatabaseSnapshot,
  text: string
): { item_type: 'ASET' | 'MATERIAL'; item_id: string } | null {
  const q = normalizeText(text);
  if (!q) return null;
  const a =
    snapshot.assets.find((x) => !x.is_archived && (x.asset_id.toLowerCase() === q || normalizeText(x.asset_name) === q)) ||
    snapshot.assets.find((x) => !x.is_archived && normalizeText(x.asset_name).includes(q));
  const m =
    snapshot.materials.find((x) => x.material_id.toLowerCase() === q || normalizeText(x.material_name) === q) ||
    snapshot.materials.find((x) => normalizeText(x.material_name).includes(q));
  if (a && (!m || normalizeText(a.asset_name) === q)) return { item_type: 'ASET', item_id: a.asset_id };
  if (m) return { item_type: 'MATERIAL', item_id: m.material_id };
  return null;
}

// ============================================================================
// NOTULEN 5: SECURITY QUESTION & PASSWORD (Pengaturan Akun)
// ============================================================================

export const SUGGESTED_SECURITY_QUESTIONS = [
  'Nama gadis ibu kandung?',
  'Nama hewan peliharaan pertama?',
  'Nama kota tempat lahir?',
  'Nama sekolah dasar pertama?',
  'Makanan favorit masa kecil?',
  'Nama sahabat masa kecil?',
];

export function isSecurityQuestionsEnabled(snapshot: AppDatabaseSnapshot): boolean {
  const v = snapshot.meta?.enable_security_questions;
  return v === undefined ? true : v === true || v === 'true';
}

export function userNeedsSecurityQuestions(snapshot: AppDatabaseSnapshot, user: UserRecord | null): boolean {
  if (!user || !isSecurityQuestionsEnabled(snapshot)) return false;
  // Mode online: jawaban disimpan di server, jadi baru diminta saat ada koneksi.
  if (isOnlineMode() && typeof navigator !== 'undefined' && !navigator.onLine) return false;
  return !user.has_set_security_questions;
}

export async function setSecurityQuestionsEnabled(snapshot: AppDatabaseSnapshot, enabled: boolean) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Toggle Security Question');
  await db.app_meta.put({ key: 'enable_security_questions', value: enabled });
}

export async function saveSecurityQuestions(
  snapshot: AppDatabaseSnapshot,
  payload: { q1: string; a1: string; q2: string; a2: string } & Partial<OwnerProof>
) {
  const user = getActiveUser(snapshot);
  if (!user) throw new Error('Tidak ada pengguna aktif.');
  const q1 = payload.q1.trim();
  const q2 = payload.q2.trim();
  if (!q1 || !q2) throw new Error('Kedua pertanyaan keamanan wajib diisi.');
  if (normalizeText(q1) === normalizeText(q2)) throw new Error('Pertanyaan 1 dan 2 harus berbeda.');
  if (!normalizeAnswer(payload.a1) || !normalizeAnswer(payload.a2)) throw new Error('Jawaban wajib diisi.');
  if (isOnlineMode()) {
    // Jawaban hanya dikirim ke server (disimpan teracak), tidak pernah di Dexie / cloud data.
    await saveMySecurityQuestions({ ...payload, q1, q2 });
    await db.users.update(user.user_id, {
      security_question_1: q1,
      security_answer_1: undefined,
      security_question_2: q2,
      security_answer_2: undefined,
      has_set_security_questions: true,
    });
    return;
  }
  await db.users.update(user.user_id, {
    security_question_1: q1,
    security_answer_1: normalizeAnswer(payload.a1),
    security_question_2: q2,
    security_answer_2: normalizeAnswer(payload.a2),
    has_set_security_questions: true,
  });
}

/** Hanya mode lokal (tanpa server). Mode online mencocokkan jawaban di /api/auth/security. */
export function verifySecurityAnswer(user: UserRecord, which: 1 | 2, answer: string): boolean {
  const stored = which === 1 ? user.security_answer_1 : user.security_answer_2;
  return Boolean(stored) && normalizeAnswer(answer) === normalizeAnswer(stored);
}

/**
 * Buat / ubah password user aktif. Bila Security Question ON & user sudah mengisinya,
 * wajib menjawab salah satu pertanyaan dengan benar. Mode online juga meminta password lama,
 * dan keduanya diperiksa server.
 */
export async function changeOwnPassword(
  snapshot: AppDatabaseSnapshot,
  payload: { new_password: string } & Partial<OwnerProof>
) {
  const user = getActiveUser(snapshot);
  if (!user) throw new Error('Tidak ada pengguna aktif.');
  const pw = payload.new_password.trim();
  const minLen = isOnlineMode() ? 6 : 4;
  if (pw.length < minLen) throw new Error(`Password minimal ${minLen} karakter.`);
  if (isOnlineMode()) {
    // Password disimpan terenkripsi oleh Supabase Auth, tidak pernah di Dexie / cloud data.
    await changeMyPassword({ ...payload, old_password: payload.old_password || '', new_password: pw });
    await db.users.update(user.user_id, { has_password: true });
    return;
  }
  if (isSecurityQuestionsEnabled(snapshot) && user.has_set_security_questions) {
    if (!payload.question_no || !verifySecurityAnswer(user, payload.question_no, payload.answer || '')) {
      throw new Error('Jawaban pertanyaan keamanan salah.');
    }
  }
  await db.users.update(user.user_id, { password: pw, password_display: pw });
}

export async function resetUserSecurityQuestions(snapshot: AppDatabaseSnapshot, targetUserId: string) {
  const actor = getActiveUser(snapshot);
  assertRole(actor, ['OWNER'], 'Reset Pertanyaan Keamanan');
  if (isOnlineMode()) await resetSecurityQuestionsOnline(targetUserId);
  await db.users.update(targetUserId, {
    security_question_1: null,
    security_answer_1: null,
    security_question_2: null,
    security_answer_2: null,
    has_set_security_questions: false,
  });
}

// ============================================================================
// NOTULEN 5: KEBUTUHAN PROYEK -> KIRIM BARANG (auto-fill keranjang + konfirmasi asal)
// ============================================================================

export interface ShortfallItem {
  key: string;
  item_type: 'ASET' | 'MATERIAL';
  asset_id: string | null;
  material_id: string | null;
  item_name: string;
  item_size: string;
  qty: number; // kekurangan (unit aset / satuan dasar material)
  unit: string;
  unit_price: number;
  value: number;
}

/** Kekurangan barang (status Urgent) fase aktif sebuah proyek + nilai nominalnya. */
export function getProjectShortfallItems(snapshot: AppDatabaseSnapshot, project: ProjectRecord): ShortfallItem[] {
  const inst = getCurrentProjectInstance(snapshot, project.project_id);
  if (!inst) return [];
  const reqs = computeProjectRequirementStatuses(snapshot, project, inst.progress_master_id);
  const out: ShortfallItem[] = [];
  for (const r of reqs) {
    if (r.urgency_status !== 'URGENT') continue;
    if (r.item_type === 'ASET' && r.asset_id) {
      const sku = snapshot.assets.find((a) => a.asset_id === r.asset_id);
      const qty = Math.max(0, Number(r.qty_required) - Number(r.qty_at_project || 0));
      if (qty <= 0) continue;
      const price = Number(sku?.purchase_price || 0);
      out.push({ key: r.key, item_type: 'ASET', asset_id: r.asset_id, material_id: null, item_name: r.item_name, item_size: r.item_size, qty, unit: 'Unit', unit_price: price, value: qty * price });
    } else if (r.item_type === 'MATERIAL' && r.material_id) {
      const mat = snapshot.materials.find((m) => m.material_id === r.material_id);
      if (!mat) continue;
      const need = convertToBasePcs(mat, r.qty_required, r.unit) - Number(r.qty_at_project || 0);
      if (need <= 0) continue;
      const price = getUnitPricePerBase(mat);
      out.push({ key: r.key, item_type: 'MATERIAL', asset_id: null, material_id: r.material_id, item_name: r.item_name, item_size: r.item_size, qty: need, unit: getBaseUnitLabel(mat), unit_price: price, value: Math.round(need * price) });
    }
  }
  return out;
}

/** Total nominal kebutuhan (seluruh baris kebutuhan fase aktif: qty dibutuhkan × harga). */
export function getRequirementsNominal(snapshot: AppDatabaseSnapshot, reqs: ProjectRequirementStatus[]): number {
  let total = 0;
  for (const r of reqs) {
    if (r.item_type === 'ASET' && r.asset_id) {
      const sku = snapshot.assets.find((a) => a.asset_id === r.asset_id);
      total += Number(r.qty_required || 0) * Number(sku?.purchase_price || 0);
    } else if (r.material_id) {
      const mat = snapshot.materials.find((m) => m.material_id === r.material_id);
      if (mat) total += convertToBasePcs(mat, r.qty_required, r.unit) * getUnitPricePerBase(mat);
    }
  }
  return Math.round(total);
}

export interface SourceOption {
  location: string;
  kind: 'GUDANG' | 'PROYEK';
  project_id: string | null;
  coveredItems: number;
  totalItems: number;
  detail: string;
}

/** Ketersediaan barang kebutuhan di tiap gudang & proyek lain (untuk dialog "Ambil dari mana?"). */
export function getSourceOptionsForItems(
  snapshot: AppDatabaseSnapshot,
  items: ShortfallItem[],
  excludeLocation: string | null
): SourceOption[] {
  const res: SourceOption[] = [];
  const evalLoc = (location: string, kind: 'GUDANG' | 'PROYEK', projectId: string | null) => {
    let covered = 0;
    const parts: string[] = [];
    for (const it of items) {
      let avail = 0;
      if (it.item_type === 'ASET' && it.asset_id) {
        avail = snapshot.asset_units.filter(
          (u) => u.asset_id === it.asset_id && normalizeLocation(u.current_location) === location && u.condition_status === 'Sehat'
        ).length;
      } else if (it.material_id) {
        avail =
          kind === 'GUDANG'
            ? getMaterialAvailableTotal(it.material_id, snapshot.material_stocks, location)
            : getProjectMaterialBalance(snapshot, projectId!, it.material_id);
      }
      if (avail > 0) {
        if (avail >= it.qty) covered += 1;
        parts.push(`${it.item_name}: ${avail}/${it.qty} ${it.unit}`);
      }
    }
    if (kind === 'GUDANG' || parts.length > 0) {
      res.push({ location, kind, project_id: projectId, coveredItems: covered, totalItems: items.length, detail: parts.join(' · ') || 'Tidak ada stok barang kebutuhan' });
    }
  };
  for (const w of getWarehouses(snapshot)) {
    if (w.warehouse_name !== excludeLocation) evalLoc(w.warehouse_name, 'GUDANG', null);
  }
  for (const p of snapshot.projects) {
    if (p.project_name !== excludeLocation) evalLoc(p.project_name, 'PROYEK', p.project_id);
  }
  return res.sort((a, b) => b.coveredItems - a.coveredItems || (a.kind === b.kind ? 0 : a.kind === 'GUDANG' ? -1 : 1));
}

/** Foto barang (SKU Master Aset / foto motif Material) untuk pop-up foto di keranjang & card. */
export function getItemPhoto(snapshot: AppDatabaseSnapshot, kind: 'ASET' | 'MATERIAL', id: string): string | null {
  if (kind === 'ASET') {
    const sku = snapshot.assets.find((a) => a.asset_id === id);
    return sku?.photo_url || snapshot.asset_units.find((u) => u.asset_id === id && u.photo_url)?.photo_url || null;
  }
  return snapshot.materials.find((m) => m.material_id === id)?.motif_photo_url || null;
}
