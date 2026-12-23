'use client';
/** Roster berkeping: palet motif, kanvas denah (geser, tarik ujung, pindah dinding), edit di 3D, dan panel ukurannya. */
import React from 'react';
import { Copy, Trash2, X } from 'lucide-react';
import type { RabRosterMotif, RabRosterPanel, RabSiteModel } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { rosterHostsOf, rostersOf } from '@/lib/rab/rab3d';
import { rabUid } from '@/lib/rab/rabStore';
import { normHex } from '@/lib/rab/rabPaint';
import {
  clampPiece,
  itemOf,
  local,
  moveRoster,
  nearestHost,
  newRoster,
  ROSTER_COLOR,
  ROSTER_LABEL,
  ROSTER_MOTIFS,
  rosterError,
  rosterTris,
  saveRoster,
  sizeRoster,
  worldOf,
  type RosterEdge,
  type RosterHost,
  type RosterItem,
} from '@/lib/rab/rabRoster';
import { btnGhostSm, DraftNumber } from './RabUi';
import { PaletteItem, type ToPlan } from './PaletteDrag';
import type { WallCam, WallShapeHandle } from './WallShape3D';

const INK = '#0f766e';
const f2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID');
const cm = (m: number) => Math.round(m * 1000) / 10;
const sizeText = (it: RosterItem) => `${f2(it.s1 - it.s0)} × ${f2(it.z1 - it.z0)} m · ${it.p.nx} × ${it.p.nz} keping`;

/** Satu keping dilihat dari depan, muka yang lebih miring digambar lebih gelap. */
export function RosterGlyph({ motif, className }: { motif: RabRosterMotif; className?: string }) {
  const tris = React.useMemo(() => {
    const T = rosterTris(2, 2, 1, 1, 0.5, motif);
    const out: { p: string; f: string; y: number }[] = [];
    for (let i = 0; i < T.length; i += 3) {
      const [a, b, c] = [T[i], T[i + 1], T[i + 2]];
      const [u, v] = [b.map((x, k) => x - a[k]), c.map((x, k) => x - a[k])];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n) || 1;
      if (n[1] / l > -0.02) continue;
      const lit = Math.max(0, Math.min(1, (-n[1] * 0.6 + n[2] * 0.7 - n[0] * 0.3) / l));
      const g = Math.round(135 + 115 * lit);
      out.push({ p: [a, b, c].map((q) => `${q[0]},${2 - q[2]}`).join(' '), f: `rgb(${g},${g},${g - 4})`, y: Math.max(a[1], b[1], c[1]) });
    }
    return out.sort((x, y) => y.y - x.y);
  }, [motif]);
  return (
    <svg viewBox="-0.05 -0.05 2.1 2.1" className={className} aria-hidden>
      <rect width={2} height={2} fill="#475569" />
      {tris.map((t, i) => <polygon key={i} points={t.p} fill={t.f} stroke={t.f} strokeWidth={0.006} />)}
    </svg>
  );
}

/** Pasang bidang baru di dinding terdekat titik denah. */
export function dropRoster(site: RabSiteModel, floor: number, p: { x: number; y: number }, style: Partial<RabRosterPanel>): { site: RabSiteModel; id: string } | null {
  const h = nearestHost(rosterHostsOf(site, floor), p.x, p.y);
  const id = rabUid();
  const r = h && newRoster(h, local(h, [p.x, p.y])[0], style, id);
  return h && r ? { site: saveRoster(site, id, h, r), id } : null;
}

/** Pilihan motif di Bukaan & Pagar › Roster: seret ke dinding, atau klik lalu klik dindingnya. */
export function RosterPalette({ pick, toPlan, disabled, onPick, onAim, onDrop }: { pick: RabRosterMotif | null; toPlan?: ToPlan; disabled?: boolean; onPick: (m: RabRosterMotif | null) => void; onAim: (p: { x: number; y: number } | null) => void; onDrop: (m: RabRosterMotif, p: { x: number; y: number }) => void }) {
  return (
    <div className="flex flex-col gap-1.5" data-testid="roster-palette">
      <div className="grid grid-cols-4 gap-1.5">
        {ROSTER_MOTIFS.map((m) => (
          <PaletteItem key={m} toPlan={toPlan} disabled={disabled} testId={`roster-motif-${m}`} title={`Roster ${ROSTER_LABEL[m]}: seret ke dinding`} className={`flex flex-col items-center gap-1 rounded-control border px-1 py-1.5 text-center text-xs font-semibold ${pick === m ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} size={{ w: 1, l: 0.12 }} onTap={() => onPick(pick === m ? null : m)} onAim={onAim} onDrop={(p) => onDrop(m, p)}>
            <RosterGlyph motif={m} className="h-12 w-12" />
            {ROSTER_LABEL[m]}
          </PaletteItem>
        ))}
      </div>
      <span className="text-xs text-slate-500">{pick ? 'Klik dinding, parapet, atau pagar dinding di denah untuk memasangnya.' : 'Seret motif ke dinding, parapet, atau pagar dinding di denah. Bisa juga klik motif lalu klik dindingnya.'}</span>
    </div>
  );
}

type Live = { id: string; mode: 'body' | RosterEdge; it: RosterItem; grab: number; cur: RosterItem; moved: boolean };

export function RosterCanvas({ site, floor, picking, aim, selected, toWorld, k, wallT, disabled, readOnly, onSelect, onPlace, onSite }: {
  site: RabSiteModel;
  floor: number;
  picking: boolean;
  aim: { x: number; y: number } | null;
  selected: string | null;
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  k: number;
  wallT: number;
  disabled?: boolean;
  readOnly?: boolean;
  onSelect: (id: string) => void;
  onPlace: (p: { x: number; y: number }) => void;
  onSite: (s: RabSiteModel) => void;
}) {
  const hosts = React.useMemo(() => rosterHostsOf(site, floor), [site, floor]);
  const items = React.useMemo(() => rostersOf(site, floor), [site, floor]);
  const [live, setLive] = React.useState<Live | null>(null);
  const ref = React.useRef<Live | null>(null);
  const put = (l: Live | null) => {
    ref.current = l;
    setLive(l);
  };
  const start = (e: React.PointerEvent, it: RosterItem, mode: Live['mode']) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    onSelect(it.id);
    if (readOnly) return;
    const p = toWorld(e.clientX, e.clientY);
    put({ id: it.id, mode, it, cur: it, grab: local(it.host, [p.x, p.y])[0], moved: false });
  };
  const move = (e: PointerEvent) => {
    const l = ref.current;
    if (!l) return;
    const w = toWorld(e.clientX, e.clientY);
    const p: Pt = [w.x, w.y];
    const h0 = l.it.host;
    const d = local(h0, p)[0] - l.grab;
    if (l.mode !== 'body') {
      const cur = itemOf(h0, sizeRoster(l.it, l.mode, d));
      put({ ...l, cur, moved: l.moved || cur.p.nx !== l.it.p.nx });
      return;
    }
    if (!l.moved && Math.hypot(...[0, 1].map((i) => p[i] - worldOf(h0, l.grab)[i])) < 0.04 * k) return;
    // Kursor menempel ke dinding lain: bidang pindah ke sana, di posisi kursornya.
    const here = Math.abs(local(h0, p)[1]) < 0.45 && local(h0, p)[0] > -0.3 && local(h0, p)[0] < h0.L + 0.3;
    const h = here ? h0 : (nearestHost(hosts, p[0], p[1], 0.45) ?? h0);
    const W = l.it.s1 - l.it.s0;
    const it = h === h0 ? l.it : itemOf(h, { ...l.it.p, on: h.on, z: Math.max(0, Math.min(l.it.p.z, Math.round((h.H - (l.it.z1 - l.it.z0)) * 1000) / 1000)) });
    put({ ...l, moved: true, cur: itemOf(h, moveRoster(it, h === h0 ? l.it.s0 + d : local(h, p)[0] - W / 2, null, e.shiftKey)) });
  };
  const end = () => {
    const l = ref.current;
    put(null);
    if (l?.moved && !rosterError(l.cur)) onSite(saveRoster(site, l.id, l.cur.host, l.cur.p));
  };
  const drag = React.useRef({ move, end });
  drag.current = { move, end };
  useWindowDrag(!!live, (e) => drag.current.move(e), () => drag.current.end(), () => put(null));
  const aimed = aim && nearestHost(hosts, aim.x, aim.y);
  const R = 0.1 * k;
  return (
    <g data-testid="roster-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {(picking || aimed) &&
        hosts.map((h) => (
          <g key={h.key}>
            <line x1={h.A[0]} y1={h.A[1]} x2={h.B[0]} y2={h.B[1]} stroke={aimed === h ? '#16a34a' : INK} strokeOpacity={aimed === h ? 0.8 : 0.35} strokeWidth={aimed === h ? 0.16 : 0.08} strokeDasharray={aimed === h ? undefined : '0.18 0.12'} pointerEvents="none" />
            {picking && (
              <line x1={h.A[0]} y1={h.A[1]} x2={h.B[0]} y2={h.B[1]} stroke="transparent" strokeWidth={0.35 * Math.max(1, k)} className="cursor-copy" data-testid="roster-host" data-key={h.key} aria-label={`Pasang roster di ${h.name}`} onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                onPlace(toWorld(e.clientX, e.clientY));
              }} />
            )}
          </g>
        ))}
      {items.map((it0) => {
        const it = live?.id === it0.id ? live.cur : it0;
        const on = selected === it.id;
        const t = Math.max(it.t, wallT) / 2 + 0.01;
        const bad = rosterError(it);
        const pts = [worldOf(it.host, it.s0, -t), worldOf(it.host, it.s1, -t), worldOf(it.host, it.s1, t), worldOf(it.host, it.s0, t)].map((q) => q.join(',')).join(' ');
        const lab = worldOf(it.host, (it.s0 + it.s1) / 2, t + 0.2 * k);
        return (
          <g key={it.id} data-testid="roster-item" data-bad={bad ? 1 : 0}>
            {(on || bad) && <polygon points={pts} fill={bad ? '#ef4444' : '#facc15'} fillOpacity={0.55} stroke={bad ? '#b91c1c' : '#b45309'} strokeWidth={0.02} pointerEvents="none" />}
            <polygon points={pts} fill="transparent" stroke="transparent" strokeWidth={0.08} className={readOnly ? 'cursor-pointer' : 'cursor-move'} data-testid="roster-hit" data-id={it.id} aria-label={`Roster ${ROSTER_LABEL[it.motif]} di ${it.host.name}`} onPointerDown={(e) => start(e, it0, 'body')} />
            {on && (
              <text x={lab[0]} y={lab[1]} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill={bad ? '#b91c1c' : INK} stroke="#fff" strokeWidth={0.03 * k} paintOrder="stroke" pointerEvents="none" data-testid="roster-label">
                {bad || (live?.mode === 'body' ? `${f2(it.s0)} m · ${f2(it.host.L - it.s1)} m` : sizeText(it))}
              </text>
            )}
            {on && !readOnly &&
              (['L', 'R'] as const).map((m) => {
                const q = worldOf(it.host, m === 'L' ? it.s0 : it.s1);
                return <circle key={m} cx={q[0]} cy={q[1]} r={R} fill={live?.mode === m ? '#facc15' : '#fff'} stroke="#b45309" strokeWidth={0.035 * k} className="cursor-ew-resize" data-testid={`roster-end-${m}`} aria-label={`Ujung ${m === 'L' ? 'awal' : 'akhir'} roster`} onPointerDown={(e) => start(e, it0, m)} />;
              })}
          </g>
        );
      })}
    </g>
  );
}

/** Tarikan didengar di window supaya tidak putus saat bentuknya digambar ulang (mouse maupun jari). */
export function useWindowDrag(on: boolean, move: (e: PointerEvent) => void, end: () => void, cancel: () => void) {
  const fn = React.useRef({ move, end, cancel });
  fn.current = { move, end, cancel };
  React.useEffect(() => {
    if (!on) return;
    const mv = (e: PointerEvent) => fn.current.move(e);
    const up = () => fn.current.end();
    const no = () => fn.current.cancel();
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', no);
    return () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', no);
    };
  }, [on]);
}

/** Edit roster langsung di 3D: seret bidangnya di muka dinding, atau tarik keempat tepinya (melompat per keping). */
export const Roster3D = React.forwardRef<WallShapeHandle, { site: RabSiteModel; id: string; floor: number; base: number; mobile?: boolean; onSite: (s: RabSiteModel) => void; requestDraw: () => void }>(function Roster3D({ site, id, floor, base, mobile, onSite, requestDraw }, ref) {
  const it0 = React.useMemo(() => rostersOf(site, floor).find((x) => x.id === id) ?? null, [site, floor, id]);
  const [cam, setCam] = React.useState<WallCam | null>(null);
  const [live, setLive] = React.useState<{ mode: 'body' | RosterEdge; it: RosterItem; grab: Pt; cur: RosterItem; side: number } | null>(null);
  const liveRef = React.useRef(live);
  React.useImperativeHandle(ref, () => ({ place: (c) => setCam(c) }), []);
  React.useEffect(() => requestDraw(), [requestDraw, id]);
  const put = (l: typeof live) => {
    liveRef.current = l;
    setLive(l);
  };
  // Browser HP mengabaikan touch-action pada bentuk SVG: tanpa ini geseran jari dianggap gulir halaman.
  const svgRef = React.useRef<SVGSVGElement>(null);
  const shown = !!it0;
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, [shown]);
  const h = it0?.host as RosterHost;
  const foot = (it: RosterItem) => base + it.host.dz + (it.host.rise * (it.s0 + it.s1)) / 2 / it.host.L;
  /** Kursor → [m sepanjang dinding, m dari kaki dinding] di muka dinding yang menghadap kamera. */
  const onWall = (e: { clientX: number; clientY: number }, side: number): Pt | null => {
    if (!cam || !it0) return null;
    const r = cam.ray(e.clientX, e.clientY);
    const den = r.d[0] * h.n[0] + r.d[1] * h.n[1];
    if (Math.abs(den) < 0.02) return null;
    const o = local(h, [r.o[0], r.o[1]]);
    const t = (side * (it0.t / 2) - o[1]) / den;
    if (!(t > 0) || t > 200) return null;
    return [o[0] + (r.d[0] * h.u[0] + r.d[1] * h.u[1]) * t, r.o[2] + r.d[2] * t - foot(it0)];
  };
  useWindowDrag(
    !!live,
    (e) => {
      const l = liveRef.current;
      const p = l && onWall(e, l.side);
      if (!l || !p) return;
      const [ds, dz] = [p[0] - l.grab[0], p[1] - l.grab[1]];
      const next = l.mode === 'body' ? moveRoster(l.it, l.it.s0 + ds, l.it.z0 + dz, e.shiftKey) : sizeRoster(l.it, l.mode, l.mode === 'L' || l.mode === 'R' ? ds : dz);
      put({ ...l, cur: itemOf(l.it.host, next) });
    },
    () => {
      const l = liveRef.current;
      put(null);
      if (l && JSON.stringify(l.cur.p) !== JSON.stringify(l.it.p) && !rosterError(l.cur)) onSite(saveRoster(site, id, l.it.host, l.cur.p));
    },
    () => put(null)
  );
  if (!it0) return null;
  const it = live?.cur ?? it0;
  const side = live?.side ?? (cam && local(h, [cam.eye[0], cam.eye[1]])[1] < 0 ? -1 : 1);
  const px = (s: number, z: number) => cam?.project(...([...worldOf(h, s, (side * it.t) / 2), foot(it0) + z] as [number, number, number])) ?? null;
  const box = [px(it.s0, it.z0), px(it.s1, it.z0), px(it.s1, it.z1), px(it.s0, it.z1)];
  const [ms, mz] = [(it.s0 + it.s1) / 2, (it.z0 + it.z1) / 2];
  const bad = rosterError(it);
  const start = (e: React.PointerEvent, mode: 'body' | RosterEdge) => {
    if (e.button !== 0) return;
    const grab = onWall(e, side);
    if (!grab) return;
    e.stopPropagation();
    e.preventDefault();
    put({ mode, it: it0, cur: it0, grab, side });
  };
  const R = mobile ? 13 : 9;
  // Pegangan digeser ke luar bidang supaya badan roster yang kecil tetap bisa dipegang.
  const c0 = px(ms, mz);
  const off = (q: [number, number] | null): [number, number] | null => {
    if (!q || !c0) return q;
    const l = Math.hypot(q[0] - c0[0], q[1] - c0[1]) || 1;
    return [q[0] + ((q[0] - c0[0]) / l) * R, q[1] + ((q[1] - c0[1]) / l) * R];
  };
  const edges: [RosterEdge, [number, number] | null, string][] = [
    ['L', off(px(it.s0, mz)), 'Tepi awal'],
    ['R', off(px(it.s1, mz)), 'Tepi akhir'],
    ['B', off(px(ms, it.z0)), 'Tepi bawah'],
    ['T', off(px(ms, it.z1)), 'Tepi atas'],
  ];
  const top = px(ms, it.z1);
  return (
    <svg ref={svgRef} className="pointer-events-none absolute inset-0 z-20 h-full w-full" data-testid="roster3d-svg">
      {box.every(Boolean) && (
        <>
          <polygon points={box.map((q) => q!.join(',')).join(' ')} fill={bad ? '#ef4444' : '#facc15'} fillOpacity={live ? 0.4 : 0.15} stroke={bad ? '#b91c1c' : '#ca8a04'} strokeWidth={2} className="pointer-events-auto cursor-move" style={{ touchAction: 'none' }} data-testid="roster3d-body" aria-label="Seret roster di muka dinding" onPointerDown={(e) => start(e, 'body')} />
          {edges.map(([m, q, label]) => q && <circle key={m} cx={q[0]} cy={q[1]} r={R} fill={live?.mode === m ? '#facc15' : '#fff'} stroke="#b45309" strokeWidth={2.5} className="pointer-events-auto cursor-move" style={{ touchAction: 'none' }} data-testid={`roster3d-${m}`} aria-label={`${label} roster`} onPointerDown={(e) => start(e, m)} />)}
          {live && top && (
            <text x={top[0]} y={top[1] - 22} fontSize={13} fontWeight={700} textAnchor="middle" fill="#fff" stroke="#0f172a" strokeWidth={3} paintOrder="stroke" data-testid="roster3d-hint">
              {bad || (live.mode === 'body' ? `${f2(it.s0)} m dari ujung · ${f2(it.z0)} m dari lantai` : sizeText(it))}
            </text>
          )}
        </>
      )}
    </svg>
  );
});

export function RosterPanel({ site, item, readOnly, onSite, onSelect, onClose }: { site: RabSiteModel; item: RosterItem; readOnly?: boolean; onSite: (s: RabSiteModel) => void; onSelect: (id: string) => void; onClose: () => void }) {
  const [err, setErr] = React.useState('');
  const { host: h, p } = item;
  const bad = rosterError(item);
  const put = (q: Partial<RabRosterPanel>) => {
    const next = itemOf(h, { ...p, ...q });
    // Yang sudah telanjur tidak muat boleh diubah bertahap sampai muat lagi.
    const why = rosterError(next);
    setErr(why);
    if (!why || bad) onSite(saveRoster(site, p.id, h, next.p));
  };
  const piece = (q: Partial<RabRosterPanel>) => {
    const k = itemOf(h, { ...p, ...q });
    // Ukuran bidang dipertahankan: jumlah keping menyesuaikan.
    put({ ...q, nx: Math.max(1, Math.min(Math.floor((h.L - p.s) / k.w + 0.01), Math.round((item.s1 - item.s0) / k.w))), nz: Math.max(1, Math.min(Math.floor((h.H - p.z) / k.h + 0.01), Math.round((item.z1 - item.z0) / k.h))) });
  };
  const copy = () => {
    const id = rabUid();
    for (const s of [item.s1, item.s0 - (item.s1 - item.s0)]) {
      for (const gap of [0.2, 0]) {
        const q = { ...p, id, s: Math.round((s > item.s0 ? s + gap : s - gap) * 1000) / 1000 };
        if (rosterError(itemOf(h, q))) continue;
        onSite(saveRoster(site, id, h, q));
        onSelect(id);
        return;
      }
    }
    setErr('Tidak ada tempat untuk salinannya di dinding ini.');
  };
  const inp = 'h-8 w-full rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900 disabled:bg-slate-50';
  const field = (label: string, value: number, dec: number, id: string, commit: (v: number) => void) => (
    <label className="flex min-w-0 flex-col gap-0.5 font-semibold text-slate-600">
      {label}
      <DraftNumber value={value} decimals={dec} disabled={readOnly} onCommit={commit} className={inp} aria-label={label} data-testid={`roster-${id}`} />
    </label>
  );
  return (
    <div className="pointer-events-auto flex max-h-[52dvh] w-[min(25rem,calc(100vw-1.5rem))] flex-col gap-2 overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="roster-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <b className="text-sm text-slate-900">Roster {ROSTER_LABEL[item.motif]}</b>
          <div className="truncate text-slate-500" data-testid="roster-info">{h.name} · {sizeText(item)}</div>
        </div>
        <button type="button" aria-label="Tutup panel roster" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} data-testid="roster-close">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Motif roster">
        {ROSTER_MOTIFS.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={item.motif === m} disabled={readOnly} onClick={() => put({ motif: m })} className={`flex flex-col items-center gap-1 rounded-control border px-1 py-1.5 font-semibold ${item.motif === m ? 'border-primary bg-primary/15 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`} data-testid={`roster-set-${m}`}>
            <RosterGlyph motif={m} className="h-10 w-10" />
            {ROSTER_LABEL[m]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {field('Keping lebar', p.nx, 0, 'nx', (v) => put({ nx: Math.max(1, Math.round(v)) }))}
        {field('Keping tinggi', p.nz, 0, 'nz', (v) => put({ nz: Math.max(1, Math.round(v)) }))}
        {field('Dari ujung (m)', p.s, 2, 's', (v) => put({ s: Math.max(0, v) }))}
        {field('Elevasi (cm)', cm(p.z), 1, 'z', (v) => put({ z: Math.max(0, v / 100) }))}
        {field('Lebar (cm)', cm(item.w), 1, 'w', (v) => piece({ w: clampPiece('w', v / 100), h: item.h }))}
        {field('Tinggi (cm)', cm(item.h), 1, 'h', (v) => piece({ h: clampPiece('h', v / 100) }))}
        {field('Tebal (cm)', cm(item.t), 1, 't', (v) => put({ t: clampPiece('t', v / 100) }))}
        <label className="flex min-w-0 flex-col gap-0.5 font-semibold text-slate-600">
          Warna cat
          <input type="color" value={normHex(p.color) ?? ROSTER_COLOR} disabled={readOnly} onChange={(e) => put({ color: e.target.value })} className="h-8 w-full cursor-pointer rounded-control border border-slate-200 bg-white p-0.5" aria-label="Warna cat roster" data-testid="roster-color" />
        </label>
      </div>
      {(err || bad) && <span className="font-semibold text-red-700" role="alert" data-testid="roster-error">{bad || err}</span>}
      {!readOnly && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={btnGhostSm} onClick={copy} data-testid="roster-copy"><Copy /> Gandakan</button>
          {p.color && <button type="button" className={btnGhostSm} onClick={() => put({ color: undefined })} data-testid="roster-nocolor">Tanpa cat</button>}
          <button type="button" className={`${btnGhostSm} text-red-700`} onClick={() => { onSite(saveRoster(site, p.id, null, null)); onClose(); }} data-testid="roster-del"><Trash2 /> Hapus</button>
        </div>
      )}
    </div>
  );
}
