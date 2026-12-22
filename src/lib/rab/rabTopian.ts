/**
 * Revisi 17 Des: Topian (sun shading / kanopi beton / cantilever slab) di atas pintu & jendela pada dinding Luar.
 * Pelat beton menempel di muka luar dinding, tepat di atas ambang atas bukaan, menonjol keluar `depth` m,
 * lebih panjang `side` m di kiri & kanan bolongan, tebal `t` m.
 */
import type { RabSiteModel, RabTopian } from '@/types/rab';
import { centroidOf, linePoint, type Pt } from './rabGeom';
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
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Radius tiap sudut yang muat: dua sudut di satu sisi tidak boleh melebihi panjang sisinya. */
export function topianRadii(tp: Pick<RabTopian, 'r' | 'rs'>, len: number, d: number): [number, number, number, number] {
  const raw = tp.rs ?? [0, 0, Number(tp.r) || 0, Number(tp.r) || 0];
  const v = raw.map((x) => Math.max(0, Math.min(Number(x) || 0, d, len)));
  const k = Math.min(1, ...([[0, 1, len], [2, 3, len], [1, 2, d], [3, 0, d]] as const).map(([i, j, L]) => (v[i] + v[j] > L ? L / (v[i] + v[j]) : 1)));
  return v.map((x) => (x * k > 0.004 ? r3(x * k) : 0)) as [number, number, number, number];
}

/** Geometri topian satu bukaan (null bila tidak ada / bukan dinding Luar). */
export function topianGeom(site: RabSiteModel, o: PlacedOpening, pos: Map<string, Rect>): TopianGeom | null {
  const tp = o.topian;
  if (!tp || !(Number(tp.depth) > 0)) return null;
  const r = site.rooms.find((x) => x.id === o.room_id);
  const rc = r && pos.get(r.id);
  if (!r || !rc) return null;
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
  return { o: O, u: [dx / L, dy / L], n: [nx, ny], pts, r: Math.max(...rs), rs, area: len * d - (1 - Math.PI / 4) * rs.reduce((q, v) => q + v * v, 0), len: r3(b - a), depth: d, t: Number(tp.t) > 0 ? Number(tp.t) : TOPIAN_T, gap: Math.max(0, Number(tp.gap) || 0) };
}

/** Garis denah topian (layer TOPIAN): kotak + garis silang tipis penanda pelat. */
export function topianPrims(site: RabSiteModel, ops: PlacedOpening[], pos: Map<string, Rect>): Prim[] {
  const out: Prim[] = [];
  for (const o of ops) {
    const g = topianGeom(site, o, pos);
    if (!g) continue;
    const p = g.pts;
    for (let i = 0; i < p.length; i++) {
      const q = p[(i + 1) % p.length];
      out.push({ k: 'L', layer: 'TOPIAN', x1: p[i][0], y1: p[i][1], x2: q[0], y2: q[1] });
    }
    if (g.r) continue; // sudut melengkung: garis silang akan keluar dari pelat
    out.push({ k: 'L', layer: 'TOPIAN', x1: p[0][0], y1: p[0][1], x2: p[2][0], y2: p[2][1], w: 0.5 });
    out.push({ k: 'L', layer: 'TOPIAN', x1: p[1][0], y1: p[1][1], x2: p[3][0], y2: p[3][1], w: 0.5 });
  }
  return out;
}

/** Total topian proyek: jumlah, luas (m²), volume beton (m³). */
export function topianTotals(site: RabSiteModel): { n: number; m2: number; m3: number; why: string } {
  const pos = layoutSite(site);
  let n = 0;
  let m2 = 0;
  let m3 = 0;
  const parts: string[] = [];
  for (const o of placeOpenings(site, pos)) {
    const g = topianGeom(site, o, pos);
    if (!g) continue;
    n++;
    m2 += g.r ? g.area : g.len * g.depth;
    m3 += (g.r ? g.area : g.len * g.depth) * g.t;
    parts.push(`${o.type.code} ${g.len.toLocaleString('id-ID')} × ${g.depth.toLocaleString('id-ID')} × ${g.t.toLocaleString('id-ID')} m${g.r ? ` (radius ${g.rs.filter((v) => v > 0).length} sudut ${[...new Set(g.rs.filter((v) => v > 0))].map((v) => v.toLocaleString('id-ID')).join(' / ')} m)` : ''}`);
  }
  return { n, m2: r3(m2), m3: r3(m3), why: parts.join(' + ') };
}

/**
 * QA 18 Des: balok gantung (lintel) di atas setiap pintu & jendela — panjang = bolongan + 2 × dudukan, lebar = tebal
 * dinding, tinggi = hang_h (bawaan 15 cm). Bukaan bertopian: topian menempel ke balok gantung, jadi balok gantung
 * setinggi minimal jarak topian + tebal topian.
 */
/** QA 18 Des: ukuran balok gantung satu bukaan (tumpuan tiap sisi, tinggi; ikut tinggi topian bila ada). */
export function lintelDims(site: RabSiteModel, o: PlacedOpening, pos = layoutSite(site)): { seat: number; h: number } | null {
  if (o.type.kind !== 'PINTU' && o.type.kind !== 'JENDELA') return null;
  const st = site.structure || ({} as NonNullable<RabSiteModel['structure']>);
  const seat = Number(st.hang_seat) >= 0 && st.hang_seat != null ? Number(st.hang_seat) : 0.15;
  const h0 = Number(st.hang_h) > 0 ? Number(st.hang_h) : 0.15;
  const g = topianGeom(site, o, pos);
  return { seat, h: g ? Math.max(h0, g.gap + g.t) : h0 };
}

export function lintelTotals(site: RabSiteModel): { n: number; len: number; m3: number; form: number; why: string } {
  const pos = layoutSite(site);
  const st = site.structure || ({} as NonNullable<RabSiteModel['structure']>);
  const seat = Number(st.hang_seat) >= 0 && st.hang_seat != null ? Number(st.hang_seat) : 0.15;
  const h0 = Number(st.hang_h) > 0 ? Number(st.hang_h) : 0.15;
  const w = drawWallT(site);
  let n = 0;
  let len = 0;
  let m3 = 0;
  let form = 0;
  let nTop = 0;
  for (const o of placeOpenings(site, pos)) {
    if (o.type.kind !== 'PINTU' && o.type.kind !== 'JENDELA') continue;
    const g = topianGeom(site, o, pos);
    const h = g ? Math.max(h0, g.gap + g.t) : h0;
    const L = o.b - o.a + 2 * seat;
    n++;
    if (g) nTop++;
    len += L;
    m3 += L * w * h;
    form += L * h * 2 + (o.b - o.a) * w;
  }
  const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
  return { n, len: r3(len), m3: r3(m3), form: r3(form), why: `${n} bukaan (${nTop} bertopian, topian menempel ke balok gantung) · panjang = bolongan + 2 × ${f2(seat)} m, lebar ${f2(w)} m, tinggi ${f2(h0)} m` };
}
