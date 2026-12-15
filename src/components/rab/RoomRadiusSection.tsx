'use client';

/**
 * Revisi 14 Des: radius sudut 0–100% per titik sudut ruangan / area, lengkap dengan rumus dan hasil hitungnya.
 * Semua 0 = sudut tajam (data lama, hitungan tidak berubah).
 */
import React from 'react';
import type { RabRoom } from '@/types/rab';
import { localPoly } from '@/lib/rab/rabGeom';
import { dotName } from '@/lib/rab/rabRoomShape';
import { hasRadius, roomFillets } from '@/lib/rab/rabRadius';
import { DraftNumber } from './RabUi';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const fmt = (v: number, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('id-ID', { maximumFractionDigits: d });
const deg = (rad: number) => Math.round((rad * 180) / Math.PI);

export function RoomRadiusSection({ room: r, readOnly, onPatch }: { room: RabRoom; readOnly?: boolean; onPatch: (id: string, p: Partial<RabRoom>) => void }) {
  const poly = localPoly(r);
  const N = poly.length;
  const on = hasRadius(r);
  const [open, setOpen] = React.useState(on);
  const fl = roomFillets(r, poly);
  const setCorner = (i: number, v: number) => {
    const next: Record<number, number> = { ...(r.corner_r || {}) };
    const pct = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    if (pct > 0) next[i] = pct;
    else delete next[i];
    onPatch(r.id, { corner_r: Object.keys(next).length ? next : undefined });
  };
  const setAll = (v: number) => {
    const pct = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    const next: Record<number, number> = {};
    if (pct > 0) for (let i = 0; i < N; i++) next[i] = pct;
    onPatch(r.id, { corner_r: pct > 0 ? next : undefined });
  };
  const sum = fl.reduce((s, f) => ({ a: s.a + f.dArea, p: s.p + f.dPerim }), { a: 0, p: 0 });

  return (
    <div className="flex flex-col gap-2 rounded-card border border-slate-200 p-3" data-testid="room-radius">
      <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        <input type="checkbox" checked={open || on} disabled={readOnly || on} onChange={(e) => setOpen(e.target.checked)} data-testid="room-radius-toggle" />
        Radius sudut
      </label>
      {(open || on) && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className={lbl}>
              Semua sudut (%)
              <DraftNumber value={0} decimals={0} disabled={readOnly} onCommit={(v) => setAll(v)} className={`${field} text-right`} aria-label="Radius semua sudut" />
            </label>
            {poly.map((_, i) => (
              <label key={i} className={lbl}>
                Sudut {dotName(i)} (%)
                <DraftNumber
                  value={Number(r.corner_r?.[i]) || 0}
                  decimals={0}
                  disabled={readOnly}
                  onCommit={(v) => setCorner(i, v)}
                  className={`${field} text-right`}
                  aria-label={`Radius sudut ${dotName(i)}`}
                  data-testid="room-radius-input"
                />
              </label>
            ))}
          </div>
          <div className="rounded-control bg-slate-50 p-2 text-xs leading-relaxed text-slate-600" data-testid="room-radius-info">
            <p className="font-semibold text-slate-700">Rumus radius</p>
            <p>t maks = sisi terpendek di sudut ÷ 2 · t = % × t maks · r = t × tan(θ/2) (θ = sudut dalam; 90° → r = t)</p>
            <p>Luas terpotong = r × t − r² × (180° − θ)/2 (radian) · Keliling berubah = panjang busur − 2t = r × (180° − θ) − 2t</p>
            <p>Sudut cekung (&gt; 180°): luas bertambah. Dinding bata/plester ikut keliling baru × tinggi.</p>
            {fl.length > 0 && (
              <ul className="mt-1 list-disc pl-4">
                {fl.map((f) => (
                  <li key={f.idx}>
                    Sudut {dotName(f.idx)} ({deg(f.theta)}°, {f.pct}%): t = {fmt(f.t)} m, r = {fmt(f.r)} m, luas {f.dArea >= 0 ? '+' : '−'}
                    {fmt(Math.abs(f.dArea), 3)} m², keliling {f.dPerim >= 0 ? '+' : '−'}
                    {fmt(Math.abs(f.dPerim), 3)} m
                  </li>
                ))}
                <li className="font-semibold text-slate-700">
                  Total: luas {sum.a >= 0 ? '+' : '−'}
                  {fmt(Math.abs(sum.a), 3)} m², keliling {sum.p >= 0 ? '+' : '−'}
                  {fmt(Math.abs(sum.p), 3)} m
                </li>
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
