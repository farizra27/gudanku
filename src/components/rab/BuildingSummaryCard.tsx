'use client';

/**
 * DWG Notulen 01 T1: card "Ringkasan Bangunan" (Luas Bangunan, Panjang × Lebar Kolom Luar – Kolom Luar,
 * Luas Tanah) plus pengaturan ukuran gross (termasuk dinding) dan ketebalan dinding jadi.
 */
import React, { useMemo } from 'react';
import type { RabSiteModel } from '@/types/rab';
import { buildingDims } from '@/lib/rab/rabStructure';
import { buildingSummary, fmt, wallThickness } from '@/lib/rab/rabRooms';
import { DraftNumber, Toggle } from './RabUi';

export function BuildingSummaryCard({ site, readOnly, onChange }: { site: RabSiteModel; readOnly: boolean; onChange: (next: RabSiteModel) => void }) {
  const sum = useMemo(() => buildingSummary(site), [site]);
  const dims = useMemo(() => buildingDims(site).all, [site]);
  // Ukuran gross: sisi terluar bangunan = tepi ruangan. Ukuran lama (as ke as): tambah ketebalan dinding luar.
  const p = dims ? (site.gross_dims ? dims.p_axis : dims.p_outer) : 0;
  const l = dims ? (site.gross_dims ? dims.l_axis : dims.l_outer) : 0;
  const t = wallThickness(site);
  if (!site.rooms.length) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="building-summary">
      <div className="flex items-start justify-between gap-4 rounded-card border border-slate-200 bg-slate-50/80 p-3">
        <div className="flex flex-col gap-1">
          <div>
            <div className="text-xs text-slate-500">Luas Bangunan</div>
            <div className="font-bold tabular-nums text-slate-900" data-testid="sum-luas-bangunan">
              {fmt(sum.luasBangunan)} <span className="text-xs font-normal text-slate-500">m²</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Panjang × Lebar (Kolom Luar – Kolom Luar)</div>
            <div className="font-bold tabular-nums text-slate-900" data-testid="sum-pxl">
              {dims ? `${fmt(p)} m × ${fmt(l)} m` : '-'}
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-500">Luas Tanah</div>
          <div className="font-bold tabular-nums text-slate-900" data-testid="sum-luas-tanah">
            {fmt(sum.luasTanah)} <span className="text-xs font-normal text-slate-500">m²</span>
          </div>
          <div className="text-xs text-slate-500">Bangunan + Area</div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
        <Toggle checked={!!site.gross_dims} disabled={readOnly} label="Ukuran gross" onChange={(v) => onChange({ ...site, gross_dims: v })} />
        <span>Ukuran ruangan sudah termasuk dinding (gross / out-to-out); ukuran dalam = P − 2 × tebal dinding</span>
        {site.gross_dims && (
          <label className="inline-flex items-center gap-1.5 font-semibold">
            Tebal dinding jadi
            <DraftNumber
              value={Math.round(t * 1000) / 10}
              decimals={1}
              disabled={readOnly}
              aria-label="Tebal dinding jadi (cm)"
              onCommit={(v) => onChange({ ...site, wall_t: Math.max(0, Math.min(50, v)) / 100 })}
              className="h-8 w-20 rounded-control border-[1.5px] border-slate-200 px-2 text-right text-sm tabular-nums"
            />
            cm
          </label>
        )}
      </div>
    </div>
  );
}
