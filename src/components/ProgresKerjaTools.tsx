'use client';

/**
 * Update 3 Des 2026 21:00 — alat bantu Master Progres Kerja:
 *  - ListToolbar: search bar + menu sort (dipakai 3 tab Master Progres Kerja).
 *  - RoomAreaPicker: pilih > 1 Ruangan/Area dari Master Ruangan & Area (task & sub-task).
 *  - SearchPickList: search bar dengan daftar hasil (pengganti dropdown panjang), opsi saran saat kosong.
 */
import React, { useState } from 'react';
import { ArrowUpDown, Home, Plus, Trees, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { SearchInput } from '@/components/ui/search-input';
import { normalizeText } from '@/lib/categoryEngine';
import { isAreaKind } from '@/lib/roomEngine';

export function ListToolbar<S extends string>({
  query,
  onQuery,
  sort,
  onSort,
  sortOptions,
  placeholder,
  children,
}: {
  query: string;
  onQuery: (v: string) => void;
  sort: S;
  onSort: (v: S) => void;
  sortOptions: ReadonlyArray<readonly [S, string]>;
  placeholder: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <SearchInput
        value={query}
        onValueChange={onQuery}
        placeholder={placeholder}
        aria-label={placeholder}
        wrapperClassName="sm:flex-1"
        className="min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-3 text-sm"
      />
      <div className="flex gap-2">
        <label className="relative flex min-w-0 flex-1 items-center sm:w-56 sm:flex-none">
          <ArrowUpDown className="pointer-events-none absolute left-3 h-4 w-4 text-slate-500" aria-hidden="true" />
          <select
            aria-label="Urutkan"
            value={sort}
            onChange={(e) => onSort(e.target.value as S)}
            className="min-h-[44px] w-full rounded-control border border-slate-300 bg-white pl-9 pr-8 text-sm font-semibold text-slate-800"
          >
            {sortOptions.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {children}
      </div>
    </div>
  );
}

/** Cocokkan teks pencarian (tanpa beda huruf besar/kecil) ke salah satu field. */
export function matchesQuery(query: string, ...fields: Array<string | null | undefined>): boolean {
  const q = normalizeText(query);
  if (!q) return true;
  return fields.some((f) => normalizeText(f || '').includes(q));
}

export interface PickOption {
  id: string;
  label: string;
  hint?: string;
}

/**
 * Search bar + daftar hasil. Saat kosong menampilkan `suggestions` (mis. 5 saran);
 * saat diketik menyaring semua `options`. Pilihan dikirim lewat onPick (input dikosongkan lagi).
 */
export function SearchPickList({
  options,
  suggestions,
  onPick,
  placeholder,
  emptyText = 'Tidak ditemukan.',
  suggestionLabel = 'Saran (ketuk untuk memilih):',
  limit = 8,
  inline = false,
  onCreateNew,
  createLabel = 'barang',
  createMinChars = 3,
}: {
  options: PickOption[];
  suggestions?: PickOption[];
  onPick: (o: PickOption) => void;
  placeholder: string;
  emptyText?: string;
  suggestionLabel?: string;
  limit?: number;
  /** true = hasil tampil di bawah input (bukan melayang) — dipakai bila saran harus selalu terlihat. */
  inline?: boolean;
  /** Update 4 Des 2026: saran "Buat database … baru" bila nama belum persis ada (aturan sama dengan Masuk Suplier) */
  onCreateNew?: (keyword: string) => void;
  createLabel?: string;
  createMinChars?: number;
}) {
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState(false);
  const typed = q.trim().length > 0;
  const list = typed ? options.filter((o) => matchesQuery(q, o.label, o.hint)).slice(0, limit) : [];
  // nama persis sudah ada → tidak menawarkan buat baru (label "Nama (Ukuran)" dibandingkan tanpa ukuran)
  const exactName = options.some((o) => normalizeText(o.label.replace(/\s*\([^)]*\)\s*$/, '')) === normalizeText(q) || normalizeText(o.label) === normalizeText(q));
  const showCreate = Boolean(onCreateNew) && q.trim().length >= createMinChars && !exactName;
  const pick = (o: PickOption) => {
    onPick(o);
    setQ('');
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <SearchInput
          value={q}
          onValueChange={(v) => {
            setQ(v);
            setFocus(true);
          }}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (list[0]) pick(list[0]);
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="min-h-[44px] w-full rounded-control border border-slate-300 bg-white px-3 text-sm font-medium"
        />
        {typed && (focus || inline) && (
          <ul
            className={`${
              inline ? 'mt-1' : 'absolute left-0 right-0 top-full z-30 mt-1 shadow-lg'
            } max-h-56 overflow-y-auto rounded-control border border-slate-200 bg-white`}
          >
            {list.length === 0 && (
              <li className="px-3 py-2 text-xs text-slate-500">
                {emptyText}
                {onCreateNew && q.trim().length < createMinChars ? ` Ketik minimal ${createMinChars} huruf untuk membuat ${createLabel} baru.` : ''}
              </li>
            )}
            {list.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(o)}
                  className="flex min-h-[40px] w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-50"
                >
                  <span className="min-w-0 truncate font-bold text-slate-900">{o.label}</span>
                  {o.hint && <span className="shrink-0 text-[0.625rem] font-semibold text-slate-500">{o.hint}</span>}
                </button>
              </li>
            ))}
            {showCreate && (
              <li>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onCreateNew?.(q.trim());
                    setQ('');
                  }}
                  className="flex min-h-[40px] w-full items-center gap-1.5 border-t border-slate-200 px-3 py-2 text-left text-xs font-bold text-primary-ink hover:bg-primary-soft"
                >
                  <Plus className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 break-words">
                    Buat database {createLabel} baru: &lsquo;{q.trim()}&rsquo;
                  </span>
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      {!typed && suggestions && suggestions.length > 0 && (
        <>
          <span className="text-[0.6875rem] font-medium text-slate-500">{suggestionLabel}</span>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => pick(o)}
                className="inline-flex min-h-[36px] max-w-full items-center rounded-full border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
              >
                <span className="truncate">+ {o.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Chip terpilih (ketuk ✕ untuk melepas). */
export function SelectedChips({ items, onRemove }: { items: PickOption[]; onRemove: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onRemove(o.id)}
          aria-label={`Lepas ${o.label}`}
          className="inline-flex min-h-[34px] max-w-full items-center gap-1 rounded-full bg-primary-soft px-3 text-xs font-semibold text-slate-900"
        >
          <span className="truncate">{o.label}</span>
          <X className="h-3 w-3 shrink-0" />
        </button>
      ))}
    </div>
  );
}

/** Nama Ruangan/Area dari Master Ruangan & Area (data terhapus → dilewati). */
export function roomLabels(rooms: Array<{ room_master_id: string; room_name: string }>, ids: string[] | null | undefined): string[] {
  return (ids || []).map((id) => rooms.find((r) => r.room_master_id === id)?.room_name).filter((x): x is string => Boolean(x));
}

/** Pilih > 1 Ruangan/Area dari Master Ruangan & Area. */
export function RoomAreaPicker({
  value,
  onChange,
  compact = false,
  label = 'Ruangan / Area',
}: {
  value: string[];
  onChange: (v: string[]) => void;
  compact?: boolean;
  label?: string;
}) {
  const { snapshot } = useAppData();
  if (!snapshot) return null;
  const rooms = snapshot.room_masters || [];
  const opt = (r: (typeof rooms)[number]): PickOption => ({
    id: r.room_master_id,
    label: r.room_name,
    hint: isAreaKind(r) ? 'Area' : 'Ruangan',
  });
  const selected = value.map((id) => rooms.find((r) => r.room_master_id === id)).filter((r): r is (typeof rooms)[number] => Boolean(r));
  const available = rooms.filter((r) => !value.includes(r.room_master_id));
  return (
    <div className={`flex flex-col gap-1.5 text-xs ${compact ? '' : 'rounded-control border border-slate-200 bg-slate-50 p-3'}`}>
      <div className="flex items-center gap-1.5 font-bold text-slate-700">
        <Home className="h-3.5 w-3.5" /> {label}
        <span className="font-medium text-slate-500">(bisa lebih dari satu)</span>
      </div>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((r) => (
            <button
              key={r.room_master_id}
              type="button"
              onClick={() => onChange(value.filter((x) => x !== r.room_master_id))}
              aria-label={`Lepas ${r.room_name}`}
              className="inline-flex min-h-[34px] max-w-full items-center gap-1 rounded-full bg-primary-soft px-3 text-xs font-semibold text-slate-900"
            >
              {isAreaKind(r) ? <Trees className="h-3 w-3 shrink-0" /> : <Home className="h-3 w-3 shrink-0" />}
              <span className="truncate">{r.room_name}</span>
              <X className="h-3 w-3 shrink-0" />
            </button>
          ))}
        </div>
      )}
      {rooms.length === 0 ? (
        <span className="text-[0.6875rem] text-slate-500">Belum ada data di Master Ruangan & Area.</span>
      ) : (
        <SearchPickList
          options={available.map(opt)}
          suggestions={available.slice(0, 5).map(opt)}
          onPick={(o) => onChange([...value, o.id])}
          placeholder="Cari ruangan / area..."
          suggestionLabel="Saran:"
        />
      )}
    </div>
  );
}
