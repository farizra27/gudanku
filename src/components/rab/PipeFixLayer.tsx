'use client';
/** Alat pemipaan di denah (kran, shower, WC, pompa, floor drain, …): klik untuk memilih, seret untuk memindahkan. Alat dinding menyusuri / pindah dinding seperti saklar. */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import type { Prim, Rect } from '@/lib/rab/rabPlan';
import type { Pt } from '@/lib/rab/rabGeom';
import { marginsOf, PIPE_FURN, putAcc, snapAcc, type Acc, type AccSnap } from '@/lib/rab/rabPipeSnap';
import { furnitureName } from '@/lib/rab/rabFurnitureName';
import { furnBox, furniturePrims1 } from '@/lib/rab/rabFurniture';
import { BURIED_KINDS, POINT_LABEL, sanBox, sanPrims } from '@/lib/rab/rabPlumbing';

/** Ukuran minimal area klik (m). */
const MIN_HIT = 0.34;

const nf = (m: number) => Math.round(m * 100).toLocaleString('id-ID');

export function PipeFixLayer({
  site,
  floor,
  ground,
  lowest,
  pos,
  toWorld,
  k,
  selected,
  readOnly,
  disabled,
  renderSymbol,
  onSelect,
  onSite,
}: {
  site: RabSiteModel;
  floor: number;
  /** Tab Ground: furnitur disembunyikan, titik tertanam ikut tampil. */
  ground: boolean;
  lowest: boolean;
  pos: Map<string, Rect>;
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  k: number;
  /** "F|id" furnitur atau "P|id" titik pemipaan. */
  selected: string | null;
  readOnly?: boolean;
  disabled?: boolean;
  renderSymbol: (p: Prim, i: number) => React.ReactNode;
  /** tap = diklik tanpa digeser (buka pengaturannya). */
  onSelect: (key: string, tap: boolean) => void;
  onSite: (next: RabSiteModel) => void;
}) {
  type Live = { key: string; grab: Pt; spot: AccSnap; moved: boolean };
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
  const list: Acc[] = [
    ...(ground ? [] : (site.furniture || []).filter((f) => (f.floor ?? 1) === floor && PIPE_FURN.includes(f.kind)).map((f) => ({ key: `F|${f.id}`, f }))),
    ...(site.plumbing?.points || []).filter((q) => q.floor === floor && (ground || !lowest || !BURIED_KINDS.includes(q.kind))).map((q) => ({ key: `P|${q.id}`, q })),
  ];
  const size = (o: Acc) => {
    if (o.f) return furnBox(o.f);
    const b = sanBox(o.q);
    const a = ((Number(o.q.rot) || 0) * Math.PI) / 180;
    const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
    return { w: b.w * c + b.l * s, h: b.w * s + b.l * c };
  };
  // Alat kecil di atas alat besar supaya tetap bisa diambil.
  const items = list.map((o) => ({ o, b: size(o) })).sort((a, b) => b.b.w * b.b.h - a.b.w * a.b.h);
  return (
    <g data-testid="pipe-fix-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {items.map(({ o, b }) => {
        const base = o.f ?? o.q;
        const mv = live?.moved && live.key === o.key ? live.spot : null;
        const cx = mv?.x ?? base.x;
        const cy = mv?.y ?? base.y;
        const on = selected === o.key;
        const box = mv && o.f ? furnBox({ ...o.f, ...mv }) : b;
        const w = Math.max(MIN_HIT, box.w);
        const h = Math.max(MIN_HIT, box.h);
        const name = o.f ? furnitureName(site, o.f, pos) : POINT_LABEL[o.q.kind];
        return (
          <g key={o.key}>
            {mv && <g pointerEvents="none">{(o.f ? furniturePrims1({ ...o.f, ...mv }) : sanPrims({ ...o.q, x: cx, y: cy })).map(renderSymbol)}</g>}
            <rect
              x={cx - w / 2}
              y={cy - h / 2}
              width={w}
              height={h}
              rx={0.05}
              fill="#0ea5e9"
              fillOpacity={mv ? 0.25 : on ? 0.15 : 0}
              stroke="#0369a1"
              strokeOpacity={on || mv ? 1 : 0}
              strokeWidth={0.02 * k}
              pointerEvents={disabled ? 'none' : 'all'}
              className={readOnly ? 'cursor-pointer' : 'cursor-move'}
              data-testid="pipe-fix-hit"
              data-fix={o.key}
              data-kind={base.kind}
              aria-label={name}
              onPointerDown={(e) => {
                if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
                e.stopPropagation();
                onSelect(o.key, false);
                try {
                  (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                } catch {
                  /* sentuhan tiruan (tahan lalu geser) tidak bisa ditangkap */
                }
                put({ key: o.key, grab: at(e), spot: { x: base.x, y: base.y, lines: [], hint: '' }, moved: false });
              }}
              onPointerMove={(e) => {
                const v = ref.current;
                if (!v || v.key !== o.key || readOnly) return;
                const p = at(e);
                if (!v.moved && Math.hypot(p[0] - v.grab[0], p[1] - v.grab[1]) < 0.04 * k) return;
                put({ ...v, moved: true, spot: snapAcc(site, o, [base.x + p[0] - v.grab[0], base.y + p[1] - v.grab[1]], pos, 0.07 * k) });
              }}
              onPointerUp={() => {
                const v = ref.current;
                put(null);
                if (!v) return;
                if (!v.moved) onSelect(o.key, true);
                else if (v.spot.x !== base.x || v.spot.y !== base.y || (o.f && (v.spot.rot || 0) !== (o.f.rot || 0))) onSite(putAcc(site, o, v.spot));
              }}
              onPointerCancel={() => put(null)}
            >
              <title>{name}</title>
            </rect>
            {(mv || on) && !disabled && (
              <g pointerEvents="none">
                {mv?.lines.map(([a, q], i) => (
                  <line key={i} x1={a[0]} y1={a[1]} x2={q[0]} y2={q[1]} stroke="#f59e0b" strokeWidth={0.018 * k} strokeDasharray={`${0.08 * k} ${0.05 * k}`} />
                ))}
                {/* Jarak ke muka dinding: tetap tampil selama alat terpilih. */}
                {marginsOf(site, floor, pos, [cx, cy], o.f && mv ? { key: o.key, f: { ...o.f, rot: mv.rot } } : o)?.sides.map((m) => {
                  const flat = m.dir === 'kiri' || m.dir === 'kanan';
                  return (
                    <g key={m.dir} data-testid="pipe-fix-margin">
                      <line x1={cx} y1={cy} x2={m.at[0]} y2={m.at[1]} stroke="#0369a1" strokeWidth={0.014 * k} strokeDasharray={`${0.06 * k} ${0.04 * k}`} />
                      <text x={(cx + m.at[0]) / 2} y={(cy + m.at[1]) / 2} dx={flat ? 0 : 0.05 * k} dy={flat ? -0.04 * k : 0.05 * k} textAnchor={flat ? 'middle' : 'start'} fontSize={0.12 * k} fontWeight={700} fill="#0369a1" stroke="#fff" strokeWidth={0.035 * k} paintOrder="stroke">
                        {nf(m.d)}
                      </text>
                    </g>
                  );
                })}
                <text x={cx} y={cy - h / 2 - 0.12 * k} fontSize={0.14 * k} fontWeight={700} textAnchor="middle" fill={mv?.hint ? '#b45309' : '#0369a1'} stroke="#fff" strokeWidth={0.04 * k} paintOrder="stroke" data-testid="pipe-fix-hint">
                  {mv?.hint || name}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}
