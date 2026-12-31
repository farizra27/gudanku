'use client';

/**
 * Kolom "Uraian Proses Kerja" + autocomplete Pustaka Harga (rab_work_masters):
 * riwayat harga per tahun + nilai AVERAGE untuk membantu menentukan harga terkini terhadap inflasi.
 */
import React, { useMemo, useRef, useState } from 'react';
import { History } from 'lucide-react';
import { normalizeWorkName } from '@/lib/rab/rabCalc';
import type { RabWorkMaster } from '@/types/rab';
import { rp } from './RabUi';
import { toCssPx, viewportCssSize } from '@/lib/uiScale';

export interface WorkSuggestion {
  key: string;
  name: string;
  unit: string;
  years: { year: number; avg: number; n: number }[];
  average: number;
  latestYear: number;
  latestAvg: number;
  count: number;
}

export function buildSuggestions(masters: RabWorkMaster[], query: string, limit = 8): WorkSuggestion[] {
  const q = normalizeWorkName(query);
  if (q.length < 2) return [];
  const tokens = q.split(' ').filter(Boolean);
  const groups = new Map<string, RabWorkMaster[]>();
  for (const m of masters) {
    if (!tokens.every((t) => m.normalized_name.includes(t))) continue;
    const k = `${m.normalized_name}|${m.unit.toLowerCase()}`;
    groups.set(k, [...(groups.get(k) || []), m]);
  }
  return Array.from(groups.entries())
    .map(([key, list]) => {
      const byYear = new Map<number, number[]>();
      list.forEach((m) => byYear.set(m.reference_year, [...(byYear.get(m.reference_year) || []), Number(m.unit_price)]));
      const years = Array.from(byYear.entries())
        .map(([year, arr]) => ({ year, avg: arr.reduce((s, x) => s + x, 0) / arr.length, n: arr.length }))
        .sort((a, b) => b.year - a.year);
      const all = list.map((m) => Number(m.unit_price));
      return {
        key,
        name: list[list.length - 1].work_name,
        unit: list[0].unit,
        years,
        average: all.reduce((s, x) => s + x, 0) / all.length,
        latestYear: years[0].year,
        latestAvg: years[0].avg,
        count: list.length,
      };
    })
    .sort((a, b) => b.count - a.count || b.latestYear - a.latestYear)
    .slice(0, limit);
}

export function WorkNameInput({
  value,
  masters,
  disabled,
  onCommitName,
  onPick,
  className,
  ...rest
}: {
  value: string;
  masters: RabWorkMaster[];
  disabled?: boolean;
  onCommitName: (name: string) => void;
  onPick: (s: WorkSuggestion, price: number) => void;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = useState(value);
  const committed = useRef(value);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  React.useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      setDraft(value);
    }
  }, [value]);
  const suggestions = useMemo(() => (open ? buildSuggestions(masters, draft) : []), [open, masters, draft]);

  const place = () => {
    const r = inputRef.current?.getBoundingClientRect();
    if (r) setPos({ left: toCssPx(r.left), top: toCssPx(r.bottom) + 4, width: Math.max(toCssPx(r.width), 360) });
  };
  React.useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const commit = () => {
    if (draft !== committed.current) {
      committed.current = draft;
      onCommitName(draft);
    }
  };
  const { onKeyDown, ...inputRest } = rest;

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        value={draft}
        disabled={disabled}
        autoComplete="off"
        placeholder="Ketik uraian pekerjaan…"
        onChange={(e) => {
          setDraft(e.target.value);
          if (!open) place();
          setOpen(true);
        }}
        onFocus={() => {
          place();
          setOpen(true);
        }}
        onBlur={() => {
          // beri waktu klik saran
          setTimeout(() => setOpen(false), 160);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (e.key === 'Enter') {
            setOpen(false);
            commit();
          }
          onKeyDown?.(e);
        }}
        className={className}
        {...inputRest}
      />
      {open && pos && suggestions.length > 0 && (
        <div
          role="listbox"
          style={{ left: Math.min(pos.left, viewportCssSize().w - pos.width - 8), top: pos.top, width: Math.min(pos.width, viewportCssSize().w - 16) }}
          className="fixed z-[80] max-h-80 overflow-y-auto rounded-card border border-slate-200 bg-white p-1 shadow-lg"
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className="flex items-center gap-1.5 px-2 py-1 text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">
            <History className="h-3.5 w-3.5" /> Pustaka Harga (riwayat per tahun)
          </div>
          {suggestions.map((s) => (
            <div key={s.key} className="rounded-control px-2 py-2 hover:bg-slate-50">
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0 truncate text-sm font-semibold text-slate-900">{s.name}</div>
                <div className="shrink-0 text-xs text-slate-500">/{s.unit}</div>
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {s.years.map((y) => (
                  <span key={y.year} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                    {y.year || 'Tanpa tahun'}: <b className="tabular-nums">{rp(y.avg)}</b>
                    {y.n > 1 ? ` (${y.n})` : ''}
                  </span>
                ))}
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1">
                <button
                  type="button"
                  className="min-h-[36px] rounded-control border border-slate-200 px-2 text-xs font-semibold text-slate-800 hover:bg-white"
                  onClick={() => {
                    committed.current = s.name;
                    setDraft(s.name);
                    setOpen(false);
                    onPick(s, s.latestAvg);
                  }}
                >
                  Pakai {s.latestYear || 'tanpa tahun'}: {rp(s.latestAvg)}
                </button>
                <button
                  type="button"
                  className="min-h-[36px] rounded-control bg-brand px-2 text-xs font-semibold text-brand-fg hover:bg-brand/90"
                  onClick={() => {
                    committed.current = s.name;
                    setDraft(s.name);
                    setOpen(false);
                    onPick(s, s.average);
                  }}
                >
                  Pakai AVERAGE: {rp(s.average)}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
