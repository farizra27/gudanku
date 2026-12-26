'use client';

/**
 * Rangkaian anak tangga & bordes (26 Des): tabel dengan pegangan geser. Seret pegangan untuk mengubah urutan,
 * atau fokus ke pegangan lalu tekan panah atas/bawah.
 */
import React from 'react';
import { Lightbulb, Menu, Plus, Trash2 } from 'lucide-react';
import { STAIR_PRESET_LABEL, autoSegments, presetOf, type StairPreset } from '@/lib/rab/rabStairs';
import type { RabStair, RabStairSegment } from '@/types/rab';
import { DraftNumber } from './RabUi';

const num =
  'h-10 w-full min-w-0 rounded-control border-[1.5px] border-slate-200 bg-white px-1 text-right tabular-nums text-slate-900 shadow-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const chip = 'inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors [&_svg]:h-3.5 [&_svg]:w-3.5';
const cols = 'grid grid-cols-[minmax(0,2.3fr)_repeat(4,minmax(0,1fr))_1.75rem_1.75rem] items-center gap-1';

export function StairSegments({
  st,
  going,
  readOnly,
  view,
  onSegs,
  onAdd,
  onRemove,
}: {
  st: RabStair;
  /** Lebar pijakan bawaan bila P belum diisi (m). */
  going: number;
  readOnly: boolean;
  /** Tangga tampilan: hanya jumlah anak tangga yang bisa diubah. */
  view: boolean;
  onSegs: (segs: RabStairSegment[]) => void;
  onAdd: (kind: RabStairSegment['kind']) => void;
  onRemove: () => void;
}) {
  const segs = st.segments || [];
  const lock = readOnly || view;
  const list = React.useRef<HTMLDivElement>(null);
  const [drag, setDrag] = React.useState<{ id: string; to: number } | null>(null);
  const set = (id: string, p: Partial<RabStairSegment>) => onSegs(segs.map((g) => (g.id === id ? { ...g, ...p } : g)));
  const moved = (id: string, to: number) => {
    const from = segs.findIndex((g) => g.id === id);
    if (from < 0) return segs;
    const next = segs.filter((g) => g.id !== id);
    next.splice(Math.max(0, Math.min(next.length, to)), 0, segs[from]);
    return next;
  };
  const move = (id: string, to: number) => {
    const next = moved(id, to);
    if (next.some((g, i) => g.id !== segs[i].id)) onSegs(next);
  };
  const shown = drag ? moved(drag.id, drag.to) : segs;
  const preset = presetOf(segs);
  return (
    <div className="flex flex-col gap-2.5 rounded-card border border-slate-200 bg-slate-50 p-2 gk-seg -mx-1.5" data-testid="stair-segments">
      {!lock && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-full text-xs font-bold text-slate-900">Hitung otomatis:</span>
          {(Object.keys(STAIR_PRESET_LABEL) as StairPreset[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={preset === k}
              className={`${chip} ${preset === k ? 'border-[#141414] bg-[#141414] text-white' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-100'}`}
              onClick={() => onSegs(autoSegments(st.height, st.width, k))}
              data-testid={`stair-preset-${k}`}
            >
              {STAIR_PRESET_LABEL[k]}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <div className={`${cols} text-[0.6875rem] font-medium leading-tight text-slate-600`}>
          <span>Rangkaian</span>
          <span>Jumlah</span>
          <span title="Pijakan anak tangga atau panjang bordes">P (m)</span>
          <span>L (m)</span>
          <span>Belok °</span>
          {!lock && <span className="-mx-1 text-center">Geser</span>}
          {!lock && <span className="text-center">Aksi</span>}
        </div>
        <div ref={list} className="flex flex-col gap-1.5">
          {segs.map((sg, i) => {
            // Selama diseret hanya urutan tampilnya yang berubah; elemennya tetap di tempat supaya seretan tidak terputus.
            const pos = shown.findIndex((g) => g.id === sg.id);
            const last = pos === shown.length - 1;
            const flight = sg.kind === 'FLIGHT';
            const on = drag?.id === sg.id;
            return (
              <div key={sg.id} style={{ order: pos }} className={`${cols} rounded-control ${on ? 'relative z-[1] bg-primary/20 shadow-md ring-2 ring-primary' : ''}`} data-testid="stair-seg-row" data-kind={sg.kind}>
                <select
                  disabled={lock}
                  value={sg.kind}
                  onChange={(e) => set(sg.id, { kind: e.target.value as RabStairSegment['kind'] })}
                  className={`${num} !text-left`}
                  aria-label={`Jenis rangkaian ${i + 1}`}
                >
                  <option value="FLIGHT">Anak tangga</option>
                  <option value="BORDES">Bordes</option>
                </select>
                {flight ? (
                  <DraftNumber value={sg.steps ?? 1} disabled={readOnly} onCommit={(v) => set(sg.id, { steps: Math.max(view ? 0 : 1, Math.round(v)) })} className={num} aria-label={`Jumlah anak tangga ${i + 1}`} />
                ) : (
                  <span className="text-center text-slate-400">–</span>
                )}
                <DraftNumber
                  value={flight ? sg.tread ?? going : sg.length ?? sg.width ?? st.width}
                  decimals={2}
                  disabled={lock}
                  onCommit={(v) => set(sg.id, flight ? { tread: v > 0 ? v : undefined } : { length: v > 0 ? v : undefined })}
                  className={num}
                  aria-label={flight ? `P anak tangga ${i + 1}` : `Panjang bordes ${i + 1}`}
                />
                <DraftNumber value={sg.width ?? st.width} decimals={2} disabled={lock} onCommit={(v) => set(sg.id, { width: v > 0 && v !== st.width ? v : undefined })} className={num} aria-label={`L rangkaian ${i + 1}`} />
                {/* Belok rangkaian terakhir tidak berpengaruh: tidak ada rangkaian sesudahnya. */}
                <DraftNumber
                  key={last ? 'akhir' : 'belok'}
                  value={last ? 0 : sg.turn ?? 0}
                  allowNegative
                  disabled={lock || last}
                  onCommit={(v) => set(sg.id, { turn: v ? Math.max(-180, Math.min(180, v)) : undefined })}
                  className={num}
                  aria-label={`Belok setelah rangkaian ${i + 1}`}
                />
                {!lock && (
                  <button
                    type="button"
                    aria-label={`Geser urutan rangkaian ${i + 1}`}
                    title="Seret untuk mengubah urutan"
                    disabled={segs.length < 2}
                    className={`grid h-10 w-7 touch-none select-none place-items-center rounded text-slate-600 disabled:opacity-30 ${on ? 'cursor-grabbing' : 'cursor-grab hover:bg-slate-200'}`}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDrag({ id: sg.id, to: i });
                    }}
                    onPointerMove={(e) => {
                      if (!drag) return;
                      const rows = [...(list.current?.children || [])].map((el) => el.getBoundingClientRect().bottom).sort((a, b) => a - b);
                      const at = rows.findIndex((y) => e.clientY < y);
                      const to = at < 0 ? rows.length - 1 : at;
                      if (to !== drag.to) setDrag({ ...drag, to });
                    }}
                    onPointerUp={() => {
                      if (drag) move(drag.id, drag.to);
                      setDrag(null);
                    }}
                    onPointerCancel={() => setDrag(null)}
                    onKeyDown={(e) => {
                      const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                      if (!d) return;
                      e.preventDefault();
                      e.stopPropagation();
                      move(sg.id, i + d);
                    }}
                    data-testid="stair-seg-drag"
                  >
                    <Menu className="h-4 w-4" />
                  </button>
                )}
                {!lock && (
                  <button type="button" aria-label={`Hapus rangkaian ${i + 1}`} className="grid h-10 w-7 place-items-center rounded text-slate-500 hover:bg-slate-200 hover:text-red-600" onClick={() => onSegs(segs.filter((g) => g.id !== sg.id))}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {!lock && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={`${chip} border-primary/50 bg-primary/10 text-slate-900 hover:bg-primary/20`} onClick={() => onAdd('FLIGHT')}>
            <Plus /> Anak tangga
          </button>
          <button type="button" className={`${chip} border-primary/50 bg-primary/10 text-slate-900 hover:bg-primary/20`} onClick={() => onAdd('BORDES')}>
            <Plus /> Bordes
          </button>
        </div>
      )}
      {view && (
        <p className="text-[0.6875rem] font-semibold text-sky-800" data-testid="stair-view-hint">
          Tangga tampilan: hanya putaran, jumlah anak tangga (boleh 0, winder tetap) dan posisi X/Y yang bisa diubah.
        </p>
      )}
      <p className="flex items-start gap-2 rounded-control border border-amber-300 bg-amber-50 p-2.5 text-xs leading-snug text-slate-800">
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
        <span>Belok + = kanan, − = kiri. Dua rangkaian anak tangga yang langsung berbelok (tanpa bordes) otomatis disambung anak tangga diagonal (winder). Belok ±180° = tangga U.</span>
      </p>
      {!readOnly && (
        <button type="button" className="inline-flex min-h-[40px] items-center gap-1.5 self-start rounded-control border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 shadow-sm hover:bg-red-50 hover:text-red-700" onClick={onRemove} data-testid="stair-remove">
          <Trash2 className="h-4 w-4" /> Hapus tangga
        </button>
      )}
    </div>
  );
}
