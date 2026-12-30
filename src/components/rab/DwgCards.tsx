'use client';

/** Kartu denah di halaman DWG Editor beserta unduhannya. Dimuat terpisah dari halamannya karena membawa mesin hitung denah. */
import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ChevronDown, Download, FileDown, FileText, Layers, Maximize2 } from 'lucide-react';
import { downloadPlanDxf, siteDimModes } from '@/lib/rab/planDxf';
import { useFinishAssets } from '@/lib/rab/rabAssets';
import { floorsOf } from '@/lib/rab/rabPlan';
import { buildingSummary, fmt } from '@/lib/rab/rabRooms';
import { buildingDims } from '@/lib/rab/rabStructure';
import { fmtDateDmy, versionLabel } from '@/lib/rab/rabVersions';
import { PlanCompass, PlanThumb, savedPlanAngle } from '@/components/rab/PlanThumb';
import { btnSecondary } from '@/components/rab/RabUi';
import type { ProjectRecord } from '@/types/database';
import type { RabHeader, RabSiteModel } from '@/types/rab';

const PdfDownloadModal = dynamic(() => import('./PdfDownloadModal').then((m) => m.PdfDownloadModal), { ssr: false });
const WorkDrawingModal = dynamic(() => import('./WorkDrawingModal').then((m) => m.WorkDrawingModal), { ssr: false });

export interface DwgRow {
  project: ProjectRecord;
  header: RabHeader;
  site: RabSiteModel | null;
  versions: number;
}

export function DwgCards({ rows }: { rows: DwgRow[] }) {
  const [ask, setAsk] = useState<{ kind: 'pdf' | 'work'; row: DwgRow } | null>(null);
  // Simbol pengganti dari Master Finishing harus termuat sebelum denah diekspor.
  useFinishAssets();
  return (
    <>
      <section className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,26rem),1fr))] gap-4">
        {rows.map((r) => (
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
    </>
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

function DwgCard({ r, onAsk }: { r: DwgRow; onAsk: (k: 'pdf' | 'work') => void }) {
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
