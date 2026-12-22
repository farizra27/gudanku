'use client';

/** Update 22 Des malam: unduh model 3D seluruh bangunan untuk SketchUp / Blender (GLB atau DAE). */
import React, { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { downloadBlob } from '@/lib/rab/xlsxWriter';
import type { RabSiteModel } from '@/types/rab';
import type { Export3DOpts, Format3D } from './dwg3dExport';
import { btnGhostSm, btnPrimary } from './RabUi';

const FORMATS: { k: Format3D; label: string; note: string }[] = [
  { k: 'GLB', label: 'GLB', note: 'Blender dan SketchUp 2024 ke atas. Lengkap dengan tekstur, warna cat, dan titik lampu.' },
  { k: 'DAE', label: 'DAE', note: 'SketchUp versi lama. Warna cat dan material saja, tanpa tekstur dan lampu.' },
];
const PARTS: { k: 'furn' | 'truss' | 'road'; label: string }[] = [
  { k: 'furn', label: 'Perabot, sanitasi & lampu' },
  { k: 'truss', label: 'Rangka atap' },
  { k: 'road', label: 'Jalan' },
];
const chip = (on: boolean) =>
  `inline-flex min-h-[32px] items-center rounded-full border px-3 text-xs font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;
const size = (b: number) => (b < 1e6 ? `${Math.round(b / 1e3)} KB` : `${(b / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB`);

export function Export3DModal({ site, title, onClose }: { site: RabSiteModel; title: string; onClose: () => void }) {
  const [o, setO] = useState<Export3DOpts>({ format: 'GLB', furn: true, truss: false, road: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const run = async () => {
    setBusy(true);
    setErr('');
    setDone('');
    try {
      const { export3D } = await import('./dwg3dExport');
      const r = await export3D(site, title, o);
      if (!open.current) return;
      downloadBlob(r.blob, r.name);
      setDone(`${r.name} terunduh (${size(r.blob.size)}).`);
    } catch (e) {
      console.error('[Ekspor 3D] gagal', e);
      if (open.current) setErr(e instanceof Error ? e.message : 'Gagal membuat file 3D.');
    } finally {
      if (open.current) setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/50 p-3" role="dialog" aria-modal="true" aria-label="Unduh 3D" data-testid="export3d-modal">
      <div className="flex w-full max-w-lg flex-col gap-3 rounded-sheet bg-white p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Unduh 3D · SketchUp & Blender</h3>
          <button type="button" className={btnGhostSm} onClick={onClose} aria-label="Tutup">
            <X />
          </button>
        </div>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Format file">
          {FORMATS.map((f) => (
            <button
              key={f.k}
              type="button"
              role="radio"
              aria-checked={o.format === f.k}
              disabled={busy}
              onClick={() => { setO({ ...o, format: f.k }); setDone(''); }}
              className={`flex items-start gap-3 rounded-card border p-3 text-left ${o.format === f.k ? 'border-primary bg-primary/10' : 'border-slate-200 hover:bg-slate-50'}`}
              data-testid={`export3d-${f.k}`}
            >
              <b className="w-10 shrink-0 text-sm text-slate-900">{f.label}</b>
              <span className="text-xs text-slate-600">{f.note}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-600">Sertakan</span>
          {PARTS.map((p) => (
            <button key={p.k} type="button" aria-pressed={o[p.k]} disabled={busy} onClick={() => { setO({ ...o, [p.k]: !o[p.k] }); setDone(''); }} className={chip(o[p.k])} data-testid={`export3d-${p.k}`}>
              {p.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          Isinya seluruh bangunan, semua lantai, dalam satuan meter dan dikelompokkan per lantai. {o.format === 'GLB' ? 'Blender: File › Import › glTF 2.0. SketchUp: File › Import.' : 'SketchUp: File › Import, pilih tipe COLLADA (.dae).'}
        </p>
        {err && (
          <p className="text-xs font-semibold text-red-600" role="alert">
            {err}
          </p>
        )}
        {done && (
          <p className="text-xs font-semibold text-emerald-700" role="status" data-testid="export3d-done">
            {done}
          </p>
        )}
        <button type="button" className={btnPrimary} onClick={() => void run()} disabled={busy} data-testid="export3d-run">
          <Download /> {busy ? 'Menyiapkan file 3D…' : `Unduh ${o.format}`}
        </button>
      </div>
    </div>
  );
}
