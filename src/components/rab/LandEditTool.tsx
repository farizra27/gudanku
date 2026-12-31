'use client';
/**
 * 29 Des: Edit Struktur Tanah. Tiap kolom, balok, sloof & pondasi milik tanah bisa diklik, digeser, ditambah, diubah ukurannya,
 * dihapus, dan dipulihkan langsung di denah, seperti struktur di Ruangan. Datanya di RabPlot.frame.items.
 */
import React from 'react';
import { Hand, ListChecks, Plus, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import type { MasterStructureSize, RabLandKind, RabPlot, RabPlotFrame, RabSiteModel } from '@/types/rab';
import type { EditBeam } from '@/lib/rab/rabBeamEdit';
import type { Pt } from '@/lib/rab/rabGeom';
import { rabUid } from '@/lib/rab/rabId';
import { nearestPoint } from '@/lib/rab/rabOverlay';
import { nearestPlotSide, setPlot } from '@/lib/rab/rabPlot';
import { addLandItem, bandQuad, colQuad, landFloor, landFrame, patchLandItems, removeLandItems, resetLandItems, type LandBeam, type LandCol, type LandFrame, type LandItemPatch } from '@/lib/rab/rabPlotFrame';
import { rebarEls } from '@/lib/rab/rabRebarInfo';
import { columnDims, columnsOf, manualBeamH, manualBeamW, snapToWall, structureOf } from '@/lib/rab/rabStructure';
import { LAND_COLOR, PlotFrameLayer } from './PlotFrameSection';
import { RebarInfo } from './RebarInfo';
import { BeamInspector, ColumnInspector } from './StructureTools';
import { btnGhostSm, btnPrimary, DraftNumber } from './RabUi';
import { modalKeys } from './useModalKeys';

export type LandPart = 'KOLOM' | 'SLOOF' | 'INDUK' | 'ANAK' | 'PONDASI';
type XY = { x: number; y: number };
interface Line {
  key: string;
  kind: 'SLOOF' | 'INDUK' | 'ANAK' | 'PONDASI';
  a: Pt;
  b: Pt;
  w: number;
  h: number;
  top: number;
  edited?: boolean;
}

const PART: Record<LandPart, { label: string; color: string; adds: [RabLandKind, string][] }> = {
  KOLOM: { label: 'Kolom', color: LAND_COLOR.KOLOM, adds: [['K1', 'Kolom induk'], ['KP', 'Kolom praktis']] },
  SLOOF: { label: 'Sloof', color: LAND_COLOR.SLOOF, adds: [['SLOOF', 'Sloof']] },
  INDUK: { label: 'Balok induk', color: LAND_COLOR.BALOK, adds: [['INDUK', 'Balok induk']] },
  ANAK: { label: 'Balok anak', color: LAND_COLOR.BALOK_ANAK, adds: [['ANAK', 'Balok anak']] },
  PONDASI: { label: 'Pondasi', color: LAND_COLOR.PONDASI, adds: [['PONDASI', 'Pondasi']] },
};
const PARTS = Object.keys(PART) as LandPart[];
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const grid = (v: number) => Math.round(v * 20) / 20;
const n2 = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const deg = (v: number) => Math.round((((v % 360) + 360) % 360) * 10) / 10;
const str = (q: Pt[]) => q.map((v) => v.join(',')).join(' ');
export const partOfKind = (k: RabLandKind): LandPart => (k === 'K1' || k === 'KP' ? 'KOLOM' : k);

/** Balok / sloof / pondasi satu tanah untuk bagian yang sedang diedit. */
const linesOf = (F: LandFrame, id: string, part: LandPart): Line[] =>
  part === 'PONDASI'
    ? F.stone.filter((s) => s.plot.id === id).map((s) => ({ ...s, kind: 'PONDASI', w: 0.6, h: 0.75, top: 0 }))
    : F.beams.filter((b): b is LandBeam => b.plot.id === id && b.kind === part);

export interface LandEditTool {
  plot: RabPlot | null;
  part: LandPart;
  setPart: (p: LandPart) => void;
  sel: string[];
  setSel: (s: string[]) => void;
  add: RabLandKind | null;
  setAdd: (k: RabLandKind | null) => void;
  /** Titik pertama balok baru. */
  from: Pt | null;
  setFrom: (p: Pt | null) => void;
  multi: boolean;
  setMulti: (v: boolean) => void;
  open: (plotId: string, part?: LandPart, key?: string) => void;
  /** Esc: batalkan satu langkah; false = tidak ada yang dibatalkan. */
  back: () => boolean;
}

export function useLandEdit(site: RabSiteModel): LandEditTool {
  const [plotId, setPlotId] = React.useState<string | null>(null);
  const [part, setPart0] = React.useState<LandPart>('KOLOM');
  const [sel, setSel] = React.useState<string[]>([]);
  const [add, setAdd0] = React.useState<RabLandKind | null>(null);
  const [from, setFrom] = React.useState<Pt | null>(null);
  const [multi, setMulti] = React.useState(false);
  const setAdd = (k: RabLandKind | null) => {
    setAdd0(k);
    setFrom(null);
    if (k) setSel([]);
  };
  const setPart = (p: LandPart) => {
    setPart0(p);
    setSel([]);
    setAdd(null);
  };
  return {
    plot: site.plots?.find((p) => p.id === plotId) ?? null,
    part,
    setPart,
    sel,
    setSel,
    add,
    setAdd,
    from,
    setFrom,
    multi,
    setMulti,
    open: (id, p = 'KOLOM', key) => {
      setPlotId(id);
      setPart(p);
      setMulti(false);
      if (key) setSel([key]);
    },
    back: () => {
      if (from) setFrom(null);
      else if (add) setAdd(null);
      else if (sel.length) setSel([]);
      else return false;
      return true;
    },
  };
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);

export function LandEditLayer({ site, tool, toWorld, k, angle, onSite }: { site: RabSiteModel; tool: LandEditTool; toWorld: (cx: number, cy: number) => XY; k: number; angle: number; onSite: (s: RabSiteModel) => void }) {
  const plot = tool.plot!;
  const { part, sel, add, from } = tool;
  const F = React.useMemo(() => landFrame(site), [site]);
  const cols = part === 'KOLOM' ? F.cols.filter((c) => c.plot.id === plot.id) : [];
  const lines = part === 'KOLOM' ? [] : linesOf(F, plot.id, part);
  const gone = F.gone.filter((g) => g.plot.id === plot.id && partOfKind(g.kind) === part);
  const color = PART[part].color;
  const [cur, setCur] = React.useState<Pt | null>(null);
  const [drag, setDrag] = React.useState<{ id: number; from: Pt; cx: number; cy: number; end?: 'a' | 'b'; d: Pt; at?: Pt; moved: boolean; solo?: string } | null>(null);
  const save = (f: RabPlotFrame) => onSite(setPlot(site, plot.id, { frame: f }));

  // Titik tempel: kolom tanah, sudut tanah, kolom bangunan.
  const pins = React.useMemo((): Pt[] => {
    const floor = landFloor(site);
    return [...F.cols.filter((c) => c.plot.id === plot.id).map((c) => c.p), ...plot.pts, ...columnsOf(site, floor).map((c): Pt => [c.x, c.y])];
  }, [site, F, plot]);
  const snap = (p: Pt, skip: Pt[] = []): Pt => {
    const free = pins.filter((q) => !skip.some((s) => Math.hypot(s[0] - q[0], s[1] - q[1]) < 0.01));
    const c = part === 'KOLOM' && skip.length ? null : nearestPoint(free, p[0], p[1], 0.3);
    if (c) return [c[0], c[1]];
    const s = nearestPlotSide([plot], p, 0.25);
    if (s) {
      // Sepanjang sisi tanah: kelipatan 5 cm dari titik awal sisi.
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) || 1;
      const t = Math.min(L, grid(Math.hypot(s.q[0] - s.a[0], s.q[1] - s.a[1])));
      return [r3(s.a[0] + ((s.b[0] - s.a[0]) / L) * t), r3(s.a[1] + ((s.b[1] - s.a[1]) / L) * t)];
    }
    const w = part === 'KOLOM' ? null : snapToWall(site, landFloor(site), p[0], p[1], 0.2);
    return w ? [r3(w.x), r3(w.y)] : [grid(p[0]), grid(p[1])];
  };
  /** Shift: sudut kelipatan 15° dari titik `o`. */
  const locked = (o: Pt, p: Pt): Pt => {
    const L = grid(Math.hypot(p[0] - o[0], p[1] - o[1]));
    const g = (Math.round((Math.atan2(p[1] - o[1], p[0] - o[0]) * 12) / Math.PI) * Math.PI) / 12;
    return [r3(o[0] + Math.cos(g) * L), r3(o[1] + Math.sin(g) * L)];
  };
  const wp = (e: { clientX: number; clientY: number }): Pt => {
    const w = toWorld(e.clientX, e.clientY);
    return [w.x, w.y];
  };

  const place = (q: Pt) => {
    if (!add) return;
    const id = rabUid();
    if (partOfKind(add) === 'KOLOM') save(addLandItem(plot, id, add, q));
    else if (!from) return tool.setFrom(q);
    else if (Math.hypot(q[0] - from[0], q[1] - from[1]) < 0.1) return;
    else save(addLandItem(plot, id, add, from, q));
    tool.setAdd(null);
    tool.setSel([`+${id}`]);
  };
  const pick = (e: React.PointerEvent, key: string) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || add) return;
    e.stopPropagation();
    if (e.shiftKey || tool.multi) return tool.setSel(sel.includes(key) ? sel.filter((x) => x !== key) : [...sel, key]);
    const was = sel.includes(key);
    if (!was) tool.setSel([key]);
    // Layar sentuh: sentuhan pertama hanya memilih, supaya tidak tergeser tanpa sengaja.
    if (e.pointerType === 'touch' && !was) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ id: e.pointerId, from: wp(e), cx: e.clientX, cy: e.clientY, d: [0, 0], moved: false, solo: was && sel.length > 1 ? key : undefined });
  };
  const ids = sel.length ? sel : [];
  const move = (e: React.PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopPropagation();
    if (!drag.moved && Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) < 5) return;
    const p = wp(e);
    if (drag.end) {
      const b = lines.find((x) => x.key === ids[0]);
      if (b) setDrag({ ...drag, moved: true, at: e.shiftKey ? locked(b[drag.end === 'a' ? 'b' : 'a'], p) : snap(p) });
      return;
    }
    const raw: Pt = [p[0] - drag.from[0], p[1] - drag.from[1]];
    // Satu benda: letaknya menempel. Beberapa benda: bergeser bersama per 5 cm.
    const c = ids.length === 1 ? cols.find((x) => x.key === ids[0]) : null;
    if (c) {
      const q = snap([c.p[0] + raw[0], c.p[1] + raw[1]], [c.p]);
      return setDrag({ ...drag, moved: true, d: [q[0] - c.p[0], q[1] - c.p[1]] });
    }
    setDrag({ ...drag, moved: true, d: [grid(raw[0]), grid(raw[1])] });
  };
  const shift = (keys: string[], d: Pt) => {
    const add2 = (p: Pt): Pt => [r3(p[0] + d[0]), r3(p[1] + d[1])];
    const list = keys.flatMap((key): { key: string; p: LandItemPatch }[] => {
      const c = cols.find((x) => x.key === key);
      if (c) return [{ key, p: { p: add2(c.p) } }];
      const b = lines.find((x) => x.key === key);
      return b ? [{ key, p: { a: add2(b.a), b: add2(b.b) } }] : [];
    });
    if (list.length) save(patchLandItems(site, plot, list));
  };
  const up = (e: React.PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopPropagation();
    setDrag(null);
    if (!drag.moved) {
      if (drag.solo) tool.setSel([drag.solo]);
      return;
    }
    if (drag.end && drag.at) {
      const b = lines.find((x) => x.key === ids[0]);
      const other = b?.[drag.end === 'a' ? 'b' : 'a'];
      if (b && other && Math.hypot(drag.at[0] - other[0], drag.at[1] - other[1]) > 0.1) save(patchLandItems(site, plot, [{ key: b.key, p: { [drag.end]: drag.at } }]));
    } else if (Math.hypot(...drag.d) > 0.002) shift(ids, drag.d);
  };

  // Delete = hapus; panah = geser per langkah.
  const act = React.useRef({ del: () => {}, nudge: (_: Pt) => void _ });
  act.current = {
    del: () => {
      if (!ids.length) return;
      save(removeLandItems(plot, ids));
      tool.setSel([]);
    },
    nudge: (d) => {
      const s = Math.max(1, Number(site.opening_step_cm) || 10) / 100;
      if (ids.length) shift(ids, [d[0] * s, d[1] * s]);
    },
  };
  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (modalKeys.open || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const d = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, Pt>)[e.key];
      if (e.key === 'Delete' || e.key === 'Backspace') act.current.del();
      else if (d) act.current.nudge(d);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, []);

  const hit = { onPointerMove: move, onPointerUp: up, onPointerCancel: () => setDrag(null), className: add ? '' : 'cursor-move', pointerEvents: add ? ('none' as const) : undefined };
  const one = sel.length === 1 ? lines.find((l) => l.key === sel[0]) : undefined;
  const ends = (l: Line): [Pt, Pt] => {
    if (!drag?.moved || !sel.includes(l.key)) return [l.a, l.b];
    if (drag.end) return drag.end === 'a' ? [drag.at ?? l.a, l.b] : [l.a, drag.at ?? l.b];
    return [[l.a[0] + drag.d[0], l.a[1] + drag.d[1]], [l.b[0] + drag.d[0], l.b[1] + drag.d[1]]];
  };
  const text = (p: Pt, s: string) => (
    <text x={p[0]} y={p[1]} transform={`rotate(${-angle} ${p[0]} ${p[1]})`} fontSize={0.17 * k} fontWeight={700} textAnchor="middle" fill={color} stroke="#fff" strokeWidth={0.05 * k} paintOrder="stroke" pointerEvents="none">{s}</text>
  );
  const lineAdd = add && partOfKind(add) !== 'KOLOM';
  return (
    <g data-testid="land-edit-layer">
      <g opacity={0.3}><PlotFrameLayer site={site} plot={plot} skip={part} /></g>
      <rect
        x={-1000}
        y={-1000}
        width={2000}
        height={2000}
        fill="transparent"
        className={add ? 'cursor-crosshair' : ''}
        pointerEvents={add ? 'all' : 'none'}
        data-testid="land-catch"
        onPointerDown={(e) => {
          if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
          e.stopPropagation();
          setCur(null);
          place(from && e.shiftKey ? locked(from, wp(e)) : snap(wp(e)));
        }}
        onPointerMove={(e) => e.pointerType === 'mouse' && setCur(from && e.shiftKey ? locked(from, wp(e)) : snap(wp(e)))}
        onPointerLeave={() => setCur(null)}
      />
      {gone.map((g) => (
        <g key={g.key} className="cursor-pointer" data-testid="land-gone" data-key={g.key} pointerEvents={add ? 'none' : undefined} onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          save(resetLandItems(plot, [g.key]));
          tool.setSel([g.key]);
        }}>
          <title>Sudah dihapus. Klik untuk memulihkan.</title>
          {g.b ? (
            <>
              <line x1={g.a[0]} y1={g.a[1]} x2={g.b[0]} y2={g.b[1]} stroke="transparent" strokeWidth={0.35} />
              <line x1={g.a[0]} y1={g.a[1]} x2={g.b[0]} y2={g.b[1]} stroke="#94a3b8" strokeWidth={0.05} strokeDasharray="0.12 0.08" pointerEvents="none" />
            </>
          ) : (
            <rect x={g.a[0] - 0.14} y={g.a[1] - 0.14} width={0.28} height={0.28} fill="#fff" fillOpacity={0.6} stroke="#94a3b8" strokeWidth={0.03} strokeDasharray="0.06 0.04" />
          )}
        </g>
      ))}
      {lines.map((l) => {
        const on = sel.includes(l.key);
        const [a, b] = ends(l);
        return (
          <g key={l.key} {...hit} onPointerDown={(e) => pick(e, l.key)} data-testid="land-item" data-key={l.key} data-sel={on || undefined} aria-label={PART[part].label}>
            <polygon points={str(bandQuad({ a, b, w: Math.max(0.35, l.w) }))} fill="transparent" />
            <polygon points={str(bandQuad({ a, b, w: Math.max(0.12, l.w) }))} fill={color} fillOpacity={on ? 0.55 : 0.25} stroke={on ? '#0f172a' : color} strokeWidth={on ? 0.04 : 0.025} strokeDasharray={l.edited && !on ? '0.1 0.05' : undefined} />
          </g>
        );
      })}
      {cols.map((c) => {
        const on = sel.includes(c.key);
        const d = on && drag?.moved ? drag.d : [0, 0];
        const q = { ...c, p: [c.p[0] + d[0], c.p[1] + d[1]] as Pt };
        return (
          <g key={c.key} {...hit} onPointerDown={(e) => pick(e, c.key)} data-testid="land-item" data-key={c.key} data-kind={c.kind} data-sel={on || undefined} aria-label={c.kind === 'K1' ? 'Kolom induk' : 'Kolom praktis'}>
            <rect x={q.p[0] - 0.22} y={q.p[1] - 0.22} width={0.44} height={0.44} fill="transparent" />
            {(on || c.edited) && <rect x={q.p[0] - 0.2} y={q.p[1] - 0.2} width={0.4} height={0.4} fill="none" stroke={on ? LAND_COLOR.KOLOM : '#f59e0b'} strokeWidth={on ? 0.045 : 0.025} strokeDasharray={on ? undefined : '0.06 0.04'} pointerEvents="none" />}
            <polygon points={str(colQuad(q))} fill={c.kind === 'K1' ? LAND_COLOR.KOLOM : LAND_COLOR.ANAK} stroke="#fff" strokeWidth={0.015} />
          </g>
        );
      })}
      {one && !tool.multi && ends(one).map((q, i) => (
        <circle
          key={i}
          cx={q[0]}
          cy={q[1]}
          r={0.12 * k}
          fill="#fff"
          stroke={color}
          strokeWidth={0.04 * k}
          className="cursor-move"
          data-testid="land-dot"
          aria-label={`Ujung ${i + 1}`}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setDrag({ id: e.pointerId, from: wp(e), cx: e.clientX, cy: e.clientY, end: i ? 'b' : 'a', d: [0, 0], moved: false });
          }}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => setDrag(null)}
        />
      ))}
      {one && drag?.moved && (() => {
        const [a, b] = ends(one);
        return text([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.25 * k], `${n2.format(Math.hypot(b[0] - a[0], b[1] - a[1]))} m`);
      })()}
      {add && (cur || from) && (
        <g pointerEvents="none">
          {lineAdd && from && cur && <line x1={from[0]} y1={from[1]} x2={cur[0]} y2={cur[1]} stroke={PART[partOfKind(add)].color} strokeWidth={0.12} strokeOpacity={0.5} />}
          {[from, cur].map((q, i) => q && <circle key={i} cx={q[0]} cy={q[1]} r={0.09 * k} fill="#fff" stroke={color} strokeWidth={0.035 * k} />)}
          {from && cur && text([(from[0] + cur[0]) / 2, (from[1] + cur[1]) / 2 - 0.25 * k], `${n2.format(Math.hypot(cur[0] - from[0], cur[1] - from[1]))} m`)}
        </g>
      )}
    </g>
  );
}

/** Area klik struktur tanah saat filter struktur menyala: klik = buka Edit Struktur Tanah dengan benda itu terpilih. */
export function LandHits({ site, showCol, beams, onPick }: { site: RabSiteModel; showCol: boolean; beams: ('SLOOF' | 'BALOK' | 'RING')[]; onPick: (plotId: string, part: LandPart, key: string) => void }) {
  const F = React.useMemo(() => landFrame(site), [site]);
  const hit = (plotId: string, part: LandPart, key: string) => (e: React.PointerEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    onPick(plotId, part, key);
  };
  const seen = (x: { plot: RabPlot }) => !x.plot.view_hidden;
  return (
    <g data-testid="land-hits">
      {F.beams.filter((b) => seen(b) && (b.kind === 'SLOOF' ? beams.includes('SLOOF') : beams.includes('BALOK') || beams.includes('RING'))).map((b) => <polygon key={`${b.plot.id}${b.key}`} points={str(bandQuad({ ...b, w: Math.max(0.2, b.w) }))} fill="transparent" className="cursor-pointer" data-testid="land-hit" data-key={b.key} onPointerDown={hit(b.plot.id, b.kind, b.key)} />)}
      {showCol && F.cols.filter(seen).map((c) => <rect key={`${c.plot.id}${c.key}`} x={c.p[0] - 0.18} y={c.p[1] - 0.18} width={0.36} height={0.36} fill="transparent" className="cursor-pointer" data-testid="land-hit" data-key={c.key} onPointerDown={hit(c.plot.id, 'KOLOM', c.key)} />)}
    </g>
  );
}

const inp = 'h-8 w-20 rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900';

/** Panel Edit Struktur Tanah: pilih bagian, tambah, lalu setelan benda yang dipilih. */
export function LandEditBar({ site, tool, mobile, docked = false, templates, onSite, onClose }: { site: RabSiteModel; tool: LandEditTool; mobile: boolean; /** Di panel samping, supaya tidak menutup denah. */ docked?: boolean; templates: MasterStructureSize[]; onSite: (s: RabSiteModel) => void; onClose: () => void }) {
  const plot = tool.plot!;
  const { part, sel } = tool;
  const F = React.useMemo(() => landFrame(site), [site]);
  const st = structureOf(site);
  const cols = part === 'KOLOM' ? F.cols.filter((c) => c.plot.id === plot.id) : [];
  const lines = part === 'KOLOM' ? [] : linesOf(F, plot.id, part);
  const save = (f: RabPlotFrame) => onSite(setPlot(site, plot.id, { frame: f }));
  const patch = (p: LandItemPatch, keys = sel) => save(patchLandItems(site, plot, keys.map((key) => ({ key, p }))));
  const remove = () => {
    save(removeLandItems(plot, sel));
    tool.setSel([]);
  };
  const reset = (keys: string[]) => save(resetLandItems(plot, keys));
  const count = part === 'KOLOM' ? cols.length : lines.length;
  const col: LandCol | undefined = sel.length === 1 ? cols.find((c) => c.key === sel[0]) : undefined;
  const line = sel.length === 1 ? lines.find((l) => l.key === sel[0]) : undefined;
  const picked = [...cols, ...lines].filter((x) => sel.includes(x.key));
  const changed = Object.keys(plot.frame?.items || {}).filter((x) => x[0] !== '+');
  const own = (key: string) => key[0] === '+';
  const floor = landFloor(site);
  const step = Math.max(1, Number(site.opening_step_cm) || 10);
  const itemOf = (key: string) => plot.frame?.items?.[key];
  /** Ukuran bila tanpa ukuran sendiri. */
  const lineDef = (l: Line) => (!itemOf(l.key)?.w && !itemOf(l.key)?.h ? { w: l.w, h: l.h } : l.kind === 'SLOOF' ? { w: st.sloof_w, h: st.sloof_h } : l.kind === 'PONDASI' ? { w: l.w, h: l.h } : { w: manualBeamW(site, l.kind), h: manualBeamH(site, l.kind) });
  const rebar = (p: Pt, isCol: boolean) => {
    const near = (q: readonly number[]) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.03;
    const e = rebarEls(site).find((q) => (isCol ? !q.s.b && near(q.s.a) : !!q.s.b && q.kind === line?.kind && near([(q.s.a[0] + q.s.b[0]) / 2, (q.s.a[1] + q.s.b[1]) / 2])));
    return e && <RebarInfo site={site} e={e} readOnly={false} onSite={onSite} />;
  };
  const hint = tool.add
    ? part === 'KOLOM'
      ? 'Klik tempat kolom di denah. Menempel ke sisi tanah bila dekat.'
      : tool.from
        ? `Klik titik akhir.${mobile ? '' : ' Tahan Shift untuk sudut kelipatan 15°.'}`
        : 'Klik titik awal di denah.'
    : !count
      ? `Belum ada ${PART[part].label.toLowerCase()} di tanah ini. Nyalakan di kartu Luas Tanah atau tambahkan sendiri.`
      : sel.length
        ? `${mobile ? 'Seret' : 'Seret atau tekan panah'} untuk menggeser.${line ? ' Titik di ujungnya mengubah panjang.' : ''}`
        : `Klik ${PART[part].label.toLowerCase()} di denah untuk mengubahnya.${mobile ? '' : ' Shift + klik memilih beberapa.'}`;
  return (
    <div className={docked ? 'flex flex-col gap-2' : `pointer-events-none absolute z-[37] flex flex-col gap-2 ${mobile ? 'inset-x-2 bottom-2 [&>[data-testid$=inspector]]:!max-h-[42dvh] [&>[data-testid$=inspector]]:!max-w-none' : 'left-3 top-3 max-h-[calc(100%-1.5rem)] w-[22.5rem]'}`} data-testid="land-edit-bar">
      {/* HP: selama satu benda dipilih hanya setelannya yang tampil, supaya denah tetap terlihat. */}
      <div className={`pointer-events-auto shrink-0 flex-col gap-2 rounded-card border border-slate-300 bg-white p-3 text-xs text-slate-800 shadow-lg ${mobile && (col || line) ? 'hidden' : 'flex'}`} role="dialog" aria-label="Edit Struktur Tanah">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-slate-900">Edit Struktur Tanah</div>
            <p className="text-slate-600" data-testid="land-edit-hint">{hint}</p>
          </div>
          <button type="button" className={`${btnPrimary} !min-h-[32px] !px-3 !text-xs`} onClick={onClose} data-testid="land-edit-done">Selesai</button>
        </div>
        <div className="flex gap-0.5 overflow-x-auto rounded-control border border-slate-200 p-0.5" role="radiogroup" aria-label="Bagian struktur tanah">
          {PARTS.map((p) => (
            <button key={p} type="button" role="radio" aria-checked={part === p} className={`min-h-[34px] flex-1 whitespace-nowrap rounded-control px-2 font-semibold ${part === p ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`} onClick={() => tool.setPart(p)} data-testid={`land-part-${p}`}>{PART[p].label}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {PART[part].adds.map(([kind, t]) => (
            <button key={kind} type="button" aria-pressed={tool.add === kind} className={`${btnGhostSm} ${tool.add === kind ? '!border-primary !bg-primary/15 !text-slate-900' : ''}`} onClick={() => tool.setAdd(tool.add === kind ? null : kind)} data-testid={`land-add-${kind}`}><Plus /> {t}</button>
          ))}
          <button type="button" aria-pressed={tool.multi} className={`${btnGhostSm} ${tool.multi ? '!border-primary !bg-primary/15 !text-slate-900' : ''}`} onClick={() => tool.setMulti(!tool.multi)} data-testid="land-multi">{tool.multi ? <ListChecks /> : <Hand />} Pilih banyak</button>
          {changed.length > 0 && (
            <button type="button" className={btnGhostSm} onClick={() => save(resetLandItems(plot))} title="Kembalikan semua struktur yang diubah atau dihapus ke buatan sistem" data-testid="land-reset-all"><RotateCcw /> Kembalikan semua</button>
          )}
        </div>
      </div>
      {sel.length > 1 && (
        <div className="pointer-events-auto flex flex-col gap-2 rounded-card border border-fuchsia-200 bg-white p-3 text-xs shadow-lg" data-testid="land-multi-card">
          <div className="flex items-center justify-between gap-2">
            <b className="text-sm text-slate-900">{sel.length} {PART[part].label.toLowerCase()} dipilih</b>
            <button type="button" aria-label="Batalkan pilihan" className="grid h-7 w-7 place-items-center rounded text-slate-500 hover:bg-slate-100" onClick={() => tool.setSel([])}><X className="h-4 w-4" /></button>
          </div>
          {part !== 'PONDASI' && (
            <div className="flex flex-wrap items-end gap-2">
              {((part === 'KOLOM' ? [['w', 'P (cm)'], ['l', 'L (cm)'], ['h', 'Tinggi (cm)']] : [['w', 'L (cm)'], ['h', 'T (cm)']]) as ['w' | 'l' | 'h', string][]).map(([f, t]) => {
                const vals = picked.map((x) => (x as unknown as Record<string, number>)[f]);
                const same = vals.every((v) => Math.abs(v - vals[0]) < 1e-6);
                return (
                  <label key={f} className="flex flex-col gap-0.5 font-semibold text-slate-600">
                    {t}
                    <DraftNumber value={same && vals.length ? Math.round(vals[0] * 1000) / 10 : ''} placeholder="Beda" decimals={1} className={inp} aria-label={`${t} semua yang dipilih`} onCommit={(v) => patch({ [f]: v > 0 ? v / 100 : null })} data-testid={`land-multi-${f}`} />
                  </label>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={`${btnGhostSm} text-red-700`} onClick={remove} data-testid="land-multi-delete"><Trash2 /> Hapus {sel.length} {PART[part].label.toLowerCase()}</button>
            {sel.some((x) => !own(x) && plot.frame?.items?.[x]) && <button type="button" className={btnGhostSm} onClick={() => reset(sel)}><Undo2 /> Kembalikan ke asli</button>}
          </div>
        </div>
      )}
      {col && (
        <ColumnInspector
          key={col.key}
          land={own(col.key) ? 'ADDED' : col.edited ? 'EDITED' : 'AUTO'}
          col={{ x: col.p[0], y: col.p[1], kind: col.kind, floor, height: col.h, rot: deg(col.rot), w: itemOf(col.key)?.w, l: itemOf(col.key)?.l, own_h: itemOf(col.key)?.h, manual_id: own(col.key) ? col.key : undefined, key: col.edited ? { x: col.p[0], y: col.p[1] } : undefined }}
          info={rebar(col.p, true)}
          lowest={false}
          readOnly={false}
          templates={templates}
          defaults={columnDims(st, { kind: col.kind })}
          stepCm={step}
          onStepCm={(v) => onSite({ ...site, opening_step_cm: v })}
          onPatch={(p) => {
            if (p.removed) return remove();
            patch({
              ...(p.kind ? { kind: p.kind } : {}),
              ...(p.x != null && p.y != null ? { p: [p.x, p.y] } : {}),
              ...(p.rot != null ? { rot: p.rot } : {}),
              ...(p.w != null ? { w: p.w || null } : {}),
              ...(p.l != null ? { l: p.l || null } : {}),
              ...(p.h != null ? { h: p.h || null } : {}),
            });
          }}
          onReset={() => reset([col.key])}
          onClose={() => tool.setSel([])}
        />
      )}
      {line && (
        <BeamInspector
          key={line.key}
          beam={{ id: line.key, layer: line.kind === 'SLOOF' || line.kind === 'PONDASI' ? 'SLOOF' : 'BALOK', kind: line.kind === 'PONDASI' ? 'SLOOF' : line.kind, floor, x1: line.a[0], y1: line.a[1], x2: line.b[0], y2: line.b[1], w: itemOf(line.key)?.w, h: itemOf(line.key)?.h, key: own(line.key) ? undefined : line.key, auto: !own(line.key) && !line.edited } satisfies EditBeam}
          title={line.kind === 'PONDASI' ? 'Pondasi' : undefined}
          extra={
            line.kind === 'INDUK' || line.kind === 'ANAK' ? (
              <label className="flex flex-col gap-0.5 self-start font-semibold text-slate-600">
                Tepi atas dari tanah (cm)
                <DraftNumber value={Math.round(line.top * 1000) / 10} decimals={1} className={inp} aria-label="Tepi atas balok dari muka tanah (cm)" onCommit={(v) => patch({ top: v > 0 ? v / 100 : null })} data-testid="land-beam-top" />
              </label>
            ) : undefined
          }
          info={line.kind === 'PONDASI' ? undefined : rebar([(line.a[0] + line.b[0]) / 2, (line.a[1] + line.b[1]) / 2], false)}
          defaults={lineDef(line)}
          readOnly={false}
          onPatch={(p) => {
            const a: Pt = [p.x1 ?? line.a[0], p.y1 ?? line.a[1]];
            const b: Pt = [p.x2 ?? line.b[0], p.y2 ?? line.b[1]];
            const kind = p.kind === 'INDUK' || p.kind === 'ANAK' ? p.kind : undefined;
            patch({ ...(p.x1 != null || p.y1 != null || p.x2 != null || p.y2 != null ? { a, b } : {}), ...('w' in p ? { w: p.w || null } : {}), ...('h' in p ? { h: p.h || null } : {}), ...(kind ? { kind } : {}) });
            // Jenis berganti: tampilkan daftar jenis barunya, baloknya tetap terpilih.
            if (kind) tool.open(plot.id, kind, line.key);
          }}
          onDelete={remove}
          onRestore={!own(line.key) && line.edited ? () => reset([line.key]) : undefined}
          onClose={() => tool.setSel([])}
        />
      )}
    </div>
  );
}
