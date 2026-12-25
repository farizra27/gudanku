'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useAppData } from '@/context/AppDataContext';
import { db } from '@/lib/dexieDb';
import { pullRabAgain, writeAsRemote } from '@/lib/syncEngine';
import { isOwnerLike } from '@/lib/roles';
import { accessMapNow, accessVersion, levelOf, refreshAccess, refreshAccessMap, subscribeAccess, type AccessMap, type Level } from './access';
import { joinLive, liveSnapshot, onLiveShare, subscribeLive, type LiveState } from './session';

export const useLive = (): LiveState => useSyncExternalStore(subscribeLive, liveSnapshot, liveSnapshot);

/** Berubah setiap kali izin proyek diperbarui. */
export const useAccessVersion = () => useSyncExternalStore(subscribeAccess, accessVersion, accessVersion);

export function useProjectLevel(projectId: string | null | undefined): Level {
  const { activeUser, onlineMode } = useAppData();
  useAccessVersion();
  return onlineMode ? levelOf(projectId, activeUser?.role) : 3;
}

/** Label Access Permission di Daftar Proyek. null = bukan Owner/Admin, luring, atau SQL-nya belum dijalankan. */
export function useAccessMap(): AccessMap | null {
  const { activeUser, authStatus } = useAppData();
  useAccessVersion();
  const on = authStatus === 'ready' && isOwnerLike(activeUser?.role);
  useEffect(() => {
    if (!on) return;
    const go = () => {
      if (document.visibilityState === 'visible') refreshAccessMap().catch((e) => console.warn('[RaB.Ku] Access Permission belum terbaca:', e));
    };
    go();
    document.addEventListener('visibilitychange', go);
    return () => document.removeEventListener('visibilitychange', go);
  }, [on]);
  return on ? accessMapNow() : null;
}

/** Akses ditutup: buang salinan proyek & RAB-nya dari perangkat ini. Mengembalikan true bila ada proyek yang dibuang. */
async function forget(projects: string[]): Promise<boolean> {
  const mine = (await db.projects.where('project_id').anyOf(projects).primaryKeys()) as string[];
  if (mine.length)
    await writeAsRemote(['projects', 'project_rooms', 'project_progress_instances', 'project_task_checklists'], async () => {
      const runs = (await db.project_progress_instances.where('project_id').anyOf(mine).primaryKeys()) as string[];
      await db.project_task_checklists.where('instance_id').anyOf(runs).delete();
      await db.project_progress_instances.bulkDelete(runs);
      await db.project_rooms.where('project_id').anyOf(mine).delete();
      await db.projects.bulkDelete(mine);
    });
  const heads = (await db.rab_headers.where('project_id').anyOf(projects).primaryKeys()) as string[];
  if (!heads.length) return mine.length > 0;
  await writeAsRemote(['rab_headers', 'rab_work_items', 'rab_rap_breakdowns', 'rab_addendums', 'rab_addendum_items'], async () => {
    const items = (await db.rab_work_items.where('rab_id').anyOf(heads).primaryKeys()) as string[];
    const adds = (await db.rab_addendums.where('rab_id').anyOf(heads).primaryKeys()) as string[];
    await db.rab_rap_breakdowns.where('work_item_id').anyOf(items).delete();
    await db.rab_addendum_items.where('addendum_id').anyOf(adds).delete();
    await db.rab_work_items.bulkDelete(items);
    await db.rab_addendums.bulkDelete(adds);
    await db.rab_headers.bulkDelete(heads);
  });
  return mine.length > 0;
}

/** Jaga izin tetap terbaru selama RaB.Ku dibuka: saat masuk, tiap menit, saat kembali ke tab, dan saat ada kabar perubahan. */
export function useAccessSync(reloadRab: () => Promise<void>) {
  const { authStatus, reload } = useAppData();
  useEffect(() => {
    if (authStatus !== 'ready') return;
    let busy = false;
    const go = async () => {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      try {
        const { opened, closed } = await refreshAccess();
        if (closed.length) {
          const gone = await forget(closed);
          await reloadRab();
          if (gone) await reload();
        }
        if (opened.length) await pullRabAgain();
      } catch (e) {
        console.warn('[RaB.Ku] izin belum bisa diperbarui:', e);
      } finally {
        busy = false;
      }
    };
    void go();
    const t = setInterval(go, 60_000);
    const off = onLiveShare(() => void go());
    document.addEventListener('visibilitychange', go);
    return () => {
      clearInterval(t);
      off();
      document.removeEventListener('visibilitychange', go);
    };
  }, [authStatus, reloadRab, reload]);
}

/** Masuk sesi Live selama RAB dibuka. */
export function useLiveSession(rabId: string | null, level: Level) {
  const { authStatus, activeUser } = useAppData();
  const name = activeUser?.full_name || activeUser?.email || '';
  useEffect(() => {
    if (!rabId || authStatus !== 'ready' || level < 1 || !name) return;
    return joinLive({ rabId, name, level });
  }, [rabId, authStatus, level, name]);
}
