'use client';

/**
 * Preview Denah terkunci (Tahap 1):
 * - Di halaman biasa, denah hanya mode preview (terkunci dari drag/klik dinding) agar aman dari miss-touch di HP.
 * - Klik "Buka Editor DWG Fullscreen" untuk masuk ke mode edit layar penuh (zoom, putar 360°, panel kiri, catatan, dimensi).
 * - Unduh DXF menyertakan dinding, struktur, dimensi panjang dinding, dan catatan.
 */
import { useFinishAssets } from '@/lib/rab/rabAssets';
import React, { useMemo, useState } from 'react';
import { Download, Lock, Maximize2, Ruler, Wand2 } from 'lucide-react';
import { SIDE_LABEL, SIDE_NAMES } from '@/lib/rab/rabRooms';
import { applySideFixes, contacts, drawFloor, floorKey, viewSite, floorsOf, roomPolyOf, sideFixes, toDxf } from '@/lib/rab/rabPlan';
import { isFreeRoom } from '@/lib/rab/rabGeom';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { boundsWithNotes, dimensionPrimsMulti, noteBoxOf, notePrims } from '@/lib/rab/rabPlanExtras';
import { DimFilter } from './DimFilter';
import { unitCopiesFor } from '@/lib/rab/rabPlan';
import { EXTERIOR_LAYERS } from '@/lib/rab/rabExterior';
import { beamFiltersFor, beamPrims, structurePrims } from '@/lib/rab/rabStructure';
import type { DimMode, RabSiteModel } from '@/types/rab';
import { PlanFullscreenEditor, renderPrim } from './PlanFullscreenEditor';
import { btnGhostSm, btnPrimary, btnSecondary } from './RabUi';

export function PlanView({
  site,
  readOnly,
  onChange,
  title,
  projectName,
}: {
  site: RabSiteModel;
  readOnly: boolean;
  onChange: (next: RabSiteModel) => void;
  title: string;
  /** Notulen 02: nama proyek untuk top bar Editor DWG. */
  projectName?: string;
}) {
  const floors = floorsOf(site);
  const [floorSel, setFloorSel] = useState<number | null>(null);
  const floor = floorSel != null && floors.includes(floorSel) ? floorSel : floors[0] ?? 1;
  const [fullscreen, setFullscreen] = useState(false);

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

  /** Tahap 5: sloof / balok lantai / ring atap sesuai filter yang dinyalakan di Editor DWG. */
  const beamsOf = (f: number, pos: ReturnType<typeof drawFloor>['pos'], vs: RabSiteModel = site) =>
    vs.beam_view?.length ? beamFiltersFor(vs, f).filter((k) => vs.beam_view!.includes(k)).flatMap((k) => beamPrims(vs, f, k, pos)) : [];

  const full = (f: number) => {
    const es = viewSite(site, 'export');
    const dr = drawFloor(es, f);
    return {
      ...dr,
      prims: [
        ...structurePrims(es, f),
        ...beamsOf(f, dr.pos, es),
        ...dr.prims,
        ...(showDims ? dimensionPrimsMulti(site, f, dimModes) : []),
        ...notePrims(es, f),
        ...unitCopiesFor(es, f, dr).prims,
      ],
    };
  };

  // Master Finishing: isi registri simbol pengganti (dipakai drawFloor).
  const finishAssets = useFinishAssets();
  const d = useMemo(() => {
    const vs = viewSite(site, 'canvas');
    const dr = drawFloor(vs, floor, { stairLabel: null }); // Revisi 11 Des: nama & info tangga hanya saat diklik (preview tanpa label)
    const prims = [
      ...(showStruct ? structurePrims(vs, floor) : []),
      ...beamsOf(floor, dr.pos, vs),
      ...dr.prims,
      ...(showDims ? dimensionPrimsMulti(site, floor, dimModes) : []),
    ];
    const copies = unitCopiesFor(vs, floor, dr);
    return { ...dr, prims: [...prims, ...copies.prims], bounds: { x0: Math.min(dr.bounds.x0, copies.bounds.x0), y0: Math.min(dr.bounds.y0, copies.bounds.y0), x1: Math.max(dr.bounds.x1, copies.bounds.x1), y1: Math.max(dr.bounds.y1, copies.bounds.y1) } };
  }, [site, floor, showStruct, showDims, dimModes.join(","), finishAssets.version]);

  const fixes = useMemo(() => sideFixes(site), [site]);
  const cs = useMemo(() => contacts(site), [site]);
  const names = useMemo(() => new Map(site.rooms.map((r) => [r.id, r.name])), [site.rooms]);
  // Notulen 02: ruangan banyak sisi punya indeks sisi > 3 (SIDE_NAMES hanya 4) → pakai label sisi per ruangan.
  const sideLabel = (roomId: string, side: number) => {
    const r = site.rooms.find((x) => x.id === roomId);
    return ((r ? roomSideLabels(r)[side] : undefined) ?? SIDE_NAMES[side] ?? `sisi ${side + 1}`).toLowerCase();
  };
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const notes = useMemo(() => (site.notes || []).filter((n) => (n.floor ?? 1) === floor), [site.notes, floor]);

  if (!site.rooms.length) return null;

  const pad = 1.2;
  const b = boundsWithNotes(d.bounds, notes);
  const vb = { x: b.x0 - pad, y: b.y0 - pad, w: b.x1 - b.x0 + pad * 2, h: b.y1 - b.y0 + pad * 2 };

  const download = () => {
    const dxf = toDxf(floors.map((f) => ({ floor: f, d: full(f) })));
    const blob = new Blob([dxf], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Denah ${title}.dxf`.replace(/[\\/:*?"<>|]/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const floorContacts = cs.filter((c) => rooms.some((r) => r.id === c.a));

  return (
    <div className="flex flex-col gap-2" data-testid="plan-view">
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
                Lantai {f}
              </button>
            ))}
          </div>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={showStruct} onChange={(e) => setShowStruct(e.target.checked)} className="h-4 w-4 accent-primary" />
            Kolom & cakar ayam
          </label>
          <div className="inline-flex items-center gap-1 rounded-control border border-slate-200 bg-white px-2 py-1 text-xs">
            <label className="inline-flex items-center gap-1 font-semibold text-slate-700">
              <input type="checkbox" checked={showDims} onChange={(e) => setShowDims(e.target.checked)} className="h-4 w-4 accent-primary" />
              <Ruler className="h-3.5 w-3.5 text-sky-700" /> Dimensi
            </label>
            {showDims && <DimFilter modes={dimModes} disabled={readOnly} onChange={setDimModes} />}
          </div>
          <button type="button" className={btnPrimary} onClick={() => setFullscreen(true)} data-testid="open-dwg-fullscreen">
            <Maximize2 /> Buka Editor DWG Fullscreen
          </button>
          <button type="button" className={btnSecondary} onClick={download}>
            <Download /> Unduh DXF
          </button>
        </div>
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

      <div className="flex flex-col gap-1 text-xs text-slate-600">
        <span>
          <b>{floorContacts.length}</b> sisi menyatu terdeteksi di lantai {floor}
          {floorContacts.length > 0 && ': '}
          {floorContacts
            .slice(0, 6)
            .map((c) => `${names.get(c.a)} ${sideLabel(c.a, c.sa)} ↔ ${names.get(c.b)} ${sideLabel(c.b, c.sb)} (${c.len.toLocaleString('id-ID')} m)`)
            .join(' · ')}
          {floorContacts.length > 6 && ` · +${floorContacts.length - 6} lagi`}
        </span>
        {d.openings.some((o) => o.through) && (
          <span>
            Pintu/jendela tembus 2 ruangan:{' '}
            {d.openings
              .filter((o) => o.through)
              .map((o) => `${o.type.code} ${names.get(o.room_id)} – ${o.through}`)
              .join(' · ')}
          </span>
        )}
      </div>
      {fixes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-card border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="side-fixes">
          <span className="min-w-0 flex-1">
            {fixes.length} jenis sisi berbeda dengan denah:{' '}
            {fixes
              .slice(0, 4)
              .map((f) => `${f.room} ${sideLabel(f.room_id, f.side)} ${SIDE_LABEL[f.from]} → ${SIDE_LABEL[f.to]}`)
              .join('; ')}
            {fixes.length > 4 && `; +${fixes.length - 4} lagi`}
          </span>
          {!readOnly && (
            <button type="button" className={btnGhostSm} onClick={() => onChange(applySideFixes(site, fixes))}>
              <Wand2 /> Samakan dengan denah
            </button>
          )}
        </div>
      )}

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
          onClose={() => setFullscreen(false)}
        />
      )}
    </div>
  );
}
