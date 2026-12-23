'use client';
/** Mezzanine & split level: isian di tab Tangga, pegangan di denah, dan pegangan di 3D & potongan. */
import React from 'react';
import { Trash2 } from 'lucide-react';
import type { RabMezz, RabMezzStair, RabSiteModel } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { rabUid } from '@/lib/rab/rabStore';
import {
  dragStair,
  dropMezz,
  liftMezz,
  MEZZ_H,
  MEZZ_LABEL,
  MEZZ_SIDE,
  mezzBase,
  mezzById,
  mezzCorners,
  mezzDims,
  mezzLocal,
  mezzOf,
  mezzQty,
  mezzStair,
  mezzText,
  mezzWarnings,
  mezzWorld,
  moveMezz,
  newMezz,
  saveMezz,
  setStair,
  sideOf,
  sizeMezz,
  STAIR_W,
  type MezzSide,
} from '@/lib/rab/rabMezz';
import { PaletteItem, type ToPlan } from './PaletteDrag';
import { useWindowDrag } from './RosterTools';
import type { WallCam, WallShapeHandle } from './WallShape3D';
import { btnGhostSm, DraftNumber, Toggle } from './RabUi';

export type MezzPick = RabMezz['kind'];
const INK = '#7c3aed';
const BAD = '#b91c1c';
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
const SIDES: MezzSide[] = [0, 1, 2, 3];
const SIDE_NAME = ['bawah', 'kanan', 'atas', 'kiri'];
const sizeText = (m: RabMezz) => `${mezzText(m)} · ${f2(m.w)} × ${f2(m.l)} m`;
const same = (a: RabMezz, b: RabMezz) => JSON.stringify(a) === JSON.stringify(b);
/** Pasang di ruangan yang ditunjuk; null = di luar ruangan. */
export function placeMezz(site: RabSiteModel, floor: number, p: { x: number; y: number }, kind: MezzPick): { site: RabSiteModel; id: string } | null {
  const m = newMezz(site, floor, p, kind, rabUid());
  return m && { site: saveMezz(site, m), id: m.id };
}
const mid = (m: RabMezz, s: MezzSide): Pt => {
  const e = sideOf(m, s);
  return mezzWorld(m, e.A[0] + (e.d[0] * e.len) / 2, e.A[1] + (e.d[1] * e.len) / 2);
};
const outward = (m: RabMezz, s: MezzSide): Pt => mezzWorld({ x: 0, y: 0, rot: m.rot }, ...sideOf(m, s).n);
/** Jarak titik denah dari ujung awal tangga, di sepanjang sisinya. */
const stairGrab = (m: RabMezz, x: number, y: number) => {
  if (!m.stair) return 0;
  const e = sideOf(m, m.stair.side);
  const [u, v] = mezzLocal(m, x, y);
  return (u - e.A[0]) * e.d[0] + (v - e.A[1]) * e.d[1] - m.stair.off;
};
const stairMid = (m: RabMezz): Pt | null => {
  const g = mezzStair(m);
  if (!g) return null;
  const [a, b] = g.line;
  return mezzWorld(m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
};

// ---------------------------------------------------------------- isian

const lbl = 'flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-600';
const field = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-sm tabular-nums';
const chip = (on: boolean) => `rounded-control border px-2 py-1 text-xs font-semibold ${on ? 'border-violet-600 bg-violet-50 text-violet-800' : 'border-slate-200 bg-white text-slate-600'}`;

function Glyph({ k }: { k: MezzPick }) {
  return (
    <svg viewBox="0 0 56 36" className="h-9 w-14" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M3 33H53" />
      {k === 'MEZZ' ? <path d="M53 13H25M53 17H25V13M46 17V33M25 13H21V18H17V23H13V28H9V33" /> : <path d="M53 22H29V33M29 22H24V27.5H19V33M35 28H48" />}
    </svg>
  );
}

export function MezzSection({ site, floor, readOnly, locked, toPlan, pick, selected, onPick, onAim, onDrop, onSelect, onSite }: { site: RabSiteModel; floor: number; readOnly?: boolean; locked?: boolean; toPlan?: ToPlan; pick: MezzPick | null; selected: string | null; onPick: (k: MezzPick | null) => void; onAim: (a: { kind: MezzPick; p: { x: number; y: number } } | null) => void; onDrop: (k: MezzPick, p: { x: number; y: number }) => void; onSelect: (id: string | null) => void; onSite: (s: RabSiteModel) => void }) {
  const list = mezzOf(site, floor);
  return (
    <div className="flex flex-col gap-2" data-testid="mezz-section">
      <span className="text-sm font-bold text-slate-900">Mezzanine & split level</span>
      {!readOnly && (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            {(['MEZZ', 'SPLIT'] as MezzPick[]).map((k) => (
              <PaletteItem key={k} toPlan={toPlan} disabled={locked} testId={`mezz-preset-${k}`} title={`${MEZZ_LABEL[k]}: seret ke ruangan`} className={`flex flex-col items-center gap-1 rounded-control border px-1 py-1.5 text-center text-xs font-semibold disabled:opacity-60 ${pick === k ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} size={{ w: 2, l: 2 }} onTap={() => onPick(pick === k ? null : k)} onAim={(p) => onAim(p && { kind: k, p: { x: p.x, y: p.y } })} onDrop={(p) => onDrop(k, p)}>
                <Glyph k={k} />
                {MEZZ_LABEL[k]}
              </PaletteItem>
            ))}
          </div>
          <span className="text-xs text-slate-500">{pick ? 'Klik ruangan, di dekat dinding tempat lantainya menempel.' : !toPlan ? 'Pasang yang baru dari tampilan Denah.' : 'Seret ke ruangan. Lantainya mengisi setengah ruangan dan menempel ke dinding terdekat, tangganya ikut terpasang.'}</span>
        </>
      )}
      {list.map((m) => (
        <div key={m.id} className={`flex flex-col gap-2 rounded-card border p-2.5 ${m.id === selected ? 'border-violet-400 bg-violet-50/40' : 'border-slate-200 bg-white'}`} data-testid="mezz-item">
          <button type="button" className="text-left text-sm font-semibold text-slate-900" aria-expanded={m.id === selected} data-testid="mezz-open" onClick={() => onSelect(m.id === selected ? null : m.id)}>
            {sizeText(m)}
          </button>
          {m.id === selected && <MezzFields site={site} m={m} readOnly={readOnly} onSite={onSite} onGone={() => onSelect(null)} />}
        </div>
      ))}
    </div>
  );
}

function MezzFields({ site, m, readOnly, onSite, onGone }: { site: RabSiteModel; m: RabMezz; readOnly?: boolean; onSite: (s: RabSiteModel) => void; onGone: () => void }) {
  const D = mezzDims(site, m);
  const q = mezzQty(site, m);
  const g = mezzStair(m);
  const warn = mezzWarnings(site, m);
  const save = (n: RabMezz) => onSite(saveMezz(site, n));
  const patch = (p: Partial<RabMezz>) => save({ ...m, ...p });
  const st = m.stair;
  const stair = (p: Partial<RabMezzStair>) => st && save(setStair(m, { ...st, ...p }));
  const num = (label: string, value: number, on: (v: number) => void, lo: number, hi: number, decimals = 0) => (
    <label className={lbl}>
      {label}
      <DraftNumber value={value} decimals={decimals} disabled={readOnly} aria-label={label} className={field} onCommit={(v) => on(Math.max(lo, Math.min(hi, v)))} />
    </label>
  );
  const pick = <T extends string | number>(label: string, value: T, list: [T, string][], on: (v: T) => void) => (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={label}>
      <span className="w-16 text-[11px] font-semibold text-slate-600">{label}</span>
      {list.map(([v, t]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} disabled={readOnly} className={chip(value === v)} data-testid={`mezz-${label.toLowerCase()}-${v}`} onClick={() => on(v)}>
          {t}
        </button>
      ))}
    </div>
  );
  const toggle = (label: string, on: boolean, set: (v: boolean) => void, id: string) => (
    <div className="flex items-center justify-between gap-2 text-xs text-slate-700" data-testid={id}>
      <span>{label}</span>
      <Toggle checked={on} disabled={readOnly} label={label} onChange={set} />
    </div>
  );
  const [lo, hi] = MEZZ_H[m.kind];
  const nMax = D.t + 0.6;
  return (
    <div className="flex flex-col gap-2" data-testid="mezz-fields">
      {warn.length > 0 && (
        <ul className="flex flex-col gap-0.5 rounded-control border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900" data-testid="mezz-warn">
          {warn.map((w) => (
            <li key={w}>{w}.</li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-4 gap-1.5">
        {num('Lebar (m)', m.w, (w) => save(setStair({ ...m, w }, st ?? null)), MEZZ_SIDE[0], MEZZ_SIDE[1], 2)}
        {num('Panjang (m)', m.l, (l) => save(setStair({ ...m, l }, st ?? null)), MEZZ_SIDE[0], MEZZ_SIDE[1], 2)}
        {num('Tinggi (m)', m.h, (h) => save(liftMezz(m, h, true)), lo, hi, 2)}
        {num('Putar (°)', m.rot ?? 0, (rot) => patch({ rot: rot || undefined }), -360, 360)}
      </div>
      {m.kind === 'SPLIT' && pick('Isi', D.base, [['URUG', 'Urugan + rabat'], ['DAK', 'Pelat beton']], (base) => patch({ base }))}
      {D.base === 'DAK' && (
        <div className="grid grid-cols-4 gap-1.5">
          {num('Pelat (cm)', D.t * 100, (v) => patch({ t: v / 100 }), 8, 25)}
          {num('Balok l (cm)', D.bw * 100, (v) => patch({ beam_w: v / 100 }), 10, 40)}
          {num('Balok t (cm)', D.bh * 100, (v) => patch({ beam_h: Math.min(nMax, v / 100) }), 0, 60)}
          {num('Kolom (cm)', D.col * 100, (v) => patch({ col: v / 100 }), 10, 50)}
        </div>
      )}
      {D.base === 'DAK' && toggle('Kolom di tepi yang bebas', D.cols, (cols) => patch({ cols }), 'mezz-cols')}
      {toggle('Railing di tepi yang terbuka', D.rail, (rail) => patch({ rail }), 'mezz-rail')}
      {m.kind === 'MEZZ' && toggle('Furnitur di area ini berdiri di atas mezzanine', !!m.furn_up, (v) => patch({ furn_up: v || undefined }), 'mezz-furn')}
      {toggle('Tangga', !!st, (v) => save(setStair(m, v ? { side: 0, off: 0, w: 0.9 } : null)), 'mezz-stair')}
      {st && g && (
        <>
          {pick('Sisi', st.side, SIDES.map((s) => [s, SIDE_NAME[s]] as [MezzSide, string]), (side) => stair({ side }))}
          {pick('Arah', st.dir ?? 'LURUS', [['LURUS', 'Tegak lurus tepi'], ['SEJAJAR', 'Sejajar tepi']], (dir) => stair({ dir }))}
          <div className="flex items-end gap-1.5">
            <div className="w-28">{num('Lebar tangga (cm)', st.w * 100, (v) => stair({ w: v / 100 }), STAIR_W[0] * 100, STAIR_W[1] * 100)}</div>
            {st.dir === 'SEJAJAR' && (
              <button type="button" disabled={readOnly} className={`${chip(false)} h-8`} data-testid="mezz-flip" onClick={() => stair({ flip: !st.flip })}>
                Balik arah
              </button>
            )}
          </div>
          <span className="text-[11px] text-slate-500" data-testid="mezz-steps">
            {g.n} kali naik × {f2(g.riser * 100)} cm, panjang tangga {f2(g.run)} m
          </span>
        </>
      )}
      <p className="text-[11px] text-slate-500" data-testid="mezz-qty">
        Beton {f2(q.slab + q.beam + q.col + q.foot + q.stair + q.rabat)} m³ · besi {f2(q.steel)} kg{q.fill > 0 ? ` · urugan ${f2(q.fill)} m³` : ''} · railing {f2(q.rail)} m. Ukuran beton dan besi ini bawaan proyek, bukan hasil hitungan struktur.
      </p>
      {!readOnly && (
        <button type="button" className={`${btnGhostSm} self-start !text-red-600`} data-testid="mezz-del" onClick={() => { onSite(dropMezz(site, m.id)); onGone(); }}>
          <Trash2 /> Hapus
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- denah

type M2 = MezzSide | 'ROT' | 'body' | 'stair';
/** Denah: klik tepi/labelnya untuk memilih; yang terpilih bisa digeser, ditarik sisinya, diputar, dan tangganya diseret. */
export function MezzCanvas({ site, floor, selected, pick, aim, toWorld, k, disabled, readOnly, onSelect, onPlace, onSite }: { site: RabSiteModel; floor: number; selected: string | null; pick: MezzPick | null; aim: { x: number; y: number } | null; toWorld: (x: number, y: number) => { x: number; y: number }; k: number; disabled?: boolean; readOnly?: boolean; onSelect: (id: string) => void; onPlace: (p: { x: number; y: number }) => void; onSite: (s: RabSiteModel) => void }) {
  const [live, setLive] = React.useState<{ m: M2; g: [number, number]; from: RabMezz; cur: RabMezz } | null>(null);
  const ref = React.useRef(live);
  const [hover, setHover] = React.useState<{ x: number; y: number } | null>(null);
  const put = (l: typeof live) => {
    ref.current = l;
    setLive(l);
  };
  useWindowDrag(
    !!live,
    (e) => {
      const l = ref.current;
      if (!l) return;
      const w = toWorld(e.clientX, e.clientY);
      const [m, free] = [l.from, e.shiftKey];
      let cur: RabMezz;
      if (l.m === 'ROT') {
        const a = (Math.atan2(w.y - m.y, w.x - m.x) * 180) / Math.PI + 90;
        const s = free ? 1 : 15;
        cur = { ...m, rot: ((Math.round(a / s) * s) % 360 + 360) % 360 || undefined };
      } else if (l.m === 'body') cur = moveMezz(site, m, m.x + w.x - l.g[0], m.y + w.y - l.g[1], free);
      else if (l.m === 'stair') cur = dragStair(m, w.x, w.y, stairGrab(m, ...l.g), free);
      else {
        const o = outward(m, l.m);
        cur = sizeMezz(site, m, l.m, (w.x - l.g[0]) * o[0] + (w.y - l.g[1]) * o[1], free);
      }
      put({ ...l, cur });
    },
    () => {
      const l = ref.current;
      put(null);
      if (l && !same(l.cur, l.from)) onSite(saveMezz(site, l.cur));
    },
    () => put(null),
  );
  const at = aim ?? (pick ? hover : null);
  const ghost = React.useMemo(() => (at ? newMezz(site, floor, at, pick ?? 'MEZZ', 'ghost') : null), [site, floor, at, pick]);
  const start = (m: RabMezz, h: M2) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (m.id !== selected) return onSelect(m.id);
    if (readOnly) return;
    const w = toWorld(e.clientX, e.clientY);
    put({ m: h, g: [w.x, w.y], from: m, cur: m });
  };
  const R = 0.09 * k;
  const pts = (l: Pt[]) => l.map((c) => c.join(',')).join(' ');
  const steps = (m: RabMezz) => {
    const g = mezzStair(m);
    return g ? [...g.steps.map((s) => s.poly), ...(g.land ? [g.land] : [])].map((p) => p.map((c) => mezzWorld(m, c[0], c[1]))) : [];
  };
  return (
    <g data-testid="mezz-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {mezzOf(site, floor).map((m0) => {
        const on = m0.id === selected;
        const m = on && live?.from.id === m0.id ? live.cur : m0;
        const C = mezzCorners(m);
        if (!on)
          return (
            <g key={m0.id} className="cursor-pointer" data-testid="mezz-hit" onPointerDown={start(m0, 'body')}>
              <polygon points={pts(C)} fill="none" stroke="transparent" strokeWidth={0.22 * k} pointerEvents="stroke" />
              {steps(m).map((p, i) => <polygon key={i} points={pts(p)} fill="transparent" />)}
              <circle cx={mezzWorld(m, 0, -m.l / 4)[0]} cy={mezzWorld(m, 0, -m.l / 4)[1]} r={0.3 * k} fill="transparent" />
            </g>
          );
        const warn = live ? [] : mezzWarnings(site, m);
        const ink = warn.length ? BAD : INK;
        const low = Math.max(...C.map((c) => c[1]));
        const [t, r] = [mezzWorld(m, 0, -m.l / 2), mezzWorld(m, 0, -m.l / 2 - 0.42 * k)];
        const sm = stairMid(m);
        return (
          <g key={m0.id} data-testid="mezz-sel" data-bad={warn.length ? 1 : 0}>
            <polygon points={pts(C)} fill={INK} fillOpacity={live ? 0.22 : 0.1} stroke={ink} strokeWidth={0.025 * k} className="cursor-move" data-testid="mezz-body" onPointerDown={start(m0, 'body')} />
            {steps(m).map((p, i) => <polygon key={i} points={pts(p)} fill={INK} fillOpacity={live?.m === 'stair' ? 0.4 : 0.22} stroke={ink} strokeWidth={0.012 * k} className="cursor-move" onPointerDown={start(m0, 'stair')} />)}
            <text x={m.x} y={low - 0.16 * k} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" fill={ink} stroke="#fff" strokeWidth={0.035 * k} paintOrder="stroke" pointerEvents="none" data-testid="mezz-label">
              {live?.m === 'ROT' ? `${m.rot || 0}°` : `${sizeText(m)}${warn.length ? ` · ${warn.length} peringatan` : ''}`}
            </text>
            {!readOnly && !disabled && (
              <>
                <line x1={t[0]} y1={t[1]} x2={r[0]} y2={r[1]} stroke={INK} strokeWidth={0.015 * k} pointerEvents="none" />
                <circle cx={r[0]} cy={r[1]} r={R} fill={live?.m === 'ROT' ? '#facc15' : '#ede9fe'} stroke={INK} strokeWidth={0.03 * k} className="cursor-grab" data-testid="mezz-rot" aria-label="Putar" onPointerDown={start(m0, 'ROT')} />
                {SIDES.map((s) => {
                  const p = mid(m, s);
                  return <circle key={s} cx={p[0]} cy={p[1]} r={R} fill={live?.m === s ? '#facc15' : '#fff'} stroke={INK} strokeWidth={0.03 * k} className="cursor-pointer" data-testid={`mezz-grip-${s}`} aria-label={`Tarik sisi ${SIDE_NAME[s]}`} onPointerDown={start(m0, s)} />;
                })}
                {sm && <rect x={sm[0] - R} y={sm[1] - R} width={2 * R} height={2 * R} rx={R / 3} fill={live?.m === 'stair' ? '#facc15' : '#fff'} stroke={INK} strokeWidth={0.03 * k} className="cursor-move" data-testid="mezz-grip-stair" aria-label="Geser tangga" onPointerDown={start(m0, 'stair')} />}
              </>
            )}
          </g>
        );
      })}
      {ghost && (
        <g pointerEvents="none" data-testid="mezz-ghost">
          <polygon points={pts(mezzCorners(ghost))} fill={INK} fillOpacity={0.18} stroke={INK} strokeWidth={0.02 * k} strokeDasharray={`${0.1 * k} ${0.06 * k}`} />
          {steps(ghost).map((p, i) => <polygon key={i} points={pts(p)} fill={INK} fillOpacity={0.25} />)}
        </g>
      )}
      {pick && !readOnly && (
        <rect
          x={-500}
          y={-500}
          width={1000}
          height={1000}
          fill="transparent"
          className="cursor-copy"
          data-testid="mezz-place"
          onPointerMove={(e) => setHover(toWorld(e.clientX, e.clientY))}
          onPointerLeave={() => setHover(null)}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            onPlace(toWorld(e.clientX, e.clientY));
            setHover(null);
          }}
        />
      )}
    </g>
  );
}

// ---------------------------------------------------------------- 3D & potongan

type V3 = [number, number, number];
/** Jarak di sepanjang garis P + t·v yang paling dekat dengan sinar kursor. */
function onAxis(r: { o: V3; d: V3 }, P: V3, v: V3): number | null {
  const L = Math.hypot(...r.d) || 1;
  const d = r.d.map((x) => x / L);
  const w = [P[0] - r.o[0], P[1] - r.o[1], P[2] - r.o[2]];
  const b = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
  if (1 - b * b < 0.02) return null;
  return (b * (d[0] * w[0] + d[1] * w[1] + d[2] * w[2]) - (v[0] * w[0] + v[1] * w[1] + v[2] * w[2])) / (1 - b * b);
}

export const Mezz3D = React.forwardRef<WallShapeHandle, { site: RabSiteModel; id: string; mobile?: boolean; onSite: (s: RabSiteModel) => void; requestDraw: () => void }>(function Mezz3D({ site, id, mobile, onSite, requestDraw }, ref) {
  type M = MezzSide | 'H' | 'body' | 'stair';
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [live, setLive] = React.useState<{ m: M; g: number[]; from: RabMezz; cur: RabMezz } | null>(null);
  const liveRef = React.useRef(live);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, id]);
  const svgRef = React.useRef<SVGSVGElement>(null);
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, []);
  const put = (l: typeof live) => {
    liveRef.current = l;
    setLive(l);
  };
  const m0 = mezzById(site, id);
  const z0 = React.useMemo(() => (m0 ? mezzBase(site, m0) : 0), [site, m0]);
  /** Titik/nilai yang diseret, dibandingkan dengan nilai saat mulai. */
  const read = (e: { clientX: number; clientY: number }, h: M, m: RabMezz): number[] | null => {
    if (!cam) return null;
    const r = cam.ray(e.clientX, e.clientY);
    const z = z0 + m.h;
    if (h === 'H') {
      const t = onAxis(r, [m.x, m.y, z], [0, 0, 1]);
      return t == null ? null : [t];
    }
    if (h !== 'body' && h !== 'stair') {
      const o = outward(m, h);
      const t = onAxis(r, [m.x, m.y, z], [o[0], o[1], 0]);
      return t == null ? null : [t];
    }
    const c = h === 'stair' ? (stairMid(m) ?? [m.x, m.y]) : [m.x, m.y];
    const zh = h === 'stair' ? z0 + m.h / 2 : z;
    if (cam.flat) {
      // Potongan: hanya bisa digeser searah gambar.
      const x = onAxis(r, [c[0], c[1], zh], [1, 0, 0]);
      const y = onAxis(r, [c[0], c[1], zh], [0, 1, 0]);
      return x == null && y == null ? null : [c[0] + (x ?? 0), c[1] + (y ?? 0)];
    }
    if (Math.abs(r.d[2]) < 1e-6) return null;
    const t = (zh - r.o[2]) / r.d[2];
    return t > 0 && t < 300 ? [r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t] : null;
  };
  useWindowDrag(
    !!live,
    (e) => {
      const l = liveRef.current;
      const v = l && read(e, l.m, l.from);
      if (!l || !v) return;
      const [m, free] = [l.from, e.shiftKey];
      const d = v.map((x, i) => x - l.g[i]);
      put({ ...l, cur: l.m === 'H' ? liftMezz(m, m.h + d[0], free) : l.m === 'body' ? moveMezz(site, m, m.x + d[0], m.y + d[1], free) : l.m === 'stair' ? dragStair(m, v[0], v[1], stairGrab(m, l.g[0], l.g[1]), free) : sizeMezz(site, m, l.m, d[0], free) });
    },
    () => {
      const l = liveRef.current;
      put(null);
      if (l && !same(l.cur, l.from)) onSite(saveMezz(site, l.cur));
    },
    () => put(null),
  );
  if (!m0) return null;
  const m = live?.cur ?? m0;
  const C = mezzCorners(m);
  const px = (p: Pt, h: number) => cam?.project(p[0], p[1], h) ?? null;
  const T = C.map((c) => px(c, z0 + m.h));
  const B = C.map((c) => px(c, z0));
  const ok = T.every(Boolean) && B.every(Boolean);
  const warn = live ? [] : mezzWarnings(site, m);
  const ink = warn.length ? BAD : INK;
  const R = mobile ? 13 : 9;
  const start = (e: React.PointerEvent, h: M) => {
    if (e.button !== 0) return;
    const g = read(e, h, m0);
    if (!g) return;
    e.stopPropagation();
    e.preventDefault();
    put({ m: h, g, from: m0, cur: m0 });
  };
  const path = (l: ([number, number] | null)[]) => l.map((p) => p!.join(',')).join(' ');
  const none = { touchAction: 'none' as const };
  const grip = (h: M, p: [number, number] | null, label: string, fill = '#fff') => p && <rect key={h} x={p[0] - R * 0.8} y={p[1] - R * 0.8} width={R * 1.6} height={R * 1.6} rx={h === 'H' ? R : 3} fill={live?.m === h ? '#facc15' : fill} stroke={ink} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid={`mezz3d-${h}`} aria-label={label} onPointerDown={(e) => start(e, h)} />;
  const hull = (ok ? [...T, ...B] : []) as [number, number][];
  const [hx, hy] = [hull.map((p) => p[0]), hull.map((p) => p[1])];
  const box = { x0: Math.min(...hx), x1: Math.max(...hx), y0: Math.min(...hy), y1: Math.max(...hy) };
  const c0 = px([m.x, m.y], z0 + m.h);
  const sm = stairMid(m);
  const g = mezzStair(m);
  const foot = g && sm ? px(sm, z0 + m.h / 2) : null;
  const flat = !!cam?.flat;
  return (
    <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-10 h-full w-full" data-testid="mezz3d" data-bad={warn.length ? 1 : 0}>
      {ok && c0 && (
        <>
          {[0, 1, 2, 3].map((i) => <line key={i} x1={T[i]![0]} y1={T[i]![1]} x2={B[i]![0]} y2={B[i]![1]} stroke={ink} strokeWidth={1.5} strokeDasharray="5 4" />)}
          <polygon points={path(B)} fill="none" stroke={ink} strokeWidth={1.5} strokeDasharray="5 4" />
          {flat ? (
            <rect x={box.x0} y={box.y0} width={Math.max(1, box.x1 - box.x0)} height={Math.max(8, box.y1 - box.y0)} fill={INK} fillOpacity={0.1} stroke={ink} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid="mezz3d-body" aria-label="Geser" onPointerDown={(e) => start(e, 'body')} />
          ) : (
            <polygon points={path(T)} fill={INK} fillOpacity={0.18} stroke={ink} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid="mezz3d-body" aria-label="Geser" onPointerDown={(e) => start(e, 'body')} />
          )}
          {live && g && [...g.steps.map((s) => ({ p: s.poly, z: s.z })), ...(g.land ? [{ p: g.land, z: m.h }] : [])].map((s, i) => {
            const p = s.p.map((c) => px(mezzWorld(m, c[0], c[1]), z0 + s.z));
            return p.every(Boolean) ? <polygon key={i} points={path(p)} fill={INK} fillOpacity={0.25} stroke={ink} /> : null;
          })}
          {SIDES.map((s) => {
            // Di potongan hanya sisi yang searah gambar yang bisa ditarik.
            const o = outward(m, s);
            const a = px([m.x + o[0] * 0.5, m.y + o[1] * 0.5], z0 + m.h);
            if (flat && a && Math.hypot(a[0] - c0[0], a[1] - c0[1]) < 4) return null;
            return grip(s, px(mid(m, s), z0 + (flat ? m.h / 2 : m.h)), `Tarik sisi ${SIDE_NAME[s]}`);
          })}
          {foot && grip('stair', foot, 'Geser tangga', '#ede9fe')}
          {grip('H', c0, 'Naik turunkan lantai', '#ddd6fe')}
          <text x={(box.x0 + box.x1) / 2} y={box.y0 - R * 1.6} textAnchor="middle" fontSize={mobile ? 13 : 12} fontWeight={700} fill={ink} stroke="#fff" strokeWidth={3} paintOrder="stroke" data-testid="mezz3d-label">
            {sizeText(m)}
            {warn.length ? ` · ${warn.length} peringatan` : ''}
          </text>
        </>
      )}
    </svg>
  );
});
