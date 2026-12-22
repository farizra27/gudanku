'use client';
/**
 * Update 22 Des: Dinding Tambahan di kanvas denah, diedit seperti Dinding Ruangan.
 * Klik dinding = pilih; seret garis = geser seluruh dinding; seret dots = ubah bentuk (snap sudut); X + klik garis = tambah
 * dots; X + klik dots = hapus; tombol + di ujung = sambung dinding.
 */
import React from 'react';
import type { RabExtraWall, RabRoom } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { extraWallPts, extraWallRel } from '@/lib/rab/rabExtraWall';
import { extendPoint, extendWall, insertWallDot, removeWallDot } from '@/lib/rab/rabExtraWallEdit';

export interface ExtraWallSel {
  room: string;
  id: string;
  dot: number | null;
  seg: number | null;
}

type Live = { room: string; id: string; mode: 'dot' | 'line' | 'new-start' | 'new-end'; dot: number; pts: Pt[]; from: Pt[]; grab: Pt; hint: string; moved: boolean };

const f2 = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ExtraWallCanvas({
  items,
  sel,
  showDots,
  toWorld,
  k,
  wallT,
  disabled,
  readOnly,
  xHeld,
  snapDot,
  snapMove,
  onSelect,
  onMove,
  onPut,
}: {
  items: { room: RabRoom; poly: Pt[] }[];
  sel: ExtraWallSel | null;
  /** Ruangan terpilih: dots semua dinding tambahannya ikut tampil. */
  showDots: string | null;
  toWorld: (cx: number, cy: number) => { x: number; y: number };
  k: number;
  wallT: number;
  disabled?: boolean;
  readOnly?: boolean;
  xHeld: () => boolean;
  snapDot: (p: Pt, neighbours: Pt[], own: Pt[], shift: boolean) => { p: Pt; hint: string };
  snapMove: (pts: Pt[], own: Pt[]) => { d: Pt; hint: string };
  onSelect: (s: ExtraWallSel) => void;
  onMove: (room: string, id: string, world: Pt[]) => void;
  onPut: (room: string, id: string, w: RabExtraWall | null) => void;
}) {
  const [live, setLive] = React.useState<Live | null>(null);
  const liveRef = React.useRef<Live | null>(null);
  const put = (l: Live | null) => {
    liveRef.current = l;
    setLive(l);
  };
  const at = (e: React.PointerEvent): Pt => {
    const p = toWorld(e.clientX, e.clientY);
    return [p.x, p.y];
  };
  const begin = (e: React.PointerEvent, l: Live) => {
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      /* sentuhan tiruan tidak bisa ditangkap; gerakan tetap dikirim ke elemen ini */
    }
    put(l);
  };
  const move = (e: React.PointerEvent) => {
    const l = liveRef.current;
    if (!l) return;
    const p = at(e);
    if (!l.moved && Math.hypot(p[0] - l.grab[0], p[1] - l.grab[1]) < 0.03 * k) return;
    if (l.mode === 'line') {
      const raw = l.from.map((q) => [q[0] + p[0] - l.grab[0], q[1] + p[1] - l.grab[1]] as Pt);
      const s = snapMove(raw, l.from);
      put({ ...l, moved: true, hint: s.hint, pts: raw.map((q) => [q[0] + s.d[0], q[1] + s.d[1]] as Pt) });
      return;
    }
    const nb = [l.pts[l.dot - 1], l.pts[l.dot + 1]].filter(Boolean) as Pt[];
    const s = snapDot(p, nb, l.from, e.shiftKey);
    put({ ...l, moved: true, hint: s.hint, pts: l.pts.map((q, i) => (i === l.dot ? s.p : q)) });
  };
  const end = (e: React.PointerEvent, w: RabExtraWall, poly: Pt[]) => {
    const l = liveRef.current;
    if (!l) return;
    put(null);
    if (l.mode === 'new-start' || l.mode === 'new-end') {
      // Klik tanpa seret = ruas baru 1 m lurus.
      const start = l.mode === 'new-start';
      const p = l.moved ? l.pts[l.dot] : extendPoint(l.from, start ? 'START' : 'END');
      const near = start ? l.from[0] : l.from[l.from.length - 1];
      if (Math.hypot(p[0] - near[0], p[1] - near[1]) < 0.05) return;
      onPut(l.room, l.id, extendWall(w, extraWallRel(l.from, poly), start ? 'START' : 'END', extraWallRel([p], poly)[0]));
      onSelect({ room: l.room, id: l.id, dot: start ? 0 : l.from.length, seg: start ? 0 : l.from.length - 1 });
    } else if (l.moved) onMove(l.room, l.id, l.pts);
  };
  const handlers = (w: RabExtraWall, poly: Pt[]) => ({ onPointerMove: move, onPointerUp: (e: React.PointerEvent) => end(e, w, poly), onPointerCancel: () => put(null) });
  const cur = readOnly ? 'cursor-pointer' : 'cursor-move';

  return (
    <g data-testid="extra-wall-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {items.flatMap(({ room, poly }) =>
        (room.extra_walls || []).map((w) => {
          const base = extraWallPts(w, poly);
          if (base.length < 2) return null;
          const mine = live && live.id === w.id && live.room === room.id ? live : null;
          const pts = mine?.pts ?? base;
          const on = sel?.id === w.id && sel.room === room.id;
          const dots = !readOnly && !disabled && (on || showDots === room.id);
          const start = (e: React.PointerEvent, seg: number | null, dot: number | null) => {
            if (e.ctrlKey || e.metaKey || (e.button !== 0 && !(xHeld() && e.button === 2))) return false;
            e.stopPropagation();
            if (xHeld() && !readOnly) {
              e.preventDefault();
              const rel = extraWallRel(base, poly);
              if (dot != null) onPut(room.id, w.id, removeWallDot(w, rel, dot));
              else if (seg != null && e.button === 0) {
                const p = at(e);
                const [a, b] = [base[seg], base[seg + 1]];
                const L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
                const t = Math.max(0.02, Math.min(0.98, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L2));
                onPut(room.id, w.id, insertWallDot(w, rel, seg, extraWallRel([[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]], poly)[0]));
                onSelect({ room: room.id, id: w.id, dot: seg + 1, seg });
              }
              return false;
            }
            onSelect({ room: room.id, id: w.id, dot, seg });
            return !readOnly;
          };
          return (
            <g key={`${room.id}|${w.id}`}>
              {pts.slice(1).map((q, i) => {
                const a = pts[i];
                const L = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1;
                // Area klik berhenti sedikit sebelum dots supaya kolom di ujung/sudut tetap bisa diklik.
                const c = Math.min(0.12, L / 4) / L;
                const A: Pt = [a[0] + (q[0] - a[0]) * c, a[1] + (q[1] - a[1]) * c];
                const B: Pt = [q[0] - (q[0] - a[0]) * c, q[1] - (q[1] - a[1]) * c];
                const par = !!w.segs?.[mine?.mode === 'new-start' ? Math.max(0, i - 1) : i]?.par;
                return (
                  <g key={i}>
                    {(on || mine) && (
                      <line x1={a[0]} y1={a[1]} x2={q[0]} y2={q[1]} stroke={par ? '#0d9488' : '#facc15'} strokeOpacity={sel?.seg === i && !mine ? 0.75 : 0.45} strokeWidth={wallT} pointerEvents="none" />
                    )}
                    {par && (
                      <text x={(a[0] + q[0]) / 2} y={(a[1] + q[1]) / 2 - wallT * 0.8} fontSize={0.11 * k} fontWeight={700} textAnchor="middle" fill="#0f766e" pointerEvents="none" data-testid="extra-par-label">
                        Parapet
                      </text>
                    )}
                    {(on || mine) && (
                      <text x={(a[0] + q[0]) / 2} y={(a[1] + q[1]) / 2 + wallT * 0.6 + 0.12 * k} fontSize={0.12 * k} fontWeight={800} textAnchor="middle" fill="#334155" pointerEvents="none">
                        {f2(L)}
                      </text>
                    )}
                    <line
                      x1={A[0]}
                      y1={A[1]}
                      x2={B[0]}
                      y2={B[1]}
                      stroke="transparent"
                      strokeWidth={Math.max(0.24, wallT)}
                      className={cur}
                      data-testid="xw-hit"
                      aria-label={`Dinding tambahan ${room.name} ruas ${i + 1}`}
                      onPointerDown={(e) => {
                        if (start(e, i, null)) begin(e, { room: room.id, id: w.id, mode: 'line', dot: -1, pts: base, from: base, grab: at(e), hint: '', moved: false });
                      }}
                      {...handlers(w, poly)}
                    />
                  </g>
                );
              })}
              {dots &&
                on &&
                (['START', 'END'] as const).map((en) => {
                  const tip = extendPoint(base, en, 0.42 * k);
                  const from = en === 'START' ? base[0] : base[base.length - 1];
                  // Selama diseret, pegangannya tetap terpasang (tak terlihat) supaya gerakannya tidak putus.
                  return (
                    <g key={en} opacity={mine ? 0 : 1}>
                      <line x1={from[0]} y1={from[1]} x2={tip[0]} y2={tip[1]} stroke="#2563eb" strokeWidth={0.02 * k} strokeDasharray={`${0.05 * k} ${0.04 * k}`} pointerEvents="none" />
                      <circle
                        cx={tip[0]}
                        cy={tip[1]}
                        r={0.13 * k}
                        fill="#2563eb"
                        stroke="#fff"
                        strokeWidth={0.03 * k}
                        className="cursor-crosshair"
                        data-testid="xw-plus"
                        aria-label={en === 'START' ? 'Sambung dari dots pertama' : 'Sambung dari dots terakhir'}
                        onPointerDown={(e) => {
                          if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
                          e.stopPropagation();
                          const g = at(e);
                          begin(e, en === 'START' ? { room: room.id, id: w.id, mode: 'new-start', dot: 0, pts: [tip, ...base], from: base, grab: g, hint: '', moved: false } : { room: room.id, id: w.id, mode: 'new-end', dot: base.length, pts: [...base, tip], from: base, grab: g, hint: '', moved: false });
                        }}
                        {...handlers(w, poly)}
                      />
                      <text x={tip[0]} y={tip[1]} fontSize={0.2 * k} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#fff" pointerEvents="none">
                        +
                      </text>
                    </g>
                  );
                })}
              {mine && (mine.mode === 'new-start' || mine.mode === 'new-end') && (
                <circle cx={mine.pts[mine.dot][0]} cy={mine.pts[mine.dot][1]} r={0.17 * k} fill="#2563eb" stroke="#fff" strokeWidth={0.03 * k} pointerEvents="none" />
              )}
              {dots &&
                base.map((_, i) => {
                  const q = pts[mine?.mode === 'new-start' ? i + 1 : i];
                  const act = on && sel?.dot === i;
                  return (
                    <g key={i}>
                      <circle
                        cx={q[0]}
                        cy={q[1]}
                        r={0.15 * k}
                        fill={act ? '#facc15' : '#ffffff'}
                        stroke="#b45309"
                        strokeWidth={0.04 * k}
                        className="cursor-crosshair"
                        data-testid="xw-dot"
                        aria-label={`Dots ${i + 1} dinding tambahan ${room.name}`}
                        onContextMenu={(e) => xHeld() && e.preventDefault()}
                        onPointerDown={(e) => {
                          if (start(e, Math.min(i, base.length - 2), i)) begin(e, { room: room.id, id: w.id, mode: 'dot', dot: i, pts: base, from: base, grab: at(e), hint: '', moved: false });
                        }}
                        {...handlers(w, poly)}
                      />
                      <text x={q[0]} y={q[1]} fontSize={0.15 * k} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#92400e" pointerEvents="none">
                        {i + 1}
                      </text>
                    </g>
                  );
                })}
              {mine?.hint && (
                <text x={mine.pts[Math.max(0, mine.dot)][0]} y={mine.pts[Math.max(0, mine.dot)][1] - 0.3 * k} fontSize={0.14 * k} fontWeight={700} textAnchor="middle" fill="#a16207" pointerEvents="none" data-testid="xw-hint">
                  {mine.hint}
                </text>
              )}
            </g>
          );
        }),
      )}
    </g>
  );
}
