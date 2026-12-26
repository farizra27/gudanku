'use client';

/**
 * RaB.Ku Tahap 4: daftar & pengaturan tangga (panel kiri Editor DWG).
 * - Tangga lurus/modular: susun rangkaian anak tangga & bordes manual, atau hitung otomatis dari tinggi lantai (2R + G ≈ 60–65 cm).
 * - Belokan antar rangkaian tanpa bordes → winder otomatis.
 * - Tangga putar: tinggi, lebar & diameter → jumlah anak tangga otomatis.
 */
import React from 'react';
import { ClipboardPaste, Copy, Plus, Trash2 } from 'lucide-react';
import { rabUid } from '@/lib/rab/rabStore';
import { floorKey, floorsOf } from '@/lib/rab/rabPlan';
import { structureOf } from '@/lib/rab/rabStructure';
import {
  STAIR_PRESET_LABEL,
  STAIR_RULE_MAX,
  STAIR_RULE_MIN,
  autoSegments,
  railingGeom,
  RAIL_H,
  stairAdvice,
  TRAP_MAX_H,
  TRAP_MAX_STEPS,
  TRAP_MIN_H,
  trapSegment,
  stairGeometry,
  stairSloofLen,
  type StairPreset,
} from '@/lib/rab/rabStairs';
import type { RabSiteModel, RabStair, RabStairRailing, RabStairSegment, RabStairSoffit } from '@/types/rab';
import { SOFFIT_HINT, SOFFIT_LABEL, soffitBeam, soffitOf, soffitT, stairConcrete, trapQty } from '@/lib/rab/rabStairSoffit';
import { attachStairToVoid, createAutoStair, floorAbove, floorToFloor, upperVoids, type AutoShape } from '@/lib/rab/rabStairAuto';
import { floorName } from '@/lib/rab/rabFloors';
import { copyStair } from '@/lib/rab/rabClipboard';
import { DraftNumber, DraftText, btnGhostSm, btnSecondary } from './RabUi';
import { StairThumb } from './CardThumbs';

/**
 * QA 18 Des (revisi): Menonjol ↔ Terbenam. Menonjol = trap di lantai ruangan bawah, ujung atasnya di tepi ruangan
 * yang lebih tinggi. Terbenam = trap digeser sepanjang arah naik sejauh panjang trap, masuk ke ruangan yang lebih
 * tinggi; lantai/dak ruangan itu turun seukuran trap. Mengganti mode memindahkan trap bolak-balik.
 */
function trapModePatch(st: RabStair, sink: boolean): Partial<RabStair> {
  const was = st.trap_mode === 'TERBENAM';
  if (was === sink) return {};
  const a = ((Number(st.rot) || 0) * Math.PI) / 180;
  const d: [number, number] = [Math.cos(a), Math.sin(a)];
  const ts = stairGeometry(st).pieces.flatMap((p) => p.poly.map((q) => q[0] * d[0] + q[1] * d[1]));
  const run = ts.length ? Math.max(...ts) - Math.min(...ts) : 0;
  const k = sink ? run : -run;
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return { trap_mode: sink ? 'TERBENAM' : undefined, x: r3((Number(st.x) || 0) + d[0] * k), y: r3((Number(st.y) || 0) + d[1] * k) };
}

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const pill = 'rounded-full bg-slate-100 px-2 py-0.5 text-slate-700';
const copyBtn = 'flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-control border-[1.5px] px-1.5 py-1.5 text-center shadow-sm';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const fmt = (v: number, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('id-ID', { maximumFractionDigits: d });

/** Tinggi lantai ke lantai bawaan: dinding tertinggi di lantai itu + tebal dak. */
export function defaultStairHeight(site: RabSiteModel, floor: number): number {
  const hs = site.rooms.filter((r) => floorKey(r) === floor).map((r) => Number(r.height) || 0);
  const wall = hs.length ? Math.max(...hs) : 3;
  return Math.round((wall + structureOf(site).slab_t) * 100) / 100;
}

export function StairsSection({
  site,
  floor,
  readOnly,
  onSave,
  selectedId,
  onSelect,
  anchor,
  onPickStart,
  picking,
  railPicking,
  onRailPick,
}: {
  site: RabSiteModel;
  floor: number;
  readOnly: boolean;
  onSave: (next: RabSiteModel) => void;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Titik awal tangga baru (m). */
  anchor?: { x: number; y: number };
  /** Revisi 17 Des: minta editor menunggu klik titik awal tangga otomatis di kanvas. */
  onPickStart?: (cfg: { voidKey: string; shape: AutoShape } | null) => void;
  picking?: boolean;
  /** Revisi 3D 17 Des: railing yang sedang ditaruh tiangnya di kanvas. */
  railPicking?: { stairId: string; railId: string } | null;
  onRailPick?: (v: { stairId: string; railId: string } | null) => void;
}) {
  const stairs = (site.stairs || []).filter((s) => (s.floor ?? 1) === floor);
  const setStairs = (list: RabStair[]) => onSave({ ...site, stairs: list });
  const patch = (id: string, p: Partial<RabStair>) => setStairs((site.stairs || []).map((s) => (s.id === id ? { ...s, ...p } : s)));
  const remove = (id: string) => {
    setStairs((site.stairs || []).filter((s) => s.id !== id));
    onSelect?.(null);
  };
  const addStair = (kind: RabStair['kind']) => {
    if (kind === 'TRAP') {
      // Revisi 3D 17 Des: trap tangga / split level — 1 anak tangga 20 cm, isi pasangan bata.
      const tr: RabStair = {
        id: rabUid(),
        name: `Trap ${(site.stairs || []).filter((x) => x.kind === 'TRAP').length + 1}`,
        floor,
        kind,
        x: Math.round((anchor?.x ?? 0.5) * 100) / 100,
        y: Math.round((anchor?.y ?? 0.5) * 100) / 100,
        rot: 0,
        height: 0.2,
        width: 1,
        segments: [{ id: rabUid(), kind: 'FLIGHT', steps: 1, tread: 0.3 }],
        trap_mat: 'BATA',
      };
      setStairs([...(site.stairs || []), tr]);
      onSelect?.(tr.id);
      return;
    }
    const height = defaultStairHeight(site, floor);
    const width = kind === 'PUTAR' ? 0.8 : 1;
    const st: RabStair = {
      id: rabUid(),
      name: `Tangga ${(site.stairs || []).length + 1}`,
      floor,
      kind,
      x: Math.round((anchor?.x ?? 0.5) * 100) / 100,
      y: Math.round((anchor?.y ?? 0.5) * 100) / 100,
      rot: kind === 'PUTAR' ? 270 : 0,
      height,
      width,
      ...(kind === 'PUTAR' ? { diameter: 1.9, spin: 'CW' as const } : { segments: autoSegments(height, width, 'LURUS') }),
    };
    setStairs([...(site.stairs || []), st]);
    onSelect?.(st.id);
  };
  // Revisi 10 Des malam: salin/tempel posisi X/Y antar tangga (mis. tangga induk → tangga tampilan).
  const [xyClip, setXyClip] = React.useState<{ x: number; y: number } | null>(null);
  // Revisi 10 Des malam: tangga Tampilan → Struktur perlu konfirmasi (ikut dihitung RAB).
  const [confirmStruct, setConfirmStruct] = React.useState<{ id: string; act: 'MAKE' | 'COPY' } | null>(null);
  const setSeg = (st: RabStair, idx: number, p: Partial<RabStairSegment>) =>
    patch(st.id, { segments: (st.segments || []).map((g, i) => (i === idx ? { ...g, ...p } : g)) });
  const addSeg = (st: RabStair, kind: RabStairSegment['kind']) => {
    const segs = [...(st.segments || [])];
    if (segs.length) segs[segs.length - 1] = { ...segs[segs.length - 1], turn: segs[segs.length - 1].turn ?? 90 };
    segs.push(kind === 'FLIGHT' ? { id: rabUid(), kind, steps: 4 } : { id: rabUid(), kind });
    patch(st.id, { segments: segs });
  };
  const delSeg = (st: RabStair, idx: number) => patch(st.id, { segments: (st.segments || []).filter((_, i) => i !== idx) });
  // Revisi 17 Des: tangga otomatis ke void lantai atas.
  const up = floorAbove(site, floor);
  const voids = React.useMemo(() => upperVoids(site, floor), [site, floor]);
  const [autoVoid, setAutoVoid] = React.useState('');
  const [autoShape, setAutoShape] = React.useState<AutoShape>('AUTO');
  const [autoMsg, setAutoMsg] = React.useState<string | null>(null);
  const voidKey = voids.some((v) => v.key === autoVoid) ? autoVoid : voids[0]?.key || '';
  const runAuto = () => {
    const res = createAutoStair(site, floor, voidKey, autoShape, null, defaultStairHeight(site, floor));
    if (!res) return setAutoMsg('Tangga tidak bisa dipasang ke void ini (tepi void terlalu pendek).');
    setAutoMsg(null);
    onSave(res.site);
    onSelect?.(res.id);
  };
  const attach = (id: string) => {
    const next = attachStairToVoid(site, id);
    if (!next) return setAutoMsg('Belum ada void di lantai atas untuk ditempeli.');
    setAutoMsg(null);
    onSave(next);
  };

  return (
    <div className="flex flex-col gap-3" data-testid="stairs-section">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold text-slate-900">Tangga {floorName(site, floor)}</span>
        {!readOnly && (
          <>
            <button type="button" className={btnSecondary} onClick={() => addStair('LURUS')}>
              <Plus /> Tangga lurus
            </button>
            <button type="button" className={btnSecondary} onClick={() => addStair('PUTAR')}>
              <Plus /> Tangga putar
            </button>
            <button type="button" className={btnSecondary} onClick={() => addStair('TRAP')} data-testid="stair-add-trap" title="Trap tangga / split level / floor step: 1–3 anak tangga, tinggi 20–50 cm">
              <Plus /> Trap tangga
            </button>
          </>
        )}
      </div>
      {!readOnly && up != null && (
        <div className="flex flex-col gap-2 rounded-card border-[1.5px] border-sky-200 bg-sky-50/60 p-2.5" data-testid="stair-auto">
          <span className="text-xs font-bold text-sky-900">Tangga otomatis ke void {floorName(site, up)}</span>
          {voids.length === 0 ? (
            <p className="text-[0.6875rem] text-slate-600">Belum ada void di {floorName(site, up)}. Buat void di ruangan {floorName(site, up)} (tab Void) dulu, lalu pilih di sini.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className={`${lbl} col-span-2`}>
                  Void tujuan
                  <select value={voidKey} onChange={(e) => setAutoVoid(e.target.value)} className={field} aria-label="Void tujuan" data-testid="stair-auto-void">
                    {voids.map((v) => (
                      <option key={v.key} value={v.key}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={lbl}>
                  Bentuk
                  <select value={autoShape} onChange={(e) => setAutoShape(e.target.value as AutoShape)} className={field} aria-label="Bentuk tangga otomatis" data-testid="stair-auto-shape">
                    <option value="AUTO">Otomatis (terbaik)</option>
                    {(Object.keys(STAIR_PRESET_LABEL) as StairPreset[]).map((k) => (
                      <option key={k} value={k}>
                        {STAIR_PRESET_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={lbl}>
                  Tinggi lantai–lantai
                  <span className="flex min-h-[38px] items-center text-sm font-semibold text-slate-800">{fmt(floorToFloor(site, floor, defaultStairHeight(site, floor)))} m</span>
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  className={`${btnSecondary} !min-h-[34px] !text-xs ${picking ? '!border-amber-400 !bg-amber-100' : ''}`}
                  onClick={() => onPickStart?.(picking ? null : { voidKey, shape: autoShape })}
                  data-testid="stair-auto-pick"
                >
                  {picking ? 'Batal pilih titik' : 'Pilih titik awal di kanvas'}
                </button>
                <button type="button" className={`${btnSecondary} !min-h-[34px] !text-xs`} onClick={runAuto} data-testid="stair-auto-run">
                  Buat otomatis
                </button>
              </div>
              <span className="text-[0.6875rem] text-slate-500">
                Jumlah anak tangga dihitung dari tinggi lantai ke lantai (2R + G ≈ 63 cm). Anak tangga teratas menempel ke pinggir void; tangga dipasang sedekat mungkin dengan titik awal yang Anda klik.
              </span>
            </>
          )}
          {autoMsg && <span className="text-[0.6875rem] font-semibold text-amber-800" data-testid="stair-auto-msg">{autoMsg}</span>}
        </div>
      )}
      {stairs.length === 0 && <p className="text-xs text-slate-500">Belum ada tangga di lantai ini. Area tangga otomatis menjadi void dak lantai di atasnya.</p>}

      {stairs.map((st) => {
        const g = stairGeometry(st);
        const open = selectedId === st.id;
        const okRule = g.rule.every((r) => r >= STAIR_RULE_MIN - 1e-6 && r <= STAIR_RULE_MAX + 1e-6);
        const advice = stairAdvice(st);
        const onLowest = (st.floor ?? 1) === floorsOf(site)[0];
        // Revisi 10 Des malam: tangga Tampilan hanya bisa diatur putaran, jumlah anak tangga & posisi X/Y.
        const view = !!st.view_only;
        const lock = readOnly || view;
        return (
          <div
            key={st.id}
            className={`flex flex-col gap-2 rounded-card border-2 p-3 ${open ? 'border-amber-400 bg-primary/5' : 'border-slate-200 bg-white'}`}
            data-testid="stair-card"
          >
            <button type="button" className="flex items-center gap-3 text-left" aria-expanded={open} onClick={() => onSelect?.(open ? null : st.id)} data-testid="stair-head">
              <StairThumb st={st} />
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="text-base font-bold leading-tight text-slate-900">{st.name}</span>
                <span className="flex flex-wrap gap-1 text-xs font-medium">
                  <span className={pill}>{st.kind === 'PUTAR' ? 'Putar' : st.kind === 'TRAP' ? 'Trap' : 'Lurus'}</span>
                  <span className={`${pill} !bg-[#fdf0c4] !text-[#6b4f00]`}>{g.treads} anak tangga</span>
                  <span className={pill}>{st.view_only ? 'Tidak dihitung RAB' : st.kind === 'TRAP' ? `Tinggi ${fmt(g.riser * g.treads * 100, 0)} cm` : `Void ${fmt(g.area)} m²`}</span>
                </span>
              </span>
            </button>
            {st.view_only && (
              <div className="flex flex-wrap items-center gap-2 rounded-control border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-800" data-testid="stair-view-only">
                Salinan tampilan · tidak masuk hitungan RAB
                {!readOnly && (
                  <button type="button" className="underline" onClick={() => setConfirmStruct({ id: st.id, act: 'MAKE' })} data-testid="stair-make-struct">
                    Jadikan struktur
                  </button>
                )}
              </div>
            )}
            {confirmStruct?.id === st.id && (
              <div className="flex flex-col gap-2 rounded-card border-[1.5px] border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900" role="alertdialog" data-testid="stair-struct-confirm">
                <span className="font-bold">{confirmStruct.act === 'MAKE' ? 'Jadikan tangga ini Tangga Struktur?' : 'Salin tangga tampilan ini menjadi Tangga Struktur?'}</span>
                <span>Tangga Struktur ikut dihitung di RAB (void dak, sloof, dan pekerjaan tangga).</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    className={`${btnSecondary} !min-h-[32px] !text-xs`}
                    data-testid="stair-struct-yes"
                    onClick={() => {
                      if (confirmStruct.act === 'MAKE') patch(st.id, { view_only: undefined });
                      else copyStair(st, 'STRUCT');
                      setConfirmStruct(null);
                    }}
                  >
                    Ya, jadikan struktur
                  </button>
                  <button type="button" className={`${btnGhostSm}`} onClick={() => setConfirmStruct(null)}>
                    Batal
                  </button>
                </div>
              </div>
            )}
            {!readOnly && (
              <div className="flex flex-col gap-1.5" data-testid="stair-copy">
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" className={`${copyBtn} border-slate-200 bg-white hover:bg-slate-50`} onClick={() => copyStair(st, 'VIEW')} data-testid="stair-copy-view">
                    <span className="text-sm font-semibold text-slate-900">Copy Tampilan</span>
                    <span className="text-[0.6875rem] leading-snug text-slate-500">Hanya gambar, tidak dihitung RAB</span>
                  </button>
                  <button type="button" className={`${copyBtn} border-[#ecd685] bg-[#fdf6dc] hover:bg-[#fbefc2]`} onClick={() => (st.view_only ? setConfirmStruct({ id: st.id, act: 'COPY' }) : copyStair(st, 'STRUCT'))} data-testid="stair-copy-struct">
                    <span className="text-sm font-semibold text-[#141414]">Copy Struktur</span>
                    <span className="text-[0.6875rem] leading-snug text-[#5b5641]">Duplikat penuh, ikut dihitung RAB</span>
                  </button>
                </div>
                <span className="text-[0.6875rem] text-slate-500">Tempel di denah lantai mana saja: Ctrl+V di komputer, tap + tahan di HP.</span>
              </div>
            )}
            {!view && (<>
            {st.kind !== 'TRAP' && (
              <div className="flex flex-col gap-1" data-testid="stair-param">
                <span className="text-xs font-semibold text-slate-600">Parameter & Geometri</span>
                <div className={`flex flex-col divide-y rounded-control border px-2.5 text-sm font-semibold ${okRule ? 'divide-emerald-600/20 border-emerald-200 bg-emerald-50 text-emerald-900' : 'divide-amber-600/20 border-amber-200 bg-amber-50 text-amber-900'}`}>
                  <span className="py-1.5">
                    {g.risers} optrede × {fmt(g.riser * 100, 1)} cm
                    <span className="block text-xs font-normal opacity-80">Tinggi anak tangga (riser)</span>
                  </span>
                  <span className="py-1.5">
                    Antrede: {g.goings.map((x) => `${fmt(x * 100, 1)} cm`).join(' / ')}
                    <span className="block text-xs font-normal opacity-80">Lebar pijakan (tread run)</span>
                  </span>
                  <span className="flex flex-wrap items-baseline justify-between gap-x-2 py-1.5">
                    <span>Formula 2R + G = {g.rule.map((x) => `${fmt(x * 100, 1)} cm`).join(' / ')}</span>
                    <span className="whitespace-nowrap">{okRule ? '✓ (60–65 cm)' : '⚠ di luar 60–65 cm'}</span>
                  </span>
                  {g.spiral && <span className="py-1.5">Putaran {fmt(g.spiral.sweep, 0)}°</span>}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Analisis & Validasi</span>
              <div
                className={`rounded-control border px-2.5 py-1.5 text-sm font-semibold ${advice.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`}
                data-testid="stair-advice"
                data-ok={advice.ok ? '1' : '0'}
              >
                {advice.ok ? '✓ ' : '⚠ '}
                {advice.text}
              </div>
            </div>
            </>)}

            {open && (
              <>
                {!view && st.kind === 'LURUS' && (
                  <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-white p-2" data-testid="stair-soffit">
                    <div className="flex flex-wrap items-end gap-2">
                      <label className={`${lbl} min-w-[180px] flex-1`}>
                        Profil bawah tangga (soffit)
                        <select
                          disabled={readOnly}
                          value={soffitOf(st)}
                          onChange={(e) => patch(st.id, { soffit: e.target.value as RabStairSoffit, soffit_t: undefined })}
                          className={field}
                          aria-label="Profil bawah tangga"
                          data-testid="stair-soffit-select"
                        >
                          {(Object.keys(SOFFIT_LABEL) as RabStairSoffit[]).map((k) => (
                            <option key={k} value={k}>
                              {SOFFIT_LABEL[k]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className={lbl}>
                        {soffitOf(st) === 'PLAT_MIRING' || soffitOf(st) === 'ZIGZAG' ? 'Tebal pelat (cm)' : 'Tebal injakan (cm)'}
                        <DraftNumber
                          value={Math.round(soffitT(st) * 1000) / 10}
                          decimals={1}
                          disabled={readOnly}
                          onCommit={(v) => v > 0 && patch(st.id, { soffit_t: v / 100 })}
                          className={`${field} w-20 text-right`}
                          aria-label="Tebal pelat tangga"
                          data-testid="stair-soffit-t"
                        />
                      </label>
                      {(soffitOf(st) === 'BALOK_TENGAH' || soffitOf(st) === 'BALOK_SAMPING') && (
                        <>
                          <label className={lbl}>
                            Balok L (cm)
                            <DraftNumber value={Math.round(soffitBeam(st).bw * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && patch(st.id, { soffit_bw: v / 100 })} className={`${field} w-20 text-right`} aria-label="Lebar balok tangga" />
                          </label>
                          <label className={lbl}>
                            Balok T (cm)
                            <DraftNumber value={Math.round(soffitBeam(st).bh * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v > 0 && patch(st.id, { soffit_bh: v / 100 })} className={`${field} w-20 text-right`} aria-label="Tinggi balok tangga" />
                          </label>
                        </>
                      )}
                    </div>
                    <span className="text-[0.6875rem] text-slate-500" data-testid="stair-soffit-info">
                      {SOFFIT_HINT[soffitOf(st)]} Perkiraan beton ≈ {fmt(stairConcrete(st, floorToFloor(site, st.floor ?? 1, st.height)), 3)} m³ (lihat di Mode 3D).
                    </span>
                    {!readOnly && up != null && (
                      <button type="button" className={`${btnGhostSm} self-start`} onClick={() => attach(st.id)} data-testid="stair-attach-void" title="Geser & putar tangga agar anak tangga teratas menempel ke pinggir void terdekat di lantai atas">
                        Tempel ujung atas ke void {floorName(site, up)}
                      </button>
                    )}
                  </div>
                )}
                {!view && (
                  <label className="inline-flex items-center gap-1.5 rounded-control border border-slate-200 bg-white p-2 text-xs font-semibold text-slate-700" data-testid="stair-plint">
                    <input
                      type="checkbox"
                      checked={st.plint !== 'NONE'}
                      disabled={readOnly}
                      onChange={(e) => patch(st.id, { plint: e.target.checked ? undefined : 'NONE' })}
                      className="h-4 w-4 accent-primary"
                      aria-label="Plint tangga"
                    />
                    Plint tangga
                    <span className="font-normal text-slate-500">· sisi yang menempel dinding: injakan + optrede tiap anak tangga, bordes sepanjang dinding</span>
                  </label>
                )}
                {!view && st.kind !== 'TRAP' && (
                  <RailingBox
                    st={st}
                    readOnly={readOnly}
                    rise={floorToFloor(site, st.floor ?? 1, st.height)}
                    picking={railPicking?.stairId === st.id ? railPicking.railId : null}
                    onPatch={(p) => patch(st.id, p)}
                    onPick={(railId) => onRailPick?.(railId ? { stairId: st.id, railId } : null)}
                  />
                )}
                {st.kind === 'TRAP' && (() => {
                  const ts = trapSegment(st);
                  const q = trapQty(st);
                  const setTs = (p: Partial<RabStairSegment>) => patch(st.id, { segments: [{ ...ts, ...p }] });
                  return (
                    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-white p-2" data-testid="stair-trap">
                      <div className="grid grid-cols-3 gap-2">
                        <label className={lbl}>
                          Anak tangga
                          <select disabled={lock} value={ts.steps} onChange={(e) => setTs({ steps: Number(e.target.value) })} className={field} aria-label="Jumlah anak tangga trap" data-testid="trap-steps">
                            {Array.from({ length: TRAP_MAX_STEPS }, (_, i) => i + 1).map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className={lbl}>
                          Injakan P (cm)
                          <DraftNumber value={Math.round((ts.tread ?? 0.3) * 1000) / 10} decimals={1} disabled={lock} onCommit={(v) => v > 0 && setTs({ tread: v / 100 })} className={`${field} text-right`} aria-label="Injakan trap" />
                        </label>
                        <label className={lbl}>
                          Bahan isi
                          <select disabled={lock} value={st.trap_mat === 'BETON' ? 'BETON' : 'BATA'} onChange={(e) => patch(st.id, { trap_mat: e.target.value as 'BETON' | 'BATA' })} className={field} aria-label="Bahan trap" data-testid="trap-mat">
                            <option value="BATA">Pasangan bata</option>
                            <option value="BETON">Beton</option>
                          </select>
                        </label>
                      </div>
                      <label className={lbl}>
                        Posisi trap di tepi ruangan
                        <select
                          disabled={lock}
                          value={st.trap_mode === 'TERBENAM' ? 'TERBENAM' : 'MENONJOL'}
                          onChange={(e) => patch(st.id, trapModePatch(st, e.target.value === 'TERBENAM'))}
                          className={field}
                          aria-label="Posisi trap"
                          data-testid="trap-mode"
                        >
                          <option value="MENONJOL">Menonjol (blok naik dari lantai)</option>
                          <option value="TERBENAM">Terbenam (lantai ruangan turun seukuran trap)</option>
                        </select>
                      </label>
                      <span className="text-[0.6875rem] text-slate-500" data-testid="trap-info">
                        Tinggi trap {fmt(TRAP_MIN_H * 100, 0)}–{fmt(TRAP_MAX_H * 100, 0)} cm = puncak anak tangga teratas. Tanpa bordes, void & railing. {st.trap_mode === 'TERBENAM' ? 'Terbenam: trap digeser masuk ke ruangan yang lebih tinggi (di balik tepi ruangan), lantai/dak ruangan itu diturunkan seukuran trap (tanpa isi). ' : 'Menonjol: trap berdiri di lantai ruangan bawah, di depan tepi ruangan yang lebih tinggi. '}RAB: isi {q.mat === 'BETON' ? 'beton' : 'pasangan bata'} ≈ {fmt(q.vol, 3)} m³, keramik injakan + optrede ≈ {fmt(q.keramik)} m², plint ikut plint tangga.
                      </span>
                    </div>
                  );
                })()}
                {onLowest && !view && st.kind !== 'TRAP' && (
                  <div className="flex flex-wrap items-end gap-2 rounded-control border border-slate-200 bg-white p-2" data-testid="stair-sloof">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={!!st.sloof}
                        disabled={readOnly}
                        onChange={(e) => patch(st.id, { sloof: e.target.checked || undefined })}
                        className="h-4 w-4 accent-primary"
                        aria-label="Sloof tangga"
                      />
                      Sloof tangga (lantai dasar)
                    </label>
                    {st.sloof && (
                      <>
                        <span className="w-full text-xs text-slate-500">Balok sloof P × L × T di bawah optrede paling bawah.</span>
                        <label className={lbl}>
                          Panjang P (m)
                          <DraftNumber
                            value={stairSloofLen(st)}
                            decimals={2}
                            disabled={readOnly}
                            onCommit={(v) => v > 0 && patch(st.id, { sloof_l: v })}
                            className={`${field} w-20 text-right`}
                            aria-label="Panjang sloof tangga"
                          />
                        </label>
                        <label className={lbl}>
                          Lebar L (cm)
                          <DraftNumber
                            value={Math.round((st.sloof_w ?? structureOf(site).sloof_w) * 1000) / 10}
                            decimals={1}
                            disabled={readOnly}
                            onCommit={(v) => v > 0 && patch(st.id, { sloof_w: v / 100 })}
                            className={`${field} w-20 text-right`}
                            aria-label="Lebar sloof tangga"
                          />
                        </label>
                        <label className={lbl}>
                          Tinggi T (cm)
                          <DraftNumber
                            value={Math.round((st.sloof_h ?? structureOf(site).sloof_h) * 1000) / 10}
                            decimals={1}
                            disabled={readOnly}
                            onCommit={(v) => v > 0 && patch(st.id, { sloof_h: v / 100 })}
                            className={`${field} w-20 text-right`}
                            aria-label="Tinggi sloof tangga"
                          />
                        </label>
                      </>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label className={`${lbl} col-span-2`}>
                    Nama
                    <DraftText value={st.name} disabled={lock} onCommit={(v) => patch(st.id, { name: v || st.name })} className={field} aria-label="Nama tangga" />
                  </label>
                  <label className={lbl}>
                    {st.kind === 'TRAP' ? 'Tinggi trap (cm)' : 'Tinggi lantai–lantai (m)'}
                    {st.kind === 'TRAP' ? (
                      <DraftNumber
                        value={Math.round(st.height * 1000) / 10}
                        decimals={1}
                        disabled={lock}
                        onCommit={(v) => v > 0 && patch(st.id, { height: Math.min(TRAP_MAX_H, Math.max(TRAP_MIN_H, v / 100)) })}
                        className={`${field} text-right`}
                        aria-label="Tinggi trap"
                        data-testid="trap-height"
                      />
                    ) : (
                      <DraftNumber value={st.height} decimals={2} disabled={lock} onCommit={(v) => v > 0 && patch(st.id, { height: v })} className={`${field} text-right`} aria-label="Tinggi lantai ke lantai" />
                    )}
                  </label>
                  <label className={lbl}>
                    {st.kind === 'PUTAR' ? 'Lebar anak tangga (m)' : 'Lebar tangga L (m)'}
                    <DraftNumber value={st.width} decimals={2} disabled={lock} onCommit={(v) => v > 0 && patch(st.id, { width: v })} className={`${field} text-right`} aria-label="Lebar tangga" />
                  </label>
                  <label className={lbl}>
                    Putar (°)
                    <DraftNumber value={Number(st.rot) || 0} decimals={1} disabled={readOnly} onCommit={(v) => patch(st.id, { rot: ((v % 360) + 360) % 360 })} className={`${field} text-right`} aria-label="Putar tangga" />
                  </label>
                  {st.kind !== 'TRAP' && <label className={lbl}>
                    Void dak atas
                    <select
                      disabled={lock}
                      value={st.void === true ? 'Y' : st.void === false ? 'N' : 'A'}
                      onChange={(e) => patch(st.id, { void: e.target.value === 'A' ? undefined : e.target.value === 'Y' })}
                      className={field}
                      aria-label="Void dak"
                    >
                      <option value="A">Otomatis</option>
                      <option value="Y">Ya</option>
                      <option value="N">Tidak</option>
                    </select>
                  </label>}
                  <label className={lbl}>
                    X (m)
                    <DraftNumber value={st.x} decimals={2} disabled={readOnly} onCommit={(v) => patch(st.id, { x: v })} className={`${field} text-right`} aria-label="Posisi X tangga" />
                  </label>
                  <label className={lbl}>
                    Y (m)
                    <DraftNumber value={st.y} decimals={2} disabled={readOnly} onCommit={(v) => patch(st.id, { y: v })} className={`${field} text-right`} aria-label="Posisi Y tangga" />
                  </label>
                  {!readOnly && (
                    <div className="col-span-2 flex flex-wrap items-center gap-1.5 text-xs" data-testid="stair-xy-clip">
                      <button type="button" className={btnGhostSm} onClick={() => setXyClip({ x: Number(st.x) || 0, y: Number(st.y) || 0 })} data-testid="stair-xy-copy">
                        <Copy /> Salin X/Y
                      </button>
                      <button
                        type="button"
                        className={btnGhostSm}
                        disabled={!xyClip}
                        onClick={() => xyClip && patch(st.id, { x: xyClip.x, y: xyClip.y })}
                        data-testid="stair-xy-paste"
                        title={xyClip ? `Tempel X ${fmt(xyClip.x)} · Y ${fmt(xyClip.y)}` : 'Salin X/Y tangga lain dulu'}
                      >
                        <ClipboardPaste /> Tempel X/Y{xyClip ? ` (${fmt(xyClip.x)}; ${fmt(xyClip.y)})` : ''}
                      </button>
                    </div>
                  )}
                </div>

                {st.kind === 'TRAP' ? null : st.kind === 'PUTAR' ? (
                  <div className="grid grid-cols-3 gap-2">
                    <label className={lbl}>
                      Diameter (m)
                      <DraftNumber value={st.diameter ?? 1.9} decimals={2} disabled={lock} onCommit={(v) => v > 0 && patch(st.id, { diameter: v })} className={`${field} text-right`} aria-label="Diameter tangga putar" />
                    </label>
                    <label className={lbl}>
                      Anak tangga
                      <DraftNumber
                        value={st.steps ?? g.treads}
                        disabled={readOnly}
                        onCommit={(v) => patch(st.id, { steps: v > 1 ? Math.round(v) : undefined })}
                        className={`${field} text-right`}
                        aria-label="Jumlah anak tangga putar"
                      />
                    </label>
                    <label className={lbl}>
                      Arah naik
                      <select disabled={lock} value={st.spin || 'CW'} onChange={(e) => patch(st.id, { spin: e.target.value as 'CW' | 'CCW' })} className={field} aria-label="Arah putar">
                        <option value="CW">Searah jarum jam</option>
                        <option value="CCW">Berlawanan</option>
                      </select>
                    </label>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {!lock && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-semibold text-slate-600">Hitung otomatis:</span>
                        {(Object.keys(STAIR_PRESET_LABEL) as StairPreset[]).map((k) => (
                          <button key={k} type="button" className={btnGhostSm} onClick={() => patch(st.id, { segments: autoSegments(st.height, st.width, k) })}>
                            {STAIR_PRESET_LABEL[k]}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="grid grid-cols-[minmax(0,1fr)_repeat(4,minmax(0,3.6rem))_2rem] items-end gap-1 text-[0.6875rem] font-semibold text-slate-500">
                      <span>Rangkaian</span>
                      <span>Jumlah</span>
                      <span>P / panjang (m)</span>
                      <span>L (m)</span>
                      <span>Belok (°)</span>
                      <span />
                      {(st.segments || []).map((sg, i) => (
                        <React.Fragment key={sg.id}>
                          <select
                            disabled={lock}
                            value={sg.kind}
                            onChange={(e) => setSeg(st, i, { kind: e.target.value as RabStairSegment['kind'] })}
                            className={`${field} text-xs`}
                            aria-label={`Jenis rangkaian ${i + 1}`}
                          >
                            <option value="FLIGHT">Anak tangga</option>
                            <option value="BORDES">Bordes</option>
                          </select>
                          {sg.kind === 'FLIGHT' ? (
                            <DraftNumber value={sg.steps ?? 1} disabled={readOnly} onCommit={(v) => setSeg(st, i, { steps: Math.max(view ? 0 : 1, Math.round(v)) })} className={`${field} text-right`} aria-label={`Jumlah anak tangga ${i + 1}`} />
                          ) : (
                            <span className="text-center text-slate-400">–</span>
                          )}
                          <DraftNumber
                            value={sg.kind === 'FLIGHT' ? sg.tread ?? g.goings[0] ?? 0.28 : sg.length ?? sg.width ?? st.width}
                            decimals={2}
                            disabled={lock}
                            onCommit={(v) => setSeg(st, i, sg.kind === 'FLIGHT' ? { tread: v > 0 ? v : undefined } : { length: v > 0 ? v : undefined })}
                            className={`${field} text-right`}
                            aria-label={sg.kind === 'FLIGHT' ? `P anak tangga ${i + 1}` : `Panjang bordes ${i + 1}`}
                          />
                          <DraftNumber value={sg.width ?? st.width} decimals={2} disabled={lock} onCommit={(v) => setSeg(st, i, { width: v > 0 && v !== st.width ? v : undefined })} className={`${field} text-right`} aria-label={`L rangkaian ${i + 1}`} />
                          <DraftNumber value={sg.turn ?? 0} disabled={lock || i === (st.segments || []).length - 1} onCommit={(v) => setSeg(st, i, { turn: v ? Math.max(-180, Math.min(180, v)) : undefined })} className={`${field} text-right`} aria-label={`Belok setelah rangkaian ${i + 1}`} />
                          {!lock ? (
                            <button type="button" aria-label={`Hapus rangkaian ${i + 1}`} className="grid h-9 w-8 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-red-600" onClick={() => delSeg(st, i)}>
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : (
                            <span />
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                    {!lock && (
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" className={btnGhostSm} onClick={() => addSeg(st, 'FLIGHT')}>
                          <Plus /> Anak tangga
                        </button>
                        <button type="button" className={btnGhostSm} onClick={() => addSeg(st, 'BORDES')}>
                          <Plus /> Bordes
                        </button>
                      </div>
                    )}
                    {view && <p className="text-[0.6875rem] font-semibold text-sky-800" data-testid="stair-view-hint">Tangga tampilan: hanya putaran, jumlah anak tangga (boleh 0, winder tetap) dan posisi X/Y yang bisa diubah.</p>}
                    <p className="text-[0.6875rem] text-slate-500">
                      Belok + = kanan, − = kiri. Dua rangkaian anak tangga yang langsung berbelok (tanpa bordes) otomatis disambung anak tangga diagonal (winder). Belok ±180° = tangga U.
                    </p>
                  </div>
                )}
                {!readOnly && (
                  <button type="button" className={`${btnGhostSm} self-start text-red-700`} onClick={() => remove(st.id)}>
                    <Trash2 /> Hapus tangga
                  </button>
                )}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Revisi 3D 17 Des: Railing Tangga — default tidak ada; Tambah (kiri/kanan), Edit (sisi, tinggi, titik tiang), Hapus. */
function RailingBox({
  st,
  readOnly,
  rise,
  picking,
  onPatch,
  onPick,
}: {
  st: RabStair;
  readOnly: boolean;
  rise: number;
  picking: string | null;
  onPatch: (p: Partial<RabStair>) => void;
  onPick: (railId: string | null) => void;
}) {
  const list = st.railings || [];
  const geo = new Map(railingGeom(st, rise).map((g) => [g.id, g]));
  const setRail = (id: string, p: Partial<RabStairRailing>) => onPatch({ railings: list.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const add = (side: RabStairRailing['side']) => {
    const r: RabStairRailing = { id: rabUid(), side, posts: [] };
    onPatch({ railings: [...list, r] });
    onPick(r.id);
  };
  const del = (id: string) => {
    if (picking === id) onPick(null);
    const next = list.filter((r) => r.id !== id);
    onPatch({ railings: next.length ? next : undefined });
  };
  const free = (['KIRI', 'KANAN'] as const).filter((sd) => !list.some((r) => r.side === sd));
  return (
    <div className="flex flex-col gap-2 rounded-control border border-slate-200 bg-white p-2 text-xs" data-testid="stair-railing">
      <span className="font-bold text-slate-800">Railing tangga</span>
      {list.length === 0 && <span className="text-[0.6875rem] text-slate-500">Belum ada railing. Tambah railing lalu klik titik-titik tiangnya di kanvas.</span>}
      {list.map((r) => {
        const g = geo.get(r.id);
        const on = picking === r.id;
        return (
          <div key={r.id} className={`flex flex-col gap-1.5 rounded-control border p-2 ${on ? 'border-amber-400 bg-amber-50' : 'border-slate-200'}`} data-testid="railing-item">
            <div className="flex flex-wrap items-end gap-2">
              <label className={lbl}>
                Sisi
                <select
                  disabled={readOnly}
                  value={r.side}
                  onChange={(e) => setRail(r.id, { side: e.target.value as RabStairRailing['side'] })}
                  className={`${field} w-24`}
                  aria-label="Sisi railing"
                  data-testid="railing-side"
                >
                  <option value="KIRI" disabled={r.side !== 'KIRI' && list.some((x) => x.side === 'KIRI')}>
                    Kiri
                  </option>
                  <option value="KANAN" disabled={r.side !== 'KANAN' && list.some((x) => x.side === 'KANAN')}>
                    Kanan
                  </option>
                </select>
              </label>
              <label className={lbl}>
                Tinggi (cm)
                <DraftNumber
                  value={Math.round((r.h ?? RAIL_H) * 1000) / 10}
                  decimals={1}
                  disabled={readOnly}
                  onCommit={(v) => v > 0 && setRail(r.id, { h: v / 100 })}
                  className={`${field} w-20 text-right`}
                  aria-label="Tinggi railing"
                  data-testid="railing-h"
                />
              </label>
              <span className="pb-2 text-slate-600" data-testid="railing-info">
                {r.posts.length} tiang{g ? ` · pegangan ${fmt(g.len)} m` : r.posts.length === 1 ? ' · butuh ≥ 2 tiang' : ''}
              </span>
            </div>
            {!readOnly && (
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={`${btnGhostSm} ${on ? '!bg-amber-200' : ''}`} onClick={() => onPick(on ? null : r.id)} data-testid="railing-pick">
                  {on ? 'Selesai taruh tiang' : r.posts.length ? 'Edit titik tiang' : 'Taruh tiang di kanvas'}
                </button>
                {r.posts.length > 0 && (
                  <button type="button" className={btnGhostSm} onClick={() => setRail(r.id, { posts: [] })} data-testid="railing-clear">
                    Ulang tiang
                  </button>
                )}
                <button type="button" className={`${btnGhostSm} text-red-700`} onClick={() => del(r.id)} data-testid="railing-del">
                  <Trash2 /> Hapus railing
                </button>
              </div>
            )}
          </div>
        );
      })}
      {!readOnly && free.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {free.map((sd) => (
            <button key={sd} type="button" className={btnGhostSm} onClick={() => add(sd)} data-testid={`railing-add-${sd.toLowerCase()}`}>
              <Plus /> Tambah railing {sd === 'KIRI' ? 'kiri' : 'kanan'}
            </button>
          ))}
        </div>
      )}
      <span className="text-[0.6875rem] text-slate-500">Klik kanvas = tiang di titik itu (tinggi mengikuti injakan). Shift + klik = sudut 45° / 90° / 135° … dari tiang sebelumnya. Pegangan otomatis menyambung antar tiang.</span>
    </div>
  );
}
