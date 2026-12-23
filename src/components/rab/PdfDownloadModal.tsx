'use client';

/**
 * DWG Notulen 01 T6b: modal pengaturan layer sebelum PDF denah dibuat (kombinasi filter Tampilan & Tampilkan).
 * Revisi 24 Des: tampilan baru, bagian Sembunyikan, dan pratinjau halaman yang mengikuti pengaturannya.
 */
import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Eye, FileDown, Footprints, LayoutPanelLeft, PaintBucket, Spline, X, Zap } from 'lucide-react';
import { floorsOf, viewSite } from '@/lib/rab/rabPlan';
import { floorName } from '@/lib/rab/rabFloors';
import { pageFit, pdfLineW, PDF_PAGE, PDF_STROKE, pdfTextH, planPdf, viewPrims, type PdfExtra, type PdfViewOpts } from '@/lib/rab/rabPdf';
import type { BeamFilter } from '@/lib/rab/rabStructure';
import type { RabSiteModel } from '@/types/rab';
import { btnPrimary, btnSecondary, Toggle } from './RabUi';

const BEAM: { k: BeamFilter; label: string }[] = [
  { k: 'SLOOF', label: 'Sloof' },
  { k: 'BALOK', label: 'Balok struktur lantai' },
  { k: 'RING', label: 'Ring balok atap' },
];
const STRUCT: { k: PdfExtra; label: string }[] = [
  { k: 'CAKAR', label: 'Cakar Ayam' },
  { k: 'KOLOM', label: 'Kolom Induk / Praktis' },
  { k: 'GANTUNG', label: 'Balok Gantung' },
  { k: 'PLINT', label: 'Plint' },
];
const HIDE: { k: PdfExtra; label: string }[] = [
  { k: 'NO_STAIR_IND', label: 'Indikator Tangga' },
  { k: 'NO_PEIL', label: 'Peil' },
  { k: 'NO_FURN', label: 'Furniture' },
  { k: 'NO_LISTRIK', label: 'Kelistrikan' },
  { k: 'NO_TOPIAN', label: 'Topian' },
  { k: 'NO_PIPA', label: 'Pemipaan & aksesorisnya' },
];
/** Mode Bersih = tanpa garis as, furniture, kelistrikan & pemipaan (sama dengan kanvas). */
const CLEAN: PdfExtra[] = ['BERSIH', 'NO_FURN', 'NO_LISTRIK', 'NO_PIPA'];
/** Layer yang dinyalakan membatalkan penyembunyiannya, dan sebaliknya. */
const PAIR: [PdfExtra, PdfExtra][] = [
  ['LISTRIK', 'NO_LISTRIK'],
  ['PIPA', 'NO_PIPA'],
];

const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
export function flipExtra(list: PdfExtra[], k: PdfExtra): PdfExtra[] {
  const out = flip(list, k);
  if (!out.includes(k)) return out;
  const other = PAIR.flatMap(([a, b]) => (a === k ? [b] : b === k ? [a] : []));
  return out.filter((x) => !other.includes(x));
}
/** Hide Furniture & Aksesoris / Bersih di kanvas → pilihan Sembunyikan yang setara di PDF. */
export function pdfExtraOf(extra: PdfExtra[]): PdfExtra[] {
  if (!extra.includes('NO_FURN') && !extra.includes('BERSIH')) return extra;
  return [...new Set<PdfExtra>([...extra, 'NO_FURN', ...(extra.includes('LISTRIK') ? [] : (['NO_LISTRIK'] as const)), ...(extra.includes('PIPA') ? [] : (['NO_PIPA'] as const))])];
}

const head = 'text-xs font-semibold text-slate-600';
const chip = (on: boolean) =>
  `inline-flex min-h-[34px] items-center gap-1.5 rounded-control border px-2.5 text-xs font-semibold [&_svg]:h-3.5 [&_svg]:w-3.5 ${on ? 'border-primary bg-primary/20 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`;
const mode = (on: boolean) =>
  `inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-control border px-2 text-xs font-semibold [&_svg]:h-4 [&_svg]:w-4 ${on ? 'border-primary bg-primary/20 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`;

function Segment<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; label: React.ReactNode; testId?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className={head}>{label}</span>
      <div className="flex rounded-control bg-slate-100 p-1" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={value === o.v}
            onClick={() => onChange(o.v)}
            data-testid={o.testId}
            className={`flex min-h-[34px] min-w-0 flex-1 items-center justify-center gap-1.5 truncate rounded-control px-2 text-xs font-semibold ${value === o.v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Satu halaman PDF digambar sebagai SVG dengan skala, tebal garis & huruf yang sama. */
const PagePreview = React.memo(function PagePreview({ site, floor, title, o }: { site: RabSiteModel; floor: number; title: string; o: PdfViewOpts }) {
  const g = useMemo(() => {
    const v = viewPrims(site, floor, o);
    const { sc, X, Y } = pageFit(v.bounds);
    const col = (l: keyof typeof PDF_STROKE) => (o.mono ? '#000000' : PDF_STROKE[l]);
    // Garis sewarna & setebal digabung jadi satu path supaya ringan.
    const paths = new Map<string, { c: string; w: number; dash: boolean; d: string[] }>();
    const texts: { x: number; y: number; s: number; rot: number; c: string; t: string }[] = [];
    const n = (x: number) => x.toFixed(1);
    for (const p of v.prims) {
      if (p.k === 'T') {
        texts.push({ x: X(p.x), y: Y(p.y), s: pdfTextH(p.h, sc), rot: p.rot || 0, c: col(p.layer), t: p.text });
        continue;
      }
      const w = pdfLineW(p.layer, sc) * (p.k === 'L' && p.w ? p.w : 1);
      const dash = p.layer === 'AS' || p.layer === 'PONDASI';
      const key = `${col(p.layer)}|${w.toFixed(2)}|${dash}`;
      const e = paths.get(key) || { c: col(p.layer), w, dash, d: [] };
      if (p.k === 'L') e.d.push(`M${n(X(p.x1))} ${n(Y(p.y1))}L${n(X(p.x2))} ${n(Y(p.y2))}`);
      else {
        const steps = Math.max(8, Math.ceil(Math.abs(p.a1 - p.a0) / 10));
        for (let i = 0; i <= steps; i++) {
          const a = ((p.a0 + ((p.a1 - p.a0) * i) / steps) * Math.PI) / 180;
          e.d.push(`${i ? 'L' : 'M'}${n(X(p.cx + p.r * Math.cos(a)))} ${n(Y(p.cy + p.r * Math.sin(a)))}`);
        }
      }
      paths.set(key, e);
    }
    return { paths: [...paths.values()], texts };
  }, [site, floor, o]);
  const { W, H, M } = PDF_PAGE;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full border border-slate-300 bg-white shadow-sm" role="img" aria-label={`Pratinjau ${title}`} data-testid="pdf-preview">
      <text x={M} y={M - 4} fontSize={12} fontFamily="Helvetica, Arial, sans-serif">
        {title}
      </text>
      {g.paths.map((p, i) => (
        <path key={i} d={p.d.join('')} fill="none" stroke={p.c} strokeWidth={p.w} strokeDasharray={p.dash ? '4 2' : undefined} />
      ))}
      <g fontFamily="Helvetica, Arial, sans-serif" textAnchor="middle">
        {g.texts.map((t, i) => (
          <text key={i} x={t.x} y={t.y + t.s * 0.35} fontSize={t.s} fill={t.c} transform={t.rot ? `rotate(${t.rot} ${t.x} ${t.y})` : undefined}>
            {t.t}
          </text>
        ))}
      </g>
    </svg>
  );
});

export function PdfDownloadModal({ site, title, floor, initial, onClose }: { site: RabSiteModel; title: string; floor: number; initial: PdfViewOpts; onClose: () => void }) {
  const floors = floorsOf(site);
  const [o, setO] = useState<PdfViewOpts>(() => ({ ...initial, extra: pdfExtraOf(initial.extra) }));
  const [scope, setScope] = useState<'THIS' | 'ALL'>('THIS');
  const [err, setErr] = useState('');
  const [page, setPage] = useState(0);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(site.rooms.filter((r) => r.view_hidden || r.export_hidden).map((r) => r.id)));
  const pdfSite = useMemo(() => viewSite({ ...site, rooms: site.rooms.map((r) => ({ ...r, export_hidden: hidden.has(r.id) || undefined, view_hidden: undefined })) }, 'export'), [site, hidden]);
  const list = scope === 'ALL' ? floors : [floor];
  useEffect(() => setPage(scope === 'ALL' ? Math.max(0, floors.indexOf(floor)) : 0), [scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = list[Math.min(page, list.length - 1)] ?? floor;
  const slowO = useDeferredValue(o);
  const slowSite = useDeferredValue(pdfSite);
  const stale = slowO !== o || slowSite !== pdfSite;

  const rooms = site.rooms.filter((r) => scope === 'ALL' || (r.floor ?? 1) === floor);
  const picked = rooms.filter((r) => !hidden.has(r.id)).length;
  const clean = o.extra.includes('BERSIH');
  const layers = o.beam.length + o.extra.filter((k) => STRUCT.some((s) => s.k === k) || k === 'LISTRIK' || k === 'PIPA').length + (o.showStruct ? 1 : 0) + (o.dims ? 1 : 0);
  const setExtra = (extra: PdfExtra[]) => setO({ ...o, extra });
  const setAll = (on: boolean) =>
    setHidden((h) => {
      const n = new Set(h);
      for (const r of rooms) if (on) n.delete(r.id);
        else n.add(r.id);
      return n;
    });

  const run = () => {
    try {
      const bytes = planPdf(pdfSite, title, list, o);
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

  const extraChip = (k: PdfExtra, label: string, icon?: React.ReactNode) => (
    <button key={k} type="button" className={chip(o.extra.includes(k))} aria-pressed={o.extra.includes(k)} onClick={() => setExtra(flipExtra(o.extra, k))} data-testid={`pdf-x-${k}`}>
      {icon} {label}
    </button>
  );
  const check = (on: boolean, label: string, set: (v: boolean) => void) => (
    <label className="inline-flex min-h-[32px] items-center gap-2 text-sm text-slate-800">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="h-4 w-4 accent-primary" /> {label}
    </label>
  );

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/50 p-3" role="dialog" aria-modal="true" aria-label="Unduh PDF" data-testid="pdf-modal">
      <div className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-sheet bg-white shadow-xl lg:max-w-6xl">
        <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-card bg-primary text-primary-fg">
            <FileDown className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-bold leading-tight text-slate-900">Unduh PDF</h3>
            <p className="text-xs text-slate-600">Pengaturan layer &amp; cakupan cetak</p>
          </div>
          <button type="button" className="grid h-10 w-10 shrink-0 place-items-center rounded-control text-slate-600 hover:bg-slate-100" onClick={onClose} aria-label="Tutup">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,27rem)_minmax(0,1fr)] lg:overflow-hidden">
          <div className="order-2 flex flex-col gap-4 p-4 lg:order-1 lg:overflow-y-auto">
            <div className="grid gap-3 sm:grid-cols-2">
              <Segment
                label="Warna cetak"
                value={o.mono ? 'M' : 'C'}
                onChange={(v) => setO({ ...o, mono: v === 'M' })}
                options={[
                  { v: 'C', testId: 'pdf-color', label: 'Berwarna' },
                  { v: 'M', testId: 'pdf-mono', label: 'Hitam-putih' },
                ]}
              />
              {floors.length > 1 && (
                <Segment
                  label="Cakupan lantai"
                  value={scope}
                  onChange={setScope}
                  options={[
                    { v: 'THIS', label: floorName(site, floor), testId: 'pdf-this' },
                    { v: 'ALL', label: 'Semua lantai', testId: 'pdf-all' },
                  ]}
                />
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <span className={head}>Mode tampilan</span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                <button type="button" className={mode(o.viewStair)} aria-pressed={o.viewStair} data-testid="pdf-view-stair" onClick={() => setO({ ...o, viewStair: !o.viewStair })}>
                  <Footprints /> Tangga
                </button>
                <button type="button" className={mode(o.viewRoom)} aria-pressed={o.viewRoom} data-testid="pdf-view-room" onClick={() => setO({ ...o, viewRoom: !o.viewRoom })}>
                  <LayoutPanelLeft /> Ruangan
                </button>
                <button type="button" className={mode(clean)} aria-pressed={clean} data-testid="pdf-clean" onClick={() => setExtra(clean ? o.extra.filter((k) => !CLEAN.includes(k)) : [...new Set([...o.extra.filter((k) => k !== 'LISTRIK' && k !== 'PIPA'), ...CLEAN])])}>
                  <PaintBucket /> Bersih
                </button>
                <button type="button" className={mode(!o.beam.length && !o.extra.length)} data-testid="pdf-normal" onClick={() => setO({ ...o, beam: [], extra: [] })}>
                  <Eye /> Normal
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className={head}>Layer &amp; elemen</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">{layers} aktif</span>
              </div>
              <div className="divide-y divide-slate-200 rounded-card border border-slate-200 bg-slate-50 [&>div]:flex [&>div]:flex-col [&>div]:gap-2 [&>div]:p-3">
                <div>
                  <span className={head}>Struktur</span>
                  <div className="flex flex-wrap gap-1.5">
                    {BEAM.map((b) => (
                      <button key={b.k} type="button" className={chip(o.beam.includes(b.k))} aria-pressed={o.beam.includes(b.k)} onClick={() => setO({ ...o, beam: flip(o.beam, b.k) })}>
                        {b.label}
                      </button>
                    ))}
                    {STRUCT.map((b) => extraChip(b.k, b.label))}
                  </div>
                </div>
                <div>
                  <span className={head}>Kelistrikan &amp; pemipaan</span>
                  <div className="flex flex-wrap gap-1.5">
                    {extraChip('LISTRIK', 'Kabel Listrik', <Zap />)}
                    {extraChip('PIPA', 'Pipa otomatis', <Spline />)}
                  </div>
                </div>
                <div>
                  <span className={head}>Anotasi</span>
                  <div className="grid grid-cols-2 gap-x-3">
                    {check(o.showStruct, 'Kolom & cakar ayam', (v) => setO({ ...o, showStruct: v }))}
                    {check(o.dims, 'Garis dimensi', (v) => setO({ ...o, dims: v }))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5" data-testid="pdf-hide">
              <span className={head}>Sembunyikan</span>
              <div className="grid rounded-card border border-slate-200 px-3 py-1.5 sm:grid-cols-2 sm:gap-x-4">
                {HIDE.map((h) => (
                  <div key={h.k} className="flex min-h-[40px] items-center justify-between gap-2" data-testid={`pdf-hide-${h.k}`}>
                    <span className="text-sm text-slate-800">{h.label}</span>
                    <Toggle checked={o.extra.includes(h.k)} label={`Sembunyikan ${h.label}`} onChange={() => setExtra(flipExtra(o.extra, h.k))} />
                  </div>
                ))}
              </div>
            </div>

            {rooms.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <span className={head}>Ruangan yang dicetak</span>
                  <span className="rounded-full bg-primary/25 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-800">
                    {picked}/{rooms.length} dipilih
                  </span>
                  <button type="button" className="ml-auto min-h-[32px] rounded-control px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100" onClick={() => setAll(picked === 0)} data-testid="pdf-rooms-all">
                    {picked === 0 ? 'Pilih semua' : 'Hapus semua'}
                  </button>
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2" data-testid="pdf-rooms">
                  {rooms.map((r) => {
                    const on = !hidden.has(r.id);
                    return (
                      <label key={r.id} className={`flex min-h-[40px] cursor-pointer items-center gap-2 rounded-control border px-2.5 text-sm ${on ? 'border-primary bg-primary/10 text-slate-900' : 'border-slate-200 bg-white text-slate-600'}`}>
                        <input type="checkbox" checked={on} onChange={() => setHidden((h) => { const n = new Set(h); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} className="h-4 w-4 shrink-0 accent-primary" />
                        <span className="truncate">{r.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="order-1 flex flex-col gap-2 border-b border-slate-200 bg-slate-100 p-4 lg:order-2 lg:overflow-y-auto lg:border-b-0 lg:border-l">
            <div className="flex min-h-[36px] items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">Pratinjau hasil PDF · A3 lanskap</span>
              {list.length > 1 && (
                <span className="flex items-center gap-1 text-xs font-semibold text-slate-700">
                  <button type="button" className="grid h-9 w-9 place-items-center rounded-control border border-slate-200 bg-white disabled:opacity-40" disabled={page <= 0} onClick={() => setPage(page - 1)} aria-label="Halaman sebelumnya">
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="min-w-[7rem] text-center" data-testid="pdf-page">
                    {floorName(site, cur)} ({page + 1}/{list.length})
                  </span>
                  <button type="button" className="grid h-9 w-9 place-items-center rounded-control border border-slate-200 bg-white disabled:opacity-40" disabled={page >= list.length - 1} onClick={() => setPage(page + 1)} aria-label="Halaman berikutnya">
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </span>
              )}
            </div>
            <div className={stale ? 'opacity-60' : undefined}>
              <PagePreview site={slowSite} floor={cur} title={`${title} · Lantai ${cur}`} o={slowO} />
            </div>
          </div>
        </div>

        {err && <p className="px-4 pt-2 text-xs font-semibold text-red-700">{err}</p>}
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-4 py-3">
          <span className="mr-auto text-xs text-slate-600" data-testid="pdf-summary">
            {scope === 'ALL' ? 'Semua lantai' : floorName(site, floor)} · {picked} ruangan · {o.mono ? 'Hitam-putih' : 'Berwarna'}
          </span>
          <button type="button" className={btnSecondary} onClick={onClose}>
            Batal
          </button>
          <button type="button" className={btnPrimary} onClick={run} data-testid="pdf-generate">
            <Download /> Unduh PDF
          </button>
        </footer>
      </div>
    </div>
  );
}
