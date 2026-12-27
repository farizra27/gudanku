'use client';

/**
 * DWG Notulen 01 T3: panel di kartu ruangan untuk
 *  - titik sudut berlabel A, B, C, D (+ panjang tiap segmen),
 *  - Merge / Unmerge Ruang Ekstra ke ruangan induk,
 *  - Dak Ruangan Dalam terpisah (Vector Dots: tambah titik di sisi, edit koordinat).
 */
import React from 'react';
import { Plus } from 'lucide-react';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { useAnnounceDakMenu } from '@/lib/rab/sideFocus';
import { floorKey, layoutSite } from '@/lib/rab/rabPlan';
import { fmt } from '@/lib/rab/rabRooms';
import { areaHasDak, hasSlab } from '@/lib/rab/rabStructure';
import { previewDakLantai, type DakLantaiPreview } from '@/lib/rab/rabDakLantai';
import { roomArea } from '@/lib/rab/rabGeom';
import {
  defaultInnerPolygon,
  innerIsRoom,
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

const chip = 'rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700';

export function RoomDotsPanel({
  site,
  room: r,
  readOnly,
  onPatch,
  onSite,
}: {
  site: RabSiteModel;
  room: RabRoom;
  readOnly: boolean;
  onPatch: (id: string, p: Partial<RabRoom>) => void;
  /** Revisi 10 Des malam: simpan seluruh site (untuk pindah ke aturan Ruangan Dak Lantai). */
  onSite?: (next: RabSiteModel) => void;
}) {
  const [dakPrev, setDakPrev] = React.useState<DakLantaiPreview | null>(null);
  useAnnounceDakMenu();
  const legacy = !site.dak_lantai;
  // Revisi 10 Des malam: lantai paling bawah (urutan Kelola Lantai) tidak punya lantai di bawahnya → tanpa dak lantai/void.
  const lowest = !legacy && floorKey(r) === Math.min(...site.rooms.map(floorKey));
  const rc = layoutSite(site).get(r.id);
  if (!rc) return null;
  const parent = mergeParentOf(site, r);
  const kids = mergedChildren(site, r);
  const inner = r.inner_slab_polygon;
  /** Area: pilihan ini sama dengan centang "Dak lantai" di Pengaturan Area. */
  const dakOn = r.area && !legacy ? areaHasDak(site, r) : hasSlab(r, site);
  const setDak = (on: boolean) => onPatch(r.id, { slab: on, ...(r.area && !legacy ? { area: { ...r.area, opts: { ...r.area.opts, dak: on } } } : {}) });
  const showSlab = dakOn && !lowest;
  const voids = r.voids || [];
  const autoVoid = inner ? Math.max(0, Math.round((roomArea(r) - innerSlabArea(r)) * 100) / 100) : 0;
  const setVoids = (next: NonNullable<RabRoom['voids']>) => onPatch(r.id, { voids: next.length ? next : undefined });
  const setInner = (next: NonNullable<RabRoom['inner_slab_polygon']> | undefined) => onPatch(r.id, { inner_slab_polygon: next && next.length >= 3 ? next : undefined });

  return (
    <div className="flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-3 text-xs" data-testid="room-dots-panel">
      {/* Notulen 02 (A.2): "Titik sudut & panjang sisi" dan "Gabung ruangan" diganti titik sudut tambahan (ruangan banyak sisi).
          Ruangan lama yang sudah digabung tetap bisa dilepas. */}
      {(parent || kids.length > 0) && (
        <div className="flex flex-wrap items-center gap-2" data-testid="legacy-merge">
          {parent ? (
            <>
              <span className={chip}>
                Digabung ke {parent.name} · total {fmt(mergedTotalArea(site, parent, roomArea))} m²
              </span>
              {!readOnly && (
                <button type="button" className="rounded-full border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50" onClick={() => onPatch(r.id, { merged_into_id: undefined })}>
                  Unmerge
                </button>
              )}
            </>
          ) : (
            <span className={chip}>
              Menggabung {kids.map((k) => k.name).join(', ')} · total {fmt(mergedTotalArea(site, r, roomArea))} m²
            </span>
          )}
        </div>
      )}

      {/* Notulen 02 (Fariz 9 Des): dua mode dak. "Menggunakan Dak" = room.slab true; switch void hanya muncul bila ruangan memakai dak. */}
      <div className="flex flex-col gap-1.5" data-testid="room-dak-mode">
        {legacy && (
          <div className="flex flex-col gap-1.5 rounded-control border border-amber-300 bg-amber-50 p-2 text-amber-900" data-testid="dak-legacy">
            <span>
              Proyek ini masih memakai <b>aturan lama</b>: dak &amp; void dihitung sebagai dak <b>di atas</b> ruangan. Aturan baru: dak = lantai ruangan itu sendiri, void dibuat di ruangan lantai atas.
            </span>
            {!readOnly && onSite && !dakPrev && (
              <button type="button" className="self-start rounded-full border border-amber-400 bg-white px-3 py-1 font-semibold hover:bg-amber-100" data-testid="dak-legacy-preview" onClick={() => setDakPrev(previewDakLantai(site))}>
                Pindah ke Ruangan Dak Lantai…
              </button>
            )}
            {dakPrev && onSite && (
              <div className="flex flex-col gap-1.5" data-testid="dak-legacy-confirm">
                <span>
                  Luas dak total: <b>{fmt(dakPrev.before)} m²</b> → <b>{fmt(dakPrev.after)} m²</b>
                  {Math.abs(dakPrev.after - dakPrev.before) < 0.01 ? ' (sama)' : ' (berubah karena bentuk lantai atas berbeda dengan lantai bawah)'}. {dakPrev.moved} bentuk dak/void dipindah ke ruangan lantai atas.
                  {dakPrev.dropped.length > 0 && ` Tidak punya ruangan di atasnya (dibuang): ${dakPrev.dropped.join(', ')}.`}
                </span>
                <div className="flex gap-2">
                  <button type="button" className="rounded-full bg-primary px-3 py-1 font-semibold text-primary-fg" data-testid="dak-legacy-apply" onClick={() => { onSite(dakPrev.next); setDakPrev(null); }}>
                    Pindahkan
                  </button>
                  <button type="button" className="rounded-full border border-slate-300 bg-white px-3 py-1 font-semibold" onClick={() => setDakPrev(null)}>
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        <span className="text-sm font-semibold text-slate-700">
          {legacy ? 'Dak di atas ruangan (aturan lama)' : 'Ruangan Dak Lantai'} <span className="text-xs font-normal text-slate-500">{typeof r.slab === 'boolean' ? '(diatur manual)' : '(otomatis)'}</span>
        </span>
        <div role="radiogroup" aria-label="Ruangan Dak Lantai" className="inline-flex self-start rounded-control border border-slate-200 bg-slate-50 p-0.5">
          {([true, false] as const).map((on) => {
            const active = dakOn === on && !(lowest && on);
            return (
              <button
                key={String(on)}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={readOnly || (lowest && on)}
                data-testid={on ? 'dak-mode-on' : 'dak-mode-off'}
                onClick={() => setDak(on)}
                className={`min-h-[32px] rounded-[6px] px-3 text-sm font-semibold transition-colors disabled:opacity-50 ${active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {on ? 'Dengan Dak' : 'Tanpa Dak'}
              </button>
            );
          })}
        </div>
        {!legacy && <p className="text-xs text-slate-500" data-testid="dak-mode-help">
          Apakah ruangan ini dibangun menggunakan dak lantai seperti lantai 2 ke atas? Jika Iya, anda bisa membuat Void di ruangan ini, jika Tidak maka sifat dari ruangan ini adalah seperti lantai dasar.
          {lowest && <b className="mt-1 block text-amber-700">Ruangan ini ada di lantai paling bawah, jadi tidak bisa memakai dak lantai atau void. Naikkan lantai lain (mis. Basement) ke urutan pertama di Kelola Lantai bila perlu.</b>}
        </p>}
      </div>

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
            <span className="text-slate-500">= garis luar dak (ungu); sisa ruangan otomatis void (abu-abu)</span>
          </div>
        <div className="flex flex-col gap-1.5" data-testid="inner-slab">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-600">Garis luar dak</span>
            {inner ? (
              <>
                <span className={chip}>Luas dak {fmt(innerSlabArea(r))} m² (ruangan {fmt(roomArea(r))} m²)</span>
                {!readOnly && !innerIsRoom(r, rc) && (
                  <button type="button" className="min-h-[32px] rounded-full border border-violet-300 bg-white px-3 py-1 font-semibold text-violet-800 hover:bg-violet-50" onClick={() => setInner(defaultInnerPolygon(r, rc))} data-testid="dak-as-room" title="Kembalikan garis dak ke bentuk ruangan">
                    Samakan dengan bentuk ruangan
                  </button>
                )}
              </>
            ) : (
              <span className="text-slate-500">ikut bentuk ruangan (nyalakan &quot;Buat Void di Ruangan Ini&quot; untuk mengubah)</span>
            )}
          </div>
          {inner && (
            <>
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
              {fmt(autoVoid)} m²{autoVoid > 0 ? ' (bagian ruangan yang menjadi void)' : ' (dak menutup seluruh ruangan)'}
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
          <p className="text-slate-500">Dak bawaan = bentuk ruangan (juga yang bersisi banyak atau miring), jadi tidak ada void. Nyalakan &quot;Buat Void di Ruangan Ini&quot; lalu geser dots ungu di denah (X + klik kiri dots = hapus dots); dots menempel ke sudut ruangan, dan sisa ruangan yang tidak tertutup otomatis jadi void. Dots dak hanya bisa diedit saat menu ini terbuka atau saat Dak Lantai aktif di Tampilan Elemen (Layer).</p>
        </div>
        </div>
      )}
    </div>
  );
}
