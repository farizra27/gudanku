'use client';

/** Tahap G: ukuran struktur + hasil hitung dari denah (kolom, cakar ayam, sloof, ring balok, dak). */
import React, { useMemo } from 'react';
import { Columns3 } from 'lucide-react';
import { fmt } from '@/lib/rab/rabRooms';
import { buildingDims, structureOf, structureSummary } from '@/lib/rab/rabStructure';
import { ringDims } from '@/lib/rab/rabElevation';
import type { RabSiteModel, RabStructure } from '@/types/rab';
import { StructureSpecSection } from './StructureSpecSection';

export function StructurePanel({ site, readOnly, onChange, onWallT }: { site: RabSiteModel; readOnly: boolean; onChange: (s: RabStructure) => void; onWallT?: (t: number) => void }) {
  const st = structureOf(site);
  const sum = useMemo(() => structureSummary(site), [site]);
  const dims = useMemo(() => buildingDims(site), [site]);
  if (!site.rooms.length) return null;
  const q = sum.qty;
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
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="building-dims">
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
          {/* QA 11 Des 2026: P×L per lantai pindah ke deskripsi lantai di Denah */}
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
                <td className="py-1.5 pr-2 text-right">
                  {f.k1_heights.map((h) => `${fmt(h)} m`).join(' / ') || '-'}
                  {f.tanam_len ? <span className="block text-[0.6875rem] text-slate-500">+ kolom tanam {fmt(f.tanam_len)} m&apos;</span> : null}
                  <span className="block text-[0.6875rem] text-slate-500">besi K1 {fmt(f.rebar_k1)} m&apos;{f.kp ? ` · KP ${fmt(f.rebar_kp)} m'` : ''}</span>
                </td>
                <td className="py-1.5 pr-2 text-right">{f.kp}</td>
                <td className="py-1.5 pr-2 text-right">{fmt(f.beam_len ?? f.wall_len)}</td>
                <td className="py-1.5 text-right">
                  {fmt(f.slab_area)}
                  {f.slab_ext ? <span className="block text-[0.6875rem] text-slate-500">termasuk s/d sisi luar dinding +{fmt(f.slab_ext)}</span> : null}
                  {f.void_area ? <span className="block text-[0.6875rem] text-amber-700">void tangga −{fmt(f.void_area)}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        Tinggi cor kolom induk & kolom praktis = tinggi dinding + balok induk {fmt(st.beam_h * 100)} cm / ring balok {fmt(ringDims(st).h * 100)} cm + dak {fmt(st.slab_t * 100)} cm di atasnya (bila berdak). Kolom tanam K1 lantai terbawah = galian − tebal plat cakar ayam + elevasi lantai dari tanah. Panjang besi = tinggi cor + 35 cm di tiap ujung. Dak dihitung sampai sisi luar dinding. Ruangan tanpa
        lantai di atasnya dan balkon dianggap tanpa dak; ubah di kartu ruangan. Baris RAB seperti &quot;Pondasi footplat&quot; (titik/m³), &quot;Kolom K1&quot; (m³/m&apos;), &quot;Kolom
        praktis&quot;, &quot;Sloof&quot;, &quot;Ring balok&quot; dan &quot;Plat lantai dak&quot; (m²/m³) terisi otomatis.
      </p>
      {(() => {
        const changed = sum.floors.reduce((a, f) => a + f.columns.filter((c) => c.suggested).length, 0);
        const manual = sum.floors.reduce((a, f) => a + f.columns.filter((c) => c.manual_id).length, 0);
        const sl = (site.sloof_removed?.length || 0) + (site.sloof_added || []).filter((x) => !x.auto_key).length;
        const bm = (site.beams_removed?.length || 0) + (site.beams_added || []).filter((x) => !x.auto_key).length;
        if (!changed && !manual && !sl && !bm) return null;
        return (
          <p className="text-xs text-amber-800" data-testid="structure-edits">
            Ubahan user di Editor DWG: {[changed ? `${changed} kolom diubah dari saran sistem` : '', manual ? `${manual} KP manual` : '', sl ? `${sl} segmen sloof diubah` : '', bm ? `${bm} balok/ring diubah atau ditambah` : '']
              .filter(Boolean)
              .join(' · ')}
            .
          </p>
        );
      })()}
      <details>
        <summary className="cursor-pointer text-sm font-bold text-slate-900">Ukuran struktur (template dari Master Ukuran Struktur)</summary>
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
