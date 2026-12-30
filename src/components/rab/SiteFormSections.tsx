'use client';

/**
 * Komponen bagian form Tipe Pintu & Jendela serta Ruangan (shared antara RoomsPanel dan Editor DWG Fullscreen).
 */
import { finishFromType, parapetMatOf, railingTypes, resolveFinish } from '@/lib/rab/rabFinishing';
import { RoomRailingSection } from './FinishingPanel';
import { OpeningDragBody, OpeningGrip, type OpeningDrag } from './OpeningDrop';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RoomThumb, roomShots } from './RoomThumb';
import { ArrowDown, ArrowLeftRight, ArrowUp, BrickWall, Building2, Check, Copy, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, DoorOpen, DraftingCompass, Eye, EyeOff, Fence, Home, Info, Layers, LibraryBig, ShowerHead, Lightbulb, PaintRoller, PanelTopDashed, SquareDashedBottom, Triangle, PencilLine, Plus, Spline, Trash2, TrendingDown, X } from 'lucide-react';
import { RoomToolTabs } from './RoomToolTabs';
import { OpeningThumb } from './CardThumbs';
import { WindowPaneEditor } from './WindowPaneEditor';
import { isCustom, panesFrom } from '@/lib/rab/rabWindowPanes';
import { canPanel, isPanel, panelText } from '@/lib/rab/rabPanel';
import { LeafSplitField } from './LeafSplitField';
import { PanelDesigner } from './PanelDesigner';
import { GARAGE_MODEL, GARAGE_PANEL, isGarage, isOverhead } from '@/lib/rab/rabGarage';
import { modelLabel, swingParts } from '@/lib/rab/rabOpeningTable';
import { ALU_WHITE } from '@/lib/rab/rab3d';
import { rabUid } from '@/lib/rab/rabStore';
import {
  fmt,
  openingTypes,
  NEW_ROOM_SIDES,
  roomOpenings,
  roomQty,
  sideLen,
  SIDE_LABEL,
  SIDE_NAMES,
  sizeText,
} from '@/lib/rab/rabRooms';
import { defaultSide, floorKey, floorsOf, patchOpeningPlacement, placeOpenings } from '@/lib/rab/rabPlan';
import { hasPoly, normRot, roomArea, sideCount } from '@/lib/rab/rabGeom';
import { areaHasDak, hasSlab } from '@/lib/rab/rabStructure';
import type {
  RabAreaKind,
  DoorVariant,
  GaragePanel,
  OpeningKind,
  RabOpeningType,
  RabRoom,
  RabRoomOpening,
  RabSiteModel,
  SwingDir,
  SwingHand,
  WallSide,
  WindowVariant,
  ParapetMat,
} from '@/types/rab';
import { CardActionRow, CardMenu, useCardActionsBelow, useMouseDrag, type CardAction } from './CardActions';
import { RoomShapeSection } from './RoomShapeSection';
import { DraftNumber, FormBox, WithUnit, DraftText, Toggle, btnPrimary, btnSecondary } from './RabUi';
import { SizeClipRow } from './SizeClipBtns';
import { OpeningProjects } from './OpeningProjects';
import { Fold, OtherOpenings } from './OpeningOthers';
import { installedCounts } from '@/lib/rab/rabOpeningUse';
import { RoomDotsPanel } from './RoomDotsPanel';
import { RoomPeilSection } from './RoomPeilSection';
import { RoomFloorCeilingSection } from './RoomFloorCeilingSection';
import { OpeningLookControls } from './OpeningLookControls';
import { RoomElectricSection } from './RoomElectricSection';
import { lampCount } from '@/lib/rab/rabLamp';
import { RoomPaintSection } from './RoomPaintSection';
import { WallDecorSection } from './WallDecorSection';
import { ArchSection } from './ArchTools';
import { OpeningSizeNote } from './OpeningSizeNote';
import { headHeight, holeH, windowHead, windowSill } from '@/lib/rab/rabOpeningSize';
import { lowWallGap, roomElevCm, setRoomsElevCm } from '@/lib/rab/rabElevation';
import { RoomRadiusSection } from './RoomRadiusSection';
import { carryCeil } from '@/lib/rab/rabCeilLevels';
import { isBathRoom } from '@/lib/rab/rabBath';
import { BathSection } from './BathTools';
import { carryLeds } from '@/lib/rab/rabLed';
import { carryElec } from '@/lib/rab/rabElecEdit';
import { carryDak, carryExtraWalls } from '@/lib/rab/rabExtraWallEdit';
import { RoomExtraWallSection } from './RoomExtraWallSection';
import { RooftopKudaTab, RooftopManholeTab, RooftopRoofTab, TopRoofSettings } from './RooftopSection';
import { hangW } from '@/lib/rab/rabWallMat';
import { OPEN_BEAM, openHeadOf } from '@/lib/rab/rabOpenHead';
import { isMultiSide, naturalSideLens, resetToBox, roomSideLabels, setSideLength, sideName, sizedPerSide } from '@/lib/rab/rabRoomShape';
import { layoutSite } from '@/lib/rab/rabPlan';
import { emitSideFocus, type SideFocus } from '@/lib/rab/sideFocus';
import { roomVoidArea } from '@/lib/rab/rabRoomExtras';
import { setOpenHead, applySharedPlacement, placementOf, type SidePlacement } from '@/lib/rab/rabWallCycle';
import { copyRoom } from '@/lib/rab/rabClipboard';
import { addFloor as addFloorTo, deleteFloor, floorContents, floorList, floorName, isRooftopFloor, moveFloor, renameFloor } from '@/lib/rab/rabFloors';
import { addRooftop, isRooftopRoom } from '@/lib/rab/rabRooftop';
import { AREA_KIND_LABEL } from '@/lib/rab/rabExterior';
import { AreaSettings } from './ExteriorSections';

const field =
  'h-10 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const iconBtn = 'grid h-9 w-9 shrink-0 place-items-center rounded-control text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30';
const SIDES: WallSide[] = ['LUAR', 'DEMPET_RUANG', 'DEMPET_TETANGGA', 'TERBUKA'];

const SIDE_HELP: Record<WallSide, string> = {
  LUAR: 'Sisi menghadap luar (halaman, jalan, taman). Dinding dihitung penuh; plester, acian & cat dihitung 2 muka (dalam + luar).',
  DEMPET_RUANG:
    'Sisi menempel ruangan lain di bangunan yang sama. Dinding dipakai berdua, jadi bata dihitung sekali dan dibagi ke kedua ruangan (panjang yang menempel dibaca dari denah); plester/cat 1 muka (muka sebelah dihitung oleh ruangan sebelah).',
  DEMPET_TETANGGA: 'Sisi menempel bangunan tetangga. Dinding dibangun sendiri (bata penuh), tapi hanya muka dalam yang diplester & dicat.',
  TERBUKA: 'Dinding dihapus karena ruangan menyatu dengan ruangan sebelah (mis. ruang tamu + ruang keluarga, ruang berbentuk L). Tidak ada bata, plester & cat di sisi ini.',
};

/** Notulen 02 (A.5): nama sisi ruangan (mata angin / A-B) ada di rabRoomShape.roomSideLabels. */

function useLatestSite(site: RabSiteModel, onSave: (next: RabSiteModel) => void) {
  const ref = React.useRef(site);
  React.useEffect(() => {
    ref.current = site;
  }, [site]);
  const commit = (raw: RabSiteModel) => {
    // Update 22 Des: Dinding Tambahan ber-dots menyesuaikan ruangan yang diubah bentuk/diputar.
    const next = carryLeds(ref.current, carryCeil(ref.current, carryElec(ref.current, carryDak(ref.current, carryExtraWalls(ref.current, raw)))));
    ref.current = next;
    onSave(next);
  };
  return { cur: () => ref.current, commit };
}

/** Notulen 02 (B): label, kode awal & ukuran bawaan tiap jenis bukaan. */
export const OPENING_KIND_META: Record<OpeningKind, { label: string; prefix: string; w: number; h: number }> = {
  PINTU: { label: 'Pintu', prefix: 'P', w: 0.9, h: 2.2 },
  JENDELA: { label: 'Jendela', prefix: 'J', w: 1.2, h: 1.2 },
  PAGAR: { label: 'Pagar', prefix: 'PG', w: 2, h: 1.2 },
  ROSTER: { label: 'Roster', prefix: 'R', w: 1, h: 0.6 },
};

/** 28 Des: Pintu Garasi Indoor = bukaan PINTU dengan tampilan panel garasi. */
export const GARAGE_META = { label: 'Pintu Garasi Indoor', prefix: 'PGR', w: 2.5, h: 2.2 };
const GARAGE_NEW = { door_variant: 'SECTIONAL', garage: 'GARIS', mat: 'ALUMINIUM', color: ALU_WHITE } as const;

/** 27 Des: tipe bukaan dari lebar terkecil; lebar sama = dari yang paling rendah, lalu menurut kode. */
export const byWidth = (list: RabOpeningType[]) => [...list].sort((a, b) => a.width - b.width || a.height - b.height || a.code.localeCompare(b.code, 'id', { numeric: true }));

export function OpeningTypesSection({
  site,
  readOnly,
  onSave,
  compact = false,
  kinds,
  garage = false,
  drag,
  rabId,
}: {
  site: RabSiteModel;
  readOnly: boolean;
  onSave: (next: RabSiteModel) => void;
  compact?: boolean;
  /** Notulen 02 (B): hanya tampilkan jenis ini (sub-menu Pintu / Jendela / Pagar / Roster). Kosong = semua. */
  kinds?: OpeningKind[];
  /** 28 Des: sub-menu Pintu Garasi Indoor (kinds = PINTU). */
  garage?: boolean;
  /** Seret kartu ke dinding (hanya di Editor DWG). */
  drag?: OpeningDrag;
  /** RAB yang sedang dibuka, supaya tidak masuk daftar proyek lain. */
  rabId?: string;
}) {
  const { cur, commit } = useLatestSite(site, onSave);
  const types = openingTypes(site).filter((t) => !kinds || (kinds.includes(t.kind) && isGarage(t) === garage));
  const metaOf = (k: OpeningKind) => (garage ? GARAGE_META : OPENING_KIND_META[k]);
  const title = garage ? GARAGE_META.label : kinds?.length === 1 ? OPENING_KIND_META[kinds[0]].label : '';
  const addKinds: OpeningKind[] = kinds ?? ['PINTU', 'JENDELA', 'PAGAR', 'ROSTER'];
  const withTypes = (s: RabSiteModel): RabSiteModel => (s.opening_types && s.opening_types.length ? s : { ...s, opening_types: openingTypes(s) });

  const addType = (kind: OpeningKind) => {
    const s = withTypes(cur());
    const { prefix, label, w, h } = metaOf(kind);
    let k = 1;
    while (s.opening_types!.some((t) => t.code === `${prefix}${k}`)) k++;
    const t: RabOpeningType = {
      id: rabUid(),
      code: `${prefix}${k}`,
      kind,
      name: label,
      width: w,
      height: h,
      ...(garage ? GARAGE_NEW : {}),
      ...(kind === 'PAGAR' ? { door_variant: 'SLIDING' as DoorVariant } : {}),
    };
    commit({ ...s, opening_types: [...s.opening_types!, t] });
    setFresh((l) => [...l, t.id]);
    if (compact) startEdit(t);
  };

  const setType = (id: string, p: Partial<RabOpeningType>) => {
    const s = withTypes(cur());
    commit({ ...s, opening_types: s.opening_types!.map((t) => (t.id === id ? { ...t, ...p } : t)) });
  };

  const delType = (id: string) => {
    const s = withTypes(cur());
    const rooms = s.rooms.map((r) => {
      const ops = r.openings ?? roomOpenings(r, s).map((o) => ({ type_id: o.type.id, count: o.count }));
      return { ...r, openings: ops.filter((o) => o.type_id !== id), doors: 0, windows: 0 };
    });
    commit({ ...s, rooms, opening_types: s.opening_types!.filter((t) => t.id !== id) });
  };

  // Notulen 02 (Bukaan & Pagar): kartu seperti Ruangan; Edit membuka form dengan Simpan / Batal.
  const mouseDrag = useMouseDrag();
  const actionsBelow = useCardActionsBelow();
  /** Kartu yang diklik: daftar proyek pemakai spesifikasi ini. */
  const [useOf, setUseOf] = useState<string | null>(null);
  const usedType = useOf ? types.find((t) => t.id === useOf) : undefined;
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RabOpeningType | null>(null);
  // 28 Des: isian yang belum disimpan tidak hilang saat pindah kartu, pindah tab, atau panel ditutup (kecuali lewat Batal).
  const flush = () => {
    if (!draft) return;
    const old = cur().opening_types?.find((t) => t.id === draft.id);
    const { id, ...rest } = draft;
    if (old && JSON.stringify({ ...old, id: undefined }) !== JSON.stringify({ ...draft, id: undefined })) setType(id, rest);
  };
  const flushRef = React.useRef(flush);
  React.useEffect(() => {
    flushRef.current = flush;
  });
  // Pindah jenis (Pintu ke Jendela, dst.) atau panel ditutup.
  const kindKey = `${kinds?.join() ?? ''}${garage}`;
  React.useEffect(
    () => () => {
      flushRef.current();
      setEditId(null);
      setDraft(null);
    },
    [kindKey],
  );
  const startEdit = (t: RabOpeningType) => {
    flush();
    setEditId(t.id);
    setDraft({ ...t });
  };
  const putDraft = (p: Partial<RabOpeningType>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const saveDraft = () => {
    if (draft) {
      const { id, ...rest } = draft;
      setType(id, rest);
    }
    setEditId(null);
    setDraft(null);
  };
  const cancelDraft = () => {
    setEditId(null);
    setDraft(null);
  };

  const typeUsed = (id: string) => installed.get(id) ?? 0;

  const renderVariantControls = (t: RabOpeningType, put: (p: Partial<RabOpeningType>) => void = (p) => setType(t.id, p)) => {
    const hand: SwingHand = t.swing_hand || 'LEFT';
    const dir: SwingDir = t.swing_dir || 'IN';
    if (t.kind === 'ROSTER') return null;
    if (isGarage(t)) {
      const v: DoorVariant = t.door_variant || 'SECTIONAL';
      const p = swingParts(t);
      const cls = 'h-8 min-w-0 max-w-full rounded-control border border-slate-200 bg-white px-2 text-xs text-slate-700';
      return (
        <div className="flex flex-wrap items-center gap-1.5 text-xs" data-testid="garage-controls">
          <select aria-label={`Model ${t.code}`} disabled={readOnly} value={v} onChange={(e) => put({ door_variant: e.target.value as DoorVariant })} className={`${cls} font-medium text-slate-800`} data-testid="garage-variant">
            {Object.entries(GARAGE_MODEL).map(([k, s]) => (
              <option key={k} value={k}>
                {s}
              </option>
            ))}
          </select>
          {v !== 'ROLLING' && !isPanel(t) && (
            <select aria-label={`Tampilan panel ${t.code}`} disabled={readOnly} value={t.garage} onChange={(e) => put({ garage: e.target.value as GaragePanel })} className={cls} data-testid="garage-panel">
              {Object.entries(GARAGE_PANEL).map(([k, s]) => (
                <option key={k} value={k}>
                  Panel: {s}
                </option>
              ))}
            </select>
          )}
          {p.hand && (
            <select aria-label={`Arah ${t.code}`} disabled={readOnly} value={hand} onChange={(e) => put({ swing_hand: e.target.value as SwingHand })} className={cls} data-testid="garage-hand">
              <option value="LEFT">Geser Kiri</option>
              <option value="RIGHT">Geser Kanan</option>
            </select>
          )}
          {p.dir && (
            <select aria-label={`Buka ${t.code}`} disabled={readOnly} value={dir} onChange={(e) => put({ swing_dir: e.target.value as SwingDir })} className={cls} data-testid="garage-dir">
              <option value="IN">{p.slide || isOverhead(v) ? 'Rel di Dalam Ruangan' : 'Ke Dalam'}</option>
              <option value="OUT">{p.slide || isOverhead(v) ? 'Rel di Luar Ruangan' : 'Ke Luar'}</option>
            </select>
          )}
        </div>
      );
    }
    if (t.kind === 'PINTU' || t.kind === 'PAGAR') {
      // Revisi 14 Des: pagar memakai pilihan tampilan yang sama dengan pintu (warna berbeda di denah).
      const isGate = t.kind === 'PAGAR';
      const variant: DoorVariant = t.door_variant || 'SWING';
      if (isGate && !t.door_variant)
        return (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <select
              aria-label={`Model ${t.code}`}
              disabled={readOnly}
              value=""
              onChange={(e) => put({ door_variant: (e.target.value || undefined) as DoorVariant | undefined })}
              className="h-8 rounded-control border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800"
              data-testid="gate-variant"
            >
              <option value="">{isPanel(t) ? 'Panel tetap (tanpa daun)' : 'Pagar Teralis (tanpa daun)'}</option>
              <option value="SWING">Pagar Swing</option>
              <option value="SLIDING">Pagar Geser</option>
              <option value="BARN">Pagar Geser Gantung</option>
              <option value="DOUBLE_SWING">Pagar Double Swing</option>
              <option value="BIFOLD">Pagar Double Bifold (Lipat)</option>
              <option value="PIVOT">Pagar Single Swing (Engsel Atas-Bawah)</option>
            </select>
          </div>
        );
      return (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <select
            aria-label={`Model ${t.code}`}
            disabled={readOnly}
            value={variant}
            onChange={(e) => put({ door_variant: (e.target.value || undefined) as DoorVariant | undefined })}
            className="h-8 rounded-control border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800"
            data-testid={isGate ? 'gate-variant' : undefined}
          >
            {isGate && <option value="">{isPanel(t) ? 'Panel tetap (tanpa daun)' : 'Pagar Teralis (tanpa daun)'}</option>}
            <option value="SWING">{isGate ? 'Pagar' : 'Pintu'} Swing</option>
            <option value="SLIDING">{isGate ? 'Pagar' : 'Pintu'} Geser</option>
            <option value="BARN">{isGate ? 'Pagar Geser Gantung' : 'Barn Door (Sliding)'}</option>
            <option value="DOUBLE_SWING">{isGate ? 'Pagar Double Swing' : 'Double Swing Door'}</option>
            <option value="BIFOLD">{isGate ? 'Pagar Double Bifold (Lipat)' : 'Double Bifold Door (Lipat)'}</option>
            <option value="PIVOT">Single Swing (Engsel Frame Atas-Bawah)</option>
          </select>
          {variant !== 'DOUBLE_SWING' && variant !== 'BIFOLD' && (
            <select
              aria-label={`Arah ${t.code}`}
              disabled={readOnly}
              value={hand}
              onChange={(e) => put({ swing_hand: e.target.value as SwingHand })}
              className="h-8 rounded-control border border-slate-200 bg-white px-2 text-xs text-slate-700"
            >
              <option value="LEFT">{variant === 'SLIDING' || variant === 'BARN' ? 'Geser Kiri' : 'Swing Kiri'}</option>
              <option value="RIGHT">{variant === 'SLIDING' || variant === 'BARN' ? 'Geser Kanan' : 'Swing Kanan'}</option>
            </select>
          )}
          {variant !== 'SLIDING' && (
            <select
              aria-label={`Buka ${t.code}`}
              disabled={readOnly}
              value={dir}
              onChange={(e) => put({ swing_dir: e.target.value as SwingDir })}
              className="h-8 rounded-control border border-slate-200 bg-white px-2 text-xs text-slate-700"
            >
              <option value="IN">{variant === 'BARN' ? 'Daun di Dalam Ruangan' : variant === 'BIFOLD' ? 'Lipat ke Dalam' : 'Ke Dalam'}</option>
              <option value="OUT">{variant === 'BARN' ? 'Daun di Luar Ruangan' : variant === 'BIFOLD' ? 'Lipat ke Luar' : 'Ke Luar'}</option>
            </select>
          )}
        </div>
      );
    }
    const wv: WindowVariant = t.window_variant || 'STANDARD';
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <select
          aria-label={`Model ${t.code}`}
          disabled={readOnly}
          value={wv}
          onChange={(e) => put({ window_variant: e.target.value as WindowVariant, ...(e.target.value === 'CUSTOM' && !t.panes ? { panes: panesFrom(t) } : {}) })}
          className="h-8 rounded-control border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800"
        >
          <option value="STANDARD">Standar (3 Garis)</option>
          <option value="SWING_H">Swing Horizontal</option>
          <option value="SWING_V">Swing Vertikal (Top-Hung)</option>
          <option value="DOUBLE_SWING">Double Swing (Engsel Samping)</option>
          <option value="CUSTOM">Kustom (atur per kaca)</option>
        </select>
        {wv === 'SWING_H' && (
          <>
            <label className="inline-flex items-center gap-1 text-slate-600">
              Daun:
              <DraftNumber
                value={t.leaf_count || 1}
                disabled={readOnly}
                aria-label={`Jumlah daun ${t.code}`}
                onCommit={(v) => put({ leaf_count: Math.max(1, Math.min(6, Math.round(v) || 1)) })}
                className="h-8 w-12 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold"
              />
            </label>
            <select
              aria-label={`Mirror ${t.code}`}
              disabled={readOnly}
              value={hand}
              onChange={(e) => put({ swing_hand: e.target.value as SwingHand })}
              className="h-8 rounded-control border border-slate-200 bg-white px-2 text-xs text-slate-700"
            >
              <option value="LEFT">Swing Kiri</option>
              <option value="RIGHT">Swing Kanan</option>
            </select>
          </>
        )}
        {wv !== 'STANDARD' && wv !== 'CUSTOM' && (
          <select
            aria-label={`Buka ${t.code}`}
            disabled={readOnly}
            value={dir}
            onChange={(e) => put({ swing_dir: e.target.value as SwingDir })}
            className="h-8 rounded-control border border-slate-200 bg-white px-2 text-xs text-slate-700"
          >
            <option value="OUT">Ke Luar</option>
            <option value="IN">Ke Dalam</option>
          </select>
        )}
        <label className="inline-flex items-center gap-1 text-slate-600" title="Jendela yang kusen bawahnya di lantai memotong plint seperti pintu">
          <input type="checkbox" className="h-3.5 w-3.5 accent-primary" disabled={readOnly} checked={Boolean(t.to_floor)} onChange={(e) => put({ to_floor: e.target.checked || undefined })} data-testid="window-to-floor" />
          Mepet lantai
        </label>
        {/* Revisi 17 Des: elevasi (sisi bawah) & ambang atas (sisi atas) jendela dari lantai jadi, cm. */}
        {!t.to_floor && (
          <>
            <label className="inline-flex items-center gap-1 text-slate-600" title="Sisi bawah bolongan (kusen bawah) dari lantai/keramik jadi">
              Elevasi
              <DraftNumber
                value={Math.round(windowSill(site, t) * 100)}
                disabled={readOnly}
                aria-label={`Elevasi ${t.code} (cm)`}
                data-testid="window-sill"
                onCommit={(v) => put({ sill: Math.max(0, v) / 100 })}
                className="h-8 w-14 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold"
              />
              cm
            </label>
            <label className="inline-flex items-center gap-1 text-slate-600" title="Sisi atas bolongan (kusen atas) dari lantai jadi">
              Ambang atas
              <DraftNumber
                value={Math.round(windowHead(site, t) * 100)}
                disabled={readOnly}
                aria-label={`Ambang atas ${t.code} (cm)`}
                data-testid="window-head"
                onCommit={(v) => put({ sill: Math.max(0, v / 100 - holeH(t)) })}
                className="h-8 w-14 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold"
              />
              cm
            </label>
            <button
              type="button"
              disabled={readOnly || t.sill == null}
              className={`min-h-[32px] rounded-full border px-2.5 font-semibold ${t.sill == null ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
              onClick={() => put({ sill: undefined })}
              title={`Ambang atas jendela sejajar ambang atas pintu (${Math.round(headHeight(site) * 100)} cm)`}
              data-testid="window-snap-door"
            >
              Snap ambang pintu
            </button>
          </>
        )}
      </div>
    );
  };

  // 29 Des: daftar utama hanya tipe yang terpasang di proyek ini; yang baru dibuat tetap terlihat sampai panel ditutup.
  const [fresh, setFresh] = useState<string[]>([]);
  const installed = useMemo(() => installedCounts(site), [site]);
  const isShown = (t: RabOpeningType) => (installed.get(t.id) ?? 0) > 0 || fresh.includes(t.id) || editId === t.id;
  const shown = types.filter(isShown);
  const idle = types.filter((t) => !isShown(t));
  const useOther = (o: RabOpeningType) => {
    const s = withTypes(cur());
    const { prefix } = metaOf(o.kind);
    let k = 1;
    while (s.opening_types!.some((t) => t.code === `${prefix}${k}`)) k++;
    const t = { ...o, id: rabUid(), code: s.opening_types!.some((x) => x.code === o.code) ? `${prefix}${k}` : o.code };
    commit({ ...s, opening_types: [...s.opening_types!, t] });
    setFresh((l) => [...l, t.id]);
  };
  const renderCard = (t: RabOpeningType) => {
            if (editId === t.id && draft) {
              const d = draft;
              return (
                <div key={t.id} className="flex flex-col gap-2 rounded-card border-2 border-primary/60 bg-slate-50/60 p-3" data-testid="opening-edit">
                  <div className="flex items-end gap-2">
                    <label className={`${lbl} w-20 shrink-0`}>
                      Kode
                      <DraftText value={d.code} aria-label="Kode" onCommit={(v) => putDraft({ code: v || d.code })} className={`${field} h-9 font-bold`} />
                    </label>
                    <label className={`${lbl} min-w-0 flex-1`}>
                      Nama
                      <DraftText value={d.name} aria-label="Nama tipe" onCommit={(v) => putDraft({ name: v || d.name })} className={`${field} h-9`} />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className={lbl}>
                      Lebar (m)
                      <DraftNumber value={d.width} decimals={2} aria-label={`Lebar ${d.code}`} onCommit={(v) => v > 0 && putDraft({ width: v })} className={`${field} h-9 text-right`} />
                    </label>
                    <label className={lbl}>
                      Tinggi (m)
                      <DraftNumber value={d.height} decimals={2} aria-label={`Tinggi ${d.code}`} onCommit={(v) => v > 0 && putDraft({ height: v })} className={`${field} h-9 text-right`} />
                    </label>
                  </div>
                  <OpeningSizeNote t={d} />
                  {d.kind !== 'ROSTER' && (
                    <div className="flex items-center gap-2.5" data-testid="opening-model">
                      <OpeningThumb t={d} />
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="text-xs font-semibold text-slate-600">Model</span>
                        {renderVariantControls(d, putDraft)}
                      </div>
                    </div>
                  )}
                  {isCustom(d) && <WindowPaneEditor t={d} put={putDraft} readOnly={readOnly} />}
                  <LeafSplitField t={d} put={putDraft} readOnly={readOnly} />
                  {canPanel(d) && <PanelDesigner t={d} put={putDraft} readOnly={readOnly} />}
                  {(d.kind !== 'PAGAR' || !isPanel(d)) && <OpeningLookControls t={d} put={putDraft} readOnly={readOnly} />}
                  <div className="flex justify-end gap-2">
                    <button type="button" className={btnSecondary} onClick={cancelDraft} data-testid="opening-cancel">
                      Batal
                    </button>
                    <button type="button" className={btnPrimary} onClick={saveDraft} data-testid="opening-save">
                      <Check /> Simpan
                    </button>
                  </div>
                </div>
              );
            }
            const actions: CardAction[] = [
              { label: 'Edit', icon: <PencilLine />, aria: `Edit ${t.code}`, onClick: () => startEdit(t), testId: 'opening-edit-btn' },
              ...(drag && mouseDrag && !drag.disabled ? [{ label: drag.pick === t.id ? 'Batal pasang' : 'Pasang', icon: <DoorOpen />, aria: `Pasang ${t.code} di dinding`, onClick: () => drag.onPick(drag.pick === t.id ? null : t.id), testId: 'opening-place-btn' }] : []),
              { label: 'Hapus', icon: <Trash2 />, aria: `Hapus tipe ${t.code}`, danger: true, onClick: () => delType(t.id), testId: 'opening-del-btn' },
            ];
            return (
              <div key={t.id} className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white px-3 py-2 shadow-sm" data-testid="opening-card">
                <div className="flex items-center gap-2.5">
                  {drag && !readOnly && !mouseDrag && <OpeningGrip t={t} drag={drag} />}
                  <OpeningDragBody t={t} drag={readOnly ? undefined : drag} className="group flex min-w-0 flex-1 select-none items-center gap-2.5 rounded-control text-left" onClick={() => setUseOf(t.id)} title={drag && !readOnly ? 'Seret ke dinding untuk memasang, klik untuk melihat proyek yang memakainya' : 'Lihat proyek yang memakai spesifikasi ini'} data-testid="opening-uses">
                    <OpeningThumb t={t} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm font-semibold text-slate-900">
                        <span className="mr-0.5 inline-block rounded-control bg-[#fdf0c4] px-1.5 py-0.5 text-xs font-bold leading-tight text-[#7a5b00]" data-testid="opening-code">{t.code}</span> · {t.name}
                      </span>
                      {(isGarage(t) || isCustom(t) || isPanel(t)) && <span className="line-clamp-2 text-xs text-slate-600">{isPanel(t) ? `${t.kind === 'PINTU' ? `${modelLabel(t)} · ` : ''}${panelText(t.panel)}` : modelLabel(t)}</span>}
                      <span className="block text-xs text-slate-500">
                        Dipakai {typeUsed(t.id)} bh · <span className="font-semibold text-slate-700 underline decoration-slate-300 underline-offset-2 group-hover:decoration-slate-700">Lihat proyek</span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-sm font-bold tabular-nums text-slate-900">
                      {fmt(t.width)} × {fmt(t.height)} m
                    </span>
                  </OpeningDragBody>
                  {!readOnly && !actionsBelow && <CardMenu actions={actions} title={t.code} />}
                </div>
                {!readOnly && actionsBelow && <CardActionRow actions={actions} />}
              </div>
            );
  };

  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <DoorOpen className="h-4 w-4" /> {title ? `Tipe ${title}` : 'Bukaan & Pagar'}
        </h3>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            {addKinds.map((k) => (
              <button key={k} type="button" className={btnSecondary} onClick={() => addType(k)} data-testid={`add-type-${k}`}>
                <Plus /> {metaOf(k).label}
              </button>
            ))}
          </div>
        )}
      </div>
      {/* Notulen 02: judul toggle dipersingkat + deskripsi. */}
      <div className="flex items-start gap-3">
        <Toggle checked={site.deduct_openings} disabled={readOnly} label="Kurangi luas bukaan" onChange={(v) => commit({ ...cur(), deduct_openings: v })} />
        <span className="flex flex-col">
          <span className="text-xs font-semibold text-slate-800 sm:text-sm">Kurangi luas bukaan</span>
          <span className="text-xs text-slate-500">Luas pintu, jendela, pagar dan roster dipotong dari volume bata, plester, acian dan cat dinding.</span>
        </span>
      </div>
      {types.length === 0 && <p className="text-xs text-slate-500">Belum ada tipe {title.toLowerCase() || 'bukaan'}. Tipe yang dibuat bisa dipasang di dinding ruangan lewat Edit Ruangan.</p>}
      {drag && !readOnly && types.length > 0 && (
        <p className="text-xs text-slate-500" data-testid="opening-drag-hint">
          {drag.disabled ? 'Buka kunci edit dan pakai tampilan 2D atau 3D untuk memasang dengan cara diseret.' : drag.pick && types.some((t) => t.id === drag.pick) ? 'Klik dinding di denah atau 3D untuk memasangnya.' : mouseDrag ? 'Seret kartu ke dinding di denah atau 3D, atau klik Pasang lalu klik dindingnya.' : 'Seret titik-titik di kartu ke dinding di denah atau 3D, atau ketuk titik-titiknya lalu ketuk dindingnya.'}
        </p>
      )}
      {compact ? (
        <div className="flex flex-col gap-2" data-testid="opening-cards">
          {shown.map(renderCard)}
          {!shown.length && types.length > 0 && <p className="text-xs text-slate-500" data-testid="opening-none">Belum ada {title.toLowerCase() || 'bukaan'} terpasang di proyek ini.</p>}
          {idle.length > 0 && (
            <Fold key={`idle-${kindKey}`} title="Belum dipasang di proyek ini" n={idle.length} open={!shown.length} testId="opening-idle">
              {idle.map(renderCard)}
            </Fold>
          )}
          {!readOnly && kinds && <OtherOpenings key={`other-${kindKey}`} site={site} rabId={rabId} match={(t) => kinds.includes(t.kind) && isGarage(t) === garage} onUse={useOther} />}
        </div>
      ) : (
        <div className="flex flex-col gap-2 overflow-x-auto">
          <div className="grid min-w-[520px] grid-cols-[64px_minmax(0,1fr)_80px_80px_64px_40px] gap-2 text-xs font-semibold text-slate-500">
            <span>Kode</span>
            <span>Nama</span>
            <span className="text-right">Lebar (m)</span>
            <span className="text-right">Tinggi (m)</span>
            <span className="text-right">Dipakai</span>
            <span />
          </div>
          {types.map((t) => (
            <div key={t.id} className="flex flex-col gap-1.5 border-b border-slate-100 pb-2 last:border-0 last:pb-0">
              <div className="grid min-w-[520px] grid-cols-[64px_minmax(0,1fr)_80px_80px_64px_40px] items-center gap-2 text-sm">
                <DraftText value={t.code} disabled={readOnly} aria-label="Kode" onCommit={(v) => setType(t.id, { code: v || t.code })} className={`${field} font-bold`} />
                <DraftText value={t.name} disabled={readOnly} aria-label="Nama tipe" onCommit={(v) => setType(t.id, { name: v || t.name })} className={field} />
                <DraftNumber value={t.width} decimals={2} disabled={readOnly} aria-label={`Lebar ${t.code}`} onCommit={(v) => setType(t.id, { width: v })} className={`${field} text-right`} />
                <DraftNumber value={t.height} decimals={2} disabled={readOnly} aria-label={`Tinggi ${t.code}`} onCommit={(v) => setType(t.id, { height: v })} className={`${field} text-right`} />
                <span className="text-right text-xs text-slate-500">{typeUsed(t.id)} bh</span>
                {!readOnly ? (
                  <button type="button" aria-label={`Hapus tipe ${t.code}`} className={`${iconBtn} hover:bg-red-50 hover:text-red-700`} onClick={() => delType(t.id)}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : (
                  <span />
                )}
              </div>
              <div className="flex flex-col gap-1.5 pl-[72px]">
                <OpeningSizeNote t={t} />
                {renderVariantControls(t)}
                {isCustom(t) && <WindowPaneEditor t={t} put={(p) => setType(t.id, p)} readOnly={readOnly} />}
                <LeafSplitField t={t} put={(p) => setType(t.id, p)} readOnly={readOnly} />
                {canPanel(t) && <PanelDesigner t={t} put={(p) => setType(t.id, p)} readOnly={readOnly} />}
                {(t.kind !== 'PAGAR' || !isPanel(t)) && <OpeningLookControls t={t} put={(p) => setType(t.id, p)} readOnly={readOnly} />}
              </div>
            </div>
          ))}
        </div>
      )}
      {usedType && <OpeningProjects t={usedType} label={title || OPENING_KIND_META[usedType.kind].label} onClose={() => setUseOf(null)} />}
      <p className="text-xs text-slate-500">Pintu antar-ruangan cukup diisi di salah satu ruangan. Posisi & arah unit bukaan bisa digeser/di-mirror langsung di Editor DWG.</p>
    </section>
  );
}

/** Notulen 02 revisi: tutorial singkat menambah / menghapus titik (dots) ruangan di Editor DWG. */
function RoomDotsTutorial() {
  return (
    <details className="w-full rounded-control border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900" data-testid="room-dots-tutorial">
      <summary className="cursor-pointer font-semibold">Cara menambah titik (dots) ruangan</summary>
      <ol className="mt-1.5 list-decimal space-y-1 pl-4">
        <li>Buka Editor DWG, lalu klik ruangan yang ingin diubah sampai titik sudutnya (A, B, C, …) muncul.</li>
        <li>Tahan tombol <b>X</b> di keyboard, lalu <b>klik kiri</b> pada dinding ruangan itu. Titik baru muncul di posisi klik. Dinding tidak terhapus selama X ditahan.</li>
        <li>Geser titik baru untuk membentuk sisi miring atau ruangan lebih dari 4 sisi. Panjang tiap sisi bisa diisi di form ini.</li>
        <li>Untuk menghapus titik: tahan <b>X</b> lalu <b>klik kanan</b> pada titiknya.</li>
        <li>Di HP: buka Edit Ruangan, lalu pakai tombol <b>Tambah Dots</b> atau <b>Hapus Dots</b> di bawah gambar denah.</li>
      </ol>
    </details>
  );
}

/** Kepala kartu per lantai: kode lantai, jumlah, total luas, dan pembagian luas tiap ruangan. */
function FloorHead({ code, name, unit, sizes, open, onToggle }: { code: string; name: string; unit: string; sizes: { name: string; m2: number }[]; open: boolean; onToggle?: () => void }) {
  const total = sizes.reduce((a, r) => a + r.m2, 0);
  const Tag = onToggle ? 'button' : 'div';
  return (
    <Tag
      {...(onToggle ? { type: 'button' as const, onClick: onToggle, 'aria-expanded': open } : {})}
      className={`relative flex w-full flex-col gap-2 px-2.5 py-2.5 text-left ${open ? 'bg-slate-50' : ''} ${onToggle ? 'hover:bg-slate-50' : ''}`}
      data-testid={onToggle ? 'floor-toggle' : 'floor-head'}
    >
      {open && <span className="absolute inset-y-2 left-0 w-1 rounded-r bg-primary" aria-hidden />}
      <span className="flex w-full min-w-0 items-center gap-2">
        {onToggle && <Triangle className={`h-2 w-2 shrink-0 fill-current text-slate-600 transition-transform ${open ? 'rotate-180' : 'rotate-90'}`} aria-hidden />}
        <span className={`grid h-6 min-w-6 shrink-0 place-items-center rounded-control px-1 text-[0.6875rem] font-bold ${open ? 'bg-[#141414] text-[#fff]' : 'bg-slate-200 text-slate-700'}`}>{code}</span>
        <span className="min-w-0 truncate text-xs font-bold uppercase tracking-wide text-slate-900">{name}</span>
        <span className={`shrink-0 whitespace-nowrap text-xs ${open ? 'rounded-full border border-[#f2dc8a] bg-[#fdf3cf] px-2 py-0.5 font-semibold text-[#5c4500]' : 'ml-auto text-slate-500'}`}>
          {sizes.length} {unit}
        </span>
        <span className={`shrink-0 whitespace-nowrap text-sm font-bold tabular-nums text-slate-900 ${open ? 'ml-auto' : ''}`}>{fmt(total)} m²</span>
      </span>
      {open && total > 0 && (
        <span className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden data-testid="floor-share">
          {[...sizes].filter((r) => r.m2 > 0).sort((a, b) => b.m2 - a.m2).map((r, i) => (
            <span key={i} title={`${r.name} ${fmt(r.m2)} m²`} className={['bg-slate-300', 'bg-slate-900', 'bg-primary'][i % 3]} style={{ flex: `${r.m2} 0 0` }} />
          ))}
        </span>
      )}
    </Tag>
  );
}

/**
 * Revisi 10 Des malam: Kelola Lantai. Atas daftar = lantai paling bawah. Naik/turun menukar lantai beserta isinya.
 * Lantai paling bawah tidak memakai dak lantai (tidak bisa diberi void).
 */
function FloorManager({ site, readOnly, onSave, action }: { site: RabSiteModel; readOnly: boolean; onSave: (s: RabSiteModel) => void; action?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  // Revisi 11 Des: perubahan Kelola Lantai ditampung dulu (draft), baru diterapkan lewat tombol Simpan.
  const [draft, setDraft] = useState<RabSiteModel | null>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const cur = draft ?? site;
  const edit = (n: RabSiteModel) => setDraft(n);
  const list = floorList(cur);
  const count = (f: number) => cur.rooms.filter((r) => (r.floor ?? 1) === f).length;
  const delInfo = (f: number) => {
    const c = floorContents(cur, f);
    const parts = [c.rooms ? `${c.rooms} ruangan` : '', c.stairs ? `${c.stairs} tangga` : '', c.other ? `${c.other} objek lain (area, kolom, balok, pipa, catatan ...)` : ''].filter(Boolean);
    return parts.length ? parts.join(', ') : 'tidak ada isi';
  };
  return (
    <div className="flex flex-col gap-2" data-testid="floor-manager">
      <div className={`grid gap-2 ${action ? 'grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]' : ''}`}>
        <button type="button" className="flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 rounded-control border border-slate-200 bg-white px-1.5 text-[0.8125rem] font-semibold text-slate-900 shadow-sm hover:bg-slate-50" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="floor-manager-toggle">
          <Layers className="h-4 w-4 shrink-0" />
          <span className="truncate">Kelola Lantai</span>
          <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-[#141414] px-1 text-[0.6875rem] font-bold tabular-nums text-[#fff]">{list.length}</span>
          <ChevronRight className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
        {action}
      </div>
      {draft && !open && <span className="self-start rounded-full bg-amber-100 px-2 py-0.5 text-[0.6875rem] font-bold text-amber-800">Perubahan lantai belum disimpan</span>}
      {open && (
      <div className="rounded-control border border-slate-200 bg-white px-3 py-2 text-xs">
      <p className="mt-1 text-slate-500">Urutan dari bawah ke atas: baris paling atas = lantai paling bawah (tanpa dak lantai, tidak bisa diberi void).</p>
      <div className="mt-2 flex flex-col gap-1.5">
        {list.map((f, i) => (
          <div key={f} className="flex flex-col gap-1" data-testid="floor-row">
            <div className="flex items-center gap-1.5">
              <span className="w-5 text-right font-bold tabular-nums text-slate-500">{i + 1}.</span>
              <DraftText value={floorName(cur, f)} disabled={readOnly} onCommit={(v) => edit(renameFloor(cur, f, v))} className="h-8 min-w-0 flex-1 rounded-control border border-slate-200 bg-white px-2" aria-label={`Nama lantai ${i + 1}`} />
              {isRooftopFloor(cur, f) ? (
                <span className="w-14 shrink-0 font-semibold text-violet-700" title="Rooftop selalu paling atas dan tidak bisa dipindah" data-testid="floor-rooftop-tag">
                  Rooftop
                </span>
              ) : (
                <span className="w-14 shrink-0 text-slate-500">{count(f)} ruang</span>
              )}
              {!readOnly && (
                <>
                  <button type="button" className={iconBtn} disabled={i === 0 || isRooftopFloor(cur, f) || isRooftopFloor(cur, list[i - 1])} aria-label={`Pindah ${floorName(cur, f)} ke atas daftar`} title="Ke atas daftar (lebih bawah)" onClick={() => edit(moveFloor(cur, f, -1))}>
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button type="button" className={iconBtn} disabled={i === list.length - 1 || isRooftopFloor(cur, f) || isRooftopFloor(cur, list[i + 1])} aria-label={`Pindah ${floorName(cur, f)} ke bawah daftar`} title="Ke bawah daftar (lebih atas)" onClick={() => edit(moveFloor(cur, f, 1))}>
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button type="button" className={`${iconBtn} hover:!bg-red-50 hover:!text-red-600`} disabled={list.length <= 1} aria-label={`Hapus ${floorName(cur, f)}`} title={list.length <= 1 ? 'Minimal harus ada 1 lantai' : 'Hapus lantai ini'} onClick={() => setConfirmDel(f)} data-testid="floor-del">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
            {confirmDel === f && (
              <div className="ml-6 flex flex-col gap-1.5 rounded-control border border-red-200 bg-red-50 p-2 text-red-800" role="alertdialog" data-testid="floor-del-confirm">
                <span>
                  Hapus <b>{floorName(cur, f)}</b> beserta seluruh isinya ({delInfo(f)})? Lantai di atasnya akan turun satu nomor.
                </span>
                <div className="flex gap-2">
                  <button type="button" className="rounded-full bg-red-600 px-3 py-1 font-semibold text-white hover:bg-red-700" data-testid="floor-del-yes" onClick={() => { edit(deleteFloor(cur, f)); setConfirmDel(null); }}>
                    Ya, hapus
                  </button>
                  <button type="button" className="rounded-full border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50" onClick={() => setConfirmDel(null)}>
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {!readOnly && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className="rounded-full border border-slate-200 px-3 py-1 font-semibold hover:bg-slate-50" data-testid="floor-add-basement" onClick={() => edit(addFloorTo(cur, 'bottom').site)}>
            + Basement
          </button>
          <button type="button" className="rounded-full border border-slate-200 px-3 py-1 font-semibold hover:bg-slate-50" data-testid="floor-add-top" onClick={() => edit(addFloorTo(cur, 'top').site)}>
            + Lantai
          </button>
          {!cur.rooftop && (
            <button type="button" className="rounded-full border border-violet-200 px-3 py-1 font-semibold text-violet-700 hover:bg-violet-50" data-testid="floor-add-rooftop" onClick={() => edit(addRooftop(cur))}>
              + Rooftop
            </button>
          )}
          {!cur.rooftop && (
            <button type="button" className="rounded-full border border-violet-200 px-3 py-1 font-semibold text-violet-700 hover:bg-violet-50" data-testid="floor-add-roof" title="Atap menumpu langsung di ring balok lantai teratas, tanpa dak rooftop" onClick={() => edit(addRooftop(cur, true))}>
              + Atap (tanpa dak)
            </button>
          )}
          <span className="flex-1" />
          {draft && (
            <button type="button" className="rounded-full border border-slate-300 px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50" data-testid="floor-cancel" onClick={() => { setDraft(null); setConfirmDel(null); }}>
              Batal
            </button>
          )}
          <button type="button" className={`${btnPrimary} !min-h-[30px] !px-3 !text-xs`} disabled={!draft} data-testid="floor-save" onClick={() => { if (draft) onSave(draft); setDraft(null); setConfirmDel(null); }}>
            Simpan
          </button>
        </div>
      )}
      </div>
      )}
    </div>
  );
}

export function RoomsListSection({
  site,
  readOnly,
  onSave,
  compact = false,
  addNonce = 0,
  addFloor,
  focusId,
  mode = 'rooms',
  soloId,
  onSoloDone,
  onOpenEdit,
}: {
  /** Revisi 16 Des sore (HP): tombol Edit pada kartu ruangan membuka halaman penuh Edit Ruangan (bukan form di panel bawah). */
  onOpenEdit?: (id: string) => void;
  /** Revisi 16 Des (HP): tampilkan hanya form Edit Ruangan untuk ruangan ini (halaman penuh Edit Ruangan). */
  soloId?: string | null;
  /** Dipanggil saat Simpan/Hapus ditekan di mode solo (kembali ke kanvas). */
  onSoloDone?: () => void;
  /** Revisi 10 Des malam: 'areas' = sub-tab Area (ruangan ber-area, ditambah Pengaturan Area). */
  mode?: 'rooms' | 'areas';
  site: RabSiteModel;
  readOnly: boolean;
  onSave: (next: RabSiteModel) => void;
  compact?: boolean;
  /** Notulen 02: tiap kali nilai ini naik, tambahkan ruangan baru (tombol "Tambah Ruangan" di rail Editor DWG). */
  addNonce?: number;
  /** Lantai untuk ruangan baru dari rail (kosong = ikut ruangan terakhir). */
  addFloor?: number | null;
  /** Notulen 02 (A.7): ruangan yang diklik di kanvas → langsung dibuka Edit Ruangan-nya. */
  focusId?: string | null;
}) {
  const { cur, commit } = useLatestSite(site, onSave);
  const actionsBelow = useCardActionsBelow();
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const [help, setHelp] = useState(false);
  const [roomTab, setRoomTab] = useState<Record<string, string | null>>({});
  /** Revisi 10 Des malam: titik yang bergeser saat panjang sisi diubah ("roomId:i" → start/end; bawaan end). */
  const [sideMove, setSideMove] = useState<Record<string, 'start' | 'end'>>({});
  const [sideFocus, setSideFocusLocal] = useState<SideFocus>(null);
  // Notulen 02 (A.7): daftar per lantai bisa digulung (editor DWG: tergulung bawaan).
  const [openFloors, setOpenFloors] = useState<Set<number>>(() => new Set());
  const floorOpen = (fl: number) => !compact || openFloors.has(fl);
  const toggleFloor = (fl: number) =>
    setOpenFloors((s) => {
      const n = new Set(s);
      if (n.has(fl)) n.delete(fl);
      else n.add(fl);
      return n;
    });

  const types = openingTypes(site);
  const withTypes = (s: RabSiteModel): RabSiteModel => (s.opening_types && s.opening_types.length ? s : { ...s, opening_types: openingTypes(s) });

  const setRoom = (id: string, p: Partial<RabRoom>) => commit({ ...cur(), rooms: cur().rooms.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  /** Tahap 3: ubah P/L ruangan bersisi miring = skala titik sudutnya searah sumbu itu. */
  const scalePoly = (r: RabRoom, key: 'width' | 'length', v: number): Partial<RabRoom> => {
    if (!hasPoly(r) || !(v > 0)) return {};
    const old = Number(r[key]) || 0;
    if (!(old > 0)) return {};
    const k = v / old;
    return { poly: r.poly!.map(([x, y]) => (key === 'width' ? [Math.round(x * k * 1000) / 1000, y] : [x, Math.round(y * k * 1000) / 1000]) as [number, number]) };
  };
  const setOpenings = (r: RabRoom, list: RabRoomOpening[]) => {
    const s = withTypes(cur());
    commit({ ...s, rooms: s.rooms.map((x) => (x.id === r.id ? { ...x, openings: list, doors: 0, windows: 0 } : x)) });
  };
  const currentOpenings = (r: RabRoom): RabRoomOpening[] => {
    const fresh = cur().rooms.find((x) => x.id === r.id) || r;
    if (fresh.openings) return fresh.openings.map((o) => ({ ...o }));
    return roomOpenings(fresh, cur()).map((o) => ({ type_id: o.type.id, count: o.count }));
  };
  const removeRoom = (id: string) => commit({ ...cur(), rooms: cur().rooms.filter((x) => x.id !== id) });
  const closeRoom = (id: string) =>
    setOpenIds((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });

  const addRoom = (floorOverride?: number | null) => {
    const s = withTypes(cur());
    const last = floorOverride !== undefined ? s.rooms.filter((r) => (r.floor ?? 1) === (floorOverride ?? 1)).pop() ?? s.rooms[s.rooms.length - 1] : s.rooms[s.rooms.length - 1];
    const door = s.opening_types!.find((t) => t.kind === 'PINTU' && !t.garage);
    const win = s.opening_types!.find((t) => t.kind === 'JENDELA');
    const id = rabUid();
    commit({
      ...s,
      rooms: [
        ...s.rooms,
        {
          id,
          name: `Ruang ${s.rooms.length + 1}`,
          floor: floorOverride !== undefined ? floorOverride : last?.floor ?? null,
          unit_type_id: last?.unit_type_id ?? null,
          length: 3,
          width: 3,
          height: last?.height || 3,
          sides: [...NEW_ROOM_SIDES],
          doors: 0,
          windows: 0,
          openings: [...(door ? [{ type_id: door.id, count: 1 }] : []), ...(win ? [{ type_id: win.id, count: 1 }] : [])],
        },
      ],
    });
    setOpenIds(new Set([id]));
    setOpenFloors((f) => new Set(f).add((floorOverride !== undefined ? floorOverride : last?.floor) ?? 1));
  };
  const handledNonce = useRef(addNonce);
  useEffect(() => {
    if (addNonce === handledNonce.current) return;
    handledNonce.current = addNonce;
    if (!readOnly) addRoom(addFloor === undefined ? undefined : addFloor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addNonce]);
  // Ruangan yang baru digambar baru ada di denah satu langkah setelah dipilih.
  const focusReady = !!focusId && site.rooms.some((x) => x.id === focusId);
  useEffect(() => {
    if (!focusId) return;
    const r = cur().rooms.find((x) => x.id === focusId);
    if (!r) return;
    setOpenFloors((s) => new Set(s).add(r.floor ?? 1));
    if (!readOnly) setOpenIds(new Set([focusId]));
    setTimeout(() => document.querySelector(`[data-room-id="${focusId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, focusReady]);

  const moveRoom = (id: string, dir: -1 | 1) => {
    const list = [...cur().rooms];
    const i = list.findIndex((r) => r.id === id);
    const fl = list[i].floor ?? 1;
    let j = i + dir;
    while (j >= 0 && j < list.length && (list[j].floor ?? 1) !== fl) j += dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    commit({ ...cur(), rooms: list });
  };

  const isAreas = mode === 'areas';
  const mine = useMemo(() => site.rooms.filter((r) => !!r.area === isAreas), [site.rooms, isAreas]);
  const addArea = (kind: RabAreaKind) => {
    const s = withTypes(cur());
    const id = rabUid();
    const fl = addFloor ?? 1;
    const size = kind === 'GARASI' ? { w: 3, h: 5.5 } : kind === 'TOPIAN' ? { w: 3, h: 1.2 } : { w: 4, h: 3 };
    // Letak bawaan: kanan bawah bangunan lantai ini.
    const pos = layoutSite(s);
    let x1 = 0;
    let y1 = 0;
    s.rooms.filter((r) => (r.floor ?? 1) === fl).forEach((r) => {
      const rc = pos.get(r.id);
      if (rc) {
        x1 = Math.max(x1, rc.x + rc.w);
        y1 = Math.max(y1, rc.y + rc.h);
      }
    });
    const n = s.rooms.filter((r) => r.area?.kind === kind).length + 1;
    commit({
      ...s,
      rooms: [
        ...s.rooms,
        { id, name: `${AREA_KIND_LABEL[kind]} ${n}`, floor: fl, unit_type_id: null, width: size.w, length: size.h, height: 3, sides: ['TERBUKA', 'TERBUKA', 'TERBUKA', 'TERBUKA'], doors: 0, windows: 0, ...(s.dak_lantai && fl > Math.min(...s.rooms.map((r) => r.floor ?? 1)) && kind !== 'TOPIAN' && kind !== 'ATAP' ? {} : { slab: false }), x: Math.round((x1 + 1) * 100) / 100, y: Math.round(y1 * 100) / 100, area: { kind } },
      ],
    });
    setOpenIds(new Set([id]));
    setOpenFloors((f) => new Set(f).add(fl));
  };

  const floors = useMemo(() => {
    const m = new Map<number, RabRoom[]>();
    mine.forEach((r) => m.set(r.floor ?? 1, [...(m.get(r.floor ?? 1) || []), r]));
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [mine]);

  const unitSelect = (value: string | null, onChange: (v: string | null) => void, label: string) =>
    site.unit_types.length > 0 && (
      <label className={lbl}>
        {label}
        <select className={field} disabled={readOnly} value={value || ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Semua / tunggal</option>
          {site.unit_types.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ×{u.count}
            </option>
          ))}
        </select>
      </label>
    );

  /** Halaman Ruangan & Ukuran saja; di panel Editor DWG denahnya sudah terlihat di sebelahnya. */
  const shots = useMemo(() => (compact || soloId ? null : roomShots(site)), [compact, soloId, site]);

  const collapsedRoom = (r: RabRoom, idx: number, count: number) => {
    const q = roomQty(r, site);
    // Notulen 02 (C): Edit & Hapus di menu hamburger (layar lebar) atau di bawah data (≤ 1920 px); ikon Print dihapus
    // (pengaturan ikut ekspor tetap ada di jendela Unduh PDF).
    const actions: CardAction[] = [
      { label: 'Edit', icon: <PencilLine />, aria: `Edit ${r.name}`, onClick: () => (onOpenEdit ? onOpenEdit(r.id) : setOpenIds((s) => new Set(s).add(r.id))) },
      // Revisi 14 Des: salin struktur & tampilan; tempel dengan Ctrl+V di kanvas Editor DWG (lantai yang dibuka).
      { label: 'Salin', icon: <Copy />, aria: `Salin ${r.name}`, testId: 'room-copy', onClick: () => copyRoom(cur(), r.id) },
      { label: 'Hapus', icon: <Trash2 />, aria: `Hapus ${r.name}`, danger: true, onClick: () => removeRoom(r.id) },
    ];
    const eye = (
      <button type="button" aria-label={`Tampilkan ${r.name} di kanvas`} aria-pressed={!r.view_hidden} title={r.view_hidden ? 'Tersembunyi dari kanvas & ekspor (hitungan tetap)' : 'Tampil di kanvas'} data-testid="room-view-toggle" className={`${iconBtn} ${r.view_hidden ? 'text-slate-300' : ''}`} onClick={() => setRoom(r.id, { view_hidden: !r.view_hidden || undefined })}>
        {r.view_hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    );
    return (
      <div key={r.id} className={`flex flex-col gap-2 bg-white px-2 py-2 ${soloId ? 'rounded-card border border-slate-200 shadow-sm' : ''}`} data-testid="room-collapsed" data-room-id={r.id}>
        <div className="flex items-center gap-2">
          {!readOnly && (
            <div className="flex flex-col">
              <button type="button" aria-label={`Naikkan ${r.name}`} className="grid h-6 w-7 place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30" disabled={idx === 0} onClick={() => moveRoom(r.id, -1)}>
                <ChevronUp className="h-4 w-4" />
              </button>
              <button type="button" aria-label={`Turunkan ${r.name}`} className="grid h-6 w-7 place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30" disabled={idx === count - 1} onClick={() => moveRoom(r.id, 1)}>
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>
          )}
          {shots?.get(r.id) && <RoomThumb shot={shots.get(r.id)!} name={r.name} />}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-slate-900">{r.name}</div>
            <div className="text-xs tabular-nums text-slate-500">
              {floorName(site, r.floor ?? 1)} · {sizeText(r)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="whitespace-nowrap text-right text-sm font-bold tabular-nums text-slate-900">{fmt(q.LANTAI)} m²</div>
            {!readOnly && (
              <div className="flex">
                {eye}
                {!actionsBelow && <CardMenu actions={actions} title={r.name} />}
              </div>
            )}
          </div>
        </div>
        {!readOnly && actionsBelow && <CardActionRow actions={actions} />}
      </div>
    );
  };

  const openRoom = (r: RabRoom) => {
    const q = roomQty(r, site);
    const placed = placeOpenings(site);
    const stepCm = Math.max(1, Math.round(Number(site.opening_step_cm) || 10));
    return (
      <div key={r.id} className="flex flex-col gap-3 rounded-card border-2 border-primary/60 bg-slate-50/60 p-3" data-testid="room-open" data-room-id={r.id}>
        {/* Judul ruangan + badge Bentuk sejajar (Notulen 02 A.4) */}
        <div className="flex items-end gap-2">
          <label className={`${lbl} flex-1`}>
            {r.area ? "Nama area" : "Nama ruangan"}
            <DraftText value={r.name} disabled={readOnly} onCommit={(v) => setRoom(r.id, { name: v || r.name })} className={field} aria-label="Nama ruangan" />
          </label>
          <span className="mb-1.5 shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700" data-testid="room-shape-badge">
            {isMultiSide(r) ? `${sideCount(r)} sisi · ${fmt(roomArea(r))} m²` : hasPoly(r) ? `Sisi miring · ${fmt(roomArea(r))} m²` : `Kotak · ${fmt(roomArea(r))} m²`}
          </span>
        </div>

        {/* Ringkasan kuantitas tepat di bawah nama */}
        <dl className={compact ? 'grid grid-cols-2 gap-1.5' : 'grid grid-cols-2 gap-1.5 sm:grid-cols-4'} data-testid="room-qty-summary">
          {(
            [
              isRooftopRoom(site, r) ? ['Dak', Math.max(0, roomArea(r) - roomVoidArea(r)), 'm²'] : ['Lantai', q.LANTAI, 'm²'],
              ['Bata', q.BATA, 'm²'],
              ['Plester/cat', q.PLESTER, 'm²'],
              ['Keliling', q.KELILING, "m'"],
            ] as [string, number, string][]
          ).map(([k, v, u]) => (
            <div key={k} className="flex items-baseline justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-2.5 py-1.5">
              <dt className="text-xs text-slate-500">{k}</dt>
              <dd className="whitespace-nowrap text-sm font-bold tabular-nums text-slate-900">
                {fmt(v)} <span className="text-xs font-normal text-slate-500">{u}</span>
              </dd>
            </div>
          ))}
        </dl>

        {/* Letak: lantai & elevasi sejajar. Elevasi dari muka tanah; Lt. atas ikut naik bila Lt. 1 naik. */}
        <FormBox title="Letak" testId="room-elev-row">
          <div className={`grid grid-cols-2 gap-2 ${!compact && site.unit_types.length > 0 ? 'sm:grid-cols-3' : ''}`}>
            <label className={lbl}>
              Lantai
              <select value={r.floor ?? 1} disabled={readOnly} onChange={(e) => setRoom(r.id, { floor: Number(e.target.value) })} className={field} aria-label="Lantai" data-testid="room-floor-select">
                {floorList(site).map((f) => (
                  <option key={f} value={f}>
                    {floorName(site, f)}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Elevasi lantai
              <WithUnit unit="cm">
                <DraftNumber
                  value={roomElevCm(site, r)}
                  decimals={0}
                  disabled={readOnly}
                  onCommit={(v) => commit(setRoomsElevCm(site, [r.id], v))}
                  className={`${field} !h-11 !pr-9 text-right`}
                  title="Tinggi lantai ruangan dari muka tanah"
                  aria-label="Elevasi lantai ruangan (cm dari tanah)"
                  data-testid="room-elev"
                />
              </WithUnit>
            </label>
            {site.unit_types.length > 0 && <div className={compact ? 'col-span-2' : 'col-span-2 sm:col-span-1'}>{unitSelect(r.unit_type_id, (v) => setRoom(r.id, { unit_type_id: v }), 'Tipe unit')}</div>}
          </div>
          <p className="text-xs leading-snug text-slate-500">
            Elevasi diukur dari tanah. {floorKey(r) === floorsOf(site)[0] ? 'Shift + klik beberapa ruangan di denah untuk mengaturnya sekaligus.' : 'Otomatis mengikuti lantai di bawahnya; ubah bila ruangan ini beda.'}
          </p>
        </FormBox>

        {sizedPerSide(r) ? (
          /* Notulen 02 (A.2): ruangan bukan 4 sisi → input panjang tiap sisi A-B, B-C, ... 26 Des: juga 4 sisi yang sudutnya tidak 90°. */
          <FormBox title="Ukuran" testId="room-side-lengths">
            {isMultiSide(r) ? (
              <>
                <span className="text-xs text-slate-500">Geser titik sudut di Editor DWG untuk sisi miring. X + klik kiri dinding = tambah titik; X + klik kanan titik = hapus titik.</span>
                <RoomDotsTutorial />
              </>
            ) : (
              <span className="text-xs text-slate-500" data-testid="side-length-note">Sudut ruangan ini tidak semuanya 90°, jadi ukurannya diisi per sisi. Bila semua sudut kembali 90°, isiannya menjadi Panjang dan Lebar lagi.</span>
            )}
            <div className="grid grid-cols-2 gap-2">
              {naturalSideLens(r).map((L, i, arr) => {
                const nm = sideName(i, arr.length);
                const [d0, d1] = nm.split('-');
                const movStart = sideMove[`${r.id}:${i}`] === 'start';
                return (
                <label
                  key={i}
                  className={`${lbl} rounded-control p-1 transition-shadow ${sideFocus?.roomId === r.id && sideFocus.side === i ? 'outline outline-1 outline-amber-400 bg-amber-50/60' : ''}`}
                  onFocus={() => {
                    setSideFocusLocal({ roomId: r.id, side: i });
                    emitSideFocus({ roomId: r.id, side: i });
                  }}
                  onBlur={() => {
                    setSideFocusLocal(null);
                    emitSideFocus(null);
                  }}
                  data-testid="side-length-field"
                >
                  <span className="flex items-center gap-1">
                    <span className="flex-1">Panjang {nm} (m)</span>
                    {!readOnly && (
                      <span className="inline-flex overflow-hidden rounded-full border border-slate-200 text-[0.625rem]" role="radiogroup" aria-label={`Titik yang bergeser saat ${nm} diubah`} title="Titik yang bergeser saat panjang diubah" data-testid="side-move">
                        {[d0, d1].map((dl, k) => {
                          const on = k === 0 ? movStart : !movStart;
                          return (
                            <button key={dl} type="button" role="radio" aria-checked={on} className={`px-1.5 py-0.5 font-bold ${on ? 'bg-primary text-primary-fg' : 'bg-white text-slate-500 hover:bg-slate-50'}`} onClick={(e) => { e.preventDefault(); setSideMove((m) => ({ ...m, [`${r.id}:${i}`]: k === 0 ? 'start' : 'end' })); }}>
                              {dl}
                            </button>
                          );
                        })}
                      </span>
                    )}
                  </span>
                  <DraftNumber
                    value={Math.round(L * 1000) / 1000}
                    decimals={2}
                    disabled={readOnly}
                    aria-label={`Panjang ${sideName(i, arr.length)}`}
                    onCommit={(v) => {
                      const rc = layoutSite(cur()).get(r.id);
                      if (rc) setRoom(r.id, setSideLength(r, rc, i, v, movStart));
                    }}
                    className={`${field} text-right`}
                  />
                </label>
                );
              })}
            </div>
            {!readOnly && (
              <button type="button" className="min-h-[32px] self-start rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50" onClick={() => setRoom(r.id, resetToBox(r))} data-testid="room-reset-box">
                Kembalikan kotak
              </button>
            )}
            <label className={lbl}>
              Tinggi
              <WithUnit unit="m">
                <DraftNumber value={r.height} decimals={2} disabled={readOnly} onCommit={(v) => setRoom(r.id, { height: v })} className={`${field} !pr-7 text-right`} aria-label="Tinggi" />
              </WithUnit>
            </label>
            <LowWallHint site={site} room={r} readOnly={readOnly} onSet={(h) => setRoom(r.id, { height: h })} />
          </FormBox>
        ) : (
          <FormBox title="Ukuran">
            <div className="grid grid-cols-[minmax(0,1fr)_2.25rem_minmax(0,1fr)_minmax(0,1fr)] items-end gap-1.5">
              <label className={lbl}>
                Panjang
                <WithUnit unit="m">
                  <DraftNumber value={r.length} decimals={2} disabled={readOnly} onCommit={(v) => setRoom(r.id, { length: v, ...scalePoly(r, 'length', v) })} className={`${field} !pr-6 text-right`} aria-label="Panjang" />
                </WithUnit>
              </label>
              <button
                type="button"
                disabled={readOnly}
                title="Tukar Panjang dan Lebar"
                aria-label="Tukar Panjang dan Lebar"
                data-testid="room-swap-pl"
                className="grid h-10 w-9 place-items-center rounded-control text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
                onClick={() => setRoom(r.id, { length: r.width, width: r.length, ...(hasPoly(r) ? { poly: undefined } : {}) })}
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
              <label className={lbl}>
                Lebar
                <WithUnit unit="m">
                  <DraftNumber value={r.width} decimals={2} disabled={readOnly} onCommit={(v) => setRoom(r.id, { width: v, ...scalePoly(r, 'width', v) })} className={`${field} !pr-6 text-right`} aria-label="Lebar" />
                </WithUnit>
              </label>
              <label className={lbl}>
                Tinggi
                <WithUnit unit="m">
                  <DraftNumber value={r.height} decimals={2} disabled={readOnly} onCommit={(v) => setRoom(r.id, { height: v })} className={`${field} !pr-6 text-right`} aria-label="Tinggi" />
                </WithUnit>
              </label>
            </div>
            <LowWallHint site={site} room={r} readOnly={readOnly} onSet={(h) => setRoom(r.id, { height: h })} />
          </FormBox>
        )}

        {!readOnly && <SizeClipRow site={site} room={r} onSite={commit} />}

        <FormBox
          title="Penempatan Dinding"
          testId="wall-placement"
          action={
            <button
              type="button"
              aria-label="Penjelasan sisi dinding"
              aria-expanded={help}
              onClick={() => setHelp((v) => !v)}
              title="Arti Luar, Dempet, dan lainnya"
              className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border ${help ? 'border-sky-300 bg-sky-100 text-sky-900' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}
            >
              <Info className="h-4 w-4" />
            </button>
          }
        >
          {help && (
            <div className={compact ? 'grid gap-2 rounded-card border border-sky-200 bg-sky-50 p-3 text-xs text-slate-700' : 'grid gap-2 rounded-card border border-sky-200 bg-sky-50 p-3 text-xs text-slate-700 sm:grid-cols-2 lg:grid-cols-4'} role="note">
              {SIDES.map((s) => (
                <div key={s}>
                  <div className="font-bold text-slate-900">{SIDE_LABEL[s]}</div>
                  <p>{SIDE_HELP[s]}</p>
                </div>
              ))}
              <div>
                <div className="font-bold text-slate-900">Sisi Terbuka</div>
                <p>Sisi tanpa dinding bata (mis. balkon/teras), diberi railing guardrail atau kaca. Atur di tab Finishing.</p>
              </div>
              <div>
                <div className="font-bold text-slate-900">Dinding Parapet</div>
                <p>Dinding rendah (tipe railing parapet, bawaan 15 cm × 1 m) di tepi balkon/rooftop. Masuk RAB sebagai parapet dan diberi plint.</p>
              </div>
            </div>
          )}
          <div className={compact ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-2 gap-2 sm:grid-cols-4'}>
            {roomSideLabels(r, site).map((label, i) => {
              const nm = SIDE_NAMES[i] ?? label;
              const side = i as number;
              const sLen = sideLen(r, i);
              const partial = Boolean(r.open_segments?.[side]?.length);
              // Revisi 16 Des: dropdown sisi & input T disorot kuning saat diedit (sisi ikut disorot di kanvas).
              const hot = sideFocus?.roomId === r.id && sideFocus.side === side;
              return (
                <label
                  key={nm}
                  className={`${lbl} rounded-control p-1 transition-shadow ${hot ? 'outline outline-1 outline-amber-400 bg-amber-50/60 [&_input]:border-amber-400 [&_select]:border-amber-400' : ''}`}
                  onFocus={() => {
                    setSideFocusLocal({ roomId: r.id, side });
                    emitSideFocus({ roomId: r.id, side });
                  }}
                  onBlur={() => {
                    setSideFocusLocal(null);
                    emitSideFocus(null);
                  }}
                  data-testid="side-place-field"
                  data-hot={hot ? '1' : undefined}
                >
                  <span className="flex items-center justify-between gap-1">
                    <span>
                      {label} ({fmt(sLen)} m)
                    </span>
                    {partial && (
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={(ev) => {
                          ev.preventDefault();
                          const nextSegs = { ...(r.open_segments || {}) };
                          delete nextSegs[side];
                          setRoom(r.id, { open_segments: Object.keys(nextSegs).length ? nextSegs : undefined });
                        }}
                        className="rounded bg-amber-100 px-1 text-[0.625rem] font-semibold text-amber-800 hover:bg-amber-200"
                        title="Klik untuk menutup kembali segmen terbuka"
                      >
                        sebagian
                      </button>
                    )}
                  </span>
                  <select
                    className={field}
                    disabled={readOnly}
                    value={placementOf(r, side, site)}
                    aria-label={`Sisi ${nm}`}
                    onChange={(e) => {
                      // Revisi 10 Des malam: "Sisi Terbuka" = sisi TERBUKA (tanpa bata) + railing/kaca. Revisi 14 Des: + "Dinding Parapet".
                      const v = e.target.value as SidePlacement;
                      // Sisi yang sebelumnya tertutup sebagian tetap mempertahankan segmen terbuka bila tetap berdinding.
                      const keep = v !== 'TERBUKA' && v !== 'SISI_TERBUKA' && v !== 'PARAPET' && r.sides[i] !== 'TERBUKA' ? { open_segments: r.open_segments } : undefined;
                      // Revisi 15 Des: dinding sharing ikut berubah di semua ruangan yang menempel.
                      commit(applySharedPlacement(cur(), r.id, side, v, keep));
                    }}
                  >
                    {isRooftopRoom(site, r) ? (
                      <>
                        {/* Revisi 15 Des: rooftop = Luar, Dempet Tetangga, Parapet, Railing (+ Tanpa dinding data lama). */}
                        <option value="LUAR">Luar</option>
                        <option value="DEMPET_TETANGGA">Dempet Tetangga</option>
                        <option value="PARAPET">Parapet</option>
                        <option value="SISI_TERBUKA">Railing</option>
                        {placementOf(r, side, site) === 'TERBUKA' && <option value="TERBUKA">Tanpa dinding</option>}
                        {placementOf(r, side, site) === 'DEMPET_RUANG' && <option value="DEMPET_RUANG">Dempet ruang</option>}
                      </>
                    ) : (
                      <>
                        {SIDES.map((s) => (
                          <option key={s} value={s}>
                            {SIDE_LABEL[s]}
                          </option>
                        ))}
                        <option value="SISI_TERBUKA">Sisi Terbuka (railing/kaca)</option>
                        <option value="PARAPET">Dinding Parapet</option>
                      </>
                    )}
                  </select>
                  {!r.area && !isRooftopRoom(site, r) && !r.open_edges?.[side] && (r.sides[i] === 'TERBUKA' || partial) && (
                    // Bukaan tanpa pintu: kosong = terbuka penuh; terisi = balok gantung + pasangan di atasnya.
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.6875rem] font-semibold text-slate-500">
                      Tinggi bukaan (cm)
                      <DraftNumber
                        value={Math.round((openHeadOf(r, side) ?? 0) * 100)}
                        disabled={readOnly}
                        aria-label={`Tinggi bukaan sisi ${nm}`}
                        data-testid={`side-open-head-${side}`}
                        className="h-8 w-20 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs tabular-nums"
                        onCommit={(v) => commit(setOpenHead(cur(), r.id, side, Math.max(0, v) / 100))}
                      />
                      <span className="w-full font-normal">{openHeadOf(r, side) ? `Balok gantung ${fmt(hangW(site) * 100)}×10 cm, pasangan di atasnya ${fmt(Math.max(0, (Number(r.height) || 0) - openHeadOf(r, side)! - OPEN_BEAM) * 100)} cm` : '0 = terbuka penuh, tanpa pasangan'}</span>
                    </span>
                  )}
                  {placementOf(r, side, site) === 'PARAPET' && r.open_edges?.[side] && (
                    // Revisi 16 Des: Parapet Dinding (bata + plester/aci + waterproof) atau Parapet Beton (P×L×T).
                    <select
                      className={`${field} mt-1 h-8 text-xs`}
                      disabled={readOnly}
                      value={parapetMatOf(resolveFinish(site, r.open_edges[side]))}
                      aria-label={`Material parapet sisi ${nm}`}
                      data-testid={`side-pmat-${side}`}
                      onChange={(e) => setRoom(r.id, { open_edges: { ...(r.open_edges || {}), [side]: { ...r.open_edges![side]!, pmat: e.target.value as ParapetMat } } })}
                    >
                      <option value="DINDING">Parapet Dinding</option>
                      <option value="BETON">Parapet Beton</option>
                    </select>
                  )}
                  {!isRooftopRoom(site, r) && placementOf(r, side, site) === 'PARAPET' && r.open_edges?.[side] && (
                    // QA 18 Des: tinggi Dinding Parapet per sisi ruangan (menimpa tinggi tipe railing parapet).
                    <span className="mt-1 inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold text-slate-500">
                      Tinggi parapet (cm)
                      <DraftNumber
                        value={Math.round((resolveFinish(site, r.open_edges[side])?.h ?? 1) * 100)}
                        disabled={readOnly}
                        aria-label={`Tinggi parapet sisi ${nm}`}
                        data-testid={`side-ph-${side}`}
                        className="h-8 w-20 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs tabular-nums"
                        onCommit={(v) => {
                          const h = Math.max(0, Math.min(1000, v)) / 100;
                          setRoom(r.id, { open_edges: { ...(r.open_edges || {}), [side]: { ...r.open_edges![side]!, h_custom: h > 0 ? h : undefined } } });
                        }}
                      />
                    </span>
                  )}
                  {isRooftopRoom(site, r) && (() => {
                    // Revisi 15 Des: tinggi -T (m) per sisi rooftop. Parapet/railing → tinggi finishing tepi; Luar/Tetangga → tinggi dinding sisi.
                    const pl = placementOf(r, side, site);
                    const edge = pl === 'PARAPET' || pl === 'SISI_TERBUKA';
                    const f = r.open_edges?.[side];
                    const val = edge ? resolveFinish(site, f)?.h ?? 1 : r.side_h?.[side] ?? (Number(r.height) || 0);
                    if (pl === 'TERBUKA') return null;
                    return (
                      <span className="mt-1 inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold text-slate-500">
                        T (m)
                        <DraftNumber
                          value={val}
                          decimals={2}
                          disabled={readOnly}
                          aria-label={`Tinggi sisi ${nm}`}
                          data-testid={`side-h-${side}`}
                          className="h-8 w-20 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs tabular-nums"
                          onCommit={(v) => {
                            const h = Math.max(0, Math.min(10, v));
                            if (edge && f) setRoom(r.id, { open_edges: { ...(r.open_edges || {}), [side]: { ...f, h_custom: h } } });
                            else setRoom(r.id, { side_h: { ...(r.side_h || {}), [side]: h } });
                          }}
                        />
                      </span>
                    );
                  })()}
                </label>
              );
            })}
          </div>
        </FormBox>

        {!isRooftopRoom(site, r) && site.rooftop && floorKey(r) === site.rooftop.floor && <TopRoofSettings room={r} readOnly={readOnly} onPatch={setRoom} />}

        {r.area && <AreaSettings value={r.area} w={Number(r.width) || 0} h={Number(r.length) || 0} readOnly={readOnly} hasDak={!!site.dak_lantai && areaHasDak(site, r)} onChange={(a) => setRoom(r.id, { area: a, ...(site.dak_lantai && !!a.opts?.dak !== !!r.area?.opts?.dak ? { slab: !!a.opts?.dak } : {}) })} />}

        {/* Revisi 15 Des: tab ikon (Pintu & Jendela terbuka bawaan). Rooftop: Rooftop, Void Kuda-kuda, Manhole, Dinding Tambahan, Sudut Radius, Pintu Jendela. */}
        {(() => {
          const roofRoom = isRooftopRoom(site, r);
          const bukaanTab =
            {
              id: 'bukaan',
              title: 'Pintu dan Jendela',
              icon: <DoorOpen />,
              badge: currentOpenings(r).length || undefined,
              content: (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-slate-500">Angka = jarak dari awal sisi (m); ‹ › menggeser {stepCm} cm (step diatur di popup pintu/jendela pada kanvas).</span>
          <div className="flex flex-col gap-2">
            {currentOpenings(r).map((o, idx) => {
              const t = types.find((x) => x.id === o.type_id);
              if (!t) return null;
              const side = o.side ?? defaultSide(r, t.kind);
              const patch = (p: Partial<RabRoomOpening>) =>
                setOpenings(
                  r,
                  currentOpenings(r)
                    .map((x, j) => (j === idx ? { ...x, ...p } : x))
                    .filter((x) => x.count > 0)
                );
              return (
                <div key={`${o.type_id}-${idx}`} className="relative flex w-full flex-wrap items-center gap-2 rounded-card border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm" data-testid="opening-chip">
                  {/* Revisi 10 Des malam: [ID / Nama] · [Posisi Dinding] · [Input posisi geser] */}
                  <div className={`flex flex-col pr-9 leading-tight ${compact ? 'w-full' : 'w-full sm:w-auto sm:min-w-[8rem] sm:flex-1 sm:pr-0'}`} data-testid="opening-chip-title">
                    <b className="text-sm text-slate-900">
                      {t.code}
                      {o.count > 1 && <span className="ml-1 font-semibold text-slate-500" title="Data lama: beberapa unit dalam satu baris">×{o.count}</span>}
                    </b>
                    <span className="truncate text-slate-500">
                      {t.name} · {fmt(t.width)}×{fmt(t.height)}
                    </span>
                  </div>
                  <select
                    aria-label={`Sisi ${t.code}`}
                    disabled={readOnly}
                    value={side}
                    onChange={(e) => patch({ side: Number(e.target.value) as RabRoomOpening['side'] })}
                    className="gk-xs min-w-0 flex-1 rounded-control border border-slate-200 bg-white px-2 sm:flex-none"
                    title="Posisi dinding tempat pintu/jendela"
                  >
                    {roomSideLabels(r, site).map((nm, i) => (
                      <option key={i} value={i} disabled={r.sides[i] === 'TERBUKA' && t.kind !== 'PAGAR'}>
                        {nm}
                      </option>
                    ))}
                  </select>
                  {(() => {
                    // Notulen 02 revisi: geser kiri-kanan + nominal jarak dari awal dinding (sama seperti di kanvas).
                    const po = placed.find((x) => x.room_id === r.id && x.opening_idx === idx && x.unit_idx === 0);
                    if (!po) return null;
                    const w0 = Math.max(0.1, po.b - po.a);
                    const fromA = Math.max(0, Math.round(((po.rev ? po.wall_b - po.b : po.a - po.wall_a)) * 1000) / 1000);
                    const maxOff = Math.max(0, po.wall_b - po.wall_a - w0);
                    const setOff = (off: number) => commit(patchOpeningPlacement(cur(), r.id, idx, 0, { offset: Math.max(0, Math.min(maxOff, Math.round(off * 1000) / 1000)) }));
                    return (
                      <span className="inline-flex items-center gap-0.5" data-testid="opening-nudge">
                        {!readOnly && (
                          <button type="button" aria-label={`Geser ${t.code} ke kiri ${stepCm} cm`} title={`Geser -${stepCm} cm`} className="grid h-6 w-6 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={() => setOff(fromA - stepCm / 100)}>
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <DraftNumber value={fromA} decimals={2} disabled={readOnly} onCommit={(v) => setOff(v)} className="h-8 w-16 rounded-control border border-slate-200 bg-white px-1.5 text-right tabular-nums" aria-label={`Jarak ${t.code} dari awal sisi (m)`} title="Jarak dari awal sisi (m)" />
                        {!readOnly && (
                          <button type="button" aria-label={`Geser ${t.code} ke kanan ${stepCm} cm`} title={`Geser +${stepCm} cm`} className="grid h-6 w-6 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={() => setOff(fromA + stepCm / 100)}>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </span>
                    );
                  })()}
                  {!readOnly && (
                    <button type="button" aria-label={`Hapus ${t.code}`} className={`absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-red-700 ${compact ? '' : 'sm:static'}`} onClick={() => setOpenings(r, currentOpenings(r).filter((_, j) => j !== idx))}>
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
            {!readOnly && (
              <div className="grid grid-cols-2 gap-2" data-testid="opening-add">
                {(['PINTU', 'JENDELA', 'GARASI', 'PAGAR', 'ROSTER'] as const).map((k) => {
                  // 27 Des: satu daftar per jenis, dari yang paling sempit.
                  const list = byWidth(types.filter((t) => (k === 'GARASI' ? isGarage(t) : t.kind === k && !isGarage(t))));
                  if (!list.length) return null;
                  const nm = k === 'GARASI' ? GARAGE_META.label : OPENING_KIND_META[k].label;
                  return (
                    <select
                      key={k}
                      aria-label={`Tambah ${nm.toLowerCase()}`}
                      data-testid={`opening-add-${k}`}
                      className="w-full min-w-0 rounded-control border border-dashed border-slate-300 bg-white px-3 text-sm"
                      value=""
                      onChange={(e) => {
                        const id = e.target.value;
                        if (!id) return;
                        // Notulen 02 (A.6): tiap pintu/jendela = 1 baris; tipe sama ditambah lagi sebagai baris baru.
                        setOpenings(r, [...currentOpenings(r), { type_id: id, count: 1 }]);
                      }}
                    >
                      <option value="">+ {nm}</option>
                      {list.map((t) => (
                        <option key={t.id} value={t.id}>
                          {fmt(t.width)} × {fmt(t.height)} m · {t.code} · {t.name}
                        </option>
                      ))}
                    </select>
                  );
                })}
              </div>
            )}
          </div>
        </div>
              ),
            };
          const railTab = { id: 'railing', title: 'Railing tepi (Sisi Terbuka & tepi void)', icon: <Fence />, content: <RoomRailingSection site={site} roomId={r.id} readOnly={readOnly} onSave={commit} /> };
          const dakTab = { id: 'dak', title: 'Ruangan Dak Lantai', icon: <Layers />, content: <RoomDotsPanel site={site} room={r} readOnly={readOnly} onPatch={setRoom} onSite={commit} /> };
          const dindingTab = { id: 'dinding', title: 'Dinding Tambahan', icon: <BrickWall />, badge: r.extra_walls?.length || undefined, content: <RoomExtraWallSection site={site} room={r} readOnly={readOnly} onSite={commit} /> };
          const lantaiTab = { id: 'lantai', title: 'Lantai & Plafon', icon: <PanelTopDashed />, content: <RoomFloorCeilingSection site={site} room={r} readOnly={readOnly} onSite={commit} /> };
          const lampN = (r.lamps || []).reduce((t, g) => t + lampCount(g), 0) + (r.leds?.length || 0);
          const interiorTab = { id: 'interior', title: 'Panel Kisi & Rak', icon: <LibraryBig />, badge: r.wall_decor?.length || undefined, content: <WallDecorSection site={site} room={r} readOnly={readOnly} onSite={commit} /> };
          const ornamenTab = { id: 'ornamen', title: 'Ornamen Dinding', icon: <DoorOpen />, badge: r.arches?.length || undefined, content: <ArchSection site={site} room={r} readOnly={readOnly} onSite={commit} /> };
          const kmTab = { id: 'km', title: 'Kamar Mandi', icon: <ShowerHead />, badge: (r.screens?.length || 0) + (r.niches?.length || 0) || undefined, content: <BathSection site={site} room={r} readOnly={readOnly} onSite={commit} /> };
          const listrikTab = { id: 'listrik', title: 'Kelistrikan', icon: <Lightbulb />, badge: lampN || undefined, content: <RoomElectricSection site={site} room={r} readOnly={readOnly} onSite={commit} /> };
          const catTab = { id: 'cat', title: 'Warna Cat', icon: <PaintRoller />, badge: r.paint ? '●' : undefined, content: <RoomPaintSection site={site} room={r} readOnly={readOnly} onSite={commit} /> };
          const radiusTab = { id: 'radius', title: roofRoom ? 'Sudut Radius' : 'Radius Sudut', icon: <Spline />, content: <RoomRadiusSection room={r} readOnly={readOnly} onPatch={setRoom} /> };
          const bentukTab = {
            id: 'bentuk',
            title: 'Panjang Sisi & Derajat Sudut',
            icon: <DraftingCompass />,
            content: (
              <RoomShapeSection site={site} room={r} readOnly={readOnly} onSite={commit}>
                {!isMultiSide(r) && <RoomDotsTutorial />}
              </RoomShapeSection>
            ),
          };
          const tabs = roofRoom
            ? [
                { id: 'roof', title: 'Rooftop', icon: <Home />, content: <RooftopRoofTab site={site} room={r} readOnly={readOnly} onSite={commit} /> },
                {
                  id: 'kuda',
                  title: 'Void Kuda-kuda',
                  icon: <Triangle />,
                  content: (
                    <RooftopKudaTab site={site} room={r} readOnly={readOnly} onSite={commit}>
                      <RoomRailingSection site={site} roomId={r.id} readOnly={readOnly} onSave={commit} />
                      <RoomDotsPanel site={site} room={r} readOnly={readOnly} onPatch={setRoom} onSite={commit} />
                    </RooftopKudaTab>
                  ),
                },
                { id: 'manhole', title: 'Manhole', icon: <SquareDashedBottom />, badge: (r.voids || []).filter((v) => v.kind === 'MANHOLE').length || undefined, content: <RooftopManholeTab site={site} room={r} readOnly={readOnly} onSite={commit} /> },
                dindingTab,
                catTab,
                radiusTab,
                { ...bukaanTab, title: 'Pintu Jendela' },
                bentukTab,
              ]
            : [
                bukaanTab,
                lantaiTab,
                ...(isBathRoom(r) ? [kmTab] : []),
                listrikTab,
                catTab,
                interiorTab,
                ornamenTab,
                railTab,
                dakTab,
                dindingTab,
                radiusTab,
                ...(floorKey(r) === floorsOf(site)[0]
                  ? [{ id: 'peil', title: 'Beda Peil / Lantai Miring', icon: <TrendingDown />, content: <RoomPeilSection site={site} room={r} readOnly={readOnly} sloofW={site.structure?.sloof_w} onPatch={setRoom} /> }]
                  : []),
                bentukTab,
              ];
          return (
            <RoomToolTabs
              open={roomTab[r.id] === undefined ? (roofRoom ? 'roof' : 'bukaan') : roomTab[r.id]}
              onOpen={(id) => setRoomTab((m) => ({ ...m, [r.id]: id }))}
              tabs={tabs}
            />
          );
        })()}

        <div className="flex flex-wrap items-center justify-end gap-3">
          {!readOnly && (
            <div className="flex gap-2">
              <button
                type="button"
                className={`${btnSecondary} text-red-700`}
                onClick={() => {
                  removeRoom(r.id);
                  if (soloId) onSoloDone?.();
                }}
              >
                <Trash2 /> Hapus
              </button>
              <button
                type="button"
                className={btnPrimary}
                onClick={() => {
                  closeRoom(r.id);
                  if (soloId) onSoloDone?.();
                }}
              >
                <Check /> Simpan
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  if (soloId) {
    const solo = site.rooms.find((x) => x.id === soloId);
    if (!solo) return null;
    return readOnly ? collapsedRoom(solo, 0, 1) : openRoom(solo);
  }

  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Building2 className="h-4 w-4" /> {isAreas ? 'Area' : 'Ruangan'}
        </h3>
        {!readOnly && isAreas && (
          <select aria-label="Tambah area" value="" onChange={(e) => e.target.value && addArea(e.target.value as RabAreaKind)} className="rounded-control border border-slate-200 bg-white px-3 text-sm font-semibold" data-testid="area-add">
            <option value="">+ Area…</option>
            {(Object.keys(AREA_KIND_LABEL) as RabAreaKind[]).map((k) => (
              <option key={k} value={k}>
                {AREA_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        )}
      </div>
      {!isAreas && (
        <FloorManager
          site={site}
          readOnly={readOnly}
          onSave={commit}
          action={
            !readOnly && (
              <button type="button" className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-control bg-[#141414] px-3 text-sm font-semibold text-[#fff] hover:bg-[#262626]" onClick={() => addRoom()} data-testid="room-add">
                <Plus className="h-4 w-4 text-primary" /> Ruangan
              </button>
            )
          }
        />
      )}
      {isAreas && mine.length === 0 && (
        <p className="rounded-card border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
          Belum ada area. Tambahkan Parkir, Taman, Garasi, Balkon, Rooftop, Atap, atau Topian/Kanopi Beton. Area memakai form yang sama dengan Ruangan; sisi bawaannya Tanpa Dinding.
        </p>
      )}
      {!isAreas && mine.length === 0 && (
        <p className="rounded-card border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
          Belum ada ruangan. Tambahkan ruangan dengan panjang × lebar × tinggi, lalu tandai sisi yang menghadap luar.
        </p>
      )}
      {floors.map(([fl, list]) => (
        <div key={fl} className="overflow-clip rounded-card border border-slate-200 bg-white shadow-sm" data-testid="floor-group">
          <FloorHead
            code={isRooftopFloor(site, fl) ? 'RT' : fl < 1 ? `B${1 - fl}` : `L${fl}`}
            name={floorName(site, fl)}
            unit={isAreas ? 'area' : 'ruangan'}
            sizes={list.map((r) => ({ name: r.name, m2: isAreas ? roomArea(r) : roomQty(r, site).LANTAI }))}
            open={floorOpen(fl)}
            onToggle={compact ? () => toggleFloor(fl) : undefined}
          />
          {floorOpen(fl) && (
            <div className="divide-y divide-slate-200 border-t border-slate-200">
              {list.map((r, i) =>
                openIds.has(r.id) && !readOnly ? (
                  <div key={r.id} className="p-2">
                    {openRoom(r)}
                  </div>
                ) : (
                  collapsedRoom(r, i, list.length)
                )
              )}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

/** 29 Des: tinggi dinding ruangan lebih rendah dari lantainya → di 3D ada celah di bawah balok. */
function LowWallHint({ site, room: r, readOnly, onSet }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSet: (h: number) => void }) {
  const gap = lowWallGap(site, r);
  if (!gap) return null;
  const H = (Number(r.height) || 0) + gap;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-control border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs text-amber-900" data-testid="low-wall">
      <span className="min-w-0 flex-1">
        Lebih rendah {fmt(gap * 100)} cm dari tinggi lantai ini ({fmt(H)} m), jadi dindingnya tidak sampai ke balok.
      </span>
      {!readOnly && (
        <button type="button" className="min-h-[32px] rounded-full border border-amber-400 bg-white px-3 font-semibold hover:bg-amber-100" onClick={() => onSet(Math.round(H * 1000) / 1000)}>
          Samakan
        </button>
      )}
    </div>
  );
}
