'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useAppData } from '@/context/AppDataContext';
import { db } from '@/lib/dexieDb';
import { pullRabAgain, writeAsRemote } from '@/lib/syncEngine';
import { accessVersion, levelOf, refreshAccess, subscribeAccess, type Level } from './access';
import { joinLive, liveSnapshot, onLiveShare, subscribeLive, type LiveState } from './session';

export const useLive = (): LiveState => useSyncExternalStore(subscribeLive, liveSnapshot, liveSnapshot);

/** Berubah setiap kali izin proyek diperbarui. */
export const useAccessVersion = () => useSyncExternalStore(subscribeAccess, accessVersion, accessVersion);

export function useProjectLevel(projectId: string | null | undefined): Level {
  const { activeUser, onlineMode } = useAppData();
  useAccessVersion();
  return onlineMode ? levelOf(projectId, activeUser?.role) : 3;
}

/** Akses ditutup: buang salinan RAB proyek itu dari perangkat ini. */
async function forget(projects: string[]) {
  const heads = (await db.rab_headers.where('project_id').anyOf(projects).primaryKeys()) as string[];
  if (!heads.length) return;
  await writeAsRemote(['rab_headers', 'rab_work_items', 'rab_rap_breakdowns', 'rab_addendums', 'rab_addendum_items'], async () => {
    const items = (await db.rab_work_items.where('rab_id').anyOf(heads).primaryKeys()) as string[];
    const adds = (await db.rab_addendums.where('rab_id').anyOf(heads).primaryKeys()) as string[];
    await db.rab_rap_breakdowns.where('work_item_id').anyOf(items).delete();
    await db.rab_addendum_items.where('addendum_id').anyOf(adds).delete();
    await db.rab_work_items.bulkDelete(items);
    await db.rab_addendums.bulkDelete(adds);
    await db.rab_headers.bulkDelete(heads);
  });
}

/** Jaga izin tetap terbaru selama RaB.Ku dibuka: saat masuk, tiap menit, saat kembali ke tab, dan saat ada kabar perubahan. */
export function useAccessSync(reloadRab: () => Promise<void>) {
  const { authStatus } = useAppData();
  useEffect(() => {
    if (authStatus !== 'ready') return;
    let busy = false;
    const go = async () => {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      try {
        const { opened, closed } = await refreshAccess();
        if (closed.length) {
          await forget(closed);
          await reloadRab();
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
  }, [authStatus, reloadRab]);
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
