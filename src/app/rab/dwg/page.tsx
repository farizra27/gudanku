'use client';

/** DWG Editor: daftar denah tiap proyek (versi utama RAB-nya), dengan tombol buka editor layar penuh dan unduh. */
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Download, FileDown, FileText, Maximize2, Search } from 'lucide-react';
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
import { MiniPlan } from '@/components/rab/MiniPlan';
import { PdfDownloadModal } from '@/components/rab/PdfDownloadModal';
import { WorkDrawingModal } from '@/components/rab/WorkDrawingModal';
import { btnPrimary, btnSecondary } from '@/components/rab/RabUi';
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
      <section className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))] gap-3">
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

function DwgCard({ r, onAsk }: { r: Row; onAsk: (k: 'pdf' | 'work') => void }) {
  const { project, header, site } = r;
  const [open, setOpen] = useState(false);
  const info = useMemo(() => (site ? { sum: buildingSummary(site), dims: buildingDims(site).all, floors: floorsOf(site).length } : null), [site]);
  const land = project.land_area_m2 ? Number(project.land_area_m2) : info?.sum.luasTanah;
  const item = 'flex min-h-[44px] w-full items-center gap-2 px-3 text-left text-sm text-slate-800 hover:bg-slate-50 [&>svg]:h-4 [&>svg]:w-4';
  const pick = (run: () => void) => () => {
    setOpen(false);
    run();
  };
  return (
    <article className="flex min-w-0 flex-col rounded-card border border-slate-200 bg-white shadow-sm" data-testid="dwg-card">
      <div className="grid aspect-[16/9] place-items-center overflow-hidden rounded-t-card bg-[#010101]">
        {project.banner_photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={project.banner_photo_url} alt={`Bangunan ${project.project_name}`} className="h-full w-full object-cover" loading="lazy" />
        ) : site ? (
          <MiniPlan site={site} className="h-full w-full p-3" />
        ) : (
          <span className="text-sm font-medium text-[#a1a1aa]">Belum ada denah</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="min-w-0">
          <h2 className="truncate text-base font-bold text-slate-900" title={project.project_name}>
            {project.project_name}
          </h2>
          <p className="truncate text-xs text-slate-500">
            {[versionLabel(header), info ? `${info.floors} lantai` : '', r.versions > 1 ? `${r.versions} versi` : ''].filter(Boolean).join(' · ')}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm [&_dd]:font-semibold [&_dd]:text-slate-900 [&_dt]:text-xs [&_dt]:text-slate-500">
          <div className="col-span-2 min-w-0">
            <dt>Pemilik Rumah</dt>
            <dd className="truncate">{project.owner_name || '-'}</dd>
          </div>
          <div>
            <dt>Luas Bangunan</dt>
            <dd className="tabular-nums">{info ? `${fmt(info.sum.luasBangunan)} m²` : '-'}</dd>
            {info?.dims && (
              <dd className="!font-medium text-xs tabular-nums !text-slate-500">
                {fmt(info.dims.p_outer)} × {fmt(info.dims.l_outer)} m
              </dd>
            )}
          </div>
          <div>
            <dt>Luas Tanah</dt>
            <dd className="tabular-nums">{land ? `${fmt(land)} m²` : '-'}</dd>
          </div>
          <div>
            <dt>Dibuat</dt>
            <dd>{fmtDateDmy(header.created_at)}</dd>
          </div>
          <div>
            <dt>Update terakhir</dt>
            <dd>{fmtDateDmy(header.updated_at)}</dd>
          </div>
        </dl>
        <div className="mt-auto flex gap-2">
          <Link href={site ? `/rab/${header.id}?dwg=1` : `/rab/${header.id}?dwg=0`} className={`${btnPrimary} min-w-0 flex-1 justify-center whitespace-nowrap !px-3`} data-testid="dwg-open">
            <Maximize2 /> {site ? 'Buka DWG Editor' : 'Mulai isi ruangan'}
          </Link>
          {site && (
            <div className="relative shrink-0" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
              <button type="button" className={`${btnSecondary} !px-3`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="dwg-download">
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
      </div>
    </article>
  );
}
