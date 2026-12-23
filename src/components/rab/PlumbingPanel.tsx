'use client';

/**
 * RaB.Ku Tahap 7: tab "Pemipaan dan Sanitasi" di Editor DWG.
 * Pilih titik sanitasi atau jalur pipa lalu klik di denah; ringkasan panjang & jumlah dihitung otomatis
 * dan masuk ke Saran RAB (bagian Sanitasi & Plumbing).
 */
import React from 'react';
import { Trash2 } from 'lucide-react';
import {
  elevMax,
  INCH_CHIP,
  INCH_MM,
  INCH_SIZES,
  PIPE_DEFAULT_INCH,
  pipeSize,
  zAt,
  PIPE_COLOR,
  PIPE_KINDS,
  PIPE_LABEL,
  POINT_KINDS,
  POINT_LABEL,
  pipeLen,
  plumbingSummary,
  BURIED_KINDS,
  hasPointInch,
  pointInch,
  SAN_LID,
  sanBox,
  setPtZ,
  setSegLen,
} from '@/lib/rab/rabPlumbing';
import { FIT_LABEL, netColor, netTotals, pipeNetOf } from '@/lib/rab/rabPipeNet';
import type { FurnitureKind, RabFurniture, RabPipeKind, RabPlumbPipe, RabPlumbPoint, RabPlumbPointKind, RabSiteModel } from '@/types/rab';
import { fixtureTol, snapFixture } from '@/lib/rab/rabFixture';
import { FURNITURE_LABEL, furnSize } from '@/lib/rab/rabFurniture';
import { layoutSite } from '@/lib/rab/rabPlan';
import { rabUid } from '@/lib/rab/rabStore';
import { PipeAutoCard } from './PipeSettings';
import { TankFields } from './TankTools';
import { PaletteItem, type ToPlan } from './PaletteDrag';
import { FurnThumb } from './FinishingPanel';
import { DraftNumber, btnGhostSm, btnPrimary, btnSecondary } from './RabUi';

export type PlumbTool =
  | null
  | { mode: 'point'; kind: RabPlumbPointKind }
  /** Revisi 14 Des: ukuran inci + elevasi titik berikutnya (cm). Pipa Tegak diganti ruas naik/turun elevasi. */
  | { mode: 'pipe'; kind: RabPipeKind; dia: number; inch: string; z: number };

/** Revisi 14 Des: tampilan pemipaan — denah lantai atau tampak dari mata angin. */
export type PipeView = 'PLAN' | 'U' | 'S' | 'T' | 'B';
export const PIPE_VIEW_LABEL: Record<Exclude<PipeView, 'PLAN'>, string> = { U: 'Tampak Utara', S: 'Tampak Selatan', T: 'Tampak Timur', B: 'Tampak Barat' };

/** Alat air yang digambar sebagai furnitur, bisa diseret langsung dari tab Pemipaan. */
const PALETTE_FURN: FurnitureKind[] = ['KRAN', 'SHOWER', 'KRAN_WC', 'WC', 'WASTAFEL', 'SINK_DAPUR', 'WATER_HEATER', 'TOWER_AIR'];

const chip = (on: boolean) =>
  `rounded-full border px-2.5 py-1 text-xs font-semibold ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');

export function PlumbingSection({
  site,
  floor,
  readOnly,
  tool,
  onTool,
  draftLen,
  onFinish,
  onCancel,
  onSave,
  fade,
  onFade,
  onRise,
  lastZ,
  view,
  onView,
  floors,
  floorLabel,
  onFloor,
  ground = false,
  onGround,
  pipeFilter = null,
  onPipeFilter,
  selPipe = null,
  onSelPipe,
  toPlan,
  selPoint = null,
  onPlaced,
}: {
  site: RabSiteModel;
  floor: number;
  readOnly?: boolean;
  tool: PlumbTool;
  onTool: (t: PlumbTool) => void;
  draftLen: number;
  onFinish: () => void;
  onCancel: () => void;
  onSave: (s: RabSiteModel) => void;
  /** Notulen 02: opasitas denah saat menggambar pemipaan (0,1–1). */
  fade: number;
  onFade: (v: number) => void;
  /** Revisi 14 Des: tambah ruas naik/turun di titik terakhir draf ke elevasi alat. */
  onRise: () => void;
  /** Elevasi titik terakhir draf (cm), null = belum ada titik. */
  lastZ: number | null;
  view: PipeView;
  onView: (v: PipeView) => void;
  floors: number[];
  floorLabel: (f: number) => string;
  onFloor: (f: number) => void;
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
  /** Alat pemipaan terpilih di denah ("P|id" titik, "F|id" furnitur). */
  selPoint?: string | null;
  onPlaced?: (key: string) => void;
}) {
  const pl = site.plumbing || { points: [], pipes: [] };
  const sum = plumbingSummary(site);
  const set = (next: typeof pl) => onSave({ ...site, plumbing: next.points.length || next.pipes.length ? next : undefined });
  const pipeKind = tool?.mode === 'pipe' ? tool.kind : null;
  const zMax = elevMax(site, floor);
  const s5 = (v: number) => Math.round(v * 20) / 20;
  const dropPoint = (kind: RabPlumbPointKind, p: { x: number; y: number }) => {
    const q: RabPlumbPoint = { id: rabUid(), floor: BURIED_KINDS.includes(kind) ? Math.min(...floors) : floor, kind, x: s5(p.x), y: s5(p.y) };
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
          <div>
            <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Alat pemipaan (seret ke denah)</div>
            <p className="mb-1 text-xs text-slate-500">Seret alat ke denah untuk menaruh, lalu seret di denah untuk memindahkan. Kran, shower, kran WC &amp; water heater otomatis menempel ke dinding terdekat, WC &amp; wastafel bila ditaruh dekat dinding; pipanya ikut menyambung ulang.</p>
            {toPlan && (
              <div className="mb-2 grid grid-cols-4 gap-1.5" data-testid="pipe-palette">
                {PALETTE_FURN.map((k) => {
                  const f0: RabFurniture = { id: 'x', kind: k, floor, x: 0, y: 0 };
                  return (
                    <PaletteItem
                      key={k}
                      toPlan={toPlan}
                      disabled={ground}
                      size={furnSize(f0)}
                      title={ground ? 'Buka denah lantai dulu' : `Seret ${FURNITURE_LABEL[k]} ke denah`}
                      testId={`pipe-tile-${k}`}
                      className="flex cursor-grab flex-col items-center gap-1 rounded-control border border-slate-200 bg-white p-1.5 text-center text-[0.6875rem] font-semibold leading-tight text-slate-700 hover:border-primary hover:bg-primary/10 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-50"
                      preview={<FurnThumb f={f0} full />}
                      onDrop={(p) => dropFixture(k, p)}
                    >
                      <FurnThumb f={f0} />
                      <span className="line-clamp-2">{FURNITURE_LABEL[k]}</span>
                    </PaletteItem>
                  );
                })}
              </div>
            )}
            <p className="mb-1 text-xs text-slate-500">Titik di bawah ini bisa diseret ke denah, atau klik dulu lalu klik di denah untuk menaruh beberapa sekaligus.</p>
            {(
              [
                ['Di Ground (tertanam)', BURIED_KINDS],
                ['Air bersih', ['SUMUR_BOR', 'METERAN_AIR', 'POMPA_TARIK', 'POMPA_DORONG']],
                ['Air kotor & air hujan', ['FLOOR_DRAIN', 'ROOF_DRAIN', 'BUANG_HUJAN']],
              ] as [string, RabPlumbPointKind[]][]
            ).map(([title, ks]) => (
              <div key={title} className="mb-1.5">
                <div className="mb-1 text-[11px] font-semibold text-slate-600">{title}</div>
                <div className="flex flex-wrap gap-1.5">
                  {ks.map((k) => (
                    <PaletteItem
                      key={k}
                      toPlan={toPlan}
                      testId={`plumb-point-${k}`}
                      title={`Seret ${POINT_LABEL[k]} ke denah, atau klik lalu klik di denah`}
                      className={`${chip(tool?.mode === 'point' && tool.kind === k)} cursor-grab active:cursor-grabbing`}
                      size={{ w: sanBox({ kind: k }).w, l: sanBox({ kind: k }).l }}
                      onTap={() => onTool(tool?.mode === 'point' && tool.kind === k ? null : { mode: 'point', kind: k })}
                      onDrop={(p) => dropPoint(k, p)}
                    >
                      {POINT_LABEL[k]}
                    </PaletteItem>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div>
            <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Jalur pipa (klik titik demi titik)</div>
            <div className="flex flex-wrap gap-1.5">
              {PIPE_KINDS.map((k) => (
                <button key={k} type="button" data-testid={`plumb-pipe-${k}`} className={chip(pipeKind === k)} onClick={() => onTool(pipeKind === k ? null : { mode: 'pipe', kind: k, inch: PIPE_DEFAULT_INCH[k], dia: INCH_MM[PIPE_DEFAULT_INCH[k]], z: tool?.mode === 'pipe' ? tool.z : 0 })}>
                  <span className="mr-1 inline-block h-2 w-3 rounded-sm align-middle" style={{ background: PIPE_COLOR[k] }} />
                  {PIPE_LABEL[k]}
                </button>
              ))}
            </div>
            {tool?.mode === 'pipe' && (
              <div className="mt-2 flex flex-col gap-2 text-xs font-semibold text-slate-600">
                <div className="flex flex-col gap-1">
                  Ukuran pipa (inci)
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Ukuran pipa (inci)">
                    {INCH_SIZES.map((k) => (
                      <button key={k} type="button" role="radio" aria-checked={tool.inch === k} className={chip(tool.inch === k)} data-testid={`pipe-inch-${k}`} onClick={() => onTool({ ...tool, inch: k, dia: INCH_MM[k] })}>
                        {INCH_CHIP[k]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2" data-testid="pipe-elev">
                  Elevasi titik berikutnya (cm)
                  <DraftNumber value={tool.z} decimals={0} aria-label="Elevasi pipa (cm)" className="h-8 w-24 rounded-control border border-slate-200 px-2 text-sm tabular-nums" onCommit={(v) => onTool({ ...tool, z: Math.max(-300, Math.min(zMax, Math.round(v))) })} />
                  <span className="w-full font-normal text-slate-500">
                    Minus = di bawah lantai. Maks. {zMax} cm (tinggi dinding + ½ tinggi balok). Contoh: −30 lalu 315 → pipa tegak 345 cm.
                  </span>
                </div>
                {lastZ != null && lastZ !== tool.z && (
                  <button type="button" className={`${btnSecondary} self-start`} data-testid="pipe-rise" onClick={onRise}>
                    {tool.z > lastZ ? 'Naik' : 'Turun'} di titik terakhir: {lastZ} → {tool.z} cm ({Math.abs(tool.z - lastZ)} cm)
                  </button>
                )}
                {(
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={btnPrimary} disabled={draftLen < 2} data-testid="plumb-finish" onClick={onFinish}>
                      Selesai pipa
                    </button>
                    <button type="button" className={btnSecondary} onClick={onCancel}>
                      Batal
                    </button>
                    <span className="text-primary">{draftLen} titik</span>
                    <span className="w-full font-normal text-slate-500">Arah pipa terkunci kelipatan 45° dan menempel ke muka dalam dinding. Klik titik pipa lama untuk melanjutkan dari elevasinya; klik lagi titik terakhir setelah mengubah elevasi untuk membuat ruas naik/turun.</span>
                  </div>
                )}
              </div>
            )}
          </div>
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
          <div data-testid="pipe-views">
            <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Tampilan pemipaan</div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={chip(view === 'PLAN' && ground)} onClick={() => { onView('PLAN'); onGround?.(); }} data-testid="pipe-view-ground">
                Ground
              </button>
              {floors.map((f) => (
                <button key={f} type="button" className={chip(view === 'PLAN' && !ground && f === floor)} onClick={() => { onView('PLAN'); onFloor(f); }} data-testid={`pipe-view-floor-${f}`}>
                  Denah {floorLabel(f)}
                </button>
              ))}
              {(Object.keys(PIPE_VIEW_LABEL) as Exclude<PipeView, 'PLAN'>[]).map((v) => (
                <button key={v} type="button" className={chip(view === v)} onClick={() => onView(v)} data-testid={`pipe-view-${v}`}>
                  {PIPE_VIEW_LABEL[v]}
                </button>
              ))}
            </div>
            {view !== 'PLAN' && <p className="mt-1 text-xs text-slate-500">Seret titik pipa ke atas/bawah untuk mengubah elevasinya (kelipatan 5 cm).</p>}
          </div>
          <div>
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
              <span>
                Transparansi denah saat menggambar <span className="tabular-nums text-slate-900">{Math.round(fade * 100)}%</span>
              </span>
              <input type="range" min={10} max={100} step={5} value={Math.round(fade * 100)} onChange={(e) => onFade(Number(e.target.value) / 100)} className="accent-primary" aria-label="Transparansi denah saat menggambar pemipaan" data-testid="plumb-fade" />
            </label>
          </div>
        </>
      )}

      <div className="rounded-control border border-slate-200 bg-white p-2.5" data-testid="plumb-summary">
        <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Ringkasan (semua lantai)</div>
        <ul className="grid grid-cols-2 gap-x-3 text-sm text-slate-700">
          {POINT_KINDS.filter((k) => sum.points[k] > 0).map((k) => (
            <li key={k}>
              {POINT_LABEL[k]}: <b className="tabular-nums">{sum.points[k]}</b>
            </li>
          ))}
        </ul>
        {sum.pipes.map((p) => (
          <div key={`${p.kind}${p.dia}`} className="text-sm text-slate-700">
            Pipa {PIPE_LABEL[p.kind].toLowerCase()} {p.size}: <b className="tabular-nums">{fmt(p.m)} m</b>
          </div>
        ))}
        {sum.knees.map((k) => (
          <div key={`${k.kind}${k.size}${k.deg}`} className="text-sm text-slate-700" data-testid="plumb-knee">
            Knee {k.deg}° {PIPE_LABEL[k.kind].toLowerCase()} {k.size}: <b className="tabular-nums">{k.n} bh</b>
          </div>
        ))}
        {!pl.points.length && !pl.pipes.length && <div className="text-xs text-slate-500">Belum ada gambar. Saran RAB memakai taksiran kasar sampai ada titik atau pipa.</div>}
      </div>

      <PipeAutoCard site={site} readOnly={!!readOnly} onSave={onSave}>
        <p className="text-xs text-slate-500">Ukuran pipa dan elevasi alat diatur di Finishing › Pemipaan.</p>
      </PipeAutoCard>
      <AutoPipeSummary site={site} />

      {pl.points
        .filter((q) => q.floor === floor && (ground || floor !== Math.min(...floors) || !BURIED_KINDS.includes(q.kind)))
        .map((q) => (
          <SanPointCard
                site={site} key={q.id} q={q} active={selPoint === `P|${q.id}`} readOnly={readOnly} onPatch={(p) => set({ ...pl, points: pl.points.map((x) => (x.id === q.id ? { ...x, ...p } : x)) })} onDelete={() => set({ ...pl, points: pl.points.filter((x) => x.id !== q.id) })} />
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

/** Pipa otomatis: panjang per ukuran, knee, T, ball valve, dan alat yang belum bisa tersambung. */
function AutoPipeSummary({ site }: { site: RabSiteModel }) {
  const net = pipeNetOf(site);
  const { pipes, fits } = netTotals(net);
  if (!pipes.length && !net.issues.length) return null;
  const valves = net.fits.filter((f) => f.type === 'VALVE');
  return (
    <div className="rounded-control border border-slate-200 bg-white p-2.5" data-testid="auto-pipe-summary">
      <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Pipa otomatis (semua lantai)</div>
      {net.issues.map((t) => (
        <p key={t} className="mb-1 rounded-control bg-amber-50 px-2 py-1 text-xs text-amber-800" data-testid="auto-pipe-issue">
          {t}
        </p>
      ))}
      {net.notes.map((t) => (
        <p key={t} className="mb-1 rounded-control bg-sky-50 px-2 py-1 text-xs text-sky-900" data-testid="auto-pipe-note">
          {t}
        </p>
      ))}
      {pipes.map((p) => (
        <div key={`${p.kind}${p.inch}`} className="flex items-center justify-between gap-2 text-sm text-slate-700">
          <span>
            <span className="mr-1 inline-block h-2 w-3 rounded-sm align-middle" style={{ background: netColor(p.kind) }} />
            {PIPE_LABEL[p.kind]} {INCH_CHIP[p.inch as keyof typeof INCH_CHIP] ?? `${p.inch}"`}
          </span>
          <b className="tabular-nums">{fmt(p.m)} m</b>
        </div>
      ))}
      {fits.length > 0 && <div className="my-1 border-t border-slate-100" />}
      {fits.map((f) => (
        <div key={`${f.type}${f.kind}${f.inch}`} className="flex items-center justify-between gap-2 text-sm text-slate-700" data-testid={`auto-fit-${f.type}`}>
          <span>
            {FIT_LABEL[f.type]} {PIPE_LABEL[f.kind].toLowerCase()} {INCH_CHIP[f.inch as keyof typeof INCH_CHIP] ?? `${f.inch}"`}
          </span>
          <b className="tabular-nums">{f.n} bh</b>
        </div>
      ))}
      {valves.length > 0 && <p className="mt-1 text-xs text-slate-500">Letak ball valve: {valves.map((f) => f.why).filter(Boolean).join(', ')}.</p>}
    </div>
  );
}

const field = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-sm tabular-nums';
const lbl = 'flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-600';

/** Revisi 15 Des: titik sanitasi diedit seperti ruangan (ukuran P × L × kedalaman, putar, posisi, hapus). */
function SanPointCard({ site, q, active, readOnly, onPatch, onDelete }: { site: RabSiteModel; q: RabPlumbPoint; active?: boolean; readOnly?: boolean; onPatch: (p: Partial<RabPlumbPoint>) => void; onDelete: () => void }) {
  const buried = BURIED_KINDS.includes(q.kind);
  const inch = hasPointInch(q.kind);
  const sized = q.kind !== 'ROOF_DRAIN' && q.kind !== 'BUANG_HUJAN';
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
