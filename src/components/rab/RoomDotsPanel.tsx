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
import { roomArea } from '@/lib/rab/rabGeom';
import {
  defaultInnerPolygon,
  hasInnerSlab,
  innerSlabArea,
  insertInnerDot,
  roomVoidArea,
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
  const autoVoid = inner ? Math.max(0, Math.round((roomArea(r) - innerSlabArea(r)) * 100) / 100) : 0;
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

      <label className="inline-flex min-h-[32px] items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          className="h-4 w-4 accent-primary"
          checked={hasSlab(r, site)}
          disabled={readOnly}
          onChange={(e) => onPatch(r.id, { slab: e.target.checked })}
          aria-label="Dak beton di atas ruangan"
        />
        Dak beton di atas ruangan
        <span className="text-xs text-slate-500">{typeof r.slab === 'boolean' ? '(diatur manual)' : '(otomatis)'}</span>
      </label>

      {/* Notulen 02 (A.1): saklar void di atas card Dak Ruangan. ON = garis luar dak bisa digeser di denah; sisa ruangan = void. */}
      {showSlab && (
        <button
          type="button"
          role="switch"
          aria-checked={!!inner}
          disabled={readOnly}
          data-testid="room-void-switch"
          onClick={() => setInner(inner ? undefined : defaultInnerPolygon(r, rc))}
          className="inline-flex min-h-[32px] items-center gap-2 self-start text-sm font-semibold text-slate-800 disabled:opacity-50"
        >
          <span className={`relative inline-block h-5 w-9 shrink-0 rounded-full transition-colors ${inner ? 'bg-primary' : 'bg-slate-300'}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${inner ? 'left-[1.125rem]' : 'left-0.5'}`} />
          </span>
          Buat Void di Ruangan Ini
        </button>
      )}

      {showSlab && (
        <div className="flex flex-col gap-3 rounded-control border border-yellow-300 bg-yellow-50/40 p-2.5" data-testid="room-slab-editor">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-slate-800">Dak Ruangan</span>
            <span className={chip} data-testid="slab-total">
              Luas dak {fmt(Math.max(0, (inner ? innerSlabArea(r) : roomArea(r)) - roomVoidArea(r)))} m²
            </span>
            <span className="text-slate-500">= garis luar dak (kuning); sisa ruangan otomatis void (abu-abu)</span>
          </div>
        <div className="flex flex-col gap-1.5" data-testid="inner-slab">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-600">Garis luar dak</span>
            {inner ? (
              <>
                <span className={chip}>Luas dak {fmt(innerSlabArea(r))} m² (ruangan {fmt(roomArea(r))} m²)</span>
              </>
            ) : (
              <span className="text-slate-500">ikut bentuk ruangan (nyalakan &quot;Buat Void di Ruangan Ini&quot; untuk mengubah)</span>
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
            <span className="font-semibold text-slate-600">Void otomatis</span>
            <span className={chip} data-testid="auto-void">
              {fmt(autoVoid)} m²{autoVoid > 0 ? ' (bagian ruangan yang tidak tertutup dak, abu-abu di denah)' : ' (dak menutup seluruh ruangan)'}
            </span>
          </div>
          {voids.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-control border border-amber-200 bg-amber-50 p-2" data-testid="legacy-voids">
              <span className="text-amber-800">Void manual lama: {fmt(roomVoidArea(r))} m² (masih mengurangi dak). Sekarang void dibuat otomatis dari bentuk dak.</span>
              {!readOnly && (
                <button type="button" className="rounded-full border border-amber-300 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100" onClick={() => setVoids([])}>
                  Hapus void manual
                </button>
              )}
            </div>
          )}
          <p className="text-slate-500">Dak bawaan = seluas ruangan (P × L; dengan Ukuran gross sudah termasuk dinding), jadi tidak ada void. Nyalakan &quot;Buat Void di Ruangan Ini&quot; lalu geser titik dak di denah (X + klik kiri titik = hapus titik); sisa ruangan yang tidak tertutup otomatis jadi void.</p>
        </div>
        </div>
      )}
    </div>
  );
}
