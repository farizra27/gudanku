/**
 * Update 22 Des malam #2 (Batch 2): plafon bertingkat & dual tone. Plafon ruangan = level dasar (Ceiling Clearance), lalu tiap
 * level tambahan menutup sebagian ruangan dengan selisih tinggi & warna sendiri. Level yang lebih akhir menang bila bertumpuk.
 * Lebar diukur dari muka dalam dinding. Murni hitungan (tanpa three.js).
 */
import type { RabCeilLevel, RabCeilLevelKind, RabRoom, RabSiteModel } from '@/types/rab';
import { drawWallT, layoutSite, roomPolyOf, type Prim, type Rect } from './rabPlan';
import { distToSeg, pointInPoly, sideFromTo, type Pt } from './rabGeom';
import { ceilingTopZ, subtractPolys } from './rabCeiling';
import { floorBases } from './rabElevation';
import { ceilingCm } from './rabUniversal';
import { isRooftopRoom } from './rabRooftopIds';
import { lampMountZ, lampRel } from './rabLamp';
import { rabUid } from './rabStore';

export const CEIL_KIND_LABEL: Record<RabCeilLevelKind, string> = { RING: 'Bingkai keliling', ISLAND: 'Pulau tengah', SIDE: 'Satu sisi', FREE: 'Bentuk bebas' };
/** Dasar + 2 = triple level. */
export const MAX_CEIL_LEVELS = 2;
export const CEIL_DROP = 10;
export const CEIL_W = 0.5;

const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const area = (p: Pt[]) => p.reduce((s, q, i) => s + q[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * q[1], 0) / 2;

export const levelW = (l: RabCeilLevel) => Math.max(0.05, num(l.w, CEIL_W) || CEIL_W);

/** Selisih level terhadap level dasar (m, + = turun). Naik dibatasi sampai bawah balok. */
export const levelDrop = (site: RabSiteModel, r: RabRoom, l: RabCeilLevel) => Math.max(-ceilingCm(site, r), num(l.drop_cm)) / 100;

export const hasCeilLevels = (site: RabSiteModel, r: RabRoom) => !!r.ceil_levels?.length && !isRooftopRoom(site, r);

/** Turun terbesar (m) — untuk tinggi bersih terendah. */
export const maxLevelDrop = (site: RabSiteModel, r: RabRoom) => (hasCeilLevels(site, r) ? Math.max(0, ...r.ceil_levels!.map((l) => levelDrop(site, r, l))) : 0);

/** Pita selebar w di sisi dalam ruas i; diperpanjang di sudut menjorok supaya sudutnya tetap siku. */
function band(poly: Pt[], i: number, w: number): Pt[] | null {
  const N = poly.length;
  const [A, B] = [poly[i], poly[(i + 1) % N]];
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (L < 1e-6) return null;
  const s = area(poly) >= 0 ? 1 : -1;
  const u: Pt = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
  const n: Pt = [-u[1] * s, u[0] * s];
  const reflex = (k: number) => {
    const [P, Q, R] = [poly[(k + N - 1) % N], poly[k], poly[(k + 1) % N]];
    return ((Q[0] - P[0]) * (R[1] - Q[1]) - (Q[1] - P[1]) * (R[0] - Q[0])) * s < -1e-6;
  };
  const [e0, e1] = [reflex(i) ? w : 0, reflex((i + 1) % N) ? w : 0];
  const at = (t: number, d: number): Pt => [A[0] + u[0] * t + n[0] * d, A[1] + u[1] * t + n[1] * d];
  return [at(-e0, 0), at(L + e1, 0), at(L + e1, w), at(-e0, w)];
}

/** Potongan (cembung) A ∩ B. */
const intersect = (a: Pt[], b: Pt[]) => {
  const out = subtractPolys(a, [b]);
  return out.length ? subtractPolys(a, out) : subtractPolys(a, []);
};

/** Bentuk satu level di denah (potongan cembung), belum dikurangi level lain. */
function levelPieces(l: RabCeilLevel, poly: Pt[], t2: number): Pt[][] {
  const w = levelW(l) + t2;
  if (l.kind === 'FREE') {
    if ((l.pts?.length ?? 0) < 3) return [];
    return intersect(poly, levelPts(l, poly));
  }
  if (l.kind === 'SIDE') {
    const b = band(poly, sideFromTo(poly.length, num(l.side))[0], w);
    return b ? intersect(poly, b) : [];
  }
  const inner = subtractPolys(poly, poly.flatMap((_, i) => { const b = band(poly, i, w); return b ? [b] : []; }));
  return l.kind === 'ISLAND' ? inner : inner.length ? subtractPolys(poly, inner) : subtractPolys(poly, []);
}

const originOf = (poly: Pt[]): Pt => [Math.min(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1]))];

/** Dots bentuk bebas di denah. */
export const levelPts = (l: RabCeilLevel, poly: Pt[]): Pt[] => {
  const o = originOf(poly);
  return (l.pts || []).map(([x, y]) => [r3(o[0] + x), r3(o[1] + y)]);
};

export interface CeilZone {
  /** null = level dasar. */
  level: RabCeilLevel | null;
  /** Turun dari level dasar (m); null = tidak ada plafon di sini (Ceiling Clearance 0 → dak terbuka). */
  drop: number | null;
  pieces: Pt[][];
  color?: string;
  side?: string;
}

const cache = new WeakMap<RabRoom, { key: string; zones: CeilZone[] }>();

/** Pembagian plafon ruangan: level dasar + tiap level, tidak bertumpuk. */
export function ceilZones(site: RabSiteModel, r: RabRoom, poly: Pt[]): CeilZone[] {
  const t2 = drawWallT(site) / 2;
  const clear = ceilingCm(site, r);
  const key = `${t2}|${clear}|${poly.map((p) => `${r3(p[0])},${r3(p[1])}`).join(';')}`;
  const hit = cache.get(r);
  if (hit?.key === key) return hit.zones;
  const zones: CeilZone[] = [];
  let cover: Pt[][] = [];
  for (const l of [...(r.ceil_levels || [])].reverse()) {
    const raw = levelPieces(l, poly, t2);
    const pieces = cover.length ? raw.flatMap((p) => subtractPolys(p, cover)) : raw;
    zones.unshift({ level: l, drop: levelDrop(site, r, l), pieces, color: l.color || r.ceil_color, side: l.side_color || l.color || r.ceil_color });
    cover = [...cover, ...pieces];
  }
  zones.unshift({ level: null, drop: clear > 0.001 ? 0 : null, pieces: subtractPolys(poly, cover), color: r.ceil_color, side: r.ceil_color });
  cache.set(r, { key, zones });
  return zones;
}

const inZone = (z: CeilZone, x: number, y: number) => z.pieces.some((p) => pointInPoly(p, x, y));

/** Turun plafon (m) di titik denah; null = dak terbuka / di luar level. */
export function ceilDropAt(site: RabSiteModel, r: RabRoom, poly: Pt[], x: number, y: number): number | null {
  if (!hasCeilLevels(site, r)) return null;
  return ceilZones(site, r, poly).find((z) => inZone(z, x, y))?.drop ?? null;
}

export interface CeilStep {
  a: Pt;
  b: Pt;
  /** Turun di kaki & puncak bidang tegak (m dari level dasar); hi null = sampai dak / bawah balok (tepi terbuka). */
  lo: number;
  hi: number | null;
  color?: string;
  level: RabCeilLevel | null;
}

/** Bidang tegak antar-level, dan (cuts) tepi lubang void/tangga. `pieces` = potongan zona setelah dilubangi. */
export function ceilSteps(zones: CeilZone[], poly: Pt[], nested: Pt[][], t2: number): CeilStep[] {
  const out: CeilStep[] = [];
  const E = 0.012;
  const corners = zones.flatMap((z) => z.pieces.flat());
  for (const z of zones) {
    if (z.drop == null) continue;
    for (const p of z.pieces)
      p.forEach((A, i) => {
        const B = p[(i + 1) % p.length];
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (L < 0.01) return;
        const s = area(p) >= 0 ? 1 : -1;
        const n: Pt = [((B[1] - A[1]) / L) * s, (-(B[0] - A[0]) / L) * s];
        // Ruas dipecah tepat di pojok potongan lain yang menyentuhnya, supaya bidang tegak tidak bolong di sudut.
        const ts = [0, L];
        for (const v of corners) {
          const t = ((v[0] - A[0]) * (B[0] - A[0]) + (v[1] - A[1]) * (B[1] - A[1])) / L;
          if (t > 1e-3 && t < L - 1e-3 && Math.abs((v[0] - A[0]) * n[0] + (v[1] - A[1]) * n[1]) < 2e-3) ts.push(t);
        }
        ts.sort((a, b) => a - b);
        const cut = [0];
        for (let j = 1; j < ts.length; j++) {
          const m = Math.ceil((ts[j] - ts[j - 1]) / 0.1);
          for (let k = 1; k <= m; k++) cut.push(ts[j - 1] + ((ts[j] - ts[j - 1]) * k) / m);
        }
        const N = cut.length - 1;
        const pt = (t: number): Pt => [A[0] + ((B[0] - A[0]) * t) / L, A[1] + ((B[1] - A[1]) * t) / L];
        const at = (k: number): Pt => pt(cut[k]);
        // undefined = tanpa bidang tegak di sini.
        const topAt = (k: number): number | null | undefined => {
          const m = pt((cut[k] + cut[k + 1]) / 2);
          const q: Pt = [m[0] + n[0] * E, m[1] + n[1] * E];
          const o = zones.find((x) => inZone(x, q[0], q[1]));
          if (o) return o === z || (o.drop != null && o.drop >= z.drop! - 1e-6) ? undefined : o.drop;
          if (!pointInPoly(poly, q[0], q[1]) || nested.some((h) => pointInPoly(h, q[0], q[1]))) return undefined;
          return poly.every((a, j) => distToSeg(m, a, poly[(j + 1) % poly.length]) > t2 + 0.02) ? null : undefined;
        };
        let k0 = 0;
        let cur = topAt(0);
        for (let k = 1; k <= N; k++) {
          const v = k < N ? topAt(k) : undefined;
          if (k < N && v === cur) continue;
          if (cur !== undefined) out.push({ a: at(k0), b: at(k), lo: z.drop!, hi: cur, color: z.side, level: z.level });
          k0 = k;
          cur = v;
        }
      });
  }
  return out;
}

/** Zona yang sudah dilubangi void, tangga & ruangan di dalamnya. */
export const cutZones = (zones: CeilZone[], cuts: Pt[][]): CeilZone[] => (cuts.length ? zones.map((z) => ({ ...z, pieces: z.pieces.flatMap((p) => subtractPolys(p, cuts)) })) : zones);

/** Garis tepi level di denah (putus-putus) + keterangan turun/naiknya. */
export function ceilLevelPrims(site: RabSiteModel, rooms: RabRoom[], pos: Map<string, Rect>): Prim[] {
  const out: Prim[] = [];
  for (const r of rooms) {
    const rc = pos.get(r.id);
    if (!rc || !hasCeilLevels(site, r)) continue;
    const poly = roomPolyOf(r, rc);
    const zones = ceilZones(site, r, poly);
    for (const s of ceilSteps(zones, poly, [], drawWallT(site) / 2)) {
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
      const n = Math.max(1, Math.round(L / 0.16));
      for (let i = 0; i < n; i++) {
        const P = (t: number): Pt => [r3(s.a[0] + (s.b[0] - s.a[0]) * t), r3(s.a[1] + (s.b[1] - s.a[1]) * t)];
        const [a, b] = [P(i / n), P((i + 0.6) / n)];
        out.push({ k: 'L', layer: 'PLAFON', x1: a[0], y1: a[1], x2: b[0], y2: b[1], w: 0.7 });
      }
    }
  }
  return out;
}

export interface CeilTotals {
  /** Luas sisi tegak (m²) & panjang tepi (m) semua level. */
  side: number;
  edge: number;
  why: string;
  /** Luas plafon per warna, hanya bila lebih dari satu warna. */
  tones: string;
}

/** RAB plafon bertingkat. Void & tangga tidak dikurangkan, sama dengan luas plafon ruangan. */
export function ceilTotals(site: RabSiteModel): CeilTotals {
  const pos = layoutSite(site);
  const bases = floorBases(site);
  const t2 = drawWallT(site) / 2;
  let [side, edge] = [0, 0];
  const parts: string[] = [];
  const tone = new Map<string, number>();
  const f = (v: number) => r2(v).toLocaleString('id-ID');
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc || !(hasCeilLevels(site, r) || (r.ceil_color && !isRooftopRoom(site, r)))) continue;
    const poly = roomPolyOf(r, rc);
    const zones = ceilZones(site, r, poly);
    // Tepi menuju dak terbuka: setinggi bawah dak.
    const open = ceilingTopZ(site, r, bases) - lampMountZ(site, { ...r, ceiling_free: true, ceiling_cm: undefined }, bases);
    let [a, l] = [0, 0];
    for (const s of ceilSteps(zones, poly, [], t2)) {
      const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
      l += len;
      a += len * Math.max(0, s.lo - (s.hi ?? open));
      if (s.color) tone.set(s.color, (tone.get(s.color) || 0) + len * Math.max(0, s.lo - (s.hi ?? open)));
    }
    for (const z of zones) if (z.drop != null) tone.set(z.color || '', (tone.get(z.color || '') || 0) + z.pieces.reduce((t, p) => t + Math.abs(area(p)), 0));
    if (l > 0.01) {
      side += a;
      edge += l;
      parts.push(`${r.name} ${f(l)} m`);
    }
  }
  const tones = tone.size > 1 || (tone.size === 1 && !tone.has('')) ? [...tone].map(([c, a]) => `${c ? c.toUpperCase() : 'putih'} ${f(a)} m²`).join(', ') : '';
  return { side, edge, why: parts.join(' + '), tones };
}

/** Level baru; level kedua dibuat bertingkat dari yang pertama. */
export function newCeilLevel(kind: RabCeilLevelKind, poly: Pt[], prev?: RabCeilLevel): RabCeilLevel {
  const w = prev && prev.kind === kind ? r2(kind === 'ISLAND' ? levelW(prev) + 0.3 : levelW(prev) / 2) : CEIL_W;
  return { id: rabUid(), kind, drop_cm: num(prev?.drop_cm) + CEIL_DROP, ...(kind === 'FREE' ? { pts: defaultPts(poly) } : { w }), ...(kind === 'SIDE' ? { side: 0 } : {}) };
}

/** Bentuk bebas awal: kotak di tengah, separuh lebar ruangan. */
export function defaultPts(poly: Pt[]): [number, number][] {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [w, h] = [(x1 - x0) / 4, (y1 - y0) / 4];
  return lampRel([[x0 + w, y0 + h], [x1 - w, y0 + h], [x1 - w, y1 - h], [x0 + w, y1 - h]], poly);
}

/** Jumlah sudut ruangan berubah → level "Satu sisi" tetap di dinding yang sama. */
export function carryCeil(prev: RabSiteModel, next: RabSiteModel): RabSiteModel {
  if (prev.rooms === next.rooms || !next.rooms.some((r) => r.ceil_levels?.some((l) => l.kind === 'SIDE'))) return next;
  const old = new Map(prev.rooms.map((r) => [r.id, r]));
  let pos: [Map<string, Rect>, Map<string, Rect>] | null = null;
  let hit = false;
  const rooms = next.rooms.map((r) => {
    const o = old.get(r.id);
    if (!o || o.ceil_levels !== r.ceil_levels || o.sides.length === r.sides.length || !r.ceil_levels?.some((l) => l.kind === 'SIDE')) return r;
    pos ??= [layoutSite(prev), layoutSite(next)];
    const [a, b] = [pos[0].get(r.id), pos[1].get(r.id)];
    if (!a || !b) return r;
    const [P, Q] = [roomPolyOf(o, a), roomPolyOf(r, b)];
    hit = true;
    return {
      ...r,
      ceil_levels: r.ceil_levels.map((l) => {
        if (l.kind !== 'SIDE') return l;
        const [i, j] = sideFromTo(P.length, num(l.side));
        if (!P[i] || !P[j]) return l;
        const m: Pt = [(P[i][0] + P[j][0]) / 2, (P[i][1] + P[j][1]) / 2];
        const best = Q.map((_, k) => k).sort((x, y) => {
          const d = (k: number) => distToSeg(m, Q[sideFromTo(Q.length, k)[0]], Q[sideFromTo(Q.length, k)[1]]);
          return d(x) - d(y);
        })[0];
        return { ...l, side: best };
      }),
    };
  });
  return hit ? { ...next, rooms } : next;
}

