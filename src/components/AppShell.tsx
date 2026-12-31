'use client';

import { KASKU_HOME, RAB_HOME, UPAHKU_HOME, canUseRabApp, canUseUpahku, isKaskuOnlyRole, isLogoutRequest, isOwnerLike, isPathAllowedForRabOnly, isRabOnlyRole, isUpahkuPath, roleLabel } from '@/lib/roles';
import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  ArrowLeftRight,
  FolderKanban,
  Building2,
  Warehouse,
  Wrench,
  Package,
  ListChecks,
  LineChart,
  Settings,
  Plus,
  Menu,
  X,
  LogOut,
  ShoppingCart,
  Sun,
  Moon,
  Calculator,
  FileSpreadsheet,
  Lightbulb,
  DraftingCompass,
  Search,
  PanelLeft,
  ScrollText,
  BookOpen,
} from 'lucide-react';
import { canViewPrices } from '@/lib/inventoryEngine';
import { getOpenDiscrepancies, getPendingCrosscheckBatches } from '@/lib/crosscheckEngine';
import { useAppData } from '@/context/AppDataContext';
import { APP_SWITCH_EVENT, getLastApp, isSharedPath, setLastApp, type AppKind } from '@/lib/appSwitch';
import { SecurityQuestionGate } from '@/components/SecurityQuestionGate';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { DeviceInitScreen, OnlineLoginScreen } from '@/components/OnlineAuthScreens';
import { NotificationBell } from '@/components/TopBarPanels';
import { OnlineStatusChip } from '@/components/OnlineStatusChip';
import { ShellProvider } from '@/context/ShellContext';
import { useTheme } from '@/context/ThemeContext';
import { runMediaRetentionCleanup } from '@/lib/mediaRetention';
import { pageToRestore, rememberPage } from '@/lib/lastPage';
import { ULTRAWIDE_QUERY } from '@/lib/uiScale';
import { useLencanaUpahku } from '@/components/upahku/useLencana';
import { UPAHKU_BAR_BAWAH, UPAHKU_MENU, pakaiDesainBaru } from '@/lib/upahku/menu';

const RabSearchDialog = dynamic(() => import('@/components/rab/RabSearchDialog').then((m) => m.RabSearchDialog), { ssr: false });

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

// Urutan Menu Sidebar Sesuai SPEC Update 2:
// Top CTA: + Kirim Barang ke Proyek -> /mutasi-barang?tab=transfer&mode=outbound
// Kelompok Menu Utama: Dashboard, Mutasi Barang, Proyek
// Divider
// Kelompok Menu Inventaris Lokasi: Barang di Proyek, Barang di Gudang
// Divider
// Kelompok Menu Master: Aset, Material, Riwayat Harga, Progres Kerja (urutan ditukar 3 Des 2026).
// Notulen 8.1: Gudang pindah ke Settings › Master Data.
// Bottom (mt-auto): Settings
const WIDE_NAV_KEY = 'gk-ultrawide-nav-open';

const MAIN_MENU: NavItem[] = [
  { href: '/', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { href: '/mutasi-barang', label: 'Mutasi Barang', shortLabel: 'Mutasi', icon: ArrowLeftRight },
  { href: '/proyek', label: 'Proyek', shortLabel: 'Proyek', icon: FolderKanban },
  // Notulen 6: sub-link Modul Pembelian (PR, PO, Supplier) — database Supabase/Dexie yang sama
  { href: '/pembelian', label: 'Pembelian', shortLabel: 'Beli', icon: ShoppingCart },
];

const LOCATION_MENU: NavItem[] = [
  { href: '/barang-di-proyek', label: 'Barang di Proyek', shortLabel: 'Di Proyek', icon: Building2 },
  { href: '/barang-di-gudang', label: 'Barang di Gudang', shortLabel: 'Di Gudang', icon: Warehouse },
];

// RaB.Ku (/rab) — menu aplikasi RAB (khusus OWNER), tampil saat App-Switcher berada di RaB.Ku
const PATCH_NOTE = '/settings/patch-note';

/** Penjelasan semua fitur RaB.Ku dan DWG Editor (bukan Pustaka Harga). */
const RAB_GUIDE = '/rab/pustaka';

const RAB_MENU: NavItem[] = [
  { href: '/rab', label: 'Daftar Proyek & RAB', shortLabel: 'RAB', icon: Calculator },
  { href: '/rab/dwg', label: 'DWG Editor', shortLabel: 'DWG', icon: DraftingCompass },
  { href: RAB_GUIDE, label: 'Pustaka', shortLabel: 'Pustaka', icon: BookOpen },
  { href: '/rab?aksi=impor', label: 'Impor Excel RAB Lama', shortLabel: 'Impor', icon: FileSpreadsheet },
  { href: '/rab?aksi=aturan', label: 'Aturan Saran Item', shortLabel: 'Aturan', icon: Lightbulb },
  { href: PATCH_NOTE, label: 'Patch Note', shortLabel: 'Patch', icon: ScrollText },
];

const MASTER_MENU: NavItem[] = [
  { href: '/aset', label: 'Aset', shortLabel: 'Aset', icon: Wrench },
  { href: '/material', label: 'Material', shortLabel: 'Material', icon: Package },
  { href: '/riwayat-harga', label: 'Riwayat Harga', shortLabel: 'Harga', icon: LineChart },
  { href: '/progres-kerja', label: 'Progres Kerja', shortLabel: 'Progres', icon: ListChecks },
];

/** Identitas kerangka tiap aplikasi: logo, nama, beranda, dan tombol aksi utama. */
const KERANGKA: Record<AppKind, { logo: string; nama: string; keterangan: string; beranda: string; berandaLabel: string; aksi: { href: string; label: string }; lebar: string }> = {
  gudanku: {
    logo: 'GK',
    nama: 'GudanKu',
    keterangan: 'Pergudangan & Konstruksi',
    beranda: '/',
    berandaLabel: 'GudanKu - Dashboard',
    aksi: { href: '/mutasi-barang?tab=transfer&mode=outbound', label: 'Kirim Barang ke Proyek' },
    lebar: 'max-w-6xl',
  },
  rab: {
    logo: 'RB',
    nama: 'RaB.Ku',
    keterangan: 'Rencana Anggaran Biaya',
    beranda: '/rab',
    berandaLabel: 'RaB.Ku - Daftar RAB',
    aksi: { href: '/rab?aksi=baru', label: 'Buat RAB Baru' },
    lebar: 'max-w-[1680px]',
  },
  upahku: {
    logo: 'UK',
    nama: 'UpahKu',
    keterangan: 'Absen & Upah Tukang',
    beranda: UPAHKU_HOME,
    berandaLabel: 'UpahKu - Beranda',
    aksi: { href: '/upahku/absen', label: 'Isi Absen' },
    lebar: 'max-w-[1680px]',
  },
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    snapshot,
    activeUser,
    loading,
    changeActiveUser,
    onlineMode,
    authStatus,
    logout,
    reload,
  } = useAppData();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // HP menutup aplikasi di latar belakang lalu mulai lagi dari Dashboard: kembalikan ke halaman terakhir.
  useEffect(() => {
    const path = pageToRestore();
    if (path) router.replace(path);
    const save = () => {
      if (document.visibilityState === 'hidden') rememberPage();
    };
    document.addEventListener('visibilitychange', save);
    return () => document.removeEventListener('visibilitychange', save);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { resolved: resolvedTheme, themeMode, toggleQuick } = useTheme();
  const isDark = resolvedTheme === 'DARK';
  const headerRef = useRef<HTMLElement | null>(null);
  // Update 3 Des 2026 21:10: monitor ULTRAWIDE (jendela ≥ 21:10 & ≥ 1800px) → sidebar diganti
  // bar menu kedua di bawah top-bar (hamburger untuk buka/tutup, pilihan diingat per perangkat).
  const [ultrawide, setUltrawide] = useState(false);
  const [wideNavOpen, setWideNavOpen] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia(ULTRAWIDE_QUERY);
    const apply = () => setUltrawide(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    try {
      const v = window.localStorage.getItem(WIDE_NAV_KEY);
      if (v !== null) setWideNavOpen(v === '1');
    } catch {
      /* storage tidak tersedia: pakai default (terbuka) */
    }
    return () => mq.removeEventListener('change', apply);
  }, []);
  const toggleWideNav = () =>
    setWideNavOpen((v) => {
      try {
        window.localStorage.setItem(WIDE_NAV_KEY, v ? '0' : '1');
      } catch {
        /* abaikan */
      }
      return !v;
    });

  // QA 11 Des 2026: sidebar RaB.Ku = rail ikon. Layar < 1920px: tertutup otomatis (default) dan
  // dibuka lewat tombol sidebar di kiri top bar (melayang di atas konten, tutup saat pindah menu).
  // Layar >= 1920px: rail menempel di kiri (tetap bisa disembunyikan).
  const [railDocked, setRailDocked] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1920px)');
    const apply = () => {
      setRailDocked(mq.matches);
      setRailOpen(mq.matches);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  const toggleRail = () => {
    // Monitor ultrawide: menu = bar menu di top bar (seperti sebelum QA 11 Des), tombol = buka/tutup bar itu
    if (ultrawide) {
      toggleWideNav();
      return;
    }
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setDrawerOpen(true);
      return;
    }
    setRailOpen((v) => !v);
  };

  // Notulen 8.1: tinggi top-bar → CSS var untuk posisi sticky breadcrumbs
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--gk-topbar-h', `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  });

  // Pop-up feedback CRUD di web: tandai bahwa sidebar aplikasi tampil, supaya pop-up ikut
  // margin area konten (tidak menimpa sidebar / top-bar). Lihat .gk-feedback-* di globals.css.
  // Nilai 'top' = mode ultrawide (tanpa sidebar kiri).

  const ownerDevice = isOwnerLike(activeUser?.role);
  // Notulen 8.1: pembersihan media non-produk yang sudah lewat 24 jam (saat aplikasi dibuka + tiap 30 menit)
  useEffect(() => {
    if (!snapshot || !ownerDevice) return;
    const run = () =>
      void runMediaRetentionCleanup(true)
        .then((n) => {
          if (n > 0) void reload();
        })
        .catch((e) => console.warn('[GudanKu] cleanup media:', e));
    const first = window.setTimeout(run, 4000);
    const id = window.setInterval(run, 30 * 60_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(snapshot), ownerDevice]);

  // Update 5 Des 2026: switch GudanKu ⇄ RaB.Ku ada di Settings. Settings ikut konteks aplikasi terakhir.
  const onRabPath = pathname === '/rab' || pathname.startsWith('/rab/');
  const onUpahkuPath = isUpahkuPath(pathname);
  const [lastApp, setLastAppState] = useState<AppKind>('gudanku');
  useEffect(() => {
    if (!isSharedPath(pathname)) setLastApp(onRabPath ? 'rab' : onUpahkuPath ? 'upahku' : 'gudanku');
    setLastAppState(getLastApp());
    const onSwitch = () => setLastAppState(getLastApp());
    window.addEventListener(APP_SWITCH_EVENT, onSwitch);
    return () => window.removeEventListener(APP_SWITCH_EVENT, onSwitch);
  }, [pathname, onRabPath, onUpahkuPath]);
  // Role khusus RaB.Ku (STAFF_RAB): selalu tampilan RaB.Ku (juga di Settings) dan tidak bisa membuka
  // rute GudanKu. Rute lain dialihkan ke /rab (termasuk "/" setelah login).
  const rabOnly = isRabOnlyRole(activeUser?.role);
  const rabOnlyBlocked = rabOnly && !isPathAllowedForRabOnly(pathname);
  useEffect(() => {
    if (rabOnlyBlocked) router.replace(RAB_HOME);
  }, [rabOnlyBlocked, router]);
  // Role khusus KasKu (STAFF_KASKU): rute apa pun di luar /kasku kembali ke /kasku. Mode online sudah dialihkan lebih
  // awal di AppDataContext; ini untuk mode lokal dan bila role berubah saat aplikasi sedang terbuka.
  const kaskuOnly = isKaskuOnlyRole(activeUser?.role) && !(authStatus === 'local' && isLogoutRequest());
  useEffect(() => {
    if (kaskuOnly && (authStatus === 'local' || authStatus === 'ready')) window.location.replace(KASKU_HOME);
  }, [kaskuOnly, authStatus]);
  // Tombol Keluar di sidebar KasKu membuka `/?keluar=1` (Staff KasKu sudah ditangani di AppDataContext).
  useEffect(() => {
    if (!onlineMode || (authStatus !== 'ready' && authStatus !== 'needs_init') || !isLogoutRequest()) return;
    window.history.replaceState(null, '', '/');
    void logout();
  }, [onlineMode, authStatus, logout]);
  const isRab = rabOnly || onRabPath || (isSharedPath(pathname) && lastApp === 'rab');
  // UpahKu hanya untuk OWNER & ADMIN. Role lain yang membuka /upahku melihat "Akses Ditolak" (layout /upahku) di kerangka GudanKu.
  const isUpahku = !isRab && canUseUpahku(activeUser) && (onUpahkuPath || (isSharedPath(pathname) && lastApp === 'upahku'));
  const lencanaUpahku = useLencanaUpahku(isUpahku);
  // Cari di seluruh RaB.Ku (1 Jan 2027). Ctrl + K tidak dipakai selama ada jendela lain atau Editor DWG terbuka.
  const canSearch = isRab && !!activeUser?.is_active && canUseRabApp(activeUser);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    if (!canSearch) return;
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (document.querySelector('[aria-modal="true"], [data-testid="dwg-side-panel"]')) return;
      e.preventDefault();
      setSearchOpen(true);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [canSearch]);
  const kerangka = KERANGKA[isRab ? 'rab' : isUpahku ? 'upahku' : 'gudanku'];
  // Revisi 11 Des: monitor ultrawide kembali memakai bar menu di top bar (juga RaB.Ku); rail ikon hanya non-ultrawide
  const wide = ultrawide;
  const railShown = isRab && !wide && railOpen;
  const railPush = railShown && railDocked;
  // Lembar Kerja RAB (/rab/[id]) punya top bar sendiri; breadcrumbs dihapus di halaman ini.
  const ownTopBar = /^\/rab\/(?!(?:dwg|pustaka)$)[^/]+$/.test(pathname);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-gk-shell', isRab ? (railPush ? 'rail' : 'top') : wide ? 'top' : '1');
    return () => root.removeAttribute('data-gk-shell');
  }, [wide, isRab, railPush]);
  // Rail melayang (layar < 1920px) ditutup saat pindah halaman
  useEffect(() => {
    if (!window.matchMedia('(min-width: 1920px)').matches) setRailOpen(false);
  }, [pathname]);
  // Laci HP ditutup saat pindah halaman dan lewat tombol Escape
  useEffect(() => setDrawerOpen(false), [pathname]);
  useEffect(() => {
    if (!drawerOpen) return;
    const tutup = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', tutup);
    return () => window.removeEventListener('keydown', tutup);
  }, [drawerOpen]);
  const isActivePath = (href: string) => {
    if (/[?#]/.test(href)) return false;
    if (href === RAB_HOME && (pathname === '/rab/dwg' || pathname === RAB_GUIDE)) return false;
    if (href === '/settings' && isRab && pathname === PATCH_NOTE) return false;
    if (href === '/' || href === UPAHKU_HOME) return pathname === href; // beranda: tidak ikut menyala di halaman lain
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const pendingApprovalCount =
    (snapshot?.asset_disposal_requests.filter((r) => r.approval_status === 'PENDING').length || 0) +
    // Notulen 8: ACC Servis menunggu Owner
    (snapshot?.asset_repairs || []).filter((r) => r.approval_status === 'MENUNGGU_ACC_OWNER').length;
  // Notulen 6: badge Cross-Check (semua role) + Laporan Selisih (OWNER) + PR menunggu Owner
  const isOwnerUser = isOwnerLike(activeUser?.role);
  const crosscheckCount = snapshot ? getPendingCrosscheckBatches(snapshot).length : 0;
  const discrepancyCount = snapshot && isOwnerUser ? getOpenDiscrepancies(snapshot).length : 0;
  const waitingPrCount =
    snapshot && isOwnerUser ? snapshot.proc_purchase_requests.filter((p) => p.status === 'MENUNGGU_OWNER').length : 0;
  const mutasiBadge = pendingApprovalCount + crosscheckCount + discrepancyCount;
  const pricesVisible = canViewPrices(snapshot);
  const masterMenu = MASTER_MENU.filter((m) => m.href !== '/riwayat-harga' || pricesVisible);

  const renderMenuItem = (item: NavItem, onNavigate?: () => void) => {
    const Icon = item.icon;
    const active = isActivePath(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        className={`flex min-h-[44px] items-center gap-3 rounded-control px-3.5 py-2 text-sm font-medium transition-colors ${
          active
            ? 'bg-white/10 font-semibold text-primary'
            : 'text-white/80 hover:bg-white/5 hover:text-white'
        }`}
      >
        <Icon className="h-4.5 w-4.5 shrink-0" />
        <span className="flex-1">{item.label}</span>
        {item.href === '/mutasi-barang' && mutasiBadge > 0 && (
          <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
            {mutasiBadge}
          </span>
        )}
        {lencanaUpahku[item.href] > 0 && (
          <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">{lencanaUpahku[item.href]}</span>
        )}
        {item.href === '/pembelian' && waitingPrCount > 0 && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-fg">{waitingPrCount}</span>
        )}
      </Link>
    );
  };

  const renderNavContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Brand */}
      <div className="mb-3 flex items-center gap-3 border-b border-white/10 pb-3.5">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-primary text-sm font-bold text-primary-fg">
          {kerangka.logo}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-bold text-white">{kerangka.nama}</div>
          <div className="truncate text-xs text-white/60">{kerangka.keterangan}</div>
        </div>
        {/* Notulen 8.1: toggle cepat Mode Malam / Siang tepat di sebelah judul aplikasi */}
        <button
          type="button"
          role="switch"
          aria-checked={isDark}
          aria-label={isDark ? 'Mode Malam aktif. Ketuk untuk Mode Siang' : 'Mode Siang aktif. Ketuk untuk Mode Malam'}
          title={themeMode === 'AUTO_SUNRISE_SUNSET' ? 'Otomatis (Sunrise/Sunset). Ketuk untuk memilih manual.' : isDark ? 'Mode Malam' : 'Mode Siang'}
          onClick={() => void toggleQuick()}
          className="relative inline-flex h-8 w-[3.75rem] shrink-0 items-center rounded-full border border-white/15 bg-white/10 p-0.5 transition-colors"
        >
          <Sun aria-hidden="true" className="absolute left-1.5 h-3.5 w-3.5 text-white/60" />
          <Moon aria-hidden="true" className="absolute right-1.5 h-3.5 w-3.5 text-white/60" />
          <span
            className={`relative z-10 grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-fg shadow-sm transition-transform duration-300 ${
              isDark ? 'translate-x-[1.75rem]' : 'translate-x-0'
            }`}
          >
            {isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </span>
        </button>
      </div>

      {/* Tombol Aksi Utama Paling Atas (shade lebih cerah dari latar sidebar) */}
      <Link
        href={kerangka.aksi.href}
        onClick={onNavigate}
        className="mb-3 flex min-h-touch-lg items-center justify-center gap-2 rounded-control bg-primary px-3 py-2.5 text-center text-sm font-bold text-primary-fg shadow-sm transition hover:bg-primary-hover"
      >
        <Plus className="h-4 w-4 shrink-0" />
        <span>{kerangka.aksi.label}</span>
      </Link>

      {isRab ? (
        <nav aria-label="Menu RaB.Ku" className="flex flex-col gap-1">
          <button
            type="button"
            data-testid="nav-search"
            onClick={() => {
              onNavigate?.();
              setSearchOpen(true);
            }}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-control px-3.5 py-2 text-left text-sm font-medium text-white/80 transition-colors hover:bg-white/5 hover:text-white"
          >
            <Search className="h-4.5 w-4.5 shrink-0" />
            <span className="flex-1">Cari</span>
          </button>
          {RAB_MENU.map((item) => renderMenuItem(item, onNavigate))}
        </nav>
      ) : isUpahku ? (
        UPAHKU_MENU.map((kelompok, i) => (
          <React.Fragment key={kelompok.nama}>
            {i > 0 && <hr className="my-2 border-white/10" />}
            <nav aria-label={kelompok.nama} className="flex flex-col gap-1">
              {kelompok.menu.map((item) => renderMenuItem(item, onNavigate))}
            </nav>
          </React.Fragment>
        ))
      ) : (
      <>
      {/* Kelompok Menu Utama */}
      <nav aria-label="Kelompok Menu Utama" className="flex flex-col gap-1">
        {MAIN_MENU.map((item) => renderMenuItem(item, onNavigate))}
      </nav>

      <hr className="my-2 border-white/10" />

      {/* Kelompok Menu Inventaris Lokasi */}
      <nav aria-label="Kelompok Menu Inventaris Lokasi" className="flex flex-col gap-1">
        {LOCATION_MENU.map((item) => renderMenuItem(item, onNavigate))}
      </nav>

      <hr className="my-2 border-white/10" />

      {/* Kelompok Menu Master */}
      <nav aria-label="Kelompok Menu Master" className="flex flex-col gap-1">
        {masterMenu.map((item) => renderMenuItem(item, onNavigate))}
      </nav>
      </>
      )}

      {/* Bottom Menu — Tersemat di Bagian Paling Bawah Sidebar */}
      <div className="mt-auto border-t border-white/10 pt-2.5">
        <Link
          href="/settings"
          onClick={onNavigate}
          className={`flex min-h-[44px] items-center gap-3 rounded-control px-3.5 py-2 text-sm font-medium transition-colors ${
            isActivePath('/settings')
              ? 'bg-white/10 font-semibold text-primary'
              : 'text-white/80 hover:bg-white/5 hover:text-white'
          }`}
        >
          <Settings className="h-4.5 w-4.5 shrink-0" />
          <span>Settings</span>
        </Link>
        {/* Update 3 Des 2026: tombol Keluar pindah dari top bar ke bawah Settings */}
        {onlineMode && (
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              void logout();
            }}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-control px-3.5 py-2 text-left text-sm font-medium text-white/80 transition-colors hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-4.5 w-4.5 shrink-0" />
            <span>Keluar</span>
          </button>
        )}
      </div>
    </div>
  );


  /** QA 11 Des 2026: rail RaB.Ku — tombol ikon saja (judul di tooltip). */
  const railBtn = (active: boolean) =>
    `relative grid h-11 w-11 place-items-center rounded-control transition-colors ${
      active ? 'bg-white/10 text-primary' : 'text-white/75 hover:bg-white/10 hover:text-white'
    }`;
  const renderRail = (onNavigate: () => void) => (
    <div className="flex h-full flex-col items-center gap-1 overflow-y-auto">
      <Link href="/rab" onClick={onNavigate} title="RaB.Ku" aria-label="RaB.Ku - Daftar RAB" className="mb-2 grid h-10 w-10 place-items-center rounded-control bg-primary text-xs font-bold text-primary-fg">
        RB
      </Link>
      <Link href="/rab?aksi=baru" onClick={onNavigate} title="Buat RAB Baru" aria-label="Buat RAB Baru" className="mb-1 grid h-11 w-11 place-items-center rounded-control bg-primary text-primary-fg shadow-sm hover:bg-primary-hover">
        <Plus className="h-5 w-5" />
      </Link>
      <button
        type="button"
        title="Cari (Ctrl + K)"
        aria-label="Cari di RaB.Ku"
        data-testid="nav-search"
        onClick={() => {
          onNavigate();
          setSearchOpen(true);
        }}
        className={railBtn(false)}
      >
        <Search className="h-5 w-5" />
      </button>
      {RAB_MENU.map((item) => {
        const Icon = item.icon;
        const active = item.href.includes('?') ? false : pathname === item.href;
        return (
          <Link key={item.href} href={item.href} onClick={onNavigate} title={item.label} aria-label={item.label} aria-current={active ? 'page' : undefined} className={railBtn(active)}>
            <Icon className="h-5 w-5" />
          </Link>
        );
      })}
      <span className="flex-1" />
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        title={isDark ? 'Mode Malam (ketuk untuk Mode Siang)' : 'Mode Siang (ketuk untuk Mode Malam)'}
        aria-label={isDark ? 'Mode Malam aktif. Ketuk untuk Mode Siang' : 'Mode Siang aktif. Ketuk untuk Mode Malam'}
        onClick={() => void toggleQuick()}
        className={railBtn(false)}
      >
        {isDark ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
      </button>
      <Link href="/settings" onClick={onNavigate} title="Settings" aria-label="Settings" className={railBtn(isActivePath('/settings'))}>
        <Settings className="h-5 w-5" />
      </Link>
      {onlineMode && (
        <button
          type="button"
          title="Keluar"
          aria-label="Keluar"
          onClick={() => {
            onNavigate();
            void logout();
          }}
          className={railBtn(false)}
        >
          <LogOut className="h-5 w-5" />
        </button>
      )}
    </div>
  );

  /** Ultrawide: bar menu kedua (warna sidebar). Dipakai juga oleh Lembar Kerja RAB (top bar sendiri). */
  const renderWideNav = () => (
    <nav aria-label="Menu utama" className="bg-brand">
      <div className={`mx-auto flex items-center gap-1 overflow-x-auto px-3 py-1.5 [scrollbar-width:none] md:px-6 ${kerangka.lebar}`}>
        {isRab ? (
          <>
            <button
              type="button"
              title="Cari (Ctrl + K)"
              aria-label="Cari di RaB.Ku"
              data-testid="nav-search"
              onClick={() => setSearchOpen(true)}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-control px-3 text-sm text-white/75 transition-colors hover:bg-white/10 hover:text-white"
            >
              <Search className="h-5 w-5 shrink-0" />
              <span>Cari</span>
            </button>
            {RAB_MENU.map(renderWideItem)}
          </>
        ) : isUpahku ? (
          UPAHKU_MENU.map((kelompok, i) => (
            <React.Fragment key={kelompok.nama}>
              {i > 0 && wideDivider}
              {kelompok.menu.map(renderWideItem)}
            </React.Fragment>
          ))
        ) : (
          <>
            {MAIN_MENU.map(renderWideItem)}
            {wideDivider}
            {LOCATION_MENU.map(renderWideItem)}
            {wideDivider}
            {masterMenu.map(renderWideItem)}
          </>
        )}
        <span className="flex-1" />
        <Link
          href={kerangka.aksi.href}
          title={kerangka.aksi.label}
          // Update 3 Des 2026 22:44: tombol lebih kecil + label (sama dengan tombol di sidebar)
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control bg-primary px-3 text-xs font-bold text-primary-fg hover:bg-primary-hover"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span className="whitespace-nowrap">{kerangka.aksi.label}</span>
        </Link>
        {wideDivider}
        <button
          type="button"
          role="switch"
          aria-checked={isDark}
          title={isDark ? 'Mode Malam (ketuk untuk Mode Siang)' : 'Mode Siang (ketuk untuk Mode Malam)'}
          aria-label={isDark ? 'Mode Malam aktif. Ketuk untuk Mode Siang' : 'Mode Siang aktif. Ketuk untuk Mode Malam'}
          onClick={() => void toggleQuick()}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-white/75 hover:bg-white/10 hover:text-white"
        >
          {isDark ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
        </button>
        {renderWideItem({ href: '/settings', label: 'Settings', shortLabel: 'Settings', icon: Settings })}
        {onlineMode && (
          <button
            type="button"
            title="Keluar"
            aria-label="Keluar"
            onClick={() => void logout()}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-white/75 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-5 w-5" />
          </button>
        )}
      </div>
    </nav>
  );

  /** Ultrawide: item bar menu — aktif = ikon + judul, lainnya ikon saja (judul di tooltip). */
  const renderWideItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = isActivePath(item.href);
    const badge =
      item.href === '/mutasi-barang' ? mutasiBadge : item.href === '/pembelian' ? waitingPrCount : lencanaUpahku[item.href] ?? 0;
    return (
      <Link
        key={item.href}
        href={item.href}
        title={item.label}
        aria-label={item.label}
        aria-current={active ? 'page' : undefined}
        className={`relative inline-flex h-11 shrink-0 items-center gap-2 rounded-control text-sm transition-colors ${
          active ? 'bg-white/10 px-3.5 font-semibold text-primary' : 'w-11 justify-center text-white/75 hover:bg-white/10 hover:text-white'
        }`}
      >
        <Icon className="h-5 w-5 shrink-0" />
        {active && <span className="whitespace-nowrap">{item.label}</span>}
        {badge > 0 && (
          <span
            className={`${
              active ? '' : 'absolute -right-0.5 -top-0.5'
            } min-w-[1.25rem] rounded-full px-1.5 text-center text-[0.6875rem] font-bold leading-5 ${
              item.href === '/mutasi-barang' || item.href in lencanaUpahku ? 'bg-red-600 text-white' : 'bg-primary text-primary-fg'
            }`}
          >
            {badge}
          </span>
        )}
      </Link>
    );
  };
  const wideDivider = <span aria-hidden="true" className="mx-1.5 h-6 w-px shrink-0 bg-white/15" />;

  // Mode Online: wajib login sebelum aplikasi tampil.
  if (onlineMode && authStatus === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app text-sm font-medium text-slate-500">
        Memeriksa sesi login...
      </div>
    );
  }
  if (onlineMode && authStatus === 'signed_out') return <OnlineLoginScreen />;
  if (onlineMode && authStatus === 'needs_init') return <DeviceInitScreen />;
  if (kaskuOnly) {
    return <div className="flex min-h-screen items-center justify-center bg-app text-sm font-medium text-slate-500">Membuka KasKu...</div>;
  }

  return (
    <ShellProvider value={{ railOpen: wide ? wideNavOpen : railShown, toggleRail, wideNav: ownTopBar && wide && wideNavOpen ? renderWideNav() : null }}>
    <div className={`gk-app min-h-screen bg-app md:flex ${isUpahku && pakaiDesainBaru(pathname) ? 'upk' : ''}`}>
      {/* Desktop / Tablet Fixed Sidebar (GudanKu) */}
      {!isRab && (
        <aside
          className={`hidden ${
            wide ? '' : 'md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-64 md:flex-col md:border-r md:border-white/5 md:bg-brand md:p-4'
          }`}
        >
          {renderNavContent()}
        </aside>
      )}
      {/* RaB.Ku: rail ikon auto-hide (QA 11 Des 2026) */}
      {isRab && railShown && !railDocked && (
        <button type="button" aria-label="Tutup sidebar" className="fixed inset-0 z-40 hidden cursor-default bg-brand/30 md:block" onClick={() => setRailOpen(false)} />
      )}
      {isRab && railShown && (
        <aside data-testid="rab-rail" aria-label="Menu RaB.Ku" className="fixed inset-y-0 left-0 z-50 hidden w-16 flex-col border-r border-white/5 bg-brand py-3 shadow-xl md:flex">
          {renderRail(() => {
            if (!railDocked) setRailOpen(false);
          })}
        </aside>
      )}

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-brand/60 md:hidden"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            className="flex h-full w-72 max-w-[84vw] flex-col bg-brand p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            aria-label="Menu Navigasi Mobile"
          >
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                aria-label="Tutup menu"
                onClick={() => setDrawerOpen(false)}
                className="grid h-11 w-11 place-items-center rounded-control text-white/80 hover:bg-white/10"
              >
                <X className="h-6 w-6" />
              </button>
            </div>
            {renderNavContent(() => setDrawerOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className={`flex min-w-0 flex-1 flex-col pb-20 md:pb-8 min-[1920px]:[overflow-x:clip] ${isRab ? (railPush ? 'md:pl-16' : '') : wide ? '' : 'md:pl-64'}`}>
        {/* Top Header — isi dibatasi container yang sama dengan <main> (margin kiri-kanan sejajar konten) */}
        {!ownTopBar && (
        <header ref={headerRef} className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className={`mx-auto flex items-center justify-between gap-2 px-3 py-2.5 md:px-6 ${kerangka.lebar}`}>
            <div className="flex min-w-0 items-center gap-2">
              {isRab && !wide && (
                <>
                  <button
                    type="button"
                    data-testid="rail-toggle"
                    aria-label={railShown ? 'Sembunyikan sidebar' : 'Tampilkan sidebar'}
                    aria-expanded={railShown}
                    onClick={toggleRail}
                    className="hidden h-11 w-11 place-items-center rounded-control border border-slate-200 bg-white text-brand md:grid"
                  >
                    <PanelLeft className="h-5 w-5" />
                  </button>
                  <Link href="/rab" className="mr-2 hidden items-center gap-2 md:flex" aria-label="RaB.Ku - Daftar RAB">
                    <span className="grid h-9 w-9 place-items-center rounded-control bg-primary text-xs font-bold text-primary-fg">RB</span>
                    <span className="text-base font-bold text-brand">RaB.Ku</span>
                  </Link>
                </>
              )}
              {wide && (
                <>
                  <button
                    type="button"
                    aria-label={wideNavOpen ? 'Sembunyikan bar menu' : 'Tampilkan bar menu'}
                    aria-expanded={wideNavOpen}
                    onClick={toggleWideNav}
                    className="grid h-11 w-11 place-items-center rounded-control border border-slate-200 bg-white text-brand"
                  >
                    <Menu className="h-5 w-5" />
                  </button>
                  <Link href={kerangka.beranda} className="mr-2 flex items-center gap-2" aria-label={kerangka.berandaLabel}>
                    <span className="grid h-9 w-9 place-items-center rounded-control bg-primary text-xs font-bold text-primary-fg">{kerangka.logo}</span>
                    <span className="text-base font-bold text-brand">{kerangka.nama}</span>
                  </Link>
                </>
              )}
              {isRab && (
                <div className="flex min-w-0 items-center gap-2.5 md:hidden" data-testid="rab-mobile-user">
                  <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-900 text-sm font-bold text-slate-50" aria-hidden>
                    {(activeUser?.full_name || '?').trim().charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-slate-900">{activeUser ? `${activeUser.full_name} (${roleLabel(activeUser.role)})` : 'Memuat...'}</div>
                    <div className="text-xs text-slate-500">RaB.Ku</div>
                  </div>
                </div>
              )}
              {!isRab && (
              <button
                type="button"
                aria-label="Buka menu navigasi"
                onClick={() => setDrawerOpen(true)}
                className="grid h-11 w-11 place-items-center rounded-control border border-slate-200 bg-white text-brand md:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              )}
              <div className={isRab ? 'hidden' : 'md:hidden'}>
                <div className="text-sm font-bold text-brand">{kerangka.nama}</div>
                <div className="text-xs text-slate-500">
                  {activeUser ? `${activeUser.full_name} (${roleLabel(activeUser.role)})` : 'Memuat...'}
                </div>
              </div>
              <div className="hidden md:block">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Role Aktif:
                </span>
                <span className="ml-1.5 inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                  {activeUser?.role || '...'}
                </span>
              </div>
            </div>

            <div className={`flex shrink-0 items-center ${isRab ? 'gap-1 md:gap-2' : 'gap-2'}`}>
              {isRab && (
                <button type="button" aria-label="Cari di RaB.Ku" onClick={() => setSearchOpen(true)} className="grid h-11 w-9 place-items-center rounded-control text-slate-700 hover:bg-slate-100 md:hidden">
                  <Search className="h-5 w-5" />
                </button>
              )}
              <OnlineStatusChip compact={isRab} />

              {/* Update 3 Des 2026: Notifikasi di tempat tombol Keluar (Keluar pindah ke bawah Settings) */}
              {!rabOnly && <NotificationBell />}
              {isRab && (
                <button type="button" aria-label="Buka menu navigasi" onClick={() => setDrawerOpen(true)} className="grid h-11 w-9 place-items-center rounded-control text-slate-700 hover:bg-slate-100 md:hidden">
                  <Menu className="h-5 w-5" />
                </button>
              )}

              {snapshot && !onlineMode && (
                <>
                  <label className="sr-only" htmlFor="active-user-switcher">
                    Pilih akun uji RBAC
                  </label>
                  <select
                    id="active-user-switcher"
                    value={activeUser?.user_id || ''}
                    onChange={(e) => void changeActiveUser(e.target.value)}
                    className={`min-h-[40px] max-w-[120px] rounded-control ${isRab ? 'max-md:hidden' : ''} border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 sm:max-w-[230px]`}
                  >
                    {snapshot.users
                      .filter((u) => u.is_active)
                      .map((u) => (
                        <option key={u.user_id} value={u.user_id}>
                          {u.full_name} ({roleLabel(u.role)})
                        </option>
                      ))}
                  </select>
                </>
              )}
            </div>
          </div>
          {/* Ultrawide: bar menu kedua (warna sidebar), isi sejajar margin konten */}
          {wide && wideNavOpen && renderWideNav()}
        </header>
        )}

        {/* Page Container */}
        <main className={`mx-auto w-full flex-1 px-3 md:px-6 ${ownTopBar ? 'pb-3 md:pb-4' : 'py-3 md:py-4'} ${isRab ? (ownTopBar ? 'max-w-none min-[1920px]:max-w-[1680px]' : 'max-w-[1680px]') : kerangka.lebar}`}>
          {/* Notulen 7: Breadcrumbs tepat di bawah top-bar di semua halaman (kecuali RaB.Ku) */}
          {!ownTopBar && pathname !== RAB_HOME && <Breadcrumbs snapshot={snapshot} rabOnly={rabOnly} upahku={isUpahku} />}
          {loading || !snapshot || rabOnlyBlocked ? (
            <div className="rounded-card border border-slate-200 bg-white p-8 text-center text-sm font-medium text-slate-500">
              {rabOnlyBlocked ? 'Membuka RaB.Ku...' : 'Menyiapkan database offline Dexie & data proyek...'}
            </div>
          ) : (
            <>
              {children}
              <SecurityQuestionGate />
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Quick Navigation (48px+ touch targets) */}
      <nav
        aria-label="Navigasi Cepat Bawah"
        className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-slate-200 bg-white px-1 py-1 shadow-lg md:hidden"
      >
        {(isRab
          ? [
              { href: '/rab', label: 'Beranda', icon: LayoutDashboard },
              { href: '/rab/dwg', label: 'DWG Editor', icon: DraftingCompass },
              { href: '/rab?aksi=baru', label: 'Buat RAB', icon: Plus },
              { href: '/rab#proyek', label: 'Proyek', icon: FolderKanban },
              { href: '/settings', label: 'Settings', icon: Settings },
            ]
          : isUpahku
          ? UPAHKU_BAR_BAWAH.map((m) => ({ href: m.href, label: m.shortLabel, icon: m.icon }))
          : [
              { href: '/', label: 'Home', icon: LayoutDashboard },
              { href: '/mutasi-barang', label: 'Mutasi', icon: ArrowLeftRight },
              { href: '/proyek', label: 'Proyek', icon: FolderKanban },
              { href: '/barang-di-proyek', label: 'Di Proyek', icon: Building2 },
              { href: '/barang-di-gudang', label: 'Gudang', icon: Warehouse },
            ]
        ).map((item) => {
          const Icon = item.icon;
          const active = isActivePath(item.href);
          if (item.href === '/rab?aksi=baru')
            return (
              <Link key={item.href} href={item.href} aria-label="Buat RAB Baru" className="flex min-h-[48px] items-center justify-center" data-testid="nav-new-rab">
                <span className="-mt-5 grid h-14 w-14 place-items-center rounded-full border-4 border-white bg-primary text-primary-fg shadow-md dark:border-[rgb(var(--gk-surface))]">
                  <Icon className="h-6 w-6" />
                </span>
              </Link>
            );
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-control text-xs font-medium ${
                active ? 'bg-primary-soft font-semibold text-brand' : 'text-slate-600'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
              {lencanaUpahku[item.href] > 0 && (
                <span className="absolute left-1/2 top-0.5 ml-1.5 min-w-[1.125rem] rounded-full bg-red-600 px-1 text-center text-[0.625rem] font-bold leading-[1.125rem] text-white">{lencanaUpahku[item.href]}</span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
    {canSearch && searchOpen && <RabSearchDialog onClose={() => setSearchOpen(false)} />}
    </ShellProvider>
  );
}
