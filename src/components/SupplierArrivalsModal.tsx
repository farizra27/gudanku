'use client';

import React, { useState } from 'react';
import { ChevronRight, Store, X } from 'lucide-react';
import { BatchDetailModal } from '@/components/BatchDetailModal';
import { formatRupiah } from '@/lib/inventoryEngine';
import type { SupplierArrivalGroup } from '@/lib/dashboardCards';
import type { SuratJalanBatch } from '@/types/database';

function qtyLabel(assetUnits: number, materialKinds: number) {
  return [assetUnits > 0 ? `${assetUnits} Unit` : null, materialKinds > 0 ? `${materialKinds} Material` : null]
    .filter(Boolean)
    .join(' + ') || '0 Unit';
}

function timeLabel(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

/** Update 3 Des 2026: pop-up Card 3 Dashboard — barang datang dari suplier hari ini, dikelompokkan per toko. */
export function SupplierArrivalsModal({
  groups,
  assetUnits,
  materialKinds,
  onClose,
}: {
  groups: SupplierArrivalGroup[];
  assetUnits: number;
  materialKinds: number;
  onClose: () => void;
}) {
  const [batch, setBatch] = useState<SuratJalanBatch | null>(null);
  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Suplier Masuk Hari Ini"
          className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-card bg-white shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">Suplier Masuk Hari Ini</h2>
              <p className="text-xs text-slate-500">
                {groups.length} suplier · {qtyLabel(assetUnits, materialKinds)}
              </p>
            </div>
            <button type="button" aria-label="Tutup" onClick={onClose} className="rounded-lg border p-2">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col gap-3 overflow-y-auto p-5 text-xs">
            {groups.length === 0 && <p className="text-center text-slate-500">Belum ada barang datang dari suplier hari ini.</p>}
            {groups.map((g) => (
              <section key={g.supplier} className="rounded-control border border-slate-200">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <Store className="h-4 w-4 shrink-0 text-emerald-700" />
                    <span className="truncate text-sm font-bold text-slate-900">{g.supplier}</span>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-bold text-slate-800">{qtyLabel(g.assetUnits, g.materialKinds)}</div>
                    <div className="text-slate-500">{formatRupiah(g.total)}</div>
                  </div>
                </div>
                <ul className="divide-y divide-slate-100">
                  {g.batches.map((b) => (
                    <li key={b.batch.batch_id}>
                      <button
                        type="button"
                        onClick={() => setBatch(b.batch)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-800">{b.names}</div>
                          <div className="text-slate-500">
                            {timeLabel(b.batch.created_at)} · {qtyLabel(b.assetUnits, b.materialKinds)} · {formatRupiah(b.total)}
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </div>
      {batch && <BatchDetailModal batch={batch} onClose={() => setBatch(null)} />}
    </>
  );
}
