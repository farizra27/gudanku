'use client';

/**
 * RaB.Ku Tahap 5: alat struktur di Editor DWG.
 * - Baris alat: filter Sloof / Balok struktur lantai / Ring balok atap, Tambah KP, Edit & Tambah sloof, overlay lantai lain.
 * - Inspektor kolom (ubah K1 ↔ KP dengan riwayat saran sistem, hapus KP manual).
 * - Inspektor segmen sloof (hapus/pulihkan segmen otomatis, ubah/hapus segmen manual).
 */
import React from 'react';
import { Anchor, ChevronDown, Layers, Move, MoveHorizontal, Pencil, Plus, RotateCcw, Ruler, Save, Scissors, Trash2, Undo2, X } from 'lucide-react';
import { useClickAway } from '@/components/useClickAway';
import type { AreaColumn } from '@/lib/rab/rabAreaStruct';
import type { BeamFilter, ColumnPoint } from '@/lib/rab/rabStructure';
import type { RebarPiece } from '@/lib/rab/rabRebar';
import type { MasterStructureSize } from '@/types/rab';
import { DraftNumber, btnGhostSm, btnPrimary } from './RabUi';

import type { EditBeam, EditBeamPatch } from '@/lib/rab/rabBeamEdit';

export type StructTool = null | 'addRoom' | 'cut' | 'landEdit' | 'dots' | 'addKP' | 'sloof' | 'addSloof' | 'addBeamInduk' | 'addBeamAnak' | 'addRing' | 'delBeam' | 'plint' | 'addPlint' | 'addWallAnak' | 'addWallGantung' | 'lisplang';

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

/** Tombol alat overlay: sama besar, aktif = hitam (seperti tombol lain di top bar 2). */
const toolBtn = (on: boolean) =>
  `inline-flex min-h-[36px] min-w-0 flex-[1_1_8rem] items-center justify-center gap-1.5 whitespace-nowrap rounded-control border px-2 text-xs font-semibold [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0 ${on ? 'border-[#141414] bg-[#141414] text-[#fff] dark:border-white/30' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'}`;

/**
 * DWG Notulen 02: kontrol overlay lantai lain (pilih lantai, opacity, geser, tempel titik, simpan posisi).
 * Dipakai di card "Alat & Overlay" pada top bar 2.
 */
export function OverlayControls({
  floor,
  floors,
  nameOf,
  readOnly,
  overlay,
  onOverlay,
  onSaveOverlay,
}: {
  floor: number;
  floors: number[];
  /** Nama lantai (Kelola Lantai). */
  nameOf: (f: number) => string;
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
        <div className="flex flex-col gap-2" data-testid="overlay-controls">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {/* Satu pilihan lantai dengan tombol mati di sebelahnya */}
            <div className={`flex h-9 min-w-0 flex-[1_1_11rem] items-center overflow-hidden rounded-control border focus-within:ring-2 focus-within:ring-primary/40 ${overlay.floor != null ? 'border-primary bg-primary/15' : 'border-slate-200 bg-white'}`}>
              <Layers className="ml-2.5 h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden />
              <select
                aria-label="Overlay lantai lain"
                value={overlay.floor ?? ''}
                onChange={(e) => {
                  const v = e.target.value === '' ? null : Number(e.target.value);
                  onOverlay({ ...OVERLAY_INIT, opacity: overlay.opacity, floor: v });
                }}
                className="gk-xs h-full min-w-0 flex-1 cursor-pointer border-0 bg-transparent px-2 font-semibold text-slate-900 !shadow-none !outline-none !ring-0"
                data-testid="overlay-floor"
              >
                <option value="">Overlay: tidak ada</option>
                {others.map((f) => (
                  <option key={f} value={f}>
                    {nameOf(f)}
                  </option>
                ))}
              </select>
              {overlay.floor != null && (
                <button
                  type="button"
                  className="grid h-full w-9 shrink-0 place-items-center border-l border-primary/60 text-slate-700 hover:bg-primary/25 hover:text-slate-900"
                  onClick={() => onOverlay({ ...OVERLAY_INIT, opacity: overlay.opacity })}
                  title="Matikan overlay"
                  aria-label={`Matikan overlay ${nameOf(overlay.floor)}`}
                  data-testid="overlay-off"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {overlay.floor != null && (
              <label className="flex h-9 min-w-0 flex-[1_1_11rem] items-center gap-2 text-xs text-slate-700">
                Opasitas
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={overlay.opacity}
                  aria-label="Opacity overlay"
                  onChange={(e) => onOverlay({ ...overlay, opacity: Number(e.target.value) })}
                  className="min-w-0 flex-1 accent-primary"
                />
                <b className="w-9 shrink-0 text-right tabular-nums">{overlay.opacity}%</b>
              </label>
            )}
          </div>
          {overlay.floor != null && !readOnly && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={overlay.moving}
                className={toolBtn(overlay.moving)}
                onClick={() => onOverlay({ ...overlay, moving: !overlay.moving, anchor: null, src: null })}
                title="Drag kanvas untuk menggeser overlay"
                data-testid="overlay-move"
              >
                <Move /> Geser Overlay
              </button>
              <button
                type="button"
                aria-pressed={!!overlay.anchor}
                className={toolBtn(!!overlay.anchor)}
                onClick={() => onOverlay({ ...overlay, moving: false, anchor: overlay.anchor ? null : 'src', src: null })}
                title="Klik sudut di overlay, lalu klik sudut/dinding lantai ini"
                data-testid="overlay-anchor"
              >
                <Anchor /> {overlay.anchor === 'src' ? 'Klik titik overlay…' : overlay.anchor === 'dst' ? 'Klik titik tujuan…' : 'Tempel titik'}
              </button>
              {shifted && (
                <>
                  <button type="button" className={toolBtn(false)} onClick={() => onOverlay({ ...overlay, dx: 0, dy: 0 })} title="Kembalikan overlay ke posisi sejajar">
                    <RotateCcw /> Sejajar
                  </button>
                  <button type="button" className={toolBtn(false)} onClick={onSaveOverlay} title={`Simpan posisi ${nameOf(overlay.floor)}`} data-testid="overlay-save">
                    <Save /> Simpan posisi
                  </button>
                  <span className="w-full text-xs tabular-nums text-slate-600">
                    {nameOf(overlay.floor)} bergeser {overlay.dx.toFixed(2).replace('.', ',')} m dan {overlay.dy.toFixed(2).replace('.', ',')} m
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}

const ROT_PRESETS = [0, 45, 90, 135, 180, 270];
const cm = (m: number) => Math.round(m * 1000) / 10;

/**
 * Notulen 02 (F): inspektor kolom. Semua kolom (saran sistem maupun tambahan) bisa diubah jenisnya (Praktis ↔ Induk),
 * diputar (input + template 0/45/90/135/180/270), diberi ukuran P × L sendiri atau dipilih dari ukuran Master,
 * digeser (X/Y, menempel as dinding) dan dihapus.
 */
export function ColumnInspector({
  col,
  info,
  infoFirst = false,
  rebar,
  rebarSpec,
  lowest,
  readOnly,
  templates = [],
  defaults,
  onPatch,
  onReset,
  onClearPar,
  onClose,
  onAttach,
  footAnchor,
  stepCm = 10,
  onStepCm,
  sheet = false,
  land,
}: {
  /** 29 Des: kolom milik tanah (bebas letaknya, tingginya dari muka tanah). */
  land?: 'AUTO' | 'EDITED' | 'ADDED';
  /** Revisi 17 Des: tampil sebagai panel bawah (HP). */
  sheet?: boolean;
  col: ColumnPoint;
  /** Informasi besi (tab Besi). */
  info?: React.ReactNode;
  /** Filter struktur aktif: tab Besi langsung terbuka. */
  infoFirst?: boolean;
  /** Tulangan kolom ini (panjang satu batang & jumlah begel) dan isi besinya. */
  rebar?: RebarPiece | null;
  rebarSpec?: string;
  lowest: boolean;
  readOnly: boolean;
  templates?: MasterStructureSize[];
  /** Ukuran proyek untuk jenis kolom ini (m). */
  defaults: { w: number; l: number };
  onPatch: (p: { kind?: 'K1' | 'KP'; rot?: number; w?: number; l?: number; h?: number; x?: number; y?: number; removed?: boolean; foot_anchor?: number | null }) => void;
  onReset: () => void;
  /** Hapus semua KP parapet otomatis di lantai ini. */
  onClearPar?: (all: boolean) => void;
  onClose: () => void;
  onAttach?: () => void;
  /** Notulen 02: letak kolom di cakar ayam saat ini (K1 lantai terbawah). */
  footAnchor?: number;
  /** Notulen 02 revisi: langkah geser (cm), sama dengan step geser pintu/jendela. */
  stepCm?: number;
  onStepCm?: (v: number) => void;
}) {
  const w = Number(col.w) > 0 ? Number(col.w) : defaults.w;
  const l = Number(col.l) > 0 ? Number(col.l) : defaults.l;
  const own = Number(col.w) > 0 || Number(col.l) > 0;
  const tpls = templates.filter((t) => t.component_type === (col.kind === 'K1' ? 'KOLOM_INDUK' : 'KOLOM_PRAKTIS'));
  const rot = Number(col.rot) || 0;
  const inp = 'h-8 w-20 rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900';
  const hasFoot = lowest && col.kind === 'K1' && footAnchor != null;
  const [tab, setTab] = React.useState<'size' | 'pos' | 'foot' | 'rebar'>(infoFirst && info ? 'rebar' : 'size');
  const curTab = (tab === 'foot' && !hasFoot) || (tab === 'rebar' && !info) ? 'size' : tab;
  const iconBtn = 'grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800 [&_svg]:h-4 [&_svg]:w-4';
  const tabs: [typeof tab, string][] = [
    ['size', 'Ukuran & Rotasi'],
    ['pos', 'Posisi'],
    ...(hasFoot ? ([['foot', 'Cakar Ayam']] as [typeof tab, string][]) : []),
    ...(info ? ([['rebar', 'Besi']] as [typeof tab, string][]) : []),
  ];
  return (
    <div
      className={`pointer-events-auto flex flex-col gap-2 border-fuchsia-200 bg-white/95 text-xs shadow-lg backdrop-blur ${
        sheet ? 'max-h-[55vh] w-full overflow-y-auto rounded-t-card border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]' : 'max-h-[70dvh] w-full max-w-md overflow-y-auto rounded-card border p-3'
      }`}
      data-testid="column-inspector"
      data-sheet={sheet ? '1' : undefined}
    >
      {/* Revisi 17 Des: kepala ringkas — judul + ukuran/tinggi, aksi berupa ikon di kanan. */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className={`rounded-full px-2 py-0.5 text-[0.6875rem] font-bold ${col.kind === 'K1' ? 'bg-fuchsia-600 text-white' : 'bg-fuchsia-100 text-fuchsia-800'}`}>{col.kind}</span>
            <b className="truncate text-sm text-slate-900">Edit Kolom</b>
          </div>
          <div className="mt-0.5 text-slate-500">
            {cm(w)}×{cm(l)} cm · tinggi cor {col.height.toLocaleString('id-ID')} m{rot ? ` · ${rot}°` : ''}
          </div>
          {Number(col.tanam) > 0 && (
            <div className="text-slate-500" data-testid="column-tanam">
              Kolom tanam {Number(col.tanam).toLocaleString('id-ID')} m
            </div>
          )}
          {rebar && (
            <div className="text-slate-500" data-testid="column-rebar" title={rebar.parts.map((p) => `${p.label} ${cm(p.m).toLocaleString('id-ID')} cm`).join(' + ')}>
              Tulangan {rebarSpec}: {rebar.bar.toLocaleString('id-ID')} m per batang · {rebar.begel} begel
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center">
          {!readOnly && (col.suggested || col.key) && !col.manual_id && (
            <button type="button" className={iconBtn} onClick={onReset} data-testid="column-reset" title={land ? 'Kembalikan ke asli' : 'Kembalikan jenis ke saran sistem'} aria-label={land ? 'Kembalikan ke asli' : 'Kembalikan jenis ke saran sistem'}>
              <Undo2 />
            </button>
          )}
          {!readOnly && onAttach && (
            <button type="button" className={iconBtn} onClick={onAttach} data-testid="column-attach" title="Attach ke kolom lantai bawah (tempel ke titik koordinat kolom lantai di bawahnya)" aria-label="Attach ke kolom lantai bawah">
              <Anchor />
            </button>
          )}
          {!readOnly && (
            <button type="button" className={`${iconBtn} text-red-600 hover:bg-red-50 hover:text-red-700`} onClick={() => onPatch({ removed: true })} data-testid="column-delete" title="Hapus kolom" aria-label="Hapus kolom">
              <Trash2 />
            </button>
          )}
          <button type="button" aria-label="Tutup inspektor kolom" className={iconBtn} onClick={onClose}>
            <X />
          </button>
        </div>
      </div>
      <div className="rounded-control bg-slate-50 px-2 py-1.5 text-slate-600" data-testid="column-history">
        {land
          ? { AUTO: 'Kolom tanah buatan sistem.', EDITED: 'Kolom tanah buatan sistem, sudah diubah.', ADDED: 'Kolom tanah tambahan.' }[land] + ' Seret di denah untuk menggeser.'
          : col.auto_par
          ? `Kolom Praktis otomatis Dinding Parapet setinggi ${cm(col.height)} cm: di tiap ujung dan tiap jarak maks. kolom. Drag untuk menggeser.`
          : col.manual_id
          ? 'Kolom tambahan user (bukan saran sistem). Drag untuk menggeser di sepanjang dinding.'
          : col.suggested
            ? `Sistem menyarankan ${KIND_NAME[col.suggested]}, diubah user menjadi ${KIND_NAME[col.kind]}.`
            : `Saran sistem: ${KIND_NAME[col.kind]}. Drag untuk menggeser di sepanjang dinding.`}
        {lowest && <span className="mt-0.5 block text-slate-500">{col.kind === 'K1' ? 'Di Lt. 1, K1 memakai cakar ayam.' : 'KP tidak memakai cakar ayam.'}</span>}
      </div>
      {!readOnly && col.auto_par && onClearPar && (
        <button type="button" className={`${btnGhostSm} self-start text-red-700`} onClick={() => onClearPar(true)} data-testid="par-col-clear">
          <Trash2 /> Hapus semua KP parapet lantai ini
        </button>
      )}
      {readOnly && info}
      {!readOnly && (
        <>
          <div role="radiogroup" aria-label="Jenis kolom" className="grid grid-cols-2 rounded-control border border-slate-200 bg-slate-50 p-0.5">
            {(['K1', 'KP'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={col.kind === k}
                data-testid={`column-kind-${k}`}
                onClick={() => col.kind !== k && onPatch({ kind: k })}
                className={`min-h-[32px] rounded-[6px] px-2.5 font-semibold ${col.kind === k ? 'bg-white text-fuchsia-800 shadow-sm ring-1 ring-fuchsia-300' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {k === 'KP' ? 'Kolom Praktis' : 'Kolom Induk'}
              </button>
            ))}
          </div>
          <div role="tablist" aria-label="Bagian Edit Kolom" className="flex gap-1 border-b border-slate-200">
            {tabs.map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={curTab === k}
                data-testid={`column-tab-${k}`}
                onClick={() => setTab(k)}
                className={`-mb-px min-h-[32px] border-b-2 px-2.5 font-semibold ${curTab === k ? 'border-fuchsia-600 text-fuchsia-800' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {curTab === 'rebar' && info}
          {curTab === 'size' && (
            <>
              <div className="flex flex-wrap items-end gap-2" data-testid="column-size">
                {tpls.length > 1 && (
                  <label className="flex flex-col gap-0.5 font-semibold text-slate-600">
                    Ukuran master
                    <select
                      aria-label="Pilih ukuran kolom"
                      value=""
                      onChange={(e) => {
                        const t = tpls.find((x) => x.structure_size_id === e.target.value);
                        if (t) onPatch({ w: t.length_cm / 100, l: (t.width_cm || t.length_cm) / 100 });
                      }}
                      className="h-8 rounded-control border border-slate-200 bg-white px-2 text-xs"
                    >
                      <option value="">Pilih…</option>
                      {tpls.map((t) => (
                        <option key={t.structure_size_id} value={t.structure_size_id}>
                          {t.template_name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="flex flex-col gap-0.5 font-semibold text-slate-600">
                  P (cm)
                  <DraftNumber value={cm(w)} decimals={1} onCommit={(v) => onPatch({ w: v > 0 ? v / 100 : 0, l })} className={inp} aria-label="Panjang kolom" />
                </label>
                <label className="flex flex-col gap-0.5 font-semibold text-slate-600">
                  L (cm)
                  <DraftNumber value={cm(l)} decimals={1} onCommit={(v) => onPatch({ l: v > 0 ? v / 100 : 0, w })} className={inp} aria-label="Lebar kolom" />
                </label>
                {own && (
                  <button type="button" className={btnGhostSm} onClick={() => onPatch({ w: 0, l: 0 })} data-testid="column-size-reset">
                    <RotateCcw /> Ikut ukuran proyek
                  </button>
                )}
              </div>
              {(land || col.kind === 'KP' || !!col.par || !!col.own_h) && (
                <div className="flex flex-col gap-1" data-testid="column-height">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-600">{land ? 'Tinggi dari tanah' : col.kind === 'KP' ? 'Tinggi Kolom Praktis' : 'Tinggi kolom'}</span>
                    <DraftNumber value={cm(col.height)} decimals={1} onCommit={(v) => onPatch({ h: v > 0 ? v / 100 : 0 })} className={inp} aria-label="Tinggi kolom (cm)" data-testid="column-h" />
                    <span className="text-slate-500">cm</span>
                    {!!col.own_h && (
                      <button type="button" className={btnGhostSm} onClick={() => onPatch({ h: 0 })} data-testid="column-h-reset">
                        <RotateCcw /> Otomatis
                      </button>
                    )}
                  </div>
                  {(!!col.par || !!col.full_h) && (
                    <span className="text-slate-500" data-testid="column-h-note">
                      {col.par ? `Berdiri di Dinding Parapet setinggi ${cm(col.par)} cm. ` : ''}
                      Paling tinggi {cm(col.full_h ?? col.height)} cm (setinggi lantai).
                    </span>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5" data-testid="column-rotation">
                <span className="font-semibold text-slate-600">Rotasi</span>
                <DraftNumber value={rot} decimals={0} onCommit={(v) => onPatch({ rot: v })} className="h-8 w-16 rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums" aria-label="Rotasi kolom (derajat)" />
                <span className="text-slate-500">°</span>
                {ROT_PRESETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={rot === d}
                    onClick={() => onPatch({ rot: d })}
                    className={`min-h-[28px] rounded-full border px-2 font-semibold ${rot === d ? 'border-fuchsia-400 bg-fuchsia-50 text-fuchsia-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                  >
                    {d}°
                  </button>
                ))}
              </div>
            </>
          )}
          {curTab === 'pos' && (
            <div className="flex flex-wrap items-start gap-4">
              <div className="flex flex-col gap-2" data-testid="column-position">
                <label className="flex items-center justify-between gap-2 font-semibold text-slate-600">
                  X (m)
                  <DraftNumber value={col.x} decimals={2} onCommit={(v) => onPatch({ x: v, y: col.y })} className={`${inp} w-24`} aria-label="Posisi X kolom" />
                </label>
                <label className="flex items-center justify-between gap-2 font-semibold text-slate-600">
                  Y (m)
                  <DraftNumber value={col.y} decimals={2} onCommit={(v) => onPatch({ x: col.x, y: v })} className={`${inp} w-24`} aria-label="Posisi Y kolom" />
                </label>
                {onStepCm && (
                  <label className="flex items-center justify-between gap-2 font-semibold text-slate-600">
                    Step (cm)
                    <DraftNumber value={stepCm} onCommit={(v) => onStepCm(Math.max(1, Math.min(100, Math.round(v) || 10)))} className={`${inp} w-24`} aria-label="Step geser kolom (cm)" />
                  </label>
                )}
              </div>
              {/* Notulen 02 revisi: geser per langkah (seperti pintu/jendela); kolom tetap di as dinding. Revisi 17 Des: tombol panah. */}
              <div className="grid grid-cols-3 gap-1" data-testid="column-nudge" aria-label={`Geser kolom ${stepCm} cm`}>
                {(
                  [
                    [null, 0, 0],
                    ['Atas', 0, -1],
                    [null, 0, 0],
                    ['Kiri', -1, 0],
                    [null, 0, 0],
                    ['Kanan', 1, 0],
                    [null, 0, 0],
                    ['Bawah', 0, 1],
                    [null, 0, 0],
                  ] as const
                ).map(([lbl, dx, dy], i) =>
                  lbl ? (
                    <button
                      key={i}
                      type="button"
                      className="grid h-9 w-9 place-items-center rounded-control border border-slate-200 bg-white text-slate-700 hover:bg-fuchsia-50 [&_svg]:h-4 [&_svg]:w-4"
                      data-testid={`column-nudge-${lbl.toLowerCase()}`}
                      title={`Geser ${lbl.toLowerCase()} ${stepCm} cm`}
                      aria-label={`Geser ${lbl.toLowerCase()} ${stepCm} cm`}
                      onClick={() => onPatch({ x: Math.round((col.x + (dx * stepCm) / 100) * 1000) / 1000, y: Math.round((col.y + (dy * stepCm) / 100) * 1000) / 1000 })}
                    >
                      <MoveHorizontal className={dy ? 'rotate-90' : ''} />
                    </button>
                  ) : i === 4 ? (
                    <span key={i} className="grid h-9 w-9 place-items-center text-[0.625rem] font-bold text-slate-400">
                      {stepCm}cm
                    </span>
                  ) : (
                    <span key={i} />
                  ),
                )}
              </div>
            </div>
          )}
          {curTab === 'foot' && hasFoot && (
            <div className="flex flex-wrap items-center gap-3" data-testid="foot-anchor">
              <div className="grid grid-cols-3 gap-0.5 rounded-control border border-slate-300 bg-slate-100 p-0.5" role="radiogroup" aria-label="Letak kolom di cakar ayam">
                {Array.from({ length: 9 }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={footAnchor === i}
                    aria-label={`Kolom di titik ${['kiri atas', 'atas', 'kanan atas', 'kiri', 'tengah', 'kanan', 'kiri bawah', 'bawah', 'kanan bawah'][i]} cakar ayam`}
                    data-testid={`foot-anchor-${i}`}
                    onClick={() => onPatch({ foot_anchor: i })}
                    className={`grid h-7 w-7 place-items-center rounded-[4px] ${footAnchor === i ? 'bg-fuchsia-600' : 'bg-white hover:bg-fuchsia-50'}`}
                  >
                    <span className={`h-2 w-2 rounded-[2px] ${footAnchor === i ? 'bg-white' : 'bg-slate-300'}`} />
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-1 text-slate-500">
                <span>Titik ungu = letak kolom di cakar ayam.</span>
                <span>{col.foot_anchor == null ? 'Otomatis (tepi bangunan → dibuang ke dalam)' : 'Diatur manual'}</span>
                {col.foot_anchor != null && (
                  <button type="button" className={`${btnGhostSm} self-start`} onClick={() => onPatch({ foot_anchor: null })}>
                    Otomatis
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Revisi 14 Des: inspektor plint (otomatis: hapus/pulihkan; manual: koordinat + hapus). */
/** Kolom dari opsi Struktur area (mis. balkon): dihapus satu per satu atau semuanya. */
export function AreaColumnInspector({ col, size, readOnly, onDelete, onClose }: { col: AreaColumn; size: { w: number; l: number }; readOnly: boolean; onDelete: (all: boolean) => void; onClose: () => void }) {
  return (
    <div className="pointer-events-auto flex w-full max-w-md flex-col gap-2 rounded-card border border-fuchsia-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="area-column-inspector">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <b className="block truncate text-sm text-slate-900">Kolom {col.name}</b>
          <span className="text-slate-500">
            {cm(size.w)}×{cm(size.l)} cm · tinggi {col.h.toLocaleString('id-ID')} m
          </span>
        </div>
        <button type="button" aria-label="Tutup" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="rounded-control bg-slate-50 px-2 py-1.5 text-slate-600">Muncul karena &quot;Kolom&quot; dicentang di Struktur area {col.name}.</div>
      {!readOnly && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={`${btnGhostSm} text-red-700`} onClick={() => onDelete(false)} data-testid="area-column-delete">
            <Trash2 /> Hapus kolom ini
          </button>
          <button type="button" className={`${btnGhostSm} text-red-700`} onClick={() => onDelete(true)} data-testid="area-column-delete-all">
            <Trash2 /> Hapus semua kolom {col.name}
          </button>
        </div>
      )}
    </div>
  );
}

export function PlintInspector({
  seg,
  readOnly,
  onToggleRemoved,
  onEdit,
  onDelete,
  onClose,
}: {
  seg: { key: string; label: string; len: number; src: string; removed?: boolean; manual_id?: string; x1: number; y1: number; x2: number; y2: number };
  readOnly: boolean;
  onToggleRemoved: () => void;
  onEdit: (p: { x1: number; y1: number; x2: number; y2: number }) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const num = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900';
  const SRC: Record<string, string> = { ROOM: 'dinding ruangan', PARAPET: 'parapet Sisi Terbuka', STAIR: 'tangga (injakan + optrede)', MANUAL: 'tambahan' };
  return (
    <div className="pointer-events-auto flex w-full max-w-md flex-col gap-2 rounded-card border border-orange-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="plint-inspector">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-slate-900">
          Plint {SRC[seg.src] || ''} · {seg.label} · {seg.len.toLocaleString('id-ID')} m&apos;
          {seg.removed && <span className="ml-1 text-red-700">(dihapus)</span>}
        </span>
        <button type="button" aria-label="Tutup inspektor plint" className="grid h-7 w-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {seg.manual_id && (
        <div className="grid grid-cols-4 gap-1.5">
          {(['x1', 'y1', 'x2', 'y2'] as const).map((k) => (
            <label key={k} className="flex flex-col gap-0.5 text-[0.6875rem] font-semibold text-slate-600">
              {k.toUpperCase()} (m)
              <DraftNumber value={seg[k]} decimals={2} disabled={readOnly} aria-label={`Plint ${k}`} className={num} onCommit={(v) => onEdit({ x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2, [k]: v })} />
            </label>
          ))}
        </div>
      )}
      {!readOnly && (
        <div className="flex flex-wrap gap-1.5">
          {seg.manual_id ? (
            <button type="button" className={`${btnGhostSm} text-red-700`} onClick={onDelete} data-testid="plint-delete">
              <Trash2 /> Hapus plint
            </button>
          ) : (
            <button type="button" className={btnGhostSm} onClick={onToggleRemoved} data-testid="plint-toggle">
              {seg.removed ? (
                <>
                  <Undo2 /> Pulihkan plint
                </>
              ) : (
                <>
                  <Trash2 /> Hapus plint
                </>
              )}
            </button>
          )}
        </div>
      )}
      <div className="text-[0.6875rem] text-slate-500">Volume plint di RAB mengikuti segmen yang tampil (yang dihapus tidak dihitung).</div>
    </div>
  );
}

/** Revisi 10 Des malam: NO_PEIL = sembunyikan gambar peil; NO_STAIR_IND = sembunyikan indikator tangga lantai bawah. */
export type ShowExtra = 'CAKAR' | 'KOLOM' | 'GANTUNG' | 'BERSIH' | 'NO_PEIL' | 'NO_STAIR_IND' | 'PLINT' | 'LISTRIK' | 'PIPA' | 'BESI' | 'NO_FURN' | 'DAK' | 'INDUK';
export const SHOW_EXTRA_LABEL: Record<ShowExtra, string> = {
  CAKAR: 'Cakar Ayam',
  KOLOM: 'Kolom Induk / Praktis',
  GANTUNG: 'Balok Gantung',
  BERSIH: 'Bersih',
  NO_PEIL: 'Sembunyikan Peil',
  NO_STAIR_IND: 'Sembunyikan Indikator Tangga',
  PLINT: 'Plint',
  LISTRIK: 'Kelistrikan',
  PIPA: 'Pemipaan',
  BESI: 'Besi Tulangan',
  DAK: 'Dak Lantai',
  INDUK: 'Balok Induk & Anak',
  NO_FURN: 'Hide Furniture & Aksesoris',
};
/** Garis & dots Dak Lantai (ruangan = kuning). */
export const DAK_COLOR = '#7c3aed';
/** Pilihan Tampilan yang tidak meredupkan gambar lain. */
export const QUIET_EXTRA: ShowExtra[] = ['BERSIH', 'NO_PEIL', 'NO_STAIR_IND', 'NO_FURN'];
/** 26 Des: pilihan Tampilan yang termasuk struktur (ikut mati lewat Sembunyikan Tampilan Struktur). */
export const STRUCT_EXTRA: ShowExtra[] = ['CAKAR', 'KOLOM', 'GANTUNG', 'BESI', 'INDUK'];
/** Revisi 17 Des: tampilan bawaan saat editor dibuka & tombol Normal. */
export const DEFAULT_EXTRA: ShowExtra[] = ['NO_PEIL', 'NO_STAIR_IND'];

export interface ToolMenuItem {
  label: string;
  hint?: string;
  on: boolean;
  testId?: string;
  /** Notulen 02: menu yang belum tersedia ditampilkan redup (tidak bisa diklik). */
  disabled?: boolean;
  /** Revisi 15 Des: ikon item (kosong = ditebak dari kata kerja label). */
  icon?: React.ReactNode;
  onClick: () => void;
}

/** Revisi 15 Des: ikon bawaan item menu dari kata kerja label. */
export function autoMenuIcon(label: string): React.ReactNode {
  const t = label.toLowerCase();
  if (t.startsWith('tambah')) return <Plus />;
  if (t.startsWith('hapus')) return <Trash2 />;
  if (t.startsWith('geser')) return <Move />;
  if (t.includes('ukuran')) return <Ruler />;
  if (t.startsWith('ujung')) return <Anchor />;
  if (t.startsWith('potong')) return <Scissors />;
  if (t.startsWith('pulihkan')) return <Undo2 />;
  return <Pencil />;
}

/** Tombol toolbar dengan menu dropdown mengambang (Kolom / Sloof / Balok). */
export function ToolMenu({ label, icon, items, active, testId, btnClass, iconOnly, alignRight }: { label: string; icon: React.ReactNode; items: ToolMenuItem[]; active: boolean; testId: string; btnClass?: string; iconOnly?: boolean; alignRight?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  return (
    <div className="relative" ref={ref}>
      <button type="button" className={active ? (btnClass ? `${btnClass} !border-primary !bg-primary/15 !text-slate-900 [&_svg]:!text-slate-900` : btnPrimary) : btnClass || btnGhostSm} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} data-testid={testId} title={iconOnly ? label : undefined} aria-label={iconOnly ? label : undefined}>
        {icon}{iconOnly ? null : <> {label}</>} {!iconOnly && <ChevronDown />}
      </button>
      {open && (
        <ul role="menu" className={`absolute ${alignRight ? 'right-0' : 'left-0'} top-full z-40 mt-1 w-max min-w-[15rem] max-w-[calc(100vw-1rem)] rounded-card border border-slate-200 bg-white py-1 shadow-lg`}>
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
                <span className="inline-flex items-center gap-2 whitespace-nowrap [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:shrink-0">
                  {it.icon ?? autoMenuIcon(it.label)}
                  {it.label}
                </span>
                {it.hint && <span className="font-normal text-slate-500">{it.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Notulen 02: inspektor balok manual — ukuran P × L × T (P = panjang balok; mengubah P menggeser ujung kedua). */
export function BeamInspector({
  beam,
  info,
  defaults,
  title,
  extra,
  readOnly,
  onPatch,
  onDelete,
  onRestore,
  onClose,
}: {
  beam: EditBeam;
  /** Informasi besi ruas ini. */
  info?: React.ReactNode;
  defaults: { w: number; h: number };
  /** Nama lain (pondasi tanah): tanpa isian lebar & tinggi. */
  title?: string;
  extra?: React.ReactNode;
  readOnly: boolean;
  onPatch: (p: EditBeamPatch) => void;
  onDelete: () => void;
  /** Balok asli sistem yang sudah diubah: kembalikan ke bentuk asli. */
  onRestore?: () => void;
  onClose: () => void;
}) {
  const len = Math.hypot(beam.x2 - beam.x1, beam.y2 - beam.y1);
  const w = Number(beam.w) > 0 ? Number(beam.w) : defaults.w;
  const h = Number(beam.h) > 0 ? Number(beam.h) : defaults.h;
  const inp = 'h-8 w-20 rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900';
  const setLen = (L: number) => {
    if (!(L > 0.05) || !(len > 0)) return;
    const k = L / len;
    onPatch({ x2: Math.round((beam.x1 + (beam.x2 - beam.x1) * k) * 1000) / 1000, y2: Math.round((beam.y1 + (beam.y2 - beam.y1) * k) * 1000) / 1000 });
  };
  return (
    <div className="pointer-events-auto flex max-h-[62dvh] w-full max-w-md flex-col gap-2 overflow-y-auto rounded-card border border-fuchsia-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="beam-inspector">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-slate-900">
          {title ?? (beam.kind === 'SLOOF' ? 'Sloof' : beam.kind === 'RING' ? 'Ring Balok' : `Balok ${beam.kind === 'ANAK' ? 'Anak' : 'Induk'}`)} · {title ? `${(Math.round(len * 100) / 100).toLocaleString('id-ID')} m` : `${Math.round(len * 100)}×${Math.round(w * 100)}×${Math.round(h * 100)} cm`}
          <span className="ml-1.5 font-semibold text-slate-500" data-testid="beam-origin">{beam.auto ? 'asli sistem' : beam.key ? 'asli, sudah diubah' : 'tambahan'}</span>
        </span>
        <button type="button" aria-label="Tutup inspektor balok" className="grid h-7 w-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {!readOnly && (
        <>
          {beam.fixed ? (
            <p className="text-slate-600" data-testid="beam-fixed-note">Ring ini mengikuti dinding Area di bawahnya. Ubah tinggi dinding untuk menggesernya, atau hapus ringnya di sini.</p>
          ) : (
            <>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-0.5 font-semibold text-slate-600">
              P (m)
              <DraftNumber value={Math.round(len * 100) / 100} decimals={2} onCommit={setLen} className={inp} aria-label="Panjang balok" />
            </label>
            {!title && (
              <>
            <label className="flex flex-col gap-0.5 font-semibold text-slate-600">
              L (cm)
              <DraftNumber value={Math.round(w * 1000) / 10} decimals={1} onCommit={(v) => onPatch({ w: v > 0 ? v / 100 : undefined })} className={inp} aria-label="Lebar balok" />
            </label>
            <label className="flex flex-col gap-0.5 font-semibold text-slate-600">
              T (cm)
              <DraftNumber value={Math.round(h * 1000) / 10} decimals={1} onCommit={(v) => onPatch({ h: v > 0 ? v / 100 : undefined })} className={inp} aria-label="Tinggi balok" />
            </label>
              </>
            )}
          </div>
          {extra}
          <div className="grid grid-cols-4 gap-1.5">
            {(['x1', 'y1', 'x2', 'y2'] as const).map((k) => (
              <label key={k} className="flex flex-col gap-0.5 font-semibold text-slate-600">
                {k.startsWith('x') ? 'X' : 'Y'} ujung {k.endsWith('1') ? 1 : 2} (m)
                <DraftNumber value={Math.round(beam[k] * 1000) / 1000} decimals={2} onCommit={(v) => onPatch({ [k]: v })} className={`${inp} !w-full`} aria-label={`Balok ${k}`} />
              </label>
            ))}
          </div>
            </>
          )}
          <div className="flex flex-wrap gap-1.5">
            {!beam.fixed && beam.kind !== 'SLOOF' && !title && <div role="radiogroup" aria-label="Jenis balok" className="inline-flex rounded-control border border-slate-200 bg-slate-50 p-0.5">
              {(['INDUK', 'ANAK', 'RING'] as const).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={beam.kind === k} onClick={() => beam.kind !== k && onPatch({ kind: k })} className={`min-h-[28px] rounded-[6px] px-2.5 font-semibold ${beam.kind === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
                  {k === 'INDUK' ? 'Balok Induk' : k === 'ANAK' ? 'Balok Anak' : 'Ring Balok'}
                </button>
              ))}
            </div>}
            {!beam.fixed && (beam.w || beam.h) && (
              <button type="button" className={btnGhostSm} onClick={() => onPatch({ w: undefined, h: undefined })}>
                Ikut ukuran proyek
              </button>
            )}
            <button type="button" className={`${btnGhostSm} text-red-700`} onClick={onDelete} data-testid="beam-delete">
              <Trash2 /> Hapus {title ? title.toLowerCase() : beam.kind === 'SLOOF' ? 'sloof' : 'balok'}
            </button>
            {onRestore && (
              <button type="button" className={btnGhostSm} onClick={onRestore} data-testid="beam-to-original">
                <Undo2 /> Kembalikan ke asli
              </button>
            )}
          </div>
        </>
      )}
      {info}
    </div>
  );
}
