'use client';

/** Tahap G: ukuran struktur + hasil hitung dari denah (kolom, cakar ayam, sloof, ring balok, dak). */
import React, { useMemo } from 'react';
import { Columns3 } from 'lucide-react';
import { fmt } from '@/lib/rab/rabRooms';
import { buildingDims, structureOf, structureSummary } from '@/lib/rab/rabStructure';
import type { RabSiteModel, RabStructure } from '@/types/rab';
import { DraftNumber } from './RabUi';
import { StructureSpecSection } from './StructureSpecSection';

const field =
  'h-10 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-right text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';

/** Isian dalam cm (kecuali yang bersatuan m). */
type CoreKey = Exclude<keyof RabStructure, 'tanam_h' | 'hang_seat' | 'anak_w' | 'anak_h'>;
const INPUTS: { key: CoreKey; label: string; cm: boolean }[] = [
  { key: 'col_size', label: 'Kolom induk K1 (cm)', cm: true },
  { key: 'prac_size', label: 'Kolom praktis KP (cm)', cm: true },
  { key: 'max_span', label: 'Jarak maks. kolom (m)', cm: false },
  { key: 'beam_h', label: 'Tinggi balok induk (cm)', cm: true },
  { key: 'beam_w', label: 'Lebar balok (cm)', cm: true },
  { key: 'slab_t', label: 'Tebal dak (cm)', cm: true },
  { key: 'foot_size', label: 'Cakar ayam sisi (cm)', cm: true },
  { key: 'foot_t', label: 'Tebal plat cakar (cm)', cm: true },
  { key: 'foot_depth', label: 'Kedalaman galian (m)', cm: false },
  { key: 'sloof_w', label: 'Sloof lebar (cm)', cm: true },
  { key: 'sloof_h', label: 'Sloof tinggi (cm)', cm: true },
];

export function StructurePanel({ site, readOnly, onChange, onWallT }: { site: RabSiteModel; readOnly: boolean; onChange: (s: RabStructure) => void; onWallT?: (t: number) => void }) {
  const st = structureOf(site);
  const sum = useMemo(() => structureSummary(site), [site]);
  const dims = useMemo(() => buildingDims(site), [site]);
  if (!site.rooms.length) return null;
  const q = sum.qty;
  const set = (k: CoreKey, v: number, cm: boolean) => {
    const val = cm ? v / 100 : v;
    if (!(val > 0)) return;
    onChange({ ...st, [k]: Math.round(val * 1000) / 1000 });
  };
  const cards: { label: string; main: string; sub: string }[] = [
    { label: 'Cakar ayam', main: `${sum.foot_count} titik`, sub: `${fmt(q.FOOTPLAT.m3)} m³ · galian ${fmt(sum.foot_count * st.foot_size * st.foot_size * st.foot_depth)} m³` },
    { label: 'Kolom induk K1', main: `${q.KOLOM.n} titik`, sub: `${fmt(q.KOLOM.m!)} m' · ${fmt(q.KOLOM.m3)} m³` },
    {
      label: 'Kolom praktis KP',
      main: `${q.KOLOM_PRAKTIS.n} titik`,
      sub: `${fmt(q.KOLOM_PRAKTIS.m!)} m' · ${fmt(q.KOLOM_PRAKTIS.m3)} m³${sum.kp_off > 0 ? ` · *) ${sum.kp_off} KP otomatis di tengah dinding tidak dihitung` : ''}`,
    },
    { label: 'Sloof', main: `${fmt(q.SLOOF.m!)} m'`, sub: `${fmt(q.SLOOF.m3)} m³` },
    {
      label: 'Ring balok / balok induk',
      main: `${fmt(q.RING_BALOK.m!)} m'`,
      sub: sum.beams.floor_m > 0 ? `${fmt(q.RING_BALOK.m3)} m³ · balok lantai ${fmt(sum.beams.floor_m)} m' · ring atap ${fmt(sum.beams.roof_m)} m'` : `${fmt(q.RING_BALOK.m3)} m³`,
    },
    { label: 'Dak beton', main: `${fmt(q.DAK.m2!)} m²`, sub: `${fmt(q.DAK.m3)} m³` },
  ];
  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm" data-testid="structure-panel">
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <Columns3 className="h-4 w-4" /> Struktur <span className="font-normal text-slate-500">(dihitung dari denah)</span>
      </h3>
      {dims.all && (
        <div className="flex flex-wrap items-stretch gap-2" data-testid="building-dims">
          <div className="rounded-control border border-primary/40 bg-primary/5 px-3 py-2">
            <div className="text-xs text-slate-500">Total Panjang bangunan (P)</div>
            <div className="font-bold tabular-nums text-slate-900" data-testid="building-p">
              {fmt(dims.all.p_outer)} m
            </div>
            <div className="text-xs tabular-nums text-slate-500">as ke as {fmt(dims.all.p_axis)} m</div>
          </div>
          <div className="rounded-control border border-primary/40 bg-primary/5 px-3 py-2">
            <div className="text-xs text-slate-500">Total Lebar bangunan (L)</div>
            <div className="font-bold tabular-nums text-slate-900" data-testid="building-l">
              {fmt(dims.all.l_outer)} m
            </div>
            <div className="text-xs tabular-nums text-slate-500">as ke as {fmt(dims.all.l_axis)} m</div>
          </div>
          {dims.floors.length > 1 && (
            <div className="rounded-control border border-slate-200 px-3 py-2 text-xs tabular-nums text-slate-600">
              {dims.floors.map((f) => (
                <div key={f.floor}>
                  Lt. {f.floor}: {fmt(f.p_outer)} × {fmt(f.l_outer)} m
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((c) => (
          <div key={c.label} className="rounded-control border border-slate-200 px-3 py-2">
            <div className="text-xs text-slate-500">{c.label}</div>
            <div className="font-bold tabular-nums text-slate-900">{c.main}</div>
            <div className="text-xs tabular-nums text-slate-500">{c.sub}</div>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-1.5 pr-2 font-semibold">Lantai</th>
              <th className="py-1.5 pr-2 text-right font-semibold">K1</th>
              <th className="py-1.5 pr-2 text-right font-semibold">Tinggi K1</th>
              <th className="py-1.5 pr-2 text-right font-semibold">KP</th>
              <th className="py-1.5 pr-2 text-right font-semibold">Balok (m&apos;)</th>
              <th className="py-1.5 text-right font-semibold">Dak (m²)</th>
            </tr>
          </thead>
          <tbody>
            {sum.floors.map((f) => (
              <tr key={f.floor} className="border-b border-slate-100 tabular-nums">
                <td className="py-1.5 pr-2">Lantai {f.floor}</td>
                <td className="py-1.5 pr-2 text-right">{f.k1}</td>
                <td className="py-1.5 pr-2 text-right">{f.k1_heights.map((h) => `${fmt(h)} m`).join(' / ') || '-'}</td>
                <td className="py-1.5 pr-2 text-right">{f.kp}</td>
                <td className="py-1.5 pr-2 text-right">{fmt(f.wall_len)}</td>
                <td className="py-1.5 text-right">
                  {fmt(f.slab_area)}
                  {f.void_area ? <span className="block text-[0.6875rem] text-amber-700">void tangga −{fmt(f.void_area)}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        Tinggi kolom induk = tinggi dinding + balok induk {fmt(st.beam_h * 100)} cm + dak {fmt(st.slab_t * 100)} cm (bila ruangan di sekitarnya berdak). Kolom praktis setinggi dinding. Ruangan tanpa
        lantai di atasnya dan balkon dianggap tanpa dak; ubah di kartu ruangan. Baris RAB seperti &quot;Pondasi footplat&quot; (titik/m³), &quot;Kolom K1&quot; (m³/m&apos;), &quot;Kolom
        praktis&quot;, &quot;Sloof&quot;, &quot;Ring balok&quot; dan &quot;Plat lantai dak&quot; (m²/m³) terisi otomatis.
      </p>
      {(() => {
        const changed = sum.floors.reduce((a, f) => a + f.columns.filter((c) => c.suggested).length, 0);
        const manual = sum.floors.reduce((a, f) => a + f.columns.filter((c) => c.manual_id).length, 0);
        const sl = (site.sloof_removed?.length || 0) + (site.sloof_added?.length || 0);
        if (!changed && !manual && !sl) return null;
        return (
          <p className="text-xs text-amber-800" data-testid="structure-edits">
            Ubahan user di Editor DWG: {[changed ? `${changed} kolom diubah dari saran sistem` : '', manual ? `${manual} KP manual` : '', sl ? `${sl} segmen sloof diubah` : '']
              .filter(Boolean)
              .join(' · ')}
            .
          </p>
        );
      })()}
      <details>
        <summary className="cursor-pointer text-sm font-bold text-slate-900">Ukuran struktur</summary>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {INPUTS.map((i) => (
            <label key={i.key} className={lbl}>
              {i.label}
              <DraftNumber
                value={i.cm ? Math.round(Number(st[i.key]) * 1000) / 10 : Number(st[i.key])}
                decimals={i.cm ? 1 : 2}
                disabled={readOnly}
                onCommit={(v) => set(i.key, v, i.cm)}
                className={field}
                aria-label={i.label}
              />
            </label>
          ))}
        </div>
      </details>
      <details>
        <summary className="cursor-pointer text-sm font-bold text-slate-900">Template ukuran (Master Ukuran Struktur)</summary>
        <div className="mt-2">
          <StructureSpecSection
            site={site}
            readOnly={readOnly}
            onChange={(p) => {
              if (p.structure) onChange(p.structure);
              if (p.wall_t != null && onWallT) onWallT(p.wall_t);
            }}
          />
        </div>
      </details>
    </section>
  );
}
