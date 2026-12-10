/**
 * Update 10 Des: "Jadikan Unit Berbeda" — unit duplikat ke-k menjadi ruangan & tangga nyata (unit_k = k) di posisi
 * salinannya, sehingga bisa diedit penuh dan RAB-nya mengikuti denahnya sendiri. Mode MIRROR (k ganjil) dicerminkan.
 */
import type { RabOpeningType, RabRoom, RabSiteModel, RabStair } from '@/types/rab';
import { drawFloor, floorKey, floorsOf, layoutSite, unitNameOf } from './rabPlan';
import { localPoly, type Pt } from './rabGeom';
import { openingTypes, sideLen } from './rabRooms';
import { detachedUnits, parentUnitSite } from './rabUnitRab';

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Cerminkan ruangan (lokal) secara horizontal: titik, sisi, bukaan, segmen terbuka, arah daun. */
function mirrorRoom(r: RabRoom, types: RabOpeningType[]): RabRoom {
  const N = r.sides.length;
  // Peta sisi baru → sisi lama, dan apakah jarak relatif di sisi itu dibalik.
  const from: number[] = [];
  const flip: boolean[] = [];
  for (let i = 0; i < N; i++) {
    if (N === 4) {
      from[i] = [0, 3, 2, 1][i];
      flip[i] = i % 2 === 0;
    } else {
      from[i] = (N - 1 - i + N) % N;
      flip[i] = true;
    }
  }
  const to = (old: number) => from.indexOf(old);
  const lenOld = (i: number) => sideLen(r, i);
  let poly: [number, number][] | undefined;
  if (r.poly && r.poly.length >= 3) {
    const P = localPoly(r);
    const xs = P.map((p) => p[0]);
    const sx = Math.min(...xs) + Math.max(...xs);
    const m = (p: Pt): [number, number] => [r3(sx - p[0]), p[1]];
    poly = N === 4 ? [m(P[1]), m(P[0]), m(P[3]), m(P[2])] : P.map((_, i) => m(P[(N - i) % N]));
  }
  const openSeg: RabRoom['open_segments'] = r.open_segments
    ? Object.fromEntries(
        Object.entries(r.open_segments).map(([k, segs]) => {
          const o = Number(k);
          const i = to(o);
          const L = lenOld(o);
          return [i, (segs || []).map(([a, b]) => (flip[i] ? [r3(L - b), r3(L - a)] : [a, b]) as [number, number])];
        })
      )
    : undefined;
  const openings = r.openings?.map((op) => {
    if (op.side == null) return op;
    const i = to(op.side);
    const L = lenOld(op.side);
    const w = Number(types.find((t) => t.id === op.type_id)?.width) || 0;
    return {
      ...op,
      side: i,
      placements: op.placements?.map((pl) => ({
        ...pl,
        ...(pl.offset != null && flip[i] ? { offset: r3(Math.max(0, L - pl.offset - w)) } : {}),
        ...(pl.hand ? { hand: pl.hand === 'LEFT' ? ('RIGHT' as const) : ('LEFT' as const) } : {}),
      })),
    };
  });
  return {
    ...r,
    sides: from.map((o) => r.sides[o]),
    ...(poly ? { poly } : {}),
    ...(r.rot ? { rot: -Number(r.rot) } : {}),
    ...(openSeg ? { open_segments: openSeg } : {}),
    ...(openings ? { openings } : {}),
    // Titik dak dalam / void tidak dicerminkan otomatis: kembali mengikuti ruangan.
    inner_slab_polygon: undefined,
    voids: undefined,
    ...(r.peil_slope ? { peil_slope: { ...r.peil_slope, side: to(r.peil_slope.side) } } : {}),
    ...(r.retain ? { retain: r.retain.map((x) => ({ ...x, side: to(x.side) })) } : {}),
  };
}

/** Jadikan unit duplikat ke-k (k ≥ 1) unit berbeda. */
export function detachUnit(site: RabSiteModel, k: number, uid: () => string): RabSiteModel {
  const L = site.unit_layout;
  if (!L || k < 1 || detachedUnits(site).includes(k)) return site;
  const pos = layoutSite(site);
  // Kunci posisi semua ruangan unit asli agar tata otomatis tidak berubah setelah ruangan baru ditambahkan.
  const rooms = site.rooms.map((r) => {
    const rc = pos.get(r.id);
    return rc && (r.x == null || r.y == null) ? { ...r, x: r3(rc.x), y: r3(rc.y) } : r;
  });
  const base = parentUnitSite({ ...site, rooms });
  const mirror = L.mode === 'MIRROR' && k % 2 === 1;
  const types = openingTypes(site);
  const label = unitNameOf(L, k);
  const newRooms: RabRoom[] = [];
  const newStairs: RabStair[] = [];
  const idMap = new Map<string, string>();
  for (const f of floorsOf(base)) {
    const dr = drawFloor(base, f);
    const b = dr.buildingBounds ?? dr.bounds;
    const W = b.x1 - b.x0;
    const c = b.x0 + W / 2;
    for (const r of base.rooms) {
      if (floorKey(r) !== f) continue;
      const rc = pos.get(r.id);
      if (!rc) continue;
      const id = uid();
      idMap.set(r.id, id);
      const src = mirror ? mirrorRoom(r, types) : r;
      const x = mirror ? 2 * c - (rc.x + rc.w) + k * W : rc.x + k * W;
      newRooms.push({ ...src, id, name: `${r.name} (${label})`, x: r3(x), y: r3(rc.y), unit_k: k });
    }
    for (const st of base.stairs || []) {
      if ((st.floor ?? 1) !== f) continue;
      newStairs.push({
        ...st,
        id: uid(),
        name: `${st.name} (${label})`,
        unit_k: k,
        x: r3(mirror ? 2 * c - st.x + k * W : st.x + k * W),
        ...(mirror
          ? {
              rot: r3(180 - (Number(st.rot) || 0)),
              ...(st.spin || st.kind === 'PUTAR' ? { spin: st.spin === 'CCW' ? ('CW' as const) : ('CCW' as const) } : {}),
              ...(st.segments ? { segments: st.segments.map((g) => (g.turn ? { ...g, turn: -g.turn } : g)) } : {}),
            }
          : {}),
      });
    }
  }
  for (const r of newRooms) if (r.merged_into_id) r.merged_into_id = idMap.get(r.merged_into_id) ?? null;
  return {
    ...site,
    rooms: [...rooms, ...newRooms],
    stairs: newStairs.length ? [...(site.stairs || []), ...newStairs] : site.stairs,
    unit_layout: { ...L, detached: [...detachedUnits(site), k].sort((a, b) => a - b) },
  };
}

/** Kembalikan unit berbeda ke-k menjadi duplikat biasa (ruangan & tangga unit itu dihapus). */
export function reattachUnit(site: RabSiteModel, k: number): RabSiteModel {
  const L = site.unit_layout;
  if (!L) return site;
  const det = detachedUnits(site).filter((x) => x !== k);
  const stairs = site.stairs?.filter((t) => t.unit_k !== k);
  return {
    ...site,
    rooms: site.rooms.filter((r) => r.unit_k !== k),
    stairs,
    unit_layout: { ...L, detached: det.length ? det : undefined },
  };
}

