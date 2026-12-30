'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { KASKU_HOME, isKaskuOnlyRole, isLogoutRequest } from '@/lib/roles';
import {
  getActiveUser,
  loadFullSnapshot,
  setOfflineSimulation,
  switchActiveUser,
} from '@/lib/inventoryEngine';
import { isNetworkOnline, isOnlineMode, syncPendingQueue } from '@/lib/supabaseClient';
import { syncSetChildrenLocations } from '@/lib/unitSetEngine';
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
  title?: string;
  lines?: string[];
  durationMs?: number;
}

/** Notulen 9: detail opsional untuk pop-up feedback CRUD (judul & baris rincian). */
export interface NotifyOptions {
  title?: string;
  lines?: string[];
}

/** Notulen 9: durasi tampil pop-up feedback (auto-dismiss, tanpa tombol OK). */
export const FEEDBACK_DURATION_MS = 5000;
/** 5 Des 2026: pesan + rincian < 5 kata → pop-up feedback cukup 3 detik. */
export const FEEDBACK_SHORT_DURATION_MS = 3000;

/** 5 Des 2026: durasi pop-up sukses dari jumlah kata pesan + rincian data (< 5 kata = 3 dtk, selain itu 5 dtk). */
export function feedbackDurationMs(message: string, lines?: string[]): number {
  const words = [message, ...(lines || [])].join(' ').trim().split(/\s+/).filter(Boolean).length;
  return words < 5 ? FEEDBACK_SHORT_DURATION_MS : FEEDBACK_DURATION_MS;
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
  notify: (message: string, kind?: ToastKind, opts?: NotifyOptions) => void;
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

  const notify = useCallback((message: string, kind: ToastKind = 'info', opts?: NotifyOptions) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const durationMs =
      kind === 'success' ? feedbackDurationMs(message, opts?.lines) : kind === 'error' ? 6000 : 4500;
    setToasts((prev) => {
      // Notulen 9: hanya 1 pop-up feedback CRUD sekaligus (yang terbaru menggantikan yang lama)
      const base = kind === 'success' ? prev.filter((t) => t.kind !== 'success') : prev;
      return [...base, { id, message, kind, title: opts?.title, lines: opts?.lines, durationMs }];
    });
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, durationMs);
  }, []);

  // Memuat data membaca ±28 MB foto dari penyimpanan HP. Permintaan yang datang saat pemuatan berjalan digabung
  // menjadi satu pemuatan berikutnya, supaya tetap mendapat data yang baru saja ditulis.
  const loadRun = useRef<{ now: Promise<void>; next: Promise<void> | null } | null>(null);
  const reload = useCallback((): Promise<void> => {
    const load = async () => {
      let data = await loadFullSnapshot();
      // Update 2 Des 2026: unit di dalam Unit Set ikut lokasi induknya (misal setelah transfer / Cross-Check)
      try {
        if (await syncSetChildrenLocations(data.asset_units)) data = await loadFullSnapshot();
      } catch {
        /* jangan blokir pemuatan data */
      }
      setSnapshot(data);
      setLoading(false);
    };
    const start = (): Promise<void> => {
      const run = { now: load(), next: null as Promise<void> | null };
      loadRun.current = run;
      const done = () => {
        if (loadRun.current === run) loadRun.current = null;
      };
      run.now.then(done, done);
      return run.now;
    };
    const cur = loadRun.current;
    if (!cur) return start();
    cur.next ??= cur.now.then(start, start);
    return cur.next;
  }, []);

  // `loaded`: data baru saja dimuat (saat aplikasi dibuka), jadi cukup dimuat lagi bila akun mengubah sesuatu.
  const refreshAuth = useCallback(async (loaded?: boolean) => {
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
      // Staff KasKu: dialihkan SEBELUM perangkat disiapkan / disinkronkan, jadi data GudanKu & RaB.Ku tidak pernah diunduh
      if (isKaskuOnlyRole(acc.role)) {
        setSyncSession(null);
        if (isLogoutRequest()) {
          await signOut();
          window.history.replaceState(null, '', '/');
          setAccount(null);
          setAuthStatus('signed_out');
        } else {
          setAuthStatus('checking');
          window.location.replace(KASKU_HOME);
        }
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
      const changed = await ensureOwnUserRecord(acc, {
        ...(!localUser?.font_scale && acc.font_scale ? { font_scale: acc.font_scale } : {}),
        ...(!localUser?.theme_mode && acc.theme_mode ? { theme_mode: acc.theme_mode } : {}),
      });
      setSyncSession(acc.auth_user_id);
      startSyncLoop();
      setAuthStatus('ready');
      if (changed || loaded !== true) await reload();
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
    void reload().then(() => (onlineMode ? refreshAuth(true) : undefined));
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
      {/* Notulen 9: SATU pop-up feedback CRUD global (tambah/ubah/hapus/merge/approval/super delete).
          HP (<768px): pop-up tengah layar dengan latar gelap, tanpa tombol OK, ketuk area luar untuk tutup.
          Web (≥768px, 5 Des 2026): bar sticky di bawah layar TANPA latar gelap, halaman tetap bisa diklik:
          [ikon] [judul aksi / pesan + rincian bertumpuk vertikal] [tombol ✕].
          Hilang sendiri setelah 3 dtk (pesan + rincian < 5 kata) atau 5 dtk (garis timer di bawah). */}
      {successToast && (
        <>
          <div
            className="gk-feedback-overlay fixed inset-0 z-[95] flex items-center bg-slate-950/30 py-4 md:hidden"
            aria-live="assertive"
            onClick={() => setToasts((prev) => prev.filter((x) => x.id !== successToast.id))}
          >
            {/* Lebar & margin kiri-kanan = container konten aplikasi (<main> di AppShell: max-w-6xl, px-3 / md:px-6) */}
            <div className="mx-auto w-full max-w-6xl px-3 md:px-6">
              <div
                key={successToast.id}
                role="status"
                className="gk-pop relative flex w-full flex-col items-center gap-2 overflow-hidden rounded-card border border-emerald-200 bg-white p-5 text-center shadow-lg"
              >
                <div className="grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <div className="text-base font-bold text-slate-900">{successToast.title || successTitle(successToast.message)}</div>
                <div className="text-sm text-slate-600">{successToast.message}</div>
                {successToast.lines && successToast.lines.length > 0 && (
                  <div className="flex w-full flex-col gap-0.5 rounded-control bg-slate-50 p-2.5 text-xs text-slate-600">
                    {successToast.lines.map((l) => (
                      <span key={l} className="break-words">
                        {l}
                      </span>
                    ))}
                  </div>
                )}
                <span
                  aria-hidden="true"
                  className="gk-feedback-timer absolute bottom-0 left-0 h-1 w-full origin-left bg-emerald-500"
                  style={{ animationDuration: `${successToast.durationMs ?? FEEDBACK_DURATION_MS}ms` }}
                />
              </div>
            </div>
          </div>
          <div className="gk-feedback-bar pointer-events-none fixed inset-x-0 bottom-0 z-[95] hidden pb-4 md:block" aria-live="assertive">
            <div className="mx-auto w-full max-w-6xl px-6">
              <div
                key={successToast.id}
                role="status"
                className="gk-bar-in pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-card border border-emerald-200 bg-white py-3 pl-4 pr-3 shadow-lg"
              >
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-600">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 self-center">
                  <div className="text-sm font-bold text-slate-900">{successToast.title || successTitle(successToast.message)}</div>
                  <div className="break-words text-sm text-slate-600">{successToast.message}</div>
                  {successToast.lines && successToast.lines.length > 0 && (
                    <div className="flex flex-col gap-0.5 text-xs text-slate-500">
                      {successToast.lines.map((l) => (
                        <span key={l} className="break-words">
                          {l}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Tutup notifikasi"
                  onClick={() => setToasts((prev) => prev.filter((x) => x.id !== successToast.id))}
                  className="shrink-0 rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
                <span
                  aria-hidden="true"
                  className="gk-feedback-timer absolute bottom-0 left-0 h-1 w-full origin-left bg-emerald-500"
                  style={{ animationDuration: `${successToast.durationMs ?? FEEDBACK_DURATION_MS}ms` }}
                />
              </div>
            </div>
          </div>
        </>
      )}
      {/* Notifikasi info/error: tepat di bawah top-bar, latar solid kontras + border & bayangan (Siang & Malam) */}
      <div
        className="gk-feedback-stack fixed left-3 right-3 z-[90] flex flex-col gap-2 sm:left-auto sm:right-4 sm:max-w-sm"
        style={{ top: 'calc(var(--gk-topbar-h, 56px) + 8px)' }}
        aria-live="polite"
      >
        {toasts.filter((t) => t.kind !== 'success').map((t) => (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={`gk-pop flex items-center gap-2 rounded-card border border-l-4 px-4 py-3 text-sm font-semibold shadow-lg ${
              t.kind === 'error'
                ? 'border-red-300 border-l-red-600 bg-white text-red-800'
                : 'border-slate-300 border-l-primary bg-white text-slate-900'
            }`}
          >
            {t.kind === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-primary-ink" />
            )}
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="rounded p-1 hover:bg-slate-100"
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
  if (/(digabung|di-merge|merge)/.test(m)) return 'Data berhasil digabung';
  if (/(super delete|recycle bin)/.test(m)) return 'Masuk Recycle Bin';
  if (/(dipulihkan)/.test(m)) return 'Data berhasil dipulihkan';
  if (/(diimpor|impor)/.test(m)) return 'Impor berhasil';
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
