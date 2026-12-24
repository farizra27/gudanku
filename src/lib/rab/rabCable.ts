/**
 * Update 22 Des: jalur kabel otomatis. Revisi 22 Des #2: kabel mendatar menempel di muka dinding tepat di bawah balok, atau
 * di sisi balok (tengah tingginya) bila di bawah balok tidak ada dinding — lihat rabCableGraph.ts. Hanya jalur dinding → lampu
 * yang melintas bebas di atas plafon. Warna kabel = warna MCB-nya; kabel saklar → lampu lebih muda, bertingkat per tombol.
 */
import type { RabSiteModel } from '@/types/rab';
import { floorKey, layoutSite, placeOpenings, roomPolyOf, type Prim, type Rect } from './rabPlan';
import { floorBases, floorWallH } from './rabElevation';
import { ceilingClear } from './rabFloorFinish';
import { CableGraph, laneZ, LANES, type Hop } from './rabCableGraph';
import { AMP_COLOR } from './rab3dElec';
import { pointInPoly, type Pt } from './rabGeom';
import { allLamps, lampMountZ, lampZAt, topianLampKey, type PlacedLamp } from './rabLamp';
import { ledLamps } from './rabLed';
import { topianGeom } from './rabTopian';
import { openingZ } from './rab3d';
import { headHeight } from './rabOpeningSize';
import { allElec, gangOf, lampsOfKey, btnName, mainPanel, MCB_META, mcbLoads, mcbTitle, panelMcbs, twoWayOf, unitOf, type PlacedElec } from './rabElec';
import { floorName } from './rabFloors';
import { unitCount } from './rabRooms';

type P3 = [number, number, number];
export type CableKind = 'SUMBER' | 'LANTAI' | 'AC' | 'STOPKONTAK' | 'LAMPU' | 'TOMBOL' | 'TUKAR';

export interface CableSeg {
  floor: number;
  a: P3;
  b: P3;
  /** Geseran gambar denah di ujung a & b (jalur sejajar di dinding yang sama tidak bertumpuk). */
  o?: [number, number, number, number];
}
export interface Cable {
  id: string;
  kind: CableKind;
  color: string;
  label: string;
  /** Rumah MCB & MCB asal, atau saklar & nomor tombol. */
  panel?: string;
  mcb?: string;
  sw?: string;
  btn?: number;
  /** Alat & lampu di ujung kabel. */
  ends: string[];
  segs: CableSeg[];
  len: number;
  /** Letak ujung kabel di alat asal & di tiap alat/lampu tujuan (`id` = salah satu `ends`). */
  src: P3;
  tips: { id: string; at: P3 }[];
}

/** Warna kabel = warna tuas MCB asalnya. */
const toneOf = (k: Exclude<CableKind, 'TOMBOL' | 'TUKAR'>) => AMP_COLOR[MCB_META[k].amp];
/** Kabel tombol saklar 1–4: warna MCB lampu yang makin muda. */
const BTN_TONE = ['#e07a1f', '#f39c4a', '#fbbd80', '#fddcb8'];
/** Geseran antar-jalur sejajar masuk ke ruangan di denah, m (turunnya di 3D: laneZ). */
const LANE_2D = 0.03;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Pohon kabel siku dari `src` ke semua titik: tiap titik disambung ke bagian kabel terdekat (jarak siku). */
export function orthoTree(src: Pt, pts: Pt[], inside: (x: number, y: number) => boolean): [Pt, Pt][] {
  const segs: [Pt, Pt][] = [];
  const left = pts.map((p) => p);
  const near = (p: Pt): { q: Pt; d: number } => {
    let best = { q: src, d: Math.abs(p[0] - src[0]) + Math.abs(p[1] - src[1]) };
    for (const [a, b] of segs) {
      const q: Pt = [Math.max(Math.min(a[0], b[0]), Math.min(Math.max(a[0], b[0]), p[0])), Math.max(Math.min(a[1], b[1]), Math.min(Math.max(a[1], b[1]), p[1]))];
      const d = Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
      if (d < best.d - 1e-6) best = { q, d };
    }
    return best;
  };
  const outside = (a: Pt, b: Pt) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2));
    let c = 0;
    for (let i = 0; i <= n; i++) if (!inside(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) c++;
    return c;
  };
  while (left.length) {
    let bi = 0;
    let bn = near(left[0]);
    for (let i = 1; i < left.length; i++) {
      const n = near(left[i]);
      if (n.d < bn.d) [bi, bn] = [i, n];
    }
    const p = left.splice(bi, 1)[0];
    const q = bn.q;
    const e1: Pt = [p[0], q[1]];
    const e2: Pt = [q[0], p[1]];
    const s1 = outside(q, e1) + outside(e1, p);
    const s2 = outside(q, e2) + outside(e2, p);
    // Belokan yang tetap di dalam rumah didahulukan; bila sama, belok dulu ke arah yang lebih dekat ke titik lain.
    const pull = (e: Pt) => left.reduce((s, o) => s + Math.min(6, Math.abs(o[0] - e[0]) + Math.abs(o[1] - e[1])), 0);
    const e = s1 !== s2 ? (s1 < s2 ? e1 : e2) : pull(e1) <= pull(e2) ? e1 : e2;
    for (const [a, b] of [[q, e], [e, p]] as [Pt, Pt][]) if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.001) segs.push([a, b]);
  }
  return segs;
}

interface Node {
  /** Titik di denah tempat kabel naik/turun, & lantainya. */
  p: Pt;
  f: number;
  /** Lampu ruangan: ruangannya (kabel melintas bebas dari dinding di atas plafon). */
  lampRoom?: string;
  /** Ujung kabel: elevasi alat; ext = titik akhir setelah turun (mis. lampu di tengah topian). */
  z: number;
  /** ½ tinggi alat: kabel berhenti di tepi atas/bawah alat, tidak menutupi mukanya. */
  h?: number;
  ext?: P3;
  /** Lampu di bawah tangga (tanpa ruang plafon). */
  under?: boolean;
}

const cache = new WeakMap<RabSiteModel, Cable[]>();

/** Semua kabel satu proyek (hasil disimpan per versi denah). */
export function cablesOf(site: RabSiteModel): Cable[] {
  const hit = cache.get(site);
  if (hit) return hit;
  const out = build(site);
  cache.set(site, out);
  return out;
}

function build(site: RabSiteModel): Cable[] {
  const pos = layoutSite(site);
  const devs = allElec(site, undefined, pos);
  if (!devs.length) return [];
  const bases = floorBases(site);
  const lamps = [...allLamps(site, undefined, pos), ...ledLamps(site)];
  const byId = new Map(devs.map((p) => [p.d.id, p]));
  const polys = new Map<number, Pt[][]>();
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (rc) polys.set(floorKey(r), [...(polys.get(floorKey(r)) || []), roomPolyOf(r, rc)]);
  }
  const inside = (f: number) => (x: number, y: number) => (polys.get(f) || []).some((q) => pointInPoly(q, x, y));
  const out: Cable[] = [];
  let lane = 0;

  /** Ujung kabel di alat: beberapa kabel berjajar 1,2 cm di belakang alat. */
  const slots = new Map<string, number>();
  const node = (p: PlacedElec, slot?: number): Node => {
    const k = slot ?? slots.get(p.d.id) ?? 0;
    if (slot == null) slots.set(p.d.id, k + 1);
    const o = ((k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.012);
    const lim = Math.max(-p.w / 2 + 0.01, Math.min(p.w / 2 - 0.01, o));
    return { p: [r3(p.x + p.u[0] * lim + p.n[0] * 0.006), r3(p.y + p.u[1] * lim + p.n[1] * 0.006)], f: p.floor, z: p.z, h: p.h / 2 };
  };
  /** Kabel di panel keluar tepat di atas MCB-nya. */
  const mcbNode = (p: PlacedElec, i: number, n: number): Node => {
    const o = (i - (n - 1) / 2) * 0.018;
    return { p: [r3(p.x + p.u[0] * o + p.n[0] * 0.006), r3(p.y + p.u[1] * o + p.n[1] * 0.006)], f: p.floor, z: p.z, h: p.h / 2 };
  };
  const ops = lamps.some((l) => l.op) ? placeOpenings(site, pos) : [];
  const lampNode = (l: PlacedLamp): Node => {
    const r = site.rooms.find((x) => x.id === l.roomId)!;
    if (l.op) {
      const o = ops.find((x) => topianLampKey(x) === l.op);
      const g = o && topianGeom(site, o, pos);
      const zz = o && openingZ(o, floorWallH(site, l.floor), headHeight(site));
      if (g && zz) {
        // Lewat dalam dinding di belakang topian, lalu di dalam pelatnya.
        const t = (l.x - g.o[0]) * g.u[0] + (l.y - g.o[1]) * g.u[1];
        const z = r3((bases.get(l.floor) ?? 0) + zz[1] + g.gap + g.t / 2);
        return { p: [r3(g.o[0] + g.u[0] * t - g.n[0] * 0.02), r3(g.o[1] + g.u[1] * t - g.n[1] * 0.02)], f: l.floor, z, ext: [l.x, l.y, z] };
      }
    }
    const at = { poly: roomPolyOf(r, pos.get(r.id)!), x: l.x, y: l.y };
    const z = l.z ?? lampZAt(site, r, bases, pos, at);
    return { p: [l.x, l.y], f: l.floor, lampRoom: l.roomId, z: r3(z), ...(l.z == null && z < lampMountZ(site, r, bases, at) - 0.005 ? { under: true } : {}) };
  };

  const graph = new CableGraph(site, pos, bases);
  const jobs: (() => void)[] = [];

  /** Tarik kabel dari `from` ke semua titik menyusuri dinding & balok; jalur sejajar bersusun ke bawah supaya tidak menumpuk. */
  const pull = (c: Omit<Cable, 'segs' | 'len' | 'src' | 'tips'>, from: Node, to: Node[]) => {
    if (!to.length) return;
    const k = lane++ % LANES;
    // Lampu satu ruangan = satu rangkaian: dinding → lampu terdekat → lampu berikutnya.
    const groups = [...to.reduce((m, n, i) => m.set(n.lampRoom ?? `#${i}`, [...(m.get(n.lampRoom ?? `#${i}`) || []), n]), new Map<string, Node[]>()).values()];
    const src = graph.terminal(from.p, from.f);
    const dst = groups.map((g) => g.map((n) => graph.terminal(n.p, n.f, n.lampRoom)));
    jobs.push(() => {
      const segs: CableSeg[] = [];
      const add = (f: number, a: P3, b: P3, o?: CableSeg['o']) => {
        if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.002) segs.push({ floor: f, a, b, ...(o && o.some((v) => Math.abs(v) > 1e-4) ? { o } : {}) });
      };
      const drop = (n: Node, z: number) => {
        if (n.ext) add(n.f, n.ext, [n.p[0], n.p[1], n.z]);
        add(n.f, [n.p[0], n.p[1], r3(n.z + Math.sign(z - n.z) * (n.h || 0))], [n.p[0], n.p[1], z]);
      };
      const walk = (hops: Hop[], runZ?: number) => {
        for (let i = 1; i < hops.length; i++) {
          const [A, B] = [hops[i - 1], hops[i]];
          // Titik di dalam jalur turun sesuai urutan kabel; ujung lampu memakai elevasi lintasan di atas plafon.
          const za = laneZ(A, k);
          const zb = laneZ(B, k);
          const o: CableSeg['o'] = [A.n[0] * k * LANE_2D, A.n[1] * k * LANE_2D, B.n[0] * k * LANE_2D, B.n[1] * k * LANE_2D];
          const f = Math.min(A.f, B.f);
          if (runZ != null && i === hops.length - 1) {
            add(f, [A.x, A.y, za], [A.x, A.y, runZ]);
            add(f, [A.x, A.y, runZ], [B.x, B.y, runZ], o);
            continue;
          }
          // Sambungan menyerong (menembus sudut dinding) dibuat siku.
          const m = A.m ?? B.m ?? [1, 0];
          const s = (B.x - A.x) * m[0] + (B.y - A.y) * m[1];
          // Di bawah tangga kabel turun dulu di dinding penuh, baru mendatar; tidak pernah melintasi tangga di elevasi atas.
          const zh = A.low || B.low ? Math.min(za, zb) : za;
          add(f, [A.x, A.y, za], [A.x, A.y, zh]);
          const C: P3 = [r3(A.x + m[0] * s), r3(A.y + m[1] * s), zh];
          if (Math.abs(s) > 0.003 && Math.hypot(B.x - C[0], B.y - C[1]) > 0.003) {
            const c: [number, number] = [m[0] ? o[2] * m[0] * m[0] + o[0] * m[1] * m[1] : o[0], m[1] ? o[3] * m[1] * m[1] + o[1] * m[0] * m[0] : o[1]];
            add(f, [A.x, A.y, zh], C, [o[0], o[1], c[0], c[1]]);
            add(f, C, [B.x, B.y, zh], [c[0], c[1], o[2], o[3]]);
          } else add(f, [A.x, A.y, zh], [B.x, B.y, zh], o);
          add(f, [B.x, B.y, zh], [B.x, B.y, zb]);
        }
      };
      drop(from, graph.zAt(src, k));
      const tree = [src];
      const left = groups.map((g, i) => ({ g, t: dst[i] }));
      while (left.length) {
        const r = graph.route(tree, left.flatMap((x) => x.t));
        if (!r) break;
        const gi = left.findIndex((x) => x.t.includes(r.end));
        const { g, t } = left.splice(gi, 1)[0];
        const first = g[t.indexOf(r.end)];
        if (!first.lampRoom) {
          walk(r.hops);
          drop(first, graph.zAt(r.end, k));
        } else {
          // Di atas plafon bila ada Ceiling Clearance; tanpa plafon menempel di bawah dak.
          const room = site.rooms.find((x) => x.id === first.lampRoom)!;
          const flat = ceilingClear(site, room) > 0.001 && !g.some((n) => n.under);
          const runZ = flat ? r3(Math.max(first.z + 0.013, graph.zAt(r.end, k))) : r3(Math.min(...g.map((n) => n.z)) - 0.015);
          walk(r.hops, runZ);
          const rest = g.filter((n) => n !== first);
          for (const [a, b] of orthoTree(first.p, rest.map((n) => n.p), inside(first.f))) add(first.f, [r3(a[0]), r3(a[1]), runZ], [r3(b[0]), r3(b[1]), runZ]);
          for (const n of g) drop(n, runZ);
        }
        // Titik lampu tidak dipakai sebagai lintasan ke dinding seberang.
        tree.push(...(first.lampRoom ? r.path.slice(0, -1) : r.path));
      }
      const tip = (n: Node): P3 => n.ext ?? [n.p[0], n.p[1], n.z];
      const tips = to.map((n, i) => ({ id: c.ends[i], at: tip(n) }));
      const prev = out.find((x) => x.id === c.id);
      const len = segs.reduce((t, g) => t + Math.hypot(g.a[0] - g.b[0], g.a[1] - g.b[1], g.a[2] - g.b[2]), 0);
      if (prev) {
        prev.segs.push(...segs);
        prev.tips.push(...tips);
        prev.len = r3(prev.len + len);
      } else out.push({ ...c, segs, len: r3(len), src: tip(from), tips });
    });
  };

  // Two-way (saklar tukar): fasa dari MCB masuk ke satu saklar, kabel 3 inti ke saklar pasangannya, lalu dari sana ke lampu.
  // Saklar yang lebih dekat ke lampunya menjadi sisi lampu.
  const btnLamps = (p: PlacedElec, b: number) => [...new Map((p.d.btn?.[b] || []).flatMap((k) => lampsOfKey(lamps, k)).map((l) => [l.key, l])).values()];
  const lampSide = new Map<string, boolean>();
  for (const s of devs.filter((p) => p.d.kind === 'SAKLAR'))
    for (let b = 0; b < gangOf(s.d); b++) {
      const m = twoWayOf(site, s.d, b);
      const q = m && byId.get(m.d.id);
      if (!m || !q || lampSide.has(`${s.d.id}:${b}`)) continue;
      const l = btnLamps(s, b)[0];
      const far = (p: PlacedElec) => (l ? Math.hypot(p.x - l.x, p.y - l.y) + Math.abs(p.floor - l.floor) * 20 : 0);
      const mine = l ? far(s) < far(q) : false;
      lampSide.set(`${s.d.id}:${b}`, mine);
      lampSide.set(`${m.d.id}:${m.i}`, !mine);
    }
  /** Saklar yang semua tombolnya sisi lampu tidak butuh kabel dari MCB. */
  const fed = (d: PlacedElec['d']) => d.kind !== 'SAKLAR' || Array.from({ length: gangOf(d) }).some((_, b) => !lampSide.get(`${d.id}:${b}`));

  const panels = devs.filter((p) => p.d.kind === 'PANEL').sort((a, b) => a.floor - b.floor);
  for (const p of panels) {
    const unit = unitOf(p.room);
    const mcbs = panelMcbs(site, p.d, p.floor);
    const loads = mcbLoads(site, { d: p.d, room: p.room, floor: p.floor });
    const isMain = mainPanel(site, unit)?.d.id === p.d.id;
    const at = (i: number) => mcbNode(p, i, mcbs.length);
    mcbs.forEach((m, i) => {
      const base = { id: m.id, panel: p.d.id, mcb: m.id };
      if (m.role === 'SUMBER') {
        // Satu sumber per Rumah MCB: dari meteran (panel terbawah). Panel lantai atas disuplai MCB "Lantai atas" panel utama.
        const meter = isMain && mcbs.findIndex((x) => x.role === 'SUMBER') === i ? (devs.find((d) => d.d.kind === 'METER' && unitOf(d.room) === unit) ?? devs.find((d) => d.d.kind === 'METER')) : undefined;
        if (meter) pull({ ...base, kind: 'SUMBER', color: toneOf('SUMBER'), label: `Meteran → Rumah MCB ${floorName(site, p.floor)}`, ends: [meter.d.id] }, at(i), [node(meter)]);
      } else if (m.role === 'LANTAI') {
        const up = panels.find((q) => q.floor === m.floor && unitOf(q.room) === unit && q.d.id !== p.d.id);
        if (!up) return;
        const um = panelMcbs(site, up.d, up.floor);
        pull({ ...base, kind: 'LANTAI', color: toneOf('LANTAI'), label: `Rumah MCB ${floorName(site, p.floor)} → ${floorName(site, up.floor)}`, ends: [up.d.id] }, at(i), [mcbNode(up, Math.max(0, um.findIndex((x) => x.role === 'SUMBER')), um.length)]);
      } else {
        const list = (loads.get(m.id) || []).filter((x) => fed(x.d)).flatMap((x) => byId.get(x.d.id) ?? []);
        pull({ ...base, kind: m.role, color: toneOf(m.role), label: `MCB ${mcbTitle(site, m)} (${floorName(site, p.floor)})`, ends: list.map((x) => x.d.id) }, at(i), list.map((x) => node(x)));
      }
    });
  }

  // Tombol saklar → lampunya, di ruangan & lantai mana pun.
  for (const s of devs.filter((p) => p.d.kind === 'SAKLAR')) {
    for (let b = 0; b < gangOf(s.d); b++) {
      const list = btnLamps(s, b);
      if (lampSide.get(`${s.d.id}:${b}`) === false) {
        const m = twoWayOf(site, s.d, b)!;
        const q = byId.get(m.d.id)!;
        if (list.length) pull({ id: `${s.d.id}:${b}:T`, kind: 'TUKAR', color: BTN_TONE[b], label: `Two-way: ${btnName({ ...s, i: b })} → ${btnName(m)}`, sw: s.d.id, btn: b, ends: [q.d.id] }, node(s), [node(q)]);
        continue;
      }
      pull({ id: `${s.d.id}:${b}`, kind: 'TOMBOL', color: BTN_TONE[b], label: `Saklar ${s.room.name} tombol ${b + 1}`, sw: s.d.id, btn: b, ends: list.map((l) => l.key) }, node(s), list.map(lampNode));
    }
  }
  graph.finish();
  jobs.forEach((j) => j());
  return out;
}

/** Kabel di denah satu lantai: garis sewarna MCB-nya dengan tepi gelap tipis supaya terbaca di kertas putih. `on` = kabel yang disorot. */
export function cablePrims(site: RabSiteModel, floor: number, on?: (c: Cable) => boolean): Prim[] {
  const out: Prim[] = [];
  const cs = cablesOf(site).filter((c) => !on || on(c));
  const flat = (c: Cable) => c.segs.filter((s) => s.floor === floor && Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) > 0.002);
  for (const [w, dark] of [[2.3, true], [1.65, false]] as const)
    for (const c of cs) for (const s of flat(c)) out.push({ k: 'L', layer: 'KABEL', x1: r3(s.a[0] + (s.o?.[0] ?? 0)), y1: r3(s.a[1] + (s.o?.[1] ?? 0)), x2: r3(s.b[0] + (s.o?.[2] ?? 0)), y2: r3(s.b[1] + (s.o?.[3] ?? 0)), w, c: dark ? '#334155' : c.color });
  // Kabel yang menembus lantai: tanda lingkaran di titik naik/turunnya.
  for (const c of cs)
    for (const s of c.segs) {
      const [lo, hi] = [Math.min(s.a[2], s.b[2]), Math.max(s.a[2], s.b[2])];
      if (hi - lo < 1 || Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) > 0.002) continue;
      if (c.kind === 'LANTAI' || c.kind === 'TOMBOL' || c.kind === 'TUKAR') {
        const crosses = [...floorBases(site)].some(([f, z]) => z > lo + 0.05 && z < hi - 0.05 && (f === floor || s.floor === floor));
        if (crosses) out.push({ k: 'A', layer: 'KABEL', cx: s.a[0], cy: s.a[1], r: 0.05, a0: 0, a1: 359.9 });
      }
    }
  return out;
}

/** Jenis kabel NYM (jumlah inti × penampang mm²). */
export type NymSize = '4x6' | '2x2.5' | '2x1.5' | '3x1.5' | '3x2.5';
export const NYM_SIZES: { size: NymSize; label: string; use: string }[] = [
  { size: '4x6', label: 'NYM 4 × 6 mm²', use: 'Meteran → Rumah MCB, dan antar Rumah MCB' },
  { size: '2x2.5', label: 'NYM 2 × 2,5 mm²', use: 'Rumah MCB → saklar' },
  { size: '2x1.5', label: 'NYM 2 × 1,5 mm²', use: 'Saklar → lampu' },
  { size: '3x1.5', label: 'NYM 3 × 1,5 mm²', use: 'Antar saklar two-way' },
  { size: '3x2.5', label: 'NYM 3 × 2,5 mm²', use: 'Rumah MCB → stopkontak listrik & AC' },
];
export const nymOf = (k: CableKind): NymSize => (k === 'SUMBER' || k === 'LANTAI' ? '4x6' : k === 'LAMPU' ? '2x2.5' : k === 'TOMBOL' ? '2x1.5' : k === 'TUKAR' ? '3x1.5' : '3x2.5');
export const nymLabel = (k: CableKind) => NYM_SIZES.find((x) => x.size === nymOf(k))!.label;

/** Diameter luar pipa conduit (mm) yang memuat satu kabel NYM jenis ini. */
export const conduitMm = (k: CableKind) => (nymOf(k) === '4x6' ? 25 : 20);

/** Total panjang jalur kabel per jenis (m), dikali jumlah unit ruangan asalnya. */
export function cableTotals(site: RabSiteModel): { total: number; rows: { size: NymSize; label: string; use: string; len: number }[] } {
  const mult = new Map<string, number>();
  for (const r of site.rooms) for (const d of r.elec || []) mult.set(d.id, unitCount(site.unit_types, r.unit_type_id));
  const m = new Map<NymSize, number>();
  for (const c of cablesOf(site)) m.set(nymOf(c.kind), (m.get(nymOf(c.kind)) || 0) + c.len * (mult.get(c.sw ?? c.panel ?? '') ?? 1));
  const rows = NYM_SIZES.flatMap((x) => {
    const len = Math.round((m.get(x.size) || 0) * 100) / 100;
    return len > 0 ? [{ ...x, len }] : [];
  });
  return { total: Math.round(rows.reduce((t, x) => t + x.len, 0) * 100) / 100, rows };
}
