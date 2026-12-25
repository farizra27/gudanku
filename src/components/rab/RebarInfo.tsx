'use client';
/** Informasi besi kolom / ruas balok yang diklik: ukuran, begel, hak & anchorage, letak batang, alasan panjangnya, dan jarak begel sendiri. */
import React from 'react';
import { ChevronDown, PencilLine, X } from 'lucide-react';
import type { RabRebar, RabSiteModel } from '@/types/rab';
import { barLayout, BAR_DIAS, barName, begelSize, begelUni, coverAt, REBAR_LABEL, rebarSpec, setSpanDia, setSpanGap } from '@/lib/rab/rabRebar';
import { barsText, elTitle, hookList, partWhy, rebarEl, rebarElKg, sameEls, wallUnder, type RebarEl } from '@/lib/rab/rabRebarInfo';
import { structureOf } from '@/lib/rab/rabStructure';
import { lampField } from './LampCards';
import { DraftNumber } from './RabUi';
import { LinkRow } from './UniversalControls';

const f1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('id-ID');
const cm = (m: number) => f1(m * 100);
const m2 = (m: number) => m.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const box = 'rounded-control border border-slate-200 bg-slate-50 px-2.5 py-1.5';

/** Penampang kecil: beton, begel & tulangan pada ukuran sebenarnya. */
function Section({ site, e }: { site: RabSiteModel; e: RebarEl }) {
  const s = { ...rebarSpec(site, e.kind), begel_d: e.s.d };
  const { w, h } = e.p;
  const cover = coverAt(site, e.kind, w, h);
  const b = Math.max(s.begel_d / 1000, 0.005);
  const [bw, bh] = begelSize(w, h, cover);
  return (
    <svg viewBox={`${-w / 2 - 0.005} ${-h / 2 - 0.005} ${w + 0.01} ${h + 0.01}`} className="h-20 w-16 shrink-0" role="img" aria-label={`Penampang ${REBAR_LABEL[e.kind]}`}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#e2e8f0" stroke="#64748b" strokeWidth={0.003} />
      <rect x={-bw / 2 + b / 2} y={-bh / 2 + b / 2} width={bw - b} height={bh - b} rx={b} fill="none" stroke="#0f766e" strokeWidth={b} />
      {barLayout(e.kind, s, w, h, cover).map(([x, y], i) => (
        <circle key={i} cx={x} cy={-y} r={Math.max(s.d / 2000, 0.006)} fill="#b91c1c" />
      ))}
    </svg>
  );
}

/** Isi informasi; dipakai kartu klik dan panel Edit Kolom / Edit Balok. */
export function RebarInfo({ site, e, readOnly, onSite }: { site: RabSiteModel; e: RebarEl; readOnly: boolean; onSite: (s: RabSiteModel) => void }) {
  const s = rebarSpec(site, e.kind);
  const col = !e.s.b;
  const [bw, bh] = begelSize(e.p.w, e.p.h, coverAt(site, e.kind, e.p.w, e.p.h));
  const under = React.useMemo(() => wallUnder(site, e), [site, e]);
  const same = React.useMemo(() => sameEls(site, e), [site, e]);
  const save = (rebar: RabRebar | undefined) => {
    const st = { ...structureOf(site), rebar };
    if (!rebar) delete st.rebar;
    onSite({ ...site, structure: st });
  };
  const setGap = (keys: string[], gap: number | null) => save(setSpanGap(site, keys, gap));
  const differ = same.filter((q) => q.key !== e.key && (e.s.own ? q.s.s !== e.s.s : q.s.own));
  const kindWord = REBAR_LABEL[e.kind].toLowerCase();
  return (
    <div className="flex flex-col gap-2 text-xs text-slate-700" data-testid="rebar-info" data-key={e.key}>
      <div className="grid grid-cols-2 gap-1.5">
        {[
          [col ? 'Tinggi × P × L' : 'P × L × T', `${m2(e.s.len)} m × ${cm(e.p.w)} × ${cm(e.p.h)} cm`, 'size'],
          ['Kebutuhan begel', `${e.s.begel} buah`, 'begel'],
          ['Ukuran begel', `Ø${e.s.d} · ${cm(bw)} × ${cm(bh)} cm`, 'bsize'],
          ['Berat besi', `${f1(rebarElKg(site, e))} kg`, 'kg'],
        ].map(([l, v, id]) => (
          <div key={id} className={box}>
            <div className="text-slate-600">{l}</div>
            <b className="block text-[0.8125rem] font-bold tabular-nums text-slate-900" data-testid={`rebar-info-${id}`}>
              {v}
            </b>
          </div>
        ))}
      </div>
      <div className={`${box} flex items-center gap-3`}>
        <Section site={site} e={e} />
        <div className="min-w-0 flex-1">
          <div className="text-slate-600">Tulangan utama</div>
          <b className="block text-[0.8125rem] font-bold text-slate-900" data-testid="rebar-info-bars">
            {s.n} batang {barName(s.d, s.ulir)}
          </b>
          <div data-testid="rebar-info-pos">{barsText(site, e.kind)}</div>
          <div className="mt-1 tabular-nums text-slate-600" data-testid="rebar-info-hooks">
            {hookList(site, e).map((q) => `${q.label} ${cm(q.m)} cm`).join(' · ')}
          </div>
        </div>
      </div>

      <div className={`${box} flex flex-col gap-2`}>
        <div className="flex items-center justify-between gap-2">
          <b className="font-semibold text-slate-900">Jarak begel</b>
          {under != null && <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-medium" data-testid="rebar-info-wall">{under ? 'Ada dinding di bawahnya' : 'Menggantung, tanpa dinding'}</span>}
        </div>
        <LinkRow linked={!e.s.own} readOnly={readOnly} text={e.s.own ? 'Diatur sendiri' : `Ikut menu Struktur (${cm(s.begel_s)} cm)`} onChange={(v) => setGap([e.key], v ? null : s.begel_s)} testId="rebar-gap-link" />
        {e.s.own && (
          <label className="flex items-center justify-between gap-2 font-semibold text-slate-600">
            Jarak di {col ? 'kolom' : 'ruas'} ini (cm)
            <DraftNumber value={Math.round(e.s.s * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => v >= 5 && v <= 100 && setGap([e.key], v / 100)} className={`${lampField} !w-24`} aria-label="Jarak begel (cm)" data-testid="rebar-gap" />
          </label>
        )}
        {!readOnly && differ.length > 0 && (
          <button type="button" className="min-h-[36px] rounded-control border border-slate-300 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-50" onClick={() => setGap(same.map((q) => q.key), e.s.own ? e.s.s : null)} data-testid="rebar-gap-same">
            {e.s.own ? 'Samakan ke' : 'Sambungkan juga'} {differ.length} {kindWord} lain{under == null ? '' : under ? ' yang ada dindingnya' : ' yang menggantung'}
          </button>
        )}
      </div>

      <div className={`${box} flex flex-col gap-2`}>
        <b className="font-semibold text-slate-900">Besi begel</b>
        <LinkRow linked={!e.s.own_d} readOnly={readOnly} text={e.s.own_d ? 'Diatur sendiri' : begelUni(site) && !s.begel_free ? `Ikut Begel Universal (Ø${s.begel_d})` : `Ikut menu Struktur (Ø${s.begel_d})`} onChange={(v) => save(setSpanDia(site, [e.key], v ? null : s.begel_d))} testId="rebar-dia-link" />
        {e.s.own_d && (
          <label className="flex items-center justify-between gap-2 font-semibold text-slate-600">
            Diameter di {col ? 'kolom' : 'ruas'} ini
            <select value={e.s.d} disabled={readOnly} onChange={(ev) => save(setSpanDia(site, [e.key], Number(ev.target.value)))} className={`${lampField} !w-28`} aria-label="Diameter begel" data-testid="rebar-dia">
              {[...new Set([...BAR_DIAS, e.s.d])].sort((a, b) => a - b).map((d) => (
                <option key={d} value={d}>
                  Ø{d} mm
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className={box}>
        <div className="flex items-baseline justify-between gap-2">
          <b className="font-semibold text-slate-900">Kenapa panjangnya {m2(e.p.bar)} m per batang</b>
        </div>
        <ul className="mt-1 flex flex-col gap-1" data-testid="rebar-info-why">
          {e.p.parts.map((q, i) => (
            <li key={i} className="flex gap-2">
              <b className="w-16 shrink-0 text-right font-semibold tabular-nums text-slate-900">{cm(q.m)} cm</b>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{q.label}</span>: {partWhy(e, q.label)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Informasi besi yang bisa dilipat, untuk panel bukaan & balok. */
export function RebarMore({ site, e, readOnly, onSite }: { site: RabSiteModel; e: RebarEl | null; readOnly: boolean; onSite: (s: RabSiteModel) => void }) {
  if (!e) return null;
  return (
    <details open className="group rounded-card border border-slate-200 bg-white" data-testid="rebar-more">
      <summary className="flex min-h-[36px] cursor-pointer list-none items-center justify-between gap-2 px-2.5 text-xs font-bold text-slate-900">
        Informasi besi · {REBAR_LABEL[e.kind]}
        <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-slate-100 p-2">
        <RebarInfo site={site} e={e} readOnly={readOnly} onSite={onSite} />
      </div>
    </details>
  );
}

/** Kartu klik: elemen yang bertumpuk di titik yang sama bisa dipilih lewat tab. */
export function RebarInfoCard({ site, keys, sel, readOnly, onSel, onSite, onEdit, onClose }: { site: RabSiteModel; keys: string[]; sel: string; readOnly: boolean; onSel: (key: string) => void; onSite: (s: RabSiteModel) => void; /** Kolom: buka panel ukuran & letaknya. */ onEdit?: () => void; onClose: () => void }) {
  const e = rebarEl(site, sel);
  if (!e) return null;
  const all = keys.flatMap((k) => rebarEl(site, k) ?? []);
  return (
    <div className="flex flex-col gap-2 p-1">
      <div className="flex items-center gap-1">
        <p className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900" data-testid="rebar-info-title">
          {elTitle(site, e)}
        </p>
        <button type="button" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Tutup" onClick={onClose} data-testid="rebar-info-close">
          <X size={16} />
        </button>
      </div>
      {all.length > 1 && (
        <div role="radiogroup" aria-label="Struktur di titik ini" className="flex flex-wrap gap-1 rounded-control border border-slate-200 bg-slate-50 p-0.5">
          {all.map((q) => (
            <button key={q.key} type="button" role="radio" aria-checked={q.key === e.key} onClick={() => onSel(q.key)} className={`min-h-[32px] flex-1 rounded-[6px] px-2 text-xs font-semibold ${q.key === e.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`} data-testid="rebar-info-tab">
              {REBAR_LABEL[q.kind]}
            </button>
          ))}
        </div>
      )}
      <RebarInfo site={site} e={e} readOnly={readOnly} onSite={onSite} />
      {onEdit && !readOnly && (
        <button type="button" className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-control border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={onEdit} data-testid="rebar-info-edit">
          <PencilLine size={14} /> Ubah ukuran & letak kolom
        </button>
      )}
    </div>
  );
}
