/**
 * Update 10 Des: RAB untuk unit duplikat (Tipe Unit). Modul tanpa impor agar aman dipakai rabRooms/autoRab.
 *
 * - Unit duplikat ke-k (k ≥ 1) dengan switch "Buat RAB" menambah volume unit asli satu kali lagi.
 * - Unit yang sudah "Jadikan Unit Berbeda" berupa ruangan/tangga nyata (unit_k = k) dan dihitung dari denahnya sendiri.
 *   Volume total = volume denah (unit asli + unit berbeda) + (m − 1) × volume unit asli, m = 1 + jumlah duplikat ber-RAB.
 */
import type { RabSiteModel } from '@/types/rab';

/** Indeks unit duplikat yang dijadikan unit berbeda. */
export function detachedUnits(site: Pick<RabSiteModel, 'unit_layout'>): number[] {
  return (site.unit_layout?.detached || []).filter((k) => Number.isInteger(k) && k >= 1);
}

/** Jumlah unit yang dihitung dengan volume unit asli (unit asli + duplikat ber-RAB). 1 = perilaku lama. */
export function rabUnitMultiplier(site: Pick<RabSiteModel, 'unit_layout'> | undefined): number {
  const L = site?.unit_layout;
  if (!L || !L.rab) return 1;
  const n = Math.round(Number(L.count));
  const count = Number.isFinite(n) && n > 1 ? Math.min(n, 12) : 1;
  const det = new Set(detachedUnits(site!));
  let m = 1;
  for (let k = 1; k < count; k++) if (L.rab[k] && !det.has(k)) m++;
  return m;
}

/** Site berisi unit asli saja (tanpa semua objek unit berbeda). Tanpa unit berbeda = objek yang sama. */
export function parentUnitSite<T extends RabSiteModel>(site: T): T {
  if (!detachedUnits(site).length && !site.rooms.some((r) => r.unit_k != null)) return site;
  const keep = <X extends { unit_k?: number }>(a: X[] | undefined) => (a ? a.filter((x) => x.unit_k == null) : a);
  return {
    ...site,
    rooms: site.rooms.filter((r) => r.unit_k == null),
    stairs: keep(site.stairs),
    ...(site.mezz ? { mezz: keep(site.mezz) } : {}),
    ...(site.land ? { land: keep(site.land) } : {}),
    walls: site.walls.filter((w) => w.unit_k == null),
    areas: keep(site.areas),
    objects: keep(site.objects),
    notes: keep(site.notes),
    column_overrides: keep(site.column_overrides),
    manual_columns: keep(site.manual_columns),
    sloof_added: keep(site.sloof_added),
    beams_added: keep(site.beams_added),
    ...(site.wall_beams ? { wall_beams: keep(site.wall_beams) } : {}),
    ...(site.plumbing ? { plumbing: { points: site.plumbing.points.filter((x) => x.unit_k == null), pipes: site.plumbing.pipes.filter((x) => x.unit_k == null) } } : {}),
  };
}
