'use client';
/** 29 Des: Input Design lantai — gambar JPG/PNG, ukuran keping, dan bahannya. Dipakai di Edit Ruangan dan Master Data. */
import React from 'react';
import { ImagePlus } from 'lucide-react';
import type { MasterFinishingAsset, RabTileKind, RabTileSurface } from '@/types/rab';
import { importTileDesign } from '@/lib/rab/rabAssets';
import { TILE_KIND_LABEL, TILE_PRESETS, TILE_SURFACE } from '@/lib/rab/rabFloorTile';
import { DraftNumber } from './RabUi';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';

export const TILE_SIZES: [number, number][] = [[20, 20], [25, 40], [30, 30], [30, 60], [40, 40], [60, 60], [80, 80], [100, 100], [60, 120]];
export const TILE_KINDS = Object.keys(TILE_KIND_LABEL) as RabTileKind[];

/** Permukaan keping = cara motifnya memantulkan cahaya di 3D Realistis. */
export function SurfaceField({ value, disabled, onChange, testId }: { value?: RabTileSurface; disabled?: boolean; onChange: (v?: RabTileSurface) => void; testId: string }) {
  return (
    <label className={`${lbl} col-span-2`}>
      Permukaan (efek cahaya)
      <select className={field} disabled={disabled} value={value ?? ''} onChange={(e) => onChange((e.target.value || undefined) as RabTileSurface | undefined)} data-testid={`${testId}-surface`}>
        <option value="">Bawaan bahannya</option>
        {(Object.keys(TILE_SURFACE) as RabTileSurface[]).map((k) => (
          <option key={k} value={k}>
            {TILE_SURFACE[k].label}: {TILE_SURFACE[k].hint.toLowerCase()}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Pilihan ukuran keping + dua isian saat Custom. */
export function TileSizeFields({ p, l, disabled, onChange, testId }: { p: number; l: number; disabled?: boolean; onChange: (p: number, l: number) => void; testId: string }) {
  const std = TILE_SIZES.findIndex(([a, b]) => a === Math.min(p, l) && b === Math.max(p, l));
  const [own, setOwn] = React.useState(std < 0);
  const custom = own || std < 0;
  return (
    <>
      <label className={lbl}>
        Ukuran (cm)
        <select
          className={field}
          disabled={disabled}
          value={custom ? 'custom' : std}
          data-testid={`${testId}-size`}
          onChange={(e) => {
            const s = TILE_SIZES[Number(e.target.value)];
            setOwn(!s);
            if (s) onChange(s[0], s[1]);
          }}
        >
          {TILE_SIZES.map(([a, b], i) => (
            <option key={i} value={i}>
              {a} × {b}
            </option>
          ))}
          <option value="custom">Custom…</option>
        </select>
      </label>
      {custom &&
        ([0, 1] as const).map((k) => (
          <label key={k} className={lbl}>
            Sisi {k + 1} (cm)
            <DraftNumber
              value={k ? l : p}
              decimals={1}
              disabled={disabled}
              onCommit={(v) => v >= 5 && v <= 300 && onChange(k ? p : v, k ? v : l)}
              className={`${field} text-right`}
              aria-label={`Ukuran keping sisi ${k + 1} (cm)`}
              data-testid={`${testId}-${k ? 'l_cm' : 'p_cm'}`}
            />
          </label>
        ))}
    </>
  );
}

export function TileDesignForm({ onSaved, onCancel, wall }: { onSaved: (a: MasterFinishingAsset) => void; onCancel?: () => void; /** Dibuka dari keramik dinding: ukuran awal 30 × 60. */ wall?: boolean }) {
  const [file, setFile] = React.useState<File | null>(null);
  const [url, setUrl] = React.useState('');
  const [name, setName] = React.useState('');
  const [kind, setKind] = React.useState<RabTileKind>(wall ? 'KERAMIK' : 'GRANIT');
  const [size, setSize] = React.useState<[number, number]>(wall ? [30, 60] : [60, 60]);
  const [surface, setSurface] = React.useState<RabTileSurface | undefined>();
  const [pack, setPack] = React.useState<number | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  const ref = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => () => URL.revokeObjectURL(url), [url]);
  // Isi per dus mengikuti kemasan umum ukuran itu sampai diisi sendiri.
  const common = TILE_PRESETS.find((t) => t.p_cm === Math.min(...size) && t.l_cm === Math.max(...size))?.pack ?? 0;
  const packN = pack ?? common;
  const save = async () => {
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      onSaved(await importTileDesign(file, name, { kind, p_cm: size[0], l_cm: size[1], pack: packN || undefined, surface }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gambar gagal disimpan.');
      setBusy(false);
    }
  };
  const [a, b] = [Math.max(...size), Math.min(...size)];
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-slate-50 p-3" data-testid="tile-design-form">
      <b className="text-xs text-slate-900">{wall ? 'Upload motif keramik dinding' : 'Input Design lantai'}</b>
      <input
        ref={ref}
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        className="hidden"
        data-testid="tile-design-file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setErr('');
          setFile(f);
          setUrl(URL.createObjectURL(f));
          if (!name) setName(f.name.replace(/\.[^.]+$/, ''));
        }}
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => ref.current?.click()}
          className="flex h-24 w-32 shrink-0 items-center justify-center overflow-hidden rounded-control border-[1.5px] border-dashed border-slate-300 bg-white text-slate-500 hover:border-primary"
          aria-label={file ? 'Ganti gambar' : 'Pilih gambar JPG atau PNG'}
          data-testid="tile-design-pick"
        >
          {url ? (
            <img src={url} alt="" className="max-h-full max-w-full object-cover" style={{ aspectRatio: `${a} / ${b}` }} />
          ) : (
            <span className="flex flex-col items-center gap-1 text-xs font-semibold">
              <ImagePlus className="h-5 w-5" /> JPG / PNG
            </span>
          )}
        </button>
        <p className="text-xs leading-snug text-slate-500">Satu gambar = satu keping. Kalau perbandingan sisinya beda dari ukuran keping, gambar dipotong di tengah.</p>
      </div>
      <label className={lbl}>
        Nama
        <input className={field} value={name} maxLength={60} placeholder="Misalnya Carrara White" onChange={(e) => setName(e.target.value)} data-testid="tile-design-name" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={lbl}>
          Tipe
          <select className={field} value={kind} onChange={(e) => setKind(e.target.value as RabTileKind)} data-testid="tile-design-kind">
            {TILE_KINDS.map((k) => (
              <option key={k} value={k}>
                {TILE_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className={lbl}>
          Isi per dus (keping)
          <DraftNumber value={packN} decimals={0} onCommit={(v) => setPack(Math.max(0, Math.round(v)))} className={`${field} text-right`} aria-label="Isi per dus desain (keping)" />
        </label>
        <TileSizeFields p={size[0]} l={size[1]} onChange={(p, l) => setSize([p, l])} testId="tile-design" />
        <SurfaceField value={surface} onChange={setSurface} testId="tile-design" />
      </div>
      {err && (
        <p className="text-xs font-semibold text-red-700" role="alert">
          {err}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" className="min-h-[36px] rounded-full px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100" onClick={onCancel}>
            Batal
          </button>
        )}
        <button
          type="button"
          disabled={!file || busy}
          className="min-h-[36px] rounded-full bg-primary px-4 text-xs font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
          onClick={() => void save()}
          data-testid="tile-design-save"
        >
          {busy ? 'Menyimpan…' : 'Simpan desain'}
        </button>
      </div>
    </div>
  );
}
