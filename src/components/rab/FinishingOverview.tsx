'use client';
/**
 * 31 Des: Ruangan & Ukuran › Finishing. Ringkasan isi tiap tab Finishing di DWG Editor dengan angka proyek ini,
 * dan pengaturan keramik (komponen yang sama dengan DWG Editor, Finishing › Keramik).
 */
import React from 'react';
import { ArrowUpRight, Armchair, Blocks, DoorOpen, Droplets, Fence, Grid3x3, Layers, Lightbulb, PaintRoller, Zap } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { hasCeilLevels } from '@/lib/rab/rabCeilLevels';
import { elecTotals } from '@/lib/rab/rabElec';
import { railingTypes, railingTypeUse } from '@/lib/rab/rabFinishing';
import { CONCRETE_KINDS, FURNITURE_LABEL } from '@/lib/rab/rabFurniture';
import { HANDLE_LABEL, handleText } from '@/lib/rab/rabHandle';
import { doorHandle, doorUnits } from '@/lib/rab/rabHandleSet';
import { LAMP_META, lampTotals } from '@/lib/rab/rabLamp';
import { ledTotals } from '@/lib/rab/rabLed';
import { normHex, PAINT_IN_DEFAULT, PAINT_OUT_DEFAULT } from '@/lib/rab/rabPaint';
import { coatsOf } from '@/lib/rab/rabPaintCoats';
import { allPlumbing } from '@/lib/rab/rabPipeRab';
import { pipeSlope } from '@/lib/rab/rabPipeNet';
import { PIPE_KINDS, PIPE_LABEL } from '@/lib/rab/rabPlumbing';
import { fmt } from '@/lib/rab/rabRooms';
import { ceilingCanFollow, ceilingCm } from '@/lib/rab/rabUniversal';
import { FIN_TABS, type FinTab } from './finTab';
import { TileSection, useTileTotals } from './TileUniversal';
import { motifName } from './TileMotif';

interface Props {
  site: RabSiteModel;
  readOnly: boolean;
  onSave: (s: RabSiteModel) => void;
  onOpen: (t: FinTab) => void;
}
interface Info {
  /** Apa isi tab ini. */
  text: string;
  rows: [string, React.ReactNode][];
  /** Ditulis bila belum ada datanya. */
  empty?: string;
}

const ICON: Record<FinTab, React.ReactNode> = { light: <Lightbulb />, elec: <Zap />, pipe: <Droplets />, ceiling: <Layers />, tile: <Grid3x3 />, paint: <PaintRoller />, railing: <Fence />, handle: <DoorOpen />, furn: <Armchair />, beton: <Blocks /> };

const Color = ({ hex }: { hex: string }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="h-4 w-4 rounded-full border border-slate-300" style={{ background: hex }} aria-hidden />
    {hex.toUpperCase()}
  </span>
);
/** Hitung per nama, terbanyak dulu. */
function tally(names: string[]): [string, number][] {
  const m = new Map<string, number>();
  names.forEach((n) => m.set(n, (m.get(n) || 0) + 1));
  return [...m].sort((a, b) => b[1] - a[1]);
}

function useInfo(site: RabSiteModel): Record<FinTab, Info> {
  const tile = useTileTotals(site);
  return React.useMemo(() => {
    const lamps = lampTotals(site, site.rooms);
    const led = ledTotals(site);
    const el = elecTotals(site, site.rooms);
    const mcb = el.mcb.C20 + el.mcb.C16 + el.mcb.C10;
    const pl = allPlumbing(site);
    const uni = site.universal;
    const ceil = site.rooms.filter((r) => ceilingCanFollow(site, r));
    const clear = [...new Set(ceil.map((r) => ceilingCm(site, r)))].sort((a, b) => a - b);
    const levels = site.rooms.filter((r) => hasCeilLevels(site, r));
    const rails = railingTypes(site).map((t) => ({ t, n: railingTypeUse(site, t.id) })).filter((x) => x.n > 0);
    const doors = doorUnits(site);
    const furn = site.furniture || [];
    const count = (beton: boolean) => tally(furn.filter((f) => CONCRETE_KINDS.includes(f.kind) === beton).map((f) => FURNITURE_LABEL[f.kind]));
    const [fu, be] = [count(false), count(true)];
    const own = site.rooms.filter((r) => r.paint).length;
    const list = (rows: [string, number][], unit: string): [string, React.ReactNode][] => {
      const top = rows.slice(0, 5).map(([k, n]): [string, React.ReactNode] => [k, `${n} ${unit}`]);
      return rows.length > 5 ? [...top, [`${rows.length - 5} jenis lainnya`, `${rows.slice(5).reduce((a, r) => a + r[1], 0)} ${unit}`]] : top;
    };
    return {
      light: {
        text: 'Jenis dan jumlah lampu, watt, temperatur warna, dan LED strip.',
        rows: [
          ...list([...lamps.byType].map(([k, n]): [string, number] => [LAMP_META[k].label, n]).sort((a, b) => b[1] - a[1]), 'titik'),
          ...(led.strips ? ([['LED strip', `${fmt(led.white + led.rgb)} m`]] as [string, string][]) : []),
          ...(lamps.n || led.strips ? ([['Temperatur warna', uni?.kelvin != null ? `Universal ${uni.kelvin} K` : 'Diatur per lampu']] as [string, string][]) : []),
        ],
        empty: 'Belum ada lampu tergambar. RAB menaksir 1 titik per 9 m².',
      },
      elec: {
        text: 'Saklar, stopkontak, titik AC, MCB, dan meteran, termasuk tinggi pasangnya.',
        rows: ([['Saklar', el.switches], ['Stopkontak', el.sockets], ['Stopkontak AC', el.ac], ['MCB', mcb], ['Meteran PLN', el.meters]] as [string, number][]).filter((x) => x[1] > 0).map(([k, n]) => [k, `${n} ${k === 'MCB' || k === 'Meteran PLN' ? 'bh' : 'titik'}`]),
        empty: 'Belum ada titik listrik tergambar. Volumenya di RAB masih taksiran.',
      },
      pipe: {
        text: 'Pipa air bersih, air kotor, dan air hujan, beserta ukuran, kemiringan, dan tinggi krannya.',
        rows: pl.pipes.length ? [...PIPE_KINDS.map((k): [string, number] => [PIPE_LABEL[k], pl.pipes.filter((p) => p.kind === k).reduce((a, p) => a + p.m, 0)]).filter((x) => x[1] > 0).map(([k, m]): [string, string] => [k, `${fmt(m)} m`]), ['Kemiringan pipa buangan', `${fmt(pipeSlope(site))}%`]] : [],
        empty: 'Belum ada pipa tergambar. Volumenya di RAB masih taksiran.',
      },
      ceiling: {
        text: 'Jarak plafon dari balok (Ceiling Clearance) dan plafon bertingkat.',
        rows: ceil.length
          ? [
              ['Ceiling Clearance', uni?.ceiling_cm != null ? `Universal ${fmt(uni.ceiling_cm)} cm` : clear.length > 1 ? `${fmt(clear[0])} sampai ${fmt(clear[clear.length - 1])} cm` : `${fmt(clear[0])} cm`],
              ['Plafon bertingkat', levels.length ? levels.map((r) => r.name).join(', ') : 'Tidak ada'],
            ]
          : [],
        empty: 'Belum ada ruangan berplafon.',
      },
      tile: {
        text: 'Motif, ukuran, permukaan, dan luas keramik lantai serta dinding.',
        rows: [
          ['Luas lantai', `${fmt(tile.floorM2)} m²`],
          ['Luas keramik dinding', `${fmt(tile.wallM2)} m²`],
          ['Motif', [...new Set([...tile.floor, ...tile.wall].map((p) => motifName(p.tile)))].join(', ') || 'Belum dipilih'],
        ],
      },
      paint: {
        text: 'Warna cat muka luar dan dalam, ampig, serta sloof dan pondasi yang tampak.',
        rows: [
          ['Luar bangunan', <Color key="o" hex={normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT} />],
          ['Dalam bangunan', uni?.paint_in ? <Color key="i" hex={normHex(uni.paint_in) ?? PAINT_IN_DEFAULT} /> : own ? `Diatur di ${own} ruangan` : <Color key="d" hex={PAINT_IN_DEFAULT} />],
          ['Lapis cat dinding', `${coatsOf(site, 'ALKALI')} alkali + ${coatsOf(site, 'DINDING')} warna`],
        ],
      },
      railing: { text: 'Tipe railing untuk tepi void, balkon, dan sisi terbuka.', rows: rails.map(({ t, n }) => [`${t.code} · ${t.name}`, `${n} tepi`]), empty: 'Belum ada tepi yang memakai railing.' },
      handle: {
        text: 'Model, warna, dan tinggi gagang pintu.',
        rows: doors.length ? list(tally(doors.map((d) => { const h = doorHandle(site, d); return h ? handleText(h) : HANDLE_LABEL.NONE; })), 'pintu') : [],
        empty: 'Belum ada pintu terpasang.',
      },
      furn: { text: 'Perabot, sanitasi, dan tower air. Hanya sanitasi dan tower air yang masuk RAB.', rows: list(fu, 'bh'), empty: 'Belum ada furniture.' },
      beton: { text: 'Meja beton dan dinding mejanya. Masuk RAB, tetapi tidak menopang bangunan.', rows: list(be, 'bh'), empty: 'Belum ada beton non-struktur.' },
    };
  }, [site, tile]);
}

export function FinishingOverview({ site, readOnly, onSave, onOpen }: Props) {
  const [tab, setTab] = React.useState<'info' | 'tile'>('info');
  return (
    <div className="flex flex-col gap-3" data-testid="finishing-overview">
      <div role="tablist" aria-label="Finishing" className="flex flex-wrap gap-1.5" data-testid="finishing-tabs">
        {([['info', 'Ringkasan Finishing'], ['tile', 'Keramik']] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-[40px] rounded-full border px-4 text-sm font-semibold ${tab === k ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
            data-testid={`finishing-tab-${k}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'info' ? <Cards site={site} onOpen={onOpen} onTile={() => setTab('tile')} /> : <TileSection site={site} readOnly={readOnly} onSave={onSave} wide />}
    </div>
  );
}

function Cards({ site, onOpen, onTile }: { site: RabSiteModel; onOpen: (t: FinTab) => void; onTile: () => void }) {
  const info = useInfo(site);
  return (
    <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {FIN_TABS.map(({ id, label }) => {
        const x = info[id];
        return (
          <section key={id} className="flex flex-col rounded-card border border-slate-200 bg-white p-4 shadow-sm" data-testid={`fin-card-${id}`}>
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-[#fdf0c4] text-[#7a5b00] [&_svg]:h-5 [&_svg]:w-5">{ICON[id]}</span>
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-bold text-slate-900">{label}</h4>
                <p className="text-xs leading-snug text-slate-500">{x.text}</p>
              </div>
            </div>
            {x.rows.length ? (
              <dl className="mt-3 divide-y divide-slate-100 text-xs">
                {x.rows.map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3 py-1.5">
                    <dt className="min-w-0 text-slate-600">{k}</dt>
                    <dd className="text-right font-semibold tabular-nums text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-3 text-xs text-slate-500">{x.empty}</p>
            )}
            <div className="mt-auto flex flex-wrap gap-2 pt-3">
              {id === 'tile' && (
                <button type="button" className="min-h-[36px] rounded-full bg-primary px-3 text-xs font-bold text-primary-fg hover:bg-primary-hover" onClick={onTile} data-testid="fin-card-tile-set">
                  Atur keramik
                </button>
              )}
              <button type="button" className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={() => onOpen(id)} data-testid={`fin-card-${id}-open`}>
                Buka di DWG Editor <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
