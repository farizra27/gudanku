'use client';

import { PricePermissionToggle } from '@/components/PricePermissionToggle';
import React, { useEffect, useState } from 'react';
import { UserCog, Users, Plus, Trash2, RefreshCw, Database, Tags, FlaskConical, MapPin, Archive, SlidersHorizontal, Boxes } from 'lucide-react';
import { SkuArchivePanel } from '@/components/SkuArchivePanel';
import { AppSettingsPanel } from '@/components/AppSettingsPanel';
import { MasterCategoryPanel } from '@/components/MasterCategoryPanel';
import { MasterPositionPanel } from '@/components/MasterPositionPanel';
import { WarehousePanel } from '@/components/WarehousePanel';
import { DummyQaPanel } from '@/components/DummyQaPanel';
import { AccountSecurityPanel } from '@/components/AccountSecurityPanel';
import { OnlineSyncPanel, OnlineUserManagement } from '@/components/OnlineSettingsPanels';
import { useAppData } from '@/context/AppDataContext';
import {
  deleteUserByOwner,
  getWarehouses,
  resetUserSecurityQuestions,
  resetDatabaseToSeed,
  saveSupabaseSettings,
  saveUserByOwner,
  updateOwnProfile,
} from '@/lib/inventoryEngine';
import type { UserRole } from '@/types/database';

export default function SettingsPage() {
  const { snapshot, activeUser, reload, notify, triggerSyncNow, onlineMode } = useAppData();
  const [tab, setTab] = useState<'account' | 'users' | 'masterdata' | 'archive' | 'dummy' | 'app'>('account');
  const [masterSub, setMasterSub] = useState<'categories' | 'positions' | 'warehouses'>('categories');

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
    if (activeUser && activeUser.role !== 'OWNER' && (tab === 'users' || tab === 'dummy' || tab === 'archive')) {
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
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Settings</h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          Pengaturan akun pribadi, sinkronisasi offline Dexie/Supabase, dan manajemen Daftar Pengguna.
        </p>
      </div>

      {/* Tabs: Tab 2 Daftar Pengguna ONLY visible if OWNER.
          Notulen 7: 1 baris horizontal-scroll di HP (tidak terpotong / tidak wrap). */}
      <div role="tablist" aria-label="Menu Settings" className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto whitespace-nowrap px-3 pb-1 md:mx-0 md:px-0">
        <button
          type="button"
          onClick={() => setTab('account')}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-control border px-4 text-xs font-bold ${
            tab === 'account'
              ? 'border-slate-900 bg-brand text-white'
              : 'border-slate-300 bg-white text-slate-700'
          }`}
        >
          <UserCog className="h-4 w-4" /> Pengaturan Akun
        </button>

        {/* Notulen 8: Pengaturan Aplikasi tepat di kanan Pengaturan Akun */}
        <button
          type="button"
          onClick={() => setTab('app')}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-control border px-4 text-xs font-bold ${
            tab === 'app'
              ? 'border-slate-900 bg-brand text-white'
              : 'border-slate-300 bg-white text-slate-700'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" /> Pengaturan Aplikasi
        </button>


        {canManageCategories && (
          <button
            type="button"
            onClick={() => setTab('masterdata')}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-control border px-4 text-xs font-bold ${
              tab === 'masterdata'
                ? 'border-slate-900 bg-brand text-white'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <Tags className="h-4 w-4" /> Master Data
          </button>
        )}

        {isOwner && (
          <button
            type="button"
            onClick={() => setTab('archive')}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-control border px-4 text-xs font-bold ${
              tab === 'archive'
                ? 'border-slate-900 bg-brand text-white'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <Archive className="h-4 w-4" /> Arsip SKU ({snapshot.assets.filter((a) => a.is_archived).length})
          </button>
        )}

        {isOwner && (
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-control border px-4 text-xs font-bold ${
              tab === 'users'
                ? 'border-slate-900 bg-brand text-white'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <Users className="h-4 w-4" /> Daftar Pengguna ({snapshot.users.length})
          </button>
        )}
        {isOwner && (
          <button
            type="button"
            onClick={() => setTab('dummy')}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-control border px-4 text-xs font-bold ${
              tab === 'dummy'
                ? 'border-slate-900 bg-brand text-white'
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
            className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="text-base font-bold text-slate-900">Edit Profil</h2>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              Nama Lengkap *
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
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
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
              No. Telepon
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-medium"
              />
            </label>
            <button
              type="submit"
              className="mt-1 min-h-[46px] rounded-control bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover"
            >
              Simpan Profil
            </button>
          </form>

          <AccountSecurityPanel />

          {onlineMode && <OnlineSyncPanel />}

          {/* Offline Queue & Supabase Connection (mode lokal) */}
          {!onlineMode && (
          <div className="flex flex-col gap-4 rounded-card border border-slate-200 bg-white p-5 shadow-sm">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Database className="h-4 w-4 text-primary-ink" /> Offline Sync Queue & Supabase
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Antrean transaksi tertunda: <strong>{pendingCount}</strong> item. Secara default berjalan offline-first di Dexie IndexedDB.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void triggerSyncNow()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-control bg-brand px-3.5 text-xs font-bold text-white"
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
                className="inline-flex min-h-[40px] items-center rounded-control bg-red-100 px-3.5 text-xs font-bold text-red-800"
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
                className="min-h-[40px] rounded-control border border-slate-300 px-3 text-xs"
              />
              <input
                type="text"
                value={sbKey}
                onChange={(e) => setSbKey(e.target.value)}
                placeholder="Supabase Anon Key"
                className="min-h-[40px] rounded-control border border-slate-300 px-3 text-xs"
              />
              <button
                type="submit"
                className="min-h-[40px] rounded-control border border-slate-300 bg-slate-50 text-xs font-bold text-slate-800"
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
                              ? 'text-brand'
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
          <div className="flex flex-col gap-2.5 rounded-card border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">Daftar Pengguna Aktif & Nonaktif</h2>
            {snapshot.users.map((u) => (
              <div
                key={u.user_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 p-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <strong className="text-sm text-slate-900">{u.full_name}</strong>
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                      {u.role}
                    </span>
                    {!u.is_active && (
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                        Nonaktif
                      </span>
                    )}
                  </div>
                  <div className="text-slate-500">
                    {u.email} · {u.phone}
                  </div>
                  <div className="text-[0.6875rem] text-slate-500">
                    Pertanyaan keamanan: {u.has_set_security_questions ? 'sudah diatur' : 'belum diatur'}
                    {u.has_set_security_questions && u.user_id !== activeUser.user_id && (
                      <button
                        type="button"
                        onClick={async () => {
                          await resetUserSecurityQuestions(snapshot, u.user_id);
                          notify(`Pertanyaan keamanan ${u.full_name} di-reset. Ia akan diminta mengisi ulang.`, 'info');
                          await reload();
                        }}
                        className="ml-2 font-bold text-brand underline"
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
                          notify('Pengguna dihapus.', 'success');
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
            className="flex h-fit flex-col gap-3 rounded-card border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="text-base font-bold text-slate-900">Tambah Pengguna Baru (Owner)</h2>
            <input
              type="text"
              required
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="Nama Lengkap"
              className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
            />
            <input
              type="email"
              required
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="Email (contoh: budi@gudanku.id)"
              className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm font-bold"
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
                className="min-h-[42px] rounded-control border border-slate-300 px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-control bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" /> Tambah Pengguna
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: MASTER DATA (OWNER & ADMIN_GUDANG) — Master Kategori + Master Posisi Akurat + Gudang (Notulen 8.1) */}
      {tab === 'masterdata' && canManageCategories && (
        <div className="flex flex-col gap-4">
          <div className="no-scrollbar flex gap-2 overflow-x-auto whitespace-nowrap">
            <button
              type="button"
              onClick={() => setMasterSub('categories')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-control border px-3 text-xs font-bold ${
                masterSub === 'categories' ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              <Tags className="h-3.5 w-3.5" /> Master Kategori ({(snapshot.master_categories || []).length})
            </button>
            <button
              type="button"
              onClick={() => setMasterSub('positions')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-control border px-3 text-xs font-bold ${
                masterSub === 'positions' ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" /> Master Posisi Akurat ({(snapshot.accurate_positions || []).length})
            </button>
            {/* Notulen 8.1: Gudang dipindah dari Sidebar ke Master Data */}
            <button
              type="button"
              onClick={() => setMasterSub('warehouses')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-control border px-3 text-xs font-bold ${
                masterSub === 'warehouses' ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              <Boxes className="h-3.5 w-3.5" /> Gudang ({getWarehouses(snapshot).length})
            </button>
          </div>
          {masterSub === 'categories' && <MasterCategoryPanel />}
          {masterSub === 'positions' && <MasterPositionPanel />}
          {masterSub === 'warehouses' && <WarehousePanel />}
        </div>
      )}

      {/* Notulen 7: TAB ARSIP SKU (OWNER) — Super Delete 2 tahap + Recycle Bin */}
      {tab === 'archive' && isOwner && <SkuArchivePanel />}

      {/* TAB 4: DATA DUMMY QA (OWNER) */}
      {tab === 'dummy' && isOwner && <DummyQaPanel />}

      {/* Notulen 7: TAB PENGATURAN APLIKASI (semua role) — ukuran font per user */}
      {tab === 'app' && <AppSettingsPanel />}
    </div>
  );
}
