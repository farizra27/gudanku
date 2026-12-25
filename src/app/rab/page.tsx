'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, ArrowRight, ArrowUpDown, BadgeCheck, Calculator, FilePlus2, FileSpreadsheet, FolderPlus, Layers, Library, Lightbulb, Pencil, PencilRuler, Search, TrendingDown, TrendingUp, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { computeTotals, normalizeWorkName } from '@/lib/rab/rabCalc';
import { isItemRow } from '@/lib/rab/rabSheet';
import { NewRabModal } from '@/components/rab/NewRabModal';
import { ImportExcelModal } from '@/components/rab/ImportExcelModal';
import { CompanionRulesModal } from '@/components/rab/CompanionRulesModal';
import { StatTile, btnPrimary, btnSecondary, pct, rp } from '@/components/rab/RabUi';
import { isApproved, primaryVersion, projectVersions, rabDisplayName } from '@/lib/rab/rabVersions';
import { EditProjectModal } from '@/components/ProjectDetailModals';
import { ORIGIN_LABEL, projectOrigin } from '@/lib/projectShare';
import { useAccessVersion } from '@/lib/live/hooks';
import { levelOf } from '@/lib/live/access';
import { DistrictOptions } from '@/components/DistrictSelect';
import { districtOf, ownerCategories, ownerKey, storeysOf } from '@/lib/projectFacets';
import type { ProjectRecord } from '@/types/database';
import type { RabHeader } from '@/types/rab';

type RabStatusLabel = 'Belum Ada RAB' | 'Sedang Dikerjakan' | 'Disetujui' | 'Ada Addendum';

interface Row {
  project: ProjectRecord;
  header: RabHeader | null;
  status: RabStatusLabel;
  grandTotal: number;
  versionCount: number;
  perM2: number | null;
  addendumNet: number;
  itemCount: number;
  district: string | null;
  storeys: number;
}

/** Nilai filter untuk proyek yang lokasi / tingkatnya belum diketahui. */
const NO_VALUE = '-';
const facetCls = 'h-11 w-full min-w-0 rounded-control border-[1.5px] bg-white px-3 text-sm font-medium text-slate-900 focus:border-primary focus:outline-none';

type SortKey = 'STATUS' | 'NAMA_AZ' | 'NAMA_ZA' | 'TERBARU' | 'RAB_BESAR' | 'RAB_KECIL' | 'MULAI';
const SORT_LABEL: Record<SortKey, string> = {
  STATUS: 'Status proyek (berjalan dulu)',
  NAMA_AZ: 'Nama proyek A–Z',
  NAMA_ZA: 'Nama proyek Z–A',
  TERBARU: 'RAB terakhir diubah',
  RAB_BESAR: 'Total RAB terbesar',
  RAB_KECIL: 'Total RAB terkecil',
  MULAI: 'Tanggal mulai terbaru',
};

const STATUS_CLS: Record<RabStatusLabel, string> = {
  'Belum Ada RAB': 'bg-slate-100 text-slate-700',
  'Sedang Dikerjakan': 'bg-amber-50 text-amber-700',
  Disetujui: 'bg-emerald-50 text-emerald-700',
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
  const [owner, setOwner] = useState('');
  const [district, setDistrict] = useState('');
  const [storeys, setStoreys] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('STATUS');
  // QA 11 Des 2026: proyek dipakai bersama GudanKu; 'NEW' = buat proyek baru dari RaB.Ku
  const [projectModal, setProjectModal] = useState<ProjectRecord | 'NEW' | null>(null);

  const rows: Row[] = useMemo(() => {
    if (!snapshot || !rab) return [];
    return snapshot.projects.map((project) => {
      const district = districtOf(project);
      // QA 11 Des 2026: kartu berisi versi disetujui (beserta biaya) atau versi yang sedang dikerjakan
      const versions = projectVersions(rab.rab_headers, project.project_id);
      const { header } = primaryVersion(versions);
      const storeys = storeysOf(project, header?.site);
      if (!header) {
        return { project, header, district, storeys, status: 'Belum Ada RAB' as const, grandTotal: 0, versionCount: 0, perM2: null, addendumNet: 0, itemCount: 0 };
      }
      const items = rab.rab_work_items.filter((i) => i.rab_id === header.id && isItemRow(i));
      const t = computeTotals(header, items);
      const adds = rab.rab_addendums.filter((a) => a.rab_id === header.id);
      const addendumNet = rab.rab_addendum_items
        .filter((ai) => adds.some((a) => a.id === ai.addendum_id && a.status === 'APPROVED'))
        .reduce((s, ai) => s + Number(ai.volume_delta) * Number(ai.unit_price_rab), 0);
      const status: RabStatusLabel = isApproved(header) ? (adds.length > 0 ? 'Ada Addendum' : 'Disetujui') : 'Sedang Dikerjakan';
      return {
        project,
        header,
        district,
        storeys,
        status,
        grandTotal: t.grandTotal,
        versionCount: versions.length,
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
      [r.project.project_name, r.project.owner_name, r.project.address, r.district || '', r.header?.rab_code || '', r.header?.revision_label || '', r.status].join(' ')
    );
    return qTokens.every((t) => hay.includes(t));
  };
  const owners = useMemo(() => ownerCategories(snapshot?.projects || []), [snapshot]);
  const levels = [...new Set(rows.map((r) => r.storeys).filter(Boolean))].sort((a, b) => a - b);
  const inFacets = (r: Row) =>
    (!owner || ownerKey(r.project.owner_name) === owner) &&
    (!district || (r.district || NO_VALUE) === district) &&
    (!storeys || (r.storeys ? String(r.storeys) : NO_VALUE) === storeys);
  const anyFacet = Boolean(owner || district || storeys);
  const byName = (a: Row, b: Row) => a.project.project_name.localeCompare(b.project.project_name, 'id');
  const rank = (s: string) => (s === 'BERJALAN' ? 0 : s === 'TERJADWAL' ? 1 : 2);
  const sorters: Record<SortKey, (a: Row, b: Row) => number> = {
    STATUS: (a, b) => rank(a.project.status) - rank(b.project.status) || byName(a, b),
    NAMA_AZ: byName,
    NAMA_ZA: (a, b) => byName(b, a),
    TERBARU: (a, b) => (b.header?.updated_at || '').localeCompare(a.header?.updated_at || '') || byName(a, b),
    RAB_BESAR: (a, b) => b.grandTotal - a.grandTotal || byName(a, b),
    RAB_KECIL: (a, b) => (a.header ? 0 : 1) - (b.header ? 0 : 1) || a.grandTotal - b.grandTotal || byName(a, b),
    MULAI: (a, b) => (b.project.start_date || '').localeCompare(a.project.start_date || '') || byName(a, b),
  };
  const shown = rows.filter((r) => (filter === 'SEMUA' || r.status === filter) && matches(r) && inFacets(r)).sort(sorters[sortBy]);

  const withRab = rows.filter((r) => r.header);
  const kpi = {
    total: withRab.reduce((s, r) => s + r.grandTotal, 0),
    draft: rows.filter((r) => r.status === 'Sedang Dikerjakan').length,
    locked: rows.filter((r) => r.status === 'Disetujui' || r.status === 'Ada Addendum').length,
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
            <p className="text-sm text-slate-500">Rencana Anggaran Biaya proyek</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:flex lg:grid-cols-4">
          <button type="button" className={btnPrimary} onClick={() => router.replace(`${pathname}?aksi=baru`)}>
            <FilePlus2 /> Buat RAB Baru
          </button>
          <button type="button" data-testid="project-new" className={btnSecondary} onClick={() => setProjectModal('NEW')}>
            <FolderPlus /> Proyek Baru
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
      {/* QA 11 Des 2026: RAP & profit tidak ditampilkan */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile label="Total RAB (Klien)" value={rp(kpi.total)} hint={`${withRab.length} proyek ber-RAB`} tone="rab" />
        <StatTile label="Status RAB" value={`${kpi.locked} Disetujui · ${kpi.draft} Dikerjakan`} hint={`${kpi.none} proyek belum ada RAB`} />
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

      {/* Revisi 25 Des: filter Pemilik Rumah, Lokasi (kecamatan) & Tingkat Rumah */}
      <div data-testid="project-facets" className={`grid grid-cols-2 gap-2 ${anyFacet ? 'md:grid-cols-[repeat(3,minmax(0,1fr))_auto]' : 'md:grid-cols-3'}`}>
        <select aria-label="Filter Pemilik Rumah" value={owner} onChange={(e) => setOwner(e.target.value)} className={`${facetCls} col-span-2 md:col-span-1 ${owner ? 'border-primary' : 'border-slate-200'}`}>
          <option value="">Semua Pemilik Rumah</option>
          {owners.map((o) => (
            <option key={o.key} value={o.key}>{o.name} ({o.count})</option>
          ))}
        </select>
        <select aria-label="Filter Lokasi" value={district} onChange={(e) => setDistrict(e.target.value)} className={`${facetCls} ${district ? 'border-primary' : 'border-slate-200'}`}>
          <option value="">Semua Lokasi</option>
          <DistrictOptions />
          <option value={NO_VALUE}>Lokasi belum diisi</option>
        </select>
        <select aria-label="Filter Tingkat Rumah" value={storeys} onChange={(e) => setStoreys(e.target.value)} className={`${facetCls} ${storeys ? 'border-primary' : 'border-slate-200'}`}>
          <option value="">Semua Tingkat</option>
          {levels.map((n) => (
            <option key={n} value={n}>{n} lantai</option>
          ))}
          <option value={NO_VALUE}>Tingkat belum diketahui</option>
        </select>
        {anyFacet && (
          <button type="button" className={`${btnSecondary} col-span-2 md:col-span-1`} onClick={() => { setOwner(''); setDistrict(''); setStoreys(''); }}>
            <X /> Hapus filter
          </button>
        )}
      </div>

      {/* Filter status */}
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
        {(['SEMUA', 'Belum Ada RAB', 'Sedang Dikerjakan', 'Disetujui', 'Ada Addendum'] as const).map((f) => (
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

      {/* QA 11 Des 2026: semua resolusi memakai kartu; grid mengikuti lebar layar */}
      <section data-testid="rab-cards" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3">
        {shown.length === 0 && (
          <p className="col-span-full rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            {query ? `Tidak ada proyek yang cocok dengan "${query}".` : 'Tidak ada proyek pada filter ini.'}
          </p>
        )}
        {shown.map((r) => (
          <ProjectCard key={r.project.project_id} r={r} avg={avgOf(r)} onEdit={() => setProjectModal(r.project)} />
        ))}
      </section>

      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <Library className="h-3.5 w-3.5" /> Biaya / m² = Subtotal RAB (sebelum Fee & PPN) ÷ luas tanah, dibandingkan dengan rata-rata proyek lain sebagai deteksi dini pekerjaan yang terlewat.
      </p>

      {projectModal && (
        <EditProjectModal
          app="RABKU"
          open
          project={projectModal === 'NEW' ? null : projectModal}
          onClose={() => setProjectModal(null)}
          onDeleted={() => setProjectModal(null)}
          onCreated={() => setProjectModal(null)}
        />
      )}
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

function useLevel(r: Row) {
  const { activeUser, onlineMode } = useAppData();
  useAccessVersion();
  return onlineMode ? levelOf(r.project.project_id, activeUser?.role) : 3;
}

function ProjectAction({ r }: { r: Row }) {
  const level = useLevel(r);
  // Teks & ikon tetap; lebar minimal = muat teks+ikon, maksimal mengikuti lebar kartu
  const cls = 'inline-flex min-h-[44px] w-full min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-control px-4 text-sm font-semibold';
  if (level < 1) return null;
  if (level < 2 && !r.header) return <span className="text-xs text-slate-500">Akses Anda hanya lihat.</span>;
  if (r.header) {
    return (
      <Link href={`/rab/${r.header.id}`} data-testid="open-rab" className={`${cls} bg-brand text-brand-fg hover:bg-brand/90`}>
        Buka RAB <ArrowRight className="h-4 w-4 shrink-0" />
      </Link>
    );
  }
  if (r.project.status === 'SELESAI') return <span className="text-xs text-slate-400">Proyek selesai</span>;
  return (
    <Link href={`/rab?aksi=baru&proyek=${encodeURIComponent(r.project.project_id)}`} className={`${cls} bg-primary text-primary-fg hover:bg-primary-hover`}>
      <FilePlus2 className="h-4 w-4 shrink-0" /> Buat RAB
    </Link>
  );
}

function ProjectCard({ r, avg, onEdit }: { r: Row; avg: number | null; onEdit: () => void }) {
  const closed = useLevel(r) < 1;
  const origin = projectOrigin(r.project);
  const approved = r.status === 'Disetujui' || r.status === 'Ada Addendum';
  return (
    <div data-testid="rab-card" className="flex min-w-0 flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-base font-bold text-slate-900" title={r.project.project_name}>{r.project.project_name}</div>
          <div className="truncate text-xs text-slate-500">
            {r.project.owner_name || '-'} · {r.project.status === 'BERJALAN' ? 'Berjalan' : r.project.status === 'TERJADWAL' ? 'Terjadwal' : 'Selesai'}
            {r.project.land_area_m2 ? ` · ${r.project.land_area_m2} m²` : ''}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLS[r.status]}`}>{closed ? 'Tidak dibagikan' : r.status}</span>
          <button
            type="button"
            data-testid="project-edit"
            onClick={onEdit}
            aria-label={`Ubah proyek ${r.project.project_name}`}
            title="Ubah proyek"
            className="grid h-8 w-8 place-items-center rounded-control text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <Pencil className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="-mt-2 text-[11px] text-slate-500">{[r.district, r.storeys ? `${r.storeys} lantai` : '', `Dibuat di ${ORIGIN_LABEL[origin]}`].filter(Boolean).join(' · ')}</div>
      {r.header ? (
        <div className={`flex flex-col gap-1 rounded-control border p-3 ${approved ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
          <div className={`flex items-center gap-1.5 text-xs font-semibold ${approved ? 'text-emerald-700' : 'text-amber-700'}`}>
            {approved ? <BadgeCheck className="h-3.5 w-3.5 shrink-0" /> : <PencilRuler className="h-3.5 w-3.5 shrink-0" />}
            {approved ? 'RAB disetujui' : 'RAB sedang dikerjakan'}
          </div>
          <div className="truncate text-sm font-semibold text-slate-900" title={rabDisplayName(r.header, r.project)}>
            {rabDisplayName(r.header, r.project)}
          </div>
          <div className="text-lg font-bold tabular-nums text-slate-900">{rp(r.grandTotal)}</div>
          {r.addendumNet !== 0 && <div className="text-xs font-medium text-blue-700">Addendum {r.addendumNet > 0 ? '+' : ''}{rp(r.addendumNet)}</div>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
            <span>{r.itemCount} item</span>
            <span className="inline-flex items-center gap-1">
              <Layers className="h-3 w-3" /> {r.versionCount} versi
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-control border border-dashed border-slate-300 p-3 text-xs text-slate-500">{closed ? 'RAB proyek ini tidak dibagikan ke Anda.' : 'Belum ada RAB untuk proyek ini.'}</div>
      )}
      {r.header && (
        <div className="flex items-start justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-600">Biaya / m²</span>
          <M2Indicator perM2={r.perM2} avg={avg} />
        </div>
      )}
      <div className="mt-auto">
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
