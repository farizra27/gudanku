/**
 * RaB.Ku — penyimpanan & aksi CRUD Modul 1.
 *
 * BATAS ARSITEKTUR (wajib):
 *   File ini HANYA menulis ke tabel rab_* (lihat objek `T`). Tabel AplikasiGudangku (projects,
 *   work_progress_masters, project_task_checklists, materials, assets/Asset_SKUs, price_references,
 *   material_stocks, material_transactions, …) hanya DIBACA lewat snapshot AppDataContext
 *   (lihat gudangkuRead.ts). Tidak ada INSERT / UPDATE / DELETE ke tabel Gudangku dari modul ini.
 *
 * Semua aksi diawali assertOwner(): role selain OWNER/ADMIN ditolak (selain RLS di server).
 */
import { db } from '@/lib/dexieDb';
import type { ProjectRecord, UserRecord } from '@/types/database';
import type {
  CostCategory,
  RabAddendum,
  RabAddendumItem,
  RabCompanionRule,
  RabDataSnapshot,
  RabHeader,
  RabHistoricalImport,
  RabOffer,
  RabRapBreakdown,
  RabWorkItem,
  RabWorkMaster,
  RabItemPart,
  RabRowType,
  RabSiteModel,
  RapMode,
} from '@/types/rab';
import { keepBackups } from './rabBackupStore';
import { rabUid } from './rabId';
import { DEFAULT_COMPANION_RULES, NON_SCALING_UNITS } from './rabDefaults';
import { normalizeWorkName, rinciUnitPrice, round2, roundUpTo, type PhaseRef } from './rabCalc';
import { sectionBlock, headingContextFor, legacyToSheet, rowTypeOf } from './rabSheet';
import { autoVolumeFor, volumeModeOf } from './rabRooms';
import { compactPlan, samePartsText, syncSpec } from './rabFold';
import { estimateGone } from './rabSheetStyle';
import { coatsOf, paintStepOf, syncCoats, withCoats } from './rabPaintCoats';
import { syncWallName } from './rabWallMat';
import { dwgRefOf, makePriceFinder, oldSourceOf } from './autoRab';
import { changeUnit, volumeInUnit } from './rabUnitConv';
import { panelGone } from './rabPanel';
import { missingAnchor, type MissingSection } from './rabMissing';
import { isTileRef, isWallTileRef, tileSync } from './rabFloorTile';
import { canUseRabApp } from '@/lib/roles';
import { levelOf } from '@/lib/live/access';
import { rememberSite, sameSite } from './rabSameData';
import { diff, merge3 } from '@/lib/live/delta';

/** Satu-satunya pintu tulis modul RAB: tabel rab_* saja. */
const T = {
  headers: () => db.rab_headers,
  items: () => db.rab_work_items,
  breakdowns: () => db.rab_rap_breakdowns,
  imports: () => db.rab_historical_imports,
  masters: () => db.rab_work_masters,
  rules: () => db.rab_companion_rules,
  addendums: () => db.rab_addendums,
  addendumItems: () => db.rab_addendum_items,
};
const ALL_RAB_TABLES = () => [
  db.rab_headers,
  db.rab_work_items,
  db.rab_rap_breakdowns,
  db.rab_historical_imports,
  db.rab_work_masters,
  db.rab_companion_rules,
  db.rab_addendums,
  db.rab_addendum_items,
];

export { rabUid };

const nowIso = () => new Date().toISOString();

export function assertOwner(user: UserRecord | null | undefined) {
  if (!user || !user.is_active || !canUseRabApp(user)) {
    throw new Error('Akses ditolak: aplikasi RaB.Ku khusus untuk role Owner, Admin, dan Staff RaB.Ku.');
  }
  actorRole = user.role;
}

export { ensureDefaultCompanionRules, loadRabData } from './rabLoad';

async function getHeaderOrThrow(id: string): Promise<RabHeader> {
  const h = await T.headers().get(id);
  if (!h) throw new Error('RAB tidak ditemukan.');
  return h;
}

/** Peran pengguna aktif terakhir (diisi assertOwner di awal setiap aksi). */
let actorRole: string | null = null;
/** Bagikan: proyek yang hanya boleh dilihat tidak bisa diubah (RLS di server menolak juga). */
function assertMayEdit(h: Pick<RabHeader, 'project_id'>) {
  if (levelOf(h.project_id, actorRole) < 2) throw new Error('Akses Anda di proyek ini hanya lihat. Minta Pemilik proyek memberi izin edit lewat Bagikan.');
}

export const APPROVED_RO_MSG = 'RAB ini sudah Disetujui (hanya baca). Buat versi baru untuk mengubahnya.';

async function assertEditable(rabId: string): Promise<RabHeader> {
  const h = await getHeaderOrThrow(rabId);
  assertMayEdit(h);
  if (h.status === 'LOCKED') throw new Error('RAB sudah dikunci (LOCKED). Perubahan dicatat lewat Addendum.');
  // Revisi 16 Des (B6): versi Disetujui hanya baca. Perubahan lewat versi baru (bisa impor/bandingkan) atau Addendum.
  if (h.approved_at) throw new Error(APPROVED_RO_MSG);
  // QA 11 Des 2026: semua versi/draft bisa diedit (tidak ada lagi revisi arsip hanya-baca)
  return h;
}

async function itemRabId(itemId: string): Promise<string> {
  const it = await T.items().get(itemId);
  if (!it) throw new Error('Baris pekerjaan tidak ditemukan.');
  return it.rab_id;
}

// ---------------------------------------------------------------------------
// RAB header
// ---------------------------------------------------------------------------
function makeRabCode(project: ProjectRecord, existing: RabHeader[]): string {
  const year = new Date().getFullYear();
  const base = `RAB-${(project.project_id || 'PRJ').replace(/[^A-Za-z0-9]+/g, '').slice(-8).toUpperCase()}-${year}`;
  const taken = new Set(existing.map((h) => h.rab_code));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 100; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
  return `${base}-${Date.now().toString(36)}`;
}

export interface CreateRabInput {
  user: UserRecord | null;
  project: ProjectRecord;
  copyFromRabId?: string | null;
  /** Rasio volume = luas tanah proyek baru / luas tanah proyek sumber (null = tanpa penyesuaian). */
  volumeRatio?: number | null;
}

/**
 * + Buat RAB Baru (Opsi B): hanya header + urutan tab fase dari work_progress_masters (dibaca
 * di UI), tanpa membanjiri tabel dengan item otomatis. Opsional salin dari RAB proyek lain.
 */
export async function createRab(input: CreateRabInput): Promise<string> {
  assertOwner(input.user);
  assertMayEdit(input.project);
  const all = await T.headers().toArray();
  if (all.some((h) => h.project_id === input.project.project_id && h.is_active_revision)) {
    throw new Error('Proyek ini sudah punya RAB. Buka RAB yang ada atau simpan sebagai revisi baru.');
  }
  const id = rabUid();
  const ts = nowIso();
  let header: RabHeader = {
    id,
    project_id: input.project.project_id,
    rab_code: makeRabCode(input.project, all),
    revision_no: 1,
    revision_label: 'Draf Awal',
    is_active_revision: true,
    status: 'DRAFT',
    contingency_pct: 0,
    enable_management_fee: false,
    management_fee_pct: 0,
    enable_ppn: false,
    ppn_pct: 11,
    client_target_price: null,
    discount_mode_a_enabled: false,
    discount_mode_b_amount: 0,
    notes: null,
    locked_at: null,
    created_by: input.user?.user_id || null,
    created_at: ts,
    updated_at: ts,
    sheet_layout: 1,
  };
  const newItems: RabWorkItem[] = [];
  const newBds: RabRapBreakdown[] = [];
  if (input.copyFromRabId) {
    const src = await getHeaderOrThrow(input.copyFromRabId);
    header = {
      ...header,
      contingency_pct: src.contingency_pct,
      enable_management_fee: src.enable_management_fee,
      management_fee_pct: src.management_fee_pct,
      enable_ppn: src.enable_ppn,
      ppn_pct: src.ppn_pct,
      notes: `Disalin dari ${src.rab_code}${input.volumeRatio ? ` (volume × ${round2(input.volumeRatio)})` : ''}`,
      // Urutan baris ikut sumber: sumber format lama dikonversi saat RAB baru dibuka.
      sheet_layout: src.sheet_layout,
    };
    const ratio = input.volumeRatio && input.volumeRatio > 0 ? input.volumeRatio : null;
    const srcItems = await T.items().where('rab_id').equals(src.id).toArray();
    const srcBds = await T.breakdowns().where('work_item_id').anyOf(srcItems.map((i) => i.id)).toArray();
    for (const it of srcItems) {
      const scale = ratio && !NON_SCALING_UNITS.has(it.unit.trim().toLowerCase()) ? ratio : 1;
      const nid = rabUid();
      newItems.push({ ...it, id: nid, rab_id: id, volume: round2(it.volume * scale), created_at: ts, updated_at: ts });
      for (const b of srcBds.filter((x) => x.work_item_id === it.id)) {
        newBds.push({ ...b, id: rabUid(), work_item_id: nid, qty: round2(b.qty * scale), created_at: ts });
      }
    }
  }
  await db.transaction('rw', [T.headers(), T.items(), T.breakdowns()], async () => {
    await T.headers().put(header);
    if (newItems.length) await T.items().bulkPut(newItems);
    if (newBds.length) await T.breakdowns().bulkPut(newBds);
  });
  return id;
}

export type HeaderPatch = Partial<
  Pick<
    RabHeader,
    | 'contingency_pct'
    | 'enable_management_fee'
    | 'management_fee_pct'
    | 'enable_ppn'
    | 'ppn_pct'
    | 'client_target_price'
    | 'discount_mode_a_enabled'
    | 'discount_mode_b_amount'
    | 'notes'
    | 'revision_label'
    | 'skipped_phase_ids'
  >
>;

/**
 * Pengaturan rekap & simulasi boleh diubah selama DRAFT. Setelah LOCKED angka kontrak tetap,
 * hanya catatan yang boleh diubah.
 */
export async function updateRabHeader(user: UserRecord | null, id: string, patch: HeaderPatch) {
  assertOwner(user);
  const h = await getHeaderOrThrow(id);
  assertMayEdit(h);
  if (h.status === 'LOCKED' && Object.keys(patch).some((k) => k !== 'notes')) {
    throw new Error('RAB sudah dikunci (LOCKED). Angka kontrak tidak bisa diubah.');
  }
  if (h.approved_at && Object.keys(patch).some((k) => k !== 'notes')) throw new Error(APPROVED_RO_MSG);
  const next: Partial<RabHeader> = { ...patch, updated_at: nowIso() };
  // Cara A & Cara B tidak boleh bentrok
  if (patch.discount_mode_a_enabled === true) next.discount_mode_b_amount = 0;
  if (patch.discount_mode_b_amount && patch.discount_mode_b_amount > 0) next.discount_mode_a_enabled = false;
  await T.headers().update(id, next);
}

/** Simpan sebagai Revisi Baru: salin header + baris + rincian; revisi lama jadi arsip (tidak ditimpa). */
export async function saveAsNewRevision(user: UserRecord | null, rabId: string): Promise<string> {
  assertOwner(user);
  const src = await getHeaderOrThrow(rabId);
  assertMayEdit(src);
  if (!src.is_active_revision) throw new Error('Hanya revisi aktif yang bisa dijadikan revisi baru.');
  const siblings = (await T.headers().where('project_id').equals(src.project_id).toArray()).filter((h) => h.rab_code === src.rab_code);
  const nextNo = Math.max(...siblings.map((h) => h.revision_no)) + 1;
  const id = rabUid();
  const ts = nowIso();
  const header: RabHeader = {
    ...src,
    id,
    revision_no: nextNo,
    revision_label: `Revisi ${nextNo - 1}`,
    is_active_revision: true,
    status: 'DRAFT',
    locked_at: null,
    created_by: user?.user_id || null,
    created_at: ts,
    updated_at: ts,
  };
  const items = await T.items().where('rab_id').equals(src.id).toArray();
  const bds = await T.breakdowns().where('work_item_id').anyOf(items.map((i) => i.id)).toArray();
  const idMap = new Map(items.map((i) => [i.id, rabUid()]));
  await db.transaction('rw', [T.headers(), T.items(), T.breakdowns()], async () => {
    await T.headers().update(src.id, { is_active_revision: false, updated_at: ts });
    await T.headers().put(header);
    await T.items().bulkPut(items.map((i) => ({ ...i, id: idMap.get(i.id)!, rab_id: id, created_at: ts, updated_at: ts })));
    await T.breakdowns().bulkPut(bds.map((b) => ({ ...b, id: rabUid(), work_item_id: idMap.get(b.work_item_id)!, created_at: ts })));
  });
  return id;
}

/** Kunci RAB (LOCKED) + simpan harga ke Pustaka Harga Proses Kerja (source PROJECT_RAB). */
export async function lockRab(
  user: UserRecord | null,
  rabId: string,
  opts: { skippedPhaseIds: string[]; phaseNameById: Map<string, string> }
) {
  assertOwner(user);
  const h = await assertEditable(rabId);
  const items = await T.items().where('rab_id').equals(rabId).toArray();
  const ts = nowIso();
  const year = new Date().getFullYear();
  const masters: RabWorkMaster[] = items
    .filter((i) => i.work_name.trim() && Number(i.unit_price_rab) > 0)
    .map((i) => ({
      id: rabUid(),
      work_name: i.work_name.trim(),
      normalized_name: normalizeWorkName(i.work_name),
      phase_name: (i.progress_master_id && opts.phaseNameById.get(i.progress_master_id)) || null,
      unit: i.unit,
      unit_price: Number(i.unit_price_rab),
      source_type: 'PROJECT_RAB',
      import_id: null,
      project_id: h.project_id,
      reference_year: year,
      created_at: ts,
    }));
  await db.transaction('rw', [T.headers(), T.masters()], async () => {
    await T.headers().update(rabId, { status: 'LOCKED', locked_at: ts, skipped_phase_ids: opts.skippedPhaseIds, updated_at: ts });
    // Revisi ulang proyek yang sama mengganti entri pustaka lama proyek tsb (tidak dobel)
    const old = await T.masters().where('project_id').equals(h.project_id).filter((m) => m.source_type === 'PROJECT_RAB').primaryKeys();
    if (old.length) await T.masters().bulkDelete(old as string[]);
    if (masters.length) await T.masters().bulkPut(masters);
  });
}

// ---------------------------------------------------------------------------
// QA 11 Des 2026: Versi / draft RAB, tombol Simpan, tab lembar
// ---------------------------------------------------------------------------

/** + Versi: salin versi sumber (header + baris + rincian) menjadi versi baru bernama `name`. */
export async function createVersion(user: UserRecord | null, srcId: string, name: string): Promise<string> {
  assertOwner(user);
  const src = await getHeaderOrThrow(srcId);
  assertMayEdit(src);
  const label = name.trim();
  if (!label) throw new Error('Nama versi wajib diisi.');
  const siblings = await T.headers().where('project_id').equals(src.project_id).toArray();
  const nextNo = Math.max(0, ...siblings.map((h) => h.revision_no)) + 1;
  const id = rabUid();
  const ts = nowIso();
  const header: RabHeader = {
    ...src,
    id,
    revision_no: nextNo,
    revision_label: label,
    is_active_revision: true,
    status: 'DRAFT',
    locked_at: null,
    approved_at: null,
    saved_at: ts,
    created_by: user?.user_id || null,
    created_at: ts,
    updated_at: ts,
  };
  const items = await T.items().where('rab_id').equals(src.id).toArray();
  const bds = await T.breakdowns().where('work_item_id').anyOf(items.map((i) => i.id)).toArray();
  const idMap = new Map(items.map((i) => [i.id, rabUid()]));
  await db.transaction('rw', [T.headers(), T.items(), T.breakdowns()], async () => {
    await T.headers().put(header);
    await T.items().bulkPut(items.map((i) => ({ ...i, id: idMap.get(i.id)!, rab_id: id, created_at: ts, updated_at: ts })));
    await T.breakdowns().bulkPut(bds.map((b) => ({ ...b, id: rabUid(), work_item_id: idMap.get(b.work_item_id)!, created_at: ts })));
  });
  return id;
}

/** Ganti nama versi (juga untuk RAB lama yang LOCKED: nama bukan angka kontrak). */
export async function renameVersion(user: UserRecord | null, id: string, name: string) {
  assertOwner(user);
  assertMayEdit(await getHeaderOrThrow(id));
  const label = name.trim();
  if (!label) throw new Error('Nama versi wajib diisi.');
  await T.headers().update(id, { revision_label: label, updated_at: nowIso() });
}

/** Hapus versi beserta baris, rincian dan addendum-nya. Versi terakhir satu proyek tidak boleh dihapus. */
export async function deleteVersion(user: UserRecord | null, id: string) {
  assertOwner(user);
  const h = await getHeaderOrThrow(id);
  assertMayEdit(h);
  const siblings = await T.headers().where('project_id').equals(h.project_id).toArray();
  if (siblings.length <= 1) throw new Error('Ini satu-satunya versi RAB proyek ini, tidak bisa dihapus.');
  const items = await T.items().where('rab_id').equals(id).primaryKeys();
  const bds = await T.breakdowns().where('work_item_id').anyOf(items as string[]).primaryKeys();
  const adds = await T.addendums().where('rab_id').equals(id).primaryKeys();
  const addItems = await T.addendumItems().where('addendum_id').anyOf(adds as string[]).primaryKeys();
  await db.transaction('rw', [T.headers(), T.items(), T.breakdowns(), T.addendums(), T.addendumItems()], async () => {
    if (addItems.length) await T.addendumItems().bulkDelete(addItems as string[]);
    if (adds.length) await T.addendums().bulkDelete(adds as string[]);
    if (bds.length) await T.breakdowns().bulkDelete(bds as string[]);
    if (items.length) await T.items().bulkDelete(items as string[]);
    await T.headers().delete(id);
  });
}

/** Tandai versi disetujui (satu per proyek; versi lain dilepas). Versi tetap bisa diedit. */
export async function setVersionApproved(user: UserRecord | null, id: string, approved: boolean) {
  assertOwner(user);
  const h = await getHeaderOrThrow(id);
  assertMayEdit(h);
  const ts = nowIso();
  const siblings = await T.headers().where('project_id').equals(h.project_id).toArray();
  await db.transaction('rw', [T.headers()], async () => {
    for (const s of siblings) {
      if (s.id === id) await T.headers().update(id, { approved_at: approved ? ts : null, updated_at: ts });
      else if (approved && s.approved_at) await T.headers().update(s.id, { approved_at: null, updated_at: ts });
    }
  });
}

/**
 * Tombol Simpan: tandai versi tersimpan (badge Tersimpan) dan perbarui Pustaka Harga dari harga
 * baris RAB ini (dulu dilakukan saat Kunci RAB). Ubahan baris sudah tersimpan otomatis di perangkat.
 */
export async function saveRab(user: UserRecord | null, rabId: string, phaseNameById: Map<string, string>) {
  assertOwner(user);
  const h = await getHeaderOrThrow(rabId);
  assertMayEdit(h);
  const items = await T.items().where('rab_id').equals(rabId).toArray();
  const ts = nowIso();
  const year = new Date().getFullYear();
  const masters: RabWorkMaster[] = items
    .filter((i) => (i.row_type || 'ITEM') === 'ITEM' && i.work_name.trim() && Number(i.unit_price_rab) > 0)
    .map((i) => ({
      id: rabUid(),
      work_name: i.work_name.trim(),
      normalized_name: normalizeWorkName(i.work_name),
      phase_name: (i.progress_master_id && phaseNameById.get(i.progress_master_id)) || null,
      unit: i.unit,
      unit_price: Number(i.unit_price_rab),
      source_type: 'PROJECT_RAB',
      import_id: null,
      project_id: h.project_id,
      reference_year: year,
      created_at: ts,
    }));
  await db.transaction('rw', [T.headers(), T.masters()], async () => {
    // saved_at sedikit di depan updated_at agar badge langsung "Tersimpan"
    await T.headers().update(rabId, { saved_at: ts, updated_at: ts });
    const old = await T.masters().where('project_id').equals(h.project_id).filter((m) => m.source_type === 'PROJECT_RAB').primaryKeys();
    if (old.length) await T.masters().bulkDelete(old as string[]);
    if (masters.length) await T.masters().bulkPut(masters);
  });
}

/** Tab lembar: tambah (nama custom). */
export async function addSheetTab(user: UserRecord | null, rabId: string, name: string): Promise<string> {
  assertOwner(user);
  const h = await assertEditable(rabId);
  const label = name.trim();
  if (!label) throw new Error('Nama tab wajib diisi.');
  const tabs = h.tabs && h.tabs.length ? [...h.tabs] : [{ id: 'main', name: 'Tab 1' }];
  const id = rabUid();
  tabs.push({ id, name: label });
  await T.headers().update(rabId, { tabs, updated_at: nowIso() });
  return id;
}

export async function renameSheetTab(user: UserRecord | null, rabId: string, tabId: string, name: string) {
  assertOwner(user);
  const h = await assertEditable(rabId);
  const label = name.trim();
  if (!label) throw new Error('Nama tab wajib diisi.');
  const tabs = h.tabs && h.tabs.length ? [...h.tabs] : [{ id: 'main', name: 'Tab 1' }];
  await T.headers().update(rabId, { tabs: tabs.map((t) => (t.id === tabId ? { ...t, name: label } : t)), updated_at: nowIso() });
}

/** Hapus tab beserta barisnya. Tab terakhir tidak boleh dihapus. */
export async function deleteSheetTab(user: UserRecord | null, rabId: string, tabId: string) {
  assertOwner(user);
  const h = await assertEditable(rabId);
  const tabs = h.tabs && h.tabs.length ? [...h.tabs] : [{ id: 'main', name: 'Tab 1' }];
  if (tabs.length <= 1) throw new Error('Minimal harus ada 1 tab.');
  const rows = (await T.items().where('rab_id').equals(rabId).toArray()).filter((i) => (i.tab_id || 'main') === tabId);
  const bds = await T.breakdowns().where('work_item_id').anyOf(rows.map((r) => r.id)).primaryKeys();
  await db.transaction('rw', [T.headers(), T.items(), T.breakdowns()], async () => {
    if (bds.length) await T.breakdowns().bulkDelete(bds as string[]);
    if (rows.length) await T.items().bulkDelete(rows.map((r) => r.id));
    await T.headers().update(rabId, { tabs: tabs.filter((t) => t.id !== tabId), updated_at: nowIso() });
  });
}

// ---------------------------------------------------------------------------
// Baris "Proses Kerja"
// ---------------------------------------------------------------------------
export type ItemPatch = Partial<
  Pick<
    RabWorkItem,
    | 'work_name'
    | 'block_group'
    | 'volume'
    | 'unit'
    | 'unit_price_rab'
    | 'price_source'
    | 'unit_price_rap'
    | 'highlight_status'
    | 'is_discountable'
    | 'progress_master_id'
    | 'phase_manual'
    | 'volume_mode'
  >
>;

/** Semua baris satu RAB dalam urutan lembar (sort_order global sejak format lembar ala Excel). */
async function sheetItems(rabId: string): Promise<RabWorkItem[]> {
  const all = await T.items().where('rab_id').equals(rabId).toArray();
  return all.sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
}

/**
 * Konversi RAB format lama (sort_order per tab fase) menjadi satu lembar: baris diurutkan per fase
 * dan diberi judul Bagian bernama fase. Hanya untuk revisi aktif DRAFT; RAB LOCKED/arsip tetap
 * ditampilkan dengan judul virtual tanpa menulis apa pun.
 */
export async function ensureSheetLayout(user: UserRecord | null, rabId: string, phases: PhaseRef[]): Promise<boolean> {
  assertOwner(user);
  const h = await getHeaderOrThrow(rabId);
  if (h.sheet_layout || h.status !== 'DRAFT') return false;
  const all = await sheetItems(rabId);
  const ts = nowIso();
  const ordered = legacyToSheet(all, phases, (_pid, name) => ({
    id: rabUid(),
    rab_id: rabId,
    progress_master_id: null,
    sort_order: 0,
    work_name: name,
    block_group: null,
    volume: 0,
    unit: '',
    unit_price_rab: 0,
    rap_mode: 'CEPAT',
    unit_price_rap: 0,
    highlight_status: 'FIX',
    is_discountable: false,
    created_at: ts,
    updated_at: ts,
    row_type: 'BAGIAN',
  }));
  await db.transaction('rw', [T.items(), T.headers()], async () => {
    await renumber(ordered);
    await T.headers().update(rabId, { sheet_layout: 1, updated_at: ts });
  });
  return true;
}

async function renumber(list: RabWorkItem[]) {
  const ts = nowIso();
  await T.items().bulkPut(list.map((it, idx) => (it.sort_order === (idx + 1) * 10 ? it : { ...it, sort_order: (idx + 1) * 10, updated_at: ts })));
}

export interface NewItemInput {
  rabId: string;
  phaseId: string | null;
  /** Sisipkan tepat di bawah baris ini. */
  afterItemId?: string | null;
  /** Sisipkan tepat di atas baris ini (diutamakan bila keduanya diisi). */
  beforeItemId?: string | null;
  rowType?: RabRowType;
  values?: Partial<RabWorkItem>;
}

/** Nilai bawaan baris judul / catatan: tidak ikut dihitung (volume & harga 0). */
const HEADING_DEFAULTS: Partial<RabWorkItem> = {
  progress_master_id: null,
  volume: 0,
  unit: '',
  unit_price_rab: 0,
  unit_price_rap: 0,
  highlight_status: 'FIX',
  is_discountable: false,
};

/** Tambah baris (di akhir, atau sisip di atas / di bawah baris lain). */
export async function addWorkItem(user: UserRecord | null, input: NewItemInput): Promise<string> {
  assertOwner(user);
  await assertEditable(input.rabId);
  const list = await sheetItems(input.rabId);
  const ts = nowIso();
  const rowType = input.rowType || 'ITEM';
  const item: RabWorkItem = {
    id: rabUid(),
    rab_id: input.rabId,
    progress_master_id: input.phaseId,
    sort_order: 0,
    work_name: '',
    block_group: null,
    volume: 1,
    unit: 'm²',
    unit_price_rab: 0,
    rap_mode: 'CEPAT',
    unit_price_rap: 0,
    highlight_status: 'PERKIRAAN',
    is_discountable: true,
    created_at: ts,
    updated_at: ts,
    ...(rowType === 'ITEM' ? {} : HEADING_DEFAULTS),
    ...input.values,
    row_type: rowType,
  };
  const next = [...list];
  const beforeIdx = input.beforeItemId ? list.findIndex((i) => i.id === input.beforeItemId) : -1;
  const afterIdx = input.afterItemId ? list.findIndex((i) => i.id === input.afterItemId) : -1;
  if (beforeIdx >= 0) next.splice(beforeIdx, 0, item);
  else next.splice(afterIdx >= 0 ? afterIdx + 1 : next.length, 0, item);
  await db.transaction('rw', [T.items()], async () => {
    await renumber(next);
  });
  return item.id;
}

export async function updateWorkItem(user: UserRecord | null, itemId: string, patch: ItemPatch) {
  assertOwner(user);
  const rabId = await itemRabId(itemId);
  await assertEditable(rabId);
  const cur = (await T.items().get(itemId))!;
  const next: Partial<RabWorkItem> = { ...patch, updated_at: nowIso() };
  if (patch.unit_price_rab !== undefined && patch.price_source === undefined && cur.price_source) next.price_source = null;
  if (cur.rap_mode === 'RINCI' && patch.unit_price_rap !== undefined) delete next.unit_price_rap; // RINCI = otomatis
  if (cur.rap_mode === 'RINCI' && patch.volume !== undefined) {
    const bds = await T.breakdowns().where('work_item_id').equals(itemId).toArray();
    if (bds.length) next.unit_price_rap = rinciUnitPrice(Number(patch.volume), bds);
  }
  await T.items().update(itemId, next);
  if (patch.work_name !== undefined || patch.unit !== undefined || patch.volume_mode === 'AUTO') await applyAutoVolumes(rabId);
}

/** Penanda baris yang harganya diambil dari Excel RAB lama. */
const oldPriceFields = (from: string | null | undefined): Partial<RabWorkItem> => {
  const src = oldSourceOf(from);
  return src ? { price_source: src, highlight_status: 'CEK_HARGA' } : {};
};

/**
 * 31 Des: ganti satuan baris; volume & harga satuannya ikut dikonversi (lihat rabUnitConv.ts). Mengembalikan keterangan untuk pemakai.
 * `price` = harga yang dipilih dari riwayat untuk satuan baru itu.
 */
export async function changeItemUnit(user: UserRecord | null, itemId: string, unit: string, price?: { price: number; source: string | null }): Promise<string> {
  assertOwner(user);
  const rabId = await itemRabId(itemId);
  await assertEditable(rabId);
  const cur = (await T.items().get(itemId))!;
  const [masters, items, imports] = price ? [[], [], []] : await Promise.all([T.masters().toArray(), T.items().toArray(), T.imports().toArray()]);
  const hint = price ? null : makePriceFinder(masters, items, rabId, imports)(cur.work_name, unit);
  const c = changeUnit(cur, unit, price ?? (hint ? { price: hint.price, source: oldSourceOf(hint.from) } : null));
  if (!c) {
    await updateWorkItem(user, itemId, { unit, ...(price ? { unit_price_rab: price.price, price_source: price.source } : {}) });
    return `Satuan ditulis ${unit}. Volume dan harga tidak berubah.`;
  }
  const { source, ...next } = c;
  if (cur.rap_mode === 'RINCI') {
    const bds = await T.breakdowns().where('work_item_id').equals(itemId).toArray();
    if (bds.length) next.unit_price_rap = rinciUnitPrice(next.volume, bds);
  }
  await T.items().update(itemId, { ...next, volume_mode: 'MANUAL', price_source: source, ...(source ? { highlight_status: 'CEK_HARGA' as const } : {}), updated_at: nowIso() });
  // Kembali ke satuan asal: volume denah boleh mengisi lagi bila hitungannya sama.
  if (!next.unit_conv) {
    const h = await T.headers().get(rabId);
    const a = autoVolumeFor({ ...cur, ...next }, headingContextFor(await sheetItems(rabId), itemId), h?.site);
    if (a && Math.abs(a.value - next.volume) < 0.005) await T.items().update(itemId, { volume_mode: 'AUTO' });
  }
  const f = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
  return `${f(Number(cur.volume))} ${cur.unit} menjadi ${f(next.volume)} ${unit}, harga Rp. ${f(next.unit_price_rab)}/${unit}${source ? ` dari ${source}` : hint && next.unit_price_rab === hint.price ? ' dari RAB lain' : ''}.`;
}

/** Isi harga baris yang masih Rp. 0 (pilihan pemakai di jendela Isi harga RAB lama). Baris yang sudah berharga tidak disentuh. */
export async function fillOldPrices(user: UserRecord | null, rabId: string, picks: { id: string; price: number; source: string | null }[]): Promise<number> {
  assertOwner(user);
  await assertEditable(rabId);
  let n = 0;
  await db.transaction('rw', [T.items()], async () => {
    for (const p of picks) {
      const it = await T.items().get(p.id);
      if (!it || it.rab_id !== rabId || Number(it.unit_price_rab) > 0 || !(p.price > 0)) continue;
      await T.items().update(p.id, { unit_price_rab: p.price, price_source: p.source, highlight_status: 'CEK_HARGA', updated_at: nowIso() });
      n++;
    }
  });
  return n;
}

/**
 * Tulis volume otomatis (⚡) untuk semua baris ITEM bermode AUTO dari Ruangan & Ukuran RAB.
 * Baris MANUAL (✎) tidak disentuh. Mengembalikan jumlah baris yang berubah.
 * `stale` = denah yang lebih baru sudah menunggu disimpan; hitungan ini berhenti karena yang baru menghitung semuanya.
 */
export async function applyAutoVolumes(rabId: string, stale?: () => boolean): Promise<number> {
  const h = await T.headers().get(rabId);
  if (!h || h.status !== 'DRAFT' || !h.site) return 0;
  const rows = await sheetItems(rabId);
  // Dihitung sedikit-sedikit supaya klik di Editor DWG tidak tertahan selama volume disegarkan.
  const site = sameSite(h.site);
  const autos = new Map<string, NonNullable<ReturnType<typeof autoVolumeFor>>>();
  let t = performance.now();
  for (const it of rows) {
    if (rowTypeOf(it) !== 'ITEM' || volumeModeOf(it) !== 'AUTO') continue;
    const auto = autoVolumeFor(it, headingContextFor(rows, it.id), site);
    if (auto) autos.set(it.id, auto);
    if (performance.now() - t < 8) continue;
    await breathe();
    if (stale?.()) return 0;
    t = performance.now();
  }
  // Denahnya berganti selama menghitung (simpanan lain, Live, sinkron): ulangi dari denah yang sekarang.
  const now = await T.headers().get(rabId);
  if (!now?.site || (now.updated_at !== h.updated_at && diff(h.site, now.site))) return applyAutoVolumes(rabId, stale);
  let changed = 0;
  for (const was of rows) {
    const auto = autos.get(was.id);
    if (!auto) continue;
    // Baris yang diubah selama menghitung sudah dihitung ulang oleh ubahan itu sendiri.
    const it = await T.items().get(was.id);
    if (!it || it.work_name !== was.work_name || it.unit !== was.unit || it.row_type !== was.row_type || volumeModeOf(it) !== 'AUTO') continue;
    if (Math.abs(auto.value - Number(it.volume)) < 0.005 && it.volume_mode === 'AUTO') continue;
    const next: Partial<RabWorkItem> = { volume: auto.value, volume_mode: 'AUTO', updated_at: nowIso() };
    if (it.dwg_source_ref && Math.abs(auto.value - Number(it.volume)) >= 0.005) {
      // DWG Notulen 01 T2: catat volume lama + rumus baru untuk tooltip "Volume Diperbarui".
      next.previous_volume = Number(it.volume);
      next.is_volume_updated = true;
      next.volume_formula_text = auto.explain;
    }
    if (it.rap_mode === 'RINCI') {
      const bds = await T.breakdowns().where('work_item_id').equals(it.id).toArray();
      if (bds.length) next.unit_price_rap = rinciUnitPrice(auto.value, bds);
    }
    await T.items().update(it.id, next);
    changed++;
  }
  return changed;
}

/**
 * Centang / batal centang "sudah dibeli" di Daftar Belanja. Berlaku juga setelah RAB dikunci
 * (pembelian terjadi saat proyek berjalan); hanya revisi aktif.
 */
export async function setShoppingChecked(
  user: UserRecord | null,
  rabId: string,
  key: string,
  check: { qty: number; unit: string; cost: number } | null
) {
  assertOwner(user);
  const h = await getHeaderOrThrow(rabId);
  assertMayEdit(h);
  const next = { ...(h.shopping_checked || {}) };
  if (check) next[key] = { ...check, at: nowIso(), by: user?.user_id ?? null };
  else delete next[key];
  await T.headers().update(rabId, { shopping_checked: next, updated_at: nowIso() });
}

/** Menu Belanja: harga dan jumlah isian. null = kembali ke hitungan. Seperti centang belanja, boleh diubah setelah RAB disetujui. */
export async function setBuySheet(
  user: UserRecord | null,
  rabId: string,
  patch: { price?: Record<string, { price: number; unit: string; src?: string } | null>; qty?: Record<string, number | null> }
) {
  assertOwner(user);
  await db.transaction('rw', [T.headers()], async () => {
    const h = await getHeaderOrThrow(rabId);
    assertMayEdit(h);
    const at = nowIso();
    const price = { ...h.buy_sheet?.price };
    const qty = { ...h.buy_sheet?.qty };
    for (const [k, v] of Object.entries(patch.price || {})) if (v) price[k] = { ...v, at }; else delete price[k];
    for (const [k, v] of Object.entries(patch.qty || {})) if (v != null) qty[k] = v; else delete qty[k];
    await T.headers().update(rabId, { buy_sheet: { price, qty }, updated_at: at });
  });
}

/** Antrean tulis denah: simpan beruntun diproses berurutan. */
let siteQueue: Promise<unknown> = Promise.resolve();
/** Nomor simpanan denah terbaru per RAB. */
const newest = new Map<string, number>();
/** Beri giliran ke klik & gambar layar (pesan, bukan timer: timer dilambatkan browser saat tab tidak terlihat). */
const breathe = () =>
  new Promise<void>((done) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      done();
    };
    c.port2.postMessage(0);
  });

/**
 * Simpan Ruangan & Ukuran lalu hitung ulang volume otomatis.
 * `base` = denah yang dilihat pengguna saat mengubah. Bila denah tersimpan sudah berbeda (diubah orang lain lewat
 * Live), hanya bagian yang diubah pengguna yang dipasang di atasnya.
 */
export function updateSite(user: UserRecord | null, rabId: string, site: RabSiteModel, base?: RabSiteModel): Promise<number> {
  assertOwner(user);
  const no = (newest.get(rabId) ?? 0) + 1;
  newest.set(rabId, no);
  rememberSite(site);
  const stale = () => newest.get(rabId) !== no;
  const job = siteQueue.then(async () => {
    // Baca lalu tulis dalam satu transaksi: ubahan dari Live / sinkron tidak bisa menyelip di antaranya.
    const write = db.transaction('rw', [T.headers(), db.rab_plan_backups], async () => {
      const h = await assertEditable(rabId);
      const next = base && h.site && diff(base, h.site) ? merge3(base, site, h.site) : site;
      const at = nowIso();
      await keepBackups(rabId, h.site ?? undefined, next, at);
      await T.headers().update(rabId, { site: next, site_at: at, updated_at: at });
    });
    try {
      await write;
    } catch (e) {
      // Simpanan sebelum ini mungkin sudah menyerahkan hitungan volumenya ke yang gagal ini.
      await applyAutoVolumes(rabId, stale).catch(() => 0);
      throw e;
    }
    // Simpan beruntun: volume cukup dihitung sekali, dari denah yang terakhir.
    return stale() ? 0 : applyAutoVolumes(rabId, stale);
  });
  siteQueue = job.catch(() => undefined);
  return job;
}

/** Batch 26: isian surat penawaran. Tidak mengubah angka RAB, jadi versi Disetujui pun boleh. */
export async function updateOffer(user: UserRecord | null, rabId: string, offer: RabOffer | undefined) {
  assertOwner(user);
  assertMayEdit(await getHeaderOrThrow(rabId));
  await T.headers().update(rabId, { offer, updated_at: nowIso() });
}

export async function setRapMode(user: UserRecord | null, itemId: string, mode: RapMode) {
  assertOwner(user);
  const rabId = await itemRabId(itemId);
  await assertEditable(rabId);
  const it = (await T.items().get(itemId))!;
  const patch: Partial<RabWorkItem> = { rap_mode: mode, updated_at: nowIso() };
  if (mode === 'RINCI') {
    const bds = await T.breakdowns().where('work_item_id').equals(itemId).toArray();
    if (bds.length) patch.unit_price_rap = rinciUnitPrice(it.volume, bds);
  }
  await T.items().update(itemId, patch);
}

export async function deleteWorkItem(user: UserRecord | null, itemId: string) {
  assertOwner(user);
  const rabId = await itemRabId(itemId);
  await assertEditable(rabId);
  await db.transaction('rw', [T.items(), T.breakdowns()], async () => {
    const bdIds = (await T.breakdowns().where('work_item_id').equals(itemId).primaryKeys()) as string[];
    if (bdIds.length) await T.breakdowns().bulkDelete(bdIds);
    await T.items().delete(itemId);
  });
}

/** Ubah jenis baris (Item ↔ Bagian / Sub-bagian / Catatan). Judul & catatan tidak ikut dihitung. */
export async function setRowType(user: UserRecord | null, itemId: string, rowType: RabRowType) {
  assertOwner(user);
  const it = await T.items().get(itemId);
  if (!it) return;
  await assertEditable(it.rab_id);
  if (rowTypeOf(it) === rowType) return;
  const ts = nowIso();
  if (rowType === 'ITEM') {
    await T.items().update(itemId, { row_type: 'ITEM', volume: 1, unit: 'm²', highlight_status: 'PERKIRAAN', is_discountable: true, updated_at: ts });
    return;
  }
  await db.transaction('rw', [T.items(), T.breakdowns()], async () => {
    const bdIds = (await T.breakdowns().where('work_item_id').equals(itemId).primaryKeys()) as string[];
    if (bdIds.length) await T.breakdowns().bulkDelete(bdIds);
    await T.items().update(itemId, { ...HEADING_DEFAULTS, rap_mode: 'CEPAT', row_type: rowType, phase_manual: false, updated_at: ts });
  });
}

/** Geser baris ke posisi baris lain (seret & lepas). */
export async function moveWorkItemTo(user: UserRecord | null, itemId: string, targetId: string, place: 'before' | 'after') {
  assertOwner(user);
  const it = await T.items().get(itemId);
  if (!it || itemId === targetId) return;
  await assertEditable(it.rab_id);
  const list = (await sheetItems(it.rab_id)).filter((x) => x.id !== itemId);
  const t = list.findIndex((x) => x.id === targetId);
  if (t < 0) return;
  list.splice(place === 'before' ? t : t + 1, 0, it);
  await renumber(list);
  await applyAutoVolumes(it.rab_id);
}

export async function moveWorkItem(user: UserRecord | null, itemId: string, dir: -1 | 1) {
  assertOwner(user);
  const it = await T.items().get(itemId);
  if (!it) return;
  await assertEditable(it.rab_id);
  const list = await sheetItems(it.rab_id);
  const idx = list.findIndex((x) => x.id === itemId);
  const j = idx + dir;
  if (idx < 0 || j < 0 || j >= list.length) return;
  [list[idx], list[j]] = [list[j], list[idx]];
  await renumber(list);
}

async function cloneItems(items: RabWorkItem[], overrides: (it: RabWorkItem) => Partial<RabWorkItem>): Promise<RabWorkItem[]> {
  const ts = nowIso();
  const bds = await T.breakdowns().where('work_item_id').anyOf(items.map((i) => i.id)).toArray();
  const clones: RabWorkItem[] = [];
  const bdClones: RabRapBreakdown[] = [];
  for (const it of items) {
    const nid = rabUid();
    clones.push({ ...it, id: nid, created_at: ts, updated_at: ts, ...overrides(it) });
    for (const b of bds.filter((x) => x.work_item_id === it.id)) bdClones.push({ ...b, id: rabUid(), work_item_id: nid, created_at: ts });
  }
  if (bdClones.length) await T.breakdowns().bulkPut(bdClones);
  return clones;
}

export async function duplicateWorkItem(user: UserRecord | null, itemId: string): Promise<string> {
  assertOwner(user);
  const it = await T.items().get(itemId);
  if (!it) throw new Error('Baris tidak ditemukan.');
  await assertEditable(it.rab_id);
  let newId = '';
  await db.transaction('rw', [T.items(), T.breakdowns()], async () => {
    const list = await sheetItems(it.rab_id);
    const [clone] = await cloneItems([it], () => ({}));
    newId = clone.id;
    const idx = list.findIndex((x) => x.id === itemId);
    list.splice(idx + 1, 0, clone);
    await renumber(list);
  });
  return newId;
}

/** Duplikat Blok Pekerjaan: salin semua baris ber-block_group sama (mis. Kamar Mandi Lt. 1 → Lt. 2). */
export async function duplicateBlock(user: UserRecord | null, rabId: string, blockGroup: string, newBlockName: string) {
  assertOwner(user);
  await assertEditable(rabId);
  const name = newBlockName.trim();
  if (!name) throw new Error('Nama blok baru wajib diisi.');
  const all = await T.items().where('rab_id').equals(rabId).toArray();
  if (all.some((i) => (i.block_group || '').toLowerCase() === name.toLowerCase())) throw new Error(`Blok "${name}" sudah ada.`);
  const src = all.filter((i) => i.block_group === blockGroup).sort((a, b) => a.sort_order - b.sort_order);
  if (src.length === 0) throw new Error('Blok sumber kosong.');
  await db.transaction('rw', [T.items(), T.breakdowns()], async () => {
    const clones = await cloneItems(src, (it) => ({
      block_group: name,
      work_name: it.work_name.includes(blockGroup) ? it.work_name.split(blockGroup).join(name) : it.work_name,
    }));
    // Sisipkan tepat setelah baris terakhir blok sumber
    const list = await sheetItems(rabId);
    const lastIdx = list.reduce((acc, x, i) => (x.block_group === blockGroup ? i : acc), list.length - 1);
    list.splice(lastIdx + 1, 0, ...clones);
    await renumber(list);
  });
  return src.length;
}

/** Hapus judul Bagian / Sub-bagian beserta semua baris di bawahnya (dan rincian modalnya). Mengembalikan jumlah baris yang dihapus. */
export async function deleteSection(user: UserRecord | null, headingId: string): Promise<number> {
  assertOwner(user);
  const h = await T.items().get(headingId);
  if (!h) throw new Error('Baris tidak ditemukan.');
  await assertEditable(h.rab_id);
  return db.transaction('rw', [T.items(), T.breakdowns()], async () => {
    const tab = h.tab_id || 'main';
    const ids = sectionBlock((await sheetItems(h.rab_id)).filter((x) => (x.tab_id || 'main') === tab), headingId).map((x) => x.id);
    const bds = (await T.breakdowns().where('work_item_id').anyOf(ids).primaryKeys()) as string[];
    if (bds.length) await T.breakdowns().bulkDelete(bds);
    await T.items().bulkDelete(ids);
    return ids.length;
  });
}

/**
 * Duplikat Bagian / Sub-bagian: salin judul beserta semua baris di bawahnya sampai judul setingkat
 * (atau lebih tinggi) berikutnya, lalu sisipkan tepat setelahnya. Mis. "KAMAR MANDI LT.1" → salinan.
 */
export async function duplicateSection(user: UserRecord | null, headingId: string): Promise<number> {
  assertOwner(user);
  const h = await T.items().get(headingId);
  if (!h) throw new Error('Baris tidak ditemukan.');
  await assertEditable(h.rab_id);
  const kind = rowTypeOf(h);
  if (kind !== 'BAGIAN' && kind !== 'SUB') throw new Error('Hanya judul Bagian / Sub-bagian yang bisa diduplikat beserta isinya.');
  let count = 0;
  await db.transaction('rw', [T.items(), T.breakdowns()], async () => {
    const list = await sheetItems(h.rab_id);
    const start = list.findIndex((x) => x.id === headingId);
    let end = start + 1;
    while (end < list.length) {
      const k = rowTypeOf(list[end]);
      if (k === 'BAGIAN' || (kind === 'SUB' && k === 'SUB')) break;
      end++;
    }
    const block = list.slice(start, end);
    const clones = await cloneItems(block, (it) => (it.id === headingId ? { work_name: `${it.work_name} (salinan)` } : {}));
    list.splice(end, 0, ...clones);
    await renumber(list);
    count = block.length;
  });
  return count;
}

/** Auto-Markup %: unit_price_rab = unit_price_rap × (1 + markup%) (+ opsional bulatkan). */
export async function applyMarkup(user: UserRecord | null, rabId: string, phaseId: string | null | 'ALL', markupPct: number, roundStep = 0) {
  assertOwner(user);
  await assertEditable(rabId);
  const all = await T.items().where('rab_id').equals(rabId).toArray();
  const target = all.filter((i) => phaseId === 'ALL' || (i.progress_master_id || null) === phaseId).filter((i) => Number(i.unit_price_rap) > 0);
  const ts = nowIso();
  await T.items().bulkPut(
    target.map((i) => {
      const raw = Number(i.unit_price_rap) * (1 + markupPct / 100);
      return { ...i, unit_price_rab: roundStep > 0 ? roundUpTo(raw, roundStep) : round2(raw), updated_at: ts };
    })
  );
  return target.length;
}

/** Bulatkan Harga RAB ke atas (ROUNDUP) ke kelipatan step. */
export async function applyRounding(user: UserRecord | null, rabId: string, phaseId: string | null | 'ALL', step: number) {
  assertOwner(user);
  await assertEditable(rabId);
  const all = await T.items().where('rab_id').equals(rabId).toArray();
  const target = all.filter((i) => phaseId === 'ALL' || (i.progress_master_id || null) === phaseId);
  const ts = nowIso();
  const changed = target
    .map((i) => ({ i, v: roundUpTo(Number(i.unit_price_rab), step) }))
    .filter(({ i, v }) => v !== Number(i.unit_price_rab))
    .map(({ i, v }) => ({ ...i, unit_price_rab: v, updated_at: ts }));
  if (changed.length) await T.items().bulkPut(changed);
  return changed.length;
}

/** Simulasi: tandai item aman dipotong (is_discountable) sesuai rekomendasi. */
export async function setDiscountableFlags(user: UserRecord | null, rabId: string, flags: Map<string, boolean>) {
  assertOwner(user);
  await assertEditable(rabId);
  const items = await T.items().where('rab_id').equals(rabId).toArray();
  const ts = nowIso();
  const changed = items.filter((i) => flags.has(i.id) && flags.get(i.id) !== i.is_discountable).map((i) => ({ ...i, is_discountable: flags.get(i.id)!, updated_at: ts }));
  if (changed.length) await T.items().bulkPut(changed);
}

// ---------------------------------------------------------------------------
// Laci rincian (Mode Rinci)
// ---------------------------------------------------------------------------
async function resyncRinci(itemId: string) {
  const it = await T.items().get(itemId);
  if (!it || it.rap_mode !== 'RINCI') return;
  const bds = await T.breakdowns().where('work_item_id').equals(itemId).toArray();
  await T.items().update(itemId, { unit_price_rap: rinciUnitPrice(it.volume, bds), updated_at: nowIso() });
}

export interface BreakdownInput {
  cost_category: CostCategory;
  item_name: string;
  qty: number;
  unit: string;
  unit_price_rap: number;
  material_id?: string | null;
  asset_sku_id?: string | null;
  is_sisa_proyek_or_owned?: boolean;
  notes?: string | null;
}

export async function addBreakdown(user: UserRecord | null, itemId: string, input: BreakdownInput): Promise<string> {
  assertOwner(user);
  await assertEditable(await itemRabId(itemId));
  const owned = Boolean(input.is_sisa_proyek_or_owned);
  const rec: RabRapBreakdown = {
    id: rabUid(),
    work_item_id: itemId,
    cost_category: input.cost_category,
    material_id: input.material_id || null,
    asset_sku_id: input.asset_sku_id || null,
    item_name: input.item_name.trim() || '(tanpa nama)',
    qty: Math.max(0, Number(input.qty) || 0),
    unit: input.unit || 'ls',
    unit_price_rap: owned ? 0 : Math.max(0, Number(input.unit_price_rap) || 0),
    is_sisa_proyek_or_owned: owned,
    notes: input.notes || null,
    created_at: nowIso(),
  };
  await db.transaction('rw', [T.items(), T.breakdowns()], async () => {
    await T.breakdowns().put(rec);
    await resyncRinci(itemId);
  });
  return rec.id;
}

export async function updateBreakdown(user: UserRecord | null, id: string, patch: Partial<BreakdownInput>) {
  assertOwner(user);
  const b = await T.breakdowns().get(id);
  if (!b) return;
  await assertEditable(await itemRabId(b.work_item_id));
  const next: Partial<RabRapBreakdown> = { ...patch } as Partial<RabRapBreakdown>;
  const owned = patch.is_sisa_proyek_or_owned ?? b.is_sisa_proyek_or_owned;
  if (owned) next.unit_price_rap = 0;
  await db.transaction('rw', [T.items(), T.breakdowns()], async () => {
    await T.breakdowns().update(id, next);
    await resyncRinci(b.work_item_id);
  });
}

export async function deleteBreakdown(user: UserRecord | null, id: string) {
  assertOwner(user);
  const b = await T.breakdowns().get(id);
  if (!b) return;
  await assertEditable(await itemRabId(b.work_item_id));
  await db.transaction('rw', [T.items(), T.breakdowns()], async () => {
    await T.breakdowns().delete(id);
    await resyncRinci(b.work_item_id);
  });
}

// ---------------------------------------------------------------------------
// Addendum (CCO) — hanya setelah LOCKED, angka kontrak awal tidak diubah
// ---------------------------------------------------------------------------
export async function createAddendum(user: UserRecord | null, rabId: string, title: string): Promise<string> {
  assertOwner(user);
  const h = await getHeaderOrThrow(rabId);
  assertMayEdit(h);
  if (h.status !== 'LOCKED' && !h.approved_at) throw new Error('Addendum hanya bisa dibuat untuk versi RAB yang disetujui.');
  const existing = await T.addendums().where('rab_id').equals(rabId).toArray();
  const next = existing.reduce((m, a) => Math.max(m, Number(a.addendum_code.replace(/\D+/g, '')) || 0), 0) + 1;
  const rec: RabAddendum = {
    id: rabUid(),
    rab_id: rabId,
    addendum_code: `ADDENDUM-${String(next).padStart(2, '0')}`,
    title: title.trim() || null,
    status: 'DRAFT',
    approved_at: null,
    created_at: nowIso(),
  };
  await T.addendums().put(rec);
  return rec.id;
}

async function assertAddendumDraft(addendumId: string) {
  const a = await T.addendums().get(addendumId);
  if (!a) throw new Error('Addendum tidak ditemukan.');
  assertMayEdit(await getHeaderOrThrow(a.rab_id));
  if (a.status === 'APPROVED') throw new Error('Addendum sudah disetujui dan terkunci.');
  return a;
}

export async function upsertAddendumItem(user: UserRecord | null, rec: Omit<RabAddendumItem, 'id'> & { id?: string }) {
  assertOwner(user);
  await assertAddendumDraft(rec.addendum_id);
  const abs = Math.abs(Number(rec.volume_delta) || 0);
  const item: RabAddendumItem = {
    ...rec,
    id: rec.id || rabUid(),
    volume_delta: rec.change_type === 'KURANG' ? -abs : abs,
    unit_price_rab: Math.max(0, Number(rec.unit_price_rab) || 0),
    unit_price_rap: Math.max(0, Number(rec.unit_price_rap) || 0),
  };
  await T.addendumItems().put(item);
  return item.id;
}

export async function deleteAddendumItem(user: UserRecord | null, id: string) {
  assertOwner(user);
  const it = await T.addendumItems().get(id);
  if (!it) return;
  await assertAddendumDraft(it.addendum_id);
  await T.addendumItems().delete(id);
}

export async function updateAddendum(user: UserRecord | null, id: string, patch: { title?: string | null; approve?: boolean }) {
  assertOwner(user);
  await assertAddendumDraft(id);
  const next: Partial<RabAddendum> = {};
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.approve) {
    const n = await T.addendumItems().where('addendum_id').equals(id).count();
    if (n === 0) throw new Error('Addendum masih kosong.');
    next.status = 'APPROVED';
    next.approved_at = nowIso();
  }
  await T.addendums().update(id, next);
}

export async function deleteAddendum(user: UserRecord | null, id: string) {
  assertOwner(user);
  await assertAddendumDraft(id);
  await db.transaction('rw', [T.addendums(), T.addendumItems()], async () => {
    const ids = (await T.addendumItems().where('addendum_id').equals(id).primaryKeys()) as string[];
    if (ids.length) await T.addendumItems().bulkDelete(ids);
    await T.addendums().delete(id);
  });
}

// ---------------------------------------------------------------------------
// Impor Excel RAB lama → pustaka harga (tanpa membuat draf proyek aktif)
// ---------------------------------------------------------------------------
export interface ImportRowInput {
  work_name: string;
  phase_name: string | null;
  unit: string;
  unit_price: number;
}

export async function saveHistoricalImport(
  user: UserRecord | null,
  meta: { rab_year: number; old_project_name: string; file_name: string | null; rab_date?: string | null },
  rows: ImportRowInput[]
): Promise<number> {
  assertOwner(user);
  const year = Math.round(Number(meta.rab_year));
  // 0 = tahunnya memang tidak tertulis di file (dari kolom Tanggal yang kosong).
  if (year !== 0 && (!year || year < 1990 || year > 2200)) throw new Error('Tahun RAB tidak valid.');
  if (!meta.old_project_name.trim()) throw new Error('Nama Proyek Lama wajib diisi.');
  const valid = rows.filter((r) => r.work_name.trim() && Number(r.unit_price) > 0);
  if (valid.length === 0) throw new Error('Tidak ada baris pekerjaan yang valid untuk disimpan.');
  const ts = nowIso();
  const imp: RabHistoricalImport = {
    id: rabUid(),
    rab_year: year,
    old_project_name: meta.old_project_name.trim(),
    file_name: meta.file_name,
    ...(meta.rab_date ? { rab_date: meta.rab_date } : {}),
    items_extracted: valid.length,
    imported_by: user?.user_id || null,
    created_at: ts,
  };
  await db.transaction('rw', [T.imports(), T.masters()], async () => {
    await T.imports().put(imp);
    await T.masters().bulkPut(
      valid.map((r) => ({
        id: rabUid(),
        work_name: r.work_name.trim(),
        normalized_name: normalizeWorkName(r.work_name),
        phase_name: r.phase_name?.trim() || null,
        unit: r.unit.trim() || 'ls',
        unit_price: Number(r.unit_price),
        source_type: 'EXCEL_IMPORT' as const,
        import_id: imp.id,
        project_id: null,
        reference_year: year,
        created_at: ts,
      }))
    );
  });
  return valid.length;
}

/** Satu file berisi beberapa RAB lama (kolom Proyek & Tanggal): tiap proyek disimpan sebagai impor sendiri. */
export async function saveHistoricalImports(user: UserRecord | null, list: { meta: Parameters<typeof saveHistoricalImport>[1]; rows: ImportRowInput[] }[]): Promise<number> {
  let n = 0;
  await db.transaction('rw', [T.imports(), T.masters()], async () => {
    for (const x of list) n += await saveHistoricalImport(user, x.meta, x.rows);
  });
  return n;
}

export async function deleteHistoricalImport(user: UserRecord | null, importId: string) {
  assertOwner(user);
  await db.transaction('rw', [T.imports(), T.masters()], async () => {
    const ids = (await T.masters().where('import_id').equals(importId).primaryKeys()) as string[];
    if (ids.length) await T.masters().bulkDelete(ids);
    await T.imports().delete(importId);
  });
}

// ---------------------------------------------------------------------------
// Aturan Saran Item (Smart Companion)
// ---------------------------------------------------------------------------
export async function upsertCompanionRule(
  user: UserRecord | null,
  rec: Pick<RabCompanionRule, 'trigger_keyword' | 'suggested_category' | 'suggested_item_name' | 'suggested_unit'> & { id?: string }
) {
  assertOwner(user);
  if (!rec.trigger_keyword.trim() || !rec.suggested_item_name.trim()) throw new Error('Kata kunci dan nama item saran wajib diisi.');
  const prev = rec.id ? await T.rules().get(rec.id) : undefined;
  await T.rules().put({
    id: rec.id || rabUid(),
    trigger_keyword: rec.trigger_keyword.trim(),
    suggested_category: rec.suggested_category,
    suggested_item_name: rec.suggested_item_name.trim(),
    suggested_unit: rec.suggested_unit?.trim() || null,
    is_system_default: prev?.is_system_default ?? false,
    created_at: prev?.created_at || nowIso(),
  });
}

export async function deleteCompanionRule(user: UserRecord | null, id: string) {
  assertOwner(user);
  await T.rules().delete(id);
}

/**
 * Tahap H: tempel saran RAB lengkap ke lembar (di bawah baris yang sudah ada).
 * Tiap bagian → baris Bagian + item. Volume yang sama dengan hitungan Ruangan/Struktur ditandai ⚡ AUTO,
 * sisanya ✎ MANUAL (dihitung sekali dari denah).
 */
export async function appendDraftSections(
  user: UserRecord | null,
  rabId: string,
  sections: { key?: string; title: string; rows: { ref?: string; explain?: string; type: RabRowType; name: string; unit: string; volume: number; price: number; priceFrom?: string | null; parts?: RabItemPart[] }[] }[]
): Promise<number> {
  assertOwner(user);
  const h = await assertEditable(rabId);
  const list = await sheetItems(rabId);
  const ts = nowIso();
  const out: RabWorkItem[] = [];
  const mk = (p: Partial<RabWorkItem>): RabWorkItem => ({
    id: rabUid(),
    rab_id: rabId,
    progress_master_id: null,
    sort_order: 0,
    work_name: '',
    block_group: null,
    volume: 1,
    unit: 'ls',
    unit_price_rab: 0,
    rap_mode: 'CEPAT',
    unit_price_rap: 0,
    highlight_status: 'PERKIRAAN',
    is_discountable: true,
    created_at: ts,
    updated_at: ts,
    ...p,
  });
  for (const s of sections) {
    if (!s.rows.length) continue;
    out.push(mk({ ...HEADING_DEFAULTS, work_name: s.title, row_type: 'BAGIAN' }));
    for (const r of s.rows) {
      if (r.type !== 'ITEM') {
        out.push(mk({ ...HEADING_DEFAULTS, work_name: r.name, row_type: r.type }));
        continue;
      }
      const a = autoVolumeFor({ work_name: r.name, unit: r.unit, detail: r.parts }, s.title, h.site);
      const mode: 'AUTO' | 'MANUAL' = a && Math.abs(a.value - r.volume) < 0.005 ? 'AUTO' : 'MANUAL';
      out.push(
        mk({
          work_name: r.name,
          unit: r.unit,
          volume: r.volume,
          unit_price_rab: r.price,
          ...oldPriceFields(r.priceFrom),
          row_type: 'ITEM',
          volume_mode: mode,
          ...(r.parts?.length ? { detail: r.parts } : {}),
          ...(r.ref ? { dwg_source_ref: r.ref, volume_formula_text: r.explain || null, previous_volume: null, is_volume_updated: false } : {}),
        })
      );
    }
  }
  await db.transaction('rw', [T.items()], async () => {
    await renumber([...list, ...out]);
  });
  return out.length;
}


/** Tambahkan pekerjaan saran yang belum ada di lembar (lihat rabMissing), di bawah Bagian yang sama. Baris & harga lama tidak disentuh. */
export async function addMissingRows(user: UserRecord | null, rabId: string, missing: MissingSection[], order: string[]): Promise<number> {
  assertOwner(user);
  const h = await assertEditable(rabId);
  const ts = nowIso();
  let list = await sheetItems(rabId);
  let added = 0;
  for (const s of missing) {
    if (!s.rows.length) continue;
    const { at, newSection } = missingAnchor(list, s.key, order);
    const near = list[at - 1];
    const base = { rab_id: rabId, sort_order: 0, rap_mode: 'CEPAT' as const, unit_price_rap: 0, is_discountable: true, created_at: ts, updated_at: ts, tab_id: near?.tab_id ?? null };
    const made = s.rows.map(({ row }): RabWorkItem => {
      const a = autoVolumeFor({ work_name: row.name, unit: row.unit, detail: row.parts }, s.title, h.site);
      return {
        ...base,
        id: rabUid(),
        progress_master_id: newSection ? null : near.progress_master_id,
        block_group: newSection ? null : near.block_group,
        work_name: row.name,
        volume: round2(row.volume),
        unit: row.unit,
        unit_price_rab: row.price || 0,
        ...oldPriceFields(row.priceFrom),
        highlight_status: 'CEK_HARGA',
        row_type: 'ITEM',
        volume_mode: a && Math.abs(a.value - row.volume) < 0.005 ? 'AUTO' : 'MANUAL',
        dwg_source_ref: row.ref!,
        volume_formula_text: row.explain || null,
        previous_volume: null,
        is_volume_updated: false,
        ...(row.parts?.length ? { detail: row.parts } : {}),
      };
    });
    const title: RabWorkItem[] = newSection
      ? [{ ...base, id: rabUid(), progress_master_id: null, block_group: null, highlight_status: 'PERKIRAAN', ...HEADING_DEFAULTS, work_name: s.title, row_type: 'BAGIAN' } as RabWorkItem]
      : [];
    list = [...list.slice(0, at), ...title, ...made, ...list.slice(at)];
    added += made.length;
  }
  if (added) await db.transaction('rw', [T.items()], async () => renumber(list));
  return added;
}

/**
 * DWG Notulen 01 T2: perbarui volume baris RAB yang berasal dari Saran RAB Lengkap setelah denah/ruangan diubah.
 * Hanya volume (+ rumus) yang diganti; harga satuan RAB/RAP yang sudah disesuaikan manual tidak disentuh.
 * Mengembalikan jumlah baris yang berubah.
 */
export async function updateRabFromDwg(
  user: UserRecord | null,
  rabId: string,
  sections: { rows: { ref?: string; name?: string; unit?: string; price?: number; explain?: string; volume: number; parts?: RabItemPart[] }[] }[]
): Promise<number> {
  assertOwner(user);
  const h = await assertEditable(rabId);
  const draft = new Map<string, { name?: string; explain?: string; volume: number; parts?: RabItemPart[] }>();
  for (const s of sections) for (const r of s.rows) if (r.ref) draft.set(r.ref, r);
  const rows = await sheetItems(rabId);
  let changed = 0;
  // Batch 22: ukuran keramik yang tidak dipakai lagi jadi 0, ukuran baru disisipkan di bawah baris keramik yang ada.
  const tiles = tileSync(rows.map((r) => r.dwg_source_ref), sections);
  // 28 Des: pagar & pintu yang berganti cara hitung (per m² ⇄ per bahan) tidak boleh terhitung dua kali.
  const gates = panelGone(rows.map((r) => r.dwg_source_ref), sections);
  const est = estimateGone(rows, sections);
  for (const it of rows) {
    if (rowTypeOf(it) !== 'ITEM' || !it.dwg_source_ref) continue;
    const d = draft.get(it.dwg_source_ref) ?? (est.has(it.dwg_source_ref) ? { explain: 'Sekarang sudah digambar di denah: dihitung di baris lain', volume: 0 } : gates.has(it.dwg_source_ref) ? { explain: 'Desain daunnya berubah: bahannya dihitung di baris lain', volume: 0 } : tiles.gone.has(it.dwg_source_ref) ? { explain: 'Tidak ada ruangan yang memakai keramik ukuran ini', volume: 0 } : undefined);
    if (!d) continue;
    // 31 Des: satuan yang diganti pemakai tetap; volume denah dikonversi ke satuan itu.
    const vol = Math.round((volumeInUnit(it, d.volume) ?? Number(it.volume)) * 100) / 100;
    const changedVol = Math.abs(vol - Number(it.volume)) >= 0.005;
    // Update 22 Des: jumlah lapis cat diganti di Ringkasan bangunan → uraian "(n lapis)" ikut.
    const wall = d.name ? syncWallName(it.work_name, d.name) : null;
    const rename = wall ?? (d.name ? syncCoats(it.work_name, d.name) : null) ?? syncSpec(it, d.parts);
    const parts = samePartsText(it.detail, d.parts) ? null : { detail: d.parts || null };
    if (parts) {
      await T.items().update(it.id, { ...parts, updated_at: nowIso() });
      if (!changedVol && !rename) changed++;
    }
    if (rename) {
      await T.items().update(it.id, { work_name: rename, updated_at: nowIso(), ...(wall ? { highlight_status: 'CEK_HARGA' as const } : {}) });
      if (!changedVol) changed++;
    }
    if (!changedVol && it.volume_formula_text === (d.explain ?? it.volume_formula_text)) continue;
    const next: Partial<RabWorkItem> = { volume_formula_text: d.explain ?? null, updated_at: nowIso() };
    if (changedVol) {
      next.previous_volume = Number(it.volume);
      next.volume = vol;
      next.is_volume_updated = true;
      const a = autoVolumeFor({ ...it, detail: d.parts }, headingContextFor(rows, it.id), h.site);
      next.volume_mode = a && Math.abs(a.value - vol) < 0.005 ? 'AUTO' : volumeModeOf(it);
      if (it.rap_mode === 'RINCI') {
        const bds = await T.breakdowns().where('work_item_id').equals(it.id).toArray();
        if (bds.length) next.unit_price_rap = rinciUnitPrice(vol, bds);
      }
      changed++;
    }
    await T.items().update(it.id, next);
  }
  // Baris baru disisipkan di bawah baris keramik sejenisnya (lantai atau dinding).
  for (const wall of [false, true]) {
    const add = tiles.add.filter((r) => isWallTileRef(r.ref) === wall);
    if (!add.length) continue;
    const cur = await sheetItems(rabId);
    const at = cur.reduce((k, r, i) => (isTileRef(r.dwg_source_ref) && isWallTileRef(r.dwg_source_ref) === wall ? i : k), -1);
    const near = cur[at];
    const ts = nowIso();
    const made = add.map((r): RabWorkItem => {
      const a = autoVolumeFor({ work_name: r.name!, unit: r.unit || 'm2' }, headingContextFor(cur, near.id), h.site);
      return {
        id: rabUid(),
        rab_id: rabId,
        progress_master_id: near.progress_master_id,
        sort_order: 0,
        work_name: r.name!,
        block_group: near.block_group,
        volume: round2(r.volume),
        unit: r.unit || 'm2',
        unit_price_rab: r.price || 0,
        rap_mode: 'CEPAT',
        unit_price_rap: 0,
        highlight_status: 'CEK_HARGA',
        is_discountable: true,
        created_at: ts,
        updated_at: ts,
        row_type: 'ITEM',
        tab_id: near.tab_id ?? null,
        volume_mode: a && Math.abs(a.value - r.volume) < 0.005 ? 'AUTO' : 'MANUAL',
        dwg_source_ref: r.ref!,
        volume_formula_text: r.explain ?? null,
        previous_volume: null,
        is_volume_updated: false,
      };
    });
    await db.transaction('rw', [T.items()], async () => renumber([...cur.slice(0, at + 1), ...made, ...cur.slice(at + 1)]));
    changed += made.length;
  }
  return changed;
}

/** Update 22 Des: kelompok baris cat dinding (per judul) yang belum didahului pengamplasan / cat alkali. */
export function missingPaintPrep(rows: RabWorkItem[]): { first: RabWorkItem; volume: number; amplas: boolean; alkali: boolean }[] {
  const out: { first: RabWorkItem; volume: number; amplas: boolean; alkali: boolean }[] = [];
  let group: RabWorkItem[] = [];
  const flush = () => {
    const items = group;
    group = [];
    const wall = items.filter((i) => paintStepOf(i.work_name) === 'CAT' && !/plafon|gypsum|dinding area|sloof|pondasi|parapet|kuda-kuda|ampig/i.test(i.work_name) && /^m(2|²)$/i.test((i.unit || '').trim()));
    // Harga "cat + alkali" jadi satu: alkali tidak ditambah lagi.
    // Baris dari denah: amplas & alkalinya masuk ke rincian barisnya lewat Update RAB.
    const need = wall.filter((i) => !/alkali|cat dasar|sealer|primer/i.test(i.work_name) && !i.detail?.length && i.dwg_source_ref !== 'CAT|pengecatan dinding');
    if (!need.length) return;
    const amplas = !items.some((i) => /amplas/i.test(i.work_name));
    const alkali = !items.some((i) => paintStepOf(i.work_name) === 'ALKALI');
    if (amplas || alkali) out.push({ first: need[0], volume: round2(need.reduce((a, i) => a + (Number(i.volume) || 0), 0)), amplas, alkali });
  };
  for (const r of rows) {
    if (rowTypeOf(r) === 'BAGIAN' || rowTypeOf(r) === 'SUB') flush();
    else if (rowTypeOf(r) === 'ITEM') group.push(r);
  }
  flush();
  return out;
}

/**
 * Update 22 Des: sisipkan "Pengamplasan dinding" & "Cat alkali dinding" tepat sebelum cat dinding di lembar yang sudah ada.
 * Volume = jumlah baris cat dinding di bawah judul yang sama. Harga sengaja 0 supaya total penawaran tidak berubah diam-diam.
 */
export async function addPaintPrep(user: UserRecord | null, rabId: string): Promise<number> {
  assertOwner(user);
  const h = await assertEditable(rabId);
  const list = await sheetItems(rabId);
  const ts = nowIso();
  const next = [...list];
  let added = 0;
  for (const g of missingPaintPrep(list)) {
    const names = [...(g.amplas ? ['Pengamplasan dinding'] : []), ...(g.alkali ? [withCoats('Cat alkali dinding', coatsOf(h.site, 'ALKALI'))] : [])];
    const heading = headingContextFor(list, g.first.id);
    const made = names.map((name): RabWorkItem => {
      const a = autoVolumeFor({ work_name: name, unit: g.first.unit }, heading, h.site);
      const auto = !!a && Math.abs(a.value - g.volume) < 0.005;
      return {
        id: rabUid(),
        rab_id: rabId,
        progress_master_id: g.first.progress_master_id,
        sort_order: 0,
        work_name: name,
        block_group: g.first.block_group,
        volume: g.volume,
        unit: g.first.unit,
        unit_price_rab: 0,
        rap_mode: 'CEPAT',
        unit_price_rap: 0,
        highlight_status: 'CEK_HARGA',
        is_discountable: true,
        created_at: ts,
        updated_at: ts,
        row_type: 'ITEM',
        tab_id: g.first.tab_id ?? null,
        volume_mode: auto ? 'AUTO' : 'MANUAL',
        ...(g.first.dwg_source_ref === 'CAT|pengecatan dinding' ? { dwg_source_ref: dwgRefOf('CAT', name), volume_formula_text: a?.explain ?? null, previous_volume: null, is_volume_updated: false } : {}),
      };
    });
    next.splice(next.findIndex((i) => i.id === g.first.id), 0, ...made);
    added += made.length;
  }
  if (added) await db.transaction('rw', [T.items()], async () => renumber(next));
  return added;
}

/** 31 Des: ringkas lembar yang sudah ada menjadi gaya RAB lama (hitungannya di rabFold.compactPlan). */
export async function compactSheet(user: UserRecord | null, rabId: string): Promise<number> {
  assertOwner(user);
  await assertEditable(rabId);
  const list = await sheetItems(rabId);
  const bds = new Set((await T.breakdowns().where('work_item_id').anyOf(list.map((i) => i.id)).toArray()).map((b) => b.work_item_id));
  const p = compactPlan(list, (id) => bds.has(id));
  if (!p.removed.length && !p.changed.length) return 0;
  const gone = new Set(p.removed.map((r) => r.id));
  const next = new Map(p.changed.map((r) => [r.id, r]));
  const ts = nowIso();
  await db.transaction('rw', [T.items(), T.breakdowns()], async () => {
    for (const r of p.changed) {
      // Mode Rinci: harga modal dihitung ulang dari rinciannya dengan volume baru.
      const own = r.rap_mode === 'RINCI' ? await T.breakdowns().where('work_item_id').equals(r.id).toArray() : [];
      next.set(r.id, { ...r, ...(own.length ? { unit_price_rap: rinciUnitPrice(Number(r.volume), own) } : {}), updated_at: ts });
    }
    await T.items().bulkDelete([...gone]);
    await renumber(list.filter((r) => !gone.has(r.id)).map((r) => next.get(r.id) || r));
  });
  return gone.size;
}

/**
 * Revisi 16 Des (B6): impor baris dari versi lain (mis. versi Disetujui) ke versi yang dibuka.
 * Baris disalin (beserta rincian/breakdown) ke akhir tab tujuan, di bawah judul "Impor dari …".
 */
export async function importItemsFrom(user: UserRecord | null, targetRabId: string, srcItemIds: string[], opts: { tabId?: string | null; heading?: string } = {}): Promise<number> {
  assertOwner(user);
  await assertEditable(targetRabId);
  if (!srcItemIds.length) return 0;
  const src = (await T.items().bulkGet(srcItemIds)).filter((x): x is RabWorkItem => Boolean(x));
  src.sort((a, b) => a.sort_order - b.sort_order);
  const list = await sheetItems(targetRabId);
  const ts = nowIso();
  const tab = opts.tabId && opts.tabId !== 'main' ? opts.tabId : null;
  const idMap = new Map(src.map((i) => [i.id, rabUid()]));
  const copies: RabWorkItem[] = src.map((i) => ({ ...i, id: idMap.get(i.id)!, rab_id: targetRabId, tab_id: tab, created_at: ts, updated_at: ts }));
  const head: RabWorkItem[] = opts.heading
    ? [{ id: rabUid(), rab_id: targetRabId, sort_order: 0, work_name: opts.heading, block_group: null, rap_mode: 'CEPAT', is_discountable: false, created_at: ts, updated_at: ts, ...HEADING_DEFAULTS, row_type: 'SUB', tab_id: tab } as RabWorkItem]
    : [];
  const bds = await T.breakdowns().where('work_item_id').anyOf(src.map((i) => i.id)).toArray();
  await db.transaction('rw', [T.items(), T.breakdowns()], async () => {
    await renumber([...list, ...head, ...copies]);
    if (bds.length) await T.breakdowns().bulkPut(bds.map((b) => ({ ...b, id: rabUid(), work_item_id: idMap.get(b.work_item_id)!, created_at: ts })));
  });
  return copies.length;
}
