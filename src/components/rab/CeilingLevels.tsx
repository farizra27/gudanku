'use client';
/** Update 22 Des malam #2 (Batch 2): plafon bertingkat & dual tone di Edit Ruangan › Lantai & Plafon — denah kecil + 3D dari bawah. */
import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Plus, Trash2 } from 'lucide-react';
import type { RabCeilLevel, RabCeilLevelKind, RabRoom, RabSiteModel } from '@/types/rab';
import { drawFloor, drawWallT, floorKey, roomPolyOf } from '@/lib/rab/rabPlan';
import { centroidOf, sideFromTo, type Pt } from '@/lib/rab/rabGeom';
import { buildModel3, type Item3, type P3 } from '@/lib/rab/rab3d';
import { CEIL_KIND_LABEL, ceilZones, defaultPts, levelPts, levelW, MAX_CEIL_LEVELS, newCeilLevel } from '@/lib/rab/rabCeilLevels';
import { lampRel } from '@/lib/rab/rabLamp';
import { ceilingCm } from '@/lib/rab/rabUniversal';
import { PAINT_CEIL } from '@/lib/rab/rabPaint';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { ColorField } from './RoomPaintSection';
import { DraftNumber } from './RabUi';
import { renderPrim } from './PlanFullscreenEditor';

const Mini3D = dynamic(() => import('./Mini3D').then((m) => m.Mini3D), { ssr: false, loading: () => <div className="grid h-64 place-items-center text-xs text-slate-500">Memuat 3D…</div> });

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const seg = (on: boolean) => `min-h-[32px] flex-1 rounded-full px-3 text-xs font-bold ${on ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`;
const KINDS = Object.keys(CEIL_KIND_LABEL) as RabCeilLevelKind[];
/** Warna bantu di denah untuk level yang belum diberi warna cat. */
const TINT = ['#ffffff', '#ede9fe', '#ddd6fe'];
const area = (p: Pt[]) => Math.abs(p.reduce((s, q, i) => s + q[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * q[1], 0) / 2);

export function CeilingLevels({ site, room: r, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const [view, setView] = useState<'2D' | '3D'>('2D');
  const [sel, setSel] = useState<string | null>(null);
  const [dot, setDot] = useState<number | null>(null);
  const [live, setLiveRaw] = useState<Pt[] | null>(null);
  const drag = React.useRef<{ i: number; pts: Pt[]; moved: boolean } | null>(null);
  const svg = React.useRef<SVGSVGElement>(null);
  const floor = floorKey(r);
  const dr = useMemo(() => drawFloor(site, floor, { stairLabel: null }), [site, floor]);
  const rc = dr.pos.get(r.id);
  const poly = useMemo(() => (rc ? roomPolyOf(r, rc) : []), [r, rc]);
  const levels = r.ceil_levels || [];
  const cur = levels.find((l) => l.id === sel) ?? levels[levels.length - 1] ?? null;
  const clear = ceilingCm(site, r);
  const model = useMemo(() => (view === '3D' ? buildModel3(site) : null), [view, site]);

  const setRoom = (p: Partial<RabRoom>) => onSite({ ...site, rooms: site.rooms.map((x) => (x.id === r.id ? { ...x, ...p } : x)) });
  const setLevels = (list: RabCeilLevel[]) => setRoom({ ceil_levels: list.length ? list : undefined });
  /** LED strip di tepi level yang dihapus ikut hilang. */
  const delLevel = (id: string) => {
    const [ls, leds] = [levels.filter((x) => x.id !== id), (r.leds || []).filter((x) => x.level !== id)];
    setRoom({ ceil_levels: ls.length ? ls : undefined, ...(r.leds ? { leds: leds.length ? leds : undefined } : {}) });
  };
  const put = (id: string, p: Partial<RabCeilLevel>) =>
    setLevels(
      levels.map((l) => {
        if (l.id !== id) return l;
        const next = { ...l, ...p };
        (Object.keys(next) as (keyof RabCeilLevel)[]).forEach((k) => next[k] === undefined && delete next[k]);
        return next;
      }),
    );
  const putPts = (l: RabCeilLevel, pts: Pt[]) => put(l.id, { pts: lampRel(pts, poly) });

  // Denah yang sedang diseret digambar dari salinan ruangan, disimpan saat dilepas.
  const shown = live && cur ? { ...r, ceil_levels: levels.map((l) => (l.id === cur.id ? { ...l, pts: lampRel(live, poly) } : l)) } : r;
  const zones = poly.length ? ceilZones(site, shown, poly) : [];
  const dots = cur?.kind === 'FREE' && !readOnly ? (live ?? levelPts(cur, poly)) : [];

  // HP: gestur gulir halaman tidak boleh merebut seretan dots.
  React.useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const stop = (e: TouchEvent) => (e.target as Element)?.getAttribute?.('data-dot') && e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, [view]);

  const items = useMemo<Item3[]>(() => {
    if (!model || !poly.length) return [];
    const z = model.base.get(floor) ?? 0;
    const h = model.height.get(floor) ?? 3;
    const t = drawWallT(site);
    return [
      ...model.items.filter((i) => i.roomId === r.id && (i.kind === 'CEIL' || (i.kind === 'FLOOR' && i.floor === floor))),
      ...model.items.filter((i) => i.kind === 'LAMP' && i.lamp?.startsWith(`${r.id}|`)),
      ...r.sides.flatMap((s, i): Item3[] => {
        const [a, b] = sideFromTo(poly.length, i);
        return s === 'TERBUKA' || !poly[a] || !poly[b] ? [] : [{ kind: 'WALL', floor, color: '#94a3b8', ghost: true, solid: { type: 'box', p0: poly[a], p1: poly[b], t, z0: z, z1: z + h } }];
      }),
    ];
  }, [model, poly, site, r, floor]);

  if (!rc || poly.length < 3) return null;
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = 0.35;
  const vb = { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
  const px = Math.max(vb.w / 340, vb.h / 256);
  const world = (e: React.PointerEvent): Pt | null => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  /** Snap: sejajar dots tetangga → tepi ruangan → kelipatan 5 cm dari pojok ruangan. */
  const snap = (p: Pt, i: number, pts: Pt[]): Pt => {
    const nb = [pts[(i + pts.length - 1) % pts.length], pts[(i + 1) % pts.length]];
    const ax = (v: number, k: 0 | 1, o: number, end: number) => {
      const c = [...nb.map((q) => q[k]), o, end].filter((q) => Math.abs(q - v) < 0.08).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
      return Math.max(o, Math.min(end, c ?? o + Math.round((v - o) / 0.05) * 0.05));
    };
    return [ax(p[0], 0, x0, x1), ax(p[1], 1, y0, y1)];
  };
  const setLive = (pts: Pt[] | null) => setLiveRaw(pts);
  const mid = centroidOf(poly);
  const z0 = model?.base.get(floor) ?? 0;
  const h0 = model?.height.get(floor) ?? 3;
  const R = Math.max(vb.w, vb.h, h0);
  const cam = { from: [mid[0] + R * 0.35, mid[1] + R * 0.85, z0 + h0 * 0.1] as P3, to: [mid[0], mid[1], z0 + h0 * 0.8] as P3 };
  const sides = roomSideLabels(r, site);
  const dropText = (d: number) => (Math.abs(d) < 0.0005 ? '0 cm' : `${d > 0 ? '−' : '+'}${(Math.round(Math.abs(d) * 1000) / 10).toLocaleString('id-ID')} cm`);

  return (
    <div className="flex flex-col gap-2 border-t border-slate-200 pt-2" data-testid="ceil-levels">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-slate-900">
          Plafon bertingkat <span className="font-medium text-slate-500">· {['rata', 'dual level', 'triple level'][levels.length] ?? `${levels.length + 1} level`}</span>
        </p>
        <div className="flex w-32 rounded-full bg-slate-200/70 p-0.5" role="tablist" aria-label="Tampilan plafon">
          {(['2D', '3D'] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={view === m} className={seg(view === m)} onClick={() => setView(m)} data-testid={`ceil-view-${m}`}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-control border border-slate-200 bg-white">
        {view === '3D' ? (
          <Mini3D items={items} view={cam} viewKey={`ceil|${r.id}|${r.length}|${r.width}`} className="h-64 w-full" />
        ) : (
          <svg ref={svg} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="block h-64 w-full touch-pan-y select-none" data-testid="ceil-plan">
            {zones.map((z, i) => (
              <g key={z.level?.id ?? 'base'} onClick={() => z.level && setSel(z.level.id)} className={z.level ? 'cursor-pointer' : undefined} data-testid="ceil-zone">
                {z.pieces.map((p, k) => (
                  <polygon key={k} points={p.map((q) => q.join(',')).join(' ')} fill={z.color || (z.drop == null ? '#f1f5f9' : TINT[i] ?? TINT[2])} stroke={z.color || (z.drop == null ? '#f1f5f9' : TINT[i] ?? TINT[2])} strokeWidth={0.4 * px} />
                ))}
              </g>
            ))}
            <g opacity={0.6} pointerEvents="none">
              {dr.prims.filter((p) => p.layer === 'DINDING' || p.layer === 'PINTU' || p.layer === 'JENDELA' || p.layer === 'LISTRIK' || (p.layer === 'PLAFON' && !live)).map((p, i) => renderPrim(p, i))}
            </g>
            {zones.map((z) => {
              const big = [...z.pieces].sort((a, b) => area(b) - area(a))[0];
              if (!z.level || !big || z.drop == null) return null;
              const c = centroidOf(big);
              return (
                <text key={z.level.id} x={c[0]} y={c[1]} dy="0.35em" fontSize={12 * px} fontWeight={700} textAnchor="middle" fill={z.level.id === cur?.id ? '#5b21b6' : '#475569'} stroke="#fff" strokeWidth={3 * px} paintOrder="stroke" pointerEvents="none">
                  {dropText(z.drop)}
                </text>
              );
            })}
            {dots.length > 2 && cur && (
              <g>
                <polygon points={dots.map((q) => q.join(',')).join(' ')} fill="none" stroke="#7c3aed" strokeWidth={1.5 * px} pointerEvents="none" />
                {!live &&
                  dots.map((a, i) => {
                    const b = dots[(i + 1) % dots.length];
                    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 45 * px) return null;
                    const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
                    return (
                      <g key={`p${i}`} className="cursor-copy" onClick={() => { putPts(cur, [...dots.slice(0, i + 1), m, ...dots.slice(i + 1)]); setDot(i + 1); }} data-testid="ceil-dot-add">
                        <circle cx={m[0]} cy={m[1]} r={13 * px} fill="transparent" />
                        <circle cx={m[0]} cy={m[1]} r={6 * px} fill="#fff" stroke="#7c3aed" strokeWidth={1.2 * px} />
                        <path d={`M${m[0] - 3 * px} ${m[1]}h${6 * px}M${m[0]} ${m[1] - 3 * px}v${6 * px}`} stroke="#7c3aed" strokeWidth={1.4 * px} />
                      </g>
                    );
                  })}
                {dots.map((q, i) => (
                  <g key={i}>
                    <circle cx={q[0]} cy={q[1]} r={7 * px} fill={dot === i ? '#7c3aed' : '#fff'} stroke="#7c3aed" strokeWidth={2 * px} pointerEvents="none" />
                    <circle
                      cx={q[0]}
                      cy={q[1]}
                      r={18 * px}
                      fill="transparent"
                      className="cursor-move"
                      data-dot={i}
                      data-testid="ceil-dot"
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {
                          /* sentuhan tiruan tidak bisa ditangkap */
                        }
                        setDot(i);
                        drag.current = { i, pts: dots, moved: false };
                      }}
                      onPointerMove={(e) => {
                        const d = drag.current;
                        const p = d && world(e);
                        if (!d || !p) return;
                        const s = snap(p, d.i, d.pts);
                        if (!d.moved && Math.hypot(p[0] - d.pts[d.i][0], p[1] - d.pts[d.i][1]) < 4 * px) return;
                        d.moved = true;
                        d.pts = d.pts.map((v, k) => (k === d.i ? s : v));
                        setLive(d.pts);
                      }}
                      onPointerUp={() => {
                        const d = drag.current;
                        drag.current = null;
                        setLive(null);
                        if (d?.moved) putPts(cur, d.pts);
                      }}
                      onPointerCancel={() => {
                        drag.current = null;
                        setLive(null);
                      }}
                    />
                  </g>
                ))}
              </g>
            )}
          </svg>
        )}
      </div>
      {clear <= 0 && levels.length > 0 && <p className="rounded-control bg-amber-50 px-2 py-1.5 text-xs font-medium text-amber-900">Ceiling Clearance 0 cm: hanya level tambahan yang digambar, sisanya dak dan balok terlihat.</p>}
      {(levels.length > 0 || clear > 0) && (
        <div className={lbl}>
          Warna level dasar
          <ColorField label="Warna level dasar" value={r.ceil_color} placeholder={`Putih (${PAINT_CEIL.toUpperCase()})`} disabled={readOnly} onChange={(c) => setRoom({ ceil_color: c })} testId="ceil-color" />
        </div>
      )}
      {levels.map((l, i) => (
        <div key={l.id} className={`flex flex-col gap-2 rounded-control p-2 ${cur?.id === l.id ? 'bg-violet-50 ring-1 ring-violet-300' : 'bg-slate-50'}`} onClick={() => cur?.id !== l.id && setSel(l.id)} data-testid="ceil-level">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-800">Level {i + 2}</p>
            {!readOnly && (
              <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-red-600 hover:bg-red-50" aria-label={`Hapus level ${i + 2}`} onClick={(e) => { e.stopPropagation(); delLevel(l.id); }} data-testid="ceil-level-del">
                <Trash2 size={16} />
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className={lbl}>
              Bentuk
              <select
                className={field}
                disabled={readOnly}
                value={l.kind}
                onChange={(e) => {
                  const kind = e.target.value as RabCeilLevelKind;
                  setDot(null);
                  put(l.id, { kind, side: kind === 'SIDE' ? (l.side ?? 0) : undefined, pts: kind === 'FREE' ? (l.pts ?? defaultPts(poly)) : undefined, w: kind === 'FREE' ? undefined : (l.w ?? levelW(l)) });
                }}
                data-testid="ceil-kind"
              >
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {CEIL_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl} title="Dari level dasar. Minus = naik, paling tinggi sampai bawah balok.">
              Turun (cm)
              <DraftNumber value={l.drop_cm} decimals={1} allowNegative disabled={readOnly} onCommit={(v) => put(l.id, { drop_cm: Math.max(-clear, Math.min(200, v)) })} className={field} aria-label={`Turun level ${i + 2} (cm)`} data-testid="ceil-drop" />
            </label>
            {l.kind !== 'FREE' && (
              <label className={lbl}>
                {l.kind === 'ISLAND' ? 'Jarak dari dinding (cm)' : 'Lebar (cm)'}
                <DraftNumber value={Math.round(levelW(l) * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && put(l.id, { w: Math.max(0.05, v / 100) })} className={field} aria-label={`Lebar level ${i + 2} (cm)`} data-testid="ceil-w" />
              </label>
            )}
            {l.kind === 'SIDE' && (
              <label className={lbl}>
                Sisi
                <select className={field} disabled={readOnly} value={l.side ?? 0} onChange={(e) => put(l.id, { side: Number(e.target.value) })} data-testid="ceil-side">
                  {r.sides.map((_, k) => (
                    <option key={k} value={k}>
                      {sides[k] ?? `Sisi ${k + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {l.kind === 'FREE' && cur?.id === l.id && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              Seret dots di denah, ketuk + untuk menambah.
              {!readOnly && dot != null && dots.length > 3 && dot < dots.length && (
                <button type="button" className="min-h-[32px] rounded-full border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-50" onClick={() => { putPts(l, dots.filter((_, k) => k !== dot)); setDot(null); }} data-testid="ceil-dot-del">
                  Hapus dots
                </button>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 gap-2">
            <div className={lbl}>
              Warna bidang datar
              <ColorField label={`Warna level ${i + 2}`} value={l.color} placeholder="Ikut level dasar" disabled={readOnly} onChange={(c) => put(l.id, { color: c })} testId="ceil-level-color" />
            </div>
            <div className={lbl}>
              Warna sisi tegak
              <ColorField label={`Warna sisi tegak level ${i + 2}`} value={l.side_color} placeholder="Ikut bidang datar" disabled={readOnly} onChange={(c) => put(l.id, { side_color: c })} testId="ceil-side-color" />
            </div>
          </div>
        </div>
      ))}
      {!readOnly && levels.length < MAX_CEIL_LEVELS && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tambah level plafon">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              onClick={() => {
                const l = newCeilLevel(k, poly, levels[levels.length - 1]);
                setSel(l.id);
                setDot(null);
                setLevels([...levels, l]);
              }}
              data-testid={`ceil-add-${k}`}
            >
              <Plus className="h-3.5 w-3.5" /> {CEIL_KIND_LABEL[k]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
