/**
 * Kantilever jendela/pintu: bingkai beton O, C (terbuka di kiri, kanan, atau bawah) dan tidak simetris yang menonjol dari
 * muka dinding luar. Disimpan di RabTopian.box, jadi ikut bergeser bersama bukaannya. Pelat atasnya diperlakukan sebagai
 * topian (lampu, kabel & balok gantung memakai topianGeom). Kiri/kanan selalu dilihat dari luar rumah.
 */
import type { RabCantilever, RabCantileverSide, RabSiteModel, RabTopian } from '@/types/rab';
import { floorWallH } from './rabElevation';
import { centroidOf, linePoint, polyArea, type Pt } from './rabGeom';
import { headHeight, openingZ } from './rabOpeningSize';
import { drawWallT, floorKey, layoutSite, placeOpenings, roomPolyOf, type PlacedOpening, type Prim, type Rect } from './rabPlan';
import { hangW } from './rabWallMat';
import { rawView } from './rabAreaRoom';

export const CANT_T = 0.08;
export const CANT_D = 0.4;
/** Balok ambang bawah minimal setinggi ini (m). */
const SILL_H = 0.15;
const D_LIM = [0.05, 2] as const;
const M_LIM = [0, 1.5] as const;
export const CANT_SIDES: RabCantileverSide[] = ['T', 'R', 'B', 'L'];
export const CANT_SIDE_LABEL: Record<RabCantileverSide, string> = { T: 'Atas', R: 'Kanan', B: 'Bawah', L: 'Kiri' };
export const CANT_CORNER_LABEL = ['Kiri atas', 'Kanan atas', 'Kanan bawah', 'Kiri bawah'] as const;

export type CantPreset = 'O' | 'C_KIRI' | 'C_KANAN' | 'C_BAWAH' | 'MIRING';
export const CANT_PRESETS: CantPreset[] = ['O', 'C_KIRI', 'C_KANAN', 'C_BAWAH', 'MIRING'];
export const CANT_PRESET_LABEL: Record<CantPreset, string> = { O: 'O penuh', C_KIRI: 'C terbuka kiri', C_KANAN: 'C terbuka kanan', C_BAWAH: 'C terbuka bawah', MIRING: 'Tidak simetris' };

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const clampCant = (k: 'd' | 'm', v: number) => r3(Math.max((k === 'd' ? D_LIM : M_LIM)[0], Math.min((k === 'd' ? D_LIM : M_LIM)[1], v)));

export function presetBox(p: CantPreset, door = false): RabCantilever {
  const D = CANT_D;
  const off: RabCantileverSide[] = p === 'C_KIRI' ? ['L'] : p === 'C_KANAN' ? ['R'] : p === 'C_BAWAH' ? ['B'] : [];
  if (door && !off.includes('B')) off.push('B');
  return { ...(off.length ? { off } : {}), d: p === 'MIRING' ? [0.7, 0.4, 0.2, 0.4] : [D, D, D, D] };
}

/** Bentuk yang sedang dipakai, untuk menandai pilihannya (null = campuran sendiri). */
export function presetOf(b: RabCantilever): CantPreset | null {
  const off = [...(b.off ?? [])].sort().join('');
  const flat = b.d.every((v) => Math.abs(v - b.d[0]) < 0.0005);
  if (!flat) return off === '' ? 'MIRING' : null;
  return ({ '': 'O', L: 'C_KIRI', R: 'C_KANAN', B: 'C_BAWAH' } as Record<string, CantPreset>)[off] ?? null;
}

/** Tukar kiri dengan kanan. */
export function mirrorBox(b: RabCantilever): RabCantilever {
  const next: RabCantilever = { ...b, d: [b.d[1], b.d[0], b.d[3], b.d[2]] };
  if (b.off) next.off = b.off.map((s) => (s === 'L' ? 'R' : s === 'R' ? 'L' : s));
  if (b.m) next.m = [b.m[0], b.m[3], b.m[2], b.m[1]];
  return next;
}

/** Topian dengan kantilever baru/berubah; `depth` ikut lebar keluar terjauh supaya hitungan topian lain tetap sah. */
export function withBox(tp: RabTopian | undefined, b: RabCantilever): RabTopian {
  const box: RabCantilever = { ...b, d: b.d.map((v) => clampCant('d', v)) as RabCantilever['d'] };
  if (box.off && !box.off.length) delete box.off;
  if (box.m) {
    box.m = box.m.map((v) => clampCant('m', v)) as NonNullable<RabCantilever['m']>;
    if (box.m.every((v) => v === 0)) delete box.m;
  }
  if (!box.cin) delete box.cin;
  if (!box.cout) delete box.cout;
  return { depth: Math.max(...box.d), ...(tp?.t ? { t: tp.t } : {}), ...(tp?.lamp ? { lamp: tp.lamp } : {}), box };
}

export interface CantPlate {
  side: RabCantileverSide;
  /** Pelat atas/bawah: prisma tegak (denah + dua elevasi). Pelat samping: 4 titik bawah & 4 titik atas. Semuanya [sepanjang, keluar, elevasi]. */
  bot: [number, number, number][];
  top: [number, number, number][];
  /** Luas muka dalam, muka luar, bibir depan & ujung bebas (m²), dan isi betonnya (m³). */
  inner: number;
  outer: number;
  rim: number;
  m3: number;
}

export interface CantGeom {
  op: PlacedOpening;
  box: RabCantilever;
  floor: number;
  /** Tengah bukaan di muka luar dinding, arah kanan (dilihat dari luar) & arah keluar. */
  mid: Pt;
  u: Pt;
  n: Pt;
  t: number;
  on: Record<RabCantileverSide, boolean>;
  /** Tepi dalam & luar bingkai: sepanjang dinding dari tengah bukaan, dan elevasi dari lantai (m). */
  i0: number;
  i1: number;
  s0: number;
  s1: number;
  zi0: number;
  zi1: number;
  z0: number;
  z1: number;
  /** Bolongan bukaan. */
  hw: number;
  hz: [number, number];
  wallH: number;
  m: [number, number, number, number];
  plates: CantPlate[];
}

/** Kerangka muka luar dinding satu bukaan: u = kanan dilihat dari luar. */
export function outsideFrame(site: RabSiteModel, o: PlacedOpening, pos: Map<string, Rect>): { mid: Pt; u: Pt; n: Pt } | null {
  const r = site.rooms.find((x) => x.id === o.room_id);
  const rc = r && pos.get(r.id);
  if (!r || !rc) return null;
  const ang = o.ang ?? (o.o === 'V' ? 90 : 0);
  const A = linePoint(o.o, o.c, o.a, ang);
  const B = linePoint(o.o, o.c, o.b, ang);
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  let n: Pt = [-(B[1] - A[1]) / L, (B[0] - A[0]) / L];
  const M: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  const [cx, cy] = centroidOf(roomPolyOf(r, rc));
  if (n[0] * (M[0] - cx) + n[1] * (M[1] - cy) < 0) n = [-n[0], -n[1]];
  const f = drawWallT(site) / 2;
  return { mid: [r3(M[0] + n[0] * f), r3(M[1] + n[1] * f)], u: [n[1], -n[0]], n };
}

export const cantLocal = (g: Pick<CantGeom, 'mid' | 'u' | 'n'>, p: Pt): Pt => {
  const v = [p[0] - g.mid[0], p[1] - g.mid[1]];
  return [v[0] * g.u[0] + v[1] * g.u[1], v[0] * g.n[0] + v[1] * g.n[1]];
};
export const cantWorld = (g: Pick<CantGeom, 'mid' | 'u' | 'n'>, s: number, d: number): Pt => [r3(g.mid[0] + g.u[0] * s + g.n[0] * d), r3(g.mid[1] + g.u[1] * s + g.n[1] * d)];

/** Tepi sepanjang dinding [dalam kiri, dalam kanan, luar kiri, luar kanan] dari tengah bukaan. */
export function cantSpan(o: Pick<PlacedOpening, 'a' | 'b'>, tp: RabTopian): { i0: number; i1: number; s0: number; s1: number; t: number; m: [number, number, number, number]; on: Record<RabCantileverSide, boolean> } {
  const b = tp.box!;
  const t = Number(tp.t) > 0 ? Number(tp.t) : CANT_T;
  const m = (b.m ?? [0, 0, 0, 0]).map((v) => Math.max(0, Number(v) || 0)) as [number, number, number, number];
  const on = Object.fromEntries(CANT_SIDES.map((s) => [s, !b.off?.includes(s) && !(s === 'B' && isDoor(o as PlacedOpening))])) as Record<RabCantileverSide, boolean>;
  const hw = (o.b - o.a) / 2;
  const [i0, i1] = [-hw - m[3], hw + m[1]];
  return { i0: r3(i0), i1: r3(i1), s0: r3(i0 - (on.L ? t : 0)), s1: r3(i1 + (on.R ? t : 0)), t, m, on };
}

/** Bukaan sampai lantai tidak bisa berpelat bawah. */
export const isDoor = (o: Pick<PlacedOpening, 'type'>) => o.type?.kind === 'PINTU' || !!o.type?.to_floor;

/** Keempat pelat dari ukuran tepinya. */
export function cantPlates({ s0, s1, i0, i1, z0, z1, zi0, zi1, t, on, d }: Pick<CantGeom, 's0' | 's1' | 'i0' | 'i1' | 'z0' | 'z1' | 'zi0' | 'zi1' | 't' | 'on'> & { d: RabCantilever['d'] }): CantPlate[] {
  const dTop = (s: number) => lerp(d[0], d[1], (s - s0) / (s1 - s0 || 1));
  const dBot = (s: number) => lerp(d[3], d[2], (s - s0) / (s1 - s0 || 1));
  const slab = (side: 'T' | 'B', za: number, zb: number, D: (s: number) => number): CantPlate => {
    const q = [[s0, 0], [s1, 0], [s1, D(s1)], [s0, D(s0)]] as const;
    const area = ((D(s0) + D(s1)) / 2) * (s1 - s0);
    const inside = ((D(i0) + D(i1)) / 2) * (i1 - i0);
    const ends = (on.L ? 0 : D(s0) * t) + (on.R ? 0 : D(s1) * t);
    return { side, bot: q.map(([s, k]) => [s, k, za]), top: q.map(([s, k]) => [s, k, zb]), inner: inside, outer: area, rim: Math.hypot(s1 - s0, D(s1) - D(s0)) * t + ends, m3: area * t };
  };
  const post = (side: 'L' | 'R', a: number, b: number): CantPlate => {
    const at = (z: number, D: (s: number) => number): [number, number, number][] => [[a, 0, z], [b, 0, z], [b, D(b), z], [a, D(a), z]];
    const h = zi1 - zi0;
    const [sin, sout] = side === 'L' ? [b, a] : [a, b];
    const mean = (s: number) => (dTop(s) + dBot(s)) / 2;
    const ends = (on.T ? 0 : dTop(sout) * t) + (on.B ? 0 : dBot(sout) * t);
    // Muka luar samping menerus sampai tebal pelat atas & bawah.
    const caps = (on.T ? dTop(sout) * t : 0) + (on.B ? dBot(sout) * t : 0);
    return { side, bot: at(zi0, dBot), top: at(zi1, dTop), inner: mean(sin) * h, outer: mean(sout) * h + caps, rim: Math.hypot(h, dTop(sout) - dBot(sout)) * t + ends, m3: ((mean(a) + mean(b)) / 2) * h * t };
  };
  const plates: CantPlate[] = [];
  if (on.T) plates.push(slab('T', zi1, z1, dTop));
  if (on.B) plates.push(slab('B', z0, zi0, dBot));
  if (on.L) plates.push(post('L', s0, i0));
  if (on.R) plates.push(post('R', i1, s1));
  return plates;
}

export function cantGeom(site: RabSiteModel, o: PlacedOpening, pos: Map<string, Rect>): CantGeom | null {
  const tp = o.topian;
  if (!tp?.box) return null;
  const fr = outsideFrame(site, o, pos);
  const room = site.rooms.find((x) => x.id === o.room_id);
  if (!fr || !room) return null;
  const floor = floorKey(room);
  const wallH = floorWallH(site, floor);
  const hz = openingZ(o, wallH, headHeight(site));
  if (!hz) return null;
  const { i0, i1, s0, s1, t, on, m } = cantSpan(o, tp);
  const zi1 = r3(hz[1] + m[0]);
  const zi0 = r3(on.B || !isDoor(o) ? hz[0] - m[2] : 0);
  const [z0, z1] = [r3(zi0 - (on.B ? t : 0)), r3(zi1 + (on.T ? t : 0))];
  const plates = cantPlates({ s0, s1, i0, i1, z0, z1, zi0, zi1, t, on, d: tp.box.d });
  return { op: o, box: tp.box, floor, ...fr, t, on, i0, i1, s0, s1, zi0, zi1, z0, z1, hw: (o.b - o.a) / 2, hz, wallH, m, plates };
}

/** Peringatan bentuk (tidak menghalangi): pelat menembus lantai atau melewati puncak dinding. */
export function cantWarn(g: CantGeom): string {
  if (!g.plates.length) return 'Semua sisi dimatikan, jadi tidak ada beton yang digambar.';
  if (g.on.B && g.z0 < -0.001) return 'Pelat bawah masuk ke lantai. Naikkan jendela atau kecilkan jarak bawahnya.';
  if (g.on.T && g.z1 > g.wallH + 0.13) return 'Pelat atas melewati puncak dinding. Kecilkan jarak atasnya.';
  return '';
}

/** Denah pelat atas sebagai topian (null bila sisi atas dimatikan). */
export function cantTopPoly(g: { mid: Pt; u: Pt; n: Pt }, o: PlacedOpening, tp: RabTopian): { loc: Pt[]; t: number; gap: number } | null {
  const { s0, s1, t, on, m } = cantSpan(o, tp);
  if (!on.T) return null;
  const d = tp.box!.d;
  return { loc: [[s0, 0], [s1, 0], [s1, d[1]], [s0, d[0]]], t, gap: m[0] };
}

/** Balok ambang bawah & kolom praktis yang menahan bingkai (kosong bila sisinya mati). */
export function cantSupports(site: RabSiteModel, g: CantGeom): { sill: { L: number; h: number; s0: number; s1: number; z0: number; z1: number } | null; posts: { s: number; h: number }[]; w: number } {
  const w = hangW(site);
  const st = site.structure;
  const seat = st?.hang_seat != null && Number(st.hang_seat) >= 0 ? Number(st.hang_seat) : 0.15;
  const z1 = g.hz[0];
  const h = Math.min(z1, Math.max(SILL_H, g.m[2] + g.t));
  const [a, b] = [Math.min(g.s0, -g.hw - seat), Math.max(g.s1, g.hw + seat)];
  return {
    w,
    sill: g.on.B && h > 0.03 ? { L: r3(b - a), h: r3(h), s0: a, s1: b, z0: r3(z1 - h), z1: r3(z1) } : null,
    posts: [...(g.on.L ? [{ s: r3((g.s0 + g.i0) / 2), h: r3(g.hz[1]) }] : []), ...(g.on.R ? [{ s: r3((g.i1 + g.s1) / 2), h: r3(g.hz[1]) }] : [])],
  };
}

/** Semua kantilever proyek, atau satu lantai. */
export function cantsOf(site: RabSiteModel, floor?: number, pos = layoutSite(site), ops?: PlacedOpening[]): CantGeom[] {
  if (!site.rooms.some((r) => r.openings?.some((o) => o.placements?.some((p) => p?.topian?.box)))) return [];
  return (ops ?? placeOpenings(site, pos)).flatMap((o) => (o.topian?.box ? (cantGeom(site, o, pos) ?? []) : [])).filter((g) => floor == null || g.floor === floor);
}

/** Garis denah: tepi pelat atas (atau bawah bila atas mati) dan pelat samping. */
export function cantPrims(list: CantGeom[]): Prim[] {
  const out: Prim[] = [];
  const ring = (g: CantGeom, q: [number, number][], w?: number) => q.forEach((p, i) => {
    const [a, b] = [cantWorld(g, p[0], p[1]), cantWorld(g, q[(i + 1) % q.length][0], q[(i + 1) % q.length][1])];
    out.push({ k: 'L', layer: 'TOPIAN', x1: a[0], y1: a[1], x2: b[0], y2: b[1], ...(w ? { w } : {}) });
  });
  for (const g of list) {
    const flat = g.plates.find((p) => p.side === 'T') ?? g.plates.find((p) => p.side === 'B');
    if (flat) ring(g, flat.top.map((q) => [q[0], q[1]]));
    // Denah melihat ke bawah: pelat samping digambar tipis, selebar bagian terjauhnya.
    for (const p of g.plates) if (p.side === 'L' || p.side === 'R') ring(g, p.top.map((q, i) => [q[0], Math.max(q[1], p.bot[i][1])]), flat ? 0.5 : undefined);
  }
  return out;
}

export interface CantTotals {
  n: number;
  m3: number;
  /** Bekisting & luas muka yang diplester/dicat (m²). */
  form: number;
  face: number;
  why: string;
  sill: { n: number; m3: number; form: number; why: string };
  post: { n: number; m3: number; form: number; why: string };
}

export function cantTotals(site: RabSiteModel): CantTotals {
  site = rawView(site);
  const out: CantTotals = { n: 0, m3: 0, form: 0, face: 0, why: '', sill: { n: 0, m3: 0, form: 0, why: '' }, post: { n: 0, m3: 0, form: 0, why: '' } };
  const f = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
  const why: string[] = [];
  let sillL = 0;
  let postH = 0;
  let w = 0;
  for (const g of cantsOf(site)) {
    if (!g.plates.length) continue;
    out.n++;
    for (const p of g.plates) {
      out.m3 += p.m3;
      out.face += p.inner + p.outer + p.rim;
      // Muka atas pelat atas & bawah dicor terbuka, tanpa bekisting.
      out.form += p.rim + (p.side === 'T' ? p.inner : p.side === 'B' ? p.outer : p.inner + p.outer);
    }
    const d = g.box.d;
    const flat = d.every((v) => v === d[0]);
    why.push(`${g.op.type.code} ${CANT_SIDES.filter((s) => g.on[s]).map((s) => CANT_SIDE_LABEL[s].toLowerCase()).join(' + ')} ${f(g.s1 - g.s0)} × ${f(g.z1 - g.z0)} m, keluar ${flat ? f(d[0]) : `${f(Math.min(...d))} sampai ${f(Math.max(...d))}`} m`);
    const sp = cantSupports(site, g);
    w = sp.w;
    if (sp.sill) {
      out.sill.n++;
      sillL += sp.sill.L;
      out.sill.m3 += sp.sill.L * sp.w * sp.sill.h;
      out.sill.form += sp.sill.L * sp.sill.h * 2;
    }
    for (const q of sp.posts) {
      out.post.n++;
      postH += q.h;
      out.post.m3 += q.h * sp.w * sp.w;
      out.post.form += q.h * sp.w * 2;
    }
  }
  const R = (o: { m3: number; form: number }) => Object.assign(o, { m3: r3(o.m3), form: r3(o.form) });
  R(out);
  R(out.sill);
  R(out.post);
  out.face = r3(out.face);
  out.why = `${out.n} kantilever: ${why.join(' + ')}`;
  out.sill.why = `${out.sill.n} balok di bawah jendela berpelat bawah · panjang ${f(sillL)} m, lebar ${f(w)} m`;
  out.post.why = `${out.post.n} kolom ${f(w)} × ${f(w)} m di tepi bukaan berpelat samping · tinggi total ${f(postH)} m`;
  return out;
}

/** Denah datar tiap pelat [lebar, keluar] untuk menghitung anyaman besinya. */
export const plateFlat = (p: CantPlate): Pt[] =>
  p.side === 'T' || p.side === 'B' ? p.top.map((q): Pt => [q[0], q[1]]) : ((i: number): Pt[] => [[p.bot[i][2], 0], [p.top[i][2], 0], [p.top[3 - i][2], p.top[3 - i][1]], [p.bot[3 - i][2], p.bot[3 - i][1]]])(0);
export const plateArea = (p: CantPlate) => Math.abs(polyArea(plateFlat(p)));

/** Geser bukaan sejauh ds ke kanan (dilihat dari luar): offset baru dari awal sisinya. */
export function slideOffset(g: CantGeom, ds: number): number {
  const o = g.op;
  const ang = ((o.ang ?? (o.o === 'V' ? 90 : 0)) * Math.PI) / 180;
  const dir = Math.cos(ang) * g.u[0] + Math.sin(ang) * g.u[1] >= 0 ? 1 : -1;
  const w = o.b - o.a;
  const len = o.wall_b - o.wall_a;
  const at = Math.max(0, Math.min(Math.max(0, len - w), Math.round((o.a - o.wall_a + ds * dir) / 0.01) * 0.01));
  return r3(o.rev ? len - w - at : at);
}
