'use client';
/** Ground tank: isian di tab Pemipaan, pegangan di denah Ground, dan pegangan di 3D & potongan. */
import React from 'react';
import type { RabGroundTank, RabPlumbPoint, RabSiteModel } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { deepTank, patchTank, saveTank, sizeForLiter, sizeTank, tankAbove, tankById, tankCorners, tankQty, tankTop, tankWarnings, tankWorld, type TankEdge } from '@/lib/rab/rabTank';
import { tankShape } from '@/lib/rab/rabPlumbing';
import { useWindowDrag } from './RosterTools';
import type { WallCam, WallShapeHandle } from './WallShape3D';
import { DraftNumber } from './RabUi';

const INK = '#0369a1';
const BAD = '#b91c1c';
const n0 = (v: number) => Math.round(v).toLocaleString('id-ID');
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
const literText = (l: number) => `${n0(l / 10) === '0' ? n0(l) : n0(Math.floor(l / 10) * 10)} liter`;
const sizeText = (q: RabPlumbPoint) => {
  const k = tankShape(q);
  return `${f2(k.w)} × ${f2(k.l)} × ${f2(k.d)} m · ${literText(k.liter)}`;
};
const EDGES: { e: TankEdge; u: number; v: number; label: string }[] = [
  { e: 'L', u: -1, v: 0, label: 'Sisi kiri ground tank' },
  { e: 'R', u: 1, v: 0, label: 'Sisi kanan ground tank' },
  { e: 'T', u: 0, v: -1, label: 'Sisi atas ground tank' },
  { e: 'B', u: 0, v: 1, label: 'Sisi bawah ground tank' },
];
const same = (a: RabPlumbPoint, b: RabPlumbPoint) => a.x === b.x && a.y === b.y && a.w === b.w && a.l === b.l && a.d === b.d && a.rot === b.rot;
const put5 = (v: number, free: boolean) => (free ? Math.round(v * 100) / 100 : Math.round(v * 20) / 20);

// ---------------------------------------------------------------- isian

const lbl = 'flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-600';
const field = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-sm tabular-nums';
const chip = (on: boolean) => `rounded-control border px-2 py-1 text-xs font-semibold ${on ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-600'}`;

export function TankFields({ site, q, readOnly, onPatch }: { site: RabSiteModel; q: RabPlumbPoint; readOnly?: boolean; onPatch: (p: Partial<RabPlumbPoint>) => void }) {
  const k = tankShape(q);
  const n = tankQty(q, tankAbove(site, q));
  const warn = tankWarnings(site, q);
  const set = (p: Partial<RabGroundTank>) => onPatch(patchTank(q, p));
  const num = (label: string, value: number, on: (v: number) => void, lo: number, hi: number, decimals = 0) => (
    <label className={lbl}>
      {label}
      <DraftNumber value={value} decimals={decimals} disabled={readOnly} aria-label={`${label} ground tank`} className={field} onCommit={(v) => on(Math.max(lo, Math.min(hi, v)))} />
    </label>
  );
  const pick = <T extends string>(label: string, value: T, list: [T, string][], on: (v: T) => void) => (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={label}>
      <span className="w-20 text-[11px] font-semibold text-slate-600">{label}</span>
      {list.map(([v, t]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} disabled={readOnly} className={chip(value === v)} data-testid={`tank-${v}`} onClick={() => on(v)}>
          {t}
        </button>
      ))}
    </div>
  );
  return (
    <div className="flex flex-col gap-2" data-testid="tank-fields">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-full text-sm font-semibold text-slate-800" data-testid="tank-liter">
          Isi air {literText(k.liter)}
        </span>
        {[1000, 2000, 3000, 5000].map((l) => (
          <button key={l} type="button" disabled={readOnly} className={chip(false)} data-testid={`tank-l-${l}`} title={`Ubah ukuran supaya memuat ${n0(l)} liter`} onClick={() => onPatch(sizeForLiter(q, l))}>
            {n0(l)} L
          </button>
        ))}
      </div>
      {warn.length > 0 && (
        <p className="rounded-control border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900" data-testid="tank-warn">
          {warn.join('. ')}.
        </p>
      )}
      {pick('Dinding', k.mat, [['BETON', 'Beton bertulang'], ['BATA', 'Bata merah']], (mat) => set({ mat }))}
      {pick('Pelapis dalam', k.finish, [['ACI', 'Plester aci'], ['KERAMIK', 'Keramik']], (finish) => set({ finish }))}
      <div className="grid grid-cols-4 gap-1.5">
        {num('Dinding (cm)', k.wall * 100, (v) => set({ wall: v / 100 }), 10, 40)}
        {num('Dasar (cm)', k.base * 100, (v) => set({ base: v / 100 }), 10, 40)}
        {num('Tutup (cm)', k.lid * 100, (v) => set({ lid: v / 100 }), 8, 30)}
        {num('Lubang (cm)', k.hole[2] * 100, (v) => set({ hole: v / 100 }), 40, 100)}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {num('Besi (mm)', k.bar_d, (v) => set({ bar_d: v }), 6, 16)}
        {num('Jarak besi (cm)', k.bar_s * 100, (v) => set({ bar_s: v / 100 }), 8, 25)}
      </div>
      <p className="text-[11px] text-slate-500" data-testid="tank-qty">
        Galian {f2(n.gali)} m³ · beton {f2(n.beton)} m³ · besi {f2(n.besi)} kg · bekisting {f2(n.form)} m²{n.bata ? ` · bata ${f2(n.bata)} m²` : ''}. Ukuran di atas adalah ukuran luar; isi air dihitung sampai 20 cm di bawah tutup.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- denah

/** Pegangan ground tank terpilih di denah Ground: tarik sisinya, putar. (Badannya digeser lewat PipeFixLayer.) */
export function TankCanvas({ site, id, toWorld, k, disabled, onSite }: { site: RabSiteModel; id: string; toWorld: (x: number, y: number) => { x: number; y: number }; k: number; disabled?: boolean; onSite: (s: RabSiteModel) => void }) {
  const q0 = tankById(site, id);
  const [live, setLive] = React.useState<{ m: TankEdge | 'ROT'; g: [number, number]; cur: RabPlumbPoint } | null>(null);
  const ref = React.useRef(live);
  const put = (l: typeof live) => {
    ref.current = l;
    setLive(l);
  };
  useWindowDrag(
    !!live,
    (e) => {
      const l = ref.current;
      if (!l || !q0) return;
      const w = toWorld(e.clientX, e.clientY);
      if (l.m === 'ROT') {
        const a = (Math.atan2(w.y - q0.y, w.x - q0.x) * 180) / Math.PI + 90;
        const s = e.shiftKey ? 1 : 15;
        const rot = ((Math.round(a / s) * s) % 360 + 360) % 360;
        return put({ ...l, cur: { ...q0, rot: rot || undefined } });
      }
      const E = EDGES.find((x) => x.e === l.m)!;
      const o = tankWorld({ x: 0, y: 0, rot: q0.rot }, E.u, E.v);
      put({ ...l, cur: sizeTank(q0, l.m, (w.x - l.g[0]) * o[0] + (w.y - l.g[1]) * o[1], e.shiftKey) });
    },
    () => {
      const l = ref.current;
      put(null);
      if (l && q0 && !same(l.cur, q0)) onSite(saveTank(site, id, l.cur));
    },
    () => put(null),
  );
  if (!q0) return null;
  const q = live?.cur ?? q0;
  const s = tankShape(q);
  const warn = tankWarnings(site, q);
  const C = tankCorners(q);
  const R = 0.09 * k;
  const ink = warn.length ? BAD : INK;
  const rot = tankWorld(q, 0, -s.l / 2 - 0.42 * k);
  const top = tankWorld(q, 0, -s.l / 2);
  const start = (m: TankEdge | 'ROT') => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const w = toWorld(e.clientX, e.clientY);
    put({ m, g: [w.x, w.y], cur: q0 });
  };
  const low = Math.max(...C.map((c) => c[1]));
  return (
    <g data-testid="tank-layer" data-bad={warn.length ? 1 : 0} pointerEvents={disabled ? 'none' : 'auto'}>
      <polygon points={C.map((c) => c.join(',')).join(' ')} fill={warn.length ? '#ef4444' : '#38bdf8'} fillOpacity={live ? 0.35 : 0.15} stroke={ink} strokeWidth={0.02 * k} pointerEvents="none" />
      <text x={q.x} y={low + 0.24 * k} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" fill={ink} stroke="#fff" strokeWidth={0.035 * k} paintOrder="stroke" pointerEvents="none" data-testid="tank-label">
        {live?.m === 'ROT' ? `${q.rot || 0}°` : sizeText(q)}
      </text>
      {warn.length > 0 && (
        <text x={q.x} y={low + 0.42 * k} fontSize={0.12 * k} fontWeight={700} textAnchor="middle" fill={BAD} stroke="#fff" strokeWidth={0.035 * k} paintOrder="stroke" pointerEvents="none">
          {warn[0]}
        </text>
      )}
      {!disabled && (
        <>
          <line x1={top[0]} y1={top[1]} x2={rot[0]} y2={rot[1]} stroke={INK} strokeWidth={0.015 * k} pointerEvents="none" />
          <circle cx={rot[0]} cy={rot[1]} r={R} fill={live?.m === 'ROT' ? '#facc15' : '#e0f2fe'} stroke={INK} strokeWidth={0.03 * k} className="cursor-grab" data-testid="tank-rot" aria-label="Putar ground tank" onPointerDown={start('ROT')} />
          {EDGES.map(({ e, u, v, label }) => {
            const p = tankWorld(q, (u * s.w) / 2, (v * s.l) / 2);
            return <circle key={e} cx={p[0]} cy={p[1]} r={R} fill={live?.m === e ? '#facc15' : '#fff'} stroke={INK} strokeWidth={0.03 * k} className="cursor-pointer" data-testid={`tank-grip-${e}`} aria-label={label} onPointerDown={start(e)} />;
          })}
        </>
      )}
    </g>
  );
}

// ---------------------------------------------------------------- 3D & potongan

type V3 = [number, number, number];
/** Jarak di sepanjang garis P + t·v yang paling dekat dengan sinar kursor. */
function onAxis(r: { o: V3; d: V3 }, P: V3, v: V3): number | null {
  const L = Math.hypot(...r.d) || 1;
  const d = r.d.map((x) => x / L);
  const w = [P[0] - r.o[0], P[1] - r.o[1], P[2] - r.o[2]];
  const b = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
  if (1 - b * b < 0.02) return null;
  return (b * (d[0] * w[0] + d[1] * w[1] + d[2] * w[2]) - (v[0] * w[0] + v[1] * w[1] + v[2] * w[2])) / (1 - b * b);
}

export const Tank3D = React.forwardRef<WallShapeHandle, { site: RabSiteModel; id: string; mobile?: boolean; onSite: (s: RabSiteModel) => void; requestDraw: () => void }>(function Tank3D({ site, id, mobile, onSite, requestDraw }, ref) {
  type M = TankEdge | 'D' | 'body';
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [live, setLive] = React.useState<{ m: M; g: number[]; cur: RabPlumbPoint } | null>(null);
  const liveRef = React.useRef(live);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, id]);
  const svgRef = React.useRef<SVGSVGElement>(null);
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, []);
  const put = (l: typeof live) => {
    liveRef.current = l;
    setLive(l);
  };
  const q0 = tankById(site, id);
  const z = React.useMemo(() => (q0 ? tankTop(site, q0) : 0), [site, q0]);
  const dir = (u: number, v: number): V3 => {
    const o = tankWorld({ x: 0, y: 0, rot: q0?.rot }, u, v);
    return [o[0], o[1], 0];
  };
  /** Nilai yang diseret untuk satu pegangan, dibandingkan dengan nilai saat mulai. */
  const read = (e: { clientX: number; clientY: number }, m: M): number[] | null => {
    if (!cam || !q0) return null;
    const r = cam.ray(e.clientX, e.clientY);
    if (m === 'D') {
      const t = onAxis(r, [q0.x, q0.y, z], [0, 0, -1]);
      return t == null ? null : [t];
    }
    if (m !== 'body') {
      const E = EDGES.find((x) => x.e === m)!;
      const t = onAxis(r, [q0.x, q0.y, z], dir(E.u, E.v));
      return t == null ? null : [t];
    }
    if (cam.flat) {
      // Potongan: hanya bisa digeser searah gambar.
      const x = onAxis(r, [q0.x, q0.y, z], [1, 0, 0]);
      const y = onAxis(r, [q0.x, q0.y, z], [0, 1, 0]);
      return x == null && y == null ? null : [x ?? 0, y ?? 0];
    }
    if (Math.abs(r.d[2]) < 1e-6) return null;
    const t = (z - r.o[2]) / r.d[2];
    return t > 0 && t < 300 ? [r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t] : null;
  };
  useWindowDrag(
    !!live,
    (e) => {
      const l = liveRef.current;
      const v = l && read(e, l.m);
      if (!l || !v || !q0) return;
      const d = v.map((x, i) => x - l.g[i]);
      const free = e.shiftKey;
      put({ ...l, cur: l.m === 'D' ? deepTank(q0, tankShape(q0).d + d[0], free) : l.m === 'body' ? { ...q0, x: d[0] ? put5(q0.x + d[0], free) : q0.x, y: d[1] ? put5(q0.y + d[1], free) : q0.y } : sizeTank(q0, l.m, d[0], free) });
    },
    () => {
      const l = liveRef.current;
      put(null);
      if (l && q0 && !same(l.cur, q0)) onSite(saveTank(site, id, l.cur));
    },
    () => put(null),
  );
  if (!q0) return null;
  const q = live?.cur ?? q0;
  const s = tankShape(q);
  const C = tankCorners(q);
  const px = (p: Pt, h: number) => cam?.project(p[0], p[1], h) ?? null;
  const T = C.map((c) => px(c, z));
  const B = C.map((c) => px(c, z - s.d));
  const ok = T.every(Boolean) && B.every(Boolean);
  const warn = tankWarnings(site, q);
  const ink = warn.length ? BAD : INK;
  const R = mobile ? 13 : 9;
  const start = (e: React.PointerEvent, m: M) => {
    if (e.button !== 0) return;
    const g = read(e, m);
    if (!g) return;
    e.stopPropagation();
    e.preventDefault();
    put({ m, g, cur: q0 });
  };
  const path = (l: ([number, number] | null)[]) => l.map((p) => p!.join(',')).join(' ');
  const none = { touchAction: 'none' as const };
  const grip = (m: M, p: [number, number] | null, label: string) => p && <rect key={m} x={p[0] - R * 0.8} y={p[1] - R * 0.8} width={R * 1.6} height={R * 1.6} rx={3} fill={live?.m === m ? '#facc15' : '#fff'} stroke={ink} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid={`tank3d-${m}`} aria-label={label} onPointerDown={(e) => start(e, m)} />;
  const mid = px([q.x, q.y], cam?.flat ? z - s.d / 2 : z);
  const deep = px([q.x, q.y], z - s.d);
  const hull = [...T, ...B] as [number, number][];
  return (
    <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-10 h-full w-full" data-testid="tank3d" data-bad={warn.length ? 1 : 0}>
      {ok && mid && deep && (
        <>
          {[0, 1, 2, 3].map((i) => <line key={i} x1={T[i]![0]} y1={T[i]![1]} x2={B[i]![0]} y2={B[i]![1]} stroke={ink} strokeWidth={1.5} strokeDasharray="5 4" />)}
          <polygon points={path(B)} fill="none" stroke={ink} strokeWidth={1.5} strokeDasharray="5 4" />
          {cam?.flat ? (
            <rect x={Math.min(...hull.map((p) => p[0]))} y={Math.min(...hull.map((p) => p[1]))} width={Math.max(1, Math.max(...hull.map((p) => p[0])) - Math.min(...hull.map((p) => p[0])))} height={Math.max(1, Math.max(...hull.map((p) => p[1])) - Math.min(...hull.map((p) => p[1])))} fill={warn.length ? '#ef4444' : '#38bdf8'} fillOpacity={0.12} stroke={ink} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid="tank3d-body" aria-label="Geser ground tank" onPointerDown={(e) => start(e, 'body')} />
          ) : (
            <polygon points={path(T)} fill={warn.length ? '#ef4444' : '#38bdf8'} fillOpacity={0.2} stroke={ink} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid="tank3d-body" aria-label="Geser ground tank" onPointerDown={(e) => start(e, 'body')} />
          )}
          {EDGES.map(({ e, u, v, label }) => {
            // Di potongan hanya sisi yang searah gambar yang bisa ditarik.
            const a = px(tankWorld(q, u * 0.5, v * 0.5), z);
            const c = px([q.x, q.y], z);
            if (cam?.flat && a && c && Math.hypot(a[0] - c[0], a[1] - c[1]) < 4) return null;
            return grip(e, px(tankWorld(q, (u * s.w) / 2, (v * s.l) / 2), cam?.flat ? z - s.d / 2 : z), label);
          })}
          {grip('D', deep, 'Kedalaman ground tank')}
          <text x={deep[0]} y={Math.max(...hull.map((p) => p[1])) + R * 2.4} textAnchor="middle" fontSize={mobile ? 13 : 12} fontWeight={700} fill={ink} stroke="#fff" strokeWidth={3} paintOrder="stroke" data-testid="tank3d-label">
            {sizeText(q)}
            {warn.length ? ` · ${warn[0]}` : ''}
          </text>
        </>
      )}
    </svg>
  );
});
