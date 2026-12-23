/**
 * Batch 2 (23 Des): bidang roster berkeping yang menempel di dinding ruangan, Dinding Tambahan, parapet, atau pagar dinding.
 * Ukurannya selalu keping utuh; posisinya diukur dari awal dinding (s) & kaki dinding (z). Tersimpan di ruangan
 * (RabRoom.rosters) atau di pagarnya (RabFreeWall.rosters), jadi ikut saat ruangan disalin, dicerminkan, atau dihapus.
 */
import type { RabRoom, RabRosterMotif, RabRosterPanel, RabSiteModel } from '@/types/rab';
import { distToSeg, linePoint, sideFromTo, type Pt } from './rabGeom';
import { extraWallSegs } from './rabExtraWall';
import { fenceElev } from './rabFence';
import { finishEdges, finishSpan, parapetMatOf } from './rabFinishing';
import { floorBases, floorWallH } from './rabElevation';
import { floorKey, layoutSite, placeOpenings, roomPolyOf, type PlacedOpening, type Prim } from './rabPlan';
import { parapetRingH } from './rabParapetFrame';
import { unitCount } from './rabRooms';

export const ROSTER_MOTIFS: RabRosterMotif[] = ['LIPAT', 'KOTAK', 'BULAT', 'MIRING'];
export const ROSTER_LABEL: Record<RabRosterMotif, string> = { LIPAT: 'Lipat', KOTAK: 'Kotak polos', BULAT: 'Lubang bulat', MIRING: 'Garis miring' };
/** Ukuran keping bawaan (m): lebar, tinggi, tebal. */
export const ROSTER_W = 0.2;
export const ROSTER_T = 0.1;
export const ROSTER_COLOR = '#f1f0ec';
/** Cadangan pecah. */
export const ROSTER_SPARE = 0.05;
const PIECE = { w: [0.05, 1], h: [0.05, 1], t: [0.03, 0.3] } as const;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const clampPiece = (k: keyof typeof PIECE, v: number) => r3(clamp(v, PIECE[k][0], PIECE[k][1]));

export interface RosterHole {
  a: number;
  b: number;
  z0: number;
  z1: number;
  /** Bidang roster lain (kosong = pintu/jendela). */
  id?: string;
}
export interface RosterHost {
  key: string;
  floor: number;
  roomId?: string;
  wallId?: string;
  /** Kunci dinding di dalam pemiliknya (RabRosterPanel.on). */
  on: string;
  name: string;
  A: Pt;
  B: Pt;
  L: number;
  u: Pt;
  n: Pt;
  /** Tinggi pasangan yang boleh berlubang (di bawah ring balok). */
  H: number;
  /** Kaki dinding dari dasar lantai (m), dan selisihnya di ujung B (pagar miring). */
  dz: number;
  rise: number;
  holes: RosterHole[];
}
export interface RosterItem {
  id: string;
  p: RabRosterPanel;
  host: RosterHost;
  s0: number;
  s1: number;
  z0: number;
  z1: number;
  w: number;
  h: number;
  t: number;
  motif: RabRosterMotif;
}

type OpZ = (o: PlacedOpening, wallH: number) => [number, number] | null;
const cache = new WeakMap<RabSiteModel, Map<number, RosterHost[]>>();

const mk = (floor: number, on: string, name: string, A: Pt, B: Pt, H: number, o: Partial<RosterHost>): RosterHost => {
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  const u: Pt = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
  return { key: `${o.roomId ?? o.wallId}:${on}`, floor, on, name, A, B, L, u, n: [-u[1], u[0]], H, dz: 0, rise: 0, holes: [], ...o };
};

/** Semua dinding satu lantai yang bisa diberi roster. `opZ` = rentang tegak pintu & jendela (dari rab3d). */
export function rosterHosts(site: RabSiteModel, floor: number, opZ: OpZ): RosterHost[] {
  let m = cache.get(site);
  if (!m) cache.set(site, (m = new Map()));
  const hit = m.get(floor);
  if (hit) return hit;
  const pos = layoutSite(site);
  const out: RosterHost[] = [];
  const H = floorWallH(site, floor);
  const ops = placeOpenings(site, pos);
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc || floorKey(r) !== floor || r.view_hidden) continue;
    const poly = roomPolyOf(r, rc);
    r.sides.forEach((k, i) => {
      if (k === 'TERBUKA') return;
      const [a, b] = sideFromTo(poly.length, i);
      if (poly[a] && poly[b]) out.push(mk(floor, `S:${i}`, r.name, poly[a], poly[b], H, { roomId: r.id }));
    });
    for (const g of extraWallSegs(r, poly)) out.push(mk(floor, `X:${g.w.id}:${g.i}`, `${r.name} · dinding tambahan`, g.A, g.B, g.par && g.w.mat !== 'BETON' ? g.h - parapetRingH(g.h) : g.h, { roomId: r.id }));
  }
  for (const e of finishEdges(site, floor, pos, true)) {
    if (e.fin?.kind !== 'PARAPET' || e.room.view_hidden) continue;
    const { P, Q, len } = finishSpan(e, e.fin);
    const h = Number(e.fin.h_custom ?? e.fin.h) || 1;
    if (len > 0.05) out.push(mk(floor, `E:${e.ref.src}:${e.ref.vid ?? ''}:${e.ref.idx}`, `${e.room.name} · parapet`, P, Q, parapetMatOf(e.fin) === 'BETON' ? h : h - parapetRingH(h), { roomId: e.room.id, dz: Number(e.room.peil) || 0 }));
  }
  const bases = floorBases(site);
  for (const w of site.walls || []) {
    if ((w.floor ?? 1) !== floor || w.kind !== 'PAGAR_DINDING' || !Number.isFinite(w.x) || !Number.isFinite(w.y) || !(Number(w.length) > 0.05)) continue;
    const A: Pt = [Number(w.x), Number(w.y)];
    const ev = fenceElev(site, w, pos, bases);
    out.push(mk(floor, 'F', w.name || 'Pagar dinding', A, w.dir === 'V' ? [A[0], A[1] + Number(w.length)] : [A[0] + Number(w.length), A[1]], Number(w.height) || 1.8, { wallId: w.id, dz: ev.a, rise: ev.b - ev.a }));
  }
  for (const h of out) {
    if (!h.on.startsWith('S:')) continue;
    for (const o of ops) {
      const at = (s: number) => linePoint(o.o, o.c, s, o.ang);
      const [p, q] = [local(h, at(o.a)), local(h, at(o.b))];
      if (Math.abs(p[1]) > 0.15 || Math.abs(q[1]) > 0.15) continue;
      const [a, b] = [Math.min(p[0], q[0]), Math.max(p[0], q[0])];
      const z = b > 0 && a < h.L && site.rooms.some((r) => r.id === o.room_id && floorKey(r) === floor) ? opZ(o, H) : null;
      if (z) h.holes.push({ a, b, z0: z[0], z1: z[1] });
    }
  }
  const its = itemsOf(site, out);
  for (const h of out)
    for (const it of its) {
      const [p, q] = [local(h, worldOf(it.host, it.s0)), local(h, worldOf(it.host, it.s1))];
      if (Math.abs(p[1]) > 0.1 || Math.abs(q[1]) > 0.1 || Math.max(p[0], q[0]) < 0 || Math.min(p[0], q[0]) > h.L) continue;
      h.holes.push({ a: Math.min(p[0], q[0]), b: Math.max(p[0], q[0]), z0: it.z0, z1: it.z1, id: it.id });
    }
  m.set(floor, out);
  return out;
}

/** Titik denah → [m sepanjang dinding, m dari as dinding]. */
export const local = (h: Pick<RosterHost, 'A' | 'u' | 'n'>, p: Pt): Pt => {
  const d = [p[0] - h.A[0], p[1] - h.A[1]];
  return [d[0] * h.u[0] + d[1] * h.u[1], d[0] * h.n[0] + d[1] * h.n[1]];
};
export const worldOf = (h: Pick<RosterHost, 'A' | 'u' | 'n'>, s: number, o = 0): Pt => [h.A[0] + h.u[0] * s + h.n[0] * o, h.A[1] + h.u[1] * s + h.n[1] * o];

const panelsOf = (site: RabSiteModel, h: RosterHost) => (h.wallId ? site.walls.find((w) => w.id === h.wallId)?.rosters : site.rooms.find((r) => r.id === h.roomId)?.rosters)?.filter((p) => p.on === h.on) ?? [];

export const pieceOf = (p: Pick<RabRosterPanel, 'w' | 'h' | 't' | 'motif'>) => ({ w: p.w ?? ROSTER_W, h: p.h ?? p.w ?? ROSTER_W, t: p.t ?? ROSTER_T, motif: p.motif ?? ('LIPAT' as RabRosterMotif) });

export const itemOf = (host: RosterHost, p: RabRosterPanel): RosterItem => {
  const k = pieceOf(p);
  return { id: p.id, p, host, s0: p.s, s1: r3(p.s + p.nx * k.w), z0: p.z, z1: r3(p.z + p.nz * k.h), ...k };
};
const itemsOf = (site: RabSiteModel, hosts: RosterHost[]) => hosts.flatMap((h) => panelsOf(site, h).map((p) => itemOf(h, p)));

/** Bidang roster di satu lantai, termasuk yang sudah tidak muat (lihat rosterError; tidak digambar di 3D). */
export const rosterItems = (site: RabSiteModel, floor: number, opZ: OpZ): RosterItem[] => itemsOf(site, rosterHosts(site, floor, opZ));

/** Alasan bidang ini tidak bisa di posisinya; kosong = boleh. */
export function rosterError(it: RosterItem): string {
  const E = 0.002;
  if (it.p.nx < 1 || it.p.nz < 1) return 'Minimal satu keping.';
  if (it.s0 < -E || it.s1 > it.host.L + E) return 'Roster keluar dari ujung dinding.';
  if (it.z0 < -E || it.z1 > it.host.H + E) return 'Roster lebih tinggi dari dindingnya.';
  const hit = it.host.holes.find((o) => o.id !== it.id && o.a < it.s1 - E && o.b > it.s0 + E && o.z0 < it.z1 - E && o.z1 > it.z0 + E);
  return hit ? (hit.id ? 'Bertabrakan dengan roster lain.' : 'Bertabrakan dengan pintu atau jendela.') : '';
}

/** Batas geser yang ditempel: ujung & tengah dinding, tepi bukaan dan roster lain. */
function snapS(it: RosterItem, s: number, free?: boolean): number {
  const W = it.s1 - it.s0;
  const cand = [0, it.host.L - W, (it.host.L - W) / 2, ...it.host.holes.filter((o) => o.id !== it.id).flatMap((o) => [o.a - W, o.b, o.a])];
  const near = free ? undefined : cand.filter((c) => Math.abs(c - s) < 0.06).sort((a, b) => Math.abs(a - s) - Math.abs(b - s))[0];
  return r3(clamp(near ?? (free ? s : Math.round(s * 20) / 20), 0, Math.max(0, it.host.L - W)));
}
function snapZ(it: RosterItem, z: number, free?: boolean): number {
  const T = it.z1 - it.z0;
  const cand = [0, it.host.H - T, (it.host.H - T) / 2, ...it.host.holes.filter((o) => o.id !== it.id).flatMap((o) => [o.z0, o.z1 - T, o.z1])];
  const near = free ? undefined : cand.filter((c) => Math.abs(c - z) < 0.06).sort((a, b) => Math.abs(a - z) - Math.abs(b - z))[0];
  return r3(clamp(near ?? (free ? z : Math.round(z * 20) / 20), 0, Math.max(0, it.host.H - T)));
}
/** Geser seluruh bidang (kosong = sumbu itu tetap). */
export const moveRoster = (it: RosterItem, s: number | null, z: number | null, free?: boolean): RabRosterPanel => ({ ...it.p, ...(s != null ? { s: snapS(it, s, free) } : {}), ...(z != null ? { z: snapZ(it, z, free) } : {}) });

export type RosterEdge = 'L' | 'R' | 'B' | 'T';
/** Tarik satu tepi: melompat per keping, tepi seberangnya diam. */
export function sizeRoster(it: RosterItem, edge: RosterEdge, d: number): RabRosterPanel {
  const [horiz, low] = [edge === 'L' || edge === 'R', edge === 'L' || edge === 'B'];
  const [step, n0, a, b, max] = horiz ? [it.w, it.p.nx, it.s0, it.s1, it.host.L] : [it.h, it.p.nz, it.z0, it.z1, it.host.H];
  const room = Math.floor((low ? b : max - a) / step + 0.01);
  const n = clamp(n0 + Math.round((low ? -d : d) / step), 1, Math.max(1, room));
  const at = low ? r3(b - n * step) : a;
  return horiz ? { ...it.p, nx: n, s: at } : { ...it.p, nz: n, z: at };
}

/** Dinding terdekat dari satu titik denah. */
export function nearestHost(hosts: RosterHost[], x: number, y: number, tol = 0.6): RosterHost | null {
  let best: { h: RosterHost; d: number } | null = null;
  for (const h of hosts) {
    const d = distToSeg([x, y], h.A, h.B);
    if (d <= tol && (!best || d < best.d - 1e-6)) best = { h, d };
  }
  return best?.h ?? null;
}

/** Bidang baru di sekitar titik s: 5 × 3 keping, mengecil sampai muat di celah yang ada. null = tidak ada tempat. */
export function newRoster(h: RosterHost, s: number, style: Partial<RabRosterPanel>, id: string): RabRosterPanel | null {
  const k = pieceOf(style);
  const zs = (nz: number) => {
    const T = nz * k.h;
    // Dinding rendah: di tengah tingginya; dinding penuh: atasnya 2,10 m seperti jendela.
    return [r3(h.H > 2.3 ? 2.1 - T : Math.round(((h.H - T) / 2) * 20) / 20), 0, r3(h.H - T)].filter((z) => z >= 0);
  };
  for (const nx of [5, 4, 3, 2, 1])
    for (const nz of [3, 2, 1])
      for (const z of zs(nz)) {
        const base = { ...style, id, on: h.on, s: 0, z, nx, nz } as RabRosterPanel;
        const it = itemOf(h, base);
        const p = { ...base, s: snapS(it, s - (nx * k.w) / 2) };
        if (!rosterError(itemOf(h, p))) return p;
      }
  return null;
}

/** Simpan bidang ke dinding `h` (pindah dinding bila sebelumnya di tempat lain); p null = hapus. */
export function saveRoster(site: RabSiteModel, id: string, h: RosterHost | null, p: RabRosterPanel | null): RabSiteModel {
  const next = <T extends { id: string; rosters?: RabRosterPanel[] }>(o: T, mine: boolean): T => {
    const at = o.rosters?.findIndex((x) => x.id === id) ?? -1;
    if (at < 0 && !mine) return o;
    const list = [...(o.rosters || [])];
    if (mine && p) at < 0 ? list.push(clean(p)) : (list[at] = clean(p));
    else if (at >= 0) list.splice(at, 1);
    const { rosters: _, ...rest } = o;
    return (list.length ? { ...rest, rosters: list } : rest) as T;
  };
  return { ...site, rooms: site.rooms.map((r) => next(r, !!h && r.id === h.roomId)), walls: site.walls.map((w) => next(w, !!h && w.id === h.wallId)) };
}
const clean = (p: RabRosterPanel) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) as unknown as RabRosterPanel;

/**
 * Nomor sisi berubah (dots ruangan ditambah/dihapus, cermin). `to` menerima sisi lama & titik tengah bidang (m dari awal
 * sisi), dan memberi sisi baru: flip = panjang sisi bila arahnya terbalik, shift = geseran awal sisi (m).
 */
export function mapRosters(list: RabRoom['rosters'], to: (side: number, mid: number) => { side: number; flip?: number; shift?: number }): { rosters?: RabRosterPanel[] } {
  if (!list) return {};
  return {
    rosters: list.map((p) => {
      const m = /^(S:|E:SIDE::)(\d+)$/.exec(p.on);
      if (!m) return p;
      const W = p.nx * pieceOf(p).w;
      const t = to(Number(m[2]), p.s + W / 2);
      return { ...p, on: `${m[1]}${t.side}`, s: r3(Math.max(0, t.flip != null ? t.flip - p.s - W : p.s + (t.shift ?? 0))) };
    }),
  };
}

// ---------------------------------------------------------------- denah

/** Pembagian keping di dalam tebal dinding, layer PAGAR. */
export function rosterPrims(items: RosterItem[], wallT: number): Prim[] {
  const out: Prim[] = [];
  for (const it of items) {
    const h = it.host;
    const t = Math.max(0.04, Math.min(it.t, wallT)) / 2;
    const ln = (a: Pt, b: Pt): Prim => ({ k: 'L', layer: 'PAGAR', x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]) });
    for (let i = 0; i <= it.p.nx; i++) out.push(ln(worldOf(h, it.s0 + i * it.w, -t), worldOf(h, it.s0 + i * it.w, t)));
    out.push(ln(worldOf(h, it.s0, t), worldOf(h, it.s1, t)), ln(worldOf(h, it.s0, -t), worldOf(h, it.s1, -t)));
  }
  return out;
}

// ---------------------------------------------------------------- bentuk 3D

export type V3 = [number, number, number];
/** Segitiga satu bidang roster (muka luar searah normal), titik [sepanjang dinding, tebal, tinggi] dari sudut kiri bawah. */
export function rosterTris(nx: number, nz: number, w: number, h: number, t: number, motif: RabRosterMotif): V3[] {
  const out: V3[] = [];
  const quad = (a: V3, b: V3, c: V3, d: V3) => out.push(a, b, c, a, c, d);
  /** Badan cembung 8 titik (0–3 bawah, 4–7 atas); arah muka diluruskan dari titik tengahnya. */
  const hex = (P: V3[]) => {
    const c = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k], 0) / 8);
    for (const [i, j, k, l] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) {
      const [a, b, d] = [P[i], P[j], P[l]];
      const [u, v] = [[0, 1, 2].map((q) => b[q] - a[q]), [0, 1, 2].map((q) => (P[k][q] + d[q]) / 2 - a[q])];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const s = n[0] * (a[0] - c[0]) + n[1] * (a[1] - c[1]) + n[2] * (a[2] - c[2]);
      s >= 0 ? quad(P[i], P[j], P[k], P[l]) : quad(P[l], P[k], P[j], P[i]);
    }
  };
  const box = (a: number, b: number, c: number, d: number, th = t) => {
    const y = th / 2;
    hex([[a, -y, c], [b, -y, c], [b, y, c], [a, y, c], [a, -y, d], [b, -y, d], [b, y, d], [a, y, d]]);
  };
  const [W, T] = [nx * w, nz * h];
  const R = Math.min(w, h) * (motif === 'LIPAT' ? 0.09 : 0.075);
  // Rangka: tiang menerus, palang di antara tiang.
  for (let i = 0; i <= nx; i++) box(Math.max(0, i * w - R), Math.min(W, i * w + R), 0, T);
  for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) box(Math.max(0, i * w + R), (i + 1) * w - R, Math.max(0, j * h - R), Math.min(T, j * h + R));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const [a, b, c, d] = [i * w + R, (i + 1) * w - R, j * h + R, (j + 1) * h - R];
      const [cw, ch] = [b - a, d - c];
      if (motif === 'LIPAT') {
        // Bidang miring dari tepi keping menuju celah berbentuk Z di tengah tebalnya; arah Z berselang-seling.
        const up = (i + j) % 2 ? 1 : -1;
        const Z: [number, number][] = ([[0, -0.09], [0.4, -0.09], [0.62, 0.11], [1, 0.11]] as [number, number][]).map(([x, z]) => [a + cw * x, c + ch * (0.5 + z * up)]);
        const [gap, e] = [ch * 0.045, t * 0.07];
        for (let k = 0; k < 3; k++) {
          const [p, q] = [Z[k], Z[k + 1]];
          const ridge = (g: number): V3[] => [[p[0], -e, p[1] + g], [q[0], -e, q[1] + g], [q[0], e, q[1] + g], [p[0], e, p[1] + g]];
          const edge = (z: number): V3[] => [[p[0], -t * 0.47, z], [q[0], -t * 0.47, z], [q[0], t * 0.47, z], [p[0], t * 0.47, z]];
          hex([...edge(c), ...ridge(-gap)]);
          hex([...ridge(gap), ...edge(d)]);
        }
      } else if (motif === 'BULAT') {
        const [mx, mz, r, N, y] = [(a + b) / 2, (c + d) / 2, Math.min(cw, ch) * 0.42, 16, t * 0.45];
        const pt = (k: number) => {
          const g = ((k + 0.5) * 2 * Math.PI) / N;
          const [x, z] = [Math.cos(g), Math.sin(g)];
          const f = 1 / Math.max(Math.abs(x) / (cw / 2), Math.abs(z) / (ch / 2));
          return { i: [mx + x * r, mz + z * r], o: [mx + x * f, mz + z * f], q: Math.floor((g + Math.PI / 4) / (Math.PI / 2)) % 4 };
        };
        const corner = [[b, d], [a, d], [a, c], [b, c]];
        for (let k = 0; k < N; k++) {
          const [p, q] = [pt(k), pt(k + 1)];
          for (const sd of [-1, 1]) {
            const v = (g: number[]): V3 => [g[0], y * sd, g[1]];
            const face = (...g: number[][]) => (sd < 0 ? quad(v(g[0]), v(g[1]), v(g[2]), v(g[3])) : quad(v(g[3]), v(g[2]), v(g[1]), v(g[0])));
            face(p.i, p.o, q.o, q.i);
            if (p.q !== q.q) {
              const m = corner[p.q];
              const tri: V3[] = [v(p.o), v(m), v(q.o)];
              out.push(...(sd < 0 ? tri : tri.reverse()));
            }
          }
          quad([p.i[0], -y, p.i[1]], [q.i[0], -y, q.i[1]], [q.i[0], y, q.i[1]], [p.i[0], y, p.i[1]]);
        }
      } else if (motif === 'MIRING') {
        // Tiga bilah menyerong; arahnya berselang-seling antar keping.
        const [f, e] = [(i + j) % 2 === 1, Math.min(cw, ch) * 0.055];
        for (const o of [-0.5, 0, 0.5]) {
          const [x0, x1] = [Math.max(0, o), Math.min(1, 1 + o)];
          const at = (x: number): [number, number] => [a + cw * (f ? 1 - x : x), c + ch * (x - o)];
          const [p, q] = [at(x0), at(x1)];
          const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          const [mx, mz] = [(-(q[1] - p[1]) / l) * e, ((q[0] - p[0]) / l) * e];
          const ring = (g: [number, number], y: number): V3[] => [[g[0] - mx, -y, g[1] - mz], [g[0] + mx, -y, g[1] + mz], [g[0] + mx, y, g[1] + mz], [g[0] - mx, y, g[1] - mz]];
          hex([...ring(p, t * 0.42), ...ring(q, t * 0.42)]);
        }
      }
    }
  return out;
}

/** Segitiga dunia satu bidang (dasar lantai z). `rows` = hanya sekian baris terbawah (mode Dinding Rendah). */
export function rosterMesh(it: RosterItem, z: number, rows = it.p.nz): V3[] {
  const { host: h } = it;
  const foot = z + h.dz + (h.rise * (it.s0 + it.s1)) / 2 / h.L + it.z0;
  return rosterTris(it.p.nx, rows, it.w, it.h, it.t, it.motif).map(([s, o, v]) => [...worldOf(h, it.s0 + s, o), foot + v] as V3);
}

// ---------------------------------------------------------------- hitungan

const area = (p: RabRosterPanel) => p.nx * p.nz * pieceOf(p).w * pieceOf(p).h;
/** Luas lubang roster di dinding ruangan & Dinding Tambahan (bata, bukan beton) untuk pengurang pasangan. */
export const rosterWallArea = (r: Pick<RabRoom, 'rosters' | 'extra_walls'>) => (r.rosters || []).reduce((a, p) => a + (p.on.startsWith('S:') || (p.on.startsWith('X:') && r.extra_walls?.find((w) => w.id === p.on.split(':')[1])?.mat !== 'BETON') ? area(p) : 0), 0);
export const rosterFenceArea = (w: { rosters?: RabRosterPanel[] }) => (w.rosters || []).reduce((a, p) => a + area(p), 0);

export interface RosterRow {
  name: string;
  m2: number;
  pcs: number;
  /** Luas yang dicat (hanya bidang berwarna). */
  paint: number;
  size: string;
  parts: string[];
}
const c = (m: number) => (Math.round(m * 1000) / 10).toLocaleString('id-ID');
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
/** Satu baris per motif & ukuran keping, semua lantai & jumlah unit. */
export function rosterRows(site: RabSiteModel): RosterRow[] {
  const map = new Map<string, RosterRow>();
  const ids = new Set(site.rooms.map((r) => r.id));
  const put = (owner: string, n: number, list?: RabRosterPanel[]) => {
    for (const p of list || []) {
      const k = pieceOf(p);
      const size = `${c(k.w)} × ${c(k.h)} × ${c(k.t)} cm`;
      const name = `Pasang roster ${ROSTER_LABEL[k.motif].toLowerCase()} ${size}`;
      const row = map.get(name) ?? { name, m2: 0, pcs: 0, paint: 0, size: `Roster ${ROSTER_LABEL[k.motif].toLowerCase()} ${size}`, parts: [] };
      row.m2 += area(p) * n;
      row.pcs += p.nx * p.nz * n;
      if (p.color) row.paint += 2 * area(p) * n;
      row.parts.push(`${owner} ${p.nx} × ${p.nz} keping${n !== 1 ? ` × ${n} unit` : ''} (${f2(area(p) * n)} m²)`);
      map.set(name, row);
    }
  };
  for (const r of [...site.rooms, ...(site.calc_area_rooms || []).filter((x) => !ids.has(x.id))]) put(r.name, unitCount(site.unit_types, r.unit_type_id), r.rosters);
  for (const w of site.walls || []) put(w.name || 'Pagar', unitCount(site.unit_types, w.unit_type_id), w.rosters);
  return [...map.values()];
}
/** Keping yang dibeli untuk sekian m² (cadangan 5%). */
export const rosterBuy = (row: RosterRow, m2 = row.m2) => Math.ceil((row.m2 > 0 ? (row.pcs * m2) / row.m2 : 0) * (1 + ROSTER_SPARE) - 1e-9);
