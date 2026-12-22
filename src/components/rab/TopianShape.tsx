'use client';
/**
 * Update 22 Des malam: bentuk topian diedit seperti Dinding Ruangan. Klik topian = pilih bukaannya; seret dots = ubah
 * bentuk; seret tanda + di tengah sisi (atau X + klik sisi) = tambah dots; X + klik dots = hapus.
 */
import React from 'react';
import type { RabSiteModel, RabTopian } from '@/types/rab';
import type { PlacedOpening, Rect } from '@/lib/rab/rabPlan';
import type { Pt } from '@/lib/rab/rabGeom';
import { topianGeom, topianLocal, topianShapeError, topianToBox, topianWorld, withTopianPts, type TopianGeom } from '@/lib/rab/rabTopian';
import { ColorField } from './RoomPaintSection';
import { DraftNumber } from './RabUi';

const f2 = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cm = (m: number) => Math.round(m * 1000) / 10;
const locals = (g: TopianGeom): Pt[] => g.dots.map((p) => topianLocal(g, p));
const inserted = <T,>(list: T[], i: number, v: T) => [...list.slice(0, i + 1), v, ...list.slice(i + 1)];

/** Snap titik lokal: muka dinding → sejajar dots lain → kelipatan 5 cm (Shift = bebas). */
function snapLocal(p: Pt, others: Pt[], free: boolean): { p: Pt; hint: string } {
  const near = (v: number, c: number[]) => c.filter((x) => Math.abs(x - v) < 0.05).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
  const t = near(p[0], [0, ...others.map((q) => q[0])]);
  const k = near(p[1], [0, ...others.map((q) => q[1])]);
  const grid = (v: number) => (free ? Math.round(v * 100) / 100 : Math.round(v / 0.05) * 0.05);
  const q: Pt = [free ? grid(p[0]) : (t ?? grid(p[0])), Math.max(0, k === 0 || !free ? (k ?? grid(p[1])) : grid(p[1]))];
  return { p: q, hint: q[1] === 0 ? 'Menempel dinding' : !free && (t != null || k != null) ? 'Sejajar' : '' };
}

type Live = { key: string; i: number; pts: Pt[]; radii: number[]; hint: string; moved: boolean; grab: Pt };

export function TopianCanvas({
  site,
  ops,
  pos,
  keyOf,
  selected,
  dot,
  toWorld,
  k,
  disabled,
  readOnly,
  xHeld,
  onSelect,
  onDot,
  onPut,
  onError,
}: {
  site: RabSiteModel;
  ops: PlacedOpening[];
  pos: Map<string, Rect>;
  keyOf: (o: PlacedOpening) => string;
  selected: string | null;
  dot: number | null;
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  k: number;
  disabled?: boolean;
  readOnly?: boolean;
  xHeld: () => boolean;
  onSelect: (o: PlacedOpening) => void;
  onDot: (i: number | null) => void;
  onPut: (o: PlacedOpening, t: RabTopian) => void;
  onError: (msg: string) => void;
}) {
  const [live, setLive] = React.useState<Live | null>(null);
  const ref = React.useRef<Live | null>(null);
  const put = (l: Live | null) => {
    ref.current = l;
    setLive(l);
  };
  const save = (o: PlacedOpening, pts: Pt[], radii: number[]) => {
    const err = topianShapeError(pts);
    onError(err ?? '');
    if (!err) onPut(o, withTopianPts(o.topian!, pts, radii));
    return !err;
  };
  return (
    <g data-testid="topian-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {ops.map((o) => {
        const g = topianGeom(site, o, pos);
        if (!g) return null;
        const key = keyOf(o);
        const on = selected === key;
        const mine = live?.key === key ? live : null;
        const base = locals(g);
        const shape = mine ? mine.pts.map((q) => topianWorld(g, q)) : g.pts;
        const at = (e: React.PointerEvent): Pt => {
          const p = toWorld(e.clientX, e.clientY);
          return topianLocal(g, [p.x, p.y]);
        };
        const move = (e: React.PointerEvent) => {
          const l = ref.current;
          if (!l) return;
          const p = at(e);
          if (!l.moved && Math.hypot(p[0] - l.grab[0], p[1] - l.grab[1]) < 0.03 * k) return;
          const s = snapLocal(p, l.pts.filter((_, i) => i !== l.i), e.shiftKey);
          put({ ...l, moved: true, hint: topianShapeError(l.pts.map((q, i) => (i === l.i ? s.p : q))) ? 'Bentuk tidak sah' : s.hint, pts: l.pts.map((q, i) => (i === l.i ? s.p : q)) });
        };
        const end = () => {
          const l = ref.current;
          if (!l) return;
          put(null);
          const fresh = l.pts.length > base.length;
          if ((l.moved || fresh) && save(o, l.pts, l.radii)) onDot(l.i);
        };
        const drag = { onPointerMove: move, onPointerUp: end, onPointerCancel: () => put(null) };
        const begin = (e: React.PointerEvent, i: number, pts: Pt[], radii: number[]) => {
          try {
            (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
          } catch {
            /* sentuhan tiruan tidak bisa ditangkap */
          }
          put({ key, i, pts, radii, hint: '', moved: false, grab: at(e) });
        };
        const mids = base.map((a, i): Pt => [(a[0] + base[(i + 1) % base.length][0]) / 2, (a[1] + base[(i + 1) % base.length][1]) / 2]);
        return (
          <g key={key}>
            <polygon
              points={shape.map((q) => q.join(',')).join(' ')}
              fill={on ? '#7c3aed' : 'transparent'}
              fillOpacity={on ? 0.14 : 0}
              stroke={on ? '#7c3aed' : 'none'}
              strokeWidth={0.03}
              className="cursor-pointer"
              data-testid="topian-hit"
              aria-label={`Topian ${o.type.code}`}
              onPointerDown={(e) => {
                if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
                e.stopPropagation();
                if (!on) onSelect(o);
                else onDot(null);
              }}
            />
            {on &&
              !readOnly &&
              base.map((a, i) => {
                const [A, B] = [topianWorld(g, a), topianWorld(g, base[(i + 1) % base.length])];
                const M = topianWorld(g, mids[i]);
                const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
                const mineNew = !!mine && mine.pts.length > base.length;
                return (
                  <g key={i} opacity={mine ? 0 : 1}>
                    <line
                      x1={A[0]}
                      y1={A[1]}
                      x2={B[0]}
                      y2={B[1]}
                      stroke="transparent"
                      strokeWidth={0.14 * k}
                      className="cursor-pointer"
                      data-testid="topian-edge"
                      onPointerDown={(e) => {
                        if (e.button !== 0 || !xHeld()) return;
                        e.stopPropagation();
                        const p = at(e);
                        const b = base[(i + 1) % base.length];
                        const t = Math.max(0.05, Math.min(0.95, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L || 1)));
                        if (save(o, inserted(base, i, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]), inserted(g.dr, i, 0))) onDot(i + 1);
                      }}
                    />
                    {(L > 0.55 * k || mineNew) && (
                      <>
                        <circle
                          cx={M[0]}
                          cy={M[1]}
                          r={0.09 * k}
                          fill="#2563eb"
                          stroke="#fff"
                          strokeWidth={0.02 * k}
                          className="cursor-copy"
                          data-testid="topian-plus"
                          aria-label={`Tambah dots di sisi ${i + 1} topian`}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            begin(e, i + 1, inserted(base, i, mids[i]), inserted(g.dr, i, 0));
                          }}
                          {...drag}
                        />
                        <text x={M[0]} y={M[1]} fontSize={0.15 * k} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#fff" pointerEvents="none">
                          +
                        </text>
                      </>
                    )}
                  </g>
                );
              })}
            {on &&
              !readOnly &&
              base.map((_, i) => {
                // Dots baru yang sedang diseret belum ada di bentuk tersimpan: dots sesudahnya bergeser satu nomor.
                const j = mine && mine.pts.length > base.length && i >= mine.i ? i + 1 : i;
                const q = topianWorld(g, mine ? mine.pts[j] : base[i]);
                return (
                  <g key={i}>
                    <circle
                      cx={q[0]}
                      cy={q[1]}
                      r={0.13 * k}
                      fill={dot === i ? '#facc15' : '#fff'}
                      stroke="#7c3aed"
                      strokeWidth={0.035 * k}
                      className="cursor-crosshair"
                      data-testid="topian-dot"
                      aria-label={`Dots ${i + 1} topian ${o.type.code}`}
                      onContextMenu={(e) => xHeld() && e.preventDefault()}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (xHeld()) {
                          e.preventDefault();
                          if (save(o, base.filter((_, n) => n !== i), g.dr.filter((_, n) => n !== i))) onDot(null);
                          return;
                        }
                        if (e.button !== 0) return;
                        onDot(i);
                        begin(e, i, base, g.dr);
                      }}
                      {...drag}
                    />
                    <text x={q[0]} y={q[1]} fontSize={0.13 * k} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#5b21b6" pointerEvents="none">
                      {i + 1}
                    </text>
                  </g>
                );
              })}
            {mine &&
              (() => {
                const q = topianWorld(g, mine.pts[mine.i]);
                return (
                  <g pointerEvents="none">
                    <circle cx={q[0]} cy={q[1]} r={0.13 * k} fill="#facc15" stroke="#7c3aed" strokeWidth={0.035 * k} />
                    <text x={q[0]} y={q[1] - 0.24 * k} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" fill="#5b21b6" data-testid="topian-hint">
                      {f2(mine.pts[mine.i][1])} m keluar{mine.hint ? ` · ${mine.hint}` : ''}
                    </text>
                  </g>
                );
              })()}
          </g>
        );
      })}
    </g>
  );
}

/** Bagian inspektor: dots terpilih, tambah/hapus, kembali ke persegi, dan cat atas/bawah/tepi. */
export function TopianShapeControls({ site, op, pos, value, dot, readOnly, onDot, onChange, onError }: { site: RabSiteModel; op: PlacedOpening; pos: Map<string, Rect>; value: RabTopian; dot: number | null; readOnly?: boolean; onDot: (i: number | null) => void; onChange: (t: RabTopian) => void; onError: (msg: string) => void }) {
  const g = topianGeom(site, op, pos);
  if (!g) return null;
  const pts = locals(g);
  const i = dot != null && dot < pts.length ? dot : null;
  const save = (p: Pt[], r: number[], sel: number | null) => {
    const err = topianShapeError(p);
    onError(err ?? '');
    if (err) return;
    onChange(withTopianPts(value, p, r));
    onDot(sel);
  };
  const btn = 'min-h-[32px] rounded-control border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
  const inp = 'h-8 w-16 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold';
  const setPaint = (p: Partial<NonNullable<RabTopian['paint']>>) => {
    const paint = { ...value.paint, ...p };
    (Object.keys(paint) as (keyof typeof paint)[]).forEach((key) => !paint[key] && delete paint[key]);
    const next = { ...value, paint };
    if (!Object.keys(paint).length) delete (next as RabTopian).paint;
    onChange(next);
  };
  const next = i != null ? (i + 1) % pts.length : 0;
  return (
    <div className="flex w-full flex-col gap-2" data-testid="topian-shape">
      <div className="flex flex-col gap-1.5 rounded-control bg-slate-50 p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-slate-700">Bentuk topian</span>
          <span className="text-slate-500" data-testid="topian-shape-info">
            {pts.length} dots · {f2(g.area)} m²
          </span>
          {g.custom && (
            <button type="button" className={btn} disabled={readOnly} onClick={() => { onChange(topianToBox(value)); onDot(null); }} data-testid="topian-box">
              Kembali ke persegi
            </button>
          )}
        </div>
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Pilih dots topian">
            {pts.map((_, n) => (
              <button key={n} type="button" aria-pressed={i === n} onClick={() => onDot(i === n ? null : n)} className={`h-8 w-8 rounded-full border text-xs font-bold ${i === n ? 'border-primary bg-primary/20 text-slate-900' : 'border-slate-200 bg-white text-slate-600'}`} data-testid={`topian-pick-${n}`} aria-label={`Dots ${n + 1}`}>
                {n + 1}
              </button>
            ))}
          </div>
        )}
        {i != null && !readOnly ? (
          <div className="flex flex-wrap items-center gap-1.5" data-testid="topian-dot-edit">
            <label className="inline-flex items-center gap-1 text-slate-600">
              Dari tengah
              <DraftNumber value={cm(pts[i][0])} decimals={1} allowNegative onCommit={(v) => save(pts.map((q, n) => (n === i ? [v / 100, q[1]] : q)), g.dr, i)} className={inp} aria-label="Jarak dots dari tengah bukaan (cm)" data-testid="topian-dot-t" />
            </label>
            <label className="inline-flex items-center gap-1 text-slate-600">
              Keluar
              <DraftNumber value={cm(pts[i][1])} decimals={1} onCommit={(v) => save(pts.map((q, n) => (n === i ? [q[0], v / 100] : q)), g.dr, i)} className={inp} aria-label="Jarak dots dari muka dinding (cm)" data-testid="topian-dot-k" />
            </label>
            {g.custom && (
              <label className="inline-flex items-center gap-1 text-slate-600">
                Radius
                <DraftNumber value={cm(g.dr[i])} decimals={1} onCommit={(v) => save(pts, g.dr.map((r, n) => (n === i ? Math.max(0, v / 100) : r)), i)} className={inp} aria-label="Radius dots topian (cm)" data-testid="topian-dot-r" />
              </label>
            )}
            <span className="text-slate-500">cm</span>
            <button type="button" className={btn} onClick={() => save(inserted(pts, i, [(pts[i][0] + pts[next][0]) / 2, (pts[i][1] + pts[next][1]) / 2]), inserted(g.dr, i, 0), i + 1)} data-testid="topian-dot-add">
              Tambah dots
            </button>
            <button type="button" className={`${btn} text-red-600`} disabled={pts.length <= 3} onClick={() => save(pts.filter((_, n) => n !== i), g.dr.filter((_, n) => n !== i), null)} data-testid="topian-dot-del">
              Hapus dots
            </button>
          </div>
        ) : (
          !readOnly && <span className="text-[0.6875rem] text-slate-500">Seret dots di denah untuk mengubah bentuk, seret tanda + untuk menambah dots, atau pilih nomor dots di atas.</span>
        )}
      </div>
      <div className="flex flex-col gap-1.5" data-testid="topian-paint">
        <span className="font-semibold text-slate-700">Cat topian</span>
        <div className="grid grid-cols-1 gap-1.5">
          {([['top', 'Sisi atas'], ['bottom', 'Sisi bawah'], ['side', 'Tepi']] as const).map(([key, label]) => (
            <div key={key} className="flex items-center gap-2">
              <span className="w-20 shrink-0 text-slate-600">{label}</span>
              <ColorField label={`topian ${label.toLowerCase()}`} value={value.paint?.[key]} placeholder="tidak dicat" disabled={readOnly} onChange={(h) => setPaint({ [key]: h })} testId={`topian-paint-${key}`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
