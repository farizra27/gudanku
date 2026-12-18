/**
 * Revisi 10 Des malam (Grup 6 Finishing): railing tepi terbuka & tepi void.
 * - "Sisi Terbuka" ruangan: sisi tetap TERBUKA untuk hitungan dinding, ditambah RabRoom.open_edges[i].
 * - Tepi void manual: RabRoom.voids[].rail[i] (tepi = titik i → i+1).
 * - Tepi garis luar dak yang menghadap void: RabRoom.dak_rail[i].
 * Jenis: guardrail (tinggi), parapet (L × T), kaca (tebal mm, tinggi). Bisa digeser (from) dan dipendekkan (len) seperti pintu.
 */
import type { EdgeFinishKind, ParapetMat, RabEdgeFinish, RabRailingType, RabRoom, RabSiteModel } from '@/types/rab';
import { floorKey, layoutSite, roomPolyOf, type Prim, type Rect } from './rabPlan';
import { sideFromTo, type Pt } from './rabGeom';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

export const FINISH_LABEL: Record<EdgeFinishKind, string> = {
  GUARDRAIL: 'Guardrail / railing besi',
  PARAPET: 'Parapet',
  KACA: 'Railing kaca',
};

export type FinishSrc = 'SIDE' | 'VOID' | 'DAK';
export interface FinishRef {
  room_id: string;
  src: FinishSrc;
  idx: number;
  vid?: string;
}
export interface FinishEdge {
  ref: FinishRef;
  room: RabRoom;
  label: string;
  A: Pt;
  B: Pt;
  L: number;
  fin?: RabEdgeFinish;
}

/** Revisi 11 Des: tipe railing bawaan (dipakai sampai pengguna mengubah daftar tipe). */
export const DEFAULT_RAILING_TYPES: RabRailingType[] = [
  { id: 'RL-GUARD', code: 'R1', name: 'Railing besi', kind: 'GUARDRAIL', h: 1 },
  { id: 'RL-PARAPET', code: 'R2', name: 'Parapet bata', kind: 'PARAPET', w: 0.15, h: 1 },
  { id: 'RL-KACA', code: 'R3', name: 'Railing kaca', kind: 'KACA', mm: 10, h: 1 },
];

export function railingTypes(site: Pick<RabSiteModel, 'railing_types'>): RabRailingType[] {
  return site.railing_types && site.railing_types.length ? site.railing_types : DEFAULT_RAILING_TYPES;
}

/** Ukuran efektif: dari tipe (bila type_id masih ada), selain itu field tepi itu sendiri (data lama). */
export function resolveFinish(site: Pick<RabSiteModel, 'railing_types'>, f: RabEdgeFinish | undefined): RabEdgeFinish | undefined {
  if (!f) return f;
  if (!f.type_id) return f.h_custom != null ? { ...f, h: f.h_custom } : f;
  const t = railingTypes(site).find((x) => x.id === f.type_id);
  if (!t) return f.h_custom != null ? { ...f, h: f.h_custom } : f;
  return { ...f, kind: t.kind, h: f.h_custom ?? t.h, w: t.w, mm: t.mm, pmat: f.pmat ?? t.pmat };
}

/** Revisi 16 Des: material parapet efektif (tepi → tipe → DINDING). */
export const parapetMatOf = (f: Pick<RabEdgeFinish, 'pmat'> | undefined): ParapetMat => (f?.pmat === 'BETON' ? 'BETON' : 'DINDING');
export const PARAPET_MAT_LABEL: Record<ParapetMat, string> = { DINDING: 'Parapet Dinding', BETON: 'Parapet Beton' };

/** Tepi baru memakai tipe ini (geser & panjang dipertahankan). */
export const finishFromType = (t: RabRailingType, keep?: RabEdgeFinish): RabEdgeFinish => ({ kind: t.kind, type_id: t.id, ...(keep?.from != null ? { from: keep.from } : {}), ...(keep?.len != null ? { len: keep.len } : {}) });

/** Berapa tepi yang memakai tipe ini (untuk mencegah hapus tipe yang dipakai). */
export function railingTypeUse(site: RabSiteModel, id: string): number {
  let n = 0;
  const cnt = (rec?: Record<number, RabEdgeFinish>) => Object.values(rec || {}).forEach((f) => f?.type_id === id && n++);
  for (const r of site.rooms) {
    cnt(r.open_edges);
    cnt(r.dak_rail);
    (r.voids || []).forEach((v) => cnt(v.rail));
  }
  return n;
}

export const defaultFinish = (kind: EdgeFinishKind = 'GUARDRAIL'): RabEdgeFinish =>
  kind === 'PARAPET' ? { kind, w: 0.15, h: 1 } : kind === 'KACA' ? { kind, mm: 10, h: 1 } : { kind, h: 1 };

export function getFinish(r: RabRoom, ref: FinishRef): RabEdgeFinish | undefined {
  if (ref.src === 'SIDE') return r.open_edges?.[ref.idx];
  if (ref.src === 'DAK') return r.dak_rail?.[ref.idx];
  return r.voids?.find((v) => v.id === ref.vid)?.rail?.[ref.idx];
}

const setRec = (rec: Record<number, RabEdgeFinish> | undefined, i: number, f: RabEdgeFinish | undefined) => {
  const out = { ...(rec || {}) };
  if (f) out[i] = f;
  else delete out[i];
  return Object.keys(out).length ? out : undefined;
};

/** Pasang / ubah / hapus (f = undefined) finishing satu tepi. */
export function setFinish(r: RabRoom, ref: FinishRef, f: RabEdgeFinish | undefined): RabRoom {
  if (ref.src === 'SIDE') return { ...r, open_edges: setRec(r.open_edges, ref.idx, f) };
  if (ref.src === 'DAK') return { ...r, dak_rail: setRec(r.dak_rail, ref.idx, f) };
  return { ...r, voids: (r.voids || []).map((v) => (v.id === ref.vid ? { ...v, rail: setRec(v.rail, ref.idx, f) } : v)) };
}

export function distToPoly(p: Pt, poly: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    best = Math.min(best, Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)));
  }
  return best;
}

/**
 * Semua tepi yang bisa diberi finishing di satu lantai: Sisi Terbuka (yang sudah dipilih), tepi void, dan tepi garis
 * luar dak yang berada di dalam ruangan (menghadap void).
 */
export function finishEdges(site: RabSiteModel, floor: number, pos: Map<string, Rect> = layoutSite(site), onlySet = false): FinishEdge[] {
  const out: FinishEdge[] = [];
  for (const r of site.rooms) {
    if (floorKey(r) !== floor) continue;
    const rc = pos.get(r.id);
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    const N = poly.length;
    r.sides.forEach((_, i) => {
      const f = r.open_edges?.[i];
      if (!f) return;
      const [ia, ib] = sideFromTo(N, i);
      const A = poly[ia];
      const B = poly[ib];
      if (A && B) out.push({ ref: { room_id: r.id, src: 'SIDE', idx: i }, room: r, label: `${r.name} · Sisi Terbuka ${i + 1}`, A, B, L: Math.hypot(B[0] - A[0], B[1] - A[1]), fin: resolveFinish(site, f) });
    });
    (r.voids || []).forEach((v, vi) => {
      const pts = v.pts.map((q) => [rc.x + q.x, rc.y + q.y] as Pt);
      if (pts.length < 3) return;
      pts.forEach((A, i) => {
        const B = pts[(i + 1) % pts.length];
        const f = v.rail?.[i];
        if (onlySet && !f) return;
        out.push({ ref: { room_id: r.id, src: 'VOID', idx: i, vid: v.id }, room: r, label: `${r.name} · Void ${vi + 1} tepi ${v.pts[i].k}–${v.pts[(i + 1) % v.pts.length].k}`, A, B, L: Math.hypot(B[0] - A[0], B[1] - A[1]), fin: resolveFinish(site, f) });
      });
    });
    const dak = r.inner_slab_polygon || [];
    if (dak.length >= 3) {
      const pts = dak.map((q) => [rc.x + q.x, rc.y + q.y] as Pt);
      pts.forEach((A, i) => {
        const B = pts[(i + 1) % pts.length];
        const mid: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        if (distToPoly(mid, poly) < 0.05) return; // tepi dak menempel dinding ruangan, bukan tepi void
        const f = r.dak_rail?.[i];
        if (onlySet && !f) return;
        out.push({ ref: { room_id: r.id, src: 'DAK', idx: i }, room: r, label: `${r.name} · Tepi dak ${dak[i].k}–${dak[(i + 1) % dak.length].k}`, A, B, L: Math.hypot(B[0] - A[0], B[1] - A[1]), fin: resolveFinish(site, f) });
      });
    }
  }
  return out;
}

/** Ruas terpasang (setelah geser & panjang). */
export function finishSpan(e: Pick<FinishEdge, 'A' | 'B' | 'L'>, f: RabEdgeFinish): { P: Pt; Q: Pt; len: number } {
  const from = Math.min(Math.max(0, Number(f.from) || 0), e.L);
  const len = Math.max(0, Math.min(e.L - from, f.len != null && f.len > 0 ? f.len : e.L - from));
  const ux = e.L > 0 ? (e.B[0] - e.A[0]) / e.L : 0;
  const uy = e.L > 0 ? (e.B[1] - e.A[1]) / e.L : 0;
  const P: Pt = [e.A[0] + ux * from, e.A[1] + uy * from];
  const Q: Pt = [P[0] + ux * len, P[1] + uy * len];
  return { P, Q, len };
}

const L = (a: Pt, b: Pt, w?: number): Prim => ({ k: 'L', layer: 'PAGAR', x1: r3(a[0]), y1: r3(a[1]), x2: r3(b[0]), y2: r3(b[1]), ...(w ? { w } : {}) });

/** Gambar finishing tepi (layer PAGAR): guardrail = 2 garis + tiang, parapet = pita L, kaca = garis rangkap tipis + kait. */
export function finishPrims(site: RabSiteModel, floor: number, pos?: Map<string, Rect>): Prim[] {
  const out: Prim[] = [];
  for (const e of finishEdges(site, floor, pos, true)) {
    const f = e.fin!;
    const { P, Q, len } = finishSpan(e, f);
    if (len <= 0.01) continue;
    const ux = (Q[0] - P[0]) / len;
    const uy = (Q[1] - P[1]) / len;
    const nx = -uy;
    const ny = ux;
    const off = (p: Pt, d: number): Pt => [p[0] + nx * d, p[1] + ny * d];
    const at = (t: number): Pt => [P[0] + ux * t, P[1] + uy * t];
    if (f.kind === 'PARAPET') {
      const w = num(f.w, 0.15) / 2;
      out.push(L(off(P, -w), off(Q, -w), 1.6), L(off(P, w), off(Q, w), 1.6), L(off(P, -w), off(P, w)), L(off(Q, -w), off(Q, w)));
      // arsir silang tipis agar beda dengan dinding biasa
      for (let t = 0.2; t < len - 0.05; t += 0.4) out.push(L(off(at(t), -w), off(at(Math.min(len, t + 0.2)), w)));
    } else if (f.kind === 'KACA') {
      const g = 0.02;
      out.push(L(off(P, -g), off(Q, -g)), L(off(P, g), off(Q, g)), L(off(P, -0.06), off(P, 0.06), 2), L(off(Q, -0.06), off(Q, 0.06), 2));
      for (let t = 0.3; t < len - 0.1; t += 0.6) out.push(L(off(at(t), -0.05), off(at(t + 0.08), 0.05)));
    } else {
      const g = 0.035;
      out.push(L(off(P, -g), off(Q, -g)), L(off(P, g), off(Q, g)));
      const n = Math.max(1, Math.round(len / 1));
      for (let k = 0; k <= n; k++) {
        const c = at((len * k) / n);
        out.push(L(off(c, -0.06), off(c, 0.06), 2.2));
      }
    }
  }
  return out;
}

/** Revisi 16 Des: parapet dipisah Dinding (bata) & Beton. face = plester/aci = panjang × (2 × tinggi + lebar atas). */
export interface ParapetTotals {
  m3: number;
  m2: number;
  face: number;
  parts: string[];
}
export interface FinishTotals {
  guard: number;
  /** Parapet Beton (m3 = P×L×T). */
  parapet: ParapetTotals;
  /** Revisi 16 Des: Parapet Dinding (m2 bata = P×T). */
  parapetWall: ParapetTotals;
  kaca: Map<number, number>;
  guardParts: string[];
  kacaParts: string[];
}

/** Total kuantitas finishing seluruh lantai (untuk RAB). Kosong = tidak ada baris RAB. */
export function finishTotals(site: RabSiteModel, extraRooms: RabRoom[] = []): FinishTotals {
  const s2 = extraRooms.length ? { ...site, rooms: [...site.rooms, ...extraRooms] } : site;
  const pos = layoutSite(s2);
  const floors = [...new Set(s2.rooms.map(floorKey))];
  const t: FinishTotals = { guard: 0, parapet: { m3: 0, m2: 0, face: 0, parts: [] }, parapetWall: { m3: 0, m2: 0, face: 0, parts: [] }, kaca: new Map(), guardParts: [], kacaParts: [] };
  const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
  for (const fl of floors)
    for (const e of finishEdges(s2, fl, pos, true)) {
      const f = e.fin!;
      const { len } = finishSpan(e, f);
      if (len <= 0) continue;
      if (f.kind === 'GUARDRAIL') {
        t.guard += len;
        t.guardParts.push(`${e.label} ${f2(len)} m`);
      } else if (f.kind === 'PARAPET') {
        const w = num(f.w, 0.15);
        const h = num(f.h, 1);
        const k = parapetMatOf(f) === 'BETON' ? t.parapet : t.parapetWall;
        k.m3 += len * w * h;
        k.m2 += len * h;
        k.face += len * (2 * h + w);
        k.parts.push(`${e.label} ${f2(len)} × ${f2(w)} × ${f2(h)} m`);
      } else {
        const mm = Math.round(num(f.mm, 10));
        const h = num(f.h, 1);
        t.kaca.set(mm, (t.kaca.get(mm) || 0) + len * h);
        t.kacaParts.push(`${e.label} ${f2(len)} × ${f2(h)} m (${mm} mm)`);
      }
    }
  return t;
}
