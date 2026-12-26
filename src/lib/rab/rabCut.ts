/**
 * 26 Des: Potong Garis (seperti alat Cut di Figma / Knife di CorelDraw). Ruangan yang dilewati garis dibelah tepat di garis itu,
 * jadi dinding bangunan bisa miring sejajar batas tanah. Hasilnya ruangan biasa: tiap bagian bisa disimpan atau dibuang.
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { distToSeg, fromWorldPoly, localPoly, normRot, pointInPoly, polyArea, roomWorldPoly, centroidOf, type Pt } from './rabGeom';
import { floorKey, layoutFloor, roomPolyOf } from './rabPlan';
import { rabUid } from './rabId';
import { insertRoomDot, subRoom, type PieceDot } from './rabRoomShape';
import { openingTypes, roomOpenings } from './rabRooms';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const EPS = 0.01;
/** Potongan lebih kecil dari ini (m²) dianggap garisnya hanya menyinggung dinding. */
const MIN_AREA = 0.05;

/** Alat pemotong: garis bebas (dipanjangkan sampai tepi ruangan yang dilewatinya) atau batas bidang tanah. */
export type Cutter = { kind: 'LINE'; a: Pt; b: Pt } | { kind: 'PLOT'; poly: Pt[] };

export interface CutPiece {
  /** `<id ruangan>#<urutan>`; urutan 0 = bagian terbesar, yang memakai id ruangan lama. */
  key: string;
  roomId: string;
  name: string;
  poly: Pt[];
  area: number;
  /** LINE: 1 = kiri garis (dari a ke b), -1 = kanan. PLOT: 1 = di dalam tanah, -1 = di luar. */
  side: 1 | -1;
}

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const cross = (a: Pt, b: Pt, p: Pt) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const edgeDist = (P: Pt[], q: Pt) => Math.min(...P.map((p, i) => distToSeg(q, p, P[(i + 1) % P.length])));

/** Bagian ruas a→b yang benar-benar di dalam poligon (bukan menyusuri tepinya), sebagai rentang 0..1. */
function insideSpans(P: Pt[], a: Pt, b: Pt): [number, number][] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 1e-6) return [];
  const ts = [0, 1];
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    const d = (b[0] - a[0]) * (q[1] - p[1]) - (b[1] - a[1]) * (q[0] - p[0]);
    if (Math.abs(d) > 1e-9) {
      const t = ((p[0] - a[0]) * (q[1] - p[1]) - (p[1] - a[1]) * (q[0] - p[0])) / d;
      const u = ((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / d;
      if (t > 0 && t < 1 && u > -EPS && u < 1 + EPS) ts.push(t);
    }
    // Titik sudut yang tersentuh garis.
    if (distToSeg(p, a, b) < EPS) ts.push(Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L))));
  });
  ts.sort((x, y) => x - y);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < ts.length; i++) {
    if ((ts[i + 1] - ts[i]) * L < 1e-4) continue;
    const m = lerp(a, b, (ts[i] + ts[i + 1]) / 2);
    if (!pointInPoly(P, m[0], m[1]) || edgeDist(P, m) < EPS / 2) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last[1] - ts[i]) * L < 1e-4) last[1] = ts[i + 1];
    else out.push([ts[i], ts[i + 1]]);
  }
  return out;
}

/** Jalur potong di dalam ruangan: tiap jalur mulai & berakhir di tepi ruangan. */
function cutPaths(P: Pt[], c: Cutter): Pt[][] {
  if (c.kind === 'LINE') {
    const L = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
    if (L < 0.05) return [];
    // Garis dipanjangkan 500 m ke dua arah; hanya ruas yang disentuh garis aslinya yang dipakai.
    const k = 500 / L;
    const A = lerp(c.a, c.b, -k);
    const B = lerp(c.a, c.b, 1 + k);
    const at = (t: number) => t * (1 + 2 * k) - k;
    return insideSpans(P, A, B)
      .filter(([s, e]) => Math.min(1, at(e)) - Math.max(0, at(s)) > 0.02 / L)
      .map(([s, e]) => [lerp(A, B, s), lerp(A, B, e)]);
  }
  const Q = c.poly;
  const segs = Q.flatMap((q, i) => insideSpans(P, q, Q[(i + 1) % Q.length]).map(([s, e]) => [lerp(q, Q[(i + 1) % Q.length], s), lerp(q, Q[(i + 1) % Q.length], e)] as [Pt, Pt]));
  const same = (x: Pt, y: Pt) => Math.hypot(x[0] - y[0], x[1] - y[1]) < 1e-3;
  const paths: Pt[][] = [];
  for (const [a, b] of segs) {
    const last = paths[paths.length - 1];
    if (last && same(last[last.length - 1], a) && edgeDist(P, a) > EPS) last.push(b);
    else paths.push([a, b]);
  }
  // Jalur yang melewati titik awal bidang tanah: sambung ujung daftar ke pangkalnya.
  if (paths.length > 1) {
    const f = paths[0];
    const l = paths[paths.length - 1];
    if (same(l[l.length - 1], f[0]) && edgeDist(P, f[0]) > EPS) {
      paths[0] = [...l, ...f.slice(1)];
      paths.pop();
    }
  }
  return paths.filter((p) => edgeDist(P, p[0]) < 2 * EPS && edgeDist(P, p[p.length - 1]) < 2 * EPS);
}

type Loop = { dots: PieceDot[]; world: Pt[] };

/** Belah satu ruangan. Kosong = garis tidak melewatinya. */
function splitRoom(site: RabSiteModel, room0: RabRoom, rc: { x: number; y: number; w: number; h: number }, c: Cutter): { room: RabRoom; loops: Loop[] } | null {
  const P0 = roomPolyOf(room0, rc);
  const paths = cutPaths(P0, c);
  if (!paths.length) return null;
  const types = openingTypes(site);
  let room = room0;
  const ops = room0.openings ?? roomOpenings(room0, site).map((o) => ({ type_id: o.type.id, count: o.count }));
  let first = true;
  const worldOf = () => roomWorldPoly(room, rc);
  const dotAt = (q: Pt) => {
    const W = worldOf();
    const v = W.findIndex((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < EPS);
    if (v >= 0) return;
    let best = -1;
    let bd = 3 * EPS;
    W.forEach((p, i) => {
      const dd = distToSeg(q, p, W[(i + 1) % W.length]);
      if (dd < bd) [best, bd] = [i, dd];
    });
    if (best < 0) return;
    const a = W[best];
    const b = W[(best + 1) % W.length];
    const t = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2);
    room = insertRoomDot(room, best, t, first ? ops : room.openings || [], types, true);
    first = false;
  };
  for (const p of paths) {
    dotAt(p[0]);
    dotAt(p[p.length - 1]);
  }
  const W = worldOf();
  // Titik baru di dalam ruangan disimpan lokal: dunia → lokal memakai selisih basis tiga titik ruangan (geser + putar).
  const lp = localPoly(room);
  const ang = normRot(room.rot) * (Math.PI / 180);
  const toLocal = (q: Pt): Pt => {
    const dx = q[0] - W[0][0];
    const dy = q[1] - W[0][1];
    return [lp[0][0] + dx * Math.cos(ang) + dy * Math.sin(ang), lp[0][1] - dx * Math.sin(ang) + dy * Math.cos(ang)];
  };
  const idx = (q: Pt) => {
    let best = 0;
    W.forEach((p, i) => {
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.hypot(W[best][0] - q[0], W[best][1] - q[1])) best = i;
    });
    return best;
  };
  let loops: Loop[] = [{ dots: W.map((_, i) => i), world: W }];
  for (const p of paths) {
    const i = idx(p[0]);
    const j = idx(p[p.length - 1]);
    if (i === j) continue;
    const at = loops.findIndex((l) => l.dots.includes(i) && l.dots.includes(j));
    if (at < 0) continue;
    const l = loops[at];
    const n = l.dots.length;
    const from = (a: number, b: number) => {
      const s = l.dots.indexOf(a);
      const out: number[] = [];
      for (let k = 0; k < n; k++) {
        out.push((s + k) % n);
        if (l.dots[(s + k) % n] === b) break;
      }
      return out;
    };
    const mid = p.slice(1, -1);
    const make = (ks: number[], m: Pt[]): Loop => ({ dots: [...ks.map((k) => l.dots[k]), ...m.map(toLocal)], world: [...ks.map((k) => l.world[k]), ...m] });
    const two = [make(from(j, i), mid), make(from(i, j), [...mid].reverse())];
    // Garis yang hanya menyusuri dinding tidak memotong apa pun.
    if (two.some((q) => q.dots.length < 3 || polyArea(q.world) < MIN_AREA)) continue;
    loops = [...loops.slice(0, at), ...two, ...loops.slice(at + 1)];
  }
  if (loops.length < 2) return null;
  loops.sort((a, b) => polyArea(b.world) - polyArea(a.world));
  return { room, loops };
}

function sideOf(world: Pt[], c: Cutter): 1 | -1 {
  if (c.kind === 'LINE') {
    let s = 0;
    for (const p of world) {
      const v = cross(c.a, c.b, p);
      if (Math.abs(v) > Math.abs(s)) s = v;
    }
    return s < 0 ? 1 : -1;
  }
  let q = centroidOf(world);
  if (!pointInPoly(world, q[0], q[1])) {
    // Potongan cekung: ambil titik di dalamnya, dekat tengah salah satu sisi.
    for (let i = 0; i < world.length; i++) {
      const a = world[i];
      const b = world[(i + 1) % world.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const m = lerp(a, b, 0.5);
      const t = [-1, 1].map((s): Pt => [m[0] - ((b[1] - a[1]) / L) * 0.02 * s, m[1] + ((b[0] - a[0]) / L) * 0.02 * s]).find((x) => pointInPoly(world, x[0], x[1]));
      if (t && edgeDist(c.poly, t) > 0.005) {
        q = t;
        break;
      }
    }
  }
  return pointInPoly(c.poly, q[0], q[1]) ? 1 : -1;
}

const floorRooms = (site: RabSiteModel, floor: number) => {
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);
  return { rooms, pos: layoutFloor(rooms) };
};

/** Semua potongan yang terjadi bila garis dipakai di lantai ini (untuk pratinjau). */
export function cutPreview(site: RabSiteModel, floor: number, c: Cutter): CutPiece[] {
  const { rooms, pos } = floorRooms(site, floor);
  return rooms.flatMap((r) => {
    const rc = pos.get(r.id);
    const s = rc && !r.view_hidden ? splitRoom(site, r, rc, c) : null;
    return s ? s.loops.map((l, i) => ({ key: `${r.id}#${i}`, roomId: r.id, name: r.name, poly: l.world, area: polyArea(l.world), side: sideOf(l.world, c) })) : [];
  });
}

/** Terapkan: potongan yang kuncinya di `drop` dibuang, sisanya jadi ruangan. */
export function applyCut(site: RabSiteModel, floor: number, c: Cutter, drop: Set<string>): { site: RabSiteModel; ids: string[]; lostOpenings: number } {
  const { rooms, pos } = floorRooms(site, floor);
  const types = openingTypes(site);
  const names = new Set(site.rooms.map((r) => r.name));
  const ids: string[] = [];
  let lost = 0;
  const swap = new Map<string, RabRoom[]>();
  for (const r of rooms) {
    const rc = pos.get(r.id);
    const s = rc && !r.view_hidden ? splitRoom(site, r, rc, c) : null;
    if (!rc || !s) continue;
    const keep = s.loops.map((l, i) => ({ l, i })).filter(({ i }) => !drop.has(`${r.id}#${i}`));
    const ops: NonNullable<RabRoom['openings']> = s.room.openings ?? roomOpenings(r, site).map((o) => ({ type_id: o.type.id, count: o.count }));
    const count = (o: RabRoom['openings']) => (o || []).reduce((a, q) => a + (Number(q.count) || 0), 0);
    const before = count(ops);
    // Garis potong di antara dua bagian yang disimpan = dinding pemisah; di tepi bangunan = dinding luar.
    const edge = r.area || r.sides.every((q) => q === 'TERBUKA') ? 'TERBUKA' : keep.length > 1 ? 'DEMPET_RUANG' : 'LUAR';
    const out = keep.map(({ l }, k): RabRoom => {
      // Bukaan yang belum punya sisi ikut bagian utama saja.
      const dots = startFront(l, s.room);
      const p = subRoom(s.room, dots, edge, k ? ops.filter((o) => o.side != null) : ops, types);
      const f = fromWorldPoly(roomWorldAt(l, dots), normRot(r.rot));
      const box = localPoly({ width: f.width, length: f.length });
      const plain = f.poly.length === 4 && !normRot(r.rot) && box.every((q, i) => Math.abs(q[0] - f.poly[i][0]) < 2e-3 && Math.abs(q[1] - f.poly[i][1]) < 2e-3);
      const [ox, oy] = [rc.x - f.x, rc.y - f.y];
      const move = <T extends { x: number; y: number }>(q: T): T => ({ ...q, x: r3(q.x + ox), y: r3(q.y + oy) });
      const voids = r.voids?.filter((v) => {
        const m = centroidOf(v.pts.map((q) => [rc.x + q.x, rc.y + q.y] as Pt));
        return pointInPoly(l.world, m[0], m[1]);
      }).map((v) => ({ ...v, pts: v.pts.map(move) }));
      let name = r.name;
      if (k) {
        let n = 2;
        while (names.has(`${r.name} (${n})`)) n++;
        name = `${r.name} (${n})`;
        names.add(name);
      }
      const id = k ? rabUid() : r.id;
      ids.push(id);
      return {
        ...p,
        id,
        name,
        poly: plain ? undefined : f.poly,
        x: f.x,
        y: f.y,
        width: f.width,
        length: f.length,
        ...(r.voids ? { voids: voids?.length ? voids : undefined } : {}),
        ...(p.extra_walls ? { extra_walls: p.extra_walls.map((w) => (w.pts ? { ...w, pts: w.pts.map(([x, y]) => [r3(x + ox), r3(y + oy)] as [number, number]) } : w)) } : {}),
        // Lampu ikut bagian utama; letak manualnya disusun ulang sesuai bentuk baru.
        ...(r.lamps ? { lamps: k ? undefined : r.lamps.map((g) => ({ ...g, pts: undefined })) } : {}),
        ...(k ? { merged_into_id: undefined } : {}),
      };
    });
    lost += Math.max(0, before - out.reduce((a, q) => a + count(q.openings), 0));
    swap.set(r.id, out);
  }
  if (!swap.size) return { site, ids, lostOpenings: 0 };
  return { site: { ...site, opening_types: site.opening_types?.length ? site.opening_types : types, rooms: site.rooms.flatMap((r) => swap.get(r.id) ?? [r]) }, ids, lostOpenings: lost };
}

/** Mulai dari titik depan-kiri (urutan ruangan kotak: depan-kiri, depan-kanan, belakang-kanan, belakang-kiri). */
function startFront(l: Loop, room: RabRoom): PieceDot[] {
  const lp = localPoly(room);
  const pts = l.dots.map((q) => (typeof q === 'number' ? lp[q] : q));
  const x0 = Math.min(...pts.map((p) => p[0]));
  const y1 = Math.max(...pts.map((p) => p[1]));
  let s = 0;
  pts.forEach((p, i) => {
    if (Math.hypot(p[0] - x0, p[1] - y1) < Math.hypot(pts[s][0] - x0, pts[s][1] - y1) - 1e-6) s = i;
  });
  return [...l.dots.slice(s), ...l.dots.slice(0, s)];
}
const roomWorldAt = (l: Loop, dots: PieceDot[]): Pt[] => dots.map((q) => l.world[l.dots.indexOf(q)]);
