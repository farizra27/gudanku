'use client';
/** Revisi 22 Des #2: radius sudut topian — semua sudut sekaligus, atau hanya sudut yang dipilih dengan ukurannya masing-masing. */
import React from 'react';
import type { RabSiteModel, RabTopian } from '@/types/rab';
import type { PlacedOpening, Rect } from '@/lib/rab/rabPlan';
import { topianGeom } from '@/lib/rab/rabTopian';
import { DraftNumber } from './RabUi';

type Rs = [number, number, number, number];
const cm = (m: number) => Math.round(m * 1000) / 10;
const DEF = 0.15;

export function TopianRadiusControls({ site, op, pos, value, readOnly, onChange }: { site: RabSiteModel; op: PlacedOpening; pos: Map<string, Rect>; value: RabTopian; readOnly?: boolean; onChange: (t: RabTopian) => void }) {
  const g = topianGeom(site, op, pos);
  const same = !!g && g.rs[0] > 0 && g.rs.every((v) => Math.abs(v - g.rs[0]) < 0.0005);
  const [pickMode, setPick] = React.useState(false);
  if (!g) return null;
  const all = same && !pickMode;
  // Kiri/kanan dilihat dari luar rumah menghadap dinding.
  const flip = g.u[0] * g.n[1] - g.u[1] * g.n[0] < 0;
  const [L, R] = flip ? [1, 0] : [0, 1];
  const corners: { i: number; label: string }[] = [
    { i: L, label: 'Dinding kiri' },
    { i: R, label: 'Dinding kanan' },
    { i: 3 - L, label: 'Luar kiri' },
    { i: 3 - R, label: 'Luar kanan' },
  ];
  const put = (rs: Rs) => {
    const next: RabTopian = { ...value, rs };
    delete next.r;
    if (rs.every((v) => !v)) delete next.rs;
    onChange(next);
  };
  const setAt = (i: number, v: number) => put(g.rs.map((x, k) => (k === i ? v : x)) as Rs);
  const chip = (on: boolean) => `min-h-[30px] rounded-full border px-2.5 text-xs font-semibold disabled:opacity-60 ${on ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;
  const input = 'h-8 w-14 rounded-control border border-slate-200 bg-white px-1.5 text-right text-xs font-semibold';
  const active = corners.filter((c) => g.rs[c.i] > 0);
  return (
    <div className="flex w-full flex-col gap-1.5" data-testid="topian-radius-box">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-slate-700">Radius sudut</span>
        <button type="button" disabled={readOnly} aria-pressed={all} className={chip(all)} onClick={() => { setPick(false); const v = g.r || DEF; put([v, v, v, v]); }} data-testid="topian-radius-all">
          Semua sudut
        </button>
        <button type="button" disabled={readOnly} aria-pressed={!all && g.r > 0} className={chip(!all && g.r > 0)} onClick={() => { setPick(true); if (!g.r) { const v: Rs = [0, 0, DEF, DEF]; put(v); } }} data-testid="topian-radius-some">
          Pilih sudut
        </button>
        <button type="button" disabled={readOnly} aria-pressed={!g.r} className={chip(!g.r)} onClick={() => { setPick(false); put([0, 0, 0, 0]); }} data-testid="topian-radius-none">
          Siku
        </button>
        {all && (
          <label className="inline-flex items-center gap-1 text-slate-600">
            <DraftNumber value={cm(g.rs[0])} decimals={1} disabled={readOnly} onCommit={(v) => put([v / 100, v / 100, v / 100, v / 100])} className={input} aria-label="Radius semua sudut topian (cm)" data-testid="topian-radius" />
            cm
          </label>
        )}
      </div>
      {!all && g.r > 0 && (
        <div className="grid grid-cols-1 gap-1.5 rounded-control bg-slate-50 p-1.5 md:grid-cols-2">
          {corners.map(({ i, label }) => {
            const on = g.rs[i] > 0;
            return (
              <div key={i} className="flex min-h-[34px] items-center gap-1">
                <label className="inline-flex flex-1 items-center gap-1.5 text-slate-700">
                  <input type="checkbox" className="h-3.5 w-3.5 accent-primary" disabled={readOnly || (on && active.length === 1)} checked={on} onChange={(e) => setAt(i, e.target.checked ? g.r || DEF : 0)} data-testid={`topian-corner-${i}`} />
                  {label}
                </label>
                {on && <DraftNumber value={cm(g.rs[i])} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && setAt(i, v / 100)} className={input} aria-label={`Radius sudut ${label.toLowerCase()} (cm)`} data-testid={`topian-radius-${i}`} />}
              </div>
            );
          })}
          <span className="md:col-span-2 text-[0.6875rem] text-slate-500">Kiri/kanan dilihat dari luar menghadap dinding. Dua sudut di satu sisi dibatasi panjang sisinya.</span>
        </div>
      )}
    </div>
  );
}
