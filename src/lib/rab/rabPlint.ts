/**
 * Revisi 14 Des: plint (rumus baru).
 *
 * - Ruangan: muka DALAM dinding (as digeser ½ tebal dinding ke dalam; ukuran gross = 1 tebal), sisi Terbuka &
 *   segmen dinding yang dibuka tidak dihitung, dikurangi lebar pintu (milik ruangan ini maupun pintu tembus dari ruangan
 *   sebelah). Kamar mandi / WC tidak berplint (memakai keramik dinding). Area hanya Balkon & Rooftop.
 * - Parapet: Sisi Terbuka bertipe PARAPET mendapat plint di muka dalam parapet sepanjang parapet.
 * - Tangga: tiap tepi anak tangga / bordes yang menempel dinding: panjang injakan (+ tinggi optrede untuk anak tangga).
 * - User bisa menghapus segmen otomatis (plint_removed) dan menambah plint manual (plint_added).
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, layoutSite, placeOpenings, roomPolyOf, type PlacedOpening, type Prim, type Rect } from './rabPlan';
import { linePoint, sideFromTo, type Pt } from './rabGeom';
import { roomOpenIntervals, subtractIntervals } from './rabRooms';
import { resolveFinish } from './rabFinishing';
import { stairGeometry } from './rabStairs';
import { isGrossDims } from './rabWallDefaults';

export type PlintSrc = 'ROOM' | 'PARAPET' | 'STAIR' | 'MANUAL';
export interface PlintSeg {
  key: string;
  floor: number;
  src: PlintSrc;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Panjang plint (m); tangga = injakan + optrede. */
  len: number;
  room_id?: string;
  stair_id?: string;
  manual_id?: string;
  removed?: boolean;
  label: string;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const isWetRoom = (name: string) => /kamar mandi|\bkm\b|wc|toilet/i.test(name || '');
const segKey = (floor: number, a: Pt, b: Pt) => {
  const c = (v: number) => Math.round(v * 100);
  const [p, q] = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]) ? [a, b] : [b, a];
  return `${floor}:${c(p[0])},${c(p[1])}-${c(q[0])},${c(q[1])}`;
};

/** Ruangan yang diberi plint. */
export function plintRoom(r: RabRoom): boolean {
  if (isWetRoom(r.name)) return false;
  if (r.area) return r.area.kind === 'BALKON' || r.area.kind === 'ROOFTOP';
  return true;
}

function signedArea(poly: Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

/** Poligon muka dalam: tiap tepi digeser d ke dalam lalu dipotongkan dengan tepi tetangganya. */
export function innerPoly(poly: Pt[], d: number): Pt[] {
  const N = poly.length;
  if (N < 3 || !(d > 0)) return poly;
  const ccw = signedArea(poly) > 0;
  const lines = poly.map((a, i) => {
    const b = poly[(i + 1) % N];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    // Normal ke dalam: CCW (y ke bawah di layar tetap konsisten dengan tanda luas) → kiri dari arah tepi.
    const n: Pt = ccw ? [-u[1], u[0]] : [u[1], -u[0]];
    return { p: [a[0] + n[0] * d, a[1] + n[1] * d] as Pt, u };
  });
  return poly.map((_, i) => {
    const l1 = lines[(i - 1 + N) % N];
    const l2 = lines[i];
    const den = l1.u[0] * l2.u[1] - l1.u[1] * l2.u[0];
    // Titik di tengah dinding lurus: setelah diputar arahnya beda sepersekian mm, jadi tetap dianggap lurus.
    if (Math.abs(den) < 2e-3) return l2.p;
    const t = ((l2.p[0] - l1.p[0]) * l2.u[1] - (l2.p[1] - l1.p[1]) * l2.u[0]) / den;
    return [l1.p[0] + l1.u[0] * t, l1.p[1] + l1.u[1] * t] as Pt;
  });
}

const proj = (A: Pt, u: Pt, P: Pt) => (P[0] - A[0]) * u[0] + (P[1] - A[1]) * u[1];
const perp = (A: Pt, u: Pt, P: Pt) => Math.abs((P[0] - A[0]) * u[1] - (P[1] - A[1]) * u[0]);

function openingEnds(op: PlacedOpening): [Pt, Pt] {
  const ang = op.ang ?? (op.o === 'V' ? 90 : 0);
  return [linePoint(op.o, op.c, op.a, ang), linePoint(op.o, op.c, op.b, ang)];
}

/** Semua segmen plint otomatis + manual di satu lantai (termasuk yang dihapus, ditandai removed). */
export function plintSegments(site: RabSiteModel, floor: number, pos: Map<string, Rect> = layoutSite(site)): PlintSeg[] {
  const out: PlintSeg[] = [];
  const t = drawWallT(site);
  const dIn = isGrossDims(site) ? t : t / 2;
  const removed = new Set(site.plint_removed || []);
  // Revisi 15 Des: jendela yang mepet lantai juga memotong plint.
  const doors = placeOpenings(site, pos).filter((o) => o.type.kind === 'PINTU' || o.type.kind === 'PAGAR' || (o.type.kind === 'JENDELA' && o.type.to_floor));
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  const floorRooms = new Set(rooms.map((r) => r.id));
  const stairFoot: Pt[][] = (site.stairs || [])
    .filter((st) => (st.floor ?? 1) === floor && !st.view_only)
    .flatMap((st) => stairGeometry(st).footprint);
  const wallEdges: { A: Pt; B: Pt }[] = [];
  for (const r of rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    const N = poly.length;
    r.sides.forEach((sd, i) => {
      if (sd === 'TERBUKA') return;
      const [ia, ib] = sideFromTo(N, i);
      if (poly[ia] && poly[ib]) wallEdges.push({ A: poly[ia], B: poly[ib] });
    });
    if (!plintRoom(r)) continue;
    const inner = innerPoly(poly, dIn);
    r.sides.forEach((sd, i) => {
      const [ia, ib] = sideFromTo(N, i);
      const A = poly[ia];
      const B = poly[ib];
      const A2 = inner[ia];
      const B2 = inner[ib];
      if (!A || !B || !A2 || !B2) return;
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (!(L > 0.05)) return;
      const u: Pt = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      const tA = proj(A, u, A2);
      const tB = proj(A, u, B2);
      const at = (s: number): Pt => [A2[0] + u[0] * (s - tA), A2[1] + u[1] * (s - tA)];
      const push = (src: PlintSrc, ivs: [number, number][], label: string) => {
        for (const [a0, b0] of ivs) {
          const a = a0 <= 1e-6 ? tA : a0;
          const b = b0 >= L - 1e-6 ? tB : b0;
          if (!(b - a > 0.01)) continue;
          const P = at(a);
          const Q = at(b);
          const key = segKey(floor, P, Q);
          out.push({ key, floor, src, x1: r3(P[0]), y1: r3(P[1]), x2: r3(Q[0]), y2: r3(Q[1]), len: r3(b - a), room_id: r.id, removed: removed.has(key), label });
        }
      };
      if (sd === 'TERBUKA') {
        const f = resolveFinish(site, r.open_edges?.[i]);
        if (f?.kind !== 'PARAPET') return;
        const from = Math.max(0, Number(f.from) || 0);
        const len = f.len != null && Number(f.len) > 0 ? Number(f.len) : L - from;
        push('PARAPET', [[from, Math.min(L, from + len)]], `${r.name} · parapet`);
        return;
      }
      let ivs: [number, number][] = subtractIntervals([[0, L]], roomOpenIntervals(r, i, L));
      const cut: [number, number][] = [];
      for (const op of doors) {
        // Revisi 15 Des: pintu di dinding sharing memotong plint di KEDUA ruangan, siapa pun pemilik pintunya.
        if (op.room_id !== r.id && op.through !== r.id && !floorRooms.has(op.room_id)) continue;
        const [P, Q] = openingEnds(op);
        if (perp(A, u, P) > t + 0.05 || perp(A, u, Q) > t + 0.05) continue;
        const p1 = proj(A, u, P);
        const p2 = proj(A, u, Q);
        const lo = Math.max(0, Math.min(p1, p2));
        const hi = Math.min(L, Math.max(p1, p2));
        if (hi - lo > 0.01) cut.push([lo, hi]);
      }
      // Tapak tangga yang menempel dinding ini menutup plint lantai (diganti plint tangga).
      for (const fp of stairFoot) {
        const near = fp.filter((q) => perp(A, u, q) <= dIn + 0.12);
        if (near.length < 2) continue;
        const ts = near.map((q) => proj(A, u, q));
        const lo = Math.max(0, Math.min(...ts));
        const hi = Math.min(L, Math.max(...ts));
        if (hi - lo > 0.01) cut.push([lo, hi]);
      }
      if (cut.length) ivs = subtractIntervals(ivs, cut);
      push('ROOM', ivs, r.name);
    });
  }

  // Tangga: tepi yang menempel dinding (as dinding dalam jarak ½ tebal + 12 cm, sejajar).
  for (const st of site.stairs || []) {
    if ((st.floor ?? 1) !== floor || st.view_only || st.plint === 'NONE') continue;
    const g = stairGeometry(st);
    const near = t / 2 + 0.12;
    for (const pc of g.pieces) {
      const P = pc.poly;
      for (let k = 0; k < P.length; k++) {
        const a = P[k];
        const b = P[(k + 1) % P.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!(len > 0.05)) continue;
        const ue: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const hit = wallEdges.some((w) => {
          const WL = Math.hypot(w.B[0] - w.A[0], w.B[1] - w.A[1]) || 1;
          const uw: Pt = [(w.B[0] - w.A[0]) / WL, (w.B[1] - w.A[1]) / WL];
          if (Math.abs(ue[0] * uw[1] - ue[1] * uw[0]) > 0.05) return false;
          const s = proj(w.A, uw, mid);
          return s > -0.01 && s < WL + 0.01 && perp(w.A, uw, mid) <= near;
        });
        if (!hit) continue;
        const rise = pc.kind === 'BORDES' ? 0 : g.riser;
        const key = segKey(floor, a, b);
        out.push({ key, floor, src: 'STAIR', x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]), len: r3(len + rise), stair_id: st.id, removed: removed.has(key), label: `${st.name || 'Tangga'}` });
      }
    }
  }

  for (const m of site.plint_added || []) {
    if (m.floor !== floor) continue;
    const len = Math.hypot(m.x2 - m.x1, m.y2 - m.y1);
    out.push({ key: `m:${m.id}`, floor, src: 'MANUAL', x1: m.x1, y1: m.y1, x2: m.x2, y2: m.y2, len: r3(len), manual_id: m.id, label: 'Plint manual' });
  }
  return out;
}

export interface PlintSummary {
  total: number;
  room: number;
  parapet: number;
  stair: number;
  manual: number;
  removed: number;
  byRoom: Map<string, number>;
}

/** Total plint (m') semua lantai, dikali jumlah unit kembar per ruangan bila ada. */
export function plintSummary(site: RabSiteModel, opts: { floor?: number | null; roomIds?: Set<string> | null } = {}): PlintSummary {
  const pos = layoutSite(site);
  const floors = [...new Set([...site.rooms.map((r) => floorKey(r)), ...(site.stairs || []).map((s) => s.floor ?? 1), ...(site.plint_added || []).map((m) => m.floor)])];
  const sum: PlintSummary = { total: 0, room: 0, parapet: 0, stair: 0, manual: 0, removed: 0, byRoom: new Map() };
  const unitOf = (id?: string) => {
    const r = id ? site.rooms.find((x) => x.id === id) : undefined;
    const ut = r?.unit_type_id ? (site.unit_types || []).find((u) => u.id === r.unit_type_id) : undefined;
    return ut ? Math.max(1, Number(ut.count) || 1) : 1;
  };
  for (const f of floors) {
    if (opts.floor != null && f !== opts.floor) continue;
    for (const s of plintSegments(site, f, pos)) {
      if (s.removed) {
        sum.removed += s.len;
        continue;
      }
      if (opts.roomIds && (!s.room_id || !opts.roomIds.has(s.room_id))) continue;
      const v = s.len * unitOf(s.room_id);
      sum.total += v;
      if (s.src === 'ROOM') sum.room += v;
      else if (s.src === 'PARAPET') sum.parapet += v;
      else if (s.src === 'STAIR') sum.stair += v;
      else sum.manual += v;
      if (s.room_id) sum.byRoom.set(s.room_id, (sum.byRoom.get(s.room_id) || 0) + v);
    }
  }
  return sum;
}

/** Gambar plint (layer PLINT) untuk filter Tampilan → Plint. */
export function plintPrims(site: RabSiteModel, floor: number, pos?: Map<string, Rect>): Prim[] {
  return plintSegments(site, floor, pos)
    .filter((s) => !s.removed)
    .map((s) => ({ k: 'L', layer: 'PLINT', x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, w: 2 }) as Prim);
}
