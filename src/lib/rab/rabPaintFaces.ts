/**
 * Batch 23: cat universal muka luar & dalam (tab Finishing › Pengecatan).
 *
 * - Induk muka luar = RabSiteModel.paint_ext, induk muka dalam = RabSiteModel.universal.paint_in. Konsepnya sama dengan
 *   temperatur lampu: semua muka mengikuti induknya, kecuali yang diputus dan diberi warna sendiri.
 * - Satu "muka" = satu sisi dinding, satu sisi balok yang tampak, satu tepi dak, atau bagian bawah dak kantilever.
 *   Daftarnya dibaca dari model 3D, jadi hanya bagian yang benar-benar terlihat yang muncul.
 * - Area (teras, carport) termasuk muka luar. Dinding Rooftop = parapet, diatur di Edit Ruangan.
 */
import type { RabRoom, RabRoomPaint, RabSiteModel } from '@/types/rab';
import { buildModel3, GROUND, type Item3 } from './rab3d';
import { pointInPoly, type Pt } from './rabGeom';
import { layoutSite, roomPolyOf } from './rabPlan';
import { isRooftopRoom } from './rabRooftopIds';
import { innerPaint, makeOutside, makePainter, nearestSide, normHex, PAINT_OUT_DEFAULT, paintInFollows, paintInParent, paintLocator, type PaintPart } from './rabPaint';
import { setUniversal } from './rabUniversal';

export type PaintFacePart = 'WALL' | 'BEAM' | 'SLAB' | 'UNDER';
export interface PaintFace {
  key: string;
  /** Induknya: cat luar atau cat dalam. */
  group: 'OUT' | 'IN';
  part: PaintFacePart;
  /** Muka yang menghadap ke dalam ruangan (di Area: ke arah teras). */
  inner: boolean;
  roomId: string;
  side: number;
  /** Panjang muka yang tampak (m). */
  len: number;
  /** Satu titik contoh di depan mukanya. */
  at: [number, number, number];
}

/** Muka yang lebih pendek dari ini (sisa sambungan) tidak didaftar (m). */
const MIN_LEN = 0.12;
const STEP = 0.2;
const PART_ORDER: PaintFacePart[] = ['WALL', 'BEAM', 'SLAB', 'UNDER'];
const cache = new WeakMap<RabSiteModel, PaintFace[]>();

export function paintFaces(site: RabSiteModel): PaintFace[] {
  const hit = cache.get(site);
  if (hit) return hit;
  const model = buildModel3(site, { struct: true, plaster: true });
  const locate = paintLocator(site);
  const outside = makeOutside(site);
  const pos = layoutSite(site);
  const rooms = new Map(site.rooms.map((r) => [r.id, r]));
  const out = new Map<string, PaintFace>();
  const add = (room: RabRoom, side: number, inner: boolean, part: PaintFacePart, len: number, at: [number, number, number]) => {
    if (isRooftopRoom(site, room) && (inner || part === 'WALL')) return;
    const key = `${room.id}|${part}|${inner ? 'in' : 'out'}|${side}`;
    const f = out.get(key);
    if (f) f.len += len;
    else out.set(key, { key, group: inner && !room.area ? 'IN' : 'OUT', part, inner, roomId: room.id, side, len, at });
  };
  /** Kedua muka tegak benda sepanjang as p0→p1. */
  const both = (it: Item3, p0: Pt, p1: Pt, t: number, z: number) => {
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (L < 0.02) return;
    const u: Pt = [(p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L];
    const n = Math.max(1, Math.round(L / STEP));
    const part: PaintFacePart = it.kind === 'BEAM' ? 'BEAM' : 'WALL';
    for (let i = 0; i < n; i++)
      for (const k of [1, -1]) {
        const s = ((i + 0.5) * L) / n;
        const [x, y] = [p0[0] + u[0] * s - u[1] * k * (t / 2 + 0.02), p0[1] + u[1] * s + u[0] * k * (t / 2 + 0.02)];
        // Balok di dalam rumah tertutup plafon.
        if (part === 'BEAM' && !outside(x, y, z)) continue;
        const o = locate(x, y, z);
        if (o) add(o.room, o.side, o.inner, part, L / n, [x, y, z]);
      }
  };
  const lowest = Math.min(...model.base.keys());
  const plates = model.items.filter((i) => i.kind === 'FLOOR');
  for (const it of model.items) {
    const so = it.solid;
    if (it.floor === GROUND || it.low || it.hang || it.gsub || it.gable || it.tile) continue;
    if ((it.kind === 'WALL' || it.kind === 'BEAM') && so.type === 'box') both(it, so.p0, so.p1, so.t, (so.z0 + so.z1) / 2);
    else if (it.kind === 'FLOOR' && so.type === 'prism' && it.roomId && it.floor > lowest) {
      const room = rooms.get(it.roomId);
      const rc = pos.get(it.roomId);
      if (!room || !rc) continue;
      const pl = roomPolyOf(room, rc);
      const up = (model.base.get(it.floor) ?? 0) + 0.1;
      const z = (so.z0 + so.z1) / 2;
      so.poly.forEach((A, i) => {
        const B = so.poly[(i + 1) % so.poly.length];
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (L < 0.02) return;
        let n: Pt = [(B[1] - A[1]) / L, -(B[0] - A[0]) / L];
        if (pointInPoly(so.poly, (A[0] + B[0]) / 2 + n[0] * 0.02, (A[1] + B[1]) / 2 + n[1] * 0.02)) n = [-n[0], -n[1]];
        const c = Math.max(1, Math.round(L / STEP));
        for (let k = 0; k < c; k++) {
          const t = (k + 0.5) / c;
          const [x, y] = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
          // Tepi yang menempel pelat ruangan sebelah tidak kelihatan.
          if (plates.some((q) => q !== it && q.floor === it.floor && q.solid.type === 'prism' && Math.abs(q.solid.z1 - so.z1) < 0.1 && pointInPoly(q.solid.poly, x + n[0] * 0.05, y + n[1] * 0.05))) continue;
          if (outside(x + n[0] * 0.05, y + n[1] * 0.05, up)) add(room, nearestSide(pl, x, y), false, 'SLAB', L / c, [x + n[0] * 0.02, y + n[1] * 0.02, z]);
        }
      });
      const m: Pt = [so.poly.reduce((s, q) => s + q[0], 0) / so.poly.length, so.poly.reduce((s, q) => s + q[1], 0) / so.poly.length];
      if (!so.holes?.length && !so.tilt && [m, ...so.poly].every((q) => outside(q[0] * 0.95 + m[0] * 0.05, q[1] * 0.95 + m[1] * 0.05, so.z0 - 0.15))) add(room, 0, false, 'UNDER', 1, [m[0], m[1], so.z0 - 0.02]);
    }
  }
  const order = new Map(site.rooms.map((r, i) => [r.id, i]));
  const list = [...out.values()]
    // Ujung dinding/balok sebelah yang masuk sedikit ke sisi Terbuka bukan milik sisi itu.
    .filter((f) => f.len >= (f.inner && rooms.get(f.roomId)?.sides[f.side] === 'TERBUKA' && f.len < 0.3 ? Infinity : MIN_LEN))
    .sort((a, b) => order.get(a.roomId)! - order.get(b.roomId)! || Number(b.inner) - Number(a.inner) || PART_ORDER.indexOf(a.part) - PART_ORDER.indexOf(b.part) || a.side - b.side);
  cache.set(site, list);
  return list;
}

const roomOf = (site: RabSiteModel, f: PaintFace) => site.rooms.find((r) => r.id === f.roomId);
const recOf = (f: PaintFace): 'sides' | 'ext' | 'beam_in' | 'beam' | 'slab' => (f.part === 'WALL' ? (f.inner ? 'sides' : 'ext') : f.part === 'BEAM' ? (f.inner ? 'beam_in' : 'beam') : 'slab');

/** Warna induk yang berlaku untuk muka ini. */
export function faceParent(site: RabSiteModel, f: PaintFace): string {
  const r = roomOf(site, f);
  return f.group === 'IN' && r ? paintInParent(site, r) : (normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT);
}

/** Warna sendiri (muka diputus); null = ikut induknya. */
export function faceOwn(site: RabSiteModel, f: PaintFace): string | null {
  const p = roomOf(site, f)?.paint;
  if (f.group === 'IN' && f.part === 'WALL' && normHex(site.universal?.paint_in)) return p?.in_free?.includes(f.side) ? (innerPaint(site, roomOf(site, f)!, f.side) ?? faceParent(site, f)) : null;
  // Balok & dak proyek lama masih ikut dinding di sisinya sampai pertama kali diatur.
  if (f.part !== 'WALL' && !site.paint_parts) {
    const c = legacyPainter(site)(...f.at, partKey(f));
    return c === faceParent(site, f) ? null : c;
  }
  if (!p) return null;
  if (f.part === 'UNDER') return normHex(p.slab_under);
  const own = normHex(p[recOf(f)]?.[String(f.side)]);
  // "Semua sisi" di Area = Area itu punya warna sendiri.
  return own ?? (f.inner && f.group === 'OUT' ? normHex(p.all) : null);
}

export const faceColor = (site: RabSiteModel, f: PaintFace): string => faceOwn(site, f) ?? faceParent(site, f);

const painters = new WeakMap<RabSiteModel, ReturnType<typeof makePainter>>();
function legacyPainter(site: RabSiteModel) {
  let p = painters.get(site);
  if (!p) painters.set(site, (p = makePainter(site)));
  return p;
}
const partKey = (f: PaintFace): PaintPart | undefined => (f.part === 'WALL' ? undefined : f.part === 'BEAM' ? 'BEAM' : { slab: f.roomId, under: f.part === 'UNDER' });

/** Buang isian kosong supaya data ruangan tetap ringkas. */
function tidy(p: RabRoomPaint): RabRoomPaint | undefined {
  const next: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) if (v && (typeof v !== 'object' || Object.keys(v).length)) next[k] = v;
  return Object.keys(next).length ? (next as RabRoomPaint) : undefined;
}

const without = <T,>(rec: Record<string, T> | undefined, k: string): Record<string, T> => Object.fromEntries(Object.entries(rec || {}).filter(([x]) => x !== k));

/** Beri warna sendiri (hex) atau sambungkan lagi ke induknya (null). */
function patchFace(site: RabSiteModel, f: PaintFace, hex: string | null): RabSiteModel {
  const next: RabSiteModel = {
    ...site,
    rooms: site.rooms.map((r) => {
      if (r.id !== f.roomId) return r;
      const p = { ...r.paint };
      const k = String(f.side);
      if (f.part === 'UNDER') p.slab_under = hex ?? undefined;
      else {
        const rec = recOf(f);
        p[rec] = hex ? { ...p[rec], [k]: hex } : without(p[rec], k);
      }
      if (f.group === 'IN' && f.part === 'WALL') {
        const free = (p.in_free || []).filter((s) => s !== f.side);
        // Tanpa cat dalam universal, warna per sisi memang sudah berdiri sendiri.
        if (site.universal?.paint_in) {
          p.in_free = hex ? [...free, f.side].sort((a, b) => a - b) : free;
          // Warna lama sisi ini tetap disimpan untuk saat universal dimatikan.
          if (!hex) p.sides = r.paint?.sides;
        }
      }
      if (!hex && f.inner && f.group === 'OUT' && normHex(p.all)) {
        // Area dengan "Semua sisi": muka lain tetap memakai warna itu, hanya muka ini yang kembali ikut induk.
        const all = normHex(p.all)!;
        delete p.all;
        for (const o of paintFaces(site)) {
          if (o.roomId !== r.id || !o.inner || o.key === f.key) continue;
          const rec = recOf(o);
          p[rec] = { [String(o.side)]: all, ...p[rec] };
        }
      }
      return { ...r, paint: tidy(p) };
    }),
  };
  // Cat tidak mengubah bentuk, jadi daftar mukanya tidak perlu dihitung ulang.
  cache.set(next, paintFaces(site));
  return next;
}

const splitBase = (site: RabSiteModel): RabSiteModel => {
  const next = { ...site, paint_parts: true };
  cache.set(next, paintFaces(site));
  return next;
};

/** Pisahkan warna balok & dak dari dindingnya (sekali per proyek) tanpa mengubah tampilan yang sekarang. */
export function splitPaintParts(site: RabSiteModel): RabSiteModel {
  if (site.paint_parts) return site;
  const own = paintFaces(site).flatMap((f) => {
    const c = f.part === 'WALL' ? null : faceOwn(site, f);
    return c ? [{ f, c }] : [];
  });
  return own.reduce((s, { f, c }) => patchFace(s, f, c), splitBase(site));
}

export function setFacePaint(site: RabSiteModel, faces: PaintFace[], hex: string | null): RabSiteModel {
  return faces.reduce((s, f) => patchFace(s, f, hex), splitPaintParts(site));
}

/** Sambungkan / putuskan. Saat diputus, warna yang sedang berlaku disalin supaya tampilannya tidak melompat. */
export function linkFaces(site: RabSiteModel, faces: PaintFace[], linked: boolean): RabSiteModel {
  const base = splitPaintParts(site);
  return faces.reduce((s, f) => {
    const own = faceOwn(base, f);
    return linked === !own ? s : patchFace(s, f, linked ? null : faceColor(base, f));
  }, base);
}

export const setPaintIn = (site: RabSiteModel, hex: string | undefined): RabSiteModel => setUniversal(site, { paint_in: hex });

/** Muka yang bisa mengikuti cat dalam universal. */
export const inFaces = (site: RabSiteModel) => paintFaces(site).filter((f) => f.group === 'IN' && paintInFollows(site, roomOf(site, f)!));
export const outFaces = (site: RabSiteModel) => paintFaces(site).filter((f) => f.group === 'OUT');
