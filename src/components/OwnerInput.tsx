'use client';

/** Revisi 25 Des 2026: Pemilik Rumah — ketik bebas atau pilih nama yang sudah ada (ala search bar YouTube). */
import React, { useId, useMemo, useState } from 'react';
import { ArrowUpLeft, Search, UserPlus, UserRound, X } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { ownerCategories, ownerKey } from '@/lib/projectFacets';

const MAX = 8;

/** Bagian yang diketik tampil biasa, sisanya tebal (seperti saran YouTube). */
function Hit({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return <b className="font-semibold">{text}</b>;
  return (
    <>
      <b className="font-semibold">{text.slice(0, i)}</b>
      <span className="font-normal">{text.slice(i, i + q.length)}</span>
      <b className="font-semibold">{text.slice(i + q.length)}</b>
    </>
  );
}

export function OwnerInput({ value, onChange, required }: { value: string; onChange: (v: string) => void; required?: boolean }) {
  const { snapshot } = useAppData();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const owners = useMemo(() => ownerCategories(snapshot?.projects || []), [snapshot]);
  const q = ownerKey(value);
  const shown = useMemo(() => {
    const hit = owners.filter((o) => o.key.includes(q));
    return [...hit.filter((o) => o.key.startsWith(q)), ...hit.filter((o) => !o.key.startsWith(q))].slice(0, MAX);
  }, [owners, q]);
  const isNew = q.length > 0 && !owners.some((o) => o.key === q);
  const pick = (name: string) => {
    onChange(name);
    setOpen(false);
    setAt(-1);
  };
  const visible = open && (shown.length > 0 || isNew);
  return (
    <div className="relative">
      <div className={`flex min-h-[42px] items-center border border-slate-300 bg-white pl-3 focus-within:border-primary ${visible ? 'rounded-t-control' : 'rounded-control'}`}>
        <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          type="text"
          role="combobox"
          aria-label="Pemilik Rumah"
          aria-expanded={visible}
          aria-controls={listId}
          aria-activedescendant={at >= 0 ? `${listId}-${at}` : undefined}
          autoComplete="off"
          required={required}
          value={value}
          placeholder="Ketik atau pilih nama pemilik"
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setAt(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && visible) {
              e.stopPropagation();
              setOpen(false);
            } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && shown.length) {
              e.preventDefault();
              setOpen(true);
              setAt((i) => (e.key === 'ArrowDown' ? (i + 1) % shown.length : (i <= 0 ? shown.length : i) - 1));
            } else if (e.key === 'Enter' && visible && at >= 0) {
              e.preventDefault();
              pick(shown[at].name);
            }
          }}
          className="h-10 w-full min-w-0 bg-transparent px-2.5 text-sm font-normal text-slate-900 outline-none placeholder:text-slate-400"
        />
        {value && (
          <button type="button" aria-label="Kosongkan pemilik" onMouseDown={(e) => e.preventDefault()} onClick={() => onChange('')} className="mr-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {visible && (
        <ul id={listId} role="listbox" aria-label="Pemilik yang sudah ada" onMouseDown={(e) => e.preventDefault()} className="absolute inset-x-0 top-full z-20 max-h-72 overflow-y-auto rounded-b-control border border-t-0 border-slate-300 bg-white py-1 text-sm font-normal text-slate-900 shadow-lg">
          {shown.map((o, i) => (
            <li
              key={o.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === at}
              data-testid="owner-option"
              onClick={() => pick(o.name)}
              className={`flex min-h-[44px] cursor-pointer items-center gap-3 px-3 py-1.5 ${i === at ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
            >
              <UserRound aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1">
                <span className="block truncate"><Hit text={o.name} q={q} /></span>
                <span className="block truncate text-xs text-slate-500">{o.count} proyek · {o.projects.join(', ')}</span>
              </span>
              <ArrowUpLeft aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
            </li>
          ))}
          {isNew && (
            <li role="option" aria-selected={false} onClick={() => pick(value.trim())} className="flex min-h-[44px] cursor-pointer items-center gap-3 px-3 py-1.5 text-slate-700 hover:bg-slate-50">
              <UserPlus aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="min-w-0 truncate">Pemilik baru: <b className="font-semibold">{value.trim()}</b></span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
