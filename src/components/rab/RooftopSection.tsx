'use client';

/**
 * Revisi 14 Des: pengaturan Rooftop di Edit Ruangan ruangan "Rooftop": void kuda-kuda (ukuran, dinding kuda-kuda ada/tidak
 * & tingginya), manhole (ukuran), atap (jenis, overstek, kemiringan) dan garis atap manual (Ridge/Hip/Valley/Eaves).
 */
import React from 'react';
import { Trash2 } from 'lucide-react';
import type { RabRoom, RabSiteModel, RabVoid, RoofKind, RoofLineKind } from '@/types/rab';
import { kudaVoid, manholeVoid, newRoofLine, patchRooftop, patchVoid, rectVoidPts, resizeVoid, ROOF_KIND_LABEL, ROOF_LINE_LABEL, rooftopQty, roofBox, voidBox } from '@/lib/rab/rabRooftop';
import { rabUid } from '@/lib/rab/rabStore';
import { DraftNumber } from './RabUi';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

export function RooftopSection({ site, room: r, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (s: RabSiteModel) => void }) {
  const rt = site.rooftop;
  if (!rt) return null;
  const kv = kudaVoid(r);
  const mh = manholeVoid(r);
  const q = rooftopQty(site);
  const setV = (v: RabVoid | undefined, f: (v: RabVoid) => RabVoid) => v && onSite(patchVoid(site, r.id, v.id, f));
  const addVoid = (kind: 'KUDA' | 'MANHOLE') => {
    const w = kind === 'KUDA' ? Math.max(1, Number(r.width) - 2) : 0.6;
    const l = kind === 'KUDA' ? Math.max(1, Number(r.length) - 2) : 0.6;
    const nv: RabVoid = { id: rabUid(), kind, ...(kind === 'KUDA' ? { wall: { on: true, h: 1.2 } } : {}), pts: rectVoidPts((Number(r.width) - w) / 2, (Number(r.length) - l) / 2, w, l) };
    onSite({ ...site, rooms: site.rooms.map((x) => (x.id === r.id ? { ...x, voids: [...(x.voids || []), nv] } : x)) });
  };
  const delVoid = (v: RabVoid) => onSite({ ...site, rooms: site.rooms.map((x) => (x.id === r.id ? { ...x, voids: (x.voids || []).filter((y) => y.id !== v.id) } : x)) });
  const lines = rt.roof.lines || [];
  const bx = roofBox(site);
  const setLines = (next: typeof lines) => onSite(patchRooftop(site, { lines: next.length ? next : undefined }));

  return (
    <div className="flex flex-col gap-3 rounded-card border border-violet-200 bg-violet-50/40 p-3" data-testid="rooftop-section">
      <p className="text-sm font-semibold text-slate-800">Rooftop</p>
      <p className="text-xs text-slate-500">Lantai paling atas: dak, balok struktur lantai & kolom seperti lantai biasa. Geser titik void di kanvas atau isi ukurannya di sini.</p>

      {/* Void kuda-kuda */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700">Void kuda-kuda atap</span>
          {!readOnly && (kv ? (
            <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => delVoid(kv)}>Hapus void</button>
          ) : (
            <button type="button" className="text-xs font-semibold text-violet-700 hover:underline" onClick={() => addVoid('KUDA')} data-testid="rooftop-add-kuda">+ Void kuda-kuda</button>
          ))}
        </div>
        {kv && (
          <div className="grid grid-cols-2 gap-2">
            <label className={lbl}>
              P (m)
              <DraftNumber value={voidBox(kv).w} decimals={2} disabled={readOnly} onCommit={(v) => setV(kv, (x) => resizeVoid(x, Math.max(0.3, v), voidBox(x).l))} className={`${field} text-right`} aria-label="Panjang void kuda-kuda" data-testid="kuda-w" />
            </label>
            <label className={lbl}>
              L (m)
              <DraftNumber value={voidBox(kv).l} decimals={2} disabled={readOnly} onCommit={(v) => setV(kv, (x) => resizeVoid(x, voidBox(x).w, Math.max(0.3, v)))} className={`${field} text-right`} aria-label="Lebar void kuda-kuda" />
            </label>
            <label className="col-span-2 flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" disabled={readOnly} checked={!!kv.wall?.on} onChange={(e) => setV(kv, (x) => ({ ...x, wall: { on: e.target.checked, h: x.wall?.h ?? 1.2 } }))} data-testid="kuda-wall-on" />
              Ada dinding kuda-kuda (matikan bila rooftop dipakai sebagai ruang outdoor)
            </label>
            {kv.wall?.on && (
              <label className={lbl}>
                Tinggi dinding kuda-kuda (m)
                <DraftNumber value={kv.wall.h} decimals={2} disabled={readOnly} onCommit={(v) => setV(kv, (x) => ({ ...x, wall: { on: true, h: Math.max(0, v) } }))} className={`${field} text-right`} aria-label="Tinggi dinding kuda-kuda" />
              </label>
            )}
          </div>
        )}
      </div>

      {/* Manhole */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700">Manhole</span>
          {!readOnly && (mh ? (
            <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => delVoid(mh)}>Hapus manhole</button>
          ) : (
            <button type="button" className="text-xs font-semibold text-violet-700 hover:underline" onClick={() => addVoid('MANHOLE')}>+ Manhole</button>
          ))}
        </div>
        {mh && (
          <div className="grid grid-cols-2 gap-2">
            <label className={lbl}>
              P (m)
              <DraftNumber value={voidBox(mh).w} decimals={2} disabled={readOnly} onCommit={(v) => setV(mh, (x) => resizeVoid(x, Math.max(0.3, v), voidBox(x).l))} className={`${field} text-right`} aria-label="Panjang manhole" data-testid="manhole-w" />
            </label>
            <label className={lbl}>
              L (m)
              <DraftNumber value={voidBox(mh).l} decimals={2} disabled={readOnly} onCommit={(v) => setV(mh, (x) => resizeVoid(x, voidBox(x).w, Math.max(0.3, v)))} className={`${field} text-right`} aria-label="Lebar manhole" />
            </label>
          </div>
        )}
      </div>

      {/* Atap */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold text-slate-700">Atap di atas void kuda-kuda</span>
        <div className="grid grid-cols-2 gap-2">
          <label className={`${lbl} col-span-2`}>
            Jenis atap
            <select className={field} disabled={readOnly} value={rt.roof.kind} onChange={(e) => onSite(patchRooftop(site, { kind: e.target.value as RoofKind }))} data-testid="roof-kind">
              {(Object.keys(ROOF_KIND_LABEL) as RoofKind[]).map((k) => (
                <option key={k} value={k}>
                  {ROOF_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label className={lbl}>
            Overhang / overstek (m)
            <DraftNumber value={rt.roof.overhang} decimals={2} disabled={readOnly} onCommit={(v) => onSite(patchRooftop(site, { overhang: Math.max(0, v) }))} className={`${field} text-right`} aria-label="Overstek atap" data-testid="roof-overhang" />
          </label>
          <label className={lbl}>
            Kemiringan (°)
            <DraftNumber value={rt.roof.pitch} decimals={0} disabled={readOnly || rt.roof.kind === 'DATAR'} onCommit={(v) => onSite(patchRooftop(site, { pitch: Math.max(0, Math.min(60, v)) }))} className={`${field} text-right`} aria-label="Kemiringan atap" />
          </label>
        </div>
        {q && q.roofPlan > 0 && (
          <p className="rounded-control bg-white p-2 text-xs leading-relaxed text-slate-600" data-testid="roof-info">
            Luas denah atap {fmt(q.roofPlan)} m² ÷ cos {rt.roof.kind === 'DATAR' ? 0 : rt.roof.pitch}° = luas atap {fmt(q.roofArea)} m² · Eaves {fmt(q.eaves)} m · Ridge {fmt(q.ridge)} m · Hip {fmt(q.hip)} m
            {q.valley > 0 ? ` · Valley ${fmt(q.valley)} m` : ''}
          </p>
        )}
        <p className="text-xs text-slate-500">Garis Eaves, Ridge & Hip dibuat otomatis dari void + overstek. Tambahkan garis manual (mis. Valley untuk atap bentuk L) di bawah ini; koordinat dalam meter denah.</p>
        {lines.map((ln) => (
          <div key={ln.id} className="grid grid-cols-2 items-end gap-2 rounded-control bg-white p-2" data-testid="roof-line-row">
            <label className={`${lbl} col-span-2`}>
              Jenis garis
              <select className={field} disabled={readOnly} value={ln.kind} onChange={(e) => setLines(lines.map((x) => (x.id === ln.id ? { ...x, kind: e.target.value as RoofLineKind } : x)))}>
                {(Object.keys(ROOF_LINE_LABEL) as RoofLineKind[]).map((k) => (
                  <option key={k} value={k}>
                    {ROOF_LINE_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            {(['x1', 'y1', 'x2', 'y2'] as const).map((key) => (
              <label key={key} className={lbl}>
                {key.toUpperCase()}
                <DraftNumber value={ln[key]} decimals={2} disabled={readOnly} onCommit={(v) => setLines(lines.map((x) => (x.id === ln.id ? { ...x, [key]: v } : x)))} className={`${field} text-right`} aria-label={`${key} garis atap`} />
              </label>
            ))}
            {!readOnly && (
              <button type="button" className="col-span-2 flex items-center justify-end gap-1 text-xs text-red-600" onClick={() => setLines(lines.filter((x) => x.id !== ln.id))}>
                <Trash2 size={14} /> Hapus garis
              </button>
            )}
          </div>
        ))}
        {!readOnly && (
          <button
            type="button"
            className="min-h-[32px] self-start rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            onClick={() => {
              const b = bx ?? { x0: 0, y0: 0, x1: 2, y1: 2 };
              setLines([...lines, newRoofLine('VALLEY', [b.x0, b.y0], [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2])]);
            }}
            data-testid="roof-line-add"
          >
            + Garis atap manual
          </button>
        )}
      </div>
    </div>
  );
}
