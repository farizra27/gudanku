'use client';

/** Update 3 Des 2026: card sorotan di atas data riwayat (Opname / Suplier / Sopir / Status). */
import React, { useState } from 'react';
import { Calculator, Pencil, PenLine, SlidersHorizontal, Store, Truck, RefreshCw } from 'lucide-react';
import type { OpnameEntryInfo, TimelineHighlight } from '@/lib/notulen9Engine';
import { useAppData } from '@/context/AppDataContext';
import { isOwnerLike } from '@/lib/roles';
import { EditOpnameTaskModal } from '@/components/EditOpnameTaskModal';
import { EditOpnameQtyModal } from '@/components/EditOpnameQtyModal';
import { canOpenOpnameQtyEdit } from '@/lib/opnameQtyEdit';

const KIND_STYLE: Record<TimelineHighlight['kind'], { label: string; box: string; icon: React.ReactNode }> = {
  OPNAME: {
    label: 'Opname',
    box: 'border-violet-200 bg-violet-50 dark:border-violet-500/40 dark:bg-violet-500/10',
    icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
  },
  SUPPLIER: {
    label: 'Barang Masuk',
    box: 'border-emerald-200 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-500/10',
    icon: <Store className="h-3.5 w-3.5" />,
  },
  CARRIER: {
    label: 'Pengiriman',
    box: 'border-sky-200 bg-sky-50 dark:border-sky-500/40 dark:bg-sky-500/10',
    icon: <Truck className="h-3.5 w-3.5" />,
  },
  STATUS: {
    label: 'Perubahan Status',
    box: 'border-amber-200 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10',
    icon: <RefreshCw className="h-3.5 w-3.5" />,
  },
};

export function TimelineHighlightCard({ highlight }: { highlight: TimelineHighlight }) {
  const st = KIND_STYLE[highlight.kind];
  return (
    <div className={`flex flex-col gap-1 rounded-control border px-3 py-2 ${st.box}`}>
      <span className="inline-flex items-center gap-1 text-[0.625rem] font-bold uppercase tracking-wide text-slate-600">
        {st.icon} {st.label}
      </span>
      {highlight.rows.map((r) => (
        <div key={r.label} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
          <span className="font-semibold text-slate-600">{r.label}</span>
          <strong
            className={`min-w-0 break-words text-right text-sm ${
              r.tone === 'down' ? 'text-red-700 dark:text-red-300' : r.tone === 'up' ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-900'
            }`}
          >
            {r.value}
          </strong>
        </div>
      ))}
    </div>
  );
}

/**
 * Update 3 Des 2026 18:30: isi entri opname (Riwayat Opname & timeline Detail Barang Material).
 * Update 3 Des 2026 22:44: info barang dalam kotak bergaris abu tipis (gaya card Stok Gudang/Proyek), nama task tebal,
 * "Input Manual" font footnote + ikon pensil, Fase = chip berwarna. Card Mutasi & SISA STOK: hanya SISA STOK yang
 * diberi latar, dipisah garis seperti card Stok Gudang/Proyek.
 */
export function OpnameEntryDetail({ info }: { info: OpnameEntryInfo }) {
  const manual = info.phase === 'Input Manual';
  const { activeUser } = useAppData();
  const [editing, setEditing] = useState(false);
  // Update 10 Des 2026: Edit Nama Task (ADMIN & OWNER) — hanya opname proyek, jumlah tidak berubah
  const canRename = Boolean(info.canRenameTask && info.trxId && isOwnerLike(activeUser?.role));
  // Update 16 Des 2026: Edit Jumlah (Staff Gudang/Owner/Admin, TTD Owner/Admin) — hanya opname terakhir di lokasi itu
  const [editingQty, setEditingQty] = useState(false);
  const canEditQty = Boolean(info.canEditQty && info.trxId && canOpenOpnameQtyEdit(activeUser?.role));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col items-start gap-1 rounded-control border border-slate-200 px-3 py-2.5 text-sm text-slate-700">
        <div className="flex w-full items-center justify-between gap-2">
          {manual ? (
            <span className="inline-flex items-center gap-1 text-[0.6875rem] text-slate-500">
              <PenLine className="h-3 w-3 shrink-0" /> Input Manual
            </span>
          ) : (
            <span className="inline-flex min-w-0 max-w-full items-center rounded-full bg-primary/10 px-2 py-0.5 text-[0.6875rem] font-bold text-primary-ink">
              <span className="truncate">{info.phase}</span>
            </span>
          )}
        </div>
        {info.task && <strong className="text-slate-900">{info.task}</strong>}
        {info.usageNote && <p className="text-xs text-slate-600 sm:text-sm">{info.usageNote}</p>}
        {info.renamedNote && <p className="text-[0.6875rem] italic text-slate-500">{info.renamedNote}</p>}
        {info.qtyEdits?.map((e, i) => (
          <div key={i} className="flex w-full items-start gap-2 border-t border-slate-200 pt-1.5">
            <div className="min-w-0 flex-1 text-[0.6875rem] text-slate-500">
              <p className="italic">{e.text}</p>
              <p>Alasan: {e.reason}</p>
            </div>
            {e.signature && (
              <img
                src={e.signature}
                alt={`TTD ${e.approver}`}
                title={`TTD ${e.approver}`}
                className="h-10 w-20 shrink-0 rounded border border-slate-200 bg-[#fff] object-contain"
              />
            )}
          </div>
        ))}
        {(canRename || canEditQty) && (
          <div className="mt-1 flex w-full flex-wrap gap-1.5">
            {canEditQty && (
              <button
                type="button"
                onClick={() => setEditingQty(true)}
                className="inline-flex min-h-[36px] min-w-[8.5rem] flex-1 items-center justify-center gap-1 rounded-control border border-slate-300 px-2 text-[0.6875rem] font-bold text-slate-700 hover:bg-slate-50 sm:flex-none"
              >
                <Calculator className="h-3 w-3" /> Edit Jumlah
              </button>
            )}
            {canRename && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex min-h-[36px] min-w-[8.5rem] flex-1 items-center justify-center gap-1 rounded-control border border-slate-300 px-2 text-[0.6875rem] font-bold text-slate-700 hover:bg-slate-50 sm:flex-none"
              >
                <Pencil className="h-3 w-3" /> Edit Nama Task
              </button>
            )}
          </div>
        )}
      </div>
      {editing && info.trxId && <EditOpnameTaskModal trxId={info.trxId} onClose={() => setEditing(false)} />}
      {editingQty && info.trxId && <EditOpnameQtyModal trxId={info.trxId} onClose={() => setEditingQty(false)} />}
      {(info.mutation || info.remain) && (
        <div className="flex flex-col overflow-hidden rounded-control border border-slate-200 text-sm">
          {info.mutation && (
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2">
              <span className="text-slate-600">Mutasi</span>
              <span className="min-w-0 break-words text-right text-slate-900">{info.mutation}</span>
            </div>
          )}
          {info.remain && (
            <div className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 bg-slate-50 px-3 py-2 ${info.mutation ? 'border-t border-slate-200' : ''}`}>
              <span className="font-bold text-slate-700">SISA STOK</span>
              <strong className="min-w-0 break-words text-right text-slate-900">{info.remain}</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
