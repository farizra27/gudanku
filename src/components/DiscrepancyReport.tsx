'use client';

import React, { useState } from 'react';
import { AlertOctagon, CheckCircle2 } from 'lucide-react';
import { describeDiscrepancyItem, getOpenDiscrepancies, resolveDiscrepancy } from '@/lib/crosscheckEngine';
import { formatShortDate, getBatchRoute } from '@/lib/inventoryEngine';
import type { AppDatabaseSnapshot, UserRecord } from '@/types/database';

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
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const isOwner = activeUser.role === 'OWNER';
  const open = getOpenDiscrepancies(snapshot);
  const list = showResolved ? snapshot.unloading_discrepancies : open;

  return (
    <section className="rounded-2xl border border-red-200 bg-white p-4 shadow-sm">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 text-base font-extrabold text-slate-900">
          <AlertOctagon className="h-5 w-5 text-red-600" /> Laporan Selisih Bongkar Muat
          <span className={`rounded-full px-2 py-0.5 text-[0.6875rem] font-extrabold ${open.length ? 'bg-red-600 text-white' : 'bg-slate-200 text-slate-600'}`}>
            {open.length}
          </span>
        </h2>
        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
          Tampilkan yang sudah ditindaklanjuti
        </label>
      </div>
      {list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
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
                className={`rounded-xl border p-3 text-xs ${d.is_resolved_by_owner ? 'border-slate-200 bg-slate-50' : 'border-red-100 bg-red-50/50'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[0.625rem] font-extrabold ${
                          d.discrepancy_type === 'KURANG_KIRIM' ? 'bg-amber-200 text-amber-950' : 'bg-red-200 text-red-900'
                        }`}
                      >
                        {d.discrepancy_type === 'KURANG_KIRIM' ? 'Kurang Kirim' : 'Rusak Saat Bongkar'}
                      </span>
                      <span className="font-mono text-[0.6875rem] text-slate-500">{d.mutation_id}</span>
                      {po && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[0.625rem] font-bold">PO {po.po_number}</span>}
                      {d.is_resolved_by_owner && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[0.625rem] font-bold text-emerald-800">Selesai</span>
                      )}
                    </div>
                    <div className="mt-0.5 text-sm font-extrabold text-slate-900">{describeDiscrepancyItem(snapshot, d)}</div>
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
                  {d.photo_url && <img src={d.photo_url} alt="Foto bongkar muat" className="h-14 w-20 rounded-lg object-cover" />}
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
                          className="min-h-[38px] flex-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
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
                          className="min-h-[38px] rounded-xl bg-emerald-600 px-3 text-xs font-extrabold text-white"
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
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-800"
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
    </section>
  );
}
