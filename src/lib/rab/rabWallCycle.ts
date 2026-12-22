/**
 * Revisi 14 Des: Shift + klik kiri dinding = ganti cepat Penempatan Dinding satu sisi ruangan, berurutan:
 * Luar → Dempet Ruang → Dempet Tetangga → Sisi Terbuka (railing/kaca) → Dinding Parapet → Tanpa Dinding → Luar.
 */
import { roomOpenIntervals } from './rabRooms';
import type { RabRoom, RabSiteModel, WallSide } from '@/types/rab';
import { finishFromType, railingTypes, resolveFinish } from './rabFinishing';
import { applySideFixes, contacts, layoutSite, sideFixes } from './rabPlan';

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

/**
 * Revisi 15 Des: pasangan sisi yang berbagi dinding (menempel) dengan sisi `side` ruangan `roomId`.
 */
export function sharedPartners(site: RabSiteModel, roomId: string, side: number): { room_id: string; side: number }[] {
  const out: { room_id: string; side: number }[] = [];
  for (const c of contacts(site, layoutSite(site))) {
    if (c.a === roomId && c.sa === side) out.push({ room_id: c.b, side: c.sb });
    else if (c.b === roomId && c.sb === side) out.push({ room_id: c.a, side: c.sa });
  }
  return out.filter((x, i, a) => a.findIndex((y) => y.room_id === x.room_id && y.side === x.side) === i);
}

/**
 * Revisi 15 Des: terapkan penempatan ke sisi ruangan DAN semua sisi ruangan lain yang berbagi dinding itu,
 * supaya tampilan & setting dinding sharing selalu sinkron. Railing/parapet hanya dipasang sekali
 * (di ruangan yang diubah); pasangan menjadi Tanpa Dinding supaya volume tidak terhitung ganda.
 */
export function applySharedPlacement(site: RabSiteModel, roomId: string, side: number, v: SidePlacement, keep?: Partial<RabRoom>): RabSiteModel {
  const r = site.rooms.find((x) => x.id === roomId);
  if (!r) return site;
  const partners = sharedPartners(site, roomId, side);
  const patches = new Map<string, Partial<RabRoom>>();
  patches.set(roomId, { ...setPlacement(site, r, side, v), ...(keep || {}) });
  const pv: SidePlacement = v === 'SISI_TERBUKA' || v === 'PARAPET' ? 'TERBUKA' : v;
  for (const p of partners) {
    if (p.room_id === roomId) continue;
    const base = site.rooms.find((x) => x.id === p.room_id);
    if (!base) continue;
    const prev = patches.get(p.room_id);
    const cur = prev ? ({ ...base, ...prev } as RabRoom) : base;
    patches.set(p.room_id, { ...(prev || {}), ...setPlacement(site, cur, p.side, pv) });
  }
  return { ...site, rooms: site.rooms.map((x) => (patches.has(x.id) ? { ...x, ...patches.get(x.id) } : x)) };
}

/** Penempatan efektif dinding sharing: utamakan railing/parapet milik salah satu ruangan. */
function sharedPlacementOf(site: RabSiteModel, r: RabRoom, side: number): SidePlacement {
  const own = placementOf(r, side, site);
  if (own !== 'TERBUKA') return own;
  for (const p of sharedPartners(site, r.id, side)) {
    const o = site.rooms.find((x) => x.id === p.room_id);
    const pl = o ? placementOf(o, p.side, site) : own;
    if (pl === 'SISI_TERBUKA' || pl === 'PARAPET') return pl;
  }
  return own;
}

export function cycleSide(site: RabSiteModel, roomId: string, side: number): { site: RabSiteModel; label: string } {
  const r = site.rooms.find((x) => x.id === roomId);
  if (!r) return { site, label: '' };
  const cur = sharedPlacementOf(site, r, side);
  const next = SIDE_CYCLE[(SIDE_CYCLE.indexOf(cur) + 1) % SIDE_CYCLE.length];
  return { site: applySharedPlacement(site, roomId, side, next), label: SIDE_CYCLE_LABEL[next] };
}

/**
 * Revisi 15 Des: ruangan yang baru digabung/ditempel → dinding sharing otomatis Dempet Ruang di kedua ruangan
 * (hanya sisi berstatus Luar; pilihan lain milik user tidak diubah).
 */
export function autoMergeSides(site: RabSiteModel, roomIds: string[]): RabSiteModel {
  const ids = new Set(roomIds);
  for (const c of contacts(site, layoutSite(site))) {
    if (roomIds.includes(c.a)) ids.add(c.b);
    if (roomIds.includes(c.b)) ids.add(c.a);
  }
  const fx = sideFixes(site).filter((f) => ids.has(f.room_id) && f.from === 'LUAR' && f.to === 'DEMPET_RUANG');
  return fx.length ? applySideFixes(site, fx) : site;
}

/** Tinggi bukaan tanpa pintu (m; 0 = terbuka penuh) di sisi ini dan sisi pasangannya yang sama-sama terbuka. */
export function setOpenHead(site: RabSiteModel, roomId: string, side: number, h: number): RabSiteModel {
  const hit = [{ room_id: roomId, side }, ...sharedPartners(site, roomId, side)];
  return {
    ...site,
    rooms: site.rooms.map((r) => {
      const mine = hit.filter((x) => x.room_id === r.id && (x.room_id === roomId || roomOpenIntervals(r, x.side).length > 0));
      if (!mine.length) return r;
      const oh = { ...(r.open_head || {}) };
      for (const x of mine) {
        if (h > 0) oh[x.side] = Math.round(h * 1000) / 1000;
        else delete oh[x.side];
      }
      return { ...r, open_head: Object.keys(oh).length ? oh : undefined };
    }),
  };
}
