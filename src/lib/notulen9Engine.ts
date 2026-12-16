/**
 * Notulen 9 — Detail Barang per ID, tracing riwayat mutasi, Super Delete per unit & Master Material,
 * Master Barang (deteksi duplikat + Merge) dan Master Skala Satuan.
 * Semua perubahan memakai Dexie (offline-first) sehingga ikut sinkron lewat sync_records.
 */
import { storedQtyLabel } from './supplierUnitInput';
import { isOwnerLike } from '@/lib/roles';
import { db } from './dexieDb';
import { buildAssetSkuId, normalizeText } from './categoryEngine';
import { isOnlineMode } from './supabaseClient';
import { cleanUnitList, isManualScale, materialFieldsFromScale } from './unitScales';
import { verifyOwnerPasswordOnline } from './onlineAuth';
import { ENTRY_SOURCE_LABEL } from './entrySource';
import { buildImportInfo, markEditedAfterImport, type ImportSourceMeta } from './importInfo';
import { canEditOpnameQty, getOpnameQtyEditNotes } from './opnameQtyEdit';
import {
  assertRole,
  formatPcsBreakdown,
  formatRupiah,
  formatShortDate,
  getActiveUser,
  getBaseUnitLabel,
  getBatchRoute,
  getMaterialTrxRoute,
  getProjectName,
  getUnitConditionLabel,
  getUserName,
  isTransitLocation,
  isWarehouseLocation,
  MATERIAL_TRX_LABEL,
  normalizeLocation,
  resolveCategory,
  saveMaterialRecord,
  saveTaskMaster,
  saveWorkProgressMaster,
  verifyOwnerPassword,
} from './inventoryEngine';
import type {
  DurationUnit,
  AppDatabaseSnapshot,
  AssetMovement,
  AssetMovementType,
  AssetRecord,
  AssetUnit,
  MasterUnitScale,
  MaterialRecord,
  MaterialTransaction,
  UnitScaleScope,
} from '@/types/database';

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

async function assertOwnerConfirmation(snapshot: AppDatabaseSnapshot, actionLabel: string, ownerPassword?: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], actionLabel);
  if (isOwnerLike(user!.role)) return user!;
  const ok = isOnlineMode()
    ? await verifyOwnerPasswordOnline(ownerPassword || '')
    : verifyOwnerPassword(snapshot, ownerPassword || '');
  if (!ok) throw new Error('Konfirmasi OWNER gagal: password OWNER salah atau belum dibuat.');
  return user!;
}

// ============================================================================
// LABEL & STATUS
// ============================================================================

export const ASSET_MOVEMENT_LABEL: Record<AssetMovementType, string> = {
  KELUAR_PROYEK: 'Kirim ke Proyek',
  KEMBALI_GUDANG: 'Kembali ke Gudang',
  TRANSFER_PROYEK: 'Transfer Antar Proyek',
  MASUK_SERVIS: 'Masuk Servis',
  SELESAI_SERVIS: 'Selesai Servis',
  HAPUS_ASET: 'Dibuang / Hilang',
  MASUK_SUPPLIER: 'Masuk Suplier',
  TRANSFER_GUDANG: 'Transfer Antar Gudang',
};

/** Status tampilan unit: Recycle Bin › Dibuang/Hilang › Rusak/Menunggu ACC › Dalam Perjalanan › Baru Tiba › Di Proyek › Sehat. */
export function getUnitDisplayStatus(unit: AssetUnit): string {
  if (unit.is_archived) return 'Recycle Bin';
  if (unit.condition_status === 'Dibuang' || unit.condition_status === 'Hilang') return unit.condition_status;
  if (unit.condition_status === 'Rusak') return getUnitConditionLabel(unit);
  if (isTransitLocation(unit.current_location)) return 'Dalam Perjalanan';
  if (unit.arrival_status === 'Baru Tiba') return 'Baru Tiba';
  if (!isWarehouseLocation(unit.current_location)) return 'Di Proyek';
  return 'Sehat';
}

/** Kelas badge sesuai Dsg.Sys-30.11.26 (shade -50 / teks -700, dibalik otomatis di Mode Malam). */
export function statusBadgeClass(status: string): string {
  switch (status) {
    case 'Rusak':
    case 'Hilang':
    case 'Selisih':
      return 'bg-red-50 text-red-700';
    case 'Dibuang':
    case 'Recycle Bin':
      return 'bg-slate-100 text-slate-700';
    case 'Menunggu ACC Servis':
    case 'Servis':
    case 'Dalam Perjalanan':
    case 'Menunggu Cross-Check':
    case 'Stok Menipis':
      return 'bg-amber-50 text-amber-700';
    case 'Baru Tiba':
      return 'bg-blue-50 text-blue-700';
    case 'Di Proyek':
      return 'bg-violet-50 text-violet-700';
    default:
      return 'bg-emerald-50 text-emerald-700';
  }
}

/** Lokasi saat ini yang mudah dibaca: "Gudang Utama · Rak A" / nama proyek / "Dalam Perjalanan → Proyek X". */
export function describeUnitLocation(unit: AssetUnit): string {
  if (isTransitLocation(unit.current_location)) {
    return `Dalam Perjalanan${unit.transit_destination ? ` → ${unit.transit_destination}` : ''}`;
  }
  const loc = normalizeLocation(unit.current_location);
  return unit.position_detail ? `${loc} · ${unit.position_detail}` : loc;
}

// ============================================================================
// DETAIL BARANG PER ID (/detail-barang/[id])
// ============================================================================

/**
 * Update 3 Des 2026: card sorotan di atas tiap riwayat.
 * OPNAME → task + stok sebelum → sesudah + sisa · SUPPLIER → nama suplier + total harga
 * CARRIER → sopir / pembawa · STATUS → status sebelum → sesudah.
 */
export interface TimelineHighlight {
  kind: 'OPNAME' | 'SUPPLIER' | 'CARRIER' | 'STATUS';
  rows: { label: string; value: string; tone?: 'up' | 'down' }[];
}

export interface ItemTimelineEntry {
  key: string;
  at: string;
  title: string;
  from: string | null;
  to: string | null;
  note: string | null;
  batchId: string | null;
  carrier: string | null;
  highlight?: TimelineHighlight | null;
  /** Kalimat pemakaian opname proyek ("4 Batang telah digunakan untuk ..."). */
  usageNote?: string | null;
  /** Update 3 Des 2026 18:30: entri opname memakai layout khusus (fase, task, kalimat pemakaian, Mutasi, Sisa Stok). */
  opname?: OpnameEntryInfo | null;
  /** Update 3 Des 2026 22:44: jumlah mutasi terpisah dari judul (merah = berkurang, hijau = bertambah). */
  qty?: { text: string; tone: 'up' | 'down' | null } | null;
  /** Update 3 Des 2026 22:44: kotak harga (sumber pembelian + harga satuan · total). Hanya untuk entri yang punya harga. */
  price?: { source: string; unitPrice: string; total: string } | null;
}

export interface OpnameEntryInfo {
  phase: string; // "Fase 2 · Struktur" atau "Input Manual"
  task: string | null;
  usageNote: string | null;
  mutation: string | null; // "10 Batang → 9 Batang"
  remain: string | null; // sisa stok sesudah opname
  /** Update 10 Des 2026: id transaksi (untuk Edit Nama Task) + jejak perubahan nama. */
  trxId?: string;
  canRenameTask?: boolean;
  renamedNote?: string | null;
  /** Update 16 Des 2026: Edit Jumlah opname (opname terakhir di lokasi itu) + jejak edit dengan TTD. */
  canEditQty?: boolean;
  qtyEdits?: { text: string; reason: string; signature: string; approver: string }[];
}

/** Fase proyek asal task opname, atau "Input Manual" (task diketik manual / opname gudang). */
export function getOpnamePhaseLabel(snapshot: AppDatabaseSnapshot, t: MaterialTransaction): string {
  if (t.task_checklist_id) {
    const cl = snapshot.project_task_checklists.find((c) => c.checklist_id === t.task_checklist_id);
    const inst = cl ? snapshot.project_progress_instances.find((i) => i.instance_id === cl.instance_id) : undefined;
    if (inst) return `Fase ${inst.sequence_order} · ${inst.progress_name}`;
  }
  return 'Input Manual';
}

export function getOpnameEntryInfo(snapshot: AppDatabaseSnapshot, mat: MaterialRecord, t: MaterialTransaction): OpnameEntryInfo {
  const ba = getOpnameBeforeAfter(t);
  return {
    phase: getOpnamePhaseLabel(snapshot, t),
    task: t.task_name || null,
    usageNote: t.usage_note || null,
    mutation: ba ? `${formatPcsBreakdown(mat, ba.before)} → ${formatPcsBreakdown(mat, ba.after)}` : null,
    remain: ba ? formatPcsBreakdown(mat, ba.after) : null,
    trxId: t.trx_id,
    canRenameTask: t.trx_type === 'OPNAME_PROYEK',
    renamedNote: t.task_renamed_from
      ? `Nama task diubah dari "${t.task_renamed_from}"${t.task_renamed_by ? ` oleh ${getUserName(snapshot, t.task_renamed_by)}` : ''}${
          t.task_renamed_at ? `, ${formatShortDate(t.task_renamed_at)}` : ''
        }`
      : null,
    canEditQty: canEditOpnameQty(snapshot, t),
    qtyEdits: getOpnameQtyEditNotes(snapshot, mat, t),
  };
}

/** Stok sebelum & sesudah opname: dari field baru, atau dibaca dari catatan lama "10 -> 6". */
export function getOpnameBeforeAfter(t: MaterialTransaction): { before: number; after: number } | null {
  if (t.qty_before != null && t.qty_after != null) return { before: Number(t.qty_before), after: Number(t.qty_after) };
  const m = /(-?\d+(?:[.,]\d+)?)\s*->\s*(-?\d+(?:[.,]\d+)?)/.exec(t.notes || '');
  if (!m) return null;
  const before = Number(m[1].replace(',', '.'));
  const after = Number(m[2].replace(',', '.'));
  return Number.isFinite(before) && Number.isFinite(after) ? { before, after } : null;
}

/** Jumlah bertanda: transaksi yang menambah / mengurangi stok total (Masuk Suplier, Opname). Perpindahan = tanpa tanda. */
export function getMaterialTrxSignedQty(t: MaterialTransaction): { qty: number; sign: '+' | '-' | '' } {
  const raw = Number(t.qty_sent ?? t.quantity ?? 0);
  const qty = Math.abs(raw);
  if (t.trx_type === 'MASUK_SUPPLIER') return { qty, sign: '+' };
  if (t.trx_type === 'OPNAME_PROYEK' || t.trx_type === 'PENYESUAIAN_OPNAME') {
    const q = Number(t.quantity || 0);
    return { qty: Math.abs(q), sign: q < 0 ? '-' : q > 0 ? '+' : '' };
  }
  return { qty, sign: '' };
}

/** Teks opname bersih tanpa awalan "Opname X · Task Y: a -> b" (sudah tampil di card sorotan). */
function cleanOpnameNote(notes: string | null): string | null {
  if (!notes) return null;
  const rest = notes.replace(/^.*?-?\d+(?:[.,]\d+)?\s*->\s*-?\d+(?:[.,]\d+)?\s*(·\s*)?/, '').trim();
  return rest || null;
}

/** Card sorotan untuk satu transaksi material. */
export function getMaterialTrxHighlight(snapshot: AppDatabaseSnapshot, mat: MaterialRecord, t: MaterialTransaction): TimelineHighlight | null {
  const batch = t.batch_id ? snapshot.surat_jalan_batches.find((b) => b.batch_id === t.batch_id) : undefined;
  if (t.trx_type === 'OPNAME_PROYEK' || t.trx_type === 'PENYESUAIAN_OPNAME') {
    const rows: TimelineHighlight['rows'] = [];
    if (t.task_name) rows.push({ label: 'Task', value: t.task_name });
    const ba = getOpnameBeforeAfter(t);
    if (ba) {
      rows.push({
        label: 'Stok sebelum → sesudah',
        value: `${formatPcsBreakdown(mat, ba.before)} → ${formatPcsBreakdown(mat, ba.after)}`,
        tone: ba.after < ba.before ? 'down' : ba.after > ba.before ? 'up' : undefined,
      });
      rows.push({ label: 'Sisa stok', value: formatPcsBreakdown(mat, ba.after) });
    }
    return rows.length ? { kind: 'OPNAME', rows } : null;
  }
  if (t.trx_type === 'MASUK_SUPPLIER') {
    const st = snapshot.material_stocks.find((x) => x.stock_id === t.stock_id);
    const supplier = st?.supplier_name || batch?.handed_by || '-';
    const qty = Math.abs(Number(t.qty_sent ?? t.quantity ?? 0));
    const total = Math.round(Number(t.unit_price || 0) * qty);
    const rows: TimelineHighlight['rows'] = [{ label: 'Suplier', value: supplier }];
    rows.push({ label: 'Total harga', value: total > 0 ? formatRupiah(total) : '-' });
    return { kind: 'SUPPLIER', rows };
  }
  if (batch?.received_by) return { kind: 'CARRIER', rows: [{ label: 'Sopir / Pembawa', value: batch.received_by }] };
  return null;
}


export type DetailTarget =
  | { kind: 'ASET'; unit: AssetUnit; sku: AssetRecord | null }
  | { kind: 'MATERIAL'; material: MaterialRecord };

export function resolveDetailTarget(snapshot: AppDatabaseSnapshot, rawId: string): DetailTarget | null {
  const id = decodeURIComponent(rawId || '').trim();
  if (!id) return null;
  const unit = snapshot.asset_units.find((u) => u.unit_id === id) || snapshot.asset_units.find((u) => u.unit_id.toLowerCase() === id.toLowerCase());
  if (unit) return { kind: 'ASET', unit, sku: snapshot.assets.find((a) => a.asset_id === unit.asset_id) || null };
  const mat = snapshot.materials.find((m) => m.material_id === id) || snapshot.materials.find((m) => m.material_id.toLowerCase() === id.toLowerCase());
  if (mat) return { kind: 'MATERIAL', material: mat };
  return null;
}

export function detailHref(id: string): string {
  return `/detail-barang/${encodeURIComponent(id)}`;
}

/** Riwayat mutasi & perubahan status satu unit aset (terbaru di atas). */
export function getUnitTimeline(snapshot: AppDatabaseSnapshot, unit: AssetUnit): ItemTimelineEntry[] {
  const out: ItemTimelineEntry[] = [];
  for (const m of snapshot.asset_movements) {
    if (m.unit_id !== unit.unit_id) continue;
    const cc =
      m.crosscheck_status === 'MENUNGGU_CROSSCHECK'
        ? 'Menunggu Cross-Check'
        : m.crosscheck_status === 'SELISIH'
        ? 'Cross-Check: Selisih'
        : m.crosscheck_status === 'SESUAI'
        ? 'Cross-Check: Sesuai'
        : null;
    out.push({
      key: `mv:${m.movement_id}`,
      at: m.created_at,
      title: ASSET_MOVEMENT_LABEL[m.movement_type] || m.movement_type,
      from: m.from_location || null,
      to: m.to_location || null,
      note: [cc, m.notes].filter(Boolean).join(' · ') || null,
      batchId: m.batch_id,
      carrier: m.received_by || null,
      highlight: getAssetMovementHighlight(unit, m),
      price:
        m.movement_type === 'MASUK_SUPPLIER' && unit.purchase_price > 0
          ? {
              source: (unit.supplier_name || '').trim() || (unit.entry_source ? ENTRY_SOURCE_LABEL[unit.entry_source] : 'Suplier'),
              unitPrice: `${formatRupiah(unit.purchase_price)} / unit`,
              total: formatRupiah(unit.purchase_price),
            }
          : null,
    });
  }
  for (const r of snapshot.asset_disposal_requests) {
    if (r.unit_id !== unit.unit_id) continue;
    out.push({
      key: `dp:${r.request_id}`,
      at: r.reviewed_at || r.created_at,
      title: `Pengajuan ${r.requested_status}${r.approval_status === 'APPROVED' ? ' (disetujui)' : r.approval_status === 'REJECTED' ? ' (ditolak)' : ' (menunggu)'}`,
      from: null,
      to: null,
      note: r.reason || null,
      batchId: null,
      carrier: getUserName(snapshot, r.requested_by),
      highlight:
        r.approval_status === 'APPROVED'
          ? { kind: 'STATUS', rows: [{ label: 'Status', value: `Aktif → ${r.requested_status}`, tone: 'down' }] }
          : null,
    });
  }
  for (const r of snapshot.asset_repairs || []) {
    if (r.unit_id !== unit.unit_id) continue;
    out.push({
      key: `rp:${r.repair_id}`,
      at: r.approved_at || r.created_at,
      title:
        r.approval_status === 'MENUNGGU_ACC_OWNER'
          ? 'Servis diajukan (menunggu ACC Owner)'
          : r.approval_status === 'REJECTED'
          ? 'Servis ditolak Owner'
          : 'Servis selesai (unit Sehat)',
      from: null,
      to: r.repair_place || null,
      note: r.notes || null,
      batchId: null,
      carrier: getUserName(snapshot, r.submitted_by || r.repaired_by),
      highlight:
        r.approval_status === 'MENUNGGU_ACC_OWNER' || r.approval_status === 'REJECTED'
          ? null
          : { kind: 'STATUS', rows: [{ label: 'Status', value: 'Rusak → Sehat', tone: 'up' }] },
    });
  }
  // Update 2 Des 2026: perubahan status barang di Unit Set
  (unit.set_item_log || []).forEach((l, i) => {
    out.push({
      key: `set:${i}:${l.at}`,
      at: l.at,
      title: l.from === l.to ? `Unit Set: ${l.label}` : `Unit Set: ${l.label} → ${l.to}`,
      from: null,
      to: null,
      note: null,
      batchId: null,
      carrier: getUserName(snapshot, l.by),
      highlight:
        l.from === l.to
          ? null
          : { kind: 'STATUS', rows: [{ label: `Status ${l.label}`, value: `${l.from} → ${l.to}`, tone: l.to === 'Sehat' ? 'up' : 'down' }] },
    });
  });
  // Update 2 Des 2026 21:19: Edit Harga & Edit Spesifikasi (key 'set:' agar tidak dipakai sebagai info Pembawa)
  (unit.price_log || []).forEach((l, i) => {
    out.push({
      key: `set:price:${i}:${l.at}`,
      at: l.at,
      title: l.from_price > 0 ? 'Edit Harga' : 'Input Harga Awal Beli',
      from: null,
      to: null,
      note: `${l.from_price > 0 ? `${formatRupiah(l.from_price)} → ` : ''}${formatRupiah(l.to_price)}`,
      batchId: null,
      carrier: getUserName(snapshot, l.by),
    });
  });
  (unit.spec_log || []).forEach((l, i) => {
    out.push({
      key: `set:spec:${i}:${l.at}`,
      at: l.at,
      title: 'Edit Spesifikasi / Ukuran',
      from: null,
      to: null,
      note: `${l.from_size || '-'} → ${l.to_size} · SKU ${l.from_sku} → ${l.to_sku}`,
      batchId: null,
      carrier: getUserName(snapshot, l.by),
    });
  });
  if (unit.is_archived && unit.archived_at) {
    out.push({
      key: 'archived',
      at: unit.archived_at,
      title: 'Super Delete → Recycle Bin',
      from: null,
      to: null,
      note: `Status terakhir: ${unit.condition_status}`,
      batchId: null,
      carrier: null,
    });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** Card sorotan untuk satu perpindahan unit aset. */
function getAssetMovementHighlight(unit: AssetUnit, m: AssetMovement): TimelineHighlight | null {
  if (m.movement_type === 'MASUK_SUPPLIER') {
    return {
      kind: 'SUPPLIER',
      rows: [
        { label: 'Suplier', value: unit.supplier_name || m.handed_by || '-' },
        { label: 'Total harga', value: unit.purchase_price > 0 ? formatRupiah(unit.purchase_price) : '-' },
      ],
    };
  }
  if (m.movement_type === 'MASUK_SERVIS') return { kind: 'STATUS', rows: [{ label: 'Status', value: 'Rusak → Servis', tone: 'down' }] };
  if (m.movement_type === 'SELESAI_SERVIS') return { kind: 'STATUS', rows: [{ label: 'Status', value: 'Servis → Sehat', tone: 'up' }] };
  if (m.movement_type === 'HAPUS_ASET') {
    const to = /hilang/i.test(m.notes || '') ? 'Hilang' : 'Dibuang';
    return { kind: 'STATUS', rows: [{ label: 'Status', value: `Aktif → ${to}`, tone: 'down' }] };
  }
  if (m.received_by) return { kind: 'CARRIER', rows: [{ label: 'Sopir / Pembawa', value: m.received_by }] };
  return null;
}

/** Riwayat transaksi satu material (semua batch, terbaru di atas). */
export function getMaterialTimeline(snapshot: AppDatabaseSnapshot, mat: MaterialRecord): ItemTimelineEntry[] {
  const out: ItemTimelineEntry[] = snapshot.material_transactions
    .filter((t) => t.material_id === mat.material_id)
    .map((t) => {
      const route = getMaterialTrxRoute(snapshot, t);
      const batch = t.batch_id ? snapshot.surat_jalan_batches.find((b) => b.batch_id === t.batch_id) : undefined;
      const { qty, sign } = getMaterialTrxSignedQty(t);
      const isOpname = t.trx_type === 'OPNAME_PROYEK' || t.trx_type === 'PENYESUAIAN_OPNAME';
      return {
        key: `trx:${t.trx_id}`,
        at: t.created_at,
        // Update 3 Des 2026: tanda +/− untuk penambahan / pengurangan jumlah ("Opname Proyek · -1 Batang")
        // Update 3 Des 2026 22:44: judul = jenis mutasi saja, jumlah bertanda tampil terpisah (merah/hijau)
        title: MATERIAL_TRX_LABEL[t.trx_type] || t.trx_type,
        // Update 10 Des 2026: Masuk Suplier tampil sesuai satuan nota ("+10 Kubik (832 Biji)" / "+5 Pack (0,5 Box)")
        qty: {
          text: `${sign}${(t.trx_type === 'MASUK_SUPPLIER' && storedQtyLabel(mat, t, qty)) || formatPcsBreakdown(mat, qty)}`,
          tone: sign === '-' ? 'down' : sign === '+' ? 'up' : null,
        },
        price: getMaterialTrxPrice(snapshot, mat, t, qty),
        from: route.from,
        to: route.to,
        note: isOpname ? cleanOpnameNote(t.notes) : t.notes || null,
        batchId: t.batch_id,
        carrier: batch?.received_by || getUserName(snapshot, t.pic_user_id) || null,
        highlight: isOpname ? null : getMaterialTrxHighlight(snapshot, mat, t),
        usageNote: isOpname ? null : t.usage_note || null,
        opname: isOpname ? getOpnameEntryInfo(snapshot, mat, t) : null,
      };
    });
  if (mat.is_archived && mat.archived_at) {
    out.push({ key: 'archived', at: mat.archived_at, title: 'Super Delete → Recycle Bin', from: null, to: null, note: 'Stok 0', batchId: null, carrier: null });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** Update 3 Des 2026 22:44: kotak harga riwayat material (hanya Masuk Suplier / Stok Awal yang punya harga). */
function getMaterialTrxPrice(snapshot: AppDatabaseSnapshot, mat: MaterialRecord, t: MaterialTransaction, qty: number): ItemTimelineEntry['price'] {
  if (t.trx_type !== 'MASUK_SUPPLIER') return null;
  const unitPrice = Number(t.unit_price || 0);
  if (!(unitPrice > 0)) return null;
  const st = snapshot.material_stocks.find((x) => x.stock_id === t.stock_id);
  const batch = t.batch_id ? snapshot.surat_jalan_batches.find((b) => b.batch_id === t.batch_id) : undefined;
  const store = (st?.supplier_name || batch?.origin_location || '').trim();
  const src = st?.entry_source || batch?.entry_source || null;
  return {
    source: store || (src ? ENTRY_SOURCE_LABEL[src] : 'Suplier'),
    unitPrice:
      Number(t.l1_qty || 0) > 0 && typeof st?.purchase_price === 'number'
        ? `${formatRupiah(st.purchase_price)} / ${mat.purchase_unit} · ${formatRupiah(unitPrice)} / ${getBaseUnitLabel(mat)}`
        : `${formatRupiah(unitPrice)} / ${getBaseUnitLabel(mat)}`,
    total: formatRupiah(Math.round(unitPrice * qty)),
  };
}

/** Pembawa terakhir + status mutasi terakhir untuk header card riwayat. */
export function getLastCarrierInfo(snapshot: AppDatabaseSnapshot, timeline: ItemTimelineEntry[], fallbackCarrier: string | null) {
  // Perubahan status isi Unit Set bukan perpindahan barang: tidak dipakai untuk info Pembawa.
  const last = timeline.find((t) => !t.key.startsWith('set:') && (t.carrier || t.title));
  return {
    carrier: last?.carrier || fallbackCarrier || '-',
    status: last?.title || 'Belum ada mutasi',
  };
}

/** Stok material per lokasi (gudang & proyek) untuk halaman detail. */
export function getMaterialLocationSummary(snapshot: AppDatabaseSnapshot, mat: MaterialRecord) {
  const map = new Map<string, { qty: number; transit: number; position: string | null }>();
  for (const st of snapshot.material_stocks) {
    if (st.material_id !== mat.material_id) continue;
    const loc = normalizeLocation(st.location_name);
    const cur = map.get(loc) || { qty: 0, transit: 0, position: null };
    cur.qty += Number(st.qty_available || 0);
    cur.transit += Number(st.qty_in_transit || 0);
    if (!cur.position && st.position_detail && Number(st.qty_available || 0) > 0) cur.position = st.position_detail;
    map.set(loc, cur);
  }
  return Array.from(map.entries())
    .map(([location, v]) => ({ location, ...v }))
    .filter((x) => x.qty > 0 || x.transit > 0)
    .sort((a, b) => b.qty - a.qty);
}

export function getMaterialTotalStock(snapshot: AppDatabaseSnapshot, materialId: string): number {
  return snapshot.material_stocks
    .filter((s) => s.material_id === materialId)
    .reduce((sum, s) => sum + Number(s.qty_available || 0) + Number(s.qty_in_transit || 0), 0);
}

// ============================================================================
// SUPER DELETE PER UNIT ASET (Hilang / Dibuang) & MASTER MATERIAL STOK 0 → RECYCLE BIN
// ============================================================================

export function canSuperDeleteUnit(unit: AssetUnit): boolean {
  return !unit.is_archived && (unit.condition_status === 'Hilang' || unit.condition_status === 'Dibuang');
}

export async function superDeleteAssetUnit(snapshot: AppDatabaseSnapshot, unitId: string, ownerPassword?: string) {
  await assertOwnerConfirmation(snapshot, 'Super Delete Unit Aset', ownerPassword);
  const unit = snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit) throw new Error('Unit tidak ditemukan.');
  if (!canSuperDeleteUnit(unit)) throw new Error('Super Delete hanya untuk unit berstatus Hilang atau Dibuang.');
  await db.asset_units.update(unitId, { is_archived: true, archived_at: new Date().toISOString() });
}

export async function restoreArchivedUnit(snapshot: AppDatabaseSnapshot, unitId: string) {
  assertRole(getActiveUser(snapshot), ['OWNER'], 'Pulihkan Unit dari Recycle Bin');
  await db.asset_units.update(unitId, { is_archived: false, archived_at: null });
}

export function canSuperDeleteMaterial(snapshot: AppDatabaseSnapshot, mat: MaterialRecord): boolean {
  return !mat.is_archived && getMaterialTotalStock(snapshot, mat.material_id) <= 0;
}

export async function superDeleteMaterial(snapshot: AppDatabaseSnapshot, materialId: string, ownerPassword?: string) {
  await assertOwnerConfirmation(snapshot, 'Super Delete Master Material', ownerPassword);
  const mat = snapshot.materials.find((m) => m.material_id === materialId);
  if (!mat) throw new Error('Material tidak ditemukan.');
  if (!canSuperDeleteMaterial(snapshot, mat)) throw new Error('Super Delete hanya untuk material dengan stok 0.');
  await db.materials.update(materialId, { is_archived: true, archived_at: new Date().toISOString() });
}

export async function restoreArchivedMaterial(snapshot: AppDatabaseSnapshot, materialId: string) {
  assertRole(getActiveUser(snapshot), ['OWNER'], 'Pulihkan Material dari Recycle Bin');
  await db.materials.update(materialId, { is_archived: false, archived_at: null });
}

// ============================================================================
// MASTER SKALA SATUAN (CRUD)
// ============================================================================

export async function saveUnitScale(
  snapshot: AppDatabaseSnapshot,
  payload: Omit<MasterUnitScale, 'scale_id' | 'created_at'> & { scale_id?: string }
): Promise<MasterUnitScale> {
  // Notulen 10: skala "Manual" = daftar satuan bebas (custom_units), tanpa konversi berjenjang
  const manualTarget = payload.scale_id ? snapshot.master_unit_scales.find((s) => s.scale_id === payload.scale_id) : undefined;
  if (manualTarget && isManualScale(manualTarget)) {
    assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Kelola Master Skala Satuan');
    const units = cleanUnitList(payload.custom_units || []);
    if (units.length === 0) throw new Error('Isi minimal 1 satuan untuk skala Manual.');
    const rec: MasterUnitScale = {
      ...manualTarget,
      scale_name: manualTarget.scale_name,
      item_scope: 'MATERIAL',
      level_1_unit: 'Manual',
      level_2_unit: null,
      default_l1_to_l2: null,
      level_3_unit: null,
      default_l2_to_l3: null,
      notes: payload.notes?.trim() || null,
      custom_units: units,
    };
    await db.master_unit_scales.put(rec);
    return rec;
  }
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Kelola Master Skala Satuan');
  const name = payload.scale_name.trim();
  if (!name) throw new Error('Nama skala wajib diisi.');
  if (!payload.level_1_unit.trim()) throw new Error('Satuan tingkat 1 wajib diisi.');
  const dup = snapshot.master_unit_scales.find(
    (s) => normalizeText(s.scale_name) === normalizeText(name) && s.scale_id !== payload.scale_id
  );
  if (dup) throw new Error(`Nama skala "${name}" sudah ada.`);
  const l2 = payload.level_2_unit?.trim() || null;
  const l3 = l2 ? payload.level_3_unit?.trim() || null : null;
  const num = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(Number(n)) || Number(n) <= 0 ? null : Number(n));
  const existing = payload.scale_id ? snapshot.master_unit_scales.find((s) => s.scale_id === payload.scale_id) : undefined;
  const rec: MasterUnitScale = {
    scale_id: payload.scale_id || uuid(),
    scale_name: name,
    item_scope: payload.item_scope,
    level_1_unit: payload.level_1_unit.trim(),
    level_2_unit: l2,
    default_l1_to_l2: l2 ? num(payload.default_l1_to_l2) : null,
    level_3_unit: l3,
    default_l2_to_l3: l3 ? num(payload.default_l2_to_l3) : null,
    notes: payload.notes?.trim() || null,
    created_at: existing?.created_at || new Date().toISOString(),
    custom_units: existing?.custom_units ?? null,
    uncertain_conversion: Boolean(payload.uncertain_conversion),
  };
  if (rec.uncertain_conversion && (!rec.level_2_unit || rec.level_3_unit)) {
    throw new Error('"Konversi tidak pasti" hanya untuk skala 2 tingkat (misal Kubik → Biji).');
  }
  if (rec.level_2_unit && !rec.default_l1_to_l2) throw new Error(`Isi konversi 1 ${rec.level_1_unit} = ? ${rec.level_2_unit}.`);
  if (rec.level_3_unit && !rec.default_l2_to_l3) throw new Error(`Isi konversi 1 ${rec.level_2_unit} = ? ${rec.level_3_unit}.`);
  await db.transaction('rw', [db.master_unit_scales, db.materials], async () => {
    await db.master_unit_scales.put(rec);
    // Update 10 Des 2026: tanda "konversi tidak pasti" ikut ke material yang memakai skala ini
    // (hanya material yang stoknya sudah dihitung di satuan tingkat 2; sisanya lewat alat Ubah Stok ke Satuan Terkecil).
    if (rec.item_scope === 'MATERIAL' && Boolean(existing?.uncertain_conversion) !== rec.uncertain_conversion) {
      const now = new Date().toISOString();
      for (const m of snapshot.materials.filter((x) => x.unit_scale_id === rec.scale_id)) {
        const inBase = Boolean(m.level_2_unit) && Number(m.packs_per_box || 1) > 1;
        if (rec.uncertain_conversion && !inBase) continue;
        if (Boolean(m.uncertain_conversion) === rec.uncertain_conversion) continue;
        await db.materials.update(m.material_id, { uncertain_conversion: rec.uncertain_conversion, updated_at: now });
      }
    }
  });
  return rec;
}

export async function deleteUnitScale(snapshot: AppDatabaseSnapshot, scaleId: string) {
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Hapus Master Skala Satuan');
  const target = snapshot.master_unit_scales.find((s) => s.scale_id === scaleId);
  if (isManualScale(target)) throw new Error('Skala Manual dipakai form Material dan tidak bisa dihapus. Edit daftar satuannya saja.');
  // Barang yang sudah memakai skala ini menyimpan salinan satuannya sendiri, jadi aman dihapus.
  await db.master_unit_scales.delete(scaleId);
}

/** Skala berjenjang untuk dropdown form (skala "Manual" tidak ikut: ia adalah pilihan "Manual" itu sendiri). */
export function getScalesForScope(snapshot: AppDatabaseSnapshot, scope: UnitScaleScope): MasterUnitScale[] {
  return (snapshot.master_unit_scales || []).filter((s) => s.item_scope === scope && !isManualScale(s));
}

// ============================================================================
// MASTER BARANG: DETEKSI DUPLIKAT & MERGE
// ============================================================================

export interface DuplicateGroup<T> {
  key: string;
  name: string;
  size: string;
  items: T[];
}

function dupKey(name: string, size: string) {
  return `${normalizeText(name)}|${normalizeText(size || '-')}`;
}

export function findAssetDuplicateGroups(snapshot: AppDatabaseSnapshot): DuplicateGroup<AssetRecord>[] {
  const map = new Map<string, AssetRecord[]>();
  for (const a of snapshot.assets) {
    if (a.is_archived) continue;
    const k = dupKey(a.asset_name, a.size);
    map.set(k, [...(map.get(k) || []), a]);
  }
  return Array.from(map.entries())
    .filter(([, items]) => items.length > 1)
    .map(([key, items]) => ({ key, name: items[0].asset_name, size: items[0].size, items }));
}

export function findMaterialDuplicateGroups(snapshot: AppDatabaseSnapshot): DuplicateGroup<MaterialRecord>[] {
  const map = new Map<string, MaterialRecord[]>();
  for (const m of snapshot.materials) {
    if (m.is_archived) continue;
    // Material beda Kode Pabrik / Motif (misal keramik KIH097 vs KIH098) memang barang berbeda → bukan duplikat
    const k = `${dupKey(m.material_name, m.size)}|${normalizeText(m.factory_code || '')}`;
    map.set(k, [...(map.get(k) || []), m]);
  }
  return Array.from(map.entries())
    .filter(([, items]) => items.length > 1)
    .map(([key, items]) => ({ key, name: items[0].material_name, size: items[0].size, items }));
}

/** Gabungkan SKU aset ganda: semua unit & riwayat pindah ke SKU yang dipertahankan, SKU lain masuk Recycle Bin. */
export async function mergeAssetSkus(snapshot: AppDatabaseSnapshot, keepId: string, mergeIds: string[]) {
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Merge Master Barang Aset');
  const keep = snapshot.assets.find((a) => a.asset_id === keepId);
  if (!keep) throw new Error('Data yang dipertahankan tidak ditemukan.');
  const others = mergeIds.filter((id) => id !== keepId);
  if (others.length === 0) throw new Error('Pilih minimal 1 data lain untuk digabung.');
  const now = new Date().toISOString();
  const set = new Set(others);
  let movedUnits = 0;
  await db.transaction('rw', db.tables, async () => {
    const units = await db.asset_units.filter((u) => set.has(u.asset_id)).toArray();
    movedUnits = units.length;
    for (const u of units) await db.asset_units.update(u.unit_id, { asset_id: keepId, updated_at: now });
    await db.asset_movements.filter((m) => set.has(m.asset_id)).modify({ asset_id: keepId });
    await db.asset_disposal_requests.filter((r) => set.has(r.asset_id)).modify({ asset_id: keepId });
    await db.asset_repairs.filter((r) => set.has(r.asset_id)).modify({ asset_id: keepId });
    await db.project_unit_requests.filter((r) => set.has(r.asset_id)).modify({ asset_id: keepId });
    await db.price_references.filter((r) => Boolean(r.asset_id && set.has(r.asset_id))).modify({ asset_id: keepId });
    await db.task_master_requirements.filter((r) => Boolean(r.asset_id && set.has(r.asset_id))).modify({ asset_id: keepId });
    await db.progress_master_requirements.filter((r) => Boolean(r.asset_id && set.has(r.asset_id))).modify({ asset_id: keepId });
    await db.proc_pr_items.filter((r) => Boolean(r.sku_id && set.has(r.sku_id))).modify({ sku_id: keepId });
    await db.proc_po_items.filter((r) => Boolean(r.sku_id && set.has(r.sku_id))).modify({ sku_id: keepId });
    await db.unloading_discrepancies.filter((r) => Boolean(r.sku_id && set.has(r.sku_id))).modify({ sku_id: keepId });
    const total = await db.asset_units.filter((u) => u.asset_id === keepId).count();
    await db.assets.update(keepId, { qty_total: total, updated_at: now });
    for (const id of others) {
      await db.assets.update(id, { is_archived: true, archived_at: now, qty_total: 0, updated_at: now });
    }
  });
  return { movedUnits, archived: others.length };
}

/** Gabungkan material ganda: semua batch stok & transaksi pindah ke material yang dipertahankan. */
export async function mergeMaterials(snapshot: AppDatabaseSnapshot, keepId: string, mergeIds: string[]) {
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Merge Master Barang Material');
  const keep = snapshot.materials.find((m) => m.material_id === keepId);
  if (!keep) throw new Error('Data yang dipertahankan tidak ditemukan.');
  const others = mergeIds.filter((id) => id !== keepId);
  if (others.length === 0) throw new Error('Pilih minimal 1 data lain untuk digabung.');
  const perKeep = Math.max(1, keep.packs_per_box || 1) * Math.max(1, keep.pcs_per_pack || 1);
  for (const id of others) {
    const m = snapshot.materials.find((x) => x.material_id === id);
    if (!m) continue;
    const per = Math.max(1, m.packs_per_box || 1) * Math.max(1, m.pcs_per_pack || 1);
    if (per !== perKeep || (per === 1 && normalizeText(m.purchase_unit) !== normalizeText(keep.purchase_unit))) {
      throw new Error(
        `Satuan ${m.material_id} (${m.purchase_unit}, isi ${per}) berbeda dengan ${keep.material_id} (${keep.purchase_unit}, isi ${perKeep}). Samakan dulu Skala Satuannya lewat Edit Material agar stok tidak salah hitung.`
      );
    }
  }
  const now = new Date().toISOString();
  const set = new Set(others);
  let movedBatches = 0;
  await db.transaction('rw', db.tables, async () => {
    movedBatches = await db.material_stocks.filter((s) => set.has(s.material_id)).modify({ material_id: keepId, updated_at: now });
    await db.material_transactions.filter((t) => set.has(t.material_id)).modify({ material_id: keepId });
    await db.price_references.filter((r) => Boolean(r.material_id && set.has(r.material_id))).modify({ material_id: keepId });
    await db.task_master_requirements.filter((r) => Boolean(r.material_id && set.has(r.material_id))).modify({ material_id: keepId });
    await db.progress_master_requirements.filter((r) => Boolean(r.material_id && set.has(r.material_id))).modify({ material_id: keepId });
    await db.proc_pr_items.filter((r) => Boolean(r.material_id && set.has(r.material_id))).modify({ material_id: keepId });
    await db.proc_po_items.filter((r) => Boolean(r.material_id && set.has(r.material_id))).modify({ material_id: keepId });
    await db.unloading_discrepancies.filter((r) => Boolean(r.material_id && set.has(r.material_id))).modify({ material_id: keepId });
    await db.materials.update(keepId, { updated_at: now, is_archived: false, archived_at: null });
    for (const id of others) await db.materials.update(id, { is_archived: true, archived_at: now, updated_at: now });
  });
  return { movedBatches, archived: others.length };
}

// ============================================================================
// MASTER BARANG: EDIT LANGSUNG & IMPOR MASSAL (Excel / Google Sheet)
// ============================================================================

export async function updateMaterialMasterInfo(
  snapshot: AppDatabaseSnapshot,
  materialId: string,
  patch: { material_name: string; size: string; category?: string; color_motif?: string | null; lead_time_days?: number | null }
) {
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Edit Master Material');
  const m = snapshot.materials.find((x) => x.material_id === materialId);
  if (!m) throw new Error('Material tidak ditemukan.');
  if (!patch.material_name.trim()) throw new Error('Nama material wajib diisi.');
  await db.materials.update(materialId, {
    material_name: patch.material_name.trim(),
    size: patch.size.trim() || '-',
    ...(patch.category ? { category: patch.category } : {}),
    ...(patch.color_motif !== undefined ? { color_motif: patch.color_motif?.trim() || null } : {}),
    ...(patch.lead_time_days !== undefined ? { lead_time_days: patch.lead_time_days == null ? null : Math.max(0, Math.round(Number(patch.lead_time_days))) } : {}),
    ...(m.import_info ? { import_info: markEditedAfterImport(m.import_info) } : {}),
    updated_at: new Date().toISOString(),
  });
}

export interface BulkNameRow {
  name: string;
  size: string;
  category: string;
  unit?: string;
  setContents?: string;
  /** Update 11 Des 2026: skala dari Master Skala Satuan yang dipilih langsung (Buat Barang Cepat) */
  scaleId?: string | null;
}

/** Buat banyak SKU aset kosong (tanpa unit) sekaligus. Nama + ukuran yang sudah ada dilewati. */
export async function bulkCreateAssetSkus(snapshot: AppDatabaseSnapshot, rows: BulkNameRow[], meta?: ImportSourceMeta) {
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Impor Master Barang Aset');
  const taken = new Set(snapshot.assets.map((a) => a.asset_id));
  const existing = new Set(snapshot.assets.filter((a) => !a.is_archived).map((a) => dupKey(a.asset_name, a.size)));
  const now = new Date().toISOString();
  const recs: AssetRecord[] = [];
  let skipped = 0;
  for (const r of rows) {
    const name = r.name.trim();
    if (!name) continue;
    const size = r.size.trim() || '-';
    const k = dupKey(name, size);
    if (existing.has(k)) {
      skipped++;
      continue;
    }
    existing.add(k);
    const cat = r.category.trim() ? resolveCategory(snapshot, r.category) : undefined;
    const id = buildAssetSkuId(cat?.prefix_code || 'AST', name, taken);
    taken.add(id);
    const isSet = /\bset\b/i.test(r.unit || '') || Boolean(r.setContents?.trim());
    recs.push({
      asset_id: id,
      asset_name: name,
      size,
      qty_total: 0,
      purchase_date: now.slice(0, 10),
      qty_damaged: 0,
      service_date: null,
      status: 'Sehat',
      last_location: '-',
      previous_location: null,
      last_carrier: null,
      category: cat?.category_name || r.category.trim() || 'Peralatan',
      category_id: cat?.category_id || null,
      purchase_price: 0,
      damage_detail: null,
      photo_url: null,
      updated_at: now,
      is_project_standby: Boolean(cat?.is_default_standby),
      is_set: isSet,
      set_contents: isSet ? r.setContents?.trim() || null : null,
    });
  }
  if (meta && recs.length > 0) {
    const info = buildImportInfo(meta, getActiveUser(snapshot)?.full_name || null, recs.length, skipped);
    for (const r of recs) r.import_info = info;
  }
  if (recs.length > 0) await db.assets.bulkPut(recs);
  return { created: recs.length, skipped, ids: recs.map((r) => r.asset_id) };
}

/** Buat banyak Master Material (stok 0) sekaligus memakai saveMaterialRecord agar ID & kategori konsisten. */
export async function bulkCreateMaterials(snapshot: AppDatabaseSnapshot, rows: BulkNameRow[], defaultCategory: string, meta?: ImportSourceMeta) {
  assertRole(getActiveUser(snapshot), ['OWNER', 'ADMIN_GUDANG'], 'Impor Master Barang Material');
  const existing = new Set(snapshot.materials.filter((m) => !m.is_archived).map((m) => dupKey(m.material_name, m.size)));
  let created = 0;
  let skipped = 0;
  const ids: string[] = [];
  let snap = snapshot;
  for (const r of rows) {
    const name = r.name.trim();
    if (!name) continue;
    const size = r.size.trim() || '-';
    const k = dupKey(name, size);
    if (existing.has(k)) {
      skipped++;
      continue;
    }
    existing.add(k);
    const scales = (snapshot.master_unit_scales || []).filter((s) => s.item_scope === 'MATERIAL' && !isManualScale(s));
    const scale =
      (r.scaleId ? scales.find((s) => s.scale_id === r.scaleId) : undefined) ||
      scales.find((s) => r.unit && normalizeText(s.level_1_unit) === normalizeText(r.unit));
    const sf = scale ? materialFieldsFromScale(scale) : null;
    const res = await saveMaterialRecord(
      snap,
      {
        material_name: name,
        size,
        category: r.category.trim() || defaultCategory,
        factory_code: null,
        color_motif: null,
        motif_photo_url: null,
        purchase_unit: sf?.purchase_unit || r.unit?.trim() || 'Sak',
        packs_per_box: sf?.packs_per_box || 1,
        pcs_per_pack: sf?.pcs_per_pack || 1,
        qty_purchased: 0,
        price_per_unit: 0,
        is_fifo: false,
        entry_date: new Date().toISOString().slice(0, 10),
        placement_location: '',
        position_detail: null,
        supplier_name: null,
        unit_scale_id: scale?.scale_id || null,
        level_2_unit: sf?.level_2_unit || null,
        level_3_unit: sf?.level_3_unit || null,
        custom_conversion_note: sf?.custom_conversion_note || null,
      },
      true
    );
    // ID material berikutnya harus melihat ID yang baru dibuat
    const fresh = await db.materials.get(res.material_id);
    if (fresh) snap = { ...snap, materials: [...snap.materials, fresh] };
    ids.push(res.material_id);
    created++;
  }
  if (meta && ids.length > 0) {
    const info = buildImportInfo(meta, getActiveUser(snapshot)?.full_name || null, created, skipped);
    await Promise.all(ids.map((id) => db.materials.update(id, { import_info: info })));
  }
  return { created, skipped, ids };
}

// ============================================================================
// IMPOR MASSAL MASTER TASK & MASTER PROGRES KERJA (Excel / Google Sheet)
// ============================================================================

export interface BulkTaskRow {
  name: string;
  duration: number;
  unit: DurationUnit;
  detail: string;
  scaleByLand: boolean;
}

export async function bulkCreateTaskMasters(snapshot: AppDatabaseSnapshot, rows: BulkTaskRow[], meta?: ImportSourceMeta) {
  assertRole(getActiveUser(snapshot), ['OWNER'], 'Impor Master Task');
  const existing = new Set(snapshot.task_masters.map((t) => normalizeText(t.task_name)));
  let created = 0;
  let skipped = 0;
  const ids: string[] = [];
  for (const r of rows) {
    const name = r.name.trim();
    if (!name) continue;
    if (existing.has(normalizeText(name))) {
      skipped++;
      continue;
    }
    existing.add(normalizeText(name));
    const value = Math.max(1, Math.round(Number(r.duration) || 1));
    const saved = await saveTaskMaster(snapshot, {
      task_name: name,
      task_detail: r.detail || '',
      estimated_duration_days: value,
      scale_by_land_area: r.scaleByLand,
      duration_unit: r.unit,
      duration_value: value,
      requirements: [],
    });
    ids.push(saved.task_master_id);
    created++;
  }
  if (meta && ids.length > 0) {
    const info = buildImportInfo(meta, getActiveUser(snapshot)?.full_name || null, created, skipped);
    await Promise.all(ids.map((id) => db.task_masters.update(id, { import_info: info })));
  }
  return { created, skipped };
}

export interface BulkProgressRow {
  order: number | null;
  name: string;
  description: string;
  taskNames: string[];
}

export async function bulkCreateProgressMasters(snapshot: AppDatabaseSnapshot, rows: BulkProgressRow[], meta?: ImportSourceMeta) {
  assertRole(getActiveUser(snapshot), ['OWNER'], 'Impor Master Progres Kerja');
  const existing = new Set(snapshot.work_progress_masters.map((w) => normalizeText(w.progress_name)));
  let nextOrder = snapshot.work_progress_masters.reduce((m, w) => Math.max(m, w.sequence_order), 0) + 1;
  let created = 0;
  let skipped = 0;
  const unknownTasks = new Set<string>();
  const ids: string[] = [];
  for (const r of rows) {
    const name = r.name.trim();
    if (!name) continue;
    if (existing.has(normalizeText(name))) {
      skipped++;
      continue;
    }
    existing.add(normalizeText(name));
    const taskIds: string[] = [];
    for (const tn of r.taskNames) {
      const t = snapshot.task_masters.find((x) => normalizeText(x.task_name) === normalizeText(tn));
      if (t) taskIds.push(t.task_master_id);
      else if (tn.trim()) unknownTasks.add(tn.trim());
    }
    const order = r.order && r.order > 0 ? r.order : nextOrder;
    nextOrder = Math.max(nextOrder, order) + 1;
    const saved = await saveWorkProgressMaster(snapshot, {
      sequence_order: order,
      progress_name: name,
      description: r.description || '',
      task_master_ids: taskIds,
      direct_requirements: [],
    });
    ids.push(saved.progress_master_id);
    created++;
  }
  if (meta && ids.length > 0) {
    const info = buildImportInfo(meta, getActiveUser(snapshot)?.full_name || null, created, skipped);
    await Promise.all(ids.map((id) => db.work_progress_masters.update(id, { import_info: info })));
  }
  return { created, skipped, unknownTasks: Array.from(unknownTasks) };
}

// ============================================================================
// TRACE MUTASI (tombol Search di Riwayat)
// ============================================================================

export function describeUnitTrace(snapshot: AppDatabaseSnapshot, unitId: string, batchTo: string | null) {
  const unit = snapshot.asset_units.find((u) => u.unit_id === unitId);
  if (!unit) return { unit: null, status: 'Tidak ditemukan', location: '-', stillAtDestination: false };
  const status = getUnitDisplayStatus(unit);
  const location = describeUnitLocation(unit);
  const stillAtDestination = Boolean(batchTo) && normalizeLocation(unit.current_location) === normalizeLocation(batchTo);
  return { unit, status, location, stillAtDestination };
}

export function getBatchTraceTo(snapshot: AppDatabaseSnapshot, batchId: string): string | null {
  const b = snapshot.surat_jalan_batches.find((x) => x.batch_id === batchId);
  return b ? getBatchRoute(snapshot, b).to : null;
}

/** "120 Biji (2 Box · 4 Pack)" → { value: '120', unit: 'Biji', breakdown: '2 Box · 4 Pack' } */
export function splitQtyBreakdown(text: string, base: number, unit: string): { value: string; unit: string; breakdown: string } {
  const m = text.match(/\(([^)]*)\)\s*$/);
  return {
    value: Number(base || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 }),
    unit,
    breakdown: m ? m[1] : '',
  };
}

export { getProjectName };
