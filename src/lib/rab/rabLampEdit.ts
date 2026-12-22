/** Update 22 Des: ubah lampu — tambah, atur, putar 90°, dan geser dengan snap ke garis tengah ruangan & lampu lain. */
import type { RabLampGroup, RabLampType, RabRoom, RabSiteModel, RabTopian } from '@/types/rab';
import { drawWallT, layoutSite, patchOpeningPlacement, placeOpenings, roomPolyOf, type PlacedOpening, type Rect } from './rabPlan';
import { fromFrame, lampCount, lampFrame, lampLayout, lampPts, lampRel, roomLamps, toFrame, topianLampKey, topianLamps, type PlacedLamp } from './rabLamp';
import { pointInPoly, type Pt } from './rabGeom';
import { topianGeom } from './rabTopian';
import { rabUid } from './rabStore';

const r3 = (v: number) => Math.round(v * 1000) / 1000;

const setRoom = (site: RabSiteModel, id: string, fn: (r: RabRoom) => RabRoom): RabSiteModel => ({ ...site, rooms: site.rooms.map((r) => (r.id === id ? fn(r) : r)) });

export function addLampGroup(site: RabSiteModel, roomId: string, type: RabLampType, n = 1): { site: RabSiteModel; id: string } {
  const id = rabUid();
  return { site: setRoom(site, roomId, (r) => ({ ...r, lamps: [...(r.lamps || []), { id, type, n }] })), id };
}

/** Ubah kelompok lampu (null = hapus). Mengubah jumlah / jarak / arah mengembalikan tata letak ke otomatis. */
export function patchLampGroup(site: RabSiteModel, roomId: string, gid: string, p: Partial<RabLampGroup> | null): RabSiteModel {
  return setRoom(site, roomId, (r) => {
    const list = (r.lamps || []).flatMap((g) => {
      if (g.id !== gid) return [g];
      if (!p) return [];
      const relayout = (['n', 'rows', 'axis', 'gap', 'margin', 'gap2', 'margin2'] as const).some((k) => k in p);
      const next: RabLampGroup = { ...g, ...(relayout ? { pts: undefined } : {}), ...p };
      (Object.keys(next) as (keyof RabLampGroup)[]).forEach((k) => next[k] === undefined && delete next[k]);
      return [next];
    });
    return { ...r, lamps: list.length ? list : undefined };
  });
}

/** Putar 90°: arah barisan bertukar; posisi hasil seret diputar di tengah kotak pasang bila masih muat, selain itu dihitung ulang. */
export function rotateLampGroup(site: RabSiteModel, roomId: string, gid: string, pos: Map<string, Rect> = layoutSite(site)): RabSiteModel {
  const r = site.rooms.find((x) => x.id === roomId);
  const g = r?.lamps?.find((x) => x.id === gid);
  const rc = pos.get(roomId);
  if (!r || !g || !rc) return site;
  const poly = roomPolyOf(r, rc);
  const f = lampFrame(r, poly, drawWallT(site));
  const axis = lampLayout(g, f).axis === 'X' ? ('Y' as const) : ('X' as const);
  if (g.pts?.length === lampCount(g)) {
    const c: Pt = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2];
    const turned = lampPts(g, poly, f).map((p) => {
      const q = toFrame(f, p);
      return fromFrame(f, [c[0] - (q[1] - c[1]), c[1] + (q[0] - c[0])]);
    });
    if (turned.every((p) => pointInPoly(poly, p[0], p[1]))) return patchLampGroup(site, roomId, gid, { axis, pts: lampRel(turned, poly) });
  }
  // Jarak/margin yang diketik untuk arah lama belum tentu muat di arah baru → kembali simetris.
  return patchLampGroup(site, roomId, gid, { axis, gap: undefined, margin: undefined, gap2: undefined, margin2: undefined });
}

/** Bukaan bertopian milik ruangan r. */
export function topianOpenings(site: RabSiteModel, roomId: string, pos: Map<string, Rect> = layoutSite(site)): PlacedOpening[] {
  return placeOpenings(site, pos).filter((o) => o.room_id === roomId && o.opening_idx >= 0 && !!topianGeom(site, o, pos));
}

export function setTopianLamp(site: RabSiteModel, o: PlacedOpening, lamp: RabTopian['lamp'] | undefined): RabSiteModel {
  if (!o.topian) return site;
  const next: RabTopian = { ...o.topian, lamp };
  if (!lamp) delete next.lamp;
  else (Object.keys(lamp) as (keyof typeof lamp)[]).forEach((k) => lamp[k] === undefined && delete lamp[k]);
  return patchOpeningPlacement(site, o.room_id, o.opening_idx, o.unit_idx, { topian: next });
}

/** Geser lampu `l` ke p (all = seluruh kelompok ikut bergeser). */
export function moveLamp(site: RabSiteModel, l: PlacedLamp, p: Pt, all: boolean, pos: Map<string, Rect> = layoutSite(site)): RabSiteModel {
  const r = site.rooms.find((x) => x.id === l.roomId);
  const rc = pos.get(l.roomId);
  if (!r || !rc) return site;
  const d: Pt = [p[0] - l.x, p[1] - l.y];
  const shift = (q: Pt, i: number): Pt => (all || i === l.i ? [q[0] + d[0], q[1] + d[1]] : q);
  if (l.op) {
    const o = placeOpenings(site, pos).find((x) => topianLampKey(x) === l.op);
    const g = o && topianGeom(site, o, pos);
    if (!o?.topian?.lamp || !g) return site;
    const pts = topianLamps(site, o, pos).map((q, i) => {
      const w = shift([q.x, q.y], i);
      const v: Pt = [w[0] - g.o[0], w[1] - g.o[1]];
      return [r3(Math.max(0, Math.min(g.len, v[0] * g.u[0] + v[1] * g.u[1]))), r3(Math.max(0, Math.min(g.depth, v[0] * g.n[0] + v[1] * g.n[1])))] as [number, number];
    });
    return setTopianLamp(site, o, { ...o.topian.lamp, pts });
  }
  const g = r.lamps?.find((x) => x.id === l.gid);
  if (!g) return site;
  const poly = roomPolyOf(r, rc);
  const pts = lampPts(g, poly, lampFrame(r, poly, drawWallT(site))).map(shift);
  if (!pts.every((q) => pointInPoly(poly, q[0], q[1]))) return site;
  return patchLampGroup(site, l.roomId, l.gid, { pts: lampRel(pts, poly) });
}

export interface LampSnap {
  p: Pt;
  hint: string;
  /** Garis bantu dunia. */
  lines: [Pt, Pt][];
}

/** Snap: garis tengah ruangan/topian (margin kiri-kanan / atas-bawah sama) → sejajar lampu lain → kelipatan 5 cm dari dinding. */
export function snapLamp(site: RabSiteModel, l: PlacedLamp, p: Pt, pos: Map<string, Rect>): LampSnap {
  const r = site.rooms.find((x) => x.id === l.roomId);
  const rc = pos.get(l.roomId);
  if (!r || !rc) return { p, hint: '', lines: [] };
  const T = 0.08;
  const near = (v: number, cands: number[], step0: number) => {
    let best: number | null = null;
    for (const c of cands) if (Math.abs(c - v) < T && (best == null || Math.abs(c - v) < Math.abs(best - v))) best = c;
    return best != null ? { v: best, hit: true } : { v: step0 + Math.round((v - step0) / 0.05) * 0.05, hit: false };
  };
  if (l.op) {
    const o = placeOpenings(site, pos).find((x) => topianLampKey(x) === l.op);
    const g = o && topianGeom(site, o, pos);
    if (!o || !g) return { p, hint: '', lines: [] };
    const v: Pt = [p[0] - g.o[0], p[1] - g.o[1]];
    const at = (t: number, k: number): Pt => [r3(g.o[0] + g.u[0] * t + g.n[0] * k), r3(g.o[1] + g.u[1] * t + g.n[1] * k)];
    const t = near(v[0] * g.u[0] + v[1] * g.u[1], [g.len / 2], 0);
    const k = near(v[0] * g.n[0] + v[1] * g.n[1], [g.depth / 2], 0);
    const [tt, kk] = [Math.max(0.05, Math.min(g.len - 0.05, t.v)), Math.max(0.05, Math.min(g.depth - 0.05, k.v))];
    return { p: at(tt, kk), hint: t.hit ? 'Tengah topian' : '', lines: [...(t.hit ? [[at(tt, 0), at(tt, g.depth)] as [Pt, Pt]] : []), ...(k.hit ? [[at(0, kk), at(g.len, kk)] as [Pt, Pt]] : [])] };
  }
  const poly = roomPolyOf(r, rc);
  const f = lampFrame(r, poly, drawWallT(site));
  const q = toFrame(f, p);
  const others = roomLamps(site, r, rc).filter((o) => o.key !== l.key).map((o) => toFrame(f, [o.x, o.y]));
  const [cx, cy] = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2];
  const x = near(q[0], [cx, ...others.map((o) => o[0])], f.x0);
  const y = near(q[1], [cy, ...others.map((o) => o[1])], f.y0);
  const w = fromFrame(f, [x.v, y.v]);
  if (!pointInPoly(poly, w[0], w[1])) return { p: [l.x, l.y], hint: 'Di luar ruangan', lines: [] };
  const lines: [Pt, Pt][] = [];
  if (x.hit) lines.push([fromFrame(f, [x.v, f.y0]), fromFrame(f, [x.v, f.y1])]);
  if (y.hit) lines.push([fromFrame(f, [f.x0, y.v]), fromFrame(f, [f.x1, y.v])]);
  const mid = (a: { v: number; hit: boolean }, c: number) => a.hit && Math.abs(a.v - c) < 1e-6;
  const hint = mid(x, cx) && mid(y, cy) ? 'Tengah ruangan' : mid(x, cx) ? 'Tengah kiri-kanan' : mid(y, cy) ? 'Tengah atas-bawah' : x.hit || y.hit ? 'Sejajar lampu lain' : `${Math.round((x.v - f.x0) * 100)} cm · ${Math.round((y.v - f.y0) * 100)} cm dari dinding`;
  return { p: [r3(w[0]), r3(w[1])], hint, lines };
}

