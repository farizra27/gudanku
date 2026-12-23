'use client';
/** Pipa otomatis di denah: seret sisi pipa (semua jenis) tegak lurus arahnya, dan seret ball valve menyusuri / pindah dinding seperti saklar. */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import type { Rect } from '@/lib/rab/rabPlan';
import type { Pt } from '@/lib/rab/rabGeom';
import { netColor, pipeNetOf, type NetFit, type NetKind, type NetPath } from '@/lib/rab/rabPipeNet';
import { patchValve, type PipeCut } from '@/lib/rab/rabPipeShift';
import { runKey, runViews, shiftBlock, snapShift, snapValve, towerDrop, tryAddCut, tryMove, trySlideCut, tryValve, type RunView, type ValveDrop } from '@/lib/rab/rabPipeDrag';
import { rabUid } from '@/lib/rab/rabStore';

/** Simbol ball valve (dua segitiga) di titik `p`, searah `u`. */
const valvePath = ([x, y]: Pt, [ux, uy]: Pt) => {
  const q = (a: number, b: number) => `${x + ux * a - uy * b} ${y + uy * a + ux * b}`;
  return `M${q(-0.08, -0.05)}L${q(0.08, 0.05)}L${q(0.08, -0.05)}L${q(-0.08, 0.05)}Z`;
};

type Live =
  | { t: 'RUN'; v: RunView; grab: Pt; d: [number, number]; hint: string; bad: string | null; moved: boolean }
  | { t: 'CUT'; c: PipeCut; grab: Pt; at: number; moved: boolean }
  | { t: 'VALVE'; f: NetFit; grab: Pt; drop: ValveDrop | null; moved: boolean }
  | { t: 'TOWER'; f: NetFit; grab: Pt; at: Pt; len: number; moved: boolean };

export function PipeNetLayer({
  site,
  floor,
  ground,
  only,
  seen,
  part,
  path,
  pos,
  toWorld,
  k,
  selected,
  more = [],
  readOnly,
  disabled,
  onSelect,
  onSite,
  onError,
}: {
  site: RabSiteModel;
  floor: number;
  ground: boolean;
  only?: NetKind | null;
  /** Digambar dua kali: sisi pipa di bawah alat pemipaan, ball valve & sudut tambahan di atasnya. */
  part: 'RUNS' | 'DOTS';
  /** Filter Pemipaan mati: hanya pipa yang tidak tertanam & ball valve. */
  seen?: boolean;
  /** Jalur ujung awal ke tujuan yang disorot. */
  path?: NetPath | null;
  pos: Map<string, Rect>;
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  k: number;
  /** "R|…" / "M|…" sisi pipa, "V|kunci" ball valve. */
  selected: string | null;
  /** Sisi pipa lain yang ikut dipilih (Shift + klik). */
  more?: string[];
  readOnly?: boolean;
  disabled?: boolean;
  onSelect: (key: string, multi?: boolean) => void;
  onSite: (next: RabSiteModel) => void;
  onError: (text: string) => void;
}) {
  const [live, setLive] = React.useState<Live | null>(null);
  const ref = React.useRef<Live | null>(null);
  const put = (v: Live | null) => {
    ref.current = v;
    setLive(v);
  };
  const at = (e: React.PointerEvent): Pt => {
    const p = toWorld(e.clientX, e.clientY);
    return [p.x, p.y];
  };
  const net = pipeNetOf(site);
  const runs = React.useMemo(() => runViews(net, floor, ground, only, seen ? site : null), [net, floor, ground, only, seen, site]);
  const valves = net.fits.filter((f) => f.type === 'VALVE' && f.key && f.floor === floor && f.under === ground && (!only || f.kind === only));
  const start = (e: React.PointerEvent, v: Live, key: string, hold = false) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    onError('');
    onSelect(key, e.shiftKey);
    if (readOnly || hold || e.shiftKey) return;
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      /* sentuhan tiruan tidak bisa ditangkap */
    }
    put(v);
  };
  const move = (e: React.PointerEvent) => {
    const v = ref.current;
    if (!v) return;
    const p = at(e);
    if (!v.moved && Math.hypot(p[0] - v.grab[0], p[1] - v.grab[1]) < 0.04 * k) return;
    if (v.t === 'RUN') {
      const s = snapShift(site, net, v.v, floor, [p[0] - v.grab[0], p[1] - v.grab[1]], 0.05 * k);
      put({ ...v, moved: true, d: s.d, hint: s.hint, bad: shiftBlock(site, net, v.v.run, [s.d[0], s.d[1], 0]) });
    } else if (v.t === 'CUT') {
      const ax = v.c.ax as 0 | 1;
      put({ ...v, moved: true, at: Math.max(v.c.lo, Math.min(v.c.hi, Math.round((v.c.at[ax] + p[ax] - v.grab[ax]) * 100) / 100)) });
    } else if (v.t === 'VALVE') put({ ...v, moved: true, drop: snapValve(site, v.f.spot!, p, pos) });
    else {
      const d = towerDrop(v.f, p);
      if (d) put({ ...v, moved: true, at: [d.at[0], d.at[1]], len: d.t });
    }
  };
  const end = () => {
    const v = ref.current;
    put(null);
    if (!v?.moved) return;
    if (v.t === 'RUN') {
      if (!v.d[0] && !v.d[1]) return;
      const r = tryMove(site, v.v.run, [v.d[0], v.d[1], 0], rabUid());
      if ('error' in r) return onError(r.error);
      onSite(r.site);
      onSelect(r.key);
    } else if (v.t === 'CUT') {
      const r = trySlideCut(site, v.c.id, v.at);
      if ('error' in r) onError(r.error);
      else onSite(r.site);
    } else if (v.t === 'VALVE') {
      const w = v.drop;
      if (!w) return;
      const r = tryValve(site, v.f.key!, v.f.spot!, { room: w.room, side: w.side, off: w.off, out: w.out || undefined });
      if ('error' in r) onError(r.error);
      else onSite(r.site);
    } else onSite(patchValve(site, v.f.key!, { t: v.len }));
  };
  const on = { onPointerMove: move, onPointerUp: end, onPointerCancel: () => put(null) };
  const cursor = (c: string) => (readOnly ? 'cursor-pointer' : c);
  const text = (p: Pt, t: string, bad: boolean) => (
    <text x={p[0]} y={p[1] - 0.2 * k} fontSize={0.14 * k} fontWeight={700} textAnchor="middle" fill={bad ? '#b91c1c' : '#0369a1'} stroke="#fff" strokeWidth={0.04 * k} paintOrder="stroke" pointerEvents="none" data-testid="pipe-net-hint">
      {t}
    </text>
  );
  const preview = () => {
    if (!live?.moved) return null;
    if (live.t === 'CUT') {
      const q: Pt = live.c.ax === 0 ? [live.at, live.c.at[1]] : [live.c.at[0], live.at];
      return (
        <g pointerEvents="none">
          <circle cx={q[0]} cy={q[1]} r={0.08} fill="#facc15" stroke="#0369a1" strokeWidth={0.02 * k} />
          {text(q, `Geser ${Math.round((live.at - live.c.at[live.c.ax]) * 100)} cm`, false)}
        </g>
      );
    }
    if (live.t === 'TOWER') return (
      <g pointerEvents="none">
        <circle cx={live.at[0]} cy={live.at[1]} r={0.1} fill="#0ea5e9" fillOpacity={0.3} stroke="#0369a1" strokeWidth={0.02 * k} />
        {text(live.at, `${Math.round(live.len * 100)} cm dari tower`, false)}
      </g>
    );
    if (live.t === 'VALVE') {
      const w = live.drop;
      if (!w) return null;
      const c = w.bad ? '#b91c1c' : '#0369a1';
      return (
        <g pointerEvents="none">
          <circle cx={w.p[0]} cy={w.p[1]} r={0.14} fill={w.bad ? '#ef4444' : '#0ea5e9'} fillOpacity={0.25} stroke={c} strokeWidth={0.02 * k} />
          <path d={valvePath(w.p, [w.n[1], -w.n[0]])} fill="none" stroke={c} strokeWidth={0.02 * k} />
          <line x1={w.p[0]} y1={w.p[1]} x2={w.p[0] + w.n[0] * 0.16} y2={w.p[1] + w.n[1] * 0.16} stroke={c} strokeWidth={0.02 * k} />
          {text(w.p, w.bad ? `Terhalang ${w.bad}` : w.hint, !!w.bad)}
        </g>
      );
    }
    const { v, d, bad, hint } = live;
    const c = bad ? '#dc2626' : netColor(v.kind);
    const [a, b]: Pt[] = [v.a, v.b].map((p) => [p[0] + d[0], p[1] + d[1]]);
    const cm = Math.round(Math.hypot(d[0], d[1]) * 100);
    return (
      <g pointerEvents="none">
        {[[v.a, a], [v.b, b]].map(([p, q], i) => (
          <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke={c} strokeWidth={0.02 * k} strokeDasharray={`${0.05 * k} ${0.04 * k}`} />
        ))}
        {v.run.ax === 2 ? <circle cx={a[0]} cy={a[1]} r={0.07} fill={c} fillOpacity={0.35} stroke={c} strokeWidth={0.02 * k} /> : <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c} strokeWidth={0.035 * k} />}
        {text([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], bad ? `Terhalang ${bad}` : `${cm} cm${hint ? ` · ${hint}` : ''}`, !!bad)}
      </g>
    );
  };
  const cur = runs.find((v) => runKey(v.run) === selected);
  const near = (c: PipeCut, p: readonly number[]) => Math.hypot(c.at[0] - p[0], c.at[1] - p[1], c.at[2] - p[2]) < 0.02;
  const dots = net.cuts.filter((c) => c.ax !== 2 && (selected === `C|${c.id}` || (cur && (near(c, cur.run.a) || near(c, cur.run.b)))));
  return (
    <g data-testid={part === 'RUNS' ? 'pipe-net-layer' : 'pipe-net-dots'} pointerEvents={disabled ? 'none' : 'auto'}>
      {part === 'RUNS' && path && !live?.moved && (
        <g pointerEvents="none" data-testid="pipe-path">
          <polyline points={path.pts.map((p) => `${p[0]},${p[1]}`).join(' ')} fill="none" stroke="#f59e0b" strokeOpacity={0.55} strokeWidth={0.09} strokeLinecap="round" strokeLinejoin="round" />
          {([[path.pts[0], '#f59e0b'], [path.pts[path.pts.length - 1], '#16a34a']] as const).map(([p, c]) => (
            <circle key={c} cx={p[0]} cy={p[1]} r={0.08} fill={c} stroke="#fff" strokeWidth={0.02} />
          ))}
        </g>
      )}
      {part === 'RUNS' && runs.map((v) => {
        const key = runKey(v.run);
        const sel = selected === key || more.includes(key);
        const common = {
          'data-testid': 'pipe-run-hit',
          'data-run': v.run.id,
          'data-ax': v.run.ax,
          'data-net': v.run.net,
          'data-moved': v.run.mv ? 1 : undefined,
          onPointerDown: (e: React.PointerEvent) => start(e, { t: 'RUN', v, grab: at(e), d: [0, 0], hint: '', bad: null, moved: false }, key, !!v.run.lock),
          ...on,
        };
        return v.run.ax === 2 ? (
          <circle key={v.run.id} cx={v.a[0]} cy={v.a[1]} r={0.085} fill="#0ea5e9" fillOpacity={sel ? 0.3 : 0} stroke="#0369a1" strokeOpacity={sel ? 1 : 0} strokeWidth={0.02 * k} pointerEvents={disabled ? 'none' : 'all'} className={cursor('cursor-move')} {...common} />
        ) : (
          <line key={v.run.id} x1={v.a[0]} y1={v.a[1]} x2={v.b[0]} y2={v.b[1]} stroke="#0ea5e9" strokeOpacity={sel ? 0.4 : 0} strokeWidth={0.1} strokeLinecap="round" pointerEvents={disabled ? 'none' : 'stroke'} className={cursor(v.run.ax === 0 ? 'cursor-ns-resize' : 'cursor-ew-resize')} {...common} />
        );
      })}
      {part === 'DOTS' && valves.map((f) => {
        const key = `V|${f.key}`;
        const sel = selected === key;
        return (
          <circle
            key={f.key}
            cx={f.at[0]}
            cy={f.at[1]}
            r={0.13}
            fill="#0ea5e9"
            fillOpacity={sel ? 0.28 : 0}
            stroke="#0369a1"
            strokeOpacity={sel ? 1 : 0}
            strokeWidth={0.02 * k}
            pointerEvents={disabled ? 'none' : 'all'}
            className={cursor('cursor-move')}
            data-testid="pipe-valve-hit"
            data-valve={f.key}
            aria-label={`Ball valve ${f.why}`}
            onPointerDown={(e) => start(e, f.spot ? { t: 'VALVE', f, grab: at(e), drop: null, moved: false } : { t: 'TOWER', f, grab: at(e), at: [f.at[0], f.at[1]], len: f.t ?? 0, moved: false }, key)}
            {...on}
          >
            <title>{`Ball valve ${f.why}`}</title>
          </circle>
        );
      })}
      {part === 'DOTS' && !readOnly && !live?.moved && cur && !cur.run.lock && cur.run.ax !== 2 && Math.hypot(cur.b[0] - cur.a[0], cur.b[1] - cur.a[1]) > 0.4 && (
        <g
          transform={`translate(${(cur.a[0] + cur.b[0]) / 2} ${(cur.a[1] + cur.b[1]) / 2})`}
          className="cursor-pointer"
          data-testid="pipe-add-cut"
          aria-label="Tambah sudut pipa"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            const ax = cur.run.ax;
            const r = tryAddCut(site, cur.run, rabUid(), (cur.a[ax as 0 | 1] + cur.b[ax as 0 | 1]) / 2);
            if ('error' in r) return onError(r.error);
            onError('');
            onSite(r.site);
            onSelect(r.key);
          }}
        >
          <circle r={0.1 * k} fill="#facc15" stroke="#854d0e" strokeWidth={0.015 * k} />
          <path d={`M${-0.05 * k} 0H${0.05 * k}M0 ${-0.05 * k}V${0.05 * k}`} stroke="#422006" strokeWidth={0.022 * k} />
        </g>
      )}
      {part === 'DOTS' && dots.map((c) => (
        <circle key={c.id} cx={c.at[0]} cy={c.at[1]} r={0.09 * k} fill={selected === `C|${c.id}` ? '#facc15' : '#fff'} stroke="#0369a1" strokeWidth={0.025 * k} className={cursor('cursor-move')} data-testid="pipe-cut" aria-label="Sudut pipa tambahan" onPointerDown={(e) => start(e, { t: 'CUT', c, grab: at(e), at: c.at[c.ax], moved: false }, `C|${c.id}`)} {...on} />
      ))}
      {preview()}
    </g>
  );
}
