'use client';

/** Ruangan & Ukuran: tab Waterproofing, Lapisan Cat, Finishing (parapet, sloof & pondasi) dan Material Bijian. */
import { trueName, type Compass } from '@/lib/rab/rabFacing';
import React, { useMemo } from 'react';
import { ArrowRight, Bath, Brush, Check, ChevronDown, Fence, Info, Lightbulb, PaintRoller, Paintbrush, Square, SunMedium } from 'lucide-react';
import type { RabBaseFinish, RabSiteModel } from '@/types/rab';
import { fmt } from '@/lib/rab/rabRooms';
import { FACADE_LABEL, waterproofSummary, WP_LABEL, WP_TYPE_LABEL, WP_TYPE_OF, type WpItem, type WpKey, type WpType } from '@/lib/rab/rabWaterproof';
import { COAT_LABEL, COAT_MAX, coatsOf, type CoatKey } from '@/lib/rab/rabPaintCoats';
import { BASE_PARTS, BASE_STEPS, baseArea, baseOn, exposedBase, toggleBase } from '@/lib/rab/rabBaseFace';
import { normHex, PAINT_OUT_DEFAULT } from '@/lib/rab/rabPaint';
import { floorName } from '@/lib/rab/rabFloors';
import { ColorField } from './RoomPaintSection';
import { MaterialPieceSection } from './MaterialPieceSection';

interface Props {
  site: RabSiteModel;
  readOnly: boolean;
  save: (next: RabSiteModel) => void;
}

const TABS = [
  { key: 'WP', label: 'Waterproofing' },
  { key: 'CAT', label: 'Lapisan Cat' },
  { key: 'FIN', label: 'Finishing' },
  { key: 'BIJI', label: 'Material Bijian' },
] as const;

const card = 'overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm';
const cap = 'text-xs font-semibold uppercase tracking-wide';
const cols = 'grid grid-cols-1 items-start gap-3 lg:grid-cols-2';
const tile = 'grid h-9 w-9 shrink-0 place-items-center rounded-control bg-[#fdf0c4] text-[#7a5b00] [&_svg]:h-5 [&_svg]:w-5';

const Dark = ({ children, testId }: { children: React.ReactNode; testId?: string }) => (
  <div className="rounded-card border border-white/15 bg-[#141414] p-4 text-[#fff] shadow-sm" data-testid={testId}>
    {children}
  </div>
);
const Bar = ({ a, b }: { a: number; b: number }) => (
  <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-[#3f3f46]" aria-hidden>
    {a > 0 && <span className="bg-[#FAD000]" style={{ flex: `${a} 0 0` }} />}
    {b > 0 && <span className="bg-[#8b8b90]" style={{ flex: `${b} 0 0` }} />}
  </div>
);
const Head = ({ title, right, accent }: { title: string; right?: React.ReactNode; accent?: string }) => (
  <div className="relative flex items-baseline justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
    {accent && <span className={`absolute inset-y-2 left-0 w-1 rounded-r ${accent}`} aria-hidden />}
    <h4 className="min-w-0 text-sm font-bold text-slate-900">{title}</h4>
    <span className="shrink-0 whitespace-nowrap text-sm font-bold tabular-nums text-slate-900">{right}</span>
  </div>
);
const Tip = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => (
  <p className="flex items-start gap-2 rounded-control border border-[#f2dc8a] bg-[#fdf6dc] px-3 py-2 text-xs leading-relaxed text-[#5c4500] [&>svg]:mt-0.5 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0">
    {icon}
    <span>{children}</span>
  </p>
);
/** Pilihan berlabel di dalam kotaknya sendiri. */
function BoxSelect({ label, value, onChange, disabled, testId, children }: { label: string; value: string | number; onChange: (v: string) => void; disabled: boolean; testId: string; children: React.ReactNode }) {
  return (
    <label className="relative flex min-w-0 flex-col justify-between rounded-control border border-slate-200 bg-slate-50 px-3 pb-1.5 pt-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/25">
      <span className="text-xs leading-snug text-slate-500 sm:truncate">{label}</span>
      <select className="!h-7 !min-h-0 w-full min-w-0 cursor-pointer appearance-none truncate !border-0 !bg-transparent bg-none !p-0 !pr-5 !text-sm font-semibold text-slate-900 !shadow-none !outline-none !ring-0" style={{ backgroundImage: 'none' }} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute bottom-2.5 right-3 h-4 w-4 text-slate-500" aria-hidden />
    </label>
  );
}

const WP_ICON: Partial<Record<WpKey, React.ReactNode>> = { KM: <Bath />, BALKON: <Fence />, ROOFTOP: <SunMedium />, DAK_OUT: <Square /> };

function WpList({ site, list, icon }: { site: RabSiteModel; list: WpItem[]; icon?: React.ReactNode }) {
  return (
    <ul className="divide-y divide-slate-100">
      {list.map((x, i) => (
        <li key={i} className="flex items-start gap-3 px-4 py-2.5" data-testid="wp-item">
          {icon && <span className={tile}>{icon}</span>}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-900">
              {x.name} {x.floor != null && <span className="font-normal text-slate-500">· {floorName(site, x.floor)}</span>}
            </span>
            {x.detail && <span className="block text-xs text-slate-500">{x.detail}</span>}
          </span>
          <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900">{fmt(x.v)} m²</span>
        </li>
      ))}
    </ul>
  );
}

/** Daftar panjang (dinding luar, parapet) dilipat dulu; angkanya tetap terlihat. */
function WpFold({ site, title, total, list }: { site: RabSiteModel; title: string; total: number; list: WpItem[] }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900">{title}</span>
          <span className="block truncate text-xs text-slate-500">{list.map((x) => `${x.name} ${fmt(x.v)} m²`).join(' · ')}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900">{fmt(total)} m²</span>
          <span className="inline-flex items-center gap-0.5 text-xs text-slate-500">
            Rincian <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" aria-hidden />
          </span>
        </span>
      </summary>
      <div className="border-t border-slate-100 bg-slate-50/50">
        <WpList site={site} list={list} />
      </div>
    </details>
  );
}

function WaterproofTab({ site, readOnly, save }: Props) {
  const wp = useMemo(() => waterproofSummary(site), [site]);
  const keys = (t: WpType) => (Object.keys(WP_LABEL) as WpKey[]).filter((k) => WP_TYPE_OF[k] === t && wp.by[k] > 0);
  const wet = keys('SIKA');
  const paint = keys('CAT');
  return (
    <div className={cols} data-testid="waterproof-detail">
      <div className="flex min-w-0 flex-col gap-3">
        <Dark>
          <div className="flex items-center justify-between gap-2">
            <span className={`${cap} text-[#a1a1aa]`}>Total Rincian Waterproofing</span>
            <span className="shrink-0 rounded-full bg-[#FAD000] px-2.5 py-0.5 text-xs font-semibold text-[#141414]">Masuk RAB · m²</span>
          </div>
          <div className="mb-3 mt-1 text-3xl font-bold tabular-nums" data-testid="wp-total">
            {fmt(wp.total)} m²
          </div>
          <Bar a={wp.sika} b={wp.cat} />
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#FAD000]" aria-hidden /> 2 Komponen: {fmt(wp.sika)} m²
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#8b8b90]" aria-hidden /> Cat Eksterior: {fmt(wp.cat)} m²
            </span>
          </div>
        </Dark>
        <div className={`${card} flex flex-col gap-3 p-3`}>
          <div className="grid grid-cols-2 gap-2">
            <BoxSelect label="Sisi fasad (tanpa cat waterproofing)" disabled={readOnly} value={site.wp_facade ?? 'S'} onChange={(v) => save({ ...site, wp_facade: v as NonNullable<typeof site.wp_facade> })} testId="wp-facade">
              {Object.entries(FACADE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {k === 'NONE' ? v : trueName(site, k as Compass)}
                </option>
              ))}
            </BoxSelect>
            <BoxSelect label="Naik ke dinding (50–100 cm)" disabled={readOnly} value={Math.round(wp.upstand * 100)} onChange={(v) => save({ ...site, wp_upstand_cm: Number(v) })} testId="wp-upstand">
              {[50, 60, 70, 80, 90, 100].map((v) => (
                <option key={v} value={v}>
                  {v} cm
                </option>
              ))}
            </BoxSelect>
          </div>
          <label className="flex items-center gap-2 border-t border-slate-200 px-1 pt-3 text-sm font-medium text-slate-800" title="Mati = muka luar yang sudah punya baris Cat waterproofing eksterior tidak dihitung lagi di Pengecatan dinding">
            <input type="checkbox" className="h-4 w-4 accent-primary" disabled={readOnly} checked={!!site.wp_paint_both} onChange={(e) => save({ ...site, wp_paint_both: e.target.checked || undefined })} data-testid="wp-paint-both" />
            Muka luar juga memakai cat dinding biasa
          </label>
        </div>
        <Tip icon={<Info />}>
          Sudut dak {fmt(wp.corner)} m&apos;. 2 komponen = lantai + keliling dinding/parapet × tinggi naik; dak rooftop dikurangi void. Cat eksterior = muka luar selain fasad − bukaan, ditambah parapet (2 muka + atas). Masuk ke RAB lewat baris berisi kata &quot;waterproofing&quot; (m²).
        </Tip>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        {wet.length > 0 && (
          <section className={card} data-testid="wp-sika">
            <Head accent="bg-primary" title={WP_TYPE_LABEL.SIKA} right={`${fmt(wp.sika)} m²`} />
            <div className="divide-y divide-slate-100">
              {wet.map((k) => (
                <WpList key={k} site={site} list={wp.items[k]} icon={WP_ICON[k]} />
              ))}
            </div>
          </section>
        )}
        {paint.length > 0 && (
          <section className={card} data-testid="wp-cat">
            <Head accent="bg-slate-900" title={WP_TYPE_LABEL.CAT} right={`${fmt(wp.cat)} m²`} />
            <div className="divide-y divide-slate-100">
              {paint.map((k) => (
                <WpFold key={k} site={site} title={WP_LABEL[k]} total={wp.by[k]} list={wp.items[k]} />
              ))}
            </div>
          </section>
        )}
        {!wet.length && !paint.length && <p className="rounded-card border border-dashed border-slate-300 p-4 text-sm text-slate-500">Belum ada bidang yang perlu waterproofing.</p>}
      </div>
    </div>
  );
}

const COATS: { key: CoatKey; short: string; icon: React.ReactNode; hint?: string }[] = [
  { key: 'ALKALI', short: 'Alkali', icon: <Paintbrush /> },
  { key: 'DINDING', short: 'Dinding', icon: <PaintRoller />, hint: 'Warna cerah: 3–5×' },
  { key: 'PLAFON', short: 'Plafon', icon: <Brush /> },
];
const STEPS = ['Plester', 'Acian', 'Pengamplasan', 'Cat alkali', 'Cat dinding'];

/** Lapisan dinding dari pasangan bata sampai cat, dibuka seperti lembaran. */
const LayerArt = () => {
  const sheets: [string, string, number][] = [
    ['#cfc8b8', '#aaa291', 11],
    ['#dcdad4', '#b9b6ae', 6],
    ['#e9e6dd', '#c9c5ba', 3],
    ['#fbe7a1', '#e3c65c', 2],
    ['#ffffff', '#d8d5cd', 2],
  ];
  return (
    <svg viewBox="0 0 220 112" className="mx-auto h-28 w-full max-w-[18rem]" aria-hidden stroke="#57534e" strokeWidth={1} strokeLinejoin="round">
      {sheets.map(([face, side, t], i) => {
        const x = 34 + i * 30;
        const y = 34 + i * 3;
        return (
          <g key={i}>
            <path d={`M${x} ${y}l-${t} -${t * 0.45}v62l${t} ${t * 0.45}z`} fill={side} />
            <path d={`M${x} ${y}l-${t} -${t * 0.45}l34 -19l${t} ${t * 0.45}z`} fill={side} />
            <path d={`M${x} ${y}l34 -19v62l-34 19z`} fill={face} />
          </g>
        );
      })}
    </svg>
  );
};

function CoatTab({ site, readOnly, save }: Props) {
  const total = COATS.reduce((a, c) => a + coatsOf(site, c.key), 0);
  return (
    <div className={cols} data-testid="paint-coats">
      <div className="flex min-w-0 flex-col gap-3">
        <Dark>
          <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-3">
            <span className={`${cap} text-[#a1a1aa]`}>Profil Lapisan Cat Aktif</span>
            <span className="shrink-0 rounded-full bg-[#FAD000] px-2.5 py-0.5 text-xs font-semibold text-[#141414]">Total {total} lapis</span>
          </div>
          <div className="mt-3 grid grid-cols-3 divide-x divide-white/15 text-center text-xs text-[#a1a1aa]">
            {COATS.map((c) => (
              <div key={c.key}>
                {c.short}
                <b className={`block text-3xl font-bold tabular-nums ${c.key === 'ALKALI' ? 'text-[#FAD000]' : 'text-[#fff]'}`}>{coatsOf(site, c.key)}×</b>
                lapis
              </div>
            ))}
          </div>
        </Dark>
        <section className={card}>
          <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
            <h4 className="text-sm font-bold text-slate-900">Konfigurasi Lapisan</h4>
            <span className="text-xs text-slate-500">Per elemen</span>
          </div>
          <div className="divide-y divide-slate-100">
            {COATS.map((c) => {
              const n = coatsOf(site, c.key);
              return (
                <label key={c.key} className="grid grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,1.2fr)_auto] items-center gap-3 px-4 py-3">
                  <span className={tile}>{c.icon}</span>
                  <span className="text-sm font-semibold text-slate-900">{COAT_LABEL[c.key]}</span>
                  <span className="min-w-0">
                    <span className="flex gap-0.5" aria-hidden>
                      {Array.from({ length: COAT_MAX }, (_, i) => (
                        <span key={i} className={`h-2 flex-1 first:rounded-l-full last:rounded-r-full ${i < n ? 'bg-[#FAD000]' : 'bg-slate-200'}`} />
                      ))}
                    </span>
                    {c.hint && <span className="mt-1 block text-[0.6875rem] text-slate-500">{c.hint}</span>}
                  </span>
                  <select className="!h-9 rounded-full border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900" disabled={readOnly} value={n} onChange={(e) => save({ ...site, paint_coats: { ...site.paint_coats, [c.key]: Number(e.target.value) } })} data-testid={`coats-${c.key}`}>
                    {Array.from({ length: COAT_MAX }, (_, i) => i + 1).map((v) => (
                      <option key={v} value={v}>
                        {v} lapis
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        </section>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <section className={card}>
          <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
            <h4 className="text-sm font-bold text-slate-900">Urutan dinding</h4>
            <span className="text-xs text-slate-500">5 tahap standar</span>
          </div>
          <div className="bg-[#fff] p-3">
            <LayerArt />
          </div>
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-slate-200 px-4 py-3 text-xs font-medium text-slate-800">
            {STEPS.map((s, i) => (
              <li key={s} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className={`grid h-5 w-5 place-items-center rounded-full text-[0.6875rem] font-bold ${i > 2 ? 'bg-[#fde68a] text-[#5c4500]' : 'bg-slate-200 text-slate-700'}`}>{i + 1}</span>
                {s}
                {i < STEPS.length - 1 && <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden />}
              </li>
            ))}
          </ol>
        </section>
        <Tip icon={<Lightbulb />}>Warna cerah seperti putih biasanya 3–5 lapis supaya tidak belang. Jumlah lapis menambah kebutuhan cat dan upah di Lihat Saran (modal); volume m² dan harga penawaran tidak ikut dikali.</Tip>
      </div>
    </div>
  );
}

const FootingArt = () => (
  <svg viewBox="0 0 88 72" className="h-16 w-20 shrink-0" fill="none" stroke="#d4d4d8" strokeWidth={1.4} strokeLinejoin="round" aria-hidden>
    <path d="M34 26V8L62 2v24M34 26h12v20H34zM46 26l28-8M46 46l28-8M26 54h30v10H26zM34 46l-8 8M46 46l10 8" />
    <path d="M36 29h8v6h-8zM36 38h8v6h-8z" stroke="#FAD000" />
    <path d="M4 40h30M46 40l34-9M8 46l5-6M15 46l5-6M22 46l5-6" stroke="#FAD000" />
  </svg>
);

function FinishTab({ site, readOnly, save }: Props) {
  const face = useMemo(() => exposedBase(site), [site]);
  const cur = site.paint_base;
  const counted = cur ? baseArea(site, face) : 0;
  const pct = (v: number) => (face.area > 0 ? Math.round((v / (face.sloof + face.pondasi)) * 100) : 0);
  const areaOf: Partial<Record<RabBaseFinish, number>> = { SLOOF: face.sloof, PONDASI: face.pondasi };
  const box = (on: boolean) => `grid h-5 w-5 shrink-0 place-items-center rounded-[5px] border ${on ? 'border-[#e0b900] bg-[#FAD000] text-[#141414]' : 'border-slate-300 bg-white'}`;
  const chip = (k: RabBaseFinish, nm: string, big: boolean) => {
    const on = baseOn(site, k);
    return (
      <label
        key={k}
        className={`relative flex cursor-pointer items-center gap-2 border-[1.5px] font-semibold focus-within:ring-2 focus-within:ring-primary/40 ${big ? 'rounded-control px-3 py-2.5 text-sm' : 'min-h-[36px] rounded-full px-3 text-xs'} ${on ? 'border-[#ecc94b] bg-[#fdf6dc] text-[#141414]' : 'border-slate-200 bg-white text-slate-600'}`}
      >
        <input type="checkbox" className="absolute inset-0 !h-full !w-full cursor-pointer opacity-0" disabled={readOnly} checked={on} onChange={() => save(toggleBase(site, k))} data-testid={`base-${k}`} />
        <span className={box(on)}>{on && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}</span>
        <span>
          {nm}
          {big && <span className="block text-xs font-normal tabular-nums">{fmt(areaOf[k] ?? 0)} m²</span>}
        </span>
      </label>
    );
  };
  const row = (testId: string, on: boolean, change: (v: boolean) => void, title: string, note: string, noteId?: string) => (
    <label className="flex cursor-pointer items-start gap-3 py-3 first:pt-0 last:pb-0">
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-primary" disabled={readOnly} checked={on} onChange={(e) => change(e.target.checked)} data-testid={testId} />
      <span>
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        <span className="block text-xs text-slate-500" data-testid={noteId}>
          {note}
        </span>
      </span>
    </label>
  );
  return (
    <div className={cols} data-testid="extra-finish">
      <div className="flex min-w-0 flex-col gap-3">
        <Dark>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className={`${cap} block leading-snug text-[#a1a1aa]`}>Finishing Sloof &amp; Pondasi Tampak Luar</span>
              <div className="mt-1 text-3xl font-bold tabular-nums">{fmt(counted)} m²</div>
              <div className="text-xs text-[#FAD000]">
                {face.area > 0 ? `Muka di atas tanah ± ${fmt(face.area)} m² · ${cur ? 'Dihitung di RAB' : 'Belum dihitung di RAB'}` : 'Tidak ada muka yang keluar dari tanah'}
              </div>
            </div>
            <FootingArt />
          </div>
          {face.area > 0 && (
            <div className="mt-3">
              <Bar a={face.sloof} b={face.pondasi} />
              <div className="mt-1.5 flex justify-between gap-2 text-xs tabular-nums">
                <span className="text-[#FAD000]">
                  Sloof {fmt(face.sloof)} m² ({pct(face.sloof)}%)
                </span>
                <span className="text-[#c4c4c8]">
                  Pondasi {fmt(face.pondasi)} m² ({pct(face.pondasi)}%)
                </span>
              </div>
            </div>
          )}
        </Dark>
        <section className={`${card} p-4`}>
          <h4 className={`${cap} mb-3 text-slate-900`}>Cakupan Finishing</h4>
          <div className="divide-y divide-slate-200">
            {row('wp-parapet', !site.wp_parapet_off, (v) => save({ ...site, wp_parapet_off: v ? undefined : true }), 'Parapet & dinding tambahan juga dilapis cat waterproofing eksterior', 'Keduanya selalu diplester, diaci, diamplas, lalu dicat alkali dan cat dinding di dua muka. Parapet juga di bagian atasnya.')}
            {row(
              'paint-base-on',
              !!cur,
              (v) => save({ ...site, paint_base: v ? {} : undefined }),
              'Finishing sloof & pondasi yang tampak dari luar',
              face.area > 0 ? `Muka di atas tanah ± ${fmt(face.area)} m².${cur ? ` Dihitung di RAB: ${fmt(counted)} m².` : ''}` : 'Saat ini tidak ada sloof atau pondasi yang keluar dari tanah di sisi luar.',
              'paint-base-info'
            )}
          </div>
        </section>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        {cur ? (
          <>
            <section className={`${card} flex flex-col gap-3 p-4`}>
              <h4 className={`${cap} text-slate-900`}>Bagian &amp; Pekerjaan</h4>
              <div role="group" aria-label="Bagian">
                <div className="mb-1.5 flex justify-between text-xs text-slate-500">
                  <span>Bagian</span>
                  <span>{BASE_PARTS.filter(([k]) => baseOn(site, k)).length} dipilih</span>
                </div>
                <div className="grid grid-cols-2 gap-2">{BASE_PARTS.map(([k, nm]) => chip(k, nm, true))}</div>
              </div>
              <div role="group" aria-label="Pekerjaan">
                <div className="mb-1.5 flex justify-between text-xs text-slate-500">
                  <span>Pekerjaan</span>
                  <span>{BASE_STEPS.filter(([k]) => baseOn(site, k)).length} tahap aktif</span>
                </div>
                <div className="flex flex-wrap gap-2">{BASE_STEPS.map(([k, nm]) => chip(k, nm, false))}</div>
              </div>
            </section>
            {baseOn(site, 'CAT') && (
              <section className={`${card} flex flex-col gap-2 p-4`}>
                <h4 className={`${cap} text-slate-900`}>Warna Cat Eksterior</h4>
                <span className="text-xs text-slate-500">Kode warna (hex) sloof &amp; pondasi</span>
                <ColorField label="sloof & pondasi" value={cur.color} placeholder={normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT} disabled={readOnly} onChange={(h) => save({ ...site, paint_base: { ...(cur.off ? { off: cur.off } : {}), ...(h ? { color: h } : {}) } })} testId="paint-base" />
              </section>
            )}
          </>
        ) : (
          <p className="rounded-card border border-dashed border-slate-300 p-4 text-sm text-slate-500">Centang &quot;Finishing sloof &amp; pondasi&quot; untuk memilih bagian, pekerjaan, dan warna catnya.</p>
        )}
      </div>
    </div>
  );
}

export function FinishTabs(p: Props) {
  const [tab, setTab] = React.useState<(typeof TABS)[number]['key']>('WP');
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-slate-300 bg-slate-200/70 p-3 sm:p-4" data-testid="finish-tabs">
      <div role="tablist" aria-label="Waterproofing, cat & finishing" className="no-scrollbar flex gap-0.5 self-start overflow-x-auto rounded-full border border-slate-200 bg-white p-1 shadow-sm max-sm:w-full">
        {TABS.map((t) => {
          const on = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(t.key)}
              className={`inline-flex min-h-[36px] shrink-0 grow items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm ${on ? 'bg-[#141414] font-semibold text-[#fff]' : 'text-slate-600 hover:text-slate-900'}`}
              data-testid={`finish-tab-${t.key}`}
            >
              {on && <span className="h-2 w-2 rounded-full bg-primary" aria-hidden />}
              {t.label}
            </button>
          );
        })}
      </div>
      {tab === 'WP' && <WaterproofTab {...p} />}
      {tab === 'CAT' && <CoatTab {...p} />}
      {tab === 'FIN' && <FinishTab {...p} />}
      {tab === 'BIJI' && (
        <div className={`${card} p-4`}>
          <MaterialPieceSection site={p.site} readOnly={p.readOnly} onChange={p.save} />
        </div>
      )}
    </section>
  );
}
