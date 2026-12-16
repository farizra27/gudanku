'use client';

/**
 * Revisi 14 Des: Dinding Tambahan — memanjangkan dinding satu sisi ruangan tanpa memperbesar dak/lantai.
 * Jenis dan tampilan dinding mengikuti Penempatan Dinding sisi tersebut.
 */
import React from 'react';
import { Trash2 } from 'lucide-react';
import type { RabExtraWall, RabRoom } from '@/types/rab';
import { sideCount, sideFromTo } from '@/lib/rab/rabGeom';
import { dotName, roomSideLabels } from '@/lib/rab/rabRoomShape';
import { extraWallKind } from '@/lib/rab/rabExtraWall';
import { rabUid } from '@/lib/rab/rabStore';
import { DraftNumber } from './RabUi';

const field =
  'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-slate-50 disabled:text-slate-500';
const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const KIND_LABEL: Record<string, string> = { LUAR: 'Luar', DEMPET_RUANG: 'Dempet Ruang', DEMPET_TETANGGA: 'Dempet Tetangga' };

export function RoomExtraWallSection({ room: r, readOnly, onPatch }: { room: RabRoom; readOnly?: boolean; onPatch: (id: string, p: Partial<RabRoom>) => void }) {
  const labels = roomSideLabels(r);
  const N = sideCount(r);
  const list = r.extra_walls || [];
  const [side, setSide] = React.useState(0);
  const save = (next: RabExtraWall[]) => onPatch(r.id, { extra_walls: next.length ? next : undefined });
  const patch = (id: string, p: Partial<RabExtraWall>) => save(list.map((w) => (w.id === id ? { ...w, ...p } : w)));
  const ends = (s: number) => sideFromTo(N, s).map((i) => dotName(i));

  return (
    <div className="flex flex-col gap-2 rounded-card border border-slate-200 p-3" data-testid="extra-walls">
      <p className="text-sm font-semibold text-slate-800">Dinding Tambahan</p>
      <p className="text-xs text-slate-500">Memanjangkan dinding satu sisi tanpa menambah dak/lantai. Tampilan &amp; hitungan mengikuti Penempatan Dinding sisi itu.</p>
      {list.map((w) => {
        const [a, b] = ends(w.side);
        return (
          <div key={w.id} className="grid grid-cols-2 items-end gap-2 rounded-control bg-slate-50 p-2" data-testid="extra-wall-row">
            <label className={lbl}>
              Sisi
              <select className={field} disabled={readOnly} value={w.side} onChange={(e) => patch(w.id, { side: Number(e.target.value) })} aria-label="Sisi dinding tambahan">
                {labels.map((l, i) => (
                  <option key={i} value={i}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Lanjut dari titik
              <select className={field} disabled={readOnly} value={w.at} onChange={(e) => patch(w.id, { at: e.target.value as RabExtraWall['at'] })} aria-label="Lanjut dari titik">
                <option value="START">{a}</option>
                <option value="END">{b}</option>
              </select>
            </label>
            <label className={lbl}>
              Panjang (m)
              <DraftNumber value={w.len} decimals={2} disabled={readOnly} onCommit={(v) => patch(w.id, { len: Math.max(0, v) })} className={`${field} text-right`} aria-label="Panjang dinding tambahan" data-testid="extra-wall-len" />
            </label>
            <label className={lbl}>
              Tinggi (m)
              <DraftNumber value={w.h} decimals={2} disabled={readOnly} onCommit={(v) => patch(w.id, { h: Math.max(0, v) })} className={`${field} text-right`} aria-label="Tinggi dinding tambahan" />
            </label>
            {/* Revisi 16 Des: dinding/parapet tambahan dari bata (Dinding) atau Beton (P×L×T). */}
            <label className={lbl}>
              Material
              <select className={field} disabled={readOnly} value={w.mat === 'BETON' ? 'BETON' : 'DINDING'} onChange={(e) => patch(w.id, { mat: e.target.value === 'BETON' ? 'BETON' : undefined })} aria-label="Material dinding tambahan" data-testid="extra-wall-mat">
                <option value="DINDING">Dinding (bata)</option>
                <option value="BETON">Beton</option>
              </select>
            </label>
            {w.mat === 'BETON' ? (
              <label className={lbl}>
                Tebal (cm)
                <DraftNumber value={Math.round((w.w ?? 0.15) * 1000) / 10} decimals={1} disabled={readOnly} onCommit={(v) => patch(w.id, { w: v > 0 ? v / 100 : undefined })} className={`${field} text-right`} aria-label="Tebal dinding beton" />
              </label>
            ) : (
              <span />
            )}
            <div className="col-span-2 flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>Jenis: {KIND_LABEL[extraWallKind(r, w.side)] ?? 'Luar'}{w.mat === 'BETON' ? ' · beton P×L×T + plester/aci 2 muka + atas' : ''}</span>
              {!readOnly && (
                <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-red-600 hover:bg-red-50" aria-label="Hapus dinding tambahan" onClick={() => save(list.filter((x) => x.id !== w.id))}>
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          </div>
        );
      })}
      {!readOnly && (
        <div className="flex flex-wrap items-end gap-2">
          <label className={lbl}>
            Sisi
            <select className={field} value={side} onChange={(e) => setSide(Number(e.target.value))} aria-label="Pilih sisi untuk dinding baru" data-testid="extra-wall-side">
              {labels.map((l, i) => (
                <option key={i} value={i}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="min-h-[36px] rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            onClick={() => save([...list, { id: rabUid(), side, len: 1, h: Number(r.height) || 3, at: 'END' }])}
            data-testid="extra-wall-add"
          >
            Tambahkan Dinding Baru ke Sisi Ini
          </button>
        </div>
      )}
    </div>
  );
}
