'use client';
/** 31 Des: pilihan motif keramik (bawaan sistem + gambar upload) dan isian satu keramik; dipakai lantai & dinding, di RAB maupun DWG Editor. */
import React from 'react';
import { ImagePlus } from 'lucide-react';
import type { MasterFinishingAsset, RabFloorTile, RabWallTile } from '@/types/rab';
import { designTile, TILE_DESIGN_TARGET, useFinishAssets } from '@/lib/rab/rabAssets';
import { motifOf, TILE_KIND_LABEL, TILE_MOTIFS, TILE_PATTERN_LABEL, TILE_PRESETS, tileColor, withDesign, withMotif } from '@/lib/rab/rabFloorTile';
import { WALL_TILE_MAX, WALL_TILE_MIN, wallTileH } from '@/lib/rab/rabWallTile';
import { ColorField } from './RoomPaintSection';
import { DraftNumber, Toggle } from './RabUi';
import { SurfaceField, TILE_KINDS, TileDesignForm, TileSizeFields } from './TileDesignForm';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';

type Tile = Pick<RabFloorTile, 'kind' | 'look' | 'color' | 'design_id'>;
/** Angka acak tetap per nomor, supaya gambar kecilnya tidak berubah tiap digambar. */
const rnd = (i: number) => ((Math.sin(i * 127.1 + 11.7) * 43758.5453) % 1 + 1) % 1;

export function useTileDesigns(): MasterFinishingAsset[] {
  const { rows } = useFinishAssets();
  return React.useMemo(() => rows.filter((a) => a.target === TILE_DESIGN_TARGET && a.tile), [rows]);
}

/** Gambar kecil motif: foto upload, atau serat bahannya. */
export function MotifSwatch({ t, className = 'h-10 w-10' }: { t: Tile; className?: string }) {
  const designs = useTileDesigns();
  const pic = t.design_id ? designs.find((a) => a.asset_id === t.design_id)?.image : undefined;
  if (pic) return <img src={pic} alt="" className={`${className} shrink-0 rounded-[6px] border border-slate-200 object-cover`} />;
  const look = t.look ?? t.kind;
  const col = tileColor({ ...t, p_cm: 60, l_cm: 60 });
  const dark = parseInt(col.slice(1, 3), 16) + parseInt(col.slice(3, 5), 16) + parseInt(col.slice(5, 7), 16) < 330;
  const [ink, lite] = dark ? ['#ffffff', '#000000'] : ['#000000', '#ffffff'];
  const wood = look === 'VINYL' || look === 'PARKET';
  return (
    <svg viewBox="0 0 40 40" preserveAspectRatio="xMidYMid slice" className={`${className} shrink-0 rounded-[6px] border border-slate-200`} aria-hidden>
      <rect width="40" height="40" fill={col} />
      {(look === 'MARMER' || look === 'GRANIT') && [0, 1, 2].map((i) => <path key={i} d={`M-2 ${8 + i * 13} C 10 ${rnd(i) * 40}, 24 ${rnd(i + 5) * 40}, 42 ${4 + i * 14}`} fill="none" stroke={ink} strokeOpacity={0.2} strokeWidth={0.7 + rnd(i + 9)} />)}
      {(look === 'TERASO' || look === 'BATU_ALAM') && Array.from({ length: look === 'TERASO' ? 34 : 22 }, (_, i) => <circle key={i} cx={rnd(i) * 40} cy={rnd(i + 50) * 40} r={look === 'TERASO' ? 0.6 + rnd(i + 90) * 1.1 : 1 + rnd(i + 90) * 3} fill={i % 3 ? ink : lite} fillOpacity={look === 'TERASO' ? 0.35 : 0.12} />)}
      {wood && Array.from({ length: 11 }, (_, i) => <path key={i} d={`M0 ${i * 3.8 + 1} H40`} stroke={ink} strokeOpacity={0.08 + rnd(i) * 0.14} strokeWidth={0.5 + rnd(i + 20)} />)}
      <path d="M0 20 H40 M20 0 V40" stroke={ink} strokeOpacity={0.28} strokeWidth="0.8" />
    </svg>
  );
}

export const motifName = (t: Pick<RabFloorTile, 'motif' | 'design_id' | 'name' | 'color'>) => (t.design_id ? t.name || 'Gambar upload' : (motifOf(t)?.name ?? (t.color ? `Warna ${t.color.toUpperCase()}` : 'Polos bawaan')));

export function MotifPicker<T extends RabFloorTile>({ value, disabled, onPick, testId, upload = true, wall }: { value: T; disabled?: boolean; onPick: (t: T) => void; testId: string; upload?: boolean; wall?: boolean }) {
  const designs = useTileDesigns();
  const [form, setForm] = React.useState(false);
  const cell = (on: boolean) => `flex min-w-0 flex-col items-center gap-1 rounded-control border-[1.5px] p-1.5 text-center text-[0.6875rem] font-semibold leading-tight disabled:opacity-60 ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;
  return (
    <div className="flex flex-col gap-1.5" data-testid={`${testId}-motifs`}>
      <span className="text-xs font-semibold text-slate-600">
        Motif <span className="font-medium text-slate-500">· {motifName(value)}</span>
      </span>
      <div className="grid max-h-56 grid-cols-[repeat(auto-fill,minmax(72px,1fr))] gap-1.5 overflow-y-auto overscroll-contain" role="group" aria-label="Motif keramik">
        {upload && !disabled && (
          <button type="button" className={`${cell(false)} border-dashed`} onClick={() => setForm(!form)} aria-expanded={form} data-testid={`${testId}-upload`}>
            <span className="grid h-10 w-full place-items-center text-slate-600">
              <ImagePlus className="h-5 w-5" />
            </span>
            Upload motif
          </button>
        )}
        {designs.map((a) => (
          <button key={a.asset_id} type="button" disabled={disabled} aria-pressed={value.design_id === a.asset_id} className={cell(value.design_id === a.asset_id)} onClick={() => onPick(withDesign(value, designTile(a)!))} title={a.name} data-testid={`${testId}-design`}>
            <MotifSwatch t={designTile(a)!} className="h-10 w-full" />
            <span className="line-clamp-2 break-words">{a.name}</span>
          </button>
        ))}
        {TILE_MOTIFS.map((m) => (
          <button key={m.id} type="button" disabled={disabled} aria-pressed={!value.design_id && value.motif === m.id} className={cell(!value.design_id && value.motif === m.id)} onClick={() => onPick(withMotif(value, m))} data-testid={`${testId}-motif-${m.id}`}>
            <MotifSwatch t={{ kind: m.look, color: m.color }} className="h-10 w-full" />
            {m.name}
          </button>
        ))}
      </div>
      {form && (
        <TileDesignForm
          wall={wall}
          onCancel={() => setForm(false)}
          onSaved={(a) => {
            setForm(false);
            onPick(withDesign(value, designTile(a)!));
          }}
        />
      )}
    </div>
  );
}

/** Isian lengkap satu keramik. `wall` = keramik dinding (ada tinggi pasang & arah keping). */
export function TileEditor<T extends RabFloorTile>({ value: t, wall, disabled, onChange, testId }: { value: T; wall?: boolean; disabled?: boolean; onChange: (t: T) => void; testId: string }) {
  const patch = (p: Partial<RabWallTile>) => {
    const next = { ...t, ...p } as T;
    (Object.keys(next) as (keyof T)[]).forEach((k) => next[k] === undefined && delete next[k]);
    onChange(next);
  };
  const resize = (p_cm: number, l_cm: number) => {
    // Isi per dus mengikuti kemasan umum ukuran barunya; ukuran tanpa kemasan umum dikosongkan supaya tidak salah hitung.
    const pack = TILE_PRESETS.find((x) => x.p_cm === Math.min(p_cm, l_cm) && x.l_cm === Math.max(p_cm, l_cm))?.pack;
    patch({ p_cm, l_cm, pack });
  };
  return (
    <div className="flex flex-col gap-2.5" data-testid={testId}>
      <MotifPicker value={t} disabled={disabled} onPick={onChange} testId={testId} wall={wall} />
      {!t.design_id && (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">Warna</span>
          <ColorField label={wall ? 'keramik dinding' : 'keramik lantai'} value={t.color} placeholder={tileColor({ ...t, color: undefined })} disabled={disabled} onChange={(h) => patch({ color: h })} testId={`${testId}-color`} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <SurfaceField value={t.surface} disabled={disabled} onChange={(surface) => patch({ surface })} testId={testId} />
        <label className={lbl}>
          Bahan
          <select className={field} disabled={disabled} value={t.kind} onChange={(e) => patch({ kind: e.target.value as RabFloorTile['kind'] })} data-testid={`${testId}-kind`}>
            {TILE_KINDS.map((k) => (
              <option key={k} value={k}>
                {TILE_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <TileSizeFields key={t.design_id ?? 'own'} p={t.p_cm} l={t.l_cm} disabled={disabled} onChange={resize} testId={testId} />
        {wall && (
          <label className={lbl}>
            Tinggi pasang (m)
            <DraftNumber value={wallTileH(t as RabWallTile)} decimals={2} disabled={disabled} onCommit={(v) => v > 0 && patch({ h: Math.min(WALL_TILE_MAX, Math.max(WALL_TILE_MIN, v)) })} className={`${field} text-right`} aria-label="Tinggi pasang keramik dinding (m)" data-testid={`${testId}-h`} />
          </label>
        )}
        <label className={lbl}>
          Pola pasang
          <select className={field} disabled={disabled} value={t.pattern ?? 'LURUS'} onChange={(e) => patch({ pattern: e.target.value === 'LURUS' ? undefined : (e.target.value as RabFloorTile['pattern']) })} data-testid={`${testId}-pattern`}>
            {(Object.keys(TILE_PATTERN_LABEL) as NonNullable<RabFloorTile['pattern']>[]).map((k) => (
              <option key={k} value={k}>
                {TILE_PATTERN_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className={lbl}>
          Isi per dus (keping)
          <DraftNumber value={t.pack ?? 0} decimals={0} disabled={disabled} onCommit={(v) => patch({ pack: v > 0 ? Math.round(v) : undefined })} className={`${field} text-right`} aria-label="Isi per dus (keping)" data-testid={`${testId}-pack`} />
        </label>
      </div>
      {(Math.abs(t.p_cm - t.l_cm) > 0.01 || t.pattern === 'BATA') && (
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-slate-600">{wall ? 'Keping berdiri (sisi panjang tegak)' : 'Putar arah pasang 90°'}</span>
          <Toggle checked={!!t.turn} disabled={disabled} label={wall ? 'Keping berdiri' : 'Putar arah pasang 90°'} onChange={(v) => patch({ turn: v || undefined })} />
        </div>
      )}
    </div>
  );
}
