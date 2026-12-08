'use client';

/**
 * DWG Notulen 01 T3: panel di kartu ruangan untuk
 *  - titik sudut berlabel A, B, C, D (+ panjang tiap segmen),
 *  - Merge / Unmerge Ruang Ekstra ke ruangan induk,
 *  - Dak Ruangan Dalam terpisah (Vector Dots: tambah titik di sisi, edit koordinat).
 */
import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { floorKey, layoutSite } from '@/lib/rab/rabPlan';
import { fmt } from '@/lib/rab/rabRooms';
import { hasSlab } from '@/lib/rab/rabStructure';
import { polyArea, roomArea, type Pt } from '@/lib/rab/rabGeom';
import { rabUid } from '@/lib/rab/rabStore';
import {
  defaultInnerPolygon,
  hasInnerSlab,
  innerSlabArea,
  insertInnerDot,
  roomVoidArea,
  templateVoid,
  mergeParentOf,
  mergedChildren,
  mergedTotalArea,
  roomSegmentLengths,
  segmentLengths,
} from '@/lib/rab/rabRoomExtras';
import { DraftNumber } from './RabUi';

const chip = 'rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700';

export function RoomDotsPanel({
  site,
  room: r,
  readOnly,
  onPatch,
}: {
  site: RabSiteModel;
  room: RabRoom;
  readOnly: boolean;
  onPatch: (id: string, p: Partial<RabRoom>) => void;
}) {
  const rc = layoutSite(site).get(r.id);
  if (!rc) return null;
  const segs = roomSegmentLengths(r, rc);
  const parent = mergeParentOf(site, r);
  const kids = mergedChildren(site, r);
  const candidates = site.rooms.filter((x) => x.id !== r.id && floorKey(x) === floorKey(r) && !x.merged_into_id && x.merged_into_id !== r.id && !(mergedChildren(site, r).length > 0));
  const inner = r.inner_slab_polygon;
  const showSlab = hasSlab(r, site) || hasInnerSlab(r);
  const voids = r.voids || [];
  const setVoids = (next: NonNullable<RabRoom['voids']>) => onPatch(r.id, { voids: next.length ? next : undefined });
  const setInner = (next: NonNullable<RabRoom['inner_slab_polygon']> | undefined) => onPatch(r.id, { inner_slab_polygon: next && next.length >= 3 ? next : undefined });

  return (
    <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-3 text-xs" data-testid="room-dots-panel">
      <div className="flex flex-col gap-1">
        <span className="font-semibold text-slate-600">Titik sudut &amp; panjang sisi</span>
        <div className="flex flex-wrap gap-1.5" data-testid="room-segments">
          {segs.map((s) => (
            <span key={s.from + s.to} className={chip}>
              Panjang {s.from}-{s.to}: {fmt(s.len)} (m)
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="font-semibold text-slate-600">Gabung ruangan (Merge)</span>
        {parent ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className={chip}>
              Digabung ke {parent.name} · total {fmt(mergedTotalArea(site, parent, roomArea))} m²
            </span>
            {!readOnly && (
              <button type="button" className="rounded-full border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50" onClick={() => onPatch(r.id, { merged_into_id: undefined })}>
                Unmerge
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {kids.length > 0 && (
              <span className={chip}>
                Menggabung {kids.map((k) => k.name).join(', ')} · total {fmt(mergedTotalArea(site, r, roomArea))} m²
              </span>
            )}
            {!readOnly && candidates.length > 0 && kids.length === 0 && (
              <select
                aria-label="Gabungkan ke ruangan"
                className="h-8 rounded-control border border-slate-200 bg-white px-2"
                value=""
                onChange={(e) => e.target.value && onPatch(r.id, { merged_into_id: e.target.value })}
              >
                <option value="">Gabungkan ke…</option>
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {showSlab && (
        <div className="flex flex-col gap-3 rounded-control border border-yellow-300 bg-yellow-50/40 p-2.5" data-testid="room-slab-editor">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-slate-800">Dak Ruangan</span>
            <span className={chip} data-testid="slab-total">
              Luas dak {fmt(Math.max(0, (inner ? innerSlabArea(r) : roomArea(r)) - roomVoidArea(r)))} m²
            </span>
            <span className="text-slate-500">= garis luar dak (kuning) dikurangi void (abu-abu)</span>
          </div>
        <div className="flex flex-col gap-1.5" data-testid="inner-slab">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-600">Garis luar dak</span>
            {inner ? (
              <>
                <span className={chip}>Luas dak {fmt(innerSlabArea(r))} m² (ruangan {fmt(roomArea(r))} m²)</span>
                {!readOnly && (
                  <button type="button" className="rounded-full border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50" onClick={() => setInner(undefined)}>
                    Kembalikan ikut ruangan
                  </button>
                )}
              </>
            ) : (
              !readOnly && (
                <button type="button" className="rounded-full border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50" onClick={() => setInner(defaultInnerPolygon(r, rc))}>
                  Edit bentuk dak
                </button>
              )
            )}
          </div>
          {inner && (
            <>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {inner.map((d, i) => (
                  <div key={d.k} className="flex items-center gap-1.5">
                    <b className="w-5 text-center">{d.k}</b>
                    x
                    <DraftNumber value={d.x} decimals={2} disabled={readOnly} aria-label={`Titik ${d.k} x`} onCommit={(v) => setInner(inner.map((q, j) => (j === i ? { ...q, x: v } : q)))} className="h-7 w-16 rounded border border-slate-200 px-1 text-right" />
                    y
                    <DraftNumber value={d.y} decimals={2} disabled={readOnly} aria-label={`Titik ${d.k} y`} onCommit={(v) => setInner(inner.map((q, j) => (j === i ? { ...q, y: v } : q)))} className="h-7 w-16 rounded border border-slate-200 px-1 text-right" />
                    {!readOnly && inner.length > 3 && (
                      <button type="button" aria-label={`Hapus titik ${d.k}`} className="grid h-6 w-6 place-items-center text-slate-400 hover:text-red-700" onClick={() => setInner(inner.filter((_, j) => j !== i))}>
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5" data-testid="inner-segments">
                {segmentLengths(inner.map((d) => ({ label: d.k, x: d.x, y: d.y }))).map((s, i) => (
                  <span key={s.from + s.to} className={`${chip} inline-flex items-center gap-1`}>
                    Panjang {s.from}-{s.to}: {fmt(s.len)} (m)
                    {!readOnly && (
                      <button type="button" aria-label={`Tambah titik di sisi ${s.from}-${s.to}`} className="grid h-5 w-5 place-items-center rounded-full bg-slate-100 text-slate-600 hover:bg-primary/20" onClick={() => setInner(insertInnerDot(inner, i))}>
                        <Plus className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <p className="text-slate-500">Bentuk dak ini terpisah dari dinding luar. Ruangan lantai 2 yang kena tangga: gambar ulang bentuknya di sini.</p>
            </>
          )}
        </div>
        <div className="flex flex-col gap-1.5" data-testid="room-voids">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-600">Void (lubang di dalam dak)</span>
            {voids.length > 0 && <span className={chip}>Luas void {fmt(roomVoidArea(r))} m²</span>}
            {!readOnly && (
              <button type="button" data-testid="add-void" className="rounded-full border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50" onClick={() => setVoids([...voids, templateVoid(r, rc, rabUid())])}>
                Tambah void ke ruangan ini
              </button>
            )}
          </div>
          {voids.map((v, vi) => (
            <div key={v.id} className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-slate-50 p-2" data-testid="void-card">
              <div className="flex items-center gap-2">
                <b>Void {vi + 1}</b>
                <span className={chip}>{fmt(polyArea(v.pts.map((d) => [d.x, d.y] as Pt)))} m²</span>
                {!readOnly && (
                  <button type="button" aria-label={`Hapus void ${vi + 1}`} className="ml-auto grid h-6 w-6 place-items-center text-slate-400 hover:text-red-700" onClick={() => setVoids(voids.filter((_, j) => j !== vi))}>
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {v.pts.map((d, i) => (
                  <div key={d.k} className="flex items-center gap-1.5">
                    <b className="w-5 text-center">{d.k}</b>
                    x
                    <DraftNumber value={d.x} decimals={2} disabled={readOnly} aria-label={`Void ${vi + 1} titik ${d.k} x`} onCommit={(val) => setVoids(voids.map((w, wi) => (wi === vi ? { ...w, pts: w.pts.map((q, j) => (j === i ? { ...q, x: val } : q)) } : w)))} className="h-7 w-16 rounded border border-slate-200 px-1 text-right" />
                    y
                    <DraftNumber value={d.y} decimals={2} disabled={readOnly} aria-label={`Void ${vi + 1} titik ${d.k} y`} onCommit={(val) => setVoids(voids.map((w, wi) => (wi === vi ? { ...w, pts: w.pts.map((q, j) => (j === i ? { ...q, y: val } : q)) } : w)))} className="h-7 w-16 rounded border border-slate-200 px-1 text-right" />
                    {!readOnly && (
                      <button type="button" aria-label={`Tambah titik setelah ${d.k}`} className="grid h-5 w-5 place-items-center rounded-full bg-slate-100 text-slate-600 hover:bg-primary/20" onClick={() => setVoids(voids.map((w, wi) => (wi === vi ? { ...w, pts: insertInnerDot(w.pts, i) } : w)))}>
                        <Plus className="h-3 w-3" />
                      </button>
                    )}
                    {!readOnly && v.pts.length > 3 && (
                      <button type="button" aria-label={`Hapus titik ${d.k} void ${vi + 1}`} className="grid h-6 w-6 place-items-center text-slate-400 hover:text-red-700" onClick={() => setVoids(voids.map((w, wi) => (wi === vi ? { ...w, pts: w.pts.filter((_, j) => j !== i) } : w)))}>
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {voids.length === 0 && <p className="text-slate-500">Void mengurangi luas dak (mis. lubang tangga atau double height). Template awal seluas ruangan; ubah titiknya sesuai bentuk lubang. Bagian yang tidak didak di tepi cukup dengan mengubah garis luar dak.</p>}
        </div>
        </div>
      )}
    </div>
  );
}
