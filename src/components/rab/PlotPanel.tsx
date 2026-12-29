'use client';
/** 26 Des: tab Luas Tanah. Bidangnya tidak menambah luas bangunan dan tidak masuk RAB; dinding & strukturnya (bila diberi) masuk RAB. */
import React from 'react';
import { ArrowUpToLine, ChevronDown, Copy, Eye, EyeOff, Lock, LockOpen, Plus, RotateCcw, RotateCw, Scissors, ArrowDownToLine, Trash2 } from 'lucide-react';
import type { RabPlot, RabSiteModel } from '@/types/rab';
import { rabUid } from '@/lib/rab/rabId';
import { bboxOf, type Pt } from '@/lib/rab/rabGeom';
import { floorName } from '@/lib/rab/rabFloors';
import { dotLabel } from '@/lib/rab/rabRoomExtras';
import { emitSideFocus } from '@/lib/rab/sideFocus';
import { COMPASS_NAME, degToFace, faceByCompass, facadeOf, setNorth, trueCompass, type Compass } from '@/lib/rab/rabFacing';
import { groupHasRoof, turnSite } from '@/lib/rab/rabGroup';
import { addPlot, addPlotDot, delPlotDot, movePlot, newPlot, plotAngle, plotArea, plotColor, plotSides, plotUse, PLOT_FILL, PLOT_LINE, removePlot, setPlot, setPlotSide, trapezoid, turnPlot } from '@/lib/rab/rabPlot';
import { PlotFrameSection } from './PlotFrameSection';
import { DraftNumber, DraftText, Toggle, btnGhostSm, btnPrimary, btnSecondary } from './RabUi';

const m2 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const area = (v: number) => `${m2.format(Math.round(v * 100) / 100)} m²`;
const r2 = (v: number) => Math.round(v * 100) / 100;
const card = 'flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-3 shadow-sm';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const field = 'h-10 w-full rounded-control border border-slate-200 bg-white px-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-50 disabled:text-slate-500';
const h4 = 'text-xs font-bold text-slate-900';
const icon = 'grid h-9 w-9 shrink-0 place-items-center rounded-control text-slate-600 hover:bg-slate-100 disabled:opacity-40 [&_svg]:h-4 [&_svg]:w-4';
const COLORS = ['#15803d', '#0f766e', '#1d4ed8', '#7c3aed', '#be185d', '#b45309', '#475569'];
const SHOW: [NonNullable<RabPlot['hide']>[number], string][] = [['NAME', 'Nama tanah'], ['AREA', 'Luas'], ['DIM', 'Ukuran tiap sisi'], ['DOTS', 'Dots saat dipilih']];

/** Ikon tab: bidang tanah miring dengan titik di sudutnya. */
export const PlotIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 6.5 5 17.5M7.5 5h7.5M16.5 6.5l3 11M6.5 19h11.5" />
    <circle cx="6" cy="5" r="1.6" /><circle cx="16.5" cy="5" r="1.6" /><circle cx="5" cy="19" r="1.6" /><circle cx="19.5" cy="19" r="1.6" />
  </svg>
);

export function PlotPanel({ site, floor, readOnly, selected, onSelect, onSite, onCut, onStruct }: { onStruct?: (plotId: string) => void; site: RabSiteModel; floor: number; readOnly: boolean; selected: string | null; onSelect: (id: string | null) => void; onSite: (s: RabSiteModel) => void; /** Potong bangunan mengikuti batas tanah ini. */ onCut: (id: string) => void }) {
  const plots = site.plots || [];
  const use = React.useMemo(() => plotUse(site, floor), [site, floor]);
  const [make, setMake] = React.useState<null | 'SIZE' | 'SIDES'>(null);
  const add = (p: RabPlot) => {
    onSite(addPlot(site, p));
    onSelect(p.id);
    setMake(null);
  };
  return (
    <div className="flex flex-col gap-3" data-testid="plot-panel">
      {plots.length > 0 && (
        <section className={card} aria-label="Ringkasan luas" data-testid="plot-summary">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-600">Luas tanah</div>
              <div className="text-lg font-bold tabular-nums text-slate-900" data-testid="plot-total">{area(use.land)}</div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-600">Bangunan {floorName(site, floor)}</div>
              <div className="text-lg font-bold tabular-nums text-slate-900" data-testid="plot-building">{area(use.inside + use.outside)}</div>
            </div>
          </div>
          {use.land > 0 && (
            <>
              <div className="h-1.5 overflow-hidden rounded-full bg-emerald-100" aria-hidden>
                <div className="h-full rounded-full bg-emerald-700" style={{ width: `${Math.min(100, (use.inside / use.land) * 100)}%` }} />
              </div>
              <p className="text-xs text-slate-600">
                Bangunan menempati {m2.format(Math.round((use.inside / use.land) * 1000) / 10)}% tanah.
                {use.outside > 0.05 && <b className="text-red-700" data-testid="plot-outside"> {area(use.outside)} berada di luar batas tanah.</b>}
              </p>
            </>
          )}
        </section>
      )}

      {site.rooms.length > 0 && <FacingCard site={site} readOnly={readOnly} onSite={onSite} />}

      {plots.map((p) => (
        <PlotCard key={p.id} onStruct={onStruct && (() => onStruct(p.id))} site={site} floor={floor} p={p} open={selected === p.id} readOnly={readOnly} onOpen={() => onSelect(selected === p.id ? null : p.id)} onSelect={onSelect} onSite={onSite} onCut={() => onCut(p.id)} />
      ))}

      {!readOnly && (
        <section className={card} aria-label="Tambah bidang tanah">
          {!plots.length && <p className="text-xs text-slate-600">Gambar bidang tanah di bawah denah. Luasnya terpisah dari luas bangunan, dan sisinya bisa ditempeli ruangan.</p>}
          {make == null ? (
            <div className="flex flex-col gap-2">
              <button type="button" className={btnPrimary} onClick={() => add(newPlot(site, rabUid()))} data-testid="plot-add">
                <Plus /> Tambah tanah
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className={`${btnSecondary} !px-2 !text-xs`} onClick={() => setMake('SIZE')} data-testid="plot-add-size">Isi panjang × lebar</button>
                <button type="button" className={`${btnSecondary} !px-2 !text-xs`} onClick={() => setMake('SIDES')} data-testid="plot-add-sides">Isi empat sisi</button>
              </div>
            </div>
          ) : (
            <NewPlot site={site} kind={make} onAdd={add} onCancel={() => setMake(null)} />
          )}
        </section>
      )}
    </div>
  );
}

/** Arah asli fasad: kompasnya yang diputar (denah tetap) atau seluruh denah semua lantai beserta tanahnya. */
function FacingCard({ site, readOnly, onSite }: { site: RabSiteModel; readOnly: boolean; onSite: (s: RabSiteModel) => void }) {
  const [pick, setPick] = React.useState<'KOMPAS' | 'DENAH'>('KOMPAS');
  const north = site.north ?? 0;
  const turned = site.turned?.deg ?? 0;
  const mode = north ? 'KOMPAS' : turned ? 'DENAH' : pick;
  const plan = mode === 'DENAH';
  const deg = plan ? turned : north;
  const front = trueCompass(site, facadeOf(site));
  const many = (site.unit_layout?.count ?? 1) > 1;
  const ro = readOnly || (plan && many);
  const roof = turned % 90 !== 0 && groupHasRoof(site, { id: '', name: '', room_ids: site.rooms.map((r) => r.id) });
  /** Ganti cara tanpa mengubah arah asli fasadnya. */
  const change = (m: 'KOMPAS' | 'DENAH') => {
    setPick(m);
    if (m === mode) return;
    if (m === 'KOMPAS' && turned) onSite(setNorth(turnSite(site, -turned), north - turned));
    else if (m === 'DENAH' && north) onSite(turnSite(setNorth(site, 0), -north));
  };
  const set = (v: number) => onSite(plan ? turnSite(site, v - turned) : setNorth(site, v));
  return (
    <section className={card} aria-label="Arah fasad" data-testid="facing-card">
      <h4 className={h4}>Fasad menghadap</h4>
      <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Yang diputar">
        {([['KOMPAS', 'Putar kompas'], ['DENAH', 'Putar denah']] as const).map(([m, t]) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} disabled={readOnly || (m === 'DENAH' && many)} className={`min-h-[40px] rounded-control border px-1 text-xs font-semibold disabled:opacity-60 ${mode === m ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`} onClick={() => change(m)} data-testid={`facing-mode-${m}`}>
            {t}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-600">{plan ? 'Semua lantai, tanah, taman, dan jalan ikut berputar. Utara tetap di atas.' : 'Denah tetap seperti gambar awal. Hanya arah utara di kompas yang berputar.'}</p>
      <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Fasad menghadap">
        {(['U', 'T', 'S', 'B'] as Compass[]).map((c) => {
          const on = c === front && deg % 90 === 0;
          return (
            <button key={c} type="button" role="radio" aria-checked={on} disabled={ro} className={`min-h-[40px] rounded-control border px-1 text-xs font-semibold disabled:opacity-60 ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`} onClick={() => onSite(plan ? turnSite(site, degToFace(site, c)) : faceByCompass(site, c))} data-testid={`facing-${c}`}>
              {COMPASS_NAME[c]}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <span className="flex-1 text-[0.8125rem] text-slate-800">{plan ? 'Putaran denah (°)' : 'Arah utara (°)'}</span>
        <button type="button" className={icon} disabled={ro} aria-label={`Putar ${plan ? 'seluruh denah' : 'kompas'} 90 derajat ke kiri`} title="Putar 90° ke kiri" onClick={() => set(deg - 90)} data-testid="facing-l"><RotateCcw /></button>
        <DraftNumber value={deg} decimals={1} disabled={ro} aria-label={plan ? 'Putaran seluruh denah (derajat)' : 'Arah utara dari atas denah (derajat)'} className={`${field} !h-9 !w-20 text-right tabular-nums`} onCommit={set} data-testid="facing-deg" />
        <button type="button" className={icon} disabled={ro} aria-label={`Putar ${plan ? 'seluruh denah' : 'kompas'} 90 derajat ke kanan`} title="Putar 90° ke kanan" onClick={() => set(deg + 90)} data-testid="facing-r"><RotateCw /></button>
      </div>
      {many && <p className="text-xs text-slate-600">Denah dengan beberapa unit hanya bisa memakai Putar kompas.</p>}
      {roof && <p className="rounded-control bg-amber-50 px-2 py-1.5 text-xs text-amber-900">Atap otomatis hanya tepat pada sudut kelipatan 90°. Periksa atapnya di 3D.</p>}
    </section>
  );
}

function NewPlot({ site, kind, onAdd, onCancel }: { site: RabSiteModel; kind: 'SIZE' | 'SIDES'; onAdd: (p: RabPlot) => void; onCancel: () => void }) {
  const base = React.useMemo(() => newPlot(site, rabUid()), [site]);
  const b = bboxOf(base.pts);
  const [v, setV] = React.useState([b.x1 - b.x0, b.y1 - b.y0, b.x1 - b.x0, b.y1 - b.y0].map(r2));
  const put = (i: number, n: number) => setV((q) => q.map((x, k) => (k === i ? n : x)));
  const four = kind === 'SIDES';
  const pts: Pt[] | null = four ? trapezoid(v[0], v[1], v[2], v[3], [0, 0]) : v[0] > 0 && v[1] > 0 ? newPlot(site, '', v[0], v[1]).pts : null;
  const names = four ? ['Depan (m)', 'Kanan (m)', 'Belakang (m)', 'Kiri (m)'] : ['Lebar (m)', 'Panjang (m)'];
  const go = () => {
    if (!pts) return;
    const q = bboxOf(pts);
    // Berpusat di tempat yang sama dengan bidang bawaan.
    onAdd({ ...base, pts: movePlot(pts, (b.x0 + b.x1 - q.x0 - q.x1) / 2, (b.y0 + b.y1 - q.y0 - q.y1) / 2) });
  };
  return (
    <div className="flex flex-col gap-3" data-testid="plot-new">
      <h4 className={h4}>{four ? 'Panjang keempat sisi' : 'Ukuran tanah'}</h4>
      <div className="grid grid-cols-2 gap-2">
        {names.map((n, i) => (
          <label key={n} className={lbl}>
            {n}
            <DraftNumber value={v[i]} decimals={2} className={`${field} text-right tabular-nums`} aria-label={n} onCommit={(x) => put(i, Math.max(0, x))} data-testid={`plot-new-${i}`} />
          </label>
        ))}
      </div>
      <p className={`text-xs ${pts ? 'text-slate-600' : 'text-red-700'}`} data-testid="plot-new-info">
        {pts ? `Luas ${area(plotArea({ pts }))}${four ? ', sisi depan dan belakang sejajar. Sudutnya bisa digeser lagi.' : '.'}` : 'Ukuran ini tidak bisa membentuk satu bidang tanah. Periksa lagi panjang sisinya.'}
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" className={`${btnSecondary} !min-h-[40px]`} onClick={onCancel}>Batal</button>
        <button type="button" className={`${btnPrimary} !min-h-[40px]`} disabled={!pts} onClick={go} data-testid="plot-new-ok">Tambah tanah</button>
      </div>
    </div>
  );
}

function PlotCard({ site, floor, p, open, readOnly, onOpen, onSelect, onSite, onCut, onStruct }: { onStruct?: () => void; site: RabSiteModel; floor: number; p: RabPlot; open: boolean; readOnly: boolean; onOpen: () => void; onSelect: (id: string | null) => void; onSite: (s: RabSiteModel) => void; onCut: () => void }) {
  const patch = (q: Partial<RabPlot>) => onSite(setPlot(site, p.id, q));
  const b = bboxOf(p.pts);
  const ro = readOnly || !!p.lock;
  const scale = (w: number, l: number) => patch({ pts: p.pts.map(([x, y]) => [Math.round((b.x0 + ((x - b.x0) * w) / (b.x1 - b.x0)) * 1000) / 1000, Math.round((b.y0 + ((y - b.y0) * l) / (b.y1 - b.y0)) * 1000) / 1000]) });
  const [turn, setTurn] = React.useState(15);
  // Titik yang bergeser saat panjang sisi diubah (bawaan = titik akhir). Kuncinya memuat jumlah titik: huruf berubah bila titik ditambah/dihapus.
  const N = p.pts.length;
  const [move, setMove] = React.useState<Record<string, boolean>>({});
  const movStart = (i: number) => !!move[`${N}:${i}`];
  const point = (i: number, start: boolean) => emitSideFocus({ roomId: p.id, side: i, dot: start ? i : (i + 1) % N });
  React.useEffect(() => (open ? () => emitSideFocus(null) : undefined), [open]);
  const row = (label: string, on: boolean, set: (v: boolean) => void, id: string, note?: string) => (
    <div className="flex min-h-[36px] items-center justify-between gap-3 text-[0.8125rem] text-slate-800" data-testid={id}>
      <span>{label}{note && <span className="block text-xs text-slate-500">{note}</span>}</span>
      <Toggle checked={on} disabled={readOnly} label={label} onChange={set} />
    </div>
  );
  const slider = (label: string, value: number, min: number, max: number, step: number, unit: string, set: (v: number) => void, id: string) => (
    <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
      <span className="w-20 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={readOnly} aria-label={label} className="min-w-0 flex-1 accent-primary" onChange={(e) => set(Number(e.target.value))} data-testid={id} />
      <span className="w-12 text-right tabular-nums text-slate-900">{m2.format(value)}{unit}</span>
    </label>
  );
  return (
    <section className={`rounded-card border bg-white shadow-sm ${open ? 'border-slate-400' : 'border-slate-200'}`} aria-label={p.name} data-testid="plot-card" data-id={p.id}>
      <div className="flex items-center gap-1 p-1.5">
        <button type="button" className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-control px-1.5 text-left hover:bg-slate-50" aria-expanded={open} onClick={onOpen} data-testid="plot-card-open">
          <span className="h-7 w-7 shrink-0 rounded-control border-2" style={{ borderColor: plotColor(p), background: `${plotColor(p)}26` }} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-slate-900">{p.name}</span>
            <span className="block text-xs tabular-nums text-slate-600" data-testid="plot-area">{area(plotArea(p))} · {p.pts.length} sisi</span>
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <button type="button" className={icon} disabled={readOnly} title={p.view_hidden ? 'Tampilkan' : 'Sembunyikan'} aria-label={p.view_hidden ? `Tampilkan ${p.name}` : `Sembunyikan ${p.name}`} onClick={() => patch({ view_hidden: p.view_hidden ? undefined : true })} data-testid="plot-hide">{p.view_hidden ? <EyeOff /> : <Eye />}</button>
        <button type="button" className={`${icon} ${p.lock ? '!text-amber-700' : ''}`} disabled={readOnly} title={p.lock ? 'Buka kunci' : 'Kunci posisi dan ukuran'} aria-label={p.lock ? `Buka kunci ${p.name}` : `Kunci ${p.name}`} aria-pressed={!!p.lock} onClick={() => patch({ lock: p.lock ? undefined : true })} data-testid="plot-lock">{p.lock ? <Lock /> : <LockOpen />}</button>
      </div>
      {open && (
        <div className="flex flex-col gap-4 border-t border-slate-100 p-3">
          <div className="grid grid-cols-2 gap-2">
            <label className={`${lbl} col-span-2`}>
              Nama
              <DraftText value={p.name} disabled={readOnly} aria-label="Nama tanah" className={field} onCommit={(v) => patch({ name: v.trim() || 'Tanah' })} data-testid="plot-name" />
            </label>
            <label className={lbl}>
              Lebar keseluruhan (m)
              <DraftNumber value={r2(b.x1 - b.x0)} decimals={2} disabled={ro} aria-label="Lebar keseluruhan tanah" className={`${field} text-right tabular-nums`} onCommit={(v) => v > 0.1 && scale(v, b.y1 - b.y0)} data-testid="plot-w" />
            </label>
            <label className={lbl}>
              Panjang keseluruhan (m)
              <DraftNumber value={r2(b.y1 - b.y0)} decimals={2} disabled={ro} aria-label="Panjang keseluruhan tanah" className={`${field} text-right tabular-nums`} onCommit={(v) => v > 0.1 && scale(b.x1 - b.x0, v)} data-testid="plot-l" />
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <h4 className={h4}>Panjang sisi dan sudut</h4>
            {!ro && <p className="text-xs text-slate-600">Huruf yang disorot adalah sudut yang bergeser saat panjang sisinya diubah.</p>}
            <ul className="flex flex-col divide-y divide-slate-100 rounded-control border border-slate-200" data-testid="plot-sides">
              {plotSides(p.pts).map((s, i) => (
                <li key={i} className="flex items-center gap-2 px-2 py-1" onFocus={() => !ro && point(i, movStart(i))} onBlur={() => emitSideFocus(null)}>
                  {ro ? (
                    <span className="w-9 shrink-0 text-xs font-bold text-slate-900">{s.name}</span>
                  ) : (
                    <span className="inline-flex shrink-0 overflow-hidden rounded-control border border-slate-200 text-xs" role="radiogroup" aria-label={`Sudut yang bergeser saat ${s.name} diubah`} data-testid={`plot-move-${i}`}>
                      {[true, false].map((start) => {
                        const on = movStart(i) === start;
                        const dl = dotLabel(start ? i : (i + 1) % N);
                        return (
                          <button
                            key={dl}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            title={`Sudut ${dl} yang bergeser`}
                            className={`h-9 w-7 font-bold ${on ? 'bg-primary text-primary-fg' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                            // Angka yang sedang diketik jangan tersimpan dulu dengan sudut yang lama.
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={(e) => {
                              setMove((m) => ({ ...m, [`${N}:${i}`]: start }));
                              if (!e.currentTarget.closest('li')?.contains(document.activeElement)) e.currentTarget.focus();
                              point(i, start);
                            }}
                          >
                            {dl}
                          </button>
                        );
                      })}
                    </span>
                  )}
                  <DraftNumber value={r2(s.len)} decimals={2} disabled={ro} aria-label={`Panjang sisi ${s.name}`} className={`${field} !h-9 text-right tabular-nums`} onCommit={(v) => patch({ pts: setPlotSide(p.pts, i, v, movStart(i)) })} data-testid={`plot-side-${i}`} />
                  <span className="text-xs text-slate-500">m</span>
                  <span className="w-[4.5rem] shrink-0 text-right text-xs tabular-nums text-slate-600">{dotLabel(i)} = {m2.format(plotAngle(p.pts, i))}°</span>
                  <button type="button" className={`${icon} !h-8 !w-8`} disabled={ro} title={`Tambah titik di sisi ${s.name}`} aria-label={`Tambah titik di sisi ${s.name}`} onClick={() => patch({ pts: addPlotDot(p.pts, i) })} data-testid={`plot-dot-add-${i}`}><Plus /></button>
                  <button type="button" className={`${icon} !h-8 !w-8 hover:!text-red-700`} disabled={ro || p.pts.length <= 3} title={`Hapus titik ${dotLabel(i)}`} aria-label={`Hapus titik ${dotLabel(i)}`} onClick={() => patch({ pts: delPlotDot(p.pts, i) })} data-testid={`plot-dot-del-${i}`}><Trash2 /></button>
                </li>
              ))}
            </ul>
          </div>

          <PlotFrameSection site={site} floor={floor} p={p} readOnly={readOnly} onFrame={(f) => patch({ frame: Object.values(f).some((v) => v !== undefined) ? f : undefined })} onEdit={onStruct} />

          <div className="flex items-center gap-2">
            <span className="flex-1 text-[0.8125rem] text-slate-800">Putar (°)</span>
            <button type="button" className={icon} disabled={ro} aria-label="Putar ke kiri" title="Putar ke kiri" onClick={() => patch({ pts: turnPlot(p.pts, -turn) })} data-testid="plot-turn-l"><RotateCcw /></button>
            <DraftNumber value={turn} decimals={1} disabled={ro} aria-label="Derajat putar" className={`${field} !h-9 !w-20 text-right tabular-nums`} onCommit={(v) => setTurn(Math.max(0.1, Math.min(180, v)))} />
            <button type="button" className={icon} disabled={ro} aria-label="Putar ke kanan" title="Putar ke kanan" onClick={() => patch({ pts: turnPlot(p.pts, turn) })} data-testid="plot-turn-r"><RotateCw /></button>
          </div>

          <div className="flex flex-col gap-2">
            <h4 className={h4}>Tampilan</h4>
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Urutan tanah terhadap denah">
              {([[true, 'Bring to Top', 'Tanah di atas denah', ArrowUpToLine], [false, 'Bring Backward', 'Tanah di bawah denah', ArrowDownToLine]] as const).map(([v, t, tip, Icon]) => (
                <button key={t} type="button" aria-pressed={!!p.front === v} disabled={readOnly} title={tip} className={`${btnSecondary} !min-h-[40px] !px-2 !text-xs ${!!p.front === v ? '!border-primary !bg-primary/15' : ''}`} onClick={() => patch({ front: v || undefined })} data-testid={v ? 'plot-front' : 'plot-back'}>
                  <Icon /> {t}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-600">{p.front ? 'Tanah tampil di atas denah. Klik garis batasnya untuk memilih atau menggesernya.' : 'Tanah tampil di bawah denah ruangan.'}</p>
            <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Warna tanah">
              {COLORS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={plotColor(p) === c} aria-label={`Warna ${c}`} disabled={readOnly} className={`h-8 w-8 rounded-full border-2 ${plotColor(p) === c ? 'border-slate-900 ring-2 ring-slate-300' : 'border-white shadow'}`} style={{ background: c }} onClick={() => patch({ color: c === COLORS[0] ? undefined : c })} data-testid={`plot-color-${c.slice(1)}`} />
              ))}
              <input type="color" value={plotColor(p)} disabled={readOnly} aria-label="Warna lain" title="Warna lain" className="h-8 w-8 cursor-pointer rounded-control border border-slate-200 bg-white p-0.5" onChange={(e) => patch({ color: e.target.value })} />
            </div>
            {slider('Isi warna', p.fill ?? PLOT_FILL, 0, 60, 2, '%', (v) => patch({ fill: v === PLOT_FILL ? undefined : v }), 'plot-fill-pct')}
            {slider('Tebal garis', p.line ?? PLOT_LINE, 0.5, 6, 0.5, '', (v) => patch({ line: v === PLOT_LINE ? undefined : v }), 'plot-line')}
            <div className="divide-y divide-slate-100">
              {row('Garis menyambung', !!p.solid, (v) => patch({ solid: v || undefined }), 'plot-solid')}
              {SHOW.map(([k, t]) => (
                <React.Fragment key={k}>{row(t, !p.hide?.includes(k), (v) => patch({ hide: v ? (p.hide || []).filter((q) => q !== k) : [...(p.hide || []), k] }), `plot-show-${k}`)}</React.Fragment>
              ))}
              {row('Tampil di semua lantai', !p.low_only, (v) => patch({ low_only: v ? undefined : true }), 'plot-floors')}
              {row('Sisi bisa ditempeli', !p.no_snap, (v) => patch({ no_snap: v ? undefined : true }), 'plot-snap', 'Ruangan dan titik sudutnya menempel ke sisi tanah')}
            </div>
          </div>

          {!readOnly && (
            <div className="flex flex-col gap-2">
              <button type="button" className={btnSecondary} onClick={onCut} data-testid="plot-cut"><Scissors /> Potong bangunan mengikuti tanah</button>
              <div className="flex items-center justify-between">
                <button type="button" className={btnGhostSm} onClick={() => {
                  const id = rabUid();
                  onSite(addPlot(site, { ...p, id, name: `${p.name} (2)`, pts: movePlot(p.pts, b.x1 - b.x0 + 1, 0), lock: undefined }));
                  onSelect(id);
                }} data-testid="plot-copy"><Copy /> Duplikat</button>
                <button type="button" className={`${btnGhostSm} !text-red-700`} disabled={!!p.lock} onClick={() => {
                  onSite(removePlot(site, p.id));
                  onSelect(null);
                }} data-testid="plot-del"><Trash2 /> Hapus</button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
