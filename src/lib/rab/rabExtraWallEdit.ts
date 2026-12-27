/**
 * Update 22 Des: ubah Dinding Tambahan seperti Dinding Ruangan — geser, tambah & hapus dots, dinding penuh/parapet per ruas.
 * Dinding lama (lanjutan lurus sisi) otomatis diubah ke bentuk ber-dots saat pertama kali diedit.
 */
import type { RabExtraWall, RabExtraWallSeg, RabRoom, RabSiteModel } from '@/types/rab';
import { extraWallPts, extraWallRel } from './rabExtraWall';
import { floorKey, layoutSite, roomPolyOf, type Rect } from './rabPlan';
import type { Pt } from './rabGeom';
import { defaultInnerPolygon } from './rabRoomExtras';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const near = (a: Pt, b: Pt, e = 0.02) => Math.hypot(a[0] - b[0], a[1] - b[1]) < e;

/** Poligon ruangan tanpa posisi (cukup untuk menghitung titik relatif). */
const localPolyOf = (r: RabRoom): Pt[] => roomPolyOf(r, { x: 0, y: 0, w: Number(r.width) || 0, h: Number(r.length) || 0 });

/** Titik relatif dinding (juga untuk dinding lama tanpa dots). */
export const extraWallLocal = (r: RabRoom, w: RabExtraWall): Pt[] => {
  const poly = localPolyOf(r);
  return extraWallRel(extraWallPts(w, poly), poly);
};

const polyLen = (P: Pt[]) => P.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - P[i][0], q[1] - P[i][1]), 0);

/** Dinding dengan titik & ruas baru; panjang total ikut disimpan. */
export function withPts(w: RabExtraWall, pts: Pt[], segs?: RabExtraWallSeg[]): RabExtraWall {
  const list = Array.from({ length: Math.max(0, pts.length - 1) }, (_, i) => ({ ...(segs ?? w.segs)?.[i] }));
  return { ...w, pts: pts.map((q) => [r3(q[0]), r3(q[1])] as [number, number]), segs: list.some((g) => Object.keys(g).length) ? list : undefined, len: r3(polyLen(pts)) };
}

/** Sisipkan dot di ruas i pada titik p; kedua ruas hasil pecahan mewarisi pengaturan ruas asal. */
export function insertWallDot(w: RabExtraWall, pts: Pt[], i: number, p: Pt): RabExtraWall {
  const s = Array.from({ length: pts.length - 1 }, (_, k) => ({ ...w.segs?.[k] }));
  return withPts(w, [...pts.slice(0, i + 1), p, ...pts.slice(i + 1)], [...s.slice(0, i + 1), { ...s[i] }, ...s.slice(i + 1)]);
}

/** Sambung dinding dari ujung awal/akhir ke titik p (ruas baru mewarisi ruas ujung). */
export function extendWall(w: RabExtraWall, pts: Pt[], end: 'START' | 'END', p: Pt): RabExtraWall {
  const s = Array.from({ length: pts.length - 1 }, (_, k) => ({ ...w.segs?.[k] }));
  return end === 'START' ? withPts(w, [p, ...pts], [{ ...s[0] }, ...s]) : withPts(w, [...pts, p], [...s, { ...s[s.length - 1] }]);
}

/** Hapus dot; null bila dinding tinggal satu titik (dindingnya ikut terhapus). */
export function removeWallDot(w: RabExtraWall, pts: Pt[], i: number): RabExtraWall | null {
  if (pts.length <= 2) return null;
  const s = Array.from({ length: pts.length - 1 }, (_, k) => ({ ...w.segs?.[k] }));
  // Ruas yang hilang: ruas sesudah titik (titik terakhir: ruas sebelumnya).
  s.splice(Math.min(i, s.length - 1), 1);
  return withPts(w, pts.filter((_, k) => k !== i), s);
}

/** Titik usulan untuk sambungan baru: 1 m lurus dari ujung. */
export function extendPoint(pts: Pt[], end: 'START' | 'END', d = 1): Pt {
  const [a, b] = end === 'START' ? [pts[1], pts[0]] : [pts[pts.length - 2], pts[pts.length - 1]];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [r3(b[0] + ((b[0] - a[0]) / L) * d), r3(b[1] + ((b[1] - a[1]) / L) * d)];
}

/** Ubah panjang ruas i: titik sesudahnya bergeser searah ruas. */
export function setSegLen(w: RabExtraWall, pts: Pt[], i: number, len: number): RabExtraWall {
  const [a, b] = [pts[i], pts[i + 1]];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const k = (Math.max(0.05, len) - L) / L;
  const d: Pt = [(b[0] - a[0]) * k, (b[1] - a[1]) * k];
  return withPts(w, pts.map((q, j) => (j > i ? [q[0] + d[0], q[1] + d[1]] : q)));
}

/** Simpan satu dinding (null = hapus). */
export function putExtraWall(site: RabSiteModel, roomId: string, id: string, w: RabExtraWall | null): RabSiteModel {
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      if (r.id !== roomId) return r;
      const list = (r.extra_walls || []).flatMap((x) => (x.id !== id ? [x] : w ? [w] : []));
      return { ...r, extra_walls: list.length ? list : undefined };
    }),
  };
}

/**
 * Simpan satu dinding (null = hapus). Ubahan kolom praktis (ukuran, putaran, jenis, hapus) di titik yang bergeser ikut
 * pindah ke titik barunya.
 */
export function saveExtraWall(site: RabSiteModel, roomId: string, id: string, w: RabExtraWall | null, pos: Map<string, Rect> = layoutSite(site)): RabSiteModel {
  const next = putExtraWall(site, roomId, id, w);
  const r = site.rooms.find((x) => x.id === roomId);
  const w0 = r?.extra_walls?.find((x) => x.id === id);
  const rc = pos.get(roomId);
  if (!r || !w || !w0 || !rc || !site.column_overrides?.length) return next;
  const poly = roomPolyOf(r, rc);
  const old = extraWallPts(w0, poly);
  const now = extraWallPts(w, poly);
  if (old.length !== now.length) return next;
  const f = floorKey(r);
  return {
    ...next,
    column_overrides: site.column_overrides.map((o) => {
      const i = o.floor === f ? old.findIndex((q) => near(q, [o.x, o.y], 0.03)) : -1;
      // Sudut ruangan yang kebetulan disentuh dinding ini tetap milik ruangan.
      if (i < 0 || near(old[i], now[i], 0.001) || poly.some((q) => near(q, old[i], 0.05))) return o;
      return { ...o, x: now[i][0], y: now[i][1] };
    }),
  };
}

/** Simpan posisi dunia baru semua titik satu dinding. */
export function moveExtraWall(site: RabSiteModel, roomId: string, id: string, world: Pt[], pos: Map<string, Rect> = layoutSite(site)): RabSiteModel {
  const r = site.rooms.find((x) => x.id === roomId);
  const w = r?.extra_walls?.find((x) => x.id === id);
  const rc = pos.get(roomId);
  return r && w && rc ? saveExtraWall(site, roomId, id, withPts(w, extraWallRel(world, roomPolyOf(r, rc))), pos) : site;
}

const sameShape = (a: RabRoom, b: RabRoom) => a.width === b.width && a.length === b.length && a.rot === b.rot && a.poly === b.poly;

/** Letak baru titik dunia q yang menempel di sudut/sisi ruangan, setelah poligonnya berubah dari P ke Q. */
function shapeMap(P: Pt[], Q: Pt[]): (q: Pt) => Pt {
  const N = P.length;
  const same = N === Q.length;
  const d = (S: Pt[], i: number) => Math.hypot(S[(i + 1) % N][0] - S[i][0], S[(i + 1) % N][1] - S[i][1]);
  const rigid = same && P.every((_, i) => Math.abs(d(P, i) - d(Q, i)) < 0.005);
  const turn = rigid ? Math.atan2(Q[1][1] - Q[0][1], Q[1][0] - Q[0][0]) - Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]) : 0;
  return (q) => {
    if (!same) return q;
    const c = P.findIndex((v) => near(v, q));
    if (c >= 0) return Q[c];
    if (rigid) {
      const [x, y] = [q[0] - P[0][0], q[1] - P[0][1]];
      return [Q[0][0] + x * Math.cos(turn) - y * Math.sin(turn), Q[0][1] + x * Math.sin(turn) + y * Math.cos(turn)];
    }
    for (let i = 0; i < N; i++) {
      const [u, v] = [P[i], P[(i + 1) % N]];
      const L2 = (v[0] - u[0]) ** 2 + (v[1] - u[1]) ** 2 || 1;
      const t = ((q[0] - u[0]) * (v[0] - u[0]) + (q[1] - u[1]) * (v[1] - u[1])) / L2;
      if (t > 0 && t < 1 && near(q, [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t])) {
        const [m, n] = [Q[i], Q[(i + 1) % N]];
        return [m[0] + (n[0] - m[0]) * t, m[1] + (n[1] - m[1]) * t];
      }
    }
    return q;
  };
}

/**
 * 27 Des: Dak Lantai menempel ke bentuk ruangannya. Dak yang sama persis dengan ruangan selalu ikut bentuk baru (juga saat
 * dots ruangan ditambah/dihapus); selain itu hanya dots dak yang menempel di sudut/sisi yang ikut bergeser.
 */
export function carryDak(prev: RabSiteModel, next: RabSiteModel): RabSiteModel {
  if (prev.rooms === next.rooms || !next.rooms.some((r) => r.inner_slab_polygon)) return next;
  const old = new Map(prev.rooms.map((r) => [r.id, r]));
  const hit = next.rooms.filter((r) => r.inner_slab_polygon && old.get(r.id)?.inner_slab_polygon === r.inner_slab_polygon && !sameShape(old.get(r.id)!, r));
  if (!hit.length) return next;
  const p0 = layoutSite(prev);
  const p1 = layoutSite(next);
  const upd = new Map<string, RabRoom>();
  for (const r of hit) {
    const a = p0.get(r.id);
    const b = p1.get(r.id);
    if (!a || !b) continue;
    const P = roomPolyOf(old.get(r.id)!, a);
    const Q = roomPolyOf(r, b);
    const dak = r.inner_slab_polygon!;
    const W = dak.map((q): Pt => [a.x + q.x, a.y + q.y]);
    const whole = W.length === P.length && P.every((p) => W.some((q) => near(p, q)));
    const map = shapeMap(P, Q);
    upd.set(r.id, {
      ...r,
      inner_slab_polygon: whole
        ? defaultInnerPolygon(r, b)
        : dak.map((q, i) => {
            const [x, y] = map(W[i]);
            return { ...q, x: r3(x - b.x), y: r3(y - b.y) };
          }),
    });
  }
  return { ...next, rooms: next.rooms.map((r) => upd.get(r.id) ?? r) };
}

/**
 * Ruangan diubah bentuk/diputar: titik yang menempel di sudut/sisi ruangan ikut bergeser, putaran ikut berputar, titik
 * lain tetap di tempatnya. (Ruangan digeser saja: dinding ikut karena titiknya relatif ke ruangan.)
 */
export function carryExtraWalls(prev: RabSiteModel, next: RabSiteModel): RabSiteModel {
  if (prev.rooms === next.rooms || !next.rooms.some((r) => r.extra_walls?.some((w) => w.pts))) return next;
  const old = new Map(prev.rooms.map((r) => [r.id, r]));
  const hit = next.rooms.filter((r) => r.extra_walls?.some((w) => w.pts) && old.get(r.id)?.extra_walls === r.extra_walls && !sameShape(old.get(r.id)!, r));
  if (!hit.length) return next;
  const p0 = layoutSite(prev);
  const p1 = layoutSite(next);
  const upd = new Map<string, RabRoom>();
  for (const r of hit) {
    const o = old.get(r.id)!;
    const a = p0.get(r.id);
    const b = p1.get(r.id);
    if (!a || !b) continue;
    const P = roomPolyOf(o, a);
    const Q = roomPolyOf(r, b);
    const map = shapeMap(P, Q);
    upd.set(r.id, { ...r, extra_walls: r.extra_walls!.map((w) => (w.pts ? withPts(w, extraWallRel(extraWallPts(w, P).map(map), Q)) : w)) });
  }
  return { ...next, rooms: next.rooms.map((r) => upd.get(r.id) ?? r) };
}
