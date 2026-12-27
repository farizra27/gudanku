/** Semua lampu satu ruangan (kelompok lampu, LED strip, lampu topian) dengan cara mengubahnya yang sama. */
import type { RabLampGroup, RabLampType, RabLedStrip, RabRoom, RabSiteModel } from '@/types/rab';
import { lampKelvin, lampWatt } from './rabLamp';
import { patchLampGroup } from './rabLampEdit';
import { ledKelvin, ledWatt, patchLed, roomLeds } from './rabLed';
import { patchOpeningPlacement } from './rabPlan';

type Uni = Pick<RabSiteModel, 'universal'>;
export type LightPatch = Partial<Pick<RabLampGroup, 'kelvin' | 'kelvin_free' | 'watt' | 'watt_free'>>;
export interface RoomLight {
  key: string;
  type: RabLampType;
  g: Pick<RabLampGroup, 'n' | 'kelvin' | 'kelvin_free' | 'watt' | 'watt_free'>;
  topian: boolean;
  led?: RabLedStrip;
  put: (s: RabSiteModel, p: LightPatch) => RabSiteModel;
}

export function roomLights(room: RabRoom): RoomLight[] {
  return [
    ...(room.lamps || []).map((g): RoomLight => ({ key: `${room.id}|${g.id}`, type: g.type, g, topian: false, put: (s, p) => patchLampGroup(s, room.id, g.id, p) })),
    ...roomLeds(room).map((l): RoomLight => ({ key: `${room.id}|${l.id}`, type: 'TL_LED', g: { n: 1, kelvin: ledKelvin(l, {}), kelvin_free: l.kelvin_free, watt: ledWatt(l, {}), watt_free: l.watt_free }, topian: false, led: l, put: (s, p) => patchLed(s, room.id, l.id, p) })),
    ...(room.openings || []).flatMap((o, oi) =>
      (o.placements || []).slice(0, o.count).flatMap((pl, ui): RoomLight[] => {
        const t = pl?.topian;
        const L = t?.lamp;
        if (!t || !L || !(Number(t.depth) > 0) || room.sides[o.side ?? 0] !== 'LUAR') return [];
        const put: RoomLight['put'] = (s, p) => {
          // Dibaca dari denah terbaru, supaya beberapa ubahan beruntun tidak saling menimpa.
          const now = s.rooms.find((r) => r.id === room.id)?.openings?.[oi]?.placements?.[ui]?.topian ?? t;
          const lamp = { ...(now.lamp ?? L), ...p };
          (Object.keys(lamp) as (keyof typeof lamp)[]).forEach((k) => lamp[k] === undefined && delete lamp[k]);
          return patchOpeningPlacement(s, room.id, oi, ui, { topian: { ...now, lamp } });
        };
        return [{ key: `${room.id}|${oi}|${ui}`, type: 'DOWNLIGHT_TEMPEL', g: L, topian: true, put }];
      })
    ),
  ];
}

export type WattKey = RabLampType | 'LED';
export const lightKind = (l: RoomLight): WattKey => (l.led ? 'LED' : l.type);
export const lightKelvin = (site: Uni, l: RoomLight) => (l.led ? ledKelvin(l.led, site) : lampKelvin(l.g, l.type, site));
export const lightWatt = (site: Uni, l: RoomLight) => (l.led ? ledWatt(l.led, site) : lampWatt(l.g, l.type, site));
