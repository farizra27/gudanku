'use client';

/** Co-Pilot Checklist per tab fase: task & kebutuhan standar yang "Belum Dianggarkan" + 1-klik masuk RAB. */
import React, { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardList, Plus } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { addWorkItem } from '@/lib/rab/rabStore';
import { getCopilotChecklist } from '@/lib/rab/gudangkuRead';
import type { RabHeader, RabWorkItem } from '@/types/rab';

const SOURCE_LABEL = { TASK: 'Task standar', CHECKLIST_PROYEK: 'Task proyek', KEBUTUHAN: 'Kebutuhan' };

export function CopilotPanel({ header, phaseId, phaseItems, readOnly }: { header: RabHeader; phaseId: string; phaseItems: RabWorkItem[]; readOnly: boolean }) {
  const { snapshot, activeUser } = useAppData();
  const { run } = useRabData();
  const [showDone, setShowDone] = useState(false);
  const list = useMemo(() => (snapshot ? getCopilotChecklist(snapshot, header.project_id, phaseId, phaseItems) : []), [snapshot, header.project_id, phaseId, phaseItems]);
  const pending = list.filter((x) => !x.budgeted);
  const shown = showDone ? list : pending;
  if (list.length === 0) return null;
  return (
    <aside className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <ClipboardList className="h-4 w-4" /> Co-Pilot Checklist
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${pending.length ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
            {pending.length ? `${pending.length} belum dianggarkan` : 'Semua sudah'}
          </span>
        </div>
        <button type="button" className="text-xs font-semibold text-slate-600 underline" onClick={() => setShowDone((v) => !v)}>
          {showDone ? 'Sembunyikan yang sudah' : `Tampilkan semua (${list.length})`}
        </button>
      </div>
      <ul className="flex flex-col divide-y divide-slate-100">
        {shown.map((x) => (
          <li key={x.key} className="flex items-center justify-between gap-2 py-1.5">
            <div className="min-w-0">
              <div className="truncate text-sm text-slate-900">{x.label}</div>
              <div className="text-xs text-slate-500">{SOURCE_LABEL[x.source]}</div>
            </div>
            {x.budgeted ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" /> Dianggarkan
              </span>
            ) : readOnly ? (
              <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">Belum Dianggarkan</span>
            ) : (
              <button
                type="button"
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-control border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                onClick={() =>
                  void run(
                    () =>
                      addWorkItem(activeUser, {
                        rabId: header.id,
                        phaseId,
                        values: { work_name: x.label, unit: 'ls', volume: 1, highlight_status: 'CEK_HARGA' },
                      }),
                    `"${x.label}" dimasukkan ke RAB.`
                  )
                }
              >
                <Plus className="h-3.5 w-3.5" /> Masukkan ke RAB
              </button>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
