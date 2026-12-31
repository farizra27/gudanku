'use client';

/**
 * Preview Denah terkunci (Tahap 1):
 * - Di halaman biasa, denah hanya mode preview (terkunci dari drag/klik dinding) agar aman dari miss-touch di HP.
 * - Klik "Buka Editor DWG Fullscreen" untuk masuk ke mode edit layar penuh (zoom, putar 360°, panel kiri, catatan, dimensi).
 * - Unduh DXF menyertakan dinding, struktur, dimensi panjang dinding, dan catatan.
 */
import { useLive } from '@/lib/live/hooks';
import { useFinishAssets } from '@/lib/rab/rabAssets';
import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { ChevronDown, Download, FileDown, FileText, Lock, Maximize2, Wand2, ListChecks } from 'lucide-react';
import { useClickAway } from '@/components/useClickAway';
import { SIDE_LABEL, SIDE_NAMES, floorInfo, fmt } from '@/lib/rab/rabRooms';
import { buildingDims } from '@/lib/rab/rabStructure';
import { floorName } from '@/lib/rab/rabFloors';
import { DIM_MODE_LABEL } from '@/lib/rab/rabPlanExtras';
import { downloadPlanDxf, shownBeams } from '@/lib/rab/planDxf';
import { applySideFixes, drawFloor, floorKey, viewSite, floorsOf, roomPolyOf, sideFixes } from '@/lib/rab/rabPlan';
import { isFreeRoom } from '@/lib/rab/rabGeom';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { boundsWithNotes, dimensionPrimsMulti, noteBoxOf } from '@/lib/rab/rabPlanExtras';
import { measurePrims } from '@/lib/rab/rabMeasure';
import { DimFilter } from './DimFilter';
import { unitCopiesFor } from '@/lib/rab/rabPlan';
import { EXTERIOR_LAYERS } from '@/lib/rab/rabExterior';
import { structurePrims } from '@/lib/rab/rabStructure';
import type { DimMode, RabSiteModel } from '@/types/rab';
import { useOpenIssues } from './CheckPanel';
import { renderPrim } from './planPrim';
import { Toggle, btnGhostSm, btnPrimary, btnSecondary } from './RabUi';

const PdfDownloadModal = dynamic(() => import('./PdfDownloadModal').then((m) => m.PdfDownloadModal));
const WorkDrawingModal = dynamic(() => import('./WorkDrawingModal').then((m) => m.WorkDrawingModal));
const loadEditor = () => import('./PlanFullscreenEditor');
/** Editor DWG adalah bagian kode terbesar: baru dimuat saat dibuka, atau diam-diam setelah halaman ini selesai tampil. */
const PlanFullscreenEditor = dynamic(() => loadEditor().then((m) => m.PlanFullscreenEditor), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 z-[65] grid place-items-center bg-slate-100 text-sm font-semibold text-slate-600" role="status" data-testid="dwg-loading">
      Membuka Editor DWG…
    </div>
  ),
});

/** Seperti useMemo, tetapi selama `hold` nilai terakhir dipertahankan. */
function useHeld<T>(hold: boolean, make: () => T, deps: unknown[]): T {
  const kept = React.useRef<{ v: T; deps: unknown[] } | null>(null);
  if (!kept.current || (!hold && deps.some((x, i) => x !== kept.current!.deps[i]))) kept.current = { v: make(), deps };
  return kept.current.v;
}

export function PlanView({
  site,
  readOnly,
  onChange,
  title,
  projectName,
  underlay,
  badge,
  openSignal,
  openTab,
  rabId,
  checkOpen,
  onCheckOpened,
  onFullscreen,
  live,
  startOpen,
  onExit,
  cardHidden,
}: {
  /** Tab lain sedang dibuka: kartu denah tidak dihitung & tidak digambar, tetapi editor layar penuh tetap bisa dibuka. */
  cardHidden?: boolean;
  /** Editor DWG layar penuh dibuka / ditutup (halaman di baliknya berhenti dihitung ulang). */
  onFullscreen?: (open: boolean) => void;
  /** Dari halaman DWG Editor: langsung layar penuh; `onExit` saat editor ditutup. */
  startOpen?: boolean;
  onExit?: () => void;
  /** Buka editor langsung di Cek Denah (dari jendela PDF Penawaran). */
  checkOpen?: boolean;
  onCheckOpened?: () => void;
  /** Id RAB (hanya denah utama): menyalakan menu Tautan 3D klien. */
  rabId?: string;
  site: RabSiteModel;
  readOnly: boolean;
  onChange: (next: RabSiteModel) => void;
  title: string;
  /** Notulen 02: nama proyek untuk top bar Editor DWG. */
  projectName?: string;
  /** Import DXF: garis DXF asli sebagai jiplakan [x1,y1,x2,y2,...] (m). */
  underlay?: number[];
  /** Import DXF: label mode di top bar editor (mis. "Import: denah.dxf"). */
  badge?: string;
  /** Import DXF: angka berubah = langsung buka Editor DWG fullscreen. */
  openSignal?: number;
  /** Tab sidebar yang langsung terbuka saat openSignal berubah. */
  openTab?: 'finish';
  /** Live & Bagikan: RAB pemilik denah ini. Kosong = tanpa Live. */
  live?: { projectId: string; projectName: string; rabId: string };
}) {
  const floors = floorsOf(site);
  const [floorSel, setFloorSel] = useState<number | null>(null);
  const floor = floorSel != null && floors.includes(floorSel) ? floorSel : floors[0] ?? 1;
  const [fullscreen, setFullscreen] = useState(!!startOpen);
  const [startTab, setStartTab] = useState<'check' | 'finish' | undefined>();
  /** Denah untuk kartu pratinjau; tidak ikut berubah selama tertutup editor layar penuh. */
  const calm = useHeld(fullscreen, () => site, [site]);
  const card = React.useRef<React.ReactNode>(null);
  React.useEffect(() => {
    if (fullscreen) onFullscreen?.(true);
    return () => {
      if (fullscreen) onFullscreen?.(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen]);
  React.useEffect(() => {
    const t = window.setTimeout(() => void loadEditor().catch(() => undefined), 2500);
    return () => window.clearTimeout(t);
  }, []);
  const issues = useOpenIssues(calm);
  const openCheck = () => {
    setStartTab('check');
    setFullscreen(true);
  };
  React.useEffect(() => {
    if (!checkOpen) return;
    openCheck();
    onCheckOpened?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkOpen]);
  // Live: orang yang diikuti membuka / menutup Editor DWG → ikut (bukan untuk denah import).
  const { peers, follow } = useLive();
  const followed = badge ? undefined : peers.find((p) => p.cid === follow);
  const followDwg = followed ? !!followed.view?.dwg : null;
  React.useEffect(() => {
    if (followDwg !== null) setFullscreen(followDwg);
  }, [followDwg]);
  const openRef = React.useRef(openSignal);
  React.useEffect(() => {
    if (openSignal != null && openSignal !== openRef.current) {
      setStartTab(openTab);
      setFullscreen(true);
    }
    openRef.current = openSignal;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSignal]);
  // QA 11 Des 2026: dropdown filter dimensi melayang + dropdown Unduh (PDF, DXF)
  const [dimOpen, setDimOpen] = useState(false);
  const [dlOpen, setDlOpen] = useState(false);
  const dimRef = useClickAway(dimOpen, () => setDimOpen(false));
  const dlRef = useClickAway(dlOpen, () => setDlOpen(false));
  const [pdfOpen, setPdfOpen] = useState(false);
  const [workOpen, setWorkOpen] = useState(false);

  const [showStruct, setShowStruct] = useState(true);
  const [localShowDims, setLocalShowDims] = useState(true);
  const [localDimMode, setLocalDimMode] = useState<DimMode>('INTERSECTION');

  const showDims = site.show_dims ?? localShowDims;
  const dimMode: DimMode = site.dim_mode ?? localDimMode;

  const setShowDims = (v: boolean) => {
    setLocalShowDims(v);
    if (!readOnly) onChange({ ...site, show_dims: v });
  };
  const setDimMode = (m: DimMode) => {
    setLocalDimMode(m);
    if (!readOnly) onChange({ ...site, dim_mode: m });
  };
  const [localModes, setLocalModes] = useState<DimMode[] | null>(null);
  const dimModes: DimMode[] = site.dim_modes ?? localModes ?? [dimMode];
  const setDimModes = (m: DimMode[]) => {
    setLocalModes(m);
    if (!readOnly) onChange({ ...site, dim_modes: m });
  };

  // Master Finishing: isi registri simbol pengganti (dipakai drawFloor).
  const finishAssets = useFinishAssets();
  const drawn = useHeld(fullscreen || !!cardHidden, () => {
    if (cardHidden) return null;
    const vs = viewSite(site, 'canvas');
    const dr = drawFloor(vs, floor, { stairLabel: null }); // Revisi 11 Des: nama & info tangga hanya saat diklik (preview tanpa label)
    const prims = [
      ...(showStruct ? structurePrims(vs, floor) : []),
      ...shownBeams(vs, floor, dr.pos),
      ...dr.prims,
      ...(showDims ? [...dimensionPrimsMulti(site, floor, dimModes), ...measurePrims(vs, floor)] : []),
    ];
    const copies = unitCopiesFor(vs, floor, dr);
    return { ...dr, prims: [...prims, ...copies.prims], bounds: { x0: Math.min(dr.bounds.x0, copies.bounds.x0), y0: Math.min(dr.bounds.y0, copies.bounds.y0), x1: Math.max(dr.bounds.x1, copies.bounds.x1), y1: Math.max(dr.bounds.y1, copies.bounds.y1) } };
  }, [site, floor, showStruct, showDims, dimModes.join(","), finishAssets.version, cardHidden]);

  const fixes = useMemo(() => (cardHidden ? [] : sideFixes(calm)), [calm, cardHidden]);
  // Notulen 02: ruangan banyak sisi punya indeks sisi > 3 (SIDE_NAMES hanya 4) → pakai label sisi per ruangan.
  const sideLabel = (roomId: string, side: number) => {
    const r = site.rooms.find((x) => x.id === roomId);
    return ((r ? roomSideLabels(r, site)[side] : undefined) ?? SIDE_NAMES[side] ?? `sisi ${side + 1}`).toLowerCase();
  };
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const notes = useMemo(() => (site.notes || []).filter((n) => (n.floor ?? 1) === floor), [site.notes, floor]);

  if (!site.rooms.length) return null;

  const d = drawn ?? { prims: [], pos: new Map<string, never>(), bounds: { x0: 0, y0: 0, x1: 1, y1: 1 } };
  const pad = 1.2;
  const b = boundsWithNotes(d.bounds, notes);
  const vb = { x: b.x0 - pad, y: b.y0 - pad, w: b.x1 - b.x0 + pad * 2, h: b.y1 - b.y0 + pad * 2 };

  const download = () => downloadPlanDxf(site, title, showDims, dimModes);

  const allModes = Object.keys(DIM_MODE_LABEL) as DimMode[];
  const dimTitle =
    dimModes.length === 0 ? '-' : dimModes.length === allModes.length ? 'Semua Aktif' : dimModes.length === 1 ? DIM_MODE_LABEL[dimModes[0]] : `${dimModes.length} filter aktif`;
  const fInfo = floorInfo(calm, floor);
  const fDims = buildingDims(calm).floors.find((x) => x.floor === floor);

  // Kartu ini tertutup editor layar penuh: selama itu tidak digambar ulang.
  if (!cardHidden && (!fullscreen || !card.current))
    card.current = (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-slate-900">Denah</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[0.6875rem] font-semibold text-slate-600">
            <Lock className="h-3 w-3" /> Preview terkunci
          </span>
          {floors.length > 1 && (
            <div className="flex gap-1" role="tablist" aria-label="Lantai denah">
              {floors.map((f) => (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={f === floor}
                  onClick={() => setFloorSel(f)}
                  className={`min-h-[32px] rounded-full border px-3 text-xs font-semibold ${f === floor ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 text-slate-600'}`}
                >
                  {floorName(site, f)}
                </button>
              ))}
            </div>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-3 max-sm:w-full">
            <div data-testid="switch-struct" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Toggle checked={showStruct} onChange={setShowStruct} label="Tampilkan Struktur" />
              Tampilkan Struktur
            </div>
            <div className="flex items-center gap-2">
              <div data-testid="switch-dims" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Toggle checked={showDims} onChange={setShowDims} label="Dimensi" />
                Dimensi
              </div>
              {showDims && (
                <div ref={dimRef} className="relative">
                  <button
                    type="button"
                    data-testid="dim-dropdown"
                    aria-haspopup="dialog"
                    aria-expanded={dimOpen}
                    onClick={() => setDimOpen((v) => !v)}
                    className="inline-flex h-9 max-w-[14rem] items-center gap-1.5 rounded-control border-[1.5px] border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                  >
                    <span className="truncate">{dimTitle}</span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  </button>
                  {dimOpen && (
                    <>
                      <div className="absolute right-0 top-11 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-card border border-slate-200 bg-white p-2 shadow-lg">
                        <DimFilter modes={dimModes} disabled={readOnly} onChange={setDimModes} />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
            <button type="button" className={`${btnPrimary} max-sm:w-full max-sm:justify-center`} onClick={() => setFullscreen(true)} data-testid="open-dwg-fullscreen">
              <Maximize2 /> Buka Editor DWG Fullscreen
            </button>
            {site.rooms.length > 0 && (
              <button type="button" className={`${btnSecondary} max-sm:w-full max-sm:justify-center`} onClick={openCheck} data-testid="plan-check">
                <ListChecks /> Cek Denah
                {issues.length > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-amber-400 px-1.5 text-xs font-bold text-slate-900">{issues.length}</span>}
              </button>
            )}
            <div ref={dlRef} className="relative max-sm:w-full">
              <button type="button" data-testid="plan-unduh" aria-haspopup="menu" aria-expanded={dlOpen} className={`${btnSecondary} max-sm:w-full max-sm:justify-center`} onClick={() => setDlOpen((v) => !v)}>
                <Download /> Unduh <ChevronDown />
              </button>
              {dlOpen && (
                <>
                  <div role="menu" className="absolute right-0 top-12 z-40 w-48 overflow-hidden rounded-card border border-slate-200 bg-white py-1 shadow-lg">
                    <button type="button" role="menuitem" data-testid="plan-dl-pdf" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { setDlOpen(false); setPdfOpen(true); }}>
                      <FileText className="h-4 w-4" /> Download PDF
                    </button>
                    <button type="button" role="menuitem" data-testid="plan-dl-work" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { setDlOpen(false); setWorkOpen(true); }}>
                      <FileText className="h-4 w-4" /> Gambar Kerja
                    </button>
                    <button type="button" role="menuitem" data-testid="plan-dl-dxf" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { setDlOpen(false); download(); }}>
                      <FileDown className="h-4 w-4" /> Download DXF
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        {/* QA 11 Des 2026: deskripsi lantai yang dipilih */}
        <div data-testid="floor-info" className="flex flex-wrap gap-x-4 gap-y-1 rounded-control bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <b className="text-slate-900">{floorName(site, floor)}</b>
          <span>
            Luas lantai <b className="tabular-nums">{fmt(fInfo.luas)} m²</b>
          </span>
          <span>
            <b>{fInfo.rooms}</b> ruangan · <b>{fInfo.areas}</b> area
          </span>
          {fDims && (
            <span>
              P × L <b className="tabular-nums">{fmt(fDims.p_outer)} × {fmt(fDims.l_outer)} m</b>
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500">
          Tampilan preview dikunci agar aman dari salah sentuh di HP. Gunakan <b>Buka Editor DWG Fullscreen</b> untuk menggeser ruangan, memutar 360°, zoom, atau menambah catatan.
        </p>

        <div className="relative overflow-hidden rounded-card border border-slate-200 bg-[linear-gradient(#f1f5f9_1px,transparent_1px),linear-gradient(90deg,#f1f5f9_1px,transparent_1px)] bg-[size:24px_24px]">
          <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="block max-h-[520px] w-full select-none" style={{ aspectRatio: `${vb.w} / ${vb.h}` }} role="img" aria-label={`Denah lantai ${floor}`}>
            {rooms.map((r) => {
              const rc = d.pos.get(r.id);
              if (!rc) return null;
              if (isFreeRoom(r))
                return (
                  <polygon
                    key={r.id}
                    points={roomPolyOf(r, rc).map((p) => p.join(',')).join(' ')}
                    fill="#fef9c3"
                    fillOpacity={0.55}
                    data-testid="plan-room"
                    aria-label={r.name}
                  />
                );
              return <rect key={r.id} x={rc.x} y={rc.y} width={rc.w} height={rc.h} fill="#fef9c3" fillOpacity={0.55} data-testid="plan-room" aria-label={r.name} />;
            })}
            <g pointerEvents="none">{d.prims.map((p, i) => renderPrim(p, i))}</g>
            {notes.map((n) => {
              const box = noteBoxOf(n);
              return (
                <g key={n.id} pointerEvents="none">
                  <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={0.06} fill="#ffffff" stroke="#94a3b8" strokeWidth={0.03} />
                  {box.lines.map((line, li) => (
                    <text key={li} x={box.x + box.w / 2} y={box.y + 0.24 + li * 0.25} fontSize={0.14} textAnchor="middle" dominantBaseline="middle" fill="#334155">
                      {line}
                    </text>
                  ))}
                </g>
              );
            })}
          </svg>
        </div>

        {fixes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-card border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 max-sm:flex-col max-sm:items-stretch" data-testid="side-fixes">
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{fixes.length} jenis sisi berbeda dengan denah:</div>
              {/* QA 11 Des 2026: daftar, bukan teks panjang */}
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {fixes.map((f, i) => (
                  <li key={i}>
                    {f.room} {sideLabel(f.room_id, f.side)}: {SIDE_LABEL[f.from]} → {SIDE_LABEL[f.to]}
                  </li>
                ))}
              </ul>
            </div>
            {!readOnly && (
              <button type="button" className={`${btnGhostSm} border border-slate-300 bg-white max-sm:w-full max-sm:justify-center`} onClick={() => onChange(applySideFixes(site, fixes))} data-testid="side-fixes-apply">
                <Wand2 /> Samakan dengan denah
              </button>
            )}
          </div>
        )}
      </>
    );

  return (
    <div className={cardHidden ? 'contents' : 'flex flex-col gap-2 rounded-card border border-slate-300 p-3'} data-testid="plan-view">
      {!cardHidden && card.current}
      {pdfOpen && (
        <PdfDownloadModal
          site={site}
          title={title}
          floor={floor}
          initial={{ showStruct, beam: site.beam_view || [], extra: [], viewStair: false, viewRoom: false, dims: showDims, dimModes }}
          onClose={() => setPdfOpen(false)}
        />
      )}
      {workOpen && <WorkDrawingModal site={site} title={title} projectName={projectName} onSite={readOnly ? undefined : onChange} onClose={() => setWorkOpen(false)} />}
      {fullscreen && (
        <PlanFullscreenEditor
          site={site}
          readOnly={readOnly}
          onChange={onChange}
          title={title}
          projectName={projectName}
          floor={floor}
          onFloorChange={setFloorSel}
          showStruct={showStruct}
          onShowStructChange={setShowStruct}
          showDims={showDims}
          onShowDimsChange={setShowDims}
          dimMode={dimMode}
          onDimModeChange={setDimMode}
          onDownloadDxf={download}
          startTab={startTab}
          onClose={() => {
            setFullscreen(false);
            setStartTab(undefined);
            onExit?.();
          }}
          underlay={underlay}
          badge={badge}
          rabId={rabId}
          live={live}
        />
      )}
    </div>
  );
}
