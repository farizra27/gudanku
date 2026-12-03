'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Edit3, MapPin, Package, RotateCcw, Wrench, X } from 'lucide-react';
import { EditPositionModal, RouteInputCard } from '@/components/Notulen11Shared';
import { getBatchLinePosition, type BatchLineRef } from '@/lib/notulen11Engine';
import { detailHref } from '@/lib/notulen9Engine';
import { useAppData } from '@/context/AppDataContext';
import {
  formatShortDate,
  getBatchDirection,
  getBatchItemLines,
  getBatchRoute,
} from '@/lib/inventoryEngine';
import type { SuratJalanBatch } from '@/types/database';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import type { MediaRef } from '@/lib/mediaRetention';

/**
 * Modal Detail Riwayat / Surat Jalan (Notulen 4 B.2):
 * - tanpa footnote/catatan
 * - header nominal besar sejajar highlight "Tujuan Proyek"
 * - rincian barang berbentuk list terstruktur tepat di bawah header
 * Dipakai di /mutasi-barang (Riwayat) dan Dashboard (Card "Barang Terakhir Keluar"). Notulen 5: menampilkan Asal → Tujuan.
 */
export function BatchDetailModal({ batch, onClose }: { batch: SuratJalanBatch | null; onClose: () => void }) {
  const { snapshot, activeUser } = useAppData();
  const [viewer, setViewer] = useState<{ src: string; title: string; media: MediaRef } | null>(null);
  const [posLine, setPosLine] = useState<{ ref: BatchLineRef; name: string } | null>(null);
  if (!batch || !snapshot) return null;
  const canEditPosition = Boolean(activeUser && ['OWNER', 'ADMIN', 'ADMIN_GUDANG', 'MANDOR'].includes(activeUser.role));
  // Notulen 8.1: foto bukti batch = media non-produk (Masuk Suplier = Nota Pembelian, lainnya = Bukti Mutasi)
  const evidenceRef: MediaRef = {
    category: batch.batch_type === 'MASUK_SUPPLIER' ? 'NOTA_PEMBELIAN' : 'BUKTI_MUTASI',
    table: 'surat_jalan_batches',
    recordId: batch.batch_id,
    column: 'evidence_photo_url',
  };
  const crosscheckRef: MediaRef = {
    category: 'BUKTI_CROSSCHECK',
    table: 'surat_jalan_batches',
    recordId: batch.batch_id,
    column: 'crosscheck_photo_url',
  };

  const dir = getBatchDirection(batch);
  const lines = getBatchItemLines(snapshot, batch);
  const assetUnits = lines.filter((l) => l.kind === 'Aset').reduce((s, l) => s + l.qtyNumber, 0);
  const matLines = lines.filter((l) => l.kind === 'Material').length;
  const route = getBatchRoute(snapshot, batch);
  const destination = route.to;
  const destLabel = route.from;
  const nominal =
    lines.length > 0
      ? [assetUnits > 0 ? `${assetUnits} Unit` : null, matLines > 0 ? `${matLines} Material` : null]
          .filter(Boolean)
          .join(' + ')
      : `${batch.total_units_moved} Unit`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detail ${batch.batch_id}`}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-card bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                  dir === 'MASUK'
                    ? 'bg-emerald-50 text-emerald-700'
                    : dir === 'REFUND'
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-blue-50 text-blue-700'
                }`}
              >
                {dir === 'MASUK' ? (
                  <ArrowDownLeft className="h-3 w-3" />
                ) : dir === 'REFUND' ? (
                  <RotateCcw className="h-3 w-3" />
                ) : (
                  <ArrowUpRight className="h-3 w-3" />
                )}
                {dir === 'MASUK' ? 'Barang Masuk' : dir === 'REFUND' ? 'Refund / Sisa' : 'Barang Keluar'}
              </span>
              <span className="truncate font-mono text-xs font-bold text-slate-600">{batch.batch_id}</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{formatShortDate(batch.created_at)}</p>
          </div>
          <button type="button" aria-label="Tutup detail" onClick={onClose} className="rounded-lg border p-2">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto p-5 text-xs">
          {/* Header nominal besar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-slate-50 p-3">
            <span className="text-2xl font-bold tracking-tight text-slate-900">{nominal}</span>
          </div>
          {/* Notulen 11: Route Input Card (Origin → Destination) + Pin Lokasi rute Google Maps */}
          <RouteInputCard snapshot={snapshot} from={destLabel} to={destination} />

          {/* Rincian barang (list terstruktur) */}
          <ul className="flex flex-col divide-y divide-slate-100 rounded-control border border-slate-200">
            {lines.length === 0 ? (
              <li className="p-3 font-semibold text-slate-700">{batch.items_summary || '-'}</li>
            ) : (
              lines.map((l) => (
                <li key={l.key} className="flex flex-col gap-0.5 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 font-mono text-[0.6875rem] font-bold text-slate-500">
                        {l.kind === 'Aset' ? <Wrench className="h-3 w-3" /> : <Package className="h-3 w-3" />}
                        {l.code}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{l.name}</div>
                      <div className="text-slate-500">{l.spec}</div>
                    </div>
                    <span className="shrink-0 text-right text-sm font-bold text-slate-900">{l.qtyLabel}</span>
                  </div>
                  {/* Notulen 11: Posisi Akurat di lokasi tujuan per item */}
                  {(() => {
                    const ref = { kind: l.kind, code: l.code, unitIds: l.unitIds };
                    const pos = getBatchLinePosition(snapshot, batch, ref);
                    return (
                      <div className="mt-1 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1">
                        <span className="inline-flex min-w-0 items-center gap-1 text-[0.6875rem] text-slate-600">
                          <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="truncate">Posisi Akurat: {pos || <em className="not-italic text-slate-400">belum diisi</em>}</span>
                        </span>
                        {canEditPosition && (
                          <button
                            type="button"
                            onClick={() => setPosLine({ ref, name: l.name })}
                            className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-control border border-slate-300 bg-transparent px-2 text-[0.6875rem] font-bold text-slate-700"
                          >
                            <Edit3 className="h-3 w-3" /> Edit Posisi Akurat
                          </button>
                        )}
                      </div>
                    );
                  })()}
                  {l.unitIds.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {l.unitIds.map((u) => (
                        <Link
                          key={u}
                          href={detailHref(u)}
                          className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.625rem] font-bold text-slate-700 underline-offset-2 hover:underline"
                        >
                          {u} <ChevronRight className="h-3 w-3" />
                        </Link>
                      ))}
                    </div>
                  )}
                  {l.detail && <div className="mt-0.5 text-[0.6875rem] text-slate-500">{l.detail}</div>}
                </li>
              ))
            )}
          </ul>

          <div className="grid grid-cols-2 gap-2 rounded-control border p-3">
            <div>
              <span className="block text-[0.625rem] font-bold uppercase text-slate-400">
                {dir === 'MASUK' ? 'Sumber' : 'Dihitung Oleh'}
              </span>
              <span className="font-semibold">{batch.handed_by}</span>
            </div>
            <div>
              <span className="block text-[0.625rem] font-bold uppercase text-slate-400">
                {dir === 'MASUK' ? 'Penerima' : 'Pembawa Barang'}
              </span>
              <span className="font-semibold">{batch.received_by}</span>
            </div>
          </div>

          {(batch.evidence_photo_url || batch.signature_url || batch.crosscheck_photo_url) && (
            <div className="flex flex-wrap gap-3">
              {batch.evidence_photo_url && (
                <button
                  type="button"
                  onClick={() =>
                    setViewer({
                      src: batch.evidence_photo_url!,
                      title: batch.batch_type === 'MASUK_SUPPLIER' ? `Nota ${batch.batch_id}` : `Bukti ${batch.batch_id}`,
                      media: evidenceRef,
                    })
                  }
                  aria-label="Buka foto bukti layar penuh"
                  className="overflow-hidden rounded-control border"
                >
                  <img src={batch.evidence_photo_url} alt="Bukti foto" className="h-28 object-cover" />
                </button>
              )}
              {batch.crosscheck_photo_url && (
                <button
                  type="button"
                  onClick={() =>
                    setViewer({ src: batch.crosscheck_photo_url!, title: `Cross-Check ${batch.batch_id}`, media: crosscheckRef })
                  }
                  aria-label="Buka foto cross-check layar penuh"
                  className="overflow-hidden rounded-control border"
                >
                  <img src={batch.crosscheck_photo_url} alt="Foto cross-check bongkar muat" className="h-28 object-cover" />
                </button>
              )}
              {batch.signature_url && (
                <img
                  src={batch.signature_url}
                  alt="Tanda tangan digital"
                  className="h-28 rounded-control border bg-[#fff] object-contain"
                />
              )}
            </div>
          )}
        </div>
      </div>
      <PhotoLightbox src={viewer?.src || null} title={viewer?.title} media={viewer?.media} onClose={() => setViewer(null)} />
      {posLine && (
        <div onClick={(e) => e.stopPropagation()}>
          <EditPositionModal batch={batch} line={posLine.ref} lineName={posLine.name} onClose={() => setPosLine(null)} />
        </div>
      )}
    </div>
  );
}
