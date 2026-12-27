'use client';
/** Revisi 17 Des: bar atur elevasi beberapa ruangan sekaligus (Shift + klik ruangan di kanvas). */
import { useState } from 'react';
import { Group, X } from 'lucide-react';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { floorBases, roomElevCm } from '@/lib/rab/rabElevation';
import { floorKey } from '@/lib/rab/rabPlan';
import { DraftNumber } from './RabUi';

export function MultiElevBar({ rooms, site, onApply, onGroup, onClose, tap }: { /** Dipilih dengan ketukan (mode kumpulkan ruangan), tanpa Shift. */ tap: boolean;  rooms: RabRoom[]; site: RabSiteModel; onApply: (cm: number) => void; onGroup: () => void; onClose: () => void }) {
  const bases = floorBases(site);
  const vals = rooms.map((r) => roomElevCm(site, r, bases));
  const same = vals.length > 0 && vals.every((v) => v === vals[0]);
  // Beda lantai = beda dasar elevasi, jadi elevasinya diatur lewat setelan grup per lantai.
  const oneFloor = new Set(rooms.map(floorKey)).size < 2;
  const [cm, setCm] = useState<number>(same ? vals[0] : 0);
  return (
    <div
      className="absolute left-1/2 top-3 z-30 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-card border border-amber-300 bg-white px-3 py-2 text-xs text-slate-800 shadow-md"
      role="group"
      aria-label="Atur elevasi ruangan terpilih"
      data-testid="multi-elev-bar"
    >
      <b className="text-slate-900">{rooms.length} ruangan dipilih</b>
      <span className="max-w-[16rem] truncate text-slate-500 max-md:hidden">{rooms.map((r) => r.name).join(', ')}</span>
      {oneFloor && (<>
      <label className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
        Elevasi
        <DraftNumber
          value={cm}
          decimals={0}
          onCommit={setCm}
          className="h-8 w-20 rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900"
          aria-label="Elevasi ruangan terpilih (cm dari tanah)"
          data-testid="multi-elev-input"
        />
        cm
      </label>
      {!same && <span className="text-amber-700">sekarang berbeda-beda</span>}
      <button type="button" className="min-h-[32px] rounded-full bg-primary px-3 font-bold text-slate-900 hover:brightness-95" onClick={() => onApply(cm)} data-testid="multi-elev-apply">
        Terapkan
      </button>
      </>)}
      <button type="button" className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-sky-300 bg-sky-50 px-3 font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-50" disabled={rooms.length < 2} onClick={onGroup} title="Gabungkan jadi grup (Ctrl + G)" data-testid="multi-group">
        <Group className="h-4 w-4" /> Jadikan grup
      </button>
      <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Batal pilih banyak ruangan">
        <X className="h-4 w-4" />
      </button>
      <span className="w-0 min-w-full text-[0.6875rem] text-slate-500 max-md:hidden">{tap ? 'Klik' : 'Shift + klik'} ruangan lain untuk menambah/mengurangi. Lt. di atasnya ikut naik/turun.</span>
    </div>
  );
}
