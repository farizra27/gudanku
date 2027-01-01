'use client';

/**
 * Isi Rumah MCB yang melayang di mode 3D: satu tuas per MCB, seperti di kotak aslinya. Tuas turun = jalur listrik MCB itu
 * mati. Hanya untuk tampilan, tidak mengubah denah.
 */
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { PencilLine, X } from 'lucide-react';
import type { SwitchPopupHandle } from './SwitchPopup3D';

export interface McbRow {
  id: string;
  title: string;
  /** C20 / C16 / C10. */
  amp: string;
  color: string;
  /** Posisi tuas. */
  on: boolean;
  /** Listrik benar-benar sampai di MCB ini. */
  live: boolean;
  what: string;
}

export const McbPopup3D = forwardRef<SwitchPopupHandle, { title: string; rows: McbRow[]; /** Listrik belum sampai di kotak ini. */ cut: string | null; onToggle: (id: string) => void; onEdit?: () => void; onClose: () => void }>(
  function McbPopup3D({ title, rows, cut, onToggle, onEdit, onClose }, ref) {
    const outer = useRef<HTMLDivElement>(null);
    useImperativeHandle(ref, () => ({
      place: (p) => {
        const o = outer.current;
        if (!o) return;
        o.style.visibility = p ? 'visible' : 'hidden';
        if (!p) return;
        const [w, h] = [o.offsetWidth, o.offsetHeight];
        const x = Math.max(6, Math.min(p.x - w / 2, p.w - w - 6));
        const y = p.y - h - 14 >= 6 ? p.y - h - 14 : Math.min(p.y + 40, p.h - h - 6);
        o.style.transform = `translate(${x}px, ${y}px)`;
      },
    }));
    return (
      <div ref={outer} className="absolute left-0 top-0 z-30 flex max-w-[calc(100%-0.75rem)] flex-col gap-1.5 rounded-card border border-slate-200 bg-white p-2 text-xs text-slate-700 shadow-lg" style={{ visibility: 'hidden' }} role="group" aria-label={title} data-testid="dwg3d-mcb-pop">
        <div className="flex items-center gap-1">
          <span className="min-w-0 flex-1 truncate px-1 font-bold text-slate-900">{title}</span>
          {onEdit && (
            <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onEdit} aria-label="Edit Rumah MCB" title="Edit Rumah MCB" data-testid="dwg3d-mcb-edit">
              <PencilLine className="h-3.5 w-3.5" />
            </button>
          )}
          <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Tutup Rumah MCB" data-testid="dwg3d-mcb-close">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex gap-0.5 overflow-x-auto rounded-control bg-slate-800 p-1.5">
          {rows.map((m) => (
            <button
              key={m.id}
              type="button"
              role="switch"
              aria-checked={m.on}
              aria-label={`MCB ${m.title}, ${m.what}`}
              title={`${m.on ? 'Matikan' : 'Nyalakan'} ${m.title}: ${m.what}`}
              onClick={() => onToggle(m.id)}
              className="flex w-[4.25rem] shrink-0 flex-col items-center gap-1 rounded-[3px] bg-slate-50 px-1 py-1.5 hover:bg-white"
              data-testid="dwg3d-mcb-btn"
              data-mcb={m.id}
              data-live={m.live ? 'true' : undefined}
            >
              <span className="flex items-center gap-1 text-[0.6875rem] font-bold tabular-nums text-slate-900">
                <span className={`h-1.5 w-1.5 rounded-full ${m.live ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                {m.amp}
              </span>
              <span className="relative block h-11 w-6 rounded-[3px] bg-slate-300">
                <span className="absolute inset-x-0.5 top-0.5 flex h-5 items-center justify-center rounded-[2px] text-[0.5625rem] font-bold text-white transition-transform duration-200 ease-out motion-reduce:transition-none" style={{ background: m.on ? m.color : '#64748b', transform: m.on ? 'none' : 'translateY(1.25rem)' }}>
                  {m.on ? 'ON' : 'OFF'}
                </span>
              </span>
              <span className="line-clamp-2 flex min-h-[1.75rem] items-center text-center text-[0.6875rem] font-semibold leading-tight text-slate-700">{m.title}</span>
            </button>
          ))}
        </div>
        {cut && <div className="px-1 text-slate-500">{cut}</div>}
      </div>
    );
  },
);
