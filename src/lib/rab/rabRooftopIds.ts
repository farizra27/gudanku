/** Revisi 15 Des: penentu ruangan rooftop (tanpa impor lain agar bebas dari impor melingkar). */
import type { RabRoof, RabRoom, RabSiteModel, RabVoid } from '@/types/rab';

/** Rooftop utama (site.rooftop.room_id) atau rooftop tambahan (Area Rooftop berpengaturan atap di lantai rooftop). */
export function isRooftopRoom(site: Pick<RabSiteModel, 'rooftop'>, r: Pick<RabRoom, 'id' | 'floor' | 'roof'>): boolean {
  const rt = site.rooftop;
  if (!rt) return false;
  if (rt.room_id === r.id) return true;
  return !!r.roof && (r.floor ?? 1) === rt.floor;
}

export function roofOf(site: Pick<RabSiteModel, 'rooftop'>, r: Pick<RabRoom, 'id' | 'floor' | 'roof'>): RabRoof | null {
  if (!isRooftopRoom(site, r)) return null;
  if (site.rooftop!.room_id === r.id) return site.rooftop!.roof;
  return r.roof || null;
}

/** Revisi 16 Des: dinding kuda-kuda selalu ada (dan masuk RAB) selama void kuda-kuda ada; centang lama "Ada dinding" tidak dipakai lagi. */
export const kudaWallH = (v: Pick<RabVoid, 'wall'>): number => Math.max(0, Number(v.wall?.h ?? 1.2) || 0);
