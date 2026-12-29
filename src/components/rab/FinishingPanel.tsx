'use client';

/**
 * Revisi 10 Des malam (Grup 6) + revisi 11 Des: tab Finishing di Editor DWG = data tipe railing + furnitur.
 * Tipe railing tiap Sisi Terbuka / tepi void dipilih di Edit Ruangan (RoomRailingSection).
 */
import { furnitureName } from '@/lib/rab/rabFurnitureName';
import { copyFurniture } from '@/lib/rab/rabClipboard';
import { layoutSite } from '@/lib/rab/rabPlan';
import React from 'react';
import { ChevronLeft, ChevronRight, Copy, GripVertical, Plus, RotateCw, Trash2 } from 'lucide-react';
import { FIXTURE_Z, fixtureZ, parentFixtureZ, snapFixture } from '@/lib/rab/rabFixture';
import { CONCRETE_KINDS, FURNITURE_KINDS, FURNITURE_LABEL, furnAsset, furnSize, furniturePrims1, TOWER_DIM, TOWER_VOLS, towerVol } from '@/lib/rab/rabFurniture';
import { rabUid } from '@/lib/rab/rabStore';
import { FINISH_LABEL, PARAPET_MAT_LABEL, parapetMatOf, defaultFinish, finishEdges, finishFromType, finishSpan, getFinish, railingTypeUse, railingTypes, setFinish, type FinishEdge } from '@/lib/rab/rabFinishing';
import { floorKey } from '@/lib/rab/rabPlan';
import type { EdgeFinishKind, ParapetMat, FurnitureKind, MasterFinishingAsset, RabEdgeFinish, RabFurniture, RabRailingType, RabSiteModel } from '@/types/rab';
import { DraftNumber } from './RabUi';
import { PaletteItem, type ToPlan } from './PaletteDrag';
import { HandleSection } from './HandleTools';
import { PaintingSection } from './PaintUniversal';
import { PipeSettingsSection } from './PipeSettings';
import { CeilingSection, ElecSection, LightingSection } from './UniversalControls';

const field =
  'h-8 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-xs tabular-nums text-slate-900 focus:border-primary focus:outline-none disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-[0.6875rem] font-semibold text-slate-600';
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

const fieldSm = 'h-8 rounded-control border border-slate-200 bg-white px-1.5 text-xs tabular-nums text-slate-900 disabled:bg-slate-50';
const cm = (v: number | undefined, d: number) => Math.round((v ?? d) * 1000) / 10;

/** Ringkas ukuran tipe railing, mis. "T 100 cm" · "15 × 100 cm" · "10 mm, T 100 cm". */
export function railingDims(t: Pick<RabRailingType, 'kind' | 'h' | 'w' | 'mm'>): string {
  const h = fmt(cm(t.h, 1));
  if (t.kind === 'PARAPET') return `${fmt(cm(t.w, 0.15))} × ${h} cm`;
  if (t.kind === 'KACA') return `${t.mm ?? 10} mm · T ${h} cm`;
  return `T ${h} cm`;
}

/** Gambar kecil furnitur (tampak denah) untuk palet. */
export function FurnThumb({ f, full = false }: { f: RabFurniture; full?: boolean }) {
  const { w, l } = furnSize(f);
  const img = furnAsset(f)?.image;
  const m = Math.max(w, l) * 0.04;
  return (
    <svg viewBox={`${-w / 2 - m} ${-l / 2 - m} ${w + 2 * m} ${l + 2 * m}`} preserveAspectRatio={full ? 'none' : 'xMidYMid meet'} className={full ? 'h-full w-full text-slate-600' : 'h-9 w-full text-slate-600'} aria-hidden>
      {img ? (
        <image href={img} x={-w / 2} y={-l / 2} width={w} height={l} preserveAspectRatio="none" />
      ) : (
        furniturePrims1({ ...f, x: 0, y: 0 }).map((p, i) =>
          p.k === 'L' ? (
            <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke="currentColor" strokeWidth={Math.max(w, l) * 0.02} />
          ) : p.k === 'A' && p.a1 - p.a0 > 359 ? (
            <circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill="none" stroke="currentColor" strokeWidth={Math.max(w, l) * 0.02} />
          ) : null
        )
      )}
    </svg>
  );
}

/**
 * Revisi 11 Des: tab Finishing hanya berisi DATA tipe railing (seperti tab Pintu & Jendela).
 * Pemilihan tipe per tepi (Sisi Terbuka / tepi void) ada di Edit Ruangan.
 */
function RailingTypesSection({ site, floor, readOnly, onSave, toPlan, onAimEdge }: { site: RabSiteModel; floor: number; readOnly: boolean; onSave: (s: RabSiteModel) => void; toPlan?: ToPlan; onAimEdge?: (e: FinishEdge | null) => void }) {
  // Update 22 Des: tipe railing bisa diseret ke Sisi Terbuka / tepi void di denah.
  const edges = React.useMemo(() => finishEdges(site, floor), [site, floor]);
  const edgeAt = (p: { x: number; y: number }): FinishEdge | null => {
    let best: { e: FinishEdge; d: number } | null = null;
    for (const e of edges) {
      const dx = e.B[0] - e.A[0];
      const dy = e.B[1] - e.A[1];
      const t = Math.max(0, Math.min(1, ((p.x - e.A[0]) * dx + (p.y - e.A[1]) * dy) / (dx * dx + dy * dy || 1)));
      const dd = Math.hypot(p.x - e.A[0] - t * dx, p.y - e.A[1] - t * dy);
      if (dd < 0.6 && (!best || dd < best.d)) best = { e, d: dd };
    }
    return best?.e ?? null;
  };
  const dropType = (t: RabRailingType, p: { x: number; y: number }) => {
    const e = edgeAt(p);
    if (!e) {
      setWarn('Jatuhkan tipe railing tepat di Sisi Terbuka atau tepi void di denah.');
      return;
    }
    setWarn(null);
    onSave({ ...site, rooms: site.rooms.map((r) => (r.id === e.room.id ? setFinish(r, e.ref, finishFromType(t, getFinish(r, e.ref))) : r)) });
  };
  const types = railingTypes(site);
  const [editId, setEditId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<RabRailingType | null>(null);
  const [warn, setWarn] = React.useState<string | null>(null);
  const saveList = (list: RabRailingType[]) => onSave({ ...site, railing_types: list });
  const start = (t: RabRailingType) => {
    setEditId(t.id);
    setDraft({ ...t });
    setWarn(null);
  };
  const add = () => {
    const n = types.length + 1;
    let code = `R${n}`;
    for (let k = n; types.some((t) => t.code === code); k++) code = `R${k + 1}`;
    const t: RabRailingType = { id: rabUid(), code, name: 'Railing besi', kind: 'GUARDRAIL', h: 1 };
    saveList([...types, t]);
    start(t);
  };
  const del = (t: RabRailingType) => {
    const n = railingTypeUse(site, t.id);
    if (n) {
      setWarn(`${t.code} masih dipakai di ${n} tepi. Ganti dulu tipe di Edit Ruangan, lalu hapus.`);
      return;
    }
    saveList(types.filter((x) => x.id !== t.id));
    setWarn(null);
  };
  return (
    <div className="flex flex-col gap-2" data-testid="railing-types">
      <span className="text-sm font-bold text-slate-900">
        Tipe Railing <span className="text-xs font-semibold text-slate-500">· {types.length}</span>
      </span>
      <p className="text-xs text-slate-500">
        Data railing untuk Tepi Void dan Sisi Terbuka. Pilih tipe per sisi/tepi di <b>Edit Ruangan</b> (bagian Railing Tepi), atau seret pegangannya ke tepi di denah. Railing di denah bisa digeser; seret titik ujungnya untuk mengubah panjang. Mengubah tipe di sini mengubah semua tepi yang memakainya.
      </p>
      {warn && <span className="rounded-control bg-amber-50 px-2 py-1.5 text-xs font-semibold text-amber-800" data-testid="railing-warn">{warn}</span>}
      {types.map((t) => {
        const use = railingTypeUse(site, t.id);
        const ed = editId === t.id && draft;
        return (
          <div key={t.id} className={`flex flex-col gap-2 rounded-card border-[1.5px] bg-white p-2.5 ${ed ? 'border-primary' : 'border-slate-200'}`} data-testid="railing-type-card">
            <div className="flex items-center justify-between gap-2">
              {!readOnly && !ed && toPlan && (
                <PaletteItem
                  toPlan={toPlan}
                  testId="railing-grip"
                  title={`Seret ${t.code} ke Sisi Terbuka / tepi void di denah`}
                  className="grid h-8 w-7 shrink-0 cursor-grab place-items-center rounded-control border border-slate-200 text-slate-500 hover:border-primary hover:bg-primary/10 active:cursor-grabbing"
                  preview={<b>{t.code}</b>}
                  onAim={(p) => onAimEdge?.(p ? edgeAt(p) : null)}
                  onDrop={(p) => dropType(t, p)}
                >
                  <GripVertical className="h-4 w-4" />
                </PaletteItem>
              )}
              <div className="flex min-w-0 flex-1 flex-col leading-tight">
                <b className="text-sm text-slate-900">
                  {t.code} <span className="font-semibold text-slate-600">· {t.name}</span>
                </b>
                <span className="text-xs text-slate-500">
                  {FINISH_LABEL[t.kind]} · {railingDims(t)} · dipakai {use} tepi
                </span>
              </div>
              {!readOnly && !ed && (
                <span className="flex shrink-0 gap-1">
                  <button type="button" className="h-7 rounded-control border border-slate-200 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={() => start(t)} data-testid="railing-edit">
                    Edit
                  </button>
                  <button type="button" className="grid h-7 w-7 place-items-center rounded-control border border-slate-200 text-slate-500 hover:text-red-600" aria-label={`Hapus ${t.code}`} onClick={() => del(t)} data-testid="railing-del">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              )}
            </div>
            {ed && draft && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <label className={lbl}>
                    Kode
                    <input className={field} value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} aria-label="Kode railing" />
                  </label>
                  <label className={lbl}>
                    Nama
                    <input className={field} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-label="Nama railing" />
                  </label>
                  <label className={`${lbl} col-span-2`}>
                    Jenis
                    <select className={field} value={draft.kind} onChange={(e) => { const k = e.target.value as EdgeFinishKind; setDraft({ ...draft, ...defaultFinish(k), kind: k, h: draft.h ?? 1 }); }} aria-label="Jenis railing" data-testid="railing-kind">
                      {(Object.keys(FINISH_LABEL) as EdgeFinishKind[]).map((x) => (
                        <option key={x} value={x}>
                          {FINISH_LABEL[x]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {draft.kind === 'PARAPET' && (
                    <label className={`${lbl} col-span-2`}>
                      Material parapet (bawaan)
                      <select className={field} value={parapetMatOf(draft)} onChange={(e) => setDraft({ ...draft, pmat: e.target.value === 'BETON' ? 'BETON' : undefined })} aria-label="Material parapet bawaan" data-testid="railing-pmat">
                        {(Object.keys(PARAPET_MAT_LABEL) as ParapetMat[]).map((m) => (
                          <option key={m} value={m}>
                            {PARAPET_MAT_LABEL[m]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {draft.kind === 'PARAPET' && (
                    <label className={lbl}>
                      Lebar L (cm)
                      <DraftNumber value={cm(draft.w, 0.15)} decimals={1} onCommit={(v) => v > 0 && setDraft({ ...draft, w: v / 100 })} className={`${field} text-right`} aria-label="Lebar parapet" />
                    </label>
                  )}
                  <label className={lbl}>
                    {draft.kind === 'PARAPET' ? 'Tinggi T (cm)' : 'Tinggi (cm)'}
                    <DraftNumber value={cm(draft.h, 1)} decimals={1} onCommit={(v) => v > 0 && setDraft({ ...draft, h: v / 100 })} className={`${field} text-right`} aria-label="Tinggi railing" />
                  </label>
                  {draft.kind === 'KACA' && (
                    <label className={lbl}>
                      Tebal kaca (mm)
                      <DraftNumber value={draft.mm ?? 10} onCommit={(v) => v > 0 && setDraft({ ...draft, mm: Math.round(v) })} className={`${field} text-right`} aria-label="Tebal kaca" />
                    </label>
                  )}
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" className="h-8 rounded-full border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={() => { setEditId(null); setDraft(null); }}>
                    Batal
                  </button>
                  <button type="button" className="h-8 rounded-full bg-primary px-3 text-xs font-semibold text-slate-900 hover:brightness-95" data-testid="railing-save" onClick={() => { saveList(types.map((x) => (x.id === draft.id ? { ...draft, code: draft.code.trim() || x.code, name: draft.name.trim() || x.name } : x))); setEditId(null); setDraft(null); }}>
                    Simpan
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}
      {!readOnly && (
        <button type="button" className="inline-flex h-9 items-center justify-center gap-1 rounded-control border border-dashed border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 [&_svg]:h-3.5 [&_svg]:w-3.5" onClick={add} data-testid="railing-add">
          <Plus /> Tambah tipe railing
        </button>
      )}
    </div>
  );
}

/**
 * Revisi 11 Des: di Edit Ruangan — pilih tipe railing tiap Sisi Terbuka & tepi void ruangan ini, plus geser & panjang.
 */
export function RoomRailingSection({ site, roomId, readOnly, onSave }: { site: RabSiteModel; roomId: string; readOnly: boolean; onSave: (s: RabSiteModel) => void }) {
  const room = site.rooms.find((r) => r.id === roomId);
  if (!room) return null;
  const edges = finishEdges(site, floorKey(room)).filter((e) => e.room.id === roomId);
  if (!edges.length) return null;
  const types = railingTypes(site);
  const step = Math.max(1, Math.round(Number(site.opening_step_cm) || 10)) / 100;
  const raw = (e: FinishEdge) => getFinish(room, e.ref);
  const put = (e: FinishEdge, f: RabEdgeFinish | undefined) => onSave({ ...site, rooms: site.rooms.map((r) => (r.id === roomId ? setFinish(r, e.ref, f) : r)) });
  return (
    <div className="flex flex-col gap-1.5" data-testid="room-railing">
      <span className="text-xs font-semibold text-slate-600">Railing tepi (Sisi Terbuka &amp; tepi void)</span>
      <span className="text-xs text-slate-500">Tipe railing diatur di tab Finishing. Angka = jarak dari awal tepi (m) &amp; panjang (m).</span>
      {edges.map((e) => {
        const f0 = raw(e);
        const f = e.fin;
        const sp = f ? finishSpan(e, f) : null;
        const patch = (p: Partial<RabEdgeFinish>) => f0 && put(e, { ...f0, ...p });
        const val = f0?.type_id && types.some((t) => t.id === f0.type_id) ? f0.type_id : f0 ? `OLD:${f0.kind}` : '';
        return (
          <div key={`${e.ref.src}|${e.ref.vid || ''}|${e.ref.idx}`} className="flex w-full flex-wrap items-center gap-2 rounded-card border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm" data-testid="room-railing-chip">
            <div className="flex min-w-[6rem] flex-1 flex-col leading-tight">
              <b className="text-sm text-slate-900">{e.label.replace(`${room.name} · `, '')}</b>
              <span className="text-slate-500">{fmt(e.L)} m{f ? ` · ${railingDims(f)}` : ''}</span>
            </div>
            <select
              className={fieldSm}
              disabled={readOnly}
              value={val}
              aria-label={`Tipe railing ${e.label}`}
              data-testid="room-railing-type"
              onChange={(ev) => {
                const v = ev.target.value;
                if (!v) return put(e, undefined);
                const t = types.find((x) => x.id === v);
                if (t) put(e, finishFromType(t, f0));
              }}
            >
              {e.ref.src !== 'SIDE' && <option value="">Tanpa railing</option>}
              {f0 && !f0.type_id && <option value={`OLD:${f0.kind}`}>{FINISH_LABEL[f0.kind]} (ukuran sendiri)</option>}
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} · {t.name}
                </option>
              ))}
            </select>
            {f?.kind === 'PARAPET' && (
              <select
                className={fieldSm}
                disabled={readOnly}
                value={parapetMatOf(f)}
                aria-label={`Material parapet ${e.label}`}
                data-testid="room-railing-pmat"
                onChange={(ev) => patch({ pmat: ev.target.value as ParapetMat })}
              >
                {(Object.keys(PARAPET_MAT_LABEL) as ParapetMat[]).map((m) => (
                  <option key={m} value={m}>
                    {PARAPET_MAT_LABEL[m]}
                  </option>
                ))}
              </select>
            )}
            {f && sp && (
              <span className="inline-flex items-center gap-0.5" data-testid="room-railing-pos">
                {!readOnly && (
                  <button type="button" className="grid h-6 w-6 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Geser mundur" onClick={() => patch({ from: Math.max(0, Math.round(((f.from || 0) - step) * 100) / 100) || undefined })}>
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                )}
                <DraftNumber value={f.from ?? 0} decimals={2} disabled={readOnly} onCommit={(v) => patch({ from: v > 0 ? Math.min(v, e.L) : undefined })} className={`${fieldSm} w-14 text-right`} aria-label="Geser railing dari awal tepi (m)" title="Jarak dari awal tepi (m)" />
                {!readOnly && (
                  <button type="button" className="grid h-6 w-6 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Geser maju" onClick={() => patch({ from: Math.min(e.L, Math.round(((f.from || 0) + step) * 100) / 100) })}>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                )}
                <DraftNumber value={Math.round(sp.len * 100) / 100} decimals={2} disabled={readOnly} onCommit={(v) => patch({ len: v > 0 && v < e.L - (f.from || 0) - 0.005 ? v : undefined })} className={`${fieldSm} ml-1 w-14 text-right`} aria-label="Panjang railing (m)" title="Panjang (m)" />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface FinishingProps {
  site: RabSiteModel;
  floor: number;
  readOnly: boolean;
  onSave: (s: RabSiteModel) => void;
  selKey?: string | null;
  onSel?: (k: string | null) => void;
  anchor?: { x: number; y: number };
  assets?: MasterFinishingAsset[];
  toPlan?: ToPlan;
  /** Seperti toPlan, tetapi juga berlaku di 3D (furniture). */
  toFurn?: ToPlan;
  onAimEdge?: (e: FinishEdge | null) => void;
}

function FurnitureSection({ group, site, floor, readOnly, onSave, selKey, onSel, anchor, assets = [], toPlan, toFurn = toPlan }: FinishingProps & { group: 'FURNITURE' | 'BETON' }) {
  // Revisi 22 Des #2: furnitur yang dipilih dari denah / 3D digulirkan ke layar.
  React.useEffect(() => {
    if (!selKey?.startsWith('F|')) return;
    const t = window.setTimeout(() => document.querySelector(`[data-furn="${CSS.escape(selKey)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
    return () => window.clearTimeout(t);
  }, [selKey]);
  const beton = group === 'BETON';
  const mine = (k: FurnitureKind) => CONCRETE_KINDS.includes(k) === beton;
  const furn = (site.furniture || []).filter((f) => (f.floor ?? 1) === floor && mine(f.kind));
  const pos = React.useMemo(() => layoutSite(site), [site]);
  const setF = (id: string, p: Partial<RabFurniture>) => onSave({ ...site, furniture: (site.furniture || []).map((f) => (f.id === id ? { ...f, ...p } : f)) });
  const snap5 = (v: number) => Math.round(v * 20) / 20;
  const addF = (kindRaw: string, at?: { x: number; y: number }) => {
    const n = furn.length;
    const [kind, asset_id] = kindRaw.startsWith('ASET:') ? (['ASET', kindRaw.slice(5)] as const) : ([kindRaw as FurnitureKind, undefined] as const);
    const f: RabFurniture = { id: rabUid(), kind, ...(asset_id ? { asset_id } : {}), floor, x: at ? snap5(at.x) : Math.round(((anchor?.x ?? 1) + 0.6 + (n % 4) * 0.4) * 100) / 100, y: at ? snap5(at.y) : Math.round(((anchor?.y ?? 1) + 0.6 + (n % 4) * 0.4) * 100) / 100 };
    onSave({ ...site, furniture: [...(site.furniture || []), snapFixture(site, f, pos)] });
    onSel?.(`F|${f.id}`);
  };
  return (
    <div className="flex flex-col gap-2" data-testid="furniture-section">
      <span className="text-sm font-bold text-slate-900">
        {beton ? 'Beton non-Struktur' : 'Furniture'} <span className="text-xs font-semibold text-slate-500">· {furn.length}</span>
      </span>
      <p className="text-xs text-slate-500">
        Seret ke denah atau 3D untuk menaruh, seret objeknya untuk memindahkan (di 3D pada HP: tahan dulu), atau isi X/Y.{' '}
        {beton ? 'Meja beton dan dinding meja beton ikut RAB, tetapi tidak menopang bangunan.' : 'Tower air dan sanitasi (WC, wastafel, shower, kran, kran WC, water heater) ikut RAB; furnitur lain hanya gambar. Pipa di tab Pemipaan menempel ke titik sanitasi & lubang tower air.'}
      </p>
      {!readOnly && (
        <div className="grid grid-cols-3 gap-1.5" data-testid="furn-palette">
          {[...FURNITURE_KINDS.filter(mine).map((k) => ({ v: k as string, name: FURNITURE_LABEL[k], f: { kind: k } as RabFurniture })), ...(beton ? [] : assets).map((a) => ({ v: `ASET:${a.asset_id}`, name: a.name, f: { kind: 'ASET', asset_id: a.asset_id } as RabFurniture }))].map((it) => {
            const f0: RabFurniture = { ...it.f, id: 'x', floor, x: 0, y: 0 };
            const sz = furnSize(f0);
            return (
              <PaletteItem
                key={it.v}
                toPlan={toFurn}
                size={sz}
                title={`Seret ${it.name} ke denah atau 3D, atau klik untuk menaruh di tengah`}
                testId={`furn-tile-${it.v}`}
                className="flex cursor-grab flex-col items-center gap-1 rounded-control border border-slate-200 bg-white p-1.5 text-center text-[0.6875rem] font-semibold leading-tight text-slate-700 hover:border-primary hover:bg-primary/10 active:cursor-grabbing"
                preview={<FurnThumb f={f0} full />}
                onTap={() => addF(it.v)}
                onDrop={(p) => addF(it.v, p)}
              >
                <FurnThumb f={f0} />
                <span className="line-clamp-2">{it.name}</span>
              </PaletteItem>
            );
          })}
        </div>
      )}
      {furn.some((f) => f.kind === 'MEJA_BETON') && !readOnly && (
        <button type="button" className="self-start text-xs font-semibold text-sky-700 underline" onClick={() => addF('DINDING_MEJA')} data-testid="furn-add-wall">
          + Tambah Dinding Meja Beton
        </button>
      )}
      {furn.map((f) => {
        const { w, l } = furnSize(f);
        const k = `F|${f.id}`;
        return (
          <div key={f.id} className={`flex flex-col gap-2 rounded-card border-[1.5px] p-2.5 ${selKey === k ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200 bg-white'}`} data-testid="furn-card" data-furn={k} onClick={() => onSel?.(k)}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900" data-testid="furn-name">
                {/* Revisi 14 Des: nama = furnitur + ruangan tempatnya */}
                {f.kind === 'ASET' && !assets.find((a) => a.asset_id === f.asset_id) ? 'Aset (terhapus)' : furnitureName(site, f, pos)}
              </span>
              {!readOnly && (
                <span className="flex gap-1">
                  <button type="button" className="grid h-7 w-7 place-items-center rounded-control border border-slate-200 text-slate-600" aria-label="Salin furnitur (tempel Ctrl+V di kanvas)" title="Salin (tempel dengan Ctrl+V di kanvas)" data-testid="furn-copy" onClick={(e) => { e.stopPropagation(); copyFurniture(site, f.id); }}>
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className="grid h-7 w-7 place-items-center rounded-control border border-slate-200 text-slate-600" aria-label="Putar 90°" onClick={() => setF(f.id, { rot: (((Number(f.rot) || 0) + 90) % 360) || undefined })}>
                    <RotateCw className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className="grid h-7 w-7 place-items-center rounded-control border border-slate-200 text-slate-500 hover:text-red-600" aria-label={`Hapus ${FURNITURE_LABEL[f.kind]}`} onClick={() => onSave({ ...site, furniture: (site.furniture || []).filter((x) => x.id !== f.id) })}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className={lbl}>
                X (m)
                <DraftNumber value={f.x} decimals={2} disabled={readOnly} onCommit={(v) => setF(f.id, { x: v })} className={`${field} text-right`} aria-label="X furnitur" />
              </label>
              <label className={lbl}>
                Y (m)
                <DraftNumber value={f.y} decimals={2} disabled={readOnly} onCommit={(v) => setF(f.id, { y: v })} className={`${field} text-right`} aria-label="Y furnitur" />
              </label>
              <label className={lbl}>
                Putar (°)
                <DraftNumber value={Number(f.rot) || 0} decimals={1} disabled={readOnly} onCommit={(v) => setF(f.id, { rot: ((v % 360) + 360) % 360 || undefined })} className={`${field} text-right`} aria-label="Putar furnitur" />
              </label>
              <label className={lbl}>
                P (cm)
                <DraftNumber value={Math.round(w * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && setF(f.id, { w: v / 100 })} className={`${field} text-right`} aria-label="P furnitur" />
              </label>
              <label className={lbl}>
                L (cm)
                <DraftNumber value={Math.round(l * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && setF(f.id, { l: v / 100 })} className={`${field} text-right`} aria-label="L furnitur" />
              </label>
              {f.kind === 'MEJA_BETON' && (
                <label className={lbl}>
                  T (cm)
                  <DraftNumber value={Math.round((f.t ?? 0.08) * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && setF(f.id, { t: v / 100 })} className={`${field} text-right`} aria-label="T meja beton" />
                </label>
              )}
              {f.kind === 'TOWER_AIR' && (
                <label className={`${lbl} col-span-2`}>
                  Kapasitas
                  <select className={field} disabled={readOnly} value={towerVol(f)} onChange={(e) => setF(f.id, { vol: Number(e.target.value), w: undefined, l: undefined })} aria-label="Kapasitas tower air" data-testid="tower-vol">
                    {TOWER_VOLS.map((v) => (
                      <option key={v} value={v}>
                        {v} liter (Ø {Math.round(TOWER_DIM[v].d * 100)} cm, T {Math.round(TOWER_DIM[v].h * 100)} cm)
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {FIXTURE_Z[f.kind] != null && (
                <label className={lbl}>
                  {parentFixtureZ(site, f) != null ? 'Elevasi (universal)' : 'Elevasi (cm)'}
                  <DraftNumber value={Math.round(fixtureZ(f, site) * 100)} decimals={0} disabled={readOnly || parentFixtureZ(site, f) != null} onCommit={(v) => v > 0 && setF(f.id, { z: v / 100 })} className={`${field} text-right`} aria-label="Elevasi pasang dari lantai" data-testid="fixture-z" />
                </label>
              )}
              {f.kind === 'DINDING_MEJA' && (
                <label className={lbl}>
                  Tinggi (cm)
                  <DraftNumber value={Math.round((f.h ?? 0.85) * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && setF(f.id, { h: v / 100 })} className={`${field} text-right`} aria-label="Tinggi dinding meja" />
                </label>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const TABS = [
  { id: 'light', label: 'Lighting' },
  { id: 'elec', label: 'Kelistrikan' },
  { id: 'pipe', label: 'Pemipaan' },
  { id: 'ceiling', label: 'Ceiling' },
  { id: 'paint', label: 'Pengecatan' },
  { id: 'railing', label: 'Tipe Railing' },
  { id: 'handle', label: 'Gagang/Handle Pintu' },
  { id: 'furn', label: 'Furniture' },
  { id: 'beton', label: 'Beton non-Struktur' },
] as const;
export type FinTab = (typeof TABS)[number]['id'];
/** Tab terakhir diingat selama editor terbuka (panel dilepas saat pindah tab sidebar). */
let lastTab: FinTab = 'light';
let applyTab: ((t: FinTab) => void) | null = null;
/** Cari: buka tab Finishing tertentu, baik panelnya sudah terpasang maupun belum. */
export function openFinTab(t: FinTab) {
  lastTab = t;
  applyTab?.(t);
}

/** Update 22 Des malam #2: tab Finishing dibagi Lighting, Kelistrikan, Ceiling, Pengecatan, Tipe Railing, Furniture, Beton non-Struktur. */
export function FinishingSection(props: FinishingProps) {
  const { site, floor, readOnly, onSave, selKey, toPlan, onAimEdge } = props;
  const [tab, setTabRaw] = React.useState<FinTab>(lastTab);
  const setTab = (t: FinTab) => {
    lastTab = t;
    setTabRaw(t);
  };
  React.useEffect(() => {
    applyTab = setTabRaw;
    return () => {
      applyTab = null;
    };
  }, []);
  // Furnitur yang dipilih di denah / 3D membuka tab tempatnya.
  const selKind = selKey?.startsWith('F|') ? site.furniture?.find((f) => `F|${f.id}` === selKey)?.kind : undefined;
  React.useEffect(() => {
    if (selKind) setTab(CONCRETE_KINDS.includes(selKind) ? 'beton' : 'furn');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey]);
  return (
    <div className="flex flex-col gap-3" data-testid="finishing-section">
      <div role="tablist" aria-label="Finishing" className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-[36px] rounded-full border px-3 text-xs font-semibold ${tab === t.id ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
            data-testid={`fin-tab-${t.id}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'light' && <LightingSection site={site} readOnly={readOnly} onSave={onSave} />}
      {tab === 'elec' && <ElecSection site={site} readOnly={readOnly} onSave={onSave} />}
      {tab === 'pipe' && <PipeSettingsSection site={site} readOnly={readOnly} onSave={onSave} />}
      {tab === 'ceiling' && <CeilingSection site={site} readOnly={readOnly} onSave={onSave} />}
      {tab === 'paint' && <PaintingSection site={site} readOnly={readOnly} onSave={onSave} />}
      {tab === 'railing' && <RailingTypesSection site={site} floor={floor} readOnly={readOnly} onSave={onSave} toPlan={toPlan} onAimEdge={onAimEdge} />}
      {tab === 'handle' && <HandleSection site={site} readOnly={readOnly} onSave={onSave} />}
      {(tab === 'furn' || tab === 'beton') && <FurnitureSection key={tab} {...props} group={tab === 'beton' ? 'BETON' : 'FURNITURE'} />}
    </div>
  );
}
