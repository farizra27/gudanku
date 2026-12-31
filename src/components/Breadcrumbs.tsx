'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeftRight, ChevronRight, Home } from 'lucide-react';
import { KASKU_HOME, KASKU_SETTINGS, UPAHKU_HOME } from '@/lib/roles';
import type { AppDatabaseSnapshot } from '@/types/database';

interface Crumb {
  label: string;
  href?: string;
}

const ROOT: Crumb = { label: 'Dashboard', href: '/' };

// Update 3 Des 2026 12:03: menu Settings yang sedang dibuka → breadcrumb "Dashboard › Settings › <menu>".
// Tab Settings disimpan di state halaman (bukan URL), jadi labelnya dioper lewat store kecil ini.
let settingsSectionLabel: string | null = null;
const settingsListeners = new Set<() => void>();
export const SETTINGS_HOME_EVENT = 'gk:settings-home';
export function setSettingsSectionCrumb(label: string | null) {
  if (settingsSectionLabel === label) return;
  settingsSectionLabel = label;
  settingsListeners.forEach((l) => l());
}
function subscribeSettingsCrumb(l: () => void) {
  settingsListeners.add(l);
  return () => {
    settingsListeners.delete(l);
  };
}
const getSettingsCrumb = () => settingsSectionLabel;
const getSettingsCrumbServer = () => null;

const STATIC_TRAILS: Record<string, Crumb[]> = {
  '/mutasi-barang': [{ label: 'Mutasi Barang' }],
  '/proyek': [{ label: 'Proyek' }],
  '/proyek/tasks': [{ label: 'Proyek', href: '/proyek' }, { label: 'Semua Task' }],
  '/pembelian': [{ label: 'Pembelian' }],
  '/barang-di-proyek': [{ label: 'Barang di Proyek' }],
  '/barang-di-gudang': [{ label: 'Barang di Gudang' }],
  '/aset': [{ label: 'Master Aset' }],
  '/material': [{ label: 'Master Material' }],
  '/progres-kerja': [{ label: 'Progres Kerja' }],
  '/riwayat-harga': [{ label: 'Riwayat Harga' }],
  '/riwayat-opname': [{ label: 'Master Material', href: '/material' }, { label: 'Riwayat Opname' }],
  '/aset/riwayat-mutasi': [{ label: 'Master Aset', href: '/aset' }, { label: 'Riwayat Mutasi' }],
  '/gudang': [{ label: 'Settings', href: '/settings' }, { label: 'Master Data' }, { label: 'Gudang' }],
  '/settings': [{ label: 'Settings' }],
  '/settings/patch-note': [{ label: 'Settings', href: '/settings' }, { label: 'Patch Note' }],
  '/konfirmasi-barang': [{ label: 'Mutasi Barang' }],
  // RaB.Ku (App-Switcher): akar sendiri
  '/rab': [{ label: 'RaB.Ku' }],
  '/rab/dwg': [{ label: 'RaB.Ku', href: '/rab' }, { label: 'DWG Editor' }],
  '/rab/pustaka': [{ label: 'RaB.Ku', href: '/rab' }, { label: 'Pustaka' }],
  '/upahku': [{ label: 'UpahKu' }],
  '/upahku/absen': [{ label: 'UpahKu', href: UPAHKU_HOME }, { label: 'Absen' }],
  '/upahku/absen/rekap': [{ label: 'UpahKu', href: UPAHKU_HOME }, { label: 'Absen', href: '/upahku/absen' }, { label: 'Rekap' }],
  '/upahku/tukang': [{ label: 'UpahKu', href: UPAHKU_HOME }, { label: 'Tukang' }],
  '/upahku/borongan': [{ label: 'UpahKu', href: UPAHKU_HOME }, { label: 'Borongan' }],
  '/upahku/kasbon': [{ label: 'UpahKu', href: UPAHKU_HOME }, { label: 'Kasbon' }],
  '/upahku/bayar': [{ label: 'UpahKu', href: UPAHKU_HOME }, { label: 'Bayar Upah' }],
  '/upahku/biaya': [{ label: 'UpahKu', href: UPAHKU_HOME }, { label: 'Biaya Proyek' }],
  '/upahku/proyek': [{ label: 'UpahKu', href: UPAHKU_HOME }, { label: 'Proyek' }],
  '/upahku/import': [{ label: 'UpahKu', href: UPAHKU_HOME }, { label: 'Import Excel' }],
};

export function buildBreadcrumbs(pathname: string, snapshot: AppDatabaseSnapshot | null, settingsSection: string | null = null): Crumb[] {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return [{ label: 'Dashboard' }];
  if (path === '/settings' && settingsSection) return [ROOT, { label: 'Settings', href: '/settings' }, { label: settingsSection }];
  if (path === KASKU_SETTINGS) {
    const kasku = { label: 'KasKu', href: KASKU_HOME };
    return settingsSection ? [kasku, { label: 'Settings', href: KASKU_SETTINGS }, { label: settingsSection }] : [kasku, { label: 'Settings' }];
  }
  const trail = STATIC_TRAILS[path];
  if (trail) return [ROOT, ...trail];
  const rabMatch = path.match(/^\/rab\/([^/]+)$/);
  if (rabMatch) {
    const label = snapshot ? rabCrumbLabel(decodeURIComponent(rabMatch[1]), snapshot) : null;
    return [ROOT, { label: 'RaB.Ku', href: '/rab' }, { label: label ? `Lembar Kerja RAB · ${label}` : 'Lembar Kerja RAB' }];
  }
  const projectMatch = path.match(/^\/proyek\/([^/]+)$/);
  if (projectMatch) {
    const id = decodeURIComponent(projectMatch[1]);
    // Update 3 Des 2026: tanpa tulisan "Detail Proyek" → "Nama Proyek · Nama Owner"
    const proj = snapshot?.projects.find((p) => p.project_id === id);
    const label = proj ? [proj.project_name, proj.owner_name].filter(Boolean).join(' · ') : 'Proyek';
    return [ROOT, { label: 'Proyek', href: '/proyek' }, { label }];
  }
  // Notulen 9: Detail Barang per ID (unit aset / material)
  const detailMatch = path.match(/^\/detail-barang\/([^/]+)$/);
  if (detailMatch) {
    const id = decodeURIComponent(detailMatch[1]);
    // Update 3 Des 2026: tanpa tulisan "Detail Barang" → "Nama Barang · ID unit"
    const unit = snapshot?.asset_units.find((u) => u.unit_id === id);
    const name = unit
      ? snapshot?.assets.find((a) => a.asset_id === unit.asset_id)?.asset_name
      : snapshot?.materials.find((m) => m.material_id === id)?.material_name;
    return [
      ROOT,
      unit ? { label: 'Master Aset', href: '/aset' } : { label: 'Master Material', href: '/material' },
      { label: name ? `${name} · ${id}` : id },
    ];
  }
  // Fallback: ubah segmen URL jadi label (mis. /abc-def → "Abc Def")
  const segs = path.split('/').filter(Boolean);
  return [
    ROOT,
    ...segs.map((seg, i) => ({
      label: decodeURIComponent(seg)
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' '),
      href: i < segs.length - 1 ? `/${segs.slice(0, i + 1).join('/')}` : undefined,
    })),
  ];
}

/** Nama proyek untuk breadcrumb Lembar Kerja RAB. Breadcrumbs tidak membaca tabel RAB; lembar kerja
 *  menyimpan project_id RAB yang dibuka di sessionStorage (rab_project_of_<id>). */
function rabCrumbLabel(rabId: string, snapshot: AppDatabaseSnapshot): string | null {
  try {
    const pid = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(`rab_project_of_${rabId}`) : null;
    if (!pid) return null;
    return snapshot.projects.find((p) => p.project_id === pid)?.project_name || null;
  } catch {
    return null;
  }
}

/** Tombol shortcut sejajar breadcrumb. Update 3 Des 2026: dipindah dari Barang di Proyek ↔ Gudang ke Master Material ↔ Master Aset. */
const SHORTCUTS: Record<string, { label: string; href: string }> = {
  '/material': { label: 'Master Aset', href: '/aset' },
  '/aset': { label: 'Master Material', href: '/material' },
};

/** Lama diam (ms) sebelum breadcrumbs disembunyikan otomatis. */
const IDLE_HIDE_MS = 1500;
/** Di dekat atas halaman breadcrumbs selalu terlihat. */
const TOP_ZONE_PX = 48;

/**
 * Notulen 7: navigasi hirarki halaman tepat di bawah top-bar (HP & desktop).
 * Notulen 8.1: Smart Auto-Hide Sticky — menempel di bawah top-bar (tinggi top-bar dibaca dari
 * --gk-topbar-h yang diukur AppShell) dan terlihat selama layar digulir. Setelah ~1,5 detik tanpa
 * scroll (dan posisi sudah lewat area atas) breadcrumbs bersembunyi ke atas, lalu muncul lagi
 * seketika saat layar digulir kembali.
 */
/** Update 11 Des 2026: Staff RaB.Ku tidak punya Dashboard GudanKu → akar breadcrumb = RaB.Ku (/rab). */
export function toRabOnlyCrumbs(crumbs: Crumb[]): Crumb[] {
  const rest = crumbs[0]?.label === 'Dashboard' ? crumbs.slice(1) : crumbs;
  const withoutRab = rest[0]?.label === 'RaB.Ku' ? rest.slice(1) : rest;
  return withoutRab.length ? [{ label: 'RaB.Ku', href: '/rab' }, ...withoutRab] : [{ label: 'RaB.Ku' }];
}

/** UpahKu punya beranda sendiri: akar breadcrumb = UpahKu, juga saat Settings dibuka dari UpahKu. */
export function toUpahkuCrumbs(crumbs: Crumb[]): Crumb[] {
  const rest = crumbs.filter((c, i) => !(i === 0 && c.label === 'Dashboard') && c.label !== 'UpahKu');
  return rest.length ? [{ label: 'UpahKu', href: UPAHKU_HOME }, ...rest] : [{ label: 'UpahKu' }];
}

export function Breadcrumbs({ snapshot, rabOnly = false, upahku = false }: { snapshot: AppDatabaseSnapshot | null; rabOnly?: boolean; upahku?: boolean }) {
  const pathname = usePathname() || '/';
  const settingsSection = useSyncExternalStore(subscribeSettingsCrumb, getSettingsCrumb, getSettingsCrumbServer);
  const baseCrumbs = buildBreadcrumbs(pathname, snapshot, settingsSection);
  const crumbs = rabOnly ? toRabOnlyCrumbs(baseCrumbs) : upahku ? toUpahkuCrumbs(baseCrumbs) : baseCrumbs;
  const shortcut = SHORTCUTS[pathname.replace(/\/+$/, '') || '/'];
  const [hidden, setHidden] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const schedule = () => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (window.scrollY > TOP_ZONE_PX) setHidden(true);
      }, IDLE_HIDE_MS);
    };
    const onScroll = () => {
      setHidden(false);
      schedule();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  // Pindah halaman: selalu tampil dulu
  useEffect(() => setHidden(false), [pathname]);

  return (
    <nav
      aria-label="Breadcrumb"
      onFocusCapture={() => setHidden(false)}
      className={`sticky top-[var(--gk-topbar-h,64px)] z-30 -mx-3 mb-3 bg-app/95 px-3 py-1.5 backdrop-blur transition-all duration-300 ease-out md:-mx-6 md:mb-4 md:px-6 ${
        hidden ? 'pointer-events-none -translate-y-full opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
      <ol className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap text-xs font-semibold text-slate-500">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={`${c.label}-${i}`} className="flex min-w-0 shrink-0 items-center gap-1 last:shrink">
              {i > 0 && <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
              {c.href && !last ? (
                <Link
                  href={c.href}
                  onClick={() => {
                    // Klik "Settings" saat sedang di dalam menu Settings → kembali ke daftar menu
                    if (c.href === '/settings' || c.href === KASKU_SETTINGS) window.dispatchEvent(new Event(SETTINGS_HOME_EVENT));
                  }}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-md px-1 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                >
                  {i === 0 && <Home aria-hidden="true" className="h-3.5 w-3.5" />}
                  {c.label}
                </Link>
              ) : (
                <span aria-current={last ? 'page' : undefined} className="inline-flex min-h-[28px] min-w-0 items-center gap-1 truncate px-1 font-bold text-slate-900">
                  {i === 0 && <Home aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
                  <span className="truncate">{c.label}</span>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {shortcut && (
        <Link
          href={shortcut.href}
          className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full border border-slate-300 bg-transparent px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
        >
          <ArrowLeftRight aria-hidden="true" className="h-3.5 w-3.5" /> {shortcut.label}
        </Link>
      )}
      </div>
    </nav>
  );
}
