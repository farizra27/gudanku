/**
 * 26 Des: bidang tanah (tab Luas Tanah). Digambar di bawah ruangan sebagai gambaran luas tanah; sisi-sisinya bisa ditempeli
 * ruangan dan dipakai sebagai garis potong. Tidak menambah atau mengurangi luas bangunan. Dinding & strukturnya ada di rabPlotFrame.ts.
 */
import type { RabPlot, RabPlotFrame, RabRoom, RabSiteModel } from '@/types/rab';
import { bboxOf, centroidOf, interArea, pointInPoly, polyArea, rotatePt, type Pt } from './rabGeom';
import { carryLandItems } from './rabPlotFrame';
import { floorKey, floorsOf, layoutSite, roomPolyOf, type Prim } from './rabPlan';
import { dotLabel } from './rabRoomExtras';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const num = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const m2 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

export const PLOT_COLOR = '#15803d';
export const PLOT_FILL = 14;
export const PLOT_LINE = 2;
/** Jarak tempel ruangan ke sisi tanah (m). */
export const PLOT_STICK = 0.25;

export const plotArea = (p: Pick<RabPlot, 'pts'>) => polyArea(p.pts);
export const plotColor = (p: Pick<RabPlot, 'color'>) => p.color || PLOT_COLOR;
export const plotsTotal = (site: RabSiteModel) => (site.plots || []).reduce((a, p) => a + plotArea(p), 0);

/** Bidang tanah yang tampil di lantai ini. */
export function plotsOn(site: RabSiteModel, floor: number): RabPlot[] {
  if (!site.plots?.length) return [];
  const low = floorsOf(site)[0] ?? 1;
  return site.plots.filter((p) => !p.view_hidden && p.pts.length >= 3 && (!p.low_only || floor <= low));
}

/** Kotak batas bangunan (semua lantai), atau null bila belum ada ruangan. */
export function buildingBox(site: RabSiteModel) {
  const pos = layoutSite(site);
  const pts = site.rooms.flatMap((r) => {
    const rc = pos.get(r.id);
    return rc ? roomPolyOf(r, rc) : [];
  });
  return pts.length ? bboxOf(pts) : null;
}

/** Bidang baru W × P (m), berpusat di bangunan. Tanpa ukuran = bangunan + 1 m keliling. */
export function newPlot(site: RabSiteModel, id: string, w?: number, l?: number): RabPlot {
  const b = buildingBox(site) ?? { x0: 0, y0: 0, x1: 8, y1: 12 };
  const n = (site.plots || []).length;
  const W = w || Math.ceil(b.x1 - b.x0) + 2;
  const L = l || Math.ceil(b.y1 - b.y0) + 2;
  const right = Math.max(...(site.plots || []).flatMap((p) => p.pts.map((q) => q[0])), -Infinity);
  const x = r3(n ? right + 1 : (b.x0 + b.x1 - W) / 2);
  const y = r3((b.y0 + b.y1 - L) / 2);
  return { id, name: n ? `Tanah ${n + 1}` : 'Tanah', pts: [[x, r3(y + L)], [r3(x + W), r3(y + L)], [r3(x + W), y], [x, y]] };
}

export const setPlot = (site: RabSiteModel, id: string, patch: Partial<RabPlot>): RabSiteModel => ({ ...site, plots: (site.plots || []).map((p) => (p.id === id ? { ...p, ...patch, ...(patch.pts && !patch.frame ? carryFrame(p, patch.pts) : {}) } : p)) });

/** Titik ditambah / dihapus: setelan dinding & struktur tiap sisi ikut sisinya. Sisi yang dibelah menurunkan setelannya ke kedua bagian. */
function carryFrame(p: RabPlot, pts: Pt[]): Partial<RabPlot> {
  const [N, d] = [p.pts.length, pts.length - p.pts.length];
  if (!(p.frame?.sides || p.frame?.items) || Math.abs(d) !== 1) return {};
  const long = d > 0 ? pts : p.pts;
  const short = d > 0 ? p.pts : pts;
  let k = short.findIndex((q, i) => q[0] !== long[i][0] || q[1] !== long[i][1]);
  if (k < 0) k = short.length;
  const from = (i: number) => (d > 0 ? (i < k ? i : i - 1) : i < k ? i : i + 1);
  const sides: NonNullable<RabPlotFrame['sides']> = {};
  pts.forEach((_, i) => {
    // Titik k hilang: sisi sebelumnya (k − 1) menyambung sampai titik berikutnya.
    const s = p.frame!.sides?.[String((from(i) + N) % N)];
    // Gerbang di sisi yang dibelah hanya ikut bagian pertamanya.
    if (s) sides[String(i)] = d > 0 && i === k ? { ...s, gate: undefined } : s;
  });
  // Titik k ditambah: sisi lama k − 1 terbelah. Titik k dihapus: sisi lama k − 1 dan k menyatu.
  const gone = d > 0 ? [(k - 1 + N) % N] : [(k - 1 + N) % N, k % N];
  const items = carryLandItems(p, pts, (i) => (from(i) + N) % N, gone, (c) => (d > 0 ? (c < k ? c : c + 1) : c === k ? null : c < k ? c : c - 1));
  return { frame: { ...p.frame, sides: p.frame.sides && sides, items } };
}
export const addPlot = (site: RabSiteModel, p: RabPlot): RabSiteModel => ({ ...site, plots: [...(site.plots || []), p] });
export function removePlot(site: RabSiteModel, id: string): RabSiteModel {
  const rest = (site.plots || []).filter((p) => p.id !== id);
  return { ...site, plots: rest.length ? rest : undefined };
}

export const movePlot = (pts: Pt[], dx: number, dy: number): Pt[] => pts.map(([x, y]) => [r3(x + dx), r3(y + dy)]);
export const turnPlot = (pts: Pt[], deg: number): Pt[] => {
  const b = bboxOf(pts);
  return pts.map((p) => rotatePt(p, deg, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2])).map(([x, y]) => [r3(x), r3(y)]);
};
export const plotSides = (pts: Pt[]) => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length], name: `${dotLabel(i)}-${dotLabel((i + 1) % pts.length)}`, len: Math.hypot(pts[(i + 1) % pts.length][0] - a[0], pts[(i + 1) % pts.length][1] - a[1]) }));

/** Panjang sisi ke-i: satu ujungnya digeser searah sisi itu, titik lain tetap. Bawaan = titik akhir (A-B → B); moveStart = titik awal (A). */
export function setPlotSide(pts: Pt[], i: number, len: number, moveStart = false): Pt[] {
  const n = (i + 1) % pts.length;
  const [a, j] = moveStart ? [pts[n], i] : [pts[i], n];
  const L = Math.hypot(pts[j][0] - a[0], pts[j][1] - a[1]);
  if (!(len > 0.1) || L < 1e-6) return pts;
  return pts.map((p, k) => (k === j ? [r3(a[0] + ((p[0] - a[0]) * len) / L), r3(a[1] + ((p[1] - a[1]) * len) / L)] : p));
}

/** Sudut dalam di titik i (derajat). */
export function plotAngle(pts: Pt[], i: number): number {
  const N = pts.length;
  const p = pts[i];
  const a = pts[(i + N - 1) % N];
  const b = pts[(i + 1) % N];
  const d = ((Math.atan2(a[1] - p[1], a[0] - p[0]) - Math.atan2(b[1] - p[1], b[0] - p[0])) * 180) / Math.PI;
  let g = ((d % 360) + 360) % 360;
  let s = 0;
  pts.forEach((q, k) => (s += q[0] * pts[(k + 1) % N][1] - pts[(k + 1) % N][0] * q[1]));
  if (s < 0) g = 360 - g;
  return Math.round(g * 10) / 10;
}

export function addPlotDot(pts: Pt[], i: number, at?: Pt): Pt[] {
  const a = pts[i];
  const b = pts[(i + 1) % pts.length];
  return [...pts.slice(0, i + 1), at ?? [r3((a[0] + b[0]) / 2), r3((a[1] + b[1]) / 2)], ...pts.slice(i + 1)];
}
export const delPlotDot = (pts: Pt[], i: number): Pt[] => (pts.length > 3 ? pts.filter((_, k) => k !== i) : pts);

/**
 * Bidang segi empat dari empat panjang sisi (A-B depan, B-C kanan, C-D belakang, D-A kiri), dengan sisi depan & belakang sejajar.
 * null = keempat ukuran itu tidak bisa membentuk trapesium.
 */
export function trapezoid(front: number, right: number, back: number, left: number, origin: Pt): Pt[] | null {
  const d = front - back;
  let x: number;
  let h2: number;
  if (Math.abs(d) < 1e-6) {
    if (Math.abs(left - right) > 1e-6) return null;
    x = 0;
    h2 = left * left;
  } else {
    // Titik belakang-kiri di x dari depan-kiri: x² + h² = kiri², (d − x)² + h² = kanan².
    x = (left * left - right * right + d * d) / (2 * d);
    h2 = left * left - x * x;
  }
  if (!(h2 > 0.01)) return null;
  const h = Math.sqrt(h2);
  const [ox, oy] = origin;
  return [[ox, oy], [ox + front, oy], [ox + x + back, oy - h], [ox + x, oy - h]].map(([a, b]) => [r3(a), r3(b)]);
}

/** Luas lantai bangunan (ruangan bukan Area) yang berada di dalam / di luar tanah, untuk satu lantai. */
export function plotUse(site: RabSiteModel, floor: number): { land: number; inside: number; outside: number } {
  const pos = layoutSite(site);
  const plots = (site.plots || []).filter((p) => p.pts.length >= 3);
  let inside = 0;
  let all = 0;
  for (const r of site.rooms) {
    if (floorKey(r) !== floor || r.area) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    all += polyArea(poly);
    for (const p of plots) inside += interArea(poly, p.pts);
  }
  return { land: plotsTotal(site), inside, outside: Math.max(0, all - inside) };
}

// ---------------------------------------------------------------- tempel

/** Titik terdekat di sisi tanah dalam jarak `reach`. */
export function nearestPlotSide(plots: RabPlot[], [x, y]: Pt, reach: number): { plot: RabPlot; i: number; q: Pt; a: Pt; b: Pt } | null {
  let best: { plot: RabPlot; i: number; q: Pt; a: Pt; b: Pt } | null = null;
  let bd = reach;
  for (const plot of plots)
    plot.pts.forEach((a, i) => {
      const b = plot.pts[(i + 1) % plot.pts.length];
      const L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / L2));
      const q: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const d = Math.hypot(q[0] - x, q[1] - y);
      if (d < bd) [best, bd] = [{ plot, i, q: [r3(q[0]), r3(q[1])], a, b }, d];
    });
  return best;
}

/** Geseran supaya ruangan menempel ke sisi tanah: satu sisi dulu, lalu (di pojok) sisi kedua tanpa melepas yang pertama. */
export function stickToPlots(poly: Pt[], plots: RabPlot[]): { dx: number; dy: number; d: number } | null {
  const segs = plots.filter((p) => !p.no_snap).flatMap((p) => plotSides(p.pts));
  type Hit = { v: Pt; n: Pt; u: Pt; d: number };
  const hits: Hit[] = [];
  const add = (v: Pt, a: Pt, b: Pt, sign: 1 | -1) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.05) return;
    const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const t = (v[0] - a[0]) * u[0] + (v[1] - a[1]) * u[1];
    if (t < -PLOT_STICK || t > L + PLOT_STICK) return;
    const n: Pt = [-u[1], u[0]];
    const d = -((v[0] - a[0]) * n[0] + (v[1] - a[1]) * n[1]) * sign;
    if (Math.abs(d) < PLOT_STICK) hits.push({ v, n, u, d });
  };
  for (const s of segs) for (const v of poly) add(v, s.a, s.b, 1);
  // Sudut tanah yang menonjol ke dinding ruangan.
  poly.forEach((a, i) => segs.forEach((s) => add(s.a, a, poly[(i + 1) % poly.length], -1)));
  if (!hits.length) return null;
  hits.sort((p, q) => Math.abs(p.d) - Math.abs(q.d));
  const h = hits[0];
  let dx = h.n[0] * h.d;
  let dy = h.n[1] * h.d;
  let bd = PLOT_STICK;
  let add2: Pt = [0, 0];
  for (const g of hits.slice(1)) {
    const c = h.u[0] * g.n[0] + h.u[1] * g.n[1];
    if (Math.abs(c) < 0.2) continue;
    // Menyusuri sisi pertama sejauh s sampai sisi kedua tersentuh.
    const s = (g.d - (dx * g.n[0] + dy * g.n[1])) / c;
    if (Math.abs(s) < bd) [bd, add2] = [Math.abs(s), [h.u[0] * s, h.u[1] * s]];
  }
  dx += add2[0];
  dy += add2[1];
  return { dx, dy, d: Math.hypot(dx, dy) };
}

/** Titik sudut ruangan yang diseret: ke sudut tanah, atau ke perpotongan sisi tanah dengan sumbu titik tetangganya. */
export function snapDotToPlots(p: Pt, nbs: Pt[], plots: RabPlot[], reach = 0.2): Pt | null {
  const on = plots.filter((q) => !q.no_snap);
  for (const q of on) for (const c of q.pts) if (Math.hypot(c[0] - p[0], c[1] - p[1]) < reach) return c;
  const hit = nearestPlotSide(on, p, reach);
  if (!hit) return null;
  const { a, b } = hit;
  let best = hit.q;
  let bd = reach * 1.5;
  for (const nb of nbs) {
    const cands: Pt[] = [];
    if (Math.abs(b[1] - a[1]) > 1e-6) cands.push([a[0] + ((nb[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]), nb[1]]);
    if (Math.abs(b[0] - a[0]) > 1e-6) cands.push([nb[0], a[1] + ((nb[0] - a[0]) * (b[1] - a[1])) / (b[0] - a[0])]);
    for (const c of cands) {
      const d = Math.hypot(c[0] - p[0], c[1] - p[1]);
      if (d < bd) [bd, best] = [d, [r3(c[0]), r3(c[1])]];
    }
  }
  return best;
}

// ---------------------------------------------------------------- gambar

const normText = (deg: number) => {
  let d = ((deg % 360) + 360) % 360;
  if (d > 90 && d <= 270) d -= 180;
  return Math.round((d > 180 ? d - 360 : d) * 10) / 10;
};

/** Garis batas, nama, luas & ukuran sisi (layer TANAH); isi warnanya digambar kanvas sendiri. */
export function plotPrims(site: RabSiteModel, floor: number): { prims: Prim[]; pts: Pt[] } {
  const prims: Prim[] = [];
  const pts: Pt[] = [];
  for (const p of plotsOn(site, floor)) {
    const c = plotColor(p);
    const has = (k: NonNullable<RabPlot['hide']>[number]) => !p.hide?.includes(k);
    const w = p.line ?? PLOT_LINE;
    const sides = plotSides(p.pts);
    const from = prims.length;
    pts.push(...p.pts);
    sides.forEach((s) => {
      if (s.len < 1e-3) return;
      const u: Pt = [(s.b[0] - s.a[0]) / s.len, (s.b[1] - s.a[1]) / s.len];
      const at = (t: number): Pt => [r3(s.a[0] + u[0] * t), r3(s.a[1] + u[1] * t)];
      const put = (t0: number, t1: number) => prims.push({ k: 'L', layer: 'TANAH', x1: at(t0)[0], y1: at(t0)[1], x2: at(t1)[0], y2: at(t1)[1], w, c });
      if (p.solid) put(0, s.len);
      else {
        // Garis batas tanah: panjang, putus, titik, putus; pas dari sudut ke sudut.
        const n = Math.max(1, Math.round(s.len / 0.8));
        const k = s.len / (n + 0.625);
        for (let i = 0; i <= n; i++) {
          put(i * k, (i + 0.625) * k);
          if (i < n) put((i + 0.775) * k, (i + 0.85) * k);
        }
      }
      if (has('DIM') && s.len > 0.3) {
        let nx = -u[1];
        let ny = u[0];
        const m = at(s.len / 2);
        if (pointInPoly(p.pts, m[0] + nx * 0.01, m[1] + ny * 0.01)) [nx, ny] = [-nx, -ny];
        prims.push({ k: 'T', layer: 'TANAH', x: r3(m[0] + nx * 0.7), y: r3(m[1] + ny * 0.7), h: 0.2, text: `${num.format(s.len)} m`, rot: normText((Math.atan2(u[1], u[0]) * 180) / Math.PI), c });
        pts.push([m[0] + nx * 0.9, m[1] + ny * 0.9]);
      }
    });
    if (has('NAME') || has('AREA')) {
      // Nama & luas di luar tepi depan (bawah), supaya tidak menimpa ruangan.
      const b = bboxOf(p.pts);
      const text = [has('NAME') ? p.name : '', has('AREA') ? `${m2.format(Math.round(plotArea(p) * 100) / 100)} m²` : ''].filter(Boolean).join(' · ');
      const front = sides.reduce((q, s) => (s.a[1] + s.b[1] > q.a[1] + q.b[1] ? s : q), sides[0]);
      prims.push({ k: 'T', layer: 'TANAH', x: r3((front.a[0] + front.b[0]) / 2), y: r3(b.y1 + 1.15), h: 0.26, text, c });
      pts.push([centroidOf(p.pts)[0], b.y1 + 1.4]);
    }
    if (p.front) for (let i = from; i < prims.length; i++) prims[i].fr = 1;
  }
  return { prims, pts };
}

/** Ruangan lantai ini yang sebagian keluar dari tanah (untuk tombol Potong mengikuti tanah). */
export function roomsOutside(site: RabSiteModel, floor: number, plot: RabPlot): RabRoom[] {
  const pos = layoutSite(site);
  return site.rooms.filter((r) => {
    const rc = floorKey(r) === floor && !r.view_hidden ? pos.get(r.id) : undefined;
    if (!rc) return false;
    const poly = roomPolyOf(r, rc);
    const all = polyArea(poly);
    const i = interArea(poly, plot.pts);
    return i > 0.05 && all - i > 0.05;
  });
}

/** Bidang yang sisinya digeser ke dalam sejauh `d` meter (jarak bangunan dari batas tanah); null = terlalu besar. */
export function insetPlot(pts: Pt[], d: number): Pt[] | null {
  if (!(Math.abs(d) > 1e-6)) return pts;
  const N = pts.length;
  const lines = pts.map((a, i) => {
    const [p, q] = insetSide(pts, i, d);
    return { p, u: [q[0] - p[0], q[1] - p[1]] as Pt, a };
  });
  const out = lines.map((l, i): Pt => {
    const k = lines[(i + N - 1) % N];
    const c = k.u[0] * l.u[1] - k.u[1] * l.u[0];
    if (Math.abs(c) < 1e-6) return [r3(l.p[0]), r3(l.p[1])];
    const t = ((l.p[0] - k.p[0]) * l.u[1] - (l.p[1] - k.p[1]) * l.u[0]) / c;
    return [r3(k.p[0] + k.u[0] * t), r3(k.p[1] + k.u[1] * t)];
  });
  // Sisi yang berbalik arah = bidangnya sudah habis.
  const flipped = out.some((p, i) => {
    const q = out[(i + 1) % N];
    return (q[0] - p[0]) * lines[i].u[0] + (q[1] - p[1]) * lines[i].u[1] <= 0;
  });
  return flipped ? null : out;
}

/** Sisi ke-i digeser `d` meter ke dalam bidang, sejajar. */
export function insetSide(pts: Pt[], i: number, d: number): [Pt, Pt] {
  const a = pts[i];
  const b = pts[(i + 1) % pts.length];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let s = 0;
  pts.forEach((q, k) => (s += q[0] * pts[(k + 1) % pts.length][1] - pts[(k + 1) % pts.length][0] * q[1]));
  const g = s > 0 ? 1 : -1;
  const n: Pt = [(-(b[1] - a[1]) / L) * g * d, ((b[0] - a[0]) / L) * g * d];
  return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]]];
}

/** Tepi tanah yang lurus sumbu, sebagai kotak tipis untuk garis tempel Tambah Ruangan. */
export const plotEdgeBoxes = (plots: RabPlot[]) =>
  plots
    .filter((p) => !p.no_snap)
    .flatMap((p) => plotSides(p.pts).filter((s) => Math.abs(s.a[0] - s.b[0]) < 0.01 || Math.abs(s.a[1] - s.b[1]) < 0.01).map((s, i) => ({ id: `${p.id}|${i}`, name: p.name, x: Math.min(s.a[0], s.b[0]), y: Math.min(s.a[1], s.b[1]), w: Math.abs(s.a[0] - s.b[0]), h: Math.abs(s.a[1] - s.b[1]) })));
