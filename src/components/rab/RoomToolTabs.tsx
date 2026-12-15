'use client';

/**
 * Revisi 15 Des: tab ikon di kartu Edit Ruangan/Area. Semua ikon tetap sebaris di atas (tab biasa); tab aktif disorot
 * dan isinya tampil di bawah deretan ikon. Klik tab aktif lagi = tutup. Satu tab terbuka sekaligus.
 */
import React from 'react';

export interface RoomToolTab {
  id: string;
  title: string;
  icon: React.ReactNode;
  /** Badge kecil di tombol ikon (mis. jumlah pintu). */
  badge?: number | string;
  content: React.ReactNode;
}

export function RoomToolTabs({ tabs, open, onOpen, testId = 'room-tool-tabs' }: { tabs: RoomToolTab[]; open: string | null; onOpen: (id: string | null) => void; testId?: string }) {
  const cur = tabs.find((t) => t.id === open) || null;
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      {/* Revisi 15 Des malam: ikon tetap sebaris di atas seperti tab biasa; isi tab terbuka di bawahnya. */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2" role="tablist">
        {tabs.map((t) => {
          const on = t.id === open;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={on ? `room-tab-panel-${t.id}` : undefined}
              title={t.title}
              aria-label={t.title}
              onClick={() => onOpen(on ? null : t.id)}
              data-testid={`room-tab-${t.id}`}
              className={`relative grid h-10 w-10 place-items-center rounded-control border-[1.5px] [&_svg]:h-[18px] [&_svg]:w-[18px] ${
                on ? 'border-primary bg-primary-soft text-slate-900 ring-2 ring-primary/40' : 'border-slate-200 bg-white text-slate-700 hover:border-primary hover:bg-primary-soft'
              }`}
            >
              {t.icon}
              {t.badge != null && t.badge !== 0 && t.badge !== '' && (
                <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-primary px-1 text-[0.625rem] font-bold leading-none text-primary-fg">{t.badge}</span>
              )}
            </button>
          );
        })}
      </div>
      {cur && (
        <div id={`room-tab-panel-${cur.id}`} role="tabpanel" className="flex flex-col gap-2" data-testid={`room-tab-panel-${cur.id}`}>
          <div className="text-sm font-bold text-slate-900">{cur.title}</div>
          <div className="flex flex-col gap-2">{cur.content}</div>
        </div>
      )}
    </div>
  );
}
