'use client';

/**
 * RaB.Ku — data Modul RAB (tabel rab_* di Dexie) + status auto-save "Tersimpan".
 * Data Gudangku tetap dibaca dari useAppData().snapshot (read-only).
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAppData } from '@/context/AppDataContext';
import { onRemoteChange } from '@/lib/syncEngine';
import { useAccessSync } from '@/lib/live/hooks';
import { onLiveData } from '@/lib/live/session';
import { ensureDefaultCompanionRules, loadRabData } from '@/lib/rab/rabStore';
import { shareRab } from '@/lib/rab/rabSameData';
import type { RabDataSnapshot } from '@/types/rab';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface RabDataValue {
  rab: RabDataSnapshot | null;
  saveState: SaveState;
  lastSavedAt: Date | null;
  reloadRab: () => Promise<void>;
  /**
   * Jalankan aksi tulis RAB: status "Menyimpan…" → "Tersimpan", muat ulang data, pop-up sukses
   * (bila successMessage diisi) atau toast error.
   */
  run: <T>(fn: () => Promise<T>, successMessage?: string | ((r: T) => string)) => Promise<T | undefined>;
}

const Ctx = createContext<RabDataValue | null>(null);

export function RabDataProvider({ children }: { children: React.ReactNode }) {
  const { activeUser, notify } = useAppData();
  const [rab, setRab] = useState<RabDataSnapshot | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const pending = useRef(0);
  const userRef = useRef(activeUser);
  userRef.current = activeUser;
  const userKey = activeUser ? `${activeUser.user_id}|${activeUser.role}` : '';

  const reloadRab = useCallback(async () => {
    const data = await loadRabData();
    setRab((prev) => shareRab(prev, data));
  }, []);
  useAccessSync(reloadRab);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        await ensureDefaultCompanionRules(userRef.current);
      } catch (e) {
        console.warn('[RaB.Ku] seed aturan saran gagal:', e);
      }
      const data = await loadRabData();
      if (alive) setRab(data);
    })();
    const off = onRemoteChange(() => void reloadRab());
    const offLive = onLiveData(() => void reloadRab());
    return () => {
      alive = false;
      off();
      offLive();
    };
  }, [userKey, reloadRab]);

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, successMessage?: string | ((r: T) => string)) => {
      pending.current += 1;
      setSaveState('saving');
      try {
        const result = await fn();
        await reloadRab();
        pending.current -= 1;
        if (pending.current === 0) {
          setSaveState('saved');
          setLastSavedAt(new Date());
        }
        if (successMessage) notify(typeof successMessage === 'function' ? successMessage(result) : successMessage, 'success');
        return result;
      } catch (err) {
        pending.current = Math.max(0, pending.current - 1);
        setSaveState('error');
        notify(err instanceof Error ? err.message : String(err), 'error');
        await reloadRab();
        return undefined;
      }
    },
    [notify, reloadRab]
  );

  return <Ctx.Provider value={{ rab, saveState, lastSavedAt, reloadRab, run }}>{children}</Ctx.Provider>;
}

/** Bagian halaman yang tertutup editor layar penuh: selama `on`, isinya memakai data & tampilan terakhir dan tidak dihitung ulang. */
export function RabFrozen({ on, children }: { on: boolean; children: React.ReactNode }) {
  const v = useContext(Ctx);
  const kept = useRef({ v, children });
  if (!on) kept.current = { v, children };
  return (
    <Ctx.Provider value={kept.current.v}>
      {/* inert: tombolnya masih memegang denah lama sampai bagian ini disegarkan. */}
      <div className="contents" inert={on}>
        {kept.current.children}
      </div>
    </Ctx.Provider>
  );
}

export function useRabData() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRabData must be used inside RabDataProvider');
  return v;
}
