'use client';

/** Update 3 Des 2026: input Sumber Barang (radio) di Tambah Aset & Tambah Material. */
import React from 'react';
import type { EntrySource } from '@/types/database';
import { ENTRY_SOURCE_OPTIONS } from '@/lib/entrySource';

export function EntrySourceRadio({
  value,
  onChange,
  name,
}: {
  value: EntrySource;
  onChange: (v: EntrySource) => void;
  name: string;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 font-bold text-slate-700">Sumber Barang *</legend>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
        {ENTRY_SOURCE_OPTIONS.map((o) => {
          const active = value === o.id;
          return (
            <label
              key={o.id}
              className={`flex min-h-[44px] cursor-pointer items-start gap-2 rounded-control border px-3 py-2 ${
                active ? 'border-primary bg-primary-soft' : 'border-slate-300 bg-white'
              }`}
            >
              <input
                type="radio"
                name={name}
                value={o.id}
                checked={active}
                onChange={() => onChange(o.id)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-slate-900">{o.label}</span>
                <span className="block text-[0.6875rem] font-normal leading-snug text-slate-500">{o.hint}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
