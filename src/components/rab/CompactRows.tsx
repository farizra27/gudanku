'use client';

/** 31 Des: tawaran meringkas lembar yang sudah ada menjadi gaya RAB lama, dengan daftar perubahan sebelum dijalankan. */
import React, { useMemo, useState } from 'react';
import { ListTree } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { compactPlan } from '@/lib/rab/rabFold';
import { fmt } from '@/lib/rab/rabRooms';
import { compactSheet } from '@/lib/rab/rabStore';
import type { RabWorkItem } from '@/types/rab';
import { RabModal, btnPrimary, btnSecondary, rp } from './RabUi';

export function CompactRows({ rabId, rows }: { rabId: string; rows: RabWorkItem[] }) {
  const { activeUser } = useAppData();
  const { rab, run } = useRabData();
  const [ask, setAsk] = useState(false);
  const plan = useMemo(() => {
    const bds = new Set((rab?.rab_rap_breakdowns || []).map((b) => b.work_item_id));
    return compactPlan(rows, (id) => bds.has(id));
  }, [rows, rab?.rab_rap_breakdowns]);
  if (!plan.removed.length) return null;
  const naik = plan.after - plan.before;
  const was = new Map(rows.map((r) => [r.id, r]));
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2" data-testid="compact-rows">
        <p className="min-w-0 flex-1 text-xs text-slate-700">
          {plan.removed.length} baris bisa diringkas seperti RAB lama: pembesian masuk ke beton, amplas & alkali ke cat, kuda-kuda & parapet ke baris sejenisnya. Rinciannya tetap ada di menu RAB Detail.
        </p>
        <button type="button" className={`${btnSecondary} max-sm:w-full max-sm:justify-center`} onClick={() => setAsk(true)} data-testid="compact-open">
          <ListTree /> Ringkas baris
        </button>
      </div>
      {ask && (
        <RabModal
          size="md"
          title="Ringkas baris seperti RAB lama"
          subtitle={`${plan.removed.length} baris masuk ke ${plan.changed.length} baris. Tidak bisa dibatalkan; buat versi baru dulu bila ingin menyimpan susunan sekarang.`}
          onClose={() => setAsk(false)}
          footer={
            <>
              <button type="button" className={btnSecondary} onClick={() => setAsk(false)}>
                Batal
              </button>
              <button
                type="button"
                className={btnPrimary}
                data-testid="compact-ok"
                onClick={() => {
                  setAsk(false);
                  void run(() => compactSheet(activeUser, rabId), `${plan.removed.length} baris diringkas. Rinciannya ada di menu RAB Detail.`);
                }}
              >
                <ListTree /> Ringkas {plan.removed.length} baris
              </button>
            </>
          }
        >
          <dl className="mb-3 grid grid-cols-2 gap-2 text-sm" data-testid="compact-total">
            <div className="rounded-control bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">Jumlah sekarang</dt>
              <dd className="font-bold tabular-nums text-slate-900">{rp(plan.before)}</dd>
            </div>
            <div className="rounded-control bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">Setelah diringkas</dt>
              <dd className="font-bold tabular-nums text-slate-900">{rp(plan.after)}</dd>
            </div>
          </dl>
          <p className="mb-3 text-sm text-slate-700">
            {Math.abs(naik) < 1
              ? 'Jumlahnya tetap. Harga baris yang diringkas dipindahkan ke harga satuan baris tujuannya.'
              : `Jumlahnya berubah ${rp(naik)}, karena pekerjaan yang tadinya Rp. 0 (misalnya bata kuda-kuda) sekarang memakai harga satuan baris tujuannya.`}
          </p>
          <ul className="flex flex-col divide-y divide-slate-100 rounded-card border border-slate-200">
            {plan.changed.map((r) => (
              <li key={r.id} className="px-3 py-2 text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 font-semibold text-slate-900">{r.work_name}</span>
                  <span className="shrink-0 tabular-nums text-slate-700">
                    {was.get(r.id) && Math.abs(Number(was.get(r.id)!.volume) - r.volume) >= 0.005 ? `${fmt(Number(was.get(r.id)!.volume))} → ` : ''}
                    {fmt(r.volume)} {r.unit}
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-slate-500">{(r.detail || []).map((p) => p.name).join(' · ')}</div>
              </li>
            ))}
          </ul>
          {plan.skipped.length > 0 && (
            <p className="mt-3 text-xs text-amber-800">Tidak ikut diringkas karena sudah punya rincian modal atau volumenya 0: {plan.skipped.map((r) => r.work_name).join(', ')}.</p>
          )}
        </RabModal>
      )}
    </>
  );
}
