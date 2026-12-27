'use client';

/**
 * Tampak & potongan interaktif: gambar tampak 4 arah dan potongan A–A / B–B dari model 3D yang sama dengan lembar gambar
 * kerja, tetapi isinya bisa diseret. Bukaan & topian digarap di sini; lisplang, roster, arch, kaca sudut & kantilever memakai
 * pegangan 3D yang sudah ada lewat kamera tegak lurus.
 */
import { facadeOf, sideName, trueName } from '@/lib/rab/rabFacing';
import React from 'react';
import { ArrowLeftRight, Maximize2, Minus, MoveVertical, Plus, SlidersHorizontal } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { buildModel3, rostersOf, type Model3 } from '@/lib/rab/rab3d';
import { archItems } from '@/lib/rab/rabArch';
import { cornersOf } from '@/lib/rab/rabCornerGlass';
import { cantGeom, cantWorld } from '@/lib/rab/rabCantilever';
import { fmtElev, setRoomsElevCm } from '@/lib/rab/rabElevation';
import { clashOf, elevHits, FLOOR_H_LIM, floorCuts, leafSize, levelLines, moveOpeningTo, patchTopian, resizeOpeningTo, seenShare, setFloorWallH, setGroundElev, snapTo, type ElevBox, type FloorCut, type LevelLine, type OpeningHit, type TopianHit } from '@/lib/rab/rabElevEdit';
import { floorName } from '@/lib/rab/rabFloors';
import { headHeight } from '@/lib/rab/rabOpeningSize';
import { lispRuns, lispWorld } from '@/lib/rab/rabLisplang';
import { orthoDraw, VIEW_AXES, type OrthoItem, type OrthoResult, type OrthoView } from '@/lib/rab/rabOrtho';
import { floorKey, floorsOf, layoutSite, roomPolyOf } from '@/lib/rab/rabPlan';
import { worldOf } from '@/lib/rab/rabRoster';
import { Arch3D } from './ArchTools';
import { Bath3D, bathAlive } from './BathTools';
import { Tank3D } from './TankTools';
import { Mezz3D } from './MezzTools';
import { Land3D } from './LandTools';
import { LAND_LABEL, landOf, landTop } from '@/lib/rab/rabLand';
import { landPoly } from '@/lib/rab/rabLandGeom';
import { MEZZ_LABEL, mezzBase, mezzCorners, mezzOf } from '@/lib/rab/rabMezz';
import { tankCorners, tanksOf, tankTop } from '@/lib/rab/rabTank';
import { sanBox } from '@/lib/rab/rabPlumbing';
import { hostPt, nichesOf, screensOf } from '@/lib/rab/rabBath';
import { Cant3D } from './CantileverTools';
import { Corner3D } from './CornerGlassTools';
import { Lisplang3D } from './Lisplang3D';
import { Roster3D, useWindowDrag } from './RosterTools';
import type { WallCam, WallShapeHandle } from './WallShape3D';
import { cutsOf, sceneOf } from './workDrawing';

const FACES = ['Depan', 'Belakang', 'Kanan', 'Kiri'];
type Mode = OrthoView | 'A' | 'P';
const modesOf = (site: RabSiteModel): { id: Mode; label: string; title: string }[] => [
  ...(['S', 'U', 'T', 'B'] as const)
    .map((id) => ({ id, label: sideName(facadeOf(site), id), title: `Tampak ${sideName(facadeOf(site), id).toLowerCase()} (${trueName(site, id).toLowerCase()})` }))
    .sort((a, b) => FACES.indexOf(a.label) - FACES.indexOf(b.label)),
  { id: 'A', label: 'Potongan A', title: 'Potongan A - A' },
  { id: 'P', label: 'Potongan B', title: 'Potongan B - B' },
];
const BACK: Record<OrthoView, OrthoView> = { S: 'U', U: 'S', T: 'B', B: 'T' };
const INK = '#0369a1';
const cm = (m: number) => (Math.round(m * 1000) / 10).toLocaleString('id-ID');
const f2 = (m: number) => m.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = (v: number) => Math.round(v * 100) / 100;

type Edge = 'L' | 'R' | 'T' | 'B';
type Drag =
  | { k: 'pan'; at: [number, number]; ox: number; oy: number; moved: boolean }
  | { k: 'op'; hit: OpeningHit; edge: Edge | null; at: [number, number]; box: ElevBox; guide: Guide; bad: string; moved: boolean }
  | { k: 'top'; hit: TopianHit; edge: Edge | null; at: [number, number]; box: ElevBox; moved: boolean }
  | { k: 'level'; line: LevelLine; at: number; z: number; moved: boolean }
  | { k: 'floor'; cut: FloorCut; at: number; z: number; moved: boolean }
  | { k: 'cut'; v: number; moved: boolean };
interface Guide {
  h?: number;
  z?: number;
}

/** Benda proyeksi per denah: dipakai ulang saat hanya arah tampak atau letak potongannya yang berganti. */
interface Scene {
  site: RabSiteModel;
  model: Model3;
  view: OrthoItem[] | null;
  section: OrthoItem[] | null;
}

export function ElevationEditor({ site, floor, mobile, readOnly, locked, selectedOpKey, lispKey, lispDot, rosterId, cornerId, archId, bathId, tankId, mezzId, landId, onSite, onPick, onLisp, onCorner, onClear, detail, onDetail }: {
  site: RabSiteModel;
  floor: number;
  mobile?: boolean;
  readOnly?: boolean;
  /** Lock Edit aktif: penandanya tampil di atas tengah kanvas. */
  locked?: boolean;
  selectedOpKey: string | null;
  lispKey: string | null;
  lispDot: number | null;
  rosterId: string | null;
  cornerId: string | null;
  archId: string | null;
  bathId: string | null;
  tankId: string | null;
  mezzId: string | null;
  landId: string | null;
  onSite: (s: RabSiteModel) => void;
  onPick: (key: string, floor: number) => void;
  onLisp: (key: string, dot: number | null) => void;
  onCorner: (id: string) => void;
  onClear: () => void;
  /** Panel pengaturan lengkap benda terpilih (di kiri bawah) sedang terbuka. */
  detail: boolean;
  onDetail: (v: boolean) => void;
}) {
  const [mode, setMode] = React.useState<Mode>(() => facadeOf(site));
  const [flip, setFlip] = React.useState(false);
  const [all, setAll] = React.useState(false);
  const [note, setNote] = React.useState('');
  const section = mode === 'A' || mode === 'P';
  const cuts = React.useMemo(() => cutsOf(site), [site]);
  /** Letak potongan yang belum disimpan (hanya lihat, atau sedang diseret). */
  const [local, setLocal] = React.useState<{ x?: number; y?: number }>({});
  const at = mode === 'A' ? (local.x ?? cuts.x) : (local.y ?? cuts.y);
  const dirView: OrthoView = mode === 'A' ? 'T' : mode === 'P' ? 'S' : mode;
  const view = section && flip ? BACK[dirView] : dirView;
  const ax = VIEW_AXES[view];
  const cut = section ? at * (ax.d[0] + ax.d[1]) : undefined;

  // ---------------------------------------------------------------- gambar

  const sceneRef = React.useRef<Scene | null>(null);
  const [art, setArt] = React.useState<{ r: OrthoResult; id: string; site: RabSiteModel; model: Model3; ax: typeof ax; cut?: number } | null>(null);
  const [busy, setBusy] = React.useState(true);
  const artId = `${view}|${section ? 'x' : 'v'}`;
  React.useEffect(() => {
    setBusy(true);
    // Setelah layar sempat menggambar hasil seretan; perubahan beruntun hanya menghitung yang terakhir.
    const t = setTimeout(() => {
      let sc = sceneRef.current;
      if (!sc || sc.site !== site) sc = sceneRef.current = { site, model: buildModel3(site, { plaster: true, show: { kolom: true, balok: true, ring: true, gantung: true, cakar: true, sloof: true } }), view: null, section: null };
      const items = section ? (sc.section ??= sceneOf(sc.model, true, true)) : (sc.view ??= sceneOf(sc.model, false, false));
      setArt({ r: orthoDraw(items, view, section ? { cut } : { zMin: -0.01 }), id: artId, site, model: sc.model, ax: VIEW_AXES[view], cut });
      setBusy(false);
    }, 30);
    return () => clearTimeout(t);
  }, [site, view, section, cut, artId]);
  const [vp, setVp] = React.useState<{ k: number; ox: number; oy: number } | null>(null);
  const shown = !!vp;
  const paintRef = React.useRef<HTMLCanvasElement>(null);
  React.useLayoutEffect(() => {
    const el = paintRef.current;
    if (!el || !art) return;
    const { w, h, data } = art.r.img;
    el.width = w;
    el.height = h;
    const g = el.getContext('2d')!;
    const im = g.createImageData(w, h);
    for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
      im.data[j] = data[i];
      im.data[j + 1] = data[i + 1];
      im.data[j + 2] = data[i + 2];
      im.data[j + 3] = data[i] + data[i + 1] + data[i + 2] === 765 ? 0 : 255;
    }
    g.putImageData(im, 0, 0);
  }, [art, shown]);
  const paths = React.useMemo(() => {
    if (!art) return null;
    const p = (k: string) => art.r.lines.filter((l) => l.k === k).map((l) => `M${l.a[0].toFixed(3)} ${l.a[1].toFixed(3)}L${l.b[0].toFixed(3)} ${l.b[1].toFixed(3)}`).join('');
    return { edge: p('EDGE'), thin: p('THIN'), cut: p('CUT'), fills: art.r.fills.map((f) => ({ cut: f.cut, d: f.loops.map((l) => `M${l.map((q) => `${q[0].toFixed(3)} ${q[1].toFixed(3)}`).join('L')}Z`).join('') })) };
  }, [art]);

  // ---------------------------------------------------------------- pandangan (geser & perbesar)

  const boxRef = React.useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState<[number, number]>([0, 0]);
  React.useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const read = () => setSize([el.clientWidth, el.clientHeight]);
    read();
    const ob = new ResizeObserver(read);
    ob.observe(el);
    return () => ob.disconnect();
  }, []);
  const fit = React.useCallback(() => {
    if (!art || !size[0]) return;
    const { h0, h1, z0, z1 } = art.r;
    const [pl, pr, pt, pb] = mobile ? [12, 92, 16, 40] : [40, 190, 30, 56];
    const zb = Math.min(z0, 0);
    const k = Math.max(4, Math.min((size[0] - pl - pr) / (h1 - h0), (size[1] - pt - pb) / (z1 - zb)));
    setVp({ k, ox: pl + (size[0] - pl - pr - (h1 - h0) * k) / 2 - h0 * k, oy: pt + (size[1] - pt - pb - (z1 - zb) * k) / 2 + z1 * k });
  }, [art, size, mobile]);
  const fitted = React.useRef('');
  React.useLayoutEffect(() => {
    const id = art && size[0] ? `${art.id}|${size.join('x')}` : '';
    if (!id || fitted.current === id) return;
    fitted.current = id;
    fit();
  }, [art, size, fit]);
  const X = (h: number) => vp!.ox + h * vp!.k;
  const Y = (z: number) => vp!.oy - z * vp!.k;
  const rel = React.useCallback((e: { clientX: number; clientY: number }): [number, number] => {
    const b = boxRef.current!.getBoundingClientRect();
    // Koordinat CSS, supaya cocok juga saat Skala UI aktif.
    const s = b.width ? boxRef.current!.clientWidth / b.width : 1;
    return [(e.clientX - b.left) * s, (e.clientY - b.top) * s];
  }, []);
  const toM = (p: [number, number]): [number, number] => [(p[0] - vp!.ox) / vp!.k, (vp!.oy - p[1]) / vp!.k];
  const zoomAt = React.useCallback((p: [number, number], f: number) => {
    setVp((v) => {
      if (!v) return v;
      const k = Math.max(4, Math.min(600, v.k * f));
      const q = k / v.k;
      return { k, ox: p[0] - (p[0] - v.ox) * q, oy: p[1] - (p[1] - v.oy) * q };
    });
  }, []);
  React.useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(rel(e), Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)));
    };
    // Dua jari: perbesar & geser. Satu jari ditangani pointer event.
    let pinch: { d: number; m: [number, number] } | null = null;
    const two = (e: TouchEvent) => {
      const [a, b] = [rel(e.touches[0]), rel(e.touches[1])];
      return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as [number, number] };
    };
    const ts = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      pinch = two(e);
      put(null);
    };
    const tm = (e: TouchEvent) => {
      e.preventDefault();
      if (!pinch || e.touches.length !== 2) return;
      const n = two(e);
      const [f, dx, dy] = [n.d / (pinch.d || 1), n.m[0] - pinch.m[0], n.m[1] - pinch.m[1]];
      pinch = n;
      zoomAt(n.m, f);
      setVp((v) => v && { ...v, ox: v.ox + dx, oy: v.oy + dy });
    };
    const te = () => (pinch = null);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', te);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('touchstart', ts);
      el.removeEventListener('touchmove', tm);
      el.removeEventListener('touchend', te);
    };
  }, [rel, zoomAt]);

  // ---------------------------------------------------------------- yang bisa dipegang

  const ready = !!art && !!vp && art.id === artId;
  const hits = React.useMemo(() => (art ? elevHits(site, art.ax, art.r, art.cut) : { ops: [], tops: [] }), [site, art]);
  const pos = React.useMemo(() => layoutSite(site), [site]);
  const base = art?.model.base;
  const H = (p: [number, number]) => p[0] * ax.u[0] + p[1] * ax.u[1];
  const facing = (n: [number, number], both = false) => {
    const v = n[0] * ax.d[0] + n[1] * ax.d[1];
    return (both ? Math.abs(v) : v) > 0.35;
  };
  /** Lisplang, roster, arch & kantilever yang terlihat: klik untuk memilih, lalu pegangannya muncul. */
  const extra = React.useMemo(() => {
    if (!art) return [];
    const D = (p: [number, number]) => p[0] * art.ax.d[0] + p[1] * art.ax.d[1];
    const Hh = (p: [number, number]) => p[0] * art.ax.u[0] + p[1] * art.ax.u[1];
    const face = (n: [number, number], both = false) => (both ? Math.abs(D(n)) : D(n)) > 0.35;
    const out: (ElevBox & { key: string; floor: number; label: string; dep: number })[] = [];
    const add = (key: string, f: number, label: string, a: [number, number], b: [number, number], z0: number, z1: number) => {
      const dep = Math.max(D(a), D(b));
      if (art.cut != null && dep > art.cut + 0.02) return;
      const q = { h0: Math.min(Hh(a), Hh(b)), h1: Math.max(Hh(a), Hh(b)), z0, z1 };
      if (q.h1 - q.h0 > 0.05 && seenShare(art.r, q, dep, 0.12) > 0.25) out.push({ ...q, key, floor: f, label, dep });
    };
    for (const [f, z] of art.model.base) {
      for (const g of lispRuns(site, f)) {
        if (!g.on || !face(g.n)) continue;
        const [p, q] = [g.pts[0], g.pts[g.pts.length - 1]];
        add(`lisp:${g.key}`, f, 'Lisplang', lispWorld(g, p[0], p[1] + g.t), lispWorld(g, q[0], q[1] + g.t), z + g.z0, z + g.z1);
      }
      for (const x of rostersOf(site, f)) if (face(x.host.n, true)) add(`roster:${x.id}`, f, 'Roster', worldOf(x.host, x.s0), worldOf(x.host, x.s1), z + x.z0, z + x.z1);
      for (const x of archItems(site, f)) if (face([x.host.n[0] * x.dir, x.host.n[1] * x.dir])) add(`arch:${x.id}`, f, 'Arch', worldOf(x.host, x.s0, x.dir * 0.09), worldOf(x.host, x.s1, x.dir * 0.09), z + x.z0, z + x.z0 + x.shape.top);
    }
    // Kamar mandi hanya terlihat di potongan.
    if (art.cut != null) {
      for (const q of tanksOf(site)) {
        const C = tankCorners(q);
        const h = C.map(Hh);
        const top = tankTop(site, q);
        // Terpotong atau di belakang garis potong.
        const back = Math.min(...C.map(D));
        if (back < art.cut) out.push({ h0: Math.min(...h), h1: Math.max(...h), z0: top - sanBox(q).d, z1: top, key: `tank:${q.id}`, floor: q.floor, label: 'Ground tank', dep: Math.min(art.cut, Math.max(...C.map(D))) });
      }
      for (const m of mezzOf(site)) {
        const C = mezzCorners(m);
        const h = C.map(Hh);
        const z = mezzBase(site, m);
        if (Math.min(...C.map(D)) < art.cut) out.push({ h0: Math.min(...h), h1: Math.max(...h), z0: m.kind === 'MEZZ' ? z + m.h - 0.4 : z, z1: z + m.h, key: `mezz:${m.id}`, floor: m.floor, label: MEZZ_LABEL[m.kind], dep: Math.min(art.cut, Math.max(...C.map(D))) });
      }
      for (const e of landOf(site)) {
        const C = landPoly(e);
        const h = C.map(Hh);
        const t = landTop(site, e);
        if (Math.min(...C.map(D)) < art.cut) out.push({ h0: Math.min(...h), h1: Math.max(...h), z0: Math.min(t.bot, t.top - 0.1), z1: t.top, key: `land:${e.id}`, floor: e.floor, label: LAND_LABEL[e.kind], dep: Math.min(art.cut, Math.max(...C.map(D))) });
      }
      for (const p of screensOf(site)) {
        const h = p.corners.map(Hh);
        const [i, j] = [h.indexOf(Math.min(...h)), h.indexOf(Math.max(...h))];
        add(`bath:scr:${p.s.id}`, p.floor, 'Shower screen', p.corners[i], p.corners[j], p.host.z0, p.host.z0 + p.h);
      }
      for (const p of nichesOf(site)) if (face(p.host.f.n)) add(`bath:nic:${p.n.id}`, p.floor, 'Niche', hostPt(p.host, p.off, p.host.t2), hostPt(p.host, p.off + p.w, p.host.t2), p.host.z0 + p.z, p.host.z0 + p.z + p.h);
    }
    for (const h of hits.ops) {
      if (!h.o.topian?.box) continue;
      const g = cantGeom(site, h.o, pos);
      if (!g || !face(g.n)) continue;
      const d = Math.max(...g.box.d);
      add(`cant:${h.key}`, h.floor, 'Kantilever', cantWorld(g, g.s0, d), cantWorld(g, g.s1, d), h.base + g.z0, h.base + g.z1);
    }
    return out.sort((a, b) => a.dep - b.dep);
  }, [art, site, hits, pos]);
  const levels = React.useMemo(() => levelLines(site, (f) => floorName(site, f)), [site]);
  const floorBars = React.useMemo(() => (art?.cut != null ? floorCuts(site, art.ax, art.cut) : []), [site, art]);

  const [drag, setDrag] = React.useState<Drag | null>(null);
  const dragRef = React.useRef<Drag | null>(null);
  const put = (d: Drag | null) => {
    dragRef.current = d;
    setDrag(d);
  };
  const selOp = hits.ops.find((h) => h.key === selectedOpKey || (h.o.corner && cornerId && h.key === `ks:${cornerId}`)) ?? null;
  const selTop = hits.tops.find((t) => t.key === selectedOpKey) ?? null;
  React.useEffect(() => setNote(''), [selectedOpKey, mode]);

  const begin = (e: React.PointerEvent, mk: (p: [number, number]) => Drag) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    put(mk(toM(rel(e))));
  };
  const startPan = (e: React.PointerEvent) => {
    if ((e.button !== 0 && e.button !== 1) || !vp) return;
    e.preventDefault();
    put({ k: 'pan', at: rel(e), ox: vp.ox, oy: vp.oy, moved: false });
  };
  /** Sentuhan di benda yang belum terpilih menggeser gambar; ketukan memilihnya. Tetikus boleh langsung menyeret. */
  const pend = React.useRef<{ key: string; floor: number } | null>(null);
  const pressOn = (e: React.PointerEvent, key: string, f: number, selected: boolean, mk: ((p: [number, number]) => Drag) | null) => {
    if (e.button !== 0) return;
    if (!mk || readOnly || (e.pointerType === 'touch' && !selected)) {
      pend.current = { key, floor: f };
      startPan(e);
      e.stopPropagation();
      return;
    }
    if (!selected) onPick(key, f);
    begin(e, mk);
  };
  const opDrag = (hit: OpeningHit, edge: Edge | null) => (p: [number, number]): Drag => ({ k: 'op', hit, edge, at: p, box: { h0: hit.h0, h1: hit.h1, z0: hit.z0, z1: hit.z1 }, guide: {}, bad: '', moved: false });
  const topDrag = (hit: TopianHit, edge: Edge | null) => (p: [number, number]): Drag => ({ k: 'top', hit, edge, at: p, box: { h0: hit.h0, h1: hit.h1, z0: hit.z0, z1: hit.z1 }, moved: false });

  const dragOp = (d: Extract<Drag, { k: 'op' }>, p: [number, number], free: boolean): Drag => {
    const { hit: h, edge } = d;
    const kind = h.o.type.kind;
    const tol = free ? 0 : Math.min(0.08, 8 / vp!.k);
    const [dh, dz] = [p[0] - d.at[0], p[1] - d.at[1]];
    const rest = hits.ops.filter((x) => x.key !== h.key);
    const hs = [...rest.flatMap((x) => [x.h0, x.h1]), h.w0, h.w1];
    const zs = rest.filter((x) => x.floor === h.floor).flatMap((x) => [x.z0, x.z1]);
    const [lo, hi] = [h.base, h.base + h.wallH - 0.02];
    const guide: Guide = {};
    const near = (v: number, to: number[], key: 'h' | 'z', round: (x: number) => number) => {
      const s = tol ? snapTo(v, to, tol) : null;
      if (s != null) guide[key] = s;
      return s ?? round(v);
    };
    const rz = (v: number) => h.base + r2(v - h.base);
    const rh = (v: number) => h.w0 + r2(v - h.w0);
    const b: ElevBox = { h0: h.h0, h1: h.h1, z0: h.z0, z1: h.z1 };
    if (!edge) {
      const [w, t] = [h.h1 - h.h0, h.z1 - h.z0];
      if (Math.abs(dh) > 0.004) {
        const v = h.h0 + dh;
        const sides: [number, number][] = [[v, 0], [v + w, w], [v + w / 2, w / 2]];
        const cand = sides.map(([q, off], i) => ({ s: tol ? snapTo(q, i < 2 ? hs : rest.map((x) => (x.h0 + x.h1) / 2), tol) : null, off, q })).filter((c) => c.s != null).sort((a, c) => Math.abs(a.s! - a.q) - Math.abs(c.s! - c.q))[0];
        if (cand) guide.h = cand.s!;
        b.h0 = Math.max(h.w0, Math.min(h.w1 - w, cand ? cand.s! - cand.off : rh(v)));
        b.h1 = b.h0 + w;
      }
      if (kind !== 'PINTU' && Math.abs(dz) > 0.004) {
        const v = h.z0 + dz;
        const [s0, s1] = [tol ? snapTo(v, zs, tol) : null, tol ? snapTo(v + t, zs, tol) : null];
        const useTop = s1 != null && (s0 == null || Math.abs(s1 - v - t) < Math.abs(s0 - v));
        if (useTop) guide.z = s1!;
        else if (s0 != null) guide.z = s0;
        const z = useTop ? s1! - t : (s0 ?? rz(v));
        b.z0 = kind === 'PAGAR' ? z : Math.max(lo, Math.min(Math.max(lo, hi - t), z));
        b.z1 = b.z0 + t;
      }
    } else if (edge === 'L') b.h0 = Math.max(h.w0, Math.min(h.h1 - 0.3, near(h.h0 + dh, hs, 'h', rh)));
    else if (edge === 'R') b.h1 = Math.min(h.w1, Math.max(h.h0 + 0.3, near(h.h1 + dh, hs, 'h', rh)));
    else if (edge === 'T') b.z1 = Math.min(hi, Math.max(h.z0 + 0.3, near(h.z1 + dz, zs, 'z', rz)));
    else b.z0 = Math.max(lo, Math.min(h.z1 - 0.3, near(h.z0 + dz, zs, 'z', rz)));
    // Ukuran dibulatkan ke sentimeter penuh, juga saat tepinya menempel ke tepi bukaan lain.
    if (edge === 'L') b.h0 = b.h1 - r2((b.h1 - b.h0) / Math.abs(h.k)) * Math.abs(h.k);
    else if (edge === 'R') b.h1 = b.h0 + r2((b.h1 - b.h0) / Math.abs(h.k)) * Math.abs(h.k);
    else if (edge === 'T') b.z1 = b.z0 + r2(b.z1 - b.z0);
    else if (edge === 'B') b.z0 = b.z1 - r2(b.z1 - b.z0);
    // Yang sejak awal sudah bertumpuk (mis. sengaja) tidak dikunci.
    const hitBy = clashOf(h, h, hits.ops) ? null : clashOf(h, b, hits.ops);
    return { ...d, box: b, guide, bad: hitBy ? `Menabrak ${hitBy.o.type.code}` : '', moved: d.moved || Math.hypot(dh, dz) * vp!.k > 3 };
  };
  const dragTop = (d: Extract<Drag, { k: 'top' }>, p: [number, number]): Drag => {
    const { hit: t, edge } = d;
    const [dh, dz] = [r2(p[0] - d.at[0]), r2(p[1] - d.at[1])];
    const b: ElevBox = { h0: t.h0, h1: t.h1, z0: t.z0, z1: t.z1 };
    if (!edge) {
      const g = Math.max(-(t.tp.gap ?? 0), dz);
      b.z0 += g;
      b.z1 += g;
    } else if (edge === 'T') b.z1 = Math.max(t.z0 + 0.05, Math.min(t.z0 + 0.4, t.z1 + dz));
    else if (t.side) {
      const len = Math.max(0.1, Math.min(3, t.tp.depth + dh * t.side));
      if (t.side > 0) b.h1 = t.face + len;
      else b.h0 = t.face - len;
    } else {
      const g = Math.max(-(t.tp.side ?? 0.15), edge === 'L' ? -dh : dh);
      b.h0 -= g;
      b.h1 += g;
    }
    return { ...d, box: b, moved: d.moved || Math.hypot(p[0] - d.at[0], p[1] - d.at[1]) * vp!.k > 3 };
  };
  useWindowDrag(
    !!drag,
    (e) => {
      const d = dragRef.current;
      if (!d || !vp) return;
      const s = rel(e);
      if (d.k === 'pan') {
        const [dx, dy] = [s[0] - d.at[0], s[1] - d.at[1]];
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        put({ ...d, moved: true });
        setVp({ ...vp, ox: d.ox + dx, oy: d.oy + dy });
        return;
      }
      const p = toM(s);
      if (d.k === 'op') put(dragOp(d, p, e.shiftKey));
      else if (d.k === 'top') put(dragTop(d, p));
      else if (d.k === 'cut') {
        const v = miniAt(e);
        if (v != null) put({ ...d, v, moved: true });
      } else {
        const moved = d.moved || Math.abs(p[1] - d.at) * vp.k > 3;
        const z0 = d.k === 'level' ? d.line.z : d.cut.z;
        let z = z0 + p[1] - d.at;
        if (d.k === 'level' && d.line.kind === 'FLOOR') {
          const h = wallOf(d.line);
          z = z0 + Math.max(FLOOR_H_LIM[0], Math.min(FLOOR_H_LIM[1], r2(h + z - z0))) - h;
        } else z = r2(z);
        if (d.k === 'level' && d.line.kind === 'BASE') z = Math.max(-1, Math.min(3, z));
        put({ ...d, z, moved });
      }
    },
    () => {
      const d = dragRef.current;
      const p = pend.current;
      pend.current = null;
      put(null);
      if (!d) return;
      if (d.k === 'pan') {
        if (d.moved) return;
        if (p) onPick(p.key, p.floor);
        else onClear();
        return;
      }
      if (!d.moved || readOnly) {
        if (d.k === 'cut' && d.moved) setLocal(mode === 'A' ? { ...local, x: d.v } : { ...local, y: d.v });
        return;
      }
      if (d.k === 'op') {
        if (d.bad) return setNote(`${d.bad}, jadi tidak dipindah.`);
        if (JSON.stringify(d.box) === JSON.stringify({ h0: d.hit.h0, h1: d.hit.h1, z0: d.hit.z0, z1: d.hit.z1 })) return;
        if (!d.edge) return onSite(moveOpeningTo(site, d.hit, d.box));
        const q = resizeOpeningTo(site, d.hit, d.box, all);
        onSite(q.site);
        if (q.key !== d.hit.key) onPick(q.key, d.hit.floor);
        const lead = Math.abs(headHeight(q.site) - headHeight(site)) > 0.0005 ? ' Jendela yang sejajar ambang pintu ikut bergeser.' : '';
        setTimeout(() => setNote((q.code !== d.hit.o.type.code ? (q.fresh ? `Ukuran sendiri: tersimpan sebagai tipe baru ${q.code}.` : `Ukurannya sama dengan ${q.code}, jadi memakai tipe itu.`) : '') + lead), 0);
      } else if (d.k === 'top') onSite(patchTopian(site, d.hit, d.box));
      else if (d.k === 'level') onSite(d.line.kind === 'BASE' ? setGroundElev(site, d.z) : setFloorWallH(site, d.line.floor!, wallOf(d.line) + d.z - d.line.z));
      else if (d.k === 'floor') onSite(setRoomsElevCm(site, [d.cut.room.id], (d.cut.zs + d.z - d.cut.z) * 100));
      else if (d.k === 'cut') {
        setLocal({});
        onSite({ ...site, work_sheet: { ...site.work_sheet, ...(mode === 'A' ? { cut_x: d.v } : { cut_y: d.v }) } });
      }
    },
    () => {
      pend.current = null;
      put(null);
    },
  );
  /** Tinggi dinding lantai di bawah satu garis. */
  const wallOf = (l: LevelLine) => art!.model.height.get(l.floor!) ?? 3;

  // ---------------------------------------------------------------- pegangan 3D yang dipakai ulang

  const refs = { lisp: React.useRef<WallShapeHandle>(null), roster: React.useRef<WallShapeHandle>(null), arch: React.useRef<WallShapeHandle>(null), bath: React.useRef<WallShapeHandle>(null), tank: React.useRef<WallShapeHandle>(null), mezz: React.useRef<WallShapeHandle>(null), land: React.useRef<WallShapeHandle>(null), corner: React.useRef<WallShapeHandle>(null), cant: React.useRef<WallShapeHandle>(null) };
  const cam = React.useMemo<WallCam | null>(() => {
    if (!vp || !art) return null;
    const { u, d } = art.ax;
    const b = art.model.bounds;
    const far = Math.max(...[b.x0, b.x1].flatMap((x) => [b.y0, b.y1].map((y) => x * d[0] + y * d[1]))) + 5;
    return {
      flat: true,
      eye: [d[0] * 1e4, d[1] * 1e4, 0],
      project: (x, y, z) => [vp.ox + (x * u[0] + y * u[1]) * vp.k, vp.oy - z * vp.k],
      ray: (cx, cy) => {
        const p = rel({ clientX: cx, clientY: cy });
        const [h, z] = [(p[0] - vp.ox) / vp.k, (vp.oy - p[1]) / vp.k];
        return { o: [u[0] * h + d[0] * far, u[1] * h + d[1] * far, z], d: [-d[0], -d[1], 0] };
      },
    };
  }, [vp, art, rel]);
  const camRef = React.useRef(cam);
  camRef.current = cam;
  const place = React.useCallback(() => {
    const c = camRef.current;
    if (c) for (const r of Object.values(refs)) r.current?.place(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(place, [cam, place]);
  const lispSel = lispKey ? lispRuns(site, floor).find((g) => g.key === lispKey) : null;
  const rosSel = rosterId ? rostersOf(site, floor).find((x) => x.id === rosterId) : null;
  const archSel = archId ? archItems(site, floor).find((x) => x.id === archId) : null;
  const cantSel = selOp?.o.topian?.box ? cantGeom(site, selOp.o, pos) : null;
  const fb = base?.get(floor) ?? 0;
  const over = { site, floor, base: fb, mobile, onSite, requestDraw: place };
  const showOver = ready && !readOnly;

  // ---------------------------------------------------------------- denah kecil untuk letak potongan

  const mini = React.useMemo(() => {
    const low = floorsOf(site)[0];
    const ps = site.rooms.filter((r) => floorKey(r) === low && !r.area && pos.get(r.id)).map((r) => roomPolyOf(r, pos.get(r.id)!));
    const q = ps.flat();
    if (!q.length) return null;
    const [x0, x1, y0, y1] = [Math.min(...q.map((p) => p[0])), Math.max(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[1]))];
    return { ps, x0, x1, y0, y1 };
  }, [site, pos]);
  const miniRef = React.useRef<SVGSVGElement>(null);
  const miniAt = (e: { clientX: number; clientY: number }): number | null => {
    const m = miniRef.current?.getScreenCTM();
    if (!m || !mini) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return mode === 'A' ? r2(Math.max(mini.x0 + 0.1, Math.min(mini.x1 - 0.1, p.x))) : r2(Math.max(mini.y0 + 0.1, Math.min(mini.y1 - 0.1, p.y)));
  };

  // ---------------------------------------------------------------- tampilan

  const R = mobile ? 12 : 7;
  const none = { touchAction: 'none' as const };
  const rect = (b: ElevBox) => ({ x: X(b.h0), y: Y(b.z1), width: Math.max(1, (b.h1 - b.h0) * vp!.k), height: Math.max(1, (b.z1 - b.z0) * vp!.k) });
  const grips = (b: ElevBox, edges: Edge[], tag: string, mk: (g: Edge) => (p: [number, number]) => Drag, on: Edge | null | undefined) =>
    edges.map((g) => {
      // Benda kecil di layar: pegangan dikeluarkan dari tepinya supaya badannya tetap bisa diseret.
      const [ow, oh] = [(b.h1 - b.h0) * vp!.k < 6 * R ? R + 3 : 0, (b.z1 - b.z0) * vp!.k < 6 * R ? R + 3 : 0];
      const [x, y] = g === 'L' ? [X(b.h0) - ow, Y((b.z0 + b.z1) / 2)] : g === 'R' ? [X(b.h1) + ow, Y((b.z0 + b.z1) / 2)] : g === 'T' ? [X((b.h0 + b.h1) / 2), Y(b.z1) - oh] : [X((b.h0 + b.h1) / 2), Y(b.z0) + oh];
      return <rect key={g} x={x - R} y={y - R} width={2 * R} height={2 * R} rx={3} fill={on === g ? '#facc15' : '#fff'} stroke={INK} strokeWidth={2} className={g === 'L' || g === 'R' ? 'cursor-ew-resize' : 'cursor-ns-resize'} style={none} data-testid={`${tag}-${g}`} aria-label={`Tarik tepi ${{ L: 'kiri', R: 'kanan', T: 'atas', B: 'bawah' }[g]}`} onPointerDown={(e) => begin(e, mk(g))} />;
    });
  const label = (x: number, y: number, s: string, bad = false, anchor: 'middle' | 'start' = 'middle') => (
    <text x={x} y={y} fontSize={13} fontWeight={700} textAnchor={anchor} fill="#fff" stroke={bad ? '#991b1b' : '#0f172a'} strokeWidth={3.5} paintOrder="stroke" pointerEvents="none" data-testid="elev-hint">
      {s}
    </text>
  );
  /** Ukuran daun (P × L tipe) seperti di daftar tipe, bukan ukuran bolongannya. */
  const opText = (h: OpeningHit, b: ElevBox) => `${(({ width, height }) => `${cm(width)} × ${cm(height)}`)(leafSize(h.o.type, (b.h1 - b.h0) / Math.abs(h.k), b.z1 - b.z0))} cm${h.o.type.kind === 'PINTU' ? '' : ` · elevasi ${cm(b.z0 - h.base)}`}`;
  const picked = !!(selectedOpKey || lispKey || rosterId || archId || bathId || tankId || mezzId || landId || cornerId);
  const cutV = drag?.k === 'cut' ? drag.v : at;
  const pill = (on: boolean) => `min-h-[30px] shrink-0 rounded-full px-2.5 text-xs font-semibold ${on ? 'bg-white text-slate-900 shadow-sm ring-1 ring-primary' : 'text-slate-600 hover:text-slate-900'}`;
  const round = 'grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-md hover:bg-slate-50';

  const scope = (note || picked) && (
          <div className={mobile ? 'absolute bottom-2 left-2 z-30 flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-2 rounded-card border border-slate-200 bg-white/95 px-2 py-1.5 text-xs shadow-md' : 'flex shrink-0 items-center gap-2 text-xs'} onPointerDown={(e) => e.stopPropagation()} data-testid="elev-scope">
            {selOp && !selOp.o.corner && !readOnly && (
              <>
                <MoveVertical className="h-3.5 w-3.5 text-slate-500" />
                <span className="font-semibold text-slate-700">Ubah ukuran untuk</span>
                <div className="inline-flex rounded-full border border-slate-200 bg-slate-100 p-0.5" role="group" aria-label="Lingkup ubah ukuran">
                  {[false, true].map((v) => (
                    <button key={String(v)} type="button" aria-pressed={all === v} className={pill(all === v)} onClick={() => setAll(v)} data-testid={v ? 'elev-all' : 'elev-one'}>
                      {v ? `Semua ${selOp.o.type.code}` : 'Hanya ini'}
                    </button>
                  ))}
                </div>
              </>
            )}
            {picked && (
              <button type="button" aria-pressed={detail} onClick={() => onDetail(!detail)} className={`inline-flex min-h-[30px] items-center gap-1 rounded-full border px-2.5 font-semibold ${detail ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`} data-testid="elev-detail">
                <SlidersHorizontal className="h-3.5 w-3.5" /> Pengaturan
              </button>
            )}
            {note && <span className="font-semibold text-sky-800" role="status" data-testid="elev-note">{note}</span>}
          </div>
        );

  return (
    <div className="absolute inset-0 z-[35] flex select-none flex-col bg-white" data-testid="elevation-editor" data-shot-path="" data-busy={busy ? '' : undefined}>
      <div className={`flex shrink-0 items-center gap-2 overflow-x-auto border-b border-slate-200 bg-slate-50 px-2 py-1.5 ${locked ? 'pt-14' : ''}`}>
        <div className="inline-flex shrink-0 rounded-full border border-slate-200 bg-slate-100 p-0.5" role="group" aria-label="Arah tampak">
          {modesOf(site).map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} title={m.title} className={pill(mode === m.id)} onClick={() => setMode(m.id)} data-testid={`elev-mode-${m.id}`}>
              {m.label}
            </button>
          ))}
        </div>
        {section && (
          <button type="button" aria-pressed={flip} onClick={() => setFlip(!flip)} className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" title="Lihat potongan dari arah sebaliknya" data-testid="elev-flip">
            <ArrowLeftRight className="h-3.5 w-3.5" /> Balik arah
          </button>
        )}
        {!mobile && scope}
        <span className="shrink-0 text-xs text-slate-500" data-testid="elev-status">
          {busy ? 'Menggambar ulang…' : readOnly ? 'Hanya lihat' : mobile || scope ? '' : 'Seret bukaan, topian, lisplang, atau garis lantai. Tahan Shift untuk geser bebas.'}
        </span>
      </div>
      <div ref={boxRef} className={`relative min-h-0 flex-1 touch-none overflow-hidden ${drag?.k === 'pan' && drag.moved ? 'cursor-grabbing' : 'cursor-grab'}`} style={{ background: '#fff' }} onPointerDown={startPan} data-testid="elev-stage" data-shot-path="">
        {art && vp && (
          <canvas ref={paintRef} data-shot-keep="" className="pointer-events-none absolute origin-top-left" style={{ left: 0, top: 0, width: art.r.img.w, height: art.r.img.h, transform: `translate(${X(art.r.h0)}px, ${Y(art.r.z0 + art.r.img.h * 0.01)}px) scale(${vp.k * 0.01})` }} />
        )}
        {art && vp && paths && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full" data-testid="elev-lines" data-shot-keep="">
            <defs>
              <pattern id="elev-hatch" width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width={7} height={7} fill="#fff" />
                <path d="M0 0V7" stroke="#475569" strokeWidth={1.4} />
              </pattern>
            </defs>
            <line x1={X(art.r.h0) - 30} x2={X(art.r.h1) + 30} y1={Y(0)} y2={Y(0)} stroke="#0f172a" strokeWidth={2.5} />
            <g transform={`translate(${vp.ox} ${vp.oy}) scale(${vp.k} ${-vp.k})`} fill="none" strokeLinecap="round">
              {paths.fills.map((f, i) => f.cut !== 2 && <path key={i} d={f.d} fillRule="evenodd" fill={f.cut === 1 ? '#475569' : f.cut === 3 ? '#cbd5e1' : '#f1f5f9'} />)}
              <path d={paths.thin} stroke="#94a3b8" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
              <path d={paths.edge} stroke="#0f172a" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </g>
            {/* Arsir dinding digambar di piksel layar supaya kerapatannya tetap saat diperbesar. */}
            {art.r.fills.map((f, i) => f.cut === 2 && <path key={i} d={f.loops.map((l) => `M${l.map((q) => `${X(q[0]).toFixed(1)} ${Y(q[1]).toFixed(1)}`).join('L')}Z`).join('')} fillRule="evenodd" fill="url(#elev-hatch)" />)}
            <g transform={`translate(${vp.ox} ${vp.oy}) scale(${vp.k} ${-vp.k})`} fill="none">
              {paths.fills.map((f, i) => f.cut === 1 && <path key={i} d={f.d} fillRule="evenodd" fill="#475569" />)}
              <path d={paths.cut} stroke="#0f172a" strokeWidth={2.2} vectorEffect="non-scaling-stroke" />
            </g>
          </svg>
        )}
        {ready && (
          <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full" data-testid="elev-hits">
            <g className="pointer-events-auto">
              {extra.map((x) => (
                <rect key={x.key} {...rect(x)} fill="#38bdf8" fillOpacity={0} className="cursor-pointer hover:[fill-opacity:0.15]" data-testid="elev-extra" data-key={x.key} aria-label={x.label} onPointerDown={(e) => pressOn(e, x.key, x.floor, false, null)}>
                  <title>{x.label}</title>
                </rect>
              ))}
              {hits.tops.map((t) => {
                const on = t.key === selectedOpKey;
                return (
                  <rect key={`t${t.key}`} {...rect(t)} fill="#f59e0b" fillOpacity={on ? 0.12 : 0} className={`${on ? 'cursor-ns-resize' : 'cursor-pointer hover:[fill-opacity:0.25]'}`} style={none} data-testid="elev-topian" data-key={t.key} aria-label="Topian" onPointerDown={(e) => pressOn(e, t.key, t.floor, on, topDrag(t, null))}>
                    <title>Topian</title>
                  </rect>
                );
              })}
              {hits.ops.map((h) => {
                const on = h === selOp;
                return (
                  <rect key={h.key + h.o.a} {...rect(h)} fill="#38bdf8" fillOpacity={on ? 0.12 : 0} stroke={on ? INK : 'none'} strokeWidth={2} className={`${on ? 'cursor-move' : 'cursor-pointer hover:[fill-opacity:0.2]'}`} style={none} data-testid="elev-op" data-key={h.key} data-code={h.o.type.code} aria-label={`${h.o.type.code} ${h.o.type.name}`} onPointerDown={(e) => pressOn(e, h.key, h.floor, on, h.o.corner ? null : opDrag(h, null))}>
                    <title>{`${h.o.type.code} · ${h.o.type.name}`}</title>
                  </rect>
                );
              })}
              {/* Lantai ruangan yang terpotong: seret untuk elevasinya. */}
              {floorBars.map((c) => {
                const mine = drag?.k === 'floor' && drag.cut.key === c.key ? drag : null;
                const z = mine ? mine.z : c.z;
                const [xa, xb] = [X(c.h0) + 8, X(c.h1) - 8];
                const mid = (xa + xb) / 2;
                const ev = fmtElev(z - c.z + c.zs);
                const wide = `${c.room.name} ${ev}`;
                const txt = wide.length * 6.1 + 26 <= xb - xa + 8 ? wide : ev;
                const w = txt.length * 6.1 + 26;
                return (
                  <g key={c.key} data-testid="elev-floor" data-room={c.room.id}>
                    <line x1={xa} x2={xb} y1={Y(z)} y2={Y(z)} stroke="#059669" strokeWidth={mine ? 3 : 2} strokeDasharray={mine ? '6 4' : undefined} pointerEvents="none" />
                    {xb - xa > w * 0.5 && (
                      <g className={readOnly ? '' : 'cursor-ns-resize'} style={none} role="button" aria-label={`Elevasi lantai ${c.room.name}`} onPointerDown={(e) => !readOnly && begin(e, (p) => ({ k: 'floor', cut: c, at: p[1], z: c.z, moved: false }))}>
                        <rect x={mid - w / 2} y={Y(z) - 24} width={w} height={20} rx={10} fill={mine ? '#fef08a' : '#ecfdf5'} stroke="#059669" strokeWidth={1.2} />
                        <path d={`M${mid - w / 2 + 11} ${Y(z) - 19}v10m-3-7l3-3l3 3m-6 4l3 3l3-3`} stroke="#047857" strokeWidth={1.4} fill="none" />
                        <text x={mid + 7} y={Y(z) - 10} fontSize={11} fontWeight={600} textAnchor="middle" fill="#064e3b">{txt}</text>
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
            {/* Garis tinggi lantai di kanan gambar. */}
            {levels.filter((l) => l.kind !== 'FIX' || !levels.some((q) => q.kind === 'BASE' && Math.abs(q.z) < 0.005)).map((l, i, list) => {
              const mine = drag?.k === 'level' && drag.line.id === l.id ? drag : null;
              const z = mine ? mine.z : l.z;
              if (l.kind === 'BASE' && Math.abs(z) < 0.005 && !mine) l = { ...l, name: `${l.name} · muka tanah` };
              // Label yang berdekatan digeser ke bawah supaya tidak bertumpuk (lantai 1 dekat muka tanah).
              const above = list.filter((q, j) => j !== i && q.z > l.z).map((q) => Y(q.z)).sort((a, b) => b - a)[0];
              const ty = above != null && Y(z) - above < 28 ? above + 28 : Y(z);
              const x1 = Math.min(X(art!.r.h1) + 14, size[0] - (mobile ? 84 : 176));
              const can = l.kind !== 'FIX' && !readOnly;
              const w = mobile ? 78 : 168;
              return (
                <g key={l.id} data-testid="elev-level" data-id={l.id}>
                  <line x1={X(art!.r.h0) - 14} x2={x1} y1={Y(z)} y2={Y(z)} stroke={mine ? '#dc2626' : '#64748b'} strokeWidth={mine ? 2 : 1} strokeDasharray="7 4" />
                  <g className={can ? 'pointer-events-auto cursor-ns-resize' : ''} style={none} role={can ? 'button' : undefined} aria-label={can ? `Seret garis ${l.name}` : undefined} onPointerDown={can ? (e) => begin(e, (p) => ({ k: 'level', line: l, at: p[1], z: l.z, moved: false })) : undefined}>
                    <title>{l.kind === 'BASE' ? 'Seret untuk menaikkan/menurunkan rumah dari muka tanah' : l.kind === 'FLOOR' ? `Seret untuk tinggi dinding ${floorName(site, l.floor!)}` : l.name}</title>
                    {ty !== Y(z) && <path d={`M${x1 - 12} ${Y(z)}L${x1} ${ty}`} stroke="#64748b" fill="none" />}
                    <rect x={x1} y={ty - 13} width={w} height={26} rx={6} fill={mine ? '#fef08a' : '#fff'} stroke={can ? INK : '#94a3b8'} strokeWidth={1.3} />
                    {can && <path d={`M${x1 + 10} ${ty - 6}v12m-3.5-8.5l3.5-3.5l3.5 3.5m-7 5l3.5 3.5l3.5-3.5`} stroke={INK} strokeWidth={1.5} fill="none" />}
                    <text x={x1 + 20} y={ty + 4} fontSize={12} fill="#0f172a">
                      <tspan fontWeight={700}>{fmtElev(z)}</tspan>
                      {!mobile && <tspan dx={5} fontSize={10.5} fill="#475569">{l.name.length > 19 ? `${l.name.slice(0, 18)}…` : l.name}</tspan>}
                    </text>
                  </g>
                  {mine && label(Math.max(120, x1 - 130), Y(z) - 9, l.kind === 'BASE' ? `rumah ${fmtElev(z)} dari tanah` : `tinggi dinding ${floorName(site, l.floor!)} ${f2(wallOf(l) + z - l.z)} m`)}
                </g>
              );
            })}
            {/* Bukaan & topian terpilih. */}
            {!readOnly && selTop && !(drag?.k === 'op') && <g className="pointer-events-auto">{grips(drag?.k === 'top' ? drag.box : selTop, selTop.side ? [selTop.side > 0 ? 'R' : 'L'] : selTop.tp.pts ? [] : ['L', 'R'], 'elev-top', (g) => topDrag(selTop, g), drag?.k === 'top' ? drag.edge : null)}{(() => {
              // Pegangan jarak ditaruh di atas pelat supaya tidak bertumpuk dengan tepi atas pintunya.
              const b = drag?.k === 'top' ? drag.box : selTop;
              const [x, y] = [X((b.h0 + b.h1) / 2), Y(b.z1) - R - 6];
              return (
                <g className="cursor-ns-resize" style={none} role="button" aria-label="Seret jarak topian dari bukaan" data-testid="elev-top-gap" onPointerDown={(e) => begin(e, topDrag(selTop, null))}>
                  <circle cx={x} cy={y} r={R + 2} fill="#fffbeb" stroke="#b45309" strokeWidth={2} />
                  <path d={`M${x} ${y - 5}v10m-3-7l3-3l3 3m-6 4l3 3l3-3`} stroke="#b45309" strokeWidth={1.5} fill="none" />
                </g>
              );
            })()}</g>}
            {!readOnly && selOp && !selOp.o.corner && !selOp.o.topian?.box && drag?.k !== 'top' && <g className="pointer-events-auto">{grips(drag?.k === 'op' ? drag.box : selOp, selOp.o.type.kind === 'JENDELA' || selOp.o.type.kind === 'ROSTER' ? ['L', 'R', 'T', 'B'] : ['L', 'R', 'T'], 'elev-size', (g) => opDrag(selOp, g), drag?.k === 'op' ? drag.edge : null)}</g>}
            {drag?.k === 'op' && drag.moved && (
              <>
                {drag.guide.h != null && <line x1={X(drag.guide.h)} x2={X(drag.guide.h)} y1={0} y2={size[1]} stroke="#db2777" strokeWidth={1.2} strokeDasharray="4 3" data-testid="elev-guide-h" />}
                {drag.guide.z != null && <line x1={0} x2={size[0]} y1={Y(drag.guide.z)} y2={Y(drag.guide.z)} stroke="#db2777" strokeWidth={1.2} strokeDasharray="4 3" data-testid="elev-guide-z" />}
                <rect {...rect(drag.box)} fill={drag.bad ? '#ef4444' : '#38bdf8'} fillOpacity={0.35} stroke={drag.bad ? '#b91c1c' : INK} strokeWidth={2} />
                {label(X((drag.box.h0 + drag.box.h1) / 2), Y(drag.box.z1) - 14, drag.bad || (drag.edge ? opText(drag.hit, drag.box) : `kiri ${cm(drag.box.h0 - drag.hit.w0)} · kanan ${cm(drag.hit.w1 - drag.box.h1)}${drag.hit.o.type.kind === 'PINTU' ? '' : ` · elevasi ${cm(drag.box.z0 - drag.hit.base)}`} cm`), !!drag.bad)}
              </>
            )}
            {drag?.k === 'top' && drag.moved && (
              <>
                <rect {...rect(drag.box)} fill="#f59e0b" fillOpacity={0.4} stroke="#b45309" strokeWidth={2} />
                {label(X((drag.box.h0 + drag.box.h1) / 2), Y(drag.box.z1) - 2 * R - 20, !drag.edge ? `jarak ${cm((drag.hit.tp.gap ?? 0) + drag.box.z0 - drag.hit.z0)} cm dari bukaan` : drag.edge === 'T' ? `tebal ${cm(drag.box.z1 - drag.box.z0)} cm` : drag.hit.side ? `keluar ${cm(drag.hit.side > 0 ? drag.box.h1 - drag.hit.face : drag.hit.face - drag.box.h0)} cm` : `panjang ${cm(drag.box.h1 - drag.box.h0)} cm`)}
              </>
            )}
            {selOp && !drag && label(X((selOp.h0 + selOp.h1) / 2), Y(selTop ? selTop.z1 : selOp.z1) - (selTop ? 2 * R + 20 : 14), `${selOp.o.type.code} · ${opText(selOp, selOp)}`)}
          </svg>
        )}
        {showOver && lispSel?.on && facing(lispSel.n) && <Lisplang3D ref={refs.lisp} {...over} runKey={lispSel.key} dot={lispDot} onDot={(i) => onLisp(lispSel.key, i)} />}
        {showOver && rosSel && facing(rosSel.host.n, true) && <Roster3D ref={refs.roster} key={rosSel.id} {...over} id={rosSel.id} />}
        {showOver && landId && <Land3D ref={refs.land} key={landId} site={site} id={landId} mobile={mobile} onSite={onSite} requestDraw={place} />}
        {showOver && mezzId && <Mezz3D ref={refs.mezz} key={mezzId} site={site} id={mezzId} mobile={mobile} onSite={onSite} requestDraw={place} />}
        {showOver && tankId && <Tank3D ref={refs.tank} key={tankId} site={site} id={tankId} mobile={mobile} onSite={onSite} requestDraw={place} />}
        {showOver && bathId && bathAlive(site, floor, bathId) && <Bath3D ref={refs.bath} key={bathId} site={site} id={bathId} floor={floor} mobile={mobile} onSite={onSite} requestDraw={place} />}
        {showOver && archSel && facing([archSel.host.n[0] * archSel.dir, archSel.host.n[1] * archSel.dir]) && <Arch3D ref={refs.arch} key={archSel.id} {...over} id={archSel.id} />}
        {showOver && cornerId && cornersOf(site, pos, floor).some((c) => c.id === cornerId) && <Corner3D ref={refs.corner} {...over} id={cornerId} onSelect={onCorner} />}
        {showOver && cantSel && facing(cantSel.n) && <Cant3D ref={refs.cant} key={selectedOpKey} site={site} opKey={selectedOpKey!} base={fb} mobile={mobile} onSite={onSite} requestDraw={place} />}

        {!art && <div className="absolute inset-0 grid place-items-center text-sm text-slate-500">Menggambar tampak…</div>}
        {/* Letak potongan di denah kecil. */}
        {section && mini && (
          <div className="absolute left-2 top-2 z-30 rounded-card border border-slate-200 bg-white/95 p-1.5 shadow-md" onPointerDown={(e) => e.stopPropagation()} data-testid="elev-mini">
            <svg ref={miniRef} viewBox={`${mini.x0 - 0.8} ${mini.y0 - 0.8} ${mini.x1 - mini.x0 + 1.6} ${mini.y1 - mini.y0 + 1.6}`} className={`block ${mobile ? 'h-24 w-24' : 'h-40 w-40'} cursor-crosshair`} style={none} onPointerDown={(e) => {
              const v = miniAt(e);
              if (e.button !== 0 || v == null) return;
              e.preventDefault();
              put({ k: 'cut', v, moved: true });
            }}>
              {mini.ps.map((p, i) => <polygon key={i} points={p.map((q) => q.join(',')).join(' ')} fill="#f1f5f9" stroke="#475569" strokeWidth={0.1} />)}
              {(() => {
                const s = (mini.x1 - mini.x0 + mini.y1 - mini.y0) / 40;
                const [a, b]: [number, number][] = mode === 'A' ? [[cutV, mini.y0 - 0.6], [cutV, mini.y1 + 0.6]] : [[mini.x0 - 0.6, cutV], [mini.x1 + 0.6, cutV]];
                const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
                return (
                  <g>
                    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#dc2626" strokeWidth={s * 0.45} strokeDasharray={`${s * 1.6} ${s * 0.8}`} />
                    {/* Panah arah pandang. */}
                    <path d={`M${m[0] + ax.u[0] * s * 1.2} ${m[1] + ax.u[1] * s * 1.2}L${m[0] - ax.d[0] * s * 2.4} ${m[1] - ax.d[1] * s * 2.4}L${m[0] - ax.u[0] * s * 1.2} ${m[1] - ax.u[1] * s * 1.2}Z`} fill="#dc2626" data-testid="elev-cut-arrow" />
                  </g>
                );
              })()}
            </svg>
            <div className="pt-1 text-center text-[0.6875rem] font-semibold text-slate-600">Seret garis merah</div>
          </div>
        )}
        <div className={`absolute z-30 flex flex-col gap-1.5 ${mobile ? 'right-2 top-2' : 'bottom-3 right-3'}`} onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" className={round} aria-label="Perbesar" onClick={() => zoomAt([size[0] / 2, size[1] / 2], 1.25)}><Plus className="h-4 w-4" /></button>
          <button type="button" className={round} aria-label="Perkecil" onClick={() => zoomAt([size[0] / 2, size[1] / 2], 0.8)}><Minus className="h-4 w-4" /></button>
          <button type="button" className={round} aria-label="Pas layar" title="Pas layar" onClick={fit} data-testid="elev-fit"><Maximize2 className="h-4 w-4" /></button>
        </div>
        {mobile && scope}
      </div>
    </div>
  );
}
