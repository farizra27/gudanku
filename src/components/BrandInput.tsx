'use client';

/** Update 2 Des 2026 20:52: input Merk unit (Consumables) dengan saran merk yang pernah diinput. */
import React, { useMemo, useState } from 'react';
import { useAppData } from '@/context/AppDataContext';
import { getBrandSuggestions } from '@/lib/unitTransferBrand';

const inputCls = 'h-11 min-h-[44px] w-full rounded-control border border-slate-300 px-3 text-sm';

/** Input Merk dengan saran merk yang pernah diinput (cegah Bosch / bosch jadi dua). */
export function BrandInput({
  value,
  onChange,
  id,
  disabled,
  className = inputCls,
}: {
  value: string;
  onChange: (v: string) => void;
  id?: string;
  disabled?: boolean;
  className?: string;
}) {
  const { snapshot } = useAppData();
  const [focus, setFocus] = useState(false);
  const suggestions = useMemo(() => (snapshot ? getBrandSuggestions(snapshot, value) : []), [snapshot, value]);
  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        autoComplete="off"
        value={value}
        disabled={disabled}
        onFocus={() => setFocus(true)}
        onBlur={() => setTimeout(() => setFocus(false), 180)}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Misal Bosch / Makita (opsional)"
        className={className}
      />
      {focus && suggestions.length > 0 && (
        <div className="absolute top-full z-20 mt-1 w-full rounded-control border border-slate-200 bg-white shadow-lg">
          <div className="px-3 pt-2 text-[0.625rem] font-bold uppercase text-slate-400">Merk yang sudah ada</div>
          {suggestions.map((b) => (
            <button
              key={b}
              type="button"
              onMouseDown={() => onChange(b)}
              className="block w-full px-3 py-1.5 text-left text-xs font-semibold hover:bg-primary-soft"
            >
              {b}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

