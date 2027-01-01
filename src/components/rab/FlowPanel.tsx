'use client';

/** Panel Lihat aliran (Mode MEP 3D): pilih jaringan, jeda, jalur yang disorot, serta penggeser beban listrik & hujan. */
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, Settings2, X } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { FLOW_PICKS, FLOW_TONE, type FlowKind, type FlowPick, type FlowTrace } from '@/lib/rab/rabFlow';
import { DROP_MAX, flowPower, flowRain, inchName, powerAt, rainFlow, VOLT, type FlowPower, type FlowRain } from '@/lib/rab/rabFlowCalc';
import { PLN } from '@/lib/rab/rabElecCalc';

const DOT: Record<FlowPick, string | null> = {
  ALL: null,
  LISTRIK: FLOW_TONE.LISTRIK.core,
  LAMPU: FLOW_TONE.LISTRIK.core,
  BERSIH: FLOW_TONE.BERSIH.core,
  KOTOR: FLOW_TONE.KOTOR.core,
  HUJAN: FLOW_TONE.HUJAN.core,
};
const f0 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const f1 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const pct = (v: number) => `${f0.format(v * 100)}%`;

/** Batang hasil: batasnya di 80% panjang batang, supaya yang berlebih tetap terlihat melewatinya. */
function Bar({ name, how, value, limit, k, id, small }: { small: boolean; name: string; how: string; value: string; limit?: string; k: number | null; id: string }) {
  const over = k != null && k > 1.0001;
  return (
    <div className="min-w-0" data-testid={`flow-bar-${id}`} data-over={over ? 'true' : undefined}>
      <div className={small ? 'flex flex-col' : 'flex items-baseline justify-between gap-2'}>
        <span className="truncate font-semibold text-slate-600">{name}</span>
        <span className={`whitespace-nowrap font-bold tabular-nums ${over ? 'text-red-700' : 'text-slate-900'}`}>{value}</span>
      </div>
      {k != null && (
        <div className="relative my-1 h-2 rounded-full bg-slate-200">
          <div className={`h-full rounded-full ${over ? 'bg-red-600' : 'bg-emerald-600'}`} style={{ width: `${Math.min(100, Math.max(0, k * 80))}%` }} />
          <div className="absolute -bottom-0.5 -top-0.5 w-0.5 bg-slate-900" style={{ left: '80%' }} />
        </div>
      )}
      <div className="leading-snug text-slate-500">
        {how}
        {limit && <span className={over ? 'font-semibold text-red-700' : ''}>{`${how && '. '}${over ? 'Melewati batas' : 'Batas'} ${limit.replace(/(\d) /g, '$1\u00a0')}`}</span>}
      </div>
    </div>
  );
}

function Slider({ label, value, max, unit, onChange, mark, id }: { label: string; value: number; max: number; unit: string; onChange: (v: number) => void; mark: number; id: string }) {
  return (
    <div className="flex items-center gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-2 font-semibold">
        <span className="shrink-0">{label}</span>
        <input type="range" min={0} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} onPointerUp={(e) => e.currentTarget.blur()} className="h-6 min-w-0 flex-1 accent-primary" aria-label={label} data-testid={`flow-${id}`} />
        <span className="shrink-0 whitespace-nowrap text-right tabular-nums">{`${f0.format(value)}${unit}`}</span>
      </label>
      <button type="button" className={`shrink-0 font-semibold text-slate-500 underline-offset-2 hover:underline ${value === mark ? 'invisible' : ''}`} onClick={() => onChange(mark)}>
        Kembali
      </button>
    </div>
  );
}

function Power({ p, site, load, onLoad, onSite, mobile }: { p: FlowPower; site: RabSiteModel; load: number; onLoad: (v: number) => void; onSite?: (s: RabSiteModel) => void; mobile: boolean }) {
  const now = powerAt(p, load);
  const own = site.work_sheet?.pln;
  const pln = own ?? p.advice;
  return (
    <>
      <div className={mobile ? 'space-y-1' : 'flex items-center gap-4'}>
        <div className="min-w-0 flex-1">
          <Slider label="Alat yang menyala" value={load} max={100} unit="%" onChange={onLoad} mark={p.usual} id="load" />
        </div>
        {onSite && (
          <label className="flex items-center gap-2 font-semibold">
            Daya PLN
            <select className="h-8 rounded-control border border-slate-300 bg-white px-2 text-xs" value={own ?? ''} onChange={(e) => onSite({ ...site, work_sheet: { ...site.work_sheet, pln: Number(e.target.value) || undefined } })} data-testid="flow-pln">
              <option value="">{p.advice ? `Saran ${f0.format(p.advice)} VA` : 'Belum dipilih'}</option>
              {PLN.map((v) => (
                <option key={v} value={v}>{`${f0.format(v)} VA`}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className={`grid grid-cols-3 ${mobile ? 'gap-2.5' : 'gap-4'}`}>
        <Bar small={mobile} id="pln" name="Dari daya PLN" how={mobile ? '' : `${f0.format(p.all)} VA × ${load}%`} value={`${f0.format(now.va)} VA`} limit={pln ? `${f0.format(pln)} VA` : undefined} k={pln ? now.va / pln : null} />
        {now.amp != null && p.main ? <Bar small={mobile} id="amp" name="Kabel utama" how={mobile ? '' : `${f0.format(now.mainVa)} VA ÷ ${VOLT} V`} value={`${f1.format(now.amp)} A`} limit={`${f0.format(p.main.limit)} A`} k={now.amp / p.main.limit} /> : <div className="text-slate-500">Rumah MCB dan meteran belum dipasang, jadi arus kabel utama belum bisa dihitung.</div>}
        {now.volt != null && now.drop != null && <Bar small={mobile} id="volt" name="Tegangan terjauh" how={mobile ? '' : `Hilang ${f1.format(now.drop * 100)}% di kabel`} value={`${f0.format(now.volt)} V`} limit={`${mobile ? '' : 'paling rendah '}${f0.format(VOLT * (1 - DROP_MAX))} V`} k={now.drop / DROP_MAX} />}
      </div>
    </>
  );
}

function Water({ r, rain, onRain, mobile }: { r: FlowRain; rain: number; onRain: (v: number) => void; mobile: boolean }) {
  const q = r.pipe ? rainFlow(r.pipe.m2, rain) : 0;
  return (
    <>
      <Slider label="Hujan" value={rain} max={300} unit=" mm per jam" onChange={onRain} mark={r.usual} id="rain" />
      <div className={`grid grid-cols-2 ${mobile ? 'gap-2.5' : 'gap-4'}`}>
        <Bar small={mobile} id="roof" name="Air dari atap" how={`${f1.format(r.roof)} m² × ${rain} mm per jam × 0,95`} value={`${f1.format(rainFlow(r.roof, rain))} liter per detik`} k={null} />
        {r.pipe ? <Bar small={mobile} id="pipe" name="Pipa terpenuh" how={`${r.pipe.name} ${inchName(r.pipe.inch)}, ${f1.format(r.pipe.m2)} m² atap`} value={pct(q / r.pipe.cap)} limit={`${f1.format(r.pipe.cap)} liter per detik`} k={q / r.pipe.cap} /> : <div className="text-slate-500">Talang atau roof drain belum ada di denah ini.</div>}
      </div>
    </>
  );
}

export function FlowPanel({ site, has, pick, onPick, run, onRun, trace, onClear, onEdit, load, onLoad, rain, onRain, onSite, numbers, mobile, off, offN, onAllOn }: {
  site: RabSiteModel;
  /** Jenis aliran yang ada di denah ini. */
  has: Set<FlowKind>;
  pick: FlowPick;
  onPick: (p: FlowPick) => void;
  run: boolean;
  onRun: (v: boolean) => void;
  trace: FlowTrace | null;
  onClear: () => void;
  /** Buka isian benda yang jalurnya disorot. */
  onEdit?: () => void;
  /** null = angka bawaan. */
  load: number | null;
  onLoad: (v: number) => void;
  rain: number | null;
  onRain: (v: number) => void;
  onSite?: (s: RabSiteModel) => void;
  /** Hitungan beban & hujan; tidak ditampilkan di tautan klien. */
  numbers: boolean;
  mobile: boolean;
  /** MCB yang tidak meneruskan listrik. */
  off: ReadonlySet<string>;
  /** Jumlah MCB & meteran yang dimatikan. */
  offN: number;
  onAllOn: () => void;
}) {
  const [open, setOpen] = useState(true);
  const power = useMemo(() => (numbers && pick === 'LISTRIK' ? flowPower(site, off) : null), [site, pick, numbers, off]);
  const water = useMemo(() => (numbers && pick === 'HUJAN' ? flowRain(site) : null), [site, pick, numbers]);
  const picks = FLOW_PICKS.filter(([, , k]) => k.some((x) => has.has(x)));
  const calc = power || water;
  return (
    <div className={`absolute left-1/2 z-[11] flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-col gap-2 rounded-card border border-slate-200 bg-white/95 px-3 py-2 text-xs text-slate-700 shadow-md ${mobile ? 'bottom-[9.5rem] w-[calc(100%-1.5rem)]' : 'bottom-3 w-max min-w-[34rem]'}`} data-testid="flow-panel">
      <div className="flex items-center gap-2">
        <button type="button" className={`inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 font-bold text-slate-900 hover:brightness-95 ${mobile ? 'min-h-[36px]' : 'min-h-[30px]'}`} onClick={() => onRun(!run)} aria-pressed={!run} data-testid="flow-run">
          {run ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {run ? 'Jeda' : 'Jalankan'}
        </button>
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto" role="group" aria-label="Jaringan yang bergerak">
          {picks.map(([k, name]) => (
            <button key={k} type="button" className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 font-semibold ${mobile ? 'min-h-[36px]' : 'min-h-[30px]'} ${pick === k && !trace ? 'bg-primary/20 text-slate-900 ring-1 ring-inset ring-primary' : 'text-slate-600 hover:bg-slate-100'}`} aria-pressed={pick === k && !trace} onClick={() => onPick(k)} data-testid={`flow-pick-${k}`}>
              {DOT[k] && <span className="h-2.5 w-2.5 rounded-sm ring-1 ring-inset ring-black/20" style={{ background: DOT[k]! }} />}
              {name}
            </button>
          ))}
        </div>
        {calc && !trace && (
          <button type="button" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Tutup hitungan' : 'Buka hitungan'} data-testid="flow-fold">
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        )}
      </div>
      {trace ? (
        <div className="flex items-center gap-2" data-testid="flow-trace">
          <span className="line-clamp-2 min-w-0 flex-1">
            <b className="text-slate-900">{trace.title}</b>
            {trace.len != null && `, jalur ${f1.format(trace.len)} m`}
            {trace.off && <span className="text-slate-500">{'. Listriknya sedang mati.'}</span>}
          </span>
          {onEdit && (
            <button type="button" className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-300 px-2.5 font-semibold hover:bg-slate-50 ${mobile ? 'min-h-[36px]' : 'min-h-[28px]'}`} onClick={onEdit} data-testid="flow-edit">
              <Settings2 className="h-3.5 w-3.5" /> Atur
            </button>
          )}
          <button type="button" className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-300 px-2.5 font-semibold hover:bg-slate-50 ${mobile ? 'min-h-[36px]' : 'min-h-[28px]'}`} onClick={onClear} data-testid="flow-clear">
            <X className="h-3.5 w-3.5" /> Lihat semua
          </button>
        </div>
      ) : (
        !(calc && open) && <div className="text-slate-500">Garis yang berjalan menunjukkan arah aliran. {mobile ? 'Ketuk' : 'Klik'} kran, lampu, atau pipa untuk melihat jalurnya dan mengaturnya, atau Rumah MCB untuk mematikannya.</div>
      )}
      {offN > 0 && (
        <div className="flex items-center gap-2" data-testid="flow-off">
          <span className="min-w-0 flex-1 font-semibold text-slate-900">{offN} MCB dimatikan. Kabel abu-abu tidak dialiri listrik.</span>
          <button type="button" className={`shrink-0 whitespace-nowrap rounded-full border border-slate-300 px-2.5 font-semibold hover:bg-slate-50 ${mobile ? 'min-h-[36px]' : 'min-h-[28px]'}`} onClick={onAllOn} data-testid="flow-all-on">
            Nyalakan semua
          </button>
        </div>
      )}
      {power && open && !trace && <Power p={power} site={site} load={load ?? power.usual} onLoad={onLoad} onSite={onSite} mobile={mobile} />}
      {water && open && !trace && <Water r={water} rain={rain ?? water.usual} onRain={onRain} mobile={mobile} />}
    </div>
  );
}
