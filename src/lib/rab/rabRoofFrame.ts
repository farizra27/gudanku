/**
 * Batch 18: atap lengkap — rangka baja ringan dari geometri atap (dipakai bersama oleh tampilan 3D dan hitungan RAB).
 *
 * - Kuda-kuda kanal C75 tegak lurus nok, tiap ≤ jarak kuda-kuda di antara dinding kuda-kuda (atap perisai: kuda-kuda
 *   terpancung di ujung). Kaki atas sampai tritisan, balok tarik dari dinding ke dinding, tiang + diagonal tiap ≤ 1,2 m.
 * - Bidang ujung perisai: kaki jurai (kanal C) di garis Hip + kaki usuk tiap jarak kuda-kuda.
 * - Pengaku memanjang: 1 di balok tarik + 1 di bawah nok. Atap datar: kanal C tiap jarak kuda-kuda.
 * - Reng mendatar di tiap bidang (jarak = P efektif genteng; genteng metal ½ P efektif; lembaran 1 m; bisa diisi sendiri).
 * - Jumlah batang = potongan disusun ke batang 6 m (sisa potongan dipakai lagi), jadi sisa sudah termasuk.
 * - Nok & jurai memakai panjang miring sebenarnya; lisplang = tepi tritisan + tepi miring pelana; talang datar di tepi
 *   bawah bidang miring + pipa tegak; ampig (sopi-sopi) = dinding segitiga di ujung atap pelana.
 *
 * Tinggi (z) relatif terhadap tepi tritisan = puncak dinding kuda-kuda. Atap bergaris manual: hitungan memakai atap
 * pelana seukuran kotaknya (perkiraan), tanpa gambar rangka.
 */
import type { RabRoof, RabRoom, RabSiteModel, RoofMaterialKind } from '@/types/rab';
import type { Pt } from './rabGeom';
import { floorBases } from './rabElevation';
import { floorKey, layoutSite } from './rabPlan';
import { kudaVoid, roofBox, roofLinesOf, rooftopRooms, type RoofLine } from './rabRooftop';
import { kudaWallH, roofOf } from './rabRooftopIds';
import { planeMat, roofPlanesOf, type RoofPlane } from './rabRoofMaterial';
import { missingValleyLen } from './rabRoofValley';

export type V3 = [number, number, number];
export type FrameRole = 'KAKI' | 'TARIK' | 'BATANG' | 'JURAI' | 'PENGAKU' | 'RENG';
export interface FrameMember {
  a: V3;
  b: V3;
  role: FrameRole;
}

/** Panjang batang kanal C & reng di pasaran (m). */
export const STEEL_BAR = 6;
/** Panjang talang & lisplang per batang (m) — ukuran pasaran umum. */
export const GUTTER_BAR = 4;
export const FASCIA_BAR = 3;
/** Perkiraan sekrup rangka per m² luas atap. */
const SCREW_PER_M2 = 20;
const PANEL = 1.2;

const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const len3 = (a: V3, b: V3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

const HEAVY: RoofMaterialKind[] = ['GENTENG_BETON', 'GENTENG_TANAH_LIAT', 'GENTENG_KERAMIK'];
/** Jarak kuda-kuda bawaan (m): genteng beton / tanah liat / keramik 1,0; penutup ringan 1,2. */
export const defaultTrussGap = (roof: RabRoof) => (HEAVY.includes(roof.mat?.roof_kind as RoofMaterialKind) ? 1 : 1.2);
export const trussGap = (roof: RabRoof) => Math.min(3, Math.max(0.4, num(roof.truss_gap, defaultTrussGap(roof))));

/** Jarak reng satu bidang (m). */
export function defaultRengGap(roof: RabRoof, p: RoofPlane): number {
  const m = planeMat(roof, p.id);
  const eff = num(m?.eff_p_cm) / 100;
  if (m?.calc === 'BIJI' && eff > 0) return m.roof_kind === 'GENTENG_METAL' && eff > 0.5 ? eff / 2 : eff;
  // Belum dipilih = genteng metal per m² (reng 36 cm); lembaran = 1 m.
  return m ? 1 : 0.36;
}
export const rengGap = (roof: RabRoof, p: RoofPlane) => Math.min(2, Math.max(0.1, num(roof.reng_gap_cm, defaultRengGap(roof, p) * 100) / 100));

/** Buah nok per meter bawaan menurut penutup atap (genteng beton 3, tanah liat 3,5, keramik 4; metal & lembaran ± 1 m efektif). */
export function defaultNokPerM(kind?: RoofMaterialKind): number {
  if (kind === 'GENTENG_BETON') return 3;
  if (kind === 'GENTENG_TANAH_LIAT') return 3.5;
  if (kind === 'GENTENG_KERAMIK') return 4;
  return 1;
}

/** Tinggi permukaan atap (relatif tepi tritisan) di titik denah. */
export function roofHeight(planes: RoofPlane[], q: Pt): number {
  let z = Infinity;
  for (const p of planes) {
    const t = (q[0] - p.A[0]) * p.n[0] + (q[1] - p.A[1]) * p.n[1];
    z = Math.min(z, p.run > 0 ? (Math.max(0, t) / p.run) * p.rise : 0);
  }
  return Number.isFinite(z) ? z : 0;
}

/** Sudut-sudut 3D satu bidang. */
export function planeCorners(p: RoofPlane): V3[] {
  const u: Pt = p.eave > 0 ? [(p.B[0] - p.A[0]) / p.eave, (p.B[1] - p.A[1]) / p.eave] : [1, 0];
  const off = (p.eave - p.top) / 2;
  const at = (s: number, t: number): V3 => [p.A[0] + u[0] * s + p.n[0] * t, p.A[1] + u[1] * s + p.n[1] * t, p.run > 0 ? (t / p.run) * p.rise : 0];
  return p.top > 1e-6 ? [at(0, 0), at(p.eave, 0), at(p.eave - off, p.run), at(off, p.run)] : [at(0, 0), at(p.eave, 0), at(p.eave / 2, p.run)];
}

/** Potong bidang (cembung) dengan garis denah axis = v → ruas miring. */
function cutAt(face: V3[], axis: 0 | 1, v: number): [V3, V3] | null {
  const pts: V3[] = [];
  for (let i = 0; i < face.length; i++) {
    const A = face[i];
    const B = face[(i + 1) % face.length];
    const da = A[axis] - v;
    const db = B[axis] - v;
    if (Math.abs(da) < 1e-9) pts.push(A);
    else if (da * db < 0) {
      const k = da / (da - db);
      pts.push([A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k]);
    }
  }
  let best: [V3, V3] | null = null;
  let bl = 0.05;
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      const l = len3(pts[i], pts[j]);
      if (l > bl) {
        bl = l;
        best = [pts[i], pts[j]];
      }
    }
  return best;
}

export interface RoofFrame {
  room: RabRoom;
  roof: RabRoof;
  planes: RoofPlane[];
  members: FrameMember[];
  /** Kuda-kuda (atap datar: jumlah kanal melintang). */
  trusses: number;
  gap: number;
  /** Garis manual → perkiraan dari pelana seukuran. */
  approx: boolean;
}

/** Atap yang dipakai untuk hitungan: garis manual → pelana seukuran kotak tritisan. */
function calcRoofPlanes(site: RabSiteModel, r: RabRoom, roof: RabRoof, pos = layoutSite(site)): { planes: RoofPlane[]; roof: RabRoof; approx: boolean } {
  if (!roof.manual_only) return { planes: roofPlanesOf(site, r, pos), roof, approx: false };
  const eq: RabRoof = { ...roof, manual_only: false, lines: undefined, kind: roof.kind === 'DATAR' ? 'DATAR' : 'PELANA', split_mat: undefined };
  const s2: RabSiteModel =
    site.rooftop?.room_id === r.id
      ? { ...site, rooftop: { ...site.rooftop!, roof: eq } }
      : { ...site, rooms: site.rooms.map((x) => (x.id === r.id ? { ...x, roof: eq } : x)) };
  return { planes: roofPlanesOf(s2, s2.rooms.find((x) => x.id === r.id)!, pos), roof: eq, approx: true };
}

/** Rangka baja ringan satu rooftop. */
export function roofFrameOf(site: RabSiteModel, r: RabRoom, pos = layoutSite(site)): RoofFrame | null {
  const raw = roofOf(site, r);
  const bx = raw ? roofBox(site, pos, r) : null;
  if (!raw || !bx) return null;
  const { planes, roof, approx } = calcRoofPlanes(site, r, raw, pos);
  if (!planes.length) return null;
  const gap = trussGap(roof);
  const members: FrameMember[] = [];
  const add = (role: FrameRole, a: V3, b: V3) => {
    if (len3(a, b) > 0.05) members.push({ role, a, b });
  };
  const faces = planes.map(planeCorners);
  const W = bx.x1 - bx.x0;
  const L = bx.y1 - bx.y0;
  // Sumbu nok (0 = x, 1 = y): kuda-kuda tegak lurus nok.
  const ridgeX = roof.kind === 'PELANA_1' ? (roof.high || 'U') === 'U' || roof.high === 'S' : W >= L;
  const ax: 0 | 1 = ridgeX ? 0 : 1;
  const cr: 0 | 1 = ridgeX ? 1 : 0;
  const lo: Pt = [bx.x0, bx.y0];
  const hi: Pt = [bx.x1, bx.y1];
  // Tepi dinding kuda-kuda (tanpa overstek); overstek lebih besar dari setengah atap tidak mungkin, tetapi dijaga.
  const o = Math.min(num(roof.overhang), (hi[ax] - lo[ax]) / 2 - 0.05, (hi[cr] - lo[cr]) / 2 - 0.05);
  const s0 = lo[ax] + o;
  const s1 = hi[ax] - o;
  const t0 = lo[cr] + o;
  const t1 = hi[cr] - o;
  const pt = (s: number, t: number): Pt => (ax === 0 ? [s, t] : [t, s]);
  const at = (s: number, t: number, z: number): V3 => {
    const q = pt(s, t);
    return [q[0], q[1], z];
  };
  const H = (s: number, t: number) => roofHeight(planes, pt(s, t));
  const n = Math.max(1, Math.ceil((s1 - s0) / gap - 1e-6));
  let trusses = 0;
  if (roof.kind === 'DATAR') {
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n;
      add('KAKI', at(s, lo[cr], 0), at(s, hi[cr], 0));
      trusses++;
    }
  } else {
    const hipped = roof.kind === 'PERISAI';
    const inner = Math.max(1, Math.ceil((t1 - t0) / PANEL - 1e-6));
    // Atap dua sisi: jumlah panel genap supaya ada tiang di tengah.
    const np = roof.kind === 'PELANA_1' || inner % 2 === 0 ? inner : inner + 1;
    const ends = planes.map((p, i) => ({ p, f: faces[i] })).filter(({ p }) => Math.abs(p.n[ax]) > 0.5);
    for (let i = 0; i <= n; i++) {
      if (hipped && (i === 0 || i === n)) continue; // ujung perisai menumpu di dinding
      const s = s0 + ((s1 - s0) * i) / n;
      trusses++;
      for (const f of faces) {
        const c = cutAt(f, ax, s);
        if (c) add('KAKI', c[0], c[1]);
      }
      add('TARIK', at(s, t0, 0), at(s, t1, 0));
      const tp = (k: number) => t0 + ((t1 - t0) * k) / np;
      for (let k = 0; k <= np; k++) {
        const h = H(s, tp(k));
        if (h > 0.08) add('BATANG', at(s, tp(k), 0), at(s, tp(k), h));
      }
      for (let k = 0; k < np; k++) {
        // Diagonal: dari bawah tiang yang lebih rendah ke puncak tiang yang lebih tinggi.
        const ha = H(s, tp(k));
        const hb = H(s, tp(k + 1));
        if (Math.max(ha, hb) < 0.35) continue;
        if (hb >= ha) add('BATANG', at(s, tp(k), 0), at(s, tp(k + 1), hb));
        else add('BATANG', at(s, tp(k + 1), 0), at(s, tp(k), ha));
      }
    }
    // Pengaku memanjang di balok tarik dan di bawah nok (antar kuda-kuda).
    const tm = roof.kind === 'PELANA_1' ? (t0 + t1) / 2 : ridgeCross(planes, ax, (t0 + t1) / 2);
    const sa = hipped ? s0 + (s1 - s0) / n : s0;
    const sb = hipped ? s1 - (s1 - s0) / n : s1;
    if (sb - sa > 0.05) {
      add('PENGAKU', at(sa, tm, 0), at(sb, tm, 0));
      const ends2 = ends.length ? ends.map(({ p }) => p.run) : [0];
      const ra = Math.max(sa, hipped ? lo[ax] + ends2[0] : sa);
      const rb = Math.min(sb, hipped ? hi[ax] - ends2[0] : sb);
      if (rb - ra > 0.05) add('PENGAKU', at(ra, tm, Math.max(0, H((ra + rb) / 2, tm) - 0.1)), at(rb, tm, Math.max(0, H((ra + rb) / 2, tm) - 0.1)));
    }
    if (hipped) {
      for (const ln of roofLinesOf(site, r, pos)) if (ln.kind === 'HIP') add('JURAI', [ln.A[0], ln.A[1], roofHeight(planes, ln.A)], [ln.B[0], ln.B[1], roofHeight(planes, ln.B)]);
      const m = Math.max(1, Math.ceil((t1 - t0) / gap - 1e-6));
      for (const { f } of ends)
        for (let k = 0; k <= m; k++) {
          const c = cutAt(f, cr, t0 + ((t1 - t0) * k) / m);
          if (c) add('KAKI', c[0], c[1]);
        }
    }
  }
  // Reng: garis mendatar tiap jarak reng, termasuk di tepi tritisan dan di nok.
  planes.forEach((p) => {
    const g = rengGap(roof, p);
    const u: Pt = p.eave > 0 ? [(p.B[0] - p.A[0]) / p.eave, (p.B[1] - p.A[1]) / p.eave] : [1, 0];
    // Atap datar: kanal C searah cr, reng menyilang searah sumbu ax.
    const flatSwap = p.id === 'D' && ax === 1;
    const slope = flatSwap ? p.eave : p.slope;
    const rows = Math.max(1, Math.ceil(slope / g - 1e-9));
    for (let i = 0; i <= rows; i++) {
      const d = Math.min(slope, i * g) / (slope || 1);
      if (flatSwap) {
        const a: Pt = [p.A[0] + u[0] * p.eave * d, p.A[1] + u[1] * p.eave * d];
        add('RENG', [a[0], a[1], 0], [a[0] + p.n[0] * p.run, a[1] + p.n[1] * p.run, 0]);
        continue;
      }
      const t = d * p.run;
      const w = p.eave - (p.eave - p.top) * d;
      const s = (p.eave - w) / 2;
      const z = d * p.rise;
      add('RENG', [p.A[0] + u[0] * s + p.n[0] * t, p.A[1] + u[1] * s + p.n[1] * t, z], [p.A[0] + u[0] * (s + w) + p.n[0] * t, p.A[1] + u[1] * (s + w) + p.n[1] * t, z]);
    }
  });
  return { room: r, roof, planes, members, trusses, gap, approx };
}

/** Letak nok melintang (untuk pelana gabungan nok tidak di tengah). */
function ridgeCross(planes: RoofPlane[], ax: 0 | 1, mid: number): number {
  const cr = ax === 0 ? 1 : 0;
  const p = planes.find((q) => Math.abs(q.n[cr]) > 0.5);
  return p ? p.A[cr] + p.n[cr] * p.run : mid;
}

/** Susun potongan (m) ke batang sepanjang `bar`: potongan panjang disambung, sisa dipakai lagi (terpanjang dulu). */
export function barsFor(lengths: number[], bar = STEEL_BAR, lap = 0.1): number {
  const cuts: number[] = [];
  let full = 0;
  for (let l of lengths) {
    while (l > bar + 1e-6) {
      full++;
      l = l - bar + lap;
    }
    if (l > 0.01) cuts.push(l);
  }
  cuts.sort((a, b) => b - a);
  const left: number[] = [];
  for (const c of cuts) {
    // Sisa tersempit yang masih cukup.
    let bi = -1;
    for (let i = 0; i < left.length; i++) if (left[i] >= c - 1e-6 && (bi < 0 || left[i] < left[bi])) bi = i;
    if (bi < 0) left.push(bar - c);
    else left[bi] -= c;
  }
  return full + left.length;
}

export interface Downpipe {
  /** Ujung talang di sudut tritisan → sudut dinding → bawah. */
  path: V3[];
  len: number;
}

/** Tepi bawah bidang miring yang diberi talang datar (relatif z = 0). Atap datar tidak bertalang tepi. */
export function gutterEdges(roof: RabRoof, planes: RoofPlane[]): RoofPlane[] {
  return roof.no_gutter || roof.kind === 'DATAR' || roof.manual_only ? [] : planes;
}

/** Elevasi puncak dinding kuda-kuda (tepi tritisan) & muka tempat air jatuh (dak rooftop, atau tanah bila tanpa dak). */
export function eaveLevels(site: RabSiteModel, r: RabRoom, bases = floorBases(site)): { eave: number; drop: number } {
  const slab = r.slab === false ? num(site.structure?.slab_t, 0.12) : 0;
  const base = (bases.get(floorKey(r)) ?? 0) - slab;
  const kv = kudaVoid(r);
  // Dengan dak: air jatuh ke dak rooftop (roof drain). Tanpa dak: turun sampai muka tanah.
  return { eave: base + (kv ? kudaWallH(kv) : num(r.height, 1)), drop: r.slab === false ? 0 : base };
}

export function downpipes(site: RabSiteModel, r: RabRoom, roof: RabRoof, planes: RoofPlane[], pos = layoutSite(site)): Downpipe[] {
  const ed = gutterEdges(roof, planes);
  const bx = roofBox(site, pos, r);
  if (!ed.length || !bx) return [];
  const { eave, drop } = eaveLevels(site, r);
  const o = num(roof.overhang);
  const out: Downpipe[] = [];
  const cx = (bx.x0 + bx.x1) / 2;
  const cy = (bx.y0 + bx.y1) / 2;
  const seen = new Set<string>();
  const put = (q: Pt) => {
    const k = `${q[0].toFixed(2)},${q[1].toFixed(2)}`;
    if (seen.has(k)) return;
    seen.add(k);
    const sx = Math.sign(cx - q[0]);
    const sy = Math.sign(cy - q[1]);
    const w: Pt = [q[0] + sx * Math.max(0, o - 0.05), q[1] + sy * Math.max(0, o - 0.05)];
    const z1 = Math.min(eave - 0.12 - o * 0.3, eave - 0.12);
    const path: V3[] = [
      [q[0], q[1], eave - 0.1],
      [w[0], w[1], Math.max(drop, z1)],
      [w[0], w[1], drop],
    ];
    out.push({ path, len: len3(path[0], path[1]) + len3(path[1], path[2]) });
  };
  if (roof.kind === 'PERISAI') {
    // Talang keliling: satu pipa tegak tiap ± 10 m, minimal 2 di sudut berseberangan.
    const c: Pt[] = [[bx.x0, bx.y1], [bx.x1, bx.y0], [bx.x1, bx.y1], [bx.x0, bx.y0]];
    const per = 2 * (bx.x1 - bx.x0 + bx.y1 - bx.y0);
    c.slice(0, Math.min(4, Math.max(2, Math.ceil(per / 10)))).forEach(put);
  } else for (const p of ed) (p.eave > 10 ? [p.A, p.B] : [p.A]).forEach(put);
  return out;
}

export interface Gable {
  /** Segitiga / trapesium ampig (relatif tepi tritisan, di garis dinding kuda-kuda). */
  pts: V3[];
  area: number;
}
/** Ampig (sopi-sopi): dinding di bawah bidang atap pada ujung atap pelana. */
export function gablesOf(site: RabSiteModel, r: RabRoom, roof: RabRoof, planes: RoofPlane[], pos = layoutSite(site)): Gable[] {
  if (roof.no_gable || roof.manual_only || !['PELANA', 'PELANA_1', 'PELANA_GABUNG'].includes(roof.kind)) return [];
  const bx = roofBox(site, pos, r);
  if (!bx) return [];
  const o = num(roof.overhang);
  const [x0, y0, x1, y1] = [bx.x0 + o, bx.y0 + o, bx.x1 - o, bx.y1 - o];
  if (!(x1 > x0) || !(y1 > y0)) return [];
  const c: Pt[] = [[x0, y1], [x1, y1], [x1, y0], [x0, y0]];
  const out: Gable[] = [];
  for (let i = 0; i < 4; i++) {
    const A = c[i];
    const B = c[(i + 1) % 4];
    const horiz = Math.abs(A[1] - B[1]) < 1e-9;
    // Titik patah profil: ujung dinding + letak nok.
    const brk = planes.map((p) => (horiz ? p.A[0] + p.n[0] * p.run : p.A[1] + p.n[1] * p.run)).filter((v) => (horiz ? (v - A[0]) * (v - B[0]) < -1e-9 : (v - A[1]) * (v - B[1]) < -1e-9));
    const mid: Pt[] = [...new Set(brk.map((v) => Math.round(v * 1e6) / 1e6))].map((v) => (horiz ? [v, A[1]] : [A[0], v]));
    const line = [A, ...mid, B];
    const hs = line.map((q) => roofHeight(planes, q));
    let area = 0;
    for (let k = 0; k + 1 < line.length; k++) area += ((hs[k] + hs[k + 1]) / 2) * Math.hypot(line[k + 1][0] - line[k][0], line[k + 1][1] - line[k][1]);
    // Sisi tepat di atas tritisan hanya setinggi tumpuan kaki kuda-kuda: bukan ampig.
    const along = Math.max(...hs) - Math.min(...hs) < 0.02 && Math.max(...hs) <= (o * Math.max(0, ...planes.map((p) => (p.run > 0 ? p.rise / p.run : 0)))) + 0.02;
    if (along || area < 0.05) continue;
    out.push({ pts: [[A[0], A[1], 0], [B[0], B[1], 0], ...line.map((q, k): V3 => [q[0], q[1], hs[k]]).reverse()], area });
  }
  return out;
}

/** Tepi miring (listplang miring) & tepi atas atap pelana / satu sisi. */
export function rakeEdges(roof: RabRoof, planes: RoofPlane[]): [V3, V3][] {
  if (roof.kind === 'PERISAI' || roof.kind === 'DATAR' || roof.manual_only) return [];
  const out: [V3, V3][] = [];
  for (const p of planes) {
    const c = planeCorners(p);
    if (c.length < 4) continue;
    out.push([c[1], c[2]], [c[0], c[3]]);
    if (roof.kind === 'PELANA_1') out.push([c[3], c[2]]);
  }
  return out;
}

export interface RoofParts {
  area: number;
  /** Kanal C & reng: panjang (m) dan batang 6 m. */
  c75: number;
  c75Bars: number;
  reng: number;
  rengBars: number;
  trusses: number;
  screws: number;
  dynabolt: number;
  /** Nok & jurai luar: panjang miring (m) & buah. */
  ridge: number;
  hip: number;
  nokPcs: number;
  valley: number;
  valleyMissing: number;
  fascia: number;
  fasciaEave: number;
  fasciaRake: number;
  fasciaBars: number;
  gutter: number;
  gutterBars: number;
  pipes: number;
  pipeLen: number;
  gable: number;
  gableN: number;
  approx: boolean;
  parts: string[];
}

const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });
const lineLen = (l: RoofLine, planes: RoofPlane[], roof: RabRoof): number => {
  const plan = Math.hypot(l.B[0] - l.A[0], l.B[1] - l.A[1]);
  if (!l.manual_id && planes.length) return len3([l.A[0], l.A[1], roofHeight(planes, l.A)], [l.B[0], l.B[1], roofHeight(planes, l.B)]);
  if (l.kind === 'RIDGE' || l.kind === 'EAVES' || roof.kind === 'DATAR') return plan;
  // Garis manual jurai: mendaki 45° terhadap arah miring → naik tan θ / √2 per meter denah.
  const tan = Math.tan((Math.min(60, num(roof.pitch, 30)) * Math.PI) / 180);
  return plan * Math.sqrt(1 + (tan * tan) / 2);
};

/** Bagian atap satu rooftop (untuk panel) atau semua rooftop (untuk RAB). null = tidak ada atap. */
export function roofParts(site: RabSiteModel, only?: RabRoom, pos = layoutSite(site)): RoofParts | null {
  const rooms = only ? [only] : rooftopRooms(site);
  const T: RoofParts = { area: 0, c75: 0, c75Bars: 0, reng: 0, rengBars: 0, trusses: 0, screws: 0, dynabolt: 0, ridge: 0, hip: 0, nokPcs: 0, valley: 0, valleyMissing: 0, fascia: 0, fasciaEave: 0, fasciaRake: 0, fasciaBars: 0, gutter: 0, gutterBars: 0, pipes: 0, pipeLen: 0, gable: 0, gableN: 0, approx: false, parts: [] };
  const c75: number[] = [];
  const reng: number[] = [];
  const fascia: number[] = [];
  const gutter: number[] = [];
  let any = false;
  for (const r of rooms) {
    const fr = roofFrameOf(site, r, pos);
    const roof = roofOf(site, r);
    if (!fr || !roof) continue;
    any = true;
    T.approx ||= fr.approx;
    T.trusses += fr.trusses;
    const area = fr.planes.reduce((a, p) => a + p.area, 0);
    T.area += area;
    for (const m of fr.members) (m.role === 'RENG' ? reng : c75).push(len3(m.a, m.b));
    T.parts.push(`${r.name}: ${fr.trusses} ${roof.kind === 'DATAR' ? 'kanal melintang' : 'kuda-kuda'} tiap ≤ ${f2(fr.gap)} m, reng tiap ${[...new Set(fr.planes.map((p) => f2(rengGap(fr.roof, p) * 100)))].join(' / ')} cm${fr.approx ? ' (perkiraan, garis atap manual)' : ''}`);
    const planes = roof.manual_only ? [] : fr.planes;
    let nok = 0;
    for (const l of roofLinesOf(site, r, pos)) {
      const v = lineLen(l, planes, roof);
      if (l.kind === 'RIDGE') T.ridge += v;
      else if (l.kind === 'HIP') T.hip += v;
      else if (l.kind === 'VALLEY') T.valley += v;
      else {
        T.fasciaEave += l.manual_id || roof.kind === 'DATAR' || roof.kind === 'PERISAI' ? v : 0;
        if (l.manual_id || roof.kind === 'DATAR' || roof.kind === 'PERISAI') fascia.push(v);
      }
      if (l.kind === 'RIDGE' || l.kind === 'HIP') nok += v;
    }
    T.nokPcs += Math.ceil(nok * num(roof.nok_per_m, defaultNokPerM(roof.mat?.roof_kind)) - 1e-9);
    if (['PELANA', 'PELANA_1', 'PELANA_GABUNG'].includes(roof.kind) && !roof.manual_only) {
      for (const p of fr.planes) {
        T.fasciaEave += p.eave;
        fascia.push(p.eave);
      }
      for (const [a, b] of rakeEdges(roof, fr.planes)) {
        T.fasciaRake += len3(a, b);
        fascia.push(len3(a, b));
      }
    }
    for (const p of gutterEdges(roof, fr.planes)) {
      T.gutter += p.eave;
      gutter.push(p.eave);
    }
    const dp = downpipes(site, r, roof, fr.planes, pos);
    T.pipes += dp.length;
    T.pipeLen += dp.reduce((a, d) => a + d.len, 0);
    const gb = gablesOf(site, r, roof, fr.planes, pos);
    T.gableN += gb.length;
    T.gable += gb.reduce((a, g) => a + g.area, 0);
  }
  if (!any) return null;
  if (!only) T.valleyMissing = missingValleyLen(site, pos).len;
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  T.c75 = sum(c75);
  T.reng = sum(reng);
  T.c75Bars = barsFor(c75);
  // Reng boleh disambung di atas kuda-kuda: total panjang + 5% sambungan & sisa potong.
  T.rengBars = Math.ceil((reng.reduce((a, l) => a + l, 0) * 1.05) / STEEL_BAR - 1e-9);
  T.screws = Math.ceil(T.area * SCREW_PER_M2);
  T.dynabolt = T.trusses * 4;
  T.fascia = T.fasciaEave + T.fasciaRake;
  T.fasciaBars = barsFor(fascia, FASCIA_BAR, 0);
  T.gutterBars = barsFor(gutter, GUTTER_BAR, 0.05);
  return T;
}

export interface RoofNeed {
  name: string;
  unit: string;
  qty: number;
}
/** Kebutuhan bahan atap untuk panel Kebutuhan Material. `k` = pengali unit duplikat. */
export function roofNeeds(site: RabSiteModel, k = 1): RoofNeed[] {
  const T = roofParts(site);
  if (!T) return [];
  const rows: [string, string, number][] = [
    [`Kanal C75 baja ringan (batang ${STEEL_BAR} m)`, 'btg', T.c75Bars],
    [`Reng baja ringan (batang ${STEEL_BAR} m)`, 'btg', T.rengBars],
    ['Sekrup baja ringan (SDS)', 'bh', T.screws],
    ['Dynabolt / angkur dudukan kuda-kuda', 'bh', T.dynabolt],
    ['Nok / bubungan', 'bh', T.nokPcs],
    [`Lisplang GRC (lembar ${FASCIA_BAR} m)`, 'lbr', T.fasciaBars],
    [`Talang datar (batang ${GUTTER_BAR} m)`, 'btg', T.gutterBars],
    [`Pipa talang tegak 3" (batang ${GUTTER_BAR} m)`, 'btg', T.pipeLen > 0 ? Math.ceil(T.pipeLen / GUTTER_BAR - 1e-9) : 0],
  ];
  return rows.filter((x) => x[2] > 0).map(([name, unit, qty]) => ({ name, unit, qty: Math.ceil(qty * k - 1e-9) }));
}

/** Baris RAB yang bahannya sudah dirinci lewat roofNeeds. */
export const ROOF_NEED_ROWS = /^(Rangka atap baja ringan|Reng atap|Lisplang GRC|Bubungan|Talang air datar|Pipa talang tegak)/;
