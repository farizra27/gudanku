/** Daftar pintu proyek beserta gagangnya, cara mengubahnya, dan baris RAB-nya. */
import type { RabDoorHandle, RabOpeningPlacement, RabOpeningType, RabRoom, RabSiteModel } from '@/types/rab';
import { isPlainDoor } from './rabGarage';
import { handleKey, handleOf, handleSets, handleText, parentHandle } from './rabHandle';
import { patchOpeningPlacement } from './rabPlan';
import { openingTypes, unitCount } from './rabRooms';

export interface DoorUnit {
  key: string;
  room: RabRoom;
  opening_idx: number;
  unit_idx: number;
  type: RabOpeningType;
  place?: RabOpeningPlacement;
}

/** Pintu satu ruangan (tanpa pintu garasi), termasuk data lama yang hanya menyimpan jumlah pintu. */
export function roomDoors(site: RabSiteModel, room: RabRoom): DoorUnit[] {
  const types = openingTypes(site);
  const list = room.openings ?? (room.doors > 0 ? [{ type_id: types.find(isPlainDoor)?.id ?? '', count: Number(room.doors) }] : []);
  return list.flatMap((o, opening_idx) => {
    const type = types.find((t) => t.id === o.type_id);
    if (!type || !isPlainDoor(type)) return [];
    const n = Math.max(0, Math.round(Number(o.count) || 0));
    return Array.from({ length: n }, (_, unit_idx) => ({ key: `${room.id}:${opening_idx}:${unit_idx}`, room, opening_idx, unit_idx, type, place: 'placements' in o ? o.placements?.[unit_idx] : undefined }));
  });
}
export const doorUnits = (site: RabSiteModel): DoorUnit[] => site.rooms.flatMap((r) => roomDoors(site, r));
export const doorHandle = (site: RabSiteModel, d: DoorUnit) => handleOf(site, d.type, d.place);

type At = { opening_idx: number; unit_idx: number };
/** Gagang satu pintu sendiri; bila universal sedang menyala pintu ini otomatis diputus. */
export const setDoorHandle = (site: RabSiteModel, roomId: string, d: At, handle: RabDoorHandle, free = !!site.universal?.handle) =>
  patchOpeningPlacement(site, roomId, d.opening_idx, d.unit_idx, { handle, ...(free ? { handle_free: true } : {}) });
/** Putuskan (gagang yang sedang berlaku disalin) atau sambungkan lagi ke universal. */
export const linkDoorHandle = (site: RabSiteModel, roomId: string, d: At, linked: boolean, place?: RabOpeningPlacement) =>
  patchOpeningPlacement(site, roomId, d.opening_idx, d.unit_idx, linked ? { handle_free: undefined } : { handle_free: true, handle: parentHandle(site, place) ?? place?.handle });

/** Gagang yang paling banyak dipakai (angka awal saat universal dinyalakan). */
export function commonHandle(site: RabSiteModel): RabDoorHandle {
  const c = new Map<string, { h: RabDoorHandle; n: number }>();
  for (const d of doorUnits(site)) {
    const h = d.place?.handle;
    if (!h || h.kind === 'NONE') continue;
    const k = handleKey(h);
    c.set(k, { h, n: (c.get(k)?.n || 0) + 1 });
  }
  return [...c.values()].sort((a, b) => b.n - a.n)[0]?.h ?? { kind: 'LEVER' };
}

const RAB_NAME = { LEVER: 'Handle tuas (lever)', KNOB: 'Handle bulat (knob)', PULL: 'Handle tarik (pull)', SMART: 'Kunci digital (smart lock)' } as const;
/** Baris RAB gagang per jenis & panjang. Kosong bila belum ada pintu bergagang. */
export function handleRows(site: RabSiteModel): { name: string; n: number; why: string }[] {
  const by = new Map<string, { n: number; doors: number; smart: boolean }>();
  for (const r of [...site.rooms, ...(site.calc_area_rooms || [])]) {
    const k = unitCount(site.unit_types, r.unit_type_id);
    for (const d of roomDoors(site, r)) {
      const h = doorHandle(site, d);
      if (!h || h.kind === 'NONE') continue;
      const name = `${RAB_NAME[h.kind]}${h.kind === 'PULL' ? handleText(h).replace('Pull handle', '') : ''}`;
      const q = by.get(name) ?? { n: 0, doors: 0, smart: h.kind === 'SMART' };
      by.set(name, { ...q, n: q.n + k * handleSets(d.type, h), doors: q.doors + k });
    }
  }
  return [...by].map(([name, q]) => ({ name, n: q.n, why: `${q.doors} pintu${q.n > q.doors ? ', pintu dua daun dihitung dua set' : ''}${q.smart ? '; sudah termasuk badan kunci, sesuaikan harga baris Kunci & engsel' : ''}` }));
}
