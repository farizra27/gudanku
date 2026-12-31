'use client';

/** Tab Struktur di Ruangan & Ukuran: ukuran bangunan, lalu tab Informasi Struktur (hasil hitung dari denah), Ukuran Struktur, dan Besi Tulangan. */
import React, { useMemo } from 'react';
import { Columns3, TriangleAlert } from 'lucide-react';
import { fmt } from '@/lib/rab/rabRooms';
import { buildingDims, structureOf, structureSummary } from '@/lib/rab/rabStructure';
import { ringDims } from '@/lib/rab/rabElevation';
import type { RabSiteModel, RabStructure } from '@/types/rab';
import { floorName } from '@/lib/rab/rabFloors';
import { CementCard } from './CementCard';
import { MiniPlan } from './MiniPlan';
import { BeamIcon, ColIcon, FootIcon, PracIcon, SlabIcon, SloofIcon } from './QtyIcons';
import { qtyCap, qtyCard } from './QuantitySection';
import { StructPlanSection } from './StructPlanSection';
import { RebarSection } from './RebarSection';
import { StructureSpecSection } from './StructureSpecSection';

const TABS = [
  { id: 'info', label: 'Informasi Struktur' },
  { id: 'size', label: 'Ukuran Struktur' },
  { id: 'rebar', label: 'Besi Tulangan' },
] as const;
type StructTab = (typeof TABS)[number]['id'];

export function StructurePanel({ site, readOnly, onChange, onWallT, onWallMat }: { site: RabSiteModel; readOnly: boolean; onChange: (s: RabStructure) => void; onWallT?: (t: number) => void; onWallMat?: (m: RabSiteModel['wall_mat']) => void }) {
  const [tab, setTab] = React.useState<StructTab>('info');
  const id = React.useId();
  const st = structureOf(site);
  const sum = useMemo(() => structureSummary(site), [site]);
  const dims = useMemo(() => buildingDims(site), [site]);
  if (!site.rooms.length) return null;
  const q = sum.qty;
  const m3 = (v: number) => `${fmt(v)} m³`;
  const cards: { id: string; label: string; main: string; sub: string[]; icon: React.ReactNode; note?: string }[] = [
    { id: 'foot', label: 'Cakar Ayam', main: `${sum.foot_count} titik`, sub: [m3(q.FOOTPLAT.m3), `galian ${m3(sum.foot_count * st.foot_size * st.foot_size * st.foot_depth)}`], icon: <FootIcon /> },
    { id: 'k1', label: 'Kolom Induk K1', main: `${q.KOLOM.n} titik`, sub: [`${fmt(q.KOLOM.m!)} m'`, m3(q.KOLOM.m3)], icon: <ColIcon /> },
    { id: 'kp', label: 'Kolom Praktis KP', main: `${q.KOLOM_PRAKTIS.n} titik`, sub: [`${fmt(q.KOLOM_PRAKTIS.m!)} m'`, m3(q.KOLOM_PRAKTIS.m3)], icon: <PracIcon />, note: sum.kp_off > 0 ? `*) ${sum.kp_off} KP otomatis di tengah dinding tidak dihitung` : undefined },
    { id: 'beam', label: 'Ring Balok / Balok Induk', main: `${fmt(q.RING_BALOK.m!)} m'`, sub: [m3(q.RING_BALOK.m3), ...(sum.beams.floor_m > 0 ? [`balok lantai ${fmt(sum.beams.floor_m)} m'`, `ring atap ${fmt(sum.beams.roof_m)} m'`] : [])], icon: <BeamIcon /> },
    { id: 'sloof', label: 'Sloof', main: `${fmt(q.SLOOF.m!)} m'`, sub: [m3(q.SLOOF.m3)], icon: <SloofIcon /> },
    { id: 'dak', label: 'Dak Beton', main: `${fmt(q.DAK.m2!)} m²`, sub: [m3(q.DAK.m3)], icon: <SlabIcon /> },
  ];
  const changed = sum.floors.reduce((a, f) => a + f.columns.filter((c) => c.suggested).length, 0);
  const manual = sum.floors.reduce((a, f) => a + f.columns.filter((c) => c.manual_id).length, 0);
  const sl = (site.sloof_removed?.length || 0) + (site.sloof_added || []).filter((x) => !x.auto_key).length;
  const bm = (site.beams_removed?.length || 0) + (site.beams_added || []).filter((x) => !x.auto_key).length;
  const edits = [changed ? `${changed} kolom diubah dari saran sistem` : '', manual ? `${manual} KP manual` : '', sl ? `${sl} segmen sloof diubah` : '', bm ? `${bm} balok/ring diubah atau ditambah` : ''].filter(Boolean);
  const th = 'px-2 py-2 font-semibold first:pl-4 last:pr-4';
  const td = 'px-2 py-2.5 first:pl-4 last:pr-4';
  return (
    <section className="flex flex-col gap-3" data-testid="structure-panel">
      <div className="overflow-hidden rounded-card border border-white/15 bg-[#141414] text-[#fff] shadow-sm">
        <h3 className="flex items-center justify-between gap-2 border-b border-white/15 px-4 py-2.5 text-sm font-bold uppercase tracking-wide">
          <span className="flex items-center gap-2">
            <Columns3 className="h-4 w-4 text-[#FAD000]" aria-hidden /> Struktur
          </span>
          <span className="text-xs font-medium normal-case tracking-normal text-[#a1a1aa]">(dihitung dari denah)</span>
        </h3>
        {dims.all && (
          <div className="flex items-center justify-between gap-3 p-4" data-testid="building-dims">
            <div className="min-w-0 divide-y divide-white/15">
              {[
                { k: 'P', name: 'Total Panjang', out: dims.all.p_outer, axis: dims.all.p_axis, id: 'building-p' },
                { k: 'L', name: 'Total Lebar', out: dims.all.l_outer, axis: dims.all.l_axis, id: 'building-l' },
              ].map((x) => (
                <div key={x.k} className="flex items-start gap-2.5 py-3 first:pt-0 last:pb-0">
                  <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-control bg-[#FAD000] text-sm font-bold text-[#111827]">{x.k}</span>
                  <div className="min-w-0">
                    <div className="whitespace-nowrap text-xl font-bold tabular-nums sm:text-3xl" data-testid={x.id}>
                      {fmt(x.out)} m
                    </div>
                    <div className="text-xs tabular-nums text-[#a1a1aa]">
                      {x.name} · as ke as {fmt(x.axis)} m
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <MiniPlan site={site} columns className="w-[52%] max-w-[19rem] shrink-0" />
          </div>
        )}
      </div>

      {edits.length > 0 && (
        <p className="flex items-start gap-2 rounded-control border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800" data-testid="structure-edits">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>Ubahan user di Editor DWG: {edits.join(' · ')}.</span>
        </p>
      )}

      <div role="tablist" aria-label="Struktur" className="grid grid-cols-3 gap-0.5 rounded-control border border-slate-200 bg-white p-0.5 shadow-sm" data-testid="structure-tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`${id}-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`${id}-panel`}
            onClick={() => setTab(t.id)}
            className={`min-h-[44px] rounded-[6px] px-1.5 text-xs font-semibold leading-tight sm:text-sm ${tab === t.id ? 'tab-on' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}
            data-testid={`structure-tab-${t.id}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className="flex flex-col gap-3">
      {tab === 'info' && (
        <>
      <StructPlanSection site={site} />

      <div className="grid grid-cols-1 gap-3 min-[340px]:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <div key={c.id} className={`${qtyCard} flex items-center gap-3 max-[479px]:flex-col max-[479px]:items-start max-[479px]:gap-1.5 max-[479px]:!p-3`} data-testid={`struct-card-${c.id}`}>
            {c.icon}
            <div className="min-w-0 flex-1">
              <div className={qtyCap}>{c.label}</div>
              <div className="text-xl font-bold tabular-nums text-slate-900">{c.main}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {c.sub.map((x) => (
                  <span key={x} className="rounded-full border border-slate-200 bg-slate-50 px-2 text-xs tabular-nums text-slate-600">
                    {x}
                  </span>
                ))}
              </div>
              {c.note && <div className="mt-1 text-xs text-slate-500">{c.note}</div>}
            </div>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm" data-testid="struct-floors">
        <h4 className="border-b border-slate-200 px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-slate-900">Rincian per Lantai</h4>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className={th}>Lantai</th>
                <th className={`${th} text-right`}>K1</th>
                <th className={th}>Tinggi K1</th>
                <th className={`${th} text-right`}>KP</th>
                <th className={`${th} text-right normal-case`}>BALOK (m&apos;)</th>
                <th className={`${th} text-right normal-case`}>DAK (m²)</th>
              </tr>
            </thead>
            <tbody>
              {sum.floors.map((f) => {
                const idle = !f.k1 && !f.kp && !(f.beam_len ?? f.wall_len) && !f.slab_area;
                return (
                  <tr key={f.floor} className={`border-b border-slate-100 tabular-nums last:border-0 ${idle ? 'text-slate-400' : 'text-slate-900'}`}>
                    <td className={td}>
                      <span className="flex items-center gap-2 whitespace-nowrap font-semibold">
                        <span className={`grid h-7 min-w-[1.75rem] place-items-center rounded-control px-1 text-xs font-bold ${idle ? 'bg-slate-200 text-slate-500' : 'bg-slate-900 text-slate-50'}`}>L{f.floor}</span>
                        {floorName(site, f.floor)}
                      </span>
                    </td>
                    <td className={`${td} text-right`}>{f.k1}</td>
                    <td className={td}>
                      {f.k1_heights.map((h) => `${fmt(h)} m`).join(' / ') || '-'}
                      {f.tanam_len ? (
                        <span className="flex items-center gap-1.5 text-xs text-slate-500">
                          <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />+ kolom tanam {fmt(f.tanam_len)} m&apos;
                        </span>
                      ) : null}
                    </td>
                    <td className={`${td} text-right`}>{f.kp}</td>
                    <td className={`${td} text-right`}>{fmt(f.beam_len ?? f.wall_len)}</td>
                    <td className={`${td} text-right`}>
                      {fmt(f.slab_area)}
                      {f.slab_ext ? <span className="block text-xs text-slate-500">termasuk s/d sisi luar dinding +{fmt(f.slab_ext)}</span> : null}
                      {f.void_area ? <span className="block text-xs text-amber-700">void tangga −{fmt(f.void_area)}</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <details className="border-t border-slate-200 px-4 py-2.5">
          <summary className="cursor-pointer text-xs font-semibold text-slate-700">Cara menghitung</summary>
          <p className="mt-2 text-xs text-slate-500">
            Tinggi cor kolom induk & kolom praktis = tinggi dinding + balok induk {fmt(st.beam_h * 100)} cm / ring balok {fmt(ringDims(st).h * 100)} cm + dak {fmt(st.slab_t * 100)} cm di atasnya (bila berdak). Kolom tanam K1 lantai terbawah = galian − tebal plat cakar ayam + elevasi lantai dari tanah. Dak dihitung sampai sisi luar dinding. Ruangan tanpa
            lantai di atasnya dan balkon dianggap tanpa dak; ubah di kartu ruangan. Baris RAB seperti &quot;Pondasi footplat&quot; (titik/m³), &quot;Kolom K1&quot; (m³/m&apos;), &quot;Kolom
            praktis&quot;, &quot;Sloof&quot;, &quot;Ring balok&quot; dan &quot;Plat lantai dak&quot; (m²/m³) terisi otomatis.
          </p>
        </details>
      </div>
      <CementCard site={site} sum={sum} readOnly={readOnly} onChange={onChange} />
        </>
      )}
      {tab === 'size' && (
        <div className={qtyCard}>
          <StructureSpecSection
            site={site}
            readOnly={readOnly}
            onChange={(p) => {
              if (p.structure) onChange(p.structure);
              if (p.wall_t != null && onWallT) onWallT(p.wall_t);
              if (p.wall_mat) onWallMat?.(p.wall_mat);
            }}
          />
        </div>
      )}
      {tab === 'rebar' && (
        <div className={qtyCard}>
          <RebarSection site={site} readOnly={readOnly} onChange={onChange} />
        </div>
      )}
      </div>
    </section>
  );
}
