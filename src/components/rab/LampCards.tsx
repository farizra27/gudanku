'use client';
/** Update 22 Des: kartu pengaturan lampu — kelompok lampu ruangan & lampu tempel topian (Edit Ruangan dan kanvas DWG). */
import React from 'react';
import { RotateCw, Trash2, Wand2, X } from 'lucide-react';
import type { RabLampGroup, RabLampType, RabRoom, RabSiteModel } from '@/types/rab';
import { drawWallT, roomPolyOf, type PlacedOpening, type Rect } from '@/lib/rab/rabPlan';
import { isTube, LAMP_META, LAMP_TYPES, lampCount, lampDia, lampDrop, lampFrame, lampLayout, lampPts, spread, toFrame } from '@/lib/rab/rabLamp';
import { patchLampGroup, rotateLampGroup, setTopianLamp } from '@/lib/rab/rabLampEdit';
import { ceilingClear } from '@/lib/rab/rabFloorFinish';
import { topianGeom } from '@/lib/rab/rabTopian';
import { rabUid } from '@/lib/rab/rabStore';
import { LampLightControls } from './LampLightControls';
import { DraftNumber } from './RabUi';

export const lampField =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
export const lampChip =
  'inline-flex min-h-[32px] items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 [&>svg]:h-3.5 [&>svg]:w-3.5';
const cm = (m: number) => Math.round(m * 1000) / 10;

function Num({ label, value, onCommit, decimals = 1, disabled, testId, title }: { label: string; value: number; onCommit: (v: number) => void; decimals?: number; disabled?: boolean; testId?: string; title?: string }) {
  return (
    <label className={lbl} title={title}>
      {label}
      <DraftNumber value={value} decimals={decimals} disabled={disabled} onCommit={onCommit} className={lampField} aria-label={label} data-testid={testId} />
    </label>
  );
}

export function LampGroupCard({
  site,
  room: r,
  rc,
  group: g,
  title,
  readOnly,
  active,
  onSite,
  onClose,
}: {
  site: RabSiteModel;
  room: RabRoom;
  rc: Rect;
  group: RabLampGroup;
  title: string;
  readOnly?: boolean;
  active?: boolean;
  onSite: (s: RabSiteModel) => void;
  onClose?: () => void;
}) {
  const poly = roomPolyOf(r, rc);
  const f = lampFrame(r, poly, drawWallT(site));
  const l = lampLayout(g, f);
  const n = lampCount(g);
  const put = (p: Partial<RabLampGroup> | null) => onSite(patchLampGroup(site, r.id, g.id, p));
  const moved = g.pts?.length === n;
  const hor = l.axis === 'X';
  const [L, D] = hor ? [f.x1 - f.x0, f.y1 - f.y0] : [f.y1 - f.y0, f.x1 - f.x0];
  const dir = (h: boolean) => (h ? 'kiri-kanan' : 'atas-bawah');
  const custom = moved || [g.gap, g.margin, g.gap2, g.margin2].some((v) => v != null);
  const lim = (v: number, max: number) => Math.max(0, Math.min(max, v / 100));
  /** Satu lampu / satu baris searah ini: dua margin yang saling mengikuti (jumlahnya = bentang ruangan). */
  const own = moved && n === 1 ? toFrame(f, lampPts(g, poly, f)[0]) : null;
  const single = (h: boolean, span: number, auto: number, key: 'margin' | 'margin2') => {
    // Satu lampu yang pernah digeser: isian memakai letaknya sekarang, dan arah lainnya tidak ikut berubah.
    const at = own ? Math.max(0, Math.min(span, h ? own[0] - f.x0 : own[1] - f.y0)) : auto;
    const save = (v: number) => put({ axis: l.axis, ...(own ? { [key === 'margin' ? 'margin2' : 'margin']: h ? own[1] - f.y0 : own[0] - f.x0 } : {}), [key]: v });
    const [a, b] = h ? ['kiri', 'kanan'] : ['atas', 'bawah'];
    return (
      <>
        <Num label={`Margin ${a} (cm)`} value={cm(at)} disabled={readOnly} testId={`lamp-${key}-a`} onCommit={(v) => save(lim(v, span))} />
        <Num label={`Margin ${b} (cm)`} value={cm(span - at)} disabled={readOnly} testId={`lamp-${key}-b`} onCommit={(v) => save(span - lim(v, span))} />
      </>
    );
  };
  return (
    <div className={`flex flex-col gap-2 rounded-control p-2 ${active ? 'bg-amber-50 ring-1 ring-amber-300' : 'bg-slate-50'}`} data-testid="lamp-group">
      <div className="flex items-center gap-1">
        <p className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800">
          {title} <span className="font-medium text-slate-500">· {n} titik</span>
        </p>
        {!readOnly && (
          <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-red-600 hover:bg-red-50" aria-label="Hapus lampu" title="Hapus kelompok lampu" onClick={() => put(null)} data-testid="lamp-del">
            <Trash2 size={16} />
          </button>
        )}
        {onClose && (
          <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Tutup" onClick={onClose}>
            <X size={16} />
          </button>
        )}
      </div>
      <label className={lbl}>
        Jenis lampu
        <select className={lampField} disabled={readOnly} value={g.type} onChange={(e) => put({ type: e.target.value as RabLampType, d: undefined, drop: undefined, turn: undefined, watt: undefined })} data-testid="lamp-type">
          {LAMP_TYPES.map((t) => (
            <option key={t} value={t}>
              {LAMP_META[t].label}
            </option>
          ))}
        </select>
        <span className="font-medium text-slate-500">
          {LAMP_META[g.type].hint}
          {g.type === 'SOROT' && '. Pengaturan arah sorot menyusul.'}
        </span>
      </label>
      {g.type === 'DOWNLIGHT_TANAM' && !(ceilingClear(site, r) > 0) && (
        <p className="rounded-control bg-amber-100 px-2 py-1.5 text-xs font-medium text-amber-900" data-testid="lamp-no-ceiling">
          Ceiling Clearance ruangan ini masih 0. Lampu tanam butuh ruang di atas plafon; isi di tab Lantai &amp; Plafon.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Num label="Jumlah lampu" value={n} decimals={0} disabled={readOnly} testId="lamp-n" onCommit={(v) => put({ n: Math.max(1, Math.min(60, Math.round(v))), gap: undefined, margin: undefined, gap2: undefined, margin2: undefined })} />
        {n > 1 && <Num label="Jumlah baris" value={l.rows} decimals={0} disabled={readOnly} testId="lamp-rows" onCommit={(v) => put({ rows: Math.max(1, Math.min(n, Math.round(v))), gap: undefined, margin: undefined, gap2: undefined, margin2: undefined })} />}
      </div>
      <>
          <div className="grid grid-cols-2 gap-2">
            {l.cols > 1 && (
              <>
                <Num label={`Spacing ${dir(hor)} (cm)`} value={cm(l.gap)} disabled={readOnly} testId="lamp-gap" onCommit={(v) => put({ gap: v > 0 ? lim(v, L / (l.cols - 1)) : undefined, margin: undefined })} />
                <Num label={`Margin ${dir(hor)} (cm)`} value={cm(l.margin)} disabled={readOnly} testId="lamp-margin" onCommit={(v) => put({ margin: lim(v, L / 2), gap: undefined })} />
              </>
            )}
            {l.cols === 1 && single(hor, L, l.margin, 'margin')}
            {l.rows === 1 && single(!hor, D, l.margin2, 'margin2')}
            {l.rows > 1 && (
              <>
                <Num label={`Spacing ${dir(!hor)} (cm)`} value={cm(l.gap2)} disabled={readOnly} testId="lamp-gap2" onCommit={(v) => put({ gap2: v > 0 ? lim(v, D / (l.rows - 1)) : undefined, margin2: undefined })} />
                <Num label={`Margin ${dir(!hor)} (cm)`} value={cm(l.margin2)} disabled={readOnly} testId="lamp-margin2" onCommit={(v) => put({ margin2: lim(v, D / 2), gap2: undefined })} />
              </>
            )}
          </div>
          {moved && n > 1 && <p className="text-xs font-medium text-amber-800">Posisi hasil geser. Mengisi spacing/margin akan merapikannya lagi.</p>}
      </>
      <div className="grid grid-cols-2 gap-2">
        <Num label={isTube(g.type) ? 'Panjang lampu (cm)' : 'Diameter (cm)'} value={cm(lampDia(g))} disabled={readOnly} testId="lamp-d" onCommit={(v) => put({ d: v > 0 ? Math.min(3, v / 100) : undefined })} />
        {LAMP_META[g.type].drop > 0 && <Num label="Gantung turun (cm)" value={cm(lampDrop(g))} disabled={readOnly} testId="lamp-drop" onCommit={(v) => put({ drop: v > 0 ? Math.min(5, v / 100) : undefined })} />}
      </div>
      <LampLightControls site={site} type={g.type} value={g} readOnly={readOnly} onChange={put} />
      {!readOnly && (n > 1 || custom || isTube(g.type)) && (
        <div className="flex flex-wrap gap-1.5">
          {(n > 1 || isTube(g.type)) && (
            <button type="button" className={lampChip} onClick={() => onSite(rotateLampGroup(site, r.id, g.id))} data-testid="lamp-rotate">
              <RotateCw /> Putar 90°
            </button>
          )}
          {n > 1 && isTube(g.type) && (
            <button type="button" className={lampChip} aria-pressed={!!g.turn} onClick={() => put({ turn: g.turn ? undefined : true })} data-testid="lamp-turn">
              <RotateCw /> Tabung {g.turn ? 'searah barisan' : 'melintang'}
            </button>
          )}
          {custom && (
            <button type="button" className={lampChip} onClick={() => put({ pts: undefined, gap: undefined, margin: undefined, gap2: undefined, margin2: undefined })} data-testid="lamp-auto">
              <Wand2 /> Rapikan otomatis
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Lampu di bawah topian: hanya Downlight Tempel. */
export function TopianLampControls({ site, op, pos, readOnly, onSite }: { site: RabSiteModel; op: PlacedOpening; pos: Map<string, Rect>; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const g = topianGeom(site, op, pos);
  const L = op.topian?.lamp;
  if (!g) return null;
  const n = L ? lampCount(L) : 0;
  const s = L ? spread(g.len, n, L.gap, L.margin) : null;
  const put = (p: Partial<NonNullable<typeof L>>) => L && onSite(setTopianLamp(site, op, { ...L, pts: undefined, ...p }));
  return (
    <div className="flex w-full flex-col gap-2" data-testid="topian-lamp">
      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
        <input type="checkbox" className="h-3.5 w-3.5 accent-primary" disabled={readOnly} checked={!!L} onChange={(e) => onSite(setTopianLamp(site, op, e.target.checked ? { id: rabUid(), n: 1 } : undefined))} data-testid="topian-lamp-toggle" />
        {op.topian?.box ? 'Lampu tempel di pelat atas' : 'Lampu tempel di topian'}
      </label>
      {L && s && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Num label="Jumlah" value={n} decimals={0} disabled={readOnly} testId="topian-lamp-n" onCommit={(v) => put({ n: Math.max(1, Math.min(20, Math.round(v))), gap: undefined, margin: undefined })} />
            {n > 1 && <Num label="Spacing (cm)" value={cm(s.gap)} disabled={readOnly} testId="topian-lamp-gap" onCommit={(v) => put({ gap: v > 0 ? Math.min(g.len / (n - 1), v / 100) : undefined, margin: undefined })} />}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Num label={n > 1 ? 'Margin X kiri-kanan (cm)' : 'Margin X dari kiri (cm)'} title="Jarak lampu dari ujung topian" value={cm(n > 1 ? s.margin : Math.min(g.len, L.margin ?? g.len / 2))} disabled={readOnly} testId="topian-lamp-margin" onCommit={(v) => put({ margin: Math.max(0, Math.min(n > 1 ? g.len / 2 : g.len, v / 100)), gap: undefined })} />
            <Num label="Margin Y dari dinding (cm)" title="Jarak lampu dari muka dinding" value={cm(Math.min(g.depth, L.margin2 ?? g.depth / 2))} disabled={readOnly} testId="topian-lamp-margin2" onCommit={(v) => put({ margin2: Math.max(0, Math.min(g.depth, v / 100)) })} />
          </div>
          <LampLightControls site={site} type="DOWNLIGHT_TEMPEL" value={L} readOnly={readOnly} onChange={(p) => onSite(setTopianLamp(site, op, { ...L, ...p }))} />
          {!readOnly && (L.pts || L.gap != null || L.margin != null || L.margin2 != null) && (
            <button type="button" className={`${lampChip} self-start`} onClick={() => put({ gap: undefined, margin: undefined, margin2: undefined })} data-testid="topian-lamp-auto">
              <Wand2 /> Rapikan otomatis
            </button>
          )}
        </>
      )}
    </div>
  );
}
