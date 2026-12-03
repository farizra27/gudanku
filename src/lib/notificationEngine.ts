/**
 * Update 3 Des 2026 — Notifikasi top bar.
 * Notifikasi TIDAK punya tabel sendiri: dibentuk dari data yang sudah ada (mutasi, status aset,
 * suplier, task & progres kerja) dalam 7 hari terakhir. Isi untuk ADMIN & OWNER sama (semua jenis);
 * Staff Gudang: mutasi, aset/barang, suplier; Mandor: task, progres kerja & mutasi yang menyangkut proyek.
 *
 * Tanda "sudah dibaca" = 1 waktu per akun (notif terbaru yang sudah dilihat):
 *   - localStorage gk_notif_read_at_by_user (per user, langsung berlaku di HP ini)
 *   - app_accounts.notif_read_at (mode online, lewat rpc gk_set_my_notif_read_at → ikut di HP lain)
 */
import type { AppDatabaseSnapshot, MaterialRecord, UserRole } from '@/types/database';
import { isOwnerLike } from '@/lib/roles';
import { inboundBatchTitle } from '@/lib/entrySource';
import { getBaseUnitLabel } from '@/lib/inventoryEngine';

export type NotifKind = 'MUTASI' | 'ASET' | 'SUPLIER' | 'OPNAME' | 'TASK' | 'PROGRES';

/** Update 3 Des 2026 (malam): ikon kanan card notifikasi. */
export type NotifIcon = 'IN' | 'OUT' | 'STATUS' | 'OPNAME' | 'TASK' | 'DOC';

export interface NotifItem {
  name: string;
  spec: string | null; // spesifikasi / ukuran
  color: string | null;
  qty: string;
  unit: string;
}

export interface AppNotification {
  id: string;
  at: string; // ISO — waktu kejadian (dipakai urutan & kelompok per hari)
  /** Aktivitas terakhir (mis. cross-check selesai) — dipakai tanda "baru". Kosong = sama dengan `at`. */
  updatedAt?: string;
  kind: NotifKind;
  icon: NotifIcon;
  title: string; // tanpa ID
  refId?: string | null; // ID batch / unit / dokumen
  items?: NotifItem[];
  moreItems?: number;
  receiver?: string | null;
  receiverPending?: boolean;
  route?: { from: string; to: string } | null;
  detail: string;
  href: string;
  /** Proyek yang terkait (dipakai filter Mandor untuk mutasi & opname). */
  projectRelated?: boolean;
}

export const NOTIF_WINDOW_DAYS = 7;
/** Jumlah barang yang ditampilkan per card (sisanya "+N barang lainnya"). */
export const NOTIF_ITEMS_SHOWN = 2;

export const NOTIF_KIND_LABEL: Record<NotifKind, string> = {
  MUTASI: 'Mutasi',
  ASET: 'Aset',
  SUPLIER: 'Barang Masuk',
  OPNAME: 'Opname',
  TASK: 'Task',
  PROGRES: 'Progres',
};

export function notifKindsForRole(role: UserRole | string | null | undefined): NotifKind[] {
  if (isOwnerLike(role)) return ['MUTASI', 'ASET', 'SUPLIER', 'OPNAME', 'TASK', 'PROGRES'];
  if (role === 'ADMIN_GUDANG') return ['MUTASI', 'ASET', 'SUPLIER', 'OPNAME'];
  if (role === 'MANDOR') return ['MUTASI', 'OPNAME', 'TASK', 'PROGRES'];
  return [];
}

const BATCH_LABEL: Record<string, string> = {
  KELUAR_PROYEK: 'Kirim Barang ke Proyek',
  RETUR_PROYEK: 'Retur ke Gudang',
  TRANSFER_PROYEK: 'Transfer Antar Proyek',
  TRANSFER_GUDANG: 'Transfer antar Gudang',
  MASUK_SUPPLIER: 'Barang Masuk dari Suplier',
};

function toIso(v: string | null | undefined): string | null {
  if (!v) return null;
  // Tanggal tanpa jam (YYYY-MM-DD) dianggap pukul 07.00 waktu lokal agar urutannya wajar.
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T07:00:00`).toISOString();
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function fmtNum(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

function cleanSpec(v: string | null | undefined): string | null {
  const t = (v || '').trim();
  return t && t !== '-' ? t : null;
}

function cleanColor(v: string | null | undefined): string | null {
  const t = (v || '').trim();
  return t && t.toLowerCase() !== 'standar' ? t : null;
}

export function buildNotifications(
  snapshot: AppDatabaseSnapshot,
  role: UserRole | string | null | undefined,
  now: Date = new Date()
): AppNotification[] {
  const kinds = new Set(notifKindsForRole(role));
  if (kinds.size === 0) return [];
  const since = new Date(now.getTime() - NOTIF_WINDOW_DAYS * 86_400_000).toISOString();
  const out: AppNotification[] = [];
  const push = (n: Omit<AppNotification, 'at'> & { at: string | null | undefined }) => {
    const at = toIso(n.at);
    if (!at || !kinds.has(n.kind)) return;
    const upd = toIso(n.updatedAt) || at;
    if (upd < since) return;
    out.push({ ...n, at, updatedAt: upd > at ? upd : undefined });
  };
  const userName = (id: string | null | undefined) =>
    (id && snapshot.users.find((u) => u.user_id === id)?.full_name) || id || '-';
  const assetById = new Map(snapshot.assets.map((a) => [a.asset_id, a]));
  const unitById = new Map(snapshot.asset_units.map((u) => [u.unit_id, u]));
  const matById = new Map<string, MaterialRecord>(snapshot.materials.map((m) => [m.material_id, m]));
  const projectName = (id: string | null | undefined) => snapshot.projects.find((p) => p.project_id === id)?.project_name || '';
  const assetItem = (assetId: string | null | undefined, unitId?: string | null): NotifItem => {
    const a = assetById.get(assetId || '');
    const u = unitId ? unitById.get(unitId) : undefined;
    return { name: a?.asset_name || assetId || 'Aset', spec: cleanSpec(a?.size), color: cleanColor(u?.color), qty: '1', unit: 'Unit' };
  };
  const materialItem = (mat: MaterialRecord | undefined, materialId: string, qty: number): NotifItem => ({
    name: mat?.material_name || materialId,
    spec: cleanSpec(mat?.size),
    color: cleanColor(mat?.color_motif),
    qty: fmtNum(qty),
    unit: getBaseUnitLabel(mat),
  });

  // Barang per batch (aset dikelompokkan per SKU + warna, material per jenis)
  const assetMovByBatch = new Map<string, typeof snapshot.asset_movements>();
  for (const m of snapshot.asset_movements || []) {
    if (!m.batch_id) continue;
    const list = assetMovByBatch.get(m.batch_id) || [];
    list.push(m);
    assetMovByBatch.set(m.batch_id, list);
  }
  const matTrxByBatch = new Map<string, typeof snapshot.material_transactions>();
  for (const t of snapshot.material_transactions || []) {
    if (!t.batch_id) continue;
    const list = matTrxByBatch.get(t.batch_id) || [];
    list.push(t);
    matTrxByBatch.set(t.batch_id, list);
  }
  const batchItems = (batchId: string): NotifItem[] => {
    const items: NotifItem[] = [];
    const assetGroups = new Map<string, NotifItem>();
    for (const m of assetMovByBatch.get(batchId) || []) {
      const it = assetItem(m.asset_id, m.unit_id);
      const key = `${m.asset_id}|${it.color || ''}`;
      const prev = assetGroups.get(key);
      const qty = Math.max(1, Number(m.qty_sent ?? m.qty_moved ?? 1));
      if (prev) prev.qty = fmtNum(Number(prev.qty) + qty);
      else assetGroups.set(key, { ...it, qty: fmtNum(qty) });
    }
    items.push(...assetGroups.values());
    const matGroups = new Map<string, { mat: MaterialRecord | undefined; id: string; qty: number }>();
    for (const t of matTrxByBatch.get(batchId) || []) {
      const g = matGroups.get(t.material_id) || { mat: matById.get(t.material_id), id: t.material_id, qty: 0 };
      g.qty += Math.abs(Number(t.qty_sent ?? t.quantity ?? 0));
      matGroups.set(t.material_id, g);
    }
    for (const g of matGroups.values()) items.push(materialItem(g.mat, g.id, g.qty));
    return items;
  };
  const withItems = (items: NotifItem[]) => ({
    items: items.slice(0, NOTIF_ITEMS_SHOWN),
    moreItems: Math.max(0, items.length - NOTIF_ITEMS_SHOWN),
  });

  // --- Mutasi & Barang Masuk (surat jalan / batch). Cross-check digabung ke card batch. ---
  for (const b of snapshot.surat_jalan_batches || []) {
    const isSupplier = b.batch_type === 'MASUK_SUPPLIER';
    const from = b.origin_location || (isSupplier ? b.handed_by : '') || '';
    const to = b.destination_location || projectName(b.project_id) || '';
    const items = batchItems(b.batch_id);
    const pending = b.crosscheck_status === 'MENUNGGU_CROSSCHECK';
    push({
      id: `batch-${b.batch_id}`,
      at: b.created_at,
      updatedAt: b.crosscheck_at || undefined,
      kind: isSupplier ? 'SUPLIER' : 'MUTASI',
      icon: isSupplier || b.batch_type === 'RETUR_PROYEK' ? 'IN' : 'OUT',
      title: isSupplier ? inboundBatchTitle(b) : BATCH_LABEL[b.batch_type] || 'Mutasi Barang',
      refId: b.batch_id,
      ...withItems(items),
      receiver: pending ? null : b.crosscheck_pic_name || (isSupplier ? b.received_by : null) || null,
      receiverPending: pending,
      route: from || to ? { from: from || '-', to: to || '-' } : null,
      detail: items.length === 0 ? b.items_summary || `${b.total_units_moved || 0} unit/item` : '',
      href: isSupplier ? '/mutasi-barang?tab=supplier' : '/mutasi-barang?tab=riwayat',
      projectRelated: b.batch_type !== 'TRANSFER_GUDANG' && !isSupplier,
    });
  }
  for (const d of snapshot.unloading_discrepancies || []) {
    push({
      id: `disc-${d.discrepancy_id}`,
      at: d.created_at,
      kind: 'MUTASI',
      icon: 'STATUS',
      title: d.discrepancy_type === 'RUSAK_SAAT_BONGKAR' ? 'Barang rusak saat bongkar muat' : 'Barang kurang kirim',
      refId: d.mutation_id,
      detail: `Selisih ${Math.abs(d.qty_variance)}`,
      href: '/mutasi-barang?tab=crosscheck',
    });
  }

  // --- Status Aset (servis / sehat / rusak / hilang) ---
  for (const r of snapshot.asset_disposal_requests || []) {
    push({
      id: `disp-${r.request_id}`,
      at: r.created_at,
      kind: 'ASET',
      icon: 'STATUS',
      title: `Pengajuan status ${r.requested_status}`,
      refId: r.unit_id || r.asset_id,
      items: [assetItem(r.asset_id, r.unit_id)],
      detail: `Diajukan oleh ${userName(r.requested_by)}`,
      href: '/mutasi-barang?tab=approvals',
    });
    if (r.reviewed_at && r.approval_status !== 'PENDING') {
      push({
        id: `disp-rv-${r.request_id}`,
        at: r.reviewed_at,
        kind: 'ASET',
        icon: 'STATUS',
        title: `Status ${r.requested_status} ${r.approval_status === 'APPROVED' ? 'disetujui' : 'ditolak'}`,
        refId: r.unit_id || r.asset_id,
        items: [assetItem(r.asset_id, r.unit_id)],
        detail: '',
        href: r.unit_id ? `/detail-barang/${encodeURIComponent(r.unit_id)}` : '/aset',
      });
    }
  }
  for (const r of snapshot.asset_repairs || []) {
    const waiting = r.approval_status === 'MENUNGGU_ACC_OWNER';
    push({
      id: `rep-${r.repair_id}`,
      at: r.created_at,
      kind: 'ASET',
      icon: 'STATUS',
      title: waiting ? 'Servis menunggu ACC' : 'Servis aset dicatat',
      refId: r.unit_id,
      items: [assetItem(r.asset_id, r.unit_id)],
      detail: r.repair_place ? `Tempat servis: ${r.repair_place}` : '',
      href: waiting ? '/mutasi-barang?tab=approvals' : `/detail-barang/${encodeURIComponent(r.unit_id)}`,
    });
    if (r.approved_at && (r.approval_status === 'APPROVED' || r.approval_status === 'REJECTED')) {
      push({
        id: `rep-rv-${r.repair_id}`,
        at: r.approved_at,
        kind: 'ASET',
        icon: 'STATUS',
        title: r.approval_status === 'APPROVED' ? 'Servis di-ACC, aset kembali Sehat' : 'Servis ditolak',
        refId: r.unit_id,
        items: [assetItem(r.asset_id, r.unit_id)],
        detail: '',
        href: `/detail-barang/${encodeURIComponent(r.unit_id)}`,
      });
    }
  }

  // --- Opname material (gudang & proyek) ---
  for (const t of snapshot.material_transactions || []) {
    if (t.trx_type !== 'OPNAME_PROYEK' && t.trx_type !== 'PENYESUAIAN_OPNAME') continue;
    const isProject = t.trx_type === 'OPNAME_PROYEK';
    const mat = matById.get(t.material_id);
    const diff = Number(t.quantity || 0);
    const it = materialItem(mat, t.material_id, Math.abs(diff));
    push({
      id: `opn-${t.trx_id}`,
      at: t.created_at,
      kind: 'OPNAME',
      icon: 'OPNAME',
      title: isProject ? 'Opname Material Proyek' : 'Opname Material Gudang',
      refId: t.batch_id || null,
      items: [{ ...it, qty: `${diff < 0 ? '-' : diff > 0 ? '+' : ''}${it.qty}` }],
      receiver: null,
      route: null,
      detail: [isProject ? projectName(t.project_id) : '', t.task_name ? `Task: ${t.task_name}` : '', `Oleh ${userName(t.pic_user_id)}`]
        .filter(Boolean)
        .join(' · '),
      href: '/riwayat-opname',
      projectRelated: isProject,
    });
  }

  // --- Permintaan Pembelian / PO ---
  for (const pr of snapshot.proc_purchase_requests || []) {
    push({
      id: `pr-${pr.pr_id}`,
      at: pr.created_at,
      kind: 'SUPLIER',
      icon: 'DOC',
      title: 'Permintaan Pembelian',
      refId: pr.pr_number,
      detail: [projectName(pr.project_id), `Oleh ${userName(pr.requested_by)}`].filter(Boolean).join(' · '),
      href: '/pembelian',
    });
  }
  for (const po of snapshot.proc_purchase_orders || []) {
    const sup = (snapshot.proc_suppliers || []).find((x) => x.supplier_id === po.supplier_id);
    push({
      id: `po-${po.po_id}`,
      at: po.created_at,
      kind: 'SUPLIER',
      icon: 'DOC',
      title: 'Purchase Order dibuat',
      refId: po.po_number,
      detail: [sup?.supplier_name, projectName(po.project_id)].filter(Boolean).join(' · '),
      href: '/pembelian',
    });
  }

  // --- Task & Progres Kerja ---
  const instById = new Map(snapshot.project_progress_instances.map((i) => [i.instance_id, i]));
  for (const t of snapshot.project_task_checklists) {
    if (!t.is_done || !t.completed_at) continue;
    const inst = instById.get(t.instance_id);
    push({
      id: `task-${t.checklist_id}-${t.completed_at}`,
      at: t.completed_at,
      kind: 'TASK',
      icon: 'TASK',
      title: `Task selesai: ${t.task_name}`,
      detail: [projectName(inst?.project_id), t.completed_by ? `Oleh ${userName(t.completed_by)}` : ''].filter(Boolean).join(' · '),
      href: inst ? `/proyek/tasks?project=${encodeURIComponent(inst.project_id)}` : '/proyek/tasks',
    });
  }
  for (const i of snapshot.project_progress_instances) {
    push({
      id: `phase-start-${i.instance_id}`,
      at: i.started_at,
      kind: 'PROGRES',
      icon: 'TASK',
      title: `Fase ${i.sequence_order} dimulai: ${i.progress_name}`,
      detail: projectName(i.project_id),
      href: `/proyek/${encodeURIComponent(i.project_id)}`,
    });
    if (i.owner_confirmed_at && i.status === 'SELESAI') {
      push({
        id: `phase-done-${i.instance_id}`,
        at: i.owner_confirmed_at,
        kind: 'PROGRES',
        icon: 'TASK',
        title: `Fase ${i.sequence_order} selesai: ${i.progress_name}`,
        detail: projectName(i.project_id),
        href: `/proyek/${encodeURIComponent(i.project_id)}`,
      });
    }
  }

  const filtered =
    role === 'MANDOR' ? out.filter((n) => (n.kind !== 'MUTASI' && n.kind !== 'OPNAME') || n.projectRelated) : out;
  return filtered.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 150);
}

/** Waktu aktivitas terakhir notifikasi (dipakai tanda "baru"). */
export function notifActivityAt(n: AppNotification): string {
  return n.updatedAt && n.updatedAt > n.at ? n.updatedAt : n.at;
}

/** Label kelompok per hari: "Hari ini", "Kemarin", atau "Senin, 1 Des 2026". */
export function notifDayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const key = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  if (key(d) === key(now)) return 'Hari ini';
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (key(d) === key(y)) return 'Kemarin';
  return d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
}

// ---------------------------------------------------------------------------
// Tanda sudah dibaca (per user)
// ---------------------------------------------------------------------------
const READ_KEY = 'gk_notif_read_at_by_user';

export function getLocalNotifReadAt(userId: string | null | undefined): string | null {
  if (!userId || typeof window === 'undefined') return null;
  try {
    const map = JSON.parse(window.localStorage.getItem(READ_KEY) || '{}') as Record<string, string>;
    return map[userId] || null;
  } catch {
    return null;
  }
}

export function setLocalNotifReadAt(userId: string, readAt: string) {
  if (typeof window === 'undefined') return;
  try {
    const map = JSON.parse(window.localStorage.getItem(READ_KEY) || '{}') as Record<string, string>;
    if (map[userId] && map[userId] >= readAt) return;
    map[userId] = readAt;
    window.localStorage.setItem(READ_KEY, JSON.stringify(map));
  } catch {
    /* abaikan (mode privat) */
  }
}

export function maxIso(...vals: Array<string | null | undefined>): string | null {
  return vals.filter((v): v is string => Boolean(v)).sort().pop() || null;
}
