'use client';
/** Update 22 Des malam: watt & temperatur warna lampu — input, slider 1000–6500 K, pilihan cepat, dan catatan singkatnya. */
import React from 'react';
import type { RabLampType } from '@/types/rab';
import { KELVIN_CHIPS, KELVIN_MAX, KELVIN_MIN, kelvinHex, kelvinNote, lampKelvin, lampLumen, lampWatt, WATT_MAX } from '@/lib/rab/rabLamp';
import { DraftNumber } from './RabUi';

const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const SCALE = `linear-gradient(to right, ${[1000, 2000, 3000, 4000, 5000, 6500].map((k) => `${kelvinHex(k)} ${((k - KELVIN_MIN) / (KELVIN_MAX - KELVIN_MIN)) * 100}%`).join(', ')})`;

export function LampLightControls({ type, value, readOnly, onChange }: { type: RabLampType; value: { watt?: number; kelvin?: number }; readOnly?: boolean; onChange: (p: { watt?: number; kelvin?: number }) => void }) {
  const saved = lampKelvin(value, type);
  // Selama slider digeser hanya tampilan yang berubah; disimpan saat dilepas (satu langkah Undo).
  const [drag, setDrag] = React.useState<number | null>(null);
  React.useEffect(() => setDrag(null), [saved]);
  const k = drag ?? saved;
  const commit = () => {
    if (drag != null && drag !== saved) onChange({ kelvin: drag });
    else setDrag(null);
  };
  return (
    <div className="flex flex-col gap-2 border-t border-slate-200 pt-2" data-testid="lamp-light">
      <div className="grid grid-cols-2 gap-2">
        <label className={lbl}>
          Daya per lampu (watt)
          <DraftNumber value={lampWatt(value, type)} decimals={1} disabled={readOnly} onCommit={(v) => onChange({ watt: v > 0 ? Math.min(WATT_MAX, v) : undefined })} className={field} aria-label="Daya per lampu (watt)" data-testid="lamp-watt" />
          <span className="font-medium text-slate-500">± {lampLumen(value, type).toLocaleString('id-ID')} lumen. Makin tinggi makin terang.</span>
        </label>
        <label className={lbl}>
          Temperatur warna (K)
          <DraftNumber value={k} decimals={0} disabled={readOnly} onCommit={(v) => onChange({ kelvin: Math.max(KELVIN_MIN, Math.min(KELVIN_MAX, Math.round(v))) })} className={field} aria-label="Temperatur warna (Kelvin)" data-testid="lamp-kelvin" />
        </label>
      </div>
      <input
        type="range"
        min={KELVIN_MIN}
        max={KELVIN_MAX}
        step={100}
        value={k}
        disabled={readOnly}
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        aria-label="Geser temperatur warna"
        aria-valuetext={`${k} Kelvin`}
        className="h-4 w-full cursor-pointer appearance-none rounded-full border border-slate-300 disabled:cursor-default [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-slate-700 [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-slate-700 [&::-webkit-slider-thumb]:bg-white"
        style={{ background: SCALE }}
        data-testid="lamp-kelvin-slider"
      />
      <div role="radiogroup" aria-label="Pilihan temperatur warna" className="flex flex-wrap gap-1.5">
        {KELVIN_CHIPS.map((c) => (
          <button
            key={c.k}
            type="button"
            role="radio"
            aria-checked={k === c.k}
            disabled={readOnly}
            onClick={() => onChange({ kelvin: c.k })}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold disabled:opacity-60 ${k === c.k ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
            data-testid={`lamp-chip-${c.k}`}
          >
            <span className="h-3 w-3 rounded-full border border-slate-300" style={{ background: kelvinHex(c.k) }} />
            {c.label}
          </button>
        ))}
      </div>
      <p className="flex items-start gap-2 text-xs font-medium text-slate-600" data-testid="lamp-kelvin-note">
        <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full border border-slate-300" style={{ background: kelvinHex(k) }} />
        <span>
          <b>{k.toLocaleString('id-ID')} K:</b> {kelvinNote(k)}
        </span>
      </p>
    </div>
  );
}
