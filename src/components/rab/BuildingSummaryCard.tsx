'use client';

/** Ringkasan Bangunan: Luas Bangunan + denah kecil (P × L sudut luar), Luas Tanah, Dak Rooftop, dan saklar ukuran gross. */
import React, { useMemo } from 'react';
import type { RabSiteModel } from '@/types/rab';
import { buildingSummary, fmt } from '@/lib/rab/rabRooms';
import { isGrossDims } from '@/lib/rab/rabWallDefaults';
import { Maximize2 } from 'lucide-react';
import { MiniPlan } from './MiniPlan';

export const GROSS_NOTE = 'Ukuran ruangan sudah termasuk dinding (gross / out-to-out); ukuran dalam = P − 2 × tebal dinding';
const cap = 'text-xs font-semibold uppercase tracking-wide text-[#a1a1aa]';

/** Saklar ringkas; tidak lebih tinggi dari judul di sebelahnya, area sentuhnya tetap 44 px. */
function GrossSwitch({ on, readOnly, onChange }: { on: boolean; readOnly: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={GROSS_NOTE}
      title={GROSS_NOTE}
      disabled={readOnly}
      onClick={() => onChange(!on)}
      className="relative inline-flex h-5 shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 before:absolute before:-inset-y-3 before:inset-x-0 disabled:opacity-60"
      data-testid="gross-switch"
    >
      Gross · out-to-out
      <span className={`relative h-4 w-8 rounded-full text-[0.5rem] font-bold leading-4 ${on ? 'bg-primary text-primary-fg' : 'bg-slate-300 text-slate-700'}`} aria-hidden>
        <span className={`absolute ${on ? 'left-1' : 'right-1'}`}>{on ? 'ON' : 'OFF'}</span>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-[#fff] shadow-sm ${on ? 'right-0.5' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

export function BuildingSummaryCard({ site, readOnly, onChange, onOpenDwg }: { site: RabSiteModel; readOnly: boolean; onChange: (next: RabSiteModel) => void; onOpenDwg?: () => void }) {
  const sum = useMemo(() => buildingSummary(site), [site]);
  if (!site.rooms.length) return null;
  return (
    <section className="flex flex-col gap-2" data-testid="building-summary">
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 text-base font-bold text-slate-900">
          Ringkasan Bangunan {site.unit_types.length > 0 && <span className="text-xs font-medium text-slate-500">(dikali jumlah unit)</span>}
        </h3>
        <GrossSwitch on={isGrossDims(site)} readOnly={readOnly} onChange={(v) => onChange({ ...site, gross_dims: v })} />
      </div>
      <div className="overflow-hidden rounded-card border border-white/15 bg-[#141414] text-[#fff] shadow-sm">
        <div className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <div className={cap}>Luas Bangunan</div>
            <div className="mt-1 whitespace-nowrap text-2xl font-bold tabular-nums sm:text-4xl" data-testid="sum-luas-bangunan">
              {fmt(sum.luasBangunan)} <span className="text-sm font-medium text-[#a1a1aa] sm:text-xl">m²</span>
            </div>
          </div>
          <MiniPlan site={site} className="w-[52%] max-w-[19rem] shrink-0" />
        </div>
        <div className={`grid border-t border-white/15 ${sum.dakRooftop > 0 ? 'grid-cols-2 divide-x divide-white/15' : ''}`}>
          <div className="px-4 py-3">
            <div className={cap}>Luas Tanah</div>
            <div className="text-lg font-bold tabular-nums" data-testid="sum-luas-tanah">
              {fmt(sum.luasTanah)} m²
            </div>
            <div className="text-xs text-[#a1a1aa]">Lantai 1 (ruangan + Area)</div>
          </div>
          {sum.dakRooftop > 0 && (
            <div className="px-4 py-3">
              <div className={cap}>Dak Rooftop</div>
              <div className="text-lg font-bold tabular-nums" data-testid="sum-dak-rooftop">
                {fmt(sum.dakRooftop)} m²
              </div>
              <div className="text-xs text-[#a1a1aa]">Dikurangi void, bukan pasangan lantai</div>
            </div>
          )}
        </div>
        {onOpenDwg && (
          <div className="border-t border-white/15 p-3">
            <button
              type="button"
              onClick={onOpenDwg}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-control bg-[#FAD000] px-4 text-sm font-bold text-[#141414] hover:bg-[#ffdc26] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fff]"
              data-testid="summary-open-dwg"
            >
              <Maximize2 className="h-4 w-4" aria-hidden /> Buka Editor DWG Fullscreen
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
