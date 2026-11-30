'use client';

import React, { useState } from 'react';
import { Lock, Plus, Sparkles } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { CategoryFormModal } from '@/components/CategoryFormModal';
import type { CategoryType } from '@/types/database';

interface CategorySelectProps {
  id: string;
  type: CategoryType;
  value: string; // category_name
  onChange: (categoryName: string, manual: boolean) => void;
  autoSelected?: boolean;
  locked?: boolean;
  lockedReason?: string;
}

/** Dropdown Master Kategori + tombol pintasan "+ Kategori Baru" + badge "Dipilih Otomatis". */
export function CategorySelect({
  id,
  type,
  value,
  onChange,
  autoSelected = false,
  locked = false,
  lockedReason,
}: CategorySelectProps) {
  const { snapshot } = useAppData();
  const [quickOpen, setQuickOpen] = useState(false);
  if (!snapshot) return null;
  const cats = (snapshot.master_categories || []).filter((c) => c.category_type === type);
  const hasValue = !value || cats.some((c) => c.category_name === value);

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex flex-wrap items-center gap-1.5 font-bold text-slate-700">
        Kategori *
        {autoSelected && !locked && (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-100 px-2 py-0.5 text-[0.625rem] font-extrabold text-violet-800">
            <Sparkles className="h-3 w-3" /> Dipilih Otomatis
          </span>
        )}
        {locked && (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-200 px-2 py-0.5 text-[0.625rem] font-extrabold text-slate-700">
            <Lock className="h-3 w-3" /> {lockedReason || 'Terkunci'}
          </span>
        )}
      </label>
      <div className="flex gap-1.5">
        <select
          id={id}
          required
          disabled={locked}
          value={value}
          onChange={(e) => onChange(e.target.value, true)}
          className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-semibold disabled:bg-slate-100"
        >
          <option value="" disabled>
            Pilih kategori...
          </option>
          {!hasValue && <option value={value}>{value}</option>}
          {cats.map((c) => (
            <option key={c.category_id} value={c.category_name}>
              {c.prefix_code} · {c.category_name}
            </option>
          ))}
        </select>
        {!locked && (
          <button
            type="button"
            onClick={() => setQuickOpen(true)}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 text-[0.6875rem] font-extrabold text-amber-900 hover:bg-amber-100"
          >
            <Plus className="h-3.5 w-3.5" /> Kategori Baru
          </button>
        )}
      </div>
      <CategoryFormModal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        defaultType={type}
        lockType
        onSaved={(cat) => onChange(cat.category_name, true)}
      />
    </div>
  );
}
