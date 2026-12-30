'use client';
/** Data Denah > Kolam Renang: potongan, struktur, waterproofing, pasangan keramik, dan peralatan tiap kolam. */
import React from 'react';
import { Droplets, Grid3x3, Plus, Waves, Wrench } from 'lucide-react';
import type { RabLand, RabSiteModel } from '@/types/rab';
import { LAND_MATS, landMat, saveLand, setMat } from '@/lib/rab/rabLand';
import { landShape, maxInset } from '@/lib/rab/rabLandGeom';
import { poolDepth, poolDims, poolTile, POOL_BASE_R, POOL_TILE_CM, POOL_WP_N } from '@/lib/rab/rabPool';
import { poolData, poolsOf, type PoolLine } from '@/lib/rab/rabPoolData';
import { floorName } from '@/lib/rab/rabFloors';
import { btnSecondary, DraftNumber, WithUnit } from './RabUi';

const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
const UNIT: Record<string, string> = { m2: 'm²', m3: 'm³' };
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const field = 'h-10 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';

function Lines({ list, wide }: { list: PoolLine[]; wide?: boolean }) {
  return (
    <dl className={wide ? 'grid grid-cols-1 gap-x-8 lg:grid-cols-3' : 'divide-y divide-slate-100'}>
      {list.map((l) => (
        <div key={l.label} className={`flex items-baseline justify-between gap-3 py-1.5 ${l.sum ? 'font-bold text-slate-900' : 'text-slate-700'}`}>
          <dt className="min-w-0 text-sm">
            {l.label}
            {l.note && <span className="block text-xs font-normal text-slate-500">{l.note}</span>}
          </dt>
          <dd className={`shrink-0 whitespace-nowrap text-right text-sm tabular-nums ${l.sum ? '' : 'font-semibold text-slate-900'}`}>
            {f2(l.v)} <span className="text-xs font-normal text-slate-500">{UNIT[l.unit] ?? l.unit}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
function Group({ title, icon, testId, children }: { title: string; icon: React.ReactNode; testId: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid={testId}>
      <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:text-slate-500">
        {icon}
        {title}
      </h4>
      {children}
    </section>
  );
}

/** Potongan memanjang berskala: dasar miring, dinding, muka air, dan muka tanah. */
function PoolCut({ e }: { e: RabLand }) {
  const D = poolDims(e);
  const us = landShape(e).map((p) => p[0]);
  const [a, b] = [Math.min(...us), Math.max(...us)];
  const [ia, ib] = [a + D.t, b - D.t];
  const y = (u: number) => -(D.h - poolDepth(e, u));
  const [ya, yb] = [y(ia), y(ib)];
  const fs = Math.max(0.14, (b - a) * 0.042);
  const [x0, x1] = [a - fs * 4.5, b + fs * 4.5];
  const top = Math.min(-D.h, 0) - fs * 1.2;
  const low = Math.max(ya, yb, y(a), y(b)) + D.base + fs * 2;
  const P = (l: number[][]) => l.map((p) => p.join(',')).join(' ');
  const dim = (u: number, yy: number, d: number) => (
    <g key={u}>
      <line x1={u} y1={-D.h} x2={u} y2={yy} className="stroke-slate-700" strokeWidth={fs * 0.07} />
      <text x={u} y={(yy - D.h) / 2 + fs * 0.35} fontSize={fs} fontWeight={700} textAnchor="middle" className="fill-slate-900 stroke-white" strokeWidth={fs * 0.28} paintOrder="stroke">
        {f2(d)} m
      </text>
    </g>
  );
  return (
    <svg viewBox={`${x0} ${top} ${x1 - x0} ${low - top}`} role="img" aria-label={`Potongan kolam, dalam ${f2(D.d)} sampai ${f2(D.d2)} m`} className="max-h-64 w-full" data-testid="pool-cut">
      <rect x={x0} y={0} width={x1 - x0} height={Math.max(0, low)} className="fill-slate-100" />
      <line x1={x0} x2={x1} y1={0} y2={0} className="stroke-slate-400" strokeWidth={fs * 0.08} strokeDasharray={`${fs * 0.4} ${fs * 0.25}`} />
      <text x={x0 + fs * 0.2} y={-fs * 0.3} fontSize={fs * 0.8} className="fill-slate-500">tanah</text>
      <polygon points={P([[a, -D.h], [ia, -D.h], [ia, ya], [ib, yb], [ib, -D.h], [b, -D.h], [b, y(b) + D.base], [a, y(a) + D.base]])} className="fill-slate-400" />
      <polygon points={P([[ia, -D.wz], [ib, -D.wz], [ib, yb], [ia, ya]])} fill="#35b6cf" fillOpacity={0.35} />
      <line x1={ia} x2={ib} y1={-D.wz} y2={-D.wz} stroke="#0e7490" strokeWidth={fs * 0.1} />
      {dim(ia + (ib - ia) * 0.12, y(ia + (ib - ia) * 0.12), e.rev ? D.d2 : D.d)}
      {dim(ia + (ib - ia) * 0.88, y(ia + (ib - ia) * 0.88), e.rev ? D.d : D.d2)}
      <text x={(a + b) / 2} y={(ya + yb) / 2 + D.base + fs * 1.15} fontSize={fs * 0.85} textAnchor="middle" className="fill-slate-600">
        dasar {f2(D.base * 100)} cm · dinding {f2(D.t * 100)} cm
      </text>
    </svg>
  );
}

/** Data satu kolam. `compact` = satu kolom di panel Editor DWG. */
export function PoolSheet({ site, e, readOnly, compact, onSite }: { site: RabSiteModel; e: RabLand; readOnly?: boolean; compact?: boolean; onSite: (s: RabSiteModel) => void }) {
  const X = React.useMemo(() => poolData(site, e), [site, e]);
  const D = poolDims(e);
  const T = poolTile(e);
  const save = (n: RabLand) => onSite(saveLand(site, n));
  const num = (label: string, unit: string, value: number, on: (v: number) => void, [lo, hi]: [number, number], id: string, decimals = 0) => (
    <label className={lbl}>
      {label}
      <WithUnit unit={unit}>
        <DraftNumber value={Math.round(value * 100) / 100} decimals={decimals} disabled={readOnly} aria-label={label} data-testid={id} className={`${field} ${unit.length > 2 ? '!pr-14' : '!pr-9'} text-right`} onCommit={(v) => on(Math.max(lo, Math.min(hi, v)))} />
      </WithUnit>
    </label>
  );
  const tile = (p: Partial<NonNullable<RabLand['tile']>>) => T && save({ ...e, tile: { p: T.p, l: T.l, ...(T.pack ? { pack: T.pack } : {}), ...p } });
  return (
    <div className="flex flex-col gap-3" data-testid="pool-sheet">
      {!compact && <PoolCut e={e} />}
      <div className={`grid grid-cols-1 items-start gap-3 ${compact ? '' : 'lg:grid-cols-3'}`}>
        <Group title="Struktur" icon={<Waves />} testId="pool-struct">
          <div className="grid grid-cols-2 gap-2">
            {num('Tebal dasar', 'cm', D.base * 100, (v) => save({ ...e, base: v / 100 }), [POOL_BASE_R[0] * 100, POOL_BASE_R[1] * 100], 'pool-base', 1)}
            {num('Tebal dinding', 'cm', D.t * 100, (v) => save({ ...e, t: v / 100 }), [5, Math.max(5, Math.min(40, maxInset(e) * 100))], 'pool-wall', 1)}
          </div>
          <p className="text-xs text-slate-500">Besi {X.steelText}, mengikuti tipe Dak Lantai proyek.</p>
          <Lines list={X.struct} />
          <p className="text-xs text-slate-500">Tebal dan besinya bawaan, bukan hasil hitungan struktur. Minta perencana struktur memeriksanya sebelum dibangun.</p>
        </Group>
        <Group title="Waterproofing" icon={<Droplets />} testId="pool-wp">
          <div className="grid grid-cols-2 gap-2">{num('Jumlah lapis', 'lapis', D.wpN, (v) => save({ ...e, wp_n: Math.round(v) }), POOL_WP_N, 'pool-wpn')}</div>
          <Lines list={X.wp} />
        </Group>
        <Group title="Pasangan keramik" icon={<Grid3x3 />} testId="pool-tile">
          <div className="grid grid-cols-2 gap-2">
            <label className={lbl}>
              Bahan
              <select className={field} disabled={readOnly} value={landMat(e)} data-testid="pool-mat" onChange={(ev) => save(setMat(e, ev.target.value))}>
                {LAND_MATS.RENANG.map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {T && num(`Isi per dus`, T.pcs, T.pack, (v) => tile({ pack: Math.round(v) || undefined }), [0, 200], 'pool-pack')}
            {T && num(`Panjang ${T.pcs}`, 'cm', T.p, (p) => tile({ p }), POOL_TILE_CM, 'pool-tile-p', 1)}
            {T && num(`Lebar ${T.pcs}`, 'cm', T.l, (l) => tile({ l }), POOL_TILE_CM, 'pool-tile-l', 1)}
          </div>
          <Lines list={X.tile} />
        </Group>
      </div>
      {!compact && X.gear.length > 0 && (
        <Group title="Air & peralatan" icon={<Wrench />} testId="pool-gear">
          <Lines wide list={X.gear} />
        </Group>
      )}
    </div>
  );
}

export function PoolDataSection({ site, readOnly, onSave, onAdd }: { site: RabSiteModel; readOnly?: boolean; onSave: (s: RabSiteModel) => void; onAdd: () => void }) {
  const pools = poolsOf(site);
  return (
    <section className="flex flex-col gap-3" data-testid="pool-data">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold text-slate-900">Kolam Renang</h3>
        {!readOnly && (
          <button type="button" className={btnSecondary} onClick={onAdd} data-testid="pool-add">
            <Plus /> Kolam renang
          </button>
        )}
      </div>
      {!pools.length && <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Belum ada kolam renang. Tambahkan di sini, atau seret dari tab Taman &amp; Kolam di Editor DWG.</p>}
      {pools.map((e, i) => {
        const D = poolDims(e);
        const X = poolData(site, e);
        return (
          <article key={e.id} className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm" data-testid="pool-card">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                {D.inf.length ? 'Infinity pool' : 'Kolam renang'} {pools.length > 1 ? i + 1 : ''}
              </h4>
              <p className="text-sm tabular-nums text-slate-600">
                {floorName(site, e.floor)} · {f2(e.w)} × {f2(e.l)} m · dalam {f2(D.d)}
                {D.d === D.d2 ? '' : `–${f2(D.d2)}`} m · muka air {f2(X.surface)} m² · isi {f2(X.water)} m³
              </p>
            </div>
            <PoolSheet site={site} e={e} readOnly={readOnly} onSite={onSave} />
          </article>
        );
      })}
      {pools.length > 0 && <p className="text-xs text-slate-500">Semua angka di sini sama dengan Saran RAB, bagian Pekerjaan Taman &amp; Kolam.</p>}
    </section>
  );
}
