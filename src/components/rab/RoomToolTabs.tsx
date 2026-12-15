'use client';

/**
 * Revisi 15 Des: tab ikon di kartu Edit Ruangan/Area. Tab tertutup = tombol ikon berjajar; tab terbuka = ikon + judul
 * dan isinya melebar penuh, tombol ikon setelahnya bergeser ke bawah isi tab. Satu tab terbuka sekaligus.
 */
import React from 'react';
import { ChevronUp } from 'lucide-react';

export interface RoomToolTab {
  id: string;
  title: string;
  icon: React.ReactNode;
  /** Badge kecil di tombol ikon (mis. jumlah pintu). */
  badge?: number | string;
  content: React.ReactNode;
}

export function RoomToolTabs({ tabs, open, onOpen, testId = 'room-tool-tabs' }: { tabs: RoomToolTab[]; open: string | null; onOpen: (id: string | null) => void; testId?: string }) {
  const groups: (RoomToolTab[] | RoomToolTab)[] = [];
  for (const t of tabs) {
    if (t.id === open) groups.push(t);
    else {
      const last = groups[groups.length - 1];
      if (Array.isArray(last)) last.push(t);
      else groups.push([t]);
    }
  }
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      {groups.map((g, gi) =>
        Array.isArray(g) ? (
          <div key={`row-${gi}`} className="flex flex-wrap gap-1.5" role="tablist">
            {g.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={false}
                title={t.title}
                aria-label={t.title}
                onClick={() => onOpen(t.id)}
                data-testid={`room-tab-${t.id}`}
                className="relative grid h-10 w-10 place-items-center rounded-control border-[1.5px] border-slate-200 bg-white text-slate-700 hover:border-primary hover:bg-primary-soft [&_svg]:h-[18px] [&_svg]:w-[18px]"
              >
                {t.icon}
                {t.badge != null && t.badge !== 0 && t.badge !== '' && (
                  <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-primary px-1 text-[0.625rem] font-bold leading-none text-primary-fg">{t.badge}</span>
                )}
              </button>
            ))}
          </div>
        ) : (
          <div key={g.id} className="flex flex-col gap-2 rounded-card border-[1.5px] border-primary/60 bg-white p-2.5" data-testid={`room-tab-panel-${g.id}`}>
            <button
              type="button"
              role="tab"
              aria-selected
              aria-expanded
              onClick={() => onOpen(null)}
              className="flex items-center gap-2 text-left text-sm font-bold text-slate-900 [&_svg]:h-[18px] [&_svg]:w-[18px]"
              data-testid={`room-tab-${g.id}`}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-primary-soft text-slate-800">{g.icon}</span>
              <span className="flex-1">{g.title}</span>
              <ChevronUp className="!h-4 !w-4 text-slate-500" />
            </button>
            <div className="flex flex-col gap-2">{g.content}</div>
          </div>
        ),
      )}
    </div>
  );
}
