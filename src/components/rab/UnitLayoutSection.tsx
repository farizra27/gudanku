'use client';

/**
 * DWG Notulen 01 T4a: Tipe Unit. Penggandaan layout unit untuk proyek multi-unit (2 unit atau lebih):
 * Layout Sama (Duplikat) atau Layout Pencerminan (Mirroring). Update 10 Des: tiap duplikat punya switch Buat RAB
 * (volume unit asli ditambahkan) dan tombol Jadikan Unit Berbeda (ruangan nyata yang bisa diedit penuh).
 */
import React from 'react';
import { Copy, FlipHorizontal2 } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { unitCountOf, unitNameOf } from '@/lib/rab/rabPlan';
import { rabUid } from '@/lib/rab/rabStore';
import { detachUnit, reattachUnit } from '@/lib/rab/rabUnits';
import { detachedUnits, rabUnitMultiplier } from '@/lib/rab/rabUnitRab';
import { DraftNumber, DraftText, btnSecondary } from './RabUi';
import { Switch } from './DwgTopBar2';

export function UnitLayoutSection({ site, readOnly, onSave }: { site: RabSiteModel; readOnly: boolean; onSave: (next: RabSiteModel) => void }) {
  const count = unitCountOf(site);
  const mode = site.unit_layout?.mode ?? 'DUPLIKAT';
  const names = site.unit_layout?.names;
  const set = (p: Partial<NonNullable<RabSiteModel['unit_layout']>>) => onSave({ ...site, unit_layout: { ...site.unit_layout, count, mode, ...(names ? { names } : {}), ...p } });
  const det = detachedUnits(site);
  const rabOn = site.unit_layout?.rab;
  const setRab = (k: number, on: boolean) => {
    const next = Array.from({ length: count }, (_, i) => !!rabOn?.[i]);
    next[k] = on;
    set({ rab: next.some(Boolean) ? next : undefined });
  };
  const [confirmK, setConfirmK] = React.useState<number | null>(null);
  const m = rabUnitMultiplier(site);
  const setName = (k: number, v: string) => {
    const next = Array.from({ length: count }, (_, i) => names?.[i] ?? '');
    next[k] = v.trim();
    set({ names: next });
  };
  const btn = (on: boolean) =>
    `inline-flex min-h-[36px] items-center gap-1.5 rounded-control border px-3 text-xs font-semibold [&_svg]:h-4 [&_svg]:w-4 ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'} disabled:opacity-50`;
  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm" data-testid="unit-layout">
      <h3 className="text-sm font-bold text-slate-900">
        Tipe Unit <span className="font-normal text-slate-500">(layout multi-unit)</span>
      </h3>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
          Jumlah unit
          <DraftNumber
            value={count}
            disabled={readOnly}
            aria-label="Jumlah unit layout"
            onCommit={(v) => set({ count: Math.max(1, Math.min(12, Math.round(v) || 1)) })}
            className="h-9 w-16 rounded-control border-[1.5px] border-slate-200 px-2 text-right text-sm"
          />
        </label>
      </div>
      {/* Notulen 02: tombol mode bertumpuk vertikal */}
      <div className="flex flex-col items-stretch gap-2 text-xs" data-testid="unit-mode">
        <button type="button" disabled={readOnly || count < 2} className={btn(mode === 'DUPLIKAT')} aria-pressed={mode === 'DUPLIKAT'} onClick={() => set({ mode: 'DUPLIKAT' })}>
          <Copy /> Layout Sama (Duplikat)
        </button>
        <button type="button" disabled={readOnly || count < 2} className={btn(mode === 'MIRROR')} aria-pressed={mode === 'MIRROR'} onClick={() => set({ mode: 'MIRROR' })}>
          <FlipHorizontal2 /> Layout Pencerminan (Mirroring)
        </button>
      </div>
      {count >= 2 && (
        <div className="flex flex-col gap-2" data-testid="unit-names">
          <span className="text-xs font-semibold text-slate-700">Unit</span>
          {Array.from({ length: count }, (_, k) => {
            const isDet = det.includes(k);
            return (
              <div key={k} className="flex flex-col gap-2 rounded-card border border-slate-200 bg-slate-50 p-2.5" data-testid={`unit-card-${k}`}>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <span className="w-14 shrink-0 font-semibold">Unit {k + 1}</span>
                  <DraftText
                    value={names?.[k] ?? ''}
                    placeholder={unitNameOf(undefined, k)}
                    disabled={readOnly}
                    onCommit={(v) => setName(k, v)}
                    className="h-9 min-w-0 flex-1 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm"
                    aria-label={`Nama unit ${k + 1}`}
                  />
                </label>
                {k === 0 ? (
                  <span className="text-[0.6875rem] text-slate-500">Unit asli (selalu dihitung RAB).</span>
                ) : isDet ? (
                  <div className="flex flex-col gap-1.5 text-[0.6875rem] text-slate-600">
                    <span className="inline-flex w-fit rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800" data-testid="unit-detached">Unit berbeda · RAB dari denahnya sendiri</span>
                    <span>Semua isi unit (ruangan, tangga, area, dinding tambahan, pemipaan, kolom/sloof/balok manual) sudah disalin dengan akhiran ({unitNameOf(site.unit_layout, k)}) dan bisa diedit penuh.</span>
                    {!readOnly &&
                      (confirmK === k ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-red-700">Hapus ruangan unit ini dan kembalikan jadi duplikat?</span>
                          <button type="button" className={`${btnSecondary} !min-h-[30px] !text-xs !text-red-700`} onClick={() => { setConfirmK(null); onSave(reattachUnit(site, k)); }} data-testid="unit-reattach-yes">
                            Ya, kembalikan
                          </button>
                          <button type="button" className={`${btnSecondary} !min-h-[30px] !text-xs`} onClick={() => setConfirmK(null)}>
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button type="button" className={`${btnSecondary} !min-h-[30px] w-fit !text-xs`} onClick={() => setConfirmK(k)} data-testid="unit-reattach">
                          Kembalikan jadi duplikat
                        </button>
                      ))}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Switch on={!!rabOn?.[k]} label="Buat RAB" testId={`unit-rab-${k}`} title="Volume unit asli ikut dihitung untuk unit ini" onChange={(v) => !readOnly && setRab(k, v)} />
                    {!readOnly && (
                      <button type="button" className={`${btnSecondary} !min-h-[30px] !text-xs`} onClick={() => onSave(detachUnit(site, k, rabUid))} data-testid={`unit-detach-${k}`} title="Salin ruangan unit asli menjadi ruangan sendiri yang bisa diedit penuh">
                        Jadikan Unit Berbeda
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <p className="text-xs text-slate-500">
        {count >= 2
          ? `Denah menampilkan ${count} unit berjajar (${mode === 'MIRROR' ? 'unit genap dicerminkan' : 'layout sama'}). RAB dihitung untuk ${m} × unit asli${det.length ? ` + ${det.length} unit berbeda` : ''}.`
          : 'Isi 2 atau lebih untuk menggandakan layout unit. Anggaran RAB selalu dihitung per 1 unit.'}
      </p>
    </section>
  );
}
