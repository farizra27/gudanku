'use client';
/** Taman & kolam: isian di tab Taman, pegangan di denah, dan pegangan di 3D & tampak. */
import { GRASS_H } from '@/lib/rab/rabGrass';
import React from 'react';
import { ArrowLeftRight, Copy, Trash2 } from 'lucide-react';
import type { LandKind, RabLand, RabSiteModel } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { rabUid } from '@/lib/rab/rabStore';
import { deepLand, deepPool, dropLand, HEIGHT_OF, LAND_INK, LAND_KINDS, LAND_LABEL, LAND_MATS, landById, landDims, landMat, landOf, landRows1, landText, landTop, landWarnings, liftLand, netArea, newLand, POND_D, POND_H, saveLand, setMat } from '@/lib/rab/rabLand';
import { addDot, dotLand, landTouch, dropDot, LAND_SIDES, landLimits, landPoly, landWorld, moveLand, outwardOf, resize, setShape, sideMid, sizeLand, type LandSide } from '@/lib/rab/rabLandGeom';
import { infToggles, POOL_D, POOL_H, poolDims, poolGripU, toggleInf } from '@/lib/rab/rabPool';
import { PLANTS } from '@/lib/rab/rabLandPlants';
import { PoolSheet } from './PoolDataSection';
import { PaletteItem, type ToPlan } from './PaletteDrag';
import { useWindowDrag } from './RosterTools';
import type { WallCam, WallShapeHandle } from './WallShape3D';
import { btnGhostSm, DraftNumber, Toggle } from './RabUi';

/** Yang dipasang dari panel: jenis elemen, dan bahannya bila dipilih. */
export type LandPick = { kind: LandKind; mat?: string };
const BAD = '#b91c1c';
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
const same = (a: RabLand, b: RabLand) => JSON.stringify(a) === JSON.stringify(b);
export function placeLand(site: RabSiteModel, floor: number, p: { x: number; y: number }, k: LandPick): { site: RabSiteModel; id: string } {
  const e = newLand(k.kind, floor, p.x, p.y, rabUid(), k.mat);
  return { site: saveLand(site, moveLand(site, e, e.x, e.y)), id: e.id };
}
const sizeText = (e: RabLand) => (e.kind === 'POHON' ? landText(e) : `${landText(e)} · ${f2(e.w)} × ${f2(e.l)} m`);

// ---------------------------------------------------------------- isian

const lbl = 'flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-600';
const field = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-sm tabular-nums';
const chip = (on: boolean) => `rounded-control border px-2 py-1 text-xs font-semibold ${on ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-slate-600'}`;

const ART: Record<LandKind, string> = {
  RUMPUT: 'M4 30H52M10 30V22M10 30L5 24M10 30L15 24M28 30V18M28 30L22 22M28 30L34 22M46 30V22M46 30L41 24M46 30L51 24',
  PAVING: 'M4 8H52V30H4ZM4 15.3H52M4 22.6H52M20 8V15.3M36 8V15.3M12 15.3V22.6M28 15.3V22.6M44 15.3V22.6M20 22.6V30M36 22.6V30',
  IKAN: 'M28 8C44 8 52 13 52 19.5S44 31 28 31 4 26 4 19.5 12 8 28 8ZM19 20C24 15 31 15 36 20L42 16V24L36 20C31 25 24 25 19 20ZM24 19.4V19.5',
  RENANG: 'M4 9H52V29H4ZM9 9V29M14 9V29M20 16C23 13 26 13 29 16S35 19 38 16 44 13 47 16M20 23C23 20 26 20 29 23S35 26 38 23 44 20 47 23',
  POT: 'M8 18H48V32H8ZM16 18C12 12 14 7 16 6 18 7 20 12 16 18M28 18C24 11 26 5 28 3 30 5 32 11 28 18M40 18C36 12 38 7 40 6 42 7 44 12 40 18',
  POHON: 'M28 33V20M28 24L35 19M28 4C36 4 42 9 42 15S36 23 28 23 14 21 14 15 20 4 28 4Z',
};
function Glyph({ k }: { k: LandKind }) {
  return (
    <svg viewBox="0 0 56 36" className="h-8 w-12" fill="none" stroke={LAND_INK[k]} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ART[k]} />
    </svg>
  );
}
/** Tiga pilihan pot langsung di panel, sisanya diganti lewat isian Bahan. */
const TILES: { key: string; pick: LandPick; label: string; size: { w: number; l: number } }[] = [
  { key: 'RUMPUT', pick: { kind: 'RUMPUT' }, label: 'Rumput', size: { w: 3, l: 2 } },
  { key: 'PAVING', pick: { kind: 'PAVING' }, label: 'Paving', size: { w: 3, l: 1.2 } },
  { key: 'PIJAK', pick: { kind: 'PAVING', mat: 'PIJAK' }, label: 'Batu pijak', size: { w: 3, l: 1.2 } },
  { key: 'POHON', pick: { kind: 'POHON' }, label: 'Pohon', size: { w: 3, l: 3 } },
  { key: 'IKAN', pick: { kind: 'IKAN' }, label: 'Kolam ikan', size: { w: 2, l: 1.4 } },
  { key: 'RENANG', pick: { kind: 'RENANG' }, label: 'Kolam renang', size: { w: 6, l: 3 } },
  { key: 'INFINITY', pick: { kind: 'RENANG', mat: 'INFINITY' }, label: 'Infinity pool', size: { w: 6, l: 3 } },
  { key: 'POT-BATA', pick: { kind: 'POT', mat: 'BATA' }, label: 'Pot bata', size: { w: 1.2, l: 0.4 } },
  { key: 'POT-HEBEL', pick: { kind: 'POT', mat: 'HEBEL' }, label: 'Pot hebel', size: { w: 1.2, l: 0.4 } },
  { key: 'POT-BETON', pick: { kind: 'POT', mat: 'BETON' }, label: 'Pot beton', size: { w: 1.2, l: 0.4 } },
  { key: 'POT-JADI', pick: { kind: 'POT', mat: 'JADI' }, label: 'Pot jadi', size: { w: 0.4, l: 0.4 } },
];
const samePick = (a: LandPick | null, b: LandPick) => !!a && a.kind === b.kind && a.mat === b.mat;

export function LandSection({ site, floor, readOnly, locked, toPlan, pick, selected, onPick, onAim, onDrop, onSelect, onSite }: { site: RabSiteModel; floor: number; readOnly?: boolean; locked?: boolean; toPlan?: ToPlan; pick: LandPick | null; selected: string | null; onPick: (k: LandPick | null) => void; onAim: (a: { pick: LandPick; p: { x: number; y: number } } | null) => void; onDrop: (k: LandPick, p: { x: number; y: number }) => void; onSelect: (id: string | null) => void; onSite: (s: RabSiteModel) => void }) {
  const list = landOf(site, floor);
  const groups = LAND_KINDS.map((k) => [k, list.filter((e) => e.kind === k)] as const).filter(([, l]) => l.length);
  return (
    <div className="flex flex-col gap-2" data-testid="land-section">
      {!readOnly && (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            {TILES.map((t) => (
              <PaletteItem key={t.key} toPlan={toPlan} disabled={locked} testId={`land-preset-${t.key}`} title={`${t.label}: seret ke denah atau 3D`} className={`flex flex-col items-center gap-0.5 rounded-control border px-1 py-1.5 text-center text-xs font-semibold disabled:opacity-60 ${samePick(pick, t.pick) ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} size={t.size} onTap={() => onPick(samePick(pick, t.pick) ? null : t.pick)} onAim={(p) => onAim(p && { pick: t.pick, p: { x: p.x, y: p.y } })} onDrop={(p) => onDrop(t.pick, p)}>
                <Glyph k={t.pick.kind} />
                {t.label}
              </PaletteItem>
            ))}
          </div>
          <span className="text-xs text-slate-500">{pick ? 'Klik di denah untuk memasang.' : 'Seret ke denah atau 3D. Sisi dan sudutnya menempel ke Ruangan dan elemen lain (tahan Shift untuk bebas). Semua yang dipasang di sini masuk Saran RAB, bagian Pekerjaan Taman & Kolam.'}</span>
        </>
      )}
      {!list.length && readOnly && <p className="text-xs text-slate-500">Belum ada taman atau kolam di lantai ini.</p>}
      {groups.map(([k, l]) => (
        <div key={k} className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-slate-700">
            {LAND_LABEL[k]} <span className="font-normal text-slate-500">· {l.length}</span>
          </span>
          {l.map((e) => (
            <div key={e.id} className={`flex flex-col gap-2 rounded-card border p-2.5 ${e.id === selected ? 'border-emerald-500 bg-emerald-50/40' : 'border-slate-200 bg-white'}`} data-testid="land-item" {...(e.id === selected ? { 'data-land-keep': '' } : {})}>
              <button type="button" className="text-left text-sm font-semibold text-slate-900" aria-expanded={e.id === selected} data-testid="land-open" onClick={() => onSelect(e.id === selected ? null : e.id)}>
                {sizeText(e)}
              </button>
              {e.id === selected && <LandFields site={site} e={e} readOnly={readOnly} onSite={onSite} onSelect={onSelect} />}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function LandFields({ site, e, readOnly, onSite, onSelect }: { site: RabSiteModel; e: RabLand; readOnly?: boolean; onSite: (s: RabSiteModel) => void; onSelect: (id: string | null) => void }) {
  const D = landDims(e);
  const warn = landWarnings(site, e);
  const rows = landRows1(site, e);
  const save = (n: RabLand) => onSite(saveLand(site, n));
  const patch = (p: Partial<RabLand>) => save({ ...e, ...p });
  const [lo, hi] = landLimits(e);
  const num = (label: string, value: number, on: (v: number) => void, a: number, b: number, decimals = 0) => (
    <label className={lbl}>
      {label}
      <DraftNumber value={Math.round(value * 100) / 100} decimals={decimals} disabled={readOnly} allowNegative={a < 0} aria-label={label} className={field} onCommit={(v) => on(Math.max(a, Math.min(b, v)))} />
    </label>
  );
  const pick = <T extends string>(label: string, value: T, list: [T, string][], on: (v: T) => void) => (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={label}>
      <span className="w-14 text-[11px] font-semibold text-slate-600">{label}</span>
      {list.map(([v, t]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} disabled={readOnly} className={chip(value === v)} data-testid={`land-${label.toLowerCase()}-${v}`} onClick={() => on(v)}>
          {t}
        </button>
      ))}
    </div>
  );
  const toggle = (label: string, on: boolean, set: (v: boolean) => void, id: string) => (
    <div className="flex items-center justify-between gap-2 text-xs text-slate-700" data-testid={id}>
      <span>{label}</span>
      <Toggle checked={on} disabled={readOnly} label={label} onChange={set} />
    </div>
  );
  const jadi = e.kind === 'POT' && D.mat === 'JADI';
  const pool = poolDims(e);
  const tint = e.kind === 'RENANG' || e.kind === 'POT' || e.kind === 'PAVING' || e.kind === 'RUMPUT';
  return (
    <div className="flex flex-col gap-2" data-testid="land-fields">
      {warn.length > 0 && (
        <ul className="flex flex-col gap-0.5 rounded-control border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900" data-testid="land-warn">
          {warn.map((w) => (
            <li key={w}>{w}.</li>
          ))}
        </ul>
      )}
      {pick(e.kind === 'POHON' ? 'Jenis' : 'Bahan', landMat(e), LAND_MATS[e.kind], (m) => save(setMat(e, m)))}
      {e.kind !== 'POHON' && !jadi && pick('Bentuk', e.shape ?? 'KOTAK', [['KOTAK', 'Kotak'], ['OVAL', 'Oval'], ['BEBAS', 'Titik bebas']], (k) => save(setShape(e, k)))}
      {e.shape === 'BEBAS' && <span className="text-[11px] text-slate-500">Seret titiknya di denah. Klik titik kecil di tengah sisi untuk menambah, klik dua kali titik untuk menghapus.</span>}
      <div className="grid grid-cols-4 gap-1.5">
        {e.kind === 'POHON' || jadi ? num(jadi ? 'Garis tengah (cm)' : 'Tajuk (m)', jadi ? e.w * 100 : e.w, (v) => save(jadi ? { ...e, w: v / 100, l: v / 100 } : resize(e, v, v)), jadi ? 25 : lo, jadi ? 100 : hi, jadi ? 0 : 2) : (
          <>
            {num('Panjang (m)', e.w, (v) => save(resize(e, v, e.l)), lo, hi, 2)}
            {num('Lebar (m)', e.l, (v) => save(resize(e, e.w, v)), lo, hi, 2)}
          </>
        )}
        {e.kind === 'POT' && num('Tinggi (cm)', D.h * 100, (v) => patch({ h: v / 100 }), HEIGHT_OF.POT[0] * 100, HEIGHT_OF.POT[1] * 100)}
        {e.kind === 'POHON' && num('Tinggi (m)', D.h, (h) => patch({ h }), ...HEIGHT_OF.POHON, 2)}
        {e.kind === 'IKAN' && num('Dalam (cm)', D.d * 100, (v) => patch({ d: v / 100 }), POND_D[0] * 100, POND_D[1] * 100)}
        {e.kind === 'IKAN' && num('Bibir (cm)', D.h * 100, (v) => patch({ h: v / 100 }), POND_H[0] * 100, POND_H[1] * 100)}
        {e.kind === 'RENANG' && num('Dangkal (m)', pool.d, (d) => patch({ d }), ...POOL_D, 2)}
        {e.kind === 'RENANG' && num('Dalam (m)', pool.d2, (d2) => patch({ d2 }), ...POOL_D, 2)}
        {e.kind === 'RENANG' && num('Bibir (cm)', pool.h * 100, (v) => patch({ h: v / 100 }), POOL_H[0] * 100, POOL_H[1] * 100)}
        {e.kind === 'RENANG' && num('Lampu (titik)', pool.lights, (v) => patch({ lights: Math.round(v) || undefined }), 0, 24)}
        {e.kind !== 'POHON' && !jadi && num('Putar (°)', e.rot ?? 0, (rot) => patch({ rot: rot || undefined }), -360, 360)}
        {(e.kind === 'IKAN' || e.kind === 'RENANG' || (e.kind === 'POT' && !jadi)) && num('Dinding (cm)', D.t * 100, (v) => patch({ t: v / 100 }), 5, 40, 1)}
        {e.kind === 'RUMPUT' && num('Tinggi rumput (cm)', D.h * 100, (v) => patch({ h: v / 100 }), GRASS_H[0] * 100, GRASS_H[1] * 100, 1)}
        {e.kind === 'RUMPUT' && D.mat !== 'SINTETIS' && num('Tanah (cm)', D.t * 100, (v) => patch({ t: v / 100 }), 0, 60)}
      </div>
      {e.kind === 'PAVING' && D.mat !== 'PIJAK' && toggle('Kanstin di tepi', !!e.edge, (v) => patch({ edge: v || undefined }), 'land-edge')}
      {e.kind === 'IKAN' && toggle('Pompa & filter', e.pump !== false, (v) => patch({ pump: v ? undefined : false }), 'land-pump')}
      {e.kind === 'IKAN' && toggle('Air mancur', !!e.jet, (v) => patch({ jet: v || undefined }), 'land-jet')}
      {e.kind === 'RENANG' && (
        <>
          {e.shape !== 'OVAL' && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Sisi infinity">
              <span className="w-14 text-[11px] font-semibold text-slate-600">Infinity</span>
              {infToggles(e).map(({ i, label }) => (
                <button key={i} type="button" aria-pressed={pool.inf.includes(i)} disabled={readOnly} className={chip(pool.inf.includes(i))} data-testid={`land-inf-chip-${i}`} onClick={() => save(toggleInf(e, i))}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {e.shape !== 'OVAL' && <span className="text-[11px] text-slate-500">Air melimpah di sisi yang dipilih. Bisa juga klik tanda gelombang di denah.</span>}
          {toggle('Tangga di sisi dangkal', e.steps !== false, (v) => patch({ steps: v ? undefined : false }), 'land-steps')}
          {toggle('Bangku di dalam air', !!e.bench, (v) => patch({ bench: v || undefined }), 'land-bench')}
          {toggle('Tangga stainless di sisi dalam', !!e.ladder, (v) => patch({ ladder: v || undefined }), 'land-ladder')}
          {toggle('Pompa & filter', e.pump !== false, (v) => patch({ pump: v ? undefined : false }), 'land-pump')}
          {!readOnly && (
            <button type="button" className={`${btnGhostSm} self-start`} data-testid="land-rev" onClick={() => patch({ rev: !e.rev || undefined })}>
              <ArrowLeftRight /> Tukar sisi dangkal & dalam
            </button>
          )}
        </>
      )}
      {e.kind === 'POT' && !jadi && D.mat !== 'BATU_KALI' && pick('Luar', D.finish, [['PLESTER', 'Plester + cat'], ['EKSPOS', 'Ekspos'], ['BATU_ALAM', 'Batu alam']], (finish) => patch({ finish }))}
      {e.kind === 'POT' && pick('Isi', D.plant, [...Object.entries(PLANTS).map(([k, v]): [string, string] => [k, v.label]), ['KOSONG', 'Kosong']], (plant) => patch({ plant, gap: undefined }))}
      {e.kind === 'POT' && D.plant !== 'KOSONG' && <div className="w-32">{num('Jarak tanam (cm)', D.gap * 100, (v) => patch({ gap: v / 100 }), 10, 200)}</div>}
      {tint && (
        <label className="flex items-center gap-2 text-xs text-slate-700">
          <span className="w-14 text-[11px] font-semibold text-slate-600">Warna</span>
          <input type="color" disabled={readOnly} value={e.color ?? '#c8c2b4'} aria-label="Warna" className="h-7 w-10 rounded border border-slate-200 bg-white" onChange={(ev) => patch({ color: ev.target.value })} />
          {e.color && !readOnly && (
            <button type="button" className={chip(false)} onClick={() => patch({ color: undefined })}>
              Bawaan
            </button>
          )}
        </label>
      )}
      {(e.kind === 'RUMPUT' || e.kind === 'PAVING') && <span className="text-[11px] text-slate-500" data-testid="land-net">Luas bersih {f2(netArea(site, e))} m².</span>}
      {e.kind === 'RENANG' && (
        <details className="text-[11px] text-slate-600" data-testid="land-pool-data">
          <summary className="cursor-pointer font-semibold">Data struktur, waterproofing & keramik</summary>
          <div className="mt-2">
            <PoolSheet site={site} e={e} readOnly={readOnly} compact onSite={onSite} />
          </div>
        </details>
      )}
      <details className="text-[11px] text-slate-600" data-testid="land-rows">
        <summary className="cursor-pointer font-semibold">Masuk RAB: {rows.length} pekerjaan</summary>
        <ul className="mt-1 flex flex-col gap-0.5">
          {rows.map((r) => (
            <li key={r.name} className="flex justify-between gap-2">
              <span>{r.name}</span>
              <span className="shrink-0 tabular-nums">
                {f2(r.volume)} {r.unit}
              </span>
            </li>
          ))}
        </ul>
        {(e.kind === 'IKAN' || e.kind === 'RENANG' || e.kind === 'POT') && <p className="mt-1 text-slate-500">Tebal dan besinya bawaan, bukan hasil hitungan struktur.</p>}
      </details>
      {!readOnly && (
        <div className="flex gap-1.5">
          <button type="button" className={btnGhostSm} data-testid="land-copy" onClick={() => { const n = { ...e, id: rabUid(), x: e.x + 0.4, y: e.y + 0.4, unit_k: undefined }; onSite(saveLand(site, n)); onSelect(n.id); }}>
            <Copy /> Gandakan
          </button>
          <button type="button" className={`${btnGhostSm} !text-red-600`} data-testid="land-del" onClick={() => { onSite(dropLand(site, e.id)); onSelect(null); }}>
            <Trash2 /> Hapus
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- denah

type M2 = LandSide | 'ROT' | 'body' | `dot${number}`;
/** Urutan gambar & klik: hamparan paling bawah, pohon paling atas. */
const ORDER: Record<LandKind, number> = { RUMPUT: 0, PAVING: 1, IKAN: 2, RENANG: 2, POT: 3, POHON: 4 };
const FILL: Record<LandKind, number> = { RUMPUT: 0.16, PAVING: 0.18, IKAN: 0.3, RENANG: 0.3, POT: 0.18, POHON: 0.12 };
const flat = (k: LandKind) => k === 'RUMPUT' || k === 'PAVING';

export function LandCanvas({ site, floor, selected, pick, aim, toWorld, k, disabled, readOnly, onSelect, onPlace, onSite }: { site: RabSiteModel; floor: number; selected: string | null; pick: LandPick | null; aim: { x: number; y: number } | null; toWorld: (x: number, y: number) => { x: number; y: number }; k: number; disabled?: boolean; readOnly?: boolean; onSelect: (id: string) => void; onPlace: (p: { x: number; y: number }) => void; onSite: (s: RabSiteModel) => void }) {
  const [live, setLive] = React.useState<{ m: M2; g: [number, number]; from: RabLand; cur: RabLand } | null>(null);
  const ref = React.useRef(live);
  const [hover, setHover] = React.useState<{ x: number; y: number } | null>(null);
  const put = (l: typeof live) => {
    ref.current = l;
    setLive(l);
  };
  useWindowDrag(
    !!live,
    (ev) => {
      const l = ref.current;
      if (!l) return;
      const w = toWorld(ev.clientX, ev.clientY);
      const [e, free] = [l.from, ev.shiftKey];
      let cur: RabLand = l.cur;
      if (l.m === 'ROT') {
        const a = (Math.atan2(w.y - e.y, w.x - e.x) * 180) / Math.PI + 90;
        const s = free ? 1 : 15;
        cur = { ...e, rot: ((Math.round(a / s) * s) % 360 + 360) % 360 || undefined };
      } else if (l.m === 'body') cur = moveLand(site, e, e.x + w.x - l.g[0], e.y + w.y - l.g[1], free);
      else if (typeof l.m === 'string') cur = dotLand(e, Number(l.m.slice(3)), w.x, w.y, free, site) ?? l.cur;
      else {
        const o = outwardOf(e, l.m);
        cur = sizeLand(site, e, l.m, (w.x - l.g[0]) * o[0] + (w.y - l.g[1]) * o[1], free);
      }
      put({ ...l, cur });
    },
    () => {
      const l = ref.current;
      put(null);
      if (l && !same(l.cur, l.from)) onSite(saveLand(site, l.cur));
    },
    () => put(null),
  );
  const at = aim ?? (pick ? hover : null);
  const touch = React.useMemo(() => (live && live.m !== 'ROT' ? landTouch(site, live.cur) : null), [site, live]);
  const ghost = React.useMemo(() => {
    if (!at || !pick) return null;
    const e = newLand(pick.kind, floor, at.x, at.y, 'ghost', pick.mat);
    return moveLand(site, e, e.x, e.y);
  }, [site, floor, at, pick]);
  const start = (e: RabLand, h: M2) => (ev: React.PointerEvent) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    if (e.id !== selected) return onSelect(e.id);
    if (readOnly) return;
    const w = toWorld(ev.clientX, ev.clientY);
    put({ m: h, g: [w.x, w.y], from: e, cur: e });
  };
  const R = 0.09 * k;
  const pts = (l: Pt[]) => l.map((c) => c.join(',')).join(' ');
  const list = [...landOf(site, floor)].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  const sel = list.find((e) => e.id === selected);
  const draw = (m0: RabLand) => {
    const e = live?.from.id === m0.id ? live.cur : m0;
    const P = landPoly(e);
    const c = LAND_INK[e.kind];
    if (m0.id !== selected)
      return (
        <g key={m0.id}>
          <polygon points={pts(P)} fill={e.color && !readOnly ? e.color : c} fillOpacity={FILL[e.kind]} pointerEvents="none" />
          {/* Hamparan dipilih dari tepi & tulisannya, supaya benda di atasnya tetap mudah diklik. */}
          {flat(e.kind) ? (
            <g className="cursor-pointer" data-testid="land-hit" data-kind={e.kind} onPointerDown={start(m0, 'body')}>
              <polygon points={pts(P)} fill="none" stroke="transparent" strokeWidth={0.22 * k} pointerEvents="stroke" />
              <rect x={e.x - 0.7 * k} y={e.y - 0.2 * k} width={1.4 * k} height={0.28 * k} fill="transparent" />
            </g>
          ) : (
            <polygon points={pts(P)} fill="transparent" stroke="transparent" strokeWidth={0.06 * k} className="cursor-pointer" data-testid="land-hit" data-kind={e.kind} onPointerDown={start(m0, 'body')} />
          )}
        </g>
      );
    const warn = live ? [] : landWarnings(site, m0);
    const ink = warn.length ? BAD : c;
    const low = Math.max(...P.map((p) => p[1]));
    const [t, r] = [landWorld(e, 0, -e.l / 2), landWorld(e, 0, -e.l / 2 - 0.42 * k)];
    const free = e.shape === 'BEBAS' && e.pts;
    const round = e.kind === 'POHON' || (e.kind === 'POT' && landMat(e) === 'JADI');
    return (
      <g key={m0.id} data-testid="land-sel" data-bad={warn.length ? 1 : 0}>
        <polygon points={pts(P)} fill={c} fillOpacity={live ? 0.4 : 0.28} stroke={ink} strokeWidth={0.03 * k} className="cursor-move" data-testid="land-body" onPointerDown={start(m0, 'body')} />
        <text x={e.x} y={low + 0.34 * k} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" fill={ink} stroke="#fff" strokeWidth={0.035 * k} paintOrder="stroke" pointerEvents="none" data-testid="land-label">
          {live?.m === 'ROT' ? `${e.rot || 0}°` : `${sizeText(e)}${warn.length ? ` · ${warn.length} peringatan` : ''}`}
        </text>
        {!readOnly && !disabled && (
          <>
            {!round && (
              <>
                <line x1={t[0]} y1={t[1]} x2={r[0]} y2={r[1]} stroke={c} strokeWidth={0.015 * k} pointerEvents="none" />
                <circle cx={r[0]} cy={r[1]} r={R} fill={live?.m === 'ROT' ? '#facc15' : '#ecfdf5'} stroke={c} strokeWidth={0.03 * k} className="cursor-grab" data-testid="land-rot" aria-label="Putar" onPointerDown={start(m0, 'ROT')} />
              </>
            )}
            {!free &&
              !(e.kind === 'POT' && round) &&
              LAND_SIDES.map((s) => {
                const p = sideMid(e, s);
                return <circle key={s} cx={p[0]} cy={p[1]} r={R} fill={live?.m === s ? '#facc15' : '#fff'} stroke={c} strokeWidth={0.03 * k} className="cursor-pointer" data-testid={`land-grip-${s}`} aria-label="Tarik sisi" onPointerDown={start(m0, s)} />;
              })}
            {e.kind === 'RENANG' &&
              !live &&
              infToggles(e).map(({ i, at }) => {
                const on = (e.inf || []).includes(i);
                const [x, y] = landWorld(e, at[0], at[1]);
                const r = R * 1.15;
                return (
                  <g key={`inf${i}`} className="cursor-pointer" data-testid={`land-inf-${i}`} aria-label={on ? 'Lepas sisi infinity' : 'Jadikan sisi infinity'} onPointerDown={(ev) => { if (ev.button !== 0) return; ev.stopPropagation(); onSite(saveLand(site, toggleInf(m0, i))); }}>
                    <rect x={x - r} y={y - r} width={2 * r} height={2 * r} rx={r * 0.4} fill={on ? c : '#fff'} stroke={c} strokeWidth={0.018 * k} />
                    <path d={`M${x - r * 0.65} ${y - r * 0.2}q${r * 0.33} ${-r * 0.45} ${r * 0.65} 0t${r * 0.65} 0M${x - r * 0.65} ${y + r * 0.35}q${r * 0.33} ${-r * 0.45} ${r * 0.65} 0t${r * 0.65} 0`} fill="none" stroke={on ? '#fff' : c} strokeWidth={0.02 * k} />
                  </g>
                );
              })}
            {free &&
              P.map((p, i) => {
                const q = P[(i + 1) % P.length];
                return (
                  <React.Fragment key={i}>
                    <circle cx={(p[0] + q[0]) / 2} cy={(p[1] + q[1]) / 2} r={R * 0.55} fill="#d1fae5" stroke={c} strokeWidth={0.018 * k} className="cursor-copy" data-testid={`land-add-${i}`} aria-label="Tambah titik" onPointerDown={(ev) => { if (ev.button !== 0) return; ev.stopPropagation(); onSite(saveLand(site, addDot(m0, i))); }} />
                    <circle cx={p[0]} cy={p[1]} r={R} fill={live?.m === `dot${i}` ? '#facc15' : '#fff'} stroke={c} strokeWidth={0.03 * k} className="cursor-move" data-testid={`land-dot-${i}`} aria-label={`Titik ${i + 1}`} onPointerDown={start(m0, `dot${i}`)} onDoubleClick={(ev) => { ev.stopPropagation(); onSite(saveLand(site, dropDot(m0, i))); }} />
                  </React.Fragment>
                );
              })}
          </>
        )}
      </g>
    );
  };
  return (
    <g data-testid="land-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {list.filter((e) => e.id !== selected).map(draw)}
      {sel && draw(sel)}
      {/* 29 Des: sisi & sudut yang sedang menempel. */}
      {touch && (
        <g pointerEvents="none" data-testid="land-touch">
          {touch.lines.map(([a, b], i) => (
            <line key={`l${i}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#facc15" strokeWidth={0.06 * k} strokeLinecap="round" />
          ))}
          {touch.dots.map((p, i) => (
            <circle key={`d${i}`} cx={p[0]} cy={p[1]} r={0.07 * k} fill="#facc15" stroke="#713f12" strokeWidth={0.015 * k} />
          ))}
        </g>
      )}
      {ghost && <polygon points={pts(landPoly(ghost))} fill={LAND_INK[ghost.kind]} fillOpacity={0.25} stroke={LAND_INK[ghost.kind]} strokeWidth={0.02 * k} strokeDasharray={`${0.1 * k} ${0.06 * k}`} pointerEvents="none" data-testid="land-ghost" />}
      {pick && !aim && !readOnly && (
        <rect
          x={-500}
          y={-500}
          width={1000}
          height={1000}
          fill="transparent"
          className="cursor-copy"
          data-testid="land-place"
          onPointerMove={(e) => setHover(toWorld(e.clientX, e.clientY))}
          onPointerLeave={() => setHover(null)}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            onPlace(toWorld(e.clientX, e.clientY));
            setHover(null);
          }}
        />
      )}
    </g>
  );
}

// ---------------------------------------------------------------- 3D & tampak

type V3 = [number, number, number];
/** Jarak di sepanjang garis P + t·v yang paling dekat dengan sinar kursor. */
function onAxis(r: { o: V3; d: V3 }, P: V3, v: V3): number | null {
  const L = Math.hypot(...r.d) || 1;
  const d = r.d.map((x) => x / L);
  const w = [P[0] - r.o[0], P[1] - r.o[1], P[2] - r.o[2]];
  const b = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
  if (1 - b * b < 0.02) return null;
  return (b * (d[0] * w[0] + d[1] * w[1] + d[2] * w[2]) - (v[0] * w[0] + v[1] * w[1] + v[2] * w[2])) / (1 - b * b);
}

export const Land3D = React.forwardRef<WallShapeHandle, { site: RabSiteModel; id: string; mobile?: boolean; onSite: (s: RabSiteModel) => void; requestDraw: () => void }>(function Land3D({ site, id, mobile, onSite, requestDraw }, ref) {
  type M = LandSide | 'H' | 'D' | 'E' | 'body' | `dot${number}`;
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [live, setLive] = React.useState<{ m: M; g: number[]; from: RabLand; cur: RabLand } | null>(null);
  const liveRef = React.useRef(live);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, id]);
  const svgRef = React.useRef<SVGSVGElement>(null);
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, []);
  const put = (l: typeof live) => {
    liveRef.current = l;
    setLive(l);
  };
  const e0 = landById(site, id);
  /** Muka tanah / lantai di bawahnya; tetap selama diseret. */
  const Z0 = React.useMemo(() => (e0 ? landTop(site, e0) : null), [site, e0]);
  const lv = (e: RabLand) => {
    const D = landDims(e);
    const z = Z0?.z ?? 0;
    const top = z + (flat(e.kind) ? 0.05 : D.h);
    return { z, top, bot: e.kind === 'IKAN' || e.kind === 'RENANG' ? top - D.d : z };
  };
  /** Titik pegangan kedalaman: di tengah (kolam ikan) atau di sisi dalam / dangkal (kolam renang). */
  const depthAt = (e: RabLand, h: 'D' | 'E'): [number, number, number] => {
    const { top, bot } = lv(e);
    if (e.kind !== 'RENANG') return [e.x, e.y, bot];
    const p = poolDims(e);
    return [...landWorld(e, poolGripU(e, h === 'D'), 0), top - (h === 'D' ? p.d2 : p.d)];
  };
  const read = (ev: { clientX: number; clientY: number }, h: M, e: RabLand): number[] | null => {
    if (!cam) return null;
    const r = cam.ray(ev.clientX, ev.clientY);
    const { top, bot } = lv(e);
    if (h === 'H' || h === 'D' || h === 'E') {
      const t = onAxis(r, h === 'H' ? [e.x, e.y, top] : depthAt(e, h), [0, 0, 1]);
      return t == null ? null : [t];
    }
    // Pohon ditarik & digeser setinggi mata tangannya: tajuk di tengah, batang di tanah.
    const zb = e.kind === 'POHON' ? (h === 'body' ? bot : top * 0.4 + bot * 0.6) : top;
    if (typeof h === 'number') {
      const o = outwardOf(e, h);
      const t = onAxis(r, [e.x, e.y, zb], [o[0], o[1], 0]);
      return t == null ? null : [t];
    }
    if (cam.flat) {
      const c: Pt = [e.x, e.y];
      const x = onAxis(r, [c[0], c[1], zb], [1, 0, 0]);
      const y = onAxis(r, [c[0], c[1], zb], [0, 1, 0]);
      return x == null && y == null ? null : [c[0] + (x ?? 0), c[1] + (y ?? 0)];
    }
    if (Math.abs(r.d[2]) < 1e-6) return null;
    const t = (zb - r.o[2]) / r.d[2];
    return t > 0 && t < 400 ? [r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t] : null;
  };
  useWindowDrag(
    !!live,
    (ev) => {
      const l = liveRef.current;
      const v = l && read(ev, l.m, l.from);
      if (!l || !v) return;
      const [e, free] = [l.from, ev.shiftKey];
      const D = landDims(e);
      const d = v.map((x, i) => x - l.g[i]);
      let cur = l.cur;
      if (l.m === 'H') cur = liftLand(e, D.h + d[0], free);
      else if (e.kind === 'RENANG' && (l.m === 'D' || l.m === 'E')) cur = deepPool(e, l.m === 'D', (l.m === 'D' ? poolDims(e).d2 : poolDims(e).d) - d[0], free);
      else if (l.m === 'D') cur = deepLand(e, D.d - d[0], free);
      else if (l.m === 'body') cur = moveLand(site, e, e.x + d[0], e.y + d[1], free);
      else if (typeof l.m === 'number') cur = sizeLand(site, e, l.m, d[0], free);
      else cur = dotLand(e, Number(l.m.slice(3)), v[0], v[1], free, site) ?? l.cur;
      put({ ...l, cur });
    },
    () => {
      const l = liveRef.current;
      put(null);
      if (l && !same(l.cur, l.from)) onSite(saveLand(site, l.cur));
    },
    () => put(null),
  );
  if (!e0) return null;
  const e = live?.cur ?? e0;
  const { top, bot } = lv(e);
  const P = landPoly(e);
  const px = (p: Pt, h: number) => cam?.project(p[0], p[1], h) ?? null;
  const zr = e.kind === 'POHON' ? bot : top;
  const T = P.map((c) => px(c, zr));
  const warn = live ? [] : landWarnings(site, e0);
  const ink = warn.length ? BAD : LAND_INK[e.kind];
  const R = mobile ? 13 : 9;
  const start = (ev: React.PointerEvent, h: M) => {
    if (ev.button !== 0) return;
    const g = read(ev, h, e0);
    if (!g) return;
    ev.stopPropagation();
    ev.preventDefault();
    put({ m: h, g, from: e0, cur: e0 });
  };
  const none = { touchAction: 'none' as const };
  const grip = (h: M, p: [number, number] | null, label: string, fill = '#fff') => p && <rect key={h} x={p[0] - R * 0.8} y={p[1] - R * 0.8} width={R * 1.6} height={R * 1.6} rx={h === 'H' || h === 'D' || h === 'E' ? R : 3} fill={live?.m === h ? '#facc15' : fill} stroke={ink} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid={`land3d-${h}`} aria-label={label} onPointerDown={(ev) => start(ev, h)} />;
  const isFlat = !!cam?.flat;
  const seen = T.every(Boolean);
  const all = [...T, ...(isFlat ? P.map((c) => px(c, e.kind === 'POHON' ? top : bot)) : [])].filter(Boolean) as [number, number][];
  const box = { x0: Math.min(...all.map((p) => p[0])), x1: Math.max(...all.map((p) => p[0])), y0: Math.min(...all.map((p) => p[1])), y1: Math.max(...all.map((p) => p[1])) };
  const c0 = px([e.x, e.y], top);
  const cb = px([e.x, e.y], bot);
  const free = e.shape === 'BEBAS';
  const jadi = e.kind === 'POT' && landMat(e) === 'JADI';
  const zs = e.kind === 'POHON' ? top * 0.4 + bot * 0.6 : isFlat ? (top + bot) / 2 : top;
  /** Elemen kecil di layar: mata tangan didorong keluar supaya badannya tetap bisa digenggam. */
  const cm = px([e.x, e.y], zs);
  const push = (p: [number, number] | null): [number, number] | null => {
    if (!p || !cm) return p;
    const [dx, dy] = [p[0] - cm[0], p[1] - cm[1]];
    const d = Math.hypot(dx, dy);
    return d >= R * 3 || d < 0.5 ? p : [cm[0] + (dx / d) * R * 3, cm[1] + (dy / d) * R * 3];
  };
  const small = Math.min(box.x1 - box.x0, box.y1 - box.y0) < R * 7;
  const cH: [number, number] | null = c0 && (small || e.kind === 'RENANG') ? [c0[0], Math.min(c0[1], (cm?.[1] ?? c0[1])) - R * 4.6] : c0;
  return (
    <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-10 h-full w-full" data-testid="land3d" data-bad={warn.length ? 1 : 0}>
      {seen && c0 && cb && (
        <>
          {isFlat ? (
            <rect x={box.x0} y={box.y0} width={Math.max(1, box.x1 - box.x0)} height={Math.max(8, box.y1 - box.y0)} fill={ink} fillOpacity={0.12} stroke={ink} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid="land3d-body" aria-label="Geser" onPointerDown={(ev) => start(ev, 'body')} />
          ) : (
            <polygon points={T.map((p) => p!.join(',')).join(' ')} fill={ink} fillOpacity={live ? 0.32 : 0.16} stroke={ink} strokeWidth={2} style={none} className="pointer-events-auto cursor-move" data-testid="land3d-body" aria-label="Geser" onPointerDown={(ev) => start(ev, 'body')} />
          )}
          {(e.kind === 'IKAN' || e.kind === 'POHON') && <line x1={c0[0]} y1={c0[1]} x2={cb[0]} y2={cb[1]} stroke={ink} strokeWidth={1.5} strokeDasharray="5 4" />}
          {small && cm && <circle cx={cm[0]} cy={cm[1]} r={R * 1.5} fill={ink} fillOpacity={0.12} style={none} className="pointer-events-auto cursor-move" data-testid="land3d-hold" aria-label="Geser" onPointerDown={(ev) => start(ev, 'body')} />}
          {cH && cH !== c0 && !flat(e.kind) && <line x1={c0[0]} y1={c0[1]} x2={cH[0]} y2={cH[1]} stroke={ink} strokeWidth={1.5} strokeDasharray="3 3" />}
          {!free &&
            !jadi &&
            LAND_SIDES.map((s) => {
              const o = outwardOf(e, s);
              const [a, b] = [px([e.x, e.y], zs), px([e.x + o[0] * 0.5, e.y + o[1] * 0.5], zs)];
              if (isFlat && a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 4) return null;
              return grip(s, push(px(sideMid(e, s), zs)), 'Tarik sisi');
            })}
          {free && !isFlat && P.map((p, i) => grip(`dot${i}`, px(p, top), `Titik ${i + 1}`))}
          {e.kind === 'RENANG' &&
            (['D', 'E'] as const).map((h) => {
              const q = depthAt(e, h);
              const [a, b] = [px([q[0], q[1]], top), px([q[0], q[1]], q[2])];
              if (!a || !b) return null;
              return (
                <React.Fragment key={h}>
                  <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={ink} strokeWidth={1.5} strokeDasharray="5 4" />
                  {grip(h, b, h === 'D' ? 'Kedalaman sisi dalam' : 'Kedalaman sisi dangkal', '#bae6fd')}
                </React.Fragment>
              );
            })}
          {e.kind === 'IKAN' && grip('D', small && cm ? [cb[0], Math.max(cb[1], cm[1] + R * 4.6)] : cb, 'Kedalaman kolam', '#bae6fd')}
          {!flat(e.kind) && grip('H', cH, e.kind === 'IKAN' || e.kind === 'RENANG' ? 'Tinggi bibir kolam' : 'Tinggi', '#d1fae5')}
          <text x={(box.x0 + box.x1) / 2} y={Math.min(box.y0, cH![1]) - R * 1.6} textAnchor="middle" fontSize={mobile ? 13 : 12} fontWeight={700} fill={ink} stroke="#fff" strokeWidth={3} paintOrder="stroke" data-testid="land3d-label">
            {sizeText(e)}
            {warn.length ? ` · ${warn.length} peringatan` : ''}
          </text>
        </>
      )}
    </svg>
  );
});
