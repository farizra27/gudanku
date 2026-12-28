/** 27 Des: proyek mana saja yang memakai pintu, jendela, atau pagar dengan spesifikasi yang sama. */
import type { RabHeader, RabOpeningType, RabSiteModel } from '@/types/rab';
import { floorKey } from './rabPlan';
import { openingTypes, roomOpenings } from './rabRooms';
import { isCustom, paneSummary } from './rabWindowPanes';
import { isPanel, panelText } from './rabPanel';
import { splitText } from './rabLeaves';
import { DOOR_MODEL, matLabel, modelLabel } from './rabOpeningTable';

/** Model & bahan yang dibaca user; pagar tanpa model = teralis, pagar tanpa bahan = besi. */
export function specLabel(t: RabOpeningType): string {
  if (t.kind === 'ROSTER') return '';
  if (t.kind === 'PINTU' && isPanel(t)) return `${modelLabel(t)} (${panelText(t.panel)}) · Kusen ${matLabel(t).toLowerCase()}`;
  if (isPanel(t)) return `${t.door_variant ? `${DOOR_MODEL[t.door_variant as keyof typeof DOOR_MODEL]}${splitText(t)}` : 'Panel tetap'} · ${panelText(t.panel)}`;
  const model = t.kind === 'PAGAR' ? (t.door_variant ? `${DOOR_MODEL[t.door_variant as keyof typeof DOOR_MODEL]}${splitText(t)}` : 'Teralis tanpa daun') : isCustom(t) ? `${modelLabel(t)} (${paneSummary(t)})` : modelLabel(t);
  return `${model} · ${t.kind === 'PAGAR' && !t.mat ? 'Besi' : matLabel(t)}`;
}

const near = (a: number, b: number) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.0051;
export const sameSize = (a: RabOpeningType, b: RabOpeningType) => a.kind === b.kind && !a.garage === !b.garage && near(a.width, b.width) && near(a.height, b.height);
export const sameSpec = (a: RabOpeningType, b: RabOpeningType) => sameSize(a, b) && specLabel(a) === specLabel(b);

export interface OpeningUse {
  header: RabHeader;
  type: RabOpeningType;
  /** Jumlah terpasang. */
  n: number;
  rooms: { name: string; floor: number; n: number }[];
  /** Model & bahannya juga sama; false = hanya jenis & ukurannya. */
  exact: boolean;
}

/** Hanya revisi yang aktif tiap RAB; tipe yang ada di daftar tetapi tidak dipasang tidak dihitung. */
export function openingUses(headers: RabHeader[], t: RabOpeningType): OpeningUse[] {
  const out: OpeningUse[] = [];
  for (const header of headers) {
    const site: RabSiteModel | null | undefined = header.site;
    if (!site?.rooms?.length || header.is_active_revision === false) continue;
    for (const type of openingTypes(site)) {
      if (!sameSize(type, t)) continue;
      const rooms = site.rooms.flatMap((r) => {
        const n = roomOpenings(r, site).reduce((a, o) => a + (o.type.id === type.id ? o.count : 0), 0);
        return n ? [{ name: r.name, floor: floorKey(r), n }] : [];
      });
      if (rooms.length) out.push({ header, type, rooms, n: rooms.reduce((a, r) => a + r.n, 0), exact: specLabel(type) === specLabel(t) });
    }
  }
  return out.sort((a, b) => Number(b.exact) - Number(a.exact) || b.n - a.n);
}
