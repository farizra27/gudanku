'use client';
/** Ringkasan pipa semua lantai: total, proporsi per jenis, kebutuhan per ukuran (m, batang, sambungan), dan letak ball valve. */
import React from 'react';
import { MapPin } from 'lucide-react';
import { usePipeSite } from '@/lib/rab/rabPipeWork';
import type { RabPipeKind, RabSiteModel } from '@/types/rab';
import { ceilShorts, ceilShortText, ceilShortTitle, raiseCeilings } from '@/lib/rab/rabPipeCeil';
import { netTotals, pipeNetOf } from '@/lib/rab/rabPipeNet';
import { allPlumbing } from '@/lib/rab/rabPipeRab';
import { pipeBatang, pipeRef } from '@/lib/rab/rabPieceQty';
import { INCH_LABEL, PIPE_COLOR, PIPE_KINDS, pipeShade, POINT_KINDS, POINT_LABEL } from '@/lib/rab/rabPlumbing';

/** Panjang pipa PVC per batang di pasaran (m), dipakai bila spesifikasi pipa belum dipilih. */
export const PIPE_LEN = 4;
const NAME: Record<RabPipeKind, string> = { BERSIH: 'Air Bersih', KOTOR: 'Air Kotor', HUJAN: 'Air Hujan' };
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface PipeLine {
  size: string;
  inch?: string;
  m: number;
  /** Jumlah batang yang dibeli. */
  bar: number;
  knee: number;
  tee: number;
  valve: number;
}
/** Kebutuhan pipa per jenis & ukuran (jalur manual + pipa otomatis). */
export function pipeLines(site: RabSiteModel): Record<RabPipeKind, PipeLine[]> {
  const s = allPlumbing(site);
  const out: Record<RabPipeKind, PipeLine[]> = { BERSIH: [], KOTOR: [], HUJAN: [] };
  const row = (k: RabPipeKind, size: string, inch?: string) => {
    let e = out[k].find((x) => x.size === size);
    if (!e) out[k].push((e = { size, inch, m: 0, bar: 0, knee: 0, tee: 0, valve: 0 }));
    return e;
  };
  for (const p of s.pipes) {
    const ref = pipeRef(site, p.kind, p.size);
    const e = row(p.kind, p.size, p.inch);
    e.m = p.m;
    e.bar = (ref ? pipeBatang(p.m, ref)?.qty : undefined) ?? Math.ceil(p.m / PIPE_LEN - 1e-9);
  }
  for (const k of s.knees) row(k.kind, k.size).knee += k.n;
  for (const f of netTotals(pipeNetOf(site)).fits) {
    if (f.type === 'KNEE') continue;
    row(f.kind, INCH_LABEL[f.inch] ?? `${f.inch}"`, f.inch)[f.type === 'TEE' ? 'tee' : 'valve'] += f.n;
  }
  return out;
}

export function PipeSummary({ site: now, onSite }: { site: RabSiteModel; onSite?: (s: RabSiteModel) => void }) {
  const site = usePipeSite(now);
  const net = pipeNetOf(site);
  const lines = pipeLines(site);
  const short = ceilShorts(site);
  const { points } = allPlumbing(site);
  const sum = (l: PipeLine[], k: 'm' | 'bar' | 'knee' | 'tee' | 'valve') => l.reduce((a, x) => a + x[k], 0);
  const all = PIPE_KINDS.flatMap((k) => lines[k]);
  const total = sum(all, 'm');
  const [knee, tee, valve] = [sum(all, 'knee'), sum(all, 'tee'), sum(all, 'valve')];
  const kinds = PIPE_KINDS.filter((k) => lines[k].length);
  const spots = net.fits.filter((f) => f.type === 'VALVE').map((f) => f.why || 'Ball valve');
  const used = POINT_KINDS.filter((k) => points[k] > 0);
  const th = 'px-1.5 py-1.5 text-right text-[11px] font-semibold text-slate-500';
  const td = 'px-1.5 py-1.5 text-right tabular-nums text-slate-700';
  return (
    <section className="flex flex-col gap-2.5" data-testid="auto-pipe-summary">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Ringkasan pipa</h3>
        <span className="text-[11px] text-slate-500">Semua lantai</span>
      </div>
      {net.issues.map((t) => (
        <p key={t} className="rounded-control bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800" data-testid="auto-pipe-issue">
          {t}
        </p>
      ))}
      {short.length > 0 && (
        <div className="flex flex-col gap-2 rounded-control bg-amber-50 px-2.5 py-2 text-xs text-amber-900" data-testid="pipe-ceil-short">
          <b>Ceiling Clearance kurang untuk pipa</b>
          <ul className="flex flex-col gap-1.5">
            {short.map((x) => (
              <li key={x.room}>
                <b>{ceilShortTitle(site, x)}.</b> {ceilShortText(x)}
              </li>
            ))}
          </ul>
          {onSite && (
            <button type="button" className="min-h-[36px] self-start rounded-control border border-amber-300 bg-white px-3 font-semibold hover:bg-amber-100" onClick={() => onSite(raiseCeilings(now, short))} data-testid="pipe-ceil-fix">
              Tambah Ceiling Clearance {short.length > 1 ? `di ${short.length} ruangan` : `jadi ${short[0].need} cm`}
            </button>
          )}
        </div>
      )}
      {net.notes.map((t) => (
        <p key={t} className="rounded-control bg-sky-50 px-2.5 py-1.5 text-xs text-sky-900" data-testid="auto-pipe-note">
          {t}
        </p>
      ))}
      {!all.length && <p className="rounded-card border border-slate-200 bg-white p-3 text-xs text-slate-500">Belum ada pipa. Taruh kran, WC, atau titik buangan di denah, pipanya tersambung sendiri.</p>}
      {all.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-card border border-slate-200 bg-white px-3 py-2" data-testid="pipe-total">
              <div className="text-[11px] font-semibold text-slate-500">Total pipa</div>
              <div className="text-base font-bold tabular-nums text-slate-900">{f2(total)} m</div>
              <div className="text-[11px] tabular-nums text-slate-500">{sum(all, 'bar')} batang</div>
            </div>
            <div className="rounded-card border border-slate-200 bg-white px-3 py-2" data-testid="pipe-fit-total">
              <div className="text-[11px] font-semibold text-slate-500">Aksesoris</div>
              <div className="text-base font-bold tabular-nums text-slate-900">{knee + tee + valve} bh</div>
              <div className="text-[11px] tabular-nums text-slate-500">
                {knee} knee, {tee} tee, {valve} valve
              </div>
            </div>
          </div>
          <div className="rounded-card border border-slate-200 bg-white p-3" data-testid="pipe-share">
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={kinds.map((k) => `${NAME[k]} ${f2(sum(lines[k], 'm'))} m`).join(', ')}>
              {kinds.map((k) => (
                <span key={k} style={{ width: `${(sum(lines[k], 'm') / total) * 100}%`, background: PIPE_COLOR[k] }} />
              ))}
            </div>
            <ul className="mt-2 flex flex-col gap-1 text-xs text-slate-600">
              {kinds.map((k) => (
                <li key={k} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: PIPE_COLOR[k] }} />
                  <span className="flex-1">{NAME[k]}</span>
                  <b className="tabular-nums text-slate-900">{f2(sum(lines[k], 'm'))} m</b>
                  <span className="w-9 text-right tabular-nums">{Math.round((sum(lines[k], 'm') / total) * 100)}%</span>
                </li>
              ))}
            </ul>
          </div>
          {kinds.map((k) => {
            const l = lines[k];
            const cols: ('knee' | 'tee' | 'valve')[] = k === 'BERSIH' ? ['knee', 'tee', 'valve'] : ['knee', 'tee'];
            return (
              <div key={k} className="overflow-hidden rounded-card border border-l-4 border-slate-200 bg-white" style={{ borderLeftColor: PIPE_COLOR[k] }} data-testid={`pipe-card-${k}`}>
                <div className="flex items-center justify-between gap-2 px-2.5 pt-2 text-sm">
                  <b style={{ color: PIPE_COLOR[k] }}>{NAME[k]}</b>
                  <span className="text-xs font-semibold tabular-nums text-slate-600">{f2(sum(l, 'm'))} m</span>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="py-1.5 pl-2.5 text-left text-[11px] font-semibold text-slate-500">Ukuran</th>
                      <th className={th}>Pipa</th>
                      <th className={th}>Batang</th>
                      {cols.map((c) => (
                        <th key={c} className={th}>
                          {c === 'knee' ? 'Knee' : c === 'tee' ? 'Tee' : 'Valve'}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {l.map((x) => (
                      <tr key={x.size} className="border-b border-slate-100">
                        <td className="whitespace-nowrap py-1.5 pl-2.5 font-semibold text-slate-800">
                          <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-[-1px]" style={{ background: x.inch ? pipeShade(k, x.inch) : PIPE_COLOR[k] }} />
                          {x.size}
                        </td>
                        <td className={`${td} whitespace-nowrap`}>{f2(x.m)} m</td>
                        <td className={td}>{x.bar}</td>
                        {cols.map((c) => (
                          <td key={c} className={td}>
                            {x[c] || '–'}
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr style={{ background: `${PIPE_COLOR[k]}14` }} data-testid={`pipe-subtotal-${k}`}>
                      <td className="py-1.5 pl-2.5 font-bold text-slate-900">Subtotal</td>
                      <td className={`${td} whitespace-nowrap font-bold text-slate-900`}>{f2(sum(l, 'm'))} m</td>
                      <td className={`${td} font-bold text-slate-900`}>{sum(l, 'bar')}</td>
                      {cols.map((c) => (
                        <td key={c} className={`${td} font-bold text-slate-900`}>
                          {sum(l, c) || '–'}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })}
          {spots.length > 0 && (
            <div data-testid="pipe-valves">
              <div className="mb-1 text-[11px] font-semibold text-slate-600">Letak ball valve ({spots.length})</div>
              <div className="flex flex-wrap gap-1.5">
                {spots.map((t, i) => (
                  <span key={i} className="inline-flex items-center gap-1 rounded-control border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700">
                    <MapPin className="h-3 w-3 text-slate-400" aria-hidden />
                    {t}
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {used.length > 0 && (
        <div data-testid="plumb-summary">
          <div className="mb-1 text-[11px] font-semibold text-slate-600">Titik & alat</div>
          <div className="flex flex-wrap gap-1.5">
            {used.map((k) => (
              <span key={k} className="rounded-control border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700">
                {POINT_LABEL[k]} <b className="tabular-nums">{points[k]}</b>
              </span>
            ))}
          </div>
        </div>
      )}
      {all.length > 0 && (
        <p className="text-[11px] leading-relaxed text-slate-500">
          Dihitung dari jalur pipa di semua lantai. 1 batang = {PIPE_LEN} m, atau sesuai spesifikasi pipa yang Anda pilih. Sisa potongan dan toleransi sambungan belum termasuk.
        </p>
      )}
    </section>
  );
}
