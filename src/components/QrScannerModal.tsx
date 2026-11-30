'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, Camera, QrCode, Wrench, Package } from 'lucide-react';
import type { AssetRecord, MaterialRecord } from '@/types/database';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  assets: AssetRecord[];
  materials: MaterialRecord[];
  onScanned: (code: string) => void;
}

export function QrScannerModal({
  open,
  onClose,
  assets,
  materials,
  onScanned,
}: QrScannerModalProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);

  useEffect(() => {
    if (!open) {
      setCameraActive(false);
      setCameraError(null);
      setManualCode('');
    }
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => undefined);
        scannerRef.current = null;
      }
    };
  }, [open]);

  if (!open) return null;

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore stop errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  const handleStartCamera = async () => {
    setCameraError(null);
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const instance = new Html5Qrcode('gudanku-html5-qr-reader');
      scannerRef.current = instance;
      setCameraActive(true);
      await instance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void stopCamera();
          onScanned(decodedText.trim());
          onClose();
        },
        () => undefined
      );
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Kamera tidak tersedia. Gunakan scan gambar, input manual, atau stiker cepat.'
      );
    }
  };

  const handleFileScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const temp = new Html5Qrcode('gudanku-html5-qr-file-tmp');
      const decoded = await temp.scanFile(file, true);
      temp.clear();
      onScanned(decoded.trim());
      onClose();
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Gagal membaca kode QR dari file gambar.'
      );
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    void stopCamera();
    onScanned(manualCode.trim().toUpperCase());
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3"
      onClick={() => {
        void stopCamera();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pemindai QR Aset dan Material"
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-card bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Pemindai QR / Barcode</h2>
            <p className="text-xs text-slate-500">
              Pindai stiker kode aset (AST-...) atau label rak material (MAT-...)
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup pemindai QR"
            onClick={() => {
              void stopCamera();
              onClose();
            }}
            className="grid h-10 w-10 place-items-center rounded-control border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-4 overflow-y-auto p-5">
          {/* html5-qrcode container */}
          <div className="relative overflow-hidden rounded-control bg-brand text-white">
            <div id="gudanku-html5-qr-reader" className="min-h-[200px] w-full" />
            <div id="gudanku-html5-qr-file-tmp" className="hidden" />
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900/90 p-4 text-center">
                <p className="text-xs text-slate-300">
                  Aktifkan kamera HP/laptop untuk memindai QR Code secara langsung.
                </p>
                <button
                  type="button"
                  onClick={() => void handleStartCamera()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-control bg-primary px-4 py-2 text-sm font-bold text-primary-fg hover:bg-primary-hover"
                >
                  <Camera className="h-4 w-4" /> Aktifkan Kamera
                </button>
                {cameraError && <p className="text-xs text-red-300">{cameraError}</p>}
              </div>
            )}
          </div>

          {/* Upload QR image fallback */}
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-control border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
              <QrCode className="h-4 w-4" />
              Scan dari Foto/Gambar
              <input type="file" accept="image/*" onChange={(e) => void handleFileScan(e)} className="hidden" />
            </label>
            <span className="text-xs text-slate-500">Didukung oleh html5-qrcode</span>
          </div>

          {/* Manual Input */}
          <form onSubmit={handleManualSubmit} className="flex flex-col gap-1.5">
            <label htmlFor="qr-manual-code-input" className="text-xs font-bold text-slate-700">
              Input Kode QR Manual
            </label>
            <div className="flex gap-2">
              <input
                id="qr-manual-code-input"
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Contoh: AST-CKL-001 atau MAT-CTR-001"
                className="min-h-[44px] flex-1 rounded-control border border-slate-300 px-3 text-sm"
              />
              <button
                type="submit"
                className="min-h-[44px] rounded-control bg-brand px-4 text-sm font-bold text-white hover:bg-slate-800"
              >
                Gunakan
              </button>
            </div>
          </form>

          {/* Quick-Pick Chips */}
          <div>
            <div className="mb-2 text-xs font-bold text-slate-700">
              Simulasi Cepat Pindai Stiker Terdaftar:
            </div>
            <div className="grid grid-cols-2 gap-2">
              {assets.slice(0, 6).map((a) => (
                <button
                  key={a.asset_id}
                  type="button"
                  onClick={() => {
                    void stopCamera();
                    onScanned(a.asset_id);
                    onClose();
                  }}
                  className="flex flex-col items-start rounded-control border border-slate-200 bg-slate-50 p-2.5 text-left hover:border-primary hover:bg-primary-soft"
                >
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-slate-900">
                    <Wrench className="h-3.5 w-3.5 text-primary-ink" /> {a.asset_id}
                  </span>
                  <span className="truncate text-xs text-slate-600">{a.asset_name}</span>
                </button>
              ))}
              {materials.slice(0, 6).map((m) => (
                <button
                  key={m.material_id}
                  type="button"
                  onClick={() => {
                    void stopCamera();
                    onScanned(m.material_id);
                    onClose();
                  }}
                  className="flex flex-col items-start rounded-control border border-slate-200 bg-slate-50 p-2.5 text-left hover:border-blue-400 hover:bg-blue-50"
                >
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-slate-900">
                    <Package className="h-3.5 w-3.5 text-blue-600" /> {m.material_id}
                  </span>
                  <span className="truncate text-xs text-slate-600">{m.material_name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
