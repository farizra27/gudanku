/**
 * Revisi 17 Des: Informasi Ruangan (tombol ⓘ di samping ruangan terpilih).
 * Ringkasan per ruangan dari hitungan yang sudah ada (roomQty) + furnitur di dalam ruangan
 * + perkiraan titik listrik (aturan sama dengan Saran RAB otomatis).
 */
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { pointInPoly } from './rabGeom';
import { floorKey, layoutSite, roomPolyOf } from './rabPlan';
import { roomQty, sideLen } from './rabRooms';
import { roomVoidArea } from './rabRoomExtras';
import { isWet } from './autoRab';
import { roomHeights } from './rabFloorFinish';
import { isRooftopRoom } from './rabRooftopIds';
import { roomArea } from './rabGeom';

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
  /** Perkiraan titik listrik (belum digambar di denah). */
  lampu: number;
  saklar: number;
  stopkontak: number;
  /** Revisi 17 Des: tinggi bersih keramik jadi → plafon (m). */
  tinggiBersih: number;
  /** QA 18 Des: ruangan Rooftop → luas = luas dak (tanpa pasangan lantai). */
  rooftop?: boolean;
}

const isOpenRoom = (name: string) => /balkon|teras|carport|garasi/i.test(name);

export function roomInfo(site: RabSiteModel, room: RabRoom): RoomInfo {
  const q = roomQty(room, site);
  const voidA = roomVoidArea(room);
  const rc = layoutSite(site).get(room.id);
  const poly = rc ? roomPolyOf(room, rc) : [];
  const f = floorKey(room);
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
      lampu: 0,
      saklar: 0,
      stopkontak: 0,
      tinggiBersih: 0,
      rooftop: true,
    };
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
    lampu: room.area ? 0 : Math.max(1, Math.round(luasBersih / 9)),
    saklar: room.area ? 0 : 1,
    stopkontak: room.area || isWet(room.name) || isOpenRoom(room.name) ? 0 : 2,
    tinggiBersih: roomHeights(site, room).clear,
  };
}
