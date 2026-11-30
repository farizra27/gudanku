'use client';

import React, { useEffect, useRef, useState } from 'react';
import SignatureCanvas from 'react-signature-canvas';
import { PenTool, Eraser } from 'lucide-react';

interface SignaturePadBoxProps {
  onChange: (dataUrl: string) => void;
  resetSignal?: number;
}

export function SignaturePadBox({ onChange, resetSignal = 0 }: SignaturePadBoxProps) {
  const sigRef = useRef<SignatureCanvas | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasWidth, setCanvasWidth] = useState(340);
  const [hasStroke, setHasStroke] = useState(false);

  useEffect(() => {
    const updateWidth = () => {
      if (containerRef.current) {
        setCanvasWidth(Math.max(260, Math.floor(containerRef.current.clientWidth)));
      }
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  useEffect(() => {
    if (sigRef.current) {
      sigRef.current.clear();
      setHasStroke(false);
      onChange('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  const handleClear = () => {
    sigRef.current?.clear();
    setHasStroke(false);
    onChange('');
  };

  const handleEnd = () => {
    if (sigRef.current && !sigRef.current.isEmpty()) {
      setHasStroke(true);
      onChange(sigRef.current.toDataURL('image/png'));
    }
  };

  const handleQuickDemoSign = () => {
    const pad = sigRef.current;
    if (!pad) return;
    const canvas = pad.getCanvas();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    pad.clear();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(35, 95);
    ctx.bezierCurveTo(70, 30, 115, 115, 145, 55);
    ctx.bezierCurveTo(170, 20, 195, 105, 240, 68);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(35, 110);
    ctx.quadraticCurveTo(145, 98, 250, 108);
    ctx.stroke();
    setHasStroke(true);
    onChange(pad.toDataURL('image/png'));
  };

  return (
    <div ref={containerRef} className="overflow-hidden rounded-control border border-slate-300 bg-[#fff]">
      <div className="relative">
        <SignatureCanvas
          ref={sigRef}
          penColor="#0f172a"
          onEnd={handleEnd}
          canvasProps={{
            width: canvasWidth,
            height: 145,
            className: 'block w-full touch-none cursor-crosshair',
            'aria-label': 'Kanvas tanda tangan digital',
          }}
        />
        {!hasStroke && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
            Tanda tangan di sini (sentuh / geser)
          </div>
        )}
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-2.5 py-1.5">
        <button
          type="button"
          onClick={handleQuickDemoSign}
          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200/70"
        >
          <PenTool className="h-3.5 w-3.5" /> Isi TTD Cepat
        </button>
        <button
          type="button"
          onClick={handleClear}
          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold text-slate-600 hover:bg-slate-200/70"
        >
          <Eraser className="h-3.5 w-3.5" /> Hapus TTD
        </button>
      </div>
    </div>
  );
}
