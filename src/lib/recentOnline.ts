/**
 * Update 4 Des 2026 21:05 — "Data Terakhir Online".
 * Data dari HP ini yang tadinya Belum Online lalu berhasil terkirim ke cloud dicatat di localStorage
 * (per perangkat, tidak ikut sync). Disimpan maks. 30 data terakhir dalam 24 jam.
 */
export interface RecentOnlineEntry {
  key: string;
  table_name: string;
  label: string;
  deleted: boolean;
  sent_at: string;
}

const STORAGE_KEY = 'gk_recent_online_v1';
export const RECENT_ONLINE_MAX = 30;
export const RECENT_ONLINE_HOURS = 24;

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

/** Nama yang mudah dibaca untuk satu record (field nama pertama yang terisi, atau potongan ID). */
export function rowLabel(data: Record<string, unknown> | null | undefined, rowId: string): string {
  if (data) {
    for (const f of NAME_FIELDS) {
      const v = data[f];
      if (typeof v === 'string' && v.trim()) return v;
    }
  }
  return rowId.length > 18 ? `${rowId.slice(0, 8)}…` : rowId;
}

function fresh(list: RecentOnlineEntry[]): RecentOnlineEntry[] {
  const cutoff = Date.now() - RECENT_ONLINE_HOURS * 3600 * 1000;
  return list.filter((e) => new Date(e.sent_at).getTime() >= cutoff).slice(0, RECENT_ONLINE_MAX);
}

export function getRecentOnline(): RecentOnlineEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const list = raw ? (JSON.parse(raw) as RecentOnlineEntry[]) : [];
    return Array.isArray(list) ? fresh(list) : [];
  } catch {
    return [];
  }
}

/** Catat data yang baru saja terkirim (terbaru di atas; record yang sama hanya muncul sekali). */
export function recordRecentOnline(items: Array<Omit<RecentOnlineEntry, 'sent_at'>>) {
  if (typeof window === 'undefined' || items.length === 0) return;
  try {
    const now = new Date().toISOString();
    const keys = new Set(items.map((i) => i.key));
    const next = fresh([
      ...items.map((i) => ({ ...i, sent_at: now })),
      ...getRecentOnline().filter((e) => !keys.has(e.key)),
    ]);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* localStorage penuh / diblokir: abaikan, fitur ini hanya informasi */
  }
}
