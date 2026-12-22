'use client';
/**
 * Update 22 Des: Edit Rumah MCB. Atas/kiri: tampak depan Rumah MCB terbuka (seperti saat memasang), bisa diputar X/Y/Z dan
 * di-zoom. Bawah/kanan: urutan MCB, fungsinya, dan alat yang tersambung ke tiap MCB.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { ArrowDown, ArrowUp, Check, ChevronLeft, GripVertical, Maximize2, Minus, Plus, Trash2, Undo2 } from 'lucide-react';
import type { RabMcbRole, RabSiteModel } from '@/types/rab';
import { layoutSite } from '@/lib/rab/rabPlan';
import { floorName } from '@/lib/rab/rabFloors';
import { allElec, deviceLabel, elecIssues, MCB_META, MCB_ROLES, mcbLoads, mcbTitle, panelMcbs, unitOf, type PlacedElec } from '@/lib/rab/rabElec';
import { cablesOf } from '@/lib/rab/rabCable';
import { AMP_COLOR, elecItems, panelWires } from '@/lib/rab/rab3dElec';
import { moveMcb, newMcb, patchDevice, setMcbs } from '@/lib/rab/rabElecEdit';
import type { P3 } from '@/lib/rab/rab3d';
import { DeviceCard } from './ElecCards';
import { lampChip, lampField } from './LampCards';

const Mini3D = dynamic(() => import('./Mini3D').then((m) => m.Mini3D), { ssr: false, loading: () => <div className="grid h-full place-items-center text-xs text-slate-500">Memuat 3D…</div> });

const iconBtn = 'grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-100 disabled:opacity-30';
const barBtn = 'grid h-9 min-w-9 place-items-center px-1 text-xs font-bold text-slate-700 active:bg-slate-100 disabled:text-slate-300';

export function PanelEditPage({ site, id, readOnly, onSite, onClose, zoomStyle }: { site: RabSiteModel; id: string; readOnly?: boolean; onSite: (s: RabSiteModel) => void; onClose: () => void; zoomStyle?: React.CSSProperties }) {
  const pos = useMemo(() => layoutSite(site), [site]);
  const p = useMemo(() => allElec(site, undefined, pos).find((x) => x.d.id === id), [site, pos, id]);
  const [sel, setSel] = useState<string | null>(null);
  const [rot, setRot] = useState<P3>([0, 0, 0]);
  const [view, setView] = useState(0);
  const [zoom, setZoom] = useState({ n: 0, f: 1 });
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const [role, setRole] = useState<RabMcbRole>('STOPKONTAK');
  const hist = useRef<RabSiteModel[]>([]);
  const save = (next: RabSiteModel) => {
    if (next === site) return;
    hist.current = [...hist.current.slice(-40), site];
    onSite(next);
  };
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sel) listRef.current?.querySelector(`[data-mcb="${CSS.escape(sel)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [sel]);
  // Esc menutup halaman ini saja (bukan editor di baliknya).
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);
  const mcbs = useMemo(() => (p ? panelMcbs(site, p.d, p.floor) : []), [site, p]);
  const items = useMemo(() => {
    if (!p) return [];
    // Bingkai sendiri: tampak depan menghadap kamera.
    const f: PlacedElec = { ...p, x: 0, y: 0, z: 0, u: [1, 0], n: [0, 1] };
    const cs = cablesOf(site);
    const wire = new Map(cs.filter((c) => c.panel === p.d.id).map((c) => [c.mcb!, c.color]));
    const inc = cs.find((c) => c.kind === 'LANTAI' && c.ends.includes(p.d.id));
    const src = mcbs.find((m) => m.role === 'SUMBER');
    if (inc && src) wire.set(src.id, inc.color);
    return [...elecItems(site, f, true, sel), ...panelWires(f, mcbs, (m) => wire.get(m.id) ?? null)];
  }, [site, p, mcbs, sel]);
  if (!p || typeof document === 'undefined') return null;
  const loads = mcbLoads(site, { d: p.d, room: p.room, floor: p.floor });
  const issues = elecIssues(site, pos);
  const D = Math.max(0.42, p.w * 1.7);
  const floors = [...new Set(site.rooms.filter((r) => unitOf(r) === unitOf(p.room)).map((r) => r.floor ?? 1))].filter((f) => f !== p.floor).sort((a, b) => a - b);
  const amps = (['C20', 'C16', 'C10'] as const).map((a) => ({ a, n: mcbs.filter((m) => MCB_META[m.role].amp === a).length }));
  const meterCable = cablesOf(site).find((c) => c.kind === 'SUMBER' && c.panel === p.d.id);
  const turn = (i: 0 | 1 | 2, d: number) => setRot((r) => r.map((v, k) => (k === i ? ((v + d + 540) % 360) - 180 : v)) as P3);

  const row = (i: number) => {
    const m = mcbs[i];
    const meta = MCB_META[m.role];
    const list = loads.get(m.id) || [];
    const same = mcbs.filter((x) => x.role === m.role);
    const lower = !meterCable && m.role === 'SUMBER' ? cablesOf(site).find((c) => c.kind === 'LANTAI' && c.ends.includes(p.d.id)) : undefined;
    return (
      <div
        key={m.id}
        data-mcb={m.id}
        data-testid="mcb-row"
        className={`flex flex-col gap-2 rounded-card border bg-white p-2.5 ${sel === m.id ? 'border-amber-400 ring-1 ring-amber-300' : 'border-slate-200'} ${drag?.to === i && drag.from !== i ? 'translate-y-0.5 border-sky-400' : ''} ${drag?.from === i ? 'opacity-60' : ''}`}
        onClick={() => setSel(m.id)}
      >
        <div className="flex items-center gap-1.5">
          {!readOnly && (
            <span
              className="grid h-9 w-6 shrink-0 cursor-grab touch-none place-items-center text-slate-400"
              title="Seret untuk mengubah urutan"
              data-testid="mcb-grip"
              onPointerDown={(e) => {
                e.preventDefault();
                (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                setDrag({ from: i, to: i });
              }}
              onPointerMove={(e) => {
                if (!drag) return;
                const rows = [...(listRef.current?.querySelectorAll('[data-testid=mcb-row]') || [])];
                const to = rows.findIndex((el) => e.clientY < el.getBoundingClientRect().bottom);
                setDrag({ from: drag.from, to: to < 0 ? rows.length - 1 : to });
              }}
              onPointerUp={() => {
                if (drag && drag.from !== drag.to) save(setMcbs(site, id, (l) => moveMcb(l, drag.from, drag.to)));
                setDrag(null);
              }}
              onPointerCancel={() => setDrag(null)}
            >
              <GripVertical size={16} />
            </span>
          )}
          <span className="grid h-8 min-w-[2.75rem] place-items-center rounded-control px-1.5 text-xs font-extrabold text-white" style={{ background: AMP_COLOR[meta.amp] }}>
            {meta.amp}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-slate-900">
              {i + 1}. {mcbTitle(site, m)}
              {same.length > 1 && !m.label && m.role !== 'LANTAI' ? ` ${same.indexOf(m) + 1}` : ''}
            </p>
            <p className="truncate text-xs text-slate-500">{meta.hint}</p>
          </div>
          {!readOnly && (
            <>
              <button type="button" className={iconBtn} disabled={i === 0} aria-label={`Geser MCB ${i + 1} ke kiri`} title="Geser ke kiri" onClick={() => save(setMcbs(site, id, (l) => moveMcb(l, i, i - 1)))} data-testid="mcb-up">
                <ArrowUp size={16} />
              </button>
              <button type="button" className={iconBtn} disabled={i === mcbs.length - 1} aria-label={`Geser MCB ${i + 1} ke kanan`} title="Geser ke kanan" onClick={() => save(setMcbs(site, id, (l) => moveMcb(l, i, i + 1)))} data-testid="mcb-down">
                <ArrowDown size={16} />
              </button>
              <button type="button" className={`${iconBtn} text-red-600`} disabled={mcbs.length < 2} aria-label={`Hapus MCB ${i + 1}`} title="Hapus MCB" onClick={() => save(setMcbs(site, id, (l) => l.filter((x) => x.id !== m.id)))} data-testid="mcb-del">
                <Trash2 size={16} />
              </button>
            </>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            className={lampField}
            disabled={readOnly}
            value={m.role}
            aria-label={`Fungsi MCB ${i + 1}`}
            data-testid="mcb-role"
            onChange={(e) => save(setMcbs(site, id, (l) => l.map((x) => (x.id === m.id ? { id: x.id, role: e.target.value as RabMcbRole, ...(e.target.value === 'LANTAI' ? { floor: floors.find((f) => f > p.floor) ?? p.floor + 1 } : {}) } : x))))}
          >
            {MCB_ROLES.map((x) => (
              <option key={x} value={x}>
                {MCB_META[x].amp} · {MCB_META[x].label}
              </option>
            ))}
          </select>
          {m.role === 'LANTAI' ? (
            <select className={lampField} disabled={readOnly} value={m.floor ?? ''} aria-label={`Lantai tujuan MCB ${i + 1}`} data-testid="mcb-floor" onChange={(e) => save(setMcbs(site, id, (l) => l.map((x) => (x.id === m.id ? { ...x, floor: Number(e.target.value) } : x))))}>
              {[...new Set([...floors, ...(m.floor != null ? [m.floor] : [])])].map((f) => (
                <option key={f} value={f}>
                  {floorName(site, f)}
                </option>
              ))}
            </select>
          ) : (
            <span className="self-center truncate text-xs text-slate-500">
              {m.role === 'SUMBER' ? (meterCable && mcbs.find((x) => x.role === 'SUMBER') === m ? 'Dari meteran listrik' : lower ? `Dari ${lower.label.split(' → ')[0]}` : 'Belum tersambung') : list.length ? `${list.length} alat` : 'Belum ada alat'}
            </span>
          )}
        </div>
        {list.map((x) => (
          <div key={x.d.id} className="flex items-center gap-2 rounded-control bg-amber-50 px-2 py-1 text-xs" data-testid="mcb-load">
            <span className="min-w-0 flex-1 truncate font-medium text-slate-800">
              {deviceLabel(x.d)} · {x.room.name}
            </span>
            {same.length > 1 && !readOnly && (
              <select className="h-8 rounded-control border border-slate-200 bg-white px-1.5 text-xs" value={m.id} aria-label={`Pindahkan ${deviceLabel(x.d)} ${x.room.name} ke MCB lain`} onChange={(e) => save(patchDevice(site, x.d.id, { mcb: e.target.value }))} data-testid="mcb-load-move">
                {same.map((s) => (
                  <option key={s.id} value={s.id}>
                    MCB {mcbs.indexOf(s) + 1}
                  </option>
                ))}
              </select>
            )}
          </div>
        ))}
      </div>
    );
  };

  return createPortal(
    <div className="fixed inset-0 z-[90] flex flex-col bg-slate-100" data-testid="panel-page" role="dialog" aria-label="Edit Rumah MCB">
      <div className="flex min-h-0 flex-1 flex-col" style={zoomStyle}>
        <div className="flex h-14 shrink-0 items-center gap-2 px-3">
          <button type="button" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-full bg-white text-slate-800 shadow-md" aria-label="Kembali" title="Kembali" data-testid="panel-back">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-bold leading-tight text-slate-900">Edit Rumah MCB</h2>
            <p className="truncate text-xs text-slate-500">
              {floorName(site, p.floor)} · {p.room.name}
            </p>
          </div>
          {!readOnly && (
            <button
              type="button"
              className="grid h-10 w-10 place-items-center rounded-full bg-white text-slate-800 shadow-md disabled:text-slate-300"
              disabled={!hist.current.length}
              aria-label="Undo"
              title="Undo"
              onClick={() => {
                const last = hist.current.pop();
                if (last) onSite(last);
              }}
              data-testid="panel-undo"
            >
              <Undo2 className="h-5 w-5" />
            </button>
          )}
          <button type="button" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-full bg-action text-slate-900 shadow-md active:brightness-95" aria-label="Simpan" title="Simpan" data-testid="panel-save">
            <Check className="h-5 w-5" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pb-3 md:flex-row">
          <div className="relative h-[38dvh] shrink-0 overflow-hidden rounded-card border border-slate-200 bg-white shadow-sm md:h-auto md:min-w-0 md:flex-1" data-testid="panel-view">
            <Mini3D items={items} view={{ from: [0, D, 0.02], to: [0, 0.03, 0.02] }} viewKey={`${id}|${view}|${mcbs.length}`} rot={rot} zoom={zoom} className="h-full w-full" onPick={(it) => it.mcb && setSel(it.mcb)} />
            <div className="absolute left-2.5 top-2.5 flex gap-1.5 text-[0.6875rem] font-bold text-white">
              {amps.map((x) => (
                <span key={x.a} className="rounded-full px-2 py-0.5 shadow-sm" style={{ background: AMP_COLOR[x.a] }}>
                  {x.a} × {x.n}
                </span>
              ))}
            </div>
            <div className="absolute bottom-2.5 left-2.5 flex items-center overflow-hidden rounded-full border border-slate-200 bg-white/95 shadow-md">
              <button type="button" className={barBtn} aria-label="Perkecil" title="Perkecil" onClick={() => setZoom((z) => ({ n: z.n + 1, f: 1.25 }))} data-testid="panel-zoom-out">
                <Minus className="h-4 w-4" />
              </button>
              <button type="button" className={barBtn} aria-label="Perbesar" title="Perbesar" onClick={() => setZoom((z) => ({ n: z.n + 1, f: 0.8 }))} data-testid="panel-zoom-in">
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                className={barBtn}
                aria-label="Tampak depan"
                title="Tampak depan"
                onClick={() => {
                  setRot([0, 0, 0]);
                  setView((v) => v + 1);
                }}
                data-testid="panel-front"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
            </div>
            <div className="absolute bottom-2.5 right-2.5 flex items-center overflow-hidden rounded-full border border-slate-200 bg-white/95 shadow-md">
              {(['X', 'Y', 'Z'] as const).map((a, i) => (
                <button key={a} type="button" className={barBtn} aria-label={`Putar sumbu ${a} 15 derajat`} title={`Putar ${a} 15° (Shift = arah sebaliknya)`} onClick={(e) => turn(i as 0 | 1 | 2, e.shiftKey ? -15 : 15)} data-testid={`panel-rot-${a}`}>
                  ↻{a}
                </button>
              ))}
            </div>
          </div>
          <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto md:max-w-[26rem]" data-testid="panel-list">
            {issues.map((x, i) => (
              <p key={i} className="rounded-control bg-amber-100 px-2.5 py-1.5 text-xs font-medium text-amber-900">
                {x.text}
              </p>
            ))}
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-slate-900" data-testid="mcb-count">
                {mcbs.length} MCB <span className="text-xs font-medium text-slate-500">kiri ke kanan</span>
              </p>
              {!readOnly && p.d.mcbs && (
                <button type="button" className={lampChip} onClick={() => save(patchDevice(site, id, { mcbs: undefined }))} data-testid="mcb-default">
                  Susunan bawaan
                </button>
              )}
            </div>
            {mcbs.map((_, i) => row(i))}
            {!readOnly && (
              <div className="flex gap-1.5">
                <select className={lampField} value={role} onChange={(e) => setRole(e.target.value as RabMcbRole)} aria-label="Fungsi MCB baru" data-testid="mcb-new-role">
                  {MCB_ROLES.map((x) => (
                    <option key={x} value={x}>
                      {MCB_META[x].amp} · {MCB_META[x].label}
                    </option>
                  ))}
                </select>
                <button type="button" className={`${lampChip} shrink-0`} onClick={() => save(setMcbs(site, id, (l) => [...l, newMcb(role, floors.find((f) => f > p.floor) ?? p.floor + 1)]))} data-testid="mcb-add">
                  <Plus /> Tambah MCB
                </button>
              </div>
            )}
            <div className="mt-1 rounded-card border border-slate-200 bg-white p-2.5">
              <p className="mb-2 text-sm font-bold text-slate-900">Letak Rumah MCB</p>
              <DeviceCard site={site} p={p} pos={pos} readOnly={readOnly} onSite={save} bare />
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
