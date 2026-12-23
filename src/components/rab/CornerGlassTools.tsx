'use client';
/** Kaca mati sudut: palet, edit di denah (seret ke sudut lain, tarik lebar tiap sisi & batas daun), edit di 3D, dan panelnya. */
import React from 'react';
import { FlipHorizontal2, Trash2, X } from 'lucide-react';
import type { RabCornerGlass, RabSiteModel } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { headHeight } from '@/lib/rab/rabOpeningSize';
import { layoutSite } from '@/lib/rab/rabPlan';
import { rabUid } from '@/lib/rab/rabStore';
import { columnDims, columnsOf, structureOf } from '@/lib/rab/rabStructure';
import {
  brokenCorners,
  CG_DEFAULT,
  CG_MIN,
  CORNER_SIDES,
  cornerAt,
  cornerClash,
  cornerCode,
  cornerColSides,
  cornerGeom,
  cornerLocal,
  cornerMax,
  cornerMiter,
  cornersOf,
  cornerSpots,
  cornerWarn,
  mirrorCorner,
  moveCorner,
  nearestSpot,
  newCorner,
  other,
  patchCorner,
  putCorner,
  sashW,
  type CornerGeom,
  type CornerSide,
  type CornerSpot,
} from '@/lib/rab/rabCornerGlass';
import { btnGhostSm, DraftNumber } from './RabUi';
import { PaletteItem, type ToPlan } from './PaletteDrag';
import { useWindowDrag } from './RosterTools';
import type { WallCam, WallShapeHandle } from './WallShape3D';

const INK = '#0369a1';
const cm = (m: number) => Math.round(m * 1000) / 10;
const ct = (m: number) => cm(m).toLocaleString('id-ID');
const step = (v: number, fine: boolean) => (fine ? Math.round(v * 100) / 100 : Math.round(v / 0.05) * 0.05);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export type CornerPreset = 'KACA' | 'TIANG' | 'DAUN';
const PRESETS: CornerPreset[] = ['KACA', 'TIANG', 'DAUN'];
const PRESET_LABEL: Record<CornerPreset, string> = { KACA: 'Kaca ke kaca', TIANG: 'Tiang sudut', DAUN: 'Dengan daun' };
const presetOf = (p: CornerPreset): Partial<RabCornerGlass> => (p === 'TIANG' ? { joint: 'ALU' } : p === 'DAUN' ? { sash: { on: 'A', w: CG_DEFAULT.sash } } : {});

/** Kaca sudut dilihat serong dari luar. */
function CornerGlyph({ preset, className }: { preset: CornerPreset; className?: string }) {
  const L = [[4, 12], [24, 18], [24, 50], [4, 40]];
  const R = [[24, 18], [58, 9], [58, 37], [24, 50]];
  const p = (q: number[][]) => q.map((a) => a.join(',')).join(' ');
  return (
    <svg viewBox="0 0 62 56" className={className} aria-hidden>
      <polygon points={p(L)} fill="#bae6fd" stroke="#1f2937" strokeWidth={2.4} strokeLinejoin="round" />
      <polygon points={p(R)} fill="#e0f2fe" stroke="#1f2937" strokeWidth={2.4} strokeLinejoin="round" />
      <line x1={24} y1={18} x2={24} y2={50} stroke={preset === 'TIANG' ? '#1f2937' : '#7dd3fc'} strokeWidth={preset === 'TIANG' ? 4 : 2.4} />
      {preset === 'DAUN' && <polygon points={p([[42, 13.2], [58, 9], [58, 37], [42, 43.1]])} fill="#f0f9ff" stroke="#1f2937" strokeWidth={2.4} strokeLinejoin="round" />}
    </svg>
  );
}

/** Pasang kaca di sudut terdekat. Teks = alasan ditolak. */
export function dropCorner(site: RabSiteModel, floor: number, p: { x: number; y: number }, preset: CornerPreset): { site: RabSiteModel; id: string } | string {
  const c = nearestSpot(site, floor, p);
  if (!c) return 'Arahkan ke sudut ruangan yang kedua sisinya dinding Luar';
  const g = newCorner(c, rabUid(), presetOf(preset));
  const next = putCorner(site, c, g);
  const why = cornerClash(next, cornerGeom(next, c, g));
  return why ? `${why}. Geser dulu bukaan itu dari sudut.` : { site: next, id: `${c.room.id}:${g.id}` };
}

export function CornerPalette({ pick, toPlan, disabled, note, onPick, onAim, onDrop }: { pick: CornerPreset | null; toPlan?: ToPlan; disabled?: boolean; note?: string; onPick: (m: CornerPreset | null) => void; onAim: (p: { x: number; y: number } | null) => void; onDrop: (m: CornerPreset, p: { x: number; y: number }) => void }) {
  return (
    <div className="flex flex-col gap-1.5" data-testid="corner-palette">
      <div className="grid grid-cols-3 gap-1.5">
        {PRESETS.map((m) => (
          <PaletteItem key={m} toPlan={toPlan} disabled={disabled} testId={`corner-preset-${m}`} title={`Kaca sudut ${PRESET_LABEL[m].toLowerCase()}: seret ke sudut ruangan`} className={`flex flex-col items-center gap-1 rounded-control border px-1 py-1.5 text-center text-xs font-semibold ${pick === m ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} size={{ w: 1, l: 0.6 }} onTap={() => onPick(pick === m ? null : m)} onAim={onAim} onDrop={(p) => onDrop(m, p)}>
            <CornerGlyph preset={m} className="h-12 w-14" />
            {PRESET_LABEL[m]}
          </PaletteItem>
        ))}
      </div>
      {note && <span className="text-xs font-semibold text-red-700" role="alert" data-testid="corner-note">{note}</span>}
      <span className="text-xs text-slate-500">{pick ? 'Klik sudut ruangan yang ditandai di denah.' : 'Seret ke sudut ruangan yang kedua sisinya dinding Luar. Bisa juga klik modelnya lalu klik sudutnya.'}</span>
    </div>
  );
}

/** Pegangan: badan (pindah sudut / naik turun), lebar satu sisi, batas daun, tepi atas/bawah. */
type Grip = { k: 'body' } | { k: 'w'; on: CornerSide } | { k: 'sash' } | { k: 'top' } | { k: 'bottom' };
const same = (a: Grip, b: Grip) => JSON.stringify(a) === JSON.stringify(b);

/** Bentuk setelah pegangan ditarik sejauh v (menjauhi sudut, atau ke atas). */
function pulled(site: RabSiteModel, c: CornerGeom, g: Grip, v: number, fine: boolean): RabCornerGlass {
  if (g.k === 'w') return { ...c.g, [g.on === 'A' ? 'a' : 'b']: r3(Math.max(CG_MIN, Math.min(cornerMax(c, g.on), step(c.w[g.on] + v, fine)))) };
  if (g.k === 'sash' && c.g.sash) return { ...c.g, sash: { ...c.g.sash, w: r3(Math.max(0.2, Math.min(c.w[c.g.sash.on] - 0.15, step(sashW(c) - v, fine)))) } };
  const head = headHeight(site);
  // Tepi atas melekat ke ambang pintu bila sudah dekat.
  const top = (z: number) => (!fine && Math.abs(z - head) < 0.04 ? head : z);
  if (g.k === 'top') {
    const z1 = Math.max(c.z0 + 0.3, Math.min(c.wallH - 0.02, top(c.z0 + step(c.z1 - c.z0 + v, fine))));
    return { ...c.g, z: c.z0, h: r3(z1 - c.z0) };
  }
  if (g.k === 'bottom') {
    const z0 = Math.max(0, Math.min(c.z1 - 0.3, step(c.z0 + v, fine)));
    return { ...c.g, z: r3(z0), h: r3(c.z1 - z0) };
  }
  const h = c.z1 - c.z0;
  return { ...c.g, z: r3(Math.max(0, Math.min(c.wallH - 0.02 - h, top(step(c.z0 + v, fine) + h) - h))) };
}

type Live2 = { id: string; grip: Grip; c0: CornerGeom; grab: number; p0: Pt; next: RabSiteModel; bad: string; spot: CornerSpot | null; moved: boolean };

export function CornerCanvas({ site, floor, hidden, picking, aim, selected, toWorld, k, wallT, disabled, readOnly, onSelect, onPlace, onSite }: {
  site: RabSiteModel;
  floor: number;
  hidden: Set<string>;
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
  const pos = React.useMemo(() => layoutSite(site), [site]);
  const items = React.useMemo(() => cornersOf(site, pos, floor).filter((c) => !hidden.has(c.room.id)), [site, pos, floor, hidden]);
  const broken = React.useMemo(() => brokenCorners(site, floor, pos), [site, floor, pos]);
  const [live, setLive] = React.useState<Live2 | null>(null);
  const ref = React.useRef<Live2 | null>(null);
  const put = (l: Live2 | null) => {
    ref.current = l;
    setLive(l);
  };
  const spots = React.useMemo(() => (picking || aim || live?.grip.k === 'body' ? cornerSpots(site, floor, pos).filter((c) => !hidden.has(c.room.id)) : []), [site, floor, pos, hidden, picking, !!aim, live?.grip.k]);
  const onOf = (c: CornerGeom, g: Grip): CornerSide => (g.k === 'w' ? g.on : (c.g.sash?.on ?? 'A'));
  const start = (e: React.PointerEvent, c: CornerGeom, grip: Grip) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    onSelect(c.id);
    if (readOnly) return;
    const p = toWorld(e.clientX, e.clientY);
    put({ id: c.id, grip, c0: c, p0: [p.x, p.y], grab: cornerLocal(c, onOf(c, grip), [p.x, p.y])[0], next: site, bad: '', spot: null, moved: false });
  };
  useWindowDrag(
    !!live,
    (e) => {
      const l = ref.current;
      if (!l) return;
      const p = toWorld(e.clientX, e.clientY);
      if (!l.moved && Math.hypot(p.x - l.p0[0], p.y - l.p0[1]) < 0.03 * k) return;
      if (l.grip.k === 'body') {
        // Hanya melekat di titik sudut: sudut terdekat dari kursor.
        const spot = nearestSpot(site, floor, p, 1.2);
        if (!spot) return put({ ...l, moved: true, spot: null, next: site, bad: '' });
        const next = spot.key === l.c0.key ? site : moveCorner(site, l.c0, spot);
        const g = next.rooms.find((r) => r.id === spot.room.id)?.corner_glass?.find((x) => x.id === l.c0.g.id);
        const taken = spot.key !== l.c0.key && items.some((c) => c.key === spot.key);
        return put({ ...l, moved: true, spot, next, bad: taken ? 'Sudut ini sudah berkaca' : g ? cornerClash(next, cornerGeom(next, spot, g)) : '' });
      }
      const g = pulled(site, l.c0, l.grip, cornerLocal(l.c0, onOf(l.c0, l.grip), [p.x, p.y])[0] - l.grab, e.shiftKey);
      const next = patchCorner(site, l.id, () => g);
      put({ ...l, moved: true, next, bad: cornerClash(next, cornerGeom(next, l.c0, g)) });
    },
    () => {
      const l = ref.current;
      put(null);
      if (!l?.moved || l.bad || l.next === site) return;
      onSite(l.next);
      if (l.spot && l.spot.room.id !== l.c0.room.id) onSelect(`${l.spot.room.id}:${l.c0.g.id}`);
    },
    () => put(null),
  );
  const target = aim ? nearestSpot(site, floor, aim) : (live?.spot ?? null);
  const R = 0.11 * k;
  const band = (c: CornerSpot, a: number, b: number, t: number) => [cornerAt(c, 'A', a, t), cornerMiter(c, t), cornerAt(c, 'B', b, t), cornerAt(c, 'B', b, -t), cornerMiter(c, -t), cornerAt(c, 'A', a, -t)].map((q) => q.join(',')).join(' ');
  return (
    <g data-testid="corner-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {spots.map((c) => {
        const hot = target?.key === c.key;
        return <circle key={c.key} cx={c.V[0]} cy={c.V[1]} r={(hot ? 0.34 : 0.24) * Math.max(1, k)} fill={hot ? '#16a34a' : INK} fillOpacity={hot ? 0.35 : 0.15} stroke={hot ? '#16a34a' : INK} strokeWidth={0.03} strokeDasharray={hot ? undefined : '0.1 0.07'} pointerEvents={picking ? 'all' : 'none'} className="cursor-copy" data-testid="corner-spot" data-key={c.key} aria-label={`Pasang kaca sudut di ${c.room.name}`} onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          onPlace(toWorld(e.clientX, e.clientY));
        }} />;
      })}
      {broken.map((b) => (
        <g key={b.id} className="cursor-pointer" data-testid="corner-broken" onPointerDown={(e) => {
          e.stopPropagation();
          onSelect(b.id);
        }}>
          <title>{`Kaca sudut tidak digambar: ${b.why}`}</title>
          <circle cx={b.at[0]} cy={b.at[1]} r={0.16 * Math.max(1, k)} fill="#fee2e2" stroke="#b91c1c" strokeWidth={0.03} />
          <text x={b.at[0]} y={b.at[1]} fontSize={0.2 * Math.max(1, k)} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#b91c1c">!</text>
        </g>
      ))}
      {items.map((c0) => {
        const mine = live?.id === c0.id ? live : null;
        const lg = mine && mine.grip.k !== 'body' ? mine.next.rooms.find((r) => r.id === c0.room.id)?.corner_glass?.find((x) => x.id === c0.g.id) : null;
        const c = lg ? cornerGeom(site, c0, lg) : c0;
        const on = selected === c0.id;
        const bad = mine?.bad;
        const lab = cornerMiter(c, wallT / 2 + 0.42 * k);
        const [l, r] = [c.w[c.left], c.w[other(c.left)]];
        const sw = sashW(c);
        const grips: { id: string; grip: Grip; q: Pt; label: string }[] = [
          ...CORNER_SIDES.map((s) => ({ id: s, grip: { k: 'w', on: s } as Grip, q: cornerAt(c, s, c.w[s]), label: `Lebar sisi ${s === c.left ? 'kiri' : 'kanan'}` })),
          ...(sw ? [{ id: 'sash', grip: { k: 'sash' } as Grip, q: cornerAt(c, c.g.sash!.on, c.w[c.g.sash!.on] - sw), label: 'Batas daun jendela' }] : []),
        ];
        const ghost = mine?.spot && mine.spot.key !== c0.key ? mine.next.rooms.find((q) => q.id === mine.spot!.room.id)?.corner_glass?.find((x) => x.id === c0.g.id) : null;
        const gg = ghost && cornerGeom(site, mine!.spot!, ghost);
        return (
          <g key={c0.id} data-testid="corner-item" data-bad={bad ? 1 : 0}>
            {on && <polygon points={band(c, c.w.A, c.w.B, wallT / 2 + 0.01)} fill={bad ? '#ef4444' : '#38bdf8'} fillOpacity={0.45} stroke={bad ? '#b91c1c' : INK} strokeWidth={0.02} pointerEvents="none" />}
            {gg && <polygon points={band(gg, gg.w.A, gg.w.B, wallT / 2 + 0.01)} fill={bad ? '#ef4444' : '#16a34a'} fillOpacity={0.5} pointerEvents="none" />}
            <polygon points={band(c0, c0.w.A, c0.w.B, Math.max(0.12, wallT / 2 + 0.03))} fill="transparent" className={readOnly ? 'cursor-pointer' : 'cursor-move'} data-testid="corner-hit" data-id={c0.id} aria-label={`Kaca sudut ${cornerCode(site, c0.id)} di ${c0.room.name}`} onPointerDown={(e) => start(e, c0, { k: 'body' })} />
            {on && (
              <text x={lab[0]} y={lab[1]} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill={bad ? '#b91c1c' : INK} stroke="#fff" strokeWidth={0.03 * k} paintOrder="stroke" pointerEvents="none" data-testid="corner-label">
                {bad || (mine?.grip.k === 'sash' ? `daun ${ct(sw)} cm` : `kiri ${ct(l)} · kanan ${ct(r)} cm`)}
              </text>
            )}
            {on && !readOnly && grips.map((h) => <circle key={h.id} cx={h.q[0]} cy={h.q[1]} r={h.id === 'sash' ? 0.8 * R : R} fill={mine && same(mine.grip, h.grip) ? '#facc15' : h.id === 'sash' ? '#e0f2fe' : '#fff'} stroke={INK} strokeWidth={0.035 * k} className="cursor-move" data-testid={`corner-w${h.id}`} aria-label={h.label} onPointerDown={(e) => start(e, c0, h.grip)} />)}
          </g>
        );
      })}
    </g>
  );
}

type V3 = [number, number, number];
type Live3 = { grip: Grip; c0: CornerGeom; grab: number; at: [number, number]; next: RabSiteModel; bad: string; spot: CornerSpot | null };

/** Edit kaca sudut di 3D: ujung kiri & kanan, tepi atas & bawah, batas daun; badan naik turun atau pindah ke sudut lain. */
export const Corner3D = React.forwardRef<WallShapeHandle, { site: RabSiteModel; id: string; floor: number; base: number; mobile?: boolean; onSite: (s: RabSiteModel) => void; onSelect: (id: string) => void; requestDraw: () => void }>(function Corner3D({ site, id, floor, base, mobile, onSite, onSelect, requestDraw }, ref) {
  const pos = React.useMemo(() => layoutSite(site), [site]);
  const c0 = React.useMemo(() => cornersOf(site, pos, floor).find((c) => c.id === id) ?? null, [site, pos, floor, id]);
  const spots = React.useMemo(() => cornerSpots(site, floor, pos), [site, floor, pos]);
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [live, setLive] = React.useState<Live3 | null>(null);
  const liveRef = React.useRef(live);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, id, !!c0]);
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
  }, [!!c0]);
  const t2 = 0.06;
  /** Sumbu geser pegangan: titik asal & arah satuan. */
  const axis = (c: CornerGeom, g: Grip): { o: V3; d: V3 } => {
    const zm = base + (c.z0 + c.z1) / 2;
    if (g.k === 'w' || g.k === 'sash') {
      const on = g.k === 'w' ? g.on : c.g.sash!.on;
      return { o: [...cornerAt(c, on, 0, t2), zm], d: [...c.d[on], 0] };
    }
    return { o: [...cornerMiter(c, t2), base], d: [0, 0, 1] };
  };
  const along = (e: { clientX: number; clientY: number }, a: { o: V3; d: V3 }): number | null => {
    if (!cam) return null;
    const r = cam.ray(e.clientX, e.clientY);
    const L = Math.hypot(...r.d) || 1;
    const u = r.d.map((v) => v / L);
    const w = a.o.map((v, i) => v - r.o[i]);
    const b = u[0] * a.d[0] + u[1] * a.d[1] + u[2] * a.d[2];
    const den = 1 - b * b;
    if (den < 0.005) return null;
    return (b * (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) - (a.d[0] * w[0] + a.d[1] * w[1] + a.d[2] * w[2])) / den;
  };
  const rel = (e: { clientX: number; clientY: number }): [number, number] => {
    const b = svgRef.current!.getBoundingClientRect();
    // Koordinat svg (bukan piksel layar) supaya cocok dengan `project` saat Skala UI aktif.
    const k = b.width ? svgRef.current!.clientWidth / b.width : 1;
    return [(e.clientX - b.left) * k, (e.clientY - b.top) * k];
  };
  useWindowDrag(
    !!live,
    (e) => {
      const l = liveRef.current;
      if (!l || !cam) return;
      const c = l.c0;
      if (l.grip.k === 'body') {
        const m = rel(e);
        const far = Math.hypot(m[0] - l.at[0], m[1] - l.at[1]) > 70;
        const zm = base + (c.z0 + c.z1) / 2;
        let best: CornerSpot | null = null;
        let bd = 90;
        for (const s of far ? spots : []) {
          // Hanya sudut yang menghadap kamera.
          const q = cornerMiter(s, t2);
          if (CORNER_SIDES.every((on) => cornerLocal(s, on, [cam.eye[0], cam.eye[1]])[1] <= 0)) continue;
          const p = cam.project(q[0], q[1], zm);
          const d = p ? Math.hypot(p[0] - m[0], p[1] - m[1]) : Infinity;
          if (d < bd) [bd, best] = [d, s];
        }
        if (best && best.key !== c.key) {
          const next = moveCorner(site, c, best);
          const g = next.rooms.find((r) => r.id === best!.room.id)!.corner_glass!.find((x) => x.id === c.g.id)!;
          const taken = site.rooms.find((r) => r.id === best!.room.id)?.corner_glass?.some((x) => x.v === best!.v);
          return put({ ...l, spot: best, next, bad: taken ? 'Sudut ini sudah berkaca' : cornerClash(next, cornerGeom(next, best, g)) });
        }
      }
      const v = along(e, axis(c, l.grip));
      if (v == null) return;
      const g = pulled(site, c, l.grip, v - l.grab, e.shiftKey);
      const next = patchCorner(site, id, () => g);
      put({ ...l, spot: null, next, bad: cornerClash(next, cornerGeom(next, c, g)) });
    },
    () => {
      const l = liveRef.current;
      put(null);
      if (!l || l.bad || l.next === site || JSON.stringify(l.next.rooms) === JSON.stringify(site.rooms)) return;
      onSite(l.next);
      if (l.spot && l.spot.room.id !== l.c0.room.id) onSelect(`${l.spot.room.id}:${l.c0.g.id}`);
    },
    () => put(null),
  );
  if (!c0) return null;
  const room = live?.spot?.room.id ?? c0.room.id;
  const g = live ? live.next.rooms.find((r) => r.id === room)?.corner_glass?.find((x) => x.id === c0.g.id) : null;
  const c = g ? cornerGeom(site, live!.spot ?? c0, g) : c0;
  const pr = (q: Pt, z: number) => cam?.project(q[0], q[1], base + z) ?? null;
  const zm = (c.z0 + c.z1) / 2;
  const front = CORNER_SIDES.map((on) => !!cam && cornerLocal(c, on, [cam.eye[0], cam.eye[1]])[1] > 0);
  if (!front[0] && !front[1]) return <svg ref={svgRef} className="hidden" />;
  const quad = (on: CornerSide) => [pr(cornerMiter(c, t2), c.z0), pr(cornerAt(c, on, c.w[on], t2), c.z0), pr(cornerAt(c, on, c.w[on], t2), c.z1), pr(cornerMiter(c, t2), c.z1)];
  const start = (e: React.PointerEvent, grip: Grip) => {
    if (e.button !== 0) return;
    const grab = along(e, axis(c0, grip));
    if (grab == null) return;
    e.stopPropagation();
    e.preventDefault();
    put({ grip, c0, grab, at: rel(e), next: site, bad: '', spot: null });
  };
  const R = mobile ? 13 : 9;
  const sw = sashW(c);
  const grips: { id: string; grip: Grip; q: [number, number] | null; label: string; show: boolean }[] = [
    ...CORNER_SIDES.map((on, i) => ({ id: `w${on}`, grip: { k: 'w', on } as Grip, q: pr(cornerAt(c, on, c.w[on], t2), zm), label: `Lebar sisi ${on === c.left ? 'kiri' : 'kanan'}`, show: front[i] })),
    { id: 'top', grip: { k: 'top' }, q: pr(cornerMiter(c, t2), c.z1), label: 'Tepi atas', show: true },
    { id: 'bottom', grip: { k: 'bottom' }, q: pr(cornerMiter(c, t2), c.z0), label: 'Tepi bawah', show: true },
    ...(sw ? [{ id: 'sash', grip: { k: 'sash' } as Grip, q: pr(cornerAt(c, c.g.sash!.on, c.w[c.g.sash!.on] - sw, t2), zm), label: 'Batas daun jendela', show: front[c.g.sash!.on === 'A' ? 0 : 1] }] : []),
  ];
  const tip = pr(cornerMiter(c, t2), c.z1);
  const hint = !live ? '' : live.bad || (live.grip.k === 'w' ? `${live.grip.on === c.left ? 'kiri' : 'kanan'} ${ct(c.w[live.grip.on])} cm` : live.grip.k === 'sash' ? `daun ${ct(sw)} cm` : live.spot ? `pindah ke ${live.spot.room.name}` : `tinggi ${ct(c.z1 - c.z0)} cm · elevasi ${ct(c.z0)} cm`);
  const tone = live?.bad ? '#b91c1c' : INK;
  return (
    <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-20 h-full w-full" data-testid="corner3d-svg">
      {CORNER_SIDES.map((on, i) => {
        const q = quad(on);
        return front[i] && q.every(Boolean) && <polygon key={on} points={q.map((v) => v!.join(',')).join(' ')} fill={live?.bad ? '#ef4444' : '#38bdf8'} fillOpacity={live ? 0.3 : 0.08} stroke={tone} strokeWidth={2} className="pointer-events-auto cursor-move" style={{ touchAction: 'none' }} data-testid={`corner3d-body${on}`} aria-label="Geser kaca sudut" onPointerDown={(e) => start(e, { k: 'body' })} />;
      })}
      {grips.map((h) => h.show && h.q && <circle key={h.id} cx={h.q[0]} cy={h.q[1]} r={R} fill={live && same(live.grip, h.grip) ? '#facc15' : h.id === 'sash' ? '#e0f2fe' : '#fff'} stroke={INK} strokeWidth={2.5} className="pointer-events-auto cursor-move" style={{ touchAction: 'none' }} data-testid={`corner3d-${h.id}`} aria-label={h.label} onPointerDown={(e) => start(e, h.grip)} />)}
      {hint && tip && <text x={tip[0]} y={tip[1] - 20} fontSize={13} fontWeight={700} textAnchor="middle" fill="#fff" stroke={live?.bad ? '#991b1b' : '#0f172a'} strokeWidth={3} paintOrder="stroke" data-testid="corner3d-hint">{hint}</text>}
    </svg>
  );
});

/** Panel kaca sudut terpilih. */
export function CornerPanel({ site, id, floor, readOnly, onSite, onClose }: { site: RabSiteModel; id: string; floor: number; readOnly?: boolean; onSite: (s: RabSiteModel) => void; onClose: () => void }) {
  const [err, setErr] = React.useState('');
  const pos = React.useMemo(() => layoutSite(site), [site]);
  const c = React.useMemo(() => cornersOf(site, pos, floor).find((x) => x.id === id) ?? null, [site, pos, floor, id]);
  const broken = c ? null : brokenCorners(site, floor, pos).find((b) => b.id === id);
  const st = structureOf(site);
  const size = columnDims(st, { kind: 'K1' }).w;
  const warns = React.useMemo(() => (c ? cornerWarn(site, c, columnsOf(site, floor + 1, pos), size, pos) : []), [site, c, floor, pos, size]);
  React.useEffect(() => setErr(''), [id]);
  if (!c && !broken) return null;
  const del = () => {
    onSite(patchCorner(site, id, () => null));
    onClose();
  };
  const head = (title: string, sub: string) => (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <b className="text-sm text-slate-900">{title}</b>
        <div className="text-slate-500" data-testid="corner-info">{sub}</div>
      </div>
      <button type="button" aria-label="Tutup panel kaca sudut" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose}><X className="h-4 w-4" /></button>
    </div>
  );
  const box = 'pointer-events-auto flex max-h-[52dvh] w-[min(25rem,calc(100vw-1.5rem))] flex-col gap-2 overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur';
  if (!c)
    return (
      <div className={box} data-testid="corner-panel">
        {head('Kaca sudut tidak bisa digambar', broken!.why)}
        <span className="text-slate-600">Kembalikan jenis sisinya, atau hapus kaca ini. Selama belum dibetulkan, kacanya tidak masuk RAB.</span>
        {!readOnly && <button type="button" className={btnGhostSm} onClick={del} data-testid="corner-del"><Trash2 /> Hapus</button>}
      </div>
    );
  const { g, left } = c;
  const right = other(left);
  const put = (n: RabCornerGlass) => {
    const next = patchCorner(site, id, () => n);
    const why = cornerClash(next, cornerGeom(next, c, n), pos);
    // Yang sudah telanjur menabrak boleh diubah bertahap sampai lepas.
    if (why && !cornerClash(site, c, pos)) return setErr(`${why}. Ukurannya tidak diubah.`);
    setErr(why);
    onSite(next);
  };
  const inp = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900 disabled:bg-slate-50';
  const field = (label: string, tid: string, v: number, commit: (m: number) => void) => (
    <label className="flex min-w-0 flex-col gap-0.5 font-semibold text-slate-600">
      <span className="truncate">{label}</span>
      <DraftNumber value={cm(v)} decimals={1} disabled={readOnly} onCommit={(x) => commit(x / 100)} className={inp} aria-label={`${label} (cm)`} data-testid={`corner-${tid}`} />
    </label>
  );
  const pill = (on: boolean) => `min-h-[30px] rounded-full border px-2.5 font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`;
  const opt = <V,>(label: string, tid: string, cur: V, opts: [V, string][], set: (v: V) => void) => (
    <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label={label}>
      <span className="w-24 shrink-0 font-semibold text-slate-600">{label}</span>
      {opts.map(([v, l]) => <button key={l} type="button" role="radio" aria-checked={cur === v} disabled={readOnly} className={pill(cur === v)} onClick={() => set(v)} data-testid={`corner-${tid}-${v ?? 'none'}`}>{l}</button>)}
    </div>
  );
  const setW = (on: CornerSide, v: number) => put({ ...g, [on === 'A' ? 'a' : 'b']: r3(Math.max(CG_MIN, Math.min(cornerMax(c, on), v))) });
  const cols = cornerColSides(c);
  const side = (s: CornerSide) => (s === left ? 'kiri' : 'kanan');
  return (
    <div className={box} data-testid="corner-panel">
      {head(`Kaca sudut ${cornerCode(site, id)}`, `${c.room.name.trim()} · ${ct(c.w[left])} + ${ct(c.w[right])} × ${ct(c.z1 - c.z0)} cm`)}
      <div className={`grid gap-2 ${g.sash ? 'grid-cols-5' : 'grid-cols-4'}`}>
        {field('Lebar kiri', 'left', c.w[left], (v) => setW(left, v))}
        {field('Lebar kanan', 'right', c.w[right], (v) => setW(right, v))}
        {field('Tinggi', 'h', c.z1 - c.z0, (v) => put({ ...g, h: r3(Math.max(0.3, Math.min(c.wallH - 0.02, v))) }))}
        {field('Elevasi', 'z', c.z0, (v) => put({ ...g, z: r3(Math.max(0, v)) }))}
        {g.sash && field('Lebar daun', 'sashw', sashW(c), (v) => put({ ...g, sash: { ...g.sash!, w: r3(Math.max(0.2, Math.min(c.w[g.sash!.on] - 0.15, v))) } }))}
      </div>
      {opt<'ALU' | null>('Sudut', 'joint', g.joint ?? null, [[null, 'Kaca ke kaca'], ['ALU', 'Tiang aluminium']], (v) => put({ ...g, joint: v ?? undefined }))}
      {opt('Daun jendela', 'sash', g.sash ? side(g.sash.on) : 'tanpa', [['tanpa', 'Tanpa'], ['kiri', 'Kiri'], ['kanan', 'Kanan']], (v) => put({ ...g, sash: v === 'tanpa' ? undefined : { on: v === 'kiri' ? left : right, w: g.sash?.w ?? CG_DEFAULT.sash } }))}
      {opt('Kusen', 'color', g.white ? 'putih' : 'hitam', [['hitam', 'Hitam'], ['putih', 'Putih']], (v) => put({ ...g, white: v === 'putih' || undefined }))}
      {opt('Kolom di tepi', 'col', cols.length === 2 ? 'dua' : side(cols[0]), [['kiri', 'Kiri'], ['kanan', 'Kanan'], ['dua', 'Keduanya']], (v) => put({ ...g, col: v === 'dua' ? 'AB' : v === 'kiri' ? left : right }))}
      <span className="text-slate-500">Kiri dan kanan dilihat dari luar. Lebar diukur dari as sudut dinding.</span>
      {err && <span className="font-semibold text-red-700" role="alert" data-testid="corner-err">{err}</span>}
      {warns.map((w) => <span key={w} className="font-semibold text-amber-800" role="alert" data-testid="corner-warn">{w}</span>)}
      {!readOnly && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={btnGhostSm} onClick={() => put(mirrorCorner(g))} data-testid="corner-mirror"><FlipHorizontal2 /> Mirror</button>
          {g.z != null && <button type="button" className={btnGhostSm} onClick={() => put({ ...g, z: undefined })} data-testid="corner-align">Sejajarkan ambang pintu</button>}
          <button type="button" className={btnGhostSm} onClick={del} data-testid="corner-del"><Trash2 /> Hapus</button>
        </div>
      )}
    </div>
  );
}
