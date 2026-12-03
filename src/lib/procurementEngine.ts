/**
 * GudanKu — Notulen 6: Jembatan Modul Pembelian (/pembelian).
 *
 * Zero-duplication: PR & PO hanya MEREFERENSIKAN master existing (materials.material_id,
 * assets.asset_id = sku_id, projects.project_id, warehouses.warehouse_id). Tidak ada katalog
 * barang / lokasi baru. Penerimaan barang tetap lewat form "Masuk Suplier" (opsional tautkan PO),
 * lalu Cross-Check Bongkar Muat memperbarui qty_received PO (lihat crosscheckEngine.ts).
 */
import { isOwnerLike } from '@/lib/roles';
import { db } from './dexieDb';
import {
  addDaysToDate,
  assertRole,
  convertToBasePcs,
  formatRupiah,
  getActiveUser,
  getMaterialAvailableTotal,
  getProjectName,
  getTodayIsoDate,
  getWarehouses,
  isWarehouseLocation,
} from './inventoryEngine';
import type {
  AppDatabaseSnapshot,
  ItemType,
  PaymentType,
  PoStatus,
  ProcPoItem,
  ProcPrItem,
  ProcPurchaseOrder,
  ProcPurchaseRequest,
  ProcSupplier,
} from '@/types/database';

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

export const PAYMENT_LABEL: Record<PaymentType, string> = {
  TUNAI: 'Tunai',
  TRANSFER_LANGSUNG: 'Transfer Langsung',
  TEMPO: 'Tempo',
};

export const PR_STATUS_LABEL: Record<ProcPurchaseRequest['status'], string> = {
  MENUNGGU_OWNER: 'Menunggu Owner',
  DISETUJUI: 'Disetujui',
  DITOLAK: 'Ditolak',
  JADI_PO: 'Sudah Jadi PO',
};

export const PO_STATUS_LABEL: Record<PoStatus, string> = {
  DRAFT: 'Draft',
  DIKIRIM: 'Dikirim ke Supplier',
  DITERIMA_SEBAGIAN: 'Diterima Sebagian',
  SELESAI: 'Selesai',
  DIBATALKAN: 'Dibatalkan',
};

/** Nomor dokumen berurutan per hari: PR-20261129-001, PO-20261129-002. */
function nextDocNumber(prefix: 'PR' | 'PO', existing: string[]): string {
  const ymd = getTodayIsoDate().replace(/-/g, '');
  const base = `${prefix}-${ymd}-`;
  const max = existing
    .filter((n) => n.startsWith(base))
    .map((n) => Number(n.slice(base.length)) || 0)
    .reduce((a, b) => Math.max(a, b), 0);
  // Akhiran acak 2 huruf mencegah nomor bentrok bila 2 HP membuat PR di hari yang sama saat offline.
  const rnd = Math.random().toString(36).slice(2, 4).toUpperCase();
  return `${base}${String(max + 1).padStart(3, '0')}${rnd}`;
}

// ---------------------------------------------------------------------------
// Ketersediaan stok gudang (dasar tombol "Ajukan Pembelian (PR)")
// ---------------------------------------------------------------------------
export interface WarehouseStockInfo {
  healthy: number;
  label: string; // Stok gudang 0 / Semua unit Rusak / Semua unit Hilang / "3 Unit"
  canRequestPr: boolean;
}

/** Stok sehat di SEMUA gudang. PR boleh diajukan bila 0 (habis, semua Rusak, atau semua Hilang/Dibuang). */
export function getWarehouseStockInfo(
  snapshot: AppDatabaseSnapshot,
  kind: ItemType,
  id: string
): WarehouseStockInfo {
  if (kind === 'ASET') {
    const units = snapshot.asset_units.filter((u) => u.asset_id === id && isWarehouseLocation(u.current_location));
    const healthy = units.filter((u) => u.condition_status === 'Sehat').length;
    if (healthy > 0) return { healthy, label: `${healthy} Unit di gudang`, canRequestPr: false };
    const all = snapshot.asset_units.filter((u) => u.asset_id === id);
    const label =
      units.length > 0 && units.every((u) => u.condition_status === 'Rusak')
        ? 'Semua unit di gudang Rusak'
        : all.length > 0 && all.every((u) => ['Hilang', 'Dibuang'].includes(u.condition_status))
        ? 'Hilang / Dibuang semua'
        : 'Stok gudang 0';
    return { healthy: 0, label, canRequestPr: true };
  }
  const total = getWarehouses(snapshot).reduce(
    (sum, w) => sum + getMaterialAvailableTotal(id, snapshot.material_stocks, w.warehouse_name),
    0
  );
  if (total > 0) return { healthy: total, label: `${total} di gudang`, canRequestPr: false };
  const mat = snapshot.materials.find((m) => m.material_id === id);
  const label = mat && ['Hilang', 'Dibuang'].includes(mat.status) ? `Status ${mat.status}` : 'Stok gudang 0';
  return { healthy: 0, label, canRequestPr: true };
}

/** PR yang masih berjalan (belum ditolak) untuk barang & proyek ini — mencegah pengajuan ganda. */
export function findOpenPrForItem(
  snapshot: AppDatabaseSnapshot,
  projectId: string | null,
  kind: ItemType,
  id: string
): ProcPurchaseRequest | undefined {
  const openIds = new Set(
    snapshot.proc_purchase_requests
      .filter((p) => (p.project_id || null) === (projectId || null) && ['MENUNGGU_OWNER', 'DISETUJUI', 'JADI_PO'].includes(p.status))
      .filter((p) => {
        if (p.status !== 'JADI_PO') return true;
        // PR yang sudah jadi PO dianggap selesai bila PO-nya selesai / dibatalkan
        return snapshot.proc_purchase_orders.some((po) => po.pr_id === p.pr_id && ['DRAFT', 'DIKIRIM', 'DITERIMA_SEBAGIAN'].includes(po.status));
      })
      .map((p) => p.pr_id)
  );
  const item = snapshot.proc_pr_items.find(
    (it) => openIds.has(it.pr_id) && it.item_type === kind && (kind === 'ASET' ? it.sku_id === id : it.material_id === id)
  );
  return item ? snapshot.proc_purchase_requests.find((p) => p.pr_id === item.pr_id) : undefined;
}

// ---------------------------------------------------------------------------
// Supplier
// ---------------------------------------------------------------------------
export interface SupplierInput {
  supplier_id?: string;
  supplier_name: string;
  pic_name?: string | null;
  whatsapp_phone?: string | null;
  default_payment_type: PaymentType;
  default_tempo_days?: number;
  bank_info?: string | null;
  address?: string | null;
}

export async function saveSupplier(snapshot: AppDatabaseSnapshot, input: SupplierInput): Promise<ProcSupplier> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Kelola Direktori Supplier');
  const name = input.supplier_name.trim();
  if (!name) throw new Error('Nama supplier wajib diisi.');
  const dup = snapshot.proc_suppliers.find(
    (s) => s.supplier_id !== input.supplier_id && s.supplier_name.trim().toLowerCase() === name.toLowerCase()
  );
  if (dup) throw new Error(`Supplier "${name}" sudah ada.`);
  const prev = input.supplier_id ? snapshot.proc_suppliers.find((s) => s.supplier_id === input.supplier_id) : undefined;
  const rec: ProcSupplier = {
    supplier_id: prev?.supplier_id || uuid(),
    supplier_name: name,
    pic_name: input.pic_name?.trim() || null,
    whatsapp_phone: input.whatsapp_phone?.trim() || null,
    default_payment_type: input.default_payment_type,
    default_tempo_days: input.default_payment_type === 'TEMPO' ? Math.max(0, Math.floor(Number(input.default_tempo_days || 0))) : 0,
    bank_info: input.bank_info?.trim() || null,
    address: input.address?.trim() || null,
    created_at: prev?.created_at || new Date().toISOString(),
  };
  await db.proc_suppliers.put(rec);
  return rec;
}

export async function deleteSupplier(snapshot: AppDatabaseSnapshot, supplierId: string) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Hapus Supplier');
  if (snapshot.proc_purchase_orders.some((p) => p.supplier_id === supplierId)) {
    throw new Error('Supplier sudah dipakai di PO, tidak bisa dihapus.');
  }
  await db.proc_suppliers.delete(supplierId);
}

// ---------------------------------------------------------------------------
// Purchase Request (PR)
// ---------------------------------------------------------------------------
export interface PrItemInput {
  item_type: ItemType;
  material_id?: string | null;
  sku_id?: string | null;
  custom_item_name?: string | null;
  qty_requested: number;
  unit: string;
}

export async function createPurchaseRequest(
  snapshot: AppDatabaseSnapshot,
  input: {
    project_id: string | null;
    source_type: 'URGENT_GUDANG' | 'MANUAL';
    needed_date?: string | null;
    notes?: string | null;
    items: PrItemInput[];
  }
): Promise<ProcPurchaseRequest> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG', 'MANDOR'], 'Ajukan Pembelian (PR)');
  const items = input.items.filter((i) => Number(i.qty_requested) > 0);
  if (items.length === 0) throw new Error('Pilih minimal 1 barang dengan jumlah > 0.');
  for (const it of items) {
    if (it.item_type === 'ASET' && !it.sku_id && !it.custom_item_name?.trim()) throw new Error('Barang aset belum dipilih.');
    if (it.item_type === 'MATERIAL' && !it.material_id && !it.custom_item_name?.trim()) throw new Error('Material belum dipilih.');
  }
  const pr: ProcPurchaseRequest = {
    pr_id: uuid(),
    pr_number: nextDocNumber('PR', snapshot.proc_purchase_requests.map((p) => p.pr_number)),
    project_id: input.project_id || null,
    source_type: input.source_type,
    requested_by: user!.user_id,
    status: 'MENUNGGU_OWNER',
    needed_date: input.needed_date || null,
    notes: input.notes?.trim() || null,
    created_at: new Date().toISOString(),
    reviewed_by: null,
    reviewed_at: null,
  };
  const rows: ProcPrItem[] = items.map((it) => {
    const name =
      it.item_type === 'ASET'
        ? snapshot.assets.find((a) => a.asset_id === it.sku_id)
        : snapshot.materials.find((m) => m.material_id === it.material_id);
    return {
      pr_item_id: uuid(),
      pr_id: pr.pr_id,
      item_type: it.item_type,
      material_id: it.item_type === 'MATERIAL' ? it.material_id || null : null,
      sku_id: it.item_type === 'ASET' ? it.sku_id || null : null,
      custom_item_name:
        it.custom_item_name?.trim() ||
        (name ? ('asset_name' in name ? `${name.asset_name} ${name.size || ''}` : `${name.material_name} ${name.size || ''}`).trim() : null),
      qty_requested: Number(it.qty_requested),
      unit: it.unit || (it.item_type === 'ASET' ? 'Unit' : 'Pcs'),
    };
  });
  await db.transaction('rw', [db.proc_purchase_requests, db.proc_pr_items], async () => {
    await db.proc_purchase_requests.add(pr);
    await db.proc_pr_items.bulkAdd(rows);
  });
  return pr;
}

export async function reviewPurchaseRequest(
  snapshot: AppDatabaseSnapshot,
  prId: string,
  decision: 'DISETUJUI' | 'DITOLAK'
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Persetujuan PR');
  const pr = snapshot.proc_purchase_requests.find((p) => p.pr_id === prId);
  if (!pr) throw new Error('PR tidak ditemukan.');
  if (pr.status !== 'MENUNGGU_OWNER' && pr.status !== 'DISETUJUI') throw new Error(`PR ${pr.pr_number} sudah ${PR_STATUS_LABEL[pr.status]}.`);
  await db.proc_purchase_requests.update(prId, {
    status: decision,
    reviewed_by: user!.user_id,
    reviewed_at: new Date().toISOString(),
  });
}

/** Hapus PR milik sendiri yang masih menunggu owner (OWNER boleh hapus PR menunggu / ditolak). */
export async function deletePurchaseRequest(snapshot: AppDatabaseSnapshot, prId: string) {
  const user = getActiveUser(snapshot);
  const pr = snapshot.proc_purchase_requests.find((p) => p.pr_id === prId);
  if (!pr || !user) throw new Error('PR tidak ditemukan.');
  const allowed =
    (isOwnerLike(user.role) && ['MENUNGGU_OWNER', 'DITOLAK', 'DISETUJUI'].includes(pr.status)) ||
    (pr.requested_by === user.user_id && pr.status === 'MENUNGGU_OWNER');
  if (!allowed) throw new Error('PR ini tidak bisa dihapus.');
  const items = snapshot.proc_pr_items.filter((i) => i.pr_id === prId).map((i) => i.pr_item_id);
  await db.transaction('rw', [db.proc_purchase_requests, db.proc_pr_items], async () => {
    await db.proc_pr_items.bulkDelete(items);
    await db.proc_purchase_requests.delete(prId);
  });
}

// ---------------------------------------------------------------------------
// Purchase Order (PO) — khusus OWNER
// ---------------------------------------------------------------------------
export interface PoItemInput {
  material_id?: string | null;
  sku_id?: string | null;
  item_name: string;
  qty_ordered: number;
  agreed_unit_price: number;
}

export async function createPurchaseOrder(
  snapshot: AppDatabaseSnapshot,
  input: {
    pr_id?: string | null;
    supplier_id: string;
    project_id?: string | null;
    delivery_warehouse_id?: string | null;
    payment_method: PaymentType;
    tempo_days?: number;
    notes?: string | null;
    items: PoItemInput[];
  }
): Promise<ProcPurchaseOrder> {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Buat Purchase Order');
  const supplier = snapshot.proc_suppliers.find((s) => s.supplier_id === input.supplier_id);
  if (!supplier) throw new Error('Pilih supplier.');
  if (!input.project_id && !input.delivery_warehouse_id) throw new Error('Pilih tujuan kirim (gudang atau proyek).');
  const items = input.items.filter((i) => Number(i.qty_ordered) > 0);
  if (items.length === 0) throw new Error('PO wajib berisi minimal 1 barang dengan jumlah > 0.');
  for (const it of items) {
    if (!it.material_id && !it.sku_id) {
      throw new Error(`"${it.item_name}" belum ditautkan ke Master Aset / Material. Tambahkan dulu di master agar bisa diterima di gudang.`);
    }
  }
  const tempo = input.payment_method === 'TEMPO' ? Math.max(0, Math.floor(Number(input.tempo_days || 0))) : 0;
  const today = getTodayIsoDate();
  const po: ProcPurchaseOrder = {
    po_id: uuid(),
    po_number: nextDocNumber('PO', snapshot.proc_purchase_orders.map((p) => p.po_number)),
    pr_id: input.pr_id || null,
    supplier_id: supplier.supplier_id,
    project_id: input.project_id || null,
    delivery_warehouse_id: input.project_id ? null : input.delivery_warehouse_id || null,
    payment_method: input.payment_method,
    tempo_days: tempo,
    due_date: input.payment_method === 'TEMPO' ? addDaysToDate(today, tempo) : null,
    grand_total: items.reduce((s, i) => s + Number(i.qty_ordered) * Number(i.agreed_unit_price || 0), 0),
    status: 'DRAFT',
    notes: input.notes?.trim() || null,
    created_by: user!.user_id,
    created_at: new Date().toISOString(),
  };
  const rows: ProcPoItem[] = items.map((it) => ({
    po_item_id: uuid(),
    po_id: po.po_id,
    material_id: it.material_id || null,
    sku_id: it.material_id ? null : it.sku_id || null,
    item_name: it.item_name.trim(),
    qty_ordered: Number(it.qty_ordered),
    qty_received: 0,
    agreed_unit_price: Math.max(0, Number(it.agreed_unit_price || 0)),
  }));
  await db.transaction('rw', [db.proc_purchase_orders, db.proc_po_items, db.proc_purchase_requests], async () => {
    await db.proc_purchase_orders.add(po);
    await db.proc_po_items.bulkAdd(rows);
    if (po.pr_id) await db.proc_purchase_requests.update(po.pr_id, { status: 'JADI_PO' });
  });
  return po;
}

export async function setPurchaseOrderStatus(snapshot: AppDatabaseSnapshot, poId: string, status: 'DIKIRIM' | 'DIBATALKAN') {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER'], 'Ubah status PO');
  const po = snapshot.proc_purchase_orders.find((p) => p.po_id === poId);
  if (!po) throw new Error('PO tidak ditemukan.');
  if (status === 'DIKIRIM' && po.status !== 'DRAFT') throw new Error('Hanya PO Draft yang bisa dikirim.');
  if (status === 'DIBATALKAN') {
    if (!['DRAFT', 'DIKIRIM'].includes(po.status)) throw new Error('PO yang sudah ada penerimaan tidak bisa dibatalkan.');
    if (getPoPendingTransitQty(snapshot, poId) > 0) throw new Error('Masih ada kiriman PO ini yang menunggu Cross-Check.');
  }
  await db.transaction('rw', [db.proc_purchase_orders, db.proc_purchase_requests], async () => {
    await db.proc_purchase_orders.update(poId, { status });
    // PR kembali ke "Disetujui" agar bisa dibuatkan PO baru
    if (status === 'DIBATALKAN' && po.pr_id) await db.proc_purchase_requests.update(po.pr_id, { status: 'DISETUJUI' });
  });
}

export function getPoItems(snapshot: AppDatabaseSnapshot, poId: string): ProcPoItem[] {
  return snapshot.proc_po_items.filter((i) => i.po_id === poId);
}

/** Jumlah baris PO yang sudah dikirim lewat Masuk Suplier tetapi belum di-cross-check (satuan PO). */
export function getPoItemPendingQty(snapshot: AppDatabaseSnapshot, item: ProcPoItem): number {
  if (item.sku_id) {
    return snapshot.asset_movements.filter((m) => m.po_item_id === item.po_item_id && m.crosscheck_status === 'MENUNGGU_CROSSCHECK').length;
  }
  const mat = snapshot.materials.find((m) => m.material_id === item.material_id);
  const perUnit = mat ? Math.max(1, convertToBasePcs(mat, 1, mat.purchase_unit)) : 1;
  const base = snapshot.material_transactions
    .filter((t) => t.po_item_id === item.po_item_id && t.crosscheck_status === 'MENUNGGU_CROSSCHECK')
    .reduce((s, t) => s + Number(t.qty_sent ?? t.quantity ?? 0), 0);
  return Math.round((base / perUnit) * 100) / 100;
}

function getPoPendingTransitQty(snapshot: AppDatabaseSnapshot, poId: string): number {
  return getPoItems(snapshot, poId).reduce((s, it) => s + getPoItemPendingQty(snapshot, it), 0);
}

/** Sisa yang belum terkirim = dipesan − diterima − masih dalam perjalanan. */
export function getPoItemRemaining(snapshot: AppDatabaseSnapshot, item: ProcPoItem): number {
  return Math.max(0, Number(item.qty_ordered) - Number(item.qty_received || 0) - getPoItemPendingQty(snapshot, item));
}

/** PO aktif yang bisa ditautkan di Masuk Suplier (DIKIRIM / DITERIMA_SEBAGIAN). */
export function getReceivablePurchaseOrders(snapshot: AppDatabaseSnapshot): ProcPurchaseOrder[] {
  return snapshot.proc_purchase_orders.filter((p) => p.status === 'DIKIRIM' || p.status === 'DITERIMA_SEBAGIAN');
}

export function getPoDestinationName(snapshot: AppDatabaseSnapshot, po: ProcPurchaseOrder): string {
  if (po.project_id) return getProjectName(snapshot, po.project_id);
  const wh = snapshot.warehouses.find((w) => w.warehouse_id === po.delivery_warehouse_id);
  return wh?.warehouse_name || getWarehouses(snapshot)[0]?.warehouse_name || 'Gudang Utama';
}

export function getSupplierName(snapshot: AppDatabaseSnapshot, supplierId: string | null | undefined): string {
  return snapshot.proc_suppliers.find((s) => s.supplier_id === supplierId)?.supplier_name || '-';
}

/** Nomor WA Indonesia → format wa.me (08xx → 628xx). */
export function normalizeWhatsapp(phone: string | null | undefined): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

/** Rincian PO dalam teks (untuk share WhatsApp / salin). Harga mengikuti izin lihat harga user. */
export function buildPoShareText(snapshot: AppDatabaseSnapshot, po: ProcPurchaseOrder): string {
  const sup = snapshot.proc_suppliers.find((s) => s.supplier_id === po.supplier_id);
  const items = getPoItems(snapshot, po.po_id);
  const unitOf = (it: ProcPoItem) =>
    it.sku_id ? 'Unit' : snapshot.materials.find((m) => m.material_id === it.material_id)?.purchase_unit || '';
  const lines = [
    `*PURCHASE ORDER ${po.po_number}*`,
    `Tanggal: ${po.created_at.slice(0, 10)}`,
    `Kepada: ${sup?.supplier_name || '-'}${sup?.pic_name ? ` (${sup.pic_name})` : ''}`,
    `Kirim ke: ${getPoDestinationName(snapshot, po)}`,
    '',
    ...items.map(
      (it, i) =>
        `${i + 1}. ${it.item_name} — ${it.qty_ordered} ${unitOf(it)} @ ${formatRupiah(it.agreed_unit_price)} = ${formatRupiah(
          it.qty_ordered * it.agreed_unit_price
        )}`
    ),
    '',
    `*Total: ${formatRupiah(po.grand_total)}*`,
    `Pembayaran: ${PAYMENT_LABEL[po.payment_method]}${
      po.payment_method === 'TEMPO' ? ` ${po.tempo_days} hari (jatuh tempo ${po.due_date || '-'})` : ''
    }`,
    po.notes ? `Catatan: ${po.notes}` : '',
    '',
    'Mohon sertakan nomor PO pada surat jalan / nota. Terima kasih.',
  ];
  return lines.filter((l, i, arr) => !(l === '' && arr[i - 1] === '')).join('\n');
}

export function buildPoWhatsappUrl(snapshot: AppDatabaseSnapshot, po: ProcPurchaseOrder): string {
  const sup = snapshot.proc_suppliers.find((s) => s.supplier_id === po.supplier_id);
  const phone = normalizeWhatsapp(sup?.whatsapp_phone);
  const text = encodeURIComponent(buildPoShareText(snapshot, po));
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}
