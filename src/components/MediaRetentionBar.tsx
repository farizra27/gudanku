'use client';

import React, { useEffect, useState } from 'react';
import { Clock, Download, Info } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import {
  describeCountdown,
  downloadMedia,
  mediaDownloadName,
  registerMediaView,
  RETENTION_NOTE,
  type MediaRef,
} from '@/lib/mediaRetention';
import type { MediaRetentionLog } from '@/types/database';

/**
 * Notulen 8.1: bar di pratinjau media NON-produk: tombol Download + keterangan retensi 24 jam.
 * Membuka pratinjau = "dilihat" (dicatat). Bila yang melihat OWNER, hitung mundur 24 jam dimulai.
 */
export function MediaRetentionBar({
  media,
  src,
  title,
  tone = 'light',
}: {
  media: MediaRef;
  src: string;
  title?: string;
  tone?: 'light' | 'dark';
}) {
  const { activeUser, notify } = useAppData();
  const [log, setLog] = useState<MediaRetentionLog | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void registerMediaView(media, src, activeUser)
      .then((l) => alive && setLog(l))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media.table, media.recordId, media.column, src, activeUser?.user_id]);

  const countdown = describeCountdown(log);
  const dark = tone === 'dark';

  return (
    <div
      className={`flex flex-col gap-2 rounded-control p-2.5 text-xs sm:flex-row sm:items-center sm:justify-between ${
        dark ? 'bg-white/10 text-white/85' : 'border border-slate-200 bg-slate-50 text-slate-600'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex min-w-0 items-start gap-1.5">
        <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          {RETENTION_NOTE}.
          {countdown && (
            <span className={`ml-1 inline-flex items-center gap-1 font-semibold ${dark ? 'text-primary' : 'text-red-700'}`}>
              <Clock aria-hidden="true" className="h-3 w-3" /> Terhapus {countdown}.
            </span>
          )}
        </span>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            setLog(await registerMediaView(media, src, activeUser));
            await downloadMedia(src, mediaDownloadName(media, src, title));
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Gagal mengunduh media', 'error');
          } finally {
            setBusy(false);
          }
        }}
        className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-control bg-primary px-3.5 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
      >
        <Download className="h-4 w-4" /> {busy ? 'Mengunduh...' : 'Download'}
      </button>
    </div>
  );
}
