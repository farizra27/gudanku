'use client';

/**
 * Revisi 22 Des #2: tombol saklar melayang di mode 3D. Muncul saat saklar diketuk, miring mengikuti arah pandang ke
 * dinding (perspektif), berisi tombol 1…n sesuai isi saklar. Tombol berayun & lampunya redup/menyala bertahap.
 */
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { PencilLine, X } from 'lucide-react';

export interface SwitchPopupHandle {
  /** Posisi px di kotak 3D & kemiringan (derajat) terhadap pemirsa; null = di belakang kamera. */
  place: (p: { x: number; y: number; ry: number; rx: number; w: number; h: number } | null) => void;
}

export const SwitchPopup3D = forwardRef<
  SwitchPopupHandle,
  { title: string; on: boolean[]; lamps: number[]; /** Meteran listrik: satu MCB utama ON/OFF. */ main?: boolean; onToggle: (i: number) => void; onEdit?: () => void; onClose: () => void }
>(function SwitchPopup3D({ title, on, lamps, main, onToggle, onEdit, onClose }, ref) {
  const outer = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => ({
    place: (p) => {
      const o = outer.current;
      if (!o) return;
      o.style.visibility = p ? 'visible' : 'hidden';
      if (!p) return;
      const [w, h] = [o.offsetWidth, o.offsetHeight];
      const x = Math.max(6, Math.min(p.x - w / 2, p.w - w - 6));
      const y = p.y - h - 14 >= 6 ? p.y - h - 14 : Math.min(p.y + 18, p.h - h - 6);
      o.style.transform = `translate(${x}px, ${y}px)`;
      if (plate.current) plate.current.style.transform = `rotateX(${p.rx}deg) rotateY(${p.ry}deg)`;
    },
  }));
  return (
    <div ref={outer} className="absolute left-0 top-0 z-30" style={{ visibility: 'hidden', perspective: '520px' }} role="group" aria-label={title} data-testid="dwg3d-switch-pop">
      <div ref={plate} className="flex flex-col items-center gap-1.5 rounded-2xl border border-white bg-gradient-to-b from-white to-slate-200 p-2 shadow-[0_14px_30px_rgba(15,23,42,0.45),0_3px_0_#cbd5e1]">
        <div className="flex w-full items-center gap-1">
          <span className="min-w-0 max-w-[9rem] flex-1 truncate px-1 text-[0.6875rem] font-bold text-slate-700">{title}</span>
          {onEdit && (
            <button type="button" className="grid h-7 w-7 place-items-center rounded-full text-slate-500 hover:bg-white" onClick={onEdit} aria-label={main ? 'Edit meteran' : 'Edit saklar'} title={main ? 'Edit meteran' : 'Edit saklar'} data-testid="dwg3d-switch-edit">
              <PencilLine className="h-3.5 w-3.5" />
            </button>
          )}
          <button type="button" className="grid h-7 w-7 place-items-center rounded-full text-slate-500 hover:bg-white" onClick={onClose} aria-label="Tutup tombol saklar" data-testid="dwg3d-switch-close">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex gap-1.5 rounded-xl bg-slate-300 p-1.5 shadow-inner">
          {on.map((v, i) => (
            <button
              key={i}
              type="button"
              role="switch"
              aria-checked={v}
              aria-label={main ? `Listrik rumah: ${lamps[i]} lampu` : `Tombol ${i + 1}: ${lamps[i]} lampu`}
              title={main ? (v ? 'Matikan semua lampu' : 'Nyalakan listrik lagi') : lamps[i] ? `${lamps[i]} lampu` : 'Belum tersambung ke lampu'}
              onClick={() => onToggle(i)}
              className={`flex h-20 w-12 flex-col items-center justify-between rounded-lg border py-2 transition-all duration-200 ease-out ${v ? 'border-amber-200 bg-gradient-to-b from-slate-200 via-white to-white' : 'border-slate-200 bg-gradient-to-b from-white via-white to-slate-300'}`}
              style={{ transform: `perspective(220px) rotateX(${v ? -16 : 16}deg)`, boxShadow: v ? '0 -3px 5px rgba(15,23,42,0.25), 0 0 14px rgba(251,191,36,0.55)' : '0 4px 6px rgba(15,23,42,0.35)' }}
              data-testid={`dwg3d-switch-btn-${i + 1}`}
            >
              <span className={`h-1.5 w-4 rounded-full transition-colors duration-200 ${v ? 'bg-amber-400 shadow-[0_0_6px_#fbbf24]' : 'bg-slate-300'}`} />
              <span className="text-lg font-extrabold leading-none text-slate-800">{main ? (v ? 'ON' : 'OFF') : i + 1}</span>
              <span className="text-[0.5625rem] font-semibold leading-none text-slate-500">{lamps[i] ? `${lamps[i]} lampu` : '–'}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});
