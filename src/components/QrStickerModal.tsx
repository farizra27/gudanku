'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Printer, MapPin, Copy, Download } from 'lucide-react';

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

  /** Notulen 10: unduh stiker (QR + kode + nama) sebagai PNG — 1 ID = 1 QR. */
  const downloadPng = async () => {
    try {
      const big = await QRCode.toDataURL(code, { width: 600, margin: 2 });
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('QR gagal dimuat'));
        img.src = big;
      });
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 820;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas tidak tersedia');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('GUDANKU KONSTRUKSI', 320, 44);
      ctx.drawImage(img, 20, 60, 600, 600);
      ctx.font = 'bold 40px monospace';
      ctx.fillText(code, 320, 712);
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(title.length > 40 ? `${title.slice(0, 39)}…` : title, 320, 756);
      if (subtitle) {
        ctx.font = '22px sans-serif';
        ctx.fillStyle = '#475569';
        ctx.fillText(subtitle.length > 48 ? `${subtitle.slice(0, 47)}…` : subtitle, 320, 792);
      }
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `QR-${code}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      /* abaikan: tombol Cetak tetap tersedia */
    }
  };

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

          <div className="mt-4 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(code).catch(() => undefined);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700"
            >
              <Copy className="h-4 w-4" /> {copied ? 'Tersalin!' : 'Salin'}
            </button>
            <button
              type="button"
              onClick={() => void downloadPng()}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700"
            >
              <Download className="h-4 w-4" /> Unduh
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-control bg-primary px-3 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
            >
              <Printer className="h-4 w-4" /> Cetak
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
