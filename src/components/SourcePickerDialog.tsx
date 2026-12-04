'use client';

import React, { useMemo, useState } from 'react';
import { Building2, Truck, Warehouse, X } from 'lucide-react';
import type { AppDatabaseSnapshot, ProjectRecord } from '@/types/database';
import { getProjectShortfallItemsWithSuggestion } from '@/lib/qtySuggestion';
import { getSourceOptionsForItems, type SourceOption } from '@/lib/inventoryEngine';

/**
 * Notulen 5: konfirmasi "Ambil dari Gudang / Proyek mana?" sebelum keranjang Kirim Barang
 * diisi otomatis dengan kebutuhan Urgent sebuah proyek.
 */
export function SourcePickerDialog({
  snapshot,
  project,
  onClose,
  onConfirm,
}: {
  snapshot: AppDatabaseSnapshot;
  project: ProjectRecord;
  onClose: () => void;
  onConfirm: (source: SourceOption) => void;
}) {
  // Update 4 Des 2026: jumlah kekurangan mengikuti saran dari data opname / proyek mirip
  const items = useMemo(() => getProjectShortfallItemsWithSuggestion(snapshot, project), [snapshot, project]);
  const options = useMemo(
    () => getSourceOptionsForItems(snapshot, items, project.project_name),
    [snapshot, items, project.project_name]
  );
  const [picked, setPicked] = useState<string>(options[0]?.location || '');
  const chosen = options.find((o) => o.location === picked) || null;

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pilih asal barang"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col gap-3 overflow-hidden rounded-card bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Kirim Barang ke {project.project_name}</h2>
            <p className="text-xs text-slate-500">
              Barang akan diambil dari Gudang atau Proyek mana? {items.length} barang Urgent
            </p>
          </div>
          <button type="button" aria-label="Tutup" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        {items.length === 0 ? (
          <div className="rounded-control border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">
            Tidak ada kebutuhan Urgent untuk proyek ini. Keranjang akan dibuka kosong.
          </div>
        ) : (
          <div className="flex flex-col gap-2 overflow-y-auto pr-1">
            {options.map((o) => {
              const active = o.location === picked;
              return (
                <button
                  key={o.location}
                  type="button"
                  onClick={() => setPicked(o.location)}
                  className={`flex items-start gap-3 rounded-control border p-3 text-left transition ${
                    active ? 'border-primary bg-primary-soft' : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${
                      o.kind === 'GUDANG' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                    }`}
                  >
                    {o.kind === 'GUDANG' ? <Warehouse className="h-4.5 w-4.5" /> : <Building2 className="h-4.5 w-4.5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-slate-900">{o.location}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {o.kind === 'GUDANG' ? 'Gudang' : 'Proyek'}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          o.coveredItems === o.totalItems ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        Cukup {o.coveredItems}/{o.totalItems} barang
                      </span>
                    </div>
                    <div className="mt-0.5 text-[0.6875rem] text-slate-500">{o.detail}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-[42px] rounded-control border border-slate-300 px-4 text-xs font-bold text-slate-700">
            Batal
          </button>
          <button
            type="button"
            disabled={items.length > 0 && !chosen}
            onClick={() =>
              onConfirm(
                chosen || {
                  location: options[0]?.location || '',
                  kind: 'GUDANG',
                  project_id: null,
                  coveredItems: 0,
                  totalItems: 0,
                  detail: '',
                }
              )
            }
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-control bg-primary px-4 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50"
          >
            <Truck className="h-4 w-4" /> Isi Keranjang dari {chosen?.location || '...'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** URL keranjang Kirim Barang (auto-fill) dari sumber terpilih. */
export function buildAutofillUrl(project: ProjectRecord, source: SourceOption): string {
  const mode = source.kind === 'PROYEK' ? 'inter' : 'outbound';
  const q = new URLSearchParams({
    tab: 'transfer',
    mode,
    project: project.project_id,
    autofill: '1',
    origin: source.location,
    t: String(Date.now()),
  });
  return `/mutasi-barang?${q.toString()}`;
}
