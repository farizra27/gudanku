'use client';
/** Alat pemipaan di denah (kran, shower, WC, pompa, floor drain, …): klik untuk memilih, seret untuk memindahkan. Alat dinding menyusuri / pindah dinding seperti saklar. */
import React from 'react';
import type { FurnitureKind, RabFurniture, RabPlumbPoint, RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, roomPolyOf, type Prim, type Rect } from '@/lib/rab/rabPlan';
import { pointInPoly, type Pt } from '@/lib/rab/rabGeom';
import { fixtureTol, snapFixture, WALL_FIXTURES } from '@/lib/rab/rabFixture';
import { furnitureName } from '@/lib/rab/rabFurnitureName';
import { furnBox, furniturePrims1 } from '@/lib/rab/rabFurniture';
import { BURIED_KINDS, POINT_LABEL, sanBox, sanPrims } from '@/lib/rab/rabPlumbing';

/** Furnitur yang tersambung pipa: digeser lewat lapisan ini, bukan lapisan furnitur biasa. */
export const PIPE_FURN: FurnitureKind[] = [...WALL_FIXTURES, 'SINK_DAPUR', 'TOWER_AIR'];
/** Ukuran minimal area klik (m). */
const MIN_HIT = 0.34;

type Obj = { key: string; f: RabFurniture; q?: undefined } | { key: string; q: RabPlumbPoint; f?: undefined };
type Spot = { x: number; y: number; rot?: number };

const snap5 = (v: number) => Math.round(v * 20) / 20;
const nf = (m: number) => Math.round(m * 100).toLocaleString('id-ID');

/** Jarak titik ke muka dinding kiri/kanan & atas/bawah terdekat di ruangannya (cm). */
function hintOf(site: RabSiteModel, floor: number, pos: Map<string, Rect>, p: Pt): string {
  const t = drawWallT(site) / 2;
  for (const r of site.rooms) {
    const rc = floorKey(r) === floor ? pos.get(r.id) : undefined;
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    if (!pointInPoly(poly, p[0], p[1])) continue;
    const xs = poly.map((q) => q[0]);
    const ys = poly.map((q) => q[1]);
    const [l, rr, u, d] = [p[0] - Math.min(...xs) - t, Math.max(...xs) - t - p[0], p[1] - Math.min(...ys) - t, Math.max(...ys) - t - p[1]].map((v) => Math.max(0, v));
    return `${l <= rr ? `kiri ${nf(l)}` : `kanan ${nf(rr)}`} · ${u <= d ? `atas ${nf(u)}` : `bawah ${nf(d)}`} cm`;
  }
  return '';
}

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
  type Live = { key: string; grab: Pt; spot: Spot; moved: boolean };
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
  const list: Obj[] = [
    ...(ground ? [] : (site.furniture || []).filter((f) => (f.floor ?? 1) === floor && PIPE_FURN.includes(f.kind)).map((f) => ({ key: `F|${f.id}`, f }))),
    ...(site.plumbing?.points || []).filter((q) => q.floor === floor && (ground || !lowest || !BURIED_KINDS.includes(q.kind))).map((q) => ({ key: `P|${q.id}`, q })),
  ];
  const size = (o: Obj) => {
    if (o.f) return furnBox(o.f);
    const b = sanBox(o.q);
    const a = ((Number(o.q.rot) || 0) * Math.PI) / 180;
    const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
    return { w: b.w * c + b.l * s, h: b.w * s + b.l * c };
  };
  // Alat kecil di atas alat besar supaya tetap bisa diambil.
  const items = list.map((o) => ({ o, b: size(o) })).sort((a, b) => b.b.w * b.b.h - a.b.w * a.b.h);
  const spotAt = (o: Obj, p: Pt): Spot => {
    if (!o.f) return { x: snap5(p[0]), y: snap5(p[1]) };
    if (!WALL_FIXTURES.includes(o.f.kind)) return { x: snap5(p[0]), y: snap5(p[1]), rot: o.f.rot };
    const f = snapFixture(site, { ...o.f, x: p[0], y: p[1] }, pos, fixtureTol(o.f.kind));
    return f.x === p[0] && f.y === p[1] ? { x: snap5(p[0]), y: snap5(p[1]), rot: f.rot } : { x: f.x, y: f.y, rot: f.rot };
  };
  const drop = (o: Obj, s: Spot) => {
    if (o.f) {
      const id = o.f.id;
      onSite({ ...site, furniture: (site.furniture || []).map((f) => (f.id === id ? { ...f, x: s.x, y: s.y, rot: s.rot } : f)) });
    } else {
      const id = o.q.id;
      onSite({ ...site, plumbing: { ...site.plumbing!, points: site.plumbing!.points.map((q) => (q.id === id ? { ...q, x: s.x, y: s.y } : q)) } });
    }
  };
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
                put({ key: o.key, grab: at(e), spot: { x: base.x, y: base.y }, moved: false });
              }}
              onPointerMove={(e) => {
                const v = ref.current;
                if (!v || v.key !== o.key || readOnly) return;
                const p = at(e);
                if (!v.moved && Math.hypot(p[0] - v.grab[0], p[1] - v.grab[1]) < 0.04 * k) return;
                put({ ...v, moved: true, spot: spotAt(o, [base.x + p[0] - v.grab[0], base.y + p[1] - v.grab[1]]) });
              }}
              onPointerUp={() => {
                const v = ref.current;
                put(null);
                if (!v) return;
                if (!v.moved) onSelect(o.key, true);
                else if (v.spot.x !== base.x || v.spot.y !== base.y || (o.f && (v.spot.rot || 0) !== (o.f.rot || 0))) drop(o, v.spot);
              }}
              onPointerCancel={() => put(null)}
            >
              <title>{name}</title>
            </rect>
            {mv && (
              <text x={cx} y={cy - h / 2 - 0.12 * k} fontSize={0.14 * k} fontWeight={700} textAnchor="middle" fill="#0369a1" stroke="#fff" strokeWidth={0.04 * k} paintOrder="stroke" pointerEvents="none" data-testid="pipe-fix-hint">
                {hintOf(site, floor, pos, [cx, cy]) || name}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
