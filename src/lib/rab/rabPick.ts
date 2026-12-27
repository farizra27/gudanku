/**
 * 27 Des: ruangan yang sedang dipilih (Shift + klik) bisa digeser, diputar & diatur bersama tanpa dijadikan grup.
 * Pilihan diperlakukan sebagai grup sementara: dipasang ke denah hanya selama dihitung dan tidak pernah ikut tersimpan.
 */
import type { RabRoomGroup, RabSiteModel } from '@/types/rab';
import { normRot } from './rabGeom';
import { groupById, groupsOf } from './rabGroup';

export const PICK_ID = 'pilihan-sementara';
export type PickPose = Pick<RabRoomGroup, 'rot' | 'off' | 'anchor'>;

/** Letak ruangan terpilih. Sudut & anchor diingat per letak, jadi Undo / Redo langsung kembali ke nilai yang cocok. */
export function pickSig(site: RabSiteModel, ids: string[]): string {
  const want = new Set(ids);
  return JSON.stringify(site.rooms.filter((r) => want.has(r.id)).map((r) => [r.id, r.x ?? null, r.y ?? null, r.rot || 0]));
}

/** Sudut awal: sudut ruangannya bila semuanya sama, kalau tidak 0. */
function startRot(site: RabSiteModel, ids: string[]): number | undefined {
  const rots = new Set(site.rooms.filter((r) => ids.includes(r.id)).map((r) => normRot(Number(r.rot) || 0)));
  return rots.size === 1 ? [...rots][0] || undefined : undefined;
}

export function pickGroup(site: RabSiteModel, ids: string[], pose: PickPose | undefined, free?: RabRoomGroup['free']): RabRoomGroup | null {
  const room_ids = ids.filter((id) => site.rooms.some((r) => r.id === id));
  return room_ids.length ? { id: PICK_ID, name: 'ruangan terpilih', room_ids, ...(pose ?? { rot: startRot(site, room_ids) }), free } : null;
}

export const withPick = (site: RabSiteModel, g: RabRoomGroup): RabSiteModel => ({ ...site, room_groups: [...groupsOf(site), g] });

/** Lepaskan grup sementara. `site` = denah semula bila tidak ada isi denah yang berubah (mis. hanya anchor yang dipindah). */
export function dropPick(base: RabSiteModel, next: RabSiteModel): { site: RabSiteModel; group: RabRoomGroup | undefined } {
  const group = groupById(next, PICK_ID);
  const list = groupsOf(next).filter((g) => g.id !== PICK_ID);
  const old = groupsOf(base);
  const room_groups = list.length === old.length && list.every((g, i) => g === old[i]) ? base.room_groups : list.length ? list : undefined;
  const site: RabSiteModel = { ...next, room_groups };
  const keys = new Set([...Object.keys(base), ...Object.keys(site)]) as Set<keyof RabSiteModel>;
  return { site: [...keys].every((k) => base[k] === site[k]) ? base : site, group };
}
