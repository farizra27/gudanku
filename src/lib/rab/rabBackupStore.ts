/** Simpanan versi denah (Dexie `rab_plan_backups`, disinkron lewat sync_records seperti data RAB lain). */
import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { db } from '@/lib/dexieDb';
import type { RabPlanBackup, RabSiteModel } from '@/types/rab';
import { backupStale, backupsFor, makeBackup } from './rabBackup';
import { rabUid } from './rabId';

/** Dipanggil di dalam transaksi simpan denah: cadangan & ubahan denah tersimpan bersama atau tidak sama sekali. */
export async function keepBackups(rabId: string, old: RabSiteModel | undefined, next: RabSiteModel, at: string): Promise<void> {
  // Tidak ada ruangan yang hilang & tidak ada import baru: tidak perlu membaca apa pun.
  const alive = new Set(next.rooms.map((r) => r.id));
  if (!old || (old.rooms.every((r) => alive.has(r.id)) && old.dxf_imports === next.dxf_imports)) return;
  const add = backupsFor(rabId, old, next, await db.rab_plan_backups.where('rab_id').equals(rabId).toArray(), rabUid, at);
  if (add.length) await db.rab_plan_backups.bulkPut(add);
}

/** Cadangan isi lantai sekarang, dibuat tepat sebelum versi lain dipulihkan ke lantai itu. */
export async function backupFloor(rabId: string, site: RabSiteModel, floor: number): Promise<void> {
  await db.rab_plan_backups.put(makeBackup(rabId, site, floor, { reason: 'PULIH' }, true, rabUid(), new Date().toISOString()));
}
export async function deleteBackup(id: string): Promise<void> {
  await db.rab_plan_backups.delete(id);
}
/** Buang yang sudah lewat 7 hari (semua proyek). */
export async function purgeBackups(): Promise<void> {
  const old = (await db.rab_plan_backups.toArray()).filter((b) => backupStale(b)).map((b) => b.id);
  if (old.length) await db.rab_plan_backups.bulkDelete(old);
}

export function useBackups(rabId: string): RabPlanBackup[] {
  const [rows, setRows] = useState<RabPlanBackup[]>([]);
  useEffect(() => {
    const sub = liveQuery(() => db.rab_plan_backups.where('rab_id').equals(rabId).toArray()).subscribe({
      next: (r) => setRows(r.filter((b) => b.full && !backupStale(b)).sort((a, b) => b.created_at.localeCompare(a.created_at))),
      error: () => setRows([]),
    });
    return () => sub.unsubscribe();
  }, [rabId]);
  return rows;
}
