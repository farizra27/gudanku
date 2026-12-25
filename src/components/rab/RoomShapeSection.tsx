'use client';

/**
 * Update 22 Des: rotasi, panjang sisi, dan derajat sudut ruangan — dipindah dari tombol Settings mengambang di kanvas
 * ke dalam Edit Ruangan (desktop & HP).

 * Revisi 25 Des: isi tab "Panjang Sisi & Derajat Sudut" (sesudah Beda Peil / Lantai Miring).
 */
import React from 'react';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { fromWorldPoly, hasPoly, normRot, polyArea, type Pt } from '@/lib/rab/rabGeom';
import { floorKey, layoutFloor, roomPolyOf } from '@/lib/rab/rabPlan';
import { dotName, isMultiSide, resetToBox, sideName } from '@/lib/rab/rabRoomShape';
import { emitSideFocus } from '@/lib/rab/sideFocus';
import { DraftNumber, WithUnit, btnGhostSm } from './RabUi';

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Sudut dalam (derajat) di titik ke-i poligon. */
export function interiorAngle(poly: Pt[], i: number): number {
  const N = poly.length;
  const p = poly[i];
  const a = poly[(i + N - 1) % N];
  const b = poly[(i + 1) % N];
  let s = 0;
  for (let k = 0; k < N; k++) s += poly[k][0] * poly[(k + 1) % N][1] - poly[(k + 1) % N][0] * poly[k][1];
  let d = ((Math.atan2(a[1] - p[1], a[0] - p[0]) - Math.atan2(b[1] - p[1], b[0] - p[0])) * 180) / Math.PI;
  if (s < 0) d = -d;
  return ((d % 360) + 360) % 360;
}

/** Putar ujung sisi berikutnya di sekitar titik k sampai sudut dalamnya A derajat. */
export function withAngle(world: Pt[], k: number, A: number): Pt[] | null {
  if (!(A > 1 && A < 359)) return null;
  const N = world.length;
  const cur = interiorAngle(world, k);
  const p = world[k];
  const n = (k + 1) % N;
  let best: Pt[] | null = null;
  let bestErr = Infinity;
  for (const sgn of [1, -1]) {
    const t = (sgn * (A - cur) * Math.PI) / 180;
    const dx = world[n][0] - p[0];
    const dy = world[n][1] - p[1];
    const nq: Pt = [r3(p[0] + dx * Math.cos(t) - dy * Math.sin(t)), r3(p[1] + dx * Math.sin(t) + dy * Math.cos(t))];
    const cand = world.map((w, i) => (i === n ? nq : w));
    const err = Math.abs(interiorAngle(cand, k) - A) - polyArea(cand) * 1e-6;
    if (err < bestErr) {
      bestErr = err;
      best = cand;
    }
  }
  return best;
}

export function RoomShapeSection({ site, room, readOnly, onSite, children }: { site: RabSiteModel; room: RabRoom; readOnly: boolean; onSite: (s: RabSiteModel) => void; children?: React.ReactNode }) {
  const fl = floorKey(room);
  const pos = layoutFloor(site.rooms.filter((r) => floorKey(r) === fl));
  const rc = pos.get(room.id);
  if (!rc) return null;
  const world = roomPolyOf(room, rc);
  const N = world.length;
  const rot = normRot(room.rot);
  const multi = isMultiSide(room);
  const len = (k: number) => Math.hypot(world[(k + 1) % N][0] - world[k][0], world[(k + 1) % N][1] - world[k][1]);
  // Posisi otomatis lantai ini dibekukan dulu supaya ruangan lain tidak ikut bergeser.
  const patch = (p: (r: RabRoom) => RabRoom) => onSite({ ...site, rooms: site.rooms.map((r) => { const q = pos.get(r.id); const m = q ? { ...r, x: q.x, y: q.y } : r; return r.id === room.id ? p(m) : m; }) });
  const rotate = (deg: number) => patch((r) => ({ ...r, rot: normRot(deg) || undefined }));
  const setWorld = (w: Pt[]) => {
    const f = fromWorldPoly(w, rot);
    patch((r) => ({ ...r, poly: f.poly, x: f.x, y: f.y, width: f.width, length: f.length }));
  };
  const setLen = (k: number, L: number) => {
    if (!(L > 0.05)) return;
    const a = world[k];
    const b = world[(k + 1) % N];
    const cur = len(k) || 1;
    setWorld(world.map((q, i) => (i === (k + 1) % N ? ([r3(a[0] + ((b[0] - a[0]) * L) / cur), r3(a[1] + ((b[1] - a[1]) * L) / cur)] as Pt) : q)));
  };
  const inp = 'h-9 w-full rounded-control border-[1.5px] border-slate-200 bg-white px-2 !pr-6 text-right text-sm tabular-nums text-slate-900 focus:border-primary focus:outline-none disabled:bg-slate-50';
  const turn = 'h-9 min-w-0 flex-1 border-l border-slate-200 text-xs font-semibold tabular-nums text-slate-700 first:border-l-0 hover:bg-slate-100';
  const angle = (k: number) => (
    <WithUnit unit="°">
      <DraftNumber
        value={Math.round(interiorAngle(world, k) * 10) / 10}
        decimals={1}
        disabled={readOnly}
        onCommit={(v) => {
          const w = withAngle(world, k, v);
          if (w) setWorld(w);
        }}
        className={inp}
        aria-label={`Derajat sudut ${dotName(k)}`}
        data-testid="room-angle"
      />
    </WithUnit>
  );
  return (
    <div className="flex flex-col gap-2" data-testid="room-shape-section">
      <div className="flex items-end gap-2">
        <label className="flex w-24 shrink-0 flex-col gap-1 text-xs font-semibold text-slate-600">
          Putar
          <WithUnit unit="°">
            <DraftNumber value={rot} decimals={1} disabled={readOnly} onCommit={rotate} className={inp} aria-label="Putar ruangan (derajat)" />
          </WithUnit>
        </label>
        {!readOnly && (
          <div className="flex min-w-0 flex-1 overflow-hidden rounded-control border-[1.5px] border-slate-200">
            {([['−15°', rot - 15], ['+15°', rot + 15], ['+90°', rot + 90], ...(rot ? [['0°', 0] as [string, number]] : [])] as [string, number][]).map(([l, v]) => (
              <button key={l} type="button" className={turn} onClick={() => rotate(v)}>
                {l}
              </button>
            ))}
          </div>
        )}
      </div>
      {multi ? (
        <div className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3" data-testid="room-angles">
          {world.map((_, k) => (
            <label key={k} className="flex flex-col gap-1 text-xs font-semibold text-slate-600" onFocus={() => emitSideFocus({ roomId: room.id, side: k })} onBlur={() => emitSideFocus(null)}>
              Sudut {dotName(k)}
              {angle(k)}
            </label>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_1.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 text-xs font-semibold text-slate-600" data-testid="room-angles">
          <span>Sisi</span>
          <span>Panjang</span>
          <span className="col-span-2">Sudut</span>
          {world.map((_, k) => {
            const side = sideName(k, N);
            const foc = { onFocus: () => emitSideFocus({ roomId: room.id, side: k }), onBlur: () => emitSideFocus(null) };
            return (
              <React.Fragment key={k}>
                <span className="text-sm text-slate-900">{side}</span>
                <span {...foc}>
                  <WithUnit unit="m">
                    <DraftNumber value={r3(len(k))} decimals={2} disabled={readOnly} onCommit={(v) => setLen(k, v)} className={inp} aria-label={`Panjang sisi ${side} (m)`} />
                  </WithUnit>
                </span>
                <span className="text-right text-sm text-slate-900">{dotName(k)}</span>
                <span {...foc}>{angle(k)}</span>
              </React.Fragment>
            );
          })}
        </div>
      )}
      {hasPoly(room) && !multi && !readOnly && (
        <button type="button" className={`${btnGhostSm} self-start border border-slate-200`} onClick={() => patch((r) => ({ ...r, ...resetToBox(r) }))} data-testid="room-shape-reset">
          Kembalikan kotak
        </button>
      )}
      <p className="text-xs leading-snug text-slate-500">
        Mengubah sudut memutar sisi sesudahnya (sudut {dotName(0)} memutar sisi {sideName(0, N)}).
      </p>
      {children}
    </div>
  );
}
