'use client';

/**
 * Update 22 Des: rotasi, panjang sisi, dan derajat sudut ruangan — dipindah dari tombol Settings mengambang di kanvas
 * ke dalam Edit Ruangan (desktop & HP).
 */
import React from 'react';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { fromWorldPoly, hasPoly, normRot, polyArea, type Pt } from '@/lib/rab/rabGeom';
import { floorKey, layoutFloor, roomPolyOf } from '@/lib/rab/rabPlan';
import { dotName, isMultiSide, resetToBox, sideName } from '@/lib/rab/rabRoomShape';
import { emitSideFocus } from '@/lib/rab/sideFocus';
import { DraftNumber, btnGhostSm } from './RabUi';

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

export function RoomShapeSection({ site, room, readOnly, onSite }: { site: RabSiteModel; room: RabRoom; readOnly: boolean; onSite: (s: RabSiteModel) => void }) {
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
  const inp = 'h-9 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900 focus:border-primary focus:outline-none disabled:bg-slate-50';
  return (
    <div className="flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3 text-xs" data-testid="room-shape-section">
      <div className="flex flex-wrap items-center gap-1.5">
        <label className="inline-flex items-center gap-1 font-semibold text-slate-600">
          Putar ruangan
          <DraftNumber value={rot} decimals={1} disabled={readOnly} onCommit={rotate} className={`${inp} !w-20`} aria-label="Putar ruangan (derajat)" />°
        </label>
        {!readOnly &&
          ([['−15°', rot - 15], ['+15°', rot + 15], ['+90°', rot + 90], ...(rot ? [['0°', 0] as [string, number]] : [])] as [string, number][]).map(([l, v]) => (
            <button key={l} type="button" className={btnGhostSm} onClick={() => rotate(v)}>
              {l}
            </button>
          ))}
      </div>
      <div className="font-semibold text-slate-600">{multi ? 'Derajat sudut' : 'Panjang sisi & derajat sudut'}</div>
      <div className={multi ? 'grid grid-cols-2 gap-x-3 gap-y-1.5 min-[420px]:grid-cols-3' : 'grid grid-cols-2 gap-x-3 gap-y-1.5'} data-testid="room-angles">
        {world.map((_, k) => {
          const side = sideName(k, N);
          const foc = { onFocus: () => emitSideFocus({ roomId: room.id, side: k }), onBlur: () => emitSideFocus(null) };
          return (
            <React.Fragment key={k}>
              {!multi && (
                <label className="flex items-center gap-1.5 font-semibold text-slate-600" {...foc}>
                  <span className="w-14 shrink-0">Sisi {side}</span>
                  <DraftNumber value={r3(len(k))} decimals={2} disabled={readOnly} onCommit={(v) => setLen(k, v)} className={inp} aria-label={`Panjang sisi ${side} (m)`} />m
                </label>
              )}
              <label className="flex items-center gap-1.5 font-semibold text-slate-600" {...foc}>
                <span className="w-14 shrink-0">Sudut {dotName(k)}</span>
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
                °
              </label>
            </React.Fragment>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-slate-500">
        {hasPoly(room) && !multi && !readOnly && (
          <button type="button" className={btnGhostSm} onClick={() => patch((r) => ({ ...r, ...resetToBox(r) }))} data-testid="room-shape-reset">
            Kembalikan kotak
          </button>
        )}
        <span>Mengubah sudut memutar sisi sesudah titik itu (Sudut {dotName(0)} memutar sisi {sideName(0, N)}).</span>
      </div>
    </div>
  );
}
