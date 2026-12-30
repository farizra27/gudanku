'use client';

/**
 * Revisi 16 Des (HP): halaman penuh "Edit Ruangan".
 * - Top bar: tombol kembali + judul (kiri), tombol menu (kanan) berisi tab Lantai dan daftar ruangan tiap lantai.
 * - Banner: denah lantai yang dipusatkan ke ruangan yang diedit, penanda (nama + ukuran) menempel ke ruangan,
 *   badge Lantai melayang di pojok kanan atas.
 * - Revisi 16 Des sore: banner bisa di-zoom (roda mouse, cubit 2 jari, tombol +/−) dan digeser (drag 1 jari / mouse);
 *   tombol ⤢ mengembalikan tampilan awal. Penanda ikut menempel ke ruangan.
 * - Di bawah banner: form Edit Ruangan seperti biasa (RoomsListSection mode solo).
 * - 20 Des: tombol "Tambah Dots" (HP belum punya X + klik): pilih dua dots yang bersebelahan + jarak dari dots pertama,
 *   pratinjau di banner, lalu "Taruh". Huruf dots ditampilkan di banner.
 * - 26 Des: tombol "Hapus Dots": pilih huruf dots (atau ketuk dots di banner), pratinjau dinding gabungan, lalu "Hapus".
 *   Kedua tombol dots pindah ke satu baris di bawah banner supaya tidak menutupi denah.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, Check, ChevronLeft, CirclePlus, Layers, Maximize2, Menu, Minus, Plus, Redo2, Save, Trash2, Undo2, X } from 'lucide-react';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { drawFloor, floorKey, floorsOf, layoutFloor, roomPolyOf, viewSite } from '@/lib/rab/rabPlan';
import { deleteRoomDot, dotName, insertRoomDot, settleAfterDelete } from '@/lib/rab/rabRoomShape';
import { openingTypes, roomOpenings } from '@/lib/rab/rabRooms';
import { roomArea, type Pt } from '@/lib/rab/rabGeom';
import { floorName } from '@/lib/rab/rabFloors';
import { fmt } from '@/lib/rab/rabRooms';
import { RoomsListSection } from './SiteFormSections';
import { extraWallSnap } from './planSnap';
import { renderPrim } from './planPrim';
import { ExtraWallCanvas, type ExtraWallSel } from './ExtraWallCanvas';
import { extraWallPts } from '@/lib/rab/rabExtraWall';
import { moveExtraWall, saveExtraWall } from '@/lib/rab/rabExtraWallEdit';
import { columnsOf } from '@/lib/rab/rabStructure';
import { useSideFocus } from '@/lib/rab/sideFocus';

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
  onSaveNow,
  savedAt,
  canUndo = false,
  canRedo = false,
  onCalc,
}: {
  /** 27 Des: buka Kalkulator di atas halaman ini. */
  onCalc?: () => void;
  /** Undo/Redo riwayat editor DWG (sama dengan tombol di top bar editor). */
  onUndo?: () => void;
  onRedo?: () => void;
  /** Update 22 Des: tombol simpan (ikon) di kiri menu hamburger, sama dengan Simpan di top bar editor. */
  onSaveNow?: () => void;
  savedAt?: number | null;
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

  // Zoom & geser banner: layar = (dunia − (vx,vy)) × s × k + (ox,oy). Reset saat ganti ruangan.
  const [zp, setZp] = useState({ k: 1, ox: 0, oy: 0 });
  useEffect(() => setZp({ k: 1, ox: 0, oy: 0 }), [roomId]);
  const zoomAt = (px: number, py: number, f: number) =>
    setZp((z) => {
      const k = Math.min(12, Math.max(0.25, z.k * f));
      const r = k / z.k;
      return { k, ox: px - (px - z.ox) * r, oy: py - (py - z.oy) * r };
    });
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number } | null>(null);
  const localPt = (e: { clientX: number; clientY: number }) => {
    const el = bannerRef.current;
    if (!el) return { x: 0, y: 0 };
    const b = el.getBoundingClientRect();
    // Skala UI (CSS zoom) membuat ukuran tampil ≠ clientWidth; ubah ke koordinat banner.
    const fx = el.clientWidth ? b.width / el.clientWidth : 1;
    const fy = el.clientHeight ? b.height / el.clientHeight : 1;
    return { x: (e.clientX - b.left) / (fx || 1), y: (e.clientY - b.top) / (fy || 1) };
  };
  useEffect(() => {
    const el = bannerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = localPt(e);
      zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onPtrDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    ptrs.current.set(e.pointerId, localPt(e));
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
    }
  };
  const onPtrMove = (e: React.PointerEvent) => {
    const prev = ptrs.current.get(e.pointerId);
    if (!prev) return;
    const p = localPt(e);
    if (ptrs.current.size >= 2 && pinch.current) {
      const others = [...ptrs.current.entries()].filter(([id]) => id !== e.pointerId).map(([, v]) => v);
      const o = others[0];
      const d = Math.hypot(p.x - o.x, p.y - o.y) || 1;
      const mid = { x: (p.x + o.x) / 2, y: (p.y + o.y) / 2 };
      const pmid = { x: (prev.x + o.x) / 2, y: (prev.y + o.y) / 2 };
      const f = d / pinch.current.d;
      pinch.current = { d };
      setZp((z) => {
        const k = Math.min(12, Math.max(0.25, z.k * f));
        const r = k / z.k;
        return { k, ox: mid.x - (pmid.x - z.ox) * r, oy: mid.y - (pmid.y - z.oy) * r };
      });
    } else {
      setZp((z) => ({ ...z, ox: z.ox + p.x - prev.x, oy: z.oy + p.y - prev.y }));
    }
    ptrs.current.set(e.pointerId, p);
  };
  const onPtrUp = (e: React.PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size < 2) pinch.current = null;
  };

  const vs = useMemo(() => viewSite(site, 'canvas'), [site]);
  const dr = useMemo(() => drawFloor(vs, floor, { stairLabel: null }), [vs, floor]);
  const rc = room ? dr.pos.get(room.id) : undefined;
  const poly: Pt[] = room && rc ? roomPolyOf(room, rc) : [];

  const view = useMemo(() => {
    if (!poly.length) return null;
    // Dinding Tambahan ikut masuk bingkai supaya dots-nya terjangkau.
    const all = [...poly, ...(room?.extra_walls || []).flatMap((w) => extraWallPts(w, poly))];
    const xs = all.map((q) => q[0]);
    const ys = all.map((q) => q[1]);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const W = bw;
    const H = BANNER_H;
    // Ruangan menempati ±46% lebar × 58% tinggi banner (ruangan sekitar tetap terlihat); sisi kanan untuk penanda.
    const areaW = W * 0.46;
    const areaH = H * 0.58;
    const s = Math.min(areaW / Math.max(0.5, x1 - x0), areaH / Math.max(0.5, y1 - y0));
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const vx = cx - (W * 0.36) / s;
    // 26 Des: sedikit di atas tengah supaya dots bawah tidak tertutup tombol zoom.
    const vy = cy - (H * 0.4) / s;
    // Zoom & geser pengguna.
    const S = s * zp.k;
    const fvx = vx - zp.ox / S;
    const fvy = vy - zp.oy / S;
    const toPx = (q: Pt) => [(q[0] - fvx) * S, (q[1] - fvy) * S] as const;
    // Titik tempel penanda: titik paling kanan ruangan (tengah sisi kanan).
    const rx = Math.max(...poly.map((q) => q[0]));
    const ry = poly.map((q) => q[1]);
    const rightY = (Math.min(...ry) + Math.max(...ry)) / 2;
    const anchor = toPx([rx, rightY]);
    return { vx: fvx, vy: fvy, vw: W / S, vh: H / S, s: S, anchor, roomPx: toPx([x1, y0]) };
  }, [poly, bw, zp, room]);

  // Sisi yang sedang diedit di form (panjang / penempatan / tinggi parapet) → disorot kuning juga di banner.
  const sf = useSideFocus();
  const hotSide = room && sf && sf.roomId === room.id && poly.length > 1 ? [poly[sf.side % poly.length], poly[(sf.side + 1) % poly.length]] : null;

  // Tambah Dots (HP): a = dots pertama, b = dots kedua (harus bersebelahan), d = jarak dari a (m).
  const [dotAdd, setDotAdd] = useState<{ a: number; b: number; d: number } | null>(null);
  // Hapus Dots (HP): indeks dots yang akan dihapus.
  const [dotDel, setDotDel] = useState<number | null>(null);
  useEffect(() => {
    setDotAdd(null);
    setDotDel(null);
  }, [roomId]);
  const N = poly.length;
  // Jumlah dots berubah (Undo/Redo, tambah, kembalikan kotak): huruf bergeser, jadi pilihan lama tidak berlaku lagi.
  useEffect(() => setDotDel(null), [N]);
  const sideLen = (i: number) => (N ? Math.hypot(poly[(i + 1) % N][0] - poly[i][0], poly[(i + 1) % N][1] - poly[i][1]) : 0);
  const neighbours = (a: number) => (N ? Array.from(new Set([(a + N - 1) % N, (a + 1) % N])) : []);
  /** Sisi (indeks Pi→Pi+1) dan posisi t (0..1 dari Pi) untuk pilihan saat ini. */
  const dotPlan = (() => {
    if (!dotAdd || N < 3) return null;
    const { a, b } = dotAdd;
    const fwd = b === (a + 1) % N;
    const back = a === (b + 1) % N;
    if (!fwd && !back) return null;
    const side = fwd ? a : b;
    const L = sideLen(side);
    if (L <= 0.1) return null;
    const d = Math.min(L - 0.05, Math.max(0.05, Number(dotAdd.d) || 0));
    const t = fwd ? d / L : 1 - d / L;
    const p0 = poly[side];
    const p1 = poly[(side + 1) % N];
    return { side, t, L, d, at: [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t] as Pt, seg: [p0, p1] as [Pt, Pt] };
  })();
  const openDotAdd = () => {
    if (N < 3) return;
    const a = 0;
    const b = 1 % N;
    setDotDel(null);
    setDotAdd({ a, b, d: Math.round((sideLen(0) / 2) * 100) / 100 });
  };
  const pickDot = (which: 'a' | 'b', v: number) =>
    setDotAdd((cur) => {
      if (!cur) return cur;
      let { a, b } = cur;
      if (which === 'a') {
        a = v;
        if (!neighbours(a).includes(b)) b = (a + 1) % N;
      } else b = v;
      const side = b === (a + 1) % N ? a : b;
      return { a, b, d: Math.round((sideLen(side) / 2) * 100) / 100 };
    });
  const placeDot = () => {
    if (!dotPlan || !room || readOnly) return;
    // Sama seperti X + klik di kanvas: posisi denah ruangan lantai ini dibekukan dulu agar tidak bergeser.
    const pos = layoutFloor(site.rooms.filter((r) => floorKey(r) === floor));
    const s0: RabSiteModel = { ...site, rooms: site.rooms.map((r) => (pos.has(r.id) ? { ...r, x: pos.get(r.id)!.x, y: pos.get(r.id)!.y } : r)) };
    const r0 = s0.rooms.find((x) => x.id === room.id);
    if (!r0) return;
    const next = insertRoomDot(r0, dotPlan.side, dotPlan.t, r0.openings ?? roomOpenings(r0, s0).map((o) => ({ type_id: o.type.id, count: o.count })), openingTypes(s0));
    onSave({ ...s0, opening_types: s0.opening_types?.length ? s0.opening_types : openingTypes(s0), rooms: s0.rooms.map((x) => (x.id === r0.id ? next : x)) });
    setDotAdd(null);
  };

  const delPlan = dotDel != null && N > 3 && dotDel < N ? { j: dotDel, prev: (dotDel + N - 1) % N, next: (dotDel + 1) % N } : null;
  const removeDot = () => {
    if (!delPlan || !room || readOnly) return;
    // Sama seperti X + klik dots di kanvas: posisi denah dibekukan dulu, lalu dua sisi di dots itu digabung.
    const pos = layoutFloor(site.rooms.filter((r) => floorKey(r) === floor));
    const s0 = frozen();
    const r0 = s0.rooms.find((x) => x.id === room.id);
    const rc = pos.get(room.id);
    if (!r0 || !rc) return;
    const next = settleAfterDelete(r0, deleteRoomDot(r0, delPlan.j, r0.openings ?? roomOpenings(r0, s0).map((o) => ({ type_id: o.type.id, count: o.count })), openingTypes(s0)), rc, delPlan.j);
    onSave({ ...s0, opening_types: s0.opening_types?.length ? s0.opening_types : openingTypes(s0), rooms: s0.rooms.map((x) => (x.id === r0.id ? next : x)) });
    setDotDel(null);
  };

  // Update 22 Des: dots Dinding Tambahan ruangan ini bisa diseret langsung di banner.
  const [xwSel, setXwSel] = useState<ExtraWallSel | null>(null);
  useEffect(() => setXwSel(null), [roomId]);
  const hasXw = !!room?.extra_walls?.length;
  const xwSnap = useMemo(() => (hasXw ? extraWallSnap(site, floor, dr.pos, columnsOf(site, floor, dr.pos).map((c) => [c.x, c.y] as Pt)) : null), [hasXw, site, floor, dr]);
  /** Posisi ruangan lantai ini dibekukan dulu supaya tata otomatis tidak bergeser. */
  const frozen = (): RabSiteModel => {
    const pos = layoutFloor(site.rooms.filter((r) => floorKey(r) === floor));
    return { ...site, rooms: site.rooms.map((r) => (pos.has(r.id) ? { ...r, x: pos.get(r.id)!.x, y: pos.get(r.id)!.y } : r)) };
  };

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
          {onCalc && (
            <button type="button" onClick={onCalc} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-slate-800 shadow-md" aria-label="Kalkulator" title="Kalkulator" data-testid="room-page-calc">
              <Calculator className="h-5 w-5" />
            </button>
          )}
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
          {!readOnly && onSaveNow && (
            <button
              type="button"
              onClick={() => {
                // Isian yang masih difokus dikirim dulu, baru disimpan.
                (document.activeElement as HTMLElement | null)?.blur?.();
                window.setTimeout(onSaveNow, 0);
              }}
              className="grid h-10 w-10 place-items-center rounded-full bg-action text-slate-900 shadow-md active:brightness-95"
              aria-label={savedAt ? 'Tersimpan' : 'Simpan'}
              title={savedAt ? 'Tersimpan' : 'Simpan'}
              data-testid="room-page-save"
            >
              {savedAt ? <Check className="h-5 w-5" /> : <Save className="h-5 w-5" />}
            </button>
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
            style={{ height: BANNER_H, touchAction: 'none', cursor: ptrs.current.size ? 'grabbing' : 'grab' }}
            data-testid="room-page-banner"
            onPointerDown={onPtrDown}
            onPointerMove={onPtrMove}
            onPointerUp={onPtrUp}
            onPointerCancel={onPtrUp}
          >
            {view && room ? (
              <>
                <svg viewBox={`${view.vx} ${view.vy} ${view.vw} ${view.vh}`} className="absolute inset-0 h-full w-full" pointerEvents="none">
                  <g opacity={0.55}>{dr.prims.map((p, i) => renderPrim(p, i))}</g>
                  <polygon points={poly.map((q) => q.join(',')).join(' ')} fill="#facc15" fillOpacity={0.35} stroke="#ca8a04" strokeWidth={3 / view.s} strokeLinejoin="round" />
                  {dotPlan && (
                    <g data-testid="room-page-dot-preview">
                      <line x1={dotPlan.seg[0][0]} y1={dotPlan.seg[0][1]} x2={dotPlan.seg[1][0]} y2={dotPlan.seg[1][1]} stroke="#2563eb" strokeWidth={6 / view.s} strokeLinecap="round" opacity={0.55} />
                      <circle cx={dotPlan.at[0]} cy={dotPlan.at[1]} r={9 / view.s} fill="#2563eb" stroke="#fff" strokeWidth={2.5 / view.s} />
                      <text x={dotPlan.at[0]} y={dotPlan.at[1]} fontSize={11 / view.s} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#fff">+</text>
                    </g>
                  )}
                  {delPlan && (
                    <g data-testid="room-page-dot-del-preview">
                      <path d={`M${poly[delPlan.prev].join(',')} L${poly[delPlan.j].join(',')} L${poly[delPlan.next].join(',')}`} fill="none" stroke="#dc2626" strokeWidth={4 / view.s} strokeDasharray={`${7 / view.s} ${5 / view.s}`} />
                      <line x1={poly[delPlan.prev][0]} y1={poly[delPlan.prev][1]} x2={poly[delPlan.next][0]} y2={poly[delPlan.next][1]} stroke="#2563eb" strokeWidth={5 / view.s} strokeLinecap="round" />
                    </g>
                  )}
                  {poly.map((q, i) => {
                    const del = delPlan?.j === i;
                    return (
                      <g key={i} data-testid="room-page-dot">
                        <circle cx={q[0]} cy={q[1]} r={(del ? 11 : 8) / view.s} fill={del ? '#dc2626' : '#fff'} stroke={del ? '#fff' : '#ca8a04'} strokeWidth={2 / view.s} />
                        <text x={q[0]} y={q[1]} fontSize={(del ? 12 : 9.5) / view.s} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill={del ? '#fff' : '#a16207'}>
                          {dotName(i)}
                        </text>
                      </g>
                    );
                  })}
                  {xwSnap && (
                    <ExtraWallCanvas
                      items={[{ room, poly }]}
                      sel={xwSel}
                      showDots={room.id}
                      toWorld={(cx, cy) => {
                        const p = localPt({ clientX: cx, clientY: cy });
                        return { x: view.vx + p.x / view.s, y: view.vy + p.y / view.s };
                      }}
                      k={55 / view.s}
                      wallT={dr.wallT || 0.12}
                      readOnly={readOnly}
                      xHeld={() => false}
                      snapDot={xwSnap.dot}
                      snapMove={xwSnap.move}
                      onSelect={setXwSel}
                      onMove={(rid, id, world) => onSave(moveExtraWall(frozen(), rid, id, world, dr.pos))}
                      onPut={(rid, id, w) => onSave(saveExtraWall(frozen(), rid, id, w, dr.pos))}
                    />
                  )}
                  {hotSide && <line x1={hotSide[0][0]} y1={hotSide[0][1]} x2={hotSide[1][0]} y2={hotSide[1][1]} stroke="#f59e0b" strokeWidth={8 / view.s} strokeLinecap="round" opacity={0.9} data-testid="room-page-hot-side" />}
                  {/* Hapus Dots terbuka: dots bisa diketuk langsung (area sentuh lebih besar dari gambarnya) */}
                  {dotDel != null &&
                    N > 3 &&
                    poly.map((q, i) => (
                      <circle
                        key={i}
                        cx={q[0]}
                        cy={q[1]}
                        r={18 / view.s}
                        fill="transparent"
                        pointerEvents="all"
                        className="cursor-pointer"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDotDel(i);
                        }}
                        data-testid="room-page-dot-hit"
                      />
                    ))}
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
                      <div className="pointer-events-none absolute rounded-control border border-slate-200 bg-white/95 px-2.5 py-1.5 shadow-md backdrop-blur" style={{ left: tx, top: ty, width: tagW }} data-testid="room-page-tag">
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
            {view && room && (
              <div className="absolute bottom-2.5 left-2.5 flex items-center overflow-hidden rounded-full border border-slate-200 bg-white/95 shadow-md" data-testid="room-page-zoom">
                <button type="button" className="grid h-9 w-9 place-items-center text-slate-700 active:bg-slate-100" aria-label="Perkecil" title="Perkecil" onClick={() => zoomAt(bw / 2, BANNER_H / 2, 1 / 1.4)} data-testid="room-page-zoom-out">
                  <Minus className="h-4 w-4" />
                </button>
                <span className="min-w-[2.75rem] text-center text-[0.6875rem] font-semibold tabular-nums text-slate-600" data-testid="room-page-zoom-val">{Math.round(zp.k * 100)}%</span>
                <button type="button" className="grid h-9 w-9 place-items-center text-slate-700 active:bg-slate-100" aria-label="Perbesar" title="Perbesar" onClick={() => zoomAt(bw / 2, BANNER_H / 2, 1.4)} data-testid="room-page-zoom-in">
                  <Plus className="h-4 w-4" />
                </button>
                <span className="h-5 w-px bg-slate-200" />
                <button type="button" className="grid h-9 w-9 place-items-center text-slate-700 active:bg-slate-100 disabled:text-slate-300" aria-label="Tampilan awal" title="Tampilan awal" disabled={zp.k === 1 && zp.ox === 0 && zp.oy === 0} onClick={() => setZp({ k: 1, ox: 0, oy: 0 })} data-testid="room-page-zoom-reset">
                  <Maximize2 className="h-4 w-4" />
                </button>
              </div>
            )}
            <span className="pointer-events-none absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-slate-900/85 px-2.5 py-1 text-xs font-semibold text-white shadow-md" data-testid="room-page-floor-badge">
              <Layers className="h-3.5 w-3.5" /> {floorName(site, floor)}
            </span>
          </div>
          {view && room && !readOnly && N >= 3 && (
            <div className="mt-2 grid grid-cols-2 gap-2" data-testid="room-page-dot-actions">
              <button
                type="button"
                onClick={() => (dotAdd ? setDotAdd(null) : openDotAdd())}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-sm font-semibold ${dotAdd ? 'bg-primary/25 text-slate-900 ring-1 ring-primary' : 'border border-slate-200 bg-white text-slate-800 active:bg-slate-100'}`}
                aria-expanded={!!dotAdd}
                data-testid="room-page-add-dot"
              >
                <CirclePlus className="h-4 w-4" /> Tambah Dots
              </button>
              <button
                type="button"
                onClick={() => {
                  setDotAdd(null);
                  setDotDel(dotDel != null ? null : N - 1);
                }}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-sm font-semibold ${dotDel != null ? 'bg-red-50 text-red-700 ring-1 ring-red-400' : 'border border-slate-200 bg-white text-slate-800 active:bg-slate-100'}`}
                aria-expanded={dotDel != null}
                data-testid="room-page-del-dot"
              >
                <Trash2 className="h-4 w-4" /> Hapus Dots
              </button>
            </div>
          )}
          {dotDel != null && room && !readOnly && (
            <div className="mt-2 flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3 text-sm shadow-sm" data-testid="room-page-del-panel">
              {delPlan ? (
                <>
                  <span className="font-semibold text-slate-800">Pilih dots yang dihapus</span>
                  <div className="no-scrollbar flex gap-1.5 overflow-x-auto p-0.5" role="radiogroup" aria-label="Dots yang dihapus">
                    {poly.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        role="radio"
                        aria-checked={dotDel === i}
                        onClick={() => setDotDel(i)}
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full font-bold ${dotDel === i ? 'bg-red-600 text-white' : 'border border-slate-300 bg-white text-slate-800'}`}
                        data-testid={`room-page-del-${dotName(i)}`}
                      >
                        {dotName(i)}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-slate-500">
                    {dotName(delPlan.prev)} dan {dotName(delPlan.next)} akan tersambung lurus (garis biru).{N === 4 ? ' Ruangan menjadi segitiga.' : ' Huruf dots sesudahnya ikut bergeser.'}
                  </span>
                </>
              ) : (
                <span className="text-slate-700">Ruangan ini tinggal 3 dots, jadi tidak bisa dikurangi lagi.</span>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" className="h-9 rounded-control px-3 text-sm font-semibold text-slate-700 ring-1 ring-slate-300" onClick={() => setDotDel(null)} data-testid="room-page-del-cancel">
                  Batal
                </button>
                {delPlan && (
                  <button type="button" className="h-9 rounded-control bg-red-600 px-4 text-sm font-bold text-white active:bg-red-700" onClick={removeDot} data-testid="room-page-del-confirm">
                    Hapus Dots {dotName(delPlan.j)}
                  </button>
                )}
              </div>
            </div>
          )}
          {dotAdd && room && N >= 3 && (
            <div className="mt-2 flex flex-col gap-2 rounded-card border border-slate-200 bg-white p-3 text-sm shadow-sm" data-testid="room-page-dot-panel">
              <div className="flex flex-wrap items-center gap-1.5 text-slate-800">
                <span className="font-semibold">Taruh Dots antara</span>
                <label className="inline-flex items-center gap-1">
                  <span className="sr-only">Dots pertama</span>
                  <select className="h-9 rounded-control border border-slate-300 bg-white px-2 font-bold" value={dotAdd.a} onChange={(e) => pickDot('a', Number(e.target.value))} data-testid="room-page-dot-a">
                    {poly.map((_, i) => (
                      <option key={i} value={i}>
                        {dotName(i)}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="font-semibold">dan</span>
                <label className="inline-flex items-center gap-1">
                  <span className="sr-only">Dots kedua</span>
                  <select className="h-9 rounded-control border border-slate-300 bg-white px-2 font-bold" value={dotAdd.b} onChange={(e) => pickDot('b', Number(e.target.value))} data-testid="room-page-dot-b">
                    {neighbours(dotAdd.a).map((i) => (
                      <option key={i} value={i}>
                        {dotName(i)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {dotPlan && (
                <div className="flex flex-wrap items-center gap-1.5 text-slate-700">
                  <span>Jarak dari Dots {dotName(dotAdd.a)}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step={0.05}
                    min={0.05}
                    max={Math.round((dotPlan.L - 0.05) * 100) / 100}
                    className="h-9 w-20 rounded-control border border-slate-300 px-2 text-right tabular-nums"
                    value={dotAdd.d}
                    onChange={(e) => setDotAdd((c) => (c ? { ...c, d: e.target.value === '' ? 0 : Number(e.target.value) } : c))}
                    aria-label={`Jarak dari Dots ${dotName(dotAdd.a)} (m)`}
                    data-testid="room-page-dot-dist"
                  />
                  <span>m</span>
                  <button type="button" className="rounded-full px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 active:bg-slate-100" onClick={() => setDotAdd((c) => (c ? { ...c, d: Math.round((dotPlan.L / 2) * 100) / 100 } : c))} data-testid="room-page-dot-mid">
                    Tengah
                  </button>
                  <span className="w-full text-xs text-slate-500">
                    Sisi {dotName(dotAdd.a)}–{dotName(dotAdd.b)} panjang {fmt(dotPlan.L)} m. Dots baru tampil biru di denah; huruf dots sesudahnya ikut bergeser.
                  </span>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" className="h-9 rounded-control px-3 text-sm font-semibold text-slate-700 ring-1 ring-slate-300" onClick={() => setDotAdd(null)} data-testid="room-page-dot-cancel">
                  Batal
                </button>
                <button type="button" disabled={!dotPlan} className="h-9 rounded-control bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-50" onClick={placeDot} data-testid="room-page-dot-place">
                  Taruh Dots
                </button>
              </div>
            </div>
          )}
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
