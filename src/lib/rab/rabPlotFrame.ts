/**
 * 27 Des: dinding & struktur milik tanah (RabPlot.frame). Semuanya dihitung dari titik sudut tanah, jadi selalu ikut saat tanah
 * digeser, diputar, atau titiknya diubah.
 *
 * - Bagian sisi yang sudah ditempati dinding bangunan tidak dibuat dua kali: di sana struktur tanah menyatu dengan bangunan.
 * - Kolom, sloof & pondasi ada di semua sisi yang strukturnya aktif; balok hanya di sisi yang berdinding.
 * - Berdiri di muka tanah (ikut kelandaian), bukan di lantai bangunan.
 * - 29 Des: tiap kolom, balok, sloof & pondasi bisa diubah sendiri (`frame.items`). Kuncinya memuat jumlah bagian sisinya, jadi
 *   bila jarak kolom atau gerbang diubah, perubahan lama tidak menempel ke struktur yang salah.
 */
import type { RabFreeWall, RabLandItem, RabLandKind, RabPlot, RabPlotFrame, RabPlotPaint, RabPlotSide, RabSiteModel } from '@/types/rab';
import { groundAt } from './rabElevation';
import { distToSeg, linePoint, type Pt } from './rabGeom';
import { drawWallT, floorsOf, frameLines, type Prim } from './rabPlan';
import { insetPlot, plotSides } from './rabPlot';
import { columnsOf, manualBeamH, manualBeamW, structureOf } from './rabStructure';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;
export const FRAME_H = 2;
export const FRAME_GAP = 3;
export const FRAME_LINK = 4;
/** Kolom tanah sedekat ini dengan kolom bangunan memakai kolom bangunan itu. */
const SAME_COL = 0.3;
/** Sisa sisi di samping dinding bangunan yang lebih pendek dari ini tidak diberi dinding (m). */
const SLIVER = 0.2;

export const frameOn = (f: RabPlotFrame | undefined): f is RabPlotFrame => !!f && (!!f.kolom || !!f.kolom_anak || !!f.sloof || !!f.pondasi || !!f.induk || !!f.anak || !!f.link_sloof || !!f.link_balok || Object.values(f.sides || {}).some((s) => s.wall) || Object.keys(f.items || {}).some((k) => k[0] === '+'));
export const landFloor = (site: RabSiteModel) => floorsOf(site)[0] ?? 1;
const sideOf = (f: RabPlotFrame, i: number): RabPlotSide => f.sides?.[String(i)] ?? {};
export const sideHeight = (f: RabPlotFrame, i: number) => Math.max(0.3, Number(sideOf(f, i).h ?? f.h ?? FRAME_H) || FRAME_H);

type Span = [number, number];
interface LandSide {
  plot: RabPlot;
  i: number;
  a: Pt;
  u: Pt;
  /** Arah ke dalam tanah. */
  n: Pt;
  len: number;
  name: string;
  set: RabPlotSide;
  h: number;
  /** Bagian yang tidak ditempati dinding bangunan, dan bagian yang juga bukan gerbang. */
  free: Span[];
  solid: Span[];
  gate: Span | null;
}

const at = (s: LandSide, t: number): Pt => [r3(s.a[0] + s.u[0] * t), r3(s.a[1] + s.u[1] * t)];
const minus = (list: Span[], cut: Span[]): Span[] => cut.reduce<Span[]>((l, [c, d]) => l.flatMap(([a, b]): Span[] => (d <= a || c >= b ? [[a, b]] : ([[a, c], [d, b]] as Span[]).filter(([p, q]) => q - p > SLIVER))), list);

const houseLines = (site: RabSiteModel, floor: number): [Pt, Pt][] =>
  frameLines(site, floor).map((w) => {
    const ang = w.ang ?? (w.o === 'V' ? 90 : 0);
    return [linePoint(w.o, w.c, w.a, ang), linePoint(w.o, w.c, w.b, ang)];
  });

const sideCache = new WeakMap<RabSiteModel, LandSide[]>();

/** Sisi semua tanah yang punya dinding / struktur. */
function landSides(site: RabSiteModel): LandSide[] {
  const hit = sideCache.get(site);
  if (hit) return hit;
  const plots = (site.plots || []).filter((p) => p.pts.length >= 3 && frameOn(p.frame));
  const t = drawWallT(site);
  const lines = plots.length ? houseLines(site, landFloor(site)) : [];
  const out = plots.flatMap((plot) => {
    const f = plot.frame!;
    let area = 0;
    plot.pts.forEach((q, k) => (area += q[0] * plot.pts[(k + 1) % plot.pts.length][1] - plot.pts[(k + 1) % plot.pts.length][0] * q[1]));
    const g = area > 0 ? 1 : -1;
    return plotSides(plot.pts).flatMap((s, i): LandSide[] => {
      if (s.len < 0.1) return [];
      const u: Pt = [(s.b[0] - s.a[0]) / s.len, (s.b[1] - s.a[1]) / s.len];
      const n: Pt = [-u[1] * g, u[0] * g];
      const set = sideOf(f, i);
      const taken = lines.flatMap(([p, q]): Span[] => {
        const w = [p, q].map((v) => ({ t: (v[0] - s.a[0]) * u[0] + (v[1] - s.a[1]) * u[1], d: (v[0] - s.a[0]) * n[0] + (v[1] - s.a[1]) * n[1] }));
        return Math.abs(w[0].d - w[1].d) < 0.03 && Math.max(Math.abs(w[0].d), Math.abs(w[1].d)) <= t + 0.02 ? [[Math.min(w[0].t, w[1].t) - t / 2, Math.max(w[0].t, w[1].t) + t / 2]] : [];
      });
      const free = minus([[0, s.len]], taken);
      const g0 = set.gate && set.gate.w > 0.05 ? Math.max(0, Math.min(s.len, set.gate.at)) : null;
      const gate: Span | null = g0 == null ? null : [g0, Math.min(s.len, g0 + set.gate!.w)];
      return [{ plot, i, a: s.a, u, n, len: s.len, name: s.name, set, h: sideHeight(f, i), free, solid: gate ? minus(free, [gate]) : free, gate }];
    });
  });
  sideCache.set(site, out);
  return out;
}

export interface LandWall {
  plot: RabPlot;
  side: number;
  name: string;
  /** Empat sudut dinding di denah: luar awal, luar akhir, dalam akhir, dalam awal. */
  quad: [Pt, Pt, Pt, Pt];
  a: Pt;
  b: Pt;
  /** Arah ke luar tanah. */
  out: Pt;
  len: number;
  h: number;
  /** Tinggi pasangan (di bawah balok induk). */
  brick: number;
  wall: NonNullable<RabPlotSide['wall']>;
}

/** Tinggi balok induk / anak di dinding setinggi h (dinding rendah: paling banyak sepertiganya). */
const beamH = (site: RabSiteModel, kind: 'INDUK' | 'ANAK', h: number) => r3(Math.min(manualBeamH(site, kind), h / 3));

/** Dinding tanah; `t` = tebal gambar (bawaan tebal dinding bangunan). */
export function landWalls(site: RabSiteModel, t = drawWallT(site)): LandWall[] {
  const all = landSides(site);
  return all.flatMap((s) => {
    const wall = s.set.wall;
    if (!wall) return [];
    const N = s.plot.pts.length;
    const [inn, outr] = [insetPlot(s.plot.pts, t / 2), insetPlot(s.plot.pts, -t / 2)];
    /** Dinding sisi sebelah menyambung di sudut ini? */
    const joins = (k: number, end: boolean) => {
      const o = all.find((q) => q.plot === s.plot && q.i === (k + N) % N);
      return !!o?.set.wall && o.solid.some(([a, b]) => (end ? b > o.len - 0.01 : a < 0.01));
    };
    const auto = s.plot.frame!.induk && !s.set.off ? beamH(site, 'INDUK', s.h) : 0;
    return s.solid.map(([p, q], j): LandWall => {
      // Balok induk yang dihapus atau dipindah tidak lagi mengurangi pasangan di bawahnya.
      const it = s.plot.frame!.items?.[`B:${s.i}:${j}/${s.solid.length}`];
      const beam = !it || !auto ? auto : it.off || it.a || it.kind || it.top != null ? 0 : Math.min(s.h, Number(it.h) || auto);
      const pt = (v: number, d: number, corner: Pt | undefined): Pt => (corner ? corner : [r3(s.a[0] + s.u[0] * v + s.n[0] * d), r3(s.a[1] + s.u[1] * v + s.n[1] * d)]);
      const c0 = p < 0.01 && joins(s.i - 1, true) ? s.i : -1;
      const c1 = q > s.len - 0.01 && joins(s.i + 1, false) ? (s.i + 1) % N : -1;
      return {
        plot: s.plot,
        side: s.i,
        name: s.name,
        quad: [pt(p, -t / 2, outr?.[c0]), pt(q, -t / 2, outr?.[c1]), pt(q, t / 2, inn?.[c1]), pt(p, t / 2, inn?.[c0])],
        a: at(s, p),
        b: at(s, q),
        out: [-s.n[0], -s.n[1]],
        len: r3(q - p),
        h: s.h,
        brick: r3(s.h - beam),
        wall,
      };
    });
  });
}

/** Dinding tanah untuk hitungan RAB: pasangan, plester, aci & cat seperti dinding lain. */
export const landFreeWalls = (site: RabSiteModel): RabFreeWall[] =>
  landWalls(site).map((w, k) => ({ id: `tanah-${w.plot.id}-${w.side}-${k}`, name: `${w.plot.name} sisi ${w.name}`, floor: landFloor(site), unit_type_id: null, length: w.len, height: w.brick, side: w.wall }));

export interface LandCol {
  plot: RabPlot;
  /** Kunci di `frame.items`, sisi acuannya, dan apakah pernah diubah. */
  key: string;
  side: number;
  edited?: boolean;
  kind: 'K1' | 'KP';
  p: Pt;
  rot: number;
  w: number;
  l: number;
  h: number;
  /** Berdiri di sisi tanpa dinding. */
  bare: boolean;
}
interface LandLine {
  plot: RabPlot;
  key: string;
  side: number;
  edited?: boolean;
  a: Pt;
  b: Pt;
}
export interface LandBeam extends LandLine {
  kind: 'SLOOF' | 'INDUK' | 'ANAK';
  w: number;
  h: number;
  /** Tepi atas dari muka tanah (m). */
  top: number;
  link?: boolean;
}
export interface LandFrame {
  cols: LandCol[];
  beams: LandBeam[];
  /** Pondasi batu kali menerus. */
  stone: LandLine[];
  /** Struktur buatan sistem yang dihapus, untuk dipulihkan. */
  gone: { plot: RabPlot; key: string; kind: RabLandKind; a: Pt; b?: Pt }[];
}

const frameCache = new WeakMap<RabSiteModel, LandFrame>();
const NONE: LandFrame = { cols: [], beams: [], stone: [], gone: [] };

/** Letak [t, d] terhadap sisi → titik denah, dan sebaliknya. */
type Axis = Pick<LandSide, 'a' | 'u' | 'n'>;
const fromSide = (s: Axis, [t, d]: Pt): Pt => [r3(s.a[0] + s.u[0] * t + s.n[0] * d), r3(s.a[1] + s.u[1] * t + s.n[1] * d)];
const toSide = (s: Axis, p: Pt): Pt => {
  const v = [p[0] - s.a[0], p[1] - s.a[1]];
  return [r3(v[0] * s.u[0] + v[1] * s.u[1]), r3(v[0] * s.n[0] + v[1] * s.n[1])];
};
const angOf = (s: Axis) => r2((Math.atan2(s.u[1], s.u[0]) * 180) / Math.PI);

/** Kolom, sloof, pondasi & balok semua tanah. `site` = denah asli (bukan pandangan hitungan). */
export function landFrame(site: RabSiteModel): LandFrame {
  if (!site.plots?.some((p) => frameOn(p.frame))) return NONE;
  const hit = frameCache.get(site);
  if (hit) return hit;
  const st = structureOf(site);
  const floor = landFloor(site);
  const house = columnsOf(site, floor);
  const lines = houseLines(site, floor);
  const out: LandFrame = { cols: [], beams: [], stone: [], gone: [] };
  const colSize = (kind: LandCol['kind']) => (kind === 'K1' ? [st.col_size, Number(st.col_l) || st.col_size] : [st.prac_size, Number(st.prac_l) || st.prac_size]);
  /** Letak kolom buatan sistem sebelum diubah: kolom yang dipindah / dihapus tidak memunculkan kolom lain di tempatnya. */
  const spots: Pt[] = [];
  const putCol = (s: LandSide, key: string, kind0: LandCol['kind'], p0: Pt, it: RabLandItem | undefined) => {
    const kind = it?.kind === 'K1' || it?.kind === 'KP' ? it.kind : kind0;
    if (it?.off) return void out.gone.push({ plot: s.plot, key, kind, a: p0 });
    const [w, l] = colSize(kind);
    // Kolom sudut selalu mengacu ke sisi yang berawal di sudut itu, walau dibuat dari sisi sebelumnya.
    const c = key.startsWith('K:C') ? Number(key.slice(3)) : s.i;
    const ax = c === s.i ? s : axisOf(s.plot, c);
    out.cols.push({ plot: s.plot, key, side: c, ...(it ? { edited: true } : {}), kind, p: it?.a ? fromSide(ax, it.a) : p0, rot: it?.rot != null ? r2(angOf(ax) + it.rot) : angOf(s), w: Number(it?.w) || w, l: Number(it?.l) || l, h: Number(it?.h) || s.h, bare: !s.set.wall || !!it?.a });
  };
  const putBeam = (s: LandSide, key: string, seg: Pick<LandBeam, 'kind' | 'a' | 'b' | 'w' | 'h' | 'top' | 'link'>, it: RabLandItem | undefined) => {
    if (it?.off) return void out.gone.push({ plot: s.plot, key, kind: seg.kind, a: seg.a, b: seg.b });
    const kind = it?.kind === 'INDUK' || it?.kind === 'ANAK' ? it.kind : seg.kind;
    const def = kind === seg.kind ? seg : { w: manualBeamW(site, kind === 'ANAK' ? 'ANAK' : 'INDUK'), h: beamH(site, kind === 'ANAK' ? 'ANAK' : 'INDUK', s.h) };
    out.beams.push({ ...seg, plot: s.plot, key, side: s.i, ...(it ? { edited: true } : {}), kind, a: it?.a ? fromSide(s, it.a) : seg.a, b: it?.b ? fromSide(s, it.b) : seg.b, w: Number(it?.w) || def.w, h: Number(it?.h) || def.h, top: kind === 'SLOOF' ? 0 : (it?.top ?? seg.top) });
  };
  const putStone = (s: LandSide, key: string, a: Pt, b: Pt, it: RabLandItem | undefined) => {
    if (it?.off) return void out.gone.push({ plot: s.plot, key, kind: 'PONDASI', a, b });
    out.stone.push({ plot: s.plot, key, side: s.i, ...(it ? { edited: true } : {}), a: it?.a ? fromSide(s, it.a) : a, b: it?.b ? fromSide(s, it.b) : b });
  };
  const free = (p: Pt) => !house.some((c) => Math.hypot(c.x - p[0], c.y - p[1]) < SAME_COL) && !spots.some((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < SAME_COL);
  for (const s of landSides(site)) {
    const f = s.plot.frame!;
    if (s.set.off) continue;
    const its = f.items || {};
    const N = s.plot.pts.length;
    const col = (kind: LandCol['kind'], t: number, key: string) => {
      const p = at(s, t);
      if (!free(p)) return;
      spots.push(p);
      putCol(s, key, kind, p, its[key]);
    };
    const gap = Math.max(0.5, Number(f.gap) || FRAME_GAP);
    /** Titik kolom induk tiap bagian sisi: jarak dari awal sisi & kuncinya (sudut tanah dipakai bersama dua sisi). */
    const parts = s.solid.map(([a, b], j) => {
      const k = Math.max(1, Math.ceil((b - a) / gap - 1e-6));
      return Array.from({ length: k + 1 }, (_, q) => {
        const t = a + ((b - a) * q) / k;
        return { t, key: t < 0.01 ? `K:C${s.i}` : t > s.len - 0.01 ? `K:C${(s.i + 1) % N}` : `K:${s.i}:${j}/${s.solid.length}:${q}/${k}` };
      });
    });
    if (f.kolom) for (const q of parts.flat()) col('K1', q.t, q.key);
    // Kolom anak setelah semua kolom induk sisi ini, di tengah tiap bentang.
    if (f.kolom_anak && s.set.wall) parts.forEach((ts, j) => ts.slice(1).forEach((q, k) => q.t - ts[k].t > 1 && col('KP', (q.t + ts[k].t) / 2, `P:${s.i}:${j}/${s.solid.length}:${k}/${ts.length - 1}`)));
    s.free.forEach(([a, b], j) => {
      const [A, B] = [at(s, a), at(s, b)];
      const id = `${s.i}:${j}/${s.free.length}`;
      if (f.sloof) putBeam(s, `S:${id}`, { kind: 'SLOOF', a: A, b: B, w: st.sloof_w, h: st.sloof_h, top: 0 }, its[`S:${id}`]);
      if (f.pondasi) putStone(s, `F:${id}`, A, B, its[`F:${id}`]);
    });
    if (s.set.wall)
      s.solid.forEach(([a, b], j) => {
        const seg = { a: at(s, a), b: at(s, b) };
        const id = `${s.i}:${j}/${s.solid.length}`;
        if (f.induk) putBeam(s, `B:${id}`, { ...seg, kind: 'INDUK', w: manualBeamW(site, 'INDUK'), h: beamH(site, 'INDUK', s.h), top: s.h }, its[`B:${id}`]);
        if (f.anak) putBeam(s, `A:${id}`, { ...seg, kind: 'ANAK', w: manualBeamW(site, 'ANAK'), h: beamH(site, 'ANAK', s.h), top: r3(s.h / 2 + beamH(site, 'ANAK', s.h) / 2) }, its[`A:${id}`]);
      });
    if (f.link_sloof || f.link_balok)
      for (const nd of parts.flat()) {
        const p = at(s, nd.t);
        const d = rayTo(p, s.n, lines, Number(f.link_max) || FRAME_LINK);
        // Sudut tanah dipakai dua sisi, dan sambungan sejajar sisi sebelah tidak perlu: sudah ada sloof / balok sisinya.
        if (d == null || d < SAME_COL) continue;
        const q: Pt = [r3(p[0] + s.n[0] * d), r3(p[1] + s.n[1] * d)];
        const mid: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        if (plotSides(s.plot.pts).some((e, i) => i !== s.i && distToSeg(mid, e.a, e.b) < SAME_COL)) continue;
        const id = `${s.i}|${nd.key}`;
        if (f.link_sloof) putBeam(s, `LS:${id}`, { kind: 'SLOOF', a: p, b: q, w: st.sloof_w, h: st.sloof_h, top: 0, link: true }, its[`LS:${id}`]);
        if (f.link_balok) putBeam(s, `LB:${id}`, { kind: 'INDUK', a: p, b: q, w: manualBeamW(site, 'INDUK'), h: beamH(site, 'INDUK', s.h), top: s.h, link: true }, its[`LB:${id}`]);
      }
  }
  // Tambahan sendiri, juga di sisi yang strukturnya dimatikan.
  for (const s of landSides(site))
    for (const [key, it] of Object.entries(s.plot.frame!.items || {})) {
      if (key[0] !== '+' || (it.side ?? 0) !== s.i || !it.a || !it.kind) continue;
      if (it.kind === 'K1' || it.kind === 'KP') {
        putCol(s, key, it.kind, fromSide(s, it.a), it);
        continue;
      }
      if (!it.b) continue;
      const [a, b] = [fromSide(s, it.a), fromSide(s, it.b)];
      if (it.kind === 'PONDASI') putStone(s, key, a, b, it);
      else {
        const slf = it.kind === 'SLOOF';
        const bk = it.kind === 'ANAK' ? 'ANAK' : 'INDUK';
        const bh = slf ? st.sloof_h : beamH(site, bk, s.h);
        putBeam(s, key, { kind: it.kind, a, b, w: slf ? st.sloof_w : manualBeamW(site, bk), h: bh, top: slf ? 0 : it.kind === 'ANAK' ? r3(s.h / 2 + bh / 2) : s.h }, it);
      }
    }
  frameCache.set(site, out);
  return out;
}

/** Jarak dari p searah n sampai dinding bangunan pertama (≤ max), atau null. */
function rayTo(p: Pt, n: Pt, lines: [Pt, Pt][], max: number): number | null {
  let best: number | null = null;
  for (const [a, b] of lines) {
    const e: Pt = [b[0] - a[0], b[1] - a[1]];
    const den = n[0] * e[1] - n[1] * e[0];
    if (Math.abs(den) < 1e-6) continue;
    const w: Pt = [a[0] - p[0], a[1] - p[1]];
    const d = (w[0] * e[1] - w[1] * e[0]) / den;
    const k = (w[0] * n[1] - w[1] * n[0]) / den;
    if (d > 0.02 && d <= max && k > -0.001 && k < 1.001 && (best == null || d < best)) best = d;
  }
  return best;
}

export interface LandTotals {
  k1: { n: number; m: number; m3: number };
  kp: { n: number; m: number; m3: number };
  sloof: { m: number; m3: number };
  balok: { m: number; m3: number };
  /** Panjang pondasi batu kali (m'). */
  stone: number;
}
const segLen = (s: { a: Pt; b: Pt }) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);

export function landTotals(site: RabSiteModel, plotId?: string): LandTotals {
  const F = landFrame(site);
  const mine = <T extends { plot: RabPlot }>(l: T[]) => (plotId ? l.filter((x) => x.plot.id === plotId) : l);
  const cols = (k: LandCol['kind']) => mine(F.cols).filter((c) => c.kind === k).reduce((t, c) => ({ n: t.n + 1, m: t.m + c.h, m3: t.m3 + c.h * c.w * c.l }), { n: 0, m: 0, m3: 0 });
  const beams = (sloof: boolean) => mine(F.beams).filter((b) => (b.kind === 'SLOOF') === sloof).reduce((t, b) => ({ m: t.m + segLen(b), m3: t.m3 + segLen(b) * b.w * b.h }), { m: 0, m3: 0 });
  return { k1: cols('K1'), kp: cols('KP'), sloof: beams(true), balok: beams(false), stone: mine(F.stone).reduce((t, s) => t + segLen(s), 0) };
}

// ---------------------------------------------------------------- gambar

const ring = (layer: Prim['layer'], q: Pt[]): Prim[] => q.map((p, i) => ({ k: 'L', layer, x1: r3(p[0]), y1: r3(p[1]), x2: r3(q[(i + 1) % q.length][0]), y2: r3(q[(i + 1) % q.length][1]) }));
export function bandQuad(b: { a: Pt; b: Pt; w: number }): [Pt, Pt, Pt, Pt] {
  const L = segLen(b) || 1;
  const [ux, uy] = [(b.b[0] - b.a[0]) / L, (b.b[1] - b.a[1]) / L];
  const h = b.w / 2;
  const P = (p: Pt, e: number, s: number): Pt => [p[0] + ux * e - uy * s, p[1] + uy * e + ux * s];
  return [P(b.a, -h, h), P(b.b, h, h), P(b.b, h, -h), P(b.a, -h, -h)];
}
export function colQuad(c: LandCol): Pt[] {
  const g = (c.rot * Math.PI) / 180;
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) => [c.p[0] + (x * c.w * Math.cos(g) - y * c.l * Math.sin(g)) / 2, c.p[1] + (x * c.w * Math.sin(g) + y * c.l * Math.cos(g)) / 2] as Pt);
}

const shown = (p: RabPlot) => !p.view_hidden;
/** Tebal garis muka luar dinding Dempet Tetangga (kali garis biasa). */
const NEIGHBOR_W = 1.5;

/** Dinding tanah di denah lantai terbawah: garis as, muka & ujungnya, dan pita isinya. */
export function landWallPrims(site: RabSiteModel, floor: number): { prims: Prim[]; bands: Pt[][] } {
  if (floor !== landFloor(site)) return { prims: [], bands: [] };
  const ws = landWalls(site).filter((w) => shown(w.plot));
  return {
    prims: ws.flatMap((w): Prim[] => {
      const [o0, o1, i1, i0] = w.quad;
      const ln = (layer: Prim['layer'], a: Pt, b: Pt): Prim => ({ k: 'L', layer, x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
      // Dempet Tetangga: muka luar digambar tebal ke arah dalam, sama dengan dinding ruangan (neighborWallPrims).
      const k = (0.025 * NEIGHBOR_W) / 2;
      const deep = (p: Pt): Pt => [r3(p[0] - w.out[0] * k), r3(p[1] - w.out[1] * k)];
      const thick: Prim[] = w.wall === 'DEMPET_TETANGGA' ? [{ ...(ln('DINDING', deep(o0), deep(o1)) as Extract<Prim, { k: 'L' }>), w: NEIGHBOR_W }] : [];
      return [ln('AS', w.a, w.b), ln('DINDING', o0, o1), ln('DINDING', i0, i1), ln('DINDING', o0, i0), ln('DINDING', o1, i1), ...thick];
    }),
    bands: ws.map((w) => w.quad),
  };
}

export const landColumnPrims = (site: RabSiteModel, floor: number): Prim[] =>
  floor !== landFloor(site)
    ? []
    : landFrame(site).cols.filter((c) => shown(c.plot)).flatMap((c) => {
        const q = colQuad(c);
        return [...ring('KOLOM', q), ...(c.kind === 'K1' ? ([[0, 2], [1, 3]] as const).map(([i, j]): Prim => ({ k: 'L', layer: 'KOLOM', x1: r3(q[i][0]), y1: r3(q[i][1]), x2: r3(q[j][0]), y2: r3(q[j][1]) })) : [])];
      });

/** Sloof tanah di filter Sloof; baloknya bersama balok di puncak dinding lantai terbawah (`src`). */
export const landBeamPrims = (site: RabSiteModel, src: number, layer: 'SLOOF' | 'BALOK' | 'RING'): Prim[] =>
  src !== landFloor(site) ? [] : landFrame(site).beams.filter((b) => shown(b.plot) && (b.kind === 'SLOOF') === (layer === 'SLOOF')).flatMap((b) => ring(layer, bandQuad(b)));

// ---------------------------------------------------------------- cat

export const facePaint = (f: RabPlotFrame, i: number, face: 'in' | 'out'): RabPlotPaint => sideOf(f, i)[face] ?? f[face] ?? { use: 'OUT' };

/** Warna muka dinding tanah di titik (x, y); null = titik itu bukan di dinding tanah. */
export function landPainter(site: RabSiteModel, colorOf: (p: RabPlotPaint) => string, baseZ = 0): (x: number, y: number, z: number) => string | null {
  const ws = landWalls(site).filter((w) => shown(w.plot));
  if (!ws.length) return () => null;
  const reach = Math.max(drawWallT(site) / 2, structureOf(site).col_size / 2) + 0.12;
  return (x, y, z) => {
    let best: { d: number; c: string } | null = null;
    for (const w of ws) {
      const d = distToSeg([x, y], w.a, w.b);
      if (d > reach || (best && d >= best.d) || z > baseZ + groundAt(site, w.a[0], w.a[1]) + w.h + 1) continue;
      const o = (x - w.a[0]) * w.out[0] + (y - w.a[1]) * w.out[1];
      best = { d, c: colorOf(facePaint(w.plot.frame!, w.side, o > 0 ? 'out' : 'in')) };
    }
    return best?.c ?? null;
  };
}

// ---------------------------------------------------------------- ubah

export const patchSide = (f: RabPlotFrame, i: number, p: Partial<RabPlotSide>): RabPlotFrame => {
  const next = Object.fromEntries(Object.entries({ ...sideOf(f, i), ...p }).filter(([, v]) => v !== undefined && v !== false)) as RabPlotSide;
  const { [String(i)]: _, ...rest } = f.sides || {};
  void _;
  const sides = Object.keys(next).length ? { ...rest, [String(i)]: next } : rest;
  return { ...f, sides: Object.keys(sides).length ? sides : undefined };
};

/** Urutan ganti cepat, sama dengan dinding ruangan (tanpa railing & parapet). */
export const LAND_CYCLE = ['LUAR', 'DEMPET_RUANG', 'DEMPET_TETANGGA', undefined] as const;
export const nextLandWall = (f: RabPlotFrame | undefined, i: number): RabPlotSide['wall'] => LAND_CYCLE[(LAND_CYCLE.indexOf(f?.sides?.[String(i)]?.wall) + 1) % LAND_CYCLE.length];

/** Garis sisi tanah di denah untuk diklik: ruas dindingnya, atau seluruh sisi bila belum berdinding. */
export function landWallLines(site: RabSiteModel, floor: number): { plot: RabPlot; side: number; name: string; a: Pt; b: Pt }[] {
  if (floor !== landFloor(site)) return [];
  const ws = landWalls(site);
  return (site.plots || [])
    .filter((p) => shown(p) && p.pts.length >= 3)
    .flatMap((plot) =>
      plotSides(plot.pts).flatMap((s, side) => {
        if (s.len < 0.1) return [];
        const own = ws.filter((w) => w.plot.id === plot.id && w.side === side);
        return (own.length ? own : [s]).map((w) => ({ plot, side, name: s.name, a: w.a as Pt, b: w.b as Pt }));
      }),
    );
}

/** Yang bisa diubah pada struktur tanah; letak & putaran dalam koordinat denah. `null` = kembali ke bawaan. */
export interface LandItemPatch {
  kind?: RabLandKind;
  p?: Pt;
  a?: Pt;
  b?: Pt;
  rot?: number;
  w?: number | null;
  l?: number | null;
  h?: number | null;
  top?: number | null;
}
const isAdded = (key: string) => key[0] === '+';
const orU = (r: Record<string, RabLandItem>) => (Object.keys(r).length ? r : undefined);

/** Sumbu sisi ke-i sebuah tanah (tetap ada walau tanahnya belum punya struktur). */
function axisOf(plot: RabPlot, i: number): Axis {
  const s = plotSides(plot.pts)[i % plot.pts.length];
  const L = s.len || 1;
  let area = 0;
  plot.pts.forEach((q, k) => (area += q[0] * plot.pts[(k + 1) % plot.pts.length][1] - plot.pts[(k + 1) % plot.pts.length][0] * q[1]));
  const g = area > 0 ? 1 : -1;
  const u: Pt = [(s.b[0] - s.a[0]) / L, (s.b[1] - s.a[1]) / L];
  return { a: s.a, u, n: [-u[1] * g, u[0] * g] };
}
const nearSide = (plot: RabPlot, p: Pt): number => {
  let [best, bd] = [0, Infinity];
  plotSides(plot.pts).forEach((s, i) => {
    const d = s.len < 0.1 ? Infinity : distToSeg(p, s.a, s.b);
    if (d < bd - 1e-6) [best, bd] = [i, d];
  });
  return best;
};

/** Ubah beberapa struktur sebuah tanah sekaligus. */
export function patchLandItems(site: RabSiteModel, plot: RabPlot, list: { key: string; p: LandItemPatch }[]): RabPlotFrame {
  const f = plot.frame ?? {};
  const F = landFrame(site);
  const items = { ...f.items };
  for (const { key, p } of list) {
    const cur = [...F.cols, ...F.beams, ...F.stone].find((x) => x.plot.id === plot.id && x.key === key);
    if (!cur) continue;
    const ax = axisOf(plot, cur.side);
    const { p: at0, a, b, rot, ...rest } = p;
    const next: Record<string, unknown> = { ...items[key], ...rest };
    if (at0) next.a = toSide(ax, at0);
    if ('a' in cur && (a || b)) {
      next.a = toSide(ax, a ?? cur.a);
      next.b = toSide(ax, b ?? cur.b);
    }
    if (rot != null) next.rot = r2((((rot - angOf(ax)) % 360) + 360) % 360);
    for (const k of Object.keys(next)) if (next[k] == null) delete next[k];
    if (Object.keys(next).length) items[key] = next as RabLandItem;
    else delete items[key];
  }
  return { ...f, items: orU(items) };
}

/** Hapus: buatan sistem ditandai supaya bisa dipulihkan, tambahan sendiri dibuang. */
export function removeLandItems(plot: RabPlot, keys: string[]): RabPlotFrame {
  const items = { ...plot.frame?.items };
  for (const k of keys) if (isAdded(k)) delete items[k];
  else items[k] = { off: true };
  return { ...plot.frame, items: orU(items) };
}

/** Kembalikan ke buatan sistem; tanpa `keys` = semua (tambahan sendiri tetap ada). */
export function resetLandItems(plot: RabPlot, keys?: string[]): RabPlotFrame {
  return { ...plot.frame, items: orU(Object.fromEntries(Object.entries(plot.frame?.items || {}).filter(([k]) => isAdded(k) || (!!keys && !keys.includes(k))))) };
}

/** Tambah satu kolom (a) atau ruas balok / sloof / pondasi (a → b), menempel ke sisi tanah terdekat. */
export function addLandItem(plot: RabPlot, id: string, kind: RabLandKind, a: Pt, b?: Pt): RabPlotFrame {
  const side = nearSide(plot, b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a);
  const ax = axisOf(plot, side);
  return { ...plot.frame, items: { ...plot.frame?.items, [`+${id}`]: { kind, side, a: toSide(ax, a), ...(b ? { b: toSide(ax, b) } : {}) } } };
}

/**
 * Titik tanah ditambah / dihapus: `from(i)` = sisi lama untuk sisi baru i, `cut` = sisi lama yang bentuknya berubah. Tambahan
 * sendiri tetap di tempatnya; perubahan pada struktur buatan sistem ikut sisinya, kecuali di sisi yang berubah bentuk.
 */
export function carryLandItems(old: RabPlot, pts: Pt[], from: (i: number) => number, cut: number[], corner: (c: number) => number | null): RabPlotFrame['items'] {
  const src = old.frame?.items;
  if (!src) return undefined;
  const next: RabPlot = { ...old, pts };
  const to = new Map(pts.map((_, i) => [from(i), i] as const).filter(([o]) => !cut.includes(o)));
  const out: Record<string, RabLandItem> = {};
  const move = (it: RabLandItem, o: number, n: number): RabLandItem => {
    const [ax, bx] = [axisOf(old, o), axisOf(next, n)];
    const mv = (q: Pt | undefined) => q && toSide(bx, fromSide(ax, q));
    return { ...it, ...(it.side != null ? { side: n } : {}), ...(it.a ? { a: mv(it.a) } : {}), ...(it.b ? { b: mv(it.b) } : {}), ...(it.rot != null ? { rot: r2((((it.rot + angOf(ax) - angOf(bx)) % 360) + 360) % 360) } : {}) };
  };
  for (const [key, it] of Object.entries(src)) {
    if (isAdded(key) && it.a) {
      const o = it.side ?? 0;
      const [a, b] = [fromSide(axisOf(old, o), it.a), it.b && fromSide(axisOf(old, o), it.b)];
      out[key] = move(it, o, nearSide(next, b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a));
      continue;
    }
    let ok = true;
    const cOf = (c: string) => {
      const n = corner(Number(c));
      if (n == null) ok = false;
      return `K:C${n}`;
    };
    const sOf = (o: string) => {
      const n = to.get(Number(o));
      if (n == null) ok = false;
      return String(n);
    };
    const m = /^([A-Z]+):(\d+)(\|?)(.*)$/.exec(key);
    const nk = !m ? key.replace(/^K:C(\d+)$/, (_, c) => cOf(c)) : `${m[1]}:${sOf(m[2])}${m[3]}${m[4].replace(/^K:C(\d+)$/, (_, c) => cOf(c)).replace(/^K:(\d+):/, (_, o) => `K:${sOf(o)}:`)}`;
    if (ok) out[nk] = it;
  }
  return orU(out);
}

/** Tanah berdinding yang belum punya kolom, balok, sloof, maupun pondasi sendiri. */
export const landBare = (site: RabSiteModel): RabPlot[] =>
  (site.plots || []).filter((p) => !p.view_hidden && p.frame && !(p.frame.kolom || p.frame.induk || p.frame.sloof || p.frame.pondasi) && !Object.keys(p.frame.items || {}).length && Object.values(p.frame.sides || {}).some((s) => s.wall && !s.off));
/** Kolom induk, balok induk, sloof & pondasi untuk tanah-tanah itu (masuk RAB). */
export const withLandFrame = (site: RabSiteModel): RabSiteModel => {
  const ids = new Set(landBare(site).map((p) => p.id));
  return { ...site, plots: site.plots?.map((p) => (ids.has(p.id) ? { ...p, frame: { ...p.frame, kolom: true, induk: true, sloof: true, pondasi: true } } : p)) };
};
