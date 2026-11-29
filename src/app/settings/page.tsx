'use client';

import { PricePermissionToggle } from '@/components/PricePermissionToggle';
import React, { useEffect, useState } from 'react';
import { UserCog, Users, Plus, Trash2, RefreshCw, Database, Tags, FlaskConical, MapPin, Archive } from 'lucide-react';
import { MasterCategoryPanel } from '@/components/MasterCategoryPanel';
import { MasterPositionPanel } from '@/components/MasterPositionPanel';
import { DummyQaPanel } from '@/components/DummyQaPanel';
import { AccountSecurityPanel } from '@/components/AccountSecurityPanel';
import { OnlineSyncPanel, OnlineUserManagement } from '@/components/OnlineSettingsPanels';
import { useAppData } from '@/context/AppDataContext';
import {
  deleteUserByOwner,
  resetUserSecurityQuestions,
  restoreArchivedSku,
  resetDatabaseToSeed,
  saveSupabaseSettings,
  saveUserByOwner,
  updateOwnProfile,
} from '@/lib/inventoryEngine';
import type { UserRole } from '@/types/database';

export default function SettingsPage() {
  const { snapshot, activeUser, reload, notify, triggerSyncNow, onlineMode } = useAppData();
  const [tab, setTab] = useState<'account' | 'users' | 'masterdata' | 'dummy'>('account');
  const [masterSub, setMasterSub] = useState<'categories' | 'positions' | 'archive'>('categories');

  // Account Profile Form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  // Supabase & Sync config
  const [sbUrl, setSbUrl] = useState('');
  const [sbKey, setSbKey] = useState('');

  // Owner Users CRUD
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('MANDOR');

  useEffect(() => {
    if (activeUser) {
      setFullName(activeUser.full_name);
      setEmail(activeUser.email);
      setPhone(activeUser.phone);
    }
  }, [activeUser]);

  useEffect(() => {
    if (snapshot?.meta) {
      setSbUrl(typeof snapshot.meta.supabase_url === 'string' ? snapshot.meta.supabase_url : '');
      setSbKey(
        typeof snapshot.meta.supabase_anon_key === 'string' ? snapshot.meta.supabase_anon_key : ''
      );
    }
  }, [snapshot]);

  useEffect(() => {
    if (activeUser && activeUser.role !== 'OWNER' && (tab === 'users' || tab === 'dummy')) {
      setTab('account');
    }
    if (activeUser && !['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role) && tab === 'masterdata') {
      setTab('account');
    }
  }, [activeUser, tab]);

  if (!snapshot || !activeUser) return null;

  const isOwner = activeUser.role === 'OWNER';
  const canManageCategories = ['OWNER', 'ADMIN_GUDANG'].includes(activeUser.role);
  const pendingCount = snapshot.offline_sync_queue.filter(
    (q) => q.status === 'PENDING' || q.status === 'ERROR'
  ).length;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Settings</h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          Pengaturan akun pribadi, sinkronisasi offline Dexie/Supabase, dan manajemen Daftar Pengguna.
        </p>
      </div>

      {/* Tabs: Tab 2 Daftar Pengguna ONLY visible if OWNER */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('account')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-bold ${
            tab === 'account'
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-300 bg-white text-slate-700'
          }`}
        >
          <UserCog className="h-4 w-4" /> Pengaturan akun
        </button>

        {isOwner && (
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-bold ${
              tab === 'users'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <Users className="h-4 w-4" /> Daftar Pengguna ({snapshot.users.length})
          </button>
        )}

        {canManageCategories && (
          <button
            type="button"
            onClick={() => setTab('masterdata')}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-bold ${
              tab === 'masterdata'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <Tags className="h-4 w-4" /> Master Data
          </button>
        )}

        {isOwner && (
          <button
            type="button"
            onClick={() => setTab('dummy')}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-bold ${
              tab === 'dummy'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <FlaskConical className="h-4 w-4" /> Data Dummy QA
          </button>
        )}
      </div>

      {/* TAB 1: PENGATURAN AKUN */}
      {tab === 'account' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await updateOwnProfile(snapshot, {
                full_name: fullName,
                email,
                phone,
              });
              notify('Profil akun berhasil diperbarui.', 'success');
              await reload();
            }}
            className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="text-base font-extrabold text-slate-900">Edit Profil</h2>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              Nama Lengkap *
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm font-medium"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              Email *
              <input
                type="email"
                required
                readOnly={onlineMode}
                title={onlineMode ? 'Email login diubah oleh OWNER di Daftar Pengguna' : undefined}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm font-medium"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              No. Telepon
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm font-medium"
              />
            </label>
            <button
              type="submit"
              className="mt-1 min-h-[46px] rounded-xl bg-amber-600 text-sm font-extrabold text-white hover:bg-amber-700"
            >
              Simpan Profil
            </button>
          </form>

          <AccountSecurityPanel />

          {onlineMode && <OnlineSyncPanel />}

          {/* Offline Queue & Supabase Connection (mode lokal) */}
          {!onlineMode && (
          <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <Database className="h-4 w-4 text-amber-600" /> Offline Sync Queue & Supabase
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Antrean transaksi tertunda: <strong>{pendingCount}</strong> item. Secara default berjalan offline-first di Dexie IndexedDB.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void triggerSyncNow()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Sinkronkan Antrean ({pendingCount})
              </button>
              <button
                type="button"
                onClick={async () => {
                  await resetDatabaseToSeed();
                  notify('Database Dexie di-reset ke seed data awal.', 'success');
                  await reload();
                }}
                className="inline-flex min-h-[40px] items-center rounded-xl bg-red-100 px-3.5 text-xs font-bold text-red-800"
              >
                Reset Seed Data Awal
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saveSupabaseSettings(sbUrl, sbKey);
                notify('Konfigurasi Supabase disimpan.', 'success');
                await reload();
              }}
              className="flex flex-col gap-2.5 border-t border-slate-200 pt-3"
            >
              <div className="text-xs font-bold text-slate-700">Koneksi Supabase Cloud (Opsional)</div>
              <input
                type="url"
                value={sbUrl}
                onChange={(e) => setSbUrl(e.target.value)}
                placeholder="https://xxxx.supabase.co"
                className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
              />
              <input
                type="text"
                value={sbKey}
                onChange={(e) => setSbKey(e.target.value)}
                placeholder="Supabase Anon Key"
                className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
              />
              <button
                type="submit"
                className="min-h-[40px] rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-800"
              >
                Simpan Kredensial Supabase
              </button>
            </form>

            {snapshot.offline_sync_queue.length > 0 && (
              <div className="flex max-h-48 flex-col gap-1.5 overflow-y-auto border-t border-slate-200 pt-3">
                {[...snapshot.offline_sync_queue]
                  .reverse()
                  .slice(0, 8)
                  .map((q) => (
                    <div key={q.queue_id} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
                      <div className="flex justify-between font-bold">
                        <span>{q.action_type}</span>
                        <span
                          className={
                            q.status === 'PENDING'
                              ? 'text-amber-700'
                              : q.status === 'ERROR'
                              ? 'text-red-700'
                              : 'text-emerald-700'
                          }
                        >
                          {q.status}
                        </span>
                      </div>
                      <div className="text-slate-600">{q.summary}</div>
                    </div>
                  ))}
              </div>
            )}
          </div>
          )}
        </div>
      )}

      {tab === 'users' && isOwner && onlineMode && <OnlineUserManagement />}

      {/* TAB 2: DAFTAR PENGGUNA (KHUSUS OWNER) — mode lokal */}
      {tab === 'users' && isOwner && !onlineMode && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-extrabold text-slate-900">Daftar Pengguna Aktif & Nonaktif</h2>
            {snapshot.users.map((u) => (
              <div
                key={u.user_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <strong className="text-sm text-slate-900">{u.full_name}</strong>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                      {u.role}
                    </span>
                    {!u.is_active && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">
                        Nonaktif
                      </span>
                    )}
                  </div>
                  <div className="text-slate-500">
                    {u.email} · {u.phone}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Pertanyaan keamanan: {u.has_set_security_questions ? 'sudah diatur' : 'belum diatur'}
                    {u.has_set_security_questions && u.user_id !== activeUser.user_id && (
                      <button
                        type="button"
                        onClick={async () => {
                          await resetUserSecurityQuestions(snapshot, u.user_id);
                          notify(`Pertanyaan keamanan ${u.full_name} di-reset. Ia akan diminta mengisi ulang.`, 'info');
                          await reload();
                        }}
                        className="ml-2 font-bold text-amber-700 underline"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <PricePermissionToggle snapshot={snapshot} user={u} notify={notify} onDone={reload} />
                  <select
                    aria-label={`Role untuk ${u.full_name}`}
                    value={u.role}
                    onChange={async (e) => {
                      await saveUserByOwner(snapshot, {
                        ...u,
                        role: e.target.value as UserRole,
                      });
                      notify(`Role ${u.full_name} diubah.`, 'success');
                      await reload();
                    }}
                    className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold"
                  >
                    <option value="OWNER">OWNER</option>
                    <option value="ADMIN_GUDANG">ADMIN_GUDANG</option>
                    <option value="MANDOR">MANDOR</option>
                  </select>
                  {u.user_id !== activeUser.user_id && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          await saveUserByOwner(snapshot, { ...u, is_active: !u.is_active });
                          await reload();
                        }}
                        className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-bold text-slate-700"
                      >
                        {u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus ${u.full_name}`}
                        onClick={async () => {
                          await deleteUserByOwner(snapshot, u.user_id);
                          notify('Pengguna dihapus.', 'info');
                          await reload();
                        }}
                        className="rounded-lg bg-red-100 p-2 text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveUserByOwner(snapshot, {
                full_name: newUserName,
                email: newUserEmail,
                role: newUserRole,
                phone: newUserPhone,
                is_active: true,
              });
              setNewUserName('');
              setNewUserEmail('');
              setNewUserPhone('');
              notify('Pengguna baru ditambahkan.', 'success');
              await reload();
            }}
            className="flex h-fit flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="text-base font-extrabold text-slate-900">Tambah Pengguna Baru (Owner)</h2>
            <input
              type="text"
              required
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="Nama Lengkap"
              className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
            />
            <input
              type="email"
              required
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="Email (contoh: budi@gudanku.id)"
              className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm font-bold"
              >
                <option value="ADMIN_GUDANG">ADMIN_GUDANG</option>
                <option value="MANDOR">MANDOR</option>
                <option value="OWNER">OWNER</option>
              </select>
              <input
                type="text"
                value={newUserPhone}
                onChange={(e) => setNewUserPhone(e.target.value)}
                placeholder="No. HP (081...)"
                className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-amber-600 text-sm font-extrabold text-white hover:bg-amber-700"
            >
              <Plus className="h-4 w-4" /> Tambah Pengguna
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: MASTER DATA (OWNER & ADMIN_GUDANG) — Master Kategori + Master Posisi Akurat */}
      {tab === 'masterdata' && canManageCategories && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMasterSub('categories')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                masterSub === 'categories' ? 'border-amber-500 bg-amber-50 text-amber-900' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              <Tags className="h-3.5 w-3.5" /> Master Kategori ({(snapshot.master_categories || []).length})
            </button>
            <button
              type="button"
              onClick={() => setMasterSub('positions')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                masterSub === 'positions' ? 'border-amber-500 bg-amber-50 text-amber-900' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" /> Master Posisi Akurat ({(snapshot.accurate_positions || []).length})
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={() => setMasterSub('archive')}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                  masterSub === 'archive' ? 'border-amber-500 bg-amber-50 text-amber-900' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                <Archive className="h-3.5 w-3.5" /> Arsip SKU ({snapshot.assets.filter((a) => a.is_archived).length})
              </button>
            )}
          </div>
          {masterSub === 'categories' && <MasterCategoryPanel />}
          {masterSub === 'positions' && <MasterPositionPanel />}
          {masterSub === 'archive' && isOwner && (
            <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-extrabold text-slate-900">Arsip SKU (hasil Super Delete)</h2>
              <p className="text-xs text-slate-500">
                SKU di sini disembunyikan dari Master Aset dan saran Tambah Barang, tetapi riwayatnya tetap utuh. Pulihkan bila salah arsip.
              </p>
              {snapshot.assets.filter((a) => a.is_archived).length === 0 && (
                <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">Belum ada SKU yang diarsipkan.</div>
              )}
              {snapshot.assets
                .filter((a) => a.is_archived)
                .map((a) => (
                  <div key={a.asset_id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                    <div>
                      <strong className="text-slate-900">{a.asset_name}</strong>
                      <div className="text-slate-500">
                        {a.asset_id} · diarsipkan {a.archived_at ? new Date(a.archived_at).toLocaleDateString('id-ID') : '-'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await restoreArchivedSku(snapshot, a.asset_id);
                        notify(`SKU ${a.asset_name} dipulihkan.`, 'success');
                        await reload();
                      }}
                      className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 font-bold text-slate-800"
                    >
                      Pulihkan
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: DATA DUMMY QA (OWNER) */}
      {tab === 'dummy' && isOwner && <DummyQaPanel />}
    </div>
  );
}
