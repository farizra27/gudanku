'use client';

/**
 * DWG Notulen 01 T1: card "Ringkasan Bangunan" (Luas Bangunan, Panjang × Lebar Kolom Luar – Kolom Luar,
 * Luas Tanah) plus pengaturan ukuran gross (termasuk dinding) dan ketebalan dinding jadi.
 */
import React, { useMemo } from 'react';
import type { RabSiteModel } from '@/types/rab';
import { buildingDims } from '@/lib/rab/rabStructure';
import { buildingSummary, fmt } from '@/lib/rab/rabRooms';
import { Toggle } from './RabUi';

export function BuildingSummaryCard({ site, readOnly, onChange }: { site: RabSiteModel; readOnly: boolean; onChange: (next: RabSiteModel) => void }) {
  const sum = useMemo(() => buildingSummary(site), [site]);
  const dims = useMemo(() => buildingDims(site).all, [site]);
  // Ukuran gross: sisi terluar bangunan = tepi ruangan. Ukuran lama (as ke as): tambah ketebalan dinding luar.
  const p = dims ? (site.gross_dims ? dims.p_axis : dims.p_outer) : 0;
  const l = dims ? (site.gross_dims ? dims.l_axis : dims.l_outer) : 0;
  if (!site.rooms.length) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="building-summary">
      {/* QA 11 Des 2026: 3 kartu terpisah */}
      <div className={`grid grid-cols-1 gap-2 ${sum.dakRooftop > 0 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
        <div className="rounded-card border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">Luas Bangunan</div>
          <div className="text-lg font-bold tabular-nums text-slate-900" data-testid="sum-luas-bangunan">
            {fmt(sum.luasBangunan)} <span className="text-xs font-normal text-slate-500">m²</span>
          </div>
        </div>
        <div className="rounded-card border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">Panjang × Lebar (Kolom Luar – Kolom Luar)</div>
          <div className="text-lg font-bold tabular-nums text-slate-900" data-testid="sum-pxl">
            {dims ? `${fmt(p)} m × ${fmt(l)} m` : '-'}
          </div>
        </div>
        <div className="rounded-card border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">Luas Tanah</div>
          <div className="text-lg font-bold tabular-nums text-slate-900" data-testid="sum-luas-tanah">
            {fmt(sum.luasTanah)} <span className="text-xs font-normal text-slate-500">m²</span>
          </div>
          <div className="text-xs text-slate-500">Bangunan + Area</div>
        </div>
        {sum.dakRooftop > 0 && (
          <div className="rounded-card border border-slate-200 bg-white p-3">
            <div className="text-xs text-slate-500">Dak Rooftop</div>
            <div className="text-lg font-bold tabular-nums text-slate-900" data-testid="sum-dak-rooftop">
              {fmt(sum.dakRooftop)} <span className="text-xs font-normal text-slate-500">m²</span>
            </div>
            <div className="text-xs text-slate-500">Dikurangi void, bukan pasangan lantai</div>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
        <Toggle checked={!!site.gross_dims} disabled={readOnly} label="Ukuran gross" onChange={(v) => onChange({ ...site, gross_dims: v })} />
        <span>Ukuran ruangan sudah termasuk dinding (gross / out-to-out); ukuran dalam = P − 2 × tebal dinding</span>
      </div>
    </div>
  );
}
