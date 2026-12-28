/**
 * Revisi 16 Des: Tampak bangunan (Utara / Selatan / Timur / Barat) dengan atap bermotif material yang dipilih.
 * Gambar sederhana: massa tiap lantai (per ruangan), dak, dinding/parapet rooftop, dinding kuda-kuda dan bidang atap.
 * Bidang atap digambar dari jauh ke dekat (painter) sehingga bidang belakang tertutup bidang depan.
 */
import type { RabRoom, RabSiteModel, RoofMaterialKind, RoofMatRef } from '@/types/rab';
import { floorKey, layoutSite, roomPolyOf } from './rabPlan';
import { kudaVoid, rooftopRooms, voidBox } from './rabRooftop';
import { isRooftopRoom, kudaWallH, roofOf } from './rabRooftopIds';
import { planeMat, roofPlanesOf, widthAt, type RoofPlane } from './rabRoofMaterial';
import { sideFromTo, type Pt } from './rabGeom';
import { tileLine } from './rabRoofTiles';

export type ElevView = 'S' | 'U' | 'T' | 'B';

export interface ElevPoly {
  pts: [number, number][];
  fill: string;
  stroke: string;
  opacity?: number;
  kind: 'WALL' | 'SLAB' | 'PARAPET' | 'KUDA' | 'ROOF';
}
export interface ElevLine {
  a: [number, number];
  b: [number, number];
  c: string;
  w: number;
  /** Revisi 3D 17 Des: urutan gambar (indeks poligon saat garis dibuat) — untuk dipotong poligon di depannya. */
  z?: number;
}
export interface Elevation {
  polys: ElevPoly[];
  lines: ElevLine[];
  labels: { x: number; y: number; text: string }[];
  h0: number;
  h1: number;
  vMax: number;
}

export const ROOF_COLOR: Record<RoofMaterialKind | 'NONE', { fill: string; line: string; opacity?: number }> = {
  GENTENG_BETON: { fill: '#94a3b8', line: '#475569' },
  GENTENG_TANAH_LIAT: { fill: '#c2410c', line: '#7c2d12' },
  UPVC: { fill: '#e2e8f0', line: '#64748b' },
  SPANDEK: { fill: '#64748b', line: '#1e293b' },
  ZINCALUME: { fill: '#cbd5e1', line: '#475569' },
  GENTENG_KERAMIK: { fill: '#a8472c', line: '#6b2a1a' },
  GENTENG_METAL: { fill: '#991b1b', line: '#450a0a' },
  KACA_MEMBRAN: { fill: '#bae6fd', line: '#0369a1', opacity: 0.6 },
  POLIKARBONAT: { fill: '#d9f99d', line: '#4d7c0f', opacity: 0.7 },
  NONE: { fill: '#e2e8f0', line: '#94a3b8' },
};

/** Warna atap yang digambar: warna pilihan sendiri, atau bawaan jenis materialnya. */
export function roofColorOf(m?: RoofMatRef): { fill: string; line: string; opacity?: number } {
  const base = ROOF_COLOR[m?.roof_kind || 'NONE'];
  return m?.color && /^#[0-9a-f]{6}$/i.test(m.color) ? { ...base, fill: m.color, line: tileLine(m.color) } : base;
}

const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

/** Proyeksi denah → (horizontal tampak, kedalaman; makin besar makin dekat ke penonton). */
function projector(view: ElevView): (p: Pt) => { h: number; d: number } {
  switch (view) {
    case 'S':
      return (p) => ({ h: p[0], d: p[1] });
    case 'U':
      return (p) => ({ h: -p[0], d: -p[1] });
    case 'T':
      return (p) => ({ h: -p[1], d: p[0] });
    default:
      return (p) => ({ h: p[1], d: -p[0] });
  }
}

function floorHeights(site: RabSiteModel): { base: Map<number, number>; height: Map<number, number>; slab: number } {
  const fl = [...new Set(site.rooms.map(floorKey))].sort((a, b) => a - b);
  const slab = Number(site.structure?.slab_t) || 0.12;
  const base = new Map<number, number>();
  const height = new Map<number, number>();
  let z = 0;
  for (const f of fl) {
    const hs = site.rooms.filter((r) => floorKey(r) === f && !r.area).map((r) => Number(r.height) || 0);
    const h = hs.length ? Math.max(...hs) : 3;
    base.set(f, z);
    height.set(f, h);
    z += h + slab;
  }
  return { base, height, slab };
}

/** Tinggi dinding/parapet tertinggi ruangan rooftop (m). */
function rooftopEdgeH(r: RabRoom): number {
  let h = 0;
  const N = r.sides.length;
  for (let i = 0; i < N; i++) {
    const e = r.open_edges?.[i];
    if (e) h = Math.max(h, num(e.h_custom ?? e.h, 1));
    else if (r.sides[i] !== 'TERBUKA') h = Math.max(h, num(r.side_h?.[i], num(r.height, 1)));
  }
  return h;
}

export function buildElevation(site: RabSiteModel, view: ElevView): Elevation {
  const pos = layoutSite(site);
  const P = projector(view);
  const { base, height, slab } = floorHeights(site);
  const polys: ElevPoly[] = [];
  const lines: ElevLine[] = [];
  const labels: Elevation['labels'] = [];
  let h0 = Infinity;
  let h1 = -Infinity;
  let vMax = 0;
  const span = (pts: Pt[]) => {
    const hs = pts.map((q) => P(q).h);
    return [Math.min(...hs), Math.max(...hs)] as const;
  };
  const rect = (a: number, b: number, v0: number, v1: number, fill: string, stroke: string, kind: ElevPoly['kind']) => {
    polys.push({ pts: [[a, v0], [b, v0], [b, v1], [a, v1]], fill, stroke, kind });
    h0 = Math.min(h0, a);
    h1 = Math.max(h1, b);
    vMax = Math.max(vMax, v1);
  };
  const rtFloor = site.rooftop?.floor;
  // Revisi 3D 17 Des: lantai rooftop digambar dengan urutan kedalaman (jauh → dekat) bersama bidang atap,
  // sehingga dinding/parapet di depan atap (mis. sisi selatan) menutup atap di belakangnya.
  const deferred: { d: number; draw: () => void }[] = [];
  // Massa lantai (ruangan diurutkan jauh → dekat).
  const rooms = site.rooms
    .filter((r) => !r.view_hidden && pos.get(r.id))
    .map((r) => ({ r, poly: roomPolyOf(r, pos.get(r.id)!) }))
    .sort((a, b) => Math.max(...a.poly.map((q) => P(q).d)) - Math.max(...b.poly.map((q) => P(q).d)));
  for (const { r, poly } of rooms) {
    const f = floorKey(r);
    const z = base.get(f) ?? 0;
    const [a, b] = span(poly);
    if (rtFloor != null && f === rtFloor) {
      if (isRooftopRoom(site, r)) {
        // Per sisi: tinggi dinding/parapet sisi itu, kedalaman = titik tengah sisi.
        const N = poly.length;
        for (let i = 0; i < N; i++) {
          const e = r.open_edges?.[i];
          const eh = e ? num(e.h_custom ?? e.h, 1) : r.sides[i] !== 'TERBUKA' ? num(r.side_h?.[i], num(r.height, 1)) : 0;
          if (!(eh > 0)) continue;
          const [ia, ib] = sideFromTo(N, i);
          const A = poly[ia];
          const B = poly[ib];
          if (!A || !B) continue;
          const [ha, hb] = span([A, B]);
          if (hb - ha < 0.01) continue;
          const d = (P(A).d + P(B).d) / 2;
          deferred.push({ d, draw: () => rect(ha, hb, z, z + eh, '#f1f5f9', '#64748b', 'PARAPET') });
        }
      } else {
        const d = Math.max(...poly.map((q) => P(q).d));
        deferred.push({ d, draw: () => rect(a, b, z, z + num(r.height, 3), r.area ? '#f8fafc' : '#f1f5f9', '#64748b', 'WALL') });
      }
      continue;
    }
    const h = r.area ? num(r.height, 0) : height.get(f) ?? num(r.height, 3);
    if (h <= 0) continue;
    rect(a, b, z, z + h, '#f8fafc', '#475569', 'WALL');
    if (r.slab !== false && !r.area) rect(a, b, z + h, z + h + slab, '#cbd5e1', '#475569', 'SLAB');
  }
  // Rooftop: dinding kuda-kuda + bidang atap.
  for (const r of rooftopRooms(site)) {
    const rc = pos.get(r.id);
    const roof = roofOf(site, r);
    if (!rc || !roof) continue;
    const z = base.get(floorKey(r)) ?? 0;
    const kv = kudaVoid(r);
    let eaveZ = z + num(r.height, 1);
    if (kv) {
      const b = voidBox(kv);
      const pts: Pt[] = [
        [rc.x + b.x, rc.y + b.y],
        [rc.x + b.x + b.w, rc.y + b.y + b.l],
      ];
      const [a, c] = span([pts[0], pts[1], [pts[0][0], pts[1][1]], [pts[1][0], pts[0][1]]]);
      const kh = kudaWallH(kv);
      const kd = Math.max(P(pts[0]).d, P(pts[1]).d);
      if (kh > 0) deferred.push({ d: kd, draw: () => rect(a, c, z, z + kh, '#e2e8f0', '#475569', 'KUDA') });
      eaveZ = z + kh;
    }
    const planes = roofPlanesOf(site, r, pos)
      .filter((p) => !p.approx)
      .map((p) => ({ p, d: depthOf(p, P) }))
      .sort((a, b) => a.d - b.d);
    const ez = eaveZ;
    for (const { p, d } of planes) deferred.push({ d, draw: () => drawPlane(p, ez) });
    const top = eaveZ + Math.max(0, ...planes.map((x) => x.p.rise));
    if (planes.length) labels.push({ x: (h0 + h1) / 2, y: top, text: `puncak +${top.toFixed(2).replace('.', ',')} m` });
    function drawPlane(p: RoofPlane, z0: number) {
      const m = planeMat(roof!, p.id);
      const col = roofColorOf(m);
      const u: Pt = p.eave > 0 ? [(p.B[0] - p.A[0]) / p.eave, (p.B[1] - p.A[1]) / p.eave] : [1, 0];
      const off = (p.eave - p.top) / 2;
      const at = (s: number, t: number): [number, number] => {
        const q: Pt = [p.A[0] + u[0] * s + p.n[0] * t, p.A[1] + u[1] * s + p.n[1] * t];
        return [P(q).h, z0 + (p.run > 0 ? (t / p.run) * p.rise : 0)];
      };
      const pts = p.top > 1e-6 ? [at(0, 0), at(p.eave, 0), at(p.eave - off, p.run), at(off, p.run)] : [at(0, 0), at(p.eave, 0), at(p.eave / 2, p.run)];
      polys.push({ pts, fill: col.fill, stroke: col.line, opacity: col.opacity, kind: 'ROOF' });
      for (const q of pts) {
        h0 = Math.min(h0, q[0]);
        h1 = Math.max(h1, q[0]);
        vMax = Math.max(vMax, q[1]);
      }
      if (!m) return;
      const k = p.run > 0 ? p.slope / p.run : 1;
      const effP = num(m.eff_p_cm) / 100;
      const effL = num(m.eff_l_cm) / 100;
      if (m.calc === 'BIJI' && effP > 0) {
        const step = effP / k;
        const n = Math.min(120, Math.floor(p.run / step));
        for (let i = 1; i <= n; i++) {
          const t = i * step;
          const w = widthAt(p, t);
          lines.push({ a: at((p.eave - w) / 2, t), b: at((p.eave + w) / 2, t), c: col.line, w: 0.6, z: polys.length });
        }
        if ((m.profile === 'S' || m.profile === 'M') && effL > 0 && p.eave / effL < 160) {
          // Genteng gelombang tersusun lurus: garis lembah menerus dari lisplang ke nok.
          for (let s = effL; s < p.eave - 0.02; s += effL) {
            const reach = off > 1e-9 ? Math.min(p.run, (Math.min(s, p.eave - s) / off) * p.run) : p.run;
            if (reach > 0.01) lines.push({ a: at(s, 0), b: at(s, reach), c: col.line, w: 0.45, z: polys.length });
          }
        } else if (effL > 0 && p.eave / effL < 160) {
          // Sambungan antar-genteng (selang-seling per baris).
          for (let i = 0; i < n; i++) {
            const t0 = i * step;
            const w = widthAt(p, t0);
            const s0 = (p.eave - w) / 2;
            for (let s = s0 + ((i % 2) * effL) / 2 + effL; s < s0 + w - 0.02; s += effL) lines.push({ a: at(s, t0), b: at(s, Math.min(p.run, t0 + step)), c: col.line, w: 0.3, z: polys.length });
          }
        }
      } else if (m.calc === 'LEMBAR' && effL > 0) {
        const n = Math.min(160, Math.floor(p.eave / effL));
        for (let j = 1; j <= n; j++) {
          const s = j * effL;
          const reach = off > 1e-9 ? Math.min(p.run, (Math.min(s, p.eave - s) / off) * p.run) : p.run;
          if (reach > 0.01) lines.push({ a: at(s, 0), b: at(s, reach), c: col.line, w: 0.6, z: polys.length });
        }
      }
    }
  }
  deferred.sort((x, y) => x.d - y.d).forEach((x) => x.draw());
  // Revisi 3D 17 Des: motif atap yang tertutup dinding/parapet di depannya dipotong (tidak tembus pandang).
  const clipped: ElevLine[] = [];
  for (const ln of lines) {
    let parts: [[number, number], [number, number]][] = [[ln.a, ln.b]];
    if (ln.z != null)
      for (let i = ln.z; i < polys.length; i++) {
        const pg = polys[i];
        if (pg.kind === 'ROOF' || pg.pts.length !== 4) continue;
        const hs = pg.pts.map((q) => q[0]);
        const vs = pg.pts.map((q) => q[1]);
        parts = parts.flatMap(([a, b]) => cutRect(a, b, Math.min(...hs), Math.max(...hs), Math.min(...vs), Math.max(...vs)));
      }
    for (const [a, b] of parts) clipped.push({ ...ln, a, b });
  }
  lines.length = 0;
  lines.push(...clipped);
  if (!Number.isFinite(h0)) {
    h0 = 0;
    h1 = 1;
  }
  return { polys, lines, labels, h0, h1, vMax };
}

function depthOf(p: RoofPlane, P: (q: Pt) => { h: number; d: number }): number {
  const mid: Pt = [(p.A[0] + p.B[0]) / 2 + (p.n[0] * p.run) / 2, (p.A[1] + p.B[1]) / 2 + (p.n[1] * p.run) / 2];
  // Bidang yang lisplangnya menghadap penonton berada di depan.
  return P(mid).d + (P([(p.A[0] + p.B[0]) / 2, (p.A[1] + p.B[1]) / 2]).d - P(mid).d) * 0.5;
}

/** Bagian ruas a→b di luar persegi [h0,h1]×[v0,v1] (Liang–Barsky). */
function cutRect(a: [number, number], b: [number, number], h0: number, h1: number, v0: number, v1: number): [[number, number], [number, number]][] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  if (!(clip(-dx, a[0] - h0) && clip(dx, h1 - a[0]) && clip(-dy, a[1] - v0) && clip(dy, v1 - a[1])) || t1 - t0 < 1e-9) return [[a, b]];
  const P = (t: number): [number, number] => [a[0] + dx * t, a[1] + dy * t];
  const out: [[number, number], [number, number]][] = [];
  if (t0 > 1e-6) out.push([a, P(t0)]);
  if (t1 < 1 - 1e-6) out.push([P(t1), b]);
  return out;
}
