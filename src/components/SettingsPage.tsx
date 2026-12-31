'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { ALL_ROLES, UPAHKU_HOME, canUseAllKasku, canUseRabApp, canUseUpahku, isAdminRole, isKaskuPath, isRabOnlyRole, roleLabel } from '@/lib/roles';
import Link from 'next/link';
import { APP_SWITCH_EVENT, getLastApp, setLastApp, type AppKind } from '@/lib/appSwitch';
import { PricePermissionToggle } from '@/components/PricePermissionToggle';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { UserCog, Users, Plus, Trash2, RefreshCw, Database, Tags, FlaskConical, MapPin, Archive, SlidersHorizontal, Boxes, ChevronLeft, ChevronRight, Package, Ruler, Image as ImageIcon, DoorOpen,
  ScrollText,
} from 'lucide-react';
import { DOOR_DESIGN_TARGET, TILE_DESIGN_TARGET, useFinishAssets } from '@/lib/rab/rabAssets';
import { useMaterialSpecs } from '@/lib/rab/materialSpecs';
import { useStructureTemplates } from '@/lib/rab/structureTemplates';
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
import { SETTINGS_HOME_EVENT, setSettingsSectionCrumb } from '@/components/Breadcrumbs';

/** Isi tiap menu baru dimuat saat menunya dibuka; daftar Settings sendiri jadi ringan di HP. */
const lazy = (load: () => Promise<React.ComponentType>) =>
  dynamic(load, { loading: () => <p className="rounded-card border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Memuat…</p> });
const MasterItemsPanel = lazy(() => import('@/components/MasterItemsPanel').then((m) => m.MasterItemsPanel));
const MasterPhotoPanel = lazy(() => import('@/components/Notulen11Shared').then((m) => m.MasterPhotoPanel));
const MasterUnitScalePanel = lazy(() => import('@/components/MasterUnitScalePanel').then((m) => m.MasterUnitScalePanel));
const MasterStructureSizePanel = lazy(() => import('@/components/MasterStructureSizePanel').then((m) => m.MasterStructureSizePanel));
const MasterFinishingPanel = lazy(() => import('@/components/MasterFinishingPanel').then((m) => m.MasterFinishingPanel));
const MasterDoorDesignPanel = lazy(() => import('@/components/MasterDoorDesignPanel').then((m) => m.MasterDoorDesignPanel));
const MasterTileDesignPanel = lazy(() => import('@/components/MasterTileDesignPanel').then((m) => m.MasterTileDesignPanel));
const MasterMaterialSpecPanel = lazy(() => import('@/components/MasterMaterialSpecPanel').then((m) => m.MasterMaterialSpecPanel));
const SkuArchivePanel = lazy(() => import('@/components/SkuArchivePanel').then((m) => m.SkuArchivePanel));
const AppSettingsPanel = lazy(() => import('@/components/AppSettingsPanel').then((m) => m.AppSettingsPanel));
const MasterCategoryPanel = lazy(() => import('@/components/MasterCategoryPanel').then((m) => m.MasterCategoryPanel));
const MasterPositionPanel = lazy(() => import('@/components/MasterPositionPanel').then((m) => m.MasterPositionPanel));
const WarehousePanel = lazy(() => import('@/components/WarehousePanel').then((m) => m.WarehousePanel));
const DummyQaPanel = lazy(() => import('@/components/DummyQaPanel').then((m) => m.DummyQaPanel));
const AccountSecurityPanel = lazy(() => import('@/components/AccountSecurityPanel').then((m) => m.AccountSecurityPanel));
const RoomMasterPanel = lazy(() => import('@/components/RoomTools').then((m) => m.RoomMasterPanel));
const OnlineSyncPanel = lazy(() => import('@/components/OnlineSettingsPanels').then((m) => m.OnlineSyncPanel));
const OnlineUserManagement = lazy(() => import('@/components/OnlineSettingsPanels').then((m) => m.OnlineUserManagement));
const ArsipTukangPanel = lazy(() => import('@/components/upahku/PanelSettings').then((m) => m.ArsipTukangPanel));
const MasterKeahlianPanel = lazy(() => import('@/components/upahku/PanelSettings').then((m) => m.MasterKeahlianPanel));

type SettingsSection = 'account' | 'users' | 'masterdata' | 'archive' | 'dummy' | 'app';

/** Judul halaman & breadcrumb tiap menu Settings. */
const SETTINGS_SECTION_TITLE: Record<SettingsSection, string> = {
  account: 'Pengaturan Akun',
  app: 'Pengaturan Aplikasi',
  masterdata: 'Master Data',
  archive: 'Arsip SKU & Material',
  users: 'Daftar Pengguna',
  dummy: 'Data Dummy QA',
};

const judulBagian = (tab: SettingsSection, diUpahku: boolean) => (diUpahku && tab === 'archive' ? 'Arsip Tukang' : SETTINGS_SECTION_TITLE[tab]);

/** Dipakai di /settings (GudanKu, RaB.Ku & UpahKu) dan /kasku/settings. */
export function SettingsPage() {
  const { snapshot, activeUser, reload, notify, triggerSyncNow, onlineMode } = useAppData();
  // Notulen 9: null = tampilan daftar menu (HP)
  const [tab, setTab] = useState<SettingsSection | null>(null);
  // Menu yang dibuka tercatat di alamat (?menu=…): tombol Kembali HP menutup menu itu dulu, bukan keluar dari Settings,
  // dan memuat ulang halaman tetap di menu yang sama.
  const pushed = useRef(false);
  const openMenu = (id: SettingsSection) => {
    const url = `${window.location.pathname}?menu=${id}`;
    if (tab) window.history.replaceState(window.history.state, '', url);
    else {
      window.history.pushState(null, '', url);
      pushed.current = true;
    }
    setTab(id);
  };
  const closeMenu = useCallback(() => {
    setTab(null);
    if (!new URLSearchParams(window.location.search).has('menu')) return;
    if (pushed.current) window.history.back();
    else window.history.replaceState(window.history.state, '', window.location.pathname);
    pushed.current = false;
  }, []);
  useEffect(() => {
    const read = () => {
      const m = new URLSearchParams(window.location.search).get('menu');
      setTab(m && m in SETTINGS_SECTION_TITLE ? (m as SettingsSection) : null);
      if (!m) pushed.current = false;
    };
    read();
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []);
  // Update 5 Des 2026: aplikasi aktif (GudanKu / RaB.Ku) untuk switch di Settings
  const [lastApp, setLastAppState] = useState<AppKind>('gudanku');
  const diKasku = isKaskuPath(usePathname());
  const currentApp = diKasku ? 'kasku' : lastApp;
  const diUpahku = currentApp === 'upahku' && canUseUpahku(activeUser);
  // Owner melihat Master Data milik RaB.Ku di RaB.Ku, dan di KasKu yang memuat Settings kedua aplikasi
  const masterRabUntukOwner = currentApp === 'rab' || currentApp === 'kasku';
  useEffect(() => {
    setLastAppState(getLastApp());
    const on = () => setLastAppState(getLastApp());
    window.addEventListener(APP_SWITCH_EVENT, on);
    return () => window.removeEventListener(APP_SWITCH_EVENT, on);
  }, []);
  const structureCount = useStructureTemplates().length;
  const finishAll = useFinishAssets().rows;
  const doorDesignCount = finishAll.filter((r) => r.target === DOOR_DESIGN_TARGET).length;
  const tileDesignCount = finishAll.filter((r) => r.target === TILE_DESIGN_TARGET).length;
  const finishingCount = finishAll.length - doorDesignCount - tileDesignCount;
  const specCount = useMaterialSpecs().filter((r) => !r.is_archived).length;
  const [masterSub, setMasterSub] = useState<'items' | 'photos' | 'scales' | 'categories' | 'positions' | 'rooms' | 'warehouses' | 'structure' | 'finishing' | 'doors' | 'tiles' | 'specs'>('items');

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
    // Update 3 Des 2026: Daftar Pengguna, Master Data, Arsip SKU & Data Dummy QA khusus ADMIN
    if (activeUser && !isAdminRole(activeUser.role) && (tab === 'users' || tab === 'dummy' || tab === 'archive' || (tab === 'masterdata' && !(activeUser.role === 'OWNER' && masterRabUntukOwner)))) {
      closeMenu();
    }
  }, [activeUser, tab, masterRabUntukOwner, closeMenu]);

  // Update 3 Des 2026 12:03: breadcrumb "Dashboard › Settings › <menu>" + klik "Settings" di breadcrumb = kembali ke daftar
  useEffect(() => {
    // Tautan "Settings" di breadcrumb sudah berpindah ke alamat tanpa ?menu=
    const home = () => {
      pushed.current = false;
      setTab(null);
    };
    window.addEventListener(SETTINGS_HOME_EVENT, home);
    return () => {
      window.removeEventListener(SETTINGS_HOME_EVENT, home);
      setSettingsSectionCrumb(null);
    };
  }, []);
  useEffect(() => {
    setSettingsSectionCrumb(tab ? judulBagian(tab, diUpahku) : null);
  }, [tab, diUpahku]);

  if (!snapshot || !activeUser) return null;

  // Update 3 Des 2026: OWNER & Staff Gudang hanya Pengaturan Akun + Pengaturan Aplikasi; menu lain khusus ADMIN
  const isAdmin = isAdminRole(activeUser.role);
  const canManageCategories = isAdminRole(activeUser.role);
  // DWG Notulen 01 T5: Owner di app RaB.Ku hanya melihat Master Ukuran Struktur di Master Data.
  const ownerRabMaster = !canManageCategories && activeUser.role === 'OWNER' && masterRabUntukOwner;
  const menuItems: Array<{
    id: SettingsSection;
    label: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
    badge?: number;
  }> = [
    { id: 'account', label: 'Pengaturan Akun', description: 'Kelola password aktif, keamanan 2 pertanyaan, dan profil user.', icon: UserCog, visible: true },
    { id: 'app', label: 'Pengaturan Aplikasi', description: 'Atur tema mode siang/malam, otomatis sunrise/sunset, ukuran font, kontras, dan skala UI untuk layar kecil.', icon: SlidersHorizontal, visible: true },
    {
      id: 'masterdata',
      label: 'Master Data',
      description: diUpahku
        ? 'Kelola daftar keahlian tukang.'
        : ownerRabMaster
        ? 'Kelola Master Ukuran Struktur, Master Finishing, Desain Pintu, dan Master Spesifikasi Material.'
        : 'Kelola Master Barang, Master Skala Satuan, Master Kategori, Master Posisi Akurat, dan Gudang.',
      icon: Tags,
      visible: canManageCategories || ownerRabMaster,
    },
    {
      id: 'archive',
      label: diUpahku ? 'Arsip Tukang' : 'Arsip SKU & Material (Recycle Bin)',
      description: diUpahku ? 'Lihat dan pulihkan tukang yang diarsipkan.' : 'Kelola Super Delete untuk SKU Aset, Unit Hilang/Dibuang, dan Material stok 0.',
      icon: Archive,
      visible: isAdmin,
      badge: diUpahku
        ? undefined
        : snapshot.assets.filter((a) => a.is_archived).length +
          snapshot.asset_units.filter((u) => u.is_archived).length +
          snapshot.materials.filter((m) => m.is_archived).length,
    },
    { id: 'users', label: 'Daftar Pengguna', description: 'Kelola akun tim, role, dan izin lihat harga Staff Gudang (Khusus Admin).', icon: Users, visible: isAdmin, badge: snapshot.users.length },
    { id: 'dummy', label: 'Data Dummy QA', description: 'Buat atau hapus data simulasi pengujian (Khusus Admin).', icon: FlaskConical, visible: isAdmin },
  ];

  const pendingCount = snapshot.offline_sync_queue.filter(
    (q) => q.status === 'PENDING' || q.status === 'ERROR'
  ).length;

  return (
    <div className="flex flex-col gap-5">
      <div>
        {/* Update 3 Des 2026 16:05: tombol Kembali ke daftar Settings di atas judul (tepat di bawah breadcrumbs) */}
        {tab && (
          <button
            type="button"
            onClick={closeMenu}
            aria-label="Kembali ke daftar Settings"
            className="mb-1 inline-flex min-h-[36px] items-center gap-1 border-0 bg-transparent px-0 text-xs font-bold text-slate-600 shadow-none hover:text-slate-900 lg:hidden"
          >
            <ChevronLeft className="h-4 w-4" /> Settings
          </button>
        )}
        {/* Update 3 Des 2026 12:03: judul halaman = judul menu Settings yang sedang dibuka */}
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{tab ? judulBagian(tab, diUpahku) : 'Settings'}</h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          {tab
            ? menuItems.find((m) => m.id === tab)?.description
            : 'Pengaturan akun pribadi, sinkronisasi offline Dexie/Supabase, dan manajemen Daftar Pengguna.'}
        </p>
      </div>

      {/* Update 5 Des 2026: switch aplikasi GudanKu ⇄ RaB.Ku pindah dari sidebar ke Settings (hanya OWNER & ADMIN) */}
      {!tab && canUseRabApp(activeUser) && !isRabOnlyRole(activeUser.role) && (
        <section aria-label="Pilih Aplikasi" className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Aplikasi</h2>
            <p className="text-xs text-slate-500">Pindah antara GudanKu (gudang &amp; proyek) dan RaB.Ku (Rencana Anggaran Biaya){canUseAllKasku(activeUser) && ', atau buka KasKu (buku kas) dan UpahKu (absen & upah tukang)'}.</p>
          </div>
          <nav aria-label="App-Switcher" className={`grid gap-1 rounded-control border border-slate-200 bg-slate-100 p-1 ${canUseAllKasku(activeUser) ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'}`}>
            {([
              { app: 'gudanku', href: '/', label: 'GudanKu' },
              { app: 'rab', href: '/rab', label: 'RaB.Ku' },
            ] as const).map((o) => {
              const active = currentApp === o.app;
              return (
                <Link
                  key={o.app}
                  href={o.href}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setLastApp(o.app)}
                  className={`flex min-h-[40px] items-center justify-center rounded-[5px] text-xs font-semibold transition-colors ${
                    active ? 'bg-primary text-primary-fg shadow-sm' : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {o.label}
                </Link>
              );
            })}
            {/* <a> biasa (muat penuh), supaya tema dan sinkron GudanKu berhenti sebelum KasKu terbuka */}
            {canUseAllKasku(activeUser) && (
              <a
                href="/kasku"
                aria-current={diKasku ? 'page' : undefined}
                className={`flex min-h-[40px] items-center justify-center rounded-[5px] text-xs font-semibold transition-colors ${
                  diKasku ? 'bg-primary text-primary-fg shadow-sm' : 'text-slate-700 hover:bg-white'
                }`}
              >
                KasKu
              </a>
            )}
            {canUseUpahku(activeUser) && (
              <Link
                href={UPAHKU_HOME}
                aria-current={diUpahku ? 'page' : undefined}
                onClick={() => setLastApp('upahku')}
                className={`flex min-h-[40px] items-center justify-center rounded-[5px] text-xs font-semibold transition-colors ${
                  diUpahku ? 'bg-primary text-primary-fg shadow-sm' : 'text-slate-700 hover:bg-white'
                }`}
              >
                UpahKu
              </Link>
            )}
          </nav>
        </section>
      )}

      {/* Notulen 9: navigasi Settings = daftar menu vertikal (ikon kiri, judul + deskripsi, chevron kanan).
          HP: daftar → buka 1 bagian (tombol Kembali). Desktop (lg): daftar di kiri, isi di kanan. */}
      {/* Update 3 Des 2026 21:00: belum ada menu dipilih → daftar menu tampil sebagai grid kartu horizontal responsif
          (tanpa teks "Pilih menu di sebelah kiri"). Setelah memilih menu, daftar mengecil jadi kolom kiri (lg). */}
      <div className={`grid gap-4 ${tab ? 'lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start' : ''}`}>
        <nav
          aria-label="Menu Settings"
          className={
            tab
              ? 'hidden flex-col overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm lg:sticky lg:top-[calc(var(--gk-topbar-h,56px)+12px)] lg:flex'
              : // Update 5 Des 2026: HP = satu card, menu dipisah garis abu-abu; layar lebar = grid kartu
                'flex flex-col overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm sm:grid sm:grid-cols-2 sm:gap-3 sm:overflow-visible sm:border-0 sm:bg-transparent sm:shadow-none xl:grid-cols-3'
          }
        >
          {menuItems
            .filter((m) => m.visible)
            .map((m, i) => {
              const Icon = m.icon;
              const active = tab === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => openMenu(m.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left transition ${
                    tab
                      ? i > 0
                        ? 'border-t border-slate-200'
                        : ''
                      : `${i > 0 ? 'border-t border-slate-200' : ''} sm:rounded-card sm:border sm:border-slate-200 sm:bg-white sm:shadow-sm`
                  } ${active ? 'bg-primary-soft' : 'hover:bg-slate-50'}`}
                >
                  <span
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-control ${
                      active ? 'bg-primary text-primary-fg' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-bold text-slate-900">
                      {m.label}
                      {m.badge !== undefined ? <span className="ml-1 font-semibold text-slate-500">({m.badge})</span> : null}
                    </span>
                    <span className="text-xs text-slate-500">{m.description}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                </button>
              );
            })}
          <Link
            href="/settings/patch-note"
            className={`flex min-h-[64px] w-full items-center gap-3 border-t border-slate-200 px-4 py-3 text-left transition hover:bg-slate-50 ${tab ? '' : 'sm:rounded-card sm:border sm:bg-white sm:shadow-sm'}`}
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-slate-100 text-slate-700">
              <ScrollText className="h-5 w-5" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-bold text-slate-900">Patch Note</span>
              <span className="text-xs text-slate-500">Riwayat pembaruan aplikasi per hari beserta nomor versinya.</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
          </Link>
        </nav>

        <div className={`${tab ? 'flex' : 'hidden'} min-w-0 flex-col gap-4`}>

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

      {tab === 'users' && isAdmin && onlineMode && <OnlineUserManagement />}

      {/* TAB 2: DAFTAR PENGGUNA (KHUSUS ADMIN) — mode lokal */}
      {tab === 'users' && isAdmin && !onlineMode && (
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
                      {roleLabel(u.role)}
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
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {roleLabel(r)}
                      </option>
                    ))}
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
            <h2 className="text-base font-bold text-slate-900">Tambah Pengguna Baru (Admin)</h2>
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
                {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {roleLabel(r)}
                      </option>
                    ))}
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

      {/* TAB 3: MASTER DATA (khusus ADMIN, Update 3 Des 2026) — Master Kategori + Master Posisi Akurat + Gudang (Notulen 8.1) */}
      {tab === 'masterdata' && ownerRabMaster && <MasterStructureSizePanel />}
      {tab === 'masterdata' && ownerRabMaster && <MasterFinishingPanel />}
      {tab === 'masterdata' && ownerRabMaster && <MasterDoorDesignPanel />}
      {tab === 'masterdata' && ownerRabMaster && <MasterTileDesignPanel />}
      {tab === 'masterdata' && ownerRabMaster && <MasterMaterialSpecPanel />}
      {tab === 'masterdata' && diUpahku && canManageCategories && <MasterKeahlianPanel />}
      {tab === 'masterdata' && canManageCategories && !diUpahku && (
        <div className="flex flex-col gap-4">
          {/* Notulen 9: Master Data = Master Barang, Master Skala Satuan, Master Kategori, Posisi Akurat, Gudang */}
          <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto whitespace-nowrap px-3 md:mx-0 md:flex-wrap md:px-0">
            {(
              [
                { id: 'items', label: 'Master Barang', icon: Package, count: snapshot.assets.filter((a) => !a.is_archived).length + snapshot.materials.filter((m) => !m.is_archived).length },
                // Notulen 11: Master Foto — 1 baris = 1 Unit ID aset / 1 Material
                {
                  id: 'photos',
                  label: 'Master Foto',
                  icon: ImageIcon,
                  count: snapshot.asset_units.filter((u) => !u.is_archived).length + snapshot.materials.filter((m) => !m.is_archived).length,
                },
                { id: 'scales', label: 'Master Skala Satuan', icon: Ruler, count: (snapshot.master_unit_scales || []).length },
                { id: 'categories', label: 'Master Kategori', icon: Tags, count: (snapshot.master_categories || []).length },
                { id: 'positions', label: 'Master Posisi Akurat', icon: MapPin, count: (snapshot.accurate_positions || []).length },
                { id: 'rooms', label: 'Master Ruangan & Area', icon: DoorOpen, count: (snapshot.room_masters || []).length },
                { id: 'warehouses', label: 'Gudang', icon: Boxes, count: getWarehouses(snapshot).length },
                { id: 'structure', label: 'Master Ukuran Struktur', icon: Ruler, count: structureCount },
                { id: 'finishing', label: 'Master Finishing', icon: ImageIcon, count: finishingCount },
                { id: 'doors', label: 'Desain Pintu', icon: DoorOpen, count: doorDesignCount },
                { id: 'tiles', label: 'Desain Keramik', icon: ImageIcon, count: tileDesignCount },
                { id: 'specs', label: 'Master Spesifikasi Material', icon: Ruler, count: specCount },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMasterSub(m.id)}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-control border px-3 text-xs font-bold ${
                  masterSub === m.id ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                <m.icon className="h-3.5 w-3.5" /> {m.label} ({m.count})
              </button>
            ))}
          </div>
          {masterSub === 'items' && <MasterItemsPanel />}
          {masterSub === 'photos' && <MasterPhotoPanel />}
          {masterSub === 'scales' && <MasterUnitScalePanel />}
          {masterSub === 'categories' && <MasterCategoryPanel />}
          {masterSub === 'positions' && <MasterPositionPanel />}
          {masterSub === 'rooms' && <RoomMasterPanel />}
          {masterSub === 'warehouses' && <WarehousePanel />}
          {masterSub === 'structure' && <MasterStructureSizePanel />}
          {masterSub === 'finishing' && <MasterFinishingPanel />}
          {masterSub === 'doors' && <MasterDoorDesignPanel />}
          {masterSub === 'tiles' && <MasterTileDesignPanel />}
          {masterSub === 'specs' && <MasterMaterialSpecPanel />}
        </div>
      )}

      {/* Notulen 7: TAB ARSIP SKU (OWNER) — Super Delete 2 tahap + Recycle Bin */}
      {tab === 'archive' && isAdmin && (diUpahku ? <ArsipTukangPanel /> : <SkuArchivePanel />)}

      {/* TAB 4: DATA DUMMY QA (OWNER) */}
      {tab === 'dummy' && isAdmin && <DummyQaPanel />}

      {/* Notulen 7: TAB PENGATURAN APLIKASI (semua role) — ukuran font per user */}
      {tab === 'app' && <AppSettingsPanel />}
        </div>
      </div>
    </div>
  );
}
