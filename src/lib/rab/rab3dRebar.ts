/**
 * Bentuk 3D besi tulangan & begel (filter Besi Tulangan): letak batang dari `rebarPieces`, ketinggiannya dari beton
 * yang sama di model 3D, jadi besi selalu berada di dalam kolom/baloknya.
 */
import type { RabRebarKind, RabSiteModel } from '@/types/rab';
import { GROUND, type Item3, type P3 } from './rab3d';
import { barLayout, coverAt, hookLen, kindLengths, rebarLengths, rebarPieces, rebarSpec, stairRebar, topianRebar, type RebarPiece, type RebarSpan } from './rabRebar';
import { meshLines } from './rabRebarMat';
import { tiltAt } from './rab3dGeom';
import { floorBases } from './rabElevation';
import { pointInPoly, type Pt } from './rabGeom';
import { lispOn } from './rabLisplang';

export type Rebar3Type = 'UTAMA' | 'BEGEL' | 'STEK' | 'SIKU';
export const REBAR3_COLOR: Record<Rebar3Type, string> = { UTAMA: '#b91c1c', BEGEL: '#0f766e', STEK: '#d97706', SIKU: '#2563eb' };
export const REBAR3_LABEL: Record<Rebar3Type, string> = { UTAMA: 'Tulangan utama', BEGEL: 'Begel & tulangan bagi', STEK: 'Stek kolom praktis', SIKU: 'Siku anak tangga' };

/** Satu kolom/balok berikut besinya. */
export interface Rebar3Cage {
  kind: RabRebarKind;
  /** Lantai tampil; GROUND = sloof. */
  floor: number;
  /** Kolom yang menerus ke pondasi: ikut tampil di tab Ground. */
  deep?: boolean;
  /** Balok di bawah dak lantai atasnya. */
  slab?: boolean;
  bars: { type: Rebar3Type; a: P3; b: P3; r: number }[];
}

type V3 = [number, number, number];
const mix = (o: P3, ...ds: [V3, number][]): P3 => ds.reduce<P3>((p, [d, k]) => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k], o);
const UP: V3 = [0, 0, 1];

/** Arah as balok beton di denah. */
function dirOf(it: Item3): [number, number] {
  const s = it.solid;
  const d = s.type === 'box' ? [s.p1[0] - s.p0[0], s.p1[1] - s.p0[1]] : s.type === 'hexa' ? [s.top[1][0] - s.top[0][0], s.top[1][1] - s.top[0][1]] : [0, 0];
  const L = Math.hypot(d[0], d[1]) || 1;
  return [d[0] / L, d[1] / L];
}

/** Z bawah/atas beton di titik (x, y); null bila titik itu di luar beton. */
function zAtPoint(it: Item3, x: number, y: number): [number, number] | null {
  const s = it.solid;
  const seg = s.type === 'box' ? { a: s.p0, b: s.p1, za: [s.z0, s.z1], zb: [s.z0, s.z1] } : s.type === 'hexa' ? { a: [(s.top[0][0] + s.top[3][0]) / 2, (s.top[0][1] + s.top[3][1]) / 2], b: [(s.top[1][0] + s.top[2][0]) / 2, (s.top[1][1] + s.top[2][1]) / 2], za: [s.bot[0][2], s.top[0][2]], zb: [s.bot[1][2], s.top[1][2]] } : null;
  if (!seg) return null;
  const dx = seg.b[0] - seg.a[0];
  const dy = seg.b[1] - seg.a[1];
  const L = Math.hypot(dx, dy);
  if (L < 0.01) return null;
  const t = ((x - seg.a[0]) * dx + (y - seg.a[1]) * dy) / (L * L);
  const off = Math.abs((x - seg.a[0]) * dy - (y - seg.a[1]) * dx) / L;
  if (t < -0.001 || t > 1.001 || off > 0.08) return null;
  return [seg.za[0] + (seg.zb[0] - seg.za[0]) * t, seg.za[1] + (seg.zb[1] - seg.za[1]) * t];
}

/** Z bawah & atas beton balok di tengah satu ruasnya; dipilih yang setebal baloknya. */
export function beamSpanZ(items: Item3[], p: RebarPiece, s: RebarSpan): [number, number] | null {
  if (!s.b) return null;
  const [x, y] = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
  const u = [(s.b[0] - s.a[0]) / s.len, (s.b[1] - s.a[1]) / s.len];
  let best: { z: [number, number]; d: number } | null = null;
  for (const it of items) {
    if (p.kind === 'SLOOF' ? it.kind !== 'SLOOF' || it.gsub !== 'SLOOF' : it.kind !== 'BEAM' || it.floor !== p.floor || (p.kind === 'GANTUNG' && !it.hang)) continue;
    const v = dirOf(it);
    const z = Math.abs(v[0] * u[1] - v[1] * u[0]) < 0.03 ? zAtPoint(it, x, y) : null;
    const d = z ? Math.abs(z[1] - z[0] - p.h) + (p.kind === 'RING' && it.sub !== 'RING' ? 0.05 : 0) : 9;
    if (z && (!best || d < best.d - 1e-6)) best = { z, d };
  }
  return best && [best.z[1] - Math.max(p.h, best.z[1] - best.z[0]), best.z[1]];
}

/** Rangka begel: persegi + dua hak ke dalam di satu sudut, diulang sepanjang sumbu. */
function stirrups(out: Rebar3Cage['bars'], n: number, at: (i: number) => P3, u: V3, v: V3, w: number, h: number, cover: [number, number], d: number, hook: number) {
  const x = Math.max(0.01, w / 2 - cover[0] - d / 2);
  const y = Math.max(0.01, h / 2 - cover[1] - d / 2);
  const hk = Math.min(hook, Math.min(x, y) * 1.4) / Math.SQRT2;
  for (let i = 0; i < n; i++) {
    const c = at(i);
    const q = ([[-x, -y], [x, -y], [x, y], [-x, y]] as const).map(([p, r]) => mix(c, [u, p], [v, r]));
    for (let k = 0; k < 4; k++) out.push({ type: 'BEGEL', a: q[k], b: q[(k + 1) % 4], r: d / 2 });
    if (hk > 0.005) {
      out.push({ type: 'BEGEL', a: mix(c, [u, -x + d], [v, y]), b: mix(c, [u, -x + d + hk], [v, y - hk]), r: d / 2 });
      out.push({ type: 'BEGEL', a: mix(c, [u, -x], [v, y - d]), b: mix(c, [u, -x + hk], [v, y - d - hk]), r: d / 2 });
    }
  }
}

const slabOf = (site: RabSiteModel) => Number(site.structure?.slab_t) || 0.12;
/** Dak beton (bukan lantai di atas tanah) atau topian. */
export const isSlab3 = (site: RabSiteModel, it: Item3, lowest: number): boolean =>
  it.solid.type === 'prism' && (it.kind === 'TOPIAN' || (it.kind === 'FLOOR' && it.floor > lowest && it.solid.z1 - it.solid.z0 > slabOf(site) - 0.005));

const partOf = (p: RebarPiece, label: string) => p.parts.find((x) => x.label.startsWith(label))?.m ?? 0;

export function rebar3(site: RabSiteModel, items: Item3[], base: Map<number, number>): Rebar3Cage[] {
  const L = rebarLengths(site);
  const lowest = Math.min(...base.keys());
  const beams = items.filter((i) => i.kind === 'BEAM' && (i.solid.type === 'box' || i.solid.type === 'hexa'));
  const sloofs = items.filter((i) => i.kind === 'SLOOF' && i.floor === GROUND && i.gsub === 'SLOOF');
  const feet = items.filter((i) => i.kind === 'FOOT' && i.gsub === 'CAKAR' && i.solid.type === 'obox');
  const cols = items.filter((i) => i.kind === 'COLUMN' && i.gsub == null && i.solid.type === 'obox');
  const out: Rebar3Cage[] = [];
  const solids = items.filter((i) => i.kind === 'COLUMN' || i.kind === 'BEAM' || (i.kind === 'FLOOR' && isSlab3(site, i, lowest)));
  /** Puncak beton yang menerus ke atas dari `z` di satu titik denah. */
  const concreteTop = (x: number, y: number, z: number): number => {
    const zs = solids.flatMap((it): [number, number][] => {
      const q = it.solid;
      if (q.type === 'obox') {
        const g = (q.rot * Math.PI) / 180;
        const [dx, dy] = [x - q.x, y - q.y];
        return Math.abs(dx * Math.cos(g) + dy * Math.sin(g)) <= q.w / 2 && Math.abs(dy * Math.cos(g) - dx * Math.sin(g)) <= q.l / 2 ? [[q.z0, q.z1]] : [];
      }
      if (q.type === 'prism') return pointInPoly(q.poly, x, y) && !(q.holes || []).some((h) => pointInPoly(h, x, y)) ? [[q.z0, q.z0 + slabOf(site)]] : [];
      const v = zAtPoint(it, x, y);
      return v ? [v] : [];
    }).sort((a, b) => a[0] - b[0]);
    return zs.reduce((top, [a, b]) => (a <= top + 0.03 ? Math.max(top, b) : top), z);
  };
  /** Tebal dak tepat di bawah kaki kolom (stek melewatinya sebelum masuk balok). */
  const slabUnder = (x: number, y: number, z: number): number =>
    solids.some((it) => it.kind === 'FLOOR' && it.solid.type === 'prism' && Math.abs(it.solid.z1 - z) < 0.06 && pointInPoly(it.solid.poly, x, y)) ? slabOf(site) : 0;
  const inBeam = (q: P3) => beams.some((it) => { const z = zAtPoint(it, q[0], q[1]); return !!z && q[2] > z[0] && q[2] < z[1] + 0.16; });
  for (const p of rebarPieces(site)) {
    if (!p.a) continue;
    const L = kindLengths(site, p.kind);
    // Tulangan utama menempel di begel terbesar bila ruasnya memakai diameter berbeda.
    const s = { ...rebarSpec(site, p.kind), begel_d: Math.max(...p.spans.map((q) => q.d)) };
    const r = s.d / 2000;
    const cover = coverAt(site, p.kind, p.w, p.h);
    // Selimut di ujung batang kolom.
    const tip0 = Math.min(...cover);
    const bars: Rebar3Cage['bars'] = [];
    const line = (type: Rebar3Type, ...pts: P3[]) => pts.slice(1).forEach((b, i) => bars.push({ type, a: pts[i], b, r }));
    if (!p.b) {
      // Kolom: sumbu, putaran & muka lantai dari kolom beton yang sama.
      let hit: { x: number; y: number; w: number; l: number; rot: number; z0: number } | null = null;
      let best = 0.2;
      for (const c of cols) {
        if (c.floor !== p.floor || c.solid.type !== 'obox') continue;
        const d = Math.hypot(c.solid.x - p.a[0], c.solid.y - p.a[1]);
        if (d < best) [best, hit] = [d, c.solid];
      }
      if (!hit) continue;
      const g = (hit.rot * Math.PI) / 180;
      const u: V3 = [Math.cos(g), Math.sin(g), 0];
      const v: V3 = [-Math.sin(g), Math.cos(g), 0];
      const z0 = p.kind === 'KP' ? hit.z0 : base.get(p.floor) ?? hit.z0;
      const gali = partOf(p, 'Dalam galian');
      const deep = gali > 0;
      const anchor = partOf(p, 'Anchorage');
      const under = p.sink ?? 0;
      // Tidak pernah melewati beton di atas kolom (mis. kolom yang terpotong bidang bawah tangga).
      const topC = Math.min(z0 + (p.top ?? p.len), concreteTop(hit.x, hit.y, hit.z0));
      // Tinggi kolom tanam yang diisi manual bisa lebih dalam dari galian: gambar berhenti di dasar cakar ayamnya.
      const foot = deep ? Math.min(...feet.map(({ solid: f }) => (f.type === 'obox' && Math.max(Math.abs(hit!.x - f.x) - f.w / 2, Math.abs(hit!.y - f.y) - f.l / 2) < 0.02 ? f.z0 : Infinity))) : Infinity;
      const bottom = Math.max(z0 - under, Number.isFinite(foot) ? foot : -Infinity);
      const low = Math.max(bottom, z0 - (p.begel_from ?? 0));
      const span = topC - low;
      const above = partOf(p, 'Stek kolom');
      const bend = partOf(p, 'Tekukan atas');
      // Batang lantai atas berdampingan dengan stek dari bawah (digeser satu diameter ke dalam).
      const lap = p.kind === 'K1' && !deep && !anchor ? s.d / 1000 : 0;
      const lay = barLayout(p.kind, s, p.w, p.h, [cover[0] + lap, cover[1] + lap]);
      const c0: P3 = [hit.x, hit.y, topC - L.cover - r];
      // Arah balok di kepala kolom: tekukan ujung atas masuk ke balok itu.
      const arms = bend > 0 ? [u, v, [-u[0], -u[1], 0] as V3, [-v[0], -v[1], 0] as V3].filter((d) => inBeam(mix(c0, [d, Math.max(p.w, p.h) / 2 + bend]))) : [];
      for (const [a, b] of lay) {
        const o: P3 = mix([hit.x, hit.y, 0], [u, a], [v, b]);
        const k = Math.hypot(a, b) || 1;
        const outw: V3 = [(u[0] * a + v[0] * b) / k, (u[1] * a + v[1] * b) / k, 0];
        const inw: V3 = [-outw[0], -outw[1], 0];
        const P = (z: number, off: V3 = inw, m = 0): P3 => mix([o[0], o[1], z], [off, m]);
        if (p.kind === 'KP') {
          const bent = Math.min(L.hook, k * 1.6);
          if (under > 0) line('UTAMA', P(bottom + L.cover, inw, bent), P(bottom + L.cover), P(topC - tip0 - r));
          else line('UTAMA', P(z0), P(topC - tip0 - r), P(topC - tip0 - r, inw, bent));
          if (p.stek) {
            // Stek: hak + bagian yang tertanam di sloof/balok, sisanya berdampingan dengan tulangan kolom.
            const bury = p.bury ?? 0;
            const [q0, dak] = [L.hook + bury, slabUnder(hit.x, hit.y, hit.z0)];
            const q = (z: number, m = 0): P3 => mix(P(z, inw, s.d / 1000), [outw, m]);
            line('STEK', q(z0 - dak - bury + L.cover, L.hook), q(z0 - dak - bury + L.cover), q(z0 - dak + p.stek - q0));
          }
          continue;
        }
        // Ujung anchorage tetap di dalam cakar ayam (kolom di tepi cakar: ditekuk ke arah lain).
        const tip = (d: V3) => [o[0] + d[0] * anchor, o[1] + d[1] * anchor];
        const inFoot = (q: number[]) => feet.some(({ solid: f }) => f.type === 'obox' && Math.max(Math.abs(q[0] - f.x) - f.w / 2, Math.abs(q[1] - f.y) - f.l / 2) < 0);
        const neg = (d: V3): V3 => [-d[0], -d[1], 0];
        const lead = !deep ? outw : [outw, u, v, neg(u), neg(v), inw].filter((d) => inFoot(tip(d))).sort((d, e) => e[0] * outw[0] + e[1] * outw[1] - d[0] * outw[0] - d[1] * outw[1])[0] ?? outw;
        const zb = anchor > 0 ? bottom + (deep ? 0.05 : -0.1) : bottom + (under > 0 ? L.cover : 0);
        const zt = above > 0 ? topC + above : topC - L.cover - r;
        const to = arms.length ? arms.reduce((m, d) => (d[0] * outw[0] + d[1] * outw[1] > m[0] * outw[0] + m[1] * outw[1] ? d : m)) : inw;
        const head = bend > 0 ? [P(zt), P(zt, to, arms.length ? bend : Math.min(bend, k * 1.6))] : [P(zt)];
        if (anchor > 0) line('UTAMA', P(zb + L.hook, lead, anchor), P(zb, lead, anchor), P(zb), ...head);
        else line('UTAMA', P(zb, inw, Math.min(L.hook, k * 1.6)), P(zb), ...head);
      }
      const n = Math.max(1, Math.round((p.begel * span) / p.len));
      stirrups(bars, n, (i) => [hit!.x, hit!.y, low + ((i + 0.5) * span) / n], u, v, p.w, p.h, cover, p.spans[0].d / 1000, L.begel_hook);
      out.push({ kind: p.kind, floor: p.floor, ...(deep ? { deep: true } : {}), bars });
      continue;
    }
    const [a, b] = [p.a, p.b];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [e0, e1] = p.ends ?? [0, 0];
    if (len < 0.02) continue;
    const u: V3 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, 0];
    const v: V3 = [-u[1], u[0], 0];
    const hang = p.kind === 'GANTUNG';
    // Beton di atas as yang sama dan searah.
    const mates = (p.kind === 'SLOOF' ? sloofs : beams).filter((it) => (p.kind === 'SLOOF' || it.floor === p.floor) && (!hang || !!it.hang) && Math.abs(dirOf(it)[0] * u[1] - dirOf(it)[1] * u[0]) < 0.03);
    const topAt = (t: number): number | null => {
      let best: { z: number; s: number } | null = null;
      for (const it of mates) {
        const z = zAtPoint(it, a[0] + u[0] * t, a[1] + u[1] * t);
        const sc = z ? Math.abs(z[1] - z[0] - p.h) + (p.kind === 'RING' && it.sub !== 'RING' ? 0.05 : 0) : 9;
        if (z && (!best || sc < best.s - 1e-6)) best = { z: z[1], s: sc };
      }
      return best ? best.z : null;
    };
    // Ketinggian sepanjang balok; berubah di sloof ruangan yang lebih rendah.
    const N = Math.max(4, Math.ceil(len / 0.1));
    const tops = Array.from({ length: N }, (_, i) => topAt(((i + 0.5) * len) / N));
    const first = tops.find((z) => z != null);
    if (first == null) continue;
    let cur = first;
    const zTop = tops.map((z) => (cur = z ?? cur));
    const at = (t: number, x: number, z: number, i = Math.max(0, Math.min(N - 1, Math.floor((t / len) * N)))): P3 => [a[0] + u[0] * t + v[0] * x, a[1] + u[1] * t + v[1] * x, zTop[i] - p.h / 2 + z];
    for (const [x, z] of barLayout(p.kind, s, p.w, p.h, cover)) {
      const d = Math.min(L.hook, p.h - 2 * cover[1]) * (z > 0.001 ? -1 : 1);
      const run: P3[] = [at(-e0, x, z + d, 0), at(-e0, x, z, 0)];
      for (let i = 1; i < N; i++) if (Math.abs(zTop[i] - zTop[i - 1]) > 0.005) run.push(at((i * len) / N, x, z, i - 1), at((i * len) / N, x, z, i));
      run.push(at(len + e1, x, z, N - 1), at(len + e1, x, z + d, N - 1));
      line('UTAMA', ...run);
    }
    for (const q of p.spans) stirrups(bars, q.begel, (i) => at(q.from + ((i + 0.5) * q.len) / q.begel, 0, 0), v, UP, p.w, p.h, cover, q.d / 1000, L.begel_hook);
    out.push({ kind: p.kind, floor: p.kind === 'SLOOF' ? GROUND : p.floor, ...(p.slab ? { slab: true } : {}), bars });
  }
  // Pelat: anyaman dua arah di dalam cakar ayam & dak; topian: lihat cantileverBars.
  const mat = (kind: 'CAKAR' | 'DAK', floor: number, poly: Pt[], holes: Pt[][], u: Pt, zs: [number, number], dz: (x: number, y: number) => number = () => 0) => {
    const s = rebarSpec(site, kind);
    const [r, rb] = [s.d / 2000, s.begel_d / 2000];
    const hook = hookLen(site, s.d);
    const bars: Rebar3Cage['bars'] = [];
    // Cakar ayam: anyaman bawah menekuk ke atas (mangkok), anyaman atas menekuk ke bawah (penutup), setinggi pelatnya.
    const cup = kind === 'CAKAR';
    const h = cup ? Math.max(0.03, zs[1] - zs[0] - 2 * L.cover - s.d / 1000) : Math.min(hook, zs[1] - zs[0] - 2 * L.cover);
    for (let i = 0; i < Math.max(1, Math.min(2, s.n)); i++) {
      const up = i === 1;
      const e = up ? -1 : 1;
      const z = up ? zs[1] - L.cover : zs[0] + L.cover;
      const run = (type: Rebar3Type, dir: Pt, step: number, zz: number, rr: number) => {
        // Kaki penutup di samping kaki mangkok, tidak bertumpuk.
        const o = cup ? (up ? 1 : -1) * rr : 0;
        for (const [a0, b0] of meshLines(poly, holes, dir, step, L.cover + (cup ? s.d / 1000 : 0))) {
          const [a, b]: Pt[] = [a0, b0].map(([x, y]): Pt => [x - dir[1] * o, y + dir[0] * o]);
          const P = (q: Pt, k = 0): P3 => [q[0], q[1], zz + dz(q[0], q[1]) + k * e];
          if (h > 0.01) bars.push({ type, a: P(a, h), b: P(a), r: rr }, { type, a: P(b), b: P(b, h), r: rr });
          if (cup && hook > 0) {
            const k = Math.min(hook, 0.4 * Math.hypot(b[0] - a[0], b[1] - a[1]));
            bars.push({ type, a: P(a, h), b: P([a[0] + dir[0] * k, a[1] + dir[1] * k], h), r: rr }, { type, a: P(b, h), b: P([b[0] - dir[0] * k, b[1] - dir[1] * k], h), r: rr });
          }
          bars.push({ type, a: P(a), b: P(b), r: rr });
        }
      };
      run('UTAMA', u, s.begel_s, z + e * r, r);
      run('BEGEL', [-u[1], u[0]], s.begel_s, z + e * (2 * r + rb), rb);
    }
    if (bars.length) out.push({ kind, floor, bars });
  };
  for (const { solid: f } of feet) {
    if (f.type !== 'obox') continue;
    const g = (f.rot * Math.PI) / 180;
    const [u, v]: Pt[] = [[Math.cos(g), Math.sin(g)], [-Math.sin(g), Math.cos(g)]];
    const c = (a: number, b: number): Pt => [f.x + (u[0] * a * f.w) / 2 + (v[0] * b * f.l) / 2, f.y + (u[1] * a * f.w) / 2 + (v[1] * b * f.l) / 2];
    mat('CAKAR', GROUND, [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], [], u, [f.z0, f.z1]);
  }
  const nth = new Map<string, number>();
  const plates = topianRebar(site);
  for (const it of items) {
    const q = it.solid;
    if (q.type !== 'prism' || !isSlab3(site, it, lowest)) continue;
    if (it.kind === 'TOPIAN') {
      const i = nth.get(it.cant ?? '') ?? 0;
      nth.set(it.cant ?? '', i + 1);
      const t = plates.find((x) => x.key === it.cant && x.i === i);
      if (t?.bars.length) out.push({ kind: 'TOPIAN', floor: it.floor, bars: t.bars.flatMap((b) => b.pts.slice(1).map((p, k) => ({ type: b.role === 'BAGI' ? ('BEGEL' as const) : ('UTAMA' as const), a: [b.pts[k][0], b.pts[k][1], b.pts[k][2] + q.z0] as P3, b: [p[0], p[1], p[2] + q.z0] as P3, r: b.d / 2000 }))) });
      continue;
    }
    const [xs, ys] = [q.poly.map((p) => p[0]), q.poly.map((p) => p[1])];
    const short: Pt = Math.max(...xs) - Math.min(...xs) <= Math.max(...ys) - Math.min(...ys) ? [1, 0] : [0, 1];
    mat('DAK', it.floor, q.poly, q.holes || [], short, [q.z0, q.z0 + slabOf(site)], (x, y) => tiltAt(q.tilt, x, y));
  }
  // Pelat samping kantilever: tulangan utama mendatar dari dinding ke ujung, tulangan bagi tegak.
  for (const it of items) {
    const q = it.solid;
    if (it.kind !== 'TOPIAN' || q.type !== 'hexa') continue;
    const s = rebarSpec(site, 'TOPIAN');
    const step = Math.max(0.05, s.begel_s);
    const bars: Rebar3Cage['bars'] = [];
    const half = (a: readonly number[], b: readonly number[]): P3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const mix2 = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    // Bidang tengah tebal pelat: [dinding bawah, ujung bawah, ujung atas, dinding atas].
    const [wb, fb, ft, wt] = [half(q.bot[0], q.bot[1]), half(q.bot[3], q.bot[2]), half(q.top[3], q.top[2]), half(q.top[0], q.top[1])];
    const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) || 1;
    const H = dist(wb, wt);
    const D = Math.max(dist(wb, fb), dist(wt, ft));
    const n = Math.max(1, Math.floor((H - 2 * L.cover) / step));
    for (let i = 0; i <= n; i++) {
      const k = (L.cover + ((H - 2 * L.cover) * i) / n) / H;
      const [a, b] = [mix2(wb, wt, k), mix2(fb, ft, k)];
      bars.push({ type: 'UTAMA', a, b: mix2(a, b, 1 - L.cover / dist(a, b)), r: s.d / 2000 });
    }
    const m = Math.max(1, Math.floor((D - 2 * L.cover) / step));
    for (let i = 0; i <= m; i++) {
      const k = (L.cover + ((D - 2 * L.cover) * i) / m) / D;
      const [a, b] = [mix2(wb, fb, k), mix2(wt, ft, k)];
      bars.push({ type: 'BEGEL', a: mix2(a, b, L.cover / dist(a, b)), b: mix2(a, b, 1 - L.cover / dist(a, b)), r: s.begel_d / 2000 });
    }
    out.push({ kind: 'TOPIAN', floor: it.floor, bars });
  }
  const bases = floorBases(site);
  // Lisplang beton: tulangan tegak di tengah tebalnya dengan stek ke balok, lalu tulangan bagi memanjang.
  for (const g of lispOn(site)) {
    const z = bases.get(g.floor);
    if (z == null) continue;
    const s = rebarSpec(site, 'LISPLANG');
    const step = Math.max(0.05, s.begel_s);
    const [r, rb] = [s.d / 2000, s.begel_d / 2000];
    const bars: Rebar3Cage['bars'] = [];
    const [lo, hi] = [z + g.z0 + L.cover, z + g.z1 - L.cover];
    const at = (i: number, d: number): Pt => [g.nodes[i].q[0] + g.nodes[i].m[0] * d, g.nodes[i].q[1] + g.nodes[i].m[1] * d];
    for (let l = 0; l < Math.min(2, Math.max(1, s.n)); l++) {
      const d = s.n > 1 ? (l ? L.cover : g.t - L.cover) : g.t / 2;
      for (let i = 0; i + 1 < g.nodes.length; i++) {
        const [a, b] = [at(i, d), at(i + 1, d)];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.06) continue;
        const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        const w: Pt = [-u[1], u[0]];
        const k = w[0] * g.n[0] + w[1] * g.n[1] < 0 ? 1 : -1;
        const n = Math.max(1, Math.floor((len - 2 * L.cover) / step + 1e-6) + 1);
        const zs = Math.max(lo + 0.02, Math.min(hi, z + g.dak - L.cover));
        for (let j = 0; j < n; j++) {
          const t = len / 2 + (j - (n - 1) / 2) * step;
          const p: Pt = [a[0] + u[0] * t, a[1] + u[1] * t];
          bars.push({ type: 'UTAMA', a: [p[0], p[1], lo], b: [p[0], p[1], hi], r });
          if (!l) bars.push({ type: 'UTAMA', a: [p[0], p[1], zs], b: [p[0] + w[0] * k * 0.2, p[1] + w[1] * k * 0.2, zs], r });
        }
        const m = Math.max(1, Math.floor((hi - lo) / step + 1e-6) + 1);
        for (let j = 0; j < m; j++) {
          const h = (lo + hi) / 2 + (j - (m - 1) / 2) * step;
          bars.push({ type: 'BEGEL', a: [a[0], a[1], h], b: [b[0], b[1], h], r: rb });
        }
      }
    }
    if (bars.length) out.push({ kind: 'LISPLANG', floor: g.floor, bars });
  }
  for (const t of site.stairs || []) {
    const f = t.floor ?? 1;
    const z = bases.get(f);
    const list = z == null ? [] : stairRebar(site, t);
    if (list.length) out.push({ kind: 'TANGGA', floor: f, bars: list.flatMap((b) => b.pts.slice(1).map((p, i) => ({ type: b.role === 'BAGI' ? ('BEGEL' as const) : b.role, a: [b.pts[i][0], b.pts[i][1], b.pts[i][2] + z!] as P3, b: [p[0], p[1], p[2] + z!] as P3, r: b.d / 2000 }))) });
  }
  return out.map((c) => (c.floor !== GROUND && c.floor < lowest ? { ...c, floor: lowest } : c));
}
