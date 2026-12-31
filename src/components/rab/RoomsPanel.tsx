'use client';

/**
 * RaB.Ku: halaman "Ruangan & Ukuran".
 * Ringkasan Bangunan, lalu 4 tab: Informasi Bangunan (kuantitas, waterproofing, cat, finishing), Denah (pratinjau, import, versi, Saran RAB),
 * Struktur (denah struktur 2D & tabelnya), dan Data Denah (ruangan, bukaan, area, kolam renang, tipe unit, vegetasi, dinding tambahan).
 * Setiap perubahan disimpan ke header RAB lalu volume baris ⚡ dihitung ulang.
 */
import React, { useMemo } from 'react';
import { PaintRoller, BrickWall, ClipboardList, Columns3, Home, LayoutPanelLeft, ListTree, PencilLine, Plus, Ruler, Trash2, Zap } from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { RabFrozen, useRabData } from '@/context/RabDataContext';
import { updateSite, rabUid } from '@/lib/rab/rabStore';
import {
  autoVolumeFor,
  emptySite,
  fmt,
  volumeModeOf,
} from '@/lib/rab/rabRooms';
import { headingContextFor, isItemRow } from '@/lib/rab/rabSheet';
import { PlanView } from './PlanView';
import { StructurePanel } from './StructurePanel';
import { AutoRabPanel } from './AutoRabPanel';
import { FinishTabs } from './FinishTabs';
import { FinishingOverview } from './FinishingOverview';
import { openFinTab, type FinTab } from './finTab';
import { DxfImportSection } from './DxfImportSection';
import { PlanBackupSection } from './PlanBackupSection';
import { AreasSection, ObjectsSection } from './ExteriorSections';
import { UnitLayoutSection } from './UnitLayoutSection';
import { BuildingSummaryCard } from './BuildingSummaryCard';
import { QuantitySection } from './QuantitySection';
import { RoomsListSection } from './SiteFormSections';
import { BukaanPagarSection } from './BukaanPagarSection';
import { LandAreaSection } from './LandAreaSection';
import { PoolDataSection } from './PoolDataSection';
import { addLandBeside } from '@/lib/rab/rabLandSpot';
import { poolsOf } from '@/lib/rab/rabPoolData';
import type { RabFreeWall, RabHeader, RabSiteModel, RabWorkItem, WallSide } from '@/types/rab';
import { DraftNumber, DraftText, btnSecondary } from './RabUi';

const field =
  'h-10 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const iconBtn = 'grid h-9 w-9 shrink-0 place-items-center rounded-control text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30';

type MainTab = 'INFO' | 'DENAH' | 'STRUKTUR' | 'FINISHING' | 'DATA';
const MAIN_TABS: { key: MainTab; label: string; icon: React.ReactNode }[] = [
  { key: 'INFO', label: 'Informasi Bangunan', icon: <ClipboardList /> },
  { key: 'DENAH', label: 'Denah', icon: <LayoutPanelLeft /> },
  { key: 'STRUKTUR', label: 'Struktur', icon: <Columns3 /> },
  { key: 'FINISHING', label: 'Finishing', icon: <PaintRoller /> },
  { key: 'DATA', label: 'Data Denah', icon: <ListTree /> },
];

export function RoomsPanel({ header, rows: liveRows, readOnly, projectName, checkOpen, onCheckOpened, dwgOpen, onDwgExit }: { dwgOpen?: boolean; onDwgExit?: () => void; header: RabHeader; rows: RabWorkItem[]; readOnly: boolean; projectName?: string; checkOpen?: boolean; onCheckOpened?: () => void }) {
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

  // QA 11 Des 2026: bagian bawah jadi tab
  type TabKey = 'RUANGAN' | 'BUKAAN' | 'AREA' | 'KOLAM' | 'UNIT' | 'OBJEK' | 'DINDING';
  const [tab, setTab] = React.useState<TabKey>('RUANGAN');
  // Tanpa ruangan belum ada yang bisa dihitung: langsung ke tempat mengisi ruangan.
  const [main, setMain] = React.useState<MainTab>(live.rooms.length ? 'INFO' : 'DATA');
  /** Berubah = buka editor layar penuh dari Ringkasan Bangunan. */
  const [openSig, setOpenSig] = React.useState(0);
  const [openTab, setOpenTab] = React.useState<'finish' | undefined>();
  const openDwg = (fin?: FinTab) => {
    if (fin) openFinTab(fin);
    setOpenTab(fin ? 'finish' : undefined);
    setOpenSig((n) => n + 1);
  };
  const areaRooms = site.rooms.filter((r) => !!r.area).length + (site.areas || []).length + (site.land || []).length;
  const TABS: { key: TabKey; label: string; n?: number }[] = [
    { key: 'RUANGAN', label: 'Ruangan', n: site.rooms.filter((r) => !r.area).length },
    { key: 'BUKAAN', label: 'Bukaan & Pagar' },
    { key: 'AREA', label: 'Area', n: areaRooms },
    { key: 'KOLAM', label: 'Kolam Renang', n: poolsOf(site).length },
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

      <RabFrozen on={!!full}>
        <BuildingSummaryCard site={site} readOnly={readOnly} onChange={save} onOpenDwg={() => openDwg()} />
      </RabFrozen>

      {/* Baris tab lengket tepat di bawah top bar Lembar Kerja saat digulir (seperti tab lembar). */}
      <div
        data-testid="bangunan-tabs-bar"
        className="gk-bleed gk-bleed-line sticky z-20 -mx-3 border-b border-slate-200 bg-app/95 px-3 py-2 backdrop-blur md:-mx-6 md:px-6"
        style={{ top: 'var(--gk-topbar-h, 56px)', '--gk-bleed-bg': 'rgb(var(--gk-bg) / 0.95)' } as React.CSSProperties}
      >
        <div role="tablist" aria-label="Ruangan & Ukuran" className="grid grid-cols-5 gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm">
          {MAIN_TABS.map((t) => {
            const on = main === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setMain(t.key)}
                data-testid={`bangunan-tab-${t.key}`}
                className={`flex min-h-[44px] min-w-0 items-center justify-center gap-2 rounded-xl px-1.5 text-sm leading-tight max-sm:flex-col max-sm:gap-1 max-sm:px-0.5 max-sm:py-1.5 max-sm:text-[0.625rem] [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 ${
                  on ? 'bg-[#141414] font-semibold text-[#fff] [&>svg]:text-[#FAD000]' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {t.icon}
                <span className="text-center">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {main === 'INFO' && (
        <RabFrozen on={!!full}>
          <QuantitySection site={site} />
          <FinishTabs site={site} readOnly={readOnly} save={save} />
        </RabFrozen>
      )}

      {main === 'FINISHING' && (
        <RabFrozen on={!!full}>
          <FinishingOverview site={site} readOnly={readOnly} onSave={save} onOpen={openDwg} />
        </RabFrozen>
      )}

      {/* Selalu terpasang: editor layar penuh juga dibuka dari Ringkasan Bangunan, halaman DWG Editor, dan Live. */}
      <section className={main === 'DENAH' ? 'flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm' : 'contents'}>
        <PlanView cardHidden={main !== 'DENAH'} openSignal={openSig} openTab={openTab} site={full === 'IMPORT' ? site : live} onFullscreen={onFull('MAIN')} readOnly={readOnly} onChange={save} title={header.rab_code || 'RAB'} projectName={projectName} rabId={header.id} live={{ projectId: header.project_id, projectName: projectName || header.rab_code, rabId: header.id }} checkOpen={checkOpen} onCheckOpened={onCheckOpened} startOpen={dwgOpen} onExit={onDwgExit} />
        {main === 'DENAH' && <RabFrozen on={!!full}>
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
        </RabFrozen>}
      </section>

      {main === 'DENAH' && (
        <>
      {/* Import DXF (15 Des): denah terpisah per file, edit & RAB sendiri sebelum masuk canvas utama. */}
      <DxfImportSection header={header} rows={rows} onFullscreen={onFull('IMPORT')} site={full === 'MAIN' ? site : live} base={base} save={save} readOnly={readOnly} projectName={projectName} />
      <PlanBackupSection rabId={header.id} site={full === 'MAIN' ? site : live} base={base} save={save} readOnly={readOnly} />
      <RabFrozen on={!!full}>
        <AutoRabPanel header={held.current.header} rows={rows} readOnly={readOnly} />
      </RabFrozen>
        </>
      )}

      <RabFrozen on={!!full}>
      {main === 'DATA' && (
      <div data-testid="ruangan-tabs" className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1" role="tablist" aria-label="Bagian Ruangan & Ukuran">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-3.5 text-sm ${
              tab === t.key ? 'border-[#141414] bg-[#141414] font-semibold text-[#fff] dark:border-white/30' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab === t.key && <span className="h-2 w-2 rounded-full bg-primary" aria-hidden />}
            {t.label}
            {t.n !== undefined && <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{t.n}</span>}
          </button>
        ))}
      </div>
      )}

      {main === 'STRUKTUR' && <StructurePanel site={site} readOnly={readOnly} onChange={(st) => save({ ...base(), structure: st })} onWallT={(t) => save({ ...base(), wall_t: t })} onWallMat={(m) => save({ ...base(), wall_mat: m })} />}

      {main === 'DATA' && tab === 'RUANGAN' && <RoomsListSection site={site} readOnly={readOnly} onSave={save} />}

      {main === 'DATA' && tab === 'BUKAAN' && (
        <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <BukaanPagarSection rabId={header.id} site={site} readOnly={readOnly} onSave={save} projectName={projectName} />
        </section>
      )}

      {main === 'DATA' && tab === 'AREA' && (
        <>
          <RoomsListSection site={site} readOnly={readOnly} onSave={save} mode="areas" />
          {(site.areas || []).length > 0 && (
            <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
              <AreasSection site={site} readOnly={readOnly} onSave={save} />
            </section>
          )}
          <LandAreaSection site={site} readOnly={readOnly} onSave={save} onAdd={(k) => { const n = addLandBeside(base(), k, rabUid()); save(n.site); return n.id; }} />
        </>
      )}

      {main === 'DATA' && tab === 'KOLAM' && <PoolDataSection site={site} readOnly={readOnly} onSave={save} onAdd={() => save(addLandBeside(base(), { kind: 'RENANG' }, rabUid()).site)} />}

      {main === 'DATA' && tab === 'UNIT' && (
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

      {main === 'DATA' && tab === 'OBJEK' && (
        <section className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-sm">
          <ObjectsSection site={site} readOnly={readOnly} onSave={save} />
        </section>
      )}

      {main === 'DATA' && tab === 'DINDING' && (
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
