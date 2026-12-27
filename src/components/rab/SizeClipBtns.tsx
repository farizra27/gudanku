'use client';
/** 27 Des: salin & tempel ukuran (bentuk) ruangan. */
import React from 'react';
import { ClipboardPaste, Ruler } from 'lucide-react';
import { copySize, onSizeChange, parseSize, pasteSize, readSize, sizeText, type SizeClip } from '@/lib/rab/rabRoomSize';
import type { RabRoom, RabSiteModel } from '@/types/rab';

export function useSizeClip(): SizeClip | null {
  const raw = React.useSyncExternalStore(onSizeChange, readSize, () => null);
  return React.useMemo(() => parseSize(raw), [raw]);
}

const btn = 'inline-flex min-h-[32px] items-center gap-1.5 rounded-control border-[1.5px] border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 [&_svg]:h-3.5 [&_svg]:w-3.5';

/** Baris tombol di form Edit Ruangan. */
export function SizeClipRow({ site, room, onSite }: { site: RabSiteModel; room: RabRoom; onSite: (s: RabSiteModel) => void }) {
  const clip = useSizeClip();
  const mine = clip?.id === room.id;
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="size-clip">
      <button type="button" className={btn} onClick={() => copySize(site, room.id)} title="Salin bentuk & ukuran ruangan ini, berapa pun jumlah sisinya" data-testid="size-copy">
        <Ruler /> {mine ? 'Ukuran tersalin' : 'Salin ukuran'}
      </button>
      {clip && !mine && (
        <button type="button" className={btn} onClick={() => onSite(pasteSize(site, room.id, clip))} title="Nama, bukaan, dan pengaturan ruangan ini tetap" data-testid="size-paste">
          <ClipboardPaste /> Tempel ukuran {clip.name} ({sizeText(clip)})
        </button>
      )}
    </div>
  );
}

/** Tombol melayang di samping ruangan yang dipilih di denah. */
export function SizeClipFloat({ site, room, cls, onSite, onMsg }: { site: RabSiteModel; room: RabRoom; cls: string; onSite: (s: RabSiteModel) => void; onMsg: (t: string) => void }) {
  const clip = useSizeClip();
  const can = clip && clip.id !== room.id;
  return (
    <>
      <button
        type="button"
        className={cls}
        onClick={() => {
          const c = copySize(site, room.id);
          if (c) onMsg(`Ukuran ${c.name} disalin (${sizeText(c)}). Klik ruangan lain, lalu Tempel Ukuran.`);
        }}
        title="Salin ukuran & bentuk ruangan ini"
        aria-label={`Salin ukuran ${room.name}`}
        data-testid="size-copy-float"
      >
        <Ruler className="h-4 w-4" />
      </button>
      {can && (
        <button
          type="button"
          className={`${cls} ring-2 ring-primary`}
          onClick={() => {
            onSite(pasteSize(site, room.id, clip));
            onMsg(`${room.name} memakai ukuran ${clip.name} (${sizeText(clip)}).`);
          }}
          title={`Tempel ukuran ${clip.name} (${sizeText(clip)})`}
          aria-label={`Tempel ukuran ${clip.name} ke ${room.name}`}
          data-testid="size-paste-float"
        >
          <ClipboardPaste className="h-4 w-4" />
        </button>
      )}
    </>
  );
}
