/** Jalur satu kabel dari alat asal ke tiap tujuannya, untuk info & sorotan kabel yang diklik. */
import type { RabSiteModel } from '@/types/rab';
import { cablesOf, type Cable } from './rabCable';
import { allElec, deviceLabel, mcbTitle, panelMcbs } from './rabElec';
import { floorName } from './rabFloors';
import { allLamps, LAMP_META } from './rabLamp';
import { ledLamps } from './rabLed';

type P3 = [number, number, number];
/** Bagian ruas kabel yang dilewati jalur (t = 0 di ujung a, 1 di ujung b), searah jalur. */
export interface PathBit {
  seg: number;
  t0: number;
  t1: number;
}
export interface CablePath {
  id: string;
  from: string;
  to: string;
  len: number;
  /** Letak ujung awal & tujuan. */
  a: P3;
  b: P3;
  bits: PathBit[];
}

/** `cab:<id kabel>#<nomor ruas>` */
export const cableKey = (id: string, seg: number) => `${id}#${seg}`;
export function cableSel(site: RabSiteModel, key: string | null): { c: Cable; seg: number } | null {
  const m = key && /^(.*)#(\d+)$/.exec(key);
  const c = m && cablesOf(site).find((x) => x.id === m[1]);
  return c && c.segs[Number(m[2])] ? { c, seg: Number(m[2]) } : null;
}

const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Dua ujung kabel dianggap tersambung (m). */
const TOL = 0.006;

interface Net {
  pts: P3[];
  /** Tetangga: [titik, ruas]. */
  adj: { to: number; bit: PathBit; len: number }[][];
}
const nets = new WeakMap<Cable, Net>();
function netOf(c: Cable): Net {
  const hit = nets.get(c);
  if (hit) return hit;
  const pts: P3[] = [];
  const idx = (p: P3) => {
    const i = pts.findIndex((q) => dist(p, q) < TOL);
    return i >= 0 ? i : pts.push(p) - 1;
  };
  c.segs.forEach((s) => (idx(s.a), idx(s.b)));
  const adj: Net['adj'] = pts.map(() => []);
  c.segs.forEach((s, seg) => {
    const L = dist(s.a, s.b);
    // Ruas dipotong di setiap percabangan yang menempel di tengahnya.
    const on = pts.flatMap((p, i) => {
      const t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * (s.b[0] - s.a[0]) + (p[1] - s.a[1]) * (s.b[1] - s.a[1]) + (p[2] - s.a[2]) * (s.b[2] - s.a[2])) / (L * L)));
      return dist(lerp(s.a, s.b, t), p) < TOL ? [{ i, t }] : [];
    }).sort((x, y) => x.t - y.t);
    for (let k = 1; k < on.length; k++) {
      const [p, q] = [on[k - 1], on[k]];
      const len = (q.t - p.t) * L;
      adj[p.i].push({ to: q.i, bit: { seg, t0: p.t, t1: q.t }, len });
      adj[q.i].push({ to: p.i, bit: { seg, t0: q.t, t1: p.t }, len });
    }
  });
  const net = { pts, adj };
  nets.set(c, net);
  return net;
}

/** Titik kabel di sebuah alat: tepat di atas/bawahnya, paling dekat dengan tengah alat. */
function nodeAt(net: Net, p: P3): number {
  let best = -1;
  let bd = Infinity;
  net.pts.forEach((q, i) => {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]) * 20 + Math.abs(q[2] - p[2]);
    if (d < bd) [best, bd] = [i, d];
  });
  return best;
}

function endName(site: RabSiteModel, id: string): string {
  const roomName = (rid: string) => site.rooms.find((r) => r.id === rid)?.name ?? '';
  const dev = allElec(site).find((p) => p.d.id === id);
  if (dev) return `${deviceLabel(dev.d)} · ${dev.room.name}`;
  const lamps = [...allLamps(site), ...ledLamps(site)];
  const lamp = lamps.find((l) => l.key === id);
  if (!lamp) return 'Alat listrik';
  return `${'led' in lamp && lamp.led ? lamp.led : LAMP_META[lamp.type].label}${lamps.filter((l) => l.gid === lamp.gid && l.roomId === lamp.roomId).length > 1 ? ` ${lamp.i + 1}` : ''} · ${roomName(lamp.roomId)}`;
}
function startName(site: RabSiteModel, c: Cable): string {
  const dev = allElec(site).find((p) => p.d.id === (c.sw ?? c.panel));
  if (!dev) return c.label;
  if (c.sw) return `Saklar ${dev.room.name}, tombol ${(c.btn ?? 0) + 1}`;
  const m = panelMcbs(site, dev.d, dev.floor).find((x) => x.id === c.mcb);
  return `${m ? `MCB ${mcbTitle(site, m)} · ` : ''}Rumah MCB ${floorName(site, dev.floor)}`;
}

/** Semua jalur kabel ini dari ujung awal ke tiap tujuan; `seg` = hanya yang melewati ruas itu. */
export function cablePaths(site: RabSiteModel, c: Cable, seg?: number): CablePath[] {
  const net = netOf(c);
  if (!net.pts.length) return [];
  const s = nodeAt(net, c.src);
  const d = net.pts.map(() => Infinity);
  const via: ({ from: number; bit: PathBit } | null)[] = net.pts.map(() => null);
  const done = net.pts.map(() => false);
  d[s] = 0;
  for (;;) {
    let u = -1;
    d.forEach((v, i) => !done[i] && v < Infinity && (u < 0 || v < d[u]) && (u = i));
    if (u < 0) break;
    done[u] = true;
    for (const e of net.adj[u]) if (d[u] + e.len < d[e.to] - 1e-9) {
      d[e.to] = d[u] + e.len;
      via[e.to] = { from: u, bit: e.bit };
    }
  }
  const from = startName(site, c);
  const all = c.tips.flatMap((t): CablePath[] => {
    const e = nodeAt(net, t.at);
    if (!(d[e] < Infinity)) return [];
    const bits: PathBit[] = [];
    for (let u = e; via[u]; u = via[u]!.from) bits.unshift(via[u]!.bit);
    const p = { id: t.id, from, to: endName(site, t.id), len: d[e], a: net.pts[s], b: net.pts[e], bits };
    // Kabel sumber mengalir dari meteran ke Rumah MCB.
    return [c.kind === 'SUMBER' ? { ...p, from: p.to, to: from, a: p.b, b: p.a, bits: bits.map((q) => ({ seg: q.seg, t0: q.t1, t1: q.t0 })).reverse() } : p];
  });
  const hit = seg == null ? all : all.filter((p) => p.bits.some((b) => b.seg === seg));
  return hit.length ? hit : all;
}

/** Garis jalur di 3D. */
export const pathLines3 = (c: Cable, p: CablePath): [P3, P3][] => p.bits.map((b) => [lerp(c.segs[b.seg].a, c.segs[b.seg].b, b.t0), lerp(c.segs[b.seg].a, c.segs[b.seg].b, b.t1)]);

type Line2 = { x1: number; y1: number; x2: number; y2: number };
/** Ruas kabel di denah, memakai geseran yang sama dengan gambar kabelnya. */
export function segLine2(c: Cable, seg: number, t0 = 0, t1 = 1): Line2 {
  const s = c.segs[seg];
  const o = s.o ?? [0, 0, 0, 0];
  const at = (t: number) => [s.a[0] + o[0] + (s.b[0] + o[2] - s.a[0] - o[0]) * t, s.a[1] + o[1] + (s.b[1] + o[3] - s.a[1] - o[1]) * t];
  const [p, q] = [at(t0), at(t1)];
  return { x1: p[0], y1: p[1], x2: q[0], y2: q[1] };
}

/** Kabel di bawah titik denah, terdekat dulu; satu ruas tiap kabel. */
export function cablesAt(site: RabSiteModel, floor: number, x: number, y: number, tol = 0.07): string[] {
  return cablesOf(site)
    .flatMap((c) => {
      let best: { seg: number; d: number } | null = null;
      c.segs.forEach((s, seg) => {
        if (s.floor !== floor) return;
        const l = segLine2(c, seg);
        const [dx, dy] = [l.x2 - l.x1, l.y2 - l.y1];
        const t = Math.max(0, Math.min(1, ((x - l.x1) * dx + (y - l.y1) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(x - l.x1 - dx * t, y - l.y1 - dy * t);
        if (d <= tol && (!best || d < best.d - 1e-6)) best = { seg, d };
      });
      const b = best as { seg: number; d: number } | null;
      return b ? [{ key: cableKey(c.id, b.seg), d: b.d }] : [];
    })
    .sort((a, b) => a.d - b.d)
    .map((q) => q.key);
}
