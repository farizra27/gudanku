/**
 * GudanKu — Mesin sinkronisasi Mode Online (multi-HP).
 *
 * Cara kerja singkat:
 *  1. Setiap perubahan pada tabel Dexie (tambah/ubah/hapus) dicatat otomatis oleh hook
 *     Dexie ke tabel lokal `sync_outbox` (hanya kunci record-nya).
 *  2. "Push": isi terbaru record tersebut dikirim ke Supabase `sync_records` (upsert).
 *     Record yang sudah dihapus dikirim sebagai tombstone (deleted = true).
 *  3. "Pull": HP mengambil record yang berubah sejak terakhir sinkron (updated_at dari
 *     jam server) lalu menulisnya ke Dexie tanpa memicu hook lagi.
 *  4. Konflik: record terakhir yang dikirim menang (per record). Perubahan lokal yang belum
 *     terkirim tidak ditimpa oleh pull.
 *
 * Semua fungsi aman dipanggil saat offline: perubahan tetap tersimpan di Dexie & outbox,
 * lalu terkirim otomatis begitu online.
 */
import type { Table, Transaction } from 'dexie';
import { db } from './dexieDb';
import { getAuthClient, isOnlineMode } from './supabaseClient';
import type { SyncOutboxEntry } from '@/types/database';
import { recordRecentOnline, rowLabel } from './recentOnline';
import { merge3 } from './live/delta';
import { getBases, putBases } from './live/baseStore';

/** Tabel Dexie yang dicerminkan ke cloud. offline_sync_queue, app_meta & sync_outbox tetap lokal. */
export const SYNC_TABLES = [
  'users',
  'task_masters',
  'task_master_requirements',
  'work_progress_masters',
  'progress_task_mappings',
  'progress_master_requirements',
  'projects',
  'project_progress_instances',
  'project_task_checklists',
  'assets',
  'asset_units',
  'asset_movements',
  'asset_disposal_requests',
  'materials',
  'material_stocks',
  'material_transactions',
  'surat_jalan_batches',
  'master_categories',
  'asset_repairs',
  'project_unit_requests',
  'warehouses',
  'accurate_positions',
  'price_references',
  // Notulen 6
  'proc_suppliers',
  'proc_purchase_requests',
  'proc_pr_items',
  'proc_purchase_orders',
  'proc_po_items',
  'proc_po_receipt_links',
  'unloading_discrepancies',
  // Notulen 8.1
  'media_retention_logs',
  // Notulen 9
  'master_unit_scales',
  // Master Ruangan (2 Des 2026)
  'room_masters',
  'project_rooms',
  // Master Sub-task global (3 Des 2026 21:00)
  'subtask_masters',
  // Master Lantai (3 Des 2026 22:44)
  'floor_masters',
  // RaB.Ku Modul 1 — RLS: record 'rab_%' hanya bisa dibaca/ditulis OWNER & ADMIN (migration_rab_notulen1.sql)
  'rab_headers',
  'rab_work_items',
  'rab_rap_breakdowns',
  'rab_historical_imports',
  'rab_work_masters',
  'rab_companion_rules',
  'rab_addendums',
  'rab_addendum_items',
  // DWG Notulen 01 T5
  'master_structure_sizes',
  // Revisi DWG 10 Des malam: Master Finishing
  'master_finishing_assets',
  // Revisi 16 Des: Master Spesifikasi Material (dibaca juga oleh GudanKu)
  'master_material_specs',
  // Batch template: template ruangan & rumah (RLS 'rab_%' yang sudah ada)
  'rab_templates',
  // 26 Des: versi denah (RLS 'rab_%' yang sudah ada)
  'rab_plan_backups',
] as const;

/** Pengaturan app_meta yang berlaku untuk semua HP (disimpan di cloud sebagai tabel `app_settings`). */
export const SHARED_META_KEYS = ['enable_security_questions', 'opname_require_active_task'];
export const SETTINGS_TABLE = 'app_settings';

/** Field yang tidak pernah dikirim ke cloud. */
const STRIP_FIELDS: Record<string, string[]> = {
  users: ['password', 'password_display', 'security_answer_1', 'security_answer_2'],
};

const PUSH_CHUNK = 40;
const PUSH_MAX_BYTES = 1_500_000;
const PULL_PAGE = 500;
/** Pull mengulang jendela 2 menit ke belakang agar transaksi yang commit terlambat tidak terlewat. */
const PULL_OVERLAP_MS = 2 * 60 * 1000;

type GkTransaction = Transaction & { __gkRemote?: boolean; __gkKeys?: Map<string, SyncOutboxEntry> };

export interface SyncResult {
  ok: boolean;
  pushed: number;
  pulled: number;
  rejected: number;
  message: string;
}

interface RemoteRow {
  table_name: string;
  row_id: string;
  data: Record<string, unknown>;
  deleted: boolean;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Hook Dexie → sync_outbox
// ---------------------------------------------------------------------------
let hooksInstalled = false;
const changeListeners = new Set<() => void>();
const statusListeners = new Set<() => void>();

function isRemoteTx(tx: Transaction | null | undefined): boolean {
  let t = tx as GkTransaction | null | undefined;
  while (t) {
    if (t.__gkRemote) return true;
    t = (t as unknown as { parent?: GkTransaction }).parent;
  }
  return false;
}

/**
 * Kapan tiap record terakhir ditulis di perangkat ini. Outbox baru terisi sesaat setelah transaksi selesai, jadi
 * tanpa catatan ini jawaban pull yang sudah di jalan bisa mengembalikan ubahan yang baru saja dibuat.
 */
const localWritten = new Map<string, number>();

function rememberKey(tx: Transaction | null | undefined, table: string, rowId: unknown) {
  if (rowId === undefined || rowId === null || rowId === '') return;
  if (isRemoteTx(tx)) return;
  localWritten.set(`${table}|${String(rowId)}`, Date.now());
  const entry: SyncOutboxEntry = {
    key: `${table}|${String(rowId)}`,
    table_name: table,
    row_id: String(rowId),
    queued_at: new Date().toISOString(),
  };
  const t = tx as GkTransaction | null | undefined;
  if (t && typeof t.on === 'function') {
    if (!t.__gkKeys) {
      const keys = new Map<string, SyncOutboxEntry>();
      t.__gkKeys = keys;
      // Ditulis ke outbox setelah transaksi berhasil (rollback = tidak ada yang dikirim).
      t.on('complete', () => void flushKeys([...keys.values()]));
    }
    t.__gkKeys.set(entry.key, entry);
  } else {
    void flushKeys([entry]);
  }
}

/** Live RaB.Ku: kunci record yang baru ditulis di perangkat ini (setelah transaksi berhasil). */
const localWriteListeners = new Set<(entries: SyncOutboxEntry[]) => void>();
export function onLocalWrite(fn: (entries: SyncOutboxEntry[]) => void): () => void {
  localWriteListeners.add(fn);
  return () => void localWriteListeners.delete(fn);
}

/** Tulis data dari pengguna lain: tidak masuk outbox (pengirimnya yang menyimpan ke cloud). */
export function writeAsRemote(tables: string[], fn: () => Promise<void>): Promise<void> {
  return db.transaction('rw', tables.map((n) => db.table(n)), async (tx) => {
    (tx as GkTransaction).__gkRemote = true;
    await fn();
  });
}

/**
 * Record yang baru diterima lewat Live belum tentu sudah ada di cloud. Selama 10 detik pull tidak menimpanya
 * dengan isi cloud yang lebih lama; pull berikutnya (jendela 2 menit) membawanya lagi.
 */
const LIVE_GRACE_MS = 10_000;
const liveTouched = new Map<string, number>();
const liveSkipped = new Set<string>();
export function markLiveTouched(keys: string[]) {
  const now = Date.now();
  for (const k of keys) liveTouched.set(k, now);
}

async function flushKeys(entries: SyncOutboxEntry[]) {
  if (entries.length === 0) return;
  localWriteListeners.forEach((fn) => fn(entries));
  try {
    await db.sync_outbox.bulkPut(entries);
  } catch (err) {
    console.warn('[GudanKu] Gagal mencatat outbox sinkron:', err);
  }
  notifyStatus();
  schedulePush();
}

export function installSyncHooks() {
  if (hooksInstalled || !isOnlineMode()) return;
  hooksInstalled = true;
  for (const name of SYNC_TABLES) {
    const table = db.table(name) as Table<Record<string, unknown>, string>;
    const pk = String(table.schema.primKey.keyPath);
    table.hook('creating', function (primKey, obj, tx) {
      rememberKey(tx, name, primKey ?? obj[pk]);
    });
    table.hook('updating', function (mods, primKey, _obj, tx) {
      if (mods && Object.keys(mods).length === 0) return;
      rememberKey(tx, name, primKey);
    });
    table.hook('deleting', function (primKey, _obj, tx) {
      rememberKey(tx, name, primKey);
    });
  }
  const meta = db.app_meta as unknown as Table<{ key: string; value: unknown }, string>;
  meta.hook('creating', function (primKey, obj, tx) {
    const k = String(primKey ?? obj.key);
    if (SHARED_META_KEYS.includes(k)) rememberKey(tx, SETTINGS_TABLE, k);
  });
  meta.hook('updating', function (mods, primKey, _obj, tx) {
    if (SHARED_META_KEYS.includes(String(primKey)) && Object.keys(mods).length > 0) rememberKey(tx, SETTINGS_TABLE, primKey);
  });
  meta.hook('deleting', function (primKey, _obj, tx) {
    if (SHARED_META_KEYS.includes(String(primKey))) rememberKey(tx, SETTINGS_TABLE, primKey);
  });
}

// ---------------------------------------------------------------------------
// Status lokal
// ---------------------------------------------------------------------------
async function getMeta(key: string): Promise<unknown> {
  return (await db.app_meta.get(key))?.value;
}
async function setMeta(key: string, value: string | boolean) {
  await db.app_meta.put({ key, value });
}

export async function getOutboxCount(): Promise<number> {
  return db.sync_outbox.count();
}

export async function isDeviceInitialized(authUserId: string): Promise<boolean> {
  return (await getMeta('sync_initialized_for')) === authUserId;
}

export function onRemoteChange(fn: () => void): () => void {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}
export function onSyncStatus(fn: () => void): () => void {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}
function notifyStatus() {
  statusListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* abaikan */
    }
  });
}

// ---------------------------------------------------------------------------
// Push
// ---------------------------------------------------------------------------
function sanitize(table: string, rec: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = JSON.parse(JSON.stringify(rec));
  for (const f of STRIP_FIELDS[table] || []) delete copy[f];
  return copy;
}

async function buildRemoteRow(e: SyncOutboxEntry) {
  if (e.table_name === SETTINGS_TABLE) {
    const m = await db.app_meta.get(e.row_id);
    return m
      ? { table_name: e.table_name, row_id: e.row_id, data: { key: m.key, value: m.value }, deleted: false }
      : { table_name: e.table_name, row_id: e.row_id, data: {}, deleted: true };
  }
  const rec = (await db.table(e.table_name).get(e.row_id)) as Record<string, unknown> | undefined;
  return rec
    ? { table_name: e.table_name, row_id: e.row_id, data: sanitize(e.table_name, rec), deleted: false }
    : { table_name: e.table_name, row_id: e.row_id, data: {}, deleted: true };
}

/** Pilihan tampilan yang tersimpan di denah tetapi milik tiap perangkat: tidak ditimpa pilihan orang lain. */
export const SITE_VIEW_KEYS = ['show_dims', 'dim_mode', 'dim_modes', 'beam_view', 'measures_off'] as const;
type Rec = Record<string, unknown>;
function keepViewKeys(mine: Rec | undefined, next: Rec): Rec {
  const a = mine?.site as Rec | undefined;
  const b = next.site as Rec | undefined;
  if (!a || !b) return next;
  const site = { ...b };
  for (const k of SITE_VIEW_KEYS) {
    if (a[k] === undefined) delete site[k];
    else site[k] = a[k];
  }
  return { ...next, site };
}

/**
 * Header RAB memuat seluruh denah dalam satu record. Sebelum dikirim, ubahan di perangkat ini dipasang di atas
 * versi cloud terbaru supaya ubahan orang lain (mis. dibuat saat perangkat ini offline) tidak tertimpa.
 */
async function mergeRabHeaders(entries: SyncOutboxEntry[]) {
  const client = getAuthClient();
  const ids = entries.filter((e) => e.table_name === 'rab_headers').map((e) => e.row_id);
  if (!client || !ids.length) return;
  const bases = await getBases(ids);
  const known = ids.filter((id) => bases.has(id));
  if (!known.length) return;
  const { data, error } = await client.from('sync_records').select('row_id,data,deleted').eq('table_name', 'rab_headers').in('row_id', known);
  if (error) throw new Error(error.message);
  const rows = ((data || []) as { row_id: string; data: Rec; deleted: boolean }[]).filter((r) => !r.deleted);
  if (!rows.length) return;
  let changed = false;
  await writeAsRemote(['rab_headers'], async () => {
    for (const r of rows) {
      const mine = (await db.table('rab_headers').get(r.row_id)) as Rec | undefined;
      if (!mine) continue;
      const clean = sanitize('rab_headers', mine);
      const next = merge3(bases.get(r.row_id) as Rec, clean, r.data);
      if (JSON.stringify(next) === JSON.stringify(clean)) continue;
      await db.table('rab_headers').put(next);
      changed = true;
    }
  });
  await putBases(rows.map((r) => [r.row_id, r.data]));
  if (changed) changeListeners.forEach((fn) => fn());
}

async function removeFromOutboxIfUnchanged(entries: SyncOutboxEntry[]) {
  await db.transaction('rw', db.sync_outbox, async () => {
    for (const e of entries) {
      const cur = await db.sync_outbox.get(e.key);
      if (cur && cur.queued_at === e.queued_at) await db.sync_outbox.delete(e.key);
    }
  });
}

function isPermissionError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === '42501' || /row-level security|permission denied/i.test(err.message || '');
}

/** Update 4 Des 2026: catat data yang berhasil terkirim untuk "Data Terakhir Online" (per HP). */
function noteRecentOnline(chunk: SyncOutboxEntry[], rows: Array<{ data: Record<string, unknown>; deleted: boolean }>) {
  recordRecentOnline(
    chunk.map((e, i) => ({
      key: e.key,
      table_name: e.table_name,
      label: e.table_name === SETTINGS_TABLE ? e.row_id : rowLabel(rows[i]?.data, e.row_id),
      deleted: Boolean(rows[i]?.deleted),
    }))
  );
}

async function pushOutbox(): Promise<{ pushed: number; rejected: number }> {
  const client = getAuthClient();
  if (!client) return { pushed: 0, rejected: 0 };
  const entries = await db.sync_outbox.orderBy('queued_at').toArray();
  await mergeRabHeaders(entries);
  let pushed = 0;
  let rejected = 0;
  const rejectedEntries: SyncOutboxEntry[] = [];
  // Kelompokkan maks. 40 record atau ±1,5 MB per kiriman (record berfoto bisa besar).
  const batches: Array<{ chunk: SyncOutboxEntry[]; rows: Awaited<ReturnType<typeof buildRemoteRow>>[] }> = [];
  let cur: { chunk: SyncOutboxEntry[]; rows: Awaited<ReturnType<typeof buildRemoteRow>>[] } = { chunk: [], rows: [] };
  let curBytes = 0;
  for (const e of entries) {
    const row = await buildRemoteRow(e);
    const size = JSON.stringify(row).length;
    if (cur.chunk.length > 0 && (cur.chunk.length >= PUSH_CHUNK || curBytes + size > PUSH_MAX_BYTES)) {
      batches.push(cur);
      cur = { chunk: [], rows: [] };
      curBytes = 0;
    }
    cur.chunk.push(e);
    cur.rows.push(row);
    curBytes += size;
  }
  if (cur.chunk.length > 0) batches.push(cur);
  for (const { chunk, rows } of batches) {
    const { error } = await client.from('sync_records').upsert(rows, { onConflict: 'table_name,row_id' });
    if (!error) {
      await removeFromOutboxIfUnchanged(chunk);
      await putBases(rows.filter((r) => r.table_name === 'rab_headers' && !r.deleted).map((r) => [r.row_id, r.data]));
      noteRecentOnline(chunk, rows);
      pushed += chunk.length;
      continue;
    }
    if (!isPermissionError(error)) throw new Error(error.message);
    // Ada record yang ditolak aturan keamanan (mis. bukan OWNER mengubah master). Kirim satu per satu.
    for (let j = 0; j < chunk.length; j += 1) {
      const res = await client.from('sync_records').upsert([rows[j]], { onConflict: 'table_name,row_id' });
      if (!res.error) {
        pushed += 1;
        noteRecentOnline([chunk[j]], [rows[j]]);
      } else if (isPermissionError(res.error)) {
        rejected += 1;
        rejectedEntries.push(chunk[j]);
      } else {
        throw new Error(res.error.message);
      }
      await removeFromOutboxIfUnchanged([chunk[j]]);
    }
  }
  if (rejectedEntries.length > 0) await restoreFromRemote(rejectedEntries);
  return { pushed, rejected };
}

/** Kembalikan record yang ditolak server ke versi cloud supaya semua HP tetap sama. */
async function restoreFromRemote(entries: SyncOutboxEntry[]) {
  const client = getAuthClient();
  if (!client) return;
  const since = Date.now();
  const rows: RemoteRow[] = [];
  for (const e of entries) {
    const { data } = await client
      .from('sync_records')
      .select('table_name,row_id,data,deleted,updated_at')
      .eq('table_name', e.table_name)
      .eq('row_id', e.row_id)
      .maybeSingle();
    rows.push(
      (data as RemoteRow | null) || { table_name: e.table_name, row_id: e.row_id, data: {}, deleted: true, updated_at: '' }
    );
  }
  await applyRemoteRows(rows, new Set(), since);
}

// ---------------------------------------------------------------------------
// Pull
// ---------------------------------------------------------------------------
/** `since` = saat permintaan ke cloud dikirim: record yang ditulis di sini sesudahnya lebih baru daripada jawabannya. */
async function applyRemoteRows(rows: RemoteRow[], skipKeys: Set<string>, since: number): Promise<number> {
  if (rows.length === 0) return 0;
  const tables = [...SYNC_TABLES.map((n) => db.table(n)), db.app_meta];
  let applied = 0;
  const bases: [string, Rec][] = [];
  await db.transaction('rw', tables, async (tx) => {
    (tx as GkTransaction).__gkRemote = true;
    for (const r of rows) {
      const key = `${r.table_name}|${r.row_id}`;
      if (skipKeys.has(key) || (localWritten.get(key) ?? 0) >= since) continue;
      if ((liveTouched.get(key) ?? 0) >= since) {
        liveSkipped.add(key);
        continue;
      }
      if (r.table_name === SETTINGS_TABLE) {
        if (!SHARED_META_KEYS.includes(r.row_id)) continue;
        if (r.deleted) await db.app_meta.delete(r.row_id);
        else await db.app_meta.put({ key: r.row_id, value: r.data.value as string | boolean });
        applied += 1;
        continue;
      }
      if (!(SYNC_TABLES as readonly string[]).includes(r.table_name)) continue;
      const table = db.table(r.table_name);
      if (r.deleted) {
        await table.delete(r.row_id);
      } else {
        // Pertahankan field lokal yang memang tidak dikirim ke cloud (mis. password lama di mode lokal).
        const mine = r.table_name === 'rab_headers' ? ((await table.get(r.row_id)) as Rec | undefined) : undefined;
        await table.put(keepViewKeys(mine, r.data));
        if (r.table_name === 'rab_headers') bases.push([r.row_id, r.data]);
      }
      applied += 1;
    }
  });
  await putBases(bases);
  return applied;
}

async function pullChanges(fullReload = false): Promise<number> {
  const client = getAuthClient();
  if (!client) return 0;
  const cursor = fullReload ? null : ((await getMeta('sync_cursor')) as string | undefined) || null;
  const since = cursor ? new Date(Date.parse(cursor) - PULL_OVERLAP_MS).toISOString() : null;
  const startedAt = Date.now();
  const rows: RemoteRow[] = [];
  for (let offset = 0; ; offset += PULL_PAGE) {
    let q = client
      .from('sync_records')
      .select('table_name,row_id,data,deleted,updated_at')
      .order('updated_at', { ascending: true })
      .order('table_name', { ascending: true })
      .order('row_id', { ascending: true })
      .range(offset, offset + PULL_PAGE - 1);
    if (since) q = q.gt('updated_at', since);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const page = (data || []) as RemoteRow[];
    rows.push(...page);
    if (page.length < PULL_PAGE) break;
  }
  if (rows.length === 0) return 0;
  const skip = new Set((await db.sync_outbox.toArray()).map((e) => e.key));
  const now = Date.now();
  let late = 0;
  for (const r of rows) {
    const k = `${r.table_name}|${r.row_id}`;
    const at = liveTouched.get(k);
    if (at === undefined) continue;
    if (now - at < LIVE_GRACE_MS) {
      skip.add(k);
      liveSkipped.add(k);
    } else {
      liveTouched.delete(k);
      if (liveSkipped.delete(k)) late += 1;
    }
  }
  await applyRemoteRows(rows, skip, startedAt);
  const maxUpdated = rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), cursor || '');
  await setMeta('sync_cursor', maxUpdated);
  // Hanya record yang benar-benar baru (bukan jendela overlap) dihitung sebagai perubahan.
  return late + (cursor ? rows.filter((r) => r.updated_at > cursor).length : rows.length);
}

/** Akses proyek baru dibuka kembali: ambil ulang proyek & semua record RaB.Ku (pull biasa hanya membawa yang baru berubah). */
export async function pullRabAgain(): Promise<void> {
  const client = getAuthClient();
  if (!client) return;
  const startedAt = Date.now();
  const rows: RemoteRow[] = [];
  for (let offset = 0; ; offset += PULL_PAGE) {
    const { data, error } = await client
      .from('sync_records')
      .select('table_name,row_id,data,deleted,updated_at')
      .or('table_name.like.rab\\_%,table_name.in.(projects,project_rooms,project_progress_instances,project_task_checklists)')
      .eq('deleted', false)
      .order('table_name')
      .order('row_id')
      .range(offset, offset + PULL_PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data || []) as RemoteRow[]));
    if ((data || []).length < PULL_PAGE) break;
  }
  await applyRemoteRows(rows, new Set((await db.sync_outbox.toArray()).map((e) => e.key)), startedAt);
  changeListeners.forEach((fn) => fn());
}

// ---------------------------------------------------------------------------
// Siklus sinkron (push lalu pull) + penjadwalan
// ---------------------------------------------------------------------------
let running: Promise<SyncResult> | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let activeAuthUserId: string | null = null;

/** Dipanggil setelah login & inisialisasi perangkat selesai; null saat logout. */
export function setSyncSession(authUserId: string | null) {
  activeAuthUserId = authUserId;
}

export function schedulePush(delayMs = 1500) {
  if (!activeAuthUserId) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    // Siklus yang sedang berjalan mungkin sudah lewat tahap kirim: jalankan sekali lagi sesudahnya.
    if (running) void running.then(() => runSyncCycle());
    else void runSyncCycle();
  }, delayMs);
}

export async function runSyncCycle(): Promise<SyncResult> {
  if (running) return running;
  running = (async (): Promise<SyncResult> => {
    if (!isOnlineMode() || !getAuthClient() || !activeAuthUserId) {
      return { ok: false, pushed: 0, pulled: 0, rejected: 0, message: 'Belum login ke mode online.' };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { ok: false, pushed: 0, pulled: 0, rejected: 0, message: 'Sedang offline. Perubahan tersimpan di HP dan dikirim saat online.' };
    }
    try {
      const { pushed, rejected } = await pushOutbox();
      const pulled = await pullChanges();
      await setMeta('sync_last_at', new Date().toISOString());
      await db.app_meta.delete('sync_last_error');
      if (pulled > 0 || rejected > 0) changeListeners.forEach((fn) => fn());
      return {
        ok: true,
        pushed,
        pulled,
        rejected,
        message:
          rejected > 0
            ? `${rejected} perubahan ditolak server (hak akses) dan dikembalikan ke data cloud.`
            : `Sinkron selesai: ${pushed} terkirim, ${pulled} diterima.`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await setMeta('sync_last_error', msg);
      return { ok: false, pushed: 0, pulled: 0, rejected: 0, message: `Sinkron gagal: ${msg}` };
    } finally {
      notifyStatus();
    }
  })();
  try {
    return await running;
  } finally {
    running = null;
  }
}

let loopStarted = false;
export function startSyncLoop(intervalMs = 20000) {
  if (loopStarted || typeof window === 'undefined') return;
  loopStarted = true;
  const tick = () => {
    if (document.visibilityState === 'visible') void runSyncCycle();
  };
  setInterval(tick, intervalMs);
  window.addEventListener('online', () => void runSyncCycle());
  document.addEventListener('visibilitychange', tick);
}

// ---------------------------------------------------------------------------
// Inisialisasi perangkat (pertama kali login di HP / browser ini)
// ---------------------------------------------------------------------------
export async function countRemoteRecords(): Promise<number> {
  const client = getAuthClient();
  if (!client) return 0;
  const { count, error } = await client.from('sync_records').select('row_id', { count: 'exact', head: true });
  if (error) throw new Error(error.message);
  return count || 0;
}

export async function countLocalRecords(): Promise<number> {
  let total = 0;
  for (const n of SYNC_TABLES) total += await db.table(n).count();
  return total;
}

/** Cloud masih kosong: kirim seluruh data perangkat ini sebagai data awal. */
export async function uploadAllLocalData(authUserId: string) {
  const now = new Date().toISOString();
  const entries: SyncOutboxEntry[] = [];
  for (const n of SYNC_TABLES) {
    const keys = (await db.table(n).toCollection().primaryKeys()) as string[];
    for (const k of keys) entries.push({ key: `${n}|${k}`, table_name: n, row_id: String(k), queued_at: now });
  }
  for (const k of SHARED_META_KEYS) {
    if (await db.app_meta.get(k)) entries.push({ key: `${SETTINGS_TABLE}|${k}`, table_name: SETTINGS_TABLE, row_id: k, queued_at: now });
  }
  await db.sync_outbox.bulkPut(entries);
  setSyncSession(authUserId);
  const res = await runSyncCycle();
  if (!res.ok) throw new Error(res.message);
  await setMeta('sync_initialized_for', authUserId);
  return res;
}

/** Cloud sudah berisi data: ganti data lokal perangkat ini dengan data cloud. */
export async function replaceLocalWithRemote(authUserId: string) {
  const tables = [...SYNC_TABLES.map((n) => db.table(n)), db.sync_outbox, db.app_meta];
  await db.transaction('rw', tables, async (tx) => {
    (tx as GkTransaction).__gkRemote = true;
    for (const n of SYNC_TABLES) await db.table(n).clear();
    await db.sync_outbox.clear();
    await db.app_meta.delete('sync_cursor');
  });
  setSyncSession(authUserId);
  await pullChanges(true);
  await setMeta('sync_initialized_for', authUserId);
  changeListeners.forEach((fn) => fn());
}

/** Unduh cadangan JSON seluruh data lokal (sebelum data lokal diganti data cloud). */
export async function exportLocalBackup(): Promise<Blob> {
  const out: Record<string, unknown> = { exported_at: new Date().toISOString(), app: 'GudanKu', dexie: db.name };
  for (const t of db.tables) {
    if (t.name === 'sync_outbox') continue;
    out[t.name] = await t.toArray();
  }
  return new Blob([JSON.stringify(out)], { type: 'application/json' });
}

/**
 * "Mulai bersih" untuk cloud baru: hapus data contoh/transaksi di perangkat ini, sisakan master
 * (kategori, gudang, posisi, progres kerja & task) dan akun OWNER yang sedang login.
 */
const CLEAN_START_KEEP = [
  'room_masters',
  'subtask_masters',
  'floor_masters',
  'master_categories',
  'warehouses',
  'accurate_positions',
  'work_progress_masters',
  'task_masters',
  'progress_task_mappings',
];
export async function clearToCleanStart(ownerUserId: string) {
  await db.transaction('rw', SYNC_TABLES.map((n) => db.table(n)), async () => {
    for (const n of SYNC_TABLES) {
      if (CLEAN_START_KEEP.includes(n)) continue;
      if (n === 'users') {
        const others = (await db.users.toCollection().primaryKeys()).filter((k) => k !== ownerUserId);
        await db.users.bulkDelete(others);
        continue;
      }
      await db.table(n).clear();
    }
  });
  await db.sync_outbox.clear();
}
