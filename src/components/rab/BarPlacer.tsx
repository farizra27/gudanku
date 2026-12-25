'use client';
/** Penampang kolom/balok yang bisa diedit: seret batang di sepanjang begel, klik garis begel untuk menambah, atau atur jumlah tiap sisi. */
import React from 'react';
import { Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { RabRebarKind, RabRebarSpec } from '@/types/rab';
import { barLayout, barsAt, begelSize, REBAR_MIN_N, type Cover } from '@/lib/rab/rabRebar';
import { btnGhostSm } from './RabUi';

type At = [number, number];
type Side = 'atas' | 'bawah' | 'kiri' | 'kanan';
const SIDES: { k: Side; label: string }[] = [
  { k: 'atas', label: 'Atas' },
  { k: 'bawah', label: 'Bawah' },
  { k: 'kiri', label: 'Kiri' },
  { k: 'kanan', label: 'Kanan' },
];
const sideOf = ([u, v]: At): Side => (Math.abs(v) >= Math.abs(u) ? (v > 0 ? 'atas' : 'bawah') : u > 0 ? 'kanan' : 'kiri');
const onSide = (s: Side, t: number): At => (s === 'atas' ? [t, 1] : s === 'bawah' ? [t, -1] : s === 'kiri' ? [-1, t] : [1, t]);
const alongOf = (p: At) => (Math.abs(p[1]) >= Math.abs(p[0]) ? p[0] : p[1]);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Titik terdekat di garis begel; menempel ke tengah, sepertiga, dan sejajar batang di sisi seberang. */
function snapAt(u: number, v: number, others: At[], x: number, y: number): At {
  const inside = [Math.max(-1, Math.min(1, u)), Math.max(-1, Math.min(1, v))];
  const d: [number, Side][] = [
    [(1 - inside[1]) * y + Math.max(0, v - 1) * y, 'atas'],
    [(inside[1] + 1) * y + Math.max(0, -1 - v) * y, 'bawah'],
    [(inside[0] + 1) * x + Math.max(0, -1 - u) * x, 'kiri'],
    [(1 - inside[0]) * x + Math.max(0, u - 1) * x, 'kanan'],
  ];
  const s = d.reduce((m, q) => (q[0] < m[0] ? q : m))[1];
  const flat = s === 'atas' || s === 'bawah';
  let t = flat ? inside[0] : inside[1];
  const opp = others.filter((q) => (sideOf(q) === 'atas' || sideOf(q) === 'bawah') === flat).map(alongOf);
  const hit = [0, -1 / 3, 1 / 3, -0.5, 0.5, ...opp].reduce<number | null>((m, g) => (Math.abs(g - t) < 0.07 && (m == null || Math.abs(g - t) < Math.abs(m - t)) ? g : m), null);
  if (hit != null) t = hit;
  return onSide(s, r3(t));
}

export function BarPlacer({ kind, spec, w, h, cover, readOnly, label, onChange }: { kind: RabRebarKind; spec: RabRebarSpec; w: number; h: number; cover: Cover; readOnly: boolean; label: string; onChange: (at: At[] | undefined) => void }) {
  const ref = React.useRef<SVGSVGElement>(null);
  const [drag, setDrag] = React.useState<{ i: number; at: At[] } | null>(null);
  const [sel, setSel] = React.useState<number | null>(null);
  const [msg, setMsg] = React.useState('');
  const b = spec.begel_d / 1000;
  const [bw, bh] = begelSize(w, h, cover);
  const [x, y] = [(bw - b) / 2, (bh - b) / 2];
  // Kotak pusat tulangan.
  const [px, py] = [Math.max(0.005, x - b / 2 - spec.d / 2000), Math.max(0.005, y - b / 2 - spec.d / 2000)];
  const list = drag?.at ?? barsAt(kind, spec);
  const min = REBAR_MIN_N[kind];
  /** Jarak pusat terkecil supaya dua batang tidak bertumpuk. */
  const clash = (at: At[], i: number) => {
    const all = barLayout(kind, { ...spec, n: 4 + at.length, at }, w, h, cover);
    return all.some((q, j) => j !== 4 + i && Math.hypot(q[0] - all[4 + i][0], q[1] - all[4 + i][1]) < spec.d / 1000 + 0.004);
  };
  const toUV = (e: { clientX: number; clientY: number }): At | null => {
    const m = ref.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x / px, -p.y / py];
  };
  const save = (at: At[]) => {
    if (4 + at.length < min) {
      setMsg(`Minimal ${min} batang.`);
      return false;
    }
    setMsg('');
    onChange(at);
    return true;
  };
  const down = (i: number) => (e: React.PointerEvent) => {
    e.stopPropagation();
    setSel(i);
    if (readOnly) return;
    ref.current?.setPointerCapture(e.pointerId);
    setDrag({ i, at: list });
  };
  const move = (e: React.PointerEvent) => {
    const p = drag && toUV(e);
    if (!drag || !p) return;
    const rest = drag.at.filter((_, j) => j !== drag.i);
    const at = drag.at.map((q, j) => (j === drag.i ? snapAt(p[0], p[1], rest, px, py) : q));
    if (!clash(at, drag.i)) setDrag({ i: drag.i, at });
  };
  const up = () => {
    if (drag && JSON.stringify(drag.at) !== JSON.stringify(barsAt(kind, spec))) save(drag.at);
    setDrag(null);
  };
  const add = (e: React.PointerEvent) => {
    const p = toUV(e);
    if (readOnly || !p || list.length >= 36) return;
    const at = [...list, snapAt(p[0], p[1], list, px, py)];
    if (clash(at, at.length - 1)) return setMsg('Terlalu dekat dengan batang lain.');
    if (save(at)) setSel(at.length - 1);
  };
  const setCount = (s: Side, n: number) => {
    const keep = list.filter((q) => sideOf(q) !== s);
    const at = [...keep, ...Array.from({ length: Math.max(0, n) }, (_, i) => onSide(s, r3(-1 + (2 * (i + 1)) / (n + 1))))];
    const all = barLayout(kind, { ...spec, n: 4 + at.length, at }, w, h, cover);
    if (n > 0 && all.some((p, i) => all.some((q, j) => j > i && Math.hypot(p[0] - q[0], p[1] - q[1]) < spec.d / 1000 + 0.004))) return setMsg('Tidak muat di sisi ini.');
    if (save(at)) setSel(null);
  };
  const m = 0.012;
  const hk = Math.min(x, y) * 0.55;
  const dot = Math.max(spec.d / 2000, 0.004);
  const cm = (v: number) => (Math.round(v * 1000) / 10).toLocaleString('id-ID');
  return (
    <div className="flex flex-col gap-2" data-testid="bar-placer">
      <div className="flex gap-3">
        <svg ref={ref} viewBox={`${-w / 2 - m} ${-h / 2 - m} ${w + 2 * m} ${h + 2 * m}`} className="h-40 w-32 shrink-0 touch-none select-none" role="img" aria-label={label} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#e2e8f0" stroke="#64748b" strokeWidth={0.003} onPointerDown={() => setSel(null)} />
          <rect x={-x} y={-y} width={2 * x} height={2 * y} rx={b * 1.5} fill="none" stroke="#0f766e" strokeWidth={Math.max(b, 0.004)} />
          <path d={`M ${-x} ${-y + b} l ${hk} ${hk} M ${-x + b} ${-y} l ${hk} ${hk}`} stroke="#0f766e" strokeWidth={Math.max(b, 0.004)} strokeLinecap="round" />
          {!readOnly && <rect x={-px} y={-py} width={2 * px} height={2 * py} fill="none" stroke="transparent" strokeWidth={Math.max(0.018, dot * 2.5)} pointerEvents="stroke" className="cursor-copy" onPointerDown={add} data-testid="bar-add" />}
          {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v], i) => (
            <circle key={`c${i}`} cx={u * px} cy={-v * py} r={dot} fill="#b91c1c" />
          ))}
          {list.map(([u, v], i) => (
            <g key={i} className={readOnly ? '' : 'cursor-grab'} onPointerDown={down(i)} data-testid="bar-dot">
              <circle cx={u * px} cy={-v * py} r={Math.max(0.011, dot * 1.6)} fill={sel === i ? '#facc15' : 'transparent'} fillOpacity={0.55} />
              <circle cx={u * px} cy={-v * py} r={dot} fill="#b91c1c" />
            </g>
          ))}
        </svg>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {SIDES.map(({ k, label: name }) => {
            const n = list.filter((q) => sideOf(q) === k).length;
            return (
              <div key={k} className="flex items-center gap-1.5 text-xs text-slate-700">
                <span className="flex-1 font-semibold">{name}</span>
                <button type="button" className={`${btnGhostSm} !h-9 !w-9 !p-0`} disabled={readOnly || !n} onClick={() => setCount(k, n - 1)} aria-label={`Kurangi batang sisi ${name.toLowerCase()}`} data-testid={`bar-${k}-min`}>
                  <Minus className="h-3.5 w-3.5" aria-hidden />
                </button>
                <span className="w-5 text-center font-bold tabular-nums text-slate-900" data-testid={`bar-${k}`}>
                  {n}
                </span>
                <button type="button" className={`${btnGhostSm} !h-9 !w-9 !p-0`} disabled={readOnly} onClick={() => setCount(k, n + 1)} aria-label={`Tambah batang sisi ${name.toLowerCase()}`} data-testid={`bar-${k}-plus`}>
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-[0.6875rem] text-slate-500" data-testid="bar-info">
        4 sudut + {list.length} batang. Ukuran begel <b className="tabular-nums text-slate-900">{cm(bw)} × {cm(bh)} cm</b> di beton {cm(w)} × {cm(h)} cm.{readOnly ? '' : ' Seret batang untuk memindah, klik garis begel untuk menambah.'}
      </p>
      {msg && (
        <p role="alert" className="text-xs font-semibold text-red-700">
          {msg}
        </p>
      )}
      {!readOnly && (sel != null || spec.at) && (
        <div className="flex flex-wrap gap-2">
          {sel != null && sel < list.length && (
            <button type="button" className={btnGhostSm} onClick={() => save(list.filter((_, j) => j !== sel)) && setSel(null)} data-testid="bar-remove">
              <Trash2 className="h-3.5 w-3.5" aria-hidden /> Hapus batang
            </button>
          )}
          {spec.at && (
            <button type="button" className={btnGhostSm} onClick={() => { setSel(null); setMsg(''); onChange(undefined); }} data-testid="bar-auto">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Letak otomatis
            </button>
          )}
        </div>
      )}
    </div>
  );
}
