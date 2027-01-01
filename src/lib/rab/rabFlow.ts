/**
 * Arah aliran listrik & air untuk Mode MEP 3D. Garisnya memakai jalur kabel dan pipa yang sudah dihitung (rabCablePath,
 * PipeNet.paths) dan talang yang digambar di 3D, bukan gambar terpisah. Murni data: tanpa React & three.
 *
 * `s` = jarak di sepanjang aliran (m). Jalur bercabang diukur dari sumbernya, jalur yang berkumpul diukur mundur dari
 * pembuangannya, jadi potongan yang berjalan selalu menyambung di setiap pertigaan.
 */
import type { RabPlumbPipe, RabSiteModel } from '@/types/rab';
import { cablesOf, type Cable } from './rabCable';
import { cablePaths, cableSel, pathLines3 } from './rabCablePath';
import { mcbLead } from './rab3dElec';
import { allElec, lampsOfKey, panelMcbs, twoWayOf } from './rabElec';
import { floorBases } from './rabElevation';
import { allLamps } from './rabLamp';
import { ledLamps } from './rabLed';
import { pathsAt } from './rabPipeDrag';
import { pipeNetOf, type NetPath } from './rabPipeNet';
import { INCH_MM, wallOd } from './rabPlumbing';

type P3 = [number, number, number];
/** Kabel utama · kabel lampu · kabel stopkontak & AC · air bersih · air kotor · air hujan. */
export type FlowKind = 'UTAMA' | 'LAMPU' | 'STOP' | 'BERSIH' | 'KOTOR' | 'HUJAN';
/** Pilihan jaringan yang bergerak. */
export type FlowPick = 'ALL' | 'LISTRIK' | 'LAMPU' | 'BERSIH' | 'KOTOR' | 'HUJAN';
export const FLOW_PICKS: [FlowPick, string, FlowKind[]][] = [
  ['ALL', 'Semua', ['UTAMA', 'LAMPU', 'STOP', 'BERSIH', 'KOTOR', 'HUJAN']],
  ['LISTRIK', 'Listrik', ['UTAMA', 'LAMPU', 'STOP']],
  ['LAMPU', 'Lampu', ['LAMPU']],
  ['BERSIH', 'Air bersih', ['BERSIH']],
  ['KOTOR', 'Air kotor', ['KOTOR']],
  ['HUJAN', 'Air hujan', ['HUJAN']],
];

/** Warna garis yang berjalan: listrik kuning, air bersih biru muda, WC & air kotor coklat, air hujan hijau. `core` = tengah garis, `edge` = tepinya. */
export type FlowTone = 'LISTRIK' | 'BERSIH' | 'KOTOR' | 'HUJAN';
export const FLOW_TONE: Record<FlowTone, { core: string; edge: string }> = {
  LISTRIK: { core: '#ffde1f', edge: '#b85c00' },
  BERSIH: { core: '#7ddcff', edge: '#0284c7' },
  KOTOR: { core: '#b5713a', edge: '#4a2208' },
  HUJAN: { core: '#4ade80', edge: '#166534' },
};
export const toneOf = (k: FlowKind): FlowTone => (k === 'BERSIH' || k === 'KOTOR' || k === 'HUJAN' ? k : 'LISTRIK');

export interface FlowSeg {
  kind: FlowKind;
  /** Mengalir dari a ke b. */
  a: P3;
  b: P3;
  s0: number;
  s1: number;
  /** Jari-jari pipa / kabel (m). */
  r: number;
}
/** Satu jalur searah aliran; `end` = jaraknya diukur mundur dari ujung akhirnya, `start` = jarak di titik pertamanya. */
interface Route {
  kind: FlowKind;
  pts: P3[];
  end?: boolean;
  start?: number;
  r?: number;
  /** Kabel yang dilewati jalur ini. */
  cable?: string;
}
export interface Tube3 {
  a: P3;
  b: P3;
  r: number;
}
/** Yang dibutuhkan dari model 3D: denah yang dipakai menggambar kabel, dan talang. */
export interface FlowSource {
  site: RabSiteModel;
  cableSite: RabSiteModel;
  gutters: Tube3[];
}

const CABLE_R = 0.011;
const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mm = (p: P3) => p.map((v) => Math.round(v * 200)).join();
/** Bagian garis a–b tempat p berada (0..1), atau null bila p tidak di garis itu. */
function along(a: P3, b: P3, p: P3, tol = 0.004): number | null {
  const L = dist(a, b);
  if (L < 1e-6) return null;
  const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]) + (p[2] - a[2]) * (b[2] - a[2])) / (L * L);
  return t < -0.001 || t > 1.001 || dist(lerp(a, b, t), p) > tol ? null : t;
}

const lenOf = (q: Route) => q.pts.reduce((t, p, i) => t + (i ? dist(p, q.pts[i - 1]) : 0), 0);
/** Jalur-jalur dijadikan ruas; bagian yang dilewati beberapa jalur hanya dibuat sekali. */
function segsOf(routes: Route[]): FlowSeg[] {
  const raw = new Map<string, FlowSeg>();
  for (const q of routes) {
    let s = q.start ?? (q.end ? -lenOf(q) : 0);
    for (let i = 1; i < q.pts.length; i++) {
      const [a, b] = [q.pts[i - 1], q.pts[i]];
      const d = dist(a, b);
      if (d < 1e-4) continue;
      const k = `${q.kind}|${[mm(a), mm(b)].sort().join('|')}`;
      if (!raw.has(k)) raw.set(k, { kind: q.kind, a, b, s0: s, s1: s + d, r: q.r ?? 0 });
      s += d;
    }
  }
  // Pertigaan di tengah ruas jalur lain: ruas itu dipotong di sana supaya bagian yang sama bisa dikenali.
  const ends = new Map<FlowKind, Map<string, P3>>();
  for (const g of raw.values()) {
    const m = ends.get(g.kind) ?? ends.set(g.kind, new Map()).get(g.kind)!;
    m.set(mm(g.a), g.a).set(mm(g.b), g.b);
  }
  const out = new Map<string, FlowSeg>();
  for (const g of raw.values()) {
    const L = dist(g.a, g.b);
    const cut = [0, 1];
    if (L > 0.02) for (const p of ends.get(g.kind)!.values()) {
      const t = along(g.a, g.b, p);
      if (t != null && t * L > 0.008 && (1 - t) * L > 0.008) cut.push(t);
    }
    cut.sort((x, y) => x - y);
    for (let i = 1; i < cut.length; i++) {
      if ((cut[i] - cut[i - 1]) * L < 1e-4) continue;
      const [a, b] = [lerp(g.a, g.b, cut[i - 1]), lerp(g.a, g.b, cut[i])];
      const k = `${g.kind}|${[mm(a), mm(b)].sort().join('|')}`;
      if (!out.has(k)) out.set(k, { ...g, a, b, s0: g.s0 + (g.s1 - g.s0) * cut[i - 1], s1: g.s0 + (g.s1 - g.s0) * cut[i] });
    }
  }
  return [...out.values()];
}

// ---------------------------------------------------------------- listrik

const kindOf = (c: Cable): FlowKind => (c.kind === 'SUMBER' || c.kind === 'LANTAI' ? 'UTAMA' : c.kind === 'STOPKONTAK' || c.kind === 'AC' ? 'STOP' : 'LAMPU');
type CPath = ReturnType<typeof cablePaths>[number];
function cableRoute(c: Cable, p: CPath): Route {
  const l = pathLines3(c, p);
  return { kind: kindOf(c), pts: l.length ? [l[0][0], ...l.map((q) => q[1])] : [], r: CABLE_R, cable: c.id };
}

/** Kabel yang memasok ujung kabel ini, berurutan sampai meteran. */
export function feedOf(site: RabSiteModel, c: Cable): { c: Cable; to: string }[] {
  const all = cablesOf(site);
  const out: { c: Cable; to: string }[] = [];
  const seen = new Set<string>([c.id]);
  for (let cur: Cable | undefined = c; cur; ) {
    const at: Cable = cur;
    let up: Cable | undefined;
    let to = '';
    if (at.sw) {
      to = at.sw;
      // Saklar tukar: tombol ini dipasok saklar pasangannya, tombol lain di saklar yang sama langsung dari MCB.
      const d = site.rooms.flatMap((r) => r.elec || []).find((x) => x.id === at.sw);
      const m = d && at.kind === 'TOMBOL' ? twoWayOf(site, d, at.btn ?? 0) : null;
      up = (m && all.find((x) => x.kind === 'TUKAR' && x.sw === m.d.id && x.btn === m.i)) || all.find((x) => x.kind === 'LAMPU' && x.ends.includes(to));
    } else if (at.kind !== 'SUMBER') {
      up = all.find((x) => x.kind === 'LANTAI' && x.ends.includes(at.panel ?? ''));
      if (up) to = at.panel!;
      else {
        up = all.find((x) => x.kind === 'SUMBER' && x.panel === at.panel);
        to = up?.ends[0] ?? '';
      }
    }
    if (!up || seen.has(up.id)) break;
    seen.add(up.id);
    out.push({ c: up, to });
    cur = up;
  }
  return out;
}
const feedRoutes = (site: RabSiteModel, c: Cable): Route[] => feedOf(site, c).flatMap((f) => cablePaths(site, f.c).filter((p) => p.id === f.to).map((p) => cableRoute(f.c, p)));

// ---------------------------------------------------------------- air

const pipeRoute = (p: NetPath): Route => ({ kind: p.kind, pts: p.pts, end: p.kind !== 'BERSIH' });
const bare = (id: string) => id.replace(/:(in|out)$/, '');
const endsOf = (p: NetPath) => p.id.split('>').map(bare) as [string, string];
/** Jalur pipa ini ditambah pemasoknya (pompa, tandon) untuk air bersih, atau lanjutannya (septictank, resapan) untuk buangan. */
function chain(all: NetPath[], start: NetPath[]): NetPath[] {
  const out = new Set(start);
  const q = [...start];
  while (q.length) {
    const p = q.pop()!;
    const [from, to] = endsOf(p);
    for (const o of all) {
      if (out.has(o) || o.kind !== p.kind) continue;
      const [a, b] = endsOf(o);
      if (p.kind === 'BERSIH' ? b === from : a === to && !/pipa angin/i.test(o.to)) {
        out.add(o);
        q.push(o);
      }
    }
  }
  return [...out];
}

/** Pipa yang digambar manual: arahnya ditebak dari turunnya pipa, lalu dari titik sumber / pembuangan di ujungnya. */
function manualRoutes(site: RabSiteModel): Route[] {
  const pipes = site.plumbing?.pipes || [];
  if (!pipes.length) return [];
  const bases = floorBases(site);
  const SRC = ['SUMUR_BOR', 'POMPA_TARIK', 'POMPA_DORONG', 'GROUND_TANK', 'METERAN_AIR'];
  const OUT = ['SEPTIC', 'RESAPAN', 'KONTROL', 'BUANG_HUJAN', 'BUANG_GOT'];
  const near = (p: P3, kinds: string[]) => (site.plumbing?.points || []).some((q) => kinds.includes(q.kind) && Math.hypot(q.x - p[0], q.y - p[1]) < 1);
  return pipes.flatMap((pp: RabPlumbPipe): Route[] => {
    const z0 = bases.get(pp.floor ?? 1) ?? 0;
    let pts = (pp.pts || []).map((p, i): P3 => [p[0], p[1], z0 + (Number(pp.z?.[i]) || 0) / 100]);
    if (pp.vert && pts[0]) pts = [pts[0], [pts[0][0], pts[0][1], pts[0][2] + (Number(pp.vert.h) > 0 ? Number(pp.vert.h) : 1) * (pp.vert.dir === 'TURUN' ? -1 : 1)]];
    if (pts.length < 2) return [];
    const [a, b] = [pts[0], pts[pts.length - 1]];
    const kind: FlowKind = pp.kind === 'BERSIH' || pp.kind === 'HUJAN' ? pp.kind : 'KOTOR';
    const back = kind === 'BERSIH' ? near(b, SRC) && !near(a, SRC) : Math.abs(a[2] - b[2]) > 0.01 ? b[2] > a[2] : near(a, OUT) && !near(b, OUT);
    return [{ kind, pts: back ? pts.reverse() : pts, end: kind !== 'BERSIH', r: ((pp.inch ? INCH_MM[pp.inch] : 0) || Number(pp.dia) || 20) / 2000 }];
  });
}

/** Talang datar mengalir ke pipa tegak terdekat; tepi yang punya pipa di kedua ujungnya terbagi dua di tengah. */
function gutterRoutes(tubes: Tube3[]): Route[] {
  const flat = tubes.filter((t) => Math.abs(t.a[2] - t.b[2]) < 0.005);
  const down = tubes.filter((t) => Math.abs(t.a[2] - t.b[2]) >= 0.005);
  // Pipa tegak: potongan miring di bawah tritisan disambung ke potongan tegaknya.
  const next = (t: Tube3) => down.find((o) => o !== t && dist(o.a, t.b) < 0.02);
  const heads = down.filter((t) => !down.some((o) => o !== t && dist(o.b, t.a) < 0.02));
  const pipes = heads.map((h): Route => {
    const pts = [h.a, h.b];
    for (let t = next(h); t && pts.length < 9; t = next(t)) pts.push(t.b);
    return { kind: 'HUJAN', pts, r: h.r };
  });
  const near = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3 && Math.abs(a[2] - b[2]) < 0.2;
  const nodes: { p: P3; d: number }[] = [];
  const at = (p: P3) => nodes.find((n) => near(n.p, p)) ?? nodes[nodes.push({ p, d: heads.some((h) => near(h.a, p)) ? 0 : Infinity }) - 1];
  const edges = flat.map((t) => ({ t, A: at(t.a), B: at(t.b), L: dist(t.a, t.b) }));
  for (let i = 0; i < nodes.length; i++) for (const e of edges) {
    e.A.d = Math.min(e.A.d, e.B.d + e.L);
    e.B.d = Math.min(e.B.d, e.A.d + e.L);
  }
  const out: Route[] = [];
  for (const e of edges) {
    if (!(e.A.d < Infinity)) continue;
    // Puncak aliran: titik yang sama jauhnya ke dua pipa.
    const x = Math.max(0, Math.min(e.L, (e.L + e.B.d - e.A.d) / 2));
    const m = lerp(e.t.a, e.t.b, x / (e.L || 1));
    // Jaraknya dihitung sampai pipa tegaknya, jadi potongannya menyambung di sudut.
    if (x > 0.01) out.push({ kind: 'HUJAN', pts: [m, e.t.a], start: -x - e.A.d, r: e.t.r });
    if (e.L - x > 0.01) out.push({ kind: 'HUJAN', pts: [m, e.t.b], start: x - e.L - e.B.d, r: e.t.r });
  }
  return [...out, ...pipes];
}

// ---------------------------------------------------------------- semua & satu jalur

/** Jari-jari pipa di tengah ruas ini menurut jaringan pipanya. */
function pipeR(site: RabSiteModel, g: FlowSeg): number {
  const m = lerp(g.a, g.b, 0.5);
  const s = pipeNetOf(site).segs.find((x) => x.kind === g.kind && along(x.a, x.b, m, 0.02) != null);
  return s ? wallOd(s.inch) / 2 : 0.02;
}
const sized = (site: RabSiteModel, l: FlowSeg[]) => l.map((g) => (g.r ? g : { ...g, r: pipeR(site, g) }));

/** Garis di dalam kotak MCB lebih tipis & potongannya lebih rapat, karena jalurnya hanya beberapa sentimeter. */
const BOX_R = 0.0016;
const BOX_K = 4;
/** Panjang satu potongan garis (m); jalur di dalam kotak berakhir tepat di kelipatannya supaya menyambung ke kabelnya. */
export const FLOW_GAP = 0.8;
/** Arus di dalam tiap Rumah MCB: kabel sumber → MCB sumber → sisir penghubung → MCB pembagi → kabelnya. */
function panelSegs(site: RabSiteModel, still: ReadonlySet<string>): FlowSeg[] {
  const kinds = new Map(cablesOf(site).map((c) => [c.id, kindOf(c)]));
  return allElec(site).filter((p) => p.d.kind === 'PANEL').flatMap((p) => {
    const mcbs = panelMcbs(site, p.d, p.floor);
    const src = mcbs.findIndex((m) => m.role === 'SUMBER');
    const on = mcbs.map((m, i) => ({ m, i, kind: kinds.get(m.id) })).filter((x) => x.m.role !== 'SUMBER' && x.kind && !still.has(x.m.id));
    if (src < 0 || !on.length || still.has(mcbs[src].id)) return [];
    const out: FlowSeg[] = [];
    /** Satu jalur; `end` = jarak di ujungnya dibulatkan ke kelipatan potongan. */
    const run = (kind: FlowKind, pts: P3[], s0: number, end = false) => {
      const L = pts.reduce((t, q, i) => t + (i ? dist(q, pts[i - 1]) : 0), 0);
      const k = end ? (Math.ceil((s0 + L * BOX_K) / FLOW_GAP) * FLOW_GAP - s0) / L : BOX_K;
      let s = s0;
      pts.slice(1).forEach((b, i) => {
        const d = dist(pts[i], b) * k;
        out.push({ kind, a: pts[i], b, s0: s, s1: s + d, r: BOX_R });
        s += d;
      });
      return s;
    };
    const lead = (i: number) => mcbLead(p, i, mcbs.length);
    const s0 = run('UTAMA', lead(src), 0);
    const root = lead(src).at(-1)!;
    for (const way of [on.filter((x) => x.i < src).reverse(), on.filter((x) => x.i > src)]) {
      let [at, s] = [root, s0];
      for (const x of way) {
        const up = lead(x.i).reverse();
        s = run('UTAMA', [at, up[0]], s);
        at = up[0];
        run(x.kind!, up, s, true);
      }
    }
    return out;
  });
}

const NONE: ReadonlySet<string> = new Set();
const pipes = new WeakMap<FlowSource, FlowSeg[]>();
/** Semua aliran di rumah ini; `still` = kabel yang tidak dialiri arus karena MCB atau meterannya dimatikan. */
export function flowsOf(src: FlowSource, still: ReadonlySet<string> = NONE): FlowSeg[] {
  const { site, cableSite } = src;
  const wires = segsOf(cablesOf(cableSite).filter((c) => !still.has(c.id)).flatMap((c) => cablePaths(cableSite, c).map((p) => cableRoute(c, p))));
  let wet = pipes.get(src);
  if (!wet) pipes.set(src, (wet = [...sized(site, segsOf([...pipeNetOf(site).paths.map(pipeRoute), ...manualRoutes(site)])), ...segsOf(gutterRoutes(src.gutters))]));
  return [...wires, ...panelSegs(cableSite, still), ...wet];
}

export interface FlowTrace {
  title: string;
  /** Panjang jalur dari awal ke ujungnya (m); null bila lebih dari satu tujuan. */
  len: number | null;
  segs: FlowSeg[];
  /** Listrik di jalur ini sedang mati. */
  off?: boolean;
}
/** Jalur satu benda yang diklik di 3D, dari sumbernya sampai benda itu atau sampai pembuangannya. */
export function traceFlow(src: FlowSource, key: string, still: ReadonlySet<string> = NONE): FlowTrace | null {
  const { site, cableSite } = src;
  const [, type, id] = /^(\w+):(.*)$/.exec(key) ?? [];
  if (type === 'lamp' || type === 'elec' || type === 'cab') {
    const hits: { c: Cable; p: CPath }[] = [];
    if (type === 'cab') {
      const q = cableSel(cableSite, id);
      if (q) for (const p of cablePaths(cableSite, q.c, q.seg)) hits.push({ c: q.c, p });
    } else {
      const lamps = type === 'lamp' ? new Set([id, ...lampsOfKey([...allLamps(cableSite), ...ledLamps(cableSite)], id).map((l) => l.key)]) : new Set([id]);
      const all = cablesOf(cableSite);
      const into = all.filter((c) => c.kind !== 'SUMBER' && c.ends.some((e) => lamps.has(e)));
      for (const c of into) for (const p of cablePaths(cableSite, c)) if (lamps.has(p.id)) hits.push({ c, p });
      // Meteran & Rumah MCB: semua yang dipasoknya langsung.
      if (type === 'elec') for (const c of all) if ((c.kind === 'SUMBER' && (c.ends.includes(id) || c.panel === id)) || (!c.sw && c.kind !== 'SUMBER' && c.panel === id) || c.sw === id) for (const p of cablePaths(cableSite, c)) hits.push({ c, p });
    }
    if (!hits.length) return null;
    const own = hits.map((h) => cableRoute(h.c, h.p));
    const up = [...new Map(hits.map((h) => [h.c.id, h.c])).values()].flatMap((c) => feedRoutes(cableSite, c));
    const one = hits.length === 1;
    const dev = type === 'elec' ? allElec(cableSite).find((p) => p.d.id === id) : undefined;
    const name = dev ? `${{ PANEL: 'Rumah MCB', METER: 'Meteran listrik', SAKLAR: 'Saklar', STOPKONTAK: 'Stopkontak' }[dev.d.kind] ?? 'Alat listrik'} · ${dev.room.name}` : one || type === 'lamp' ? hits[0].p.to : hits[0].c.label;
    const runs = hits.filter((h) => !still.has(h.c.id));
    const live = (l: Route[]) => l.filter((q) => !still.has(q.cable!));
    // Alat yang mati tidak dialiri, jadi pemasoknya juga tidak ditunjukkan berjalan ke sana.
    const feeds = runs.length === hits.length ? up : [...new Set(runs.map((h) => h.c))].flatMap((c) => feedRoutes(cableSite, c));
    return { title: name, len: one ? [...own, ...up].reduce((s, q) => s + lenOf(q), 0) : null, segs: segsOf([...live(own), ...live(feeds)]), ...(runs.length ? {} : { off: true }) };
  }
  if (type === 'net' || type === 'fix' || type === 'tank') {
    const net = pipeNetOf(site);
    const dev = type === 'net' ? null : id.replace(/^[FP]\|/, '');
    const start = dev ? net.paths.filter((p) => endsOf(p).includes(dev)) : pathsAt(net, id);
    if (!start.length) return null;
    const all = chain(net.paths, start);
    const p = start[0];
    const one = start.length === 1;
    const title = dev ? (endsOf(p)[0] === dev ? p.from : p.to) : one ? `${p.from} → ${p.to}` : p.kind === 'BERSIH' ? `Dari ${p.from}, ${start.length} tujuan` : `Ke ${p.to}, ${start.length} asal`;
    return { title, len: one ? p.len : null, segs: sized(site, segsOf(all.map(pipeRoute))) };
  }
  return null;
}
