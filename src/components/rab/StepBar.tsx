'use client';

import React from 'react';
import { Check } from 'lucide-react';

/** Langkah berurutan: lingkaran bernomor yang dihubungkan garis; langkah selesai bertanda centang. */
export function StepBar({ steps, at }: { steps: string[]; at: number }) {
  return (
    <ol className="flex w-full items-start" aria-label={`Langkah ${at + 1} dari ${steps.length}`} data-testid="step-bar">
      {steps.map((s, i) => (
        <li key={s} className="relative flex min-w-0 flex-1 flex-col items-center gap-1" aria-current={i === at ? 'step' : undefined}>
          {i > 0 && (
            <span className="absolute right-1/2 top-[13px] h-0.5 w-full overflow-hidden bg-slate-200" aria-hidden>
              <span className={`block h-full bg-primary transition-[width] duration-300 ${i <= at ? 'w-full' : 'w-0'}`} />
            </span>
          )}
          <span
            className={`relative z-[1] grid h-7 w-7 place-items-center rounded-full border-2 text-xs font-bold ${
              i < at ? 'border-primary bg-primary text-primary-fg' : i === at ? 'border-primary bg-white text-slate-900 ring-4 ring-primary/20' : 'border-slate-200 bg-white text-slate-500'
            }`}
          >
            {i < at ? <Check className="h-4 w-4" strokeWidth={3} aria-label="selesai" /> : i + 1}
          </span>
          <span className={`max-w-full truncate px-1 text-xs ${i === at ? 'font-bold text-slate-900' : 'font-medium text-slate-500'}`}>{s}</span>
        </li>
      ))}
    </ol>
  );
}
