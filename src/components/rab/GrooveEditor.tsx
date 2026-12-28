'use client';

/** 28 Des: tali air & bevel di isian plat: setelan pola, dan garis bebas dengan dots yang diseret. */
import React from 'react';
import { Plus, Square, Trash2 } from 'lucide-react';
import type { RabGroove, RabGrooveLine } from '@/types/rab';
import { DOTS_MAX, type GBox, GROOVE_MAX, GROOVE_TYPE, maxDepth, maxLength, newGroove, normGroove, snapDot } from '@/lib/rab/rabGroove';
import { ColorField } from './RoomPaintSection';
import { DraftNumber } from './RabUi';

const sel = 'h-9 w-full rounded-control border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const btn = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-control border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0';
const nss = { vectorEffect: 'non-scaling-stroke' } as const;
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('id-ID');

/** Dot terpilih: garis ke-l, titik ke-p. */
export interface DotSel {
  l: number;
  p: number;
}
type Line = { pts: { x: number; z: number }[]; closed?: boolean };
const copy = (lines?: readonly RabGrooveLine[]): Line[] => (lines ?? []).map((l) => ({ ...l, pts: l.pts.map((p) => ({ ...p })) }));
const START: Line[] = [{ pts: [{ x: 0, z: 0.5 }, { x: 1, z: 0.5 }] }];

/** Buang satu dot; garis yang tinggal satu dot ikut hilang. */
function dropDot(lines: readonly RabGrooveLine[], s: DotSel): Line[] {
  const out = copy(lines);
  const l = out[s.l];
  if (!l) return out;
  l.pts.splice(s.p, 1);
  if (l.pts.length < 3) delete l.closed;
  return l.pts.length < 2 ? out.filter((_, i) => i !== s.l) : out;
}

export function GrooveDots({ g, box, W, H, sel: at, onSel, onChange }: { g: RabGroove; box: GBox; W: number; H: number; sel: DotSel; onSel: (s: DotSel) => void; onChange: (g: RabGroove) => void }) {
  const drag = React.useRef<{ s: DotSel; lines: Line[] } | null>(null);
  const [guide, setGuide] = React.useState<{ gx?: number; gz?: number } | null>(null);
  const [bw, bh] = [box.x1 - box.x0, box.z1 - box.z0];
  const X = (x: number) => (box.x0 + x * bw) * 100;
  const Y = (z: number) => (H - box.z0 - z * bh) * 100;
  const lines = g.lines ?? [];
  const r = Math.max(W, H) * 100 * 0.02;
  const start = (e: React.PointerEvent, s: DotSel, from: Line[]) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { s, lines: from };
    onSel(s);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const c = (e.currentTarget as SVGGraphicsElement).ownerSVGElement?.getScreenCTM();
    if (!d || !c) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(c.inverse());
    // Menempel dalam ±7 px layar.
    const q = snapDot(d.lines, d.s.l, d.s.p, (p.x / 100 - box.x0) / bw, (H - p.y / 100 - box.z0) / bh, bw, bh, 7 / c.a / 100);
    const next = copy(d.lines);
    next[d.s.l].pts[d.s.p] = { x: q.x, z: q.z };
    setGuide(q);
    onChange({ ...g, lines: next });
  };
  const end = () => {
    drag.current = null;
    setGuide(null);
  };
  const on = { onPointerMove: move, onPointerUp: end, onPointerCancel: end };
  return (
    <g data-testid="groove-dots">
      {guide?.gx != null && <line x1={X(guide.gx)} x2={X(guide.gx)} y1={Y(1)} y2={Y(0)} stroke="#0284c7" strokeWidth={1} strokeDasharray="4 3" {...nss} pointerEvents="none" />}
      {guide?.gz != null && <line x1={X(0)} x2={X(1)} y1={Y(guide.gz)} y2={Y(guide.gz)} stroke="#0284c7" strokeWidth={1} strokeDasharray="4 3" {...nss} pointerEvents="none" />}
      {lines.map((l, li) => {
        const n = l.pts.length;
        return (
          <g key={li}>
            <path d={`M${l.pts.map((p) => `${X(p.x)} ${Y(p.z)}`).join('L')}${l.closed ? 'Z' : ''}`} fill="none" stroke={li === at.l ? '#0284c7' : '#7dd3fc'} strokeWidth={1.4} {...nss} pointerEvents="none" />
            {li === at.l &&
              n < DOTS_MAX &&
              l.pts.slice(0, l.closed ? n : n - 1).map((p, i) => {
                // Titik kecil di tengah ruas: seret untuk menambah dot.
                const q = l.pts[(i + 1) % n];
                const m = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
                return (
                  <g
                    key={`m${i}`}
                    className="cursor-copy"
                    data-joint=""
                    data-testid="groove-mid"
                    {...on}
                    onPointerDown={(e) => {
                      const next = copy(lines);
                      next[li].pts.splice(i + 1, 0, m);
                      start(e, { l: li, p: i + 1 }, next);
                      onChange({ ...g, lines: next });
                    }}
                  >
                    <circle cx={X(m.x)} cy={Y(m.z)} r={r * 1.5} fill="transparent" />
                    <circle cx={X(m.x)} cy={Y(m.z)} r={r * 0.55} fill="#fff" stroke="#0284c7" strokeWidth={1.2} {...nss} />
                  </g>
                );
              })}
            {l.pts.map((p, pi) => {
              const act = li === at.l && pi === at.p;
              return (
                <g
                  key={pi}
                  role="button"
                  tabIndex={0}
                  aria-pressed={act}
                  aria-label={`Dot ${pi + 1} garis ${li + 1}, ${n1(p.x * bw * 100)} cm dari kiri, ${n1(p.z * bh * 100)} cm dari bawah`}
                  className="cursor-move outline-none [&:focus-visible>circle]:stroke-[#141414]"
                  data-joint=""
                  data-testid="groove-dot"
                  {...on}
                  onPointerDown={(e) => start(e, { l: li, p: pi }, copy(lines))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
                    e.preventDefault();
                    e.stopPropagation();
                    onChange({ ...g, lines: dropDot(lines, { l: li, p: pi }) });
                    onSel({ l: 0, p: 0 });
                  }}
                >
                  <circle cx={X(p.x)} cy={Y(p.z)} r={r * 1.9} fill="transparent" />
                  <circle cx={X(p.x)} cy={Y(p.z)} r={r * (act ? 1.05 : 0.8)} fill={act ? '#facc15' : '#0284c7'} stroke={act ? '#141414' : '#fff'} strokeWidth={1.6} {...nss} />
                </g>
              );
            })}
          </g>
        );
      })}
    </g>
  );
}

const MODES = [
  { v: 'OFF', l: 'Tanpa' },
  { v: 'POLA', l: 'Pola' },
  { v: 'BEBAS', l: 'Garis bebas' },
] as const;

export function GrooveEditor({ g: g0, box, readOnly, onDot, onChange }: { g?: RabGroove; box: GBox; readOnly: boolean; onDot: (s: DotSel) => void; onChange: (g: RabGroove) => void }) {
  const [w, h] = [box.x1 - box.x0, box.z1 - box.z0];
  const g = normGroove(g0 ?? newGroove({ mode: 'OFF' }), w, h);
  const put = (p: Partial<RabGroove>) => onChange(normGroove({ ...g, ...p }, w, h));
  const [p, s, l] = [g.profile, g.spanAndCaps, g.layoutAndArray];
  const prof = (v: Partial<RabGroove['profile']>) => put({ profile: { ...p, ...v } });
  const span = (v: Partial<RabGroove['spanAndCaps']>) => put({ spanAndCaps: { ...s, ...v } });
  const lay = (v: Partial<RabGroove['layoutAndArray']>) => put({ layoutAndArray: { ...l, ...v } });
  const mode = (m: RabGroove['mode']) => {
    put({ mode: m, ...(m === 'BEBAS' && !g.lines?.length ? { lines: START } : {}) });
    onDot({ l: 0, p: 0 });
  };
  const field = (label: string, value: number, id: string, set: (v: number) => void, x: { dec?: number; neg?: boolean; wide?: boolean; hint?: string } = {}) => (
    <label className={`${lbl} ${x.wide ? 'col-span-2' : ''}`}>
      {label}
      <DraftNumber value={value} decimals={x.dec ?? 0} allowNegative={x.neg} disabled={readOnly} aria-label={label} data-testid={`groove-${id}`} onCommit={set} className={`${sel} text-right tabular-nums`} />
      {x.hint && <span className="font-normal text-slate-500">{x.hint}</span>}
    </label>
  );
  const pick = <T extends string>(label: string, value: T, id: string, opts: readonly (readonly [T, string])[], set: (v: T) => void, wide = false) => (
    <label className={`${lbl} ${wide ? 'col-span-2' : ''}`}>
      {label}
      <select className={sel} disabled={readOnly} value={value} data-testid={`groove-${id}`} onChange={(e) => set(e.target.value as T)}>
        {opts.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="col-span-2 grid grid-cols-2 gap-2 rounded-control border border-slate-200 bg-slate-50/70 p-2" data-testid="groove-editor">
      <span className="col-span-2 text-xs font-bold text-slate-900">Tali air & bevel</span>
      <div className="col-span-2 grid grid-cols-3 gap-1 rounded-control border border-slate-200 bg-slate-100 p-1" role="group" aria-label="Tali air">
        {MODES.map((m) => (
          <button key={m.v} type="button" disabled={readOnly} aria-pressed={g.mode === m.v} onClick={() => mode(m.v)} className={`min-h-9 rounded-[6px] px-1 text-xs font-semibold ${g.mode === m.v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`} data-testid={`groove-mode-${m.v}`}>
            {m.l}
          </button>
        ))}
      </div>
      {g.mode !== 'OFF' && (
        <>
          {pick('Bentuk alur', p.type, 'type', Object.entries(GROOVE_TYPE) as [RabGroove['profile']['type'], string][], (type) => prof({ type }), true)}
          {field('Lebar alur (mm)', p.width, 'width', (v) => v > 0 && prof({ width: v }), { dec: 1 })}
          {field('Kedalaman (mm)', p.depth, 'depth', (v) => v > 0 && prof({ depth: v }), { dec: 1, hint: `Paling dalam ${n1(maxDepth(p))} mm` })}
          {p.type !== 'U_GROOVE' && field('Sudut dinding alur (°)', p.bevelAngle, 'angle', (v) => v > 0 && prof({ bevelAngle: v }), { hint: '15 sampai 75' })}
          {field('Radius tekukan (mm)', p.cornerRadius, 'radius', (v) => prof({ cornerRadius: v }), { dec: 1, wide: p.type === 'U_GROOVE', hint: 'Terlihat mulai 1 mm' })}
          {g.mode === 'POLA' && (
            <>
              {pick('Arah garis', l.orientation, 'orient', [['HORIZONTAL', 'Mendatar'], ['VERTICAL', 'Tegak'], ['DIAGONAL', 'Diagonal']], (orientation) => lay({ orientation }), l.orientation !== 'DIAGONAL')}
              {l.orientation === 'DIAGONAL' && (
                <>
                  {field('Sudut diagonal (°)', l.diagonalAngle, 'diag', (v) => v > 0 && lay({ diagonalAngle: v }))}
                  <label className="col-span-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <input type="checkbox" className="h-4 w-4 accent-primary" disabled={readOnly} checked={!!l.chevron} onChange={(e) => lay({ chevron: e.target.checked || undefined })} data-testid="groove-chevron" />
                    Chevron (dicerminkan di tengah)
                  </label>
                </>
              )}
              {pick('Pembagian', l.distributionMode, 'dist', [['FIXED_SPACING', 'Jarak tetap'], ['EQUAL_DIVISION', 'Sama rata']], (distributionMode) => lay({ distributionMode }))}
              {l.distributionMode === 'FIXED_SPACING' ? field('Jarak garis (mm)', l.spacing, 'spacing', (v) => v > 0 && lay({ spacing: v })) : field('Jumlah garis', l.count, 'count', (v) => v > 0 && lay({ count: Math.min(GROOVE_MAX, v) }))}
              {pick('Panjang garis', s.lengthMode, 'len', [['FULL', 'Penuh'], ['CUSTOM', 'Diatur']], (lengthMode) => span({ lengthMode }), s.lengthMode === 'FULL')}
              {s.lengthMode === 'CUSTOM' && field('Panjang (mm)', s.customLength, 'custom', (v) => v > 0 && span({ customLength: v }), { hint: `Paling panjang ${n1(maxLength(g, w, h))} mm` })}
              {pick('Perataan', l.alignment, 'align', [['START', 'Kiri / atas'], ['CENTER', 'Tengah'], ['END', 'Kanan / bawah']], (alignment) => lay({ alignment }))}
              {field('Jarak dari tepi (mm)', l.edgeMargin, 'margin', (v) => v >= 0 && lay({ edgeMargin: v }))}
              {field('Geser ke kanan (mm)', l.offsetX, 'ox', (v) => lay({ offsetX: v }), { neg: true })}
              {field('Geser ke bawah (mm)', l.offsetY, 'oy', (v) => lay({ offsetY: v }), { neg: true })}
            </>
          )}
          {pick('Ujung garis', s.endCapStyle, 'cap', [['FLAT', 'Siku'], ['TAPERED', 'Landai']], (endCapStyle) => span({ endCapStyle }), true)}
          <div className={`${lbl} col-span-2`}>
            Warna dalam alur
            <ColorField value={g.visual.innerColor} placeholder="#222222" label="Warna dalam alur" disabled={readOnly} testId="groove-color" onChange={(c) => put({ visual: { innerColor: c ?? '#222222' } })} />
          </div>
          <label className="col-span-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <input type="checkbox" className="h-4 w-4 accent-primary" disabled={readOnly} checked={g.both !== false} onChange={(e) => put({ both: e.target.checked ? undefined : false })} data-testid="groove-both" />
            Alur di muka luar dan dalam
          </label>
        </>
      )}
    </div>
  );
}

/** Alat dots garis bebas; diletakkan tepat di bawah gambar supaya hasilnya terlihat. */
export function GrooveTools({ g, box, dot, onDot, onChange }: { g: RabGroove; box: GBox; dot: DotSel; onDot: (s: DotSel) => void; onChange: (g: RabGroove) => void }) {
  const [w, h] = [box.x1 - box.x0, box.z1 - box.z0];
  const put = (p: Partial<RabGroove>) => onChange({ ...g, ...p });
  const field = (label: string, value: number, id: string, set: (v: number) => void) => (
    <label className={lbl}>
      {label}
      <DraftNumber value={value} decimals={1} aria-label={label} data-testid={`groove-${id}`} onCommit={set} className={`${sel} text-right tabular-nums`} />
    </label>
  );
  const lines = g.lines ?? [];
  const line = lines[dot.l] as RabGrooveLine | undefined;
  const at = line?.pts[dot.p];
  const setLines = (next: Line[], to?: DotSel) => {
    put({ lines: next });
    onDot(to ?? { l: 0, p: 0 });
  };
  const addLine = (n: Line) => setLines([...copy(lines), n], { l: lines.length, p: 0 });
  const setAt = (v: Partial<{ x: number; z: number }>) => {
    const next = copy(lines);
    Object.assign(next[dot.l].pts[dot.p], v);
    setLines(next, dot);
  };
  const addDot = () => {
    if (!line) return;
    const next = copy(lines);
    const pts = next[dot.l].pts;
    const i = dot.p < pts.length - 1 || line.closed ? dot.p : dot.p - 1;
    const [a, b] = [pts[i], pts[(i + 1) % pts.length]];
    pts.splice(i + 1, 0, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
    setLines(next, { l: dot.l, p: i + 1 });
  };
  const c01 = (v: number) => Math.max(0, Math.min(1, v));
  return (
    <div className="grid grid-cols-2 gap-2" data-testid="groove-tools">
              <p className="col-span-2 text-xs text-slate-500">Seret dots biru di gambar. Seret titik kecil di tengah garis untuk menambah dot. Dots menempel saat lurus tegak atau mendatar.</p>
                <div className="col-span-2 grid grid-cols-2 gap-1.5">
                  <button type="button" className={btn} disabled={lines.length >= DOTS_MAX} onClick={() => addLine({ pts: [{ x: 0, z: 0.35 }, { x: 1, z: 0.35 }] })} data-testid="groove-add-line">
                    <Plus /> Tambah garis
                  </button>
                  <button type="button" className={btn} disabled={lines.length >= DOTS_MAX} onClick={() => addLine({ pts: [{ x: 0.2, z: 0.2 }, { x: 0.8, z: 0.2 }, { x: 0.8, z: 0.8 }, { x: 0.2, z: 0.8 }], closed: true })} data-testid="groove-add-box">
                    <Square /> Tambah kotak
                  </button>
                  <button type="button" className={btn} disabled={!line || line.pts.length >= DOTS_MAX} onClick={addDot} data-testid="groove-add-dot">
                    <Plus /> Tambah dot
                  </button>
                  <button type="button" className={btn} disabled={!at} onClick={() => setLines(dropDot(lines, dot), line && line.pts.length > 2 ? { l: dot.l, p: Math.max(0, dot.p - 1) } : undefined)} data-testid="groove-del-dot">
                    <Trash2 /> Hapus dot
                  </button>
                  <button type="button" className={`${btn} col-span-2 !text-red-700 hover:bg-red-50`} disabled={!line} onClick={() => setLines(copy(lines).filter((_, i) => i !== dot.l))} data-testid="groove-del-line">
                    <Trash2 /> Hapus garis {line ? dot.l + 1 : ''} dari {lines.length}
                  </button>
                </div>
              {at && (
                <>
                  {field('Dot dari kiri (cm)', Math.round(at.x * w * 1000) / 10, 'x', (v) => setAt({ x: c01(v / 100 / w) }))}
                  {field('Dot dari bawah (cm)', Math.round(at.z * h * 1000) / 10, 'z', (v) => setAt({ z: c01(v / 100 / h) }))}
                </>
              )}
    </div>
  );
}
