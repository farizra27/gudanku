'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Printer, MapPin, Copy } from 'lucide-react';

interface QrStickerModalProps {
  open: boolean;
  onClose: () => void;
  code: string;
  title: string;
  subtitle?: string;
  location?: string;
}

export function QrStickerModal({
  open,
  onClose,
  code,
  title,
  subtitle,
  location,
}: QrStickerModalProps) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !code) return;
    QRCode.toDataURL(code, { width: 220, margin: 1 })
      .then((url) => setQrUrl(url))
      .catch(() => setQrUrl(''));
  }, [open, code]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Stiker QR ${code}`}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto rounded-card bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">Stiker Kode QR</h2>
          <button
            type="button"
            aria-label="Tutup stiker QR"
            onClick={onClose}
            className="grid h-10 w-10 place-items-center rounded-control border border-slate-200 text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5">
          <div
            id="printable-qr-sticker"
            className="flex flex-col items-center gap-1.5 rounded-card border-2 border-dashed border-slate-800 bg-white p-5 text-center"
          >
            <div className="text-[0.6875rem] font-bold tracking-widest text-brand">
              GUDANKU KONSTRUKSI
            </div>
            {qrUrl && (
              <img src={qrUrl} alt={`QR Code ${code}`} className="h-44 w-44 object-contain" />
            )}
            <div className="font-mono text-lg font-bold text-slate-950">{code}</div>
            <div className="text-sm font-bold text-slate-900">{title}</div>
            {subtitle && <div className="text-xs text-slate-500">{subtitle}</div>}
            {location && (
              <div className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                <MapPin className="h-3.5 w-3.5" /> {location}
              </div>
            )}
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(code).catch(() => undefined);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-control border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700"
            >
              <Copy className="h-4 w-4" /> {copied ? 'Tersalin!' : 'Salin Kode'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-control bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
            >
              <Printer className="h-4 w-4" /> Cetak Stiker
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
