'use client';

/**
 * Chip status Online/Offline + antrean sinkron (dipindah dari AppShell agar bisa dipakai juga di
 * top bar Lembar Kerja RAB, QA 11 Des 2026). Klik: lihat data belum online / sinkron sekarang.
 */
import React, { useState } from 'react';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { PendingSyncPanel } from '@/components/TopBarPanels';

export function OnlineStatusChip({ compact = false }: { compact?: boolean }) {
  const { snapshot, online, onlineMode, outboxCount, lastSyncError, toggleOfflineMode, triggerSyncNow } = useAppData();
  const [pendingOpen, setPendingOpen] = useState(false);
  const pendingSyncCount = onlineMode
    ? outboxCount
    : snapshot?.offline_sync_queue.filter((q) => q.status === 'PENDING' || q.status === 'ERROR').length || 0;
  return (
    <>
      <button
        type="button"
        data-testid="online-status"
        onClick={() =>
          pendingSyncCount > 0 ? setPendingOpen(true) : onlineMode ? void triggerSyncNow() : void toggleOfflineMode()
        }
        title={
          pendingSyncCount > 0
            ? 'Lihat data yang belum online'
            : onlineMode
            ? lastSyncError
              ? `Sinkron terakhir gagal: ${lastSyncError}. Klik untuk coba lagi.`
              : 'Klik untuk sinkron sekarang'
            : 'Klik untuk toggle Simulasi Offline / Online'
        }
        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
          online ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-300 bg-red-50 text-red-700'
        }`}
      >
        {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
        <span className={compact ? 'sr-only lg:not-sr-only' : ''}>{online ? 'Online' : 'Offline'}</span>
        {pendingSyncCount > 0 && (
          <span className="rounded-full bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary-fg">
            {pendingSyncCount}
            <span className={compact ? 'sr-only' : ''}> {onlineMode ? 'Belum terkirim' : 'Antrean'}</span>
          </span>
        )}
      </button>
      {pendingSyncCount > 0 && online && !onlineMode && !compact && (
        <button
          type="button"
          onClick={() => void triggerSyncNow()}
          aria-label="Sinkronkan antrean sekarang"
          className="inline-flex min-h-[40px] items-center gap-1 rounded-control border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sync</span>
        </button>
      )}
      {pendingOpen && <PendingSyncPanel onClose={() => setPendingOpen(false)} />}
    </>
  );
}
