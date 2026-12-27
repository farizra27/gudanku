import Dexie, { type Table, type Transaction } from 'dexie';
import {
  LEGACY_CATEGORY_MAP,
  STANDARD_CATEGORIES,
  detectCategoryByKeywords,
  normalizeText,
  suggestUniquePrefix,
} from './categoryEngine';
import type {
  AccuratePosition,
  AppMetaEntry,
  PriceReference,
  ProcPoItem,
  ProcPoReceiptLink,
  ProcPrItem,
  ProcPurchaseOrder,
  ProcPurchaseRequest,
  ProcSupplier,
  UnloadingDiscrepancy,
  MediaRetentionLog,
  MasterUnitScale,
  WarehouseRecord,
  AssetDisposalRequest,
  AssetMovement,
  AssetRecord,
  AssetRepairRecord,
  AssetUnit,
  MasterCategory,
  MaterialRecord,
  MaterialStock,
  MaterialTransaction,
  OfflineSyncQueueItem,
  ProgressMasterRequirement,
  ProgressTaskMapping,
  ProjectProgressInstance,
  ProjectRecord,
  ProjectTaskChecklist,
  ProjectUnitRequest,
  SuratJalanBatch,
  SyncOutboxEntry,
  TaskMaster,
  TaskMasterRequirement,
  UserRecord,
  RoomMaster,
  SubtaskMaster,
  FloorMaster,
  ProjectRoom,
  WorkProgressMaster,
} from '@/types/database';
import type {
  RabAddendum,
  RabAddendumItem,
  RabCompanionRule,
  RabHeader,
  MasterStructureSize,
  MasterFinishingAsset,
  MasterMaterialSpec,
  RabPlanBackup,
  RabTemplate,
  RabHistoricalImport,
  RabRapBreakdown,
  RabWorkItem,
  RabWorkMaster,
} from '@/types/rab';

export class GudanKuDexieDB extends Dexie {
  users!: Table<UserRecord, string>;
  task_masters!: Table<TaskMaster, string>;
  task_master_requirements!: Table<TaskMasterRequirement, string>;
  work_progress_masters!: Table<WorkProgressMaster, string>;
  progress_task_mappings!: Table<ProgressTaskMapping, string>;
  progress_master_requirements!: Table<ProgressMasterRequirement, string>;
  projects!: Table<ProjectRecord, string>;
  project_progress_instances!: Table<ProjectProgressInstance, string>;
  project_task_checklists!: Table<ProjectTaskChecklist, string>;
  assets!: Table<AssetRecord, string>;
  asset_units!: Table<AssetUnit, string>;
  asset_movements!: Table<AssetMovement, string>;
  asset_disposal_requests!: Table<AssetDisposalRequest, string>;
  materials!: Table<MaterialRecord, string>;
  material_stocks!: Table<MaterialStock, string>;
  material_transactions!: Table<MaterialTransaction, string>;
  surat_jalan_batches!: Table<SuratJalanBatch, string>;
  offline_sync_queue!: Table<OfflineSyncQueueItem, string>;
  app_meta!: Table<AppMetaEntry, string>;
  master_categories!: Table<MasterCategory, string>;
  asset_repairs!: Table<AssetRepairRecord, string>;
  project_unit_requests!: Table<ProjectUnitRequest, string>;
  warehouses!: Table<WarehouseRecord, string>;
  accurate_positions!: Table<AccuratePosition, string>;
  price_references!: Table<PriceReference, string>;
  sync_outbox!: Table<SyncOutboxEntry, string>;
  // Notulen 6: Modul Pembelian & Laporan Selisih Bongkar Muat
  proc_suppliers!: Table<ProcSupplier, string>;
  proc_purchase_requests!: Table<ProcPurchaseRequest, string>;
  proc_pr_items!: Table<ProcPrItem, string>;
  proc_purchase_orders!: Table<ProcPurchaseOrder, string>;
  proc_po_items!: Table<ProcPoItem, string>;
  proc_po_receipt_links!: Table<ProcPoReceiptLink, string>;
  unloading_discrepancies!: Table<UnloadingDiscrepancy, string>;
  // Notulen 8.1
  media_retention_logs!: Table<MediaRetentionLog, string>;
  // RaB.Ku (/rab) — Modul 1 RAB Notulen 01. Hanya OWNER (RLS sync_records 'rab_%').
  rab_headers!: Table<RabHeader, string>;
  rab_work_items!: Table<RabWorkItem, string>;
  rab_rap_breakdowns!: Table<RabRapBreakdown, string>;
  rab_historical_imports!: Table<RabHistoricalImport, string>;
  rab_work_masters!: Table<RabWorkMaster, string>;
  rab_companion_rules!: Table<RabCompanionRule, string>;
  rab_addendums!: Table<RabAddendum, string>;
  rab_addendum_items!: Table<RabAddendumItem, string>;
  // Notulen 9
  master_unit_scales!: Table<MasterUnitScale, string>;
  room_masters!: Table<RoomMaster, string>;
  project_rooms!: Table<ProjectRoom, string>;
  subtask_masters!: Table<SubtaskMaster, string>;
  floor_masters!: Table<FloorMaster, string>;
  master_structure_sizes!: Table<MasterStructureSize, string>;
  master_finishing_assets!: Table<MasterFinishingAsset, string>;
  master_material_specs!: Table<MasterMaterialSpec, string>;
  rab_templates!: Table<RabTemplate, string>;
  rab_plan_backups!: Table<RabPlanBackup, string>;

  constructor() {
    super('GudanKuPWA_v2');
    this.version(1).stores({
      users: 'user_id, email, role, is_active',
      task_masters: 'task_master_id, task_name',
      task_master_requirements: 'task_req_id, task_master_id, asset_id, material_id',
      work_progress_masters: 'progress_master_id, sequence_order',
      progress_task_mappings: 'mapping_id, progress_master_id, task_master_id',
      progress_master_requirements: 'req_master_id, progress_master_id, asset_id, material_id',
      projects: 'project_id, status, start_date, pic_mandor_id',
      project_progress_instances: 'instance_id, project_id, progress_master_id, sequence_order, status',
      project_task_checklists: 'checklist_id, instance_id, task_master_id, is_done',
      assets: 'asset_id, status, last_location, category',
      asset_movements: 'movement_id, batch_id, asset_id, movement_type, confirmation_status, created_at',
      asset_disposal_requests: 'request_id, asset_id, approval_status',
      materials: 'material_id, status, project_location, category',
      material_stocks: 'stock_id, material_id, stock_source, origin_project_id',
      material_transactions: 'trx_id, batch_id, stock_id, material_id, trx_type, project_id, confirmation_status, created_at',
      surat_jalan_batches: 'batch_id, batch_type, project_id, confirmation_status, created_at',
      offline_sync_queue: 'queue_id, status, created_at',
      app_meta: 'key',
    });

    // Safe non-destructive upgrade for Update 2: preserves all existing IndexedDB records
    this.version(2)
      .stores({
        users: 'user_id, email, role, is_active',
        task_masters: 'task_master_id, task_name',
        task_master_requirements: 'task_req_id, task_master_id, asset_id, material_id',
        work_progress_masters: 'progress_master_id, sequence_order',
        progress_task_mappings: 'mapping_id, progress_master_id, task_master_id',
        progress_master_requirements: 'req_master_id, progress_master_id, asset_id, material_id',
        projects: 'project_id, status, start_date',
        project_progress_instances: 'instance_id, project_id, progress_master_id, sequence_order, status',
        project_task_checklists: 'checklist_id, instance_id, task_master_id, is_done',
        assets: 'asset_id, status, last_location, category',
        asset_units: 'unit_id, asset_id, condition_status, arrival_status, current_location, color',
        asset_movements: 'movement_id, batch_id, asset_id, unit_id, movement_type, confirmation_status, created_at',
        asset_disposal_requests: 'request_id, asset_id, approval_status',
        materials: 'material_id, status, project_location, category',
        material_stocks: 'stock_id, material_id, stock_source, origin_project_id, location_name',
        material_transactions: 'trx_id, batch_id, stock_id, material_id, trx_type, project_id, confirmation_status, created_at',
        surat_jalan_batches: 'batch_id, batch_type, project_id, confirmation_status, created_at',
        offline_sync_queue: 'queue_id, status, created_at',
        app_meta: 'key',
      })
      .upgrade(async (tx) => {
        const assets = await tx.table('assets').toArray();
        const existingUnits = await tx.table('asset_units').toArray();
        if (existingUnits.length === 0 && assets.length > 0) {
          const migrated: AssetUnit[] = [];
          for (const a of assets as AssetRecord[]) {
            if (a.status === 'Servis') {
              await tx.table('assets').update(a.asset_id, { status: 'Rusak' });
            }
            const total = Math.max(1, Number(a.qty_total || 1));
            const damaged = Math.min(total, Math.max(0, Number(a.qty_damaged || 0)));
            const healthy = Math.max(0, total - damaged);
            for (let i = 1; i <= total; i++) {
              const cond: AssetUnit['condition_status'] =
                a.status === 'Dibuang' || a.status === 'Hilang'
                  ? a.status
                  : i <= healthy
                  ? 'Sehat'
                  : 'Rusak';
              migrated.push({
                unit_id: `${a.asset_id.replace(/-/g, '')}-${String(i).padStart(2, '0')}`,
                asset_id: a.asset_id,
                color: 'Standar',
                condition_status: cond,
                arrival_status: 'Normal',
                current_location: cond === 'Rusak' ? 'Gudang Utama' : a.last_location || 'Gudang Utama',
                previous_location: a.previous_location || null,
                last_carrier: a.last_carrier || null,
                damage_detail: cond === 'Rusak' ? a.damage_detail || 'Perlu Perbaikan' : null,
                service_date: cond === 'Rusak' ? a.service_date || null : null,
                purchase_date: a.purchase_date || new Date().toISOString().slice(0, 10),
                purchase_price: Number(a.purchase_price || 0),
                photo_url: a.photo_url || null,
                updated_at: a.updated_at || new Date().toISOString(),
              });
            }
          }
          if (migrated.length > 0) {
            await tx.table('asset_units').bulkPut(migrated);
          }
        }
      });

    // Notulen 3 & 4: upgrade non-destruktif. Hanya MENAMBAH tabel/field; tidak ada tabel yang dihapus
    // dan ID SKU / Unit / Material lama TIDAK diubah (stiker QR yang sudah tercetak tetap valid).
    this.version(3)
      .stores({
        users: 'user_id, email, role, is_active',
        task_masters: 'task_master_id, task_name',
        task_master_requirements: 'task_req_id, task_master_id, asset_id, material_id',
        work_progress_masters: 'progress_master_id, sequence_order',
        progress_task_mappings: 'mapping_id, progress_master_id, task_master_id',
        progress_master_requirements: 'req_master_id, progress_master_id, asset_id, material_id',
        projects: 'project_id, status, start_date',
        project_progress_instances: 'instance_id, project_id, progress_master_id, sequence_order, status',
        project_task_checklists: 'checklist_id, instance_id, task_master_id, is_done',
        assets: 'asset_id, status, last_location, category',
        asset_units: 'unit_id, asset_id, condition_status, arrival_status, current_location, color, serial_number',
        asset_movements: 'movement_id, batch_id, asset_id, unit_id, movement_type, confirmation_status, created_at',
        asset_disposal_requests: 'request_id, asset_id, approval_status',
        materials: 'material_id, status, project_location, category',
        material_stocks: 'stock_id, material_id, stock_source, origin_project_id, location_name, entry_date',
        material_transactions: 'trx_id, batch_id, stock_id, material_id, trx_type, project_id, confirmation_status, created_at',
        surat_jalan_batches: 'batch_id, batch_type, project_id, confirmation_status, created_at',
        offline_sync_queue: 'queue_id, status, created_at',
        app_meta: 'key',
        master_categories: 'category_id, &category_name, category_type, &prefix_code',
        asset_repairs: 'repair_id, unit_id, asset_id, created_at',
        project_unit_requests: 'request_id, project_id, asset_id, status',
      })
      .upgrade(async (tx) => {
        await migrateToNotulen34(tx);
      });

    // Notulen 5: Multi-Gudang, Master Posisi Akurat, Riwayat Harga manual/eksternal.
    // Upgrade non-destruktif: hanya MENAMBAH tabel & field. Semua stok lama dihubungkan ke "Gudang Utama".
    this.version(4)
      .stores({
        users: 'user_id, email, role, is_active',
        task_masters: 'task_master_id, task_name',
        task_master_requirements: 'task_req_id, task_master_id, asset_id, material_id',
        work_progress_masters: 'progress_master_id, sequence_order',
        progress_task_mappings: 'mapping_id, progress_master_id, task_master_id',
        progress_master_requirements: 'req_master_id, progress_master_id, asset_id, material_id',
        projects: 'project_id, status, start_date',
        project_progress_instances: 'instance_id, project_id, progress_master_id, sequence_order, status',
        project_task_checklists: 'checklist_id, instance_id, task_master_id, is_done',
        assets: 'asset_id, status, last_location, category',
        asset_units: 'unit_id, asset_id, condition_status, arrival_status, current_location, color, serial_number, warehouse_id',
        asset_movements: 'movement_id, batch_id, asset_id, unit_id, movement_type, confirmation_status, created_at',
        asset_disposal_requests: 'request_id, asset_id, approval_status',
        materials: 'material_id, status, project_location, category',
        material_stocks: 'stock_id, material_id, stock_source, origin_project_id, location_name, entry_date, warehouse_id',
        material_transactions: 'trx_id, batch_id, stock_id, material_id, trx_type, project_id, confirmation_status, created_at',
        surat_jalan_batches: 'batch_id, batch_type, project_id, confirmation_status, created_at',
        offline_sync_queue: 'queue_id, status, created_at',
        app_meta: 'key',
        master_categories: 'category_id, &category_name, category_type, &prefix_code',
        asset_repairs: 'repair_id, unit_id, asset_id, created_at',
        project_unit_requests: 'request_id, project_id, asset_id, status',
        warehouses: 'warehouse_id, &warehouse_name, is_default',
        accurate_positions: 'position_id, scope_type, warehouse_id, position_name',
        price_references: 'ref_id, item_type, asset_id, material_id, source_category, price_date',
      })
      .upgrade(async (tx) => {
        await migrateToNotulen5(tx);
      });

    // Mode Online (multi-HP): outbox sinkronisasi. Hanya menambah tabel, data lama tidak disentuh.
    this.version(5).stores({
      sync_outbox: 'key, table_name, queued_at',
    });

    // Notulen 6: Modul Pembelian (/pembelian) + Laporan Selisih Bongkar Muat. Hanya MENAMBAH tabel.
    // Batch/unit/stok lama tidak diubah: batch tanpa crosscheck_status dianggap sudah selesai.
    this.version(6).stores({
      proc_suppliers: 'supplier_id, supplier_name',
      proc_purchase_requests: 'pr_id, &pr_number, project_id, status, created_at',
      proc_pr_items: 'pr_item_id, pr_id, material_id, sku_id',
      proc_purchase_orders: 'po_id, &po_number, pr_id, supplier_id, status, created_at',
      proc_po_items: 'po_item_id, po_id, material_id, sku_id',
      proc_po_receipt_links: 'link_id, po_id, po_item_id, surat_jalan_code',
      unloading_discrepancies: 'discrepancy_id, mutation_id, po_id, is_resolved_by_owner, created_at',
    });

    // Notulen 8.1: log retensi 24 jam media non-produk. Hanya MENAMBAH tabel (data QA lama aman).
    this.version(7).stores({
      media_retention_logs: 'media_id, &file_path, source_table, source_record_id, scheduled_delete_at, is_deleted',
    });

    // Notulen 9: Master Skala Satuan. Hanya MENAMBAH tabel; data QA lama (aset/material/unit) tidak disentuh.
    // Field baru (is_set, set_contents, unit_scale_id, level_3_unit, is_archived unit/material) opsional & tidak diindeks.
    this.version(8).stores({
      master_unit_scales: 'scale_id, &scale_name, item_scope',
    });

    // Update 2 Des 2026: Master Ruangan (nama global) + ruangan per proyek. Hanya MENAMBAH tabel (data QA lama aman).
    this.version(9).stores({
      room_masters: 'room_master_id, room_name',
      project_rooms: 'project_room_id, project_id, room_master_id',
    });

    // Update 3 Des 2026 21:00: Master Sub-task global (reusable). Hanya MENAMBAH tabel (data QA lama aman).
    this.version(10).stores({
      subtask_masters: 'subtask_master_id, subtask_name',
    });

    // Update 3 Des 2026 22:44: Master Lantai global (induk Ruangan & Area). Hanya MENAMBAH tabel (data QA lama aman).
    this.version(11).stores({
      floor_masters: 'floor_master_id, floor_name',
    });

    // RaB.Ku Modul 1 (RAB Notulen 01): hanya MENAMBAH tabel rab_*. Tabel Gudangku tidak disentuh.
    this.version(12).stores({
      rab_headers: 'id, project_id, rab_code, status, is_active_revision, created_at',
      rab_work_items: 'id, rab_id, progress_master_id, sort_order, block_group',
      rab_rap_breakdowns: 'id, work_item_id, material_id, asset_sku_id',
      rab_historical_imports: 'id, rab_year, created_at',
      rab_work_masters: 'id, normalized_name, import_id, project_id, reference_year',
      rab_companion_rules: 'id, trigger_keyword',
      rab_addendums: 'id, rab_id, status',
      rab_addendum_items: 'id, addendum_id, work_item_id',
    });

    // DWG Notulen 01 Tahap 5: Master Ukuran Struktur. Hanya MENAMBAH tabel.
    this.version(13).stores({
      master_structure_sizes: 'structure_size_id, component_type',
    });

    // Revisi DWG 10 Des malam: Master Finishing (aset gambar furnitur/sanitasi). Hanya MENAMBAH tabel.
    this.version(14).stores({
      master_finishing_assets: 'asset_id, target',
    });

    // Revisi 16 Des: Master Spesifikasi Material (ukuran per biji + riwayat versi). Hanya MENAMBAH tabel.
    this.version(15).stores({
      master_material_specs: 'spec_id, group, material_id',
    });

    // Batch template: template ruangan & rumah. Awalan rab_ = memakai aturan akses RaB.Ku yang sudah ada. Hanya MENAMBAH tabel.
    this.version(16).stores({
      rab_templates: 'id, kind',
    });

    // 26 Des: versi denah (cadangan 7 hari saat lantai dihapus total / ditimpa). Hanya MENAMBAH tabel.
    this.version(17).stores({
      rab_plan_backups: 'id, rab_id',
    });
  }
}

export const DEFAULT_WAREHOUSE_NAME = 'Gudang Utama';

/**
 * Migrasi Notulen 5 (idempoten, non-destruktif):
 * 1. Seed gudang default "Gudang Utama" (is_default = true) bila belum ada gudang.
 * 2. Semua unit aset & batch material yang berada di gudang dihubungkan ke warehouse_id Gudang Utama.
 * 3. Seed Master Posisi Akurat: posisi gudang lama (dari batch) + contoh baku, posisi proyek shared.
 * Lokasi barang tetap disimpan sebagai nama (current_location / location_name) sehingga data lama aman.
 */
export async function migrateToNotulen5(tx: Transaction): Promise<void> {
  const nowIso = new Date().toISOString();
  const whTable = tx.table('warehouses');
  let warehouses = (await whTable.toArray()) as WarehouseRecord[];
  if (warehouses.length === 0) {
    const main: WarehouseRecord = {
      warehouse_id: uid(),
      warehouse_name: DEFAULT_WAREHOUSE_NAME,
      address: null,
      pic_name: null,
      is_default: true,
      created_at: nowIso,
    };
    await whTable.put(main);
    warehouses = [main];
  }
  const byName = new Map(warehouses.map((w) => [w.warehouse_name, w]));
  const main = warehouses.find((w) => w.is_default) || warehouses[0];

  const units = (await tx.table('asset_units').toArray()) as AssetUnit[];
  for (const u of units) {
    const loc = u.current_location || main.warehouse_name;
    const wh = byName.get(loc);
    if (wh && u.warehouse_id !== wh.warehouse_id) {
      await tx.table('asset_units').update(u.unit_id, { warehouse_id: wh.warehouse_id });
    }
  }
  const stocks = (await tx.table('material_stocks').toArray()) as MaterialStock[];
  for (const st of stocks) {
    const loc = st.location_name || main.warehouse_name;
    const wh = byName.get(loc);
    if (wh && st.warehouse_id !== wh.warehouse_id) {
      await tx.table('material_stocks').update(st.stock_id, {
        warehouse_id: wh.warehouse_id,
        location_name: loc,
      });
    }
  }

  const posTable = tx.table('accurate_positions');
  const existingPos = (await posTable.toArray()) as AccuratePosition[];
  if (existingPos.length === 0) {
    const seen = new Set<string>();
    const add = async (scope: 'GUDANG' | 'PROYEK', whId: string | null, name: string) => {
      const n = name.trim();
      if (!n) return;
      const key = `${scope}|${whId || ''}|${n.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      await posTable.put({
        position_id: uid(),
        scope_type: scope,
        warehouse_id: whId,
        position_name: n,
        created_at: nowIso,
      } as AccuratePosition);
    };
    for (const p of ['di gudang bagian depan', 'di gudang bagian tengah', 'di gudang bagian belakang']) {
      await add('GUDANG', main.warehouse_id, p);
    }
    for (const st of stocks) {
      const pos = (st.position_detail || '').trim();
      if (!pos || /^rak /i.test(pos)) continue;
      const wh = byName.get(st.location_name || main.warehouse_name);
      if (wh) await add('GUDANG', wh.warehouse_id, pos);
      else await add('PROYEK', null, pos.replace(/\s+(di\s+)?proyek\s+.*$/i, ''));
    }
    for (const p of ['di lantai 1', 'di lantai 2', 'di area gudang proyek', 'di bedeng / direksi keet']) {
      await add('PROYEK', null, p);
    }
  }
}

function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

/**
 * Migrasi data QA lama ke struktur Notulen 3 & 4 (idempoten):
 * 1. Seed 14 kategori standar (jika belum ada) + kategori lama yang tidak terpetakan jadi kategori kustom.
 * 2. Kategori lama yang jelas padanannya (Mesin -> Mesin & Power Tools, dst.) dipetakan ke kategori standar.
 * 3. Assets.is_project_standby mewarisi Master_Categories.is_default_standby.
 * 4. Materials: satuan beli 'Dus' -> 'Box', is_fifo default false.
 * 5. Material_Stocks: setiap kantong stok lama menjadi batch (entry_date, harga, supplier).
 */
export async function migrateToNotulen34(tx: Transaction): Promise<void> {
  const nowIso = new Date().toISOString();
  const catTable = tx.table('master_categories');
  const existingCats = (await catTable.toArray()) as MasterCategory[];
  const byName = new Map(existingCats.map((c) => [normalizeText(c.category_name), c]));
  const takenPrefix = new Set(existingCats.map((c) => c.prefix_code));

  for (const sc of STANDARD_CATEGORIES) {
    if (byName.has(normalizeText(sc.category_name)) || takenPrefix.has(sc.prefix_code)) continue;
    const rec: MasterCategory = {
      category_id: uid(),
      category_name: sc.category_name,
      category_type: sc.category_type,
      prefix_code: sc.prefix_code,
      is_default_standby: sc.is_default_standby,
      auto_keywords: sc.auto_keywords,
      rack_note: null,
      created_at: nowIso,
    };
    await catTable.put(rec);
    byName.set(normalizeText(rec.category_name), rec);
    takenPrefix.add(rec.prefix_code);
  }

  const ensureCategory = async (
    rawName: string,
    type: 'ASET' | 'MATERIAL',
    itemName: string
  ): Promise<MasterCategory> => {
    const name = (rawName || '').trim() || (type === 'ASET' ? 'Perkakas Tangan' : 'Finishing & Aksesoris Umum');
    const mapped = LEGACY_CATEGORY_MAP[normalizeText(name)];
    const target = mapped || name;
    const found = byName.get(normalizeText(target));
    if (found) return found;
    // Kategori lama tidak dikenal -> coba deteksi kata kunci dari nama barang (Lapis 2)
    const detected = detectCategoryByKeywords(itemName, Array.from(byName.values()), type);
    if (detected) return detected;
    const prefix = suggestUniquePrefix(target, takenPrefix);
    const rec: MasterCategory = {
      category_id: uid(),
      category_name: target,
      category_type: type,
      prefix_code: prefix,
      is_default_standby: false,
      auto_keywords: '',
      rack_note: 'Kategori lama (dibuat otomatis saat migrasi Notulen 3)',
      created_at: nowIso,
    };
    await catTable.put(rec);
    byName.set(normalizeText(target), rec);
    takenPrefix.add(prefix);
    return rec;
  };

  const assets = (await tx.table('assets').toArray()) as AssetRecord[];
  for (const a of assets) {
    const cat = await ensureCategory(a.category, 'ASET', a.asset_name);
    await tx.table('assets').update(a.asset_id, {
      category: cat.category_name,
      category_id: cat.category_id,
      is_project_standby: typeof a.is_project_standby === 'boolean' ? a.is_project_standby : cat.is_default_standby,
    });
  }

  const materials = (await tx.table('materials').toArray()) as MaterialRecord[];
  for (const m of materials) {
    const cat = await ensureCategory(m.category, 'MATERIAL', m.material_name);
    const patch: Partial<MaterialRecord> = {
      category: cat.category_name,
      category_id: cat.category_id,
      is_fifo: Boolean(m.is_fifo),
      factory_code: m.factory_code ?? null,
    };
    if ((m.purchase_unit as string) === 'Dus') patch.purchase_unit = 'Box';
    if ((m.remaining_unit as string) === 'Dus') patch.remaining_unit = 'Box' as MaterialRecord['remaining_unit'];
    await tx.table('materials').update(m.material_id, patch);
  }

  const matById = new Map(materials.map((m) => [m.material_id, m]));
  const stocks = (await tx.table('material_stocks').toArray()) as MaterialStock[];
  for (const st of stocks) {
    if (st.entry_date) continue;
    const mat = matById.get(st.material_id);
    await tx.table('material_stocks').update(st.stock_id, {
      entry_date: (st.updated_at || nowIso).slice(0, 10),
      purchase_price: Number(mat?.harga_beli_terakhir || 0),
      supplier_name: null,
      position_detail: st.rack_location || null,
      qty_received: Number(st.qty_available || 0),
    });
  }
}

export const db = new GudanKuDexieDB();
