'use client';

/**
 * Dinding Tambahan (Edit Ruangan). Update 22 Des: diedit seperti Dinding Ruangan — dots bisa ditambah/dihapus/digeser,
 * tiap ruas bisa Dinding Penuh atau Parapet dengan tinggi & penempatan sendiri. Kartu yang sama dipakai di kanvas DWG.
 */
import React from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { RabExtraWall, RabExtraWallSeg, RabRoom, RabSiteModel, WallSide } from '@/types/rab';
import { sideCount, sideFromTo } from '@/lib/rab/rabGeom';
import { dotName, roomSideLabels } from '@/lib/rab/rabRoomShape';
import { EXTRA_PARAPET_H, extraWallPts, extraWallRel } from '@/lib/rab/rabExtraWall';
import { extendPoint, extendWall, extraWallLocal, insertWallDot, removeWallDot, saveExtraWall, setSegLen, withPts } from '@/lib/rab/rabExtraWallEdit';
import { roomPolyOf } from '@/lib/rab/rabPlan';
import { rabUid } from '@/lib/rab/rabStore';
import { DraftNumber } from './RabUi';
import { ColorField } from './RoomPaintSection';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const chip = 'inline-flex min-h-[32px] items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 [&>svg]:h-3.5 [&>svg]:w-3.5';
const FACES: ['color' | 'color2', string][] = [
  ['color', 'Muka dalam (menghadap ruangan) & puncak'],
  ['color2', 'Muka luar'],
];
const KINDS: [WallSide, string][] = [
  ['LUAR', 'Luar'],
  ['DEMPET_RUANG', 'Dempet Ruang'],
  ['DEMPET_TETANGGA', 'Dempet Tetangga'],
];

export function ExtraWallCard({
  room: r,
  wall: w,
  title,
  readOnly,
  dot,
  seg,
  onPut,
  onClose,
}: {
  room: RabRoom;
  wall: RabExtraWall;
  title: string;
  readOnly?: boolean;
  /** Dot & ruas yang sedang dipilih di kanvas. */
  dot?: number | null;
  seg?: number | null;
  onPut: (w: RabExtraWall | null) => void;
  onClose?: () => void;
}) {
  const pts = extraWallLocal(r, w);
  const sideKind = r.sides[w.side];
  const baseKind: WallSide = !sideKind || sideKind === 'TERBUKA' ? 'LUAR' : sideKind;
  const putSeg = (i: number, p: Partial<RabExtraWallSeg>) => {
    const segs = Array.from({ length: pts.length - 1 }, (_, k) => ({ ...w.segs?.[k], ...(k === i ? p : {}) }));
    // Buang isian kosong supaya nilai bawaan tetap berlaku.
    onPut(withPts(w, pts, segs.map((g) => Object.fromEntries(Object.entries(g).filter(([, v]) => v !== undefined && v !== false)) as RabExtraWallSeg)));
  };
  return (
    <div className="flex flex-col gap-2 rounded-control bg-slate-50 p-2" data-testid="extra-wall-row">
      <div className="flex items-center gap-1">
        <p className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800">
          {title} <span className="font-medium text-slate-500">· {pts.length} dots</span>
        </p>
        {!readOnly && (
          <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-red-600 hover:bg-red-50" aria-label="Hapus dinding tambahan" title="Hapus dinding" onClick={() => onPut(null)} data-testid="extra-wall-del">
            <Trash2 size={16} />
          </button>
        )}
        {onClose && (
          <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Tutup" onClick={onClose}>
            <X size={16} />
          </button>
        )}
      </div>
      {pts.slice(1).map((q, i) => {
        // Di kanvas cukup ruas yang dipilih; semua ruas ada di Edit Ruangan.
        if (onClose && i !== Math.min(seg ?? 0, pts.length - 2)) return null;
        const g = w.segs?.[i] || {};
        const len = Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]);
        return (
          <div key={i} className="flex flex-col gap-2 rounded-control border border-slate-200 bg-white p-2" data-testid="extra-wall-seg">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold tabular-nums text-slate-700">
                Dots {i + 1}–{i + 2}
              </span>
              <div className="ml-auto inline-flex overflow-hidden rounded-full border border-slate-200" role="group" aria-label={`Jenis dinding dots ${i + 1}–${i + 2}`}>
                {([false, true] as const).map((par) => (
                  <button
                    key={String(par)}
                    type="button"
                    disabled={readOnly}
                    aria-pressed={!!g.par === par}
                    className={`min-h-[30px] px-2.5 text-xs font-semibold ${!!g.par === par ? 'bg-primary/25 text-slate-900' : 'bg-white text-slate-600'}`}
                    onClick={() => !!g.par !== par && putSeg(i, { par, h: undefined })}
                    data-testid={par ? 'extra-seg-par' : 'extra-seg-full'}
                  >
                    {par ? 'Parapet' : 'Dinding penuh'}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 items-end gap-2">
              <label className={lbl}>
                Panjang (m)
                <DraftNumber value={Math.round(len * 1000) / 1000} decimals={2} disabled={readOnly} onCommit={(v) => v > 0 && onPut(setSegLen(w, pts, i, v))} className={`${field} text-right`} aria-label={`Panjang dots ${i + 1}–${i + 2}`} data-testid="extra-wall-len" />
              </label>
              <label className={lbl}>
                Tinggi (m)
                <DraftNumber
                  value={Number(g.h) > 0 ? Number(g.h) : g.par ? EXTRA_PARAPET_H : Number(w.h) || Number(r.height) || 3}
                  decimals={2}
                  disabled={readOnly}
                  onCommit={(v) => v > 0 && putSeg(i, { h: v })}
                  className={`${field} text-right`}
                  aria-label={`Tinggi dots ${i + 1}–${i + 2}`}
                  data-testid="extra-wall-h"
                />
              </label>
              <label className={`${lbl} col-span-2`}>
                Penempatan
                <select className={field} disabled={readOnly} value={g.kind && g.kind !== 'TERBUKA' ? g.kind : baseKind} onChange={(e) => putSeg(i, { kind: e.target.value as WallSide })} aria-label={`Penempatan dots ${i + 1}–${i + 2}`}>
                  {KINDS.map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {pts.length > 2 && (
              <details className="text-xs font-semibold text-slate-600" open={!!(g.color || g.color2)}>
                <summary className="cursor-pointer select-none py-1 text-slate-700" data-testid="extra-seg-paint">
                  Cat ruas ini berbeda
                </summary>
                {FACES.map(([k, t]) => (
                  <div key={k} className="mt-1 flex min-w-0 flex-col gap-1">
                    {t}
                    <ColorField label={`dots ${i + 1}–${i + 2} ${t.toLowerCase()}`} value={g[k]} placeholder={(k === 'color2' && (w.color2 || g.color)) || w.color || 'ikut sekitar'} disabled={readOnly} onChange={(h) => putSeg(i, { [k]: h })} testId={`extra-seg-${k}-${i}`} />
                  </div>
                ))}
              </details>
            )}
            {!readOnly && (
              <button type="button" className={`${chip} self-start`} onClick={() => onPut(insertWallDot(w, pts, i, [(pts[i][0] + q[0]) / 2, (pts[i][1] + q[1]) / 2]))} data-testid="extra-dot-mid">
                <Plus /> Dots di tengah ruas ini
              </button>
            )}
          </div>
        );
      })}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={chip} onClick={() => onPut(extendWall(w, pts, 'START', extendPoint(pts, 'START')))} data-testid="extra-dot-start">
            <Plus /> Sambung dari dots 1
          </button>
          <button type="button" className={chip} onClick={() => onPut(extendWall(w, pts, 'END', extendPoint(pts, 'END')))} data-testid="extra-dot-end">
            <Plus /> Sambung dari dots {pts.length}
          </button>
          {pts.length > 2 &&
            (dot != null ? (
              <button type="button" className={`${chip} text-red-700`} onClick={() => onPut(removeWallDot(w, pts, dot))} data-testid="extra-dot-del">
                <Trash2 /> Hapus dots {dot + 1}
              </button>
            ) : (
              <select className="h-8 rounded-full border border-slate-200 bg-white px-2 text-xs font-semibold text-red-700" value="" onChange={(e) => e.target.value && onPut(removeWallDot(w, pts, Number(e.target.value)))} aria-label="Hapus dots" data-testid="extra-dot-del-pick">
                <option value="">Hapus dots…</option>
                {pts.map((_, i) => (
                  <option key={i} value={i}>
                    Dots {i + 1}
                  </option>
                ))}
              </select>
            ))}
        </div>
      )}
      <div className="grid grid-cols-2 items-end gap-2">
        {/* Revisi 16 Des: dari bata (Dinding) atau Beton (P×L×T). */}
        <label className={lbl}>
          Material
          <select className={field} disabled={readOnly} value={w.mat === 'BETON' ? 'BETON' : 'DINDING'} onChange={(e) => onPut({ ...w, mat: e.target.value === 'BETON' ? 'BETON' : undefined })} aria-label="Material dinding tambahan" data-testid="extra-wall-mat">
            <option value="DINDING">Dinding (bata)</option>
            <option value="BETON">Beton</option>
          </select>
        </label>
        {w.mat === 'BETON' && (
          <label className={lbl}>
            Tebal (cm)
            <DraftNumber value={Math.round((w.w ?? 0.15) * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => onPut({ ...w, w: v > 0 ? v / 100 : undefined })} className={`${field} text-right`} aria-label="Tebal dinding beton" />
          </label>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
        {/* Update 22 Des malam: dua muka, bisa sama atau berbeda, dan bisa per ruas. */}
        <span className="w-full text-slate-800">Cat semua ruas</span>
        {FACES.map(([k, t]) => (
          <div key={k} className="flex w-full min-w-0 flex-col gap-1">
            {t}
            <ColorField label={`dinding tambahan ${t.toLowerCase()}`} value={w[k]} placeholder={k === 'color2' && w.color ? w.color : 'ikut sekitar'} disabled={readOnly} onChange={(h) => onPut({ ...w, [k]: h })} testId={k === 'color' ? 'extra-wall-color' : 'extra-wall-color2'} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function RoomExtraWallSection({ site, room: r, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly?: boolean; onSite: (next: RabSiteModel) => void }) {
  const labels = roomSideLabels(r, site);
  const N = sideCount(r);
  const list = r.extra_walls || [];
  const [pick, setPick] = React.useState('0:END');
  const add = () => {
    const [side, at] = pick.split(':') as [string, RabExtraWall['at']];
    const base: RabExtraWall = { id: rabUid(), side: Number(side), len: 1, h: Number(r.height) || 3, at };
    const poly = roomPolyOf(r, { x: 0, y: 0, w: Number(r.width) || 0, h: Number(r.length) || 0 });
    const w = withPts(base, extraWallRel(extraWallPts(base, poly), poly));
    onSite({ ...site, rooms: site.rooms.map((x) => (x.id === r.id ? { ...x, extra_walls: [...list, w] } : x)) });
  };

  return (
    <div className="flex flex-col gap-2 rounded-card border border-slate-200 p-3" data-testid="extra-walls">
      <p className="text-sm font-semibold text-slate-800">Dinding Tambahan</p>
      <p className="text-xs text-slate-500">
        Dinding di luar sisi ruangan, tanpa menambah dak/lantai. Seret dots-nya di denah untuk mengubah bentuk. Kolom praktis dibuat otomatis di setiap ujung &amp; sudut (dinding bata).
      </p>
      {list.map((w, i) => (
        <ExtraWallCard key={w.id} room={r} wall={w} title={`Dinding ${i + 1}`} readOnly={readOnly} onPut={(next) => onSite(saveExtraWall(site, r.id, w.id, next))} />
      ))}
      {!readOnly && (
        <div className="flex flex-wrap items-end gap-2">
          <label className={lbl}>
            Mulai dari
            <select className={field} value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Titik mulai dinding baru" data-testid="extra-wall-side">
              {labels.flatMap((l, s) =>
                sideFromTo(N, s).map((d, k) => (
                  <option key={`${s}:${k}`} value={`${s}:${k ? 'END' : 'START'}`}>
                    Dots {dotName(d)}, lanjutan {l}
                  </option>
                )),
              )}
            </select>
          </label>
          <button type="button" className="min-h-[36px] rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={add} data-testid="extra-wall-add">
            Tambah Dinding
          </button>
        </div>
      )}
    </div>
  );
}
