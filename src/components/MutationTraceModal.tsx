'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRight, MapPin, Package, Search, Wrench, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { formatShortDate, getBatchItemLines, getBatchRoute } from '@/lib/inventoryEngine';
import { describeUnitTrace, detailHref, getMaterialLocationSummary, statusBadgeClass } from '@/lib/notulen9Engine';
import type { SuratJalanBatch } from '@/types/database';

/**
 * Notulen 9: tombol Search di card Riwayat Mutasi.
 * - Batch banyak item → daftar seluruh ID barang, masing-masing bisa di-trace ke /detail-barang/[id].
 * - 1 unit → langsung menampilkan status & lokasi terkini unit tersebut (masih di lokasi, pindah, rusak,
 *   dibuang, hilang, atau Recycle Bin) + akses cepat ke detail.
 */
export function MutationTraceModal({ batch, onClose }: { batch: SuratJalanBatch | null; onClose: () => void }) {
  const { snapshot } = useAppData();
  if (!batch || !snapshot) return null;
  const route = getBatchRoute(snapshot, batch);
  const lines = getBatchItemLines(snapshot, batch);
  const unitRows = lines.flatMap((l) => l.unitIds.map((id) => ({ id, name: l.name, spec: l.spec })));
  const matRows = lines.filter((l) => l.kind === 'Material');
  const single = unitRows.length === 1 && matRows.length === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Trace ${batch.batch_id}`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-card bg-white shadow-lg"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-base font-bold text-slate-900">
              <Search className="h-4 w-4 text-primary-ink" /> {single ? 'Trace Unit Real-time' : 'Trace Barang per ID'}
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              {batch.batch_id} · {formatShortDate(batch.created_at)} · {route.from} → {route.to}
            </p>
          </div>
          <button type="button" aria-label="Tutup" onClick={onClose} className="rounded-lg border p-2">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-col gap-2 overflow-y-auto p-4">
          {unitRows.length === 0 && matRows.length === 0 && (
            <div className="rounded-control border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
              Rincian ID barang tidak tersedia untuk riwayat lama ini ({batch.items_summary || '-'}).
            </div>
          )}
          {unitRows.map((r) => {
            const t = describeUnitTrace(snapshot, r.id, route.to);
            return (
              <Link
                key={r.id}
                href={detailHref(r.id)}
                className={`flex items-center justify-between gap-3 rounded-control border p-3 hover:border-primary ${
                  single ? 'border-primary bg-primary-soft' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-slate-700">
                      <Wrench className="h-3 w-3" /> {r.id}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadgeClass(t.status)}`}>{t.status}</span>
                  </div>
                  <div className="mt-0.5 truncate text-sm font-bold text-slate-900">{r.name}</div>
                  <div className="flex items-center gap-1 text-xs text-slate-600">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">{t.location}</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {t.unit?.is_archived
                      ? 'Sudah di-Super Delete (Recycle Bin).'
                      : t.stillAtDestination
                      ? `Masih di lokasi tujuan (${route.to}).`
                      : `Sudah tidak di ${route.to}.`}
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-slate-500" />
              </Link>
            );
          })}
          {matRows.map((l) => {
            const mat = snapshot.materials.find((m) => m.material_id === l.code);
            const locs = mat ? getMaterialLocationSummary(snapshot, mat) : [];
            return (
              <Link
                key={l.key}
                href={detailHref(l.code)}
                className="flex items-center justify-between gap-3 rounded-control border border-slate-200 bg-white p-3 hover:border-primary"
              >
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-slate-700">
                    <Package className="h-3 w-3" /> {l.code}
                  </span>
                  <div className="mt-0.5 truncate text-sm font-bold text-slate-900">{l.name}</div>
                  <div className="text-xs text-slate-600">Dikirim: {l.qtyLabel}</div>
                  <div className="truncate text-xs text-slate-500">
                    Stok sekarang: {locs.length > 0 ? locs.map((x) => `${x.location} (${x.qty})`).join(', ') : 'habis'}
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-slate-500" />
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
