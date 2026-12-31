'use client';

/**
 * RaB.Ku — Lembar Kerja RAB (/rab/[id]).
 * Update 5 Des 2026: satu lembar ala Excel (tanpa tab fase). Tampilan Penawaran Klien / Modal Internal,
 * Rekap & Negosiasi, Kontrol Budget, Addendum, alat harga, Co-Pilot dan ekspor ada di menu hamburger.
 * Fase Gudangku ditebak otomatis per baris (kolom Fase opsional untuk koreksi).
 * QA 11 Des 2026: top bar sendiri (sidebar, logo, proyek, jumlah versi, badge simpan | online, notif,
 * versi + tombol tambah versi, hamburger), section 1 (judul, Ruangan dan Ukuran, Simpan, Download),
 * section 2 (tab lembar + cari, sticky), section 3 (tabel per Bagian). Kunci RAB & Simpan Revisi Baru
 * dihapus: semua versi/draft bisa diedit, kartu ringkasan RAB/RAP/Profit disembunyikan.
 * Data Gudangku hanya dibaca dari snapshot; semua tulis lewat rabStore (tabel rab_* saja).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useClickAway } from '@/components/useClickAway';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  ChevronDown,
  ClipboardList,
  Download,
  FileDown,
  FileText,
  FileSpreadsheet,
  Handshake,
  Layers,
  ListTree,
  Menu,
  MoreVertical,
  PanelLeft,
  Pencil,
  Percent,
  Plus,
  ReceiptText,
  Ruler,
  Save,
  Search,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  Wallet,
  Workflow,
  X,
} from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { useShell } from '@/context/ShellContext';
import { computeTotals } from '@/lib/rab/rabCalc';
import {
  addSheetTab,
  createVersion,
  deleteSheetTab,
  deleteVersion,
  ensureSheetLayout,
  renameSheetTab,
  renameVersion,
  saveRab,
  setVersionApproved,
} from '@/lib/rab/rabStore';
import { getPhases, getProject, getTaskPhasePairs } from '@/lib/rab/gudangkuRead';
import { buildClientOffer, exportClientOfferXlsx, printClientOffer, type ClientOfferDoc } from '@/lib/rab/clientOffer';
import { isItemRow, orderedSheetRows, type PhaseGuessContext } from '@/lib/rab/rabSheet';
import { MAIN_TAB_ID, fmtDateDmy, isApproved, projectVersions, rabDisplayName, rowTabId, sheetTabs, versionLabel } from '@/lib/rab/rabVersions';
import { OldPriceFill } from '@/components/rab/OldPriceFill';
import { SheetTable, type SheetView } from '@/components/rab/SheetTable';
import { NotificationBell } from '@/components/TopBarPanels';
import { OnlineStatusChip } from '@/components/OnlineStatusChip';
import { RabModal, btnPrimary, btnSecondary, inputCls, rp, selectCls } from '@/components/rab/RabUi';
import { recordVisit } from '@/lib/rab/rabVisits';
import { toCssPx } from '@/lib/uiScale';
import { FollowFrame, LiveAvatars, ShareButton } from '@/components/live/LiveBar';
import { LiveRows } from '@/components/live/LiveRows';
import { useLive, useLiveSession, useProjectLevel } from '@/lib/live/hooks';
import { publishMotion } from '@/lib/live/session';

/** Panel tiap halaman dimuat saat dibuka: lembar RAB tidak perlu menunggu mesin denah, dan sebaliknya. */
const Tunggu = () => <div className="rounded-card border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Memuat…</div>;
const PhaseToolsBar = dynamic(() => import('@/components/rab/PhaseToolsBar').then((m) => m.PhaseToolsBar), { ssr: false });
const CopilotPanel = dynamic(() => import('@/components/rab/CopilotPanel').then((m) => m.CopilotPanel), { ssr: false, loading: Tunggu });
const RecapCard = dynamic(() => import('@/components/rab/RecapCard').then((m) => m.RecapCard), { ssr: false, loading: Tunggu });
const NegotiationPanel = dynamic(() => import('@/components/rab/NegotiationPanel').then((m) => m.NegotiationPanel), { ssr: false, loading: Tunggu });
const GuardrailPanel = dynamic(() => import('@/components/rab/GuardrailPanel').then((m) => m.GuardrailPanel), { ssr: false, loading: Tunggu });
const AddendumPanel = dynamic(() => import('@/components/rab/AddendumPanel').then((m) => m.AddendumPanel), { ssr: false, loading: Tunggu });
const loadRooms = () => import('@/components/rab/RoomsPanel').then((m) => m.RoomsPanel);
const RoomsPanel = dynamic(loadRooms, { ssr: false, loading: Tunggu });
const OfferPdfModal = dynamic(() => import('@/components/rab/OfferPdfModal').then((m) => m.OfferPdfModal), { ssr: false });
const VersionCompareModal = dynamic(() => import('@/components/rab/VersionCompareModal').then((m) => m.VersionCompareModal), { ssr: false });
const RabDetailPanel = dynamic(() => import('@/components/rab/RabDetailPanel').then((m) => m.RabDetailPanel), { ssr: false, loading: Tunggu });
const ShoppingTabs = dynamic(() => import('@/components/rab/ShoppingTabs').then((m) => m.ShoppingTabs), { ssr: false, loading: Tunggu });

type Page = 'LEMBAR' | 'DETAIL' | 'RUANGAN' | 'BELANJA' | 'REKAP' | 'BUDGET' | 'ADDENDUM';
const shareCls = 'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-control border-[1.5px] border-slate-200 bg-white px-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 [&>svg]:h-4 [&>svg]:w-4 max-lg:[&>span]:hidden';
const PAGE_LABEL: Record<Page, string> = {
  LEMBAR: 'Lembar RAB',
  DETAIL: 'RAB Detail',
  RUANGAN: 'Ruangan & Ukuran',
  BELANJA: 'Menu Belanja',
  REKAP: 'Rekap & Negosiasi',
  BUDGET: 'Kontrol Budget',
  ADDENDUM: 'Addendum (CCO)',
};

export default function RabWorksheetPage() {
  const params = useParams<{ id: string }>();
  const rabId = String(params?.id || '');
  const router = useRouter();
  const { snapshot, activeUser, notify } = useAppData();
  const { rab, saveState, run } = useRabData();
  const { railOpen, toggleRail, wideNav } = useShell();
  /** Dari halaman DWG Editor: 1 = langsung editor layar penuh, 0 = Ruangan & Ukuran. */
  const search = useSearchParams();
  const dwg = search.get('dwg');
  /** Dari Cari: baris yang dituju. */
  const wantRow = search.get('baris');
  // Halaman Ruangan & Ukuran disiapkan setelah lembar tampil, supaya terbuka tanpa menunggu unduhan.
  useEffect(() => {
    const t = window.setTimeout(() => void loadRooms().catch(() => undefined), 2500);
    return () => window.clearTimeout(t);
  }, []);
  // Tombol Simpan tergulung ke balik top bar: ikon Simpan muncul di bar cari yang menempel.
  const [saveBtn, setSaveBtn] = useState<HTMLButtonElement | null>(null);
  const [saveGone, setSaveGone] = useState(false);
  useEffect(() => {
    if (!saveBtn) return setSaveGone(false);
    const top = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--gk-topbar-h'), 10) || 56;
    const io = new IntersectionObserver(([e]) => setSaveGone(!e.isIntersecting && e.boundingClientRect.top < window.innerHeight / 2), { rootMargin: `-${top + 8}px 0px 0px 0px` });
    io.observe(saveBtn);
    return () => io.disconnect();
  }, [saveBtn]);
  const [page, setPage] = useState<Page>(dwg ? 'RUANGAN' : 'LEMBAR');
  /** Buka Editor DWG langsung di Cek Denah. */
  const [checkOpen, setCheckOpen] = useState(false);
  const [view, setView] = useState<SheetView>('RAB');
  const [showPhase, setShowPhase] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [verOpen, setVerOpen] = useState(false);
  const [dlOpen, setDlOpen] = useState(false);
  const [tabMenu, setTabMenu] = useState<string | null>(null);
  const [tabMenuPos, setTabMenuPos] = useState<{ left: number; top: number } | null>(null);
  const [activeTab, setActiveTab] = useState<string>(MAIN_TAB_ID);
  const [compareOpen, setCompareOpen] = useState(false);
  const [offer, setOffer] = useState<ClientOfferDoc | null>(null);
  const [query, setQuery] = useState('');
  /** Modal input nama: versi baru, ganti nama versi, tab baru, ganti nama tab. */
  const [nameAsk, setNameAsk] = useState<null | { kind: 'NEW_VERSION' | 'RENAME_VERSION' | 'NEW_TAB' | 'RENAME_TAB'; id?: string; value: string }>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [copilotPhase, setCopilotPhase] = useState<string | null>(null);
  const verRef = useClickAway(verOpen, () => setVerOpen(false));
  const menuRef = useClickAway(menuOpen, () => setMenuOpen(false));
  const dlRef = useClickAway(dlOpen, () => setDlOpen(false));
  const tabMenuRef = useClickAway(!!tabMenu, () => setTabMenu(null), { keep: '[data-tab-menu]' });

  // Tinggi top bar → posisi sticky tab (section 2) + pop-up feedback
  const barRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--gk-topbar-h', `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  });

  const header = useMemo(() => rab?.rab_headers.find((h) => h.id === rabId) || null, [rab, rabId]);
  useEffect(() => {
    if (!wantRow || !header || !rab) return;
    const r = rab.rab_work_items.find((x) => x.id === wantRow);
    if (r) {
      setActiveTab(rowTabId(r));
      setQuery(r.work_name.trim());
      setView('RAB');
      setPage('LEMBAR');
    }
    router.replace(`/rab/${header.id}`, { scroll: false });
  }, [wantRow, header, rab, router]);
  // Live & Bagikan
  const level = useProjectLevel(header?.project_id);
  useLiveSession(header?.id || null, level);
  const { peers, follow, status: liveStatus } = useLive();
  const followPage = peers.find((p) => p.cid === follow)?.view?.page;
  useEffect(() => {
    if (followPage && followPage in PAGE_LABEL) setPage(followPage as Page);
  }, [followPage]);
  useEffect(() => publishMotion({ view: { page } }), [page, liveStatus]);
  const visited = header?.project_id;
  useEffect(() => {
    if (visited) recordVisit(visited);
  }, [visited]);
  const project = useMemo(() => (snapshot && header ? getProject(snapshot, header.project_id) : undefined), [snapshot, header]);
  const phases = useMemo(() => (snapshot ? getPhases(snapshot) : []), [snapshot]);
  const allRows = useMemo(() => (rab ? rab.rab_work_items.filter((i) => i.rab_id === rabId) : []), [rab, rabId]);
  /** Baris lembar urut (judul + item + catatan); format lama diberi judul fase virtual. */
  const sheetRows = useMemo(() => (header ? orderedSheetRows(header, allRows, phases) : []), [header, allRows, phases]);
  /** Hanya baris ITEM: dasar semua perhitungan (total, rekap, guardrail, addendum). */
  const items = useMemo(() => allRows.filter(isItemRow), [allRows]);
  const tabs = useMemo(() => (header ? sheetTabs(header) : []), [header]);
  const tabId = tabs.some((t) => t.id === activeTab) ? activeTab : MAIN_TAB_ID;
  const tabRows = useMemo(() => sheetRows.filter((r) => rowTabId(r) === tabId), [sheetRows, tabId]);
  const guessCtx: PhaseGuessContext = useMemo(
    () => ({ phases, tasks: snapshot ? getTaskPhasePairs(snapshot) : [], masters: rab?.rab_work_masters || [] }),
    [phases, snapshot, rab]
  );
  const breakdowns = useMemo(() => {
    if (!rab) return [];
    const ids = new Set(items.map((i) => i.id));
    return rab.rab_rap_breakdowns.filter((b) => ids.has(b.work_item_id));
  }, [rab, items]);
  const totals = useMemo(() => (header ? computeTotals(header, items) : null), [header, items]);
  const versions = useMemo(() => (rab && header ? projectVersions(rab.rab_headers, header.project_id) : []), [rab, header]);
  const phaseNameById = useMemo(() => new Map(phases.map((p) => [p.id, p.name])), [phases]);
  const phaseName = (id: string | null) => (id && phaseNameById.get(id)) || 'Lain-lain';
  /** Badge simpan: perubahan terakhir (header / baris) dibanding waktu tombol Simpan ditekan. */
  const lastChange = useMemo(() => {
    let m = header?.updated_at || '';
    for (const r of allRows) if ((r.updated_at || '') > m) m = r.updated_at;
    return m;
  }, [header, allRows]);

  // RAB format lama (per tab fase) → satu lembar dengan judul Bagian per fase (sekali, hanya DRAFT)
  const needsConvert = Boolean(level > 1 && header && !header.sheet_layout && header.status === 'DRAFT' && snapshot);
  useEffect(() => {
    if (!needsConvert || !header) return;
    void run(() => ensureSheetLayout(activeUser, header.id, phases));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsConvert, header?.id]);

  if (!rab || !snapshot) {
    return <div className="mt-3 rounded-card border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Memuat lembar kerja RAB…</div>;
  }
  if (!header || !totals || level < 1) {
    return (
      <div className="mx-auto mt-3 flex max-w-md flex-col items-center gap-3 rounded-card border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm text-slate-700">{header && level < 1 ? 'Anda tidak punya akses ke RAB proyek ini. Minta Pemilik proyek membagikannya.' : 'RAB tidak ditemukan. Mungkin sudah dihapus, belum tersinkron, atau tidak dibagikan ke Anda.'}</p>
        <Link href="/rab" className={btnSecondary}>
          <ArrowLeft /> Kembali ke daftar RAB
        </Link>
      </div>
    );
  }

  const locked = header.status === 'LOCKED';
  const approved = isApproved(header);
  // Revisi 16 Des (B6): versi Disetujui hanya baca di semua tab; perubahan lewat versi baru.
  const viewer = level < 2;
  const readOnly = locked || approved || needsConvert || viewer;
  const unlinked = items.filter((i) => !i.progress_master_id && i.work_name.trim()).length;
  const saveBadge: { label: string; cls: string } =
    viewer
      ? { label: 'Hanya lihat', cls: 'border-slate-300 bg-slate-100 text-slate-700' }
      : saveState === 'error'
      ? { label: 'Tidak tersimpan', cls: 'border-red-200 bg-red-50 text-red-700' }
      : saveState === 'saving'
      ? { label: 'Menyimpan…', cls: 'border-amber-200 bg-amber-50 text-amber-700' }
      : header.saved_at && header.saved_at >= lastChange
      ? { label: 'Tersimpan', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' }
      : { label: 'Belum disimpan', cls: 'border-amber-200 bg-amber-50 text-amber-800' };
  const tabItemCount = tabRows.filter(isItemRow).length;

  const offerDoc = (rows: typeof sheetRows) => ({
    ...buildClientOffer({ header, project, phases, items, totals, ownerName: activeUser?.full_name || 'Owner', sheetRows: rows }),
    revisionLabel: rabDisplayName(header, project),
  });
  const openOffer = () => {
    setDlOpen(false);
    try {
      setOffer(offerDoc(sheetRows));
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
    }
  };
  const exportDoc = (kind: 'pdf' | 'xlsx') => {
    setDlOpen(false);
    try {
      const name = rabDisplayName(header, project);
      const make = offerDoc;
      const doc = make(sheetRows);
      if (kind === 'pdf') printClientOffer(doc);
      // Excel: satu sheet per tab lembar
      else
        exportClientOfferXlsx(doc, {
          fileName: `${project?.project_name || ''} ${name}`,
          tabs: tabs.length > 1 ? tabs.map((t) => ({ name: t.name, doc: make(sheetRows.filter((r) => rowTabId(r) === t.id)) })) : undefined,
        });
      notify(kind === 'pdf' ? 'RAB siap. Pilih "Save as PDF" di jendela cetak.' : 'File Excel RAB diunduh.', 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const submitName = async () => {
    if (!nameAsk) return;
    const v = nameAsk.value.trim();
    if (!v) return;
    const ask = nameAsk;
    setNameAsk(null);
    if (ask.kind === 'NEW_VERSION') {
      const id = await run(() => createVersion(activeUser, header.id, v), `Versi "${v}" dibuat dari versi ini.`);
      if (id) router.push(`/rab/${id}`);
    } else if (ask.kind === 'RENAME_VERSION' && ask.id) {
      await run(() => renameVersion(activeUser, ask.id!, v), 'Nama versi diubah.');
    } else if (ask.kind === 'NEW_TAB') {
      const id = await run(() => addSheetTab(activeUser, header.id, v), `Tab "${v}" ditambahkan.`);
      if (id) setActiveTab(id);
    } else if (ask.kind === 'RENAME_TAB' && ask.id) {
      await run(() => renameSheetTab(activeUser, header.id, ask.id!, v), 'Nama tab diubah.');
    }
  };

  const save = () => void run(() => saveRab(activeUser, header.id, phaseNameById), 'RAB tersimpan. Harga masuk Pustaka Harga.');
  const go = (p: Page) => {
    setPage(p);
    setMenuOpen(false);
  };
  const MenuItem = ({ icon, label, active, onClick, hint, testid }: { icon: React.ReactNode; label: string; active?: boolean; onClick: () => void; hint?: string; testid?: string }) => (
    <button
      type="button"
      role="menuitem"
      data-testid={testid}
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 ${active ? 'bg-slate-100 font-semibold text-slate-900' : 'text-slate-800 hover:bg-slate-50'}`}
    >
      {icon}
      <span className="min-w-0 flex-1">
        {label}
        {hint && <span className="block text-xs font-normal text-slate-500">{hint}</span>}
      </span>
      {active && <Check className="text-primary" />}
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <LiveRows />
      <FollowFrame />
      {/* ===== Top bar 1 (QA 11 Des 2026) ===== */}
      <header ref={barRef} data-testid="rab-topbar" className="gk-bleed gk-bleed-line sticky top-0 z-20 -mx-3 border-b border-slate-200 bg-white/95 backdrop-blur md:-mx-6" style={{ '--gk-bleed-bg': 'rgb(var(--gk-surface) / 0.95)' } as React.CSSProperties}>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 md:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 max-sm:basis-full">
            <button
              type="button"
              data-testid="rail-toggle"
              aria-label={railOpen ? 'Sembunyikan sidebar' : 'Tampilkan sidebar'}
              aria-expanded={railOpen}
              onClick={toggleRail}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-control border border-slate-200 bg-white text-brand"
            >
              <PanelLeft className="h-5 w-5" />
            </button>
            <Link href="/rab" className="hidden shrink-0 items-center gap-2 sm:flex" aria-label="RaB.Ku - Daftar RAB">
              <span className="grid h-9 w-9 place-items-center rounded-control bg-primary text-xs font-bold text-primary-fg">RB</span>
              <span className="hidden text-base font-bold text-brand xl:inline">RaB.Ku</span>
            </Link>
            <span aria-hidden className="mx-1 hidden h-6 w-px shrink-0 bg-slate-200 sm:block" />
            <h1 className="min-w-0 truncate text-sm font-bold text-slate-900 md:text-base" title={project?.project_name}>
              {project?.project_name || 'Proyek tidak ditemukan'}
            </h1>
            <span data-testid="version-count" title={`${versions.length} versi/draft`} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
              <Layers className="h-3 w-3" /> {versions.length}
            </span>
            <span data-testid="save-badge" className={`inline-flex shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${saveBadge.cls}`}>{saveBadge.label}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 max-sm:w-full max-sm:justify-end md:gap-2">
            <span className="hidden md:contents">
              <OnlineStatusChip compact />
            </span>
            <LiveAvatars />
            <ShareButton projectId={header.project_id} projectName={project?.project_name || header.rab_code} rabId={header.id} compact={false} className={shareCls} />
            <NotificationBell />
            {/* Dropdown versi + tombol tambah versi */}
            <div ref={verRef} className="relative flex min-w-0 items-center gap-1 max-sm:flex-1">
              <button
                type="button"
                data-testid="version-dropdown"
                aria-haspopup="listbox"
                aria-expanded={verOpen}
                onClick={() => setVerOpen((v) => !v)}
                className="inline-flex h-10 min-w-0 items-center gap-1.5 rounded-control border-[1.5px] border-slate-200 bg-white px-2.5 text-sm max-sm:flex-1 sm:max-w-[14rem] lg:max-w-[22rem]"
              >
                <span className="hidden text-xs font-semibold text-slate-500 sm:inline">Versi:</span>
                <span className="truncate font-semibold text-slate-900">{rabDisplayName(header, project)}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
              </button>
              {!viewer && <button
                type="button"
                data-testid="version-add"
                title="Tambah versi RAB (salin dari versi ini)"
                aria-label="Tambah versi RAB"
                onClick={() => setNameAsk({ kind: 'NEW_VERSION', value: '' })}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-control border-[1.5px] border-primary bg-white text-amber-600 hover:bg-primary-soft"
              >
                <Plus className="h-5 w-5" />
              </button>}
              {verOpen && (
                <>
                  <div role="listbox" className="absolute right-0 top-12 z-40 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-card border border-slate-200 bg-white py-1 shadow-lg">
                    <div className="px-3 pb-1 pt-2 text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">Versi / draft RAB proyek ini</div>
                    {[...versions].reverse().map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        role="option"
                        aria-selected={v.id === header.id}
                        onClick={() => {
                          setVerOpen(false);
                          if (v.id !== header.id) router.push(`/rab/${v.id}`);
                        }}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${v.id === header.id ? 'bg-primary-soft font-semibold' : 'hover:bg-slate-50'}`}
                      >
                        <span className="min-w-0 flex-1 truncate">{rabDisplayName(v, project)}</span>
                        {isApproved(v) && <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Disetujui" />}
                        {v.id === header.id && <Check className="h-4 w-4 shrink-0 text-primary" />}
                      </button>
                    ))}
                    <button type="button" onClick={() => { setVerOpen(false); setVersionsOpen(true); }} className="mt-1 flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50">
                      <Pencil className="h-4 w-4" /> Kelola versi (ganti nama, hapus, setujui)
                    </button>
                  </div>
                </>
              )}
            </div>
            {/* Menu hamburger */}
            <div ref={menuRef} className="relative">
              <button type="button" data-testid="rab-hamburger" aria-label="Menu" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} className="grid h-10 w-10 place-items-center rounded-control border-[1.5px] border-slate-200 bg-white text-slate-800">
                <Menu className="h-5 w-5" />
              </button>
              {menuOpen && (
                <>
                  <div role="menu" className="absolute right-0 top-12 z-40 w-[min(20rem,calc(100vw-1.5rem))] overflow-hidden rounded-card border border-slate-200 bg-white py-1 shadow-lg">
                    <MenuItem testid="menu-rap" icon={<Wallet />} label="Modal Internal (RAP)" hint="Harga modal, margin, rincian & saran" active={page === 'LEMBAR' && view === 'RAP'} onClick={() => { setView((v) => (v === 'RAP' ? 'RAB' : 'RAP')); go('LEMBAR'); }} />
                    <MenuItem testid="menu-detail" icon={<ListTree />} label={PAGE_LABEL.DETAIL} hint="Isi tiap pekerjaan: pembesian, kuda-kuda, parapet, amplas" active={page === 'DETAIL'} onClick={() => go('DETAIL')} />
                    <MenuItem icon={<Workflow />} label="Tampilkan Kolom Fase" hint={unlinked ? `${unlinked} baris belum terhubung ke fase` : 'Fase Gudangku ditebak otomatis'} active={showPhase} onClick={() => { setShowPhase((v) => !v); go('LEMBAR'); }} />
                    <MenuItem icon={<ShoppingCart />} label={PAGE_LABEL.BELANJA} hint="Bahan dari denah, harga, 5 tahap, stok & batas beli" active={page === 'BELANJA'} onClick={() => go('BELANJA')} />
                    <MenuItem icon={<Handshake />} label={PAGE_LABEL.REKAP} hint={rp(totals.grandTotal)} active={page === 'REKAP'} onClick={() => go('REKAP')} />
                    <MenuItem icon={<ShieldCheck />} label={PAGE_LABEL.BUDGET} hint="Beta" active={page === 'BUDGET'} onClick={() => go('BUDGET')} />
                    <MenuItem icon={<ReceiptText />} label={PAGE_LABEL.ADDENDUM} hint={approved ? 'aktif (versi disetujui)' : 'untuk versi disetujui'} active={page === 'ADDENDUM'} onClick={() => go('ADDENDUM')} />
                    {!readOnly && (
                      <>
                        <MenuItem icon={<Percent />} label="Alat Harga" hint="Auto-Markup % & Bulatkan Harga" active={showTools} onClick={() => { setShowTools((v) => !v); go('LEMBAR'); }} />
                        <MenuItem icon={<ClipboardList />} label="Co-Pilot Checklist" hint="Task standar Gudangku yang belum dianggarkan" onClick={() => { setCopilotPhase(phases[0]?.id || null); setMenuOpen(false); }} />
                      </>
                    )}
                    <MenuItem testid="menu-compare" icon={<Layers />} label="Bandingkan & Impor Versi" hint="Lihat selisih dengan versi lain, impor baris" onClick={() => { setMenuOpen(false); setCompareOpen(true); }} />
                    <MenuItem testid="menu-versions" icon={<Layers />} label="Daftar Versi/Draft RAB" hint={`${versions.length} versi · ganti nama, hapus, setujui`} onClick={() => { setMenuOpen(false); setVersionsOpen(true); }} />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        {/* Monitor ultrawide: bar menu aplikasi di bawah top bar (seperti sebelum QA 11 Des) */}
        {wideNav && (
          <div className="gk-bleed relative" style={{ '--gk-bleed-bg': 'rgb(var(--gk-brand))' } as React.CSSProperties}>
            {wideNav}
          </div>
        )}
      </header>

      {locked && (
        <div className="flex items-start gap-2 rounded-card border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            RAB lama ini sudah dikunci sebagai kontrak (hanya baca). Perubahan pekerjaan dicatat lewat menu <b>Addendum (CCO)</b>, atau buat versi baru dengan tombol <b>+</b>.
          </span>
        </div>
      )}

      {/* ===== Section 1 ===== */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        {page === 'LEMBAR' ? (
          <h2 className="flex flex-wrap items-baseline gap-2 text-lg font-bold text-slate-900 md:text-xl">
            {view === 'RAB' ? 'Rencana Anggaran Biaya' : 'Modal Internal (RAP)'}
            <span data-testid="item-count" className="text-sm font-normal text-slate-500">{items.length} item</span>
            {view === 'RAP' && (
              <button type="button" className="text-xs font-semibold text-slate-600 underline" onClick={() => setView('RAB')}>
                Kembali ke Rencana Anggaran Biaya
              </button>
            )}
          </h2>
        ) : (
          <div className="flex items-center gap-2">
            {/* Revisi 15 Des: di HP tombol kembali hanya ikon */}
            <button type="button" className={btnSecondary} onClick={() => setPage('LEMBAR')} aria-label="Kembali ke Lembar RAB" title="Lembar RAB" data-testid="btn-back-lembar">
              <ArrowLeft /> <span className="max-sm:hidden">Lembar RAB</span>
            </button>
            <h2 className="text-lg font-bold text-slate-900">{PAGE_LABEL[page]}</h2>
          </div>
        )}
        {/* Revisi 15 Des: urutan Ruangan dan Ukuran (↔ RAB Klien), Download, | , Simpan; HP = ikon saja */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="btn-ruangan"
            aria-label={page === 'RUANGAN' ? 'RAB Klien' : 'Ruangan dan Ukuran'}
            title={page === 'RUANGAN' ? 'RAB Klien' : 'Ruangan dan Ukuran'}
            className={btnSecondary}
            onClick={() => {
              if (page === 'RUANGAN') {
                setView('RAB');
                setPage('LEMBAR');
              } else setPage('RUANGAN');
            }}
          >
            {page === 'RUANGAN' ? <FileSpreadsheet /> : <Ruler />} <span className="max-sm:hidden">{page === 'RUANGAN' ? 'RAB Klien' : 'Ruangan dan Ukuran'}</span>
          </button>
          <div ref={dlRef} className="relative">
            <button type="button" data-testid="btn-download" aria-haspopup="menu" aria-expanded={dlOpen} aria-label="Download" title="Download" className={btnSecondary} onClick={() => setDlOpen((v) => !v)}>
              <Download /> <span className="max-sm:hidden">Download</span> <ChevronDown className="max-sm:hidden" />
            </button>
            {dlOpen && (
              <>
                <div role="menu" className="absolute right-0 top-12 z-40 w-56 overflow-hidden rounded-card border border-slate-200 bg-white py-1 shadow-lg">
                  <MenuItem testid="dl-xlsx" icon={<FileSpreadsheet />} label="Download ke Excel" onClick={() => exportDoc('xlsx')} />
                  <MenuItem testid="dl-pdf" icon={<FileDown />} label="Download ke PDF" onClick={() => exportDoc('pdf')} />
                  <MenuItem testid="dl-offer" icon={<FileText />} label="PDF Penawaran Klien" hint="Kop, gambar 3D, termin" onClick={openOffer} />
                </div>
              </>
            )}
          </div>
          <span aria-hidden className="mx-0.5 h-8 w-px bg-slate-300" />
          <button ref={setSaveBtn} type="button" data-testid="btn-simpan" aria-label="Simpan" title="Simpan" className={btnPrimary} disabled={locked || viewer} onClick={save}>
            <Save /> <span className="max-sm:hidden">Simpan</span>
          </button>
        </div>
      </section>

      {page === 'LEMBAR' && (
        <>
          {/* ===== Section 2: tab + cari (sticky di bawah top bar) ===== */}
          <section data-testid="sheet-tabs" className="gk-bleed gk-bleed-line sticky z-10 -mx-3 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-app/95 px-3 py-2 backdrop-blur md:-mx-6 md:px-6" style={{ top: 'var(--gk-topbar-h, 56px)', '--gk-bleed-bg': 'rgb(var(--gk-bg) / 0.95)' } as React.CSSProperties}>
            <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
              {tabs.map((t) => {
                const active = t.id === tabId;
                return (
                  <div key={t.id} className={`relative flex shrink-0 items-center rounded-full border-[1.5px] ${active ? 'border-primary bg-primary-soft' : 'border-slate-300 bg-white'}`}>
                    <button type="button" data-testid="sheet-tab" aria-pressed={active} onClick={() => setActiveTab(t.id)} className={`h-9 whitespace-nowrap pl-3.5 text-sm ${active ? 'font-semibold text-slate-900' : 'text-slate-700'} ${readOnly ? 'pr-3.5' : 'pr-1'}`}>
                      {t.name}
                    </button>
                    {!readOnly && (
                      <button
                        type="button"
                        aria-label={`Menu ${t.name}`}
                        aria-haspopup="menu"
                        aria-expanded={tabMenu === t.id}
                        data-tab-menu=""
                        onClick={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          setTabMenu(tabMenu === t.id ? null : t.id);
                          setTabMenuPos({ left: toCssPx(r.left), top: toCssPx(r.bottom) + 4 });
                        }}
                        className="grid h-9 w-7 place-items-center rounded-r-full text-slate-500 hover:text-slate-900"
                      >
                        <ChevronDown className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
              {!readOnly && (
                <button type="button" data-testid="tab-add" onClick={() => setNameAsk({ kind: 'NEW_TAB', value: `Tab ${tabs.length + 1}` })} className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border-[1.5px] border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  <Plus className="h-4 w-4" /> Tambah Tab
                </button>
              )}
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
            <label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none lg:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                data-testid="sheet-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari uraian pekerjaan…"
                aria-label="Cari di lembar RAB"
                className={`${inputCls} h-9 min-h-0 pl-9 pr-8`}
              />
              {query && (
                <button type="button" aria-label="Hapus pencarian" onClick={() => setQuery('')} className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-100">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>
            {/* Tombol Simpan di atas sudah tergulung: ikonnya ikut bar yang menempel ini. */}
            {saveGone && !locked && !viewer && (
              <button type="button" data-testid="btn-simpan-sticky" aria-label="Simpan" title="Simpan" className={`${btnPrimary} !h-9 !min-h-0 !w-9 shrink-0 !p-0`} onClick={save}>
                <Save />
              </button>
            )}
            </div>
          </section>
          {tabMenu && tabMenuPos && (
            <>
              <div ref={tabMenuRef} role="menu" style={{ left: tabMenuPos.left, top: tabMenuPos.top }} className="fixed z-40 w-44 overflow-hidden rounded-card border border-slate-200 bg-white py-1 shadow-lg">
                <MenuItem icon={<Pencil />} label="Rename" onClick={() => { const t = tabs.find((x) => x.id === tabMenu); setTabMenu(null); if (t) setNameAsk({ kind: 'RENAME_TAB', id: t.id, value: t.name }); }} />
                <button
                  type="button"
                  role="menuitem"
                  disabled={tabs.length <= 1}
                  onClick={() => {
                    const t = tabs.find((x) => x.id === tabMenu);
                    setTabMenu(null);
                    if (!t) return;
                    const n = sheetRows.filter((r) => rowTabId(r) === t.id).length;
                    if (!window.confirm(`Hapus tab "${t.name}"${n ? ` beserta ${n} barisnya` : ''}?`)) return;
                    if (t.id === tabId) setActiveTab(MAIN_TAB_ID);
                    void run(() => deleteSheetTab(activeUser, header.id, t.id), 'Tab dihapus.');
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50 disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              </div>
            </>
          )}

          {approved && !locked && (
            <div data-testid="approved-banner" className="flex flex-wrap items-center gap-2 rounded-card border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              <BadgeCheck className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1">Versi ini sudah Disetujui, jadi hanya bisa dibaca. Untuk mengubah, buat versi baru (isi disalin dari versi ini) lalu bandingkan atau impor baris dari versi ini.</span>
              <button type="button" className="font-semibold underline" onClick={() => setNameAsk({ kind: 'NEW_VERSION', value: '' })} data-testid="approved-new-version">
                Buat versi baru
              </button>
              <button type="button" className="font-semibold underline" onClick={() => setCompareOpen(true)}>
                Bandingkan
              </button>
            </div>
          )}
          {needsConvert && (
            <p className="rounded-card border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Menyusun ulang RAB lama menjadi satu lembar (judul Bagian = nama fase)…</p>
          )}
          {showTools && !readOnly && <PhaseToolsBar header={header} phaseId={null} phaseName="seluruh RAB" allItems={items} allOnly />}
          {tabs.length > 1 && <div className="text-xs text-slate-500">{tabItemCount} item di tab ini</div>}
          {/* ===== Section 3: tabel per Bagian ===== */}
          {!readOnly && view === 'RAB' && <OldPriceFill rabId={header.id} rows={tabRows} />}
          <SheetTable
            header={header}
            rows={tabRows}
            totals={totals}
            breakdowns={breakdowns}
            masters={rab.rab_work_masters}
            rules={rab.rab_companion_rules}
            phases={phases}
            guessCtx={guessCtx}
            view={view}
            showPhase={showPhase}
            readOnly={readOnly}
            tabId={tabId}
            query={query}
          />
        </>
      )}

      {page === 'RUANGAN' && <RoomsPanel header={header} rows={sheetRows} readOnly={readOnly} projectName={project?.project_name} checkOpen={checkOpen} onCheckOpened={() => setCheckOpen(false)} dwgOpen={dwg === '1'} onDwgExit={dwg === '1' ? () => router.push('/rab/dwg') : undefined} />}

      {page === 'DETAIL' && <RabDetailPanel rabId={header.id} rows={sheetRows} tabs={tabs} totals={totals} readOnly={readOnly} onOpenRow={(it) => { setActiveTab(rowTabId(it)); setQuery(it.work_name); go('LEMBAR'); }} />}

      {page === 'BELANJA' && <ShoppingTabs header={header} items={sheetRows} breakdowns={breakdowns} projectName={project?.project_name || header.rab_code} />}

      {page === 'REKAP' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <RecapCard header={header} totals={totals} readOnly={readOnly} />
          <NegotiationPanel header={header} items={items} totals={totals} phaseName={phaseName} readOnly={readOnly} />
        </div>
      )}

      {page === 'BUDGET' && <GuardrailPanel header={header} phases={phases} items={items} breakdowns={breakdowns} />}

      {page === 'ADDENDUM' && <AddendumPanel header={header} workItems={items} phases={phases} totals={totals} />}

      {copilotPhase !== null && !readOnly && (
        <RabModal size="md" title="Co-Pilot Checklist" subtitle="Task & kebutuhan standar Gudangku per fase yang belum ada di RAB." onClose={() => setCopilotPhase(null)}>
          <div className="flex flex-col gap-3">
            <select className={selectCls} aria-label="Pilih fase" value={copilotPhase} onChange={(e) => setCopilotPhase(e.target.value)}>
              {phases.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {copilotPhase && (
              <CopilotPanel header={header} phaseId={copilotPhase} phaseItems={items.filter((i) => i.progress_master_id === copilotPhase)} readOnly={readOnly} />
            )}
          </div>
        </RabModal>
      )}

      {nameAsk && (
        <RabModal
          size="sm"
          title={{ NEW_VERSION: 'Tambah Versi RAB', RENAME_VERSION: 'Ganti Nama Versi', NEW_TAB: 'Tambah Tab', RENAME_TAB: 'Ganti Nama Tab' }[nameAsk.kind]}
          subtitle={
            nameAsk.kind === 'NEW_VERSION'
              ? `Versi baru disalin dari versi ini. Nama tampil: [nama versi] ${project?.owner_name || '[owner]'} ${fmtDateDmy(new Date().toISOString())}`
              : nameAsk.kind === 'RENAME_VERSION'
              ? 'Nama tampil = [nama versi] [nama owner] [tanggal buat].'
              : undefined
          }
          onClose={() => setNameAsk(null)}
          footer={
            <>
              <button type="button" className={btnSecondary} onClick={() => setNameAsk(null)}>
                Batal
              </button>
              <button type="button" data-testid="name-ok" className={btnPrimary} disabled={!nameAsk.value.trim()} onClick={() => void submitName()}>
                Simpan
              </button>
            </>
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitName();
            }}
          >
            <input
              autoFocus
              data-testid="name-input"
              className={inputCls}
              value={nameAsk.value}
              placeholder={nameAsk.kind.endsWith('TAB') ? 'Nama tab, mis. Tahap 2' : 'Nama versi, mis. Atap Beton'}
              onChange={(e) => setNameAsk({ ...nameAsk, value: e.target.value })}
            />
          </form>
        </RabModal>
      )}

      {offer && <OfferPdfModal header={header} doc={offer} onClose={() => setOffer(null)} onCheck={() => { setOffer(null); setPage('RUANGAN'); setCheckOpen(true); }} />}

      {compareOpen && <VersionCompareModal header={header} versions={versions} items={items} project={project} tabId={tabId} readOnly={readOnly} onClose={() => setCompareOpen(false)} />}

      {versionsOpen && (
        <RabModal size="md" title="Daftar Versi/Draft RAB" subtitle={`${project?.project_name || ''} · versi Disetujui hanya baca (tampil di Dashboard & membuka Addendum); versi lain bisa diedit.`} onClose={() => setVersionsOpen(false)}>
          <ul data-testid="versions-list" className="flex flex-col divide-y divide-slate-100 rounded-card border border-slate-200">
            {[...versions].reverse().map((v) => {
              const vi = (rab.rab_work_items || []).filter((i) => i.rab_id === v.id && isItemRow(i));
              const vt = computeTotals(v, vi).grandTotal;
              return (
                <li key={v.id} className={`flex flex-wrap items-center gap-2 p-3 ${v.id === header.id ? 'bg-primary-soft/60' : ''}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-slate-900">{rabDisplayName(v, project)}</span>
                      {isApproved(v) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                          <BadgeCheck className="h-3 w-3" /> Disetujui
                        </span>
                      )}
                      {v.id === header.id && <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white">Sedang dibuka</span>}
                    </div>
                    <div className="text-xs text-slate-500">
                      {vi.length} item · {rp(vt)} · diubah {fmtDateDmy(v.updated_at)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {v.id !== header.id && (
                      <button type="button" className="inline-flex h-9 items-center rounded-control border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={() => { setVersionsOpen(false); router.push(`/rab/${v.id}`); }}>
                        Buka
                      </button>
                    )}
                    {!viewer && v.status !== 'LOCKED' && (
                      <button
                        type="button"
                        className={`inline-flex h-9 items-center gap-1 rounded-control border px-2.5 text-xs font-semibold ${v.approved_at ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}
                        onClick={() => void run(() => setVersionApproved(activeUser, v.id, !v.approved_at), v.approved_at ? 'Tanda disetujui dilepas.' : 'Versi ditandai disetujui.')}
                      >
                        <BadgeCheck className="h-3.5 w-3.5" /> {v.approved_at ? 'Batal setujui' : 'Setujui'}
                      </button>
                    )}
                    {!viewer && <><button type="button" aria-label={`Ganti nama ${versionLabel(v)}`} className="grid h-9 w-9 place-items-center rounded-control border border-slate-200 text-slate-700 hover:bg-slate-50" onClick={() => setNameAsk({ kind: 'RENAME_VERSION', id: v.id, value: versionLabel(v) })}>
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus ${versionLabel(v)}`}
                      disabled={versions.length <= 1}
                      className="grid h-9 w-9 place-items-center rounded-control border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-40"
                      onClick={async () => {
                        if (!window.confirm(`Hapus versi "${rabDisplayName(v, project)}" beserta semua barisnya?`)) return;
                        const other = versions.find((x) => x.id !== v.id);
                        const ok = await run(async () => { await deleteVersion(activeUser, v.id); return true; }, 'Versi dihapus.');
                        if (ok && v.id === header.id && other) router.push(`/rab/${other.id}`);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button></>}
                  </div>
                </li>
              );
            })}
          </ul>
          {!viewer && <button type="button" className={`${btnSecondary} mt-3`} onClick={() => { setVersionsOpen(false); setNameAsk({ kind: 'NEW_VERSION', value: '' }); }}>
            <Plus /> Tambah versi (salin dari versi yang dibuka)
          </button>}
        </RabModal>
      )}
    </div>
  );
}
