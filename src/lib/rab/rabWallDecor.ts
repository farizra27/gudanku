/**
 * Batch 21: interior dinding — panel kisi kayu (alas + kisi tegak) dan rak dinding, keduanya bisa ber-LED.
 * Letaknya per sisi ruangan (dari muka dalam dinding); terputus di pintu & jendela. LED-nya ikut jaringan LED strip.
 */
import type { RabLedStrip, RabRoom, RabSiteModel, RabWallDecor } from '@/types/rab';
import type { Item3, P3 } from './rab3d';
import { drawWallT, floorKey, layoutSite, roomPolyOf, type Prim, type Rect } from './rabPlan';
import type { Pt } from './rabGeom';
import { type SideFrame } from './rabElec';
import { sideHoles } from './rabElecEdit';
import { ledSpan, type LedRun } from './rabLed';
import { plintRoom } from './rabPlint';
import { rabUid } from './rabStore';

export const DECOR_LABEL = { SLAT: 'Panel kisi kayu', SHELF: 'Rak dinding' } as const;
export const WOODS: [string, string][] = [
  ['Jati', '#a9713f'],
  ['Walnut', '#6b4a32'],
  ['Oak', '#c9a376'],
  ['Putih', '#efece6'],
  ['Hitam', '#2b2b2d'],
];
export const DECOR_COLOR = '#a9713f';
/** Kisi: lebar, sela, tebal total panel; alas multiplek 9 mm. Rak: dalam & tebal papan 18 mm. */
export const SLAT_W = 0.03;
export const SLAT_GAP = 0.02;
export const SLAT_DEPTH = 0.04;
export const SLAT_BACK = 0.009;
export const SHELF_DEPTH = 0.25;
export const SHELF_T = 0.018;
/** Panel kisi berdiri di atas plint. */
const PLINT_H = 0.1;
const SHEET = 1.22 * 2.44;
const SLAT_BAR = 2.9;

const num = (v: unknown, d = 0) => (v != null && Number.isFinite(Number(v)) ? Number(v) : d);
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(Math.max(a, b), v));

export const slatW = (d: RabWallDecor) => clamp(num(d.slat_w) || SLAT_W, 0.01, 0.3);
export const slatGap = (d: RabWallDecor) => clamp(d.slat_gap == null ? SLAT_GAP : num(d.slat_gap), 0, 0.5);
export const decorDepth = (d: RabWallDecor) => (d.kind === 'SLAT' ? clamp(num(d.depth) || SLAT_DEPTH, 0.015, 0.2) : clamp(num(d.depth) || SHELF_DEPTH, 0.05, 0.8));
export const shelfN = (d: RabWallDecor) => clamp(Math.round(num(d.n, 3)) || 3, 1, 12);
export const decorLedN = (d: RabWallDecor) => clamp(Math.round(num(d.led?.n, 2)) || 2, 1, 20);

/** Rentang [a, b] dikurangi bolongan. */
function minus(a: number, b: number, holes: [number, number][]): [number, number][] {
  let out: [number, number][] = b - a > 0.01 ? [[a, b]] : [];
  for (const [p, q] of holes) out = out.flatMap(([x, y]) => (q <= x || p >= y ? [[x, y] as [number, number]] : ([[x, p], [q, y]] as [number, number][]).filter(([u, v]) => v - u > 0.01)));
  return out;
}

export interface DecorSpan {
  f: SideFrame;
  /** Batas geser di dinding (muka ke muka) & tinggi plafon dari lantai. */
  s0: number;
  s1: number;
  H: number;
  /** Elevasi lantai ruangan. */
  z0: number;
  off: number;
  len: number;
  z: number;
  h: number;
}

/** Letak & ukuran yang berlaku (isian kosong = bawaan), selalu di dalam dinding. */
export function decorSpan(site: RabSiteModel, r: RabRoom, d: RabWallDecor, poly: Pt[]): DecorSpan | null {
  if (!r.sides[d.side] || r.sides[d.side] === 'TERBUKA') return null;
  const s = ledSpan(site, r, { id: d.id, place: 'WALL_H', side: d.side }, poly);
  if (!s) return null;
  const { f, s0, s1, H, z0 } = s;
  const full = s1 - s0;
  const slat = d.kind === 'SLAT';
  const len = clamp(num(d.len) || (slat ? full : Math.min(1.2, full)), 0.1, full);
  const off = clamp(num(d.off, slat ? s0 : (s0 + s1 - len) / 2), s0, s1 - len);
  const z = clamp(num(d.z, slat ? (plintRoom(r) ? PLINT_H : 0) : 1.2), 0, H - 0.1);
  const h = slat || shelfN(d) > 1 ? clamp(num(d.h) || (slat ? H : 0.8), 0.05, H - z) : SHELF_T;
  return { f, s0, s1, H, z0, off, len, z, h };
}

export interface PlacedDecor extends DecorSpan {
  d: RabWallDecor;
  room: RabRoom;
  floor: number;
  /** Jarak muka belakang benda dari as dinding (rak di depan panel kisi maju setebal panelnya). */
  base: number;
  depth: number;
  /** Rentang (o0, o1, z0, z1) dari awal sisi & lantai: alas panel, kisi, papan rak, tegakan rak. */
  back: [number, number, number, number][];
  slats: [number, number, number, number][];
  boards: [number, number, number, number][];
  posts: [number, number, number, number][];
  /** SLAT: luas panel bersih (m²). */
  area: number;
}

const cache = new WeakMap<RabSiteModel, PlacedDecor[]>();

export function decorsOf(site: RabSiteModel): PlacedDecor[] {
  const rooms = [...site.rooms, ...(site.calc_area_rooms || [])].filter((r) => r.wall_decor?.length);
  if (!rooms.length) return [];
  const hit = cache.get(site);
  if (hit) return hit;
  const pos = layoutSite(site);
  const t2 = drawWallT(site) / 2;
  const out = rooms.flatMap((room) => {
    const poly = roomPolyOf(room, pos.get(room.id) ?? { x: num(room.x), y: num(room.y), w: num(room.width) || 1, h: num(room.length) || 1 });
    const spans = room.wall_decor!.flatMap((d) => {
      const s = decorSpan(site, room, d, poly);
      return s ? [{ d, s }] : [];
    });
    return spans.map(({ d, s }): PlacedDecor => {
      const holes = sideHoles(site, room, d.side, pos);
      const { off, len, z, h } = s;
      const cols = [off, off + len, ...holes.flatMap((q) => [q.a, q.b])].filter((v) => v >= off && v <= off + len).sort((a, b) => a - b);
      const cut = (o0: number, o1: number): [number, number, number, number][] => minus(z, z + h, holes.filter((q) => q.a < o1 - 0.001 && q.b > o0 + 0.001).map((q) => [q.z0, q.z1])).map(([a, b]) => [o0, o1, a, b]);
      const p: PlacedDecor = { ...s, d, room, floor: floorKey(room), base: t2, depth: decorDepth(d), back: [], slats: [], boards: [], posts: [], area: 0 };
      if (d.kind === 'SLAT') {
        p.back = cols.slice(1).flatMap((c, i) => (c - cols[i] > 0.005 ? cut(cols[i], c) : []));
        p.area = p.back.reduce((t, q) => t + (q[1] - q[0]) * (q[3] - q[2]), 0);
        const [w, g] = [Math.min(slatW(d), len), slatGap(d)];
        const n = Math.max(1, Math.floor((len + g + 1e-6) / (w + g)));
        const a0 = off + (len - n * w - (n - 1) * g) / 2;
        p.slats = Array.from({ length: n }, (_, i) => a0 + i * (w + g)).flatMap((o) => cut(o, o + w));
        return p;
      }
      p.base += Math.max(0, ...spans.filter((x) => x.d.kind === 'SLAT' && x.d.side === d.side && x.s.off < off + len && x.s.off + x.s.len > off && x.s.z < z + h && x.s.z + x.s.h > z).map((x) => decorDepth(x.d)));
      const n = shelfN(d);
      p.boards = Array.from({ length: n }, (_, i) => z + (n > 1 ? ((h - SHELF_T) * i) / (n - 1) : 0)).flatMap((b) =>
        minus(off, off + len, holes.filter((q) => q.z0 < b + SHELF_T && q.z1 > b).map((q) => [q.a, q.b])).map(([o0, o1]): [number, number, number, number] => [o0, o1, b, b + SHELF_T]),
      );
      if (d.box && n > 1) p.posts = [off, off + len - SHELF_T].flatMap((o) => cut(o, o + SHELF_T));
      return p;
    });
  });
  cache.set(site, out);
  return out;
}

const at = (p: PlacedDecor, o: number, k: number): Pt => [r3(p.f.A[0] + p.f.d[0] * o + p.f.n[0] * k), r3(p.f.A[1] + p.f.d[1] * o + p.f.n[1] * k)];
const slab = (p: PlacedDecor, [o0, o1, z0, z1]: [number, number, number, number], k0: number, k1: number): Item3['solid'] => ({ type: 'prism', poly: [at(p, o0, k0), at(p, o1, k0), at(p, o1, k1), at(p, o0, k1)], z0: r3(p.z0 + z0), z1: r3(p.z0 + z1) });
/** Warna alas panel: sama, lebih gelap (sela kisi terbaca). */
const dark = (hex: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.45).toString(16).padStart(2, '0')).join('')}`;

export function decorItems(p: PlacedDecor): Item3[] {
  const color = p.d.color || DECOR_COLOR;
  const it = (solid: Item3['solid'], c = color): Item3 => ({ kind: 'FURN', floor: p.floor, roomId: p.room.id, mat: 'KAYU', color: c, solid });
  return [
    ...p.back.map((q) => it(slab(p, q, p.base, p.base + SLAT_BACK), dark(color))),
    ...p.slats.map((q) => it(slab(p, q, p.base + SLAT_BACK, p.base + p.depth))),
    ...[...p.boards, ...p.posts].map((q) => it(slab(p, q, p.base, p.base + p.depth))),
  ];
}

/** LED panel/rak sebagai LED strip biasa (untuk saklar, kabel, daya & Lighting universal). */
export const decorLeds = (r: RabRoom): RabLedStrip[] => (r.wall_decor || []).flatMap((d) => (d.led ? [{ ...d.led, id: d.id, place: d.kind === 'SLAT' ? ('WALL_V' as const) : ('WALL_H' as const), side: d.side }] : []));

/** SLAT: garis tegak rata muka kisi, di sela kisi terdekat. SHELF: di bawah tiap papan, menyapu dinding di bawahnya. */
export function decorLedRuns(p: PlacedDecor): LedRun[] {
  const n: P3 = [p.f.n[0], p.f.n[1], 0];
  const P = (o: number, k: number, z: number): P3 => {
    const q = at(p, o, k);
    return [q[0], q[1], r3(p.z0 + z)];
  };
  if (p.d.kind === 'SLAT') {
    const [w, g] = [slatW(p.d), slatGap(p.d)];
    const N = decorLedN(p.d);
    const gaps = p.slats.map((q) => q[1] + g / 2).filter((o) => o < p.off + p.len - w / 2);
    const lines = new Set(Array.from({ length: N }, (_, i) => p.off + (p.len * (i + 1)) / (N + 1)).map((o) => (gaps.length ? gaps.reduce((a, b) => (Math.abs(b - o) < Math.abs(a - o) ? b : a)) : o)));
    const k = p.base + p.depth + 0.004;
    return [...lines].flatMap((o) =>
      p.back
        .filter((q) => q[0] <= o && q[1] > o)
        .map((q): LedRun => ({
          a: P(o, k, q[2]),
          b: P(o, k, q[3]),
          n,
          wash: ([1, -1] as const).map((s) => ({ dir: [p.f.d[0] * s, p.f.d[1] * s, 0], off: [-n[0] * 0.002, -n[1] * 0.002, 0], w: clamp(s > 0 ? p.off + p.len - o : o - p.off, 0.02, 0.35) })),
        })),
    );
  }
  const K = 0.03;
  return p.boards.map((q): LedRun => {
    const below = p.boards.filter((b) => b[3] < q[2] && b[0] < q[1] && b[1] > q[0]).reduce((m, b) => Math.max(m, b[3]), 0);
    return { a: P(q[0] + 0.02, p.base + K, q[2] - 0.007), b: P(q[1] - 0.02, p.base + K, q[2] - 0.007), n, wash: [{ dir: [0, 0, -1], off: [-n[0] * (K - 0.003), -n[1] * (K - 0.003), 0.006], w: Math.min(0.4, Math.max(0.02, q[2] - below)) }] };
  });
}

/** Tebal panel kisi di titik dinding itu: alat listrik dipasang di muka panel, bukan tertutup di belakangnya. */
export function panelDepthAt(site: RabSiteModel, r: RabRoom, side: number, off: number, z: number, poly: Pt[]): number {
  return Math.max(
    0,
    ...(r.wall_decor || []).flatMap((d) => {
      if (d.kind !== 'SLAT' || d.side !== side) return [];
      const s = decorSpan(site, r, d, poly);
      return s && off >= s.off && off <= s.off + s.len && z >= s.z && z <= s.z + s.h ? [decorDepth(d)] : [];
    }),
  );
}

/** Denah: panel = garis muka + kisi; rak = garis papan (putus-putus, di atas bidang potong). */
export function decorPrims(site: RabSiteModel, floor: number): Prim[] {
  const out: Prim[] = [];
  const line = (a: Pt, b: Pt, w?: number) => out.push({ k: 'L', layer: 'FURNITUR', x1: a[0], y1: a[1], x2: b[0], y2: b[1], ...(w ? { w } : {}) });
  for (const p of decorsOf(site)) {
    if (p.floor !== floor) continue;
    const [k0, k1] = [p.base, p.base + p.depth];
    if (p.d.kind === 'SLAT') {
      const seen: [number, number][] = [];
      for (const [a, b] of p.back) if (!seen.some((q) => q[0] === a)) seen.push([a, b]);
      for (const [a, b] of seen) {
        line(at(p, a, k1), at(p, b, k1), 1.2);
        line(at(p, a, k0), at(p, a, k1));
        line(at(p, b, k0), at(p, b, k1));
        for (let o = a + 0.1; o < b - 0.02; o += 0.1) line(at(p, o, k0), at(p, o, k1));
      }
      continue;
    }
    const dash = (a: Pt, b: Pt) => {
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1));
      const q = (t: number): Pt => [r3(a[0] + (b[0] - a[0]) * t), r3(a[1] + (b[1] - a[1]) * t)];
      for (let i = 0; i < n; i++) line(q(i / n), q((i + 0.65) / n));
    };
    const [o0, o1] = [p.off, p.off + p.len];
    dash(at(p, o0, k0), at(p, o0, k1));
    dash(at(p, o0, k1), at(p, o1, k1));
    dash(at(p, o1, k1), at(p, o1, k0));
  }
  return out;
}

/** Jumlah untuk RAB & Kebutuhan Material. */
export function decorTotals(site: RabSiteModel) {
  const t = { panel: 0, slat: 0, shelf: 0, plank: 0, brackets: 0, whyPanel: '', whyShelf: '' };
  const [a, b]: [string[], string[]] = [[], []];
  const f = (v: number) => r2(v).toLocaleString('id-ID');
  for (const p of decorsOf(site)) {
    if (p.d.kind === 'SLAT') {
      t.panel += p.area;
      t.slat += p.slats.reduce((s, q) => s + q[3] - q[2], 0);
      if (p.area > 0) a.push(`${p.room.name} ${f(p.area)} m²`);
      continue;
    }
    const m = p.boards.reduce((s, q) => s + q[1] - q[0], 0);
    const posts = p.posts.reduce((s, q) => s + q[3] - q[2], 0);
    t.shelf += m + posts;
    t.plank += (m + posts) * p.depth;
    t.brackets += p.boards.reduce((s, q) => s + Math.max(2, Math.ceil((q[1] - q[0]) / 0.5)), 0);
    if (m > 0) b.push(`${p.room.name} ${f(m)} m papan${posts > 0 ? ` + ${f(posts)} m tegakan` : ''} (dalam ${f(p.depth * 100)} cm)`);
  }
  t.whyPanel = `luas panel dikurangi pintu & jendela (${a.join(' + ')}); kisi ${f(t.slat)} m'`;
  t.whyShelf = `panjang papan rak (${b.join(' + ')})`;
  return t;
}

/** Bahan: batang kisi @2,9 m, multiplek & HPL per lembar 1,22 × 2,44 m (sisa potongan 5–10%). */
export function decorNeeds(site: RabSiteModel): { name: string; unit: string; qty: number }[] {
  const t = decorTotals(site);
  return [
    { name: `Batang kisi kayu @${SLAT_BAR.toLocaleString('id-ID')} m`, unit: 'btg', qty: (t.slat * 1.05) / SLAT_BAR },
    { name: 'Multiplek 9 mm (alas panel kisi)', unit: 'lbr', qty: (t.panel * 1.05) / SHEET },
    { name: 'Multiplek 18 mm (papan rak)', unit: 'lbr', qty: (t.plank * 1.1) / SHEET },
    { name: 'HPL (dua muka papan rak)', unit: 'lbr', qty: (t.plank * 2 * 1.1) / SHEET },
    { name: 'Bracket rak tersembunyi', unit: 'bh', qty: t.brackets },
  ].filter((x) => x.qty > 0.001);
}
export const DECOR_NEED_ROWS = /^(Panel kisi kayu|Rak dinding)/;

const setRoom = (site: RabSiteModel, id: string, fn: (r: RabRoom) => RabRoom): RabSiteModel => ({ ...site, rooms: site.rooms.map((r) => (r.id === id ? fn(r) : r)) });

/** Benda baru di dinding terpanjang yang tidak berpintu/berjendela (kalau ada). */
export function addDecor(site: RabSiteModel, r: RabRoom, kind: RabWallDecor['kind'], pos: Map<string, Rect>): RabSiteModel {
  const rc = pos.get(r.id);
  if (!rc) return site;
  const poly = roomPolyOf(r, rc);
  const id = rabUid();
  const best = r.sides
    .flatMap((_, side) => {
      const s = decorSpan(site, r, { id, kind, side }, poly);
      return s ? [{ side, score: s.f.len - (sideHoles(site, r, side, pos).length ? 100 : 0) - (kind === 'SLAT' && r.wall_decor?.some((d) => d.kind === 'SLAT' && d.side === side) ? 50 : 0) }] : [];
    })
    .sort((a, b) => b.score - a.score)[0];
  if (!best) return site;
  // Rak pertama dipasang di panel kisi yang sudah ada, seperti foto acuan.
  const side = kind === 'SHELF' ? (r.wall_decor?.find((d) => d.kind === 'SLAT')?.side ?? best.side) : best.side;
  return setRoom(site, r.id, (x) => ({ ...x, wall_decor: [...(x.wall_decor || []), { id, kind, side, led: {}, ...(kind === 'SHELF' && x.wall_decor?.some((d) => d.kind === 'SLAT' && d.side === side) ? { color: WOODS[1][1] } : {}) }] }));
}

/** Ubah satu benda (null = hapus). */
export function patchDecor(site: RabSiteModel, roomId: string, id: string, p: Partial<RabWallDecor> | null): RabSiteModel {
  return setRoom(site, roomId, (r) => {
    const list = (r.wall_decor || []).flatMap((d) => {
      if (d.id !== id) return [d];
      if (!p) return [];
      const next = { ...d, ...p };
      (Object.keys(next) as (keyof RabWallDecor)[]).forEach((k) => next[k] === undefined && delete next[k]);
      return [next];
    });
    return { ...r, wall_decor: list.length ? list : undefined };
  });
}

/** Ubah LED sebuah panel/rak (null = tanpa LED). */
export function patchDecorLed(site: RabSiteModel, roomId: string, id: string, p: Partial<RabLedStrip> | null): RabSiteModel {
  const d = site.rooms.find((r) => r.id === roomId)?.wall_decor?.find((x) => x.id === id);
  if (!d) return site;
  if (!p) return patchDecor(site, roomId, id, { led: undefined });
  const led = { ...d.led };
  for (const k of ['rgb', 'watt', 'kelvin', 'kelvin_free', 'watt_free', 'n'] as const) if (k in p) Object.assign(led, { [k]: p[k] });
  (Object.keys(led) as (keyof typeof led)[]).forEach((k) => led[k] === undefined && delete led[k]);
  return patchDecor(site, roomId, id, { led });
}

/** Ditulis sebagai strip mendatar supaya aturan "tetap di dinding yang sama" & cermin LED dipakai juga di sini. */
export const decorAsLeds = (list: RabWallDecor[]): RabLedStrip[] => list.map((d) => ({ id: d.id, place: 'WALL_H', side: d.side, ...(d.off != null ? { off: d.off } : {}), ...(d.len != null || d.kind === 'SHELF' ? { len: d.len ?? 1.2 } : {}) }));
export const decorFromLeds = (list: RabWallDecor[], leds: RabLedStrip[]): RabWallDecor[] => list.map((d, i) => ({ ...d, side: leds[i].side ?? d.side, ...(leds[i].off != null ? { off: leds[i].off } : {}) }));
