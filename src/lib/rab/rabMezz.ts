/**
 * Mezzanine & split level: setengah lantai di dalam satu lantai, dengan tangga pendek dan railing sendiri.
 * MEZZ = pelat beton + balok + kolom, ruang di bawahnya tetap terpakai. SPLIT = lantai dinaikkan (urugan atau pelat).
 * Tepi yang menempel dinding tidak diberi railing atau kolom. Koordinat lokal: u = searah w, v = searah l, pusat di tengah.
 */
import type { RabMezz, RabMezzStair, RabRoom, RabSiteModel } from '@/types/rab';
import type { Solid3 } from './rab3d';
import { bathHosts, hostPt, sideHoles, type BathHost } from './rabBath';
import { floorBases, floorWallH } from './rabElevation';
import { coverZ } from './rab3dGeom';
import { pointInPoly, type Pt } from './rabGeom';
import { drawWallT, floorKey, layoutSite, roomPolyOf, type Prim } from './rabPlan';
import { barKg, begelLen, coverAt, rebarLengths, rebarSpec } from './rabRebar';
import { structureOf } from './rabStructure';

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const f = (v: number) => r2(v).toLocaleString('id-ID');
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export type MezzSide = 0 | 1 | 2 | 3;
export const MEZZ_LABEL: Record<RabMezz['kind'], string> = { MEZZ: 'Mezzanine', SPLIT: 'Split level' };
export const MEZZ_H: Record<RabMezz['kind'], [number, number, number]> = { MEZZ: [1.2, 4.5, 2.5], SPLIT: [0.2, 1.6, 0.9] };
export const MEZZ_SIDE: [number, number] = [0.8, 15];
/** Tinggi optrede paling besar & lebar injakan (m). */
const RISER = 0.18;
const GOING = 0.28;
export const STAIR_W: [number, number] = [0.6, 2];
/** Tebal pelat tangga, rabat di atas urugan, dan dinding penahan (m). */
const WAIST = 0.12;
const RABAT = 0.08;
const BRICK = 0.12;
export const MEZZ_RAIL = 0.9;
/** Jarak kolom paling jauh & bentang pelat sebelum diberi balok tengah (m). */
const COL_SPAN = 4;
const SLAB_SPAN = 3;
/** Jarak tepi yang masih dianggap menempel, dan jarak tarik magnetnya. */
const TOUCH = 0.06;
const SNAP = 0.15;

export const mezzOf = (site: RabSiteModel, floor?: number): RabMezz[] => (site.mezz || []).filter((m) => floor == null || m.floor === floor);
export const mezzById = (site: RabSiteModel, id: string | null | undefined) => (id ? site.mezz?.find((m) => m.id === id) : undefined);
export const saveMezz = (site: RabSiteModel, m: RabMezz): RabSiteModel => ({ ...site, mezz: site.mezz?.some((x) => x.id === m.id) ? site.mezz.map((x) => (x.id === m.id ? m : x)) : [...(site.mezz || []), m] });
export const dropMezz = (site: RabSiteModel, id: string): RabSiteModel => {
  const mezz = (site.mezz || []).filter((m) => m.id !== id);
  return { ...site, mezz: mezz.length ? mezz : undefined };
};

/** Ukuran yang berlaku (isian kosong = bawaan struktur proyek). */
export function mezzDims(site: RabSiteModel, m: RabMezz) {
  const st = structureOf(site);
  const low = Math.min(...site.rooms.map(floorKey));
  const base = m.kind === 'MEZZ' ? 'DAK' : (m.base ?? (m.floor === low ? 'URUG' : 'DAK'));
  return { base: base as 'DAK' | 'URUG', t: m.t ?? st.slab_t, bw: m.beam_w ?? st.beam_w, bh: Math.max(0, Math.min(m.beam_h ?? 0.25, m.h - (m.t ?? st.slab_t))), col: m.col ?? st.col_size, cols: m.cols !== false, rail: m.rail ?? m.h > 0.6, low: m.floor === low };
}

export const mezzWorld = (m: Pick<RabMezz, 'x' | 'y' | 'rot'>, u: number, v: number): Pt => {
  const a = ((Number(m.rot) || 0) * Math.PI) / 180;
  return [r3(m.x + u * Math.cos(a) - v * Math.sin(a)), r3(m.y + u * Math.sin(a) + v * Math.cos(a))];
};
export const mezzLocal = (m: Pick<RabMezz, 'x' | 'y' | 'rot'>, x: number, y: number): Pt => {
  const a = ((Number(m.rot) || 0) * Math.PI) / 180;
  const [dx, dy] = [x - m.x, y - m.y];
  return [dx * Math.cos(a) + dy * Math.sin(a), -dx * Math.sin(a) + dy * Math.cos(a)];
};
export const mezzCorners = (m: RabMezz): Pt[] => [mezzWorld(m, -m.w / 2, -m.l / 2), mezzWorld(m, m.w / 2, -m.l / 2), mezzWorld(m, m.w / 2, m.l / 2), mezzWorld(m, -m.w / 2, m.l / 2)];
/** Bingkai satu sisi (lokal): titik awal, arah, normal keluar, panjang. */
export function sideOf(m: Pick<RabMezz, 'w' | 'l'>, s: MezzSide): { A: Pt; d: Pt; n: Pt; len: number } {
  const [a, b] = [m.w / 2, m.l / 2];
  if (s === 0) return { A: [-a, b], d: [1, 0], n: [0, 1], len: m.w };
  if (s === 1) return { A: [a, -b], d: [0, 1], n: [1, 0], len: m.l };
  if (s === 2) return { A: [-a, -b], d: [1, 0], n: [0, -1], len: m.w };
  return { A: [-a, -b], d: [0, 1], n: [-1, 0], len: m.l };
}
const SIDES: MezzSide[] = [0, 1, 2, 3];
/** Titik lokal sejauh `o` di sepanjang sisi dan `k` ke luar. */
const onSide = (m: Pick<RabMezz, 'w' | 'l'>, s: MezzSide, o: number, k = 0): Pt => {
  const e = sideOf(m, s);
  return [e.A[0] + e.d[0] * o + e.n[0] * k, e.A[1] + e.d[1] * o + e.n[1] * k];
};

// ---------------------------------------------------------------- tepi & dinding

/** Dinding yang menghadap satu sisi: jarak (m, + = masih ada celah) dan rentangnya di sepanjang sisi. */
function facing(site: RabSiteModel, m: RabMezz, s: MezzSide): { h: BathHost; gap: number; a: number; b: number }[] {
  const e = sideOf(m, s);
  const A = mezzWorld(m, ...e.A);
  const o = mezzWorld({ x: 0, y: 0, rot: m.rot }, ...e.d);
  const n = mezzWorld({ x: 0, y: 0, rot: m.rot }, ...e.n);
  return bathHosts(site).flatMap((h) => {
    if (h.floor !== m.floor || n[0] * h.f.n[0] + n[1] * h.f.n[1] > -0.995) return [];
    const [p, q] = [hostPt(h, h.s0, h.t2), hostPt(h, h.s1, h.t2)];
    const t = [p, q].map((c) => (c[0] - A[0]) * o[0] + (c[1] - A[1]) * o[1]).sort((x, y) => x - y);
    const [a, b] = [Math.max(0, t[0]), Math.min(e.len, t[1])];
    return b - a > 0.05 ? [{ h, gap: (p[0] - A[0]) * n[0] + (p[1] - A[1]) * n[1], a: r3(a), b: r3(b) }] : [];
  });
}
/** Bagian sisi yang menempel dinding. */
export function touching(site: RabSiteModel, m: RabMezz, s: MezzSide): [number, number][] {
  const l = facing(site, m, s).filter((x) => Math.abs(x.gap) < TOUCH).map((x) => [x.a, x.b] as [number, number]).sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const x of l) {
    const p = out[out.length - 1];
    if (p && x[0] <= p[1] + 0.3) p[1] = Math.max(p[1], x[1]);
    else out.push([...x]);
  }
  return out;
}
/** Sisa rentang [0, len] setelah dikurangi `cut`. */
function rest(len: number, cut: [number, number][]): [number, number][] {
  let out: [number, number][] = [[0, len]];
  for (const [a, b] of cut) out = out.flatMap(([p, q]): [number, number][] => [[p, Math.min(q, a)], [Math.max(p, b), q]]);
  return out.filter(([p, q]) => q - p > 0.1);
}

/** Tepi yang hampir menyentuh dinding ditarik rapat. `sides` = sisi yang sedang bergerak; `size` = hanya sisi itu yang pindah. */
export function snapMezz(site: RabSiteModel, m0: RabMezz, sides: MezzSide[], size = false): RabMezz {
  let m = m0;
  for (const pair of size ? sides.map((s) => [s]) : [sides.filter((s) => s % 2 === 0), sides.filter((s) => s % 2 === 1)]) {
    const best = pair.flatMap((s) => facing(site, m, s).map((x) => ({ s, gap: x.gap }))).filter((x) => Math.abs(x.gap) < SNAP && Math.abs(x.gap) > 1e-4).sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap))[0];
    if (!best) continue;
    const e = sideOf(m, best.s);
    const [x, y] = mezzWorld(m, (e.n[0] * best.gap) / (size ? 2 : 1), (e.n[1] * best.gap) / (size ? 2 : 1));
    m = { ...m, x, y, ...(size ? (best.s % 2 ? { w: r3(m.w + best.gap) } : { l: r3(m.l + best.gap) }) : {}) };
  }
  return m;
}
export function moveMezz(site: RabSiteModel, m: RabMezz, x: number, y: number, free = false): RabMezz {
  const q = (v: number) => (free ? r2(v) : Math.round(v * 20) / 20);
  const n = { ...m, x: q(x), y: q(y) };
  return free ? n : snapMezz(site, n, SIDES);
}
/** Tarik satu sisi sejauh `d` ke luar; sisi seberangnya diam, tangga tetap di tempatnya. */
export function sizeMezz(site: RabSiteModel, m: RabMezz, s: MezzSide, d: number, free = false): RabMezz {
  const e = sideOf(m, s);
  const from = s % 2 ? m.w : m.l;
  const step = free ? 100 : 20;
  const to = r3(clamp(Math.round((from + d) * step) / step, MEZZ_SIDE[0], MEZZ_SIDE[1]));
  const k = (to - from) / 2;
  const [x, y] = mezzWorld(m, e.n[0] * k, e.n[1] * k);
  let n: RabMezz = { ...m, x, y, ...(s % 2 ? { w: to } : { l: to }) };
  if (!free) n = snapMezz(site, n, [s], true);
  const st = m.stair;
  // Sisi awal bergeser: jarak tangga dari ujung awal ikut disesuaikan.
  if (st && s >= 2 && st.side % 2 !== s % 2) n = { ...n, stair: { ...st, off: r3(st.off + (s % 2 ? n.w - m.w : n.l - m.l)) } };
  return fitStair(n);
}
export const liftMezz = (m: RabMezz, h: number, free = false): RabMezz => {
  const [a, b] = MEZZ_H[m.kind];
  return fitStair({ ...m, h: r3(clamp(free ? r2(h) : Math.round(h * 20) / 20, a, b)) });
};

// ---------------------------------------------------------------- tangga pendek

export const mezzRisers = (m: Pick<RabMezz, 'h'>) => Math.max(1, Math.ceil(m.h / RISER - 1e-6));
/** Panjang tangga ke arah turunnya (tanpa bordes). */
export const mezzRun = (m: Pick<RabMezz, 'h'>) => r3((mezzRisers(m) - 1) * GOING);
function fitStair(m: RabMezz): RabMezz {
  const s = m.stair;
  if (!s) return m;
  const len = sideOf(m, s.side).len;
  const w = r3(clamp(s.w, STAIR_W[0], Math.min(STAIR_W[1], len)));
  return { ...m, stair: { ...s, w, off: r3(clamp(s.off, 0, len - w)) } };
}
export const setStair = (m: RabMezz, s: RabMezzStair | null): RabMezz => fitStair({ ...m, stair: s });
/** Seret tangga ke titik denah: sisi yang paling dekat, `grab` = jarak titik pegang dari ujung awal tangga. */
export function dragStair(m: RabMezz, x: number, y: number, grab: number, free = false): RabMezz {
  if (!m.stair) return m;
  const [u, v] = mezzLocal(m, x, y);
  const out = SIDES.map((s) => {
    const e = sideOf(m, s);
    return { s, k: (u - e.A[0]) * e.n[0] + (v - e.A[1]) * e.n[1], o: (u - e.A[0]) * e.d[0] + (v - e.A[1]) * e.d[1] };
  });
  const cur = out[m.stair.side];
  const far = out.reduce((a, b) => (b.k > a.k ? b : a));
  const to = far.k > 0.05 && far.k > cur.k + 0.1 ? far : cur;
  const off = to.o - (to.s === m.stair.side ? grab : m.stair.w / 2);
  return setStair(m, { ...m.stair, side: to.s, off: free ? r2(off) : Math.round(off * 20) / 20 });
}

export interface MezzStep {
  /** 4 titik lokal: dua di sisi bawah (jauh dari lantai), dua di sisi atas. */
  poly: [Pt, Pt, Pt, Pt];
  z: number;
}
/** Anak tangga dari bawah ke atas, bordes atas (SEJAJAR), dan garis tengah jalurnya (lokal). */
export function mezzStair(m: RabMezz): { steps: MezzStep[]; land: [Pt, Pt, Pt, Pt] | null; line: Pt[]; riser: number; n: number; run: number } | null {
  const s = m.stair;
  if (!s) return null;
  const n = mezzRisers(m);
  const riser = m.h / n;
  const run = mezzRun(m);
  const par = s.dir === 'SEJAJAR';
  const P = (o: number, k: number) => onSide(m, s.side, o, k);
  const steps: MezzStep[] = [];
  for (let i = 0; i < n - 1; i++) {
    // Jarak dari ujung atas: anak tangga paling bawah paling jauh.
    const [far, near] = [(n - 1 - i) * GOING, (n - 2 - i) * GOING];
    const at = (d: number): number => (s.flip ? s.off - d : s.off + s.w + d);
    steps.push({ z: r3((i + 1) * riser), poly: par ? [P(at(far), 0), P(at(far), s.w), P(at(near), s.w), P(at(near), 0)] : [P(s.off, far), P(s.off + s.w, far), P(s.off + s.w, near), P(s.off, near)] });
  }
  const mid = s.off + s.w / 2;
  const foot = par ? P(s.flip ? s.off - run : s.off + s.w + run, s.w / 2) : P(mid, run);
  return { steps, land: par ? [P(s.off, 0), P(s.off + s.w, 0), P(s.off + s.w, s.w), P(s.off, s.w)] : null, line: par ? [foot, P(mid, s.w / 2), P(mid, 0)] : [foot, P(mid, 0)], riser, n, run };
}

// ---------------------------------------------------------------- railing, kolom, balok

/** Railing: garis lokal dengan tinggi kaki di kedua ujung (m dari lantai ruangan). */
export function mezzRails(site: RabSiteModel, m: RabMezz): { a: Pt; b: Pt; za: number; zb: number }[] {
  if (!mezzDims(site, m).rail) return [];
  const out: { a: Pt; b: Pt; za: number; zb: number }[] = [];
  const s = m.stair;
  for (const k of SIDES) {
    const e = sideOf(m, k);
    const cut = touching(site, m, k);
    if (s && s.side === k) cut.push([s.off, s.off + s.w]);
    for (const [a, b] of rest(e.len, cut)) out.push({ a: onSide(m, k, a, -0.04), b: onSide(m, k, b, -0.04), za: m.h, zb: m.h });
  }
  const g = mezzStair(m);
  if (g && s && g.steps.length) {
    const low = g.steps[0];
    const in4 = (p: Pt, q: Pt): Pt => {
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [p[0] + ((q[0] - p[0]) * 0.04) / L, p[1] + ((q[1] - p[1]) * 0.04) / L];
    };
    const top = g.steps[g.steps.length - 1];
    // Sisi luar (dan sisi dalam bila tegak lurus tepi).
    const lines: [Pt, Pt][] = [[in4(low.poly[1], low.poly[0]), in4(top.poly[2], top.poly[3])]];
    if (s.dir !== 'SEJAJAR') lines.push([in4(low.poly[0], low.poly[1]), in4(top.poly[3], top.poly[2])]);
    for (const [a, b] of lines) out.push({ a, b, za: low.z, zb: m.h });
    if (g.land) {
      out.push({ a: in4(g.land[3], g.land[0]), b: in4(g.land[2], g.land[1]), za: m.h, zb: m.h });
      const [p, q] = s.flip ? [g.land[1], g.land[2]] : [g.land[0], g.land[3]];
      out.push({ a: in4(p, s.flip ? g.land[0] : g.land[1]), b: in4(q, s.flip ? g.land[3] : g.land[2]), za: m.h, zb: m.h });
    }
  }
  return out;
}

/** Kolom (pusat, lokal): sudut yang tidak menempel dinding, dan tepi terbuka yang lebih panjang dari 4 m. */
export function mezzCols(site: RabSiteModel, m: RabMezz): Pt[] {
  const D = mezzDims(site, m);
  if (D.base === 'URUG' || !D.cols || m.h - D.t - D.bh < 0.1) return [];
  const T = SIDES.map((s) => touching(site, m, s));
  const on = (s: MezzSide, o: number) => T[s].some(([a, b]) => o > a - 0.25 && o < b + 0.25);
  const c = D.col / 2;
  const out: Pt[] = [];
  const put = (p: Pt) => {
    if (!out.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.3)) out.push([r3(p[0]), r3(p[1])]);
  };
  // Sudut [sisi mendatar, sisi tegak, ujungnya].
  for (const [h, v, eh, ev] of [[2, 3, 0, 0], [2, 1, 1, 0], [0, 1, 1, 1], [0, 3, 0, 1]] as [MezzSide, MezzSide, 0 | 1, 0 | 1][]) {
    if (on(h, eh * m.w) || on(v, ev * m.l)) continue;
    put([(eh ? 1 : -1) * (m.w / 2 - c), (ev ? 1 : -1) * (m.l / 2 - c)]);
  }
  for (const s of SIDES) {
    const e = sideOf(m, s);
    for (const [a, b] of rest(e.len, T[s])) {
      const n = Math.ceil((b - a) / COL_SPAN - 1e-6);
      for (let i = 1; i < n; i++) put(onSide(m, s, a + ((b - a) * i) / n, -c));
    }
  }
  return out;
}
/** Balok (garis as, lokal): keliling + balok tengah bila bentang pelatnya lebih dari 3 m. */
export function mezzBeams(site: RabSiteModel, m: RabMezz): [Pt, Pt][] {
  const D = mezzDims(site, m);
  if (D.base === 'URUG' || D.bh < 0.03) return [];
  const [a, b, k] = [m.w / 2, m.l / 2, D.bw / 2];
  const out: [Pt, Pt][] = [
    [[-a, -b + k], [a, -b + k]],
    [[-a, b - k], [a, b - k]],
    [[-a + k, -b + 2 * k], [-a + k, b - 2 * k]],
    [[a - k, -b + 2 * k], [a - k, b - 2 * k]],
  ];
  const n = Math.ceil(Math.min(m.w, m.l) / SLAB_SPAN - 1e-6);
  for (let i = 1; i < n; i++) {
    if (m.w <= m.l) out.push([[-a + (m.w * i) / n, -b + 2 * k], [-a + (m.w * i) / n, b - 2 * k]]);
    else out.push([[-a + 2 * k, -b + (m.l * i) / n], [a - 2 * k, -b + (m.l * i) / n]]);
  }
  return out;
}

// ---------------------------------------------------------------- pasang & peringatan

const roomAt = (site: RabSiteModel, floor: number, x: number, y: number): { r: RabRoom; poly: Pt[] } | null => {
  const pos = layoutSite(site);
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc || r.area || floorKey(r) !== floor) continue;
    const poly = roomPolyOf(r, rc);
    if (pointInPoly(poly, x, y)) return { r, poly };
  }
  return null;
};
/**
 * Bawaan: setengah ruangan yang ditunjuk, menempel di dinding terdekat, tangganya di tepi seberang.
 * Bentuk & letak tangga dicari yang tidak menabrak dinding atau pintu.
 */
export function newMezz(site: RabSiteModel, floor: number, p: { x: number; y: number }, kind: RabMezz['kind'], id: string): RabMezz | null {
  const q = roomAt(site, floor, p.x, p.y);
  if (!q) return null;
  const t2 = drawWallT(site) / 2;
  const [xs, ys] = [q.poly.map((c) => c[0]), q.poly.map((c) => c[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs) + t2, Math.max(...xs) - t2, Math.min(...ys) + t2, Math.max(...ys) - t2];
  const base = { id, floor, kind, h: MEZZ_H[kind][2] };
  const boxy = q.poly.length === 4 && q.poly.every((c) => (Math.abs(c[0] - x0 + t2) < 0.02 || Math.abs(c[0] - x1 - t2) < 0.02) && (Math.abs(c[1] - y0 + t2) < 0.02 || Math.abs(c[1] - y1 - t2) < 0.02));
  let m: RabMezz;
  let side: MezzSide = 0;
  if (boxy) {
    // Dinding terdekat: atas, kanan, bawah, kiri → tangga di sisi seberangnya.
    const near = [p.y - y0, x1 - p.x, y1 - p.y, p.x - x0].reduce((b, v, i, l) => (v < l[b] ? i : b), 0) as MezzSide;
    const [W, L] = [r3(x1 - x0), r3(y1 - y0)];
    const half = (v: number) => Math.max(MEZZ_SIDE[0], Math.floor(v * 10) / 20);
    if (near % 2 === 0) m = { ...base, w: W, l: half(L), x: r3((x0 + x1) / 2), y: near === 0 ? r3(y0 + half(L) / 2) : r3(y1 - half(L) / 2) };
    else m = { ...base, w: half(W), l: L, x: near === 3 ? r3(x0 + half(W) / 2) : r3(x1 - half(W) / 2), y: r3((y0 + y1) / 2) };
    side = ([0, 3, 2, 1] as const)[near];
  } else m = snapMezz(site, { ...base, w: 2, l: 2, x: r2(p.x), y: r2(p.y) }, SIDES);
  const len = sideOf(m, side).len;
  const w = r3(Math.min(0.9, len));
  const run = mezzRun(m);
  const tries: RabMezzStair[] = [
    { side, off: 0, w },
    { side, off: r3(len - w), w },
    { side, off: 0, w, dir: 'SEJAJAR' },
    { side, off: r3(len - w), w, dir: 'SEJAJAR', flip: true },
    { side, off: r3(clamp(len - w - run, 0, len - w)), w, dir: 'SEJAJAR' },
  ];
  const bad = (s: RabMezzStair) => stairTrouble(site, setStair(m, s)).length;
  return setStair(m, tries.reduce((a, b) => (bad(b) < bad(a) ? b : a)));
}

/** Masalah letak tangga: menembus dinding, tertutup dinding, atau menghalangi pintu. */
function stairTrouble(site: RabSiteModel, m: RabMezz): string[] {
  const s = m.stair;
  const g = mezzStair(m);
  if (!s || !g) return [];
  const out: string[] = [];
  if (touching(site, m, s.side).some(([a, b]) => Math.min(b, s.off + s.w) - Math.max(a, s.off) > 0.1)) out.push('Tangga menempel di sisi yang berdinding');
  const polys = [...g.steps.map((x) => x.poly), ...(g.land ? [g.land] : [])].map((l) => l.map((c) => mezzWorld(m, ...c)));
  const q = roomAt(site, m.floor, m.x, m.y);
  // Sudut tapak ditarik 3 cm ke dalam supaya tangga yang merapat dinding tidak dianggap menembus.
  const inset = polys.flatMap((l) => {
    const c: Pt = [l.reduce((a, x) => a + x[0], 0) / 4, l.reduce((a, x) => a + x[1], 0) / 4];
    return l.map(([x, y]): Pt => [x + Math.sign(c[0] - x) * 0.03, y + Math.sign(c[1] - y) * 0.03]);
  });
  if (q) {
    const hosts = bathHosts(site).filter((h) => h.room.id === q.r.id);
    const inWall = (p: Pt) => hosts.some((h) => {
      const [dx, dy] = [p[0] - h.f.A[0], p[1] - h.f.A[1]];
      const o = dx * h.f.d[0] + dy * h.f.d[1];
      return o > -0.1 && o < h.f.len + 0.1 && Math.abs(dx * h.f.n[0] + dy * h.f.n[1]) < h.t2;
    });
    if (inset.some((p) => !pointInPoly(q.poly, p[0], p[1]) || inWall(p))) out.push('Tangga menembus dinding atau keluar ruangan');
  }
  // Pintu di dekat tapak tangga: tertutup bila injakannya menempel di muka pintu.
  for (const h of bathHosts(site)) {
    if (h.floor !== m.floor) continue;
    for (const d of sideHoles(site, h.room, h.side)) {
      if (!d.door) continue;
      const pts = [0.1, 0.5, 0.9].map((k) => hostPt(h, d.a + (d.b - d.a) * k, h.t2 + 0.1));
      if (polys.some((l) => pts.some((p) => pointInPoly(l, p[0], p[1])))) out.push(`Tangga menutup pintu ${d.label}`);
    }
  }
  return [...new Set(out)];
}

export function mezzWarnings(site: RabSiteModel, m: RabMezz): string[] {
  const D = mezzDims(site, m);
  const out: string[] = [];
  const C = mezzCorners(m);
  const q = roomAt(site, m.floor, m.x, m.y);
  if (!q) out.push('Di luar ruangan');
  const up = r2(floorWallH(site, m.floor) - m.h);
  const down = r2(m.h - D.t - D.bh);
  if (up < 2.1) out.push(`Ruang di atasnya hanya ${f(Math.max(0, up))} m, minimal 2,1 m supaya nyaman berdiri. Tinggikan dinding ruangan atau turunkan lantainya`);
  if (m.kind === 'MEZZ' && down < 2.1) out.push(`Ruang di bawah baloknya hanya ${f(down)} m, minimal 2,1 m`);
  for (const h of bathHosts(site)) {
    if (h.floor !== m.floor) continue;
    for (const d of sideHoles(site, h.room, h.side)) {
      const hit = [0.1, 0.5, 0.9].map((k) => hostPt(h, d.a + (d.b - d.a) * k, h.t2 + 0.1)).some((p) => pointInPoly(C, p[0], p[1]));
      if (!hit) continue;
      const z1 = m.kind === 'MEZZ' ? m.h - D.t - D.bh : 0;
      if (d.door ? z1 < d.z1 - 0.01 : d.z0 < m.h && d.z1 > z1) out.push(d.door ? `${m.kind === 'MEZZ' ? 'Baloknya memotong' : 'Menutup'} pintu ${d.label}` : `Memotong jendela ${d.label}`);
    }
  }
  for (const o of mezzOf(site, m.floor)) if (o.id !== m.id && (C.some((c) => pointInPoly(mezzCorners(o), c[0], c[1])) || pointInPoly(C, o.x, o.y))) out.push(`Menimpa ${MEZZ_LABEL[o.kind].toLowerCase()} lain`);
  out.push(...stairTrouble(site, m));
  if (!D.low && mezzCols(site, m).length) out.push('Kolomnya berdiri di atas dak, pastikan ada balok di bawahnya');
  if (!D.low && D.base === 'URUG') out.push('Urugan di atas dak sangat berat, pakai pelat beton');
  return [...new Set(out)];
}

/** Tambahan tinggi furnitur (bukan alat pipa) yang berdiri di atas mezzanine / split level. */
export function mezzLift(site: RabSiteModel, floor: number, x: number, y: number): number {
  for (const m of mezzOf(site, floor)) {
    if (m.kind === 'MEZZ' && !m.furn_up) continue;
    const [u, v] = mezzLocal(m, x, y);
    if (Math.abs(u) <= m.w / 2 && Math.abs(v) <= m.l / 2) return m.h;
  }
  return 0;
}

// ---------------------------------------------------------------- 3D

export const MEZZ_CONCRETE = '#c9c6bf';
export const MEZZ_BRICK = '#c98f6f';
export const MEZZ_SOIL = '#b59b7a';
export interface MezzPart {
  solid: Solid3;
  rail?: boolean;
  /** Kosong = keramik lantai. */
  color?: string;
}
/** Benda 3D; `z0` = muka lantai ruangan di bawahnya. */
export function mezzParts(site: RabSiteModel, m: RabMezz, z0: number): MezzPart[] {
  const D = mezzDims(site, m);
  const rot = Number(m.rot) || 0;
  const out: MezzPart[] = [];
  const box = (u: number, v: number, w: number, l: number, a: number, b: number, color?: string, turn = 0) => {
    if (w < 0.004 || l < 0.004 || b - a < 0.002) return;
    const [x, y] = mezzWorld(m, u, v);
    out.push({ solid: { type: 'obox', x, y, w, l, rot: rot + turn, z0: z0 + a, z1: z0 + b }, ...(color ? { color } : {}) });
  };
  const FIN = 0.015;
  box(0, 0, m.w, m.l, m.h - FIN, m.h);
  if (D.base === 'URUG') {
    const T = SIDES.map((s) => rest(sideOf(m, s).len, touching(site, m, s)));
    box(0, 0, m.w, m.l, m.h - RABAT, m.h - FIN, MEZZ_CONCRETE);
    // Urugan di dalam, dinding bata di tepi terbuka.
    const k = SIDES.map((s) => (T[s].length ? BRICK : 0));
    box((k[3] - k[1]) / 2, (k[2] - k[0]) / 2, m.w - k[1] - k[3], m.l - k[0] - k[2], 0, m.h - RABAT, MEZZ_SOIL);
    for (const s of SIDES) {
      if (!k[s]) continue;
      const e = sideOf(m, s);
      const [a, b] = s % 2 ? [k[2], e.len - k[0]] : [0, e.len];
      const c = onSide(m, s, (a + b) / 2, -BRICK / 2);
      box(c[0], c[1], s % 2 ? BRICK : b - a, s % 2 ? b - a : BRICK, 0, m.h - RABAT, MEZZ_BRICK);
    }
  } else {
    box(0, 0, m.w, m.l, m.h - D.t, m.h - FIN, MEZZ_CONCRETE);
    for (const [a, b] of mezzBeams(site, m)) {
      const flat = Math.abs(a[1] - b[1]) < 1e-6;
      const L = Math.abs(flat ? b[0] - a[0] : b[1] - a[1]);
      box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, flat ? L : D.bw, flat ? D.bw : L, m.h - D.t - D.bh, m.h - D.t, MEZZ_CONCRETE);
    }
    for (const c of mezzCols(site, m)) box(c[0], c[1], D.col, D.col, 0, m.h - D.t - D.bh, MEZZ_CONCRETE);
  }
  const g = mezzStair(m);
  if (g) {
    const P = (c: Pt, z: number): [number, number, number] => [...mezzWorld(m, c[0], c[1]), r3(z0 + z)];
    const wv = WAIST * Math.hypot(1, g.riser / GOING);
    g.steps.forEach((s, i) => {
      // Sisi bawah pelat miring; anak tangga terbawah duduk di lantai.
      const [lo, hi] = [Math.max(0, i * g.riser - wv), Math.max(0, (i + 1) * g.riser - wv)];
      out.push({ solid: { type: 'hexa', bot: [P(s.poly[0], lo), P(s.poly[1], lo), P(s.poly[2], hi), P(s.poly[3], hi)], top: [P(s.poly[0], s.z), P(s.poly[1], s.z), P(s.poly[2], s.z), P(s.poly[3], s.z)] } });
    });
    if (g.land) {
      const c: Pt = [(g.land[0][0] + g.land[2][0]) / 2, (g.land[0][1] + g.land[2][1]) / 2];
      box(c[0], c[1], m.stair!.w, m.stair!.w, m.h - Math.min(D.t, m.h), m.h);
    }
  }
  const T3 = (c: Pt, z: number): [number, number, number] => [...mezzWorld(m, c[0], c[1]), r3(z0 + z)];
  for (const r of mezzRails(site, m)) {
    const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);
    const n = Math.max(1, Math.ceil(L / 1.1));
    for (let i = 0; i <= n; i++) {
      const c: Pt = [r.a[0] + ((r.b[0] - r.a[0]) * i) / n, r.a[1] + ((r.b[1] - r.a[1]) * i) / n];
      const z = r.za + ((r.zb - r.za) * i) / n;
      const [x, y] = mezzWorld(m, c[0], c[1]);
      out.push({ rail: true, solid: { type: 'obox', x, y, w: 0.04, l: 0.04, rot, z0: r3(z0 + z), z1: r3(z0 + z + MEZZ_RAIL) } });
    }
    for (const [k, rr] of [[MEZZ_RAIL, 0.025], [0.6, 0.01], [0.3, 0.01]]) out.push({ rail: true, solid: { type: 'tube', a: T3(r.a, r.za + k), b: T3(r.b, r.zb + k), r: rr } });
  }
  return out;
}

// ---------------------------------------------------------------- denah

export const mezzText = (m: RabMezz) => `${MEZZ_LABEL[m.kind]} +${m.h.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export function mezzPrims(site: RabSiteModel, floor: number): Prim[] {
  const out: Prim[] = [];
  for (const m of mezzOf(site, floor)) {
    const W = (c: Pt) => mezzWorld(m, c[0], c[1]);
    const seg = (a: Pt, b: Pt, w?: number) => {
      const [p, q] = [W(a), W(b)];
      out.push({ k: 'L', layer: 'TANGGA', x1: p[0], y1: p[1], x2: q[0], y2: q[1], ...(w ? { w } : {}) });
    };
    const loop = (l: Pt[], w?: number) => l.forEach((c, i) => seg(c, l[(i + 1) % l.length], w));
    const [a, b] = [m.w / 2, m.l / 2];
    loop([[-a, -b], [a, -b], [a, b], [-a, b]], 1.4);
    for (const r of mezzRails(site, m)) if (r.za === r.zb) seg(r.a, r.b);
    const c = mezzDims(site, m).col / 2;
    for (const p of mezzCols(site, m)) {
      const q: Pt[] = [[p[0] - c, p[1] - c], [p[0] + c, p[1] - c], [p[0] + c, p[1] + c], [p[0] - c, p[1] + c]];
      loop(q, 1.4);
      seg(q[0], q[2]);
      seg(q[1], q[3]);
    }
    const g = mezzStair(m);
    if (g) {
      for (const s of g.steps) loop(s.poly);
      if (g.land) loop(g.land);
      const L = g.line;
      for (let i = 0; i + 1 < L.length; i++) seg(L[i], L[i + 1]);
      const [p, q] = [L[L.length - 2], L[L.length - 1]];
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const [ux, uy] = [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
      for (const k of [1, -1]) seg(q, [q[0] - ux * 0.15 + uy * 0.08 * k, q[1] - uy * 0.15 - ux * 0.08 * k]);
      const [tx, ty] = W(L[0]);
      out.push({ k: 'T', layer: 'TANGGA', x: tx, y: r3(ty + 0.16), h: 0.11, text: `naik ${g.n} × ${f(g.riser * 100)} cm` });
    }
    const [x, y] = W([0, -m.l / 4]);
    out.push({ k: 'T', layer: 'TANGGA', x, y, h: 0.14, text: mezzText(m) });
  }
  return out;
}

// ---------------------------------------------------------------- RAB

export interface MezzRow {
  name: string;
  unit: string;
  volume: number;
  explain: string;
}
export interface MezzQty {
  slab: number;
  beam: number;
  col: number;
  foot: number;
  dig: number;
  stair: number;
  form: number;
  steel: number;
  fill: number;
  brick: number;
  rabat: number;
  tile: number;
  tread: number;
  plaster: number;
  rail: number;
}
/** Volume satu mezzanine / split level. */
export function mezzQty(site: RabSiteModel, m: RabMezz): MezzQty {
  const D = mezzDims(site, m);
  const st = structureOf(site);
  const L = rebarLengths(site);
  const area = m.w * m.l;
  const per = 2 * (m.w + m.l);
  const dak = D.base === 'DAK';
  const cols = mezzCols(site, m);
  const beamM = mezzBeams(site, m).reduce((a, [p, q]) => a + Math.hypot(q[0] - p[0], q[1] - p[1]), 0);
  const bare = Math.max(0, m.h - D.t - D.bh);
  const buried = D.low ? Math.max(0, st.foot_depth - st.foot_t) : 0;
  const g = mezzStair(m);
  const sw = m.stair?.w ?? 0;
  const treads = g ? g.steps.length : 0;
  const wv = g ? WAIST * Math.hypot(1, g.riser / GOING) : 0;
  const land = g?.land ? sw * sw : 0;
  const stair = g ? g.steps.reduce((a, s, i) => a + GOING * sw * (s.z - (Math.max(0, i * g.riser - wv) + Math.max(0, (i + 1) * g.riser - wv)) / 2), 0) + land * D.t : 0;
  const slope = g ? g.steps.length * Math.hypot(GOING, g.riser) * sw : 0;
  // Besi memakai tipe tulangan proyek (Dak, Balok Anak, Kolom Induk, Tangga, Cakar Ayam); +10% hak & sambungan.
  const mat = (k: 'DAK' | 'TANGGA' | 'CAKAR') => {
    const s = rebarSpec(site, k);
    return (s.n * (barKg(s.d) + barKg(s.begel_d))) / s.begel_s;
  };
  const bar = (k: 'ANAK' | 'K1', w: number, h: number) => {
    const s = rebarSpec(site, k);
    return s.n * barKg(s.d) + (begelLen(w, h, L, coverAt(site, k, w, h)) / s.begel_s) * barKg(s.begel_d);
  };
  const colM = cols.length * (bare + D.bh + D.t + buried);
  const open = dak ? 0 : SIDES.reduce((a, s) => a + rest(sideOf(m, s).len, touching(site, m, s)).reduce((x, [p, q]) => x + q - p, 0), 0 as number);
  const risers = g ? g.n * g.riser * sw : 0;
  const foots = D.low ? cols.length : 0;
  return {
    slab: dak ? area * D.t : 0,
    beam: beamM * D.bw * D.bh,
    col: cols.length * D.col * D.col * (bare + buried),
    foot: foots * st.foot_size ** 2 * st.foot_t,
    dig: foots * (st.foot_size + 0.4) ** 2 * st.foot_depth,
    stair,
    form: (dak ? area - beamM * D.bw + per * D.t + beamM * (2 * D.bh + D.bw) : 0) + cols.length * 4 * D.col * (bare + buried) + slope + land + risers + (g ? 2 * (stair / Math.max(sw, 0.1)) : 0),
    steel: 1.1 * ((dak ? area * mat('DAK') : 0) + beamM * bar('ANAK', D.bw, D.bh + D.t) + colM * bar('K1', D.col, D.col) + (slope + land) * mat('TANGGA') + foots * st.foot_size ** 2 * mat('CAKAR')),
    fill: dak ? 0 : area * (m.h - RABAT) - open * BRICK * (m.h - RABAT),
    brick: open * (m.h - RABAT),
    rabat: dak ? 0 : area * RABAT,
    // Lantai split level sudah dihitung di luas ruangannya; mezzanine menambah lantai baru.
    tile: m.kind === 'MEZZ' ? area : 0,
    tread: treads * GOING * sw + risers + land,
    plaster: (dak ? area + beamM * 2 * D.bh + cols.length * 4 * D.col * bare : open * m.h) + slope + land,
    rail: mezzRails(site, m).reduce((a, r) => a + Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1], r.zb - r.za), 0),
  };
}

/** Baris Saran RAB "Pekerjaan Mezzanine & Split Level". */
export function mezzRows(site: RabSiteModel): MezzRow[] {
  const T = mezzOf(site).map((m) => ({ m, D: mezzDims(site, m), n: mezzQty(site, m), g: mezzStair(m) }));
  if (!T.length) return [];
  const by = (k: keyof MezzQty) => T.reduce((a, x) => a + x.n[k], 0);
  const why = (k: keyof MezzQty, g: (x: (typeof T)[number]) => string) => T.filter((x) => x.n[k] > 0.0005).map(g).join(' + ');
  const size = (x: (typeof T)[number]) => `${MEZZ_LABEL[x.m.kind].toLowerCase()} ${f(x.m.w)} × ${f(x.m.l)} m`;
  const c = (v: number) => f(v * 100);
  const rows: MezzRow[] = [
    { name: 'Galian tanah pondasi kolom mezzanine', unit: 'm3', volume: by('dig'), explain: 'cakar ayam proyek + ruang kerja 20 cm tiap sisi × dalam galian' },
    { name: 'Beton cakar ayam kolom mezzanine', unit: 'm3', volume: by('foot'), explain: 'ukuran cakar ayam proyek' },
    { name: 'Beton kolom mezzanine', unit: 'm3', volume: by('col'), explain: why('col', (x) => `${mezzCols(site, x.m).length} kolom ${c(x.D.col)}/${c(x.D.col)}`) },
    { name: 'Beton balok mezzanine', unit: 'm3', volume: by('beam'), explain: why('beam', (x) => `balok ${c(x.D.bw)}/${c(x.D.bh)} di bawah pelat`) },
    { name: 'Beton pelat lantai mezzanine', unit: 'm3', volume: by('slab'), explain: why('slab', (x) => `${size(x)} × ${c(x.D.t)} cm`) },
    { name: 'Beton tangga mezzanine / split level', unit: 'm3', volume: by('stair'), explain: why('stair', (x) => `${x.g!.n} optrede ${c(x.g!.riser)} cm, lebar ${c(x.m.stair!.w)} cm`) },
    { name: 'Pembesian mezzanine / split level', unit: 'kg', volume: by('steel'), explain: 'mengikuti tipe besi proyek (Dak Lantai, Balok Anak, Kolom Induk, Tangga, Cakar Ayam) + 10% hak & sambungan (perkiraan)' },
    { name: 'Bekisting mezzanine / split level', unit: 'm2', volume: by('form'), explain: 'bawah & tepi pelat, balok 2 sisi + bawah, kolom 4 sisi, bawah & tepi tangga' },
    { name: 'Urugan sirtu padat split level', unit: 'm3', volume: by('fill'), explain: why('fill', (x) => `${size(x)} × tinggi ${f(x.m.h - RABAT)} m`) },
    { name: 'Pasangan bata merah dinding penahan split level', unit: 'm2', volume: by('brick'), explain: 'tepi yang tidak menempel dinding × tinggi' },
    { name: 'Rabat beton split level t=8cm', unit: 'm3', volume: by('rabat'), explain: why('rabat', size) },
    { name: 'Pasang keramik lantai mezzanine', unit: 'm2', volume: by('tile'), explain: why('tile', size) },
    { name: 'Pasang keramik tangga mezzanine / split level (injakan + optrede)', unit: 'm2', volume: by('tread'), explain: why('tread', (x) => `${x.g!.n} optrede × lebar ${c(x.m.stair!.w)} cm`) },
    { name: 'Plester & acian mezzanine / split level', unit: 'm2', volume: by('plaster'), explain: 'bawah pelat, balok, kolom, bawah tangga, dan dinding penahan' },
    { name: 'Railing mezzanine / split level t=90cm', unit: "m'", volume: by('rail'), explain: 'tepi terbuka + sisi tangga' },
  ];
  return rows.filter((r) => r.volume > 0.0005);
}

/** Dicerminkan kiri-kanan (unit salinan): putaran, sisi & jarak tangga ikut. */
export function mirrorMezz(m: RabMezz): RabMezz {
  const s = m.stair;
  return fitStair({ ...m, ...(m.rot ? { rot: -m.rot } : {}), ...(s ? { stair: s.side % 2 ? { ...s, side: (s.side === 1 ? 3 : 1) as MezzSide } : { ...s, off: r3(m.w - s.off - s.w), ...(s.dir === 'SEJAJAR' ? { flip: !s.flip } : {}) } } : {}) });
}

/** Muka lantai ruangan (z model 3D) di bawah pusatnya. */
export function mezzBase(site: RabSiteModel, m: RabMezz): number {
  const pos = layoutSite(site);
  const base = floorBases(site);
  return coverZ(site, (r) => (pos.get(r.id) ? roomPolyOf(r, pos.get(r.id)!) : null), base, m.floor, m.x, m.y) ?? base.get(m.floor) ?? 0;
}
