/**
 * Revisi 14 Des: Shift + klik kiri dinding = ganti cepat Penempatan Dinding satu sisi ruangan, berurutan:
 * Luar → Dempet Ruang → Dempet Tetangga → Sisi Terbuka (railing/kaca) → Dinding Parapet → Tanpa Dinding → Luar.
 */
import type { RabRoom, RabSiteModel, WallSide } from '@/types/rab';
import { finishFromType, railingTypes, resolveFinish } from './rabFinishing';

export type SidePlacement = WallSide | 'SISI_TERBUKA' | 'PARAPET';
export const SIDE_CYCLE: SidePlacement[] = ['LUAR', 'DEMPET_RUANG', 'DEMPET_TETANGGA', 'SISI_TERBUKA', 'PARAPET', 'TERBUKA'];
export const SIDE_CYCLE_LABEL: Record<SidePlacement, string> = {
  LUAR: 'Luar',
  DEMPET_RUANG: 'Dempet Ruang',
  DEMPET_TETANGGA: 'Dempet Tetangga',
  SISI_TERBUKA: 'Sisi Terbuka',
  PARAPET: 'Dinding Parapet',
  TERBUKA: 'Tanpa Dinding',
};

export function placementOf(r: RabRoom, side: number, site?: Pick<RabSiteModel, 'railing_types'>): SidePlacement {
  const f = r.open_edges?.[side];
  if (r.sides[side] === 'TERBUKA' && f) return resolveFinish(site || {}, f)?.kind === 'PARAPET' ? 'PARAPET' : 'SISI_TERBUKA';
  return r.sides[side];
}

/** Tipe railing parapet pertama (bawaan R2 "Parapet bata"). */
export function parapetFinish(site: Pick<RabSiteModel, 'railing_types'>) {
  const t = railingTypes(site).find((x) => x.kind === 'PARAPET');
  return t ? finishFromType(t) : { kind: 'PARAPET' as const, w: 0.15, h: 1 };
}

/** Terapkan penempatan v ke sisi `side` (sama dengan pilihan di form Edit Ruangan). */
export function setPlacement(site: RabSiteModel, r: RabRoom, side: number, v: SidePlacement): Partial<RabRoom> {
  const sides = [...r.sides] as RabRoom['sides'];
  sides[side] = (v === 'SISI_TERBUKA' || v === 'PARAPET' ? 'TERBUKA' : v) as WallSide;
  const segs = { ...(r.open_segments || {}) };
  delete segs[side];
  const oe = { ...(r.open_edges || {}) };
  if (v === 'SISI_TERBUKA') {
    const curK = resolveFinish(site, oe[side])?.kind;
    const nonPar = railingTypes(site).find((x) => x.kind !== 'PARAPET') || railingTypes(site)[0];
    oe[side] = oe[side] && curK !== 'PARAPET' ? oe[side] : finishFromType(nonPar);
  } else if (v === 'PARAPET') {
    oe[side] = resolveFinish(site, oe[side])?.kind === 'PARAPET' ? oe[side] : parapetFinish(site);
  } else delete oe[side];
  return { sides, open_segments: Object.keys(segs).length ? segs : undefined, open_edges: Object.keys(oe).length ? oe : undefined };
}

export function cycleSide(site: RabSiteModel, roomId: string, side: number): { site: RabSiteModel; label: string } {
  const r = site.rooms.find((x) => x.id === roomId);
  if (!r) return { site, label: '' };
  const cur = placementOf(r, side, site);
  const next = SIDE_CYCLE[(SIDE_CYCLE.indexOf(cur) + 1) % SIDE_CYCLE.length];
  const patch = setPlacement(site, r, side, next);
  return { site: { ...site, rooms: site.rooms.map((x) => (x.id === roomId ? { ...x, ...patch } : x)) }, label: SIDE_CYCLE_LABEL[next] };
}
