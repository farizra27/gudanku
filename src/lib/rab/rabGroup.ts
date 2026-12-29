/**
 * 27 Des: grup ruangan. Beberapa ruangan (boleh beda lantai) digeser & diputar sebagai satu benda dengan satu anchor.
 * Isi yang ikut: tangga, furnitur, struktur, pipa, dan benda lain yang berada di dalam ruangan grup.
 */
import type { RabGroundSlope, RabPipeMove, RabRoad, RabRoomGroup, RabSiteModel } from '@/types/rab';
import { bboxOf, distToSeg, lineKey as wallKey, normRot, pointInPoly, rotatePt, type Pt } from './rabGeom';
import { floorKey, floorsOf, layoutSite, roomEdges, roomPolyOf } from './rabPlan';
import { plintSegments } from './rabPlint';
import { facadeOf } from './rabFacing';
import { plotsOn, stickToPlots } from './rabPlot';
import { stairCenter, stairGeometry } from './rabStairs';
import { areaWallBeams, autoBeamSegs, parseBeamKey, sloofSegments } from './rabStructure';
import { lockPos, mapSite, turnCompass } from './rabTemplate';
import { autoMergeSides } from './rabWallCycle';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r4 = (v: number) => Math.round(v * 10000) / 10000;

export const groupsOf = (site: RabSiteModel): RabRoomGroup[] => site.room_groups || [];
export const groupById = (site: RabSiteModel, id: string | null | undefined) => (id ? groupsOf(site).find((g) => g.id === id) : undefined);
export const groupOfRoom = (site: RabSiteModel, roomId: string) => groupsOf(site).find((g) => g.room_ids.includes(roomId));

const put = (site: RabSiteModel, list: RabRoomGroup[]): RabSiteModel => ({ ...site, room_groups: list.length ? list : undefined });
export const patchGroup = (site: RabSiteModel, id: string, p: Partial<RabRoomGroup>): RabSiteModel => put(site, groupsOf(site).map((g) => (g.id === id ? { ...g, ...p } : g)));
export const ungroup = (site: RabSiteModel, id: string): RabSiteModel => put(site, groupsOf(site).filter((g) => g.id !== id));

/** Ruangan yang sudah dihapus dikeluarkan; grup dengan kurang dari 2 ruangan dibubarkan. */
export function cleanGroups(site: RabSiteModel): RabSiteModel {
  if (!site.room_groups) return site;
  const ids = new Set(site.rooms.map((r) => r.id));
  if (site.room_groups.length && site.room_groups.every((g) => g.room_ids.length > 1 && g.room_ids.every((x) => ids.has(x)))) return site;
  return put(
    site,
    site.room_groups.map((g) => ({ ...g, room_ids: g.room_ids.filter((x) => ids.has(x)) })).filter((g) => g.room_ids.length > 1)
  );
}

/** Ganti isi grup; ruangan yang diambil keluar dari grup lamanya. */
export function setGroupRooms(site: RabSiteModel, id: string, roomIds: string[]): RabSiteModel {
  const want = new Set(roomIds);
  return cleanGroups(put(site, groupsOf(site).map((g) => ({ ...g, room_ids: g.id === id ? [...want] : g.room_ids.filter((x) => !want.has(x)) }))));
}

export function makeGroup(site: RabSiteModel, roomIds: string[], id: string): RabSiteModel {
  let k = groupsOf(site).length + 1;
  while (groupsOf(site).some((g) => g.name === `Grup ${k}`)) k++;
  return setGroupRooms(put(site, [...groupsOf(site), { id, name: `Grup ${k}`, room_ids: [] }]), id, roomIds);
}

/** Poligon ruangan grup (semua lantai, atau satu lantai). */
export function groupPolys(site: RabSiteModel, roomIds: string[], floor?: number, pos = layoutSite(site)): { id: string; poly: Pt[] }[] {
  const want = new Set(roomIds);
  return site.rooms.flatMap((r) => {
    const rc = want.has(r.id) && (floor == null || floorKey(r) === floor) ? pos.get(r.id) : undefined;
    return rc ? [{ id: r.id, poly: roomPolyOf(r, rc) }] : [];
  });
}

export function groupAnchor(site: RabSiteModel, g: RabRoomGroup): Pt {
  if (g.anchor) return g.anchor;
  const pts = groupPolys(site, g.room_ids).flatMap((p) => p.poly);
  if (!pts.length) return [0, 0];
  const b = bboxOf(pts);
  return [Math.round((b.x0 + b.x1) * 50) / 100, Math.round((b.y0 + b.y1) * 50) / 100];
}

// ---------------------------------------------------------------- geser & putar

interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
const mid = (l: Line): Pt => [(l.x1 + l.x2) / 2, (l.y1 + l.y2) / 2];
const edgeDist = (poly: Pt[], p: Pt) => Math.min(...poly.map((a, i) => distToSeg(p, a, poly[(i + 1) % poly.length])));

/** Mana yang ikut grup: `at` = benda bertitik tengah, `line` = garis di dinding; `other` = garis itu juga milik ruangan di luar grup. */
function ownership(site: RabSiteModel, ids: Set<string>) {
  const pos = layoutSite(site);
  const [mine, rest] = [new Map<number, Pt[][]>(), new Map<number, Pt[][]>()];
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const m = ids.has(r.id) ? mine : rest;
    m.set(floorKey(r), [...(m.get(floorKey(r)) || []), roomPolyOf(r, rc)]);
  }
  const strict = (m: Map<number, Pt[][]>, f: number, p: Pt) => (m.get(f) || []).some((q) => pointInPoly(q, p[0], p[1]) && edgeDist(q, p) > 0.01);
  const near = (m: Map<number, Pt[][]>, f: number, p: Pt, d = 0.2) => (m.get(f) || []).some((q) => pointInPoly(q, p[0], p[1]) || edgeDist(q, p) < d);
  return {
    at: (f: number | null | undefined, x: number, y: number) => {
      const [k, p] = [f ?? 1, [x, y] as Pt];
      return strict(mine, k, p) || (!strict(rest, k, p) && near(mine, k, p));
    },
    line: (f: number, l: Line) => near(mine, f, mid(l), 0.1),
    other: (f: number, l: Line) => near(rest, f, mid(l), 0.05),
    any: (x: number, y: number) => [...mine.keys()].some((f) => near(mine, f, [x, y])),
  };
}

const lineKey = (k: string): Line | null => {
  const m = /(-?\d+),(-?\d+)-(-?\d+),(-?\d+)$/.exec(k);
  if (!m) return null;
  const [x1, y1, x2, y2] = m.slice(1).map((v) => Number(v) / 100);
  return { x1, y1, x2, y2 };
};
type Seg = Line & { key: string };

/** Kunci segmen otomatis setelah digeser/diputar: dicari di segmen denah baru, karena arah & pembulatannya bisa berubah. */
function rekey(keys: string[], from: Seg[], to: Seg[], floorOf: (k: string) => number, own: ReturnType<typeof ownership>, map: (l: Line) => Line): string[] {
  const old = new Map(from.map((s) => [s.key, s]));
  const out = keys.flatMap((k) => {
    const s: Line | null = old.get(k) ?? lineKey(k);
    if (!s || !own.line(floorOf(k), s)) return [k];
    const m = map(s);
    const [A, B]: [Pt, Pt] = [[m.x1, m.y1], [m.x2, m.y2]];
    const hit = to.filter((t) => floorOf(t.key) === floorOf(k) && [[t.x1, t.y1], [t.x2, t.y2]].every((p) => distToSeg(p as Pt, A, B) < 0.03));
    return [...(own.other(floorOf(k), s) ? [k] : []), ...hit.map((t) => t.key)];
  });
  return [...new Set(out)];
}

const allBeams = (s: RabSiteModel): Seg[] => [
  ...floorsOf(s).flatMap((f) => [f, f + 1].flatMap((g) => (['BALOK', 'RING'] as const).flatMap((k) => autoBeamSegs(s, g, k, layoutSite(s), true)))),
  ...floorsOf(s).flatMap((f) => areaWallBeams({ ...s, beams_removed: undefined }, f).map((b) => ({ key: b.key, x1: b.a[0], y1: b.a[1], x2: b.b[0], y2: b.b[1] }))),
];
const allPlint = (s: RabSiteModel): Seg[] => floorsOf(s).flatMap((f) => plintSegments(s, f));
const plintFloor = (low: number) => (k: string) => (k.includes(':') ? Number(k.split(':')[0]) : low);

/** Seluruh denah ikut, termasuk taman, pagar & benda di luar bangunan. */
const EVERYTHING: ReturnType<typeof ownership> = { at: () => true, line: () => true, other: () => false, any: () => true };

/** Petakan ruangan `ids` beserta isinya lewat rotasi `deg` di `c` lalu geser `d`. */
function transform(site0: RabSiteModel, ids: Set<string>, c: Pt, deg: number, d: Pt, whole = false): RabSiteModel {
  const site = lockPos(site0);
  const own = whole ? EVERYTHING : ownership(site, ids);
  const low = floorsOf(site)[0] ?? 1;
  const ang = normRot(deg);
  const free = ang % 90 !== 0;
  // Sudut bebas disimpan lebih teliti supaya diputar balik kembali ke angka semula.
  const dp = free ? 5 : 4;
  const move = (x: number, y: number): Pt => {
    const p = ang ? rotatePt([x, y], ang, c) : [x, y];
    return [p[0] + d[0], p[1] + d[1]];
  };
  const mapLine = (l: Line): Line => {
    const [a, b] = [move(l.x1, l.y1), move(l.x2, l.y2)];
    return { x1: a[0], y1: a[1], x2: b[0], y2: b[1] };
  };
  const lineOf = <T extends Line>(l: T[] | undefined, f: (x: T) => number) => new Set(l?.filter((x) => own.line(f(x), x)));
  const atOf = <T extends { x: number; y: number; floor?: number | null }>(l: T[] | undefined) => new Set(l?.filter((x) => own.at(x.floor, x.x, x.y)));

  const roomSet = new Set(site.rooms.filter((r) => ids.has(r.id)));
  const pick = {
    walls: new Set(site.walls.filter((w) => w.x != null && w.y != null && own.line(w.floor ?? 1, { x1: w.x, y1: w.y, x2: w.x + (w.dir === 'V' ? 0 : w.length), y2: w.y + (w.dir === 'V' ? w.length : 0) }))),
    stairs: new Set(site.stairs?.filter((s) => (whole || !s.trap_free) && own.at(s.floor, ...stairCenter(stairGeometry(s))))),
    mezz: atOf(site.mezz),
    land: atOf(site.land),
    areas: new Set(site.areas?.filter((a) => (a.attach ? ids.has(a.attach.room_id) : own.at(a.floor, a.x + a.w / 2, a.y + a.h / 2)))),
    objects: atOf(site.objects),
    notes: atOf(site.notes),
    furniture: atOf(site.furniture),
    manual_columns: atOf(site.manual_columns),
    column_overrides: new Set(site.column_overrides?.filter((o) => own.line(o.floor, { x1: o.x, y1: o.y, x2: o.x, y2: o.y }))),
    sloof_added: lineOf(site.sloof_added, () => low),
    beams_added: lineOf(site.beams_added, (b) => b.floor),
    wall_beams: lineOf(site.wall_beams, (b) => b.floor),
    plint_added: lineOf(site.plint_added, (b) => b.floor),
    points: atOf(site.plumbing?.points),
    pipes: new Set(site.plumbing?.pipes.filter((p) => p.pts.length > 0 && p.pts.every(([x, y]) => own.at(p.floor, x, y)))),
  };
  const only = <T,>(l: T[] | undefined, s: Set<T>) => l && l.filter((x) => s.has(x));
  const roofIn = !!site.rooftop && ids.has(site.rooftop.room_id);
  const sub: RabSiteModel = {
    ...site,
    rooms: only(site.rooms, roomSet)!,
    walls: only(site.walls, pick.walls)!,
    stairs: only(site.stairs, pick.stairs),
    mezz: only(site.mezz, pick.mezz),
    land: only(site.land, pick.land),
    areas: only(site.areas, pick.areas),
    objects: only(site.objects, pick.objects),
    notes: only(site.notes, pick.notes),
    furniture: only(site.furniture, pick.furniture),
    manual_columns: only(site.manual_columns, pick.manual_columns),
    column_overrides: only(site.column_overrides, pick.column_overrides),
    sloof_added: only(site.sloof_added, pick.sloof_added),
    beams_added: only(site.beams_added, pick.beams_added),
    wall_beams: only(site.wall_beams, pick.wall_beams),
    plint_added: only(site.plint_added, pick.plint_added),
    sloof_removed: undefined,
    beams_removed: undefined,
    plint_removed: undefined,
    plumbing: site.plumbing && { points: only(site.plumbing.points, pick.points)!, pipes: only(site.plumbing.pipes, pick.pipes)! },
    rooftop: roofIn ? site.rooftop : undefined,
  };
  const out = mapSite(sub, (_f, x, y) => move(x, y), ang, { dp, low });
  /** Pasang hasilnya kembali di urutan semula. */
  const back = <T,>(all: T[] | undefined, s: Set<T>, now: T[] | undefined): T[] | undefined => {
    if (!all || !s.size) return all;
    let i = 0;
    return all.map((x) => (s.has(x) ? now![i++] : x));
  };
  const keepCols = (site.column_overrides || []).filter((o) => pick.column_overrides.has(o) && own.other(o.floor, { x1: o.x, y1: o.y, x2: o.x, y2: o.y }));
  let next: RabSiteModel = {
    ...site,
    rooms: back(site.rooms, roomSet, out.rooms)!.map((r) => (ang && ids.has(r.id) && normRot(r.rot) % 90 === 0 ? { ...r, x: r4(r.x!), y: r4(r.y!), rot: normRot(r.rot) || undefined } : r)),
    walls: back(site.walls, pick.walls, out.walls)!,
  };
  const lists = ['stairs', 'mezz', 'land', 'areas', 'objects', 'notes', 'furniture', 'manual_columns', 'sloof_added', 'beams_added', 'wall_beams', 'plint_added'] as const;
  for (const k of lists) if (pick[k].size) next = { ...next, [k]: back(site[k] as unknown[], pick[k] as Set<unknown>, out[k] as unknown[]) };
  // Kolom di dinding bersama: ruangan yang ditinggal tetap memakai setelannya.
  if (pick.column_overrides.size) next.column_overrides = [...back(site.column_overrides, pick.column_overrides, out.column_overrides)!, ...keepCols];
  if (site.plumbing) next.plumbing = { points: back(site.plumbing.points, pick.points, out.plumbing!.points)!, pipes: back(site.plumbing.pipes, pick.pipes, out.plumbing!.pipes)! };
  if (roofIn) next.rooftop = out.rooftop;

  const quarter = free ? null : ang / 90;
  if (!whole && quarter && site.wp_facade && site.wp_facade !== 'NONE' && site.rooms.every((r) => ids.has(r.id))) next.wp_facade = turnCompass(site.wp_facade, quarter) as RabSiteModel['wp_facade'];
  next = movePipeEdits(next, own, move, quarter);
  next = autoMergeSides(next, [...ids]);

  // Terakhir: segmen struktur & plint otomatis yang dihapus / diganti user dicocokkan dengan segmen denah baru.
  const [plain, bare] = [site, next];
  const bFloor = (k: string) => parseBeamKey(k)?.floor ?? low;
  const sync = (removed: 'sloof_removed' | 'beams_removed' | 'plint_removed', added: 'sloof_added' | 'beams_added' | null, segs: (s: RabSiteModel) => Seg[], fl: (k: string) => number) => {
    const keys = plain[removed];
    if (!keys?.length) return;
    const [a, b] = [segs(plain), segs({ ...bare, [removed]: undefined })];
    next = { ...next, [removed]: rekey(keys, a, b, fl, own, mapLine) };
    if (added && plain[added]?.some((x) => x.auto_key)) {
      const was = new Map(plain[added]!.map((x) => [x.id, x]));
      next = { ...next, [added]: next[added]!.map((x) => (x.auto_key ? { ...x, auto_key: rekey([was.get(x.id)!.auto_key!], a, b, fl, own, mapLine).pop() ?? x.auto_key } : x)) };
    }
  };
  sync('sloof_removed', 'sloof_added', (s) => sloofSegments(s, layoutSite(s), true), () => low);
  sync('beams_removed', 'beams_added', allBeams, bFloor);
  sync('plint_removed', null, allPlint, plintFloor(low));
  return next;
}

/** Sisi pipa & pembungkus yang diatur sendiri. Sudut bebas: jalurnya kembali otomatis karena sisinya tidak lagi searah sumbu. */
function movePipeEdits(site: RabSiteModel, own: ReturnType<typeof ownership>, move: (x: number, y: number) => Pt, quarter: number | null): RabSiteModel {
  const inG = (m: Pick<RabPipeMove, 'at'>) => own.any(m.at[0], m.at[1]);
  const [ox, oy] = move(0, 0);
  const vec = (x: number, y: number): Pt => {
    const p = move(x, y);
    return [r3(p[0] - ox), r3(p[1] - oy)];
  };
  const run = <T extends Pick<RabPipeMove, 'ax' | 'at' | 'from' | 'to'>>(m: T): T => {
    const at = move(m.at[0], m.at[1]);
    if (m.ax === 2) return { ...m, at: [r3(at[0]), r3(at[1]), m.at[2]] };
    const ax = (quarter! % 2 ? 1 - m.ax : m.ax) as 0 | 1;
    const end = (v: number) => r3(move(...((m.ax === 0 ? [v, m.at[1]] : [m.at[0], v]) as Pt))[ax]);
    const [a, b] = [end(m.from), end(m.to)];
    return { ...m, ax, at: [r3(at[0]), r3(at[1]), m.at[2]], from: Math.min(a, b), to: Math.max(a, b) };
  };
  let next = site;
  const mv = site.pipe_edits?.moves;
  if (mv?.some(inG)) {
    const moves = mv.flatMap((m): RabPipeMove[] => {
      if (!inG(m)) return [m];
      if (quarter == null) return [];
      const [dx, dy] = vec(m.dx, m.dy);
      return [{ ...run(m), dx, dy, ...(m.add ? { add: { ...m.add, pts: m.add.pts.map(([x, y, z]) => [...(move(x, y).map(r3) as Pt), z] as [number, number, number]) } } : {}) }];
    });
    next = { ...next, pipe_edits: { ...site.pipe_edits, moves: moves.length ? moves : undefined } };
  }
  if (site.pipe_boxes?.some((b) => b.pipes.some(inG))) {
    const list = site.pipe_boxes.flatMap((b) => (!b.pipes.some(inG) ? [b] : quarter == null ? [] : [{ ...b, pipes: b.pipes.map(run), ...(quarter ? { pad: undefined } : {}) }]));
    next = { ...next, pipe_boxes: list.length ? list : undefined };
  }
  return next;
}

/** Ruangan grup + ruangan ekstra yang digabung ke dalamnya. */
const memberSet = (site: RabSiteModel, g: RabRoomGroup) => {
  const s = new Set(g.room_ids);
  for (const r of site.rooms) if (r.merged_into_id && s.has(r.merged_into_id)) s.add(r.id);
  return s;
};

/**
 * Dinding dianggap segaris bila jaraknya sama setelah dibulatkan ke cm. Pada sudut miring, dinding bersama bisa jatuh tepat
 * di batas pembulatan lalu terhitung dua kali. Cari geseran terkecil (maks. 7 mm) yang menjaga jumlah garis dinding tetap sama.
 */
function nudge(site: RabSiteModel, ids: Set<string>, c: Pt, deg: number, d: Pt): Pt {
  const base = lockPos(site);
  const rooms = base.rooms.filter((r) => ids.has(r.id));
  const edges = (s: RabSiteModel) => {
    const pos = layoutSite(s);
    return s.rooms.flatMap((r) => roomEdges(r, pos.get(r.id)!).map((e) => ({ f: floorKey(r), o: e.o, c: e.c, ang: e.ang ?? 0 })));
  };
  type E = ReturnType<typeof edges>[number];
  const count = (l: E[], n: Pt) => {
    const keys = new Set<string>();
    let gap = 1;
    for (const e of l) {
      const t = (e.ang * Math.PI) / 180;
      const v = (e.c + (e.o === 'H' ? n[1] : e.o === 'V' ? n[0] : n[1] * Math.cos(t) - n[0] * Math.sin(t))) * 100;
      gap = Math.min(gap, Math.abs(v - Math.floor(v) - 0.5));
      keys.add(`${e.f}|${wallKey(e.o, v / 100, e.ang)}`);
    }
    return { n: keys.size, gap };
  };
  const only = { ...base, rooms };
  const want = count(edges(only), [0, 0]).n;
  const ang = normRot(deg);
  const after = edges(mapSite(only, (_f, x, y) => { const p = ang ? rotatePt([x, y], ang, c) : [x, y]; return [p[0] + d[0], p[1] + d[1]]; }, ang, { dp: ang % 90 ? 5 : 4 }));
  let best: { at: Pt; s: number } = { at: [0, 0], s: Infinity };
  const step = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5];
  const tries = step.flatMap((x) => step.map((y): Pt => [x / 1000, y / 1000])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  for (const at of tries) {
    const k = count(after, at);
    // 0,02 = 0,2 mm dari batas pembulatan cm.
    const s = Math.abs(k.n - want) * 10 + (k.gap < 0.02 ? 1 : 0);
    if (s < best.s) best = { at, s };
    if (!s) break;
  }
  return best.at;
}

/** Grup lain yang seluruh ruangannya ikut dipindahkan (pilihan sementara boleh memuat grup): anchor & sudutnya ikut. */
function carryInner(site: RabSiteModel, id: string, ids: Set<string>, c: Pt, deg: number, d: Pt, t: Pt): RabSiteModel {
  const inner = (g: RabRoomGroup) => g.id !== id && g.room_ids.every((x) => ids.has(x));
  if (!groupsOf(site).some(inner)) return site;
  return put(
    site,
    groupsOf(site).map((g) => {
      if (!inner(g)) return g;
      const a = g.anchor && rotatePt(g.anchor, deg, c);
      const o = rotatePt(g.off ?? [0, 0], deg);
      const off: Pt = [r4(o[0] + t[0]), r4(o[1] + t[1])];
      return { ...g, anchor: a && [r3(a[0] + d[0]), r3(a[1] + d[1])], rot: normRot((g.rot || 0) + deg) || undefined, off: off[0] || off[1] ? off : undefined };
    })
  );
}

export function moveGroup(site: RabSiteModel, id: string, dx: number, dy: number): RabSiteModel {
  const g = groupById(site, id);
  if (!g || (Math.abs(dx) < 5e-4 && Math.abs(dy) < 5e-4)) return site;
  const ids = memberSet(site, g);
  const d: Pt = [r3(dx), r3(dy)];
  // Selama tidak diputar, geseran sekian cm tidak mengubah garis dinding.
  const n: Pt = g.rot ? nudge(site, ids, [0, 0], 0, d) : [0, 0];
  const next = carryInner(transform(site, ids, [0, 0], 0, [d[0] + n[0], d[1] + n[1]]), id, ids, [0, 0], 0, d, n);
  const off: Pt = [r3((g.off?.[0] ?? 0) + n[0]), r3((g.off?.[1] ?? 0) + n[1])];
  return patchGroup(next, id, { ...(g.anchor ? { anchor: [r3(g.anchor[0] + d[0]), r3(g.anchor[1] + d[1])] } : {}), off: off[0] || off[1] ? off : undefined });
}

/** Putar seluruh grup `deg` derajat (searah jarum jam) di anchor-nya. */
export function rotateGroup(site: RabSiteModel, id: string, deg: number): RabSiteModel {
  const g = groupById(site, id);
  if (!g || !normRot(deg)) return site;
  // Anchor dipatok supaya putaran berikutnya tetap di titik yang sama walau kotak pembatasnya berubah.
  const c = groupAnchor(site, g);
  const ids = memberSet(site, g);
  const rot = normRot((g.rot || 0) + deg);
  // Geseran halus putaran sebelumnya dilepas dulu, supaya diputar balik kembali persis ke tempat semula.
  const o = g.off ? rotatePt([-g.off[0], -g.off[1]], deg) : [0, 0];
  const n: Pt = rot ? nudge(site, ids, c, deg, [o[0], o[1]]) : [0, 0];
  const off: Pt | undefined = n[0] || n[1] ? n : undefined;
  const t: Pt = [o[0] + n[0], o[1] + n[1]];
  return patchGroup(carryInner(transform(site, ids, c, deg, t), id, ids, c, deg, [0, 0], t), id, { anchor: c, rot: rot || undefined, off });
}

const ROAD_SIDES: RabRoad['side'][] = ['BELAKANG', 'KANAN', 'DEPAN', 'KIRI'];
const turnSide = <T extends RabGroundSlope['dir']>(s: T, q: number): T => ROAD_SIDES[(ROAD_SIDES.indexOf(s) + q) % 4] as T;
/** Jalan diputar q × 90°. AWAL = ujung kiri / atas, jadi ujung tingginya bertukar setiap kali jalan tegak menjadi mendatar. */
function turnRoad(r: RabRoad, q: number): RabRoad {
  let o = r;
  for (let i = 0; i < q; i++) {
    const upright = o.side === 'KANAN' || o.side === 'KIRI';
    o = { ...o, side: turnSide(o.side, 1), ...(o.up && upright ? { up: o.up === 'AWAL' ? ('AKHIR' as const) : ('AWAL' as const) } : {}) };
  }
  return o;
}

/** Putar seluruh denah semua lantai beserta tanah, taman, struktur & jalannya `deg` derajat searah jarum jam. */
export function turnSite(site: RabSiteModel, deg: number): RabSiteModel {
  if (!normRot(deg) || !site.rooms.length) return site;
  const ids = new Set(site.rooms.map((r) => r.id));
  const was = site.turned;
  const now = normRot((was?.deg ?? 0) + deg);
  // Titik putarnya dipatok sejak putaran pertama, supaya diputar balik kembali ke tempat semula.
  const b = bboxOf([...groupPolys(site, [...ids]).flatMap((p) => p.poly), ...(site.plots || []).flatMap((p) => p.pts)]);
  const c: Pt = was?.at ?? [Math.round((b.x0 + b.x1) * 10) / 20, Math.round((b.y0 + b.y1) * 10) / 20];
  const o = was?.off ? rotatePt([-was.off[0], -was.off[1]], deg) : [0, 0];
  const n: Pt = now ? nudge(site, ids, c, deg, [o[0], o[1]]) : [0, 0];
  const t: Pt = [o[0] + n[0], o[1] + n[1]];
  const move = (p: Pt): Pt => {
    const q = rotatePt(p, deg, c);
    return [q[0] + t[0], q[1] + t[1]];
  };
  let next = carryInner(transform(site, ids, c, deg, t, true), '', ids, c, deg, [0, 0], t);
  const dp = normRot(deg) % 90 ? 1e5 : 1e4;
  if (site.plots) next.plots = site.plots.map((p) => ({ ...p, pts: p.pts.map((q) => move(q).map((v) => Math.round(v * dp) / dp) as Pt) }));
  // Jalan, kemiringan tanah & fasad hanya mengenal empat arah: ikut kelipatan 90° terdekat.
  const q = (Math.round(now / 90) - Math.round((was?.deg ?? 0) / 90) + 4) % 4;
  if (q) {
    if (site.road) next.road = turnRoad(site.road, q);
    if (site.ground) next.ground = { ...site.ground, dir: turnSide(site.ground.dir, q) };
    if (site.wp_facade !== 'NONE') next.wp_facade = turnCompass(facadeOf(site), q) as RabSiteModel['wp_facade'];
  }
  // Jarak & diameter begel sendiri memakai letak kolom / balok sebagai kunci.
  const rebar = site.structure?.rebar;
  if (site.structure && rebar && (rebar.own || rebar.own_d)) {
    const at = (s: string) => move(s.split(',').map((v) => Number(v) / 100) as Pt).map((v) => Math.round(v * 100) || 0).join(',');
    const keys = (o2?: Record<string, number>) => o2 && Object.fromEntries(Object.entries(o2).map(([k, v]) => {
      const [kind, f, p] = k.split('|');
      return [p ? `${kind}|${f}|${p.split('_').map(at).sort().join('_')}` : k, v];
    }));
    next = { ...next, structure: { ...site.structure, rebar: { ...rebar, ...(rebar.own ? { own: keys(rebar.own) } : {}), ...(rebar.own_d ? { own_d: keys(rebar.own_d) } : {}) } } };
  }
  return { ...next, turned: now ? { deg: now, at: c, ...(n[0] || n[1] ? { off: n } : {}) } : undefined };
}

/** Atap otomatis hanya mengenal arah mata angin: benar pada kelipatan 90°. */
export const groupHasRoof = (site: RabSiteModel, g: RabRoomGroup): boolean => g.room_ids.some((id) => id === site.rooftop?.room_id || !!site.rooms.find((r) => r.id === id)?.roof || !!site.rooms.find((r) => r.id === id)?.voids?.some((v) => v.kind === 'KUDA'));

// ---------------------------------------------------------------- tempel

const STICK = 0.25;
/** Geseran grup: kelipatan 5 cm, lalu sudut ke sudut ruangan lain, tepi sejajar, dan sisi tanah. */
export function snapGroup(site: RabSiteModel, floor: number, moving: Pt[][], others: Pt[][], dx: number, dy: number): Pt {
  const g: Pt = [Math.round(dx * 20) / 20, Math.round(dy * 20) / 20];
  const mine = moving.flat().map(([x, y]) => [x + g[0], y + g[1]] as Pt);
  const theirs = others.flat();
  let best: Pt | null = null;
  let bd = STICK;
  for (const m of mine)
    for (const q of theirs) {
      const k = Math.hypot(q[0] - m[0], q[1] - m[1]);
      if (k < bd) [bd, best] = [k, [q[0] - m[0], q[1] - m[1]]];
    }
  if (best) return [r3(g[0] + best[0]), r3(g[1] + best[1])];
  const axis = (i: 0 | 1) => {
    let [d, k] = [0, STICK];
    for (const m of mine) for (const q of theirs) if (Math.abs(q[i] - m[i]) < k) [k, d] = [Math.abs(q[i] - m[i]), q[i] - m[i]];
    return d;
  };
  const s: Pt = [g[0] + axis(0), g[1] + axis(1)];
  const plots = plotsOn(site, floor);
  for (const p of plots.length ? moving : []) {
    const h = stickToPlots(p.map(([x, y]) => [x + g[0], y + g[1]] as Pt), plots);
    if (h) return [r3(g[0] + h.dx), r3(g[1] + h.dy)];
  }
  return [r3(s[0]), r3(s[1])];
}
