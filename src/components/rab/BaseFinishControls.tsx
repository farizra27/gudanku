'use client';
/** Revisi Batch 19: opsi plester, aci, alkali & cat untuk sloof dan pondasi yang tampak di atas tanah. */
import React from 'react';
import type { RabBaseFinish, RabSiteModel } from '@/types/rab';
import { BASE_PARTS, BASE_STEPS, baseArea, baseOn, exposedBase } from '@/lib/rab/rabBaseFace';
import { normHex, PAINT_OUT_DEFAULT } from '@/lib/rab/rabPaint';
import { ColorField } from './RoomPaintSection';

const f2 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

export function BaseFinishControls({ site, readOnly, onSite }: { site: RabSiteModel; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const face = React.useMemo(() => exposedBase(site), [site]);
  const cur = site.paint_base;
  const toggle = (k: RabBaseFinish) => {
    const off = baseOn(site, k) ? [...(cur?.off || []), k] : (cur?.off || []).filter((x) => x !== k);
    onSite({ ...site, paint_base: { ...(cur?.color ? { color: cur.color } : {}), ...(off.length ? { off } : {}) } });
  };
  const chips = (title: string, list: [RabBaseFinish, string][]) => (
    <div className="flex flex-col gap-1" role="group" aria-label={title}>
      <span className="text-xs font-semibold text-slate-600">{title}</span>
      <div className="flex flex-wrap gap-1.5">
        {list.map(([k, nm]) => (
          <label key={k} className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${baseOn(site, k) ? 'border-amber-400 bg-amber-50 text-slate-900' : 'border-slate-200 bg-white text-slate-500'}`}>
            <input type="checkbox" className="h-3.5 w-3.5 accent-primary" disabled={readOnly} checked={baseOn(site, k)} onChange={() => toggle(k)} data-testid={`base-${k}`} />
            {nm}
            {k === 'SLOOF' && ` ${f2(face.sloof)} m²`}
            {k === 'PONDASI' && ` ${f2(face.pondasi)} m²`}
          </label>
        ))}
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
        <input type="checkbox" className="h-4 w-4 accent-primary" disabled={readOnly} checked={!!cur} onChange={(e) => onSite({ ...site, paint_base: e.target.checked ? {} : undefined })} data-testid="paint-base-on" />
        Finishing sloof & pondasi yang tampak dari luar
      </label>
      <span className="text-[0.6875rem] text-slate-500" data-testid="paint-base-info">
        {face.area > 0 ? `Muka di atas tanah ± ${f2(face.area)} m².${cur ? ` Dihitung di RAB: ${f2(baseArea(site, face))} m².` : ''}` : 'Saat ini tidak ada sloof atau pondasi yang keluar dari tanah di sisi luar.'}
      </span>
      {cur && (
        <>
          {chips('Bagian', BASE_PARTS)}
          {chips('Pekerjaan', BASE_STEPS)}
          {baseOn(site, 'CAT') && <ColorField label="sloof & pondasi" value={cur.color} placeholder={normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT} disabled={readOnly} onChange={(h) => onSite({ ...site, paint_base: { ...(cur.off ? { off: cur.off } : {}), ...(h ? { color: h } : {}) } })} testId="paint-base" />}
        </>
      )}
    </div>
  );
}
