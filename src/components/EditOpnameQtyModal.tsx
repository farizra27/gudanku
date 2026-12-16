'use client';

/**
 * Update 16 Des 2026 — pop-up Edit Jumlah opname (Stok Setelah Opname).
 * Wajib alasan + TTD Owner/Admin. Selisih & stok ikut dihitung ulang.
 */
import React, { useState } from 'react';
import { Calculator } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ModalShell } from '@/components/Notulen10Shared';
import { SignatureModalField } from '@/components/SignatureModalField';
import { NumberInput } from '@/components/ui/number-input';
import { formatPcsBreakdown, getBaseUnitLabel } from '@/lib/inventoryEngine';
import { getOpnameBeforeAfter } from '@/lib/notulen9Engine';
import { editOpnameQty, getOpnameEditApprovers, getOpnameQtyEditBlockReason } from '@/lib/opnameQtyEdit';
import { isOwnerLike, roleLabel } from '@/lib/roles';

const inputCls = 'min-h-[44px] w-full rounded-control border border-slate-300 px-3 text-sm';

export function EditOpnameQtyModal({ trxId, onClose }: { trxId: string; onClose: () => void }) {
  const { snapshot, activeUser, reload, notify } = useAppData();
  const trx = snapshot?.material_transactions.find((t) => t.trx_id === trxId);
  const ba = trx ? getOpnameBeforeAfter(trx) : null;
  const approvers = snapshot ? getOpnameEditApprovers(snapshot) : [];
  const [value, setValue] = useState<string>(ba ? String(ba.after) : '');
  const [reason, setReason] = useState('');
  const [approverId, setApproverId] = useState<string>(
    activeUser && isOwnerLike(activeUser.role) ? activeUser.user_id : approvers.length === 1 ? approvers[0].user_id : ''
  );
  const [signature, setSignature] = useState('');
  const [busy, setBusy] = useState(false);

  if (!snapshot || !trx || !ba) return null;
  const mat = snapshot.materials.find((m) => m.material_id === trx.material_id);
  if (!mat) return null;

  const next = value === '' ? NaN : Number(value);
  const block = getOpnameQtyEditBlockReason(trx, ba.before, ba.after, next);
  const newDiff = Number.isFinite(next) ? next - ba.before : null;
  const canSave = !block && reason.trim().length >= 3 && Boolean(approverId) && Boolean(signature) && !busy;
  const unit = getBaseUnitLabel(mat);

  return (
    <ModalShell title="Edit Jumlah Opname" icon={<Calculator className="h-4 w-4" />} onClose={onClose}>
      <p className="text-slate-600">
        <strong className="text-slate-900">{mat.material_name}</strong>. Perubahan wajib disetujui dengan tanda tangan Owner atau Admin.
      </p>
      <div className="flex flex-col overflow-hidden rounded-control border border-slate-200 text-sm">
        <div className="flex items-baseline justify-between gap-3 px-3 py-2">
          <span className="text-slate-600">Stok Sebelum</span>
          <strong className="text-right text-slate-900">{formatPcsBreakdown(mat, ba.before)}</strong>
        </div>
        <div className="flex items-baseline justify-between gap-3 border-t border-slate-200 px-3 py-2">
          <span className="text-slate-600">Stok Setelah (lama)</span>
          <strong className="text-right text-slate-900">{formatPcsBreakdown(mat, ba.after)}</strong>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="opname-qty-edit" className="font-semibold text-slate-700">
          Stok Setelah Opname yang benar ({unit})
        </label>
        <NumberInput id="opname-qty-edit" autoFocus decimals={2} value={value} onChange={(e) => setValue(e.target.value)} className={inputCls} />
        <span
          className={`text-[0.625rem] font-medium ${
            block && value !== '' && Math.abs(next - ba.after) > 1e-9 ? 'text-red-700 dark:text-red-300' : 'text-slate-500'
          }`}
        >
          {block && value !== ''
            ? block
            : newDiff !== null
            ? `Selisih baru: ${newDiff < 0 ? '-' : newDiff > 0 ? '+' : ''}${formatPcsBreakdown(mat, Math.abs(newDiff))} (sebelumnya ${
                ba.after - ba.before < 0 ? '-' : ba.after - ba.before > 0 ? '+' : ''
              }${formatPcsBreakdown(mat, Math.abs(ba.after - ba.before))}).`
            : 'Isi jumlah fisik yang benar.'}
        </span>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="opname-qty-reason" className="font-semibold text-slate-700">
          Alasan edit
        </label>
        <input
          id="opname-qty-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Contoh: salah ketik jumlah"
          className={inputCls}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="opname-qty-approver" className="font-semibold text-slate-700">
          Disetujui oleh (Owner / Admin)
        </label>
        <select id="opname-qty-approver" value={approverId} onChange={(e) => setApproverId(e.target.value)} className={inputCls}>
          <option value="">Pilih penyetuju</option>
          {approvers.map((u) => (
            <option key={u.user_id} value={u.user_id}>
              {u.full_name} ({roleLabel(u.role)})
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <span className="font-semibold text-slate-700">TTD Owner / Admin</span>
        <SignatureModalField onChange={setSignature} label="TTD Penyetuju" />
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="min-h-[42px] rounded-control border border-slate-300 px-4 text-sm font-bold">
          Batal
        </button>
        <button
          type="button"
          disabled={!canSave}
          onClick={async () => {
            setBusy(true);
            try {
              await editOpnameQty(snapshot, trx.trx_id, { nextAfter: next, reason, approverId, signature });
              await reload();
              notify('Jumlah opname diperbarui.', 'success');
              onClose();
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Gagal mengubah jumlah opname', 'error');
            } finally {
              setBusy(false);
            }
          }}
          className="min-h-[42px] rounded-control bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-50"
        >
          Simpan
        </button>
      </div>
    </ModalShell>
  );
}
