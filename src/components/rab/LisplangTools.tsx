'use client';
/** Lisplang beton: kanvas denah (klik, seret badan, dots, muka luar) & panel pengaturannya. */
import React from 'react';
import { Copy, Minus, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import type { RabLispShape, RabLispStyle, RabSiteModel } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import {
  LISP_SHAPE_LABEL,
  LISP_T,
  addLispDot,
  clampLisp,
  dragLispBody,
  dragLispDot,
  lispLocal,
  lispOuter,
  lispPoly,
  lispPtsError,
  lispQty,
  lispSlices,
  lispWorld,
  setLispFloor,
  setLispPts,
  setLispSide,
  toggleLispFloor,
  withLisp,
  type LispRun,
} from '@/lib/rab/rabLisplang';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { normHex, PAINT_OUT_DEFAULT } from '@/lib/rab/rabPaint';
import { DraftNumber, btnGhostSm } from './RabUi';
import { Switch } from './DwgTopBar2';
import { PaletteItem, type ToPlan } from './PaletteDrag';

const INK = '#9a3412';
const f2 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
const cm = (m: number) => Math.round(m * 1000) / 10;
const pts2 = (p: Pt[]) => p.map((q) => q.join(',')).join(' ');

type Live = { key: string; mode: 'body' | 'face' | number; from: Pt[]; pts: Pt[]; t: number; t0: number; grab: Pt; moved: boolean };

export function LisplangCanvas({ site, runs, picking, aim, selected, dot, toWorld, k, disabled, readOnly, onSelect, onSite }: {
  site: RabSiteModel;
  runs: LispRun[];
  /** Mode pilih sisi: tepi dak yang belum berlisplang ikut tampil & bisa diklik. */
  picking: boolean;
  /** Tepi yang sedang dituju saat menyeret dari panel. */
  aim: string | null;
  selected: string | null;
  dot: number | null;
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  k: number;
  disabled?: boolean;
  readOnly?: boolean;
  onSelect: (key: string, dot: number | null) => void;
  onSite: (s: RabSiteModel) => void;
}) {
  const [live, setLive] = React.useState<Live | null>(null);
  const ref = React.useRef<Live | null>(null);
  const put = (l: Live | null) => {
    ref.current = l;
    setLive(l);
  };
  const at = (e: { clientX: number; clientY: number }): Pt => {
    const p = toWorld(e.clientX, e.clientY);
    return [p.x, p.y];
  };
  const start = (e: React.PointerEvent, g: LispRun, mode: Live['mode'], pts: Pt[] = g.pts) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    onSelect(g.key, typeof mode === 'number' ? mode : null);
    if (readOnly || !g.on) return;
    put({ key: g.key, mode, from: pts, pts, t: g.t, t0: g.t, grab: at(e), moved: pts !== g.pts });
  };
  const move = (e: PointerEvent) => {
    const l = ref.current;
    const g = l && runs.find((r) => r.key === l.key);
    if (!l || !g) return;
    const p = at(e);
    if (!l.moved && Math.hypot(p[0] - l.grab[0], p[1] - l.grab[1]) < 0.03 * k) return;
    const [q, q0] = [lispLocal(g, ...p), lispLocal(g, ...l.grab)];
    const [ds, dout] = [q[0] - q0[0], q[1] - q0[1]];
    if (l.mode === 'face') put({ ...l, moved: true, t: clampLisp('t', Math.round((l.t0 + dout) * 100) / 100) });
    else if (l.mode === 'body') put({ ...l, moved: true, pts: dragLispBody(g, l.from, ds, dout, e.shiftKey) });
    else put({ ...l, moved: true, pts: dragLispDot(g, l.from, l.mode, [l.from[l.mode][0] + ds, l.from[l.mode][1] + dout], e.shiftKey) });
  };
  const end = () => {
    const l = ref.current;
    const g = l && runs.find((r) => r.key === l.key);
    put(null);
    if (!l?.moved || !g) return;
    if (l.mode === 'face') {
      if (l.t !== g.t) onSite(setLispSide(site, g.roomId, g.side, { t: l.t }));
    } else if (!lispPtsError(l.pts)) onSite(setLispPts(site, g, l.pts));
  };
  // Tarikan didengar di window supaya tidak putus saat bentuknya digambar ulang (mouse maupun jari).
  const drag = React.useRef({ move, end });
  drag.current = { move, end };
  const dragging = !!live;
  React.useEffect(() => {
    if (!dragging) return;
    const mv = (e: PointerEvent) => drag.current.move(e);
    const up = () => drag.current.end();
    const no = () => put(null);
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', no);
    return () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', no);
    };
  }, [dragging]);
  return (
    <g data-testid="lisplang-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {runs.map((g0) => {
        const mine = live?.key === g0.key ? live : null;
        const g = mine ? withLisp(g0, { pts: mine.pts, t: mine.t }, runs) : g0;
        const on = selected === g.key;
        const [a, b] = [lispWorld(g, g.span[0], 0.05), lispWorld(g, g.span[1], 0.05)];
        if (!g.on) {
          if (!picking && aim !== g.key && !on) return null;
          const hot = aim === g.key || on;
          return (
            <g key={g.key} data-testid="lisplang-edge" data-on="0">
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={hot ? '#16a34a' : INK} strokeOpacity={hot ? 0.75 : 0.45} strokeWidth={hot ? 0.14 : 0.07} strokeDasharray={hot ? undefined : '0.18 0.12'} pointerEvents="none" />
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="transparent" strokeWidth={0.35 * Math.max(1, k)} className="cursor-pointer" aria-label={`Pasang lisplang di ${g.name}`} data-testid="lisplang-hit" data-key={g.key} onPointerDown={(e) => start(e, g0, 'body')} />
            </g>
          );
        }
        const outer = lispOuter(g);
        const dots = g.pts.map((p, i) => ({ p: lispWorld(g, p[0], p[1] + g.t / 2), i }));
        // Pegangan muka luar: di ruas terpanjang, agak ke samping supaya tidak menutupi tombol tambah dots.
        const si = g.pts.slice(1).reduce((m, p, i) => (p[0] - g.pts[i][0] > g.pts[m + 1][0] - g.pts[m][0] ? i : m), 0);
        const mix = (i: number, f: number, d: number): Pt => lispWorld(g, g.pts[i][0] + (g.pts[i + 1][0] - g.pts[i][0]) * f, g.pts[i][1] + (g.pts[i + 1][1] - g.pts[i][1]) * f + d);
        const face = mix(si, 0.3, outer + 0.16 * k);
        const lab = mix(si, 0.5, outer + 0.42 * k);
        const R = 0.11 * k;
        const wide = lispPoly({ ...g, t: g.t + (on ? 0 : 0.05) });
        return (
          <g key={g.key} data-testid="lisplang-edge" data-on="1">
            {(on || aim === g.key || picking) && <polygon points={pts2(lispPoly(g))} fill={aim === g.key ? '#16a34a' : on ? '#facc15' : INK} fillOpacity={on || aim === g.key ? 0.7 : 0.35} stroke={on ? '#b45309' : INK} strokeWidth={0.02} pointerEvents="none" />}
            <polygon points={pts2(wide)} fill="transparent" stroke="transparent" strokeWidth={0.06} className={readOnly ? 'cursor-pointer' : on ? 'cursor-move' : 'cursor-pointer'} data-testid="lisplang-hit" data-key={g.key} aria-label={`Lisplang beton ${g.name}`} onPointerDown={(e) => start(e, g0, 'body')}/>
            {on && (
              <text x={lab[0]} y={lab[1]} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill={INK} stroke="#fff" strokeWidth={0.03 * k} paintOrder="stroke" pointerEvents="none" data-testid="lisplang-label">
                {mine && typeof mine.mode === 'number' ? `${f2(g.pts[mine.mode][0])} m · keluar ${f2(g.pts[mine.mode][1] * 100)} cm` : mine?.mode === 'body' ? `keluar ${f2(Math.min(...g.pts.map((p) => p[1])) * 100)} cm` : `${f2(g.t * 100)} × ${f2(g.h * 100)} cm · ${f2(lispQty(g).mid)} m`}
              </text>
            )}
            {on && !readOnly && (
              <>
                <g opacity={mine && mine.mode !== 'face' ? 0 : 1}>
                  <rect x={face[0] - R * 0.8} y={face[1] - R * 0.8} width={R * 1.6} height={R * 1.6} rx={R * 0.35} fill="#fff" stroke="#0369a1" strokeWidth={0.035 * k} transform={`rotate(45 ${face[0]} ${face[1]})`} className="cursor-move" data-testid="lisplang-face" aria-label="Seret untuk mengubah tebal lisplang" onPointerDown={(e) => start(e, g0, 'face')}/>
                </g>
                {g0.pts.slice(1).map((p, i) => {
                  if (p[0] - g0.pts[i][0] < 0.5 * k) return null;
                  const m = mix(i, 0.5, g.t / 2);
                  return (
                    <g key={`+${i}`} opacity={mine ? 0 : 1}>
                      <circle cx={m[0]} cy={m[1]} r={R * 0.85} fill="#2563eb" stroke="#fff" strokeWidth={0.025 * k} className="cursor-copy" data-testid="lisplang-plus" aria-label={`Tambah dots di ruas ${i + 1}`} onPointerDown={(e) => start(e, g0, i + 1, addLispDot(g0.pts, i))} />
                      <path d={`M ${m[0] - R * 0.4} ${m[1]} h ${R * 0.8} M ${m[0]} ${m[1] - R * 0.4} v ${R * 0.8}`} stroke="#fff" strokeWidth={0.03 * k} pointerEvents="none" />
                    </g>
                  );
                })}
                {dots.map(({ p, i }) => (
                  <circle key={i} cx={p[0]} cy={p[1]} r={R} fill={(mine ? mine.mode : dot) === i ? '#facc15' : '#fff'} stroke="#b45309" strokeWidth={0.035 * k} className="cursor-move" data-testid="lisplang-dot" aria-label={`Dots ${i + 1} lisplang`} onPointerDown={(e) => start(e, g0, i)}/>
                ))}
              </>
            )}
          </g>
        );
      })}
    </g>
  );
}

/** Irisan melintang kecil (muka luar di kanan). */
export function LispProfile({ shape, t = LISP_T, h = 0.42, className }: { shape: RabLispShape; t?: number; h?: number; className?: string }) {
  const S = lispSlices({ shape, t, h });
  const w = Math.max(...S.flatMap((s) => [s[2], s[3]]));
  const right = S.flatMap(([z0, z1, a, b]) => [`${a},${h - z0}`, `${b},${h - z1}`]);
  const box = Math.max(h, w + 0.14) + 0.04;
  return (
    <svg viewBox={`${-0.14 - (box - w - 0.14) / 2} ${-(box - h) / 2} ${box} ${box}`} className={className} aria-hidden>
      <rect x={-0.14} y={0} width={0.14} height={Math.min(0.12, h)} fill="#cbd5e1" />
      <rect x={-0.1} y={Math.min(0.12, h)} width={0.1} height={Math.max(0, h - 0.12)} fill="#e2e8f0" />
      <polygon points={['0,' + h, ...right, '0,0'].join(' ')} fill="#fdba74" stroke={INK} strokeWidth={0.008} strokeLinejoin="round" />
    </svg>
  );
}

const SHAPES: RabLispShape[] = ['POLOS', 'BERTINGKAT', 'KLASIK'];

export function LisplangPanel({ site, floor, floorLabel, upper, onFloor, runs, sel, dot, picking, readOnly, toPlan, onAim, onDrop, onSelect, onSite, onClose }: {
  site: RabSiteModel;
  floor: number;
  floorLabel: string;
  /** Lantai dak pertama, bila lantai aktif tidak punya dak di atas lantai lain. */
  upper: number | null;
  onFloor: (f: number) => void;
  runs: LispRun[];
  sel: LispRun | null;
  dot: number | null;
  picking: boolean;
  readOnly?: boolean;
  toPlan?: ToPlan;
  onAim: (p: { x: number; y: number } | null) => void;
  onDrop: (shape: RabLispShape, p: { x: number; y: number }) => void;
  onSelect: (key: string | null, dot: number | null) => void;
  onSite: (s: RabSiteModel) => void;
  onClose: () => void;
}) {
  const F = site.lisplang?.[floor] || {};
  const room = sel ? site.rooms.find((r) => r.id === sel.roomId) : undefined;
  const cur = sel ?? runs.find((r) => r.on) ?? runs[0];
  const own = sel ? room?.lisp?.[sel.side] : undefined;
  const put = (p: RabLispStyle) => onSite(sel ? setLispSide(site, sel.roomId, sel.side, p) : setLispFloor(site, floor, p));
  const on = runs.filter((r) => r.on);
  const all = on.length > 0 && runs.every((r) => r.on || r.neighbor);
  const inp = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900 disabled:bg-slate-50';
  const lab = 'flex min-w-0 flex-col gap-0.5 font-semibold text-slate-600';
  const style = { t: sel?.t ?? F.t ?? LISP_T, h: sel?.h ?? F.h ?? cur?.h0 ?? 0.3, up: sel?.up ?? F.up ?? 0, shape: sel?.shape ?? F.shape ?? 'POLOS' };
  const color = normHex(sel ? sel.color : F.color) ?? normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT;
  const total = on.reduce((a, r) => a + lispQty(r).mid, 0);
  const saveDots = (p: Pt[], d: number | null) => {
    if (!sel || lispPtsError(p)) return;
    onSite(setLispPts(site, sel, p));
    onSelect(sel.key, d);
  };
  const D = sel && dot != null && dot < sel.pts.length ? dot : null;
  return (
    <div className="pointer-events-auto flex max-h-[52dvh] w-[min(25rem,calc(100vw-1.5rem))] flex-col gap-2 overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="lisplang-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <b className="text-sm text-slate-900">Lisplang Beton · {floorLabel}</b>
          <div className="truncate text-slate-500" data-testid="lisplang-info">
            {sel ? `${sel.name} · sisi ${(room && roomSideLabels(room, site)[sel.side]) || sel.side + 1}` : runs.length ? `${on.length} dari ${runs.length} sisi · ${f2(total)} m` : 'Tidak ada tepi dak yang tampak luar.'}
          </div>
        </div>
        <button type="button" aria-label="Tutup panel lisplang" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} data-testid="lisplang-close">
          <X className="h-4 w-4" />
        </button>
      </div>
      {!runs.length && upper != null && (
        <div className="flex flex-wrap items-center gap-2 rounded-control border border-amber-200 bg-amber-50 px-2 py-1.5 text-amber-900">
          Lisplang menempel di tepi dak, mulai dari lantai di atas lantai dasar.
          <button type="button" className={btnGhostSm} onClick={() => onFloor(upper)} data-testid="lisplang-goto">
            Buka lantai {upper}
          </button>
        </div>
      )}
      {!!runs.length && !readOnly && !sel && <Switch on={all} label="Pasang di semua tepi luar dak lantai ini" onChange={(v) => onSite(toggleLispFloor(site, floor, v))} testId="lisplang-all" />}
      {!!runs.length && (!sel || sel.on) && (
        <>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Bentuk lisplang">
            {SHAPES.map((s) => (
              <PaletteItem
                key={s}
                toPlan={toPlan}
                disabled={readOnly}
                testId={`lisplang-shape-${s}`}
                title={sel ? `Pakai bentuk ${LISP_SHAPE_LABEL[s]}` : `Klik: pakai di lantai ini. Seret ke tepi dak: pasang di satu sisi.`}
                className={`flex flex-col items-center gap-1 rounded-control border px-1 py-1.5 font-semibold ${style.shape === s ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
                size={{ w: 0.6, l: 0.2 }}
                onTap={() => put({ shape: s === 'POLOS' && !F.shape ? undefined : s })}
                onAim={onAim}
                onDrop={(p) => onDrop(s, p)}
              >
                <LispProfile shape={s} className="h-11 w-11" />
                {LISP_SHAPE_LABEL[s]}
              </PaletteItem>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-2">
            <label className={lab}>
              Tebal (cm)
              <DraftNumber value={cm(style.t)} decimals={1} disabled={readOnly} onCommit={(v) => put({ t: v > 0 ? clampLisp('t', v / 100) : undefined })} className={inp} aria-label="Tebal lisplang (cm)" data-testid="lisplang-t" />
            </label>
            <label className={lab}>
              Tinggi (cm)
              <DraftNumber value={cm(style.h)} decimals={1} disabled={readOnly} onCommit={(v) => put({ h: v > 0 ? clampLisp('h', v / 100) : undefined })} className={inp} aria-label="Tinggi lisplang (cm)" data-testid="lisplang-h" />
            </label>
            <label className={lab} title="Tepi atas lisplang dari muka atas dak. Minus = turun.">
              Dari dak (cm)
              <DraftNumber value={cm(style.up)} decimals={1} allowNegative disabled={readOnly} onCommit={(v) => put({ up: v || own?.up != null || F.up ? clampLisp('up', v / 100) : undefined })} className={inp} aria-label="Tepi atas lisplang dari muka atas dak (cm)" data-testid="lisplang-up" />
            </label>
            <label className={lab}>
              Warna
              <input type="color" value={color} disabled={readOnly} onChange={(e) => put({ color: e.target.value })} className="h-8 w-full cursor-pointer rounded-control border border-slate-200 bg-white p-0.5" aria-label="Warna cat lisplang" data-testid="lisplang-color" />
            </label>
          </div>
        </>
      )}
      {sel && sel.on && !readOnly && (
        <div className="flex flex-wrap items-end gap-1.5" data-testid="lisplang-dots">
          {D != null ? (
            <>
              <b className="self-center text-slate-700">Dots {D + 1}</b>
              <label className={`${lab} w-20`}>
                Posisi (m)
                <DraftNumber value={Math.round(sel.pts[D][0] * 100) / 100} decimals={2} allowNegative onCommit={(v) => saveDots(dragLispDot(sel, sel.pts, D, [v, sel.pts[D][1]], true), D)} className={inp} aria-label="Posisi dots dari awal sisi (m)" data-testid="lisplang-dot-s" />
              </label>
              <label className={`${lab} w-20`}>
                Keluar (cm)
                <DraftNumber value={cm(sel.pts[D][1])} decimals={1} onCommit={(v) => saveDots(dragLispDot(sel, sel.pts, D, [sel.pts[D][0], v / 100], true), D)} className={inp} aria-label="Jarak dots keluar dari muka dak (cm)" data-testid="lisplang-dot-o" />
              </label>
              <button type="button" className={btnGhostSm} disabled={sel.pts.length <= 2} onClick={() => saveDots(sel.pts.filter((_, i) => i !== D), null)} data-testid="lisplang-dot-del">
                <Minus /> Hapus dots
              </button>
            </>
          ) : (
            <span className="text-slate-500">Seret badan untuk maju-mundur, dots untuk membentuk, tanda biru untuk menambah dots, dan wajik untuk tebal.</span>
          )}
        </div>
      )}
      {sel && !readOnly && (
        <div className="flex flex-wrap gap-1.5">
          {!sel.on ? (
            <button type="button" className={btnGhostSm} onClick={() => onSite(setLispSide(site, sel.roomId, sel.side, { on: true }))} data-testid="lisplang-side-on">
              <Plus /> Pasang di sisi ini
            </button>
          ) : (
            <>
              <button type="button" className={btnGhostSm} title="Tebal, tinggi, bentuk & warna sisi ini dipakai semua lisplang lantai ini" data-testid="lisplang-apply" onClick={() => {
                const keep = site.rooms.map((r) => (r.lisp && (r.floor ?? 1) === floor ? { ...r, lisp: Object.fromEntries(Object.entries(r.lisp).map(([i, v]) => [i, { ...(v?.on != null ? { on: v.on } : {}), ...(v?.pts ? { pts: v.pts } : {}) }]).filter(([, v]) => Object.keys(v as object).length)) } : r));
                onSite(setLispFloor({ ...site, rooms: keep }, floor, { t: sel.t, h: own?.h ?? F.h, up: sel.up || undefined, shape: sel.shape, color: sel.color }));
              }}>
                <Copy /> Pakai untuk semua sisi
              </button>
              {own && (own.pts || own.t != null || own.h != null || own.up != null || own.shape || own.color) && (
                <button type="button" className={btnGhostSm} onClick={() => onSite(setLispSide(site, sel.roomId, sel.side, { pts: undefined, t: undefined, h: undefined, up: undefined, shape: undefined, color: undefined }))} data-testid="lisplang-reset">
                  <RotateCcw /> Ikut lantai
                </button>
              )}
              <button type="button" className={`${btnGhostSm} text-red-700`} onClick={() => { onSite(setLispSide(site, sel.roomId, sel.side, { on: F.on && !sel.neighbor ? false : undefined, pts: undefined })); onSelect(null, null); }} data-testid="lisplang-side-off">
                <Trash2 /> Hapus di sisi ini
              </button>
            </>
          )}
        </div>
      )}
      {picking && !sel && !!runs.length && !readOnly && <span className="text-slate-500">Klik tepi dak bergaris putus untuk memasang di satu sisi, atau seret salah satu bentuk ke tepinya. Klik lisplang untuk mengubahnya.</span>}
    </div>
  );
}
