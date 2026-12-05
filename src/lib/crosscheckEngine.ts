/**
 * GudanKu — Notulen 6: Cross-Check Bongkar Muat (verifikasi fisik di lokasi tujuan).
 *
 * Semua pengiriman/kedatangan (Masuk Suplier, Kirim Barang ke Proyek, Transfer Antar Gudang,
 * Transfer Antar Proyek, Retur Sisa & Alat) dibuat berstatus MENUNGGU_CROSSCHECK:
 *  - unit aset berada di lokasi semu "Dalam Perjalanan" (TRANSIT_LOCATION),
 *  - batch material tujuan punya qty_available 0 dan jumlahnya di qty_in_transit,
 *  - transaksi kirim ke proyek (KELUAR_PROYEK) belum dihitung di saldo proyek.
 * Setelah dikonfirmasi ADMIN_GUDANG / MANDOR (atau OWNER) di lokasi tujuan, saldo tujuan hanya
 * bertambah sebesar qty_received_good. Kekurangan / kerusakan dicatat ke Unloading_Discrepancies
 * (Laporan Selisih Bongkar Muat) untuk ditindaklanjuti OWNER, dan PO yang ditautkan ikut diperbarui
 * (3-Way Matching: PO ↔ Surat Jalan ↔ fisik diterima).
 */
import { db } from './dexieDb';
import { isOwnerLike } from './roles';
import {
  TRANSIT_LOCATION,
  assertRole,
  convertToBasePcs,
  getActiveUser,
  getBatchRoute,
  getTodayIsoDate,
  getWarehouseIdByName,
  isBatchPendingCrosscheck,
  isWarehouseLocation,
  loadFullSnapshot,
} from './inventoryEngine';
import type {
  AppDatabaseSnapshot,
  AssetMovement,
  AssetRecord,
  AssetUnit,
  MaterialRecord,
  MaterialStock,
  MaterialTransaction,
  ProcPoReceiptLink,
  SuratJalanBatch,
  UnloadingDiscrepancy,
} from '@/types/database';

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

// Update 5 Des 2026: ADMIN & OWNER ikut boleh Cross-Check (foto bongkar opsional untuk keduanya)
export const CROSSCHECK_ROLES = ['ADMIN', 'OWNER', 'ADMIN_GUDANG', 'MANDOR'] as const;

/** ADMIN & OWNER tidak wajib unggah foto tumpukan barang saat Cross-Check. */
export function isCrosscheckPhotoOptional(role: string | null | undefined): boolean {
  return isOwnerLike(role);
}

export const BATCH_TYPE_LABEL: Record<SuratJalanBatch['batch_type'], string> = {
  MASUK_SUPPLIER: 'Masuk Suplier',
  KELUAR_PROYEK: 'Kirim Barang ke Proyek',
  TRANSFER_GUDANG: 'Transfer Antar Gudang',
  TRANSFER_PROYEK: 'Transfer Antar Proyek',
  RETUR_PROYEK: 'Retur Sisa & Alat',
};

export interface CrosscheckAssetLine {
  unit: AssetUnit;
  sku: AssetRecord | undefined;
  movement: AssetMovement | undefined;
  /** Kondisi saat dikirim (retur boleh berisi unit yang memang sudah Rusak). */
  sentCondition: 'Sehat' | 'Rusak';
}

interface MaterialReceiver {
  kind: 'STOCK' | 'TRX';
  stock?: MaterialStock;
  trx?: MaterialTransaction;
  expected: number;
}

export interface CrosscheckMaterialLine {
  material: MaterialRecord;
  expected: number; // satuan dasar
  receivers: MaterialReceiver[];
  trxs: MaterialTransaction[]; // semua transaksi batch utk material ini yang masih menunggu
}

export interface CrosscheckLines {
  assets: CrosscheckAssetLine[];
  materials: CrosscheckMaterialLine[];
}

export function getBatchDestination(snapshot: AppDatabaseSnapshot, b: SuratJalanBatch): string {
  return b.destination_location || getBatchRoute(snapshot, b).to;
}

/** Batch yang menunggu Cross-Check (opsional: hanya yang menuju lokasi tertentu). */
export function getPendingCrosscheckBatches(snapshot: AppDatabaseSnapshot, destination?: string | null): SuratJalanBatch[] {
  return snapshot.surat_jalan_batches
    .filter((b) => isBatchPendingCrosscheck(b))
    .filter((b) => !destination || getBatchDestination(snapshot, b) === destination)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function getCrosscheckLines(snapshot: AppDatabaseSnapshot, batch: SuratJalanBatch): CrosscheckLines {
  const batchId = batch.batch_id;
  const movByUnit = new Map(
    snapshot.asset_movements.filter((m) => m.batch_id === batchId && m.unit_id).map((m) => [m.unit_id as string, m])
  );
  const assets: CrosscheckAssetLine[] = snapshot.asset_units
    .filter((u) => u.transit_batch_id === batchId)
    .map((u) => ({
      unit: u,
      sku: snapshot.assets.find((a) => a.asset_id === u.asset_id),
      movement: movByUnit.get(u.unit_id),
      sentCondition: u.condition_status === 'Rusak' ? 'Rusak' : 'Sehat',
    }));

  const stocks = snapshot.material_stocks.filter((s) => s.transit_batch_id === batchId && Number(s.qty_in_transit || 0) > 0);
  const pendingTrx = snapshot.material_transactions.filter(
    (t) => t.batch_id === batchId && t.crosscheck_status === 'MENUNGGU_CROSSCHECK'
  );
  const matIds = Array.from(new Set([...stocks.map((s) => s.material_id), ...pendingTrx.map((t) => t.material_id)]));
  const materials: CrosscheckMaterialLine[] = [];
  for (const id of matIds) {
    const mat = snapshot.materials.find((m) => m.material_id === id);
    if (!mat) continue;
    const st = stocks.filter((s) => s.material_id === id);
    const trxs = pendingTrx.filter((t) => t.material_id === id);
    const receivers: MaterialReceiver[] =
      st.length > 0
        ? st.map((s) => ({ kind: 'STOCK' as const, stock: s, expected: Number(s.qty_in_transit || 0) }))
        : trxs
            .filter((t) => t.trx_type === 'KELUAR_PROYEK')
            .map((t) => ({ kind: 'TRX' as const, trx: t, expected: Number(t.qty_sent ?? t.quantity ?? 0) }));
    const expected = receivers.reduce((s, r) => s + r.expected, 0);
    if (expected <= 0) continue;
    materials.push({ material: mat, expected, receivers, trxs });
  }
  return { assets, materials };
}

export type AssetCheckResult = 'DITERIMA' | 'RUSAK' | 'HILANG';

export interface CrosscheckInput {
  pic_name: string;
  photo_url: string;
  notes?: string | null;
  /** Kosong = semua unit diterima sesuai kondisi kirim. */
  assetResults?: Record<string, AssetCheckResult>;
  /** Kosong = semua material diterima penuh. Satuan dasar. */
  materialResults?: Record<string, { good: number; damaged: number }>;
}

export interface CrosscheckOutcome {
  status: 'SESUAI' | 'SELISIH';
  discrepancies: number;
  goodUnits: number;
  goodMaterialLines: number;
}

/** Konfirmasi Cross-Check (dipakai tombol "Semua Sesuai" dan Verifikasi Rincian Per Item). */
export async function confirmCrosscheck(
  snapshot: AppDatabaseSnapshot,
  batchId: string,
  input: CrosscheckInput,
  opts: { auto?: boolean } = {}
): Promise<CrosscheckOutcome> {
  const user = getActiveUser(snapshot);
  assertRole(user, [...CROSSCHECK_ROLES], 'Cross-Check Bongkar Muat');
  const batch = snapshot.surat_jalan_batches.find((b) => b.batch_id === batchId);
  if (!batch) throw new Error('Surat jalan tidak ditemukan.');
  if (!isBatchPendingCrosscheck(batch)) throw new Error(`Surat jalan ${batchId} sudah di-cross-check.`);
  const pic = input.pic_name.trim();
  if (!pic) throw new Error('PIC Cross-Check (Pemeriksa Fisik) wajib diisi.');
  // Notulen 11: penyelesaian otomatis (Masuk Suplier / batch ≤ 5 unit) tidak butuh foto bongkar muat
  if (!input.photo_url && !opts.auto && !isCrosscheckPhotoOptional(user?.role)) throw new Error('Foto tumpukan barang setelah diturunkan wajib diunggah.');

  const now = new Date().toISOString();
  const today = getTodayIsoDate();
  const lines = getCrosscheckLines(snapshot, batch);
  const destination = getBatchDestination(snapshot, batch);
  const isSupplier = batch.batch_type === 'MASUK_SUPPLIER';
  const discrepancies: UnloadingDiscrepancy[] = [];
  const poGood = new Map<string, { good: number; sent: number }>(); // po_item_id -> satuan PO
  const addPo = (poItemId: string | null | undefined, good: number, sent: number) => {
    if (!batch.po_id || !poItemId) return;
    const cur = poGood.get(poItemId) || { good: 0, sent: 0 };
    poGood.set(poItemId, { good: cur.good + good, sent: cur.sent + sent });
  };
  const disc = (d: Omit<UnloadingDiscrepancy, 'discrepancy_id' | 'mutation_id' | 'po_id' | 'is_resolved_by_owner' | 'created_at'>) =>
    discrepancies.push({
      ...d,
      discrepancy_id: uuid(),
      mutation_id: batch.batch_id,
      po_id: batch.po_id || null,
      is_resolved_by_owner: false,
      created_at: now,
    });

  let goodUnits = 0;
  let goodMaterialLines = 0;

  await db.transaction(
    'rw',
    [
      db.assets,
      db.asset_units,
      db.asset_movements,
      db.material_stocks,
      db.material_transactions,
      db.surat_jalan_batches,
      db.unloading_discrepancies,
      db.proc_po_items,
      db.proc_purchase_orders,
      db.proc_po_receipt_links,
    ],
    async () => {
      // ---------------- ASET (per unit)
      const removedPerSku = new Map<string, number>();
      for (const line of lines.assets) {
        const u = line.unit;
        const result: AssetCheckResult = input.assetResults?.[u.unit_id] || 'DITERIMA';
        const mov = line.movement;
        const dest = u.transit_destination || destination;
        const base = {
          transit_batch_id: null,
          updated_at: now,
        };
        if (result === 'HILANG') {
          disc({
            item_type: 'ASET',
            sku_id: u.asset_id,
            unit_id: u.unit_id,
            material_id: null,
            discrepancy_type: 'KURANG_KIRIM',
            qty_expected: 1,
            qty_actual_good: 0,
            qty_variance: 1,
            photo_url: input.photo_url,
            notes: `Unit ${u.unit_id} tidak ada saat bongkar muat di ${dest}${input.notes ? ` — ${input.notes}` : ''}`,
          });
          addPo(mov?.po_item_id, 0, 1);
          if (isSupplier) {
            // Unit baru yang tidak pernah datang: dihapus (tidak pernah diterima), tetap tercatat di Laporan Selisih.
            await db.asset_units.delete(u.unit_id);
            if (mov) await db.asset_movements.delete(mov.movement_id);
            removedPerSku.set(u.asset_id, (removedPerSku.get(u.asset_id) || 0) + 1);
          } else {
            await db.asset_units.put({
              ...u,
              ...base,
              condition_status: 'Hilang',
              damage_detail: `Hilang saat pengiriman ${batch.batch_id} (tidak ada saat bongkar muat)`,
            });
            if (mov) {
              await db.asset_movements.put({
                ...mov,
                crosscheck_status: 'SELISIH',
                qty_sent: 1,
                qty_received_good: 0,
                qty_missing: 1,
                qty_damaged: 0,
              });
            }
          }
          continue;
        }
        const arrivedDamaged = result === 'RUSAK';
        const newlyDamaged = arrivedDamaged && line.sentCondition === 'Sehat';
        const finalCondition = arrivedDamaged || line.sentCondition === 'Rusak' ? 'Rusak' : 'Sehat';
        const updated: AssetUnit = {
          ...u,
          ...base,
          current_location: dest,
          warehouse_id: isWarehouseLocation(dest) ? getWarehouseIdByName(dest) : null,
          position_detail: u.transit_position || null,
          transit_destination: null,
          transit_position: null,
          arrival_status: 'Baru Tiba',
          condition_status: finalCondition,
          damage_detail: newlyDamaged ? `Rusak saat bongkar muat (${batch.batch_id})` : u.damage_detail,
          service_date: newlyDamaged ? today : u.service_date,
        };
        await db.asset_units.put(updated);
        if (newlyDamaged) {
          disc({
            item_type: 'ASET',
            sku_id: u.asset_id,
            unit_id: u.unit_id,
            material_id: null,
            discrepancy_type: 'RUSAK_SAAT_BONGKAR',
            qty_expected: 1,
            qty_actual_good: 0,
            qty_variance: 1,
            photo_url: input.photo_url,
            notes: `Dikirim Sehat, tiba Rusak di ${dest}${input.notes ? ` — ${input.notes}` : ''}`,
          });
        } else if (finalCondition === 'Sehat') {
          goodUnits += 1;
        }
        addPo(mov?.po_item_id, finalCondition === 'Sehat' ? 1 : 0, 1);
        if (mov) {
          await db.asset_movements.put({
            ...mov,
            crosscheck_status: newlyDamaged ? 'SELISIH' : 'SESUAI',
            qty_sent: 1,
            qty_received_good: finalCondition === 'Sehat' ? 1 : 0,
            qty_missing: 0,
            qty_damaged: newlyDamaged ? 1 : 0,
          });
        }
      }
      for (const [assetId, n] of removedPerSku) {
        const sku = snapshot.assets.find((a) => a.asset_id === assetId);
        if (sku) await db.assets.update(assetId, { qty_total: Math.max(0, Number(sku.qty_total || 0) - n), updated_at: now });
      }

      // ---------------- MATERIAL (per jenis material, satuan dasar)
      for (const line of lines.materials) {
        const res = input.materialResults?.[line.material.material_id];
        const good = Math.max(0, Math.min(line.expected, res ? Number(res.good) : line.expected));
        const damaged = Math.max(0, Math.min(line.expected - good, res ? Number(res.damaged || 0) : 0));
        const missing = Math.max(0, line.expected - good - damaged);
        let leftGood = good;
        let leftDamaged = damaged;
        const touched = new Set<string>();
        for (const r of line.receivers) {
          const g = Math.min(r.expected, leftGood);
          leftGood -= g;
          const d = Math.min(r.expected - g, leftDamaged);
          leftDamaged -= d;
          const m = r.expected - g - d;
          const stat = d > 0 || m > 0 ? 'SELISIH' : 'SESUAI';
          if (r.kind === 'STOCK' && r.stock) {
            await db.material_stocks.put({
              ...r.stock,
              qty_available: Number(r.stock.qty_available || 0) + g,
              qty_in_transit: 0,
              transit_batch_id: null,
              qty_received: g,
              received_at: now,
              updated_at: now,
            });
            for (const t of line.trxs.filter((x) => x.stock_id === r.stock!.stock_id)) {
              touched.add(t.trx_id);
              await db.material_transactions.put({
                ...t,
                // transaksi masuk ke batch tujuan mencatat jumlah fisik sehat yang benar-benar diterima
                quantity: t.direction === 'MASUK' ? g : t.quantity,
                crosscheck_status: stat,
                qty_sent: r.expected,
                qty_received_good: g,
                qty_missing: m,
                qty_damaged: d,
              });
              addPo(t.po_item_id, convertToPoUnits(line.material, g), convertToPoUnits(line.material, r.expected));
            }
          } else if (r.trx) {
            touched.add(r.trx.trx_id);
            await db.material_transactions.put({
              ...r.trx,
              quantity: g, // saldo proyek tujuan bertambah sebesar jumlah sehat
              crosscheck_status: stat,
              qty_sent: r.expected,
              qty_received_good: g,
              qty_missing: m,
              qty_damaged: d,
            });
          }
        }
        // transaksi lain di batch ini (mis. retur virtual proyek asal) hanya diberi tanda selesai
        for (const t of line.trxs.filter((x) => !touched.has(x.trx_id))) {
          await db.material_transactions.update(t.trx_id, { crosscheck_status: missing + damaged > 0 ? 'SELISIH' : 'SESUAI' });
        }
        if (good > 0) goodMaterialLines += 1;
        const unitLabel = 'satuan dasar';
        if (missing > 0) {
          disc({
            item_type: 'MATERIAL',
            sku_id: null,
            unit_id: null,
            material_id: line.material.material_id,
            discrepancy_type: 'KURANG_KIRIM',
            qty_expected: line.expected,
            qty_actual_good: good,
            qty_variance: missing,
            photo_url: input.photo_url,
            notes: `${line.material.material_name}: kurang ${missing} ${unitLabel} di ${destination}${input.notes ? ` — ${input.notes}` : ''}`,
          });
        }
        if (damaged > 0) {
          disc({
            item_type: 'MATERIAL',
            sku_id: null,
            unit_id: null,
            material_id: line.material.material_id,
            discrepancy_type: 'RUSAK_SAAT_BONGKAR',
            qty_expected: line.expected,
            qty_actual_good: good,
            qty_variance: damaged,
            photo_url: input.photo_url,
            notes: `${line.material.material_name}: ${damaged} ${unitLabel} rusak saat bongkar di ${destination}${
              input.notes ? ` — ${input.notes}` : ''
            }`,
          });
        }
      }

      // ---------------- PO: partial delivery & 3-Way Matching
      if (batch.po_id) {
        const po = snapshot.proc_purchase_orders.find((p) => p.po_id === batch.po_id);
        if (po) {
          const items = snapshot.proc_po_items.filter((i) => i.po_id === po.po_id);
          const links: ProcPoReceiptLink[] = [];
          for (const it of items) {
            const got = poGood.get(it.po_item_id);
            if (!got) continue;
            const newReceived = Number(it.qty_received || 0) + got.good;
            it.qty_received = newReceived;
            await db.proc_po_items.update(it.po_item_id, { qty_received: newReceived });
            links.push({
              link_id: uuid(),
              po_id: po.po_id,
              po_item_id: it.po_item_id,
              surat_jalan_code: batch.batch_id,
              qty_received: got.good,
              invoice_number: batch.invoice_number || null,
              invoice_photo_url: batch.evidence_photo_url || null,
              matching_status: got.good === got.sent ? 'SESUAI' : 'SELISIH',
              created_at: now,
            });
          }
          if (links.length > 0) await db.proc_po_receipt_links.bulkAdd(links);
          const done = items.length > 0 && items.every((i) => Number(i.qty_received || 0) >= Number(i.qty_ordered));
          await db.proc_purchase_orders.update(po.po_id, { status: done ? 'SELESAI' : 'DITERIMA_SEBAGIAN' });
        }
      }

      if (discrepancies.length > 0) await db.unloading_discrepancies.bulkAdd(discrepancies);
      await db.surat_jalan_batches.put({
        ...batch,
        crosscheck_status: discrepancies.length > 0 ? 'SELISIH' : 'SESUAI',
        crosscheck_pic_name: pic,
        crosscheck_verified_by: user!.user_id,
        crosscheck_photo_url: input.photo_url || null,
        crosscheck_notes: input.notes?.trim() || null,
        crosscheck_at: now,
      });
    }
  );

  return {
    status: discrepancies.length > 0 ? 'SELISIH' : 'SESUAI',
    discrepancies: discrepancies.length,
    goodUnits,
    goodMaterialLines,
  };
}

// ---------------------------------------------------------------------------
// Notulen 11: aturan baru antrean Cross-Check
//  - Masuk Suplier TIDAK masuk Cross-Check (form + foto nota sudah jadi verifikasi kedatangan).
//  - Perpindahan antar-lokasi (Proyek/Gudang ↔ Proyek/Gudang) hanya masuk Cross-Check bila total
//    kuantitas batch > 5 unit/item. Batch 1–5 unit/item langsung pindah ke lokasi tujuan.
// Penyelesaian otomatis memakai jalur yang sama dengan tombol "Semua Sesuai" sehingga stok, PO
// (3-way matching) dan riwayat tetap konsisten.
// ---------------------------------------------------------------------------
export const CROSSCHECK_MIN_QTY = 5;

/** Total kuantitas batch (unit aset + jumlah material sesuai satuan input) bila tidak diberikan UI. */
export function getBatchTotalQty(snapshot: AppDatabaseSnapshot, batch: SuratJalanBatch): number {
  const units = snapshot.asset_movements.filter((m) => m.batch_id === batch.batch_id).reduce((s, m) => s + Number(m.qty_moved || 1), 0);
  const lines = getCrosscheckLines(snapshot, batch);
  const mats = lines.materials.reduce((s, l) => s + l.expected, 0);
  return units + mats || Number(batch.total_units_moved || 0);
}

export function batchNeedsCrosscheck(batch: Pick<SuratJalanBatch, 'batch_type'>, totalQty: number): boolean {
  if (batch.batch_type === 'MASUK_SUPPLIER') return false;
  return totalQty > CROSSCHECK_MIN_QTY;
}

/**
 * Dipanggil tepat setelah batch disimpan. Bila batch tidak perlu Cross-Check, batch langsung
 * diselesaikan (semua barang diterima sesuai kiriman) dan stok pindah ke lokasi tujuan.
 * `totalQty` = jumlah unit/item sesuai input keranjang (material dihitung per satuan yang dipilih).
 */
export async function applyCrosscheckRule(
  batchId: string,
  totalQty?: number
): Promise<{ autoCompleted: boolean; totalQty: number }> {
  const snap = await loadFullSnapshot();
  const batch = snap.surat_jalan_batches.find((b) => b.batch_id === batchId);
  if (!batch || !isBatchPendingCrosscheck(batch)) return { autoCompleted: false, totalQty: totalQty ?? 0 };
  const qty = typeof totalQty === 'number' && totalQty > 0 ? totalQty : getBatchTotalQty(snap, batch);
  if (batchNeedsCrosscheck(batch, qty)) return { autoCompleted: false, totalQty: qty };
  const user = getActiveUser(snap);
  await confirmCrosscheck(
    snap,
    batchId,
    {
      pic_name: `${user?.full_name || 'Sistem'} (otomatis)`,
      photo_url: batch.evidence_photo_url || '',
      notes:
        batch.batch_type === 'MASUK_SUPPLIER'
          ? 'Masuk Suplier langsung masuk stok (tanpa Cross-Check).'
          : `Total ${qty} unit/item (≤ ${CROSSCHECK_MIN_QTY}) — langsung pindah tanpa Cross-Check.`,
    },
    { auto: true }
  );
  return { autoCompleted: true, totalQty: qty };
}

/** Satuan dasar → satuan PO (Satuan Beli material). */
function convertToPoUnits(mat: MaterialRecord, baseQty: number): number {
  const per = Math.max(1, convertToBasePcs(mat, 1, mat.purchase_unit));
  return Math.round((baseQty / per) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Laporan Selisih Bongkar Muat (OWNER)
// ---------------------------------------------------------------------------
export function getOpenDiscrepancies(snapshot: AppDatabaseSnapshot): UnloadingDiscrepancy[] {
  return snapshot.unloading_discrepancies.filter((d) => !d.is_resolved_by_owner);
}

export async function resolveDiscrepancy(snapshot: AppDatabaseSnapshot, discrepancyId: string, note: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Tindak lanjut Laporan Selisih');
  await db.unloading_discrepancies.update(discrepancyId, {
    is_resolved_by_owner: true,
    resolved_at: new Date().toISOString(),
    resolved_note: note.trim() || 'Ditindaklanjuti owner',
  });
}

export function describeDiscrepancyItem(snapshot: AppDatabaseSnapshot, d: UnloadingDiscrepancy): string {
  if (d.item_type === 'ASET') {
    const sku = snapshot.assets.find((a) => a.asset_id === d.sku_id);
    return `${sku?.asset_name || d.sku_id || 'Aset'}${d.unit_id ? ` · ${d.unit_id}` : ''}`;
  }
  const mat = snapshot.materials.find((m) => m.material_id === d.material_id);
  return mat?.material_name || d.material_id || 'Material';
}

export { TRANSIT_LOCATION };
