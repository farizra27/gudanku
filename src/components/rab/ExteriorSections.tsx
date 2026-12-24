'use client';

/**
 * DWG Notulen 01 T4b: sub-tab Area, Dinding Tambahan (pagar) dan Vegetasi/Kendaraan di Tab "Ruangan dan Area".
 * Dipakai di sidebar Editor DWG dan halaman Ruangan & Ukuran (disinkronkan di luar mode fullscreen).
 */
import { copyObject } from '@/lib/rab/rabClipboard';
import React from 'react';
import { ArrowLeftRight, BrickWall, Car, ChevronDown, ChevronUp, Copy, PencilLine, Plus, Trees, Trash2 } from 'lucide-react';
import { CardActionRow, CardMenu, useCardActionsBelow, type CardAction } from './CardActions';
import { mapKolomOff } from '@/lib/rab/rabAreaCol';
import type { GarageRoof, RabArea, RabAreaKind, RabAreaOpts, RabFreeWall, RabObject, RabObjectKind, RabRoomArea, RabSiteModel } from '@/types/rab';
import { rabUid } from '@/lib/rab/rabStore';
import { drawFloor, floorsOf, layoutSite } from '@/lib/rab/rabPlan';
import { floorBases } from '@/lib/rab/rabElevation';
import { fenceElev } from '@/lib/rab/rabFence';
import {
  AREA_KIND_LABEL,
  GARAGE_ROOF_LABEL,
  OBJECT_LABEL,
  VEGETATION_KINDS,
  VEHICLE_KINDS,
  WALL_KIND_LABEL,
  areaSize,
  defaultSpot,
  groundAreaTotal,
} from '@/lib/rab/rabExterior';
import { fmt, SIDE_NAMES } from '@/lib/rab/rabRooms';
import { areaOpts } from '@/lib/rab/rabAreaStruct';
import { balkonArea, balkonPoly, defaultOuter, isAttachedBalkon } from '@/lib/rab/rabBalkon';
import { floorKey } from '@/lib/rab/rabPlan';
import { DraftNumber, DraftText } from './RabUi';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const card = 'flex flex-col gap-2 rounded-card border border-slate-200 bg-slate-50/60 p-3';
const iconBtn = 'grid h-8 w-8 shrink-0 place-items-center rounded-control text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-30';

function spot(site: RabSiteModel, floor: number, k: number) {
  const b = site.rooms.length ? drawFloor({ ...site, areas: [], objects: [], walls: site.walls.map((w) => ({ ...w, kind: undefined })) }, floor).bounds : null;
  return defaultSpot(b, k);
}

type Props = { site: RabSiteModel; readOnly: boolean; onSave: (next: RabSiteModel) => void; floor?: number };

/**
 * Notulen 02 (D): sub-tab Area dibuat seperti sub-tab Ruangan: daftar per lantai yang bisa digulung, kartu ringkas
 * dengan menu (Edit, Hapus), dan form Edit Area. Pengaturan Struktur Area dipertahankan; dinding, kolom, sloof, dak dsb.
 * bawaannya mati (tidak digambar) dan baru terlihat di denah bila dinyalakan. Input X/Y dihapus (geser area di kanvas).
 */
export function AreasSection({ site, readOnly, onSave, floor, compact = false, focusId }: Props & { compact?: boolean; focusId?: string | null }) {
  const areas = site.areas || [];
  const fl = floor ?? floorsOf(site)[0] ?? 1;
  const below = useCardActionsBelow();
  const [openIds, setOpenIds] = React.useState<Set<string>>(() => new Set());
  const [openFloors, setOpenFloors] = React.useState<Set<number>>(() => new Set([fl]));
  const floorOpen = (f: number) => !compact || openFloors.has(f);
  const toggleFloor = (f: number) =>
    setOpenFloors((x) => {
      const n = new Set(x);
      if (n.has(f)) n.delete(f);
      else n.add(f);
      return n;
    });
  React.useEffect(() => {
    if (!focusId) return;
    const a = areas.find((x) => x.id === focusId);
    if (!a) return;
    setOpenFloors((x) => new Set(x).add(a.floor ?? 1));
    if (!readOnly) setOpenIds(new Set([focusId]));
    setTimeout(() => document.querySelector(`[data-area-id="${focusId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId]);
  const set = (id: string, p: Partial<RabArea>) => onSave({ ...site, areas: areas.map((a) => (a.id === id ? { ...a, ...p } : a)) });
  const remove = (id: string) => onSave({ ...site, areas: areas.filter((x) => x.id !== id) });
  const close = (id: string) =>
    setOpenIds((x) => {
      const n = new Set(x);
      n.delete(id);
      return n;
    });
  const add = (kind: RabAreaKind) => {
    const sp = spot(site, fl, areas.length);
    const size = kind === 'GARASI' ? { w: 3, h: 5.5 } : kind === 'TOPIAN' ? { w: 3, h: 1.2 } : { w: 4, h: 3 };
    const id = rabUid();
    const f = kind === 'PARKIR' || kind === 'TAMAN' || kind === 'GARASI' || kind === 'LAINNYA' ? 1 : fl;
    onSave({
      ...site,
      areas: [...areas, { id, name: `${AREA_KIND_LABEL[kind]} ${areas.filter((a) => a.kind === kind).length + 1}`, kind, floor: f, ...sp, ...size }],
    });
    setOpenIds(new Set([id]));
    setOpenFloors((x) => new Set(x).add(f));
  };
  const groups = React.useMemo(() => {
    const m = new Map<number, RabArea[]>();
    areas.forEach((a) => m.set(a.floor ?? 1, [...(m.get(a.floor ?? 1) || []), a]));
    return [...m.entries()].sort((x, y) => x[0] - y[0]);
  }, [areas]);
  const sizeOf = (a: RabArea) => (isAttachedBalkon(a) ? balkonArea(site, a) : areaSize(a));

  const collapsed = (a: RabArea) => {
    const actions: CardAction[] = [
      { label: 'Edit', icon: <PencilLine />, aria: `Edit ${a.name}`, onClick: () => setOpenIds((x) => new Set(x).add(a.id)) },
      { label: 'Hapus', icon: <Trash2 />, aria: `Hapus ${a.name}`, danger: true, onClick: () => remove(a.id) },
    ];
    return (
      <div key={a.id} className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white px-3 py-2 shadow-sm" data-testid="area-collapsed" data-area-id={a.id}>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-slate-900">{a.name}</div>
            <div className="text-xs text-slate-500">
              {AREA_KIND_LABEL[a.kind]} · Lantai {a.floor ?? 1}
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold tabular-nums text-slate-900">{fmt(sizeOf(a))} m²</div>
            <div className="text-xs tabular-nums text-slate-500">
              {fmt(a.w)} × {fmt(a.h)} m
            </div>
          </div>
          {!readOnly && !below && <CardMenu actions={actions} title={a.name} />}
        </div>
        {!readOnly && below && <CardActionRow actions={actions} />}
      </div>
    );
  };

  const opened = (a: RabArea) => (
    <div key={a.id} className="flex flex-col gap-3 rounded-card border-2 border-primary/60 bg-slate-50/60 p-3" data-testid="area-card" data-area-id={a.id}>
      <div className="flex items-center gap-2">
        <DraftText value={a.name} disabled={readOnly} aria-label="Nama area" onCommit={(v) => set(a.id, { name: v || a.name })} className={`${field} flex-1`} />
        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
          {AREA_KIND_LABEL[a.kind]} · {fmt(sizeOf(a))} m²
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={lbl}>
          Jenis area
          <select aria-label="Jenis area" disabled={readOnly} value={a.kind} onChange={(e) => set(a.id, { kind: e.target.value as RabAreaKind })} className={field}>
            {(Object.keys(AREA_KIND_LABEL) as RabAreaKind[]).map((k) => (
              <option key={k} value={k}>
                {AREA_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className={lbl}>
          Lantai
          <DraftNumber value={a.floor ?? 1} disabled={readOnly} onCommit={(v) => set(a.id, { floor: v > 0 ? Math.round(v) : null })} className={`${field} text-right`} />
        </label>
      </div>
      {!isAttachedBalkon(a) && (
        <div className="flex items-end gap-2">
          <label className={`${lbl} flex-1`}>
            P (m)
            <DraftNumber value={a.w} decimals={2} disabled={readOnly} aria-label="Panjang area" onCommit={(v) => set(a.id, { w: v })} className={`${field} text-right`} />
          </label>
          {!readOnly && (
            <button type="button" aria-label="Tukar P dan L" title="Tukar P dan L" className="mb-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-control border border-slate-200 bg-white text-slate-600 hover:bg-slate-100" onClick={() => set(a.id, { w: a.h, h: a.w, ...(a.pts ? { pts: a.pts.map((q) => ({ x: q.y, y: q.x })) } : {}) })}>
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          )}
          <label className={`${lbl} flex-1`}>
            L (m)
            <DraftNumber value={a.h} decimals={2} disabled={readOnly} aria-label="Lebar area" onCommit={(v) => set(a.id, { h: v })} className={`${field} text-right`} />
          </label>
        </div>
      )}
      <AreaStruct a={a} readOnly={readOnly} onSet={(p) => set(a.id, p)} />
      {a.kind === 'GARASI' && (
        <div className="flex flex-wrap items-end gap-2">
          <label className={lbl}>
            Jenis atap garasi
            <select aria-label="Jenis atap garasi" disabled={readOnly} value={a.roof ?? 'TERBUKA'} onChange={(e) => set(a.id, { roof: e.target.value as GarageRoof })} className={field}>
              {(Object.keys(GARAGE_ROOF_LABEL) as GarageRoof[]).map((r) => (
                <option key={r} value={r}>
                  {GARAGE_ROOF_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
          {a.roof === 'KACA_SUNLIGHT' && (
            <>
              <label className={lbl}>
                Kaca P (m)
                <DraftNumber value={a.glass_w ?? Math.round(a.w * 60) / 100} decimals={2} disabled={readOnly} aria-label="Panjang kaca" onCommit={(v) => set(a.id, { glass_w: v })} className={`${field} w-20 text-right`} />
              </label>
              <label className={lbl}>
                Kaca L (m)
                <DraftNumber value={a.glass_h ?? Math.round(a.h * 60) / 100} decimals={2} disabled={readOnly} aria-label="Lebar kaca" onCommit={(v) => set(a.id, { glass_h: v })} className={`${field} w-20 text-right`} />
              </label>
            </>
          )}
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {!readOnly && (
          <button type="button" aria-label={`Hapus ${a.name}`} className="inline-flex min-h-[32px] items-center gap-1.5 rounded-control border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50" onClick={() => remove(a.id)}>
            <Trash2 className="h-3.5 w-3.5" /> Hapus
          </button>
        )}
        <button type="button" className="inline-flex min-h-[32px] items-center gap-1.5 rounded-control bg-primary px-3 text-xs font-semibold text-primary-fg" onClick={() => close(a.id)}>
          Selesai
        </button>
      </div>
    </div>
  );

  return (
    <section className="flex flex-col gap-3" data-testid="areas-section">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">
          Area <span className="font-normal text-slate-500">· Luas Area {fmt(groundAreaTotal(site))} m²</span>
        </h3>
        {!readOnly && (
          <select aria-label="Tambah area" value="" onChange={(e) => e.target.value && add(e.target.value as RabAreaKind)} className="h-9 rounded-control border border-slate-200 bg-white px-2 text-xs font-semibold">
            <option value="">+ Tambah Area…</option>
            {(Object.keys(AREA_KIND_LABEL) as RabAreaKind[]).map((k) => (
              <option key={k} value={k}>
                {AREA_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        )}
      </div>
      {areas.length === 0 && <p className="text-xs text-slate-500">Belum ada area. Tambahkan Parkir, Taman, Garasi, Balkon, Rooftop, Atap, atau Topian/Kanopi Beton. Dinding, kolom, sloof dan dak area bawaannya mati.</p>}
      {groups.map(([f, list]) => (
        <div key={f} className="flex flex-col gap-2" data-testid="area-floor-group">
          {compact ? (
            <button type="button" aria-expanded={floorOpen(f)} onClick={() => toggleFloor(f)} className="flex items-center justify-between rounded-control bg-slate-100 px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-slate-600 hover:bg-slate-200">
              <span>
                Lantai {f} <span className="font-normal normal-case text-slate-500">· {list.length} area</span>
              </span>
              {floorOpen(f) ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          ) : (
            <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Lantai {f}</div>
          )}
          {floorOpen(f) && list.map((a) => (openIds.has(a.id) ? opened(a) : collapsed(a)))}
        </div>
      ))}
    </section>
  );
}

type WallKind = NonNullable<RabFreeWall['kind']>;
/**
 * Dinding tambahan / pagar berdiri sendiri. Notulen 02 (B): tampil di tab Bukaan & Pagar (sub-menu Pagar / Roster);
 * `kinds` menyaring jenis yang tampil ('NONE' = dinding biasa gevel/parapet).
 */
export function WallsExtraSection({ site, readOnly, onSave, floor, kinds, title }: Props & { kinds?: (WallKind | 'NONE')[]; title?: string }) {
  const fl = floor ?? floorsOf(site)[0] ?? 1;
  const set = (id: string, p: Partial<RabFreeWall>) => onSave({ ...site, walls: site.walls.map((w) => (w.id === id ? { ...w, ...p } : w)) });
  const add = (kind: NonNullable<RabFreeWall['kind']>) => {
    const sp = spot(site, fl, site.walls.length);
    onSave({
      ...site,
      walls: [...site.walls, { id: rabUid(), name: `${WALL_KIND_LABEL[kind]} ${site.walls.filter((w) => w.kind === kind).length + 1}`, floor: 1, unit_type_id: null, length: 6, height: kind === 'PAGAR_BESI' ? 1.5 : 2, side: 'LUAR', kind, ...sp, dir: 'H' }],
    });
  };
  const pos = React.useMemo(() => layoutSite(site), [site]);
  const bases = React.useMemo(() => floorBases(site), [site]);
  const list = site.walls.filter((w) => !kinds || kinds.includes(w.kind ?? 'NONE'));
  const addable = (Object.keys(WALL_KIND_LABEL) as WallKind[]).filter((k) => !kinds || kinds.includes(k));
  return (
    <section className="flex flex-col gap-3" data-testid="walls-section">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <BrickWall className="h-4 w-4" /> {title ?? 'Dinding Tambahan'} {!title && <span className="font-normal text-slate-500">(gevel, parapet, pagar)</span>}
        </h3>
        {!readOnly && (
          <select aria-label="Tambah pagar" value="" onChange={(e) => e.target.value && add(e.target.value as NonNullable<RabFreeWall['kind']>)} className="h-9 rounded-control border border-slate-200 bg-white px-2 text-xs font-semibold">
            <option value="">+ Tambah pagar…</option>
            {addable.map((k) => (
              <option key={k} value={k}>
                {WALL_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        )}
      </div>
      {list.length === 0 && <p className="text-xs text-slate-500">Belum ada {title ? title.toLowerCase() : 'dinding tambahan'}.</p>}
      {list.map((w) => (
        <div key={w.id} className={card} data-testid="wall-card">
          <div className="flex items-center gap-2">
            <DraftText value={w.name} disabled={readOnly} aria-label="Nama dinding" onCommit={(v) => set(w.id, { name: v || w.name })} className={`${field} flex-1`} />
            <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">{w.kind ? WALL_KIND_LABEL[w.kind] : 'Dinding'}</span>
            {!readOnly && (
              <button type="button" aria-label={`Hapus ${w.name}`} className={iconBtn} onClick={() => onSave({ ...site, walls: site.walls.filter((x) => x.id !== w.id) })}>
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            <label className={lbl}>
              Panjang (m)
              <DraftNumber value={w.length} decimals={2} disabled={readOnly} onCommit={(v) => set(w.id, { length: v })} className={`${field} text-right`} />
            </label>
            <label className={lbl}>
              Tinggi (m)
              <DraftNumber value={w.height} decimals={2} disabled={readOnly} onCommit={(v) => set(w.id, { height: v })} className={`${field} text-right`} />
            </label>
            {w.kind && (
              <>
                <label className={lbl}>
                  X (m)
                  <DraftNumber value={w.x ?? 0} decimals={2} disabled={readOnly} aria-label="X pagar" onCommit={(v) => set(w.id, { x: v })} className={`${field} text-right`} />
                </label>
                <label className={lbl}>
                  Y (m)
                  <DraftNumber value={w.y ?? 0} decimals={2} disabled={readOnly} aria-label="Y pagar" onCommit={(v) => set(w.id, { y: v })} className={`${field} text-right`} />
                </label>
                <label className={lbl}>
                  Arah
                  <select disabled={readOnly} value={w.dir ?? 'H'} onChange={(e) => set(w.id, { dir: e.target.value as 'H' | 'V' })} className={field}>
                    <option value="H">Mendatar</option>
                    <option value="V">Tegak</option>
                  </select>
                </label>
              </>
            )}
          </div>
          {w.kind && (() => {
            const ev = fenceElev(site, w, pos, bases);
            const cm = (v: number) => Math.round(v * 1000) / 10;
            return (
              <div className="flex flex-wrap items-end gap-2" data-testid="fence-elev">
                <label className={`${lbl} w-24`} title="Kaki pagar di ujung awal, dari ±0,00 lantai ini (boleh minus)">
                  Elevasi awal (cm)
                  <DraftNumber value={cm(ev.a)} decimals={1} disabled={readOnly} allowNegative onCommit={(v) => set(w.id, { elev: v / 100, elev2: ev.b })} className={`${field} text-right`} data-testid="fence-elev-a" />
                </label>
                <label className={`${lbl} w-24`} title="Kaki pagar di ujung akhir, dari ±0,00 lantai ini (boleh minus)">
                  Elevasi akhir (cm)
                  <DraftNumber value={cm(ev.b)} decimals={1} disabled={readOnly} allowNegative onCommit={(v) => set(w.id, { elev: ev.a, elev2: v / 100 })} className={`${field} text-right`} data-testid="fence-elev-b" />
                </label>
                <button type="button" disabled={readOnly || ev.auto} className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold ${ev.auto ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`} onClick={() => set(w.id, { elev: undefined, elev2: undefined })} data-testid="fence-elev-auto">
                  Ikut kelandaian lantai
                </button>
              </div>
            );
          })()}
        </div>
      ))}
    </section>
  );
}

export function ObjectsSection({ site, readOnly, onSave, floor }: Props) {
  const objs = site.objects || [];
  const fl = floor ?? floorsOf(site)[0] ?? 1;
  const set = (id: string, p: Partial<RabObject>) => onSave({ ...site, objects: objs.map((o) => (o.id === id ? { ...o, ...p } : o)) });
  const add = (kind: RabObjectKind) => {
    const sp = spot(site, fl, objs.length);
    onSave({ ...site, objects: [...objs, { id: rabUid(), kind, floor: 1, x: sp.x + 1 + (objs.length % 4), y: sp.y + 1 }] });
  };
  const counts = VEGETATION_KINDS.map((k) => `${objs.filter((o) => o.kind === k).length} ${OBJECT_LABEL[k].toLowerCase()}`).join(' · ');
  const btn = 'inline-flex min-h-[32px] items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 [&_svg]:h-3.5 [&_svg]:w-3.5';
  return (
    <section className="flex flex-col gap-3" data-testid="objects-section">
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <Trees className="h-4 w-4" /> Vegetasi &amp; Objek <span className="font-normal text-slate-500">· {counts}</span>
      </h3>
      {!readOnly && (
        <div className="flex flex-wrap gap-1.5">
          {[...VEGETATION_KINDS, ...VEHICLE_KINDS].map((k) => (
            <button key={k} type="button" className={btn} onClick={() => add(k)}>
              {VEHICLE_KINDS.includes(k) ? <Car /> : <Plus />} {OBJECT_LABEL[k]}
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">Pohon dan tumbuhan dihitung otomatis ke Saran RAB (Pekerjaan Eksterior &amp; Taman). Mobil dan motor hanya pelengkap gambar.</p>
      {objs.map((o) => (
        <div key={o.id} className="flex items-center gap-2 rounded-control border border-slate-200 bg-white px-2 py-1.5" data-testid="object-row">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{OBJECT_LABEL[o.kind]}</span>
          <label className="inline-flex items-center gap-1 text-xs text-slate-600">
            X
            <DraftNumber value={o.x} decimals={2} disabled={readOnly} aria-label={`X ${OBJECT_LABEL[o.kind]}`} onCommit={(v) => set(o.id, { x: v })} className="h-8 w-16 rounded border border-slate-200 px-1 text-right" />
          </label>
          <label className="inline-flex items-center gap-1 text-xs text-slate-600">
            Y
            <DraftNumber value={o.y} decimals={2} disabled={readOnly} aria-label={`Y ${OBJECT_LABEL[o.kind]}`} onCommit={(v) => set(o.id, { y: v })} className="h-8 w-16 rounded border border-slate-200 px-1 text-right" />
          </label>
          {!readOnly && (
            <>
            <button type="button" aria-label={`Salin ${OBJECT_LABEL[o.kind]}`} title="Salin (tempel dengan Ctrl+V di kanvas)" className={iconBtn} onClick={() => copyObject(site, o.id)} data-testid="obj-copy">
              <Copy className="h-4 w-4" />
            </button>
            <button type="button" aria-label={`Hapus ${OBJECT_LABEL[o.kind]}`} className={iconBtn} onClick={() => onSave({ ...site, objects: objs.filter((x) => x.id !== o.id) })}>
              <Trash2 className="h-4 w-4" />
            </button>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

/** Tab 1 "Ruangan dan Area": sub-tab Ruangan | Area | Dinding | Vegetasi. */
export type AreaSubTab = 'ruangan' | 'area' | 'vegetasi';
export function AreaSubTabs({ value, onChange, site }: { value: AreaSubTab; onChange: (v: AreaSubTab) => void; site: RabSiteModel }) {
  const items: [AreaSubTab, string][] = [
    ['ruangan', `Ruangan (${site.rooms.filter((r) => !r.area).length})`],
    ['area', `Area (${site.rooms.filter((r) => r.area).length + (site.areas || []).length})`],
    ['vegetasi', `Vegetasi (${(site.objects || []).length})`],
  ];
  return (
    <div className="flex flex-wrap gap-1" role="tablist" aria-label="Ruangan dan Area">
      {items.map(([k, label]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={`rounded-full px-3 py-1 text-xs font-semibold ${value === k ? 'bg-primary text-primary-fg' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}



/** Balkon menempel ke dinding ruangan: pilih ruangan + sisi + kedalaman, lalu bentuk luar bisa N titik. */
function BalkonAttach({ site, a, readOnly, onSet }: { site: RabSiteModel; a: RabArea; readOnly?: boolean; onSet: (p: Partial<RabArea>) => void }) {
  const rooms = site.rooms.filter((r) => floorKey(r) === (a.floor ?? 1));
  const at = a.attach;
  const poly = at ? balkonPoly(site, a) : null;
  const outer = at ? (a.outer && a.outer.length ? a.outer : defaultOuter(at.depth)) : [];
  const setOuter = (o: { u: number; v: number }[], to?: (i: number) => number | null) => onSet({ outer: o, ...(to && a.opts?.kolom_off ? { opts: mapKolomOff(a.opts, to) } : {}) });
  const sideName = (i: number) => SIDE_NAMES[i] ?? `Sisi ${i + 1}`;
  return (
    <div className="flex flex-col gap-2 rounded-control border border-dashed border-slate-300 bg-white p-2" data-testid="balkon-attach">
      <div className="flex flex-wrap items-end gap-2">
        <label className={lbl}>
          Tempel ke ruangan
          <select
            aria-label="Tempel balkon ke ruangan"
            disabled={readOnly}
            value={at?.room_id ?? ''}
            onChange={(e) => (e.target.value ? onSet({ attach: { room_id: e.target.value, side: at?.side ?? 0, depth: at?.depth ?? 1.2, from: at?.from, to: at?.to }, outer: at ? a.outer : undefined }) : onSet({ attach: undefined, outer: undefined }))}
            className={field}
          >
            <option value="">Tidak (kotak bebas)</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        {at && (
          <>
            <label className={lbl}>
              Sisi dinding
              <select aria-label="Sisi dinding balkon" disabled={readOnly} value={at.side} onChange={(e) => onSet({ attach: { ...at, side: Number(e.target.value) } })} className={field}>
                {[0, 1, 2, 3].map((i) => (
                  <option key={i} value={i}>
                    {sideName(i)}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Kedalaman (m)
              <DraftNumber value={at.depth} decimals={2} disabled={readOnly} aria-label="Kedalaman balkon" onCommit={(v) => onSet({ attach: { ...at, depth: v > 0 ? v : at.depth }, outer: undefined })} className={`${field} w-24 text-right`} />
            </label>
            <label className={lbl}>
              Dari (%)
              <DraftNumber value={Math.round((at.from ?? 0) * 100)} disabled={readOnly} aria-label="Balkon mulai persen" onCommit={(v) => onSet({ attach: { ...at, from: Math.max(0, Math.min(100, v)) / 100 } })} className={`${field} w-20 text-right`} />
            </label>
            <label className={lbl}>
              Sampai (%)
              <DraftNumber value={Math.round((at.to ?? 1) * 100)} disabled={readOnly} aria-label="Balkon sampai persen" onCommit={(v) => onSet({ attach: { ...at, to: Math.max(0, Math.min(100, v)) / 100 } })} className={`${field} w-20 text-right`} />
            </label>
          </>
        )}
      </div>
      {at && !poly && <p className="text-xs text-amber-700">Ruangan tidak ditemukan di lantai ini.</p>}
      {at && poly && (
        <div className="flex flex-col gap-1.5" data-testid="balkon-dots">
          <p className="text-xs text-slate-600">
            {poly.length} sisi · sisi pertama menempel dinding (ikut bentuk dinding). Default hanya balok induk di sisi bebas + dak lantai; tanpa sloof, kolom opsional.
          </p>
          {outer.map((o, i) => (
            <div key={i} className="flex items-end gap-2" data-testid="balkon-dot">
              <span className="w-12 pb-2 text-xs font-bold text-slate-500">Titik {i + 1}</span>
              <label className={lbl}>
                Sepanjang dinding (%)
                <DraftNumber value={Math.round(o.u * 100)} disabled={readOnly} aria-label={`Titik balkon ${i + 1} persen`} onCommit={(v) => setOuter(outer.map((q, j) => (j === i ? { ...q, u: v / 100 } : q)))} className={`${field} w-24 text-right`} />
              </label>
              <label className={lbl}>
                Keluar (m)
                <DraftNumber value={o.v} decimals={2} disabled={readOnly} aria-label={`Titik balkon ${i + 1} keluar`} onCommit={(v) => setOuter(outer.map((q, j) => (j === i ? { ...q, v } : q)))} className={`${field} w-24 text-right`} />
              </label>
              {!readOnly && (
                <>
                  <button type="button" className={iconBtn} aria-label={`Tambah titik setelah titik ${i + 1}`} onClick={() => { const nx = outer[i + 1] ?? { u: outer[i].u - 0.2, v: outer[i].v }; setOuter([...outer.slice(0, i + 1), { u: Math.round(((o.u + nx.u) / 2) * 1000) / 1000, v: Math.round(((o.v + nx.v) / 2 + 0.3) * 100) / 100 }, ...outer.slice(i + 1)], (k) => (k > i + 2 ? k + 1 : k)); }}>
                    <Plus className="h-4 w-4" />
                  </button>
                  {outer.length > 1 && (
                    <button type="button" className={iconBtn} aria-label={`Hapus titik ${i + 1}`} onClick={() => setOuter(outer.filter((_, j) => j !== i), (k) => (k === i + 2 ? null : k > i + 2 ? k - 1 : k))}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


const OPT_LABEL: { k: 'kolom' | 'sloof' | 'induk' | 'ring' | 'anak' | 'dak' | 'dinding'; label: string }[] = [
  { k: 'kolom', label: 'Kolom' },
  { k: 'sloof', label: 'Sloof' },
  { k: 'induk', label: 'Balok induk' },
  { k: 'ring', label: 'Ring balok' },
  { k: 'anak', label: 'Balok anak' },
  { k: 'dak', label: 'Dak lantai' },
  { k: 'dinding', label: 'Dinding' },
];

/**
 * Revisi 10 Des malam: Pengaturan Area di form Ruangan (sub-tab Area): jenis area, struktur area
 * (kolom, sloof, balok induk, ring balok, balok anak, dak, dinding: bisa dinonaktifkan) dan atap garasi.
 */
export function AreaSettings({ value, readOnly, onChange, w = 0, h = 0, hasDak }: { value: RabRoomArea; readOnly?: boolean; /** Area ini memakai Dak Lantai (juga bila dipilih di Ruangan Dak Lantai). */ hasDak?: boolean; onChange: (v: RabRoomArea) => void; w?: number; h?: number }) {
  const o: RabAreaOpts = { ...value.opts, ...(hasDak ? { dak: true } : {}) };
  const setOpt = (p: Partial<RabAreaOpts>) => onChange({ ...value, opts: { ...o, ...p } });
  return (
    <div className="flex flex-col gap-2 rounded-control border border-emerald-300 bg-emerald-50/40 p-2.5" data-testid="area-settings">
      <span className="text-sm font-bold text-slate-800">Pengaturan Area</span>
      <label className={lbl}>
        Jenis area
        <select aria-label="Jenis area" disabled={readOnly} value={value.kind} onChange={(e) => onChange({ ...value, kind: e.target.value as RabAreaKind })} className={field}>
          {(Object.keys(AREA_KIND_LABEL) as RabAreaKind[]).map((k) => (
            <option key={k} value={k}>
              {AREA_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-slate-600">Struktur area (centang = aktif, kosong = non-aktif)</span>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {OPT_LABEL.map((it) => (
            <label key={it.k} className="inline-flex min-h-[28px] items-center gap-1.5 text-xs font-semibold text-slate-700">
              <input type="checkbox" className="h-4 w-4 accent-primary" disabled={readOnly} checked={!!o[it.k]} aria-label={`Area ${it.label}`} onChange={(e) => setOpt({ [it.k]: e.target.checked, ...(it.k === 'kolom' ? { kolom_off: undefined } : {}) })} />
              {it.label}
            </label>
          ))}
        </div>
      </div>
      {(o.anak || o.dinding || o.kolom) && (
        <div className="flex flex-wrap items-end gap-2">
          {o.anak && (
            <label className={lbl}>
              Panjang balok anak (m)
              <DraftNumber value={o.anak_m ?? 0} decimals={2} disabled={readOnly} aria-label="Panjang balok anak area" onCommit={(v) => setOpt({ anak_m: Math.max(0, v) })} className={`${field} w-28 text-right`} />
            </label>
          )}
          {(o.dinding || o.kolom) && (
            <label className={lbl}>
              Tinggi kolom/dinding (m)
              <DraftNumber value={o.height ?? 3} decimals={2} disabled={readOnly} aria-label="Tinggi struktur area" onCommit={(v) => setOpt({ height: v > 0 ? v : 3 })} className={`${field} w-28 text-right`} />
            </label>
          )}
        </div>
      )}
      {value.kind === 'GARASI' && (
        <div className="flex flex-wrap items-end gap-2">
          <label className={lbl}>
            Jenis atap garasi
            <select aria-label="Jenis atap garasi" disabled={readOnly} value={value.roof ?? 'TERBUKA'} onChange={(e) => onChange({ ...value, roof: e.target.value as GarageRoof })} className={field}>
              {(Object.keys(GARAGE_ROOF_LABEL) as GarageRoof[]).map((r) => (
                <option key={r} value={r}>
                  {GARAGE_ROOF_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
          {value.roof === 'KACA_SUNLIGHT' && (
            <>
              <label className={lbl}>
                Kaca P (m)
                <DraftNumber value={value.glass_w ?? Math.round(w * 60) / 100} decimals={2} disabled={readOnly} aria-label="Panjang kaca" onCommit={(v) => onChange({ ...value, glass_w: v })} className={`${field} w-20 text-right`} />
              </label>
              <label className={lbl}>
                Kaca L (m)
                <DraftNumber value={value.glass_h ?? Math.round(h * 60) / 100} decimals={2} disabled={readOnly} aria-label="Lebar kaca" onCommit={(v) => onChange({ ...value, glass_h: v })} className={`${field} w-20 text-right`} />
              </label>
            </>
          )}
        </div>
      )}
      <p className="text-xs text-slate-500">Hitungan RAB area = pekerjaan area (lantai/atap area sesuai jenisnya) + struktur yang dicentang + dinding di sisi yang tidak &quot;Tanpa dinding&quot;.</p>
    </div>
  );
}

/** Bentuk bebas (titik) + pilihan elemen struktur area, seperti ruangan. */
function AreaStruct({ a, readOnly, onSet }: { a: RabArea; readOnly?: boolean; onSet: (p: Partial<RabArea>) => void }) {
  const o = areaOpts(a);
  const free = !a.attach && !!a.pts && a.pts.length >= 3;
  const setOpt = (p: Partial<NonNullable<RabArea['opts']>>) => onSet({ opts: { ...o, ...p } });
  /** Simpan titik: geser ke pojok kiri-atas agar x/y/w/h tetap kotak pembatas. */
  const setPts = (pts: { x: number; y: number }[], to?: (i: number) => number | null) => {
    const mx = Math.min(...pts.map((q) => q.x));
    const my = Math.min(...pts.map((q) => q.y));
    const norm = pts.map((q) => ({ x: Math.round((q.x - mx) * 1000) / 1000, y: Math.round((q.y - my) * 1000) / 1000 }));
    onSet({ ...(to && a.opts?.kolom_off ? { opts: mapKolomOff(a.opts, to) } : {}), pts: norm, x: Math.round((a.x + mx) * 1000) / 1000, y: Math.round((a.y + my) * 1000) / 1000, w: Math.max(...norm.map((q) => q.x)), h: Math.max(...norm.map((q) => q.y)) });
  };
  return (
    <div className="flex flex-col gap-2 rounded-control border border-dashed border-slate-300 bg-white p-2" data-testid="area-struct">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Struktur area</span>
        {OPT_LABEL.map((it) => (
          <label key={it.k} className="inline-flex min-h-[28px] items-center gap-1.5 text-xs font-semibold text-slate-700">
            <input type="checkbox" className="h-4 w-4 accent-primary" disabled={readOnly} checked={!!o[it.k]} aria-label={`Area ${it.label}`} onChange={(e) => setOpt({ [it.k]: e.target.checked, ...(it.k === 'kolom' ? { kolom_off: undefined } : {}) })} />
            {it.label}
          </label>
        ))}
      </div>
      {(o.anak || o.dinding || o.kolom) && (
        <div className="flex flex-wrap items-end gap-2">
          {o.anak && (
            <label className={lbl}>
              Panjang balok anak (m)
              <DraftNumber value={o.anak_m ?? 0} decimals={2} disabled={readOnly} aria-label="Panjang balok anak area" onCommit={(v) => setOpt({ anak_m: Math.max(0, v) })} className={`${field} w-28 text-right`} />
            </label>
          )}
          {(o.dinding || o.kolom) && (
            <label className={lbl}>
              Tinggi kolom/dinding (m)
              <DraftNumber value={o.height ?? 3} decimals={2} disabled={readOnly} aria-label="Tinggi struktur area" onCommit={(v) => setOpt({ height: v > 0 ? v : 3 })} className={`${field} w-28 text-right`} />
            </label>
          )}
        </div>
      )}
      {!a.attach && (
        <div className="flex flex-col gap-1.5">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              disabled={readOnly}
              checked={free}
              aria-label="Bentuk bebas (titik)"
              onChange={(e) => onSet(e.target.checked ? { pts: [{ x: 0, y: 0 }, { x: a.w, y: 0 }, { x: a.w, y: a.h }, { x: 0, y: a.h }] } : { pts: undefined })}
            />
            Bentuk bebas (titik)
          </label>
          {free &&
            a.pts!.map((q, i) => (
              <div key={i} className="flex items-center gap-1.5 text-xs" data-testid="area-pt">
                <b className="w-6 text-center">{String.fromCharCode(65 + (i % 26))}</b>x
                <DraftNumber value={q.x} decimals={2} disabled={readOnly} aria-label={`Titik area ${i + 1} x`} onCommit={(v) => setPts(a.pts!.map((p0, j) => (j === i ? { ...p0, x: v } : p0)))} className={`${field} w-20 text-right`} />
                y
                <DraftNumber value={q.y} decimals={2} disabled={readOnly} aria-label={`Titik area ${i + 1} y`} onCommit={(v) => setPts(a.pts!.map((p0, j) => (j === i ? { ...p0, y: v } : p0)))} className={`${field} w-20 text-right`} />
                {!readOnly && (
                  <>
                    <button type="button" className={iconBtn} aria-label={`Tambah titik setelah ${i + 1}`} onClick={() => { const nx = a.pts![(i + 1) % a.pts!.length]; setPts([...a.pts!.slice(0, i + 1), { x: (q.x + nx.x) / 2, y: (q.y + nx.y) / 2 }, ...a.pts!.slice(i + 1)], (k) => (k > i ? k + 1 : k)); }}>
                      <Plus className="h-4 w-4" />
                    </button>
                    {a.pts!.length > 3 && (
                      <button type="button" className={iconBtn} aria-label={`Hapus titik ${i + 1}`} onClick={() => setPts(a.pts!.filter((_, j) => j !== i), (k) => (k === i ? null : k > i ? k - 1 : k))}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
