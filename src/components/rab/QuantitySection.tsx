'use client';

/** Kuantitas & Volume: dari Total Panjang Kabel sampai Waterproofing. */
import React, { useMemo } from 'react';
import { Zap } from 'lucide-react';
import type { RabSiteModel } from '@/types/rab';
import { cableTotals } from '@/lib/rab/rabCable';
import { plintSummary } from '@/lib/rab/rabPlint';
import { fmt, siteSummary } from '@/lib/rab/rabRooms';
import { waterproofSummary } from '@/lib/rab/rabWaterproof';
import { isGrossDims } from '@/lib/rab/rabWallDefaults';
import { CeilIcon, DoorIcon, FloorIcon, PerimeterIcon, WallIcon, WindowIcon } from './QtyIcons';

export const qtyCard = 'rounded-card border border-slate-200 bg-white p-4 shadow-sm';
export const qtyCap = 'text-xs font-semibold uppercase tracking-wide text-slate-500';
const big = 'whitespace-nowrap text-xl font-bold tabular-nums text-slate-900';

interface Part {
  label: string;
  v: number;
  /** Kelas warna ruas & teks di atasnya. */
  cls: string;
}
const pct = (v: number) => `${(Math.round(v * 1000) / 10).toLocaleString('id-ID', { minimumFractionDigits: 1 })}%`;
const DARK = 'bg-slate-800 text-slate-50';
const YELLOW = 'bg-[#FAD000] text-[#111827]';
const COPPER = 'bg-[#B45309] text-[#fff]';
const GREY = 'bg-slate-300 text-slate-900';

function ShareBar({ parts, label, inside, tall }: { parts: Part[]; label: string; /** Persen di dalam ruas; selain itu di bawahnya. */ inside?: boolean; /** Tinggi batang mengisi sisa tinggi wadahnya. */ tall?: boolean }) {
  const sum = parts.reduce((a, p) => a + p.v, 0) || 1;
  return (
    <div className={tall ? 'flex flex-1 flex-col' : undefined} role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${pct(p.v / sum)}`).join(', ')}`}>
      <div className={`flex gap-0.5 overflow-hidden rounded-control ${tall ? 'min-h-[0.875rem] flex-1' : inside ? 'h-7' : 'h-3.5'}`}>
        {parts.map((p) => (
          <div key={p.label} className={`flex min-w-[3px] items-center justify-center overflow-hidden text-xs font-semibold tabular-nums ${p.cls}`} style={{ flex: `${p.v} 1 0%` }}>
            {inside && p.v / sum >= 0.12 ? pct(p.v / sum) : ''}
          </div>
        ))}
      </div>
      {!inside && (
        <div className="mt-1 flex gap-0.5 text-xs tabular-nums text-slate-500">
          {parts.map((p) => (
            <div key={p.label} className="min-w-[3px] overflow-hidden whitespace-nowrap" style={{ flex: `${p.v} 1 0%` }}>
              {p.v / sum >= 0.12 ? pct(p.v / sum) : ''}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SplitRow({ title, total, unit, parts, testId, hint }: { title: string; total: number; unit: string; parts: Part[]; testId: string; hint: string }) {
  const sum = parts.reduce((a, p) => a + p.v, 0) || 1;
  return (
    <div className="flex flex-col gap-2" data-testid={testId} title={hint}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={qtyCap}>{title}</span>
        <span className={big}>
          {fmt(total)} {unit}
        </span>
      </div>
      {parts.length > 0 && <ShareBar inside parts={parts} label={title} />}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-slate-600">
        {parts.map((p) => (
          <li key={p.label} className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${p.cls}`} aria-hidden />
            {p.label}: {fmt(p.v)} {unit} ({pct(p.v / sum)})
          </li>
        ))}
      </ul>
    </div>
  );
}

const CABLE = ['bg-[#FAD000]', 'bg-[#DDB000]', 'bg-[#C08A1E]', 'bg-[#8F5A12]', 'bg-slate-400'];

export function QuantitySection({ site }: { site: RabSiteModel }) {
  const q = useMemo(() => siteSummary(site), [site]);
  const plint = useMemo(() => plintSummary(site), [site]);
  const wp = useMemo(() => waterproofSummary(site), [site]);
  const cable = useMemo(() => {
    const c = cableTotals(site);
    return { total: c.total, rows: [...c.rows].sort((a, b) => b.len - a.len) };
  }, [site]);
  if (!site.rooms.length) return null;
  const gap = Math.round((q.PLAFON - q.LANTAI) * 100) / 100;
  const some = (list: Part[]) => list.filter((p) => p.v > 0);
  return (
    <section className="flex flex-col gap-2" data-testid="quantity-section">
      <h3 className="text-base font-bold text-slate-900">Kuantitas &amp; Volume</h3>
      <div className={`grid grid-cols-1 gap-3 ${cable.total > 0 ? 'lg:grid-cols-2' : ''}`}>
        {cable.total > 0 && (
          <div className={`${qtyCard} flex flex-col gap-3`} data-testid="sum-kabel">
            <div className="flex items-center justify-between gap-2">
              <span className={`${qtyCap} inline-flex items-center gap-1.5`}>
                <Zap className="h-4 w-4 text-[#DDB000]" aria-hidden /> Total Panjang Kabel
              </span>
              <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700">Belum masuk RAB</span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-3xl font-bold tabular-nums text-slate-900" data-testid="sum-kabel-total">
                {fmt(cable.total)} <span className="text-base font-medium text-slate-500">m</span>
              </span>
              <span className="text-xs text-slate-500">{cable.rows.length} jenis NYM · 100%</span>
            </div>
            <ShareBar tall label="Kabel" parts={cable.rows.map((x, i) => ({ label: x.label, v: x.len, cls: CABLE[i] }))} />
            <ol className="divide-y divide-slate-200 border-y border-slate-200">
              {cable.rows.map((x, i) => (
                <li key={x.size} className="flex items-start gap-3 py-2" data-testid={`sum-kabel-${x.size}`}>
                  <span className="mt-0.5 rounded-full border border-slate-300 px-1.5 text-xs tabular-nums text-slate-600">{String(i + 1).padStart(2, '0')}</span>
                  <span className="min-w-0 flex-1">
                    <b className="block text-sm font-semibold text-slate-900">{x.label}</b>
                    <span className="text-xs text-slate-500">{x.use}</span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    <b className="block text-sm font-semibold text-slate-900">{fmt(x.len)} m</b>
                    <span className="text-xs text-slate-500">{pct(x.len / cable.total)}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="text-xs text-slate-500">
              Panjang jalur di denah, belum termasuk sisa potongan dan sambungan.{isGrossDims(site) ? ' Ukuran gross / out-to-out; dalam = P − 2 × tebal dinding.' : ''}
            </p>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-3">
          <div className={`${qtyCard} flex flex-col gap-3`}>
            <div className="grid grid-cols-2 divide-x divide-slate-200">
              <div className="flex items-start justify-between gap-2 pr-3" data-testid="qty-LANTAI">
                <div>
                  <div className={qtyCap}>Luas Lantai</div>
                  <div className={big}>{fmt(q.LANTAI)} m²</div>
                </div>
                <span className="hidden min-[420px]:block">
                  <FloorIcon />
                </span>
              </div>
              <div className="flex items-start justify-between gap-2 pl-3" data-testid="qty-PLAFON">
                <div>
                  <div className={qtyCap}>Luas Plafon</div>
                  <div className={big}>{fmt(q.PLAFON)} m²</div>
                </div>
                <span className="hidden min-[420px]:block">
                  <CeilIcon />
                </span>
              </div>
            </div>
            <div className="rounded-control border border-slate-200 bg-slate-50 px-3 py-1.5 text-center text-xs tabular-nums text-slate-600">
              Selisih area void / tangga: {gap < 0 ? '−' : ''}
              {fmt(Math.abs(gap))} m²
            </div>
          </div>
          <div className={`${qtyCard} flex flex-col gap-3`}>
            <div className="flex items-center justify-between gap-2">
              <div data-testid="qty-BATA">
                <div className={qtyCap}>Pasangan Dinding</div>
                <div className={big}>{fmt(q.BATA)} m²</div>
              </div>
              <span className="hidden min-[420px]:block">
                <WallIcon />
              </span>
              <div className="text-right" data-testid="qty-PLESTER">
                <div className={qtyCap}>Plester / Acian / Cat</div>
                <div className={big}>{fmt(q.PLESTER)} m²</div>
              </div>
            </div>
            <div className="grid grid-cols-[1.3fr_1fr_1fr] divide-x divide-slate-200 border-t border-slate-200 pt-3">
              {[
                { k: 'KELILING', label: 'Keliling Dinding', v: `${fmt(q.KELILING)} m'`, icon: <PerimeterIcon /> },
                { k: 'PINTU', label: 'Pintu', v: `${fmt(q.PINTU)} bh`, icon: <DoorIcon /> },
                { k: 'JENDELA', label: 'Jendela', v: `${fmt(q.JENDELA)} bh`, icon: <WindowIcon /> },
              ].map((x, i) => (
                <div key={x.k} className={`flex min-w-0 items-center gap-2 ${i ? 'pl-3' : 'pr-2'}`} data-testid={`qty-${x.k}`}>
                  {x.icon}
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500">{x.label}</div>
                    <div className="whitespace-nowrap text-sm font-bold tabular-nums text-slate-900">{x.v}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className={`${qtyCard} flex flex-col gap-4`}>
            <SplitRow
              title="Plint"
              total={plint.total}
              unit="m'"
              testId="summary-plint"
              hint="Muka dalam dinding − lebar pintu, tanpa KM/WC, + parapet Sisi Terbuka + tangga (injakan + optrede di sisi dinding) + plint manual"
              parts={some([
                { label: 'Ruangan', v: plint.room, cls: DARK },
                { label: 'Parapet', v: plint.parapet, cls: YELLOW },
                { label: 'Tangga', v: plint.stair, cls: COPPER },
                { label: 'Manual', v: plint.manual, cls: GREY },
              ])}
            />
            <div className="border-t border-slate-200" />
            <SplitRow
              title="Waterproofing"
              total={wp.total}
              unit="m²"
              testId="summary-waterproof"
              hint="Cat waterproofing eksterior + waterproofing 2 komponen"
              parts={some([
                { label: '2 Komponen', v: wp.sika, cls: DARK },
                { label: 'Cat Eksterior', v: wp.cat, cls: YELLOW },
              ])}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
