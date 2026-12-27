'use client';
/** Ornamen arch: palet bentuk, kanvas denah (geser, pindah dinding, tarik lebar & tonjolan), edit di 3D, dan panel ukurannya. */
import React from 'react';
import { Copy, Plus, Trash2, X } from 'lucide-react';
import type { RabArch, RabRoom, RabSiteModel } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { floorKey } from '@/lib/rab/rabPlan';
import { rabUid } from '@/lib/rab/rabStore';
import { normHex } from '@/lib/rab/rabPaint';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { local, worldOf } from '@/lib/rab/rabRoster';
import {
  addDot,
  ARCH_FIELD_COLOR,
  ARCH_LIST_COLOR,
  ARCH_PRESETS,
  ARCH_PRESET_LABEL,
  archError,
  archHosts,
  archItem,
  archItems,
  archOut,
  archShape,
  clampArch,
  clean,
  delDot,
  dragDot,
  listW,
  midDot,
  moveArch,
  nearestFace,
  newArch,
  presetOf,
  presetPatch,
  riseOf,
  saveArch,
  seatOf,
  seatUnder,
  sitArch,
  sizeArch,
  withW,
  type ArchGrip,
  type ArchHost,
  type ArchItem,
  type ArchPreset,
} from '@/lib/rab/rabArch';
import { drawWallT } from '@/lib/rab/rabPlan';
import { btnGhostSm, DraftNumber } from './RabUi';
import { PaletteItem, type ToPlan } from './PaletteDrag';
import { useWindowDrag } from './RosterTools';
import type { WallCam, WallShapeHandle } from './WallShape3D';

const INK = '#9a3412';
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
const cm = (m: number) => Math.round(m * 1000) / 10;
const cmText = (m: number) => `${cm(m).toLocaleString('id-ID')} cm`;
const sizeText = (it: ArchItem) => `lebar ${cmText(it.p.w)} · tinggi ${cmText(it.shape.top)}`;
const pathOf = (l: Pt[], H: number) => l.map((q) => `${q[0].toFixed(3)},${(H - q[1]).toFixed(3)}`).join(' ');

/** Arch dilihat dari depan, warna sebenarnya. */
export function ArchGlyph({ p, className }: { p: Pick<RabArch, 'w' | 'leg'> & Partial<RabArch>; className?: string }) {
  const sh = React.useMemo(() => archShape({ id: '', side: 0, s: 0, z: 0, ...p }), [p]);
  const m = Math.max(p.w, sh.top) * 0.06;
  return (
    <svg viewBox={`${-m} ${-m} ${p.w + 2 * m} ${sh.top + 2 * m}`} className={className} aria-hidden>
      <polygon points={pathOf(sh.outer, sh.top)} fill={normHex(p.list) ?? ARCH_LIST_COLOR} stroke="#64748b" strokeWidth={m * 0.25} />
      <polygon points={pathOf(sh.inner, sh.top)} fill={normHex(p.field) ?? ARCH_FIELD_COLOR} stroke="#64748b" strokeWidth={m * (p.deep ? 0.5 : 0.2)} />
    </svg>
  );
}
const SAMPLE: Record<ArchPreset, Pick<RabArch, 'w' | 'leg'> & Partial<RabArch>> = {
  BULAT: { w: 1.5, leg: 0.6 },
  RENDAH: { w: 1.5, leg: 0.8, rise: 0.375 },
  BEBAS: { w: 1.5, leg: 0.5, rise: 0.8, pts: [[0.12, 0.45], [0.35, 0.72], [0.62, 1], [0.86, 0.62]] },
};

/** Pasang arch baru di muka dinding terdekat titik denah. */
export function dropArch(site: RabSiteModel, floor: number, p: { x: number; y: number }, preset: ArchPreset): { site: RabSiteModel; id: string } | null {
  const n = nearestFace(archHosts(site, floor), p.x, p.y);
  const id = rabUid();
  const a = n && newArch(n.host, n.face, local(n.host, [p.x, p.y])[0], preset, id);
  return n && a ? { site: saveArch(site, id, n.host.room.id, a), id } : null;
}

/** Pilihan bentuk di Bukaan & Pagar › Ornamen Arch: seret ke dinding, atau klik lalu klik dindingnya. */
export function ArchPalette({ pick, toPlan, disabled, onPick, onAim, onDrop }: { pick: ArchPreset | null; toPlan?: ToPlan; disabled?: boolean; onPick: (m: ArchPreset | null) => void; onAim: (p: { x: number; y: number } | null) => void; onDrop: (m: ArchPreset, p: { x: number; y: number }) => void }) {
  return (
    <div className="flex flex-col gap-1.5" data-testid="arch-palette">
      <div className="grid grid-cols-3 gap-1.5">
        {ARCH_PRESETS.map((m) => (
          <PaletteItem key={m} toPlan={toPlan} disabled={disabled} testId={`arch-preset-${m}`} title={`Arch ${ARCH_PRESET_LABEL[m].toLowerCase()}: seret ke dinding`} className={`flex flex-col items-center gap-1 rounded-control border px-1 py-1.5 text-center text-xs font-semibold ${pick === m ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} size={{ w: 1.5, l: 0.12 }} onTap={() => onPick(pick === m ? null : m)} onAim={onAim} onDrop={(p) => onDrop(m, p)}>
            <ArchGlyph p={SAMPLE[m]} className="h-14 w-16" />
            {ARCH_PRESET_LABEL[m]}
          </PaletteItem>
        ))}
      </div>
      <span className="text-xs text-slate-500">{pick ? 'Klik di sisi luar atau sisi dalam dinding untuk memasangnya.' : 'Seret bentuk ke dinding. Lepaskan di sisi luar atau sisi dalam sesuai muka yang dihias. Di atas topian atau kantilever, kakinya langsung duduk di pelatnya.'}</span>
    </div>
  );
}

type Live = { id: string; mode: 'body' | 'L' | 'R' | 'OUT'; it: ArchItem; grab: Pt; cur: ArchItem; moved: boolean };

export function ArchCanvas({ site, floor, picking, aim, selected, toWorld, k, wallT, disabled, readOnly, onSelect, onPlace, onSite }: {
  site: RabSiteModel;
  floor: number;
  picking: boolean;
  aim: { x: number; y: number } | null;
  selected: string | null;
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  k: number;
  wallT: number;
  disabled?: boolean;
  readOnly?: boolean;
  onSelect: (id: string) => void;
  onPlace: (p: { x: number; y: number }) => void;
  onSite: (s: RabSiteModel) => void;
}) {
  const hosts = React.useMemo(() => archHosts(site, floor), [site, floor]);
  const items = React.useMemo(() => archItems(site, floor), [site, floor]);
  const [live, setLive] = React.useState<Live | null>(null);
  const ref = React.useRef<Live | null>(null);
  const put = (l: Live | null) => {
    ref.current = l;
    setLive(l);
  };
  const at = (h: ArchHost, e: { clientX: number; clientY: number }): Pt => {
    const p = toWorld(e.clientX, e.clientY);
    return local(h, [p.x, p.y]);
  };
  const start = (e: React.PointerEvent, it: ArchItem, mode: Live['mode']) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    onSelect(it.id);
    if (!readOnly) put({ id: it.id, mode, it, cur: it, grab: at(it.host, e), moved: false });
  };
  const move = (e: PointerEvent) => {
    const l = ref.current;
    if (!l) return;
    const h0 = l.it.host;
    const q = at(h0, e);
    const [ds, dn] = [q[0] - l.grab[0], q[1] - l.grab[1]];
    if (!l.moved && Math.hypot(ds, dn) < 0.03 * k) return;
    if (l.mode !== 'body') return put({ ...l, moved: true, cur: archItem(h0, sizeArch(l.it, l.mode, l.mode === 'OUT' ? dn * l.it.dir : ds, e.shiftKey)) });
    // Masih di sekitar mukanya sendiri: geser. Kursor menempel ke dinding/muka lain: pindah ke sana.
    const w = toWorld(e.clientX, e.clientY);
    const here = q[1] * l.it.dir > -0.12 && Math.abs(q[1]) < 0.7 && q[0] > -0.3 && q[0] < h0.L + 0.3;
    const n = here ? null : nearestFace(hosts, w.x, w.y, 0.45);
    if (!n) return put({ ...l, moved: true, cur: archItem(h0, moveArch(l.it, l.it.s0 + ds, null, e.shiftKey)) });
    const base = archItem(n.host, clean({ ...l.it.p, side: n.host.side, face: n.face, sit: undefined, z: Math.max(0, Math.min(l.it.z0, n.host.H - l.it.shape.top)) }));
    put({ ...l, moved: true, cur: archItem(n.host, moveArch(base, local(n.host, [w.x, w.y])[0] - l.it.p.w / 2, null, e.shiftKey)) });
  };
  const end = () => {
    const l = ref.current;
    put(null);
    if (l?.moved && !archError(l.cur)) onSite(saveArch(site, l.id, l.cur.host.room.id, l.cur.p));
  };
  useWindowDrag(!!live, move, end, () => put(null));
  const aimed = aim && nearestFace(hosts, aim.x, aim.y);
  const R = 0.1 * k;
  /** Pita muka dinding: dilebarkan supaya mudah dipegang walau tonjolannya hanya beberapa cm. */
  const band = (it: ArchItem, a: number, b: number) => [[it.s0, a], [it.s1, a], [it.s1, b], [it.s0, b]].map(([s, o]) => worldOf(it.host, s, o * it.dir).join(',')).join(' ');
  return (
    <g data-testid="arch-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {(picking || aimed) &&
        hosts.map((h) =>
          ([undefined, 'IN'] as const).map((face) => {
            if (!face && h.room.sides[h.side] !== 'LUAR') return null;
            const o = (wallT / 2 + 0.05) * (face ? -h.out : h.out);
            const [A, B] = [worldOf(h, 0.05, o), worldOf(h, h.L - 0.05, o)];
            const hot = aimed && aimed.host === h && aimed.face === face;
            return (
              <g key={`${h.key}${face ?? ''}`}>
                <line x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} stroke={hot ? '#16a34a' : INK} strokeOpacity={hot ? 0.9 : 0.4} strokeWidth={hot ? 0.12 : 0.05} strokeDasharray={hot ? undefined : '0.18 0.12'} pointerEvents="none" />
                {picking && (
                  <line x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} stroke="transparent" strokeWidth={0.2 * Math.max(1, k)} className="cursor-copy" data-testid="arch-host" data-key={`${h.key}${face ? ':IN' : ''}`} aria-label={`Pasang arch di ${h.name}, muka ${face ? 'dalam' : 'luar'}`} onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    onPlace(toWorld(e.clientX, e.clientY));
                  }} />
                )}
              </g>
            );
          }),
        )}
      {items.map((it0) => {
        const it = live?.id === it0.id ? live.cur : it0;
        const on = selected === it.id;
        const bad = archError(it);
        const out = archOut(it.p);
        const face = wallT / 2;
        const lab = worldOf(it.host, (it.s0 + it.s1) / 2, it.dir * (face + out + (0.3 + 0.75 * Math.abs(it.host.n[0])) * k));
        const grips: ['L' | 'R' | 'OUT', Pt, string, string][] = [
          ['L', worldOf(it.host, it.s0, it.dir * (face + out / 2)), 'Tepi kiri arch', 'cursor-ew-resize'],
          ['R', worldOf(it.host, it.s1, it.dir * (face + out / 2)), 'Tepi kanan arch', 'cursor-ew-resize'],
          ['OUT', worldOf(it.host, (it.s0 + it.s1) / 2, it.dir * (face + out + 0.02 * k)), 'Tonjolan list arch', 'cursor-ns-resize'],
        ];
        return (
          <g key={it.id} data-testid="arch-item" data-bad={bad ? 1 : 0}>
            {(on || bad) && <polygon points={band(it, face - 0.03, face + out + 0.02)} fill={bad ? '#ef4444' : '#fdba74'} fillOpacity={0.7} stroke={bad ? '#b91c1c' : INK} strokeWidth={0.02} pointerEvents="none" />}
            <polygon points={band(it, 0.01, Math.max(face + out + 0.04, 0.14 * k))} fill="transparent" stroke="transparent" strokeWidth={0.02} className={readOnly ? 'cursor-pointer' : 'cursor-move'} data-testid="arch-hit" data-id={it.id} aria-label={`Ornamen arch di ${it.host.name}`} onPointerDown={(e) => start(e, it0, 'body')} />
            {on && (
              <text x={lab[0]} y={lab[1]} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill={bad ? '#b91c1c' : INK} stroke="#fff" strokeWidth={0.03 * k} paintOrder="stroke" pointerEvents="none" data-testid="arch-label">
                {bad || (live?.mode === 'body' ? `${f2(it.s0)} m · ${f2(it.host.L - it.s1)} m` : live?.mode === 'OUT' ? `menonjol ${cmText(out)}` : sizeText(it))}
              </text>
            )}
            {on && !readOnly && grips.map(([m, q, label, cur]) => <circle key={m} cx={q[0]} cy={q[1]} r={m === 'OUT' ? R * 0.8 : R} fill={live?.mode === m ? '#facc15' : m === 'OUT' ? '#ffedd5' : '#fff'} stroke={INK} strokeWidth={0.035 * k} className={cur} data-testid={`arch-grip-${m}`} aria-label={label} onPointerDown={(e) => start(e, it0, m)} />)}
          </g>
        );
      })}
    </g>
  );
}

type Mode3 = 'body' | ArchGrip | `d${number}`;
type Live3 = { mode: Mode3; it: ArchItem; cur: ArchItem; grab: Pt; moved: boolean };

/** Edit arch langsung di 3D: badan (geser & naik turun), lebar, puncak, tinggi kaki, tonjolan, dan dots bentuk bebas. */
export const Arch3D = React.forwardRef<WallShapeHandle, { site: RabSiteModel; id: string; floor: number; base: number; mobile?: boolean; onSite: (s: RabSiteModel) => void; requestDraw: () => void }>(function Arch3D({ site, id, floor, base, mobile, onSite, requestDraw }, ref) {
  const it0 = React.useMemo(() => archItems(site, floor).find((x) => x.id === id) ?? null, [site, floor, id]);
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [dot, setDot] = React.useState<number | null>(null);
  const [live, setLive] = React.useState<Live3 | null>(null);
  const liveRef = React.useRef(live);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, id]);
  const put = (l: Live3 | null) => {
    liveRef.current = l;
    setLive(l);
  };
  const svgRef = React.useRef<SVGSVGElement>(null);
  const shown = !!it0;
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, [shown]);
  const wall = drawWallT(site) / 2 + 0.02;
  /** Kursor → [m sepanjang dinding, m dari lantai] di muka dinding arch. */
  const onWall = (e: { clientX: number; clientY: number }, it: ArchItem): Pt | null => {
    if (!cam) return null;
    const h = it.host;
    const r = cam.ray(e.clientX, e.clientY);
    const den = r.d[0] * h.n[0] + r.d[1] * h.n[1];
    if (Math.abs(den) < 0.02) return null;
    const o = local(h, [r.o[0], r.o[1]]);
    const t = (it.dir * wall - o[1]) / den;
    if (!(t > 0) || t > 200) return null;
    return [o[0] + (r.d[0] * h.u[0] + r.d[1] * h.u[1]) * t, r.o[2] + r.d[2] * t - base];
  };
  /** Kursor → jarak keluar dari muka dinding di garis tegak lurus dinding lewat kaki kiri arch. */
  const onAxis = (e: { clientX: number; clientY: number }, it: ArchItem): number | null => {
    if (!cam) return null;
    const r = cam.ray(e.clientX, e.clientY);
    const n = [it.host.n[0] * it.dir, it.host.n[1] * it.dir];
    const A = worldOf(it.host, it.s0, it.dir * wall);
    const w = [A[0] - r.o[0], A[1] - r.o[1], base + it.z0 - r.o[2]];
    const l = Math.hypot(...r.d) || 1;
    const b = (r.d[0] * n[0] + r.d[1] * n[1]) / l;
    if (1 - b * b < 0.01) return null;
    return ((b * (r.d[0] * w[0] + r.d[1] * w[1] + r.d[2] * w[2])) / l - (n[0] * w[0] + n[1] * w[1])) / (1 - b * b);
  };
  useWindowDrag(
    !!live,
    (e) => {
      const l = liveRef.current;
      if (!l) return;
      const { it, mode } = l;
      let next: RabArch;
      if (mode === 'OUT') {
        const v = onAxis(e, it);
        if (v == null) return;
        next = sizeArch(it, 'OUT', v - l.grab[0], e.shiftKey);
      } else {
        const p = onWall(e, it);
        if (!p) return;
        const [ds, dz] = [p[0] - l.grab[0], p[1] - l.grab[1]];
        if (!l.moved && Math.hypot(ds, dz) < 0.015) return;
        if (mode === 'body') next = moveArch(it, it.s0 + ds, it.z0 + dz, e.shiftKey);
        else if (mode.startsWith('d')) {
          const i = Number(mode.slice(1));
          const q = it.p.pts![i];
          next = dragDot(it.p, i, q[0] * it.p.w + ds, it.p.leg + q[1] * riseOf(it.p) + dz, it.host.H - it.z0);
        } else next = sizeArch(it, mode as ArchGrip, mode === 'L' || mode === 'R' ? ds : dz, e.shiftKey);
      }
      put({ ...l, moved: true, cur: archItem(it.host, next) });
    },
    () => {
      const l = liveRef.current;
      put(null);
      if (l?.moved && JSON.stringify(l.cur.p) !== JSON.stringify(l.it.p) && !archError(l.cur)) onSite(saveArch(site, id, l.it.host.room.id, l.cur.p));
    },
    () => put(null),
  );
  if (!it0) return null;
  const it = live?.cur ?? it0;
  const out = archOut(it.p);
  const px = (x: number, z: number, o = out) => cam?.project(...([...worldOf(it.host, it.s0 + x, it.dir * (wall + o)), base + it.z0 + z] as [number, number, number])) ?? null;
  const ring = it.shape.outer.map((q) => px(q[0], q[1]));
  // Dinding membelakangi kamera: pegangan tidak ditampilkan supaya tidak tertarik lewat tembok.
  const front = !!cam && local(it.host, [cam.eye[0], cam.eye[1]])[1] * it.dir > 0;
  if (!front || !ring.every(Boolean)) return <svg ref={svgRef} className="hidden" />;
  const bad = archError(it);
  const { w, leg, pts } = it.p;
  const start = (e: React.PointerEvent, mode: Mode3) => {
    if (e.button !== 0) return;
    const ax = mode === 'OUT' ? onAxis(e, it0) : null;
    const grab: Pt | null = mode === 'OUT' ? (ax == null ? null : [ax, 0]) : onWall(e, it0);
    if (!grab) return;
    e.stopPropagation();
    e.preventDefault();
    setDot(mode.startsWith('d') ? Number(mode.slice(1)) : null);
    put({ mode, it: it0, cur: it0, grab, moved: false });
  };
  const save = (p: RabArch) => {
    const n = archItem(it0.host, p);
    if (!archError(n)) onSite(saveArch(site, id, it0.host.room.id, n.p));
  };
  const R = mobile ? 13 : 9;
  const peak = it.shape.outer.reduce((a, q) => (q[1] > a[1] + 1e-6 ? q : a), it.shape.outer[0]);
  const grips: [ArchGrip, [number, number] | null, string][] = [
    ['L', px(0, leg * 0.5), 'Tepi kiri arch'],
    ['R', px(w, leg * 0.5), 'Tepi kanan arch'],
    ['LEG', px(w * 0.24, leg), 'Tinggi kaki arch'],
    ['T', px(pts?.length ? peak[0] : w / 2, it.shape.top + (pts?.length ? 0.14 : 0)), 'Puncak arch'],
    ['OUT', px(0, 0), 'Tonjolan list arch'],
  ];
  const at = px(w / 2, it.shape.top)!;
  const hint = bad || (live?.mode === 'body' ? `${f2(it.s0)} m dari ujung · ${f2(it.z0)} m dari lantai${it.p.sit ? ' · duduk di topian' : ''}` : live?.mode === 'OUT' ? `menonjol ${cmText(out)}` : live?.mode === 'LEG' ? `kaki ${cmText(leg)} · tinggi ${cmText(it.shape.top)}` : sizeText(it));
  const cls = 'pointer-events-auto cursor-move';
  const none = { touchAction: 'none' as const };
  return (
    <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-20 h-full w-full" data-testid="arch3d-svg">
      <polygon points={ring.map((q) => q!.join(',')).join(' ')} fill={bad ? '#ef4444' : '#fb923c'} fillOpacity={live ? 0.35 : 0.1} stroke={bad ? '#b91c1c' : INK} strokeWidth={2} className={cls} style={none} data-testid="arch3d-body" aria-label="Seret arch di muka dinding" onPointerDown={(e) => start(e, 'body')} />
      {!!pts?.length &&
        !live &&
        [...Array(pts.length + 1).keys()].map((i) => {
          const m = midDot(it.p, i);
          const q = px(m[0], m[1]);
          // Terlalu rapat dengan titik lain di layar: tanda plus baru muncul setelah diperbesar.
          const tight = q && [[0, leg], ...pts.map(([x, z]) => [x * w, leg + z * riseOf(it.p)]), [w, leg]].slice(i, i + 2).some(([x, z]) => {
            const d = px(x, z);
            return !!d && Math.hypot(d[0] - q[0], d[1] - q[1]) < R * 1.7;
          });
          return q && !tight && (
            <g key={`m${i}`} className="pointer-events-auto cursor-copy" style={none} data-testid={`arch3d-add${i}`} aria-label="Tambah titik" role="button" onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              save(addDot(it0.p, i));
              setDot(i);
            }}>
              <circle cx={q[0]} cy={q[1]} r={R * 0.75} fill="#ffedd5" stroke={INK} strokeWidth={1.5} />
              <path d={`M${q[0] - R * 0.35} ${q[1]}h${R * 0.7}M${q[0]} ${q[1] - R * 0.35}v${R * 0.7}`} stroke={INK} strokeWidth={1.5} />
            </g>
          );
        })}
      {pts?.map(([x, z], i) => {
        const q = px(x * w, leg + z * riseOf(it.p));
        return q && <circle key={i} cx={q[0]} cy={q[1]} r={R} fill={live?.mode === `d${i}` || dot === i ? '#facc15' : '#fff'} stroke={INK} strokeWidth={2.5} className={cls} style={none} data-testid={`arch3d-d${i}`} aria-label={`Titik lengkung ${i + 1}`} onPointerDown={(e) => start(e, `d${i}`)} />;
      })}
      {grips.map(([m, q, label]) => q && !(m === 'OUT' && cam?.flat) && <rect key={m} x={q[0] - R * 0.8} y={q[1] - R * 0.8} width={R * 1.6} height={R * 1.6} rx={m === 'OUT' ? R : 3} fill={live?.mode === m ? '#facc15' : m === 'OUT' ? '#ffedd5' : '#fff'} stroke={INK} strokeWidth={2.5} className={cls} style={none} data-testid={`arch3d-${m}`} aria-label={label} onPointerDown={(e) => start(e, m)} />)}
      {dot != null && !live && (pts?.length ?? 0) > 1 && pts?.[dot] && (() => {
        const q = px(pts[dot][0] * w, leg + pts[dot][1] * riseOf(it.p));
        return q && (
          <g className="pointer-events-auto cursor-pointer" style={none} role="button" aria-label="Hapus titik lengkung" data-testid="arch3d-deldot" onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            save(delDot(it0.p, dot));
            setDot(null);
          }}>
            <circle cx={q[0]} cy={q[1] - R * 3} r={R * 1.1} fill="#dc2626" stroke="#fff" strokeWidth={2} />
            <path d={`M${q[0] - R * 0.4} ${q[1] - R * 3.4}l${R * 0.8} ${R * 0.8}m0 ${-R * 0.8}l${-R * 0.8} ${R * 0.8}`} stroke="#fff" strokeWidth={2} />
          </g>
        );
      })()}
      {live && (
        <text x={at[0]} y={at[1] - 34} fontSize={13} fontWeight={700} textAnchor="middle" fill="#fff" stroke="#0f172a" strokeWidth={3} paintOrder="stroke" data-testid="arch3d-hint">
          {hint}
        </text>
      )}
    </svg>
  );
});

/** Isian ukuran, bentuk, warna & letak; dipakai panel editor dan tab Ornamen Dinding di Edit Ruangan. */
function ArchFields({ site, item, readOnly, onSite, onSelect, onGone }: { site: RabSiteModel; item: ArchItem; readOnly?: boolean; onSite: (s: RabSiteModel) => void; onSelect?: (id: string) => void; onGone?: () => void }) {
  const [err, setErr] = React.useState('');
  const { host: h, p } = item;
  const bad = archError(item);
  const put = (next: RabArch, host = h) => {
    const n = archItem(host, next);
    const why = archError(n);
    setErr(why);
    // Yang sudah telanjur tidak muat boleh diubah bertahap sampai muat lagi.
    if (!why || bad) onSite(saveArch(site, p.id, host.room.id, n.p));
  };
  const set = (q: Partial<RabArch>) => put(clean({ ...p, ...q }));
  const copy = () => {
    const id = rabUid();
    for (const s of [item.s1 + 0.2, item.s0 - 0.2 - p.w, item.s1, item.s0 - p.w]) {
      const q = clean({ ...p, id, s: Math.round(s * 1000) / 1000, sit: undefined });
      if (archError(archItem(h, q))) continue;
      onSite(saveArch(site, id, h.room.id, q));
      onSelect?.(id);
      return;
    }
    setErr('Tidak ada tempat untuk salinannya di dinding ini.');
  };
  const cur = presetOf(p);
  const seat = p.face === 'IN' ? null : seatUnder(h, item.s0, p.w);
  const sitting = !!seatOf(h, p);
  const inp = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900 disabled:bg-slate-50';
  const field = (label: string, value: number, id: string, commit: (m: number) => void) => (
    <label className="flex min-w-0 flex-col gap-0.5 font-semibold text-slate-600">
      {label}
      <DraftNumber value={cm(value)} decimals={1} disabled={readOnly} onCommit={(v) => commit(v / 100)} className={inp} aria-label={label} data-testid={`arch-${id}`} />
    </label>
  );
  const color = (label: string, key: 'list' | 'field', def: string) => (
    <label className="flex min-w-0 flex-col gap-0.5 font-semibold text-slate-600">
      {label}
      <input type="color" value={normHex(p[key]) ?? def} disabled={readOnly} onChange={(e) => set({ [key]: e.target.value })} className="h-8 w-full cursor-pointer rounded-control border border-slate-200 bg-white p-0.5" aria-label={`${label} arch`} data-testid={`arch-${key}`} />
    </label>
  );
  const names = roomSideLabels(h.room, site);
  const hosts = archHosts(site, floorKey(h.room)).filter((x) => x.room.id === h.room.id);
  const pickOn = (on: boolean) => `min-h-[32px] rounded-full border px-2.5 font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;
  return (
    <>
      <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Bentuk arch">
        {ARCH_PRESETS.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={cur === m} disabled={readOnly} onClick={() => set(presetPatch(p, m))} className={`flex flex-col items-center gap-1 rounded-control border px-1 py-1.5 font-semibold ${cur === m ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} data-testid={`arch-set-${m}`}>
            <ArchGlyph p={SAMPLE[m]} className="h-9 w-10" />
            {ARCH_PRESET_LABEL[m]}
          </button>
        ))}
      </div>
      {cur === 'BEBAS' && <span className="text-slate-500">Buka tab 3D untuk menyeret titik lengkungnya, menambah titik lewat tanda plus, atau menghapusnya.</span>}
      <div className="grid grid-cols-2 gap-2">
        <label className="flex min-w-0 flex-col gap-0.5 font-semibold text-slate-600">
          Dinding
          <select className="h-8 w-full rounded-control border border-slate-200 bg-white px-1.5 text-xs font-semibold text-slate-900" disabled={readOnly} value={p.side} onChange={(e) => {
            const host = hosts.find((x) => x.side === Number(e.target.value));
            if (host) put(clean({ ...p, side: host.side, sit: undefined, s: Math.max(0, Math.min(p.s, host.L - p.w)) }), host);
          }} data-testid="arch-side">
            {names.map((nm, i) => <option key={i} value={i} disabled={!hosts.some((x) => x.side === i)}>{nm}</option>)}
          </select>
        </label>
        <div className="flex items-end gap-1" role="radiogroup" aria-label="Muka dinding">
          {([[undefined, 'Muka luar'], ['IN', 'Muka dalam']] as const).map(([f, l]) => (
            <button key={l} type="button" role="radio" aria-checked={p.face === f} disabled={readOnly} className={pickOn(p.face === f)} onClick={() => put(clean({ ...p, face: f, sit: undefined }))} data-testid={`arch-face-${f ?? 'OUT'}`}>{l}</button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {field('Lebar', p.w, 'w', (v) => put(withW(p, clampArch('w', v))))}
        {field('Kaki lurus', p.leg, 'leg', (v) => set({ leg: clampArch('leg', v) }))}
        {field('Lengkung', riseOf(p), 'rise', (v) => set({ rise: clampArch('rise', v) }))}
        {field('Dari lantai', p.z, 'z', (v) => set({ z: Math.max(0, v), sit: undefined }))}
        {field('Dari ujung', p.s, 's', (v) => put(moveArch(item, Math.max(0, v), null, true)))}
        {field('Lebar list', listW(p), 'lw', (v) => set({ lw: clampArch('lw', v) }))}
        {field('Tonjolan', archOut(p), 'out', (v) => set({ out: clampArch('out', v) }))}
        <span className="self-end pb-2 text-slate-500">dalam cm</span>
        {color('Cat list', 'list', ARCH_LIST_COLOR)}
        {color('Cat bidang', 'field', ARCH_FIELD_COLOR)}
        <div className="col-span-2 flex items-end gap-1" role="radiogroup" aria-label="Bidang dalam">
          {([[undefined, 'Rata'], [true, 'Cekung 3 cm']] as const).map(([d, l]) => (
            <button key={l} type="button" role="radio" aria-checked={!!p.deep === !!d} disabled={readOnly} className={pickOn(!!p.deep === !!d)} onClick={() => set({ deep: d })} data-testid={`arch-deep-${d ? 1 : 0}`}>{l}</button>
          ))}
        </div>
      </div>
      {(err || bad) && <span className="font-semibold text-red-700" role="alert" data-testid="arch-error">{bad || err}</span>}
      {!readOnly && (
        <div className="flex flex-wrap gap-1.5">
          {(seat || sitting) && (
            <button type="button" aria-pressed={sitting} className={pickOn(sitting)} onClick={() => {
              const q = sitting ? clean({ ...p, sit: undefined }) : sitArch(item);
              if (q) put(q);
            }} data-testid="arch-sit">Duduk di atas topian</button>
          )}
          <button type="button" className={btnGhostSm} onClick={copy} data-testid="arch-copy"><Copy /> Gandakan</button>
          <button type="button" className={`${btnGhostSm} text-red-700`} onClick={() => { onSite(saveArch(site, p.id, null, null)); onGone?.(); }} data-testid="arch-del"><Trash2 /> Hapus</button>
        </div>
      )}
    </>
  );
}

export function ArchPanel({ site, item, readOnly, onSite, onSelect, onClose }: { site: RabSiteModel; item: ArchItem; readOnly?: boolean; onSite: (s: RabSiteModel) => void; onSelect: (id: string) => void; onClose: () => void }) {
  return (
    <div className="pointer-events-auto flex max-h-[52dvh] w-[min(25rem,calc(100vw-1.5rem))] flex-col gap-2 overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="arch-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <b className="text-sm text-slate-900">Ornamen arch</b>
          <div className="truncate text-slate-500" data-testid="arch-info">{item.host.name} · {sizeText(item)}</div>
        </div>
        <button type="button" aria-label="Tutup panel arch" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} data-testid="arch-close">
          <X className="h-4 w-4" />
        </button>
      </div>
      <ArchFields site={site} item={item} readOnly={readOnly} onSite={onSite} onSelect={onSelect} onGone={onClose} />
    </div>
  );
}

/** Tab "Ornamen Dinding" di Edit Ruangan. */
export function ArchSection({ site, room, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const [note, setNote] = React.useState('');
  const hosts = archHosts(site, floorKey(room)).filter((h) => h.room.id === room.id);
  const items = archItems(site, floorKey(room)).filter((x) => x.host.room.id === room.id);
  const lost = (room.arches ?? []).filter((a) => !items.some((x) => x.id === a.id));
  const add = (preset: ArchPreset) => {
    const id = rabUid();
    // Dinding luar terpanjang yang masih punya tempat lebih dulu, lalu dinding lain di muka dalamnya.
    for (const face of [undefined, 'IN'] as const)
      for (const h of [...hosts].filter((x) => face || room.sides[x.side] === 'LUAR').sort((a, b) => b.L - a.L)) {
        const p = newArch(h, face, h.L / 2, preset, id);
        if (!p) continue;
        setNote('');
        return onSite(saveArch(site, id, room.id, p));
      }
    setNote('Tidak ada dinding yang cukup lebar atau kosong untuk arch.');
  };
  return (
    <div className="flex flex-col gap-2 text-xs" data-testid="arch-section">
      {!items.length && <p className="text-slate-500">Hiasan lengkung di muka dinding, tanpa melubangi dindingnya. Sesudah dipasang, geser di denah atau di 3D.</p>}
      {items.map((it) => (
        <div key={it.id} className="flex flex-col gap-2 rounded-control bg-slate-50 p-2" data-testid="arch-card">
          <b className="text-slate-800">Arch · {sizeText(it)}</b>
          <ArchFields site={site} item={it} readOnly={readOnly} onSite={onSite} />
        </div>
      ))}
      {lost.map((a) => (
        <div key={a.id} className="flex items-center justify-between gap-2 rounded-control bg-amber-100 px-2 py-1.5 font-medium text-amber-900">
          Arch di sisi yang tidak berdinding.
          {!readOnly && <button type="button" className={btnGhostSm} onClick={() => onSite(saveArch(site, a.id, null, null))}><Trash2 /> Hapus</button>}
        </div>
      ))}
      {!readOnly && (
        <div className="grid grid-cols-3 gap-1.5">
          {ARCH_PRESETS.map((m) => (
            <button key={m} type="button" disabled={!hosts.length} className="flex flex-col items-center gap-1 rounded-control border border-slate-200 bg-white px-1 py-1.5 text-center font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40" onClick={() => add(m)} data-testid={`arch-add-${m}`}>
              <ArchGlyph p={SAMPLE[m]} className="h-10 w-12" />
              <span className="inline-flex items-center gap-1"><Plus size={12} /> {ARCH_PRESET_LABEL[m]}</span>
            </button>
          ))}
        </div>
      )}
      {note && <span className="font-semibold text-red-700" role="alert">{note}</span>}
    </div>
  );
}
