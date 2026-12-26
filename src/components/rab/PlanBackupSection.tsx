'use client';

/** Versi denah (26 Des): lantai yang dihapus total atau ditimpa bisa dipulihkan selama 7 hari. */
import React, { useEffect, useMemo, useState } from 'react';
import { History, RotateCcw, Trash2 } from 'lucide-react';
import type { RabPlanBackup, RabSiteModel } from '@/types/rab';
import { BACKUP_DAYS, backupDaysLeft, restoreBackup, roomsOn } from '@/lib/rab/rabBackup';
import { backupFloor, deleteBackup, purgeBackups, useBackups } from '@/lib/rab/rabBackupStore';
import { worldPoly } from '@/lib/rab/rabDxfImport';
import { floorName } from '@/lib/rab/rabFloors';
import { rabUid } from '@/lib/rab/rabId';
import { btnGhostSm, btnPrimary, btnSecondary } from './RabUi';

const when = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const WHY: Record<RabPlanBackup['reason'], string> = { HAPUS: 'Sebelum dihapus', TIMPA: 'Sebelum ditimpa import', PULIH: 'Sebelum versi lain dipulihkan' };

/** Gambar kecil denah lantai cadangan. */
function PlanThumb({ b }: { b: RabPlanBackup }) {
  const polys = useMemo(() => roomsOn(b.site, b.floor).map((r) => worldPoly(r)), [b]);
  const xs = polys.flatMap((p) => p.map((q) => q[0]));
  const ys = polys.flatMap((p) => p.map((q) => q[1]));
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const w = Math.max(...xs) - x || 1;
  const h = Math.max(...ys) - y || 1;
  const m = Math.max(w, h) * 0.04;
  return (
    <svg viewBox={`${x - m} ${y - m} ${w + 2 * m} ${h + 2 * m}`} className="h-16 w-16 shrink-0 rounded-control border border-slate-200 bg-white" aria-hidden>
      {polys.map((p, i) => (
        <polygon key={i} points={p.map((q) => q.join(',')).join(' ')} className="fill-primary/20 stroke-slate-700" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

export function PlanBackupSection({ rabId, site, base, save, readOnly }: { rabId: string; site: RabSiteModel; base: () => RabSiteModel; save: (next: RabSiteModel) => void; readOnly: boolean }) {
  const rows = useBackups(rabId);
  const [ask, setAsk] = useState<{ id: string; act: 'PULIH' | 'HAPUS' } | null>(null);
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!readOnly) void purgeBackups().catch(() => undefined);
  }, [readOnly]);

  const nameOf = (b: RabPlanBackup) => floorName(site.floor_names?.[String(b.floor)] ? site : b.site, b.floor);
  const restore = async (b: RabPlanBackup) => {
    setErr('');
    try {
      const cur = base();
      // Isi lantai sekarang ikut dicadangkan, jadi memulihkan pun bisa dibatalkan.
      if (roomsOn(cur, b.floor).length) await backupFloor(rabId, cur, b.floor);
      save(restoreBackup(base(), b, rabUid));
      setDone(`${nameOf(b)} sudah kembali ke versi ${when(b.created_at)}.`);
      setAsk(null);
    } catch (e) {
      setErr(`Gagal memulihkan: ${(e as Error).message}`);
    }
  };
  const remove = async (b: RabPlanBackup) => {
    setErr('');
    try {
      await deleteBackup(b.id);
      setAsk(null);
    } catch (e) {
      setErr(`Gagal menghapus: ${(e as Error).message}`);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm" data-testid="plan-backup-section">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <History className="h-4 w-4 text-primary" /> Versi denah
        </h3>
        <p className="text-xs text-slate-500">Lantai yang dihapus total atau ditimpa disimpan di sini {BACKUP_DAYS} hari, lalu terhapus otomatis.</p>
      </div>
      {done && (
        <p className="rounded-control bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800" role="status" data-testid="plan-backup-done">
          {done}
        </p>
      )}
      {err && (
        <p className="rounded-control bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
          {err}
        </p>
      )}
      {!rows.length && <p className="text-sm text-slate-500">Belum ada versi tersimpan.</p>}
      {rows.map((b) => {
        const names = roomsOn(b.site, b.floor).map((r) => r.name.trim());
        const left = backupDaysLeft(b);
        const now = roomsOn(site, b.floor);
        return (
          <div key={b.id} className="flex flex-col gap-2 rounded-card border border-slate-200 p-3" data-testid="plan-backup-card">
            <div className="flex items-start gap-3">
              <PlanThumb b={b} />
              <div className="min-w-0 flex-1 text-xs text-slate-600">
                <div className="text-sm font-bold text-slate-900">
                  {nameOf(b)} · {b.rooms} ruangan
                </div>
                <div>
                  {WHY[b.reason]}
                  {b.source ? ` "${b.source}"` : ''}, {when(b.created_at)}
                </div>
                <div className="line-clamp-2 text-slate-500">{names.join(', ')}</div>
                <div className={`font-semibold ${left <= 1 ? 'text-red-700' : 'text-amber-800'}`}>Terhapus otomatis {left <= 1 ? 'dalam 1 hari' : `${left} hari lagi`}</div>
              </div>
            </div>
            {!readOnly && ask?.id !== b.id && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`${btnSecondary} !min-h-[40px]`} onClick={() => setAsk({ id: b.id, act: 'PULIH' })} data-testid="plan-backup-restore">
                  <RotateCcw /> Pulihkan
                </button>
                <button type="button" className={`${btnGhostSm} text-red-700`} onClick={() => setAsk({ id: b.id, act: 'HAPUS' })}>
                  <Trash2 /> Hapus versi
                </button>
              </div>
            )}
            {!readOnly && ask?.id === b.id && (
              <div className="flex flex-col gap-2 rounded-control border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900" role="alertdialog" aria-label="Konfirmasi versi denah">
                {ask.act === 'HAPUS' ? (
                  <span>Hapus versi ini sekarang? Versi yang dihapus tidak bisa dikembalikan.</span>
                ) : now.length ? (
                  <span>
                    {nameOf(b)} sekarang ({now.length} ruangan: {now.map((r) => r.name.trim()).join(', ')}) diganti versi ini. Isi yang sekarang ikut disimpan sebagai versi baru.
                  </span>
                ) : (
                  <span>{nameOf(b)} diisi kembali dengan versi ini. Lantai lain tidak berubah.</span>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={`${btnPrimary} !min-h-[40px]`} onClick={() => void (ask.act === 'PULIH' ? restore(b) : remove(b))} data-testid="plan-backup-yes">
                    {ask.act === 'PULIH' ? `Ya, pulihkan ${nameOf(b)}` : 'Ya, hapus'}
                  </button>
                  <button type="button" className={`${btnSecondary} !min-h-[40px]`} onClick={() => setAsk(null)}>
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
