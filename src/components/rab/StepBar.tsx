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
            <span className="absolute left-[calc(-50%+22px)] right-[calc(50%+22px)] top-[15px] h-0.5 overflow-hidden rounded-full bg-slate-200" aria-hidden>
              <span className={`block h-full bg-brand transition-[width] duration-300 motion-reduce:transition-none ${i <= at ? 'w-full' : 'w-0'}`} />
            </span>
          )}
          <span className={`grid h-8 w-8 place-items-center rounded-full text-sm font-bold ${i <= at ? 'bg-brand text-brand-amber' : 'bg-slate-200 text-slate-600'}`}>
            {i < at ? <Check className="h-4 w-4" strokeWidth={3} aria-label="selesai" /> : i + 1}
          </span>
          <span className={`max-w-full truncate px-1 text-xs ${i === at ? 'font-semibold text-slate-900' : 'text-slate-500'}`}>
            {i + 1}. {s}
          </span>
        </li>
      ))}
    </ol>
  );
}
