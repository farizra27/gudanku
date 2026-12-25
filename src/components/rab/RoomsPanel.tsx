'use client';

/**
 * RaB.Ku: halaman "Ruangan & Ukuran".
 * Urutan: Ringkasan bangunan (+ preview denah & akses Fullscreen DWG) → Struktur → Tipe pintu & jendela → Tipe unit → Ruangan (per lantai) → Dinding tambahan.
 * Setiap perubahan disimpan ke header RAB lalu volume baris ⚡ dihitung ulang.
 */
import { plintSummary } from '@/lib/rab/rabPlint';
import { BaseFinishControls } from './BaseFinishControls';
import { FACADE_LABEL, waterproofSummary, WP_LABEL, WP_TYPE_LABEL, WP_TYPE_OF, type WpKey, type WpType } from '@/lib/rab/rabWaterproof';
import { COAT_LABEL, COAT_MAX, coatsOf, type CoatKey } from '@/lib/rab/rabPaintCoats';
import React, { useMemo } from 'react';
import { BrickWall, Home, PencilLine, Plus, Ruler, Trash2, Zap } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { RabFrozen, useRabData } from '@/context/RabDataContext';
import { updateSite, rabUid } from '@/lib/rab/rabStore';
import {
  autoVolumeFor,
  emptySite,
  fmt,
  QTY_LABEL,
  QTY_UNIT,
  siteSummary,
  volumeModeOf,
  type QtyKind,
} from '@/lib/rab/rabRooms';
import { headingContextFor, isItemRow } from '@/lib/rab/rabSheet';
import { PlanView } from './PlanView';
import { StructurePanel } from './StructurePanel';
import { AutoRabPanel } from './AutoRabPanel';
import { MaterialPieceSection } from './MaterialPieceSection';
import { DxfImportSection } from './DxfImportSection';
import { AreasSection, ObjectsSection } from './ExteriorSections';
import { UnitLayoutSection } from './UnitLayoutSection';
import { BuildingSummaryCard } from './BuildingSummaryCard';
import { RoomsListSection } from './SiteFormSections';
import { BukaanPagarSection } from './BukaanPagarSection';
import type { RabFreeWall, RabHeader, RabSiteModel, RabWorkItem, WallSide } from '@/types/rab';
import { DraftNumber, DraftText, btnSecondary } from './RabUi';

const field =
  'h-10 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const iconBtn = 'grid h-9 w-9 shrink-0 place-items-center rounded-control text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30';

export function RoomsPanel({ header, rows: liveRows, readOnly, projectName, checkOpen, onCheckOpened }: { header: RabHeader; rows: RabWorkItem[]; readOnly: boolean; projectName?: string; checkOpen?: boolean; onCheckOpened?: () => void }) {
  const { activeUser } = useAppData();
  const { run } = useRabData();
  const saved: RabSiteModel = useMemo(() => header.site || emptySite(), [header.site]);
  // Ubahan langsung tampil; penyimpanan & volume RAB menyusul di belakang.
  const [ahead, setAhead] = React.useState<RabSiteModel | null>(null);
  const live = ahead ?? saved;
  const saving = React.useRef(0);
  const latest = React.useRef(saved);
  React.useEffect(() => {
    if (!saving.current) latest.current = saved;
  }, [saved, ahead]);
  // Selama Editor DWG layar penuh terbuka, halaman di baliknya tidak dihitung ulang setiap klik; disegarkan saat ditutup.
  const [full, setFull] = React.useState<'MAIN' | 'IMPORT' | null>(null);
  const onFull = (who: 'MAIN' | 'IMPORT') => (open: boolean) => React.startTransition(() => setFull((cur) => (open ? who : cur === who ? null : cur)));
  const held = React.useRef({ site: live, header: ahead ? { ...header, site: ahead } : header, rows: liveRows });
  if (!full) held.current = { site: live, header: ahead ? { ...header, site: ahead } : header, rows: liveRows };
  const { site, rows } = held.current;
  const base = () => latest.current;
  const save = (next: RabSiteModel) => {
    const seen = latest.current;
    latest.current = next;
    setAhead(next);
    saving.current++;
    void run(() => updateSite(activeUser, header.id, next, seen)).finally(() => {
      if (!--saving.current) setAhead(null);
    });
  };

  const setWall = (id: string, p: Partial<RabFreeWall>) => save({ ...base(), walls: base().walls.map((w) => (w.id === id ? { ...w, ...p } : w)) });
  const addWall = () =>
    save({ ...base(), walls: [...base().walls, { id: rabUid(), name: base().walls.length ? `Dinding ${base().walls.length + 1}` : 'Parapet', floor: null, unit_type_id: null, length: 5, height: 1, side: 'LUAR' }] });
  const addUnit = () => save({ ...base(), unit_types: [...base().unit_types, { id: rabUid(), name: `Tipe ${String.fromCharCode(65 + base().unit_types.length)}`, count: 1 }] });

  const summary = useMemo(() => siteSummary(site), [site]);
  const plint = useMemo(() => plintSummary(site), [site]);
  const wp = useMemo(() => waterproofSummary(site), [site]);
  // QA 11 Des 2026: bagian bawah jadi tab
  type TabKey = 'STRUKTUR' | 'RUANGAN' | 'BUKAAN' | 'AREA' | 'UNIT' | 'OBJEK' | 'DINDING';
  const [tab, setTab] = React.useState<TabKey>('STRUKTUR');
  const areaRooms = site.rooms.filter((r) => !!r.area).length + (site.areas || []).length;
  const TABS: { key: TabKey; label: string; n?: number }[] = [
    { key: 'STRUKTUR', label: 'Struktur' },
    { key: 'RUANGAN', label: 'Ruangan', n: site.rooms.filter((r) => !r.area).length },
    { key: 'BUKAAN', label: 'Bukaan & Pagar' },
    { key: 'AREA', label: 'Area', n: areaRooms },
    { key: 'UNIT', label: 'Tipe Unit' },
    { key: 'OBJEK', label: 'Vegetasi & Objek', n: (site.objects || []).length },
    { key: 'DINDING', label: 'Dinding Tambahan', n: site.walls.length },
  ];
  const linked = useMemo(
    () =>
      rows
        .filter(isItemRow)
        .map((it) => ({ it, auto: autoVolumeFor(it, headingContextFor(rows, it.id), site) }))
        .filter((x) => x.auto),
    [rows, site]
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-slate-500">{site.rooms.length} ruangan</span>
        <p className="text-xs text-slate-500">Volume baris ⚡ di lembar RAB dihitung dari sini. Baris yang diketik manual (✎) tidak ditimpa.</p>
      </div>

      {/* Ringkasan */}
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900">
          Ringkasan bangunan {site.unit_types.length > 0 && <span className="font-normal text-slate-500">(sudah dikali jumlah unit)</span>}
        </h3>
        <RabFrozen on={!!full}>
        <BuildingSummaryCard site={site} readOnly={readOnly} onChange={save} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {(['LANTAI', 'PLAFON', 'BATA', 'PLESTER', 'KELILING', 'PINTU', 'JENDELA'] as QtyKind[]).map((k) => (
            <div key={k} className="rounded-control border border-slate-200 px-3 py-2">
              <div className="text-xs text-slate-500">{k === 'PLESTER' ? 'Plester / acian / cat' : QTY_LABEL[k]}</div>
              <div className="font-bold tabular-nums text-slate-900">
                {fmt(summary[k])} <span className="text-xs font-normal text-slate-500">{QTY_UNIT[k]}</span>
              </div>
            </div>
          ))}
          {(() => {
            // Revisi 14 Des: plint rumus baru (lihat rabPlint.ts).
            const pl = plint;
            const parts = [pl.room > 0 ? `ruangan ${fmt(pl.room)}` : '', pl.parapet > 0 ? `parapet ${fmt(pl.parapet)}` : '', pl.stair > 0 ? `tangga ${fmt(pl.stair)}` : '', pl.manual > 0 ? `manual ${fmt(pl.manual)}` : ''].filter(Boolean);
            return (
              <div className="rounded-control border border-slate-200 px-3 py-2" data-testid="summary-plint" title="Muka dalam dinding − lebar pintu, tanpa KM/WC, + parapet Sisi Terbuka + tangga (injakan + optrede di sisi dinding) + plint manual">
                <div className="text-xs text-slate-500">Plint</div>
                <div className="font-bold tabular-nums text-slate-900">
                  {fmt(pl.total)} <span className="text-xs font-normal text-slate-500">m&apos;</span>
                </div>
                {parts.length > 1 && <div className="text-[0.6875rem] text-slate-500">{parts.join(' · ')}</div>}
              </div>
            );
          })()}
          {/* Revisi 14 Des: waterproofing 2 jenis (lihat rabWaterproof.ts). */}
          <div className="rounded-control border border-slate-200 px-3 py-2" data-testid="summary-waterproof" title="Cat waterproofing eksterior + waterproofing 2 komponen">
            <div className="text-xs text-slate-500">Waterproofing</div>
            <div className="font-bold tabular-nums text-slate-900">
              {fmt(wp.total)} <span className="text-xs font-normal text-slate-500">m²</span>
            </div>
            <div className="text-[0.6875rem] text-slate-500">
              cat eksterior {fmt(wp.cat)} · 2 komponen {fmt(wp.sika)}
            </div>
          </div>
        </div>
        <details className="rounded-control border border-slate-200 px-3 py-2" data-testid="waterproof-detail">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">Rincian waterproofing · {fmt(wp.total)} m²</summary>
          <div className="mt-2 flex flex-wrap items-end gap-3 text-xs">
            <label className="flex flex-col gap-1 font-semibold text-slate-600">
              Sisi fasad (tidak memakai cat waterproofing)
              <select
                className="h-9 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900"
                disabled={readOnly}
                value={site.wp_facade ?? 'S'}
                onChange={(e) => save({ ...site, wp_facade: e.target.value as NonNullable<typeof site.wp_facade> })}
                data-testid="wp-facade"
              >
                {Object.entries(FACADE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-semibold text-slate-600">
              Tinggi 2 komponen naik ke dinding (cm, 50–100)
              <select
                className="h-9 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900"
                disabled={readOnly}
                value={Math.round(wp.upstand * 100)}
                onChange={(e) => save({ ...site, wp_upstand_cm: Number(e.target.value) })}
                data-testid="wp-upstand"
              >
                {[50, 60, 70, 80, 90, 100].map((v) => (
                  <option key={v} value={v}>
                    {v} cm
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 pb-2 font-semibold text-slate-600" title="Mati = muka luar yang sudah punya baris Cat waterproofing eksterior tidak dihitung lagi di Pengecatan dinding">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={!!site.wp_paint_both}
                onChange={(e) => save({ ...site, wp_paint_both: e.target.checked || undefined })}
                data-testid="wp-paint-both"
              />
              Muka luar juga memakai cat dinding biasa
            </label>
          </div>
          {(['SIKA', 'CAT'] as WpType[]).map((t) => (
            <div key={t} className="mt-3">
              <div className="text-sm font-semibold text-slate-800">
                {WP_TYPE_LABEL[t]}: {fmt(t === 'CAT' ? wp.cat : wp.sika)} m²
              </div>
              <ul className="mt-1 flex flex-col gap-1 text-xs text-slate-600">
                {(Object.keys(WP_LABEL) as WpKey[])
                  .filter((k) => WP_TYPE_OF[k] === t && wp.by[k] > 0)
                  .map((k) => (
                    <li key={k}>
                      <span className="font-semibold text-slate-700">
                        {WP_LABEL[k]}: {fmt(wp.by[k])} m²
                      </span>
                      <div className="text-slate-500">{wp.parts[k].join(' · ')}</div>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          <p className="mt-2 text-[0.6875rem] text-slate-500">
            2 komponen = lantai kamar mandi, balkon, rooftop &amp; dak outdoor + keliling dinding/parapet (sudut dak {fmt(wp.corner)} m&apos;) × tinggi naik dinding. Cat eksterior = muka luar sisi Luar selain fasad − bukaan + dinding parapet (2 muka + atas). Masuk ke RAB lewat baris berisi kata &quot;waterproofing&quot; (m²).
          </p>
        </details>
        {/* Update 22 Des: jumlah lapis cat → uraian Saran RAB & kebutuhan bahan di Lihat Saran (volume m² tidak dikali). */}
        <details className="rounded-control border border-slate-200 px-3 py-2" data-testid="paint-coats">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">
            Lapisan cat · alkali {coatsOf(site, 'ALKALI')}× · dinding {coatsOf(site, 'DINDING')}× · plafon {coatsOf(site, 'PLAFON')}×
          </summary>
          <div className="mt-2 flex flex-wrap items-end gap-3 text-xs">
            {(['ALKALI', 'DINDING', 'PLAFON'] as CoatKey[]).map((k) => (
              <label key={k} className="flex flex-col gap-1 font-semibold text-slate-600">
                {COAT_LABEL[k]}
                <select
                  className="h-9 rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm text-slate-900"
                  disabled={readOnly}
                  value={coatsOf(site, k)}
                  onChange={(e) => save({ ...base(), paint_coats: { ...base().paint_coats, [k]: Number(e.target.value) } })}
                  data-testid={`coats-${k}`}
                >
                  {Array.from({ length: COAT_MAX }, (_, i) => i + 1).map((v) => (
                    <option key={v} value={v}>
                      {v} lapis
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <p className="mt-2 text-[0.6875rem] text-slate-500">
            Urutan dinding: plester → acian → pengamplasan → cat alkali → cat dinding. Warna cerah seperti putih biasanya 3–5 lapis supaya tidak belang. Jumlah lapis menambah kebutuhan cat dan upah di Lihat Saran (modal); volume m² dan harga penawaran tidak ikut dikali.
          </p>
        </details>
        {/* Revisi Batch 19: finishing parapet, sloof & pondasi yang tampak. */}
        <details className="rounded-control border border-slate-200 px-3 py-2" data-testid="extra-finish">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">Finishing parapet, sloof & pondasi</summary>
          <div className="mt-2 flex flex-col gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" className="h-4 w-4 accent-primary" disabled={readOnly} checked={!site.wp_parapet_off} onChange={(e) => save({ ...site, wp_parapet_off: e.target.checked ? undefined : true })} data-testid="wp-parapet" />
              Parapet & dinding tambahan juga dilapis cat waterproofing eksterior
            </label>
            <span className="text-[0.6875rem] text-slate-500">Keduanya selalu diplester, diaci, diamplas, lalu dicat alkali dan cat dinding di dua muka. Parapet juga di bagian atasnya.</span>
            <BaseFinishControls site={site} readOnly={readOnly} onSite={save} />
          </div>
        </details>
        <MaterialPieceSection site={site} readOnly={readOnly} onChange={save} />
        </RabFrozen>
        <PlanView site={full === 'IMPORT' ? site : live} onFullscreen={onFull('MAIN')} readOnly={readOnly} onChange={save} title={header.rab_code || 'RAB'} projectName={projectName} rabId={header.id} live={{ projectId: header.project_id, projectName: projectName || header.rab_code, rabId: header.id }} checkOpen={checkOpen} onCheckOpened={onCheckOpened} />
        <RabFrozen on={!!full}>
        <details>
          <summary className="cursor-pointer text-sm font-bold text-slate-900">Baris RAB yang dihitung dari ruangan · {linked.length}</summary>
          {linked.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              Belum ada. Baris dengan uraian seperti &quot;Pasangan bata&quot;, &quot;Plesteran&quot;, &quot;Pasang keramik lantai&quot; atau &quot;Plafon gypsum&quot; dengan satuan m² akan
              terhubung otomatis. Sebut nama ruangan atau &quot;lt.2&quot; di uraian untuk membatasi.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {linked.map(({ it, auto }) => {
                const manual = volumeModeOf(it) === 'MANUAL';
                return (
                  <li key={it.id} className="flex flex-wrap items-start gap-2 py-2">
                    {manual ? <PencilLine className="mt-0.5 h-4 w-4 text-slate-400" aria-label="manual" /> : <Zap className="mt-0.5 h-4 w-4 text-amber-500" aria-label="otomatis" />}
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-900">{it.work_name}</div>
                      <div className="text-xs text-slate-500">{auto!.explain}</div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="font-semibold text-slate-900">
                        {fmt(Number(it.volume))} {it.unit}
                      </div>
                      {manual && <div className="text-xs text-amber-700">hitungan: {fmt(auto!.value)}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </details>
        </RabFrozen>
      </section>

      {/* Import DXF (15 Des): denah terpisah per file, edit & RAB sendiri sebelum masuk canvas utama. */}
      <DxfImportSection header={header} rows={rows} onFullscreen={onFull('IMPORT')} site={full === 'MAIN' ? site : live} base={base} save={save} readOnly={readOnly} projectName={projectName} />
      <RabFrozen on={!!full}>
      <AutoRabPanel header={held.current.header} rows={rows} readOnly={readOnly} />

      {/* Revisi 11 Des: baris tab lengket tepat di bawah top bar Lembar Kerja saat digulir (seperti tab lembar). */}
      <div
        data-testid="ruangan-tabs-bar"
        className="gk-bleed gk-bleed-line sticky z-10 -mx-3 border-b border-slate-200 bg-app/95 px-3 py-2 backdrop-blur md:-mx-6 md:px-6"
        style={{ top: 'var(--gk-topbar-h, 56px)', '--gk-bleed-bg': 'rgb(var(--gk-bg) / 0.95)' } as React.CSSProperties}
      >
      <div data-testid="ruangan-tabs" className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1" role="tablist" aria-label="Bagian Ruangan & Ukuran">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-3.5 text-sm ${
              tab === t.key ? 'border-primary bg-primary-soft font-semibold text-slate-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
            {t.n !== undefined && <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{t.n}</span>}
          </button>
        ))}
      </div>
      </div>

      {tab === 'STRUKTUR' && <StructurePanel site={site} readOnly={readOnly} onChange={(st) => save({ ...base(), structure: st })} onWallT={(t) => save({ ...base(), wall_t: t })} />}

      {tab === 'RUANGAN' && <RoomsListSection site={site} readOnly={readOnly} onSave={save} />}

      {tab === 'BUKAAN' && (
        <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <BukaanPagarSection site={site} readOnly={readOnly} onSave={save} projectName={projectName} />
        </section>
      )}

      {tab === 'AREA' && (
        <>
          <RoomsListSection site={site} readOnly={readOnly} onSave={save} mode="areas" />
          {(site.areas || []).length > 0 && (
            <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
              <AreasSection site={site} readOnly={readOnly} onSave={save} />
            </section>
          )}
        </>
      )}

      {tab === 'UNIT' && (
        <>
          <UnitLayoutSection site={site} readOnly={readOnly} onSave={save} />
          {/* Tipe unit lama (pengali jumlah unit) hanya tampil untuk data lama yang sudah memakainya */}
          {site.unit_types.length > 0 && (
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Home className="h-4 w-4" /> Tipe unit <span className="font-normal text-slate-500">(opsional, untuk rumah deret)</span>
          </h3>
          {!readOnly && (
            <button type="button" className={btnSecondary} onClick={addUnit}>
              <Plus /> Tipe unit
            </button>
          )}
        </div>
        {site.unit_types.length === 0 ? (
          <p className="text-sm text-slate-500">Satu bangunan saja. Tambahkan tipe unit bila ada unit kembar, mis. Tipe 36 × 8 unit.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {site.unit_types.map((u) => (
              <div key={u.id} className="grid grid-cols-[minmax(0,1fr)_110px_44px] items-end gap-2">
                <label className={lbl}>
                  Nama tipe
                  <DraftText value={u.name} disabled={readOnly} onCommit={(v) => save({ ...base(), unit_types: base().unit_types.map((x) => (x.id === u.id ? { ...x, name: v || x.name } : x)) })} className={field} />
                </label>
                <label className={lbl}>
                  Jumlah unit
                  <DraftNumber value={u.count} disabled={readOnly} onCommit={(v) => save({ ...base(), unit_types: base().unit_types.map((x) => (x.id === u.id ? { ...x, count: Math.max(0, Math.round(v)) } : x)) })} className={`${field} text-right`} />
                </label>
                {!readOnly && (
                  <button
                    type="button"
                    aria-label={`Hapus ${u.name}`}
                    className={`${iconBtn} h-10 w-10 hover:bg-red-50 hover:text-red-700`}
                    onClick={() =>
                      save({
                        ...base(),
                        unit_types: base().unit_types.filter((x) => x.id !== u.id),
                        rooms: base().rooms.map((r) => (r.unit_type_id === u.id ? { ...r, unit_type_id: null } : r)),
                        walls: base().walls.map((w) => (w.unit_type_id === u.id ? { ...w, unit_type_id: null } : w)),
                      })
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
          )}
        </>
      )}

      {tab === 'OBJEK' && (
        <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <ObjectsSection site={site} readOnly={readOnly} onSave={save} />
        </section>
      )}

      {tab === 'DINDING' && (
      <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <BrickWall className="h-4 w-4" /> Dinding tambahan <span className="font-normal text-slate-500">(gevel, parapet, pagar)</span>
          </h3>
          {!readOnly && (
            <button type="button" className={btnSecondary} onClick={addWall}>
              <Plus /> Dinding
            </button>
          )}
        </div>
        {site.walls.length === 0 && <p className="text-sm text-slate-500">Belum ada dinding tambahan.</p>}
        {site.walls.map((w) => (
          <div key={w.id} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[minmax(0,2fr)_80px_90px_90px_minmax(0,1.2fr)_44px]">
            <label className={`${lbl} col-span-2 sm:col-span-1`}>
              Nama
              <DraftText value={w.name} disabled={readOnly} onCommit={(v) => setWall(w.id, { name: v || w.name })} className={field} />
            </label>
            <label className={lbl}>
              Lantai
              <DraftNumber value={w.floor ?? 1} disabled={readOnly} onCommit={(v) => setWall(w.id, { floor: v > 0 ? Math.round(v) : null })} className={`${field} text-right`} />
            </label>
            <label className={lbl}>
              Panjang (m)
              <DraftNumber value={w.length} decimals={2} disabled={readOnly} onCommit={(v) => setWall(w.id, { length: v })} className={`${field} text-right`} />
            </label>
            <label className={lbl}>
              Tinggi (m)
              <DraftNumber value={w.height} decimals={2} disabled={readOnly} onCommit={(v) => setWall(w.id, { height: v })} className={`${field} text-right`} />
            </label>
            <label className={lbl}>
              Muka plester
              <select className={field} disabled={readOnly} value={w.side} onChange={(e) => setWall(w.id, { side: e.target.value as WallSide })}>
                <option value="LUAR">2 muka (luar)</option>
                <option value="DEMPET_TETANGGA">1 muka</option>
              </select>
            </label>
            {!readOnly && (
              <button type="button" aria-label={`Hapus ${w.name}`} className={`${iconBtn} h-10 w-10 hover:bg-red-50 hover:text-red-700`} onClick={() => save({ ...base(), walls: base().walls.filter((x) => x.id !== w.id) })}>
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </section>
      )}
      </RabFrozen>
    </div>
  );
}
