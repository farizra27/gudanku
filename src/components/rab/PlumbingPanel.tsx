'use client';

/**
 * RaB.Ku Tahap 7: tab "Pemipaan dan Sanitasi" di Editor DWG.
 * Pilih titik sanitasi atau jalur pipa lalu klik di denah; ringkasan panjang & jumlah dihitung otomatis
 * dan masuk ke Saran RAB (bagian Sanitasi & Plumbing).
 */
import React from 'react';
import { Hand, Plus, Trash2 } from 'lucide-react';
import {
  INCH_CHIP,
  INCH_MM,
  INCH_SIZES,
  pipeSize,
  zAt,
  PIPE_COLOR,
  PIPE_KINDS,
  PIPE_LABEL,
  POINT_LABEL,
  pipeLen,
  BURIED_KINDS,
  ELEV_KINDS,
  outletLook,
  OUTLET_KINDS,
  pointElev,
  hasPointInch,
  pointInch,
  SAN_LID,
  sanBox,
  dropPoint as removePoint,
  elevRange,
  setPtZ,
  setSegLen,
} from '@/lib/rab/rabPlumbing';
import type { FurnitureKind, RabFurniture, RabPipeKind, RabPlumbPipe, RabPlumbPoint, RabPlumbPointKind, RabSiteModel } from '@/types/rab';
import { fixtureTol, snapFixture } from '@/lib/rab/rabFixture';
import { FURNITURE_LABEL, furnSize } from '@/lib/rab/rabFurniture';
import { layoutSite } from '@/lib/rab/rabPlan';
import { rabUid } from '@/lib/rab/rabStore';
import { PipeAutoCard } from './PipeSettings';
import { RoofDrainFields } from './RoofDrainFields';
import { TankFields } from './TankTools';
import { PipeSummary } from './PipeSummary';
import { PointIso, PointPlan } from './PointThumb';
import { PaletteItem, type ToPlan } from './PaletteDrag';
import { FurnThumb } from './FinishingPanel';
import { DraftNumber, btnGhostSm } from './RabUi';

export type PlumbTool = null | { mode: 'point'; kind: RabPlumbPointKind; look?: 1 | 2 };

/** Alat air yang digambar sebagai furnitur, bisa diseret langsung dari tab Pemipaan. */
const PALETTE_FURN: FurnitureKind[] = ['KRAN', 'SHOWER', 'KRAN_WC', 'WC', 'WASTAFEL', 'SINK_DAPUR', 'WATER_HEATER', 'TOWER_AIR'];

/** Titik pemipaan bergambar di panel; pembuangan punya dua tampilan. */
type Tile = { kind: RabPlumbPointKind; look?: 1 | 2; name?: string; sub?: string };
const TILES: [string, Tile[]][] = [
  ['Sumber air & pompa', [{ kind: 'SUMUR_BOR' }, { kind: 'METERAN_AIR' }, { kind: 'POMPA_TARIK' }, { kind: 'POMPA_DORONG' }, { kind: 'GROUND_TANK', sub: 'Tangki bawah tanah' }]],
  ['Air hujan', [{ kind: 'ROOF_DRAIN' }, { kind: 'BUANG_HUJAN', look: 1, name: 'Buang air hujan 1', sub: '(bak bergril)' }, { kind: 'BUANG_HUJAN', look: 2, name: 'Buang air hujan 2', sub: '(pipa)' }]],
  ['Air kotor', [{ kind: 'FLOOR_DRAIN' }, { kind: 'BUANG_GOT', look: 1, name: 'Buang got 1', sub: '(bak bergril)' }, { kind: 'BUANG_GOT', look: 2, name: 'Buang got 2', sub: '(knee condong)' }, { kind: 'KONTROL' }, { kind: 'SEPTIC' }, { kind: 'PIPA_ANGIN' }, { kind: 'RESAPAN' }]],
];
const tiles = new Map<string, RabPlumbPoint>();
/** Titik contoh untuk gambar kecilnya (sumur bor digambar pendek supaya kepalanya terlihat). */
const tileOf = (kind: RabPlumbPointKind, look?: 1 | 2): RabPlumbPoint => {
  const key = `${kind}${look ?? ''}`;
  if (!tiles.has(key)) tiles.set(key, { id: key, kind, floor: 1, x: 0, y: 0, ...(look ? { look } : {}), ...(kind === 'SUMUR_BOR' ? { elev: 0, d: 0.9 } : {}) });
  return tiles.get(key)!;
};

const tileCls = (on: boolean) =>
  `relative flex min-w-0 cursor-grab rounded-control border text-[0.6875rem] font-semibold leading-tight text-slate-800 shadow-sm active:cursor-grabbing ${on ? 'border-primary bg-primary/15' : 'border-slate-200 bg-white hover:border-primary hover:bg-primary/10'}`;
const TileHead = ({ title, info }: { title: string; info: string }) => (
  <div className="mb-1.5 flex items-baseline justify-between gap-2">
    <span className="text-xs font-bold uppercase tracking-wide text-slate-900">{title}</span>
    <span className="shrink-0 text-xs text-slate-500">{info}</span>
  </div>
);
const chip = (on: boolean) =>
  `rounded-full border px-2.5 py-1 text-xs font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');

export function PlumbingSection({
  site,
  floor,
  readOnly,
  tool,
  adding = false,
  onAdd,
  onTool,
  onSave,
  floors,
  ground = false,
  onGround,
  pipeFilter = null,
  onPipeFilter,
  selPipe = null,
  onSelPipe,
  toPlan,
  toFurn = toPlan,
  selPoint = null,
  onPlaced,
}: {
  site: RabSiteModel;
  floor: number;
  readOnly?: boolean;
  tool: PlumbTool;
  onTool: (t: PlumbTool) => void;
  /** Alat gambar pipa tambahan. */
  adding?: boolean;
  onAdd?: () => void;
  onSave: (s: RabSiteModel) => void;
  floors: number[];
  /** Tab Ground 2D sedang aktif: septictank, resapan & bak kontrol. */
  ground?: boolean;
  onGround?: () => void;
  /** Revisi 15 Des: filter tampilan pipa (hanya satu jenis + elevasi tiap titik & panjang tiap ruas). */
  pipeFilter?: RabPipeKind | null;
  onPipeFilter?: (k: RabPipeKind | null) => void;
  selPipe?: string | null;
  onSelPipe?: (id: string | null) => void;
  /** Seret alat dari panel ke denah. */
  toPlan?: ToPlan;
  /** Seperti toPlan, tetapi juga berlaku di 3D (alat sanitair). */
  toFurn?: ToPlan;
  /** Alat pemipaan terpilih di denah ("P|id" titik, "F|id" furnitur). */
  selPoint?: string | null;
  onPlaced?: (key: string) => void;
}) {
  const pl = site.plumbing || { points: [], pipes: [] };
  const set = (next: typeof pl) => onSave({ ...site, plumbing: next.points.length || next.pipes.length ? next : undefined });
  const s5 = (v: number) => Math.round(v * 20) / 20;
  const dropPoint = (kind: RabPlumbPointKind, p: { x: number; y: number }, look?: 1 | 2) => {
    const q: RabPlumbPoint = { id: rabUid(), floor: BURIED_KINDS.includes(kind) ? Math.min(...floors) : floor, kind, x: s5(p.x), y: s5(p.y), ...(look ? { look } : {}) };
    set({ ...pl, points: [...pl.points, q] });
    onTool(null);
    if (BURIED_KINDS.includes(kind)) onGround?.();
    onPlaced?.(`P|${q.id}`);
  };
  const dropFixture = (kind: FurnitureKind, p: { x: number; y: number }) => {
    const f: RabFurniture = { id: rabUid(), kind, floor, x: s5(p.x), y: s5(p.y) };
    onSave({ ...site, furniture: [...(site.furniture || []), snapFixture(site, f, layoutSite(site), fixtureTol(kind))] });
    onPlaced?.(`F|${f.id}`);
  };
  return (
    <div className="flex flex-col gap-3" data-testid="plumbing-panel">
      {!readOnly && (
        <>
          <div data-testid="pipe-filter">
            <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Filter pipa</div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={chip(!pipeFilter)} onClick={() => onPipeFilter?.(null)} data-testid="pipe-filter-all">
                Semua
              </button>
              {PIPE_KINDS.map((k) => (
                <button key={k} type="button" className={chip(pipeFilter === k)} onClick={() => onPipeFilter?.(pipeFilter === k ? null : k)} data-testid={`pipe-filter-${k}`}>
                  <span className="mr-1 inline-block h-2 w-3 rounded-sm align-middle" style={{ background: PIPE_COLOR[k] }} />
                  Pipa {k === 'BERSIH' ? 'Bersih' : k === 'KOTOR' ? 'Kotor' : 'Hujan'}
                </button>
              ))}
            </div>
            {pipeFilter && <p className="mt-1 text-xs text-slate-500">Hanya pipa {PIPE_LABEL[pipeFilter].toLowerCase()} yang tampil, lengkap dengan elevasi tiap titik dan panjang tiap ruas. Klik pipa di kanvas atau di daftar untuk mengubah ukuran, elevasi, panjang ruas, atau menghapus.</p>}
          </div>
          <div>
            <p className="mb-3 flex items-center gap-2 rounded-control border border-[#f2dc8a] bg-[#fdf6dc] px-2.5 py-2 text-xs text-[#5c4500]" data-testid="pipe-hint">
              <Hand className="h-4 w-4 shrink-0" aria-hidden />
              <span>Seret ke denah atau ketuk lalu tempatkan · Kiri: 2D Denah, Kanan: 3D.</span>
            </p>
            {toPlan && (
              <>
                <TileHead title="Alat sanitair & titik air" info={`${PALETTE_FURN.length} item · Seret`} />
                <div className="mb-1 grid grid-cols-4 gap-1.5" data-testid="pipe-palette">
                  {PALETTE_FURN.map((k) => {
                    const f0: RabFurniture = { id: 'x', kind: k, floor, x: 0, y: 0 };
                    return (
                      <PaletteItem
                        key={k}
                        toPlan={toFurn}
                        disabled={ground}
                        size={furnSize(f0)}
                        title={ground ? 'Buka denah lantai dulu' : `Seret ${FURNITURE_LABEL[k]} ke denah atau 3D`}
                        testId={`pipe-tile-${k}`}
                        className={`${tileCls(false)} flex-col gap-1 px-1 pb-1.5 pt-2 text-center disabled:cursor-not-allowed disabled:opacity-50`}
                        preview={<FurnThumb f={f0} full />}
                        onDrop={(p) => dropFixture(k, p)}
                      >
                        <span className="w-full px-1.5">
                          <FurnThumb f={f0} />
                        </span>
                        <span className="line-clamp-2">{FURNITURE_LABEL[k]}</span>
                      </PaletteItem>
                    );
                  })}
                </div>
                <p className="mb-3 text-[0.6875rem] text-slate-500">Kran, shower, kran WC, water heater, WC &amp; wastafel menempel sendiri ke dinding terdekat, dan pipanya ikut menyambung.</p>
              </>
            )}
            {TILES.map(([title, list]) => {
              const three = list.length === 3;
              return (
                <div key={title} className="mb-3">
                  <TileHead title={title} info={`${list.length} item · 2D / 3D`} />
                  <div className={`grid gap-1.5 ${three ? 'grid-cols-3' : 'grid-cols-2'}`}>
                    {list.map(({ kind: k, look, name, sub }, i) => {
                      const on = tool?.mode === 'point' && tool.kind === k && tool.look === look;
                      const q = tileOf(k, look);
                      const label = name || POINT_LABEL[k];
                      const wide = !three && i === list.length - 1 && i % 2 === 0;
                      const text = (
                        <span className={`min-w-0 ${three ? 'w-full' : 'flex-1'}`}>
                          <span className="line-clamp-2">{label}</span>
                          {sub && <span className="block font-normal text-slate-500">{sub}</span>}
                        </span>
                      );
                      return (
                        <PaletteItem
                          key={`${k}${look ?? ''}`}
                          toPlan={toPlan}
                          testId={`plumb-point-${k}${look ? `-${look}` : ''}`}
                          title={`Seret ${label} ke denah, atau klik lalu klik di denah`}
                          className={`${tileCls(on)} ${three ? 'flex-col gap-1.5 p-1.5' : 'items-center gap-1.5 px-1.5 py-1.5'} text-left ${wide ? 'col-span-2' : ''}`}
                          size={{ w: sanBox({ kind: k }).w, l: sanBox({ kind: k }).l }}
                          onTap={() => onTool(on ? null : { mode: 'point', kind: k, ...(look ? { look } : {}) })}
                          onDrop={(p) => dropPoint(k, p, look)}
                        >
                          {three ? (
                            <span className="grid w-full grid-cols-2 divide-x divide-slate-200">
                              <PointPlan q={q} className="h-10 w-full px-1" />
                              <PointIso q={q} className="h-10 w-full px-1.5" />
                            </span>
                          ) : (
                            <PointPlan q={q} className="h-9 w-9 shrink-0" />
                          )}
                          {text}
                          {!three && <PointIso q={q} className="h-10 w-10 shrink-0" />}
                        </PaletteItem>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <PipeAutoCard site={site} readOnly={!!readOnly} onSave={onSave}>
        <p className="text-xs text-slate-500">Ukuran pipa dan elevasi alat diatur di Finishing › Pemipaan.</p>
        {!readOnly && onAdd && (
          <button type="button" aria-pressed={adding} className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-control border px-3 text-xs font-semibold ${adding ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`} onClick={onAdd} data-testid="pipe-add-start">
            <Plus size={14} /> {adding ? 'Batal tambah pipa' : 'Tambah pipa sendiri'}
          </button>
        )}
      </PipeAutoCard>
      <PipeSummary site={site} onSite={readOnly ? undefined : onSave} />

      {pl.points
        .filter((q) => q.floor === floor && (ground || floor !== Math.min(...floors) || !BURIED_KINDS.includes(q.kind)))
        .map((q) => (
          <SanPointCard
                site={site} key={q.id} q={q} active={selPoint === `P|${q.id}`} readOnly={readOnly} onSite={onSave} onPatch={(p) => set({ ...pl, points: pl.points.map((x) => (x.id === q.id ? { ...x, ...p } : x)) })} onDelete={() => onSave(removePoint(site, q.id))} />
        ))}
      {pl.pipes
        .filter((q) => q.floor === floor && (!pipeFilter || q.kind === pipeFilter))
        .map((q) => (
          <PipeCard
            key={q.id}
            p={q}
            open={selPipe === q.id}
            readOnly={readOnly}
            onOpen={() => onSelPipe?.(selPipe === q.id ? null : q.id)}
            onPatch={(np) => set({ ...pl, pipes: pl.pipes.map((x) => (x.id === q.id ? np : x)) })}
            onDelete={() => {
              set({ ...pl, pipes: pl.pipes.filter((x) => x.id !== q.id) });
              onSelPipe?.(null);
            }}
          />
        ))}
    </div>
  );
}

const field = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-sm tabular-nums';
const lbl = 'flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-600';

/** Revisi 15 Des: titik sanitasi diedit seperti ruangan (ukuran P × L × kedalaman, putar, posisi, hapus). */
function SanPointCard({ site, q, active, readOnly, onSite, onPatch, onDelete }: { site: RabSiteModel; onSite: (s: RabSiteModel) => void; q: RabPlumbPoint; active?: boolean; readOnly?: boolean; onPatch: (p: Partial<RabPlumbPoint>) => void; onDelete: () => void }) {
  const buried = BURIED_KINDS.includes(q.kind);
  const inch = hasPointInch(q.kind);
  const outlet = OUTLET_KINDS.includes(q.kind);
  const sized = q.kind !== 'ROOF_DRAIN' && q.kind !== 'PIPA_ANGIN' && !outlet;
  const b = sanBox(q);
  const box = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (active) box.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  return (
    <div ref={box} className={`flex flex-col gap-2 rounded-control border bg-white p-2 ${active ? 'border-sky-600 ring-1 ring-sky-600' : 'border-slate-200'}`} data-testid="plumb-item">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="min-w-0 truncate font-semibold">
          {POINT_LABEL[q.kind]} <span className="font-normal text-slate-500">({fmt(q.x)}, {fmt(q.y)})</span>
        </span>
        {!readOnly && (
          <button type="button" className={btnGhostSm} aria-label="Hapus" onClick={onDelete}>
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
      {sized && (
        <div className="grid grid-cols-4 gap-1.5" data-testid="san-size">
          {(
            [
              ['P (m)', b.w, (v: number) => onPatch({ w: v })],
              ['L (m)', b.l, (v: number) => onPatch({ l: v })],
              [q.kind === 'POMPA_TARIK' || q.kind === 'POMPA_DORONG' || q.kind === 'METERAN_AIR' ? 'Tinggi (m)' : 'Dalam (m)', b.d, (v: number) => onPatch({ d: v })],
              ['Putar (°)', Number(q.rot) || 0, (v: number) => onPatch({ rot: ((v % 360) + 360) % 360 || undefined })],
            ] as [string, number, (v: number) => void][]
          ).map(([t, v, fn], i) => (
            <label key={t} className={lbl}>
              {t}
              <DraftNumber value={Math.round(v * 100) / 100} decimals={i === 3 ? 0 : 2} disabled={readOnly} onCommit={(x) => (i === 3 ? fn(x) : x > 0 && fn(x))} className={field} aria-label={`${t} ${POINT_LABEL[q.kind]}`} />
            </label>
          ))}
        </div>
      )}
      {q.kind === 'GROUND_TANK' && <TankFields site={site} q={q} readOnly={readOnly} onPatch={onPatch} />}
      {buried && q.kind !== 'GROUND_TANK' && <p className="text-[11px] text-slate-500">Ukuran luar, sudah termasuk tutup beton {Math.round(SAN_LID * 100)} cm.</p>}
      {ELEV_KINDS.includes(q.kind) && (
        <div className="flex flex-col gap-1" data-testid="point-elev">
          <label className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
            Elevasi dari muka tanah / lantai (cm)
            <DraftNumber value={Math.round(pointElev(q) * 100)} decimals={0} disabled={readOnly} onCommit={(v) => onPatch({ elev: Math.max(elevRange(q)[0], Math.min(elevRange(q)[1], Math.round(v) / 100)) })} className={`${field} !w-20`} aria-label={`Elevasi ${POINT_LABEL[q.kind]} (cm)`} />
          </label>
          <p className="text-[11px] text-slate-500">{q.kind === 'PIPA_ANGIN' ? 'Tinggi mulut pipa angin. Pipanya tersambung sendiri dari septictank terdekat.' : 'Minus = tertanam di dalam bak bertutup rata tanah. 0 = di atas muka tanah.'}</p>
        </div>
      )}
      {q.kind === 'ROOF_DRAIN' && <RoofDrainFields site={site} q={q} readOnly={readOnly} onSite={onSite} />}
      {outlet && (
        <div className="flex flex-col gap-1">
          <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={`Tampilan ${POINT_LABEL[q.kind]}`} data-testid="point-look">
            {([1, 2] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={outletLook(q) === k} disabled={readOnly || (k === 1 && q.floor > 1)} className={`flex items-center gap-1.5 rounded-control border p-1 text-left text-[11px] font-semibold disabled:opacity-50 ${outletLook(q) === k ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} onClick={() => onPatch({ look: k })}>
                <PointIso q={tileOf(q.kind, k)} className="h-9 w-10 shrink-0" />
                {k === 1 ? 'Bak bergril' : 'Ujung pipa'}
              </button>
            ))}
          </div>
          {q.floor > 1 && <p className="text-[11px] text-slate-500">Di lantai atas pembuangan selalu berupa ujung pipa.</p>}
        </div>
      )}
      {inch && (
        <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={`Ukuran pipa ${POINT_LABEL[q.kind]}`} data-testid="point-inch">
          {(['2', '3', '4'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={pointInch(q) === k} disabled={readOnly} className={chip(pointInch(q) === k)} onClick={() => onPatch({ inch: k })}>
              {INCH_CHIP[k]}
            </button>
          ))}
          <button type="button" disabled={readOnly} className={btnGhostSm} onClick={() => onPatch({ rot: ((Number(q.rot) || 0) + 90) % 360 || undefined })}>
            Putar 90°
          </button>
        </div>
      )}
    </div>
  );
}

/** Revisi 15 Des: edit pipa — ukuran, elevasi tiap titik, panjang tiap ruas, hapus. */
function PipeCard({ p, open, readOnly, onOpen, onPatch, onDelete }: { p: RabPlumbPipe; open: boolean; readOnly?: boolean; onOpen: () => void; onPatch: (p: RabPlumbPipe) => void; onDelete: () => void }) {
  return (
    <div className={`flex flex-col gap-2 rounded-control border p-2 ${open ? 'border-sky-400 bg-sky-50/50' : 'border-slate-200 bg-slate-50'}`} data-testid="plumb-item">
      <div className="flex items-center justify-between gap-2 text-sm">
        <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={onOpen} data-testid="pipe-card-open">
          <span className="mr-1 inline-block h-2 w-3 rounded-sm align-middle" style={{ background: PIPE_COLOR[p.kind] }} />
          {p.vert ? `Pipa tegak ${p.vert.dir === 'NAIK' ? 'naik' : 'turun'}` : 'Pipa'} {PIPE_LABEL[p.kind].toLowerCase()} {pipeSize(p)} · {fmt(pipeLen(p))} m{p.z?.length ? ` · EL ${zAt(p, 0)}→${zAt(p, p.pts.length - 1)} cm` : ''}
        </button>
        {!readOnly && (
          <button type="button" className={btnGhostSm} aria-label="Hapus pipa" onClick={onDelete} data-testid="pipe-delete">
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
      {open && !p.vert && (
        <div className="flex flex-col gap-2" data-testid="pipe-editor">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Ukuran pipa">
            {INCH_SIZES.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={p.inch === k} disabled={readOnly} className={chip(p.inch === k)} onClick={() => onPatch({ ...p, inch: k, dia: INCH_MM[k] })} data-testid={`pipe-edit-inch-${k}`}>
                {INCH_CHIP[k]}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[auto_1fr_1fr] items-end gap-1.5 text-[11px] font-semibold text-slate-600">
            <span>Titik</span>
            <span>EL (cm)</span>
            <span>Ruas ke titik berikut (m)</span>
            {p.pts.map((q, i) => {
              const nx = p.pts[i + 1];
              const segL = nx ? Math.hypot(nx[0] - q[0], nx[1] - q[1]) : 0;
              return (
                <React.Fragment key={i}>
                  <span className="pb-2 tabular-nums">{i + 1}</span>
                  <DraftNumber value={zAt(p, i)} decimals={0} disabled={readOnly} onCommit={(v) => onPatch(setPtZ(p, i, v))} className={field} aria-label={`Elevasi titik ${i + 1}`} data-testid={`pipe-z-${i}`} />
                  {nx && segL >= 0.005 ? (
                    <DraftNumber value={Math.round(segL * 100) / 100} decimals={2} disabled={readOnly} onCommit={(v) => v > 0 && onPatch(setSegLen(p, i, v))} className={field} aria-label={`Panjang ruas ${i + 1}`} data-testid={`pipe-len-${i}`} />
                  ) : (
                    <span className="pb-2 text-slate-400">{nx ? `tegak ${Math.abs(zAt(p, i + 1) - zAt(p, i))} cm` : '—'}</span>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
