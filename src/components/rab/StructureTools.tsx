'use client';

/**
 * RaB.Ku Tahap 5: alat struktur di Editor DWG.
 * - Baris alat: filter Sloof / Balok struktur lantai / Ring balok atap, Tambah KP, Edit & Tambah sloof, overlay lantai lain.
 * - Inspektor kolom (ubah K1 ↔ KP dengan riwayat saran sistem, hapus KP manual).
 * - Inspektor segmen sloof (hapus/pulihkan segmen otomatis, ubah/hapus segmen manual).
 */
import React from 'react';
import { Anchor, ChevronDown, Layers, Move, RotateCcw, Save, Trash2, Undo2, X } from 'lucide-react';
import type { BeamFilter, ColumnPoint, SloofSeg } from '@/lib/rab/rabStructure';
import { DraftNumber, btnGhostSm, btnPrimary, btnSecondary } from './RabUi';

export type StructTool = null | 'addKP' | 'sloof' | 'addSloof' | 'addBeamInduk' | 'addBeamAnak' | 'delBeam';

export const BEAM_LABEL: Record<BeamFilter, string> = {
  SLOOF: 'Sloof',
  BALOK: 'Balok struktur lantai',
  RING: 'Ring balok atap',
};

export const BEAM_COLOR: Record<BeamFilter, string> = {
  SLOOF: '#0d9488',
  BALOK: '#7c3aed',
  RING: '#ea580c',
};

export const KIND_NAME: Record<'K1' | 'KP', string> = { K1: 'Kolom Induk (K1)', KP: 'Kolom Praktis (KP)' };

export interface OverlayState {
  floor: number | null;
  opacity: number;
  dx: number;
  dy: number;
  /** Langkah tempel titik: pilih titik di overlay lalu titik di lantai ini. */
  anchor: null | 'src' | 'dst';
  src: [number, number] | null;
  moving: boolean;
}

export const OVERLAY_INIT: OverlayState = { floor: null, opacity: 45, dx: 0, dy: 0, anchor: null, src: null, moving: false };

/**
 * DWG Notulen 02: kontrol overlay lantai lain (pilih lantai, opacity, geser, tempel titik, simpan posisi).
 * Dipakai di card "Alat & Overlay" pada top bar 2.
 */
export function OverlayControls({
  floor,
  floors,
  readOnly,
  overlay,
  onOverlay,
  onSaveOverlay,
}: {
  floor: number;
  floors: number[];
  readOnly: boolean;
  overlay: OverlayState;
  onOverlay: (o: OverlayState) => void;
  onSaveOverlay: () => void;
}) {
  const others = floors.filter((f) => f !== floor);
  const shifted = Math.abs(overlay.dx) > 1e-6 || Math.abs(overlay.dy) > 1e-6;
  return (
    <>
      {others.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="overlay-controls">
          <Layers className="h-4 w-4 text-slate-500" />
          <select
            aria-label="Overlay lantai lain"
            value={overlay.floor ?? ''}
            onChange={(e) => {
              const v = e.target.value === '' ? null : Number(e.target.value);
              onOverlay({ ...OVERLAY_INIT, opacity: overlay.opacity, floor: v });
            }}
            className="h-8 rounded-control border border-slate-200 bg-white px-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">Overlay: tidak ada</option>
            {others.map((f) => (
              <option key={f} value={f}>
                Overlay Lt. {f}
              </option>
            ))}
          </select>
          {overlay.floor != null && (
            <>
              <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={overlay.opacity}
                  aria-label="Opacity overlay"
                  onChange={(e) => onOverlay({ ...overlay, opacity: Number(e.target.value) })}
                  className="w-20 accent-primary"
                />
                <span className="w-8 tabular-nums">{overlay.opacity}%</span>
              </label>
              {!readOnly && (
                <>
                  <button
                    type="button"
                    className={overlay.moving ? btnPrimary : btnGhostSm}
                    onClick={() => onOverlay({ ...overlay, moving: !overlay.moving, anchor: null, src: null })}
                    title="Drag kanvas untuk menggeser overlay"
                    data-testid="overlay-move"
                  >
                    <Move /> Geser
                  </button>
                  <button
                    type="button"
                    className={overlay.anchor ? btnPrimary : btnGhostSm}
                    onClick={() => onOverlay({ ...overlay, moving: false, anchor: overlay.anchor ? null : 'src', src: null })}
                    title="Klik sudut di overlay, lalu klik sudut/dinding lantai ini"
                    data-testid="overlay-anchor"
                  >
                    <Anchor /> {overlay.anchor === 'src' ? 'Klik titik overlay…' : overlay.anchor === 'dst' ? 'Klik titik tujuan…' : 'Tempel titik'}
                  </button>
                  {shifted && (
                    <>
                      <span className="text-xs tabular-nums text-slate-600">
                        Δ {overlay.dx.toFixed(2)}, {overlay.dy.toFixed(2)} m
                      </span>
                      <button type="button" className={btnGhostSm} onClick={() => onOverlay({ ...overlay, dx: 0, dy: 0 })} title="Kembalikan overlay ke posisi sejajar">
                        <RotateCcw /> Sejajar
                      </button>
                      <button type="button" className={btnSecondary} onClick={onSaveOverlay} data-testid="overlay-save">
                        <Save /> Simpan posisi Lt. {overlay.floor}
                      </button>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}

export function ColumnInspector({
  col,
  lowest,
  readOnly,
  onKind,
  onReset,
  onDelete,
  onClose,
  onMove,
  onAttach,
}: {
  /** T6c: geser presisi lewat input X/Y (kolom praktis manual) & tempel ke kolom lantai di bawahnya. */
  onMove?: (x: number, y: number) => void;
  onAttach?: () => void;
  col: ColumnPoint;
  lowest: boolean;
  readOnly: boolean;
  onKind: (k: 'K1' | 'KP') => void;
  onReset: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const other = col.kind === 'K1' ? 'KP' : 'K1';
  return (
    <div className="pointer-events-auto flex w-full max-w-md flex-col gap-2 rounded-card border border-fuchsia-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="column-inspector">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-slate-900">
          {KIND_NAME[col.kind]} · tinggi {col.height.toLocaleString('id-ID')} m
        </span>
        <button type="button" aria-label="Tutup inspektor kolom" className="grid h-7 w-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="rounded-control bg-slate-50 px-2 py-1.5 text-slate-700" data-testid="column-history">
        {col.manual_id
          ? 'Kolom praktis tambahan user (bukan saran sistem). Drag untuk menggeser di sepanjang dinding.'
          : col.suggested
            ? `Sistem menyarankan ${KIND_NAME[col.suggested]}, diubah user menjadi ${KIND_NAME[col.kind]}.`
            : `Saran sistem: ${KIND_NAME[col.kind]}.`}
        {lowest && !col.manual_id && (
          <span className="mt-0.5 block text-slate-500">{col.kind === 'K1' ? 'Di Lt. 1, K1 memakai cakar ayam.' : 'KP tidak memakai cakar ayam.'}</span>
        )}
      </div>
      {!readOnly && col.manual_id && onMove && (
        <div className="flex items-end gap-2" data-testid="column-position">
          <label className="flex flex-col gap-0.5 font-semibold text-slate-600">
            X (m)
            <DraftNumber value={col.x} decimals={2} onCommit={(v) => onMove(v, col.y)} className="h-8 w-24 rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900" aria-label="Posisi X kolom" />
          </label>
          <label className="flex flex-col gap-0.5 font-semibold text-slate-600">
            Y (m)
            <DraftNumber value={col.y} decimals={2} onCommit={(v) => onMove(col.x, v)} className="h-8 w-24 rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900" aria-label="Posisi Y kolom" />
          </label>
        </div>
      )}
      {!readOnly && (
        <div className="flex flex-wrap gap-1.5">
          {!col.manual_id && (
            <button type="button" className={btnGhostSm} onClick={() => onKind(other)} data-testid="column-switch">
              Ubah jadi {KIND_NAME[other]}
            </button>
          )}
          {col.suggested && (
            <button type="button" className={btnGhostSm} onClick={onReset} data-testid="column-reset">
              <Undo2 /> Kembalikan ke saran sistem
            </button>
          )}
          {onAttach && (
            <button type="button" className={btnGhostSm} onClick={onAttach} data-testid="column-attach" title="Tempel ke titik koordinat kolom lantai di bawahnya">
              <Anchor /> Attach ke kolom lantai bawah
            </button>
          )}
          {col.manual_id && (
            <button type="button" className={`${btnGhostSm} text-red-700`} onClick={onDelete} data-testid="column-delete">
              <Trash2 /> Hapus KP
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function SloofInspector({
  seg,
  readOnly,
  onToggleRemoved,
  onEdit,
  onDelete,
  onClose,
}: {
  seg: SloofSeg & { removed?: boolean };
  readOnly: boolean;
  onToggleRemoved: () => void;
  onEdit: (p: { x1: number; y1: number; x2: number; y2: number }) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const num = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900';
  return (
    <div className="pointer-events-auto flex w-full max-w-md flex-col gap-2 rounded-card border border-teal-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="sloof-inspector">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-slate-900">
          Sloof {seg.manual_id ? 'tambahan' : 'otomatis'} · {seg.len.toLocaleString('id-ID')} m&apos;
          {seg.removed && <span className="ml-1 text-red-700">(dihapus)</span>}
        </span>
        <button type="button" aria-label="Tutup inspektor sloof" className="grid h-7 w-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {seg.manual_id && (
        <div className="grid grid-cols-4 gap-1.5">
          {(['x1', 'y1', 'x2', 'y2'] as const).map((k) => (
            <label key={k} className="flex flex-col gap-0.5 text-[0.6875rem] font-semibold text-slate-600">
              {k.toUpperCase()} (m)
              <DraftNumber value={seg[k]} decimals={2} disabled={readOnly} aria-label={`Sloof ${k}`} className={num} onCommit={(v) => onEdit({ x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2, [k]: v })} />
            </label>
          ))}
        </div>
      )}
      {!readOnly && (
        <div className="flex flex-wrap gap-1.5">
          {seg.manual_id ? (
            <button type="button" className={`${btnGhostSm} text-red-700`} onClick={onDelete} data-testid="sloof-delete">
              <Trash2 /> Hapus segmen
            </button>
          ) : (
            <button type="button" className={btnGhostSm} onClick={onToggleRemoved} data-testid="sloof-toggle">
              {seg.removed ? (
                <>
                  <Undo2 /> Pulihkan segmen
                </>
              ) : (
                <>
                  <Trash2 /> Hapus segmen
                </>
              )}
            </button>
          )}
        </div>
      )}
      <div className="text-[0.6875rem] text-slate-500">Panjang sloof di RAB mengikuti segmen yang tampil.</div>
    </div>
  );
}

export type ShowExtra = 'CAKAR' | 'KOLOM' | 'GANTUNG' | 'BERSIH';
export const SHOW_EXTRA_LABEL: Record<ShowExtra, string> = {
  CAKAR: 'Cakar Ayam',
  KOLOM: 'Kolom Induk / Praktis',
  GANTUNG: 'Balok Gantung',
  BERSIH: 'Bersih',
};

export interface ToolMenuItem {
  label: string;
  hint?: string;
  on: boolean;
  testId?: string;
  /** Notulen 02: menu yang belum tersedia ditampilkan redup (tidak bisa diklik). */
  disabled?: boolean;
  onClick: () => void;
}

/** Tombol toolbar dengan menu dropdown mengambang (Kolom / Sloof / Balok). */
export function ToolMenu({ label, icon, items, active, testId, btnClass }: { label: string; icon: React.ReactNode; items: ToolMenuItem[]; active: boolean; testId: string; btnClass?: string }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" className={active ? btnPrimary : btnClass || btnGhostSm} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} data-testid={testId}>
        {icon} {label} <ChevronDown />
      </button>
      {open && (
        <ul role="menu" className="absolute left-0 top-full z-40 mt-1 min-w-[15rem] rounded-card border border-slate-200 bg-white py-1 shadow-lg">
          {items.map((it, i) => (
            <li key={i}>
              <button
                type="button"
                role="menuitem"
                data-testid={it.testId}
                disabled={it.disabled}
                onClick={() => {
                  it.onClick();
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 ${it.on ? 'font-bold text-primary' : 'font-semibold text-slate-800'}`}
              >
                <span>{it.label}</span>
                {it.hint && <span className="font-normal text-slate-500">{it.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
