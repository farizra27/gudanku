'use client';

/** DWG Notulen 01 T6b: modal pengaturan layer sebelum PDF denah dibuat (kombinasi filter Tampilan & Tampilkan). */
import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { floorsOf, viewSite } from '@/lib/rab/rabPlan';
import { planPdf, type PdfExtra, type PdfViewOpts } from '@/lib/rab/rabPdf';
import type { BeamFilter } from '@/lib/rab/rabStructure';
import type { RabSiteModel } from '@/types/rab';
import { btnGhostSm, btnPrimary } from './RabUi';

const chip = (on: boolean) =>
  `inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${
    on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
  }`;

const BEAM: { k: BeamFilter; label: string }[] = [
  { k: 'SLOOF', label: 'Sloof' },
  { k: 'BALOK', label: 'Balok struktur lantai' },
  { k: 'RING', label: 'Ring balok atap' },
];
const EXTRA: { k: PdfExtra; label: string }[] = [
  { k: 'CAKAR', label: 'Cakar Ayam' },
  { k: 'KOLOM', label: 'Kolom Induk / Praktis' },
  { k: 'GANTUNG', label: 'Balok Gantung' },
  { k: 'BERSIH', label: 'Bersih' },
  { k: 'NO_PEIL', label: 'Sembunyikan Peil' },
  { k: 'NO_STAIR_IND', label: 'Sembunyikan Indikator Tangga' },
  { k: 'PLINT', label: 'Plint' },
  { k: 'LISTRIK', label: 'Kabel Listrik' },
  { k: 'PIPA', label: 'Pipa otomatis' },
];

export function PdfDownloadModal({
  site,
  title,
  floor,
  initial,
  onClose,
}: {
  site: RabSiteModel;
  title: string;
  floor: number;
  initial: PdfViewOpts;
  onClose: () => void;
}) {
  const floors = floorsOf(site);
  const [o, setO] = useState<PdfViewOpts>(initial);
  const [scope, setScope] = useState<'THIS' | 'ALL'>('THIS');
  const [err, setErr] = useState('');
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(site.rooms.filter((r) => r.view_hidden || r.export_hidden).map((r) => r.id)));
  const pdfSite = { ...site, rooms: site.rooms.map((r) => ({ ...r, export_hidden: hidden.has(r.id) || undefined, view_hidden: undefined })) };
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const run = () => {
    try {
      const bytes = planPdf(viewSite(pdfSite, 'export'), title, scope === 'ALL' ? floors : [floor], o);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `Denah ${title}.pdf`.replace(/[\\/:*?"<>|]/g, '-');
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal membuat PDF.');
    }
  };

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/50 p-3" role="dialog" aria-modal="true" aria-label="Pengaturan layer PDF" data-testid="pdf-modal">
      <div className="flex w-full max-w-lg flex-col gap-3 rounded-sheet bg-white p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Unduh PDF · pengaturan layer</h3>
          <button type="button" className={btnGhostSm} onClick={onClose} aria-label="Tutup">
            <X />
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">Warna cetak</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Warna cetak">
            <button type="button" role="radio" aria-checked={!o.mono} className={chip(!o.mono)} data-testid="pdf-color" onClick={() => setO({ ...o, mono: false })}>
              Berwarna
            </button>
            <button type="button" role="radio" aria-checked={!!o.mono} className={chip(!!o.mono)} data-testid="pdf-mono" onClick={() => setO({ ...o, mono: true })}>
              Hitam-putih
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">Tampilan</span>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={chip(o.viewStair)} aria-pressed={o.viewStair} data-testid="pdf-view-stair" onClick={() => setO({ ...o, viewStair: !o.viewStair })}>
              View Tangga
            </button>
            <button type="button" className={chip(o.viewRoom)} aria-pressed={o.viewRoom} data-testid="pdf-view-room" onClick={() => setO({ ...o, viewRoom: !o.viewRoom })}>
              View Ruangan
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">Tampilkan</span>
          <div className="flex flex-wrap gap-1.5">
            {BEAM.map((b) => (
              <button key={b.k} type="button" className={chip(o.beam.includes(b.k))} aria-pressed={o.beam.includes(b.k)} onClick={() => setO({ ...o, beam: toggle(o.beam, b.k) })}>
                {b.label}
              </button>
            ))}
            {EXTRA.map((b) => (
              <button key={b.k} type="button" className={chip(o.extra.includes(b.k))} aria-pressed={o.extra.includes(b.k)} onClick={() => setO({ ...o, extra: toggle(o.extra, b.k) })}>
                {b.label}
              </button>
            ))}
            <button type="button" className={chip(!o.beam.length && !o.extra.length)} data-testid="pdf-normal" onClick={() => setO({ ...o, beam: [], extra: [] })}>
              Normal
            </button>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={o.showStruct} onChange={(e) => setO({ ...o, showStruct: e.target.checked })} className="h-4 w-4 accent-primary" /> Kolom &amp; cakar ayam
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={o.dims} onChange={(e) => setO({ ...o, dims: e.target.checked })} className="h-4 w-4 accent-primary" /> Garis dimensi
          </label>
        </div>

        {site.rooms.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-500">Ruangan yang dicetak</span>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-auto" data-testid="pdf-rooms">
              {site.rooms.filter((r) => scope === 'ALL' || (r.floor ?? 1) === floor).map((r) => (
                <button key={r.id} type="button" className={chip(!hidden.has(r.id))} aria-pressed={!hidden.has(r.id)} onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })}>
                  {r.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {floors.length > 1 && (
          <div className="flex gap-1.5" role="radiogroup" aria-label="Lantai">
            <button type="button" role="radio" aria-checked={scope === 'THIS'} className={chip(scope === 'THIS')} onClick={() => setScope('THIS')}>
              Lantai {floor}
            </button>
            <button type="button" role="radio" aria-checked={scope === 'ALL'} className={chip(scope === 'ALL')} onClick={() => setScope('ALL')}>
              Semua lantai
            </button>
          </div>
        )}

        {err && <p className="text-xs font-semibold text-red-600">{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhostSm} onClick={onClose}>
            Batal
          </button>
          <button type="button" className={btnPrimary} onClick={run} data-testid="pdf-generate">
            <Download /> Unduh PDF
          </button>
        </div>
      </div>
    </div>
  );
}
