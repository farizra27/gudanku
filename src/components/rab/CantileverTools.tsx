'use client';
/** Kantilever jendela/pintu: palet bentuk, edit di denah (geser, tarik lebar keluar & tepi), edit di 3D, dan panel ukurannya. */
import React from 'react';
import { FlipHorizontal2 } from 'lucide-react';
import type { RabCantilever, RabCantileverSide, RabSiteModel, RabTopian } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { layoutSite, patchOpeningPlacement, placeOpenings, type PlacedOpening, type Rect } from '@/lib/rab/rabPlan';
import { floorKey } from '@/lib/rab/rabPlan';
import { normHex } from '@/lib/rab/rabPaint';
import {
  CANT_CORNER_LABEL,
  CANT_PRESETS,
  CANT_PRESET_LABEL,
  CANT_SIDES,
  CANT_SIDE_LABEL,
  CANT_T,
  cantGeom,
  cantLocal,
  cantPlates,
  cantWarn,
  cantWorld,
  clampCant,
  isDoor,
  mirrorBox,
  presetBox,
  presetOf,
  slideOffset,
  withBox,
  type CantGeom,
  type CantPreset,
} from '@/lib/rab/rabCantilever';
import { btnGhostSm, DraftNumber } from './RabUi';
import { PaletteItem, type ToPlan } from './PaletteDrag';
import { useWindowDrag } from './RosterTools';
import type { WallCam, WallShapeHandle } from './WallShape3D';

const INK = '#7c3aed';
const cm = (m: number) => Math.round(m * 1000) / 10;
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
/** Kelipatan 5 cm, atau 1 cm selagi Shift ditahan. */
const step = (v: number, fine: boolean) => (fine ? Math.round(v * 100) / 100 : Math.round(v / 0.05) * 0.05);
const depthText = (d: RabCantilever['d']) => (d.every((v) => v === d[0]) ? `keluar ${cm(d[0]).toLocaleString('id-ID')} cm` : `keluar ${d.map((v) => cm(v).toLocaleString('id-ID')).join(' / ')} cm`);

/** Bentuk bingkai dilihat serong dari depan-atas. */
export function CantGlyph({ box, className }: { box: RabCantilever; className?: string }) {
  const faces = React.useMemo(() => {
    const on = Object.fromEntries(CANT_SIDES.map((s) => [s, !box.off?.includes(s)])) as Record<RabCantileverSide, boolean>;
    const t = 0.12;
    const [w, h] = [0.75, 0.6];
    const P = cantPlates({ i0: -w, i1: w, zi0: -h, zi1: h, s0: -w - (on.L ? t : 0), s1: w + (on.R ? t : 0), z0: -h - (on.B ? t : 0), z1: h + (on.T ? t : 0), t, on, d: box.d.map((v) => Math.min(1, v) * 1.1) as RabCantilever['d'] });
    const pr = (q: number[]) => `${(q[0] - 0.42 * q[1]).toFixed(3)},${(-q[2] + 0.42 * q[1]).toFixed(3)}`;
    return P.flatMap(({ bot: b, top: a }) => [
      { q: [a[0], a[1], a[2], a[3]], c: '#ffffff', y: (a[2][1] + a[3][1]) / 4 },
      { q: [b[1], b[2], a[2], a[1]], c: '#cbd5e1', y: (b[2][1] + a[2][1]) / 4 },
      { q: [b[3], b[2], a[2], a[3]], c: '#e8ebf0', y: 2 + b[2][1] },
    ]).sort((x, y) => x.y - y.y).map((f) => ({ p: f.q.map(pr).join(' '), c: f.c }));
  }, [box]);
  return (
    <svg viewBox="-1.45 -0.85 2.45 2.1" className={className} aria-hidden>
      <rect x={-0.75} y={-0.6} width={1.5} height={1.2} fill="#475569" />
      {faces.map((f, i) => <polygon key={i} points={f.p} fill={f.c} stroke="#64748b" strokeWidth={0.02} strokeLinejoin="round" />)}
    </svg>
  );
}

const usable = (site: RabSiteModel, o: PlacedOpening) => o.opening_idx >= 0 && (o.type.kind === 'JENDELA' || o.type.kind === 'PINTU') && site.rooms.find((r) => r.id === o.room_id)?.sides[o.side] === 'LUAR';
const mid2 = (site: RabSiteModel, o: PlacedOpening, pos: Map<string, Rect>, p: { x: number; y: number }) => {
  const g = cantGeom(site, { ...o, topian: { depth: 1, box: presetBox('O') } }, pos);
  if (!g) return Infinity;
  const [s, d] = cantLocal(g, [p.x, p.y]);
  return Math.hypot(Math.max(0, Math.abs(s) - g.hw), d);
};
/** Jendela/pintu dinding Luar yang paling dekat dengan titik denah. */
export function nearestCantOp(site: RabSiteModel, floor: number, p: { x: number; y: number }, max = 0.9): PlacedOpening | null {
  const pos = layoutSite(site);
  let best: PlacedOpening | null = null;
  let bd = max;
  for (const o of placeOpenings(site, pos)) {
    if (!usable(site, o) || !site.rooms.some((r) => r.id === o.room_id && floorKey(r) === floor)) continue;
    const d = mid2(site, o, pos, p);
    if (d < bd) [bd, best] = [d, o];
  }
  return best;
}

export const putCant = (site: RabSiteModel, o: PlacedOpening, tp: RabTopian | undefined) => patchOpeningPlacement(site, o.room_id, o.opening_idx, o.unit_idx, { topian: tp });

/** Pasang bentuk ke bukaan terdekat. */
export function dropCant(site: RabSiteModel, floor: number, p: { x: number; y: number }, preset: CantPreset): { site: RabSiteModel; op: PlacedOpening } | null {
  const o = nearestCantOp(site, floor, p);
  return o ? { op: o, site: putCant(site, o, withBox(o.topian, presetBox(preset, isDoor(o)))) } : null;
}

/** Pilihan bentuk di Bukaan & Pagar › Kantilever: seret ke jendela, atau klik lalu klik jendelanya. */
export function CantPalette({ pick, toPlan, disabled, onPick, onAim, onDrop }: { pick: CantPreset | null; toPlan?: ToPlan; disabled?: boolean; onPick: (m: CantPreset | null) => void; onAim: (p: { x: number; y: number } | null) => void; onDrop: (m: CantPreset, p: { x: number; y: number }) => void }) {
  return (
    <div className="flex flex-col gap-1.5" data-testid="cant-palette">
      <div className="grid grid-cols-3 gap-1.5">
        {CANT_PRESETS.map((m) => (
          <PaletteItem key={m} toPlan={toPlan} disabled={disabled} testId={`cant-shape-${m}`} title={`Kantilever ${CANT_PRESET_LABEL[m]}: seret ke jendela`} className={`flex flex-col items-center gap-1 rounded-control border px-1 py-1.5 text-center text-xs font-semibold ${pick === m ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} size={{ w: 1.6, l: 0.4 }} onTap={() => onPick(pick === m ? null : m)} onAim={onAim} onDrop={(p) => onDrop(m, p)}>
            <CantGlyph box={presetBox(m)} className="h-14 w-16" />
            {CANT_PRESET_LABEL[m]}
          </PaletteItem>
        ))}
      </div>
      <span className="text-xs text-slate-500">{pick ? 'Klik jendela atau pintu di dinding luar untuk memasangnya.' : 'Seret bentuk ke jendela atau pintu di dinding luar. Bisa juga klik bentuknya lalu klik jendelanya. Kiri dan kanan dilihat dari luar rumah.'}</span>
    </div>
  );
}

/** Pegangan: geser bukaan, semua lebar keluar, lebar keluar satu sisi/sudut, atau tepi (jarak dari bolongan). */
type Grip = { k: 'body' } | { k: 'all' } | { k: 'd'; i: number[] } | { k: 'm'; s: RabCantileverSide };
const M_IDX: Record<RabCantileverSide, number> = { T: 0, R: 1, B: 2, L: 3 };

/** Bentuk setelah pegangan ditarik: dOut = keluar, dIn = menjauhi bolongan (m). */
function pulled(box: RabCantilever, g: Grip, v: number, fine: boolean): RabCantilever {
  if (g.k === 'm') {
    const m = [...(box.m ?? [0, 0, 0, 0])] as NonNullable<RabCantilever['m']>;
    m[M_IDX[g.s]] = clampCant('m', step(m[M_IDX[g.s]] + v, fine));
    return { ...box, m };
  }
  const idx = g.k === 'd' ? g.i : [0, 1, 2, 3];
  const lead = Math.max(...idx.map((i) => box.d[i]));
  const dv = step(lead + v, fine) - lead;
  return { ...box, d: box.d.map((x, i) => (idx.includes(i) ? clampCant('d', x + dv) : x)) as RabCantilever['d'] };
}

type Live2 = { key: string; grip: Grip; grab: Pt; g0: CantGeom; tp: RabTopian; ds: number; moved: boolean };

export function CantCanvas({ site, ops, all, pos, keyOf, picking, aim, floor, selected, toWorld, k, disabled, readOnly, onSelect, onPlace, onSite }: {
  site: RabSiteModel;
  /** Bukaan berkantilever yang tampil. */
  ops: PlacedOpening[];
  /** Semua bukaan lantai ini (sasaran saat memasang). */
  all: PlacedOpening[];
  pos: Map<string, Rect>;
  keyOf: (o: PlacedOpening) => string;
  picking: boolean;
  aim: { x: number; y: number } | null;
  floor: number;
  selected: string | null;
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  k: number;
  disabled?: boolean;
  readOnly?: boolean;
  onSelect: (o: PlacedOpening) => void;
  onPlace: (p: { x: number; y: number }) => void;
  onSite: (s: RabSiteModel) => void;
}) {
  const [live, setLive] = React.useState<Live2 | null>(null);
  const ref = React.useRef<Live2 | null>(null);
  const put = (l: Live2 | null) => {
    ref.current = l;
    setLive(l);
  };
  const at = (g: CantGeom, e: { clientX: number; clientY: number }): Pt => {
    const p = toWorld(e.clientX, e.clientY);
    return cantLocal(g, [p.x, p.y]);
  };
  const start = (e: React.PointerEvent, g: CantGeom, grip: Grip) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    onSelect(g.op);
    if (!readOnly) put({ key: keyOf(g.op), grip, grab: at(g, e), g0: g, tp: g.op.topian!, ds: 0, moved: false });
  };
  useWindowDrag(
    !!live,
    (e) => {
      const l = ref.current;
      if (!l) return;
      const p = at(l.g0, e);
      const [ds, dn] = [p[0] - l.grab[0], p[1] - l.grab[1]];
      if (!l.moved && Math.hypot(ds, dn) < 0.03 * k) return;
      if (l.grip.k === 'body') return put({ ...l, moved: true, ds: step(ds, e.shiftKey) });
      const v = l.grip.k === 'm' ? (l.grip.s === 'L' ? -ds : ds) : dn;
      put({ ...l, moved: true, tp: withBox(l.g0.op.topian, pulled(l.g0.box, l.grip, v, e.shiftKey)) });
    },
    () => {
      const l = ref.current;
      put(null);
      if (!l?.moved) return;
      if (l.grip.k === 'body') onSite(patchOpeningPlacement(site, l.g0.op.room_id, l.g0.op.opening_idx, l.g0.op.unit_idx, { offset: slideOffset(l.g0, l.ds) }));
      else onSite(putCant(site, l.g0.op, l.tp));
    },
    () => put(null),
  );
  const target = aim && nearestCantOp(site, floor, aim);
  const spots = picking || target ? all.filter((o) => usable(site, o)) : [];
  const R = 0.11 * k;
  return (
    <g data-testid="cant-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {spots.map((o) => {
        const g = cantGeom(site, { ...o, topian: { depth: 1, box: presetBox('O') } }, pos);
        if (!g) return null;
        const hot = !!target && keyOf(target) === keyOf(o);
        const pts = [[-g.hw, -0.25], [g.hw, -0.25], [g.hw, 0.45], [-g.hw, 0.45]].map((q) => cantWorld(g, q[0], q[1]).join(',')).join(' ');
        return <polygon key={keyOf(o)} points={pts} fill={hot ? '#16a34a' : INK} fillOpacity={hot ? 0.35 : 0.12} stroke={hot ? '#16a34a' : INK} strokeWidth={0.03} strokeDasharray={hot ? undefined : '0.12 0.08'} className="cursor-copy" pointerEvents={picking ? 'all' : 'none'} data-testid="cant-spot" aria-label={`Pasang kantilever di ${o.type.code}`} onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          onPlace(toWorld(e.clientX, e.clientY));
        }} />;
      })}
      {ops.map((o) => {
        const key = keyOf(o);
        const mine = live?.key === key ? live : null;
        const g0 = cantGeom(site, mine && mine.grip.k !== 'body' ? { ...o, topian: mine.tp } : o, pos);
        if (!g0) return null;
        const g = mine?.grip.k === 'body' ? { ...g0, mid: cantWorld(g0, mine.ds, 0) } : g0;
        const on = selected === key;
        const d = g.box.d;
        // Denah: tepi terluar gabungan sudut atas & bawah di tiap sisi.
        const [dl, dr] = [Math.max(d[0], d[3]), Math.max(d[1], d[2])];
        const W = (s: number, v: number) => cantWorld(g, s, v);
        const pts = [W(g.s0, 0), W(g.s1, 0), W(g.s1, dr), W(g.s0, dl)].map((q) => q.join(',')).join(' ');
        const lab = W((g.s0 + g.s1) / 2, Math.max(dl, dr) + 0.24 * k);
        const grips: { id: string; grip: Grip; q: Pt; label: string; cur: string }[] = [
          { id: 'dl', grip: { k: 'd', i: [0, 3] }, q: W(g.s0, dl), label: 'Lebar keluar sisi kiri', cur: 'cursor-move' },
          { id: 'dr', grip: { k: 'd', i: [1, 2] }, q: W(g.s1, dr), label: 'Lebar keluar sisi kanan', cur: 'cursor-move' },
          { id: 'all', grip: { k: 'all' }, q: W((g.s0 + g.s1) / 2, (dl + dr) / 2), label: 'Lebar keluar semua sisi', cur: 'cursor-move' },
          { id: 'ml', grip: { k: 'm', s: 'L' }, q: W(g.s0, dl / 2), label: 'Tepi kiri', cur: 'cursor-ew-resize' },
          { id: 'mr', grip: { k: 'm', s: 'R' }, q: W(g.s1, dr / 2), label: 'Tepi kanan', cur: 'cursor-ew-resize' },
        ];
        return (
          <g key={key} data-testid="cant-item">
            <polygon points={pts} fill={on ? INK : 'transparent'} fillOpacity={on ? 0.14 : 0} stroke={on ? INK : 'transparent'} strokeWidth={0.03} className={readOnly ? 'cursor-pointer' : 'cursor-move'} data-testid="cant-hit" data-key={key} aria-label={`Kantilever ${o.type.code}`} onPointerDown={(e) => start(e, g0, { k: 'body' })} />
            {on && (
              <text x={lab[0]} y={lab[1]} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill="#5b21b6" stroke="#fff" strokeWidth={0.03 * k} paintOrder="stroke" pointerEvents="none" data-testid="cant-label">
                {mine?.grip.k === 'body' ? `digeser ${f2(Math.abs(mine.ds))} m` : `${f2(g.s1 - g.s0)} m · ${depthText(d)}`}
              </text>
            )}
            {on && !readOnly && grips.map((h) => <circle key={h.id} cx={h.q[0]} cy={h.q[1]} r={h.grip.k === 'd' ? R : 0.8 * R} fill={mine && JSON.stringify(mine.grip) === JSON.stringify(h.grip) ? '#facc15' : h.grip.k === 'd' ? '#fff' : '#ede9fe'} stroke={INK} strokeWidth={0.03 * k} className={h.cur} data-testid={`cant-${h.id}`} aria-label={h.label} onPointerDown={(e) => start(e, g0, h.grip)} />)}
          </g>
        );
      })}
    </g>
  );
}

type Live3 = { grip: Grip; g0: CantGeom; tp: RabTopian; grab: number[]; ds: number; dz: number };

/** Edit kantilever langsung di 3D: 4 dots sudut (lebar keluar), 4 tepi (jarak dari bolongan), badan (geser bersama jendelanya). */
export const Cant3D = React.forwardRef<WallShapeHandle, { site: RabSiteModel; opKey: string; base: number; mobile?: boolean; onSite: (s: RabSiteModel) => void; requestDraw: () => void }>(function Cant3D({ site, opKey, base, mobile, onSite, requestDraw }, ref) {
  const pos = React.useMemo(() => layoutSite(site), [site]);
  const op = React.useMemo(() => placeOpenings(site, pos).find((o) => o.topian?.box && `${o.room_id}:${o.opening_idx}:${o.unit_idx}` === opKey) ?? null, [site, pos, opKey]);
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [live, setLive] = React.useState<Live3 | null>(null);
  const liveRef = React.useRef(live);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, opKey, !!op]);
  const put = (l: Live3 | null) => {
    liveRef.current = l;
    setLive(l);
  };
  const svgRef = React.useRef<SVGSVGElement>(null);
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, [!!op]);
  const g0 = React.useMemo(() => (op ? cantGeom(site, op, pos) : null), [site, op, pos]);
  /** Kursor → [sepanjang, elevasi] di bidang sejajar dinding sejauh `out` dari mukanya. */
  const onFront = (e: { clientX: number; clientY: number }, g: CantGeom, out: number): [number, number] | null => {
    if (!cam) return null;
    const r = cam.ray(e.clientX, e.clientY);
    const den = r.d[0] * g.n[0] + r.d[1] * g.n[1];
    if (Math.abs(den) < 0.02) return null;
    const o = cantLocal(g, [r.o[0], r.o[1]]);
    const t = (out - o[1]) / den;
    if (!(t > 0) || t > 200) return null;
    return [o[0] + (r.d[0] * g.u[0] + r.d[1] * g.u[1]) * t, r.o[2] + r.d[2] * t - base];
  };
  /** Kursor → jarak keluar dari dinding di garis tegak lurus muka dinding lewat (s, z). */
  const onAxis = (e: { clientX: number; clientY: number }, g: CantGeom, s: number, z: number): number | null => {
    if (!cam) return null;
    const r = cam.ray(e.clientX, e.clientY);
    const A = cantWorld(g, s, 0);
    const w = [A[0] - r.o[0], A[1] - r.o[1], base + z - r.o[2]];
    const b = r.d[0] * g.n[0] + r.d[1] * g.n[1];
    const dl = Math.hypot(...r.d) || 1;
    const bb = b / dl;
    const den = 1 - bb * bb;
    if (den < 0.01) return null;
    const d1 = (r.d[0] * w[0] + r.d[1] * w[1] + r.d[2] * w[2]) / dl;
    const d2 = g.n[0] * w[0] + g.n[1] * w[1];
    return (bb * d1 - d2) / den;
  };
  const corner = (g: CantGeom, i: number): [number, number, number] => [i === 0 || i === 3 ? g.s0 : g.s1, g.box.d[i], i < 2 ? g.z1 : g.z0];
  const out0 = (g: CantGeom) => (g.box.d[0] + g.box.d[1] + g.box.d[2] + g.box.d[3]) / 4;
  useWindowDrag(
    !!live,
    (e) => {
      const l = liveRef.current;
      if (!l) return;
      const { g0: g, grip } = l;
      if (grip.k === 'd' || grip.k === 'all') {
        const c = grip.k === 'd' ? corner(g, grip.i[0]) : [(g.s0 + g.s1) / 2, 0, (g.z0 + g.z1) / 2];
        const v = onAxis(e, g, c[0], c[2]);
        if (v != null) put({ ...l, tp: withBox(g.op.topian, pulled(g.box, grip, v - l.grab[0], e.shiftKey)) });
        return;
      }
      const p = onFront(e, g, out0(g));
      if (!p) return;
      const [ds, dz] = [p[0] - l.grab[0], p[1] - l.grab[1]];
      if (grip.k === 'm') put({ ...l, tp: withBox(g.op.topian, pulled(g.box, grip, grip.s === 'L' ? -ds : grip.s === 'R' ? ds : grip.s === 'T' ? dz : -dz, e.shiftKey)) });
      else put({ ...l, ds: step(ds, e.shiftKey), dz: isDoor(g.op) ? 0 : Math.max(-g.hz[0], Math.min(g.wallH - 0.02 - g.hz[1], step(dz, e.shiftKey))) });
    },
    () => {
      const l = liveRef.current;
      put(null);
      if (!l) return;
      const o = l.g0.op;
      if (l.grip.k === 'body') {
        if (l.ds || l.dz) onSite(patchOpeningPlacement(site, o.room_id, o.opening_idx, o.unit_idx, { ...(l.ds ? { offset: slideOffset(l.g0, l.ds) } : {}), ...(l.dz ? { sill: l.g0.hz[0] + l.dz } : {}) }));
      } else if (JSON.stringify(l.tp) !== JSON.stringify(o.topian)) onSite(putCant(site, o, l.tp));
    },
    () => put(null),
  );
  if (!op || !g0) return null;
  const shape = live && live.grip.k !== 'body' ? cantGeom(site, { ...op, topian: live.tp }, pos)! : g0;
  const [ds, dz] = live?.grip.k === 'body' ? [live.ds, live.dz] : [0, 0];
  const px = (q: [number, number, number]) => {
    const w = cantWorld(shape, q[0] + ds, q[1]);
    return cam?.project(w[0], w[1], base + q[2] + dz) ?? null;
  };
  const cs = [0, 1, 2, 3].map((i) => px(corner(shape, i)));
  // Dinding membelakangi kamera: pegangan tidak ditampilkan supaya tidak tertarik lewat tembok.
  const front = !!cam && cantLocal(shape, [cam.eye[0], cam.eye[1]])[1] > 0;
  if (!front || !cs.every(Boolean)) return <svg ref={svgRef} className="hidden" />;
  const start = (e: React.PointerEvent, grip: Grip) => {
    if (e.button !== 0) return;
    const c = grip.k === 'd' ? corner(g0, grip.i[0]) : [(g0.s0 + g0.s1) / 2, 0, (g0.z0 + g0.z1) / 2];
    const ax = grip.k === 'd' || grip.k === 'all' ? onAxis(e, g0, c[0], c[2]) : null;
    const grab = grip.k === 'd' || grip.k === 'all' ? (ax == null ? null : [ax]) : onFront(e, g0, out0(g0));
    if (!grab) return;
    e.stopPropagation();
    e.preventDefault();
    put({ grip, g0, tp: op.topian!, grab, ds: 0, dz: 0 });
  };
  const R = mobile ? 13 : 9;
  const half = (a: number, b: number): [number, number, number] => [0, 1, 2].map((k) => (corner(shape, a)[k] + corner(shape, b)[k]) / 2) as [number, number, number];
  const edges: [RabCantileverSide, [number, number] | null][] = [['T', px(half(0, 1))], ['R', px(half(1, 2))], ['B', px(half(2, 3))], ['L', px(half(3, 0))]];
  const mid = px([(shape.s0 + shape.s1) / 2, out0(shape), (shape.z0 + shape.z1) / 2]);
  const is = (g: Grip) => !!live && JSON.stringify(live.grip) === JSON.stringify(g);
  const hintAt = cs[0]!;
  const hint = !live ? '' : live.grip.k === 'body' ? `geser ${f2(Math.abs(ds))} m${dz ? ` · ${dz > 0 ? 'naik' : 'turun'} ${f2(Math.abs(dz))} m` : ''}` : live.grip.k === 'm' ? `${CANT_SIDE_LABEL[live.grip.s]}: ${cm(shape.m[M_IDX[live.grip.s]]).toLocaleString('id-ID')} cm dari bukaan` : live.grip.k === 'd' ? `${CANT_CORNER_LABEL[live.grip.i[0]]}: keluar ${cm(shape.box.d[live.grip.i[0]]).toLocaleString('id-ID')} cm` : depthText(shape.box.d);
  return (
    <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-20 h-full w-full" data-testid="cant3d-svg">
      <polygon points={cs.map((q) => q!.join(',')).join(' ')} fill="#a78bfa" fillOpacity={live ? 0.28 : 0.08} stroke={INK} strokeWidth={2} className="pointer-events-auto cursor-move" style={{ touchAction: 'none' }} data-testid="cant3d-body" aria-label="Geser kantilever bersama bukaannya" onPointerDown={(e) => start(e, { k: 'body' })} />
      {edges.map(([s, q]) => q && !(s === 'B' && isDoor(op)) && <rect key={s} x={q[0] - R * 0.75} y={q[1] - R * 0.75} width={R * 1.5} height={R * 1.5} rx={3} fill={is({ k: 'm', s }) ? '#facc15' : '#ede9fe'} stroke={INK} strokeWidth={2} className="pointer-events-auto cursor-move" style={{ touchAction: 'none' }} data-testid={`cant3d-m${s}`} aria-label={`Jarak tepi ${CANT_SIDE_LABEL[s].toLowerCase()} dari bukaan`} onPointerDown={(e) => start(e, { k: 'm', s })} />)}
      {mid && !cam?.flat && <circle cx={mid[0]} cy={mid[1]} r={R * 0.9} fill={is({ k: 'all' }) ? '#facc15' : INK} stroke="#fff" strokeWidth={2.5} className="pointer-events-auto cursor-move" style={{ touchAction: 'none' }} data-testid="cant3d-all" aria-label="Lebar keluar semua sudut" onPointerDown={(e) => start(e, { k: 'all' })} />}
      {!cam?.flat && cs.map((q, i) => <circle key={i} cx={q![0]} cy={q![1]} r={R} fill={is({ k: 'd', i: [i] }) ? '#facc15' : '#fff'} stroke={INK} strokeWidth={2.5} className="pointer-events-auto cursor-move" style={{ touchAction: 'none' }} data-testid={`cant3d-d${i}`} aria-label={`Lebar keluar ${CANT_CORNER_LABEL[i].toLowerCase()}`} onPointerDown={(e) => start(e, { k: 'd', i: [i] })} />)}
      {live && (
        <text x={hintAt[0]} y={hintAt[1] - 20} fontSize={13} fontWeight={700} textAnchor="middle" fill="#fff" stroke="#0f172a" strokeWidth={3} paintOrder="stroke" data-testid="cant3d-hint">
          {hint}
        </text>
      )}
    </svg>
  );
});

/** Pengaturan kantilever di inspektor bukaan. */
export function CantControls({ site, op, pos, readOnly, onSite }: { site: RabSiteModel; op: PlacedOpening; pos: Map<string, Rect>; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const g = cantGeom(site, op, pos);
  if (!g) return null;
  const { box } = g;
  const door = isDoor(op);
  const put = (b: RabCantilever, t?: number) => onSite(putCant(site, op, withBox({ ...op.topian!, ...(t ? { t } : {}) }, b)));
  const keep = { ...(box.m ? { m: box.m } : {}), ...(box.cin ? { cin: box.cin } : {}), ...(box.cout ? { cout: box.cout } : {}) };
  const cur = presetOf(door ? { ...box, off: box.off?.filter((s) => s !== 'B') } : box);
  const toggle = (s: RabCantileverSide) => put({ ...box, off: g.on[s] ? [...(box.off ?? []), s] : (box.off ?? []).filter((x) => x !== s) });
  const inp = 'h-8 w-full rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-bold tabular-nums text-slate-900 disabled:bg-slate-50';
  const field = (label: string, id: string, v: number, commit: (m: number) => void) => (
    <label className="flex min-w-0 flex-col gap-0.5 text-slate-600">
      <span className="truncate">{label}</span>
      <DraftNumber value={cm(v)} decimals={1} disabled={readOnly} onCommit={(x) => commit(x / 100)} className={inp} aria-label={`${label} (cm)`} data-testid={`cant-${id}`} />
    </label>
  );
  const setD = (i: number, v: number) => put({ ...box, d: box.d.map((x, k) => (k === i ? v : x)) as RabCantilever['d'] });
  const setM = (i: number, v: number) => put({ ...box, m: (box.m ?? [0, 0, 0, 0]).map((x, k) => (k === i ? v : x)) as NonNullable<RabCantilever['m']> });
  const base = normHex(site.paint_ext) ?? '#f5f0e6';
  const warn = cantWarn(g);
  const color = (label: string, key: 'cin' | 'cout') => (
    <div className="flex min-w-0 flex-col gap-0.5 text-slate-600">
      <span className="flex items-center justify-between gap-1">
        {label}
        {box[key] && !readOnly && <button type="button" className="text-[0.6875rem] font-semibold text-slate-500 underline" onClick={() => put({ ...box, [key]: undefined })} data-testid={`cant-${key}-reset`}>Ikut cat luar</button>}
      </span>
      <input type="color" value={normHex(box[key]) ?? base} disabled={readOnly} onChange={(e) => put({ ...box, [key]: e.target.value })} className="h-8 w-full cursor-pointer rounded-control border border-slate-200 bg-white p-0.5" aria-label={`Warna ${label.toLowerCase()} kantilever`} data-testid={`cant-${key}`} />
    </div>
  );
  return (
    <div className="flex w-full flex-col gap-2" data-testid="cant-controls">
      <div className="text-slate-500" data-testid="cant-info">{f2(g.s1 - g.s0)} × {f2(g.z1 - g.z0)} m · {depthText(box.d)}</div>
      <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label="Bentuk kantilever">
        {CANT_PRESETS.filter((p) => !door || p !== 'O').map((p) => {
          const b = presetBox(p, door);
          const active = door ? (p === 'C_BAWAH' ? cur === 'O' : p === cur) : p === cur;
          return (
            <button key={p} type="button" role="radio" aria-checked={active} title={CANT_PRESET_LABEL[p]} disabled={readOnly} onClick={() => put({ ...b, ...keep })} className={`flex flex-col items-center rounded-control border px-0.5 py-1 text-center text-[0.6875rem] font-semibold leading-tight ${active ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} data-testid={`cant-set-${p}`}>
              <CantGlyph box={b} className="h-9 w-10" />
              {CANT_PRESET_LABEL[p]}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {CANT_SIDES.filter((s) => !(s === 'B' && door)).map((s) => (
          <button key={s} type="button" aria-pressed={g.on[s]} disabled={readOnly} onClick={() => toggle(s)} className={`min-h-[32px] rounded-full border px-2.5 font-semibold ${g.on[s] ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 text-slate-400 line-through hover:bg-slate-50'}`} data-testid={`cant-side-${s}`}>
            {CANT_SIDE_LABEL[s]}
          </button>
        ))}
        {!readOnly && <button type="button" className={btnGhostSm} onClick={() => put(mirrorBox(box))} title="Tukar kiri dengan kanan" data-testid="cant-mirror"><FlipHorizontal2 /> Mirror</button>}
      </div>
      <b className="text-slate-700">Lebar keluar tiap sudut (cm)</b>
      <div className="grid grid-cols-4 gap-2">{CANT_CORNER_LABEL.map((l, i) => <React.Fragment key={l}>{field(l, `d${i}`, box.d[i], (v) => setD(i, v))}</React.Fragment>)}</div>
      <b className="text-slate-700">Jarak dari bukaan (cm)</b>
      <div className="grid grid-cols-4 gap-2">{CANT_SIDES.map((s, i) => <React.Fragment key={s}>{field(CANT_SIDE_LABEL[s], `m${s}`, g.m[i], (v) => setM(i, v))}</React.Fragment>)}</div>
      <div className="grid grid-cols-3 gap-2">
        {field('Tebal pelat (cm)', 't', op.topian?.t ?? CANT_T, (v) => v > 0 && put(box, Math.max(0.05, Math.min(0.3, v))))}
        {color('Muka dalam', 'cin')}
        {color('Muka luar', 'cout')}
      </div>
      {warn && <span className="font-semibold text-red-700" role="alert" data-testid="cant-warn">{warn}</span>}
    </div>
  );
}
