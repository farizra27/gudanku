'use client';
/** Pemipaan di 3D: seret sisi pipa, elevasinya, sudut tambahan, ball valve, dan alat pemipaan; jalur ujung awal ke tujuan disorot. */
import React from 'react';
import type { RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, layoutSite } from '@/lib/rab/rabPlan';
import { floorWallH } from '@/lib/rab/rabElevation';
import { WALL_FIXTURES } from '@/lib/rab/rabFixture';
import { elevRange, wallOd } from '@/lib/rab/rabPlumbing';
import type { Pt } from '@/lib/rab/rabGeom';
import { houseOf } from '@/lib/rab/rabPipeRoute';
import { pipeNetOf, wallPoint, type NetFit, type NetPath, type PipeKnot, type ValveSpot } from '@/lib/rab/rabPipeNet';
import { patchValve, valveEdit, type PipeCut, type PipeRun, type V3 } from '@/lib/rab/rabPipeShift';
import { crossOf, padBox, pipeBoxes, type BoxPart } from '@/lib/rab/rabPipeBox';
import { knotAxes, knotKey, partOf, previewKnot, runKey, runView, shiftCheck, snapShift, tryAddCut, tryMove, tryMoveBox, tryMoveKnot, trySlideCut, tryValve, VALVE_EDGE, valveBlock, type RunView } from '@/lib/rab/rabPipeDrag';
import { accFloor, accLabel, accOf, accZ, hasZ, marginsOf, putAcc, snapAcc, snapAccZ, zLinked, type Acc, type AccSpot } from '@/lib/rab/rabPipeSnap';
import { rabUid } from '@/lib/rab/rabStore';
import { useWindowDrag } from './RosterTools';
import { onAxis, onLevel, onPlane, onWall } from './pipe3dMath';
import type { WallCam, WallShapeHandle } from './WallShape3D';

const INK = '#0369a1';
const BAD = '#b91c1c';
const HOT = '#f59e0b';
const cm = (m: number) => (Math.round(m * 1000) / 10).toLocaleString('id-ID', { maximumFractionDigits: 1 });
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const near = (p: V3, q: V3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.02;

type Live =
  | { m: 'SIDE' | 'UP'; g: number[]; d: V3; hint: string; bad: string | null; knee: string | null }
  | { m: 'KNOT'; n: PipeKnot; g: V3; to: ReturnType<typeof previewKnot> | null }
  | { m: 'BOX'; p: BoxPart; g: number[]; d: V3 }
  | { m: 'PAD'; p: BoxPart; side: number; g: number[]; v: number }
  | { m: 'CUT'; c: PipeCut; g: number[]; at: number }
  | { m: 'VALVE'; to: { room: string; side: number; off: number; out: boolean; z: number } | null; bad: string | null }
  | { m: 'TOWER'; t: number; at: V3 }
  | { m: 'ACC' | 'ACCZ'; g: number[]; spot: AccSpot; z: number; hint: string; lines: [Pt, Pt][]; moved: boolean };

export const Pipe3D = React.forwardRef<WallShapeHandle, { site: RabSiteModel; sel: string; path: NetPath | null; more?: string[]; at?: V3 | null; mobile?: boolean; onSite: (s: RabSiteModel) => void; onSelect: (key: string) => void; onError: (t: string) => void; requestDraw: () => void }>(function Pipe3D({ site, sel, path, more = [], at: picked = null, mobile, onSite, onSelect, onError, requestDraw }, ref) {
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [live, setLive] = React.useState<Live | null>(null);
  const liveRef = React.useRef<Live | null>(null);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, sel, site]);
  const svgRef = React.useRef<SVGSVGElement>(null);
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, []);
  const put = (l: Live | null) => {
    liveRef.current = l;
    setLive(l);
  };
  const net = pipeNetOf(site);
  const pos = React.useMemo(() => layoutSite(site), [site]);
  const h = houseOf(site);
  const k = drawWallT(site) / 2;

  const run: PipeRun | null = net.runs.find((r) => runKey(r) === sel) ?? null;
  const segs = run ? net.segs.filter((s) => s.run === run.id) : [];
  const big = segs.length ? segs.reduce((a, s) => (Number(s.inch) > Number(a.inch) ? s : a)) : null;
  const view: RunView | null = run ? runView(net, run) : null;
  const knots = net.knots.filter((n) => (sel === knotKey(n) || (run && n.runs.includes(run.id))) && knotAxes(net, n).length > 0);
  const mid: V3 = run ? [(run.a[0] + run.b[0]) / 2, (run.a[1] + run.b[1]) / 2, (run.a[2] + run.b[2]) / 2] : [0, 0, 0];
  const valve: NetFit | null = sel.startsWith('V|') ? (net.fits.find((f) => f.type === 'VALVE' && f.key === sel.slice(2)) ?? null) : null;
  const acc: Acc | null = accOf(site, sel);
  const cuts = net.cuts.filter((c) => sel === `C|${c.id}` || (run && (near(c.at, run.a) || near(c.at, run.b))));
  const accBase = (o: Acc, x: number, y: number) => {
    const f = accFloor(o);
    const z = h.finish(f, x, y);
    return Number.isFinite(z) && z > -50 ? z : (h.base.get(f) ?? 0);
  };
  const valveBase = (s: Pick<ValveSpot, 'room'>) => {
    const r = site.rooms.find((x) => x.id === s.room);
    return r ? (h.base.get(floorKey(r)) ?? 0) + (Number(r.peil) || 0) : 0;
  };
  const valveLocked = site.universal?.valve_z != null && !(valve && valveEdit(site, valve.key!)?.z_free);

  const read = (e: { clientX: number; clientY: number }, m: Live['m'], c?: PipeCut): number[] | null => {
    if (!cam) return null;
    const r = cam.ray(e.clientX, e.clientY);
    const one = (v: number | null) => (v == null ? null : [v]);
    if (m === 'UP') return one(onAxis(r, mid, [0, 0, 1]));
    if (m === 'CUT' && c) return one(onAxis(r, c.at, [c.ax === 0 ? 1 : 0, c.ax === 1 ? 1 : 0, c.ax === 2 ? 1 : 0]));
    if (m === 'SIDE' && run) {
      if (run.ax !== 2) return one(onAxis(r, mid, run.ax === 0 ? [0, 1, 0] : [1, 0, 0]));
      const L = Math.hypot(...r.d) || 1;
      if (Math.abs(r.d[2]) / L > 0.12) return onLevel(r, mid[2]);
      // Pandangan mendatar: hanya sumbu yang terlihat melintang layar.
      const x = Math.abs(r.d[0]) < Math.abs(r.d[1]);
      const v = onAxis(r, mid, x ? [1, 0, 0] : [0, 1, 0]);
      return v == null ? null : [mid[0] + (x ? v : 0), mid[1] + (x ? 0 : v)];
    }
    if (m === 'ACC' && acc) {
      const o = acc.f ?? acc.q;
      return onLevel(r, accBase(acc, o.x, o.y) + (acc.f && hasZ(acc) ? accZ(site, acc) : 0.2));
    }
    if (m === 'ACCZ' && acc) {
      const o = acc.f ?? acc.q;
      return one(onAxis(r, [o.x, o.y, 0], [0, 0, 1]));
    }
    return null;
  };

  /** Letak kursor untuk belokan: di bidang kedua arah geseran yang bebas. */
  const readKnot = (e: { clientX: number; clientY: number }, n: PipeKnot): V3 | null => {
    if (!cam) return null;
    const r = cam.ray(e.clientX, e.clientY);
    const free = knotAxes(net, n);
    const lock = ([0, 1, 2] as const).filter((x) => !free.includes(x));
    // Tiga arah bebas: bidang yang paling menghadap kamera, mendatar lebih dulu.
    const ax = lock.length === 1 ? lock[0] : Math.abs(r.d[2]) / (Math.hypot(...r.d) || 1) > 0.35 ? 2 : Math.abs(r.d[0]) > Math.abs(r.d[1]) ? 0 : 1;
    const p = free.length > 1 ? onPlane(r, n.at, ax) : null;
    if (p) return p;
    // Bidangnya terlihat dari samping, atau hanya satu arah: ikuti sumbu yang paling melintang layar.
    const x = [...free].sort((a, b) => Math.abs(r.d[a]) - Math.abs(r.d[b]))[0];
    const v = x == null ? null : onAxis(r, n.at, [x === 0 ? 1 : 0, x === 1 ? 1 : 0, x === 2 ? 1 : 0]);
    return v == null ? null : (n.at.map((c, i) => (i === x ? c + v : c)) as V3);
  };

  const boxMid = (p: BoxPart): V3 => [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2, (p.a[2] + p.b[2]) / 2];
  const unit = (k: number): V3 => [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0];
  /** Letak kursor untuk pembungkus: badan di bidang melintangnya, atau satu sisi di sumbunya. */
  const readBox = (e: { clientX: number; clientY: number }, p: BoxPart, side?: number): number[] | null => {
    if (!cam) return null;
    const r = cam.ray(e.clientX, e.clientY);
    const c = boxMid(p);
    if (side != null) {
      const v = onAxis(r, c, unit(crossOf(p.ax)[side >> 1]));
      return v == null ? null : [v];
    }
    if (p.ax === 2 && Math.abs(r.d[2]) / (Math.hypot(...r.d) || 1) > 0.12) return onLevel(r, c[2]);
    const x = p.ax === 1 || (p.ax === 2 && Math.abs(r.d[0]) < Math.abs(r.d[1]));
    const v = onAxis(r, c, unit(x ? 0 : 1));
    return v == null ? null : x ? [v, 0] : [0, v];
  };

  useWindowDrag(
    !!live,
    (e) => {
      const l = liveRef.current;
      if (!l || !cam) return;
      if (l.m === 'BOX') {
        const v = readBox(e, l.p);
        if (v) put({ ...l, d: [Math.round((v[0] - l.g[0]) * 100) / 100, Math.round((v[1] - l.g[1]) * 100) / 100, 0] });
        return;
      }
      if (l.m === 'PAD') {
        const v = readBox(e, l.p, l.side);
        if (v) put({ ...l, v: Math.max(0.02, Math.min(1, Math.round((l.p.pad[l.side] + (v[0] - l.g[0]) * (l.side % 2 ? 1 : -1)) * 100) / 100)) });
        return;
      }
      if (l.m === 'SIDE' || l.m === 'UP') {
        const v = read(e, l.m);
        if (!v || !run || !view || !big) return;
        if (l.m === 'UP') {
          const d: V3 = [0, 0, Math.round((v[0] - l.g[0]) * 100) / 100];
          return put({ ...l, d, hint: '', ...shiftCheck(site, net, run, d) });
        }
        const want: Pt = run.ax === 2 ? [v[0] - l.g[0], v[1] - l.g[1]] : run.ax === 0 ? [0, v[0] - l.g[0]] : [v[0] - l.g[0], 0];
        const s = snapShift(site, net, view, big.floor, want, 0.05);
        const d: V3 = [s.d[0], s.d[1], 0];
        return put({ ...l, d, hint: s.hint, ...shiftCheck(site, net, run, d) });
      }
      if (l.m === 'KNOT') {
        const v = readKnot(e, l.n);
        if (v) put({ ...l, to: previewKnot(site, net, l.n, v.map((x, i) => x - l.g[i]) as V3, l.n.floor, 0.05) });
        return;
      }
      if (l.m === 'CUT') {
        const v = read(e, 'CUT', l.c);
        if (v) put({ ...l, at: Math.max(l.c.lo, Math.min(l.c.hi, Math.round((l.c.at[l.c.ax] + v[0] - l.g[0]) * 100) / 100)) });
        return;
      }
      if (l.m === 'TOWER' && valve?.path) {
        // Titik jalur yang paling dekat dengan kursor di layar.
        const box = svgRef.current?.getBoundingClientRect();
        if (!box) return;
        const zx = box.width > 0 ? (svgRef.current!.clientWidth || box.width) / box.width : 1;
        const [mx, my] = [(e.clientX - box.left) * zx, (e.clientY - box.top) * zx];
        let best: { d: number; t: number; at: V3 } | null = null;
        let s = 0;
        for (let i = 1; i < valve.path.length; i++) {
          const [a, b] = [valve.path[i - 1], valve.path[i]];
          const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
          const n = Math.max(1, Math.ceil(L / 0.03));
          for (let j = 0; j <= n; j++) {
            const at = a.map((x, q) => x + ((b[q] - x) * j) / n) as V3;
            const p = cam.project(...at);
            const d = p ? Math.hypot(p[0] - mx, p[1] - my) : Infinity;
            if (!best || d < best.d) best = { d, t: s + (L * j) / n, at };
          }
          s += L;
        }
        if (best) put({ m: 'TOWER', t: Math.max(0.08, Math.min(s - 0.08, best.t)), at: best.at });
        return;
      }
      if (l.m === 'VALVE' && valve?.spot) {
        const s = valve.spot;
        const home = site.rooms.find((r) => r.id === s.room);
        const w = wallPoint(site, h, s.room, s.side, s.off);
        if (!home || !w) return;
        const f = floorKey(home);
        const o = s.out ? -1 : 1;
        const H = floorWallH(site, f);
        const hit = onWall(site, f, [w.p[0] + w.n[0] * o * (k + 0.05), w.p[1] + w.n[1] * o * (k + 0.05)], cam.ray(e.clientX, e.clientY), pos, valveBase(s), H, k);
        if (!hit) return;
        const len = wallPoint(site, h, hit.room, hit.side, 0)?.len ?? 0;
        if (len < 2 * VALVE_EDGE) return;
        const z = valveLocked ? s.z : snapAccZ(site, null, f, Math.max(0.1, Math.min(H - 0.2, hit.z)), net.fits.filter((x) => x.spot && x.key !== valve.key && x.floor === f).map((x) => ({ z: x.spot!.z, n: 'ball valve' }))).z;
        const to = { room: hit.room, side: hit.side, off: Math.round(Math.max(VALVE_EDGE, Math.min(len - VALVE_EDGE, hit.off)) * 100) / 100, out: hit.out, z };
        return put({ m: 'VALVE', to, bad: valveBlock(site, to) });
      }
      if ((l.m === 'ACC' || l.m === 'ACCZ') && acc) {
        const o = acc.f ?? acc.q;
        const f = accFloor(acc);
        const H = floorWallH(site, f);
        const valves = net.fits.filter((x) => x.spot && x.floor === f).map((x) => ({ z: x.spot!.z, n: 'ball valve' }));
        if (l.m === 'ACCZ') {
          const v = read(e, 'ACCZ');
          if (!v) return;
          const z0 = accZ(site, acc) + v[0] - l.g[0];
          const z = acc.f ? snapAccZ(site, acc, f, Math.max(0.1, Math.min(H - 0.1, z0)), valves) : { z: Math.round(Math.max(elevRange(acc.q)[0], Math.min(elevRange(acc.q)[1], z0)) * 100) / 100, hint: '' };
          return put({ ...l, z: z.z, hint: z.hint, moved: true });
        }
        if (acc.f && WALL_FIXTURES.includes(acc.f.kind) && hasZ(acc)) {
          const hit = onWall(site, f, [o.x, o.y], cam.ray(e.clientX, e.clientY), pos, accBase(acc, o.x, o.y), H, k);
          if (!hit) return;
          const s = snapAcc(site, acc, hit.p, pos, 0.06);
          const z = zLinked(site, acc) ? { z: accZ(site, acc), hint: '' } : snapAccZ(site, acc, f, Math.max(0.1, Math.min(H - 0.1, hit.z)), valves);
          return put({ ...l, spot: s, z: z.z, hint: [s.hint, z.hint].filter(Boolean).join(' · '), lines: s.lines, moved: true });
        }
        const v = read(e, 'ACC');
        if (!v) return;
        const s = snapAcc(site, acc, [o.x + v[0] - l.g[0], o.y + v[1] - l.g[1]], pos, 0.06);
        put({ ...l, spot: s, hint: s.hint, lines: s.lines, moved: true });
      }
    },
    () => {
      const l = liveRef.current;
      put(null);
      if (!l) return;
      const done = (r: { site: RabSiteModel; key?: string } | { error: string }) => {
        if ('error' in r) return onError(r.error);
        onError('');
        onSite(r.site);
        if (r.key) onSelect(r.key);
      };
      if (l.m === 'BOX') {
        if (l.d.some((x) => Math.abs(x) > 0.004)) done(tryMoveBox(site, l.p.id, l.d, rabUid));
      } else if (l.m === 'PAD') {
        if (Math.abs(l.v - l.p.pad[l.side]) > 0.004) done({ site: padBox(site, l.p.id, l.side, l.v) });
      } else if ((l.m === 'SIDE' || l.m === 'UP') && run) {
        if (l.d.some((x) => Math.abs(x) > 0.004)) done(tryMove(site, run, l.d, rabUid()));
      } else if (l.m === 'KNOT') {
        if (l.to && l.to.d.some((x) => Math.abs(x) > 0.004)) done(tryMoveKnot(site, l.n, l.to.d, rabUid));
        else onSelect(knotKey(l.n));
      } else if (l.m === 'CUT') {
        if (Math.abs(l.at - l.c.at[l.c.ax]) > 0.004) done(trySlideCut(site, l.c.id, l.at));
        else onSelect(`C|${l.c.id}`);
      } else if (l.m === 'TOWER' && valve) done({ site: patchValve(site, valve.key!, { t: Math.round(l.t * 1000) / 1000 }) });
      else if (l.m === 'VALVE' && l.to && valve?.spot) done(tryValve(site, valve.key!, valve.spot, { room: l.to.room, side: l.to.side, off: l.to.off, out: l.to.out || undefined, ...(valveLocked ? {} : { z: l.to.z }) }));
      else if ((l.m === 'ACC' || l.m === 'ACCZ') && acc && l.moved) done({ site: putAcc(site, acc, l.m === 'ACC' ? l.spot : null, hasZ(acc) && !zLinked(site, acc) && Math.abs(l.z - accZ(site, acc)) > 0.004 ? l.z : undefined) });
    },
    () => put(null),
  );

  const px = (p: V3) => cam?.project(p[0], p[1], p[2]) ?? null;
  const start = (e: React.PointerEvent, l: Live | null) => {
    if (e.button !== 0 || !l) return;
    e.stopPropagation();
    e.preventDefault();
    onError('');
    put(l);
  };
  const R = mobile ? 13 : 9;
  const none = { touchAction: 'none' as const };
  const line = (pts: V3[], stroke: string, w: number, more: React.SVGProps<SVGPathElement> = {}) => {
    // Bagian di belakang kamera dilewati: garis dipecah pendek-pendek.
    let d = '';
    let on = false;
    pts.forEach((b, i) => {
      const a = pts[Math.max(0, i - 1)];
      const whole = !!px(a) && !!px(b);
      const n = i && !whole ? Math.min(60, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.1)) : 1;
      for (let j = i ? 1 : n; j <= n; j++) {
        const p = px(a.map((x, k) => x + ((b[k] - x) * j) / n) as V3);
        if (p) d += `${on ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
        on = !!p;
      }
    });
    return !!d && <path d={d} fill="none" stroke={stroke} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" {...more} />;
  };
  const text = (p: [number, number] | null, t: string, c = INK, dy = -R * 2.2, id?: string) =>
    p && (
      <text x={p[0]} y={p[1] + dy} textAnchor="middle" fontSize={mobile ? 13 : 12} fontWeight={700} fill={c} stroke="#fff" strokeWidth={3.5} paintOrder="stroke" data-testid={id}>
        {t}
      </text>
    );
  /** Pegangan naik-turun. */
  const upGrip = (p: [number, number] | null, label: string, down: (e: React.PointerEvent) => void, id: string) =>
    p && (
      <g transform={`translate(${p[0]} ${p[1]})`} style={none} className="pointer-events-auto cursor-ns-resize" data-testid={id} aria-label={label} onPointerDown={down}>
        <circle r={R * 1.25} fill="#fff" stroke={INK} strokeWidth={2} />
        <path d={`M0 ${-R * 0.75}V${R * 0.75}M${-R * 0.4} ${-R * 0.35}L0 ${-R * 0.75}L${R * 0.4} ${-R * 0.35}M${-R * 0.4} ${R * 0.35}L0 ${R * 0.75}L${R * 0.4} ${R * 0.35}`} fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </g>
    );

  const drawRun = () => {
    if (!run || !big) return null;
    const mv = live && (live.m === 'SIDE' || live.m === 'UP') ? live : null;
    const d: V3 = mv?.d ?? [0, 0, 0];
    // Pipa buangan digambar miring seperti letak aslinya.
    const [ra, rb] = run.see ?? [run.a, run.b];
    const [a, b] = [add(ra, d), add(rb, d)];
    const m = px([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    const color = mv?.bad ? BAD : INK;
    const floorZ = big.under ? 0 : (h.base.get(big.floor) ?? 0);
    const [pa, pb] = [px(a), px(b)];
    const long = pa && pb ? Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) : 0;
    const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    return (
      <>
        {mv && line([ra, a], color, 1.5, { strokeDasharray: '5 4' })}
        {mv && line([rb, b], color, 1.5, { strokeDasharray: '5 4' })}
        {line([a, b], color, 5, { strokeOpacity: 0.9 })}
        {!mv && !run.lock && (() => {
          // Bagian sampai pertigaan terdekat, yang dihapus "Hapus sisi".
          const [lo, hi] = partOf(net, run, picked?.[run.ax]);
          if (lo < run.a[run.ax] + 0.02 && hi > run.b[run.ax] - 0.02) return null;
          const end = (t: number) => ra.map((x, i) => (i === run.ax ? t : x + ((rb[i] - x) * (t - run.a[run.ax])) / (run.b[run.ax] - run.a[run.ax]))) as V3;
          return line([end(lo), end(hi)], '#38bdf8', 9, { strokeOpacity: 0.85, ...{ 'data-testid': 'pipe3d-part' } });
        })()}
        {!run.lock && line([a, b], '#000', mobile ? 30 : 18, { strokeOpacity: 0, style: none, className: 'pointer-events-auto cursor-move', ...{ 'data-testid': 'pipe3d-side' }, onPointerDown: (e) => {
          const g = read(e, 'SIDE');
          start(e, g && { m: 'SIDE', g, d: [0, 0, 0], hint: '', bad: null, knee: null });
        } })}
        {!run.lock && run.ax !== 2 && !(live && live.m === 'SIDE') && upGrip(long > 90 ? px(at(0.25)) : m && [m[0], m[1] - R * 3.4], 'Naik turunkan pipa', (e) => {
          const g = read(e, 'UP');
          start(e, g && { m: 'UP', g, d: [0, 0, 0], hint: '', bad: null, knee: null });
        }, 'pipe3d-up')}
        {!run.lock && !live && m && long > 40 && (
          <g transform={`translate(${m[0]} ${m[1]})`} style={none} className="pointer-events-auto cursor-pointer" data-testid="pipe3d-add" aria-label="Tambah sudut pipa" onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            e.preventDefault();
            const r = tryAddCut(site, run, rabUid());
            if ('error' in r) return onError(r.error);
            onError('');
            onSite(r.site);
            onSelect(r.key);
          }}>
            <circle r={R} fill="#facc15" stroke="#854d0e" strokeWidth={1.5} />
            <path d={`M${-R * 0.5} 0H${R * 0.5}M0 ${-R * 0.5}V${R * 0.5}`} stroke="#422006" strokeWidth={2} strokeLinecap="round" />
          </g>
        )}
        {mv && text(m, (mv.bad ? `Terhalang ${mv.bad}` : mv.m === 'UP' ? `${cm(a[2] - floorZ)} cm dari ${big.under ? 'muka tanah' : 'lantai'}` : `${cm(Math.hypot(d[0], d[1]))} cm${mv.hint ? ` · ${mv.hint}` : ''}`) + (!mv.bad && mv.knee ? ` · knee menghindari ${mv.knee}` : ''), mv.knee && !mv.bad ? '#b45309' : color, -R * 3.4, 'pipe3d-hint')}
      </>
    );
  };
  const drawCuts = () =>
    cuts.map((c) => {
      const mv = live?.m === 'CUT' && live.c.id === c.id ? live : null;
      const at = mv ? ((c.see ?? c.at).map((x, i) => (i === c.ax ? mv.at : x)) as V3) : (c.see ?? c.at);
      const p = px(at);
      return (
        p && (
          <g key={c.id}>
            <circle cx={p[0]} cy={p[1]} r={R} fill={sel === `C|${c.id}` || mv ? '#facc15' : '#fff'} stroke={INK} strokeWidth={2.5} style={none} className="pointer-events-auto cursor-move" data-testid="pipe3d-cut" aria-label="Sudut pipa tambahan" onPointerDown={(e) => {
              const g = read(e, 'CUT', c);
              start(e, g && { m: 'CUT', c, g, at: c.at[c.ax] });
            }} />
            {mv && text(p, `Geser ${cm(mv.at - c.at[c.ax])} cm`)}
          </g>
        )
      );
    });
  const drawKnots = () =>
    knots
      .filter((n) => (live ? live.m === 'KNOT' && live.n === n : !cuts.some((c) => near(c.at, n.at))))
      .map((n) => {
        const to = live?.m === 'KNOT' ? live.to : null;
        const p = px(add(n.see ?? n.at, to?.d ?? [0, 0, 0]));
        const c = to?.bad ? BAD : INK;
        return (
          p && (
            <g key={knotKey(n)}>
              {to?.lines.map((l, i) => <React.Fragment key={i}>{line(l, c, 4, { strokeOpacity: 0.9 })}</React.Fragment>)}
              <circle cx={p[0]} cy={p[1]} r={R} fill={sel === knotKey(n) || to ? '#facc15' : '#fff'} stroke={c} strokeWidth={2.5} style={none} className="pointer-events-auto cursor-move" data-testid="pipe3d-knot" aria-label={n.arms > 2 ? 'Pertigaan pipa' : 'Sudut pipa'} onPointerDown={(e) => {
                const g = readKnot(e, n);
                start(e, g && { m: 'KNOT', n, g, to: null });
              }} />
              {to && text(p, to.bad ? `Terhalang ${to.bad}` : [`${cm(Math.hypot(...to.d))} cm`, to.hint, to.knee && `knee menghindari ${to.knee}`].filter(Boolean).join(' · '), to.bad ? BAD : to.knee ? '#b45309' : INK, -R * 2.2, 'pipe3d-hint')}
            </g>
          )
        );
      });
  const drawValve = () => {
    if (!valve) return null;
    if (!valve.spot) {
      const at = live?.m === 'TOWER' ? live.at : valve.at;
      const p = px(at);
      return (
        p && (
          <>
            <circle cx={p[0]} cy={p[1]} r={R * 1.4} fill="#38bdf8" fillOpacity={0.25} stroke={INK} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid="pipe3d-valve" aria-label="Geser ball valve" onPointerDown={(e) => start(e, { m: 'TOWER', t: valve.t ?? 0, at: valve.at })} />
            {live?.m === 'TOWER' && text(p, `${cm(live.t)} cm dari tower`)}
          </>
        )
      );
    }
    const to = live?.m === 'VALVE' ? live.to : null;
    const s = to ?? { ...valve.spot, out: !!valve.spot.out };
    const w = wallPoint(site, h, s.room, s.side, s.off);
    if (!w) return null;
    const o = (s.out ? -1 : 1) * (k + 0.03);
    const z = valveBase(s) + s.z;
    const at: V3 = [w.p[0] + w.n[0] * o, w.p[1] + w.n[1] * o, z];
    const p = px(at);
    const bad = live?.m === 'VALVE' ? live.bad : null;
    const edge = (off: number): V3 => [at[0] + w.u[0] * (off - s.off), at[1] + w.u[1] * (off - s.off), z];
    const label = (q: V3, t: string) => {
      const [m, n] = [px([(at[0] + q[0]) / 2, (at[1] + q[1]) / 2, (at[2] + q[2]) / 2]), px(q)];
      return m && n && text(m, t, bad ? BAD : INK, -6);
    };
    return (
      p && (
        <>
          {[edge(k), edge(w.len - k), [at[0], at[1], z - s.z] as V3].map((q, i) => <React.Fragment key={i}>{line([at, q], bad ? BAD : INK, 1.5, { strokeDasharray: '5 4' })}</React.Fragment>)}
          {label(edge(k), cm(s.off - k))}
          {label(edge(w.len - k), cm(w.len - k - s.off))}
          {label([at[0], at[1], z - s.z], cm(s.z))}
          <circle cx={p[0]} cy={p[1]} r={R * 1.4} fill={bad ? '#ef4444' : '#38bdf8'} fillOpacity={0.25} stroke={bad ? BAD : INK} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid="pipe3d-valve" aria-label="Geser ball valve" onPointerDown={(e) => start(e, { m: 'VALVE', to: null, bad: null })} />
          {bad && text(p, `Terhalang ${bad}`, BAD)}
        </>
      )
    );
  };
  const drawAcc = () => {
    if (!acc || acc.q?.kind === 'GROUND_TANK') return null;
    const o = acc.f ?? acc.q;
    const mv = live && (live.m === 'ACC' || live.m === 'ACCZ') && live.moved ? live : null;
    const [x, y] = mv?.m === 'ACC' ? [mv.spot.x, mv.spot.y] : [o.x, o.y];
    const z = mv ? mv.z : accZ(site, acc);
    const b = accBase(acc, x, y);
    const at: V3 = [x, y, b + (hasZ(acc) ? z : 0.05)];
    const p = px(at);
    const m = marginsOf(site, accFloor(acc), pos, [x, y], acc.f && mv?.m === 'ACC' ? { key: acc.key, f: { ...acc.f, rot: mv.spot.rot } } : acc);
    return (
      p && (
        <>
          {mv?.m === 'ACC' && mv.lines.map(([, q], i) => <React.Fragment key={`l${i}`}>{line([at, [q[0], q[1], at[2]]], HOT, 1.5, { strokeDasharray: '6 4' })}</React.Fragment>)}
          {m?.sides.map((s) => {
            const q: V3 = [s.at[0], s.at[1], at[2]];
            const c = px([(x + q[0]) / 2, (y + q[1]) / 2, at[2]]);
            return (
              <g key={s.dir} data-testid="pipe3d-margin">
                {line([at, q], INK, 1.5, { strokeDasharray: '5 4' })}
                {c && text(c, cm(s.d), INK, -5)}
              </g>
            );
          })}
          {hasZ(acc) && (
            <>
              {line([at, [x, y, b]], INK, 1.5, { strokeDasharray: '5 4' })}
              {text(px([x, y, b + z / 2]), cm(z), INK, 0)}
            </>
          )}
          <circle cx={p[0]} cy={p[1]} r={R * 1.5} fill="#38bdf8" fillOpacity={0.25} stroke={INK} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid="pipe3d-acc" aria-label={`Geser ${accLabel(acc)}`} onPointerDown={(e) => {
            const g = read(e, 'ACC') ?? (acc.f && hasZ(acc) ? [0, 0] : null);
            start(e, g && { m: 'ACC', g, spot: { x: o.x, y: o.y, rot: acc.f?.rot }, z: accZ(site, acc), hint: '', lines: [], moved: false });
          }} />
          {hasZ(acc) && !zLinked(site, acc) && live?.m !== 'ACC' && upGrip([p[0], p[1] - R * 3.6], `Elevasi ${accLabel(acc)}`, (e) => {
            const g = read(e, 'ACCZ');
            start(e, g && { m: 'ACCZ', g, spot: { x: o.x, y: o.y, rot: acc.f?.rot }, z: accZ(site, acc), hint: '', lines: [], moved: false });
          }, 'pipe3d-accz')}
          {mv?.hint && text(p, mv.hint, '#b45309', -R * 2.4, 'pipe3d-hint')}
        </>
      )
    );
  };
  const drawBox = () => {
    if (!sel.startsWith('B|')) return null;
    const id = sel.slice(2);
    const list = pipeBoxes(live?.m === 'PAD' ? padBox(site, id, live.side, live.v) : site).filter((p) => p.id === id);
    const d: V3 = live?.m === 'BOX' ? live.d : [0, 0, 0];
    return list.map((p) => {
      const c = (i: number): V3 => add([i & 1 ? p.b[0] : p.a[0], i & 2 ? p.b[1] : p.a[1], i & 4 ? p.b[2] : p.a[2]], d);
      const m = add(boxMid(p), d);
      const [e0, e1] = [0, 1].map((t) => m.map((x, k) => (k === p.ax ? (t ? p.b[k] : p.a[k]) : x)) as V3);
      const src = pipeBoxes(site).find((q) => q.id === id && q.floor === p.floor) ?? p;
      return (
        <g key={p.floor} data-testid="pipe3d-box">
          {[[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]].map(([i, j]) => (
            <React.Fragment key={`${i}${j}`}>{line([c(i), c(j)], INK, 2)}</React.Fragment>
          ))}
          {line([e0, e1], '#000', mobile ? 40 : 30, {
            strokeOpacity: 0,
            style: none,
            className: 'pointer-events-auto cursor-move',
            ...{ 'data-testid': 'pipe3d-box-body' },
            onPointerDown: (e) => {
              const g = readBox(e, src);
              start(e, g && { m: 'BOX', p: src, g, d: [0, 0, 0] });
            },
          })}
          {live?.m !== 'BOX' &&
            [0, 1, 2, 3].map((i) => {
              const k = crossOf(p.ax)[i >> 1];
              const q = px(m.map((x, a) => (a === k ? (i % 2 ? p.b[a] : p.a[a]) : x)) as V3);
              return (
                q && (
                  <circle key={i} cx={q[0]} cy={q[1]} r={R * 0.85} fill={live?.m === 'PAD' && live.side === i ? '#facc15' : '#fff'} stroke={INK} strokeWidth={2.5} style={none} className="pointer-events-auto cursor-move" data-testid={`pipe3d-box-side-${i}`} aria-label="Tarik sisi pembungkus" onPointerDown={(e) => {
                    const g = readBox(e, src, i);
                    start(e, g && { m: 'PAD', p: src, side: i, g, v: src.pad[i] });
                  }} />
                )
              );
            })}
          {live?.m === 'BOX' && text(px(m), `Geser ${cm(Math.hypot(d[0], d[1]))} cm`)}
          {live?.m === 'PAD' && text(px(m), `${cm(live.v)} cm dari pipa`)}
        </g>
      );
    });
  };
  const ends = path && !live ? ([[path.pts[0], path.from], [path.pts[path.pts.length - 1], path.to]] as const) : [];
  return (
    <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-10 h-full w-full" data-testid="pipe3d" data-sel={sel}>
      {path && !live && line(path.pts, '#fff', Math.max(7, wallOd(big?.inch ?? '0.5') * 60), { strokeOpacity: 0.7 })}
      {path && !live && line(path.pts, HOT, 4.5, { strokeOpacity: 0.95, ...{ 'data-testid': 'pipe3d-path' } })}
      {ends.map(([q, t], i) => {
        const p = px(q as V3);
        return (
          p && (
            <g key={i}>
              <circle cx={p[0]} cy={p[1]} r={R * 0.6} fill={i ? '#16a34a' : HOT} stroke="#fff" strokeWidth={2} />
              {text(p, `${i ? 'Tujuan' : 'Awal'}: ${t}`, i ? '#166534' : '#b45309', i ? R * 2.2 : -R * 1.4)}
            </g>
          )
        );
      })}
      {net.runs.filter((r) => more.includes(runKey(r))).map((r) => (
        <React.Fragment key={r.id}>{line([r.a, r.b], INK, 5, { strokeOpacity: 0.9, ...{ 'data-testid': 'pipe3d-more' } })}</React.Fragment>
      ))}
      {drawRun()}
      {drawBox()}
      {drawCuts()}
      {drawKnots()}
      {drawValve()}
      {drawAcc()}
    </svg>
  );
});
