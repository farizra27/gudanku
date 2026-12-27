'use client';
/** Revisi 17 Des: bar atur elevasi beberapa ruangan sekaligus (Shift + klik ruangan di kanvas). */
import { useState } from 'react';
import { Group, Settings2, X } from 'lucide-react';
import type { RabRoom, RabRoomGroup, RabSiteModel } from '@/types/rab';
import { floorBases, roomElevCm } from '@/lib/rab/rabElevation';
import { floorKey } from '@/lib/rab/rabPlan';
import { AngleField } from './GroupPanel';
import { btnGhostSm, DraftNumber } from './RabUi';

export function MultiElevBar({ rooms, site, onApply, onGroup, onClose, onSettings, pick, mobile, tap }: { /** Pilihan sebagai grup sementara: putar bersama tanpa membuat grup. */ pick: { site: RabSiteModel; group: RabRoomGroup; onSite: (s: RabSiteModel) => void } | null; mobile: boolean; onSettings: () => void; /** Dipilih dengan ketukan (mode kumpulkan ruangan), tanpa Shift. */ tap: boolean;  rooms: RabRoom[]; site: RabSiteModel; onApply: (cm: number) => void; onGroup: () => void; onClose: () => void }) {
  const bases = floorBases(site);
  const vals = rooms.map((r) => roomElevCm(site, r, bases));
  const same = vals.length > 0 && vals.every((v) => v === vals[0]);
  // Beda lantai = beda dasar elevasi, jadi elevasinya diatur lewat setelan grup per lantai.
  const oneFloor = new Set(rooms.map(floorKey)).size < 2;
  const [cm, setCm] = useState<number>(same ? vals[0] : 0);
  const closeBtn = (
    <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Batal pilih banyak ruangan">
      <X className="h-4 w-4" />
    </button>
  );
  return (
    <div
      className="absolute left-1/2 top-3 z-30 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-card border border-amber-300 bg-white px-3 py-2 text-xs text-slate-800 shadow-md"
      role="group"
      aria-label="Ruangan terpilih"
      data-testid="multi-elev-bar"
    >
      <b className="text-slate-900 max-md:flex-1" title={rooms.map((r) => r.name).join(', ')}>{rooms.length} ruangan dipilih</b>
      {mobile && closeBtn}
      {mobile && <span className="h-0 basis-full" aria-hidden />}
      {pick && <AngleField site={pick.site} group={pick.group} readOnly={false} onSite={pick.onSite} small />}
      <button type="button" className={`${btnGhostSm} max-md:!px-2`} onClick={onSettings} title="Setelan bersama" aria-label="Setelan bersama" data-testid="multi-settings">
        <Settings2 /> {!mobile && 'Setelan'}
      </button>
      {/* Di HP elevasinya diatur lewat tombol Setelan supaya barnya tidak menutupi denah. */}
      {oneFloor && !mobile && (<>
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
      <button type="button" className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-sky-300 bg-sky-50 px-3 font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-50" disabled={rooms.length < 2} onClick={onGroup} title="Gabungkan jadi grup (Ctrl + G)" aria-label="Jadikan grup" data-testid="multi-group">
        <Group className="h-4 w-4" /> {mobile ? 'Grup' : 'Jadikan grup'}
      </button>
      {!mobile && closeBtn}
      <span className="w-0 min-w-full text-[0.6875rem] text-slate-500 max-md:hidden">{tap ? 'Klik' : 'Shift + klik'} ruangan lain untuk menambah/mengurangi. Tarik salah satunya untuk menggeser semuanya. Lt. di atasnya ikut naik/turun.</span>
    </div>
  );
}
