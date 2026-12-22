'use client';
/** Update 22 Des: saklar, stopkontak, Rumah MCB & meteran di denah — klik untuk memilih, seret menyusuri/pindah dinding. Plus tampak dinding (geser kiri-kanan & elevasi). */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import { roomPolyOf, type Rect } from '@/lib/rab/rabPlan';
import type { Pt } from '@/lib/rab/rabGeom';
import { deviceLabel, deviceSize, elecSymbol, gangOf, panelMcbs, sideFrame, zRange, type PlacedElec } from '@/lib/rab/rabElec';
import { parentElecZ } from '@/lib/rab/rabUniversal';
import { moveDevice, patchDevice, sideHoles, snapDevice, type DeviceSpot } from '@/lib/rab/rabElecEdit';
import { floorWallH } from '@/lib/rab/rabElevation';
import type { Prim } from '@/lib/rab/rabPlan';

export function ElecLayer({
  site,
  items,
  pos,
  toWorld,
  k,
  selected,
  readOnly,
  disabled,
  symbols,
  renderSymbol,
  onSelect,
  onSite,
}: {
  site: RabSiteModel;
  items: PlacedElec[];
  pos: Map<string, Rect>;
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  k: number;
  selected: string | null;
  readOnly?: boolean;
  disabled?: boolean;
  symbols?: boolean;
  renderSymbol: (p: Prim, i: number) => React.ReactNode;
  onSelect: (p: PlacedElec) => void;
  onSite: (next: RabSiteModel) => void;
}) {
  type Live = { p: PlacedElec; from: Pt; spot: DeviceSpot | null; moved: boolean };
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
  return (
    <g data-testid="elec-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {items.map((p) => {
        const mv = live?.moved && live.p.d.id === p.d.id ? live.spot : null;
        const q: PlacedElec = mv ? { ...p, x: mv.p[0], y: mv.p[1], n: mv.n, u: [mv.n[1], -mv.n[0]] } : p;
        const on = p.d.id === selected;
        const c: Pt = [q.x + q.n[0] * 0.08, q.y + q.n[1] * 0.08];
        return (
          <g key={p.d.id}>
            {(symbols || mv) && <g pointerEvents="none">{elecSymbol(q).map(renderSymbol)}</g>}
            <circle
              cx={c[0]}
              cy={c[1]}
              r={0.17}
              fill="#0ea5e9"
              fillOpacity={on || mv ? 0.28 : 0}
              stroke="#0369a1"
              strokeOpacity={on || mv ? 1 : 0}
              strokeWidth={0.02 * k}
              className={readOnly ? 'cursor-pointer' : 'cursor-move'}
              data-testid="elec-hit"
              data-elec={p.d.id}
              data-kind={p.d.kind}
              aria-label={deviceLabel(p.d)}
              onPointerDown={(e) => {
                if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
                e.stopPropagation();
                onSelect(p);
                if (readOnly) return;
                try {
                  (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                } catch {
                  /* sentuhan tiruan tidak bisa ditangkap */
                }
                put({ p, from: at(e), spot: null, moved: false });
              }}
              onPointerMove={(e) => {
                const v = ref.current;
                if (!v || v.p.d.id !== p.d.id) return;
                const w = at(e);
                if (!v.moved && Math.hypot(w[0] - v.from[0], w[1] - v.from[1]) < 0.04 * k) return;
                put({ ...v, moved: true, spot: snapDevice(site, p.d, p.room, w, pos) });
              }}
              onPointerUp={() => {
                const v = ref.current;
                put(null);
                if (v?.moved && v.spot) onSite(moveDevice(site, v.p.d.id, v.spot));
              }}
              onPointerCancel={() => put(null)}
            />
          </g>
        );
      })}
      {live?.moved && live.spot && (
        <text x={live.spot.p[0]} y={live.spot.p[1] - 0.32 * k} fontSize={0.14 * k} fontWeight={700} textAnchor="middle" fill="#0369a1" stroke="#fff" strokeWidth={0.04 * k} paintOrder="stroke" pointerEvents="none" data-testid="elec-hint">
          {live.spot.hint}
        </text>
      )}
    </g>
  );
}

const nf = (v: number) => (Math.round(v * 10) / 10).toLocaleString('id-ID');

/** Muka satu alat (tampak depan) di koordinat meter, titik tengah (0, 0). */
export function DeviceFace({ site, p }: { site: RabSiteModel; p: PlacedElec }) {
  const [w, h] = [p.w, p.h];
  if (p.d.kind === 'SAKLAR') {
    const n = gangOf(p.d);
    const bw = (w - 0.02) / n;
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.006} fill="#fff" stroke="#475569" strokeWidth={0.004} />
        {Array.from({ length: n }, (_, i) => (
          <rect key={i} x={-w / 2 + 0.01 + i * bw + 0.001} y={-h / 2 + 0.01} width={bw - 0.002} height={h - 0.02} rx={0.003} fill="#f1f5f9" stroke="#94a3b8" strokeWidth={0.002} />
        ))}
      </g>
    );
  }
  if (p.d.kind === 'STOPKONTAK')
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.006} fill="#fff" stroke="#475569" strokeWidth={0.004} />
        <circle r={0.028} fill={p.d.use === 'AC' ? '#dbeafe' : '#f1f5f9'} stroke="#94a3b8" strokeWidth={0.002} />
        <circle cx={-0.0095} r={0.004} fill="#334155" />
        <circle cx={0.0095} r={0.004} fill="#334155" />
      </g>
    );
  if (p.d.kind === 'METER')
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.01} fill="#e2e8f0" stroke="#475569" strokeWidth={0.005} />
        <rect x={-w / 2 + 0.035} y={-h / 2 + 0.04} width={w - 0.07} height={0.06} fill="#a3b18a" />
        <rect x={-0.02} y={h / 2 - 0.1} width={0.04} height={0.06} fill="#1f2937" />
      </g>
    );
  const n = panelMcbs(site, p.d, p.floor).length;
  return (
    <g>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.008} fill="#fff" stroke="#475569" strokeWidth={0.005} />
      <rect x={-w / 2 + 0.025} y={-0.045} width={w - 0.05} height={0.09} fill="#57534e" />
      {Array.from({ length: n }, (_, i) => (
        <rect key={i} x={(i - (n - 1) / 2) * 0.018 - 0.007} y={-0.035} width={0.014} height={0.07} fill="#fafafa" />
      ))}
    </g>
  );
}

/** Tampak depan dinding tempat alat terpilih: seret kiri-kanan (jarak) & atas-bawah (elevasi). */
export function WallElevation({ site, sel, items, pos, readOnly, onSelect, onSite, className }: { site: RabSiteModel; sel: PlacedElec; items: PlacedElec[]; pos: Map<string, Rect>; readOnly?: boolean; onSelect: (id: string) => void; onSite: (next: RabSiteModel) => void; className?: string }) {
  const svg = React.useRef<SVGSVGElement>(null);
  const [live, setLive] = React.useState<{ id: string; off: number; z: number; g: Pt; moved: boolean; hint: string } | null>(null);
  const ref = React.useRef(live);
  const put = (v: typeof live) => {
    ref.current = v;
    setLive(v);
  };
  const r = sel.room;
  const L = sel.len;
  const H = r.area ? Number(r.height) || 3 : floorWallH(site, sel.floor);
  const holes = React.useMemo(() => sideHoles(site, r, sel.d.side, pos), [site, r, sel.d.side, pos]);
  const mates = items.filter((p) => p.room.id === r.id && p.d.side === sel.d.side && !!p.d.out === !!sel.d.out);
  // Arah A→B di layar: kiri→kanan bila searah pandangan dari depan.
  const f = mates[0];
  const flip = React.useMemo(() => {
    const a = snapDir(site, sel, pos);
    return a[0] * sel.u[0] + a[1] * sel.u[1] < 0;
  }, [site, sel, pos]);
  const X = (off: number) => (flip ? L - off : off);
  const px = Math.max((L + 0.7) / 340, (H + 0.7) / 256);
  const vb = [L / 2 - (340 * px) / 2, H / 2 - (256 * px) / 2, 340 * px, 256 * px];
  const at = (e: React.PointerEvent): Pt => {
    const m = svg.current?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [X(p.x), H - p.y];
  };
  const cur = live && live.id === sel.d.id ? { off: live.off, z: live.z } : { off: sel.d.off, z: sel.d.z };
  const dim = (x1: number, y1: number, x2: number, y2: number, text: string, key: string) => (
    <g key={key} pointerEvents="none">
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0284c7" strokeWidth={px} />
      <text x={(x1 + x2) / 2 + (x1 === x2 ? 5 * px : 0)} y={(y1 + y2) / 2 - (x1 === x2 ? -3 : 4) * px} fontSize={10.5 * px} fontWeight={700} textAnchor={x1 === x2 ? 'start' : 'middle'} fill="#0369a1" stroke="#fff" strokeWidth={3 * px} paintOrder="stroke">
        {text}
      </text>
    </g>
  );
  if (!f) return null;
  return (
    <svg ref={svg} viewBox={vb.join(' ')} className={`touch-none select-none ${className || ''}`} data-testid="elec-wall">
      <rect x={0} y={0} width={L} height={H} fill="#fffbeb" stroke="#334155" strokeWidth={2 * px} />
      {holes.map((h, i) => (
        <g key={i} pointerEvents="none">
          <rect x={Math.min(X(h.a), X(h.b))} y={H - h.z1} width={h.b - h.a} height={h.z1 - h.z0} fill="#e2e8f0" stroke="#64748b" strokeWidth={px} />
          <text x={(X(h.a) + X(h.b)) / 2} y={H - (h.z0 + h.z1) / 2} fontSize={11 * px} textAnchor="middle" fill="#475569">
            {h.label}
          </text>
        </g>
      ))}
      {dim(0, H - cur.z, X(cur.off), H - cur.z, nf(X(cur.off) * 100), 'a')}
      {dim(X(cur.off), H - cur.z, L, H - cur.z, nf((L - X(cur.off)) * 100), 'b')}
      {dim(X(cur.off), H, X(cur.off), H - cur.z, nf(cur.z * 100), 'c')}
      {mates.map((p) => {
        const v = live?.id === p.d.id ? live : null;
        const on = p.d.id === sel.d.id;
        const s = deviceSize(p.d, p.d.kind === 'PANEL' ? panelMcbs(site, p.d, p.floor).length : 0);
        const hit = Math.max(16 * px, Math.max(s.w, s.h) / 2 + 4 * px);
        return (
          <g key={p.d.id} transform={`translate(${X(v ? v.off : p.d.off)} ${H - (v ? v.z : p.d.z)})`}>
            <DeviceFace site={site} p={p} />
            <circle
              r={hit}
              fill="#0ea5e9"
              fillOpacity={on ? 0.18 : 0}
              stroke="#0369a1"
              strokeOpacity={on ? 1 : 0}
              strokeWidth={1.2 * px}
              className={readOnly ? 'cursor-pointer' : 'cursor-move'}
              data-testid="elec-wall-hit"
              data-elec={p.d.id}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelect(p.d.id);
                if (readOnly) return;
                try {
                  (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                } catch {
                  /* abaikan */
                }
                const q = at(e);
                put({ id: p.d.id, off: p.d.off, z: p.d.z, g: [q[0] - p.d.off, q[1] - p.d.z], moved: false, hint: '' });
              }}
              onPointerMove={(e) => {
                const c = ref.current;
                if (!c || c.id !== p.d.id) return;
                const q = at(e);
                let off = q[0] - c.g[0];
                let z = q[1] - c.g[1];
                if (!c.moved && Math.hypot(off - p.d.off, z - p.d.z) < 3 * px) return;
                const T = 6 * px;
                const hints: string[] = [];
                // Elevasi yang ikut universal terkunci; alat hanya bergeser kiri-kanan.
                const lock = parentElecZ(site, p.d) != null;
                const others = mates.filter((m) => m.d.id !== p.d.id);
                const ox = [L / 2, ...others.map((m) => m.d.off)].find((c0) => Math.abs(c0 - off) < T);
                const oz = lock ? p.d.z : [p.d.z, ...others.map((m) => m.d.z)].find((c0) => Math.abs(c0 - z) < T);
                if (ox != null) hints.push(ox === L / 2 ? 'Tengah dinding' : 'Sejajar alat lain');
                if (lock) hints.push('Elevasi ikut universal');
                else if (oz != null && oz !== p.d.z) hints.push('Setinggi alat lain');
                off = ox ?? Math.round(off / 0.05) * 0.05;
                z = oz ?? Math.round(z / 0.05) * 0.05;
                const [z0, z1] = zRange(site, r, p.d);
                put({ ...c, moved: true, off: Math.max(s.w / 2, Math.min(L - s.w / 2, off)), z: Math.max(z0, Math.min(z1, z)), hint: hints.join(' · ') });
              }}
              onPointerUp={() => {
                const c = ref.current;
                put(null);
                if (c?.moved) onSite(patchDevice(site, c.id, { off: Math.round(c.off * 1000) / 1000, ...(parentElecZ(site, p.d) == null ? { z: Math.round(c.z * 1000) / 1000 } : {}) }));
              }}
              onPointerCancel={() => put(null)}
            />
          </g>
        );
      })}
      {live?.hint && (
        <text x={L / 2} y={-6 * px} fontSize={11 * px} fontWeight={700} textAnchor="middle" fill="#0369a1">
          {live.hint}
        </text>
      )}
    </svg>
  );
}

/** Arah A→B sisi alat di denah. */
function snapDir(site: RabSiteModel, p: PlacedElec, pos: Map<string, Rect>): Pt {
  const rc = pos.get(p.room.id);
  const f = rc && sideFrame(roomPolyOf(p.room, rc), p.d.side);
  return f ? f.d : p.u;
}
