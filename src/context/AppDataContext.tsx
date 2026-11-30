'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getActiveUser,
  loadFullSnapshot,
  setOfflineSimulation,
  switchActiveUser,
} from '@/lib/inventoryEngine';
import { isNetworkOnline, isOnlineMode, syncPendingQueue } from '@/lib/supabaseClient';
import {
  getOutboxCount,
  installSyncHooks,
  isDeviceInitialized,
  onRemoteChange,
  onSyncStatus,
  runSyncCycle,
  setSyncSession,
  startSyncLoop,
} from '@/lib/syncEngine';
import { ensureOwnUserRecord, getSessionUser, loadMyAccount, signOut, type OnlineAccount } from '@/lib/onlineAuth';
import type { AppDatabaseSnapshot, UserRecord } from '@/types/database';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  message: string;
  kind: ToastKind;
}

/**
 * local       : mode lama (tanpa env Supabase) — pemilih akun uji, tanpa login.
 * checking    : memeriksa sesi login.
 * signed_out  : tampilkan layar login / setup OWNER pertama.
 * needs_init  : sudah login tapi HP ini belum pernah sinkron (pilih ambil/unggah data).
 * ready       : siap dipakai (online maupun offline).
 */
export type AuthStatus = 'local' | 'checking' | 'signed_out' | 'needs_init' | 'ready';

interface AppDataContextValue {
  onlineMode: boolean;
  authStatus: AuthStatus;
  account: OnlineAccount | null;
  authError: string | null;
  outboxCount: number;
  lastSyncError: string | null;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  snapshot: AppDatabaseSnapshot | null;
  activeUser: UserRecord | null;
  online: boolean;
  loading: boolean;
  reload: () => Promise<void>;
  notify: (message: string, kind?: ToastKind) => void;
  changeActiveUser: (userId: string) => Promise<void>;
  toggleOfflineMode: () => Promise<void>;
  triggerSyncNow: () => Promise<void>;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [snapshot, setSnapshot] = useState<AppDatabaseSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const onlineMode = isOnlineMode();
  const [authStatus, setAuthStatus] = useState<AuthStatus>(onlineMode ? 'checking' : 'local');
  const [account, setAccount] = useState<OnlineAccount | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [outboxCount, setOutboxCount] = useState(0);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const notify = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, kind === 'success' ? 2600 : 3800);
  }, []);

  const reload = useCallback(async () => {
    const data = await loadFullSnapshot();
    setSnapshot(data);
    setLoading(false);
  }, []);

  const refreshAuth = useCallback(async () => {
    if (!onlineMode) return;
    try {
      const sessionUser = await getSessionUser();
      if (!sessionUser) {
        setSyncSession(null);
        setAccount(null);
        setAuthStatus('signed_out');
        return;
      }
      const acc = await loadMyAccount(sessionUser.id);
      if (!acc || !acc.is_active) {
        await signOut();
        setSyncSession(null);
        setAccount(null);
        setAuthError(
          acc ? 'Akun Anda dinonaktifkan oleh OWNER.' : 'Akun ini belum terdaftar di GudanKu. Minta OWNER membuatkan akun.'
        );
        setAuthStatus('signed_out');
        return;
      }
      setAccount(acc);
      setAuthError(null);
      if (!(await isDeviceInitialized(acc.auth_user_id))) {
        setAuthStatus('needs_init');
        return;
      }
      // Notulen 7: HP baru langsung memakai ukuran font akun dari app_accounts bila record lokal belum punya
      const localUser = await (await import('@/lib/dexieDb')).db.users.get(acc.app_user_id);
      // Notulen 8.1: begitu juga tema (theme_mode)
      await ensureOwnUserRecord(acc, {
        ...(!localUser?.font_scale && acc.font_scale ? { font_scale: acc.font_scale } : {}),
        ...(!localUser?.theme_mode && acc.theme_mode ? { theme_mode: acc.theme_mode } : {}),
      });
      setSyncSession(acc.auth_user_id);
      startSyncLoop();
      setAuthStatus('ready');
      await reload();
      void runSyncCycle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : String(err));
      setAuthStatus('signed_out');
    }
  }, [onlineMode, reload]);

  const logout = useCallback(async () => {
    const pending = onlineMode ? await getOutboxCount() : 0;
    if (pending > 0 && typeof navigator !== 'undefined' && navigator.onLine) await runSyncCycle();
    await signOut();
    setSyncSession(null);
    setAccount(null);
    setAuthStatus('signed_out');
  }, [onlineMode]);

  useEffect(() => {
    if (onlineMode) installSyncHooks();
    void reload().then(() => (onlineMode ? refreshAuth() : undefined));
  }, [reload, refreshAuth, onlineMode]);

  useEffect(() => {
    if (!onlineMode) return;
    const updateStatus = async () => {
      setOutboxCount(await getOutboxCount());
      const meta = await loadFullSnapshotMetaError();
      setLastSyncError(meta);
    };
    void updateStatus();
    const offStatus = onSyncStatus(() => void updateStatus());
    const offChange = onRemoteChange(() => void reload());
    return () => {
      offStatus();
      offChange();
    };
  }, [onlineMode, reload]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    const onOnline = async () => {
      const latest = await loadFullSnapshot();
      const res = await syncPendingQueue(latest.meta);
      if (res.synced > 0) {
        notify(`Koneksi kembali online: ${res.message}`, 'success');
      } else {
        notify('Koneksi kembali online.', 'info');
      }
      await reload();
    };

    const onOffline = () => {
      notify('Perangkat sedang offline. Transaksi masuk antrean lokal Dexie.', 'info');
      void reload();
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [notify, reload]);

  const changeActiveUser = useCallback(
    async (userId: string) => {
      await switchActiveUser(userId);
      await reload();
      notify('Akun pengguna aktif diperbarui.', 'info');
    },
    [notify, reload]
  );

  const toggleOfflineMode = useCallback(async () => {
    if (!snapshot) return;
    const nextSim = !Boolean(snapshot.meta?.offline_simulated);
    await setOfflineSimulation(nextSim);
    if (!nextSim) {
      const res = await syncPendingQueue({ ...snapshot.meta, offline_simulated: false });
      notify(res.synced > 0 ? res.message : 'Mode Online aktif kembali.', 'success');
    } else {
      notify('Simulasi Offline aktif: transaksi baru masuk ke Offline Sync Queue.', 'info');
    }
    await reload();
  }, [notify, reload, snapshot]);

  const triggerSyncNow = useCallback(async () => {
    if (!snapshot) return;
    const res = await syncPendingQueue(snapshot.meta);
    notify(res.message, res.failed > 0 ? 'error' : 'success');
    await reload();
  }, [notify, reload, snapshot]);

  const activeUser = snapshot ? getActiveUser(snapshot) : null;
  const successToast = [...toasts].reverse().find((t) => t.kind === 'success') || null;
  const online = snapshot ? isNetworkOnline(snapshot.meta) : true;

  return (
    <AppDataContext.Provider
      value={{
        onlineMode,
        authStatus,
        account,
        authError,
        outboxCount,
        lastSyncError,
        refreshAuth,
        logout,
        snapshot,
        activeUser,
        online,
        loading,
        reload,
        notify,
        changeActiveUser,
        toggleOfflineMode,
        triggerSyncNow,
      }}
    >
      {children}
      {/* Notulen 8: pop-up feedback CRUD — aksi berhasil (tambah/simpan/ubah/hapus) tampil sebagai
          pop-up di tengah layar yang hilang sendiri; info & error tetap toast di pojok atas. */}
      {successToast && (
        <div className="pointer-events-none fixed inset-0 z-[95] flex items-center justify-center p-4" aria-live="assertive">
          <div
            key={successToast.id}
            role="status"
            onClick={() => setToasts((prev) => prev.filter((x) => x.id !== successToast.id))}
            className="gk-pop pointer-events-auto flex w-full max-w-xs flex-col items-center gap-2 rounded-card border border-emerald-100 bg-white px-5 py-5 text-center shadow-2xl"
          >
            <div className="grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div className="text-base font-bold text-slate-900">{successTitle(successToast.message)}</div>
            <div className="text-sm text-slate-600">{successToast.message}</div>
          </div>
        </div>
      )}
      {/* Toast Notification Stack */}
      <div className="fixed left-3 right-3 top-3 z-[90] flex flex-col gap-2 sm:left-auto sm:right-4 sm:top-4 sm:max-w-sm" aria-live="polite">
        {toasts.filter((t) => t.kind !== 'success').map((t) => (
          <div
            key={t.id}
            className={`flex items-center gap-2 rounded-card px-4 py-3 text-sm font-semibold text-white shadow-lg ${
              t.kind === 'error' ? 'bg-red-700' : 'bg-slate-950'
            }`}
          >
            {t.kind === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <Info className="h-4 w-4 shrink-0" />}
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="rounded p-1 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </AppDataContext.Provider>
  );
}

/** Notulen 8: judul pop-up sesuai jenis aksi (ditambahkan / diperbarui / dihapus). */
function successTitle(message: string): string {
  const m = message.toLowerCase();
  if (/(dihapus|diarsipkan|dibuang|dihilangkan)/.test(m)) return 'Data berhasil dihapus';
  if (/(dibuat|ditambahkan|tersimpan sebagai baru|baru tersimpan|dicatat|diajukan|dikirim|terkirim)/.test(m)) return 'Data berhasil ditambahkan';
  if (/(diperbarui|diubah|disimpan|tersimpan|ditandai|di-acc|dikonfirmasi|disetujui|ditolak|update)/.test(m)) return 'Data berhasil diperbarui';
  return 'Berhasil';
}

async function loadFullSnapshotMetaError(): Promise<string | null> {
  const { db } = await import('@/lib/dexieDb');
  const v = (await db.app_meta.get('sync_last_error'))?.value;
  return typeof v === 'string' ? v : null;
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside AppDataProvider');
  return ctx;
}
