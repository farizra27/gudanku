'use client';
/** Data Denah > Area: Kolam Renang dan aset Taman & Kolam lain, per lantai, dengan isian yang sama seperti di Editor DWG. */
import React from 'react';
import { ChevronDown, ChevronUp, Trees } from 'lucide-react';
import type { RabLand, RabSiteModel } from '@/types/rab';
import { LAND_INK, LAND_KINDS, landNames, landOf, landText, netArea } from '@/lib/rab/rabLand';
import { landPoly, landShape, polyArea } from '@/lib/rab/rabLandGeom';
import { floorName } from '@/lib/rab/rabFloors';
import { fmt } from '@/lib/rab/rabRooms';
import { LandFields, type LandPick } from './LandTools';

/** Urutan pilihan tambah & daftar: kolam dulu. */
export const LAND_ADD: { key: string; pick: LandPick; label: string }[] = [
  { key: 'RENANG', pick: { kind: 'RENANG' }, label: 'Kolam renang' },
  { key: 'INFINITY', pick: { kind: 'RENANG', mat: 'INFINITY' }, label: 'Infinity pool' },
  { key: 'IKAN', pick: { kind: 'IKAN' }, label: 'Kolam ikan' },
  { key: 'RUMPUT', pick: { kind: 'RUMPUT' }, label: 'Rumput' },
  { key: 'PAVING', pick: { kind: 'PAVING' }, label: 'Paving' },
  { key: 'PIJAK', pick: { kind: 'PAVING', mat: 'PIJAK' }, label: 'Batu pijak' },
  { key: 'POT', pick: { kind: 'POT', mat: 'BATA' }, label: 'Pot tanaman' },
  { key: 'POHON', pick: { kind: 'POHON' }, label: 'Pohon' },
];
const RANK = ['RENANG', 'IKAN', ...LAND_KINDS];
const flat = (e: RabLand) => e.kind === 'RUMPUT' || e.kind === 'PAVING';

function LandThumb({ e, name }: { e: RabLand; name: string }) {
  const P = landPoly(e);
  const [xs, ys] = [P.map((p) => p[0]), P.map((p) => p[1])];
  const [x, y, w, h] = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  const m = Math.max(w, h) * 0.07;
  return (
    <svg viewBox={`${x - m} ${y - m} ${w + 2 * m} ${h + 2 * m}`} role="img" aria-label={`Bentuk ${name}`} className="h-16 w-16 shrink-0 rounded-control border border-slate-200 bg-slate-50 p-1">
      <polygon points={P.map((p) => p.join(',')).join(' ')} fill={LAND_INK[e.kind]} fillOpacity={0.3} stroke={LAND_INK[e.kind]} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function LandAreaSection({ site, readOnly, onSave, onAdd }: { site: RabSiteModel; readOnly?: boolean; onSave: (s: RabSiteModel) => void; /** Mengembalikan id elemen baru. */ onAdd: (k: LandPick) => string }) {
  const [open, setOpen] = React.useState<string | null>(null);
  const all = landOf(site);
  const names = React.useMemo(() => landNames(site), [site]);
  const size = (e: RabLand) => (flat(e) ? netArea(site, e) : polyArea(landShape(e)));
  const floors = [...new Set(all.map((e) => e.floor))].sort((a, b) => a - b);
  const sums = ([['Kolam renang', ['RENANG']], ['Kolam ikan', ['IKAN']], ['Rumput', ['RUMPUT']], ['Paving', ['PAVING']]] as const)
    .map(([t, k]) => [t, all.filter((e) => (k as readonly string[]).includes(e.kind)).reduce((a, e) => a + size(e), 0)] as const)
    .filter(([, v]) => v > 0);
  return (
    <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm" data-testid="land-areas">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Trees className="h-4 w-4" /> Taman &amp; Kolam
        </h3>
        {!readOnly && (
          <select
            aria-label="Tambah taman atau kolam"
            value=""
            onChange={(ev) => {
              const t = LAND_ADD.find((x) => x.key === ev.target.value);
              if (t) setOpen(onAdd(t.pick));
            }}
            className="rounded-control border border-slate-200 bg-white px-3 text-sm font-semibold"
            data-testid="land-area-add"
          >
            <option value="">+ Taman / Kolam…</option>
            {LAND_ADD.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        )}
      </div>
      {!all.length && <p className="rounded-card border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Belum ada kolam atau taman. Tambahkan kolam renang, kolam ikan, rumput, paving, pot, atau pohon. Letaknya digeser di Editor DWG.</p>}
      {sums.length > 0 && <p className="text-sm tabular-nums text-slate-600" data-testid="land-area-sums">{sums.map(([t, v]) => `${t} ${fmt(v)} m²`).join(' · ')}</p>}
      {floors.map((fl) => {
        const list = all.filter((e) => e.floor === fl).sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind));
        return (
          <div key={fl} className="overflow-clip rounded-card border border-slate-200" data-testid="land-area-floor">
            <div className="flex items-baseline justify-between gap-2 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-900">
              {floorName(site, fl)} <span className="text-xs font-normal text-slate-500">{list.length} elemen</span>
            </div>
            <div className="divide-y divide-slate-200 border-t border-slate-200">
              {list.map((e) => {
                const on = open === e.id;
                const nm = names.get(e.id)!;
                return (
                  <div key={e.id} data-testid="land-area-item" data-kind={e.kind}>
                    <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : e.id)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50" data-testid="land-area-open">
                      <LandThumb e={e} name={nm} />
                      <span className="min-w-0 flex-1">
                        <b className="block truncate text-sm font-semibold text-slate-900">{nm}</b>
                        <span className="block text-xs tabular-nums text-slate-500">
                          {landText(e)}
                          {e.kind === 'POHON' ? '' : ` · ${fmt(e.w)} × ${fmt(e.l)} m`}
                        </span>
                      </span>
                      {e.kind !== 'POHON' && e.kind !== 'POT' && <span className="whitespace-nowrap text-sm font-bold tabular-nums text-slate-900">{fmt(size(e))} m²</span>}
                      {on ? <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" /> : <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />}
                    </button>
                    {on && (
                      <div className="border-t border-slate-100 bg-slate-50/60 p-3">
                        <div className="max-w-2xl">
                          <LandFields site={site} e={e} readOnly={readOnly} onSite={onSave} onSelect={setOpen} />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {all.length > 0 && <p className="text-xs text-slate-500">Luas ini tidak menambah Luas Bangunan dan Luas Tanah. Pekerjaannya masuk Saran RAB, bagian Pekerjaan Taman &amp; Kolam.</p>}
    </section>
  );
}
