import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { db } from './dexieDb';
import type { OfflineSyncQueueItem } from '@/types/database';

export function getEnvSupabaseConfig() {
  return {
    url: (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, ''),
    anonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim(),
  };
}

/**
 * Mode ONLINE (multi-HP) aktif bila NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY
 * diisi saat build (mis. Environment Variables di Vercel). Tanpa itu aplikasi tetap
 * berjalan seperti sebelumnya: offline-first lokal, pemilih akun uji, tanpa login.
 */
export function isOnlineMode(): boolean {
  const cfg = getEnvSupabaseConfig();
  return Boolean(cfg.url && cfg.anonKey);
}

let authClient: SupabaseClient | null = null;

/** Client tunggal untuk login (sesi disimpan di localStorage agar tetap login saat offline). */
export function getAuthClient(): SupabaseClient | null {
  if (!isOnlineMode()) return null;
  if (!authClient) {
    const cfg = getEnvSupabaseConfig();
    authClient = createClient(cfg.url, cfg.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'gudanku-auth' },
    });
  }
  return authClient;
}

export function createBrowserSupabaseClient(url?: string, anonKey?: string): SupabaseClient | null {
  const envCfg = getEnvSupabaseConfig();
  const finalUrl = (url || envCfg.url).trim();
  const finalKey = (anonKey || envCfg.anonKey).trim();
  if (!finalUrl || !finalKey) return null;
  return createClient(finalUrl, finalKey);
}

export function isNetworkOnline(meta: Record<string, string | boolean> = {}): boolean {
  if (meta.offline_simulated === true) return false;
  if (typeof navigator !== 'undefined') return navigator.onLine;
  return true;
}

export function buildQueueItem(
  actionType: string,
  summary: string,
  operations: Array<{ table: string; method: 'UPSERT' | 'INSERT'; payload: unknown }>
): OfflineSyncQueueItem {
  return {
    queue_id: `Q-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    action_type: actionType,
    summary,
    operations,
    status: 'PENDING',
    attempts: 0,
    last_error: null,
    created_at: new Date().toISOString(),
    synced_at: null,
  };
}

export async function syncPendingQueue(meta: Record<string, string | boolean> = {}) {
  if (!isNetworkOnline(meta)) {
    return { synced: 0, failed: 0, mode: 'offline', message: 'Sedang offline. Transaksi tersimpan aman di Dexie IndexedDB.' };
  }

  const queue = await db.offline_sync_queue.toArray();
  const pending = queue.filter((q) => q.status === 'PENDING' || q.status === 'ERROR');
  if (isOnlineMode()) {
    // Mode online: semua perubahan tabel dikirim otomatis lewat syncEngine (sync_records).
    // Antrean lama cukup ditandai selesai setelah outbox sinkron kosong.
    const { runSyncCycle } = await import('./syncEngine');
    const res = await runSyncCycle();
    if (res.ok && pending.length > 0) {
      const now = new Date().toISOString();
      await db.offline_sync_queue.bulkPut(
        pending.map((q) => ({ ...q, status: 'SYNCED_SUPABASE' as const, attempts: q.attempts + 1, last_error: null, synced_at: now }))
      );
    }
    return {
      synced: res.ok ? Math.max(pending.length, res.pushed) : 0,
      failed: res.ok ? 0 : 1,
      mode: 'supabase',
      message: res.message,
    };
  }
  if (pending.length === 0) {
    return { synced: 0, failed: 0, mode: 'idle', message: 'Semua antrean sudah tersinkron.' };
  }

  const client = createBrowserSupabaseClient(
    typeof meta.supabase_url === 'string' ? meta.supabase_url : undefined,
    typeof meta.supabase_anon_key === 'string' ? meta.supabase_anon_key : undefined
  );

  let synced = 0;
  let failed = 0;

  for (const item of pending) {
    try {
      if (client) {
        for (const op of item.operations) {
          if (op.method === 'UPSERT') {
            const { error } = await client.from(op.table).upsert(op.payload as Record<string, unknown>);
            if (error) throw new Error(`${op.table}: ${error.message}`);
          } else {
            const { error } = await client.from(op.table).insert(op.payload as Record<string, unknown>);
            if (error) throw new Error(`${op.table}: ${error.message}`);
          }
        }
      }
      await db.offline_sync_queue.put({
        ...item,
        status: client ? 'SYNCED_SUPABASE' : 'SYNCED_LOCAL',
        attempts: item.attempts + 1,
        last_error: null,
        synced_at: new Date().toISOString(),
      });
      synced += 1;
    } catch (err) {
      failed += 1;
      await db.offline_sync_queue.put({
        ...item,
        status: 'ERROR',
        attempts: item.attempts + 1,
        last_error: err instanceof Error ? err.message : 'Sync error',
      });
    }
  }

  return {
    synced,
    failed,
    mode: client ? 'supabase' : 'local',
    message:
      failed > 0
        ? `${synced} antrean tersinkron, ${failed} gagal.`
        : `${synced} antrean berhasil disinkronkan${client ? ' ke Supabase' : ' secara lokal'}.`,
  };
}
