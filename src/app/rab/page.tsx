'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, ArrowRight, ArrowUpDown, Calculator, FilePlus2, FileSpreadsheet, Library, Lightbulb, Search, TrendingDown, TrendingUp, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { computeTotals, normalizeWorkName } from '@/lib/rab/rabCalc';
import { isItemRow } from '@/lib/rab/rabSheet';
import { NewRabModal } from '@/components/rab/NewRabModal';
import { ImportExcelModal } from '@/components/rab/ImportExcelModal';
import { CompanionRulesModal } from '@/components/rab/CompanionRulesModal';
import { StatTile, btnPrimary, btnSecondary, pct, rp } from '@/components/rab/RabUi';
import type { ProjectRecord } from '@/types/database';
import type { RabHeader } from '@/types/rab';

type RabStatusLabel = 'Belum Ada RAB' | 'Draft' | 'Locked' | 'Ada Addendum';

interface Row {
  project: ProjectRecord;
  header: RabHeader | null;
  status: RabStatusLabel;
  grandTotal: number;
  totalRap: number;
  profit: number;
  profitPct: number;
  perM2: number | null;
  addendumNet: number;
  itemCount: number;
}

type SortKey = 'STATUS' | 'NAMA_AZ' | 'NAMA_ZA' | 'TERBARU' | 'RAB_BESAR' | 'RAB_KECIL' | 'PROFIT' | 'MULAI';
const SORT_LABEL: Record<SortKey, string> = {
  STATUS: 'Status proyek (berjalan dulu)',
  NAMA_AZ: 'Nama proyek A–Z',
  NAMA_ZA: 'Nama proyek Z–A',
  TERBARU: 'RAB terakhir diubah',
  RAB_BESAR: 'Total RAB terbesar',
  RAB_KECIL: 'Total RAB terkecil',
  PROFIT: 'Profit tertinggi',
  MULAI: 'Tanggal mulai terbaru',
};

const STATUS_CLS: Record<RabStatusLabel, string> = {
  'Belum Ada RAB': 'bg-slate-100 text-slate-700',
  Draft: 'bg-amber-50 text-amber-700',
  Locked: 'bg-emerald-50 text-emerald-700',
  'Ada Addendum': 'bg-blue-50 text-blue-700',
};

function RabHome() {
  const { snapshot } = useAppData();
  const { rab } = useRabData();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const aksi = params.get('aksi');
  const presetProject = params.get('proyek');
  const closeModal = () => router.replace(pathname);
  const [filter, setFilter] = useState<'SEMUA' | RabStatusLabel>('SEMUA');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('STATUS');

  const rows: Row[] = useMemo(() => {
    if (!snapshot || !rab) return [];
    return snapshot.projects.map((project) => {
      const header = rab.rab_headers.find((h) => h.project_id === project.project_id && h.is_active_revision) || null;
      if (!header) {
        return { project, header, status: 'Belum Ada RAB' as const, grandTotal: 0, totalRap: 0, profit: 0, profitPct: 0, perM2: null, addendumNet: 0, itemCount: 0 };
      }
      const items = rab.rab_work_items.filter((i) => i.rab_id === header.id && isItemRow(i));
      const t = computeTotals(header, items);
      const adds = rab.rab_addendums.filter((a) => a.rab_id === header.id);
      const addendumNet = rab.rab_addendum_items
        .filter((ai) => adds.some((a) => a.id === ai.addendum_id && a.status === 'APPROVED'))
        .reduce((s, ai) => s + Number(ai.volume_delta) * Number(ai.unit_price_rab), 0);
      const status: RabStatusLabel = header.status === 'LOCKED' ? (adds.length > 0 ? 'Ada Addendum' : 'Locked') : 'Draft';
      return {
        project,
        header,
        status,
        grandTotal: t.grandTotal,
        totalRap: t.totalRap,
        profit: t.netProfit,
        profitPct: t.netProfitPct,
        perM2: project.land_area_m2 && t.subtotalRabNet > 0 ? t.subtotalRabNet / Number(project.land_area_m2) : null,
        addendumNet,
        itemCount: items.length,
      };
    });
  }, [snapshot, rab]);

  const withM2 = rows.filter((r) => r.perM2 !== null);
  const avgOf = (r: Row) => {
    const others = withM2.filter((x) => x.project.project_id !== r.project.project_id);
    return others.length ? others.reduce((s, x) => s + (x.perM2 || 0), 0) / others.length : null;
  };

  const q = normalizeWorkName(query);
  const qTokens = q ? q.split(' ') : [];
  const matches = (r: Row) => {
    if (!qTokens.length) return true;
    const hay = normalizeWorkName(
      [r.project.project_name, r.project.owner_name, r.project.address, r.header?.rab_code || '', r.header?.revision_label || '', r.status].join(' ')
    );
    return qTokens.every((t) => hay.includes(t));
  };
  const byName = (a: Row, b: Row) => a.project.project_name.localeCompare(b.project.project_name, 'id');
  const rank = (s: string) => (s === 'BERJALAN' ? 0 : s === 'TERJADWAL' ? 1 : 2);
  const sorters: Record<SortKey, (a: Row, b: Row) => number> = {
    STATUS: (a, b) => rank(a.project.status) - rank(b.project.status) || byName(a, b),
    NAMA_AZ: byName,
    NAMA_ZA: (a, b) => byName(b, a),
    TERBARU: (a, b) => (b.header?.updated_at || '').localeCompare(a.header?.updated_at || '') || byName(a, b),
    RAB_BESAR: (a, b) => b.grandTotal - a.grandTotal || byName(a, b),
    RAB_KECIL: (a, b) => (a.header ? 0 : 1) - (b.header ? 0 : 1) || a.grandTotal - b.grandTotal || byName(a, b),
    PROFIT: (a, b) => b.profit - a.profit || byName(a, b),
    MULAI: (a, b) => (b.project.start_date || '').localeCompare(a.project.start_date || '') || byName(a, b),
  };
  const shown = rows.filter((r) => (filter === 'SEMUA' || r.status === filter) && matches(r)).sort(sorters[sortBy]);

  const withRab = rows.filter((r) => r.header);
  const kpi = {
    total: withRab.reduce((s, r) => s + r.grandTotal, 0),
    rap: withRab.reduce((s, r) => s + r.totalRap, 0),
    profit: withRab.reduce((s, r) => s + r.profit, 0),
    draft: rows.filter((r) => r.status === 'Draft').length,
    locked: rows.filter((r) => r.status === 'Locked' || r.status === 'Ada Addendum').length,
    none: rows.filter((r) => r.status === 'Belum Ada RAB').length,
  };
  const masters = rab?.rab_work_masters.length || 0;

  if (!snapshot || !rab) {
    return <div className="rounded-card border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Memuat data RaB.Ku…</div>;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header & branding RaB.Ku */}
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-card bg-primary text-primary-fg shadow-sm">
            <Calculator className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">RaB.Ku</h1>
            <p className="text-sm text-slate-500">Rencana Anggaran Biaya · Penawaran Klien (RAB) & Modal Internal (RAP)</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 md:flex">
          <button type="button" className={btnPrimary} onClick={() => router.replace(`${pathname}?aksi=baru`)}>
            <FilePlus2 /> Buat RAB Baru
          </button>
          <button type="button" className={btnSecondary} onClick={() => router.replace(`${pathname}?aksi=impor`)}>
            <FileSpreadsheet /> Impor Excel RAB Lama
          </button>
          <button type="button" className={btnSecondary} onClick={() => router.replace(`${pathname}?aksi=aturan`)}>
            <Lightbulb /> Aturan Saran Item
          </button>
        </div>
      </section>

      {/* KPI */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label="Total RAB (Klien)" value={rp(kpi.total)} hint={`${withRab.length} proyek ber-RAB`} tone="rab" />
        <StatTile label="Total RAP (Modal + Contingency)" value={rp(kpi.rap)} hint="Internal, tidak tampil ke klien" tone="rap" />
        <StatTile label="Estimasi Profit Bersih" value={rp(kpi.profit)} hint={kpi.total > 0 ? pct((kpi.profit / kpi.total) * 100) + ' dari RAB' : '-'} tone={kpi.profit >= 0 ? 'ok' : 'bad'} />
        <StatTile label="Status RAB" value={`${kpi.locked} Locked · ${kpi.draft} Draft`} hint={`${kpi.none} proyek belum ada RAB`} />
        <StatTile
          label="Pustaka Harga"
          value={`${masters} harga`}
          hint={
            <button type="button" className="font-semibold text-slate-700 underline" onClick={() => router.replace(`${pathname}?aksi=impor`)}>
              {rab.rab_historical_imports.length} file impor
            </button>
          }
        />
      </section>

      {/* Cari & urutkan */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <label className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari proyek, klien, alamat, atau kode RAB…"
            aria-label="Cari proyek"
            className="h-11 w-full rounded-control border-[1.5px] border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
          />
          {query && (
            <button type="button" aria-label="Hapus pencarian" onClick={() => setQuery('')} className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          )}
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <ArrowUpDown className="h-4 w-4 shrink-0" />
          <span className="sr-only md:not-sr-only">Urutkan</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Urutkan proyek"
            className="h-11 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-primary focus:outline-none md:w-64"
          >
            {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
              <option key={k} value={k}>
                {SORT_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Filter status */}
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
        {(['SEMUA', 'Belum Ada RAB', 'Draft', 'Locked', 'Ada Addendum'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold ${
              filter === f ? 'border-transparent bg-brand text-brand-fg' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {f === 'SEMUA' ? 'Semua Proyek' : f}
          </button>
        ))}
      </div>

      {/* Tabel laptop */}
      <section className="hidden overflow-x-auto rounded-card border border-slate-200 bg-white shadow-sm lg:block">
        <table className="w-full text-sm">
          <thead className="text-xs font-semibold text-slate-600">
            <tr className="border-b border-slate-200 bg-slate-50">
              <th className="px-3 py-2.5 text-left">Proyek</th>
              <th className="px-3 py-2.5 text-left">Status RAB</th>
              <th className="bg-sky-50 px-3 py-2.5 text-right text-sky-700">Total RAB (Klien)</th>
              <th className="bg-violet-50 px-3 py-2.5 text-right text-violet-700">Total RAP (Modal + Contingency)</th>
              <th className="px-3 py-2.5 text-right">Estimasi Profit Bersih</th>
              <th className="px-3 py-2.5 text-right">Biaya / m²</th>
              <th className="px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <ProjectRowDesktop key={r.project.project_id} r={r} avg={avgOf(r)} />
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-500">
                  {query ? `Tidak ada proyek yang cocok dengan "${query}".` : 'Tidak ada proyek pada filter ini.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {/* Kartu HP / tablet (Mobile Monitor) */}
      <section className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
        {shown.length === 0 && (
          <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500 md:col-span-2">
            {query ? `Tidak ada proyek yang cocok dengan "${query}".` : 'Tidak ada proyek pada filter ini.'}
          </p>
        )}
        {shown.map((r) => (
          <ProjectCardMobile key={r.project.project_id} r={r} avg={avgOf(r)} />
        ))}
      </section>

      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <Library className="h-3.5 w-3.5" /> Biaya / m² = Subtotal RAB (sebelum Fee & PPN) ÷ luas tanah, dibandingkan dengan rata-rata proyek lain sebagai deteksi dini pekerjaan yang terlewat.
      </p>

      {aksi === 'baru' && <NewRabModal onClose={closeModal} presetProjectId={presetProject} />}
      {aksi === 'impor' && <ImportExcelModal onClose={closeModal} />}
      {aksi === 'aturan' && <CompanionRulesModal onClose={closeModal} />}
    </div>
  );
}

function M2Indicator({ perM2, avg }: { perM2: number | null; avg: number | null }) {
  if (perM2 === null) return <span className="text-xs text-slate-400">Luas tanah / RAB kosong</span>;
  if (avg === null) return <span className="tabular-nums">{rp(perM2)}</span>;
  const ratio = perM2 / avg;
  const low = ratio < 0.8;
  const high = ratio > 1.25;
  return (
    <span className="inline-flex flex-col items-end">
      <span className="tabular-nums font-semibold text-slate-900">{rp(perM2)}</span>
      <span className={`inline-flex items-center gap-1 text-xs ${low ? 'font-semibold text-red-700' : high ? 'text-amber-700' : 'text-slate-500'}`}>
        {low ? <TrendingDown className="h-3 w-3" /> : high ? <TrendingUp className="h-3 w-3" /> : null}
        {pct((ratio - 1) * 100, 0)} vs rata-rata {rp(avg)}
      </span>
      {low && (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
          <AlertTriangle className="h-3 w-3" /> Cek pekerjaan terlewat
        </span>
      )}
    </span>
  );
}

function ProjectAction({ r }: { r: Row }) {
  if (r.header) {
    return (
      <Link
        href={`/rab/${r.header.id}`}
        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-control bg-brand px-3 text-xs font-semibold text-brand-fg hover:bg-brand/90"
      >
        Buka RAB <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    );
  }
  if (r.project.status === 'SELESAI') return <span className="text-xs text-slate-400">Proyek selesai</span>;
  return (
    <Link
      href={`/rab?aksi=baru&proyek=${encodeURIComponent(r.project.project_id)}`}
      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-control bg-primary px-3 text-xs font-semibold text-primary-fg hover:bg-primary-hover"
    >
      <FilePlus2 className="h-3.5 w-3.5" /> Buat RAB
    </Link>
  );
}

function ProjectRowDesktop({ r, avg }: { r: Row; avg: number | null }) {
  return (
    <tr className="border-b border-slate-100 align-top last:border-0 hover:bg-slate-50">
      <td className="px-3 py-3">
        <div className="font-semibold text-slate-900">{r.project.project_name}</div>
        <div className="text-xs text-slate-500">
          {r.project.owner_name || '-'} · {r.project.status === 'BERJALAN' ? 'Berjalan' : r.project.status === 'TERJADWAL' ? 'Terjadwal' : 'Selesai'}
          {r.project.land_area_m2 ? ` · ${r.project.land_area_m2} m²` : ''}
        </div>
        {r.header && <div className="mt-0.5 text-xs text-slate-400">{r.header.rab_code} · {r.header.revision_label || `Revisi ${r.header.revision_no}`} · {r.itemCount} baris</div>}
      </td>
      <td className="px-3 py-3">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLS[r.status]}`}>{r.status}</span>
      </td>
      <td className="bg-sky-50 px-3 py-3 text-right tabular-nums font-semibold text-slate-900">
        {r.header ? rp(r.grandTotal) : '-'}
        {r.addendumNet !== 0 && <div className="text-xs font-medium text-blue-700">Addendum {r.addendumNet > 0 ? '+' : ''}{rp(r.addendumNet)}</div>}
      </td>
      <td className="bg-violet-50 px-3 py-3 text-right tabular-nums text-slate-900">{r.header ? rp(r.totalRap) : '-'}</td>
      <td className={`px-3 py-3 text-right tabular-nums font-semibold ${r.profit < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
        {r.header ? (
          <>
            {rp(r.profit)}
            <div className="text-xs font-medium">{pct(r.profitPct)}</div>
          </>
        ) : (
          '-'
        )}
      </td>
      <td className="px-3 py-3 text-right">
        <M2Indicator perM2={r.perM2} avg={avg} />
      </td>
      <td className="px-3 py-3 text-right">
        <ProjectAction r={r} />
      </td>
    </tr>
  );
}

function ProjectCardMobile({ r, avg }: { r: Row; avg: number | null }) {
  return (
    <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-base font-bold text-slate-900">{r.project.project_name}</div>
          <div className="truncate text-xs text-slate-500">
            {r.project.owner_name || '-'}
            {r.project.land_area_m2 ? ` · ${r.project.land_area_m2} m²` : ''}
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLS[r.status]}`}>{r.status}</span>
      </div>
      {r.header && (
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-control bg-sky-50 p-2">
            <div className="text-xs font-semibold text-sky-700">RAB (Klien)</div>
            <div className="truncate font-bold tabular-nums text-slate-900">{rp(r.grandTotal)}</div>
          </div>
          <div className="rounded-control bg-violet-50 p-2">
            <div className="text-xs font-semibold text-violet-700">RAP (Modal)</div>
            <div className="truncate font-bold tabular-nums text-slate-900">{rp(r.totalRap)}</div>
          </div>
          <div className="col-span-2 flex items-center justify-between rounded-control bg-slate-50 p-2">
            <span className="text-xs font-semibold text-slate-600">Profit Bersih</span>
            <span className={`font-bold tabular-nums ${r.profit < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
              {rp(r.profit)} · {pct(r.profitPct)}
            </span>
          </div>
          <div className="col-span-2 flex items-start justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-600">Biaya / m²</span>
            <M2Indicator perM2={r.perM2} avg={avg} />
          </div>
        </div>
      )}
      <div className="[&>*]:w-full">
        <ProjectAction r={r} />
      </div>
    </div>
  );
}

export default function RabHomePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Memuat RaB.Ku…</div>}>
      <RabHome />
    </Suspense>
  );
}
