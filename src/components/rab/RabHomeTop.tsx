'use client';
/** Bagian atas menu utama RaB.Ku: Total Anggaran Terkelola, Action Hub & Aktifitas Terakhir. */
import React from 'react';
import Link from 'next/link';
import { BadgeCheck, DraftingCompass, FilePlus2, FileSpreadsheet, FolderPlus, PencilLine, Tag, WandSparkles, ReceiptText } from 'lucide-react';
import { timeAgo, type Activity, type ActivityKind } from '@/lib/rab/rabActivity';
import { rp } from './RabUi';

/** Garis naik: jumlah RAB terkumpul dari proyek paling awal sampai terakhir. */
function Spark({ values }: { values: number[] }) {
  const max = values[values.length - 1] || 0;
  if (values.length < 2 || !(max > 0)) return null;
  const at = values.map((v, i): [number, number] => [4 + (i * 108) / (values.length - 1), 52 - (v / max) * 42]);
  const d = at.map(([x, y], i) => {
    if (!i) return `M ${x} ${y}`;
    const [a, b] = at[i - 1];
    const m = (a + x) / 2;
    return `C ${m} ${b} ${m} ${y} ${x} ${y}`;
  });
  const [x, y] = at[at.length - 1];
  return (
    <svg viewBox="0 0 120 60" className="h-14 w-24 shrink-0 sm:h-20 sm:w-44" aria-hidden>
      <defs>
        <linearGradient id="gk-spark" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#FAD000" stopOpacity={0.35} />
          <stop offset="1" stopColor="#FAD000" stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${d.join(' ')} L ${x} 58 L 4 58 Z`} fill="url(#gk-spark)" />
      <path d={d.join(' ')} fill="none" stroke="#FAD000" strokeWidth={2} strokeLinecap="round" />
      <circle cx={x} cy={y} r={3.5} fill="#FAD000" />
    </svg>
  );
}

export function BudgetHero({ total, running, approvedPct, series }: { total: number; running: number; approvedPct: number; series: number[] }) {
  return (
    <section className="flex items-end justify-between gap-3 overflow-hidden rounded-card border border-white/15 bg-[#141414] p-4 text-[#fff] shadow-sm md:p-5" data-testid="budget-hero">
      <div className="min-w-0">
        <h1 className="whitespace-nowrap text-sm font-semibold">Total Anggaran Terkelola (Klien)</h1>
        <div className="mt-1 whitespace-nowrap text-2xl font-bold tabular-nums sm:text-3xl">{rp(total)}</div>
        <div className="mt-3 inline-flex items-center gap-1.5 whitespace-nowrap rounded-control bg-white/15 px-2.5 py-1 text-xs font-medium">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden />
          {running} Proyek Berjalan · {approvedPct}% Disetujui
        </div>
      </div>
      <Spark values={series} />
    </section>
  );
}

export function ActionHub({ masters, onNewProject }: { masters: number; onNewProject: () => void }) {
  const tiles: { label: string; icon: React.ReactNode; href?: string; onClick?: () => void; main?: boolean; id: string }[] = [
    { id: 'baru', label: 'Buat RAB Baru', icon: <FilePlus2 />, href: '/rab?aksi=baru', main: true },
    { id: 'proyek', label: 'Proyek Baru', icon: <FolderPlus />, onClick: onNewProject },
    { id: 'dwg', label: 'DWG Editor', icon: <DraftingCompass />, href: '/rab/dwg' },
    { id: 'impor', label: 'Impor Excel', icon: <FileSpreadsheet />, href: '/rab?aksi=impor' },
    { id: 'pustaka', label: `Pustaka Harga (${masters})`, icon: <Tag />, href: '/rab?aksi=pustaka' },
    { id: 'aturan', label: 'Aturan Saran', icon: <WandSparkles />, href: '/rab?aksi=aturan' },
  ];
  const cls = (main?: boolean) =>
    `flex h-24 w-[6.25rem] shrink-0 flex-col items-center justify-center gap-2 rounded-card border px-2 text-center text-xs font-semibold shadow-sm md:w-auto [&>svg]:h-6 [&>svg]:w-6 ${
      main ? 'border-transparent bg-primary text-primary-fg hover:bg-primary-hover' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
    }`;
  return (
    <section className="flex flex-col gap-2" data-testid="action-hub">
      <h2 className="text-base font-bold text-slate-900">Action Hub</h2>
      <div className="no-scrollbar -mx-3 flex gap-2.5 overflow-x-auto px-3 pb-1 md:mx-0 md:grid md:grid-cols-6 md:px-0">
        {tiles.map((t) =>
          t.href ? (
            <Link key={t.id} href={t.href} className={cls(t.main)} data-testid={`hub-${t.id}`}>
              {t.icon}
              {t.label}
            </Link>
          ) : (
            <button key={t.id} type="button" onClick={t.onClick} className={cls(t.main)} data-testid="project-new">
              {t.icon}
              {t.label}
            </button>
          )
        )}
      </div>
    </section>
  );
}

const KIND: Record<ActivityKind, { icon: React.ReactNode; cls: string }> = {
  PROYEK: { icon: <FolderPlus />, cls: 'bg-slate-100 text-slate-700' },
  RAB_BARU: { icon: <FilePlus2 />, cls: 'bg-amber-50 text-amber-700' },
  RAB_UBAH: { icon: <PencilLine />, cls: 'bg-blue-50 text-blue-700' },
  DENAH: { icon: <DraftingCompass />, cls: 'bg-amber-50 text-amber-700' },
  SETUJU: { icon: <BadgeCheck />, cls: 'bg-emerald-50 text-emerald-700' },
  ADDENDUM: { icon: <ReceiptText />, cls: 'bg-blue-50 text-blue-700' },
  IMPOR: { icon: <FileSpreadsheet />, cls: 'bg-slate-100 text-slate-700' },
};

export function RecentActivity({ list }: { list: Activity[] }) {
  return (
    <section className="flex flex-col gap-2" data-testid="recent-activity">
      <h2 className="text-base font-bold text-slate-900">Aktifitas Terakhir</h2>
      {!list.length ? (
        <p className="rounded-card border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">Belum ada aktifitas.</p>
      ) : (
        <ul className="no-scrollbar -mx-3 flex gap-2.5 overflow-x-auto px-3 pb-1 md:mx-0 md:grid md:grid-cols-2 md:px-0 xl:grid-cols-4">
          {list.map((a) => {
            const body = (
              <>
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-control [&>svg]:h-4.5 [&>svg]:w-4.5 ${KIND[a.kind].cls}`}>{KIND[a.kind].icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2 text-xs text-slate-500">
                    <span className="font-semibold">{a.title}</span>
                    <span className="shrink-0">{timeAgo(a.at)}</span>
                  </span>
                  <b className="block truncate text-sm font-semibold text-slate-900">{a.what}</b>
                  {a.note && <span className="block truncate text-xs text-slate-500">{a.note}</span>}
                </span>
              </>
            );
            const cls = 'flex h-full items-start gap-2.5 rounded-card border border-slate-200 bg-white p-3 shadow-sm';
            return (
              <li key={a.key} className="w-[15.5rem] shrink-0 md:w-auto md:min-w-0" data-testid="activity" data-kind={a.kind}>
                {a.href ? (
                  <Link href={a.href} className={`${cls} hover:bg-slate-50`}>
                    {body}
                  </Link>
                ) : (
                  <div className={cls}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
