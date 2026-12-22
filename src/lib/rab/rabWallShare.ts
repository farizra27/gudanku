/**
 * Dinding bersama dihitung sekali (permintaan Fariz 22 Des): bagian dinding yang benar-benar dipakai berdua menurut
 * denah dibagi rata ke ruangan pemakainya, per ruas. Aturan ruas sama dengan gambar denah & 3D (wallLines):
 * - ruas yang dibuka salah satu ruangan = tidak ada dinding (sisi Area yang terbuka tidak menghapus dinding ruangan);
 * - tinggi berbeda: hanya bagian setinggi dinding terendah yang dibagi.
 * Ruangan tanpa posisi di denah tetap memakai jenis sisinya (Dempet ruang = setengah).
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { relToWorld, sameDir, type GEdge } from './rabGeom';
import { floorKey, layoutSite, roomEdges } from './rabPlan';
import { mergeIntervals, roomClosedLength, roomOpenIntervals, subtractIntervals } from './rabRooms';

const EPS = 0.02;

interface ShareEdge {
  room: RabRoom;
  e: GEdge;
  h: number;
  closed: [number, number][];
  open: [number, number][];
}

const cache = new WeakMap<RabSiteModel, Map<string, number[]>>();
const placed = (r: RabRoom) => Number.isFinite(r.x) && Number.isFinite(r.y);

function build(site: RabSiteModel): Map<string, number[]> {
  // Di pandangan hitungan (calcView) Area dipisah dari rooms, tetapi dindingnya tetap bisa dipakai bersama.
  const rooms = [...site.rooms, ...(site.calc_area_rooms || [])].filter(placed);
  const pos = layoutSite({ ...site, rooms });
  const groups = new Map<string, ShareEdge[]>();
  for (const room of rooms) {
    const rc = pos.get(room.id);
    if (!rc) continue;
    const k = `${floorKey(room)}|${room.unit_type_id || ''}`;
    const list = groups.get(k) || [];
    for (const e of roomEdges(room, rc)) {
      const open = roomOpenIntervals(room, e.side, e.b - e.a).map((iv) => relToWorld(e, iv));
      const sh = room.side_h?.[e.side];
      const h = sh != null && Number(sh) >= 0 ? Number(sh) : Number(room.height) || 0;
      list.push({ room, e, h, open, closed: subtractIntervals([[e.a, e.b]], open) });
    }
    groups.set(k, list);
  }
  const out = new Map<string, number[]>();
  for (const list of groups.values()) {
    for (const me of list) {
      const own = me.closed.reduce((s, [a, b]) => s + b - a, 0) * me.h;
      const near = list.filter((o) => o !== me && o.e.o === me.e.o && sameDir(o.e.o, o.e.ang, me.e.o, me.e.ang) && Math.abs(o.e.c - me.e.c) <= EPS && o.e.a < me.e.b && o.e.b > me.e.a);
      const opened = mergeIntervals(near.filter((o) => !o.room.area).flatMap((o) => o.open));
      let mine = 0;
      for (const [a, b] of subtractIntervals(me.closed, opened)) {
        const cuts = [a, b, ...near.flatMap((o) => o.closed.flat()).filter((v) => v > a && v < b)].sort((p, q) => p - q);
        for (let i = 0; i + 1 < cuts.length; i++) {
          const mid = (cuts[i] + cuts[i + 1]) / 2;
          const hs = near.filter((o) => o.closed.some(([p, q]) => p < mid && mid < q)).map((o) => o.h);
          let z = 0;
          let area = 0;
          for (const top of [...hs.filter((v) => v < me.h), me.h].sort((p, q) => p - q)) {
            area += (top - z) / (1 + hs.filter((v) => v >= top).length);
            z = top;
          }
          mine += area * (cuts[i + 1] - cuts[i]);
        }
      }
      const arr = out.get(me.room.id) || [];
      arr[me.e.side] = own > 0 ? mine / own : 0;
      out.set(me.room.id, arr);
    }
  }
  return out;
}

/** Bagian dinding sisi ini yang ditanggung ruangannya (0..1). null = ruangan belum berposisi di denah → pakai jenis sisi. */
export function wallShare(site: RabSiteModel, room: RabRoom, side: number): number | null {
  if (!placed(room) || !(roomClosedLength(room, side) > 0)) return null;
  let m = cache.get(site);
  if (!m) {
    m = build(site);
    cache.set(site, m);
  }
  return m.get(room.id)?.[side] ?? null;
}
