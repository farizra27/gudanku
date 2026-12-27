/**
 * Seret kartu Bukaan & Pagar ke denah atau 3D: dari satu titik (dan lantainya) dicari dinding terdekat, letak yang
 * muat di dinding itu, lalu unit barunya disimpan di ruangan pemilik sisi. Satu perhitungan untuk pratinjau & pemasangan.
 */
import type { RabOpeningType, RabRoom, RabRoomOpening, RabSiteModel } from '@/types/rab';
import { floorKey, layoutSite, placeOpenings, roomEdges, roomPolyOf } from './rabPlan';
import { floorWallH } from './rabElevation';
import { openingTypes, roomOpenings } from './rabRooms';
import { rostersOf } from './rab3d';
import { worldOf } from './rabRoster';
import { headHeight, holeW, openingZ } from './rabOpeningSize';
import { distToSeg, linePoint, pointInPoly, type Pt } from './rabGeom';

export interface OpeningSpot {
  room_id: string;
  room: string;
  side: number;
  floor: number;
  /** Jarak dari titik awal sisi ke tepi luar kusen (m), seperti RabOpeningPlacement.offset. */
  offset: number;
  w: number;
  /** Ujung bolongan di as dinding & rentang tegaknya dari lantai (m). */
  A: Pt;
  B: Pt;
  z: [number, number];
  /** Sisa dinding di kiri & kanan bolongan, searah A ke B (m). */
  rest: [number, number];
  /** Alasan tidak bisa dipasang di sini; kosong = boleh. */
  error: string;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const E = 0.002;

/** Dinding terdekat dari titik `p` di satu lantai untuk tipe `t`. null = tidak ada dinding di sekitar kursor. */
export function openingSpot(site: RabSiteModel, floor: number, p: { x: number; y: number }, t: RabOpeningType, opt: { tol?: number; hidden?: ReadonlySet<string> } = {}): OpeningSpot | null {
  const pos = layoutSite(site);
  const pt: Pt = [p.x, p.y];
  let best: { r: RabRoom; i: number; A: Pt; B: Pt; rev: boolean; score: number } | null = null;
  for (const r of site.rooms) {
    const rc = pos.get(r.id);
    if (!rc || floorKey(r) !== floor || r.view_hidden || opt.hidden?.has(r.id)) continue;
    const inside = pointInPoly(roomPolyOf(r, rc), p.x, p.y);
    roomEdges(r, rc).forEach((e, i) => {
      const A = linePoint(e.o, e.c, e.a, e.ang);
      const B = linePoint(e.o, e.c, e.b, e.ang);
      const d = distToSeg(pt, A, B);
      if (d > (opt.tol ?? 0.6)) return;
      // Dinding bersama: dua sisi berimpit, jadi pemiliknya ruangan tempat kursor berada. Sisi yang bisa dipasangi didahulukan.
      const open = r.sides[i] === 'TERBUKA' && t.kind !== 'PAGAR';
      const score = d + (inside ? 0 : 0.02) + (open ? 0.05 : 0);
      if (!best || score < best.score - 1e-6) best = { r, i, A, B, rev: !!e.rev, score };
    });
  }
  if (!best) return null;
  const { r, i, A, B, rev } = best as { r: RabRoom; i: number; A: Pt; B: Pt; rev: boolean };
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  const u: Pt = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
  const loc = (q: Pt): Pt => [(q[0] - A[0]) * u[0] + (q[1] - A[1]) * u[1], (q[1] - A[1]) * u[0] - (q[0] - A[0]) * u[1]];
  const at = (s: number): Pt => [r3(A[0] + u[0] * s), r3(A[1] + u[1] * s)];
  const H = floorWallH(site, floor);
  const head = headHeight(site);
  const w = holeW(t);
  const z = openingZ({ type: t }, H, head) ?? [0, H];

  // Yang sudah ada di garis dinding ini (juga milik ruangan sebelah) dan sama tingginya. Jendela di atas jendela boleh.
  const busy: [number, number][] = [];
  const add = (P: Pt, Q: Pt, zz: [number, number] | null) => {
    const [a, b] = [loc(P), loc(Q)];
    if (!zz || Math.abs(a[1]) > 0.15 || Math.abs(b[1]) > 0.15 || zz[0] >= z[1] - E || zz[1] <= z[0] + E) return;
    const [s0, s1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
    if (s1 > E && s0 < L - E) busy.push([s0, s1]);
  };
  const same = new Set(site.rooms.filter((x) => floorKey(x) === floor).map((x) => x.id));
  for (const o of placeOpenings(site, pos)) if (same.has(o.room_id)) add(linePoint(o.o, o.c, o.a, o.ang), linePoint(o.o, o.c, o.b, o.ang), openingZ(o, H, head));
  for (const it of rostersOf(site, floor)) add(worldOf(it.host, it.s0), worldOf(it.host, it.s1), [it.z0, it.z1]);

  const max = L - w;
  const want = loc(pt)[0] - w / 2;
  const hits = (s: number) => busy.some(([a, b]) => a < s + w - E && b > s + E);
  const cl = (s: number) => Math.max(0, Math.min(max, s));
  let error = '';
  let s = 0;
  if (r.sides[i] === 'TERBUKA' && t.kind !== 'PAGAR') error = 'Sisi ini tanpa dinding';
  if (max < -E) {
    error ||= 'Dinding lebih pendek dari bukaannya';
    s = Math.max(-w / 2, max / 2);
  } else {
    // Menempel ke tengah dinding & tepi bukaan lain dalam 6 cm, selain itu per 5 cm.
    const edges = [0, max, ...busy.flatMap(([a, b]) => [a - w, b])].filter((c) => c >= -E && c <= max + E);
    const near = [max / 2, ...edges].filter((c) => Math.abs(c - want) < 0.06).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
    s = cl(near ?? Math.round(want * 20) / 20);
    if (hits(s)) {
      const free = edges.map(cl).filter((c) => !hits(c)).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
      if (free == null) error ||= 'Tidak ada tempat kosong di dinding ini';
      else s = free;
    }
  }
  const off = rev ? L - s - w : s;
  return { room_id: r.id, room: r.name, side: i, floor, offset: r3(Math.max(0, off)), w, A: at(s), B: at(s + w), z, rest: [r3(Math.max(0, s)), r3(Math.max(0, L - s - w))], error };
}

/** Pasang satu unit tipe ini di `spot`. key = "ruangan:bukaan:unit" (kunci pilihan di editor). */
export function dropOpening(site: RabSiteModel, spot: OpeningSpot, typeId: string): { site: RabSiteModel; key: string } | null {
  if (spot.error) return null;
  const s = site.opening_types?.length ? site : { ...site, opening_types: openingTypes(site) };
  const room = s.rooms.find((r) => r.id === spot.room_id);
  if (!room) return null;
  // Ruangan lama tanpa daftar bukaan: pintu & jendela bawaannya ditulis dulu supaya tidak hilang.
  const list: RabRoomOpening[] = room.openings ?? roomOpenings(room, s).map((o) => ({ type_id: o.type.id, count: o.count }));
  const next = [...list, { type_id: typeId, count: 1, side: spot.side, placements: [{ offset: spot.offset }] }];
  return { site: { ...s, rooms: s.rooms.map((r) => (r.id === room.id ? { ...r, openings: next, doors: 0, windows: 0 } : r)) }, key: `${room.id}:${list.length}:0` };
}
