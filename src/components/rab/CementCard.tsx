'use client';

/** Sak semen untuk mengecor cakar ayam, sloof, kolom, balok, dan dak; mutu beton & isi sak bisa dipilih. */
import React, { useMemo } from 'react';
import type { RabSiteModel, RabStructure } from '@/types/rab';
import { CEMENT_KG, cementNeed, GRADE_FC, GRADES, isLowGrade, SACKS } from '@/lib/rab/rabCement';
import { structureOf, type StructureSummary } from '@/lib/rab/rabStructure';

const n1 = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n2 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

export function CementCard({ site, sum, readOnly, onChange }: { site: RabSiteModel; sum: StructureSummary; readOnly: boolean; onChange: (s: RabStructure) => void }) {
  const need = useMemo(() => cementNeed(site, sum), [site, sum]);
  if (!need.rows.length) return null;
  const set = (p: Partial<RabStructure>) => onChange({ ...structureOf(site), ...p });
  const own = GRADES.find((g) => g === structureOf(site).con_grade_dak);
  const used = [...new Set([need.grade, need.dakGrade])];
  const low = used.filter(isLowGrade);
  const sel = 'w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900 disabled:bg-slate-50';
  const lbl = 'flex min-w-0 flex-1 flex-col gap-1 text-xs font-semibold text-slate-600 sm:w-36 sm:flex-none';
  const td = 'px-2 py-2.5 first:pl-4 last:pr-4';
  return (
    <div className="overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm" data-testid="cement-card">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div>
          <h4 className="text-sm font-bold uppercase tracking-wide text-slate-900">Semen untuk Cor Struktur</h4>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900" data-testid="cement-total">
            {need.sak} sak <span className="text-sm font-normal text-slate-500">@ {need.sack} kg</span>
          </div>
        </div>
        <div className="flex gap-2 max-sm:w-full max-sm:flex-wrap">
          <label className={lbl}>
            Mutu beton
            <select className={sel} disabled={readOnly} value={need.grade} onChange={(e) => set({ con_grade: e.target.value })} data-testid="cement-grade">
              {GRADES.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            Mutu beton dak
            <select className={sel} disabled={readOnly} value={own ?? ''} onChange={(e) => set({ con_grade_dak: e.target.value || undefined })} data-testid="cement-grade-dak">
              <option value="">Sama ({need.grade})</option>
              {GRADES.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            Isi 1 sak
            <select className={sel} disabled={readOnly} value={need.sack} onChange={(e) => set({ sack_kg: Number(e.target.value) })} data-testid="cement-sack">
              {SACKS.map((k) => (
                <option key={k} value={k}>
                  {k} kg
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <th className={`${td} py-2 font-semibold`}>Bagian</th>
            <th className={`${td} py-2 text-right font-semibold normal-case`}>BETON (m³)</th>
            <th className={`${td} py-2 text-right font-semibold`}>Semen (sak)</th>
          </tr>
        </thead>
        <tbody>
          {need.rows.map((r) => (
            <tr key={r.id} className="border-b border-slate-100 tabular-nums text-slate-900" data-testid={`cement-${r.id}`}>
              <td className={`${td} font-semibold`}>{r.label}</td>
              <td className={`${td} text-right`}>{n2.format(r.m3)}</td>
              <td className={`${td} text-right font-semibold`}>{n1.format(r.sak)}</td>
            </tr>
          ))}
          <tr className="bg-slate-50 font-bold tabular-nums text-slate-900">
            <td className={td}>Total, dibulatkan ke atas</td>
            <td className={`${td} text-right`}>{n2.format(need.m3)}</td>
            <td className={`${td} text-right`}>{need.sak}</td>
          </tr>
        </tbody>
      </table>
      <p className="border-t border-slate-200 px-4 py-2.5 text-xs text-slate-500">
        {used.map((g) => `${g} memakai ${CEMENT_KG[g]} kg semen per m³ beton`).join(', ')} (SNI 7394:2008). Belum termasuk cadangan untuk beton yang terbuang.
      </p>
      {low.length > 0 && (
        <p className="border-t border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900" role="status" data-testid="cement-low">
          {low.map((g) => `${g} setara f'c ${n1.format(GRADE_FC[g])} MPa`).join(', ')}. Ini di bawah mutu minimal beton struktur di SNI 2847:2019 (f&apos;c 17 MPa, kira-kira K-200). Untuk dak, balok, dan kolom yang menahan beban, pastikan dulu ke perencana struktur.
        </p>
      )}
    </div>
  );
}
