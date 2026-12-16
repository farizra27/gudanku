'use client';

/**
 * Revisi 16 Des (HP): halaman penuh "Edit Ruangan".
 * - Top bar: tombol kembali + judul (kiri), tombol menu (kanan) berisi tab Lantai dan daftar ruangan tiap lantai.
 * - Banner: denah lantai yang dipusatkan ke ruangan yang diedit, penanda (nama + ukuran) menempel ke ruangan,
 *   badge Lantai melayang di pojok kanan atas.
 * - Di bawah banner: form Edit Ruangan seperti biasa (RoomsListSection mode solo).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, Layers, Menu, Redo2, Undo2, X } from 'lucide-react';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { drawFloor, floorKey, floorsOf, roomPolyOf, viewSite } from '@/lib/rab/rabPlan';
import { roomArea, type Pt } from '@/lib/rab/rabGeom';
import { floorName } from '@/lib/rab/rabFloors';
import { fmt } from '@/lib/rab/rabRooms';
import { RoomsListSection } from './SiteFormSections';
import { renderPrim } from './PlanFullscreenEditor';

const BANNER_H = 220;

function sizeLabel(r: RabRoom): string {
  return `${fmt(Number(r.width) || 0)} × ${fmt(Number(r.length) || 0)} m · ${fmt(roomArea(r))} m²`;
}

export function RoomEditPage({
  site,
  readOnly,
  onSave,
  roomId,
  onSelect,
  onClose,
  zoomStyle,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
}: {
  /** Undo/Redo riwayat editor DWG (sama dengan tombol di top bar editor). */
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  site: RabSiteModel;
  readOnly: boolean;
  onSave: (next: RabSiteModel) => void;
  roomId: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  /** Skala UI editor (HP) untuk isi halaman. */
  zoomStyle?: React.CSSProperties;
}) {
  const room = site.rooms.find((r) => r.id === roomId) || null;
  const floor = room ? floorKey(room) : 1;
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuFloor, setMenuFloor] = useState(floor);
  useEffect(() => setMenuFloor(floor), [floor]);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [roomId]);

  // Ukuran banner (lebar mengikuti layar) agar viewBox pas dan penanda bisa dihitung dalam piksel.
  const bannerRef = useRef<HTMLDivElement>(null);
  const [bw, setBw] = useState(360);
  useEffect(() => {
    const el = bannerRef.current;
    if (!el) return;
    const upd = () => setBw(el.clientWidth || 360);
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const vs = useMemo(() => viewSite(site, 'canvas'), [site]);
  const dr = useMemo(() => drawFloor(vs, floor, { stairLabel: null }), [vs, floor]);
  const rc = room ? dr.pos.get(room.id) : undefined;
  const poly: Pt[] = room && rc ? roomPolyOf(room, rc) : [];

  const view = useMemo(() => {
    if (!poly.length) return null;
    const xs = poly.map((q) => q[0]);
    const ys = poly.map((q) => q[1]);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const W = bw;
    const H = BANNER_H;
    // Ruangan menempati ±46% lebar × 60% tinggi banner (ruangan sekitar tetap terlihat); sisi kanan untuk penanda.
    const areaW = W * 0.46;
    const areaH = H * 0.6;
    const s = Math.min(areaW / Math.max(0.5, x1 - x0), areaH / Math.max(0.5, y1 - y0));
    const vw = W / s;
    const vh = H / s;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const vx = cx - (W * 0.36) / s;
    const vy = cy - vh / 2 + 6 / s;
    const toPx = (q: Pt) => [(q[0] - vx) * s, (q[1] - vy) * s] as const;
    // Titik tempel penanda: titik paling kanan ruangan (tengah sisi kanan).
    const rightY = (y0 + y1) / 2;
    const anchor = toPx([x1, rightY]);
    return { vx, vy, vw, vh, s, anchor, roomPx: toPx([x1, y0]) };
  }, [poly, bw]);

  const floors = floorsOf(site);
  const menuRooms = site.rooms.filter((r) => floorKey(r) === menuFloor);

  const title = room?.area ? 'Edit Area' : 'Edit Ruangan';
  const tagW = Math.min(150, bw * 0.36);

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-100" data-testid="room-edit-page" role="dialog" aria-label={title}>
      <div className="flex min-h-0 flex-1 flex-col" style={zoomStyle}>
        {/* Top bar */}
        <div className="relative flex h-14 shrink-0 items-center gap-2 px-3">
          <button
            type="button"
            onClick={onClose}
            className="grid h-10 w-10 place-items-center rounded-full bg-white text-slate-800 shadow-md"
            aria-label="Kembali ke kanvas"
            title="Kembali ke kanvas"
            data-testid="room-page-back"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <h2 className="min-w-0 flex-1 truncate text-base font-bold text-slate-900">{title}</h2>
          {!readOnly && onUndo && (
            <div className="flex items-center rounded-full bg-white shadow-md" data-testid="room-page-history">
              <button type="button" onClick={onUndo} disabled={!canUndo} className="grid h-10 w-10 place-items-center rounded-l-full text-slate-800 disabled:text-slate-300" aria-label="Undo" title="Undo" data-testid="room-page-undo">
                <Undo2 className="h-5 w-5" />
              </button>
              <span className="h-5 w-px bg-slate-200" />
              <button type="button" onClick={onRedo} disabled={!canRedo} className="grid h-10 w-10 place-items-center rounded-r-full text-slate-800 disabled:text-slate-300" aria-label="Redo" title="Redo" data-testid="room-page-redo">
                <Redo2 className="h-5 w-5" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className={`grid h-10 w-10 place-items-center rounded-full shadow-md ${menuOpen ? 'bg-primary/20 text-slate-900 ring-1 ring-primary' : 'bg-white text-slate-800'}`}
            aria-label="Pilih ruangan lain"
            aria-expanded={menuOpen}
            title="Pilih ruangan lain"
            data-testid="room-page-menu"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          {menuOpen && (
            <>
              <button type="button" className="fixed inset-0 z-10 cursor-default bg-slate-900/20" aria-label="Tutup menu" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-3 top-14 z-20 flex max-h-[70dvh] w-[min(20rem,calc(100%-1.5rem))] flex-col overflow-hidden rounded-card border border-slate-200 bg-white shadow-xl" data-testid="room-page-menu-panel">
                <div className="no-scrollbar flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 p-2" role="tablist" aria-label="Lantai">
                  {floors.map((f) => (
                    <button
                      key={f}
                      type="button"
                      role="tab"
                      aria-selected={menuFloor === f}
                      onClick={() => setMenuFloor(f)}
                      className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${menuFloor === f ? 'bg-primary/25 text-slate-900 ring-1 ring-primary' : 'text-slate-600 hover:bg-slate-100'}`}
                      data-testid={`room-page-floor-${f}`}
                    >
                      {floorName(site, f)}
                    </button>
                  ))}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-1.5" role="tabpanel">
                  {menuRooms.length === 0 && <p className="p-3 text-xs text-slate-500">Belum ada ruangan di lantai ini.</p>}
                  {menuRooms.map((r) => {
                    const on = r.id === roomId;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          onSelect(r.id);
                          setMenuOpen(false);
                        }}
                        className={`flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left ${on ? 'bg-primary/15' : 'hover:bg-slate-50'}`}
                        data-testid="room-page-pick"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-900">{r.name}</span>
                          <span className="block text-xs text-slate-500">
                            {r.area ? 'Area · ' : ''}
                            {sizeLabel(r)}
                          </span>
                        </span>
                        {on && <Check className="h-4 w-4 shrink-0 text-slate-700" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
          {/* Banner denah ruangan — menempel di atas (sticky) saat form digulung */}
          <div className="sticky top-0 z-10 -mx-3 bg-slate-100 px-3 pb-3" data-testid="room-page-banner-wrap">
          <div
            ref={bannerRef}
            className="relative overflow-hidden rounded-card border border-slate-200 bg-white bg-[linear-gradient(#eef2f7_1px,transparent_1px),linear-gradient(90deg,#eef2f7_1px,transparent_1px)] bg-[size:20px_20px] shadow-sm"
            style={{ height: BANNER_H }}
            data-testid="room-page-banner"
          >
            {view && room ? (
              <>
                <svg viewBox={`${view.vx} ${view.vy} ${view.vw} ${view.vh}`} className="absolute inset-0 h-full w-full" pointerEvents="none">
                  <g opacity={0.55}>{dr.prims.map((p, i) => renderPrim(p, i))}</g>
                  <polygon points={poly.map((q) => q.join(',')).join(' ')} fill="#facc15" fillOpacity={0.35} stroke="#ca8a04" strokeWidth={3 / view.s} strokeLinejoin="round" />
                </svg>
                {/* Penanda menempel ke ruangan: garis + titik dari sisi kanan ruangan ke label */}
                {(() => {
                  const [ax, ay] = view.anchor;
                  const tx = Math.min(bw - tagW - 10, Math.max(ax + 26, bw * 0.62));
                  const ty = Math.max(40, Math.min(BANNER_H - 50, ay - 22));
                  return (
                    <>
                      <svg className="pointer-events-none absolute inset-0 h-full w-full">
                        <path d={`M${ax},${ay} L${(ax + tx) / 2},${ty + 22} L${tx},${ty + 22}`} fill="none" stroke="#0f172a" strokeWidth={1.5} />
                        <circle cx={ax} cy={ay} r={4.5} fill="#0f172a" stroke="#fff" strokeWidth={2} />
                      </svg>
                      <div className="absolute rounded-control border border-slate-200 bg-white/95 px-2.5 py-1.5 shadow-md backdrop-blur" style={{ left: tx, top: ty, width: tagW }} data-testid="room-page-tag">
                        <div className="truncate text-sm font-bold text-slate-900">{room.name}</div>
                        <div className="text-[0.6875rem] leading-tight text-slate-600">{sizeLabel(room)}</div>
                      </div>
                    </>
                  );
                })()}
              </>
            ) : (
              <p className="grid h-full place-items-center text-sm text-slate-500">Ruangan tidak ditemukan.</p>
            )}
            <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-slate-900/85 px-2.5 py-1 text-xs font-semibold text-white shadow-md" data-testid="room-page-floor-badge">
              <Layers className="h-3.5 w-3.5" /> {floorName(site, floor)}
            </span>
          </div>
          </div>

          {room && (
            <RoomsListSection
              key={room.id}
              site={site}
              readOnly={readOnly}
              onSave={onSave}
              compact
              mode={room.area ? 'areas' : 'rooms'}
              soloId={room.id}
              onSoloDone={onClose}
            />
          )}
        </div>
      </div>
    </div>
  );
}
