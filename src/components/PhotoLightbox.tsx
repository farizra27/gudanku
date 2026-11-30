'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { MediaRetentionBar } from '@/components/MediaRetentionBar';
import type { MediaRef } from '@/lib/mediaRetention';

export function isVideoSrc(src: string): boolean {
  return src.startsWith('data:video') || /\.(mp4|mov|webm|m4v)(\?|$)/i.test(src);
}

/**
 * Notulen 8: foto bukti / nota dibuka layar penuh (lightbox). Ketuk di mana saja atau tombol X untuk menutup.
 * Notulen 8.1: juga memutar video; bila `media` diisi (media NON-produk) tampil tombol Download +
 * keterangan retensi 24 jam, dan membuka lightbox dicatat sebagai "dilihat".
 */
export function PhotoLightbox({
  src,
  title,
  onClose,
  media,
}: {
  src: string | null;
  title?: string;
  onClose: () => void;
  media?: MediaRef | null;
}) {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, onClose]);
  if (!src) return null;
  const isVideo = isVideoSrc(src);
  const isImage = !isVideo && (src.startsWith('data:image') || /\.(png|jpe?g|webp|gif|heic)(\?|$)/i.test(src) || src.startsWith('blob:'));
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Foto layar penuh'}
      className="fixed inset-0 z-[96] flex flex-col bg-black/95"
      onClick={onClose}
    >
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
        <span className="truncate text-sm font-semibold">{title || (isVideo ? 'Video' : 'Foto')}</span>
        <button type="button" aria-label="Tutup" onClick={onClose} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-2">
        {isVideo ? (
          <video src={src} controls playsInline autoPlay className="max-h-full max-w-full" onClick={(e) => e.stopPropagation()} />
        ) : isImage ? (
          <img src={src} alt={title || 'Foto'} className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
        ) : (
          <iframe src={src} title={title || 'Dokumen'} className="h-full w-full rounded bg-white" onClick={(e) => e.stopPropagation()} />
        )}
      </div>
      {media && (
        <div className="px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1">
          <MediaRetentionBar media={media} src={src} title={title} tone="dark" />
        </div>
      )}
      {!media && <div className="pb-[max(0.5rem,env(safe-area-inset-bottom))]" />}
    </div>
  );
}
