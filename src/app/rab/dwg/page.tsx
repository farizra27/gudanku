'use client';

/** DWG Editor: daftar denah tiap proyek (versi utama RAB-nya), dengan tombol buka editor layar penuh dan unduh. */
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Download, FileDown, FileText, Layers, Maximize2, Search } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { useAccessVersion } from '@/lib/live/hooks';
import { levelOf } from '@/lib/live/access';
import { downloadPlanDxf, siteDimModes } from '@/lib/rab/planDxf';
import { useFinishAssets } from '@/lib/rab/rabAssets';
import { normalizeWorkName } from '@/lib/rab/rabCalc';
import { floorsOf } from '@/lib/rab/rabPlan';
import { buildingSummary, fmt } from '@/lib/rab/rabRooms';
import { buildingDims } from '@/lib/rab/rabStructure';
import { fmtDateDmy, primaryVersion, projectVersions, versionLabel } from '@/lib/rab/rabVersions';
import { PdfDownloadModal } from '@/components/rab/PdfDownloadModal';
import { PlanCompass, PlanThumb, savedPlanAngle } from '@/components/rab/PlanThumb';
import { WorkDrawingModal } from '@/components/rab/WorkDrawingModal';
import { btnSecondary } from '@/components/rab/RabUi';
import type { ProjectRecord } from '@/types/database';
import type { RabHeader, RabSiteModel } from '@/types/rab';

interface Row {
  project: ProjectRecord;
  header: RabHeader;
  site: RabSiteModel | null;
  versions: number;
}

export default function DwgListPage() {
  const { snapshot, activeUser, onlineMode } = useAppData();
  const { rab } = useRabData();
  const access = useAccessVersion();
  const [query, setQuery] = useState('');
  const [ask, setAsk] = useState<{ kind: 'pdf' | 'work'; row: Row } | null>(null);
  // Simbol pengganti dari Master Finishing harus termuat sebelum denah diekspor.
  useFinishAssets();

  const rows = useMemo<Row[]>(() => {
    if (!snapshot || !rab) return [];
    return snapshot.projects
      .flatMap((project): Row[] => {
        if (onlineMode && levelOf(project.project_id, activeUser?.role) < 1) return [];
        const versions = projectVersions(rab.rab_headers, project.project_id);
        const { header } = primaryVersion(versions);
        return header ? [{ project, header, site: header.site?.rooms.length ? header.site : null, versions: versions.length }] : [];
      })
      .sort((a, b) => Number(!!b.site) - Number(!!a.site) || (b.header.updated_at || '').localeCompare(a.header.updated_at || ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, rab, onlineMode, activeUser?.role, access]);

  if (!snapshot || !rab) return <div className="rounded-card border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Memuat denah…</div>;
  const words = normalizeWorkName(query).split(' ').filter(Boolean);
  const shown = rows.filter((r) => {
    const hay = normalizeWorkName([r.project.project_name, r.project.owner_name, r.project.address, r.header.rab_code].join(' '));
    return words.every((w) => hay.includes(w));
  });

  return (
    <div className="flex flex-col gap-4" data-testid="dwg-list">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">DWG Editor</h1>
          <p className="text-sm text-slate-500">
            {rows.filter((r) => r.site).length} denah dari {rows.length} proyek
          </p>
        </div>
        <label className="relative md:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari proyek, pemilik, atau alamat…"
            aria-label="Cari denah"
            className="h-11 w-full rounded-control border-[1.5px] border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
          />
        </label>
      </div>
      {!shown.length && (
        <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
          {query ? `Tidak ada denah yang cocok dengan "${query}".` : 'Belum ada proyek yang punya RAB. Buat RAB dulu untuk mulai menggambar denah.'}
        </p>
      )}
      <section className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,26rem),1fr))] gap-4">
        {shown.map((r) => (
          <DwgCard key={r.project.project_id} r={r} onAsk={(kind) => setAsk({ kind, row: r })} />
        ))}
      </section>
      {ask?.kind === 'pdf' && ask.row.site && (
        <PdfDownloadModal
          site={ask.row.site}
          title={ask.row.header.rab_code || 'RAB'}
          floor={floorsOf(ask.row.site)[0] ?? 1}
          initial={{ showStruct: true, beam: ask.row.site.beam_view || [], extra: [], viewStair: false, viewRoom: false, dims: ask.row.site.show_dims ?? true, dimModes: siteDimModes(ask.row.site) }}
          onClose={() => setAsk(null)}
        />
      )}
      {ask?.kind === 'work' && ask.row.site && <WorkDrawingModal site={ask.row.site} title={ask.row.header.rab_code || 'RAB'} projectName={ask.row.project.project_name} onClose={() => setAsk(null)} />}
    </div>
  );
}

/** Inisial dua kata pertama: "Bu Ayu" menjadi BA. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /^[\p{L}\d]/u.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

const cap = 'text-xs font-medium uppercase tracking-wide text-slate-500';
/** Tanda silang kecil di sudut, seperti titik acuan gambar teknik. */
const Mark = ({ at }: { at: string }) => (
  <svg viewBox="0 0 12 12" className={`pointer-events-none absolute h-2.5 w-2.5 stroke-slate-300 ${at}`} aria-hidden>
    <path d="M 6 0 V 12 M 0 6 H 12" />
  </svg>
);

function DwgCard({ r, onAsk }: { r: Row; onAsk: (k: 'pdf' | 'work') => void }) {
  const { project, header, site } = r;
  const [open, setOpen] = useState(false);
  // Putaran terakhir di editor (localStorage) baru dibaca setelah tampil supaya sama dengan render server.
  const [angle, setAngle] = useState(0);
  useEffect(() => setAngle(savedPlanAngle(header.id)), [header.id]);
  const info = useMemo(() => (site ? { sum: buildingSummary(site), dims: buildingDims(site).all, floors: floorsOf(site).length } : null), [site]);
  const land = project.land_area_m2 ? Number(project.land_area_m2) : info?.sum.luasTanah;
  const item = 'flex min-h-[44px] w-full items-center gap-2 px-3 text-left text-sm text-slate-800 hover:bg-slate-50 [&>svg]:h-4 [&>svg]:w-4';
  const pick = (run: () => void) => () => {
    setOpen(false);
    run();
  };
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-md" data-testid="dwg-card">
      <header className="relative flex min-h-[4.6rem] items-center gap-3 border-b border-slate-200 px-4 py-3">
        <Mark at="left-1.5 top-1.5" />
        <Mark at="right-1.5 top-1.5" />
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-primary/20 text-slate-800">
          <Layers className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className={`${cap} truncate`}>{[versionLabel(header), info ? `${info.floors} lantai` : '', r.versions > 1 ? `${r.versions} versi` : ''].filter(Boolean).join(' · ')}</p>
          <h2 className="truncate text-base font-bold text-slate-900" title={project.project_name}>
            {project.project_name}
          </h2>
        </div>
        {site && <PlanCompass angle={(angle + (site.north ?? 0)) % 360} className="-my-1 h-14 w-14 shrink-0" />}
      </header>
      <div className="grid flex-1 grid-cols-1 gap-4 p-4 min-[480px]:grid-cols-[14rem_minmax(0,1fr)]">
        <div
          className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-card border border-slate-200 bg-slate-50 min-[480px]:aspect-auto min-[480px]:min-h-[14rem]"
          style={site ? { backgroundImage: 'linear-gradient(rgb(var(--gk-slate-200) / 0.6) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--gk-slate-200) / 0.6) 1px, transparent 1px)', backgroundSize: '14px 14px' } : undefined}
        >
          {site ? (
            <>
              <Mark at="left-2 top-2" />
              <Mark at="right-2 top-2" />
              <Mark at="bottom-2 left-2" />
              <Mark at="bottom-2 right-2" />
              <PlanThumb site={site} angle={angle} className="absolute inset-0 h-full w-full p-1.5" />
            </>
          ) : project.banner_photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={project.banner_photo_url} alt={`Bangunan ${project.project_name}`} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
          ) : (
            <span className="text-sm font-medium text-slate-500">Belum ada denah</span>
          )}
        </div>
        <dl className="grid grid-cols-2 content-center gap-x-4 gap-y-3 min-[480px]:grid-cols-1 min-[480px]:content-between min-[480px]:gap-0 min-[480px]:divide-y min-[480px]:divide-slate-200 min-[480px]:[&>div]:py-3 min-[480px]:[&>div:first-child]:pt-0 min-[480px]:[&>div:last-child]:pb-0">
          <div className="col-span-2 min-w-0 min-[480px]:col-span-1">
            <dt className={cap}>Pemilik Rumah</dt>
            <dd className="mt-0.5 flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-base font-bold text-slate-900" title={project.owner_name || undefined}>
                {project.owner_name || '-'}
              </span>
              {project.owner_name && (
                <span className="grid h-7 min-w-[1.75rem] shrink-0 place-items-center rounded-control border border-slate-200 bg-slate-50 px-1 text-xs font-semibold text-slate-700" aria-hidden>
                  {initials(project.owner_name)}
                </span>
              )}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className={cap}>Luas Bangunan</dt>
            <dd className="mt-0.5 text-lg font-bold leading-6 tabular-nums text-slate-900">{info ? `${fmt(info.sum.luasBangunan)} m²` : '-'}</dd>
            {info?.dims && (
              <dd className="text-xs tabular-nums text-slate-500">
                {fmt(info.dims.p_outer)} × {fmt(info.dims.l_outer)} m
              </dd>
            )}
          </div>
          <div className="min-w-0">
            <dt className={cap}>Luas Tanah</dt>
            <dd className="mt-0.5 text-lg font-bold leading-6 tabular-nums text-slate-900">{land ? `${fmt(land)} m²` : '-'}</dd>
          </div>
        </dl>
      </div>
      <dl className="grid grid-cols-2 divide-x divide-slate-200 border-y border-slate-200 bg-slate-50">
        {(
          [
            ['Dibuat', header.created_at],
            ['Update terakhir', header.updated_at],
          ] as const
        ).map(([label, at]) => (
          <div key={label} className="flex min-w-0 flex-col px-4 py-2.5 min-[480px]:flex-row min-[480px]:flex-wrap min-[480px]:items-baseline min-[480px]:justify-between min-[480px]:gap-x-2">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900">{fmtDateDmy(at)}</dd>
          </div>
        ))}
      </dl>
      <div className="flex gap-2 p-4">
        <Link
          href={site ? `/rab/${header.id}?dwg=1` : `/rab/${header.id}?dwg=0`}
          className="inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-[#141414] bg-[#141414] px-3 text-sm font-semibold text-[#ffffff] hover:bg-[#262626] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-slate-300 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:text-[#FAD000]"
          data-testid="dwg-open"
        >
          <Maximize2 /> {site ? 'Buka DWG Editor' : 'Mulai isi ruangan'}
        </Link>
        {site && (
          <div className="relative shrink-0" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
            <button type="button" className={`${btnSecondary} !min-h-[44px] !px-4`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="dwg-download">
              <Download /> Unduh <ChevronDown />
            </button>
            {open && (
              <>
                <button type="button" aria-label="Tutup" tabIndex={-1} className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
                <div role="menu" className="absolute bottom-full right-0 z-40 mb-1 w-52 overflow-hidden rounded-card border border-slate-200 bg-white py-1 shadow-lg">
                  <button type="button" role="menuitem" className={item} onClick={pick(() => onAsk('pdf'))} data-testid="dwg-dl-pdf">
                    <FileText /> Unduh PDF
                  </button>
                  <button type="button" role="menuitem" className={item} onClick={pick(() => onAsk('work'))} data-testid="dwg-dl-work">
                    <FileText /> Unduh Gambar Kerja
                  </button>
                  <button type="button" role="menuitem" className={item} onClick={pick(() => downloadPlanDxf(site, header.rab_code || 'RAB'))} data-testid="dwg-dl-dxf">
                    <FileDown /> Unduh DXF
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
