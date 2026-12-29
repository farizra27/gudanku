/**
 * Pipa air kotor & air hujan mendatar selalu berada di dalam Ceiling Clearance (di atas plafon). Jalurnya sudah dipilih
 * di atas plafon oleh rabPipeNet; di sini diperiksa per ruangan apakah sisi bawah pipanya benar-benar tertutup plafon,
 * dan berapa Ceiling Clearance yang dibutuhkan bila tidak.
 */
import type { RabSiteModel } from '@/types/rab';
import { ceilingClear } from './rabFloorFinish';
import { floorName } from './rabFloors';
import { pointInPoly } from './rabGeom';
import { floorKey, roomPolyOf } from './rabPlan';
import { boxedAt } from './rabPipeBox';
import { pipeNetOf } from './rabPipeNet';
import { houseOf } from './rabPipeRoute';
import { wallOd } from './rabPlumbing';
import { ceilingCanFollow } from './rabUniversal';

export interface CeilShort {
  room: string;
  name: string;
  floor: number;
  kind: 'KOTOR' | 'HUJAN';
  /** Ceiling Clearance sekarang & yang dibutuhkan (cm). */
  now: number;
  need: number;
  /** Bagian pipa yang keluar dari plafon (cm). */
  out: number;
  /** Titik terendahnya di denah. */
  at: [number, number];
}
/** Sela antara sisi bawah pipa dan plafon (m). */
const GAP = 0.01;
/** Pipa yang lebih rendah dari ini di atas lantai bukan pipa plafon (wastafel, ujung pembuangan). */
const LOW = 1.5;

const cache = new WeakMap<RabSiteModel, CeilShort[]>();

export function ceilShorts(site: RabSiteModel): CeilShort[] {
  const hit = cache.get(site);
  if (hit) return hit;
  const h = houseOf(site);
  const boxed = boxedAt(site);
  const rooms = site.rooms.flatMap((r) => {
    const rc = h.pos.get(r.id);
    return rc && ceilingCanFollow(site, r) ? [{ r, f: floorKey(r), poly: roomPolyOf(r, rc), clear: ceilingClear(site, r) }] : [];
  });
  const low = new Map<string, CeilShort & { z: number }>();
  for (const s of pipeNetOf(site).segs) {
    if (s.kind === 'BERSIH' || s.under) continue;
    const L = Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]);
    if (L < 0.02 || Math.abs(s.a[2] - s.b[2]) > L) continue;
    const top = h.top.get(s.floor);
    if (top == null) continue;
    const n = Math.max(1, Math.ceil(L / 0.1));
    for (let i = 0; i <= n; i++) {
      const p = [0, 1, 2].map((k) => s.a[k] + ((s.b[k] - s.a[k]) * i) / n) as [number, number, number];
      const z = p[2] - wallOd(s.inch) / 2;
      if (z < (h.base.get(s.floor) ?? 0) + LOW || boxed(p)) continue;
      const q = rooms.find((x) => x.f === s.floor && pointInPoly(x.poly, p[0], p[1]));
      if (!q || (q.clear > 0.001 && z >= top - q.clear - 0.002)) continue;
      const old = low.get(q.r.id);
      if (old && old.z <= z) continue;
      low.set(q.r.id, { room: q.r.id, name: q.r.name, floor: s.floor, kind: s.kind, now: Math.round(q.clear * 1000) / 10, need: Math.max(1, Math.ceil((top - z + GAP) * 100 - 1e-6)), out: Math.max(1, Math.ceil((top - q.clear - z) * 100)), at: [p[0], p[1]], z });
    }
  }
  const out = [...low.values()].map(({ z: _z, ...x }) => x);
  // Ruangan tanpa plafon di lantai yang sama disarankan sama rata, supaya pipanya tidak ikut naik ke sela balok.
  for (const x of out) if (!(x.now > 0)) x.need = Math.max(...out.filter((y) => y.floor === x.floor && !(y.now > 0)).map((y) => y.need));
  cache.set(site, out);
  return out;
}

const cm = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 });
export const ceilShortText = (x: CeilShort) => {
  const pipe = x.kind === 'HUJAN' ? 'Pipa air hujan' : 'Pipa air kotor';
  return x.now > 0
    ? `${pipe} keluar ${cm(x.out)} cm dari plafon. Tambah Ceiling Clearance dari ${cm(x.now)} cm menjadi minimal ${cm(x.need)} cm.`
    : `${pipe} lewat di sini, tetapi ruangan ini belum punya plafon. Isi Ceiling Clearance minimal ${cm(x.need)} cm.`;
};
export const ceilShortTitle = (site: RabSiteModel, x: CeilShort) => `${x.name} (${floorName(site, x.floor)})`;

/** Naikkan Ceiling Clearance ruangan-ruangan ini ke kebutuhannya; yang ikut universal menjadi diatur sendiri. */
export function raiseCeilings(site: RabSiteModel, list: CeilShort[]): RabSiteModel {
  const need = new Map(list.map((x) => [x.room, x.need]));
  return { ...site, rooms: site.rooms.map((r) => (need.has(r.id) ? { ...r, ceiling_cm: need.get(r.id), ...(site.universal?.ceiling_cm != null ? { ceiling_free: true } : {}) } : r)) };
}
