'use client';

/**
 * Update 10 Des 2026 — pop-up Edit Nama Task di entri Opname Proyek.
 * Ketik nama baru atau cari dari Master Task. Jumlah opname tidak berubah.
 */
import React, { useMemo, useState } from 'react';
import { Pencil } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ModalShell } from '@/components/Notulen10Shared';
import { findTaskMasterByName, searchTaskMasters } from '@/lib/opnameUsage';
import { getOpnameManualMaster, getOpnameTaskBareName, renameOpnameTask } from '@/lib/opnameTaskRename';

const inputCls = 'min-h-[44px] w-full rounded-control border border-slate-300 px-3 text-sm';

export function EditOpnameTaskModal({ trxId, onClose }: { trxId: string; onClose: () => void }) {
  const { snapshot, reload, notify } = useAppData();
  const trx = snapshot?.material_transactions.find((t) => t.trx_id === trxId);
  const oldName = trx ? getOpnameTaskBareName(trx) : '';
  const [name, setName] = useState(oldName);
  const [focus, setFocus] = useState(false);
  const [alsoMaster, setAlsoMaster] = useState(false);
  const [busy, setBusy] = useState(false);

  const manualMaster = useMemo(() => (snapshot && trx ? getOpnameManualMaster(snapshot, trx) : null), [snapshot, trx]);
  if (!snapshot || !trx) return null;
  const isAuto = Boolean(trx.task_checklist_id);
  const trimmed = name.trim();
  const match = trimmed ? findTaskMasterByName(snapshot, trimmed) : undefined;
  const suggestions = focus && trimmed && !match ? searchTaskMasters(snapshot, trimmed) : [];
  const same = trimmed.toLowerCase() === oldName.trim().toLowerCase();
  const otherUses = manualMaster
    ? snapshot.material_transactions.filter((t) => t.task_master_id === manualMaster.task_master_id && t.trx_id !== trx.trx_id).length
    : 0;
  const canSave = trimmed.length >= 3 && !same && !busy;

  const hint = same
    ? 'Nama masih sama dengan yang lama.'
    : match && match.task_master_id !== manualMaster?.task_master_id
    ? `Sudah ada di Master Task: entri ini dipindah ke "${match.task_name}"${match.is_manual_opname_input ? ' (Input Manual)' : ''}.`
    : trimmed.length >= 3
    ? isAuto
      ? 'Hanya nama di entri opname ini yang berubah. Task di proyek tidak berubah.'
      : alsoMaster
      ? 'Nama task Input Manual di Master Task ikut diganti.'
      : 'Task baru: otomatis masuk Master Task (filter Input Manual).'
    : 'Ketik minimal 3 huruf, atau cari task di Master Task.';

  return (
    <ModalShell title="Edit Nama Task" icon={<Pencil className="h-4 w-4" />} onClose={onClose}>
      <p className="text-slate-600">
        Nama lama: <strong className="text-slate-900">{oldName || '-'}</strong>. Jumlah opname tidak berubah.
      </p>
      <div className="relative flex flex-col gap-1">
        <label htmlFor="opname-task-rename" className="font-semibold text-slate-700">
          Nama Task baru (ketik atau cari Master Task)
        </label>
        <input
          id="opname-task-rename"
          autoFocus
          value={name}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          onChange={(e) => {
            setName(e.target.value);
            setFocus(true);
          }}
          className={inputCls}
        />
        {suggestions.length > 0 && (
          <ul className="absolute left-0 right-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-control border border-slate-200 bg-white shadow-lg">
            {suggestions.map((t) => (
              <li key={t.task_master_id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setName(t.task_name);
                    setFocus(false);
                  }}
                  className="flex min-h-[42px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50"
                >
                  <span className="min-w-0 font-bold text-slate-900">{t.task_name}</span>
                  <span className="shrink-0 text-[0.625rem] font-semibold text-slate-500">
                    {t.is_manual_opname_input ? 'Input Manual' : 'Master Task'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <span className="text-[0.625rem] font-medium text-slate-500">{hint}</span>
      </div>
      {manualMaster && (
        <label className="flex items-start gap-2 rounded-control border border-slate-200 px-3 py-2.5">
          <input type="checkbox" checked={alsoMaster} onChange={(e) => setAlsoMaster(e.target.checked)} className="mt-0.5 h-4 w-4" />
          <span className="text-slate-700">
            <strong className="text-slate-900">Ganti juga di Master Task</strong>
            <br />
            Task Input Manual &quot;{manualMaster.task_name}&quot; ikut berganti
            {otherUses > 0 ? `, termasuk ${otherUses} riwayat opname lain yang memakai task ini.` : '.'}
          </span>
        </label>
      )}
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
              const res = await renameOpnameTask(snapshot, trx.trx_id, trimmed, { alsoMaster });
              await reload();
              notify(
                res.scope > 1 ? `Nama task diperbarui di ${res.scope} riwayat opname.` : 'Nama task opname diperbarui.',
                'success'
              );
              onClose();
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Gagal mengubah nama task', 'error');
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
