'use client';

/**
 * Update 3 Des 2026 — panel di top bar:
 *  - PendingSyncPanel: daftar data yang Belum Online (belum terkirim ke cloud), dikelompokkan per jenis.
 *    Pengiriman otomatis tetap berjalan; tombol "Kirim Sekarang" berubah jadi "Sudah Terkirim Otomatis"
 *    bila antrean habis terkirim sendiri.
 *  - NotificationBell: aktivitas 7 hari terakhir (lihat notificationEngine.ts).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  FileText,
  SlidersHorizontal,
  Wrench,
  CheckCircle2,
  ClipboardCheck,
  CloudUpload,
  RefreshCw,
  X,
} from 'lucide-react';
import { db } from '@/lib/dexieDb';
import { onSyncStatus } from '@/lib/syncEngine';
import { getRecentOnline, RECENT_ONLINE_HOURS, type RecentOnlineEntry } from '@/lib/recentOnline';
import { saveMyNotifReadAtOnline } from '@/lib/onlineAuth';
import {
  NOTIF_KIND_LABEL,
  NOTIF_WINDOW_DAYS,
  buildNotifications,
  getLocalNotifReadAt,
  maxIso,
  notifActivityAt,
  notifDayLabel,
  setLocalNotifReadAt,
  type AppNotification,
  type NotifIcon,
  type NotifKind,
} from '@/lib/notificationEngine';
import { useAppData } from '@/context/AppDataContext';
import type { AppDatabaseSnapshot } from '@/types/database';

// ---------------------------------------------------------------------------
// Kerangka panel (melayang di bawah top bar, menutup saat ketuk di luar)
// ---------------------------------------------------------------------------
function TopPanel({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Portal ke <body>: top bar memakai backdrop-blur (membuat containing block baru untuk position: fixed).
  if (typeof document === 'undefined') return null;
  return createPortal(
    <>
      <div className="fixed inset-0 z-40 bg-black/10" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-label={title}
        className="fixed inset-x-3 top-[calc(var(--gk-topbar-h,56px)+6px)] z-50 flex max-h-[72vh] flex-col overflow-hidden rounded-card border border-slate-200 bg-white shadow-lg sm:left-auto sm:right-6 sm:w-[25rem]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="grid h-9 w-9 place-items-center rounded-control text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </>,
    document.body
  );
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `Hari ini ${time}`;
  return `${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} ${time}`;
}

// ---------------------------------------------------------------------------
// Data Belum Online
// ---------------------------------------------------------------------------
const TABLE_GROUP: Record<string, string> = {
  surat_jalan_batches: 'Mutasi / Transfer',
  asset_movements: 'Mutasi / Transfer',
  material_transactions: 'Mutasi / Opname Material',
  material_stocks: 'Stok Material',
  assets: 'Master Aset',
  asset_units: 'Unit Aset',
  materials: 'Master Material',
  asset_disposal_requests: 'Status Aset',
  asset_repairs: 'Servis Aset',
  projects: 'Proyek',
  project_progress_instances: 'Progres Kerja',
  project_task_checklists: 'Task Proyek',
  task_masters: 'Master Task',
  task_master_requirements: 'Master Task',
  work_progress_masters: 'Master Progres Kerja',
  progress_task_mappings: 'Master Progres Kerja',
  proc_suppliers: 'Suplier',
  proc_purchase_requests: 'Pembelian',
  proc_pr_items: 'Pembelian',
  proc_purchase_orders: 'Pembelian',
  proc_po_items: 'Pembelian',
  proc_po_receipt_links: 'Pembelian',
  unloading_discrepancies: 'Cross-Check',
  users: 'Pengguna',
  room_masters: 'Master Ruangan & Area',
  subtask_masters: 'Master Sub-task',
  floor_masters: 'Master Lantai',
  project_rooms: 'Ruangan Proyek',
};

const NAME_FIELDS = [
  'task_name',
  'asset_name',
  'material_name',
  'project_name',
  'progress_name',
  'room_name',
  'subtask_name',
  'floor_name',
  'supplier_name',
  'full_name',
  'warehouse_name',
  'item_name',
  'items_summary',
  'pr_number',
  'po_number',
  'unit_id',
  'batch_id',
];

interface PendingRow {
  key: string;
  group: string;
  label: string;
  at: string;
}

function describeRow(snapshot: AppDatabaseSnapshot, table: string, rowId: string): string {
  const list = (snapshot as unknown as Record<string, unknown>)[table];
  if (Array.isArray(list)) {
    let pk = '';
    try {
      pk = String(db.table(table).schema.primKey.keyPath || '');
    } catch {
      pk = '';
    }
    const row = list.find((r) => r && pk && String((r as Record<string, unknown>)[pk]) === rowId) as
      | Record<string, unknown>
      | undefined;
    if (row) {
      for (const f of NAME_FIELDS) {
        const v = row[f];
        if (typeof v === 'string' && v.trim()) return f === 'unit_id' || f === 'batch_id' ? v : `${v}`;
      }
    }
  }
  return rowId.length > 18 ? `${rowId.slice(0, 8)}…` : rowId;
}

export function PendingSyncPanel({ onClose }: { onClose: () => void }) {
  const { snapshot, onlineMode, online, triggerSyncNow } = useAppData();
  const [outbox, setOutbox] = useState<Array<{ key: string; table_name: string; row_id: string; queued_at: string }>>([]);
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentManually, setSentManually] = useState(false);
  // Update 4 Des 2026: data yang tadinya Belum Online lalu sudah terkirim (per HP, 24 jam)
  const [recent, setRecent] = useState<RecentOnlineEntry[]>([]);

  useEffect(() => {
    if (!onlineMode) return;
    let alive = true;
    const load = () => {
      setRecent(getRecentOnline());
      void db.sync_outbox
        .orderBy('queued_at')
        .reverse()
        .toArray()
        .then((rows) => {
          if (!alive) return;
          setOutbox(rows);
          setLoaded(true);
        })
        .catch(() => setLoaded(true));
    };
    load();
    const off = onSyncStatus(load);
    const id = window.setInterval(load, 4000);
    return () => {
      alive = false;
      off();
      window.clearInterval(id);
    };
  }, [onlineMode]);

  const rows: PendingRow[] = useMemo(() => {
    if (!snapshot) return [];
    if (onlineMode) {
      return outbox.map((e) => ({
        key: e.key,
        group: TABLE_GROUP[e.table_name] || 'Data lain',
        label: describeRow(snapshot, e.table_name, e.row_id),
        at: e.queued_at,
      }));
    }
    return snapshot.offline_sync_queue
      .filter((q) => q.status === 'PENDING' || q.status === 'ERROR')
      .map((q) => ({
        key: q.queue_id,
        group: q.status === 'ERROR' ? 'Gagal terkirim' : q.action_type.replace(/_/g, ' '),
        label: q.summary,
        at: q.created_at,
      }));
  }, [snapshot, onlineMode, outbox]);

  const groups = useMemo(() => {
    const m = new Map<string, PendingRow[]>();
    for (const r of rows) m.set(r.group, [...(m.get(r.group) || []), r]);
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [rows]);

  const empty = (onlineMode ? loaded : true) && rows.length === 0;

  const recentGroups = useMemo(() => {
    const m = new Map<string, RecentOnlineEntry[]>();
    for (const r of recent) {
      const g = TABLE_GROUP[r.table_name] || (r.table_name === 'app_settings' ? 'Pengaturan' : 'Data lain');
      m.set(g, [...(m.get(g) || []), r]);
    }
    return [...m.entries()];
  }, [recent]);

  return (
    <TopPanel title="Data Belum Online" onClose={onClose}>
      <div className="flex-1 overflow-y-auto px-4 py-3 text-xs">
        {empty ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center text-slate-500">
            <CheckCircle2 className="h-8 w-8 text-emerald-600" />
            <span className="font-semibold text-slate-700">Semua data sudah online.</span>
          </div>
        ) : (
          <>
            <p className="mb-2 text-slate-500">
              {rows.length} data belum terkirim ke cloud. Data tetap aman di HP ini dan dikirim otomatis saat sinyal tersedia.
            </p>
            <div className="flex flex-col gap-3">
              {groups.map(([g, list]) => (
                <section key={g}>
                  <h3 className="mb-1 flex items-center justify-between font-bold text-slate-800">
                    <span>{g}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[0.625rem] text-slate-600">{list.length}</span>
                  </h3>
                  <ul className="flex flex-col divide-y divide-slate-100 rounded-control border border-slate-200">
                    {list.slice(0, 12).map((r) => (
                      <li key={r.key} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className="min-w-0 truncate font-medium text-slate-800">{r.label}</span>
                        <span className="shrink-0 text-[0.625rem] text-slate-500">{fmtTime(r.at)}</span>
                      </li>
                    ))}
                    {list.length > 12 && <li className="px-2.5 py-1.5 text-slate-500">+{list.length - 12} lainnya</li>}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
        {onlineMode && recent.length > 0 && (
          <div className="mt-4 border-t border-slate-200 pt-3">
            <h3 className="flex items-center gap-1.5 font-bold text-slate-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Data Terakhir Online
            </h3>
            <p className="mb-2 text-[0.625rem] text-slate-500">
              Data dari HP ini yang sudah terkirim ke cloud ({RECENT_ONLINE_HOURS} jam terakhir, maks. 30 data).
            </p>
            <div className="flex flex-col gap-3">
              {recentGroups.map(([g, list]) => (
                <section key={g}>
                  <h4 className="mb-1 flex items-center justify-between font-semibold text-slate-700">
                    <span>{g}</span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[0.625rem] text-emerald-700">{list.length}</span>
                  </h4>
                  <ul className="flex flex-col divide-y divide-slate-100 rounded-control border border-emerald-200 bg-emerald-50/40">
                    {list.map((r) => (
                      <li key={r.key} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <span className="min-w-0 truncate font-medium text-slate-800">
                          {r.label}
                          {r.deleted && <span className="ml-1.5 text-[0.625rem] font-semibold text-red-600">(dihapus)</span>}
                        </span>
                        <span className="shrink-0 text-[0.625rem] text-emerald-700">Online {fmtTime(r.sent_at)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="border-t border-slate-200 p-3">
        {empty ? (
          <button
            type="button"
            disabled
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-control border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700"
          >
            <CheckCircle2 className="h-4 w-4" /> {sentManually ? 'Sudah Terkirim' : 'Sudah Terkirim Otomatis'}
          </button>
        ) : (
          <button
            type="button"
            disabled={sending || !online}
            onClick={async () => {
              setSending(true);
              try {
                await triggerSyncNow();
                setSentManually(true);
              } finally {
                setSending(false);
              }
            }}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-control bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-50"
          >
            {sending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CloudUpload className="h-4 w-4" />}
            {!online ? 'Menunggu sinyal (kirim otomatis)' : sending ? 'Mengirim...' : 'Kirim Sekarang'}
          </button>
        )}
      </div>
    </TopPanel>
  );
}

// ---------------------------------------------------------------------------
// Notifikasi
// ---------------------------------------------------------------------------
const ICON: Record<NotifIcon, { Icon: React.ComponentType<{ className?: string }>; label: string; tone: string }> = {
  IN: { Icon: ArrowDownToLine, label: 'Masuk', tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  OUT: { Icon: ArrowUpFromLine, label: 'Keluar', tone: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' },
  STATUS: { Icon: Wrench, label: 'Perubahan status', tone: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300' },
  OPNAME: { Icon: SlidersHorizontal, label: 'Opname', tone: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300' },
  TASK: { Icon: ClipboardCheck, label: 'Task', tone: 'bg-slate-100 text-slate-700' },
  DOC: { Icon: FileText, label: 'Dokumen', tone: 'bg-slate-100 text-slate-700' },
};

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })} ${d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

/** Update 3 Des 2026 (malam): card notifikasi — judul + ikon, lalu card isi (ID, waktu, barang, penerima, rute). */
function NotificationCard({ n, isNew, onOpen }: { n: AppNotification; isNew: boolean; onOpen: () => void }) {
  const ic = ICON[n.icon];
  return (
    <Link href={n.href} onClick={onOpen} className={`block px-4 py-3 text-xs hover:bg-slate-50 ${isNew ? 'bg-primary-soft/40' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 items-start gap-1.5">
          {isNew && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-600" aria-label="baru" />}
          <span className="text-sm font-bold leading-snug text-slate-900">{n.title}</span>
        </span>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-control ${ic.tone}`} title={ic.label} aria-label={ic.label}>
          <ic.Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-2 flex flex-col gap-1.5 rounded-control border border-slate-200 bg-white px-3 py-2">
        <div className="flex items-baseline justify-between gap-2 text-[0.6875rem] text-slate-500">
          <span className="min-w-0 truncate font-semibold">{n.refId || NOTIF_KIND_LABEL[n.kind]}</span>
          <span className="shrink-0">{fmtDateTime(n.at)}</span>
        </div>
        {(n.items || []).map((it, i) => (
          <div key={i} className="flex items-start justify-between gap-3">
            <span className="min-w-0">
              <span className="block font-bold text-slate-900">{it.name}</span>
              {(it.spec || it.color) && (
                <span className="block text-slate-600">{[it.spec, it.color].filter(Boolean).join(' · ')}</span>
              )}
            </span>
            <span className="shrink-0 text-right">
              <span className="block font-bold text-slate-900">{it.qty}</span>
              <span className="block text-slate-600">{it.unit}</span>
            </span>
          </div>
        ))}
        {(n.moreItems || 0) > 0 && <span className="text-slate-500">+{n.moreItems} barang lainnya</span>}
        {n.receiverPending ? (
          <span className="font-semibold text-amber-700 dark:text-amber-300">Menunggu cross-check</span>
        ) : n.receiver ? (
          <span className="text-slate-700">
            Diterima oleh <strong className="text-slate-900">{n.receiver}</strong>
          </span>
        ) : null}
        {n.route && (
          <span className="text-slate-700">
            {n.route.from} <span aria-hidden="true">→</span>
            <span className="sr-only">ke</span> {n.route.to}
          </span>
        )}
        {n.detail && <span className="text-slate-600">{n.detail}</span>}
      </div>
    </Link>
  );
}

export function NotificationBell() {
  const { snapshot, activeUser, account, onlineMode } = useAppData();
  const [open, setOpen] = useState(false);
  const [kindFilter, setKindFilter] = useState<NotifKind | 'ALL'>('ALL');
  const [localRead, setLocalRead] = useState<string | null>(null);
  const userId = activeUser?.user_id || null;

  useEffect(() => {
    setLocalRead(getLocalNotifReadAt(userId));
  }, [userId]);

  const notifs = useMemo(
    () => (snapshot && activeUser ? buildNotifications(snapshot, activeUser.role) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshot, activeUser?.role, open]
  );
  const readAt = maxIso(localRead, onlineMode && account?.app_user_id === userId ? account?.notif_read_at : null);
  const unread = notifs.filter((n) => !readAt || notifActivityAt(n) > readAt).length;
  const kinds = Array.from(new Set(notifs.map((n) => n.kind)));
  const kindCount = (k: NotifKind | 'ALL') => (k === 'ALL' ? notifs.length : notifs.filter((n) => n.kind === k).length);
  const shown = kindFilter === 'ALL' ? notifs : notifs.filter((n) => n.kind === kindFilter);
  const groups: { label: string; list: AppNotification[] }[] = [];
  for (const n of shown) {
    const label = notifDayLabel(n.at);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.list.push(n);
    else groups.push({ label, list: [n] });
  }

  const markRead = () => {
    if (!userId || notifs.length === 0) return;
    const latest = notifs.map(notifActivityAt).sort().pop()!;
    if (readAt && readAt >= latest) return;
    setLocalNotifReadAt(userId, latest);
    setLocalRead(latest);
    if (onlineMode) void saveMyNotifReadAtOnline(latest);
  };

  if (!activeUser) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={unread > 0 ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'}
        className="relative inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-control border border-slate-200 bg-white px-2.5 text-slate-700 hover:bg-slate-50 max-sm:h-10 max-sm:w-10 max-sm:px-0"
      >
        <Bell className="h-4 w-4 max-sm:h-5 max-sm:w-5" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[0.625rem] font-bold leading-[18px] text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <TopPanel
          title="Notifikasi"
          onClose={() => {
            markRead();
            setOpen(false);
          }}
        >
          {kinds.length > 1 && (
            <div className="no-scrollbar flex shrink-0 flex-nowrap gap-1.5 overflow-x-auto border-b border-slate-100 px-4 py-2">
              {(['ALL', ...kinds] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-full border px-3 text-[0.6875rem] font-bold ${
                    kindFilter === k ? 'border-primary bg-primary-soft text-slate-900' : 'border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  {k === 'ALL' ? 'Semua' : NOTIF_KIND_LABEL[k]} · {kindCount(k)}
                </button>
              ))}
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {shown.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                Belum ada aktivitas dalam {NOTIF_WINDOW_DAYS} hari terakhir.
              </div>
            ) : (
              groups.map((g) => (
                <section key={g.label}>
                  <h3 className="sticky top-0 z-[1] border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-[0.6875rem] font-bold uppercase tracking-wide text-slate-500">
                    {g.label}
                  </h3>
                  <ul className="flex flex-col divide-y divide-slate-100">
                    {g.list.map((n) => (
                      <li key={n.id}>
                        <NotificationCard
                          n={n}
                          isNew={!readAt || notifActivityAt(n) > readAt}
                          onOpen={() => {
                            markRead();
                            setOpen(false);
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}
          </div>
        </TopPanel>
      )}
    </>
  );
}
