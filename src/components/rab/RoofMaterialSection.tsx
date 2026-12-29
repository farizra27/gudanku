'use client';

/**
 * Revisi 16 Des (B4): Material atap rooftop.
 * - Satu material untuk seluruh atap (default); switch "Pisah material atap" = material per bidang.
 * - Hitungan bertumpuk per bidang (biji/lembar/m²) dari Master Spesifikasi Material.
 * - Talang di sudut dalam 90°.
 * - Tampak Utara/Selatan/Timur/Barat dengan warna & pola material.
 */
import React from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import type { MasterMaterialSpec, RabRoom, RabSiteModel, RoofMatRef, RoofTileProfile } from '@/types/rab';
import { newSpec, useMaterialSpecs, ROOF_MATERIAL_LABEL } from '@/lib/rab/materialSpecs';
import { canProfile, ROOF_TILES, TILE_COLORS, TILE_PROFILE_LABEL, type RoofTile } from '@/lib/rab/rabRoofTiles';
import { roofColorOf } from '@/lib/rab/rabRoofElevation';
import { db } from '@/lib/dexieDb';
import { ColorField } from './RoomPaintSection';
import { RoofTileIcon } from './RoofTileIcon';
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
      <RoofTileSection site={site} room={r} readOnly={readOnly} onSite={onSite} specs={specs} />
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

/** Genteng keramik & premium: kartu pilihan, lalu bentuk, warna & permukaannya. Bila material dipisah, berlaku untuk bidang yang dipilih. */
function RoofTileSection({ site, room: r, readOnly, onSite, specs }: P & { specs: MasterMaterialSpec[] }) {
  const [at, setAt] = React.useState<PlaneId | 'ALL'>('ALL');
  /** Spesifikasi yang baru ditambahkan tetapi belum terbaca kembali dari master (klik berturut-turut tidak membuat dobel). */
  const made = React.useRef(new Map<string, MasterMaterialSpec>());
  const roof = roofOf(site, r)!;
  const planes = roofPlanesOf(site, r);
  const target = roof.split_mat && planes.some((p) => p.id === at) ? (at as PlaneId) : 'ALL';
  const cur = target === 'ALL' ? roof.mat : planeMat(roof, target);
  /** `each` mengubah material yang sedang dipakai; untuk semua bidang, material tiap bidang tetap dan hanya tampilannya yang ikut. */
  const apply = (each: (m: RoofMatRef | undefined) => RoofMatRef | undefined) => {
    const next: Record<string, RoofMatRef> = {};
    for (const p of planes) {
      const old = roof.plane_mat?.[p.id];
      const m = target === p.id ? each(old ?? roof.mat) : target === 'ALL' && old ? each(old) : old;
      if (m) next[p.id] = m;
    }
    onSite(patchRoof(site, r.id, { ...(target === 'ALL' ? { mat: each(roof.mat) } : {}), ...(roof.split_mat ? { plane_mat: Object.keys(next).length ? next : undefined } : {}) }));
  };
  const pick = (t: RoofTile) => {
    let spec = specs.find((s) => s.name.trim().toLowerCase() === t.name.toLowerCase()) ?? made.current.get(t.id);
    if (!spec) {
      // Belum ada di Master Spesifikasi Material: ditambahkan supaya hitungan bijinya memakai ukuran genteng ini.
      spec = newSpec({ name: t.name, group: 'ATAP', calc: 'BIJI', roof_kind: t.kind, v: t.v });
      made.current.set(t.id, spec);
      void db.master_material_specs.put(spec);
    }
    const ref = matRefOf(spec);
    apply(() => ref);
  };
  const look = (p: Partial<RoofMatRef>) => apply((m) => (m ? { ...m, ...('profile' in p && !canProfile(m) ? {} : p) } : m));
  const color = roofColorOf(cur).fill;
  return (
    <div className="flex flex-col gap-2 rounded-control bg-slate-50 p-2" data-testid="roof-tiles">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-xs font-bold text-slate-700">Genteng keramik &amp; premium</span>
        {roof.split_mat && (
          <select className={`${field} !w-auto`} value={target} onChange={(e) => setAt(e.target.value as PlaneId | 'ALL')} aria-label="Berlaku untuk bidang" data-testid="roof-tile-target">
            <option value="ALL">Semua bidang</option>
            {planes.map((p) => (
              <option key={p.id} value={p.id}>
                {planeLabel(p.id, site)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1.5">
        {ROOF_TILES.map((t) => {
          const on = cur?.name.toLowerCase() === t.name.toLowerCase();
          return (
            <button
              key={t.id}
              type="button"
              disabled={readOnly}
              onClick={() => pick(t)}
              aria-pressed={on}
              className={`relative flex flex-col gap-1 rounded-control border-[1.5px] bg-white p-1.5 text-left disabled:opacity-60 ${on ? 'border-primary ring-2 ring-primary/25' : 'border-slate-200 hover:border-slate-300'}`}
              data-testid={`roof-tile-${t.id}`}
            >
              <RoofTileIcon profile={(on && cur?.profile) || t.profile} color={on ? color : t.color} className="h-14 w-full rounded" />
              <span className="text-[0.6875rem] font-bold leading-tight text-slate-800">{t.short}</span>
              <span className="text-[0.6875rem] leading-tight text-slate-500">
                {t.note} · {fmt(1e4 / ((t.v.p_cm - t.v.overlap_p_cm) * (t.v.l_cm - t.v.overlap_l_cm)))}/m²
              </span>
              {on && <Check className="absolute right-1 top-1 h-4 w-4 rounded-full bg-primary p-0.5 text-primary-fg" />}
            </button>
          );
        })}
      </div>
      {cur && (
        <>
          {canProfile(cur) && (
            <div className="grid grid-cols-2 gap-2">
              <label className={lbl}>
                Bentuk genteng
                <select className={field} disabled={readOnly} value={cur.profile || ''} onChange={(e) => look({ profile: (e.target.value || undefined) as RoofTileProfile | undefined })} data-testid="roof-tile-profile">
                  <option value="">Bawaan (tekstur)</option>
                  {(Object.keys(TILE_PROFILE_LABEL) as RoofTileProfile[]).map((k) => (
                    <option key={k} value={k}>
                      {TILE_PROFILE_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
              {cur.profile && (
                <label className={lbl}>
                  Permukaan
                  <select className={field} disabled={readOnly} value={cur.matt ? 'D' : 'G'} onChange={(e) => look({ matt: e.target.value === 'D' || undefined })} data-testid="roof-tile-matt">
                    <option value="G">Glasir mengilap</option>
                    <option value="D">Doff</option>
                  </select>
                </label>
              )}
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Warna atap</span>
            <div className="flex flex-wrap gap-1.5">
              {TILE_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  disabled={readOnly}
                  title={c.name}
                  aria-label={c.name}
                  aria-pressed={color === c.hex}
                  onClick={() => look({ color: c.hex })}
                  className={`h-8 w-8 rounded-full border-2 ${color === c.hex ? 'border-primary ring-2 ring-primary/40' : 'border-white shadow ring-1 ring-slate-200'}`}
                  style={{ background: c.hex }}
                  data-testid={`roof-color-${c.hex.slice(1)}`}
                />
              ))}
            </div>
            <ColorField label="Warna sendiri" placeholder={color} value={cur.color} onChange={(c) => look({ color: c })} disabled={readOnly} testId="roof-color" />
          </div>
        </>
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
