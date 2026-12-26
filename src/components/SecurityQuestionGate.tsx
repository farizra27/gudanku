'use client';

import React, { useState } from 'react';
import { ShieldQuestion } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { saveSecurityQuestions, userNeedsSecurityQuestions } from '@/lib/inventoryEngine';
import { ApiError } from '@/lib/onlineAuth';
import { SecurityQuestionFields, type SecurityQuestionValue } from '@/components/SecurityQuestionFields';

/**
 * Notulen 5: bila toggle Security Question dari OWNER = ON, user yang belum mengisi
 * 2 pertanyaan keamanan wajib mengisinya terlebih dahulu (modal tidak bisa ditutup, kecuali
 * server sedang tidak bisa menyimpan: aplikasi harus tetap bisa dipakai di lapangan).
 */
export function SecurityQuestionGate() {
  const { snapshot, activeUser, reload, notify, onlineMode } = useAppData();
  const [value, setValue] = useState<SecurityQuestionValue>({ q1: '', a1: '', q2: '', a2: '' });
  const [busy, setBusy] = useState(false);
  const [serverDown, setServerDown] = useState(false);
  const [postponed, setPostponed] = useState(false);
  if (postponed || !snapshot || !activeUser || !userNeedsSecurityQuestions(snapshot, activeUser)) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Isi Pertanyaan Keamanan"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await saveSecurityQuestions(snapshot, value);
            notify('Pertanyaan keamanan tersimpan.', 'success');
            await reload();
          } catch (err) {
            if (err instanceof ApiError && (err.status === 0 || err.status >= 500)) setServerDown(true);
            notify(err instanceof Error ? err.message : 'Gagal menyimpan', 'error');
          } finally {
            setBusy(false);
          }
        }}
        className="flex max-h-[92vh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-card bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start gap-2.5">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-amber-100 text-amber-700">
            <ShieldQuestion className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Atur Pertanyaan Keamanan</h2>
            <p className="text-xs text-slate-600">
              Halo {activeUser.full_name}, sebelum memakai aplikasi isi 2 pertanyaan keamanan. Jawaban dipakai saat
              {onlineMode ? ' mengubah password.' : ' melihat atau mengubah password.'}
            </p>
            {onlineMode && (
              <p className="mt-1 text-xs text-slate-600">
                Jawaban disimpan teracak di server dan tidak bisa dibaca siapa pun, termasuk Admin. Bila dulu pernah
                mengisi, pakai jawaban baru.
              </p>
            )}
          </div>
        </div>
        <SecurityQuestionFields value={value} onChange={setValue} />
        <button
          type="submit"
          disabled={busy}
          className="min-h-[46px] rounded-control bg-primary px-4 text-sm font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
        >
          Simpan Pertanyaan Keamanan
        </button>
        {serverDown && (
          <button
            type="button"
            onClick={() => setPostponed(true)}
            className="min-h-[42px] rounded-control border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700"
          >
            Isi nanti
          </button>
        )}
      </form>
    </div>
  );
}
