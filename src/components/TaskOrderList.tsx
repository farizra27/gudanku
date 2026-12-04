'use client';

/**
 * Update 4 Des 2026 — Urutan task Progres Kerja (pengganti Dependensi).
 *  - Daftar task terpilih bernomor langkah, bisa digeser seperti antrean lagu (pegangan ⋮⋮, drag mouse/sentuh)
 *    + tombol ↑↓ sebagai cadangan di HP.
 *  - Saklar "Bareng sebelumnya": task dikerjakan paralel dengan task di atasnya → nomor langkah sama (1, 2, 2, 3).
 *  - renderExpanded (opsional): isi lipatan tiap task (sub-task, kebutuhan) — dipakai card Progres Kerja.
 */
import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, GripVertical, Link2, Trash2 } from 'lucide-react';

export interface OrderItem {
  id: string;
  name: string;
  meta?: React.ReactNode;
}

/** Nomor langkah tiap baris: task paralel memakai nomor task di atasnya. */
export function computeStepNumbers(ids: string[], parallel: Set<string> | string[]): number[] {
  const par = parallel instanceof Set ? parallel : new Set(parallel);
  let step = 0;
  return ids.map((id, i) => {
    if (i === 0 || !par.has(id)) step += 1;
    return step;
  });
}

function move<T>(arr: T[], from: number, to: number): T[] {
  const next = [...arr];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

export function TaskOrderList({
  items,
  parallelIds,
  onChange,
  onRemove,
  editable = true,
  renderExpanded,
  emptyText = 'Belum ada task dipilih.',
  compact = false,
}: {
  items: OrderItem[];
  parallelIds: string[];
  /** Dipanggil setelah geser / ↑↓ / saklar bareng (urutan id baru + id yang paralel). */
  onChange: (orderedIds: string[], parallelIds: string[]) => void;
  onRemove?: (id: string) => void;
  editable?: boolean;
  renderExpanded?: (id: string) => React.ReactNode;
  emptyText?: string;
  /** Update 4 Des 2026 19:29 (19:36: 12,5px, di antara 11px & 14px): teks nama task tidak tebal (card Progres Kerja) */
  compact?: boolean;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [preview, setPreview] = useState<string[] | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const rowRefs = useRef(new Map<string, HTMLLIElement>());

  const baseIds = items.map((i) => i.id);
  const ids = preview || baseIds;
  const byId = new Map(items.map((i) => [i.id, i]));
  const par = new Set(parallelIds);
  const steps = computeStepNumbers(ids, par);

  const commit = (nextIds: string[], nextPar = parallelIds) => {
    // task pertama selalu langkah 1 (tidak paralel)
    onChange(nextIds, nextPar.filter((id) => nextIds.indexOf(id) > 0));
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragId) return;
    const cur = preview || baseIds;
    const from = cur.indexOf(dragId);
    let to = from;
    cur.forEach((id, idx) => {
      const el = rowRefs.current.get(id);
      if (!el || id === dragId) return;
      const r = el.getBoundingClientRect();
      const mid = r.top + r.height / 2;
      if (idx < from && e.clientY < mid) to = Math.min(to, idx);
      if (idx > from && e.clientY > mid) to = Math.max(to, idx);
    });
    if (to !== from) setPreview(move(cur, from, to));
  };

  const endDrag = () => {
    if (dragId && preview && preview.join('|') !== baseIds.join('|')) commit(preview);
    setDragId(null);
    setPreview(null);
  };

  if (items.length === 0) return <p className="text-xs text-slate-500">{emptyText}</p>;

  return (
    <ol className="flex flex-col gap-1.5" onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
      {ids.map((id, idx) => {
        const it = byId.get(id);
        if (!it) return null;
        const isPar = idx > 0 && par.has(id);
        const sameAsPrev = idx > 0 && steps[idx] === steps[idx - 1];
        const isOpen = expanded.has(id);
        return (
          <li
            key={id}
            ref={(el) => {
              if (el) rowRefs.current.set(id, el);
              else rowRefs.current.delete(id);
            }}
            className={`rounded-lg border bg-white ${compact ? 'text-[0.78125rem]' : 'text-sm'} ${dragId === id ? 'border-primary shadow-lg ring-2 ring-primary/30' : 'border-slate-200'} ${
              sameAsPrev ? 'ml-4' : ''
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5">
              {editable && (
                <button
                  type="button"
                  aria-label={`Geser ${it.name}`}
                  title="Tahan lalu geser"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                    setDragId(id);
                    setPreview(baseIds);
                  }}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  className="grid h-9 w-7 shrink-0 cursor-grab touch-none place-items-center rounded text-slate-400 hover:bg-slate-100 active:cursor-grabbing"
                >
                  <GripVertical className="h-4 w-4" />
                </button>
              )}
              <span
                className={`grid h-6 min-w-[1.5rem] shrink-0 place-items-center rounded-full px-1 text-[0.6875rem] font-bold ${
                  sameAsPrev ? 'bg-blue-100 text-blue-800' : 'bg-brand text-white'
                }`}
                title={sameAsPrev ? 'Dikerjakan bareng task di atasnya' : `Langkah ${steps[idx]}`}
              >
                {steps[idx]}
              </span>
              <button
                type="button"
                disabled={!renderExpanded}
                onClick={() =>
                  setExpanded((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                  })
                }
                aria-expanded={renderExpanded ? isOpen : undefined}
                className="flex min-h-[36px] min-w-[8rem] flex-1 items-center gap-1 text-left disabled:cursor-default"
              >
                {renderExpanded &&
                  (isOpen ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />)}
                <span className={`min-w-0 break-words text-slate-800 ${compact ? 'font-normal' : 'font-bold'}`}>{it.name}</span>
              </button>
              {it.meta && <span className="shrink-0 text-xs font-semibold text-brand">{it.meta}</span>}
              {editable && (
                <div className="ml-auto flex shrink-0 items-center gap-0.5">
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => commit(ids, isPar ? parallelIds.filter((x) => x !== id) : [...parallelIds, id])}
                      aria-pressed={isPar}
                      title="Dikerjakan bareng task di atasnya (nomor langkah sama)"
                      className={`inline-flex h-8 items-center gap-0.5 rounded-full border px-2 text-[0.625rem] font-bold ${
                        isPar ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-slate-300 bg-white text-slate-500'
                      }`}
                    >
                      <Link2 className="h-3 w-3" /> Bareng
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Naikkan ${it.name}`}
                    disabled={idx === 0}
                    onClick={() => commit(move(ids, idx, idx - 1))}
                    className="grid h-8 w-7 place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Turunkan ${it.name}`}
                    disabled={idx === ids.length - 1}
                    onClick={() => commit(move(ids, idx, idx + 1))}
                    className="grid h-8 w-7 place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  {onRemove && (
                    <button
                      type="button"
                      aria-label={`Hapus ${it.name}`}
                      onClick={() => onRemove(id)}
                      className="grid h-8 w-7 place-items-center rounded text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
            {renderExpanded && isOpen && <div className="border-t border-slate-100 px-3 py-2">{renderExpanded(id)}</div>}
          </li>
        );
      })}
    </ol>
  );
}
