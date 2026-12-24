'use client';
/** Update 22 Des malam: balok anak/gantung manual di dinding — kanvas (pilih, geser, tarik ujung) & inspektornya. */
import React from 'react';
import { AlertTriangle, RotateCcw, Trash2, X } from 'lucide-react';
import type { RabSiteModel, RabWallBeam } from '@/types/rab';
import type { Pt } from '@/lib/rab/rabGeom';
import { WALL_BEAM_LABEL, floorWallTop, snapWallBeam, wallBeamDims, wallBeamState, type BeamHost } from '@/lib/rab/rabWallBeam';
import { DraftNumber, btnGhostSm } from './RabUi';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
type Live = { id: string; mode: 'line' | 0 | 1; from: [Pt, Pt]; pts: [Pt, Pt]; grab: Pt; moved: boolean; wall: boolean };

export function WallBeamCanvas({ site, beams, hosts, showAll, selected, toWorld, k, disabled, readOnly, onSelect, onPut }: { site: RabSiteModel; beams: RabWallBeam[]; hosts: BeamHost[]; /** false = hanya balok terpilih & yang melayang. */ showAll: boolean; selected: string | null; toWorld: (cx: number, cy: number) => { x: number; y: number }; k: number; disabled?: boolean; readOnly?: boolean; onSelect: (id: string) => void; onPut: (b: RabWallBeam) => void }) {
  const [live, setLive] = React.useState<Live | null>(null);
  const ref = React.useRef<Live | null>(null);
  const put = (l: Live | null) => {
    ref.current = l;
    setLive(l);
  };
  const at = (e: React.PointerEvent): Pt => {
    const p = toWorld(e.clientX, e.clientY);
    return [p.x, p.y];
  };
  const move = (e: React.PointerEvent) => {
    const l = ref.current;
    if (!l) return;
    const p = at(e);
    if (!l.moved && Math.hypot(p[0] - l.grab[0], p[1] - l.grab[1]) < 0.03 * k) return;
    if (l.mode === 'line') {
      // Geser balok: ujung yang paling dekat dinding menempel, panjang & arah tetap.
      const raw = l.from.map((q) => [q[0] + p[0] - l.grab[0], q[1] + p[1] - l.grab[1]] as Pt);
      const s = raw.map((q) => snapWallBeam(hosts, q, e.shiftKey));
      const i = s[0].wall ? 0 : s[1].wall ? 1 : 0;
      const d: Pt = [s[i].p[0] - raw[i][0], s[i].p[1] - raw[i][1]];
      put({ ...l, moved: true, wall: s[i].wall, pts: raw.map((q) => [r3(q[0] + d[0]), r3(q[1] + d[1])]) as [Pt, Pt] });
      return;
    }
    const other = l.pts[1 - l.mode];
    const s = snapWallBeam(hosts, p, e.shiftKey);
    let q = s.p;
    // Luruskan mendatar / tegak terhadap ujung lain bila hampir lurus.
    if (!e.shiftKey && Math.abs(q[0] - other[0]) < 0.07) q = [other[0], q[1]];
    else if (!e.shiftKey && Math.abs(q[1] - other[1]) < 0.07) q = [q[0], other[1]];
    put({ ...l, moved: true, wall: s.wall, pts: (l.mode === 0 ? [q, other] : [other, q]) as [Pt, Pt] });
  };
  const end = (b: RabWallBeam) => {
    const l = ref.current;
    put(null);
    if (l?.moved && Math.hypot(l.pts[1][0] - l.pts[0][0], l.pts[1][1] - l.pts[0][1]) > 0.05) onPut({ ...b, x1: l.pts[0][0], y1: l.pts[0][1], x2: l.pts[1][0], y2: l.pts[1][1] });
  };
  const start = (e: React.PointerEvent, b: RabWallBeam, mode: Live['mode']) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    onSelect(b.id);
    if (readOnly) return;
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      /* sentuhan tiruan tidak bisa ditangkap */
    }
    const pts: [Pt, Pt] = [[b.x1, b.y1], [b.x2, b.y2]];
    put({ id: b.id, mode, from: pts, pts, grab: at(e), moved: false, wall: false });
  };
  return (
    <g data-testid="wall-beam-layer" pointerEvents={disabled ? 'none' : 'auto'}>
      {beams.map((b) => {
        const mine = live?.id === b.id ? live : null;
        const pts: [Pt, Pt] = mine?.pts ?? [[b.x1, b.y1], [b.x2, b.y2]];
        const cur = mine ? { ...b, x1: pts[0][0], y1: pts[0][1], x2: pts[1][0], y2: pts[1][1] } : b;
        const ok = wallBeamState(site, cur, hosts).ok;
        const on = selected === b.id;
        if (!showAll && ok && !on) return null;
        const w = wallBeamDims(site, b).w;
        const col = ok ? '#be185d' : '#dc2626';
        const L = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
        const h = { onPointerMove: move, onPointerUp: () => end(b), onPointerCancel: () => put(null) };
        return (
          <g key={b.id} data-testid="wall-beam" data-ok={ok ? '1' : '0'}>
            <line x1={pts[0][0]} y1={pts[0][1]} x2={pts[1][0]} y2={pts[1][1]} stroke={col} strokeOpacity={on ? 0.55 : ok ? 0.25 : 0.35} strokeWidth={w} strokeDasharray={ok ? undefined : '0.12 0.08'} pointerEvents="none" />
            {(on || !ok) && (
              <text x={(pts[0][0] + pts[1][0]) / 2} y={(pts[0][1] + pts[1][1]) / 2 - w / 2 - 0.08 * k} fontSize={0.13 * k} fontWeight={700} textAnchor="middle" fill={col} pointerEvents="none">
                {ok ? `${WALL_BEAM_LABEL[b.kind]} ${L.toLocaleString('id-ID', { maximumFractionDigits: 2 })} m` : 'Balok melayang'}
              </text>
            )}
            <line x1={pts[0][0]} y1={pts[0][1]} x2={pts[1][0]} y2={pts[1][1]} stroke="transparent" strokeWidth={Math.max(0.24, w)} className={readOnly ? 'cursor-pointer' : 'cursor-move'} data-testid="wall-beam-hit" aria-label={`${WALL_BEAM_LABEL[b.kind]}${ok ? '' : ', belum terbentuk'}`} onPointerDown={(e) => start(e, b, 'line')} {...h} />
            {on &&
              !readOnly &&
              ([0, 1] as const).map((i) => (
                <circle key={i} cx={pts[i][0]} cy={pts[i][1]} r={0.13 * k} fill="#fff" stroke={col} strokeWidth={0.04 * k} className="cursor-crosshair" data-testid={`wall-beam-end-${i}`} aria-label={`Ujung ${i + 1} balok`} onPointerDown={(e) => start(e, b, i)} {...h} />
              ))}
          </g>
        );
      })}
    </g>
  );
}

export function WallBeamInspector({ info, site, beam, hosts, readOnly, onPatch, onDelete, onClose }: { /** Informasi besi balok ini. */ info?: React.ReactNode; site: RabSiteModel; beam: RabWallBeam; hosts: BeamHost[]; readOnly?: boolean; onPatch: (p: Partial<RabWallBeam>) => void; onDelete: () => void; onClose: () => void }) {
  const d = wallBeamDims(site, beam);
  const st = wallBeamState(site, beam, hosts);
  const len = Math.hypot(beam.x2 - beam.x1, beam.y2 - beam.y1);
  const top = floorWallTop(site, beam.floor);
  const inp = 'h-8 w-20 rounded-control border border-slate-200 bg-white px-2 text-right text-xs font-bold tabular-nums text-slate-900';
  const lab = 'flex flex-col gap-0.5 font-semibold text-slate-600';
  // Panjang diubah dari ujung yang ada di dinding, supaya ujung itu tidak lepas.
  const setLen = (L: number) => {
    if (!(L > 0.05) || !(len > 0)) return;
    const [dx, dy] = [((beam.x2 - beam.x1) / len) * L, ((beam.y2 - beam.y1) / len) * L];
    onPatch(st.ends[1] && !st.ends[0] ? { x1: r3(beam.x2 - dx), y1: r3(beam.y2 - dy) } : { x2: r3(beam.x1 + dx), y2: r3(beam.y1 + dy) });
  };
  return (
    <div className="pointer-events-auto flex max-h-[50dvh] w-[min(28rem,calc(100vw-1.5rem))] flex-col gap-2 overflow-y-auto rounded-card border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="wall-beam-inspector">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-slate-900">
          {WALL_BEAM_LABEL[beam.kind]} di dinding · {Math.round(len * 100)}×{Math.round(d.w * 100)}×{Math.round(d.h * 100)} cm
        </span>
        <button type="button" aria-label="Tutup inspektor balok" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {!st.ok && (
        <div role="alert" className="flex items-start gap-1.5 rounded-control border border-red-200 bg-red-50 px-2 py-1.5 font-semibold text-red-700" data-testid="wall-beam-warning">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{st.why} Balok ini belum dibentuk di 3D dan RAB.</span>
        </div>
      )}
      {info}
      {!readOnly && (
        <>
          <div role="radiogroup" aria-label="Jenis balok" className="inline-flex self-start rounded-control border border-slate-200 bg-slate-50 p-0.5">
            {(['ANAK', 'GANTUNG'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={beam.kind === k} data-testid={`wall-beam-kind-${k}`} onClick={() => beam.kind !== k && onPatch({ kind: k })} className={`min-h-[30px] rounded-[6px] px-2.5 font-semibold ${beam.kind === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
                {WALL_BEAM_LABEL[k]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className={lab}>
              P (m)
              <DraftNumber value={Math.round(len * 100) / 100} decimals={2} onCommit={setLen} className={inp} aria-label="Panjang balok" data-testid="wall-beam-len" />
            </label>
            <label className={lab}>
              L (cm)
              <DraftNumber value={Math.round(d.w * 1000) / 10} decimals={1} onCommit={(v) => onPatch({ w: v > 0 ? v / 100 : undefined })} className={inp} aria-label="Lebar balok" data-testid="wall-beam-w" />
            </label>
            <label className={lab}>
              T (cm)
              <DraftNumber value={Math.round(d.h * 1000) / 10} decimals={1} onCommit={(v) => onPatch({ h: v > 0 ? v / 100 : undefined })} className={inp} aria-label="Tinggi balok" data-testid="wall-beam-h" />
            </label>
            <label className={lab}>
              Elevasi (cm)
              <DraftNumber value={Math.round(d.elev * 1000) / 10} decimals={1} allowNegative onCommit={(v) => onPatch({ elev: v / 100 })} className={inp} aria-label="Elevasi bawah balok dari lantai (cm)" data-testid="wall-beam-elev" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" className={btnGhostSm} onClick={() => onPatch({ elev: r3(top - d.h) })} data-testid="wall-beam-top-in">
              Rata puncak dinding
            </button>
            <button type="button" className={btnGhostSm} onClick={() => onPatch({ elev: r3(top) })} data-testid="wall-beam-top-on">
              Di atas dinding
            </button>
            <span className="text-slate-500">Elevasi = bawah balok dari lantai. Dinding setinggi {Math.round(top * 100)} cm.</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {(['x1', 'y1', 'x2', 'y2'] as const).map((k) => (
              <label key={k} className={lab}>
                {k.startsWith('x') ? 'X' : 'Y'} ujung {k.endsWith('1') ? 1 : 2} (m)
                <DraftNumber value={Math.round(beam[k] * 1000) / 1000} decimals={2} allowNegative onCommit={(v) => onPatch({ [k]: v })} className={`${inp} !w-full`} aria-label={`Balok ${k}`} data-testid={`wall-beam-${k}`} />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(beam.w || beam.h) && (
              <button type="button" className={btnGhostSm} onClick={() => onPatch({ w: undefined, h: undefined })}>
                <RotateCcw /> Ikut ukuran proyek
              </button>
            )}
            <button type="button" className={`${btnGhostSm} text-red-700`} onClick={onDelete} data-testid="wall-beam-delete">
              <Trash2 /> Hapus balok
            </button>
          </div>
        </>
      )}
    </div>
  );
}
