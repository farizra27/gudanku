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
import type { AppDatabaseSnapshot, UserRole } from '@/types/database';
import { isOwnerLike } from '@/lib/roles';

export type NotifKind = 'MUTASI' | 'ASET' | 'SUPLIER' | 'TASK' | 'PROGRES';

export interface AppNotification {
  id: string;
  at: string; // ISO
  kind: NotifKind;
  title: string;
  detail: string;
  href: string;
  /** Proyek yang terkait (dipakai filter Mandor untuk mutasi). */
  projectRelated?: boolean;
}

export const NOTIF_WINDOW_DAYS = 7;

export const NOTIF_KIND_LABEL: Record<NotifKind, string> = {
  MUTASI: 'Mutasi',
  ASET: 'Aset / Barang',
  SUPLIER: 'Suplier',
  TASK: 'Task',
  PROGRES: 'Progres Kerja',
};

export function notifKindsForRole(role: UserRole | string | null | undefined): NotifKind[] {
  if (isOwnerLike(role)) return ['MUTASI', 'ASET', 'SUPLIER', 'TASK', 'PROGRES'];
  if (role === 'ADMIN_GUDANG') return ['MUTASI', 'ASET', 'SUPLIER'];
  if (role === 'MANDOR') return ['MUTASI', 'TASK', 'PROGRES'];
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
    if (!at || at < since || !kinds.has(n.kind)) return;
    out.push({ ...n, at });
  };
  const userName = (id: string | null | undefined) =>
    (id && snapshot.users.find((u) => u.user_id === id)?.full_name) || id || '-';
  const assetName = (assetId: string | null | undefined, unitId?: string | null) => {
    const a = snapshot.assets.find((x) => x.asset_id === assetId);
    return `${a?.asset_name || assetId || 'Aset'}${unitId ? ` (${unitId})` : ''}`;
  };
  const projectName = (id: string | null | undefined) => snapshot.projects.find((p) => p.project_id === id)?.project_name || '';

  // --- Mutasi & Suplier (surat jalan / batch) ---
  for (const b of snapshot.surat_jalan_batches || []) {
    const isSupplier = b.batch_type === 'MASUK_SUPPLIER';
    const route = [b.origin_location, b.destination_location].filter(Boolean).join(' → ');
    const items = b.items_summary || `${b.total_units_moved || 0} unit/item`;
    push({
      id: `batch-${b.batch_id}`,
      at: b.created_at,
      kind: isSupplier ? 'SUPLIER' : 'MUTASI',
      title: `${BATCH_LABEL[b.batch_type] || 'Mutasi'} · ${b.batch_id}`,
      detail: [route, items].filter(Boolean).join(' · '),
      href: isSupplier ? '/mutasi-barang?tab=supplier' : '/mutasi-barang?tab=riwayat',
      projectRelated: b.batch_type !== 'TRANSFER_GUDANG' && !isSupplier,
    });
    if (b.crosscheck_at) {
      push({
        id: `batch-cc-${b.batch_id}`,
        at: b.crosscheck_at,
        kind: isSupplier ? 'SUPLIER' : 'MUTASI',
        title: `Cross-Check selesai · ${b.batch_id}`,
        detail: [b.destination_location, b.crosscheck_pic_name ? `oleh ${b.crosscheck_pic_name}` : ''].filter(Boolean).join(' · '),
        href: '/mutasi-barang?tab=riwayat',
        projectRelated: b.batch_type !== 'TRANSFER_GUDANG' && !isSupplier,
      });
    }
  }
  for (const d of snapshot.unloading_discrepancies || []) {
    push({
      id: `disc-${d.discrepancy_id}`,
      at: d.created_at,
      kind: 'MUTASI',
      title: d.discrepancy_type === 'RUSAK_SAAT_BONGKAR' ? 'Barang rusak saat bongkar muat' : 'Barang kurang kirim',
      detail: `${d.mutation_id} · selisih ${Math.abs(d.qty_variance)}`,
      href: '/mutasi-barang?tab=crosscheck',
    });
  }

  // --- Status Aset / Barang ---
  for (const r of snapshot.asset_disposal_requests || []) {
    push({
      id: `disp-${r.request_id}`,
      at: r.created_at,
      kind: 'ASET',
      title: `Pengajuan status ${r.requested_status}`,
      detail: `${assetName(r.asset_id, r.unit_id)} · ${userName(r.requested_by)}`,
      href: '/mutasi-barang?tab=approvals',
    });
    if (r.reviewed_at && r.approval_status !== 'PENDING') {
      push({
        id: `disp-rv-${r.request_id}`,
        at: r.reviewed_at,
        kind: 'ASET',
        title: `Status ${r.requested_status} ${r.approval_status === 'APPROVED' ? 'disetujui' : 'ditolak'}`,
        detail: assetName(r.asset_id, r.unit_id),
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
      title: waiting ? 'Servis menunggu ACC' : 'Servis aset dicatat',
      detail: `${assetName(r.asset_id, r.unit_id)} · ${r.repair_place}`,
      href: waiting ? '/mutasi-barang?tab=approvals' : `/detail-barang/${encodeURIComponent(r.unit_id)}`,
    });
    if (r.approved_at && (r.approval_status === 'APPROVED' || r.approval_status === 'REJECTED')) {
      push({
        id: `rep-rv-${r.repair_id}`,
        at: r.approved_at,
        kind: 'ASET',
        title: `Servis ${r.approval_status === 'APPROVED' ? 'di-ACC' : 'ditolak'}`,
        detail: assetName(r.asset_id, r.unit_id),
        href: `/detail-barang/${encodeURIComponent(r.unit_id)}`,
      });
    }
  }

  // --- Suplier (PR / PO) ---
  for (const pr of snapshot.proc_purchase_requests || []) {
    push({
      id: `pr-${pr.pr_id}`,
      at: pr.created_at,
      kind: 'SUPLIER',
      title: `Permintaan Pembelian ${pr.pr_number}`,
      detail: [projectName(pr.project_id), userName(pr.requested_by)].filter(Boolean).join(' · '),
      href: '/pembelian',
    });
  }
  for (const po of snapshot.proc_purchase_orders || []) {
    const sup = (snapshot.proc_suppliers || []).find((s) => s.supplier_id === po.supplier_id);
    push({
      id: `po-${po.po_id}`,
      at: po.created_at,
      kind: 'SUPLIER',
      title: `PO ${po.po_number} dibuat`,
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
      title: `Task selesai: ${t.task_name}`,
      detail: [projectName(inst?.project_id), t.completed_by ? userName(t.completed_by) : ''].filter(Boolean).join(' · '),
      href: inst ? `/proyek/tasks?project=${encodeURIComponent(inst.project_id)}` : '/proyek/tasks',
    });
  }
  for (const i of snapshot.project_progress_instances) {
    push({
      id: `phase-start-${i.instance_id}`,
      at: i.started_at,
      kind: 'PROGRES',
      title: `Fase ${i.sequence_order} dimulai: ${i.progress_name}`,
      detail: projectName(i.project_id),
      href: `/proyek/${encodeURIComponent(i.project_id)}`,
    });
    if (i.owner_confirmed_at && i.status === 'SELESAI') {
      push({
        id: `phase-done-${i.instance_id}`,
        at: i.owner_confirmed_at,
        kind: 'PROGRES',
        title: `Fase ${i.sequence_order} selesai: ${i.progress_name}`,
        detail: projectName(i.project_id),
        href: `/proyek/${encodeURIComponent(i.project_id)}`,
      });
    }
  }

  const filtered = role === 'MANDOR' ? out.filter((n) => n.kind !== 'MUTASI' || n.projectRelated) : out;
  return filtered.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 150);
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
