/**
 * Notulen 11 — QA 02 Des 2026 (iPhone 15):
 *  - Toggle aturan Opname "material wajib punya task berjalan" + Opname dengan task Input Manual
 *  - Master Task: filter Input Manual, deteksi kemiripan nama & Merge task
 *  - Master Foto / Edit Foto (unit aset & material) + sinkron foto Master SKU dari Unit ID pertama
 *  - Edit Posisi Akurat per item dari Detail Riwayat Mutasi
 * Semua perubahan lewat Dexie (offline-first) sehingga ikut sinkron ke Supabase lewat sync_records.
 */
import { db } from './dexieDb';
import {
  assertRole,
  getActiveUser,
  getBaseUnitLabel,
  getBatchRoute,
  getProjectMaterialBalance,
  getUnitPricePerBase,
  getWarehouseIdByName,
  isWarehouseLocation,
  normalizeLocation, areaFields, workAreaFields, type WorkAreaPayload } from './inventoryEngine';
import { normalizeText } from './categoryEngine';
import { DEFAULT_ASSET_PHOTO } from './seedData';
import type {
  AppDatabaseSnapshot,
  AssetUnit,
  MaterialRecord,
  SuratJalanBatch,
  TaskMaster,
  TaskMasterRequirement,
} from '@/types/database';

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

// ============================================================================
// TOGGLE ATURAN OPNAME (app_meta 'opname_require_active_task', ikut sinkron sebagai app_settings)
// ============================================================================

export const OPNAME_RULE_KEY = 'opname_require_active_task';

/** Default TRUE: opname material di proyek wajib terkait task yang sedang berjalan. */
export function isOpnameTaskRuleOn(snapshot: AppDatabaseSnapshot | null | undefined): boolean {
  const v = snapshot?.meta?.[OPNAME_RULE_KEY];
  return v !== false && v !== 'false';
}

export async function setOpnameTaskRule(snapshot: AppDatabaseSnapshot, enabled: boolean) {
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Ubah aturan Opname');
  await db.app_meta.put({ key: OPNAME_RULE_KEY, value: enabled });
}

// ============================================================================
// OPNAME PROYEK DENGAN TASK INPUT MANUAL (aturan OFF)
// ============================================================================

function makeBatchId(prefix: string): string {
  const d = new Date();
  const stamp = `${d.getFullYear().toString().slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `${prefix}-${stamp}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

/**
 * Opname material di proyek saat aturan task berjalan OFF: user mengetik Nama Task yang sedang dikerjakan.
 * - Nama task disimpan ke Master Task (bila belum ada nama yang sama persis) dengan penanda Input Manual
 *   + waktu input (manual_input_at) sebagai referensi progres kerja mendatang.
 * - Material ini dicatat sebagai kebutuhan task tersebut (jumlah = pemakaian dari opname).
 * - Selisih stok dicatat sebagai transaksi OPNAME_PROYEK yang menunjuk task tersebut.
 */
export async function performProjectOpnameManualTask(
  snapshot: AppDatabaseSnapshot,
  payload: {
    project_id: string;
    material_id: string;
    physical_qty: number;
    manual_task_name: string;
    notes: string;
    area?: { length: number; width: number } | null;
    usage_note?: string | null;
    work?: WorkAreaPayload | null;
  }
): Promise<{ taskMasterId: string; createdTask: boolean }> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Opname Material Proyek');
  if (isOpnameTaskRuleOn(snapshot)) throw new Error('Aturan task berjalan sedang ON — pilih task berjalan.');
  const taskName = payload.manual_task_name.trim().replace(/\s+/g, ' ');
  if (taskName.length < 3) throw new Error('Isi Nama Task yang sedang dikerjakan (minimal 3 huruf).');
  const mat = snapshot.materials.find((m) => m.material_id === payload.material_id);
  if (!mat) throw new Error('Material tidak ditemukan.');
  const project = snapshot.projects.find((p) => p.project_id === payload.project_id);
  if (!project) throw new Error('Proyek tidak ditemukan.');
  const physical = Number(payload.physical_qty);
  if (!Number.isFinite(physical) || physical < 0) throw new Error('Jumlah fisik tidak valid.');
  const current = getProjectMaterialBalance(snapshot, project.project_id, mat.material_id);
  const diff = physical - current;
  if (Math.abs(diff) < 1e-9) throw new Error('Belum ada pemakaian: Stok Setelah Task Dilakukan masih sama dengan stok terakhir.');
  // Update 2 Des 2026: opname proyek hanya mencatat pemakaian — stok bertambah wajib lewat Transfer / Barang Masuk
  if (diff > 0) throw new Error('Stok tidak bisa bertambah lewat opname. Penambahan stok di proyek harus lewat Transfer / Barang Masuk.');

  const refStockId =
    snapshot.material_stocks.find((s) => s.material_id === mat.material_id && s.location_name === project.project_name)?.stock_id ||
    snapshot.material_transactions
      .filter((t) => t.material_id === mat.material_id && t.project_id === project.project_id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.stock_id ||
    snapshot.material_stocks.find((s) => s.material_id === mat.material_id)?.stock_id;
  if (!refStockId) throw new Error(`Batch referensi ${mat.material_name} tidak ditemukan.`);

  const now = new Date().toISOString();
  // Update 2 Des 2026: nama bisa dipilih dari pencarian Master Task. Task yang sudah di-merge diarahkan ke task tujuan.
  const byName = snapshot.task_masters.find((t) => normalizeText(t.task_name) === normalizeText(taskName));
  const existing =
    (byName?.merged_into_task_id && snapshot.task_masters.find((t) => t.task_master_id === byName.merged_into_task_id)) || byName;
  const taskId = existing?.task_master_id || uuid();
  const used = Math.abs(diff);
  const baseUnit = getBaseUnitLabel(mat);
  const hasReq = snapshot.task_master_requirements.some(
    (r) => r.task_master_id === taskId && r.item_type === 'MATERIAL' && r.material_id === mat.material_id
  );

  await db.transaction('rw', [db.task_masters, db.task_master_requirements, db.material_transactions, db.materials], async () => {
    if (!existing) {
      const task: TaskMaster = {
        task_master_id: taskId,
        task_name: taskName,
        task_detail: `Input manual dari Opname ${mat.material_name} di ${project.project_name}`,
        estimated_duration_days: 1,
        scale_by_land_area: false,
        duration_unit: 'HARI',
        duration_value: 1,
        created_at: now,
        is_manual_opname_input: true,
        manual_input_at: now,
        merged_into_task_id: null,
      };
      await db.task_masters.put(task);
    } else if (existing.is_manual_opname_input) {
      // riwayat waktu input manual terakhir
      await db.task_masters.update(taskId, { manual_input_at: now });
    }
    if (!hasReq) {
      const req: TaskMasterRequirement = {
        task_req_id: uuid(),
        task_master_id: taskId,
        item_type: 'MATERIAL',
        asset_id: null,
        material_id: mat.material_id,
        item_name: mat.material_name,
        item_size: mat.size || '-',
        qty_required: Math.max(1, used),
        unit: baseUnit,
      };
      await db.task_master_requirements.put(req);
    }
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
      notes: `Opname ${project.project_name} · Task ${existing?.task_name || taskName}${existing && !existing.is_manual_opname_input ? '' : ' (Input Manual)'}: ${current} -> ${physical}${
        payload.notes.trim() ? ` · ${payload.notes.trim()}` : ''
      }`,
      created_at: now,
      task_checklist_id: null,
      task_name: existing && !existing.is_manual_opname_input ? `${existing.task_name} (Master Task)` : `${existing?.task_name || taskName} (Input Manual)`,
      usage_note: payload.usage_note?.trim() || null,
      ...workAreaFields(payload.work),
      task_master_id: taskId,
      qty_before: current,
      qty_after: physical,
      ...areaFields(payload.area),
    });
    await db.materials.put({ ...mat, updated_at: now });
  });
  return { taskMasterId: taskId, createdTask: !existing };
}

// ============================================================================
// MASTER TASK: INPUT MANUAL, KEMIRIPAN NAMA & MERGE
// ============================================================================

function words(s: string): string[] {
  return normalizeText(s)
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

/** Skor kemiripan 0..1 (kata sama / gabungan kata, atau salah satu nama memuat yang lain). */
export function taskNameSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) return 0.85;
  const wa = new Set(words(a));
  const wb = new Set(words(b));
  if (wa.size === 0 || wb.size === 0) return 0;
  let inter = 0;
  for (const w of wa) if (wb.has(w)) inter += 1;
  return inter / new Set([...wa, ...wb]).size;
}

export const TASK_SIMILARITY_MIN = 0.5;

/** Task lain (bukan task ini) yang namanya mirip — kandidat Merge untuk task Input Manual. */
export function findSimilarTasks(snapshot: AppDatabaseSnapshot, task: TaskMaster): Array<{ task: TaskMaster; score: number }> {
  return snapshot.task_masters
    .filter((t) => t.task_master_id !== task.task_master_id && !t.merged_into_task_id)
    .map((t) => ({ task: t, score: taskNameSimilarity(task.task_name, t.task_name) }))
    .filter((x) => x.score >= TASK_SIMILARITY_MIN)
    .sort((a, b) => Number(Boolean(a.task.is_manual_opname_input)) - Number(Boolean(b.task.is_manual_opname_input)) || b.score - a.score);
}

/**
 * Gabungkan task (biasanya task Input Manual) ke task tujuan, seperti Merge SKU:
 * kebutuhan alat & material digabung (item sama → jumlah terbesar), mapping progres, checklist proyek
 * dan transaksi opname dipindah ke task tujuan. Task yang digabung disembunyikan (merged_into_task_id).
 */
export async function mergeTaskMasters(snapshot: AppDatabaseSnapshot, keepId: string, mergeId: string) {
  assertRole(getActiveUser(snapshot), ['OWNER'], 'Merge Master Task');
  if (keepId === mergeId) throw new Error('Pilih task tujuan yang berbeda.');
  const keep = snapshot.task_masters.find((t) => t.task_master_id === keepId);
  const merge = snapshot.task_masters.find((t) => t.task_master_id === mergeId);
  if (!keep || !merge) throw new Error('Task tidak ditemukan.');
  const keyOf = (r: TaskMasterRequirement) =>
    `${r.item_type}|${r.asset_id || r.material_id || normalizeText(r.item_name)}|${normalizeText(r.unit)}`;
  const keepReqs = snapshot.task_master_requirements.filter((r) => r.task_master_id === keepId);
  const mergeReqs = snapshot.task_master_requirements.filter((r) => r.task_master_id === mergeId);
  const byKey = new Map(keepReqs.map((r) => [keyOf(r), r]));
  const now = new Date().toISOString();

  await db.transaction(
    'rw',
    [db.task_masters, db.task_master_requirements, db.progress_task_mappings, db.project_task_checklists, db.material_transactions],
    async () => {
      for (const r of mergeReqs) {
        const ex = byKey.get(keyOf(r));
        if (ex) {
          if (Number(r.qty_required) > Number(ex.qty_required)) {
            await db.task_master_requirements.update(ex.task_req_id, { qty_required: r.qty_required });
          }
          await db.task_master_requirements.delete(r.task_req_id);
        } else {
          await db.task_master_requirements.update(r.task_req_id, { task_master_id: keepId });
        }
      }
      const keepMapped = new Set(
        snapshot.progress_task_mappings.filter((m) => m.task_master_id === keepId).map((m) => m.progress_master_id)
      );
      for (const m of snapshot.progress_task_mappings.filter((x) => x.task_master_id === mergeId)) {
        if (keepMapped.has(m.progress_master_id)) await db.progress_task_mappings.delete(m.mapping_id);
        else await db.progress_task_mappings.update(m.mapping_id, { task_master_id: keepId });
      }
      for (const c of snapshot.project_task_checklists.filter((x) => x.task_master_id === mergeId)) {
        await db.project_task_checklists.update(c.checklist_id, { task_master_id: keepId });
      }
      for (const t of snapshot.material_transactions.filter((x) => x.task_master_id === mergeId)) {
        await db.material_transactions.update(t.trx_id, { task_master_id: keepId });
      }
      await db.task_masters.update(mergeId, { merged_into_task_id: keepId, manual_input_at: merge.manual_input_at || now });
    }
  );
}

// ============================================================================
// FOTO: Master Foto, Edit Foto, sinkron foto Master SKU ← Unit ID pertama
// ============================================================================

export function isRealPhoto(url: string | null | undefined): boolean {
  return Boolean(url) && url !== DEFAULT_ASSET_PHOTO;
}

/** Foto hasil unggah (bukan foto sampel / placeholder). Data lama tanpa photo_source dianggap unggahan. */
export function hasUploadedPhoto(url: string | null | undefined, source: 'UPLOAD' | 'SAMPLE' | null | undefined): boolean {
  return isRealPhoto(url) && source !== 'SAMPLE';
}

/** Unit ID pertama yang dibuat di bawah SKU (riwayat mutasi tertua → tanggal beli → ID). */
export function getFirstUnitOfSku(snapshot: AppDatabaseSnapshot, assetId: string): AssetUnit | null {
  const units = snapshot.asset_units.filter((u) => u.asset_id === assetId);
  if (units.length === 0) return null;
  const firstMove = new Map<string, string>();
  for (const m of snapshot.asset_movements) {
    if (m.asset_id !== assetId || !m.unit_id) continue;
    const cur = firstMove.get(m.unit_id);
    if (!cur || m.created_at < cur) firstMove.set(m.unit_id, m.created_at);
  }
  return [...units].sort((a, b) => {
    const ma = firstMove.get(a.unit_id) || '9999';
    const mb = firstMove.get(b.unit_id) || '9999';
    return ma.localeCompare(mb) || (a.purchase_date || '').localeCompare(b.purchase_date || '') || a.unit_id.localeCompare(b.unit_id);
  })[0];
}

/**
 * Simpan foto baru unit aset. Foto lama langsung digantikan (data URL lama terhapus dari data & sinkron cloud).
 * Bila unit ini Unit ID pertama SKU-nya, foto Master SKU ikut berganti.
 */
export async function setAssetUnitPhoto(snapshot: AppDatabaseSnapshot, unitId: string, photo: string | null) {
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Edit Foto Unit');
  const unit = snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit) throw new Error('Unit aset tidak ditemukan.');
  const now = new Date().toISOString();
  const first = getFirstUnitOfSku(snapshot, unit.asset_id);
  const syncSku = first?.unit_id === unitId;
  await db.transaction('rw', [db.asset_units, db.assets], async () => {
    await db.asset_units.update(unitId, {
      photo_url: photo || DEFAULT_ASSET_PHOTO,
      photo_source: photo ? 'UPLOAD' : null,
      updated_at: now,
    });
    if (syncSku) await db.assets.update(unit.asset_id, { photo_url: photo || DEFAULT_ASSET_PHOTO, updated_at: now });
  });
  return { skuSynced: syncSku };
}

export async function setMaterialPhoto(snapshot: AppDatabaseSnapshot, materialId: string, photo: string | null) {
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Edit Foto Material');
  const m = snapshot.materials.find((x) => x.material_id === materialId);
  if (!m) throw new Error('Material tidak ditemukan.');
  await db.materials.update(materialId, {
    motif_photo_url: photo,
    photo_source: photo ? 'UPLOAD' : null,
    updated_at: new Date().toISOString(),
  });
}

export interface MasterPhotoRow {
  kind: 'ASET' | 'MATERIAL';
  id: string; // unit_id / material_id
  name: string;
  detail: string;
  photo: string | null; // foto asli, atau foto sampel / dummy
  uploaded: boolean;
  isFirstUnit: boolean;
}

/** Master Foto: 1 baris = 1 Unit ID aset atau 1 Material (bukan baris Master SKU). */
export function getMasterPhotoRows(snapshot: AppDatabaseSnapshot): MasterPhotoRow[] {
  const rows: MasterPhotoRow[] = [];
  const firstBySku = new Map<string, string | undefined>();
  for (const u of snapshot.asset_units) {
    if (u.is_archived) continue;
    const sku = snapshot.assets.find((a) => a.asset_id === u.asset_id);
    if (!sku || sku.is_archived) continue;
    if (!firstBySku.has(sku.asset_id)) firstBySku.set(sku.asset_id, getFirstUnitOfSku(snapshot, sku.asset_id)?.unit_id);
    const own = isRealPhoto(u.photo_url) ? u.photo_url : null;
    rows.push({
      kind: 'ASET',
      id: u.unit_id,
      name: `${sku.asset_name}${sku.size && sku.size !== '-' ? ` ${sku.size}` : ''}`,
      detail: `${u.color || 'Standar'} · ${u.current_location}`,
      photo: own || (isRealPhoto(sku.photo_url) ? sku.photo_url : DEFAULT_ASSET_PHOTO),
      uploaded: hasUploadedPhoto(u.photo_url, u.photo_source),
      isFirstUnit: firstBySku.get(sku.asset_id) === u.unit_id,
    });
  }
  for (const m of snapshot.materials as MaterialRecord[]) {
    if (m.is_archived) continue;
    rows.push({
      kind: 'MATERIAL',
      id: m.material_id,
      name: `${m.material_name}${m.size && m.size !== '-' ? ` ${m.size}` : ''}`,
      detail: m.color_motif || m.category,
      photo: isRealPhoto(m.motif_photo_url) ? m.motif_photo_url : null,
      uploaded: hasUploadedPhoto(m.motif_photo_url, m.photo_source),
      isFirstUnit: false,
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

// ============================================================================
// EDIT POSISI AKURAT PER ITEM (Detail Riwayat Mutasi)
// ============================================================================

export interface BatchLineRef {
  kind: 'Aset' | 'Material';
  code: string; // asset_id / material_id
  unitIds: string[];
}

function findPositionId(snapshot: AppDatabaseSnapshot, destination: string, name: string): string | null {
  const isWh = isWarehouseLocation(destination);
  const whId = isWh ? getWarehouseIdByName(destination) : null;
  return (
    (snapshot.accurate_positions || []).find(
      (p) =>
        normalizeText(p.position_name) === normalizeText(name) &&
        (isWh ? p.scope_type === 'GUDANG' && p.warehouse_id === whId : p.scope_type === 'PROYEK')
    )?.position_id || null
  );
}

/** Posisi Akurat saat ini dari satu baris rincian (unit yang masih di tujuan / transit batch ini). */
export function getBatchLinePosition(snapshot: AppDatabaseSnapshot, batch: SuratJalanBatch, line: BatchLineRef, unitId?: string): string | null {
  const dest = normalizeLocation(getBatchRoute(snapshot, batch).to);
  if (line.kind === 'Aset') {
    const ids = unitId ? [unitId] : line.unitIds;
    const pos = ids
      .map((id) => snapshot.asset_units.find((u) => u.unit_id === id))
      .map((u) =>
        !u ? null : u.transit_batch_id === batch.batch_id ? u.transit_position || null : normalizeLocation(u.current_location) === dest ? u.position_detail || null : null
      )
      .filter((x): x is string => Boolean(x));
    const uniq = Array.from(new Set(pos));
    return uniq.length === 0 ? null : uniq.length === 1 ? uniq[0] : `${uniq.length} posisi`;
  }
  const trxs = snapshot.material_transactions.filter((t) => t.batch_id === batch.batch_id && t.material_id === line.code);
  const fromTrx = trxs.map((t) => t.accurate_position_name).find(Boolean);
  if (fromTrx) return fromTrx;
  const stockIds = new Set(trxs.map((t) => t.stock_id));
  const st = snapshot.material_stocks.find(
    (s) => stockIds.has(s.stock_id) && normalizeLocation(s.location_name) === dest && s.position_detail
  );
  return st?.position_detail || null;
}

export async function updateBatchLinePosition(
  snapshot: AppDatabaseSnapshot,
  batchId: string,
  line: BatchLineRef,
  positionName: string,
  unitIds?: string[]
): Promise<{ updated: number; skipped: number }> {
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG', 'MANDOR'], 'Edit Posisi Akurat');
  const batch = snapshot.surat_jalan_batches.find((b) => b.batch_id === batchId);
  if (!batch) throw new Error('Riwayat mutasi tidak ditemukan.');
  const dest = normalizeLocation(getBatchRoute(snapshot, batch).to);
  const name = positionName.trim() || null;
  const posId = name ? findPositionId(snapshot, dest, name) : null;
  const now = new Date().toISOString();
  let updated = 0;
  let skipped = 0;

  await db.transaction('rw', [db.asset_units, db.asset_movements, db.material_stocks, db.material_transactions], async () => {
    if (line.kind === 'Aset') {
      const ids = unitIds && unitIds.length > 0 ? unitIds : line.unitIds;
      for (const id of ids) {
        const u = snapshot.asset_units.find((x) => x.unit_id === id);
        if (!u) {
          skipped += 1;
          continue;
        }
        if (u.transit_batch_id === batchId) {
          await db.asset_units.update(id, { transit_position: name, updated_at: now });
        } else if (normalizeLocation(u.current_location) === dest) {
          await db.asset_units.update(id, { position_detail: name, updated_at: now });
        } else {
          // unit sudah pindah lagi ke lokasi lain: posisinya diedit lewat Edit Unit di Detail Unit
          skipped += 1;
          continue;
        }
        updated += 1;
        for (const m of snapshot.asset_movements.filter((x) => x.batch_id === batchId && x.unit_id === id)) {
          await db.asset_movements.update(m.movement_id, { accurate_position_id: posId, accurate_position_name: name });
        }
      }
    } else {
      const trxs = snapshot.material_transactions.filter((t) => t.batch_id === batchId && t.material_id === line.code);
      for (const t of trxs) {
        await db.material_transactions.update(t.trx_id, { accurate_position_id: posId, accurate_position_name: name });
      }
      const stockIds = new Set(trxs.map((t) => t.stock_id));
      for (const s of snapshot.material_stocks.filter((x) => stockIds.has(x.stock_id) && normalizeLocation(x.location_name) === dest)) {
        await db.material_stocks.update(s.stock_id, { position_detail: name, updated_at: now });
      }
      updated = trxs.length > 0 ? 1 : 0;
    }
  });
  return { updated, skipped };
}
