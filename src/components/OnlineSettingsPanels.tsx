'use client';

import { ALL_ROLES, canUseUpahku, roleLabel } from '@/lib/roles';
import { adaAntrean, kirimAntrean, pakaiAkun, useHitungDraf } from '@/lib/upahku/antrean';
import { PricePermissionToggle } from '@/components/PricePermissionToggle';
import React, { useCallback, useEffect, useState } from 'react';
import { Cloud, KeyRound, Plus, RefreshCw, Trash2, UserPlus } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { listLoginAccounts, manageLoginAccount, type OnlineAccount } from '@/lib/onlineAuth';
import { deleteUserByOwner, resetUserSecurityQuestions, saveUserByOwner } from '@/lib/inventoryEngine';
import type { UserRecord, UserRole } from '@/types/database';

// Update 3 Des 2026: + ADMIN; ADMIN_GUDANG tampil sebagai "Staff Gudang"
const ROLES: UserRole[] = ALL_ROLES;
const inputCls = 'min-h-[42px] rounded-control border border-slate-300 px-3 text-sm';

/** Status sinkronisasi Mode Online (pengganti form kredensial Supabase manual). */
export function OnlineSyncPanel() {
  const { snapshot, outboxCount, lastSyncError, triggerSyncNow, online, account } = useAppData();
  // UpahKu punya penyimpan sendiri, di luar sync_records; hanya Owner dan Admin yang memilikinya
  const upahku = canUseUpahku(account);
  const draf = useHitungDraf();
  const absenTertahan = upahku ? draf.belumDisimpan + draf.belumTerkirim + draf.bermasalah : 0;
  useEffect(() => {
    if (upahku) pakaiAkun(account?.auth_user_id ?? null);
  }, [upahku, account?.auth_user_id]);
  const lastAt = typeof snapshot?.meta?.sync_last_at === 'string' ? snapshot.meta.sync_last_at : null;
  return (
    <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
        <Cloud className="h-4 w-4 text-primary-ink" /> Sinkronisasi Cloud
      </h2>
      <div className="grid gap-1 text-xs text-slate-600">
        <div>
          Login sebagai: <strong>{account?.email}</strong> ({roleLabel(account?.role)})
        </div>
        <div>Status: {online ? 'Online' : 'Offline (perubahan disimpan di HP ini)'}</div>
        <div>
          Belum terkirim: <strong>{outboxCount}</strong> perubahan
        </div>
        {absenTertahan > 0 && (
          <div>
            Absen UpahKu belum tersimpan: <strong>{absenTertahan}</strong> isian
          </div>
        )}
        <div>Sinkron terakhir: {lastAt ? new Date(lastAt).toLocaleString('id-ID') : 'belum pernah'}</div>
        {lastSyncError && <div className="font-semibold text-red-700">Error terakhir: {lastSyncError}</div>}
      </div>
      <p className="text-[0.6875rem] text-slate-500">
        Data dikirim & diambil otomatis setiap ±20 detik saat aplikasi terbuka dan online. Bila dua orang mengubah data yang
        sama hampir bersamaan, perubahan yang terkirim terakhir yang dipakai.
      </p>
      <button
        type="button"
        onClick={() => {
          void triggerSyncNow();
          if (adaAntrean()) void kirimAntrean();
        }}
        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-control bg-brand px-3.5 text-xs font-bold text-white"
      >
        <RefreshCw className="h-3.5 w-3.5" /> Sinkronkan Sekarang
      </button>
    </div>
  );
}

/** Daftar Pengguna Mode Online: setiap pengguna = data users + akun login Supabase. */
export function OnlineUserManagement() {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const [accounts, setAccounts] = useState<OnlineAccount[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pwFor, setPwFor] = useState<string | null>(null);
  const [pwValue, setPwValue] = useState('');
  const [loginFor, setLoginFor] = useState<string | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', role: 'ADMIN_GUDANG' as UserRole, password: '' });

  const loadAccounts = useCallback(async () => {
    try {
      const res = await listLoginAccounts();
      setAccounts(res.accounts);
      setLoadError(null);
    } catch (err) {
      setLoadError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  if (!snapshot || !activeUser) return null;
  const accByUser = new Map((accounts || []).map((a) => [a.app_user_id, a]));

  const act = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try {
      await fn();
      notify(okMsg, 'success');
      await loadAccounts();
      await reload();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const changeRole = (u: UserRecord, role: UserRole) =>
    act(async () => {
      if (accByUser.has(u.user_id)) await manageLoginAccount({ action: 'update', app_user_id: u.user_id, role });
      await saveUserByOwner(snapshot, { ...u, role });
    }, `Role ${u.full_name} diubah.`);

  const toggleActive = (u: UserRecord) =>
    act(async () => {
      if (accByUser.has(u.user_id)) await manageLoginAccount({ action: 'update', app_user_id: u.user_id, is_active: !u.is_active });
      await saveUserByOwner(snapshot, { ...u, is_active: !u.is_active });
    }, `${u.full_name} ${u.is_active ? 'dinonaktifkan' : 'diaktifkan'}.`);

  const removeUser = (u: UserRecord) =>
    act(async () => {
      if (accByUser.has(u.user_id)) await manageLoginAccount({ action: 'delete', app_user_id: u.user_id });
      await deleteUserByOwner(snapshot, u.user_id);
    }, 'Pengguna dihapus.');

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-2.5 rounded-card border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Daftar Pengguna & Akun Login</h2>
        {loadError && <div className="rounded-control bg-red-50 p-2 text-xs font-semibold text-red-800">{loadError}</div>}
        {snapshot.users.map((u) => {
          const acc = accByUser.get(u.user_id);
          const self = u.user_id === activeUser.user_id;
          return (
            <div key={u.user_id} className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <strong className="text-sm text-slate-900">{u.full_name}</strong>
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">{roleLabel(u.role)}</span>
                {!u.is_active && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">Nonaktif</span>}
                {accounts && !acc && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">Belum punya login</span>
                )}
              </div>
              <div className="text-slate-500">
                {acc?.email || u.email} {u.phone ? `· ${u.phone}` : ''}
              </div>
              <div className="text-[0.6875rem] text-slate-500">
                Pertanyaan keamanan: {u.has_set_security_questions ? 'sudah diatur' : 'belum diatur'}
                {u.has_set_security_questions && !self && (
                  <button
                    type="button"
                    onClick={() => act(() => resetUserSecurityQuestions(snapshot, u.user_id), `Pertanyaan keamanan ${u.full_name} di-reset.`)}
                    className="ml-2 font-bold text-brand underline"
                  >
                    Reset
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <PricePermissionToggle snapshot={snapshot} user={u} notify={notify} onDone={reload} />
                <select
                  aria-label={`Role untuk ${u.full_name}`}
                  value={u.role}
                  disabled={busy || self}
                  onChange={(e) => void changeRole(u, e.target.value as UserRole)}
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {roleLabel(r)}
                    </option>
                  ))}
                </select>
                {acc && !self && (
                  <button
                    type="button"
                    onClick={() => {
                      setPwFor(u.user_id);
                      setPwValue('');
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 font-bold text-slate-700"
                  >
                    <KeyRound className="h-3.5 w-3.5" /> Atur ulang password
                  </button>
                )}
                {accounts && !acc && (
                  <button
                    type="button"
                    onClick={() => {
                      setLoginFor(u.user_id);
                      setLoginEmail(u.email);
                      setPwValue('');
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 font-bold text-amber-900"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Buat login
                  </button>
                )}
                {!self && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void toggleActive(u)}
                      className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-bold text-slate-700"
                    >
                      {u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Hapus ${u.full_name}`}
                      onClick={() => {
                        if (window.confirm(`Hapus ${u.full_name} beserta akun loginnya?`)) void removeUser(u);
                      }}
                      className="rounded-lg bg-red-100 p-2 text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>

              {pwFor === u.user_id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(async () => {
                      await manageLoginAccount({ action: 'set_password', app_user_id: u.user_id, password: pwValue });
                      setPwFor(null);
                    }, `Password ${u.full_name} diperbarui. Beri tahu password baru secara langsung.`);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    placeholder="Password baru (min. 6)"
                    value={pwValue}
                    onChange={(e) => setPwValue(e.target.value)}
                    className={`${inputCls} flex-1`}
                  />
                  <button type="submit" disabled={busy} className="rounded-control bg-primary px-3 text-sm font-semibold text-primary-fg">
                    Simpan
                  </button>
                  <button type="button" onClick={() => setPwFor(null)} className="rounded-control border border-slate-300 px-3 text-xs font-bold">
                    Batal
                  </button>
                </form>
              )}

              {loginFor === u.user_id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(async () => {
                      await manageLoginAccount({
                        action: 'create',
                        app_user_id: u.user_id,
                        email: loginEmail,
                        password: pwValue,
                        full_name: u.full_name,
                        role: u.role,
                      });
                      await saveUserByOwner(snapshot, { ...u, email: loginEmail.trim().toLowerCase() });
                      setLoginFor(null);
                    }, `Login untuk ${u.full_name} dibuat.`);
                  }}
                  className="flex flex-col gap-2"
                >
                  <input type="email" required value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} placeholder="Email login" className={inputCls} />
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    placeholder="Password awal (min. 6)"
                    value={pwValue}
                    onChange={(e) => setPwValue(e.target.value)}
                    className={inputCls}
                  />
                  <div className="flex gap-2">
                    <button type="submit" disabled={busy} className="min-h-[38px] flex-1 rounded-control bg-primary text-sm font-semibold text-primary-fg">
                      Buat Login
                    </button>
                    <button type="button" onClick={() => setLoginFor(null)} className="rounded-control border border-slate-300 px-3 text-xs font-bold">
                      Batal
                    </button>
                  </div>
                </form>
              )}
            </div>
          );
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void act(async () => {
            const userId = crypto.randomUUID();
            await manageLoginAccount({
              action: 'create',
              app_user_id: userId,
              email: form.email,
              password: form.password,
              full_name: form.full_name,
              role: form.role,
            });
            await saveUserByOwner(snapshot, {
              user_id: userId,
              full_name: form.full_name,
              email: form.email.trim().toLowerCase(),
              role: form.role,
              phone: form.phone,
              is_active: true,
            });
            setForm({ full_name: '', email: '', phone: '', role: 'ADMIN_GUDANG', password: '' });
          }, 'Pengguna baru & akun loginnya dibuat.');
        }}
        className="flex h-fit flex-col gap-3 rounded-card border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 className="text-base font-bold text-slate-900">Tambah Pengguna Baru</h2>
        <input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Nama Lengkap" className={inputCls} />
        <input
          type="email"
          required
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          placeholder="Email untuk login"
          className={inputCls}
        />
        <input
          type="password"
          autoComplete="new-password"
          required
          minLength={6}
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          placeholder="Password awal (min. 6 karakter)"
          className={inputCls}
        />
        <div className="grid grid-cols-2 gap-3">
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })} className={`${inputCls} font-bold`}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {roleLabel(r)}
              </option>
            ))}
          </select>
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="No. HP (081...)" className={inputCls} />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-control bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
        >
          <Plus className="h-4 w-4" /> Tambah Pengguna
        </button>
        <p className="text-[0.6875rem] text-slate-500">
          Pengguna langsung bisa login dengan email & password ini di HP mana pun. Sampaikan password awalnya secara langsung.
        </p>
      </form>
    </div>
  );
}
