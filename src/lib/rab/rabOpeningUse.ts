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

// ---------- 29 Des: daftar Bukaan & Pagar per proyek ----------
/** Jumlah terpasang tiap tipe di denah ini (jumlah > 0 = dipakai). */
export function installedCounts(site: RabSiteModel): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of site.rooms) for (const o of roomOpenings(r, site)) m.set(o.type.id, (m.get(o.type.id) ?? 0) + o.count);
  return m;
}
/** Tampilan & ukuran yang membuat dua tipe dianggap satu (kode, nama, dan id tidak dihitung). */
const lookKey = (t: RabOpeningType) =>
  JSON.stringify(
    Object.entries({ ...t, id: undefined, code: undefined, name: undefined })
      .filter(([, v]) => v !== undefined && v !== null && v !== false)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
export interface OtherOpening {
  type: RabOpeningType;
  /** Proyek yang memasangnya. */
  projects: string[];
  n: number;
}
/** Tipe yang terpasang di proyek lain dan belum ada di denah ini; tipe yang sama persis digabung. */
export function otherOpenings(headers: RabHeader[], site: RabSiteModel, rabId: string | undefined, projectName: (id: string) => string | undefined, match: (t: RabOpeningType) => boolean): OtherOpening[] {
  const mine = headers.find((h) => h.id === rabId)?.project_id;
  const have = new Set(openingTypes(site).map(lookKey));
  const map = new Map<string, OtherOpening>();
  for (const h of headers) {
    if (!h.site?.rooms?.length || h.is_active_revision === false || h.id === rabId || (mine && h.project_id === mine)) continue;
    const used = installedCounts(h.site);
    const name = projectName(h.project_id) || h.rab_code;
    for (const t of openingTypes(h.site)) {
      const n = used.get(t.id) ?? 0;
      if (!n || !match(t)) continue;
      const k = lookKey(t);
      if (have.has(k)) continue;
      const cur = map.get(k);
      if (!cur) map.set(k, { type: t, projects: [name], n });
      else {
        cur.n += n;
        if (!cur.projects.includes(name)) cur.projects.push(name);
      }
    }
  }
  return [...map.values()].sort((a, b) => a.type.width - b.type.width || a.type.height - b.type.height);
}
