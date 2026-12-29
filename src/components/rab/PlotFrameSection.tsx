'use client';
/** 27 Des: dinding & struktur milik tanah di kartu tab Luas Tanah, dan gambarnya di kanvas selama tanahnya dipilih. */
import React from 'react';
import { ChevronDown, PencilRuler } from 'lucide-react';
import type { RabPlot, RabPlotFrame, RabPlotPaint, RabPlotSide, RabSiteModel } from '@/types/rab';
import { floorName } from '@/lib/rab/rabFloors';
import { normHex, PAINT_IN_DEFAULT, PAINT_OUT_DEFAULT } from '@/lib/rab/rabPaint';
import { plotSides } from '@/lib/rab/rabPlot';
import { bandQuad, colQuad, facePaint, FRAME_GAP, FRAME_H, FRAME_LINK, landFloor, landFrame, landTotals, landWallLines, nextLandWall, patchSide, sideHeight } from '@/lib/rab/rabPlotFrame';
import { SIDE_LABEL } from '@/lib/rab/rabRooms';
import { emitSideFocus } from '@/lib/rab/sideFocus';
import { btnSecondary, DraftNumber, Toggle } from './RabUi';

const lbl = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600';
const field = 'h-10 w-full rounded-control border border-slate-200 bg-white px-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-50 disabled:text-slate-500';
const h4 = 'text-xs font-bold text-slate-900';
const n1 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const n2 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
export const LAND_COLOR = { KOLOM: '#c026d3', ANAK: '#0369a1', SLOOF: '#0d9488', BALOK: '#7c3aed', BALOK_ANAK: '#ea580c', PONDASI: '#64748b' };
const WALLS = ['LUAR', 'DEMPET_TETANGGA', 'DEMPET_RUANG'] as const;
const PARTS: [keyof RabPlotFrame & ('kolom' | 'kolom_anak' | 'induk' | 'anak' | 'sloof' | 'pondasi'), string, string][] = [
  ['kolom', 'Kolom induk', LAND_COLOR.KOLOM],
  ['kolom_anak', 'Kolom anak', LAND_COLOR.ANAK],
  ['induk', 'Balok induk', LAND_COLOR.BALOK],
  ['anak', 'Balok anak', LAND_COLOR.BALOK_ANAK],
  ['sloof', 'Sloof', LAND_COLOR.SLOOF],
  ['pondasi', 'Pondasi', LAND_COLOR.PONDASI],
];

export function PlotFrameSection({ site, floor, p, readOnly, onFrame, onEdit }: { site: RabSiteModel; floor: number; p: RabPlot; readOnly: boolean; onFrame: (f: RabPlotFrame) => void; onEdit?: () => void }) {
  const f = p.frame ?? {};
  const [open, setOpen] = React.useState<number | null>(null);
  const [scope, setScope] = React.useState(-1);
  const sides = plotSides(p.pts);
  const side = (i: number): RabPlotSide => f.sides?.[String(i)] ?? {};
  const walled = sides.filter((_, i) => side(i).wall).length;
  const set = (q: Partial<RabPlotFrame>) => onFrame({ ...f, ...q });
  const setSide = (i: number, q: Partial<RabPlotSide>) => onFrame(patchSide(f, i, q));
  const allWall = sides.every((_, i) => side(i).wall === side(0).wall) ? (side(0).wall ?? '') : 'MIX';
  const T = landTotals(site, p.id);
  const low = landFloor(site);
  const sum = [
    T.k1.n && `${T.k1.n} kolom induk`,
    T.kp.n && `${T.kp.n} kolom anak`,
    T.balok.m && `balok ${n1.format(T.balok.m)} m`,
    T.sloof.m && `sloof ${n1.format(T.sloof.m)} m`,
    T.stone && `pondasi ${n1.format(T.stone)} m`,
  ].filter(Boolean);
  const needWall = !walled && (f.kolom_anak || f.anak || f.induk);
  const who = scope >= sides.length ? -1 : scope;
  const paintNow = (face: 'in' | 'out'): RabPlotPaint => (who < 0 ? (f[face] ?? { use: 'OUT' }) : facePaint(f, who, face));
  const setPaint = (face: 'in' | 'out', v: RabPlotPaint) => {
    if (who >= 0) return setSide(who, { [face]: v });
    // Semua sisi: warna sisi yang pernah dibedakan ikut disamakan.
    let next: RabPlotFrame = { ...f, [face]: v };
    sides.forEach((_, i) => (next = patchSide(next, i, { [face]: undefined })));
    onFrame(next);
  };
  const base = (use: 'IN' | 'OUT') => (use === 'IN' ? (normHex(site.universal?.paint_in) ?? PAINT_IN_DEFAULT) : (normHex(site.paint_ext) ?? PAINT_OUT_DEFAULT));
  const focus = (i: number) => ({ onFocus: () => emitSideFocus({ roomId: p.id, side: i }), onBlur: () => emitSideFocus(null) });
  const wallSelect = (value: string, label: string, onPick: (v: RabPlotSide['wall']) => void, id: string) => (
    <select className={`${field} !h-9 min-w-0 flex-1 !px-1.5 !text-xs`} value={value} disabled={readOnly} aria-label={label} onChange={(e) => onPick((e.target.value || undefined) as RabPlotSide['wall'])} data-testid={id}>
      {value === 'MIX' && <option value="MIX" disabled>Berbeda</option>}
      <option value="">Tanpa dinding</option>
      {WALLS.map((w) => <option key={w} value={w}>{SIDE_LABEL[w]}</option>)}
    </select>
  );
  // 28 Des: tinggi dinding tampil langsung di sebelah penempatannya, untuk semua sisi atau per sisi.
  const sameH = sides.every((_, i) => sideHeight(f, i) === sideHeight(f, 0));
  const setAllH = (h: number) => {
    let next: RabPlotFrame = { ...f, h };
    sides.forEach((_, i) => (next = patchSide(next, i, { h: undefined })));
    onFrame(next);
  };
  const heightInput = (value: number | null, label: string, onSet: (h: number) => void, id: string) => (
    <DraftNumber
      value={value ?? ''}
      decimals={2}
      disabled={readOnly}
      placeholder="Beda"
      aria-label={label}
      className={`${field} !h-9 !w-16 shrink-0 !px-1.5 text-right tabular-nums`}
      onCommit={(h) => h > 0 && onSet(Math.max(0.3, Math.min(12, h)))}
      data-testid={id}
    />
  );
  return (
    <div className="flex flex-col gap-4 rounded-control border border-slate-200 bg-slate-50/60 p-2.5" data-testid="plot-frame">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-end gap-2">
          <h4 className={`${h4} min-w-0 flex-1`}>Penempatan dinding tanah</h4>
          <span className="w-16 shrink-0 text-right text-xs font-semibold text-slate-600">Tinggi (m)</span>
          <span className="w-8 shrink-0" aria-hidden />
        </div>
        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-xs font-semibold text-slate-600">Semua sisi</span>
          {wallSelect(allWall, 'Dinding semua sisi tanah', (v) => {
            let next = f;
            sides.forEach((_, i) => (next = patchSide(next, i, { wall: v })));
            onFrame(next);
          }, 'plot-wall-all')}
          {heightInput(sameH ? sideHeight(f, 0) : null, 'Tinggi dinding semua sisi tanah (m)', setAllH, 'plot-frame-h')}
          <span className="w-8" aria-hidden />
        </div>
        <ul className="flex flex-col divide-y divide-slate-100 rounded-control border border-slate-200 bg-white">
          {sides.map((s, i) => {
            const v = side(i);
            const on = open === i;
            return (
              <li key={i} className="px-2 py-1" {...focus(i)}>
                <div className="flex items-center gap-2">
                  <span className="w-14 shrink-0 text-xs font-bold text-slate-900">{s.name}<span className="block font-normal tabular-nums text-slate-500">{n2.format(s.len)} m</span></span>
                  {wallSelect(v.wall ?? '', `Dinding sisi ${s.name}`, (w) => setSide(i, { wall: w }), `plot-wall-${i}`)}
                  {v.wall || f.kolom ? heightInput(sideHeight(f, i), `Tinggi dinding sisi ${s.name} (m)`, (h) => setSide(i, { h: h === (f.h ?? FRAME_H) ? undefined : h }), `plot-h-${i}`) : <span className="w-16 shrink-0 text-center text-xs text-slate-400" aria-hidden>-</span>}
                  <button type="button" className="grid h-9 w-8 shrink-0 place-items-center rounded-control text-slate-600 hover:bg-slate-100" aria-expanded={on} aria-label={`Setelan sisi ${s.name}`} title="Gerbang dan struktur sisi ini" onClick={() => setOpen(on ? null : i)} data-testid={`plot-wall-more-${i}`}>
                    <ChevronDown className={`h-4 w-4 transition-transform ${on ? 'rotate-180' : ''}`} />
                  </button>
                </div>
                {on && (
                  <div className="grid grid-cols-2 gap-2 pb-2 pt-1.5" data-testid="plot-wall-detail">
                    <label className={lbl}>
                      Lebar gerbang
                      <DraftNumber value={v.gate?.w ?? 0} decimals={2} disabled={readOnly} aria-label={`Lebar gerbang sisi ${s.name}`} className={`${field} !h-9 text-right tabular-nums`} onCommit={(w) => setSide(i, { gate: w > 0.05 ? { at: Math.max(0, Math.min(v.gate?.at ?? (s.len - w) / 2, s.len - w)), w: Math.min(w, s.len) } : undefined })} data-testid={`plot-gate-w-${i}`} />
                    </label>
                    <label className={lbl}>
                      Jarak dari {s.name.split('-')[0]}
                      <DraftNumber value={v.gate ? Math.round(v.gate.at * 100) / 100 : 0} decimals={2} disabled={readOnly || !v.gate} aria-label={`Jarak gerbang dari titik awal sisi ${s.name}`} className={`${field} !h-9 text-right tabular-nums`} onCommit={(at) => v.gate && setSide(i, { gate: { ...v.gate, at: Math.max(0, Math.min(at, s.len - v.gate.w)) } })} data-testid={`plot-gate-at-${i}`} />
                    </label>
                    <div className="col-span-2 flex items-center justify-between gap-3 text-[0.8125rem] text-slate-800">
                      Struktur di sisi ini
                      <Toggle checked={!v.off} disabled={readOnly} label={`Struktur di sisi ${s.name}`} onChange={(x) => setSide(i, { off: x ? undefined : true })} />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-slate-600">Dempet tetangga: muka luarnya digambar tebal di denah, dan hanya muka dalam yang diplester dan dicat. Di denah, tahan Shift lalu klik dindingnya untuk berganti jenis.</p>
        <p className="text-xs text-slate-600">Diukur dari muka tanah. Kolom di sisi itu ikut setinggi dindingnya.</p>
      </div>

      <div className="flex flex-col gap-2">
        <h4 className={h4}>Struktur tanah</h4>
        <div className="grid grid-cols-2 gap-1.5">
          {PARTS.map(([k, t, c]) => (
            <button key={k} type="button" aria-pressed={!!f[k]} disabled={readOnly} className={`flex min-h-[40px] items-center gap-2 rounded-control border px-2.5 text-left text-xs font-semibold disabled:opacity-60 ${f[k] ? 'border-slate-900 bg-white text-slate-900' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`} onClick={() => set({ [k]: f[k] ? undefined : true })} data-testid={`plot-part-${k}`}>
              <span className="h-3 w-3 shrink-0 rounded-sm border-2" style={{ borderColor: c, background: f[k] ? c : 'transparent' }} aria-hidden />
              {t}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-2">
          <label className={lbl}>
            Jarak kolom induk (m)
            <DraftNumber value={f.gap ?? FRAME_GAP} decimals={2} disabled={readOnly} aria-label="Jarak terjauh antar kolom induk" className={`${field} text-right tabular-nums`} onCommit={(v) => set({ gap: v >= 0.5 ? v : undefined })} data-testid="plot-frame-gap" />
          </label>
        </div>
        {onEdit && !readOnly && (
          <>
            <button type="button" className={`${btnSecondary} !min-h-[40px]`} onClick={onEdit} data-testid="plot-struct-edit"><PencilRuler /> Edit struktur di denah</button>
            <p className="text-xs text-slate-600">Klik satu kolom, balok, sloof, atau pondasi untuk menggeser, mengubah ukuran, atau menghapusnya, dan tambahkan yang baru.</p>
          </>
        )}
        {needWall && <p className="rounded-control bg-amber-50 px-2 py-1.5 text-xs text-amber-900" data-testid="plot-need-wall">Balok dan kolom anak hanya dibuat di sisi yang berdinding. Pilih penempatan dinding dulu.</p>}
        {sum.length > 0 && <p className="text-xs text-slate-600" data-testid="plot-frame-sum">{sum.join(', ')}. Masuk ke RAB.</p>}
        {sum.length > 0 && floor !== low && <p className="text-xs text-slate-600">Dinding dan struktur tanah digambar di {floorName(site, low)}.</p>}
      </div>

      <div className="flex flex-col gap-1">
        <h4 className={h4}>Hubungkan ke ruangan</h4>
        <p className="text-xs text-slate-600">Dari tiap titik kolom induk, tegak lurus ke dinding bangunan terdekat. Sisi yang berimpit dengan dinding bangunan langsung memakai struktur bangunan itu.</p>
        {([['link_sloof', 'Dengan sloof'], ['link_balok', 'Dengan balok induk']] as const).map(([k, t]) => (
          <div key={k} className="flex min-h-[36px] items-center justify-between gap-3 text-[0.8125rem] text-slate-800" data-testid={`plot-${k}`}>
            {t}
            <Toggle checked={!!f[k]} disabled={readOnly} label={`Hubungkan ${t.toLowerCase()}`} onChange={(v) => set({ [k]: v || undefined })} />
          </div>
        ))}
        {(f.link_sloof || f.link_balok) && (
          <label className="flex items-center justify-between gap-3 text-[0.8125rem] text-slate-800">
            Jarak terjauh (m)
            <DraftNumber value={f.link_max ?? FRAME_LINK} decimals={2} disabled={readOnly} aria-label="Jarak sambungan terjauh" className={`${field} !h-9 !w-20 text-right tabular-nums`} onCommit={(v) => set({ link_max: v > 0 ? v : undefined })} data-testid="plot-link-max" />
          </label>
        )}
      </div>

      {walled > 0 && (
        <div className="flex flex-col gap-2" data-testid="plot-paint">
          <div className="flex items-center justify-between gap-2">
            <h4 className={h4}>Cat dinding tanah</h4>
            <select className={`${field} !h-8 !w-28 !px-1.5 !text-xs`} value={who} aria-label="Sisi yang dicat" onChange={(e) => setScope(Number(e.target.value))} data-testid="plot-paint-side">
              <option value={-1}>Semua sisi</option>
              {sides.map((s, i) => side(i).wall && <option key={i} value={i}>Sisi {s.name}</option>)}
            </select>
          </div>
          {([['in', 'Muka dalam'], ['out', 'Muka luar']] as const).map(([face, t]) => {
            const v = paintNow(face);
            const c = normHex(v.color) ?? base(v.use);
            return (
              <div key={face} className="flex items-center gap-2" role="radiogroup" aria-label={`Cat ${t.toLowerCase()} dinding tanah`}>
                <span className="w-[4.5rem] shrink-0 text-xs font-semibold text-slate-600">{t}</span>
                <span className="grid min-w-0 flex-1 grid-cols-2 overflow-hidden rounded-control border border-slate-200 bg-white">
                  {([['IN', 'Interior'], ['OUT', 'Eksterior']] as const).map(([u, x]) => (
                    <button key={u} type="button" role="radio" aria-checked={v.use === u} disabled={readOnly} className={`h-9 text-xs font-semibold ${v.use === u ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`} onClick={() => setPaint(face, { use: u })} data-testid={`plot-paint-${face}-${u}`}>{x}</button>
                  ))}
                </span>
                <input type="color" value={c} disabled={readOnly} aria-label={`Warna ${t.toLowerCase()}`} title="Warna sendiri" className="h-9 w-10 shrink-0 cursor-pointer rounded-control border border-slate-200 bg-white p-0.5" onChange={(e) => setPaint(face, { use: v.use, color: e.target.value })} data-testid={`plot-paint-${face}-color`} />
              </div>
            );
          })}
          <p className="text-xs text-slate-600">Interior mengikuti cat dalam bangunan, Eksterior mengikuti cat luar bangunan. Kotak warna memberi warna sendiri. Terlihat di 3D mode Dicat.</p>
        </div>
      )}
    </div>
  );
}

const str = (q: [number, number][]) => q.map((v) => v.join(',')).join(' ');

/** Shift + klik sisi tanah di denah = ganti Penempatan Dinding berurutan, seperti dinding ruangan. */
export function LandWallHits({ site, floor, onChange }: { site: RabSiteModel; floor: number; onChange: (plot: RabPlot, frame: RabPlotFrame, msg: string) => void }) {
  const [shift, setShift] = React.useState(false);
  React.useEffect(() => {
    const key = (e: KeyboardEvent | PointerEvent) => setShift(e.shiftKey);
    const off = () => setShift(false);
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('pointermove', key);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('pointermove', key);
      window.removeEventListener('blur', off);
    };
  }, []);
  const lines = React.useMemo(() => (shift ? landWallLines(site, floor) : []), [shift, site, floor]);
  return (
    <g data-testid="land-wall-hits">
      {lines.map((w, k) => (
        <line
          key={k}
          x1={w.a[0]}
          y1={w.a[1]}
          x2={w.b[0]}
          y2={w.b[1]}
          stroke="transparent"
          strokeWidth={0.26}
          pointerEvents="stroke"
          className="cursor-pointer hover:stroke-amber-400/40"
          data-testid="land-wall-hit"
          data-side={w.side}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            if (!e.shiftKey || e.ctrlKey || e.metaKey) return;
            const next = nextLandWall(w.plot.frame, w.side);
            onChange(w.plot, patchSide(w.plot.frame ?? {}, w.side, { wall: next }), `${w.plot.name} · sisi ${w.name}: ${next ? SIDE_LABEL[next] : 'Tanpa dinding'}`);
          }}
        >
          <title>{`Dinding tanah sisi ${w.name}. Shift + klik untuk ganti Penempatan Dinding (Luar, Dempet ruang, Dempet tetangga, Tanpa dinding).`}</title>
        </line>
      ))}
    </g>
  );
}

/** Semua struktur tanah yang dipilih, tanpa perlu menyalakan filter Tampilan. */
export function PlotFrameLayer({ site, plot, skip }: { site: RabSiteModel; plot: RabPlot; /** Bagian yang digambar lapisan Edit Struktur Tanah. */ skip?: string }) {
  const F = React.useMemo(() => landFrame(site), [site]);
  const cols = skip === 'KOLOM' ? [] : F.cols.filter((c) => c.plot.id === plot.id);
  const beams = F.beams.filter((b) => b.plot.id === plot.id && b.kind !== skip);
  const stone = skip === 'PONDASI' ? [] : F.stone.filter((s) => s.plot.id === plot.id);
  if (!cols.length && !beams.length && !stone.length) return null;
  return (
    <g pointerEvents="none" data-testid="plot-frame-layer">
      {stone.map((s, i) => <polygon key={`p${i}`} points={str(bandQuad({ ...s, w: 0.6 }))} fill={LAND_COLOR.PONDASI} fillOpacity={0.12} stroke={LAND_COLOR.PONDASI} strokeWidth={0.02} strokeDasharray="0.12 0.08" data-testid="land-stone" />)}
      {beams.filter((b) => b.kind === 'SLOOF').map((b, i) => <polygon key={`s${i}`} points={str(bandQuad({ ...b, w: b.w + 0.12 }))} fill={LAND_COLOR.SLOOF} fillOpacity={0.18} stroke={LAND_COLOR.SLOOF} strokeWidth={0.025} data-testid="land-sloof" data-link={b.link || undefined} />)}
      {beams.filter((b) => b.kind !== 'SLOOF').map((b, i) => <polygon key={`b${i}`} points={str(bandQuad({ ...b, w: b.kind === 'ANAK' ? b.w / 3 : b.w }))} fill={b.kind === 'ANAK' ? LAND_COLOR.BALOK_ANAK : LAND_COLOR.BALOK} fillOpacity={0.35} stroke={b.kind === 'ANAK' ? LAND_COLOR.BALOK_ANAK : LAND_COLOR.BALOK} strokeWidth={0.02} data-testid="land-beam" data-link={b.link || undefined} />)}
      {cols.map((c, i) => <polygon key={`c${i}`} points={str(colQuad(c))} fill={c.kind === 'K1' ? LAND_COLOR.KOLOM : LAND_COLOR.ANAK} stroke="#fff" strokeWidth={0.015} data-testid="land-col" data-kind={c.kind} />)}
    </g>
  );
}
