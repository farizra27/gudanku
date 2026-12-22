/**
 * Revisi 17 Des: Informasi Ruangan (tombol ⓘ di samping ruangan terpilih).
 * Ringkasan per ruangan dari hitungan yang sudah ada (roomQty) + furnitur di dalam ruangan
 * + perkiraan titik listrik (aturan sama dengan Saran RAB otomatis).
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { pointInPoly } from './rabGeom';
import { floorKey, layoutSite, roomPolyOf } from './rabPlan';
import { roomOpenings, roomQty, sideLen, wallThickness } from './rabRooms';
import { roomVoidArea } from './rabRoomExtras';
import { isWet } from './autoRab';
import { roomHeights } from './rabFloorFinish';
import { isRooftopRoom } from './rabRooftopIds';
import { hasPoly, localPoly, roomArea } from './rabGeom';
import { ledLamps } from './rabLed';
import { allLamps, LAMP_META } from './rabLamp';
import { gangOf, btnName, lampsOfKey, twoWayOf } from './rabElec';

export interface RoomInfo {
  /** Luas lantai sebelum & sesudah dikurangi void (m²). */
  luasKotor: number;
  luasBersih: number;
  hasVoid: boolean;
  pintu: number;
  jendela: number;
  /** Panjang tiap sisi (m) — ditampilkan bila ruangan tidak bersisi 4. */
  sides: number[];
  plester: number;
  plafon: number;
  furnitur: number;
  /** Update 22 Des: ukuran P × L × tinggi dinding (m) seperti di denah; bentuk bebas = kotak terluarnya. */
  size: { p: number; l: number; t: number; free: boolean };
  /** Ukuran dalam (P − 2t × L − 2t) bila Ukuran gross aktif. */
  inner?: { p: number; l: number };
  /** Pintu & jendela per tipe. */
  bukaan: { kind: 'PINTU' | 'JENDELA'; code: string; name: string; w: number; h: number; n: number }[];
  /** Alat & lampu yang digambar (tab Kelistrikan). */
  listrik: RoomElecInfo;
  /** Titik listrik: dari gambar, atau perkiraan bila `est` memuat jenisnya. */
  est: { lampu: boolean; saklar: boolean; stopkontak: boolean };
  lampu: number;
  saklar: number;
  stopkontak: number;
  /** Revisi 17 Des: tinggi bersih keramik jadi → plafon (m). */
  tinggiBersih: number;
  /** QA 18 Des: ruangan Rooftop → luas = luas dak (tanpa pasangan lantai). */
  rooftop?: boolean;
}

export interface RoomElecInfo {
  switches: { id: string; gang: number; buttons: string[] }[];
  sockets: number;
  ac: number;
  lamps: { label: string; n: number; via: string[]; /** LED strip: tidak menggantikan perkiraan titik lampu. */ led?: boolean }[];
}

/** Isi listrik satu ruangan: tombol saklar → lampunya, dan lampu → saklarnya (di ruangan mana pun). */
export function roomElecInfo(site: RabSiteModel, room: RabRoom): RoomElecInfo {
  const pos = layoutSite(site);
  const lamps = [...allLamps(site, undefined, pos), ...ledLamps(site)];
  const nameOf = (id: string) => site.rooms.find((r) => r.id === id)?.name ?? '?';
  const typeName = (l: (typeof lamps)[number]) => l.led ?? `${LAMP_META[l.type].label}${l.op ? ' (topian)' : ''}`;
  const hit = (key: string) => lampsOfKey(lamps, key);
  const own = room.elec || [];
  const switches = own
    .filter((d) => d.kind === 'SAKLAR')
    .map((d) => ({
      id: d.id,
      gang: gangOf(d),
      buttons: Array.from({ length: gangOf(d) }, (_, b) => {
        const by = new Map<string, number>();
        const seen = new Set<string>();
        for (const l of (d.btn?.[b] || []).flatMap(hit)) {
          if (seen.has(l.key)) continue;
          seen.add(l.key);
          const k = `${nameOf(l.roomId)}: ${typeName(l)}`;
          by.set(k, (by.get(k) || 0) + 1);
        }
        const mate = twoWayOf(site, d, b);
        return [...by].map(([k, n]) => (n > 1 ? `${k} × ${n}` : k)).join(', ') + (mate && by.size ? ` (two-way dengan ${btnName(mate)})` : '');
      }),
    }));
  // Lampu → tombol saklar, dicari di semua ruangan.
  const via = new Map<string, string[]>();
  for (const r of site.rooms) {
    const sw = (r.elec || []).filter((d) => d.kind === 'SAKLAR');
    sw.forEach((d, i) => {
      for (let b = 0; b < gangOf(d); b++)
        for (const k of new Set((d.btn?.[b] || []).flatMap(hit).map((l) => l.key))) via.set(k, [...(via.get(k) || []), `Saklar ${sw.length > 1 ? `${i + 1} ` : ''}${r.name} tombol ${b + 1}`]);
    });
  }
  const groups = new Map<string, RoomElecInfo['lamps'][number]>();
  for (const l of lamps) {
    if (l.roomId !== room.id) continue;
    const v = via.get(l.key) || [];
    const k = `${typeName(l)}|${v.join('|')}`;
    const g = groups.get(k);
    if (g) g.n++;
    else groups.set(k, { label: typeName(l), n: 1, via: v, ...(l.led ? { led: true } : {}) });
  }
  return {
    switches,
    sockets: own.filter((d) => d.kind === 'STOPKONTAK' && d.use !== 'AC').length,
    ac: own.filter((d) => d.kind === 'STOPKONTAK' && d.use === 'AC').length,
    lamps: [...groups.values()],
  };
}

const isOpenRoom = (name: string) => /balkon|teras|carport|garasi/i.test(name);

export function roomInfo(site: RabSiteModel, room: RabRoom): RoomInfo {
  const q = roomQty(room, site);
  const voidA = roomVoidArea(room);
  const rc = layoutSite(site).get(room.id);
  const poly = rc ? roomPolyOf(room, rc) : [];
  const f = floorKey(room);
  const listrik = roomElecInfo(site, room);
  const drawnLamps = listrik.lamps.reduce((a, l) => a + (l.led ? 0 : l.n), 0);
  const heights = roomHeights(site, room);
  const free = hasPoly(room);
  const lp = free ? localPoly(room) : [];
  const span = (k: 0 | 1) => Math.max(...lp.map((q) => q[k])) - Math.min(...lp.map((q) => q[k]));
  const t = wallThickness(site);
  const extra: Pick<RoomInfo, 'size' | 'inner' | 'bukaan' | 'listrik'> = {
    size: { p: free ? span(1) : Number(room.length) || 0, l: free ? span(0) : Number(room.width) || 0, t: heights.wall, free },
    ...(site.gross_dims && !free ? { inner: { p: Math.max(0, (Number(room.length) || 0) - 2 * t), l: Math.max(0, (Number(room.width) || 0) - 2 * t) } } : {}),
    bukaan: roomOpenings(room, site).flatMap(({ type, count }) => (type.kind === 'PINTU' || type.kind === 'JENDELA' ? [{ kind: type.kind, code: type.code, name: type.name, w: type.width, h: type.height, n: count }] : [])),
    listrik,
  };
  const furnitur = poly.length >= 3 ? (site.furniture || []).filter((fu) => (fu.floor ?? 1) === f && pointInPoly(poly, fu.x, fu.y)).length : 0;
  // QA 18 Des: Rooftop tidak punya pasangan lantai (LANTAI = 0) → tampilkan luas dak (luas ruangan − void).
  const rooftop = isRooftopRoom(site, room);
  const luasBersih = rooftop ? Math.max(0, roomArea(room) - voidA) : q.LANTAI;
  if (rooftop)
    return {
      luasKotor: roomArea(room),
      luasBersih,
      hasVoid: voidA > 0,
      pintu: q.PINTU,
      jendela: q.JENDELA,
      sides: room.sides.map((_, i) => sideLen(room, i)),
      plester: q.PLESTER,
      plafon: 0,
      furnitur,
      ...extra,
      lampu: drawnLamps,
      saklar: listrik.switches.length,
      stopkontak: listrik.sockets,
      est: { lampu: false, saklar: false, stopkontak: false },
      tinggiBersih: 0,
      rooftop: true,
    };
  const estLamps = room.area ? 0 : Math.max(1, Math.round(luasBersih / 9));
  // Lampunya sudah dinyalakan dari saklar ruangan lain → tidak perlu saklar perkiraan.
  const estSwitch = room.area || listrik.lamps.some((l) => l.via.length) ? 0 : 1;
  const estSocket = room.area || isWet(room.name) || isOpenRoom(room.name) ? 0 : 2;
  return {
    luasKotor: luasBersih + voidA,
    luasBersih,
    hasVoid: voidA > 0,
    pintu: q.PINTU,
    jendela: q.JENDELA,
    sides: room.sides.map((_, i) => sideLen(room, i)),
    plester: q.PLESTER,
    plafon: q.PLAFON,
    furnitur,
    ...extra,
    // Belum digambar di ruangan ini → perkiraan (sama dengan Saran RAB otomatis).
    lampu: drawnLamps || estLamps,
    saklar: listrik.switches.length || estSwitch,
    stopkontak: listrik.sockets || estSocket,
    est: { lampu: !drawnLamps && estLamps > 0, saklar: !listrik.switches.length && estSwitch > 0, stopkontak: !listrik.sockets && estSocket > 0 },
    tinggiBersih: heights.clear,
  };
}
