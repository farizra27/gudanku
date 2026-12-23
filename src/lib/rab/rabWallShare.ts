/**
 * Dinding bersama dihitung sekali (permintaan Fariz 22 Des): bagian dinding yang benar-benar dipakai berdua menurut
 * denah dibagi rata ke ruangan pemakainya, per ruas. Aturan ruas sama dengan gambar denah & 3D (wallLines):
 * - ruas yang dibuka salah satu ruangan = tidak ada dinding (sisi Area yang terbuka tidak menghapus dinding ruangan);
 * - tinggi berbeda: hanya bagian setinggi dinding terendah yang dibagi.
 * Ruangan tanpa posisi di denah tetap memakai jenis sisinya (Dempet ruang = setengah).
 *
 * Batch 19: muka dinding (plester, acian, cat) memakai ruas yang sama. Satu dinding = paling banyak dua muka: muka dalam
 * milik ruangannya, dan muka seberang milik ruangan di seberangnya bila ada, selain itu milik ruangan ini. Jenis sisi tetap
 * menentukan arah hadap: Dempet tetangga = muka seberang tidak dikerjakan.
 */
import type { RabRoom, RabSiteModel, WallSide } from '@/types/rab';
import { insideSign, relToWorld, sameDir, type GEdge } from './rabGeom';
import { floorKey, layoutSite, roomEdges, roomPolyOf } from './rabPlan';
import { mergeIntervals, roomClosedLength, roomOpenIntervals, subtractIntervals } from './rabRooms';

const EPS = 0.02;

interface ShareEdge {
  room: RabRoom;
  e: GEdge;
  h: number;
  closed: [number, number][];
  open: [number, number][];
  /** Arah dalam ruangan terhadap garis dinding. */
  dir: 1 | -1;
}

/** Pecahan luas dinding (tertutup) sisi ini, 0..1. */
export interface SideFaces {
  /** Bagian pasangan yang ditanggung ruangan ini. */
  bata: number;
  /** Muka dalam. */
  inner: number;
  /** Muka seberang yang tidak dimiliki ruangan lain (juga bagian di atas dinding ruangan sebelah yang lebih rendah). */
  outer: number;
  /** Seperti outer, tetapi hanya ruas yang di seberangnya tidak ada dinding ruangan lain sama sekali. */
  alone: number;
  /** Seperti alone, dan di seberangnya juga tidak ada teras / balkon / ruangan terbuka: benar-benar udara luar. */
  free: number;
}

const cache = new WeakMap<RabSiteModel, Map<string, SideFaces[]>>();
const placed = (r: RabRoom) => Number.isFinite(r.x) && Number.isFinite(r.y);

function build(site: RabSiteModel): Map<string, SideFaces[]> {
  // Di pandangan hitungan (calcView) Area dipisah dari rooms, tetapi dindingnya tetap bisa dipakai bersama.
  const rooms = [...site.rooms, ...(site.calc_area_rooms || [])].filter(placed);
  const pos = layoutSite({ ...site, rooms });
  const groups = new Map<string, ShareEdge[]>();
  for (const room of rooms) {
    const rc = pos.get(room.id);
    if (!rc) continue;
    const k = `${floorKey(room)}|${room.unit_type_id || ''}`;
    const list = groups.get(k) || [];
    const poly = roomPolyOf(room, rc);
    for (const e of roomEdges(room, rc)) {
      const open = roomOpenIntervals(room, e.side, e.b - e.a).map((iv) => relToWorld(e, iv));
      const sh = room.side_h?.[e.side];
      const h = sh != null && Number(sh) >= 0 ? Number(sh) : Number(room.height) || 0;
      list.push({ room, e, h, open, closed: subtractIntervals([[e.a, e.b]], open), dir: insideSign(e, poly) });
    }
    groups.set(k, list);
  }
  const out = new Map<string, SideFaces[]>();
  for (const list of groups.values()) {
    for (const me of list) {
      const own = me.closed.reduce((s, [a, b]) => s + b - a, 0) * me.h;
      const near = list.filter((o) => o !== me && o.e.o === me.e.o && sameDir(o.e.o, o.e.ang, me.e.o, me.e.ang) && Math.abs(o.e.c - me.e.c) <= EPS && o.e.a < me.e.b && o.e.b > me.e.a);
      const opened = mergeIntervals(near.filter((o) => !o.room.area).flatMap((o) => o.open));
      const sum: SideFaces = { bata: 0, inner: 0, outer: 0, alone: 0, free: 0 };
      for (const [a, b] of subtractIntervals(me.closed, opened)) {
        const cuts = [a, b, ...near.flatMap((o) => [o.e.a, o.e.b, ...o.closed.flat()]).filter((v) => v > a && v < b)].sort((p, q) => p - q);
        for (let i = 0; i + 1 < cuts.length; i++) {
          const w = cuts[i + 1] - cuts[i];
          if (!(w > 0)) continue;
          const mid = (cuts[i] + cuts[i + 1]) / 2;
          const at = near.filter((o) => o.closed.some(([p, q]) => p < mid && mid < q));
          const beyond = near.some((o) => o.dir !== me.dir && o.e.a < mid && mid < o.e.b);
          let z = 0;
          for (const top of [...at.map((o) => o.h).filter((v) => v < me.h), me.h].sort((p, q) => p - q)) {
            const area = (top - z) * w;
            const on = at.filter((o) => o.h >= top);
            // Ruangan yang bertumpuk di sisi dalam yang sama (mis. KM di dalam kamar) berbagi muka yang sama.
            const same = 1 + on.filter((o) => o.dir === me.dir).length;
            sum.bata += area / (1 + on.length);
            sum.inner += area / same;
            if (on.length < same) {
              sum.outer += area / same;
              if (!at.some((o) => o.dir !== me.dir)) {
                sum.alone += area / same;
                if (!beyond) sum.free += area / same;
              }
            }
            z = top;
          }
        }
      }
      const arr = out.get(me.room.id) || [];
      const k = own > 0 ? 1 / own : 0;
      arr[me.e.side] = { bata: sum.bata * k, inner: sum.inner * k, outer: sum.outer * k, alone: sum.alone * k, free: sum.free * k };
      out.set(me.room.id, arr);
    }
  }
  return out;
}

/** Pembagian pasangan & muka dinding sisi ini. null = ruangan belum berposisi di denah → pakai jenis sisi. */
export function sideFaces(site: RabSiteModel, room: RabRoom, side: number): SideFaces | null {
  if (!placed(room) || !(roomClosedLength(room, side) > 0)) return null;
  let m = cache.get(site);
  if (!m) {
    m = build(site);
    cache.set(site, m);
  }
  return m.get(room.id)?.[side] ?? null;
}

/** Bagian dinding sisi ini yang ditanggung ruangannya (0..1). null = ruangan belum berposisi di denah → pakai jenis sisi. */
export const wallShare = (site: RabSiteModel, room: RabRoom, side: number): number | null => sideFaces(site, room, side)?.bata ?? null;

const FACE_FACTOR: Record<WallSide, number> = { LUAR: 2, DEMPET_RUANG: 1, DEMPET_TETANGGA: 1, TERBUKA: 0 };

/**
 * Jumlah muka yang diplester, diaci & dicat pada sisi ini (0..2), menurut denah:
 * - Luar: muka dalam + muka seberang yang tidak menempel dinding ruangan lain;
 * - Dempet ruang: muka dalam; bila di denah tidak ada dinding ruangan lain di seberangnya (mis. ke teras), muka seberang ikut;
 * - Dempet tetangga: muka dalam saja.
 */
export function faceFactor(site: RabSiteModel, room: RabRoom, side: number): number {
  const s = room.sides[side];
  if (s === 'TERBUKA') return 0;
  const f = sideFaces(site, room, side);
  if (!f) return FACE_FACTOR[s];
  return f.inner + (s === 'LUAR' ? f.outer : s === 'DEMPET_RUANG' ? f.alone : 0);
}
