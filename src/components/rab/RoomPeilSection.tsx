'use client';

/**
 * Notulen 02 revisi 4: pengaturan ruangan yang lebih rendah dari ±0,00 (beda peil), lantai miring (garasi)
 * dan penahan tanah per sisi. Semua kosong = perilaku lama.
 */
import React from 'react';
import type { RabRoom, RabRetainSide, RetainKind } from '@/types/rab';
import { roomSideLabels } from '@/lib/rab/rabRoomShape';
import { avgDepth, fmtPeil, hasPeil, RETAIN_LABEL, retainRows, slopeFactor } from '@/lib/rab/rabPeil';
import { DraftNumber } from './RabUi';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });
const cm = (m: number | undefined) => Math.round(Math.max(0, -(Number(m) || 0)) * 100);

/**
 * QA 18 Des: kelandaian di sekitar titik tumpu. d = beda tinggi (bibir lebih rendah dari sisi terjauh, m).
 * Peil di titik tumpu (bibir t=0, tengah t=½, sisi terjauh t=1) dipertahankan; peil & bibir dihitung ulang.
 */
export function slopeAround(r: Pick<RabRoom, 'peil' | 'peil_slope'>, d: number): Partial<RabRoom> {
  const s = r.peil_slope;
  if (!s) return {};
  const far = Number(r.peil) || 0;
  const lip = Number(s.lip) || 0;
  const t = s.anchor === 'LIP' ? 0 : s.anchor === 'MID' ? 0.5 : 1;
  const pA = lip + (far - lip) * t;
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const nLip = r3(pA - d * t);
  const nFar = r3(pA + d * (1 - t));
  return { peil: Math.abs(nFar) < 1e-6 ? undefined : nFar, peil_slope: { ...s, lip: nLip } };
}

export function RoomPeilSection({
  room: r,
  readOnly,
  sloofW,
  onPatch,
}: {
  room: RabRoom;
  readOnly?: boolean;
  sloofW?: number;
  onPatch: (id: string, p: Partial<RabRoom>) => void;
}) {
  const labels = roomSideLabels(r);
  const low = hasPeil(r);
  const [open, setOpen] = React.useState(low);
  const set = (p: Partial<RabRoom>) => onPatch(r.id, p);
  const retainOf = (i: number) => r.retain?.find((x) => x.side === i);
  const setRetain = (i: number, kind: RetainKind | '') => {
    const rest = (r.retain || []).filter((x) => x.side !== i);
    const next: RabRetainSide[] = kind ? [...rest, { side: i, kind }].sort((a, b) => a.side - b.side) : rest;
    set({ retain: next.length ? next : undefined });
  };
  const patchRetain = (i: number, p: Partial<RabRetainSide>) =>
    set({ retain: (r.retain || []).map((x) => (x.side === i ? { ...x, ...p } : x)) });
  const rows = retainRows(r, { sloof_w: sloofW ?? 0.15 });

  return (
    <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3" data-testid="room-peil">
      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
        <input
          type="checkbox"
          data-testid="peil-toggle"
          disabled={readOnly}
          checked={open || low}
          onChange={(e) => {
            setOpen(e.target.checked);
            if (!e.target.checked) set({ peil: undefined, peil_slope: undefined, retain: undefined, peil_galian: undefined });
          }}
        />
        Ruangan lebih rendah dari ±0,00 (beda peil / lantai miring)
      </label>
      {(open || low) && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className={lbl}>
              Lebih rendah (cm)
              <DraftNumber
                value={cm(r.peil)}
                disabled={readOnly}
                data-testid="peil-cm"
                className={field}
                onCommit={(v) => set({ peil: v > 0 ? -v / 100 : undefined })}
              />
            </label>
            <label className={lbl}>
              Lantai miring ke sisi
              <select
                className={field}
                disabled={readOnly}
                data-testid="peil-slope-side"
                value={r.peil_slope ? String(r.peil_slope.side) : ''}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) set({ peil_slope: undefined });
                  else set({ peil_slope: { ...(r.peil_slope || {}), side: Number(v), lip: r.peil_slope?.lip ?? (Number(r.peil) || 0) - 0.1 } });
                }}
              >
                <option value="">Datar</option>
                {labels.map((l, i) => (
                  <option key={i} value={i}>
                    Bibir di {l}
                  </option>
                ))}
              </select>
            </label>
            {r.peil_slope && (
              <label className={lbl}>
                Lebih rendah di bibir (cm)
                <DraftNumber
                  value={cm(r.peil_slope.lip)}
                  disabled={readOnly}
                  data-testid="peil-lip-cm"
                  className={field}
                  onCommit={(v) => set({ peil_slope: { ...r.peil_slope!, lip: -Math.max(0, v) / 100 } })}
                />
              </label>
            )}
            {r.peil_slope && (
              <label className={lbl}>
                Titik tumpu kelandaian
                <select
                  className={field}
                  disabled={readOnly}
                  data-testid="peil-anchor"
                  value={r.peil_slope.anchor || 'FAR'}
                  onChange={(e) => set({ peil_slope: { ...r.peil_slope!, anchor: e.target.value === 'FAR' ? undefined : (e.target.value as 'LIP' | 'MID') } })}
                >
                  <option value="LIP">Di bibir</option>
                  <option value="MID">Di tengah ruangan</option>
                  <option value="FAR">Di sisi terjauh dari bibir</option>
                </select>
              </label>
            )}
            {r.peil_slope && (
              <label className={lbl}>
                Kelandaian: bibir lebih rendah (cm)
                <DraftNumber
                  value={Math.round(((Number(r.peil) || 0) - (Number(r.peil_slope.lip) || 0)) * 100)}
                  disabled={readOnly}
                  data-testid="peil-slope-cm"
                  className={field}
                  onCommit={(v) => set(slopeAround(r, v / 100))}
                />
              </label>
            )}
            {r.peil_slope && (
              <span className="col-span-2 text-[0.6875rem] leading-snug text-slate-500" data-testid="peil-anchor-hint">
                Ubah kelandaian → titik tumpu ({r.peil_slope.anchor === 'LIP' ? 'bibir' : r.peil_slope.anchor === 'MID' ? 'tengah ruangan' : 'sisi terjauh'}) tetap di peilnya, sisi lain naik/turun mengikuti.
              </span>
            )}
            <label className="col-span-2 flex items-center gap-2 text-xs font-semibold text-slate-600">
              <input
                type="checkbox"
                disabled={readOnly}
                data-testid="peil-galian"
                checked={r.peil_galian !== false}
                onChange={(e) => set({ peil_galian: e.target.checked ? undefined : false })}
              />
              Hitung galian tanah (luas × kedalaman rata-rata)
            </label>
          </div>

          <span className="text-xs font-semibold text-slate-600">Penahan tanah per sisi (tinggi = beda peil rata-rata dua ujung sisi)</span>
          <div className="grid grid-cols-2 gap-2" data-testid="peil-retain">
            {labels.map((l, i) => {
              const ret = retainOf(i);
              return (
                <div key={i} className="flex flex-col gap-1">
                  <label className={lbl}>
                    {l}
                    <select className={field} disabled={readOnly || r.sides[i] === 'TERBUKA'} value={ret?.kind ?? ''} data-testid={`peil-retain-${i}`} onChange={(e) => setRetain(i, e.target.value as RetainKind | '')}>
                      <option value="">Tanpa penahan</option>
                      {(Object.keys(RETAIN_LABEL) as RetainKind[]).map((k) => (
                        <option key={k} value={k}>
                          {RETAIN_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {ret && ret.kind !== 'BATU_KALI' && (
                    <label className="flex flex-col text-[0.6875rem] text-slate-500">
                      Lebar (cm)
                      <DraftNumber value={Math.round((Number(ret.w) || (ret.kind === 'SLOOF' ? sloofW ?? 0.15 : 0.2)) * 100)} disabled={readOnly} className={`${field} h-7`} onCommit={(v) => patchRetain(i, { w: v > 0 ? v / 100 : undefined })} />
                    </label>
                  )}
                  {ret && ret.kind === 'BATU_KALI' && (
                    <div className="grid grid-cols-2 gap-1 text-[0.6875rem] text-slate-500">
                      <label className="flex flex-col">
                        Lebar atas (cm)
                        <DraftNumber value={Math.round((Number(ret.w_top) || 0.3) * 100)} disabled={readOnly} className={`${field} h-7`} onCommit={(v) => patchRetain(i, { w_top: v > 0 ? v / 100 : undefined })} />
                      </label>
                      <label className="flex flex-col">
                        Lebar bawah (cm)
                        <DraftNumber value={Math.round((Number(ret.w_bot) || 0.6) * 100)} disabled={readOnly} className={`${field} h-7`} onCommit={(v) => patchRetain(i, { w_bot: v > 0 ? v / 100 : undefined })} />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {low && (
            <div className="rounded-control bg-slate-50 p-2 text-[0.6875rem] leading-relaxed text-slate-600" data-testid="peil-summary">
              <div>
                Peil {fmtPeil(Number(r.peil) || 0)}
                {r.peil_slope ? ` → bibir ${fmtPeil(Number(r.peil_slope.lip) || 0)} (lantai miring, luas finishing × ${slopeFactor(r).toLocaleString('id-ID', { maximumFractionDigits: 4 })})` : ''}
              </div>
              <div>Kedalaman rata-rata {fmt(avgDepth(r))} m{r.peil_galian !== false ? ' · galian = luas lantai × kedalaman rata-rata' : ''}</div>
              {rows.map((x) => (
                <div key={x.side}>
                  {labels[x.side]}: {RETAIN_LABEL[x.kind]} {fmt(x.len)} m × {fmt(x.w)} × {fmt(x.h)} m = {fmt(x.m3)} m³
                </div>
              ))}
              <div>Dinding & kolom di ruangan ini otomatis bertambah tinggi sedalam beda peil (tinggi dinding tetap diisi dari ±0,00).</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
