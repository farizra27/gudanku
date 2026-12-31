'use client';

/** Revisi 25 Des 2026: kolom Harga Satuan, ketik manual atau pilih harga dari riwayat RAB lain. 31 Des: harga yang sedang dipakai disorot. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, History } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useRabData } from '@/context/RabDataContext';
import { priceHistory, usedIndex, type PriceHistoryRow } from '@/lib/rab/rabPriceHistory';
import { toCssPx, viewportCssSize } from '@/lib/uiScale';
import { DraftNumber, rp } from './RabUi';

type Rest = Omit<React.ComponentProps<typeof DraftNumber>, 'value' | 'onCommit'>;

export function PriceHistoryInput({
  value,
  onCommit,
  onPick,
  source,
  work,
  unit,
  rabId,
  ...rest
}: {
  value: number;
  onCommit: (v: number) => void;
  /** Harga dipilih dari riwayat (bisa bersatuan lain). */
  onPick: (r: PriceHistoryRow) => void;
  /** Asal harga sekarang bila dari Excel RAB lama. */
  source?: string | null;
  work: string;
  unit: string;
  rabId: string;
} & Rest) {
  const { snapshot } = useAppData();
  const { rab } = useRabData();
  const box = useRef<HTMLSpanElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number; maxH: number } | null>(null);
  /** Naik setiap saran dipilih: isian dibuat ulang supaya ketikan yang belum disimpan tidak menimpa pilihan. */
  const [pickNo, setPickNo] = useState(0);
  const rows = useMemo(() => (open && rab ? priceHistory(rab, snapshot?.projects || [], work, unit, rabId, 12, { price: value, source }) : []), [open, rab, snapshot, work, unit, rabId, value, source]);
  const used = usedIndex(rows, value, source);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const vp = viewportCssSize();
      const width = Math.min(340, vp.w - 16);
      const top = toCssPx(r.bottom) + 4;
      const below = vp.h - top - 8;
      const above = toCssPx(r.top) - 12;
      const up = below < 200 && above > below;
      setPos({
        left: Math.max(8, Math.min(toCssPx(r.right) - width, vp.w - width - 8)),
        ...(up ? { bottom: vp.h - toCssPx(r.top) + 4 } : { top }),
        width,
        maxH: Math.max(120, Math.min(320, up ? above : below)),
      });
    };
    place();
    const onScroll = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) place();
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  return (
    <span ref={box} className="block">
      <DraftNumber
        key={pickNo}
        value={value}
        onCommit={onCommit}
        {...rest}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'Tab') setOpen(false);
          rest.onKeyDown?.(e);
        }}
      />
      {open && pos && rows.length > 0 &&
        createPortal(
          <div
            ref={list}
            role="listbox"
            aria-label="Riwayat harga satuan"
            data-testid="price-history"
            style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, maxHeight: pos.maxH }}
            onMouseDown={(e) => e.preventDefault()}
            className="fixed z-[80] overflow-y-auto rounded-card border border-slate-200 bg-white p-1 shadow-lg"
          >
            <div className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-semibold text-slate-500">
              <History className="h-3.5 w-3.5" /> Harga dari RAB lain
            </div>
            {rows.map((r, i) => (
              <button
                key={r.key}
                type="button"
                role="option"
                aria-selected={i === used}
                onClick={() => {
                  onPick(r);
                  setPickNo((n) => n + 1);
                  setOpen(false);
                }}
                className={`flex min-h-[44px] w-full flex-col gap-0.5 rounded-control border px-2 py-1.5 text-left ${i === used ? 'border-emerald-600 bg-emerald-50' : 'border-transparent hover:bg-slate-100'}`}
              >
                <span className="flex w-full items-baseline justify-between gap-2">
                  <b className="text-sm font-semibold tabular-nums text-slate-900">{rp(r.price)}<span className="font-normal text-slate-500"> /{r.unit}</span></b>
                  <span className="shrink-0 text-xs tabular-nums text-slate-500">{r.date}</span>
                </span>
                <span className="flex w-full items-center justify-between gap-2 text-xs text-slate-700">
                  <span className="min-w-0 truncate">{r.project}</span>
                  {i === used && (
                    <span className="flex shrink-0 items-center gap-1 font-semibold text-emerald-800" data-testid="price-used">
                      <Check className="h-3.5 w-3.5" /> Dipakai
                    </span>
                  )}
                </span>
                {(r.labor || r.other) && (
                  <span className="text-xs font-semibold text-amber-800">{[r.labor && 'Ongkos pasang saja', r.other && `Satuan ${r.unit}, volume ikut diganti`].filter(Boolean).join(' · ')}</span>
                )}
                {r.score < 1 && <span className="w-full truncate text-xs text-slate-500">{r.work}</span>}
              </button>
            ))}
          </div>,
          document.body
        )}
    </span>
  );
}
