'use client';
/**
 * 26 Des: Potong Garis (Cut di Figma / Knife di CorelDraw). Tarik garis melewati ruangan, atau klik sisi tanah; pratinjau tiap
 * potongan tampil dan bisa disimpan atau dibuang sebelum diterapkan.
 */
import React from 'react';
import { Scissors, X } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { bboxOf, centroidOf, pointInPoly, type Pt } from '@/lib/rab/rabGeom';
import { floorKey, floorsOf, layoutSite, roomPolyOf } from '@/lib/rab/rabPlan';
import { applyCut, cutPreview, type CutPiece, type Cutter } from '@/lib/rab/rabCut';
import { insetPlot, insetSide, nearestPlotSide, plotsOn } from '@/lib/rab/rabPlot';
import { autoMergeSides } from '@/lib/rab/rabWallCycle';
import { DraftNumber, Toggle, btnGhostSm, btnPrimary, btnSecondary } from './RabUi';

type XY = { x: number; y: number };
type Side = 0 | 1 | -1;
/** Garis bebas, satu sisi tanah, atau seluruh batas tanah. */
type Src = { k: 'FREE'; a: Pt; b: Pt } | { k: 'SIDE'; id: string; i: number } | { k: 'PLOT'; id: string };

const m2 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const m = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface CutTool {
  src: Src | null;
  setSrc: (s: Src | null) => void;
  cutter: Cutter | null;
  pieces: CutPiece[];
  drop: Set<string>;
  toggle: (key: string) => void;
  /** Sisi yang dibuang seluruhnya (0 = semua disimpan). */
  side: Side;
  setSide: (s: Side) => void;
  gap: number;
  setGap: (cm: number) => void;
  all: boolean;
  setAll: (v: boolean) => void;
  floors: number[];
  /** Jarak terlalu besar untuk bidang tanahnya. */
  tooFar: boolean;
  run: () => { site: RabSiteModel; ids: string[]; lost: number; dropped: number } | null;
}

export function useCutTool(site: RabSiteModel, floor: number, active: boolean): CutTool {
  const [src, setSrc0] = React.useState<Src | null>(null);
  const [side, setSide0] = React.useState<Side>(0);
  const [flip, setFlip] = React.useState<Set<string>>(new Set());
  const [gap, setGap] = React.useState(0);
  const [all, setAll] = React.useState(false);
  React.useEffect(() => {
    if (!active) {
      setSrc0(null);
      setFlip(new Set());
    }
  }, [active]);
  React.useEffect(() => setFlip(new Set()), [floor, gap]);
  const setSide = (s: Side) => {
    setSide0(s);
    setFlip(new Set());
  };
  const setSrc = React.useCallback((s: Src | null) => {
    setSrc0(s);
    setSide0(s && s.k !== 'FREE' ? -1 : 0);
    setFlip(new Set());
  }, []);
  const cutter = React.useMemo((): Cutter | null => {
    if (!src || !active) return null;
    if (src.k === 'FREE') return { kind: 'LINE', a: src.a, b: src.b };
    const p = site.plots?.find((q) => q.id === src.id);
    if (!p) return null;
    if (src.k === 'PLOT') {
      const poly = insetPlot(p.pts, gap / 100);
      return poly && { kind: 'PLOT', poly };
    }
    if (src.i >= p.pts.length) return null;
    const [a, b] = insetSide(p.pts, src.i, gap / 100);
    // Arah garis diatur supaya sisi 1 selalu bagian dalam tanah.
    const [q] = insetSide(p.pts, src.i, gap / 100 + 0.05);
    return (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) < 0 ? { kind: 'LINE', a, b } : { kind: 'LINE', a: b, b: a };
  }, [src, active, site.plots, gap]);
  const pieces = React.useMemo(() => (cutter ? cutPreview(site, floor, cutter) : []), [cutter, site, floor]);
  const drop = new Set(pieces.filter((q) => (q.side === side) !== flip.has(q.key)).map((q) => q.key));
  const floors = floorsOf(site);
  return {
    src,
    setSrc,
    cutter,
    pieces,
    drop,
    toggle: (key) => setFlip((s) => new Set(s.has(key) ? [...s].filter((q) => q !== key) : [...s, key])),
    side,
    setSide,
    gap,
    setGap,
    all,
    setAll,
    floors,
    tooFar: !!src && src.k === 'PLOT' && !cutter,
    run: () => {
      if (!cutter) return null;
      const pos = layoutSite(site);
      let s: RabSiteModel = { ...site, rooms: site.rooms.map((r) => (pos.has(r.id) ? { ...r, x: pos.get(r.id)!.x, y: pos.get(r.id)!.y } : r)) };
      const ids: string[] = [];
      let [lost, dropped] = [0, 0];
      for (const f of all ? floors : [floor]) {
        const list = f === floor ? pieces : cutPreview(s, f, cutter);
        if (!list.length) continue;
        const gone = f === floor ? drop : new Set(side ? list.filter((q) => q.side === side).map((q) => q.key) : []);
        const r = applyCut(s, f, cutter, gone);
        s = r.site;
        ids.push(...r.ids);
        lost += r.lostOpenings;
        dropped += gone.size;
      }
      if (!ids.length && !dropped) return null;
      return { site: autoMergeSides(s, ids), ids, lost, dropped };
    },
  };
}

export function CutLayer({ site, floor, cut, toWorld, k, angle }: { site: RabSiteModel; floor: number; cut: CutTool; toWorld: (cx: number, cy: number) => XY; k: number; angle: number }) {
  const [from, setFrom] = React.useState<Pt | null>(null);
  const [to, setTo] = React.useState<Pt | null>(null);
  const [hot, setHot] = React.useState<{ id: string; i: number; a: Pt; b: Pt } | null>(null);
  const press = React.useRef<{ id: number; x: number; y: number; first: boolean } | null>(null);
  const plots = plotsOn(site, floor);
  const polys = React.useMemo(() => {
    const pos = layoutSite(site);
    return site.rooms.flatMap((r) => {
      const rc = floorKey(r) === floor && !r.view_hidden ? pos.get(r.id) : undefined;
      return rc ? [roomPolyOf(r, rc)] : [];
    });
  }, [site, floor]);

  const cancel = React.useCallback(() => {
    press.current = null;
    setFrom(null);
    setTo(null);
  }, []);
  // Jari kedua = zoom / geser denah.
  React.useEffect(() => {
    const down = (e: PointerEvent) => {
      if (press.current && e.pointerId !== press.current.id) cancel();
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [cancel]);

  /** Titik garis: sudut → tepi ruangan / sisi tanah → 5 cm. Shift = kelipatan 15° dari titik awal. */
  const snap = (cx: number, cy: number, shift: boolean): Pt => {
    const w = toWorld(cx, cy);
    const p: Pt = [w.x, w.y];
    if (shift && from) {
      const L = Math.hypot(p[0] - from[0], p[1] - from[1]);
      const a = (Math.round((Math.atan2(p[1] - from[1], p[0] - from[0]) * 12) / Math.PI) * Math.PI) / 12;
      return [from[0] + Math.cos(a) * L, from[1] + Math.sin(a) * L];
    }
    const all = [...polys, ...plots.map((q) => q.pts)];
    let best: Pt | null = null;
    let bd = 0.2;
    for (const q of all.flat()) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < bd) [bd, best] = [d, q];
    }
    if (best) return best;
    const e = nearestPlotSide(all.map((pts, i) => ({ id: String(i), name: '', pts })), p, 0.15);
    return e ? e.q : [Math.round(p[0] * 20) / 20, Math.round(p[1] * 20) / 20];
  };
  const done = (a: Pt, b: Pt) => {
    cancel();
    setHot(null);
    cut.setSrc({ k: 'FREE', a, b });
  };
  const c = cut.cutter;
  const line = c?.kind === 'LINE' ? c : null;
  const ext = line && (() => {
    const L = Math.hypot(line.b[0] - line.a[0], line.b[1] - line.a[1]) || 1;
    const u = [((line.b[0] - line.a[0]) / L) * 60, ((line.b[1] - line.a[1]) / L) * 60];
    return [line.a[0] - u[0], line.a[1] - u[1], line.b[0] + u[0], line.b[1] + u[1]];
  })();
  const label = (x: number, y: number, a: string, b: string, fill: string) => (
    <g transform={`rotate(${-angle} ${x} ${y})`} textAnchor="middle" fill={fill} stroke="#fff" strokeWidth={0.06 * k} paintOrder="stroke" fontWeight={700} pointerEvents="none">
      <text x={x} y={y} fontSize={0.2 * k}>{a}</text>
      <text x={x} y={y + 0.25 * k} fontSize={0.17 * k}>{b}</text>
    </g>
  );
  const len = from && to ? Math.hypot(to[0] - from[0], to[1] - from[1]) : 0;
  return (
    <g data-testid="cut-layer">
      <rect
        x={-1000}
        y={-1000}
        width={2000}
        height={2000}
        fill="transparent"
        className={cut.src ? '' : 'cursor-crosshair'}
        data-testid="cut-catch"
        onPointerDown={(e) => {
          if (e.button !== 0 || e.ctrlKey || e.metaKey || cut.src) return;
          e.stopPropagation();
          e.currentTarget.setPointerCapture?.(e.pointerId);
          press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, first: !from };
          const p = snap(e.clientX, e.clientY, e.shiftKey);
          if (!from) setFrom(p);
          setTo(p);
        }}
        onPointerMove={(e) => {
          if (cut.src) return;
          if (press.current ? e.pointerId !== press.current.id : e.pointerType !== 'mouse') return;
          if (press.current) e.stopPropagation();
          setTo(snap(e.clientX, e.clientY, e.shiftKey));
          if (!from) {
            const w = toWorld(e.clientX, e.clientY);
            const h = nearestPlotSide(plots, [w.x, w.y], 0.3);
            setHot(h && { id: h.plot.id, i: h.i, a: h.a, b: h.b });
          } else if (hot) setHot(null);
        }}
        onPointerUp={(e) => {
          const pr = press.current;
          if (!pr || e.pointerId !== pr.id || !from) return;
          e.stopPropagation();
          press.current = null;
          const still = Math.hypot(e.clientX - pr.x, e.clientY - pr.y) < 6;
          const p = snap(e.clientX, e.clientY, e.shiftKey);
          if (still && pr.first) {
            // Klik di sisi tanah = pakai sisi itu; klik di tempat lain = titik pertama, lalu klik titik kedua.
            const w = toWorld(e.clientX, e.clientY);
            const h = nearestPlotSide(plots, [w.x, w.y], 0.3);
            if (h) {
              cancel();
              setHot(null);
              cut.setSrc({ k: 'SIDE', id: h.plot.id, i: h.i });
            }
            return;
          }
          if (Math.hypot(p[0] - from[0], p[1] - from[1]) < 0.1) return cancel();
          done(from, p);
        }}
        onPointerCancel={cancel}
      />
      {hot && <line x1={hot.a[0]} y1={hot.a[1]} x2={hot.b[0]} y2={hot.b[1]} stroke="#2563eb" strokeWidth={0.12 * k} strokeOpacity={0.55} strokeLinecap="round" pointerEvents="none" data-testid="cut-hot-side" />}
      {!cut.src && to && !from && <circle cx={to[0]} cy={to[1]} r={0.07 * k} fill="#fff" stroke="#dc2626" strokeWidth={0.03 * k} pointerEvents="none" />}
      {!cut.src && from && to && (
        <g pointerEvents="none">
          <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke="#dc2626" strokeWidth={0.04 * k} strokeDasharray={`${0.16 * k} ${0.08 * k}`} />
          {[from, to].map((p, i) => (
            <circle key={i} cx={p[0]} cy={p[1]} r={0.07 * k} fill="#fff" stroke="#dc2626" strokeWidth={0.03 * k} />
          ))}
          {len > 0.3 && label((from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - 0.2 * k, `${m.format(len)} m`, '', '#dc2626')}
        </g>
      )}
      {cut.pieces.map((q) => {
        const off = cut.drop.has(q.key);
        const col = off ? '#dc2626' : '#2563eb';
        const b = bboxOf(q.poly);
        const c0 = centroidOf(q.poly);
        const at: Pt = pointInPoly(q.poly, c0[0], c0[1]) ? c0 : [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
        const big = q.area > 0.8 && Math.min(b.x1 - b.x0, b.y1 - b.y0) > 0.7;
        return (
          <g key={q.key} className="cursor-pointer" role="checkbox" aria-checked={!off} aria-label={`${q.name}, ${m2.format(q.area)} m², ${off ? 'dibuang' : 'disimpan'}`} onPointerDown={(e) => {
              if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
              e.stopPropagation();
              cut.toggle(q.key);
            }} data-testid="cut-piece" data-key={q.key} data-drop={off} data-area={q.area}>
            <polygon points={q.poly.map((p) => p.join(',')).join(' ')} fill={col} fillOpacity={off ? 0.3 : 0.12} stroke={col} strokeWidth={0.035 * k} strokeDasharray={off ? `${0.12 * k} ${0.07 * k}` : undefined} />
            {big && label(at[0], at[1] + (off ? 0 : 0.75 * k), off ? 'Dibuang' : 'Disimpan', `${m2.format(Math.round(q.area * 100) / 100)} m²`, col)}
          </g>
        );
      })}
      {ext && <line x1={ext[0]} y1={ext[1]} x2={ext[2]} y2={ext[3]} stroke="#dc2626" strokeOpacity={0.5} strokeWidth={0.02 * k} strokeDasharray={`${0.1 * k} ${0.1 * k}`} pointerEvents="none" />}
      {line && <line x1={line.a[0]} y1={line.a[1]} x2={line.b[0]} y2={line.b[1]} stroke="#dc2626" strokeWidth={0.05 * k} pointerEvents="none" data-testid="cut-line" />}
      {c?.kind === 'PLOT' && <polygon points={c.poly.map((p) => p.join(',')).join(' ')} fill="none" stroke="#dc2626" strokeWidth={0.05 * k} pointerEvents="none" />}
    </g>
  );
}

const seg = (on: boolean) => `min-h-[36px] flex-1 whitespace-nowrap rounded-control px-2.5 text-xs font-semibold ${on ? 'bg-[#141414] text-[#fff]' : 'text-slate-700 hover:bg-slate-100'}`;

/** Panel mengambang di atas kanvas selama Potong Garis aktif. */
export function CutBar({ cut, mobile, hasPlot, onApply, onClose }: { cut: CutTool; mobile: boolean; hasPlot: boolean; onApply: () => void; onClose: () => void }) {
  const rooms = new Set(cut.pieces.map((q) => q.roomId)).size;
  const land = cut.src && cut.src.k !== 'FREE';
  const goal = cut.pieces.length > 0 && cut.drop.size < cut.pieces.length;
  return (
    <div className={`absolute z-[37] flex flex-col gap-2 rounded-card border border-slate-300 bg-white p-3 text-xs text-slate-800 shadow-lg ${mobile ? 'inset-x-3 bottom-3' : 'left-3 top-3 w-[24rem]'}`} role="dialog" aria-label="Potong Garis" data-testid="cut-bar">
      <div className="flex items-start gap-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-primary/20 text-slate-900"><Scissors className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold text-slate-900">Potong Garis</div>
          <p className="text-slate-600" data-testid="cut-hint">
            {!cut.src
              ? `Tarik garis melewati ruangan${hasPlot ? ', atau klik salah satu sisi tanah' : ''}.${mobile ? '' : ' Tahan Shift untuk sudut kelipatan 15°.'}`
              : cut.tooFar
                ? 'Jarak ini terlalu besar untuk bidang tanahnya.'
                : !cut.pieces.length
                  ? 'Tidak ada ruangan yang dilewati garis di lantai ini.'
                  : `${rooms} ruangan terbagi menjadi ${cut.pieces.length} bagian. Klik bagian untuk menyimpan atau membuangnya.`}
          </p>
        </div>
        <button type="button" aria-label="Tutup Potong Garis" title="Tutup" className="grid h-8 w-8 shrink-0 place-items-center rounded-control text-slate-500 hover:bg-slate-100" onClick={onClose} data-testid="cut-close"><X className="h-4 w-4" /></button>
      </div>
      {cut.src && (
        <>
          <div className="flex gap-0.5 rounded-control border border-slate-200 p-0.5" role="radiogroup" aria-label="Bagian yang dibuang">
            <button type="button" role="radio" aria-checked={cut.side === 0} className={seg(cut.side === 0)} onClick={() => cut.setSide(0)} data-testid="cut-keep-all">Simpan semua</button>
            <button type="button" role="radio" aria-checked={cut.side === -1} className={seg(cut.side === -1)} onClick={() => cut.setSide(-1)} data-testid="cut-drop-out">{land ? 'Buang di luar tanah' : 'Buang sisi 1'}</button>
            {(!land || cut.src.k === 'SIDE') && <button type="button" role="radio" aria-checked={cut.side === 1} className={seg(cut.side === 1)} onClick={() => cut.setSide(1)} data-testid="cut-drop-in">{land ? 'Buang di dalam' : 'Buang sisi 2'}</button>}
          </div>
          {(land || cut.floors.length > 1) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {land && (
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  Jarak dari batas (cm)
                  <DraftNumber value={cut.gap} aria-label="Jarak dari batas tanah (cm)" className="h-9 w-20 rounded-control border border-slate-200 bg-white px-2 text-right text-sm font-semibold tabular-nums text-slate-900" onCommit={(v) => cut.setGap(Math.max(0, Math.min(1000, v)))} data-testid="cut-gap" />
                </label>
              )}
              {cut.floors.length > 1 && (
                <span className="flex items-center gap-2 font-semibold text-slate-700" data-testid="cut-all-floors">
                  <Toggle checked={cut.all} label="Potong semua lantai" onChange={cut.setAll} /> Semua lantai
                </span>
              )}
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            <button type="button" className={`${btnGhostSm} mr-auto`} onClick={() => cut.setSrc(null)} data-testid="cut-redo">Buat garis lagi</button>
            <button type="button" className={`${btnSecondary} !min-h-[36px] !px-3 !text-xs`} onClick={onClose}>Batal</button>
            <button type="button" className={`${btnPrimary} !min-h-[36px] !px-3 !text-xs`} disabled={!goal && !(cut.all && cut.cutter)} onClick={onApply} data-testid="cut-apply"><Scissors /> Potong</button>
          </div>
        </>
      )}
    </div>
  );
}
