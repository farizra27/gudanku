'use client';

/** Update RAB: pilih pekerjaan dari denah yang belum ada di lembar. Volume baris lama ikut diperbarui, harganya tidak diubah. */
import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { fmt } from '@/lib/rab/rabRooms';
import type { MissingSection } from '@/lib/rab/rabMissing';
import { RabModal, btnPrimary, btnSecondary } from './RabUi';

export function UpdateRabModal({
  missing,
  outdated,
  onApply,
  onClose,
}: {
  missing: MissingSection[];
  outdated: number;
  onApply: (refs: Set<string>) => void;
  onClose: () => void;
}) {
  const [on, setOn] = useState<Set<string>>(() => new Set(missing.flatMap((s) => s.rows.filter((m) => !m.like).map((m) => m.row.ref!))));
  const toggle = (refs: string[], add: boolean) =>
    setOn((cur) => {
      const n = new Set(cur);
      refs.forEach((r) => (add ? n.add(r) : n.delete(r)));
      return n;
    });
  return (
    <RabModal
      size="md"
      title="Update RAB dari denah"
      subtitle={outdated > 0 ? `${outdated} baris yang sudah ada akan diperbarui volumenya. Harganya tidak diubah.` : 'Volume baris yang sudah ada sudah sesuai denah.'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose}>
            Batal
          </button>
          <button type="button" className={btnPrimary} disabled={!outdated && !on.size} onClick={() => onApply(on)} data-testid="update-rab-ok">
            <RefreshCw /> {on.size ? `Update & tambahkan ${on.size} pekerjaan` : 'Update volume saja'}
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-700">Pekerjaan ini ada di denah tetapi belum ada di lembar RAB. Yang dicentang masuk ke Bagiannya masing-masing.</p>
      <div className="flex flex-col gap-3">
        {missing.map((s) => {
          const refs = s.rows.map((m) => m.row.ref!);
          const all = refs.every((r) => on.has(r));
          return (
            <section key={s.key} className="overflow-hidden rounded-card border border-slate-200" data-testid="missing-section">
              <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 bg-slate-100/70 px-3 text-sm font-bold text-slate-900">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-current"
                  checked={all}
                  ref={(el) => {
                    if (el) el.indeterminate = !all && refs.some((r) => on.has(r));
                  }}
                  onChange={() => toggle(refs, !all)}
                />
                {s.title}
              </label>
              {s.rows.map(({ row, like }) => (
                <label key={row.ref} className="flex min-h-[40px] cursor-pointer items-center gap-2.5 border-t border-slate-100 px-3 py-1.5 text-sm text-slate-800" title={row.explain}>
                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-current" checked={on.has(row.ref!)} onChange={() => toggle([row.ref!], !on.has(row.ref!))} />
                  <span className="min-w-0 flex-1">
                    {row.name}
                    {like && <span className="block text-xs text-amber-800">Mirip dengan &ldquo;{like}&rdquo; yang sudah ada di lembar. Centang bila memang pekerjaan lain.</span>}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {fmt(row.volume)} {row.unit}
                  </span>
                </label>
              ))}
            </section>
          );
        })}
      </div>
    </RabModal>
  );
}
