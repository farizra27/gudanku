'use client';

/** Batch 18: rangka baja ringan & kelengkapan atap (jarak kuda-kuda, reng, nok, talang, ampig) + jumlah kebutuhannya. */
import React from 'react';
import type { RabRoof, RabRoom, RabSiteModel } from '@/types/rab';
import { patchRoof } from '@/lib/rab/rabRooftop';
import { roofOf } from '@/lib/rab/rabRooftopIds';
import { roofPlanesOf } from '@/lib/rab/rabRoofMaterial';
import { defaultNokPerM, defaultRengGap, defaultTrussGap, FASCIA_BAR, GUTTER_BAR, roofParts, STEEL_BAR, trussGap } from '@/lib/rab/rabRoofFrame';
import { DraftNumber } from './RabUi';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-right text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col justify-end gap-1 text-xs font-semibold text-slate-600';
const fmt = (v: number, d = 2) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: d });

export function RoofFrameSection({ site, room: r, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const roof = roofOf(site, r);
  const parts = React.useMemo(() => roofParts(site, r), [site, r]);
  if (!roof || !parts) return null;
  const set = (p: Partial<RabRoof>) => onSite(patchRoof(site, r.id, p));
  const planes = roofPlanesOf(site, r);
  const rg = planes.length ? defaultRengGap(roof, planes[0]) * 100 : 36;
  const pelana = roof.kind.startsWith('PELANA');
  /** Nilai sama dengan bawaan = kembali otomatis (ikut penutup atap). */
  const own = (v: number, d: number) => (v > 0 && Math.abs(v - d) > 1e-6 ? v : undefined);
  const rows: [string, string, string][] = [
    [roof.kind === 'DATAR' ? 'Kanal C75 (melintang)' : `Kanal C75 (${parts.trusses} kuda-kuda)`, `${fmt(parts.c75)} m`, `${parts.c75Bars} batang @${STEEL_BAR} m`],
    ['Reng', `${fmt(parts.reng)} m`, `${parts.rengBars} batang @${STEEL_BAR} m`],
    ['Nok / bubungan', `${fmt(parts.ridge + parts.hip)} m`, `${fmt(parts.nokPcs)} buah`],
    ['Lisplang', `${fmt(parts.fascia)} m`, `${parts.fasciaBars} lembar @${FASCIA_BAR} m`],
    ['Talang datar', `${fmt(parts.gutter)} m`, `${parts.gutterBars} batang @${GUTTER_BAR} m`],
    ['Pipa talang tegak', `${fmt(parts.pipeLen)} m`, `${parts.pipes} titik`],
    ['Talang jurai dalam', `${fmt(parts.valley)} m`, ''],
    ['Dinding ampig (sopi-sopi)', `${fmt(parts.gable)} m²`, `${parts.gableN} bidang`],
  ];
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-white p-2" data-testid="roof-frame">
      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Rangka baja ringan &amp; kelengkapan</div>
      <div className="grid grid-cols-3 gap-2">
        <label className={lbl}>
          Jarak kuda-kuda (m)
          <DraftNumber value={trussGap(roof)} decimals={2} disabled={readOnly} onCommit={(v) => set({ truss_gap: own(v, defaultTrussGap(roof)) })} className={field} aria-label="Jarak kuda-kuda" data-testid="roof-truss-gap" />
        </label>
        <label className={lbl}>
          Jarak reng (cm)
          <DraftNumber value={roof.reng_gap_cm ?? Math.round(rg * 10) / 10} decimals={1} disabled={readOnly} onCommit={(v) => set({ reng_gap_cm: own(v, Math.round(rg * 10) / 10) })} className={field} aria-label="Jarak reng" data-testid="roof-reng-gap" />
        </label>
        <label className={lbl}>
          Nok per meter (buah)
          <DraftNumber value={roof.nok_per_m ?? defaultNokPerM(roof.mat?.roof_kind)} decimals={1} disabled={readOnly} onCommit={(v) => set({ nok_per_m: own(v, defaultNokPerM(roof.mat?.roof_kind)) })} className={field} aria-label="Nok per meter" data-testid="roof-nok" />
        </label>
      </div>
      <p className="text-[11px] text-slate-500">Jarak dan nok mengikuti penutup atap sampai Anda mengubahnya. Mengisi nilai bawaan lagi = otomatis lagi.</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-700">
        {roof.kind !== 'DATAR' && !roof.manual_only && (
          <label className="flex items-center gap-2">
            <input type="checkbox" disabled={readOnly} checked={!roof.no_gutter} onChange={(e) => set({ no_gutter: !e.target.checked || undefined })} data-testid="roof-gutter" />
            Talang di tepi atap
          </label>
        )}
        {pelana && !roof.manual_only && (
          <label className="flex items-center gap-2">
            <input type="checkbox" disabled={readOnly} checked={!roof.no_gable} onChange={(e) => set({ no_gable: !e.target.checked || undefined })} data-testid="roof-gable" />
            Dinding ampig (sopi-sopi)
          </label>
        )}
      </div>
      <table className="w-full text-xs" data-testid="roof-frame-table">
        <tbody>
          {rows
            .filter((x) => !x[1].startsWith('0 '))
            .map(([a, b, c]) => (
              <tr key={a} className="border-t border-slate-100">
                <td className="py-1 pr-2 text-slate-700">{a}</td>
                <td className="py-1 pr-2 text-right tabular-nums text-slate-500">{b}</td>
                <td className="py-1 text-right font-semibold tabular-nums text-slate-900">{c}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <p className="text-[11px] text-slate-500">
        Batang kanal disusun dari potongan nyata, reng dari total panjang + 5% sambungan.
        {parts.approx ? ' Garis atap manual: rangka diperkirakan dari atap pelana seukuran kotaknya.' : ' Lihat rangkanya di 3D › Atap › Rangka.'}
      </p>
    </div>
  );
}
