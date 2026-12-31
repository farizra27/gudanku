'use client';

/** Besi Tulangan: isi besi & begel tiap jenis kolom, balok & pelat, panjang hak & stek, hasil hitung, dan kebutuhan batang 12 m. */
import { floorName } from '@/lib/rab/rabFloors';
import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { RabColJoin, RabHookStd, RabRebar, RabRebarKind, RabRebarSpec, RabSiteModel, RabStructure } from '@/types/rab';
import { BAR_DIAS, BAR_STOCK, REBAR_KINDS, REBAR_LABEL, REBAR_MIN_N, SIKU_N, barName, begelRange, begelSize, begelUni, colJoinOf, columnBarGroups, coverOf, isColKind, HOOK_STD, kindLengths, REBAR_LEN_DEFAULT, rebarLengths, setHookStd, rebarSpec, rebarSummary, setBegelSize, setColJoin, setRebarLen, setRebarSpec, setSpanGap, rebarPieces, kindText, type Cover, type RebarLengths } from '@/lib/rab/rabRebar';
import { begelByFloor } from '@/lib/rab/rabRebarInfo';
import { isMat, uLap } from '@/lib/rab/rabRebarMat';
import { TOPIAN_T } from '@/lib/rab/rabTopian';
import { LISP_T } from '@/lib/rab/rabLisplang';
import { ringDims } from '@/lib/rab/rabElevation';
import { fmt } from '@/lib/rab/rabRooms';
import { structureOf } from '@/lib/rab/rabStructure';
import { hangW } from '@/lib/rab/rabWallMat';
import { BarPlacer } from './BarPlacer';
import { BegelUniversal } from './BegelUniversal';
import { btnGhostSm, DraftNumber } from './RabUi';

const field =
  'h-11 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-right text-xs tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-[0.6875rem] font-semibold text-slate-600';
const cm = (m: number) => Math.round(m * 1000) / 10;

const LENS: { k: keyof RebarLengths; label: string; min?: number; max: number; join?: RabColJoin }[] = [
  { k: 'anchor', label: 'Anchorage di cakar ayam', min: 15, max: 30 },
  { k: 'stek', label: 'Stek kolom lantai atas', min: 50, max: 100, join: 'DAK' },
  { k: 'stek_roof', label: 'Tekukan ujung atas kolom teratas', max: 200, join: 'DAK' },
  { k: 'kp_beam', label: 'Kolom praktis masuk ke balok induk', min: 15, max: 30 },
  { k: 'kp_out', label: 'Stek kolom praktis di atas balok', min: 50, max: 60 },
  { k: 'cover', label: 'Selimut beton', max: 10 },
];
const JOINS: { v: RabColJoin; label: string; hint: string }[] = [
  { v: 'BALOK', label: 'Ditanam di balok induk', hint: 'Besi kolom bawah berhenti di balok induk. Besi kolom lantai atas mulai dari dalam balok itu, tanpa stek.' },
  { v: 'DAK', label: 'Dipasang di atas dak', hint: 'Besi kolom bawah menembus dak sebagai stek. Besi kolom lantai atas berdiri di atas dak, disambung ke stek itu.' },
];

/** Pilihan panjang hak: 5 cm, isian sendiri, atau rumus SNI menurut diameter besi. */
const HOOKS: { k: 'hook' | 'begel_hook'; std: 'hook_std' | 'begel_std'; label: string; max: number; opts: RabHookStd[] }[] = [
  { k: 'hook', std: 'hook_std', label: 'Hak ujung tulangan', max: 50, opts: ['SNI90', 'SNI180'] },
  { k: 'begel_hook', std: 'begel_std', label: 'Hak begel', max: 20, opts: ['SNI135'] },
];
function HookCard({ site, readOnly, onSave }: { site: RabSiteModel; readOnly: boolean; onSave: (r: RabRebar | undefined) => void }) {
  const L = rebarLengths(site);
  /** Baru memilih "Isi sendiri" sementara angkanya masih 5 cm. */
  const [typing, setTyping] = useState<Record<string, boolean>>({});
  const kinds = REBAR_KINDS.map((k) => ({ s: rebarSpec(site, k), mat: isMat(k) }));
  return (
    <div className="rounded-card border border-slate-200 bg-white px-3 py-2 shadow-sm" data-testid="rebar-hooks">
      <h5 className="text-sm font-semibold text-slate-900">Hak (kait) besi</h5>
      <p className="text-xs text-slate-500">Panjang tekukan di tiap ujung besi. Umumnya kontraktor memakai 5 cm.</p>
      <div className="mt-2 flex flex-col gap-3">
        {HOOKS.map(({ k, std, label, max, opts }) => {
          const cur = site.structure?.rebar?.[std];
          const own = !cur && (typing[k] || Math.abs(L[k] - REBAR_LEN_DEFAULT[k]) > 1e-6);
          const ds = [...new Set(kinds.flatMap(({ s, mat }) => (k === 'hook' ? [s.d] : mat ? [] : [s.begel_d])))].sort((a, b) => a - b);
          return (
            <div key={k} className="flex flex-col gap-1">
              <div className="flex items-end gap-2">
                <label className={`${lbl} flex-1`}>
                  {label}
                  <select
                    className={`${field} !text-left`}
                    disabled={readOnly}
                    value={cur ?? (own ? 'OWN' : 'STD')}
                    onChange={(e) => {
                      const v = e.target.value;
                      setTyping((q) => ({ ...q, [k]: v === 'OWN' }));
                      if (v === 'STD') onSave(setRebarLen(site, k, REBAR_LEN_DEFAULT[k]));
                      else if (v !== 'OWN') onSave(setHookStd(site, k, v as RabHookStd));
                      else if (cur) onSave(setHookStd(site, k, undefined));
                    }}
                    data-testid={`rebar-hook-${k}`}
                  >
                    <option value="STD">5 cm (umum di lapangan)</option>
                    <option value="OWN">Isi sendiri</option>
                    {opts.map((o) => (
                      <option key={o} value={o}>
                        {HOOK_STD[o].label}
                      </option>
                    ))}
                  </select>
                </label>
                {own && (
                  <label className={`${lbl} w-20 shrink-0`}>
                    cm
                    <DraftNumber className={field} decimals={1} disabled={readOnly} value={cm(L[k])} onCommit={(v) => v >= 0 && v <= max && onSave(setRebarLen(site, k, v / 100))} aria-label={`${label} (cm)`} data-testid={`rebar-len-${k}`} />
                  </label>
                )}
              </div>
              {cur && <p className="text-[0.6875rem] tabular-nums text-slate-500">{ds.map((d) => `Ø${d} = ${fmt(cm(HOOK_STD[cur].m(d)))} cm`).join(' · ')}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Ukuran penampang proyek (m): lebar × tinggi. */
function sectionSize(site: RabSiteModel, k: RabRebarKind): { w: number; h: number } {
  const st = structureOf(site);
  // Kolom digambar dengan sisi panjangnya tegak.
  const tall = (a: number, b: number) => ({ w: Math.min(a, b), h: Math.max(a, b) });
  if (k === 'K1') return tall(st.col_size, Number(st.col_l) || st.col_size);
  if (k === 'KP') return tall(st.prac_size, Number(st.prac_l) || st.prac_size);
  if (k === 'SLOOF') return { w: st.sloof_w, h: st.sloof_h };
  if (k === 'INDUK') return { w: st.beam_w, h: st.beam_h };
  if (k === 'RING') return ringDims(st);
  if (k === 'ANAK') return { w: Number(st.anak_w ?? 0.12), h: Number(st.anak_h ?? 0.2) };
  if (k === 'CAKAR') return { w: st.foot_size, h: st.foot_t };
  if (k === 'DAK') return { w: 1, h: st.slab_t };
  if (k === 'TANGGA') return { w: 1, h: 0.12 };
  if (k === 'TOPIAN') return { w: 0.6, h: TOPIAN_T };
  if (k === 'LISPLANG') return { w: 0.6, h: LISP_T };
  return { w: hangW(site), h: Number(st.hang_h) > 0 ? Number(st.hang_h) : 0.15 };
}

/** Potongan topian: tulangan utama di atas, ditambatkan ke balok gantung; besi U di ujung bebas; tulangan bagi di bawahnya. */
function TopianSection({ spec, cover, beam, label }: { spec: RabRebarSpec; cover: number; beam: { w: number; h: number; cover: Cover }; label: string }) {
  const [t, depth] = [TOPIAN_T, 0.8];
  const [r, rb] = [Math.max(spec.d / 1000, 0.007), Math.max(spec.begel_d / 2000, 0.005)];
  const { w, h, cover: [cs, c] } = beam;
  const y = cover + r / 2;
  const lap = uLap(depth);
  const n = Math.floor((depth - 2 * cover) / spec.begel_s + 1e-6) + 1;
  return (
    <svg viewBox={`${-w - 0.02} -0.02 ${w + depth + 0.04} ${h + 0.04}`} className="w-full" role="img" aria-label={label} data-testid="topian-section">
      <path d={`M ${-w} 0 H ${depth} V ${t} H 0 V ${h} H ${-w} Z`} fill="#e2e8f0" stroke="#64748b" strokeWidth={0.004} />
      <rect x={-w + cs} y={c} width={w - 2 * cs} height={h - 2 * c} fill="none" stroke="#0f766e" strokeWidth={0.005} strokeDasharray="0.012 0.008" />
      <path d={`M ${-cs - r * 2} ${h - c - r} H ${-w + cs + r} V ${y} H ${depth - cover}`} fill="none" stroke="#b91c1c" strokeWidth={r} strokeLinejoin="round" />
      <path d={`M ${depth - cover - lap} ${y + r * 0.9} H ${depth - cover} V ${t - cover} H ${depth - cover - lap}`} fill="none" stroke="#7f1d1d" strokeWidth={r * 0.8} strokeLinejoin="round" />
      {Array.from({ length: n }, (_, i) => (
        <circle key={i} cx={depth / 2 + (i - (n - 1) / 2) * spec.begel_s} cy={y + r / 2 + rb} r={rb} fill="#0f766e" />
      ))}
    </svg>
  );
}

/** Potongan pelat: tulangan utama (titik) & tulangan bagi (garis). `cup` = cakar ayam: mangkok + penutup dengan kaki setebal pelat. */
function SlabCrossSection({ w, h, spec, cover, cup, label }: { w: number; h: number; spec: RabRebarSpec; cover: number; cup?: boolean; label: string }) {
  const [r, rb] = [Math.max(spec.d / 2000, 0.005), Math.max(spec.begel_d / 1000, 0.006)];
  const n = Math.max(2, Math.floor((w - 2 * cover) / spec.begel_s + 1e-6) + 1);
  const cupPath = (up: boolean, y: number) => {
    // Kaki mangkok di tepi luar, kaki penutup tepat di dalamnya.
    const x = cover + rb / 2 + (up ? rb * 1.6 : 0);
    const end = up ? h - cover - rb / 2 : cover + rb / 2;
    const hk = Math.min(0.05, w * 0.1);
    return `M ${x + hk} ${end} H ${x} V ${y} H ${w - x} V ${end} H ${w - x - hk}`;
  };
  return (
    <svg viewBox={`-0.02 -0.02 ${w + 0.04} ${h + 0.04}`} className="w-full" role="img" aria-label={label}>
      <rect width={w} height={h} fill="#e2e8f0" stroke="#64748b" strokeWidth={0.004} />
      {Array.from({ length: Math.min(2, Math.max(1, spec.n)) }, (_, l) => {
        const up = l === 1;
        const y = up ? cover + r : h - cover - r;
        const y2 = y + (up ? 1 : -1) * (r + rb / 2);
        return (
          <g key={l}>
            {cup ? (
              <path d={cupPath(up, y2)} fill="none" stroke={up ? '#0369a1' : '#0f766e'} strokeWidth={rb} strokeLinejoin="round" />
            ) : (
              <line x1={cover} x2={w - cover} y1={y2} y2={y2} stroke="#0f766e" strokeWidth={rb} />
            )}
            {Array.from({ length: n }, (_, i) => (
              <circle key={i} cx={w / 2 + (i - (n - 1) / 2) * spec.begel_s} cy={y} r={r} fill="#b91c1c" />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

const DiaSelect = ({ value, ulir, disabled, label, onPick, testId }: { value: number; ulir?: boolean; disabled: boolean; label: string; onPick: (d: number) => void; testId: string }) => (
  <select className={field} disabled={disabled} value={value} onChange={(e) => onPick(Number(e.target.value))} aria-label={label} data-testid={testId}>
    {[...new Set([...BAR_DIAS, value])].sort((a, b) => a - b).map((d) => (
      <option key={d} value={d}>
        {barName(d, ulir)} mm
      </option>
    ))}
  </select>
);

export function RebarSection({ site, readOnly, onChange }: { site: RabSiteModel; readOnly: boolean; onChange: (s: RabStructure) => void }) {
  const sum = useMemo(() => rebarSummary(site), [site]);
  const groups = useMemo(() => columnBarGroups(site), [site]);
  const begel = useMemo(() => begelByFloor(site), [site]);
  /** Kunci elemen yang jarak begelnya dilepas dari pengaturan ini. */
  const ownOf = (k: RabRebarKind) => rebarPieces(site).filter((p) => p.kind === k).flatMap((p) => p.spans.filter((q) => q.own).map((q) => q.key));
  const L = rebarLengths(site);
  const st = structureOf(site);
  const join = colJoinOf(site);
  const save = (rebar: RabRebar | undefined) => {
    const st = { ...structureOf(site), rebar };
    if (!rebar) delete st.rebar;
    onChange(st);
  };
  const set = (k: RabRebarKind, p: Partial<RabRebarSpec>) => save(setRebarSpec(site, k, p));
  /** Jenis yang isian jumlah batangnya baru saja ditolak. */
  const [low, setLow] = useState<{ k: RabRebarKind; i: number } | null>(null);
  const setN = (k: RabRebarKind, v: number, max: number) => {
    const bad = v < REBAR_MIN_N[k];
    setLow((q) => (bad ? { k, i: (q?.i ?? 0) + 1 } : null));
    if (!bad && v <= max) set(k, { n: Math.round(v), at: undefined });
  };
  const setSiku = (v: number) => {
    const ok = v >= SIKU_N[0] && v <= SIKU_N[1];
    setLow((q) => (ok ? null : { k: 'TANGGA', i: (q?.i ?? 0) + 1 }));
    if (ok) set('TANGGA', { siku: Math.round(v) });
  };
  const uni = begelUni(site);
  /** Jenis yang isian ukuran begelnya baru saja ditolak. */
  const [badSize, setBadSize] = useState<{ k: RabRebarKind; i: number; t: string } | null>(null);
  const btg = sum.buy.reduce((a, b) => a + b.batang, 0);
  return (
    <section className="flex flex-col gap-3" data-testid="rebar-section">
      <div>
        <h4 className="text-sm font-bold text-slate-900">Besi Tulangan</h4>
        <p className="text-xs text-slate-500">
          <b className="tabular-nums text-slate-900" data-testid="rebar-total">
            {fmt(sum.kg)} kg
          </b>{' '}
          · ± {btg} batang {BAR_STOCK} m · {fmt(sum.begel_n)} begel.
        </p>
      </div>

      <BegelUniversal site={site} readOnly={readOnly} onSave={save} />

      {begel.length > 0 && (
        <div className="overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm" data-testid="begel-floors">
          <h5 className="px-3 py-2 text-sm font-semibold text-slate-900">Kebutuhan begel per lantai</h5>
          <table className="w-full text-xs tabular-nums">
            {begel.map((g) => (
              <tbody key={g.id} className="border-b border-slate-200 last:border-0" data-testid="begel-floor">
                <tr className="bg-slate-50 font-bold text-slate-900">
                  <th scope="colgroup" className="px-3 py-1.5 text-left">
                    {g.name}
                  </th>
                  <td className="px-3 py-1.5 text-right">{fmt(g.begel)} begel</td>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.kind} className="text-slate-600">
                    <td className="px-3 py-1">
                      {REBAR_LABEL[r.kind]} · {r.n} {isColKind(r.kind) ? 'kolom' : 'ruas'}
                      {r.own > 0 && <span className="ml-1 text-slate-500">({r.own} jarak sendiri)</span>}
                    </td>
                    <td className="px-3 py-1 text-right">{fmt(r.begel)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}

      {REBAR_KINDS.map((k) => {
        const s = rebarSpec(site, k);
        const size = sectionSize(site, k);
        const r = sum.rows.find((x) => x.kind === k);
        const mat = isMat(k);
        const own = mat ? [] : ownOf(k);
        const sec = mat ? 'tulangan bagi' : 'begel';
        const cover = coverOf(site, k);
        const linked = !mat && uni != null && !s.begel_free;
        // Kolom digambar dengan sisi panjang tegak; P × L begel tetap mengikuti P × L kolomnya.
        const [colP, colL] = k === 'K1' ? [st.col_size, Number(st.col_l) || st.col_size] : k === 'KP' ? [st.prac_size, Number(st.prac_l) || st.prac_size] : [0, 0];
        const sides: { label: string; at: 'w' | 'h' }[] = colP > colL ? [{ label: 'P', at: 'h' }, { label: 'L', at: 'w' }] : [{ label: 'P', at: 'w' }, { label: 'L', at: 'h' }];
        const bs = begelSize(size.w, size.h, cover);
        const setSize = (at: 'w' | 'h', v: number) => {
          const [lo, hi] = begelRange(size[at]);
          const ok = v >= lo - 1e-6 && v <= hi + 1e-6;
          setBadSize((q) => (ok ? null : { k, i: (q?.i ?? 0) + 1, t: `Isi ${fmt(cm(lo))} sampai ${fmt(cm(hi))} cm, karena betonnya ${fmt(cm(size[at]))} cm.` }));
          if (ok) save(setBegelSize(site, k, size.w, size.h, { [at]: v }));
        };
        return (
          <details key={k} className="group rounded-card border border-slate-200 bg-white shadow-sm" data-testid={`rebar-${k}`}>
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-2 px-3 py-2">
              <span className="flex-1 text-sm font-semibold text-slate-900">{REBAR_LABEL[k]}</span>
              <span className="text-xs font-bold tabular-nums text-slate-900">{kindText(k, s)}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
              <span className="w-full text-xs tabular-nums text-slate-500" data-testid="rebar-row">
                {r && mat ? `${k === 'DAK' ? '' : `${r.n} buah · `}${r.m2 ? `${fmt(r.m2)} m² · ` : ''}utama ${fmt(r.main_m)} m' · bagi ${fmt(r.begel_m)} m'${r.siku_n ? ` · siku ${fmt(r.siku_n)} buah ${fmt(r.siku_m!)} m'` : ''} · ${fmt(r.kg)} kg` : r ? `${r.n} buah · tulangan ${fmt(r.main_m + r.stek_m)} m' · begel ${fmt(r.begel_n)} buah · ${fmt(r.kg)} kg` : 'Tidak ada di denah'}
              </span>
            </summary>
            <div className="flex flex-col gap-3 border-t border-slate-100 p-3">
              {k === 'TOPIAN' ? (
                <TopianSection spec={s} cover={L.cover} beam={{ ...sectionSize(site, 'GANTUNG'), cover: coverOf(site, 'GANTUNG') }} label={`Potongan ${REBAR_LABEL[k]} ${kindText(k, s)}`} />
              ) : mat ? (
                <SlabCrossSection w={size.w} h={size.h} spec={s} cover={L.cover} cup={k === 'CAKAR'} label={`Potongan ${REBAR_LABEL[k]} ${kindText(k, s)}`} />
              ) : (
                <BarPlacer kind={k} spec={s} w={size.w} h={size.h} cover={cover} readOnly={readOnly} label={`Penampang ${REBAR_LABEL[k]} ${kindText(k, s)}`} onChange={(at) => set(k, at ? { at, n: 4 + at.length } : { at: undefined, n: Math.max(REBAR_MIN_N[k], s.n) })} />
              )}
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                {k !== 'TANGGA' && k !== 'CAKAR' && (
                  <label className={lbl}>
                    {mat ? 'Jumlah lapis (1–2)' : `Batang (min. ${REBAR_MIN_N[k]})`}
                    {/* Isian yang ditolak kembali ke jumlah semula. */}
                    <DraftNumber key={low?.k === k ? low.i : 0} className={field} disabled={readOnly} value={s.n} onCommit={(v) => setN(k, v, mat ? 2 : 40)} data-testid="rebar-n" />
                    {low?.k === k && (
                      <span role="alert" className="font-semibold text-red-700" data-testid="rebar-n-min">
                        {REBAR_LABEL[k]} minimal {REBAR_MIN_N[k]} {mat ? 'lapis' : 'batang'}.
                      </span>
                    )}
                  </label>
                )}
                {k === 'TANGGA' && (
                  <label className={lbl}>
                    Siku per anak tangga ({SIKU_N[0]}–{SIKU_N[1]})
                    <DraftNumber key={low?.k === k ? low.i : 0} className={field} disabled={readOnly} value={s.siku ?? SIKU_N[0]} onCommit={setSiku} data-testid="rebar-siku" />
                    {low?.k === k && (
                      <span role="alert" className="font-semibold text-red-700" data-testid="rebar-siku-err">
                        Tulangan siku {SIKU_N[0]} sampai {SIKU_N[1]} biji per anak tangga.
                      </span>
                    )}
                  </label>
                )}
                <label className={lbl}>
                  {mat ? 'Diameter utama' : 'Diameter'}
                  <DiaSelect value={s.d} ulir={s.ulir} disabled={readOnly} label={`Diameter tulangan ${REBAR_LABEL[k]}`} onPick={(d) => set(k, { d })} testId="rebar-d" />
                </label>
                <label className={lbl}>
                  Diameter {sec}
                  {k === 'TANGGA' ? ' & siku' : ''}
                  <DiaSelect value={s.begel_d} disabled={readOnly || linked} label={`Diameter ${sec} ${REBAR_LABEL[k]}`} onPick={(d) => set(k, { begel_d: d })} testId="rebar-bd" />
                  {linked && <span className="font-medium text-sky-800">Ikut Begel Universal</span>}
                </label>
                <label className={lbl}>
                  {mat ? 'Jarak besi (cm)' : 'Jarak begel (cm)'}
                  <DraftNumber className={field} decimals={1} disabled={readOnly} value={cm(s.begel_s)} onCommit={(v) => v >= 5 && v <= 100 && set(k, { begel_s: v / 100 })} data-testid="rebar-bs" />
                </label>
                {!mat &&
                  sides.map((q) => (
                    <label key={q.label} className={lbl}>
                      Begel {q.label} (cm)
                      <DraftNumber key={badSize?.k === k ? badSize.i : 0} className={field} decimals={1} disabled={readOnly} value={cm(bs[q.at === 'w' ? 0 : 1])} onCommit={(v) => setSize(q.at, v / 100)} data-testid={`rebar-begel-${q.label}`} />
                    </label>
                  ))}
                {badSize?.k === k && (
                  <p role="alert" className="col-span-2 text-[0.6875rem] font-semibold text-red-700" data-testid="rebar-begel-err">
                    {badSize.t}
                  </p>
                )}
                {!mat && (
                  <label className={lbl}>
                    Selimut beton (cm)
                    <DraftNumber className={field} decimals={1} disabled={readOnly} value={cm(cover[0])} onCommit={(v) => v >= 0.5 && v <= 10 && set(k, { cover: v / 100, cover_l: undefined })} data-testid="rebar-cover" />
                    {cover[0] !== cover[1] && <span className="font-medium text-slate-500">Sisi lainnya {fmt(cm(cover[1]))} cm</span>}
                  </label>
                )}
                <label className="col-span-2 flex min-h-[32px] items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" className="h-4 w-4 accent-primary" disabled={readOnly} checked={!!s.ulir} onChange={(e) => set(k, { ulir: e.target.checked })} data-testid="rebar-ulir" />
                  Besi ulir (D). Kosong = polos (Ø)
                </label>
                {!mat && (
                  <div className="col-span-2 flex items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600" data-testid="rebar-own">
                    {own.length ? `${own.length} titik memakai jarak begel sendiri.` : 'Jarak begel ini berlaku untuk semua. Untuk mengubah satu titik saja, nyalakan filter Besi Tulangan lalu klik strukturnya.'}
                    {own.length > 0 && !readOnly && (
                      <button type="button" className={btnGhostSm} onClick={() => save(setSpanGap(site, own, null))} data-testid="rebar-own-reset">
                        Sambungkan lagi
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </details>
        );
      })}

      <fieldset className="rounded-card border border-slate-200 bg-white px-3 py-2 shadow-sm" data-testid="rebar-join">
        <legend className="sr-only">Besi kolom lantai atas</legend>
        <h5 className="text-sm font-semibold text-slate-900">Besi kolom lantai atas</h5>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {JOINS.map((q) => (
            <label
              key={q.v}
              className={`flex min-h-[44px] items-center gap-2 rounded-control border-[1.5px] px-2.5 py-1.5 text-xs font-semibold text-slate-900 ${join === q.v ? 'border-primary bg-primary/10' : 'border-slate-200 bg-white'} ${readOnly ? 'opacity-60' : 'cursor-pointer'}`}
            >
              <input type="radio" name="rebar-join" className="h-4 w-4 shrink-0 accent-primary" disabled={readOnly} checked={join === q.v} onChange={() => save(setColJoin(site, q.v))} data-testid={`rebar-join-${q.v}`} />
              {q.label}
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">{JOINS.find((q) => q.v === join)!.hint}</p>
      </fieldset>

      <HookCard site={site} readOnly={readOnly} onSave={save} />

      <details className="rounded-card border border-slate-200 bg-white px-3 py-2 shadow-sm" data-testid="rebar-lens">
        <summary className="cursor-pointer text-sm font-semibold text-slate-900">Anchorage, stek & selimut (cm)</summary>
        <div className="mt-2 grid grid-cols-2 items-end gap-2">
          {LENS.filter((q) => !q.join || q.join === join).map(({ k, label, min = 0, max }) => (
            <label key={k} className={lbl}>
              {label}
              {min > 0 ? ` (${min}–${max})` : ''}
              <DraftNumber className={field} decimals={1} disabled={readOnly} value={cm(L[k])} onCommit={(v) => v >= min && v <= max && save(setRebarLen(site, k, v / 100))} data-testid={`rebar-len-${k}`} />
            </label>
          ))}
        </div>
      </details>

      {groups.length > 0 && (
        <details className="rounded-card border border-slate-200 bg-white px-3 py-2 shadow-sm" data-testid="rebar-columns">
          <summary className="cursor-pointer text-sm font-semibold text-slate-900">Panjang tulangan tiap kolom</summary>
          <ul className="mt-2 flex flex-col divide-y divide-slate-100 text-xs">
            {groups.map((g, i) => (
              <li key={i} className="py-1.5 tabular-nums" data-testid="rebar-col-row">
                <div className="flex justify-between gap-2 font-semibold text-slate-900">
                  <span>
                    {g.kind === 'K1' ? 'K1' : 'KP'} {floorName(site, g.floor)} · {g.n} kolom
                  </span>
                  <span>
                    {fmt(g.bar)} m · {g.begel} begel
                  </span>
                </div>
                <div className="text-slate-500">{g.parts.map((p) => `${p.label} ${fmt(cm(p.m))}`).join(' + ')} cm</div>
                {g.stek ? (
                  <div className="text-slate-500">
                    Stek terpisah {fmt(cm(g.stek))} cm: hak {fmt(cm(kindLengths(site, g.kind).hook))} + tertanam {fmt(cm(g.bury ?? 0))} + menonjol {fmt(cm(g.stek - kindLengths(site, g.kind).hook - (g.bury ?? 0)))}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      )}

      {sum.buy.length > 0 && (
        <div className="overflow-x-auto rounded-card border border-slate-200 bg-white px-3 py-2 shadow-sm">
          <h5 className="text-sm font-semibold text-slate-900">Kebutuhan besi</h5>
          <table className="mt-1 w-full text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 text-right text-slate-500">
                <th className="py-1 text-left font-semibold">Besi</th>
                <th className="py-1 font-semibold">Panjang</th>
                <th className="py-1 font-semibold">Berat</th>
                <th className="py-1 font-semibold">Batang {BAR_STOCK} m</th>
              </tr>
            </thead>
            <tbody>
              {sum.buy.map((b) => (
                <tr key={`${b.d}${b.ulir}`} className="border-b border-slate-100 text-right last:border-0" data-testid="rebar-buy">
                  <td className="py-1 text-left font-semibold text-slate-900">
                    {barName(b.d, b.ulir)} mm {b.ulir ? 'ulir' : 'polos'}
                  </td>
                  <td className="py-1">{fmt(b.m)} m</td>
                  <td className="py-1">{fmt(b.kg)} kg</td>
                  <td className="py-1 font-bold text-slate-900">{b.batang}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[0.6875rem] text-slate-500">Jumlah batang sudah termasuk sisa potongan. Tulangan yang lebih panjang dari {BAR_STOCK} m disambung dengan lewatan 40 × diameter.</p>
        </div>
      )}
    </section>
  );
}
