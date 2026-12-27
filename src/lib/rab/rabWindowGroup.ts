/** 28 Des: grup jendela sedinding: letaknya berurutan dengan jarak antar jendela yang sama. */
import type { RabOpeningPlacement, RabRoom, RabRoomOpening, RabSiteModel } from '@/types/rab';
import { holeH, KUSEN, windowSill } from './rabOpeningSize';

/** Jarak terkecil: kusen yang berdampingan menjadi satu batang (m). */
export const GAP_MIN = -KUSEN;
export const GAP_MAX = 5;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const clampGap = (g: unknown) => r3(Math.max(GAP_MIN, Math.min(GAP_MAX, Number(g) || 0)));

export interface GroupSlot {
  /** Jarak tepi kusen dari awal sisi (m) & lebar bolongan. */
  off: number;
  w: number;
  placement?: RabOpeningPlacement;
}

/** Letak anggota grup di satu sisi: mulai dari anggota pertama, berderet dengan jaraknya. Mengubah `off` di tempat. */
export function lineUpGroups(slots: GroupSlot[], len: number): void {
  const by = new Map<string, GroupSlot[]>();
  for (const s of slots) if (s.placement?.group) by.set(s.placement.group, [...(by.get(s.placement.group) || []), s]);
  for (const g of by.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => (a.placement!.offset ?? a.off) - (b.placement!.offset ?? b.off));
    const gap = clampGap(g[0].placement!.gap);
    const total = g.reduce((a, s) => a + s.w, 0) + gap * (g.length - 1);
    let at = Math.max(0, Math.min(g[0].placement!.offset ?? g[0].off, len - total));
    for (const s of g) {
      s.off = r3(at);
      at += s.w + gap;
    }
  }
}

/** Luas bolongan yang terhitung dua kali karena jendela segrup berbagi kusen (m²), per ruangan atau satu sisi. */
export function sharedHoleArea(room: Pick<RabRoom, 'openings'>, site: RabSiteModel, side?: number): number {
  type M = { off: number; z: [number, number]; gap: number };
  const by = new Map<string, M[]>();
  const types = site.opening_types;
  if (!types?.length) return 0;
  for (const o of room.openings || []) {
    if (!o.placements || (side != null && (o.side ?? 0) !== side)) continue;
    const t = types.find((x) => x.id === o.type_id);
    if (!t) continue;
    o.placements.slice(0, Math.max(0, Math.round(Number(o.count) || 0))).forEach((p) => {
      if (!p.group) return;
      const z0 = p.sill ?? windowSill(site, t);
      const k = `${o.side ?? ''}|${p.group}`;
      by.set(k, [...(by.get(k) || []), { off: p.offset ?? 0, z: [z0, z0 + holeH(t)], gap: clampGap(p.gap) }]);
    });
  }
  let sum = 0;
  for (const g of by.values()) {
    g.sort((a, b) => a.off - b.off);
    if (g[0].gap >= 0) continue;
    for (let i = 1; i < g.length; i++) sum += -g[0].gap * Math.max(0, Math.min(g[i].z[1], g[i - 1].z[1]) - Math.max(g[i].z[0], g[i - 1].z[0]));
  }
  return sum;
}

/** Ubah penempatan beberapa unit sekaligus. Kunci: "idx:unit". Nilai undefined menghapus isian itu. */
export function patchPlacements(site: RabSiteModel, roomId: string, patch: Map<string, Partial<RabOpeningPlacement>>): RabSiteModel {
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      if (r.id !== roomId || !r.openings) return r;
      const openings: RabRoomOpening[] = r.openings.map((o, i) => {
        const n = Math.max(1, Math.round(Number(o.count) || 1));
        if (!Array.from({ length: n }, (_, k) => k).some((k) => patch.has(`${i}:${k}`))) return o;
        return {
          ...o,
          placements: Array.from({ length: n }, (_, k) => {
            const p: RabOpeningPlacement = { ...(o.placements?.[k] || {}), ...(patch.get(`${i}:${k}`) || {}) };
            for (const key of Object.keys(p) as (keyof RabOpeningPlacement)[]) if (p[key] === undefined) delete p[key];
            return p;
          }),
        };
      });
      return { ...r, openings };
    }),
  };
}

