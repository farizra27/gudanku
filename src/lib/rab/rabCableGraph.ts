/**
 * Revisi 22 Des #2: jaringan jalur kabel satu bangunan.
 *
 * - Muka dalam setiap dinding ruangan, tepat di bawah balok (puncak dinding).
 * - Sisi balok induk/anak/ring yang di bawahnya tidak ada dinding, di tengah tinggi balok.
 * - Tembusan tegak lurus lewat dinding ke ruangan sebelah, dan naik/turun antar-lantai di dinding yang segaris.
 *
 * 24 Des: kabel mendatar selalu di atas plafon, di dalam Ceiling Clearance (di bawah balok). Dinding ruangan di bawah tangga
 * tidak punya plafon: kabelnya turun di dinding yang penuh, lalu menyusuri dinding itu tepat di bawah badan tangga.
 *
 * Kabel dicari dengan jalur terpendek di jaringan ini, jadi tidak ada kabel mendatar yang melayang (kecuali ke lampu).
 */
import type { RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, floorsOf, roomPolyOf, frameLines, type Rect } from './rabPlan';
import { beamDimsAt, floorWallH } from './rabElevation';
import { roomOpenIntervals } from './rabRooms';
import { slabBeamSpans } from './rabStructure';
import { ceilingTopZ } from './rabCeiling';
import { levelDrop } from './rabCeilLevels';
import { ceilingClear } from './rabFloorFinish';
import { underStair, type UnderStair } from './rabUnderStair';
import { linePoint, pointInPoly, sideFromTo, type Pt } from './rabGeom';

/** Satu titik di jalur kabel; n = arah masuk ruangan (dipakai menggeser jalur sejajar di denah). */
export interface Hop {
  x: number;
  y: number;
  z: number;
  f: number;
  n: Pt;
  /** Jarak turun antar-jalur sejajar di sini (m). */
  gap?: number;
  /** Di dinding di bawah tangga: tidak boleh naik di titik ini. */
  low?: boolean;
  /** Arah tegak lurus dinding/baloknya (belokan kabel selalu siku terhadap arah ini). */
  m?: Pt;
}
interface Edge {
  a: Pt;
  b: Pt;
  f: number;
  z: number;
  n: Pt;
  len: number;
  beam: boolean;
  room?: string;
  gap: number;
  low?: boolean;
  ts: { t: number; id: number }[];
}

/** Jarak sumbu kabel dari muka dinding / balok (m). */
const GAP = 0.012;
/** Jarak terjauh dua jalur yang boleh disambung menembus dinding (m). */
const LINK = 0.33;
/** Jarak normal antar-jalur sejajar & jumlah jalurnya. */
export const LANE_Z = 0.026;
export const LANES = 6;
/** Jarak sumbu jalur teratas dari bawah balok, & jalur terbawah dari muka plafon (m). */
const TOP = GAP + 0.004;
const OVER = 0.013;
/** Beda tinggi puncak dinding di bawah tangga yang masih dilewati satu jalur mendatar (m). */
const STEP = 0.5;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const laneZ = (h: Hop, k: number) => r3(h.z - k * (h.gap ?? LANE_Z));

export class CableGraph {
  private nodes: Hop[] = [];
  private keys = new Map<string, number>();
  private adj: { to: number; w: number }[][] = [];
  private edges: Edge[] = [];
  private terms: { id: number; room?: string }[] = [];
  private polys: { id: string; f: number; pl: Pt[] }[] = [];

  constructor(site: RabSiteModel, pos: Map<string, Rect>, bases: Map<number, number>) {
    const t2 = drawWallT(site) / 2;
    const d = t2 + GAP;
    const under = new Map<number, UnderStair | null>(floorsOf(site).map((f) => [f, underStair(site, f, pos, bases)]));
    for (const r of site.rooms) {
      const rc = pos.get(r.id);
      if (!rc) continue;
      const f = floorKey(r);
      const pl = roomPolyOf(r, rc);
      this.polys.push({ id: r.id, f, pl });
      const N = pl.length;
      // Ruang di atas plafon (level plafon yang dinaikkan mempersempitnya); tanpa plafon: puncak dindingnya sendiri.
      const clear = r.area ? 0 : ceilingClear(site, r) + Math.min(0, ...(r.ceil_levels || []).map((l) => levelDrop(site, r, l)));
      const above = clear > TOP + OVER;
      const top = above ? ceilingTopZ(site, r, bases) : (bases.get(f) ?? 0) + Math.min(floorWallH(site, f), (Number(r.peil) || 0) + (Number(r.height) || 99));
      const gap = above ? Math.min(LANE_Z, (clear - TOP - OVER) / (LANES - 1)) : LANE_Z;
      const side = pl.map((_, i) => {
        const [ia, ib] = sideFromTo(N, i);
        const [A, B] = [pl[ia], pl[ib]];
        const len = dist(A, B) || 1;
        const u: Pt = [(B[0] - A[0]) / len, (B[1] - A[1]) / len];
        const m: Pt = [(A[0] + B[0]) / 2 - u[1] * 0.02, (A[1] + B[1]) / 2 + u[0] * 0.02];
        return { ia, ib, A, len, u, n: (pointInPoly(pl, m[0], m[1]) ? [-u[1], u[0]] : [u[1], -u[0]]) as Pt };
      });
      // Titik sudut di sisi dalam: bertemunya dua garis yang digeser d ke dalam ruangan.
      const corner = (v: number): Pt => {
        const [p, q] = side.filter((s) => s.ia === v || s.ib === v);
        if (!p || !q) return [0, 0];
        const k = 1 + p.n[0] * q.n[0] + p.n[1] * q.n[1];
        return k < 0.15 ? p.n : [(p.n[0] + q.n[0]) / k, (p.n[1] + q.n[1]) / k];
      };
      side.forEach((s, i) => {
        if (r.sides[i] == null || r.sides[i] === 'TERBUKA') return;
        const open = roomOpenIntervals(r, i, s.len);
        let c = 0;
        const parts: [number, number][] = [];
        for (const [a, b] of [...open, [s.len, s.len] as [number, number]]) {
          if (a - c > 0.1) parts.push([c, a]);
          c = Math.max(c, b);
        }
        for (const [a, b] of parts) {
          const end = (t: number): { p: Pt; n: Pt } => {
            const n = t < 0.001 ? corner(s.ia) : t > s.len - 0.001 ? corner(s.ib) : s.n;
            return { p: [s.A[0] + s.u[0] * t + n[0] * d, s.A[1] + s.u[1] * t + n[1] * d], n };
          };
          const cap = (t: number) => under.get(f)?.wall([s.A[0] + s.u[0] * t, s.A[1] + s.u[1] * t], s.n, t2) ?? null;
          let prev: number | null = null;
          for (const q of this.levels(a, b, top, cap)) {
            const ids = this.edge(end(q.a), end(q.b), f, r3(q.top - TOP), s.n, false, r.id, q.low ? LANE_Z : gap, q.low);
            if (ids && prev != null) this.link(prev, ids[0], 0.1);
            prev = ids ? ids[1] : null;
          }
        }
      });
    }
    this.beams(site, pos, bases);
    this.links();
  }

  /** Sisi dinding [a, b] dipecah menurut puncaknya: bagian penuh, dan bagian di bawah tangga yang bertingkat mengikuti tangga. */
  private levels(a: number, b: number, top: number, cap: (t: number) => number | null): { a: number; b: number; top: number; low?: boolean }[] {
    const N = Math.max(1, Math.ceil((b - a) / 0.05));
    const ts = Array.from({ length: N + 1 }, (_, i) => a + ((b - a) * i) / N);
    const zs = ts.map((t) => {
      const z = cap(t);
      return z != null && z < top - 0.005 ? z : null;
    });
    const out: { a: number; b: number; top: number; low?: boolean }[] = [];
    for (let i = 0; i < N; ) {
      let j = i + 1;
      if (zs[i] == null && zs[j] == null) {
        while (j < N && zs[j + 1] == null) j++;
        out.push({ a: ts[i], b: ts[j], top });
      } else {
        // Batasnya di titik penuh sebelum/sesudah tangga, jadi kabel naik-turun di dinding penuh.
        let [lo, hi] = [Infinity, -Infinity];
        const fits = (k: number) => {
          const z = zs[k];
          if (z == null) return true;
          const [l, h] = [Math.min(lo, z), Math.max(hi, z)];
          if (h - l > STEP) return false;
          [lo, hi] = [l, h];
          return true;
        };
        fits(i);
        if (!fits(j)) lo = Math.min(lo, zs[j]!);
        else while (j < N && zs[j] != null && fits(j + 1)) j++;
        out.push({ a: ts[i], b: ts[j], top: lo, low: true });
      }
      i = j;
    }
    return out;
  }

  /** Balok tanpa dinding di bawahnya. */
  private beams(site: RabSiteModel, pos: Map<string, Rect>, bases: Map<number, number>) {
    const walls = this.edges.filter((e) => !e.low);
    const floors = floorsOf(site);
    const lowest = Math.min(...floors);
    const put = (f: number, A: Pt, B: Pt, w: number, h: number) => {
      const len = dist(A, B);
      if (len < 0.2) return;
      const u: Pt = [(B[0] - A[0]) / len, (B[1] - A[1]) / len];
      const n: Pt = [-u[1], u[0]];
      const z = (bases.get(f) ?? 0) + floorWallH(site, f) + beamDimsAt(site, f).h - h / 2;
      // Bagian yang menumpang di dinding sejajar dilewati (kabelnya di dinding, di bawah balok).
      const cov = walls
        .filter((e) => e.f === f && Math.abs(e.n[0] * u[0] + e.n[1] * u[1]) < 0.05)
        .flatMap((e) => {
          const t = [e.a, e.b].map((p) => (p[0] - A[0]) * u[0] + (p[1] - A[1]) * u[1]);
          const off = Math.abs((e.a[0] - A[0]) * n[0] + (e.a[1] - A[1]) * n[1]);
          return off < 0.2 ? [[Math.min(...t) - 0.1, Math.max(...t) + 0.1] as [number, number]] : [];
        })
        .sort((x, y) => x[0] - y[0]);
      let c = 0;
      for (const [a, b] of [...cov, [len, len] as [number, number]]) {
        if (a - c > 0.25) {
          const at = (t: number): { p: Pt; n: Pt } => ({ p: [A[0] + u[0] * t + n[0] * (w / 2 + GAP), A[1] + u[1] * t + n[1] * (w / 2 + GAP)], n });
          this.edge(at(c), at(Math.min(a, len)), f, r3(z), n, true);
        }
        c = Math.max(c, b);
      }
    };
    for (const f of floors) {
      const bd = beamDimsAt(site, f);
      for (const wl of frameLines(site, f, pos)) for (const [a, b] of slabBeamSpans(site, f, wl, pos)) put(f, linePoint(wl.o, wl.c, a, wl.ang), linePoint(wl.o, wl.c, b, wl.ang), bd.w, bd.h);
    }
    for (const mb of site.beams_added || []) {
      const single = floors.length < 2;
      if (mb.kind !== 'RING' && !single && mb.floor === lowest) continue;
      const f = mb.kind === 'RING' || single ? mb.floor : mb.floor - 1;
      if (!bases.has(f)) continue;
      const bd = beamDimsAt(site, f);
      put(f, [mb.x1, mb.y1], [mb.x2, mb.y2], Number(mb.w) || bd.w, Number(mb.h) || bd.h);
    }
  }

  private node(p: Pt, z: number, f: number, n: Pt, m: Pt, gap: number, low?: boolean): number {
    const k = `${f}|${r3(p[0])}|${r3(p[1])}|${z}`;
    let id = this.keys.get(k);
    if (id == null) {
      id = this.nodes.length;
      this.nodes.push({ x: r3(p[0]), y: r3(p[1]), z, f, n, m, gap, ...(low ? { low } : {}) });
      this.adj.push([]);
      this.keys.set(k, id);
    }
    return id;
  }
  private edge(A: { p: Pt; n: Pt }, B: { p: Pt; n: Pt }, f: number, z: number, n: Pt, beam: boolean, room?: string, gap = LANE_Z, low = false): [number, number] | null {
    const len = dist(A.p, B.p);
    if (len < 0.02) return null;
    const ids: [number, number] = [this.node(A.p, z, f, A.n, n, gap, low), this.node(B.p, z, f, B.n, n, gap, low)];
    this.edges.push({ a: A.p, b: B.p, f, z, n, len, beam, room, gap, low, ts: [{ t: 0, id: ids[0] }, { t: len, id: ids[1] }] });
    return ids;
  }
  private link(a: number, b: number, w: number) {
    if (a === b) return;
    this.adj[a].push({ to: b, w });
    this.adj[b].push({ to: a, w });
  }
  /** Titik di jalur e pada jarak t; dibuat bila belum ada. */
  private at(e: Edge, t: number): number {
    const near = e.ts.find((x) => Math.abs(x.t - t) < 0.004);
    if (near) return near.id;
    const u: Pt = [(e.b[0] - e.a[0]) / e.len, (e.b[1] - e.a[1]) / e.len];
    const id = this.node([e.a[0] + u[0] * t, e.a[1] + u[1] * t], e.z, e.f, e.n, e.n, e.gap, e.low);
    e.ts.push({ t, id });
    return id;
  }
  private foot(e: Edge, p: Pt): { t: number; d: number; inside: boolean } {
    const u: Pt = [(e.b[0] - e.a[0]) / e.len, (e.b[1] - e.a[1]) / e.len];
    const s = (p[0] - e.a[0]) * u[0] + (p[1] - e.a[1]) * u[1];
    const t = Math.max(0, Math.min(e.len, s));
    return { t, d: Math.hypot(p[0] - e.a[0] - u[0] * t, p[1] - e.a[1] - u[1] * t), inside: Math.abs(s - t) < 0.02 };
  }

  private links() {
    // Ujung jalur ↔ jalur lain di dekatnya (sudut bertemu, tembus dinding, balok ke dinding).
    for (const e of this.edges)
      for (const end of e.ts.slice(0, 2)) {
        const q = this.nodes[end.id];
        for (const o of this.edges) {
          if (o === e || o.f !== e.f) continue;
          const h = this.foot(o, [q.x, q.y]);
          if (h.d <= LINK) this.link(end.id, this.at(o, h.t), h.d + 0.2);
        }
      }
    // Balok yang menyilang jalur lain.
    for (const e of this.edges)
      for (const o of e.beam ? this.edges : []) {
        if (o === e || o.f !== e.f) continue;
        const [r, s]: Pt[] = [[e.b[0] - e.a[0], e.b[1] - e.a[1]], [o.b[0] - o.a[0], o.b[1] - o.a[1]]];
        const den = r[0] * s[1] - r[1] * s[0];
        if (Math.abs(den) < 1e-6) continue;
        const w: Pt = [o.a[0] - e.a[0], o.a[1] - e.a[1]];
        const [t, k] = [(w[0] * s[1] - w[1] * s[0]) / den, (w[0] * r[1] - w[1] * r[0]) / den];
        if (t > 0.001 && t < 0.999 && k > 0.001 && k < 0.999) this.link(this.at(e, t * e.len), this.at(o, k * o.len), 0.1);
      }
    // Naik/turun antar-lantai di muka dinding yang segaris.
    for (const e of this.edges.filter((x) => !x.beam && !x.low)) for (const end of e.ts.slice(0, 2)) this.riser(end.id);
  }
  private riser(id: number) {
    const q = this.nodes[id];
    const fs = [...new Set(this.edges.map((e) => e.f))].sort((a, b) => a - b);
    const i = fs.indexOf(q.f);
    for (const f of [fs[i - 1], fs[i + 1]])
      for (const o of f == null ? [] : this.edges) {
        if (o.f !== f || o.beam || o.low) continue;
        const h = this.foot(o, [q.x, q.y]);
        if (h.d <= 0.05) this.link(id, this.at(o, h.t), Math.abs(o.z - q.z) + 0.1);
      }
  }

  /** Daftarkan ujung kabel (alat atau lampu). Lampu disambung tegak lurus ke dinding/balok ruangannya sendiri. */
  terminal(p: Pt, f: number, lampRoom?: string): number {
    const mine = this.edges.filter((e) => e.f === f);
    const pl = lampRoom ? this.polys.find((x) => x.id === lampRoom)?.pl : undefined;
    const feet = mine.map((e) => ({ e, h: this.foot(e, p) }));
    let use = pl
      ? feet.filter(({ e, h }) => h.inside && (e.beam ? pointInPoly(pl, e.a[0] + ((e.b[0] - e.a[0]) * h.t) / e.len, e.a[1] + ((e.b[1] - e.a[1]) * h.t) / e.len) : e.room === lampRoom))
      : feet.filter(({ h }) => h.d <= LINK);
    if (!use.length) use = feet.sort((a, b) => a.h.d - b.h.d).slice(0, 2);
    const best = use.reduce((m, x) => (x.h.d < m.h.d ? x : m), use[0]);
    const id = this.nodes.length;
    this.nodes.push({ x: p[0], y: p[1], z: best?.e.z ?? 0, f, n: [0, 0], gap: best?.e.gap, ...(best?.e.low ? { low: true } : {}) });
    this.adj.push([]);
    this.terms.push({ id, room: lampRoom });
    for (const { e, h } of use) {
      const q = this.at(e, h.t);
      this.link(id, q, h.d * (pl ? 1.2 : 1) + (h.d > 0.05 ? 0.2 : 0));
      if (!pl && !e.beam && !e.low) this.riser(q);
    }
    return id;
  }

  /** Sambungkan titik-titik di sepanjang tiap jalur; dipanggil sekali setelah semua ujung kabel terdaftar. */
  finish() {
    for (const e of this.edges) {
      e.ts.sort((a, b) => a.t - b.t);
      for (let i = 1; i < e.ts.length; i++) this.link(e.ts[i - 1].id, e.ts[i].id, (e.ts[i].t - e.ts[i - 1].t) * (e.beam ? 1.3 : e.low ? 3 : 1));
    }
  }

  /** Elevasi jalur sejajar ke-k (0–5) di satu titik. */
  zAt(id: number, k: number): number {
    return laneZ(this.nodes[id], k);
  }

  /** Jalur terpendek dari pohon kabel `from` ke tujuan terdekat di `to`. Bila terputus: garis siku langsung. */
  route(from: number[], to: number[]): { end: number; path: number[]; hops: Hop[] } | null {
    if (!to.length) return null;
    const goal = new Set(to);
    const term = new Set(this.terms.map((t) => t.id));
    const D = new Map<number, number>(from.map((i) => [i, 0]));
    const prev = new Map<number, number>();
    const done = new Set<number>();
    for (;;) {
      let cur = -1;
      let bd = Infinity;
      for (const [i, d] of D) if (!done.has(i) && d < bd) [cur, bd] = [i, d];
      if (cur < 0) break;
      done.add(cur);
      if (goal.has(cur)) {
        const path = [cur];
        while (prev.has(path[0])) path.unshift(prev.get(path[0])!);
        return { end: cur, path, hops: path.map((i) => this.nodes[i]) };
      }
      // Kabel tidak lewat di ujung alat/lampu milik kabel lain.
      if (term.has(cur) && !from.includes(cur)) continue;
      for (const { to: j, w } of this.adj[cur]) {
        const d = bd + w;
        if (d < (D.get(j) ?? Infinity) - 1e-9) {
          D.set(j, d);
          prev.set(j, cur);
        }
      }
    }
    const [s, e] = [this.nodes[from[0]], this.nodes[to[0]]];
    const mid: Hop = { x: e.x, y: s.y, z: s.z, f: s.f, n: [0, 0] };
    return { end: to[0], path: [to[0]], hops: [s, mid, e] };
  }
}
