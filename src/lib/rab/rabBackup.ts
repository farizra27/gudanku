/**
 * Versi denah (26 Des): lantai yang dihapus total atau ditimpa disimpan dulu sebagai cadangan selama 7 hari.
 * Berkas ini hanya hitungan (tanpa database); simpan & baca ada di rabBackupStore.ts.
 */
import type { RabPlanBackup, RabRoom, RabSiteModel } from '@/types/rab';
import { floorKey } from './rabPlan';

export const BACKUP_DAYS = 7;
const DAY = 86_400_000;
/** Ruangan yang dihapus satu per satu dalam rentang ini dianggap satu kali penghapusan. */
const PART_MS = 30 * 60_000;

export const backupEnd = (b: Pick<RabPlanBackup, 'created_at'>) => Date.parse(b.created_at) + BACKUP_DAYS * DAY;
export const backupDaysLeft = (b: Pick<RabPlanBackup, 'created_at'>, now = Date.now()) => Math.max(0, Math.ceil((backupEnd(b) - now) / DAY));
/** Sudah boleh dibuang: cadangan penuh sesudah 7 hari, catatan sementara sesudah rentang hapus satu per satu lewat. */
export const backupStale = (b: RabPlanBackup, now = Date.now()) => now >= (b.full ? backupEnd(b) : Date.parse(b.created_at) + PART_MS);

export const roomsOn = (site: Pick<RabSiteModel, 'rooms'>, f: number) => site.rooms.filter((r) => floorKey(r) === f);

/** Cadangan satu lantai. Denah utuh ikut disimpan supaya tangga, furnitur, struktur & lainnya bisa kembali. */
export function makeBackup(rabId: string, site: RabSiteModel, floor: number, why: Pick<RabPlanBackup, 'reason' | 'source'>, full: boolean, id: string, at: string): RabPlanBackup {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { dxf_imports: _drop, ...clean } = site;
  // Lewat JSON supaya isian kosong (undefined) tidak ikut tersimpan.
  return JSON.parse(JSON.stringify({ id, rab_id: rabId, floor, ...why, full, rooms: roomsOn(site, floor).length, site: clean, created_at: at }));
}

/**
 * Cadangan yang perlu ditulis saat denah berubah dari `old` ke `next`.
 * - Import mode Timpa: lantai tujuannya selalu dicadangkan.
 * - Semua ruangan di satu lantai hilang: dicadangkan. Bila dihapus satu per satu, yang dipakai adalah denah sebelum
 *   ruangan pertama dihapus (`full` = false sampai lantainya benar-benar kosong; belum tampil di daftar).
 */
export function backupsFor(rabId: string, old: RabSiteModel | undefined, next: RabSiteModel, saved: RabPlanBackup[], uid: () => string, at: string): RabPlanBackup[] {
  if (!old?.rooms.length) return [];
  const out: RabPlanBackup[] = [];
  const now = Date.parse(at);
  const was = new Map((old.dxf_imports || []).map((i) => [i.id, i.merged_at]));
  const timpa = new Map((next.dxf_imports || []).filter((i) => i.merged_mode === 'TIMPA' && i.merged_at && was.get(i.id) !== i.merged_at).map((i) => [i.floor, i.name]));
  const alive = new Set(next.rooms.map((r) => r.id));
  for (const f of new Set(old.rooms.map(floorKey))) {
    const before = roomsOn(old, f);
    const gone = before.filter((r) => !alive.has(r.id));
    if (timpa.has(f)) {
      out.push(makeBackup(rabId, old, f, { reason: 'TIMPA', source: timpa.get(f) }, true, uid(), at));
      continue;
    }
    if (!gone.length) continue;
    const parts = saved.filter((b) => b.rab_id === rabId && b.floor === f && !b.full && !backupStale(b, now));
    const has = (b: RabPlanBackup, r: RabRoom) => b.site.rooms.some((x) => x.id === r.id);
    const covered = parts.some((b) => before.every((r) => has(b, r)));
    const empty = gone.length === before.length;
    if (empty) for (const b of parts) out.push({ ...b, full: true, created_at: at });
    if (!covered) out.push(makeBackup(rabId, old, f, { reason: 'HAPUS' }, empty, uid(), at));
  }
  return out;
}

const itemFloor = (it: unknown): number | undefined => {
  if (!it || typeof it !== 'object' || !('floor' in it)) return undefined;
  const v = (it as { floor: unknown }).floor;
  return v == null ? 1 : Number(v);
};
const idOf = (it: unknown) => (it && typeof it === 'object' ? (it as { id?: string }).id : undefined);

/** Isi lantai `f` diganti isi cadangan; lantai lain & pengaturan proyek tidak berubah. */
export function restoreBackup(cur: RabSiteModel, b: Pick<RabPlanBackup, 'floor' | 'site'>, uid: () => string): RabSiteModel {
  const f = b.floor;
  const src = b.site as RabSiteModel;
  const swap = (now: unknown[], old: unknown[]) => {
    const rest = now.filter((it) => itemFloor(it) !== f);
    const ids = new Set(rest.map(idOf).filter(Boolean));
    return [...rest, ...old.filter((it) => itemFloor(it) === f && !ids.has(idOf(it)))];
  };
  const next: Record<string, unknown> = { ...cur };
  for (const key of new Set([...Object.keys(cur), ...Object.keys(src)])) {
    if (key === 'rooms' || key === 'dxf_imports') continue;
    const a = (cur as unknown as Record<string, unknown>)[key];
    const o = (src as unknown as Record<string, unknown>)[key];
    if (!Array.isArray(a) && !Array.isArray(o)) continue;
    const A = Array.isArray(a) ? a : [];
    const O = Array.isArray(o) ? o : [];
    if ([...A, ...O].some((it) => itemFloor(it) !== undefined)) next[key] = swap(A, O);
  }
  const rest = cur.rooms.filter((r) => floorKey(r) !== f);
  const used = new Set(rest.map((r) => r.id));
  next.rooms = [...rest, ...roomsOn(src, f).map((r) => (used.has(r.id) ? { ...r, id: uid() } : r))];
  // Tipe pintu/jendela, railing & unit yang sudah dihapus tetapi masih dipakai ruangan cadangan.
  for (const key of ['opening_types', 'railing_types', 'unit_types'] as const) {
    const have = (cur[key] || []) as { id: string }[];
    const add = ((src[key] || []) as { id: string }[]).filter((t) => !have.some((x) => x.id === t.id));
    if (add.length) next[key] = [...have, ...add];
  }
  if (src.plumbing) {
    const now = cur.plumbing;
    next.plumbing = { ...src.plumbing, ...now, points: swap(now?.points || [], src.plumbing.points || []), pipes: swap(now?.pipes || [], src.plumbing.pipes || []) };
  }
  const name = src.floor_names?.[String(f)];
  if (name && !cur.floor_names?.[String(f)]) next.floor_names = { ...(cur.floor_names || {}), [String(f)]: name };
  if (!cur.rooftop && src.rooftop?.floor === f) next.rooftop = src.rooftop;
  return next as unknown as RabSiteModel;
}
