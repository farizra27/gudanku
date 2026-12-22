/**
 * Update 22 Des malam: balok anak / balok gantung manual yang menempel di dalam atau di atas dinding satu lantai.
 * Balok baru terbentuk (denah, 3D, RAB) bila minimal satu ujungnya berada di dalam dinding pada elevasinya; ujung lain
 * boleh menjulur keluar. Balok yang melayang tetap tersimpan sebagai garis merah dengan peringatan, tanpa volume.
 */
import type { RabSiteModel, RabWallBeam } from '@/types/rab';
import { extraWallSegs } from './rabExtraWall';
import { linePoint, type Pt } from './rabGeom';
import { parapetSpans } from './rabParapetFrame';
import { hangW } from './rabWallMat';
import { drawWallT, floorKey, layoutSite, roomPolyOf, wallLines, type Prim, type Rect } from './rabPlan';
import { manualBeamW, manualBeamH } from './rabStructure';

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export const WALL_BEAM_LABEL: Record<RabWallBeam['kind'], string> = { ANAK: 'Balok Anak', GANTUNG: 'Balok Gantung' };

/** Badan dinding penopang di denah: ruas as, setengah tebal, tinggi dari lantai. */
export interface BeamHost {
  A: Pt;
  B: Pt;
  t2: number;
  h: number;
}

/** Tinggi dinding lantai (m) = ruangan tertinggi di lantai itu. */
export const floorWallTop = (site: RabSiteModel, floor: number) => Math.max(0, ...site.rooms.filter((r) => floorKey(r) === floor && !r.area).map((r) => Number(r.height) || 0)) || 3;

export function beamHosts(site: RabSiteModel, floor: number, pos: Map<string, Rect> = layoutSite(site)): BeamHost[] {
  const t2 = drawWallT(site) / 2;
  const top = floorWallTop(site, floor);
  const out: BeamHost[] = [];
  for (const w of wallLines(site, floor, pos)) out.push({ A: linePoint(w.o, w.c, w.a, w.ang) as Pt, B: linePoint(w.o, w.c, w.b, w.ang) as Pt, t2, h: top });
  for (const s of parapetSpans(site, floor, pos)) if (!s.extra) out.push({ A: s.A, B: s.B, t2: s.w / 2, h: s.h });
  for (const r of site.rooms) {
    const rc = r.extra_walls?.length && floorKey(r) === floor ? pos.get(r.id) : undefined;
    if (rc) for (const g of extraWallSegs(r, roomPolyOf(r, rc))) out.push({ A: g.A, B: g.B, t2: (Number(g.w.w) || t2 * 2) / 2, h: g.h });
  }
  return out;
}

const local = (h: BeamHost, p: Pt) => {
  const L = Math.hypot(h.B[0] - h.A[0], h.B[1] - h.A[1]) || 1;
  const u: Pt = [(h.B[0] - h.A[0]) / L, (h.B[1] - h.A[1]) / L];
  const v: Pt = [p[0] - h.A[0], p[1] - h.A[1]];
  return { L, u, s: v[0] * u[0] + v[1] * u[1], off: -v[0] * u[1] + v[1] * u[0] };
};
const TOL = 0.02;
const inHost = (h: BeamHost, p: Pt) => {
  const q = local(h, p);
  return Math.abs(q.off) <= h.t2 + TOL && q.s >= -h.t2 - TOL && q.s <= q.L + h.t2 + TOL;
};

/** Ukuran penampang (L × T) & elevasi bawah balok dari lantai (m). */
export function wallBeamDims(site: RabSiteModel, b: Pick<RabWallBeam, 'kind' | 'w' | 'h' | 'elev' | 'floor'>): { w: number; h: number; elev: number } {
  const st = site.structure;
  const w = Number(b.w) > 0 ? Number(b.w) : b.kind === 'GANTUNG' ? hangW(site) : manualBeamW(site, 'ANAK');
  const h = Number(b.h) > 0 ? Number(b.h) : b.kind === 'GANTUNG' ? Number(st?.hang_h) || 0.15 : manualBeamH(site, 'ANAK');
  const top = floorWallTop(site, b.floor);
  return { w, h, elev: b.elev != null && Number.isFinite(Number(b.elev)) ? Number(b.elev) : b.kind === 'GANTUNG' ? Math.min(2.1, r3(top - h)) : r3(top - h) };
}

export interface WallBeamState {
  ok: boolean;
  /** Ujung 1 / 2 berada di dalam (atau tepat di atas) dinding. */
  ends: [boolean, boolean];
  why: string;
}

/** Apakah balok terbentuk, beserta alasan bila tidak. */
export function wallBeamState(site: RabSiteModel, b: RabWallBeam, hosts: BeamHost[] = beamHosts(site, b.floor)): WallBeamState {
  const d = wallBeamDims(site, b);
  const len = Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
  const chk = (p: Pt) => {
    const hs = hosts.filter((x) => inHost(x, p));
    return { plan: hs.length > 0, ok: hs.some((x) => d.elev <= x.h + 0.005 && d.elev + d.h > 0.005), top: Math.max(0, ...hs.map((x) => x.h)) };
  };
  const [e1, e2] = [chk([b.x1, b.y1]), chk([b.x2, b.y2])];
  const ok = len >= 0.05 && (e1.ok || e2.ok);
  const cm = (v: number) => Math.round(v * 100).toLocaleString('id-ID');
  const why = ok
    ? ''
    : len < 0.05
      ? 'Balok terlalu pendek.'
      : e1.plan || e2.plan
        ? `Balok melayang: elevasinya (${cm(d.elev)} cm) di luar tinggi dinding (0 sampai ${cm(Math.max(e1.top, e2.top))} cm).`
        : 'Balok melayang: minimal satu ujungnya harus berada di dalam dinding.';
  return { ok, ends: [e1.ok, e2.ok], why };
}

/** Balok dinding satu lantai (atau semua) yang benar-benar terbentuk. */
export function formedWallBeams(site: RabSiteModel, floor?: number, pos: Map<string, Rect> = layoutSite(site)): RabWallBeam[] {
  const list = (site.wall_beams || []).filter((b) => floor == null || b.floor === floor);
  const hosts = new Map<number, BeamHost[]>();
  return list.filter((b) => {
    if (!hosts.has(b.floor)) hosts.set(b.floor, beamHosts(site, b.floor, pos));
    return wallBeamState(site, b, hosts.get(b.floor)!).ok;
  });
}

/** Ruas balok dipecah di muka dinding yang dilintasi, supaya warna cat tiap ruas mengikuti ruangan/sisi luarnya. */
export function wallBeamSpans(b: Pick<RabWallBeam, 'x1' | 'y1' | 'x2' | 'y2'>, hosts: BeamHost[]): [Pt, Pt][] {
  const A: Pt = [b.x1, b.y1];
  const B: Pt = [b.x2, b.y2];
  const ts = [0, 1];
  for (const h of hosts) {
    const [a, c] = [local(h, A), local(h, B)];
    const d = c.off - a.off;
    if (Math.abs(d) < 0.02) continue;
    for (const o of [-h.t2, h.t2]) {
      const t = (o - a.off) / d;
      const s = a.s + (c.s - a.s) * t;
      if (t > 0.005 && t < 0.995 && s > -0.1 && s < a.L + 0.1) ts.push(t);
    }
  }
  ts.sort((x, y) => x - y);
  const at = (t: number): Pt => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
  const uniq = ts.filter((t, i) => !i || t - ts[i - 1] > 0.003);
  return uniq.slice(1).map((t, i) => [at(uniq[i]), at(t)]);
}

/** Titik tempel terdekat: ujung dinding → as dinding → kelipatan 5 cm. */
export function snapWallBeam(hosts: BeamHost[], p: Pt, free = false): { p: Pt; wall: boolean } {
  let best: { p: Pt; d: number } | null = null;
  for (const h of hosts) {
    const q = local(h, p);
    const s = Math.max(0, Math.min(q.L, q.s));
    const e = s < 0.12 ? 0 : s > q.L - 0.12 ? q.L : Math.round(s / 0.05) * 0.05;
    const c: Pt = [r3(h.A[0] + q.u[0] * e), r3(h.A[1] + q.u[1] * e)];
    const d = Math.hypot(p[0] - (h.A[0] + q.u[0] * s), p[1] - (h.A[1] + q.u[1] * s));
    if (d <= 0.2 && (!best || d < best.d)) best = { p: c, d };
  }
  if (best && !free) return { p: best.p, wall: true };
  return { p: [r3(Math.round(p[0] * 20) / 20), r3(Math.round(p[1] * 20) / 20)], wall: false };
}

/** Garis denah (lapisan Balok Gantung) balok yang terbentuk. */
export function wallBeamPrims(site: RabSiteModel, floor: number, pos: Map<string, Rect> = layoutSite(site)): Prim[] {
  return formedWallBeams(site, floor, pos).flatMap((b): Prim[] => {
    const L = Math.hypot(b.x2 - b.x1, b.y2 - b.y1) || 1;
    const w2 = wallBeamDims(site, b).w / 2;
    const n: Pt = [(-(b.y2 - b.y1) / L) * w2, ((b.x2 - b.x1) / L) * w2];
    const q: Pt[] = [[b.x1 + n[0], b.y1 + n[1]], [b.x2 + n[0], b.y2 + n[1]], [b.x2 - n[0], b.y2 - n[1]], [b.x1 - n[0], b.y1 - n[1]]];
    return q.map((p, i) => ({ k: 'L', layer: 'GANTUNG', x1: r3(p[0]), y1: r3(p[1]), x2: r3(q[(i + 1) % 4][0]), y2: r3(q[(i + 1) % 4][1]) }));
  });
}

/** Kuantitas RAB per jenis: beton (m³) & bekisting 2 sisi + bawah (m²). */
export function wallBeamTotals(site: RabSiteModel): Record<RabWallBeam['kind'], { n: number; len: number; m3: number; form: number; why: string }> {
  const out = { ANAK: { n: 0, len: 0, m3: 0, form: 0, why: '' }, GANTUNG: { n: 0, len: 0, m3: 0, form: 0, why: '' } };
  const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
  const parts: Record<RabWallBeam['kind'], string[]> = { ANAK: [], GANTUNG: [] };
  for (const b of formedWallBeams(site)) {
    const d = wallBeamDims(site, b);
    const L = Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
    const T = out[b.kind];
    T.n++;
    T.len += L;
    T.m3 += L * d.w * d.h;
    T.form += L * (2 * d.h + d.w);
    parts[b.kind].push(`${f2(L)} × ${f2(d.w)} × ${f2(d.h)} m`);
  }
  for (const k of ['ANAK', 'GANTUNG'] as const) out[k] = { ...out[k], len: r3(out[k].len), m3: r3(out[k].m3), form: r3(out[k].form), why: parts[k].join(' + ') };
  return out;
}

export const moveWallBeams = (list: RabWallBeam[] | undefined, floor: number, dx: number, dy: number) => list?.map((b) => (b.floor === floor ? { ...b, x1: r3(b.x1 + dx), y1: r3(b.y1 + dy), x2: r3(b.x2 + dx), y2: r3(b.y2 + dy) } : b));
