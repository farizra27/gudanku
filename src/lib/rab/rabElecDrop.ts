/**
 * Seret lampu, LED strip, dan alat listrik dari tab Finishing ke ruangan mana pun (denah 2D & 3D). Satu perhitungan untuk
 * pratinjau dan pemasangan: `site` di hasilnya adalah denah yang sudah berisi benda barunya.
 */
import type { RabElecDevice, RabElecKind, RabLampType, RabRoom, RabSiteModel } from '@/types/rab';
import { drawWallT, floorKey, layoutSite, roomPolyOf, type Prim, type Rect } from './rabPlan';
import { distToSeg, pointInPoly, type Pt } from './rabGeom';
import { floorBases } from './rabElevation';
import { floorName } from './rabFloors';
import { isRooftopRoom } from './rabRooftopIds';
import { LAMP_META, LAMP_TYPES, lampCount, lampDia, lampFrame, lampLayout, lampPts, lampRel, lampSymbol, lampZAt, roomLamps } from './rabLamp';
import { addLampGroup, patchLampGroup, snapLamp } from './rabLampEdit';
import { AC_Z, ELEC_META, elecSymbol, placeDevice, unitOf } from './rabElec';
import { addDevice, findDevice, snapDevice } from './rabElecEdit';
import { addLed } from './rabLed';

export type ElecAsset = { k: 'LAMP'; type: RabLampType } | { k: 'LED'; rgb: boolean } | { k: 'ELEC'; kind: RabElecKind; ac?: boolean };
export const LAMP_ASSETS: ElecAsset[] = [...LAMP_TYPES.map((type): ElecAsset => ({ k: 'LAMP', type })), { k: 'LED', rgb: false }, { k: 'LED', rgb: true }];
export const ELEC_ASSETS: ElecAsset[] = [
  { k: 'ELEC', kind: 'PANEL' },
  { k: 'ELEC', kind: 'METER' },
  { k: 'ELEC', kind: 'SAKLAR' },
  { k: 'ELEC', kind: 'STOPKONTAK' },
  { k: 'ELEC', kind: 'STOPKONTAK', ac: true },
];
export const assetId = (a: ElecAsset) => (a.k === 'LAMP' ? a.type : a.k === 'LED' ? `LED_${a.rgb ? 'RGB' : 'PUTIH'}` : `${a.kind}${a.ac ? '_AC' : ''}`);
export const assetName = (a: ElecAsset) => (a.k === 'LAMP' ? LAMP_META[a.type].label : a.k === 'LED' ? `LED strip ${a.rgb ? 'RGB' : 'putih'}` : a.ac ? 'Stopkontak AC' : a.kind === 'STOPKONTAK' ? 'Stopkontak listrik' : ELEC_META[a.kind].label);
/** Menempel di dinding (di 3D diarahkan ke dindingnya, bukan ke lantai). */
export const onWall = (a: ElecAsset) => a.k === 'ELEC';

export interface ElecSpot {
  floor: number;
  room: string;
  roomName: string;
  /** Batas ruangan tujuan. */
  poly: Pt[];
  /** Kotak penanda di 3D: garis as & rentang tegaknya dari dasar lantai (m). Kosong = hanya ruangannya yang disorot. */
  A: Pt;
  B: Pt;
  z: [number, number];
  /** Titik lampu: garis tegak ke lantai di 3D. */
  at?: Pt;
  prims: Prim[];
  lines: [Pt, Pt][];
  hint: string;
  /** Alasan tidak bisa dipasang; kosong = boleh. */
  error: string;
  /** Denah sesudah dipasang. */
  site: RabSiteModel | null;
}

interface Host {
  r: RabRoom;
  rc: Rect;
  poly: Pt[];
  /** Jarak ke tepi ruangan; 0 = di dalam. */
  d: number;
}
const area = (p: Pt[]) => Math.abs(p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0)) / 2;

/** Ruangan di titik ini. Ruangan di dalam ruangan lain (kamar di ruang keluarga): yang paling kecil. */
function hostAt(rooms: RabRoom[], pos: Map<string, Rect>, p: Pt, tol: number): Host | null {
  let best: Host | null = null;
  for (const r of rooms) {
    const rc = pos.get(r.id);
    if (!rc) continue;
    const poly = roomPolyOf(r, rc);
    const d = pointInPoly(poly, p[0], p[1]) ? 0 : Math.min(...poly.map((a, i) => distToSeg(p, a, poly[(i + 1) % poly.length])));
    if (d > tol) continue;
    if (!best || d < best.d - 1e-6 || (d === best.d && area(poly) < area(best.poly))) best = { r, rc, poly, d };
  }
  return best;
}

/** Tempat benda `a` bila dilepas di titik `p`; null = tidak ada ruangan atau dinding di sana. */
export function elecSpot(site: RabSiteModel, floor: number, p: { x: number; y: number }, a: ElecAsset, hidden?: ReadonlySet<string>): ElecSpot | null {
  const pos = layoutSite(site);
  const rooms = site.rooms.filter((r) => floorKey(r) === floor && !r.view_hidden && !hidden?.has(r.id));
  const q: Pt = [p.x, p.y];
  const h = hostAt(rooms, pos, q, onWall(a) ? 0.6 : 0.1);
  if (!h) return null;
  const { r, rc, poly } = h;
  const bases = floorBases(site);
  const z0 = bases.get(floor) ?? 0;
  const out: ElecSpot = { floor, room: r.id, roomName: r.name, poly, A: q, B: q, z: [0, 0], prims: [], lines: [], hint: '', error: '', site: null };
  const no = (error: string): ElecSpot => ({ ...out, error });
  if (isRooftopRoom(site, r)) return no('Rooftop tidak bisa diberi lampu atau alat listrik');

  if (a.k === 'LED') return { ...out, site: addLed(site, r.id, a.rgb) };

  if (a.k === 'LAMP') {
    const ghost = { roomId: r.id, key: '', gid: '', i: 0, type: a.type, floor, x: q[0], y: q[1], d: LAMP_META[a.type].d, drop: 0, watt: 0, kelvin: 0 };
    const s = snapLamp(site, ghost, q, pos);
    if (!pointInPoly(poly, s.p[0], s.p[1])) return no('Terlalu dekat dengan dinding');
    // Jenis yang sama di ruangan ini menjadi satu kelompok: watt, warna, dan saklarnya ikut.
    const g = r.lamps?.find((x) => x.type === a.type && lampCount(x) < 60);
    const f = lampFrame(r, poly, drawWallT(site));
    const d = g ? lampDia(g) : LAMP_META[a.type].d;
    const mark: Partial<ElecSpot> = { at: s.p, lines: s.lines, hint: s.hint, A: [s.p[0] - d / 2, s.p[1]], B: [s.p[0] + d / 2, s.p[1]] };
    const z = lampZAt(site, r, bases, pos, { poly, x: s.p[0], y: s.p[1] }) - z0;
    mark.z = [z - 0.08, z];
    if (roomLamps(site, r, rc).some((l) => Math.hypot(l.x - s.p[0], l.y - s.p[1]) < 0.12)) return { ...no('Sudah ada lampu di titik ini'), ...mark };
    let next: RabSiteModel;
    let ang: number | undefined;
    if (g) next = patchLampGroup(site, r.id, g.id, { n: lampCount(g) + 1, pts: lampRel([...lampPts(g, poly, f), s.p], poly) });
    else {
      const n = addLampGroup(site, r.id, a.type);
      // Tepat di tempat bawaannya (tengah ruangan): dibiarkan otomatis supaya ikut bila ukuran ruangan berubah.
      const auto = lampLayout({ id: '', type: a.type, n: 1 }, f).pts[0];
      next = Math.hypot(auto[0] - s.p[0], auto[1] - s.p[1]) < 0.002 ? n.site : patchLampGroup(n.site, r.id, n.id, { pts: lampRel([s.p], poly) });
    }
    ang = roomLamps(next, next.rooms.find((x) => x.id === r.id)!, rc).find((l) => Math.hypot(l.x - s.p[0], l.y - s.p[1]) < 0.01)?.ang;
    return { ...out, ...mark, prims: lampSymbol({ x: s.p[0], y: s.p[1], type: a.type, d, ang }), site: next };
  }

  const unit = site.rooms.filter((x) => unitOf(x) === unitOf(r));
  if (a.kind === 'PANEL' && unit.some((x) => floorKey(x) === floor && x.elec?.some((d) => d.kind === 'PANEL'))) return no(`${floorName(site, floor)} sudah punya Rumah MCB. Geser yang sudah ada`);
  if (a.kind === 'METER' && unit.some((x) => x.elec?.some((d) => d.kind === 'METER'))) return no('Meteran listrik sudah dipasang. Geser yang sudah ada');
  const d: RabElecDevice = { id: '', kind: a.kind, side: 0, off: 0, z: a.ac ? AC_Z : ELEC_META[a.kind].z, ...(a.ac ? { use: 'AC' } : {}), ...(a.kind === 'SAKLAR' ? { gang: 1 } : {}) };
  const s = snapDevice({ ...site, rooms }, d, r, q, pos);
  if (!s) return no('Ruangan ini tidak punya dinding');
  const add = addDevice(site, s.room, a.kind, { side: s.side, off: s.off, ...(s.out ? { out: true } : {}), ...(a.ac ? { use: 'AC' as const } : {}) }, pos);
  const hit = add && findDevice(add.site, add.id);
  const at = hit && placeDevice(add.site, hit.room, pos.get(hit.room.id)!, hit.d, bases);
  if (!add || !at) return no('Ruangan ini tidak punya dinding');
  const moved = Math.abs(hit.d.off - s.off) > 0.01;
  return {
    ...out,
    room: at.room.id,
    roomName: at.room.name,
    poly: roomPolyOf(at.room, pos.get(at.room.id)!),
    A: [at.x - (at.u[0] * at.w) / 2, at.y - (at.u[1] * at.w) / 2],
    B: [at.x + (at.u[0] * at.w) / 2, at.y + (at.u[1] * at.w) / 2],
    z: [at.z - at.h / 2 - z0, at.z + at.h / 2 - z0],
    prims: elecSymbol(at),
    hint: `${s.out ? 'dinding luar, ' : ''}${moved ? 'digeser dari bukaan atau alat lain' : s.hint.toLowerCase()}`,
    site: add.site,
  };
}

/** Kalimat sesudah dipasang. */
export const dropDone = (a: ElecAsset, s: ElecSpot) => `${assetName(a)} dipasang di ${s.roomName}`;
