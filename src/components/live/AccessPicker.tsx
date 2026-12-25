'use client';

/** Access Permission: Public / Limited / Restricted, dipakai untuk Proyek dan Pemilik Rumah. */
import React from 'react';
import { Globe, Lock, Users } from 'lucide-react';
import { ACCESS, ACCESS_HINT, ACCESS_LABEL, type Access } from '@/lib/live/access';

const ICON: Record<Access, typeof Globe> = { PUBLIC: Globe, LIMITED: Users, RESTRICTED: Lock };
const TONE: Record<Access, string> = {
  PUBLIC: 'border-slate-200 bg-slate-50 text-slate-700',
  LIMITED: 'border-amber-200 bg-amber-50 text-amber-800',
  RESTRICTED: 'border-red-200 bg-red-50 text-red-700',
};

export function AccessIcon({ access, className }: { access: Access; className?: string }) {
  const I = ICON[access];
  return <I className={className} aria-hidden />;
}

export function AccessBadge({ access }: { access: Access }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${TONE[access]}`}>
      <AccessIcon access={access} className="h-3 w-3" /> {ACCESS_LABEL[access]}
    </span>
  );
}

export function AccessPicker({ value, onChange, disabled, locked }: { value: Access; onChange: (a: Access) => void; disabled?: boolean; /** Alasan tidak bisa diubah. */ locked?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div role="radiogroup" aria-label="Access Permission" className="grid grid-cols-3 gap-2">
        {ACCESS.map((a) => {
          const on = a === value;
          return (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled || (!!locked && !on)}
              onClick={() => !on && onChange(a)}
              data-testid={`access-${a}`}
              className={`flex min-w-0 flex-col items-start gap-1 rounded-card border-[1.5px] p-2.5 text-left disabled:opacity-40 sm:p-3 ${on ? 'border-primary bg-primary-soft' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
            >
              <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <AccessIcon access={a} className="h-4 w-4 shrink-0 max-sm:hidden" /> {ACCESS_LABEL[a]}
              </span>
              <span className="text-xs leading-snug text-slate-600">{ACCESS_HINT[a]}</span>
            </button>
          );
        })}
      </div>
      {locked && <p className="text-xs text-slate-500">{locked}</p>}
    </div>
  );
}
