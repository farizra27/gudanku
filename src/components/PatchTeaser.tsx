'use client';

/** Satu baris "Versi x.y.z" di beranda: muncul saat ada pembaruan yang belum dibuka di perangkat ini. */
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Sparkles, X } from 'lucide-react';
import { markPatchSeen, seenPatch } from '@/lib/patchSeen';

export function PatchTeaser() {
  const [now, setNow] = useState<{ version: string; date: string; title: string; n: number } | null>(null);
  useEffect(() => {
    let alive = true;
    // Riwayatnya panjang: dimuat belakangan supaya beranda tidak ikut berat.
    void Promise.all([import('@/lib/patchNotes'), import('@/lib/patchNotes.data')]).then(([{ patchDays }, { PATCH_ENTRIES }]) => {
      const d = patchDays(PATCH_ENTRIES)[0];
      if (alive && d && seenPatch() !== d.version) setNow({ version: d.version, date: d.date, title: d.entries[0].title, n: d.entries.length });
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!now) return null;
  return (
    <div className="flex items-center gap-1 rounded-card border border-slate-200 bg-white pl-3 pr-1 shadow-sm" data-testid="patch-teaser">
      <Link href="/settings/patch-note" className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 text-sm text-slate-700">
        <Sparkles className="h-4 w-4 shrink-0 text-slate-900" aria-hidden />
        <b className="shrink-0 tabular-nums text-slate-900">Versi {now.version}</b>
        <span className="min-w-0 truncate">{now.title}{now.n > 1 ? ` dan ${now.n - 1} pembaruan lain` : ''}</span>
      </Link>
      <button
        type="button"
        aria-label="Tutup info versi"
        onClick={() => {
          markPatchSeen(now.version);
          setNow(null);
        }}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-slate-400 hover:text-slate-700"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
