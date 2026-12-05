'use client';

/**
 * Update 5 Des 2026: tab "Progres Kerja" di Detail Unit (Aset & Material):
 * (1) Master Progres Kerja / Task yang membutuhkan barang ini, (2) proyek berjalan yang memakainya.
 */
import React from 'react';
import Link from 'next/link';
import { CheckSquare, ListChecks, Square } from 'lucide-react';
import type { AppDatabaseSnapshot, ItemType } from '@/types/database';
import { getItemMasterUsage, getItemProjectUsage } from '@/lib/itemProgress';
import { phaseFloorSuffix } from '@/lib/phaseFloor';

const PHASE_STATUS: Record<string, string> = {
  AKTIF: 'Berjalan',
  MENUNGGU_KONFIRMASI_OWNER: 'Menunggu konfirmasi',
  SELESAI: 'Selesai',
  DITUNDA: 'Ditunda',
};

export function ItemProgressTab({ snapshot, kind, id }: { snapshot: AppDatabaseSnapshot; kind: ItemType; id: string }) {
  const master = getItemMasterUsage(snapshot, kind, id);
  const projects = getItemProjectUsage(snapshot, kind, id);
  if (master.length === 0) {
    return (
      <div className="rounded-control border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
        Barang ini belum dipakai di Kebutuhan Master Progres Kerja / Task.
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4 text-xs">
      <section className="flex flex-col gap-2">
        <h3 className="text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">Dibutuhkan di Master Progres Kerja</h3>
        <ul className="flex flex-col gap-1.5">
          {master.map((m) => (
            <li key={m.progress_master_id || 'loose'} className="rounded-control border border-slate-200 bg-white px-3 py-2">
              <div className="text-sm font-semibold text-slate-900">
                {m.progress_master_id ? `Fase ${m.sequence_order} · ${m.progress_name}${phaseFloorSuffix(snapshot, m.progress_master_id)}` : m.progress_name}
              </div>
              <div className="mt-0.5 text-slate-600">Task: {m.tasks.join(', ')}</div>
            </li>
          ))}
        </ul>
        <Link href="/progres-kerja" className="w-fit text-[0.6875rem] font-semibold text-primary-ink hover:underline">
          Buka Master Progres Kerja →
        </Link>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">Proyek yang memakai (belum selesai)</h3>
        {projects.length === 0 ? (
          <div className="rounded-control border border-dashed border-slate-300 p-3 text-slate-500">Belum ada proyek berjalan yang memakai barang ini.</div>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {projects.map((p) => (
              <li key={p.instance_id} className="rounded-control border border-slate-200 bg-white px-3 py-2">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/proyek/${encodeURIComponent(p.project_id)}`} className="min-w-0 text-sm font-semibold text-slate-900 hover:underline">
                    {p.project_name}
                    {p.owner_name ? <span className="font-normal text-slate-500"> · {p.owner_name}</span> : null}
                  </Link>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[0.625rem] font-semibold ${
                      p.phase_status === 'SELESAI' ? 'bg-emerald-50 text-emerald-700' : p.phase_status === 'AKTIF' ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {PHASE_STATUS[p.phase_status] || p.phase_status}
                  </span>
                </div>
                <div className="text-slate-600">
                  Fase {p.sequence_order} · {p.progress_name}
                  {phaseFloorSuffix(snapshot, p.progress_master_id, p.project_id)}
                </div>
                {p.tasks.length > 0 && (
                  <ul className="mt-1 flex flex-col gap-0.5">
                    {p.tasks.map((t) => (
                      <li key={t.checklist_id}>
                        <Link
                          href={`/proyek/tasks?project=${encodeURIComponent(p.project_id)}&task=${encodeURIComponent(t.checklist_id)}`}
                          className={`inline-flex items-center gap-1.5 ${t.is_done ? 'text-emerald-800' : 'text-slate-800'} hover:underline`}
                        >
                          {t.is_done ? <CheckSquare className="h-3.5 w-3.5 text-emerald-600" /> : <Square className="h-3.5 w-3.5 text-slate-400" />}
                          {t.task_name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export const ItemProgressIcon = ListChecks;
