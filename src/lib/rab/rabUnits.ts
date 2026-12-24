/**
 * Update 10 Des: "Jadikan Unit Berbeda" — unit duplikat ke-k menjadi ruangan & tangga nyata (unit_k = k) di posisi
 * salinannya, sehingga bisa diedit penuh dan RAB-nya mengikuti denahnya sendiri. Mode MIRROR (k ganjil) dicerminkan.
 * Semua objek lain (dinding tambahan, area, objek, catatan, kolom/sloof/balok manual, pemipaan) ikut disalin & ditandai unit_k.
 */
import { mapBath } from './rabBath';
import { mirrorMezz } from './rabMezz';
import { mirrorLand } from './rabLandGeom';
import { mapArches } from './rabArch';
import { mapCorners } from './rabCornerGlass';
import { mapKolomOff, mapRoomKolomOff } from './rabAreaCol';
import { mapHeads } from './rabOpenHead';
import { mapLisp } from './rabLisplang';
import { mapRosters } from './rabRoster';
import { mirrorBox } from './rabCantilever';
import { mirrorLeds } from './rabLed';
import { decorAsLeds, decorFromLeds } from './rabWallDecor';
import { mapShapes } from './rabWallShape';
import { holeW } from './rabOpeningSize';
import type { RabOpeningType, RabRoom, RabSiteModel, RabStair } from '@/types/rab';
import { drawFloor, floorKey, floorsOf, layoutSite, roomPolyOf, unitNameOf } from './rabPlan';
import { extraWallPts, extraWallRel } from './rabExtraWall';
import { localPoly, type Pt } from './rabGeom';
import { openingTypes, sideLen } from './rabRooms';
import { beamKey, parseBeamKey } from './rabStructure';
import { detachedUnits, parentUnitSite } from './rabUnitRab';

import { cloneElec } from './rabElecEdit';

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Cerminkan ruangan (lokal) secara horizontal: titik, sisi, bukaan, segmen terbuka, arah daun. */
/** Peta sisi setelah dicerminkan: from[i] = sisi lama untuk sisi baru i; flip[i] = jarak relatif di sisi itu dibalik. */
function mirrorSideMap(N: number) {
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
  return { from, flip, to: (old: number) => from.indexOf(old) };
}

/** Jumlah lebar lokal (min + maks x) ruangan: pencerminan lokal x → sx − x. */
function localSx(r: RabRoom): number {
  const xs = localPoly(r).map((p) => p[0]);
  return Math.min(...xs) + Math.max(...xs);
}

/** Update 22 Des: Dinding Tambahan ikut dicerminkan (jadi dinding ber-titik supaya sisi & arahnya tetap benar). */
function mirrorExtraWalls(r: RabRoom): RabRoom['extra_walls'] {
  const poly = roomPolyOf(r, { x: 0, y: 0, w: Number(r.width) || 0, h: Number(r.length) || 0 });
  const xs = poly.map((q) => q[0]);
  const W = Math.max(...xs) - Math.min(...xs);
  return (r.extra_walls || []).map((w) => {
    const pts = extraWallRel(extraWallPts(w, poly), poly);
    const k = r.sides[w.side];
    const n = Math.max(1, pts.length - 1);
    return pts.length < 2 ? w : { ...w, pts: pts.map(([x, y]) => [r3(W - x), y] as [number, number]), segs: Array.from({ length: n }, (_, i) => ({ ...w.segs?.[i], kind: w.segs?.[i]?.kind ?? (!k || k === 'TERBUKA' ? ('LUAR' as const) : k) })) };
  });
}

/** Lebar kotak pembatas ruangan (arah X). */
function roomBoxW(r: RabRoom): number {
  const xs = roomPolyOf(r, { x: 0, y: 0, w: Number(r.width) || 0, h: Number(r.length) || 0 }).map((q) => q[0]);
  return Math.max(...xs) - Math.min(...xs);
}

function mirrorLamps(r: RabRoom): RabRoom['lamps'] {
  const W = roomBoxW(r);
  return r.lamps?.map((g) => (g.pts ? { ...g, pts: g.pts.map(([x, y]) => [r3(W - x), y] as [number, number]) } : g));
}

function mirrorRoom(r: RabRoom, types: RabOpeningType[]): RabRoom {
  const N = r.sides.length;
  const { from, flip, to } = mirrorSideMap(N);
  const sxl = localSx(r);
  const mPts = <P extends { x: number }>(pts: P[]) => pts.map((q) => ({ ...q, x: r3(sxl - q.x) }));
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
    const tt = types.find((t) => t.id === op.type_id);
    const w = tt ? holeW(tt, 0) : 0;
    return {
      ...op,
      side: i,
      placements: op.placements?.map((pl) => ({
        ...pl,
        ...(pl.offset != null && flip[i] ? { offset: r3(Math.max(0, L - pl.offset - w)) } : {}),
        ...(pl.topian?.box ? { topian: { ...pl.topian, box: mirrorBox(pl.topian.box) } } : {}),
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
    ...mapHeads(r, (o) => [to(o)]),
    ...mapLisp(r.lisp, (o) => [{ side: to(o), flip: flip[to(o)] }]),
    ...mapRosters(r.rosters, (o) => ({ side: to(o), flip: flip[to(o)] ? lenOld(o) : undefined })),
    ...mapArches(r.arches, (o) => ({ side: to(o), flip: flip[to(o)] ? lenOld(o) : undefined })),
    ...mapBath(r, (o) => ({ side: to(o), flip: flip[to(o)] ? lenOld(o) : undefined })),
    ...mapCorners(r.corner_glass, (v) => (N === 4 ? [1, 0, 3, 2][v] : (N - v) % N), true),
    ...mapRoomKolomOff(r, (v) => (N === 4 ? [1, 0, 3, 2][v] : (N - v) % N)),
    ...(r.wall_shape ? { wall_shape: mapShapes(r.wall_shape, (o) => ({ side: to(o), flip: flip[to(o)] })) } : {}),
    ...(openings ? { openings } : {}),
    ...(r.inner_slab_polygon ? { inner_slab_polygon: mPts(r.inner_slab_polygon) } : {}),
    ...(r.voids ? { voids: r.voids.map((v) => ({ ...v, pts: mPts(v.pts) })) } : {}),
    // Lampu hasil seret ikut dicerminkan; lampu otomatis menghitung ulang sendiri.
    ...(r.lamps?.some((g) => g.pts) ? { lamps: mirrorLamps(r) } : {}),
    ...(r.elec?.length ? { elec: r.elec.map((d) => ({ ...d, side: to(d.side), off: flip[to(d.side)] ? r3(lenOld(d.side) - d.off) : d.off })) } : {}),
    ...(r.ceil_levels?.length ? { ceil_levels: r.ceil_levels.map((l) => ({ ...l, ...(l.side != null ? { side: to(l.side) } : {}), ...(l.pts ? { pts: l.pts.map(([x, y]) => [r3(roomBoxW(r) - x), y] as [number, number]) } : {}) })) } : {}),
    ...(r.wall_decor?.length ? { wall_decor: decorFromLeds(r.wall_decor, mirrorLeds(decorAsLeds(r.wall_decor), to, flip, lenOld)) } : {}),
    ...(r.leds?.length ? { leds: mirrorLeds(r.leds, to, flip, lenOld) } : {}),
    ...(r.extra_walls?.length ? { extra_walls: mirrorExtraWalls(r) } : {}),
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
  const tf = new Map<number, { W: number; c: number }>();
  const lowest = floorsOf(base)[0] ?? 1;
  for (const f of floorsOf(base)) {
    const dr = drawFloor(base, f);
    const b = dr.buildingBounds ?? dr.bounds;
    const W = b.x1 - b.x0;
    const c = b.x0 + W / 2;
    tf.set(f, { W, c });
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
  // Update 22 Des: listrik unit salinan berdiri sendiri (id baru, tombol & MCB mengarah ke lampu/panel unit itu).
  const elecIds = new Map<string, string>();
  for (const r of newRooms) if (r.elec) r.elec = cloneElec(r.elec, idMap, elecIds, true);
  for (const r of newRooms) if (r.merged_into_id) r.merged_into_id = idMap.get(r.merged_into_id) ?? null;

  // Semua objek lain di denah ikut disalin (transformasi per lantai yang sama dengan ruangan).
  const T = (f: number | null | undefined) => tf.get(f ?? lowest) ?? tf.get(lowest) ?? { W: 0, c: 0 };
  const X = (f: number | null | undefined, x: number) => {
    const t = T(f);
    return r3(mirror ? 2 * t.c - x + k * t.W : x + k * t.W);
  };
  const tag = { unit_k: k };
  const walls = base.walls.map((w) => {
    const x = w.x == null ? undefined : w.dir === 'V' || !mirror ? X(w.floor, w.x) : r3(X(w.floor, w.x) - (Number(w.length) || 0));
    return { ...w, id: uid(), name: `${w.name} (${label})`, ...(x != null ? { x } : {}), ...tag };
  });
  const areas = (base.areas || []).map((a) => {
    let attach = a.attach;
    let outer = a.outer;
    let opts = a.opts;
    if (mirror && !attach && !a.pts) opts = mapKolomOff(opts, (v) => [1, 0, 3, 2][v]);
    if (attach) {
      const room = base.rooms.find((r) => r.id === attach!.room_id);
      let side = attach.side;
      let from = attach.from;
      let to2 = attach.to;
      if (mirror && room) {
        const mp = mirrorSideMap(room.sides.length);
        side = mp.to(attach.side);
        if (mp.flip[side]) {
          const L = sideLen(room, attach.side);
          from = attach.to != null ? r3(L - attach.to) : undefined;
          to2 = attach.from != null ? r3(L - attach.from) : undefined;
          outer = outer?.map((o) => ({ ...o, u: r3(1 - o.u) })).reverse();
          const last = (a.outer?.length || 2) + 1;
          opts = mapKolomOff(opts, (v) => (v < 2 ? 1 - v : last + 2 - v));
        }
      }
      attach = { ...attach, room_id: idMap.get(attach.room_id) ?? attach.room_id, side, ...(from != null ? { from } : {}), ...(to2 != null ? { to: to2 } : {}) };
    }
    return {
      ...a,
      id: uid(),
      name: `${a.name} (${label})`,
      x: mirror ? r3(X(a.floor, a.x + a.w)) : X(a.floor, a.x),
      ...(a.pts && mirror ? { pts: a.pts.map((q) => ({ ...q, x: r3(a.w - q.x) })) } : {}),
      ...(attach ? { attach } : {}),
      ...(outer ? { outer } : {}),
      ...(opts ? { opts } : {}),
      ...tag,
    };
  });
  const objects = (base.objects || []).map((o) => ({ ...o, id: uid(), x: X(o.floor, o.x), ...tag }));
  const notes = (base.notes || []).map((n) => ({ ...n, id: uid(), x: X(n.floor, n.x), ...tag }));
  const overrides = (base.column_overrides || []).map((o) => ({
    ...o,
    x: X(o.floor, o.x),
    ...(o.to ? { to: { x: X(o.floor, o.to.x), y: o.to.y } } : {}),
    ...(mirror && o.rot ? { rot: -o.rot } : {}),
    ...tag,
  }));
  const mezz = (base.mezz || []).map((m) => ({ ...(mirror ? mirrorMezz(m) : m), id: uid(), x: X(m.floor, m.x), ...tag }));
  const land = (base.land || []).map((e) => ({ ...(mirror ? mirrorLand(e) : e), id: uid(), x: X(e.floor, e.x), ...tag }));
  const manCols = (base.manual_columns || []).map((m) => ({ ...m, id: uid(), x: X(m.floor, m.x), ...(mirror && m.rot ? { rot: -m.rot } : {}), ...tag }));
  const sloofAdd = (base.sloof_added || []).map((g) => ({ ...g, id: uid(), auto_key: undefined, x1: X(lowest, g.x1), x2: X(lowest, g.x2), ...tag }));
  const beams = (base.beams_added || []).map((g) => ({ ...g, id: uid(), auto_key: undefined, x1: X(g.floor, g.x1), x2: X(g.floor, g.x2), ...tag }));
  const wallBeams = (base.wall_beams || []).map((g) => ({ ...g, id: uid(), x1: X(g.floor, g.x1), x2: X(g.floor, g.x2), ...tag }));
  const plumb = base.plumbing
    ? {
        points: base.plumbing.points.map((q) => ({ ...q, id: uid(), x: X(q.floor, q.x), ...tag })),
        pipes: base.plumbing.pipes.map((q) => ({ ...q, id: uid(), pts: q.pts.map(([x, y]) => [X(q.floor, x), y] as [number, number]), ...tag })),
      }
    : null;
  // Sloof yang dihapus: kunci "x1,y1-x2,y2" (cm). Dua urutan titik disimpan agar cocok setelah dicerminkan.
  const sloofKeys: string[] = [];
  const otherKeys = new Set(Object.values(L.sloof_keys || {}).flat());
  for (const key of site.sloof_removed || []) {
    if (otherKeys.has(key)) continue;
    const m = /^(-?\d+),(-?\d+)-(-?\d+),(-?\d+)$/.exec(key);
    if (!m) continue;
    const x1 = Math.round(X(lowest, Number(m[1]) / 100) * 100);
    const x2 = Math.round(X(lowest, Number(m[3]) / 100) * 100);
    sloofKeys.push(`${x1},${m[2]}-${x2},${m[4]}`, `${x2},${m[4]}-${x1},${m[2]}`);
  }
  const keys = Array.from(new Set(sloofKeys));
  // Update 22 Des: balok otomatis yang dihapus / diganti juga berlaku di salinan unit.
  const otherBeam = new Set(Object.values(L.beam_keys || {}).flat());
  const beamKeys = (site.beams_removed || []).flatMap((key) => {
    const g = otherBeam.has(key) ? null : parseBeamKey(key);
    return g ? [beamKey(g.floor, X(g.floor, g.x1), g.y1, X(g.floor, g.x2), g.y2, g.area)] : [];
  });
  return {
    ...site,
    rooms: [...rooms, ...newRooms],
    stairs: newStairs.length ? [...(site.stairs || []), ...newStairs] : site.stairs,
    ...(mezz.length ? { mezz: [...(site.mezz || []), ...mezz] } : {}),
    ...(land.length ? { land: [...(site.land || []), ...land] } : {}),
    walls: [...site.walls, ...walls],
    ...(areas.length ? { areas: [...(site.areas || []), ...areas] } : {}),
    ...(objects.length ? { objects: [...(site.objects || []), ...objects] } : {}),
    ...(notes.length ? { notes: [...(site.notes || []), ...notes] } : {}),
    ...(overrides.length ? { column_overrides: [...(site.column_overrides || []), ...overrides] } : {}),
    ...(manCols.length ? { manual_columns: [...(site.manual_columns || []), ...manCols] } : {}),
    ...(sloofAdd.length ? { sloof_added: [...(site.sloof_added || []), ...sloofAdd] } : {}),
    ...(keys.length ? { sloof_removed: [...(site.sloof_removed || []), ...keys] } : {}),
    ...(beamKeys.length ? { beams_removed: [...(site.beams_removed || []), ...beamKeys] } : {}),
    ...(beams.length ? { beams_added: [...(site.beams_added || []), ...beams] } : {}),
    ...(wallBeams.length ? { wall_beams: [...(site.wall_beams || []), ...wallBeams] } : {}),
    ...(plumb && (plumb.points.length || plumb.pipes.length) ? { plumbing: { points: [...site.plumbing!.points, ...plumb.points], pipes: [...site.plumbing!.pipes, ...plumb.pipes] } } : {}),
    unit_layout: {
      ...L,
      detached: [...detachedUnits(site), k].sort((a, b) => a - b),
      ...(keys.length ? { sloof_keys: { ...(L.sloof_keys || {}), [k]: keys } } : {}),
      ...(beamKeys.length ? { beam_keys: { ...(L.beam_keys || {}), [k]: beamKeys } } : {}),
    },
  };
}

/** Kembalikan unit berbeda ke-k menjadi duplikat biasa (semua objek unit itu dihapus). */
export function reattachUnit(site: RabSiteModel, k: number): RabSiteModel {
  const L = site.unit_layout;
  if (!L) return site;
  const det = detachedUnits(site).filter((x) => x !== k);
  const drop = <X extends { unit_k?: number }>(a: X[] | undefined) => (a ? a.filter((x) => x.unit_k !== k) : a);
  const keys = new Set(L.sloof_keys?.[k] || []);
  const sk = { ...(L.sloof_keys || {}) };
  delete sk[k];
  const bkeys = new Set(L.beam_keys?.[k] || []);
  const bk = { ...(L.beam_keys || {}) };
  delete bk[k];
  return {
    ...site,
    rooms: site.rooms.filter((r) => r.unit_k !== k),
    stairs: drop(site.stairs),
    ...(site.mezz ? { mezz: drop(site.mezz) } : {}),
    ...(site.land ? { land: drop(site.land) } : {}),
    walls: site.walls.filter((w) => w.unit_k !== k),
    areas: drop(site.areas),
    objects: drop(site.objects),
    notes: drop(site.notes),
    column_overrides: drop(site.column_overrides),
    manual_columns: drop(site.manual_columns),
    sloof_added: drop(site.sloof_added),
    beams_added: drop(site.beams_added),
    ...(site.wall_beams ? { wall_beams: drop(site.wall_beams) } : {}),
    ...(site.sloof_removed ? { sloof_removed: site.sloof_removed.filter((x) => !keys.has(x)) } : {}),
    ...(site.beams_removed ? { beams_removed: site.beams_removed.filter((x) => !bkeys.has(x)) } : {}),
    ...(site.plumbing ? { plumbing: { points: site.plumbing.points.filter((x) => x.unit_k !== k), pipes: site.plumbing.pipes.filter((x) => x.unit_k !== k) } } : {}),
    unit_layout: { ...L, detached: det.length ? det : undefined, sloof_keys: Object.keys(sk).length ? sk : undefined, beam_keys: Object.keys(bk).length ? bk : undefined },
  };
}
