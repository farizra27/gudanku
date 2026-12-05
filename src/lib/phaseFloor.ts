/**
 * Update 5 Des 2026: label Lantai pada fase Progres Kerja.
 * Fase yang sama pekerjaannya (mis. Struktur Kolom) dibedakan dengan Lantai dari Master Lantai.
 */
import type { AppDatabaseSnapshot } from '@/types/database';

export interface PhaseFloorInfo {
  floorId: string;
  floorName: string;
  /** false = proyek punya data lantai tetapi tidak punya lantai ini; null = tidak bisa dicek (tanpa proyek / proyek tanpa data lantai) */
  inProject: boolean | null;
}

export function getPhaseFloor(
  snapshot: AppDatabaseSnapshot,
  progressMasterId: string | null | undefined,
  projectId?: string | null
): PhaseFloorInfo | null {
  if (!progressMasterId) return null;
  const pm = snapshot.work_progress_masters.find((w) => w.progress_master_id === progressMasterId);
  const floorId = pm?.floor_master_id;
  if (!floorId) return null;
  const floor = (snapshot.floor_masters || []).find((f) => f.floor_master_id === floorId);
  if (!floor) return null;
  let inProject: boolean | null = null;
  if (projectId) {
    const rooms = (snapshot.project_rooms || []).filter((r) => r.project_id === projectId && r.floor_master_id);
    if (rooms.length > 0) inProject = rooms.some((r) => r.floor_master_id === floorId);
  }
  return { floorId, floorName: floor.floor_name, inProject };
}

/** Teks tambahan setelah nama fase, mis. " · Lantai 2" atau " · Lantai 2 (tidak ada di proyek)". */
export function phaseFloorSuffix(
  snapshot: AppDatabaseSnapshot,
  progressMasterId: string | null | undefined,
  projectId?: string | null
): string {
  const info = getPhaseFloor(snapshot, progressMasterId, projectId);
  if (!info) return '';
  return ` · ${info.floorName}${info.inProject === false ? ' (tidak ada di proyek)' : ''}`;
}
