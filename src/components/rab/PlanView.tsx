'use client';

/**
 * Denah sederhana (Tahap F): ruangan kotak P × L, dinding 3 garis, pintu & jendela dari tipe bukaan.
 * - Geser ruangan untuk menyusun denah (menempel otomatis ke tepi ruangan lain).
 * - Klik dinding untuk menghapus / memasang lagi (ruangan menyatu).
 * - Sisi yang menempel terdeteksi; jenis sisi (Luar / Dempet ruang) bisa disamakan dengan denah.
 * - Unduh DXF untuk dibuka di AutoCAD.
 */
import React, { useMemo, useRef, useState } from 'react';
import { Download, LayoutGrid, Wand2 } from 'lucide-react';
import { SIDE_LABEL, SIDE_NAMES } from '@/lib/rab/rabRooms';
import { applySideFixes, contacts, drawFloor, edgesOf, floorKey, floorsOf, layoutFloor, sideFixes, toDxf, toggleWall, type Prim, type Rect } from '@/lib/rab/rabPlan';
import { structurePrims } from '@/lib/rab/rabStructure';
import type { RabRoom, RabSiteModel } from '@/types/rab';
import { btnGhostSm, btnSecondary } from './RabUi';

const SNAP = 0.05;
const STICK = 0.25;
const STROKE: Record<Prim['layer'], string> = { AS: '#ef4444', DINDING: '#0f172a', PINTU: '#16a34a', JENDELA: '#2563eb', TEKS: '#334155', KOLOM: '#c026d3', PONDASI: '#64748b' };

const snap = (v: number) => Math.round(v / SNAP) * SNAP;

function arcPath(p: Extract<Prim, { k: 'A' }>): string {
  const rad = (d: number) => (d * Math.PI) / 180;
  const x0 = p.cx + p.r * Math.cos(rad(p.a0));
  const y0 = p.cy + p.r * Math.sin(rad(p.a0));
  const x1 = p.cx + p.r * Math.cos(rad(p.a1));
  const y1 = p.cy + p.r * Math.sin(rad(p.a1));
  return `M ${x0} ${y0} A ${p.r} ${p.r} 0 0 1 ${x1} ${y1}`;
}

/** Tempelkan tepi kotak ke tepi ruangan lain bila jaraknya < STICK. */
function stick(rc: Rect, others: Rect[]): Rect {
  let { x, y } = rc;
  let bx = STICK;
  let by = STICK;
  for (const o of others) {
    for (const [mine, theirs] of [
      [rc.x, o.x + o.w],
      [rc.x, o.x],
      [rc.x + rc.w, o.x],
      [rc.x + rc.w, o.x + o.w],
    ]) {
      const d = theirs - mine;
      if (Math.abs(d) < bx) {
        bx = Math.abs(d);
        x = rc.x + d;
      }
    }
    for (const [mine, theirs] of [
      [rc.y, o.y + o.h],
      [rc.y, o.y],
      [rc.y + rc.h, o.y],
      [rc.y + rc.h, o.y + o.h],
    ]) {
      const d = theirs - mine;
      if (Math.abs(d) < by) {
        by = Math.abs(d);
        y = rc.y + d;
      }
    }
  }
  return { ...rc, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
}

export function PlanView({ site, readOnly, onChange, title }: { site: RabSiteModel; readOnly: boolean; onChange: (next: RabSiteModel) => void; title: string }) {
  const floors = floorsOf(site);
  const [floorSel, setFloorSel] = useState<number | null>(null);
  const floor = floorSel != null && floors.includes(floorSel) ? floorSel : floors[0] ?? 1;
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number; rc: Rect } | null>(null);

  const [showStruct, setShowStruct] = useState(true);
  const full = (f: number) => {
    const dr = drawFloor(site, f);
    return { ...dr, prims: [...structurePrims(site, f), ...dr.prims] };
  };
  const d = useMemo(() => {
    const dr = drawFloor(site, floor);
    return showStruct ? { ...dr, prims: [...structurePrims(site, floor), ...dr.prims] } : dr;
  }, [site, floor, showStruct]);
  const fixes = useMemo(() => sideFixes(site), [site]);
  const cs = useMemo(() => contacts(site), [site]);
  const names = useMemo(() => new Map(site.rooms.map((r) => [r.id, r.name])), [site.rooms]);
  const rooms = site.rooms.filter((r) => floorKey(r) === floor);

  if (!site.rooms.length) return null;

  const pad = 1;
  const vb = { x: d.bounds.x0 - pad, y: d.bounds.y0 - pad, w: d.bounds.x1 - d.bounds.x0 + pad * 2, h: d.bounds.y1 - d.bounds.y0 + pad * 2 };

  const toPlan = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  };

  /** Semua ruangan di lantai ini diberi posisi tetap (agar tata otomatis tidak menggeser ruangan lain). */
  const materialize = (s: RabSiteModel): RabSiteModel => {
    const pos = layoutFloor(s.rooms.filter((r) => floorKey(r) === floor));
    return { ...s, rooms: s.rooms.map((r) => (pos.has(r.id) ? { ...r, x: pos.get(r.id)!.x, y: pos.get(r.id)!.y } : r)) };
  };

  const onDown = (e: React.PointerEvent, r: RabRoom) => {
    if (readOnly) return;
    const rc = d.pos.get(r.id);
    if (!rc) return;
    const p = toPlan(e);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ id: r.id, dx: p.x - rc.x, dy: p.y - rc.y, rc });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toPlan(e);
    const raw = { ...drag.rc, x: snap(p.x - drag.dx), y: snap(p.y - drag.dy) };
    const others = rooms.filter((r) => r.id !== drag.id).map((r) => d.pos.get(r.id)!).filter(Boolean);
    setDrag({ ...drag, rc: stick(raw, others) });
  };
  const onUp = () => {
    if (!drag) return;
    const s = materialize(site);
    const orig = d.pos.get(drag.id);
    if (orig && (Math.abs(orig.x - drag.rc.x) > 1e-3 || Math.abs(orig.y - drag.rc.y) > 1e-3)) {
      onChange({ ...s, rooms: s.rooms.map((r) => (r.id === drag.id ? { ...r, x: drag.rc.x, y: drag.rc.y } : r)) });
    }
    setDrag(null);
  };

  const download = () => {
    const dxf = toDxf(floors.map((f) => ({ floor: f, d: full(f) })));
    const blob = new Blob([dxf], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Denah ${title}.dxf`.replace(/[\\/:*?"<>|]/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const relayout = () => onChange({ ...site, rooms: site.rooms.map((r) => (floorKey(r) === floor ? { ...r, x: undefined, y: undefined } : r)) });

  const floorContacts = cs.filter((c) => rooms.some((r) => r.id === c.a));

  return (
    <div className="flex flex-col gap-2" data-testid="plan-view">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold text-slate-900">Denah</span>
        {floors.length > 1 && (
          <div className="flex gap-1" role="tablist" aria-label="Lantai denah">
            {floors.map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={f === floor}
                onClick={() => setFloorSel(f)}
                className={`min-h-[32px] rounded-full border px-3 text-xs font-semibold ${f === floor ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 text-slate-600'}`}
              >
                Lantai {f}
              </button>
            ))}
          </div>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={showStruct} onChange={(e) => setShowStruct(e.target.checked)} className="h-4 w-4 accent-primary" />
            Kolom & cakar ayam
          </label>
          {!readOnly && (
            <button type="button" className={btnGhostSm} onClick={relayout} title="Susun ulang ruangan lantai ini berjajar">
              <LayoutGrid /> Tata otomatis
            </button>
          )}
          <button type="button" className={btnSecondary} onClick={download}>
            <Download /> Unduh DXF
          </button>
        </div>
      </div>
      <p className="text-xs text-slate-500">Geser ruangan untuk menyusun denah; tepi ruangan menempel otomatis. Klik dinding untuk menghapusnya bila dua ruangan menyatu, klik lagi untuk memasang.</p>

      <div className="overflow-hidden rounded-card border border-slate-200 bg-[linear-gradient(#f1f5f9_1px,transparent_1px),linear-gradient(90deg,#f1f5f9_1px,transparent_1px)] bg-[size:24px_24px]">
        <svg
          ref={svgRef}
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          className="block max-h-[520px] w-full touch-none select-none"
          style={{ aspectRatio: `${vb.w} / ${vb.h}` }}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => setDrag(null)}
          role="img"
          aria-label={`Denah lantai ${floor}`}
        >
          {rooms.map((r) => {
            const rc = d.pos.get(r.id);
            if (!rc) return null;
            return (
              <rect
                key={r.id}
                x={rc.x}
                y={rc.y}
                width={rc.w}
                height={rc.h}
                fill="#fef9c3"
                fillOpacity={0.55}
                className={readOnly ? '' : 'cursor-move'}
                onPointerDown={(e) => onDown(e, r)}
                data-testid="plan-room"
                aria-label={r.name}
              />
            );
          })}
          <g pointerEvents="none">
            {d.prims.map((p, i) =>
              p.k === 'L' ? (
                <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={STROKE[p.layer]} strokeWidth={p.layer === 'AS' ? 0.012 : 0.025} strokeDasharray={p.layer === 'AS' ? '0.15 0.06 0.03 0.06' : p.layer === 'PONDASI' ? '0.08 0.05' : undefined} />
              ) : p.k === 'A' ? (
                <path key={i} d={arcPath(p)} fill="none" stroke={STROKE[p.layer]} strokeWidth={0.015} />
              ) : (
                <text key={i} x={p.x} y={p.y} fontSize={p.h} textAnchor="middle" dominantBaseline="middle" fill={STROKE[p.layer]} fontWeight={p.h > 0.2 ? 700 : 400}>
                  {p.text}
                </text>
              )
            )}
          </g>
          {/* Dinding yang bisa diklik */}
          {!readOnly &&
            rooms.map((r) => {
              const rc = d.pos.get(r.id);
              if (!rc) return null;
              return edgesOf(rc).map((e) => {
                const open = r.sides[e.side] === 'TERBUKA';
                const inset = 0.25;
                const [x1, y1, x2, y2] = e.o === 'H' ? [e.a + inset, e.c, e.b - inset, e.c] : [e.c, e.a + inset, e.c, e.b - inset];
                return (
                  <g key={`${r.id}-${e.side}`}>
                    {open && <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#94a3b8" strokeWidth={0.02} strokeDasharray="0.1 0.08" pointerEvents="none" />}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="transparent"
                      strokeWidth={0.22}
                      className="cursor-pointer hover:stroke-red-400/40"
                      onClick={() => onChange(toggleWall(site, r.id, e.side))}
                      data-testid="plan-wall"
                      aria-label={`${open ? 'Pasang' : 'Hapus'} dinding ${SIDE_NAMES[e.side].toLowerCase()} ${r.name}`}
                    >
                      <title>{`${r.name} · ${SIDE_NAMES[e.side]} (${SIDE_LABEL[r.sides[e.side]]}). Klik untuk ${open ? 'memasang' : 'menghapus'} dinding.`}</title>
                    </line>
                  </g>
                );
              });
            })}
          {drag && <rect x={drag.rc.x} y={drag.rc.y} width={drag.rc.w} height={drag.rc.h} fill="#facc15" fillOpacity={0.35} stroke="#ca8a04" strokeWidth={0.03} pointerEvents="none" />}
        </svg>
      </div>

      <div className="flex flex-col gap-1 text-xs text-slate-600">
        <span>
          <b>{floorContacts.length}</b> sisi menyatu terdeteksi di lantai {floor}
          {floorContacts.length > 0 && ': '}
          {floorContacts
            .slice(0, 6)
            .map((c) => `${names.get(c.a)} ${SIDE_NAMES[c.sa].toLowerCase()} ↔ ${names.get(c.b)} ${SIDE_NAMES[c.sb].toLowerCase()} (${c.len.toLocaleString('id-ID')} m)`)
            .join(' · ')}
          {floorContacts.length > 6 && ` · +${floorContacts.length - 6} lagi`}
        </span>
        {d.openings.some((o) => o.through) && (
          <span>
            Pintu/jendela tembus 2 ruangan:{' '}
            {d.openings
              .filter((o) => o.through)
              .map((o) => `${o.type.code} ${names.get(o.room_id)} – ${o.through}`)
              .join(' · ')}
          </span>
        )}
      </div>
      {fixes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-card border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="side-fixes">
          <span className="min-w-0 flex-1">
            {fixes.length} jenis sisi berbeda dengan denah:{' '}
            {fixes
              .slice(0, 4)
              .map((f) => `${f.room} ${SIDE_NAMES[f.side].toLowerCase()} ${SIDE_LABEL[f.from]} → ${SIDE_LABEL[f.to]}`)
              .join('; ')}
            {fixes.length > 4 && `; +${fixes.length - 4} lagi`}
          </span>
          {!readOnly && (
            <button type="button" className={btnGhostSm} onClick={() => onChange(applySideFixes(site, fixes))}>
              <Wand2 /> Samakan dengan denah
            </button>
          )}
        </div>
      )}
    </div>
  );
}
