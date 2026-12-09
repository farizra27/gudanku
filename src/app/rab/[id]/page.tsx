'use client';

/**
 * RaB.Ku — Lembar Kerja RAB (/rab/[id]).
 * Update 5 Des 2026: satu lembar ala Excel (tanpa tab fase). Tampilan Penawaran Klien / Modal Internal,
 * Rekap & Negosiasi, Kontrol Budget, Addendum, alat harga, Co-Pilot dan ekspor ada di menu hamburger.
 * Fase Gudangku ditebak otomatis per baris (kolom Fase opsional untuk koreksi).
 * Data Gudangku hanya dibaca dari snapshot; semua tulis lewat rabStore (tabel rab_* saja).
 */
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Archive,
  ArrowLeft,
  Check,
  ClipboardList,
  CopyPlus,
  FileDown,
  FileSpreadsheet,
  FilePenLine,
  Handshake,
  Lock,
  Menu,
  Percent,
  ReceiptText,
  Ruler,
  ShieldCheck,
  ShoppingCart,
  Table2,
  Wallet,
  Workflow,
} from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { computeTotals, runPreLockCheck, type PreLockIssue } from '@/lib/rab/rabCalc';
import { ensureSheetLayout, lockRab, saveAsNewRevision } from '@/lib/rab/rabStore';
import { getPhases, getProject, getTaskPhasePairs } from '@/lib/rab/gudangkuRead';
import { buildClientOffer, exportClientOfferXlsx, printClientOffer } from '@/lib/rab/clientOffer';
import { isItemRow, orderedSheetRows, type PhaseGuessContext } from '@/lib/rab/rabSheet';
import { SheetTable, type SheetView } from '@/components/rab/SheetTable';
import { PhaseToolsBar } from '@/components/rab/PhaseToolsBar';
import { CopilotPanel } from '@/components/rab/CopilotPanel';
import { RecapCard } from '@/components/rab/RecapCard';
import { NegotiationPanel } from '@/components/rab/NegotiationPanel';
import { GuardrailPanel } from '@/components/rab/GuardrailPanel';
import { AddendumPanel } from '@/components/rab/AddendumPanel';
import { PreLockDialog } from '@/components/rab/PreLockDialog';
import { RoomsPanel } from '@/components/rab/RoomsPanel';
import { ShoppingPanel } from '@/components/rab/ShoppingPanel';
import { RabModal, SaveIndicator, btnPrimary, btnSecondary, rp, selectCls } from '@/components/rab/RabUi';

type Page = 'LEMBAR' | 'RUANGAN' | 'BELANJA' | 'REKAP' | 'BUDGET' | 'ADDENDUM';
const PAGE_LABEL: Record<Page, string> = {
  LEMBAR: 'Lembar RAB',
  RUANGAN: 'Ruangan & Ukuran',
  BELANJA: 'Daftar Belanja',
  REKAP: 'Rekap & Negosiasi',
  BUDGET: 'Kontrol Budget',
  ADDENDUM: 'Addendum (CCO)',
};

export default function RabWorksheetPage() {
  const params = useParams<{ id: string }>();
  const rabId = String(params?.id || '');
  const router = useRouter();
  const { snapshot, activeUser, notify } = useAppData();
  const { rab, saveState, lastSavedAt, run } = useRabData();
  const [page, setPage] = useState<Page>('LEMBAR');
  const [view, setView] = useState<SheetView>('RAB');
  const [showPhase, setShowPhase] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);
  const [copilotPhase, setCopilotPhase] = useState<string | null>(null);
  const [preLock, setPreLock] = useState<PreLockIssue[] | null>(null);

  const header = useMemo(() => rab?.rab_headers.find((h) => h.id === rabId) || null, [rab, rabId]);
  const project = useMemo(() => (snapshot && header ? getProject(snapshot, header.project_id) : undefined), [snapshot, header]);
  const phases = useMemo(() => (snapshot ? getPhases(snapshot) : []), [snapshot]);
  const allRows = useMemo(() => (rab ? rab.rab_work_items.filter((i) => i.rab_id === rabId) : []), [rab, rabId]);
  /** Baris lembar urut (judul + item + catatan); format lama diberi judul fase virtual. */
  const sheetRows = useMemo(() => (header ? orderedSheetRows(header, allRows, phases) : []), [header, allRows, phases]);
  /** Hanya baris ITEM: dasar semua perhitungan (total, rekap, guardrail, addendum). */
  const items = useMemo(() => allRows.filter(isItemRow), [allRows]);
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
  const revisions = useMemo(
    () => (rab && header ? rab.rab_headers.filter((h) => h.project_id === header.project_id && h.rab_code === header.rab_code).sort((a, b) => b.revision_no - a.revision_no) : []),
    [rab, header]
  );
  const phaseNameById = useMemo(() => new Map(phases.map((p) => [p.id, p.name])), [phases]);
  const phaseName = (id: string | null) => (id && phaseNameById.get(id)) || 'Lain-lain';

  // Breadcrumbs membaca nama proyek lewat sessionStorage (lihat Breadcrumbs.tsx)
  useEffect(() => {
    if (!header) return;
    try {
      sessionStorage.setItem(`rab_project_of_${header.id}`, header.project_id);
    } catch {
      /* abaikan */
    }
  }, [header]);

  // RAB format lama (per tab fase) → satu lembar dengan judul Bagian per fase (sekali, hanya DRAFT aktif)
  const needsConvert = Boolean(header && !header.sheet_layout && header.is_active_revision && header.status === 'DRAFT' && snapshot);
  useEffect(() => {
    if (!needsConvert || !header) return;
    void run(() => ensureSheetLayout(activeUser, header.id, phases));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsConvert, header?.id]);

  if (!rab || !snapshot) {
    return <div className="rounded-card border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Memuat lembar kerja RAB…</div>;
  }
  if (!header || !totals) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-card border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm text-slate-700">RAB tidak ditemukan. Mungkin sudah dihapus atau belum tersinkron.</p>
        <Link href="/rab" className={btnSecondary}>
          <ArrowLeft /> Kembali ke daftar RAB
        </Link>
      </div>
    );
  }

  const locked = header.status === 'LOCKED';
  const archived = !header.is_active_revision;
  const readOnly = locked || archived || needsConvert;
  const unlinked = items.filter((i) => !i.progress_master_id && i.work_name.trim()).length;

  const exportDoc = (kind: 'pdf' | 'xlsx') => {
    try {
      const doc = buildClientOffer({ header, project, phases, items, totals, ownerName: activeUser?.full_name || 'Owner', sheetRows });
      if (kind === 'pdf') printClientOffer(doc);
      else exportClientOfferXlsx(doc);
      notify(kind === 'pdf' ? 'Penawaran klien siap. Pilih "Save as PDF" di jendela cetak.' : 'File Excel penawaran klien diunduh.', 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const newRevision = async () => {
    const id = await run(() => saveAsNewRevision(activeUser, header.id), 'Revisi baru dibuat. Revisi lama disimpan sebagai arsip.');
    if (id) router.push(`/rab/${id}`);
  };

  const go = (p: Page) => {
    setPage(p);
    setMenuOpen(false);
  };
  const MenuItem = ({ icon, label, active, onClick, hint }: { icon: React.ReactNode; label: string; active?: boolean; onClick: () => void; hint?: string }) => (
    <button
      type="button"
      role="menuitem"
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
  const MenuHead = ({ children }: { children: React.ReactNode }) => <div className="px-3 pb-1 pt-2.5 text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">{children}</div>;

  return (
    <div className="flex flex-col gap-4">
      {/* Kepala lembar kerja */}
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-lg font-bold text-slate-900 md:text-xl">{project?.project_name || 'Proyek tidak ditemukan'}</h1>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${locked ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                {locked ? 'LOCKED' : 'DRAFT'}
              </span>
              {archived && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">Arsip</span>}
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {header.rab_code}
              {project?.land_area_m2 ? ` · Luas ${project.land_area_m2.toLocaleString('id-ID')} m²` : ''}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SaveIndicator state={saveState} at={lastSavedAt} />
            <select
              className={`${selectCls} w-auto min-w-[10rem]`}
              aria-label="Pilih revisi"
              value={header.id}
              onChange={(e) => router.push(`/rab/${e.target.value}`)}
            >
              {revisions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.revision_label || `Revisi ${r.revision_no - 1}`}
                  {r.is_active_revision ? ' (aktif)' : ' (arsip)'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-sm md:max-w-2xl">
          <div className="rounded-control border border-sky-200 bg-sky-50 p-2">
            <div className="text-xs font-semibold text-sky-700">Harga Klien (RAB)</div>
            <div className="font-bold tabular-nums text-slate-900">{rp(totals.grandTotal)}</div>
          </div>
          <div className="rounded-control border border-violet-200 bg-violet-50 p-2">
            <div className="text-xs font-semibold text-violet-700">Modal (RAP)</div>
            <div className="font-bold tabular-nums text-slate-900">{rp(totals.totalRap)}</div>
          </div>
          <div className={`rounded-control border p-2 ${totals.netProfit >= 0 ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
            <div className={`text-xs font-semibold ${totals.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>Profit Bersih</div>
            <div className="font-bold tabular-nums text-slate-900">{rp(totals.netProfit)}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap">
          {!archived && (
            <button type="button" className={btnSecondary} onClick={() => void newRevision()}>
              <CopyPlus /> <span className="truncate">Simpan Revisi Baru</span>
            </button>
          )}
          {!readOnly && (
            <button type="button" className={btnPrimary} onClick={() => setPreLock(runPreLockCheck(header, phases, items, breakdowns))}>
              <Lock /> <span className="truncate">Kunci RAB</span>
            </button>
          )}
          <div className="relative col-span-2 md:col-span-1">
            <button type="button" className={`${btnSecondary} w-full`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
              <Menu /> <span className="truncate">Menu · {page === 'LEMBAR' ? (view === 'RAB' ? 'Penawaran Klien' : 'Modal Internal') : PAGE_LABEL[page]}</span>
            </button>
            {menuOpen && (
              <>
                <button type="button" aria-label="Tutup menu" className="fixed inset-0 z-30 cursor-default" onClick={() => setMenuOpen(false)} />
                <div role="menu" className="absolute left-0 top-12 z-40 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-card border border-slate-200 bg-white pb-1 shadow-lg md:left-auto md:right-0">
                  <MenuHead>Tampilan lembar</MenuHead>
                  <MenuItem icon={<Table2 />} label="Penawaran Klien (RAB)" hint="Harga jual ke klien" active={page === 'LEMBAR' && view === 'RAB'} onClick={() => { setView('RAB'); go('LEMBAR'); }} />
                  <MenuItem icon={<Wallet />} label="Modal Internal (RAP)" hint="Harga modal, margin, rincian & saran" active={page === 'LEMBAR' && view === 'RAP'} onClick={() => { setView('RAP'); go('LEMBAR'); }} />
                  <MenuItem icon={<Workflow />} label="Tampilkan kolom Fase" hint={unlinked ? `${unlinked} baris belum terhubung ke fase` : 'Fase Gudangku ditebak otomatis'} active={showPhase} onClick={() => { setShowPhase((v) => !v); go('LEMBAR'); }} />
                  <MenuHead>Halaman</MenuHead>
                  <MenuItem icon={<Ruler />} label={PAGE_LABEL.RUANGAN} hint={header.site?.rooms.length ? `${header.site.rooms.length} ruangan · volume ⚡ otomatis` : 'P×L×T untuk volume otomatis'} active={page === 'RUANGAN'} onClick={() => go('RUANGAN')} />
                  <MenuItem icon={<ShoppingCart />} label={PAGE_LABEL.BELANJA} hint="Material per fase, beli duluan" active={page === 'BELANJA'} onClick={() => go('BELANJA')} />
                  <MenuItem icon={<Handshake />} label={PAGE_LABEL.REKAP} hint={rp(totals.grandTotal)} active={page === 'REKAP'} onClick={() => go('REKAP')} />
                  <MenuItem icon={<ShieldCheck />} label={PAGE_LABEL.BUDGET} hint="Beta" active={page === 'BUDGET'} onClick={() => go('BUDGET')} />
                  <MenuItem icon={<ReceiptText />} label={PAGE_LABEL.ADDENDUM} hint={locked ? 'aktif' : 'setelah Lock'} active={page === 'ADDENDUM'} onClick={() => go('ADDENDUM')} />
                  {!readOnly && (
                    <>
                      <MenuHead>Alat</MenuHead>
                      <MenuItem icon={<Percent />} label="Alat Harga" hint="Auto-Markup % & Bulatkan Harga" active={showTools} onClick={() => { setShowTools((v) => !v); go('LEMBAR'); }} />
                      <MenuItem icon={<ClipboardList />} label="Co-Pilot Checklist" hint="Task standar Gudangku yang belum dianggarkan" onClick={() => { setCopilotPhase(phases[0]?.id || null); setMenuOpen(false); }} />
                    </>
                  )}
                  <MenuHead>Ekspor penawaran</MenuHead>
                  <MenuItem icon={<FileDown />} label="Penawaran PDF" onClick={() => { setMenuOpen(false); exportDoc('pdf'); }} />
                  <MenuItem icon={<FileSpreadsheet />} label="Penawaran Excel" onClick={() => { setMenuOpen(false); exportDoc('xlsx'); }} />
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {archived && (
        <div className="flex items-start gap-2 rounded-card border border-slate-300 bg-slate-50 p-3 text-sm text-slate-700">
          <Archive className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Ini revisi arsip (hanya baca). Pilih revisi aktif di daftar revisi untuk mengedit.
          </span>
        </div>
      )}
      {locked && !archived && (
        <div className="flex items-start gap-2 rounded-card border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            RAB sudah dikunci sebagai kontrak. Perubahan pekerjaan dicatat lewat menu <b>Addendum (CCO)</b>.
          </span>
        </div>
      )}

      {page === 'LEMBAR' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              {view === 'RAB' ? <FilePenLine className="h-4 w-4" /> : <Wallet className="h-4 w-4 text-violet-700" />}
              {view === 'RAB' ? 'Rencana Anggaran Biaya' : 'Modal Internal (RAP)'}
              <span className="text-sm font-normal text-slate-500">· {items.length} item</span>
            </h2>
            {view === 'RAP' && (
              <button type="button" className="text-xs font-semibold text-slate-600 underline" onClick={() => setView('RAB')}>
                Kembali ke tampilan Penawaran Klien
              </button>
            )}
          </div>
          {needsConvert && (
            <p className="rounded-card border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Menyusun ulang RAB lama menjadi satu lembar (judul Bagian = nama fase)…</p>
          )}
          {showTools && !readOnly && <PhaseToolsBar header={header} phaseId={null} phaseName="seluruh RAB" allItems={items} allOnly />}
          <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1fr)_300px]">
            <SheetTable
              header={header}
              rows={sheetRows}
              totals={totals}
              breakdowns={breakdowns}
              masters={rab.rab_work_masters}
              rules={rab.rab_companion_rules}
              phases={phases}
              guessCtx={guessCtx}
              view={view}
              showPhase={showPhase}
              readOnly={readOnly}
            />
            <div className="flex flex-col gap-3">
              <RecapCard header={header} totals={totals} readOnly={readOnly} compact />
            </div>
          </div>
        </div>
      )}

      {page === 'RUANGAN' && <RoomsPanel header={header} rows={sheetRows} readOnly={readOnly} projectName={project?.project_name} />}

      {page === 'BELANJA' && <ShoppingPanel header={header} items={sheetRows} breakdowns={breakdowns} />}

      {page === 'REKAP' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <RecapCard header={header} totals={totals} readOnly={readOnly} />
          <NegotiationPanel header={header} items={items} totals={totals} phaseName={phaseName} readOnly={readOnly} />
        </div>
      )}

      {page === 'BUDGET' && <GuardrailPanel header={header} phases={phases} items={items} breakdowns={breakdowns} />}

      {page === 'ADDENDUM' &&
        (locked ? (
          <AddendumPanel header={header} workItems={items} phases={phases} totals={totals} />
        ) : (
          <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            Addendum (CCO) tersedia setelah RAB dikunci. Selama masih DRAFT, ubah langsung di lembar RAB.
          </p>
        ))}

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

      {preLock && (
        <PreLockDialog
          issues={preLock}
          onGoTo={() => go('LEMBAR')}
          onClose={() => setPreLock(null)}
          onConfirm={async (skippedPhaseIds) => {
            setPreLock(null);
            await run(() => lockRab(activeUser, header.id, { skippedPhaseIds, phaseNameById }), 'RAB dikunci. Harga tersimpan ke Pustaka Harga Proses Kerja.');
          }}
        />
      )}
    </div>
  );
}
