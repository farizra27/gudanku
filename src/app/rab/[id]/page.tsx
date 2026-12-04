'use client';

/**
 * RaB.Ku — Lembar Kerja RAB (/rab/[id]).
 * Tab per fase (dengan subtotal RAB/RAP), Rekap & Negosiasi, Kontrol Budget (GUARDRAIL-V1), Addendum (CCO).
 * Data Gudangku hanya dibaca dari snapshot; semua tulis lewat rabStore (tabel rab_* saja).
 */
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Archive, ArrowLeft, CopyPlus, FileDown, FileSpreadsheet, Lock, ShieldCheck } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { computeTotals, runPreLockCheck, type PreLockIssue } from '@/lib/rab/rabCalc';
import { lockRab, saveAsNewRevision } from '@/lib/rab/rabStore';
import { getPhases, getProject } from '@/lib/rab/gudangkuRead';
import { buildClientOffer, exportClientOfferXlsx, printClientOffer } from '@/lib/rab/clientOffer';
import { WorkItemsTable } from '@/components/rab/WorkItemsTable';
import { PhaseToolsBar } from '@/components/rab/PhaseToolsBar';
import { CopilotPanel } from '@/components/rab/CopilotPanel';
import { RecapCard } from '@/components/rab/RecapCard';
import { NegotiationPanel } from '@/components/rab/NegotiationPanel';
import { GuardrailPanel } from '@/components/rab/GuardrailPanel';
import { AddendumPanel } from '@/components/rab/AddendumPanel';
import { PreLockDialog } from '@/components/rab/PreLockDialog';
import { SaveIndicator, btnBrand, btnPrimary, btnSecondary, rp, selectCls } from '@/components/rab/RabUi';

const OTHER = '__lain';
const T_REKAP = '__rekap';
const T_BUDGET = '__budget';
const T_ADD = '__addendum';

export default function RabWorksheetPage() {
  const params = useParams<{ id: string }>();
  const rabId = String(params?.id || '');
  const router = useRouter();
  const { snapshot, activeUser, notify } = useAppData();
  const { rab, saveState, lastSavedAt, run } = useRabData();
  const [tab, setTab] = useState<string>('');
  const [preLock, setPreLock] = useState<PreLockIssue[] | null>(null);

  const header = useMemo(() => rab?.rab_headers.find((h) => h.id === rabId) || null, [rab, rabId]);
  const project = useMemo(() => (snapshot && header ? getProject(snapshot, header.project_id) : undefined), [snapshot, header]);
  const phases = useMemo(() => (snapshot ? getPhases(snapshot) : []), [snapshot]);
  const items = useMemo(() => (rab ? rab.rab_work_items.filter((i) => i.rab_id === rabId) : []), [rab, rabId]);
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

  useEffect(() => {
    if (!tab && phases.length) setTab(phases[0].id);
  }, [tab, phases]);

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
  const readOnly = locked || archived;
  const otherItems = items.filter((i) => !i.progress_master_id);
  const activeTab = tab || phases[0]?.id || OTHER;
  const isPhaseTab = activeTab !== T_REKAP && activeTab !== T_BUDGET && activeTab !== T_ADD;
  const curPhaseId = activeTab === OTHER ? null : activeTab;
  const curItems = isPhaseTab ? items.filter((i) => (i.progress_master_id || null) === curPhaseId) : [];

  const exportDoc = (kind: 'pdf' | 'xlsx') => {
    try {
      const doc = buildClientOffer({ header, project, phases, items, totals, ownerName: activeUser?.full_name || 'Owner' });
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

  const tabBtn = (key: string, label: React.ReactNode, sub?: React.ReactNode) => (
    <button
      key={key}
      type="button"
      role="tab"
      aria-selected={activeTab === key}
      onClick={() => setTab(key)}
      className={`flex min-h-[44px] shrink-0 flex-col items-start justify-center rounded-control border px-3 py-1.5 text-left ${
        activeTab === key ? 'border-transparent bg-primary text-primary-fg shadow-sm' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
      }`}
    >
      <span className="text-sm font-semibold">{label}</span>
      {sub && <span className={`text-[0.6875rem] tabular-nums ${activeTab === key ? 'opacity-90' : 'text-slate-500'}`}>{sub}</span>}
    </button>
  );

  const phaseSub = (pid: string) => {
    const t = totals.perPhase.get(pid);
    if (!t || t.count === 0) return 'kosong';
    return `${rp(t.rab)}`;
  };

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
          <button type="button" className={btnBrand} onClick={() => exportDoc('pdf')}>
            <FileDown /> <span className="truncate">Penawaran PDF</span>
          </button>
          <button type="button" className={btnSecondary} onClick={() => exportDoc('xlsx')}>
            <FileSpreadsheet /> <span className="truncate">Penawaran Excel</span>
          </button>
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
            RAB sudah dikunci sebagai kontrak. Perubahan pekerjaan dicatat lewat tab <b>Addendum (CCO)</b>.
          </span>
        </div>
      )}

      {/* Tab fase + tab rekap */}
      <nav role="tablist" aria-label="Fase pekerjaan" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {phases.map((p) => tabBtn(p.id, p.name, phaseSub(p.id)))}
        {tabBtn(OTHER, 'Lain-lain', otherItems.length ? phaseSub('') : 'kosong')}
        {tabBtn(T_REKAP, 'Rekap & Negosiasi', rp(totals.grandTotal))}
        {tabBtn(
          T_BUDGET,
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-4 w-4" /> Kontrol Budget
          </span>,
          'Beta'
        )}
        {tabBtn(T_ADD, 'Addendum (CCO)', locked ? 'aktif' : 'setelah Lock')}
      </nav>

      {isPhaseTab && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              {phaseName(curPhaseId)}{' '}
              <span className="text-sm font-normal text-slate-500">
                · RAB <span className="tabular-nums text-sky-700">{rp(totals.perPhase.get(curPhaseId || '')?.rab || 0)}</span> · RAP{' '}
                <span className="tabular-nums text-violet-700">{rp(totals.perPhase.get(curPhaseId || '')?.rap || 0)}</span>
              </span>
            </h2>
          </div>
          {!readOnly && <PhaseToolsBar header={header} phaseId={curPhaseId} phaseName={phaseName(curPhaseId)} allItems={items} />}
          <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1fr)_320px]">
            <WorkItemsTable
              header={header}
              phaseId={curPhaseId}
              items={curItems}
              breakdowns={breakdowns}
              totals={totals}
              masters={rab.rab_work_masters}
              rules={rab.rab_companion_rules}
              readOnly={readOnly}
            />
            <div className="flex flex-col gap-3">
              {curPhaseId && <CopilotPanel header={header} phaseId={curPhaseId} phaseItems={curItems} readOnly={readOnly} />}
              <RecapCard header={header} totals={totals} readOnly={readOnly} compact />
            </div>
          </div>
        </div>
      )}

      {activeTab === T_REKAP && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <RecapCard header={header} totals={totals} readOnly={readOnly} />
          <NegotiationPanel header={header} items={items} totals={totals} phaseName={phaseName} readOnly={readOnly} />
        </div>
      )}

      {activeTab === T_BUDGET && (
        <GuardrailPanel header={header} phases={phases} items={items} breakdowns={breakdowns} />
      )}

      {activeTab === T_ADD &&
        (locked ? (
          <AddendumPanel header={header} workItems={items} phases={phases} totals={totals} />
        ) : (
          <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            Addendum (CCO) tersedia setelah RAB dikunci. Selama masih DRAFT, ubah langsung di tab fase.
          </p>
        ))}

      {preLock && (
        <PreLockDialog
          issues={preLock}
          onGoTo={(pid) => setTab(pid || OTHER)}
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
