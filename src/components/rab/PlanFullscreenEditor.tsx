'use client';

/**
 * Editor DWG Fullscreen (Tahap 1):
 * - Mode edit denah terisolasi dalam fullscreen agar tampilan biasa aman dari miss-touch di HP.
 * - Navigasi kanvas: Ctrl + Scroll (zoom), drag background (pan), Ctrl + klik kiri/kanan drag (putar 360°),
 *   plus kompas arah mata angin + input derajat putaran.
 * - Panel kiri berisi section Ruangan & Tipe Pintu/Jendela beserta fitur editnya.
 * - Dimensi panjang dinding (3 mode ukur) & Tambah Catatan (kotak putih outline abu-abu).
 * - Tahap 3: klik ruangan → putar 360° per ruangan, drag titik sudut (snap) & input panjang sisi / sudut untuk sisi miring.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  Box, ArrowLeftRight,
  Camera,
  ChevronDown,
  Compass,
  Download,
  FlipHorizontal2,
  Maximize2,
  MoveHorizontal,
  PanelLeftClose,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
  Ruler,
  Trash2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AlertCircle, ArrowUpToLine, BookOpen, Calculator, Group as GroupIcon, ClipboardPaste, ListChecks, GraduationCap, Search, ArrowLeft, Fence, Building2, Columns3 as ColumnsIcon, Copy, DoorOpen, FileCode2, FileDown, FileText, Droplets, EllipsisVertical, Eye, Footprints, Info, LayoutTemplate, Link2, Lock, LockOpen, PencilLine, Plus, ArrowDownToLine, Settings2, Trees } from 'lucide-react';
import { useClickAway } from '@/components/useClickAway';
import { rabUid } from '@/lib/rab/rabStore';
import { isUneven } from '@/lib/rab/rabLeaves';
import { isCustom } from '@/lib/rab/rabWindowPanes';
import { WindowGroupCard } from './WindowGroupCard';
import { ShotExit } from './ShotExit';
import { useAppData } from '@/context/AppDataContext';
import { SizeClipFloat } from './SizeClipBtns';
import { useDakMenuOpen, useSideFocus } from '@/lib/rab/sideFocus';
import { autoMergeSides, cycleSide } from '@/lib/rab/rabWallCycle';
import { beamAngleEnd, beamFreeSnap, snapAngleStep } from '@/lib/rab/rabBeamSnap';
import { clipLabel, copyRoom, onClipChange, pasteClip, readClip } from '@/lib/rab/rabClipboard';
import { furnitureName } from '@/lib/rab/rabFurnitureName';
import { plintSegments, plintPrims } from '@/lib/rab/rabPlint';
import { areaColumnPoints, removeAreaColumn, type AreaColumn } from '@/lib/rab/rabAreaStruct';
import { deleteRoomDot, settleAfterDelete, insertRoomDot, dotName, resetToBox, roomSideLabels, sideName } from '@/lib/rab/rabRoomShape';
import { SIDE_NAMES, openingTypes, roomOpenings, wallThickness } from '@/lib/rab/rabRooms';
import {
  applySideFixes,
  contacts,
  drawFloor,
  wallLines,
  floorKey,
  floorsOf,
  layoutFloor,
  removeOpenings,
  moveOpeningToSide,
  groupWindows,
  patchOpeningPlacement,
  ungroupWindows,
  windowGroupOf,
  roomPolyOf,
  sideFixes,
  roomSideAtSegment,
  wallClickableSegments,
  type PlacedOpening,
  type Prim,
  type Rect,
} from '@/lib/rab/rabPlan';
import { hasRadius, roomFillets, roundedPolyPath } from '@/lib/rab/rabRadius';
import { boundsWithNotes, dimensionPrimsMulti, noteBoxOf } from '@/lib/rab/rabPlanExtras';
import { DimFilter } from './DimFilter';
import { UnitLayoutSection } from './UnitLayoutSection';
import { columnBegel, columnRebar, rebarSpec, specText } from '@/lib/rab/rabRebar';
import { StructTabs } from './StructTabs';
import { AreaSubTabs, AreasSection, ObjectsSection, type AreaSubTab } from './ExteriorSections';
import { drawWallT, placeOpenings, unitCopiesFor, viewSite } from '@/lib/rab/rabPlan';
import { EXTERIOR_LAYERS, objectBox } from '@/lib/rab/rabExterior';
import { PipeFixLayer } from './PipeFixLayer';
import { FurnTurn2D } from './FurnTurn';
import { PipeAccCard } from './PipeCards';
import { accOf, PIPE_FURN } from '@/lib/rab/rabPipeSnap';
import { NEW_DRAFT, PipeAddCard, PipeAddLayer, draftFrom, draftPts, type PipeDraft } from './PipeAddTool';
import { pathsAt, pipeStart, removeAdded, runKey, runViews, tryAddPipe, tryRemoveRun } from '@/lib/rab/rabPipeDrag';
import type { V3 } from '@/lib/rab/rabPipeShift';
import { pipeNetOf } from '@/lib/rab/rabPipeNet';
import { PipeNetLayer } from './PipeNetLayer';
import { rayFloor, TemplateBar, TemplateFrame2D, TemplatePanel, type TplPlace } from './TemplateTools';
import type { WallCam } from './WallShape3D';
import { insertTemplate, replaceWithTemplate, siteBox, snapPose, type TplPose } from '@/lib/rab/rabTemplate';
import { PipeNetCard } from './PipeCards';
import { RebarPlanLayer, RebarSelMark } from './RebarPlanLayer';
import { PlumbingSection, type PlumbTool } from './PlumbingPanel';
import { netPrims } from '@/lib/rab/rabPipeNet';
import { boxPrims, segHid } from '@/lib/rab/rabPipeBox';
import { PipeBoxLayer } from './PipeBoxLayer';
import { snapFixture } from '@/lib/rab/rabFixture';
import { BURIED_KINDS, nearestSnap, PIPE_COLOR, plumbSnapPts, POINT_LABEL as PLUMB_POINT_LABEL, sanBox, snapPipe45, snapPipeToInnerWall, zAt as pipeZAt } from '@/lib/rab/rabPlumbing';
import type { RabPipeKind } from '@/types/rab';
import { dakDots, hasInnerSlab, hasVoids, voidWorld, innerSlabWorld, insertInnerDot, roomCornerDots } from '@/lib/rab/rabRoomExtras';
import { isRooftopRoom } from '@/lib/rab/rabRooftopIds';
import { kudaGaps, kudaVoid, moveKuda, patchRoofLine, removeRoofPoint, ROOF_LINE_LABEL, roofOf, rooftopRooms, roofSnapPts, roofSnapSegs, snapRoofPt, splitRoofLine, voidBox } from '@/lib/rab/rabRooftop';
import { SlopeAnchorEdit } from './SlopeAnchorEdit';
import { slopeAnchor, slopeStartFor } from '@/lib/rab/rabPeil';
import { RoomInfoCard, RoomInfoFloat } from './RoomInfoCard';
import { GroundRoadPanel, RoadGroundIcon } from './GroundRoadPanel';
import { OpeningSizeNote } from './OpeningSizeNote';
import { DoorHandleCard } from './HandleTools';
import { isGarage, isPlainDoor } from '@/lib/rab/rabGarage';
import { CheckPanel, useOpenIssues } from './CheckPanel';
import { usePipeSite } from '@/lib/rab/rabPipeWork';
import { flashEl, flashText, SearchPanel } from './SearchPanel';
import type { SearchGo, SearchHit } from '@/lib/rab/rabSearch';
import type { CheckIssue } from '@/lib/rab/rabCheck';
import { hiddenGroups, primHidden } from '@/lib/rab/rabHide';
import { TOPIAN_SIDE, TOPIAN_T } from '@/lib/rab/rabTopian';
import { MultiElevBar } from './MultiElevBar';
import { floorWallH, elev0, floorBases, setRoomsElevCm } from '@/lib/rab/rabElevation';
import type { RoofLineKind } from '@/types/rab';
import {
  areaHasDak,
  beamFiltersFor,
  beamPrims,
  manualBeamKind,
  manualBeamH,
  manualBeamLayer,
  manualBeamW,
  columnsOf,
  columnDims,
  moveAttachedToColumn,
  snapToWallOrOpen,
  footCenter,
  parapetCols,
  patchColumn,
  removeParapetCols,
  restoreParapetCols,
  structureOf,
  setColumnKind,
  type ColumnPoint,
  sloofSegments,
  snapToWall,
  structurePrims,
  hangerPrims,
  hasSlab,
  type BeamFilter,
} from '@/lib/rab/rabStructure';
import { useStructureTemplates } from '@/lib/rab/structureTemplates';
import { savePlanAngle, savedPlanAngle } from './PlanThumb';
import { floorSnapPoints, nearestPoint, shiftFloor } from '@/lib/rab/rabOverlay';
import { PdfDownloadModal } from './PdfDownloadModal';
import { WorkDrawingModal } from './WorkDrawingModal';
import { ClientLinkPanel } from './ClientLinkPanel';
import { Export3DModal } from './Export3DModal';
import { RebarInfoCard, RebarInfo, RebarMore } from './RebarInfo';
import { elShows, lintelEl, rebarAt, rebarEl, rebarPicks } from '@/lib/rab/rabRebarInfo';
import { MainBeamLayer } from './MainBeamLayer';
import { AreaColumnInspector, BeamInspector, ColumnInspector, DAK_COLOR, OVERLAY_INIT, OverlayControls, PlintInspector, QUIET_EXTRA, DEFAULT_EXTRA, STRUCT_EXTRA, ToolMenu, type OverlayState, type ShowExtra, type StructTool } from './StructureTools';
import { StructBottomBar, useWideMonitor } from './StructBottomBar';
import { RoomDrawLayer } from './RoomDrawLayer';
import { addDrawnRoom, type Box as RoomBox } from '@/lib/rab/rabRoomDraw';
import { DwgTopBar2, structMenus, Switch, type StructMenuProps, useDwgFontScale, useMaxWidth } from './DwgTopBar2';
import { fromWorldPoly, hasPoly, isFreeRoom, lineParam, linePoint, normRot, polyArea, rotatePt, type Pt } from '@/lib/rab/rabGeom';
import type { DimMode, RabPlanNote, RabPlumbPipe, RabRoom, RabRosterMotif, RabSiteModel, RabTemplate, RabTopian } from '@/types/rab';
import { RoomsListSection } from './SiteFormSections';
import { LampLayer } from './LampLayer';
import { ElecLayer } from './ElecLayer';
import { DeviceCard } from './ElecCards';
import { PanelEditPage } from './PanelEditPage';
import { allElec } from '@/lib/rab/rabElec';
import { cablePrims } from '@/lib/rab/rabCable';
import { cablePaths, cablesAt, cableSel, pathLines3 } from '@/lib/rab/rabCablePath';
import { CableCard, CableHits, CableMark } from './CableTools';
import { LampGroupCard, TopianLampControls } from './LampCards';
import { TopianRadiusControls } from './TopianRadiusControls';
import { WallBeamCanvas, WallBeamInspector } from './WallBeamTools';
import { CantCanvas, CantControls, CantPalette, dropCant } from './CantileverTools';
import { CornerCanvas, CornerPalette, CornerPanel, dropCorner, type CornerPreset } from './CornerGlassTools';
import { TankCanvas } from './TankTools';
import { MezzCanvas, MezzSection, placeMezz, type MezzPick } from './MezzTools';
import { mezzById } from '@/lib/rab/rabMezz';
import { LandCanvas, LandSection, placeLand, type LandPick } from './LandTools';
import { landById } from '@/lib/rab/rabLand';
import { PlotClip, PlotFills, holeGroups, PlotHandles } from './PlotCanvas';
import { PlotIcon, PlotPanel } from './PlotPanel';
import { LandEditBar, LandEditLayer, LandHits, useLandEdit, type LandPart } from './LandEditTool';
import { LandWallHits, PlotFrameLayer } from './PlotFrameSection';
import { landFrame } from '@/lib/rab/rabPlotFrame';
import { GroupLayer } from './GroupLayer';
import { GroupBar, GroupPanel } from './GroupPanel';
import { groupById, groupOfRoom, groupPolys, groupsOf, makeGroup, moveGroup, patchGroup, rotateGroup, snapGroup, ungroup } from '@/lib/rab/rabGroup';
import { carryGroups, changeRooms } from '@/lib/rab/rabGroupSet';
import { facadeOf, trueName } from '@/lib/rab/rabFacing';
import { dropPick, PICK_ID, pickGroup, pickSig, withPick, type PickPose } from '@/lib/rab/rabPick';
import { CutBar, CutLayer, useCutTool } from './CutTool';
import { HelpPanel } from './HelpPanel';
import { movePlot, plotsOn, setPlot, snapDotToPlots, stickToPlots } from '@/lib/rab/rabPlot';
import { dotHits, dotObjs, moveDots, pickedDots, type DotHit } from '@/lib/rab/rabDots';
import { DotPickBar, DotPickLayer } from './DotPick';
import { CalcPanel } from './CalcPanel';
import { CalcLayer } from './CalcLayer';
import { MeasureLayer } from './MeasureLayer';
import { MeasurePanel } from './MeasurePanel';
import { useMeasure } from './useMeasure';
import { carryMeasures } from '@/lib/rab/rabMeasure';
import { useCalcField } from '@/lib/rab/rabCalcuStore';
import type { PickMode } from '@/lib/rab/rabCalcuPick';
import { tankById } from '@/lib/rab/rabTank';
import { BathCanvas, BathPalette, BathPanel, bathAlive, dropBath, type BathPick } from './BathTools';
import { ArchCanvas, ArchPalette, ArchPanel, dropArch } from './ArchTools';
import { archItems, type ArchPreset } from '@/lib/rab/rabArch';
import { presetBox, withBox, type CantPreset } from '@/lib/rab/rabCantilever';
import { OpeningDropLayer, OpeningDropNote } from './OpeningDrop';
import { ElecDropLayer, ElecDropNote, ElecPlaceArea } from './ElecPalette';
import { dropDone, elecSpot, onWall, type ElecAsset } from '@/lib/rab/rabElecDrop';
import type { PlanPoint } from './PaletteDrag';
import { dropOpening, openingSpot } from '@/lib/rab/rabOpeningDrop';
import { dropRoster, RosterCanvas, RosterPalette, RosterPanel } from './RosterTools';
import { rostersOf } from '@/lib/rab/rab3d';
import { LisplangCanvas, LisplangPanel } from './LisplangTools';
import { lispFloors, lispRuns, nearestLisp, setLispSide } from '@/lib/rab/rabLisplang';
import { beamHosts, snapWallBeam, wallBeamPrims, wallBeamState } from '@/lib/rab/rabWallBeam';
import { TopianCanvas, TopianShapeControls } from './TopianShape';
import { gateElev } from '@/lib/rab/rabFence';
import { LAMP_META, allLamps, topianLampKey } from '@/lib/rab/rabLamp';
import { ExtraWallCanvas, type ExtraWallSel } from './ExtraWallCanvas';
import { ExtraWallCard } from './RoomExtraWallSection';
import { carryCeil } from '@/lib/rab/rabCeilLevels';
import { carryLeds } from '@/lib/rab/rabLed';
import { carryElec } from '@/lib/rab/rabElecEdit';
import { carryDak, carryExtraWalls, moveExtraWall, saveExtraWall } from '@/lib/rab/rabExtraWallEdit';
import { RoomEditPage } from './RoomEditPage';
import { LiveCanvasLayer, type LiveCam } from '@/components/live/LiveCanvasLayer';
import { FollowFrame, LiveAvatars, ShareButton } from '@/components/live/LiveBar';
import { PLAN_STROKE, renderPrim } from './planPrim';
import { STICK, extraWallSnap, snap, snapAngle45, snapVertex, stickFree } from './planSnap';
import { liveSnapshot, onLiveSite } from '@/lib/live/session';
import { apply as applyDelta } from '@/lib/live/delta';
import { convertLegacyAreas, legacyAreas } from '@/lib/rab/rabAreaRoom';
import { floorName } from '@/lib/rab/rabFloors';
import { BukaanPagarSection } from './BukaanPagarSection';
import { StairsSection, defaultStairHeight } from './StairsPanel';
import { createAutoStair, type AutoShape } from '@/lib/rab/rabStairAuto';
import { holeH, windowSill } from '@/lib/rab/rabOpeningSize';
import { pipeDeletePt, pipeDeleteSeg, pipeInsertPt, pipeLinked, pipeMovePt, pipeSegHit } from '@/lib/rab/rabPipeEdit';
import { FinishingSection } from './FinishingPanel';
import { openFinTab } from './finTab';
import { finishEdges, finishSpan, getFinish, setFinish, type FinishEdge } from '@/lib/rab/rabFinishing';
import { beamDist, editBeamDefaults, editBeams, moveBeamsWithRoom, patchEditBeam, removeEditBeam, restoreEditBeam, type EditBeam } from '@/lib/rab/rabBeamEdit';
import { furnAsset, furnBox, furnSize, furniturePrims1 } from '@/lib/rab/rabFurniture';
import { useFinishAssets } from '@/lib/rab/rabAssets';
import { stairCenter, stairGeometry, stairHit, stairPrims, stairsOn } from '@/lib/rab/rabStairs';
import { pointInPoly, sideFromTo } from '@/lib/rab/rabGeom';
import { DraftNumber, btnGhostSm, btnPrimary, btnSecondary } from './RabUi';
import { modalKeys } from './useModalKeys';
import { getUiZoom, toCssPx } from '@/lib/uiScale';
import dynamic from 'next/dynamic';

// Mode 3D (three.js) dimuat terpisah hanya saat dibuka, supaya editor 2D tetap ringan.
const Dwg3DView = dynamic(() => import('./Dwg3DView').then((m) => m.Dwg3DView), {
  ssr: false,
  loading: () => <div className="absolute inset-0 z-[35] grid place-items-center bg-slate-50 text-sm text-slate-500">Memuat tampilan 3D…</div>,
});

// Tampak & potongan interaktif memakai model 3D juga, jadi ikut dimuat terpisah.
const PatchNoteDialog = dynamic(() => import('./PatchNoteDialog').then((m) => m.PatchNoteDialog), { ssr: false });
const PustakaPanel = dynamic(() => import('./PustakaPanel').then((m) => m.PustakaPanel), { ssr: false, loading: () => <p className="text-sm text-slate-600">Memuat Pustaka…</p> });
const ElevationEditor = dynamic(() => import('./ElevationEditor').then((m) => m.ElevationEditor), {
  ssr: false,
  loading: () => <div className="absolute inset-0 z-[35] grid place-items-center bg-white text-sm text-slate-500">Memuat tampak…</div>,
});

/** Revisi 17 Des: tombol ikon bulat di samping ruangan terpilih. */
const FLOAT_ICON_BTN = 'grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-md hover:bg-slate-50';

/** 27 Des: Bring to Top / Bring Backward sebagai tombol melayang. `top` = yang diklik sedang tampil di atas. */
function OrderFloatBtns({ what, other, top, onTop }: { what: string; other: string; top: boolean; onTop: (v: boolean) => void }) {
  return (
    <>
      {([[true, 'Bring to Top', 'di atas', ArrowUpToLine], [false, 'Bring Backward', 'di bawah', ArrowDownToLine]] as const).map(([v, t, pos, Icon]) => (
        <button key={t} type="button" className={`${FLOAT_ICON_BTN} ${top === v ? '!bg-amber-100 ring-2 ring-primary' : ''}`} aria-pressed={top === v} aria-label={`${t}: ${what} ${pos} ${other}`} title={`${t}: ${what} ${pos} ${other}`} onClick={() => onTop(v)} data-testid={v ? 'float-top' : 'float-back'}>
          <Icon className="h-4 w-4" />
        </button>
      ))}
    </>
  );
}
const normDeg = (d: number) => Math.round((((d % 360) + 360) % 360) * 10) / 10;

/** Geseran tombol panah: jenis pilihan yang digeser & jaraknya (m). */
interface KeyMove {
  t: 'dots' | 'pick' | 'group' | 'room' | 'stair' | 'plot';
  d: Pt;
}
const ARROWS: Record<string, Pt> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

type SideTab = 'rooms' | 'group' | 'plot' | 'land' | 'tpl' | 'types' | 'units' | 'stairs' | 'struct' | 'finish' | 'pipe' | 'ground' | 'search' | 'check' | 'guide';
/** Revisi 11 Des: garis pemisah sebelum & sesudah Struktur. */
const SIDE_SEP_BEFORE = new Set(['tpl', 'struct', 'pipe', 'check']);
/** Revisi 16 Des (HP): titik henti tinggi panel bawah (% tinggi area editor): Kecil, Setengah, Penuh. */
const SHEET_STOPS = [55, 90] as const;
const SHEET_MIN = 30;
const SHEET_MAX = 92;
const SHEET_KEY = 'gk_dwg_sheet_pct';
/** Ikon ala tombol jendela Windows: Maximize (satu kotak) & Restore (dua kotak bertumpuk). */
const WinMaxIcon = () => (
  <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden="true">
    <rect x="3" y="3" width="10" height="10" rx="0.5" />
  </svg>
);
const WinRestoreIcon = () => (
  <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden="true">
    <rect x="2.5" y="5.5" width="8" height="8" rx="0.5" />
    <path d="M5.5 5.5V3a.5.5 0 0 1 .5-.5h7a.5.5 0 0 1 .5.5v7a.5.5 0 0 1-.5.5h-2.5" />
  </svg>
);
/** Notulen 02: urutan tab vertikal sidebar (ikon saja; judul tampil di tooltip & kepala panel). */
const SIDE_TABS: { id: SideTab | 'add'; label: string; icon: React.ReactNode }[] = [
  { id: 'search', label: 'Cari', icon: <Search /> },
  { id: 'add', label: 'Tambah Ruangan', icon: <Plus /> },
  { id: 'rooms', label: 'Ruangan dan Area', icon: <Building2 /> },
  { id: 'plot', label: 'Luas Tanah', icon: <PlotIcon /> },
  { id: 'stairs', label: 'Tangga', icon: <Footprints /> },
  { id: 'types', label: 'Bukaan & Pagar', icon: <DoorOpen /> },
  { id: 'finish', label: 'Finishing', icon: <Fence /> },
  { id: 'tpl', label: 'Template', icon: <LayoutTemplate /> },
  { id: 'group', label: 'Grup Ruangan', icon: <GroupIcon /> },
  { id: 'struct', label: 'Struktur', icon: <ColumnsIcon /> },
  // Revisi 24 Des: Tanah & Jalan pindah dari Settings ke sini (di antara Struktur dan garis pemisah).
  { id: 'ground', label: 'Tanah & Jalan', icon: <RoadGroundIcon /> },
  { id: 'pipe', label: 'Pemipaan', icon: <Droplets /> },
  { id: 'land', label: 'Taman & Kolam', icon: <Trees /> },
  { id: 'units', label: 'Tipe Unit', icon: <Copy /> },
  { id: 'check', label: 'Cek Denah', icon: <ListChecks /> },
  { id: 'guide', label: 'Pustaka', icon: <BookOpen /> },
];

/** Ikon tombol mode kanvas & lantai. */
const PillG = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);
const PILL_ICON: Record<string, React.ReactNode> = {
  '2D': <PillG><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 11h6M12 3v7M12 15v6M16 13h5" /></PillG>,
  '3D': <Box className="h-3.5 w-3.5 shrink-0" aria-hidden />,
  TAMPAK: <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden />,
  // Garis = muka tanah / lantai; kotak di bawah garis = Ground, di atas garis = lantai rumah.
  GROUND: <PillG><path d="M2 9h20M7 9v7h10V9" /></PillG>,
  ALL: <PillG><path d="M2 20h20M6 20v-7h12v7M8 13V6h8v7" /></PillG>,
  FLOOR: <PillG><path d="M2 17h20M7 17v-7h10v7" /></PillG>,
};
const pillIcon = (id: string) => PILL_ICON[id] ?? PILL_ICON.FLOOR;
const PILL_BOX = 'inline-flex shrink-0 rounded-full border border-slate-200 bg-slate-50 p-0.5';
const pillCls = (on: boolean, px: string) => `inline-flex min-h-[28px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full ${px} text-xs ${on ? 'bg-[#141414] font-bold text-[#fff]' : 'font-semibold text-slate-600 hover:text-slate-900'}`;
const PillDot = () => <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />;

/** Tombol berisi pilihan yang sedang aktif; diklik = daftar semua pilihan (bar atas di layar sempit). */
function PickMenu({ label, items, testId }: { label: string; items: { id: string; label: string; testId: string; on: boolean; run: () => void }[]; testId: string }) {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const cur = items.find((q) => q.on) || items[0];
  return (
    <div ref={ref} className="relative min-w-0">
      <button type="button" className="flex h-9 min-w-0 max-w-full items-center gap-1 rounded-full bg-[#141414] pl-2.5 pr-2 text-xs font-bold text-[#fff]" aria-haspopup="menu" aria-expanded={open} aria-label={`${label}: ${cur.label}`} onClick={() => setOpen(!open)} data-testid={testId}>
        <span className="contents max-[539px]:hidden"><PillDot /></span>
        <span className="contents max-[389px]:hidden">{pillIcon(cur.id)}</span>
        <span className="truncate">{cur.label}</span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          <div role="menu" aria-label={label} className="absolute left-0 top-full z-50 mt-1 flex max-h-[60vh] min-w-[9rem] flex-col gap-0.5 overflow-y-auto rounded-card border border-slate-200 bg-white p-1.5 shadow-lg">
            {items.map((q) => (
              <button
                key={q.id}
                type="button"
                role="menuitemradio"
                aria-checked={q.on}
                className={`flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-control px-3 text-left text-sm font-semibold ${q.on ? 'bg-primary/20 text-slate-900' : 'text-slate-700 hover:bg-slate-100'}`}
                onClick={() => {
                  setOpen(false);
                  q.run();
                }}
                data-testid={q.testId}
              >
                {pillIcon(q.id)}
                {q.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Tempelkan tepi kotak ke tepi ruangan lain bila jaraknya < STICK. */
function stick(rc: Rect, others: Rect[]): Rect {
  let { x, y } = rc;
  let bx = STICK;
  let by = STICK;
  for (const o of others) {
    for (const [mine, theirs] of [
      [rc.x, o.x + o.w],
      [rc.x, o.x],
      [rc.x + rc.w, o.x],
      [rc.x + rc.w, o.x + o.w],
    ]) {
      const d = theirs - mine;
      if (Math.abs(d) < bx) {
        bx = Math.abs(d);
        x = rc.x + d;
      }
    }
    for (const [mine, theirs] of [
      [rc.y, o.y + o.h],
      [rc.y, o.y],
      [rc.y + rc.h, o.y],
      [rc.y + rc.h, o.y + o.h],
    ]) {
      const d = theirs - mine;
      if (Math.abs(d) < by) {
        by = Math.abs(d);
        y = rc.y + d;
      }
    }
  }
  return { ...rc, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
}

type DragState =
  | { kind: 'room'; id: string; dx: number; dy: number; rc: Rect }
  | { kind: 'group'; id: string; /** Ruangan yang diketuk di dalam pilihan sementara. */ tap?: string; sx: number; sy: number; d: Pt; mine: Pt[][]; rest: Pt[][] }
  | { kind: 'note'; id: string; dx: number; dy: number; x: number; y: number; moved: boolean }
  | { kind: 'opening'; op: PlacedOpening; grabDelta: number; curOffset: number; moved: boolean }
  | { kind: 'pan'; startX: number; startY: number; panX: number; panY: number }
  | { kind: 'rotate'; startPointerAngle: number; baseAngle: number }
  | { kind: 'vertex'; id: string; idx: number; world: Pt[]; hint: string; moved: boolean }
  | { kind: 'stair'; id: string; dx: number; dy: number; x: number; y: number; moved: boolean }
  | { kind: 'column'; id: string; x: number; y: number; moved: boolean; col: ColumnPoint }
  | { kind: 'ext'; what: 'area' | 'wall' | 'object' | 'furn'; id: string; dx: number; dy: number; x: number; y: number; moved: boolean }
  | { kind: 'innerDot'; id: string; idx: number; x: number; y: number; moved: boolean; vid?: string; /** Menempel di sudut ruangan. */ corner?: boolean }
  | { kind: 'voidMove'; id: string; vid: string; sx: number; sy: number; dx: number; dy: number; moved: boolean }
  | { kind: 'overlay'; sx: number; sy: number; dx0: number; dy0: number }
  | { kind: 'pipePt'; id: string; idx: number; x: number; y: number; moved: boolean }
  | { kind: 'roofPt'; rid: string; lid: string; end: 1 | 2; x: number; y: number; hint: string; moved: boolean }
  | { kind: 'roofLine'; rid: string; lid: string; sx: number; sy: number; dx: number; dy: number; moved: boolean }
  | { kind: 'rail'; key: string; e: FinishEdge; mode: 'move' | 'a' | 'b'; t0: number; from0: number; len0: number; from: number; len: number; moved: boolean }
  | { kind: 'beamPt'; id: string; end: 1 | 2; x: number; y: number; moved: boolean }
  | { kind: 'beamLine'; id: string; sx: number; sy: number; dx: number; dy: number; moved: boolean };

/** Ujung balok dikunci ke kelipatan 45° dari titik awal, panjang kelipatan 5 cm. */
const snapAngleStepEnd = (from: Pt, p: Pt): Pt => {
  const { u, t } = snapAngleStep(from, p);
  const L = Math.max(0.05, Math.round(t * 20) / 20);
  return [Math.round((from[0] + u[0] * L) * 1000) / 1000, Math.round((from[1] + u[1] * L) * 1000) / 1000];
};
const opKey = (op: Pick<PlacedOpening, 'room_id' | 'opening_idx' | 'unit_idx'>) => `${op.room_id}:${op.opening_idx}:${op.unit_idx}`;
const idNum2 = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt2 = (v: number) => idNum2.format(Math.round(v * 100) / 100);

const svgCursor = (svg: string, fallback: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, ${fallback}`;
/** Kursor X + dinding: ikon plus (tambah titik). */
const CURSOR_ADD = svgCursor(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#16a34a" stroke="white" stroke-width="2"/><path d="M12 7v10M7 12h10" stroke="white" stroke-width="2.5" stroke-linecap="round"/></svg>',
  'copy'
);
/** Kursor X + titik: ikon tempat sampah (hapus titik). */
const CURSOR_DEL = svgCursor(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#dc2626" stroke="white" stroke-width="1.5"/><path d="M7.5 8.5h9M10 8.5V7h4v1.5M8.5 8.5l.7 8.5h5.6l.7-8.5M11 11v4M13 11v4" stroke="white" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  'not-allowed'
);

export function PlanFullscreenEditor({
  site,
  readOnly: viewOnly,
  onChange: onChangeRaw,
  title,
  projectName,
  floor,
  onFloorChange,
  showStruct,
  onShowStructChange,
  showDims,
  onShowDimsChange,
  dimMode,
  onDimModeChange,
  onDownloadDxf,
  onClose,
  underlay,
  badge,
  rabId,
  startTab,
  live,
}: {
  /** Tab sidebar yang langsung terbuka (mis. Cek Denah dari halaman RAB). */
  startTab?: 'check' | 'finish';
  /** Id RAB (hanya denah utama): menyalakan menu Tautan 3D klien. */
  rabId?: string;
  site: RabSiteModel;
  readOnly: boolean;
  onChange: (next: RabSiteModel) => void;
  title: string;
  projectName?: string;
  floor: number;
  onFloorChange: (f: number) => void;
  showStruct: boolean;
  onShowStructChange: (v: boolean) => void;
  showDims: boolean;
  onShowDimsChange: (v: boolean) => void;
  dimMode: DimMode;
  onDimModeChange: (m: DimMode) => void;
  onDownloadDxf: () => void;
  onClose: () => void;
  /** Import DXF: garis DXF asli sebagai jiplakan [x1,y1,x2,y2,...] (m). */
  underlay?: number[];
  /** Import DXF: label mode (editor sedang mengedit denah import, bukan denah utama). */
  badge?: string;
  /** Live & Bagikan: RAB pemilik denah ini. Kosong = tanpa Live. */
  live?: { projectId: string; projectName: string; rabId: string };
}) {
  // Revisi 22 Des #2: Lock Edit — denah 2D & 3D hanya bisa digeser, diputar, dan dijelajahi (disimpan per perangkat).
  const [lockOnDevice, setEditLockRaw] = useState(() => {
    try {
      return !viewOnly && localStorage.getItem('rabku.dwg.lockEdit') === '1';
    } catch {
      return false;
    }
  });
  /** 28 Des (Fariz): Mode Screenshot. Semua alat & bar disembunyikan; denah tetap bisa digeser, tidak bisa diedit. */
  const [shot, setShot] = useState(false);
  const editLock = lockOnDevice || shot;
  const readOnly = viewOnly || editLock;
  // Import DXF: jiplakan garis DXF asli (bisa dinyalakan/dimatikan).
  const [showUnderlay, setShowUnderlay] = useState(true);
  const underlayPath = useMemo(() => {
    if (!underlay?.length) return '';
    const parts: string[] = [];
    for (let i = 0; i + 3 < underlay.length; i += 4) parts.push(`M${underlay[i]} ${underlay[i + 1]}L${underlay[i + 2]} ${underlay[i + 3]}`);
    return parts.join('');
  }, [underlay]);
  // DWG Notulen 01 T6: riwayat Undo / Redo untuk semua ubahan di editor ini (perubahan beruntun < 0,5 dtk digabung).
  const siteRef = useRef(site);
  siteRef.current = site;
  /** Denah untuk menggambar pipa: tertinggal sebentar selama jalur pipa barunya dihitung di belakang layar. */
  const pipeSite = usePipeSite(site);
  const pipeLate = pipeSite !== site;
  const pastRef = useRef<RabSiteModel[]>([]);
  const futureRef = useRef<RabSiteModel[]>([]);
  const lastCommitRef = useRef(0);
  const [, bumpHistory] = useState(0);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const onChange = (raw: RabSiteModel) => {
    if (raw === siteRef.current || editLock) return;
    // Update 22 Des: Dinding Tambahan ber-dots menyesuaikan ruangan yang diubah bentuk/diputar.
    const shaped = carryLeds(siteRef.current, carryCeil(siteRef.current, carryElec(siteRef.current, carryDak(siteRef.current, carryExtraWalls(siteRef.current, raw)))));
    // 27 Des: ruangan grup yang setelannya diubah sendiri diputus; lampu/saklar baru memakai nilai grupnya.
    const next = carryMeasures(siteRef.current, carryGroups(siteRef.current, shaped));
    const now = Date.now();
    if (now - lastCommitRef.current > 500 || !pastRef.current.length) {
      pastRef.current.push(siteRef.current);
      if (pastRef.current.length > 60) pastRef.current.shift();
    }
    lastCommitRef.current = now;
    futureRef.current = [];
    // Denah diubah lewat cara lain: template yang baru ditempel dianggap selesai ditempatkan.
    if (tplBusy.current) tplBusy.current = false;
    else setTplPlace(null);
    siteRef.current = next;
    onChangeRaw(next);
    setLastSaved(now);
    bumpHistory((n) => n + 1);
  };
  /** Template yang baru ditempel dan masih bisa digeser, diputar & dicerminkan sebagai satu kesatuan. */
  const [tplPlace, setTplPlace] = useState<(TplPlace & { roomIds: string[] }) | null>(null);
  const tplBusy = useRef(false);
  // Live: ubahan orang lain ikut dipasang di riwayat, jadi Undo hanya membatalkan ubahan sendiri.
  useEffect(() => {
    if (!live) return;
    return onLiveSite((dl) => {
      pastRef.current = pastRef.current.map((s) => applyDelta(s, dl));
      futureRef.current = futureRef.current.map((s) => applyDelta(s, dl));
      setTplPlace((t) => (t ? { ...t, base: applyDelta(t.base, dl) } : t));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!live]);
  const { notify, activeUser } = useAppData();
  const markSaved = () => {
    // QA 18 Des: pop-up feedback CRUD saat file DWG disimpan.
    notify('Gambar DWG berhasil disimpan.', 'success', { title: 'DWG tersimpan', lines: [site.rooms.length + ' ruangan · ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })] });
    setLastSaved(Date.now());
    setSavedAt(Date.now());
    setTimeout(() => setSavedAt(null), 2500);
  };
  const undo = () => {
    if (readOnly) return;
    const prev = pastRef.current.pop();
    if (!prev) return;
    futureRef.current.push(siteRef.current);
    setTplPlace(null);
    siteRef.current = prev;
    lastCommitRef.current = 0;
    onChangeRaw(prev);
    bumpHistory((n) => n + 1);
  };
  const redo = () => {
    if (readOnly) return;
    const nxt = futureRef.current.pop();
    if (!nxt) return;
    pastRef.current.push(siteRef.current);
    setTplPlace(null);
    siteRef.current = nxt;
    lastCommitRef.current = 0;
    onChangeRaw(nxt);
    bumpHistory((n) => n + 1);
  };
  const undoRef = useRef(undo);
  const redoRef = useRef(redo);
  undoRef.current = undo;
  redoRef.current = redo;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoRef.current();
      } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        e.preventDefault();
        redoRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // DWG Notulen 01 T6: filter Tampilan / Tampilkan (hanya tampilan, tidak disimpan).
  // Notulen 02: "View Tangga" dibuang dari toolbar (selalu mati).
  const viewStair = false as boolean;
  const [viewRoom, setViewRoom] = useState(false);
  // Revisi 17 Des: bawaan tampilan = Indikator Tangga disembunyikan & Peil dimatikan (hanya tampilan).
  const [extraShow, setExtraShow] = useState<ShowExtra[]>(() => [...DEFAULT_EXTRA]);
  const [pdfOpen, setPdfOpen] = useState(false);
  /** Batch 20: lembar gambar kerja berkop. */
  const [workOpen, setWorkOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [exp3dOpen, setExp3dOpen] = useState(false);

  const floors = floorsOf(site);
  const dimModes: DimMode[] = site.dim_modes ?? [dimMode];
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const notes = useMemo(() => (site.notes || []).filter((n) => (n.floor ?? 1) === floor), [site.notes, floor]);

  // Revisi 10 Des malam: sidebar tertutup bila tidak dipakai (dibuka lewat rail kiri atau tombol Edit Ruangan).
  const [sidebarOpen, setSidebarOpen] = useState(!!startTab);
  const [sidebarTab, setSidebarTab] = useState<SideTab>(startTab ?? 'rooms');
  const [addRoomNonce, setAddRoomNonce] = useState(0);
  // Mode 3D Editor DWG: kanvas 2D ↔ 3D (Wireframe / Hidden Line, kamera bebas) + filter Seluruh Rumah.
  /** Mode kanvas: denah 2D, 3D, atau tampak & potongan interaktif. view3d = bukan denah. */
  const [canvasView, setCanvasView] = useState<'2D' | '3D' | 'TAMPAK'>('2D');
  const view3d = canvasView !== '2D';
  const elevView = canvasView === 'TAMPAK';
  /** Di tampak/potongan panel pengaturan dibuka lewat tombol, supaya tidak menutupi gambarnya. */
  const [elevDetail, setElevDetail] = useState(false);
  const [level3d, setLevel3d] = useState<'FLOOR' | 'ALL' | 'GROUND'>('FLOOR');
  // Pemipaan: tab Ground juga ada di 2D (septictank, resapan, bak kontrol) — denah lantai terbawah dipudarkan.
  const lowestFloor = floors.length ? Math.min(...floors) : 1;
  const ground2d = !view3d && level3d === 'GROUND';
  useEffect(() => {
    if (ground2d && floor !== lowestFloor) onFloorChange(lowestFloor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ground2d, floor, lowestFloor]);
  const [confirmClose, setConfirmClose] = useState(false);
  const [lastSaved, setLastSaved] = useState<number | null>(null);
  const [fontRoom, setFontRoom] = useDwgFontScale('room');
  const [fontDot, setFontDot] = useDwgFontScale('dot');
  // Update 10 Des: tampilan mobile (≤ 767 px) — top bar ikon saja, skala UI, tanpa kartu bantuan di kanvas.
  const mobile = useMaxWidth(767);
  const narrowBar = useMaxWidth(539);
  // Batch 8: monitor 1920 px ke atas → Edit Struktur jadi bar bawah mengambang.
  const wideMonitor = useWideMonitor();
  const structBelow = wideMonitor && !mobile;
  const leftPanelRef = useRef<HTMLDivElement>(null);
  /** Layar < 1920 px: tombol kanan top bar 1 jadi ikon saja (label lewat tooltip/aria-label). */
  const iconOnlyBar1 = useMaxWidth(1919);
  /**
   * Revisi 16 Des (HP): panel samping menjadi panel bawah (bottom sheet) yang tingginya bisa ditarik,
   * jadi kanvas tetap terlihat di atasnya saat mengedit. Tinggi = persen tinggi area editor, diingat per perangkat.
   */
  const [sheetPct, setSheetPct] = useState<number>(() => {
    if (typeof window === 'undefined') return SHEET_STOPS[0];
    const v = Number(window.localStorage.getItem(SHEET_KEY));
    // Hanya Setengah (55) atau Penuh (90); nilai lama (mis. 35 "Kecil") kembali ke Setengah.
    return (SHEET_STOPS as readonly number[]).includes(v) ? v : SHEET_STOPS[0];
  });
  const [sheetDrag, setSheetDrag] = useState<number | null>(null);
  /** Revisi 16 Des (HP): id ruangan yang sedang dibuka di halaman penuh Edit Ruangan. */
  const [roomPage, setRoomPage] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const sheetDragRef = useRef<{ id: number; startY: number; startPct: number; moved: boolean } | null>(null);
  const saveSheetPct = (p: number) => {
    setSheetPct(p);
    try {
      window.localStorage.setItem(SHEET_KEY, String(p));
    } catch {
      /* abaikan */
    }
  };
  const [uiScale, setUiScale] = useDwgFontScale('ui');
  const uiZoom: React.CSSProperties | undefined = mobile && uiScale !== 100 ? { zoom: uiScale / 100 } : undefined;
  const [kebabOpen, setKebabOpen] = useState(false);
  const kebabRef = useClickAway(kebabOpen, () => setKebabOpen(false));
  /** Tap-hold di layar sentuh: jangan buka panel pengaturan (hanya tap singkat yang membukanya). */
  const touchTapRef = useRef<{ t: number; x: number; y: number } | null>(null);
  /**
   * Mobile 10 Des (anti miss-touch): di layar sentuh, jari yang mendarat di objek (ruangan, pintu, kolom, dll.) menggeser
   * denah dulu. Objek baru "terangkat" bila jari ditahan diam ±0,4 dtk; tap singkat = pilih objek seperti biasa.
   */
  const holdRef = useRef<{ id: number; x: number; y: number; target: Element; timer: number; lifted: boolean } | null>(null);
  const replayRef = useRef(false);
  const [liftHint, setLiftHint] = useState(false);
  const [notifOpen, setNotifOpen] = useState<null | 'fix' | 'help'>(null);
  /** Tutorial singkat & saran: klik di denah menutupnya, menggeser denah tidak. */
  const notifRef = useClickAway(!!notifOpen, () => setNotifOpen(null), { tap: true });
  const [wallCycleMsg, setWallCycleMsg] = useState('');
  useEffect(() => {
    if (!wallCycleMsg) return;
    const t = window.setTimeout(() => setWallCycleMsg(''), wallCycleMsg.length > 45 ? 3500 : 1800);
    return () => window.clearTimeout(t);
  }, [wallCycleMsg]);
  /** 27 Des: Kalkulator mengambang & angka yang sedang diambil dari denah. */
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcPick, setCalcPick] = useState<PickMode | null>(null);
  useCalcField();
  const closeCalc = () => {
    setCalcOpen(false);
    setCalcPick(null);
  };
  const openCalc = () => {
    rulerRef.current(false);
    setCalcOpen(true);
  };
  /** 28 Des: Ukur jarak. Alat lain dan kalkulator berhenti dulu supaya kliknya tidak berebut. */
  const rulerRef = useRef<(v?: boolean) => void>(() => {});
  const sideFocus = useSideFocus();
  const dakMenu = useDakMenuOpen();
  const [hoverBeamId, setHoverBeamId] = useState<string | null>(null);
  const [hoverPlintKey, setHoverPlintKey] = useState<string | null>(null);
  const [selectedPlintKey, setSelectedPlintKey] = useState<string | null>(null);
  const HOLD_MS = 400;
  const replayPointer = (type: 'pointerdown' | 'pointerup', h: { id: number; x: number; y: number; target: Element }) => {
    replayRef.current = true;
    try {
      h.target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: h.x, clientY: h.y, pointerId: h.id, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0 }));
    } finally {
      replayRef.current = false;
    }
  };
  const endHold = () => {
    const h = holdRef.current;
    if (h) window.clearTimeout(h.timer);
    holdRef.current = null;
  };
  const openSidebarOnTap = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') touchTapRef.current = { t: Date.now(), x: e.clientX, y: e.clientY };
    else setSidebarOpen(true);
  };
  const [areaSub, setAreaSub] = useState<AreaSubTab>('ruangan');
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [selectedStairId, setSelectedStairId] = useState<string | null>(null);
  const [finishSel, setFinishSel] = useState<string | null>(null);
  const [railSel, setRailSel] = useState<string | null>(null);
  const [aimEdge, setAimEdge] = useState<FinishEdge | null>(null);
  // Master Finishing: aset pengganti simbol (registri gambar) + versi untuk menggambar ulang.
  const finishAssets = useFinishAssets();
  const [zoom, setZoom] = useState(1);
  // Halaman di balik editor tidak ikut digambar (globals.css): dulu ikut memakan memori gambar sampai ubin denah hilang saat digeser.
  useLayoutEffect(() => {
    const el = document.documentElement;
    el.dataset.dwgFull = String(Number(el.dataset.dwgFull || 0) + 1);
    return () => {
      const n = Number(el.dataset.dwgFull) - 1;
      if (n > 0) el.dataset.dwgFull = String(n);
      else delete el.dataset.dwgFull;
    };
  }, []);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  // Selama digeser, letak denah ditulis langsung ke kanvas (sekali per frame); editor baru dirender ulang setelah berhenti.
  const panLive = useRef(pan);
  const panBusy = useRef(false);
  const panRaf = useRef(0);
  const panRest = useRef(0);
  const panDraw = useRef<() => void>(() => {});
  if (!panBusy.current) panLive.current = pan;
  const movePan = (p: { x: number; y: number }) => {
    panBusy.current = true;
    panLive.current = p;
    if (!panRaf.current)
      panRaf.current = requestAnimationFrame(() => {
        panRaf.current = 0;
        if (panBusy.current) panDraw.current();
      });
  };
  const restPan = () => {
    window.clearTimeout(panRest.current);
    panRest.current = 0;
    if (!panBusy.current) return;
    panBusy.current = false;
    setPan(panLive.current);
  };
  useEffect(
    () => () => {
      cancelAnimationFrame(panRaf.current);
      window.clearTimeout(panRest.current);
    },
    []
  );
  // Putaran terakhir diingat per perangkat; card di halaman DWG Editor memakai putaran yang sama.
  const [angle, setAngle] = useState(() => savedPlanAngle(rabId));
  useEffect(() => {
    if (!rabId) return;
    const t = setTimeout(() => savePlanAngle(rabId, angle), 300);
    return () => {
      clearTimeout(t);
      savePlanAngle(rabId, angle);
    };
  }, [rabId, angle]);
  const [angleDraft, setAngleDraft] = useState('0');
  const [placingNote, setPlacingNote] = useState(false);
  // Revisi 17 Des: tangga otomatis — menunggu klik titik awal di kanvas.
  const [stairPick, setStairPick] = useState<{ voidKey: string; shape: AutoShape } | null>(null);
  useEffect(() => setStairPick(null), [floor]);
  // Revisi 3D 17 Des: taruh tiang railing tangga di kanvas (klik = tiang; Shift + klik = sudut 45° dari tiang sebelumnya).
  const [railPick, setRailPick] = useState<{ stairId: string; railId: string } | null>(null);
  const [railCursor, setRailCursor] = useState<{ q: Pt; deg: number | null } | null>(null);
  useEffect(() => setRailPick(null), [floor]);
  const railActive = railPick ? (site.stairs || []).find((x) => x.id === railPick.stairId)?.railings?.find((r) => r.id === railPick.railId) || null : null;
  const railPointAt = (p: { x: number; y: number }, shift: boolean): { q: Pt; deg: number | null } => {
    const cur = railBuf.current ?? railActive?.posts ?? [];
    const last = cur[cur.length - 1];
    if (shift && last) {
      const { u, deg, t } = snapAngleStep(last, [p.x, p.y]);
      const tt = Math.max(0.05, Math.round(t * 20) / 20);
      return { q: [Math.round((last[0] + u[0] * tt) * 1000) / 1000, Math.round((last[1] + u[1] * tt) * 1000) / 1000], deg };
    }
    return { q: [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100], deg: null };
  };
  // Klik beruntun sebelum denah tersimpan ulang: tiang terakhir disimpan di ref agar tidak saling menimpa.
  const railBuf = useRef<[number, number][] | null>(null);
  useEffect(() => {
    railBuf.current = null;
  }, [railActive?.posts]);
  const setRailPosts = (posts: [number, number][]) => {
    if (!railPick) return;
    railBuf.current = posts;
    onChange({
      ...site,
      stairs: (site.stairs || []).map((st) =>
        st.id === railPick.stairId ? { ...st, railings: (st.railings || []).map((r) => (r.id === railPick.railId ? { ...r, posts } : r)) } : st
      ),
    });
  };
  const [editingNote, setEditingNote] = useState<RabPlanNote | null>(null);
  const [noteText, setNoteText] = useState('');
  const [selectedOpKey, setSelectedOpKey] = useState<string | null>(null);
  /** 28 Des: pilih banyak jendela (Shift + klik, atau tombol Pilih banyak untuk HP). */
  const [multiOps, setMultiOps] = useState<string[]>([]);
  const [opMulti, setOpMulti] = useState(false);
  // Revisi 17 Des: Shift + klik bukaan bertumpuk → pilih salah satu.
  const [opPick, setOpPick] = useState<{ left: number; top: number; keys: string[] } | null>(null);
  /** QA 18 Des: menu Shift + klik kanan — mode tumpuan balok induk/anak/ring baru. */
  const [attachMenu, setAttachMenu] = useState<{ left: number; top: number } | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  /** 27 Des: geseran tombol panah yang belum disimpan. */
  const [keyMove, setKeyMove] = useState<KeyMove | null>(null);
  /** Revisi 15 Des B4b: garis atap manual yang dipilih di kanvas. */
  const [selRoofLine, setSelRoofLine] = useState<{ rid: string; lid: string } | null>(null);
  useEffect(() => setSelRoofLine(null), [floor]);
  // Tahap 5: filter balok, alat struktur, kolom/sloof terpilih, overlay lantai lain.
  const [localBeamView, setLocalBeamView] = useState<BeamFilter[]>([]);
  const beamView: BeamFilter[] = site.beam_view ?? localBeamView;
  const setBeamView = (v: BeamFilter[]) => {
    setLocalBeamView(v);
    if (!viewOnly) {
      const nx = { ...site, beam_view: v.length ? v : undefined };
      siteRef.current = nx;
      onChangeRaw(nx);
    }
  };  // Revisi 11 Des: tombol mode Normal pindah ke top bar 1 (kiri Undo).
  const normalMode = beamView.length === 0 && extraShow.length === DEFAULT_EXTRA.length && DEFAULT_EXTRA.every((k) => extraShow.includes(k)) && !viewRoom;
  const setNormalMode = () => { setExtraShow([...DEFAULT_EXTRA]); setBeamView([]); setViewRoom(false); };

  /** 26 Des (Fariz): Mode & Layer › Sembunyikan Tampilan Struktur — kolom, pondasi, sloof, balok & besi (2D dan 3D). */
  const structHidden = !showStruct && beamView.length === 0 && !extraShow.some((k) => STRUCT_EXTRA.includes(k));
  /** Layer struktur yang menyala sebelum disembunyikan; dikembalikan saat filternya dimatikan. */
  const structLayersRef = useRef<{ beam: BeamFilter[]; extra: ShowExtra[] }>({ beam: [], extra: [] });
  const setStructHidden = (hide: boolean) => {
    if (hide) {
      structLayersRef.current = { beam: beamView, extra: extraShow.filter((k) => STRUCT_EXTRA.includes(k)) };
      setExtraShow(extraShow.filter((k) => !STRUCT_EXTRA.includes(k)));
      if (beamView.length) setBeamView([]);
      setStructTool(null);
      setStructHint('');
    } else {
      const { beam, extra } = structLayersRef.current;
      if (extra.length) setExtraShow([...extraShow, ...extra]);
      if (beam.length) setBeamView(beam);
      structLayersRef.current = { beam: [], extra: [] };
    }
    onShowStructChange(!hide);
  };
  const [structTool, setStructTool] = useState<StructTool>(null);
  const [sloofDraft, setSloofDraft] = useState<Pt | null>(null);
  /** Revisi 15 Des: pratinjau ujung balok mengikuti kursor (Shift = kunci sudut). */
  const [beamCursor, setBeamCursor] = useState<{ q: Pt; deg: number | null } | null>(null);
  const [plumbTool, setPlumbTool] = useState<PlumbTool>(null);
  /** Revisi 15 Des: filter pipa (Bersih/Kotor/Hujan) + pipa yang dipilih untuk diedit. */
  const [pipeFilter, setPipeFilter] = useState<RabPipeKind | null>(null);
  const [selPipe, setSelPipe] = useState<string | null>(null);
  /** Denah dibuat transparan saat menaruh titik pemipaan. */
  const plumbFade = 0.35;
  const [selectedCol, setSelectedCol] = useState<Pt | null>(null);
  /** Kolom struktur Area terpilih (`<id area>:<nomor titik>`). */
  const [acolSel, setAcolSel] = useState<string | null>(null);
  const [selectedBeamId, setSelectedBeamId] = useState<string | null>(null);
  const structTemplates = useStructureTemplates();
  /** Update 22 Des: balok/sloof asli yang sudah dihapus (garis putus-putus) dan dipilih untuk dipulihkan. */
  const [ghostBeamId, setGhostBeamId] = useState<string | null>(null);
  /** Kartu kembalikan KP parapet terbuka. */
  const [parGhost, setParGhost] = useState(false);
  const [overlay, setOverlay] = useState<OverlayState>(OVERLAY_INIT);
  const [structHint, setStructHint] = useState('');

  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const worldRef = useRef<SVGGElement>(null);

  const d = useMemo(() => {
    const vs = viewSite(site, 'canvas');
    const dr = drawFloor(vs, floor, { nameScale: fontRoom / 100, stairInd: !extraShow.includes('NO_STAIR_IND'), stairLabel: selectedStairId });
    const prims = [
      ...structurePrims(vs, floor).filter((q) => showStruct || (q.layer === 'PONDASI' && extraShow.includes('CAKAR')) || (q.layer === 'KOLOM' && extraShow.includes('KOLOM'))),
      ...(extraShow.includes('GANTUNG') ? [...hangerPrims(vs, dr.openings), ...wallBeamPrims(vs, floor)] : []),
      ...beamFiltersFor(vs, floor)
        .filter((k) => beamView.includes(k))
        .flatMap((k) => beamPrims(vs, floor, k, dr.pos)),
      ...dr.prims,
      ...(showDims ? dimensionPrimsMulti(vs, floor, dimModes) : []),
    ];
    const copies = unitCopiesFor(vs, floor, dr);
    const join = (b: typeof dr.bounds) => ({ x0: Math.min(b.x0, copies.bounds.x0), y0: Math.min(b.y0, copies.bounds.y0), x1: Math.max(b.x1, copies.bounds.x1), y1: Math.max(b.y1, copies.bounds.y1) });
    // Tanpa salinan unit, `copies.bounds` = batas bangunan itu sendiri.
    return { ...dr, prims: [...prims, ...copies.prims], bounds: join(dr.bounds), ...(dr.viewBounds ? { viewBounds: copies.prims.length ? join(dr.viewBounds) : dr.viewBounds } : {}) };
  }, [site, floor, showStruct, showDims, dimModes.join(","), beamView, extraShow, fontRoom, selectedStairId, finishAssets.version]);

  // Tahap 5: kolom (untuk klik/inspektor), segmen sloof, overlay.
  /** Kolom bisa dipilih saat strukturnya tampil atau filter Tampilan › Kolom menyala. */
  const colsOn = showStruct || extraShow.includes('KOLOM');
  const cols = useMemo(() => (colsOn ? columnsOf(site, floor, d.pos) : []), [site, floor, d.pos, colsOn]);
  /** Kolom yang bisa dipilih & digeser: ditambah KP otomatis Dinding Parapet. */
  const pickCols = useMemo(() => (colsOn ? [...cols, ...parapetCols(site, floor, d.pos)] : cols), [site, floor, d.pos, colsOn, cols]);
  const parOff = useMemo(() => (colsOn ? (site.column_overrides || []).filter((o) => o.par && o.floor === floor) : []), [site, floor, colsOn]);
  // Update 22 Des: balok, ring, dan sloof (buatan user maupun asli sistem) untuk filter Tampilan yang aktif.
  // 1 Jan: filter Balok Induk & Anak mengedit balok yang ditampilkannya. Di lantai terbawah itu balok milik lantai di atasnya.
  const indukView = extraShow.includes('INDUK');
  const ownFilters = useMemo(() => beamFiltersFor(site, floor), [site, floor]);
  const beamFloor = indukView && !ownFilters.includes('BALOK') && beamFiltersFor(site, floor + 1).includes('BALOK') ? floor + 1 : floor;
  const beamEdit = useMemo(() => {
    const own: BeamFilter[] = [...beamView];
    if (indukView && beamFloor === floor) for (const k of ['BALOK', 'RING'] as const) if (ownFilters.includes(k) && (k === 'BALOK' || !ownFilters.includes('BALOK')) && !own.includes(k)) own.push(k);
    const a = own.length ? editBeams(site, floor, own, d.pos) : { list: [], removed: [] };
    // Ring di bawah Rooftop dan balok Rooftop adalah data yang sama, jadi jangan didaftar dua kali.
    if (beamFloor === floor || (own.includes('RING') && ownFilters.includes('RING'))) return a;
    const b = editBeams(site, beamFloor, ['BALOK'], d.pos);
    return { list: [...a.list, ...b.list], removed: [...a.removed, ...b.removed] };
  }, [site, floor, beamFloor, ownFilters, d.pos, beamView, indukView]);
  const selectedBeam = selectedBeamId ? beamEdit.list.find((b) => b.id === selectedBeamId) || null : null;
  // Update 22 Des: Dinding Tambahan yang dipilih di kanvas.
  const [xwSel, setXwSel] = useState<ExtraWallSel | null>(null);
  /** Update 22 Des malam: balok manual di dinding. */
  const [wbSel, setWbSel] = useState<string | null>(null);
  const wbHosts = useMemo(() => beamHosts(site, floor), [site, floor]);
  const wbBeam = wbSel ? site.wall_beams?.find((b) => b.id === wbSel && b.floor === floor) || null : null;
  /** Lisplang beton: sisi dak terpilih, dots terpilih & tepi yang dituju saat menyeret dari panel. */
  const [lispSel, setLispSel] = useState<string | null>(null);
  const [lispDot, setLispDot] = useState<number | null>(null);
  const [lispAim, setLispAim] = useState<string | null>(null);
  const lispList = useMemo(() => lispRuns(site, floor).filter((g) => !site.rooms.find((r) => r.id === g.roomId)?.view_hidden), [site, floor]);
  const lispRun = lispSel ? lispList.find((g) => g.key === lispSel) || null : null;
  /** Roster berkeping: bidang terpilih, motif yang menunggu klik dinding, dan titik yang dituju saat menyeret dari palet. */
  const [rosterSel, setRosterSel] = useState<string | null>(null);
  const [rosterPick, setRosterPick] = useState<RabRosterMotif | null>(null);
  const [rosterAim, setRosterAim] = useState<{ x: number; y: number } | null>(null);
  /** Kaca sudut: terpilih, model yang menunggu klik sudut, titik yang dituju, dan alasan pemasangan ditolak. */
  const [cgSel, setCgSel] = useState<string | null>(null);
  const [cgPick, setCgPick] = useState<CornerPreset | null>(null);
  /** Kartu pintu/jendela/pagar yang menunggu klik dinding, dan titik yang sedang dituju (seret atau arahkan). */
  const [opnPick, setOpnPick] = useState<string | null>(null);
  /** Lampu / alat listrik dari tab Finishing yang sedang dipasang berkali-kali, dan titik sasarannya. */
  const [elPick, setElPick] = useState<ElecAsset | null>(null);
  const [elAim, setElAim] = useState<{ a: ElecAsset; p: PlanPoint | null } | null>(null);
  const [opnAim, setOpnAim] = useState<{ id: string; p: PlanPoint | null } | null>(null);
  const [cgAim, setCgAim] = useState<{ x: number; y: number } | null>(null);
  const [cgNote, setCgNote] = useState('');
  /** Kamar mandi: benda terpilih (`scr:` / `nic:` / `wp:`), bentuk yang menunggu klik & titik yang dituju. */
  const [bathSel, setBathSel] = useState<string | null>(null);
  const [bathPick, setBathPick] = useState<BathPick | null>(null);
  const [bathAim, setBathAim] = useState<{ x: number; y: number } | null>(null);
  /** Mezzanine / split level terpilih, jenis yang sedang dipasang, dan titik bidiknya. */
  const [mezzSel, setMezzSel] = useState<string | null>(null);
  const [mezzPick, setMezzPick] = useState<MezzPick | null>(null);
  const [mezzAim, setMezzAim] = useState<{ kind: MezzPick; p: { x: number; y: number } } | null>(null);
  /** Taman & kolam: elemen terpilih, yang sedang dipasang, dan titik bidiknya. */
  const [landSel, setLandSel] = useState<string | null>(null);
  const [landPick, setLandPick] = useState<LandPick | null>(null);
  const [landAim, setLandAim] = useState<{ pick: LandPick; p: { x: number; y: number } } | null>(null);
  const landOn = landById(site, landSel)?.floor === floor ? landSel : null;
  // 29 Des: klik di luar elemen Taman & Kolam membatalkan sorotannya, seperti dropdown yang menutup. Menggeser atau memutar kamera tidak.
  useEffect(() => {
    if (!landOn) return;
    let from: { x: number; y: number; id: number } | null = null;
    const outside = (t: EventTarget | null) => {
      const el = t instanceof Element ? t : null;
      if (!el || el.closest('[data-testid="land-layer"], [data-testid="land3d"], [data-land-keep]')) return false;
      if (el.closest('[data-testid="dwg-side-panel"]')) return true;
      return !!canvasBoxRef.current?.contains(el) && !el.closest('button, input, select, textarea, a, label');
    };
    const down = (e: PointerEvent) => {
      from = e.isPrimary && e.button === 0 && outside(e.target) ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
    };
    const up = (e: PointerEvent) => {
      if (from && e.pointerId === from.id && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) setLandSel((v) => (v === landOn ? null : v));
      from = null;
    };
    // Fase capture: pilihan baru dari klik yang sama (elemen lain di 3D) dipasang sesudahnya.
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
    };
  }, [landOn]);
  /** 26 Des: bidang tanah terpilih & alat Potong Garis. */
  const [plotSel, setPlotSel] = useState<string | null>(null);
  const plots2d = useMemo(() => plotsOn(site, floor), [site, floor]);
  const plotOn = site.plots?.find((p) => p.id === plotSel) ?? null;
  const cut = useCutTool(site, floor, structTool === 'cut' && !readOnly);
  /** 29 Des: Edit Struktur Tanah. */
  const landEdit = useLandEdit(site);
  const landEditOn = structTool === 'landEdit' && !readOnly && !!landEdit.plot;
  const landDocked = landEditOn && !mobile && sidebarOpen && sidebarTab === 'plot' && canvasView === '2D';
  const mezzOn = mezzById(site, mezzSel)?.floor === floor ? mezzSel : null;
  const bathOn = bathSel && bathAlive(site, floor, bathSel) ? bathSel : null;
  /** Ornamen arch: terpilih, bentuk yang menunggu klik dinding & titik yang dituju. */
  const [archSel, setArchSel] = useState<string | null>(null);
  const [archPick, setArchPick] = useState<ArchPreset | null>(null);
  const [archAim, setArchAim] = useState<{ x: number; y: number } | null>(null);
  const archItem = useMemo(() => (archSel ? archItems(site, floor).find((x) => x.id === archSel) || null : null), [site, floor, archSel]);
  /** Kantilever: bentuk yang menunggu klik jendela & titik yang dituju saat menyeret dari palet (terpilih = bukaannya). */
  const [cantPick, setCantPick] = useState<CantPreset | null>(null);
  const [cantAim, setCantAim] = useState<{ x: number; y: number } | null>(null);
  const rosterItem = useMemo(() => (rosterSel ? rostersOf(site, floor).find((x) => x.id === rosterSel) || null : null), [site, floor, rosterSel]);
  /** Update 22 Des malam: dots topian terpilih (milik bukaan terpilih). */
  const [topDot, setTopDot] = useState<number | null>(null);
  const [topErr, setTopErr] = useState('');
  useEffect(() => {
    setTopDot(null);
    setTopErr('');
  }, [selectedOpKey]);
  /** Update 22 Des: lampu terpilih di kanvas (kunci lampu). */
  const [lampSel, setLampSel] = useState<string | null>(null);
  /** Update 22 Des: alat listrik terpilih & halaman Edit Rumah MCB. */
  const [elecSel, setElecSel] = useState<string | null>(null);
  /** Alat pemipaan terpilih: "F|id" furnitur atau "P|id" titik pemipaan. */
  const [pipeFixSel, setPipeFixSel] = useState<string | null>(null);
  /** Ground tank terpilih (id titiknya): pegangannya tampil di denah Ground, 3D & potongan. */
  const tankOn = pipeFixSel?.startsWith('P|') ? (tankById(site, pipeFixSel.slice(2))?.id ?? null) : null;
  /** Sisi pipa / ball valve otomatis yang terpilih di kanvas & alasan geseran terakhir ditolak. */
  const [pipeNetSel, setPipeNetSel] = useState<string | null>(null);
  const [pipeNetErr, setPipeNetErr] = useState('');
  /** Letak klik di pipa terpilih & kabar dari sistem (bukan penolakan). */
  const [pipeAt, setPipeAt] = useState<V3 | null>(null);
  const [pipeNote, setPipeNote] = useState('');
  /** Pipa lain yang ikut dipilih untuk dibungkus (Shift + klik), & mode pilih banyak untuk layar sentuh. */
  const [pipeMore, setPipeMore] = useState<string[]>([]);
  const [pipeMulti, setPipeMulti] = useState(false);
  /** Klik sisi pipa / ball valve / pembungkus. */
  const pickPipe = (key: string, multi = false, at: V3 | null = null) => {
    const run = (k: string | null) => !!k && /^[RM]\|/.test(k);
    if ((multi || pipeMulti) && run(pipeNetSel) && run(key)) {
      if (key !== pipeNetSel) setPipeMore((l) => (l.includes(key) ? l.filter((x) => x !== key) : [...l, key]));
      return;
    }
    if (key !== pipeNetSel) clearSelection();
    setPipeNetSel(key);
    setPipeAt(at);
    setPipeNote('');
  };
  /** Hapus sisi pipa sampai pertigaan (T) terdekat dari `at`; ujung-ujungnya disambung lagi otomatis. */
  const removePipe = (key: string, at: V3 | null) => {
    const run = pipeNetOf(site).runs.find((r) => runKey(r) === key);
    if (!run || readOnly) return;
    const r = tryRemoveRun(site, run, rabUid(), at?.[run.ax]);
    if ('site' in r && !r.note) {
      onChange(r.site);
      setPipeNetSel(null);
      setPipeNetErr('');
      setPipeNote('');
      return;
    }
    if (key !== pipeNetSel) pickPipe(key, false, at);
    setPipeNetErr('error' in r ? r.error : '');
    setPipeNote('note' in r && r.note ? r.note : '');
  };
  /** Tambah pipa sendiri dari pipa otomatis (gambar di denah). */
  const [pipeAdd, setPipeAdd] = useState<PipeDraft | null>(null);
  const [pipeAddErr, setPipeAddErr] = useState('');
  useEffect(() => {
    setPipeAdd(null);
    setPipeAddErr('');
  }, [floor, level3d, canvasView]);
  const startPipeAdd = (key?: string, at?: V3 | null) => {
    if (readOnly) return;
    if (!extraShow.includes('PIPA')) setExtraShow([...extraShow, 'PIPA']);
    const net = pipeNetOf(site);
    const run = key ? net.runs.find((r) => runKey(r) === key) : undefined;
    const seg = run && net.segs.find((s) => s.run === run.id && (at ? s.floor === floor && s.under === ground2d : true));
    const v = run && seg ? runViews(net, seg.floor, seg.under).filter((x) => x.run.id === run.id) : [];
    const s = v.length ? pipeStart(site, v, seg!.floor, seg!.under, at ? [at[0], at[1]] : [(run!.a[0] + run!.b[0]) / 2, (run!.a[1] + run!.b[1]) / 2], 1) : null;
    clearSelection();
    setPlumbTool(null);
    setStructTool(null);
    if (mobile) setSidebarOpen(false);
    // Dari 3D: pindah dulu ke denahnya.
    if (view3d) {
      setCanvasView('2D');
      setLevel3d(seg?.under ? 'GROUND' : 'FLOOR');
    }
    // Lantai/tampilan yang berganti membatalkan gambar, jadi alatnya dinyalakan sesudahnya.
    setTimeout(() => {
      setPipeAddErr('');
      setPipeAdd(s ? draftFrom(site, s) : NEW_DRAFT);
    }, 0);
  };
  const finishPipeAdd = (d: PipeDraft) => {
    if (!d.start) return;
    const r = tryAddPipe(site, d.start, draftPts(d), d.inch, rabUid());
    if ('error' in r) return setPipeAddErr(r.error);
    onChange(r.site);
    setPipeAdd(null);
    setPipeAddErr('');
    pickPipe(r.key);
  };
  /** Jalur yang disorot bila sisi pipa terpilih dipakai beberapa tujuan (id NetPath). */
  const [pipeRoute, setPipeRoute] = useState<string | null>(null);
  const pipePaths = useMemo(() => (pipeNetSel ? pathsAt(pipeNetOf(pipeSite), pipeNetSel) : []), [pipeSite, pipeNetSel]);
  const pipePath = pipePaths.find((p) => p.id === pipeRoute) ?? pipePaths[0] ?? null;
  const pipeAcc = accOf(site, pipeFixSel);
  const [panelPage, setPanelPage] = useState<string | null>(null);
  const xwRoom = xwSel ? site.rooms.find((r) => r.id === xwSel.room) || null : null;
  const xwWall = xwRoom?.extra_walls?.find((w) => w.id === xwSel?.id) || null;
  const ghostBeam = ghostBeamId ? beamEdit.removed.find((b) => b.id === ghostBeamId) || null : null;
  const selectedColumn = selectedCol ? pickCols.find((c) => Math.abs(c.x - selectedCol[0]) < 0.03 && Math.abs(c.y - selectedCol[1]) < 0.03) || null : null;
  const areaCols = useMemo(() => areaColumnPoints(site).filter((c) => c.floor === floor), [site, floor]);
  const acolKey = (c: AreaColumn) => `${c.area_id}:${c.idx}`;
  const selAcol = acolSel ? areaCols.find((c) => acolKey(c) === acolSel) || null : null;
  const plintEditing = !readOnly && (structTool === 'plint' || structTool === 'addPlint' || (!structTool && extraShow.includes('PLINT')));
  const plintSegs = useMemo(() => (plintEditing ? plintSegments(site, floor, d.pos) : []), [site, floor, d.pos, plintEditing]);
  const selectedPlint = selectedPlintKey ? plintSegs.find((g) => g.key === selectedPlintKey) || null : null;
  const ovFloor = overlay.floor != null && overlay.floor !== floor && floors.includes(overlay.floor) ? overlay.floor : null;
  const ovDraw = useMemo(() => (ovFloor != null ? drawFloor(viewSite(site, 'canvas'), ovFloor) : null), [site, ovFloor]);
  useEffect(() => {
    // Ganti lantai: batalkan alat & pilihan struktur yang terikat lantai.
    setPipeNetSel(null);
    setPipeNetErr('');
    setXwSel(null);
    setLispSel(null);
    setRosterSel(null);
    setCgSel(null);
    setArchSel(null);
    setBathSel(null);
    setMezzSel(null);
    setLandSel(null);
    setPlotSel(null);
    setLampSel(null);
    setElecSel(null);
    setSelectedCol(null);
    setAcolSel(null);
    setSelectedBeamId(null);
    setGhostBeamId(null);
    setParGhost(false);
    setSelectedPlintKey(null);
    setSloofDraft(null);
    setStructHint('');
    setStructTool((t) => (t === 'addSloof' ? null : t));
  }, [floor]);

  const wallSegments = useMemo(() => wallClickableSegments(site, floor, d.pos), [site, floor, d.pos]);
  const selectedOp = useMemo(() => (selectedOpKey ? d.openings.find((o) => opKey(o) === selectedOpKey) || null : null), [d.openings, selectedOpKey]);
  // 28 Des: jendela yang dipilih bersama. Hanya berlaku selama bukaan terpilih ada di dalamnya, jadi pilihan lain otomatis membatalkannya.
  const pickedOps = useMemo(() => (selectedOpKey && multiOps.includes(selectedOpKey) ? d.openings.filter((o) => multiOps.includes(opKey(o))) : []), [d.openings, multiOps, selectedOpKey]);
  const opGroup = useMemo(() => windowGroupOf(d.openings, selectedOp), [d.openings, selectedOp]);
  const hotOps = useMemo(() => [...new Set([...pickedOps, ...opGroup].map(opKey))], [pickedOps, opGroup]);
  useEffect(() => {
    if (selectedOpKey) return;
    setOpMulti(false);
    setMultiOps([]);
  }, [selectedOpKey]);
  /** Tambah/lepas satu jendela dari pilihan; jendela segrup ikut semuanya. */
  const toggleOp = (o: PlacedOpening) => {
    const k = opKey(o);
    const base = pickedOps.length ? pickedOps.map(opKey) : selectedOp?.type.kind === 'JENDELA' ? (opGroup.length ? opGroup.map(opKey) : [opKey(selectedOp)]) : [];
    const mine = [k, ...windowGroupOf(d.openings, o).map(opKey)];
    const next = base.includes(k) ? base.filter((x) => !mine.includes(x)) : [...new Set([...base, ...mine])];
    setOpPick(null);
    setMultiOps(next);
    setSelectedOpKey(next.includes(k) ? k : (next[next.length - 1] ?? null));
  };
  const stairsHere = useMemo(() => stairsOn(site.stairs, floor), [site.stairs, floor]);
  const stairGeos = useMemo(() => new Map(stairsHere.map((st) => [st.id, stairGeometry(st)])), [stairsHere]);
  // T6: View Tangga → ruangan yang tertutup penuh tangga disembunyikan; View Ruangan → tangga disembunyikan.
  const hiddenRoomIds = useMemo(() => {
    const out = new Set<string>();
    if (!viewStair) return out;
    for (const r of rooms) {
      const rc = d.pos.get(r.id);
      if (!rc) continue;
      const pts = roomPolyOf(r, rc);
      if (stairsHere.some((st) => { const g = stairGeos.get(st.id); return g ? pts.every((q) => stairHit(g, q[0], q[1])) : false; })) out.add(r.id);
    }
    return out;
  }, [viewStair, rooms, d.pos, stairsHere, stairGeos]);
  const hiddenRects = useMemo(() => rooms.filter((r) => hiddenRoomIds.has(r.id)).map((r) => d.pos.get(r.id)).filter((x): x is Rect => !!x), [rooms, hiddenRoomIds, d.pos]);
  // DWG Notulen 01 T6c: titik acuan snap magnetik (kolom lantai ini + proyeksi kolom lantai di bawahnya) & garis bantu.
  const lowerCols = useMemo(() => (floor > lowestFloor && floors.includes(floor - 1) ? columnsOf(site, floor - 1) : []), [site, floor, floors, lowestFloor]);
  const alignPts = useMemo<Pt[]>(() => [...cols.map((c) => [c.x, c.y] as Pt), ...lowerCols.map((c) => [c.x, c.y] as Pt)], [cols, lowerCols]);
  const [guide, setGuide] = useState<{ x?: number; y?: number } | null>(null);
  /**
   * Revisi 14 Des: kolom yang digeser di dinding menempel (snap) ke as kolom lain, as dinding lain dan muka dinding,
   * baik dengan as kolom maupun sisi kolom (½ P / ½ L), meski kolom/dinding lain berada di dinding berbeda.
   */
  const wallSnapLines = useMemo(() => {
    const xs: { v: number; g: number }[] = [];
    const ys: { v: number; g: number }[] = [];
    const t2 = (d.wallT || 0.15) / 2;
    for (const w of wallLines(site, floor, d.pos)) {
      if (w.o === 'V') for (const v of [w.c, w.c - t2, w.c + t2]) xs.push({ v, g: v });
      else if (w.o === 'H') for (const v of [w.c, w.c - t2, w.c + t2]) ys.push({ v, g: v });
    }
    return { xs, ys };
  }, [site, floor, d.pos, d.wallT]);
  const alignOnWall = (x: number, y: number, skip?: Pt | null, half?: { hx: number; hy: number }): { x: number; y: number; gx?: number; gy?: number } => {
    let best = { x, y } as { x: number; y: number; gx?: number; gy?: number };
    let bd = 0.1;
    const xs: { v: number; g: number }[] = [];
    const ys: { v: number; g: number }[] = [];
    for (const c of alignPts) {
      if (skip && Math.abs(c[0] - skip[0]) < 0.005 && Math.abs(c[1] - skip[1]) < 0.005) continue;
      xs.push({ v: c[0], g: c[0] });
      ys.push({ v: c[1], g: c[1] });
    }
    xs.push(...wallSnapLines.xs);
    ys.push(...wallSnapLines.ys);
    const offX = half ? [0, half.hx, -half.hx] : [0];
    const offY = half ? [0, half.hy, -half.hy] : [0];
    for (const c of xs)
      for (const o of offX) {
        const tx = c.v + o; // as kolom di tx → as/sisi kolom tepat di garis c
        const dx = Math.abs(tx - x);
        if (dx >= bd) continue;
        const w = snapToWall(site, floor, tx, y, 0.1);
        if (w && Math.abs(w.x - tx) < 0.01) {
          best = { x: w.x, y: w.y, gx: c.g };
          bd = dx;
        }
      }
    for (const c of ys)
      for (const o of offY) {
        const ty = c.v + o;
        const dy = Math.abs(ty - y);
        if (dy >= bd) continue;
        const w = snapToWall(site, floor, x, ty, 0.1);
        if (w && Math.abs(w.y - ty) < 0.01) {
          best = { x: w.x, y: w.y, gy: c.g };
          bd = dy;
        }
      }
    return best;
  };
  /** Update 22 Des: lampu lantai ini (ruangan + topian). */
  const lamps = useMemo(() => allLamps(site, floor, d.pos), [site, floor, d.pos]);
  const elecs = useMemo(() => allElec(site, floor, d.pos), [site, floor, d.pos]);
  const selElec = elecSel ? elecs.find((p) => p.d.id === elecSel) || null : null;
  const selLamp = lampSel ? lamps.find((l) => l.key === lampSel) || null : null;
  const showBersih = extraShow.includes('BERSIH');
  const hidePeil = extraShow.includes('NO_PEIL');
  const pipeDraw = sidebarTab === 'pipe' && plumbTool != null;
  const dimOthers = beamView.length > 0 || extraShow.some((k) => !QUIET_EXTRA.includes(k));
  /** 27 Des: garis & dots dak hanya tampil dan bisa diedit saat filter Dak Lantai aktif atau menu Ruangan Dak Lantai terbuka. */
  const dakFilter = extraShow.includes('DAK');
  const dakEdit = dakFilter || dakMenu;
  /** Filter aktif: ruangan yang dak-nya belum pernah diubah pun bisa langsung digeser dots-nya. */
  const dakShown = (r: RabRoom) => hasInnerSlab(r) || (dakFilter && (r.area ? areaHasDak(site, r) : hasSlab(r, site) && (!site.dak_lantai || floorKey(r) > Math.min(...site.rooms.map(floorKey)))));
  /**
   * Update 22 Des: filter Tampilan aktif = hanya objek yang cocok dengan filter itu yang bisa diklik & diedit.
   * null = tidak ada filter; selain itu pemilih elemen kanvas yang tetap hidup (balok/ring/sloof lewat beamHitAt).
   */
  const lockAllow = useMemo<string[] | null>(() => {
    if (editLock) return ['edit-locked'];
    const pipeOn = sidebarTab === 'pipe' && pipeFilter != null;
    if (!dimOthers && !pipeOn) return null;
    const a = new Set<string>(['beam-edit', 'beam-ghost', 'land-hit']);
    if (extraShow.includes('KOLOM') || extraShow.includes('CAKAR')) {
      a.add('plan-column');
      a.add('par-col-ghost');
      a.add('plan-area-column');
    }
    if (extraShow.includes('GANTUNG')) ['plan-opening-hit', 'wall-beam-layer'].forEach((t) => a.add(t));
    // Balok anak di dinding juga tampil di filter Balok Induk & Anak.
    if (extraShow.includes('INDUK')) a.add('wall-beam-layer');
    if (extraShow.includes('PLINT')) a.add('plan-plint-seg');
    if (extraShow.includes('DAK')) ['inner-dot', 'inner-edge', 'dak-hit', 'dot-pick'].forEach((t) => a.add(t));
    if (extraShow.includes('LISTRIK')) ['lamp-layer', 'elec-layer', 'cable-hit'].forEach((t) => a.add(t));
    if (extraShow.includes('PIPA')) ['pipe-fix-layer', 'pipe-net-layer'].forEach((t) => a.add(t));
    if (extraShow.includes('BESI')) a.add('rebar-hit');
    if (pipeOn) a.add('pipe-filter-layer');
    return Array.from(a);
  }, [editLock, dimOthers, extraShow, sidebarTab, pipeFilter]);
  const lockOn = lockAllow != null;
  /** Mode MEP 3D sedang terbuka: kabel, pipa, lampu & alatnya bisa diklik tanpa menyalakan filter. */
  const [mep3d, setMep3d] = useState(false);
  /** Kabel yang diklik: kunci ruasnya & kabel lain di titik yang sama. */
  const [cabPick, setCabPick] = useState<{ keys: string[]; sel: string } | null>(null);
  const [cabTo, setCabTo] = useState<string | null>(null);
  const cabOn = (extraShow.includes('LISTRIK') || mep3d) && !editLock ? cabPick : null;
  const cabPaths = useMemo(() => {
    const q = cableSel(site, cabOn?.sel ?? null);
    return q ? cablePaths(site, q.c, q.seg) : [];
  }, [site, cabOn]);
  const cabPath = cabPaths.find((p) => p.id === cabTo) ?? cabPaths[0] ?? null;
  const cabLines = useMemo(() => {
    const q = cableSel(site, cabOn?.sel ?? null);
    return q && cabPath ? pathLines3(q.c, cabPath) : null;
  }, [site, cabOn, cabPath]);
  /** Filter struktur aktif: klik kolom/balok menampilkan info besinya. */
  const structOn = beamView.length > 0 || ['KOLOM', 'GANTUNG', 'BESI', 'INDUK'].some((k) => extraShow.includes(k as ShowExtra));
  const [rebarPick, setRebarPick] = useState<{ keys: string[]; sel: string; d3?: boolean } | null>(null);
  const rebarSel = (structOn || rebarPick?.d3) && rebarPick && !editLock ? rebarEl(site, rebarPick.sel) : null;
  const columnAt = (q: [number, number]) => columnsOf(site, floor, d.pos).find((c) => Math.hypot(c.x - q[0], c.y - q[1]) < 0.02);
  const rebarAcol = rebarSel && !rebarSel.s.b && rebarSel.floor === floor ? areaCols.find((c) => Math.hypot(c.p[0] - rebarSel.s.a[0], c.p[1] - rebarSel.s.a[1]) < 0.02) : undefined;
  /** Info besi balok yang sedang diedit di denah. */
  const beamRebar = useMemo(() => {
    const mid = selectedBeam && structOn ? [(selectedBeam.x1 + selectedBeam.x2) / 2, (selectedBeam.y1 + selectedBeam.y2) / 2] : null;
    if (!mid || !selectedBeam) return null;
    if (selectedBeam.layer === 'SLOOF') return rebarAt(site, floor, floor === lowestFloor, mid[0], mid[1]).find((e) => e.kind === 'SLOOF' && !!e.s.b) ?? null;
    // Lantai yang puncak dindingnya memikul balok ini; ring tampil di lantai itu, induk/anak di atasnya.
    const f = selectedBeam.top || floors.length < 2 ? selectedBeam.floor : selectedBeam.floor - 1;
    const near = rebarAt(site, f + 1, false, mid[0], mid[1]).concat(rebarAt(site, f, false, mid[0], mid[1])).filter((e) => e.floor === f && !!e.s.b);
    return near.find((e) => e.kind === selectedBeam.kind) ?? near.find((e) => ['INDUK', 'ANAK', 'RING'].includes(e.kind)) ?? null;
  }, [site, selectedBeam, structOn, floor, floors.length, lowestFloor]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Filter Balok Induk & Anak; ikut menyala bersama Balok Struktur Lantai. */
  const indukOn = indukView || (beamView.includes('BALOK') && beamFiltersFor(site, floor).includes('BALOK'));
  const lockNames = [
    ...(extraShow.includes('CAKAR') ? ['Cakar Ayam'] : []),
    ...(beamView.includes('SLOOF') ? ['Sloof'] : []),
    ...(extraShow.includes('KOLOM') ? ['Kolom'] : []),
    ...(extraShow.includes('GANTUNG') ? ['Balok Gantung (lewat pintu/jendelanya) & Balok di Dinding'] : []),
    ...(beamView.includes('BALOK') ? ['Balok Struktur Lantai'] : []),
    ...(indukOn && !beamView.includes('BALOK') ? ['Balok Induk & Anak'] : []),
    ...(beamView.includes('RING') ? ['Ring Balok'] : []),
    ...(extraShow.includes('PLINT') ? ['Plint'] : []),
    ...(dakFilter ? ['Dak Lantai (klik ruangannya, lalu geser dots ungu)'] : []),
    ...(extraShow.includes('LISTRIK') ? ['Kelistrikan'] : []),
    ...(extraShow.includes('PIPA') ? ['Pemipaan'] : []),
    ...(extraShow.includes('BESI') ? ['Kolom, Sloof & Balok (info besi)'] : []),
    ...(lockAllow?.includes('pipe-filter-layer') ? ['Pipa'] : []),
  ].join(', ');
  const lockKey = lockAllow ? [...lockAllow, ...beamView].join('|') : '';
  const lockCss = lockAllow
    ? `svg[data-lock] * { pointer-events: none !important; } ${lockAllow.map((t) => `svg[data-lock] [data-testid="${t}"], svg[data-lock] [data-testid="${t}"] *`).join(', ')} { pointer-events: auto !important; }`
    : '';
  const hiLayers = useMemo(() => {
    const h = new Set<Prim['layer']>(['TANGGA', 'PIPA', 'SANITASI']);
    if (beamView.includes('SLOOF')) h.add('SLOOF');
    if (beamView.includes('BALOK')) h.add('BALOK');
    if (beamView.includes('RING')) h.add('RING');
    if (extraShow.includes('CAKAR')) h.add('PONDASI');
    if (extraShow.includes('PLINT')) h.add('PLINT');
    if (extraShow.includes('LISTRIK')) ['LISTRIK' as const, 'KABEL' as const].forEach((l) => h.add(l));
    if (extraShow.includes('PIPA')) h.add('FURNITUR');
    if (extraShow.includes('KOLOM') || extraShow.includes('BESI')) h.add('KOLOM');
    if (extraShow.includes('GANTUNG')) h.add('GANTUNG');
    return h;
  }, [beamView, extraShow]);
  const netOn = extraShow.includes('PIPA') || sidebarTab === 'pipe';
  const pipesShown = netOn || ground2d;
  // Revisi 24 Des: Hide Furniture & Aksesoris (ikut aktif di Bersih); alat yang filternya menyala tetap tampil.
  const hideGrp = useMemo(() => hiddenGroups(extraShow, pipesShown), [extraShow, pipesShown]);
  const visiblePrims = useMemo(() => {
    const inHidden = (p: Prim) => {
      if (!hiddenRects.length) return false;
      const pts: [number, number][] = p.k === 'L' ? [[p.x1, p.y1], [p.x2, p.y2]] : p.k === 'A' ? [[p.cx, p.cy]] : [[p.x, p.y]];
      const e = 0.04;
      return hiddenRects.some((rc) => pts.every(([x, y]) => x > rc.x + e && x < rc.x + rc.w - e && y > rc.y + e && y < rc.y + rc.h - e));
    };
    // Revisi 14 Des: filter Tampilan → Plint (atau alat plint aktif) menggambar garis plint.
    const showPlint = extraShow.includes('PLINT') || structTool === 'plint' || structTool === 'addPlint';
    // Update 22 Des: kabel listrik — semua saat filter Kelistrikan aktif, atau milik alat yang sedang dipilih.
    const cable = extraShow.includes('LISTRIK') ? cablePrims(site, floor) : elecSel ? cablePrims(site, floor, (c) => c.sw === elecSel || c.panel === elecSel || c.ends.includes(elecSel)) : [];
    // Pemipaan otomatis: filter atau tab Pemipaan; pipa tertanam di tab Ground.
    // Tanpa filter: hanya pipa yang tidak tertanam & ball valve.
    const pipes = pipesShown || !hideGrp.pipe ? netPrims(pipeSite, floor, pipeFilter, pipesShown ? null : segHid(pipeSite)).filter((p) => ground2d === !!p.g) : [];
    const rest = [...(showPlint ? [...d.prims, ...plintPrims(site, floor, d.pos)] : d.prims), ...cable]
      .filter((p) => !(viewRoom && p.layer === 'TANGGA'))
      // Notulen 02 revisi: Bersih = dinding tetap 2 garis, garis as disembunyikan.
      .filter((p) => !(showBersih && p.layer === 'AS'))
      // Revisi 14 Des: di Bersih, Dinding Dempet Tetangga tidak ditebalkan (sama dengan dinding lain).
      .filter((p) => !(showBersih && p.k === 'L' && p.layer === 'DINDING' && p.w === 1.5))
      .filter((p) => !(hidePeil && p.layer === 'PEIL'))
      .filter((p) => !primHidden(p, hideGrp))
      // Revisi 15 Des: filter pipa aktif → pipa digambar ulang oleh lapisan filter (elevasi & panjang ruas).
      .filter((p) => !(pipeFilter && p.layer === 'PIPA'))
      // Benda tertanam (septictank, resapan, bak kontrol) hanya di tab Ground.
      .filter((p) => ground2d || !p.g || floor !== lowestFloor)
      .filter((p) => !inHidden(p));
    return [...rest, ...pipes, ...(ground2d ? [] : boxPrims(pipeSite, floor))];
  }, [pipeSite, d.prims, d.pos, hiddenRects, viewRoom, showBersih, hidePeil, hideGrp, extraShow, structTool, site, floor, pipeFilter, elecSel, ground2d, lowestFloor, pipesShown]);
  /** Garis denah yang sudah digambar; dipakai lagi selama denahnya sama (klik memilih tidak menggambar ulang ribuan garis). */
  const drawPrims = useMemo(() => {
    const kept = new Map<string, React.ReactNode>();
    return (key: string, pick?: (p: Prim) => boolean) => {
      if (!kept.has(key)) kept.set(key, (pick ? visiblePrims.filter(pick) : visiblePrims).map((p, i) => renderPrim(p, i, fontRoom / 100)));
      return kept.get(key);
    };
  }, [visiblePrims, hiLayers, fontRoom]);
  const selectedRoom = selectedRoomId ? rooms.find((r) => r.id === selectedRoomId) || null : null;
  const selectedRc = selectedRoom ? d.pos.get(selectedRoom.id) || null : null;
  const stepCm = Math.max(1, Math.round(Number(site.opening_step_cm) || 10));
  const stepM = stepCm / 100;

  const fixes = useMemo(() => sideFixes(site), [site]);
  const cs = useMemo(() => contacts(site), [site]);
  const names = useMemo(() => new Map(site.rooms.map((r) => [r.id, r.name])), [site.rooms]);

  const pad = 1.6;
  const vb = useMemo(() => {
    // Update 22 Des malam: zoom 100% = bangunan & Area saja (jalan, tanaman, kendaraan tidak ikut).
    const b = boundsWithNotes(d.viewBounds ?? d.bounds, notes);
    const x0 = b.x0 - pad;
    const y0 = b.y0 - pad;
    const w = Math.max(4, b.x1 - b.x0 + pad * 2);
    const h = Math.max(4, b.y1 - b.y0 + pad * 2);
    return { x: x0, y: y0, w, h, cx: x0 + w / 2, cy: y0 + h / 2 };
  }, [d.viewBounds, d.bounds, notes]);

  // T6c: popup pengaturan ruangan muncul di sebelah objek (berjarak), mengikuti zoom/pan/putar.
  const [floatPos, setFloatPos] = useState<{ left: number; top: number; room: [number, number] } | null>(null);
  // Revisi 10 Des malam: Area lama dipindah sekali ke format Ruangan (balkon menempel tetap). Hitungan RAB tetap.
  const areaConvRef = useRef(false);
  useEffect(() => {
    if (areaConvRef.current || readOnly) return;
    areaConvRef.current = true;
    if (legacyAreas(site).length) onChange(convertLegacyAreas(site));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Notulen 02 (A.2): popup ruangan tampil sebagai ikon; klik ikon untuk membuka penuh.
  /** Revisi 17 Des: ruangan terpilih banyak (Shift + klik) untuk atur elevasi sekaligus. */
  const [multiRoomIds, setMultiRoomIds] = useState<string[]>([]);
  /** 27 Des: grup terpilih, ruangan di dalamnya yang sedang diubah sendiri, dan mode kumpulkan ruangan lewat ketukan. */
  const [groupSel, setGroupSel] = useState<string | null>(null);
  const [groupIn, setGroupIn] = useState<string | null>(null);
  const [groupPick, setGroupPick] = useState(false);
  /** 27 Des: dots terpilih (boleh lintas objek), alat Pilih Dots, dan apakah dots lain yang menempel ikut. */
  const [dotRefs, setDotRefs] = useState<string[]>([]);
  const [dotTool, setDotTool] = useState(false);
  const [dotJoin, setDotJoin] = useState(false);
  const closeDots = () => {
    setDotRefs([]);
    setDotTool(false);
  };
  /** Angka diambil dari denah 2D, dan alat lain berhenti dulu supaya kliknya tidak berebut. */
  const stopTools = () => {
    if (canvasView !== '2D') setCanvasView('2D');
    setStructTool(null);
    setPlacingNote(false);
    setPlumbTool(null);
    setPipeAdd(null);
    setStairPick(null);
    setRailPick(null);
    closeDots();
    setRoomPage(null);
  };
  const ruler = useMeasure({ site, floor, hidden: hiddenRoomIds, readOnly, active: canvasView === '2D' && !shot, onChange });
  const rulerOn = ruler.open && canvasView === '2D' && !shot;
  const openRuler = (v: boolean) => {
    if (v) {
      closeCalc();
      stopTools();
      clearSelection();
      if (mobile) setSidebarOpen(false);
    }
    ruler.setOpen(v);
  };
  rulerRef.current = (v) => openRuler(v ?? !rulerOn);
  const groupTap = useRef<{ id: string; t: number }>({ id: '', t: 0 });
  const groupOn = groupById(site, groupSel) ?? null;
  /** 27 Des: ruangan terpilih dipakai seperti grup (geser, putar, setelan) tanpa benar-benar dibuat. */
  const pickPose = useRef(new Map<string, PickPose>());
  const [pickFree, setPickFree] = useState<{ ids: string[]; free?: Record<string, string[]> } | null>(null);
  const [, bumpPick] = useState(0);
  const pickOn = !readOnly && multiRoomIds.length ? pickGroup(site, multiRoomIds, pickPose.current.get(pickSig(site, multiRoomIds)), pickFree?.ids === multiRoomIds ? pickFree.free : undefined) : null;
  const commitPick = (raw: RabSiteModel) => {
    const { site: next, group } = dropPick(site, raw);
    if (group) {
      pickPose.current.set(pickSig(next, multiRoomIds), { rot: group.rot, off: group.off, anchor: group.anchor });
      setPickFree({ ids: multiRoomIds, free: group.free });
    }
    if (next !== site) onChange(next);
    bumpPick((n) => n + 1);
  };
  const pickView = pickOn && { site: withPick(site, pickOn), group: pickOn, onSite: commitPick };
  // Selama mengumpulkan ruangan untuk grup, pilihan di lantai lain tetap diingat.
  useEffect(() => {
    if (!groupPick) setMultiRoomIds([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floor]);
  const selectGroup = (id: string | null) => {
    clearSelection();
    setMultiRoomIds([]);
    setGroupPick(false);
    setGroupSel(id);
  };
  /** Buka satu ruangan di dalam grup tanpa melepas grupnya. */
  const openInGroup = (roomId: string) => {
    const r = site.rooms.find((x) => x.id === roomId);
    if (!r) return;
    clearSelection();
    if (floorKey(r) !== floor) onFloorChange(floorKey(r));
    setGroupSel(groupOfRoom(site, roomId)?.id ?? null);
    setGroupIn(roomId);
    setSelectedRoomId(roomId);
  };
  const groupPicked = () => {
    const ids = multiRoomIds.filter((id) => site.rooms.some((r) => r.id === id));
    if (readOnly || ids.length < 2) return;
    // Satu grup utuh + ruangan lain = ruangan itu masuk ke grup yang sudah ada, setelannya tetap.
    const whole = groupsOf(site).filter((g) => g.room_ids.every((x) => ids.includes(x)));
    const id = whole.length === 1 ? whole[0].id : rabUid();
    onChange(whole.length === 1 ? changeRooms(site, id, ids) : makeGroup(site, ids, id));
    selectGroup(id);
    setSidebarTab('group');
    if (!mobile) setSidebarOpen(true);
  };
  const groupKeys = useRef<(undo: boolean) => boolean>(() => false);
  groupKeys.current = (undoIt) => {
    if (readOnly) return false;
    if (!undoIt) {
      if (multiRoomIds.length < 2) return false;
      groupPicked();
      return true;
    }
    if (!groupOn) return false;
    onChange(ungroup(site, groupOn.id));
    selectGroup(null);
    return true;
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'g') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      // Ctrl+G bawaan browser = cari di halaman.
      if (groupKeys.current(e.shiftKey)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  /** Revisi 17 Des: kartu Informasi Ruangan di samping tombol floating. */
  const [infoOpen, setInfoOpen] = useState(false);
  // Notulen 02 (A.1/A.2): tombol "X" ditahan + klik = hapus titik.
  const xHeldRef = useRef(false);
  // Desktop 10 Des: state X (untuk kursor + / sampah) dan arah kursor saat hover.
  const [xHeld, setXHeld] = useState(false);
  const [xHover, setXHover] = useState<'add' | 'del' | null>(null);
  useEffect(() => {
    const isTyping = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if ((e.key === 'x' || e.key === 'X') && !isTyping(e.target)) {
        xHeldRef.current = true;
        setXHeld(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'x' || e.key === 'X') {
        xHeldRef.current = false;
        setXHeld(false);
        setXHover(null);
      }
    };
    const blur = () => {
      xHeldRef.current = false;
      setXHeld(false);
      setXHover(null);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);
  useLayoutEffect(() => {
    const box = canvasBoxRef.current;
    const g = worldRef.current;
    const svg = svgRef.current;
    const poly = selectedRc && selectedRoom ? roomPolyOf(selectedRoom, selectedRc) : plotOn && plots2d.includes(plotOn) ? plotOn.pts : null;
    if (!poly || !box || !g || !svg) {
      setFloatPos(null);
      return;
    }
    const ctm = g.getScreenCTM();
    if (!ctm) return;
    const pts = poly.map(([x, y]) => {
      const pt = svg.createSVGPoint();
      pt.x = x;
      pt.y = y;
      const q = pt.matrixTransform(ctm);
      return [q.x, q.y] as Pt;
    });
    const rawBr = box.getBoundingClientRect();
    // Skala UI: koordinat layar → piksel CSS di dalam kanvas
    const uz = getUiZoom();
    const br = { left: rawBr.left, top: rawBr.top, width: rawBr.width / uz, height: rawBr.height / uz };
    const minX = (Math.min(...pts.map((q) => q[0])) - br.left) / uz;
    const maxX = (Math.max(...pts.map((q) => q[0])) - br.left) / uz;
    const minY = (Math.min(...pts.map((q) => q[1])) - br.top) / uz;
    const W = 36;
    const GAP = 18;
    let left = maxX + GAP;
    if (left + W > br.width - 8) left = minX - GAP - W;
    left = Math.max(8, Math.min(left, br.width - W - 8));
    // Tanah: di tengah tingginya, supaya tidak menutup kompas dan tombol zoom.
    const maxY = (Math.max(...pts.map((q) => q[1])) - br.top) / uz;
    const top = selectedRoom ? Math.max(8, Math.min(minY, br.height - 300)) : Math.max(8, Math.min((Math.max(minY, 0) + Math.min(maxY, br.height)) / 2 - 39, br.height - 86));
    setFloatPos({ left, top, room: [minX, maxX] });
  }, [selectedRoom, selectedRc, plotOn, plots2d, zoom, pan, angle, sidebarOpen, sheetPct, sheetDrag, vb.x, vb.y, vb.w, vb.h]);
  // Revisi 16 Des (HP): saat panel bawah dibuka untuk ruangan terpilih, ruangan itu digeser ke tengah kanvas yang terlihat.
  useEffect(() => {
    if (!mobile || !sidebarOpen || !selectedRoom || !selectedRc) return;
    const pts = roomPolyOf(selectedRoom, selectedRc);
    if (!pts.length) return;
    const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length;
    const cy = pts.reduce((a, q) => a + q[1], 0) / pts.length;
    setPan({ x: cx - vb.cx, y: cy - vb.cy });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mobile, sidebarOpen, selectedRoomId]);

  // HP: struktur tanah yang baru dipilih digeser ke bagian denah yang tidak tertutup panelnya.
  const landPickKey = mobile && landEditOn && landEdit.sel.length === 1 ? landEdit.sel[0] : null;
  useEffect(() => {
    const box = canvasBoxRef.current;
    const item = landPickKey && svgRef.current?.querySelector('[data-testid="land-item"][data-sel]')?.getBoundingClientRect();
    const panel = document.querySelector('[data-testid="land-edit-bar"]')?.getBoundingClientRect();
    if (!box || !item || !panel) return;
    const br = box.getBoundingClientRect();
    const y = item.top + item.height / 2;
    if (y < panel.top - 30) return;
    const m = ((br.top + panel.top) / 2 - y) / (Math.min(br.width / vb.w, br.height / vb.h) * zoom);
    const rad = (-angle * Math.PI) / 180;
    setPan((v) => ({ x: v.x + m * Math.sin(rad), y: v.y - m * Math.cos(rad) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landPickKey]);

  // Revisi 14 Des: Ctrl+C = salin ruangan terpilih (struktur & tampilan), Ctrl+V = tempel di posisi kursor, lantai aktif.
  const lastWorldRef = useRef<{ x: number; y: number } | null>(null);
  const copySelectedRoom = (id: string) => {
    const c = copyRoom(site, id);
    if (!c) setWallCycleMsg('Ruangan ini tidak bisa disalin.');
  };
  // Revisi 24 Des: di HP tidak ada Ctrl+V → tap + tahan kanvas memunculkan tombol Paste di titik itu.
  const [pasteAt, setPasteAt] = useState<{ x: number; y: number; at: Pt; label: string } | null>(null);
  const pasteHold = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const endPasteHold = () => {
    if (pasteHold.current) window.clearTimeout(pasteHold.current.timer);
    pasteHold.current = null;
  };
  const startPasteHold = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch' || replayRef.current) return;
    const second = !!pasteHold.current;
    endPasteHold();
    setPasteAt(null);
    if (second || readOnly || editLock || structTool || placingNote || stairPick || railPick || tplPlace) return;
    const { clientX, clientY, pointerId } = e;
    pasteHold.current = {
      id: pointerId,
      x: clientX,
      y: clientY,
      timer: window.setTimeout(() => {
        const clip = readClip();
        const box = canvasBoxRef.current?.getBoundingClientRect();
        if (!clip || !box) return;
        const w = toWorld(clientX, clientY);
        const k = box.width / (canvasBoxRef.current!.clientWidth || box.width);
        setPasteAt({ x: (clientX - box.left) / k, y: (clientY - box.top) / k, at: [snap(w.x), snap(w.y)], label: clipLabel(clip) });
      }, 500),
    };
  };
  const pasteNow = (at: Pt) => {
    const clip = readClip();
    if (!clip || readOnly) return;
    const res = pasteClip(site, clip, floor, at);
    onChange(res.site);
    if (clip.kind === 'ROOM') setSelectedRoomId(res.newId);
    if (clip.kind === 'STAIR') setSelectedStairId(res.newId);
    setWallCycleMsg(`Ditempel: ${clipLabel(clip)} di ${floorName(site, floor)}`);
  };
  const mobileRef = useRef(mobile);
  mobileRef.current = mobile;
  useEffect(
    () =>
      onClipChange(() => {
        const c = readClip();
        if (c) setWallCycleMsg(`Disalin: ${clipLabel(c)}. ${mobileRef.current ? 'Tap + tahan kanvas untuk menempel.' : 'Tekan Ctrl+V di kanvas untuk menempel.'}`);
      }),
    []
  );
  const cpRef = useRef<(k: 'c' | 'v') => boolean>(() => false);
  cpRef.current = (k) => {
    if (readOnly) return false;
    if (k === 'c') {
      if (!selectedRoomId) return false;
      copySelectedRoom(selectedRoomId);
      return true;
    }
    const clip = readClip();
    if (!clip) return false;
    const w = lastWorldRef.current;
    pasteNow(w ? [snap(w.x), snap(w.y)] : [clip.anchor[0] + 1, clip.anchor[1] + 1]);
    return true;
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if ((k === 'c' || k === 'v') && cpRef.current(k)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Sinkron input derajat saat angle berubah dari drag / tombol reset.
  useEffect(() => {
    setAngleDraft(String(Math.round(angle * 10) / 10));
  }, [angle]);

  // 27 Des: tombol panah = 5 cm, Shift = 50 cm, Ctrl = 1 cm.
  useEffect(() => {
    let cur: KeyMove | null = null;
    let timer = 0;
    const held = new Set<string>();
    const flush = () => {
      window.clearTimeout(timer);
      const m = cur;
      cur = null;
      if (!m) return;
      flushSync(() => {
        setKeyMove(null);
        keyFns.current.saveKeyMove(m);
      });
    };
    const down = (e: KeyboardEvent) => {
      if (modalKeys.open) return;
      const v = ARROWS[e.key];
      if (!v) {
        if (!['Shift', 'Control', 'Meta', 'Alt'].includes(e.key)) flush();
        return;
      }
      const el = e.target as HTMLElement | null;
      if (e.altKey || e.metaKey || (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable))) return;
      const t = keyFns.current.keyTarget();
      if (!t) return;
      e.preventDefault();
      window.clearTimeout(timer);
      if (cur && cur.t !== t) flush();
      held.add(e.key);
      const step = e.shiftKey ? 0.5 : e.ctrlKey ? 0.01 : 0.05;
      // Arah mengikuti layar: denah yang diputar memakai sumbu denah yang paling dekat.
      const [ux, uy] = rotatePt(v, -Math.round(keyFns.current.angle / 90) * 90);
      const c = cur?.d ?? [0, 0];
      cur = { t, d: [Math.round((c[0] + ux * step) * 100) / 100, Math.round((c[1] + uy * step) * 100) / 100] };
      setKeyMove(cur);
    };
    const up = (e: KeyboardEvent) => {
      if (!ARROWS[e.key]) return;
      held.delete(e.key);
      if (cur && !held.size) {
        window.clearTimeout(timer);
        timer = window.setTimeout(flush, 350);
      }
    };
    const leave = () => {
      held.clear();
      flush();
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('pointerdown', flush, true);
    window.addEventListener('blur', leave);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('pointerdown', flush, true);
      window.removeEventListener('blur', leave);
      window.clearTimeout(timer);
      if (cur) keyFns.current.saveKeyMove(cur);
    };
  }, []);

  // Esc untuk tutup modal catatan / keluar mode placing / keluar fullscreen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (calcPick) setCalcPick(null);
      else if (ruler.open) ruler.back() || openRuler(false);
      else if (tplPlace) setTplPlace(null);
      else if (exp3dOpen) setExp3dOpen(false);
      else if (pdfOpen) setPdfOpen(false);
      else if (workOpen) setWorkOpen(false);
      else if (linkOpen) setLinkOpen(false);
      else if (editingNote) setEditingNote(null);
      else if (placingNote) setPlacingNote(false);
      else if (stairPick) setStairPick(null);
      else if (railPick) setRailPick(null);
      else if (pipeAdd) setPipeAdd(null);
      else if (structTool === 'cut' && cut.src) cut.setSrc(null);
      else if (structTool === 'landEdit') {
        if (!landEdit.back()) closeLandEdit();
      } else if (structTool === 'addRoom' || structTool === 'cut') setStructTool(null);
      else if (opPick) setOpPick(null);
      else if (attachMenu) setAttachMenu(null);
      else if (rosterPick) setRosterPick(null);
      else if (cantPick) setCantPick(null);
      else if (cgPick) setCgPick(null);
      else if (opnPick) pickOpn(null);
      else if (elPick) pickEl(null);
      else if (archPick) setArchPick(null);
      else if (bathPick) setBathPick(null);
      else if (mezzPick) setMezzPick(null);
      else if (landPick) setLandPick(null);
      else if (dotRefs.length || dotTool) closeDots();
      else if (groupSel && groupIn) {
        setGroupIn(null);
        setSelectedRoomId(null);
      } else if (calcOpen) closeCalc();
      else if (groupSel) setGroupSel(null);
      else if (multiRoomIds.length || groupPick) {
        setMultiRoomIds([]);
        setGroupPick(false);
      } else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exp3dOpen, pdfOpen, workOpen, linkOpen, editingNote, placingNote, stairPick, railPick, pipeAdd, structTool, opPick, attachMenu, rosterPick, cantPick, cgPick, opnPick, elPick, archPick, bathPick, mezzPick, landPick, tplPlace, cut, landEdit, groupSel, groupIn, groupPick, multiRoomIds, dotRefs, dotTool, calcOpen, calcPick, ruler.open, ruler.first, onClose]);

  // K = buka / tutup Kalkulator.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      e.preventDefault();
      setCalcPick(null);
      rulerRef.current(false);
      setCalcOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // U = buka / tutup Ukur jarak.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'u' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      e.preventDefault();
      rulerRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Revisi 10 Des malam: geser denah dari scroll (piksel layar → meter, ikut zoom & rotasi).
  const panByScreenRef = useRef<(dx: number, dy: number) => void>(() => {});
  panByScreenRef.current = (dx: number, dy: number) => {
    const box = canvasBoxRef.current?.getBoundingClientRect();
    if (!box) return;
    const scaleFit = Math.min(box.width / vb.w, box.height / vb.h);
    const dxM = dx / (scaleFit * zoom);
    const dyM = dy / (scaleFit * zoom);
    const rad = (-angle * Math.PI) / 180;
    const p = panLive.current;
    movePan({ x: p.x + dxM * Math.cos(rad) - dyM * Math.sin(rad), y: p.y + dxM * Math.sin(rad) + dyM * Math.cos(rad) });
    window.clearTimeout(panRest.current);
    panRest.current = window.setTimeout(restPan, 140);
  };

  const worldTf = (p: { x: number; y: number }) => `translate(${vb.cx}, ${vb.cy}) scale(${zoom}) rotate(${angle}) translate(${-vb.cx - p.x}, ${-vb.cy - p.y})`;
  // Popup ruangan & kursor Live menempel di denah: selama ada, setiap geseran tetap dirender penuh.
  panDraw.current = () => (floatPos || liveSnapshot().peers.length ? setPan(panLive.current) : worldRef.current?.setAttribute('transform', worldTf(panLive.current)));
  useEffect(() => {
    if (drag?.kind !== 'pan' && !panRest.current) restPan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.kind]);

  // Ctrl + Scroll untuk zoom in/out kanvas DWG tanpa memicu zoom browser.
  useEffect(() => {
    const el = canvasBoxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) {
        // Revisi 10 Des malam: scroll tanpa Ctrl (touchpad 2 jari / roda) = geser denah.
        e.preventDefault();
        panByScreenRef.current(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, e.shiftKey && !e.deltaX ? 0 : e.deltaY);
        return;
      }
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setZoom((z) => Math.max(0.25, Math.min(8, Math.round(z * factor * 1000) / 1000)));
    };
    // HP: jari di denah hanya menggeser denah. Tanpa ini browser bisa mengambil alih sentuhan (halaman ikut tergeser)
    // dan geseran denah terputus, terutama saat Lock Edit karena sentuhan langsung jatuh ke <svg>, bukan ke objeknya.
    const onTouchMove = (e: TouchEvent) => {
      if (e.cancelable && svgRef.current?.contains(e.target as Node)) e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  /** Konversi posisi kursor ke koordinat denah (meter), memperhitungkan zoom, pan, dan rotasi 360°. */
  const toWorld = (clientX: number, clientY: number) => {
    const g = worldRef.current;
    const svg = svgRef.current;
    if (!g || !svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = g.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = pt.matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const pointerAngleFromCenter = (clientX: number, clientY: number) => {
    const box = canvasBoxRef.current?.getBoundingClientRect();
    if (!box) return 0;
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const materialize = (s: RabSiteModel): RabSiteModel => {
    const pos = layoutFloor(s.rooms.filter((r) => floorKey(r) === floor));
    return { ...s, rooms: s.rooms.map((r) => (pos.has(r.id) ? { ...r, x: pos.get(r.id)!.x, y: pos.get(r.id)!.y } : r)) };
  };

  const dropRoom = (id: string, rc: { x: number; y: number }) => {
    const s = materialize(site);
    const orig = d.pos.get(id);
    if (!orig || (Math.abs(orig.x - rc.x) <= 1e-3 && Math.abs(orig.y - rc.y) <= 1e-3)) return;
    // Revisi 15 Des: ruangan yang ditempel ke ruangan lain → dinding sharing otomatis Dempet Ruang di keduanya.
    const s2 = moveBeamsWithRoom(s, id, rc.x - orig.x, rc.y - orig.y, d.pos);
    onChange(autoMergeSides({ ...s2, rooms: s2.rooms.map((r) => (r.id === id ? { ...r, x: rc.x, y: rc.y } : r)) }, [id]));
  };

  /**
   * 27 Des: geser pilihan dengan tombol panah. Selama tombol ditekan hanya bayangannya yang bergeser; denah disimpan sekali
   * saat berhenti, jadi satu langkah Undo dan dinding yang cuma dilewati tidak ikut menjadi Dempet Ruang.
   */
  const keyTarget = (): KeyMove['t'] | null => {
    if (readOnly || view3d || canvasView !== '2D' || ground2d || canvasMode || structTool || lockOn || placingNote || drag) return null;
    if (tplPlace || exp3dOpen || pdfOpen || workOpen || linkOpen || editingNote) return null;
    if (dotsOn && dotMove.length) return 'dots';
    if (dotsOn) return null;
    if (pickView) return 'pick';
    if (groupOn && !groupIn) return 'group';
    if (selectedRoomId && d.pos.has(selectedRoomId)) return 'room';
    if (selectedStairId && site.stairs?.some((x) => x.id === selectedStairId)) return 'stair';
    if (plotOn && plots2d.includes(plotOn) && !plotOn.lock) return 'plot';
    return null;
  };
  const saveKeyMove = ({ t, d: [dx, dy] }: KeyMove) => {
    if (!dx && !dy) return;
    const r3v = (v: number) => Math.round(v * 1000) / 1000;
    if (t === 'dots') onChange(moveDots(site, dotMove, [dx, dy], beamEdit.list));
    else if (t === 'pick' && pickView) commitPick(moveGroup(pickView.site, PICK_ID, dx, dy));
    else if (t === 'group' && groupOn) onChange(moveGroup(site, groupOn.id, dx, dy));
    else if (t === 'room' && selectedRoomId) {
      const rc = d.pos.get(selectedRoomId);
      if (rc) dropRoom(selectedRoomId, { x: r3v(rc.x + dx), y: r3v(rc.y + dy) });
    } else if (t === 'stair') onChange({ ...site, stairs: (site.stairs || []).map((x) => (x.id === selectedStairId ? { ...x, x: r3v(x.x + dx), y: r3v(x.y + dy) } : x)) });
    else if (t === 'plot' && plotOn) onChange(setPlot(site, plotOn.id, { pts: movePlot(plotOn.pts, dx, dy) }));
  };
  /** Bayangan ruangan yang sedang digeser, dengan seretan atau tombol panah. */
  const keyRc = keyMove?.t === 'room' && selectedRoomId ? d.pos.get(selectedRoomId) : undefined;
  const ghostRoom = drag?.kind === 'room' ? drag : keyRc && keyMove ? { id: selectedRoomId!, rc: { ...keyRc, x: keyRc.x + keyMove.d[0], y: keyRc.y + keyMove.d[1] } } : null;
  const keyGhost = ((): Pt[][] => {
    if (keyMove?.t === 'plot' && plotOn) return [movePlot(plotOn.pts, ...keyMove.d)];
    const st = keyMove?.t === 'stair' ? site.stairs?.find((x) => x.id === selectedStairId) : undefined;
    return st && keyMove ? stairGeometry(st).footprint.map((p) => movePlot(p, ...keyMove.d)) : [];
  })();
  const keyFns = useRef({ keyTarget, saveKeyMove, angle });
  keyFns.current = { keyTarget, saveKeyMove, angle };

  // Bentuk bangunan yang dilubangi dari tanah; di tab Ground tanah tampil utuh.
  const plotHoles = useMemo(
    () => (!plots2d.length || ground2d ? [] : holeGroups([...rooms.flatMap((r) => { const rc = hiddenRoomIds.has(r.id) || r.view_hidden ? undefined : d.pos.get(r.id); return rc ? [roomPolyOf(r, rc)] : []; }), ...(d.bands || [])])),
    [plots2d.length, ground2d, rooms, hiddenRoomIds, d.pos, d.bands],
  );
  /** Isi warna tanah di bawah (false) atau di atas (true) denah. */
  const plotFills = (front: boolean) =>
    !ground2d && (
    <PlotFills
      front={front}
      site={site}
      floor={floor}
      selected={plotSel}
      readOnly={readOnly}
      disabled={canvasMode || lockOn || !!structTool || pipeDraw}
      toWorld={toWorld}
      onSelect={(id) => {
        clearSelection();
        setPlotSel(id);
        setSidebarTab('plot');
      }}
      onSite={onChange}
    />
  );

  /** Update 22 Des: titik layar → denah untuk item yang diseret dari panel; null bila tidak di atas kanvas 2D. */
  const toPlan = (cx: number, cy: number) => {
    const box = canvasBoxRef.current?.getBoundingClientRect();
    if (view3d || !box || cx < box.left || cx > box.right || cy < box.top || cy > box.bottom) return null;
    const p = toWorld(cx, cy);
    const q = toWorld(cx + 100, cy);
    return { x: p.x, y: p.y, ppm: 100 / (Math.hypot(q.x - p.x, q.y - p.y) || 1) };
  };
  /** Seperti toPlan, tetapi juga di 3D: titik di lantai aktif di bawah kursor. */
  const cam3dRef = useRef<WallCam | null>(null);
  const liveCamRef = useRef<LiveCam | null>(null);
  const toPlanAny = (cx: number, cy: number) => {
    if (canvasView !== '3D') return toPlan(cx, cy);
    const box = canvasBoxRef.current?.getBoundingClientRect();
    const cam = cam3dRef.current;
    if (!cam || !box || cx < box.left || cx > box.right || cy < box.top || cy > box.bottom) return null;
    const z = floorBases(site).get(floor) ?? 0;
    const p = rayFloor(cam, cx, cy, z);
    const q = p && rayFloor(cam, cx + 20, cy, z);
    return p && q ? { x: p[0], y: p[1], ppm: 20 / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1) } : null;
  };

  /** Titik dinding di bawah kursor untuk Bukaan & Pagar: di 3D memakai dinding yang benar-benar terlihat di sana. */
  const wallHitRef = useRef<((cx: number, cy: number) => { x: number; y: number; floor?: number } | null) | null>(null);
  const toWallAny = (cx: number, cy: number) => {
    if (canvasView !== '3D') return toPlan(cx, cy);
    const box = canvasBoxRef.current?.getBoundingClientRect();
    if (!box || cx < box.left || cx > box.right || cy < box.top || cy > box.bottom) return null;
    const p = wallHitRef.current?.(cx, cy);
    return p ? { ...p, ppm: 0 } : null;
  };
  const opnType = opnAim || opnPick ? openingTypes(site).find((t) => t.id === (opnAim?.id ?? opnPick)) : undefined;
  const opnSpot = opnType && opnAim?.p ? openingSpot(site, opnAim.p.floor ?? floor, opnAim.p, opnType, { hidden: hiddenRoomIds }) : null;
  /** Lampu & alat listrik: di 3D lampu mengikuti lantai (atau plafon bila melihat ke atas), alat mengikuti dinding yang terlihat. */
  const elOff = readOnly || editLock || canvasView === 'TAMPAK' || (canvasView === '2D' && ground2d);
  const toLamp = (cx: number, cy: number) => {
    if (canvasView !== '3D') return toPlan(cx, cy);
    const p = toPlanAny(cx, cy);
    const box = canvasBoxRef.current?.getBoundingClientRect();
    const cam = cam3dRef.current;
    if (p || !cam || !box || cx < box.left || cx > box.right || cy < box.top || cy > box.bottom) return p;
    const q = rayFloor(cam, cx, cy, (floorBases(site).get(floor) ?? 0) + floorWallH(site, floor));
    return q ? { x: q[0], y: q[1], ppm: 0 } : null;
  };
  const toEl = (a: ElecAsset) => (onWall(a) ? toWallAny : toLamp);
  const elOn = elAim?.a ?? elPick;
  const elAt = elOn && !elOff ? (elAim?.p ?? null) : null;
  const elSpot = useMemo(() => (elOn && elAt ? elecSpot(site, elAt.floor ?? floor, elAt, elOn, hiddenRoomIds) : null), [site, floor, elOn, elAt, hiddenRoomIds]);
  const pickEl = (a: ElecAsset | null) => {
    setElAim(null);
    if (a) dropTools();
    setElPick(a);
  };
  // Pindah ke tab lain = selesai memasang.
  useEffect(() => {
    if (sidebarTab !== 'finish') setElPick(null);
  }, [sidebarTab]);
  const placeEl = (a: ElecAsset, p: PlanPoint) => {
    setElAim(null);
    const s = elecSpot(siteRef.current, p.floor ?? floor, p, a, hiddenRoomIds);
    if (!s) return setWallCycleMsg(onWall(a) ? 'Arahkan ke dinding di lantai yang sedang dibuka' : 'Arahkan ke dalam ruangan di lantai yang sedang dibuka');
    if (!s.site) return setWallCycleMsg(s.error);
    onChange(s.site);
    if (s.floor !== floor) onFloorChange(s.floor);
    setWallCycleMsg(`${dropDone(a, s)}${hideGrp.elec ? '. Lampu dan listrik sedang disembunyikan di Mode & Layer' : ''}`);
  };
  const pickOpn = (id: string | null) => {
    setOpnPick(id);
    setOpnAim(null);
    if (id) clearSelection();
    if (id && mobile) setSidebarOpen(false);
  };
  const placeOpn = (id: string, p: PlanPoint) => {
    const t = openingTypes(siteRef.current).find((x) => x.id === id);
    const spot = t && openingSpot(siteRef.current, p.floor ?? floor, p, t, { hidden: hiddenRoomIds });
    setOpnAim(null);
    if (!spot) return setWallCycleMsg('Lepaskan di dinding untuk memasangnya');
    const r = dropOpening(siteRef.current, spot, id);
    if (!r) return setWallCycleMsg(spot.error);
    onChange(r.site);
    setOpnPick(null);
    if (spot.floor !== floor) onFloorChange(spot.floor);
    clearSelection();
    setSelectedOpKey(r.key);
  };
  /** Di 3D dinding yang dituju bisa di lantai lain: lantainya ikut dibuka. */
  const onFloorOf = (p: PlanPoint) => {
    if (p.floor != null && p.floor !== floor) onFloorChange(p.floor);
    return p.floor ?? floor;
  };

  // --- Template ruangan & rumah ---
  const putTemplate = (t: RabTemplate, base: RabSiteModel, f: number, pose: TplPose) => {
    const r = insertTemplate(base, t, pose, f);
    tplBusy.current = true;
    onChange(r.site);
    tplBusy.current = false;
    setTplPlace({ t, base, floor: f, pose, notes: r.notes, roomIds: r.roomIds });
  };
  const placeTemplate = (t: RabTemplate, p?: { x: number; y: number }) => {
    if (readOnly) return;
    clearSelection();
    setMultiRoomIds([]);
    if (canvasView === 'TAMPAK') setCanvasView('2D');
    if (mobile) setSidebarOpen(false);
    // Proyek masih kosong: rumah menjadi denah proyek ini, lengkap dengan ukuran struktur & pengaturannya.
    if (t.kind === 'HOUSE' && !site.rooms.length) return useAsPlan(t);
    let at = p;
    if (!at) {
      const box = canvasBoxRef.current?.getBoundingClientRect();
      const m = box && toPlanAny(box.left + box.width / 2, box.top + box.height / 2);
      const b = siteBox(site);
      // Rumah yang diketuk ditaruh di sebelah kanan bangunan yang ada supaya tidak menumpuk.
      at = t.kind === 'HOUSE' && b ? { x: b.x + b.w + 3 + t.w / 2, y: b.y + b.h / 2 } : m || (b ? { x: b.x + b.w + 1 + t.w / 2, y: b.y + b.h / 2 } : { x: 0, y: 0 });
    }
    const base = siteRef.current;
    putTemplate(t, base, floor, snapPose(base, floor, t, { x: at.x, y: at.y, rot: 0, mirror: false }));
  };
  const useAsPlan = (t: RabTemplate) => {
    const next = replaceWithTemplate(siteRef.current, t);
    onChange(next);
    const fl = floorsOf(next);
    onFloorChange(fl.includes(1) ? 1 : (fl[0] ?? 1));
    setWallCycleMsg(`Denah proyek memakai template ${t.name}`);
  };
  const doneTemplate = () => {
    if (!tplPlace) return;
    if (tplPlace.t.kind === 'ROOM') setSelectedRoomId(tplPlace.roomIds[0] ?? null);
    setTplPlace(null);
  };
  const cancelTemplate = () => {
    if (!tplPlace) return;
    onChange(tplPlace.base);
    setTplPlace(null);
  };
  useEffect(() => {
    // Ruangan ditempel di lantai tertentu: pindah lantai = penempatan selesai.
    setTplPlace((x) => (x && x.t.kind === 'ROOM' && x.floor !== floor ? null : x));
  }, [floor]);

  /** Jarak titik sepanjang tepi A→B (m). */
  const edgeT = (e: FinishEdge, p: { x: number; y: number }) => ((p.x - e.A[0]) * (e.B[0] - e.A[0]) + (p.y - e.A[1]) * (e.B[1] - e.A[1])) / (e.L || 1);

  const placeRoster = (motif: RabRosterMotif, p: PlanPoint) => {
    const r = dropRoster(site, onFloorOf(p), p, { motif });
    if (!r) return;
    onChange(r.site);
    setRosterPick(null);
    clearSelection();
    setRosterSel(r.id);
  };
  const placeCorner = (preset: CornerPreset, p: PlanPoint) => {
    const r = dropCorner(site, onFloorOf(p), p, preset);
    if (typeof r === 'string') return setCgNote(r);
    setCgNote('');
    onChange(r.site);
    setCgPick(null);
    clearSelection();
    setCgSel(r.id);
  };
  const placeArch = (preset: ArchPreset, p: PlanPoint) => {
    const r = dropArch(site, onFloorOf(p), p, preset);
    if (!r) return;
    onChange(r.site);
    setArchPick(null);
    clearSelection();
    setArchSel(r.id);
  };
  const placeBath = (pick: BathPick, p: PlanPoint) => {
    const r = dropBath(site, onFloorOf(p), p, pick);
    if (!r) return;
    onChange(r.site);
    setBathPick(null);
    clearSelection();
    setBathSel(r.id);
  };
  const dropMezzAt = (kind: MezzPick, p: { x: number; y: number }) => {
    const r = placeMezz(site, floor, p, kind);
    if (!r) return;
    onChange(r.site);
    setMezzPick(null);
    clearSelection();
    setMezzSel(r.id);
  };
  const dropLandAt = (k: LandPick, p: { x: number; y: number }) => {
    const r = placeLand(site, floor, p, k);
    onChange(r.site);
    setLandPick(null);
    clearSelection();
    setLandSel(r.id);
  };
  const placeCant = (preset: CantPreset, p: PlanPoint) => {
    const r = dropCant(site, onFloorOf(p), p, preset);
    if (!r) return;
    onChange(r.site);
    setCantPick(null);
    clearSelection();
    setSelectedOpKey(opKey(r.op));
  };
  /** Tahap 5: mode yang memakai klik kanvas (klik ruangan/tangga/bukaan diteruskan ke kanvas). */
  const canvasMode =
    calcPick != null || rulerOn || placingNote || (!readOnly && (opnPick != null || elPick != null || rosterPick != null || cantPick != null || cgPick != null || archPick != null || bathPick != null || mezzPick != null || landPick != null)) || (!readOnly && stairPick != null) || (!readOnly && railPick != null) || (!readOnly && (plumbTool != null || pipeAdd != null)) || (!readOnly && (structTool === 'addRoom' || structTool === 'cut' || structTool === 'landEdit' || structTool === 'lisplang' || structTool === 'addKP' || structTool === 'addSloof' || structTool === 'addBeamInduk' || structTool === 'addBeamAnak' || structTool === 'addRing' || structTool === 'delBeam' || structTool === 'addPlint' || structTool === 'addWallAnak' || structTool === 'addWallGantung')) || (ovFloor != null && !readOnly && (overlay.anchor != null || overlay.moving));
  const dotsOk = !readOnly && !canvasMode && (!lockOn || (dakFilter && !editLock)) && !structTool && !placingNote && canvasView === '2D' && !ground2d;
  const dotsOn = dotsOk && (dotTool || dotRefs.length > 0);
  const dotKindOn = (o: { kind: string }) => (o.kind === 'SLAB' ? dakEdit : !dakFilter);
  const dotAll = useMemo(() => (dotsOn ? dotHits(dotObjs(site, floor, beamEdit.list, d.pos).filter(dotKindOn)) : []), [dotsOn, site, floor, beamEdit.list, d.pos, dakEdit, dakFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  const dotMine = useMemo(() => pickedDots(dotAll, dotRefs, false), [dotAll, dotRefs]);
  const dotMove = useMemo(() => (dotJoin ? pickedDots(dotAll, dotRefs, true) : dotMine), [dotAll, dotRefs, dotJoin, dotMine]);
  const toggleDot = (ref: string) => setDotRefs((q) => (q.includes(ref) ? q.filter((x) => x !== ref) : [...q, ref]));
  useEffect(closeDots, [floor]);
  useEffect(() => {
    if (structTool || canvasView !== '2D') closeDots();
  }, [structTool, canvasView]);
  // Dots yang objeknya sudah berubah (titik ditambah, dihapus, atau di-undo) dilepas.
  useEffect(() => {
    if (dotsOn && dotMine.length < dotRefs.length) setDotRefs(dotMine.map((h) => h.ref));
  }, [dotsOn, dotMine, dotRefs]);
  /** Titik di bawah kursor: objek yang sedang dipilih didahulukan, lalu titik yang sudah terpilih. */
  const dotAt = (cx: number, cy: number, touch: boolean): DotHit | null => {
    const q = toWorld(cx, cy);
    const mine = (h: DotHit) => (h.obj.kind === 'PLOT' ? h.obj.a === plotSel : h.obj.kind === 'BEAM' ? h.obj.a === selectedBeamId : h.obj.kind === 'ROOF' ? h.obj.b === selRoofLine?.lid : h.obj.kind === 'WALL' ? h.obj.a === selectedRoomId || (h.obj.a === xwSel?.room && h.obj.b === xwSel?.id) : h.obj.a === selectedRoomId);
    const on = new Set(dotRefs);
    const list = (dotsOn ? dotAll : dotHits(dotObjs(site, floor, beamEdit.list, d.pos).filter(dotKindOn)).filter(mine))
      .map((h) => ({ h, d: Math.hypot(h.p[0] - q.x, h.p[1] - q.y), rank: (mine(h) ? 0 : 2) + (on.has(h.ref) ? 1 : 0) }))
      .filter((x) => x.d < (touch ? 0.32 : 0.2) * Math.max(1, fontDot / 100));
    if (!list.length) return null;
    const best = Math.min(...list.map((x) => x.d));
    const near = list.filter((x) => x.d < best + 0.02);
    const picked = near.find((x) => on.has(x.h.ref));
    const own = near.find((x) => x.rank === 0);
    return (own ?? picked ?? near.sort((x, y) => x.rank - y.rank)[0]).h;
  };
  // Revisi 16 Des (HP): ketuk di luar panel bawah (kanvas, top bar, dll.) = tutup panel.
  // Tidak berlaku saat alat yang butuh ketukan di kanvas sedang aktif (gambar pipa, tambah kolom/balok, catatan, overlay),
  // dan tidak untuk ketukan di bar tab bawah atau di jendela/menu yang dibuka dari panel.
  const sheetRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLElement>(null);
  useEffect(() => {
    // Mode struktur pasif (mis. sloof/plint dari filter Tampilan) tetap boleh menutup; hanya alat tambah/hapus yang menahan.
    const activeTool = canvasMode || (typeof structTool === 'string' && /^(add|del)/.test(structTool));
    if (!mobile || !sidebarOpen || activeTool) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || !t.isConnected) return;
      if (sheetRef.current?.contains(t) || railRef.current?.contains(t)) return;
      // Jendela/menu yang dibuka dari panel (bukan pembungkus editor ini sendiri) tidak menutup panel.
      const pop = t.closest?.('[role="dialog"],[role="menu"],[role="listbox"],[data-sheet-keep]');
      if (pop && !(sheetRef.current && pop.contains(sheetRef.current))) return;
      setSidebarOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [mobile, sidebarOpen, canvasMode, structTool]);
  const snapCm = (v: number) => Math.round(v * 100) / 100;
  // Desktop 10 Des: kursor tangan menggenggam saat geser denah; + / sampah saat X ditahan di atas dinding / titik.
  const cursorOverride = drag?.kind === 'pan' ? 'grabbing' : xHeld && xHover === 'add' ? CURSOR_ADD : xHeld && xHover === 'del' ? CURSOR_DEL : null;

  const clearSelection = () => {
    setGroupSel(null);
    setGroupIn(null);
    setRebarPick(null);
    setCabPick(null);
    setSelectedOpKey(null);
    setOpPick(null);
    setSelectedRoomId(null);
    setSelectedStairId(null);
    setSelectedCol(null);
    setAcolSel(null);
    setSelectedBeamId(null);
    setGhostBeamId(null);
    setParGhost(false);
    setSelectedPlintKey(null);
    setRailSel(null);
    setFinishSel((s) => (s?.startsWith('F|') ? null : s));
    setXwSel(null);
    setWbSel(null);
    setLispSel(null);
    setLispDot(null);
    setRosterSel(null);
    setCgSel(null);
    setArchSel(null);
    setBathSel(null);
    setMezzSel(null);
    setLandSel(null);
    setPlotSel(null);
    setLampSel(null);
    setElecSel(null);
    setPipeFixSel(null);
    setPipeNetSel(null);
    setPipeNetErr('');
    setPipeAt(null);
    setPipeNote('');
    setPipeMore([]);
    setPipeMulti(false);
  };

  /** Cari: buka lantai, tab, lalu pilih & tengahkan benda yang diklik; menu diberi kilatan di panelnya. */
  const [pendGo, setPendGo] = useState<SearchGo | null>(null);
  const [patchOpen, setPatchOpen] = useState(false);
  /** Pustaka: artikel yang terbuka (null = daftar isi). */
  const [guideId, setGuideId] = useState<string | null>(null);
  const openGuide = () => {
    setNotifOpen(null);
    setSidebarTab('guide');
    setSidebarOpen(true);
  };
  const goSearch = (h: Pick<SearchHit, 'go'>) => {
    if (h.go.floor != null && h.go.floor !== floor) onFloorChange(h.go.floor);
    setPendGo(h.go);
  };
  /** Cek Denah: jumlah peringatan di ikon, dan lingkaran penanda di tempat masalahnya. */
  const issues = useOpenIssues(site);
  const [checkMark, setCheckMark] = useState<{ id: string; floor: number; at: [number, number] } | null>(null);
  const goIssue = (q: CheckIssue) => {
    setCanvasView('2D');
    clearSelection();
    setCheckMark(q.go.at ? { id: q.id, floor: q.go.floor ?? floor, at: q.go.at } : null);
    // Yang punya letak: panel daftar tetap terbuka di layar lebar supaya bisa lanjut ke peringatan berikutnya.
    goSearch({ go: q.go.at && !mobile ? { ...q.go, tab: undefined } : q.go });
  };
  useEffect(() => {
    if (sidebarTab !== 'check') setCheckMark(null);
  }, [sidebarTab]);
  useEffect(() => {
    const go = pendGo;
    if (!go || (go.floor != null && go.floor !== floor)) return;
    setPendGo(null);
    const later = (f: () => void) => window.setTimeout(f, 120);
    if (go.do === 'pdf') setPdfOpen(true);
    else if (go.do === 'work') setWorkOpen(true);
    else if (go.do === 'exp3d') setExp3dOpen(true);
    else if (go.do === 'view2d') setCanvasView('2D');
    else if (go.do === 'view3d') setCanvasView('3D');
    else if (go.do === 'elev') setCanvasView('TAMPAK');
    else if (go.do === 'note') {
      setCanvasView('2D');
      if (!readOnly) setPlacingNote(true);
    } else if (go.do === 'measure') openRuler(true);
    else if (go.do === 'lock') setEditLock(!editLock);
    else if (go.do === 'calc') setCalcOpen(true);
    else if (go.do === 'help') setNotifOpen('help');
    else if (go.do === 'patch') setPatchOpen(true);
    else if (go.do === 'shot') startShot();
    else if (go.do === 'add-room') document.querySelector<HTMLElement>('[data-testid="rail-add"]')?.click();
    if (go.do) return;
    if (go.bar) {
      const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      const seen = () => q(go.el || go.bar!);
      if (mobile) setSidebarOpen(false);
      if (!q(go.bar)) q('struct-toolbar')?.querySelector('button')?.click();
      later(() => {
        if (!go.el || !seen()) q(`${go.bar}-toggle`)?.click();
        later(() => flashEl(seen()));
      });
      return;
    }
    if (go.guide) setGuideId(go.guide);
    if (go.tab === 'finish' && go.fin) openFinTab(go.fin);
    if (go.area) setAreaSub(go.area);
    if (go.pick) {
      clearSelection();
      const { k, id } = go.pick;
      if (k === 'room') setSelectedRoomId(id);
      else if (k === 'area') setSelectedAreaId(id);
      else if (k === 'stair') setSelectedStairId(id);
      else if (k === 'furn') setFinishSel(`F|${id}`);
      else if (k === 'op') setSelectedOpKey(id);
      else if (k === 'lamp') setLampSel(id);
      else if (k === 'elec') setElecSel(id);
      else if (k === 'land') setLandSel(id);
      else setPipeFixSel(id);
    }
    if (go.at) {
      setPan({ x: go.at[0] - vb.cx, y: go.at[1] - vb.cy });
      setZoom((z) => Math.max(z, 1.8));
    }
    if (go.tab && !(mobile && go.at)) {
      setSidebarTab(go.tab);
      setSidebarOpen(true);
    } else if (mobile) setSidebarOpen(false);
    if (go.find) later(() => flashText(go.find!));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendGo, floor]);

  const setEditLock = (v: boolean) => {
    setEditLockRaw(v);
    setKebabOpen(false);
    try {
      localStorage.setItem('rabku.dwg.lockEdit', v ? '1' : '0');
    } catch {
      /* abaikan */
    }
    if (v) dropTools();
  };
  const startShot = () => {
    setKebabOpen(false);
    dropTools();
    setShot(true);
  };
  /** Lepas semua pilihan & alat yang sedang aktif (Lock Edit, Mode Screenshot). */
  const dropTools = () => {
    clearSelection();
    setElPick(null);
    setOpnPick(null);
    setMultiRoomIds([]);
    setStructTool(null);
    setSloofDraft(null);
    setPlacingNote(false);
    setPlumbTool(null);
    setRailPick(null);
    setStairPick(null);
    setRoomPage(null);
    if (mobile) setSidebarOpen(false);
  };

  // Update 22 Des: filter baru dinyalakan → pilihan objek yang tidak cocok dilepas.
  useEffect(() => {
    if (!lockKey) return;
    clearSelection();
    setMultiRoomIds([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockKey]);

  /** Tahap 5: klik kanvas untuk alat struktur & overlay. true bila klik sudah ditangani. */
  useEffect(() => {
    if (sidebarTab !== 'pipe') {
      setPipeFilter(null);
      setSelPipe(null);
      setPlumbTool(null);
    }
  }, [sidebarTab]);

  const handleStructClick = (e: React.PointerEvent): boolean => {
    if (readOnly) return false;
    const p = toWorld(e.clientX, e.clientY);
    if (plumbTool) {
      let q: Pt = [snapCm(Math.round(p.x * 20) / 20), snapCm(Math.round(p.y * 20) / 20)];
      const pl = site.plumbing || { points: [], pipes: [] };
      const polys = site.rooms.filter((r) => (r.floor ?? 1) === floor && d.pos.get(r.id)).map((r) => roomPolyOf(r, d.pos.get(r.id)!));
      const wt = wallThickness(site);
      q = snapPipeToInnerWall(polys, wt, q, null);
      onChange({ ...site, plumbing: { ...pl, points: [...pl.points, { id: rabUid(), floor, kind: plumbTool.kind, x: q[0], y: q[1], ...(plumbTool.look ? { look: plumbTool.look } : {}) }] } });
      return true;
    }
    if (ovFloor != null && overlay.anchor === 'src') {
      const src = nearestPoint(
        floorSnapPoints(site, ovFloor, d.pos).map(([x, y]) => [x + overlay.dx, y + overlay.dy] as Pt),
        p.x,
        p.y,
        0.8
      );
      if (!src) {
        setStructHint('Klik dekat sudut ruangan di overlay.');
        return true;
      }
      setStructHint('');
      setOverlay({ ...overlay, anchor: 'dst', src: [src[0], src[1]] });
      return true;
    }
    if (ovFloor != null && overlay.anchor === 'dst' && overlay.src) {
      const pts = [...floorSnapPoints(site, floor, d.pos), ...cols.map((c) => [c.x, c.y] as Pt)];
      const corner = nearestPoint(pts, p.x, p.y, 0.8);
      const wall = corner ? null : snapToWall(site, floor, p.x, p.y, 0.8);
      const dst: Pt | null = corner || (wall ? [wall.x, wall.y] : null);
      if (!dst) {
        setStructHint('Klik dekat sudut atau dinding lantai ini.');
        return true;
      }
      setStructHint('');
      setOverlay({ ...overlay, anchor: null, src: null, dx: snapCm(overlay.dx + dst[0] - overlay.src[0]), dy: snapCm(overlay.dy + dst[1] - overlay.src[1]) });
      return true;
    }
    if (ovFloor != null && overlay.moving) {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      setDrag({ kind: 'overlay', sx: p.x, sy: p.y, dx0: overlay.dx, dy0: overlay.dy });
      return true;
    }
    if (structTool === 'addKP') {
      const w = snapToWallOrOpen(site, floor, p.x, p.y, 0.6, d.pos);
      if (!w) {
        setStructHint('Kolom harus menempel di dinding: klik lebih dekat ke garis dinding.');
        return true;
      }
      const id = rabUid();
      setStructHint('');
      onChange({ ...site, manual_columns: [...(site.manual_columns || []), { id, floor, x: w.x, y: w.y }] });
      setSelectedCol([w.x, w.y]);
      setStructTool(null);
      return true;
    }
    if (structTool === 'addSloof') {
      const pts = [...cols.map((c) => [c.x, c.y] as Pt), ...landCols(floor)];
      const c = nearestPoint(pts, p.x, p.y, 0.4);
      const w = c ? null : snapToWall(site, floor, p.x, p.y, 0.3);
      const q: Pt = c ? c : w ? [w.x, w.y] : [snap(p.x), snap(p.y)];
      if (!sloofDraft) {
        setSloofDraft(q);
        setStructHint('Klik titik akhir sloof.');
        return true;
      }
      if (Math.hypot(q[0] - sloofDraft[0], q[1] - sloofDraft[1]) < 0.05) return true;
      const id = rabUid();
      onChange({ ...site, sloof_added: [...(site.sloof_added || []), { id, x1: sloofDraft[0], y1: sloofDraft[1], x2: q[0], y2: q[1] }] });
      setSloofDraft(null);
      setStructHint('');
      setStructTool(null);
      setSelectedBeamId(`S:${id}`);
      return true;
    }
    if (structTool === 'addPlint') {
      // Revisi 14 Des: plint manual 2 titik (snap ke ujung plint lain, lalu grid 5 cm).
      const ends = plintSegs.flatMap((g) => [[g.x1, g.y1] as Pt, [g.x2, g.y2] as Pt]);
      const c = nearestPoint(ends, p.x, p.y, 0.25);
      const q: Pt = c ? c : [snap(p.x), snap(p.y)];
      if (!sloofDraft) {
        setSloofDraft(q);
        setStructHint('Klik titik akhir plint.');
        return true;
      }
      if (Math.hypot(q[0] - sloofDraft[0], q[1] - sloofDraft[1]) < 0.05) return true;
      const id = rabUid();
      onChange({ ...site, plint_added: [...(site.plint_added || []), { id, floor, x1: sloofDraft[0], y1: sloofDraft[1], x2: q[0], y2: q[1] }] });
      setSloofDraft(null);
      setStructHint('');
      setStructTool('plint');
      setSelectedPlintKey(`m:${id}`);
      return true;
    }
    if (structTool === 'addBeamInduk' || structTool === 'addBeamAnak' || structTool === 'addRing') {
      // Revisi 14 Des: ujung balok struktur lantai bisa menumpu kolom lantai bawah (setting di menu Balok).
      // QA 18 Des: klik kanan setelah titik pertama = batalkan balok ini; klik kanan lain tidak meletakkan titik.
      if (e.button === 2) {
        if (sloofDraft) {
          setSloofDraft(null);
          setBeamCursor(null);
          setStructHint('Balok dibatalkan. Klik titik awal balok baru.');
        }
        return true;
      }
      const mode = beamModeOf(structTool);
      const below = mode === 'BELOW';
      let q: Pt = beamSnapAt([p.x, p.y], mode, undefined, newBeamFloor(structTool));
      // Revisi 15 Des: Shift ditahan → ujung kedua dikunci 0/45/90/135…° dari titik awal & menempel ke dinding/balok yang dilintasi.
      if (sloofDraft && e.shiftKey) q = beamAngleEnd(site, floor, sloofDraft, [p.x, p.y], newBeamFloor(structTool)).q;
      if (!sloofDraft) {
        setSloofDraft(q);
        setStructHint('Klik titik akhir balok. Tahan Shift untuk mengunci sudut 0°/45°/90°/135°. Klik kanan = batal.');
        return true;
      }
      if (Math.hypot(q[0] - sloofDraft[0], q[1] - sloofDraft[1]) < 0.05) return true;
      const id = rabUid();
      const kind = structTool === 'addBeamAnak' ? 'ANAK' : structTool === 'addRing' ? 'RING' : 'INDUK';
      onChange({ ...site, beams_added: [...(site.beams_added || []), { id, floor: newBeamFloor(structTool), kind, x1: sloofDraft[0], y1: sloofDraft[1], x2: q[0], y2: q[1], ...(below ? { attach: 'BELOW' as const } : mode === 'FREE' ? { attach: 'FREE' as const } : {}) }] });
      setSloofDraft(null);
      setStructHint('');
      return true;
    }
    if (structTool === 'addWallAnak' || structTool === 'addWallGantung') {
      if (e.button === 2) {
        setSloofDraft(null);
        setBeamCursor(null);
        return true;
      }
      let q = snapWallBeam(wbHosts, [p.x, p.y]).p;
      if (!sloofDraft) {
        setSloofDraft(q);
        setStructHint('Klik titik akhir balok. Minimal satu ujung harus di dalam dinding. Klik kanan = batal.');
        return true;
      }
      if (e.shiftKey) q = snapAngleStepEnd(sloofDraft, [p.x, p.y]);
      if (Math.hypot(q[0] - sloofDraft[0], q[1] - sloofDraft[1]) < 0.05) return true;
      const beam = { id: rabUid(), floor, kind: structTool === 'addWallAnak' ? ('ANAK' as const) : ('GANTUNG' as const), x1: sloofDraft[0], y1: sloofDraft[1], x2: q[0], y2: q[1] };
      const st = wallBeamState(site, beam, wbHosts);
      onChange({ ...site, wall_beams: [...(site.wall_beams || []), beam] });
      setSloofDraft(null);
      setBeamCursor(null);
      setStructTool(null);
      setWbSel(beam.id);
      setStructHint(st.ok ? '' : `${st.why} Balok belum terbentuk.`);
      return true;
    }
    if (structTool === 'lisplang') {
      if (e.button === 2) setStructTool(null);
      setLispSel(null);
      setLispDot(null);
      return true;
    }
    if (structTool === 'delBeam') {
      const hit = beamHitAt(p);
      setHoverBeamId(null);
      if (hit) onChange(removeEditBeam(site, hit));
      return true;
    }
    return false;
  };

  /** Lantai pemilik balok baru: filter Balok Induk & Anak di lantai terbawah menambah balok milik lantai di atasnya. */
  const newBeamFloor = (tool: typeof structTool) => (tool === 'addRing' ? floor : beamFloor);
  /** QA 18 Des: mode tumpuan balok baru — kolom lantai ini, kolom lantai bawah, atau bebas (hanya menempel ke balok). */
  function beamModeOf(tool: typeof structTool): 'SAME' | 'BELOW' | 'FREE' {
    const m = site.beam_attach || 'SAME';
    if (m === 'BELOW' && (tool === 'addRing' || !lowerCols.length)) return 'SAME';
    return m;
  }
  /** Kolom milik tanah: sloof & balok buatan sendiri bisa bertumpu di sana. */
  function landCols(f: number): Pt[] {
    return f === lowestFloor ? landFrame(site).cols.map((c) => c.p) : [];
  }
  /** Titik ujung balok sesuai mode tumpuan: kolom (lantai ini / bawah) → dinding → grid 5 cm; bebas → sesama balok → grid. */
  function beamSnapAt(p: Pt, mode: 'SAME' | 'BELOW' | 'FREE', excludeId?: string, own = floor): Pt {
    if (mode === 'FREE') return beamFreeSnap(site, floor, p, excludeId, own);
    const pts = [...(mode === 'BELOW' ? lowerCols : cols).map((c) => [c.x, c.y] as Pt), ...landCols(mode === 'BELOW' ? floor - 1 : floor)];
    const c = nearestPoint(pts, p[0], p[1], 0.4);
    if (c) return c;
    const w = snapToWall(site, floor, p[0], p[1], 0.3);
    return w ? [w.x, w.y] : [snap(p[0]), snap(p[1])];
  }

  /** Balok / ring / sloof terdekat di bawah kursor (filter aktif). Balok terpilih menang bila bertumpuk. */
  function beamHitAt(p: { x: number; y: number }, tol = 0.25) {
    let best: { b: EditBeam; d: number } | null = null;
    for (const b of beamEdit.list) {
      const dd = beamDist(b, p.x, p.y) - (b.id === selectedBeamId ? 0.05 : b.auto ? 0 : 0.02);
      if (dd <= tol && (!best || dd < best.d)) best = { b, d: dd };
    }
    return best?.b;
  }
  /** Notulen 02 (F): semua kolom (manual maupun saran sistem) bisa dipilih & digeser sejajar dinding. */
  const colId = (c: ColumnPoint) => c.manual_id ?? `${c.key?.x ?? c.x},${c.key?.y ?? c.y}`;
  const beginColumnDown = (e: React.PointerEvent, c: ColumnPoint) => {
    if (e.ctrlKey || e.metaKey || canvasMode) return;
    e.stopPropagation();
    clearSelection();
    setSelectedCol([c.x, c.y]);
    if (readOnly) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'column', id: colId(c), x: c.x, y: c.y, moved: false, col: c });
  };

  const pickCable2d = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    const p = toWorld(e.clientX, e.clientY);
    const keys = cablesAt(site, floor, p.x, p.y);
    clearSelection();
    if (keys.length) setCabPick({ keys, sel: keys[0] });
  };
  /** Filter Besi Tulangan di denah: semua struktur di titik klik, yang tepat di bawah kursor lebih dulu. */
  const pickRebar2d = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    const p = toWorld(e.clientX, e.clientY);
    const keys = rebarPicks(site, floor, floor === lowestFloor, p.x, p.y).map((q) => q.key);
    clearSelection();
    if (keys.length) setRebarPick({ keys, sel: keys[0] });
  };

  const beginCanvasDown = (e: React.PointerEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      setDrag({ kind: 'rotate', startPointerAngle: pointerAngleFromCenter(e.clientX, e.clientY), baseAngle: angle });
      return;
    }
    if (!canvasMode && !lockOn && trySplitEdge(e)) return;
    if (placingNote && !readOnly) {
      const p = toWorld(e.clientX, e.clientY);
      const created: RabPlanNote = { id: rabUid(), floor, x: snap(p.x), y: snap(p.y), text: 'Catatan baru' };
      onChange({ ...site, notes: [...(site.notes || []), created] });
      setPlacingNote(false);
      setEditingNote(created);
      setNoteText(created.text);
      return;
    }
    if (railPick && !readOnly) {
      if (railActive) setRailPosts([...(railBuf.current ?? railActive.posts), railPointAt(toWorld(e.clientX, e.clientY), e.shiftKey).q]);
      return;
    }
    if (stairPick && !readOnly) {
      const p = toWorld(e.clientX, e.clientY);
      const res = createAutoStair(site, floor, stairPick.voidKey, stairPick.shape, [snapCm(p.x), snapCm(p.y)], defaultStairHeight(site, floor));
      setStairPick(null);
      if (res) {
        onChange(res.site);
        setSelectedStairId(res.id);
        setSelectedRoomId(null);
      }
      return;
    }
    if (handleStructClick(e)) return;
    // Mengambil angka untuk kalkulator tidak menutup isian yang sedang dibuka.
    if (!calcPick && !rulerOn) clearSelection();
    // Revisi 10 Des malam: klik kiri/kanan mouse tidak lagi menggeser denah (pakai klik roda atau scroll 2 jari).
    if (e.pointerType === 'mouse' && !(editLock && e.button === 0)) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'pan', startX: e.clientX, startY: e.clientY, panX: panLive.current.x, panY: panLive.current.y });
  };

  const beginRoomDown = (e: React.PointerEvent, r: RabRoom) => {
    if (e.ctrlKey || e.metaKey || canvasMode) return; // biarkan ditangani SVG (rotate / place note / alat Tahap 5)
    if (trySplitEdge(e)) return;
    e.stopPropagation();
    // Revisi 17 Des: Shift + klik ruangan = pilih banyak ruangan (atur elevasi sekaligus).
    if ((e.shiftKey || (groupPick && !multiRoomIds.includes(r.id))) && !readOnly) {
      // Ruangan yang sudah bergrup dipilih bersama seluruh grupnya.
      const ids = groupOfRoom(site, r.id)?.room_ids ?? [r.id];
      if (groupSel) clearSelection();
      setMultiRoomIds((cur) => {
        if (!cur.length && groupOn && !groupOn.room_ids.includes(r.id)) return [...groupOn.room_ids, ...ids];
        const base = cur.length ? cur : selectedRoomId && selectedRoomId !== r.id && rooms.some((x) => x.id === selectedRoomId) ? [selectedRoomId] : [];
        return base.includes(r.id) ? base.filter((x) => !ids.includes(x)) : [...new Set([...base, ...ids])];
      });
      setSelectedRoomId(null);
      setSelectedOpKey(null);
      return;
    }
    // Ruangan yang sudah terpilih: seret = geser semuanya; klik saja = pilih ruangan ini saja (diurus saat dilepas).
    if (pickOn && multiRoomIds.includes(r.id)) {
      const p = toWorld(e.clientX, e.clientY);
      (e.target as Element).setPointerCapture?.(e.pointerId);
      const rest = rooms.filter((x) => !multiRoomIds.includes(x.id)).map((x) => x.id);
      setDrag({ kind: 'group', id: PICK_ID, tap: r.id, sx: p.x, sy: p.y, d: [0, 0], mine: groupPolys(site, multiRoomIds, floor, d.pos).map((x) => x.poly), rest: groupPolys(site, rest, floor, d.pos).map((x) => x.poly) });
      return;
    }
    if (multiRoomIds.length) setMultiRoomIds([]);
    const grp = groupOfRoom(site, r.id);
    if (grp) {
      const now = Date.now();
      const twice = groupTap.current.id === r.id && now - groupTap.current.t < 500;
      groupTap.current = { id: r.id, t: now };
      // Klik = seluruh grup; klik dua kali = masuk ke ruangan ini saja (tetap di dalam grup sampai klik di luar).
      if (!twice && !(groupSel === grp.id && groupIn)) {
        clearSelection();
        setGroupSel(grp.id);
        touchTapRef.current = null;
        if (readOnly) return;
        const p = toWorld(e.clientX, e.clientY);
        (e.target as Element).setPointerCapture?.(e.pointerId);
        const rest = rooms.filter((x) => !grp.room_ids.includes(x.id)).map((x) => x.id);
        setDrag({ kind: 'group', id: grp.id, sx: p.x, sy: p.y, d: [0, 0], mine: groupPolys(site, grp.room_ids, floor, d.pos).map((x) => x.poly), rest: groupPolys(site, rest, floor, d.pos).map((x) => x.poly) });
        return;
      }
      setGroupSel(grp.id);
      setGroupIn(r.id);
    } else if (groupSel) clearSelection();
    setSelectedRoomId(r.id);
    setSelectedOpKey(null);
    setSelectedStairId(null);
    // Revisi 10 Des malam: klik ruangan tidak lagi membuka sidebar; muncul tombol floating "Edit Ruangan".
    if (readOnly) return;
    const rc = d.pos.get(r.id);
    if (!rc) return;
    const p = toWorld(e.clientX, e.clientY);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'room', id: r.id, dx: p.x - rc.x, dy: p.y - rc.y, rc });
  };

  const beginNoteDown = (e: React.PointerEvent, n: RabPlanNote) => {
    if (e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    if (readOnly) {
      setEditingNote(n);
      setNoteText(n.text);
      return;
    }
    const p = toWorld(e.clientX, e.clientY);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'note', id: n.id, dx: p.x - n.x, dy: p.y - n.y, x: n.x, y: n.y, moved: false });
  };

  /** Titik sudut ruangan lain di lantai ini (untuk snap). */
  const otherVerts = (exceptId: string): Pt[] =>
    rooms.flatMap((o) => {
      if (o.id === exceptId) return [];
      const rc = d.pos.get(o.id);
      return rc ? roomPolyOf(o, rc) : [];
    });

  /** Update 22 Des: snap dots Dinding Tambahan. */
  const xwSnap = extraWallSnap(site, floor, d.pos, alignPts);

  /** Drag Area / Dinding tambahan / Vegetasi di kanvas (posisi x,y; objek = titik pusat). */
  const beginExtDown = (e: React.PointerEvent, what: 'area' | 'wall' | 'object' | 'furn', id: string, x: number, y: number, tab: 'area' | 'dinding' | 'vegetasi' | 'finish') => {
    if (e.ctrlKey || e.metaKey || canvasMode) return;
    e.stopPropagation();
    setSelectedRoomId(null);
    setSelectedStairId(null);
    setSelectedOpKey(null);
    // Notulen 02 (B/D): pagar berdiri sendiri ada di tab Bukaan & Pagar; klik area membuka Edit Area-nya.
    if (tab === 'dinding') setSidebarTab('types');
    else if (tab === 'finish') {
      setSidebarTab('finish');
      setFinishSel(`F|${id}`);
    } else {
      setSidebarTab('rooms');
      setAreaSub(tab);
    }
    setSelectedAreaId(what === 'area' ? id : null);
    if (readOnly) return;
    const p = toWorld(e.clientX, e.clientY);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'ext', what, id, dx: p.x - x, dy: p.y - y, x, y, moved: false });
  };

  /** Furniture terpilih yang bisa langsung diputar di denah. */
  const turnFurn =
    !readOnly && !editLock && !lockOn && !ground2d && !canvasMode && !structTool && !drag && !selectedRoomId && !selectedOpKey && !selectedStairId && sidebarTab === 'finish' && finishSel?.startsWith('F|')
      ? (site.furniture || []).find((o) => o.id === finishSel.slice(2) && (o.floor ?? 1) === floor && !(PIPE_FURN.includes(o.kind) ? hideGrp.pipe : hideGrp.furn))
      : undefined;

  /** Furnitur & aset di kanvas: seret untuk memindahkan. Saat tab Finishing terbuka digambar paling atas supaya tidak tertutup dinding/bukaan. */
  const furnLayer = () =>
    (site.furniture || [])
      .filter((o) => (o.floor ?? 1) === floor && !(PIPE_FURN.includes(o.kind) ? hideGrp.pipe : hideGrp.furn))
      .map((o) => {
        const dg = drag?.kind === 'ext' && drag.what === 'furn' && drag.id === o.id ? drag : null;
        const b = furnBox(o);
        const cx = dg ? dg.x : o.x;
        const cy = dg ? dg.y : o.y;
        const sel = finishSel === `F|${o.id}` && sidebarTab === 'finish';
        const img = furnAsset(o)?.image;
        const sz = img ? furnSize(o) : null;
        return (
          <g key={o.id}>
            {img && sz && (
              <image href={img} x={cx - sz.w / 2} y={cy - sz.l / 2} width={sz.w} height={sz.l} preserveAspectRatio="none" transform={`rotate(${Number(o.rot) || 0} ${cx} ${cy})`} pointerEvents="none" />
            )}
            {dg && <g opacity={0.6}>{furniturePrims1(snapFixture(site, { ...o, x: cx, y: cy }, d.pos)).map((p, i) => renderPrim(p, i))}</g>}
            {/* Alat yang tersambung pipa dipilih & digeser lewat PipeFixLayer. */}
            {!PIPE_FURN.includes(o.kind) && <rect x={cx - b.w / 2} y={cy - b.h / 2} width={b.w} height={b.h} fill={dg ? '#3b82f6' : 'transparent'} fillOpacity={dg ? 0.12 : 0} stroke={dg || sel ? '#2563eb' : 'none'} strokeDasharray={sel && !dg ? '0.08 0.06' : undefined} strokeWidth={0.03} pointerEvents="all" className={readOnly ? undefined : 'cursor-move'} data-testid="furn-object" aria-label={furnitureName(site, o, d.pos)} onPointerDown={(e) => beginExtDown(e, 'furn', o.id, o.x, o.y, 'finish')}>
              <title>{furnitureName(site, o, d.pos)}</title>
            </rect>}
          </g>
        );
      });

  /** Update 22 Des: railing / parapet / kaca di denah — seret garisnya untuk menggeser, seret titik ujung untuk mengubah panjang (tab Finishing). */
  const railKey = (e: FinishEdge) => `${e.ref.room_id}|${e.ref.src}|${e.ref.vid || ''}|${e.ref.idx}`;
  const railLayer = () =>
    finishEdges(site, floor, d.pos, true).map((e) => {
      if (!e.fin) return null;
      const key = railKey(e);
      const dg = drag?.kind === 'rail' && drag.key === key ? drag : null;
      const { P, Q, len } = finishSpan(e, dg ? { ...e.fin, from: dg.from, len: dg.len } : e.fin);
      const sel = railSel === key;
      const from = Math.min(Math.max(0, Number(e.fin.from) || 0), e.L);
      const down = (mode: 'move' | 'a' | 'b') => (ev: React.PointerEvent) => {
        if (ev.ctrlKey || ev.metaKey || ev.button !== 0) return;
        ev.stopPropagation();
        clearSelection();
        setFinishSel(null);
        setRailSel(key);
        if (readOnly) return;
        (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
        const p = toWorld(ev.clientX, ev.clientY);
        setDrag({ kind: 'rail', key, e, mode, t0: edgeT(e, p), from0: from, len0: len, from, len, moved: false });
      };
      return (
        <g key={key} data-testid="rail-edit">
          <line x1={P[0]} y1={P[1]} x2={Q[0]} y2={Q[1]} stroke={sel ? '#2563eb' : '#f59e0b'} strokeOpacity={sel ? 0.45 : 0.001} strokeWidth={0.22} pointerEvents="stroke" className={readOnly ? undefined : 'cursor-move'} data-testid="rail-span" onPointerDown={down('move')}>
            <title>{e.label}</title>
          </line>
          {sel &&
            !readOnly &&
            ([['a', P], ['b', Q]] as ['a' | 'b', Pt][]).map(([m, q]) => (
              <circle key={m} cx={q[0]} cy={q[1]} r={(0.1 * fontDot) / 100} fill="#ffffff" stroke="#2563eb" strokeWidth={0.035} className="cursor-ew-resize" data-testid="rail-dot" onPointerDown={down(m)} />
            ))}
          {dg && (
            <text x={(P[0] + Q[0]) / 2} y={(P[1] + Q[1]) / 2 - 0.2} fontSize={0.14} fontWeight={700} textAnchor="middle" fill="#1d4ed8" pointerEvents="none">
              {fmt2(len)} m · dari ujung {fmt2(dg.from)} m
            </text>
          )}
        </g>
      );
    });

  const beginStairDown = (e: React.PointerEvent, id: string) => {
    if (e.ctrlKey || e.metaKey || canvasMode) return;
    e.stopPropagation();
    setSelectedStairId(id);
    setSelectedRoomId(null);
    setSelectedOpKey(null);
    setSidebarTab('stairs');
    openSidebarOnTap(e);
    const st = stairsHere.find((x) => x.id === id);
    if (readOnly || !st) return;
    const p = toWorld(e.clientX, e.clientY);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'stair', id, dx: p.x - st.x, dy: p.y - st.y, x: st.x, y: st.y, moved: false });
  };

  /** Notulen 02 (A.2): X + klik kiri di dinding ruangan terpilih = tambah titik sudut di situ. */
  /** Sisi ruangan terpilih di bawah kursor (untuk X + klik = tambah titik). */
  const edgeHitAt = (clientX: number, clientY: number): { best: number; bt: number } | null => {
    if (readOnly || !selectedRoom || !selectedRc) return null;
    const p = toWorld(clientX, clientY);
    const w = roomPolyOf(selectedRoom, selectedRc);
    const N = w.length;
    let best = -1;
    let bt = 0;
    let bd = 0.25;
    for (let i = 0; i < N; i++) {
      const a = w[i];
      const b = w[(i + 1) % N];
      const vx = b[0] - a[0];
      const vy = b[1] - a[1];
      const L2 = vx * vx + vy * vy || 1;
      const t = ((p.x - a[0]) * vx + (p.y - a[1]) * vy) / L2;
      if (t <= 0.02 || t >= 0.98) continue;
      const dd = Math.hypot(a[0] + vx * t - p.x, a[1] + vy * t - p.y);
      if (dd < bd) {
        bd = dd;
        best = i;
        bt = t;
      }
    }
    return best < 0 ? null : { best, bt };
  };

  const trySplitEdge = (e: React.PointerEvent): boolean => {
    if (!xHeldRef.current || e.button !== 0 || readOnly || !selectedRoom || !selectedRc) return false;
    const hit = edgeHitAt(e.clientX, e.clientY);
    if (!hit) return false;
    const { best, bt } = hit;
    e.stopPropagation();
    const s0 = materialize(site);
    const room = s0.rooms.find((x) => x.id === selectedRoom.id);
    if (!room) return true;
    const next = insertRoomDot(room, best, bt, room.openings ?? roomOpenings(room, s0).map((o) => ({ type_id: o.type.id, count: o.count })), openingTypes(s0));
    onChange({ ...s0, opening_types: s0.opening_types?.length ? s0.opening_types : openingTypes(s0), rooms: s0.rooms.map((x) => (x.id === room.id ? next : x)) });
    return true;
  };

  const beginVertexDown = (e: React.PointerEvent, r: RabRoom, idx: number) => {
    if (e.ctrlKey || e.metaKey || canvasMode || readOnly) return;
    e.stopPropagation();
    // Notulen 02 (A.2): X + klik titik = hapus titik sudut (minimal 3). Revisi 10 Des malam: klik kiri atau kanan.
    if (xHeldRef.current && (e.button === 0 || e.button === 2)) {
      e.preventDefault();
      const s0 = materialize(site);
      const room = s0.rooms.find((x) => x.id === r.id);
      if (!room || roomPolyOf(room, d.pos.get(r.id)!).length <= 3) return;
      const next = settleAfterDelete(room, deleteRoomDot(room, idx, room.openings ?? roomOpenings(room, s0).map((o) => ({ type_id: o.type.id, count: o.count })), openingTypes(s0)), d.pos.get(r.id)!, idx);
      onChange({ ...s0, opening_types: s0.opening_types?.length ? s0.opening_types : openingTypes(s0), rooms: s0.rooms.map((x) => (x.id === r.id ? next : x)) });
      return;
    }
    if (e.button !== 0) return;
    const rc = d.pos.get(r.id);
    if (!rc) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'vertex', id: r.id, idx, world: roomPolyOf(r, rc), hint: '', moved: false });
  };

  /** Simpan 4 titik sudut dunia ke ruangan (poligon lokal + posisi + P/L kotak pembatas). */
  const commitWorldPoly = (roomId: string, world: Pt[], merge = false) => {
    const room = site.rooms.find((x) => x.id === roomId);
    if (!room) return;
    const f = fromWorldPoly(world, normRot(room.rot));
    const s = materialize(site);
    const next = {
      ...s,
      rooms: s.rooms.map((x) => (x.id === roomId ? { ...x, poly: f.poly, x: f.x, y: f.y, width: f.width, length: f.length } : x)),
    };
    onChange(merge ? autoMergeSides(next, [roomId]) : next);
  };

  const beginOpeningDown = (e: React.PointerEvent, op: PlacedOpening) => {
    if (e.ctrlKey || e.metaKey || canvasMode) return;
    e.stopPropagation();
    // 28 Des: Shift + klik jendela = pilih banyak; yang benar-benar bertumpuk di titik ini tetap lewat daftar.
    if (op.type.kind === 'JENDELA' && op.opening_idx >= 0 && !readOnly && (opMulti || e.shiftKey)) {
      const p = toWorld(e.clientX, e.clientY);
      const ang = op.ang ?? (op.o === 'V' ? 90 : 0);
      const t = lineParam(op.o, op.c, p.x, p.y, ang).t;
      const over = d.openings.some((x) => x !== op && x.o === op.o && Math.abs(x.c - op.c) < 0.02 && (x.o !== 'D' || Math.abs((x.ang ?? 0) - ang) < 0.5) && Math.min(x.b, op.b) - Math.max(x.a, op.a) > 0.06 && x.a <= t && t <= x.b);
      if (!over || !e.shiftKey) {
        e.preventDefault();
        toggleOp(op);
        return;
      }
    }
    // Revisi 17 Des: Shift + klik = daftar semua bukaan yang bertumpuk di titik ini (beda elevasi), pilih satu.
    if (e.shiftKey) {
      e.preventDefault();
      const p = toWorld(e.clientX, e.clientY);
      const ang = op.ang ?? (op.o === 'V' ? 90 : 0);
      const t = lineParam(op.o, op.c, p.x, p.y, ang).t;
      const stack = d.openings.filter((x) => x.o === op.o && Math.abs(x.c - op.c) < 0.02 && (x.o !== 'D' || Math.abs((x.ang ?? 0) - ang) < 0.5) && x.a - 0.02 <= t && t <= x.b + 0.02);
      const box = canvasBoxRef.current?.getBoundingClientRect();
      if (box) setOpPick({ left: toCssPx(e.clientX - box.left) + 12, top: toCssPx(e.clientY - box.top) + 12, keys: (stack.length ? stack : [op]).map(opKey) });
      return;
    }
    setOpPick(null);
    setSelectedOpKey(opKey(op));
    if (readOnly) return;
    const p = toWorld(e.clientX, e.clientY);
    const coord = lineParam(op.o, op.c, p.x, p.y, op.ang ?? (op.o === 'V' ? 90 : 0)).t;
    const curOffset = Math.round((op.a - op.wall_a) * 1000) / 1000;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'opening', op, grabDelta: coord - op.a, curOffset, moved: false });
  };

  /**
   * Revisi 10 Des malam: tutorial singkat di dekat kursor saat hover titik ruangan/dak atau dinding ruangan terpilih.
   * Diperbarui langsung di DOM (tanpa state) agar kanvas tidak digambar ulang tiap gerakan mouse.
   */
  const dotTipRef = useRef<HTMLDivElement>(null);
  const updateDotTip = (e: React.PointerEvent) => {
    const el = dotTipRef.current;
    if (!el) return;
    let text = '';
    if (!drag && e.pointerType === 'mouse' && !readOnly && !canvasMode) {
      const tid = (e.target as Element).closest?.('[data-testid]')?.getAttribute('data-testid');
      const x = xHeldRef.current;
      if (tid === 'plan-vertex' || tid === 'inner-dot') {
        const what = tid === 'inner-dot' ? 'titik dak' : 'titik ruangan';
        text = x ? `Klik kiri: hapus ${what} ini` : `Drag: geser ${what} · Shift + klik: pilih banyak dots · Tahan X + klik: hapus`;
      } else if (tid === 'xw-dot') {
        text = x ? 'Klik: hapus dots dinding ini' : 'Drag: geser dots (sambil tahan Shift: kunci sudut 45°) · Shift + klik: pilih banyak dots · Tahan X + klik: hapus';
      } else if (tid === 'xw-hit') {
        text = x ? 'Klik: tambah dots di dinding ini' : 'Klik: edit Dinding Tambahan · Drag: geser dinding · Tahan X + klik: tambah dots';
      } else if (tid === 'xw-plus') {
        text = 'Klik: sambung 1 m · Drag: sambung dinding ke titik lain';
      } else if (tid === 'pipe-pt') {
        text = x ? 'Klik: hapus titik pipa ini' : 'Drag: geser titik pipa (elevasi tetap) · Shift: 45° · Tahan X + klik: hapus';
      } else if (tid === 'pipe-filtered-hit') {
        text = x ? 'Klik kiri: tambah titik · Klik kanan: hapus ruas ini' : 'Tahan X + klik: tambah titik · X + klik kanan: hapus ruas';
      } else if (selectedRoom && edgeHitAt(e.clientX, e.clientY)) {
        text = x ? 'Klik kiri: tambah titik di dinding ini' : 'Tahan X + klik kiri: tambah titik/sudut · Tahan Shift + klik: ganti Penempatan Dinding';
      } else if (tid === 'plan-wall') {
        // QA 18 Des: tutorial singkat per objek saat hover.
        text = x ? 'Klik kiri: tambah titik di dinding ini' : 'Tahan X + klik: tambah titik/sudut · Tahan Shift + klik: ganti Penempatan Dinding';
      } else if (tid === 'plan-opening-hit') {
        text = 'Klik: Edit Pintu/Jendela · Drag: geser sepanjang dinding · Shift + klik: pilih banyak jendela, atau pilih dari bukaan yang bertumpuk';
      } else if (tid === 'plan-column') {
        text = 'Klik: Edit Kolom · Drag: geser kolom praktis di sepanjang dinding';
      } else if (tid === 'plan-stair') {
        text = 'Klik: pilih tangga (panel Tangga) · Drag: geser tangga';
      } else if (tid === 'plot-dot') {
        text = x ? 'Klik: hapus titik tanah ini' : 'Drag: geser titik tanah · Shift + klik: pilih banyak dots · Tahan X + klik: hapus';
      } else if (tid === 'dot-pick') {
        text = 'Drag: geser semua dots terpilih · Shift: kunci arah · Shift + klik: lepas dots ini';
      } else if (tid === 'beam-dot') {
        text = 'Drag: geser ujung balok (menempel ke kolom/balok sesuai mode; sambil tahan Shift: kunci sudut) · Shift + klik: pilih banyak dots';
      } else if (tid === 'void-dot') {
        text = 'Drag: geser titik void · Shift + klik: pilih banyak dots';
      } else if (tid === 'roof-line-hit') {
        text = 'Klik: edit garis atap (jenis, pecah, hapus) · Drag: geser garis';
      } else if (tid === 'land-hit') {
        text = 'Klik: edit struktur tanah ini';
      } else if (tid === 'land-item') {
        text = 'Klik: pilih · Drag: geser · Shift + klik: pilih banyak · Delete: hapus';
      } else if (tid === 'land-gone') {
        text = 'Sudah dihapus. Klik: pulihkan';
      } else if (tid === 'plan-sloof-seg') {
        text = 'Klik: pilih sloof (Edit Sloof)';
      } else if (tid === 'plan-note') {
        text = 'Klik: edit catatan · Drag: geser catatan';
      } else if (tid === 'pipe-run-hit') {
        text = x ? 'Klik: hapus sisi pipa ini sampai pertigaan (T) terdekat' : 'Klik: atur pipa · Drag: geser sisi pipa · Tahan X + klik: hapus sampai T terdekat';
      } else if (tid === 'pipe-knot') {
        text = 'Drag: geser sudut pipa (knee)';
      } else if (tid === 'pipe-fix-hit') {
        text = 'Klik: atur alat · Drag: geser alat (alat dinding menempel ke dinding)';
      } else if (structTool === 'addBeamInduk' || structTool === 'addBeamAnak' || structTool === 'addRing') {
        text = sloofDraft ? 'Klik: titik akhir balok · Shift: kunci sudut · Klik kanan: batal' : 'Klik: titik awal balok · Shift + klik kanan: ganti mode tumpuan';
      } else if (tid === 'plan-room') {
        text = 'Klik: pilih ruangan · Shift + klik: pilih banyak (grup, elevasi) · Drag: geser ruangan';
      }
    }
    // Balok manual di bawah kursor (tanpa elemen khusus): tunjukkan cara edit.
    if (!text && !drag && e.pointerType === 'mouse' && !readOnly && !canvasMode && !structTool && beamEdit.list.length) {
      if (beamHitAt(toWorld(e.clientX, e.clientY), 0.15)) text = 'Klik: edit balok · Drag: geser balok (kedua ujung) · Drag titik ujung: ubah panjang/arah';
    }
    const box = canvasBoxRef.current?.getBoundingClientRect();
    if (!text || !box) {
      el.style.display = 'none';
      return;
    }
    el.textContent = text;
    el.style.display = 'block';
    el.style.left = `${toCssPx(e.clientX - box.left) + 16}px`;
    el.style.top = `${toCssPx(e.clientY - box.top) + 18}px`;
  };

  const startBeamTool = (t: 'addBeamInduk' | 'addBeamAnak' | 'delBeam') => {
    const same = structTool === t;
    setStructTool(same ? null : t);
    setSloofDraft(null);
    setStructHint('');
    setPlacingNote(false);
    const k = manualBeamKind(site, floor);
    if (!same && k && !beamView.includes(k) && !indukView) setBeamView([...beamView, k]);
  };

  /** Jari kedua dst. selama denah digeser: diabaikan, supaya denah tidak melompat mengikuti jarak antarjari. */
  const extraFinger = (e: React.PointerEvent) => e.pointerType === 'touch' && !e.isPrimary && drag?.kind === 'pan';

  const onMove = (e: React.PointerEvent) => {
    if (xHeldRef.current && !drag && e.pointerType === 'mouse') {
      const tid = (e.target as Element).closest?.('[data-testid]')?.getAttribute('data-testid');
      const next = tid === 'plan-vertex' || tid === 'inner-dot' || tid === 'pipe-pt' || tid === 'xw-dot' || tid === 'pipe-run-hit' ? 'del' : tid === 'xw-hit' || tid === 'pipe-filtered-hit' || edgeHitAt(e.clientX, e.clientY) ? 'add' : null;
      if (next !== xHover) setXHover(next);
    } else if (xHover) setXHover(null);
    updateDotTip(e);
    lastWorldRef.current = toWorld(e.clientX, e.clientY);
    if (railPick && railActive?.posts.length) setRailCursor(railPointAt(toWorld(e.clientX, e.clientY), e.shiftKey));
    else if (railCursor) setRailCursor(null);
    if (sloofDraft && (structTool === 'addWallAnak' || structTool === 'addWallGantung')) {
      const wp = toWorld(e.clientX, e.clientY);
      setBeamCursor({ q: e.shiftKey ? snapAngleStepEnd(sloofDraft, [wp.x, wp.y]) : snapWallBeam(wbHosts, [wp.x, wp.y]).p, deg: null });
    } else if (sloofDraft && (structTool === 'addBeamInduk' || structTool === 'addBeamAnak' || structTool === 'addRing')) {
      const wp = toWorld(e.clientX, e.clientY);
      if (e.shiftKey) {
        const r = beamAngleEnd(site, floor, sloofDraft, [wp.x, wp.y], newBeamFloor(structTool));
        setBeamCursor({ q: r.q, deg: r.deg });
      } else setBeamCursor({ q: [wp.x, wp.y], deg: null });
    } else if (beamCursor) setBeamCursor(null);
    if ((structTool === 'delBeam' || (beamEdit.list.length && !canvasMode && e.pointerType === 'mouse')) && !drag) {
      const hb = beamHitAt(toWorld(e.clientX, e.clientY), structTool === 'delBeam' ? 0.25 : 0.15);
      const id = hb ? hb.id : null;
      if (id !== hoverBeamId) setHoverBeamId(id);
    } else if (hoverBeamId) setHoverBeamId(null);
    const ph = pasteHold.current;
    if (ph && e.pointerId === ph.id && Math.hypot(e.clientX - ph.x, e.clientY - ph.y) > 8) {
      endPasteHold();
      if (pasteAt) setPasteAt(null); // objek yang terangkat jadi diseret
    }
    const hold = holdRef.current;
    if (hold && !hold.lifted && e.pointerId === hold.id && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) endHold(); // jari bergeser → tetap geser denah
    if (!drag) return;
    if (drag.kind === 'rotate') {
      const cur = pointerAngleFromCenter(e.clientX, e.clientY);
      setAngle(normDeg(drag.baseAngle + (cur - drag.startPointerAngle)));
      return;
    }
    if (drag.kind === 'pan') {
      if (extraFinger(e)) return;
      const box = canvasBoxRef.current?.getBoundingClientRect();
      if (!box) return;
      // Skala pixel ke meter di viewBox sebelum zoom & rotasi.
      const scaleFit = Math.min(box.width / vb.w, box.height / vb.h);
      const dxM = (e.clientX - drag.startX) / (scaleFit * zoom);
      const dyM = (e.clientY - drag.startY) / (scaleFit * zoom);
      const rad = (-angle * Math.PI) / 180;
      const wx = dxM * Math.cos(rad) - dyM * Math.sin(rad);
      const wy = dxM * Math.sin(rad) + dyM * Math.cos(rad);
      movePan({ x: drag.panX - wx, y: drag.panY - wy });
      return;
    }
    if (drag.kind === 'overlay') {
      const p = toWorld(e.clientX, e.clientY);
      setOverlay((o) => ({ ...o, dx: snapCm(drag.dx0 + p.x - drag.sx), dy: snapCm(drag.dy0 + p.y - drag.sy) }));
      return;
    }
    if (drag.kind === 'column') {
      const p = toWorld(e.clientX, e.clientY);
      const w0 = snapToWallOrOpen(site, floor, p.x, p.y, 0.8, d.pos);
      if (w0) {
        const cd = columnDims(structureOf(site), drag.col);
        const rot90 = Math.round(((Number(drag.col.rot) || 0) % 180 + 180) % 180) === 90;
        const w = alignOnWall(w0.x, w0.y, [drag.col.x, drag.col.y], { hx: (rot90 ? cd.l : cd.w) / 2, hy: (rot90 ? cd.w : cd.l) / 2 });
        setGuide(w.gx != null || w.gy != null ? { x: w.gx, y: w.gy } : null);
        setDrag({ ...drag, x: w.x, y: w.y, moved: drag.moved || Math.hypot(w.x - drag.x, w.y - drag.y) > 0.005 });
      }
      return;
    }
    if (drag.kind === 'stair') {
      const p = toWorld(e.clientX, e.clientY);
      const nx = snap(p.x - drag.dx);
      const ny = snap(p.y - drag.dy);
      setDrag({ ...drag, x: nx, y: ny, moved: drag.moved || Math.abs(nx - drag.x) > 0.02 || Math.abs(ny - drag.y) > 0.02 });
      return;
    }
    if (drag.kind === 'ext') {
      const p = toWorld(e.clientX, e.clientY);
      const nx = snapCm(Math.round((p.x - drag.dx) * 20) / 20);
      const ny = snapCm(Math.round((p.y - drag.dy) * 20) / 20);
      setDrag({ ...drag, x: nx, y: ny, moved: drag.moved || Math.abs(nx - drag.x) > 0.01 || Math.abs(ny - drag.y) > 0.01 });
      return;
    }
    if (drag.kind === 'rail') {
      const s5 = (v: number) => Math.round(v * 20) / 20;
      const { e: ed, from0, len0 } = drag;
      const dt = s5(edgeT(ed, toWorld(e.clientX, e.clientY)) - drag.t0);
      const end0 = from0 + len0;
      let from = from0;
      let len = len0;
      if (drag.mode === 'move') from = Math.max(0, Math.min(ed.L - len0, from0 + dt));
      else if (drag.mode === 'a') {
        from = Math.max(0, Math.min(end0 - 0.1, from0 + dt));
        len = end0 - from;
      } else len = Math.max(0.1, Math.min(ed.L - from0, len0 + dt));
      setDrag({ ...drag, from, len, moved: drag.moved || Math.abs(from - from0) > 0.01 || Math.abs(len - len0) > 0.01 });
      return;
    }
    if (drag.kind === 'pipePt') {
      // Revisi 17 Des: geser titik pipa — menempel ke titik sanitasi, Shift = kelipatan 45° dari titik tetangga.
      const p = toWorld(e.clientX, e.clientY);
      const pp = site.plumbing?.pipes.find((x) => x.id === drag.id);
      let q: Pt = [Math.round(p.x * 20) / 20, Math.round(p.y * 20) / 20];
      const sp = nearestSnap(plumbSnapPts(site, floor), [p.x, p.y]);
      if (sp) q = [sp[0], sp[1]];
      else if (e.shiftKey && pp) {
        const linked = pipeLinked(pp, drag.idx);
        const nb = pp.pts[linked[0] - 1] || pp.pts[linked[linked.length - 1] + 1];
        if (nb) q = snapPipe45(nb, [p.x, p.y]);
      }
      setDrag({ ...drag, x: q[0], y: q[1], moved: drag.moved || !pp || Math.hypot(q[0] - pp.pts[drag.idx][0], q[1] - pp.pts[drag.idx][1]) > 0.01 });
      return;
    }
    if (drag.kind === 'beamPt' || drag.kind === 'beamLine') {
      // QA 18 Des: dots balok — ujung menempel sesuai mode tumpuan balok itu; seret garis = geser kedua ujung.
      const p = toWorld(e.clientX, e.clientY);
      const b = beamEdit.list.find((x) => x.id === drag.id);
      if (!b) return;
      // Klik tanpa sengaja bergeser sedikit tidak memindahkan balok.
      if (drag.kind === 'beamLine' && !drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) < 0.08) return;
      const mode: 'SAME' | 'BELOW' | 'FREE' = b.attach === 'FREE' ? 'FREE' : b.attach === 'BELOW' && b.layer === 'BALOK' && lowerCols.length ? 'BELOW' : 'SAME';
      if (drag.kind === 'beamPt') {
        const other: Pt = drag.end === 1 ? [b.x2, b.y2] : [b.x1, b.y1];
        const q = e.shiftKey ? beamAngleEnd(site, floor, other, [p.x, p.y], b.floor).q : beamSnapAt([p.x, p.y], mode, b.id, b.floor);
        setDrag({ ...drag, x: q[0], y: q[1], moved: true });
        return;
      }
      let dx = Math.round((p.x - drag.sx) * 20) / 20;
      let dy = Math.round((p.y - drag.sy) * 20) / 20;
      for (const q of [[b.x1, b.y1], [b.x2, b.y2]] as Pt[]) {
        const c: Pt = [q[0] + (p.x - drag.sx), q[1] + (p.y - drag.sy)];
        const sq = beamSnapAt(c, mode, b.id);
        if (Math.hypot(sq[0] - c[0], sq[1] - c[1]) < 0.12 && (sq[0] * 20) % 1 !== 0) {
          dx = sq[0] - q[0];
          dy = sq[1] - q[1];
          break;
        }
      }
      setDrag({ ...drag, dx, dy, moved: drag.moved || Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01 });
      return;
    }
    if (drag.kind === 'roofPt') {
      const p = toWorld(e.clientX, e.clientY);
      const sn = snapRoofPt([p.x, p.y], roofSnapPts(site, d.pos, drag.lid), roofSnapSegs(site, d.pos, drag.lid));
      setGuide(sn.gx != null || sn.gy != null ? { x: sn.gx, y: sn.gy } : null);
      setDrag({ ...drag, x: sn.p[0], y: sn.p[1], hint: sn.hint, moved: true });
      return;
    }
    if (drag.kind === 'roofLine') {
      // Geser garis utuh; ujung terdekat menempel ke titik / garis atap lain.
      const p = toWorld(e.clientX, e.clientY);
      let dx = Math.round((p.x - drag.sx) * 20) / 20;
      let dy = Math.round((p.y - drag.sy) * 20) / 20;
      const rr = site.rooms.find((x) => x.id === drag.rid);
      const ln = rr ? (roofOf(site, rr)?.lines || []).find((l) => l.id === drag.lid) : undefined;
      if (ln) {
        const pts = roofSnapPts(site, d.pos, drag.lid);
        const segs = roofSnapSegs(site, d.pos, drag.lid);
        for (const [ex, ey] of [[ln.x1, ln.y1], [ln.x2, ln.y2]] as Pt[]) {
          const sn = snapRoofPt([ex + (p.x - drag.sx), ey + (p.y - drag.sy)], pts, segs);
          if (sn.hint && sn.hint !== 'Sejajar titik atap') {
            dx = sn.p[0] - ex;
            dy = sn.p[1] - ey;
            break;
          }
        }
      }
      setDrag({ ...drag, dx, dy, moved: drag.moved || Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01 });
      return;
    }
    if (drag.kind === 'voidMove') {
      // Revisi 15 Des: geser manhole / void utuh (grid 5 cm). Void kuda-kuda menempel rata kiri/tengah/kanan dak.
      const p = toWorld(e.clientX, e.clientY);
      let dx = Math.round((p.x - drag.sx) * 20) / 20;
      let dy = Math.round((p.y - drag.sy) * 20) / 20;
      const vr = site.rooms.find((x) => x.id === drag.id);
      const vv = vr?.voids?.find((v) => v.id === drag.vid);
      const vrc = d.pos.get(drag.id);
      if (vv?.kind === 'KUDA' && vrc) {
        const b = voidBox(vv);
        const T = 0.12;
        const nx = b.x + dx;
        const ny = b.y + dy;
        if (Math.abs(nx) < T) dx = -b.x;
        else if (Math.abs(vrc.w - nx - b.w) < T) dx = vrc.w - b.w - b.x;
        else if (Math.abs(nx + b.w / 2 - vrc.w / 2) < T) dx = (vrc.w - b.w) / 2 - b.x;
        if (Math.abs(ny) < T) dy = -b.y;
        else if (Math.abs(vrc.h - ny - b.l) < T) dy = vrc.h - b.l - b.y;
        else if (Math.abs(ny + b.l / 2 - vrc.h / 2) < T) dy = (vrc.h - b.l) / 2 - b.y;
      }
      setDrag({ ...drag, dx, dy, moved: drag.moved || Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01 });
      return;
    }
    if (drag.kind === 'innerDot') {
      const p = toWorld(e.clientX, e.clientY);
      let nx = snapCm(p.x);
      let ny = snapCm(p.y);
      // Notulen 02 (A.1): titik dak menempel sudut 45° / 90° / 135° / 180° / 270° terhadap titik tetangga.
      const room = site.rooms.find((r) => r.id === drag.id);
      const rc = d.pos.get(drag.id);
      if (room && rc && !drag.vid) {
        // 27 Des: sudut ruangan (sendiri lalu tetangga) paling dulu, supaya dak pas di ujung ruangan.
        let best = 0.25 * Math.max(1, fontDot / 100);
        let at: Pt | null = null;
        for (const o of [room, ...rooms.filter((x) => x.id !== room.id)]) {
          const orc = d.pos.get(o.id);
          if (!orc || o.view_hidden) continue;
          for (const q of roomPolyOf(o, orc)) {
            const dd = Math.hypot(q[0] - p.x, q[1] - p.y);
            if (dd < best - 1e-3) [best, at] = [dd, q];
          }
        }
        if (at) return setDrag({ ...drag, x: at[0], y: at[1], moved: true, corner: true });
        const pts = innerSlabWorld(room, rc).map((q) => [q.x, q.y] as Pt);
        const n = pts.length;
        const sn = snapAngle45([nx, ny], [pts[(drag.idx + n - 1) % n], pts[(drag.idx + 1) % n]]);
        nx = sn[0];
        ny = sn[1];
      }
      setDrag({ ...drag, x: nx, y: ny, moved: true, corner: false });
      return;
    }
    if (drag.kind === 'vertex') {
      const p = toWorld(e.clientX, e.clientY);
      // Revisi 15 Des: dots dak rooftop hanya menempel ke kolom lantai di bawahnya.
      const vr = site.rooms.find((r) => r.id === drag.id);
      const roofDots = !!vr && isRooftopRoom(site, vr) && lowerCols.length > 0;
      const targets: Pt[] = roofDots ? lowerCols.map((c) => [c.x, c.y] as Pt) : [...otherVerts(drag.id), ...alignPts];
      let sn = snapVertex([p.x, p.y], drag.idx, drag.world, targets);
      if (roofDots) {
        // Radius tangkap lebih besar (0,4 m) ke as kolom lantai bawah.
        let bc: Pt | null = null;
        let bd = 0.4;
        for (const q of targets) {
          const dd = Math.hypot(q[0] - p.x, q[1] - p.y);
          if (dd < bd) {
            bd = dd;
            bc = q;
          }
        }
        if (bc) sn = { p: [bc[0], bc[1]], hint: 'As kolom lantai bawah', gx: bc[0], gy: bc[1] };
      } else if (plots2d.length) {
        const n = drag.world.length;
        const q = snapDotToPlots([p.x, p.y], [drag.world[(drag.idx + n - 1) % n], drag.world[(drag.idx + 1) % n]], plots2d);
        // Sudut ruangan atau kolom yang lebih dekat tetap didahulukan.
        const far = (t: Pt) => Math.hypot(t[0] - p.x, t[1] - p.y);
        if (q && (sn.hint !== 'Titik sudut ruangan lain' || far(q) < far(sn.p))) sn = { p: q, hint: 'Menempel batas tanah' };
      }
      setGuide(sn.gx != null || sn.gy != null ? { x: sn.gx, y: sn.gy } : null);
      const world = drag.world.map((q, i) => (i === drag.idx ? sn.p : q));
      setDrag({ ...drag, world, hint: roofDots && sn.hint === 'Titik sudut ruangan lain' ? 'As kolom lantai bawah' : sn.hint, moved: true });
      return;
    }
    if (drag.kind === 'opening') {
      const p = toWorld(e.clientX, e.clientY);
      const coord = lineParam(drag.op.o, drag.op.c, p.x, p.y, drag.op.ang ?? (drag.op.o === 'V' ? 90 : 0)).t;
      const w = drag.op.b - drag.op.a;
      const wallLen = drag.op.wall_b - drag.op.wall_a;
      const raw = coord - drag.grabDelta - drag.op.wall_a;
      const snapped = Math.round(raw / stepM) * stepM;
      // Jendela segrup bergeser bersama: batasnya tepi deretan, bukan tepi jendela yang dipegang.
      const mates = windowGroupOf(d.openings, drag.op);
      const lo = mates.length ? drag.op.a - Math.min(...mates.map((o) => o.a)) : 0;
      const hi = mates.length ? wallLen - (Math.max(...mates.map((o) => o.b)) - drag.op.a) : Math.max(0, wallLen - w);
      let curOffset = Math.max(lo, Math.min(Math.max(lo, hi), Math.round(snapped * 1000) / 1000));
      // T6c: pusat bukaan sejajar dengan kolom (lantai ini / proyeksi lantai bawah) → snap magnetik + garis bantu.
      let g: { x?: number; y?: number } | null = null;
      if (drag.op.o === 'H' || drag.op.o === 'V') {
        let bd = 0.08;
        for (const c of alignPts) {
          const cv = drag.op.o === 'H' ? c[0] : c[1];
          const center = drag.op.wall_a + curOffset + w / 2;
          if (Math.abs(cv - center) < bd) {
            const off = cv - w / 2 - drag.op.wall_a;
            if (off >= lo && off <= Math.max(lo, hi)) {
              bd = Math.abs(cv - center);
              curOffset = Math.round(off * 1000) / 1000;
              g = drag.op.o === 'H' ? { x: cv } : { y: cv };
            }
          }
        }
      }
      setGuide(g);
      const moved = drag.moved || Math.abs(curOffset - (drag.op.a - drag.op.wall_a)) > 0.005;
      setDrag({ ...drag, curOffset, moved });
      return;
    }
    if (drag.kind === 'note') {
      const p = toWorld(e.clientX, e.clientY);
      const nx = snap(p.x - drag.dx);
      const ny = snap(p.y - drag.dy);
      const moved = drag.moved || Math.abs(nx - drag.x) > 0.02 || Math.abs(ny - drag.y) > 0.02;
      setDrag({ ...drag, x: nx, y: ny, moved });
      return;
    }
    if (drag.kind === 'group') {
      const p = toWorld(e.clientX, e.clientY);
      const [dx, dy] = [p.x - drag.sx, p.y - drag.sy];
      if (Math.hypot(dx, dy) < 0.05 && !drag.d[0] && !drag.d[1]) return;
      setDrag({ ...drag, d: snapGroup(site, floor, drag.mine, drag.rest, dx, dy) });
      return;
    }
    const p = toWorld(e.clientX, e.clientY);
    const raw = { ...drag.rc, x: snap(p.x - drag.dx), y: snap(p.y - drag.dy) };
    const movingRoom = rooms.find((r) => r.id === drag.id);
    // 26 Des: sisi tanah ikut jadi tempat menempel, tanpa melepas ruangan dari tetangga yang sudah ditempelinya.
    const toLand = (room: RabRoom, from: Rect, rc: Rect): Rect => {
      if (!plots2d.length) return rc;
      // Sisi tanah yang lebih dekat daripada tepi ruangan lain didahulukan.
      const near = stickToPlots(roomPolyOf(room, from), plots2d);
      if (near && near.d < Math.hypot(rc.x - from.x, rc.y - from.y) - 1e-6) return { ...from, x: Math.round((from.x + near.dx) * 1000) / 1000, y: Math.round((from.y + near.dy) * 1000) / 1000 };
      const s = stickToPlots(roomPolyOf(room, rc), plots2d);
      if (!s || (Math.abs(rc.x - from.x) > 1e-6 && Math.abs(s.dx) > 1e-3) || (Math.abs(rc.y - from.y) > 1e-6 && Math.abs(s.dy) > 1e-3)) return rc;
      return { ...rc, x: Math.round((rc.x + s.dx) * 1000) / 1000, y: Math.round((rc.y + s.dy) * 1000) / 1000 };
    };
    if (movingRoom && isFreeRoom(movingRoom)) {
      // Tahap 3: ruangan diputar / bersisi miring menempel lewat titik sudutnya.
      const [sx, sy] = stickFree(roomPolyOf(movingRoom, raw), otherVerts(drag.id));
      setDrag({ ...drag, rc: toLand(movingRoom, raw, { ...raw, x: Math.round((raw.x + sx) * 1000) / 1000, y: Math.round((raw.y + sy) * 1000) / 1000 }) });
      return;
    }
    const others = rooms
      .filter((r) => r.id !== drag.id)
      .map((r) => d.pos.get(r.id)!)
      .filter(Boolean);
    setDrag({ ...drag, rc: movingRoom ? toLand(movingRoom, raw, stick(raw, others)) : stick(raw, others) });
  };

  const onUp = (e?: React.PointerEvent) => {
    if (e && extraFinger(e)) return;
    if (!replayRef.current) endPasteHold();
    const hold = holdRef.current;
    if (hold && e && e.pointerId === hold.id && !replayRef.current) {
      endHold();
      if (!hold.lifted) {
        // Tap singkat di objek: putar ulang sebagai tap (pilih objek / buka panel).
        setDrag(null);
        replayPointer('pointerdown', hold);
        window.setTimeout(() => replayPointer('pointerup', hold), 30);
        return;
      }
    }
    setGuide(null);
    const tap = touchTapRef.current;
    touchTapRef.current = null;
    if (tap && e && Date.now() - tap.t < 450 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 12) setSidebarOpen(true);
    if (!drag) return;
    if (drag.kind === 'group') {
      const [dx, dy] = drag.d;
      if (!drag.tap) onChange(moveGroup(site, drag.id, dx, dy));
      else if (dx || dy) pickView && commitPick(moveGroup(pickView.site, PICK_ID, dx, dy));
      else {
        const ids = groupOfRoom(site, drag.tap)?.room_ids ?? [drag.tap];
        if (groupPick) setMultiRoomIds(multiRoomIds.filter((x) => !ids.includes(x)));
        else {
          const g = groupOfRoom(site, drag.tap);
          selectGroup(g?.id ?? null);
          if (!g) setSelectedRoomId(drag.tap);
        }
      }
    } else if (drag.kind === 'room') {
      dropRoom(drag.id, drag.rc);
    } else if (drag.kind === 'column') {
      if (drag.moved) {
        onChange(moveAttachedToColumn(patchColumn(site, floor, drag.col, { x: drag.x, y: drag.y }), floor, [drag.col.x, drag.col.y], [drag.x, drag.y]));
        setSelectedCol([drag.x, drag.y]);
      }
    } else if (drag.kind === 'stair') {
      if (drag.moved) onChange({ ...site, stairs: (site.stairs || []).map((x) => (x.id === drag.id ? { ...x, x: drag.x, y: drag.y } : x)) });
    } else if (drag.kind === 'ext') {
      if (drag.moved) {
        const pos = { x: drag.x, y: drag.y };
        if (drag.what === 'area') onChange({ ...site, areas: (site.areas || []).map((a) => (a.id === drag.id ? { ...a, ...pos } : a)) });
        else if (drag.what === 'wall') onChange({ ...site, walls: (site.walls || []).map((w) => (w.id === drag.id ? { ...w, ...pos } : w)) });
        else if (drag.what === 'furn') onChange({ ...site, furniture: (site.furniture || []).map((o) => (o.id === drag.id ? snapFixture(site, { ...o, ...pos }, d.pos) : o)) });
        else onChange({ ...site, objects: (site.objects || []).map((o) => (o.id === drag.id ? { ...o, ...pos } : o)) });
      }
    } else if (drag.kind === 'rail') {
      if (drag.moved) {
        const { ref } = drag.e;
        const r2v = (v: number) => Math.round(v * 100) / 100;
        const from = r2v(drag.from);
        const full = drag.from + drag.len > drag.e.L - 0.005;
        onChange({ ...site, rooms: site.rooms.map((r) => { const f0 = r.id === ref.room_id ? getFinish(r, ref) : undefined; return f0 ? setFinish(r, ref, { ...f0, from: from > 0 ? from : undefined, len: full ? undefined : r2v(drag.len) }) : r; }) });
      }
    } else if (drag.kind === 'pipePt') {
      const pl = site.plumbing;
      if (drag.moved && pl) onChange({ ...site, plumbing: { ...pl, pipes: pl.pipes.map((x) => (x.id === drag.id ? pipeMovePt(x, drag.idx, drag.x, drag.y) : x)) } });
    } else if (drag.kind === 'beamPt' || drag.kind === 'beamLine') {
      const r3v = (v: number) => Math.round(v * 1000) / 1000;
      const b = beamEdit.list.find((x) => x.id === drag.id);
      if (drag.moved && b) {
        // Balok asli sistem yang digeser otomatis jadi balok sendiri (bisa dikembalikan ke asli).
        const res = patchEditBeam(
          site,
          b,
          drag.kind === 'beamLine'
            ? { x1: r3v(b.x1 + drag.dx), y1: r3v(b.y1 + drag.dy), x2: r3v(b.x2 + drag.dx), y2: r3v(b.y2 + drag.dy) }
            : drag.end === 1
              ? { x1: r3v(drag.x), y1: r3v(drag.y) }
              : { x2: r3v(drag.x), y2: r3v(drag.y) }
        );
        onChange(res.site);
        setSelectedBeamId(res.id);
      }
    } else if (drag.kind === 'roofPt') {
      if (drag.moved) onChange(patchRoofLine(site, drag.rid, drag.lid, (l) => (drag.end === 1 ? { ...l, x1: drag.x, y1: drag.y } : { ...l, x2: drag.x, y2: drag.y })));
      setGuide(null);
    } else if (drag.kind === 'roofLine') {
      const r3v = (v: number) => Math.round(v * 1000) / 1000;
      if (drag.moved) onChange(patchRoofLine(site, drag.rid, drag.lid, (l) => ({ ...l, x1: r3v(l.x1 + drag.dx), y1: r3v(l.y1 + drag.dy), x2: r3v(l.x2 + drag.dx), y2: r3v(l.y2 + drag.dy) })));
    } else if (drag.kind === 'voidMove' && drag.moved && kudaVoid(site.rooms.find((x) => x.id === drag.id))?.id === drag.vid) {
      onChange(moveKuda(site, drag.id, drag.dx, drag.dy));
    } else if (drag.kind === 'voidMove') {
      if (drag.moved) {
        const r3v = (v: number) => Math.round(v * 1000) / 1000;
        onChange({
          ...site,
          rooms: site.rooms.map((r) =>
            r.id === drag.id ? { ...r, voids: (r.voids || []).map((v) => (v.id === drag.vid ? { ...v, pts: v.pts.map((q) => ({ ...q, x: r3v(q.x + drag.dx), y: r3v(q.y + drag.dy) })) } : v)) } : r,
          ),
        });
      }
    } else if (drag.kind === 'innerDot') {
      const rc = d.pos.get(drag.id);
      if (drag.moved && rc) {
        onChange({
          ...site,
          rooms: site.rooms.map((r) =>
            r.id === drag.id && drag.vid && r.voids
              ? { ...r, voids: r.voids.map((v) => (v.id === drag.vid ? { ...v, pts: v.pts.map((q, i) => (i === drag.idx ? { ...q, x: Math.round((drag.x - rc.x) * 1000) / 1000, y: Math.round((drag.y - rc.y) * 1000) / 1000 } : q)) } : v)) }
              : r.id === drag.id && !drag.vid
              ? { ...r, inner_slab_polygon: dakDots(r, rc).map((q, i) => (i === drag.idx ? { ...q, x: Math.round((drag.x - rc.x) * 1000) / 1000, y: Math.round((drag.y - rc.y) * 1000) / 1000 } : q)) }
              : r,
          ),
        });
      }
    } else if (drag.kind === 'vertex') {
      if (drag.moved) commitWorldPoly(drag.id, drag.world, true);
    } else if (drag.kind === 'opening') {
      if (drag.moved) {
        // Offset disimpan relatif dari titik awal sisi; sisi ruangan diputar bisa berawal di ujung b (Tahap 3).
        const w = drag.op.b - drag.op.a;
        const wallLen = drag.op.wall_b - drag.op.wall_a;
        const off = drag.op.rev ? Math.max(0, Math.round((wallLen - w - drag.curOffset) * 1000) / 1000) : drag.curOffset;
        onChange(patchOpeningPlacement(site, drag.op.room_id, drag.op.opening_idx, drag.op.unit_idx, { offset: off }));
      }
    } else if (drag.kind === 'note') {
      const orig = notes.find((n) => n.id === drag.id);
      if (drag.moved && orig) {
        onChange({
          ...site,
          notes: (site.notes || []).map((n) => (n.id === drag.id ? { ...n, x: drag.x, y: drag.y } : n)),
        });
      } else if (orig) {
        setEditingNote(orig);
        setNoteText(orig.text);
      }
    }
    setDrag(null);
  };

  const saveNoteText = () => {
    if (!editingNote) return;
    const text = noteText.trim();
    if (!text) {
      onChange({ ...site, notes: (site.notes || []).filter((n) => n.id !== editingNote.id) });
    } else {
      onChange({ ...site, notes: (site.notes || []).map((n) => (n.id === editingNote.id ? { ...n, text } : n)) });
    }
    setEditingNote(null);
  };

  const deleteNote = (id: string) => {
    onChange({ ...site, notes: (site.notes || []).filter((n) => n.id !== id) });
    setEditingNote(null);
  };

  const commitAngleDraft = () => {
    const val = Number(angleDraft.replace(',', '.'));
    if (!Number.isFinite(val)) {
      setAngleDraft(String(Math.round(angle * 10) / 10));
      return;
    }
    setAngle(normDeg(val));
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setAngle(0);
  };

  const relayout = () =>
    onChange({ ...site, rooms: site.rooms.map((r) => (floorKey(r) === floor ? { ...r, x: undefined, y: undefined } : r)) });

  const floorContacts = cs.filter((c) => rooms.some((r) => r.id === c.a));

  // Mode 3D: tombol 2D / 3D dan tab lantai (+ Seluruh Rumah saat 3D).
  const pickCanvas = [
    { id: '2D', label: '2D', testId: 'dwg-view-2d', on: canvasView === '2D', run: () => setCanvasView('2D') },
    { id: '3D', label: '3D', testId: 'dwg-view-3d', on: view3d, run: () => setCanvasView('3D') },
    { id: 'TAMPAK', label: 'Tampak', testId: 'dwg-view-elev', on: canvasView === 'TAMPAK', run: () => setCanvasView('TAMPAK') },
  ];
  // 26 Des: nama lantai di tombol = nama di Kelola Lantai.
  const floorLabel = (f: number) => floorName(site, f);
  const pickGround = () => {
    setLevel3d('GROUND');
    if (!view3d && floor !== lowestFloor) onFloorChange(lowestFloor);
  };
  // Layar sempit: lantai dipilih lewat satu tombol berisi daftar, supaya semua lantai terlihat tanpa menggeser bar.
  const pickLevel = [
    { id: 'GROUND', label: 'Ground', testId: 'dwg3d-ground', title: view3d ? 'Di bawah ±0,00: cakar ayam, kolom tanam, sloof, pemipaan & sanitasi' : 'Di bawah ±0,00: septictank, resapan, bak kontrol & pipa', on: level3d === 'GROUND', run: pickGround },
    ...floors.map((f) => ({
      id: String(f),
      label: floorLabel(f),
      testId: `dwg-floor-${f}`,
      title: undefined,
      on: f === floor && level3d !== 'GROUND' && !(view3d && level3d === 'ALL'),
      run: () => {
        onFloorChange(f);
        setLevel3d('FLOOR');
      },
    })),
    ...(view3d && floors.length > 1 ? [{ id: 'ALL', label: 'Seluruh Rumah', testId: 'dwg3d-full-house', title: 'Tampilkan semua lantai sekaligus', on: level3d === 'ALL', run: () => setLevel3d('ALL') }] : []),
  ];
  const view2d3d = (small: boolean) => (
    <div className={PILL_BOX} role="group" aria-label="Mode kanvas">
      {(['2D', '3D', 'TAMPAK'] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={canvasView === v}
          onClick={() => setCanvasView(v)}
          className={pillCls(canvasView === v, small ? 'px-2' : 'px-2.5')}
          title={v === '3D' ? 'Tampilan 3D (Wireframe / Hidden Line, jelajah bebas dengan WASD)' : v === '2D' ? 'Denah 2D' : 'Tampak & potongan yang bisa diedit langsung'}
          data-testid={v === '3D' ? 'dwg-view-3d' : v === '2D' ? 'dwg-view-2d' : 'dwg-view-elev'}
        >
          {canvasView === v && <PillDot />}
          {pillIcon(v)}
          {v === 'TAMPAK' ? 'Tampak' : v}
        </button>
      ))}
    </div>
  );
  const floorTabs = () =>
    floors.length > 0 &&
    !elevView && (
      <div className={PILL_BOX} role="tablist" aria-label="Lantai DWG">
        {pickLevel.map((q) => (
          <button
            key={q.id}
            type="button"
            role="tab"
            aria-selected={q.on}
            onClick={q.run}
            title={q.title}
            className={pillCls(q.on, 'px-2.5')}
            data-testid={q.testId}
          >
            {q.on && <PillDot />}
            {pillIcon(q.id)}
            {q.label}
          </button>
        ))}
      </div>
    );
  /** Klik lantai ruangan di 3D: pilih ruangan lalu buka Edit Ruangan (sidebar; HP = halaman penuh). */
  // Revisi 3D 17 Des: filter Tampilan 2D yang ikut berlaku di 3D.
  const show3 = useMemo(
    () => ({
      kolom: extraShow.includes('KOLOM'),
      cakar: extraShow.includes('CAKAR'),
      sloof: beamView.includes('SLOOF'),
      balok: beamView.includes('BALOK') || extraShow.includes('INDUK'),
      ring: beamView.includes('RING'),
      noStair: viewRoom,
      noStruct: structHidden,
      // Revisi 20 Des: filter Balok Gantung, Plint & Peil juga berlaku di 3D.
      gantung: extraShow.includes('GANTUNG'),
      plint: extraShow.includes('PLINT'),
      peil: !extraShow.includes('NO_PEIL'),
      listrik: extraShow.includes('LISTRIK'),
      pipa: netOn,
      pipaLuar: true,
      besi: extraShow.includes('BESI'),
      hideFurn: hideGrp.furn,
      hideElec: hideGrp.elec,
      hidePipe: hideGrp.pipe,
    }),
    [extraShow, beamView, viewRoom, netOn, hideGrp, structHidden]
  );
  /** Revisi 3D 17 Des: klik kusen/daun di 3D → pilih bukaan itu & buka Edit Pintu/Jendela (inspektor bukaan). */
  const pickLater = useRef<[string, number, V3?] | null>(null);
  const pickOp3d = (key: string, f: number, multi = false, at?: V3) => {
    if (editLock) return;
    // Benda di lantai lain: ganti lantai membatalkan pilihan, jadi dipilih sesudah lantainya berganti.
    if (f !== floor && f > -90 && /^(roster|ks|arch|bath|mezz|stair|land|lisp|lamp|elec|net|fix|acol):/.test(key)) {
      pickLater.current = [key, f, at];
      onFloorChange(f);
      return;
    }
    // Revisi 22 Des #2: tahan furnitur di 3D → pengaturannya di tab Finishing.
    if (key.startsWith('furn:')) {
      if (f !== floor) onFloorChange(f);
      clearSelection();
      setSidebarTab('finish');
      setFinishSel(`F|${key.slice(5)}`);
      setSidebarOpen(true);
      return;
    }
    if (key.startsWith('cab:')) {
      const k = key.slice(4);
      clearSelection();
      setCabPick({ keys: [k], sel: k });
      return;
    }
    if (key.startsWith('struct:')) {
      const k = key.slice(7);
      clearSelection();
      setRebarPick({ keys: [k], sel: k, d3: true });
      return;
    }
    if (key.startsWith('net:') || key.startsWith('fix:')) {
      if (lockOn && !mep3d && !extraShow.includes('PIPA')) return;
      if (key.startsWith('net:')) {
        if (xHeldRef.current && /^net:[RM]\|/.test(key)) removePipe(key.slice(4), at ?? null);
        else pickPipe(key.slice(4), multi, at ?? null);
        return;
      }
      clearSelection();
      {
        setPipeFixSel(key.slice(4));
        if (key.startsWith('fix:F|')) setFinishSel(key.slice(4));
      }
      return;
    }
    if (key.startsWith('acol:')) {
      if (lockOn && !extraShow.includes('KOLOM')) return;
      clearSelection();
      setAcolSel(key.slice(5));
      return;
    }
    if (key.startsWith('roster:')) {
      if (lockOn) return;
      if (f !== floor) onFloorChange(f);
      clearSelection();
      setRosterSel(key.slice(7));
      return;
    }
    if (key.startsWith('ks:')) {
      if (lockOn) return;
      if (f !== floor) onFloorChange(f);
      clearSelection();
      setCgSel(key.slice(3));
      return;
    }
    if (key.startsWith('tank:')) {
      const q = tankById(site, key.slice(5));
      if (!q || (lockOn && !mep3d)) return;
      if (q.floor !== floor) {
        pickLater.current = [key, q.floor];
        onFloorChange(q.floor);
        return;
      }
      clearSelection();
      setPipeFixSel(`P|${q.id}`);
      setSidebarTab('pipe');
      return;
    }
    if (key.startsWith('land:')) {
      if (lockOn) return;
      clearSelection();
      setLandSel(key.slice(5));
      setSidebarTab('land');
      return;
    }
    if (key.startsWith('stair:')) {
      if (lockOn) return;
      clearSelection();
      setSelectedStairId(key.slice(6));
      setSidebarTab('stairs');
      return;
    }
    if (key.startsWith('mezz:')) {
      if (lockOn) return;
      clearSelection();
      setMezzSel(key.slice(5));
      setSidebarTab('stairs');
      return;
    }
    if (key.startsWith('bath:')) {
      if (lockOn) return;
      if (f !== floor) onFloorChange(f);
      clearSelection();
      setBathSel(key.slice(5));
      return;
    }
    if (key.startsWith('arch:')) {
      if (lockOn) return;
      if (f !== floor) onFloorChange(f);
      clearSelection();
      setArchSel(key.slice(5));
      return;
    }
    if (key.startsWith('cant:')) {
      if (lockOn) return;
      if (f !== floor) onFloorChange(f);
      clearSelection();
      setSelectedOpKey(key.slice(5));
      return;
    }
    if (key.startsWith('lisp:')) {
      if (lockOn) return;
      if (f !== floor) onFloorChange(f);
      clearSelection();
      setLispSel(key.slice(5));
      return;
    }
    const el = /^(lamp|elec):(.+)$/.exec(key);
    if (el) {
      if (lockOn && !mep3d && !extraShow.includes('LISTRIK')) return;
      if (f !== floor) onFloorChange(f);
      clearSelection();
      if (el[1] === 'lamp') setLampSel(el[2]);
      else setElecSel(el[2]);
      return;
    }
    if (lockOn && !extraShow.includes('GANTUNG')) return;
    const win = (multi || opMulti) && f === floor && !readOnly ? d.openings.find((o) => opKey(o) === key) : undefined;
    if (win?.type.kind === 'JENDELA' && win.opening_idx >= 0) {
      setSelectedRoomId(null);
      toggleOp(win);
      return;
    }
    if (f !== floor) onFloorChange(f);
    setSelectedRoomId(null);
    setSelectedStairId(null);
    setMezzSel(null);
    setSelectedOpKey(key);
  };
  useEffect(() => {
    const p = pickLater.current;
    pickLater.current = null;
    if (p && p[1] === floor) pickOp3d(p[0], p[1], false, p[2]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floor]);
  const opNoun = (o: PlacedOpening) => (o.type.kind === 'PAGAR' ? 'pagar' : o.type.kind === 'JENDELA' ? 'jendela' : isGarage(o.type) ? 'pintu garasi' : 'pintu');
  /** Hapus bukaan terpilih; tipenya tetap ada di Bukaan & Pagar, dan Undo mengembalikannya. */
  const deleteOps = (ops: PlacedOpening[]) => {
    if (readOnly || editLock) return;
    onChange(removeOpenings(site, ops));
    setSelectedOpKey(null);
    setMultiOps([]);
    setOpMulti(false);
    setWallCycleMsg(ops.length > 1 ? `${ops.length} jendela dihapus. Undo untuk mengembalikan` : `${ops[0].type.code} dihapus. Undo untuk mengembalikan`);
  };
  const pick3d = (id: string | null) => {
    if (editLock) return;
    setSelectedStairId(null);
    setMezzSel(null);
    if (!id) {
      setSelectedRoomId(null);
      setSelectedOpKey(null);
      return;
    }
    setSelectedOpKey(null);
    const r = site.rooms.find((x) => x.id === id);
    if (!r) return;
    if (floorKey(r) !== floor) onFloorChange(floorKey(r));
    // Revisi 20 Des: klik ruangan di 3D hanya memilih; Edit Ruangan lewat tombol di kartu kecil 3D (edit3d).
    setSelectedRoomId(id);
  };
  /** Tombol Edit di kartu kecil 3D: buka tab Tangga dan gulir ke tangga / trap / mezzanine yang terpilih. */
  const editStep3d = (key: string) => {
    if (key.startsWith('furn:')) return pickOp3d(key, site.furniture?.find((x) => x.id === key.slice(5))?.floor ?? 1);
    const stair = key.startsWith('stair:');
    if (stair) setSelectedStairId(key.slice(6));
    else setMezzSel(key.slice(5));
    setSidebarTab('stairs');
    setSidebarOpen(true);
    window.setTimeout(() => flashEl(document.querySelector(`[data-testid="${stair ? 'stair-head' : 'mezz-open'}"][aria-expanded="true"]`)), 150);
  };
  const edit3d = (id: string) => {
    const r = site.rooms.find((x) => x.id === id);
    if (!r) return;
    setSelectedRoomId(id);
    if (mobile) {
      setRoomPage(id);
      return;
    }
    setSidebarTab('rooms');
    setAreaSub(r.area ? 'area' : 'ruangan');
    setSidebarOpen(true);
  };

  /** Kotak Tambah Ruangan dilepas: jadi ruangan (dinding sharing otomatis Dempet Ruang), lalu Edit Ruangan terbuka. */
  const finishRoomDraw = (id: string, b: RoomBox) => {
    onChange(autoMergeSides(addDrawnRoom(materialize(site), floor, id, b), [id]));
    setStructTool(null);
    setStructHint('');
    clearSelection();
    setSelectedRoomId(id);
    if (mobile) return setRoomPage(id);
    setSidebarTab('rooms');
    setAreaSub('ruangan');
    setSidebarOpen(true);
  };

  /** Potong Garis diterapkan; alat ditutup dan hasilnya disebut singkat. */
  const finishCut = () => {
    const r = cut.run();
    if (!r) return;
    onChange(r.site);
    setStructTool(null);
    clearSelection();
    setWallCycleMsg(`Terpotong. ${r.dropped ? `${r.dropped} bagian dibuang` : 'Semua bagian disimpan'}${r.lost ? `, ${r.lost} bukaan ikut terhapus` : ''}.`);
  };
  /** Mulai Potong Garis, bila perlu langsung mengikuti batas satu bidang tanah. */
  const startCut = (plotId?: string) => {
    if (canvasView !== '2D') setCanvasView('2D');
    clearSelection();
    setPlacingNote(false);
    setStructHint('');
    setStructTool('cut');
    cut.setSrc(plotId ? { k: 'PLOT', id: plotId } : null);
    if (mobile) setSidebarOpen(false);
  };

  /** Edit Struktur Tanah: dari kartu Luas Tanah, atau klik strukturnya saat filter struktur menyala. */
  const startLandEdit = (plotId: string, part?: LandPart, key?: string) => {
    openRuler(false);
    if (canvasView !== '2D') setCanvasView('2D');
    clearSelection();
    setPlacingNote(false);
    setStructHint('');
    setStructTool('landEdit');
    landEdit.open(plotId, part, key);
    if (!key && floor !== lowestFloor) onFloorChange(lowestFloor);
    // Komputer: panelnya menggantikan kartu Luas Tanah di samping, jadi denah tidak tertutup.
    if (!mobile) setSidebarTab('plot');
    setSidebarOpen(!mobile);
  };
  function closeLandEdit() {
    setStructTool(null);
    if (landEdit.plot) setPlotSel(landEdit.plot.id);
  }

  // Batch 8: fitur Edit Struktur dipakai bersama oleh top bar 2 (layar kecil) dan bar bawah (monitor 1920 px ke atas).
  const structProps: StructMenuProps = {
    lowest: floors[0] === floor,
    filters: beamFiltersFor(site, floor),
    beamView,
    extraShow,
    tool: dotTool ? 'dots' : structTool,
    beamAttach: site.beam_attach,
    onBeamAttach: (v) => onChange({ ...site, beam_attach: v === 'SAME' ? undefined : v }),
    onTool: (t0) => {
      // Update 22 Des: Edit / Hapus sloof = nyalakan filternya, lalu klik sloof (asli maupun tambahan) di denah.
      const t = t0 === 'sloof' ? null : t0;
      if (t === 'cut') return startCut();
      if (t === 'dots') {
        if (canvasView !== '2D') setCanvasView('2D');
        setStructTool(null);
        setMultiRoomIds([]);
        setPlacingNote(false);
        setStructHint('');
        setDotTool(!dotTool);
        setDotRefs([]);
        if (mobile) setSidebarOpen(false);
        return;
      }
      if (t0 === 'sloof') {
        setStructTool(null);
        setSloofDraft(null);
        setPlacingNote(false);
        if (!showStruct) onShowStructChange(true);
        if (!beamView.includes('SLOOF')) setBeamView([...beamView, 'SLOOF']);
        setStructHint('Klik sloof di denah untuk mengubah, menggeser, atau menghapus.');
        return;
      }
      setStructTool(t);
      setSloofDraft(null);
      setStructHint(t ? ({ addRoom: 'Klik di denah, tarik sampai seukuran ruangan, lalu lepas', addKP: 'Klik di dinding untuk menambah kolom', addSloof: 'Klik 2 titik untuk sloof baru', addBeamInduk: 'Klik 2 titik balok induk (tahan Shift = kunci sudut 0/45/90/135°)', addBeamAnak: 'Klik 2 titik balok anak (tahan Shift = kunci sudut)', addRing: 'Klik 2 titik ring balok (tahan Shift = kunci sudut)', addWallAnak: 'Klik 2 titik balok anak, minimal satu di dalam dinding', addWallGantung: 'Klik 2 titik balok gantung, minimal satu di dalam dinding', delBeam: 'Klik balok untuk menghapus', lisplang: 'Klik tepi dak untuk memasang lisplang, atau seret bentuknya dari panel' } as Record<string, string>)[t] || '' : '');
      setPlacingNote(false);
      if (t && t !== 'addRoom' && !showStruct) onShowStructChange(true);
      if (t === 'addRoom') clearSelection();
      if ((t === 'addWallAnak' || t === 'addWallGantung') && !extraShow.includes('GANTUNG')) setExtraShow([...extraShow, 'GANTUNG']);
      if (t === 'addSloof' && !beamView.includes('SLOOF')) setBeamView([...beamView, 'SLOOF']);
      if (t === 'addRing' && !beamView.includes('RING')) setBeamView([...beamView, 'RING']);
      else if (t === 'addBeamInduk' || t === 'addBeamAnak' || t === 'delBeam') {
        const k = manualBeamKind(site, floor);
        if (k && !beamView.includes(k) && !indukView) setBeamView([...beamView, k]);
      }
    },
    onEditSizes: () => {
      setSidebarOpen(true);
      setSidebarTab('struct');
    },
    onHint: (s) => {
      if (!showStruct) onShowStructChange(true);
      setStructHint(s);
    },
  };

  /** 26 Des (Fariz): penanda editor import — di bawah judul proyek (komputer) atau sendiri di bawah menu atas (HP, tanpa judul). Canvas utama tidak punya badge. */
  const importBadge = badge ? (
    <span className="max-w-full truncate rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900" data-testid="dwg-import-badge" title="Ubahan di sini hanya untuk denah import ini. Denah utama tidak berubah sampai Anda memasukkannya.">
      {badge}
    </span>
  ) : null;

  return (
    <div className="fixed inset-0 z-[65] flex flex-col bg-slate-100" role="dialog" aria-modal="true" aria-label="Editor DWG Fullscreen" data-testid="plan-fullscreen-editor" data-shot={shot ? '' : undefined}>
      {shot && <ShotExit onExit={() => setShot(false)} />}
      {selRoofLine &&
        !readOnly &&
        site.rooftop?.floor === floor &&
        (() => {
          const rr = site.rooms.find((x) => x.id === selRoofLine.rid);
          const ln = rr ? (roofOf(site, rr)?.lines || []).find((l) => l.id === selRoofLine.lid) : undefined;
          if (!rr || !ln) return null;
          const b = 'inline-flex min-h-[34px] items-center gap-1 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50';
          return (
            <div className="fixed bottom-24 left-1/2 z-[70] flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-card border border-violet-200 bg-white/95 p-2 shadow-lg" data-testid="roof-line-bar">
              <span className="text-xs font-bold text-violet-800">Garis atap</span>
              <select
                className="h-8 rounded-control border border-slate-200 bg-white px-2 text-xs"
                value={ln.kind}
                onChange={(e) => onChange(patchRoofLine(site, rr.id, ln.id, (l) => ({ ...l, kind: e.target.value as RoofLineKind })))}
                aria-label="Jenis garis atap"
                data-testid="roof-line-kind"
              >
                {(Object.keys(ROOF_LINE_LABEL) as RoofLineKind[]).map((k) => (
                  <option key={k} value={k}>
                    {ROOF_LINE_LABEL[k]}
                  </option>
                ))}
              </select>
              <button type="button" className={b} onClick={() => onChange(patchRoofLine(site, rr.id, ln.id, splitRoofLine))} data-testid="roof-line-split">
                <Plus className="h-3.5 w-3.5" /> Tambah titik
              </button>
              <button
                type="button"
                className={`${b} text-red-600`}
                onClick={() => {
                  onChange(patchRoofLine(site, rr.id, ln.id, () => null));
                  setSelRoofLine(null);
                }}
                data-testid="roof-line-delete"
              >
                <Trash2 className="h-3.5 w-3.5" /> Hapus
              </button>
              <button type="button" className={b} onClick={() => setSelRoofLine(null)} aria-label="Tutup edit garis atap">
                <X className="h-3.5 w-3.5" />
              </button>
              <span className="w-full text-[11px] text-slate-500">Drag garis untuk geser, drag titik ungu untuk ubah ujung (menempel ke titik/garis atap lain). Klik ganda titik = hapus titik.</span>
            </div>
          );
        })()}
      {live && <FollowFrame />}
      {/* Update 10 Des (mobile): kiri [kembali][Lt. 1][Lt. 2], kanan [undo][redo][simpan][menu kebab: Tampilkan Struktur, Unduh] */}
      {mobile && (
        <header className="flex items-center gap-1.5 border-b max-[429px]:gap-1 border-slate-200 bg-white px-2 py-1.5 shadow-sm" style={uiZoom} data-testid="dwg-topbar-1">
          <button
            type="button"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-control border-[1.5px] border-slate-300 bg-white text-slate-900 [&_svg]:h-4 [&_svg]:w-4"
            onClick={() => (viewOnly ? onClose() : setConfirmClose(true))}
            title="Selesai"
            aria-label="Kembali"
            data-testid="dwg-close"
          >
            <ArrowLeft />
          </button>
          {narrowBar ? <PickMenu label="Mode kanvas" items={pickCanvas} testId="dwg-view-menu" /> : view2d3d(true)}
          {floors.length > 0 && !elevView && <PickMenu label="Lantai DWG" items={pickLevel} testId="dwg-floor-menu" />}
          <div className="ml-auto flex shrink-0 items-center gap-1 max-[429px]:gap-0.5">
            {/* 26 Des (Fariz): tombol Normal selalu ada di top bar, juga di HP. Tombol & pil dirampingkan supaya muat. */}
            <button type="button" className={`grid h-9 w-9 max-[429px]:w-8 place-items-center rounded-control border-[1.5px] text-slate-900 [&_svg]:h-4 [&_svg]:w-4 ${normalMode ? 'border-primary bg-primary/15' : 'border-transparent hover:bg-slate-100'}`} onClick={setNormalMode} aria-pressed={normalMode} aria-label="Normal" title="Kembali ke tampilan Normal (tombol N)" data-testid="shortcut-normal">
              <Eye />
            </button>
            {!readOnly && (
              <>
                <button type="button" className="grid h-9 w-9 max-[429px]:w-8 place-items-center rounded-control text-slate-900 hover:bg-slate-100 disabled:text-slate-300 [&_svg]:h-4 [&_svg]:w-4" onClick={undo} disabled={!pastRef.current.length} aria-label="Undo" title="Undo" data-testid="dwg-undo">
                  <Undo2 />
                </button>
                <button type="button" className="grid h-9 w-9 max-[429px]:w-8 place-items-center rounded-control text-slate-900 hover:bg-slate-100 disabled:text-slate-300 [&_svg]:h-4 [&_svg]:w-4" onClick={redo} disabled={!futureRef.current.length} aria-label="Redo" title="Redo" data-testid="dwg-redo">
                  <Redo2 />
                </button>
                <button type="button" className="grid h-9 w-9 max-[429px]:w-8 place-items-center rounded-control bg-action text-slate-900 shadow-sm hover:brightness-95 [&_svg]:h-4 [&_svg]:w-4" onClick={markSaved} aria-label={savedAt ? 'Tersimpan' : 'Simpan'} title={savedAt ? 'Tersimpan' : 'Simpan'} data-testid="dwg-save">
                  <Save />
                </button>
              </>
            )}
            {live && <LiveAvatars max={2} />}
            <div ref={kebabRef} className="relative">
              <button type="button" className="grid h-9 w-9 max-[429px]:w-8 place-items-center rounded-control text-slate-900 hover:bg-slate-100 [&_svg]:h-5 [&_svg]:w-5" aria-label="Menu lainnya" aria-expanded={kebabOpen} onClick={() => setKebabOpen((o) => !o)} data-testid="dwg-kebab">
                <EllipsisVertical />
              </button>
              {kebabOpen && (
                <>
                  <div className="absolute right-0 top-full z-50 mt-1 flex w-56 flex-col gap-1 rounded-card border border-slate-200 bg-white p-2 shadow-lg" role="menu" data-testid="dwg-kebab-menu">
                    <span className="px-2 py-1.5">
                      <Switch on={showStruct} label="Tampilkan Struktur" onChange={onShowStructChange} testId="show-struct" title="Tampilkan kolom, cakar ayam, sloof dan balok" />
                    </span>
                    {!viewOnly && (
                      <span className="px-2 py-1.5">
                        <Switch on={editLock} label="Lock Edit" onChange={setEditLock} testId="lock-edit" title="Kunci: denah 2D & 3D tidak bisa diedit, hanya digeser, diputar, dan dijelajahi" />
                      </span>
                    )}
                    <button type="button" role="menuitem" className="flex min-h-[36px] items-center gap-2 rounded-control px-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 [&_svg]:h-4 [&_svg]:w-4" data-testid="download-dxf" onClick={() => { setKebabOpen(false); onDownloadDxf(); }}>
                      <Download /> Unduh DXF
                    </button>
                    <button type="button" role="menuitem" className="flex min-h-[36px] items-center gap-2 rounded-control px-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 [&_svg]:h-4 [&_svg]:w-4" data-testid="download-pdf" onClick={() => { setKebabOpen(false); setPdfOpen(true); }}>
                      <Download /> Unduh PDF
                    </button>
                    <button type="button" role="menuitem" className="flex min-h-[36px] items-center gap-2 rounded-control px-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 [&_svg]:h-4 [&_svg]:w-4" data-testid="download-work" onClick={() => { setKebabOpen(false); setWorkOpen(true); }}>
                      <FileText /> Gambar Kerja (PDF berkop)
                    </button>
                    <button type="button" role="menuitem" className="flex min-h-[36px] items-center gap-2 rounded-control px-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 [&_svg]:h-4 [&_svg]:w-4" data-testid="download-3d" onClick={() => { setKebabOpen(false); setExp3dOpen(true); }}>
                      <Box /> Unduh 3D (SketchUp, Blender)
                    </button>
                    <button type="button" role="menuitem" className="flex min-h-[36px] items-center gap-2 rounded-control px-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 [&_svg]:h-4 [&_svg]:w-4" data-testid="download-shot" onClick={startShot}>
                      <Camera /> Mode Screenshot
                    </button>
                    {mobile && (
                      <button type="button" role="menuitem" className="flex min-h-[36px] items-center gap-2 rounded-control px-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 [&_svg]:h-4 [&_svg]:w-4" onClick={() => { setKebabOpen(false); setNotifOpen('help'); }} data-testid="kebab-help">
                        <GraduationCap /> Cara memakai editor
                      </button>
                    )}
                    {rabId && !viewOnly && (
                      <button type="button" role="menuitem" className="flex min-h-[36px] items-center gap-2 rounded-control px-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 [&_svg]:h-4 [&_svg]:w-4" data-testid="client-link" onClick={() => { setKebabOpen(false); setLinkOpen(true); }}>
                        <Link2 /> Tautan 3D klien
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
      )}
      {mobile && importBadge && (
        <div className="flex justify-center border-b border-slate-200 bg-white px-3 py-1 leading-tight" style={uiZoom} data-testid="dwg-import-bar">
          {importBadge}
        </div>
      )}
      {/* Top bar 1 (Notulen 02): judul kecil, lantai, Tampilkan Struktur | nama proyek + waktu simpan | aksi */}
      {!mobile && <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-1.5 shadow-sm xl:flex-nowrap" data-testid="dwg-topbar-1">
        <div className="flex flex-wrap items-center gap-2 xl:flex-none">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700" data-testid="dwg-title">
            <Maximize2 className="h-3.5 w-3.5 text-primary" /> Editor DWG
          </span>
          {underlayPath && (
            <button
              type="button"
              aria-pressed={showUnderlay}
              onClick={() => setShowUnderlay((v) => !v)}
              className={`min-h-[32px] rounded-full border px-3 text-xs font-semibold ${showUnderlay ? 'border-slate-400 bg-slate-100 text-slate-900' : 'border-slate-200 text-slate-500'}`}
              data-testid="dwg-underlay-toggle"
            >
              Jiplakan DXF {showUnderlay ? 'tampil' : 'mati'}
            </button>
          )}
          {view2d3d(false)}
          {floorTabs()}
          <span className="rounded-control border border-slate-200 bg-white px-2.5 py-1">
            <Switch on={showStruct} label="Tampilkan Struktur" onChange={onShowStructChange} testId="show-struct" title="Tampilkan kolom, cakar ayam, sloof dan balok" />
          </span>
        </div>

        <div className="order-last flex w-full min-w-0 flex-col items-center px-2 leading-tight xl:order-none xl:w-auto xl:min-w-0 xl:flex-1" data-testid="dwg-project">
          <span className="max-w-full truncate text-sm font-bold text-slate-900" title={title}>
            {projectName || title}
            {projectName && !badge && <span className="ml-1.5 text-xs font-medium text-slate-500">{title}</span>}
          </span>
          {importBadge}
          <span className="text-[0.6875rem] text-slate-500" data-testid="dwg-saved-at">
            {lastSaved ? `Terakhir disimpan ${new Date(lastSaved).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` : 'Belum ada perubahan'}
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2 xl:flex-none">
          {live && <LiveAvatars />}
          {live && <ShareButton {...live} compact={iconOnlyBar1} className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 [&_svg]:h-3.5 [&_svg]:w-3.5" />}
          <button type="button" className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold [&_svg]:h-3.5 [&_svg]:w-3.5 ${normalMode ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} onClick={setNormalMode} aria-pressed={normalMode} title="Kembali ke tampilan Normal (tombol N)" aria-label="Normal" data-testid="shortcut-normal">
            <Eye />{!iconOnlyBar1 && ' Normal'}
          </button>
          {!readOnly && (
            <div className="inline-flex items-center gap-1" role="group" aria-label="Riwayat">
              <button type="button" className={btnGhostSm} onClick={undo} disabled={!pastRef.current.length} title="Undo (Ctrl+Z)" aria-label="Undo" data-testid="dwg-undo">
                <Undo2 />{!iconOnlyBar1 && ' Undo'}
              </button>
              <button type="button" className={btnGhostSm} onClick={redo} disabled={!futureRef.current.length} title="Redo (Ctrl+Y)" aria-label="Redo" data-testid="dwg-redo">
                <Redo2 />{!iconOnlyBar1 && ' Redo'}
              </button>
            </div>
          )}

          {!viewOnly && (
            <button type="button" className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold [&_svg]:h-3.5 [&_svg]:w-3.5 ${editLock ? 'border-slate-800 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} onClick={() => setEditLock(!editLock)} aria-pressed={editLock} title="Lock Edit: denah 2D & 3D tidak bisa diedit, hanya digeser, diputar, dan dijelajahi" aria-label="Lock Edit" data-testid="lock-edit">
              {editLock ? <Lock /> : <LockOpen />}{!iconOnlyBar1 && ' Lock Edit'}
            </button>
          )}

          <ToolMenu
            label="Unduh"
            icon={<Download />}
            active={false}
            testId="menu-unduh"
            iconOnly={iconOnlyBar1}
            alignRight={iconOnlyBar1}
            items={[
              { label: 'Unduh DXF', hint: 'AutoCAD', on: false, testId: 'download-dxf', icon: <FileCode2 />, onClick: onDownloadDxf },
              { label: 'Unduh PDF', hint: 'pilih layer', on: false, testId: 'download-pdf', icon: <FileDown />, onClick: () => setPdfOpen(true) },
              { label: 'Gambar Kerja', hint: 'berkop & skala', on: false, testId: 'download-work', icon: <FileText />, onClick: () => setWorkOpen(true) },
              { label: 'Unduh 3D', hint: 'SketchUp · Blender', on: false, testId: 'download-3d', icon: <Box />, onClick: () => setExp3dOpen(true) },
              { label: 'Mode Screenshot', hint: 'layar bersih', on: false, testId: 'download-shot', icon: <Camera />, onClick: startShot },
              ...(rabId && !viewOnly ? [{ label: 'Tautan 3D klien', hint: 'hanya lihat', on: false, testId: 'client-link', icon: <Link2 />, onClick: () => setLinkOpen(true) }] : []),
            ]}
          />

          {!readOnly && (
            <button
              type="button"
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-control bg-action px-3.5 text-xs font-bold text-slate-900 shadow-sm hover:brightness-95 [&_svg]:h-4 [&_svg]:w-4"
              onClick={markSaved}
              title={iconOnlyBar1 ? `${savedAt ? 'Tersimpan' : 'Simpan'} (semua ubahan tersimpan otomatis; tombol ini mengonfirmasi)` : 'Semua ubahan tersimpan otomatis; tombol ini mengonfirmasi'}
              aria-label={savedAt ? 'Tersimpan' : 'Simpan'}
              data-testid="dwg-save"
            >
              <Save />{!iconOnlyBar1 && <> {savedAt ? 'Tersimpan' : 'Simpan'}</>}
            </button>
          )}

          <button
            type="button"
            className="grid h-9 w-9 place-items-center rounded-control border-[1.5px] border-slate-300 bg-white text-slate-700 transition-colors hover:border-red-600 hover:bg-red-600 hover:text-white [&_svg]:h-4 [&_svg]:w-4"
            onClick={() => (viewOnly ? onClose() : setConfirmClose(true))}
            title="Selesai"
            aria-label="Selesai"
            data-testid="dwg-close"
          >
            <X />
          </button>
        </div>
      </header>}

      {/* Top bar 2 (Notulen 02): card Edit Struktur, Mode Tampilan, Tampilan, Alat & Overlay, Settings */}
      <DwgTopBar2
        readOnly={readOnly}
        floor={floor}
        {...structProps}
        structBelow={structBelow}
        onBeamView={setBeamView}
        onExtraShow={setExtraShow}
        viewRoom={viewRoom}
        onViewRoom={setViewRoom}
        structHidden={structHidden}
        onStructHidden={setStructHidden}
        placingNote={placingNote}
        onNote={() => setPlacingNote((v) => !v)}
        onRelayout={relayout}
        overlayOn={overlay.floor != null}
        overlay={
          <OverlayControls
            floor={floor}
            floors={floors}
            nameOf={floorLabel}
            readOnly={readOnly}
            overlay={overlay}
            onOverlay={(o) => {
              setOverlay(o);
              setStructHint('');
            }}
            onSaveOverlay={() => {
              if (ovFloor == null) return;
              onChange(shiftFloor(site, ovFloor, overlay.dx, overlay.dy));
              setOverlay({ ...overlay, dx: 0, dy: 0, moving: false, anchor: null, src: null });
            }}
          />
        }
        dimsOn={showDims}
        dims={
          <>
            <Switch row on={showDims} label="Tampilkan dimensi" testId="dims-toggle" onChange={onShowDimsChange} />
            {showDims && <DimFilter modes={dimModes} disabled={readOnly} onChange={(m) => onChange({ ...site, dim_modes: m })} />}
            <button type="button" className={`${btnGhostSm} self-start`} aria-pressed={rulerOn} onClick={() => openRuler(!rulerOn)} data-testid="dims-measure">
              <Ruler /> Ukur jarak dinding &amp; kolom
            </button>
          </>
        }
        fontRoom={fontRoom}
        onFontRoom={setFontRoom}
        fontDot={fontDot}
        onFontDot={setFontDot}
        mobile={mobile}
        uiScale={uiScale}
        onUiScale={setUiScale}
        onPatchNote={() => setPatchOpen(true)}
        style={uiZoom}
      />
      {patchOpen && <PatchNoteDialog onClose={() => setPatchOpen(false)} />}

      {confirmClose && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label="Simpan dulu" data-testid="dwg-close-confirm">
          <div className="flex w-full max-w-sm flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900">Simpan dulu sebelum keluar?</h3>
            <p className="text-xs text-slate-600">Semua ubahan denah disimpan lalu editor ditutup.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnSecondary} onClick={() => setConfirmClose(false)} data-testid="dwg-close-cancel">
                Batal
              </button>
              <button
                type="button"
                className={btnPrimary}
                onClick={() => {
                  markSaved();
                  setConfirmClose(false);
                  onClose();
                }}
                data-testid="dwg-close-save"
              >
                <Save /> Simpan &amp; Keluar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Body: Panel Kiri + Kanvas DWG */}
      <div ref={bodyRef} data-shot-path="" className={`relative flex min-h-0 flex-1 overflow-hidden ${mobile ? 'flex-col' : ''}`}>
        {/* Sidebar (Notulen 02): rail tab vertikal ber-ikon; klik ikon = panel isi melebar ke kanan */}
        {/* Revisi 16 Des (HP): rail pindah ke bawah layar jadi bar tab mendatar; bisa digeser bila ikon melebihi layar. */}
        <nav
          className={
            mobile
              ? 'no-scrollbar order-last z-30 flex w-full shrink-0 flex-row items-center gap-1 overflow-x-auto overscroll-x-contain border-t border-slate-200 bg-white px-2 py-1.5 shadow-[0_-2px_8px_rgba(15,23,42,0.06)]'
              : 'no-scrollbar z-30 flex w-14 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-slate-200 bg-white py-2 shadow-sm'
          }
          ref={railRef}
          aria-label="Panel editor"
          data-testid="dwg-rail"
          data-rail={mobile ? 'bottom' : 'left'}
          style={uiZoom}
        >
          {SIDE_TABS.map((t) => {
            const isAdd = t.id === 'add';
            const on = !isAdd && sidebarOpen && sidebarTab === t.id;
            if (isAdd && readOnly) return null;
            return (
              <React.Fragment key={t.id}>
              {SIDE_SEP_BEFORE.has(t.id) && <span className={mobile ? 'mx-1 h-8 w-px shrink-0 bg-slate-300' : 'my-1 h-px w-8 shrink-0 bg-slate-300'} role="separator" data-testid={`rail-sep-${t.id}`} />}
              <button
                type="button"
                title={t.label}
                aria-label={t.label}
                aria-pressed={isAdd ? undefined : on}
                data-testid={`rail-${t.id}`}
                onClick={() => {
                  if (isAdd) {
                    // Revisi 16 Des: bila daftar ruangan belum tampil, tunggu panel terpasang dulu, baru tambah ruangan
                    // (kalau tidak, daftar yang baru dipasang menganggap nonce ini sudah diproses dan ruangan tidak bertambah).
                    const mounted = sidebarOpen && sidebarTab === 'rooms' && areaSub === 'ruangan';
                    setSidebarOpen(true);
                    setSidebarTab('rooms');
                    setAreaSub('ruangan');
                    if (mounted) setAddRoomNonce((n) => n + 1);
                    else window.setTimeout(() => setAddRoomNonce((n) => n + 1), 0);
                    return;
                  }
                  if (on) setSidebarOpen(false);
                  else {
                    setSidebarOpen(true);
                    setSidebarTab(t.id as SideTab);
                  }
                }}
                className={`relative grid h-11 w-11 place-items-center rounded-control transition-colors [&_svg]:h-5 [&_svg]:w-5 ${mobile ? 'shrink-0' : 'min-h-[1.75rem] shrink' /* layar pendek: ikon merapat supaya semua tab terlihat */} ${
                  isAdd ? 'bg-action text-slate-900 shadow-sm hover:brightness-95' : on ? 'bg-primary/20 text-slate-900 ring-1 ring-primary' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t.icon}
                {t.id === 'check' && issues.length > 0 && (
                  <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-[0.625rem] font-bold leading-none text-slate-900" data-testid="check-badge">
                    {issues.length > 99 ? '99+' : issues.length}
                  </span>
                )}
                {t.id === 'stairs' && stairsHere.length > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-slate-700 px-1 text-[0.625rem] font-bold text-white">{stairsHere.length}</span>
                )}
              </button>
              </React.Fragment>
            );
          })}
        </nav>
        {sidebarOpen && (
          <aside
            className={
              mobile
                ? 'relative z-20 flex w-full shrink-0 flex-col overflow-hidden rounded-t-card border-t border-slate-300 bg-slate-50 shadow-[0_-6px_16px_rgba(15,23,42,0.15)]'
                : 'absolute inset-y-0 left-14 z-20 flex w-[min(85vw,390px)] flex-col border-r border-slate-200 bg-slate-50 shadow-xl md:static md:w-[370px] lg:w-[400px] md:shadow-none'
            }
            ref={sheetRef}
            data-testid="dwg-side-panel"
            data-sheet={mobile ? 'bottom' : undefined}
            style={mobile ? { height: `${sheetDrag ?? sheetPct}%` } : uiZoom}
          >
            {mobile && (
              // Pegangan tarik: geser naik/turun untuk mengubah tinggi panel; ketuk = ganti Kecil → Setengah → Penuh.
              <div
                className="flex h-5 shrink-0 cursor-row-resize touch-none items-center justify-center bg-white"
                data-testid="sheet-handle"
                role="separator"
                aria-orientation="horizontal"
                aria-label="Tarik untuk mengubah tinggi panel"
                onPointerDown={(e) => {
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    /* abaikan */
                  }
                  sheetDragRef.current = { id: e.pointerId, startY: e.clientY, startPct: sheetPct, moved: false };
                }}
                onPointerMove={(e) => {
                  const g = sheetDragRef.current;
                  const body = bodyRef.current;
                  if (!g || g.id !== e.pointerId || !body) return;
                  const dy = e.clientY - g.startY;
                  if (!g.moved && Math.abs(dy) < 6) return;
                  g.moved = true;
                  const h = body.getBoundingClientRect().height || 1;
                  setSheetDrag(Math.max(SHEET_MIN, Math.min(SHEET_MAX, g.startPct - (dy / h) * 100)));
                }}
                onPointerUp={(e) => {
                  const g = sheetDragRef.current;
                  sheetDragRef.current = null;
                  if (!g || g.id !== e.pointerId) return;
                  if (!g.moved) {
                    const i = SHEET_STOPS.findIndex((s) => s > sheetPct + 1);
                    saveSheetPct(i < 0 ? SHEET_STOPS[0] : SHEET_STOPS[i]);
                  } else if (sheetDrag != null) {
                    // Lepas: menempel ke titik henti terdekat.
                    const near = SHEET_STOPS.reduce((a, b) => (Math.abs(b - sheetDrag) < Math.abs(a - sheetDrag) ? b : a), SHEET_STOPS[0] as number);
                    saveSheetPct(near);
                  }
                  setSheetDrag(null);
                }}
                onPointerCancel={() => {
                  sheetDragRef.current = null;
                  setSheetDrag(null);
                }}
              >
                <span className="h-1.5 w-10 rounded-full bg-slate-300" />
              </div>
            )}
            <div className="flex min-h-0 flex-1 flex-col" style={mobile ? uiZoom : undefined}>
            <div className={`flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 ${mobile ? 'pb-1.5 pt-0' : 'py-2'}`}>
              <h2 className="flex min-w-0 items-center gap-2 text-sm font-bold text-slate-900 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0 [&_svg]:text-primary">
                {SIDE_TABS.find((t) => t.id === sidebarTab)?.icon}
                <span className="truncate">{SIDE_TABS.find((t) => t.id === sidebarTab)?.label}</span>
              </h2>
              <div className="flex shrink-0 items-center gap-0.5">
                {mobile && (
                  // Revisi 16 Des: satu tombol ikon ala Windows — Setengah ⇄ Penuh.
                  <button
                    type="button"
                    className="grid h-8 w-8 place-items-center rounded-control text-slate-600 hover:bg-slate-100"
                    onClick={() => saveSheetPct(sheetPct >= SHEET_STOPS[1] ? SHEET_STOPS[0] : SHEET_STOPS[1])}
                    aria-label={sheetPct >= SHEET_STOPS[1] ? 'Kecilkan panel ke setengah layar' : 'Perbesar panel ke layar penuh'}
                    title={sheetPct >= SHEET_STOPS[1] ? 'Setengah layar' : 'Layar penuh'}
                    data-testid="sheet-size-toggle"
                    data-size={sheetPct >= SHEET_STOPS[1] ? 'penuh' : 'setengah'}
                  >
                    {sheetPct >= SHEET_STOPS[1] ? <WinRestoreIcon /> : <WinMaxIcon />}
                  </button>
                )}
                <button type="button" className="grid h-8 w-8 place-items-center rounded-control text-slate-500 hover:bg-slate-100" onClick={() => setSidebarOpen(false)} aria-label="Tutup panel" title="Tutup panel">
                  {mobile ? <X className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3 flex flex-col gap-3">
              {sidebarTab === 'rooms' ? (
                <>
                  <AreaSubTabs value={areaSub} onChange={setAreaSub} site={site} />
                  {areaSub === 'ruangan' && <RoomsListSection site={site} readOnly={readOnly} onSave={onChange} compact addNonce={addRoomNonce} addFloor={floors.length > 1 ? floor : null} focusId={selectedRoomId} onOpenEdit={mobile ? setRoomPage : undefined} />}
                  {areaSub === 'area' && (
                    <>
                      <RoomsListSection site={site} readOnly={readOnly} onSave={onChange} compact addFloor={floor} focusId={selectedRoomId} mode="areas" onOpenEdit={mobile ? setRoomPage : undefined} />
                      {(site.areas || []).length > 0 && <AreasSection site={site} readOnly={readOnly} onSave={onChange} floor={floor} compact focusId={selectedAreaId} />}
                    </>
                  )}
                  {areaSub === 'vegetasi' && <ObjectsSection site={site} readOnly={readOnly} onSave={onChange} floor={floor} />}
                </>
              ) : sidebarTab === 'search' ? (
                <SearchPanel site={site} onGo={goSearch} />
              ) : sidebarTab === 'guide' ? (
                <PustakaPanel id={guideId} onId={setGuideId} onGo={(go) => goSearch({ go })} mobile={mobile} />
              ) : sidebarTab === 'check' ? (
                <CheckPanel site={site} readOnly={readOnly} active={checkMark?.id} onGo={goIssue} onChange={onChange} />
              ) : sidebarTab === 'ground' ? (
                <GroundRoadPanel
                  front={facadeOf(site)}
                  elev0Cm={Math.round(elev0(site) * 100)}
                  ground={site.ground}
                  road={site.road}
                  readOnly={readOnly}
                  onGround={(g) => onChange({ ...site, ground: g })}
                  onRoad={(r) => onChange({ ...site, road: r })}
                />
              ) : sidebarTab === 'tpl' ? (
                <TemplatePanel site={site} floor={floor} selectedRoomId={selectedRoomId} readOnly={readOnly} toPlan={toPlanAny} renderPrim={renderPrim} userId={activeUser?.user_id} onPlace={placeTemplate} onReplace={useAsPlan} />
              ) : sidebarTab === 'group' ? (
                <GroupPanel
                  pick={pickView}
                  site={site}
                  floor={floor}
                  readOnly={readOnly}
                  selected={groupSel}
                  picked={multiRoomIds}
                  picking={groupPick}
                  mobile={mobile}
                  onSelect={(id) => {
                    selectGroup(id);
                    const g = groupById(site, id);
                    const fl = g && site.rooms.filter((r) => g.room_ids.includes(r.id)).map(floorKey);
                    if (fl?.length && !fl.includes(floor)) onFloorChange(Math.min(...fl));
                  }}
                  onPick={(ids) => {
                    clearSelection();
                    setMultiRoomIds(ids);
                    setGroupPick(true);
                  }}
                  onPicking={(on) => {
                    if (on) clearSelection();
                    setGroupPick(on);
                    if (mobile && on) setSidebarOpen(false);
                  }}
                  onMake={groupPicked}
                  onRoom={openInGroup}
                  onSite={onChange}
                />
              ) : sidebarTab === 'plot' ? (
                landDocked ? <LandEditBar docked site={site} tool={landEdit} mobile={false} templates={structTemplates} onSite={onChange} onClose={closeLandEdit} /> :
                <PlotPanel
                  site={site}
                  floor={floor}
                  readOnly={readOnly}
                  selected={plotSel}
                  onSelect={(id) => {
                    clearSelection();
                    setPlotSel(id);
                  }}
                  onSite={onChange}
                  onCut={startCut}
                  onStruct={startLandEdit}
                />
              ) : sidebarTab === 'land' ? (
                <LandSection
                  site={site}
                  floor={floor}
                  readOnly={readOnly}
                  locked={editLock}
                  toPlan={toPlanAny}
                  pick={landPick}
                  selected={landOn}
                  onPick={(k) => {
                    if (k && canvasView !== '2D') setCanvasView('2D');
                    setLandPick(k);
                    if (k && mobile) setSidebarOpen(false);
                  }}
                  onAim={setLandAim}
                  onDrop={dropLandAt}
                  onSelect={(id) => {
                    clearSelection();
                    setLandSel(id);
                  }}
                  onSite={onChange}
                />
              ) : sidebarTab === 'stairs' ? (
                <>
                <StairsSection
                  site={site}
                  floor={floor}
                  readOnly={readOnly}
                  onSave={onChange}
                  selectedId={selectedStairId}
                  onSelect={(id) => {
                    setSelectedStairId(id);
                    if (id) setSelectedRoomId(null);
                  }}
                  anchor={{ x: Math.round((d.bounds.x0 + 0.5) * 100) / 100, y: Math.round((d.bounds.y0 + 0.5) * 100) / 100 }}
                  picking={stairPick != null}
                  onPickStart={setStairPick}
                  railPicking={railPick}
                  onRailPick={(v) => {
                    setRailPick(v);
                    setRailCursor(null);
                  }}
                />
                <MezzSection
                  site={site}
                  floor={floor}
                  readOnly={readOnly}
                  locked={editLock || view3d}
                  toPlan={view3d ? undefined : toPlan}
                  pick={mezzPick}
                  selected={mezzOn}
                  onPick={setMezzPick}
                  onAim={setMezzAim}
                  onDrop={dropMezzAt}
                  onSelect={(id) => {
                    clearSelection();
                    setMezzSel(id);
                  }}
                  onSite={onChange}
                />
                </>
              ) : sidebarTab === 'pipe' ? (
                <PlumbingSection
                  site={site}
                  floor={floor}
                  toPlan={toPlan}
                  toFurn={toPlanAny}
                  selPoint={pipeFixSel}
                  onPlaced={setPipeFixSel}
                  readOnly={readOnly}
                  tool={plumbTool}
                  adding={!!pipeAdd}
                  onAdd={() => (pipeAdd ? setPipeAdd(null) : startPipeAdd())}
                  onTool={(t) => {
                    setPlumbTool(t);
                    // Septictank, resapan & bak kontrol digambar di tab Ground.
                    if (t?.mode === 'point') setLevel3d(BURIED_KINDS.includes(t.kind) ? 'GROUND' : level3d === 'GROUND' && t.kind !== 'SUMUR_BOR' ? 'FLOOR' : level3d);
                    setStructTool(null);
                  }}
                  onSave={onChange}
                  floors={floors}
                  ground={ground2d}
                  onGround={() => setLevel3d('GROUND')}
                  pipeFilter={pipeFilter}
                  onPipeFilter={(k) => {
                    setPipeFilter(k);
                    setSelPipe(null);
                  }}
                  selPipe={selPipe}
                  onSelPipe={setSelPipe}
                />
              ) : sidebarTab === 'struct' ? (
                <StructTabs site={site} readOnly={readOnly} onChange={(p) => onChange({ ...site, ...(p.structure ? { structure: p.structure } : {}), ...(p.wall_t != null ? { wall_t: p.wall_t } : {}), ...(p.wall_mat ? { wall_mat: p.wall_mat } : {}) })} />
              ) : sidebarTab === 'finish' ? (
                <FinishingSection site={site} floor={floor} readOnly={readOnly} onSave={onChange} selKey={finishSel} onSel={setFinishSel} assets={finishAssets.rows.filter((a) => !a.target)} toPlan={toPlan} toFurn={toPlanAny} elec={{ at: toEl, disabled: elOff, pick: elPick, onPick: pickEl, onAim: (a, p) => setElAim(p && { a, p }), onDrop: placeEl }} onAimEdge={setAimEdge} anchor={{ x: (d.bounds.x0 + d.bounds.x1) / 2, y: (d.bounds.y0 + d.bounds.y1) / 2 }} />
              ) : sidebarTab === 'units' ? (
                <UnitLayoutSection site={site} readOnly={readOnly} onSave={onChange} />
              ) : (
                <BukaanPagarSection
                  rabId={rabId}
                  projectName={projectName}
                  onGoUnit={(u) => {
                    const o = placeOpenings(site).find((x) => `${x.room_id}:${x.opening_idx}:${x.unit_idx}` === u.key);
                    setCanvasView('2D');
                    goSearch({ go: { floor: u.floor, pick: { k: 'op', id: u.key }, at: o && linePoint(o.o, o.c, (o.a + o.b) / 2, o.ang) } });
                  }}
                  site={site}
                  readOnly={readOnly}
                  onSave={onChange}
                  floor={floor}
                  drag={{ toPlan: toWallAny, disabled: readOnly || editLock || canvasView === 'TAMPAK', pick: opnPick, onPick: pickOpn, onAim: (id, p) => setOpnAim(p && { id, p }), onDrop: placeOpn }}
                  roster={<RosterPalette pick={rosterPick} toPlan={toWallAny} disabled={readOnly || editLock || canvasView === 'TAMPAK'} onPick={setRosterPick} onAim={setRosterAim} onDrop={placeRoster} />}
                  corner={<CornerPalette pick={cgPick} note={cgNote} toPlan={toWallAny} disabled={readOnly || editLock || canvasView === 'TAMPAK'} onPick={(m) => {
                    setCgNote('');
                    setCgPick(m);
                  }} onAim={setCgAim} onDrop={placeCorner} />}
                  arch={<ArchPalette pick={archPick} toPlan={toWallAny} disabled={readOnly || editLock || canvasView === 'TAMPAK'} onPick={setArchPick} onAim={setArchAim} onDrop={placeArch} />}
                  bath={<BathPalette site={site} floor={floor} readOnly={readOnly || editLock} pick={bathPick} toPlan={toWallAny} disabled={readOnly || editLock || canvasView === 'TAMPAK'} selected={bathOn} onPick={setBathPick} onAim={setBathAim} onDrop={placeBath} onSite={onChange} onSelect={(id) => {
                    clearSelection();
                    setBathSel(id);
                  }} />}
                  cantilever={<CantPalette pick={cantPick} toPlan={toWallAny} disabled={readOnly || editLock || canvasView === 'TAMPAK'} onPick={setCantPick} onAim={setCantAim} onDrop={placeCant} />}
                />
              )}
            </div>
            </div>
          </aside>
        )}

        {/* Kanvas Utama */}
        <div
          ref={canvasBoxRef}
          data-shot-path=""
          onContextMenu={(e) => {
            if (e.ctrlKey || drag?.kind === 'rotate' || xHeldRef.current || e.shiftKey || canvasMode) e.preventDefault();
          }}
          onMouseDown={(e) => {
            if (e.button === 1) e.preventDefault(); // cegah auto-scroll browser saat klik roda
          }}
          style={{
            ...(cursorOverride ? { cursor: cursorOverride } : null),
            // HP: kanvas mengecil ke ruang di atas panel bawah, jadi denah tetap utuh terlihat.
            // HP: kanvas = sisa tinggi di atas panel bawah & bar tab (flex kolom), jadi denah tetap utuh terlihat.
          }}
          data-sheet-open={mobile && sidebarOpen ? 'true' : undefined}
          className={`relative min-h-0 flex-1 overflow-hidden ${mobile ? 'order-first' : ''} bg-[linear-gradient(#e2e8f0_1px,transparent_1px),linear-gradient(90deg,#e2e8f0_1px,transparent_1px)] bg-[size:24px_24px] bg-white ${
            cursorOverride ? '[&_*]:![cursor:inherit]' : canvasMode ? (overlay.moving && ovFloor != null ? 'cursor-move' : 'cursor-crosshair') : drag?.kind === 'rotate' ? 'cursor-alias' : 'cursor-grab'
          }`}
          data-cursor={drag?.kind === 'pan' ? 'grabbing' : xHeld && xHover ? xHover : undefined}
        >
          {live &&
            (() => {
              const br = canvasBoxRef.current;
              const fit = br ? Math.min(br.clientWidth / vb.w, br.clientHeight / vb.h) || 1 : 1;
              const wide = br ? br.clientWidth / fit : vb.w;
              const sr = drag?.kind === 'room' ? rooms.find((r) => r.id === drag.id) : selectedRoomId ? rooms.find((r) => r.id === selectedRoomId) : undefined;
              const src = sr && (drag?.kind === 'room' ? drag.rc : d.pos.get(sr.id));
              const bases = floorBases(site);
              return (
                <LiveCanvasLayer
                  boxRef={canvasBoxRef}
                  worldRef={worldRef}
                  camRef={cam3dRef}
                  liveCam={liveCamRef}
                  canvas={canvasView}
                  floor={floor}
                  baseOf={(f) => bases.get(f) ?? 0}
                  level3d={level3d}
                  view={{ cx: vb.cx + pan.x, cy: vb.cy + pan.y, w: wide / zoom, angle }}
                  toPlan={toPlanAny}
                  sel={sr && src ? { f: floor, pts: roomPolyOf(sr, src).map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]), name: sr.name } : null}
                  onFollow={(v) => {
                    if (v.floor !== floor && floors.includes(v.floor)) onFloorChange(v.floor);
                    if (v.canvas !== canvasView) setCanvasView(v.canvas);
                    if (v.level3d !== level3d) setLevel3d(v.level3d as typeof level3d);
                    if (v.canvas !== '2D') return;
                    setPan({ x: v.cx - vb.cx, y: v.cy - vb.cy });
                    setZoom(Math.max(0.05, wide / v.w));
                    setAngle(v.angle);
                  }}
                />
              );
            })()}
          <div ref={dotTipRef} className="pointer-events-none absolute z-30 whitespace-nowrap rounded-control border border-slate-200 bg-white px-2 py-1 text-[0.6875rem] font-semibold text-slate-800 shadow-md" style={{ display: 'none' }} data-testid="dot-tip" />
          {elevView && (
            <ElevationEditor
              site={site}
              floor={floor}
              mobile={mobile}
              readOnly={readOnly}
              locked={editLock && !viewOnly}
              selectedOpKey={selectedOpKey}
              lispKey={lispRun?.on ? lispSel : null}
              lispDot={lispDot}
              rosterId={rosterItem?.id ?? null}
              cornerId={cgSel}
              archId={archItem?.id ?? null}
              bathId={bathOn}
              tankId={tankOn}
              mezzId={mezzOn}
              landId={landOn}
              onSite={onChange}
              onPick={(k, f) => {
                if (!editLock) clearSelection();
                pickOp3d(k, f);
              }}
              onLisp={(k, dt) => {
                setLispSel(k);
                setLispDot(dt);
              }}
              onCorner={setCgSel}
              onClear={clearSelection}
              detail={elevDetail}
              onDetail={setElevDetail}
            />
          )}
          {canvasView === '3D' && (
            <Dwg3DView
              site={site}
              showStruct={showStruct}
              floor={floor}
              level={level3d === 'ALL' && floors.length < 2 ? 'FLOOR' : level3d}
              selectedRoomId={selectedRoomId}
              onPickRoom={pick3d}
              lockRooms={lockOn}
              mobile={mobile}
              show={show3}
              dotsRoomId={sidebarOpen && sidebarTab === 'rooms' ? selectedRoomId : null}
              selectedOpKey={selectedOpKey}
              hotOps={hotOps}
              onPickOpening={pickOp3d}
              onEditRoom={edit3d}
              stairId={selectedStairId}
              onEditStep={editStep3d}
              onMoveFurn={readOnly ? undefined : (f) => onChange({ ...siteRef.current, furniture: (siteRef.current.furniture || []).map((o) => (o.id === f.id ? { ...o, x: f.x, y: f.y, rot: f.rot } : o)) })}
              locked={editLock}
              onWalkFloor={(f) => {
                if (f !== floor && floors.includes(f)) onFloorChange(f);
              }}
              onSite={readOnly ? undefined : onChange}
              camRef={cam3dRef}
              liveCam={liveCamRef}
              wallHitRef={wallHitRef}
              dropSpot={elSpot ?? opnSpot}
              onMep={setMep3d}
              onFlow={clearSelection}
              placing={elPick && !elOff ? { at: toEl(elPick), onAim: (p) => setElAim({ a: elPick, p }), onPlace: (p) => placeEl(elPick, p) } : opnPick && !readOnly && !editLock ? { onAim: (p) => setOpnAim({ id: opnPick, p }), onPlace: (p) => placeOpn(opnPick, p) } : undefined}
              tplPlace={tplPlace}
              onTplPose={(p) => tplPlace && putTemplate(tplPlace.t, tplPlace.base, tplPlace.floor, p)}
              lispKey={lispRun?.on ? lispSel : null}
              onLisp={(k, dt) => {
                setLispSel(k);
                setLispDot(dt);
              }}
              lispDot={lispDot}
              rosterId={rosterItem?.id ?? null}
              cornerId={cgSel}
              archId={archItem?.id ?? null}
              bathId={bathOn}
              tankId={tankOn}
              mezzId={mezzOn}
              landId={landOn}
              pipeAt={pipeAt}
              pipeSel={pipeNetSel ?? (pipeAcc && pipeAcc.q?.kind !== 'GROUND_TANK' ? pipeFixSel : null)}
              pipePath={pipePath}
              structSel={rebarSel?.key ?? null}
              cablePath={cabLines}
              pipeMore={pipeMore}
              onPipeSel={(k) => {
                if (/^[FP]\|/.test(k)) setPipeFixSel(k);
                else setPipeNetSel(k);
              }}
              onPipeError={setPipeNetErr}
              onCornerSelect={setCgSel}
              renderRoomInfo={(id, close) => {
                const r = site.rooms.find((x) => x.id === id);
                return r ? <RoomInfoCard site={site} room={r} onClose={close} /> : null;
              }}
            />
          )}
          {/* Revisi 22 Des #2: penanda Lock Edit + tombol buka kunci. */}
          {editLock && !viewOnly && (
            <button
              type="button"
              className={`absolute top-3 z-[36] inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-700 bg-slate-900/90 px-3 text-xs font-semibold text-white shadow-md ${mobile ? 'left-[3.75rem]' : 'left-1/2 -translate-x-1/2'}`}
              onClick={() => setEditLock(false)}
              title="Klik untuk membuka kunci edit"
              data-testid="edit-lock-pill"
            >
              <Lock className="h-3.5 w-3.5" /> Edit terkunci <span className="text-amber-300">Buka</span>
            </button>
          )}
          {/* Update 22 Des: filter Tampilan aktif mengunci klik ke objek yang cocok saja. */}
          {lockOn && !mep3d && !structTool && !canvasMode && !readOnly && (
            <div className={`absolute left-1/2 top-3 z-[36] flex -translate-x-1/2 items-center gap-2 rounded-card border border-yellow-400 bg-white text-xs text-slate-800 shadow-md ${mobile ? 'w-max max-w-[55%] px-2 py-1' : 'w-max max-w-[min(26rem,45%)] px-3 py-1.5'}`} data-testid="filter-lock-notif">
              <span>
                Filter aktif: hanya <b>{lockNames}</b> yang bisa diklik &amp; diedit.
              </span>
              <button
                type="button"
                aria-label="Matikan filter"
                title="Matikan filter"
                className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                onClick={() => {
                  setBeamView([]);
                  setExtraShow(extraShow.filter((k) => QUIET_EXTRA.includes(k)));
                  setPipeFilter(null);
                }}
                data-testid="filter-lock-off"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {/* Revisi 10 Des malam: notifikasi fitur Edit Struktur yang sedang aktif (tengah atas) + X untuk menonaktifkan. */}
          {structTool === 'cut' && !readOnly && !view3d && <CutBar cut={cut} mobile={mobile} hasPlot={plots2d.length > 0} onApply={finishCut} onClose={() => setStructTool(null)} />}
          {landEditOn && !landDocked && !view3d && canvasView === '2D' && <LandEditBar site={site} tool={landEdit} mobile={mobile} templates={structTemplates} onSite={onChange} onClose={closeLandEdit} />}
          {structTool && structTool !== 'cut' && structTool !== 'landEdit' && !readOnly && (() => {
            const T: Record<string, [string, string]> = {
              addRoom: ['Tambah Ruangan', mobile ? 'Sentuh denah, tarik sampai seukuran ruangan, lalu lepas' : 'Klik denah, tarik sampai seukuran ruangan, lalu lepas. Tahan Shift untuk kotak persegi'],
              addKP: ['Tambah Kolom', 'Klik dinding lokasi yang ingin diberi Kolom'],
              addSloof: ['Tambah Sloof', 'Pilih 2 titik lokasi yang ingin diberi Sloof'],
              addBeamInduk: ['Tambah Balok Induk', 'Pilih 2 titik lokasi yang ingin diberi Balok Induk'],
              addBeamAnak: ['Tambah Balok Anak', 'Pilih 2 titik lokasi yang ingin diberi Balok Anak'],
              addRing: ['Tambah Ring Balok', 'Pilih 2 titik lokasi yang ingin diberi Ring Balok'],
              addWallAnak: ['Tambah Balok Anak di Dinding', 'Pilih 2 titik, minimal satu di dalam dinding'],
              addWallGantung: ['Tambah Balok Gantung di Dinding', 'Pilih 2 titik, minimal satu di dalam dinding'],
              lisplang: ['Lisplang Beton', 'Klik tepi dak bergaris putus untuk memasang, klik lisplang untuk mengubahnya'],
              delBeam: [
                'Hapus Balok',
                !manualBeamKind(site, floor) && floors.some((x) => x > floor)
                  ? `Balok di atas ${floorLabel(floor)} ada di ${floorLabel(floors.filter((x) => x > floor).sort((a, b) => a - b)[0])}. Pindah ke lantai itu, lalu klik baloknya`
                  : 'Klik balok yang ingin dihapus (balok asli bisa dipulihkan lagi)',
              ],
              plint: ['Edit Plint', 'Klik garis plint yang ingin diedit, dihapus atau dipulihkan'],
              addPlint: ['Tambah Plint', 'Pilih 2 titik lokasi plint baru'],
            };
            const [name, how] = T[structTool] || [structTool, ''];
            return (
              <div className="absolute left-1/2 top-3 z-30 flex max-w-[min(36rem,90%)] -translate-x-1/2 items-center gap-3 rounded-card border border-yellow-400 bg-white px-3 py-2 text-xs text-slate-800 shadow-md" data-testid="struct-tool-notif">
                <span>
                  Fitur <b>{name}</b> sedang aktif. {sloofDraft ? 'Titik awal sudah dipilih, klik titik akhir.' : `${how}.`}
                </span>
                <button
                  type="button"
                  aria-label={`Nonaktifkan ${name}`}
                  title="Nonaktifkan fitur"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  onClick={() => {
                    setStructTool(null);
                    setSloofDraft(null);
                    setStructHint('');
                  }}
                  data-testid="struct-tool-off"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            );
          })()}
          {/* Kompas arah mata angin + input derajat; Revisi 14 Des: tombol ikon notifikasi & tutorial di bawahnya */}
          <div className="absolute right-3 top-3 z-10 flex flex-col items-end gap-2">
          <div className="flex items-center gap-2 rounded-card border border-slate-200 bg-white/95 px-2.5 py-2 shadow-md">
            <button
              type="button"
              onClick={() => setAngle(0)}
              title="Klik untuk mengembalikan tampilan denah ke 0°"
              className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100"
              aria-label="Kompas arah mata angin"
            >
              <svg viewBox="-22 -22 44 44" className="h-10 w-10">
                <g transform={`rotate(${angle + (site.north ?? 0)})`}>
                  <circle cx={0} cy={0} r={19} fill="none" stroke="#cbd5e1" strokeWidth={1} />
                  <polygon points="0,-16 4,-2 0,-5 -4,-2" fill="#ef4444" />
                  <polygon points="0,16 4,2 0,5 -4,2" fill="#94a3b8" />
                  <text transform={`rotate(${-angle - (site.north ?? 0)} 0 -11.5)`} x={0} y={-9.5} fontSize={6} fontWeight={700} textAnchor="middle" fill="#b91c1c">
                    U
                  </text>
                  <text transform={`rotate(${-angle - (site.north ?? 0)} 14 0.0)`} x={14} y={2} fontSize={5} fontWeight={600} textAnchor="middle" fill="#64748b">
                    T
                  </text>
                  <text transform={`rotate(${-angle - (site.north ?? 0)} 0 12.5)`} x={0} y={14.5} fontSize={5} fontWeight={600} textAnchor="middle" fill="#64748b">
                    S
                  </text>
                  <text transform={`rotate(${-angle - (site.north ?? 0)} -14 0.0)`} x={-14} y={2} fontSize={5} fontWeight={600} textAnchor="middle" fill="#64748b">
                    B
                  </text>
                </g>
              </svg>
            </button>
            <div className="flex flex-col gap-0.5">
              <span className="flex items-center gap-1 text-[0.6875rem] font-semibold text-slate-500">
                <Compass className="h-3 w-3" /> Putar denah
              </span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step={1}
                  min={0}
                  max={360}
                  aria-label="Derajat putaran denah"
                  value={angleDraft}
                  onChange={(e) => setAngleDraft(e.target.value)}
                  onBlur={commitAngleDraft}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitAngleDraft();
                  }}
                  className="h-8 w-16 rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900 focus:border-primary focus:outline-none"
                />
                <span className="text-xs font-bold text-slate-600">°</span>
              </div>
              {!mobile && !readOnly && site.rooms.length > 0 && (
                <button type="button" className="rounded text-left text-[0.6875rem] font-semibold text-sky-800 underline-offset-2 hover:underline" title="Atur arah asli fasad: putar kompasnya saja atau seluruh denahnya" onClick={() => { setSidebarTab('plot'); setSidebarOpen(true); }} data-testid="facing-open">
                  Fasad: {trueName(site, facadeOf(site))}
                </button>
              )}
            </div>
          </div>
          {mobile && !calcOpen && notifOpen !== 'help' && (
                <button
                  type="button"
                  onClick={() => (calcOpen ? closeCalc() : openCalc())}
                  className={`grid h-10 w-10 place-items-center rounded-full border shadow-md ${calcOpen ? 'border-[#141414] bg-[#141414] text-primary' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                  title="Kalkulator (K)"
                  aria-label="Kalkulator"
                  aria-expanded={calcOpen}
                  data-sheet-keep=""
                  data-testid="calc-btn"
                >
                  <Calculator className="h-5 w-5" />
                </button>
          )}
          {mobile && !rulerOn && notifOpen !== 'help' && (
                <button
                  type="button"
                  onClick={() => openRuler(!rulerOn)}
                  className={`grid h-10 w-10 place-items-center rounded-full border shadow-md ${rulerOn ? 'border-[#141414] bg-[#141414] text-primary' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                  title="Ukur jarak (U)"
                  aria-label="Ukur jarak"
                  aria-expanded={rulerOn}
                  data-sheet-keep=""
                  data-testid="measure-btn"
                >
                  <Ruler className="h-5 w-5" />
                </button>
          )}
          {mobile && notifOpen === 'help' && (
            <div ref={notifRef} className="contents">
              <HelpPanel stepCm={stepCm} joined={floorContacts.length} mobile view3d={canvasView === '3D'} onGuide={openGuide} onClose={() => setNotifOpen(null)} />
            </div>
          )}
          {!mobile && (
            <div ref={notifRef} className="flex flex-col items-end gap-1.5" data-testid="canvas-notif-buttons">
              {fixes.length > 0 && (
                <div className="relative flex items-center">
                  {notifOpen === 'fix' && (
                    <div className="absolute right-full top-0 mr-2 flex w-max max-w-[60vw] flex-wrap items-center gap-2 rounded-card border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 shadow-md" data-testid="notif-fix-panel">
                      <span>
                        <b>{fixes.length}</b> sisi berbeda dengan denah
                      </span>
                      {!readOnly && (
                        <button type="button" className={btnGhostSm} onClick={() => onChange(applySideFixes(site, fixes))}>
                          <Wand2 /> Samakan dengan denah
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifOpen((o) => (o === 'fix' ? null : 'fix'))}
                    className="relative grid h-10 w-10 place-items-center rounded-full border border-amber-300 bg-amber-50 text-amber-700 shadow-md hover:bg-amber-100"
                    title={`${fixes.length} sisi berbeda dengan denah`}
                    aria-label="Saran: sisi berbeda dengan denah"
                    aria-expanded={notifOpen === 'fix'}
                    data-testid="notif-fix-btn"
                  >
                    <AlertCircle className="h-5 w-5" />
                    <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-amber-500 px-1 text-[0.625rem] font-bold text-white">{fixes.length}</span>
                  </button>
                </div>
              )}
              <div className="relative flex items-center">
                {notifOpen === 'help' && (
                  <div className="absolute right-full top-0 mr-2">
                    <HelpPanel stepCm={stepCm} joined={floorContacts.length} mobile={false} view3d={canvasView === '3D'} onGuide={openGuide} onClose={() => setNotifOpen(null)} />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => (o === 'help' ? null : 'help'))}
                  className="grid h-10 w-10 place-items-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-md hover:bg-slate-50"
                  title="Tutorial singkat"
                  aria-label="Tutorial singkat"
                  aria-expanded={notifOpen === 'help'}
                  data-testid="notif-help-btn"
                >
                  <GraduationCap className="h-5 w-5" />
                </button>
              </div>
              <button
                  type="button"
                  onClick={() => (calcOpen ? closeCalc() : openCalc())}
                  className={`grid h-10 w-10 place-items-center rounded-full border shadow-md ${calcOpen ? 'border-[#141414] bg-[#141414] text-primary' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                  title="Kalkulator (K)"
                  aria-label="Kalkulator"
                  aria-expanded={calcOpen}
                  data-sheet-keep=""
                  data-testid="calc-btn"
                >
                  <Calculator className="h-5 w-5" />
                </button>
              <button
                  type="button"
                  onClick={() => openRuler(!rulerOn)}
                  className={`grid h-10 w-10 place-items-center rounded-full border shadow-md ${rulerOn ? 'border-[#141414] bg-[#141414] text-primary' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                  title="Ukur jarak (U)"
                  aria-label="Ukur jarak"
                  aria-expanded={rulerOn}
                  data-sheet-keep=""
                  data-testid="measure-btn"
                >
                  <Ruler className="h-5 w-5" />
                </button>
            </div>
          )}
          </div>

          {tplPlace && !readOnly && canvasView !== 'TAMPAK' && <TemplateBar place={tplPlace} mobile={mobile} onPose={(p) => putTemplate(tplPlace.t, tplPlace.base, tplPlace.floor, p)} onCancel={cancelTemplate} onDone={doneTemplate} />}
          {opnType && (opnAim || opnPick) && canvasView !== 'TAMPAK' && <OpeningDropNote t={opnType} spot={opnSpot} />}
          {elOn && !elOff && <ElecDropNote a={elOn} spot={elSpot} onDone={elPick ? () => pickEl(null) : undefined} />}
          {wallCycleMsg && !(opnType && (opnAim || opnPick)) && (
            <div className="pointer-events-none absolute left-1/2 top-14 z-20 -translate-x-1/2 rounded-full bg-slate-900/85 px-3 py-1.5 text-xs font-semibold text-white shadow" data-testid="wall-cycle-msg">
              {wallCycleMsg}
            </div>
          )}
          {pasteAt && !view3d && (
            <div className="absolute z-40 -translate-x-1/2 -translate-y-full pb-3" style={{ left: `clamp(5.5rem, ${pasteAt.x}px, calc(100% - 5.5rem))`, top: Math.max(60, pasteAt.y) }}>
              <button
                type="button"
                className="inline-flex min-h-[44px] max-w-[11rem] items-center gap-2 rounded-control border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 shadow-lg active:bg-slate-100"
                onClick={() => {
                  pasteNow(pasteAt.at);
                  setPasteAt(null);
                }}
                data-testid="paste-float"
              >
                <ClipboardPaste className="h-4 w-4 shrink-0 text-primary" /> <span className="truncate">Paste {pasteAt.label}</span>
              </button>
            </div>
          )}
          {liftHint && !pasteAt && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full bg-slate-900/85 px-3 py-1.5 text-xs font-semibold text-white shadow" data-testid="lift-hint">
              Objek diangkat, geser untuk memindahkan
            </div>
          )}
          {structBelow && !readOnly && !view3d && <StructBottomBar menus={structMenus(structProps)} panelRef={leftPanelRef} />}
          {/* Kontrol Zoom */}
          {mobile ? (
            <div className="absolute bottom-3 right-3 z-10 flex items-center gap-0.5 rounded-card border border-slate-200 bg-white/95 p-1 shadow-md" data-testid="zoom-card">
              {/* Revisi 11 Des: zoom mobile kembali horizontal */}
              <button type="button" className={btnGhostSm} onClick={() => setZoom((z) => Math.max(0.25, Math.round((z / 1.2) * 100) / 100))} title="Zoom Out" aria-label="Zoom Out">
                <ZoomOut />
              </button>
              <span className="min-w-[2.6rem] text-center text-[0.6875rem] font-bold tabular-nums text-slate-700">{Math.round(zoom * 100)}%</span>
              <button type="button" className={btnGhostSm} onClick={() => setZoom((z) => Math.min(8, Math.round(z * 1.2 * 100) / 100))} title="Zoom In" aria-label="Zoom In">
                <ZoomIn />
              </button>
              <button type="button" className={btnGhostSm} onClick={resetView} title="Reset zoom, posisi & rotasi" aria-label="Reset">
                <RotateCcw />
              </button>
            </div>
          ) : (
          <div data-testid="zoom-card" className="absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-card border border-slate-200 bg-white/95 p-1 shadow-md">
              <button type="button" className={btnGhostSm} onClick={() => setZoom((z) => Math.max(0.25, Math.round((z / 1.2) * 100) / 100))} title="Zoom Out">
                <ZoomOut />
              </button>
              <span className="min-w-[3.2rem] text-center text-xs font-bold tabular-nums text-slate-700">{Math.round(zoom * 100)}%</span>
              <button type="button" className={btnGhostSm} onClick={() => setZoom((z) => Math.min(8, Math.round(z * 1.2 * 100) / 100))} title="Zoom In">
                <ZoomIn />
              </button>
              <button type="button" className={btnGhostSm} onClick={resetView} title="Reset zoom, posisi & rotasi">
                <RotateCcw /> Reset
              </button>
            </div>
          )}

          {/* Banner info & Inspektor Bukaan bawah-kiri */}
          {/* Revisi 17 Des: di HP, Edit Kolom tampil sebagai panel bawah selebar layar. */}
          {/* Revisi 3D 17 Des: di mode 3D, inspektor bukaan tampil di atas kanvas 3D (z-40). */}
          {/* Revisi 22 Des #2: inspektor bukaan di HP = panel bawah selebar layar yang bisa digulir; di komputer dibatasi tinggi kanvas. */}
          <div ref={leftPanelRef} hidden={elevView && !elevDetail} style={elevView && !elevDetail ? { display: 'none' } : undefined} className={mobile && selectedColumn ? 'pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col gap-1.5' : mobile && selectedOp ? `pointer-events-none absolute inset-x-0 bottom-0 ${view3d ? 'z-40' : 'z-30'} flex max-h-[60%] flex-col gap-1.5` : `pointer-events-none absolute bottom-3 left-3 ${view3d ? 'z-40' : 'z-10'} flex max-w-[calc(100%-13rem)] ${selectedOp ? 'max-h-[calc(100%-1.5rem)]' : ''} flex-col gap-1.5`}>
            {selectedOp && (
              <div
                className={`pointer-events-auto flex min-h-0 w-full flex-col gap-2 overflow-y-auto overscroll-contain border border-sky-200 bg-white/95 p-3 text-xs shadow-lg ${mobile ? 'rounded-t-card' : 'max-w-md rounded-card'}`}
                data-testid="opening-inspector"
              >
                <div className="sticky -top-3 z-10 -mx-3 -mt-3 flex shrink-0 items-center justify-between gap-2 bg-white px-3 pb-1 pt-3">
                  <div className="min-w-0">
                    <span className="font-bold text-slate-900">
                      {selectedOp.type.code} · {selectedOp.type.name}
                    </span>
                    <span className="ml-1.5 text-slate-500">
                      ({names.get(selectedOp.room_id)} · {(() => { const ro = rooms.find((r) => r.id === selectedOp.room_id); return (ro ? roomSideLabels(ro, site)[selectedOp.side] : SIDE_NAMES[selectedOp.side]) ?? ''; })()})
                    </span>
                  </div>
                  <div className={`flex shrink-0 items-center ${mobile ? 'gap-2' : 'gap-0.5'}`}>
                    {!readOnly && selectedOp.opening_idx >= 0 && (() => {
                      const what = pickedOps.length > 1 ? `Hapus ${pickedOps.length} jendela` : `Hapus ${opNoun(selectedOp)}`;
                      return (
                        <button type="button" aria-label={what} title={what} className={`grid ${mobile ? 'h-9 w-9' : 'h-7 w-7'} place-items-center rounded text-red-500 hover:bg-red-50 hover:text-red-700`} onClick={() => deleteOps(pickedOps.length > 1 ? pickedOps : [selectedOp])} data-testid="opening-delete">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      );
                    })()}
                    <button type="button" aria-label="Tutup inspektor bukaan" className={`grid ${mobile ? 'h-9 w-9' : 'h-7 w-7'} place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700`} onClick={() => setSelectedOpKey(null)}>
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {!readOnly && selectedOp.type.kind === 'JENDELA' && selectedOp.opening_idx >= 0 && (
                  <WindowGroupCard
                    picked={pickedOps.length ? pickedOps : [selectedOp]}
                    group={opGroup}
                    multi={opMulti}
                    mobile={mobile}
                    onMulti={(on) => {
                      setOpMulti(on);
                      setMultiOps(on ? (opGroup.length ? opGroup : [selectedOp]).map(opKey) : []);
                    }}
                    onGroup={() => {
                      onChange(groupWindows(site, pickedOps, 0, rabUid()));
                      setOpMulti(false);
                      setMultiOps([]);
                    }}
                    onGap={(m) => onChange(groupWindows(site, opGroup, m, selectedOp.group!))}
                    onUngroup={() => onChange(ungroupWindows(site, opGroup))}
                  />
                )}
                {extraShow.includes('GANTUNG') && <RebarMore site={site} e={lintelEl(site, floor, selectedOp)} readOnly={!!readOnly} onSite={onChange} />}

                {(() => {
                  const wallLen = Math.max(0, selectedOp.wall_b - selectedOp.wall_a);
                  const w = Math.max(0.1, selectedOp.b - selectedOp.a);
                  const fromA = Math.max(0, Math.round((selectedOp.a - selectedOp.wall_a) * 1000) / 1000);
                  const fromB = Math.max(0, Math.round((selectedOp.wall_b - selectedOp.b) * 1000) / 1000);
                  // Sisi ruangan diputar bisa berawal di ujung b (Tahap 3): "awal" = titik awal sisi.
                  const dStart = selectedOp.rev ? fromB : fromA;
                  const dEnd = selectedOp.rev ? fromA : fromB;
                  const maxOff = Math.max(0, wallLen - w);
                  const roomObj = rooms.find((r) => r.id === selectedOp.room_id);
                  const setOff = (off: number) => {
                    const clamped = Math.max(0, Math.min(maxOff, Math.round(off * 1000) / 1000));
                    onChange(patchOpeningPlacement(site, selectedOp.room_id, selectedOp.opening_idx, selectedOp.unit_idx, { offset: clamped }));
                  };
                  return (
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        <label className="flex flex-col gap-0.5 text-[0.6875rem] font-semibold text-slate-600">
                          Dari awal (m)
                          <DraftNumber
                            value={dStart}
                            decimals={2}
                            disabled={readOnly}
                            aria-label="Jarak dari awal dinding"
                            onCommit={(v) => setOff(v)}
                            className="h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5 text-[0.6875rem] font-semibold text-slate-600">
                          Dari akhir (m)
                          <DraftNumber
                            value={dEnd}
                            decimals={2}
                            disabled={readOnly}
                            aria-label="Jarak dari akhir dinding"
                            onCommit={(v) => setOff(maxOff - v)}
                            className="h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5 text-[0.6875rem] font-semibold text-slate-600">
                          Step geser (cm)
                          <DraftNumber
                            value={stepCm}
                            disabled={readOnly}
                            aria-label="Step geser cm"
                            onCommit={(v) => onChange({ ...site, opening_step_cm: Math.max(1, Math.min(100, Math.round(v) || 10)) })}
                            className="h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900"
                          />
                        </label>
                      </div>

                      {!readOnly && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button type="button" className={btnGhostSm} onClick={() => setOff(dStart - stepM)} title={`Geser -${stepCm} cm`}>
                            <MoveHorizontal /> -{stepCm}cm
                          </button>
                          <button type="button" className={btnGhostSm} onClick={() => setOff(dStart + stepM)} title={`Geser +${stepCm} cm`}>
                            <MoveHorizontal /> +{stepCm}cm
                          </button>
                          <button
                            type="button"
                            className={btnGhostSm}
                            onClick={() =>
                              onChange(
                                patchOpeningPlacement(site, selectedOp.room_id, selectedOp.opening_idx, selectedOp.unit_idx, {
                                  hand: selectedOp.hand === 'LEFT' ? 'RIGHT' : 'LEFT',
                                })
                              )
                            }
                          >
                            <FlipHorizontal2 /> {isCustom(selectedOp.type) || (isUneven(selectedOp.type) && selectedOp.type.door_variant !== 'SLIDING') ? 'Cermin' : selectedOp.hand === 'LEFT' ? 'Kiri' : 'Kanan'}
                          </button>
                          {!isCustom(selectedOp.type) && (
                          <button
                            type="button"
                            className={btnGhostSm}
                            onClick={() =>
                              onChange(
                                patchOpeningPlacement(site, selectedOp.room_id, selectedOp.opening_idx, selectedOp.unit_idx, {
                                  dir: selectedOp.dir === 'IN' ? 'OUT' : 'IN',
                                })
                              )
                            }
                          >
                            <ArrowLeftRight /> {selectedOp.dir === 'IN' ? 'Ke Dalam' : 'Ke Luar'}
                          </button>
                          )}
                          {roomObj && selectedOp.opening_idx >= 0 && (
                            <select
                              aria-label="Pindah sisi dinding bukaan"
                              value={selectedOp.side}
                              onChange={(e) => {
                                const ns = Number(e.target.value) as number;
                                onChange(moveOpeningToSide(site, selectedOp.room_id, selectedOp.opening_idx, selectedOp.unit_idx, ns));
                                setSelectedOpKey(null);
                              }}
                              className="h-8 rounded-control border border-slate-200 bg-white px-1.5 text-xs font-medium text-slate-700"
                            >
                              {roomSideLabels(roomObj, site).map((nm, i) => (
                                <option key={i} value={i} disabled={roomObj.sides[i] === 'TERBUKA' && selectedOp.type.kind !== 'PAGAR'}>
                                  {nm}
                                </option>
                              ))}
                            </select>
                          )}
                          {!selectedOp.is_auto && (
                            <button
                              type="button"
                              className={btnGhostSm}
                              onClick={() => onChange(patchOpeningPlacement(site, selectedOp.room_id, selectedOp.opening_idx, selectedOp.unit_idx, { resetOffset: true }))}
                            >
                              Tengah
                            </button>
                          )}
                        </div>
                      )}
                      <div className="text-[0.6875rem] text-slate-500">
                        Acuan jarak diukur dari <b>tepi luar kusen</b> (panjang sisi: {fmt2(wallLen)} m, lebar bukaan: {fmt2(w)} m).
                      </div>
                    </>
                  );
                })()}
                <OpeningSizeNote t={selectedOp.type} />
                {isPlainDoor(selectedOp.type) && selectedOp.opening_idx >= 0 && <DoorHandleCard key={opKey(selectedOp)} site={site} op={selectedOp} readOnly={readOnly} onSave={onChange} />}
                {/* Revisi 17 Des: elevasi & ambang atas per jendela (bukan per tipe) — jendela bisa ditumpuk vertikal. */}
                {selectedOp.type.kind === 'JENDELA' && selectedOp.opening_idx >= 0 && (() => {
                  const own = selectedOp.sill != null;
                  const sill = own ? selectedOp.sill! : windowSill(site, selectedOp.type);
                  const hh = holeH(selectedOp.type);
                  const put = (v: number | undefined) => onChange(patchOpeningPlacement(site, selectedOp.room_id, selectedOp.opening_idx, selectedOp.unit_idx, { sill: v }));
                  return (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2" data-testid="opening-elev">
                      <label className="inline-flex items-center gap-1 font-semibold text-slate-700" title="Sisi bawah bolongan jendela ini dari lantai jadi">
                        Elevasi
                        <DraftNumber value={Math.round(sill * 100)} disabled={readOnly} onCommit={(v) => put(Math.max(0, v) / 100)} className="h-8 w-14 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold" aria-label="Elevasi jendela ini (cm)" data-testid="op-sill" />
                        cm
                      </label>
                      <label className="inline-flex items-center gap-1 font-semibold text-slate-700" title="Sisi atas bolongan jendela ini dari lantai jadi">
                        Ambang atas
                        <DraftNumber value={Math.round((sill + hh) * 100)} disabled={readOnly} onCommit={(v) => put(Math.max(0, v / 100 - hh))} className="h-8 w-14 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold" aria-label="Ambang atas jendela ini (cm)" data-testid="op-head" />
                        cm
                      </label>
                      <button
                        type="button"
                        disabled={readOnly || !own}
                        className={`min-h-[32px] rounded-full border px-2.5 font-semibold ${!own ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                        onClick={() => put(undefined)}
                        title="Kembali ke elevasi tipe jendela (tab Bukaan & Pagar)"
                        data-testid="op-sill-type"
                      >
                        Ikut tipe
                      </button>
                      <span className="w-full text-[0.6875rem] text-slate-500">Jendela lain di dinding yang sama boleh ditumpuk di posisi yang sama dengan elevasi berbeda. Shift + klik jendela untuk memilih yang bertumpuk.</span>
                    </div>
                  );
                })()}
                {/* Revisi 22 Des #2: elevasi kaki pagar di bolongan dinding. 29 Des: pintu garasi juga. */}
                {(selectedOp.type.kind === 'PAGAR' || isGarage(selectedOp.type)) && selectedOp.opening_idx >= 0 && (() => {
                  const ev = gateElev(site, selectedOp, d.pos, floorBases(site));
                  const put = (v: number | undefined) => onChange(patchOpeningPlacement(site, selectedOp.room_id, selectedOp.opening_idx, selectedOp.unit_idx, { elev: v }));
                  return (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2" data-testid="gate-elev">
                      <label className="inline-flex items-center gap-1 font-semibold text-slate-700" title="Kaki pagar dari ±0,00 lantai ini (boleh minus)">
                        Elevasi {selectedOp.type.kind === 'PAGAR' ? 'pagar' : 'pintu garasi'}
                        <DraftNumber value={Math.round(ev.z * 1000) / 10} decimals={1} allowNegative disabled={readOnly} onCommit={(v) => put(v / 100)} className="h-8 w-16 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold" aria-label="Elevasi pagar (cm)" data-testid="gate-elev-in" />
                        cm
                      </label>
                      <button type="button" disabled={readOnly || ev.auto} className={`min-h-[32px] rounded-full border px-2.5 font-semibold ${ev.auto ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`} onClick={() => put(undefined)} data-testid="gate-elev-auto">
                        Ikut kelandaian lantai
                      </button>
                      {!!selectedOp.sink && (
                        <span className="w-full text-[0.6875rem] text-slate-500" data-testid="gate-sink">
                          Kaki {selectedOp.sink > 0 ? 'turun' : 'naik'} {(Math.round(Math.abs(selectedOp.sink) * 1000) / 10).toLocaleString('id-ID')} cm mengikuti lantai, ambang atasnya tetap. Tinggi menjadi {fmt2(selectedOp.type.height)} m (tipe {fmt2(selectedOp.type.height - selectedOp.sink)} m), juga di RAB.
                        </span>
                      )}
                    </div>
                  );
                })()}
                {/* Revisi 17 Des: Topian (kanopi beton) — hanya bukaan di dinding Luar. */}
                {(() => {
                  const ro = rooms.find((r) => r.id === selectedOp.room_id);
                  if (!ro || selectedOp.opening_idx < 0 || selectedOp.type.kind === 'PAGAR') return null;
                  const luar = ro.sides[selectedOp.side] === 'LUAR';
                  const cur = ro.openings?.[selectedOp.opening_idx]?.placements?.[selectedOp.unit_idx]?.topian;
                  const put = (tp: RabTopian | undefined) => onChange(patchOpeningPlacement(site, selectedOp.room_id, selectedOp.opening_idx, selectedOp.unit_idx, { topian: tp }));
                  return (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2" data-testid="opening-topian">
                      <label className={`inline-flex items-center gap-1.5 font-semibold ${luar ? 'text-slate-700' : 'text-slate-400'}`} title={luar ? 'Pelat beton di atas ambang atas bukaan, menonjol keluar' : 'Topian hanya untuk bukaan di dinding Luar'}>
                        <input type="checkbox" className="h-3.5 w-3.5 accent-primary" disabled={readOnly || !luar} checked={!!cur && !cur.box && luar} onChange={(e) => put(e.target.checked ? { depth: 0.6, ...(cur?.lamp ? { lamp: cur.lamp } : {}) } : undefined)} data-testid="topian-toggle" />
                        Topian
                      </label>
                      <label className={`inline-flex items-center gap-1.5 font-semibold ${luar ? 'text-slate-700' : 'text-slate-400'}`} title={luar ? 'Bingkai beton O, C, atau tidak simetris di sekeliling bukaan' : 'Kantilever hanya untuk bukaan di dinding Luar'}>
                        <input type="checkbox" className="h-3.5 w-3.5 accent-primary" disabled={readOnly || !luar} checked={!!cur?.box && luar} onChange={(e) => put(e.target.checked ? withBox(cur, presetBox('O', selectedOp.type.kind === 'PINTU')) : undefined)} data-testid="cant-toggle" />
                        Kantilever
                      </label>
                      {cur?.box && luar && (
                        <>
                          <CantControls site={site} op={selectedOp} pos={d.pos} readOnly={readOnly} onSite={onChange} />
                          {!cur.box.off?.includes('T') && <TopianLampControls site={site} op={selectedOp} pos={d.pos} readOnly={readOnly} onSite={onChange} />}
                        </>
                      )}
                      {cur && !cur.box && luar && (
                        <>
                          <label className="inline-flex items-center gap-1 text-slate-600">
                            Lebar keluar
                            <DraftNumber value={Math.round(cur.depth * 100)} disabled={readOnly} onCommit={(v) => v > 0 && put({ ...cur, depth: v / 100, ...(cur.pts ? { pts: cur.pts.map((q) => [q[0], Math.round(q[1] * (v / 100 / (cur.depth || 1)) * 1000) / 1000] as [number, number]) } : {}) })} className="h-8 w-14 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold" aria-label="Lebar topian keluar (cm)" data-testid="topian-depth" />
                            cm
                          </label>
                          <label className="inline-flex items-center gap-1 text-slate-600">
                            Tebal
                            <DraftNumber value={Math.round((cur.t ?? TOPIAN_T) * 100)} disabled={readOnly} onCommit={(v) => v > 0 && put({ ...cur, t: v / 100 })} className="h-8 w-12 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold" aria-label="Tebal topian (cm)" />
                            cm
                          </label>
                          <label className="inline-flex items-center gap-1 text-slate-600">
                            Jarak dari pintu/jendela
                            <DraftNumber value={Math.round((cur.gap ?? 0) * 100)} disabled={readOnly} onCommit={(v) => v >= 0 && put({ ...cur, gap: v > 0 ? v / 100 : undefined })} className="h-8 w-12 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold" aria-label="Jarak topian dari ambang atas pintu/jendela (cm)" data-testid="topian-gap" />
                            cm
                          </label>
                          {!cur.pts && <label className="inline-flex items-center gap-1 text-slate-600">
                            Lebih panjang tiap sisi
                            <DraftNumber value={Math.round((cur.side ?? TOPIAN_SIDE) * 100)} disabled={readOnly} onCommit={(v) => v >= 0 && put({ ...cur, side: v / 100 })} className="h-8 w-12 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold" aria-label="Topian lebih panjang tiap sisi (cm)" />
                            cm
                          </label>}
                          {!cur.pts && <TopianRadiusControls site={site} op={selectedOp} pos={d.pos} value={cur} readOnly={readOnly} onChange={put} />}
                          <TopianShapeControls site={site} op={selectedOp} pos={d.pos} value={cur} dot={topDot} readOnly={readOnly} onDot={setTopDot} onChange={put} onError={setTopErr} />
                          {topErr && <span className="w-full font-semibold text-red-600" role="alert" data-testid="topian-error">{topErr}</span>}
                          <TopianLampControls site={site} op={selectedOp} pos={d.pos} readOnly={readOnly} onSite={onChange} />
                        </>
                      )}
                      {!luar && <span className="text-[0.6875rem] text-slate-400">Hanya untuk dinding Luar.</span>}
                    </div>
                  );
                })()}
              </div>
            )}

            {structHint && !structTool && (
              <div className="pointer-events-auto rounded-control border border-amber-200 bg-amber-50/95 px-2.5 py-1 text-xs text-amber-900 shadow-sm" data-testid="struct-hint">
                {structHint}
              </div>
            )}

            {selectedBeam && (
              <BeamInspector
                beam={selectedBeam}
                info={<RebarMore site={site} e={beamRebar} readOnly={!!readOnly} onSite={onChange} />}
                defaults={editBeamDefaults(site, selectedBeam)}
                readOnly={readOnly}
                onPatch={(p) => {
                  const res = patchEditBeam(site, selectedBeam, p);
                  onChange(res.site);
                  setSelectedBeamId(res.id);
                }}
                onDelete={() => {
                  onChange(removeEditBeam(site, selectedBeam));
                  setSelectedBeamId(null);
                }}
                onRestore={
                  selectedBeam.key && !selectedBeam.auto
                    ? () => {
                        onChange(restoreEditBeam(site, selectedBeam));
                        setSelectedBeamId(null);
                      }
                    : undefined
                }
                onClose={() => setSelectedBeamId(null)}
              />
            )}
            {cgSel && <CornerPanel site={site} id={cgSel} floor={floor} readOnly={readOnly} onSite={onChange} onClose={() => setCgSel(null)} />}
            {bathOn && <BathPanel key={bathOn} site={site} id={bathOn} floor={floor} readOnly={readOnly} onSite={onChange} onSelect={setBathSel} onClose={() => setBathSel(null)} />}
            {archItem && <ArchPanel key={archItem.id} site={site} item={archItem} readOnly={readOnly} onSite={onChange} onSelect={setArchSel} onClose={() => setArchSel(null)} />}
            {rosterItem && <RosterPanel key={rosterItem.id} site={site} item={rosterItem} readOnly={readOnly} onSite={onChange} onSelect={setRosterSel} onClose={() => setRosterSel(null)} />}
            {(structTool === 'lisplang' || lispRun) && (
              <LisplangPanel
                site={site}
                floor={floor}
                floorLabel={floorName(site, floor)}
                upper={lispFloors(site)[0] ?? null}
                onFloor={(f) => {
                  onFloorChange(f);
                  setLispSel(null);
                }}
                runs={lispList}
                sel={lispRun}
                dot={lispDot}
                picking={structTool === 'lisplang'}
                readOnly={readOnly}
                toPlan={view3d ? undefined : toPlan}
                onAim={(p) => setLispAim((p && nearestLisp(lispList, p.x, p.y)?.key) || null)}
                onDrop={(shape, p) => {
                  const g = nearestLisp(lispList, p.x, p.y);
                  if (!g) return;
                  onChange(setLispSide(site, g.roomId, g.side, { on: true, shape }));
                  clearSelection();
                  setLispSel(g.key);
                }}
                onSelect={(k, dt) => {
                  setLispSel(k);
                  setLispDot(dt);
                }}
                onSite={onChange}
                onClose={() => {
                  setLispSel(null);
                  if (structTool === 'lisplang') {
                    setStructTool(null);
                    setStructHint('');
                  }
                }}
              />
            )}
            {wbBeam && (
              <WallBeamInspector
                info={structOn && <RebarMore site={site} e={rebarAt(site, floor, false, (wbBeam.x1 + wbBeam.x2) / 2, (wbBeam.y1 + wbBeam.y2) / 2).find((q) => q.kind === wbBeam.kind && !q.p.slab) ?? null} readOnly={!!readOnly} onSite={onChange} />}
                site={site}
                beam={wbBeam}
                hosts={wbHosts}
                readOnly={readOnly}
                onPatch={(p) => {
                  setStructHint('');
                  onChange({ ...site, wall_beams: site.wall_beams!.map((b) => (b.id === wbBeam.id ? { ...b, ...p } : b)) });
                }}
                onDelete={() => {
                  const rest = site.wall_beams!.filter((b) => b.id !== wbBeam.id);
                  onChange({ ...site, wall_beams: rest.length ? rest : undefined });
                  setWbSel(null);
                  setStructHint('');
                }}
                onClose={() => setWbSel(null)}
              />
            )}
            {xwRoom && xwWall && (
              <div className="pointer-events-auto max-h-[42dvh] w-[min(26rem,calc(100vw-1.5rem))] overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-1.5 shadow-lg" data-testid="extra-wall-inspector">
                <ExtraWallCard
                  room={xwRoom}
                  wall={xwWall}
                  title={`Dinding Tambahan · ${xwRoom.name}`}
                  readOnly={readOnly}
                  dot={xwSel?.dot}
                  seg={xwSel?.seg}
                  onPut={(w) => {
                    onChange(saveExtraWall(materialize(site), xwRoom.id, xwWall.id, w, d.pos));
                    if (!w) setXwSel(null);
                    else if ((w.pts?.length ?? 2) !== (xwWall.pts?.length ?? 2)) setXwSel((s) => (s ? { ...s, dot: null } : s));
                  }}
                  onClose={() => setXwSel(null)}
                />
              </div>
            )}
            {selLamp &&
              (() => {
                const lr = site.rooms.find((x) => x.id === selLamp.roomId);
                const lrc = d.pos.get(selLamp.roomId);
                const lg = lr?.lamps?.find((g) => g.id === selLamp.gid);
                const lop = selLamp.op ? d.openings.find((o) => topianLampKey(o) === selLamp.op) : null;
                if (!lr || !lrc || (!lg && !lop)) return null;
                return (
                  <div className="pointer-events-auto max-h-[42dvh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-1.5 shadow-lg" data-testid="lamp-inspector">
                    {lg ? (
                      <LampGroupCard site={site} room={lr} rc={lrc} group={lg} title={`${LAMP_META[lg.type].label} · ${lr.name}`} readOnly={readOnly} onSite={onChange} onClose={() => setLampSel(null)} />
                    ) : (
                      <div className="flex items-start gap-2 p-2">
                        <TopianLampControls site={site} op={lop!} pos={d.pos} readOnly={readOnly} onSite={onChange} />
                        <button type="button" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Tutup" onClick={() => setLampSel(null)}>
                          <X size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            {selElec && (
              <div className="pointer-events-auto max-h-[42dvh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-1.5 shadow-lg" data-testid="elec-inspector">
                <DeviceCard key={selElec.d.id} site={site} p={selElec} pos={d.pos} readOnly={readOnly} onSite={onChange} onClose={() => setElecSel(null)} onOpenPanel={setPanelPage} />
              </div>
            )}
            {pipeAcc && pipeAcc.q?.kind !== 'GROUND_TANK' && !pipeNetSel && (
              <div className="pointer-events-auto max-h-[52dvh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-1.5 shadow-lg" data-testid="pipe-acc-inspector">
                <PipeAccCard key={pipeFixSel} site={site} acc={pipeAcc} pos={d.pos} readOnly={!!readOnly} onSite={onChange} onSelect={setPipeFixSel} onClose={() => setPipeFixSel(null)} />
              </div>
            )}
            {pipeNetSel && (
              <div className="pointer-events-auto max-h-[52dvh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-1.5 shadow-lg empty:hidden" data-testid="pipe-net-inspector">
                <PipeNetCard key={pipeNetSel} site={site} sel={pipeNetSel} pos={d.pos} paths={pipePaths} path={pipePath} onPath={setPipeRoute} readOnly={!!readOnly} more={pipeMore} multi={pipeMulti} onMulti={setPipeMulti} onMore={setPipeMore} error={pipeNetErr} note={pipeNote} onError={(t) => (setPipeNetErr(t), setPipeNote(''))} onRemove={() => removePipe(pipeNetSel, pipeAt)} onBranch={() => startPipeAdd(pipeNetSel, view3d ? null : pipeAt)} onDrop={(id) => (onChange(removeAdded(site, id)), setPipeNetSel(null))} onSite={onChange} onSelect={(k) => (setPipeNetSel(k), setPipeNote(''), setPipeMore([]), setPipeMulti(false))} onClose={() => (setPipeNetSel(null), setPipeNetErr(''))} />
              </div>
            )}
            {cabOn && cableSel(site, cabOn.sel) && (
              <div className={`pointer-events-auto ${mobile ? 'max-h-[48dvh]' : 'max-h-[70dvh]'} w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-1.5 shadow-lg`} data-testid="cable-card">
                <CableCard site={site} sel={cabOn.sel} near={cabOn.keys} paths={cabPaths} path={cabPath} onPath={setCabTo} onSel={(k) => setCabPick({ ...cabOn, sel: k })} onClose={() => setCabPick(null)} />
              </div>
            )}
            {rebarSel && rebarPick && (
              <div className={`pointer-events-auto ${mobile ? 'max-h-[48dvh]' : 'max-h-[70dvh]'} w-[min(23rem,calc(100vw-1.5rem))] overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-1.5 shadow-lg`} data-testid="rebar-info-card">
                <RebarInfoCard
                  site={site}
                  keys={rebarPick.keys}
                  sel={rebarPick.sel}
                  readOnly={!!readOnly}
                  onSel={(k) => setRebarPick({ ...rebarPick, sel: k })}
                  onSite={onChange}
                  onEdit={
                    !rebarSel.s.b && rebarSel.floor === floor && columnAt(rebarSel.s.a)
                      ? () => {
                          const c = columnAt(rebarSel.s.a)!;
                          clearSelection();
                          onShowStructChange(true);
                          setSelectedCol([c.x, c.y]);
                        }
                      : rebarAcol
                        ? () => {
                            clearSelection();
                            onShowStructChange(true);
                            setAcolSel(acolKey(rebarAcol));
                          }
                        : undefined
                  }
                  onClose={() => setRebarPick(null)}
                />
              </div>
            )}
            {parGhost && parOff.length > 0 && !readOnly && (
              <div className="pointer-events-auto flex w-full max-w-md flex-wrap items-center gap-1.5 rounded-card border border-amber-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="par-col-restore-card">
                <span className="flex-1 font-semibold text-slate-700">{parOff.length} Kolom Praktis parapet otomatis di lantai ini dihapus atau diganti.</span>
                <button type="button" className={btnGhostSm} onClick={() => { onChange(restoreParapetCols(site, floor)); setParGhost(false); }} data-testid="par-col-restore">
                  <Undo2 /> Kembalikan semua
                </button>
                <button type="button" aria-label="Tutup" className="grid h-7 w-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => setParGhost(false)}>
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {ghostBeam && !readOnly && (
              <div className="pointer-events-auto flex w-full max-w-md flex-wrap items-center gap-2 rounded-card border border-slate-200 bg-white/95 p-3 text-xs shadow-lg" data-testid="beam-ghost-panel">
                <span className="flex-1 font-semibold text-slate-700">{ghostBeam.kind === 'SLOOF' ? 'Sloof' : ghostBeam.kind === 'RING' ? 'Ring Balok' : 'Balok Induk'} asli ini sudah dihapus.</span>
                <button
                  type="button"
                  className={btnGhostSm}
                  onClick={() => {
                    onChange(restoreEditBeam(site, ghostBeam));
                    setGhostBeamId(null);
                  }}
                  data-testid="beam-restore"
                >
                  <RotateCcw /> Pulihkan
                </button>
                <button type="button" aria-label="Tutup" className="grid h-7 w-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => setGhostBeamId(null)}>
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {selectedColumn && (
              <ColumnInspector
                key={colId(selectedColumn)}
                sheet={mobile}
                col={selectedColumn}
                infoFirst={structOn}
                info={(() => {
                  const e = rebarAt(site, floor, false, selectedColumn.x, selectedColumn.y).find((q) => !q.s.b);
                  return e && <RebarInfo site={site} e={e} readOnly={!!readOnly} onSite={onChange} />;
                })()}
                rebar={columnRebar(site, selectedColumn)}
                rebarSpec={specText({ ...rebarSpec(site, selectedColumn.kind), ...columnBegel(site, selectedColumn) })}
                lowest={floor === lowestFloor}
                readOnly={readOnly}
                templates={structTemplates}
                defaults={columnDims(structureOf(site), { kind: selectedColumn.kind })}
                footAnchor={floor === lowestFloor && selectedColumn.kind === 'K1' ? footCenter(site, structureOf(site), selectedColumn).anchor : undefined}
                stepCm={stepCm}
                onStepCm={(v) => onChange({ ...site, opening_step_cm: v })}
                onPatch={(p) => {
                  if (p.x != null && p.y != null) {
                    const w = snapToWallOrOpen(site, floor, p.x, p.y, 0.5, d.pos);
                    if (!w) {
                      setStructHint('Kolom harus menempel di as dinding: geser lebih dekat ke dinding.');
                      return;
                    }
                    setStructHint('');
                    onChange(moveAttachedToColumn(patchColumn(site, floor, selectedColumn, { ...p, x: w.x, y: w.y }), floor, [selectedColumn.x, selectedColumn.y], [w.x, w.y]));
                    setSelectedCol([w.x, w.y]);
                    return;
                  }
                  onChange(patchColumn(site, floor, selectedColumn, p));
                  if (p.removed) setSelectedCol(null);
                }}
                onClearPar={(all) => {
                  onChange(removeParapetCols(site, all ? parapetCols(site, floor, d.pos) : [selectedColumn]));
                  setSelectedCol(null);
                }}
                onReset={() => onChange(setColumnKind(site, floor, selectedColumn.key?.x ?? selectedColumn.x, selectedColumn.key?.y ?? selectedColumn.y, selectedColumn.suggested || selectedColumn.kind))}
                onClose={() => setSelectedCol(null)}
                onAttach={
                  floor > lowestFloor && lowerCols.length
                    ? () => {
                        const near = lowerCols.map((c) => ({ c, d: Math.hypot(c.x - selectedColumn.x, c.y - selectedColumn.y) })).sort((a, b) => a.d - b.d)[0];
                        const w = near && near.d <= 1.5 ? snapToWall(site, floor, near.c.x, near.c.y, 0.15) : null;
                        if (!w) {
                          setStructHint('Tidak ada kolom lantai bawah di dekat kolom ini yang berada di as dinding lantai ini.');
                          return;
                        }
                        setStructHint('');
                        onChange(moveAttachedToColumn(patchColumn(site, floor, selectedColumn, { x: w.x, y: w.y }), floor, [selectedColumn.x, selectedColumn.y], [w.x, w.y]));
                        setSelectedCol([w.x, w.y]);
                      }
                    : undefined
                }
              />
            )}

            {selAcol && (
              <AreaColumnInspector
                col={selAcol}
                size={columnDims(structureOf(site), { kind: 'K1' })}
                readOnly={!!readOnly}
                onDelete={(all) => {
                  onChange(removeAreaColumn(site, selAcol, all));
                  setAcolSel(null);
                }}
                onClose={() => setAcolSel(null)}
              />
            )}

            {selectedPlint && (
              <PlintInspector
                seg={selectedPlint}
                readOnly={readOnly}
                onToggleRemoved={() => {
                  const cur = site.plint_removed || [];
                  const next = cur.includes(selectedPlint.key) ? cur.filter((k) => k !== selectedPlint.key) : [...cur, selectedPlint.key];
                  onChange({ ...site, plint_removed: next.length ? next : undefined });
                }}
                onEdit={(g) => {
                  onChange({ ...site, plint_added: (site.plint_added || []).map((m) => (m.id === selectedPlint.manual_id ? { ...m, ...g } : m)) });
                }}
                onDelete={() => {
                  const rest = (site.plint_added || []).filter((m) => m.id !== selectedPlint.manual_id);
                  onChange({ ...site, plint_added: rest.length ? rest : undefined });
                  setSelectedPlintKey(null);
                }}
                onClose={() => setSelectedPlintKey(null)}
              />
            )}



          </div>



          <svg
            ref={svgRef}
            data-shot-keep=""
            viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
            className="block h-full w-full touch-none select-none"
            data-lock={lockOn && !canvasMode ? '' : undefined}
            onPointerDownCapture={(e) => {
              startPasteHold(e);
              if (extraFinger(e)) {
                e.stopPropagation();
                endHold();
                return;
              }
              // 27 Des: Shift + klik dots (atau alat Pilih Dots) = pilih banyak dots. Dots yang sudah terpilih diurus lapisannya sendiri.
              if (dotsOk && e.button === 0 && !e.ctrlKey && !e.metaKey && !xHeldRef.current && (e.shiftKey || dotTool)) {
                const h = dotAt(e.clientX, e.clientY, e.pointerType === 'touch');
                if (h && !dotRefs.includes(h.ref)) {
                  e.stopPropagation();
                  e.preventDefault();
                  setMultiRoomIds([]);
                  toggleDot(h.ref);
                  return;
                }
                // Meleset sedikit dari dots tidak mengganti pilihan jadi ruangan.
                if (!h && e.shiftKey && dotRefs.length) {
                  e.stopPropagation();
                  return;
                }
              }
              // 27 Des: Shift + klik di atas lampu, saklar, atau perabot = pilih ruangannya.
              if (e.shiftKey && e.button === 0 && !readOnly && !structTool && !canvasMode && /^(lamp-hit|elec-hit|furn-object)$/.test((e.target as Element).closest?.('[data-testid]')?.getAttribute('data-testid') || '')) {
                const q = toWorld(e.clientX, e.clientY);
                const r = rooms.find((x) => {
                  const rc = d.pos.get(x.id);
                  return !!rc && !x.view_hidden && pointInPoly(roomPolyOf(x, rc), q.x, q.y);
                });
                if (r) return beginRoomDown(e, r);
              }
              // QA 18 Des: Shift + klik kanan = menu mode tumpuan balok (kolom lantai ini / kolom lantai bawah / bebas).
              if (e.pointerType === 'mouse' && e.button === 2 && e.shiftKey && !readOnly) {
                e.stopPropagation();
                e.preventDefault();
                const box = canvasBoxRef.current?.getBoundingClientRect();
                if (box) setAttachMenu({ left: toCssPx(e.clientX - box.left) + 8, top: toCssPx(e.clientY - box.top) + 8 });
                return;
              }
              if (attachMenu) setAttachMenu(null);
              // Desktop 10 Des: klik & tahan roda scroll (tombol tengah) = geser denah, di atas objek apa pun.
              if (e.pointerType === 'mouse' && e.button === 1) {
                e.stopPropagation();
                e.preventDefault();
                try {
                  (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                } catch {
                  /* abaikan */
                }
                setDrag({ kind: 'pan', startX: e.clientX, startY: e.clientY, panX: panLive.current.x, panY: panLive.current.y });
                return;
              }
              // Mobile 10 Des: sentuhan di objek → geser denah dulu; tahan ±0,4 dtk untuk mengangkat objek.
              if (e.pointerType === 'touch' && !replayRef.current && !canvasMode && !placingNote) {
                const obj = (e.target as Element).closest?.('[data-testid]');
                // Tab Finishing: furnitur & railing langsung bisa diseret tanpa menahan dulu.
                const direct = sidebarTab === 'finish' && /^(furn-object|rail-span|rail-dot)$/.test(obj?.getAttribute('data-testid') || '') || /^(xw-(dot|plus)|tpl-frame-hit|dot-pick|group-(anchor|rotate))$/.test(obj?.getAttribute('data-testid') || '');
                const onBeam = obj === e.currentTarget && beamEdit.list.length > 0 && !structTool && !!beamHitAt(toWorld(e.clientX, e.clientY), 0.25);
                if (obj && !direct && (onBeam || (obj !== e.currentTarget && e.currentTarget.contains(obj)))) {
                  e.stopPropagation();
                  e.preventDefault();
                  endHold();
                  const svg = e.currentTarget as Element;
                  try {
                    svg.setPointerCapture?.(e.pointerId);
                  } catch {
                    /* abaikan */
                  }
                  setDrag({ kind: 'pan', startX: e.clientX, startY: e.clientY, panX: panLive.current.x, panY: panLive.current.y });
                  const h = { id: e.pointerId, x: e.clientX, y: e.clientY, target: e.target as Element, lifted: false, timer: 0 };
                  h.timer = window.setTimeout(() => {
                    if (holdRef.current !== h) return;
                    h.lifted = true;
                    setDrag(null);
                    try {
                      navigator.vibrate?.(15);
                    } catch {
                      /* abaikan */
                    }
                    setLiftHint(true);
                    window.setTimeout(() => setLiftHint(false), 1200);
                    replayPointer('pointerdown', h);
                    touchTapRef.current = null; // tap-hold tidak membuka panel pengaturan
                  }, HOLD_MS);
                  holdRef.current = h;
                  return;
                }
              }
              // Notulen 02: klik balok manual (tanpa alat aktif) = buka inspektor balok P × L × T.
              // Notulen 02 revisi: balok/ring balok hanya bisa diedit bila filternya (Tampilan) aktif, seperti sloof.
              // Update 22 Des: berlaku juga untuk balok, ring, dan sloof asli buatan sistem.
              if (!readOnly && !canvasMode && !structTool && !xHeldRef.current && e.button === 0 && !e.ctrlKey && !e.metaKey && beamEdit.list.length > 0) {
                const p = toWorld(e.clientX, e.clientY);
                const tid0 = (e.target as Element).closest?.('[data-testid]')?.getAttribute('data-testid');
                const hit = tid0 === 'beam-dot' || tid0 === 'dot-pick' || (tid0 === 'plan-column' && extraShow.includes('KOLOM')) ? undefined : beamHitAt(p, e.pointerType === 'touch' ? 0.25 : 0.15);
                if (hit) {
                  e.stopPropagation();
                  clearSelection();
                  setSelectedBeamId(hit.id);
                  if (hit.fixed) return;
                  // QA 18 Des: seret balok = geser kedua ujung sekaligus (seperti sisi dinding ruangan).
                  try {
                    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                  } catch {
                    /* abaikan */
                  }
                  setDrag({ kind: 'beamLine', id: hit.id, sx: p.x, sy: p.y, dx: 0, dy: 0, moved: false });
                  return;
                }
              }
              // Notulen 02 (A.2): X + klik kiri di dinding menang atas kolom/sloof/dinding di atasnya (kecuali titik).
              const tid = (e.target as Element).closest?.('[data-testid]')?.getAttribute('data-testid');
              if (!canvasMode && !lockOn && tid !== 'plan-vertex' && tid !== 'inner-dot' && !tid?.startsWith('xw-') && trySplitEdge(e)) e.preventDefault();
            }}
            onPointerDown={beginCanvasDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => {
              endHold();
              endPasteHold();
              setDrag(null);
            }}
            onPointerLeave={() => {
              if (dotTipRef.current) dotTipRef.current.style.display = 'none';
            }}
            role="img"
            aria-label={`Editor DWG lantai ${floor}`}
          >
            {lockCss && !canvasMode && <style>{lockCss}</style>}
            <g ref={worldRef} transform={worldTf(panBusy.current ? panLive.current : pan)}>
              {/* 27 Des: tanah paling bawah. Bentuk bangunan dilubangi dari tanah, jadi warna ruangan tetap sama & garis batasnya tidak menimpa bangunan. */}
              {plots2d.length > 0 && (
                <>
                  <PlotClip holes={plotHoles} box={vb}>
                    {plotFills(false)}
                    <g pointerEvents="none" opacity={ground2d ? 0.3 : pipeDraw ? plumbFade : dimOthers ? 0.2 : 1} data-testid="plot-lines">{drawPrims('tanah', (p) => p.layer === 'TANAH' && !p.fr)}</g>
                  </PlotClip>
                </>
              )}
              {rooms.map((r) => {
                const rc = d.pos.get(r.id);
                if (!rc || hiddenRoomIds.has(r.id) || r.view_hidden) return null;
                // Revisi 17 Des: void kuda-kuda memotong warna kuning dak rooftop.
                const kv = isRooftopRoom(site, r) ? kudaVoid(r) : undefined;
                const kudaHole = kv && kv.pts.length >= 3 ? ` M${kv.pts.map((q) => `${rc.x + q.x},${rc.y + q.y}`).join(' L')} Z` : '';
                // Notulen 02 (A.1): ruangan ber-void → warna kuning ruangan = bentuk dak (ikut tergeser saat titik dak digeser).
                if (hasInnerSlab(r)) {
                  const dak = (drag?.kind === 'innerDot' && drag.id === r.id && !drag.vid
                    ? innerSlabWorld(r, rc).map((q, i) => (i === drag.idx ? { ...q, x: drag.x, y: drag.y } : q))
                    : innerSlabWorld(r, rc)
                  ).map((q) => `${q.x},${q.y}`);
                  return (
                    <g key={r.id}>
                      <polygon
                        points={roomPolyOf(r, rc).map((p) => p.join(',')).join(' ')}
                        fill="transparent"
                        stroke={selectedRoomId === r.id ? '#ca8a04' : 'none'}
                        strokeWidth={0.03}
                        className={readOnly ? '' : 'cursor-move'}
                        onPointerDown={(e) => beginRoomDown(e, r)}
                        data-testid="plan-room"
                        aria-label={r.name}
                      />
                      <path d={`M${dak.join(' L')} Z${kudaHole}`} fillRule="evenodd" fill="#fef9c3" fillOpacity={(dimOthers ? 0.15 : 0.55) * (pipeDraw ? plumbFade : 1)} pointerEvents="none" data-testid="plan-room-dak-fill" />
                    </g>
                  );
                }
                // Revisi 14 Des: radius sudut → warna isi ikut melengkung.
                if (hasRadius(r)) {
                  const rp = roomPolyOf(r, rc);
                  return (
                    <path
                      key={r.id}
                      d={roundedPolyPath(rp, roomFillets(r, rp)) + kudaHole}
                      fillRule="evenodd"
                      fill={r.area ? '#dcfce7' : '#fef9c3'}
                      fillOpacity={(dimOthers ? 0.15 : 0.55) * (pipeDraw ? plumbFade : 1)}
                      stroke={selectedRoomId === r.id ? '#ca8a04' : 'none'}
                      strokeWidth={0.03}
                      className={readOnly ? '' : 'cursor-move'}
                      onPointerDown={(e) => beginRoomDown(e, r)}
                      data-testid="plan-room"
                      aria-label={r.name}
                    />
                  );
                }
                if (isFreeRoom(r) || kudaHole)
                  return (
                    <path
                      key={r.id}
                      d={`M${roomPolyOf(r, rc).map((p) => p.join(',')).join(' L')} Z${kudaHole}`}
                      fillRule="evenodd"
                      fill={r.area ? "#dcfce7" : "#fef9c3"}
                      fillOpacity={(dimOthers ? 0.15 : 0.55) * (pipeDraw ? plumbFade : 1)}
                      stroke={selectedRoomId === r.id ? '#ca8a04' : 'none'}
                      strokeWidth={0.03}
                      className={readOnly ? '' : 'cursor-move'}
                      onPointerDown={(e) => beginRoomDown(e, r)}
                      data-testid="plan-room"
                      aria-label={r.name}
                    />
                  );
                return (
                  <rect
                    key={r.id}
                    x={rc.x}
                    y={rc.y}
                    width={rc.w}
                    height={rc.h}
                    fill={r.area ? "#dcfce7" : "#fef9c3"}
                    fillOpacity={(dimOthers ? 0.15 : 0.55) * (pipeDraw ? plumbFade : 1)}
                    stroke={selectedRoomId === r.id ? '#ca8a04' : 'none'}
                    strokeWidth={0.03}
                    className={readOnly ? '' : 'cursor-move'}
                    onPointerDown={(e) => beginRoomDown(e, r)}
                    data-testid="plan-room"
                    aria-label={r.name}
                  />
                );
              })}
              {/* Revisi 17 Des: ruangan terpilih banyak (Shift + klik). */}
              {multiRoomIds.map((id) => {
                const r = rooms.find((x) => x.id === id);
                const rc = r && d.pos.get(id);
                if (!r || !rc) return null;
                return <polygon key={`multi-${id}`} points={roomPolyOf(r, rc).map((p) => p.join(',')).join(' ')} fill="#f59e0b" fillOpacity={0.18} stroke="#d97706" strokeWidth={0.06} strokeDasharray="0.18 0.1" pointerEvents="none" data-testid="room-multi" />;
              })}

              {showBersih && d.bands && d.bands.length > 0 && (
                // Revisi 10 Des malam: Bersih = dinding diarsir miring + tepi tebal ke dalam,
                // titik pertemuan dinding tetap putih. Hanya tampilan.
                <g pointerEvents="none" data-testid="bersih-walls">
                  <defs>
                    <pattern id="bersih-hatch" patternUnits="userSpaceOnUse" width={0.06} height={0.06} patternTransform="rotate(45)">
                      <line x1={0} y1={0} x2={0} y2={0.06} stroke="#334155" strokeWidth={0.012} />
                    </pattern>
                    {d.bands.map((b, i) => (
                      <clipPath id={`bersih-clip-${i}`} key={i}>
                        <polygon points={b.map((p) => `${p[0]},${p[1]}`).join(' ')} />
                      </clipPath>
                    ))}
                  </defs>
                  {d.bands.map((b, i) => (
                    <polygon
                      key={i}
                      points={b.map((p) => `${p[0]},${p[1]}`).join(' ')}
                      fill="url(#bersih-hatch)"
                      stroke="#0f172a"
                      strokeWidth={0.05}
                      clipPath={`url(#bersih-clip-${i})`}
                    />
                  ))}
                  {(d.junctions || []).map((j, i) => {
                    const s = (d.wallT || 0.15) * 1.02;
                    return <rect key={`j${i}`} x={j[0] - s / 2} y={j[1] - s / 2} width={s} height={s} fill="#ffffff" />;
                  })}
                </g>
              )}

              {underlayPath && showUnderlay && (
                <path d={underlayPath} fill="none" stroke="#94a3b8" strokeWidth={0.02} opacity={0.7} pointerEvents="none" data-testid="dwg-underlay" />
              )}
              <g pointerEvents="none">
                {pipeDraw || ground2d ? (
                  <>
                    <g opacity={ground2d ? 0.3 : plumbFade} data-testid="plan-faded">{drawPrims('bukan-pipa', (p) => p.layer !== 'PIPA' && p.layer !== 'SANITASI' && p.layer !== 'TANAH')}</g>
                    <g>{drawPrims('pipa', (p) => p.layer === 'PIPA' || p.layer === 'SANITASI')}</g>
                  </>
                ) : dimOthers ? (
                  <>
                    <g opacity={0.2}>{drawPrims('redup', (p) => !hiLayers.has(p.layer) && p.layer !== 'TANAH')}</g>
                    <g>{drawPrims('sorot', (p) => hiLayers.has(p.layer))}</g>
                  </>
                ) : (
                  drawPrims('semua', (p) => p.layer !== 'TANAH')
                )}
              </g>
              {/* 27 Des: tanah yang dibawa ke depan (Bring to Top) digambar di atas denah. */}
              {plots2d.some((p) => p.front) && (
                <g data-testid="plot-front-layer">
                  {plotFills(true)}
                  <g pointerEvents="none" opacity={ground2d ? 0.3 : pipeDraw ? plumbFade : dimOthers ? 0.2 : 1}>{drawPrims('tanah-depan', (p) => p.layer === 'TANAH' && !!p.fr)}</g>
                </g>
              )}

              {(() => {
                // Revisi 14 Des: sisi yang sedang diedit panjangnya di form → outline kuning + latar kuning transparan.
                if (!sideFocus) return null;
                const fr = rooms.find((x) => x.id === sideFocus.roomId);
                const frc = fr ? d.pos.get(fr.id) : null;
                if (!fr || !frc) return null;
                const pts = roomPolyOf(fr, frc);
                const [ia, ib] = sideFromTo(pts.length, sideFocus.side);
                const A = pts[ia];
                const B = pts[ib];
                if (!A || !B) return null;
                const len = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
                const nx = -(B[1] - A[1]) / len;
                const ny = (B[0] - A[0]) / len;
                const h = Math.max(0.12, (d.wallT || 0.15) * 0.9);
                const poly = [
                  [A[0] + nx * h, A[1] + ny * h],
                  [B[0] + nx * h, B[1] + ny * h],
                  [B[0] - nx * h, B[1] - ny * h],
                  [A[0] - nx * h, A[1] - ny * h],
                ];
                return (
                  <polygon
                    pointerEvents="none"
                    points={poly.map((p) => `${p[0]},${p[1]}`).join(' ')}
                    fill="#facc15"
                    fillOpacity={0.3}
                    stroke="#eab308"
                    strokeWidth={0.025}
                    data-testid="side-focus-hl"
                  />
                );
              })()}
              {guide && (
                <g pointerEvents="none" data-testid="snap-guide">
                  {guide.x != null && <line x1={guide.x} y1={vb.y} x2={guide.x} y2={vb.y + vb.h} stroke="#ec4899" strokeWidth={0.015} strokeDasharray="0.1 0.06" />}
                  {guide.y != null && <line x1={vb.x} y1={guide.y} x2={vb.x + vb.w} y2={guide.y} stroke="#ec4899" strokeWidth={0.015} strokeDasharray="0.1 0.06" />}
                </g>
              )}

              {/* Tahap 5: overlay lantai lain (di atas kanvas, tidak bisa diklik) */}
              {ovDraw && ovFloor != null && (
                <g
                  transform={`translate(${overlay.dx} ${overlay.dy})`}
                  opacity={overlay.opacity / 100}
                  pointerEvents="none"
                  data-testid="plan-overlay"
                  style={{ filter: 'hue-rotate(250deg) saturate(2)' }}
                >
                  {site.rooms
                    .filter((r) => floorKey(r) === ovFloor)
                    .map((r) => {
                      const rc = ovDraw.pos.get(r.id);
                      return rc ? <polygon key={r.id} points={roomPolyOf(r, rc).map((q) => q.join(',')).join(' ')} fill="#c4b5fd" fillOpacity={0.35} stroke="none" /> : null;
                    })}
                  {ovDraw.prims.filter((p) => p.layer !== 'TEKS' && p.layer !== 'DIMENSI').map((p, i) => renderPrim(p, i))}
                </g>
              )}

              {/* Tahap 4: tangga (klik pilih, drag geser) */}
              {(viewRoom ? [] : stairsHere).map((st) => {
                const g = stairGeos.get(st.id);
                if (!g) return null;
                const dragging = drag?.kind === 'stair' && drag.id === st.id;
                const off = dragging ? [drag.x - st.x, drag.y - st.y] : [0, 0];
                const sel = selectedStairId === st.id;
                return (
                  <g
                    key={st.id}
                    transform={off[0] || off[1] ? `translate(${off[0]} ${off[1]})` : undefined}
                    onPointerDown={(e) => beginStairDown(e, st.id)}
                    className={readOnly ? 'cursor-pointer' : 'cursor-move'}
                    data-testid="plan-stair"
                    aria-label={st.name}
                  >
                    {g.footprint.map((poly, i) => (
                      <polygon
                        key={i}
                        points={poly.map((q) => q.join(',')).join(' ')}
                        fill={sel || dragging ? '#f59e0b' : '#fde68a'}
                        fillOpacity={sel || dragging ? 0.3 : 0.12}
                        stroke={sel || dragging ? '#b45309' : 'none'}
                        strokeWidth={0.02}
                      />
                    ))}
                  </g>
                );
              })}

              {/* Area, Dinding Tambahan, Vegetasi/Kendaraan: drag untuk memindahkan */}
              {!viewRoom && !canvasMode && (
                <g data-testid="ext-drag-layer">
                  {(site.areas || [])
                    .filter((a) => (a.floor ?? 1) === floor && !a.attach)
                    .map((a) => {
                      const dg = drag?.kind === 'ext' && drag.what === 'area' && drag.id === a.id ? drag : null;
                      const x = dg ? dg.x : a.x;
                      const y = dg ? dg.y : a.y;
                      const ground = a.kind === 'PARKIR' || a.kind === 'TAMAN' || a.kind === 'GARASI' || a.kind === 'LAINNYA';
                      return (
                        <g key={a.id}>
                          <rect x={x} y={y} width={Number(a.w) || 0} height={Number(a.h) || 0} fill={dg ? '#3b82f6' : 'transparent'} fillOpacity={dg ? 0.12 : 0} stroke={dg ? '#2563eb' : 'transparent'} strokeWidth={dg ? 0.04 : 0.3} strokeDasharray={dg ? '0.1 0.06' : undefined} pointerEvents={ground || dg ? 'all' : 'stroke'} className={readOnly ? undefined : 'cursor-move'} data-testid="ext-area" aria-label={`Area ${a.name}`} onPointerDown={(e) => beginExtDown(e, 'area', a.id, a.x, a.y, 'area')} />
                        </g>
                      );
                    })}
                  {(site.walls || [])
                    .filter((w) => (w.floor ?? 1) === floor && w.kind && Number.isFinite(Number(w.x)) && Number.isFinite(Number(w.y)))
                    .map((w) => {
                      const dg = drag?.kind === 'ext' && drag.what === 'wall' && drag.id === w.id ? drag : null;
                      const x = dg ? dg.x : Number(w.x);
                      const y = dg ? dg.y : Number(w.y);
                      const len = Number(w.length) || 0;
                      const horiz = (w.dir ?? 'H') === 'H';
                      return <line key={w.id} x1={x} y1={y} x2={horiz ? x + len : x} y2={horiz ? y : y + len} stroke={dg ? '#2563eb' : 'transparent'} strokeWidth={dg ? 0.12 : 0.35} strokeLinecap="round" pointerEvents="stroke" className={readOnly ? undefined : 'cursor-move'} data-testid="ext-wall" aria-label={`Dinding ${w.name}`} onPointerDown={(e) => beginExtDown(e, 'wall', w.id, Number(w.x), Number(w.y), 'dinding')} />;
                    })}
                  {(site.objects || [])
                    .filter((o) => (o.floor ?? 1) === floor)
                    .map((o) => {
                      const dg = drag?.kind === 'ext' && drag.what === 'object' && drag.id === o.id ? drag : null;
                      const b = objectBox(o);
                      const cx = dg ? dg.x : o.x;
                      const cy = dg ? dg.y : o.y;
                      return <rect key={o.id} x={cx - b.w / 2} y={cy - b.h / 2} width={b.w} height={b.h} fill={dg ? '#3b82f6' : 'transparent'} fillOpacity={dg ? 0.15 : 0} stroke={dg ? '#2563eb' : 'none'} strokeWidth={0.04} pointerEvents="all" className={readOnly ? undefined : 'cursor-move'} data-testid="ext-object" aria-label={`Objek ${o.kind}`} onPointerDown={(e) => beginExtDown(e, 'object', o.id, o.x, o.y, 'vegetasi')} />;
                    })}
                  {sidebarTab !== 'finish' && <g data-testid="furn-layer">{furnLayer()}</g>}
                </g>
              )}

              {!readOnly && !structTool && !canvasMode && !ground2d && !lockOn && !placingNote && plots2d.length > 0 && (
                <LandWallHits
                  site={site}
                  floor={floor}
                  onChange={(pl, frame, msg) => {
                    onChange(setPlot(site, pl.id, { frame }));
                    setWallCycleMsg(msg);
                  }}
                />
              )}

              {/* Segmen dinding berbasis Intersection (Trim hingga titik temu) */}
              {!readOnly &&
                !structTool &&
                !canvasMode &&
                wallSegments.map((seg, idx) => {
                  const inset = Math.min(0.14, (seg.b - seg.a) * 0.15);
                  const [x1, y1] = linePoint(seg.o, seg.c, seg.a + inset, seg.ang ?? (seg.o === 'V' ? 90 : 0));
                  const [x2, y2] = linePoint(seg.o, seg.c, seg.b - inset, seg.ang ?? (seg.o === 'V' ? 90 : 0));
                  return (
                    <g key={`${seg.o}-${seg.c}-${seg.a}-${seg.b}-${idx}`}>
                      {seg.open && <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#94a3b8" strokeWidth={0.02} strokeDasharray="0.1 0.08" pointerEvents="none" />}
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke="transparent"
                        strokeWidth={0.22}
                        className="cursor-pointer hover:stroke-amber-400/40"
                        onPointerDown={(ev) => ev.stopPropagation()}
                        onClick={(ev) => {
                          // Notulen 02 revisi: X ditahan = menambah titik ruangan, jangan hapus/pasang dinding.
                          if (ev.ctrlKey || ev.metaKey || placingNote || xHeldRef.current) return;
                          // Revisi 14 Des: hanya Shift + klik kiri yang mengganti Penempatan Dinding (berurutan); klik biasa tidak mengubah dinding.
                          if (!ev.shiftKey) return;
                          const hit = roomSideAtSegment(site, floor, seg, selectedRoomId, d.pos);
                          if (!hit) return;
                          const res = cycleSide(site, hit.room.id, hit.side);
                          onChange(res.site);
                          setWallCycleMsg(`${hit.room.name} · sisi ${hit.side + 1}: ${res.label}`);
                        }}
                        data-testid="plan-wall"
                        aria-label={`Segmen dinding ${fmt2(seg.b - seg.a)} m (Shift + klik untuk ganti penempatan)`}
                      >
                        <title>{`Segmen ${fmt2(seg.b - seg.a)} m. Shift + klik untuk ganti Penempatan Dinding (Luar → Dempet Ruang → Dempet Tetangga → Sisi Terbuka → Tanpa Dinding).`}</title>
                      </line>
                    </g>
                  );
                })}

              {/* Hitbox interaktif pintu & jendela (geser sepanjang dinding & klik untuk edit jarak/swing) */}
              {d.openings.map((op) => {
                const k = opKey(op);
                const isDragging = drag?.kind === 'opening' && (opKey(drag.op) === k || (!!op.group && op.group === drag.op.group && op.room_id === drag.op.room_id && op.side === drag.op.side));
                const isSelected = selectedOpKey === k || hotOps.includes(k);
                const w = op.b - op.a;
                const curA = isDragging ? op.a + drag.op.wall_a + drag.curOffset - drag.op.a : op.a;
                const curB = curA + w;
                const padHit = 0.16;
                const hx = op.o === 'H' ? curA : op.c - padHit;
                const hy = op.o === 'H' ? op.c - padHit : curA;
                const hw = op.o === 'H' ? w : padHit * 2;
                const hh = op.o === 'H' ? padHit * 2 : w;
                const dStart = Math.max(0, op.rev ? op.wall_b - curB : curA - op.wall_a);
                const dEnd = Math.max(0, op.rev ? curA - op.wall_a : op.wall_b - curB);
                const angOp = op.ang ?? (op.o === 'V' ? 90 : 0);
                const hitPoly =
                  op.o === 'D'
                    ? [
                        linePoint('D', op.c, curA, angOp, -padHit),
                        linePoint('D', op.c, curB, angOp, -padHit),
                        linePoint('D', op.c, curB, angOp, padHit),
                        linePoint('D', op.c, curA, angOp, padHit),
                      ]
                    : null;
                const labelPt: Pt =
                  op.o === 'D' ? linePoint('D', op.c, (curA + curB) / 2, angOp, -0.28) : op.o === 'H' ? [(curA + curB) / 2, op.c - 0.28] : [op.c + 0.34, (curA + curB) / 2];
                // Revisi 17 Des: bukaan bertumpuk (beda elevasi) di dinding yang sama → lencana jumlah, Shift + klik untuk memilih.
                const stack = d.openings.filter((x) => x.o === op.o && Math.abs(x.c - op.c) < 0.02 && (x.o !== 'D' || Math.abs((x.ang ?? 0) - angOp) < 0.5) && x.a < op.b - 0.06 && x.b > op.a + 0.06);
                const stackLead = stack.length > 1 && opKey(stack[0]) === k;
                const badgePt: Pt =
                  op.o === 'D' ? linePoint('D', op.c, (curA + curB) / 2, angOp, 0.3) : op.o === 'H' ? [(curA + curB) / 2, op.c + 0.3] : [op.c - 0.36, (curA + curB) / 2];
                return (
                  <g key={k} onPointerDown={(e) => beginOpeningDown(e, op)} className={readOnly ? 'cursor-pointer' : 'cursor-ew-resize'} data-testid="plan-opening-hit">
                    {stackLead && (
                      <text x={badgePt[0]} y={badgePt[1]} fontSize={0.13} fontWeight={800} textAnchor="middle" dominantBaseline="middle" fill="#7c3aed" pointerEvents="none" data-testid="op-stack-badge">
                        {`⇅${stack.length}`}
                      </text>
                    )}
                    {hitPoly ? (
                      <polygon
                        points={hitPoly.map((q) => q.join(',')).join(' ')}
                        fill={isDragging || isSelected ? '#0ea5e9' : 'transparent'}
                        fillOpacity={isDragging ? 0.28 : isSelected ? 0.18 : 0}
                        stroke={isDragging || isSelected ? '#0284c7' : 'transparent'}
                        strokeWidth={0.025}
                      />
                    ) : (
                      <rect
                        x={hx}
                        y={hy}
                        width={hw}
                        height={hh}
                        rx={0.04}
                        fill={isDragging || isSelected ? '#0ea5e9' : 'transparent'}
                        fillOpacity={isDragging ? 0.28 : isSelected ? 0.18 : 0}
                        stroke={isDragging || isSelected ? '#0284c7' : 'transparent'}
                        strokeWidth={0.025}
                      />
                    )}
                    {(isDragging ? opKey(drag.op) === k : selectedOpKey === k) && (
                      <text
                        x={labelPt[0]}
                        y={labelPt[1]}
                        fontSize={0.12}
                        fontWeight={700}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#0369a1"
                        pointerEvents="none"
                      >
                        {`${fmt2(dStart)}m | ${op.type.code} | ${fmt2(dEnd)}m`}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Catatan bebas (outline abu-abu, background putih) */}
              {notes.map((n) => {
                const isDragging = drag?.kind === 'note' && drag.id === n.id;
                const posNote = isDragging ? { ...n, x: drag.x, y: drag.y } : n;
                const box = noteBoxOf(posNote);
                return (
                  <g key={n.id} onPointerDown={(e) => beginNoteDown(e, n)} className="cursor-pointer" data-testid="plan-note">
                    <rect
                      x={box.x}
                      y={box.y}
                      width={box.w}
                      height={box.h}
                      rx={0.06}
                      fill="#ffffff"
                      stroke={isDragging ? '#0284c7' : '#94a3b8'}
                      strokeWidth={0.03}
                    />
                    {box.lines.map((line, li) => (
                      <text
                        key={li}
                        x={box.x + box.w / 2}
                        y={box.y + 0.24 + li * 0.25}
                        fontSize={0.14}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#334155"
                        pointerEvents="none"
                      >
                        {line}
                      </text>
                    ))}
                  </g>
                );
              })}

              {/* Tahap 5: segmen sloof (mode Edit sloof) */}
              {/* Update 22 Des: balok/sloof asli yang dihapus user = garis putus-putus, klik untuk memulihkan. */}
              {!readOnly &&
                !canvasMode &&
                beamEdit.removed.map((g) => (
                  <g
                    key={g.id}
                    className="cursor-pointer"
                    data-testid="beam-ghost"
                    onPointerDown={(e) => {
                      if (e.ctrlKey || e.metaKey || e.button !== 0) return;
                      e.stopPropagation();
                      clearSelection();
                      setGhostBeamId(g.id);
                    }}
                  >
                    <line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke="transparent" strokeWidth={0.3} />
                    <line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke={ghostBeamId === g.id ? '#d97706' : '#94a3b8'} strokeWidth={ghostBeamId === g.id ? 0.08 : 0.05} strokeDasharray="0.12 0.08" pointerEvents="none" />
                  </g>
                ))}
              {plintEditing &&
                plintSegs.map((g) => {
                  const sel = g.key === selectedPlintKey;
                  const hov = hoverPlintKey === g.key;
                  return (
                    <g
                      key={g.key}
                      onPointerDown={(e) => {
                        if (e.button !== 0 || structTool === 'addPlint') return;
                        e.stopPropagation();
                        setSelectedPlintKey(g.key);
                      }}
                      onPointerEnter={() => setHoverPlintKey(g.key)}
                      onPointerLeave={() => setHoverPlintKey((k) => (k === g.key ? null : k))}
                      className="cursor-pointer"
                      data-testid="plan-plint-seg"
                      data-removed={g.removed ? '1' : '0'}
                    >
                      <line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke="transparent" strokeWidth={0.25} />
                      {hov && <line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke="#ef4444" strokeOpacity={0.35} strokeWidth={0.2} strokeLinecap="round" pointerEvents="none" />}
                      <line
                        x1={g.x1}
                        y1={g.y1}
                        x2={g.x2}
                        y2={g.y2}
                        stroke={g.removed ? '#94a3b8' : hov ? '#dc2626' : sel ? '#9a3412' : '#ea580c'}
                        strokeOpacity={g.removed ? 0.8 : 0.9}
                        strokeWidth={sel || hov ? 0.08 : 0.05}
                        strokeDasharray={g.removed ? '0.1 0.07' : undefined}
                        pointerEvents="none"
                      />
                    </g>
                  );
                })}
              {(structTool === 'addBeamInduk' || structTool === 'addBeamAnak') && site.beam_attach === 'BELOW' && (
                <g pointerEvents="none" data-testid="lower-col-targets">
                  {lowerCols.map((c, i) => (
                    <rect key={i} x={c.x - 0.12} y={c.y - 0.12} width={0.24} height={0.24} fill="#a855f7" fillOpacity={0.25} stroke="#7e22ce" strokeWidth={0.02} strokeDasharray="0.05 0.04" />
                  ))}
                </g>
              )}
              {hoverBeamId &&
                hoverBeamId !== selectedBeamId &&
                (() => {
                  const hb = beamEdit.list.find((b) => b.id === hoverBeamId);
                  if (!hb) return null;
                  const bw = Math.max(0.15, Number(hb.w) || editBeamDefaults(site, hb).w);
                  return (
                    <line x1={hb.x1} y1={hb.y1} x2={hb.x2} y2={hb.y2} stroke={structTool === 'delBeam' ? '#ef4444' : '#f59e0b'} strokeOpacity={0.45} strokeWidth={bw + 0.08} strokeLinecap="square" pointerEvents="none" data-testid={structTool === 'delBeam' ? 'beam-del-hover' : 'beam-hover'} />
                  );
                })()}
              {railPick && railActive && (
                <g pointerEvents="none" data-testid="rail-draft">
                  {railActive.posts.map((q, i) => {
                    const n = railActive.posts[i + 1];
                    return n ? <line key={`l${i}`} x1={q[0]} y1={q[1]} x2={n[0]} y2={n[1]} stroke="#b45309" strokeWidth={0.05} /> : null;
                  })}
                  {railActive.posts.map((q, i) => (
                    <rect key={`p${i}`} x={q[0] - 0.05} y={q[1] - 0.05} width={0.1} height={0.1} fill="#b45309" />
                  ))}
                  {railCursor && railActive.posts.length > 0 && (() => {
                    const l = railActive.posts[railActive.posts.length - 1];
                    return (
                      <>
                        <line x1={l[0]} y1={l[1]} x2={railCursor.q[0]} y2={railCursor.q[1]} stroke="#b45309" strokeWidth={0.04} strokeDasharray="0.1 0.07" />
                        <text x={railCursor.q[0] + 0.12} y={railCursor.q[1] - 0.12} fontSize={0.15} fontWeight={700} fill="#78350f">
                          {fmt2(Math.hypot(railCursor.q[0] - l[0], railCursor.q[1] - l[1]))} m{railCursor.deg != null ? ` · ${railCursor.deg}°` : ''}
                        </text>
                      </>
                    );
                  })()}
                </g>
              )}
              {sloofDraft && beamCursor && (structTool === 'addWallAnak' || structTool === 'addWallGantung' || structTool === 'addBeamInduk' || structTool === 'addBeamAnak' || structTool === 'addRing') && (
                <g pointerEvents="none" data-testid="beam-draft">
                  <line x1={sloofDraft[0]} y1={sloofDraft[1]} x2={beamCursor.q[0]} y2={beamCursor.q[1]} stroke={structTool === 'addRing' ? '#ea580c' : '#7c3aed'} strokeWidth={0.06} strokeDasharray="0.12 0.08" />
                  <circle cx={sloofDraft[0]} cy={sloofDraft[1]} r={0.1} fill={structTool === 'addRing' ? '#ea580c' : '#7c3aed'} />
                  <text x={beamCursor.q[0] + 0.15} y={beamCursor.q[1] - 0.15} fontSize={0.16} fontWeight={700} fill="#4c1d95">
                    {fmt2(Math.hypot(beamCursor.q[0] - sloofDraft[0], beamCursor.q[1] - sloofDraft[1]))} m{beamCursor.deg != null ? ` · ${beamCursor.deg}°` : ''}
                  </text>
                </g>
              )}
              {structTool === 'addSloof' && sloofDraft && (
                <circle cx={sloofDraft[0]} cy={sloofDraft[1]} r={0.12} fill="#0d9488" stroke="#ffffff" strokeWidth={0.03} pointerEvents="none" data-testid="sloof-draft" />
              )}

              {/* Tahap 5: kolom (klik → inspektor; KP manual bisa di-drag sepanjang dinding) */}
              {/* KP parapet otomatis yang dihapus user: kotak putus-putus, klik untuk mengembalikan semuanya. */}
              {!readOnly &&
                !canvasMode &&
                !structTool &&
                parOff.filter((o) => !cols.some((c) => Math.hypot(c.x - o.x, c.y - o.y) < 0.1)).map((o) => (
                  <g
                    key={`${o.x},${o.y}`}
                    className="cursor-pointer"
                    data-testid="par-col-ghost"
                    onPointerDown={(e) => {
                      if (e.ctrlKey || e.metaKey || e.button !== 0) return;
                      e.stopPropagation();
                      clearSelection();
                      setParGhost(true);
                    }}
                  >
                    <rect x={o.x - 0.18} y={o.y - 0.18} width={0.36} height={0.36} fill="transparent" />
                    <rect x={o.x - 0.07} y={o.y - 0.07} width={0.14} height={0.14} fill="none" stroke={parGhost ? '#d97706' : '#94a3b8'} strokeWidth={0.025} strokeDasharray="0.05 0.035" pointerEvents="none" />
                  </g>
                ))}
              {colsOn &&
                areaCols.map((c) => (
                  <rect
                    key={acolKey(c)}
                    x={c.p[0] - 0.18}
                    y={c.p[1] - 0.18}
                    width={0.36}
                    height={0.36}
                    fill="transparent"
                    stroke={selAcol === c ? '#c026d3' : 'none'}
                    strokeWidth={0.04}
                    className="cursor-pointer"
                    data-testid="plan-area-column"
                    aria-label={`Kolom area ${c.name}`}
                    onPointerDown={(e) => {
                      if (e.ctrlKey || e.metaKey || canvasMode) return;
                      e.stopPropagation();
                      clearSelection();
                      setAcolSel(acolKey(c));
                    }}
                  />
                ))}
              {colsOn &&
                pickCols.map((c) => {
                  const dragging = drag?.kind === 'column' && colId(c) === drag.id;
                  const x = dragging ? drag.x : c.x;
                  const y = dragging ? drag.y : c.y;
                  const sel = !!selectedColumn && selectedColumn.x === c.x && selectedColumn.y === c.y;
                  const hs = 0.18;
                  return (
                    <g
                      key={`${c.x},${c.y}`}
                      onPointerDown={(e) => beginColumnDown(e, c)}
                      className={!readOnly ? 'cursor-move' : 'cursor-pointer'}
                      data-testid="plan-column"
                      data-kind={c.kind}
                      data-manual={c.manual_id ? '1' : '0'}
                      data-par={c.auto_par ? '1' : undefined}
                      data-changed={c.suggested ? '1' : '0'}
                      aria-label={`${c.kind} di ${x}, ${y}`}
                    >
                      <rect x={x - hs} y={y - hs} width={hs * 2} height={hs * 2} fill="transparent" />
                      {(sel || dragging || c.suggested || c.manual_id) && (
                        <rect
                          x={x - hs}
                          y={y - hs}
                          width={hs * 2}
                          height={hs * 2}
                          fill="none"
                          stroke={sel || dragging ? '#c026d3' : c.manual_id ? '#0891b2' : '#f59e0b'}
                          strokeWidth={sel || dragging ? 0.04 : 0.025}
                          strokeDasharray={sel || dragging ? undefined : '0.06 0.04'}
                          pointerEvents="none"
                        />
                      )}
                    </g>
                  );
                })}

              {sidebarTab === 'finish' && !viewRoom && !canvasMode && (
                <g data-testid="finish-drag-layer">
                  {railLayer()}
                  {furnLayer()}
                  {aimEdge && <line x1={aimEdge.A[0]} y1={aimEdge.A[1]} x2={aimEdge.B[0]} y2={aimEdge.B[1]} stroke="#16a34a" strokeOpacity={0.6} strokeWidth={0.25} strokeLinecap="round" pointerEvents="none" data-testid="rail-aim" />}
                </g>
              )}
              {ghostRoom &&
                (() => {
                  const mr = rooms.find((r) => r.id === ghostRoom.id);
                  if (mr && isFreeRoom(mr))
                    return (
                      <polygon
                        points={roomPolyOf(mr, ghostRoom.rc).map((q) => q.join(',')).join(' ')}
                        fill="#facc15"
                        fillOpacity={0.35}
                        stroke="#ca8a04"
                        strokeWidth={0.03}
                        pointerEvents="none"
                      />
                    );
                  return <rect x={ghostRoom.rc.x} y={ghostRoom.rc.y} width={ghostRoom.rc.w} height={ghostRoom.rc.h} fill="#facc15" fillOpacity={0.35} stroke="#ca8a04" strokeWidth={0.03} pointerEvents="none" data-testid="room-ghost" />;
                })()}
              {/* Tangga & tanah yang digeser dengan tombol panah. */}
              {keyGhost.map((g, i) => <polygon key={`kg${i}`} points={g.map((p) => p.join(',')).join(' ')} fill="#facc15" fillOpacity={0.3} stroke="#ca8a04" strokeWidth={0.04} pointerEvents="none" data-testid="key-ghost" />)}

              {/* Update 22 Des: Dinding Tambahan — klik, seret, tambah/hapus dots */}
              <ExtraWallCanvas
                items={rooms.flatMap((r) => {
                  const rc = d.pos.get(r.id);
                  return rc && r.extra_walls?.length && !hiddenRoomIds.has(r.id) && !r.view_hidden ? [{ room: r, poly: roomPolyOf(r, ghostRoom?.id === r.id ? ghostRoom.rc : rc) }] : [];
                })}
                sel={xwSel}
                showDots={selectedRoomId}
                toWorld={toWorld}
                k={fontDot / 100}
                wallT={d.wallT || 0.12}
                disabled={canvasMode || lockOn || !!structTool || placingNote || !!stairPick || !!railPick}
                readOnly={readOnly}
                xHeld={() => xHeldRef.current}
                snapDot={xwSnap.dot}
                snapMove={xwSnap.move}
                onSelect={(s) => {
                  clearSelection();
                  setXwSel(s);
                }}
                onMove={(rid, id, world) => onChange(moveExtraWall(materialize(site), rid, id, world, d.pos))}
                onPut={(rid, id, w) => {
                  onChange(saveExtraWall(materialize(site), rid, id, w, d.pos));
                  setXwSel((s) => (w && s ? { ...s, dot: null } : null));
                }}
              />

              {/* Update 22 Des malam: balok anak/gantung manual di dinding */}
              {!!site.wall_beams?.length && (
                <WallBeamCanvas
                  site={site}
                  beams={site.wall_beams.filter((b) => b.floor === floor && (b.kind === 'ANAK' || !indukView || extraShow.includes('GANTUNG')))}
                  hosts={wbHosts}
                  showAll={extraShow.includes('GANTUNG') || indukView}
                  selected={wbSel}
                  toWorld={toWorld}
                  k={fontDot / 100}
                  disabled={canvasMode || (lockOn && !extraShow.includes('GANTUNG') && !indukView) || !!structTool || placingNote || !!stairPick || !!railPick}
                  readOnly={readOnly}
                  onSelect={(id) => {
                    clearSelection();
                    setWbSel(id);
                  }}
                  onPut={(b) => {
                    setStructHint('');
                    onChange({ ...site, wall_beams: site.wall_beams!.map((x) => (x.id === b.id ? b : x)) });
                  }}
                />
              )}

              {/* Kaca sudut: klik sudut untuk memasang, seret ke sudut lain, tarik lebar tiap sisi & batas daun */}
              <CornerCanvas
                site={site}
                floor={floor}
                hidden={hiddenRoomIds}
                picking={!readOnly && !!cgPick}
                aim={cgAim}
                selected={cgSel}
                toWorld={toWorld}
                k={fontDot / 100}
                wallT={drawWallT(site)}
                disabled={(canvasMode && !cgPick) || lockOn || !!structTool}
                readOnly={readOnly}
                onSelect={(id) => {
                  clearSelection();
                  setCgSel(id);
                }}
                onPlace={(p) => placeCorner(cgPick!, p)}
                onSite={onChange}
              />

              {/* Kartu Bukaan & Pagar yang diseret / dipilih: pratinjau di dinding, lalu klik untuk memasang */}
              {opnSpot && <OpeningDropLayer spot={opnSpot} wallT={drawWallT(site)} />}
              {opnPick && !readOnly && !editLock && (
                <rect
                  x={vb.cx + pan.x - 500}
                  y={vb.cy + pan.y - 500}
                  width={1000}
                  height={1000}
                  fill="transparent"
                  className="cursor-copy"
                  data-testid="opening-place"
                  onPointerMove={(e) => e.pointerType === 'mouse' && setOpnAim({ id: opnPick, p: toWorld(e.clientX, e.clientY) })}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    placeOpn(opnPick, toWorld(e.clientX, e.clientY));
                  }}
                />
              )}

              {/* Roster berkeping: klik, geser sepanjang dinding atau ke dinding lain, tarik ujungnya */}
              <RosterCanvas
                site={site}
                floor={floor}
                picking={!readOnly && !!rosterPick}
                aim={rosterAim}
                selected={rosterSel}
                toWorld={toWorld}
                k={fontDot / 100}
                wallT={drawWallT(site)}
                disabled={(canvasMode && !rosterPick) || lockOn || !!structTool}
                readOnly={readOnly}
                onSelect={(id) => {
                  clearSelection();
                  setRosterSel(id);
                }}
                onPlace={(p) => placeRoster(rosterPick!, p)}
                onSite={onChange}
              />

              {/* Lisplang beton: klik tepi dak, seret badan, dots & muka luar */}
              <LisplangCanvas
                site={site}
                runs={lispList}
                picking={structTool === 'lisplang'}
                aim={lispAim}
                selected={lispSel}
                dot={lispDot}
                toWorld={toWorld}
                k={fontDot / 100}
                disabled={(canvasMode && structTool !== 'lisplang') || (lockOn && structTool !== 'lisplang') || (!!structTool && structTool !== 'lisplang') || placingNote || !!stairPick || !!railPick}
                readOnly={readOnly}
                onSelect={(k, dt) => {
                  clearSelection();
                  // Tepi yang belum berlisplang: satu klik langsung memasangnya.
                  const g = lispList.find((x) => x.key === k);
                  if (g && !g.on && !readOnly) onChange(setLispSide(site, g.roomId, g.side, { on: true }));
                  setLispSel(k);
                  setLispDot(dt);
                }}
                onSite={onChange}
              />

              {/* Kantilever: klik jendela untuk memasang, geser bersama bukaannya, tarik lebar keluar & tepinya */}
              <CantCanvas
                site={site}
                ops={d.openings.filter((o) => o.topian?.box && o.opening_idx >= 0 && !hiddenRoomIds.has(o.room_id))}
                all={d.openings.filter((o) => !hiddenRoomIds.has(o.room_id))}
                pos={d.pos}
                keyOf={opKey}
                picking={!readOnly && !!cantPick}
                aim={cantAim}
                floor={floor}
                selected={selectedOpKey}
                toWorld={toWorld}
                k={fontDot / 100}
                disabled={(canvasMode && !cantPick) || lockOn || !!structTool}
                readOnly={readOnly}
                onSelect={(o) => {
                  clearSelection();
                  setSelectedOpKey(opKey(o));
                }}
                onPlace={(p) => placeCant(cantPick!, p)}
                onSite={onChange}
              />

              {/* Update 22 Des malam: topian — klik, seret/tambah/hapus dots */}
              <TopianCanvas
                site={site}
                ops={d.openings.filter((o) => o.topian && !o.topian.box && o.opening_idx >= 0 && !hiddenRoomIds.has(o.room_id))}
                pos={d.pos}
                keyOf={opKey}
                selected={selectedOpKey}
                dot={topDot}
                toWorld={toWorld}
                k={fontDot / 100}
                disabled={canvasMode || lockOn || !!structTool || placingNote || !!stairPick || !!railPick}
                readOnly={readOnly}
                xHeld={() => xHeldRef.current}
                onSelect={(o) => {
                  clearSelection();
                  setSelectedOpKey(opKey(o));
                }}
                onDot={setTopDot}
                onPut={(o, t) => onChange(patchOpeningPlacement(site, o.room_id, o.opening_idx, o.unit_idx, { topian: t }))}
                onError={setTopErr}
              />

              {/* Taman & kolam: klik untuk memilih, geser, tarik sisi / titiknya, putar */}
              <LandCanvas
                site={site}
                floor={floor}
                selected={landOn}
                pick={readOnly ? null : (landPick ?? landAim?.pick ?? null)}
                aim={landAim?.p ?? null}
                toWorld={toWorld}
                k={fontDot / 100}
                disabled={(canvasMode && !landPick) || lockOn || !!structTool}
                readOnly={readOnly}
                onSelect={(id) => {
                  clearSelection();
                  setLandSel(id);
                  setSidebarTab('land');
                }}
                onPlace={(p) => landPick && dropLandAt(landPick, p)}
                onSite={onChange}
              />

              {/* Mezzanine & split level: klik tepinya, geser, tarik sisinya, putar, seret tangganya */}
              <MezzCanvas
                site={site}
                floor={floor}
                selected={mezzOn}
                pick={readOnly ? null : (mezzPick ?? mezzAim?.kind ?? null)}
                aim={mezzAim?.p ?? null}
                toWorld={toWorld}
                k={fontDot / 100}
                disabled={(canvasMode && !mezzPick) || lockOn || !!structTool}
                readOnly={readOnly}
                onSelect={(id) => {
                  clearSelection();
                  setMezzSel(id);
                  setSidebarTab('stairs');
                }}
                onPlace={(p) => mezzPick && dropMezzAt(mezzPick, p)}
                onSite={onChange}
              />

              {/* Kamar mandi: shower screen & niche — geser, tarik tepinya, pindahkan pintunya */}
              <BathCanvas
                site={site}
                floor={floor}
                pick={readOnly ? null : bathPick}
                aim={bathAim}
                selected={bathOn}
                toWorld={toWorld}
                k={fontDot / 100}
                disabled={(canvasMode && !bathPick) || lockOn || !!structTool}
                readOnly={readOnly}
                onSelect={(id) => {
                  clearSelection();
                  setBathSel(id);
                }}
                onPlace={(p) => placeBath(bathPick!, p)}
                onSite={onChange}
              />

              {/* Ornamen arch: klik, geser di muka dinding atau ke dinding lain, tarik lebar & tonjolannya */}
              <ArchCanvas
                site={site}
                floor={floor}
                picking={!readOnly && !!archPick}
                aim={archAim}
                selected={archItem?.id ?? null}
                toWorld={toWorld}
                k={fontDot / 100}
                wallT={drawWallT(site)}
                disabled={(canvasMode && !archPick) || lockOn || !!structTool}
                readOnly={readOnly}
                onSelect={(id) => {
                  clearSelection();
                  setArchSel(id);
                }}
                onPlace={(p) => placeArch(archPick!, p)}
                onSite={onChange}
              />

              {rebarSel && elShows(rebarSel, floor, floor === lowestFloor, site) && <RebarSelMark site={site} sel={rebarSel.key} k={fontDot / 100} />}
              {indukOn && !ground2d && <MainBeamLayer site={site} floor={floor} k={fontDot / 100} />}
              {extraShow.includes('BESI') && <RebarPlanLayer site={site} floor={floor} lowest={floor === lowestFloor} k={fontDot / 100} noCol={extraShow.includes('KOLOM')} onPick={canvasMode || structTool ? undefined : pickRebar2d} />}

              {/* Pembungkus pipa: klik, seret (pipanya ikut), tarik sisinya */}
              {!ground2d && (
                <PipeBoxLayer
                  site={pipeSite}
                  floor={floor}
                  toWorld={toWorld}
                  k={fontDot / 100}
                  selected={pipeNetSel}
                  readOnly={readOnly}
                  disabled={pipeLate || canvasMode || (lockOn && !extraShow.includes('PIPA')) || !!structTool || placingNote || !!stairPick || !!railPick || pipeDraw}
                  onSelect={pickPipe}
                  onSite={onChange}
                  onError={setPipeNetErr}
                />
              )}

              {/* Pipa otomatis di bawah alat pemipaan supaya alatnya tetap bisa diambil */}
              {!hideGrp.pipe && (
                <PipeNetLayer
                  part="RUNS"
                  seen={!pipesShown}
                  path={pipePath}
                  site={pipeSite}
                  floor={floor}
                  ground={ground2d}
                  only={pipeFilter}
                  pos={d.pos}
                  toWorld={toWorld}
                  k={fontDot / 100}
                  selected={pipeNetSel}
                  readOnly={readOnly}
                  disabled={pipeLate || canvasMode || (lockOn && !extraShow.includes('PIPA')) || !!structTool || placingNote || !!stairPick || !!railPick || pipeDraw}
                  more={pipeMore}
                  at={pipeAt}
                  xHeld={xHeld}
                  onRemove={removePipe}
                  onSelect={pickPipe}
                  onSite={onChange}
                  onError={setPipeNetErr}
                />
              )}
              {/* Alat pemipaan: kran, shower, WC, tower, septictank, pompa, floor drain — klik, seret */}
              {!hideGrp.pipe && (
                <PipeFixLayer
                  site={site}
                  floor={floor}
                  ground={ground2d}
                  lowest={floor === lowestFloor}
                  pos={d.pos}
                  toWorld={toWorld}
                  k={fontDot / 100}
                  selected={pipeFixSel}
                  readOnly={readOnly}
                  disabled={canvasMode || (lockOn && !extraShow.includes('PIPA')) || !!structTool || placingNote || !!stairPick || !!railPick}
                  renderSymbol={(p, i) => renderPrim(p, i)}
                  onSelect={(key, tap) => {
                    clearSelection();
                    setPipeFixSel(key);
                    if (key.startsWith('F|')) setFinishSel(key);
                    if (!tap) return;
                    // Klik tanpa menggeser = buka pengaturannya.
                    setSidebarTab(key.startsWith('F|') ? 'finish' : 'pipe');
                    setSidebarOpen(true);
                  }}
                  onSite={onChange}
                />
              )}
              {tankOn && ground2d && !readOnly && <TankCanvas key={tankOn} site={site} id={tankOn} toWorld={toWorld} k={fontDot / 100} disabled={canvasMode || lockOn || !!structTool} onSite={onChange} />}

              {/* Pipa otomatis: seret sisi pipa & ball valve */}
              {!hideGrp.pipe && (
                <PipeNetLayer
                  part="DOTS"
                  seen={!pipesShown}
                  path={pipePath}
                  site={pipeSite}
                  floor={floor}
                  ground={ground2d}
                  only={pipeFilter}
                  pos={d.pos}
                  toWorld={toWorld}
                  k={fontDot / 100}
                  selected={pipeNetSel}
                  readOnly={readOnly}
                  disabled={pipeLate || canvasMode || (lockOn && !extraShow.includes('PIPA')) || !!structTool || placingNote || !!stairPick || !!railPick || pipeDraw}
                  more={pipeMore}
                  at={pipeAt}
                  xHeld={xHeld}
                  onRemove={removePipe}
                  onSelect={pickPipe}
                  onSite={onChange}
                  onError={setPipeNetErr}
                />
              )}

              {structTool === 'addRoom' && !readOnly && <RoomDrawLayer site={site} floor={floor} toWorld={toWorld} k={fontDot / 100} angle={angle} onDraw={finishRoomDraw} onSmall={() => setStructHint('Kotak terlalu kecil. Tarik minimal 50 cm di kedua arah.')} />}
              {plotOn?.frame && plots2d.includes(plotOn) && !ground2d && floor === lowestFloor && <PlotFrameLayer site={site} plot={plotOn} />}
              {plotOn && plots2d.includes(plotOn) && !readOnly && !plotOn.lock && !plotOn.hide?.includes('DOTS') && !canvasMode && !structTool && !ground2d && (
                <PlotHandles site={site} floor={floor} plot={plotOn} k={fontDot / 100} angle={angle} toWorld={toWorld} xHeld={xHeld} onSite={onChange} />
              )}
              {landEditOn && !ground2d && <LandEditLayer site={site} tool={landEdit} toWorld={toWorld} k={fontDot / 100} angle={angle} onSite={onChange} />}
              {!readOnly && !editLock && !structTool && !canvasMode && !ground2d && !!site.plots?.some((p) => p.frame) && (colsOn || (showStruct && beamView.length > 0)) && (
                <LandHits
                  site={site}
                  showCol={colsOn && floor === lowestFloor}
                  // Balok tanah tampil bersama balok di puncak dinding lantai terbawah.
                  beams={showStruct ? beamView.filter((v) => (v === 'BALOK' ? floor === floors[floors.indexOf(lowestFloor) + 1] : floor === lowestFloor)) : []}
                  onPick={startLandEdit}
                />
              )}
              {structTool === 'cut' && !readOnly && <CutLayer site={site} floor={floor} cut={cut} toWorld={toWorld} k={fontDot / 100} angle={angle} />}
              {pipeAdd && !readOnly && <PipeAddLayer site={site} floor={floor} ground={ground2d} draft={pipeAdd} toWorld={toWorld} k={fontDot / 100} onDraft={setPipeAdd} onDone={finishPipeAdd} onError={setPipeAddErr} />}

              {/* Kabel: klik = info & sorotan jalurnya; di bawah lampu & alat supaya keduanya tetap mudah dipilih. */}
              {extraShow.includes('LISTRIK') && !ground2d && (
                <>
                  {!canvasMode && !structTool && <CableHits site={site} floor={floor} onPick={pickCable2d} />}
                  {cabOn && <CableMark site={site} sel={cabOn.sel} path={cabPath} floor={floor} k={fontDot / 100} />}
                </>
              )}
              {/* Update 22 Des: lampu — klik, seret (Shift = satu kelompok) */}
              <LampLayer
                site={site}
                lamps={hideGrp.elec ? [] : lamps.filter((l) => !hiddenRoomIds.has(l.roomId))}
                pos={d.pos}
                toWorld={toWorld}
                k={fontDot / 100}
                selected={lampSel}
                readOnly={readOnly}
                disabled={canvasMode || (lockOn && !extraShow.includes('LISTRIK')) || !!structTool || placingNote || !!stairPick || !!railPick}
                renderSymbol={(p, i) => renderPrim(p, i)}
                onSelect={(l) => {
                  clearSelection();
                  setLampSel(l.key);
                }}
                onSite={onChange}
              />

              {/* Update 22 Des: saklar, stopkontak, Rumah MCB & meteran */}
              <ElecLayer
                site={site}
                items={hideGrp.elec ? [] : elecs.filter((p) => !hiddenRoomIds.has(p.room.id))}
                pos={d.pos}
                toWorld={toWorld}
                k={fontDot / 100}
                selected={elecSel}
                readOnly={readOnly}
                disabled={canvasMode || (lockOn && !extraShow.includes('LISTRIK')) || !!structTool || placingNote || !!stairPick || !!railPick}
                renderSymbol={(p, i) => renderPrim(p, i)}
                onSelect={(p) => {
                  clearSelection();
                  setElecSel(p.d.id);
                }}
                onSite={onChange}
              />

              {/* Tahap 3: titik sudut ruangan terpilih (drag + snap) */}
              {selectedRoom &&
                selectedRc &&
                !readOnly &&
                (() => {
                  const world = drag?.kind === 'vertex' && drag.id === selectedRoom.id ? drag.world : roomPolyOf(selectedRoom, selectedRc);
                  return (
                    <g data-testid="plan-vertex-handles">
                      {drag?.kind === 'vertex' && drag.id === selectedRoom.id && (
                        <>
                          <polygon points={world.map((q) => q.join(',')).join(' ')} fill="#facc15" fillOpacity={0.25} stroke="#ca8a04" strokeWidth={0.03} strokeDasharray="0.1 0.06" pointerEvents="none" />
                          {drag.hint && (
                            <text x={world[drag.idx][0]} y={world[drag.idx][1] - 0.3} fontSize={0.14 * (fontDot / 100)} fontWeight={700} textAnchor="middle" fill="#a16207" pointerEvents="none">
                              {drag.hint}
                            </text>
                          )}
                        </>
                      )}
                      {world.map((q, i) => (
                        <g key={i}>
                        <circle
                          cx={q[0]}
                          cy={q[1]}
                          r={0.17 * (fontDot / 100)}
                          fill="#ffffff"
                          stroke="#ca8a04"
                          strokeWidth={0.04 * (fontDot / 100)}
                          className="cursor-crosshair"
                          onPointerDown={(e) => beginVertexDown(e, selectedRoom, i)}
                          data-testid="plan-vertex"
                          aria-label={`Titik sudut ${i + 1} ${selectedRoom.name}`}
                        />
                        {/* Notulen 02 (A.2): huruf titik di dalam lingkaran */}
                        {!(dakEdit && dakShown(selectedRoom) && innerSlabWorld(selectedRoom, selectedRc).some((d0) => Math.hypot(d0.x - q[0], d0.y - q[1]) < 0.05)) && (
                        <text x={q[0]} y={q[1]} fontSize={0.16 * (fontDot / 100)} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#a16207" pointerEvents="none" data-testid="plan-dot-label">
                          {dotName(i)}
                        </text>
                        )}
                        </g>
                      ))}
                    </g>
                  );
                })()}

              {/* Revisi 20 Des: anchor point kelandaian — drag garis, snap 5 cm & tengah */}
              {selectedRoom && selectedRc && !readOnly && !canvasMode && selectedRoom.peil_slope && (() => {
                const anchorStart = (r: RabRoom, S: number | undefined) => {
                  const D = slopeAnchor(r, roomPolyOf(r, selectedRc))?.D ?? 0;
                  return slopeStartFor(r.peil_slope?.start_ref, S ?? D, D);
                };
                return (
                <SlopeAnchorEdit
                  room={selectedRoom}
                  poly={roomPolyOf(selectedRoom, selectedRc)}
                  toWorld={toWorld}
                  k={fontDot / 100}
                  onCommit={(S) =>
                    onChange({
                      ...site,
                      rooms: site.rooms.map((r) => (r.id === selectedRoom.id && r.peil_slope ? { ...r, peil_slope: { ...r.peil_slope, start: anchorStart(r, S) } } : r)),
                    })
                  }
                />
                );
              })()}

              {/* 27 Des: filter Dak Lantai: klik ruangan untuk memunculkan dots dak-nya (di bawah dots supaya dots di sudut bersama tetap terambil) */}
              {dakFilter && !readOnly && !canvasMode &&
                rooms.map((r) => {
                  const rc = d.pos.get(r.id);
                  if (!rc || r.view_hidden || selectedRoomId === r.id || !dakShown(r)) return null;
                  return (
                    <polygon
                      key={`dh-${r.id}`}
                      points={roomPolyOf(r, rc).map((p) => p.join(',')).join(' ')}
                      fill="transparent"
                      className="cursor-pointer"
                      data-testid="dak-hit"
                      aria-label={`Dak ${r.name}`}
                      onPointerDown={(e) => {
                        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                        e.stopPropagation();
                        clearSelection();
                        setSelectedRoomId(r.id);
                      }}
                    />
                  );
                })}

              {/* DWG Notulen 01 T3: Dak Ruangan Dalam (garis putus). 28 Des: digambar sebelum titik dak & titik void, supaya titiknya di atas garis */}
              <g data-testid="plan-dots">
                {dakEdit && rooms
                  .filter((r) => dakShown(r) && !r.view_hidden)
                  .map((r) => {
                    const rc = d.pos.get(r.id);
                    if (!rc) return null;
                    const pts = innerSlabWorld(r, rc).map((q, i) => (drag?.kind === 'innerDot' && drag.id === r.id && !drag.vid && drag.idx === i ? { ...q, x: drag.x, y: drag.y } : q));
                    return (
                      <g key={`in-${r.id}`}>
                        <polygon pointerEvents="none" data-testid="dak-line" points={pts.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={DAK_COLOR} strokeWidth={selectedRoomId === r.id ? 0.05 : 0.035} strokeDasharray="0.16 0.08" />
                      </g>
                    );
                  })}
              </g>

              {/* T6d: titik dak dalam ruangan terpilih bisa digeser; klik sisi menambah titik */}
              {selectedRoom && selectedRc && !readOnly && !canvasMode && dakEdit && dakShown(selectedRoom) && (() => {
                const base = innerSlabWorld(selectedRoom, selectedRc);
                const pts = base.map((q, i) => (drag?.kind === 'innerDot' && drag.id === selectedRoom.id && drag.idx === i ? { ...q, x: drag.x, y: drag.y } : q));
                return (
                  <g data-testid="inner-dots-edit">
                    {pts.map((a, i) => {
                      const b = pts[(i + 1) % pts.length];
                      return (
                        <line
                          key={`e${i}`}
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          stroke="transparent"
                          strokeWidth={0.22}
                          className="cursor-copy"
                          data-testid="inner-edge"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const cur = dakDots(selectedRoom, selectedRc);
                            onChange({ ...site, rooms: site.rooms.map((r) => (r.id === selectedRoom.id ? { ...r, inner_slab_polygon: insertInnerDot(cur, i) } : r)) });
                          }}
                        />
                      );
                    })}
                    {drag?.kind === 'innerDot' && drag.id === selectedRoom.id && drag.corner && !drag.vid && (
                      <g pointerEvents="none" data-testid="inner-dot-corner">
                        <circle cx={drag.x} cy={drag.y} r={0.26 * (fontDot / 100)} fill="none" stroke={DAK_COLOR} strokeOpacity={0.5} strokeWidth={0.05 * (fontDot / 100)} />
                        <text x={drag.x} y={drag.y - 0.36 * (fontDot / 100)} fontSize={0.14 * (fontDot / 100)} fontWeight={700} textAnchor="middle" fill={DAK_COLOR}>
                          Sudut ruangan
                        </text>
                      </g>
                    )}
                    {pts.map((q, i) => (
                      <g key={q.label}>
                        <circle
                          cx={q.x}
                          cy={q.y}
                          r={0.15 * (fontDot / 100)}
                          fill="#ffffff"
                          stroke={DAK_COLOR}
                          strokeWidth={0.04 * (fontDot / 100)}
                          className="cursor-move"
                          data-testid="inner-dot"
                          aria-label={`Titik dak dalam ${q.label}`}
                          onPointerDown={(e) => {
                            if (e.ctrlKey || e.metaKey) return;
                            e.stopPropagation();
                            // Notulen 02 (A.1): X + klik kiri (atau kanan) = hapus titik dak (minimal 3 titik), sama seperti titik ruangan.
                            if (xHeldRef.current && (e.button === 0 || e.button === 2)) {
                              e.preventDefault();
                              const cur = dakDots(selectedRoom, selectedRc);
                              if (cur.length > 3) onChange({ ...site, rooms: site.rooms.map((r) => (r.id === selectedRoom.id ? { ...r, inner_slab_polygon: cur.filter((_, j) => j !== i) } : r)) });
                              return;
                            }
                            (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                            setDrag({ kind: 'innerDot', id: selectedRoom.id, idx: i, x: q.x, y: q.y, moved: false });
                          }}
                        />
                        <text x={q.x} y={q.y} fontSize={0.13 * (fontDot / 100)} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill={DAK_COLOR} pointerEvents="none" data-testid="inner-dot-label">
                          {q.label}
                        </text>
                      </g>
                    ))}
                  </g>
                );
              })()}

              {/* Void (lubang di dak): abu-abu; tangga lantai bawah tetap terlihat di dalamnya; titik bisa digeser */}
              {/* Void otomatis: bagian ruangan berdak yang tidak tertutup garis luar dak (abu-abu); tangga lantai bawah tetap terlihat */}
              <g data-testid="plan-auto-voids" pointerEvents="none">
                {rooms
                  .filter((r) => hasInnerSlab(r))
                  .map((r) => {
                    const rc = d.pos.get(r.id);
                    if (!rc) return null;
                    const room = roomPolyOf(r, rc);
                    const dak = (drag?.kind === 'innerDot' && drag.id === r.id && !drag.vid
                      ? innerSlabWorld(r, rc).map((q, i) => (i === drag.idx ? { ...q, x: drag.x, y: drag.y } : q))
                      : innerSlabWorld(r, rc)
                    ).map((q) => [q.x, q.y] as [number, number]);
                    const below = stairsOn(site.stairs, floor - 1).filter((st) => {
                      const [cx, cy] = stairCenter(stairGeometry(st));
                      return pointInPoly(room, cx, cy) && !pointInPoly(dak, cx, cy);
                    });
                    const mid = `autovoid-${r.id}`;
                    return (
                      <g key={mid} data-testid="auto-void-shape">
                        {/* Notulen 02 (A.1): void transparan; tangga di bawahnya tidak digambar */}
                        <polygon points={room.map((q) => q.join(',')).join(' ')} fill="transparent" fillOpacity={0} data-below-stairs={below.length} />
                      </g>
                    );
                  })}
              </g>

              <g data-testid="plan-voids">
                {rooms
                  .filter((r) => hasVoids(r))
                  .map((r) => {
                    const rc = d.pos.get(r.id);
                    if (!rc) return null;
                    const sel = selectedRoom?.id === r.id && !readOnly && !canvasMode;
                    return (r.voids || []).map((v, vi) => {
                      const base = voidWorld(v, rc);
                      const mv = drag?.kind === 'voidMove' && drag.id === r.id && drag.vid === v.id ? drag : null;
                      const pts = base.map((q, i) => (mv ? { ...q, x: q.x + mv.dx, y: q.y + mv.dy } : drag?.kind === 'innerDot' && drag.id === r.id && drag.vid === v.id && drag.idx === i ? { ...q, x: drag.x, y: drag.y } : q));
                      const poly = pts.map((q) => [q.x, q.y] as [number, number]);
                      const below = stairsOn(site.stairs, floor - 1).filter((st) => {
                        const g = stairGeometry(st);
                        const [cx, cy] = stairCenter(g);
                        return pointInPoly(poly, cx, cy);
                      });
                      return (
                        <g key={v.id} data-testid="void-shape">
                          <polygon
                            points={pts.map((q) => `${q.x},${q.y}`).join(' ')}
                            fill={v.kind === 'MANHOLE' || (v.kind === 'KUDA' && sel) ? '#7c3aed' : 'transparent'}
                            fillOpacity={v.kind === 'MANHOLE' || (v.kind === 'KUDA' && sel) ? (mv ? 0.15 : 0.001) : 0}
                            stroke="#64748b"
                            strokeWidth={0.03}
                            strokeDasharray="0.1 0.06"
                            pointerEvents={(v.kind === 'MANHOLE' || (v.kind === 'KUDA' && sel)) && !readOnly && !canvasMode ? 'all' : 'none'}
                            className={v.kind === 'MANHOLE' || (v.kind === 'KUDA' && sel) ? 'cursor-move' : undefined}
                            data-below-stairs={below.length}
                            data-testid={v.kind === 'MANHOLE' ? 'manhole-shape' : undefined}
                            data-kuda-drag={v.kind === 'KUDA' && sel ? '1' : undefined}
                            onPointerDown={
                              (v.kind === 'MANHOLE' || (v.kind === 'KUDA' && sel)) && !readOnly && !canvasMode
                                ? (e) => {
                                    if (e.ctrlKey || e.metaKey || e.button !== 0) return;
                                    e.stopPropagation();
                                    const p0 = toWorld(e.clientX, e.clientY);
                                    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                                    setDrag({ kind: 'voidMove', id: r.id, vid: v.id, sx: p0.x, sy: p0.y, dx: 0, dy: 0, moved: false });
                                  }
                                : undefined
                            }
                          />
                          <text x={pts.reduce((a, q) => a + q.x, 0) / pts.length} y={pts.reduce((a, q) => a + q.y, 0) / pts.length} fontSize={0.2} fontWeight={700} textAnchor="middle" fill="#475569" pointerEvents="none">
                            {v.kind === 'KUDA' ? 'VOID KUDA-KUDA' : v.kind === 'MANHOLE' ? 'MH' : `VOID ${vi + 1}`}
                          </text>
                          {sel &&
                            pts.map((q, i) => (
                              <circle
                                key={q.label}
                                cx={q.x}
                                cy={q.y}
                                r={0.12 * (fontDot / 100)}
                                fill="#ffffff"
                                stroke="#64748b"
                                strokeWidth={0.04 * (fontDot / 100)}
                                className="cursor-move"
                                data-testid="void-dot"
                                aria-label={`Titik void ${vi + 1} ${q.label}`}
                                onPointerDown={(e) => {
                                  if (e.ctrlKey || e.metaKey) return;
                                  e.stopPropagation();
                                  (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                                  setDrag({ kind: 'innerDot', id: r.id, vid: v.id, idx: i, x: q.x, y: q.y, moved: false });
                                }}
                              />
                            ))}
                        </g>
                      );
                    });
                  })}
              </g>

              {/* Revisi 15 Des B5: filter Pipa Bersih/Kotor — elevasi tiap titik & panjang tiap ruas, klik untuk edit. */}
              {sidebarTab === 'pipe' && pipeFilter && (
                <g data-testid="pipe-filter-layer">
                  {(site.plumbing?.pipes || [])
                    .filter((pp) => pp.floor === floor && pp.kind === pipeFilter && !pp.vert)
                    .map((pp0) => {
                      const mvP = drag?.kind === 'pipePt' && drag.id === pp0.id ? drag : null;
                      const pp = mvP ? pipeMovePt(pp0, mvP.idx, mvP.x, mvP.y) : pp0;
                      const sel = selPipe === pp.id;
                      const editPipe = (next: RabPlumbPipe[] | RabPlumbPipe | null) => {
                        const pl = site.plumbing;
                        if (!pl) return;
                        const list = next == null ? [] : Array.isArray(next) ? next : [next];
                        onChange({ ...site, plumbing: { ...pl, pipes: pl.pipes.flatMap((x) => (x.id === pp0.id ? list : [x])) } });
                      };
                      const k = fontDot / 100;
                      const col = PIPE_COLOR[pp.kind];
                      return (
                        <g key={pp.id} data-testid="pipe-filtered">
                          <polyline
                            points={pp.pts.map((q) => q.join(',')).join(' ')}
                            fill="none"
                            stroke={col}
                            strokeWidth={sel ? 0.07 : 0.04}
                            strokeLinejoin="round"
                            pointerEvents="none"
                          />
                          <polyline
                            points={pp.pts.map((q) => q.join(',')).join(' ')}
                            fill="none"
                            stroke={col}
                            strokeOpacity={0.001}
                            strokeWidth={0.25}
                            className="cursor-pointer"
                            data-testid="pipe-filtered-hit"
                            onContextMenu={(e) => xHeldRef.current && e.preventDefault()}
                            onPointerDown={(e) => {
                              if (plumbTool) return;
                              e.stopPropagation();
                              // Revisi 17 Des: X + klik = tambah titik di ruas ini; X + klik kanan = hapus ruas ini saja.
                              if (xHeldRef.current && !readOnly && (e.button === 0 || e.button === 2)) {
                                e.preventDefault();
                                const w = toWorld(e.clientX, e.clientY);
                                const hit = pipeSegHit(pp0, w.x, w.y);
                                if (!hit) return;
                                editPipe(e.button === 0 ? pipeInsertPt(pp0, hit.seg, hit.t) : pipeDeleteSeg(pp0, hit.seg, rabUid));
                                return;
                              }
                              setSelPipe(sel ? null : pp.id);
                            }}
                          />
                          {pp.pts.slice(1).map((b, i) => {
                            const a = pp.pts[i];
                            const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
                            if (L < 0.005) return null;
                            const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
                            const rot = ang > 90 || ang < -90 ? ang + 180 : ang;
                            const mx = (a[0] + b[0]) / 2;
                            const my = (a[1] + b[1]) / 2;
                            return (
                              <text key={`s${i}`} x={mx} y={my} dy={-0.07} transform={`rotate(${rot} ${mx} ${my})`} fontSize={0.11 * k} fontWeight={700} textAnchor="middle" fill={col} pointerEvents="none" data-testid="pipe-seg-len">
                                {(Math.round(L * 100) / 100).toLocaleString('id-ID')} m
                              </text>
                            );
                          })}
                          {pp.pts.map((q, i) => {
                            const z = pipeZAt(pp, i);
                            const same = i > 0 && Math.hypot(pp.pts[i - 1][0] - q[0], pp.pts[i - 1][1] - q[1]) < 0.005;
                            return (
                              <g key={`p${i}`}>
                                <circle cx={q[0]} cy={q[1]} r={0.05 * k} fill="#ffffff" stroke={col} strokeWidth={0.025} pointerEvents="none" />
                                {!readOnly && !plumbTool && (
                                  <circle
                                    cx={q[0]}
                                    cy={q[1]}
                                    r={Math.max(0.1, 0.08 * k)}
                                    fill="#ffffff"
                                    fillOpacity={0.001}
                                    className="cursor-move"
                                    data-testid="pipe-pt"
                                    aria-label={`Titik pipa ${i + 1}`}
                                    onContextMenu={(e) => xHeldRef.current && e.preventDefault()}
                                    onPointerDown={(e) => {
                                      if (e.ctrlKey || e.metaKey) return;
                                      e.stopPropagation();
                                      // X + klik (kiri/kanan) = hapus titik; ruas naik/turun di titik ini ikut terhapus satu titik.
                                      if (xHeldRef.current && (e.button === 0 || e.button === 2)) {
                                        e.preventDefault();
                                        editPipe(pipeDeletePt(pp0, i));
                                        return;
                                      }
                                      if (e.button !== 0) return;
                                      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                                      setSelPipe(pp0.id);
                                      setDrag({ kind: 'pipePt', id: pp0.id, idx: i, x: q[0], y: q[1], moved: false });
                                    }}
                                  />
                                )}
                                <text x={q[0] + 0.09} y={q[1] + 0.16 + (same ? 0.14 : 0)} fontSize={0.1 * k} fill="#0f172a" data-testid="pipe-pt-el">
                                  EL {z > 0 ? '+' : ''}
                                  {z}
                                </text>
                              </g>
                            );
                          })}
                        </g>
                      );
                    })}
                </g>
              )}
              {/* QA 18 Des: dots balok manual terpilih — seret ujung (dot) atau seret balok (kedua ujung ikut). */}
              {selectedBeam && !selectedBeam.fixed && !readOnly && !canvasMode && (() => {
                const b = selectedBeam;
                const mvL = drag?.kind === 'beamLine' && drag.id === b.id ? drag : null;
                const mvP = drag?.kind === 'beamPt' && drag.id === b.id ? drag : null;
                let A: Pt = [b.x1 + (mvL?.dx || 0), b.y1 + (mvL?.dy || 0)];
                let B: Pt = [b.x2 + (mvL?.dx || 0), b.y2 + (mvL?.dy || 0)];
                if (mvP) {
                  if (mvP.end === 1) A = [mvP.x, mvP.y];
                  else B = [mvP.x, mvP.y];
                }
                const k = fontDot / 100;
                const bw = Math.max(0.12, Number(b.w) || editBeamDefaults(site, b).w);
                const col = b.kind === 'RING' ? '#dc2626' : b.kind === 'ANAK' || b.kind === 'SLOOF' ? '#0d9488' : '#7c3aed';
                return (
                  <g data-testid="beam-edit">
                    <line x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} stroke={col} strokeOpacity={0.35} strokeWidth={bw + 0.06} strokeLinecap="square" pointerEvents="none" />
                    <line x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} stroke={col} strokeWidth={0.025} strokeDasharray="0.08 0.05" pointerEvents="none" />
                    {([A, B] as Pt[]).map((q, qi) => (
                      <circle
                        key={qi}
                        cx={q[0]}
                        cy={q[1]}
                        r={0.11 * k}
                        fill="#ffffff"
                        stroke={col}
                        strokeWidth={0.04 * k}
                        className="cursor-move"
                        data-testid="beam-dot"
                        aria-label={`Ujung balok ${qi + 1}`}
                        onPointerDown={(e) => {
                          if (e.ctrlKey || e.metaKey || e.button !== 0) return;
                          e.stopPropagation();
                          (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                          setDrag({ kind: 'beamPt', id: b.id, end: (qi + 1) as 1 | 2, x: q[0], y: q[1], moved: false });
                        }}
                      />
                    ))}
                    {(mvL || mvP) && (
                      <text x={(A[0] + B[0]) / 2} y={(A[1] + B[1]) / 2 - 0.2} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" fill={col} pointerEvents="none" data-testid="beam-edit-len">
                        {fmt2(Math.hypot(B[0] - A[0], B[1] - A[1]))} m
                      </text>
                    )}
                  </g>
                );
              })()}
              {/* Revisi 15 Des B4b: edit garis atap manual di kanvas (drag garis, drag titik, snap). */}
              {site.rooftop?.floor === floor && !readOnly && !canvasMode && (
                <g data-testid="roof-line-edit">
                  {rooftopRooms(site).flatMap((rr) => {
                    const roof = roofOf(site, rr);
                    if (!roof || roof.hide_kuda) return [];
                    return (roof.lines || []).map((ln) => {
                      const isSel = selRoofLine?.lid === ln.id;
                      const mvL = drag?.kind === 'roofLine' && drag.lid === ln.id ? drag : null;
                      const mvP = drag?.kind === 'roofPt' && drag.lid === ln.id ? drag : null;
                      let A: Pt = [ln.x1 + (mvL?.dx || 0), ln.y1 + (mvL?.dy || 0)];
                      let B: Pt = [ln.x2 + (mvL?.dx || 0), ln.y2 + (mvL?.dy || 0)];
                      if (mvP) {
                        if (mvP.end === 1) A = [mvP.x, mvP.y];
                        else B = [mvP.x, mvP.y];
                      }
                      const k = fontDot / 100;
                      return (
                        <g key={ln.id} data-testid="roof-line" data-line-id={ln.id}>
                          {(isSel || mvL || mvP) && <line x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} stroke="#7c3aed" strokeWidth={0.06} strokeOpacity={0.55} pointerEvents="none" />}
                          <line
                            x1={A[0]}
                            y1={A[1]}
                            x2={B[0]}
                            y2={B[1]}
                            stroke="#7c3aed"
                            strokeOpacity={0.001}
                            strokeWidth={0.22}
                            className="cursor-move"
                            data-testid="roof-line-hit"
                            onPointerDown={(e) => {
                              if (e.ctrlKey || e.metaKey || e.button !== 0) return;
                              e.stopPropagation();
                              const p0 = toWorld(e.clientX, e.clientY);
                              (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                              setSelRoofLine({ rid: rr.id, lid: ln.id });
                              setDrag({ kind: 'roofLine', rid: rr.id, lid: ln.id, sx: p0.x, sy: p0.y, dx: 0, dy: 0, moved: false });
                            }}
                          />
                          {isSel &&
                            ([A, B] as Pt[]).map((q, qi) => (
                              <circle
                                key={qi}
                                cx={q[0]}
                                cy={q[1]}
                                r={0.12 * k}
                                fill="#ffffff"
                                stroke="#7c3aed"
                                strokeWidth={0.04 * k}
                                className="cursor-move"
                                data-testid={`roof-line-dot-${qi + 1}`}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  onChange(removeRoofPoint(site, rr.id, ln.id, (qi + 1) as 1 | 2));
                                  setSelRoofLine(null);
                                }}
                                onPointerDown={(e) => {
                                  if (e.ctrlKey || e.metaKey) return;
                                  e.stopPropagation();
                                  (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                                  setDrag({ kind: 'roofPt', rid: rr.id, lid: ln.id, end: (qi + 1) as 1 | 2, x: q[0], y: q[1], hint: '', moved: false });
                                }}
                              />
                            ))}
                          {mvP?.hint && (
                            <text x={mvP.x} y={mvP.y - 0.3} fontSize={0.14 * k} fontWeight={700} textAnchor="middle" fill="#6d28d9" pointerEvents="none">
                              {mvP.hint}
                            </text>
                          )}
                          {(isSel || mvP) && (
                            <text x={(A[0] + B[0]) / 2} y={(A[1] + B[1]) / 2 + 0.25} fontSize={0.12 * k} textAnchor="middle" fill="#6d28d9" pointerEvents="none">
                              {(Math.round(Math.hypot(B[0] - A[0], B[1] - A[1]) * 100) / 100).toLocaleString('id-ID')} m
                            </text>
                          )}
                        </g>
                      );
                    });
                  })}
                  {/* Info margin void kuda-kuda ke tepi dak saat ruangan rooftop dipilih / digeser. */}
                  {rooftopRooms(site).map((rr) => {
                    const kv = kudaVoid(rr);
                    const rc = d.pos.get(rr.id);
                    if (!kv || !rc || selectedRoom?.id !== rr.id) return null;
                    const mv = drag?.kind === 'voidMove' && drag.id === rr.id && drag.vid === kv.id ? drag : null;
                    const b = voidBox(kv);
                    const x0 = rc.x + b.x + (mv?.dx || 0);
                    const y0 = rc.y + b.y + (mv?.dy || 0);
                    const x1 = x0 + b.w;
                    const y1 = y0 + b.l;
                    const k = fontDot / 100;
                    const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
                    return (
                      <g key={rr.id} data-testid="kuda-margin-info" pointerEvents="none">
                        {kudaGaps(roomPolyOf(rr, rc), x0, y0, x1, y1).map(({ dir, a, b: c, len }) => {
                          const tall = dir === 'ATAS' || dir === 'BAWAH';
                          return (
                            <g key={dir} data-testid={`kuda-gap-${dir}`} data-len={len}>
                              <line x1={a[0]} y1={a[1]} x2={c[0]} y2={c[1]} stroke="#0891b2" strokeWidth={0.02} strokeDasharray="0.06 0.04" />
                              <text x={(a[0] + c[0]) / 2 + (tall ? 0.08 : 0)} y={(a[1] + c[1]) / 2 - (tall ? 0 : 0.06)} fontSize={0.12 * k} fontWeight={700} textAnchor={tall ? 'start' : 'middle'} fill="#0e7490">
                                {f2(len)} m
                              </text>
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Selama memilih ruangan atau grupnya terpilih, klik di atas lampu, perabot & dinding tetap mengenai ruangannya. */}
              {!readOnly && !canvasMode && !structTool && !lockKey && (groupPick || multiRoomIds.length > 0 || (groupOn && !groupIn)) &&
                rooms.map((r) => {
                  const rc = d.pos.get(r.id);
                  if (!rc || r.view_hidden || (!groupPick && !multiRoomIds.length && !groupOn?.room_ids.includes(r.id))) return null;
                  return <polygon key={`hit-${r.id}`} points={roomPolyOf(r, rc).map((p) => p.join(',')).join(' ')} fill="transparent" className={groupOn || multiRoomIds.includes(r.id) ? 'cursor-move' : 'cursor-pointer'} onPointerDown={(e) => beginRoomDown(e, r)} data-testid="room-hit" aria-label={r.name} />;
                })}
              {groupOn && !ground2d && !canvasMode && !structTool && (
                <GroupLayer
                  site={site}
                  floor={floor}
                  group={groupOn}
                  k={fontDot / 100}
                  angle={angle}
                  toWorld={toWorld}
                  readOnly={readOnly}
                  inside={!!groupIn}
                  ghost={drag?.kind === 'group' ? drag.d : keyMove?.t === 'group' ? keyMove.d : null}
                  onTurn={(deg) => onChange(rotateGroup(site, groupOn.id, deg))}
                  onAnchor={(p) => onChange(patchGroup(site, groupOn.id, { anchor: p }))}
                />
              )}
              {turnFurn && (
                <FurnTurn2D
                  key={turnFurn.id}
                  f={turnFurn}
                  k={(fontDot / 100) * 1.5}
                  angle={angle}
                  toWorld={toWorld}
                  renderPrim={(p, i) => renderPrim(p, i)}
                  onTurn={(f) => onChange({ ...site, furniture: (site.furniture || []).map((o) => (o.id === f.id ? { ...o, rot: f.rot } : o)) })}
                />
              )}
              {pickView && !ground2d && !canvasMode && !structTool && !lockKey && (
                <GroupLayer
                  site={pickView.site}
                  floor={floor}
                  group={pickView.group}
                  k={fontDot / 100}
                  angle={angle}
                  toWorld={toWorld}
                  readOnly={readOnly}
                  inside={false}
                  bare
                  ghost={drag?.kind === 'group' && drag.tap ? drag.d : keyMove?.t === 'pick' ? keyMove.d : null}
                  onTurn={(deg) => commitPick(rotateGroup(pickView.site, PICK_ID, deg))}
                  onAnchor={(p) => commitPick(patchGroup(pickView.site, PICK_ID, { anchor: p }))}
                />
              )}
              {dotsOn && (
                <DotPickLayer
                  all={dotAll}
                  picked={dotMove}
                  nudge={keyMove?.t === 'dots' ? keyMove.d : null}
                  k={fontDot / 100}
                  angle={angle}
                  tap={dotTool}
                  toWorld={toWorld}
                  onToggle={(ref) => {
                    // Dots yang ikut karena menempel dilepas lewat dots yang dipilih di titik yang sama.
                    const h = dotMove.find((x) => x.ref === ref);
                    const at = h && dotMine.find((m) => Math.hypot(m.p[0] - h.p[0], m.p[1] - h.p[1]) < 0.02);
                    toggleDot(dotRefs.includes(ref) ? ref : (at?.ref ?? ref));
                  }}
                  onMove={(q) => onChange(moveDots(site, dotMove, q, beamEdit.list))}
                />
              )}
              {calcPick && !view3d && <CalcLayer site={site} floor={floor} mode={calcPick} hidden={hiddenRoomIds} toWorld={toWorld} k={fontDot / 100} angle={angle} />}
              {!view3d && (rulerOn || (ruler.shown && ruler.rows.length > 0)) && <MeasureLayer tool={ruler} site={site} floor={floor} toWorld={toWorld} k={fontDot / 100} angle={angle} />}
              {tplPlace && !readOnly && <TemplateFrame2D place={tplPlace} floor={floor} onPose={(p) => putTemplate(tplPlace.t, tplPlace.base, tplPlace.floor, p)} toWorld={toWorld} renderPrim={renderPrim} />}
              {/* Lampu & alat listrik dari tab Finishing: pratinjau, lalu klik ruangan satu per satu. Paling atas supaya mezzanine, tangga, dan pintu tidak ikut tertekan */}
              {elSpot && canvasView === '2D' && <ElecDropLayer spot={elSpot} k={fontDot / 100} />}
              {elPick && !elOff && canvasView === '2D' && <ElecPlaceArea cx={vb.cx + pan.x} cy={vb.cy + pan.y} toWorld={toWorld} onAim={(p) => setElAim({ a: elPick, p })} onPlace={(p) => placeEl(elPick, p)} />}
              {checkMark?.floor === floor && (
                <g key={checkMark.id} className="pointer-events-none" data-testid="check-mark">
                  <circle cx={checkMark.at[0]} cy={checkMark.at[1]} r={0.55} fill="rgb(251 191 36 / 0.18)" stroke="#d97706" strokeWidth={0.05} />
                  <circle cx={checkMark.at[0]} cy={checkMark.at[1]} r={0.55} fill="none" stroke="#d97706" strokeWidth={0.05}>
                    <animate attributeName="r" values="0.55;1.4" dur="1.2s" repeatCount="4" />
                    <animate attributeName="opacity" values="0.9;0" dur="1.2s" repeatCount="4" fill="freeze" />
                  </circle>
                </g>
              )}
            </g>
          </svg>
            {mobile && checkMark && !sidebarOpen && (
              <button type="button" className="absolute left-2 top-2 z-20 inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 shadow-md [&_svg]:h-4 [&_svg]:w-4" onClick={() => setSidebarOpen(true)} data-testid="check-back">
                <ListChecks /> Kembali ke daftar
              </button>
            )}

            {selectedRoom && selectedRc && !selectedOp && floatPos && !lockOn && !dotsOn && (
                <>
                {/* Revisi 17 Des: tombol floating ruangan hanya ikon, bertumpuk ke bawah (25 Des): Edit · Salin · Informasi. Update 22 Des: Pengaturan bentuk (sudut) pindah ke Edit Ruangan. */}
                <div className="absolute z-20 flex flex-col gap-1.5" style={{ left: floatPos.left, top: floatPos.top }} data-testid="room-float-btns">
                <button
                  type="button"
                  className={FLOAT_ICON_BTN}
                  onClick={() => {
                    // HP: buka halaman penuh Edit Ruangan (banner denah + form), bukan panel samping.
                    if (mobile) {
                      setRoomPage(selectedRoom.id);
                      return;
                    }
                    setSidebarTab('rooms');
                    setAreaSub(selectedRoom.area ? 'area' : 'ruangan');
                    setSidebarOpen(true);
                  }}
                  title={`${selectedRoom.area ? 'Edit Area' : 'Edit Ruangan'} ${selectedRoom.name}`}
                  aria-label={`Edit Ruangan ${selectedRoom.name}`}
                  data-testid="room-edit-float"
                >
                  <PencilLine className="h-4 w-4" />
                </button>
                {!readOnly ? (
                  <button
                    type="button"
                    className={FLOAT_ICON_BTN}
                    onClick={() => copySelectedRoom(selectedRoom.id)}
                    title="Salin struktur & tampilan ruangan ini (Ctrl+C), tempel dengan Ctrl+V di kanvas"
                    aria-label={`Salin ${selectedRoom.name}`}
                    data-testid="room-copy-float"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                ) : (
                  <span />
                )}
                {!readOnly && <SizeClipFloat site={site} room={selectedRoom} cls={FLOAT_ICON_BTN} onSite={onChange} onMsg={setWallCycleMsg} />}
                {!readOnly && (
                  <button
                    type="button"
                    className={FLOAT_ICON_BTN}
                    onClick={() => {
                      setSidebarTab('tpl');
                      setSidebarOpen(true);
                    }}
                    title="Simpan ruangan ini sebagai template untuk proyek lain"
                    aria-label={`Jadikan ${selectedRoom.name} template`}
                    data-testid="room-template-float"
                  >
                    <LayoutTemplate className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  className={`${FLOAT_ICON_BTN} ${infoOpen ? 'ring-2 ring-primary' : ''}`}
                  onClick={() => setInfoOpen((v) => !v)}
                  aria-pressed={infoOpen}
                  title={`Informasi ${selectedRoom.name}`}
                  aria-label={`Informasi Ruangan ${selectedRoom.name}`}
                  data-testid="room-info-float"
                >
                  <Info className="h-4 w-4" />
                </button>
                {!readOnly && !ground2d && plots2d.length > 0 && (
                  <OrderFloatBtns what="denah" other="tanah" top={!plots2d.some((p) => p.front)} onTop={(v) => onChange(plots2d.reduce((s, p) => setPlot(s, p.id, { front: v ? undefined : true }), site))} />
                )}
                </div>
                {infoOpen && (
                  <RoomInfoFloat left={floatPos.left} room={floatPos.room} top={floatPos.top}>
                    <RoomInfoCard site={site} room={selectedRoom} onClose={() => setInfoOpen(false)} />
                  </RoomInfoFloat>
                )}
                </>
            )}

            {!selectedRoom && plotOn && plots2d.includes(plotOn) && floatPos && !readOnly && !lockOn && !dotsOn && !ground2d && !canvasMode && !structTool && (
              <div className="absolute z-20 flex flex-col gap-1.5" style={{ left: floatPos.left, top: floatPos.top }} data-testid="plot-float-btns">
                <OrderFloatBtns what="tanah" other="denah" top={!!plotOn.front} onTop={(v) => onChange(setPlot(site, plotOn.id, { front: v || undefined }))} />
              </div>
            )}

          {dotsOn && <DotPickBar count={dotMove.length} joined={dotJoin} tap={dotTool} mobile={mobile} onJoined={setDotJoin} onClose={closeDots} />}
          {multiRoomIds.length > 0 && !readOnly && (
            <MultiElevBar
              rooms={multiRoomIds.map((id) => site.rooms.find((x) => x.id === id)).filter((x): x is RabRoom => !!x)}
              site={site}
              onApply={(cm) => onChange(setRoomsElevCm(site, multiRoomIds, cm))}
              onGroup={groupPicked}
              pick={pickView}
              mobile={mobile}
              onSettings={() => {
                setSidebarTab('group');
                setSidebarOpen(true);
              }}
              tap={groupPick}
              onClose={() => {
                setMultiRoomIds([]);
                setGroupPick(false);
              }}
            />
          )}
          {groupPick && !multiRoomIds.length && !readOnly && (
            <div className="absolute left-1/2 top-3 z-30 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-card border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-md" role="status" data-testid="group-pick-hint">
              {mobile ? 'Ketuk' : 'Klik'} ruangan yang ingin dipilih
              <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={() => setGroupPick(false)} aria-label="Batal memilih ruangan">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {groupOn && !view3d && (
            <GroupBar
              site={site}
              group={groupOn}
              readOnly={readOnly}
              mobile={mobile}
              inside={groupIn ? (site.rooms.find((r) => r.id === groupIn)?.name ?? null) : null}
              onInside={() => {
                setGroupIn(null);
                setSelectedRoomId(null);
              }}
              onSettings={() => {
                setSidebarTab('group');
                setSidebarOpen(true);
              }}
              onClose={() => selectGroup(null)}
              onSite={onChange}
            />
          )}

          {attachMenu && (
            <div className="absolute z-40 w-72 rounded-card border border-violet-200 bg-white p-2 text-xs shadow-xl" style={{ left: attachMenu.left, top: attachMenu.top }} role="menu" data-testid="beam-attach-menu">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">Mode tumpuan balok induk / anak / ring</span>
                <button type="button" aria-label="Tutup" className="grid h-6 w-6 place-items-center rounded text-slate-400 hover:bg-slate-100" onClick={() => setAttachMenu(null)}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {(
                [
                  ['SAME', 'Ujung Balok di Kolom Ini', 'Ujung menempel ke kolom lantai ini, lalu dinding.'],
                  ['BELOW', 'Ujung Balok di Kolom Lantai Bawah', 'Ujung menempel ke kolom lantai di bawahnya (balok induk/anak).'],
                  ['FREE', 'Buat Secara Bebas', 'Tanpa menempel ke kolom; hanya menempel ke sesama balok induk/anak/ring.'],
                ] as const
              ).map(([v, label, hint]) => {
                const on = (site.beam_attach || 'SAME') === v;
                return (
                  <button
                    key={v}
                    type="button"
                    role="menuitemradio"
                    aria-checked={on}
                    className={`flex w-full flex-col items-start rounded-control px-2 py-1.5 text-left hover:bg-violet-50 ${on ? 'bg-violet-100' : ''}`}
                    onClick={() => {
                      onChange({ ...site, beam_attach: v === 'SAME' ? undefined : v });
                      setAttachMenu(null);
                      setStructHint(`Mode tumpuan balok: ${label}.`);
                    }}
                    data-testid={`attach-menu-${v.toLowerCase()}`}
                  >
                    <span className="font-semibold text-slate-900">{on ? '● ' : ''}{label}</span>
                    <span className="text-[0.6875rem] text-slate-600">{hint}</span>
                  </button>
                );
              })}
            </div>
          )}

          {opPick && (
            <div className="absolute z-40 w-64 rounded-card border border-sky-200 bg-white p-2 text-xs shadow-xl" style={{ left: opPick.left, top: opPick.top }} role="menu" data-testid="op-pick">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">Pilih bukaan ({opPick.keys.length})</span>
                <button type="button" aria-label="Tutup" className="grid h-6 w-6 place-items-center rounded text-slate-400 hover:bg-slate-100" onClick={() => setOpPick(null)}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {opPick.keys.map((k) => {
                const o = d.openings.find((x) => opKey(x) === k);
                if (!o) return null;
                const ang = o.ang ?? (o.o === 'V' ? 90 : 0);
                const [cx, cy] = linePoint(o.o, o.c, (o.a + o.b) / 2, ang);
                const win = o.type.kind === 'JENDELA';
                const sill = win ? (o.sill ?? windowSill(site, o.type)) : 0;
                return (
                  <button
                    key={k}
                    type="button"
                    role="menuitem"
                    className={`flex w-full flex-col items-start rounded-control px-2 py-1.5 text-left hover:bg-sky-50 ${selectedOpKey === k ? 'bg-sky-100' : ''}`}
                    onClick={() => {
                      setSelectedOpKey(k);
                      setSelectedRoomId(null);
                      setOpPick(null);
                    }}
                    data-testid="op-pick-item"
                  >
                    <span className="font-semibold text-slate-900">
                      {o.type.code} · {o.type.name} <span className="font-normal text-slate-500">({names.get(o.room_id)})</span>
                    </span>
                    <span className="text-[0.6875rem] text-slate-600">
                      {win ? `EL ${Math.round(sill * 100)}–${Math.round((sill + holeH(o.type)) * 100)} cm` : 'EL 0 cm'} · X {fmt2(cx)} · Y {fmt2(cy)} m
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {pipeAdd && !readOnly && <PipeAddCard site={site} floor={floor} ground={ground2d} draft={pipeAdd} error={pipeAddErr} onDraft={(d) => (setPipeAdd(d), setPipeAddErr(''))} onDone={finishPipeAdd} onClose={() => setPipeAdd(null)} />}
          {railPick && !readOnly && railActive && (
            <div className="absolute left-1/2 top-3 z-30 flex max-w-[92%] -translate-x-1/2 flex-wrap items-center gap-2 rounded-control border-[1.5px] border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 shadow" data-testid="rail-pick-banner">
              Klik titik tiang railing ({railActive.side === 'KIRI' ? 'kiri' : 'kanan'}) di anak tangga, urut dari bawah. Shift + klik = sudut 45° / 90° / 135° … dari tiang sebelumnya. {railActive.posts.length} tiang.
              <button type="button" className="rounded-control border border-amber-400 bg-white px-2 py-0.5" disabled={!railActive.posts.length} onClick={() => setRailPosts(railActive.posts.slice(0, -1))} data-testid="rail-pick-undo">
                Hapus tiang terakhir
              </button>
              <button type="button" className="rounded-control border border-amber-500 bg-amber-400 px-2 py-0.5 text-slate-900" onClick={() => setRailPick(null)} data-testid="rail-pick-done">
                Selesai
              </button>
            </div>
          )}
          {stairPick && !readOnly && (
            <div className="absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-2 rounded-control border-[1.5px] border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 shadow" data-testid="stair-pick-banner">
              Klik titik awal (anak tangga pertama) di {floorName(site, floor)}. Ujung atas otomatis menempel ke void.
              <button type="button" className="rounded-control border border-amber-400 bg-white px-2 py-0.5" onClick={() => setStairPick(null)}>
                Batal
              </button>
            </div>
          )}
        </div>
      </div>

      {rulerOn && <MeasurePanel tool={ruler} mobile={mobile} />}
      {calcOpen && (
        <CalcPanel
          site={site}
          mobile={mobile}
          pick={calcPick}
          onPick={(m) => {
            if (m) {
              stopTools();
            }
            setCalcPick(m);
          }}
          onClose={closeCalc}
        />
      )}
      {mobile && roomPage && site.rooms.some((r) => r.id === roomPage) && (
        <RoomEditPage
          site={site}
          readOnly={readOnly}
          onSave={onChange}
          roomId={roomPage}
          onSelect={setRoomPage}
          zoomStyle={uiZoom}
          onUndo={undo}
          onRedo={redo}
          onSaveNow={markSaved}
          savedAt={savedAt}
          canUndo={pastRef.current.length > 0}
          canRedo={futureRef.current.length > 0}
          onCalc={() => (calcOpen ? closeCalc() : openCalc())}
          onClose={() => {
            // Kembali ke kanvas: buka lantai ruangan terakhir yang diedit dan tetap pilih ruangan itu.
            const r = site.rooms.find((x) => x.id === roomPage);
            setRoomPage(null);
            if (!r) return;
            if (floorKey(r) !== floor) onFloorChange(floorKey(r));
            setSelectedRoomId(r.id);
          }}
        />
      )}
      {panelPage && <PanelEditPage site={site} id={panelPage} readOnly={readOnly} onSite={onChange} onClose={() => setPanelPage(null)} zoomStyle={uiZoom} />}
      {/* Modal edit catatan */}
      {pdfOpen && (
        <PdfDownloadModal
          site={site}
          title={title}
          floor={floor}
          initial={{ showStruct, beam: beamView, extra: extraShow.filter((k) => k !== 'BESI' && k !== 'DAK' && k !== 'INDUK'), viewStair, viewRoom, dims: showDims, dimModes }}
          onClose={() => setPdfOpen(false)}
        />
      )}
      {linkOpen && rabId && <ClientLinkPanel rabId={rabId} site={site} title={projectName || title} onClose={() => setLinkOpen(false)} />}
      {workOpen && <WorkDrawingModal site={site} title={title} projectName={projectName} onSite={readOnly || editLock ? undefined : onChange} onClose={() => setWorkOpen(false)} />}
      {exp3dOpen && <Export3DModal site={site} title={title} onClose={() => setExp3dOpen(false)} />}
      {editingNote && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4" onClick={() => setEditingNote(null)}>
          <div className="flex w-full max-w-sm flex-col gap-3 rounded-sheet bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Edit Catatan Denah">
            <h3 className="text-sm font-bold text-slate-900">Catatan Denah</h3>
            <textarea
              rows={3}
              disabled={readOnly}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Tulis catatan di sini…"
              className="w-full rounded-control border-[1.5px] border-slate-200 bg-white p-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
              autoFocus
            />
            <div className="flex items-center justify-between gap-2">
              {!readOnly ? (
                <button type="button" className={`${btnSecondary} text-red-700`} onClick={() => deleteNote(editingNote.id)}>
                  <Trash2 /> Hapus
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button type="button" className={btnSecondary} onClick={() => setEditingNote(null)}>
                  Tutup
                </button>
                {!readOnly && (
                  <button type="button" className={btnPrimary} onClick={saveNoteText}>
                    Simpan
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

