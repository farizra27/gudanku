/**
 * 24 Des: batas atas benda di bawah tangga (dinding, lampu, kabel) satu lantai, memakai aturan yang sama dengan 3D:
 * dinding ruangan di bawah tangga (mis. kamar mandi) berhenti di bidang bawah tangga. Elevasi mutlak (m); null = tidak di bawah tangga.
 */
import type { RabSiteModel } from '@/types/rab';
import { floorKey, floorsOf, roomPolyOf, type Rect } from './rabPlan';
import { pointInPoly, polyArea, type Pt } from './rabGeom';
import { stairCeil, wallUnderStair } from './rab3dGeom';
import { stairsOn } from './rabStairs';

export interface UnderStair {
  /** Puncak dinding di titik as q, normal n, ½ tebal t2. */
  wall: (q: Pt, n: Pt, t2: number) => number | null;
  /** Bidang bawah tangga di titik q untuk benda milik ruangan `room` (ruangan tempat tangga berdiri tidak dibatasi). */
  at: (q: Pt, room: string) => number | null;
}

export function underStair(site: RabSiteModel, f: number, pos: Map<string, Rect>, bases: Map<number, number>): UnderStair | null {
  const list = stairsOn(site.stairs, f).filter((s) => !s.view_only && s.kind !== 'TRAP');
  if (!list.length) return null;
  const z0 = bases.get(f) ?? 0;
  const up = floorsOf(site).find((x) => x > f);
  const rise = (h: number) => (up != null && bases.has(up) ? bases.get(up)! - z0 : h);
  const rooms = site.rooms
    .flatMap((r) => {
      const rc = pos.get(r.id);
      const pl = rc && floorKey(r) === f ? roomPolyOf(r, rc) : null;
      return pl ? [{ id: r.id, pl, a: polyArea(pl) }] : [];
    })
    .sort((a, b) => a.a - b.a);
  const roomAt = (q: Pt) => rooms.find((r) => pointInPoly(r.pl, q[0], q[1]))?.id ?? null;
  const ceils = list.map((s) => {
    const c = stairCeil(s, rise(Number(s.height) > 0 ? Number(s.height) : 3));
    return { c, host: c.foot ? roomAt(c.foot) : null };
  });
  const low = (zs: (number | null)[]) => {
    const v = zs.filter((z): z is number => z != null);
    return v.length ? z0 + Math.min(...v) : null;
  };
  return {
    wall: (q, n, t2) => low(ceils.map(({ c, host }) => wallUnderStair(c, q, n, t2, (p) => host != null && roomAt(p) === host))),
    at: (q, room) => low(ceils.map(({ c, host }) => (host === room ? null : c.at(q[0], q[1])))),
  };
}
