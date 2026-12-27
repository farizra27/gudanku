'use client';

/**
 * Revisi 16 Des (B4): Material atap rooftop.
 * - Satu material untuk seluruh atap (default); switch "Pisah material atap" = material per bidang.
 * - Hitungan bertumpuk per bidang (biji/lembar/m²) dari Master Spesifikasi Material.
 * - Talang di sudut dalam 90°.
 * - Tampak Utara/Selatan/Timur/Barat dengan warna & pola material.
 */
import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { MasterMaterialSpec, RabRoom, RabSiteModel, RoofMatRef } from '@/types/rab';
import { useMaterialSpecs, ROOF_MATERIAL_LABEL } from '@/lib/rab/materialSpecs';
import { matRefOf, planeLabel, planeMat, planeQty, roofPlanesOf, type PlaneId } from '@/lib/rab/rabRoofMaterial';
import { addMissingValleys, innerCornersOf } from '@/lib/rab/rabRoofValley';
import { trueName } from '@/lib/rab/rabFacing';
import { buildElevation, type ElevView } from '@/lib/rab/rabRoofElevation';
import { patchRoof } from '@/lib/rab/rabRooftop';
import { roofOf } from '@/lib/rab/rabRooftopIds';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

type P = { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void };

function MatSelect({ specs, value, disabled, onPick, testid, empty }: { specs: MasterMaterialSpec[]; value?: RoofMatRef; disabled?: boolean; onPick: (r: RoofMatRef | undefined) => void; testid: string; empty: string }) {
  const known = value && specs.some((s) => s.spec_id === value.spec_id);
  return (
    <select
      className={field}
      disabled={disabled}
      value={value?.spec_id || ''}
      onChange={(e) => {
        const s = specs.find((x) => x.spec_id === e.target.value);
        onPick(s ? matRefOf(s) : undefined);
      }}
      data-testid={testid}
    >
      <option value="">{empty}</option>
      {value && !known && <option value={value.spec_id}>{value.name} (tidak ada di master)</option>}
      {specs.map((s) => (
        <option key={s.spec_id} value={s.spec_id}>
          {s.name}
          {s.roof_kind ? ` · ${ROOF_MATERIAL_LABEL[s.roof_kind]}` : ''}
        </option>
      ))}
    </select>
  );
}

export function RoofMaterialSection({ site, room: r, readOnly, onSite }: P) {
  const all = useMaterialSpecs();
  const specs = all.filter((s) => s.group === 'ATAP' && !s.is_archived);
  const roof = roofOf(site, r);
  if (!roof) return null;
  const set = (p: Parameters<typeof patchRoof>[2]) => onSite(patchRoof(site, r.id, p));
  const planes = roofPlanesOf(site, r);
  const rows = planes.map((p) => {
    const m = planeMat(roof, p.id);
    return { p, m, q: m ? planeQty(p, m, all) : null };
  });
  const corners = innerCornersOf(site, r);
  const missing = corners.filter((c) => !c.drawn);
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-white p-2" data-testid="roof-material">
      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Material atap</div>
      {!specs.length && (
        <p className="rounded-control bg-amber-50 p-2 text-xs text-amber-800">
          Belum ada spesifikasi material atap. Tambahkan di Pengaturan › Master Data › Spesifikasi Material (ukuran per biji/lembar, overlap, kemiringan minimum).
        </p>
      )}
      {!roof.split_mat && (
        <label className={lbl}>
          Material seluruh atap
          <MatSelect specs={specs} value={roof.mat} disabled={readOnly} onPick={(m) => set({ mat: m })} testid="roof-mat" empty="— belum dipilih (RAB: genteng metal per m²) —" />
        </label>
      )}
      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
        <input
          type="checkbox"
          role="switch"
          disabled={readOnly}
          checked={!!roof.split_mat}
          onChange={(e) => set({ split_mat: e.target.checked || undefined })}
          data-testid="roof-split-mat"
        />
        Pisah material atap (tiap bidang beda material)
      </label>
      <div className="overflow-x-auto">
        <table className="w-full text-xs" data-testid="roof-mat-table">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="py-1 pr-2 font-semibold">Bidang</th>
              {roof.split_mat && <th className="py-1 pr-2 font-semibold">Material</th>}
              <th className="py-1 pr-2 text-right font-semibold">Luas miring</th>
              <th className="py-1 text-right font-semibold">Kebutuhan</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, m, q }) => (
              <tr key={p.id} className="border-t border-slate-100 align-top" data-testid={`roof-plane-${p.id}`}>
                <td className="py-1 pr-2">
                  <div className="font-semibold text-slate-800">{planeLabel(p.id, site)}</div>
                  <div className="text-slate-500">
                    {fmt(p.pitch)}° · lisplang {fmt(p.eave)} m{p.approx ? ' · perkiraan' : ''}
                  </div>
                </td>
                {roof.split_mat && (
                  <td className="min-w-[140px] py-1 pr-2">
                    <MatSelect
                      specs={specs}
                      value={roof.plane_mat?.[p.id] || roof.mat}
                      disabled={readOnly}
                      onPick={(mm) => {
                        const next = { ...(roof.plane_mat || {}) } as Record<string, RoofMatRef>;
                        if (mm) next[p.id as PlaneId] = mm;
                        else delete next[p.id];
                        set({ plane_mat: Object.keys(next).length ? next : undefined });
                      }}
                      testid={`roof-plane-mat-${p.id}`}
                      empty="— pilih —"
                    />
                  </td>
                )}
                <td className="py-1 pr-2 text-right tabular-nums">{fmt(p.area)} m²</td>
                <td className="py-1 text-right tabular-nums">
                  {q ? (
                    <>
                      <div className="font-semibold text-slate-900">
                        {fmt(q.qty)} {q.unit}
                      </div>
                      <div className="text-slate-500">{q.detail}</div>
                      {q.lowPitch && (
                        <div className="mt-0.5 flex items-center justify-end gap-1 text-amber-700" data-testid="roof-low-pitch">
                          <AlertTriangle className="h-3 w-3" /> kemiringan {fmt(q.lowPitch.pitch)}° &lt; minimum {fmt(q.lowPitch.min)}°
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="text-slate-400">–</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {corners.length > 0 && (
        <div className={`flex flex-wrap items-center gap-2 rounded-control p-2 text-xs ${missing.length ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`} data-testid="roof-inner-corners">
          <span className="flex-1">
            {corners.length} sudut dalam 90° butuh talang jurai dalam.
            {missing.length ? ` ${missing.length} belum digambar (tetap dihitung di RAB ± ${fmt(missing.reduce((a, c) => a + c.len, 0))} m).` : ' Semua sudah ada garis Valley.'}
          </span>
          {missing.length > 0 && !readOnly && (
            <button type="button" className="font-semibold underline" onClick={() => onSite(addMissingValleys(site, r.id))} data-testid="roof-add-valleys">
              Gambar talang otomatis
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Tampak bangunan + atap (SVG). */
export function RoofElevationView({ site }: { site: RabSiteModel }) {
  const [view, setView] = React.useState<ElevView>('S');
  const e = React.useMemo(() => buildElevation(site, view), [site, view]);
  const W = Math.max(1, e.h1 - e.h0);
  const H = Math.max(1, e.vMax);
  const pad = 0.6;
  const vb = `${e.h0 - pad} ${-H - pad} ${W + 2 * pad} ${H + 2 * pad}`;
  const pts = (a: [number, number][]) => a.map(([x, y]) => `${x},${-y}`).join(' ');
  const sw = Math.max(W, H) / 400;
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-white p-2" data-testid="roof-elevation">
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-auto text-xs font-bold uppercase tracking-wide text-slate-500">Tampak</span>
        {(['S', 'U', 'T', 'B'] as ElevView[]).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`min-h-[28px] rounded-full px-2.5 text-xs font-semibold ${view === v ? 'bg-primary text-white' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
            data-testid={`elev-${v}`}
            aria-pressed={view === v}
          >
            {trueName(site, v)}
          </button>
        ))}
      </div>
      <svg viewBox={vb} className="h-56 w-full rounded bg-sky-50" preserveAspectRatio="xMidYMid meet" data-testid="roof-elevation-svg">
        <line x1={e.h0 - pad} x2={e.h1 + pad} y1={0} y2={0} stroke="#78716c" strokeWidth={sw * 2} />
        {e.polys.map((p, i) => (
          <polygon key={i} points={pts(p.pts)} fill={p.fill} stroke={p.stroke} strokeWidth={sw} fillOpacity={p.opacity ?? 1} data-kind={p.kind} />
        ))}
        {e.lines.map((l, i) => (
          <line key={i} x1={l.a[0]} y1={-l.a[1]} x2={l.b[0]} y2={-l.b[1]} stroke={l.c} strokeWidth={sw * l.w} />
        ))}
        {e.labels.map((t, i) => (
          <text key={i} x={t.x} y={-t.y} fontSize={sw * 11} textAnchor="middle" fill="#334155">
            {t.text}
          </text>
        ))}
      </svg>
      <p className="text-[11px] text-slate-500">Tampak {trueName(site, view)}: dilihat dari arah {trueName(site, view).toLowerCase()}. Warna & pola mengikuti material atap.</p>
    </div>
  );
}
