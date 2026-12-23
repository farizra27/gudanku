'use client';

/** Update 22 Des: isi tombol "Kebutuhan Material" di Saran RAB lengkap. */
import React, { useMemo } from 'react';
import type { DraftSection } from '@/lib/rab/autoRab';
import { materialNeeds, wallNeed } from '@/lib/rab/rabMaterialNeeds';
import { WALL_MAT, WALL_MATS, type WallMat } from '@/lib/rab/rabWallMat';
import { fmt } from '@/lib/rab/rabRooms';
import type { RabSiteModel } from '@/types/rab';

const th = 'px-2 py-1.5 font-semibold';
const td = 'px-2 py-1.5';

export function MaterialNeedsPanel({ site, sections, readOnly, onMat }: { site: RabSiteModel; sections: DraftSection[]; readOnly: boolean; onMat: (m: WallMat) => void }) {
  const wallRow = sections.flatMap((s) => s.rows).find((r) => WALL_MATS.some((k) => WALL_MAT[k].row === r.name));
  const need = useMemo(() => wallNeed(site, wallRow?.volume, sections), [site, wallRow?.volume, sections]);
  const { list, skipped } = useMemo(() => materialNeeds(sections, need.mat, site), [sections, need.mat, site]);
  const M = WALL_MAT[need.mat];
  return (
    <div className="flex flex-col gap-4 rounded-card border border-slate-200 p-3" data-testid="material-needs">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
          Bahan dinding
          <select
            className="h-11 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
            disabled={readOnly}
            value={need.mat}
            onChange={(e) => onMat(e.target.value as WallMat)}
            data-testid="wall-mat"
          >
            {WALL_MATS.map((k) => (
              <option key={k} value={k}>
                {WALL_MAT[k].label} · {WALL_MAT[k].size}
              </option>
            ))}
          </select>
        </label>
        <div className="text-right max-sm:text-left" data-testid="wall-total">
          <div className="text-lg font-bold tabular-nums text-slate-900">± {fmt(need.pcs)} buah</div>
          <div className="text-xs text-slate-500">
            {fmt(need.m2)} m² dinding × {fmt(M.perM2)} buah/m²{need.mat === 'HEBEL' ? ` · ± ${fmt(need.m3)} m³` : ''} · {M.note}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className={th}>Ruangan</th>
              <th className={`${th} text-right`}>Luas dinding</th>
              <th className={`${th} text-right`}>{M.label}</th>
            </tr>
          </thead>
          <tbody>
            {need.rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100" data-testid="wall-need-row">
                <td className={td}>
                  {r.name}
                  {r.floor !== 99 && <span className="ml-1 text-xs text-slate-500">lt. {r.floor}</span>}
                </td>
                <td className={`${td} whitespace-nowrap text-right tabular-nums`}>{fmt(r.m2)} m²</td>
                <td className={`${td} whitespace-nowrap text-right font-semibold tabular-nums`}>{fmt(r.pcs)} buah</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-xs text-slate-500">
          Total untuk satu bangunan. Dinding yang dipakai berdua dihitung sekali, lalu dibagi rata ke ruangan yang memakainya.{' '}
          {site.deduct_openings ? 'Pintu dan jendela sudah dipotong.' : 'Pintu dan jendela belum dipotong; nyalakan "Kurangi luas bukaan" di Bukaan & Pagar bila ingin dipotong.'}
        </p>
      </div>

      <div className="overflow-x-auto">
        <h4 className="mb-1 text-sm font-bold text-slate-900">Semua bahan dari Saran RAB</h4>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className={th}>Bahan</th>
              <th className={`${th} text-right`}>Jumlah</th>
            </tr>
          </thead>
          <tbody>
            {list.map((m) => (
              <tr key={`${m.name}|${m.unit}`} className="border-t border-slate-100" data-testid="material-row">
                <td className={td}>
                  {m.name}
                  <div className="text-xs text-slate-500">{m.from.join(' · ')}</div>
                </td>
                <td className={`${td} whitespace-nowrap text-right align-top font-semibold tabular-nums`}>
                  {fmt(m.qty)} {m.unit === 'bh' ? 'buah' : m.unit === 'lbr' ? 'lembar' : m.unit === 'btg' ? 'batang' : m.unit === 'm3' ? 'm³' : m.unit === 'm2' ? 'm²' : m.unit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-xs text-slate-500">Perkiraan dari koefisien Lihat Saran, mengikuti bagian yang dipilih di atas. Rincian besi per diameter dan jumlah batang ada di tab Struktur › Besi Tulangan. Volume dan harga RAB tidak berubah.</p>
        {skipped.length > 0 && (
          <details className="mt-1 text-xs text-slate-500">
            <summary className="cursor-pointer font-semibold">{skipped.length} pekerjaan belum punya hitungan bahan</summary>
            <p className="mt-1">{skipped.join(' · ')}</p>
          </details>
        )}
      </div>
    </div>
  );
}
