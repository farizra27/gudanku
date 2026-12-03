'use client';

import { isOwnerLike } from '@/lib/roles';
import React, { useState } from 'react';
import { AlertOctagon, CheckCircle2 } from 'lucide-react';
import { describeDiscrepancyItem, getOpenDiscrepancies, resolveDiscrepancy } from '@/lib/crosscheckEngine';
import { formatShortDate, getBatchRoute } from '@/lib/inventoryEngine';
import type { AppDatabaseSnapshot, UserRecord } from '@/types/database';
import { PhotoLightbox } from '@/components/PhotoLightbox';

type Notify = (message: string, kind?: 'success' | 'error' | 'info') => void;

/** Notulen 6 — Laporan Selisih Bongkar Muat (Unloading_Discrepancies). Tindak lanjut hanya OWNER. */
export function DiscrepancyReport({
  snapshot,
  activeUser,
  notify,
  onDone,
}: {
  snapshot: AppDatabaseSnapshot;
  activeUser: UserRecord;
  notify: Notify;
  onDone: () => Promise<void> | void;
}) {
  const [showResolved, setShowResolved] = useState(false);
  const [viewer, setViewer] = useState<{ src: string; id: string } | null>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const isOwner = isOwnerLike(activeUser.role);
  const open = getOpenDiscrepancies(snapshot);
  const list = showResolved ? snapshot.unloading_discrepancies : open;

  return (
    <section className="rounded-card border border-red-200 bg-white p-4 shadow-sm">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 text-base font-bold text-slate-900">
          <AlertOctagon className="h-5 w-5 text-red-600" /> Laporan Selisih Bongkar Muat
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${open.length ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
            {open.length}
          </span>
        </h2>
        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
          Tampilkan yang sudah ditindaklanjuti
        </label>
      </div>
      {list.length === 0 ? (
        <div className="rounded-control border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
          Tidak ada selisih bongkar muat{showResolved ? '' : ' yang perlu ditindaklanjuti'}.
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {list.map((d) => {
            const batch = snapshot.surat_jalan_batches.find((b) => b.batch_id === d.mutation_id);
            const route = batch ? getBatchRoute(snapshot, batch) : null;
            const po = d.po_id ? snapshot.proc_purchase_orders.find((p) => p.po_id === d.po_id) : null;
            return (
              <div
                key={d.discrepancy_id}
                className={`rounded-control border p-3 text-xs ${d.is_resolved_by_owner ? 'border-slate-200 bg-slate-50' : 'border-red-100 bg-red-50/50'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          d.discrepancy_type === 'KURANG_KIRIM' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {d.discrepancy_type === 'KURANG_KIRIM' ? 'Kurang Kirim' : 'Rusak Saat Bongkar'}
                      </span>
                      <span className="font-mono text-[0.6875rem] text-slate-500">{d.mutation_id}</span>
                      {po && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[0.625rem] font-bold">PO {po.po_number}</span>}
                      {d.is_resolved_by_owner && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Selesai</span>
                      )}
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900">{describeDiscrepancyItem(snapshot, d)}</div>
                    <div className="text-slate-600">
                      Dikirim {d.qty_expected} · Diterima sehat {d.qty_actual_good} · Selisih <strong>{d.qty_variance}</strong>
                      {route ? ` · ${route.from} → ${route.to}` : ''} · {formatShortDate(d.created_at)}
                    </div>
                    {batch && (
                      <div className="text-slate-500">
                        Sopir/Pembawa: {batch.received_by || '-'} · PIC cek: {batch.crosscheck_pic_name || '-'}
                      </div>
                    )}
                    {d.notes && <div className="text-slate-500">{d.notes}</div>}
                    {d.resolved_note && <div className="text-emerald-700">Tindak lanjut: {d.resolved_note}</div>}
                  </div>
                  {d.photo_url && (
                    <button
                      type="button"
                      onClick={() => setViewer({ src: d.photo_url!, id: d.discrepancy_id })}
                      aria-label="Buka foto bongkar muat"
                      className="shrink-0 overflow-hidden rounded-lg border"
                    >
                      <img src={d.photo_url} alt="Foto bongkar muat" className="h-14 w-20 object-cover" />
                    </button>
                  )}
                </div>
                {isOwner && !d.is_resolved_by_owner && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {noteFor === d.discrepancy_id ? (
                      <>
                        <input
                          type="text"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="Mis. sudah klaim ke supplier / potong ongkos sopir"
                          className="min-h-[38px] flex-1 rounded-control border border-slate-300 bg-white px-2.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await resolveDiscrepancy(snapshot, d.discrepancy_id, note);
                              setNoteFor(null);
                              setNote('');
                              notify('Selisih ditandai sudah ditindaklanjuti.', 'success');
                              await onDone();
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'Gagal menyimpan', 'error');
                            }
                          }}
                          className="min-h-[38px] rounded-control bg-emerald-600 px-3 text-xs font-bold text-white"
                        >
                          Simpan
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setNoteFor(d.discrepancy_id);
                          setNote('');
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-control border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-800"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Tandai Sudah Ditindaklanjuti
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {/* Notulen 8.1: foto bukti cross-check = media non-produk (Download + retensi 24 jam) */}
      <PhotoLightbox
        src={viewer?.src || null}
        title="Foto bongkar muat"
        media={viewer ? { category: 'BUKTI_CROSSCHECK', table: 'unloading_discrepancies', recordId: viewer.id, column: 'photo_url' } : null}
        onClose={() => setViewer(null)}
      />
    </section>
  );
}
