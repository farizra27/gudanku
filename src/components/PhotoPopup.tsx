'use client';

import React from 'react';
import { ImageOff, X } from 'lucide-react';
import { MediaRetentionBar } from '@/components/MediaRetentionBar';
import type { MediaRef } from '@/lib/mediaRetention';

/** Pop-up foto barang (foto SKU Master Aset / foto Material).
 *  Notulen 8.1: bila `media` diisi (mis. foto barang rusak = media NON-produk) tampil Download + info retensi 24 jam. */
export function PhotoPopup({
  photo,
  title,
  subtitle,
  onClose,
  media,
}: {
  photo: string | null | undefined;
  title: string;
  subtitle?: string;
  onClose: () => void;
  media?: MediaRef | null;
}) {
  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/70 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Foto ${title}`}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto flex w-full max-w-md flex-col gap-3 rounded-card bg-white p-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-slate-900">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button type="button" aria-label="Tutup" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        {photo ? (
          <>
            <img src={photo} alt={title} className="max-h-[60dvh] w-full rounded-control bg-slate-100 object-contain" />
            {media && <MediaRetentionBar media={media} src={photo} title={title} />}
          </>
        ) : (
          <div className="grid h-48 place-items-center rounded-control bg-slate-100 text-sm text-slate-500">
            <div className="flex flex-col items-center gap-2">
              <ImageOff className="h-8 w-8" />
              Belum ada foto untuk barang ini.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
