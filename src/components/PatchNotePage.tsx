'use client';

/** Patch Note: riwayat pembaruan per hari, terbaru dulu. */
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { PATCH_ENTRIES, type PatchApp, type PatchEntry } from '@/lib/patchNotes.data';
import { MAJOR_FROM, patchDays, type PatchDay } from '@/lib/patchNotes';
import { markPatchSeen } from '@/lib/patchSeen';

const APPS: PatchApp[] = ['GudanKu', 'RaB.Ku', 'KasKu', 'UpahKu'];
const DOT: Record<PatchApp, string> = { GudanKu: 'bg-sky-500', 'RaB.Ku': 'bg-primary', KasKu: 'bg-emerald-500', UpahKu: 'bg-violet-500' };
const dayFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const dateText = (d: string) => dayFmt.format(new Date(`${d}T00:00:00Z`));
const clock = (at: string) => at.slice(11, 16).replace(':', '.');
const STEP = 7;

function Entry({ e }: { e: PatchEntry }) {
  return (
    <li className="flex gap-3 py-2.5">
      <span className="w-11 shrink-0 pt-px text-sm tabular-nums text-slate-500">{clock(e.at)}</span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-slate-900">{e.title}</div>
        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
          <span className={`h-2 w-2 rounded-full ${DOT[e.app]}`} aria-hidden /> {e.app}
        </div>
        {e.items && (
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm text-slate-700">
            {e.items.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

function Day({ d, list, open, latest }: { d: PatchDay; list: PatchEntry[]; open: boolean; latest: boolean }) {
  return (
    <details open={open} className="group overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm" data-testid="patch-day">
      <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="w-[4.5rem] shrink-0 text-lg font-bold tabular-nums text-slate-900" data-testid="patch-version">
          {d.version}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900">{dateText(d.date)}</span>
          <span className="block text-xs text-slate-500">
            {list.length} pembaruan · {clock(d.entries[0].at)} WITA
          </span>
        </span>
        {latest && <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-fg">Terbaru</span>}
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium max-sm:hidden ${d.major ? 'border-slate-900 bg-slate-900 text-slate-50' : 'border-slate-200 text-slate-600'}`}>{d.major ? 'Major' : 'Minor'}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="divide-y divide-slate-100 border-t border-slate-200 px-4">
        {list.map((e, i) => (
          <Entry key={`${e.at}-${i}`} e={e} />
        ))}
      </ul>
    </details>
  );
}

/** `embed`: di dalam jendela yang sudah berjudul (Editor DWG); `app`: aplikasi yang dipilih lebih dulu. */
export function PatchNotePage({ embed, app: first = '' }: { embed?: boolean; app?: PatchApp | '' } = {}) {
  const days = useMemo(() => patchDays(PATCH_ENTRIES), []);
  const [app, setApp] = useState<PatchApp | ''>(first);
  const [n, setN] = useState(STEP);
  useEffect(() => markPatchSeen(days[0].version), [days]);
  const shown = days.map((d) => ({ d, list: d.entries.filter((e) => !app || e.app === app) })).filter((x) => x.list.length > 0);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div>
        {!embed && <h1 className="mb-1 text-xl font-bold text-slate-900">Patch Note</h1>}
        <p className="text-sm text-slate-600">
          Versi sekarang <b className="tabular-nums text-slate-900">{days[0].version}</b>, {dateText(days[0].date)}.
        </p>
      </div>
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Aplikasi">
        {(['', ...APPS] as const).map((a) => (
          <button
            key={a || 'semua'}
            type="button"
            aria-pressed={app === a}
            onClick={() => {
              setApp(a);
              setN(STEP);
            }}
            className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold ${app === a ? 'border-transparent bg-brand text-brand-fg' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
          >
            {a || 'Semua aplikasi'}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        {shown.slice(0, n).map(({ d, list }, i) => (
          <Day key={`${app}-${d.date}`} d={d} list={list} open={i === 0} latest={d === days[0]} />
        ))}
      </div>
      {shown.length > n && (
        <button type="button" onClick={() => setN(n + STEP)} className="min-h-[44px] rounded-control border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Tampilkan yang lebih lama ({shown.length - n} hari)
        </button>
      )}
      <details className="rounded-card border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
        <summary className="cursor-pointer font-semibold text-slate-900">Arti nomor versi</summary>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>Angka pertama: tahun jalan aplikasi, dihitung sejak 30 November 2026.</li>
          <li>Angka kedua (major): naik pada hari dengan {MAJOR_FROM} pembaruan atau lebih, lalu angka ketiga kembali ke 0.</li>
          <li>Angka ketiga (minor): naik pada hari dengan kurang dari {MAJOR_FROM} pembaruan.</li>
        </ul>
      </details>
    </div>
  );
}
