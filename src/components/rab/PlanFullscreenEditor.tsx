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
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Compass,
  Download,
  FlipHorizontal2,
  LayoutGrid,
  Maximize2,
  MessageSquarePlus,
  MoveHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Ruler,
  Trash2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { rabUid } from '@/lib/rab/rabStore';
import { SIDE_NAMES } from '@/lib/rab/rabRooms';
import {
  applySideFixes,
  contacts,
  drawFloor,
  floorKey,
  floorsOf,
  layoutFloor,
  moveOpeningToSide,
  patchOpeningPlacement,
  roomPolyOf,
  sideFixes,
  toggleWallSegment,
  wallClickableSegments,
  type PlacedOpening,
  type Prim,
  type Rect,
} from '@/lib/rab/rabPlan';
import { DIM_MODE_LABEL, boundsWithNotes, dimensionPrims, noteBoxOf } from '@/lib/rab/rabPlanExtras';
import { structurePrims } from '@/lib/rab/rabStructure';
import { fromWorldPoly, hasPoly, isFreeRoom, lineParam, linePoint, normRot, polyArea, type Pt } from '@/lib/rab/rabGeom';
import type { DimMode, RabPlanNote, RabRoom, RabSiteModel } from '@/types/rab';
import { OpeningTypesSection, RoomsListSection } from './SiteFormSections';
import { StairsSection } from './StairsPanel';
import { stairGeometry, stairsOn } from '@/lib/rab/rabStairs';
import { DraftNumber, btnGhostSm, btnPrimary, btnSecondary } from './RabUi';

const SNAP = 0.05;
const STICK = 0.25;
export const PLAN_STROKE: Record<Prim['layer'], string> = {
  AS: '#ef4444',
  DINDING: '#0f172a',
  PINTU: '#16a34a',
  JENDELA: '#2563eb',
  TEKS: '#334155',
  KOLOM: '#c026d3',
  PONDASI: '#64748b',
  DIMENSI: '#0284c7',
  CATATAN: '#64748b',
  TANGGA: '#b45309',
};

const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const normDeg = (d: number) => Math.round((((d % 360) + 360) % 360) * 10) / 10;

export function planArcPath(p: Extract<Prim, { k: 'A' }>): string {
  const rad = (d: number) => (d * Math.PI) / 180;
  const x0 = p.cx + p.r * Math.cos(rad(p.a0));
  const y0 = p.cy + p.r * Math.sin(rad(p.a0));
  const x1 = p.cx + p.r * Math.cos(rad(p.a1));
  const y1 = p.cy + p.r * Math.sin(rad(p.a1));
  return `M ${x0} ${y0} A ${p.r} ${p.r} 0 0 1 ${x1} ${y1}`;
}

export function renderPrim(p: Prim, i: number) {
  if (p.k === 'L') {
    return (
      <line
        key={i}
        x1={p.x1}
        y1={p.y1}
        x2={p.x2}
        y2={p.y2}
        stroke={PLAN_STROKE[p.layer]}
        strokeWidth={p.layer === 'AS' ? 0.012 : p.layer === 'DIMENSI' ? 0.016 : 0.025}
        strokeDasharray={p.layer === 'AS' ? '0.15 0.06 0.03 0.06' : p.layer === 'PONDASI' ? '0.08 0.05' : undefined}
      />
    );
  }
  if (p.k === 'A') {
    return <path key={i} d={planArcPath(p)} fill="none" stroke={PLAN_STROKE[p.layer]} strokeWidth={0.015} />;
  }
  return (
    <text
      key={i}
      x={p.x}
      y={p.y}
      fontSize={p.h}
      textAnchor="middle"
      dominantBaseline="middle"
      fill={PLAN_STROKE[p.layer]}
      fontWeight={p.h > 0.2 ? 700 : p.layer === 'DIMENSI' ? 600 : 400}
      transform={p.rot ? `rotate(${p.rot} ${p.x} ${p.y})` : undefined}
    >
      {p.text}
    </text>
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
  | { kind: 'note'; id: string; dx: number; dy: number; x: number; y: number; moved: boolean }
  | { kind: 'opening'; op: PlacedOpening; grabDelta: number; curOffset: number; moved: boolean }
  | { kind: 'pan'; startX: number; startY: number; panX: number; panY: number }
  | { kind: 'rotate'; startPointerAngle: number; baseAngle: number }
  | { kind: 'vertex'; id: string; idx: number; world: Pt[]; hint: string; moved: boolean }
  | { kind: 'stair'; id: string; dx: number; dy: number; x: number; y: number; moved: boolean };

/** Urutan titik sudut poligon (P0..P3) = keliling: sisi ke-i (traversal) dari P[i] ke P[i+1]. */
const SNAP_PT = 0.2;
const SNAP_DEG = 3;

/**
 * Tahap 3: snap titik sudut saat di-drag.
 * Prioritas: titik sudut ruangan lain → sejajar sumbu X/Y dengan titik tetangga → sudut istimewa (kelipatan 15°)
 * atau sejajar sisi berlawanan → grid 5 cm.
 */
function snapVertex(p: Pt, idx: number, poly: Pt[], others: Pt[]): { p: Pt; hint: string } {
  let best: Pt | null = null;
  let bd = SNAP_PT;
  for (const q of others) {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  if (best) return { p: [best[0], best[1]], hint: 'Titik sudut ruangan lain' };
  const prev = poly[(idx + 3) % 4];
  const next = poly[(idx + 1) % 4];
  let x = p[0];
  let y = p[1];
  const hints: string[] = [];
  for (const nb of [prev, next]) {
    if (Math.abs(x - nb[0]) < SNAP_PT * 0.6 && !hints.includes('X')) {
      x = nb[0];
      hints.push('X');
    }
    if (Math.abs(y - nb[1]) < SNAP_PT * 0.6 && !hints.includes('Y')) {
      y = nb[1];
      hints.push('Y');
    }
  }
  if (hints.length) return { p: [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000], hint: `Sejajar sumbu ${hints.join(' & ')}` };
  // Sudut istimewa / sejajar sisi berlawanan, diukur dari titik tetangga sebelumnya.
  const dx = p[0] - prev[0];
  const dy = p[1] - prev[1];
  const len = Math.hypot(dx, dy);
  if (len > 0.3) {
    const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    const opp = poly[(idx + 2) % 4];
    const oppNext = poly[(idx + 3) % 4];
    const oppAng = (Math.atan2(oppNext[1] - opp[1], oppNext[0] - opp[0]) * 180) / Math.PI;
    const cands: { a: number; hint: string }[] = [
      { a: Math.round(ang / 15) * 15, hint: `Sudut ${(((Math.round(ang / 15) * 15) % 360) + 360) % 360}°` },
      { a: oppAng + 180, hint: 'Sejajar sisi berlawanan' },
      { a: oppAng, hint: 'Sejajar sisi berlawanan' },
    ];
    for (const c of cands) {
      const diff = Math.abs(((((ang - c.a) % 360) + 540) % 360) - 180);
      if (diff < SNAP_DEG) {
        const t = (c.a * Math.PI) / 180;
        const L = Math.round(len / SNAP) * SNAP;
        return { p: [Math.round((prev[0] + Math.cos(t) * L) * 1000) / 1000, Math.round((prev[1] + Math.sin(t) * L) * 1000) / 1000], hint: c.hint };
      }
    }
  }
  return { p: [snap(p[0]), snap(p[1])], hint: 'Grid 5 cm' };
}

/** Geser ruangan bebas: tempelkan titik sudutnya ke titik sudut ruangan lain bila dekat. */
function stickFree(moving: Pt[], others: Pt[]): Pt {
  let best: Pt = [0, 0];
  let bd = STICK;
  for (const m of moving) {
    for (const q of others) {
      const d = Math.hypot(q[0] - m[0], q[1] - m[1]);
      if (d < bd) {
        bd = d;
        best = [q[0] - m[0], q[1] - m[1]];
      }
    }
  }
  return best;
}

/** Sudut dalam di titik ke-i (derajat). */
function interiorAngle(poly: Pt[], i: number): number {
  const p = poly[i];
  const a = poly[(i + 3) % 4];
  const b = poly[(i + 1) % 4];
  const v1 = [a[0] - p[0], a[1] - p[1]];
  const v2 = [b[0] - p[0], b[1] - p[1]];
  const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / ((Math.hypot(v1[0], v1[1]) || 1) * (Math.hypot(v2[0], v2[1]) || 1));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

const opKey = (op: Pick<PlacedOpening, 'room_id' | 'opening_idx' | 'unit_idx'>) => `${op.room_id}:${op.opening_idx}:${op.unit_idx}`;
const fmt2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function PlanFullscreenEditor({
  site,
  readOnly,
  onChange,
  title,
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
}: {
  site: RabSiteModel;
  readOnly: boolean;
  onChange: (next: RabSiteModel) => void;
  title: string;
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
}) {
  const floors = floorsOf(site);
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const notes = useMemo(() => (site.notes || []).filter((n) => (n.floor ?? 1) === floor), [site.notes, floor]);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'rooms' | 'types' | 'stairs'>('rooms');
  const [selectedStairId, setSelectedStairId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [angle, setAngle] = useState(0);
  const [angleDraft, setAngleDraft] = useState('0');
  const [placingNote, setPlacingNote] = useState(false);
  const [editingNote, setEditingNote] = useState<RabPlanNote | null>(null);
  const [noteText, setNoteText] = useState('');
  const [selectedOpKey, setSelectedOpKey] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const worldRef = useRef<SVGGElement>(null);

  const d = useMemo(() => {
    const dr = drawFloor(site, floor);
    const prims = [
      ...(showStruct ? structurePrims(site, floor) : []),
      ...dr.prims,
      ...(showDims ? dimensionPrims(site, floor, dimMode) : []),
    ];
    return { ...dr, prims };
  }, [site, floor, showStruct, showDims, dimMode]);

  const wallSegments = useMemo(() => wallClickableSegments(site, floor, d.pos), [site, floor, d.pos]);
  const selectedOp = useMemo(() => (selectedOpKey ? d.openings.find((o) => opKey(o) === selectedOpKey) || null : null), [d.openings, selectedOpKey]);
  const stairsHere = useMemo(() => stairsOn(site.stairs, floor), [site.stairs, floor]);
  const stairGeos = useMemo(() => new Map(stairsHere.map((st) => [st.id, stairGeometry(st)])), [stairsHere]);
  const selectedRoom = selectedRoomId ? rooms.find((r) => r.id === selectedRoomId) || null : null;
  const selectedRc = selectedRoom ? d.pos.get(selectedRoom.id) || null : null;
  const stepCm = Math.max(1, Math.round(Number(site.opening_step_cm) || 10));
  const stepM = stepCm / 100;

  const fixes = useMemo(() => sideFixes(site), [site]);
  const cs = useMemo(() => contacts(site), [site]);
  const names = useMemo(() => new Map(site.rooms.map((r) => [r.id, r.name])), [site.rooms]);

  const pad = 1.6;
  const vb = useMemo(() => {
    const b = boundsWithNotes(d.bounds, notes);
    const x0 = b.x0 - pad;
    const y0 = b.y0 - pad;
    const w = Math.max(4, b.x1 - b.x0 + pad * 2);
    const h = Math.max(4, b.y1 - b.y0 + pad * 2);
    return { x: x0, y: y0, w, h, cx: x0 + w / 2, cy: y0 + h / 2 };
  }, [d.bounds, notes]);

  // Sinkron input derajat saat angle berubah dari drag / tombol reset.
  useEffect(() => {
    setAngleDraft(String(Math.round(angle * 10) / 10));
  }, [angle]);

  // Esc untuk tutup modal catatan / keluar mode placing / keluar fullscreen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (editingNote) setEditingNote(null);
      else if (placingNote) setPlacingNote(false);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingNote, placingNote, onClose]);

  // Ctrl + Scroll untuk zoom in/out kanvas DWG tanpa memicu zoom browser.
  useEffect(() => {
    const el = canvasBoxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setZoom((z) => Math.max(0.25, Math.min(8, Math.round(z * factor * 1000) / 1000)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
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

  const beginCanvasDown = (e: React.PointerEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      setDrag({ kind: 'rotate', startPointerAngle: pointerAngleFromCenter(e.clientX, e.clientY), baseAngle: angle });
      return;
    }
    if (placingNote && !readOnly) {
      const p = toWorld(e.clientX, e.clientY);
      const created: RabPlanNote = { id: rabUid(), floor, x: snap(p.x), y: snap(p.y), text: 'Catatan baru' };
      onChange({ ...site, notes: [...(site.notes || []), created] });
      setPlacingNote(false);
      setEditingNote(created);
      setNoteText(created.text);
      return;
    }
    setSelectedOpKey(null);
    setSelectedRoomId(null);
    setSelectedStairId(null);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'pan', startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y });
  };

  const beginRoomDown = (e: React.PointerEvent, r: RabRoom) => {
    if (e.ctrlKey || e.metaKey || placingNote) return; // biarkan ditangani SVG (rotate / place note)
    e.stopPropagation();
    setSelectedRoomId(r.id);
    setSelectedOpKey(null);
    setSelectedStairId(null);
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

  const beginStairDown = (e: React.PointerEvent, id: string) => {
    if (e.ctrlKey || e.metaKey || placingNote) return;
    e.stopPropagation();
    setSelectedStairId(id);
    setSelectedRoomId(null);
    setSelectedOpKey(null);
    setSidebarTab('stairs');
    setSidebarOpen(true);
    const st = stairsHere.find((x) => x.id === id);
    if (readOnly || !st) return;
    const p = toWorld(e.clientX, e.clientY);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'stair', id, dx: p.x - st.x, dy: p.y - st.y, x: st.x, y: st.y, moved: false });
  };

  const beginVertexDown = (e: React.PointerEvent, r: RabRoom, idx: number) => {
    if (e.ctrlKey || e.metaKey || placingNote || readOnly) return;
    e.stopPropagation();
    const rc = d.pos.get(r.id);
    if (!rc) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'vertex', id: r.id, idx, world: roomPolyOf(r, rc), hint: '', moved: false });
  };

  /** Simpan 4 titik sudut dunia ke ruangan (poligon lokal + posisi + P/L kotak pembatas). */
  const commitWorldPoly = (roomId: string, world: Pt[]) => {
    const room = site.rooms.find((x) => x.id === roomId);
    if (!room) return;
    const f = fromWorldPoly(world, normRot(room.rot));
    const s = materialize(site);
    onChange({
      ...s,
      rooms: s.rooms.map((x) => (x.id === roomId ? { ...x, poly: f.poly, x: f.x, y: f.y, width: f.width, length: f.length } : x)),
    });
  };

  const beginOpeningDown = (e: React.PointerEvent, op: PlacedOpening) => {
    if (e.ctrlKey || e.metaKey || placingNote) return;
    e.stopPropagation();
    setSelectedOpKey(opKey(op));
    if (readOnly) return;
    const p = toWorld(e.clientX, e.clientY);
    const coord = lineParam(op.o, op.c, p.x, p.y, op.ang ?? (op.o === 'V' ? 90 : 0)).t;
    const curOffset = Math.round((op.a - op.wall_a) * 1000) / 1000;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'opening', op, grabDelta: coord - op.a, curOffset, moved: false });
  };

  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    if (drag.kind === 'rotate') {
      const cur = pointerAngleFromCenter(e.clientX, e.clientY);
      setAngle(normDeg(drag.baseAngle + (cur - drag.startPointerAngle)));
      return;
    }
    if (drag.kind === 'pan') {
      const box = canvasBoxRef.current?.getBoundingClientRect();
      if (!box) return;
      // Skala pixel ke meter di viewBox sebelum zoom & rotasi.
      const scaleFit = Math.min(box.width / vb.w, box.height / vb.h);
      const dxM = (e.clientX - drag.startX) / (scaleFit * zoom);
      const dyM = (e.clientY - drag.startY) / (scaleFit * zoom);
      const rad = (-angle * Math.PI) / 180;
      const wx = dxM * Math.cos(rad) - dyM * Math.sin(rad);
      const wy = dxM * Math.sin(rad) + dyM * Math.cos(rad);
      setPan({ x: drag.panX - wx, y: drag.panY - wy });
      return;
    }
    if (drag.kind === 'stair') {
      const p = toWorld(e.clientX, e.clientY);
      const nx = snap(p.x - drag.dx);
      const ny = snap(p.y - drag.dy);
      setDrag({ ...drag, x: nx, y: ny, moved: drag.moved || Math.abs(nx - drag.x) > 0.02 || Math.abs(ny - drag.y) > 0.02 });
      return;
    }
    if (drag.kind === 'vertex') {
      const p = toWorld(e.clientX, e.clientY);
      const sn = snapVertex([p.x, p.y], drag.idx, drag.world, otherVerts(drag.id));
      const world = drag.world.map((q, i) => (i === drag.idx ? sn.p : q));
      setDrag({ ...drag, world, hint: sn.hint, moved: true });
      return;
    }
    if (drag.kind === 'opening') {
      const p = toWorld(e.clientX, e.clientY);
      const coord = lineParam(drag.op.o, drag.op.c, p.x, p.y, drag.op.ang ?? (drag.op.o === 'V' ? 90 : 0)).t;
      const w = drag.op.b - drag.op.a;
      const wallLen = drag.op.wall_b - drag.op.wall_a;
      const raw = coord - drag.grabDelta - drag.op.wall_a;
      const snapped = Math.round(raw / stepM) * stepM;
      const curOffset = Math.max(0, Math.min(Math.max(0, wallLen - w), Math.round(snapped * 1000) / 1000));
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
    const p = toWorld(e.clientX, e.clientY);
    const raw = { ...drag.rc, x: snap(p.x - drag.dx), y: snap(p.y - drag.dy) };
    const movingRoom = rooms.find((r) => r.id === drag.id);
    if (movingRoom && isFreeRoom(movingRoom)) {
      // Tahap 3: ruangan diputar / bersisi miring menempel lewat titik sudutnya.
      const [sx, sy] = stickFree(roomPolyOf(movingRoom, raw), otherVerts(drag.id));
      setDrag({ ...drag, rc: { ...raw, x: Math.round((raw.x + sx) * 1000) / 1000, y: Math.round((raw.y + sy) * 1000) / 1000 } });
      return;
    }
    const others = rooms
      .filter((r) => r.id !== drag.id)
      .map((r) => d.pos.get(r.id)!)
      .filter(Boolean);
    setDrag({ ...drag, rc: stick(raw, others) });
  };

  const onUp = () => {
    if (!drag) return;
    if (drag.kind === 'room') {
      const s = materialize(site);
      const orig = d.pos.get(drag.id);
      if (orig && (Math.abs(orig.x - drag.rc.x) > 1e-3 || Math.abs(orig.y - drag.rc.y) > 1e-3)) {
        onChange({ ...s, rooms: s.rooms.map((r) => (r.id === drag.id ? { ...r, x: drag.rc.x, y: drag.rc.y } : r)) });
      }
    } else if (drag.kind === 'stair') {
      if (drag.moved) onChange({ ...site, stairs: (site.stairs || []).map((x) => (x.id === drag.id ? { ...x, x: drag.x, y: drag.y } : x)) });
    } else if (drag.kind === 'vertex') {
      if (drag.moved) commitWorldPoly(drag.id, drag.world);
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

  return (
    <div className="fixed inset-0 z-[65] flex flex-col bg-slate-100" role="dialog" aria-modal="true" aria-label="Editor DWG Fullscreen" data-testid="plan-fullscreen-editor">
      {/* Toolbar atas */}
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 shadow-sm">
        <button
          type="button"
          className={btnSecondary}
          onClick={() => setSidebarOpen((v) => !v)}
          title={sidebarOpen ? 'Sembunyikan panel kiri' : 'Tampilkan panel kiri'}
        >
          {sidebarOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
          <span className="hidden sm:inline">{sidebarOpen ? 'Tutup Panel' : 'Ruangan & Bukaan'}</span>
        </button>

        <div className="flex items-center gap-2">
          <Maximize2 className="h-4 w-4 text-primary" />
          <span className="text-sm font-bold text-slate-900">Editor DWG</span>
          <span className="hidden text-xs text-slate-500 md:inline">· {title}</span>
        </div>

        {floors.length > 1 && (
          <div className="flex gap-1" role="tablist" aria-label="Lantai DWG">
            {floors.map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={f === floor}
                onClick={() => onFloorChange(f)}
                className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold ${
                  f === floor ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 text-slate-600'
                }`}
              >
                Lt. {f}
              </button>
            ))}
          </div>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="inline-flex min-h-[34px] items-center gap-1.5 rounded-control border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={showStruct} onChange={(e) => onShowStructChange(e.target.checked)} className="h-4 w-4 accent-primary" />
            Kolom & cakar ayam
          </label>

          <div className="inline-flex items-center gap-1 rounded-control border border-slate-200 bg-white px-2 py-1 text-xs">
            <label className="inline-flex items-center gap-1 font-semibold text-slate-700">
              <input type="checkbox" checked={showDims} onChange={(e) => onShowDimsChange(e.target.checked)} className="h-4 w-4 accent-primary" />
              <Ruler className="h-3.5 w-3.5 text-sky-700" />
              Dimensi
            </label>
            {showDims && (
              <select
                aria-label="Mode ukur dimensi dinding"
                value={dimMode}
                onChange={(e) => onDimModeChange(e.target.value as DimMode)}
                className="ml-1 h-7 rounded border border-slate-200 bg-slate-50 px-1.5 text-xs font-medium text-slate-800"
              >
                {(Object.keys(DIM_MODE_LABEL) as DimMode[]).map((m) => (
                  <option key={m} value={m}>
                    {DIM_MODE_LABEL[m]}
                  </option>
                ))}
              </select>
            )}
          </div>

          {!readOnly && (
            <button
              type="button"
              className={placingNote ? btnPrimary : btnSecondary}
              onClick={() => setPlacingNote((v) => !v)}
              title="Klik lalu tap di kanvas untuk menaruh kotak catatan"
            >
              <MessageSquarePlus /> {placingNote ? 'Klik di Denah…' : 'Tambah Catatan'}
            </button>
          )}

          {!readOnly && (
            <button type="button" className={btnGhostSm} onClick={relayout} title="Susun ulang ruangan lantai ini berjajar">
              <LayoutGrid /> Tata otomatis
            </button>
          )}

          <button type="button" className={btnSecondary} onClick={onDownloadDxf}>
            <Download /> Unduh DXF
          </button>

          <button type="button" className={btnPrimary} onClick={onClose}>
            <X /> Selesai
          </button>
        </div>
      </header>

      {/* Body: Panel Kiri + Kanvas DWG */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {sidebarOpen && (
          <aside className="absolute inset-y-0 left-0 z-20 flex w-[min(92vw,390px)] flex-col border-r border-slate-200 bg-slate-50 shadow-xl md:static md:w-[370px] lg:w-[400px] md:shadow-none">
            <div className="flex gap-1 border-b border-slate-200 bg-white p-2">
              <button
                type="button"
                onClick={() => setSidebarTab('rooms')}
                className={`flex-1 rounded-control px-3 py-2 text-xs font-bold ${
                  sidebarTab === 'rooms' ? 'bg-primary text-primary-fg' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Ruangan ({site.rooms.length})
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('types')}
                className={`flex-1 rounded-control px-3 py-2 text-xs font-bold ${
                  sidebarTab === 'types' ? 'bg-primary text-primary-fg' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Tipe Pintu & Jendela
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('stairs')}
                className={`flex-1 rounded-control px-3 py-2 text-xs font-bold ${
                  sidebarTab === 'stairs' ? 'bg-primary text-primary-fg' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Tangga ({stairsHere.length})
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3 flex flex-col gap-3">
              {sidebarTab === 'rooms' ? (
                <RoomsListSection site={site} readOnly={readOnly} onSave={onChange} compact />
              ) : sidebarTab === 'stairs' ? (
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
                />
              ) : (
                <OpeningTypesSection site={site} readOnly={readOnly} onSave={onChange} compact />
              )}
            </div>
          </aside>
        )}

        {/* Kanvas Utama */}
        <div
          ref={canvasBoxRef}
          onContextMenu={(e) => {
            if (e.ctrlKey || drag?.kind === 'rotate') e.preventDefault();
          }}
          className={`relative flex-1 overflow-hidden bg-[linear-gradient(#e2e8f0_1px,transparent_1px),linear-gradient(90deg,#e2e8f0_1px,transparent_1px)] bg-[size:24px_24px] bg-white ${
            placingNote ? 'cursor-crosshair' : drag?.kind === 'pan' ? 'cursor-grabbing' : drag?.kind === 'rotate' ? 'cursor-alias' : 'cursor-grab'
          }`}
        >
          {/* Kompas arah mata angin + input derajat */}
          <div className="absolute right-3 top-3 z-10 flex items-center gap-2 rounded-card border border-slate-200 bg-white/95 px-2.5 py-2 shadow-md backdrop-blur">
            <button
              type="button"
              onClick={() => setAngle(0)}
              title="Klik untuk reset arah Utara ke atas (0°)"
              className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100"
              aria-label="Kompas arah mata angin"
            >
              <svg viewBox="-22 -22 44 44" className="h-10 w-10">
                <g transform={`rotate(${angle})`}>
                  <circle cx={0} cy={0} r={19} fill="none" stroke="#cbd5e1" strokeWidth={1} />
                  <polygon points="0,-16 4,-2 0,-5 -4,-2" fill="#ef4444" />
                  <polygon points="0,16 4,2 0,5 -4,2" fill="#94a3b8" />
                  <text x={0} y={-9.5} fontSize={6} fontWeight={700} textAnchor="middle" fill="#b91c1c">
                    U
                  </text>
                  <text x={14} y={2} fontSize={5} fontWeight={600} textAnchor="middle" fill="#64748b">
                    T
                  </text>
                  <text x={0} y={14.5} fontSize={5} fontWeight={600} textAnchor="middle" fill="#64748b">
                    S
                  </text>
                  <text x={-14} y={2} fontSize={5} fontWeight={600} textAnchor="middle" fill="#64748b">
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
            </div>
          </div>

          {/* Kontrol Zoom */}
          <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-card border border-slate-200 bg-white/95 p-1 shadow-md backdrop-blur">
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

          {/* Banner info & Inspektor Bukaan bawah-kiri */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-13rem)] flex-col gap-1.5">
            {selectedOp && (
              <div
                className="pointer-events-auto flex w-full max-w-md flex-col gap-2 rounded-card border border-sky-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur"
                data-testid="opening-inspector"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-bold text-slate-900">
                      {selectedOp.type.code} · {selectedOp.type.name}
                    </span>
                    <span className="ml-1.5 text-slate-500">
                      ({names.get(selectedOp.room_id)} · {SIDE_NAMES[selectedOp.side]})
                    </span>
                  </div>
                  <button type="button" aria-label="Tutup inspektor bukaan" className="grid h-7 w-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => setSelectedOpKey(null)}>
                    <X className="h-4 w-4" />
                  </button>
                </div>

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
                            <FlipHorizontal2 /> {selectedOp.hand === 'LEFT' ? 'Kiri' : 'Kanan'}
                          </button>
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
                          {roomObj && selectedOp.opening_idx >= 0 && (
                            <select
                              aria-label="Pindah sisi dinding bukaan"
                              value={selectedOp.side}
                              onChange={(e) => {
                                const ns = Number(e.target.value) as 0 | 1 | 2 | 3;
                                onChange(moveOpeningToSide(site, selectedOp.room_id, selectedOp.opening_idx, selectedOp.unit_idx, ns));
                                setSelectedOpKey(null);
                              }}
                              className="h-8 rounded-control border border-slate-200 bg-white px-1.5 text-xs font-medium text-slate-700"
                            >
                              {SIDE_NAMES.map((nm, i) => (
                                <option key={nm} value={i} disabled={roomObj.sides[i] === 'TERBUKA'}>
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
              </div>
            )}

            {selectedRoom && selectedRc && !selectedOp && (
              <RoomShapeInspector
                room={selectedRoom}
                world={roomPolyOf(selectedRoom, selectedRc)}
                readOnly={readOnly}
                onRotate={(deg) => {
                  const s = materialize(site);
                  onChange({ ...s, rooms: s.rooms.map((x) => (x.id === selectedRoom.id ? { ...x, rot: normRot(deg) || undefined } : x)) });
                }}
                onWorld={(w) => commitWorldPoly(selectedRoom.id, w)}
                onResetRect={() => onChange({ ...site, rooms: site.rooms.map((x) => (x.id === selectedRoom.id ? { ...x, poly: undefined } : x)) })}
                onClose={() => setSelectedRoomId(null)}
              />
            )}

            {fixes.length > 0 && (
              <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-card border border-amber-200 bg-amber-50/95 px-3 py-1.5 text-xs text-amber-900 shadow-sm">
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
            <div className="rounded-control border border-slate-200 bg-white/90 px-2.5 py-1 text-[0.6875rem] text-slate-600 shadow-sm backdrop-blur">
              <b>Ctrl+Scroll:</b> Zoom · <b>Ctrl+Drag:</b> Putar 360° · <b>Klik dinding:</b> Trim hingga intersection · <b>Klik/Drag pintu/jendela:</b> Geser ({stepCm}cm) & flip · <b>Klik ruangan:</b> Putar & sisi miring ·{' '}
              <b>{floorContacts.length}</b> sisi menyatu
            </div>
          </div>

          <svg
            ref={svgRef}
            viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
            className="block h-full w-full touch-none select-none"
            onPointerDown={beginCanvasDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => setDrag(null)}
            role="img"
            aria-label={`Editor DWG lantai ${floor}`}
          >
            <g ref={worldRef} transform={`translate(${vb.cx}, ${vb.cy}) scale(${zoom}) rotate(${angle}) translate(${-vb.cx - pan.x}, ${-vb.cy - pan.y})`}>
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
                    fill="#fef9c3"
                    fillOpacity={0.55}
                    stroke={selectedRoomId === r.id ? '#ca8a04' : 'none'}
                    strokeWidth={0.03}
                    className={readOnly ? '' : 'cursor-move'}
                    onPointerDown={(e) => beginRoomDown(e, r)}
                    data-testid="plan-room"
                    aria-label={r.name}
                  />
                );
              })}

              <g pointerEvents="none">{d.prims.map((p, i) => renderPrim(p, i))}</g>

              {/* Tahap 4: tangga (klik pilih, drag geser) */}
              {stairsHere.map((st) => {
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

              {/* Segmen dinding berbasis Intersection (Trim hingga titik temu) */}
              {!readOnly &&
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
                        className={seg.open ? 'cursor-pointer hover:stroke-emerald-400/40' : 'cursor-pointer hover:stroke-red-400/40'}
                        onPointerDown={(ev) => ev.stopPropagation()}
                        onClick={(ev) => {
                          if (ev.ctrlKey || ev.metaKey || placingNote) return;
                          onChange(toggleWallSegment(site, floor, seg.o, seg.c, seg.a, seg.b, seg.ang));
                        }}
                        data-testid="plan-wall"
                        aria-label={`${seg.open ? 'Pasang' : 'Hapus'} segmen dinding ${fmt2(seg.b - seg.a)} m`}
                      >
                        <title>{`Segmen ${fmt2(seg.b - seg.a)} m. Klik untuk ${seg.open ? 'memasang kembali' : 'menghapus sampai titik intersection'}.`}</title>
                      </line>
                    </g>
                  );
                })}

              {/* Hitbox interaktif pintu & jendela (geser sepanjang dinding & klik untuk edit jarak/swing) */}
              {d.openings.map((op) => {
                const k = opKey(op);
                const isDragging = drag?.kind === 'opening' && opKey(drag.op) === k;
                const isSelected = selectedOpKey === k;
                const w = op.b - op.a;
                const curA = isDragging ? op.wall_a + drag.curOffset : op.a;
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
                return (
                  <g key={k} onPointerDown={(e) => beginOpeningDown(e, op)} className={readOnly ? 'cursor-pointer' : 'cursor-ew-resize'} data-testid="plan-opening-hit">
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
                    {(isDragging || isSelected) && (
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

              {drag?.kind === 'room' &&
                (() => {
                  const mr = rooms.find((r) => r.id === drag.id);
                  if (mr && isFreeRoom(mr))
                    return (
                      <polygon
                        points={roomPolyOf(mr, drag.rc).map((q) => q.join(',')).join(' ')}
                        fill="#facc15"
                        fillOpacity={0.35}
                        stroke="#ca8a04"
                        strokeWidth={0.03}
                        pointerEvents="none"
                      />
                    );
                  return <rect x={drag.rc.x} y={drag.rc.y} width={drag.rc.w} height={drag.rc.h} fill="#facc15" fillOpacity={0.35} stroke="#ca8a04" strokeWidth={0.03} pointerEvents="none" />;
                })()}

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
                            <text x={world[drag.idx][0]} y={world[drag.idx][1] - 0.3} fontSize={0.14} fontWeight={700} textAnchor="middle" fill="#a16207" pointerEvents="none">
                              {drag.hint}
                            </text>
                          )}
                        </>
                      )}
                      {world.map((q, i) => (
                        <circle
                          key={i}
                          cx={q[0]}
                          cy={q[1]}
                          r={0.13}
                          fill="#ffffff"
                          stroke="#ca8a04"
                          strokeWidth={0.04}
                          className="cursor-crosshair"
                          onPointerDown={(e) => beginVertexDown(e, selectedRoom, i)}
                          data-testid="plan-vertex"
                          aria-label={`Titik sudut ${i + 1} ${selectedRoom.name}`}
                        />
                      ))}
                    </g>
                  );
                })()}
            </g>
          </svg>

          {/* Info pintu tembus */}
          {d.openings.some((o) => o.through) && (
            <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-md rounded-control border border-slate-200 bg-white/90 px-2.5 py-1 text-[0.6875rem] text-slate-600 shadow-sm">
              Pintu/jendela tembus:{' '}
              {d.openings
                .filter((o) => o.through)
                .slice(0, 4)
                .map((o) => `${o.type.code} ${names.get(o.room_id)}–${o.through}`)
                .join(' · ')}
            </div>
          )}
        </div>
      </div>

      {/* Modal edit catatan */}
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

/** Tahap 3: panel putar ruangan & sisi miring (panjang sisi, sudut dalam) untuk ruangan terpilih. */
function RoomShapeInspector({
  room,
  world,
  readOnly,
  onRotate,
  onWorld,
  onResetRect,
  onClose,
}: {
  room: RabRoom;
  world: Pt[];
  readOnly: boolean;
  onRotate: (deg: number) => void;
  onWorld: (w: Pt[]) => void;
  onResetRect: () => void;
  onClose: () => void;
}) {
  const rot = normRot(room.rot);
  const len = (k: number) => Math.hypot(world[(k + 1) % 4][0] - world[k][0], world[(k + 1) % 4][1] - world[k][1]);
  const setLen = (k: number, L: number) => {
    if (!(L > 0.05)) return;
    const a = world[k];
    const b = world[(k + 1) % 4];
    const cur = len(k) || 1;
    const nb: Pt = [Math.round((a[0] + ((b[0] - a[0]) * L) / cur) * 1000) / 1000, Math.round((a[1] + ((b[1] - a[1]) * L) / cur) * 1000) / 1000];
    onWorld(world.map((q, i) => (i === (k + 1) % 4 ? nb : q)));
  };
  const setAngle = (k: number, A: number) => {
    if (!(A > 1 && A < 359)) return;
    const cur = interiorAngle(world, k);
    const p = world[k];
    const nIdx = (k + 1) % 4;
    let best: Pt[] | null = null;
    let bestErr = Infinity;
    for (const sgn of [1, -1]) {
      const q = world[nIdx];
      const t = (sgn * (A - cur) * Math.PI) / 180;
      const dx = q[0] - p[0];
      const dy = q[1] - p[1];
      const nq: Pt = [Math.round((p[0] + dx * Math.cos(t) - dy * Math.sin(t)) * 1000) / 1000, Math.round((p[1] + dx * Math.sin(t) + dy * Math.cos(t)) * 1000) / 1000];
      const cand = world.map((w, i) => (i === nIdx ? nq : w));
      const err = Math.abs(interiorAngle(cand, k) - A) - polyArea(cand) * 1e-6;
      if (err < bestErr) {
        bestErr = err;
        best = cand;
      }
    }
    if (best) onWorld(best);
  };
  const area = polyArea(world);
  return (
    <div className="pointer-events-auto flex w-full max-w-md flex-col gap-2 rounded-card border border-amber-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="room-shape-inspector">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="font-bold text-slate-900">{room.name}</span>
          <span className="ml-1.5 text-slate-500">
            ({hasPoly(room) ? 'sisi miring' : 'kotak'} · luas {fmt2(area)} m²)
          </span>
        </div>
        <button type="button" aria-label="Tutup panel bentuk ruangan" className="grid h-7 w-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-slate-600">Putar ruangan</span>
        <DraftNumber
          value={rot}
          decimals={1}
          disabled={readOnly}
          aria-label="Putar ruangan (derajat)"
          onCommit={(v) => onRotate(v)}
          className="h-8 w-20 rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900"
        />
        <span className="font-bold text-slate-600">°</span>
        {!readOnly && (
          <>
            <button type="button" className={btnGhostSm} onClick={() => onRotate(rot - 15)}>
              −15°
            </button>
            <button type="button" className={btnGhostSm} onClick={() => onRotate(rot + 15)}>
              +15°
            </button>
            <button type="button" className={btnGhostSm} onClick={() => onRotate(rot + 90)}>
              +90°
            </button>
            {rot !== 0 && (
              <button type="button" className={btnGhostSm} onClick={() => onRotate(0)}>
                0°
              </button>
            )}
          </>
        )}
      </div>
      <div className="grid grid-cols-[1fr_88px_88px] items-center gap-x-2 gap-y-1">
        <span className="text-[0.6875rem] font-semibold text-slate-500">Sisi</span>
        <span className="text-[0.6875rem] font-semibold text-slate-500">Panjang (m)</span>
        <span className="text-[0.6875rem] font-semibold text-slate-500">Sudut di awal sisi</span>
        {SIDE_NAMES.map((nm, k) => (
          <React.Fragment key={nm}>
            <span className="font-semibold text-slate-700">{nm}</span>
            <DraftNumber
              value={Math.round(len(k) * 1000) / 1000}
              decimals={2}
              disabled={readOnly}
              aria-label={`Panjang sisi ${nm}`}
              onCommit={(v) => setLen(k, v)}
              className="h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900"
            />
            <DraftNumber
              value={Math.round(interiorAngle(world, k) * 10) / 10}
              decimals={1}
              disabled={readOnly}
              aria-label={`Sudut dalam awal sisi ${nm}`}
              onCommit={(v) => setAngle(k, v)}
              className="h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900"
            />
          </React.Fragment>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {hasPoly(room) && !readOnly && (
          <button type="button" className={btnGhostSm} onClick={onResetRect}>
            Kembalikan kotak
          </button>
        )}
        <span className="text-[0.6875rem] text-slate-500">
          Drag titik sudut untuk sisi miring. Snap: titik ruangan lain, sejajar sumbu X/Y, sudut kelipatan 15°, sejajar sisi berlawanan, grid 5 cm. Ubah panjang menggeser titik ujung sisi; ubah sudut memutar sisi itu di titik awalnya.
        </span>
      </div>
    </div>
  );
}
