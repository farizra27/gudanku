'use client';

import { isOwnerLike } from '@/lib/roles';
import React, { useEffect, useState } from 'react';
import { CloudDownload, CloudUpload, Download, KeyRound, LogIn, LogOut, Sparkles, Warehouse } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { bootstrapOwner, ensureOwnUserRecord, getServerStatus, signIn } from '@/lib/onlineAuth';
import {
  clearToCleanStart,
  countLocalRecords,
  countRemoteRecords,
  exportLocalBackup,
  replaceLocalWithRemote,
  uploadAllLocalData,
} from '@/lib/syncEngine';

const inputCls = 'min-h-[46px] rounded-control border border-slate-300 bg-white px-3 text-sm font-medium';
const btnPrimary =
  'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-control bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-60';
const btnGhost =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-control border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 disabled:opacity-60';

function Frame({ children }: { children: React.ReactNode }) {
  return (
    // Notulen 8.1: latar halaman login bergradasi mewah berlapis (Light: pearl/ivory/slate + glow champagne & safir,
    // Dark: obsidian/midnight navy/charcoal + glow lembut). Lihat .gk-login-bg di globals.css.
    <div className="gk-login-bg flex min-h-[100dvh] items-center justify-center p-4">
      <div className="relative z-10 flex w-full max-w-sm flex-col gap-4 rounded-card border border-white/60 bg-white/90 p-6 shadow-lg backdrop-blur-md dark:border-white/10 dark:bg-surface/90">
        <div className="flex items-center gap-2">
          <div className="grid h-10 w-10 place-items-center rounded-control bg-brand text-primary">
            <Warehouse className="h-5 w-5" />
          </div>
          <div>
            <div className="text-lg font-bold text-slate-900">GudanKu</div>
            <div className="text-xs text-slate-500">Pergudangan, Aset & Progres Proyek</div>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="rounded-control border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">{message}</div>;
}

/** Layar login + Setup OWNER pertama (Mode Online). */
export function OnlineLoginScreen() {
  const { authError, refreshAuth } = useAppData();
  const [mode, setMode] = useState<'login' | 'setup'>('login');
  const [hasAccounts, setHasAccounts] = useState<boolean | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getServerStatus()
      .then((s) => {
        setHasAccounts(s.hasAccounts);
        if (!s.online) setServerError('Server belum lengkap: SUPABASE_SERVICE_ROLE_KEY belum diisi di Environment Variables.');
        else if (!s.hasAccounts) setMode('setup');
      })
      .catch((err: Error) => {
        setServerError(navigator.onLine ? err.message : null);
      });
  }, []);

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
      await refreshAuth();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submitSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await bootstrapOwner({ setup_code: setupCode, email, password, full_name: fullName });
      await signIn(email, password);
      await refreshAuth();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'setup') {
    return (
      <Frame>
        <div>
          <h1 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Sparkles className="h-4 w-4 text-primary-ink" /> Setup Pertama: Akun ADMIN
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Belum ada akun sama sekali. Buat akun ADMIN utama. Kode Setup ada di Environment Variables server
            (<code>GUDANKU_SETUP_CODE</code>).
          </p>
        </div>
        <ErrorBox message={serverError || error} />
        <form onSubmit={submitSetup} className="flex flex-col gap-3">
          <input className={inputCls} required placeholder="Kode Setup" value={setupCode} onChange={(e) => setSetupCode(e.target.value)} />
          <input className={inputCls} required placeholder="Nama lengkap" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <input className={inputCls} required type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input
            className={inputCls}
            required
            type="password"
            minLength={6}
            autoComplete="new-password"
            placeholder="Password (min. 6 karakter)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="submit" disabled={busy} className={btnPrimary}>
            <KeyRound className="h-4 w-4" /> {busy ? 'Membuat akun...' : 'Buat Akun ADMIN'}
          </button>
        </form>
        {hasAccounts !== false && (
          <button type="button" onClick={() => setMode('login')} className="text-xs font-bold text-brand underline">
            Sudah punya akun? Login
          </button>
        )}
      </Frame>
    );
  }

  return (
    <Frame>
      <h1 className="text-base font-bold text-slate-900">Masuk</h1>
      <ErrorBox message={authError || serverError || error} />
      <form onSubmit={submitLogin} className="flex flex-col gap-3">
        <input className={inputCls} required type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input
          className={inputCls}
          required
          type="password"
          autoComplete="current-password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button type="submit" disabled={busy} className={btnPrimary}>
          <LogIn className="h-4 w-4" /> {busy ? 'Masuk...' : 'Masuk'}
        </button>
      </form>
      <p className="text-[0.6875rem] text-slate-500">
        Lupa password? Minta ADMIN mengatur ulang password Anda di Settings → Daftar Pengguna.
      </p>
      {hasAccounts === false && (
        <button type="button" onClick={() => setMode('setup')} className="text-xs font-bold text-brand underline">
          Setup pertama (buat akun ADMIN)
        </button>
      )}
    </Frame>
  );
}

/** Pertama kali login di HP / browser ini: ambil data cloud, atau (OWNER, cloud kosong) unggah data awal. */
export function DeviceInitScreen() {
  const { account, refreshAuth, logout, notify } = useAppData();
  const [remoteCount, setRemoteCount] = useState<number | null>(null);
  const [localCount, setLocalCount] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    countLocalRecords().then(setLocalCount).catch(() => undefined);
    countRemoteRecords()
      .then(setRemoteCount)
      .catch((err: Error) => setError(navigator.onLine ? err.message : 'Perangkat sedang offline. Login pertama di HP ini butuh internet.'));
  }, []);

  if (!account) return null;
  const isOwner = isOwnerLike(account.role);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
      await refreshAuth();
      notify('Data perangkat ini sudah tersinkron dengan cloud.', 'success');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const downloadBackup = async () => {
    const blob = await exportLocalBackup();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gudanku-cadangan-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <Frame>
      <div>
        <h1 className="text-base font-bold text-slate-900">Halo, {account.full_name || account.email}</h1>
        <p className="mt-1 text-xs text-slate-500">
          Ini pertama kalinya akun Anda dipakai di perangkat ini. Pilih cara menyiapkan data.
        </p>
      </div>
      <ErrorBox message={error} />

      {remoteCount === null && !error && <div className="text-xs text-slate-500">Memeriksa data di cloud...</div>}

      {remoteCount !== null && remoteCount > 0 && (
        <>
          <p className="text-xs text-slate-600">
            Cloud sudah berisi <strong>{remoteCount}</strong> data. Data di perangkat ini akan diganti dengan data cloud supaya
            semua HP sama.
          </p>
          {localCount > 0 && (
            <button type="button" onClick={() => void downloadBackup()} className={btnGhost}>
              <Download className="h-4 w-4" /> Unduh cadangan data perangkat ini dulu
            </button>
          )}
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void run('pull', () => replaceLocalWithRemote(account.auth_user_id))}
            className={btnPrimary}
          >
            <CloudDownload className="h-4 w-4" /> {busy === 'pull' ? 'Mengambil data...' : 'Ambil data dari cloud'}
          </button>
        </>
      )}

      {remoteCount === 0 && isOwner && (
        <>
          <p className="text-xs text-slate-600">
            Cloud masih kosong. Perangkat ini berisi <strong>{localCount}</strong> data (bisa berupa data contoh / data uji).
          </p>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() =>
              void run('clean', async () => {
                await ensureOwnUserRecord(account);
                await clearToCleanStart(account.app_user_id);
                await uploadAllLocalData(account.auth_user_id);
              })
            }
            className={btnPrimary}
          >
            <Sparkles className="h-4 w-4" /> {busy === 'clean' ? 'Menyiapkan...' : 'Mulai bersih (master saja)'}
          </button>
          <p className="-mt-2 text-[0.6875rem] text-slate-500">
            Menyimpan Master Kategori, Gudang, Posisi, Progres Kerja & Task. Data contoh, barang, proyek, dan pengguna lain dihapus.
          </p>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() =>
              void run('upload', async () => {
                await ensureOwnUserRecord(account);
                await uploadAllLocalData(account.auth_user_id);
              })
            }
            className={btnGhost}
          >
            <CloudUpload className="h-4 w-4" /> {busy === 'upload' ? 'Mengunggah...' : 'Unggah semua data perangkat ini'}
          </button>
        </>
      )}

      {remoteCount === 0 && !isOwner && (
        <p className="rounded-control bg-amber-50 p-3 text-xs font-semibold text-amber-900">
          Data cloud belum disiapkan. Minta OWNER login lebih dulu untuk menyiapkan data awal, lalu coba lagi.
        </p>
      )}

      <button type="button" onClick={() => void logout()} className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-slate-500">
        <LogOut className="h-3.5 w-3.5" /> Keluar
      </button>
    </Frame>
  );
}
