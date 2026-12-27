/**
 * 27 Des: pilih banyak dots sekaligus (ruangan, tanah, dinding tambahan, dak dalam, void, balok, garis atap) lalu geser
 * bersama. Semua jenis dijadikan daftar titik dunia yang sama (`DotObj`), jadi satu pilihan boleh lintas objek.
 */
import type { RabSiteModel } from '@/types/rab';
import { fromWorldPoly, normRot, type Pt } from './rabGeom';
import { floorKey, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import { extraWallPts } from './rabExtraWall';
import { carryExtraWalls, moveExtraWall } from './rabExtraWallEdit';
import { innerSlabWorld, voidWorld } from './rabRoomExtras';
import { autoMergeSides } from './rabWallCycle';
import { plotsOn, setPlot } from './rabPlot';
import { patchEditBeam, type EditBeam } from './rabBeamEdit';
import { patchRoofLine, rooftopRooms, roofOf } from './rabRooftop';

export type DotKind = 'ROOM' | 'PLOT' | 'WALL' | 'SLAB' | 'VOID' | 'BEAM' | 'ROOF';
export interface DotObj {
  /** Memuat jumlah titik: bila titiknya ditambah/dihapus, pilihan lama gugur sendiri. */
  id: string;
  kind: DotKind;
  /** Id ruangan / tanah / balok, dan id di dalamnya (dinding, void, garis atap). */
  a: string;
  b?: string;
  closed: boolean;
  pts: Pt[];
}
export interface DotHit {
  ref: string;
  obj: DotObj;
  i: number;
  p: Pt;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const near = (a: Pt, b: Pt, d: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) < d;
export const dotRef = (o: DotObj, i: number) => `${o.id}#${i}`;

/** Semua objek ber-dots di lantai ini. */
export function dotObjs(site: RabSiteModel, floor: number, beams: EditBeam[] = [], pos: Map<string, Rect> = layoutSite(site)): DotObj[] {
  const out: DotObj[] = [];
  const add = (kind: DotKind, pts: Pt[], closed: boolean, a: string, b?: string) => pts.length > 1 && out.push({ id: `${kind}|${a}|${b ?? ''}|${pts.length}`, kind, a, b, closed, pts });
  for (const r of site.rooms) {
    const rc = floorKey(r) === floor && !r.view_hidden ? pos.get(r.id) : undefined;
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    add('ROOM', poly, true, r.id);
    for (const w of r.extra_walls || []) add('WALL', extraWallPts(w, poly), false, r.id, w.id);
    if (r.inner_slab_polygon) add('SLAB', innerSlabWorld(r, rc).map((q): Pt => [q.x, q.y]), true, r.id);
    // Void kuda-kuda & manhole punya aturan ukuran sendiri.
    for (const v of r.voids || []) if (v.kind !== 'KUDA' && v.kind !== 'MANHOLE') add('VOID', voidWorld(v, rc).map((q): Pt => [q.x, q.y]), true, r.id, v.id);
  }
  for (const p of plotsOn(site, floor)) if (!p.lock) add('PLOT', p.pts, true, p.id);
  for (const b of beams) if (!b.fixed) add('BEAM', [[b.x1, b.y1], [b.x2, b.y2]], false, b.id);
  if (site.rooftop?.floor === floor)
    for (const r of rooftopRooms(site)) {
      const roof = roofOf(site, r);
      if (roof && !roof.hide_kuda) for (const l of roof.lines || []) add('ROOF', [[l.x1, l.y1], [l.x2, l.y2]], false, r.id, l.id);
    }
  return out;
}

export const dotHits = (objs: DotObj[]): DotHit[] => objs.flatMap((obj) => obj.pts.map((p, i) => ({ ref: dotRef(obj, i), obj, i, p })));

/** Titik terpilih, ditambah titik objek lain yang tepat menempel bila `joined`. */
export function pickedDots(all: DotHit[], refs: string[], joined: boolean): DotHit[] {
  const on = new Set(refs);
  const mine = all.filter((h) => on.has(h.ref));
  return joined && mine.length ? all.filter((h) => on.has(h.ref) || mine.some((m) => near(m.p, h.p, 0.02))) : mine;
}

/** Objek yang tersentuh, dengan titik yang ikut sudah digeser. */
export function movedObjs(hits: DotHit[], [dx, dy]: Pt): DotObj[] {
  const by = new Map<DotObj, Set<number>>();
  for (const h of hits) by.set(h.obj, (by.get(h.obj) ?? new Set()).add(h.i));
  return Array.from(by, ([o, set]) => ({ ...o, pts: o.pts.map((p, i): Pt => (set.has(i) ? [r3(p[0] + dx), r3(p[1] + dy)] : p)) }));
}

/** Geseran dengan titik yang dipegang menempel ke sudut lain, sejajar sudut lain, atau per 5 cm. `lock` = arah 0/45/90°. */
export function snapDots(grab: Pt, raw: Pt, still: Pt[], lock: boolean): { d: Pt; hint: string } {
  if (lock) {
    const a = (Math.round(Math.atan2(raw[1], raw[0]) / (Math.PI / 4)) * Math.PI) / 4;
    const u: Pt = [Math.cos(a), Math.sin(a)];
    const L = Math.round((raw[0] * u[0] + raw[1] * u[1]) * 20) / 20;
    return { d: [r3(u[0] * L), r3(u[1] * L)], hint: 'Arah terkunci' };
  }
  const q: Pt = [grab[0] + raw[0], grab[1] + raw[1]];
  let best: Pt | null = null;
  for (const t of still) if (near(t, q, best ? Math.hypot(best[0] - q[0], best[1] - q[1]) : 0.2)) best = t;
  if (best) return { d: [r3(best[0] - grab[0]), r3(best[1] - grab[1])], hint: 'Menempel sudut' };
  const axis = (k: 0 | 1) => {
    let v = Math.round(raw[k] * 20) / 20;
    let d = 0.08;
    let hit = false;
    for (const t of still) {
      const e = Math.abs(t[k] - q[k]);
      if (e < d) [v, d, hit] = [t[k] - grab[k], e, true];
    }
    return { v: r3(v), hit };
  };
  const [x, y] = [axis(0), axis(1)];
  return { d: [x.v, y.v], hint: x.hit || y.hit ? 'Sejajar sudut lain' : '' };
}

/** Simpan geseran ke denah. `beams` = daftar balok yang sama dengan yang dipakai membuat titiknya. */
export function moveDots(site: RabSiteModel, hits: DotHit[], delta: Pt, beams: EditBeam[] = []): RabSiteModel {
  const objs = movedObjs(hits, delta);
  const of = (k: DotKind) => objs.filter((o) => o.kind === k);
  let s = site;
  const rooms = new Map(of('ROOM').map((o) => [o.a, o]));
  if (rooms.size) {
    // Posisi otomatis dibekukan dulu supaya ruangan lain tidak ikut berpindah.
    const pos = layoutSite(site);
    const floors = new Set(site.rooms.filter((r) => rooms.has(r.id)).map(floorKey));
    const base: RabSiteModel = { ...site, rooms: site.rooms.map((r) => (floors.has(floorKey(r)) && pos.has(r.id) ? { ...r, x: pos.get(r.id)!.x, y: pos.get(r.id)!.y } : r)) };
    const next: RabSiteModel = {
      ...base,
      rooms: base.rooms.map((r) => {
        const o = rooms.get(r.id);
        if (!o) return r;
        const f = fromWorldPoly(o.pts, normRot(r.rot));
        return { ...r, poly: f.poly, x: f.x, y: f.y, width: f.width, length: f.length };
      }),
    };
    s = autoMergeSides(carryExtraWalls(base, next), Array.from(rooms.keys()));
  }
  // Isi ruangan disimpan relatif ke ruangannya, jadi ditulis sesudah bentuk ruangan yang baru.
  const inner = [...of('SLAB'), ...of('VOID')];
  const walls = of('WALL');
  if (inner.length || walls.length) {
    const pos = layoutSite(s);
    const rel = <T extends { x: number; y: number }>(list: T[], o: DotObj, rc: Rect): T[] => list.map((q, i) => ({ ...q, x: r3(o.pts[i][0] - rc.x), y: r3(o.pts[i][1] - rc.y) }));
    if (inner.length)
      s = {
        ...s,
        rooms: s.rooms.map((r) => {
          const rc = pos.get(r.id);
          const mine = inner.filter((o) => o.a === r.id);
          if (!rc || !mine.length) return r;
          const slab = mine.find((o) => o.kind === 'SLAB');
          return {
            ...r,
            ...(slab && r.inner_slab_polygon ? { inner_slab_polygon: rel(r.inner_slab_polygon, slab, rc) } : {}),
            ...(r.voids ? { voids: r.voids.map((v) => { const o = mine.find((m) => m.b === v.id); return o ? { ...v, pts: rel(v.pts, o, rc) } : v; }) } : {}),
          };
        }),
      };
    for (const o of walls) s = moveExtraWall(s, o.a, o.b!, o.pts, pos);
  }
  for (const o of of('PLOT')) s = setPlot(s, o.a, { pts: o.pts });
  for (const o of of('ROOF')) s = patchRoofLine(s, o.a, o.b!, (l) => ({ ...l, x1: o.pts[0][0], y1: o.pts[0][1], x2: o.pts[1][0], y2: o.pts[1][1] }));
  for (const o of of('BEAM')) {
    const b = beams.find((x) => x.id === o.a);
    if (b) s = patchEditBeam(s, b, { x1: o.pts[0][0], y1: o.pts[0][1], x2: o.pts[1][0], y2: o.pts[1][1] }).site;
  }
  return s;
}
