/**
 * Revisi 17 Des: Topian (sun shading / kanopi beton / cantilever slab) di atas pintu & jendela pada dinding Luar.
 * Pelat beton menempel di muka luar dinding, tepat di atas ambang atas bukaan, menonjol keluar `depth` m,
 * lebih panjang `side` m di kiri & kanan bolongan, tebal `t` m.
 */
import { lintelSpan } from './rabCornerGlass';
import { cantPrims, cantsOf, cantTopPoly, outsideFrame } from './rabCantilever';
import { hangW } from './rabWallMat';
import { rawView } from './rabAreaRoom';
import type { RabSiteModel, RabTopian } from '@/types/rab';
import { centroidOf, linePoint, polyArea, type Pt } from './rabGeom';
import { drawWallT, layoutSite, placeOpenings, roomPolyOf, type PlacedOpening, type Prim, type Rect } from './rabPlan';

export const TOPIAN_T = 0.08;
export const TOPIAN_SIDE = 0.15;

export interface TopianGeom {
  /** Poligon denah: 2 titik sisi menempel muka dinding → sisi luar (sudut luar melengkung bila r > 0). */
  pts: Pt[];
  len: number;
  depth: number;
  t: number;
  /** QA 18 Des: jarak bawah topian dari ambang atas bolongan (m). */
  gap: number;
  /** Radius sudut terbesar & per sudut yang dipakai (m), dibatasi lebar & panjang topian (urutan = RabTopian.rs). */
  r: number;
  rs: [number, number, number, number];
  /** Luas denah pelat (m²). */
  area: number;
  /** Update 22 Des: bingkai pelat — pojok di muka dinding, arah sepanjang & arah keluar. */
  o: Pt;
  u: Pt;
  n: Pt;
  /** Update 22 Des malam: tengah bukaan di muka dinding, sudut (dots) denah & radius tiap dots; custom = bentuk bebas. */
  mid: Pt;
  dots: Pt[];
  dr: number[];
  custom: boolean;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Radius tiap sudut yang muat: dua sudut di satu sisi tidak boleh melebihi panjang sisinya. */
export function topianRadii(tp: Pick<RabTopian, 'r' | 'rs'>, len: number, d: number): [number, number, number, number] {
  const raw = tp.rs ?? [0, 0, Number(tp.r) || 0, Number(tp.r) || 0];
  const v = raw.map((x) => Math.max(0, Math.min(Number(x) || 0, d, len)));
  const k = Math.min(1, ...([[0, 1, len], [2, 3, len], [1, 2, d], [3, 0, d]] as const).map(([i, j, L]) => (v[i] + v[j] > L ? L / (v[i] + v[j]) : 1)));
  return v.map((x) => (x * k > 0.004 ? r3(x * k) : 0)) as [number, number, number, number];
}

/** Sudut poligon dibulatkan dengan radius per titik (dibatasi panjang sisi). */
function filletPoly(pts: Pt[], radii: number[]): Pt[] {
  const N = pts.length;
  const dirs = pts.map((p, i) => {
    const a = pts[(i + N - 1) % N];
    const c = pts[(i + 1) % N];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1;
    const lc = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1;
    const ua: Pt = [(a[0] - p[0]) / la, (a[1] - p[1]) / la];
    const uc: Pt = [(c[0] - p[0]) / lc, (c[1] - p[1]) / lc];
    const th = Math.acos(Math.max(-1, Math.min(1, ua[0] * uc[0] + ua[1] * uc[1])));
    return { ua, uc, th, lc };
  });
  const tan = dirs.map((q, i) => (radii[i] > 0.004 && q.th > 0.05 && q.th < Math.PI - 0.02 ? radii[i] / Math.tan(q.th / 2) : 0));
  const k = Math.min(1, ...dirs.map((q, i) => (tan[i] + tan[(i + 1) % N] > q.lc ? q.lc / (tan[i] + tan[(i + 1) % N]) : 1)));
  const round = pts.flatMap((p, i): Pt[] => {
    const { ua, uc, th } = dirs[i];
    const t = tan[i] * k;
    if (t < 0.003) return [p];
    const R = t * Math.tan(th / 2);
    const b: Pt = [ua[0] + uc[0], ua[1] + uc[1]];
    const lb = Math.hypot(b[0], b[1]) || 1;
    const ce: Pt = [p[0] + (b[0] / lb) * (R / Math.sin(th / 2)), p[1] + (b[1] / lb) * (R / Math.sin(th / 2))];
    const a0 = Math.atan2(p[1] + ua[1] * t - ce[1], p[0] + ua[0] * t - ce[0]);
    let da = Math.atan2(p[1] + uc[1] * t - ce[1], p[0] + uc[0] * t - ce[0]) - a0;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    return Array.from({ length: 11 }, (_, j) => [ce[0] + R * Math.cos(a0 + (da * j) / 10), ce[1] + R * Math.sin(a0 + (da * j) / 10)] as Pt);
  });
  return round.map((q) => [r3(q[0]), r3(q[1])] as Pt).filter((q, i, arr) => Math.hypot(q[0] - arr[(i + arr.length - 1) % arr.length][0], q[1] - arr[(i + arr.length - 1) % arr.length][1]) > 0.002);
}

const idx = (n: number) => Array.from({ length: n }, (_, i) => i);
const crosses = (a: Pt, b: Pt, c: Pt, d: Pt) => {
  const s = (p: Pt, q: Pt, r: Pt) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
};

/** Update 22 Des malam: alasan bentuk topian ditolak, null bila sah (≥ 3 dots, menempel dinding, sisi tidak bersilangan). */
export function topianShapeError(pts: Pt[]): string | null {
  if (pts.length < 3) return 'Topian minimal 3 dots.';
  if (pts.some((p) => p[1] < -1e-6)) return 'Dots topian tidak boleh masuk ke dinding.';
  if (!idx(pts.length).some((i) => pts[i][1] < 0.005 && pts[(i + 1) % pts.length][1] < 0.005 && Math.abs(pts[i][0] - pts[(i + 1) % pts.length][0]) > 0.05)) return 'Topian harus menempel di dinding (minimal 2 dots di muka dinding).';
  for (const i of idx(pts.length))
    for (const j of idx(pts.length)) if (j > i && crosses(pts[i], pts[(i + 1) % pts.length], pts[j], pts[(j + 1) % pts.length])) return 'Sisi topian tidak boleh bersilangan.';
  if (Math.abs(polyArea(pts)) < 0.01) return 'Bentuk topian terlalu kecil.';
  return null;
}

/** Titik denah → koordinat topian [sepanjang dinding dari tengah bukaan, keluar]. */
export const topianLocal = (g: Pick<TopianGeom, 'mid' | 'u' | 'n'>, p: Pt): Pt => {
  const v: Pt = [p[0] - g.mid[0], p[1] - g.mid[1]];
  return [r3(v[0] * g.u[0] + v[1] * g.u[1]), r3(v[0] * g.n[0] + v[1] * g.n[1])];
};
export const topianWorld = (g: Pick<TopianGeom, 'mid' | 'u' | 'n'>, q: Pt): Pt => [r3(g.mid[0] + g.u[0] * q[0] + g.n[0] * q[1]), r3(g.mid[1] + g.u[1] * q[0] + g.n[1] * q[1])];

/** Simpan bentuk bebas (titik lokal + radius). */
export function withTopianPts(tp: RabTopian, pts: Pt[], radii: number[]): RabTopian {
  const next: RabTopian = { ...tp, pts: pts.map((p) => [r3(p[0]), r3(p[1])] as [number, number]), prs: radii.some((v) => v > 0) ? pts.map((_, i) => r3(radii[i] || 0)) : undefined, depth: r3(Math.max(...pts.map((p) => p[1]))) };
  delete next.r;
  delete next.rs;
  delete next.side;
  if (!next.prs) delete next.prs;
  return next;
}

/** Kembali ke topian persegi (lebar keluar tetap). */
export function topianToBox(tp: RabTopian): RabTopian {
  const next = { ...tp };
  delete next.pts;
  delete next.prs;
  return next;
}

/** Warna cat topian yang dipakai (kosong = tidak dicat). */
export const topianPainted = (tp?: RabTopian) => !!(tp?.paint && (tp.paint.top || tp.paint.bottom || tp.paint.side));

/** Geometri topian satu bukaan (null bila tidak ada / bukan dinding Luar). */
export function topianGeom(site: RabSiteModel, o: PlacedOpening, pos: Map<string, Rect>): TopianGeom | null {
  const tp = o.topian;
  if (!tp || !(Number(tp.depth) > 0)) return null;
  const r = site.rooms.find((x) => x.id === o.room_id);
  const rc = r && pos.get(r.id);
  if (!r || !rc) return null;
  if (tp.box) {
    // Kantilever: yang bertindak sebagai topian adalah pelat atasnya (lampu, kabel, balok gantung).
    const fr = outsideFrame(site, o, pos);
    const top = fr && cantTopPoly(fr, o, tp);
    if (!fr || !top) return null;
    const pts = top.loc.map((q) => topianWorld(fr, q));
    const [s0, s1] = [top.loc[0][0], top.loc[1][0]];
    return { ...fr, o: topianWorld(fr, [s0, 0]), pts, dots: pts, dr: [0, 0, 0, 0], custom: true, r: 0, rs: [0, 0, 0, 0], area: Math.abs(polyArea(top.loc)), len: r3(s1 - s0), depth: Math.max(top.loc[2][1], top.loc[3][1]), t: top.t, gap: top.gap };
  }
  const ang = o.ang ?? (o.o === 'V' ? 90 : 0);
  const side = Number(tp.side) >= 0 && tp.side != null ? Number(tp.side) : TOPIAN_SIDE;
  const a = o.a - side;
  const b = o.b + side;
  const A = linePoint(o.o, o.c, a, ang);
  const B = linePoint(o.o, o.c, b, ang);
  const dx = B[0] - A[0];
  const dy = B[1] - A[1];
  const L = Math.hypot(dx, dy) || 1;
  let nx = -dy / L;
  let ny = dx / L;
  // Arah keluar ruangan: menjauhi titik berat ruangan.
  const [cx, cy] = centroidOf(roomPolyOf(r, rc));
  const mx = (A[0] + B[0]) / 2;
  const my = (A[1] + B[1]) / 2;
  if (nx * (mx - cx) + ny * (my - cy) < 0) {
    nx = -nx;
    ny = -ny;
  }
  const f = drawWallT(site) / 2;
  const d = Number(tp.depth);
  const P = (p: Pt, k: number): Pt => [r3(p[0] + nx * k), r3(p[1] + ny * k)];
  const M = P([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], f);
  if (tp.pts && !topianShapeError(tp.pts)) {
    const fr = { mid: M, u: [dx / L, dy / L] as Pt, n: [nx, ny] as Pt };
    const dr = tp.pts.map((_, i) => Math.max(0, Number(tp.prs?.[i]) || 0));
    const loc = filletPoly(tp.pts as Pt[], dr);
    const ts = tp.pts.map((q) => q[0]);
    const t0 = Math.min(...ts);
    return {
      ...fr,
      o: topianWorld(fr, [t0, 0]),
      pts: loc.map((q) => topianWorld(fr, q)),
      dots: tp.pts.map((q) => topianWorld(fr, q as Pt)),
      dr,
      custom: true,
      r: 0,
      rs: [0, 0, 0, 0],
      area: Math.abs(polyArea(loc)),
      len: r3(Math.max(...ts) - t0),
      depth: r3(Math.max(...tp.pts.map((q) => q[1]))),
      t: Number(tp.t) > 0 ? Number(tp.t) : TOPIAN_T,
      gap: Math.max(0, Number(tp.gap) || 0),
    };
  }
  const len = b - a;
  const rs = topianRadii(tp, len, d);
  const [ux, uy] = [dx / L, dy / L];
  const O = P(A, f);
  const N = 10;
  // Sudut berurutan mengelilingi pelat; sudut beradius digambar sebagai busur seperempat lingkaran.
  const round = ([[0, 0, Math.PI], [len, 0, 1.5 * Math.PI], [len, d, 0], [0, d, 0.5 * Math.PI]] as const).flatMap(([t, k, from], i): Pt[] => {
    const rad = rs[i];
    const at = (q: number, w: number): Pt => [r3(A[0] + ux * q + nx * (f + w)), r3(A[1] + uy * q + ny * (f + w))];
    if (!rad) return [at(t, k)];
    const [ct, ck] = [t ? t - rad : rad, k ? k - rad : rad];
    return Array.from({ length: N + 1 }, (_, j) => {
      const th = from + ((Math.PI / 2) * j) / N;
      return at(ct + rad * Math.cos(th), ck + rad * Math.sin(th));
    });
  });
  // Titik kembar (mis. radius = lebar penuh) dibuang supaya poligon 3D tetap sah.
  const pts = round.filter((q, i, arr) => {
    const p = arr[(i + arr.length - 1) % arr.length];
    return Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.002;
  });
  return { mid: M, dots: [P(A, f), P(B, f), P(B, f + d), P(A, f + d)], dr: rs, custom: false, o: O, u: [dx / L, dy / L], n: [nx, ny], pts, r: Math.max(...rs), rs, area: len * d - (1 - Math.PI / 4) * rs.reduce((q, v) => q + v * v, 0), len: r3(b - a), depth: d, t: Number(tp.t) > 0 ? Number(tp.t) : TOPIAN_T, gap: Math.max(0, Number(tp.gap) || 0) };
}

/** Garis denah topian (layer TOPIAN): kotak + garis silang tipis penanda pelat. */
export function topianPrims(site: RabSiteModel, ops: PlacedOpening[], pos: Map<string, Rect>): Prim[] {
  const out: Prim[] = cantPrims(cantsOf(site, undefined, pos, ops));
  for (const o of ops) {
    if (o.topian?.box) continue;
    const g = topianGeom(site, o, pos);
    if (!g) continue;
    const p = g.pts;
    for (let i = 0; i < p.length; i++) {
      const q = p[(i + 1) % p.length];
      out.push({ k: 'L', layer: 'TOPIAN', x1: p[i][0], y1: p[i][1], x2: q[0], y2: q[1] });
    }
    if (g.r || g.custom) continue; // sudut melengkung: garis silang akan keluar dari pelat
    out.push({ k: 'L', layer: 'TOPIAN', x1: p[0][0], y1: p[0][1], x2: p[2][0], y2: p[2][1], w: 0.5 });
    out.push({ k: 'L', layer: 'TOPIAN', x1: p[1][0], y1: p[1][1], x2: p[3][0], y2: p[3][1], w: 0.5 });
  }
  return out;
}

/** Total topian proyek: jumlah, luas (m²), volume beton (m³). */
export function topianTotals(site: RabSiteModel): { n: number; m2: number; m3: number; why: string; paint: number; paintWhy: string } {
  site = rawView(site);
  const pos = layoutSite(site);
  let n = 0;
  let m2 = 0;
  let m3 = 0;
  const parts: string[] = [];
  let paint = 0;
  const paintParts: string[] = [];
  for (const o of placeOpenings(site, pos)) {
    if (o.topian?.box) continue; // kantilever punya baris sendiri (cantTotals)
    const g = topianGeom(site, o, pos);
    if (!g) continue;
    n++;
    const face = g.r || g.custom ? g.area : g.len * g.depth;
    m2 += face;
    m3 += face * g.t;
    if (topianPainted(o.topian)) {
      // Update 22 Des malam: sisi yang diberi warna saja; tepi = keliling yang tidak menempel dinding × tebal.
      const c = o.topian!.paint!;
      const rim = g.pts.reduce((s, p, i) => {
        const q = g.pts[(i + 1) % g.pts.length];
        return topianLocal(g, p)[1] < 0.005 && topianLocal(g, q)[1] < 0.005 ? s : s + Math.hypot(q[0] - p[0], q[1] - p[1]);
      }, 0);
      const v = (c.top ? face : 0) + (c.bottom ? face : 0) + (c.side ? rim * g.t : 0);
      paint += v;
      paintParts.push(`${o.type.code} ${[c.top && 'atas', c.bottom && 'bawah', c.side && 'tepi'].filter(Boolean).join(' + ')} ${(Math.round(v * 100) / 100).toLocaleString('id-ID')} m²`);
    }
    if (g.custom) {
      parts.push(`${o.type.code} bentuk bebas ${g.dots.length} dots ${(Math.round(g.area * 100) / 100).toLocaleString('id-ID')} m² × ${g.t.toLocaleString('id-ID')} m`);
      continue;
    }
    parts.push(`${o.type.code} ${g.len.toLocaleString('id-ID')} × ${g.depth.toLocaleString('id-ID')} × ${g.t.toLocaleString('id-ID')} m${g.r ? ` (radius ${g.rs.filter((v) => v > 0).length} sudut ${[...new Set(g.rs.filter((v) => v > 0))].map((v) => v.toLocaleString('id-ID')).join(' / ')} m)` : ''}`);
  }
  return { n, m2: r3(m2), m3: r3(m3), why: parts.join(' + '), paint: r3(paint), paintWhy: paintParts.join(' + ') };
}

/**
 * QA 18 Des: balok gantung (lintel) di atas setiap pintu & jendela — panjang = bolongan + 2 × dudukan, lebar = tebal
 * bahan dinding (hangW), tinggi = hang_h (bawaan 15 cm). Bukaan bertopian: topian menempel ke balok gantung, jadi balok gantung
 * setinggi minimal jarak topian + tebal topian.
 */
/** Balok gantung di bawah topian sepanjang topiannya, tidak melewati ujung dinding sisi itu. */
function withTopianReach(o: PlacedOpening, g: TopianGeom | null, span: [number, number], w: number): [number, number] {
  if (!g || o.corner) return span;
  const ang = ((o.ang ?? (o.o === 'V' ? 90 : 0)) * Math.PI) / 180;
  const dir = Math.cos(ang) * g.u[0] + Math.sin(ang) * g.u[1] >= 0 ? 1 : -1;
  const ts = g.pts.map((p) => (o.a + o.b) / 2 + dir * topianLocal(g, p)[0]);
  return [Math.min(span[0], Math.max(o.wall_a - w / 2, Math.min(...ts))), Math.max(span[1], Math.min(o.wall_b + w / 2, Math.max(...ts)))].map(r3) as [number, number];
}

/** QA 18 Des: ukuran balok gantung satu bukaan (tumpuan tiap sisi, tinggi; ikut tinggi topian bila ada). */
export function lintelDims(site: RabSiteModel, o: PlacedOpening, pos = layoutSite(site), w = hangW(site)): { seat: number; h: number; span: [number, number] } | null {
  if (o.type.kind !== 'PINTU' && o.type.kind !== 'JENDELA') return null;
  const st = site.structure || ({} as NonNullable<RabSiteModel['structure']>);
  const seat = Number(st.hang_seat) >= 0 && st.hang_seat != null ? Number(st.hang_seat) : 0.15;
  const h0 = Number(st.hang_h) > 0 ? Number(st.hang_h) : 0.15;
  const g = topianGeom(site, o, pos);
  return { seat, h: g ? Math.max(h0, g.gap + g.t) : h0, span: withTopianReach(o, g, lintelSpan(o, seat, w), w) };
}

export function lintelTotals(site: RabSiteModel): { n: number; len: number; m3: number; form: number; why: string } {
  site = rawView(site); // bukaan di dinding Area ikut
  const pos = layoutSite(site);
  const st = site.structure || ({} as NonNullable<RabSiteModel['structure']>);
  const seat = Number(st.hang_seat) >= 0 && st.hang_seat != null ? Number(st.hang_seat) : 0.15;
  const h0 = Number(st.hang_h) > 0 ? Number(st.hang_h) : 0.15;
  const w = hangW(site);
  let n = 0;
  let len = 0;
  let m3 = 0;
  let form = 0;
  let nTop = 0;
  for (const o of placeOpenings(site, pos)) {
    if (o.type.kind !== 'PINTU' && o.type.kind !== 'JENDELA') continue;
    const g = topianGeom(site, o, pos);
    const h = g ? Math.max(h0, g.gap + g.t) : h0;
    const [l0, l1] = withTopianReach(o, g, lintelSpan(o, seat, w), w);
    const L = l1 - l0;
    n++;
    if (g) nTop++;
    len += L;
    m3 += L * w * h;
    form += L * h * 2 + (o.b - o.a) * w;
  }
  const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
  return { n, len: r3(len), m3: r3(m3), form: r3(form), why: `${n} bukaan (${nTop} bertopian, topian menempel ke balok gantung) · panjang = bolongan + 2 × ${f2(seat)} m (minimal sepanjang topiannya), lebar ${f2(w)} m, tinggi ${f2(h0)} m` };
}
